// Layout of the road sign atlas (G.uRoadSigns, 4096 x 4096, material M.ROADSIGN). Pure data, so workers compute uvs without the
// texture; the pixels are drawn on the main thread by src/materials/roadsigns.js. Sections, top to bottom:
//   signs    192 px cells: traffic signs, pictograms, arrows and junction diagrams (SIGNS: key -> shape)
//   places   256 x 96 strips "name + latin", once on blue, once on green (PLACES: districts, expressways, rivers, sights)
//   stations name boards: the 16 stations with most lines 256 x 96, up to 384 others 128 x 48
//   glyphs   56 px characters, white on blue, to compose street names and block plates of any length
//   misc     digits, plain colours, 256 x 64 word strips (also black on white supplementary plates), 128 px route shields
import { DISTRICTS, EXPRESSWAYS, RAIL, RIVERS, RIDGES, LANDMARKS, PARKS } from '../plan/masterplan.js';
export const RS_SIZE = 4096;

// Shape: o disc, t inverted triangle, d diamond, s square, p pentagon, w 2:1 board, v 1:2 board
const S = (shape, keys) => keys.split(' ').map((k) => [k, shape]);
export const SIGNS = [
  ...S('t', 'stop slow yield'),
  ...S(
    'o',
    'v20 v30 v40 v50 v60 v80 v100 vend no_entry no_vehicles no_parking no_stopping no_uturn no_overtake no_left no_right no_trucks no_bikes no_peds h35 h38 h41 h45 h47 w5 min50 only_up only_left only_right only_upleft only_upright keep_left bikes_only bike_ped roundabout',
  ),
  ...S(
    'd',
    'curve_l curve_r bends_l bends_r hair_l hair_r up6 up8 up10 up12 down6 down8 down10 down12 merge_l merge_r lane_ends signals crossroads tee rocks slippery deer wind works rail bump caution',
  ),
  ...S('p', 'crosswalk school'),
  ...S(
    's',
    'peds_only parking hospital airport port train bus taxi evac toilet info service toll arrow_up arrow_ul arrow_ur arrow_left arrow_right garrow_up garrow_ul garrow_ur dia_all dia_left dia_right dia_lr',
  ),
  ...S('w', 'oneway_l oneway_r'),
  ...S('v', 'chev_l chev_r'),
];
/** Outline of each shape in a unit cell, counter-clockwise, y up, x and y in [-.5, .5]. */
export const SHAPES = {
  o: Array.from({ length: 16 }, (_, i) => {
    const a = ((i + 0.5) / 16) * Math.PI * 2;
    return [Math.cos(a) / 2, Math.sin(a) / 2];
  }),
  t: [
    [-0.06, -0.47],
    [0.06, -0.47],
    [0.5, 0.4],
    [0.44, 0.47],
    [-0.44, 0.47],
    [-0.5, 0.4],
  ],
  d: [
    [-0.05, -0.5],
    [0.05, -0.5],
    [0.5, -0.05],
    [0.5, 0.05],
    [0.05, 0.5],
    [-0.05, 0.5],
    [-0.5, 0.05],
    [-0.5, -0.05],
  ],
  s: [
    [-0.5, -0.5],
    [0.5, -0.5],
    [0.5, 0.5],
    [-0.5, 0.5],
  ],
  p: [
    [-0.5, -0.46],
    [0.5, -0.46],
    [0.5, 0.02],
    [0, 0.5],
    [-0.5, 0.02],
  ],
  w: [
    [-0.5, -0.25],
    [0.5, -0.25],
    [0.5, 0.25],
    [-0.5, 0.25],
  ],
  v: [
    [-0.25, -0.5],
    [0.25, -0.5],
    [0.25, 0.5],
    [-0.25, 0.5],
  ],
};
const SIGN_I = new Map(SIGNS.map(([k], i) => [k, i])),
  SHAPE = new Map(SIGNS);
export const signShape = (key) => SHAPE.get(key);

