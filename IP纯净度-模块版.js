// ============================================================
//  IP纯净度 · Egern 小组件（vfelix7 IP_Purity_Widget，纯黑配色）
//  小号/中号/大号：全部 vfelix7 版（my.ippure.com 数据）
//  刷新：环境变量 REFRESH_MINUTES（分钟），全局统一，默认 10
// ============================================================

// ── 刷新间隔（环境变量 REFRESH_MINUTES，分钟；默认 10，钳制 1–1440）──
function getRefreshMinutes(ctx) {
  const n = Number(String(ctx.env?.REFRESH_MINUTES ?? '').trim());
  if (!Number.isFinite(n) || n <= 0) return 10;
  return Math.min(1440, Math.max(1, n));
}

function refreshAt(minutes) {
  return new Date(Date.now() + minutes * 60000).toISOString();
}

// ── WIDGET_STYLE 背景（三档，Env，默认纯黑背景）──

const IPPURE_API_URL = 'https://my.ippure.com/v1/info';
const SITE_URL = 'https://ippure.com/';
const TIMEOUT = 8000;
const ASN_URL = 'https://stat.ripe.net/data/as-overview/data.json?resource=AS';
const ASN_TIMEOUT = 4000;
const ASN_TTL = 30 * 24 * 3600 * 1000; // 查到的持有者存 30 天
const ASN_RETRY = 3600 * 1000; // 没查到（超时、出错）1 小时后再试，免得每次刷新都多等几秒

// 纯黑配色（用户版）：主白、次灰、弱灰、强调蓝；好绿、坏红、警告橙
const C = {
  bg: '#000000',
  ink: '#FFFFFF',
  soft: '#D1D1D6',
  faint: '#8E8E93',
  good: '#30D158',
  bad: '#FF453A',
  warn: '#FF9F0A',
  accent: '#0A84FF',
  purple: '#BF5AF2',
  cyan: '#64D2FF',
  yellow: '#FFD60A',
};

// 每档的颜色就是 IPPure 官网色条的颜色（Tailwind 的 green-800、green-500、lime-500、yellow-500、orange-500、red-600；
// 官网截图是 Display P3，按 P3 换回 sRGB 后就是这几个值）。max 是这一档的上限，分界值归前一档；
// name 是官网的名称（标签用），short 是两个字的简称（锁屏用）
const BANDS = [
  { max: 15, name: '极度纯净', short: '极净', color: '#166534' },
  { max: 25, name: '纯净', short: '纯净', color: '#22C55E' },
  { max: 40, name: '中性', short: '中性', color: '#84CC16' },
  { max: 50, name: '轻度风险', short: '轻险', color: '#EAB308' },
  { max: 70, name: '中度风险', short: '中险', color: '#F97316' },
  { max: 100, name: '极度风险', short: '极险', color: '#DC2626' },
];

// 全部用系统字体（SF Pro）。行框单位是字号：上沿到基线 0.95，基线到下沿 0.24
const FONT = { ascent: 0.95, descent: 0.24 };
const lineHeight = size => (FONT.ascent + FONT.descent) * size;

const COUNTRY_ZH = {
  HK: '香港', MO: '澳门', TW: '台湾', CN: '中国', JP: '日本', KR: '韩国', SG: '新加坡', MY: '马来西亚',
  TH: '泰国', VN: '越南', PH: '菲律宾', ID: '印尼', IN: '印度', AU: '澳大利亚', NZ: '新西兰', US: '美国',
  CA: '加拿大', MX: '墨西哥', BR: '巴西', AR: '阿根廷', CL: '智利', GB: '英国', IE: '爱尔兰', DE: '德国',
  FR: '法国', NL: '荷兰', BE: '比利时', LU: '卢森堡', CH: '瑞士', AT: '奥地利', IT: '意大利', ES: '西班牙',
  PT: '葡萄牙', SE: '瑞典', NO: '挪威', DK: '丹麦', FI: '芬兰', PL: '波兰', CZ: '捷克', RO: '罗马尼亚',
  BG: '保加利亚', HU: '匈牙利', GR: '希腊', UA: '乌克兰', TR: '土耳其', IL: '以色列', AE: '阿联酋',
  SA: '沙特', QA: '卡塔尔', ZA: '南非', EG: '埃及', NG: '尼日利亚', KZ: '哈萨克斯坦', RU: '俄罗斯',
  PK: '巴基斯坦', BD: '孟加拉',
};

class WidgetError extends Error {
  constructor(title, hint) {
    super(title);
    this.title = title;
    this.hint = hint || '';
  }
}

