// Searchable index of places: landmarks, districts, stations, railway lines, and general words (海边, 夜景, 地铁...) that lead to them.
import { ZONES, zoneOf } from '../../core/constants.js';
import { data, hex } from './mapdata.js';
import { keysOf } from './pinyin.js';
const cache = new WeakMap(),
  num = Number.isFinite,
  KIND = { landmark: '地标', district: '街区', station: '车站', line: '线路' };
const RAIL = {
  metro: '地铁 地下铁 metro subway',
  hsr: '高铁 新干线 铁路 火车 shinkansen',
  main: '铁路 火车 电车',
  loop: '铁路 火车 电车 环线',
  private: '私铁 铁路 火车 电车',
  monorail: '单轨 轻轨 铁路 monorail',
  tram: '电车 有轨电车 tram',
  mountain: '登山铁路 山 铁路 火车',
  funicular: '缆车 山 铁路',
  freight: '货运 铁路 火车',
};
/** General words -> landmarks and districts by id, or a test of their zone, name and note. The best ones first. */
const WORDS = [
  [
    '海边 海滩 沙滩 海滨 海岸 大海 看海 beach sea coast',
    ['niji_mall', 'opera_house', 'ferris_park', 'lighthouse', 'rainbow_bridge', 24, 60, 14, 69, 59, 74],
    /海边|海滨|沙滩|海湾|湾岸|朝海/,
  ],
  [
    '夜景 观景 展望 展望台 瞭望 view',
    ['peak_tower', 'sakaya_sky', 'sky_spire', 'seikai_tower', 'rainbow_bridge', 17, 57],
    /展望|观景|霓虹/,
  ],
  [
    '购物 逛街 百货 商场 商店街 shopping',
    ['niji_mall', 'sakaya_crossing', 3, 15, 25, 6, 68],
    /百货|购物|商业街|商店街|潮流/,
  ],
  [
    '寺庙 寺院 神社 佛寺 参拜 temple shrine',
    ['unkenji', 'jingu_shrine', 'mountain_temple', 'lighthouse', 72, 81, 9],
    /寺|神宫|神社/,
  ],
  [
    '摩天楼 高楼 大楼 超高层 塔 skyscraper tower',
    ['global_center', 'sky_spire', 'seiran_building', 'mizuho_spiral', 'twin_city_hall', 'sakaya_sky', 1, 16, 2],
    /超高层|塔楼/,
  ],
  [
    '山 爬山 登山 山顶 mountain',
    ['peak_tower', 'observatory', 'mountain_temple', 54, 58, 55, 96],
    /山顶|山麓|坡地|山间/,
  ],
  ['温泉 泡汤 onsen', [54, 'mountain_temple', 67], /温泉|钱汤/],
  ['樱花 赏樱 花见 sakura', [31, 'campus_clock', 63], /樱花|樱/],
  [
    '公园 绿地 park garden',
    ['jingu_shrine', 'museum_quarter', 'racecourse', 'castle', 18, 8, 33, 34],
    /公园|之森|花园/,
  ],
  ['港口 码头 船 港 port harbour', ['container_port', 38, 84, 79, 69], /码头|港|造船|船/],
  ['机场 飞机 航班 airport', ['airport_terminal', 61], /机场/],
  ['游乐园 乐园 主题公园 摩天轮 过山车', ['ferris_park', 60, 'giant_robot'], /主题公园|摩天轮/],
  ['体育 球场 体育场 比赛 stadium sport', ['dome_stadium', 'olympic_stadium', 'racecourse', 34], /体育|球场|网球/],
  ['大学 学校 校园 university school', ['campus_clock', 47, 26, 77], /大学|学生|医学部/],
  ['博物馆 美术馆 剧院 艺术 museum', ['museum_quarter', 'opera_house', 8, 13], /博物馆|美术馆|歌剧/],
  ['老街 古街 古城 历史 老城 下町', ['unkenji', 'castle', 'clock_street', 49, 9, 68, 5], /老街|下町|旧城|宿场|长屋/],
  ['工厂 工业 炼油 发电 factory', ['power_station', 'refinery', 39, 40, 62, 79], /工业|工厂|炼油|电厂|工场/],
  ['农田 田野 乡村 稻田 farm', [52, 53, 88], /农|田|旱田/],
  ['桥 大桥 bridge', ['rainbow_bridge'], /大桥|悬索/],
  ['水库 大坝 dam', ['dam'], /坝/],
  ['电器 动漫 秋叶', [6], /动漫/],
  ['中央公园 市中心 中心 downtown', [1, 'central_station', 'global_center', 16], /总部|副都心/],
];
const list = (v) => (Array.isArray(v) ? v.filter((q) => q && num(q.x) && num(q.z)) : []);
const CROSS = 'sakaya_crossing';
/** The generator puts the scramble crossing on the nearest junction with signals, up to 90 m from the point in the plan: label and view go where it really is. */
async function findCrossing(app, p) {
  const w = app.controls?.world;
  if (!p || !w?.need) return;
  await Promise.race([w.need(p.x, p.z, 95), new Promise((r) => setTimeout(r, 5000))]);
  let best = null;
  for (const t of w.t.values())
    for (const n of t.nodes) if (n.scramble && Math.hypot(n.x - p.x, n.z - p.z) < 200) best = n;
  if (!best) return;
  const a = best.arms?.slice().sort((u, v) => v.w - u.w)[0];
  Object.assign(p, { x: best.x, y: best.y, z: best.z, h: 0, w: 40, d: 40, yaw: a ? Math.atan2(a.dx, a.dz) : 0 });
}
export function places(app) {
  let p = cache.get(app);
  if (!p) cache.set(app, (p = load(app)));
  return p;
}
async function load(app) {
  const [L, D, R] = await Promise.all([
      data(app, 'landmarks.json'),
      data(app, 'districts.json'),
      data(app, 'rail.json'),
    ]),
    out = [];
  const add = (type, id, name, o) => {
    if (name) {
      const k = keysOf(name);
      out.push({
        type,
        id: `${type}:${id}`,
        ref: id,
        name,
        kind: KIND[type],
        ...o,
        keys: [...k.full, ...k.ini],
        low: `${name} ${o.en || ''}`.toLowerCase(),
        more: `${o.note} ${o.zone ? zoneOf(o.zone).zh : ''}`,
      });
    }
  };
  for (const l of list(L))
    add('landmark', l.id, l.zh, {
      en: l.en || '',
      x: l.x,
      z: l.z,
      y: num(l.y) ? l.y : 0,
      h: num(l.h) ? l.h : 20,
      w: l.w || 60,
      d: l.d || 60,
      yaw: l.yaw || 0,
      note: l.note || '',
      zone: ZONES[l.zone] ?? 0,
    });
  for (const d of list(D))
    add('district', d.id, d.zh, {
      en: d.en || '',
      x: d.x,
      z: d.z,
      r: d.r || 900,
      note: d.note || '',
      zone: ZONES[d.zone] ?? 0,
    });
  const st = new Map(); // stations of one name lying close together are one place
  for (const l of Array.isArray(R?.lines) ? R.lines : [])
    for (const s of list(l.stations)) {
      if (!s.name) continue;
      const g = st.get(s.name) || [];
      let q = g.find((a) => Math.hypot(a.x - s.x, a.z - s.z) < 900);
      if (!q) {
        q = { x: s.x, z: s.z, y: s.y || 0, lines: [], ids: [], under: true };
        g.push(q);
        st.set(s.name, g);
      }
      q.ids.push(s.id);
      if (!/^(under|deep)/.test(s.kind || '')) q.under = false;
      if (!q.lines.some((a) => a.zh === l.zh))
        q.lines.push({ zh: l.zh || '', color: hex(l.color || 0x5a6b82), kind: l.kind });
    }
  for (const l of Array.isArray(R?.lines) ? R.lines : []) {
    const s = list(l.stations).filter((q) => q.name);
    if (!l.zh || s.length < 2) continue;
    const m = s[s.length >> 1];
    add('line', l.id, l.zh, {
      en: /^m\d+$/.test(l.id) ? l.id.toUpperCase() : '',
      x: m.x,
      z: m.z,
      y: m.y || 0,
      rail: l.kind,
      metro: l.kind === 'metro',
      color: hex(l.color || 0x5a6b82),
      stops: s.length,
      zone: 0,
      words: RAIL[l.kind] || '铁路',
      note: `${l.closed ? `环线，经过${s[0].name}、${m.name}` : `${s[0].name} — ${s[s.length - 1].name}`}，共 ${s.length} 站`,
    });
  }
  for (const [name, g] of st)
    for (const q of g)
      add('station', q.ids[0], name + '站', {
        ...q,
        en: '',
        note: `${q.lines.map((l) => l.zh).join('、')}${q.lines.length > 1 ? '，可换乘' : ''}`,
        zone: 0,
      });
  await findCrossing(
    app,
    out.find((p) => p.ref === CROSS),
  ).catch(() => {});
  return out;
}
const RANK = { landmark: 0, district: 1, line: 1.5, station: 2 };
/** Best matches first. An empty query returns everything of the type in its natural order. */
export function search(all, query, type = null, max = 60) {
  const q = query
      .trim()
      .toLowerCase()
      .replace(/[\s·'’-]+/g, ''),
    pool = type ? all.filter((p) => p.type === type) : all;
  if (!q) return pool.slice(0, max);
  const hit = [],
    word =
      q.length > 1 || /[^a-z0-9]/.test(q)
        ? WORDS.filter(([w]) =>
            w
              .split(' ')
              .some(
                (a) =>
                  a === q || (q.length > 1 && a.startsWith(q)) || (q.length > 2 && a.length > 1 && q.startsWith(a)),
              ),
          )
        : [];
  for (const p of pool) {
    let s = 99;
    const i = p.low.replace(/[\s'-]+/g, '').indexOf(q);
    if (i >= 0) s = i ? 2 : 0;
    if (/^[a-z0-9]+$/.test(q))
      for (const k of p.keys) {
        const j = k.indexOf(q);
        if (j >= 0) s = Math.min(s, k === q ? 0 : j ? 3 : 1);
      }
    if (s === 99 && p.more.includes(q)) s = 6;
    for (const [, best, like] of word) {
      const i = best.indexOf(p.ref);
      if (i >= 0) s = Math.min(s, 0.2 + i * 0.12);
      else if (p.type !== 'station' && p.type !== 'line' && like.test(`${p.name} ${p.note}`)) s = Math.min(s, 4);
      else if (s === 2 && p.type === 'station') s = 5;
    } // 公园 means the parks first, then the stations called so
    if (p.words && s > 1) {
      const w = p.words.split(' ');
      if (w.includes(q) || (q.length > 1 && w.some((a) => a.startsWith(q) || q.startsWith(a)))) s = Math.min(s, 1);
    }
    if (s < 99) hit.push([s * 10 + RANK[p.type] + p.name.length * 0.05, p]);
  }
  return hit
    .sort((a, b) => a[0] - b[0])
    .slice(0, max)
    .map((a) => a[1]);
}
export const zoneName = (id) => zoneOf(id).zh;
/** A good camera for a place: { x, y, z, yaw, pitch, fov }. Tries other sides and steeper views when buildings stand in the way. */
export function viewOf(app, p) {
  const g = Math.max(0, app.ground(p.x, p.z) || 0),
    world = app.controls?.world,
    look = (ang, dist, up, ty) => {
      const x = p.x + Math.sin(ang) * dist,
        z = p.z + Math.cos(ang) * dist,
        y = Math.max(ty + up, Math.max(0, app.ground(x, z) || 0) + 25);
      return {
        x,
        y,
        z,
        yaw: (Math.atan2(p.x - x, -(p.z - z)) * 180) / Math.PI,
        pitch: (Math.atan2(ty - y, dist) * 180) / Math.PI,
        fov: 50,
      };
    };
  const free = (v, ty, r) => {
    // open air at the camera and nothing before the place itself
    try {
      if (!world?.ray || !world.top) return true;
      if (world.top(v.x, v.z, 25) > v.y - 12) return false;
      const dx = p.x - v.x,
        dy = ty - v.y,
        dz = p.z - v.z,
        d = Math.hypot(dx, dy, dz),
        hit = world.ray(v, { x: dx / d, y: dy / d, z: dz / d }, d);
      return !hit || hit.dist > d - r;
    } catch {
      return true;
    }
  };
  /** Share of a landmark that is seen from v: rays to its middle, its corners and, for tall ones, up its body. What is hit inside of the pad is the place itself. */
  const c = Math.cos(p.yaw || 0),
    s1 = Math.sin(p.yaw || 0),
    seen = (v) => {
      try {
        if (!world?.ray || !world.top) return 1;
        if (world.top(v.x, v.z, 25) > v.y - 12) return 0;
        const T = [
          [0, 0, 0.4, 2],
          [0, 0, 0.1, 1.5],
        ];
        for (const a of [-0.36, 0.36]) for (const b of [-0.36, 0.36]) T.push([a * p.w, b * p.d, 0.3, 1]);
        if (p.h > 90) T.push([0, 0, 0.7, 2], [0, 0, 0.95, 1]);
        let ok = 0,
          all = 0;
        for (const [a, b, k, w] of T) {
          const X = p.x + a * c + b * s1,
            Y = p.y + Math.max(3, p.h * k),
            Z = p.z - a * s1 + b * c,
            dx = X - v.x,
            dy = Y - v.y,
            dz = Z - v.z,
            d = Math.hypot(dx, dy, dz),
            h = world.ray(v, { x: dx / d, y: dy / d, z: dz / d }, d);
          all += w;
          if (!h || h.dist > d - 6) {
            ok += w;
            continue;
          }
          const ex = h.x - p.x,
            ez = h.z - p.z;
          if (Math.abs(ex * c - ez * s1) < p.w / 2 + 4 && Math.abs(ex * s1 + ez * c) < p.d / 2 + 4) ok += w;
        }
        return ok / all;
      } catch {
        return 1;
      }
    };
  const best = (ang, dist, up, ty, r) => {
    let v;
    for (const k of [1, 1.7, 2.6, 3.6])
      for (const a of [0, 0.7, -0.7, -1.6, 1.6, 2.6, -2.6]) {
        v = look(ang + a, dist, up * k, ty);
        if (free(v, ty, r)) return v;
      }
    return v;
  };
  if (p.type === 'landmark') {
    const R = Math.max(p.w, p.d),
      s = Math.max(p.h * 1.25, R * 0.95, p.ref === CROSS ? 110 : 70);
    const A = p.yaw + 0.55,
      ty = p.y + p.h * 0.42;
    let top = null,
      most = -1;
    // from the front at first, then from the sides, then steeper and steeper: low places between towers are seen from above only
    for (const [i, [up, near]] of [
      [0.42, 1.35],
      [0.72, 1.25],
      [1.1, 1.1],
      [1.6, 0.9],
      [2.3, 0.75],
      [3.2, 0.6],
    ].entries())
      for (const a of [0, 0.7, -0.7, -1.6, 1.6, 2.6, -2.6]) {
        const v = look(A + a, s * near, s * up, ty),
          q = seen(v) - i * 0.05 - Math.abs(a) * 0.012;
        if (q > most) {
          most = q;
          top = v;
        }
        if (q > 0.955 - i * 0.05 - 0.035) return v;
      }
    return top;
  }
  if (p.type === 'district') return look(0.35, Math.min(3200, p.r * 1.55), Math.min(1500, p.r * 0.62), g + 20);
  return best(0.6, 330, 170, g + 8, 90);
}
