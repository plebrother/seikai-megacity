// Places and exact measures of single footbridges and pedestrian underpasses. Every function takes a wish (a road and a position, a junction, a railway...) and
// returns a site { rec, keep: rectangles it occupies on the ground, clear: [rectangle, height above which nothing may rise into it] } or null when there is no room.
import { ROADS as R, ZONES as Z, zoneOf, LAYER } from '../../core/constants.js';
import { pointOn } from '../../core/lanes.js';
import { inPoly, signedArea, orient } from '../../core/geo.js';
import { unite } from '../../core/polybool.js';
import { hash01, hashN } from '../../core/rng.js';
import { junctionLayout } from '../../core/junction.js';
import { bridge, openGround, groundAt } from '../../core/ground.js';
import { armsOf } from './netfaces.mjs';
import { rect, rect2, corners } from './footbridge-env.mjs';
import { DESIGNS, flights, foldLegs, foldPlates, spiral, SLOPE } from '../../src/layers/footbridges-geom.js';

const SW = LAYER.SIDEWALK,
  D = Object.fromEntries(DESIGNS.map((d, i) => [d, i])),
  clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  r2 = (v) => Math.round(v * 100) / 100,
  r3 = (v) => Math.round(v * 1000) / 1000;
export const CLEAR = { road: 4.8, hk: 5.6, rail: 7.8, trench: 5.4, water: 4.5, bank: 0.35 }; // rail: above masts (7.35 m) and feeder wires (7.43 m)
export const lineLen = (p) => {
  let s = 0;
  for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
  return s;
};
/** Overall width of a stair that leaves 1.5 m of the sidewalk free: [width, distance from the kerb]. */
const stairOn = (sw) =>
  sw >= 5.8 ? [2.5, 0.45] : sw >= 4.9 ? [2.2, 0.4] : sw >= 4.4 ? [2, 0.35] : sw >= 3.45 ? [1.65, 0.27] : null;
export const depthOf = (ds, span) =>
  r2(
    ds === D.arch || ds === D.truss || ds === D.pony
      ? 0.5
      : ds === D.cable
        ? clamp(span / 60, 0.45, 0.7)
        : ds === D.concrete || ds === D.cover
          ? clamp(span / 26, 0.6, 1.1)
          : clamp(span / 30, 0.55, 1.0),
  );

/** Turns local rectangles and points (u along, v to the left) into world coordinates. */
class Frame {
  constructor(x, z, ux, uz) {
    Object.assign(this, { x, z, ux, uz, vx: uz, vz: -ux });
  }
  p(u, v) {
    return [this.x + this.ux * u + this.vx * v, this.z + this.uz * u + this.vz * v];
  }
  box(u0, u1, v0, v1) {
    const [x, z] = this.p((u0 + u1) / 2, (v0 + v1) / 2);
    return rect(x, z, this.ux, this.uz, Math.abs(u1 - u0) / 2, Math.abs(v1 - v0) / 2);
  }
  d(u, v) {
    return [this.ux * u + this.vx * v, this.uz * u + this.vz * v];
  }
}

/** Collects the parts of one bridge in world coordinates and writes the compact record. */
class Site {
  constructor(env, k, ds, Y, t, clear) {
    Object.assign(this, {
      env,
      k,
      ds,
      Y,
      t,
      c: clear,
      plates: [],
      sp: [],
      st: [],
      co: [],
      li: [],
      sr: [],
      fr: [],
      keep: [],
      clear: [],
      axis: [],
    });
  }
  plate(a, b, w) {
    this.plates.push(rect2(a[0], a[1], b[0], b[1], w));
  }
  stair(p, d, w, yb, bits) {
    const F = flights(this.Y - yb);
    this.st.push([p[0], p[1], d[0], d[1], w, yb, bits]);
    const e = [p[0] + d[0] * (F.run + 1.3), p[1] + d[1] * (F.run + 1.3)],
      q = rect2(p[0], p[1], e[0], e[1], w + 0.3);
    this.keep.push(q);
    this.clear.push([q, yb - 0.2]);
    return F;
  }
  record(id, info) {
    const U =
      this.plates.length > 1
        ? unite(
            this.plates.map((q) => orient(corners(q))),
            { minArea: 0.5, minHole: 0.5 },
          )
        : [{ poly: orient(corners(this.plates[0])), holes: [] }];
    if (U.length !== 1) return null;
    const O = U[0].poly;
    let x = 0,
      z = 0;
    for (const p of O) {
      x += p[0] / O.length;
      z += p[1] / O.length;
    }
    x = r2(x);
    z = r2(z);
    const tidy = (p) =>
        p
          .map((q) => [r3(q[0] - x), r3(q[1] - z)])
          .filter((q, i, a) => {
            const b = a[(i + 1) % a.length];
            return Math.hypot(q[0] - b[0], q[1] - b[1]) > 0.02;
          }),
      L = (l, n) =>
        l.map((q) =>
          q.map((v, i) => (i === 0 ? r3(v - x) : i === 1 ? r3(v - z) : i < n ? Math.round(v * 1e5) / 1e5 : r3(v))),
        );
    const o = {
      x,
      z,
      id,
      k: this.k,
      ds: this.ds,
      y: r3(this.Y),
      t: this.t,
      c: r2(this.c),
      ...info,
      sd: hashN(Math.round(x * 10), Math.round(z * 10)) & 0xffff,
      o: tidy(O),
      sp: this.sp.map((s) => [r3(s[0] - x), r3(s[1] - z), r3(s[2] - x), r3(s[3] - z), r2(s[4]), s[5]]),
    };
    if (U[0].holes?.length) o.h = U[0].holes.map(tidy);
    if (this.st.length) o.st = L(this.st, 4);
    if (this.co.length)
      o.co = this.co.map((q) => [
        r3(q[0] - x),
        r3(q[1] - z),
        r3(q[2]),
        r2(q[3]),
        Math.round(q[4] * 1e4) / 1e4,
        Math.round(q[5] * 1e4) / 1e4,
      ]);
    if (this.li.length) o.li = L(this.li, 4);
    if (this.sr.length) o.sr = L(this.sr, 5);
    if (this.fr.length) o.fr = L(this.fr, 6);
    if (this.net) o.net = 1;
    o.p = this.axis.map((q) => [r2(q[0]), r2(this.Y), r2(q[1])]);
    o.w = r2(this.plates[0].b * 2);
    return o;
  }
}

