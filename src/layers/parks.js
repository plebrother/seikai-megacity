// Parks, gardens, sports grounds and neighbourhood parks. The large ones come from stage 76 as extras `parkland` (one item per 250 m cell and park, centimetres
// around its centre): s surfaces [kind, points, triangles], w water, e shores, a gate ramps, k approaches over the ground of blocks, g centre lines of ways, l hedges and fences, t plants, p things, n things on
// the water, b buildings, c bridges, st stairs, f ways in a simpler shape for lod 2. The small ones (block ground of kind 7) are worked out by parks-pocket.js.
import { M } from '../../core/matids.js';
import { hashN } from '../../core/rng.js';
import { mixHex } from '../../core/plantkit.js';
import { KINDS, LIFT, LINES } from './parks-kinds.js';
import { drape, open, Tops } from './parks-drape.js';
import { Grove, plants, things } from './parks-put.js';
import { wire } from './parks-lines.js';
import { building, bridge, stairs } from './parks-build.js';
import { pockets } from './parks-pocket.js';
const EDGE = {
  gravel: 0xc9bd9f,
  sand: 0xd2c39c,
  side: 0xc6b896,
  main: 0xcbc3b2,
  approach: 0xc4bca9,
  plaza: 0xc7bcab,
  cart: 0x9aa1aa,
  bike: 0xb98473,
  trail: 0xb09b72,
};
/** Height of a kind above the terrain. Beds are blocks of plants, higher than the ways around them. */
export const lift = (k, lod) =>
  k.up
    ? lod
      ? LIFT[lod](8)
      : LIFT[0](k.lv) + k.up
    : LIFT[lod](k.lv) + (k.id === 'clay' ? [0.0125, 0.04, 0.12][lod] : 0); // the clay of the infield is let into the turf: cut to the centimetre, so the two may lap by a sliver

