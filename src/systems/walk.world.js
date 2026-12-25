// Questions about the city asked by the camera, the walker and the tours: what is under, above and around a point.
//   worldOf(app)            one shared instance
//   .floor(x, z)            ground or water surface                    .water(x, z)  water level or null
//   .top(x, z, r)           highest roof within r metres (far city boxes and landmarks), -1e9 where nothing stands
//   .inside(x, y, z, m)     roof height of the building that contains the point (m = margin), or null
//   .ray(o, d, max)         first thing hit from o along the unit vector d: { x, y, z, dist, kind: 'ground' | 'water' | 'roof' }
//   .need(x, z, r)          loads the tile files around a place (roads, lots, exact heights)
//   .floors(x, z, out)      every surface a person can stand on there      .walls / .blocks   what stops a person
//   .landing(x, z, yaw)     nearest sidewalk or pedestrian street     .around(x, z)  asks a worker for the walls and floors of the lots near a walker
// Roads and exact heights come from the tile files, so a walker never depends on what is being streamed; building blocks and walkable decks
// come from the streamed cells; landmarks are read from their own triangles.
import { TILE, TILES, LAYER, ROADS as R, TILE_HB, ZONE_LIST, unpackInfo } from '../../core/constants.js';
import { HeightField } from '../../core/heightfield.js';
import { decodePack } from '../../core/pack.js';
import { inPoly } from '../../core/geo.js';
import { openGround, groundAt } from '../../core/ground.js';
import { junctionLayout } from '../../core/junction.js';
const { floor, min, max, abs, hypot, sqrt, sin, cos } = Math,
  NONE = -1e9,
  key = (i, j) => (i + 4096) * 16384 + j + 4096;
export const worldOf = (app) => (app.walkWorld ||= new WalkWorld(app));

/** Distance in plan from a point to an oriented box (centre, cos and sin of its yaw, half sizes). */
const boxDist = (dx, dz, c, s, hx, hz) => {
  const u = max(0, abs(dx * c - dz * s) - hx),
    v = max(0, abs(dx * s + dz * c) - hz);
  return u || v ? sqrt(u * u + v * v) : 0;
};
/** Entry distance of a ray into an upright oriented box, or -1. */
function rayBox(ox, oy, oz, dx, dy, dz, x, z, c, s, hx, hz, y0, y1) {
  const px = ox - x,
    pz = oz - z,
    a = px * c - pz * s,
    b = px * s + pz * c,
    da = dx * c - dz * s,
    db = dx * s + dz * c;
  let t0 = 0,
    t1 = Infinity;
  for (const [p, d, lo, hi] of [
    [a, da, -hx, hx],
    [b, db, -hz, hz],
    [oy, dy, y0, y1],
  ]) {
    if (abs(d) < 1e-9) {
      if (p < lo || p > hi) return -1;
      continue;
    }
    const u = (lo - p) / d,
      v = (hi - p) / d;
    t0 = max(t0, min(u, v));
    t1 = min(t1, max(u, v));
    if (t0 > t1) return -1;
  }
  return t0;
}

// ---------------------------------------------------------------- the whole city as boxes (data/far.skt)
const CH = 2000,
  NC = 24,
  FC = 50,
  PAD = 5,
  W = CH / FC + 2 * PAD,
  KEEP = 40;