/** Reason why nothing may stand at a place at all, before any geometry: walkway networks, landmarks, other bridges. */
export const barred = (env, x, z) => env.walkway(x, z) || env.mark(rect(x, z, 1, 0, 14, 14), 2);

/** Can a stair leave the deck along the kerb? Straightness, room to the junctions, lots, things above. Returns { yb } or null. */
function kerbStair(env, E, F, s, sd, dir, v, w, half, Y, sw) {
  const { e, L } = E,
    h = e.w / 2,
    foot = (yb) => half + flights(Y - yb).run,
    at = (u) => pointOn(e.pts, clamp(s + u * dir, 0, L));
  let yb = at(half + 11).y + SW;
  for (let i = 0; i < 3; i++) yb = at(foot(yb)).y + SW;
  const run = foot(yb);
  if (Y - yb < 2) return null;
  const end = s + dir * (run + 1.6);
  if (end < e.ta + 0.8 || end > L - e.tb - 0.8 || s - half < e.ta || s + half > L - e.tb) return null;
  for (let u = 0; u <= run + 1.5; u += 2.5) {
    const q = at(u),
      [x, z] = [q.x - F.x, q.z - F.z],
      dv = x * F.vx + z * F.vz;
    if (Math.abs(dv) > 0.12) return null;
  } // the road bends too much
  const q = F.box(dir * half, dir * (run + 1.4), sd * (v - w / 2), sd * (v + w / 2));
  if (
    env.lot(q, 1.35) ||
    env.node(q, 1) ||
    env.over(q, 1.2) ||
    env.track(q, 1, (r) => r.st === 'V' || r.st === 'B') ||
    env.own(q) ||
    env.road(q, 0, (r) => r === e || r.st === 'V' || r.st === 'B')
  )
    return null;
  const y1 = at(run + 0.5).y + SW;
  return Math.abs(y1 - yb) > 0.12 ? null : { yb, run };
}
/** Ground end of a bridge behind the sidewalk or beside a railway or canal: straight stairs, folded or spiral ramp. v0: where free land begins, d: outwards. */
function landEnd(env, S, F, sd, v0, w, half, rnd, ramps, skip) {
  const Y = S.Y,
    foot = (u, v) => env.y(...F.p(u, v)),
    ok = (q, m = 0.4) => env.free(q, { lot: 0.8, road: 0.1, ...skip }) && !env.over(q, 1.2),
    flat = (q, d) => {
      const [a, b] = env.relief(q);
      return b - a < d;
    },
    out = F.d(0, sd);
  const straight = (v1) => {
    let yb = foot(0, sd * (v1 + 9));
    for (let i = 0; i < 4; i++) yb = foot(0, sd * (v1 + flights(Math.max(0.3, Y - yb)).run + 0.6));
    const H = Y - yb;
    if (H < 1.5) return null;
    const run = flights(H).run,
      q = F.box(-w / 2, w / 2, sd * v1, sd * (v1 + run + 1.6));
    if (!ok(q)) return null;
    const [lo, up] = env.relief(F.box(-w / 2, w / 2, sd * (v1 + run - 0.6), sd * (v1 + run + 1.5)));
    return up - lo < 0.3 ? up + 0.03 : null;
  };
  if (ramps && rnd < 0.5)
    for (const cu of [1, -1]) {
      // spiral ramp straight on (its centre lies r to the side), stair to the other side
      const r = 5.6,
        wr = 2.2,
        v2 = v0 + r + 1.9,
        cc = F.box(cu * r - r - 1.5, cu * r + r + 1.5, sd * (v0 + 0.1), sd * (v2 + r + 1.6));
      if (!ok(cc) || !flat(cc, 0.8)) continue;
      const sp = [...F.p(0, sd * v2), ...out, -sd * cu, wr, r, foot(cu * r, sd * v2)];
      let G = spiral(sp, Y),
        e = G.at(1);
      sp[7] = env.y(e[0], e[2]);
      G = spiral(sp, Y);
      e = G.at(1);
      const pad = rect2(e[0], e[2], e[0] - e[4] * G.turn * 1.8, e[2] + e[3] * G.turn * 1.8, wr);
      if (!ok(pad) || env.relief(pad)[1] - env.relief(pad)[0] > 0.4) continue;
      const vs = v0 + 1.15;
      let yb = foot(-cu * (half + 10), sd * vs);
      for (let i = 0; i < 3; i++) yb = foot(-cu * (half + flights(Y - yb).run), sd * vs);
      const q = F.box(-cu * half, -cu * (half + flights(Y - yb).run + 1.5), sd * (vs - 1), sd * (vs + 1)),
        [fl, fu] = env.relief(
          F.box(
            -cu * (half + flights(Y - yb).run - 0.6),
            -cu * (half + flights(Y - yb).run + 1.4),
            sd * (vs - 1),
            sd * (vs + 1),
          ),
        ),
        stair = ok(q) && flat(q, 1) && fu - fl < 0.3;
      yb = fu + 0.03;
      S.sr.push(sp);
      S.keep.push(cc, pad);
      S.clear.push([cc, sp[7] - 0.2], [pad, sp[7] - 0.2]);
      if (stair) S.stair(F.p(-cu * half, sd * vs), F.d(-cu, 0), 2, yb, 4);
      return { v: v2, ramp: 1 };
    }
  if (ramps)
    for (const dir of [1, -1]) {
      // folded ramp beside the end of the deck, stair straight on
      const wr = 2,
        pitch = 2.45,
        v1 = v0 + 2.3;
      for (const a of [24, 19]) {
        let yg = foot(dir * (half + a / 2), sd * (v0 + 3));
        const n = foldLegs(Y - yg, a),
          dep = (n - 1) * pitch + wr,
          cc = F.box(dir * half, dir * (half + 2.2 + a + wr + 0.4), sd * (v0 + 0.1), sd * (v0 + 0.3 + dep));
        if (!ok(cc) || !flat(cc, 1.2)) continue;
        const f = [...F.p(dir * half, sd * (v0 + 0.15 + wr / 2)), ...F.d(dir, 0), ...out, a, wr, pitch, yg],
          end = foldPlates(f, Y).at(-1);
        f[9] = yg = env.y(end[3], end[4]);
        const back = n % 2 ? 1 : -1,
          pad = rect2(end[3], end[4], end[3] + F.ux * dir * back * 1.5, end[4] + F.uz * dir * back * 1.5, wr);
        if (back > 0 ? !ok(pad) : env.lot(pad, 0.4)) continue;
        const yb = straight(v1);
        S.fr.push(f);
        S.keep.push(cc, pad);
        S.clear.push([cc, yg - 0.2], [pad, yg - 0.2]);
        if (yb !== null) S.stair(F.p(0, sd * v1), out, w, yb, 4);
        return { v: v1, ramp: 1 };
      }
    }
  const v1 = v0 + 0.9,
    yb = straight(v1);
  if (yb === null) return null;
  S.stair(F.p(0, sd * v1), out, w, yb, 4);
  return { v: v1 };
}