function surfaces(t, lod, out, c, tops) {
  const mb = out.mesh('ground'),
    H = t.h,
    X0 = c.x - 125,
    X1 = c.x + 125,
    Z0 = c.z - 125,
    Z1 = c.z + 125,
    on = (a, b, k, v) => Math.abs(a[k] - v) < 0.006 && Math.abs(b[k] - v) < 0.006,
    border = (a, b) => on(a, b, 0, X0) || on(a, b, 0, X1) || on(a, b, 1, Z0) || on(a, b, 1, Z1),
    pick = hashN(c.id?.length || 0, c.id?.charCodeAt(0) || 0, c.id?.charCodeAt(1) || 0);
  for (const [ki, P, T] of lod === 2 && c.f ? [...(c.s || []).filter((q) => !KINDS[q[0]]?.w), ...c.f] : c.s || []) {
    const k = KINDS[ki];
    if (!k || (lod === 2 && k.far < 0)) continue;
    const p = open(P, c.x, c.z),
      h = lift(k, lod),
      v = k.id === 'court' ? Math.abs(Math.round(p[0][0] / 40) + Math.round(p[0][1] / 40)) : pick;
    if (tops) tops.add(p, T, h);
    const hex = k.hex[v % 3];
    mb.use(hex, k.mat);
    const bed = k.up;
    drape(mb, H, p, T, h, {
      S: lod === 2 ? 20 : 10,
      border,
      skirt: lod === 0 && k.id !== 'line' && k.id !== 'mark' && k.id !== 'pool' ? 0.06 : lod === 1 && bed ? 0 : null,
      edge: lod === 0 || bed ? (EDGE[k.id] ?? mixHex(hex, bed ? 0x3f7f4a : 0x6f8f5a, bed ? 0.45 : 0.25)) : null,
    });
  }
  if (lod === 2) {
    mb.use(0x79c0ea, M.WATER_STILL);
    for (const [, P, T] of c.w || [])
      drape(
        mb,
        H,
        open(P, c.x, c.z),
        T,
        LIFT[2](0) + 0.1 /* the simplified banks reach over the water here and there */,
        { S: 20 },
      );
    return;
  }
  mb.use(0x79c0ea, M.WATER_STILL);
  for (const [lv, P, T] of c.w || []) {
    const p = open(P, c.x, c.z),
      y = lv / 100,
      id = p.map((q) => mb.v(q[0], y, q[1], 0, 1, 0, q[0], q[1]));
    for (let i = 0; i < T.length; i += 3) mb.i3(id[T[i]], id[T[i + 2]], id[T[i + 1]]);
    if (lod === 0) pondSolids(t, p, T, y, out);
  }
  for (const e of c.e || []) {
    const lv = e[0] / 100,
      w = (i) => [c.x + e[2 + i * 2] / 100, c.z + e[3 + i * 2] / 100],
      [O0, O1, I0, I1, D0, D1] = [0, 1, 2, 3, 4, 5].map(w),
      up = e[1] === 2 ? (lod ? 0.3 : 0.26) : lod ? 0.22 : 0.1,
      y = (q, h) => [q[0], H.at(q[0], q[1]) + h, q[1]],
      b = (q) => [q[0], lv - 0.3, q[1]];
    const [top, side] =
      e[1] === 2
        ? [
            [0xdedbd2, M.STONE],
            [0xc3c2bb, M.STONE],
          ]
        : e[1] === 1
          ? [
              [0xb9bbb4, M.STONE],
              [0xa3a79f, M.STONE],
            ]
          : [
              [0xa9cf7d, M.GRASS],
              [0xb79f77, M.SOIL],
            ];
    mb.use(...top).quad(y(O0, up), y(I0, up), y(I1, up), y(O1, up));
    if (lod === 0) mb.quad(y(O1, -0.06), y(O0, -0.06), y(O0, up), y(O1, up));
    mb.use(...side).quad(b(D0), b(D1), y(I1, up), y(I0, up));
  }
}
/** Ramps between the sidewalk and the first metres of a way. */
function ramps(t, lod, out, c) {
  if (lod > 1) return;
  const mb = out.mesh('ground'),
    H = t.h;
  for (const [ki, w, gx, gz, px, pz, y] of c.a || []) {
    const k = KINDS[ki],
      a = [c.x + gx / 100, c.z + gz / 100],
      b = [c.x + px / 100, c.z + pz / 100],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      dx = (b[0] - a[0]) / l,
      dz = (b[1] - a[1]) / l,
      r = w / 200,
      L = LIFT[lod](k.lv),
      n = 4,
      row = [];
    for (let i = 0; i <= n; i++) {
      const s = i / n;
      row.push(
        [1, -1].map((e) => {
          const x = a[0] + (b[0] - a[0]) * s + dz * r * e,
            z = a[1] + (b[1] - a[1]) * s - dx * r * e,
            h = H.at(x, z),
            Y = y / 100 + 0.012 + (lod ? 0.05 : 0);
          return [x, i === n ? h + L - (lod ? 0.07 : 0.03) : i === 0 ? Y : Math.max(Y + (h + L - Y) * s, h + 0.05), z];
        }),
      );
    }
    mb.use(k.hex[1], k.mat);
    for (let i = 0; i < n; i++) {
      const [A, B] = row[i],
        [C, D] = row[i + 1];
      mb.quad(B, D, C, A);
      for (const [p, q] of [
        [C, A],
        [B, D],
      ]) {
        const lo = (e) => [e[0], Math.min(H.at(e[0], e[2]), e[1]) - 0.45, e[2]];
        mb.quad(lo(p), lo(q), q, p);
      }
    }
    if (lod === 0) out.walk([row[0][0], row[0][1], row[n][1], row[n][0]].map((q) => q.slice()));
  }
}
/** Ways over the levelled ground between a street and the park: [kind, width, then for every metre x, z, height at the left and at the right, and how far each of them is above the ground]. */
function crossings(t, lod, out, c) {
  if (lod > 1) return;
  const mb = out.mesh('ground');
  for (const [ki, w, P] of c.k || []) {
    const k = KINDS[ki],
      n = P.length / 6,
      Q = (i, e = 0) => [
        c.x + P[i * 6] / 100,
        P[i * 6 + (e < 0 ? 3 : 2)] / 100 + (lod ? 0.1 : 0),
        c.z + P[i * 6 + 1] / 100,
      ],
      dam = (i, e) => P[i * 6 + (e < 0 ? 5 : 4)] / 100,
      a = Q(0),
      b = Q(n - 1),
      l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1,
      nx = ((b[2] - a[2]) / l) * (w / 200),
      nz = (-(b[0] - a[0]) / l) * (w / 200),
      row = (i, e, d = 0) => {
        const q = Q(i, e);
        return [q[0] + nx * e, q[1] - d, q[2] + nz * e];
      },
      S = lod ? Math.max(1, Math.round(n / 5)) : 1;
    for (let i = 0; i < n - 1;) {
      const j = Math.min(n - 1, i + S),
        [A, B, C, D] = [row(i, 1), row(i, -1), row(j, 1), row(j, -1)];
      mb.use(k.hex[1], k.mat).quad(B, D, C, A);
      if (lod === 0) out.walk([A, C, D, B]);
      for (const e of [1, -1]) {
        // side walls down into the ground, with a parapet where the way runs on a dam
        const da = dam(i, e),
          db = dam(j, e),
          high = Math.max(da, db) > 0.6,
          g = [row(i, e, da + 0.6), row(j, e, db + 0.6)];
        if (lod && !high) continue;
        const top = high ? -0.8 : 0,
          u = [row(i, e, top), row(j, e, top)],
          face = (p, q, r, s) => (e > 0 ? mb.quad(q, p, s, r) : mb.quad(p, q, r, s));
        mb.use(high ? 0xcfc9bc : (EDGE[k.id] ?? 0xcbc3b2), high ? M.STONE : M.PLAIN);
        face(g[0], g[1], u[1], u[0]);
        if (!high) continue;
        const f = e * (1 - 70 / w),
          v = [i, j].map((m, h) => {
            const q = Q(m, e),
              y = u[h][1];
            return [
              [q[0] + nx * f, y, q[2] + nz * f],
              [q[0] + nx * f, q[1] - 0.1, q[2] + nz * f],
            ];
          });
        face(u[0], u[1], v[1][0], v[0][0]);
        face(v[0][0], v[1][0], v[1][1], v[0][1]);
        const cap = (h) => {
            const m = h ? j : i,
              o = row(m, e, 0.1),
              P4 = [o, u[h], v[h][0], v[h][1]];
            h > 0 !== e > 0 ? mb.quad(P4[3], P4[2], P4[1], P4[0]) : mb.quad(P4[0], P4[1], P4[2], P4[3]);
          },
          on = (m) => m >= 0 && m < n - 1 && Math.max(dam(m, e), dam(Math.min(n - 1, m + S), e)) > 0.6;
        if (!on(i - S)) cap(0);
        if (!on(j)) cap(1);
      }
      i = j;
    }
  }
}
/** Hedges, fences, walls. */
function lines(t, lod, out, c) {
  const H = t.h;
  for (const [kind, P] of c.l || []) {
    const D = LINES[kind];
    if (!D) continue;
    const [h, w, hex] = D,
      tall = h > 5;
    if (lod === 2 && !tall && kind !== 'wall') continue;
    const p = [];
    for (let i = 0; i < P.length; i += 2) p.push([c.x + P[i] / 100, c.z + P[i + 1] / 100]);
    const solid = ['hedge', 'low', 'stone', 'wall', 'bleach'].includes(kind);
    if (lod === 1 && !solid && !tall) continue;
    wire(out, H, p, kind, h, w, hex, solid, lod);
  }
}
/** Walking surfaces along the ways: pieces of about 8 m, end to end. */
function walks(t, out, c) {
  for (const [ki, w, P] of c.g || []) {
    const L = LIFT[0](KINDS[ki].lv),
      r = Math.min(w / 20, 4.6),
      p = [];
    for (let i = 0; i < P.length; i += 2) p.push([c.x + P[i] / 100, c.z + P[i + 1] / 100]);
    let i = 0;
    while (i + 1 < p.length) {
      let j = i + 1,
        l = Math.hypot(p[j][0] - p[i][0], p[j][1] - p[i][1]);
      while (j + 1 < p.length) {
        const m = Math.hypot(p[j + 1][0] - p[i][0], p[j + 1][1] - p[i][1]);
        if (m > 10) break;
        j++;
        l = m;
      }
      if (l > 0.6) {
        const a = p[i],
          b = p[j],
          nx = ((b[1] - a[1]) / l) * r,
          nz = (-(b[0] - a[0]) / l) * r,
          q = (e, s) => {
            const x = e[0] + nx * s,
              z = e[1] + nz * s;
            return [x, t.h.at(x, z) + L, z];
          };
        out.walk([q(a, -1), q(b, -1), q(b, 1), q(a, 1)]);
      }
      i = j;
    }
  }
}

