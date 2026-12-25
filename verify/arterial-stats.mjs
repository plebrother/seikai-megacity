// Numbers of the main road network beside the ranges of the reference notes (docs/reference/roads.json, roads.md, terrain-rivers.md) and the rules of docs/ARCHITECTURE.md section 9.
//   node verify/arterial-stats.mjs [--build build/dev/<name>] [--file arterials.skt] [--list angle,dead,...]   (--list prints the places behind a number)
// Exits with 1 when a number is out of range (marked with !). About 15 s.
import { makeCtx } from '../gen/lib/ctx.mjs';
import { ROADS as R, ROAD_LIST, ZONE_LIST, CLEAR, DECK, WORLD } from '../core/constants.js';
import { SpatialGrid, segInt, resample, pointAt, polyLen } from '../core/geo.js';
import { Rng } from '../core/rng.js';
import { GLYPHS } from '../core/roadsignatlas.js';
import { expresswayLines, obstacles } from '../gen/lib/corridors.mjs';
import { frontPlaces, stations } from '../gen/lib/arterial-draw.mjs';
import * as P from '../plan/masterplan.js';

const A = process.argv.slice(2),
  arg = (k, d) => {
    const i = A.indexOf('--' + k);
    return i >= 0 ? A[i + 1] : d;
  },
  build = arg('build', 'build'),
  show = new Set((arg('list', '') || '').split(','));
const ctx = makeCtx({ build, base: 'build', data: 'build/.tmp-data' }),
  g = ctx.readGraph(arg('file', 'arterials.skt')),
  H = ctx.height('terrain_raw.f32'),
  W = ctx.readArr('water_mask.u8'),
  zo = ctx.lu(),
  IT = ctx.lu('intensity.u8'),
  rv = ctx.readJSON('rivers.json');
const wet = (x, z) =>
    W[
      Math.max(0, Math.min(4800, Math.round((z + 24000) / 10))) * 4801 +
        Math.max(0, Math.min(4800, Math.round((x + 24000) / 10)))
    ],
  key = (x, z) => ZONE_LIST[zo.at(x, z)].key,
  urban = (x, z) => ZONE_LIST[zo.at(x, z)].urban,
  cl = (e) => ROAD_LIST[e.cls].key;
const E = g.edges,
  N = g.nodes,
  main = E.filter((e) => e.cls >= R.TRUNK && e.cls <= R.SERVICE),
  ground = main.filter((e) => e.lvl === 0),
  len = new Map(E.map((e) => [e, g.length(e)])),
  flat = new Map(E.map((e) => [e, e.pts.map((p) => [p[0], p[2]])])),
  sum = (a, f) => a.reduce((s, q) => s + f(q), 0),
  pct = (a, q) => {
    const s = a.slice().sort((x, y) => x - y);
    return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0;
  };
let bad = 0;
const rows = [],
  note = (k, places) => {
    if (show.has(k) && places.length)
      console.log(`  ${k}: ${places.slice(0, 40).join(' | ')}${places.length > 40 ? ` ... ${places.length}` : ''}`);
  };
/** One line of the table: value beside its range. */
const check = (name, v, lo, hi, unit = '', src = '') => {
  const ok = v >= lo && v <= hi;
  if (!ok) bad++;
  rows.push([
    ok ? ' ' : '!',
    name,
    (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(2)) + unit,
    lo <= -1e8 ? `<= ${hi}` : hi >= 1e8 ? `>= ${lo}` : `${lo} .. ${hi}`,
    src,
  ]);
};
const table = (title) => {
  console.log(`\n${title}`);
  for (const r of rows.splice(0))
    console.log(`${r[0]} ${r[1].padEnd(58)} ${r[2].padStart(10)}   ${r[3].padEnd(16)} ${r[4]}`);
};

// ---- lengths
const km = {},
  zk = {};
for (const e of main) {
  const L = len.get(e) / 1000,
    m = e.pts[e.pts.length >> 1],
    z = key(m[0], m[2]);
  km[cl(e)] = (km[cl(e)] || 0) + L;
  (zk[z] ||= { km: 0 }).km += L;
  zk[z][cl(e)] = (zk[z][cl(e)] || 0) + L;
}
const area = {};
for (let z = -23950; z < 24000; z += 100)
  for (let x = -23950; x < 24000; x += 100) {
    const k = key(x, z);
    area[k] = (area[k] || 0) + 0.01;
  }