/** Footbridge over the road E = { e, L } at arc position s. o: { ds, want: 'T' | 'L', lift, land, rnd, clear } */
export function roadSite(env, E, s, o) {
  const { e, L } = E,
    P = pointOn(e.pts, s),
    F = new Frame(P.x, P.z, P.dx, P.dz),
    h = e.w / 2,
    ds = o.ds,
    wd = o.wd || 2.2,
    half = wd / 2,
    sides = [
      [1, e.swL],
      [-1, e.swR],
    ],
    k = sides.map(([, sw]) => stairOn(sw));
  const across = F.box(-half - 0.4, half + 0.4, -h - e.swR + 0.3, h + e.swL - 0.3);
  if (env.over(across, 2) || env.track(across, 1.5) || env.own(across, 6)) return null;
  const mid = e.med >= 2.4 && e.w > 23 && [D.girder, D.concrete, D.pony, D.cover].includes(ds),
    t = depthOf(ds, mid ? e.w / 2 + 4 : e.w),
    Y = env.roadTop(across) + o.clear + t;
  if (!(Y > -100)) return null;
  const S = new Site(env, 'road', ds, Y, t, o.clear),
    end = [0, 0],
    bits = (w) => (w >= 1.9 && hash01(e.id, 5) < 0.45 ? 1 : 0) | (ds === D.glass || ds === D.cover ? 2 : 0);
  for (const i of [0, 1]) {
    const sd = sides[i][0],
      sw = sides[i][1];
    if (o.land === i || o.land === 2) {
      const q = landEnd(env, S, F, sd, h + sw, Math.min(wd - 0.1, 2.2), half, o.rnd, o.ramps);
      if (q) {
        S.k = 'land';
        end[i] = q.v;
        if (k[i]) S.co.push([...F.p(0, sd * (h + k[i][1] + 0.5)), P.y + SW, half * 0.9, F.ux, F.uz]);
        else return null;
        continue;
      }
      return null;
    }
    if (!k[i]) return null;
    const [w, c] = k[i],
      v = h + c + w / 2,
      T = {};
    for (const dir of [1, -1]) T[dir] = kerbStair(env, E, F, s, sd, dir, v, w, half, Y, sw);
    let dirs = [1, -1].filter((d) => T[d]);
    if (!dirs.length) return null;
    if (dirs.length === 2 && (o.want === 'L' || (o.lift && i === (o.liftSide ?? i))))
      dirs = [hash01(e.id, i, 9) < 0.5 ? 1 : -1];
    for (const d of dirs) S.stair(F.p(d * half, sd * v), F.d(d, 0), w, T[d].yb, bits(w));
    end[i] = h + c + w + 0.1;
    S.co.push([...F.p(0, sd * v), P.y + SW, half * 0.9, F.ux, F.uz]);
    if (o.lift && dirs.length === 1) {
      const d = -dirs[0],
        ld = 2.2,
        q = F.box(d * half, d * (half + ld + 1.6), sd * (v - w / 2), sd * (v + w / 2)),
        y = pointOn(e.pts, clamp(s + d * (half + ld), 0, L)).y + SW;
      if (
        s + d * (half + ld + 1.6) > e.ta + 0.5 &&
        s + d * (half + ld + 1.6) < L - e.tb - 0.5 &&
        !env.lot(q, 1.3) &&
        !env.own(q)
      ) {
        S.li.push([...F.p(d * half, sd * v), ...F.d(d, 0), w, ld, y]);
        S.keep.push(q);
        S.clear.push([q, y - 0.2]);
      }
    }
  }
  if (mid) {
    S.co.push([F.x, F.z, P.y + SW, half * 0.9, F.ux, F.uz]);
    S.keep.push(F.box(-0.6, 0.6, -0.6, 0.6));
  }
  S.plate(F.p(0, -end[1]), F.p(0, end[0]), wd);
  S.sp.push([...F.p(0, -h), ...F.p(0, h), wd, 1]);
  S.axis = [F.p(0, -end[1]), F.p(0, end[0])];
  S.clear.push([F.box(-half - 0.5, half + 0.5, -end[1] - 0.4, end[0] + 0.4), Y - S.t - 0.3]);
  return S;
}

