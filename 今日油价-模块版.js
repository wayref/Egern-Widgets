// ============================================================
//  今日油价 · Egern 小组件（模块版）
//  小号：汽车之家数据源（CITY_CODE 查城市代码），92 / 95 / 98 / 柴油
//  中号 / 大号：中石化数据源（jnlaoshu 版），含下轮调价倒计时；大号另有走势图
//
//  模块 Env：
//    CITY          城市名称，如「北京市」（小号必填；中/大号默认「成都」，省份按城市自动推断）
//    DIESEL_GRADE  柴油号数，小号用，默认 0（即 0# 柴油）
//    WIDGET_STYLE  纯黑背景 / 毛玻璃纯黑 / 毛玻璃透明，默认纯黑背景
//    AREA          中/大号地区手动覆盖，填地区序号（从 0 开始）；不填按城市自动匹配
//    AREA_INDEX    同 AREA，备用名（AREA 优先）
//    OFFSET_SCALE  中/大号涨幅倍率，默认 1；涨跌幅按此倍数缩放
//  刷新固定 24 小时；中/大号加载失败 1 小时后重试
// ============================================================

const DEFAULT_DIESEL_GRADE = "0";

// 配色（和其他组件保持一致：纯黑底 + 彩色强调）
const COLOR_TITLE_ICON = "#BF5AF2"; // 标题图标：紫
const COLOR_REGION = "#0A84FF";     // 地区：蓝
const COLOR_92 = "#30D158";         // 92# 汽油：绿
const COLOR_95 = "#FF9F0A";         // 95# 汽油：橙
const COLOR_98 = "#BF5AF2";         // 98# 汽油：紫
const COLOR_DIESEL = "#0A84FF";     // 柴油：蓝