console.log(
  `${build}: ${N.length} nodes, ${E.length} edges, ${(sum(main, (e) => len.get(e)) / 1000).toFixed(0)} km of main roads: ${Object.entries(
    km,
  )
    .map(([k, v]) => `${k} ${v.toFixed(0)}`)
    .join(', ')}`,
);
console.log('zone            km2     km  km/km2  classes');
for (const [k, v] of Object.entries(zk).sort((a, b) => b[1].km - a[1].km)) {
  const { km: t, ...c } = v;
  if (t > 2)
    console.log(
      `${k.padEnd(12)} ${(area[k] || 0).toFixed(1).padStart(6)} ${t.toFixed(0).padStart(6)} ${(t / (area[k] || 1)).toFixed(2).padStart(7)}  ${Object.entries(
        c,
      )
        .map(([a, b]) => `${a} ${b.toFixed(0)}`)
        .join(', ')}`,
    );
}
let town = 0;
for (const [k, v] of Object.entries(area)) if (ZONE_LIST.find((z) => z.key === k).urban) town += v;
const big =
  sum(
    main.filter((e) => e.cls <= R.AVENUE),
    (e) => len.get(e),
  ) / 1000;
let total = 0,
  from = 'an assumed 18 km of streets per km2 of town';
if (ctx.has('net.skt') && arg('net')) {
  const q = ctx.readGraph('net.skt');
  total =
    sum(
      q.edges.filter((e) => !e.lvl),
      (e) => q.length(e),
    ) / 1000;
  from = 'net.skt';
} else total = town * 18;
check(
  'share of trunks, boulevards and avenues, % (' + from + ')',
  (big / total) * 100,
  6,
  12,
  '%',
  'roads.json class_length_share',
);
const names = (c) => new Set(E.filter((e) => e.cls === c && e.name >= 0).map((e) => g.names[e.name])),
  long = new Map();
for (const e of main) {
  const n = g.names[e.name];
  long.set(n, (long.get(n) || 0) + len.get(e));
}
check(
  'national roads (大道 of the plan longer than 9 km)',
  ['东海大道', '甲州大道', '中山大道', '东北大道', '常东大道', '总南大道', '东关大道'].filter((n) => long.get(n) > 9000)
    .length,
  5,
  7,
  '',
  'task',
);
check(
  'ring roads longer than 8 km',
  [...long].filter(([n, l]) => /^环状|^外郭/.test(n) && l > 8000).length,
  3,
  6,
  '',
  'task',
);
check('named boulevards', names(R.BOULEVARD).size, 4, 20, '', 'task');
check(
  'streets with a character missing in the sign atlas',
  [...long.keys()].filter((n) => n && [...n].some((c) => !GLYPHS.includes(c) && !/[0-9０-９]/.test(c))).length,
  0,
  0,
);
note(
  'glyph',
  [...long.keys()].filter((n) => n && [...n].some((c) => !GLYPHS.includes(c) && !/[0-9]/.test(c))),
);
check('main roads without a name', main.filter((e) => e.name < 0).length, 0, 0);
table('LENGTH AND CLASSES');

