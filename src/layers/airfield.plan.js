// What stands and lies on the airfield, worked out once per thread from core/airport.js and sorted into the 250 m cells of the tile engine: paint, lights, masts, signs, fences, parked aircraft, cars.
// Coordinates u, v of the island. Every item belongs to the cell of its middle, on every lod.
import * as A from '../../core/airport.js';
import { text } from '../../core/airport.font.js';
import { inPoly } from '../../core/geo.js';
import { hashN, Rng } from '../../core/rng.js';
const WHITE = 0xfafaf4,
  YELLOW = 0xf7c531,
  RED = 0xe0503c,
  { TOP, GRASS, RUNWAYS, TAXI, EXITS, CURVES, AREAS, STANDS, HOLDS, TYPES, PAD, wv, rect, lineDist } = A;
const cellOf = (x, z) => Math.floor((x + 24000) / 250) + 1000 * Math.floor((z + 24000) / 250);
/** Fuselage radius, floor height and distance of the front left door behind the nose. */
export const DOORS = {
  nb: { R: 1.98, y: 3.0, z: 7.4 },
  nl: { R: 1.98, y: 3.0, z: 7.4 },
  wb: { R: 2.86, y: 4.5, z: 10 },
  wl: { R: 3.08, y: 4.7, z: 10.6 },
  jb: { R: 3.25, y: 4.8, z: 11 },
};
let P = null;
export function airfield() {
  return (P ||= make());
}
/** Items of the cells of a tile view: { bands, polys, lights, things, stands, bays, trees }. */
export function itemsOf(t) {
  const S = airfield(),
    o = { bands: [], polys: [], lights: [], things: [], bays: [], trees: [] };
  for (let z = t.z0 + 125; z < t.z1; z += 250)
    for (let x = t.x0 + 125; x < t.x1; x += 250) {
      const c = S.get(cellOf(x, z));
      if (c) for (const k in o) if (c[k]) o[k].push(...c[k]);
    }
  return o;
}

