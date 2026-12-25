// Guarantee against doubled road surfaces. Where the network leaves too little room (an edge shorter than the trims of its two junctions,
// two streets that run into each other at a needle angle) the outlines of two road pieces overlap. This file finds such pairs for a whole
// tile and cuts the finished triangles of a piece, so that every spot is paved exactly once:
//   - carriageway against carriageway: the more important road stays, the other one ends at its border,
//   - sidewalk against carriageway: the sidewalk gives way,      - sidewalk against sidewalk: the more important road stays.
// Cut borders that stand higher than what lies beyond them get a small kerb wall.
import { LAYER } from '../../core/constants.js';
import { M } from '../../core/matids.js';
import { triangulate } from '../../core/geo.js';
import { edgeFrame, pos, clip, area2 } from './roads.kit.js';

const { min, max, abs, hypot } = Math,
  EPS = 1e-4,
  LEVEL = 0.7; // LEVEL: roads further apart in height do not meet
const box = (P) => {
  let a = Infinity,
    b = Infinity,
    c = -Infinity,
    d = -Infinity;
  for (const p of P) {
    a = min(a, p[0]);
    b = min(b, p[1]);
    c = max(c, p[0]);
    d = max(d, p[1]);
  }
  return [a, b, c, d];
};
const apart = (a, b, e = 0) => a[0] > b[2] + e || b[0] > a[2] + e || a[1] > b[3] + e || b[1] > a[3] + e;
/** Triangle { p: 3 x [x, z, y], b: bounds, up: height of its surface above the road, bare: nothing closes its border } */
function tri(o, a, b, c, up, bare) {
  const s = area2([a, b, c]);
  if (abs(s) < 1e-5) return;
  const p = s > 0 ? [a, b, c] : [a, c, b];
  o.push({ p, b: box(p), up, bare });
}
/** Height of the plane of a triangle at (x, z). */
const plane = ({ p: [a, b, c] }, x, z) => {
  const d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]),
    u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (z - a[1])) / d,
    v = ((b[0] - a[0]) * (z - a[1]) - (x - a[0]) * (b[1] - a[1])) / d;
  return a[2] + (b[2] - a[2]) * u + (c[2] - a[2]) * v;
};
const inside = ({ p: [a, b, c], b: B }, x, z, e = 0) =>
  x > B[0] - e &&
  x < B[2] + e &&
  z > B[1] - e &&
  z < B[3] + e &&
  [
    [a, b],
    [b, c],
    [c, a],
  ].every(
    ([q, r]) =>
      ((r[0] - q[0]) * (z - q[1]) - (r[1] - q[1]) * (x - q[0])) / (hypot(r[0] - q[0], r[1] - q[1]) || 1) >= -e,
  );

const whole = (key, rank, road, walk) =>
  road.length
    ? {
        key,
        rank,
        road,
        walk,
        b: box(
          [...road, ...walk].flatMap((t) => [
            [t.b[0], t.b[1]],
            [t.b[2], t.b[3]],
          ]),
        ),
      }
    : null;
/** Outline of an edge between its trims, in the same triangles that section() draws. */
export function edgePiece(e, lod) {
  if (e.st === 'T') return null;
  const F = edgeFrame(e, lod);
  if (!F) return null;
  const h = e.w / 2,
    road = [],
    walk = [],
    bare = e.swL + e.swR > 0,
    at = (q, d) => {
      const p = pos(q, d);
      return [p[0], p[2], p[1]];
    };
  const strip = (o, d1, d0, up) => {
    for (let i = 1; i < F.S.length; i++) {
      const p = F.S[i - 1],
        q = F.S[i],
        A = at(p, d0),
        B = at(q, d0),
        C = at(q, d1),
        D = at(p, d1);
      tri(o, A, B, C, up, bare);
      tri(o, A, C, D, up, bare);
    }
  };
  strip(road, h, -h, 0);
  if (e.swL > 0) strip(walk, h + e.swL, h, LAYER.SIDEWALK);
  if (e.swR > 0) strip(walk, -h, -h - e.swR, LAYER.SIDEWALK);
  return whole('e' + e.id, [e.cls, 1, e.id], road, walk);
}
/** Outline of a junction. L: layout of core/junction.js, high(p): height of the road at a point of its outline. */
export function nodePiece(n, L, high) {
  const road = [],
    walk = [],
    add = (o, P, up) => {
      const q = P.map((p) => [p[0], p[1], p[2] ?? high(p)]);
      for (const [a, b, c] of triangulate(P)) tri(o, q[a], q[b], q[c], up, L?.walks.length > 0);
    };
  if (L && L.poly.length > 2) {
    add(road, L.poly, 0);
    for (const w of L.walks) if (w.length > 2) add(walk, w, LAYER.SIDEWALK);
  }
  for (const g of n.gore) add(road, g, 0);
  return whole('n' + n.id, [min(15, ...n.arms.map((a) => a.cls)), 0, n.id], road, walk);
}
const wins = (p, q) => {
  for (let i = 0; i < 3; i++) if (p.rank[i] !== q.rank[i]) return p.rank[i] < q.rank[i];
  return p.key < q.key;
};