// ---- spacing of parallel main roads, measured square to the road
const G = new SpatialGrid(200);
for (const e of ground) {
  const p = flat.get(e);
  for (let i = 1; i < p.length; i++)
    G.insert(
      { e, i, a: p[i - 1], b: p[i] },
      Math.min(p[i - 1][0], p[i][0]),
      Math.min(p[i - 1][1], p[i][1]),
      Math.max(p[i - 1][0], p[i][0]),
      Math.max(p[i - 1][1], p[i][1]),
    );
}
const gap = {};
for (const e of ground) {
  const p = flat.get(e),
    L = len.get(e);
  for (let s = Math.min(60, L / 2); s < L; s += 150) {
    const q = pointAt(p, s),
      z = key(q.x, q.z);
    for (const k of [1, -1]) {
      const nx = q.dz * k,
        nz = -q.dx * k,
        a = [q.x + nx * 15, q.z + nz * 15],
        b = [q.x + nx * 3000, q.z + nz * 3000];
      let t = 1;
      G.query(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), (c) => {
        if (c.e === e) return;
        const h = segInt(a, b, c.a, c.b);
        if (h && h.t < t) t = h.t;
      });
      (gap[z] ||= []).push(15 + t * 2985);
    }
  }
}
const RANGE = {
  CBD: [250, 560],
  COMMERCIAL: [280, 640],
  MIXED: [330, 760],
  RES_HIGH: [330, 760],
  RES_MID: [380, 900],
  RES_LOW: [420, 1050],
  DANCHI: [420, 1100],
  INDUSTRIAL: [300, 800],
  PORT: [300, 800],
  SUBURB: [450, 1300],
  FARM: [700, 2300],
};
for (const [z, r] of Object.entries(RANGE))
  if (gap[z]?.length > 20)
    check(
      `distance of parallel main roads in ${z}, median (90 %: ${pct(gap[z], 0.9).toFixed(0)})`,
      pct(gap[z], 0.5),
      ...r,
      ' m',
      'task: spacing by zone',
    );
table('SPACING');

// ---- junctions of the ground network
const live = (n) => n.edges.map((i) => E[i]).filter((e) => e.lvl === 0 && e.cls >= R.TRUNK && e.cls <= R.SERVICE),
  leave = (n, e, d = 30) => {
    const p = e.a === n.id ? flat.get(e) : flat.get(e).slice().reverse(),
      q = pointAt(p, Math.min(d, polyLen(p))),
      l = Math.hypot(q.x - n.x, q.z - n.z) || 1;
    return [(q.x - n.x) / l, (q.z - n.z) / l];
  },
  J = N.filter((n) => live(n).length > 2),
  isJ = new Uint8Array(N.length);
for (const n of J) isJ[n.id] = 1;
const ang = [],
  sharp = [];
let odd = 0;
for (const n of J) {
  const d = live(n)
    .map((e) => leave(n, e))
    .map((q) => Math.atan2(q[1], q[0]))
    .sort((a, b) => a - b);
  if (d.length > 4) odd++;
  for (let i = 0; i < d.length; i++) {
    const a = ((i + 1 < d.length ? d[i + 1] : d[0] + 2 * Math.PI) - d[i]) * (180 / Math.PI);
    if (d.length < 3) continue;
    ang.push(Math.min(a, 180));
    if (a < 39.5) sharp.push(`${n.x | 0},${n.z | 0} ${a.toFixed(0)}`);
  }
}
const cross4 = ang.filter((a) => a < 150);
check('angle between neighbouring arms, median', pct(cross4, 0.5), 80, 100, '', 'roads.json junction_angle_deg');
check('arms closer than 40 degrees', sharp.length, 0, 0, '', 'section 9');
note('angle', sharp);
check(
  'share of junctions with an angle below 60 degrees, %',
  (100 *
    J.filter((n) => {
      const d = live(n).map((e) => leave(n, e));
      return d.some((a, i) => d.some((b, k) => k > i && a[0] * b[0] + a[1] * b[1] > 0.5));
    }).length) /
    J.length,
  0,
  25,
  '%',
  'roads.json: 60 .. 120 usual',
);
check('junctions with five and more arms', odd, 0, 4, '', 'task: a few famous squares');
const f4 = J.filter((n) => live(n).length === 4).length / J.length;
check('share of four-way junctions', f4, 0.3, 0.75, '', 'main road grid; all streets: 0.15 .. 0.57');
/** Distance to the next junction along the ground network through plain joints. */
const along = (n, e) => {
  let s = 0,
    v = n,
    f = e;
  for (;;) {
    s += len.get(f);
    v = N[f.a === v.id ? f.b : f.a];
    const L = live(v);
    if (isJ[v.id] || L.length !== 2) return { s, v };
    f = L[0] === f ? L[1] : L[0];
    if (s > 9000) return { s, v };
  }
};
const sp = { t: [], a: [], tt: [] },
  close = [],
  sig = [];
