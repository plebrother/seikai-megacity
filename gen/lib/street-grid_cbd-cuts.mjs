// Cutting tools of the planned centres (grid_cbd, grid_commercial): a superblock is cut along spines (shopping streets that start at a station), then into cells, then every cell into strips and blocks.
// Lines between two sides that are not parallel turn gradually from the direction of one side to that of the other, so that blocks along curved or skewed main roads stay whole.
import { ROADS as R } from '../../core/constants.js';
import { area, bbox, closestOnLine, inPoly, offsetLine, polyLen, resample } from '../../core/geo.js';
import { chords, extent, inward, longAxis } from './street-kit.mjs';
const PI = Math.PI,
  mod = (a, m) => a - Math.round(a / m) * m;
export const centre = (p) => {
  let a = 0,
    x = 0,
    z = 0;
  const o = p[0];
  for (let i = 1; i < p.length - 1; i++) {
    const b = p[i],
      c = p[i + 1],
      w = (b[0] - o[0]) * (c[1] - o[1]) - (c[0] - o[0]) * (b[1] - o[1]);
    a += w;
    x += w * (o[0] + b[0] + c[0]);
    z += w * (o[1] + b[1] + c[1]);
  }
  return Math.abs(a) < 1e-6 ? [o[0], o[1]] : [x / (3 * a), z / (3 * a)];
};
/** Direction of the grid in a piece of land: the wished one, turned towards the outline where that differs by less than `reach`; the longest side where nothing fits. */
export function axis(p, ang, reach = 0.4) {
  let s = 0,
    c = 0,
    all = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]),
      q = mod(Math.atan2(b[1] - a[1], b[0] - a[0]) - ang, PI / 2);
    all += l;
    if (Math.abs(q) < reach) {
      s += q * l;
      c += l;
    }
  }
  if (c > all * 0.22) return ang + s / c;
  const o = longAxis(p);
  return ang + mod(o - ang, PI / 2);
}
/** Mean turn of the sides of p that look along +-n against the direction ang, or null where there is no such side. */
function skew(p, ang, sign, len) {
  const nx = -Math.sin(ang) * sign,
    nz = Math.cos(ang) * sign;
  let s = 0,
    c = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 0.5) continue;
    const m = inward(p, i),
      q = mod(Math.atan2(b[1] - a[1], b[0] - a[0]) - ang, PI);
    if (m[0] * nx + m[1] * nz < 0.86 || Math.abs(q) > 0.5) continue;
    s += q * l;
    c += l;
  }
  return c > len * 0.3 ? s / c : null;
}
/** Cuts p along the straight line A B (both on its outline). Returns [part on the side -n, part on the side +n], n = direction A to B turned by +90 degrees in (x, z). */
export function split(p, A, B) {
  const ring = [...p, p[0]],
    a = closestOnLine(ring, A[0], A[1]),
    b = closestOnLine(ring, B[0], B[1]),
    n = p.length,
    walk = (P, i, si, Q, j, sj) => {
      const o = [P];
      let k = i,
        g = 0;
      if (!(i === j && sj >= si))
        do {
          k = (k + 1) % n;
          o.push(p[k]);
        } while (k !== j && ++g < n + 2);
      o.push(Q);
      return o.filter((q, m) => {
        const r = o[(m + 1) % o.length];
        return Math.hypot(q[0] - r[0], q[1] - r[1]) > 0.4;
      });
    };
  return [walk(A, a.i % n, a.s, B, b.i % n, b.s), walk(B, b.i % n, b.s, A, a.i % n, a.s)];
}
const gateNear = (sb, p, d, used) => {
  let b = null;
  for (const g of sb.gates) {
    const q = Math.hypot(g.x - p[0], g.z - p[1]);
    if (q < d && !used?.has(g)) {
      d = q;
      b = g;
    }
  }
  return b;
};
/** The straight line through (x, z) in direction ang from outline to outline, its ends moved to near gates: { A, B } or null. */
export function across(sb, p, x, z, ang, tol = 0, used = null) {
  const dx = Math.cos(ang),
    dz = Math.sin(ang),
    C = chords(p, x, z, dx, dz);
  if (!C.length) return null;
  const c = C.find((q) => q.t0 <= 0.01 && q.t1 >= -0.01) || C.reduce((m, q) => (q.t1 - q.t0 > m.t1 - m.t0 ? q : m));
  if (c.t1 - c.t0 < 8) return null;
  let A = [x + dx * c.t0, z + dz * c.t0],
    B = [x + dx * c.t1, z + dz * c.t1];
  if (tol) {
    const l = c.t1 - c.t0,
      ok = (P, Q) => {
        const e = Math.atan2(Q[1] - P[1], Q[0] - P[0]) - ang;
        return Math.abs(mod(e, 2 * PI)) < 0.2;
      },
      t = Math.min(tol, l * 0.2),
      g = gateNear(sb, A, t, used),
      h = gateNear(sb, B, t, used);
    if (g && ok([g.x, g.z], B)) {
      A = [g.x, g.z];
      used?.add(g);
    }
    if (h && ok(A, [h.x, h.z])) {
      B = [h.x, h.z];
      used?.add(h);
    }
  }
  return { A, B };
}
/** Lines that divide p into strips along ang, about `pitch` apart: [{ A, B, f }]. sizes(k, n): relative width of strip k. */
export function rules(sb, p, ang, pitch, { sizes = () => 1, tol = 0, min = 1 } = {}) {
  const nx = -Math.sin(ang),
    nz = Math.cos(ang),
    [u0, u1] = extent(p, Math.cos(ang), Math.sin(ang)),
    a0 = skew(p, ang, 1, u1 - u0),
    a1 = skew(p, ang, -1, u1 - u0),
    lo = a0 ?? a1 ?? 0,
    hi = a1 ?? a0 ?? 0,
    c = centre(p),
    C = chords(p, c[0], c[1], nx, nz);
  if (!C.length) return [];
  const q = C.find((r) => r.t0 <= 0 && r.t1 >= 0) || C.reduce((m, r) => (r.t1 - r.t0 > m.t1 - m.t0 ? r : m)),
    D = q.t1 - q.t0,
    n = Math.max(min, Math.round(D / pitch)),
    W = Array.from({ length: n }, (_, k) => sizes(k, n)),
    sum = W.reduce((a, b) => a + b, 0),
    out = [],
    used = new Set();
  let v = 0;
  for (let k = 1; k < n; k++) {
    v += W[k - 1] / sum;
    const t = q.t0 + D * v,
      l = across(sb, p, c[0] + nx * t, c[1] + nz * t, ang + lo + (hi - lo) * v, Math.min(tol, pitch * 0.3), used);
    if (l) out.push({ ...l, f: v, k, n });
  }
  return out;
}
/** Cuts p into strips with the lines of rules(): { strips: [poly from -n to +n], lines: [kept lines] }. */
export function strips(sb, p, ang, pitch, o) {
  const L = rules(sb, p, ang, pitch, o),
    out = [],
    lines = [],
    least = (area(p) / (L.length + 1)) * 0.3;
  let rest = p;
  for (const l of L) {
    const m = [(l.A[0] + l.B[0]) / 2, (l.A[1] + l.B[1]) / 2];
    let A = l.A,
      B = l.B;
    if (rest !== p && !inPoly(rest, m[0], m[1])) continue;
    const r = [...rest, rest[0]];
    if (closestOnLine(r, A[0], A[1]).d > 1 || closestOnLine(r, B[0], B[1]).d > 1) {
      const c = across(sb, rest, m[0], m[1], Math.atan2(B[1] - A[1], B[0] - A[0]));
      if (!c) continue;
      A = c.A;
      B = c.B;
    }
    const [lw, hg] = split(rest, A, B);
    if (lw.length < 3 || hg.length < 3 || area(lw) < least || area(hg) < least) continue;
    out.push(lw);
    lines.push({ ...l, A, B });
    rest = hg;
  }
  out.push(rest);
  return { strips: out, lines };
}
/** Strips along ang and cross streets between them. o: { tv: depth of the strips, tu: distance of the cross streets, long(k, n), cross(j, n) -> spec of a line, through: share of the cross streets that run straight on, drop: share left out, shift: [m0, m1], tol }.
 *  A spec is a line without points, null = no street (the blocks stay cut). Returns the blocks; the lines go to out. */