/** Overlap of two triangle lists: [area, triangles of B that are hit]. */
function hits(A, B, bb) {
  let s = 0;
  const H = new Set();
  for (const a of A) {
    if (apart(a.b, bb)) continue;
    for (const b of B) {
      if (apart(a.b, b.b)) continue;
      const c = clip(
        a.p.map((p) => [p[0], p[1]]),
        b.p,
      );
      if (!c) continue;
      const x = c.reduce((t, p) => t + p[0], 0) / c.length,
        z = c.reduce((t, p) => t + p[1], 0) / c.length;
      if (abs(plane(a, x, z) - plane(b, x, z)) > LEVEL) continue;
      s += abs(area2(c)) / 2;
      H.add(b);
    }
  }
  return [s, H];
}
/** All overlaps between pieces: Map(key -> { own, road: triangles that cut its carriageway, walk: triangles that cut its sidewalks }). */
export function clashes(pieces) {
  const P = pieces.filter(Boolean).sort((p, q) => p.b[0] - q.b[0]),
    o = new Map(),
    put = (p, k, H) => {
      let c = o.get(p.key);
      if (!c) o.set(p.key, (c = { own: p, road: new Set(), walk: new Set() }));
      for (const t of H) c[k].add(t);
    };
  for (let i = 0; i < P.length; i++)
    for (let j = i + 1; j < P.length && P[j].b[0] < P[i].b[2]; j++) {
      if (apart(P[i].b, P[j].b, -0.01)) continue;
      const [w, l] = wins(P[i], P[j]) ? [P[i], P[j]] : [P[j], P[i]],
        rr = hits(l.road, w.road, w.b),
        wr = hits(l.walk, w.road, w.b),
        ww = hits(l.walk, w.walk, w.b),
        rw = hits(w.walk, l.road, l.b);
      if (rr[0] > 0.004) put(l, 'road', rr[1]);
      if (wr[0] > 0.004) put(l, 'walk', wr[1]);
      if (ww[0] > 0.004) put(l, 'walk', ww[1]);
      if (rw[0] > 0.004) put(w, 'walk', rw[1]);
    }
  for (const c of o.values()) {
    c.road = [...c.road];
    c.walk = [...c.walk];
    c.b = box(
      [...c.road, ...c.walk].flatMap((t) => [
        [t.b[0], t.b[1]],
        [t.b[2], t.b[3]],
      ]),
    );
  }
  return o;
}

/** Convex polygon (vertices [x, z, y, u, v]) minus a triangle in plan. Returns null when nothing is lost. */
function minus(P, T) {
  const o = [];
  let rest = P;
  for (let i = 0; i < 3; i++) {
    const a = T[i],
      b = T[(i + 1) % 3],
      l = hypot(b[0] - a[0], b[1] - a[1]),
      D = rest.map((p) => {
        const d = ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / l;
        return abs(d) < EPS ? 0 : d;
      });
    if (!D.some((d) => d > 0)) return null;
    if (!D.some((d) => d < 0)) continue;
    const L = [],
      R = [];
    rest.forEach((p, k) => {
      const q = rest[(k + 1) % rest.length],
        u = D[k],
        v = D[(k + 1) % rest.length];
      if (u >= 0) L.push(p);
      if (u <= 0) R.push(p);
      if (u * v < 0) {
        const t = u / (u - v),
          c = p.map((x, m) => x + (q[m] - x) * t);
        L.push(c);
        R.push(c);
      }
    });
    if (R.length > 2) o.push(R);
    rest = L;
    if (rest.length < 3) return null;
  }
  return o;
}
const size = (P) => {
  let s = 0;
  for (let i = 2; i < P.length; i++) {
    const [a, b, c] = [P[0], P[i - 1], P[i]],
      u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    s += hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
  }
  return s;
};