for (const n of J)
  for (const e of live(n)) {
    const q = along(n, e);
    if (!isJ[q.v.id] || q.v.id <= n.id) continue;
    const m = e.pts[e.pts.length >> 1];
    if (e.cls === R.TRUNK || e.cls === R.BOULEVARD) {
      if (urban(m[0], m[2])) sp.t.push(q.s);
      if (q.s < 118) sig.push(`${n.x | 0},${n.z | 0} ${q.s | 0}`);
    } else if (e.cls === R.AVENUE && urban(m[0], m[2])) sp.a.push(q.s);
    if (q.s < 59) close.push(`${n.x | 0},${n.z | 0} ${q.s | 0}`);
  }
check(
  'main road junctions on trunks and boulevards in town: distance, median',
  pct(sp.t, 0.5),
  300,
  800,
  ' m',
  'grid of 440 .. 1000 m; with side streets 200 .. 550',
);
check(
  'main road junctions on avenues in town: distance, median',
  pct(sp.a, 0.5),
  200,
  760,
  ' m',
  'with side streets 100 .. 300',
);
check('junctions closer than 60 m', close.length, 0, 0, '', 'section 9');
note('close', close);
check('signals on trunks closer than 120 m', sig.length, 0, Math.ceil(sp.t.length * 0.004), '', 'section 9');
note('signal', sig);
const short = ground.filter((e) => len.get(e) < 40 && isJ[e.a] && isJ[e.b]);
check('edges shorter than 40 m between junctions', short.length, 0, 0, '', 'section 9');
const crossing = [];
for (const e of ground) {
  const p = flat.get(e);
  for (let i = 1; i < p.length; i++)
    G.query(
      Math.min(p[i - 1][0], p[i][0]),
      Math.min(p[i - 1][1], p[i][1]),
      Math.max(p[i - 1][0], p[i][0]),
      Math.max(p[i - 1][1], p[i][1]),
      (c) => {
        if (c.e.id <= e.id) return;
        const h = segInt(p[i - 1], p[i], c.a, c.b, -1e-4);
        if (h && ![e.a, e.b].some((v) => (v === c.e.a || v === c.e.b) && Math.hypot(N[v].x - h.x, N[v].z - h.z) < 1))
          crossing.push(`${h.x | 0},${h.z | 0} ${g.names[e.name]} x ${g.names[c.e.name]}`);
      },
    );
}
check('ground roads that cross without a junction', crossing.length, 0, 0);
note('cross', crossing);
const ends = N.filter((n) => n.edges.length === 1 && live(n).length === 1),
  free = ends.filter((n) => {
    const e = live(n)[0],
      d = leave(n, e),
      at = (s) => wet(n.x - d[0] * s, n.z - d[1] * s);
    return !(
      Math.max(Math.abs(n.x), Math.abs(n.z)) > WORLD.half - 260 ||
      at(20) ||
      at(40) ||
      at(70) ||
      e.cls === R.MOUNTAIN
    );
  });
check('free ends in the middle of nowhere', free.length, 0, 0, '', 'task: quays, valley heads, map edge only');
note(
  'dead',
  free.map((n) => `${n.x | 0},${n.z | 0} ${g.names[live(n)[0].name]}`),
);
table(`JUNCTIONS (${J.length}, free ends ${ends.length})`);

// ---- alignment
const steep = {},
  tight = [],
  gmax = {},
  jump = [],
  gapP = [];
let mg = 0,
  ml = 0;