/** Bridge around (ring) or across (x) a junction with a stair at every corner and every wide arm. */
export function nodeSite(env, n, o) {
  const { g, J } = env,
    A = armsOf(g, n)
      .map((a) => ({ ...a, an: Math.atan2(a.dz, a.dx), h: a.w / 2 }))
      .sort((p, q) => p.an - q.an),
    m = A.length;
  if (
    m !== 4 ||
    A.some(
      (a) =>
        a.st !== 'G' || a.lvl || a.cls > R.COLLECTOR || a.cls < R.TRUNK || !(a.t > 0) || Math.min(a.swL, a.swR) < 2.4,
    )
  )
    return null;
  if (!J) return null;
  for (let i = 0; i < 4; i++) {
    let d = A[(i + 1) % 4].an - A[i].an;
    if (d < 0) d += 2 * Math.PI;
    if (d < 1.13 || d > 2.01) return null;
  }
  let walks = [];
  try {
    walks = junctionLayout({ id: n.id, x: n.x, y: n.y, z: n.z, k: n.kind, c: n.ctrl, ...(n.ex || {}) }, A).walks;
  } catch {
    return null;
  }
  const w = 2.2,
    cor = [],
    at = (a, s, u) => [n.x + a.dx * s - a.dz * u, n.z + a.dz * s + a.dx * u],
    X = o.x;
  let hi = n.y;
  const lat = (sw) => (sw >= 4.9 ? 1.1 : sw >= 4.4 ? 0.72 : 0.6) + w / 2;
  for (let i = 0; i < 4; i++) {
    const a = A[i],
      b = A[(i + 1) % 4],
      ua = a.h + lat(a.swR),
      ub = -(b.h + lat(b.swL)),
      det = a.dx * -b.dz + b.dx * a.dz,
      px = -b.dz * ub + a.dz * ua,
      pz = b.dx * ub - a.dx * ua,
      s = (px * -b.dz + pz * b.dx) / det,
      q = at(a, s, ua),
      t = (q[0] - n.x) * b.dx + (q[1] - n.z) * b.dz;
    cor.push({ p: q, a, b, sa: s, sb: t, ua, ub });
    if (s < 4 || t < 4) return null;
  }
  const span = Math.max(
    ...cor.map((c, i) =>
      Math.hypot(c.p[0] - cor[(i + (X ? 2 : 1)) % 4].p[0], c.p[1] - cor[(i + (X ? 2 : 1)) % 4].p[1]),
    ),
  );
  if (span > (X ? 62 : 46)) return null;
  const t = r2(clamp(span / (X ? 40 : 34), 0.8, 1.4));
  for (const a of A) {
    const e = g.edges[a.e],
      q = pointOn(a.end ? e.pts.slice().reverse() : e.pts, Math.min(a.t + 2, lineLen(e.pts)));
    hi = Math.max(hi, q.y);
  }
  const S = new Site(env, X ? 'cross' : 'ring', o.ds, hi + o.clear + t, t, o.clear),
    Y = S.Y;
  let stairs = 0;
  const big = rect(n.x, n.z, 1, 0, 26, 26);
  if (env.over(big, 0) || env.track(big, 0) || env.own(big, 8)) return null;
  let reached = 0;
  for (const c of cor) {
    let piers = 0;
    const was = stairs;
    for (const [a, s0, u, sw] of [
      [c.a, c.sa, c.ua, c.a.swR],
      [c.b, c.sb, c.ub, c.b.swL],
    ]) {
      const e = g.edges[a.e],
        L = lineLen(e.pts),
        pts = a.end ? e.pts.slice().reverse() : e.pts,
        far = a.end ? e.ta : e.tb;
      if (sw < 4.4) continue;
      const s1 = Math.max(a.t + 1.3, s0 + 1.6);
      let yb = pointOn(pts, Math.min(L, s1 + 12)).y + SW;
      for (let i = 0; i < 3; i++) yb = pointOn(pts, Math.min(L, s1 + flights(Y - yb).run)).y + SW;
      const run = flights(Y - yb).run;
      if (s1 + run + 2 > L - far - 0.5) continue;
      let bent = false;
      for (let s = 1; s < s1 + run + 1.5; s += 3) {
        const q = pointOn(pts, s);
        if (Math.abs((q.x - n.x) * -a.dz + (q.z - n.z) * a.dx) > 0.12) bent = true;
      }
      if (bent) continue;
      const p1 = at(a, s1, u),
        end = at(a, s1 + run + 1.4, u),
        q = rect2(p1[0], p1[1], end[0], end[1], w);
      if (env.lot(q, 1.35) || env.over(q, 1) || env.own(q)) continue;
      const ext = rect2(c.p[0], c.p[1], p1[0], p1[1], w);
      if (env.lot(ext, 0.7)) continue;
      S.plate(at(a, s0 - w / 2, u), p1, w);
      S.stair(
        p1,
        [a.dx, a.dz],
        w - 0.1,
        yb,
        (hash01(n.id, 3) < 0.5 ? 1 : 0) | (o.ds === D.glass || o.ds === D.cover ? 2 : 0),
      );
      stairs++;
      for (let s = s0; s <= s1 - 0.5; s += 0.5) {
        const P = at(a, s, u);
        if (
          s < a.t + 0.1
            ? ![
                [0.6, 0.6],
                [-0.6, 0.6],
                [0.6, -0.6],
                [-0.6, -0.6],
                [0, 0],
              ].every(([i, j]) => {
                const v = [P[0] + i, P[1] + j];
                return walks.some((l) => inPoly(l, v[0], v[1]));
              })
            : false
        )
          continue;
        S.co.push([P[0], P[1], pointOn(pts, s).y + SW, w * 0.45, -a.dz, a.dx]);
        S.keep.push(rect(P[0], P[1], 1, 0, 0.6, 0.6));
        piers++;
        break;
      }
    }
    const inWalk = (x, z) =>
      [
        [0.45, 0.45],
        [-0.45, 0.45],
        [0.45, -0.45],
        [-0.45, -0.45],
      ].every(([i, j]) => walks.some((l) => inPoly(l, x + i, z + j)));
    if (!piers)
      for (const [i, j] of [
        [0, 0],
        [0.5, 0],
        [0, 0.5],
        [-0.5, 0],
        [0, -0.5],
        [0.5, 0.5],
        [0.5, -0.5],
        [-0.5, 0.5],
        [-0.5, -0.5],
      ]) {
        const x = c.p[0] + i,
          z = c.p[1] + j;
        if (!inWalk(x, z)) continue;
        S.co.push([x, z, n.y + SW, w * 0.4, -c.a.dz, c.a.dx]);
        S.keep.push(rect(x, z, 1, 0, 0.6, 0.6));
        piers++;
        break;
      }
    if (!piers) return null;
    if (stairs > was) reached++;
  }
  if (stairs < 4 || reached < 3) return null;
  S.plates.sort((p, q) => q.a - p.a);
  const lines = X
      ? [
          [0, 2],
          [1, 3],
        ]
      : [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 0],
        ],
    wr = X ? 3 : w;
  for (const [i, j] of lines) {
    const a = cor[i].p,
      b = cor[j].p,
      l = Math.hypot(b[0] - a[0], b[1] - a[1]),
      dx = (b[0] - a[0]) / l,
      dz = (b[1] - a[1]) / l,
      x = w / 2;
    S.plate([a[0] - dx * x, a[1] - dz * x], [b[0] + dx * x, b[1] + dz * x], wr);
    S.sp.push([a[0] + dx * 1.6, a[1] + dz * 1.6, b[0] - dx * 1.6, b[1] - dz * 1.6, wr, 1]);
    S.clear.push([rect2(a[0], a[1], b[0], b[1], wr + 1), Y - t - 0.3]);
    if (env.lot(rect2(a[0], a[1], b[0], b[1], wr), 0.7)) return null;
  }
  if (X) {
    const c = [
      (cor[0].p[0] + cor[2].p[0] + cor[1].p[0] + cor[3].p[0]) / 4,
      (cor[0].p[1] + cor[2].p[1] + cor[1].p[1] + cor[3].p[1]) / 4,
    ];
    S.plate([c[0] - 3.4 * A[0].dx, c[1] - 3.4 * A[0].dz], [c[0] + 3.4 * A[0].dx, c[1] + 3.4 * A[0].dz], 6.8);
  }
  S.axis = X ? [cor[0].p, cor[2].p] : [...cor.map((c) => c.p), cor[0].p];
  return S;
}

