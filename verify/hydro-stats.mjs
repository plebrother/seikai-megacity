// Numbers of the finished water system beside docs/reference/terrain-rivers.json. Exit code 1 when something is out of range.
//   node verify/hydro-stats.mjs [--build build] [--base build] [--list 6]
import fs from 'node:fs';
import { makeCtx } from '../gen/lib/ctx.mjs';
import { HM, WORLD } from '../core/constants.js';
import { HeightField } from '../core/heightfield.js';
import { inPoly, bbox } from '../core/geo.js';
import { buildWater } from '../src/systems/water-geometry.js';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  ctx = makeCtx({ build: arg('build', 'build'), base: arg('base', null) }),
  show = +arg('list', 6);
const V = JSON.parse(fs.readFileSync('docs/reference/terrain-rivers.json', 'utf8')).values,
  ref = (k) => `${V[k].min}..${V[k].max}`,
  R = ctx.readJSON('rivers.json'),
  T = ctx.readArr('terrain_raw.f32'),
  W = ctx.readArr('water_mask.u8'),
  WL = ctx.readArr('water_level.f32'),
  F = new HeightField(T, HM.n, HM.res),
  n = HM.n,
  H = WORLD.half;
let bad = 0;
const f = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : String(v)),
  line = (ok, s, list = []) => {
    if (!ok) bad++;
    console.log((ok ? 'ok   ' : 'FAIL ') + s);
    for (const l of list.slice(0, show)) console.log('        ' + l);
  };
const inMap = (x, z, m = 60) => Math.abs(x) < H - m && Math.abs(z) < H - m,
  cell = (x, z) => Math.round((z + H) / 10) * n + Math.round((x + H) / 10),
  by = new Map(R.rivers.map((r) => [r.id, r])),
  xy = (p) => `${p.x.toFixed(0)},${p.z.toFixed(0)}`;
for (const r of R.rivers) {
  r.s = [0];
  for (let i = 1; i < r.pts.length; i++)
    r.s.push(r.s[i - 1] + Math.hypot(r.pts[i].x - r.pts[i - 1].x, r.pts[i].z - r.pts[i - 1].z));
}
const dir = (p, i) => {
  const a = p[Math.max(0, i - 1)],
    b = p[Math.min(p.length - 1, i + 1)],
    l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return [(b.x - a.x) / l, (b.z - a.z) / l];
};
const onto = (r, x, z) => {
  let b = { d: 1e9 };
  for (let i = 1; i < r.pts.length; i++) {
    const p = r.pts[i - 1],
      q = r.pts[i],
      dx = q.x - p.x,
      dz = q.z - p.z,
      t = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / (dx * dx + dz * dz || 1))),
      d = Math.hypot(x - p.x - dx * t, z - p.z - dz * t);
    if (d < b.d) b = { d, i: i - 1, w: p.w + (q.w - p.w) * t, level: p.level + (q.level - p.level) * t };
  }
  return b;
};