/** Cuts the triangles that were added to mb since index i0. C: entry of clashes(), (ox, oz): origin of the mesh. */
export function cutAway(mb, i0, C, ox, oz, lod) {
  const { pos: X, uv: U } = mb,
    n = mb.ni,
    keep = [],
    add = [],
    own = C.own,
    vert = (i) => [X[i * 3] + ox, X[i * 3 + 2] + oz, X[i * 3 + 1], U[i * 2], U[i * 2 + 1]];
  for (let i = i0; i < n; i += 3) {
    const id = [mb.idx[i], mb.idx[i + 1], mb.idx[i + 2]],
      P = id.map(vert),
      b = box(P),
      stay = () => keep.push(...id);
    if (apart(b, C.b)) {
      stay();
      continue;
    }
    const s = area2(P),
      upright = abs(s) < 0.2 * size(P),
      x = (P[0][0] + P[1][0] + P[2][0]) / 3,
      z = (P[0][1] + P[1][1] + P[2][1]) / 3,
      home = own.road.find((t) => inside(t, x, z, upright ? -0.02 : 0.002)),
      cuts = (home ? C.road : C.walk).filter((t) => !apart(b, t.b));
    if (!cuts.length) {
      stay();
      continue;
    }
    let parts = [P],
      hit = false;
    for (const t of cuts)
      parts = parts.flatMap((q) => {
        const r = minus(q, t.p);
        if (r) hit = true;
        return r || [q];
      });
    if (!hit) {
      stay();
      continue;
    }
    add.push([
      id[0],
      parts.filter((q) => size(q) > 2e-4),
      upright || s > 0 ? null : home || own.walk.find((t) => inside(t, x, z, 0.002)),
      cuts,
    ]);
  }
  mb.ni = i0;
  for (let i = 0; i < keep.length; i += 3) mb.i3(keep[i], keep[i + 1], keep[i + 2]);
  const walls = [];
  for (const [v, parts, base, cuts] of add) {
    const c = mb.col.slice(v * 4, v * 4 + 4),
      m = mb.mat4.slice(v * 4, v * 4 + 4),
      N = mb.nor.slice(v * 4, v * 4 + 3);
    mb.r = c[0];
    mb.g = c[1];
    mb.b = c[2];
    mb.a = c[3];
    mb.id = m[0];
    mb.p0 = m[1];
    mb.p1 = m[2];
    mb.seed = m[3];
    for (const P of parts) {
      const k = P.map((p) => mb.v(p[0], p[2], p[1], N[0] / 127, N[1] / 127, N[2] / 127, p[3], p[4]));
      for (let i = 2; i < k.length; i++) mb.i3(k[0], k[i - 1], k[i]);
      if (base && lod < 2) border(walls, P, base, cuts);
    }
  }
  mb.seed = 0;
  if (walls.length) {
    mb.use(0xccd4da, M.CONCRETE);
    for (const [a, b, y0, y1, z0, z1] of walls)
      mb.quad([a[0], y0, a[1]], [b[0], z0, b[1]], [b[0], z1, b[1]], [a[0], y1, a[1]]);
  }
}
/** Walls below the new border of a piece P (seen from above: clockwise in x, z). base: the triangle of the own outline it lies on. */
function border(walls, P, base, cuts) {
  const over = P[0][2] - plane(base, P[0][0], P[0][1]);
  if ((over > 0.006 && over < 0.03) || over > LAYER.SIDEWALK + 0.01) return; // paint, covers and tactile paving lie on something else
  for (let i = 0; i < P.length; i++) {
    const a = P[i],
      b = P[(i + 1) % P.length],
      dx = b[0] - a[0],
      dz = b[1] - a[1],
      l = hypot(dx, dz);
    if (l < 0.01) continue;
    const mx = (a[0] + b[0]) / 2 - (dz / l) * 0.004,
      mz = (a[1] + b[1]) / 2 + (dx / l) * 0.004,
      t = cuts.find((q) => inside(q, mx, mz));
    if (!t) continue;
    const ha = plane(t, a[0], a[1]) + t.up,
      hb = plane(t, b[0], b[1]) + t.up,
      d = (a[2] - ha + b[2] - hb) / 2,
      k = d > 0 ? 0.02 : -0.02,
      A = [a[0] + (dz / l) * k, a[1] - (dx / l) * k],
      B = [b[0] + (dz / l) * k, b[1] - (dx / l) * k]; // 2 cm behind the border, clear of kerbs that end there
    if (d > 0.004) walls.push([A, B, min(ha - 0.03, a[2]), a[2], min(hb - 0.03, b[2]), b[2]]);
    else if (d < -0.01 && t.bare && !t.up) walls.push([B, A, b[2] - 0.03, hb, a[2] - 0.03, ha]);
  }
}
