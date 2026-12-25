// Test tracks for the rail layer: one synthetic tile per combination of line kind, structure, tracks and platforms, with terrain, streets and
// water around it. Used by the lint (check() below, node) and the module viewer:
//   node -e "import('./src/layers/rail-cases.js').then((m) => m.check())"      flicker lint of every case on every level
//   node tools/shot.mjs "lab.html?module=/src/layers/rail-cases.js&case=ground_side&noground=1" out.png
import { HeightField } from '../../core/heightfield.js';
import { ZONE_LIST } from '../../core/constants.js';
import { Rng, hashN, hashStr } from '../../core/rng.js';
import { holes } from './rail-near.js';
import { annotate, pieceCuts, kindOf, trackOffsets, stationOffsets } from './rail-geom.js';

const Z = Object.fromEntries(ZONE_LIST.map((z, i) => [z.key, i])),
  OX = 0,
  OZ = 0; // tile 48_48
const bump = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** Height of the rails above the natural ground per structure letter. */
const UP = { G: 0.9, U: -6.2, V: 9.2, B: 9.2, T: -16 };
/**
 * name: { kind, tracks, st: [[letter, from x], ...] in order, stations: [{ x, name, len, width, platform, ...}], bend, y: (x) => height of the rails, land: (x, z) => natural ground,
 *         streets: [[x, w, sw, skew]], zone, ends: [x0, x1] when the line starts or stops inside, more: [second lines], yards }
 */