async function fetchInfo(ctx, cfg) {
  const options = { timeout: TIMEOUT };
  if (cfg.policy) options.policy = cfg.policy;

  let text = '';
  try {
    const response = await ctx.http.get(IPPURE_API_URL, options);
    const status = Number(response.status);
    text = await response.text();
    if (status >= 400) throw httpError(status, cfg);
  } catch (error) {
    if (error instanceof WidgetError) throw error;
    const message = String(error?.message || error || '');
    // Egern 收到 4xx/5xx 时不返回响应，而是抛出「HTTP error! status: 429, body: …」
    const thrown = message.match(/HTTP error!?\s*status:?\s*(\d{3})/i);
    if (thrown) throw httpError(Number(thrown[1]), cfg);
    const where = cfg.policy ? `检查策略「${cfg.policy}」是否可用。` : '检查网络和分流规则。';
    const title = /timed?\s*out|timeout/i.test(message) ? '连接 IPPure 超时' : '连不上 IPPure';
    throw new WidgetError(title, `${where}${shorten(message, 60)}`);
  }

  const data = parseJSON(text);
  if (!data || typeof data !== 'object') throw new WidgetError('IPPure 没返回数据', '接口可能在维护，稍后会自动重试。');
  if (!data.ip) throw new WidgetError('IPPure 没返回 IP', '接口可能在维护，稍后会自动重试。');
  return data;
}

function httpError(status, cfg) {
  if (status === 429) return new WidgetError('IPPure 请求太频繁', '稍后会自动重试，也可以把刷新间隔调大。');
  if (status === 403) {
    const node = cfg.policy ? `（当前策略「${cfg.policy}」）` : '';
    return new WidgetError('IPPure 拒绝了这次请求', `出口可能被它拦截，换个节点试试${node}。`);
  }
  return new WidgetError(`IPPure 出错，HTTP ${status}`, '稍后会自动重试。');
}

// 运营商：用 ASN 去 RIPEstat 查这个 AS 登记的持有者，官网 ASN 那一栏显示的就是它。
// IPPure 接口的 asOrganization 有时是这段 IP 的使用方：比如 IIJ（AS2497）分给 Stacks Inc. 的地址，
// 官网写 Internet Initiative Japan Inc.，接口给的是 Stacks Inc.。
// 按 ASN 缓存在 ctx.storage：查到的存 30 天；没查到记下来，1 小时后再试，期间沿用上次查到的名称。
// 从不抛错，拿不到就返回空字符串，外面退回 asOrganization
async function asHolder(ctx, cfg, asn) {
  const num = Number(asn);
  if (!(num > 0)) return '';
  const key = `ippure_as_holder_${num}`;
  const now = Date.now();
  const cached = storageGet(ctx, key);
  const known = cached && typeof cached === 'object' ? String(cached.name || '') : '';
  if (cached && now - Number(cached.ts || 0) < (cached.failed ? ASN_RETRY : ASN_TTL)) return known;
  try {
    const options = { timeout: ASN_TIMEOUT };
    if (cfg.policy) options.policy = cfg.policy;
    const response = await ctx.http.get(ASN_URL + num, options);
    const name = holderName(parseJSON(await response.text())?.data?.holder);
    storageSet(ctx, key, { name, ts: now });
    return name;
  } catch {
    storageSet(ctx, key, { name: known, ts: now, failed: true });
    return known;
  }
}

