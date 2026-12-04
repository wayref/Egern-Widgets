/**
 * 网络诊断雷达 · 三尺寸（一个文件，一个订阅链接）
 * 中号：原版双栏诊断（本地网络 / 代理出口），原样保留
 * 小号：jnlaoshu NetRadar 极简版（标题 + 内网/本地/节点 + 媒体与 AI 解锁简称），纯黑配色
 * 大号：jnlaoshu NetRadar 卡片网格版（本地/代理双卡片 + 8 通道解锁），纯黑配色；右上角 RULE 徽章已去掉
 * 刷新：环境变量 REFRESH_MINUTES（分钟），三档统一，默认 10
 * Env：WIDGET_STYLE、POLICY_EXIT、REFRESH_MINUTES
 */

// ── 刷新间隔（环境变量 REFRESH_MINUTES，分钟；默认 10，钳制 1–1440）──
function getRefreshMinutes(ctx) {
  const n = Number(String(ctx.env?.REFRESH_MINUTES ?? '').trim());
  if (!Number.isFinite(n) || n <= 0) return 10;
  return Math.min(1440, Math.max(1, n));
}

function refreshAt(minutes) {
  return new Date(Date.now() + minutes * 60000).toISOString();
}

function envOf(ctx, key) {
  const v = ctx.env ? ctx.env[key] : undefined;
  const s = (v === undefined || v === null) ? '' : String(v).trim();
  return s === '' ? undefined : s;
}

// ── WIDGET_STYLE 背景（三档，Env，默认纯黑背景）──
function widgetBackground(ctx) {
  const style = String(envOf(ctx, 'WIDGET_STYLE') || '纯黑背景').trim();
  if (style === '毛玻璃透明') return {};
  if (style === '毛玻璃纯黑') return { backgroundColor: 'rgba(0, 0, 0, 0.55)' };
  return { backgroundColor: '#000000' };
}

const TIMEOUT_MS = 3000;
const commonHeaders = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Cache-Control': 'no-cache, no-store, must-revalidate',
  'Pragma': 'no-cache'
};

export default async function (ctx) {
  const widgetFamily = ctx.widgetFamily || ctx.family || (ctx.widget && ctx.widget.family) || 'medium';
  const familyStr = String(widgetFamily).toLowerCase();
  const isSmall = familyStr.includes('small') || widgetFamily === 0;
  const isLarge = familyStr.includes('large') || widgetFamily === 2;
  if (isSmall) return smallWidget(ctx);
  if (isLarge) return largeWidget(ctx);
  return mediumWidget(ctx);
}