/** Buildings of the far city, indexed chunk by chunk when a place is first asked for. Box: x, z, cos, sin, half w, half d, y0, y1. */
class FarBoxes {
  constructor(app) {
    this.app = app;
    this.src = null;
    this.c = new Map();
    this.tried = false;
  }
  /** Raw arrays: from the farcity system (nothing is stored twice) or from the file. */
  source() {
    if (this.src) return this.src;
    const f = this.app.farcity,
      put = (cx, cz, p, s, y1) => {
        if (p?.length && s?.length) this.src.set(cz * NC + cx, { p, s, y1, n: p.length / 4 });
      };
    const all = (d) => {
      this.src = new Map();
      for (const h of d.meta.chunks)
        put(
          h.cx,
          h.cz,
          d.arrays.p.subarray(h.start * 4, (h.start + h.n) * 4),
          d.arrays.s.subarray(h.start * 4, (h.start + h.n) * 4),
          h.y1,
        );
    };
    if (f?.data?.arrays?.p && f.data.arrays.s && f.data.meta?.chunks) {
      all(f.data);
      return this.src;
    }
    const o = (f?.group?.children || []).filter(
      (m) =>
        m.geometry?.attributes?.aP?.array?.length &&
        m.geometry.attributes.aS?.array?.length === m.geometry.attributes.aP.array.length,
    );
    if (o.length) {
      this.src = new Map();
      for (const m of o) {
        const cx = Math.round((m.position.x + 24000) / CH),
          cz = Math.round((m.position.z + 24000) / CH),
          g = m.geometry;
        put(cx, cz, g.attributes.aP.array, g.attributes.aS.array, g.boundingBox?.max.y ?? 700);
      }
      return this.src;
    }
    if (!this.tried) {
      this.tried = true;
      this.ready = this.app
        .pack('far.skt')
        .then((d) => all({ meta: d.meta, arrays: { p: d.arrays.p.slice(), s: d.arrays.s.slice() } }))
        .catch((e) => console.warn('[walk] far city boxes missing', e.message));
    }
    return null;
  }
  async load() {
    if (!this.source()) await this.ready;
  }
  chunk(cx, cz) {
    if (cx < 0 || cz < 0 || cx >= NC || cz >= NC) return null;
    const S = this.source();
    if (!S) return null;
    const k = cz * NC + cx,
      q = S.get(k);
    if (!q) return null;
    let c = this.c.get(k);
    if (c) return c;
    const n = q.n,
      B = new Float32Array(n * 8),
      ox = cx * CH - 24000,
      oz = cz * CH - 24000,
      cnt = new Uint32Array(W * W + 1),
      R4 = new Int16Array(n * 4),
      top = new Float32Array(W * W).fill(NONE);
    for (let i = 0; i < n; i++) {
      const o = i * 4,
        b = i * 8,
        x = ox + (q.p[o] / 65535) * CH,
        z = oz + (q.p[o + 1] / 65535) * CH,
        y0 = q.p[o + 2] * 0.05 - 100,
        y1 = y0 + q.p[o + 3] * 0.01,
        hx = (q.s[o] / 255) ** 2 * 200,
        hz = (q.s[o + 1] / 255) ** 2 * 200,
        a = (q.s[o + 2] / 256) * 6.283185307,
        c1 = cos(a),
        s1 = sin(a),
        ex = abs(c1) * hx + abs(s1) * hz,
        ez = abs(s1) * hx + abs(c1) * hz;
      B[b] = x;
      B[b + 1] = z;
      B[b + 2] = c1;
      B[b + 3] = s1;
      B[b + 4] = hx;
      B[b + 5] = hz;
      B[b + 6] = y0;
      B[b + 7] = y1;
      const cl = (v) => max(0, min(W - 1, floor(v / FC) + PAD)),
        i0 = cl(x - ex - ox),
        i1 = cl(x + ex - ox),
        j0 = cl(z - ez - oz),
        j1 = cl(z + ez - oz);
      R4[o] = i0;
      R4[o + 1] = i1;
      R4[o + 2] = j0;
      R4[o + 3] = j1;
      for (let j = j0; j <= j1; j++)
        for (let u = i0; u <= i1; u++) {
          cnt[j * W + u + 1]++;
          if (y1 > top[j * W + u]) top[j * W + u] = y1;
        }
    }
    for (let i = 0; i < W * W; i++) cnt[i + 1] += cnt[i];
    const at = cnt.slice(),
      L = new Uint32Array(cnt[W * W]);
    for (let i = 0; i < n; i++)
      for (let j = R4[i * 4 + 2]; j <= R4[i * 4 + 3]; j++)
        for (let u = R4[i * 4]; u <= R4[i * 4 + 1]; u++) L[at[j * W + u]++] = i;
    c = { B, L, cnt, top, ox, oz, y1: q.y1 };
    this.c.set(k, c);
    if (this.c.size > KEEP) this.c.delete(this.c.keys().next().value);
    return c;
  }
  /** cb(B, offset) for the boxes near a place; boxes may come twice. cb returning true stops. */
  each(x, z, r, cb) {
    const a = floor((x - r - 250 + 24000) / CH),
      b = floor((x + r + 250 + 24000) / CH),
      c = floor((z - r - 250 + 24000) / CH),
      d = floor((z + r + 250 + 24000) / CH);
    for (let cz = c; cz <= d; cz++)
      for (let cx = a; cx <= b; cx++) {
        const q = this.chunk(cx, cz);
        if (!q) continue;
        const i0 = max(0, floor((x - r - q.ox) / FC) + PAD),
          i1 = min(W - 1, floor((x + r - q.ox) / FC) + PAD),
          j0 = max(0, floor((z - r - q.oz) / FC) + PAD),
          j1 = min(W - 1, floor((z + r - q.oz) / FC) + PAD);
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++)
            for (let k = q.cnt[j * W + i]; k < q.cnt[j * W + i + 1]; k++) if (cb(q.B, q.L[k] * 8) === true) return;
      }
  }
  top(x, z, r) {
    let h = NONE;
    this.each(x, z, r, (B, o) => {
      if (B[o + 7] > h && boxDist(x - B[o], z - B[o + 1], B[o + 2], B[o + 3], B[o + 4], B[o + 5]) <= r) h = B[o + 7];
    });
    return h;
  }
  inside(x, y, z, m) {
    let h = NONE;
    this.each(x, z, m, (B, o) => {
      if (
        y < B[o + 7] + m &&
        y > B[o + 6] - m &&
        B[o + 7] > h &&
        boxDist(x - B[o], z - B[o + 1], B[o + 2], B[o + 3], B[o + 4], B[o + 5]) <= m
      )
        h = B[o + 7];
    });
    return h > NONE ? h : null;
  }
  /** Distance to the first building along a ray, or Infinity. Walks through the 50 m cells it crosses. */
  ray(o, d, lim) {
    const l = hypot(d.x, d.z);
    if (l < 1e-6) {
      const h = this.top(o.x, o.z, 0);
      return d.y < 0 && h < o.y && h > NONE ? o.y - h : Infinity;
    }
    let t = 0,
      best = Infinity;
    const n = Math.ceil((lim * l) / FC) * 2 + 2;
    for (let k = 0; k < n && t < lim && t < best; k++) {
      const x = o.x + d.x * (t + 1e-3),
        z = o.z + d.z * (t + 1e-3),
        i = floor(x / FC),
        j = floor(z / FC),
        tx = d.x > 1e-9 ? ((i + 1) * FC - o.x) / d.x : d.x < -1e-9 ? (i * FC - o.x) / d.x : Infinity,
        tz = d.z > 1e-9 ? ((j + 1) * FC - o.z) / d.z : d.z < -1e-9 ? (j * FC - o.z) / d.z : Infinity,
        e = max(t + 0.05, min(tx, tz)),
        lo = min(o.y + d.y * t, o.y + d.y * e);
      const cx = floor((x + 24000) / CH),
        cz = floor((z + 24000) / CH),
        q0 = this.src?.get(cz * NC + cx); // a chunk that is lower than the ray is not even indexed
      if (q0 && q0.y1 + 60 > lo)
        this.each(x, z, 0.01, (B, b) => {
          if (B[b + 7] < lo) return;
          const h = rayBox(
            o.x,
            o.y,
            o.z,
            d.x,
            d.y,
            d.z,
            B[b],
            B[b + 1],
            B[b + 2],
            B[b + 3],
            B[b + 4],
            B[b + 5],
            B[b + 6],
            B[b + 7],
          );
          if (h > 0 && h < best) best = h;
        });
      t = e;
    }
    return best;
  }
}

// ---------------------------------------------------------------- triangles of one landmark
const SMALL = 2,
  BIG = 32;