// RIPEstat 的 holder 多是「AS 名 + 持有者」：ARIN 的写成「CLOUDFLARENET - Cloudflare, Inc.」，
// APNIC、RIPE 的写成「IIJ Internet Initiative Japan Inc.」「OVH OVH SAS」。去掉前面的 AS 名
// （全是大写字母、数字、连字符的那一段），只留持有者；剩下的像地址（「No.31,Jin-rong Street」）就不要
function holderName(holder) {
  const text = String(holder || '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  const dash = text.indexOf(' - ');
  if (dash > 0) return text.slice(dash + 3).trim();
  const parts = text.match(/^([A-Z0-9][A-Z0-9_-]*) (.+)$/);
  const rest = parts ? parts[2] : '';
  const name = rest && (/[a-z]/.test(rest) || rest.toUpperCase().includes(parts[1])) ? rest : text;
  return /\d\s*,|^No\.?\s*\d/i.test(name) ? '' : name;
}

// Egern 的 ctx.storage 读写 JSON；用不了就当没有缓存
function storageGet(ctx, key) {
  try {
    return ctx.storage.getJSON(key) ?? null;
  } catch {
    return null;
  }
}

function storageSet(ctx, key, value) {
  try {
    ctx.storage.setJSON(key, value);
  } catch {
    // 存不了下次再查
  }
}

function buildModel(data, cfg, holder) {
  const ip = String(data.ip);
  const score = readScore(data.fraudScore);
  const code = String(data.countryCode || '').trim().toUpperCase();
  const country = COUNTRY_ZH[code] || String(data.country || code || '未知地区');
  const city = String(data.city || data.region || '').trim();
  const sameAsCountry = !city || [country, data.country, code].some(x => x && String(x).toLowerCase() === city.toLowerCase());

  return {
    ip,
    shownIP: cfg.markIP ? maskIP(ip) : ip,
    isV6: ip.includes(':'),
    score,
    band: score === null ? null : BANDS.find(band => Math.round(score) <= band.max),
    flag: flagEmojiV(code),
    country,
    city: sameAsCountry ? '' : city,
    asn: Number(data.asn) > 0 ? `AS${Number(data.asn)}` : '',
    org: holder || String(data.asOrganization || '').trim(),
    residential: readBool(data.isResidential),
    broadcast: readBool(data.isBroadcast),
    name: cfg.policy,
    policy: cfg.policy,
    time: clock(),
    refreshMinutes: cfg.refreshMinutes,
  };
}

function readScore(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : null;
}

// IP 数字颜色跟色条徽章用同一档位（BANDS：15/25/40/50/70/100），只是颜色提亮以便黑底上看清。
// 档位和徽章完全一致：39% 是 26-40「中性」档，徽章是青柠绿，IP 也是青柠绿，不再出现徽章绿、IP 黄的不一致。
// 0-15 极净 #166534→亮绿、16-25 纯净 #22C55E、26-40 中性 #84CC16 青柠绿、41-50 轻险 #EAB308→亮黄、51-70 中险 #F97316→亮橙、71-100 极险 #DC2626→亮红；没评分时白色
function ipColor(m) {
  if (m.score === null || m.score === undefined) return C.ink;
  if (m.band) {
    switch (m.band.max) {
      case 15: return '#30D158';
      case 25: return '#22C55E';
      case 40: return '#84CC16';
      case 50: return '#FFD60A';
      case 70: return '#FF9F0A';
      default: return '#FF453A';
    }
  }
  const s = Math.round(m.score);
  if (s <= 15) return '#30D158';
  if (s <= 25) return '#22C55E';
  if (s <= 40) return '#84CC16';
  if (s <= 50) return '#FFD60A';
  if (s <= 70) return '#FF9F0A';
  return '#FF453A';
}

function readBool(value) {
  if (value === true || value === 'true' || value === 1) return true;
  if (value === false || value === 'false' || value === 0) return false;
  return null;
}

// 原生 / 广播，住宅 / 机房：对代理用户有利的一侧用 good 的绿，另一侧用 bad 的粉，跟官网一样。
// short 用在小号、中号的底行，long 用在大号的详情里（不加说明，机房、广播后面不再解释）
function traits(m) {
  const list = [];
  if (m.broadcast !== null) {
    list.push(m.broadcast
      ? { icon: 'dot.radiowaves.left.and.right', short: '广播', long: '广播 IP', good: false }
      : { icon: 'checkmark.seal.fill', short: '原生', long: '原生 IP', good: true });
  }
  if (m.residential !== null) {
    list.push(m.residential
      ? { icon: 'house.fill', short: '住宅', long: '住宅宽带', good: true }
      : { icon: 'server.rack', short: '机房', long: '机房', good: false });
  }
  return list;
}

// ───────────────────────────── 小工具 ─────────────────────────────

function parseJSON(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function shorten(value, max) {
  const text = String(value ?? '').replace(/^\w*Error:\s*/, '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function maskIP(ip) {
  if (ip.includes(':')) {
    const parts = ip.split(':').filter(Boolean);
    return parts.length >= 3 ? `${parts[0]}:${parts[1]}:••:${parts[parts.length - 1]}` : ip;
  }
  const parts = ip.split('.');
  return parts.length === 4 ? `${parts[0]}.${parts[1]}.••.${parts[3]}` : ip;
}

function flagEmojiV(code) {
  if (!/^[A-Z]{2}$/.test(code)) return '🌐';
  return String.fromCodePoint(...[...code].map(char => 127397 + char.charCodeAt(0)));
}

function clock() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}


// ───────────────────────────── DSL ─────────────────────────────

// 文字一律用系统字体（不写 family）
function T(text, size, color, weight = 'regular', extra = {}) {
  const el = { type: 'text', text: String(text), font: { size, weight }, maxLines: 1 };
  if (color) el.textColor = color;
  return { ...el, ...extra };
}

function row(children, extra = {}) {
  return { type: 'stack', direction: 'row', alignItems: 'center', children: children.filter(Boolean), ...extra };
}

function col(children, extra = {}) {
  return { type: 'stack', direction: 'column', alignItems: 'start', children: children.filter(Boolean), ...extra };
}

function spacer(length) {
  return length === undefined ? { type: 'spacer' } : { type: 'spacer', length };
}

function icon(name, size, color) {
  const el = { type: 'image', src: `sf-symbol:${name}`, width: size, height: size };
  if (color) el.color = color;
  return el;
}

function center(child, height) {
  return row([spacer(), child, spacer()], height ? { height } : {});
}

// ───────────────────────────── 色条 ─────────────────────────────

const TICKS = [0, 15, 25, 40, 50, 70, 100];
const TICK_GRAY = '#888888'; // 官网刻度的灰，白底和深色底上都看得清，所以 SVG 不用分深浅模式
const SVG_FONT = "-apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";

// 色条参数（pt，按 iPhone 15/16 的尺寸）：width 是画布宽度，inset 是色条离画布左右两边的距离。
// 画布一直伸到小组件右边缘（小号、大号左右都伸到边），色条两端仍跟上下几行的内容对齐，
// 100 才能像官网那样居中在色条末端、往外伸出一点。font 是标签字号，bar 是色条厚度，tick 是刻度字号（0 不画刻度）
const METER = {
  small: { width: 158, inset: [13, 13], font: 10, bar: 4, tick: 0 }, // 小号的纯净度只当配角，缩小、不画刻度
  medium: { width: 148, inset: [0, 16], font: 11, bar: 6, tick: 8.5 },
  large: { width: 338, inset: [16, 16], font: 15, bar: 8, tick: 11 }, // 比 IP（22）小，不跟 IP 抢
};

// 分数在色条上的位置（0–1）：每档占六分之一，档内按分数线性。官网就是这样：61 分在 50–70 这档的 55% 处
function position(score, band) {
  const i = BANDS.indexOf(band);
  const lo = i === 0 ? 0 : BANDS[i - 1].max;
  return (i + (score - lo) / (band.max - lo)) / BANDS.length;
}

// 粗估文字宽度，单位是字号：数字 0.62，% 0.9，空格 0.28，中文 1
function textEm(text) {
  let em = 0;
  for (const ch of text) em += /\d/.test(ch) ? 0.62 : ch === '%' ? 0.9 : /\s/.test(ch) ? 0.28 : /[　-鿿]/.test(ch) ? 1 : 0.62;
  return em;
}

// 色条画成 SVG，比例照官网量的：标签高 1.5 个字号，左右各留 0.75 个字号，圆角 0.2 个字号，
// 分数和档位名之间空两个空格；小三角宽 0.7、高 0.5 个字号，尖端离色条 0.08 个字号；
// 六档等宽、连在一起、两端直角；刻度在色条下方，跟官网一样 0 靠左对齐色条左端，100 居中在色条右端，其余对准分界。
// 标签以分数位置为中心，碰到色条两端就停在边上；小三角的尖端仍然指着分数位置，
// 底边最多挪到标签的边上（压住圆角，像对话气泡的尾巴）。没有分数时（IPv6 或接口没给）是灰色标签写原因，不画小三角
function meterSvg(m, p) {
  const W = p.width;
  const f = p.font;
  const r = n => Math.round(n * 100) / 100;
  const x0 = p.inset[0];
  const x1 = W - p.inset[1];
  const segment = (x1 - x0) / BANDS.length;
  const badgeH = Math.round(f * 1.5);
  const arrowW = Math.round(f * 0.7);
  const arrowH = Math.round(f * 0.5);
  const barY = badgeH + arrowH + Math.max(1, Math.round(f * 0.08));
  // 刻度：色条下面空 0.35 个字号，数字高 0.7 个字号。真机上量过，Egern 画刻度数字比写的基线低约 0.17 个字号
  // （标签里的粗体字没有这个偏差），所以基线先往上挪回来；画布底下再多留 0.3 个字号，偏差再大一点也不会被裁
  const tickShift = p.tick * 0.17;
  const tickBase = barY + p.bar + Math.round(p.tick * 0.35) + p.tick * 0.7 - tickShift;
  const height = p.tick ? Math.ceil(tickBase + tickShift + p.tick * 0.3) : barY + p.bar + 1;

  // 相邻两段多画半点，免得接缝处透出底色
  const bar = BANDS.map((band, i) => {
    const w = segment + (i < BANDS.length - 1 ? 0.5 : 0);
    return `<rect x="${r(x0 + i * segment)}" y="${barY}" width="${r(w)}" height="${p.bar}" fill="${band.color}"/>`;
  }).join('');

  const ticks = !p.tick ? '' : TICKS.map((t, i) => {
    const anchor = i === 0 ? 'start' : 'middle';
    return `<text x="${r(x0 + i * segment)}" y="${r(tickBase)}" text-anchor="${anchor}" font-size="${p.tick}" fill="${TICK_GRAY}">${t}</text>`;
  }).join('');

  // 分数和档位名之间用两个不换行空格：普通空格在 SVG 文字里会合并成一个
  const score = m.score === null ? null : Math.round(m.score);
  const label = score === null ? (m.isV6 ? 'IPv6 不评分' : '暂无评分') : `${score}%\u00A0\u00A0${m.band.name}`;
  const fill = score === null ? TICK_GRAY : m.band.color;
  const bw = Math.ceil((textEm(label) + 1.5) * f);
  const x = score === null ? (x0 + x1) / 2 : x0 + position(score, m.band) * (x1 - x0);
  const bx = Math.min(Math.max(x - bw / 2, x0), x1 - bw);
  let badge = `<rect x="${r(bx)}" y="0" width="${bw}" height="${badgeH}" rx="${r(f * 0.2)}" fill="${fill}"/>` +
    `<text x="${r(bx + bw / 2)}" y="${r(badgeH / 2 + f * 0.36)}" text-anchor="middle" font-size="${f}" font-weight="700" fill="#FFFFFF">${label}</text>`;
  if (score !== null) {
    const base = Math.min(Math.max(x, bx + arrowW / 2), bx + bw - arrowW / 2);
    const tip = Math.min(Math.max(x, x0 + 0.5), x1 - 0.5);
    badge += `<path d="M${r(base - arrowW / 2)} ${badgeH - 0.5}L${r(base + arrowW / 2)} ${badgeH - 0.5}L${r(tip)} ${badgeH + arrowH}Z" fill="${fill}"/>`;
  }

  // 宽高写成 3 倍：万一 Egern 按图片自身尺寸栅格化，缩到框里也够清楚；坐标都在 viewBox 里，单位是 pt
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * 3}" height="${height * 3}" viewBox="0 0 ${W} ${height}" font-family="${SVG_FONT}">${bar}${ticks}${badge}</svg>`;
  return { svg, height, badgeH };
}

// 色条图片：横向铺满，按宽度等比缩放（contain）。Egern 不告诉脚本小组件有多宽，
// 所以框比画布高 12%：最宽的手机（Pro Max）上也是宽度先铺满，别的手机上下各空出一点。
// 位置都按比例，不会偏；宽一些的手机上字也跟着大一点，色条两端跟内容最多差一点。框有 flex，所以这一行写明高度
function meter(m, p) {
  const { svg, height, badgeH } = meterSvg(m, p);
  const frame = Math.ceil(height * 1.12);
  const src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg).replace(/'/g, '%27');
  const view = row([{ type: 'image', src, resizable: true, resizeMode: 'contain', flex: 1, height: frame }], { height: frame });
  return { view, frame, height, badgeH };
}

// ───────────────────────────── 布局 ─────────────────────────────

function placeRow(m, size, withCity) {
  return row([
    T(m.flag, size),
    // 国家名 minScale 0.6：最长英文国名 16pt 全宽约 252pt Inter / 262pt estimate，带城市时可用约 191pt；0.6 压到约 157pt 才装得下
    T(m.country, size, C.ink, 'semibold', { minScale: 0.6 }),
    withCity && m.city ? T(m.city, size, C.soft, 'regular', { minScale: 0.6 }) : null,
    spacer(),
  ], { gap: 5 });
}

// 标题行：IP纯净度 16 号加粗（与其它小组件标题一致），右上角不显示更新时间
function titleRow() {
  return row([T('IP纯净度', 16, C.ink, 'bold')]);
}

// IP 是这台出口的身份，用深色大字，不再当成次要信息；没打码的 IPv6 很长，允许缩得更小。
// 未打码 IPv6 最长 39 字：20pt 全宽约 429pt，小号可用 129pt、中号左栏约 155pt，
// 0.4 的底只能压到约 172/206pt，塞不下；0.28 压到约 120/144pt 才够，0.3 只余不到 1pt 太险。
// 长度 > 18 的只有未打码 IPv6（打码后 ≤17、IPv4 ≤15），这一档只影响它
function ipText(m, size, extra = {}) {
  return T(m.shownIP, size, ipColor(m), 'bold', { minScale: m.shownIP.length > 18 ? 0.28 : 0.6, ...extra });
}

// 「标签 + 值」一行：标签浅灰小字、固定宽度，几行的值从同一条竖线开始。
// 值带 flex（文字在格子里才会靠左、太长时才能缩小），所以这一行会被撑高，用的地方要写明高度
function field(label, value, labelWidth, labelSize) {
  return row([
    { type: 'stack', direction: 'row', width: labelWidth, children: [T(label, labelSize, C.faint, 'medium'), spacer()] },
    { ...value, flex: 1 },
  ], { gap: 6 });
}

// 粗估文字宽度，用来判断运营商名称会不会折成两行（中文 1 个字号，大写和数字 0.64，小写 0.53）
function estimateWidth(text, size) {
  let em = 0;
  for (const ch of text) em += /[　-鿿]/.test(ch) ? 1 : /[A-Z0-9]/.test(ch) ? 0.64 : /[a-z]/.test(ch) ? 0.53 : 0.3;
  return em * size;
}

// 运营商名太长时的处理：先看整串能不能显示（原样装下、缩到一行、或按词分行装进 maxLines 行），
// 能就原样返回；不能就按词截断：把能装进 maxLines 行的整词留下来、末尾加省略号，
// 丢掉的词有省略号标着，不会像原来那样被 maxLines 静默截掉一整个词。
// 纯中文无空格是一整个词，分行也分不开（70 字在小号上 0.5 压到底还要 3 行），minScale 再低就没法看了，
// 所以单个词缩到底仍超宽时退回逐字截成一行加省略号。
// 省略号按 1 个字号留宽：量尺里 '…' 就是 1em，按 0.3 估会超。
function fitOrg(text, size, avail, minScale, maxLines) {
  const words = String(text).split(/\s+/).filter(Boolean);
  if (!words.length) return text;
  const space = estimateWidth(' ', size);
  const widths = words.map(w => estimateWidth(w, size));
  const total = widths.reduce((a, w) => a + w, 0) + space * (words.length - 1);
  if (total <= avail) return text;
  if (total * minScale <= avail) return text; // 缩到一行能装下
  if (maxLines > 1) {
    // 按词贪心分行（按 minScale 后的宽度算）：最长词一行装不下、或行数不够就按词截断
    let lines = 1;
    let cur = 0;
    for (const w of widths) {
      const ww = w * minScale;
      if (ww > avail) return truncateOrg(text, size, avail);
      const add = cur === 0 ? ww : cur + space * minScale + ww;
      if (add > avail) {
        lines += 1;
        cur = ww;
        if (lines > maxLines) return truncateOrgWords(text, size, avail, minScale, maxLines);
      } else cur = add;
    }
    return text;
  }
  return truncateOrg(text, size, avail);
}

// 按词截断：按 minScale 后的宽度把整词装进 maxLines 行，装得下的词全留、末尾加省略号；
// 一个整词都装不下（单个词缩到底仍超宽，如无空格的纯中文长名）时退回逐字截断。
// 返回的文本按同样的分行一定装得下，Egern 不会再静默丢词。
function truncateOrgWords(text, size, avail, minScale, maxLines) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const space = estimateWidth(' ', size);
  let lines = 1;
  let cur = 0;
  const kept = [];
  for (const w of words) {
    const ww = estimateWidth(w, size) * minScale;
    if (ww > avail) return truncateOrg(text, size, avail);
    const add = cur === 0 ? ww : cur + space * minScale + ww;
    if (add > avail) {
      lines += 1;
      if (lines > maxLines) break;
      cur = ww;
    } else cur = add;
    kept.push(w);
  }
  if (!kept.length || kept.length === words.length) return kept.length ? text : truncateOrg(text, size, avail);
  return kept.join(' ') + '…';
}

