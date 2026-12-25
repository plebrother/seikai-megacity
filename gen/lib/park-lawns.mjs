// Large empty lawns and forecourts between the houses (campus, civic centre, resort, hillside estates) become laid out greens: the ground of the block turns into kind 7 and
// the free part of it gets an item in extras `pocket` (o: 1 lawn, 2 paved forecourt; no fences), which src/layers/parks-pocket.js furnishes like a neighbourhood park.
// Repeatable: g.kl keeps the old kind of the ground, g.sx the shift of its key in metres (the colour of kind 7 in src/layers/blocks.js follows from the key; greens want the grass one).
import { ZONES as Z } from '../../core/constants.js';
import { bbox, inPoly, lotCorners, signedArea } from '../../core/geo.js';
import { parallel } from './parallel.mjs';
import { sd } from './park-lawns-kernel.mjs';
import { openGround, groundAt } from '../../core/ground.js';
const NOT = new Set(
    [Z.PARK, Z.FARM, Z.AIRPORT, Z.PORT, Z.RAILYARD, Z.WATER, Z.FOREST, Z.MOUNTAIN, Z.VILLAGE].filter(
      (v) => v !== undefined,
    ),
  ),
  D = 64,
  r2 = (v) => Math.round(v * 100) / 100;
/** Undoes an earlier run: old kinds, old keys, only the parks of stage 60. */
export function restore(L, pocket) {
  for (const g of L)
    if (g.kl !== undefined) {
      g.k = g.kl;
      delete g.kl;
      if (g.sx) {
        g.x -= g.sx;
        for (let i = 0; i < g.p.length; i += 3) g.p[i] += g.sx * 100;
        delete g.sx;
      }
    }
  return pocket.filter((q) => !q.o);
}
/** Bl: arrays of blocks.skt, F: buildings [x, y, z, yaw, w, d, ...] by nine, works: [[x, z, yaw, w, d]] and shapes: [polygon] on the ground that stay free, points: squares that others furnish, parks: outlines of the large parks. */
export async function lawns({
  L,
  pocket,
  Bl,
  F,
  works = [],
  shapes = [],
  points = [],
  parks = [],
  inRegion = () => true,
}) {
  const G = new Map(L.map((g, i) => [`${g.x},${g.z}`, i])),
    B = new Map(),
    S = new Map(),
    put = (m, x0, z0, x1, z1, v) => {
      for (let i = Math.floor(x0 / D); i <= Math.floor(x1 / D); i++)
        for (let j = Math.floor(z0 / D); j <= Math.floor(z1 / D); j++) {
          const k = i * 65537 + j;
          (m.get(k) || m.set(k, []).get(k)).push(v);
        }
    };
  for (let i = 0; i < F.length; i += 9) {
    const r = Math.hypot(F[i + 4], F[i + 5]) / 2;
    put(B, F[i] - r, F[i + 2] - r, F[i] + r, F[i + 2] + r, [F[i], F[i + 2], F[i + 3], F[i + 4], F[i + 5]]);
  }
  // centres of 8 m cells that lie in a building: throws out nearly every point of the dense quarters at once
  const N = 6000,
    C = 8,
    M = new Uint8Array(N * N),
    at = (v) => Math.floor((v + 24000) / C);
  for (let i = 0; i < F.length; i += 9) {
    const c = Math.cos(F[i + 3]),
      s = Math.sin(F[i + 3]),
      w = F[i + 4] / 2,
      d = F[i + 5] / 2,
      ex = Math.abs(c) * w + Math.abs(s) * d,
      ez = Math.abs(s) * w + Math.abs(c) * d;
    for (let u = Math.max(0, at(F[i] - ex)); u <= Math.min(N - 1, at(F[i] + ex)); u++)
      for (let v = Math.max(0, at(F[i + 2] - ez)); v <= Math.min(N - 1, at(F[i + 2] + ez)); v++) {
        const dx = (u + 0.5) * C - 24000 - F[i],
          dz = (v + 0.5) * C - 24000 - F[i + 2];
        if (Math.abs(dx * c - dz * s) <= w && Math.abs(dx * s + dz * c) <= d) M[u * N + v] = 1;
      }
  }
  const taken = (x, z, lo) => {
    const u = at(x),
      v = at(z);
    for (let i = u - 1; i <= u + 1; i++)
      for (let j = v - 1; j <= v + 1; j++)
        if (
          i >= 0 &&
          j >= 0 &&
          i < N &&
          j < N &&
          M[i * N + j] &&
          Math.hypot((i + 0.5) * C - 24000 - x, (j + 0.5) * C - 24000 - z) < lo
        )
          return true;
    return false;
  };
  for (const q of [...works.map((w) => lotCorners(w[0], w[1], w[2], w[3] + 3, w[4] + 3)), ...shapes]) {
    const b = bbox(q);
    put(S, b.x0, b.z0, b.x1, b.z1, q);
  }
  const got = (m, b, e) => {
    const o = new Set();
    for (let i = Math.floor((b.x0 - e) / D); i <= Math.floor((b.x1 + e) / D); i++)
      for (let j = Math.floor((b.z0 - e) / D); j <= Math.floor((b.z1 + e) / D); j++)
        for (const v of m.get(i * 65537 + j) || []) o.add(v);
    return [...o];
  };
  const PB = parks.map((p) => [p, bbox(p)]),
    out = [],
    jobs = [],
    back = [],
    n = { looked: 0, made: 0, ha: 0, kinds: {} };
  for (let k = 0; k < Bl.bi.length / 5; k++) {
    if (!(Bl.go[k + 1] > Bl.go[k])) continue;
    const gi = G.get(`${Bl.gp[Bl.go[k]]},${Bl.gp[Bl.go[k] + 1]}`),
      g = L[gi];
    if (!g || ![0, 1, 3, 4, 5].includes(g.k) || NOT.has(g.zn) || !inRegion(g.x, g.z)) continue;
    const paved = g.k < 2;
    const ring = (r) => {
        const o = [];
        for (let i = Bl.ro[r]; i < Bl.ro[r + 1]; i++) o.push([Bl.P[i * 3], Bl.P[i * 3 + 1], Bl.P[i * 3 + 2], Bl.L[i]]);
        return o;
      },
      r0 = Bl.bi[k * 5 + 3],
      R = ring(r0),
      b = bbox(R);
    if (
      Math.min(b.x1 - b.x0, b.z1 - b.z0) < 34 ||
      Math.max(b.x1 - b.x0, b.z1 - b.z0) > 1200 ||
      Math.abs(signedArea(R)) < 1900
    )
      continue;
    const holes = [];
    for (let r = r0 + 1; r < Bl.bi[k * 5 + 4]; r++) holes.push(ring(r));
    // quick look on a coarse grid: is there a free place of 17 m around a point (24 m on paving)?
    const want = paved ? 24 : 17,
      all = [R, ...holes];
    let built = 0,
      best = 0,
      some = false;
    for (let x = b.x0 + 6; x < b.x1 && !some; x += 10)
      for (let z = b.z0 + 6; z < b.z1 && !some; z += 10) some = !taken(x, z, want - 4) && inPoly(R, x, z);
    if (!some) continue;
    const lots = got(B, b, 0),
      Q = lots.map((l) => lotCorners(l[0], l[1], l[2], l[3], l[4]));
    lots.forEach((l, i) => {
      if (Q[i].filter((p) => inPoly(R, p[0], p[1])).length > 1) built += l[3] * l[4];
    });
    const A = Math.abs(signedArea(R)) - holes.reduce((s, h) => s + Math.abs(signedArea(h)), 0);
    if (built > A * (paved ? 0.34 : 0.7)) continue;
    const ld = (x, z) => {
      let d = 1e9;
      for (const l of lots) {
        const dx = x - l[0],
          dz = z - l[1],
          c = Math.cos(l[2]),
          s = Math.sin(l[2]);
        d = Math.min(
          d,
          Math.hypot(
            Math.max(0, Math.abs(dx * c - dz * s) - l[3] / 2),
            Math.max(0, Math.abs(dx * s + dz * c) - l[4] / 2),
          ),
        );
        if (d < want - 5) return d;
      }
      return d;
    };
    for (let x = b.x0 + 6; x < b.x1 && best < want; x += 10)
      for (let z = b.z0 + 6; z < b.z1 && best < want; z += 10) {
        const lo = Math.max(best, want - 4);
        if (taken(x, z, lo)) continue;
        let e = ld(x, z);
        if (e < lo) continue;
        for (const q of all) {
          e = Math.min(e, sd(q, x, z, lo));
          if (e < lo) break;
        }
        if (e < lo || !inPoly(R, x, z)) continue;
        best = e;
      }
    if (best < want - 4) continue;
    n.looked++;
    if (
      PB.some(
        ([p, q]) =>
          q.x0 < b.x1 + 26 &&
          q.x1 > b.x0 - 26 &&
          q.z0 < b.z1 + 26 &&
          q.z1 > b.z0 - 26 &&
          (R.some((v) => inPoly(p, v[0], v[1]) || sd(p, v[0], v[1]) < 24) || p.some((v) => inPoly(R, v[0], v[1]))),
      ) ||
      points.some((p) => p[0] > b.x0 && p[0] < b.x1 && p[1] > b.z0 && p[1] < b.z1 && inPoly(R, p[0], p[1]))
    )
      continue; // land in front of a large park belongs to its entrances, squares belong to the streetscape
    jobs.push({ R, holes, lots, shapes: got(S, b, 0), need: paved ? 17 : 12.5 });
    back.push([g, gi, R, paved]);
  }
  const res = await parallel(new URL('./park-lawns-kernel.mjs', import.meta.url), jobs);
  for (let k = 0; k < jobs.length; k++) {
    const mine = res[k],
      [g, gi, R, paved] = back[k];
    if (!mine.length) continue; // the ground: key shifted by up to two metres, so that it is drawn as grass
    let sx = 0;
    for (const t of [0, 1, -1, 2, -2])
      if (Math.abs(((g.x + t) * 7 + g.z * 13) | 0) % 3 === 1 && !G.has(`${g.x + t},${g.z}`)) {
        sx = t;
        break;
      }
    g.kl = g.k;
    g.k = 7;
    if (sx) {
      g.sx = sx;
      g.x += sx;
      for (let i = 0; i < g.p.length; i += 3) g.p[i] -= sx * 100;
      G.set(`${g.x},${g.z}`, gi);
    }
    const O = openGround(g);
    for (const { q, e } of mine) {
      const a = Math.abs(signedArea(q));
      out.push({
        x: g.x,
        z: g.z,
        zn: g.zn,
        o: paved ? 2 : 1,
        n: out.length,
        area: Math.round(a),
        ring: q.map((p, i) => {
          const y = groundAt(O, p[0], p[1]);
          return [r2(p[0]), r2(p[1]), Number.isFinite(y) ? r2(y) : r2(R[0][2]), e[i]];
        }),
      });
      n.made++;
      n.ha += a / 1e4;
      const s = `${g.kl}/${g.zn}`;
      n.kinds[s] = (n.kinds[s] || 0) + 1;
    }
  }
  return { list: [...pocket, ...out], n };
}