const EXP_EN = {
  C1: 'Inner Circular',
  C2: 'Central Circular',
  C3: 'Outer Ring',
  B: 'Bayshore Route',
  R1: 'Nanmei Expwy',
  R2: 'Chuo Expwy',
  R3: "Kan'etsu Expwy",
  R4: 'Tohoku Expwy',
  R5: 'Joto Expwy',
  R6: 'Tokan Expwy',
  A1: 'Airport Line',
  N1: 'Nijishima Line',
};
/** Every destination a direction board can show: { id, zh, en, x, z, kind }. Index = strip index. */
export const PLACES = [
  ...DISTRICTS.map((d) => ({ id: 'd' + d.id, zh: d.zh, en: d.en, x: d.x, z: d.z, kind: 'district' })),
  ...EXPRESSWAYS.map((e) => ({ id: e.id, zh: e.zh, en: EXP_EN[e.id] || e.id, kind: 'expressway' })),
  { id: 'centre', zh: '市中心', en: 'City Centre', x: -1350, z: 4900, kind: 'word' },
  ...RIVERS.filter((r) => r.kind !== 'stream').map((r) => ({ id: r.id, zh: r.zh, en: r.en || r.id, kind: 'river' })),
  ...[
    'seikai_tower',
    'sky_spire',
    'central_station',
    'castle',
    'unkenji',
    'dome_stadium',
    'opera_house',
    'racecourse',
    'dam',
    'container_port',
  ]
    .map((id) => LANDMARKS.find((l) => l.id === id))
    .filter(Boolean)
    .map((l) => ({ id: l.id, zh: l.zh, en: l.en.replace('Seikai Central', 'Central'), x: l.x, z: l.z, kind: 'sight' })),
]
  .map((p, i) => [p, p.kind === 'river' ? 1000 + i : i])
  .sort((a, b) => a[1] - b[1])
  .map((q) => q[0])
  .slice(0, 128); // when there is no room for all, small rivers drop out
const PLACE_I = new Map(PLACES.map((p, i) => [p.id, i]));
export const placeIndex = (id) => PLACE_I.get(id) ?? -1;
const lines = new Map();
for (const r of RAIL)
  for (const s of r.stations) if (s[0]) lines.set(s[0], (lines.get(s[0]) || 0) + (r.kind === 'hsr' ? 4 : 1));
/** Station names, the ones with most lines first (they have the larger strips). */
export const STATIONS = [...lines.keys()].sort((a, b) => lines.get(b) - lines.get(a)).slice(0, 400),
  BIG = 16;
const STATION_I = new Map(STATIONS.map((s, i) => [s, i]));

// Characters available for composed plates: everything in the master plan plus the usual vocabulary of streets, bridges and places
const EXTRA =
  '收费专用般现停话甲玄旧奥州道0123456789-ABCDEFGHIJKLMNRSTU一二三四五六七八九十百千万丁目番号通街道路巷里弄坡桥隧线大小中上下左右前后内外新旧老东西南北町村市区县国府城门坂台丘山岭峰谷泽沼池湖海湾浜滨岸岛川江河渠堀泉井水田野原森林木竹松杉柏梅樱桃柳枫桂菊莲兰草花叶果麦稻米豆茶园苑庭院寺社宫塔殿堂阁楼屋馆场坊港津渡船舟帆灯台石岩玉金银铜铁钢白黑赤朱红青绿蓝紫黄云雨雪霜露风雷电霞虹晴朝夕晨暮月日星光明昼夜春夏秋冬天地人王公主神仙龙凤鹤龟鹿马牛羊犬鸟雀燕鹰鱼鲸贝和平安福寿吉庆荣昌盛隆兴久永长元本正清静宁宝富贵文化学艺书画诗歌乐舞工业农商产技术研究环状高架速南口北驿站前广央公民役所局厂仓库码头机油气运输物流第会展纪念祭祀太阳弥生武藏驹初早稻若叶常磐相模富士见附根岸尾角浦崎鼻首手足心羽衣带刀弓矢旗笠伞袋箱壶镜琴笛鼓钟铃仁智信义礼忠孝爱凪峡瀑堤防潮波浪矶砂洲汀京阪奈纵贯断连络侧辅匝立交枢纽接参联合同甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥伊势志摩加能登越信浓播纪赞岐琉球虾夷武相安房总陆奥羽碧翠琥珀珊瑚瑞祥幸喜兼藤近佐斋杉柴柏栗枣橘柿榉樟桧槐楠榆萩芦苇蒲苔茅芝菅葛葵菖萱虫蝉萤蝶蜂燕鸥鹭鸿雉鸠鸦绫织锦绢丝染纺茜桑棉盐炭冶锻陶瓷窑瓦酒醋饼糖米粮磨轮车辻闸埠沿缘岔';
const uniq = (s) => [...new Set(s)];
export const GLYPHS = uniq(
  [...DISTRICTS, ...EXPRESSWAYS, ...RIVERS, ...RIDGES, ...LANDMARKS, ...PARKS, ...RAIL].map((q) => q.zh).join('') +
    STATIONS.join('') +
    EXTRA,
).slice(0, 657);
const GLYPH_I = new Map(GLYPHS.map((c, i) => [c, i]));
/** True when every character of a name can be composed. */
export const canWrite = (s) => {
  for (const c of s) if (!GLYPH_I.has(c)) return false;
  return s.length > 0;
};
/** Stand-in names for streets whose own name contains characters outside the atlas. */
export const STREET_NAMES =
  '樱通 银杏通 青叶通 月见坂 云雀通 汐风通 灯台通 旧堀通 松风通 白鹤通 朝日通 夕凪坂 钟楼通 花水木通 竹林坂 驿前通 本町通 中央通 海岸通 山手通 川端通 寺前通 天神坂 市场通 八幡通 霞坂 富士见坂 桐木通 枫通 晴海通'
    .split(' ')
    .filter(canWrite);