for (const e of main) {
  const p = e.pts,
    under = e.lvl < 0;
  for (let i = 1; i < p.length; i++) {
    const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
    if (l > 28.5) gapP.push(e.id);
    if (l < 4) continue;
    const s = Math.abs(p[i][1] - p[i - 1][1]) / l,
      lim = e.lvl && e.cls !== R.MOUNTAIN ? 0.066 : ROAD_LIST[e.cls].grade;
    gmax[cl(e)] = Math.max(gmax[cl(e)] || 0, s);
    if (s > lim + 0.0015)
      (steep[cl(e)] ||= []).push(
        `${p[i][0] | 0},${p[i][2] | 0} ${(s * 100).toFixed(1)}% ${under ? 'U' : e.lvl ? 'V' : ''}`,
      );
    if (e.cls === R.MOUNTAIN) {
      mg += s * l;
      ml += l;
    }
  }
  if (Math.abs(p[0][1] - N[e.a].y) > 0.02 || Math.abs(p[p.length - 1][1] - N[e.b].y) > 0.02) jump.push(e.id);
  const q = resample(flat.get(e), 20);
  for (let i = 1; i < q.length - 1; i++) {
    const a = q[i - 1],
      b = q[i],
      c = q[i + 1],
      t = Math.abs(
        Math.atan2(
          (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]),
          (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]),
        ),
      ),
      r = t < 1e-4 ? 1e9 : len.get(e) / (q.length - 1) / t,
      v = e.cls === R.MOUNTAIN || e.cls === R.SERVICE ? 20 : ROAD_LIST[e.cls].v;
    if ((v * v) / (127 * r) > 0.262)
      tight.push(`${b[0] | 0},${b[1] | 0} ${cl(e)} r ${r.toFixed(0)} ${g.names[e.name]}`);
  }
}
console.log(
  '\nsteepest span per class, %: ' +
    Object.entries(gmax)
      .map(([k, v]) => `${k} ${(v * 100).toFixed(1)}`)
      .join(', '),
);
check(
  'spans steeper than the class allows',
  sum(Object.values(steep), (a) => a.length),
  0,
  0,
  '',
  'task: zero',
);
note('steep', Object.values(steep).flat());
check('places tighter than v*v/(127 r) < 0.26', tight.length, 0, 0, '', 'task');
note('tight', tight);
check(
  'mean grade of mountain roads, %',
  (100 * mg) / (ml || 1),
  3,
  7.5,
  '%',
  'roads.json grade_mountain_road_mean_pct 4 .. 7.5',
);
check('edges whose ends miss their node in height', jump.length, 0, 0);
check('points more than 28 m apart', gapP.length, 0, 0, '', 'section 9');
/** Hairpins of a road: turns of more than 150 degrees within 90 m. */
const hairs = (n) => {
  let c = 0;
  for (const e of main) {
    if (g.names[e.name] !== n) continue;
    const p = resample(flat.get(e), 9),
      t = [];
    for (let i = 1; i < p.length - 1; i++)
      t.push(
        Math.atan2(
          (p[i][0] - p[i - 1][0]) * (p[i + 1][1] - p[i][1]) - (p[i][1] - p[i - 1][1]) * (p[i + 1][0] - p[i][0]),
          (p[i][0] - p[i - 1][0]) * (p[i + 1][0] - p[i][0]) + (p[i][1] - p[i - 1][1]) * (p[i + 1][1] - p[i][1]),
        ),
      );
    for (let i = 0; i < t.length; i++) {
      let s = 0;
      for (let k = i; k < Math.min(t.length, i + 10); k++) {
        s += t[k];
        if (Math.abs(s) > 2.55) {
          c++;
          i = k + 3;
          break;
        }
      }
    }
  }
  return c;
};
const M = [...new Set(main.filter((e) => e.cls === R.MOUNTAIN).map((e) => g.names[e.name]))];
console.log(
  'mountain roads: ' + M.map((n) => `${n} ${(long.get(n) / 1000).toFixed(1)} km ${hairs(n)} hairpins`).join(', '),
);
check('hairpins of the pass road 苍岳街道', hairs('苍岳街道'), 5, 60, '', 'task');
for (const n of ['天文台道', '半山道', '奥澄街道', '岭顶道'])
  check(`${n} is built, km`, (long.get(n) || 0) / 1000, 0.8, 30, ' km', 'task');
table('ALIGNMENT');