/** Bridge across a strip of land (railway, road in a trench, canal): axis point (x,z), unit direction (ux,uz) along the strip, half widths hl / hr to the left and right. */
export function crossSite(env, x, z, ux, uz, hl, hr, o) {
  const F = new Frame(x, z, ux, uz),
    wd = o.wd || 2.2,
    half = wd / 2,
    ds = o.ds,
    span = hl + hr,
    t = o.t ?? depthOf(ds, span),
    w = 2,
    S = new Site(env, o.k, ds, o.y + t, t, o.clear),
    Y = S.Y,
    end = [];
  S.net = o.net;
  const mid = F.box(-half - 0.3, half + 0.3, -hr + 0.5, hl - 0.5);
  if (env.over(mid, 1.5) || env.own(mid, 8) || env.lot(mid, 0.5) || env.road(mid, 1, o.skipRoad) || env.node(mid, 6))
    return null;
  for (const sd of [1, -1]) {
    let done = false;
    for (const g of o.gaps) {
      const v0 = (sd > 0 ? hl : hr) + g,
        v = v0 + w / 2,
        dirs = [];
      for (const dir of hash01(Math.round(x), Math.round(z), sd) < 0.5 ? [1, -1] : [-1, 1]) {
        let yb = env.y(...F.p(dir * (half + 8), sd * v));
        for (let i = 0; i < 4; i++) yb = env.y(...F.p(dir * (half + flights(Math.max(0.3, Y - yb)).run + 0.3), sd * v));
        const H = Y - yb;
        if (H < 0.4 || H > 11) continue;
        const run = flights(H).run,
          q = F.box(dir * half, dir * (half + run + 1.6), sd * v0, sd * (v0 + w));
        if (!env.free(q, { lot: 0.5, road: 0.05, node: 5, rail: 0.25, wet: 0.7 }) || env.over(q, 1)) continue;
        const pad = F.box(dir * (half + run - 0.5), dir * (half + run + 1.5), sd * v0, sd * (v0 + w)),
          [lo, up] = env.relief(pad);
        if (up - lo > 0.3 || !env.street(...F.p(dir * (half + run + 1), sd * v), o.reach || 9)) continue;
        const slab = F.box(dir * half, dir * (half + run * 0.8), sd * v0, sd * (v0 + w));
        if (env.relief(slab)[1] > yb + 1.2) continue;
        dirs.push([dir, up + 0.03]);
      }
      const col = F.box(-half, half, sd * v0, sd * (v0 + w));
      if (
        !dirs.length ||
        !env.free(col, { lot: 0.5, road: 0.05, node: 5, rail: 0.25, wet: 0.5 }) ||
        env.road(F.box(-half, half, sd * ((sd > 0 ? hl : hr) - 0.5), sd * v0), 0.3, o.skipRoad)
      )
        continue;
      const y = env.relief(rect(...F.p(0, sd * v), 1, 0, 0.6, 0.6));
      if (y[1] - y[0] > 0.9) continue;
      /* a column does not stand on the edge of a terrace */ for (const [d, yb] of dirs.slice(
        0,
        o.want === 'T' ? 2 : 1,
      ))
        S.stair(F.p(d * half, sd * v), F.d(d, 0), w, yb, 4 | (hash01(Math.round(x), 7) < 0.4 ? 1 : 0));
      if (Y - y[0] > 1.6) S.co.push([...F.p(0, sd * v), y[0], half * 0.9, ux, uz]);
      else S.low = 1;
      S.keep.push(col);
      S.clear.push([col, y[0] - 0.2]);
      end.push(sd * (v0 + w + 0.1));
      done = true;
      break;
    }
    if (!done) return null;
  }
  S.plate(F.p(0, end[1]), F.p(0, end[0]), wd);
  S.sp.push([...F.p(0, -hr), ...F.p(0, hl), wd, o.over ? 1 : 0]);
  S.axis = [F.p(0, end[1]), F.p(0, end[0])];
  S.clear.push([F.box(-half - 0.4, half + 0.4, end[1] - 0.3, end[0] + 0.3), Y - t - 0.3]);
  return S;
}