/** Floors and walls read from the lod 0 mesh of a landmark, in its own frame. Indexed a few thousand triangles at a time. */
class Solid {
  constructor(l, group) {
    this.l = l;
    this.c = cos(l.yaw);
    this.s = sin(l.yaw);
    this.group = group;
    this.m = group.children
      .filter((o) => o.isMesh && !o.isInstancedMesh && (o.name === 'city' || o.name === 'ground') && o.geometry?.index)
      .map((o) => ({ p: o.geometry.attributes.position.array, i: o.geometry.index.array }));
    this.k = 0;
    this.t = 0;
    this.fl = [new Map(), new Map()];
    this.wa = [new Map(), new Map()];
    this.done = !this.m.length;
  }
  step(n = 5000) {
    while (n > 0 && !this.done) {
      const m = this.m[this.k],
        P = m.p,
        I = m.i,
        e = min(I.length, this.t + n * 3);
      n -= (e - this.t) / 3;
      for (let t = this.t; t < e; t += 3) {
        const a = I[t] * 3,
          b = I[t + 1] * 3,
          c = I[t + 2] * 3,
          x0 = min(P[a], P[b], P[c]),
          x1 = max(P[a], P[b], P[c]),
          z0 = min(P[a + 2], P[b + 2], P[c + 2]),
          z1 = max(P[a + 2], P[b + 2], P[c + 2]),
          ux = P[b] - P[a],
          uy = P[b + 1] - P[a + 1],
          uz = P[b + 2] - P[a + 2],
          vx = P[c] - P[a],
          vy = P[c + 1] - P[a + 1],
          vz = P[c + 2] - P[a + 2],
          nx = uy * vz - uz * vy,
          ny = uz * vx - ux * vz,
          nz = ux * vy - uy * vx,
          f = ny / (sqrt(nx * nx + ny * ny + nz * nz) || 1);
        const up = f > 0.64,
          wall = abs(f) < 0.64 && max(P[a + 1], P[b + 1], P[c + 1]) - min(P[a + 1], P[b + 1], P[c + 1]) > 0.02;
        if (!up && !wall) continue;
        const g = x1 - x0 > 12 || z1 - z0 > 12 ? 1 : 0,
          S = g ? BIG : SMALL,
          M = (up ? this.fl : this.wa)[g],
          id = t * 4 + this.k;
        for (let j = floor((z0 - 0.4) / S); j <= floor((z1 + 0.4) / S); j++)
          for (let i = floor((x0 - 0.4) / S); i <= floor((x1 + 0.4) / S); i++) {
            const q = key(i, j),
              L = M.get(q);
            if (L) L.push(id);
            else M.set(q, [id]);
          }
      }
      this.t = e;
      if (e >= I.length) {
        this.t = 0;
        if (++this.k >= this.m.length) this.done = true;
      }
    }
    return this.done;
  }
  local(x, z) {
    const dx = x - this.l.x,
      dz = z - this.l.z;
    return [dx * this.c - dz * this.s, dx * this.s + dz * this.c];
  }
  floors(x, z, out) {
    const [u, v] = this.local(x, z);
    for (let g = 0; g < 2; g++) {
      const S = g ? BIG : SMALL,
        L = this.fl[g].get(key(floor(u / S), floor(v / S)));
      if (!L) continue;
      for (const id of L) {
        const m = this.m[id & 3],
          P = m.p,
          I = m.i,
          t = id >> 2,
          a = I[t] * 3,
          b = I[t + 1] * 3,
          c = I[t + 2] * 3,
          y = triAt(P[a], P[a + 1], P[a + 2], P[b], P[b + 1], P[b + 2], P[c], P[c + 1], P[c + 2], u, v);
        if (y !== null) out.push(y + this.l.y, 3);
      }
    }
  }
  /** Wall outlines at height y (world) near a point: cb(ax, az, bx, bz) in world coordinates. */
  walls(x, z, y, cb) {
    const [u, v] = this.local(x, z),
      h = y - this.l.y;
    for (let g = 0; g < 2; g++) {
      const S = g ? BIG : SMALL,
        L = this.wa[g].get(key(floor(u / S), floor(v / S)));
      if (!L) continue;
      for (const id of L) {
        const m = this.m[id & 3],
          P = m.p,
          I = m.i,
          t = id >> 2,
          q = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3],
          s = [];
        for (let k = 0; k < 3; k++) {
          const a = q[k],
            b = q[(k + 1) % 3],
            ya = P[a + 1] - h,
            yb = P[b + 1] - h;
          if (ya > 0 === yb > 0) continue;
          const f = ya / (ya - yb);
          s.push(P[a] + (P[b] - P[a]) * f, P[a + 2] + (P[b + 2] - P[a + 2]) * f);
        }
        if (s.length > 3)
          cb(
            this.l.x + s[0] * this.c + s[1] * this.s,
            this.l.z - s[0] * this.s + s[1] * this.c,
            this.l.x + s[2] * this.c + s[3] * this.s,
            this.l.z - s[2] * this.s + s[3] * this.c,
          );
      }
    }
  }
}
/** Height of a triangle over (u, v) in plan, or null outside of it. */
function triAt(ax, ay, az, bx, by, bz, cx, cy, cz, u, v) {
  const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
  if (abs(d) < 1e-9) return null;
  const p = ((bz - cz) * (u - cx) + (cx - bx) * (v - cz)) / d,
    q = ((cz - az) * (u - cx) + (ax - cx) * (v - cz)) / d,
    r = 1 - p - q,
    e = -1e-4;
  return p < e || q < e || r < e ? null : p * ay + q * by + r * cy;
}

