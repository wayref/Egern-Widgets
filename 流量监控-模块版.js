/**
 * Egern 小组件：流量监控 · 纯黑版（基于 Aswoth Hark 融合版改写）
 * 基于 milull/milu 的 jclldy.js 改写
 *
 * 新增：
 *   - 同时读取最多 4 个订阅（并行请求，各自缓存）
 *   - 本地 SVG 圆环，去掉 quickchart.io 依赖，离线也能画
 *   - 今日已用流量、日均可用（按到期日计算）、到期/流量偏低提醒
 *
 * Env：
 *   SUB1_URL / SUB1_NAME … SUB4_*（推荐）
 *   或兼容原版：SUBSCRIPTION_URL 用 | 分隔多个地址，SUBSCRIPTION_NAME 同样用 | 对应
 *   WIDGET_TITLE（多订阅时的标题）、REFRESH_HOURS、SUBSCRIPTION_USER_AGENT
 */

function hashString(value) {
  let hash = 5381;
  for (let i = 0; i < value.length; i += 1) hash = ((hash << 5) + hash) ^ value.charCodeAt(i);
  return (hash >>> 0).toString(36);
}

function storageKey(url) {
  return `egern.subscription.traffic.v1.${hashString(url)}`;
}

function readHeader(headers, name) {
  if (!headers) return '';
  if (typeof headers.get === 'function') return headers.get(name) || '';
  const target = String(name).toLowerCase();
  const matchedKey = Object.keys(headers).find(key => key.toLowerCase() === target);
  return matchedKey ? headers[matchedKey] : '';
}

function parseUserInfo(raw) {
  const values = {};
  String(raw || '').split(';').forEach(part => {
    const index = part.indexOf('=');
    if (index < 1) return;
    const key = part.slice(0, index).trim().toLowerCase();
    const value = Number(part.slice(index + 1).trim());
    if (Number.isFinite(value)) values[key] = value;
  });

  if (!Number.isFinite(values.upload) || !Number.isFinite(values.download) || !Number.isFinite(values.total)) {
    return null;
  }

  const upload = Math.max(0, values.upload);
  const download = Math.max(0, values.download);
  const total = Math.max(0, values.total);
  const used = upload + download;
  const unlimited = total === 0;
  const remaining = unlimited ? Infinity : Math.max(0, total - used);
  const expireValue = Number(values.expire) || 0;
  const expireAt = expireValue > 1000000000000 ? expireValue : expireValue * 1000;

  return { upload, download, total, used, remaining, unlimited, expireAt };
}

function unitBytes(value, unit) {
  const powers = { B: 0, KB: 1, MB: 2, GB: 3, TB: 4, PB: 5 };
  const power = powers[String(unit || '').toUpperCase()];
  if (power == null) return null;
  return Number(value) * (1024 ** power);
}

function parseBodyInfo(body) {
  const source = String(body || '').replace(/\\u([0-9a-fA-F]{4})/g, (_, code) => String.fromCharCode(parseInt(code, 16)));
  const expireMatch = source.match(/(?:有效期|到期(?:时间)?|过期(?:时间)?)[：:\s]*([12]\d{3}[-/.]\d{1,2}[-/.]\d{1,2})/i);
  const remainingMatch = source.match(/剩余(?:流量)?[：:\s]*([0-9]+(?:\.[0-9]+)?)\s*(PB|TB|GB|MB|KB|B)/i);
  if (!remainingMatch) return null;

  const remaining = unitBytes(remainingMatch[1], remainingMatch[2]);
  if (!Number.isFinite(remaining)) return null;

  const totalMatch = source.match(/(?:总(?:流量|量)|套餐流量)[：:\s]*([0-9]+(?:\.[0-9]+)?)\s*(PB|TB|GB|MB|KB|B)/i);
  const usedMatch = source.match(/已用(?:流量)?[：:\s]*([0-9]+(?:\.[0-9]+)?)\s*(PB|TB|GB|MB|KB|B)/i);
  const total = totalMatch ? unitBytes(totalMatch[1], totalMatch[2]) : null;
  const explicitUsed = usedMatch ? unitBytes(usedMatch[1], usedMatch[2]) : null;
  const used = Number.isFinite(explicitUsed)
    ? explicitUsed
    : Number.isFinite(total)
      ? Math.max(0, total - remaining)
      : null;

  let expireAt = 0;
  if (expireMatch) {
    const normalized = expireMatch[1].replace(/[/.]/g, '-');
    const parsed = new Date(`${normalized}T23:59:59`);
    if (!Number.isNaN(parsed.getTime())) expireAt = parsed.getTime();
  }

  return {
    upload: null,
    download: null,
    total,
    used,
    remaining,
    unlimited: false,
    expireAt,
    partial: !Number.isFinite(total),
    source: 'body'
  };
}



// ---------------------------------------------------------------------------
// Node-count detection
// ---------------------------------------------------------------------------

function base64ToString(base64) {
  const cleaned = String(base64).replace(/-/g, '+').replace(/_/g, '/').replace(/[^A-Za-z0-9+/=]/g, '');
  if (!cleaned) return '';
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let output = '';
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < cleaned.length; i += 1) {
    const char = cleaned[i];
    if (char === '=') break;
    const index = alphabet.indexOf(char);
    if (index < 0) continue;
    buffer = (buffer << 6) | index;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      output += String.fromCharCode((buffer >> bits) & 0xFF);
    }
  }
  return output;
}

const NODE_PROTOCOLS = [
  'vmess://', 'vless://', 'trojan://', 'hysteria2://', 'hysteria://',
  'hy2://', 'tuic://', 'ssr://', 'ss://', 'snell://', 'anytls://', 'wireguard://', 'wg://', 'socks5://', 'socks://', 'http://', 'https://'
];

function countProtocolLinks(text) {
  if (!text) return 0;
  let total = 0;
  for (const protocol of NODE_PROTOCOLS) {
    const re = protocol.startsWith('http') || protocol.startsWith('socks') ? new RegExp(`^\\s*${protocol}`, 'gm') : new RegExp(`(^|[^A-Za-z])${protocol}`, 'g');
    const matches = text.match(re);
    if (matches) total += matches.length;
  }
  return total;
}