// ---- network as a whole
const comp = new Int32Array(N.length).fill(-1);
let nc = 0;
const size = [];
for (const n of N) {
  if (comp[n.id] >= 0) continue;
  const Q = [n.id];
  comp[n.id] = nc;
  let l = 0;
  while (Q.length) {
    const v = Q.pop();
    for (const i of N[v].edges) {
      const w = g.other(E[i], v);
      l += len.get(E[i]) / 2;
      if (comp[w] < 0) {
        comp[w] = nc;
        Q.push(w);
      }
    }
  }
  size.push(l);
  nc++;
}
check('separate pieces of the network', nc, 1, 1, '', 'one connected network');
note(
  'piece',
  size.map((s, i) => {
    const n = N.find((q) => comp[q.id] === i);
    return `${n.x | 0},${n.z | 0} ${(s / 1000).toFixed(1)} km`;
  }),
);
const rn = new Rng(2020),
  T = J.filter((n) => urban(n.x, n.z)),
  way = (a, b) => {
    const D = new Float64Array(N.length).fill(1e9),
      hp = [[0, a.id]],
      push = (d, v) => {
        hp.push([d, v]);
        let i = hp.length - 1;
        while (i && hp[(i - 1) >> 1][0] > hp[i][0]) {
          [hp[i], hp[(i - 1) >> 1]] = [hp[(i - 1) >> 1], hp[i]];
          i = (i - 1) >> 1;
        }
      },
      pop = () => {
        const r = hp[0],
          l = hp.pop();
        if (hp.length) {
          hp[0] = l;
          let i = 0;
          for (;;) {
            let c = 2 * i + 1;
            if (c >= hp.length) break;
            if (c + 1 < hp.length && hp[c + 1][0] < hp[c][0]) c++;
            if (hp[i][0] <= hp[c][0]) break;
            [hp[i], hp[c]] = [hp[c], hp[i]];
            i = c;
          }
        }
        return r;
      },
      h = (v) => Math.hypot(N[v].x - b.x, N[v].z - b.z);
    D[a.id] = 0;
    hp[0][0] = h(a.id);
    while (hp.length) {
      const [f, v] = pop();
      if (v === b.id) return D[v];
      if (f > D[v] + h(v) + 1e-6) continue;
      for (const i of N[v].edges) {
        const e = E[i],
          w = g.other(e, v),
          d = D[v] + len.get(e);
        if (d < D[w] - 1e-6) {
          D[w] = d;
          push(d + h(w), w);
        }
      }
    }
    return 1e9;
  };
const det = [];
for (let i = 0; i < 2000; i++) {
  const a = T[rn.i(0, T.length - 1)];
  let b = null;
  for (let k = 0; k < 40 && !b; k++) {
    const q = T[rn.i(0, T.length - 1)],
      d = Math.hypot(a.x - q.x, a.z - q.z);
    if (d > 1200 && d < 12000) b = q;
  }
  if (b) det.push(way(a, b) / Math.hypot(a.x - b.x, a.z - b.z));
}
check(
  `detour factor of ${det.length} pairs in town, mean (90 %: ${pct(det, 0.9).toFixed(2)}, worst ${Math.max(...det).toFixed(2)})`,
  sum(det, (q) => q) / det.length,
  1.02,
  1.45,
  '',
  'task < 1.45',
);
table('CONNECTION');

// ---- water
const over = {},
  long7 = [];
for (const r of rv.rivers) {
  const X = [];
  let s = 0;
  for (let i = 1; i < r.pts.length; i++) {
    const a = [r.pts[i - 1].x, r.pts[i - 1].z],
      b = [r.pts[i].x, r.pts[i].z],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    G.query(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), (c) => {
      const h = segInt(a, b, c.a, c.b);
      if (!h || X.some((q) => q.e === c.e && Math.abs(q.s - s - l * h.t) < 30)) return;
      const d = [c.b[0] - c.a[0], c.b[1] - c.a[1]],
        y = c.e.pts[c.i - 1][1] + (c.e.pts[c.i][1] - c.e.pts[c.i - 1][1]) * h.u;
      X.push({
        e: c.e,
        town: [1, -1].some((k) => {
          const m = k * (r.pts[i].w / 2 + (r.pts[i].cs === 'levee' ? 330 : 120));
          return urban(a[0] + ((b[1] - a[1]) / l) * m, a[1] - ((b[0] - a[0]) / l) * m);
        }),
        s: s + l * h.t,
        a:
          (Math.asin(Math.min(1, Math.abs((b[0] - a[0]) * d[1] - (b[1] - a[1]) * d[0]) / l / (Math.hypot(...d) || 1))) *
            180) /
          Math.PI,
        y: y - r.pts[i].level,
        w: r.pts[i].w,
      });
    });
    s += l;
  }
  X.sort((a, b) => a.s - b.s);
  over[r.id] = { r, X, L: s, town: r.pts.filter((p) => urban(p.x, p.z)).length / r.pts.length };
}
for (const e of ground)
  if (e.st === 'B' && len.get(e) > 900)
    long7.push(`${e.pts[0][0] | 0},${e.pts[0][2] | 0} ${g.names[e.name]} ${len.get(e) | 0}`);