export const CHARS = '0123456789.-mk%'; // schemes: 0 white on blue, 1 white on green, 2 ink on white
export const WORDS = [
  '出口 EXIT',
  '入口 IN',
  '合流注意',
  '服务区 SA',
  '方面',
  '前方',
  '换乘 JCT',
  '慢行 SLOW', // on green
  '此先50m',
  '此先100m',
  '此先200m',
  '自行车除外',
  '学校 注意',
  '由此开始',
  '到此为止',
  '注意落石',
  '注意动物',
  '连续弯道',
  '急弯慢行',
  '桥面易滑',
  '净高限制',
  '7-19时',
  '施工中',
  '海拔', // ink on white
  '避难场所',
  '海啸避难',
  '停车场 P',
  '无障碍',
  '步行街',
  '学校区域',
  '优先道路',
  '公交专用',
]; // white on blue
export const SHIELDS = [
  ...EXPRESSWAYS.map((e) => e.id),
  ...Array.from({ length: 14 }, (_, i) => 'N' + (i + 1) * 1),
  ...['4', '8', '15', '23', '36', '52'].map((n) => 'P' + n),
].map((id, i) => (i < EXPRESSWAYS.length ? id : '#' + id)); // '#N3' national route 3, '#P15' city route 15
const SHIELD_I = new Map(SHIELDS.map((s, i) => [s, i]));

const Y = { signs: 0, blue: 960, green: 1728, stations: 2496, glyphs: 3168, misc: 3672, shields: 3736, words: 3864 };
const grid = (i, cols, w, h, y) => ({ x: (i % cols) * w, y: y + Math.floor(i / cols) * h, w, h });
/** Pixel rectangles of all cells. Unknown keys return undefined. */
export const cell = {
  sign: (key) => (SIGN_I.has(key) ? grid(SIGN_I.get(key), 21, 192, 192, Y.signs) : undefined),
  place: (i, green) => (PLACES[i] ? grid(i, 16, 256, 96, green ? Y.green : Y.blue) : undefined),
  station: (name) => {
    const i = STATION_I.get(name);
    return i === undefined
      ? undefined
      : i < BIG
        ? grid(i, 16, 256, 96, Y.stations)
        : grid(i - BIG, 32, 128, 48, Y.stations + 96);
  },
  glyph: (ch) => (GLYPH_I.has(ch) ? grid(GLYPH_I.get(ch), 73, 56, 56, Y.glyphs) : undefined),
  char: (ch, scheme) => {
    const i = CHARS.indexOf(ch);
    return i < 0 ? undefined : grid(scheme * CHARS.length + i, 113, 36, 64, Y.misc);
  },
  /** plain colours: 0 blue, 1 green, 2 white, 3 yellow, 4 brown */
  plain: (k) => ({ x: 1800 + k * 64, y: Y.misc, w: 64, h: 64 }),
  /** Board field with a white rim, stretched as nine slices by framed() in src/props/signs3d.js: 0 blue, 1 green. FRAME = slice positions in the cell. */
  frame: (k) => ({ x: 2184 + k * 160, y: Y.misc, w: 64, h: 64 }),
  shield: (id) => (SHIELD_I.has(id) ? grid(SHIELD_I.get(id), 32, 128, 128, Y.shields) : undefined),
  word: (i) => (WORDS[i] ? grid(i, 16, 256, 64, Y.words) : undefined),
};
/** Frame cell in pixels: outer edge, end of the corner slice, change from rim to field. */
export const FRAME = { out: 4, slice: 32, rim: 20 };
export const wordIndex = (w) => WORDS.indexOf(w);
/** Gutter in pixels inside each edge of a cell. The painter continues the background into it, so that mip levels of distant signs do not mix in the neighbouring cell. */
export const pad = (r) => Math.min(12, Math.round(Math.min(r.w, r.h) / 12));
/** [u0, v0, u1, v1] of the picture in a cell, v0 at the TOP (texture uploaded with flipY = false). */
export const rectUV = (r, e = pad(r)) => [
  (r.x + e) / RS_SIZE,
  (r.y + e) / RS_SIZE,
  (r.x + r.w - e) / RS_SIZE,
  (r.y + r.h - e) / RS_SIZE,
];