const CITY_CODE = {
  "北京": "110100", "天津": "120100", "石家庄": "130100", "唐山": "130200", "秦皇岛": "130300", "邯郸": "130400",
  "邢台": "130500", "保定": "130600", "张家口": "130700", "承德": "130800", "沧州": "130900", "廊坊": "131000",
  "衡水": "131100", "太原": "140100", "大同": "140200", "阳泉": "140300", "长治": "140400", "晋城": "140500",
  "朔州": "140600", "晋中": "140700", "运城": "140800", "忻州": "140900", "临汾": "141000", "吕梁": "141100",
  "呼和浩特": "150100", "包头": "150200", "乌海": "150300", "赤峰": "150400", "通辽": "150500",
  "鄂尔多斯": "150600", "呼伦贝尔": "150700", "巴彦淖尔": "150800", "乌兰察布": "150900", "兴安盟": "152200",
  "锡林郭勒盟": "152500", "阿拉善盟": "152900", "沈阳": "210100", "大连": "210200", "鞍山": "210300",
  "抚顺": "210400", "本溪": "210500", "丹东": "210600", "锦州": "210700", "营口": "210800", "阜新": "210900",
  "辽阳": "211000", "盘锦": "211100", "铁岭": "211200", "朝阳": "211300", "葫芦岛": "211400", "北宁": "211500",
  "长春": "220100", "吉林": "220200", "四平": "220300", "辽源": "220400", "通化": "220500", "白山": "220600",
  "松原": "220700", "白城": "220800", "延边": "222400", "哈尔滨": "230100", "齐齐哈尔": "230200",
  "鸡西": "230300", "鹤岗": "230400", "双鸭山": "230500", "大庆": "230600", "伊春": "230700", "佳木斯": "230800",
  "七台河": "230900", "牡丹江": "231000", "黑河": "231100", "绥化": "231200", "大兴安岭": "232700",
  "上海": "310100", "南京": "320100", "无锡": "320200", "徐州": "320300", "常州": "320400", "苏州": "320500",
  "南通": "320600", "连云港": "320700", "淮安": "320800", "盐城": "320900", "扬州": "321000", "镇江": "321100",
  "泰州": "321200", "宿迁": "321300", "杭州": "330100", "宁波": "330200", "温州": "330300", "嘉兴": "330400",
  "湖州": "330500", "绍兴": "330600", "金华": "330700", "衢州": "330800", "舟山": "330900", "台州": "331000",
  "丽水": "331100", "合肥": "340100", "芜湖": "340200", "蚌埠": "340300", "淮南": "340400", "马鞍山": "340500",
  "淮北": "340600", "铜陵": "340700", "安庆": "340800", "黄山": "341000", "滁州": "341100", "阜阳": "341200",
  "宿州": "341300", "巢湖": "341400", "六安": "341500", "亳州": "341600", "池州": "341700", "宣城": "341800",
  "福州": "350100", "厦门": "350200", "莆田": "350300", "三明": "350400", "泉州": "350500", "漳州": "350600",
  "南平": "350700", "龙岩": "350800", "宁德": "350900", "南昌": "360100", "景德镇": "360200", "萍乡": "360300",
  "九江": "360400", "新余": "360500", "鹰潭": "360600", "赣州": "360700", "吉安": "360800", "宜春": "360900",
  "抚州": "361000", "上饶": "361100", "济南": "370100", "青岛": "370200", "淄博": "370300", "枣庄": "370400",
  "东营": "370500", "烟台": "370600", "潍坊": "370700", "济宁": "370800", "泰安": "370900", "威海": "371000",
  "日照": "371100", "莱芜": "371200", "临沂": "371300", "德州": "371400", "聊城": "371500", "滨州": "371600",
  "菏泽": "371700", "郑州": "410100", "开封": "410200", "洛阳": "410300", "平顶山": "410400", "安阳": "410500",
  "鹤壁": "410600", "新乡": "410700", "焦作": "410800", "濮阳": "410900", "许昌": "411000", "漯河": "411100",
  "三门峡": "411200", "南阳": "411300", "商丘": "411400", "信阳": "411500", "周口": "411600", "驻马店": "411700",
  "济源": "419001", "武汉": "420100", "黄石": "420200", "十堰": "420300", "宜昌": "420500", "襄阳": "420600",
  "鄂州": "420700", "荆门": "420800", "孝感": "420900", "荆州": "421000", "黄冈": "421100", "咸宁": "421200",
  "随州": "421300", "恩施": "422800", "仙桃": "429004", "潜江": "429005", "天门": "429006", "神农架": "429021",
  "长沙": "430100", "株洲": "430200", "湘潭": "430300", "衡阳": "430400", "邵阳": "430500", "岳阳": "430600",
  "常德": "430700", "张家界": "430800", "益阳": "430900", "郴州": "431000", "永州": "431100", "怀化": "431200",
  "娄底": "431300", "湘西": "433100", "广州": "440100", "韶关": "440200", "深圳": "440300", "珠海": "440400",
  "汕头": "440500", "佛山": "440600", "江门": "440700", "湛江": "440800", "茂名": "440900", "肇庆": "441200",
  "惠州": "441300", "梅州": "441400", "汕尾": "441500", "河源": "441600", "阳江": "441700", "清远": "441800",
  "东莞": "441900", "中山": "442000", "潮州": "445100", "揭阳": "445200", "云浮": "445300", "南宁": "450100",
  "柳州": "450200", "桂林": "450300", "梧州": "450400", "北海": "450500", "防城港": "450600", "钦州": "450700",
  "贵港": "450800", "玉林": "450900", "百色": "451000", "贺州": "451100", "河池": "451200", "来宾": "451300",
  "崇左": "451400", "海口": "460100", "三亚": "460200", "三沙市": "460300", "儋州": "460400",
  "西沙群岛": "462700", "南沙群岛": "462800", "中沙群岛的岛礁及其海域": "462900", "五指山": "469001", "琼海": "469002",
  "文昌": "469005", "万宁": "469006", "东方": "469007", "定安": "469021", "屯昌": "469022", "澄迈": "469023",
  "临高": "469024", "白沙": "469025", "昌江": "469026", "乐东": "469027", "陵水": "469028", "保亭": "469029",
  "琼中": "469030", "重庆": "500100", "成都": "510100", "自贡": "510300", "攀枝花": "510400", "泸州": "510500",
  "德阳": "510600", "绵阳": "510700", "广元": "510800", "遂宁": "510900", "内江": "511000", "乐山": "511100",
  "南充": "511300", "眉山": "511400", "宜宾": "511500", "广安": "511600", "达州": "511700", "雅安": "511800",
  "巴中": "511900", "资阳": "512000", "阿坝": "513200", "甘孜": "513300", "凉山": "513400", "贵阳": "520100",
  "六盘水": "520200", "遵义": "520300", "安顺": "520400", "毕节": "520500", "铜仁": "520600", "黔西南": "522300",
  "黔东南": "522600", "黔南": "522700", "昆明": "530100", "曲靖": "530300", "玉溪": "530400", "保山": "530500",
  "昭通": "530600", "丽江": "530700", "普洱": "530800", "临沧": "530900", "楚雄": "532300", "红河": "532500",
  "文山": "532600", "西双版纳": "532800", "大理": "532900", "德宏": "533100", "怒江": "533300", "迪庆": "533400",
  "拉萨": "540100", "日喀则": "540200", "昌都": "540300", "林芝": "540400", "山南": "540500", "那曲": "542400",
  "阿里": "542500", "西安": "610100", "铜川": "610200", "宝鸡": "610300", "咸阳": "610400", "渭南": "610500",
  "延安": "610600", "汉中": "610700", "榆林": "610800", "安康": "610900", "商洛": "611000", "兰州": "620100",
  "嘉峪关": "620200", "金昌": "620300", "白银": "620400", "天水": "620500", "武威": "620600", "张掖": "620700",
  "平凉": "620800", "酒泉": "620900", "庆阳": "621000", "定西": "621100", "陇南": "621200", "临夏": "622900",
  "甘南": "623000", "西宁": "630100", "海东": "630200", "海北": "632200", "黄南": "632300", "海南": "632500",
  "果洛": "632600", "玉树": "632700", "海西": "632800", "银川": "640100", "石嘴山": "640200", "吴忠": "640300",
  "固原": "640400", "中卫": "640500", "乌鲁木齐": "650100", "克拉玛依": "650200", "米泉": "650300",
  "吐鲁番": "650400", "哈密": "650500", "昌吉": "652300", "博尔塔拉": "652700", "巴音郭楞": "652800",
  "阿克苏": "652900", "克孜勒苏": "653000", "喀什": "653100", "和田": "653200", "伊犁": "654000",
  "塔城": "654200", "阿勒泰": "654300", "石河子": "659001", "阿拉尔": "659002", "图木舒克": "659003",
  "五家渠": "659004", "北屯市": "659005", "铁门关市": "659006", "双河市": "659007", "可克达拉市": "659008",
  "昆玉": "659009"
};