export function grid(sb, p, ang, o, out) {
  const { rng } = sb,
    sz = o.jitter ?? 0.1,
    size = () => 1 + rng.f(-sz, sz),
    S = strips(sb, p, ang, o.tv, { sizes: o.sizes || size, tol: o.tol ?? 26, min: o.min }),
    X = rules(sb, p, ang + PI / 2, o.tu, { sizes: size, tol: o.tol ?? 26 }),
    [sh0, sh1] = o.shift || [15, 26],
    put = (l, s) => {
      if (s) out.push({ ...s, pts: s.back ? [l.B, l.A] : [l.A, l.B] });
    };
  for (const l of S.lines) put(l, o.long(l.k, l.n));
  let P = S.strips.map((q) => [q]);
  const main = X.length ? Math.floor(X.length / 2) : -1;
  X.forEach((x, j) => {
    const spec = o.cross(j, X.length),
      a = Math.atan2(x.B[1] - x.A[1], x.B[0] - x.A[0]),
      nx = -Math.sin(a),
      nz = Math.cos(a);
    let run = null;
    const end = () => {
      if (run) put(run, spec);
      run = null;
    };
    P = P.map((cells, i) => {
      const free = j !== main && !o.through1,
        drop = free && rng.chance(o.drop ?? 0.1),
        off = !free || rng.chance(o.through ?? 0.5) ? 0 : rng.f(sh0, sh1) * rng.sign();
      if (drop && P.length > 1) {
        end();
        return cells;
      }
      const next = [];
      let hit = null;
      for (const c of cells) {
        let r = null;
        if (!hit) {
          const C = chords(c, x.A[0] + nx * off, x.A[1] + nz * off, Math.cos(a), Math.sin(a));
          if (C.length) {
            const q = C.reduce((m, r2) => (r2.t1 - r2.t0 > m.t1 - m.t0 ? r2 : m)),
              at = (t) => [x.A[0] + nx * off + Math.cos(a) * t, x.A[1] + nz * off + Math.sin(a) * t],
              A = at(q.t0),
              B = at(q.t1);
            if (q.t1 - q.t0 > 12) {
              const s = split(c, A, B),
                least = o.tu * o.tv * 0.2;
              if (s[0].length > 2 && s[1].length > 2 && area(s[0]) > least && area(s[1]) > least) {
                r = s;
                hit = { A, B, off };
              }
            }
          }
        }
        if (r) next.push(...r);
        else next.push(c);
      }
      if (hit) {
        if (run && run.off === hit.off && Math.hypot(run.A[0] - hit.B[0], run.A[1] - hit.B[1]) < 2) run.A = hit.A;
        else if (run && run.off === hit.off && Math.hypot(run.B[0] - hit.A[0], run.B[1] - hit.A[1]) < 2) run.B = hit.B;
        else {
          end();
          run = hit;
        }
      } else end();
      return next;
    });
    end();
  });
  // land that the lines missed (bent or pointed pieces) is cut once more in its own direction
  const lv = o.level || 0;
  return lv > 1
    ? P.flat()
    : P.flat().flatMap((q) =>
        area(q) > o.tu * o.tv * 2.3
          ? grid(sb, q, lay(q, axis(q, ang), o.tu, o.tv), { ...o, level: lv + 1, sizes: null, main: null }, out)
          : [q],
      );
}
/** Cuts the pieces along a line { x, z, ang, spec, tol } where it leaves enough land on both sides; from, to: reach in metres along ang (for lines that end inside the land). */
export function spine(sb, pieces, s, out, least = 3000) {
  const next = [];
  let used = false;
  for (const p of pieces) {
    const l = across(sb, p, s.x, s.z, s.ang, s.tol ?? 34),
      dx = Math.cos(s.ang),
      dz = Math.sin(s.ang),
      t = (q) => (q[0] - s.x) * dx + (q[1] - s.z) * dz,
      len = l ? t(l.B) - t(l.A) : 0;
    if (!l || Math.min(t(l.B), s.to ?? 1e9) - Math.max(t(l.A), s.from ?? -1e9) < len * 0.55) {
      next.push(p);
      continue;
    }
    const q = split(p, l.A, l.B);
    if (q.some((r) => r.length < 3 || area(r) < least || area(r) / len < 24)) {
      next.push(p);
      continue;
    }
    next.push(...q);
    used = true;
    if (s.spec) out.push({ ...s.spec, pts: [l.A, l.B] });
  }
  return { pieces: next, used };
}
/** Halves pieces until they are smaller than max (m2) and no longer bent: local main streets. spec(area) -> line. */
export function cells(sb, pieces, max, ang, spec, out) {
  const Q = [...pieces],
    done = [];
  let g = 0;
  while (Q.length && g++ < 200) {
    const p = Q.pop(),
      A = area(p);
    const a = axis(p, ang),
      [u0, u1] = extent(p, Math.cos(a), Math.sin(a)),
      [v0, v1] = extent(p, -Math.sin(a), Math.cos(a)),
      bent = A > max * 0.22 && A < (u1 - u0) * (v1 - v0) * 0.6;
    if (A < max && !bent) {
      done.push(p);
      continue;
    }
    const along = u1 - u0 > (v1 - v0) * sb.rng.f(0.8, 1.2),
      k = along ? u1 - u0 : v1 - v0,
      S = strips(sb, p, along ? a + PI / 2 : a, k / (A > max * 2.6 ? 3 : 2), {
        sizes: () => sb.rng.f(0.84, 1.16),
        tol: 40,
        min: 2,
      });
    if (S.strips.length < 2) {
      done.push(p);
      continue;
    }
    for (const l of S.lines) out.push({ ...spec(A), pts: [l.A, l.B] });
    Q.push(...S.strips);
  }
  done.push(...Q);
  return done;
}
/** Cuts the land along streams (no street: the kernel puts one on each bank) and adds a bridge every 180 to 260 m. */
export function banks(sb, out, spec) {
  let P = [sb.poly];
  for (const c of sb.canals) {
    const L = c.pts;
    let run = [];
    const runs = [];
    for (const q of L) {
      if (sb.inside(q[0], q[1])) run.push(q);
      else {
        if (run.length > 1) runs.push(run);
        run = [];
      }
    }
    if (run.length > 1) runs.push(run);
    for (const r of runs) {
      greenEdge(sb, r, c.half, out, spec);
      P = P.flatMap((p) => cutLine(p, r));
      let s = sb.rng.f(60, 120),
        acc = 0;
      for (let i = 1; i < r.length; i++) {
        const a = r[i - 1],
          b = r[i],
          l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        while (acc + l > s) {
          const t = (s - acc) / l,
            x = a[0] + (b[0] - a[0]) * t,
            z = a[1] + (b[1] - a[1]) * t,
            nx = -(b[1] - a[1]) / l,
            nz = (b[0] - a[0]) / l,
            h = c.half + 11;
          if (sb.inside(x + nx * h * 1.6, z + nz * h * 1.6) && sb.inside(x - nx * h * 1.6, z - nz * h * 1.6)) {
            out.push({
              ...spec,
              pts: [
                [x - nx * h, z - nz * h],
                [x + nx * h, z + nz * h],
              ],
            });
            s += sb.rng.f(180, 260);
          } else s += 30;
        }
        acc += l;
      }
    }
  }
  return P;
}
/** A stream inside a green strip (land where no street may run): a street along the edge of the green on both sides. */
function greenEdge(sb, r, half, out, spec) {
  const L = resample(r, 14);
  for (const k of [1, -1]) {
    const D = L.map((p, i) => {
      const a = L[Math.max(0, i - 1)],
        b = L[Math.min(L.length - 1, i + 1)],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
        nx = (-(b[1] - a[1]) / l) * k,
        nz = ((b[0] - a[0]) / l) * k;
      let d = half + 4;
      while (d < 96 && !(sb.ok(p[0] + nx * d, p[1] + nz * d) && sb.ok(p[0] + nx * (d + 6), p[1] + nz * (d + 6))))
        d += 3;
      return { d: d + 8, nx, nz, p };
    });
    if (D.filter((q) => q.d > half + 22).length < D.length * 0.6) continue;
    let run = [];
    const end = () => {
      if (run.length > 5) out.push({ ...spec, pts: run, pr: 40 });
      run = [];
    };
    D.forEach((q, i) => {
      let m = 0;
      for (let j = Math.max(0, i - 3); j <= Math.min(D.length - 1, i + 3); j++)
        m = Math.max(m, Math.min(D[j].d, q.d + 25));
      q.m = m;
    });
    D.forEach((q, i) => {
      let t = 0,
        n = 0;
      for (let j = Math.max(0, i - 3); j <= Math.min(D.length - 1, i + 3); j++) {
        t += D[j].m;
        n++;
      }
      const x = q.p[0] + q.nx * (t / n),
        z = q.p[1] + q.nz * (t / n);
      if (q.d < 98 && sb.inside(x, z) && sb.ok(x, z)) run.push([x, z]);
      else end();
    });
    end();
  }
}
/** Cuts a polygon with a line of many points that crosses it from side to side. */
function cutLine(p, L) {
  const a = L[0],
    b = L[L.length - 1],
    ring = [...p, p[0]],
    ca = closestOnLine(ring, a[0], a[1]),
    cb = closestOnLine(ring, b[0], b[1]);
  if (!inPoly(p, L[L.length >> 1][0], L[L.length >> 1][1]) || ca.d > 60 || cb.d > 60) return [p];
  const A = [ca.x, ca.z],
    B = [cb.x, cb.z],
    q = split(p, A, B);
  if (q.some((r) => r.length < 3)) return [p];
  const mid = L.slice(1, -1); // split() ends its parts at B and at A: the points of the line go behind them
  const one = [...q[0], ...mid.slice().reverse()],
    two = [...q[1], ...mid];
  return [one, two].filter((r) => r.length > 2 && area(r) > 1500);
}
/** Middle line of a block along its long side: { A, B, len, depth }. */
export function middle(sb, p) {
  const a = longAxis(p),
    c = centre(p);
  if (!inPoly(p, c[0], c[1])) return null;
  const l = across(sb, p, c[0], c[1], a);
  if (!l) return null;
  const C = chords(p, c[0], c[1], -Math.sin(a), Math.cos(a)),
    q = C.find((r) => r.t0 <= 0 && r.t1 >= 0);
  return { ...l, ang: a, c, len: Math.hypot(l.B[0] - l.A[0], l.B[1] - l.A[1]), depth: q ? q.t1 - q.t0 : 0 };
}