// ---------------------------------------------------------------- shape of the data
{
  const up = [],
    gap = [];
  for (const r of R.rivers)
    for (let i = 1; i < r.pts.length; i++) {
      if (r.pts[i].level > r.pts[i - 1].level + 1e-6) up.push(`${r.id} ${xy(r.pts[i])}`);
      if (r.s[i] - r.s[i - 1] > 40.5) gap.push(`${r.id} ${xy(r.pts[i])} ${f(r.s[i] - r.s[i - 1], 1)} m`);
    }
  line(!up.length, `levels never rise downstream: ${up.length} places`, up);
  line(!gap.length, `points at most 40 m apart: ${gap.length} longer`, gap);
  console.log(
    `     ${R.rivers.filter((r) => !r.arm).length} rivers, streams and canals, ${R.rivers.reduce((s, r) => s + r.pts.length, 0)} points, ${f(R.rivers.reduce((s, r) => s + r.s[r.s.length - 1], 0) / 1000, 0)} km, ${R.lakes.length} lakes and ponds, ${R.structures.length} structures`,
  );
}
{
  const l = [],
    ang = [];
  for (const r of R.rivers)
    for (const [id, i] of [
      [r.joins, r.pts.length - 1],
      [r.from, 0],
    ]) {
      if (!id) continue;
      const m = by.get(id),
        p = r.pts[i];
      if (!m) {
        l.push(`${r.id}: ${id} missing`);
        continue;
      }
      const q = onto(m, p.x, p.z);
      if (q.d > 0.05 || Math.abs(q.level - p.level) > 0.05)
        l.push(
          `${r.id} ${i ? 'joins' : 'leaves'} ${id}: ${f(q.d)} m beside the centre line, level ${f(q.level - p.level)} off`,
        );
      if (i && r.kind !== 'canal' && m.kind !== 'canal') {
        let k = i;
        while (k > 0 && r.s[i] - r.s[k] < q.w * 0.6 + r.pts[i].w) k--;
        const a = r.pts[k],
          b = m.pts[Math.max(0, q.i - 2)],
          c = m.pts[Math.min(m.pts.length - 1, q.i + 3)],
          ux = p.x - a.x,
          uz = p.z - a.z,
          vx = c.x - b.x,
          vz = c.z - b.z,
          al = (Math.acos((ux * vx + uz * vz) / Math.hypot(ux, uz) / Math.hypot(vx, vz)) * 180) / Math.PI;
        ang.push([r.id, al, r.arm]);
      }
    }
  line(!l.length, `confluences closed in plan and height (0.05 m): ${l.length} open`, l);
  const o = ang.filter((a) => !a[2] && (a[1] < 39 || a[1] > 91));
  line(
    !o.length,
    `junction angles ${ang
      .filter((a) => !a[2])
      .map((a) => `${a[0]} ${f(a[1], 0)}`)
      .join(', ')} (reference ${ref('river_junction_angle_deg')})`,
    o.map((a) => a[0] + ' ' + f(a[1], 0)),
  );
}

