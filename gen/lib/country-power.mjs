// Power lines: routes between the dam, the power station and substations around the city, places of the pylons, the spans of cable, and 66 kV lines on steel poles into the farmland.
//   main thread: routes(D, R) -> jobs, then parallel(job) finds the pylons of one line each, then assemble() makes the records.
import { ZONES as Z } from '../../core/constants.js';
import { HeightField, CellGrid } from '../../core/heightfield.js';
import { LANDMARKS } from '../../plan/masterplan.js';
import { hash01 } from '../../core/rng.js';
import { ARMS, sagOf, FARMS, toU, toV, toX, toZ, yawOf, BU, BV, TI } from '../../src/layers/countryside-fields.js';
import { farmOf } from '../../src/layers/terrain.paint.js';
const NB = 4800,
  ci = (v) => Math.max(0, Math.min(NB - 1, Math.floor((v + 24000) / 10))),
  r2 = (v) => Math.round(v * 100) / 100;
export const FREE = 8; // least height of the cables above roads, roofs, decks (with their traffic) in metres
/** Highest and lowest terrain in a turned rectangle. */
export function relief(T, x, z, yaw, w, d, step = 5) {
  let lo = 1e9,
    hi = -1e9;
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    nx = Math.max(1, Math.ceil(w / step)),
    nz = Math.max(1, Math.ceil(d / step));
  for (let i = 0; i <= nx; i++)
    for (let j = 0; j <= nz; j++) {
      const u = -w / 2 + (w * i) / nx,
        v = -d / 2 + (d * j) / nz,
        y = T.at(x + u * c + v * s, z - u * s + v * c);
      if (y < lo) lo = y;
      if (y > hi) hi = y;
    }
  return [lo, hi];
}
export const clear = (busy, x, z, yaw, w, d) => {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const nu = Math.max(1, Math.ceil(w / 7)),
    nv = Math.max(1, Math.ceil(d / 7));
  for (let i = 0; i <= nu; i++)
    for (let j = 0; j <= nv; j++) {
      const u = -w / 2 + (w * i) / nu,
        v = -d / 2 + (d * j) / nv;
      if (busy[ci(z - u * s + v * c) * NB + ci(x + u * c + v * s)]) return false;
    }
  return true;
};
/** Height of the foot of a pylon: its four concrete feet stand 0.2 m or more out of the ground on the uphill side and reach 6 m down on the other; null where the slope is too steep for it. */
export function footOf(T, x, z, r = 6.4) {
  let lo = 1e9,
    hi = -1e9;
  for (let a = 0; a < 12; a++)
    for (const q of [r, r * 0.6]) {
      const y = T.at(x + Math.cos(a * 0.5236) * q * 1.2, z + Math.sin(a * 0.5236) * q * 1.2);
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
  return hi - lo > 6 ? null : hi - 0.4;
}

const SUBS = [
  ['nw', '北麓变电所', -6500, -17200],
  ['w', '西山变电所', -19300, -8300],
  ['n', '田代变电所', 12000, -15600],
  ['e', '东乡变电所', 20200, -9300],
  ['se', '东丘变电所', 21000, 4600],
];
const LINES = [
  ['dam', 'nw'],
  ['nw', 'n'],
  ['dam', 'w'],
  ['power_station', 'n'],
  ['e', 'se'],
  ['e', 'n'],
];
export function routes(D, ras, log) {
  const T = new HeightField(D.H, 4801, 10),
    zones = new CellGrid(D.zones, 2400, 20),
    N = 480,
    cost = new Float32Array(N * N),
    { busy, top } = ras,
    subs = {};
  for (const [id, zh, tx, tz] of SUBS) {
    let best = null;
    for (let r = 0; r < 3600 && !best; r += 60) {
      const n = r ? Math.ceil((r * 6.28) / 60) : 1;
      for (let k = 0; k < n; k++) {
        const x = tx + Math.cos((k / n) * 6.2832) * r,
          z = tz + Math.sin((k / n) * 6.2832) * r;
        if (zones.at(x, z) !== Z.FARM) continue;
        const f = FARMS[farmOf(x, z)];
        if (!f) continue;
        const u = Math.floor(toU(f, x, z) / BU) * BU + 52,
          v = Math.floor(toV(f, x, z) / BV) * BV + 62,
          X = toX(f, u, v),
          W = toZ(f, u, v),
          yaw = yawOf(f);
        if (!clear(busy, X, W, yaw, 96, 100)) continue;
        const [lo, hi] = relief(T, X, W, yaw, 64, 42);
        if (hi - lo > 1.1) continue;
        best = { id, zh, x: r2(X), z: r2(W), yaw, y: r2(hi + 0.12), n: { 1: [], '-1': [] } };
        break;
      }
    }
    if (best) subs[id] = best;
    else log('no place for substation', id);
  }
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      let b = 0,
        m = 0,
        wet = 0,
        room = 0;
      for (let v = 0; v < 10; v += 2)
        for (let u = 0; u < 10; u += 2) {
          const q = (j * 10 + v) * NB + i * 10 + u,
            h = top[q];
          if (h > 1) b++;
          if (h > m) m = h;
          if (busy[q] === 2) wet++;
          else if (!busy[q]) room++;
        }
      const x = i * 100 - 23950,
        z = j * 100 - 23950,
        zn = zones.at(x, z),
        y = T.at(x, z),
        sl = T.slope(x, z, 60);
      const sea = zn === Z.WATER && !wet;
      cost[j * N + i] =
        1 +
        (room ? (room < 4 ? 3 : 0) : 9) +
        (b / 25) * 16 +
        (m > 30 ? 7 : 0) +
        (m > 45 ? 60 : 0) +
        (sea ? 14 : 0) +
        (zn === Z.AIRPORT || zn === Z.PARK || zn === Z.HERITAGE || zn === Z.RESORT ? 30 : 0) +
        sl * 1.6 -
        (zn === Z.RIVERSIDE ? 0.35 : 0) +
        Math.max(0, y - 420) / 130 +
        (i < 2 || j < 2 || i > N - 3 || j > N - 3 ? 40 : 0);
    }
  const start = (id, to) => {
    if (subs[id]) return subs[id];
    const l = LANDMARKS.find((q) => q.id === id);
    if (!l) return null;
    const d = Math.hypot(to.x - l.x, to.z - l.z) || 1;
    let bx = null;
    for (let r = Math.hypot(l.w, l.d) / 2 + 24; r < 900 && !(bx?.alt.length > 9); r += 15)
      for (const a of [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.3, -1.3, 1.7, -1.7, 2.2, -2.2, 2.8]) {
        const c = Math.cos(a),
          s = Math.sin(a),
          dx = (to.x - l.x) / d,
          dz = (to.z - l.z) / d,
          x = l.x + (dx * c - dz * s) * r,
          z = l.z + (dx * s + dz * c) * r;
        if (clear(busy, x, z, 0, 24, 24) && footOf(T, x, z) !== null) {
          if (!bx) bx = { id, x: r2(x), z: r2(z), end: true, alt: [] };
          if (bx.alt.every((q) => Math.hypot(q[0] - x, q[1] - z) > 60)) bx.alt.push([r2(x), r2(z)]);
        }
      }
    return bx;
  };
  const jobs = [],
    mine = new Uint8Array(N * N);
  for (const [a, b] of LINES) {
    const B = subs[b],
      A = B && start(a, B);
    if (!A || !B) {
      log('power line', a, b, 'left out');
      continue;
    }
    const p = astar(cost, N, A, B);
    if (!p) continue; // later lines keep away from this one
    for (const [x, z] of p)
      if (Math.hypot(x - A.x, z - A.z) > 500 && Math.hypot(x - B.x, z - B.z) > 500)
        for (let b = -4; b <= 4; b++)
          for (let c = -4; c <= 4; c++) {
            const i = Math.floor((x + 24000) / 100) + c,
              k = Math.floor((z + 24000) / 100) + b;
            if (i >= 0 && k >= 0 && i < N && k < N && mine[k * N + i] !== jobs.length + 1) {
              mine[k * N + i] = jobs.length + 1;
              cost[k * N + i] += Math.hypot(b, c) < 2.5 ? 8 : 4;
            }
          }
    let q = p;
    for (let it = 0; it < 14; it++)
      q = q.map((v, i) =>
        i && i < q.length - 1
          ? [(q[i - 1][0] + v[0] * 2 + q[i + 1][0]) / 4, (q[i - 1][1] + v[1] * 2 + q[i + 1][1]) / 4]
          : v,
      );
    jobs.push({ a: A, b: B, path: q });
  }
  return { subs, jobs };
}
function astar(cost, N, A, B) {
  const c = (v) => Math.max(0, Math.min(N - 1, Math.floor((v + 24000) / 100))),
    s = c(A.z) * N + c(A.x),
    g = c(B.z) * N + c(B.x),
    D = new Float64Array(N * N).fill(Infinity),
    from = new Int32Array(N * N).fill(-1),
    heap = [[0, s]];
  D[s] = 0;
  const gx = g % N,
    gz = (g / N) | 0;
  const push = (e) => {
      heap.push(e);
      let i = heap.length - 1;
      while (i) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    },
    pop = () => {
      const r = heap[0],
        l = heap.pop();
      if (heap.length) {
        heap[0] = l;
        let i = 0;
        for (;;) {
          let k = i * 2 + 1;
          if (k >= heap.length) break;
          if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++;
          if (heap[i][0] <= heap[k][0]) break;
          [heap[k], heap[i]] = [heap[i], heap[k]];
          i = k;
        }
      }
      return r;
    };
  while (heap.length) {
    const [, k] = pop();
    if (k === g) break;
    const i = k % N,
      j = (k / N) | 0;
    for (const [a, b] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
      [2, 1],
      [1, 2],
      [-2, 1],
      [-1, 2],
      [2, -1],
      [1, -2],
      [-2, -1],
      [-1, -2],
    ]) {
      const x = i + a,
        z = j + b;
      if (x < 0 || z < 0 || x >= N || z >= N) continue;
      const q = z * N + x,
        d = D[k] + (Math.hypot(a, b) * (cost[k] + cost[q])) / 2;
      if (d < D[q] - 1e-9) {
        D[q] = d;
        from[q] = k;
        push([d + Math.hypot(x - gx, z - gz), q]);
      }
    }
  }
  if (!Number.isFinite(D[g])) return null;
  const p = [];
  for (let k = g; k !== -1; k = from[k]) p.push([(k % N) * 100 - 23950, ((k / N) | 0) * 100 - 23950]);
  p.reverse();
  p[0] = [A.x, A.z];
  p[p.length - 1] = [B.x, B.z];
  return p;
}
// ---- one line (runs in a worker)
let T, busy, top;
export function init(s) {
  T = new HeightField(s.H, 4801, 10);
  busy = s.busy;
  top = s.top;
}
const RING = [
  [0, 0],
  ...[10, 20].flatMap((r) => [0, 1, 2, 3, 4, 5, 6, 7].map((a) => [Math.cos(a * 0.7854) * r, Math.sin(a * 0.7854) * r])),
];
const LOW = { 42: 19.4, 50: 27.4, 58: 35.4, 74: 51.4 },
  KINDS = [42, 50, 58, 74];