// ---- kinds of streets
export const S = {
  street: (w = 6, sw = 2, o = {}) => ({ cls: R.STREET, w, sw, ...o }),
  collector: (o = {}) => ({ cls: R.COLLECTOR, ...o }),
  lane: (w = 5, k = 0, o = {}) => ({ cls: R.LANE, w, ...(w < 5.3 ? { lf: 1, lb: 0, back: k % 2 === 1 } : {}), ...o }),
  alley: (w = 3, o = {}) => ({ cls: R.ALLEY, w, ...o }),
  walk: (w = 5, kind, o = {}) => ({ cls: R.PEDESTRIAN, w, ...o, x: { ...(kind ? { kind } : {}), ...(o.x || {}) } }),
};
// ---- stations near the planned centres: [x, z, rank (1 metro, 2 monorail, 3 railway)], from build/rail.json
export const STATIONS = [
  [-10841, 28, 3],
  [-11020, -1000, 3],
  [-8091, -6491, 3],
  [-7239, -7156, 3],
  [-2203, -6492, 3],
  [-409, 1520, 3],
  [-745, 2550, 3],
  [-745, 4300, 3],
  [-745, 5500, 3],
  [-745, 6600, 3],
  [-745, 7553, 3],
  [-1950, 8481, 3],
  [-5499, 8226, 3],
  [-7099, 7627, 3],
  [4695, -12576, 3],
  [-1326, 2459, 3],
  [-11021, -609, 3],
  [-850, 2441, 3],
  [17956, 10198, 3],
  [-11215, 62, 3],
  [-6466, -8073, 3],
  [-1323, 9070, 2],
  [-99, 9695, 2],
  [-4346, 8908, 2],
  [-5701, 8805, 2],
  [17153, 9448, 2],
  [17630, 10328, 2],
  [17644, 11477, 2],
  [-4900, 5032, 1],
  [-4049, 5321, 1],
  [-3297, 5902, 1],
  [-1738, 6713, 1],
  [-187, 5917, 1],
  [104, 4701, 1],
  [-402, 2832, 1],
  [-282, 1842, 1],
  [-12251, -1102, 1],
  [-10119, -632, 1],
  [-1538, 3696, 1],
  [-1322, 4900, 1],
  [-978, 6391, 1],
  [-1607, 6626, 1],
  [-3460, 5901, 1],
  [-4650, 5441, 1],
  [-2526, 3275, 1],
  [-1788, 4043, 1],
  [-853, 4367, 1],
  [17900, 10358, 1],
  [-4654, 4287, 1],
  [-4546, 5312, 1],
  [-3842, 6320, 1],
  [-1447, 8517, 1],
  [-11128, 522, 1],
  [-11651, -741, 1],
  [-11465, -1752, 1],
  [-550, 2274, 1],
  [-783, 9043, 1],
  [-1700, 8534, 1],
  [-3862, 7006, 1],
  [-4807, 6443, 1],
  [-5753, 5881, 1],
  [-7349, 7465, 1],
  [-6284, 7639, 1],
  [-5213, 7736, 1],
  [-4139, 7698, 1],
  [-1509, 7174, 1],
  [-55, 5835, 1],
];
/** Stations within d metres of the outline of the superblock (or inside), nearest first: { x, z, rank, d, at: nearest point of the outline }. */
export function stations(sb, d = 240) {
  const b = sb.box,
    ring = [...sb.poly, sb.poly[0]],
    o = [];
  for (const [x, z, rank] of STATIONS) {
    if (x < b.x0 - d || x > b.x1 + d || z < b.z0 - d || z > b.z1 + d) continue;
    const c = closestOnLine(ring, x, z),
      in_ = sb.inside(x, z);
    if (in_ || c.d < d) o.push({ x, z, rank, d: in_ ? 0 : c.d, at: in_ ? [x, z] : [c.x, c.z] });
  }
  return o.sort((p, q) => q.rank - p.rank || p.d - q.d);
}
/** A street drawn by hand through several superblocks: its part inside sb as { x, z, ang } for spine(), or null. */
export function route(sb, pts, least = 90) {
  const o = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      b = pts[i],
      n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10);
    for (let k = 0; k < n; k++) {
      const x = a[0] + ((b[0] - a[0]) * k) / n,
        z = a[1] + ((b[1] - a[1]) * k) / n;
      if (sb.inside(x, z)) o.push([x, z]);
    }
  }
  if (o.length * 10 < least) return null;
  const a = o[0],
    b = o[o.length - 1],
    m = o[o.length >> 1];
  return { x: m[0], z: m[1], ang: Math.atan2(b[1] - a[1], b[0] - a[0]) };
}
/** Which way the strips run: along the axis a or across it. dir: 0 / 1 = wish of the district, null = what fits the piece best. */
export function lay(p, a, tu, tv, dir = null) {
  if (dir !== null) return a + (dir * PI) / 2;
  const [u0, u1] = extent(p, Math.cos(a), Math.sin(a)),
    [v0, v1] = extent(p, -Math.sin(a), Math.cos(a)),
    e = (l, t) => {
      const n = Math.max(1, Math.round(l / t));
      return Math.abs(Math.log(l / n / t));
    },
    L = u1 - u0,
    M = v1 - v0;
  return e(L, tu) + e(M, tv) <= e(M, tu) + e(L, tv) ? a : a + PI / 2;
}
export const nearest = (L, x, z, f) => {
  let b = null,
    d = 1e9;
  for (const p of L) {
    const c = centre(p),
      q = f(p, c);
    if (q === false) continue;
    const e = Math.hypot(c[0] - x, c[1] - z);
    if (e < d) {
      d = e;
      b = { p, c, d: e };
    }
  }
  return b;
};

