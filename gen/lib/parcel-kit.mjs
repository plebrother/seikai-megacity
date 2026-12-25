// Lots inside one block. A Block knows its outline, the streets along it, obstacles and the lots placed so far, and never lets two of them overlap.
// Pattern modules may export layoutBlock(block, kit, { fill, voids, dims }) to arrange a block themselves; see docs/ARCHITECTURE.md section 9. Ready-made arrangements:
//   b.row(side, D.next, D.min, { dmax, keep, rear })   lots side by side along a street; keep = depth left for the row behind, rear = second row reached by 2 to 3 m wide passages (flag lots)
//   b.ring(D, { depth })                                closed perimeter along all streets, free court in the middle
//   b.whole({ w, d })                                   the largest rectangle of the block as one lot, front to the most important street
//   b.spot({ w: [min, wish, max], d: [...], on })       best place for one lot of a wished size: { strip, side, a, b, d } or null;   b.special(use, range, opt) puts a special lot there
//   b.slabs({ yaw, height, w, d })                      parallel rows of slabs facing south, 1.8 heights apart
//   b.estate({ next })                                  large site with one to four towers, garden and garage
//   b.infill(D, { empty })                              lots of the usual size on the land left over in the middle
//   b.band(yaw, v0, v1, wmin)                           free stretches of a strip of land across the block, the basis of slabs()
// where D = dims(zone, b.int, side.cls, b.rng, b.thick) and side is one of b.sides (street fronts have open = true; W = width of the road with sidewalks, x = kind of a character street or '').
import { inPoly, area, SpatialGrid } from '../../core/geo.js';
import { groundRange, groundAt } from '../../core/ground.js';
import { LAYER, ROADS as R, BFLAG } from '../../core/constants.js';
export const GAP = 0.015; // every lot is this much smaller than its place on each side, so that neighbours never share a plane
const CLW = {
  [R.TRUNK]: 1.6,
  [R.BOULEVARD]: 1.6,
  [R.AVENUE]: 1.5,
  [R.COLLECTOR]: 1.25,
  [R.STREET]: 1,
  [R.LANE]: 0.9,
  [R.ALLEY]: 0.65,
  [R.MOUNTAIN]: 1,
  [R.INDUSTRIAL]: 1.3,
  [R.PEDESTRIAN]: 1.4,
  [R.STAIR]: 0.4,
  [R.SERVICE]: 0.8,
};
export const mainness = (cls) =>
  cls <= R.AVENUE
    ? 1
    : cls === R.COLLECTOR || cls === R.INDUSTRIAL || cls === R.PEDESTRIAN
      ? 0.75
      : cls === R.STREET || cls === R.MOUNTAIN
        ? 0.55
        : 0.3;