// ---------------------------------------------------------------- course
const reachOf = (id, a, b, ok = () => true) => {
  const r = by.get(id);
  let i = r.pts.findIndex((p) => p.z >= a && ok(p)),
    j = r.pts.findIndex((p) => p.z >= b);
  if (j < 0) j = r.pts.length - 1;
  return { r, i: Math.max(0, i), j, p: r.pts.slice(Math.max(0, i), j + 1), s: r.s.slice(Math.max(0, i), j + 1) };
};
function course(q) {
  // sinuosity, spacing of the bends (inflections of the smoothed direction) and radius of the bends, both in widths
  const { p, s } = q,
    L = s[s.length - 1] - s[0],
    w = p.reduce((v, k) => v + k.w, 0) / p.length,
    st = Math.max(w * 0.5, (1.05 * L) / p.length),
    m = Math.floor(L / st),
    pos = [];
  let k = 0;
  for (let i = 0; i <= m; i++) {
    const t = s[0] + i * st;
    while (k < p.length - 2 && s[k + 1] < t) k++;
    const u = (t - s[k]) / (s[k + 1] - s[k]);
    pos.push([p[k].x + (p[k + 1].x - p[k].x) * u, p[k].z + (p[k + 1].z - p[k].z) * u]);
  }
  const th = [];
  for (let i = 1; i < pos.length; i++) {
    let a = Math.atan2(pos[i][1] - pos[i - 1][1], pos[i][0] - pos[i - 1][0]);
    if (th.length) {
      const o = th[th.length - 1];
      while (a - o > Math.PI) a -= 2 * Math.PI;
      while (a - o < -Math.PI) a += 2 * Math.PI;
    }
    th.push(a);
  }
  const cu = [];
  for (let i = 1; i < th.length - 1; i++) cu.push((th[i + 1] - th[i - 1]) / 2 / st);
  let bends = 0,
    sg = 0;
  const rad = [];
  let pk = 0;
  for (const c of cu) {
    if (Math.abs(c) * w < 0.06) continue;
    if (Math.sign(c) !== sg) {
      if (sg) {
        bends++;
        rad.push(1 / pk / w);
      }
      sg = Math.sign(c);
      pk = 0;
    }
    pk = Math.max(pk, Math.abs(c));
  }
  if (pk) {
    bends++;
    rad.push(1 / pk / w);
  }
  // sinuosity against the valley axis: chords over 14 widths of river
  const seg = Math.max(2, Math.round((14 * w) / st)),
    ch = [];
  for (let i = 0; i + seg < pos.length; i += seg)
    ch.push((seg * st) / (Math.hypot(pos[i + seg][0] - pos[i][0], pos[i + seg][1] - pos[i][1]) || 1));
  rad.sort((a, b) => a - b);
  return {
    S: L / Math.hypot(p[0].x - p[p.length - 1].x, p[0].z - p[p.length - 1].z),
    local: ch.reduce((a, b) => a + b, 0) / (ch.length || 1),
    wave: (2 * L) / Math.max(1, bends) / w,
    rmin: rad[0],
    rmed: rad[rad.length >> 1],
    w,
    L,
  };
}
{
  const Q = [
    ['sumikawa', -10900, -4000, 1.3, 1.65, 'free'],
    ['azuma', -23900, -18000, 1.25, 1.65, 'free'],
    ['azuma', -18000, -1500, 1.25, 1.65, 'free'],
    ['sumikawa', -800, 11000, 1.05, 1.25, 'city'],
    ['azuma', 4000, 16500, 1.05, 1.25, 'city'],
    ['sakura', -7800, -4500, 1.2, 1.7, 'free'],
    ['ayase', -17000, -7200, 1.25, 1.7, 'free'],
    ['tashiro', -22000, -13800, 1.2, 1.7, 'free'],
    ['kitano', -17000, -11000, 1.2, 1.7, 'free'],
  ];
  for (const [id, a, b, lo, hi, k] of Q) {
    const c = course(reachOf(id, a, b)),
      ok =
        c.S >= lo &&
        c.S <= hi &&
        c.rmin >= 1.5 &&
        (k === 'city' || (c.rmed >= 1.7 && c.rmed <= 10 && c.wave > 10 && c.wave < 26));
    line(
      ok,
      `${id} z ${a / 1000}..${b / 1000} km, ${k}: sinuosity ${f(c.S)} (${lo}..${hi}), two bends every ${f(c.wave, 1)} widths of river (axis ${ref('meander_wavelength_to_width_ratio')}), bend radius ${f(c.rmin, 1)} least, ${f(c.rmed, 1)} median (${ref('meander_radius_to_width_ratio')}), width ${f(c.w, 0)} m`,
    );
  }
}
{
  const G = [
    ['sumikawa gorge', 'sumikawa', -18500, -17000, 'mountain'],
    ['sumikawa fan', 'sumikawa', -15000, -11200, 'fan'],
    ['sumikawa middle', 'sumikawa', -7500, -1000, 'middle'],
    ['sumikawa tidal', 'sumikawa', 1700, 10400, 'tidal'],
    ['azuma upper', 'azuma', -23900, -18000, 'fan'],
    ['azuma middle', 'azuma', -12500, 2000, 'middle'],
    ['azuma tidal', 'azuma', 7600, 13500, 'tidal'],
  ];
  for (const [nm, id, a, b, k] of G) {
    const q = reachOf(id, a, b),
      g = ((q.p[0].level - q.p[q.p.length - 1].level) / (q.s[q.s.length - 1] - q.s[0])) * 1000,
      v = V[`river_gradient_${k}_permille`],
      lo = v.min * (k === 'fan' ? 0.7 : k === 'tidal' ? 0.2 : 0.9),
      hi = v.max * 1.35;
    line(g >= lo && g <= hi, `gradient ${nm}: ${f(g)} per mille (reference ${v.min}..${v.max})`);
  }
}
{
  const P = (id, z) => {
      const r = by.get(id);
      return r.pts[
        Math.max(
          0,
          r.pts.findIndex((p) => p.z >= z),
        )
      ];
    },
    L = [
      ['sumikawa', -18550, 96, 1],
      ['sumikawa', -17000, 81, 1.5],
      ['sumikawa', -800, 5.2, 0.3],
      ['sumikawa', 1500, 1.2, 0.2],
      ['sumikawa', 4800, 0.3, 0.1],
      ['sumikawa', 8000, 0.05, 0.05],
      ['azuma', -1500, 7, 0.4],
      ['azuma', 4000, 1.6, 0.2],
      ['azuma', 7500, 0.6, 0.05],
      ['azuma', 13500, 0.1, 0.05],
    ],
    o = L.filter(([id, z, y, t]) => Math.abs(P(id, z).level - y) > t);
  line(
    !o.length,
    `levels of section 7: ${L.map(([id, z]) => `${id[0]}${z / 1000}: ${f(P(id, z).level)}`).join(', ')}`,
    o.map((q) => q.join(' ')),
  );
}
{
  const l = [];
  for (const r of R.rivers)
    for (let i = 1; i < r.pts.length; i++) {
      const h = r.pts[i - 1].level - r.pts[i].level,
        d = r.s[i] - r.s[i - 1],
        a = r.pts[i];
      if (h < 0.25 || h / d < 0.15) {
        if (
          r.kind === 'canal' &&
          h > 0.012 &&
          !R.structures.some((q) => q.river === r.id && Math.hypot(q.x - a.x, q.z - a.z) < 30)
        )
          l.push(`${r.id} ${xy(a)}: canal falls ${f(h)} m without a gate`);
        continue;
      }
      const s = R.structures.find((q) => q.river === r.id && Math.hypot(q.x - a.x, q.z - a.z) < 30),
        D = R.lakes.find((q) => q.dam)?.dam;
      if (s && (s.kind === 'fall' || h <= 3.05)) continue;
      if (D && Math.hypot(D.x - a.x, D.z - a.z) < 80) continue;
      if (r.pts[i].cs === 'gorge' && h / d < 0.4) continue;
      l.push(`${r.id} ${xy(a)}: ${f(h)} m in ${f(d, 1)} m`);
    }
  line(!l.length, `every drop has its weir, lock, gate, fall or the dam: ${l.length} without`, l);
  const c = {};
  for (const q of R.structures) c[q.kind] = (c[q.kind] || 0) + 1;
  console.log(
    '     ' +
      Object.entries(c)
        .map(([k, v]) => `${v} ${k}`)
        .join(', '),
  );
}