/** Smallest reserve of the lowest cable over FREE metres above everything below, between two feet. */
function reserve(a, b, ya, yb, end) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    l = Math.hypot(dx, dz) || 1,
    n = Math.ceil(l / 12),
    sg = sagOf(l),
    sx = -dz / l,
    sz = dx / l;
  let m = 1e9;
  for (let i = 1; i < n; i++) {
    const t = i / n,
      y = ya + (yb - ya) * t - sg * 4 * t * (1 - t);
    for (const o of [-7.4, 0, 7.4]) {
      const x = a[0] + dx * t + sx * o,
        z = a[1] + dz * t + sz * o,
        q = y - T.at(x, z) - Math.max(top[ci(z) * NB + ci(x)], 1.5) - FREE;
      if (q < m) m = q;
    }
  }
  return m;
}
/** One line as a list of overhead sections. Where the built-up city leaves no room for pylons the line runs as cable below the streets and comes up again at the next place with room. */
export function job(J) {
  let best = null;
  const keep = (p) => !J.avoid || J.avoid.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 45),
    alt = J.a.alt?.filter(keep);
  for (const s of alt?.length ? alt : J.a.alt || [null]) {
    const q = track(s ? { ...J, a: { ...J.a, x: s[0], z: s[1] }, path: [s, ...J.path.slice(4)] } : J);
    if (!best || q.far > best.far) best = q;
    if (q.ok) break;
  }
  const o = [],
    add = (q, head) => {
      if (q.feet.length > 3 || (q.ok && q.feet.length > 1))
        o.push({ a: J.a.id, b: J.b.id, feet: q.feet, headA: head, headB: !q.ok });
    };
  add(best, false);
  let q = best,
    skip = 0;
  for (let k = 0; !q.ok && k < 90; k++) {
    skip += q.far + q.cut + 6;
    q = track({ ...J, skip });
    if (q.end) break;
    add(q, true);
  }
  return o;
}
/** Lines whose pylons stand in those of an earlier line (two lines may leave the same dam): [{ i, job }] with the places to avoid. */
export function clashes(jobs, res) {
  const o = [];
  res.forEach((r, i) => {
    const mine = r.flatMap((s) => s.feet),
      avoid = res.slice(0, i).flatMap((q) => q.flatMap((s) => s.feet));
    if (mine.some((f) => avoid.some((q) => Math.hypot(f[0] - q[0], f[1] - q[1]) < 40)))
      o.push({ i, job: { ...jobs[i], avoid: avoid.map((q) => [q[0], q[1]]) } });
  });
  return o;
}
function track(J) {
  // path with a point every 20 m
  const P = [],
    src = J.path;
  let left = 0;
  for (let i = 1; i < src.length; i++) {
    const a = src[i - 1],
      b = src[i],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (; left < l; left += 20) P.push([a[0] + ((b[0] - a[0]) * left) / l, a[1] + ((b[1] - a[1]) * left) / l]);
    left -= l;
  }
  P.push(src[src.length - 1]);
  let cut = 0;
  if (J.skip) {
    P.splice(0, J.skip);
    let s = null;
    for (; cut < P.length - 40 && !s; cut++)
      for (let a = 0; a < 25 && !s; a++) {
        const r = 14 * Math.ceil(a / 8),
          x = P[cut][0] + Math.cos(a * 0.7854) * r,
          z = P[cut][1] + Math.sin(a * 0.7854) * r;
        if (clear(busy, x, z, 0, 20, 20) && footOf(T, x, z) !== null) s = [r2(x), r2(z)];
      }
    if (!s) return { end: true, feet: [], far: 0, cut };
    P.splice(0, cut);
    P[0] = s;
    J = { ...J, a: { ...J.a, x: s[0], z: s[1], y: undefined, end: true } };
  }
  const OFF = [-380, -300, -225, -180, -140, -105, -75, -50, -25, 0, 25, 50, 75, 105, 140, 180, 225, 300, 380],
    no = OFF.length,
    n = P.length,
    C = new Float64Array(n * no).fill(Infinity),
    F = new Int32Array(n * no).fill(-1),
    pos = (i, o) => {
      const a = P[Math.max(0, i - 3)],
        b = P[Math.min(n - 1, i + 3)],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [P[i][0] - ((b[1] - a[1]) / l) * OFF[o], P[i][1] + ((b[0] - a[0]) / l) * OFF[o]];
    };
  const X = new Array(n * no),
    foot = (i, o) => {
      const k = i * no + o;
      if (X[k] !== undefined) return X[k];
      const w = pos(i, o);
      X[k] = null;
      for (const [dx, dz] of RING) {
        const p = [w[0] + dx, w[1] + dz],
          c = ci(p[1]) * NB + ci(p[0]);
        if (
          Math.abs(p[0]) < 23900 &&
          Math.abs(p[1]) < 23900 &&
          !J.avoid?.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 45) &&
          !busy[c] &&
          !busy[c + 1] &&
          !busy[c - 1] &&
          !busy[c + NB] &&
          !busy[c - NB]
        ) {
          const y = footOf(T, p[0], p[1]);
          if (y !== null) {
            X[k] = [p[0], p[1], y];
            break;
          }
        }
      }
      return X[k];
    };
  const first = J.a.end ? 0 : -1,
    last = n - 1; // at a landmark the line begins with a pylon of its own, at a substation with the portal
  const at = (p) => [p.x, p.z, p.y ?? footOf(T, p.x, p.z) ?? T.at(p.x, p.z)];
  const mid = no >> 1,
    from = J.a.end ? no : 0;
  C[mid] = 0;
  X[mid] = at(J.a);
  let relaxed = 0;
  for (let i = 0; i < n; i++)
    for (let o = 0; o < no; o++) {
      const k = i * no + o;
      if (!Number.isFinite(C[k])) continue;
      const a = X[k];
      if (!a) continue;
      const lo = i === 0 && first < 0 ? 3 : from && i === 0 ? 8 : 10,
        hi = i === 0 && first < 0 ? 12 : 31;
      for (let j = i + lo; j <= Math.min(last - 3, i + hi); j++)
        for (let q = 0; q < no; q++) {
          const b = foot(j, q);
          if (!b) continue;
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (l > 610) continue;
          const base =
              C[k] +
              1 +
              (l < 330 ? ((330 - l) / 90) ** 2 : ((l - 330) / 40) ** 2) * (i ? 1 : 0.05) +
              ((OFF[q] - OFF[o]) / l) ** 2 * 26 +
              Math.abs(OFF[q]) / 250 +
              (b[2] - a[2] > 120 ? 2 : 0),
            w = j * no + q;
          if (base >= C[w]) continue;
          const free = reserve(a, b, a[2] + (i ? LOW[58] : first < 0 ? 11 : LOW[58]), b[2] + LOW[58], false),
            c = base + (free < 0 ? 5 - free * 3 : 0);
          if (free < -15.5) continue;
          if (c < C[w]) {
            C[w] = c;
            F[w] = k;
          }
        }
    }
  const B = at(J.b),
    lastSpan = (a, h) => reserve(a, B, a[2] + h, B[2] + 11.5, false) - 1.5;
  let best = -1,
    bc = Infinity;
  for (let i = Math.max(0, last - 13); i <= last - 3; i++)
    for (let o = 0; o < no; o++) {
      if (!Number.isFinite(C[i * no + o])) continue;
      const e = lastSpan(X[i * no + o], LOW[58]);
      if (e < -15.5) continue;
      const c = C[i * no + o] + Math.abs(OFF[o]) / 60 + (e < 0 ? 5 - e * 3 : 0);
      if (c < bc) {
        bc = c;
        best = i * no + o;
      }
    }
  let far = 0;
  const ok = best >= 0;
  if (!ok)
    for (let i = n - 1; i >= 0 && best < 0; i--)
      for (let o = 0; o < no; o++)
        if (C[i * no + o] < bc) {
          bc = C[i * no + o];
          best = i * no + o;
          far = i;
        }
  if (best < 0) return { ok, feet: [], far, cut };
  const ks = [];
  for (let k = best; k !== -1; k = F[k]) ks.push(k);
  ks.reverse();
  if (first < 0) ks.shift();
  const feet = ks.map((k) => X[k]),
    h = feet.map(() => 0);
  for (let it = 0; it < 3; it++)
    for (let i = 1; i < feet.length; i++) {
      const free = () =>
        reserve(feet[i - 1], feet[i], feet[i - 1][2] + LOW[KINDS[h[i - 1]]], feet[i][2] + LOW[KINDS[h[i]]], false);
      while (free() < 0 && (h[i] < 3 || h[i - 1] < 3)) {
        if (h[i] <= h[i - 1]) h[i]++;
        else h[i - 1]++;
      }
      if (it === 2 && free() < 0) relaxed++;
    }
  while (ok && h[h.length - 1] < 3 && lastSpan(feet[feet.length - 1], LOW[KINDS[h[h.length - 1]]]) < 0)
    h[h.length - 1]++;
  return { ok, far, cut, feet: feet.map((f, i) => [r2(f[0]), r2(f[1]), r2(f[2]), KINDS[h[i]]]) };
}
/** Records from the pylon places: pylons (things), cable pieces, reserved places. */
export function assemble(res, subs, D, ras, log) {
  const T = new HeightField(D.H, 4801, 10),
    things = [],
    spans = [],
    put = (id, x, z, y, yaw) => things.push([id, r2(x), r2(z), r2(y), yaw]);
  for (const s of Object.values(subs)) put('cty_substation', s.x, s.z, s.y, s.yaw);
  const span = (a, b) => {
    // a, b: [x, y, z, yaw, type, bay]; yaw: arms lie across it. The side of b is turned when both look in opposite directions
    if (Math.cos(a[3] - b[3]) < 0) {
      b = b.slice();
      b[3] += Math.PI;
    }
    spans.push([a, b]);
  };
  const portal = (s, x, z) => {
    const c = Math.cos(s.yaw),
      n = Math.sin(s.yaw),
      lx = (x - s.x) * c - (z - s.z) * n,
      lz = (x - s.x) * n + (z - s.z) * c,
      side = lz > 0 ? 1 : -1,
      used = s.n[side],
      bay =
        [0, -1, 1].sort((p, q) => Math.abs(p * 21 - lx) - Math.abs(q * 21 - lx)).find((b) => !used.includes(b)) ?? 0;
    used.push(bay);
    return [
      s.x + bay * 21 * c + side * 17 * n,
      s.y,
      s.z - bay * 21 * n + side * 17 * c,
      side > 0 ? s.yaw : s.yaw + Math.PI,
      'cty_substation',
    ];
  };
  let heads = 0;
  const cableHead = (a, b) => {
    // place for the cable end behind the last pylon a (b: the pylon before it)
    for (let r = 26; r < 130; r += 6)
      for (const t of [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.5, -1.5]) {
        const g = Math.atan2(a[0] - b[0], a[1] - b[1]) + t,
          x = a[0] + Math.sin(g) * r,
          z = a[1] + Math.cos(g) * r,
          [lo, hi] = relief(T, x, z, g, 20, 10);
        if (hi - lo > 1.1 || !clear(ras.busy, x, z, g, 20, 10)) continue;
        put('cty_cablehead', x, z, hi + 0.1, g + Math.PI);
        heads++;
        return [r2(x), r2(hi + 0.1), r2(z), g + Math.PI, 'cty_cablehead'];
      }
    return null;
  };
  for (const L of res.flat()) {
    const F = L.feet,
      n = F.length,
      E = [],
      A = L.headA ? cableHead(F[0], F[1]) : subs[L.a] ? portal(subs[L.a], F[0][0], F[0][1]) : null,
      B = L.headB ? cableHead(F[n - 1], F[n - 2]) : portal(subs[L.b], F[n - 1][0], F[n - 1][1]);
    if (A) E.push(A);
    const dir = (a, b) => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    };
    for (let i = 0; i < n; i++) {
      const p = i ? F[i - 1] : A ? [A[0], A[2]] : null,
        q = i < n - 1 ? F[i + 1] : B ? [B[0], B[2]] : null,
        v = q ? dir(F[i], q) : dir(p, F[i]),
        u = p ? dir(p, F[i]) : v,
        turn = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1]))),
        yaw = Math.atan2(u[0] + v[0], u[1] + v[1]),
        id = (turn > 0.1 || !i || i === n - 1 ? 'cty_t' : 'cty_p') + F[i][3];
      put(id, F[i][0], F[i][1], F[i][2], yaw);
      E.push([F[i][0], F[i][2], F[i][1], yaw, id]);
    }
    if (B) E.push(B);
    for (let i = 1; i < E.length; i++) span(E[i - 1], E[i]);
    log(
      '  overhead line',
      L.a,
      L.b,
      L.headA ? 'from the ground' : '',
      n,
      'pylons from',
      Math.round(F[0][0]),
      Math.round(F[0][1]),
      'to',
      Math.round(F[n - 1][0]),
      Math.round(F[n - 1][1]),
      L.headB ? 'into the ground' : '',
    );
  }
  // 66 kV: from every substation along the borders of the field blocks, until something is in the way
  const big = spans.map(([a, b]) => [a[0], a[2], b[0], b[2]]),
    dist = (x, z, [ax, az, bx, bz]) => {
      const dx = bx - ax,
        dz = bz - az,
        t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(x - ax - dx * t, z - az - dz * t);
    },
    turnOf = (ax, az, bx, bz, x, z) => Math.sign((bx - ax) * (z - az) - (bz - az) * (x - ax));
  /** Is this pole clear of the high voltage lines, and the wire from the pole before it too? */
  const apart = (x, z, a) =>
    big.every(
      (s) =>
        (Math.abs(s[0] - x) > 900 && Math.abs(s[2] - x) > 900) ||
        (dist(x, z, s) > 16 &&
          !(
            a &&
            (dist(s[0], s[1], [a[0], a[1], x, z]) < 14 ||
              dist(s[2], s[3], [a[0], a[1], x, z]) < 14 ||
              (turnOf(...s, x, z) !== turnOf(...s, a[0], a[1]) &&
                turnOf(a[0], a[1], x, z, s[0], s[1]) !== turnOf(a[0], a[1], x, z, s[2], s[3])))
          )),
    );
  let poles = 0;
  for (const s of Object.values(subs)) {
    const f = FARMS[farmOf(s.x, s.z)];
    if (!f) continue;
    const u0 = toU(f, s.x, s.z),
      v0 = toV(f, s.x, s.z);
    let arms = 0;
    for (const [ax, dir] of [
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
    ]) {
      const c = ax ? Math.floor(u0 / BU) * BU - 2.1 : (Math.floor(v0 / BV) + 1) * BV - 2.1,
        w0 = (ax ? v0 : u0) + dir * (ax ? 64 : 58),
        P = (w) => (ax ? [toX(f, c, w), toZ(f, c, w)] : [toX(f, w, c), toZ(f, w, c)]),
        L = [];
      let w = w0;
      for (let k = 0; k < 28; k++) {
        let hit = null;
        for (const e of [0, 8, -8, 16, -16, 24, -24, 32]) {
          const [x, z] = P(w + e * dir);
          if (Math.abs(x) > 23800 || Math.abs(z) > 23800) continue;
          const q = ci(z) * NB + ci(x);
          if (busyAt(ras.busy, q) || T.slope(x, z) > 0.12 || !apart(x, z, L[L.length - 1])) continue;
          if (L.length) {
            const a = L[L.length - 1],
              l = Math.hypot(x - a[0], z - a[1]),
              sg = sagOf(l, true),
              ya = T.at(a[0], a[1]) + 17,
              yb = T.at(x, z) + 17;
            let ok = true;
            for (let i = 1; i < 12 && ok; i++) {
              const t = i / 12,
                u = a[0] + (x - a[0]) * t,
                v = a[1] + (z - a[1]) * t;
              if (ya + (yb - ya) * t - sg * 4 * t * (1 - t) - T.at(u, v) - ras.top[ci(v) * NB + ci(u)] < FREE + 0.4)
                ok = false;
            }
            if (!ok) continue;
          }
          hit = [x, z, w + e * dir];
          break;
        }
        if (!hit) break;
        L.push(hit);
        w = hit[2] + dir * (104 + 22 * hash01(k, Math.round(s.x), ax));
      }
      if (L.length < 4 || arms > 2) continue;
      arms++;
      const yaw = Math.atan2(L[1][0] - L[0][0], L[1][1] - L[0][1]);
      let prev = null;
      for (const [x, z] of L) {
        const e = [x, T.at(x, z), z, yaw, 'cty_pole'];
        put('cty_pole', x, z, e[1], yaw);
        poles++;
        if (prev) span(prev, e);
        prev = e;
      }
    }
  }
  const cables = [];
  for (const [a, b] of spans) {
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]),
      n = Math.max(1, Math.ceil(l / 210));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      cables.push({
        x: r2(a[0] + (b[0] - a[0]) * t),
        z: r2(a[2] + (b[2] - a[2]) * t),
        a: [r2(a[0]), r2(a[1]), r2(a[2]), +a[3].toFixed(4), TI[a[4]]],
        b: [r2(b[0]), r2(b[1]), r2(b[2]), +b[3].toFixed(4), TI[b[4]]],
        f: [+(i / n).toFixed(4), +((i + 1) / n).toFixed(4)],
      });
    }
  }
  log(
    `power: ${Object.keys(subs).length} substations, ${things.length - poles - heads - Object.keys(subs).length} pylons, ${poles} poles, ${spans.length} spans, ${heads} cable ends`,
  );
  return { things, cables };
}
const busyAt = (b, q) => b[q];
export { ARMS };