async function smallWidget(ctx) {
  // 小号：jnlaoshu NetRadar 极简版（标题 + 内网/本地/节点 + 媒体与 AI 解锁简称），纯黑配色
  const isSmall = true;
  const isMedium = false;
  const exitPolicy = envOf(ctx, 'POLICY_EXIT');
  const withPol = (o) => exitPolicy ? { ...o, policy: exitPolicy } : o;
    // =========================================================================
    // 🟡 小号与中号模式
    // =========================================================================

    const C = {
      bg: '#000000',
      main: '#FFFFFF',
      sub: '#D1D1D6',
      muted: '#8E8E93',
      gold: '#FF9F0A',
      red: '#FF453A',
      teal: '#30D158',
      blue: '#0A84FF',
      purple: '#BF5AF2',
      cyan: '#64D2FF',
      pingBg: '#2C2C2E',
      proxyGreen: '#30D158',
      divider: '#38383A',
      transparent: '#00000000'
    };

    const mkText = (text, size, weight, color, opts = {}) => {
      const { family: fontFamily, ...restOpts } = opts;
      return { type: "text", text: String(text ?? ""), font: { size, weight, ...(fontFamily ? { family: fontFamily } : {}) }, textColor: color, ...restOpts };
    };
    const mkRow    = (children, gap = 4, opts = {}) => ({ type: "stack", direction: "row", alignItems: "center", gap, children, ...opts });
    const mkIcon   = (src, color, size = 13) => ({ type: "image", src: `sf-symbol:${src}`, color, width: size, height: size });
    const mkSpacer = (length) => length != null ? { type: "spacer", length } : { type: "spacer", flex: 1 };

    const httpGet = async (url) => {
      try {
        const start = Date.now();
        const resp = await ctx.http.get(url, { headers: commonHeaders, timeout: 3500 });
        const text = await resp.text();
        const json = JSON.parse(text);
        return { data: json.data || json, ping: Date.now() - start };
      } catch (e) { return { data: {}, ping: 0 }; }
    };

    const httpGetExit = async (url) => {
      try {
        const start = Date.now();
        const resp = await ctx.http.get(url, withPol({ headers: commonHeaders, timeout: 3500 }));
        const text = await resp.text();
        const json = JSON.parse(text);
        return { data: json.data || json, ping: Date.now() - start };
      } catch (e) { return { data: {}, ping: 0 }; }
    };

    async function timed(fn, timeoutMs = 3500) {
      const start = Date.now();
      try {
        const result = await Promise.race([
          fn(), new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), timeoutMs))
        ]);
        return { ...result, ms: Date.now() - start };
      } catch { return { code: 'ERR', ms: 0 }; }
    }

    async function checkYouTube() { const res = await ctx.http.get(`https://www.youtube.com/generate_204`, withPol({ timeout: 3500, headers: commonHeaders })).catch(() => null); return { code: res?.status === 204 ? 'OK' : 'ERR' }; }
    async function checkNetflix() { const res = await ctx.http.get(`https://www.netflix.com/generate_204`, withPol({ timeout: 3500, headers: commonHeaders, followRedirect: false })).catch(() => null); return { code: (res?.status === 204 || res?.status === 200) ? 'OK' : 'ERR' }; }
    async function checkDisney() { const res = await ctx.http.get(`https://www.disneyplus.com/`, withPol({ timeout: 4500, headers: commonHeaders, followRedirect: false })).catch(() => null); return { code: (res && res.status !== 403) ? 'OK' : 'ERR' }; }
    async function checkSpotify() { const res = await ctx.http.get(`https://open.spotify.com/`, withPol({ timeout: 3500, headers: commonHeaders, followRedirect: false })).catch(() => null); return { code: res && res.status === 200 ? 'OK' : 'ERR' }; }
    async function checkChatGPT() { const res = await ctx.http.get(`https://chatgpt.com/`, withPol({ timeout: 4500, headers: commonHeaders, followRedirect: false })).catch(() => null); return { code: (res && (res.status === 200 || res.status === 302 || res.status === 401 || res.status === 404)) ? 'OK' : 'ERR' }; }
    async function checkClaude() { const res = await ctx.http.get(`https://api.anthropic.com/`, withPol({ timeout: 4500, headers: commonHeaders, followRedirect: false })).catch(() => null); return { code: (res && (res.status === 404 || res.status === 401 || res.status === 200)) ? 'OK' : 'ERR' }; }
    async function checkGemini() {
      const startTime = Date.now();
      try {
        // 探测无 Geo-IP 强前端拦截的底层 API 模型接口
        const res = await ctx.http.get("https://generativelanguage.googleapis.com/v1beta/models", withPol({
          headers: {
            "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
          },
          timeout: 4500
        }));
        // 只要 API 有响应（包含 403），即代表链路畅通且节点解锁成功
        const delay = Date.now() - startTime;
        return { status: 'OK', delay: `${delay}ms` };
      } catch (e) {
        return { status: 'ERR', delay: '--' };
      }
    }
    async function checkGrok() { const res = await ctx.http.get(`https://grok.com/`, withPol({ timeout: 3500, headers: commonHeaders, followRedirect: false })).catch(() => null); return { code: res && res.status === 200 ? 'OK' : 'ERR' }; }

    const getFlagEmoji = (cc) => {
      if (!cc || cc === '--' || cc === 'XX') return "";
      const str = String(cc).toUpperCase();
      if (!/^[A-Z]{2}$/.test(str)) return "";
      return String.fromCodePoint(...[...str].map(c => 127397 + c.charCodeAt(0)));
    };

    const fmtISP = (isp) => {
      if (!isp) return "未知";
      const s = String(isp).toLowerCase();
      const raw = String(isp).replace(/\s*[\(\（]中国[\)\）]\s*/, "").replace(/\s+/g, " ").trim();
      if (/(^|[\s-])(cmcc|cmnet|cmi|mobile)\b|移动/.test(s)) return "中国移动";
      if (/(^|[\s-])(chinanet|telecom|ctcc|ct)\b|电信/.test(s))  return "中国电信";
      if (/(^|[\s-])(unicom|cncgroup|netcom|link)\b|联通/.test(s)) return "中国联通";
      if (/(^|[\s-])(cbn|broadcast)\b|广电/.test(s))             return "中国广电";
      return raw || "未知";
    };

    const getProxyProtocol = () => {
      try {
        const p = ctx.proxy;
        if (!p) return "";
        const proto = p.protocol || p.type || p.proxyType || "";
        const map = { "shadowsocks": "SS", "ss": "SS", "vmess": "VMess", "vless": "VLESS", "trojan": "Trojan", "hysteria": "Hysteria", "hysteria2": "Hysteria2","tuic": "TUIC", "wireguard": "WireGuard", "http": "HTTP", "https": "HTTPS", "socks5": "SOCKS5", "anytls": "AnyTLS" };
        return map[String(proto).toLowerCase()] || String(proto).toUpperCase();
      } catch (e) { return ""; }
    };

    try {
      const d = ctx.device || {};
      const [internalIP, internalIPv6, gatewayIP, wifiSsid, cellularRadio] = [
        d.ipv4?.address, d.ipv6?.address, d.ipv4?.gateway, d.wifi?.ssid, d.cellular?.radio
      ];

      const [localResp, nodeResp, pureResp, ipv6Resp] = await Promise.all([
        httpGet('https://myip.ipip.net/json'),
        httpGetExit(`http://ip-api.com/json/?lang=zh-CN&_t=${Date.now()}`),
        httpGetExit('https://my.ippure.com/v1/info'),
        httpGetExit('https://api64.ipify.org?format=json')
      ]);

      let yt, nf, dp, sp, gpt, cl, gm, gk;
      if (isMedium || isSmall) {
        [yt, nf, dp, sp, gpt, cl, gm, gk] = await Promise.all([
          timed(checkYouTube, 3500), timed(checkNetflix, 3500), timed(checkDisney, 4500), timed(checkSpotify, 3500),
          timed(checkChatGPT, 4500), timed(checkClaude, 4500), timed(checkGemini, 4500), timed(checkGrok, 3500)
        ]);
      }

      const { data: local, ping: localPing } = localResp;
      const { data: node,  ping: nodePing  } = nodeResp;

      const publicIPv6Raw = ipv6Resp.data?.ip || '';
      const publicIPv6    = publicIPv6Raw.includes(':') ? publicIPv6Raw : '';
      const hasLocalIPv6  = !!internalIPv6;
      const currentIpType = (hasLocalIPv6 || publicIPv6) ? 'v4 / v6' : 'IPv4';

      const proxyProtocol = getProxyProtocol();
      const hasProxy      = !!proxyProtocol;

      const locColor = localPing === 0 ? C.muted : (localPing < 60  ? C.teal : localPing < 150 ? C.gold : C.red);
      const nodColor = nodePing  === 0 ? C.muted : (nodePing  < 150 ? C.teal : nodePing  < 300 ? C.gold : C.red);

      const rawISP     = (Array.isArray(local.location) ? local.location[local.location.length - 1] : "") || node?.isp || node?.org;
      const currentISP = fmtISP(rawISP);

      const rawRadio  = cellularRadio ? String(cellularRadio).toUpperCase().trim() : "";
      const radioType = { "GPRS": "2.5G", "EDGE": "2.75G", "WCDMA": "3G", "LTE": "4G", "NR": "5G", "NRNSA": "5G" }[rawRadio] || rawRadio;
      const jumpUrl   = { "中国移动": "leadeon://", "中国电信": "ctclient://", "中国联通": "chinaunicom://" }[currentISP] || "";

      const localCountryRaw = Array.isArray(local.location) ? (local.location[0] || "") : "";
      const nodeCountryCode = (node.countryCode || "").toUpperCase();
      const isDnsLeak  = hasProxy && (localCountryRaw.includes("中国") || localCountryRaw.includes("China")) && nodeCountryCode === "CN";
      const leakLabel  = isDnsLeak ? "⚠️ 泄漏" : "";

      const r1Parts = [internalIP || "未连接", gatewayIP !== internalIP ? gatewayIP : null].filter(Boolean);
      r1Parts.push(`[${currentIpType}]`); 
      const r1Content = r1Parts.join(" / ");

      const locStr    = Array.isArray(local.location) ? local.location.slice(0, 3).join('').trim() : '';
      const r2Content = [local.ip || "获取中...", locStr].filter(Boolean).join(" / ");

      const nodeLoc   = [getFlagEmoji(nodeCountryCode), node.country, node.city].filter(Boolean).join(" ");
      const asnStr    = node.as ? String(node.as).split(' ')[0] : "";
      const r3Content = [node.query || node.ip || "获取中...", nodeLoc, asnStr, proxyProtocol].filter(Boolean).join(" / ");

      const POLICY_REGION = {
        'YouTube': 'HK', 'Netflix': 'SG', 'Disney+': 'SG', 'Spotify': 'US',
        'ChatGPT': 'US', 'Claude':  'US', 'Gemini':  'US', 'Grok':    'US'
      };

      const uf = (res, name) => {
        const isOk = res && (res.code === 'OK' || res.status === 'OK');
        if (isOk) {
          const finalRegion = POLICY_REGION[name] || nodeCountryCode || 'XX';
          return getFlagEmoji(finalRegion) || '🇺🇸';
        }
        return '🚫';
      };

      if (isSmall) {
        const r1Line2       = [gatewayIP !== internalIP ? gatewayIP : null, `[${currentIpType}]`].filter(Boolean).join(" ");
        const r2SmallContent = local.ip || "获取中...";
        const r3SmallContent = [node.query || node.ip || "获取中...", proxyProtocol].filter(Boolean).join(" / ");

        const smallRows = [];
        const pushSmallRow = (icon, color, content) => smallRows.push(
          mkRow([
            icon ? mkIcon(icon, color, 11) : mkSpacer(11),
            mkText(content, 11, "medium", C.sub, { maxLines: 1, flex: 1, minScale: 0.45 })
          ], 5)
        );

        pushSmallRow('house.fill',             C.teal,   internalIP || "未连接");
        if (r1Line2) pushSmallRow(null, null, r1Line2);
        pushSmallRow('location.circle.fill',   C.blue,   r2SmallContent);
        pushSmallRow('network',                C.purple,  r3SmallContent);
        
        pushSmallRow('play.tv.fill', C.blue, `YT ${uf(yt, 'YouTube')} NF ${uf(nf, 'Netflix')} DP ${uf(dp, 'Disney+')} SP ${uf(sp, 'Spotify')}`);
        pushSmallRow('cpu', C.purple, `GPT ${uf(gpt, 'ChatGPT')} CL ${uf(cl, 'Claude')} GM ${uf(gm, 'Gemini')} GK ${uf(gk, 'Grok')}`);

        const smallTitleStr = currentISP ? `${currentISP} · ${wifiSsid || radioType || "未连接"}` : (wifiSsid || radioType || "未连接");

        return {
          type: 'widget', padding: 14, url: jumpUrl || undefined, ...widgetBackground(ctx), refreshAfter: refreshAt(getRefreshMinutes(ctx)),
          children: [
            mkRow([
              mkIcon(wifiSsid ? 'wifi' : 'antenna.radiowaves.left.and.right', C.main, 16),
              mkSpacer(6),
              mkText(smallTitleStr, 16, "heavy", C.main, { maxLines: 1, minScale: 0.5, flex: 1 }),
              ...(hasProxy ? [mkSpacer(4), mkIcon('shield.lefthalf.filled', C.proxyGreen, 12)] : [])
            ], 0),
            mkSpacer(6),
            { type: 'stack', direction: 'column', alignItems: 'start', gap: 2, flex: 1, children: smallRows }
          ]
        };
      }

    } catch (err) {
      return {
        type: 'widget', padding: 12, ...widgetBackground(ctx), refreshAfter: refreshAt(getRefreshMinutes(ctx)),
        children: [
          mkText('网络面板崩溃或超时 ⚠️', 14, "heavy", C.red), mkSpacer(4),
          mkText(String(err.message || err), 11, "medium", C.muted, { maxLines: 5 })
        ]
      };
    }
}