// 按可用宽度截成一行：逐字累加，留出 1 个字号给省略号
function truncateOrg(text, size, avail) {
  let out = '';
  let w = 0;
  for (const ch of text) {
    const cw = estimateWidth(ch, size);
    if (w + cw + size > avail) break;
    out += ch;
    w += cw;
  }
  return out + '…';
}

// 图标用 good / bad 的颜色，文字一律正文色
// 徽章样式：图标 + 文字都用好坏对应的颜色，带深色底圆角，字比以前大一号
// （只在小号/中号的底行用，大号走 detail 行，不受影响）
function traitView(t, size) {
  const color = t.good ? C.good : C.bad;
  return row([
    icon(t.icon, size + 4, color),
    T(t.short, size + 5, color, 'bold', { minScale: 0.6 }),
  ], { gap: 4 });
}

function root(children, padding, m) {
  const bg = m.bgStyle === '毛玻璃透明' ? undefined
    : m.bgStyle === '毛玻璃纯黑' ? 'rgba(0, 0, 0, 0.55)' : '#000000';
  const w = {
    type: 'widget',
    padding,
    gap: 0,
    url: SITE_URL,
    refreshAfter: refreshAt(m.refreshMinutes),
    children: children.filter(Boolean),
  };
  if (bg !== undefined) w.backgroundColor = bg;
  return w;
}