/** Can the ground be opened in a rectangle? It must lie in one block ground (index i) or on bare terrain (i -1). Returns { i, y: lowest, hi } or null. */
function openable(env, q) {
  const P = [[q.x, q.z], ...corners(q, 0.35)],
    b = P.map(([x, z]) => env.block(x, z)),
    i = b[0]?.i ?? -1;
  if (b.some((c) => (c?.i ?? -1) !== i)) return null;
  const [lo, hi] = env.relief(q);
  if (hi - lo > 0.8) return null;
  if (i >= 0) {
    if (env.ground[i].k === 6) return null;
    const it = env.ground[i],
      C = corners(q, 0.3).map(([x, z]) => [(x - it.x) * 100, (z - it.z) * 100]),
      n = it.p.length / 3;
    for (let a = 0; a < n; a++) {
      const c = (a + 1) % n,
        ax = it.p[a * 3],
        az = it.p[a * 3 + 1],
        bx = it.p[c * 3],
        bz = it.p[c * 3 + 1];
      if (inPoly(C, ax, az)) return null;
      for (let k = 0; k < 4; k++) {
        const u = C[k],
          v = C[(k + 1) % 4],
          d = (p, r, s) => (r[0] - p[0]) * (s[1] - p[1]) - (r[1] - p[1]) * (s[0] - p[0]);
        if (d(u, v, [ax, az]) * d(u, v, [bx, bz]) < 0 && d([ax, az], [bx, bz], u) * d([ax, az], [bx, bz], v) < 0)
          return null;
      }
    }
  }
  return { i, y: lo, hi };
}
/** Does a block ground keep its shape (within 5 cm) when holes are cut into it? A hole changes the triangles around it. */
function steady(env, i, quads) {
  const it = env.ground[i],
    A = openGround({ ...it, p: it.o || it.p }),
    B = openGround(openBlock(env, i, quads));
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9;
  for (const [x, z] of A.P) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  }
  let n = 0;
  const ok = (x, z) => {
      const a = groundAt(A, x, z),
        b = groundAt(B, x, z);
      if (!Number.isFinite(a) || !Number.isFinite(b)) return true;
      n++;
      return Math.abs(a - b) < 0.05;
    },
    st = Math.max(2.5, Math.sqrt(((x1 - x0) * (z1 - z0)) / 900));
  for (let x = x0 + 1; x < x1; x += st) for (let z = z0 + 1; z < z1; z += st) if (!ok(x, z)) return false;
  const o = quads.flatMap((q) => corners(q, 1.2));
  return n > 5 && o.every(([x, z]) => ok(x - it.x, z - it.z));
}
/** Underpass below a road or railway. hl / hr: where free land starts left and right, yTop: lowest surface of what runs above, cover: how much stays on the roof. */
export function underSite(env, x, z, ux, uz, hl, hr, yTop, o) {
  const F = new Frame(x, z, ux, uz),
    ce = r3(yTop - o.cover),
    f = r3(ce - 2.55),
    ww = 2.4,
    a = 1.5,
    en = [],
    rm = [[-a, 0, a, 0]],
    cut = [];
  let ok = true;
  for (const sd of [1, -1]) {
    const v0 = (sd > 0 ? hl : hr) + o.gap,
      v1 = v0 + ww;
    let hit = null;
    for (const sh of [0, 4, -4, 8, -8, 13, -13, 19, -19, 26, -26, 34, -34]) {
      for (const dir of sh ? [Math.sign(sh)] : [1, -1]) {
        const u0 = sh + dir * a;
        let y = env.y(...F.p(u0 + dir * 8, (sd * (v0 + v1)) / 2));
        const ys = (u) => Math.max(env.y(...F.p(u, sd * (v0 + 0.3))), env.y(...F.p(u, sd * (v1 - 0.3))));
        for (let i = 0; i < 3; i++) y = ys(u0 + dir * flights(Math.max(1, y + 0.08 - f)).run);
        if (o.side) y = Math.max(y, o.side(sh + dir * 10));
        y = r3(y);
        const H = y + 0.08 - f;
        if (H < 2.9 || H > 6.2) continue;
        const run = flights(H).run,
          q = F.box(u0 - dir * 0.3, u0 + dir * (run + 2), sd * (v0 - 0.45), sd * (v1 + 0.45));
        if (!env.free(q, { lot: 0.8, road: 0.02, node: 5, rail: 0.3 }) || env.over(q, 1)) continue;
        const c = F.box(u0 - dir * 0.12, u0 + dir * (run + 0.1), sd * (v0 - 0.15), sd * (v1 + 0.15)),
          g = openable(env, c);
        if (!g || g.hi > y + 0.45 || g.y < y - 0.9) continue;
        if (!env.street(...F.p(u0 + dir * (run + 1), sd * v0), o.reach || 3)) continue;
        const [pl, ph] = env.relief(
          F.box(u0 + dir * (run + 0.1), u0 + dir * (run + 1.7), sd * (v0 - 0.4), sd * (v1 + 0.4)),
        );
        if (!g || y - pl > 0.3 || ph - y > 0.06) continue;
        hit = [sh, dir, u0, run, y, g, c, q];
        break;
      }
      if (hit) break;
    }
    if (!hit) {
      ok = false;
      break;
    }
    const [sh, dir, u0, run, y, g, c, q] = hit;
    en.push([u0, u0 + dir * run, sd * v0, sd * v1, y, sd * (v0 - (o.side ? o.gap + 0.1 : 0.4))]);
    cut.push({ i: g.i, q: c });
    rm.push([Math.min(-a, sh - a), sd * v0, Math.max(a, sh + a), sd * v1]);
    rm[0][sd > 0 ? 3 : 1] = sd * v1;
    en.at(-1).keep = q;
  }
  if (!ok) return null;
  for (const [u0, v0, u1, v1] of rm)
    for (let i = 0; i <= 6; i++)
      for (let j = 0; j <= 6; j++)
        if (env.H.at(...F.p(u0 + ((u1 - u0) * i) / 6, v0 + ((v1 - v0) * j) / 6)) < ce + 0.2) return null; // the hill must cover the roof
  for (const { i } of cut)
    if (i >= 0 && !steady(env, i, [...(env.cuts?.get(i) || []), ...cut.filter((c) => c.i === i).map((c) => c.q)]))
      return null;
  const box = F.box(-2, 2, rm[0][1], rm[0][3]);
  if (env.own(box, 10) || env.wet(box, 6)) return null;
  const xx = r2(x),
    zz = r2(z);
  return {
    under: 1,
    F,
    cut,
    keep: en.map((q) => q.keep),
    clear: en.map((q) => [q.keep, q[4] - 0.2]),
    rec: (id, info) => ({
      x: xx,
      z: zz,
      id,
      k: 'under',
      ux: Math.round(ux * 1e6) / 1e6,
      uz: Math.round(uz * 1e6) / 1e6,
      f: r3(f),
      ce: r3(ce),
      rm: rm.map((q) => q.map(r3)),
      en: en.map((q) => [...q].map(r3)),
      ...info,
      sd: hashN(Math.round(x * 10), Math.round(z * 10)) & 0xffff,
    }),
  };
}
/** Cuts holes into a block ground item (extras `ground`). The first outline is kept in `o`, so that the stage may run again. */
export function openBlock(env, i, quads) {
  const it = env.ground[i],
    src = it.o || it.p,
    tri = (p) => {
      const o = [];
      for (let k = 0; k < p.length; k += 3) o.push([p[k], p[k + 1], p[k + 2]]);
      return o;
    },
    H = quads.map((q) => {
      let c = corners(q).map(([x, z]) => [
        Math.round((x - it.x) * 100),
        Math.round((z - it.z) * 100),
        Math.round(env.block(x, z).y * 100),
      ]);
      if (signedArea(c) > 0) c = c.reverse();
      return c;
    });
  return { ...it, o: src, p: bridge(tri(src), H).flat() };
}
export { D, Frame, zoneOf, Z };