function make() {
  const S = new Map(),
    put = (kind, u, v, o) => {
      const [x, z] = wv(u, v),
        k = cellOf(x, z);
      let c = S.get(k);
      if (!c) S.set(k, (c = {}));
      (c[kind] ||= []).push(o);
      return o;
    };
  // ---------------------------------------------------------------- paint: bands (lines) and polygons
  const band = (pts, w, hex, o = {}) => {
    // mitred normals over the whole line, then pieces of at most 60 m
    const n = pts.length;
    if (n < 2) return;
    const N = pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)],
        c = pts[Math.min(n - 1, i + 1)],
        d = (q, r) => {
          const l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1;
          return [(r[0] - q[0]) / l, (r[1] - q[1]) / l];
        },
        e = i ? d(a, p) : d(p, c),
        f = i < n - 1 ? d(p, c) : e,
        x = -e[1] - f[1],
        y = e[0] + f[0],
        k = 2 / Math.max(0.5, x * x + y * y);
      return [x * k, y * k];
    });
    let cur = [0],
      L = 0;
    const flush = () => {
      if (cur.length < 2) return;
      const m = cur.length >> 1,
        a = cur.length === 2 ? [(pp[cur[0]][0] + pp[cur[1]][0]) / 2, (pp[cur[0]][1] + pp[cur[1]][1]) / 2] : pp[cur[m]];
      put('bands', a[0], a[1], { p: cur.map((i) => pp[i]), n: cur.map((i) => nn[i]), w, hex, min: 0, max: 2, ...o });
    };
    const pp = [],
      nn = [];
    for (let i = 0; i < n; i++) {
      pp.push(pts[i]);
      nn.push(N[i]);
      if (i === n - 1) break;
      const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]),
        k = Math.ceil(l / 60),
        q = [-(pts[i + 1][1] - pts[i][1]) / l, (pts[i + 1][0] - pts[i][0]) / l];
      for (let j = 1; j < k; j++) {
        pp.push([pts[i][0] + ((pts[i + 1][0] - pts[i][0]) * j) / k, pts[i][1] + ((pts[i + 1][1] - pts[i][1]) * j) / k]);
        nn.push(q);
      }
    }
    for (let i = 1; i < pp.length; i++) {
      const l = Math.hypot(pp[i][0] - pp[i - 1][0], pp[i][1] - pp[i - 1][1]);
      if (L > 0 && L + l > 61) {
        flush();
        cur = [i - 1];
        L = 0;
      }
      cur.push(i);
      L += l;
    }
    flush();
  };
  const poly = (p, hex, o = {}) => {
    let u = 0,
      v = 0;
    for (const q of p) {
      u += q[0];
      v += q[1];
    }
    put('polys', u / p.length, v / p.length, { p, hex, min: 0, max: 2, ...o });
  };
  /** straight line with gaps: list of [s0, s1] along it that stay free */
  const line = (a, b, w, hex, gaps = [], o = {}) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]),
      at = (s) => [a[0] + ((b[0] - a[0]) * s) / l, a[1] + ((b[1] - a[1]) * s) / l];
    let s = 0;
    for (const [g0, g1] of [...gaps, [l, l]].sort((p, q) => p[0] - q[0])) {
      if (g0 - s > 0.3) band([at(s), at(Math.min(l, g0))], w, hex, o);
      s = Math.max(s, g1);
    }
  };
  const cross = (a, b, p) => {
    const o = [],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]),
      dx = (b[0] - a[0]) / l,
      dy = (b[1] - a[1]) / l;
    for (let i = 0; i + 1 < p.length; i++) {
      const ex = p[i + 1][0] - p[i][0],
        ey = p[i + 1][1] - p[i][1],
        L = Math.hypot(ex, ey) || 1,
        den = dx * ey - dy * ex;
      if (Math.abs(den) < L * 0.05) continue;
      const qx = p[i][0] - a[0],
        qy = p[i][1] - a[1],
        s = (qx * ey - qy * ex) / den,
        t = (qx * dy - qy * dx) / den;
      if (s > -0.5 && s < l + 0.5 && t >= 0 && t <= 1) o.push([s, L / Math.abs(den)]);
    }
    return o;
  }; // [distance, 1 / sin]
  const letters = (s, u, v, d, h, hex, o = {}) => {
    const q = text(s, 0.15),
      R = [-d[1], d[0]],
      x0 = (-q.w * h) / 2;
    for (const T of q.tris)
      put('polys', u, v, {
        p: T.map(([x, y]) => [u + R[0] * (x0 + x * h) + d[0] * y * h, v + R[1] * (x0 + x * h) + d[1] * y * h]),
        hex,
        min: 0,
        max: 1,
        ...o,
      });
  };
  const light = (u, v, y, r, hex, k = 0.75, o = {}) => put('lights', u, v, { u, v, y, r, hex, k, max: 2, ...o }),
    thing = (k, u, v, o = {}) => put('things', u, v, { k, u, v, ...o });
  // the yellow lines of the rapid exits begin beside the centre line of the runway and end at the taxiway
  const OUT = EXITS.map((e) => {
    const r = RUNWAYS.find((q) => q.id === e.rw),
      vt = e.pts[e.pts.length - 1][1];
    return e.pts.filter((p) => Math.abs(p[1] - r.v) > 1.3 && Math.abs(p[1] - vt) > 0.9);
  });
  for (const p of OUT) band(p, 0.3, YELLOW);
  const nearOut = (q) => {
    const c = [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2];
    return OUT.some((p) =>
      p.some((x, i) => {
        if (!i) return false;
        const n = 6;
        for (let j = 0; j <= n; j++) {
          const s = [p[i - 1][0] + ((x[0] - p[i - 1][0]) * j) / n, p[i - 1][1] + ((x[1] - p[i - 1][1]) * j) / n];
          if (
            Math.abs(s[0] - c[0]) < Math.abs(q[0][0] - q[2][0]) / 2 + 3 &&
            Math.abs(s[1] - c[1]) < Math.abs(q[0][1] - q[2][1]) / 2 + 1.4
          )
            return true;
        }
        return false;
      }),
    );
  };
  // ---------------------------------------------------------------- runways
  for (const r of RUNWAYS) {
    const L = r.u1 - r.u0,
      V = r.v,
      box = (e, s0, s1, v0, v1, o) => {
        const x = e > 0 ? (s) => r.u0 + s : (s) => r.u1 - s,
          q = rect(Math.min(x(s0), x(s1)), V + v0, Math.max(x(s0), x(s1)), V + v1);
        if (!nearOut(q)) poly(q, WHITE, o);
      };
    for (const s of [-1, 1])
      line(
        [r.u0 + 1.5, V + s * 28.4],
        [r.u1 - 1.5, V + s * 28.4],
        0.9,
        WHITE,
        OUT.flatMap((p) =>
          cross([r.u0 + 1.5, V + s * 28.4], [r.u1 - 1.5, V + s * 28.4], p).map(([q, k]) => [q - 1.4 * k, q + 1.4 * k]),
        ),
      );
    for (const e of [1, -1]) {
      const d = [e, 0];
      for (let i = 0; i < 8; i++)
        for (const s of [-1, 1]) {
          const a = 2 + i * 3.15;
          box(e, 6, 36, s > 0 ? a : -a - 1.75, s > 0 ? a + 1.75 : -a);
        }
      const id = e > 0 ? r.a : r.b,
        x = (s) => (e > 0 ? r.u0 + s : r.u1 - s);
      letters(id[2], x(47), V, d, 13, WHITE, { max: 2 });
      letters(id.slice(0, 2), x(67), V, d, 15, WHITE, { max: 2 });
      for (const s of [-1, 1]) {
        box(e, 400, 455, s > 0 ? 9 : -18, s > 0 ? 18 : -9);
        for (const [q, n] of [
          [150, 3],
          [300, 3],
          [600, 2],
          [750, 2],
          [900, 1],
        ])
          for (let i = 0; i < n; i++) {
            const a = 9 + i * 4.5;
            box(e, q, q + 22.5, s > 0 ? a : -a - 3, s > 0 ? a + 3 : -a);
          }
      }
      for (let i = 0; i < 4; i++) {
        const u = e > 0 ? r.u0 - 8 - i * 14 : r.u1 + 8 + i * 14;
        for (const s of [-1, 1]) {
          const m = Math.min(33, (A.BLAST - 8 - i * 14 - 1) * 1.1);
          if (m > 3)
            poly(
              [
                [u, V],
                [u - e * m * 0.9, V + s * m],
                [u - e * (m * 0.9 + 1.3), V + s * m],
                [u - e * 1.3, V],
              ],
              YELLOW,
              { max: 1 },
            );
        }
      }
    }
    for (let s = 96; s < L - 112; s += 50) poly(rect(r.u0 + s, V - 0.45, r.u0 + s + 30, V + 0.45), WHITE);
    // lights
    for (let s = 30; s < L; s += 60)
      for (const q of [-1, 1])
        if (![...TAXI, ...OUT.map((p) => ({ pts: p }))].some((t) => lineDist(t.pts, r.u0 + s, V + q * 31.4) < 26))
          light(r.u0 + s, V + q * 31.4, 0.42, 1.5, 0xfff2cf, 0.8, { fx: 1 });
    for (let s = 15; s < L; s += 30)
      light(
        r.u0 + s,
        V + 0.9,
        0.05,
        0.7,
        s > L - 300 ? 0xff5a48 : s > L - 900 && Math.round((s - 15) / 30) % 2 ? 0xff5a48 : 0xfff4dc,
        0.6,
        { max: 1 },
      );
    for (let i = -9; i <= 9; i++) {
      light(r.u0 - 1.2, V + i * 3.1, 0.12, 1.5, 0x4dff9a, 0.8, { fx: 2 });
      if (i % 2) light(r.u1 + 1.2, V + i * 3.1, 0.12, 1.4, 0xff4a3c, 0.8, { fx: 2 });
    }
    if (r.use === 'land')
      for (let s = 30; s <= 900; s += 60)
        for (const q of [-1, 1])
          for (let i = 0; i < 3; i++) light(r.u0 + s, V + q * (10 + i * 1.5), 0.05, 0.75, 0xfff4dc, 0.6, { max: 1 });
    // approach lights: a row every 30 m up to 900 m in front of the threshold, over the sea on a pier
    for (let i = 1; i <= 30; i++) {
      const u = r.u0 - i * 30,
        sea = u < -A.HW + 6,
        y = sea ? 0.35 : u < r.u0 - A.BLAST ? 0.9 : 0.12;
      thing('row', u, V, { y, wide: i === 10 ? 1 : 0, red: i < 10, pave: u >= r.u0 - A.BLAST });
      for (let k = -2; k <= 2; k++) light(u, V + k * 1.2, y + 0.3, i % 2 ? 1.5 : 1.9, 0xfff4dc, 0.85);
      if (i === 10)
        for (let k = 3; k <= 12; k++) for (const s of [-1, 1]) light(u, V + s * k * 1.3, y + 0.3, 1.4, 0xfff4dc, 0.8);
      if (i < 10)
        for (const s of [-1, 1])
          for (let k = 0; k < 3; k++) light(u, V + s * (10 + k * 1.5), y + 0.3, 1.3, 0xff4a3c, 0.75, { max: 1 });
    }
    for (let u = -A.HW + 4; u > r.u0 - 905; u -= 30) thing('pier', u - 15, V, { last: u - 30 <= r.u0 - 905 });
    // PAPI, windsocks, landing aids
    const land = r.use === 'land',
      up = V < 0 ? -1 : 1;
    for (let i = 0; i < 4; i++) {
      thing('papi', r.u0 + 410, V - 45 - i * 9);
      light(r.u0 + 409.2, V - 45 - i * 9, GRASS - TOP + 0.75, 2.4, i < 2 ? 0xffffff : 0xff4636, 0.95, { fy: 1 });
    }
    for (const u of [r.u0 + 520, r.u1 - 460]) thing('sock', u, V + (land ? up : -up) * 78);
    if (land) {
      thing('glide', r.u0 + 320, V + up * 118);
      thing('localizer', r.u1 + 240, V);
    }
  }
  // ---------------------------------------------------------------- taxiways
  const X = (t) => [t.pts[0], t.pts[t.pts.length - 1]],
    straight = TAXI.map((t) => X(t));
  TAXI.forEach((t, i) => {
    const [a, b] = straight[i],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]),
      g = [];
    for (let j = 0; j < i; j++) for (const [s, k] of cross(a, b, straight[j])) g.push([s - 1 * k, s + 1 * k]);
    const S1 = (u, v) => ((u - a[0]) * (b[0] - a[0]) + (v - a[1]) * (b[1] - a[1])) / l,
      off = (u, v) => Math.abs((u - a[0]) * (b[1] - a[1]) - (v - a[1]) * (b[0] - a[0])) / l;
    for (const r of RUNWAYS)
      if (a[0] === b[0] && a[0] >= r.u0 - 5 && a[0] <= r.u1 + 5) {
        const s = S1(a[0], r.v);
        if (s > -40 && s < l + 40) g.push([s - 31, s + 31]);
      }
    for (const h of HOLDS)
      if (h.id === t.id && off(h.u, h.v) < 1) {
        const s = S1(h.u, h.v);
        g.push([s - 1.5, s + 1.5]);
      }
    line(a, b, 0.3, YELLOW, g);
  });
  for (const c of CURVES)
    if (!c.rw) {
      const p = c.pts;
      let i = 0,
        j = p.length - 1;
      const cut = 7.6,
        L = [0];
      for (let k = 1; k < p.length; k++) L.push(L[k - 1] + Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]));
      const T = L[j],
        at = (s) => {
          let k = 1;
          while (k < p.length - 1 && L[k] < s) k++;
          const f = (s - L[k - 1]) / (L[k] - L[k - 1]);
          return [p[k - 1][0] + (p[k][0] - p[k - 1][0]) * f, p[k - 1][1] + (p[k][1] - p[k - 1][1]) * f];
        };
      if (T < 2 * cut + 4) continue;
      const q = [at(cut)];
      for (i = 0; i <= j; i++) if (L[i] > cut + 0.5 && L[i] < T - cut - 0.5) q.push(p[i]);
      q.push(at(T - cut));
      band(q, 0.3, YELLOW, { max: 1 });
    }
  for (const h of HOLDS) {
    const [, s] = h.a,
      U = (x) => h.u + x;
    for (const [k, dash] of [
      [-0.95, 0],
      [-0.35, 0],
      [0.25, 1],
      [0.85, 1],
    ]) {
      const v = h.v + s * k;
      if (dash)
        for (let x = -11.9; x < 11.5; x += 1.8)
          poly(
            [
              [U(x), v - 0.15],
              [U(x + 0.9), v - 0.15],
              [U(x + 0.9), v + 0.15],
              [U(x), v + 0.15],
            ],
            YELLOW,
            { max: 0 },
          );
      else
        poly(
          [
            [U(-12.3), v - 0.15],
            [U(12.3), v - 0.15],
            [U(12.3), v + 0.15],
            [U(-12.3), v + 0.15],
          ],
          YELLOW,
          { max: 1 },
        );
    }
    const nm = h.rw.a.slice(0, 2) + h.rw.a[2] + '-' + h.rw.b;
    for (const e of [-1, 1]) {
      thing('sign', h.u + e * 22.5, h.v, { d: [0, -s], red: nm, yellow: e < 0 ? h.id : null });
      light(h.u + e * 14.6, h.v - s * 0.4, 0.35, 1.2, 0xffd84a, 0.8, { fx: 1, max: 1 });
    }
  }
  const inPave = (u, v, m) =>
      RUNWAYS.some((r) => Math.abs(v - r.v) < r.w / 2 + 8 + m && u > r.u0 - A.BLAST - m && u < r.u1 + A.BLAST + m) ||
      (u > PAD.u0 - m && u < PAD.u1 + m && v > PAD.v0 - m && v < PAD.v1 + m) ||
      AREAS.some((a) => inPoly(a.poly, u, v)),
    LINES = [...TAXI, ...EXITS, ...CURVES].map((t) => {
      const p = t.pts,
        x = p.map((q) => q[0]),
        y = p.map((q) => q[1]);
      return { p, x0: Math.min(...x) - 20, x1: Math.max(...x) + 20, y0: Math.min(...y) - 20, y1: Math.max(...y) + 20 };
    }),
    taxiNear = (u, v, m) => LINES.some((q) => u > q.x0 && u < q.x1 && v > q.y0 && v < q.y1 && lineDist(q.p, u, v) < m);
  const along = (p, step, fn) => {
    let left = step / 2;
    for (let i = 0; i + 1 < p.length; i++) {
      const dx = p[i + 1][0] - p[i][0],
        dy = p[i + 1][1] - p[i][1],
        l = Math.hypot(dx, dy);
      let s = left;
      for (; s < l; s += step) fn(p[i][0] + (dx * s) / l, p[i][1] + (dy * s) / l, dx / l, dy / l);
      left = s - l;
    }
  };
  for (const t of [...TAXI, ...EXITS, ...CURVES]) {
    along(t.pts, t.P ? 13 : 40, (u, v, dx, dy) => {
      for (const s of [-1, 1]) {
        const a = u - dy * s * 13.4,
          b = v + dx * s * 13.4;
        if (!inPave(a, b, 1) && !taxiNear(a, b, 13.2)) light(a, b, 0.4, 1.15, 0x4f8bff, 0.85, { fx: 1, max: 1 });
      }
    });
    if (!t.P)
      along(t.pts, 30, (u, v) => {
        if (!RUNWAYS.some((r) => Math.abs(v - r.v) < 24)) light(u, v, 0.05, 0.65, 0x55f0a0, 0.55, { max: 1 });
      });
  }
  // ---------------------------------------------------------------- stands
  const LANE = Object.fromEntries(TAXI.map((t) => [t.id, t.pts]));
  for (const s of STANDS) {
    const t = TYPES[s.type],
      d = s.d,
      R = [-d[1], d[0]],
      W = (a, b) => [s.u - d[0] * a + R[0] * b, s.v - d[1] * a + R[1] * b],
      ng = t.nose - t.ng;
    let D = 0;
    const ln = LANE[s.lane];
    if (ln) D = d[0] ? Math.abs(ln[0][0] - s.u) : Math.abs(ln[0][1] - s.v);
    else if (s.mx) D = 95;
    else D = t.len * 0.8;
    if (s.type !== 'he') line(W(ng + 0.5, 0), W(D - 1.1, 0), 0.3, YELLOW, [], { max: 1 });
    const q = (a0, a1, b0, b1, hex, o) => poly([W(a0, b0), W(a1, b0), W(a1, b1), W(a0, b1)], hex, o);
    q(ng, ng + 0.35, -1.6, 1.6, YELLOW, { max: 0 });
    const w = t.span / 2 + 2.4;
    if (!s.free) {
      for (const e of [-1, 1]) q(-2.4, t.len + 1, e > 0 ? w : -w - 0.22, e > 0 ? w + 0.22 : -w, WHITE, { max: 1 });
      q(-2.7, -2.42, -w, w, RED, { max: 1 });
      if (D > t.len + 14) letters(s.id, W(t.len + 9, 3.4)[0], W(t.len + 9, 3.4)[1], d, 3.4, YELLOW, { max: 1 });
    }
    const o = [s.u - d[0] * t.nose, s.v - d[1] * t.nose];
    put('things', o[0], o[1], { k: 'stand', u: o[0], v: o[1], s });
  }
  for (const [u, v] of A.HELIPADS) {
    poly(rect(u - 12, v - 12, u + 12, v - 11.4), WHITE, { max: 1 });
    poly(rect(u - 12, v + 11.4, u + 12, v + 12), WHITE, { max: 1 });
    poly(rect(u - 12, v - 11.4, u - 11.4, v + 11.4), WHITE, { max: 1 });
    poly(rect(u + 11.4, v - 11.4, u + 12, v + 11.4), WHITE, { max: 1 });
    poly(rect(u - 3.4, v - 5, u - 2.2, v + 5), WHITE, { max: 1 });
    poly(rect(u + 2.2, v - 5, u + 3.4, v + 5), WHITE, { max: 1 });
    poly(rect(u - 2.2, v - 0.6, u + 2.2, v + 0.6), WHITE, { max: 1 });
    for (const a of [-1, 0, 1])
      for (const b of [-1, 1]) light(u + a * 12.4, v + b * 12.4, 0.1, 0.9, 0x55f0a0, 0.7, { max: 1 });
  }
  // roads for vehicles on the apron: white border lines and a broken middle line
  for (const [u, v0, v1] of [
    [-848, -604, -84],
    [-633, -596, -90],
    [654, -606, -362],
    [868, -606, -362],
  ]) {
    for (const e of [-1, 1]) line([u + e * 3.8, v0], [u + e * 3.8, v1], 0.2, WHITE, [], { max: 1 });
    for (let v = v0 + 2; v < v1 - 4; v += 8) poly(rect(u - 0.1, v, u + 0.1, v + 4), WHITE, { max: 0 });
  }
  for (const r of [...A.SERVICE.map((q) => ({ ...q, h: 3.6 })), ...A.LAND.roads.filter((q) => !q.gate)])
    along(r.pts, 12, (u, v, dx, dy) => {
      if (!AREAS.some((a) => inPoly(a.poly, u, v)) && !taxiNear(u, v, 16))
        poly(
          [
            [u - dx * 2 + dy * 0.09, v - dy * 2 - dx * 0.09],
            [u + dx * 2 + dy * 0.09, v + dy * 2 - dx * 0.09],
            [u + dx * 2 - dy * 0.09, v + dy * 2 + dx * 0.09],
            [u - dx * 2 - dy * 0.09, v - dy * 2 + dx * 0.09],
          ],
          WHITE,
          { max: 0 },
        );
    });
  // ---------------------------------------------------------------- masts, fences, blast fences
  const SB = A.SITES.map((b) => A.siteBox(b, 2)),
    clear = (u, v, m) =>
      !taxiNear(u, v, 21 + m) &&
      !SB.some((p) => inPoly(p, u, v)) &&
      ![...A.SERVICE, ...A.LAND.roads].some((q) => lineDist(q.pts, u, v) < (q.h || 3.6) + m);
  const lit = [],
    mast = (u, v, y = 0, h = 28) => {
      lit.push([u, v]);
      thing('mast', u, v, { y, h });
      light(u, v, y + h + 0.2, 4.6, 0xfff0d2, 0.95);
    };
  for (let v = -560; v < -90; v += 90) {
    mast(-855, v);
    mast(-627, v);
  }
  for (const v of [-585, -495, -405]) {
    mast(662, v);
    mast(861, v);
  }
  for (let u = -960; u < 1120; u += 92) if (clear(u, 621, 3)) mast(u, 621, GRASS - TOP);
  for (let u = -520; u < 520; u += 88) thing('pool', u, -500);
  /* floodlights on the roof edge of the terminal */ for (let u = -930; u < 150; u += 116) mast(u, 150.6, GRASS - TOP);
  for (const v of [-470, -300, -60, 60, 260, 470]) mast(-1676, v, GRASS - TOP);
  for (const [u, v] of [
    [940, -620],
    [1110, -620],
    [1164, -440],
  ])
    mast(u, v, GRASS - TOP);
  for (let u = -820; u < 1150; u += 46)
    if (clear(u, -621, 3) && !lit.some((q) => Math.hypot(q[0] - u, q[1] + 621) < 86)) mast(u, -621, GRASS - TOP); // north side
  for (const [u, v] of [
    [-1444, 146],
    [-1254, 38],
    [-2166, -300],
    [-2166, 300],
    [400, 304.5],
    [640, 304.5],
    [860, 304.5],
    [820, 300],
    [1000, 268],
  ])
    if (clear(u, v, 1)) mast(u, v, inPave(u, v, 0) ? 0 : GRASS - TOP, 18);
  for (const p of A.FENCES)
    for (let i = 0; i + 1 < p.length; i++) {
      const l = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]),
        n = Math.max(1, Math.ceil(l / 60)),
        at = (k) => [p[i][0] + ((p[i + 1][0] - p[i][0]) * k) / n, p[i][1] + ((p[i + 1][1] - p[i][1]) * k) / n];
      for (let k = 0; k < n; k++) {
        const a = at(k),
          b = at(k + 1);
        if ([...A.SERVICE, ...A.LAND.roads].some((q) => lineDist(q.pts, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2) < 0.1))
          continue;
        thing('fence', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { a, b });
      }
    }
  for (const [u, v0, v1] of [
    [1165, -606, -446],
    [1135.5, 330, 606],
  ])
    for (let v = v0; v < v1 - 1; v += 40) thing('blast', u, Math.min(v + 20, v1), { len: Math.min(40, v1 - v) });
  A.SITES.forEach((b, i) => {
    if (b.kind === 'solar') {
      for (const q of A.solarBlocks(b)) {
        for (let i = 0; i < q.tables; i++)
          for (let j = 0; j < q.rows; j++)
            thing('panel', q.u + (i - (q.tables - 1) / 2) * 27, q.v + (j - (q.rows - 1) / 2) * 8.4);
        if (q.i && !(q.j % 2)) thing('inverter', q.u - q.w / 2 - 6, q.v);
      }
      return;
    }
    if (b.kind === 'met') b = { ...b, ground: 1 };
    const o = { ...b, seed: i + 1 };
    if (b.kind === 'satellite')
      o.stand = ['9', '8'].map((k) => {
        const s = STANDS.find((q) => q.id === k + String(b.i + 1).padStart(2, '0')),
          D = DOORS[s?.type];
        return s && D ? { fly: s.fly, ...D } : null;
      });
    thing('site', b.u, b.v, { b: o });
  });
  // ---------------------------------------------------------------- yards: parked cars, taxis, containers
  const rng = new Rng(hashN(61, 5, 7));
  for (const a of AREAS) {
    if (a.kind !== 'yard' || ['fuel', 'plant', 'sewage'].includes(a.id)) continue;
    if (a.id === 'cargoW') {
      for (let u = -2672; u < -2244; u += 7.4)
        for (const v of [-462, -454])
          if (rng.chance(0.66))
            thing('prop', u, v, { id: rng.pick(['gse_uld', 'gse_uld', 'gse_dolly']), d: [1, 0], seed: rng.i(1, 999) });
      for (let u = -2660; u < -2250; u += 5.2)
        if (rng.chance(0.42))
          thing('prop', u, -486, {
            id: rng.pick(['truck_box', 'truck_trailer', 'truck_box']),
            d: [0, -1],
            seed: rng.i(1, 999),
          });
      continue;
    }
    if (a.id === 'depot') {
      for (let u = -2676; u < -2244; u += 6.4)
        for (const v of [560, 594])
          if (rng.chance(0.6))
            thing('prop', u, v, {
              id: rng.pick([
                'truck_tanker',
                'truck_dump',
                'gse_bus',
                'airport_pushback',
                'airport_tug',
                'gse_cater',
                'firetruck',
              ]),
              d: [0, v < 570 ? 1 : -1],
              seed: rng.i(1, 999),
            });
      continue;
    }
    const b = {
      x0: Math.min(...a.poly.map((q) => q[0])),
      x1: Math.max(...a.poly.map((q) => q[0])),
      y0: Math.min(...a.poly.map((q) => q[1])),
      y1: a.id === 'P3' ? 108 : Math.max(...a.poly.map((q) => q[1])),
    };
    const boxes = A.SITES.filter((s) => inPoly(a.poly, s.u, s.v)).map((s) =>
        A.siteBox(s, s.kind === 'block' || s.kind === 'garage' || s.kind === 'expo' ? 9 : 4),
      ),
      gates = (a.gates || []).filter((g) => g[3]).map((g) => g[0]),
      side = (a.gates || []).filter((g) => g[2]).map((g) => g[1]),
      ok = (u, v0, v1) =>
        [
          [u, v0],
          [u, v1],
          [u, (v0 + v1) / 2],
        ].every((q) => inPoly(a.poly, q[0], q[1]) && !boxes.some((p) => inPoly(p, q[0], q[1]))) &&
        !gates.some((g) => Math.abs(g - u) < 8) &&
        !side.some((g) => v0 < g + 5 && v1 > g - 5 && (u < b.x0 + 14 || u > b.x1 - 14));
    const row = (v, dir, fill) => {
      const w = 2.6,
        y0 = Math.min(v, v + dir * 5.2),
        y1 = Math.max(v, v + dir * 5.2);
      let u = b.x0 + 3;
      while (u < b.x1 - 3) {
        if (!ok(u + w / 2, y0 + 0.05, y1 - 0.05)) {
          u += w;
          continue;
        }
        let n = 0;
        while (n < 18 && u + (n + 1) * w < b.x1 - 3 && ok(u + (n + 0.5) * w, y0 + 0.05, y1 - 0.05)) n++;
        if (n > 2) put('bays', u + (n * w) / 2, v, { x0: u, x1: u + n * w, v, dir, fill });
        u += Math.max(1, n) * w;
      }
    };
    if (a.id === 'cargo') {
      for (let u = 230; u < 1040; u += 13)
        for (const v of [272, 279])
          if ((u + v) % 5 < 3.6 && !gates.some((g) => Math.abs(g - u) < 16))
            thing('prop', u, v, {
              id: rng.pick(['gse_uld', 'gse_uld', 'gse_dolly', 'truck_box']),
              d: [1, 0],
              seed: rng.i(1, 999),
            });
      continue;
    }
    if (a.id === 'gse') {
      for (let u = -1430; u < -1258; u += 9)
        for (const v of [50, 66])
          if (Math.abs(u + 1345) > 9 && rng.chance(0.7))
            thing('prop', u, v, {
              id: rng.pick([
                'airport_tug',
                'gse_dolly',
                'gse_belt',
                'gse_stairs',
                'gse_loader',
                'airport_pushback',
                'gse_gpu',
                'gse_cater',
                'gse_bus',
              ]),
              d: [0, v < 60 ? 1 : -1],
              seed: rng.i(1, 999),
            });
      continue;
    }
    if (a.park === 2) {
      for (let v = 24; v < 60; v += 7)
        for (let u = -742; u < -575; u += 6.2)
          if (rng.chance(0.8)) thing('prop', u, v, { id: 'taxi', d: [1, 0], seed: rng.i(1, 999) });
      for (let u = -540; u < -345; u += 5.4)
        for (const v of [28, 78])
          if (rng.chance(0.75))
            thing('prop', u, v, {
              id: rng.chance(0.6) ? 'bus_coach' : 'bus_city',
              d: [0, v < 50 ? 1 : -1],
              seed: rng.i(1, 999),
            });
      for (let v = 70; v < 92; v += 7)
        for (let u = -742; u < -575; u += 6.2)
          if (rng.chance(0.5)) thing('prop', u, v, { id: 'taxi', d: [1, 0], seed: rng.i(1, 999) });
      continue;
    }
    const fill = a.park ? 0.72 : 0.5;
    if (a.park) {
      row(b.y0 + 1.4, 1, fill);
      let v = b.y0 + 1.4 + 5.2 + 6.6;
      while (v + 11 < b.y1 - 6) {
        row(v + 5.2, -1, fill);
        row(v + 5.4, 1, fill);
        v += 10.6 + 6.6;
      }
      if (v + 6 < b.y1) row(b.y1 - 1.4, -1, fill);
    } else {
      row(b.y0 + 1.4, 1, fill);
      row(b.y1 - 1.4, -1, fill);
    }
  }
  // ---------------------------------------------------------------- trees of the land side
  const G0 = A.FOREIGN.map((f) => ({ p: f.pts, r: (f.edge || f.half) + 4.5 })).concat([
      {
        p: [
          [1827, 144],
          [1760, 69],
          [1723, -30],
          [1717, -139],
        ],
        r: 9,
      },
    ]),
    yards = AREAS.map((a) => {
      const p = a.poly;
      return { p, c: [...p, p[0]] };
    }),
    T = new Rng(hashN(61, 9, 3)),
    free = (u, v) =>
      !G0.some((g) => lineDist(g.p, u, v) < g.r) &&
      !yards.some((a) => inPoly(a.p, u, v) || lineDist(a.c, u, v) < 4.5) &&
      ![...A.SERVICE, ...A.LAND.roads].some((q) => lineDist(q.pts, u, v) < (q.h || 3.6) + 3.5) &&
      !A.LAND.ramps.some((q) => lineDist(q.poly, u, v) < 5) &&
      !SB.some((p) => inPoly(p, u, v));
  for (let u = -760; u < 2560; u += 12)
    for (let v = -446; v < 474; v += 12) {
      const a = u + T.f(-4.5, 4.5),
        b = v + T.f(-4.5, 4.5),
        g = Math.sin(a * 0.021) + Math.sin(b * 0.033 + 1.7) + Math.sin((a + b) * 0.012),
        q = T.next(),
        id = T.weighted(
          ['tree_zelkova', 'tree_camphor', 'tree_round_s', 'tree_pine', 'tree_sakura', 'bush_a'],
          [4, 4, 3, 2, 2.4, 2.4],
        ),
        sc = T.f(0.8, 1.15),
        sd = T.i(1, 9999),
        air = (b < -330 && a < 1250) || (a < 560 && b < -38) || (b > 140 && a < 1140) || (a < -330 && b < -20);
      if (air || q > 0.32 + g * 0.24 || !free(a, b)) continue;
      put('trees', a, b, { u: a, v: b, id, s: sc, seed: sd });
    }
  return S;
}