export default {
  lods: [0, 1, 2],
  build(t, lod, out) {
    const grove = new Grove(out, lod);
    for (const c of t.meta.parkland || []) {
      if (!t.inCell(c.x, c.z)) continue;
      const tops = lod === 0 ? new Tops() : null;
      surfaces(t, lod, out, c, tops);
      ramps(t, lod, out, c);
      crossings(t, lod, out, c);
      lines(t, lod, out, c);
      plants(t, lod, c, grove);
      things(t, lod, out, c, tops);
      if (lod === 0) walks(t, out, c);
      for (const b of c.b || []) building(t, b, lod, out, grove);
      for (const b of c.c || []) bridge(t, b, lod, out);
      for (const s of c.st || []) stairs(t, c, s, lod, out);
    }
    pockets(t, lod, out, grove);
    grove.flush();
  },
};
/** Nobody walks on a pond: rows of flat boxes over the water, a metre inside the shore, open below the bridges. */
function pondSolids(t, p, T, y, out) {
  const G = 2.5,
    br = (t.meta.parkland || []).flatMap((c) => c.c || []),
    cells = new Map(),
    near = (x, z, r) =>
      br.some((b) => {
        const dx = b.b[0] - b.a[0],
          dz = b.b[1] - b.a[1],
          s = Math.max(0, Math.min(1, ((x - b.a[0]) * dx + (z - b.a[1]) * dz) / (dx * dx + dz * dz || 1)));
        return Math.hypot(x - b.a[0] - dx * s, z - b.a[1] - dz * s) < b.w / 2 + r;
      });
  for (let k = 0; k < T.length; k += 3) {
    const [a, b, c] = [p[T[k]], p[T[k + 1]], p[T[k + 2]]],
      x0 = Math.ceil(Math.min(a[0], b[0], c[0]) / G - 0.5),
      x1 = Math.max(a[0], b[0], c[0]) / G - 0.5,
      e = (u, v, x, z) => (v[0] - u[0]) * (z - u[1]) - (v[1] - u[1]) * (x - u[0]);
    for (let j = Math.ceil(Math.min(a[1], b[1], c[1]) / G - 0.5); j <= Math.max(a[1], b[1], c[1]) / G - 0.5; j++)
      for (let i = x0; i <= x1; i++) {
        const x = (i + 0.5) * G,
          z = (j + 0.5) * G;
        if (e(a, b, x, z) >= 0 && e(b, c, x, z) >= 0 && e(c, a, x, z) >= 0 && !near(x, z, G * 0.75 + 0.3))
          (cells.get(j) || cells.set(j, new Set()).get(j)).add(i);
      }
  }
  let open = new Map();
  const put = (r) =>
    out.block({
      x: ((r.a + r.b + 1) / 2) * G,
      z: ((r.j + r.e + 1) / 2) * G,
      yaw: 0,
      w: (r.b - r.a + 1) * G,
      d: (r.e - r.j + 1) * G,
      y0: y - 1,
      y1: y + 1.3,
    });
  for (const j of [...cells.keys()].sort((a, b) => a - b)) {
    const row = [...cells.get(j)].sort((a, b) => a - b),
      next = new Map();
    for (let k = 0; k < row.length;) {
      let e = k;
      while (e + 1 < row.length && row[e + 1] === row[e] + 1) e++;
      const key = row[k] * 1e5 + row[e],
        r = open.get(key);
      if (r && r.e === j - 1) {
        r.e = j;
        next.set(key, r);
        open.delete(key);
      } else next.set(key, { a: row[k], b: row[e], j, e: j });
      k = e + 1;
    }
    for (const r of open.values()) put(r);
    open = next;
  }
  for (const r of open.values()) put(r);
}