async function largeWidget(ctx) {
  // 大号：jnlaoshu NetRadar 卡片网格版（本地/代理双卡片 + 8 通道解锁），纯黑配色；右上角 RULE 徽章已去掉
  const exitPolicy = envOf(ctx, 'POLICY_EXIT');
  const withPol = (o) => exitPolicy ? { ...o, policy: exitPolicy } : o;
    // =========================================================================
    // 🔴 大号模式
    // =========================================================================
    
    const getFlagEmoji = (cc) => {
      if (!cc || cc === 'XX' || cc === '--' || cc === 'CN') return '🇨🇳';
      return cc.toUpperCase().replace(/./g, char => String.fromCodePoint(char.charCodeAt(0) + 127397));
    };

    const fmtISP = (isp) => {
      if (!isp) return "";
      const s = String(isp).toLowerCase();
      if (s.includes('--') || s === '未知' || s === 'unknown') return "";
      const raw = String(isp).replace(/\s*[\(\（]中国[\)\）]\s*/, "").replace(/\s+/g, " ").trim();
      if (/(^|[\s-])(cmcc|cmnet|cmi|mobile)\b|移动/.test(s)) return "中国移动";
      if (/(^|[\s-])(chinanet|telecom|ctcc|ct)\b|电信/.test(s))  return "中国电信";
      if (/(^|[\s-])(unicom|cncgroup|netcom|link)\b|联通/.test(s)) return "中国联通";
      if (/(^|[\s-])(cbn|broadcast)\b|广电/.test(s))             return "中国广电";
      return raw;
    };




    const C = {
      bg: '#000000',
      cardBg: '#111114',
      cardBorder: '#242429',
      textMain: '#FFFFFF',
      textSub: '#D1D1D6',
      blue: '#0A84FF',
      green: '#30D158',
      purple: '#BF5AF2',
      cyan: '#64D2FF',
      red: '#FF453A',
      warn: '#FF9F0A',
      badgeBg: '#2C2C2E',
      greenBadge: '#111114'
    };


    const httpGet = async (url) => {
      const start = Date.now();
      try {
        const resp = await ctx.http.get(url, { headers: commonHeaders, timeout: TIMEOUT_MS });
        const text = await resp.text();
        const json = JSON.parse(text);
        return { data: json.data || json, ping: Date.now() - start };
      } catch (e) { return { data: {}, ping: 0 }; }
    };

    const httpGetExit = async (url) => {
      const start = Date.now();
      try {
        const resp = await ctx.http.get(url, withPol({ headers: commonHeaders, timeout: TIMEOUT_MS }));
        const text = await resp.text();
        const json = JSON.parse(text);
        return { data: json.data || json, ping: Date.now() - start };
      } catch (e) { return { data: {}, ping: 0 }; }
    };

    async function timed(fn, timeoutMs = TIMEOUT_MS) {
      const start = Date.now();
      try {
        const result = await Promise.race([ fn(), new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), timeoutMs)) ]);
        return { ...result, ms: Date.now() - start };
      } catch { return { code: 'ERR', ms: 0 }; }
    }

    async function checkYouTube() { const res = await ctx.http.get(`https://www.youtube.com/generate_204`, withPol({ timeout: TIMEOUT_MS, headers: commonHeaders })).catch(() => null); return { code: res?.status === 204 ? 'OK' : 'ERR' }; }
    async function checkNetflix() { const res = await ctx.http.get(`https://www.netflix.com/generate_204`, withPol({ timeout: TIMEOUT_MS, headers: commonHeaders, followRedirect: false })).catch(() => null); return { code: (res?.status === 204 || res?.status === 200) ? 'OK' : 'ERR' }; }
    async function checkDisney() { const res = await ctx.http.get(`https://www.disneyplus.com/`, withPol({ timeout: 4500, headers: commonHeaders, followRedirect: false })).catch(() => null); return { code: (res && res.status !== 403) ? 'OK' : 'ERR' }; }
    async function checkSpotify() { const res = await ctx.http.get(`https://open.spotify.com/`, withPol({ timeout: TIMEOUT_MS, headers: commonHeaders, followRedirect: false })).catch(() => null); return { code: res && res.status === 200 ? 'OK' : 'ERR' }; }
    async function checkChatGPT() { const res = await ctx.http.get(`https://chatgpt.com/`, withPol({ timeout: 4500, headers: commonHeaders, followRedirect: false })).catch(() => null); return { code: (res && (res.status === 200 || res.status === 302 || res.status === 401 || res.status === 404)) ? 'OK' : 'ERR' }; }
    async function checkClaude() { const res = await ctx.http.get(`https://api.anthropic.com/`, withPol({ timeout: 4500, headers: commonHeaders, followRedirect: false })).catch(() => null); return { code: (res && (res.status === 404 || res.status === 401 || res.status === 200)) ? 'OK' : 'ERR' }; }
    async function checkGemini() {
      const startTime = Date.now();
      try {
        // 探测无 Geo-IP 强前端拦截的底层 API 模型接口
        const res = await ctx.http.get("https://generativelanguage.googleapis.com/v1beta/models", withPol({
          headers: {
            "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
          },
          timeout: 4500
        }));
        // 只要 API 有响应（包含 403），即代表链路畅通且节点解锁成功
        const delay = Date.now() - startTime;
        return { status: 'OK', delay: `${delay}ms` };
      } catch (e) {
        return { status: 'ERR', delay: '--' };
      }
    }
    async function checkGrok() { const res = await ctx.http.get(`https://grok.com/`, withPol({ timeout: TIMEOUT_MS, headers: commonHeaders, followRedirect: false })).catch(() => null); return { code: res && res.status === 200 ? 'OK' : 'ERR' }; }

    const d = ctx.device || {};
    const localIP = d.ipv4?.address || "127.0.0.1";
    const gatewayIP = d.ipv4?.gateway || "192.168.1.1";
    const wifiSsid = d.wifi?.ssid;
    const cellularRadio = d.cellular?.radio;
    const hasLocalIPv6 = !!d.ipv6?.address;

    const [
      localInfo, nodeInfo, pureInfo, ipv6Resp,
      youtube, netflix, disney, spotify, chatgpt, claude, gemini, grok
    ] = await Promise.all([
      httpGet('https://myip.ipip.net/json'),
      httpGetExit(`http://ip-api.com/json/?lang=zh-CN&_t=${Date.now()}`),
      httpGetExit('https://my.ippure.com/v1/info'),
      httpGetExit('https://api64.ipify.org?format=json'),
      timed(checkYouTube, TIMEOUT_MS), timed(checkNetflix, TIMEOUT_MS), timed(checkDisney, 4500), timed(checkSpotify, TIMEOUT_MS),
      timed(checkChatGPT, 4500), timed(checkClaude, 4500), timed(checkGemini, 4500), timed(checkGrok, TIMEOUT_MS)
    ]);

    const local = localInfo.data || {};
    const node = nodeInfo.data || {};
    
    const proxyIP = node.query || "未知 IP"; 
    const cc = (node.countryCode || "US").toUpperCase();
    const nodeIsp = node.isp || node.org || "未知ISP";
    
    const riskScore = pureInfo.data?.fraudScore || 0;
    const pureScore = 100 - riskScore;
    const activePureColorHex = pureScore >= 80 ? C.green : (pureScore >= 50 ? C.warn : C.red);
    
    const isResidential = pureInfo.data?.isResidential;
    const residentialColorHex = isResidential ? C.green : C.red;
    const asnStr = node.as ? String(node.as).split(' ')[0] : "未知"; 
    const publicIPv6 = ipv6Resp.data?.ip?.includes(':') ? ipv6Resp.data.ip : '';
    const currentIpType = (hasLocalIPv6 || publicIPv6) ? 'v4 / v6' : 'IPv4';
    const locArr = Array.isArray(local.location) ? local.location : [];
    
    let sysCarrier = d.cellular?.carrier || "";
    if (sysCarrier && (sysCarrier.toLowerCase() === 'unknown' || sysCarrier.includes('--') || sysCarrier === '未知')) sysCarrier = "";
    
    let apiISP = (locArr.length > 0 ? locArr[locArr.length - 1] : "") || "";
    if (apiISP && (apiISP.toLowerCase() === 'unknown' || apiISP.includes('--') || apiISP === '未知')) apiISP = "";
    
    const rawISP = wifiSsid ? (apiISP || sysCarrier) : (sysCarrier || apiISP);
    const currentISP = fmtISP(rawISP);
    const ispPrefix = currentISP ? `${currentISP} · ` : ""; 

    let exactLocation = "未知";
    if (locArr.length > 0) {
      let prov = locArr[1] || ""; let city = locArr[2] || "";
      exactLocation = (prov || city) ? (prov === city ? prov : (prov + city)) : (locArr[0] || "中国");
    }
    
    const rawRadio  = cellularRadio ? String(cellularRadio).toUpperCase().trim() : "";
    const radioType = { "GPRS": "2.5G", "EDGE": "2.75G", "WCDMA": "3G", "LTE": "4G", "NR": "5G", "NRNSA": "5G" }[rawRadio] || rawRadio;
    
    const netIconName = wifiSsid ? 'wifi.circle.fill' : (cellularRadio ? 'antenna.radiowaves.left.and.right' : 'wifi.slash');
    const netTitle = wifiSsid ? `${ispPrefix}${wifiSsid}` : (radioType ? `${ispPrefix}${radioType}` : "未连接");

    const POLICY_REGION = {
      'YouTube': 'HK', 'Netflix': 'SG', 'Disney+': 'SG', 'Spotify': 'US',
      'ChatGPT': 'US', 'Claude':  'US', 'Gemini':  'US', 'Grok':    'US'
    };

    const resultInfo = (result, name) => {
      const available = result.code === 'OK' || result.status === 'OK';
      const finalRegion = POLICY_REGION[name] || cc || 'XX';
      return { available, region: available ? finalRegion : '--', ms: result.ms || 0 };
    };

    const allServices = [
      { name: 'YouTube', info: resultInfo(youtube, 'YouTube') }, { name: 'Netflix', info: resultInfo(netflix, 'Netflix') },
      { name: 'Disney+', info: resultInfo(disney, 'Disney+') }, { name: 'Spotify', info: resultInfo(spotify, 'Spotify') },
      { name: 'ChatGPT', info: resultInfo(chatgpt, 'ChatGPT') }, { name: 'Claude',  info: resultInfo(claude, 'Claude') },
      { name: 'Gemini',  info: resultInfo(gemini, 'Gemini') }, { name: 'Grok',    info: resultInfo(grok, 'Grok') }
    ];

    const mkRow = (children, opts = {}) => ({ type: 'stack', direction: 'row', alignItems: 'center', ...opts, children });
    const mkCol = (children, opts = {}) => ({ type: 'stack', direction: 'column', ...opts, children });
    const mkText = (text, size, color, weight = 'regular', opts = {}) => ({ type: 'text', text: String(text), textColor: color, font: { size, weight }, ...opts });
    const mkIcon = (src, color, size = 14, opts = {}) => ({ type: 'image', src: `sf-symbol:${src}`, color, width: size, height: size, ...opts });
    const mkSpacer = (len) => len ? { type: 'spacer', length: len } : { type: 'spacer', flex: 1 };

    const responseColor = (ms, available) => !available ? C.red : (ms >= 1500 ? C.warn : C.textSub);

    const renderDataBlock = (icon, title, value, valColor = C.textMain) => {
      return mkCol([
        mkRow([ mkIcon(icon, C.textSub, 9), mkSpacer(4), mkText(title, 9, C.textSub, 'bold') ], { justifyContent: 'center' }),
        mkSpacer(5), 
        mkText(value, 10, valColor, 'bold', { maxLines: 1, minScale: 0.3 })
      ], { alignItems: 'center', justifyContent: 'center', padding: [6, 4], backgroundColor: C.badgeBg, borderRadius: 6, flex: 1 });
    };

    const ServiceBlock = (item) => {
      const isOk = item.info.available;
      return mkCol([
        mkRow([
          mkText(item.name, 11, C.textMain, 'bold', { flex: 1, maxLines: 1 }),
          { type: 'stack', width: 5, height: 5, borderRadius: 2.5, backgroundColor: isOk ? C.green : C.red }
        ]),
        mkSpacer(8),
        mkRow([
          mkText(item.info.region, 9, C.textSub, 'regular'),
          mkSpacer(),
          mkText(isOk ? `${item.info.ms}ms` : '--', 9, responseColor(item.info.ms, isOk), 'regular', { design: 'monospaced' })
        ])
      ], { backgroundColor: C.cardBg, borderRadius: 8, padding: [8, 8], flex: 1, borderWidth: 1, borderColor: C.cardBorder });
    };

    const headerRow = mkRow([
      mkIcon('waveform.path.ecg', C.blue, 16), mkSpacer(6),
      mkText('网络诊断雷达', 16, C.textMain, 'bold'),
      mkSpacer(),
    ]);

    const localBox = mkCol([
      mkRow([
        mkIcon(netIconName, C.blue, wifiSsid ? 26 : 22), mkSpacer(8),
        mkCol([
          mkText(netTitle, 13, C.textMain, 'bold', { maxLines: 1, minScale: 0.3 }), mkSpacer(4),
          mkRow([ mkIcon('iphone', C.textSub, 10), mkSpacer(4), mkText(localIP, 10, C.textSub, 'regular', { maxLines: 1 }) ]), mkSpacer(2), 
          mkRow([ mkIcon('wifi.router', C.textSub, 11), mkSpacer(3), mkText(gatewayIP, 10, C.textSub, 'regular', { maxLines: 1 }) ])
        ], { alignItems: 'start', flex: 1 }) 
      ]),
      mkSpacer(), 
      mkRow([
        renderDataBlock('network', '本地IP', local.ip || '获取中...'), mkSpacer(6), 
        renderDataBlock('stopwatch', '本地延迟', localInfo.ping ? `${localInfo.ping} ms` : '-- ms', C.green)
      ]),
      mkSpacer(8), 
      mkRow([
        renderDataBlock('mappin.and.ellipse', '地理位置', exactLocation), mkSpacer(6), 
        renderDataBlock('globe', 'IP类型', currentIpType) 
      ])
    ], { flex: 1, backgroundColor: C.cardBg, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.cardBorder });

    const proxyBox = mkCol([
      mkRow([
        mkText(getFlagEmoji(cc), 26, C.textMain), mkSpacer(8),
        mkCol([
          mkText(proxyIP, 13, C.textMain, 'bold', { maxLines: 1, minScale: 0.3 }), mkSpacer(2),
          mkRow([ mkIcon('building.2', C.textSub, 10), mkSpacer(4), mkText(nodeIsp, 10, C.textSub, 'regular', { maxLines: 1 }) ]), mkSpacer(2),
          mkRow([ mkIcon('server.rack', C.textSub, 10), mkSpacer(4), mkText(asnStr, 9, C.textSub, 'regular', { maxLines: 1 }) ]) 
        ], { alignItems: 'start', flex: 1 })
      ]),
      mkSpacer(),
      mkRow([
        renderDataBlock('building.2.fill', 'IP属性', isResidential ? '住宅IP' : '机房IP', residentialColorHex), mkSpacer(6),
        renderDataBlock('stopwatch', '节点延迟', nodeInfo.ping ? `${nodeInfo.ping} ms` : '-- ms', C.purple)
      ]),
      mkSpacer(8), 
      mkRow([
        renderDataBlock('checkmark.shield.fill', '原生状态', isResidential ? '原生' : '非原生', residentialColorHex), mkSpacer(6),
        renderDataBlock('shield.checkerboard', '纯净评分', `${pureScore} / 100`, activePureColorHex) 
      ])
    ], { flex: 1, backgroundColor: C.cardBg, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.cardBorder });

    return {
      type: 'widget', padding: 12, ...widgetBackground(ctx), refreshAfter: refreshAt(getRefreshMinutes(ctx)),
      children: [
        headerRow, mkSpacer(10),
        mkRow([ localBox, mkSpacer(8), proxyBox ], { flex: 1 }), mkSpacer(10),
        mkRow(allServices.slice(0, 4).map(ServiceBlock), { gap: 8 }), mkSpacer(8),
        mkRow(allServices.slice(4, 8).map(ServiceBlock), { gap: 8 })
      ]
    };
}