const S = (x, name, o = {}) => ({ x, name, len: 200, width: 18, platform: 'side', ...o });
export const CASES = {
  ground_side: {
    kind: 'private',
    st: 'G',
    stations: [S(300, '北町', { exits: [{ x: 300, z: 285, yaw: 0.2, name: '南口' }] })],
    streets: [
      [60, 6, 0, 0],
      [130, 9, 2.5, 0.25],
      [440, 5, 0, -0.45],
    ],
    zone: 'RES_LOW',
  },
  ground_small: {
    kind: 'private',
    st: 'G',
    stations: [S(250, '栗平', { len: 120 })],
    streets: [[110, 6, 1.5, 0]],
    zone: 'SUBURB',
  },
  ground_island: {
    kind: 'private',
    st: 'G',
    stations: [S(230, '松野', { platform: 'island', len: 180 })],
    streets: [
      [20, 6, 1.5, 0],
      [410, 11, 3, 0.1],
    ],
    zone: 'SUBURB',
  },
  ground_four: {
    kind: 'main',
    tracks: 4,
    st: 'G',
    stations: [S(260, '荻洼', { platform: 'island', width: 34 })],
    streets: [[30, 7, 1.5, 0]],
    zone: 'RES_MID',
  },
  ground_terminal: {
    kind: 'private',
    st: 'G',
    stations: [S(300, '西谷', { len: 180 })],
    ends: [null, 400],
    streets: [[90, 7, 1.5, 0]],
    zone: 'SUBURB',
  },
  ground_terminal_island: {
    kind: 'private',
    st: 'G',
    stations: [S(300, '东野', { len: 180, platform: 'island' })],
    ends: [null, 400],
    streets: [[90, 7, 1.5, 0]],
    zone: 'SUBURB',
  },
  ground_single: {
    kind: 'private',
    tracks: 1,
    st: 'G',
    stations: [S(250, '崖下', { len: 90, width: 12 })],
    streets: [
      [120, 5, 0, 0],
      [320, 5, 0, 0.3],
    ],
    zone: 'SUBURB',
  },
  freight: { kind: 'freight', st: 'G', stations: [], streets: [[200, 8, 0, 0.5]], zone: 'INDUSTRIAL' },
  cut_side: { kind: 'private', st: 'U', stations: [S(250, '青樱丘')], zone: 'RES_MID' },
  cut_island: { kind: 'main', st: 'U', stations: [S(250, '驹场', { platform: 'island' })], zone: 'RES_MID' },
  bank: { kind: 'private', st: 'G', y: () => 24.2, stations: [S(330, '澄原')], zone: 'RES_LOW' },
  ramp: {
    kind: 'private',
    st: [
      ['G', -999],
      ['V', 150],
    ],
    y: (x) => 20.9 + 8.3 * bump((x - 40) / 330),
    stations: [],
    streets: [
      [60, 6, 0, 0],
      [330, 8, 2, 0],
      [440, 14, 3, 0],
    ],
    zone: 'RES_MID',
  },
  via_side: {
    kind: 'private',
    st: 'V',
    stations: [S(250, '田园台')],
    streets: [
      [60, 8, 2, 0],
      [430, 12, 3, 0.2],
    ],
    zone: 'RES_MID',
  },
  via_island: {
    kind: 'main',
    st: 'V',
    stations: [S(250, '七滨', { platform: 'island' })],
    streets: [
      [50, 8, 2, 0],
      [210, 9, 3, 0],
    ],
    zone: 'MIXED',
  },
  via_four: {
    kind: 'main',
    tracks: 4,
    st: 'V',
    stations: [S(250, '市谷', { platform: 'island', width: 34 })],
    streets: [[50, 8, 2, 0]],
    zone: 'COMMERCIAL',
  },
  via_four_side: {
    kind: 'main',
    tracks: 4,
    st: 'V',
    stations: [S(250, '千驮', { width: 34 })],
    streets: [[60, 14, 3, 0]],
    zone: 'COMMERCIAL',
  },
  via_terminal: {
    kind: 'private',
    st: 'V',
    stations: [S(300, '云见')],
    ends: [null, 400],
    streets: [[60, 8, 2, 0]],
    zone: 'COMMERCIAL',
  },
  loop: {
    kind: 'loop',
    tracks: 4,
    st: 'V',
    stations: [S(330, '有乐', { width: 34 })],
    streets: [[80, 14, 3, 0]],
    zone: 'CBD',
  },
  loop_island: {
    kind: 'loop',
    tracks: 4,
    st: 'V',
    stations: [S(250, '莺谷', { width: 34, platform: 'island' })],
    streets: [[60, 8, 2, 0]],
    zone: 'MIXED',
  },
  hsr: { kind: 'hsr', st: 'V', y: () => 32, stations: [S(230, '鹤崎', { len: 400 })], zone: 'MIXED' },
  hsr_open: { kind: 'hsr', st: 'V', y: () => 32, stations: [], streets: [[200, 14, 3, 0]], zone: 'FARM' },
  bridge_a: {
    kind: 'private',
    st: [
      ['V', -999],
      ['B', 125],
      ['V', 375],
    ],
    line: 'tobu',
    stations: [],
    water: [140, 360],
    zone: 'RIVERSIDE',
  },
  bridge_b: {
    kind: 'main',
    st: [
      ['V', -999],
      ['B', 125],
      ['V', 375],
    ],
    line: 'joban',
    stations: [],
    water: [140, 360],
    zone: 'RIVERSIDE',
  },
  bridge_c: {
    kind: 'private',
    st: [
      ['G', -999],
      ['B', 200],
      ['G', 300],
    ],
    line: 'keio',
    y: () => 22.2,
    stations: [],
    water: [210, 290],
    zone: 'RIVERSIDE',
  },
  tunnel: {
    kind: 'private',
    st: [
      ['G', -999],
      ['U', 100],
      ['T', 275],
    ],
    y: () => 20.9,
    land: (x) => 20 + 24 * bump((x - 110) / 260),
    stations: [],
    zone: 'FOREST',
  },
  tunnel_hsr: {
    kind: 'hsr',
    st: [
      ['V', -999],
      ['U', 150],
      ['T', 225],
    ],
    y: () => 27,
    land: (x) => 20 + 34 * bump((x - 60) / 260),
    stations: [],
    zone: 'FOREST',
  },
  mountain: {
    kind: 'mountain',
    tracks: 1,
    st: 'G',
    y: (x) => 20.9 + (x > 330 ? (x - 330) * 0.05 : x < 170 ? (x - 170) * 0.05 : 0),
    stations: [S(250, '山口', { len: 60, width: 12 })],
    streets: [[60, 5, 0, 0]],
    zone: 'FOREST',
  },
  funicular: {
    kind: 'funicular',
    tracks: 1,
    st: 'G',
    y: (x) => 21 + (x - 40) * 0.26,
    land: (x) => 20 + (x - 40) * 0.26,
    stations: [S(62, '山麓', { len: 30, width: 10 }), S(438, '岭顶', { len: 30, width: 10 })],
    ends: [40, 460],
    zone: 'FOREST',
    bend: 0,
  },
  mono: {
    kind: 'monorail',
    st: 'V',
    y: () => 31,
    stations: [S(300, '虹岛北', { len: 95 })],
    streets: [[80, 8, 2, 0]],
    zone: 'WATERFRONT',
  },
  mono_median: { kind: 'monorail', st: 'V', y: () => 31, stations: [], along: [16, 3, 3], zone: 'WATERFRONT' },
  tram: {
    kind: 'tram',
    st: 'G',
    y: () => 20.3,
    stations: [S(250, '湾仔町', { len: 38 })],
    along: [15, 3, 0],
    zone: 'MIXED',
  },
  yard: {
    kind: 'private',
    st: 'G',
    stations: [],
    zone: 'RAILYARD',
    bend: 0,
    yards: [{ id: 'depot', dz: 62, w: 470, d: 104, n: 13 }],
  },
  yard_via: {
    kind: 'private',
    st: 'V',
    stations: [],
    zone: 'RAILYARD',
    bend: 0,
    y: () => 24.4,
    yards: [{ id: 'freight', kind: 'container', dz: 62, w: 470, d: 104, n: 4 }],
  },
};
export function buildCase(name) {
  const c = CASES[name];
  if (!c) throw new Error('no case ' + name);
  const land = c.land || (() => 20),
    bend = c.bend ?? 26,
    axis = (x) => 230 + bend * Math.sin((x - 60) / 190),
    x0 = c.ends?.[0] ?? -500,
    x1 = c.ends?.[1] ?? 1000,
    ST = typeof c.st === 'string' ? [[c.st, -999]] : c.st,
    k = kindOf(c.kind),
    n = c.tracks || 2;
  const letter = (x) => {
      let s = ST[0][0];
      for (const [l, a] of ST) if (x >= a) s = l;
      return s;
    },
    yy = c.y || ((x) => land(x, axis(x)) + (c.kind === 'tram' ? 0.3 : UP[letter(x)])),
    pts = [];
  for (let x = x0; x < x1 + 1; x += 25)
    pts.push([Math.min(x, x1), +yy(Math.min(x, x1)).toFixed(2), +axis(Math.min(x, x1)).toFixed(2)]);
  if (pts[pts.length - 1][0] - pts[pts.length - 2][0] < 1) pts.pop();
  const s = [0];
  for (let i = 1; i < pts.length; i++)
    s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]));
  const arc = (x) => {
    let i = 1;
    while (i < pts.length - 1 && pts[i][0] < x) i++;
    return s[i - 1] + ((x - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0])) * (s[i] - s[i - 1]);
  };
  const id = c.line || 'case_' + name,
    line = {
      id,
      zh: name,
      kind: c.kind,
      color: 0xe5383b,
      closed: false,
      tracks: n,
      pts,
      st: pts
        .slice(1)
        .map((p, i) => letter((p[0] + pts[i][0]) / 2))
        .join(''),
      cont0: x0 < -400,
      cont1: x1 > 900,
      stations: c.stations.map((q, i) => ({
        id: `${id}_${i}`,
        ...q,
        s: arc(q.x),
        z: axis(q.x),
        y: yy(q.x),
        yaw: Math.PI / 2,
      })),
    };
  for (const q of line.stations) {
    q.at = q.s;
  }
  const pieces = [],
    cut = pieceCuts(line);
  cut.forEach((a, i) => {
    const b = cut[i + 1] ?? pts.length - 1,
      m = pts[(a + b) >> 1];
    pieces.push({
      x: m[0],
      z: m[2],
      line: id,
      kind: c.kind,
      tracks: n,
      st: line.st[a],
      i0: a,
      p: pts.slice(Math.max(0, a - 1), Math.min(pts.length, b + 2)),
      pre: a > 0 ? 1 : 0,
      post: b < pts.length - 1 ? 1 : 0,
    });
  });
  annotate([line], pieces);
  // streets, level with the rails at a crossing
  const edges = [];
  let eid = 1;
  for (const [x, w, sw, skew] of c.streets || []) {
    const p = [],
      cr = letter(x) === 'G';
    for (let z = -20; z <= 520; z += 27) {
      const d = z - axis(x),
        g = land(x, z) + 0.35;
      let y = g;
      if (cr) y = yy(x) + (g - yy(x)) * bump((Math.abs(d) - 16) / 50);
      p.push([+(x + d * skew).toFixed(2), +y.toFixed(3), z]);
    }
    const e = {
      id: eid++,
      a: -1,
      b: -2,
      cls: w > 13 ? 4 : w > 8 ? 5 : w > 6.5 ? 6 : 7,
      lf: 1,
      lb: w > 5.5 ? 1 : 0,
      w,
      swL: sw,
      swR: sw,
      med: 0,
      st: 'G',
      lvl: 0,
      nm: '',
      br: '',
      ta: 0,
      tb: 0,
      gl: 1,
      gr: 1,
      p,
    };
    if (cr) {
      const q = axis(x) + 20,
        h = (trackOffsets(c.kind, n)[0] + 2.4) * Math.hypot(1, skew) + Math.abs(skew) * (w / 2 + sw);
      e.lc = [[+(q * Math.hypot(1, skew) - h).toFixed(2), +(q * Math.hypot(1, skew) + h).toFixed(2)]];
    }
    edges.push(e);
  }
  if (c.along) {
    const [w, sw, med] = c.along,
      p = [];
    for (let x = -50; x <= 550; x += 25) p.push([x, +(land(x, axis(x)) + 0.3).toFixed(3), +axis(x).toFixed(2)]);
    edges.push({
      id: eid++,
      a: -1,
      b: -2,
      cls: 3,
      lf: 2,
      lb: 2,
      w,
      swL: sw,
      swR: sw,
      med,
      st: 'G',
      lvl: 0,
      nm: '',
      br: '',
      ta: 0,
      tb: 0,
      p,
    });
  }
  // terrain as the generator grades it
  const N = 53,
    H = new Float32Array(N * N),
    strip = Math.max(
      trackOffsets(c.kind, n)[0] + k.out + 0.5,
      ...(c.stations || []).map((q) => Math.max(q.width / 2 + 1.2, stationOffsets(c.kind, n, q)[0] + k.out + 0.5)),
    );
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = OX - 10 + i * 10,
        z = OZ - 10 + j * 10;
      let y = land(x, z);
      if (c.water && x > c.water[0] && x < c.water[1]) {
        y = 9;
      }
      let f = 0,
        v = 0;
      const l = letter(x),
        d = Math.max(0, Math.abs(z - axis(x)) - strip);
      if ((l === 'G' || l === 'U') && c.kind !== 'tram' && x > x0 - 10 && x < x1 + 10) {
        f = 1 - bump((d - 9) / 25);
        v = yy(x) - 0.9;
        if (d < 14.2 && y > v) y = v;
      }
      for (const e of edges)
        for (let t = 1; t < e.p.length; t++) {
          const a = e.p[t - 1],
            b = e.p[t],
            dx = b[0] - a[0],
            dz = b[2] - a[2],
            u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz))),
            q = Math.max(0, Math.hypot(x - a[0] - dx * u, z - a[2] - dz * u) - e.w / 2 - e.swL);
          if (q < 14.2) {
            const r = a[1] + (b[1] - a[1]) * u - 0.35;
            if (!f || r < v) {
              v = r;
              f = Math.max(f, 1);
            }
            if (y > r) y = r;
          }
        }
      H[j * N + i] = y + (Math.min(v, f ? v : 0) - y) * f;
    }
  const h = new HeightField(H, N, 10, OX - 10, OZ - 10),
    zone = Z[c.zone] ?? 6,
    yards = (c.yards || []).map((y) => yardOf(y, line, land, yy, axis));
  const meta = {
    tx: 48,
    tz: 48,
    edges,
    nodes: [],
    holes: holes(pieces, (x, z) => h.at(x, z)).filter((q) => q.x === 250 && q.z === 250),
    rail: pieces,
    stations: line.stations.map((q) => ({ ...q, line: id, lineKind: c.kind, tracks: n })),
    ...(yards.length ? { railyards: yards } : {}),
  };
  return {
    name,
    line,
    meta,
    h,
    view: (lod) => ({
      tx: 48,
      tz: 48,
      lod,
      q: -1,
      ox: OX,
      oz: OZ,
      x0: OX,
      z0: OZ,
      x1: OX + 500,
      z1: OZ + 500,
      size: 500,
      meta,
      h,
      buildings: [],
      inCell: () => true,
      env: {},
      edges,
      nodes: [],
      edgeById: new Map(edges.map((e) => [e.id, e])),
      zone: (x) => (c.water && x > c.water[0] && x < c.water[1] ? 26 : zone),
      rng: (t) => new Rng(hashN(1, hashStr(String(t)))),
    }),
  };
}
/** A yard like gen/lib/rail-yards.mjs plans it: lead from the line, ladder at 1:5, storage tracks. */
function yardOf(y, line, land, yy, axis) {
  const W = y.w / 2,
    zc = 230 + y.dz,
    g = land(250, zc),
    Y = g + 0.62,
    z0 = axis(250) + trackOffsets(line.kind, line.tracks)[0],
    v0 = zc - y.d / 2 + 3.4,
    w = v0 - z0,
    l0 = Math.sqrt(4 * 170 * w),
    S = (t) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2),
    T = [],
    first = [],
    x0 = 250 - W + 8,
    climb = 60,
    r = (v) => +v.toFixed(2);
  for (let i = 0; i <= 10; i++) first.push([r(x0 + (l0 * i) / 10), r(yy(x0)), r(z0 + w * S(i / 10))]);
  const x1 = x0 + l0 + climb;
  for (let i = 1; i <= 5; i++) {
    const t = i / 5;
    first.push([r(x1 - climb + climb * t), r(yy(x0) + (Y - yy(x0)) * t * t * (3 - 2 * t)), r(v0)]);
  }
  first.push([250 + W - 20, r(Y), r(v0)]);
  T.push(first);
  for (let k = 1; k < y.n; k++) {
    const v = k * 4.5 + (k > 5 ? 6 : 0) + (y.kind && k > 1 ? 38 : 0),
      p = [],
      from = k === 1 ? 0 : ((k - 1) * 4.5 + (k > 6 ? 6 : 0) + (y.kind && k > 2 ? 38 : 0)) / 0.2 + 13,
      end = v / 0.2 + 34,
      lad = (s) => (s < 34 ? (0.2 * s * s) / 68 : 0.2 * (s - 17));
    for (let s = from; ; s += 8) {
      const q = Math.min(s, end),
        u = end - q;
      p.push([r(x1 + 6 + q), r(Y), r(v0 + Math.min(v, u < 34 ? v - (0.2 * u * u) / 68 : lad(q)))]);
      if (q >= end) break;
    }
    const e = 250 + W - 20;
    if (e - p[p.length - 1][0] > 20) {
      p.push([e, r(Y), r(v0 + v)]);
      T.push(p);
    }
  }
  return {
    x: 250,
    z: zc,
    id: y.id,
    line: line.id,
    kind: y.kind || 'depot',
    yaw: 0,
    w: y.w,
    d: y.d,
    y: g,
    platforms: y.kind ? [{ x: 300, z: v0 + 24, yaw: 0, w: 240, d: 34 }] : [],
    tracks: T,
  };
}
/** Lint of all cases (or the given ones) on every level. Returns the number of problems. */
export async function check(
  names = Object.keys(CASES),
  { layers = ['terrain', 'roads', 'rail'], log = console.log } = {},
) {
  const { loadLayers, buildCell } = await import('../engine/build.js'),
    { coplanar, sanity } = await import('../../core/lint.js'),
    L = (await loadLayers()).layers.filter((l) => layers.includes(l.id));
  let bad = 0;
  for (const n of names) {
    const c = buildCase(n),
      o = [];
    for (const lod of [0, 1, 2]) {
      const r = buildCell(c.view(lod), L, null);
      let p = 0,
        a = 0,
        nan = 0;
      const w = [];
      for (const [b, m] of Object.entries(r.meshes)) {
        if (b === 'glow') continue;
        const q = coplanar(m, { minArea: 0.02 });
        p += q.pairs;
        a += q.area;
        nan += sanity(m).nan;
        w.push(...q.worst);
      }
      bad += p + nan + r.errors.length;
      o.push(`${r.tris}t ${p}p`);
      for (const e of r.errors) log('  ERR', n, lod, e.split('\n').slice(0, 4).join(' '));
      w.sort((x, y) => y.area - x.area);
      for (const v of w.slice(0, 4))
        log(`  ${n} lod ${lod}: ${v.a} | ${v.b} at ${v.at} n ${v.n} gap ${v.gap} area ${v.area}`);
      if (nan) log('  NaN', n, lod);
    }
    log(`${n.padEnd(24)} ${o.join('  ')}`);
  }
  log(bad ? `${bad} problems` : 'all good');
  return bad;
}
/** Module viewer: ?case=<name>&lod=0&train=1 (train=1: the barriers are down, the boards show departures) */
export async function lab(app) {
  const { loadLayers, buildCell } = await import('../engine/build.js'),
    { toGeometry } = await import('../materials/city.js'),
    { loadProps, buildProp } = await import('../engine/props.js'),
    T = app.THREE,
    name = app.params.get('case') || 'ground_side',
    lod = +(app.params.get('lod') || 0),
    c = buildCase(name),
    L = (await loadLayers()).layers.filter((l) => ['terrain', 'roads', 'rail'].includes(l.id)),
    r = buildCell(c.view(lod), L, null),
    { defs } = await loadProps();
  for (const [b, m] of Object.entries(r.meshes)) {
    const o = new T.Mesh(toGeometry(m), app.materials[b] || app.materials.city);
    if (b !== 'glow') o.layers.enable(1);
    app.scene.add(o);
  }
  for (const [id, a] of Object.entries(r.inst)) {
    const d = defs.get(id),
      f = d && buildProp(d, id, lod);
    if (!f) continue;
    const o = new T.InstancedMesh(toGeometry(f), app.materials.city, a.length / 6),
      q = new T.Object3D();
    for (let i = 0; i < a.length / 6; i++) {
      q.position.set(a[i * 6], a[i * 6 + 1], a[i * 6 + 2]);
      q.rotation.y = a[i * 6 + 3];
      q.scale.setScalar(a[i * 6 + 4]);
      q.updateMatrix();
      o.setMatrixAt(i, q.matrix);
    }
    o.layers.enable(1);
    app.scene.add(o);
  }
  if (app.params.get('train')) {
    // barriers and boards without the timetable
    const dep = [
        { line: c.line.id, to: '西谷', in: 75, fast: 1 },
        { line: c.line.id, to: '千樱', in: 260 },
      ],
      A = Object.assign(Object.create(app), {
        json: async () => [c.line],
        coarse: c.h,
        tiles: null,
        trains: { crossing: () => 0, departures: () => dep },
      }),
      s = await (await import('../systems/railways.js')).create(A),
      cell = { data: { extra: r.extra } };
    s.crossings.show(cell, true);
    s.boards.show(cell, true);
    s.group.visible = false;
    const go = (dt, t) => s.update(dt, t);
    for (let i = 0; i < 140; i++) go(0.1, i * 0.1);
    app.after ? app.after(go) : setInterval(() => go(0.1, performance.now() / 1000), 100);
    window.__rail = s;
  }
  return { center: [250, 24, 230], radius: 120, info: [`${name} lod ${lod}: ${r.tris} tris`, ...r.errors] };
}