// 标题行：国旗、国家（次要色）、城市（浅色），右边是名称和时间（浅色）。字比 IP 小，只当说明，不跟 IP 抢
function captionRow(m, size, withCity, name) {
  return row([
    T(m.flag, size),
    // 国家名 minScale 0.5：COUNTRY_ZH 未覆盖的长英文国名（如 Central African Republic 12pt 全宽约 138pt Inter / 151pt estimate、
    // Saint Vincent and the Grenadines 约 189/196pt），小号可用约 111pt；0.6 压最长名仍超约 7pt，0.5 压到约 98pt 才装得下
    T(m.country, size, C.soft, 'semibold', { minScale: 0.5 }),
    withCity && m.city ? T(m.city, size, C.faint, 'medium', { minScale: 0.6 }) : null,
    spacer(),
    name ? T(name, size - 1, C.faint, 'medium', { minScale: 0.7 }) : null,
  ], { gap: 5 });
}

// IP 单独一行。行里有 flex 的文字，所以写明行高（不能小于字的行高，否则会被缩小）
function heroIP(m, size) {
  return row([ipText(m, size, { flex: 1 })], { height: Math.ceil(lineHeight(size)) });
}

// 小号 IP 下面的运营商：不加标签，跟 IP 左对齐，用次要色当补充说明；放不下时自己折成两行。
// 不用 flex、不写行高：写死两行高度时，一行放得下的名称会在框里上下居中，跟 IP 之间平白多出半行空隙；
// 后面垫一个 spacer，这一行才会铺满、文字靠左。
// minScale 0.45：70 字长名按单词分两行最长行约 209pt，0.5 压到约 104pt 本来够，
// 但 estimate 把大写按 0.64em 估、真机/Inter 大写约 0.68em，3 个 18 字母全大写单词两词一行实际要约 131pt、
// 0.5 压完仍超 129pt 可用宽、第三个词被 maxLines 截掉；0.45 压到约 118pt 才装得下。
// （RIPE holder 优先于 asOrganization，验证要用 holder 含长名的 mock）。
// 纯中文无空格是一整个词，分行分不开：fitOrg 先验能不能显示，不能就按词截断加省略号。
function smallOrg(m, size) {
  if (!m.org) return null;
  // 可用宽 129pt（小号 155 − 左右边距 13×2）
  return row([T(fitOrg(m.org, size, 129, 0.45, 2), size, C.purple, 'medium', { maxLines: 2, minScale: 0.45 }), spacer()], { alignItems: 'start' });
}