async function mediumWidget(ctx) {
  // 中号：原版双栏诊断（本地网络 / 代理出口），原样保留，只加 refreshAfter
  // 1. 统一 UI 规范颜色 (全局 C 对象)
  //    背景纯黑，文字与图标统一使用深色模式配色，浅色模式下也不会出现黑底黑字
  const C = {
    bg: '#000000',
    barBg: '#FFFFFF22',
    text: '#FFFFFF',
    dim: '#8E8E93',

    cpu: '#0A84FF',      // 用于左侧本地列
    mem: '#BF5AF2',      // 用于右侧代理列
    disk: '#FF9F0A',     // 用于中危/机房
    netRx: '#30D158',    // 用于纯净/原生住宅 (绿)
    netTx: '#5E5CE6',

    yellow: '#FFD60A',
    red: '#FF453A',
    cyan: '#64D2FF'
  };

  // 背景样式（三档，Env：WIDGET_STYLE，默认纯黑背景）
  const widgetBackground = () => {
    const style = String(ctx.env?.WIDGET_STYLE || '纯黑背景').trim();
    if (style === '毛玻璃透明') return {}; // 不设背景色，桌面壁纸直接透出
    if (style === '毛玻璃纯黑') return { backgroundColor: 'rgba(0, 0, 0, 0.55)' };
    return { backgroundColor: C.bg }; // 纯黑背景
  };

  // 延迟颜色：<100ms 绿，<300ms 橙，其余/超时 红
  const latCol = (v) => {
    const n = parseInt(v);
    if (isNaN(n)) return C.red;
    return n < 100 ? C.netRx : n < 300 ? C.disk : C.red;
  };

  const safeParse = (text) => {
    if (!text) return {};
    try { return JSON.parse(text); } catch { return {}; }
  };

  // IP 地址动态缩短优化函数（防止 IPv6 挤压字号）
  const fmtIP = (ip) => {
    if (!ip || typeof ip !== 'string') return "获取失败";
    if (ip.includes(':') && ip.length > 16) {
      const parts = ip.split(':');
      return parts.length > 2 ? `${parts[0]}:${parts[1]}...${parts[parts.length - 1]}` : ip;
    }
    return ip;
  };

  const fmtProxyISP = (isp) => {
    if (!isp) return "未知";
    let s = String(isp);
    if (/it7/i.test(s)) return "IT7 Network";
    if (/dmit/i.test(s)) return "DMIT Network";
    if (/cloudflare/i.test(s)) return "Cloudflare";
    if (/akamai/i.test(s)) return "Akamai";
    if (/amazon|aws/i.test(s)) return "AWS";
    if (/google/i.test(s)) return "Google Cloud";
    if (/microsoft|azure/i.test(s)) return "Azure";
    if (/alibaba|aliyun/i.test(s)) return "阿里云";
    if (/tencent/i.test(s)) return "腾讯云";
    if (/oracle/i.test(s)) return "Oracle Cloud";
    return s.length > 11 ? s.substring(0, 11) + "..." : s; 
  };

  const getFlag = (code) => {
    if (!code || code.toUpperCase() === 'TW') return '🇨🇳'; 
    if (code.toUpperCase() === 'XX' || code === 'OK') return '✅';
    return String.fromCodePoint(...code.toUpperCase().split('').map(c => 127397 + c.charCodeAt()));
  };

  // 高级浏览器请求头伪装
  const BASE_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
  const commonHeaders = { 
    "User-Agent": BASE_UA, 
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    "Cache-Control": "no-cache"
  };

  const readBody = async (r) => {
    if (!r) return "";
    if (typeof r.body === "string" && r.body.length) return r.body;
    if (typeof r.text === "function") {
      try { const t = await r.text(); return typeof t === "string" ? t : ""; } catch { return ""; }
    }
    return "";
  };

  // 2. 获取本地网络状态
  const d = ctx.device || {};
  const isWifi = !!d.wifi?.ssid;
  let netName = "未连接", netIcon = "antenna.radiowaves.left.and.right";
  
  const netInfo = (typeof $network !== 'undefined') ? $network : (ctx.network || {});
  let localIp = netInfo.v4?.primaryAddress || d.ipv4?.address || "获取失败";
  let gateway = netInfo.v4?.primaryRouter || d.ipv4?.gateway || "无网关";

  if (isWifi) { 
    netName = d.wifi.ssid; 
    netIcon = "wifi"; 
  } else if (d.cellular?.radio) {
    const radioMap = { "GPRS": "2.5G", "EDGE": "2.75G", "WCDMA": "3G", "LTE": "4G", "NR": "5G", "NRNSA": "5G" };
    const cellType = radioMap[d.cellular.radio.toUpperCase().replace(/\s+/g, "")] || d.cellular.radio;
    netName = cellType;
    gateway = "蜂窝内网";
  }

  // 3. 第一阶段实时请求
  const fetchLocal = async () => {
    try {
      const res = await ctx.http.get('https://myip.ipip.net/json', { headers: commonHeaders, timeout: 3500 });
      const body = safeParse(await res.text());
      if (body?.data?.ip) return { ip: body.data.ip, loc: `${body.data.location[1] || ""} ${body.data.location[2] || ""}`.trim() };
    } catch (e) {}
    return { ip: "获取失败", loc: "未知" };
  };

  // ⚡ 关键修改：移除 v4 限制，允许获取 IPv6 落地出口地址
  // 出口检测用哪个策略组，用户在环境变量 POLICY_EXIT 里填，留空用默认
  function envOf(key) {
    const v = ctx.env ? ctx.env[key] : undefined;
    const s = (v === undefined || v === null) ? '' : String(v).trim();
    return s === '' ? undefined : s;
  }
  const exitPolicy = envOf('POLICY_EXIT');

  const fetchProxyRawIP = async () => {
    try {
      const opts = { timeout: 3000 };
      if (exitPolicy) opts.policy = exitPolicy;
      const res = await ctx.http.get('https://ident.me', opts);
      const ip = (await res.text())?.trim();
      return ip || null;
    } catch { return null; }
  };

  const fetchLocalDelay = async () => {
    const start = Date.now();
    try { await ctx.http.get('https://www.baidu.com', { timeout: 2000 }); return `${Date.now() - start} ms`; } catch (e) { return "超时"; }
  };

  const fetchProxyDelay = async () => {
    const start = Date.now();
    try { 
      const opts = { timeout: 2000 };
      if (exitPolicy) opts.policy = exitPolicy;
      await ctx.http.get('https://cp.cloudflare.com/generate_204', opts); 
      return `${Date.now() - start} ms`; 
    } catch (e) { return "超时"; }
  };

  // 执行第一阶段并发请求
  const [localData, proxyRawIP, localDelay, proxyDelay] = await Promise.all([
    fetchLocal(), fetchProxyRawIP(), fetchLocalDelay(), fetchProxyDelay()
  ]);

  // 4. 第二阶段：远端高精地理数据及解锁并发请求
  const currentIP = proxyRawIP || "获取失败";

  const fetchProxyFull = async () => {
    try { 
      const opts = { timeout: 4000 };
      if (exitPolicy) opts.policy = exitPolicy;
      const res = await ctx.http.get(`https://ipapi.co/${currentIP}/json/`, opts); 
      return safeParse(await res.text()); 
    } catch { return {}; }
  };
  const fetchPurityFull = async () => {
    try { 
      const opts = { timeout: 4000 };
      if (exitPolicy) opts.policy = exitPolicy;
      const res = await ctx.http.get('https://my.ippure.com/v1/info', opts); 
      return safeParse(await res.text()); 
    } catch { return {}; }
  };

  const [fullData, purData] = await Promise.all([
    fetchProxyFull(), fetchPurityFull()
  ]);

  const cc = fullData.country_code || "XX";
  
  // 国家/地区高级映射字典
  const ccMap = {
    "CN": "中国", "HK": "香港", "MO": "澳门", "TW": "台湾", "SG": "新加坡", 
    "JP": "日本", "KR": "韩国", "MY": "马来西亚", "TH": "泰国", "VN": "越南", 
    "PH": "菲律宾", "ID": "印尼", "IN": "印度", "AU": "澳大利亚", "NZ": "新西兰",
    "KH": "柬埔寨", "LA": "老挝", "MM": "缅甸", "PK": "巴基斯坦", "BD": "孟加拉",
    "LK": "斯里兰卡", "KZ": "哈萨克斯坦", "UZ": "乌兹别克斯坦", "FJ": "斐济",
    "US": "美国", "CA": "加拿大", "MX": "墨西哥", "BR": "巴西", "AR": "阿根廷", 
    "CL": "智利", "CO": "哥伦比亚", "PE": "秘鲁", "UY": "乌拉圭", "PA": "巴拿马",
    "UK": "英国", "GB": "英国", "DE": "德国", "FR": "法国", "NL": "荷兰", 
    "RU": "俄罗斯", "IT": "意大利", "ES": "西班牙", "CH": "瑞士", "SE": "瑞典", 
    "NO": "挪威", "FI": "芬兰", "DK": "丹麦", "IE": "爱尔兰", "BE": "比利时", 
    "AT": "奥地利", "PL": "波兰", "CZ": "捷克", "HU": "匈牙利", "RO": "罗马尼亚", 
    "UA": "乌克兰", "TR": "土耳其", "GR": "希腊", "PT": "葡萄牙", "BG": "保加利亚",
    "EE": "爱沙尼亚", "LV": "拉脱维亚", "LT": "立陶宛", "LU": "卢森堡", "IS": "冰岛",
    "SK": "斯洛伐克", "SI": "斯洛文尼亚", "HR": "克罗地亚", "RS": "塞尔维亚", "CY": "塞浦路斯",
    "AE": "阿联酋", "SA": "沙特", "IL": "以色列", "ZA": "南非", "EG": "埃及", 
    "MA": "摩洛哥", "KW": "科威特", "QA": "卡塔尔", "OM": "阿曼", "BH": "巴林",
    "NG": "尼日利亚", "KE": "肯尼亚", "GH": "加纳", "DZ": "阿尔及利亚"
  };

// 核心云机房城市高级汉化字典
const cityMap = {
"tokyo": "东京", "osaka": "大阪", "nagoya": "名古屋", "fukuoka": "福冈",
"hong kong": "香港", "hongkong": "香港", "taipei": "台北", "hsinchu": "新竹",
"singapore": "新加坡", "seoul": "首尔", "incheon": "仁川", "macau": "澳门",
"bangkok": "曼谷", "kuala lumpur": "吉隆坡", "manila": "马尼拉", "jakarta": "雅加达",
"ho chi minh city": "胡志明市", "hanoi": "河内", "phnom penh": "金边",
"mumbai": "孟买", "bangalore": "班加罗尔", "chennai": "金奈", "new delhi": "新德里",
"sydney": "悉尼", "melbourne": "墨尔本", "brisbane": "布里斯班", "perth": "珀斯",
"los angeles": "洛杉矶", "san francisco": "旧金山", "new york": "纽约",
"seattle": "西雅图", "sanjose": "圣何塞", "san jose": "圣何塞", "santa clara": "圣克拉拉",
"chicago": "芝加哥", "miami": "迈阿密", "ashburn": "阿什本", "oregon": "俄勒冈",
"dallas": "达拉斯", "atlanta": "亚特兰大", "phoenix": "凤凰城", "houston": "休斯敦",
"denver": "丹佛", "salt lake city": "盐湖城", "las vegas": "拉斯维加斯", "boston": "波士顿",
"toronto": "多伦多", "montreal": "蒙特利尔", "vancouver": "温哥华", "mexico city": "墨西哥城",
"sao paulo": "圣保罗", "rio de janeiro": "里约热内卢", "buenos aires": "布宜诺斯艾利斯", "santiago": "圣地亚哥",
"frankfurt": "法兰克福", "london": "伦敦", "paris": "巴黎", "amsterdam": "阿姆斯特丹",
"manchester": "曼彻斯特", "berlin": "柏林", "munich": "慕尼黑", "hamburg": "汉堡",
"marseille": "马赛", "milan": "米兰", "rome": "罗马", "madrid": "马德里", "barcelona": "巴塞罗那",
"zurich": "苏黎世", "geneva": "日内瓦", "stockholm": "斯德哥尔摩", "oslo": "奥斯陆",
"helsinki": "赫尔辛基", "copenhagen": "哥本哈根", "dublin": "都柏林", "brussels": "布鲁塞尔",
"vienna": "维也纳", "warsaw": "华沙", "prague": "布拉格", "budapest": "布达佩斯",
"moscow": "莫斯科", "st petersburg": "圣彼得堡", "saint petersburg": "圣彼得堡",
"kiev": "基辅", "kyiv": "基辅", "istanbul": "伊斯坦布尔", "lisbon": "里斯本",
"dubai": "迪拜", "abu dhabi": "阿布扎比", "riyadh": "利雅得", "jeddah": "吉达",
"tel aviv": "特拉维夫", "johannesburg": "约翰内斯堡", "cape town": "开普敦", "cairo": "开罗"
};

const cityName = fullData.city || "";
const cnCountry = ccMap[cc.toUpperCase()] || fullData.country_name || "未知";
const cnCity = cityMap[cityName.toLowerCase()] || cityName;

const finalLocationString = (cnCountry === cnCity || cnCity === "")? cnCountry: `${cnCountry} ${cnCity}`;

const finalProxy = {
ip: fullData.ip || currentIP,
loc: `${getFlag(cc)} ${finalLocationString}`.trim(),
isp: fmtProxyISP(fullData.org || fullData.asn),
cc: cc
};
const finalPurity = purData;

// 5. 数据清洗与规范化转换
const isRes = finalPurity?.isResidential;
let nativeText = "未知属性", nativeIc = "questionmark.building.fill", nativeCol = C.dim;
if (isRes === true) { nativeText = "原生住宅"; nativeIc = "house.fill"; nativeCol = C.netRx;}
else if (isRes === false) { nativeText = "商业机房"; nativeIc = "building.2.fill"; nativeCol = C.disk;}

const risk = finalPurity?.fraudScore;
let riskTxt = "无数据", riskCol = C.dim, riskIc = "questionmark.circle.fill";
if (risk!== undefined && risk!== null) {
if (risk >= 70) { riskTxt = `高危 (${risk})`; riskCol = C.red; riskIc = "xmark.shield.fill";}
else if (risk >= 30) { riskTxt = `中危 (${risk})`; riskCol = C.disk; riskIc = "exclamationmark.triangle.fill";}
else { riskTxt = `纯净 (${risk})`; riskCol = C.netRx; riskIc = "checkmark.shield.fill";}
}

const now = new Date();
const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
const TIME_COL = C.dim;

// 6. 抗挤压自适应网格行组件
const Row = (ic, icCol, label, val, valCol) => ({
type: 'stack', direction: 'row', alignItems: 'center', gap: 5,
children: [
{ type: 'image', src: `sf-symbol:${ic}`, color: icCol, width: 13, height: 13},
{ type: 'text', text: label, font: { size: 13, weight: 'regular'}, textColor: C.dim, maxLines: 1, minScale: 0.85},
{ type: 'spacer'},
{ type: 'text', text: val, font: { size: 13, weight: 'medium'}, textColor: valCol, maxLines: 1, minScale: 0.75}
]
});

// 7. UI 输出结构 - 根据尺寸缩放
const family = ctx.widgetFamily || 'medium';
const isLarge = family === 'large';
const isSmall = family === 'small';

// 大号：字体和间距都放大，填满空间；中号：当前尺寸；小号：紧凑布局
const scale = isLarge ? 1.3 : (isSmall ? 0.85 : 1);
const rowFontSize = Math.round(13 * scale);
const headerFontSize = Math.round(16 * scale);
const rowIconSize = Math.round(13 * scale);
const headerIconSize = Math.round(16 * scale);
const rowGap = isLarge ? 18 : (isSmall ? 8 : 8.5);
const colGap = isLarge ? 16 : 10;
const padding = isLarge ? 20 : (isSmall ? 12 : 14);
const headerSpacer = isLarge ? 20 : (isSmall ? 10 : 12);

// 大号用放大的 Row 组件
const RowScaled = (ic, icCol, label, val, valCol) => ({
type: 'stack', direction: 'row', alignItems: 'center', gap: 5,
children: [
{ type: 'image', src: `sf-symbol:${ic}`, color: icCol, width: rowIconSize, height: rowIconSize},
{ type: 'text', text: label, font: { size: rowFontSize, weight: 'regular'}, textColor: C.dim, maxLines: 1, minScale: 0.85},
{ type: 'spacer'},
{ type: 'text', text: val, font: { size: rowFontSize, weight: 'medium'}, textColor: valCol, maxLines: 1, minScale: 0.75}
]
});

const RowToUse = isLarge ? RowScaled : Row;

return {
type: 'widget',
padding: padding,
...widgetBackground(),
refreshAfter: refreshAt(getRefreshMinutes(ctx)),
children: [
{ type: 'stack', direction: 'row', alignItems: 'center', gap: 6, children: [
{ type: 'image', src: 'sf-symbol:waveform.path.ecg', color: C.netRx, width: headerIconSize, height: headerIconSize},
{ type: 'text', text: '网络诊断雷达', font: { size: headerFontSize, weight: 'bold'}, textColor: C.text},
{ type: 'spacer'}
]},
{ type: 'spacer', length: headerSpacer},

{ type: 'stack', direction: 'row', gap: colGap, children: [
// ：本地网络
{ type: 'stack', direction: 'column', gap: rowGap, flex: 1, children: [
RowToUse(netIcon, C.cpu, "环境", netName, C.cpu),
RowToUse("wifi.router.fill", C.cyan, "网关", gateway, C.cyan),
RowToUse("iphone", C.cpu, "内网", fmtIP(localIp), C.cpu),
RowToUse("globe.asia.australia.fill", C.netRx, "公网", fmtIP(localData.ip), C.netRx),
RowToUse("map.fill", C.netRx, "位置", localData.loc, C.netRx),
RowToUse("timer", latCol(localDelay), "延迟", localDelay, latCol(localDelay)),
]},

// 中央垂直分割线
{ type: 'stack', width: 0.5, backgroundColor: C.barBg},

// ：中转代理出口
{ type: 'stack', direction: 'column', gap: rowGap, flex: 1, children: [
RowToUse("paperplane.fill", C.mem, "出口", fmtIP(finalProxy.ip), C.mem),
RowToUse("mappin.and.ellipse", C.red, "落地", finalProxy.loc, C.text),
RowToUse("server.rack", C.cpu, "厂商", finalProxy.isp, C.cpu),
RowToUse(nativeIc, nativeCol, "属性", nativeText, nativeCol),
RowToUse(riskIc, riskCol, "纯净", riskTxt, riskCol),
RowToUse("timer", latCol(proxyDelay), "延迟", proxyDelay, latCol(proxyDelay)),
]}
]},
{ type: 'spacer'}
]
};
}