function countClashProxies(text) {
  const flow = text.match(/^proxies:\s*\[([\s\S]*?)\]\s*$/m);
  if (flow) { const m = flow[1].match(/name:/g); return m ? m.length : 0; }
  const startMatch = text.match(/^proxies:[ \t]*(#.*)?$/m);
  if (!startMatch) return 0;
  const rest = text.slice(startMatch.index + startMatch[0].length);
  // 顶格 "- name:" 也属于 proxies 列表，只在遇到下一个顶级键时结束
  const endMatch = rest.match(/\n[^\s#\-][^\n]*:/);
  const section = endMatch ? rest.slice(0, endMatch.index) : rest;
  const nameMatches = section.match(/(^|\n)\s*-\s*(\{\s*)?['"]?name['"]?\s*:/g);
  return nameMatches ? nameMatches.length : 0;
}

// Surge / Loon / Quantumult X 等文本格式
function countSurgeLike(text) {
  let n = 0;
  const surge = text.match(/^\s*[^#;\n=]+=\s*(ss|ssr|vmess|vless|trojan|snell|tuic|hysteria2?|wireguard|anytls|socks5(-tls)?|https?)\s*,/gim);
  if (surge) n += surge.length;
  const qx = text.match(/^\s*(shadowsocks|vmess|vless|trojan|http|socks5)\s*=\s*[^,\n]+,/gim);
  if (qx) n += qx.length;
  return n;
}

function countNodes(bodyText) {
  if (!bodyText) return 0;
  const raw = String(bodyText);

  const direct = countProtocolLinks(raw);
  if (direct > 0) return direct;

  const clash = countClashProxies(raw);
  if (clash > 0) return clash;

  const surge = countSurgeLike(raw);
  if (surge > 0) return surge;

  const trimmed = raw.trim();
  if (trimmed.length > 20 && /^[A-Za-z0-9+/=_\-\s]+$/.test(trimmed)) {
    const decoded = base64ToString(trimmed);
    const decodedCount = countProtocolLinks(decoded) || countSurgeLike(decoded);
    if (decodedCount > 0) return decodedCount;
  }

  return 0;
}

async function fetchSubscription(ctx, url, customUA) {
  const userAgents = [...new Set([
    customUA,
    'clash.meta',
    'clash-verge/v2.2.3',
    'v2rayN/6.42',
    'Surge/5.0',
    'Quantumult%20X/1.5.0',
    'mihomo/1.18.10',
    'Shadowrocket/2070'
  ].filter(Boolean))];

  const extract = async response => {
    const headerData = parseUserInfo(readHeader(response?.headers, 'subscription-userinfo'));
    let bodyText = '';
    try {
      bodyText = await response.text();
    } catch {
      bodyText = '';
    }
    const status = Number(response?.status || 0);
    if (!headerData && (status >= 400 || /访问被拒绝|IP\s*未授权|信任\s*IP/.test(bodyText))) {
      const m = bodyText.match(/当前\s*IP[：:]\s*(?:<[^>]+>\s*)*([0-9a-fA-F.:]+)/);
      denied = /IP\s*未授权|信任\s*IP/.test(bodyText)
        ? `机场拒绝：当前 IP${m ? ' ' + m[1] : ''} 未授权，去机场用户中心添加信任 IP`
        : `机场拒绝访问（HTTP ${status}），检查订阅链接是否失效`;
      return { traffic: null, nodeCount: 0 };
    }
    return {
      traffic: headerData || parseBodyInfo(bodyText),
      nodeCount: countNodes(bodyText)
    };
  };

  let bestNodeCount = 0;
  let denied = '';
  let succeeded = false;
  let foundTraffic = null;

  const deadline = Date.now() + 18000; // 总时长上限，避免超过脚本 30 秒超时
  for (const userAgent of userAgents) {
    if (succeeded && Date.now() > deadline) break;
    try {
      const response = await ctx.http.get(url, {
        timeout: 8000,
        redirect: 'manual',
        headers: { 'User-Agent': userAgent }
      });
      succeeded = true;

      if (foundTraffic && bestNodeCount > 0) break;
      const direct = await extract(response);
      bestNodeCount = Math.max(bestNodeCount, direct.nodeCount);
      if (direct.traffic && !foundTraffic) foundTraffic = direct.traffic;
      if (foundTraffic && bestNodeCount > 0) return { traffic: foundTraffic, nodeCount: bestNodeCount };
      if (foundTraffic) continue; // 有流量但没数出节点：换个客户端 UA 再取一次正文

      const location = readHeader(response.headers, 'location');
      if (location && response.status >= 300 && response.status < 400) {
        const target = new URL(location, url).toString();
        const redirected = await ctx.http.get(target, {
          timeout: 8000,
          redirect: 'follow',
          headers: { 'User-Agent': userAgent }
        });
        const final = await extract(redirected);
        bestNodeCount = Math.max(bestNodeCount, final.nodeCount);
        if (final.traffic && !foundTraffic) foundTraffic = final.traffic;
        if (foundTraffic && bestNodeCount > 0) return { traffic: foundTraffic, nodeCount: bestNodeCount };
      }
    } catch {
      // Try the next common subscription client identity.
    }
  }

  if (!succeeded) throw new Error('订阅请求失败，请检查链接或网络');
  if (!foundTraffic && !bestNodeCount && denied) throw new Error(denied);
  return { traffic: foundTraffic, nodeCount: bestNodeCount };
}


// ---------------------------------------------------------------------------
// 多订阅配置
// ---------------------------------------------------------------------------

const MAX_SUBS = 4;

function splitList(v) {
  return String(v || '').split(/\s*[|\n]\s*/).map(s => s.trim()).filter(Boolean);
}

function readSubs(ctx) {
  const env = ctx.env || {};
  const subs = [];
  // 方式一：SUB1_URL … SUB4_URL，各自可配名称
  for (let i = 1; i <= MAX_SUBS; i += 1) {
    const url = String(env[`SUB${i}_URL`] || '').trim();
    if (!url) continue;
    subs.push({
      url,
      name: String(env[`SUB${i}_NAME`] || '').trim() || `订阅 ${i}`,
    });
  }
  // 方式二（兼容原版）：SUBSCRIPTION_URL 里用 | 或换行分隔多个地址，名称同样用 | 对应
  const urls = splitList(env.SUBSCRIPTION_URL);
  const names = splitList(env.SUBSCRIPTION_NAME);
  urls.forEach((url, i) => {
    if (subs.some(s => s.url === url)) return;
    subs.push({
      url,
      name: names[i] || (urls.length === 1 && names[0]) || `订阅 ${subs.length + 1}`,
    });
  });
  return subs.slice(0, MAX_SUBS);
}

function dayKey(d) {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

// 今日已用：每天第一次刷新记下剩余量作为起点
function todayUsed(ctx, key, traffic) {
  if (!traffic || traffic.unlimited || !Number.isFinite(traffic.remaining)) return null;
  const k = `${key}.day`;
  const today = dayKey(new Date());
  let snap = null;
  try { snap = ctx.storage?.getJSON(k); } catch {}
  if (!snap || snap.date !== today || traffic.remaining > snap.start + 1048576) {
    snap = { date: today, start: traffic.remaining };
    try { ctx.storage?.setJSON(k, snap); } catch {}
  }
  const used = Math.max(0, snap.start - traffic.remaining);
  // 近 7 天每日用量历史
  const hk = `${key}.hist`;
  let hist = {};
  try { hist = ctx.storage?.getJSON(hk) || {}; } catch {}
  hist[today] = used;
  const keep = {};
  for (let i = 0; i < 8; i++) { const d = dayKey(new Date(Date.now() - i * 86400000)); if (hist[d] != null) keep[d] = hist[d]; }
  try { ctx.storage?.setJSON(hk, keep); } catch {}
  return used;
}

function readHist(ctx, key) {
  let hist = {};
  try { hist = ctx.storage?.getJSON(`${key}.hist`) || {}; } catch {}
  const arr = [];
  for (let i = 6; i >= 0; i--) { const d = dayKey(new Date(Date.now() - i * 86400000)); arr.push(hist[d] == null ? null : hist[d]); }
  return arr; // 旧 → 今天
}

async function loadOne(ctx, sub) {
  const key = `egern.subscription.hark.v2.${hashString(sub.url)}`;
  const ua = String(ctx.env?.SUBSCRIPTION_USER_AGENT || '').trim();
  try {
    const fetched = await fetchSubscription(ctx, sub.url, ua);
    let prev = null;
    try { prev = ctx.storage?.getJSON(key); } catch {}
    // 本次没数到节点时沿用上次成功数到的节点数
    if (!(fetched.nodeCount > 0) && prev?.nodeCount > 0) fetched.nodeCount = prev.nodeCount;
    // 上次有流量、这次没拿到：别用「仅节点」覆盖，走缓存并提示
    if (!fetched.traffic && prev?.traffic) throw new Error('本次机场未返回用量，显示上次数据');
    if (fetched.traffic) {
      const result = { mode: 'live', traffic: fetched.traffic, nodeCount: fetched.nodeCount, updatedAt: Date.now() };
      ctx.storage?.setJSON(key, result);
      const today = todayUsed(ctx, key, result.traffic);
      return { ...sub, ...result, today, hist: readHist(ctx, key) };
    }
    if (fetched.nodeCount > 0) {
      const result = { mode: 'nodesOnly', nodeCount: fetched.nodeCount, updatedAt: Date.now() };
      ctx.storage?.setJSON(key, result);
      return { ...sub, ...result };
    }
    throw new Error('订阅未返回可识别的流量信息');
  } catch (error) {
    const msg = String(error?.message || error || '加载失败');
    const cached = ctx.storage?.getJSON(key);
    if (cached && (cached.traffic || cached.nodeCount)) {
      const today = cached.traffic ? todayUsed(ctx, key, cached.traffic) : null;
      return { ...sub, ...cached, mode: 'stale', error: msg, today, hist: readHist(ctx, key) };
    }
    return { ...sub, mode: 'error', error: msg };
  }
}

async function loadAll(ctx) {
  const subs = readSubs(ctx);
  if (!subs.length) return [];
  return Promise.all(subs.map(s => loadOne(ctx, s)));
}

// ---------------------------------------------------------------------------
// 计算
// ---------------------------------------------------------------------------

function daysUntil(ts) {
  if (!ts) return null;
  return Math.ceil((ts - Date.now()) / 86400000);
}

function pctLeft(t) {
  if (!t || t.unlimited || !Number.isFinite(t.total) || t.total <= 0) return null;
  return Math.max(0, Math.min(1, t.remaining / t.total));
}

function fmtBytes(bytes, decimals = 1) {
  if (!Number.isFinite(bytes)) return '不限量';
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const v = bytes / (1024 ** i);
  return `${v.toFixed(v >= 100 ? 0 : v >= 10 ? Math.min(1, decimals) : decimals)} ${units[i]}`;
}

function splitBytes(bytes) {
  const s = fmtBytes(bytes);
  const k = s.lastIndexOf(' ');
  return k > 0 ? { n: s.slice(0, k), u: s.slice(k + 1) } : { n: s, u: '' };
}

function fmtDate(ts) {
  if (!ts) return '长期有效';
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fmtTime(ts) {
  const d = new Date(ts);
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// 到期前剩余天数，用于算「日均可用」
function dailyBudget(s) {
  const t = s.traffic;
  if (!t || t.unlimited || !Number.isFinite(t.remaining)) return null;
  const e = daysUntil(t.expireAt);
  if (e == null || e <= 0) return null;
  return t.remaining / e;
}

// 按近 7 天（不含今天）平均用量预测还能用多少天
function forecast(s) {
  const t = s.traffic;
  if (!t || t.unlimited || !Number.isFinite(t.remaining)) return { text: '不限量', color: C.ok };
  const past = (s.hist || []).slice(0, 6).filter(v => v != null && v > 0);
  const vals = past.length ? past : (s.today > 0 ? [s.today] : []);
  if (!vals.length) return { text: '用量统计中…', color: C.dim };
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  const days = Math.floor(t.remaining / avg);
  const e = daysUntil(t.expireAt);
  const limit = e != null ? e : Infinity;
  if (days > 999) return { text: '按近期速度 充足', color: C.ok };
  if (Number.isFinite(limit) && days >= limit) return { text: `预计够用 ${days} 天 ✓`, color: C.ok };
  if (Number.isFinite(limit)) return { text: `约 ${days} 天用完 · 早于到期`, color: C.warn };
  return { text: `预计还能用 ${days} 天`, color: days <= 7 ? C.warn : C.ok };
}

function status(s) {
  if (s.mode === 'error') return { label: '失败', color: C.fail };
  if (s.mode === 'stale') return { label: '缓存', color: C.warn };
  if (s.mode === 'nodesOnly') return { label: '节点', color: C.accent };
  const t = s.traffic;
  const days = daysUntil(t.expireAt);
  const p = pctLeft(t);
  if ((!t.unlimited && t.remaining <= 0) || (days != null && days <= 0)) return { label: '已到期', color: C.fail };
  if ((p != null && p <= 0.2) || (days != null && days <= 7)) return { label: '偏低', color: C.warn };
  return { label: '正常', color: C.ok };
}

// ---------------------------------------------------------------------------
// 视觉：纯黑（用户配色）
// ---------------------------------------------------------------------------

const PALETTE = ['#0A84FF', '#64D2FF', '#30D158', '#FF9F0A'];

const C = {
  bg: '#000000',
  text: '#FFFFFF',
  dim: '#8E8E93',
  secondary: '#D1D1D6',
  panel: '#111114',
  hairline: '#242429',
  track: '#2C2C2E',
  glass: '#111114',
  accent: '#0A84FF',
  ok: '#30D158',
  warn: '#FF9F0A',
  fail: '#FF453A',
};

let _styleMode = '纯黑背景';

// 背景样式（三档，Env：WIDGET_STYLE，默认纯黑背景；兼容旧值 glass/classic）
function styleMode(ctx) {
  const value = String((ctx.env || {}).WIDGET_STYLE || '纯黑背景').trim();
  if (value === '毛玻璃透明' || value.toLowerCase() === 'glass') return '毛玻璃透明';
  if (value === '毛玻璃纯黑') return '毛玻璃纯黑';
  return '纯黑背景';
}

// 毛玻璃透明：不设背景色，桌面壁纸直接透出；毛玻璃纯黑：半透明黑底；纯黑背景：不透明黑底
function rootBackground(mode) {
  if (mode === '毛玻璃透明') return {};
  if (mode === '毛玻璃纯黑') return { backgroundColor: 'rgba(0, 0, 0, 0.55)' };
  return { backgroundColor: C.bg };
}

// 卡片底色：纯黑背景用 #111114 面板；毛玻璃两档用半透明白（与参考 订阅流量 同款）
function cardBg() {
  return _styleMode === '纯黑背景' ? C.panel : 'rgba(255, 255, 255, 0.08)';
}

function rootBg() {
  return rootBackground(_styleMode);
}

function layoutMode(ctx) {
  // 版式切换：LAYOUT=v1（默认）| v2（仪表盘版）
  const value = String((ctx.env || {}).LAYOUT || "v1").trim().toLowerCase();
  return value === "v2" ? "v2" : "v1";
}

function svgUri(svg) { return 'data:image/svg+xml,' + encodeURIComponent(svg); }

// 本地 SVG 圆环，不再依赖 quickchart.io（更快、离线可用）
function ringsSvg(values, size, stroke, gap) {
  const h = size / 2;
  let body = '';
  values.forEach((v, i) => {
    const r = h - stroke / 2 - i * (stroke + gap);
    if (r <= stroke / 2) return;
    const c = 2 * Math.PI * r;
    const p = Math.max(0, Math.min(1, Number(v.pct) || 0));
    body += `<circle cx='${h}' cy='${h}' r='${r.toFixed(2)}' fill='none' stroke='${v.color}' stroke-opacity='0.22' stroke-width='${stroke}'/>`;
    if (p > 0) {
      // 用 path 圆弧绘制进度，不依赖 stroke-dasharray
      if (p >= 0.999) {
        body += `<circle cx='${h}' cy='${h}' r='${r.toFixed(2)}' fill='none' stroke='${v.color}' stroke-width='${stroke}'/>`;
      } else {
        const a = p * 2 * Math.PI;
        const x = (h + r * Math.sin(a)).toFixed(2), y = (h - r * Math.cos(a)).toFixed(2);
        body += `<path d='M ${h} ${(h - r).toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 ${p > 0.5 ? 1 : 0} 1 ${x} ${y}' fill='none' stroke='${v.color}' stroke-width='${stroke}' stroke-linecap='round'/>`;
      }
    }
  });
  return svgUri(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${size} ${size}'>${body}</svg>`);
}

// 半圆仪表
function gaugeSvg(pct, color, w) {
  const stroke = 12, r = (w - stroke) / 2, cx = w / 2, cy = w / 2, h = w / 2 + stroke / 2;
  const p = Math.max(0, Math.min(1, Number(pct) || 0));
  const pt = a => [(cx - r * Math.cos(a)).toFixed(2), (cy - r * Math.sin(a)).toFixed(2)];
  const [x0, y0] = pt(0), [x1, y1] = pt(Math.PI), [xp, yp] = pt(Math.PI * p);
  let body = `<path d='M ${x0} ${y0} A ${r} ${r} 0 0 1 ${x1} ${y1}' fill='none' stroke='${color}' stroke-opacity='0.22' stroke-width='${stroke}' stroke-linecap='round'/>`;
  if (p > 0.005) body += `<path d='M ${x0} ${y0} A ${r} ${r} 0 0 1 ${xp} ${yp}' fill='none' stroke='${color}' stroke-width='${stroke}' stroke-linecap='round'/>`;
  return svgUri(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${w} ${h}'>${body}</svg>`);
}

// 近 7 天用量柱状图（最后一根是今天）
function sparkSvg(values, color, w, h) {
  const n = values.length, gap = 3, bw = (w - gap * (n - 1)) / n;
  const max = Math.max(1, ...values.map(v => v || 0));
  let body = '';
  values.forEach((v, i) => {
    const x = (i * (bw + gap)).toFixed(1);
    const bh = v ? Math.max(2, (v / max) * h) : 2;
    const op = v == null ? 0.15 : (i === n - 1 ? 1 : 0.55);
    body += `<rect x='${x}' y='${(h - bh).toFixed(1)}' width='${bw.toFixed(1)}' height='${bh.toFixed(1)}' rx='${Math.min(2, bw / 2).toFixed(1)}' fill='${color}' fill-opacity='${op}'/>`;
  });
  return svgUri(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${w} ${h}'>${body}</svg>`);
}

// 近 7 天分组柱状图（多订阅大号用）
function weekSvg(list, w, h) {
  const n = 7, groupGap = 10, m = list.length || 1;
  const gw = (w - groupGap * (n - 1)) / n;
  const bw = Math.max(2, (gw - 2 * (m - 1)) / m);
  const vals = list.map(s => (s.hist || [null, null, null, null, null, null, s.today]).map(v => v || 0));
  const max = Math.max(1, ...vals.flat());
  let body = '';
  for (let d = 0; d < n; d++) {
    list.forEach((s, k) => {
      const v = vals[k][d] || 0;
      const bh = v ? Math.max(2, (v / max) * (h - 1)) : 2;
      const x = d * (gw + groupGap) + k * (bw + 2);
      const op = v ? (d === n - 1 ? 1 : 0.6) : 0.15;
      body += `<rect x='${x.toFixed(1)}' y='${(h - bh).toFixed(1)}' width='${bw.toFixed(1)}' height='${bh.toFixed(1)}' rx='${Math.min(2.5, bw / 2).toFixed(1)}' fill='${colorOf(k)}' fill-opacity='${op}'/>`;
    });
  }
  return svgUri(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${w} ${h}'>${body}</svg>`);
}

// 进度条：flex 撑满整行宽度（与 订阅流量 同款做法），默认粗 5；thin 时粗 3（3~4 订阅小号用，省高度）
function progressBar(pct, color, thin) {
  const h = thin ? 3 : 5;
  const p = Math.max(0, Math.min(1, Number(pct) || 0));
  const active = Math.max(0.001, p);
  const empty = Math.max(0.001, 1 - p);
  return {
    type: 'stack', direction: 'row', height: h, backgroundColor: C.track, borderRadius: 3,
    children: [
      { type: 'stack', height: h, backgroundColor: color, borderRadius: 3, flex: active, children: [] },
      { type: 'spacer', flex: empty },
    ],
  };
}

function T(value, size, color, weight = 'regular', extra = {}) {
  return { type: 'text', text: String(value), font: { size, weight }, textColor: color || C.text, maxLines: 1, minScale: 0.6, ...extra };
}

function icon(name, color, size = 12) {
  return { type: 'image', src: `sf-symbol:${name}`, width: size, height: size, color };
}

function dot(color) {
  return { type: 'stack', width: 6, height: 6, borderRadius: 3, backgroundColor: color, children: [] };
}

function glass(children, extra = {}) {
  return { type: 'stack', direction: 'column', alignItems: 'start', gap: 6, padding: 12, borderRadius: 20, backgroundColor: cardBg(), children, ...extra };
}

function colorOf(i) { return PALETTE[i % PALETTE.length]; }

function header(list, title, titleExtra = {}) {
  // 最严重的异常状态（已到期优先），右上角用文字角标而不是孤零零一个圆点
  const badList = list.filter(s => status(s).color !== C.ok);
  const worst = badList.find(s => status(s).color === C.fail) || badList[0];
  const badge = worst ? {
    type: 'stack', direction: 'row', alignItems: 'center', gap: 3,
    padding: [2, 7], backgroundColor: status(worst).color, borderRadius: 8,
    children: [T(status(worst).label, 10, '#FFFFFF', 'semibold')],
  } : null;
  return {
    type: 'stack', direction: 'row', alignItems: 'center', gap: 5,
    children: [
      icon('chart.pie.fill', C.accent, 16),
      T(title, 16, C.text, 'bold', titleExtra),
      { type: 'spacer' },
      ...(badge ? [badge] : []),
    ],
  };
}

function bigRemain(t, size) {
  if (t.unlimited) {
    return {
      type: 'stack', direction: 'row', alignItems: 'end', gap: 2,
      children: [T('不限量', size, C.text, 'bold')],
    };
  }
  const b = splitBytes(t.remaining);
  return {
    type: 'stack', direction: 'row', alignItems: 'end', gap: 2,
    children: [T(b.n, size, C.text, 'bold'), T(b.u, Math.round(size * 0.45), C.dim, 'semibold')],
  };
}

function subLine(s) {
  const t = s.traffic;
  const parts = [];
  const e = daysUntil(t.expireAt);
  parts.push(e == null ? '长期有效' : `到期 ${Math.max(0, e)} 天`);
  if (s.nodeCount > 0) parts.push(`${s.nodeCount} 节点`);
  return parts.join(' · ');
}

// 一条订阅的行（多订阅列表用）
function subRow(s, i, barW, opts = {}) {
  const rowGap = opts.gap ?? 4;
  const color = colorOf(i);
  const st = status(s);
  if (!s.traffic) {
    // 4 订阅时无流量行只留一行（名字 + 状态 · 节点数），省出第二行高度
    if (opts.compact) {
      const right = st.label + (s.nodeCount > 0 ? ` · ${s.nodeCount} 节点` : '');
      return {
        type: 'stack', direction: 'row', alignItems: 'center', gap: 5,
        children: [dot(color), T(s.name, 12, C.text, 'bold', { minScale: 0.5 }), { type: 'spacer' }, T(right, 10, st.color, 'semibold')],
      };
    }
    // 无流量行压缩：行间距 4→2、提示字号 10→9（3 订阅中号/大号无流量时不再超高）
    return {
      type: 'stack', direction: 'column', alignItems: 'start', gap: 2,
      children: [
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 5, children: [dot(color), T(s.name, 12, C.text, 'bold', { minScale: 0.5 }), { type: 'spacer' }, T(st.label, 10, st.color, 'semibold')] },
        T(s.nodeCount > 0 ? `${s.nodeCount} 节点 · 未提供流量信息` : (s.error || '读取失败'), 9, C.dim),
      ],
    };
  }
  const t = s.traffic;
  const p = pctLeft(t);
  return {
    type: 'stack', direction: 'column', alignItems: 'start', gap: rowGap,
    children: [
      {
        type: 'stack', direction: 'row', alignItems: 'center', gap: 5,
        children: [
          dot(st.color === C.ok ? color : st.color),
          T(s.name, 12, C.text, 'bold', { minScale: 0.5 }),
          { type: 'spacer' },
          T(fmtBytes(t.remaining), opts.valueSize || 14, C.text, 'bold'),
          ...(p != null ? [T(`  ${Math.round(p * 100)}%`, 10, color, 'bold')] : []),
        ],
      },
      progressBar(p == null ? 1 : p, color),
      ...(opts.detailText ? [T(opts.detailText(s), 9.5, C.dim, 'medium', { minScale: 0.8 })] : []),
      ...(opts.detail ? [T(subLine(s) + (s.today != null ? ` · 今日 ${fmtBytes(s.today)}` : ''), 10, C.dim, 'medium')] : []),
    ],
  };
}

function refreshAt(ctx) {
  const v = Number(ctx.env?.REFRESH_HOURS);
  const h = Number.isFinite(v) ? Math.min(24, Math.max(0.5, v)) : 2;
  return new Date(Date.now() + h * 3600000).toISOString();
}

function titleOf(ctx, list) {
  const t = String(ctx.env?.WIDGET_TITLE || '').trim();
  if (t) return t;
  return list.length === 1 ? list[0].name : '流量监控';
}

function emptyWidget(ctx, message, sub) {
  return {
    type: 'widget', padding: 12, gap: 6, ...rootBg(), refreshAfter: refreshAt(ctx),
    children: [
      { type: 'stack', direction: 'row', alignItems: 'center', gap: 5, children: [icon('chart.pie.fill', C.accent, 16), T('流量监控', 16, C.text, 'bold')] },
      { type: 'spacer' },
      icon('link.badge.plus', C.dim, 22),
      T(message, 14, C.text, 'semibold'),
      T(sub, 10, C.dim, 'regular', { maxLines: 3 }),
      { type: 'spacer' },
    ],
  };
}

/* ---------- 单订阅 ---------- */

function singleSmall(ctx, s) {
  const t = s.traffic;
  const p = pctLeft(t);
  return {
    type: 'widget', padding: 14, gap: 6, ...rootBg(), refreshAfter: refreshAt(ctx),
    children: [
      { type: 'stack', direction: 'row', alignItems: 'center', gap: 5, children: [icon('chart.pie.fill', C.accent, 16), T(s.name, 16, C.text, 'bold', { minScale: 0.5 }), { type: 'spacer' }, dot(status(s).color)] },
      { type: 'spacer', flex: 1 },
      {
        type: 'stack', direction: 'row', alignItems: 'center', gap: 8,
        children: [
          { type: 'stack', direction: 'column', alignItems: 'start', gap: 0, children: [T('剩余流量', 10, C.dim, 'medium'), bigRemain(t, 24)] },
          { type: 'spacer' },
          { type: 'image', src: ringsSvg([{ pct: p == null ? 1 : p, color: C.accent }], 100, 14, 0), width: 44, height: 44 },
        ],
      },
      { type: 'spacer', flex: 1 },
      T(subLine(s), 9.5, C.dim, 'medium'),
      T(s.today != null ? `今日已用 ${fmtBytes(s.today)}` : `更新 ${fmtTime(s.updatedAt)}`, 10, C.dim, 'medium'),
    ],
  };
}

function singleMedium(ctx, s) {
  const t = s.traffic;
  const p = pctLeft(t);
  const daily = dailyBudget(s);
  const kv = (k, v) => ({ type: 'stack', direction: 'column', alignItems: 'start', gap: 1, flex: 1, children: [T(k, 10, C.dim, 'medium'), T(v, 12, C.text, 'semibold')] });
  return {
    type: 'widget', padding: [10, 14], gap: 6, ...rootBg(), refreshAfter: refreshAt(ctx),
    children: [
      header([s], s.name),
      {
        type: 'stack', direction: 'row', alignItems: 'center', gap: 12, flex: 1,
        children: [
          {
            type: 'stack', direction: 'column', alignItems: 'center', gap: 2, width: 96,
            children: [
              { type: 'image', src: ringsSvg([{ pct: p == null ? 1 : p, color: C.accent }], 120, 14, 0), width: 68, height: 68 },
              T(p == null ? (t.unlimited ? '不限量' : '--') : `剩 ${Math.round(p * 100)}%`, 11, C.accent, 'bold'),
            ],
          },
          glass([
            T('剩余流量', 10, C.dim, 'medium'),
            bigRemain(t, 22),
            { type: 'stack', direction: 'row', gap: 8, children: [kv('已用', fmtBytes(t.used)), kv('总量', t.unlimited ? '不限量' : fmtBytes(t.total)), kv('日均可用', daily == null ? '--' : fmtBytes(daily))] },
            T(subLine(s), 10, C.dim, 'medium'),
          ], { flex: 1, gap: 4, padding: [7, 12] }),
        ],
      },
    ],
  };
}

function singleLarge(ctx, s) {
  const t = s.traffic;
  const p = pctLeft(t);
  const daily = dailyBudget(s);
  const cell = (k, v, c) => glass([T(k, 10, C.dim, 'medium'), T(v, 15, c || C.text, 'bold')], { flex: 1, padding: [8, 12], borderRadius: 16, gap: 3 });
  // 纵向撑满：去掉末尾 spacer，改在各段之间插弹性 spacer，多余高度均匀分到间距里（与雷达同款做法）
  const sections = [
    header([s], s.name),
    {
      type: 'stack', direction: 'row', alignItems: 'center', gap: 14,
      children: [
        { type: 'image', src: ringsSvg([{ pct: p == null ? 1 : p, color: C.accent }], 140, 16, 0), width: 88, height: 88 },
        { type: 'stack', direction: 'column', alignItems: 'start', gap: 2, children: [T('剩余流量', 11, C.dim, 'medium'), bigRemain(t, 34), T(p == null ? '' : `剩余 ${Math.round(p * 100)}% · 状态 ${status(s).label}`, 11, C.accent, 'bold')] },
        { type: 'spacer' },
      ],
    },
    progressBar(p == null ? 1 : p, C.accent),
    { type: 'stack', direction: 'row', gap: 8, children: [cell('下载', Number.isFinite(t.download) ? fmtBytes(t.download) : '--'), cell('上传', Number.isFinite(t.upload) ? fmtBytes(t.upload) : '--'), cell('今日已用', s.today == null ? '--' : fmtBytes(s.today))] },
    { type: 'stack', direction: 'row', gap: 8, children: [cell('套餐总量', t.unlimited ? '不限量' : fmtBytes(t.total)), cell('日均可用', daily == null ? '--' : fmtBytes(daily), C.ok), cell('节点', s.nodeCount > 0 ? `${s.nodeCount} 个` : '--')] },
    { type: 'stack', direction: 'row', gap: 8, children: [cell('套餐到期', fmtDate(t.expireAt)), cell('状态', status(s).label, status(s).color)] },
  ];
  const children = [];
  sections.forEach((sec, i) => { if (i) children.push({ type: 'spacer', flex: 1 }); children.push(sec); });
  return {
    type: 'widget', padding: 14, gap: 4, ...rootBg(), refreshAfter: refreshAt(ctx),
    children,
  };
}

/* ---------- 多订阅 ---------- */

// ===== 仪表盘版（v2）渲染器：与环形版共用同一份数据层与卡片组件，
// 仅多订阅时的版式不同，由 LAYOUT 环境变量切换（v1=默认，v2=仪表盘版） =====
// v2 小号自适应尺寸：全部尺寸由订阅数 n 推导，一套版式走 1~4 订阅，
// 不再按数量分叉写布局——n 越大字越小、条越细、边距越紧、4 个时合计行改横排，
// 进度条永远显示（3 个及以上自动变细），剩余高度由 flex:1 spacer 自动均分
function v2SmallScale(n) {
  return {
    pad: n >= 4 ? 10 : 12,
    label: n >= 4 ? 8 : 9,
    big: n <= 2 ? 20 : n === 3 ? 16 : 14,
    name: n >= 4 ? 11 : 12,
    value: 12,
    barThin: n >= 3,            // 3 个及以上用细进度条（粗 3），1~2 个用粗 5
    rowGap: n >= 3 ? 2 : 3,
    summaryInline: n >= 4,      // 4 个时合计行改横排（标签+数字一行），省 10pt 给进度条
    compactNoTraffic: n >= 4,   // 4 个时无流量行只留一行，省出第二行高度
  };
}

function v2MultiSmall(ctx, list) {
  const shown = list.slice(0, 4);
  const n = shown.length;
  const sc = v2SmallScale(n);
  const withT = shown.filter(s => s.traffic && !s.traffic.unlimited && Number.isFinite(s.traffic.remaining));
  const sumRemain = withT.reduce((a, s) => a + s.traffic.remaining, 0);
  const allUnlimited = shown.length > 0 && shown.every(s => s.traffic && s.traffic.unlimited);
  const summary = sc.summaryInline
    ? { type: 'stack', direction: 'row', alignItems: 'end', gap: 4, children: [T('合计剩余', sc.label, C.dim, 'medium'), bigRemain({ remaining: sumRemain, unlimited: allUnlimited }, sc.big)] }
    : { type: 'stack', direction: 'column', alignItems: 'start', gap: 0, children: [T('合计剩余', sc.label, C.dim, 'medium'), bigRemain({ remaining: sumRemain, unlimited: allUnlimited }, sc.big)] };
  // 纵向撑满：各段之间插 flex:1 spacer，多余高度均匀分到每段间距（1~4 订阅都自动平均）
  const sections = [
    { type: 'stack', direction: 'row', alignItems: 'center', gap: 5, children: [icon('chart.pie.fill', C.accent, 16), T(titleOf(ctx, list), 16, C.text, 'bold'), { type: 'spacer' }] },
    summary,
    ...shown.map((s, i) => v2SubRow(s, i, sc)),
  ];
  const children = [];
  sections.forEach((sec, i) => { if (i) children.push({ type: 'spacer', flex: 1 }); children.push(sec); });
  return {
    type: 'widget', padding: sc.pad, gap: 0, ...rootBg(), refreshAfter: refreshAt(ctx),
    children,
  };
}

// v2 小号订阅行（自适应）：名字 + 剩余 + 百分比一行，下面永远带进度条（3 个及以上自动变细）
function v2SubRow(s, i, sc) {
  const color = colorOf(i);
  const st = status(s);
  const p = s.traffic ? pctLeft(s.traffic) : null;
  if (!s.traffic) {
    // 4 订阅时无流量行只留一行（名字 + 状态 · 节点数），省出第二行高度
    if (sc.compactNoTraffic) {
      const right = st.label + (s.nodeCount > 0 ? ` · ${s.nodeCount} 节点` : '');
      return {
        type: 'stack', direction: 'row', alignItems: 'center', gap: 5,
        children: [dot(color), T(s.name, sc.name, C.text, 'bold', { minScale: 0.4 }), { type: 'spacer' }, T(right, 9, st.color, 'semibold')],
      };
    }
    // 无流量行压缩：行间距 2→1、提示字号 9→8（v2 小号 3 订阅无流量时 160pt 超高，3 条提示仍全显示）
    return {
      type: 'stack', direction: 'column', alignItems: 'start', gap: 1,
      children: [
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 5, children: [dot(color), T(s.name, sc.name, C.text, 'bold', { minScale: 0.4 }), { type: 'spacer' }, T(st.label, 9, st.color, 'semibold')] },
        T(s.nodeCount > 0 ? `${s.nodeCount} 节点 · 未提供流量信息` : (s.error || '读取失败'), 8, C.dim),
      ],
    };
  }
  const t = s.traffic;
  return {
    type: 'stack', direction: 'column', alignItems: 'start', gap: sc.rowGap,
    children: [
      {
        type: 'stack', direction: 'row', alignItems: 'center', gap: 5,
        children: [
          dot(st.color === C.ok ? color : st.color),
          T(s.name, sc.name, C.text, 'bold', { minScale: 0.4 }),
          { type: 'spacer' },
          T(fmtBytes(t.remaining), sc.value, C.text, 'bold'),
          ...(p != null ? [T(`  ${Math.round(p * 100)}%`, 10, color, 'bold')] : []),
        ],
      },
      progressBar(p == null ? 1 : p, color, sc.barThin),
    ],
  };
}

function v2MultiMedium(ctx, list) {
  const shown = list.slice(0, 4);
  if (shown.length === 2) {
    return {
      type: 'widget', padding: [9, 11], gap: 5, ...rootBg(), refreshAfter: refreshAt(ctx),
      children: [header(list, titleOf(ctx, list)), { type: 'stack', direction: 'row', gap: 7, flex: 1, children: shown.map((s, i) => detailCard(s, i)) }],
    };
  }
  if (shown.length === 3) {
    return {
      type: 'widget', padding: [9, 11], gap: 5, ...rootBg(), refreshAfter: refreshAt(ctx),
      children: [header(list, titleOf(ctx, list)), { type: 'stack', direction: 'row', gap: 6, flex: 1, children: shown.map((s, i) => compactCard(s, i)) }],
    };
  }
  return {
    type: 'widget', padding: [12, 14], gap: 8, ...rootBg(), refreshAfter: refreshAt(ctx),
    children: [
      header(list, titleOf(ctx, list)),
      {
        type: 'stack', direction: 'row', alignItems: 'center', gap: 12, flex: 1,
        children: [
          { type: 'image', src: ringsSvg(shown.map((s, i) => ({ pct: s.traffic ? (pctLeft(s.traffic) ?? 1) : 0, color: colorOf(i) })), 120, 10, 3), width: 64, height: 64 },
          glass(shown.map((s, i) => subRow(s, i, 190, { valueSize: 11, gap: 1, compact: true })), { flex: 1, gap: 1, padding: [6, 12] }),
        ],
      },
    ],
  };
}

function v2MultiLarge(ctx, list) {
  const shown = list.slice(0, 4);
  const withT = shown.filter(s => s.traffic && !s.traffic.unlimited && Number.isFinite(s.traffic.remaining));
  const sumRemain = withT.reduce((a, s) => a + s.traffic.remaining, 0);
  const allUnlimited = shown.length > 0 && shown.every(s => s.traffic && s.traffic.unlimited);
  const sumToday = shown.reduce((a, s) => a + (s.today || 0), 0);
  const odd = shown.length % 2 === 1;
  const two = shown.length === 2;
  const O = { height: odd ? 128 : (two ? 124 : 120), gap: odd || two ? 2 : 2, padding: [9, 11], name: 12, big: 19, small: 9 };
  const cells = shown.map((s, i) => detailCard(s, i, O));
  if (odd) cells.push(sumCard(shown, sumRemain, sumToday, O, allUnlimited));
  const rows = [];
  // 行高固定，避免 Egern 把整行撑高后卡片上下居中留白
  for (let k = 0; k < cells.length; k += 2) rows.push({ type: 'stack', direction: 'row', alignItems: 'start', gap: 8, height: O.height, children: cells.slice(k, k + 2) });
  if (two) rows.push(weekCard(shown, 112));
  const top = odd ? [] : [{
    type: 'stack', direction: 'row', alignItems: 'end', gap: 6,
    children: [
      T(`${shown.length} 个订阅 合计剩余`, 11, C.dim, 'medium'),
      bigRemain({ remaining: sumRemain, unlimited: allUnlimited }, 20),
      { type: 'spacer' },
      T(`今日已用 ${fmtBytes(sumToday)}`, 11, C.accent, 'semibold'),
    ],
  }];
  // 纵向撑满：去掉末尾 spacer，改在各段之间插弹性 spacer，多余高度均匀分到间距里（与雷达同款做法）
  const sections = [header(list, titleOf(ctx, list)), ...top, ...rows];
  const children = [];
  sections.forEach((s, i) => { if (i) children.push({ type: 'spacer', flex: 1 }); children.push(s); });
  return {
    type: 'widget', padding: [12, 14], gap: 5, ...rootBg(), refreshAfter: refreshAt(ctx),
    children,
  };
}

// v1 小号：原版订阅流量单订阅方块——只显示第一个订阅
// 标题 + 大剩余数字（24 号 Menlo，按剩余比例绿/橙/红）+ 剩余流量行 + 进度条 + 到期时间
function v1SingleSmall(ctx, s) {
  const t = s.traffic;
  if (!t) {
    return {
      type: 'widget', padding: 14, gap: 6, ...rootBg(), refreshAfter: refreshAt(ctx),
      children: [
        header([s], s.name, { minScale: 0.5 }),
        { type: 'spacer', flex: 1 },
        T(s.error || '无法读取流量', 13, C.text, 'semibold'),
        { type: 'spacer', flex: 1 },
      ],
    };
  }
  const p = pctLeft(t);
  const remainColor = t.unlimited ? C.ok : (t.remaining <= 0 ? C.fail : (p != null && p <= 0.2 ? C.warn : C.ok));
  const progress = (p == null && !t.unlimited)
    ? T('服务商仅提供剩余流量', 9, C.dim, 'medium')
    : progressBar(p == null ? 1 : p, C.accent);
  return {
    type: 'widget', padding: [16, 18, 10, 18], gap: 5, ...rootBg(), refreshAfter: refreshAt(ctx),
    children: [
      header([s], s.name, { minScale: 0.5 }),
      { type: 'spacer', flex: 1 },
      T(fmtBytes(t.remaining), 24, remainColor, 'bold', { font: { size: 24, weight: 'bold', family: 'Menlo' }, minScale: 0.58 }),
      { type: 'spacer', flex: 1 },
      {
        type: 'stack', direction: 'row',
        children: [
          T('剩余流量', 11, C.dim, 'medium'),
          { type: 'spacer' },
          T(t.unlimited ? '∞' : (p == null ? '--' : `${Math.round(p * 100)}%`), 11, C.accent, 'semibold'),
        ],
      },
      { type: 'spacer', flex: 1 },
      progress,
      { type: 'spacer', flex: 1 },
      T(`到期时间：${fmtDate(t.expireAt)}`, 11, C.dim, 'medium'),
    ],
  };
}

// 详情卡（两订阅中号 / 大号网格共用）
function detailCard(s, i, o = {}) {
  const F = { name: o.name || 11, big: o.big || 19, small: o.small || 9 };
  const CARD = { flex: 1, height: o.height || 108, gap: o.gap ?? 1, padding: o.padding || [6, 9], borderRadius: 16 };
  // 无流量提示 minScale 1→0.7：报错串 9pt 下 135pt，超大号卡宽 124.5pt/中号 132pt，允许缩进不断行
  const t9 = (txt, c, w) => T(txt, F.small, c || C.dim, w || 'medium', { minScale: 0.7 });
  const color = colorOf(i);
  const st = status(s);
  const right = st.color !== C.ok && s.traffic ? t9(st.label, st.color, 'semibold') : t9(s.nodeCount > 0 ? `${s.nodeCount} 节点` : '-- 节点');
  const head = {
    type: 'stack', direction: 'row', alignItems: 'center', gap: 4,
    children: [dot(st.color === C.ok ? color : st.color), T(s.name, F.name, C.text, 'semibold', { minScale: 0.5 }), { type: 'spacer' }, right],
  };
  if (!s.traffic) return glass([head, { type: 'spacer' }, T(s.nodeCount > 0 && !s.error ? '没有流量信息' : '读取失败', 13, C.dim, 'semibold', { minScale: 1 }), t9(s.error || (s.nodeCount > 0 ? '机场未返回用量' : '稍后自动重试')), { type: 'spacer' }], CARD);
  const t = s.traffic;
  const p = pctLeft(t);
  const daily = dailyBudget(s);
  const e = daysUntil(t.expireAt);
  const b = splitBytes(t.remaining);
  const fc = forecast(s);
  return glass([
    head,
    {
      type: 'stack', direction: 'row', alignItems: 'end', gap: 4,
      children: [
        {
          type: 'stack', direction: 'column', alignItems: 'start', gap: 0,
          children: [
            { type: 'stack', direction: 'row', alignItems: 'end', gap: 2, children: [T(b.n, F.big, C.text, 'bold', { minScale: 1 }), T(b.u, F.small, C.dim, 'semibold', { minScale: 1 })] },
            T(`已用 ${fmtBytes(t.used)} / ${t.unlimited ? '∞' : fmtBytes(t.total)}`, F.small, C.dim, 'medium', { minScale: 0.7 }),
          ],
        },
        { type: 'spacer' },
        {
          type: 'stack', direction: 'column', alignItems: 'center', gap: -4,
          children: [
            { type: 'image', src: gaugeSvg(p == null ? 1 : p, color, 64), width: 40, height: 23 },
            T(p == null ? '∞' : `${Math.round(p * 100)}%`, F.small, color, 'bold', { minScale: 1 }),
          ],
        },
      ],
    },
    {
      type: 'stack', direction: 'row', alignItems: 'end', gap: 5,
      children: [
        { type: 'image', src: sparkSvg(s.hist || [null, null, null, null, null, null, s.today], color, 70, 14), width: 52, height: 12 },
        t9(`今日 ${s.today == null ? '--' : fmtBytes(s.today)}`, C.text, 'semibold'),
      ],
    },
    t9(fc.text, fc.color, 'semibold'),
    t9(e == null ? '长期有效' : `到期 ${Math.max(0, e)} 天`),
  ], CARD);
}

// 紧凑卡（三订阅中号）：窄列，信息精简
function compactCard(s, i) {
  const color = colorOf(i);
  const st = status(s);
  // 无流量提示 minScale 0.8→0.55：最长报错串（15~17 字）8.5pt 下也要缩得进 82pt 卡宽，不断行截断
  const t8 = (txt, c, w) => T(txt, 8.5, c || C.dim, w || 'medium', { minScale: 0.55 });
  const CARD = { flex: 1, height: 108, gap: 2, padding: [7, 8], borderRadius: 16 };
  const head = {
    type: 'stack', direction: 'row', alignItems: 'center', gap: 3,
    children: [dot(st.color === C.ok ? color : st.color), T(s.name, 10, C.text, 'semibold', { minScale: 0.5 })],
  };
  if (!s.traffic) return glass([head, { type: 'spacer' }, T(s.nodeCount > 0 && !s.error ? '没有流量信息' : '读取失败', 12, C.dim, 'semibold'), t8(s.error || (s.nodeCount > 0 ? '机场未返回用量' : '稍后重试')), { type: 'spacer' }], CARD);
  const t = s.traffic;
  const p = pctLeft(t);
  const b = splitBytes(t.remaining);
  const fc = forecast(s);
  const e = daysUntil(t.expireAt);
  return glass([
    head,
    {
      type: 'stack', direction: 'row', alignItems: 'end', gap: 2,
      children: [
        T(b.n, 17, C.text, 'bold', { minScale: 0.7 }), T(b.u, 8.5, C.dim, 'semibold', { minScale: 1 }),
        { type: 'spacer' },
        T(p == null ? '∞' : `${Math.round(p * 100)}%`, 9, color, 'bold', { minScale: 1 }),
      ],
    },
    progressBar(p == null ? 1 : p, color),
    {
      type: 'stack', direction: 'row', alignItems: 'end', gap: 3,
      children: [
        { type: 'image', src: sparkSvg(s.hist || [null, null, null, null, null, null, s.today], color, 70, 14), width: 30, height: 10 },
        t8(`今日 ${s.today == null ? '--' : fmtBytes(s.today)}`, C.text, 'semibold'),
      ],
    },
    t8(fc.text, fc.color, 'semibold'),
    t8(e == null ? '长期' : `到期${Math.max(0, e)}天`),
  ], CARD);
}

// v1 中号：左侧同心圆环 + 合计，右侧玻璃卡列表（≤2 个订阅时每行多一行明细）
function v1MultiMedium(ctx, list) {
  const shown = list.slice(0, 4);
  const n = shown.length;
  const withT = shown.filter(s => s.traffic && !s.traffic.unlimited && Number.isFinite(s.traffic.remaining));
  const sumRemain = withT.reduce((a, s) => a + s.traffic.remaining, 0);
  const allUnlimited = shown.length > 0 && shown.every(s => s.traffic && s.traffic.unlimited);
  const sumToday = shown.reduce((a, s) => a + (s.today || 0), 0);
  const ringStroke = n >= 4 ? 10 : 12;
  const valueSize = n >= 4 ? 11 : (n === 3 ? 13 : 14);
  const rowGap = n >= 4 ? 1 : 3;
  const detailText = n <= 2 ? (s) => {
    const parts = [`今日 ${s.today == null ? '--' : fmtBytes(s.today)}`];
    const d = dailyBudget(s);
    if (d != null) parts.push(`日均 ${fmtBytes(d)}`);
    const e = s.traffic ? daysUntil(s.traffic.expireAt) : null;
    if (e != null) parts.push(`到期 ${Math.max(0, e)} 天`);
    return parts.join(' · ');
  } : null;
  return {
    // 3 订阅无流量中号压缩：组件 gap 8→6、卡片 gap 5→2、卡片边距 6→5（只收紧间距，不动字号）
    type: 'widget', padding: [12, 14], gap: 6, ...rootBg(), refreshAfter: refreshAt(ctx),
    children: [
      header(list, titleOf(ctx, list)),
      {
        type: 'stack', direction: 'row', alignItems: 'center', gap: 12, flex: 1,
        children: [
          {
            type: 'stack', direction: 'column', alignItems: 'center', gap: 3, width: 84,
            children: [
              { type: 'image', src: ringsSvg(shown.map((s, i) => ({ pct: s.traffic ? (pctLeft(s.traffic) ?? 1) : 0, color: colorOf(i) })), 120, ringStroke, 3), width: n >= 4 ? 64 : 66, height: n >= 4 ? 64 : 66 },
              allUnlimited ? { type: 'stack', direction: 'row', alignItems: 'end', gap: 1, children: [T('不限量', 15, C.text, 'bold', { minScale: 0.8 })] } : { type: 'stack', direction: 'row', alignItems: 'end', gap: 1, children: [T(splitBytes(sumRemain).n, 15, C.text, 'bold', { minScale: 0.8 }), T(splitBytes(sumRemain).u, 8, C.dim, 'semibold', { minScale: 1 })] },
              T(`今日 ${fmtBytes(sumToday)}`, 9, C.accent, 'semibold', { minScale: 0.8 }),
            ],
          },
          glass(shown.map((s, i) => subRow(s, i, 190, { valueSize, gap: rowGap, detailText, compact: n >= 4 })), { flex: 1, gap: n >= 4 ? 1 : (n === 3 ? 2 : 6), padding: [5, 12] }),
        ],
      },
    ],
  };
}

// 大号：两列详情卡网格；3 个订阅时第 4 格放合计卡，4 个时顶部一行合计
function sumCard(shown, sumRemain, sumToday, o, allUnlimited) {
  const nodes = shown.reduce((a, s) => a + (s.nodeCount || 0), 0);
  return glass([
    { type: 'stack', direction: 'row', alignItems: 'center', gap: 4, children: [icon('sum', C.accent, 11), T(`${shown.length} 个订阅合计`, 12, C.text, 'semibold', { minScale: 1 })] },
    {
      type: 'stack', direction: 'row', alignItems: 'center', gap: 8,
      children: [
        { type: 'image', src: ringsSvg(shown.map((s, i) => ({ pct: s.traffic ? (pctLeft(s.traffic) ?? 1) : 0, color: colorOf(i) })), 120, 12, 3), width: 56, height: 56 },
        {
          type: 'stack', direction: 'column', alignItems: 'start', gap: 1,
          children: [T('合计剩余', 10, C.dim, 'medium', { minScale: 1 }), bigRemain({ remaining: sumRemain, unlimited: allUnlimited }, 22)],
        },
      ],
    },
    T(`今日已用 ${fmtBytes(sumToday)}`, 10, C.accent, 'semibold', { minScale: 1 }),
    T(nodes ? `共 ${nodes} 节点` : ' ', 10, C.dim, 'medium', { minScale: 1 }),
  ], { flex: 1, height: o.height, gap: 4, padding: o.padding, borderRadius: 16 });
}

function weekCard(shown, height) {
  const chartW = 329 - 14 * 2 - 11 * 2; // 大号可用宽：329 - 组件左右边距 14×2 - 卡片左右边距 11×2
  const now = new Date();
  const wk = ['日', '一', '二', '三', '四', '五', '六'];
  const labels = [];
  for (let i = 6; i >= 0; i--) labels.push(i === 0 ? '今' : wk[new Date(now.getTime() - i * 86400000).getDay()]);
  const legend = shown.map((s, i) => ({ type: 'stack', direction: 'row', alignItems: 'center', gap: 3, children: [dot(colorOf(i)), T(s.name, 9, C.dim, 'medium', { minScale: 0.5 })] }));
  const week = shown.reduce((a, s) => a + (s.hist || []).reduce((x, v) => x + (v || 0), 0), 0);
  return glass([
    {
      type: 'stack', direction: 'row', alignItems: 'center', gap: 6,
      children: [T('近 7 天用量', 11, C.text, 'semibold', { minScale: 1 }), T(`共 ${fmtBytes(week)}`, 10, C.accent, 'semibold', { minScale: 1 }), { type: 'spacer' }, ...legend],
    },
    { type: 'spacer' },
    { type: 'image', src: weekSvg(shown, chartW, Math.max(30, height - 58) + 6), width: chartW, height: Math.max(30, height - 58) },
    { type: 'stack', direction: 'row', gap: 0, children: labels.map((l, i) => T(l, 9, i === 6 ? C.text : C.dim, i === 6 ? 'semibold' : 'medium', { flex: 1, textAlign: 'center', minScale: 1 })) },
  ], { height, gap: 4, padding: [9, 11], borderRadius: 16 });
}

// v1 大号：顶部大圆环 + 合计，下面每个订阅一张玻璃行卡，底部近 7 天用量图
function v1MultiLarge(ctx, list) {
  const shown = list.slice(0, 4);
  const n = shown.length;
  const withT = shown.filter(s => s.traffic && !s.traffic.unlimited && Number.isFinite(s.traffic.remaining));
  const sumRemain = withT.reduce((a, s) => a + s.traffic.remaining, 0);
  const sumToday = shown.reduce((a, s) => a + (s.today || 0), 0);
  const nodes = shown.reduce((a, s) => a + (s.nodeCount || 0), 0);
  // 大号行卡定高：无流量/失败行内容 44.3pt，44 定高装不下，提到 48（4 订阅紧凑行内容少，留 42）
  const rowH = n >= 4 ? 42 : 48;
  const chartH = n >= 4 ? 0 : (n === 3 ? 0 : 86);
  const rows = shown.map((s, i) => glass([subRow(s, i, 290, { detail: false, valueSize: n >= 4 ? 13 : 15, barH: 5, compact: n >= 4 })], { padding: [8, 12], borderRadius: 16, height: rowH, gap: 0 }));
  const summary = {
    type: 'stack', direction: 'row', alignItems: 'center', gap: 14, height: 68,
    children: [
      { type: 'image', src: ringsSvg(shown.map((s, i) => ({ pct: s.traffic ? (pctLeft(s.traffic) ?? 1) : 0, color: colorOf(i) })), 140, n >= 4 ? 10 : 13, 3), width: n >= 4 ? 62 : 64, height: n >= 4 ? 62 : 64 },
      {
        type: 'stack', direction: 'column', alignItems: 'start', gap: 2,
        children: [
          T(`${n} 个订阅 · 合计剩余`, 11, C.dim, 'medium'),
          bigRemain({ remaining: sumRemain }, 28),
          T(`今日已用 ${fmtBytes(sumToday)}${nodes ? ` · ${nodes} 节点` : ''}`, 11, C.accent, 'semibold'),
        ],
      },
      { type: 'spacer' },
    ],
  };
  // 纵向撑满：去掉末尾 spacer，改在各段之间插弹性 spacer，多余高度均匀分到间距里（与雷达同款做法）
  const sections = [header(list, titleOf(ctx, list)), summary, ...rows, ...(chartH ? [weekCard(shown, chartH)] : [])];
  const children = [];
  sections.forEach((s, i) => { if (i) children.push({ type: 'spacer', flex: 1 }); children.push(s); });
  return {
    type: 'widget', padding: [12, 14], gap: 5, ...rootBg(), refreshAfter: refreshAt(ctx),
    children,
  };
}

/* ---------- 锁屏 ---------- */

function lockWidget(list, family) {
  const ok = list.filter(s => s.traffic);
  if (!ok.length) return { type: 'widget', children: [{ type: 'text', text: list.length ? '流量监控：读取失败' : '流量监控：待配置', font: { size: 12, weight: 'semibold' } }] };
  if (family === 'accessoryInline') {
    return { type: 'widget', children: [{ type: 'text', text: ok.map(s => `${s.name} ${fmtBytes(s.traffic.remaining)}`).join(' · '), maxLines: 1, minScale: 0.6 }] };
  }
  if (family === 'accessoryCircular') {
    const s = ok[0];
    const p = pctLeft(s.traffic);
    return {
      type: 'widget', padding: 8, backgroundImage: ringsSvg([{ pct: p == null ? 1 : p, color: 'white' }], 60, 6, 0),
      children: [
        { type: 'spacer' },
        { type: 'text', text: p == null ? '∞' : `${Math.round(p * 100)}%`, font: { size: 14, weight: 'bold' }, textAlign: 'center' },
        { type: 'text', text: splitBytes(s.traffic.remaining).n, font: { size: 9 }, textAlign: 'center', opacity: 0.7, maxLines: 1, minScale: 0.5 },
        { type: 'spacer' },
      ],
    };
  }
  return {
    type: 'widget', padding: [2, 4], gap: 2,
    children: ok.slice(0, 3).map(s => ({
      type: 'stack', direction: 'row', alignItems: 'center', gap: 4,
      children: [
        { type: 'image', src: 'sf-symbol:chart.pie.fill', width: 10, height: 10 },
        { type: 'text', text: `${s.name} ${fmtBytes(s.traffic.remaining)}`, font: { size: 'caption1', weight: 'semibold' }, maxLines: 1, minScale: 0.6 },
        { type: 'spacer' },
        { type: 'text', text: (() => { const e = daysUntil(s.traffic.expireAt); return e == null ? '' : `${Math.max(0, e)}天`; })(), font: { size: 'caption2' }, opacity: 0.7 },
      ],
    })),
  };
}

export default async function (ctx) {
  _styleMode = styleMode(ctx);
  const layout = layoutMode(ctx);
  const list = await loadAll(ctx);
  const family = ctx.widgetFamily || 'systemMedium';
  if (family.startsWith('accessory')) return lockWidget(list, family);
  if (!list.length) return emptyWidget(ctx, '等待订阅地址', '在 Env 里填 SUB1_URL、SUB2_URL…（最多 4 个），或在 SUBSCRIPTION_URL 里用 | 分隔多个地址');
  if (list.length === 1) {
    const s = list[0];
    if (!s.traffic) return emptyWidget(ctx, s.nodeCount > 0 ? `${s.nodeCount} 个可用节点` : '无法读取流量', s.error || '订阅未提供流量信息');
    if (family === 'systemSmall') return layout === 'v1' ? v1SingleSmall(ctx, s) : singleSmall(ctx, s);
    if (family === 'systemLarge' || family === 'systemExtraLarge') return singleLarge(ctx, s);
    return singleMedium(ctx, s);
  }
  if (family === 'systemSmall') return layout === 'v2' ? v2MultiSmall(ctx, list) : v1SingleSmall(ctx, list[0]);
  if (family === 'systemLarge' || family === 'systemExtraLarge') return layout === 'v2' ? v2MultiLarge(ctx, list) : v1MultiLarge(ctx, list);
  return layout === 'v2' ? v2MultiMedium(ctx, list) : v1MultiMedium(ctx, list);
}