console.log(
  '\nriver          km  bridges  distance m (median, longest in town)  crossing angle (10 %)  height over water (least)',
);
const wide = (id, lo, hi) => {
  const o = over[id];
  if (!o) return;
  const d = o.X.slice(1)
      .map((q, i) => q.s - o.X[i].s)
      .filter((v) => v > 60),
    inTown = o.X.slice(1)
      .map((q, i) => [q, o.X[i]])
      .filter(([q, p]) => q.town && p.town)
      .map(([q, p]) => q.s - p.s)
      .filter((v) => v > 60);
  check(
    `${o.r.zh}: distance of bridges in town, mean`,
    sum(inTown, (v) => v) / (inTown.length || 1),
    lo,
    hi,
    ' m',
    'terrain-rivers.md section 2',
  );
  return d;
};
for (const o of Object.values(over)) {
  if (o.X.length < 2 || o.L < 1500) continue;
  const d = o.X.slice(1).map((q, i) => q.s - o.X[i].s);
  console.log(
    `${o.r.zh.padEnd(8)} ${(o.L / 1000).toFixed(1).padStart(6)} ${String(o.X.length).padStart(6)} ${pct(d, 0.5).toFixed(0).padStart(10)} ${Math.max(
      ...d,
    )
      .toFixed(0)
      .padStart(6)} ${pct(
      o.X.map((q) => q.a),
      0.1,
    )
      .toFixed(0)
      .padStart(18)} ${Math.min(...o.X.map((q) => q.y))
      .toFixed(1)
      .padStart(22)}`,
  );
}
wide('sumikawa', 600, 1500);
wide('azuma', 700, 1700);
const all = Object.values(over).flatMap((o) => o.X.map((q) => ({ ...q, id: o.r.id })));
check(
  'crossings of wide water below 60 degrees, %',
  (100 * all.filter((q) => q.a < 60 && q.w > 25).length) / all.filter((q) => q.w > 25).length,
  0,
  5,
  '%',
  'task: right angles',
);
note(
  'skew',
  all.filter((q) => q.a < 60 && q.w > 25).map((q) => `${q.id} ${q.s | 0} ${q.a | 0}`),
);
check(
  'bridges over rivers and canals with less than 4.5 m free height (deck 1.8 m)',
  all.filter((q) => (q.w >= 45 || /^canal/.test(q.id)) && q.y < CLEAR.river + DECK.road - 0.15 && q.e.st === 'B')
    .length,
  0,
  0,
  '',
  'CLEAR.river',
);
check(
  'bridges longer than 900 m that are not planned',
  long7.filter((q) => !/大桥|机场/.test(q)).length,
  0,
  0,
  '',
  'task',
);
note('longbridge', long7);
check(
  'wet places on roads that are not bridges',
  ground.filter((e) => e.st !== 'B' && resample(flat.get(e), 12).some((p) => wet(p[0], p[1]))).length,
  0,
  0,
);
note(
  'wet',
  ground
    .filter((e) => e.st !== 'B' && resample(flat.get(e), 12).some((p) => wet(p[0], p[1])))
    .map((e) => `${e.pts[e.pts.length >> 1][0] | 0},${e.pts[e.pts.length >> 1][2] | 0} ${g.names[e.name]}`),
);
table('WATER');

