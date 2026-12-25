// Farmland, one tile of 500 m at a time (worker): where fields are really free (mask of 2.5 m squares per 250 m cell) and what stands on the parcels.
// Every parcel is planned from its own hash and the ground below it alone, so neighbouring tiles agree about parcels on their border.
import { HeightField } from '../../core/heightfield.js';
import { hash01, hashN } from '../../core/rng.js';
import { ZONES as Z } from '../../core/constants.js';
import { Paint, FLOOR, isField, farmOf } from '../../src/layers/terrain.paint.js';
import * as F from '../../src/layers/countryside-fields.js';
import { relief } from './country-power.mjs';
import { FIELD_GAP, WIDE_GAP } from './country-rules.mjs';
const PAD = 130,
  S = F.STEP,
  N = (500 + 2 * PAD) / S,
  r2 = (v) => Math.round(v * 100) / 100,
  OFFT = 24000;
let D, T;
export function init(s) {
  D = s;
  T = new HeightField(s.H, 4801, 10);
}

/** Do two turned rectangles [x, z, yaw, w, d] keep a gap of g between them? */
const apart = (a, b, g) => {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    R = (q, c, s) => {
      const m = Math.cos(q[2]),
        n = Math.sin(q[2]);
      return (Math.abs(m * c - n * s) * q[3] + Math.abs(n * c + m * s) * q[4]) / 2;
    };
  for (const y of [a[2], a[2] + Math.PI / 2, b[2], b[2] + Math.PI / 2]) {
    const c = Math.cos(y),
      s = -Math.sin(y);
    if (Math.abs(dx * c + dz * s) >= R(a, c, s) + R(b, c, s) + g) return true;
  }
  return false;
};
/** One tea factory in a block at most: on the parcel that holds this point. */
const hasPoint = (p, u, v) => u >= p.u0 && u < p.u1 && v >= p.v0 && v < p.v1;
export function maskOf(tx, tz) {
  const ox = tx * 500 - OFFT,
    oz = tz * 500 - OFFT,
    x0 = ox - PAD,
    z0 = oz - PAD,
    near = new Uint8Array(N * N),
    n = (N * S) / 10 + 1,
    K = new Uint8Array(n * n),
    zn = D.zones,
    H = D.H;
  let tcx = 0,
    tcz = 0;
  const zone = (x, z) => {
    const i = tcx * 25 + Math.max(0, Math.min(24, Math.floor((x - (tcx * 500 - OFFT)) / 20))),
      j = tcz * 25 + Math.max(0, Math.min(24, Math.floor((z - (tcz * 500 - OFFT)) / 20)));
    return zn[j * 2400 + i];
  };
  const paint = new Paint(zone).bounds(x0, z0, x0 + N * S, z0 + N * S),
    h = (x, z) =>
      H[
        Math.max(0, Math.min(4800, Math.round((z + OFFT) / 10))) * 4801 +
          Math.max(0, Math.min(4800, Math.round((x + OFFT) / 10)))
      ];
  let any = false;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = x0 + i * 10,
        z = z0 + j * 10;
      if (Math.abs(x) > 24000 || Math.abs(z) > 24000) continue;
      tcx = Math.max(0, Math.min(95, Math.floor((Math.min(Math.max(x, x0 + PAD), x0 + PAD + 499) + OFFT) / 500)));
      tcz = Math.max(0, Math.min(95, Math.floor((Math.min(Math.max(z, z0 + PAD), z0 + PAD + 499) + OFFT) / 500)));
      if (x < ox || x > ox + 500) tcx = Math.max(0, Math.min(95, Math.floor((x + OFFT) / 500)));
      if (z < oz || z > oz + 500) tcz = Math.max(0, Math.min(95, Math.floor((z + OFFT) / 500)));
      let f = false;
      for (let b = -1; b <= 1 && !f; b++)
        for (let a = -1; a <= 1; a++)
          if (zone(x + a * 20, z + b * 20) === Z.FARM) {
            f = true;
            break;
          }
      if (!f) continue;
      const y = h(x, z),
        gx = (h(x + 10, z) - h(x - 10, z)) / 20,
        gz = (h(x, z + 10) - h(x, z - 10)) / 20,
        cv = (h(x + 10, z) + h(x - 10, z) + h(x, z + 10) + h(x, z - 10)) / 4 - y;
      if (!isField(paint.at(x, z, y, gx, gz, FLOOR, cv).key)) continue;
      const st = F.terraceStep(Math.hypot(gx, gz));
      K[j * n + i] = st > 3 ? 3 : st ? 2 : 1;
      any = true;
    }
  if (!any) return null;
  // squares of 10 m whose four corners agree; scraps of terraces and fields that are too small to farm are dropped
  const Q = new Uint8Array(n * n);
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < n - 1; i++) {
      const q = K[j * n + i];
      if (q && q === K[j * n + i + 1] && q === K[(j + 1) * n + i] && q === K[(j + 1) * n + i + 1]) Q[j * n + i] = q;
    }
  const seen = new Uint8Array(n * n);
  for (let s = 0; s < n * n; s++) {
    if (!Q[s] || seen[s]) continue;
    const c = [s];
    let edge = false;
    seen[s] = 1;
    for (let k = 0; k < c.length; k++) {
      const i = c[k] % n,
        j = (c[k] / n) | 0;
      if (!i || !j || i >= n - 2 || j >= n - 2) edge = true;
      for (const [a, b] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const x = i + a,
          z = j + b,
          q = z * n + x;
        if (x < 0 || z < 0 || x >= n || z >= n || seen[q] || Q[q] !== Q[s]) continue;
        seen[q] = 1;
        c.push(q);
      }
    }
    if (!edge && c.length < (Q[s] > 1 ? 18 : 7)) for (const q of c) Q[q] = 0;
  }
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const q = Q[(j >> 2) * n + (i >> 2)];
      if (q) near[j * N + i] = Math.min(q, 2);
    }
  const wide = Uint8Array.from(near, (v) => (v === 1 ? 1 : 0)),
    ci = (v, o) => Math.floor((v - o) / S),
    cl = (v) => Math.max(0, Math.min(N - 1, v)),
    k = tz * 96 + tx;
  for (let q = D.segOff[k]; q < D.segOff[k + 1]; q++) {
    const o = D.segIx[q] * 7,
      A = D.seg,
      ax = A[o],
      az = A[o + 1],
      dx = A[o + 2] - ax,
      dz = A[o + 3] - az,
      r = A[o + 4],
      l2 = dx * dx + dz * dz || 1,
      R = r + WIDE_GAP + 2;
    for (let j = cl(ci(Math.min(az, az + dz) - R, z0)); j <= cl(ci(Math.max(az, az + dz) + R, z0)); j++)
      for (let i = cl(ci(Math.min(ax, ax + dx) - R, x0)); i <= cl(ci(Math.max(ax, ax + dx) + R, x0)); i++) {
        const x = x0 + (i + 0.5) * S,
          z = z0 + (j + 0.5) * S,
          t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)),
          d = Math.hypot(x - ax - dx * t, z - az - dz * t) - r;
        if (d < WIDE_GAP) {
          wide[j * N + i] = 0;
          if (d < FIELD_GAP) near[j * N + i] = 0;
        }
      }
  }
  const rect = (x, z, yaw, w, d, g1, g2) => {
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      R = Math.hypot(w, d) / 2 + g2;
    if (x + R < x0 || z + R < z0 || x - R > x0 + N * S || z - R > z0 + N * S) return;
    for (let j = cl(ci(z - R, z0)); j <= cl(ci(z + R, z0)); j++)
      for (let i = cl(ci(x - R, x0)); i <= cl(ci(x + R, x0)); i++) {
        const px = x0 + (i + 0.5) * S - x,
          pz = z0 + (j + 0.5) * S - z,
          u = Math.abs(px * c - pz * s) - w / 2,
          v = Math.abs(px * s + pz * c) - d / 2,
          e = u > 0 && v > 0 ? Math.hypot(u, v) : Math.max(u, v);
        if (e < g2) {
          wide[j * N + i] = 0;
          if (e < g1) near[j * N + i] = 0;
        }
      }
  };
  for (let q = D.lotOff[k]; q < D.lotOff[k + 1]; q++) {
    const o = D.lotIx[q] * 6,
      L = D.lots;
    rect(L[o], L[o + 1], L[o + 2], L[o + 3], L[o + 4], FIELD_GAP, WIDE_GAP);
  }
  for (let o = 0; o < D.taken.length; o += 5)
    rect(D.taken[o], D.taken[o + 1], D.taken[o + 2], D.taken[o + 3], D.taken[o + 4], 2, 5);
  if (D.bi)
    for (let q = D.grOff[k]; q < D.grOff[k + 1]; q++) {
      const b = D.grIx[q] * 5,
        a = D.ro[D.bi[b + 3]],
        e = D.ro[D.bi[b + 4]];
      for (let j = 0; j < N; j++) {
        const z = z0 + (j + 0.5) * S,
          X = [];
        for (let r = D.bi[b + 3]; r < D.bi[b + 4]; r++)
          for (let i = D.ro[r], m = D.ro[r + 1], p = m - 1; i < m; p = i++) {
            const za = D.P[p * 3 + 1],
              zb = D.P[i * 3 + 1];
            if (za > z !== zb > z) X.push(D.P[p * 3] + ((z - za) * (D.P[i * 3] - D.P[p * 3])) / (zb - za));
          }
        if (!X.length) continue;
        X.sort((u, v) => u - v);
        for (let c = 0; c + 1 < X.length; c += 2) {
          const i0 = ci(X[c] - 3, x0),
            i1 = ci(X[c + 1] + 3, x0);
          if (i1 < 0 || i0 >= N) continue;
          for (let i = cl(i0); i <= cl(i1); i++)
            for (const w of [-1, 0, 1])
              if (j + w >= 0 && j + w < N) {
                near[(j + w) * N + i] = 0;
                wide[(j + w) * N + i] = 0;
              }
        }
      }
    }
  // the few trees that vegetation.js lets grow in the middle of the fields
  for (let j = Math.floor(z0 / 13); j <= (z0 + N * S) / 13; j++)
    for (let i = Math.floor(x0 / 13); i <= (x0 + N * S) / 13; i++)
      if (hash01(i, j, 5) < 0.0062) {
        const q = hashN(i, j, 23),
          x = (i + 0.5 + ((q & 1023) / 1024 - 0.5) * 0.8) * 13,
          z = (j + 0.5 + (((q >>> 10) & 1023) / 1024 - 0.5) * 0.8) * 13;
        rect(x, z, 0, 1, 1, 0.5, 6);
      }
  return { near, wide, x0, z0, ox, oz, rect };
}