// 底行：左边类型，右边名称（跟中号一样）。
// 名称 minScale 0.4：13 字策略名全宽 91pt、14 字 98pt，底行两类徽章压到底占约 87pt、只剩约 42pt，
// 0.5 压到 45.5/49pt 仍超 3.7/7.2pt，0.4 压到 36.4/39.2pt 才装得下
function footRow(m, size) {
  return row([
    ...traits(m).map(t => traitView(t, size)),
    spacer(),
    m.name ? T(m.name, size - 1, C.faint, 'medium', { minScale: 0.4 }) : null,
  ], { gap: 8 });
}

// 小号：vfelix7 版（标题行地区、IP 和运营商；纯净度色条缩小、不画刻度，放在运营商和底行正中间；
// 底行左边类型、右边名称。根容器不留左右边距，改到各行上（side），色条的画布才能横跨整个小组件
function smallWidget(m) {
  const side = el => ({ ...el, padding: [0, 13, 0, 13] });
  const org = smallOrg(m, 10.5);
  return root([
    side(captionRow(m, 12, false)),
    spacer(9),
    side(heroIP(m, 20)),
    org ? spacer(7) : null,
    org ? side(org) : null,
    spacer(),
    meter(m, METER.small).view,
    spacer(),
    side(footRow(m, 8)),
  ], [13, 0, 12, 0], m);
}