function lookupCityCode(city) {
  const name = String(city || "").trim();
  if (!name) return "";
  if (CITY_CODE[name]) return CITY_CODE[name];
  if (name.endsWith("市")) {
    const bare = name.slice(0, -1);
    if (CITY_CODE[bare]) return CITY_CODE[bare];
  } else if (CITY_CODE[name + "市"]) {
    return CITY_CODE[name + "市"];
  }
  return "";
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function findPrice(html, grade, kind) {
  const g = escapeRegExp(grade);
  const head = "(?:^|[^\\d-])" + g;

  const patterns = [
    // 优先匹配页面摘要里的句子：92号汽油为8.55元
    new RegExp(head + "号" + kind + "为\\s*(\\d+\\.\\d+)\\s*元"),
    // 原脚本的写法：92号汽油 …… 8.55元
    new RegExp(head + "号" + kind + "[\\s\\S]{0,200}?(\\d+\\.\\d+)\\s*元"),
    // 列表写法：92#汽油 …… 8.55
    new RegExp(head + "#" + kind + "[\\s\\S]{0,200}?(\\d+\\.\\d+)"),
  ];

  for (const re of patterns) {
    const m = html.match(re);
    if (m) return m[1];
  }
  return "--";
}

async function getOilPrice(ctx, url, dieselGrade) {
  try {
    const resp = await ctx.http.get(url);
    const html =
      typeof resp.text === "function" ? await resp.text() : String(resp.body || "");

    return {
      price92: findPrice(html, "92", "汽油"),
      price95: findPrice(html, "95", "汽油"),
      price98: findPrice(html, "98", "汽油"),
      diesel: findPrice(html, dieselGrade, "柴油"),
    };
  } catch (e) {
    console.log("油价获取失败：" + e);
    return { price92: "--", price95: "--", price98: "--", diesel: "--" };
  }
}

function priceRow(name, price, color) {
  const displayPrice = price === "--" ? "--" : (Math.round(Number(price) * 10) / 10).toFixed(1);
  return {
    type: "stack",
    direction: "row",
    alignItems: "center",
    gap: 5,
    children: [
      {
        type: "image",
        src: "sf-symbol:fuelpump.fill",
        color: color,
        width: 11,
        height: 11,
      },
      {
        type: "text",
        text: name,
        font: { size: 12, weight: "medium" },
        textColor: "#B8B8B8",
        maxLines: 1,
      },
      { type: "spacer" },
      {
        type: "text",
        text: displayPrice,
        font: { size: 16, weight: "bold" },
        textColor: color,
        maxLines: 1,
      },
      {
        type: "text",
        text: " 元",
        font: { size: 8 },
        textColor: "#8E8E93",
        maxLines: 1,
      },
    ],
  };
}

function widgetBackground(ctx) {
  const style = String(ctx.env?.WIDGET_STYLE || "纯黑背景").trim();
  if (style === "毛玻璃透明") return {}; // 不设背景色，桌面壁纸直接透出
  if (style === "毛玻璃纯黑") return { backgroundColor: "rgba(0, 0, 0, 0.55)" };
  return { backgroundColor: "#000000" }; // 纯黑背景
}

// ---------- 小号：汽车之家数据源 ----------
async function runSmall(ctx) {
  const env = ctx.env || {};
  const city = String(env.CITY || "").trim();
  const region = city || "未填城市";
  const code = lookupCityCode(city);
  const url = code ? "https://www.autohome.com.cn/oil/" + code + ".html" : "";
  const dieselGrade = env.DIESEL_GRADE || DEFAULT_DIESEL_GRADE;

  const oil = url
    ? await getOilPrice(ctx, url, dieselGrade)
    : { price92: "--", price95: "--", price98: "--", diesel: "--" };

  const refreshHours = 24;
  const now = new Date();

  return {
    type: "widget",
    ...widgetBackground(ctx),
    padding: 14,
    refreshAfter: new Date(now.getTime() + refreshHours * 60 * 60 * 1000).toISOString(),
    children: [
      {
        type: "stack",
        direction: "row",
        alignItems: "center",
        gap: 6,
        children: [
          {
            type: "image",
            src: "sf-symbol:fuelpump.fill",
            color: COLOR_TITLE_ICON,
            width: 16,
            height: 16,
          },
          {
            type: "text",
            text: "今日油价",
            font: { size: 16, weight: "bold" },
            textColor: "#FFFFFF",
            maxLines: 1,
          },
        ],
      },
      { type: "spacer", length: 3 },
      {
        type: "stack",
        direction: "row",
        alignItems: "center",
        gap: 4,
        children: [
          {
            type: "image",
            src: "sf-symbol:mappin.and.ellipse",
            color: COLOR_REGION,
            width: 11,
            height: 11,
          },
          {
            type: "text",
            text: region,
            font: { size: 11 },
            textColor: "#8E8E93",
            maxLines: 1,
          },
        ],
      },

      { type: "spacer", length: 12 },

      priceRow("92# 汽油", oil.price92, COLOR_92),
      { type: "spacer", length: 7 },
      priceRow("95# 汽油", oil.price95, COLOR_95),
      { type: "spacer", length: 7 },
      priceRow("98# 汽油", oil.price98, COLOR_98),
      { type: "spacer", length: 7 },
      priceRow(dieselGrade + "# 柴油", oil.diesel, COLOR_DIESEL),

      { type: "spacer" },
    ],
  };
}

const BASE = 'https://cx.sinopecsales.com/yjkqiantai';
const QYJ_BASE = 'http://m.qiyoujiage.com';

const PROVINCES = {
  '11':'北京','12':'天津','13':'河北','14':'山西','41':'河南','37':'山东','31':'上海','32':'江苏','33':'浙江','34':'安徽','35':'福建','36':'江西','42':'湖北','43':'湖南','44':'广东','45':'广西','53':'云南','52':'贵州','46':'海南','50':'重庆','51':'四川','65':'新疆','15':'内蒙古','21':'辽宁','22':'吉林','64':'宁夏','61':'陕西','23':'黑龙江','54':'西藏','63':'青海','62':'甘肃'
};

// 省份代码 -> 汽油价格网 (qiyoujiage.com) 的省份拼音 slug，用于抓取调价预测
const QYJ_SLUGS = {
  '11':'beijing','12':'tianjin','13':'hebei','14':'shanxi','41':'henan','37':'shandong',
  '31':'shanghai','32':'jiangsu','33':'zhejiang','34':'anhui','35':'fujian','36':'jiangxi',
  '42':'hubei','43':'hunan','44':'guangdong','45':'guangxi','53':'yunnan','52':'guizhou',
  '46':'hainan','50':'chongqing','51':'sichuan','65':'xinjiang','15':'neimenggu','21':'liaoning',
  '22':'jilin','64':'ningxia','61':'shanxi-3','23':'heilongjiang','54':'xizang','63':'qinghai','62':'gansu'
};

const NAMES = [
  ['GAS_92', '92#'], ['GAS_95', '95#'], ['GAS_98', '98#'],
  ['E92', 'E92#'], ['E95', 'E95#'],
  ['AIPAO95', '爱跑95#'], ['AIPAO98', '爱跑98#'],
  ['AIPAOE92', '爱跑E92#'], ['AIPAOE95', '爱跑E95#'], ['AIPAOE98', '爱跑E98#'],
  ['CHAI_0', '0#'], ['CHAI_10', '-10#'], ['CHAI_20', '-20#'], ['CHAI_35', '-35#']
];

const KEY_MAP = {
  CHAI_0: 'CHECHAI_0', CHAI_10: 'CHECHAI_10',
  AIPAO95: 'AIPAO_GAS_95', AIPAO98: 'AIPAO_GAS_98',
  AIPAOE92: 'AIPAO_GAS_E92', AIPAOE95: 'AIPAO_GAS_E95', AIPAOE98: 'AIPAO_GAS_E98'
};

const TARGET_FUELS = ['GAS_92', 'GAS_95', 'GAS_98', 'AIPAO98', 'CHAI_0'];

const getEnv = (env, names, fallback = '') => {
  for (const name of names) {
    const value = env?.[name];
    if (value !== undefined && value !== null && String(value).trim() !== '') return String(value).trim();
  }
  return fallback;
};

const toNumber = (v, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

const normalizeProvince = (value) => {
  const raw = String(value || '').trim();
  if (!raw) return '51';
  if (PROVINCES[raw]) return raw;
  const cleaned = raw.replace(/省|市|自治区|壮族|回族|维吾尔/g, '');
  const found = Object.entries(PROVINCES).find(([, name]) => name === cleaned || name.includes(cleaned) || cleaned.includes(name));
  return found ? found[0] : raw;
};

const parseSetCookie = (headers) => {
  let values = [];
  if (headers?.getAll) { try { const v = headers.getAll('set-cookie'); if (v) values = values.concat(v); } catch (_) {} }
  if (!values.length && headers?.get) { try { const v = headers.get('set-cookie'); if (v) values = values.concat(Array.isArray(v) ? v : [v]); } catch (_) {} }
  return values
    .flatMap((v) => Array.isArray(v) ? v : String(v).split(/,\s*(?=[A-Za-z0-9_]+=)/))
    .map((v) => String(v).split(';')[0].trim())
    .filter(Boolean)
    .join(';');
};

const stringToBase64 = (str) => {
  if (typeof Buffer !== 'undefined') return Buffer.from(str, 'utf8').toString('base64');
  const encoded = encodeURIComponent(str).replace(/%([0-9A-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  return btoa(encoded);
};

const lineChartSVG = (arr, { color = '#34C759', width = 120, height = 34, lineWidth = 2 } = {}) => {
  const nums = (arr || []).map(Number).filter(Number.isFinite).slice(-12);
  if (nums.length < 2) return null;

  const pad = Math.max(3, Math.ceil(lineWidth));
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const range = max - min || 1;
  const points = nums.map((n, i) => {
    const x = pad + (width - pad * 2) * (i / (nums.length - 1));
    const y = pad + (height - pad * 2) * (1 - ((n - min) / range));
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });
  const bottom = height - pad;
  const area = `${points[0]} ${points.slice(1).join(' ')} ${width - pad},${bottom} ${pad},${bottom}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="0.28"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs><polygon points="${area}" fill="url(#fill)"/><polyline points="${points.join(' ')}" fill="none" stroke="${color}" stroke-width="${lineWidth}" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
  return `data:image/svg+xml;base64,${stringToBase64(svg)}`;
};

const COMMON_HEADERS = {
  'Accept': 'application/json, text/plain, */*',
  'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
  'Referer': `${BASE}/index.html`,
  'Origin': 'https://cx.sinopecsales.com'
};

async function readJSONResponse(resp) {
  const textBody = await resp.text();
  try { return JSON.parse(textBody); } catch (e) { throw new Error(`接口异常 HTTP ${resp.status || ''}`); }
}

async function loadData(ctx, province) {
  const initResp = await ctx.http.get(`${BASE}/data/initMainData`, { headers: COMMON_HEADERS, credentials: 'include', timeout: 15000 });
  const initJSON = await readJSONResponse(initResp);
  const cookie = parseSetCookie(initResp.headers);

  let current = initJSON;
  const headers = { ...COMMON_HEADERS, 'Content-Type': 'application/json;charset=UTF-8' };
  if (cookie) headers.Cookie = cookie;
  const resp = await ctx.http.post(`${BASE}/data/switchProvince`, {
    headers, body: { provinceId: String(province) }, credentials: 'include', timeout: 15000
  });
  const switched = await readJSONResponse(resp);
  if (switched?.data?.provinceCheck || switched?.data?.area?.length) current = switched;

  const histResp = await ctx.http.get(`${BASE}/data/initOilPrice`, {
    headers: cookie ? { ...COMMON_HEADERS, Cookie: cookie } : COMMON_HEADERS, credentials: 'include', timeout: 15000
  });
  const history = await readJSONResponse(histResp);
  return { current, history };
}

// 从汽油价格网 (qiyoujiage.com) 按省份抓取"下轮调价预测"涨跌幅
async function loadPrediction(ctx, provinceCode) {
  const slug = QYJ_SLUGS[provinceCode];
  if (!slug) return null;

  const resp = await ctx.http.get(`${QYJ_BASE}/${slug}.shtml`, {
    headers: {
      'Accept': 'text/html,application/xhtml+xml,*/*',
      'User-Agent': COMMON_HEADERS['User-Agent']
    },
    timeout: 10000
  });
  const html = await resp.text();

  // 1. 搁浅或不作调整
  if (/预计(?:油价)?(?:搁浅|不作?调整|停滞)/.test(html)) {
    return { flat: true };
  }

  // 2. 主格式："目前预计上调油价780元/吨(0.59元/升-0.70元/升)" 或 单值 "(0.59元/升)"
  let m = html.match(/预计(上调|下调|上涨|下跌)(?:油价)?[\d.]+元\/吨\((\d+(?:\.\d+)?)元\/升(?:[-~至](\d+(?:\.\d+)?)元\/升)?\)/);
  // 3. 兜底格式："油价上涨0.32元/升-0.38元/升" 或 单值 "0.32元/升"
  if (!m) m = html.match(/(上涨|上调|下调|下跌)(?:油价)?(\d+(?:\.\d+)?)元\/升(?:[-~至](\d+(?:\.\d+)?)元\/升)?/);
  if (!m) return null;

  const up = m[1] === '上调' || m[1] === '上涨';
  const minV = parseFloat(m[2]);
  const maxV = m[3] ? parseFloat(m[3]) : minV;
  if (!Number.isFinite(minV)) return null;

  return { up, minV, maxV };
}

function resolveAreaIndex(current, cityName, explicitIndex) {
  if (explicitIndex != null && explicitIndex >= 0) return explicitIndex;
  const area = (current.data || current).area || [];
  if (!area.length || !cityName) return 0;
  const target = String(cityName).trim();
  const idx = area.findIndex((a) => {
    const name = a?.areaCheck?.AREA_NAME || a?.areaCheck?.CITY_NAME || a?.areaCheck?.PROVINCE_NAME || a?.areaName || '';
    return name && (name.includes(target) || target.includes(name));
  });
  return idx >= 0 ? idx : 0;
}

function extractItems(current, history, province, areaIndex, targetKeys, offsetScale) {
  let { provinceCheck, provinceData, area } = current.data || current;
  area = area || [];
  let areaName = '';
  if (area.length) {
    const idx = Math.max(0, Math.min(area.length - 1, areaIndex));
    provinceCheck = area[idx].areaCheck;
    provinceData = area[idx].areaData;
    areaName = area[idx]?.areaCheck?.AREA_NAME || area[idx]?.areaCheck?.CITY_NAME || area[idx]?.areaName || '';
  }

  const historyData = (((history.data || {}).area || []).length
    ? history.data.area[Math.max(0, Math.min(history.data.area.length - 1, areaIndex))].areaData
    : (history.data || {}).provinceData || []
  ).slice().reverse();

  const items = [];
  for (const [rawKey, name] of NAMES) {
    if (!targetKeys.includes(rawKey)) continue;
    if (provinceCheck?.[rawKey] === 'Y') {
      const key = KEY_MAP[rawKey] || rawKey;
      const offset = Number(provinceData?.[`${key}_STATUS`] ?? 0) * offsetScale;
      const series = historyData.map((it) => it?.[key]).map(Number).filter(Number.isFinite);
      items.push({ rawKey, key, name, price: provinceData?.[key], offset, series, up: offset > 0 });
    }
  }
  return { provinceName: provinceCheck?.PROVINCE_NAME || PROVINCES[province] || String(province), areaName, items };
}

// ---------- 中号 / 大号：中石化数据源（jnlaoshu 版） ----------
async function runJnlaoshu(ctx, isLarge) {
  const env = ctx.env || {};
  const cityName = getEnv(env, ['CITY', 'city'], '成都');
  const cityCode = lookupCityCode(cityName);
  const provinceCode = cityCode ? cityCode.slice(0, 2) : '51';
  const explicitArea = (() => {
    const raw = getEnv(env, ['AREA', 'AREA_INDEX', 'area'], '');
    return raw === '' ? null : toNumber(raw, null);
  })();
  const offsetScale = toNumber(getEnv(env, ['OFFSET_SCALE', 'offset_scale'], '1'), 1);


  const now = new Date();
  const Y   = now.getFullYear();
  const P   = n => String(n).padStart(2, "0");
  const updateTimeStr = `${P(now.getMonth()+1)}.${P(now.getDate())} ${P(now.getHours())}:${P(now.getMinutes())}`;

  const C = {
    card:    '#111114',
    main:    '#FFFFFF',
    muted:   '#8E8E93',
    gold:    '#D4A02A',
    red:     '#FF453A',
    teal:    '#30D158',
    blue:    '#2F80ED',
    divider: '#2C2C2E'
  };

  // 发改委调价窗口：2026 年按已公布的实际窗口（本地宝 2026 年表，11 月 26 日更新）；
  // 2027 年发改委不提前公布全年表，按“每 10 个工作日一调”从 2026-12-24 顺延，
  // 工作日按国务院办公厅 2026-11-05 发布的 2027 年节假日安排扣除（含调休上班日）。
  // 注意：2027 年日期为按规则推导，长假附近个别窗口实际公布时可能前后差 1 天，
  // 以发改委每次调价通知为准，来年再按实际窗口校准。
  const CALENDAR_2026 = [
    [1,6],[1,20],[2,3],[2,24],[3,9],[3,23],[4,7],[4,21],[5,8],[5,21],
    [6,4],[6,18],[7,3],[7,17],[7,31],[8,14],[8,28],[9,11],[9,24],
    [10,15],[10,29],[11,12],[11,26],[12,10],[12,24]
  ];
  const CALENDAR_2027 = [
    [1,8],[1,22],[2,4],[2,25],[3,11],[3,25],[4,9],[4,23],[5,11],[5,25],
    [6,8],[6,23],[7,7],[7,21],[8,4],[8,18],[9,1],[9,16],[9,29],[10,19],
    [11,2],[11,16],[11,30],[12,14],[12,28]
  ];

  const getNextAdjust = () => {
    const calendars = [[2026, CALENDAR_2026], [2027, CALENDAR_2027]];
    let next = null;
    for (const [year, cal] of calendars) {
      const hit = cal.find(([m, d]) => new Date(year, m - 1, d, 23, 59, 59).getTime() > now.getTime());
      if (hit) { next = [year, hit[0], hit[1]]; break; }
    }
    if (!next) return { dateStr: "待更新", countdown: "", isUrgent: false };
    const targetDate = new Date(next[0], next[1] - 1, next[2], 23, 59, 59);
    const totalMinutes = Math.max(0, Math.floor((targetDate.getTime() - now.getTime()) / 60000));
    const days    = Math.floor(totalMinutes / 1440);
    const hours   = Math.floor((totalMinutes % 1440) / 60);
    const minutes = totalMinutes % 60;
    // 不足 1 天时切换为精确到分钟的 "Xh Ym后"
    const countdownBody = days > 0 ? `${days}d${hours}h后` : `${hours}h${minutes}m后`;
    return {
      dateStr:   `${P(targetDate.getMonth() + 1)}.${P(targetDate.getDate())} 24:00`,
      countdown: `(${countdownBody})`,
      isUrgent:  totalMinutes < 72 * 60
    };
  };
  const nextAdjust = getNextAdjust();

  const prices = { p92: null, p95: null, p98: null, diesel: null };
  const items  = { p92: null, p95: null, p98: null, diesel: null };
  let regionName = cityName || "全国";
  let trendLabel = nextAdjust.isUrgent ? "下轮预测: " : "较上次调整: ";
  let trendInfo  = "";
  let trendColor = C.muted;
  let hasTrendData = false; 
  let fetchError = null;

  try {
    const { current, history } = await loadData(ctx, provinceCode);
    const areaIndex = resolveAreaIndex(current, cityName, explicitArea);
    const payload = extractItems(current, history, provinceCode, areaIndex, TARGET_FUELS, offsetScale);

    regionName = cityName || payload.provinceName || regionName;

    const found = {};
    for (const it of payload.items) found[it.rawKey] = it;
    items.p92    = found.GAS_92 || null;
    items.p95    = found.GAS_95 || null;
    items.p98    = found.GAS_98 || found.AIPAO98 || null;
    items.diesel = found.CHAI_0 || null;

    prices.p92    = items.p92    && items.p92.price    != null ? Number(items.p92.price)    : null;
    prices.p95    = items.p95    && items.p95.price    != null ? Number(items.p95.price)    : null;
    prices.p98    = items.p98    && items.p98.price    != null ? Number(items.p98.price)    : null;
    prices.diesel = items.diesel && items.diesel.price  != null ? Number(items.diesel.price) : null;

    const offsets = [items.p92, items.p95, items.p98, items.diesel]
      .filter(Boolean)
      .map((it) => it.offset)
      .filter((v) => v !== null && v !== undefined && !isNaN(v) && v !== 0);

    if (offsets.length) {
      hasTrendData = true; 
      const sumSign = offsets.reduce((a, b) => a + b, 0);
      const overallUp = sumSign >= 0;
      const absVals = offsets.map((v) => Math.abs(v));
      const minAbs = Math.min(...absVals).toFixed(2);
      const maxAbs = Math.max(...absVals).toFixed(2);
      const rangeStr = minAbs === maxAbs ? `${minAbs}¥/L` : `${minAbs}-${maxAbs}¥/L`;
      trendColor = overallUp ? C.red : C.teal;
      trendInfo  = `${overallUp ? "↑" : "↓"} ${rangeStr}`;
    }

    // 调价临近（≤3天）：尝试拉取真实预测并覆盖显示，失败或平时均显示“较上次调整”
    if (nextAdjust.isUrgent) {
      try {
        const prediction = await loadPrediction(ctx, provinceCode);
        if (prediction) {
          if (prediction.flat) {
            trendLabel = "下轮预测: ";
            trendColor = C.muted;
            trendInfo  = "搁浅/暂不调整";
            hasTrendData = true;
          } else {
            const rangeStr = prediction.minV === prediction.maxV
              ? `${prediction.minV.toFixed(2)}¥/L`
              : `${prediction.minV.toFixed(2)}-${prediction.maxV.toFixed(2)}¥/L`;
            trendLabel = "下轮预测: ";
            trendColor = prediction.up ? C.red : C.teal;
            trendInfo  = `${prediction.up ? "↑" : "↓"} ${rangeStr}`;
            hasTrendData = true;
          }
        } else {
          trendLabel = "较上次调整: ";
        }
      } catch (_) {
        trendLabel = "较上次调整: ";
      }
    }
  } catch (e) {
    fetchError = e && e.message ? e.message : String(e);
  }

  const PRICE_ITEMS = [
    { label: "92号", key: "p92",    color: C.gold,   hex: '#D4A02A', item: items.p92 },
    { label: "95号", key: "p95",    color: C.red,    hex: '#FF453A', item: items.p95 },
    { label: "98号", key: "p98",    color: C.blue,   hex: '#2F80ED', item: items.p98 },
    { label: "柴油", key: "diesel", color: C.teal,   hex: '#30D158', item: items.diesel }
  ].map(i => ({ ...i, val: prices[i.key] !== null ? (Math.round(prices[i.key] * 10) / 10).toFixed(1) : "--" }));

  const mkText = (text, size, weight, color, opts = {}) => ({
    type: "text", text: String(text ?? ""), font: { size, weight, ...(opts.family ? { family: opts.family } : {}) }, textColor: color, ...opts
  });

  const mkRow = (children, gap = 4, opts = {}) => ({
    type: "stack", direction: "row", alignItems: "center", gap, children, ...opts
  });

  const mkIcon = (src, color, size = 13) => ({
    type: "image", src: `sf-symbol:${src}`, color, width: size, height: size
  });

  const mkSpacer = (length) => length != null ? { type: "spacer", length } : { type: "spacer" };

  const fmtDelta = (item) => {
    if (!item.item || item.item.offset === null || item.item.offset === undefined || isNaN(item.item.offset)) return null;
    const off = item.item.offset;
    if (off === 0) return null;
    return { text: `${off > 0 ? "+" : ""}${off.toFixed(2)}`, color: off > 0 ? C.red : C.teal };
  };

  const buildPriceCard = (item, config) => {
    const delta = fmtDelta(item);
    const showCurve = config.showCurve && item.item && item.item.series && item.item.series.length > 1;
    let svgUrl = null;

    if (showCurve) {
      svgUrl = lineChartSVG(item.item.series, { color: item.hex, width: config.curveWidth, height: config.curveHeight, lineWidth: 1.8 });
    }

    return {
      type: "stack", direction: "column", alignItems: "center", flex: 1,
      backgroundColor: C.card, borderRadius: config.radius, padding: config.padding,
      children: [
        mkSpacer(),
        mkText(item.label, config.labelFz, config.labelWeight, item.color),
        mkSpacer(config.innerGap),
        mkText(item.val, config.valFz, "heavy", C.main),
        mkSpacer(config.deltaGap ?? 2),
        delta ? mkText(delta.text, config.deltaFz, "bold", delta.color) : mkText(" ", config.deltaFz, "bold", C.muted),
        ...(svgUrl ? [
          mkSpacer(config.curveGap ?? 6),
          { type: "image", src: svgUrl, width: config.curveWidth, height: config.curveHeight, resizable: true, resizeMode: "contain" }
        ] : []),
        mkSpacer()
      ]
    };
  };

  const bgStyle = (() => {
    const style = String(env.WIDGET_STYLE || "纯黑背景").trim();
    if (style === "毛玻璃透明") return {};
    if (style === "毛玻璃纯黑") return { backgroundColor: "rgba(0, 0, 0, 0.55)" };
    return { backgroundColor: "#000000" };
  })();

  if (fetchError) {
    return {
      type: "widget", padding: 16, ...bgStyle,
      refreshAfter: new Date(now.getTime() + 60 * 60 * 1000).toISOString(), // 加载失败 1 小时后重试
      children: [
        mkRow([mkIcon("fuelpump.circle.fill", C.red, 16), mkSpacer(4), mkText("油价加载失败", 15, "heavy", C.main)], 0),
        mkSpacer(8), mkText(fetchError, 11, "medium", C.muted, { maxLines: 3 })
      ]
    };
  }


  if (isLarge) {
    const cardCfg = { 
      radius: 14, padding: [10, 4, 10, 4], labelFz: 14, labelWeight: "heavy", 
      valFz: 24, innerGap: 4, deltaFz: 12, deltaGap: 2,
      showCurve: true, curveWidth: 84, curveHeight: 26, curveGap: 5
    };
    const infoColor = nextAdjust.isUrgent ? C.red : C.gold;

    return {
      type: "widget", padding: [16, 16, 14, 16], url: BASE, ...bgStyle,
      refreshAfter: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
      children: [
        mkRow([
          mkIcon("fuelpump.circle.fill", C.main, 17), mkSpacer(4),
          mkText(`${regionName}油价`, 16, "bold", C.main, { maxLines: 1, minScale: 0.45 }), mkSpacer(),
          mkText("下轮调价: ", 12, "medium", infoColor, { maxLines: 1, minScale: 0.8 }),
          mkText(nextAdjust.dateStr, 12, "bold", infoColor, { maxLines: 1, minScale: 0.8 }),
          mkText(` ${nextAdjust.countdown}`, 12, "bold", infoColor, { maxLines: 1, minScale: 0.8 })
        ], 0),
        mkSpacer(14), 
        { type: "stack", direction: "column", gap: 12, flex: 1, children: [
          mkRow(PRICE_ITEMS.slice(0, 2).map(item => buildPriceCard(item, cardCfg)), 12, { flex: 1 }),
          mkRow(PRICE_ITEMS.slice(2, 4).map(item => buildPriceCard(item, cardCfg)), 12, { flex: 1 })
        ]},
        mkSpacer(12),
        { type: "stack", height: 0.5, backgroundColor: C.divider, borderRadius: 1, children: [] },
        mkSpacer(8),
        mkRow([
          ...(hasTrendData ? [
            mkRow([mkText(trendLabel, 11, "medium", C.muted), mkText(trendInfo, 11, "bold", trendColor, { maxLines: 1 })], 2)
          ] : []),
          mkSpacer(),
          mkRow([mkIcon("arrow.triangle.2.circlepath", C.muted, 12), mkSpacer(4), mkText(updateTimeStr, 11, "bold", C.muted, { family: "Menlo" })], 0)
        ], 0)
      ]
    };
  }

  const cardCfgMed = { radius: 13, padding: [12, 6, 12, 6], labelFz: 11, labelWeight: "bold", valFz: 18, innerGap: 4, deltaFz: 11, deltaGap: 2 };
  const infoColorMed = nextAdjust.isUrgent ? C.red : C.gold;

  return {
    type: "widget", padding: [10, 12, 6, 12], url: BASE, ...bgStyle,
      refreshAfter: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
    children: [
      mkRow([
        mkIcon("fuelpump.circle.fill", C.main, 16), mkSpacer(2),
        mkText(`${regionName}油价`, 16, "bold", C.main, { maxLines: 1, minScale: 0.45 }), mkSpacer(),
        mkText("下轮调价: ", 11, "medium", infoColorMed, { maxLines: 1, minScale: 0.85 }),
        mkText(nextAdjust.dateStr, 11, "bold", infoColorMed, { maxLines: 1, minScale: 0.85 }),
        mkText(` ${nextAdjust.countdown}`, 11, "bold", infoColorMed, { maxLines: 1, minScale: 0.85 })
      ], 0),
      mkSpacer(8), 
      mkRow(PRICE_ITEMS.map(item => buildPriceCard(item, cardCfgMed)), 6),
      mkSpacer(8), 
      { type: "stack", height: 0.5, backgroundColor: C.divider, borderRadius: 1, children: [] },
      mkSpacer(8), 
      mkRow([
        ...(hasTrendData ? [
          mkRow([mkText(trendLabel, 11, "medium", C.muted), mkText(trendInfo, 11, "bold", trendColor, { maxLines: 1 })], 2)
        ] : []),
        mkSpacer(),
        mkRow([mkIcon("arrow.triangle.2.circlepath", C.muted, 11), mkSpacer(4), mkText(updateTimeStr, 10, "bold", C.muted, { family: "Menlo" })], 0)
      ], 0)
    ]
  };
}

export default async function (ctx) {
  const family = String(ctx.widgetFamily || "").toLowerCase();
  if (family.includes("small")) return runSmall(ctx);
  if (family.includes("large")) return runJnlaoshu(ctx, true);
  return runJnlaoshu(ctx, false);
}