export function job({ tx, tz }) {
  const M = maskOf(tx, tz);
  if (!M) return null;
  const { near, wide, x0, z0, ox, oz } = M,
    things = [],
    works = [],
    G = new Map(); // G: places of the solid things in squares of 24 m
  const cells24 = (q, f) => {
      const r = Math.hypot(q[3], q[4]) / 2 + 0.2;
      for (let j = Math.floor((q[1] - r) / 24); j <= Math.floor((q[1] + r) / 24); j++)
        for (let i = Math.floor((q[0] - r) / 24); i <= Math.floor((q[0] + r) / 24); i++)
          if (f(i * 4099 + j)) return true;
      return false;
    },
    taken = (q, g) => cells24(q, (k) => (G.get(k) || []).some((e) => !apart(e, q, g))),
    keep = (q) => {
      cells24(q, (k) => {
        (G.get(k) || G.set(k, []).get(k)).push(q);
      });
    };
  const idx = (x, z) => {
      const i = Math.floor((x - x0) / S),
        j = Math.floor((z - z0) / S);
      return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i;
    },
    own = (x, z) => x >= ox && z >= oz && x < ox + 500 && z < oz + 500;
  for (const f of F.farmsIn(farmOf, ox - 90, oz - 90, ox + 590, oz + 590))
    F.blocksIn(f, ox - 62, oz - 62, ox + 562, oz + 562, (bu, bv) => {
      for (const p of F.parcelsOf(f, bu, bv)) {
        const X = F.toX(f, (p.u0 + p.u1) / 2, (p.v0 + p.v1) / 2),
          W = F.toZ(f, (p.u0 + p.u1) / 2, (p.v0 + p.v1) / 2);
        if (X < ox - 62 || W < oz - 62 || X > ox + 562 || W > oz + 562 || farmOf(X, W) !== f.i) continue;
        parcel(f, p);
      }
    });
  function parcel(f, p) {
    // long side = a, across = b
    const t = p.t,
      A0 = t ? p.v0 : p.u0,
      A1 = t ? p.v1 : p.u1,
      B0 = t ? p.u0 : p.v0,
      B1 = t ? p.u1 : p.v1,
      at = (a, b) => (t ? [F.toX(f, b, a), F.toZ(f, b, a)] : [F.toX(f, a, b), F.toZ(f, a, b)]),
      yaw0 = F.yawOf(f, t),
      h = (k) => hash01(p.id, k, 3),
      st = F.stateOf(p, f),
      cb = p.block.copse;
    const free = (m, a, b) => {
      const [x, z] = at(a, b),
        q = idx(x, z);
      if (q < 0 || !m[q] || farmOf(x, z) !== f.i) return false;
      /* the land beyond the border belongs to the next farm */ if (cb) {
        const u = F.toU(f, x, z) - p.bu * F.BU,
          v = F.toV(f, x, z) - p.bv * F.BV;
        if (u < 40 && v < 34) return false;
      }
      return true;
    };
    /** Largest free rectangle of the parcel in one of the masks. */
    const fit = (m) => {
      const na = Math.floor((A1 - A0) / S),
        nb = Math.floor((B1 - B0) / S),
        H = new Int16Array(na);
      let best = null,
        bs = 0;
      for (let j = 0; j < nb; j++) {
        for (let i = 0; i < na; i++) H[i] = free(m, A0 + (i + 0.5) * S, B0 + (j + 0.5) * S) ? H[i] + 1 : 0;
        const st = [];
        for (let i = 0; i <= na; i++) {
          const c = i < na ? H[i] : 0;
          while (st.length && H[st[st.length - 1]] >= c) {
            const q = H[st.pop()],
              l = st.length ? st[st.length - 1] + 1 : 0,
              s = q * (i - l);
            if (s > bs) {
              bs = s;
              best = [A0 + l * S, A0 + i * S, B0 + (j - q + 1) * S, B0 + (j + 1) * S];
            }
          }
          st.push(i);
        }
      }
      return best;
    };
    /** Puts a thing down when its place is free and level enough. turn: extra angle, on: height above the highest ground below it. */
    const put = (
      id,
      a,
      b,
      {
        turn = 0,
        lim = 0.5,
        m = wide,
        scale = 1,
        sink = 0,
        gap = 0.7,
        flat = true,
        seed = Math.floor(h(91) * 250),
        solid = true,
        low = false,
      } = {},
    ) => {
      const k = F.TI[id],
        [, w, d] = F.THINGS[k],
        [x, z] = at(a, b),
        yaw = yaw0 + turn,
        c = Math.cos(yaw),
        s = Math.sin(yaw),
        W = w * scale,
        L = d * scale,
        nu = Math.max(1, Math.ceil(W / 2.4)),
        nv = Math.max(1, Math.ceil(L / 2.4));
      for (let i = 0; i <= nu; i++)
        for (let j = 0; j <= nv; j++) {
          const u = -W / 2 + (W * i) / nu,
            v = -L / 2 + (L * j) / nv,
            q = idx(x + u * c + v * s, z - u * s + v * c);
          if (q < 0 || !m[q]) return false;
        }
      const [lo, hi] = relief(T, x, z, yaw, W, L, 1.6),
        y = T.at(x, z) - sink;
      if (hi - lo > lim || (!flat && hi - y > 0.58)) return false;
      const me = [x, z, yaw, W, L];
      if (taken(me, solid ? 0.12 : -0.15)) return false;
      keep(me);
      if (solid) {
        M.rect(x, z, yaw, W, L, gap, gap + 0.3);
      }
      if (own(x, z))
        things.push([k, x, z, low ? lo + (id === 'cty_bale' ? 0.03 : -0.02) : flat ? hi : y, yaw, scale, seed]);
      return true;
    };
    const mark = (kind, color, R) => {
        if (p.block.r > 0.15) return;
        const [cx, cz] = at((R[0] + R[1]) / 2, (R[2] + R[3]) / 2);
        if (own(cx, cz))
          works.push({
            k: 'mark',
            kind,
            color,
            poly: [
              [R[0], R[2]],
              [R[1], R[2]],
              [R[1], R[3]],
              [R[0], R[3]],
            ].map(([a, b]) => at(a, b).map((v) => Math.round(v * 10) / 10)),
          });
      },
      small = { m: near, flat: false, sink: 0.03, gap: 0.5, lim: 0.6 },
      wheels = { low: true, lim: 0.2 },
      mb = (B0 + B1) / 2;
    if (st === 'house') {
      const R = fit(wide);
      if (R && R[1] - R[0] > 14 && R[3] - R[2] > 26) {
        const la = R[1] - R[0],
          glass = h(1) < (f.kind === 'field' ? 0.36 : 0.15),
          w = glass ? 9.6 : 6.9,
          d = glass ? 30.4 : 24.4,
          boil = glass && la > 24,
          b = (R[2] + R[3]) / 2;
        if (R[3] - R[2] >= d) {
          mark('greenhouse', glass ? 0xcfe3ea : 0xdfe8e6, R);
          const n = Math.floor((la - (boil ? 5 : 0)) / w);
          for (let i = 0; i < n; i++)
            if (!(h(10 + i) < 0.07))
              put(glass ? 'cty_glass' : 'cty_tunnel', R[0] + (i + 0.5) * w, b, { lim: 0.75, gap: 0.45 });
          if (boil) put('cty_boiler', R[1] - 2.4, b - 6, { lim: 0.5 });
          if (h(3) < 0.5) put('truck_kei', R[0] + 1.2, R[2] - 1.4, { turn: Math.PI / 2, ...small, ...wheels });
          return;
        }
      }
    }
    if (st === 'solar') {
      const R = fit(wide);
      if (R && R[1] - R[0] > 28 && R[3] - R[2] > 11) {
        mark('solar', 0x6f8cb4, R);
        const south = Math.sin(yaw0),
          up = Math.cos(yaw0) < 0 ? Math.PI : 0;
        for (let b = R[2] + 3.4; b < R[3] - 2.2; b += 6.4)
          for (let a = R[0] + 6.6; a < R[1] - 6.2; a += 13)
            if (Math.abs(south) < 0.8) put('cty_solar', a, b, { turn: up, lim: 1, gap: 0.6 });
            else break;
        if (Math.abs(south) >= 0.8)
          for (let a = R[0] + 3; a < R[1] - 2.2; a += 6.4)
            for (let b = R[2] + 6.6; b < R[3] - 6.2; b += 13)
              put('cty_solar', a, b, { turn: Math.PI / 2 + (Math.sin(yaw0) > 0 ? Math.PI : 0), lim: 1, gap: 0.6 });
        if (h(3) < 0.6) put('cty_inverter', R[1] - 1.7, R[2] + 0.2, small);
        return;
      }
    }
    if (
      f.kind === 'tea' &&
      p.block.r > 0.925 &&
      p.block.r < 0.97 &&
      hasPoint(
        p,
        (p.bu + 0.25 + 0.7 * hash01(p.bu, p.bv, 12)) * F.BU,
        (p.bv + 0.1 + 0.8 * hash01(p.bu, p.bv, 13)) * F.BV,
      )
    ) {
      const R = fit(wide);
      if (
        R &&
        R[1] - R[0] > 34 &&
        R[3] - R[2] > 17 &&
        put('cty_teafac', (R[0] + R[1]) / 2, (R[2] + R[3]) / 2, {
          turn: Math.sin(yaw0) > 0.7 ? 0 : 0,
          lim: 0.9,
          gap: 3,
        })
      ) {
        put('truck_kei', R[0] + 2, mb, { ...small, ...wheels });
        return;
      }
    }
    if (p.name === 'fallow' && h(4) < 0.13) {
      const R = fit(wide);
      if (R && R[1] - R[0] > 36 && R[3] - R[2] > 20) {
        const e = 1.5,
          q = [R[0] + e, Math.min(R[1], R[0] + 78) - e, R[2] + e, R[3] - e],
          [cx, cz] = at((q[0] + q[1]) / 2, (q[2] + q[3]) / 2),
          [lo, hi] = relief(T, cx, cz, yaw0, q[1] - q[0], q[3] - q[2], 4);
        if (hi - lo < 1.3) {
          M.rect(cx, cz, yaw0, q[1] - q[0], q[3] - q[2], 1, 2);
          if (own(cx, cz))
            works.push({
              k: 'pond',
              x: r2(cx),
              z: r2(cz),
              yaw: +yaw0.toFixed(4),
              w: r2(q[1] - q[0]),
              d: r2(q[3] - q[2]),
              lo: r2(lo),
              hi: r2(hi),
              s: p.id % 251,
            });
          put('cty_waterhut', q[1] + 2.6, mb, { lim: 0.5 });
          return;
        }
      }
    }
    if (st === 'vine' || st === 'net') {
      const v = st === 'vine',
        [w, d] = v ? [6, 3.4] : [12, 11],
        ga = v ? 6 : 12,
        gb = v ? 5 : 11;
      if (h(6) < 0.3) put('cty_crates', A0 + 2, B0 + 0.8, small);
      for (let b = B0 + gb / 2 + 0.6; b < B1 - gb / 2; b += gb)
        for (let a = A0 + ga / 2 + 1; a < A1 - ga / 2; a += ga)
          put(v ? 'cty_vine' : 'cty_net', a, b, {
            m: near,
            lim: 1.6,
            solid: false,
            flat: false,
            seed: Math.floor(h(5) * 250),
          });
      return;
    }
    const n = p.name,
      inA = (k) => A0 + 5 + h(k) * (A1 - A0 - 10),
      inB = (k) => B0 + 4 + h(k) * (B1 - B0 - 8);
    if (n === 'flooded') {
      const R = fit(near);
      if (R && R[1] - R[0] > 9 && R[3] - R[2] > 7) {
        const e = 0.5,
          q = t ? [R[2], R[3], R[0], R[1]] : R;
        works.push({
          k: 'water',
          f: f.i,
          u0: r2(q[0] + e),
          u1: r2(q[1] - e),
          v0: r2(q[2] + e),
          v1: r2(q[3] - e),
          id: p.id % 1000,
          bb: 1,
        });
      }
      if (h(20) < 0.16)
        put('cty_planter', A0 + 4 + h(21) * 30, inB(22), { turn: Math.PI / 2, ...small, ...wheels, lim: 0.25 });
    }
    if (n === 'rice') {
      if (h(20) < 0.09)
        for (let i = 0; i < 1 + (h(23) < 0.4 ? 1 : 0); i++)
          put('cty_scarecrow', inA(24 + i), inB(26 + i), { turn: h(28) * 6, ...small, solid: false });
      else if (h(20) < 0.13) put('cty_tapes', (A0 + A1) / 2, mb, { ...small, solid: false, lim: 1.1 });
    }
    if (n === 'wheat' && st === 'stubble')
      for (let i = 0; i < 9; i++)
        put('cty_bale', inA(30 + i), inB(40 + i), { turn: h(50 + i) * 3, ...small, low: true, lim: 0.42 });
    if (n === 'soil' && h(20) < 0.16)
      put('cty_tractor', inA(21), inB(22), {
        turn: h(23) < 0.5 ? Math.PI / 2 : -Math.PI / 2,
        ...small,
        ...wheels,
        lim: 0.3,
      });
    if (n === 'fallow') {
      if (h(20) < 0.1) {
        put('cty_compost', A0 + 4, inB(21), small);
      } else if (h(20) < 0.2)
        for (let i = 0; i < 3; i++) put('cty_stook', A0 + 12 + i * 14, mb + (h(23) - 0.5) * 8, { ...small, lim: 0.8 });
      else if (h(20) < 0.25) put('cty_tractor', inA(21), inB(22), { turn: Math.PI / 2, ...small, ...wheels, lim: 0.3 });
    }
    if ((n === 'rape' || n === 'flowers') && h(20) < 0.45) put('cty_bees', A0 + 3.4, B0 + 1.4, small);
    if (n === 'greens' && h(20) < 0.22) put('cty_crates', A0 + 2.4 + h(21) * 20, B0 + 1.2, small);
    if (n === 'tea')
      for (let i = 0; i < 2; i++)
        put('cty_fan', A0 + (A1 - A0) * (0.25 + i * 0.5), mb, { ...small, turn: h(24) * 0.8, seed: i });
    if (n === 'orchard' && h(20) < 0.35) put('cty_crates', A0 + 2.4, B0 + 1, small);
    // things at the farm track
    if ((n === 'rice' || n === 'flooded') && h(60) < 0.3)
      put('cty_pump', A0 + 1.4, B0 + 1.2 + h(61) * 3, { ...small, seed: 0 });
    if (p.block.ditch && p.low && h(62) < 0.8) {
      const [x, z] = [F.toX(f, p.u0 + 3 + h(63) * 6, p.bv * F.BV + (F.DITCH[0] + F.DITCH[1]) / 2), 0],
        u = p.u0 + 3 + h(63) * 6,
        v = p.bv * F.BV + (F.DITCH[0] + F.DITCH[1]) / 2,
        X = F.toX(f, u, v),
        W = F.toZ(f, u, v),
        q = idx(X, W);
      if (q >= 0 && near[q] && own(X, W) && !taken([X, W, F.yawOf(f), 1.4, 0.9], 0.1))
        (keep([X, W, F.yawOf(f), 1.4, 0.9]), things.push([F.TI.cty_gate, X, W, T.at(X, W), F.yawOf(f), 1, 0]));
    }
    const c = h(64),
      ca = A1 - 6,
      cbb = B0 + 4.4;
    if (c < 0.05) put('cty_shed_a', ca, B0 + 2.6, { lim: 0.5, m: near });
    else if (c < 0.068) put('cty_shed_b', A1 - 8, B0 + 4.4, { lim: 0.6 });
    else if (c < 0.076) put('park_hokora', A1 - 2.4, cbb, { ...small, sink: 0.06 });
    else if (c < 0.088) put('cty_jizo', A1 - 2.2, B0 + 1.4, small);
    else if (c < 0.091) put('cty_met', A1 - 4, cbb, small);
    else if (c < 0.096 && f.kind !== 'paddy') put('cty_silo', A1 - 7, cbb + 1, { lim: 0.5 });
    else if (c < 0.1) put('cty_shelter', A1 - 5, B0 + 3, { lim: 0.5, m: near });
    if (h(65) < 0.05) {
      const u = p.bu * F.BU + 30 + h(66) * 120,
        v = p.bv * F.BV + 2.4,
        X = F.toX(f, u, v),
        W = F.toZ(f, u, v),
        q = idx(X, W);
      if (q >= 0 && near[q] && own(X, W)) {
        const y = F.yawOf(f) + Math.PI / 2,
          [lo, hi] = relief(T, X, W, y, 1.5, 3.4, 1);
        if (hi - lo < 0.2 && !taken([X, W, y, 1.5, 3.4], 0.2))
          (keep([X, W, y, 1.5, 3.4]), things.push([F.TI.truck_kei, X, W, lo - 0.02, y, 1, p.id % 5]));
      }
    }
  }
  // cells of 250 m
  const cells = [];
  for (let c = 0; c < 4; c++) {
    const cx = ox + (c & 1) * 250,
      cz = oz + (c >> 1) * 250,
      m = new Uint8Array(1e4),
      t = new Uint8Array(1e4);
    let nm = 0,
      nt = 0;
    for (let j = 0; j < 100; j++)
      for (let i = 0; i < 100; i++) {
        const v = near[(Math.round((cz - z0) / S) + j) * N + Math.round((cx - x0) / S) + i];
        if (v === 1) {
          m[j * 100 + i] = 1;
          nm++;
        } else if (v === 2) {
          t[j * 100 + i] = 1;
          nt++;
        }
      }
    const o = [];
    for (const q of things)
      if (q[1] >= cx && q[2] >= cz && q[1] < cx + 250 && q[2] < cz + 250)
        o.push(
          q[0],
          Math.round((q[1] - cx) * 100),
          Math.round((q[2] - cz) * 100),
          Math.round(q[3] * 100),
          Math.round(q[4] * 1000),
          Math.round(q[5] * 100),
          q[6],
        );
    if (!nm && !nt && !o.length) continue;
    const it = { x: cx + 125, z: cz + 125 };
    if (nm) it.m = F.packMask(m);
    if (nt) it.t = F.packMask(t);
    if (o.length) it.o = o;
    cells.push(it);
  }
  const W = [];
  for (const w of works) {
    if (w.k !== 'water') {
      W.push(w);
      continue;
    }
    const f = F.FARMS[w.f],
      P = [
        [w.u0, w.v0],
        [w.u1, w.v0],
        [w.u1, w.v1],
        [w.u0, w.v1],
      ].map(([u, v]) => [F.toX(f, u, v), F.toZ(f, u, v)]);
    const xa = Math.min(...P.map((q) => q[0])),
      xb = Math.max(...P.map((q) => q[0])),
      za = Math.min(...P.map((q) => q[1])),
      zb = Math.max(...P.map((q) => q[1]));
    for (let c = 0; c < 4; c++) {
      const cx = ox + (c & 1) * 250,
        cz = oz + (c >> 1) * 250;
      if (xb > cx && xa < cx + 250 && zb > cz && za < cz + 250)
        W.push({ x: cx + 125, z: cz + 125, k: 'water', f: w.f, r: [w.u0, w.u1, w.v0, w.v1], id: w.id });
    }
  }
  return { cells, works: W, counts: things.reduce((m, q) => ((m[q[0]] = (m[q[0]] || 0) + 1), m), {}) };
}