// ---------------------------------------------------------------- one lot
/** Walls (S: u0, v0, u1, v1, top) and floors (F: u0, v0, u1, v1, y) in the frame of the lot, see walk.solids.js. */
class Lot {
  constructor(b, c, s) {
    this.b = b;
    this.c = c;
    this.s = s;
    this.S = null;
  }
  cells(cb) {
    const b = this.b,
      ex = (abs(this.c) * b.w + abs(this.s) * b.d) / 2 + 1,
      ez = (abs(this.s) * b.w + abs(this.c) * b.d) / 2 + 1;
    for (let j = floor((b.z - ez) / CG); j <= floor((b.z + ez) / CG); j++)
      for (let i = floor((b.x - ex) / CG); i <= floor((b.x + ex) / CG); i++) cb(key(i, j));
  }
  solids(x, z, r, cb) {
    const { b, c, s, S, F, B } = this,
      dx = x - b.x,
      dz = z - b.z,
      u = dx * c - dz * s,
      v = dx * s + dz * c;
    if (abs(u) > b.w / 2 + r || abs(v) > b.d / 2 + r) return;
    for (let o = 0, i = 0; o < S.length; o += 5, i++) {
      const p = max(0, S[o] - u, u - S[o + 2]),
        q = max(0, S[o + 1] - v, v - S[o + 3]);
      if (p > r || q > r) continue;
      const d = hypot(p, q);
      if (d > r) continue;
      const m = (S[o] + S[o + 2]) / 2,
        n = (S[o + 1] + S[o + 3]) / 2;
      cb(
        (B[i] ||= {
          x: b.x + m * c + n * s,
          z: b.z - m * s + n * c,
          c,
          s,
          hx: (S[o + 2] - S[o]) / 2,
          hz: (S[o + 3] - S[o + 1]) / 2,
          y0: b.y - b.drop - 0.5,
          y1: b.y + S[o + 4],
          yard: true,
        }),
        d,
      );
    }
    if (b.drop > 0.4)
      for (let o = 0; o < F.length; o += 5) {
        const p = max(0, F[o] - u, u - F[o + 2]),
          q = max(0, F[o + 1] - v, v - F[o + 3]),
          d = hypot(p, q);
        if (d > r) continue;
        const m = (F[o] + F[o + 2]) / 2,
          n = (F[o + 1] + F[o + 3]) / 2;
        cb(
          (this.G[o] ||= {
            x: b.x + m * c + n * s,
            z: b.z - m * s + n * c,
            c,
            s,
            hx: (F[o + 2] - F[o]) / 2,
            hz: (F[o + 3] - F[o + 1]) / 2,
            y0: b.y - b.drop - 0.5,
            y1: b.y + F[o + 4],
            yard: true,
          }),
          d,
        );
      } // a raised lot is a wall for those who stand lower
  }
  /** Adds the floor at a place; true when the place belongs to this lot. */
  floor(x, z, out) {
    const { b, c, s, F } = this,
      dx = x - b.x,
      dz = z - b.z,
      u = dx * c - dz * s,
      v = dx * s + dz * c;
    if (!F.length || abs(u) > b.w / 2 || abs(v) > b.d / 2) return false;
    for (let o = 0; o < F.length; o += 5)
      if (u >= F[o] && u <= F[o + 2] && v >= F[o + 1] && v <= F[o + 3]) {
        out.push(b.y + F[o + 4], 1);
        break;
      }
    return true;
  }
}

// ---------------------------------------------------------------- the world
const GRID = 25,
  CG = 16,
  REACH = 48,
  LOTS = 700,
  RIM = 0.45; // lots are read REACH metres around the walker, LOTS of them are kept; the railing of a bridge stands on the last RIM metres of the footway
export class WalkWorld {
  constructor(app) {
    this.app = app;
    this.far = new FarBoxes(app);
    this.t = new Map();
    this.cells = new Map();
    this.solids = new Map();
    this.lay = new Map();
    this.marks = [];
    this.hits = [];
    this.fine = new Map();
    this.yards = new Map();
    this.was = [1e9, 1e9, 0];
    app.tiles?.onCell?.((ev, c) => this.cell(ev, c));
    for (const t of app.tiles?.t?.values?.() || [])
      for (const q of t.q || []) for (const l of [0, 1]) if (q?.[l]?.g?.visible) this.cell('show', q[l]);
  }
  /** Landmarks as rough solids: [landmark, cos, sin]. They are not part of the far city. */
  landmarks() {
    if (!this.marks.length)
      this.marks = (Array.isArray(this.app.landmarks?.list) ? this.app.landmarks.list : [])
        .filter((l) => l && Number.isFinite(l.x + l.z + l.y) && l.w > 0 && l.d > 0)
        .map((l) => ({ l, c: cos(l.yaw || 0), s: sin(l.yaw || 0), r: hypot(l.w, l.d) / 2 }));
    return this.marks;
  }
  ground(x, z) {
    const g = this.app.ground(x, z);
    return Number.isFinite(g) ? g : 0;
  }
  water(x, z) {
    const w = this.app.water?.level;
    if (w)
      try {
        return w(x, z);
      } catch {
        /* fall through to the sea */
      }
    return this.ground(x, z) < 0 ? 0 : null;
  }
  floor(x, z) {
    const g = this.ground(x, z),
      w = this.water(x, z);
    return w !== null && w > g ? w : max(g, 0);
  }
  /** Rough roof line of the landmarks: tall ones get slimmer upwards. */
  markTop(x, z, r) {
    let h = NONE;
    for (const q of this.landmarks()) {
      const l = q.l,
        dx = x - l.x,
        dz = z - l.z;
      if (abs(dx) > q.r + r || abs(dz) > q.r + r || !(l.h > 0) || boxDist(dx, dz, q.c, q.s, l.w / 2, l.d / 2) > r)
        continue;
      const e = max(abs(dx * q.c - dz * q.s) / l.w, abs(dx * q.s + dz * q.c) / l.d) * 2 - (r * 2) / min(l.w, l.d),
        f = l.h > 140 && min(l.w, l.d) < 240 ? max(0.12, min(1, 1.25 - e * 1.15)) : 1;
      h = max(h, l.y + l.h * f);
    }
    return h;
  }
  top(x, z, r = 0) {
    return max(this.far.top(x, z, r), this.markTop(x, z, r));
  }
  inside(x, y, z, m = 1) {
    if (this.far.source()) return this.far.inside(x, y, z, m);
    let h = null;
    this.blocks(x, z, m, (b, d) => {
      if (d <= m && y > b.y0 - m && y < b.y1 + m) h = max(h ?? NONE, b.y1);
    });
    return h;
  }
  ray(o, d, lim = 60000) {
    let t = 0,
      hit = Infinity,
      kind = 'ground',
      py = o.y - this.floor(o.x, o.z);
    if (py < 0) return null;
    for (let i = 0; i < 400 && t < lim; i++) {
      if (d.y >= 0 && o.y + d.y * t > 1500) break;
      const s = max(1.5, t * 0.004, py * (d.y < -0.35 ? 0.7 : 0.45)),
        x = o.x + d.x * (t + s),
        z = o.z + d.z * (t + s);
      if (d.y < 0 && (abs(x) > 60000 || abs(z) > 60000)) break;
      const y = o.y + d.y * (t + s) - this.floor(x, z);
      if (y <= 0) {
        let a = t,
          b = t + s;
        for (let k = 0; k < 18; k++) {
          const m = (a + b) / 2;
          if (o.y + d.y * m - this.floor(o.x + d.x * m, o.z + d.z * m) > 0) a = m;
          else b = m;
        }
        hit = b;
        break;
      }
      t += s;
      py = y;
    }
    if (hit === Infinity && d.y < -1e-4) hit = o.y / -d.y;
    const w = this.far.source() ? this.far.ray(o, d, min(hit, 9000)) : Infinity;
    if (w < hit) {
      hit = w;
      kind = 'roof';
    }
    if (!(hit < 1e6)) return null;
    const x = o.x + d.x * hit,
      z = o.z + d.z * hit;
    if (kind === 'ground' && this.water(x, z) !== null) kind = 'water';
    return { x, y: o.y + d.y * hit, z, dist: hit, kind };
  }