// ---- crossings on two levels, tunnels
const two = [];
for (const e of main) {
  if (!e.lvl || e.x?.bore) continue;
  const p = flat.get(e);
  for (let i = 1; i < p.length; i++)
    G.query(
      Math.min(p[i - 1][0], p[i][0]),
      Math.min(p[i - 1][1], p[i][1]),
      Math.max(p[i - 1][0], p[i][0]),
      Math.max(p[i - 1][1], p[i][1]),
      (c) => {
        const h = segInt(p[i - 1], p[i], c.a, c.b);
        if (h && [e.a, e.b].every((v) => Math.hypot(N[v].x - h.x, N[v].z - h.z) > 30) && e.cls === R.TRUNK) {
          const y = e.pts[i - 1][1] + (e.pts[i][1] - e.pts[i - 1][1]) * h.t,
            q = c.e.pts[c.i - 1][1] + (c.e.pts[c.i][1] - c.e.pts[c.i - 1][1]) * h.u;
          two.push({ x: h.x, z: h.z, d: Math.abs(y - q) });
        }
      },
    );
}
check('trunks that cross on two levels', two.length, 6, 30, '', 'task');
check(
  'least height between the two roads there',
  two.length ? Math.min(...two.map((q) => q.d)) : 0,
  CLEAR.road + DECK.road,
  14,
  ' m',
  'CLEAR.road + DECK.road',
);
const bore = (n) =>
  sum(
    E.filter((e) => g.names[e.name] === n && e.st === 'T'),
    (e) => len.get(e),
  );
check('tunnel through 狮子岭', bore('狮子岭隧道'), 1300, 2700, ' m', 'task 1500 .. 2500');
check('tunnel below the bay to 虹岛', bore('临海隧道'), 1200, 3000, ' m');
const X = new Map(expresswayLines().map((x) => [x.id, x])),
  narrow = ground.filter((e) => e.x?.under && e.med < 6);
check('trunks under expressways with a median below 6 m', narrow.length, 0, 0, '', 'section 9');
console.log(
  `trunks under expressways: ${(
    sum(
      ground.filter((e) => e.x?.under),
      (e) => len.get(e),
    ) / 1000
  ).toFixed(0)} km below ${X.size} routes`,
);
table('LEVELS');

// ---- access
const near = (x, z, r) => {
    let d = 1e9;
    G.query(x - r, z - r, x + r, z + r, (c) => {
      const ex = c.b[0] - c.a[0],
        ez = c.b[1] - c.a[1],
        t = Math.max(0, Math.min(1, ((x - c.a[0]) * ex + (z - c.a[1]) * ez) / (ex * ex + ez * ez || 1)));
      d = Math.min(d, Math.hypot(x - c.a[0] - ex * t, z - c.a[1] - ez * t));
    });
    return d;
  },
  far = [];
for (const f of frontPlaces(obstacles(), wet)) {
  const d = Math.min(...[0, 60, -60].map((k) => near(f.x + f.dx * k, f.z + f.dz * k, 600)));
  if (d > 90) far.push(`${f.id} ${d > 1e8 ? '> 600' : d | 0}`);
}
check(
  'landmarks without a main road within 90 m of their front (of the park they stand in)',
  far.length,
  0,
  0,
  '',
  'task',
);
note('landmark', far);
const JG = new SpatialGrid(300);
for (const n of J) JG.insert(n, n.x, n.z, n.x, n.z);
const lost = [];
let st = 0;
for (const { name, x, z } of stations()) {
  if (!urban(x, z) || wet(x, z)) continue;
  st++;
  let d = 1e9;
  JG.query(x - 400, z - 400, x + 400, z + 400, (n) => {
    d = Math.min(d, Math.hypot(n.x - x, n.z - z));
  });
  if (d > 250) lost.push(`${name} ${x},${z} ${d > 1e8 ? '> 400' : d | 0}`);
}
check(
  `important stations (${st}: interchanges and main lines) without a main road junction within 250 m`,
  lost.length,
  0,
  0,
  '',
  'task',
);
note('station', lost);
table('ACCESS');
console.log(bad ? `\n${bad} numbers out of range` : '\nall numbers in range');
process.exit(bad ? 1 : 0);