// 中号：顶行地区和时间；中间左右分栏（40:37，参考尺寸下左 160、右 148）：左边 IP（靠左，不加标签）、ASN、
// 运营商（标签和值都是 10pt），右边色条，标签的中线跟 IP 那一行的中线对齐；底行类型和名称。
// 右边距放在顶行和底行上，右栏的画布伸到小组件右边缘。中间这一行写明高度，上下多出的空间由 spacer 平分
function mediumWidget(m) {
  const ipSize = 24;
  const labelWidth = 32;
  const labelSize = 10;

  // IP 那一行不能矮于 IP 的行高，否则带 minScale 的 IP 会被缩小
  const headHeight = Math.ceil(lineHeight(ipSize));

  // ASN 在上，运营商在下；运营商名称太长时折成两行（按最窄的中号估算）。
  // minScale 0.45：70 字长名按单词分两行最长行约 199pt，0.5 压到约 100pt 本来够，
  // 但 estimate 把大写按 0.64em 估、真机/Inter 大写约 0.68em，3 个 18 字母全大写单词两词一行实际要约 125pt、
  // 0.5 压完仍超 117pt 值栏可用宽、第三个词被 maxLines 截掉；0.45 压到约 112pt 才装得下。
  // （RIPE holder 优先于 asOrganization，验证要用 holder 含长名的 mock）。
  // 纯中文无空格是一整个词，分行分不开：fitOrg 先验能不能显示，不能就按词截断加省略号，行数按截后的宽度重算
  const valueSize = 10;
  const ipGap = 12; // IP 和 ASN 之间多留的空隙
  const preLines = m.org && estimateWidth(m.org, valueSize) > 122 ? 2 : 1;
  const orgText = m.org ? fitOrg(m.org, valueSize, 117, 0.45, preLines) : '';
  const orgLines = orgText && estimateWidth(orgText, valueSize) > 122 ? 2 : 1;
  const asnHeight = 14;
  const orgHeight = orgLines === 2 ? 27 : 14;
  const asnRow = m.asn
    ? { ...field('ASN', T(m.asn, valueSize, C.cyan, 'semibold'), labelWidth, labelSize), height: asnHeight }
    : null;
  const orgRow = m.org
    ? { ...field('运营商', T(orgText, valueSize, C.purple, 'semibold', { maxLines: orgLines, minScale: 0.45 }), labelWidth, labelSize), height: orgHeight }
    : null;
  const hasDetails = asnRow || orgRow;
  const leftHeight = headHeight + (hasDetails ? ipGap : 0) + (asnRow ? asnHeight : 0) + (orgRow ? orgHeight : 0) + (asnRow && orgRow ? 6 : 0);
  const left = col([
    row([ipText(m, ipSize, { flex: 1 })], { height: headHeight }),
    hasDetails ? spacer(ipGap) : null,
    asnRow,
    asnRow && orgRow ? spacer(6) : null,
    orgRow,
    spacer(),
  ]);

  // 图片在框里上下居中，参考宽度下上面空出 (frame - height) / 2；再往下挪一点，让标签中线落在 IP 那一行中间
  const gauge = meter(m, METER.medium);
  const lift = Math.max(0, Math.round(headHeight / 2 - (gauge.frame - gauge.height) / 2 - gauge.badgeH / 2));
  const right = col([lift ? spacer(lift) : null, gauge.view, spacer()]);

  return root([
    row([
      T('IP纯净度', 16, C.ink, 'bold'),
      spacer(),
      T(m.flag, 13),
      // 国家名 minScale 0.6：最长英文国名 13pt 全宽约 205pt Inter / 213pt estimate，带城市时可用约 141pt；0.6 压到约 128pt 才装得下
      T(m.country, 13, C.ink, 'semibold', { minScale: 0.6 }),
      m.city ? T(m.city, 13, C.soft, 'regular', { minScale: 0.6 }) : null,
    ], { gap: 5, padding: [0, 16, 0, 0] }),
    spacer(),
    row([{ ...left, flex: 40 }, { ...right, flex: 37 }], { gap: 14, alignItems: 'start', height: Math.max(leftHeight, lift + gauge.frame) }),
    spacer(),
    row([
      ...traits(m).map(t => traitView(t, 10)),
      spacer(),
      m.name ? T(m.name, 10, C.faint, 'medium', { minScale: 0.7 }) : null,
    ], { gap: 10, padding: [0, 16, 0, 0] }),
  ], [14, 0, 13, 16], m);
}