  // -------------------------------------------------------------- tile files
  tile(tx, tz) {
    if (tx < 0 || tz < 0 || tx >= TILES || tz >= TILES) return null;
    const k = tz * TILES + tx;
    let t = this.t.get(k);
    if (t) {
      this.t.delete(k);
      this.t.set(k, t);
      return t;
    }
    t = { tx, tz, ok: false, edges: [], nodes: [], grid: new Map(), lots: null, h: null };
    this.t.set(k, t);
    if (this.t.size > 64) this.t.delete(this.t.keys().next().value);
    const P = this.app.tiles?.present;
    if (P && !P.has(k)) {
      t.ok = true;
      t.p = Promise.resolve(t);
      return t;
    }
    t.p = this.app
      .file(`tiles/${tx}_${tz}.skt`)
      .then((r) => r.arrayBuffer())
      .then((b) => {
        this.read(t, decodePack(b));
        return t;
      })
      .catch((e) => {
        console.warn(`[walk] tile ${tx}_${tz}`, e.message);
        t.ok = true;
        return t;
      });
    return t;
  }
  read(t, { meta, arrays: A }) {
    const ox = t.tx * TILE - 24000,
      oz = t.tz * TILE - 24000;
    if (A.h?.length === TILE_HB * TILE_HB) {
      const h = new Float32Array(A.h.length);
      for (let i = 0; i < h.length; i++) h[i] = meta.h0 + A.h[i] * meta.hs;
      t.h = new HeightField(h, TILE_HB, 10, ox - 10, oz - 10);
    }
    t.lots = A.b_f32 || null;
    t.what = A.b_u32 || null;
    t.edges = meta.edges || [];
    t.nodes = meta.nodes || [];
    t.ways = [...(meta.skywalks || []), ...(meta.footbridges || [])];
    const put = (it, x0, z0, x1, z1) => {
      for (let j = floor(z0 / GRID); j <= floor(z1 / GRID); j++)
        for (let i = floor(x0 / GRID); i <= floor(x1 / GRID); i++) {
          const q = key(i, j),
            L = t.grid.get(q);
          if (L) L.push(it);
          else t.grid.set(q, [it]);
        }
    };
    for (const e of t.edges) {
      if (!e?.p || e.p.length < 2 || e.st === 'T') continue;
      const w = e.w / 2 + max(e.swL || 0, e.swR || 0) + 0.5;
      let s = 0;
      const segs = [];
      for (let i = 1; i < e.p.length; i++) {
        const a = e.p[i - 1],
          b = e.p[i],
          l = hypot(b[0] - a[0], b[2] - a[2]);
        if (l < 1e-6) continue;
        segs.push({ e, a, b, l, s });
        s += l;
      }
      for (const g of segs) {
        g.L = s;
        put(g, min(g.a[0], g.b[0]) - w, min(g.a[2], g.b[2]) - w, max(g.a[0], g.b[0]) + w, max(g.a[2], g.b[2]) + w);
      }
    }
    for (const n of t.nodes) {
      if (!(n?.poly?.length > 2)) continue;
      let r = 0;
      for (const p of n.poly) r = max(r, hypot(p[0] - n.x, p[1] - n.z));
      put({ n }, n.x - r - 6, n.z - r - 6, n.x + r + 6, n.z + r + 6);
    }
    for (const it of meta.ground || []) {
      if (!(it?.p?.length > 8)) continue;
      let x0 = Infinity,
        x1 = -Infinity,
        z0 = Infinity,
        z1 = -Infinity;
      for (let i = 0; i < it.p.length; i += 3) {
        x0 = min(x0, it.p[i]);
        x1 = max(x1, it.p[i]);
        z0 = min(z0, it.p[i + 1]);
        z1 = max(z1, it.p[i + 1]);
      }
      put({ block: it, open: null }, it.x + x0 / 100, it.z + z0 / 100, it.x + x1 / 100, it.z + z1 / 100);
    }
    for (const h of meta.holes || [])
      if (h?.length > 2)
        put(
          { hole: h },
          min(...h.map((v) => v[0])),
          min(...h.map((v) => v[1])),
          max(...h.map((v) => v[0])),
          max(...h.map((v) => v[1])),
        );
    t.ok = true;
  }
  /** Resolves when the tile files within r metres are there. */
  need(x, z, r = 60) {
    const a = [];
    for (let j = floor((z - r + 24000) / TILE); j <= floor((z + r + 24000) / TILE); j++)
      for (let i = floor((x - r + 24000) / TILE); i <= floor((x + r + 24000) / TILE); i++) {
        const t = this.tile(i, j);
        if (t) a.push(t.p);
      }
    return Promise.all(a);
  }
  loaded(x, z) {
    const t = this.tile(floor((x + 24000) / TILE), floor((z + 24000) / TILE));
    return !t || t.ok;
  }
  /** Terrain height on the exact 10 m grid when the tile file is there. */
  land(x, z) {
    const t = this.t.get(floor((z + 24000) / TILE) * TILES + floor((x + 24000) / TILE));
    return t?.h ? t.h.at(x, z) : this.ground(x, z);
  }
  layout(n) {
    let L = this.lay.get(n);
    if (!L) {
      try {
        L = junctionLayout(n, n.arms || []).walks;
      } catch {
        L = [];
      }
      this.lay.set(n, L);
      if (this.lay.size > 400) this.lay.delete(this.lay.keys().next().value);
    }
    return L;
  }