export class Block {
  /** o: { rings: [[x, z, y, label]...] (first = outline, positive area), G: ground surface or null, H: terrain, cls(edge), open(edge), width(edge), street(edge), zone, zoneAt, intAt, int, area, rng, obs: [{x,z,yaw,w,d}] } */
  constructor(o) {
    Object.assign(this, o);
    this.poly = o.rings[0];
    this.holes = o.rings.slice(1);
    this.lots = [];
    this.flat = o.G ? Math.max(...o.G.Y) - Math.min(...o.G.Y) < 0.03 : false;
    this.S = [];
    for (const r of o.rings)
      for (let i = 0; i < r.length; i++) {
        const a = r[i],
          b = r[(i + 1) % r.length];
        this.S.push([a[0], a[1], b[0], b[1]]);
      }
    for (const q of o.obs || []) this.solid(q);
    this.sides = this.findSides();
  }
  solid(q) {
    const c = corners(q);
    for (let i = 0; i < 4; i++) this.S.push([c[i][0], c[i][1], c[(i + 1) % 4][0], c[(i + 1) % 4][1]]);
  }
  inside(x, z) {
    return inPoly(this.poly, x, z) && !this.holes.some((h) => inPoly(h, x, z));
  }
  free(x, z) {
    return (
      this.inside(x, z) && !(this.obs || []).some((q) => within(q, x, z)) && !this.lots.some((q) => within(q, x, z))
    );
  }
  /** Pieces of outline between corners. { pts: [x, z, road height], s: arc length, L, e: main street edge id or -1, cls, open, kind: 'street' | 'water' | 'park' | ..., W: width of the road with sidewalks, x: character street, prev, next: neighbours around the ring }. Walking along a side the block lies on the left in (x, z). */
  findSides() {
    const out = [];
    for (const ring of this.rings) {
      const n = ring.length,
        dir = (i) => {
          const a = ring[i],
            b = ring[(i + 1) % n];
          return Math.atan2(b[1] - a[1], b[0] - a[0]);
        },
        len = (i) => {
          const a = ring[i],
            b = ring[(i + 1) % n];
          return Math.hypot(b[0] - a[0], b[1] - a[1]);
        },
        turn = (a, b) => {
          let d = b - a;
          d -= Math.round(d / 6.283185307) * 6.283185307;
          return d;
        },
        kind = (l) => (l >= 0 ? 'street' : KIND[l] || 'corner');
      const main = [];
      for (let i = 0; i < n; i++) if (ring[i][3] !== -1 && len(i) > 0.3) main.push(i);
      if (!main.length) continue;
      const m = main.length,
        brk = main.map((i, k) => {
          const p = main[(k + m - 1) % m];
          if (kind(ring[i][3]) !== kind(ring[p][3])) return true;
          let sum = 0,
            lc = 0;
          for (let j = p; j !== i; j = (j + 1) % n) {
            sum += turn(dir(j), dir((j + 1) % n));
            if (j !== p) lc += len(j);
          }
          return Math.abs(sum) > 0.45 || (lc > 1 && Math.abs(sum) > 0.3);
        });
      let k0 = brk.indexOf(true);
      if (k0 < 0) {
        k0 = 0;
        brk[0] = true;
      }
      let cur = null;
      for (let q = 0; q < m; q++) {
        const k = (k0 + q) % m,
          i = main[k],
          a = ring[i],
          b = ring[(i + 1) % n];
        if (brk[k]) {
          cur = { pts: [a], lab: new Map(), kind: kind(a[3]), start: i };
          out.push(cur);
        } else {
          const last = cur.pts[cur.pts.length - 1];
          for (let j = (cur.end + 1) % n; j !== i; j = (j + 1) % n) cur.pts.push(ring[j]);
          if (Math.hypot(last[0] - a[0], last[1] - a[1]) > 1e-6) cur.pts.push(a);
        }
        cur.pts.push(b);
        cur.end = i;
        cur.lab.set(a[3], (cur.lab.get(a[3]) || 0) + len(i));
      }
      for (const s of out)
        if (!s.s) {
          s.s = [0];
          for (let i = 1; i < s.pts.length; i++)
            s.s.push(s.s[i - 1] + Math.hypot(s.pts[i][0] - s.pts[i - 1][0], s.pts[i][1] - s.pts[i - 1][1]));
          s.L = s.s[s.s.length - 1];
          s.e = [...s.lab].sort((a, b) => b[1] - a[1])[0][0];
          s.cls = s.e >= 0 ? this.cls(s.e) : -1;
          s.open = s.e >= 0 && this.open(s.e);
          s.weight = s.L * (s.open ? (CLW[s.cls] ?? 1) : 0);
          s.W = s.e >= 0 ? (this.width?.(s.e) ?? 6) : 0;
          s.x = s.e >= 0 ? this.street?.(s.e) || '' : '';
          s.ring = ring;
        }
    }
    for (const r of this.rings) {
      const l = out.filter((s) => s.ring === r);
      l.forEach((s, i) => {
        s.prev = l[(i + l.length - 1) % l.length];
        s.next = l[(i + 1) % l.length];
      });
    }
    return out;
  }
  at(side, s) {
    const { pts, s: S } = side;
    let i = 1;
    while (i < pts.length - 1 && S[i] < s) i++;
    const t = Math.max(0, Math.min(1, (s - S[i - 1]) / (S[i] - S[i - 1] || 1))),
      a = pts[i - 1],
      b = pts[i];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, i - 1];
  }
  /** Rectangle standing on side from arc position a to b. Returns { x0, z0 (point at a on the front line), ux, uz (along the side), nx, nz (into the block), w, free (metres to the next thing behind the front) }. */
  strip(side, a, b, reach = 1e9) {
    const A = this.at(side, a),
      B = this.at(side, b),
      w = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (w < 0.2) return null;
    const ux = (B[0] - A[0]) / w,
      uz = (B[1] - A[1]) / w,
      nx = -uz,
      nz = ux;
    let bulge = 0;
    for (let i = A[3] + 1; i <= B[3]; i++) {
      const p = side.pts[i],
        v = (p[0] - A[0]) * nx + (p[1] - A[1]) * nz;
      if (v > bulge) bulge = v;
    }
    const x0 = A[0] + nx * bulge,
      z0 = A[1] + nz * bulge;
    return { x0, z0, ux, uz, nx, nz, w, bulge, free: this.clear(x0, z0, ux, uz, nx, nz, w, reach) };
  }
  /** Metres from the line (x0, z0) + (ux, uz) * [0, w] in direction (nx, nz) to the next outline, lot or obstacle. */
  clear(x0, z0, ux, uz, nx, nz, w, reach = 1e9) {
    const u0 = 0.02,
      u1 = w - 0.02;
    let free = reach;
    for (const q of this.S) {
      const au = (q[0] - x0) * ux + (q[1] - z0) * uz,
        bu = (q[2] - x0) * ux + (q[3] - z0) * uz;
      if ((au <= u0 && bu <= u0) || (au >= u1 && bu >= u1)) continue;
      const av = (q[0] - x0) * nx + (q[1] - z0) * nz,
        bv = (q[2] - x0) * nx + (q[3] - z0) * nz;
      if (av >= free && bv >= free) continue;
      const f = (u) => (Math.abs(bu - au) < 1e-9 ? Math.min(av, bv) : av + ((bv - av) * (u - au)) / (bu - au)),
        lo = Math.max(u0, Math.min(au, bu)),
        hi = Math.min(u1, Math.max(au, bu)),
        v = Math.min(f(lo), f(hi)),
        vm = Math.max(f(lo), f(hi));
      if (vm < 0.05) continue;
      if (v < free) free = v;
    }
    return Math.max(0, free);
  }
  /** Parts of a side where a strip of 1 m width has at least d metres of free depth: [[s0, s1, smallest depth, largest depth]...]. */
  gaps(side, d, wmin = 4, step = 1.5) {
    const n = Math.max(2, Math.ceil(side.L / step)),
      T = [],
      ds = side.L / n,
      ok = (s) => {
        const a = Math.max(0, s - 0.25),
          q = this.strip(side, a, Math.min(side.L, a + 0.5), 200);
        if (!q) return 0;
        const m = [q.x0 + (q.ux * q.w) / 2 + q.nx * 1.2, q.z0 + (q.uz * q.w) / 2 + q.nz * 1.2];
        return (this.obs || []).some((o) => within(o, m[0], m[1])) || this.lots.some((o) => within(o, m[0], m[1]))
          ? 0
          : q.free;
      };
    for (let i = 0; i <= n; i++) T.push(ok(i * ds));
    const out = [];
    let cur = null;
    const edge = (a, b, up) => {
      let lo = a,
        hi = b;
      for (let k = 0; k < 7; k++) {
        const m = (lo + hi) / 2;
        if (ok(m) >= d === up) hi = m;
        else lo = m;
      }
      return up ? hi : lo;
    };
    for (let i = 0; i <= n; i++)
      if (T[i] >= d) {
        if (!cur) out.push((cur = [i ? edge((i - 1) * ds, i * ds, true) : 0, side.L, T[i], T[i]]));
        cur[2] = Math.min(cur[2], T[i]);
        cur[3] = Math.max(cur[3], T[i]);
      } else if (cur) {
        cur[1] = edge((i - 1) * ds, i * ds, false);
        cur = null;
      }
    return out.filter((g) => g[1] - g[0] >= wmin);
  }
  /** Road height at the foot of a lot front. */
  level(side, a, b) {
    let hi = -1e9;
    for (const s of [a, (a + b) / 2, b]) hi = Math.max(hi, this.at(side, s)[2]);
    for (let i = 0; i < side.pts.length; i++) if (side.s[i] > a && side.s[i] < b) hi = Math.max(hi, side.pts[i][2]);
    return hi;
  }
  /** Places a lot. q: { x, z, yaw, w, d } (+z of the lot = front), o: { side, a, b, flags, use... }. Finds the base height. Returns the lot or null when it is too steep there. */
  put(q, o = {}) {
    if (this.hits(q)) return null;
    let h = this.seat(q, o);
    if (
      !this.flat &&
      this.G &&
      o.side &&
      !o.use &&
      !o.tower &&
      !(o.flags & BFLAG.INNER) &&
      q.d > 9 &&
      q.d < 36 &&
      q.w < 42 &&
      (!h || h.front < -2.9 || h.drop > (this.zone === 'VERTICAL' ? 8 : 5.6))
    ) {
      // steep ground: a shallower lot at the street stands lower, the land behind it becomes a terrace of its own
      let best = h && Math.max(0, -h.front - 2.9) + Math.max(0, h.drop - 5.6);
      if (best === null) best = 1e9;
      for (const f of [0.82, 0.68, 0.55, 0.45]) {
        const d = Math.max(this.shallow ?? 8.5, q.d * f);
        if (d > q.d - 0.4) break;
        const k = (q.d - d) / 2,
          r = { ...q, d, x: q.x + Math.sin(q.yaw) * k, z: q.z + Math.cos(q.yaw) * k },
          g = this.seat(r, o);
        if (!g) continue;
        const v = Math.max(0, -g.front - 2.9) + Math.max(0, g.drop - 5.6);
        if (v < best - 0.25) {
          best = v;
          h = g;
          o = { ...o, steep: 1 };
          o.q = r;
        }
        if (v < 0.01) break;
      }
      if (o.q) {
        q = o.q;
        o = { ...o };
        delete o.q;
      }
    }
    if (!h) return null;
    const lot = { ...q, ...o, ...h, flags: (o.flags || 0) | (h.drop > 2 ? BFLAG.SLOPE : 0), seg: this.S.length };
    this.lots.push(lot);
    this.solid({ ...q, w: q.w + 2 * GAP, d: q.d + 2 * GAP });
    return lot;
  }
  /** Base height of a lot: { y, front, drop } or null where the land is too steep for it. */
  seat(q, o) {
    const c = corners(q);
    let lo, hi;
    if (this.G) {
      if (this.flat) lo = hi = this.G.Y[0];
      else {
        [lo, hi] = groundRange(this.G, c);
        if (!(hi > -1e8)) return null;
      }
      hi += LAYER.LOT - LAYER.BLOCK;
    } else {
      lo = Infinity;
      hi = -Infinity;
      const nu = Math.ceil(q.w / 2.5),
        nv = Math.ceil(q.d / 2.5);
      for (let u = 0; u <= nu; u++)
        for (let v = 0; v <= nv; v++) {
          const h = this.H.at(
            c[0][0] + ((c[1][0] - c[0][0]) * u) / nu + ((c[3][0] - c[0][0]) * v) / nv,
            c[0][1] + ((c[1][1] - c[0][1]) * u) / nu + ((c[3][1] - c[0][1]) * v) / nv,
          );
          if (h < lo) lo = h;
          if (h > hi) hi = h;
        }
      hi += 0.14;
    }
    const f = o.side ? this.at(o.side, (o.a + o.b) / 2)[2] + LAYER.LOT : hi,
      y = o.side ? Math.max(hi, this.level(o.side, o.a, o.b) + LAYER.LOT) : hi,
      front = Math.min(0, f - y),
      drop = y - lo + 0.35;
    return front < -(o.maxFront ?? (this.G && !(o.flags & BFLAG.INNER) && q.w < 42 ? 3 : 3.6)) ||
      drop > (o.maxDrop ?? 9)
      ? null
      : { y, front, drop };
  }
  /** Real plots leave no land over: lots take the strips behind and beside them, at most `deep` and `wide` of their own size. Lots with `fixed` or `use` stay as they are. */
  settle(deep, wide) {
    // the way to the door of a lot in the second row stays free: 3.2 m in front of it count as taken
    for (const l of this.lots) {
      if (l.side && !(l.flags & BFLAG.INNER)) continue;
      const c = Math.cos(l.yaw),
        s = Math.sin(l.yaw),
        hw = l.w / 2,
        hd = l.d / 2,
        g = Math.min(3.2, this.clear(l.x + s * hd - c * hw, l.z + c * hd + s * hw, c, -s, s, c, l.w, 6) - 0.06);
      if (!(g > 0.6)) continue;
      const p = corners({
        x: l.x + s * (hd + g / 2 + 0.02),
        z: l.z + c * (hd + g / 2 + 0.02),
        yaw: l.yaw,
        w: l.w - 0.1,
        d: g,
      });
      for (let i = 0; i < 4; i++) this.S.push([p[i][0], p[i][1], p[(i + 1) % 4][0], p[(i + 1) % 4][1]]);
    }
    for (let pass = 0; pass < 3; pass++)
      for (const l of this.lots) {
        if (l.fixed || l.use) continue;
        const c = Math.cos(l.yaw),
          s = Math.sin(l.yaw),
          hw = l.w / 2,
          hd = l.d / 2,
          D = (l.d0 ??= l.d) * (1 + deep),
          W = (l.w0 ??= l.w) * (1 + wide),
          M = 2 * GAP,
          q = { x: l.x, z: l.z, yaw: l.yaw, w: l.w, d: l.d };
        const b = Math.min(
          D - l.d,
          (this.clear(l.x - s * hd - c * hw, l.z - c * hd + s * hw, c, -s, -s, -c, l.w, 14) - M) * (pass ? 1 : 0.5),
        );
        if (b > 0.15) {
          q.d += b;
          q.x -= (s * b) / 2;
          q.z -= (c * b) / 2;
        }
        if (pass)
          for (const k of [1, -1]) {
            const f = Math.min(
              W - q.w,
              this.clear(
                q.x + c * k * (q.w / 2) - s * (q.d / 2),
                q.z - s * k * (q.w / 2) - c * (q.d / 2),
                s,
                c,
                c * k,
                -s * k,
                q.d,
                9,
              ) -
                M -
                (l.trim || 0),
            );
            if (f > 0.8) {
              q.w += f;
              q.x += (c * k * f) / 2;
              q.z -= (s * k * f) / 2;
            }
          }
        if (q.w === l.w && q.d === l.d) continue;
        const own = this.S.splice(l.seg, 4, FAR, FAR, FAR, FAR),
          f = l.side && q.w > l.w ? this.frontage(q) : null,
          o =
            f && f.side === l.side
              ? { ...l, ...f, flags: (l.flags & ~(BFLAG.CORNER | BFLAG.SIDE_L | BFLAG.SIDE_R)) | f.flags }
              : l,
          h = this.hits(q, true) ? null : this.seat(q, o);
        if (!h || h.drop > Math.max(2.4, l.drop + 0.6) || h.front < Math.min(-2.9, l.front - 0.1))
          this.S.splice(l.seg, 4, ...own);
        else {
          Object.assign(l, o, q, h);
          const p = corners({ ...q, w: q.w + M, d: q.d + M });
          for (let i = 0; i < 4; i++) this.S[l.seg + i] = [p[i][0], p[i][1], p[(i + 1) % 4][0], p[(i + 1) % 4][1]];
        }
      }
  }
  /** Does the outline, a lot or an obstacle reach into a rectangle (more than 4 mm)? The last word on every lot: nothing ever overlaps. own: q is a lot that is there already. */
  hits(q, own) {
    const c = Math.cos(q.yaw),
      s = Math.sin(q.yaw),
      hu = q.w / 2 - 0.004,
      hv = q.d / 2 - 0.004,
      R = Math.hypot(hu, hv);
    for (const p of this.S) {
      const x0 = p[0] - q.x,
        z0 = p[1] - q.z,
        x1 = p[2] - q.x,
        z1 = p[3] - q.z;
      if ((x0 > R && x1 > R) || (x0 < -R && x1 < -R) || (z0 > R && z1 > R) || (z0 < -R && z1 < -R)) continue;
      const a = x0 * c - z0 * s,
        b = x0 * s + z0 * c,
        d = x1 * c - z1 * s - a,
        e = x1 * s + z1 * c - b;
      let t0 = 0,
        t1 = 1;
      if (Math.abs(d) < 1e-9) {
        if (Math.abs(a) >= hu) continue;
      } else {
        const u = (-hu - a) / d,
          v = (hu - a) / d;
        t0 = Math.max(t0, Math.min(u, v));
        t1 = Math.min(t1, Math.max(u, v));
      }
      if (Math.abs(e) < 1e-9) {
        if (Math.abs(b) >= hv) continue;
      } else {
        const u = (-hv - b) / e,
          v = (hv - b) / e;
        t0 = Math.max(t0, Math.min(u, v));
        t1 = Math.min(t1, Math.max(u, v));
      }
      if (t1 > t0) return true;
    }
    return !own && !this.free(q.x, q.z);
  }
  /** Lot on a strip: front on the street, depth d. inset: metres the front stays behind the street line, trim: metres left free on both sides (dense quarters, so that fronts and flanks never line up). */
  putStrip(st, d, o = {}) {
    return this.putAt(st, 0, st.w, 0, d, o);
  }
  /** Lot on the part [u0, u1] x [v0, v1] of a strip (u along the street, v away from it). */
  putAt(st, u0, u1, v0, v1, { inset = 0, trim = 0, ...o } = {}) {
    const w = u1 - u0 - 2 * GAP - 2 * trim,
      d = v1 - v0 - 2 * GAP - inset,
      m = (u0 + u1) / 2,
      v = (v0 + inset + v1) / 2;
    if (w < 2 || d < 2) return null;
    return this.put(
      { x: st.x0 + st.ux * m + st.nx * v, z: st.z0 + st.uz * m + st.nz * v, yaw: Math.atan2(-st.nx, -st.nz), w, d },
      trim ? { ...o, trim } : o,
    );
  }
  /** Corner flags of a lot from a to b on a side: only where the next side is a street too. */
  corner(side, a, b) {
    const c0 = a < 0.8 && side.prev?.open,
      c1 = b > side.L - 0.8 && side.next?.open;
    return (c0 ? BFLAG.CORNER | BFLAG.SIDE_R : 0) | (c1 ? BFLAG.CORNER | BFLAG.SIDE_L : 0);
  }
  /** A row of lots along a side. dims(k, rng) -> { w, d, zone?, tab? } wishes for the next lot; min: { w, d }; opt: dmax; half: share the depth with the opposite row; keep: depth left for the row behind (instead of half);
   *  rear: { d: [d0, d1], chance } puts a second row behind the first where the block is deep enough, reached by passages of 2.6 m; on(k, lot no) -> options of put(); gap: [g0, g1] free width between the houses, inset: largest step of the fronts, skip: share of the places left open. */
  row(
    side,
    dims,
    min,
    {
      dmax = 40,
      half = true,
      keep = 0,
      rear = null,
      on = () => ({}),
      flags = 0,
      gap = null,
      inset = 0,
      skip = 0,
      from = 0,
      to = 1e9,
    } = {},
  ) {
    let made = 0;
    const { rng } = this,
      share = rng.f(0.44, 0.56),
      POLE = 2.6;
    const depth = (T, k) => {
      let d = Math.min(k.d, dmax);
      if (keep && T < d + keep + min.d * 0.3)
        d = T - keep >= min.d ? Math.min(d, T - keep) : T <= dmax * 1.3 ? T : T / 2;
      else if (!keep && half && T < Math.max(d * 2 + min.d * 0.6, Math.min(dmax, d * 1.35) * 2) && T >= min.d * 2)
        d = Math.max(min.d, Math.min(T - min.d, T * share));
      else if (T < d + min.d * 0.55) d = T <= dmax * 1.25 ? T : T / 2;
      return Math.min(d, T);
    };
    const opts = (k, i, a, b, w = b - a) => ({
      side,
      a,
      b,
      inset: inset ? rng.f(0, inset) : 0,
      trim: gap ? Math.min(rng.f(gap[0], gap[1]) / 2, Math.max(0.02, (w - min.w - 2 * GAP - 0.01) / 2)) : 0,
      flags: flags | this.corner(side, a, b),
      ...on(k, i),
    }); // the gap never makes a lot narrower than the narrowest house
    for (const G of this.gaps(side, min.d, min.w)) {
      const g = [Math.max(G[0], from), Math.min(G[1], to)],
        len = g[1] - g[0];
      if (len < min.w) continue;
      const W = [];
      let sum = 0;
      while (sum < len - min.w * 0.5 && W.length < 400) {
        const k = dims(W.length, rng);
        W.push(k);
        sum += k.w;
      }
      if (W.length > 1 && sum - len > W[W.length - 1].w * 0.55) sum -= W.pop().w;
      while (W.length > 1 && (Math.min(...W.map((k) => k.w)) * len) / sum < min.w * 1.015) sum -= W.pop().w;
      const f = len / sum;
      let a = g[0],
        c = g[0];
      for (let i = 0; i < W.length; i++) {
        const k = W[i],
          q = W[i + 1];
        if (rear && q && rng.chance(rear.chance ?? 0.8)) {
          const b = Math.min(g[1], c + (k.w + q.w) * f),
            st = this.strip(side, a, b, 90),
            d = st ? Math.min(k.d, dmax) : 0,
            dr = st ? Math.min(rear.d[1], st.free - d - (rear.keep ?? 0)) : 0; // two houses, a passage between them, one or two houses behind
          if (st && dr >= rear.d[0] && st.w > min.w * 1.7 + POLE && !this.crowded(st, d + dr)) {
            const u = (st.w - POLE) * (k.w / (k.w + q.w)),
              n = st.w >= min.w * 2.3 ? 2 : 1,
              m = a + ((b - a) * u) / st.w;
            if (this.putAt(st, 0, u, 0, d, { ...opts(k, i, a, m), fixed: 1 })) made++;
            if (
              this.putAt(st, u + POLE, st.w, 0, d, {
                ...opts(q, i + 1, b - ((b - a) * (st.w - u - POLE)) / st.w, b),
                fixed: 1,
              })
            )
              made++;
            for (let e = 0; e < n; e++)
              if (
                this.putAt(st, (st.w * e) / n, (st.w * (e + 1)) / n, d, d + dr, {
                  zone: this.zone,
                  tab: this.zone,
                  flags: BFLAG.INNER,
                  flag: 1,
                  maxFront: 5,
                })
              )
                made++;
            a = c = b;
            i++;
            continue;
          }
        }
        c += k.w * f;
        const b = Math.min(g[1], c),
          st = skip && rng.chance(skip) ? null : this.strip(side, a, b, dmax * 2 + 6);
        if (st && q && st.w - 2 * GAP - (gap ? 0.04 : 0) < min.w && b - a < min.w * 1.6) continue; // the front bends and leaves less than the narrowest house: the next lot takes this piece too
        if (st && st.w >= min.w * 0.7) {
          const d = depth(st.free, k);
          if (d >= min.d * 0.9 && !this.crowded(st, d) && this.putStrip(st, d, opts(k, i, a, b, st.w))) made++;
        }
        a = b;
      }
    }
    return made;
  }
  /** Closed perimeter: lots of equal depth along every street, the middle stays a court. */
  ring(D, { depth = 20, on = (k) => ({ zone: k.zone, tab: k.tab }), ...opt } = {}) {
    let n = 0;
    for (const s of this.sides.filter((q) => q.open && q.L > 8).sort((p, q) => q.weight - p.weight))
      n += this.row(
        s,
        (k, r) => ({ ...D.next(k, r), d: depth }),
        { w: D.min.w, d: Math.min(depth * 0.8, D.min.d) },
        { dmax: depth * 1.15, half: false, on, ...opt },
      );
    return n;
  }
  /** Side flags from the place itself: a flank that stands within 3 m of another street is a street front, also where the lot does not begin exactly at the corner. */
  flanks(l) {
    const inner = !l.side || l.flags & BFLAG.INNER,
      c = Math.cos(l.yaw),
      s = Math.sin(l.yaw);
    let fl = 0;
    for (const [sd, bit] of [
      [-1, BFLAG.SIDE_L],
      [1, BFLAG.SIDE_R],
    ]) {
      if (l.flags & bit) continue;
      let n = 0;
      for (const v of [-0.3, 0, 0.3]) {
        const lx = (sd * l.w) / 2,
          lz = v * l.d,
          x = l.x + lx * c + lz * s,
          z = l.z - lx * s + lz * c,
          h = this.nearSide(x, z);
        if (h && h.side !== l.side && h.d < 3 && ((h.x - x) * c - (h.z - z) * s) * sd > -0.2) n++;
      }
      if (n > 1) fl |= inner ? bit : bit | BFLAG.CORNER;
    }
    return fl;
  }
  /** Finds the street in front of a rectangle and tells whether streets run along its flanks: { side, a, b, flags } or null when no street is within reach metres. */
  frontage(q, reach = 4) {
    const c = corners(q),
      mid = (i, j) => [(c[i][0] + c[j][0]) / 2, (c[i][1] + c[j][1]) / 2],
      at = (p) => this.nearSide(p[0], p[1]),
      f = at(mid(2, 3));
    if (!f || f.d > reach) return null;
    const A = this.arcAt(f.side, c[2][0], c[2][1]),
      B = this.arcAt(f.side, c[3][0], c[3][1]);
    let fl = 0;
    for (const [i, j, k] of [
      [3, 0, BFLAG.SIDE_L],
      [1, 2, BFLAG.SIDE_R],
    ]) {
      const h = at(mid(i, j));
      if (h && h.d < reach && h.side !== f.side) fl |= k | BFLAG.CORNER;
    }
    return { side: f.side, a: Math.min(A, B), b: Math.max(A, B), flags: fl };
  }
  arcAt(side, x, z) {
    let b = null;
    for (let i = 1; i < side.pts.length; i++) {
      const p = side.pts[i - 1],
        q = side.pts[i],
        dx = q[0] - p[0],
        dz = q[1] - p[1],
        t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz || 1))),
        d = Math.hypot(p[0] + dx * t - x, p[1] + dz * t - z);
      if (!b || d < b.d) b = { d, s: side.s[i - 1] + (side.s[i] - side.s[i - 1]) * t };
    }
    return b ? b.s : 0;
  }
  /** The largest free rectangle as one lot, front to the most important street it touches. w, d: [smallest, largest]. Returns the lot or null. */
  whole({ w = [20, 130], d = [20, 110], share = 0, ...o } = {}) {
    const q = this.voids(Math.min(w[0], d[0]), Math.max(w[1], d[1]), 1)[0];
    if (!q) return null;
    let best = null;
    for (let k = 0; k < 4; k++) {
      const r = { x: q.x, z: q.z, yaw: q.yaw + (k * Math.PI) / 2, w: k % 2 ? q.d : q.w, d: k % 2 ? q.w : q.d };
      this.grow(r, w[1], d[1]);
      const f = this.frontage(r);
      if (r.w < w[0] || r.d < d[0]) continue;
      const s = (f ? 1 + f.side.weight * mainness(f.side.cls) : 0.2) * Math.sqrt(r.w * r.d);
      if (!best || s > best.s) best = { s, r, f };
    }
    if (!best || best.r.w * best.r.d < share * this.area) return null;
    const { r, f } = best;
    return this.put({ ...r, w: r.w - 2 * GAP, d: r.d - 2 * GAP }, { ...(f || { flags: BFLAG.INNER }), ...o });
  }
  /** Pushes the sides of a rectangle outwards until they meet something or the largest size is reached; cuts it down to that size, front edge first. */
  grow(q, wmax, dmax) {
    const E = 0.03,
      c = Math.cos(q.yaw),
      s = Math.sin(q.yaw),
      X = [c, -s],
      Z = [s, c];
    for (const [n, u, along, k] of [
      [Z, X, 'd', 1],
      [Z, X, 'd', -1],
      [X, Z, 'w', 1],
      [X, Z, 'w', -1],
    ]) {
      const cross = along === 'd' ? 'w' : 'd',
        lim = along === 'd' ? dmax : wmax,
        x0 = q.x + n[0] * k * (q[along] / 2) - u[0] * (q[cross] / 2),
        z0 = q.z + n[1] * k * (q[along] / 2) - u[1] * (q[cross] / 2),
        f = Math.max(0, Math.min(lim - q[along], this.clear(x0, z0, u[0], u[1], n[0] * k, n[1] * k, q[cross], 60) - E));
      q[along] += f;
      q.x += (n[0] * k * f) / 2;
      q.z += (n[1] * k * f) / 2;
    }
    if (q.d > dmax) {
      const m = q.d - dmax;
      q.d = dmax;
      q.x += (Z[0] * m) / 2;
      q.z += (Z[1] * m) / 2;
    }
    if (q.w > wmax) q.w = wmax;
    return q;
  }
  /** Best place for one lot. w, d: [smallest, wished, largest]; on: 'main' prefers wide roads, 'calm' quiet ones; corner: 1 prefers corners. Returns { strip, side, a, b, d, flags } or null. */
  spot({ w, d, on = '', corner = 0 }) {
    let best = null;
    for (const s of this.sides) {
      if (!s.open || s.L < w[0]) continue;
      const m = mainness(s.cls),
        pref = on === 'main' ? 0.5 + m : on === 'calm' ? 1.35 - m * 0.6 : 1;
      for (const g of this.gaps(s, d[0], w[0], 3)) {
        const L = g[1] - g[0],
          W = L < w[1] * 1.25 ? Math.min(L, w[2]) : w[1];
        for (const a of L - W < 1 ? [g[0]] : [g[0], g[1] - W, g[0] + (L - W) * 0.5]) {
          let b = a + W,
            st = this.strip(s, a, b, d[2] + 60);
          if (!st || st.w < w[0]) continue;
          let D = st.free < d[1] * 1.3 ? Math.min(st.free, d[2]) : d[1];
          if (D < d[0] || this.crowded(st, D)) continue;
          const c = this.corner(s, a, b),
            v =
              pref *
              Math.min(1, W / w[1]) *
              Math.min(1, D / d[1]) *
              (1 + (c && corner ? 0.4 : 0) + (a > g[0] + 1 && b < g[1] - 1 ? -0.15 : 0));
          if (!best || v > best.v) best = { v, strip: st, side: s, a, b, d: D, flags: c };
        }
      }
    }
    return best;
  }
  /** Puts a special lot (src/buildings/uses.js) on its best place. r: [w0, w1, d0, d1] of the use, wish: { w, d2, on }. Returns the lot or null. */
  special(use, r, { w = (r[0] + r[1]) / 2, d2 = (r[2] + r[3]) / 2, on = '', zone = this.zone, ...o } = {}) {
    const q = this.spot({
      w: [r[0], Math.max(r[0], Math.min(r[1], w)), r[1]],
      d: [r[2], Math.max(r[2], Math.min(r[3], d2)), r[3]],
      on,
      corner: on === 'main' ? 1 : 0,
    });
    return (
      q &&
      this.putStrip(q.strip, q.d, {
        side: q.side,
        a: q.a,
        b: q.b,
        flags: q.flags,
        use,
        zone,
        maxFront: 5,
        maxDrop: 10,
        ...o,
      })
    );
  }
  /** Free stretches [[u0, u1]...] of the strip v0..v1 in the frame of yaw: u along the local x axis, v along the facing direction, both from the world origin. */
  band(yaw, v0, v1, wmin = 10) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      I = [];
    for (const q of this.S) {
      const va = q[0] * s + q[1] * c,
        vb = q[2] * s + q[3] * c;
      if (Math.max(va, vb) <= v0 + 1e-6 || Math.min(va, vb) >= v1 - 1e-6) continue;
      const ua = q[0] * c - q[1] * s,
        ub = q[2] * c - q[3] * s,
        f = (v) => (Math.abs(vb - va) < 1e-9 ? ua : ua + ((ub - ua) * (v - va)) / (vb - va)),
        at = (v) => f(Math.max(Math.min(va, vb), Math.min(Math.max(va, vb), v))),
        flat = Math.abs(vb - va) < 1e-9,
        x = flat ? ua : at(v0),
        y = flat ? ub : at(v1);
      I.push([Math.min(x, y), Math.max(x, y)]);
    }
    I.sort((a, b) => a[0] - b[0]);
    const out = [];
    let e = null;
    for (const i of I) {
      if (e !== null && i[0] - e > wmin) {
        const u = (e + i[0]) / 2,
          v = (v0 + v1) / 2;
        if (this.free(u * c + v * s, -u * s + v * c)) out.push([e + 0.03, i[0] - 0.03]);
      }
      e = e === null ? i[1] : Math.max(e, i[1]);
    }
    return out;
  }
  /** Parallel rows of slabs facing south (yaw 0 = south, turned with the grid by at most 30 degrees), spacing times their height apart. w: [shortest, usual, longest], d: depth of the lots, height: of the slabs (number or function of the row). */
  slabs({
    yaw = 0,
    height = 13.5,
    body = 10,
    w = [45, 58, 110],
    d = [24, 36],
    gap = [5, 10],
    spacing = 1.8,
    margin = 1.5,
    on = () => ({}),
  } = {}) {
    const { rng } = this,
      c = Math.cos(yaw),
      s = Math.sin(yaw);
    let a = 1e9,
      b = -1e9,
      n = 0;
    for (const p of this.poly) {
      const v = p[0] * s + p[1] * c;
      a = Math.min(a, v);
      b = Math.max(b, v);
    }
    const V = b - a - 2 * margin,
      H = (i) => (typeof height === 'function' ? height(i) : height),
      pitch = (i) => spacing * H(i) + body,
      lot = (i) => Math.max(d[0], Math.min(d[1], pitch(i) - 1));
    let rows = 0,
      sum = 0;
    while (sum + lot(rows) <= V && rows < 40) sum += pitch(rows++);
    const slack = rows ? (V - (sum - pitch(rows - 1) + lot(rows - 1))) / rows : 0;
    let v = b - margin - slack * 0.3;
    for (let i = 0; i < rows; i++) {
      const D = lot(i);
      for (const g of this.band(yaw, v - D, v, w[0])) {
        const L = g[1] - g[0],
          k = Math.max(1, Math.round((L + gap[0]) / (w[1] * rng.f(0.85, 1.25) + gap[0])));
        let e = rng.f(gap[0], gap[1]),
          len = (L - e * (k - 1)) / k,
          m = k;
        if (len < w[0]) {
          m = Math.max(1, Math.floor((L + e) / (w[0] + e)));
          len = (L - e * (m - 1)) / m;
        }
        len = Math.min(len, w[2]);
        const x0 = g[0] + (L - len * m - e * (m - 1)) / 2;
        for (let j = 0; j < m; j++) {
          const u = x0 + j * (len + e) + len / 2,
            vm = v - D / 2,
            q = { x: u * c + vm * s, z: -u * s + vm * c, yaw, w: len - 2 * GAP, d: D - 2 * GAP },
            f = this.frontage(q, 6);
          if (this.put(q, { ...(f || { flags: BFLAG.INNER }), maxFront: 6, maxDrop: 10, ...on(i, j) })) n++;
        }
      }
      v -= pitch(i) + slack;
    }
    return n;
  }
  /** Large site of a housing company: towers with garden and garage. next(k, rng) -> { w, d } of a tower lot. n: number of towers. Returns the number built. */
  estate({ next, n = 1, on = () => ({}) }) {
    let made = 0;
    const S = this.sides.filter((q) => q.open && q.L > 30).sort((p, q) => q.weight - p.weight);
    for (let k = 0; k < n; k++) {
      const q = next(k, this.rng);
      let best = null;
      for (const s of S)
        for (const g of this.gaps(s, 30, 34, 4))
          for (const t of [0, 0.5, 1]) {
            const w = Math.min(q.w, g[1] - g[0]),
              a = g[0] + (g[1] - g[0] - w) * t,
              st = this.strip(s, a, a + w, 200);
            if (!st || st.w < 34 || st.free < 30) continue;
            const d = st.free < q.d * 1.2 ? Math.min(st.free, 60) : q.d;
            if (this.crowded(st, d)) continue;
            const x = st.x0 + (st.ux * st.w) / 2 + (st.nx * d) / 2,
              z = st.z0 + (st.uz * st.w) / 2 + (st.nz * d) / 2,
              near = Math.min(120, ...this.lots.filter((l) => l.tower).map((l) => Math.hypot(l.x - x, l.z - z))),
              v = (0.6 + mainness(s.cls)) * Math.sqrt(st.w * d) * (0.3 + near / 120) * (t === 0.5 ? 0.92 : 1);
            if (!best || v > best.v) best = { v, st, s, a, b: a + w, d };
          }
      if (!best) break;
      if (
        this.putStrip(best.st, best.d, {
          side: best.s,
          a: best.a,
          b: best.b,
          flags: this.corner(best.s, best.a, best.b),
          tower: 1,
          maxFront: 5,
          maxDrop: 10,
          ...on(k),
        })
      )
        made++;
      else break;
    }
    return made;
  }
  /** Fills the land left over in the middle with lots of the usual size (flag INNER). D: dims(); empty: share that becomes parking or stays free; count: number of free rectangles looked at. */
  infill(D, { min = 7, max = 80, count = 6, empty = 0.25, lane = 3, on = (k) => ({ zone: k.zone, tab: k.tab }) } = {}) {
    let n = 0;
    const { rng } = this;
    for (const q of this.voids(min, max, count)) {
      if (q.w < D.min.w || q.d < D.min.d * 0.9 || corners(q).some(([x, z]) => !this.inside(x, z))) continue;
      const k = D.next(0, rng),
        nu = Math.max(1, Math.round(q.w / k.w)),
        nr = Math.max(1, Math.round(q.d / k.d)),
        c = Math.cos(q.yaw),
        s = Math.sin(q.yaw),
        dd = (q.d - lane * Math.floor((nr - 1) / 2)) / nr,
        w = q.w / nu;
      let v = q.d / 2;
      for (let j = 0; j < nr; j++) {
        for (let i = 0; i < nu; i++) {
          if (rng.chance(empty)) continue;
          const x = (i + 0.5) * w - q.w / 2,
            z = v - dd / 2;
          if (
            this.put(
              {
                x: q.x + x * c + z * s,
                z: q.z - x * s + z * c,
                yaw: q.yaw + (j % 2 ? Math.PI : 0),
                w: w - 2 * GAP,
                d: dd - 2 * GAP,
              },
              { flags: BFLAG.INNER, maxFront: 6, ...on(k) },
            )
          )
            n++;
        }
        v -= dd + (j % 2 ? lane : 0);
      }
    } // two rows back to back, then a lane
    return n;
  }
  /** Does an obstacle or a lot lie over the strip without cutting its flanks? */
  crowded(st, d) {
    const p = [0.25, 0.75].flatMap((u) =>
      [0.2, 0.6, 0.95].map((v) => [st.x0 + st.ux * st.w * u + st.nx * d * v, st.z0 + st.uz * st.w * u + st.nz * d * v]),
    );
    return p.some(([x, z]) => !this.free(x, z));
  }
  /** Largest free rectangles away from the streets, biggest first: [{ x, z, yaw, w, d }], sides at least min, sizes at most max. */
  voids(min = 7, max = 60, count = 6) {
    const s0 = this.sides.reduce((a, b) => (b.L > (a?.L ?? 0) ? b : a), null);
    if (!s0) return [];
    const A = s0.pts[0],
      B = s0.pts[s0.pts.length - 1],
      l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1,
      ux = (B[0] - A[0]) / l,
      uz = (B[1] - A[1]) / l;
    let u0 = 1e9,
      u1 = -1e9,
      v0 = 1e9,
      v1 = -1e9;
    for (const p of this.poly) {
      const u = p[0] * ux + p[1] * uz,
        v = -p[0] * uz + p[1] * ux;
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
    }
    const c = Math.max(1.9, Math.min(5, Math.sqrt((u1 - u0) * (v1 - v0)) / 42)),
      nu = Math.floor((u1 - u0) / c),
      nv = Math.floor((v1 - v0) / c),
      F = new Uint8Array((nu + 1) * (nv + 1)),
      pt = (i, j) => {
        const u = u0 + i * c,
          v = v0 + j * c;
        return [u * ux - v * uz, u * uz + v * ux];
      };
    const E = [];
    for (const r of this.rings)
      for (let i = 0; i < r.length; i++) {
        const a = r[i],
          b = r[(i + 1) % r.length];
        E.push([
          a[0] * ux + a[1] * uz - u0,
          -a[0] * uz + a[1] * ux - v0,
          b[0] * ux + b[1] * uz - u0,
          -b[0] * uz + b[1] * ux - v0,
        ]);
      }
    for (let j = 0; j <= nv; j++) {
      const v = j * c,
        X = [];
      for (const e of E) if (e[1] > v !== e[3] > v) X.push(e[0] + ((v - e[1]) * (e[2] - e[0])) / (e[3] - e[1]));
      X.sort((a, b) => a - b);
      for (let k = 1; k < X.length; k += 2)
        F.fill(
          1,
          j * (nu + 1) + Math.max(0, Math.ceil(X[k - 1] / c)),
          j * (nu + 1) + Math.min(nu, Math.floor(X[k] / c)) + 1,
        );
    }
    for (const q of [...this.lots, ...(this.obs || [])]) {
      const u = q.x * ux + q.z * uz - u0,
        v = -q.x * uz + q.z * ux - v0,
        r = Math.hypot(q.w, q.d) / 2;
      for (let j = Math.max(0, Math.ceil((v - r) / c)); j <= Math.min(nv, (v + r) / c); j++)
        for (let i = Math.max(0, Math.ceil((u - r) / c)); i <= Math.min(nu, (u + r) / c); i++) {
          const p = pt(i, j);
          if (F[j * (nu + 1) + i] && within(q, p[0], p[1])) F[j * (nu + 1) + i] = 0;
        }
    }
    const out = [],
      ht = new Int32Array(nu + 2),
      mi = Math.ceil(min / c) + 1,
      mx = Math.floor(max / c) + 1;
    for (let r = 0; r < count; r++) {
      ht.fill(0);
      let best = null;
      for (let j = 0; j <= nv; j++) {
        for (let i = 0; i <= nu; i++) ht[i] = F[j * (nu + 1) + i] ? Math.min(mx, ht[i] + 1) : 0;
        const st = [];
        for (let i = 0; i <= nu + 1; i++) {
          const h = i <= nu ? ht[i] : 0;
          let s = i;
          while (st.length && st[st.length - 1][1] >= h) {
            const [k, q] = st.pop(),
              w = Math.min(mx, i - k);
            if (q >= mi && w >= mi) {
              const a = (q - 1) * (w - 1);
              if (!best || a > best.a) best = { a, i0: k, i1: k + w - 1, j0: j - q + 1, j1: j };
            }
            s = k;
          }
          st.push([s, h]);
        }
      }
      if (!best) break;
      const { i0, i1, j0, j1 } = best;
      for (let j = Math.max(0, j0 - 1); j <= Math.min(nv, j1 + 1); j++)
        for (let i = Math.max(0, i0 - 1); i <= Math.min(nu, i1 + 1); i++) F[j * (nu + 1) + i] = 0;
      const a = pt(i0, j0),
        b = pt(i1, j1);
      const q = this.trim({ x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, ux, uz, lu: (i1 - i0) * c, lv: (j1 - j0) * c });
      if (q && q.lu > min * 0.8 && q.lv > min * 0.8) out.push(q);
    }
    return out.map((q) => {
      const sd = this.nearSide(q.x, q.z),
        nx = sd ? sd.x - q.x : 0,
        nz = sd ? sd.z - q.z : 1,
        a = nx * q.ux + nz * q.uz,
        b = -nx * q.uz + nz * q.ux,
        turn = Math.abs(a) > Math.abs(b) * 1.2,
        ox = turn ? q.ux * Math.sign(a) : -q.uz * Math.sign(b || 1),
        oz = turn ? q.uz * Math.sign(a) : q.ux * Math.sign(b || 1);
      return { x: q.x, z: q.z, yaw: Math.atan2(ox, oz), w: (turn ? q.lv : q.lu) - 0.1, d: (turn ? q.lu : q.lv) - 0.1 };
    });
  }
  /** Makes a rectangle { x, z, ux, uz, lu, lv } smaller until no outline, lot or obstacle reaches into it. */
  trim(q) {
    for (let k = 0; k < 24; k++) {
      let cut = null;
      for (const s of this.S) {
        const f = (x, z) => [(x - q.x) * q.ux + (z - q.z) * q.uz, -(x - q.x) * q.uz + (z - q.z) * q.ux],
          a = f(s[0], s[1]),
          b = f(s[2], s[3]),
          hu = q.lu / 2,
          hv = q.lv / 2;
        let t0 = 0,
          t1 = 1,
          d = b[0] - a[0],
          e = b[1] - a[1],
          ok = true;
        for (const [p, r] of [
          [-d, a[0] + hu],
          [d, hu - a[0]],
          [-e, a[1] + hv],
          [e, hv - a[1]],
        ]) {
          if (Math.abs(p) < 1e-12) {
            if (r <= 0) ok = false;
          } else if (p < 0) t0 = Math.max(t0, r / p);
          else t1 = Math.min(t1, r / p);
        }
        if (!ok || t1 - t0 < 1e-9) continue;
        const u0 = a[0] + d * t0,
          u1 = a[0] + d * t1,
          v0 = a[1] + e * t0,
          v1 = a[1] + e * t1,
          c = [
            [hu - Math.min(u0, u1), 0],
            [hu + Math.max(u0, u1), 1],
            [hv - Math.min(v0, v1), 2],
            [hv + Math.max(v0, v1), 3],
          ]
            .map(([m, w]) => [m, w, m * (w < 2 ? q.lv : q.lu)])
            .sort((x, y) => x[2] - y[2])[0];
        if (c[0] < 1e-6) continue;
        if (!cut || c[2] > cut[2]) cut = c;
      }
      if (!cut) return q;
      const m = cut[0] + 0.02,
        w = cut[1],
        sg = w % 2 ? 1 : -1;
      if (w < 2) {
        q.lu -= m;
        q.x += (q.ux * sg * m) / 2;
        q.z += (q.uz * sg * m) / 2;
      } else {
        q.lv -= m;
        q.x += (-q.uz * sg * m) / 2;
        q.z += (q.ux * sg * m) / 2;
      }
      if (q.lu < 1 || q.lv < 1) return null;
    }
    return null;
  }
  nearSide(x, z) {
    let b = null;
    for (const s of this.sides) {
      if (!s.open) continue;
      for (let i = 1; i < s.pts.length; i++) {
        const p = s.pts[i - 1],
          q = s.pts[i],
          dx = q[0] - p[0],
          dz = q[1] - p[1],
          t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz || 1))),
          px = p[0] + dx * t,
          pz = p[1] + dz * t,
          d = Math.hypot(px - x, pz - z);
        if (!b || d < b.d) b = { d, x: px, z: pz, side: s };
      }
    }
    return b;
  }
  covered() {
    return this.lots.reduce((s, q) => s + q.w * q.d, 0);
  }
}
const FAR = [1e7, 1e7, 1e7, 1e7],
  KIND = { [-2]: 'water', [-3]: 'park', [-4]: 'landmark', [-5]: 'yard', [-6]: 'canal' };
/** Corners of a lot rectangle, positive area order in (x, z). */
export function corners(q) {
  const c = Math.cos(q.yaw),
    s = Math.sin(q.yaw),
    a = q.w / 2,
    b = q.d / 2;
  return [
    [-a, -b],
    [a, -b],
    [a, b],
    [-a, b],
  ].map(([x, z]) => [q.x + x * c + z * s, q.z - x * s + z * c]);
}
export const within = (q, x, z, m = 0) => {
  const D = q.w + q.d;
  if (Math.abs(x - q.x) > D || Math.abs(z - q.z) > D) return false;
  const c = Math.cos(q.yaw),
    s = Math.sin(q.yaw),
    dx = x - q.x,
    dz = z - q.z;
  return Math.abs(dx * c - dz * s) < q.w / 2 + m && Math.abs(dx * s + dz * c) < q.d / 2 + m;
};
export { area, SpatialGrid, groundAt };