// 值的颜色：属性、来源对代理有利的用 good，不利的用 bad；其他行不传 good，用正文色
function detail(label, value, good) {
  const color = typeof good === 'string' ? good : good === true ? C.good : good === false ? C.bad : C.ink;
  return row([
    { type: 'stack', direction: 'row', width: 46, children: [T(label, 13, C.faint, 'medium'), spacer()] },
    T(value, 13, color, 'medium', { minScale: 0.45, flex: 1 }), // 跟标签一样大，靠颜色区分
  ], { gap: 8, height: 24 }); // 不低于中文的行高，否则带 minScale 的文字会被缩小
}

// 大号：跟小号一样，左右边距放在各行上，色条的画布横跨整个小组件。
// IP 和纯净度挨在一起（固定空 18），算一组；顶行和 IP 之间、纯净度和详情之间各放一个 spacer，平分剩下的高度。
// IP 右边不放名称：下面「检测」那一行已经写了策略
function largeWidget(m) {
  const kinds = traits(m);
  const source = kinds.find(t => t.short === '原生' || t.short === '广播');
  const kind = kinds.find(t => t.short === '住宅' || t.short === '机房');
  const side = el => ({ ...el, padding: [0, 16, 0, 16] });
  return root([
    side(titleRow()),
    spacer(8),
    side(placeRow(m, 16, true)),
    spacer(),
    side(heroIP(m, 26)),
    spacer(18),
    meter(m, METER.large).view,
    spacer(),
    side(col([
      detail('属性', kind ? kind.long : '未知', kind?.good),
      detail('来源', source ? source.long : '未知', source?.good),
      detail('ASN', m.asn || '未知', C.cyan),
      // 运营商值栏可用 243pt（大号 329 − 左右边距 16×2 − 标签 46 − 间距 8），单行、minScale 0.45；
      // 纯中文无空格是一整个词，分行分不开：fitOrg 先验能不能显示，不能就截成一行加省略号
      detail('运营商', m.org ? fitOrg(m.org, 13, 243, 0.45, 1) : '未知', C.purple),
      detail('检测', m.policy ? `策略「${m.policy}」` : '跟随分流规则'),
    ], { gap: 8 })),
  ], [16, 0, 15, 0], m);
}

// ───────────────────────────── 出错 ─────────────────────────────

function errorWidget(family, cfg, err) {
  const refreshAfter = refreshAt(Math.min(cfg.refreshMinutes, 10));
  const base = { type: 'widget', url: SITE_URL, refreshAfter };
  if (family === 'accessoryInline') return { ...base, children: [T(err.title, 12, null)] };
  if (family === 'accessoryCircular') {
    return { ...base, padding: 0, children: [spacer(), center(icon('exclamationmark.triangle', 22, null)), spacer()] };
  }
  if (family === 'accessoryRectangular') {
    return { ...base, gap: 2, children: [T('IP 纯净度', 13, null, 'semibold'), T(err.title, 12, null, 'regular', { maxLines: 2, minScale: 0.7 })] };
  }
  return {
    ...base,
    backgroundColor: C.bg,
    padding: 14,
    gap: 6,
    children: [
      // 出错标题 minScale 0.65：「IPPure 出错，HTTP 500」全宽约 156pt，0.7 只能压到约 110pt、可用 108pt 超约 1.6pt，
      // 0.65 压到约 102pt 才留出余量（字体误差下仍装得下）
      row([icon('exclamationmark.triangle.fill', 13, C.warn), T(err.title, 14, C.ink, 'semibold', { minScale: 0.65 })], { gap: 6 }),
      T(err.hint, 11, C.soft, 'regular', { maxLines: family === 'systemSmall' ? 5 : 3, minScale: 0.8 }),
      spacer(),
      // 出错态底行策略名：14 字 10 号全宽 140pt，可用 127pt；不带 minScale 直接超 13pt，
      // 0.8 压到 112pt 才装得下（15 字 120pt 也能装）
      row([T(cfg.policy || 'IP 纯净度', 10, C.faint, 'medium', { minScale: 0.8 }), spacer()]),
    ],
  };
}

// ── 环境变量 ──
function readEnvV(ctx) {
  const env = ctx.env || {};
  const get = key => String(env[key] ?? '').trim();
  return {
    policy: get('POLICY'),
    markIP: !/^(false|0|no|off)$/i.test(get('MARK_IP')),
    refreshMinutes: getRefreshMinutes(ctx),
    bgStyle: String(env.WIDGET_STYLE || '纯黑背景').trim(),
  };
}

// ───────────────────────────── 入口 ─────────────────────────────

export default async function (ctx) {
  const family = ctx.widgetFamily || 'systemMedium';
  const cfg = readEnvV(ctx);
  let m;
  try {
    const data = await fetchInfo(ctx, cfg);
    m = buildModel(data, cfg, await asHolder(ctx, cfg, data.asn));
    m.bgStyle = cfg.bgStyle;
  } catch (error) {
    const err = error instanceof WidgetError ? error : new WidgetError('出错了', shorten(error?.message || error, 80));
    return errorWidget(family, cfg, err);
  }
  if (family === 'systemSmall') return smallWidget(m);
  if (family === 'systemLarge' || family === 'systemExtraLarge') return largeWidget(m);
  return mediumWidget(m);
}
