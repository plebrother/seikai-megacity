// Everything that is already on the ground, for the countryside stage: capsules (roads, junctions, tracks, water), lots and block grounds in shared arrays, sorted by 500 m tile.
import { sharedArr, sharedCopy } from './parallel.mjs';
import { LANDMARKS, PARKS } from '../../plan/masterplan.js';
import { ZONES as Z, ROADS as R } from '../../core/constants.js';
import { lotCorners, bbox } from '../../core/geo.js';
import { railStrips } from './strips.mjs';
export const NT = 96,
  PAD = 160,
  RES = 10,
  NG = 4801;
const MOUNTAIN = R.MOUNTAIN;
export function gather(ctx) {
  const read = (n, f) => {
      try {
        return ctx.has(n) ? ctx.readJSON(n) : f;
      } catch {
        return f;
      }
    },
    H = sharedCopy(ctx.readArr('terrain.f32')),
    zones = sharedCopy(ctx.readArr('zones.u8'));
  const S = [],
    hAt = (x, z) =>
      H[
        Math.max(0, Math.min(NG - 1, Math.round((z + 24000) / RES))) * NG +
          Math.max(0, Math.min(NG - 1, Math.round((x + 24000) / RES)))
      ];
  // kind: 1 road, 2 junction, 3 track, 4 water, 5 deck overhead
  const seg = (ax, az, bx, bz, r, kind, y = 0) => {
      if (Number.isFinite(ax + az + bx + bz + r)) S.push(ax, az, bx, bz, r, kind, y);
    },
    roads = [];
  let g = null;
  try {
    g = ctx.has('net.skt') ? ctx.readGraph('net.skt') : null;
  } catch (e) {
    ctx.log('no road net', e.message);
  }
  const lines = new Map();
  if (g)
    for (const e of g.edges) {
      const p = e.pts;
      if (e.dead || !p || p.length < 2) continue;
      if (e.st === 'T' && p.every((q) => hAt(q[0], q[2]) - q[1] > 7)) continue;
      const up = e.st === 'V' || e.st === 'B',
        r = e.w / 2 + Math.max(e.swL || 0, e.swR || 0) + (e.st === 'U' ? 5 : up ? 2 : 0);
      for (let i = 1; i < p.length; i++)
        seg(p[i - 1][0], p[i - 1][2], p[i][0], p[i][2], r, up ? 5 : 1, Math.max(p[i - 1][1], p[i][1]));
      if (e.lvl === 0 && e.st === 'G' && e.cls >= R.TRUNK) {
        roads.push(e);
      }
    }
  try {
    if (g && ctx.has('junctions.skt')) {
      const J = ctx.readPack('junctions.skt').arrays;
      for (const n of g.nodes) {
        const a = J.off[n.id],
          b = J.off[n.id + 1];
        if (!(b - a > 2)) continue;
        let r = 0;
        for (let k = a; k < b; k++) r = Math.max(r, Math.hypot(J.P[k * 2] - n.x, J.P[k * 2 + 1] - n.z));
        seg(n.x, n.z, n.x, n.z, Math.min(r, 34), 2);
      }
    }
  } catch {
    /* corridors alone */
  }
  for (const r of read('extras_rail.json', []))
    if (r?.p && r.st !== 'T') {
      const up = r.st === 'V' || r.st === 'B';
      for (let i = 1; i < r.p.length; i++)
        seg(
          r.p[i - 1][0],
          r.p[i - 1][2],
          r.p[i][0],
          r.p[i][2],
          (r.tracks || 2) * 2.1 + (up ? 3 : 5),
          up ? 5 : 3,
          r.p[i][1],
        );
    }
  for (const s of read('extras_stations.json', []))
    if (s?.kind !== 'under' && Number.isFinite(s?.yaw)) {
      const l = (s.len || 160) / 2 + 12,
        dx = Math.sin(s.yaw) * l,
        dz = Math.cos(s.yaw) * l;
      seg(s.x - dx, s.z - dz, s.x + dx, s.z + dz, (s.width || 18) / 2 + 9, 5, (s.y || 8) + 12);
    }
  const W = read('rivers.json', { rivers: [], lakes: [] });
  for (const r of W.rivers || [])
    for (let i = 1; i < (r.pts?.length || 0); i++) {
      const a = r.pts[i - 1],
        b = r.pts[i];
      seg(
        a.x,
        a.z,
        b.x,
        b.z,
        Math.max(a.w, b.w) / 2 + Math.max(9, a.mgL || 0, a.mgR || 0),
        4,
        Math.max(a.w, b.w) / 2 + 4,
      );
    }
  for (const l of W.lakes || [])
    for (let i = 0; i < (l.poly?.length || 0); i++) {
      const a = l.poly[i],
        b = l.poly[(i + 1) % l.poly.length];
      seg(a[0], a[1], b[0], b[1], 14, 4, 6);
    }
  // kind 6: openings of the terrain, paths and beaches of the waterfront, parks: outline and lines of 4 m through the inside
  const area = (P, r = 1.2, kind = 6, y = 0) => {
    let z0 = 1e9,
      z1 = -1e9;
    for (let i = 0; i < P.length; i++) {
      const a = P[i],
        b = P[(i + 1) % P.length];
      seg(a[0], a[1], b[0], b[1], r, kind, y);
      z0 = Math.min(z0, a[1]);
      z1 = Math.max(z1, a[1]);
    }
    if (z1 - z0 < 5) return;
    for (let z = z0 + 2.5; z < z1; z += 4) {
      const X = [];
      for (let i = 0; i < P.length; i++) {
        const a = P[i],
          b = P[(i + 1) % P.length];
        if (a[1] > z !== b[1] > z) X.push(a[0] + ((z - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
      }
      X.sort((p, q) => p - q);
      for (let i = 0; i + 1 < X.length; i += 2) seg(X[i], z, X[i + 1], z, 2.2, kind, y);
    }
  };
  // merge areas between carriageways, and all railway land with platforms and the tracks behind a terminus (the same strips that blocks and lots keep out of)
  if (g)
    for (const nd of g.nodes)
      for (const P of nd.ex?.gore || []) {
        const st = nd.edges.map((i) => g.edges[i]?.st);
        if (P.length < 3 || st.every((c) => c === 'T')) continue;
        const y = Math.max(...P.map((p) => p[2] ?? nd.y ?? 0)),
          up = P.some((p) => (p[2] ?? nd.y ?? 0) - hAt(p[0], p[1]) > 2.5);
        area(P, 2, up ? 5 : 1, y);
      }
  try {
    const rj = read('rail.json', null);
    if (rj?.lines)
      for (const q of railStrips(rj, { at: hAt }, true))
        if (q.st !== 'T')
          for (let i = 1; i < q.axis.length; i++) {
            const a = q.axis[i - 1],
              b = q.axis[i],
              up = q.st === 'V' || q.st === 'B';
            seg(a[0], a[2], b[0], b[2], q.half + 1, up ? 5 : 3, Math.max(a[1], b[1]));
          }
  } catch (e) {
    ctx.log('railway strips', e.message);
  }
  for (const h of read('extras_holes.json', [])) if (h?.poly?.length > 2) area(h.poly);
  for (const p of PARKS) area(p.poly || lotCorners(p.cx, p.cz, p.yaw || 0, p.w, p.d), 2.5);
  for (const w of read('extras_wfdrape.json', []))
    if (w?.p?.length > 5) {
      const P = [];
      for (let i = 0; i + 1 < w.p.length; i += 2) P.push([w.x + w.p[i] / 100, w.z + w.p[i + 1] / 100]);
      area(P);
    }
  for (const b of read('extras_bars.json', [])) if (b?.poly?.length > 2) area(b.poly);
  const L = [];
  try {
    const P = ctx.readPack('buildings.skt'),
      F = P.arrays.b_f32;
    for (let o = 0; o < F.length; o += 9) L.push(F[o], F[o + 2], F[o + 3], F[o + 4], F[o + 5], F[o + 6]);
  } catch {
    /* no lots yet */
  }
  for (const l of LANDMARKS)
    if (l.w && l.id !== 'rainbow_bridge') L.push(l.x, l.z, l.yaw || 0, l.w + 16, l.d + 16, l.h || 20);
  for (const [f, a] of [
    ['extras_wfkeep.json', 'a'],
    ['extras_foot_clear.json', 'yaw'],
    ['extras_sky_clear.json', 'yaw'],
  ])
    for (const q of read(f, [])) if (Number.isFinite(q?.w + q?.d)) L.push(q.x, q.z, q[a] || 0, q.w, q.d, 4);
  {
    const seen = new Set();
    for (const q of read('extras_railyards.json', [])) {
      const k = q?.id ?? `${q?.x}_${q?.z}`;
      if (seen.has(k) || !Number.isFinite(q?.x + q?.z + q?.w + q?.d)) continue;
      seen.add(k);
      L.push(q.x, q.z, q.yaw || 0, q.w + 6, q.d + 6, 9);
    }
  }
  for (const q of read('extras_parkareas.json', []))
    if (Number.isFinite(q?.x + q?.z + q?.w + q?.len)) L.push(q.x, q.z, q.yaw || 0, q.w + 8, q.len + 8, 6);
  for (const q of read('extras_tolls.json', []))
    if (Number.isFinite(q?.x + q?.z)) L.push(q.x, q.z, q.yaw || 0, (q.lanes || 1) * 5 + 14, 40, 8);
  let B = null;
  try {
    B = ctx.readPack('blocks.skt').arrays;
  } catch {
    /* no blocks */
  }
  // sorted by tile
  const T = (v) => Math.floor((v + 24000) / 500),
    bins = (n, box) => {
      const c = new Int32Array(NT * NT + 1),
        each = (i, f) => {
          const [x0, z0, x1, z1] = box(i);
          for (let b = Math.max(0, T(z0 - PAD)); b <= Math.min(NT - 1, T(z1 + PAD)); b++)
            for (let a = Math.max(0, T(x0 - PAD)); a <= Math.min(NT - 1, T(x1 + PAD)); a++) f(b * NT + a);
        };
      for (let i = 0; i < n; i++) each(i, (k) => c[k + 1]++);
      for (let k = 0; k < NT * NT; k++) c[k + 1] += c[k];
      const ix = new Int32Array(c[NT * NT]),
        at = c.slice();
      for (let i = 0; i < n; i++)
        each(i, (k) => {
          ix[at[k]++] = i;
        });
      return { off: sharedCopy(c), ix: sharedCopy(ix) };
    };
  const seg32 = sharedCopy(Float64Array.from(S)),
    lots = sharedCopy(Float64Array.from(L)),
    segB = bins(S.length / 7, (i) => {
      const k = i * 7,
        r = S[k + 4];
      return [
        Math.min(S[k], S[k + 2]) - r,
        Math.min(S[k + 1], S[k + 3]) - r,
        Math.max(S[k], S[k + 2]) + r,
        Math.max(S[k + 1], S[k + 3]) + r,
      ];
    }),
    lotB = bins(L.length / 6, (i) => {
      const k = i * 6,
        r = Math.hypot(L[k + 3], L[k + 4]) / 2;
      return [L[k] - r, L[k + 1] - r, L[k] + r, L[k + 1] + r];
    });
  let ground = null;
  if (B?.bi) {
    const nb = B.bi.length / 5,
      own = [];
    for (let k = 0; k < nb; k++)
      if (B.go && B.go[k + 1] > B.go[k]) {
        let x0 = 1e9,
          z0 = 1e9,
          x1 = -1e9,
          z1 = -1e9;
        for (let i = B.ro[B.bi[k * 5 + 3]]; i < B.ro[B.bi[k * 5 + 4]]; i++) {
          const x = B.P[i * 3],
            z = B.P[i * 3 + 1];
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (z < z0) z0 = z;
          if (z > z1) z1 = z;
        }
        if (x1 > x0) own.push([k, x0, z0, x1, z1]);
      }
    const b = bins(own.length, (i) => own[i].slice(1));
    ground = {
      off: b.off,
      ix: sharedCopy(Int32Array.from(b.ix, (i) => own[i][0])),
      bi: sharedCopy(B.bi),
      ro: sharedCopy(B.ro),
      P: sharedCopy(B.P),
    };
  }
  return {
    H,
    zones,
    seg: seg32,
    segB,
    lots,
    lotB,
    ground,
    roads,
    graph: g,
    mountain: MOUNTAIN,
    water: ctx.has('water_mask.u8') ? sharedCopy(ctx.readArr('water_mask.u8')) : null,
  };
}
/** Coarse maps of the whole city with squares of 10 m. busy: 1 = something within `m` metres (2 = water); top: height in metres above the ground of what a cable has to pass (0..255). */
export function rasters(D, m = 9) {
  const n = 4800,
    busy = sharedArr(Uint8Array, n * n),
    top = sharedArr(Uint8Array, n * n),
    c = (v) => Math.max(0, Math.min(n - 1, Math.floor((v + 24000) / 10))),
    H = D.H,
    hy = (i, j) => H[j * NG + i],
    S = D.seg,
    L = D.lots;
  for (let k = 0; k < S.length; k += 7) {
    const ax = S[k],
      az = S[k + 1],
      dx = S[k + 2] - ax,
      dz = S[k + 3] - az,
      kind = S[k + 5],
      r = kind === 4 ? S[k + 6] : S[k + 4],
      l2 = dx * dx + dz * dz || 1,
      R2 = r + m + 5;
    for (let j = c(Math.min(az, az + dz) - R2); j <= c(Math.max(az, az + dz) + R2); j++)
      for (let i = c(Math.min(ax, ax + dx) - R2); i <= c(Math.max(ax, ax + dx) + R2); i++) {
        const x = i * 10 - 23995,
          z = j * 10 - 23995,
          t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)),
          d = Math.hypot(x - ax - dx * t, z - az - dz * t) - r;
        if (d > m + 5) continue;
        const q = j * n + i;
        busy[q] = kind === 4 ? 2 : busy[q] || 1;
        if (d < 6) {
          const h = kind === 5 ? S[k + 6] - hy(i, j) + 6 : kind === 3 ? 7 : 0;
          if (h > top[q]) top[q] = Math.min(250, h);
        }
      }
  }
  for (let k = 0; k < L.length; k += 6) {
    const x0 = L[k],
      z0 = L[k + 1],
      cs = Math.cos(L[k + 2]),
      sn = Math.sin(L[k + 2]),
      w = L[k + 3] / 2,
      d = L[k + 4] / 2,
      r = Math.hypot(w, d) + m + 5;
    for (let j = c(z0 - r); j <= c(z0 + r); j++)
      for (let i = c(x0 - r); i <= c(x0 + r); i++) {
        const x = i * 10 - 23995 - x0,
          z = j * 10 - 23995 - z0,
          u = Math.abs(x * cs - z * sn) - w,
          v = Math.abs(x * sn + z * cs) - d;
        if (Math.max(u, v) > m + 5) continue;
        const q = j * n + i;
        busy[q] ||= 1;
        if (Math.max(u, v) < 5) top[q] = Math.max(top[q], Math.min(250, L[k + 5] + 1));
      }
  }
  if (D.water) {
    const nw = Math.round(Math.sqrt(D.water.length));
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++)
        if (
          D.water[Math.min(nw - 1, j) * nw + Math.min(nw - 1, i)] ||
          D.water[Math.min(nw - 1, j + 1) * nw + Math.min(nw - 1, i + 1)] ||
          D.water[Math.min(nw - 1, j) * nw + Math.min(nw - 1, i + 1)] ||
          D.water[Math.min(nw - 1, j + 1) * nw + Math.min(nw - 1, i)]
        )
          busy[j * n + i] = 2;
  }
  for (const p of PARKS) {
    const P = p.poly || lotCorners(p.cx, p.cz, p.yaw || 0, p.w, p.d),
      b = bbox(P);
    for (let j = c(b.z0); j <= c(b.z1); j++) for (let i = c(b.x0); i <= c(b.x1); i++) busy[j * n + i] ||= 1;
  }
  return { busy, top };
}