  // -------------------------------------------------------------- streamed cells
  cell(ev, c) {
    if (c.lod !== 0) return;
    for (const o of this.cells.keys()) if (o.dead) this.cells.delete(o);
    if (ev !== 'show') this.cells.delete(c);
    else if (c.data) this.cells.set(c, null); // a cell may be thrown away without a 'hide'
  }
  /** Blocks and walk polygons of a cell sorted into a 16 m grid, made on first use. */
  index(c) {
    let q = this.cells.get(c);
    if (q) return q;
    q = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity, b: new Map(), w: new Map() };
    const put = (M, it, x0, z0, x1, z1) => {
      if (!Number.isFinite(x0 + z0 + x1 + z1) || x1 - x0 > 4000 || z1 - z0 > 4000) return;
      q.x0 = min(q.x0, x0);
      q.z0 = min(q.z0, z0);
      q.x1 = max(q.x1, x1);
      q.z1 = max(q.z1, z1);
      for (let j = floor(z0 / CG); j <= floor(z1 / CG); j++)
        for (let i = floor(x0 / CG); i <= floor(x1 / CG); i++) {
          const k = key(i, j),
            L = M.get(k);
          if (L) L.push(it);
          else M.set(k, [it]);
        }
    };
    for (const b of c.data.blocks || []) {
      const o = {
          x: b.x,
          z: b.z,
          c: cos(b.yaw || 0),
          s: sin(b.yaw || 0),
          hx: b.w / 2,
          hz: b.d / 2,
          y0: b.y0,
          y1: b.y1,
          lot: b.lot ? `${b.x} ${b.z}` : null,
        },
        ex = abs(o.c) * o.hx + abs(o.s) * o.hz + 1,
        ez = abs(o.s) * o.hx + abs(o.c) * o.hz + 1;
      if (o.hx > 0 && o.hz > 0) put(q.b, o, o.x - ex, o.z - ez, o.x + ex, o.z + ez);
    }
    for (const p of c.data.walks || []) {
      if (!(p?.length > 2)) continue;
      let x0 = Infinity,
        z0 = Infinity,
        x1 = -Infinity,
        z1 = -Infinity;
      for (const v of p) {
        x0 = min(x0, v[0]);
        x1 = max(x1, v[0]);
        z0 = min(z0, v[2]);
        z1 = max(z1, v[2]);
      }
      put(q.w, p, x0, z0, x1, z1);
    }
    this.cells.set(c, q);
    return q;
  }
  /** cb(block, distance in plan) for the blocks within r of a point. */
  blocks(x, z, r, cb) {
    for (const c of this.cells.keys()) {
      const q = this.index(c);
      if (x + r < q.x0 || x - r > q.x1 || z + r < q.z0 || z - r > q.z1) continue;
      const L = q.b.get(key(floor(x / CG), floor(z / CG)));
      if (L)
        for (const b of L) {
          if (b.lot && this.fine.get(b.lot)?.S) continue;
          const d = boxDist(x - b.x, z - b.z, b.c, b.s, b.hx, b.hz);
          if (d <= r) cb(b, d);
        }
    }
    const Y = this.yards.get(key(floor(x / CG), floor(z / CG)));
    if (Y) for (const l of Y) l.solids(x, z, r, cb);
  }
  /** Walls and floors of the lots around a walker: a worker builds them once more from the drawn triangles. Until they arrive a lot is one closed box. */
  around(x, z) {
    const w = this.was;
    let n = 0;
    for (const t of this.t.values()) if (t.ok) n++;
    if (hypot(x - w[0], z - w[1]) < 8 && n === w[2]) return;
    w[0] = x;
    w[1] = z;
    w[2] = n;
    const names = this.app.world?.archetypes,
      ask = [];
    if (!names) return;
    const tx = floor((x + 24000) / TILE),
      tz = floor((z + 24000) / TILE);
    for (let j = -1; j < 2; j++)
      for (let i = -1; i < 2; i++) {
        const t = this.t.get((tz + j) * TILES + tx + i),
          F = t?.lots,
          U = t?.what;
        if (F && U)
          for (let o = 0, k = 0; o < F.length; o += 9, k += 3) {
            if (abs(F[o] - x) > 140 || abs(F[o + 2] - z) > 140) continue;
            const c = cos(F[o + 3]),
              s = sin(F[o + 3]),
              d = boxDist(x - F[o], z - F[o + 2], c, s, F[o + 4] / 2, F[o + 5] / 2);
            if (d > REACH) continue;
            const id = `${F[o]} ${F[o + 2]}`,
              have = this.fine.get(id);
            if (have) {
              this.fine.delete(id);
              this.fine.set(id, have);
              continue;
            }
            const f = unpackInfo(U[k + 2]),
              b = {
                x: F[o],
                y: F[o + 1],
                z: F[o + 2],
                yaw: F[o + 3],
                w: F[o + 4],
                d: F[o + 5],
                h: F[o + 6],
                drop: F[o + 7],
                front: F[o + 8],
                arch: names[U[k]],
                seed: U[k + 1],
                floors: f.floors,
                zone: ZONE_LIST[f.zone].key,
                int: f.intensity,
                flags: f.flags,
              };
            this.fine.set(id, new Lot(b, c, s));
            ask.push({ k: id, b, d });
          }
      }
    if (ask.length) {
      ask.sort((a, b) => a.d - b.d);
      this.reader().postMessage(ask);
    }
    if (this.fine.size > LOTS)
      for (const [id, l] of this.fine) {
        if (this.fine.size <= LOTS) break;
        this.fine.delete(id);
        if (l.S)
          l.cells((k) => {
            const L = this.yards.get(k),
              i = L.indexOf(l);
            L.splice(i, 1);
            if (!L.length) this.yards.delete(k);
          });
      }
  }
  reader() {
    if (!this.work) {
      this.work = new Worker(new URL('./walk.solids-worker.js', import.meta.url), { type: 'module' });
      this.work.onmessage = ({ data }) => this.arrived(data.k, data.r);
      this.work.onerror = (e) => console.warn('[walk] lots', e.message);
    }
    return this.work;
  }
  /** The walk is over: the worker needs memory and is started again next time. */
  rest() {
    if (!this.work) return;
    this.work.terminate();
    this.work = null;
    this.was[0] = 1e9;
    for (const [id, l] of this.fine) if (!l.S) this.fine.delete(id);
  }
  arrived(id, r) {
    const l = this.fine.get(id);
    if (!l || !r) return;
    l.S = r.s;
    l.F = r.f;
    l.B = [];
    l.G = [];
    l.cells((k) => {
      const L = this.yards.get(k);
      if (L) L.push(l);
      else this.yards.set(k, [l]);
    });
  }
  /** Walk polygon under a point near height y: { p, y } or null. Used to find stairs and escalators. */
  deck(x, z, y, tol = 0.6) {
    let r = null;
    for (const c of this.cells.keys()) {
      const q = this.index(c);
      if (x < q.x0 || x > q.x1 || z < q.z0 || z > q.z1) continue;
      for (const p of q.w.get(key(floor(x / CG), floor(z / CG))) || []) {
        const h = polyAt(p, x, z);
        if (h !== null && abs(h - y) < tol && (!r || abs(h - y) < abs(r.y - y))) r = { p, y: h };
      }
    }
    return r;
  }
  /** Prepares the triangles of landmarks close to a walker. Returns false while one is still being read. */
  prepare(x, z) {
    let ok = true;
    for (const q of this.app.landmarks?.items || []) {
      const l = q?.l,
        g = q?.lod?.[0];
      if (!l || !g || hypot(x - l.x, z - l.z) > hypot(l.w, l.d) / 2 + 60) {
        if (l) this.solids.delete(l.id);
        continue;
      }
      let s = this.solids.get(l.id);
      if (!s || s.group !== g) this.solids.set(l.id, (s = new Solid(l, g)));
      if (!s.done) ok = s.step() && ok;
    }
    return ok;
  }

  // -------------------------------------------------------------- walking
  /** Fills out with pairs (height, kind): 0 terrain, 1 road at grade, 2 road or path on a structure, 3 landmark. */
  floors(x, z, out) {
    out.length = 0;
    let paved = false,
      well = false;
    const tx = floor((x + 24000) / TILE),
      tz = floor((z + 24000) / TILE),
      k = key(floor(x / GRID), floor(z / GRID)),
      H = this.hits;
    H.length = 0;
    for (let j = -1; j < 2; j++)
      for (let i = -1; i < 2; i++) {
        const t = this.t.get((tz + j) * TILES + tx + i),
          L = t?.grid.get(k);
        if (!L) continue;
        for (const g of L) {
          if (g.hole) {
            well ||= inPoly(g.hole, x, z);
            continue;
          }
          if (g.block) {
            const y = groundAt((g.open ||= openGround(g.block)), x, z);
            if (y === y) {
              paved = true;
              out.push(y, 1);
            }
            continue;
          } // the terrain below a block is lower on purpose
          if (g.n) {
            const n = g.n;
            if (inPoly(n.poly, x, z)) {
              paved ||= !n.arms?.some((a) => a.st === 'V' || a.st === 'B');
              out.push(n.y, n.arms?.some((a) => a.st === 'V' || a.st === 'B') ? 2 : 1);
            } else
              for (const w of this.layout(n))
                if (inPoly(w, x, z)) {
                  paved = true;
                  out.push(n.y + LAYER.SIDEWALK, 1);
                  break;
                }
            continue;
          }
          const { e, a, b, l } = g,
            ux = (b[0] - a[0]) / l,
            uz = (b[2] - a[2]) / l,
            px = x - a[0],
            pz = z - a[2],
            s = max(0, min(l, px * ux + pz * uz)),
            qx = px - ux * s,
            qz = pz - uz * s,
            d = hypot(qx, qz);
          let h = H.find((v) => v.e === e);
          if (!h) H.push((h = { e, d: Infinity, y: 0, s: 0, L: 0, side: 0 }));
          if (d < h.d) {
            h.d = d;
            h.y = a[1] + ((b[1] - a[1]) * s) / l;
            h.s = g.s + s;
            h.L = g.L;
            h.side = qx * uz - qz * ux;
          }
        }
      }
    for (const h of H) {
      const e = h.e,
        w = e.w / 2,
        sw = (h.side > 0 ? e.swL : e.swR) || 0;
      if (h.d > w + sw + 0.05 || h.s < (e.ta || 0) - 0.05 || h.s > h.L - (e.tb || 0) + 0.05) continue;
      const up = e.st === 'V' || e.st === 'B';
      if (up && h.d > w + sw - RIM) continue;
      if (!up) paved = true;
      out.push(h.y + (h.d > w ? LAYER.SIDEWALK : 0), up ? 2 : 1);
    }
    for (const c of this.cells.keys()) {
      const q = this.index(c);
      if (x < q.x0 || x > q.x1 || z < q.z0 || z > q.z1) continue;
      const L = q.w.get(key(floor(x / CG), floor(z / CG)));
      if (L)
        for (const p of L) {
          const y = polyAt(p, x, z);
          if (y !== null) out.push(y, 2);
        }
    }
    const Y = this.yards.get(key(floor(x / CG), floor(z / CG)));
    if (Y) for (const l of Y) if (l.floor(x, z, out)) paved = true;
    for (const s of this.solids.values()) s.floors(x, z, out);
    if (!paved) out.push(this.land(x, z), 0);
    if (well) {
      let lo = Infinity;
      for (let i = 0; i < out.length; i += 2) if (out[i + 1] > 1) lo = min(lo, out[i]);
      let n = 0;
      for (let i = 0; i < out.length; i += 2)
        if (out[i + 1] > 1 || out[i] < lo) {
          out[n++] = out[i];
          out[n++] = out[i + 1];
        }
      out.length = n;
    }
    /* open stair well: the steps carry, not the ground that was there before */ return out;
  }
  /** cb(ax, az, bx, bz): wall outlines of landmarks that touch a person standing at height y. */
  walls(x, z, y, cb) {
    for (const s of this.solids.values()) if (s.done) for (const h of [0.55, 1.0, 1.5]) s.walls(x, z, y + h, cb);
  }
  /** Is the place inside a lot (tile file)? */
  lot(x, z, m = 0) {
    const tx = floor((x + 24000) / TILE),
      tz = floor((z + 24000) / TILE);
    for (let j = -1; j < 2; j++)
      for (let i = -1; i < 2; i++) {
        const F = this.t.get((tz + j) * TILES + tx + i)?.lots;
        if (F)
          for (let o = 0; o < F.length; o += 9)
            if (
              abs(F[o] - x) < 200 &&
              abs(F[o + 2] - z) < 200 &&
              boxDist(x - F[o], z - F[o + 2], cos(F[o + 3]), sin(F[o + 3]), F[o + 4] / 2, F[o + 5] / 2) <= m
            )
              return true;
      }
    return false;
  }
  /** Nearest place to stand on a sidewalk or pedestrian street: { x, y, z, yaw, kind }. yaw follows the street, as close as possible to the wanted one. */
  async landing(x, z, yaw = 0) {
    const cx = floor((x + 24000) / TILE),
      cz = floor((z + 24000) / TILE),
      want = [sin((yaw * Math.PI) / 180), -cos((yaw * Math.PI) / 180)];
    let best = null;
    const ex = x + 24000 - cx * TILE,
      ez = z + 24000 - cz * TILE,
      edge = min(ex, ez, TILE - ex, TILE - ez);
    for (let r = 0; r <= 9; r++) {
      const ring = [];
      for (let j = -r; j <= r; j++)
        for (let i = -r; i <= r; i++)
          if (max(abs(i), abs(j)) === r) {
            const t = this.tile(cx + i, cz + j);
            if (t) ring.push(t);
          }
      await Promise.all(ring.map((t) => t.p));
      const C = [];
      for (const t of ring)
        for (const e of t.edges) {
          if (!e?.p || e.st === 'T' || e.st === 'U' || e.cls <= R.RAMP || e.lvl) continue;
          const ped = e.cls === R.PEDESTRIAN,
            sw = max(e.swL || 0, e.swR || 0),
            pen =
              (ped ? 0 : sw >= 1.5 ? 0 : e.cls === R.MOUNTAIN || e.cls === R.STAIR ? 90 : 35) + (e.st === 'B' ? 60 : 0);
          let s = 0,
            L = 0;
          for (let i = 1; i < e.p.length; i++) L += hypot(e.p[i][0] - e.p[i - 1][0], e.p[i][2] - e.p[i - 1][2]);
          for (let i = 1; i < e.p.length; i++) {
            const a = e.p[i - 1],
              b = e.p[i],
              l = hypot(b[0] - a[0], b[2] - a[2]);
            if (l < 0.5) continue;
            const ux = (b[0] - a[0]) / l,
              uz = (b[2] - a[2]) / l,
              lo = max(0, (e.ta || 0) + 2 - s),
              hi = min(l, L - (e.tb || 0) - 2 - s),
              v = max(lo, min(hi, (x - a[0]) * ux + (z - a[2]) * uz));
            s += l;
            if (hi < lo) continue;
            for (const sd of ped ? [0] : [1, -1]) {
              const w = sd > 0 ? e.swL || 0 : e.swR || 0;
              if (!ped && sw >= 1.5 && w < 1) continue;
              const off = ped ? 0 : sd * (w ? e.w / 2 + w * 0.68 : max(0.5, e.w / 2 - 0.7)),
                px = a[0] + ux * v + uz * off,
                pz = a[2] + uz * v - ux * off,
                f = ux * want[0] + uz * want[1] >= 0 ? 1 : -1;
              C.push({
                x: px,
                z: pz,
                y: a[1] + ((b[1] - a[1]) * v) / l + (w && !ped ? LAYER.SIDEWALK : 0),
                yaw: (Math.atan2(ux * f, -uz * f) * 180) / Math.PI,
                d: hypot(px - x, pz - z) + pen,
                kind: ped ? 'street' : w ? 'sidewalk' : 'road',
              });
            }
          }
        }
      C.sort((a, b) => a.d - b.d);
      for (const c of C) {
        if (best && c.d >= best.d) break;
        if (this.lot(c.x, c.z, 0.35)) continue;
        const w = this.water(c.x, c.z);
        if (w !== null && w > c.y) continue;
        best = c;
        break;
      }
      if (best && best.d < r * TILE + edge) break;
      if (r === 2 && !best && this.water(x, z) === null) break; // open country: stay where we are
    }
    if (best) return best;
    let g = [x, z];
    if (this.water(x, z) !== null) {
      const l = this.landmarks()
        .slice()
        .sort((a, b) => hypot(a.l.x - x, a.l.z - z) - hypot(b.l.x - x, b.l.z - z))[0]?.l;
      if (l && hypot(l.x - x, l.z - z) > 1) return this.landing(l.x, l.z, yaw);
      g = [0, 0];
    }
    return { x: g[0], z: g[1], y: this.land(g[0], g[1]), yaw, kind: 'land', d: 0 };
  }
}
/** Height of a convex polygon [[x, y, z]...] over a point in plan, or null. */
function polyAt(p, x, z) {
  const a = p[0];
  for (let i = 2; i < p.length; i++) {
    const b = p[i - 1],
      c = p[i],
      y = triAt(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], x, z);
    if (y !== null) return y;
  }
  return null;
}