// ---------------------------------------------------------------- water against the ground
const near = new Map();
R.rivers.forEach((r, ri) =>
  r.pts.forEach((p, i) => {
    const k = Math.floor(p.x / 200) * 4096 + Math.floor(p.z / 200);
    (near.get(k) || near.set(k, []).get(k)).push([ri, p, i]);
  }),
);
const other = (r, x, z, m) => {
  const a = Math.floor(x / 200),
    b = Math.floor(z / 200);
  for (let i = a - 2; i <= a + 2; i++)
    for (let j = b - 2; j <= b + 2; j++)
      for (const [ri, p] of near.get(i * 4096 + j) || [])
        if (R.rivers[ri] !== r && Math.hypot(p.x - x, p.z - z) < p.w / 2 + 20 + m) return true;
  return false;
};
{
  const tot = {},
    L = { dry: [], hang: [], edge: [], bed: [], bank: [] };
  let N = 0,
    dry = 0,
    all = 0;
  const hist = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (const r of R.rivers)
    for (let i = 1; i < r.pts.length - 1; i++) {
      const p = r.pts[i],
        q = r.pts[i + 1],
        [dx, dz] = dir(r.pts, i);
      if (!inMap(p.x, p.z) || p.lake || (p.level < 0.001 && other(r, p.x, p.z, 0))) continue;
      const drop = Math.max(r.pts[i - 1].level - p.level, p.level - q.level) > 0.4;
      all++;
      if (
        F.at(p.x, p.z) > p.level - 0.15 &&
        !R.lakes.some((q) => q.dam && Math.hypot(q.dam.x - p.x, q.dam.z - p.z) < 60)
      ) {
        dry++;
        L.dry.push(`${r.id} ${xy(p)}: bed ${f(F.at(p.x, p.z) - p.level)} above the water`);
      }
      if (drop) continue;
      const hw = p.w / 2,
        B = 10 + (hw < 7 ? 2 : 0);
      for (const s of [1, -1]) {
        const X = dz * s,
          Z = -dx * s,
          h = (e) => F.at(p.x + X * (hw + e), p.z + Z * (hw + e)) - p.level;
        if (other(r, p.x + X * (hw + 6), p.z + Z * (hw + 6), 14)) continue;
        const sea = W[cell(p.x + X * (hw + 20), p.z + Z * (hw + 20))];
        if (sea === 1 || sea === 3) continue;
        N++;
        const k = (tot[p.cs] ||= { n: 0, edge: 0, bed: 0, bank: 0, hang: 0 });
        k.n++;
        let e = -Math.min(8, hw);
        while (e < 12 && h(e) < 0) e += 0.5;
        hist[Math.max(0, Math.min(8, Math.round(e / 2) + 4))]++;
        if (Math.abs(e) > 4) {
          k.edge++;
          L.edge.push(`${r.id} ${p.cs} ${xy(p)} w ${p.w}: edge ${f(e, 1)}`);
        }
        if (hw > 7.5 && h(-6) > -1.2) {
          k.bed++;
          L.bed.push(`${r.id} ${p.cs} ${xy(p)} w ${p.w}: bed ${f(h(-6))} at 6 m inside`);
        }
        if (h(6) < 0.5) {
          k.bank++;
          L.bank.push(`${r.id} ${p.cs} ${xy(p)} w ${p.w}: bank ${f(h(6))} at 6 m outside`);
        }
        if (h(B) < 0.2) {
          k.hang++;
          L.hang.push(`${r.id} ${p.cs} ${xy(p)}: ground ${f(h(B))} beside the water`);
        }
      }
    }
  const sum = (k) => Object.values(tot).reduce((s, t) => s + t[k], 0);
  line(dry / all < 0.002, `dry stretches: ${dry} of ${all} points`, L.dry);
  line(sum('hang') / N < 0.001, `water above its banks: ${sum('hang')} of ${N} edges`, L.hang);
  line(
    sum('edge') / N < 0.01,
    `ground crosses the water within 4 m of the edge: ${sum('edge')} of ${N} do not (position in steps of 2 m from -8: ${hist.join(' ')})`,
    L.edge,
  );
  line(sum('bed') / N < 0.01, `bed 1.2 m below the water 6 m inside: ${sum('bed')} misses`, L.bed);
  line(sum('bank') / N < 0.01, `bank 0.5 m above the water 6 m outside: ${sum('bank')} misses`, L.bank);
  console.log(
    '     misses per section: ' +
      Object.entries(tot)
        .map(([k, t]) => `${k} ${t.n}/${t.edge}/${t.bed}/${t.bank}`)
        .join('  '),
  );
}
{
  // land cells beside the water that lie below its level
  const Q = new Set(),
    D = R.lakes.find((q) => q.dam)?.dam,
    S = R.structures.filter((q) => q.kind === 'fall'),
    steep = (x, z) => (D && Math.hypot(D.x - x, D.z - z) < 320) || S.some((q) => Math.hypot(q.x - x, q.z - z) < 40);
  let wet = 0;
  for (let k = 0; k < W.length; k++)
    if (W[k] > 1 && ++wet && !steep((k % n) * 10 - H, ((k / n) | 0) * 10 - H))
      for (const d of [1, -1, n, -n]) {
        const q = k + d;
        if (q >= 0 && q < W.length && !W[q] && T[q] < WL[k] - 0.15) Q.add(q);
      }
  const o = {};
  for (const k of Q) {
    const c = `${Math.round(((k % n) * 10 - H) / 200) * 200},${Math.round((((k / n) | 0) * 10 - H) / 200) * 200}`;
    o[c] = (o[c] || 0) + 1;
  }
  line(
    Q.size < wet * 0.001,
    `land cells beside the water that lie more than 0.15 m below it: ${Q.size} (${wet} water cells)`,
    Object.entries(o)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${v} near ${k}`),
  );
}
{
  const lost = [];
  let c = 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      if (W[k] !== 2 && W[k] !== 4) continue;
      c++;
      const x = i * 10 - H,
        z = j * 10 - H;
      let ok = false;
      const a = Math.floor(x / 200),
        b = Math.floor(z / 200);
      for (let u = a - 1; u <= a + 1 && !ok; u++)
        for (let v = b - 1; v <= b + 1 && !ok; v++)
          for (const [, p] of near.get(u * 4096 + v) || [])
            if (Math.hypot(p.x - x, p.z - z) < p.w / 2 + 28) {
              ok = true;
              break;
            }
      if (!ok) lost.push(`${x},${z}`);
    }
  line(lost.length < c * 0.0005, `mask cells away from any river: ${lost.length} of ${c}`, lost);
}
for (const l of R.lakes) {
  // rings closed, shore in place
  const P = [l.poly, ...(l.holes || [])];
  let bank = 0,
    wet = 0,
    N = 0,
    a = 1e9;
  const D = l.dam,
    at = [];
  for (const g of P)
    for (let i = 0; i < g.length; i++) {
      const p = g[i],
        q = g[(i + 1) % g.length],
        L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      for (let t = 5; t < L; t += 10) {
        const x = p[0] + ((q[0] - p[0]) * t) / L,
          z = p[1] + ((q[1] - p[1]) * t) / L;
        if (
          (D && Math.hypot(x - D.x, z - D.z) < 240) ||
          (l.causeways || []).some((c) => Math.hypot(x - c.x, z - c.z) < c.w + c.len / 2 + 6)
        )
          continue;
        let nx = (q[1] - p[1]) / L,
          nz = -(q[0] - p[0]) / L;
        if (inPoly(l.poly, x + nx * 2, z + nz * 2) && !(l.holes || []).some((h) => inPoly(h, x + nx * 2, z + nz * 2))) {
          nx = -nx;
          nz = -nz;
        }
        if (other(null, x, z, 30)) continue;
        N++;
        const close = (sx, sz) =>
            P.some((r) =>
              r.some((q, k) => {
                const e = r[(k + 1) % r.length],
                  ex = e[0] - q[0],
                  ez = e[1] - q[1],
                  t = Math.max(0, Math.min(1, ((sx - q[0]) * ex + (sz - q[1]) * ez) / (ex * ex + ez * ez || 1)));
                return Math.hypot(sx - q[0] - ex * t, sz - q[1] - ez * t) < 5.5;
              }),
            ),
          at7 = (e, no) => (close(x + nx * e, z + nz * e) ? no : F.at(x + nx * e, z + nz * e) - l.level),
          o = at7(7, 9),
          u = at7(-6, -9);
        if (o < 0.25) {
          bank++;
          at.push(`${f(x, 0)},${f(z, 0)} bank ${f(o)}`);
        }
        if (u > -0.3) {
          wet++;
          at.push(`${f(x, 0)},${f(z, 0)} bed ${f(u)}`);
        }
        a = Math.min(a, o);
      }
    }
  const b = bbox(l.poly);
  line(
    bank + wet <= Math.max(3, N * 0.02),
    `${l.id} (${l.kind}) level ${l.level}, ${f((b.x1 - b.x0) / 1000)} x ${f((b.z1 - b.z0) / 1000)} km${l.holes ? `, ${l.holes.length} island(s)` : ''}: shore open at ${bank}, bed too high at ${wet} of ${N} places`,
    at,
  );
}
// ---------------------------------------------------------------- dikes
for (const [id, a, b, lo, hi] of [
  ['azuma', -17000, 13000, 320, 580],
  ['sumikawa', -10000, -4500, 300, 420],
]) {
  const q = reachOf(id, a, b, (p) => p.cs === 'levee'),
    C = [],
    hL = [],
    cr = [];
  q.p.forEach((p, i) => {
    if (p.cs !== 'levee') return;
    const sl = 2.5 * (p.crestL - p.level - p.fh);
    C.push(p.w + p.flL + p.flR + 2 * (sl + 3));
    if (i % 4) return;
    const [dx, dz] = dir(q.p, i);
    for (const [s, S] of [
      [1, 'L'],
      [-1, 'R'],
    ]) {
      if (p['bank' + S] === 'super') continue;
      const e = p.w / 2 + p['fl' + S] + sl + 5,
        X = dz * s,
        Z = -dx * s;
      if (other(q.r, p.x + X * e, p.z + Z * e, 60)) continue;
      let top = -99;
      for (let q = -4; q <= 20; q += 2) top = Math.max(top, F.at(p.x + X * (e + q), p.z + Z * (e + q)));
      cr.push(top - p['crest' + S]);
      hL.push(p['crest' + S] - F.at(p.x + X * (p.w / 2 + p['mg' + S] + 12), p.z + Z * (p.w / 2 + p['mg' + S] + 12)));
    }
  });
  C.sort((x, y) => x - y);
  hL.sort((x, y) => x - y);
  cr.sort((x, y) => x - y);
  const m = (v, k) => v[Math.floor((v.length - 1) * k)];
  line(
    m(C, 0.1) >= lo * 0.95 && m(C, 0.9) <= hi * 1.15,
    `${id} dike to dike across the river ${f(m(C, 0.1), 0)}..${f(m(C, 0.5), 0)}..${f(m(C, 0.9), 0)} m (plan ${lo}..${hi})`,
  );
  line(m(cr, 0.03) > -0.9, `${id} crown on the grid against the plan: ${f(m(cr, 0.03))}..${f(m(cr, 0.97))} m`);
  line(
    m(hL, 0.5) > 2 && m(hL, 0.5) < 10,
    `${id} dike above the land behind it: ${f(m(hL, 0.1), 1)}..${f(m(hL, 0.5), 1)}..${f(m(hL, 0.9), 1)} m (reference ${ref('levee_height_above_land_big_m')})`,
  );
}
{
  const n50 = 961,
    h = new Float32Array(n50 * n50);
  for (let j = 0; j < n50; j++) for (let i = 0; i < n50; i++) h[j * n50 + i] = T[j * 5 * n + i * 5];
  const w = buildWater(R, new HeightField(h, n50, 50)),
    o = w.warnings.filter((s) => /adjusted|unusable|doubled|ignored/.test(s) || (/drop/.test(s) && !/dam/.test(s)));
  line(
    !o.length,
    `water surface: ${w.idx.length / 3} triangles, ${o.length} complaints of src/systems/water-geometry.js`,
    o,
  );
  const P = w.pos,
    I = w.idx,
    E = new Map();
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = I[t + k],
        b = I[t + ((k + 1) % 3)],
        key = (v) => P[v * 3] + ',' + P[v * 3 + 2],
        ka = key(a),
        kb = key(b),
        e = ka < kb ? ka + '|' + kb : kb + '|' + ka;
      E.set(e, E.has(e) ? null : [a, b, t / 3]);
    }
  let all = 0,
    open = 0;
  const l = [];
  for (const e of E.values()) {
    if (!e) continue;
    const [a, b, t] = e,
      x = (P[a * 3] + P[b * 3]) / 2,
      z = (P[a * 3 + 2] + P[b * 3 + 2]) / 2,
      L = Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 2] - P[b * 3 + 2]),
      y = (P[a * 3 + 1] + P[b * 3 + 1]) / 2;
    if (!inMap(x, z)) continue;
    all += L;
    const d = y - F.at(x, z),
      D = R.lakes.find((q) => q.dam)?.dam;
    if (
      d < 0.03 ||
      (D && Math.hypot(D.x - x, D.z - z) < 200) ||
      R.structures.some((q) => q.kind === 'fall' && Math.hypot(q.x - x, q.z - z) < 32)
    )
      continue;
    open += L;
    l.push([
      d * L,
      `${w.surfaces[w.tri[t]].id} ${f(x, 0)},${f(z, 0)}: ground ${f(d)} m below the water over ${f(L, 0)} m`,
    ]);
  }
  l.sort((a, b) => b[0] - a[0]);
  line(
    open < all * 0.004,
    `rim of the water surface that stands above the ground: ${f(open, 0)} of ${f(all / 1000, 0)} km`,
    l.map((q) => q[1]),
  );
}
console.log(bad ? `${bad} out of range` : 'all in range');
process.exitCode = bad ? 1 : 0;