// ---- lots
/** Keeps a rectangle of a block free of lots: { x, z, yaw, w, d }. */
export function keep(b, q) {
  (b.obs ||= []).push(q);
  b.solid(q);
}
/** Keeps the strip along a side from arc a to e free, d metres deep. */
export function forecourt(b, side, d, a = 0, e = side.L) {
  const s = b.strip(side, a, e, 400);
  if (!s) return;
  keep(b, {
    x: s.x0 + (s.ux * s.w) / 2 + (s.nx * d) / 2,
    z: s.z0 + (s.uz * s.w) / 2 + (s.nz * d) / 2,
    yaw: Math.atan2(-s.nx, -s.nz),
    w: s.w,
    d,
  });
}
/** The corner between two streets that people see first: { side, a, e } = stretch of `m` metres of a side at that corner, or null. */
export function cornerOf(b, m) {
  let best = null;
  for (const s of b.sides) {
    if (!s.open || !s.next?.open || s.L < m * 1.6 || s.next.L < m * 1.6) continue;
    const v =
      Math.min(s.weight / s.L, s.next.weight / s.next.L) + 0.3 * Math.max(s.weight / s.L, s.next.weight / s.next.L);
    if (!best || v > best.v) best = { v, side: s, a: s.L - m, e: s.L };
  }
  return best;
}
/** n large buildings side by side on the best street, `inset` metres behind the line, `gap` metres between them; two rows where the block is deep enough for that (rows = 2). Returns the number built. */
export function towers(
  b,
  {
    n = 1,
    rows = 1,
    inset = 4,
    gap = 8,
    back = 3,
    wmax = 92,
    dmax = 76,
    wmin = 20,
    dmin = 18,
    zone = b.zone,
    vary = 0.14,
    on = () => ({}),
  },
) {
  const S0 = b.sides.filter((s) => s.open && s.L > wmin + 6).sort((p, q) => q.weight - p.weight);
  if (!S0.length) return 0;
  let made = 0;
  const { rng } = b,
    list = [S0[0]];
  if (rows > 1) {
    const s0 = S0[0],
      opp = b.sides
        .filter((s) => s.open && s !== s0 && s !== s0.prev && s !== s0.next && s.L > wmin + 6)
        .sort((p, q) => q.L - p.L)[0];
    if (opp) list.push(opp);
  }
  for (const s of list)
    for (const g of b.gaps(s, dmin + inset, wmin, 3)) {
      const m0 = g[0] + (g[0] < 1 ? inset * 0.6 : gap / 2),
        m1 = g[1] - (g[1] > s.L - 1 ? inset * 0.6 : gap / 2),
        L = m1 - m0;
      if (L < wmin) continue;
      let k = Math.max(1, Math.min(n, Math.floor((L + gap) / (wmin + gap))));
      while ((L - gap * (k - 1)) / k > wmax) k++;
      const W = Array.from({ length: k }, () => rng.f(1 - vary, 1 + vary)),
        sum = W.reduce((p, q) => p + q, 0);
      let a = m0;
      for (let i = 0; i < k; i++) {
        const w = ((L - gap * (k - 1)) * W[i]) / sum,
          st = b.strip(s, a, a + w, 260);
        if (st) {
          const f = st.free,
            half = list.length > 1 ? f > (dmin + inset) * 2 + gap : false,
            ins = inset * rng.f(0.7, 1.3),
            d = Math.min(dmax + ins, half && s === list[0] ? (f - gap) * rng.f(0.46, 0.56) : f - back);
          if (
            d - ins >= dmin &&
            !b.crowded(st, d) &&
            b.putStrip(st, d, {
              side: s,
              a,
              b: a + w,
              inset: ins,
              flags: b.corner(s, a, a + w),
              zone,
              tab: zone,
              fixed: 1,
              maxFront: 5,
              maxDrop: 10,
              ...on(i),
            })
          )
            made++;
        }
        a += w + gap;
      }
    }
  return made;
}
/** Streets along landmark pads, parks, yards and the banks of canals (instead of those of the kernel, noEdge): far enough out where the raster of the closed zone reaches over the outline, none where a main road runs beside it. */
export function edges(sb, spec, out) {
  const roads = sb.sides.filter((s) => s.t === 'road'),
    hw = spec.w / 2 + spec.sw,
    free = (P, i) => {
      const p = P[i];
      if (!sb.inside(p[0], p[1])) return false;
      const q = P[Math.min(P.length - 1, i + 1)],
        o = P[Math.max(0, i - 1)],
        h = Math.hypot(q[0] - o[0], q[1] - o[1]) || 1;
      for (const s of roads) {
        const c = closestOnLine(s.pts, p[0], p[1]);
        if (c.d > 34) continue;
        const u = s.pts[c.i],
          v = s.pts[c.i + 1] || u,
          m = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1;
        if (Math.abs((q[0] - o[0]) * (v[0] - u[0]) + (q[1] - o[1]) * (v[1] - u[1])) / (h * m) > 0.8) return false;
      }
      return true;
    };
  const put = (P, pr) => {
    let run = [];
    const end = () => {
      if (polyLen(run) > 34) {
        for (const k of [0, 1]) {
          const p = k ? run[run.length - 1] : run[0];
          let b = null;
          for (const s of roads) {
            if (!s.open) continue;
            const c = closestOnLine(s.pts, p[0], p[1]);
            if (c.d > 3 && c.d < 46 && (!b || c.d < b.d)) b = c;
          }
          if (b) k ? run.push([b.x, b.z]) : run.unshift([b.x, b.z]);
        }
        out.push({ ...spec, pts: run, pr });
      }
      run = [];
    };
    P.forEach((p, i) => {
      if (free(P, i)) run.push(p);
      else end();
    });
    end();
  };
  for (const s of sb.sides) {
    if (s.t === 'road' || s.t === 'border' || polyLen(s.pts) < 50) continue;
    const P = resample(s.pts, 14);
    let L = null;
    for (let d = hw + 2; d < 30; d += 3.5) {
      const q = offsetLine(P, -d),
        n = q.filter((p) => sb.inside(p[0], p[1])),
        m = resample(q, 5).filter((p) => sb.inside(p[0], p[1]));
      s.off = d;
      L = q;
      if (!n.length || m.filter((p) => !sb.ok(p[0], p[1])).length < m.length * 0.004) break;
    }
    put(L, 40);
  }
  for (const c of sb.canals) for (const k of [1, -1]) put(offsetLine(c.pts, k * (c.half + hw + 0.5)), 45);
}
/** After edges(), with endSnap 5. Takes streets back to the street along landmark pads, parks and yards: no stubs behind it, no second street close beside it. */
export function tidy(sb, lines) {
  const E = sb.sides.filter((s) => s.t !== 'road' && s.t !== 'border' && polyLen(s.pts) > 50);
  if (!E.length) return lines;
  const B = E.map((s) => {
      const b = bbox(s.pts);
      return { x0: b.x0 - 48, z0: b.z0 - 48, x1: b.x1 + 48, z1: b.z1 + 48 };
    }),
    out = [],
    gone = [];
  for (const l of lines) {
    const a = bbox(l.pts),
      near = E.filter((s, i) => a.x0 < B[i].x1 && a.x1 > B[i].x0 && a.z0 < B[i].z1 && a.z1 > B[i].z0);
    if (!near.length) {
      out.push(l);
      continue;
    }
    const L = polyLen(l.pts),
      n = Math.max(1, Math.ceil(L / 3)),
      P = resample(l.pts, L / n),
      last = P.length - 1;
    const bad = P.map((p, i) => {
      if (!sb.inside(p[0], p[1]) && i > 1 && i < last - 1) return true;
      const q = P[Math.min(last, i + 1)],
        o = P[Math.max(0, i - 1)],
        h = Math.hypot(q[0] - o[0], q[1] - o[1]) || 1;
      for (const s of near) {
        const c = closestOnLine(s.pts, p[0], p[1]);
        if (c.d < (s.off || 7) + 0.6) return true;
        if (c.d < (s.off || 7) + 23) {
          const u = s.pts[c.i],
            v = s.pts[c.i + 1] || u,
            m = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1;
          if (Math.abs((q[0] - o[0]) * (v[0] - u[0]) + (q[1] - o[1]) * (v[1] - u[1])) / (h * m) > 0.86) {
            gone.push(p);
            return true;
          }
        }
      }
      return false;
    });
    if (!bad.includes(true)) {
      out.push(l);
      continue;
    }
    let run = [];
    const end = () => {
      if (run.length > 6) out.push({ ...l, pts: run });
      run = [];
    };
    P.forEach((p, i) => {
      if (bad[i]) end();
      else run.push(p);
    });
    end();
  }
  // streets that ended on a piece taken away go on to the edge
  if (gone.length)
    for (const l of out)
      for (const k of [0, 1]) {
        const p = k ? l.pts[l.pts.length - 1] : l.pts[0],
          q = k ? l.pts[l.pts.length - 2] : l.pts[1];
        if (!gone.some((g) => Math.abs(g[0] - p[0]) < 3 && Math.abs(g[1] - p[1]) < 3)) continue;
        const h = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1,
          dx = (p[0] - q[0]) / h,
          dz = (p[1] - q[1]) / h;
        for (let t = 2; t < 40; t += 2) {
          const x = p[0] + dx * t,
            z = p[1] + dz * t;
          if (E.some((s) => closestOnLine(s.pts, x, z).d < (s.off || 7) + 1)) {
            l.pts = k ? [...l.pts, [x, z]] : [[x, z], ...l.pts];
            break;
          }
        }
      }
  return out;
}
/** 东, 西, 南, 北 before the name of a street in the outer superblocks of a district, so that two streets far apart do not share a name. */
export function quarter(sb) {
  const c = centre(sb.poly),
    x = c[0] - (sb.d?.x ?? c[0]),
    z = c[1] - (sb.d?.z ?? c[1]);
  return Math.hypot(x, z) < (sb.d?.r ?? 800) * 0.38
    ? ''
    : Math.abs(x) > Math.abs(z)
      ? x > 0
        ? '东'
        : '西'
      : z > 0
        ? '南'
        : '北';
}
