// Buildings that live on slopes (zone HILLSIDE, forest edge), the hot spring town 汤守 (style 'onsen') and the Mid-Levels 半山 (style 'midlevels').
// How it works: a lot is a set of DISJOINT boxes. plan.mass() cuts the lot into terraces (P.cell: rectangles with a height, later ones win; kind 'open' leaves the natural slope visible, for stilts and wild
// gardens) and puts building volumes on them (P.vol). Walls, tops and undersides are then drawn only where no other box touches them, so nothing is hidden and nothing overlaps.
// plan.dress() adds what is fixed to the walls and stands on the terraces. Every such thing claims its true 3D box first (P.put) and is left out when the place is taken, outside the lot or inside a wall.
// Heights: 0 = lot base (highest ground), P.F <= 0 street, -P.D foundation. The natural ground falls from 0 to about -P.D somewhere below the lot: visible floors below 0 stay above P.gy(z).
// All decisions come from private streams P.S(tag) and are the same on every lod.
import { fitHouse } from './farhouse.js';
import { M, FAR } from '../../core/matids.js';
import { BFLAG } from '../../core/constants.js';
import { mixHex } from '../../core/plantkit.js';
import {
  YARD,
  ivy,
  onSide,
  at,
  sweep,
  strip,
  beam,
  windowGeo,
  vary,
  railing,
  fence,
  door,
  rollerDoor,
  straightStair,
  gableRoof,
  hipRoof,
  leanTo,
  balcony,
  acUnit,
  pipeRun,
  meterBoxes,
  lampWall,
  laundry,
  laundryFrame,
  gardenShed,
  planterPot,
  noren,
  nobori,
  awning,
  antenna,
  mailboxes,
  bladeSigns,
  fasciaSign,
  pane,
  sash,
  vent,
  lantern,
  prop,
  roofClutter,
  parapet,
  shopFront,
  solarArray,
  roundedCorner,
  balconyStack,
  goods,
} from '../../core/buildkit.js';

export const family = 'hillside';
const TAU = Math.PI * 2,
  E = 1e-3,
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t,
  range = (n) => Array.from({ length: Math.max(0, n) }, (_, i) => i);
const ROCK = 0xb9bfb8,
  PALE = 0xd9dcd8,
  WHITE = 0xf4f2ec,
  STEEL = 0x7d8b9c,
  DARKWOOD = 0x7d5a44,
  RED = 0xd9563f,
  BARK = 0x9a7253;

// ================================================================================================ plan of a lot
class Plan {
  constructor(b, rng) {
    const F = Math.min(0, b.front || 0);
    Object.assign(this, {
      b,
      rng,
      X: b.w / 2,
      Z: b.d / 2,
      W: b.w,
      F,
      D: Math.max(b.drop || 0, F < -0.3 ? 0.2 - F : 0, 0.3),
      int: b.int ?? 0.5,
      V: [],
      C: [],
      soft: [],
      claims: [],
      items: [],
      gates: [],
      roofs: [],
      rails: [],
    });
    this.r = this.S('plan');
    this.m = this.r.sign();
    this.st = b.flags & BFLAG.SIDE_L ? 'l' : b.flags & BFLAG.SIDE_R ? 'r' : null;
    this.down = this.D > 2 && F > -1;
    this.up = F < -1; // slope falls away behind / rises behind the street
  }
  S(tag) {
    return this.rng.fork(tag);
  }
  /** Side name in the plan (before mirroring) to the real one. */
  sd(s) {
    return this.m > 0 ? s : s === 'l' ? 'r' : s === 'r' ? 'l' : s;
  }
  mx(a, c) {
    return this.m > 0 ? [a, c] : [-c, -a];
  }
  /** Building volume. o: hex, wm (wall material near), pat (pattern far, one id or {f,b,l,r}), near (pattern also near), fh, fl (a floor level), bay, top (kind of YARD | 'none' | 'roof'), under (colour of a visible underside). */
  vol(x0, x1, z0, z1, y0, y1, o = {}) {
    [x0, x1] = this.mx(x0, x1);
    if (x1 - x0 < 0.05 || z1 - z0 < 0.05 || y1 - y0 < 0.03) return null;
    const v = {
      x0,
      x1,
      z0,
      z1,
      y0,
      y1,
      kind: 'bld',
      wm: M.PLASTER,
      pat: M.WIN_PUNCHED,
      fh: this.b.floorH,
      fl: y0,
      bay: 2.8,
      top: 'roof',
      hex: WHITE,
      ...o,
    };
    this.V.push(v);
    return v;
  }
  slab(x0, x1, z0, z1, y, o = {}) {
    return this.vol(x0, x1, z0, z1, y - (o.th ?? 0.18), y, { kind: 'slab', hex: BARK, wm: M.WOOD, top: 'wood', ...o });
  }
  /** Piece of the ground at height y. kind: YARD | 'open' (natural slope) | 'none' (covered). */
  cell(x0, x1, z0, z1, y, kind = 'paving', o = {}) {
    [x0, x1] = this.mx(x0, x1);
    const c = {
      x0: Math.max(x0, -this.X),
      x1: Math.min(x1, this.X),
      z0: Math.max(z0, -this.Z),
      z1: Math.min(z1, this.Z),
      y,
      kind,
      id: this.C.length,
      ...o,
    };
    if (c.x1 - c.x0 > 0.02 && c.z1 - c.z0 > 0.02) this.C.push(c);
    return c;
  }
  /** Highest the natural ground should be at depth z on a lot that falls to the back. */
  gy(z) {
    return this.up
      ? lerp(this.F, 0, clamp((this.Z - z) / (2 * this.Z), 0, 1))
      : -(this.D - 0.35) * 0.62 * clamp(((this.Z - z) / (2 * this.Z)) * 1.15 - 0.1, 0, 1);
  }
  /** Cells to boxes: grid of all edges, last cell wins, equal neighbours joined. */
  ground() {
    const u = (l) => l.sort((a, c) => a - c).filter((v, i, a) => !i || v - a[i - 1] > 0.004),
      xs = u([-this.X, this.X, ...this.C.flatMap((c) => [c.x0, c.x1])]),
      zs = u([-this.Z, this.Z, ...this.C.flatMap((c) => [c.z0, c.z1])]),
      rows = [];
    let open = [];
    for (let j = 0; j < zs.length - 1; j++) {
      const z = (zs[j] + zs[j + 1]) / 2,
        row = [];
      for (let i = 0; i < xs.length - 1; i++) {
        const x = (xs[i] + xs[i + 1]) / 2;
        let c = null;
        for (const q of this.C)
          if ((q.pri || 0) >= (c?.pri || 0) && x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1) c = q;
        const l = row[row.length - 1];
        if (l && l.c === c) l.x1 = xs[i + 1];
        else row.push({ c, x0: xs[i], x1: xs[i + 1], z0: zs[j], z1: zs[j + 1] });
      }
      open = row.map((q) => {
        const p = open.find((o) => o.c === q.c && Math.abs(o.x0 - q.x0) < E && Math.abs(o.x1 - q.x1) < E);
        if (p) {
          p.z1 = q.z1;
          return p;
        }
        rows.push(q);
        return q;
      });
    }
    for (const q of rows)
      if (q.c && q.c.kind !== 'open')
        this.V.push({
          ...q,
          y0: -this.D,
          y1: q.c.y,
          kind: 'earth',
          cell: q.c,
          top: q.c.kind,
          hex: q.c.wall ?? this.wall,
          wm: q.c.wm ?? this.wmat,
        });
  }
  // ---------------------------------------------------------------- visible parts
  /** Parts [u0,u1,y0,y1] of a side wall that no other box covers. */
  shown(v, s, skip) {
    const f = s === 'f' || s === 'b',
      L = f ? v.x1 - v.x0 : v.z1 - v.z0,
      H = [];
    for (const o of this.V) {
      if (o === v || o === skip || o.y1 <= v.y0 + E || o.y0 >= v.y1 - E) continue;
      if (
        s === 'f'
          ? !(o.z0 < v.z1 + 0.004 && o.z1 > v.z1 + 0.004)
          : s === 'b'
            ? !(o.z1 > v.z0 - 0.004 && o.z0 < v.z0 - 0.004)
            : s === 'r'
              ? !(o.x0 < v.x1 + 0.004 && o.x1 > v.x1 + 0.004)
              : !(o.x1 > v.x0 - 0.004 && o.x0 < v.x0 - 0.004)
      )
        continue;
      const [a, c] =
        s === 'f'
          ? [o.x0 - v.x0, o.x1 - v.x0]
          : s === 'b'
            ? [v.x1 - o.x1, v.x1 - o.x0]
            : s === 'r'
              ? [v.z1 - o.z1, v.z1 - o.z0]
              : [o.z0 - v.z0, o.z1 - v.z0];
      if (a < L - E && c > E) H.push([Math.max(0, a), Math.min(L, c), Math.max(v.y0, o.y0), Math.min(v.y1, o.y1)]);
    }
    return cut([0, L, v.y0, v.y1], H);
  }
  /** Parts [x0,x1,z0,z1] of the top (up) or underside. */
  flat(v, up = true) {
    const y = up ? v.y1 : v.y0,
      H = [];
    for (const o of this.V)
      if (
        o !== v &&
        o.x0 < v.x1 - E &&
        o.x1 > v.x0 + E &&
        o.z0 < v.z1 - E &&
        o.z1 > v.z0 + E &&
        (up ? o.y0 < y + 0.004 && o.y1 > y + 0.004 : o.y1 > y - 0.004 && o.y0 < y - 0.004)
      )
        H.push([Math.max(o.x0, v.x0), Math.min(o.x1, v.x1), Math.max(o.z0, v.z0), Math.min(o.z1, v.z1)]);
    return cut([v.x0, v.x1, v.z0, v.z1], H);
  }
  /** Earth bodies that lod 2 still shows: high over the street, or on a lot that falls away steeply behind the kerb. */
  bank(v) {
    return v.cell.far !== false && (v.y1 - this.F >= 1.6 || (this.D > 3 && v.y1 > -this.D + 3));
  }
  /** Lowest storey that stands only partly on banks lod 2 draws: the rest of it would hang in the air. */
  half(v) {
    let A = 0;
    for (const o of this.V) {
      if (o === v || o.y0 >= v.y0 - E) continue;
      const w = Math.min(o.x1, v.x1) - Math.max(o.x0, v.x0),
        d = Math.min(o.z1, v.z1) - Math.max(o.z0, v.z0);
      if (w < E || d < E) continue;
      if (o.kind !== 'earth') return false;
      if (this.bank(o) && o.y1 > v.y0 - 0.05) A += w * d;
    }
    return A < (v.x1 - v.x0) * (v.z1 - v.z0) * 0.98;
  }
  drawBoxes(mb, lod) {
    const tops =
      lod > 1 ? this.V.filter((v) => v.kind === 'bld' && !v.small).reduce((m, v) => Math.max(m, v.y1), -1e9) : 0; // a stair house on the roof belongs to the outline
    for (let v of this.V) {
      if (lod > 1 && v.far2) v = { ...v, ...v.far2, small: false };
      if (
        lod > 1 &&
        (v.kind === 'slab' ||
          (v.kind === 'earth' && !this.bank(v)) ||
          (v.small && !(v.kind === 'bld' && v.y1 > tops + 1.5)))
      )
        continue;
      let w = v;
      if (
        lod > 1 &&
        v.kind === 'bld' &&
        !this.V.some(
          (o) =>
            o !== v &&
            ((o.kind === 'bld' && !o.small) || (o.kind === 'earth' && this.bank(o))) &&
            o.y0 < v.y0 - E &&
            o.x0 < v.x1 - E &&
            o.x1 > v.x0 + E &&
            o.z0 < v.z1 - E &&
            o.z1 > v.z0 + E,
        )
      )
        w = { ...v, y0: -this.D };
      else if (lod > 1 && v.kind === 'bld' && this.half(v)) w = { ...v, y0: -this.D };
      if (lod > 1 && v.kind === 'earth') {
        const e = { x0: v.x0, x1: v.x1, z0: v.z0, z1: v.z1 };
        for (const o of this.V)
          if (
            o.kind === 'bld' &&
            !o.small &&
            o.y0 < v.y1 - E &&
            o.x0 < v.x1 + E &&
            o.x1 > v.x0 - E &&
            o.z0 < v.z1 + E &&
            o.z1 > v.z0 - E
          )
            for (const k in e) if (Math.abs(o[k] - v[k]) < 0.02) e[k] = v[k] + (k[1] === '0' ? 0.15 : -0.15);
        w = v = { ...v, ...e };
      } // whole faces here: the bank steps back behind a house wall in its plane
      if (v.own && lod < 2) {
        v.own(mb, lod);
        continue;
      }
      for (const s of 'frbl') {
        const pat = typeof v.pat === 'number' ? v.pat : (v.pat?.[s] ?? M.PLASTER),
          usePat = v.kind === 'bld' && (lod || v.near) && pat >= 40,
          hex = v.side && !this.street(s) ? v.side : v.hex,
          [X0, Z0, dx, dz] =
            s === 'f'
              ? [v.x0, v.z1, 1, 0]
              : s === 'r'
                ? [v.x1, v.z1, 0, -1]
                : s === 'b'
                  ? [v.x1, v.z0, -1, 0]
                  : [v.x0, v.z0, 0, 1];
        const full = lod > 1 ? [[0, dx ? v.x1 - v.x0 : v.z1 - v.z0, w.y0, w.y1]] : this.shown(w, s);
        for (const [a, c, y0, y1] of full) {
          const P0 = [X0 + dx * a, Z0 + dz * a],
            P1 = [X0 + dx * c, Z0 + dz * c],
            q = (Y0, Y1, mat, h = hex) => {
              if (Y1 - Y0 < 0.01) return;
              if (mat >= 40) mb.facade(...P0, ...P1, Y0, Y1, mat, v.bay, v.fh, h);
              else mb.use(h, mat).quad([P0[0], Y0, P0[1]], [P1[0], Y0, P1[1]], [P1[0], Y1, P1[1]], [P0[0], Y1, P0[1]]);
            };
          if (!usePat || c - a < 1.3 || y1 - y0 < 1.7) {
            q(y0, y1, usePat ? M.PLASTER : lod ? (v.wm >= 40 ? M.PLASTER : v.wm) : v.wm);
            continue;
          }
          const lo = Math.max(y0, v.fl + Math.ceil((y0 - v.fl) / v.fh - 0.2) * v.fh);
          if (lo - y0 > 0.35 && y1 - lo > 1.7) {
            q(y0, lo, v.wm >= 40 ? M.PLASTER : v.wm);
            q(lo, y1, pat);
          } else q(y0, y1, pat);
        }
      }
      if (v.top !== 'none' && !(v.top === 'roof' && v.pitched)) {
        const k = YARD[v.top],
          hex = v.topHex ?? (k ? k[0] : this.c.flat),
          mat = k ? k[1] : (v.topMat ?? M.ROOF_FLAT);
        mb.use(hex, mat, k?.[2] ?? 0);
        for (const [x0, x1, z0, z1] of lod > 1 ? [[v.x0, v.x1, v.z0, v.z1]] : this.flat(v))
          mb.box(x0, v.y1, z0, x1, v.y1, z1, 'Y');
      }
      if (v.kind !== 'earth' && v.y0 > -this.D + 0.02) {
        const l = this.flat(v, false);
        if (l.length) {
          mb.use(v.under ?? mixHex(v.hex, 0xb9c0c8, 0.35), v.kind === 'slab' ? v.wm : M.PLASTER);
          for (const [x0, x1, z0, z1] of l) mb.box(x0, v.y0, z0, x1, v.y0, z1, 'y');
        }
      }
    }
  }
  street(s) {
    return s === 'f' || s === this.st;
  }
  // ---------------------------------------------------------------- claims
  /** Is a box free: inside the lot (0.6 m over the street above 2.6 m), outside of all volumes, roofs and earlier things? */
  free(q, pad = 0.03) {
    if (
      q.x0 < -this.X + 0.01 ||
      q.x1 > this.X - 0.01 ||
      q.z0 < -this.Z + 0.01 ||
      q.z1 > this.Z + (q.y0 > this.F + 2.6 ? 0.6 : 0.02)
    )
      return false;
    const h = (o, p) =>
      q.x0 < o.x1 + p &&
      q.x1 > o.x0 - p &&
      q.y0 < o.y1 + Math.min(p, -E) &&
      q.y1 > o.y0 - Math.min(p, -E) &&
      q.z0 < o.z1 + p &&
      q.z1 > o.z0 - p;
    return (
      !this.V.some((o) => h(o, -0.004)) && !this.soft.some((o) => h(o, -0.004)) && !this.claims.some((o) => h(o, pad))
    );
  }
  /** Plants that hang over the bare retaining walls and weep pipes in them (lod 0), where nothing else is fixed to the wall. */
  wallLife(mb) {
    const r = this.S('walls');
    let left = 5,
      pipes = 14;
    for (const v of this.V) {
      if (v.kind !== 'earth' || v.y1 - v.y0 < 1.3 || v.own) continue;
      for (const s of 'frlb') {
        const F = s === 'f' || s === 'b',
          L = F ? v.x1 - v.x0 : v.z1 - v.z0;
        for (const [a, c, y0, y1] of this.shown(v, s)) {
          const base = s === 'f' ? Math.max(y0, this.F) : y0,
            H = y1 - base,
            top = y1 > v.y1 - 0.02;
          if (c - a < 1 || H < 1.1) continue;
          const box = (u0, u1, h0, h1, t) => {
            const q = { y0: h0, y1: h1 },
              w0 = s === 'f' || s === 'l' ? u0 : L - u1,
              w1 = s === 'f' || s === 'l' ? u1 : L - u0;
            if (F)
              Object.assign(q, {
                x0: v.x0 + w0,
                x1: v.x0 + w1,
                z0: s === 'f' ? v.z1 + 0.004 : v.z0 - t,
                z1: s === 'f' ? v.z1 + t : v.z0 - 0.004,
              });
            else
              Object.assign(q, {
                z0: v.z0 + w0,
                z1: v.z0 + w1,
                x0: s === 'r' ? v.x1 + 0.004 : v.x0 - t,
                x1: s === 'r' ? v.x1 + t : v.x0 - 0.004,
              });
            return q;
          };
          const free = (q) => {
              const h = (o) => q.x0 < o.x1 && q.x1 > o.x0 && q.y0 < o.y1 && q.y1 > o.y0 && q.z0 < o.z1 && q.z1 > o.z0;
              return !this.V.some(h) && !this.soft.some(h) && !this.claims.some(h);
            },
            on = (fn) => onSide(mb, v, s, fn);
          if (top)
            for (let u = a + 0.15 + r.f(0, 1.4); u < c - 0.9 && left > 0;) {
              const w = Math.min(r.f(1, 2.8), c - 0.12 - u),
                h = Math.min(H * 0.8, r.f(0.6, 1.8));
              if (w < 0.8) break;
              const q = box(u, u + w, y1 - h, y1, 0.22);
              if (r.chance(0.62) && free(q)) {
                left--;
                this.claims.push(q);
                const u0 = u;
                on(() =>
                  ivy(
                    mb,
                    u0,
                    u0 + w,
                    y1 - 0.03 - h,
                    y1 - 0.03,
                    0.045,
                    {
                      hang: true,
                      hex: r.chance(0.2) ? r.pick([0xf2a9c0, 0xc9b0ea]) : r.pick([0x8cc66e, 0x7fbf63, 0x6fb45c]),
                    },
                    r,
                    0,
                  ),
                );
              }
              u += w + r.f(0.9, 4);
            }
          if (v.wm === M.WOOD) continue;
          for (let u = a + 1; u < c - 0.3 && pipes > 0; u += 2.2) {
            const y = base + 0.42;
            if (y > y1 - 0.4 || !free(box(u - 0.12, u + 0.12, y - 0.36, y + 0.12, 0.08))) continue;
            pipes--;
            on(() => {
              mb.use(0x7f8b99, M.PLAIN).box(u - 0.045, y, 0, u + 0.045, y + 0.09, 0.06, 'xXyYZ');
              mb.use(0xa3adb8, M.CONCRETE).quad(
                [u - 0.07, y - 0.33, 0.024],
                [u + 0.07, y - 0.33, 0.024],
                [u + 0.04, y - 0.005, 0.024],
                [u - 0.04, y - 0.005, 0.024],
              );
            });
          }
        }
      }
    }
  }
  /** Claims all boxes and registers a drawing function for the levels 0..lod. */
  put(boxes, fn, lod = 0, pad = 0.03) {
    boxes = [].concat(boxes);
    if (!boxes.every((q) => this.free(q, pad))) return false;
    this.claims.push(...boxes);
    if (fn) this.items.push({ lod, fn });
    return true;
  }
  draw(fn, lod = 1) {
    this.items.push({ lod, fn });
  }
  /** Box on the ground round (x, z). */
  spot(x, z, y, w, d, h = 1.6) {
    return { x0: x - w / 2, x1: x + w / 2, y0: y + 0.01, y1: y + h, z0: z - d / 2, z1: z + d / 2 };
  }
  /** Wall of a volume: L, box(u0,u1,y0,y1,d0,d1), put(boxes, fn(mb, lod)) in the wall frame. */
  on(v, s) {
    const L = s === 'f' || s === 'b' ? v.x1 - v.x0 : v.z1 - v.z0,
      box = (a, c, y0, y1, d0 = 0, d1 = 0.17) =>
        s === 'f'
          ? { x0: v.x0 + a, x1: v.x0 + c, z0: v.z1 + d0, z1: v.z1 + d1, y0, y1 }
          : s === 'b'
            ? { x0: v.x1 - c, x1: v.x1 - a, z0: v.z0 - d1, z1: v.z0 - d0, y0, y1 }
            : s === 'r'
              ? { x0: v.x1 + d0, x1: v.x1 + d1, z0: v.z1 - c, z1: v.z1 - a, y0, y1 }
              : { x0: v.x0 - d1, x1: v.x0 - d0, z0: v.z0 + a, z1: v.z0 + c, y0, y1 };
    return {
      v,
      s,
      L,
      box,
      put: (bs, fn, lod = 0, pad) => this.put(bs, fn && ((mb, l) => onSide(mb, v, s, () => fn(mb, l))), lod, pad),
      draw: (fn, lod = 0) => this.draw((mb, l) => onSide(mb, v, s, () => fn(mb, l)), lod),
      at: (u, d = 0) => {
        const q = box(u, u, 0, 0, d, d);
        return [q.x0, q.z0];
      },
      room: s === 'f' ? this.Z - v.z1 : s === 'b' ? v.z0 + this.Z : s === 'r' ? this.X - v.x1 : v.x0 + this.X,
    };
  }
  // ---------------------------------------------------------------- roofs and edges
  /** Pitched roof on a volume. kind gable | hip | irimoya | shed | flat. */
  roof(v, kind, o = {}) {
    if (!v) return v;
    if (kind === 'flat') {
      v.pitched = false;
      this.rails.push({ v, kind: 'parapet', h: o.h ?? 0.45, hex: o.hex });
      return v;
    }
    v.pitched = true;
    const w = v.x1 - v.x0,
      d = v.z1 - v.z0,
      room = Math.min(this.X - v.x1, v.x0 + this.X, v.z0 + this.Z, this.Z - v.z1 + 0.4) - 0.04,
      over = clamp(Math.min(o.over ?? 0.5, room), 0.02, 1.2),
      axis = o.axis ?? (w >= d ? 'x' : 'z'),
      half = kind === 'gable' ? (axis === 'x' ? d : w) / 2 : Math.min(w, d) / 2,
      rise = o.rise ?? half * (o.k ?? 0.5),
      k = kind === 'shed' ? 0.2 : rise / half;
    const q = {
      v,
      kind,
      over,
      axis,
      rise,
      hex: o.hex ?? this.c.roof,
      mat: o.mat ?? this.c.rmat,
      gable: o.gable ?? v.hex,
      gmat: o.gmat ?? v.wm,
      high: o.high ?? 'b',
      orn: o.orn,
      raft: o.raft,
    };
    this.roofs.push(q);
    this.soft.push({
      v,
      x0: v.x0 - over,
      x1: v.x1 + over,
      z0: v.z0 - over,
      z1: v.z1 + over,
      y0: v.y1 - over * k - 0.05,
      y1: v.y1 + rise + 0.3,
    });
    v.rise = rise;
    return v;
  }
  drawRoofs(mb, lod) {
    for (const r of this.roofs) {
      const { v, rise, hex, mat } = r,
        e = r.over,
        hit = this.V.some(
          (o) =>
            o !== v &&
            (Math.abs(o.x0 - v.x0 + e) < 0.02 ||
              Math.abs(o.x1 - v.x1 - e) < 0.02 ||
              Math.abs(o.z0 - v.z0 + e) < 0.02 ||
              Math.abs(o.z1 - v.z1 - e) < 0.02),
        ),
        over = !hit ? e : e > 0.07 ? e - 0.045 : e + 0.045,
        q = [v.x0, v.z0, v.x1, v.z1],
        gm = r.gmat >= 40 ? M.PLASTER : r.gmat;
      if (r.kind === 'gable')
        gableRoof(
          mb,
          ...q,
          v.y1,
          rise,
          { axis: r.axis, over, hex, mat, gable: r.gable, gableMat: gm, ornament: r.orn, rafters: r.raft },
          lod,
        );
      else if (r.kind === 'hip') hipRoof(mb, ...q, v.y1, rise, { over, hex, mat }, lod);
      else if (r.kind === 'shed')
        leanTo(mb, ...q, v.y1, { rise, high: r.high, over, hex, mat, wall: r.gable, wallMat: gm }, lod);
      else irimoya(mb, v, rise, over, hex, mat, r.gable, lod);
    }
  }
  /** Free edges of the tops in list, as paths [[x,z],...] with the outside on the right: where the level outside is more than `min` lower and nothing stands on the edge. */
  edges(list, inset = 0.12, min = 0.5) {
    const seg = [];
    for (const v of list)
      for (const s of 'frbl') {
        const f = s === 'f' || s === 'b',
          L = f ? v.x1 - v.x0 : v.z1 - v.z0,
          P = (u, d) =>
            s === 'f'
              ? [v.x0 + u, v.z1 + d]
              : s === 'r'
                ? [v.x1 + d, v.z1 - u]
                : s === 'b'
                  ? [v.x1 - u, v.z0 - d]
                  : [v.x0 - d, v.z0 + u],
          U = (x, z) => (s === 'f' ? x - v.x0 : s === 'r' ? v.z1 - z : s === 'b' ? v.x1 - x : z - v.z0),
          y = v.y1;
        const cuts = [0, L];
        for (const o of [...this.V, ...this.gates])
          if (o !== v) {
            cuts.push(U(o.x0, o.z0), U(o.x1, o.z1));
          }
        const us = cuts.filter((u) => u >= 0 && u <= L).sort((a, c) => a - c);
        let cur = null;
        for (let i = 0; i < us.length - 1; i++) {
          if (us[i + 1] - us[i] < 0.01) continue;
          const m = (us[i] + us[i + 1]) / 2,
            [ox, oz] = P(m, 0.05),
            [ix, iz] = P(m, -0.05),
            has = (o, x, z) => x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1;
          let t = -1e9,
            no = false;
          for (const o of this.V) {
            if (o === v) continue;
            if (has(o, ox, oz)) {
              if (o.y0 < y + 0.6 && o.y1 > y + 0.6) no = true;
              else if (o.y1 < y + 0.6) t = Math.max(t, o.y1);
            }
            if (has(o, ix, iz) && o.y0 < y + 0.6 && o.y1 > y + 0.3) no = true;
          }
          for (const g of this.gates) if (Math.abs(g.y - y) < 0.5 && (has(g, ox, oz) || has(g, ix, iz))) no = true;
          if (no || y - t < min) {
            cur = null;
            continue;
          }
          if (cur) cur.b = P(us[i + 1], 0);
          else seg.push((cur = { a: P(us[i], 0), b: P(us[i + 1], 0), s }));
        }
      }
    const near = (p, q) => Math.abs(p[0] - q[0]) < 0.006 && Math.abs(p[1] - q[1]) < 0.006,
      N = { f: [0, -1], r: [-1, 0], b: [0, 1], l: [1, 0] },
      out = [],
      left = new Set(seg);
    while (left.size) {
      let h = [...left][0];
      left.delete(h);
      const chain = [h];
      for (let g = 0; g < 60; g++) {
        const p = [...left].find((q) => near(q.b, chain[0].a));
        if (!p) break;
        left.delete(p);
        chain.unshift(p);
      }
      for (let g = 0; g < 60; g++) {
        const n = [...left].find((q) => near(q.a, chain[chain.length - 1].b));
        if (!n) break;
        left.delete(n);
        chain.push(n);
      }
      const closed = chain.length > 2 && near(chain[0].a, chain[chain.length - 1].b),
        pts = [],
        n = chain.length;
      for (let i = 0; i <= n; i++) {
        if (closed && i === n) break;
        const p = i ? chain[i - 1] : closed ? chain[n - 1] : null,
          q = i < n ? chain[i] : null,
          c = q ? q.a : p.b;
        if (p && q && p.s === q.s) continue;
        const nx = [0, 0];
        for (const e of p && q ? [p, q] : [p || q]) {
          nx[0] += N[e.s][0];
          nx[1] += N[e.s][1];
        }
        let e = 0.03;
        const k = q || p,
          dir = { f: [1, 0], r: [0, -1], b: [-1, 0], l: [0, 1] }[k.s];
        if (p && q) e = 0;
        else if (p) e = -e;
        pts.push([c[0] + nx[0] * inset + dir[0] * e, c[1] + nx[1] * inset + dir[1] * e]);
      }
      let len = 0;
      for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      if (len > 0.35) out.push({ pts, closed });
    }
    return tidy(out);
  }
  /** Parapet, railing, fence or hedge along the free edges. o: kind (railing), fence (kit fence), parapet. */
  edge(list, o = {}) {
    const f = o.fence,
      par = o.parapet,
      inset = par
        ? 0.1
        : ({ hedge: 0.36, plaster: 0.335 /* and clear of the rail of a stair at the border */, stone: 0.28 }[f] ??
          (f ? 0.15 : 0.1)),
      /* foot and coping stay inside the lot */ h = o.h ?? 1.1;
    const free = (p, q) => {
      const i = Math.abs(p[0] - q[0]) > Math.abs(p[1] - q[1]) ? 0 : 1,
        d = Math.sign(q[i] - p[i]),
        k = 'xz'[i] + (d < 0 ? 1 : 0);
      const r = [...p],
        ends = f === 'plaster' ? [0, 0.025] : [0];
      /* its coping is longer */ for (
        let n = 0;
        n < 5 && this.V.some((v) => ends.some((e) => Math.abs(v[k] - r[i] + d * e) < 0.014));
        n++
      )
        r[i] += d * 0.03;
      return r;
    }; // no end of a fence in the plane of a wall
    for (let { pts, closed } of this.edges(list, inset, o.min ?? 0.5)) {
      if (!closed && pts.length > 1) {
        const n = pts.length;
        pts = [free(pts[0], pts[1]), ...pts.slice(1, -1), free(pts[n - 1], pts[n - 2])];
      }
      const y = list[0].y1,
        t = f === 'hedge' || f === 'plaster' ? 0.34 : 0.12,
        P = closed ? [...pts, pts[0]] : pts;
      for (let i = 1; i < P.length; i++)
        this.claims.push({
          x0: Math.min(P[i][0], P[i - 1][0]) - t,
          x1: Math.max(P[i][0], P[i - 1][0]) + t,
          z0: Math.min(P[i][1], P[i - 1][1]) - t,
          z1: Math.max(P[i][1], P[i - 1][1]) + t,
          y0: y,
          y1: y + h + 0.1,
        });
      this.draw((mb, lod) => {
        if (par) {
          mb.use(o.hex ?? WHITE, o.mat ?? M.PLASTER);
          strip(mb, pts, 0.2, y, y + h, { closed });
        } else if (f) fence(mb, closed ? [...pts, pts[0]] : pts, y, { kind: f, h, hex: o.hex }, lod);
        else railing(mb, pts, y, { kind: o.kind || 'bars', h, hex: o.hex, closed }, lod);
      }, 1);
    }
  }
  earth(...cells) {
    return this.V.filter((v) => v.kind === 'earth' && cells.includes(v.cell));
  }
}
/** Rectangle [a0,a1,b0,b1] minus holes as few rectangles: strips along a, joined while they agree. */
function cut(R, H) {
  if (!H.length) return [R];
  const as = [...new Set([R[0], R[1], ...H.flatMap((h) => [h[0], h[1]])])]
      .filter((a) => a >= R[0] && a <= R[1])
      .sort((p, q) => p - q),
    out = [];
  let open = [];
  for (let i = 0; i < as.length - 1; i++) {
    const a = as[i],
      c = as[i + 1],
      m = (a + c) / 2;
    if (c - a < 0.004) continue;
    let y = R[2];
    const free = [];
    for (const h of H.filter((q) => q[0] < m && q[1] > m).sort((p, q) => p[2] - q[2])) {
      if (h[2] > y + 0.004) free.push([y, h[2]]);
      y = Math.max(y, h[3]);
    }
    if (y < R[3] - 0.004) free.push([y, R[3]]);
    open = free.map(([p, q]) => {
      const o = open.find((e) => Math.abs(e[2] - p) < E && Math.abs(e[3] - q) < E);
      if (o) {
        o[1] = c;
        return o;
      }
      const n = [a, c, p, q];
      out.push(n);
      return n;
    });
  }
  return out;
}

// ================================================================================================ parts of its own
/** Hip-and-gable roof: a hipped skirt with a gabled upper part. */
function irimoya(mb, v, rise, over, hex, mat, wall, lod) {
  const w = v.x1 - v.x0,
    d = v.z1 - v.z0,
    X = w >= d,
    h = Math.min(w, d) / 2,
    i = h * 0.42,
    k = rise / h,
    y = v.y1,
    o = over,
    P = [
      [v.x0, v.z1],
      [v.x1, v.z1],
      [v.x1, v.z0],
      [v.x0, v.z0],
    ],
    yi = y + i * k;
  mb.use(hex, mat);
  sweep(
    mb,
    P,
    [
      [-i, yi],
      [o, y - o * k],
    ],
    { closed: true },
  );
  if (lod < 2) {
    mb.use(mixHex(hex, 0xffffff, 0.45), M.PLAIN);
    sweep(
      mb,
      P,
      [
        [o, y - o * k],
        [o - 0.035, y - o * k - 0.14],
        [0, y - 0.1],
      ],
      { closed: true },
    );
  }
  const q = X ? [v.x0 + i, v.z0 + i, v.x1 - i, v.z1 - i] : [v.x0 + i, v.z0 + i, v.x1 - i, v.z1 - i],
    g = 0.3;
  gableRoof(
    mb,
    ...(X ? [q[0], q[1], q[2], q[3]] : q),
    yi - 0.02,
    (h - i) * k,
    { axis: X ? 'x' : 'z', over: lod ? 0.02 : g, th: 0.16, hex, mat, gable: wall, ornament: true },
    lod,
  );
}
/** Lean-to roof along a wall (wall frame): from height y on the wall down to depth d. */
function skirt(mb, x0, x1, y, d, hex, mat, lod, k = 0.38) {
  const t = 0.1,
    y1 = y - d * k,
    e = lod ? 0 : 0.001;
  mb.use(hex, mat).quad([x0, y1, d], [x1, y1, d], [x1, y, e], [x0, y, e]);
  if (lod > 1) return;
  mb.use(mixHex(hex, 0xffffff, 0.4), M.PLAIN).box(x0, y1 - t, d, x1, y1, d, 'Z');
  mb.use(BARK, M.WOOD).quad([x1, y1 - t, d], [x0, y1 - t, d], [x0, y - t, 0], [x1, y - t, 0]);
  mb.use(mixHex(hex, 0xffffff, 0.4), M.PLAIN);
  mb.quad([x0, y1 - t, d], [x0, y1, d], [x0, y, 0], [x0, y - t, 0]);
  mb.quad([x1, y1, d], [x1, y1 - t, d], [x1, y - t, 0], [x1, y, 0]);
}
/** Open wooden gallery along a wall (wall frame): floor, posts, railing. */
function gallery(mb, x0, x1, y, h, d, o, lod) {
  const c = o.hex ?? DARKWOOD,
    rh = o.rail ?? c;
  if (lod > 1) {
    mb.use(rh, M.WOOD).box(x0, y - 0.16, 0, x1, y + 0.85, d, 'xXYZ');
    return;
  }
  mb.use(mixHex(c, 0xffffff, 0.2), M.WOOD).box(x0, y - 0.16, 0, x1, y, d, 'xXyYZ');
  const n = Math.max(1, Math.round((x1 - x0) / 1.9));
  if (lod) {
    mb.use(rh, M.WOOD).box(x0, y, d - 0.08, x1, y + 0.85, d - 0.08, 'Z');
    return;
  }
  mb.use(c, M.WOOD);
  for (let i = 0; i <= n; i++) mb.cbox(lerp(x0 + 0.08, x1 - 0.08, i / n), y, d - 0.09, 0.13, h - 0.16, 0.13, 'xXzZ');
  mb.box(x0 + 0.02, y + h - 0.44, d - 0.13, x1 - 0.02, y + h - 0.2, d - 0.05, 'yZz');
  mb.use(rh, M.WOOD);
  for (const [a, t] of [
    [0.82, 0.07],
    [0.45, 0.05],
    [0.12, 0.05],
  ])
    mb.box(x0 + 0.02, y + a, d - 0.075 - t / 2, x1 - 0.02, y + a + t, d - 0.075 + t / 2, 'YyzZ');
  const m = Math.round((x1 - x0) / 0.38),
    pp = (x1 - x0 - 0.16) / n;
  for (let i = 0; i < m; i++) {
    const X = lerp(x0, x1, (i + 0.5) / m),
      e = (X - x0 - 0.08) / pp;
    if (Math.abs(e - Math.round(e)) * pp > 0.12) mb.cbox(X, y + 0.17, d - 0.075, 0.035, 0.28, 0.03, 'xXZ');
  }
  for (const X of [x0 + 0.08, x1 - 0.08]) mb.box(X - 0.03, y + 0.82, 0, X + 0.03, y + 0.89, d - 0.16, 'xXyY');
}
/** Soft painted steam: a leaning column of puffs. */
function steam(mb, x, y, z, h, r, lod) {
  if (lod > 1) return;
  const n = lod ? 2 : 7;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.3) / n,
      a = i * 2.4,
      k = r * (0.28 + 0.75 * t);
    mb.use(mixHex(0xf8fafa, 0xe6f0f6, t), M.PLAIN).sphere(
      x + Math.cos(a) * k * 0.3 + t * t * h * 0.4,
      y + h * t,
      z + Math.sin(a) * k * 0.3,
      k,
      lod ? 5 : 7,
      lod ? 3 : 4,
      { sy: 1.35 },
    );
  }
}
/** Wooden steam tower of a hot spring well (yagura). */
function yagura(mb, x, y, z, h, lod) {
  const w = 0.75,
    t = 0.42,
    c = 0x8f6a4a;
  mb.use(c, M.WOOD);
  for (const [a, e] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ])
    beam(mb, [x + a * w, y, z + e * w], [x + a * t, y + h, z + e * t], 0.13, 0.13);
  if (!lod)
    for (const k of [0.3, 0.62, 0.93]) {
      const q = lerp(w, t, k),
        Y = y + h * k;
      for (const s of [-1, 1]) {
        beam(mb, [x - q, Y, z + s * q], [x + q, Y, z + s * q], 0.08, 0.1);
        beam(mb, [x + s * q, Y + 0.12, z - q], [x + s * q, Y + 0.12, z + q], 0.08, 0.1);
      }
    }
  mb.use(0xb9c4cc, M.PLAIN).cyl(x, y, z, 0.14, h + 0.6, 7);
  steam(mb, x, y + h + 0.7, z, 2.6, 0.5, lod);
}
/** Arched red bridge along x with posts and railings; ends at height y, crown `rise` higher. */
function redBridge(mb, x0, x1, y, z, w, rise, lod, hex = RED) {
  const n = lod ? 3 : 7,
    P = (t) => [lerp(x0, x1, t), y + rise * Math.sin(Math.PI * t)],
    th = 0.16;
  for (let i = 0; i < n; i++) {
    const [a, ya] = P(i / n),
      [c, yc] = P((i + 1) / n);
    mb.use(0xc79a6c, M.WOOD).quad([a, ya, z + w / 2], [c, yc, z + w / 2], [c, yc, z - w / 2], [a, ya, z - w / 2]);
    mb.use(hex, M.PLAIN).quad(
      [a, ya - th, z - w / 2],
      [c, yc - th, z - w / 2],
      [c, yc - th, z + w / 2],
      [a, ya - th, z + w / 2],
    );
    mb.quad([a, ya - th, z + w / 2], [c, yc - th, z + w / 2], [c, yc, z + w / 2], [a, ya, z + w / 2]);
    mb.quad([c, yc - th, z - w / 2], [a, ya - th, z - w / 2], [a, ya, z - w / 2], [c, yc, z - w / 2]);
    if (!lod)
      for (const s of [-1, 1])
        for (const h of [0.42, 0.78])
          beam(mb, [a, ya + h, z + s * (w / 2 - 0.08)], [c, yc + h, z + s * (w / 2 - 0.08)], 0.07, 0.07);
  }
  mb.use(hex, M.PLAIN);
  if (!lod)
    for (const s of [-1, 1])
      for (const i of [0, 2, 5, 7]) {
        const [a, ya] = P(i / 7),
          X = clamp(a, x0 + 0.07, x1 - 0.07);
        mb.cbox(X, ya - 0.02, z + s * (w / 2 - 0.08), 0.13, 0.98, 0.13, 'xXzZ');
        mb.use(0xe2b64c, M.PLAIN).cyl(X, ya + 0.96, z + s * (w / 2 - 0.08), 0.085, 0.16, 6, {
          r1: 0.02,
          capBottom: true,
        });
        mb.use(hex, M.PLAIN);
      }
}
/** Stone lantern. */
function ishi(mb, x, y, z, h, lod) {
  if (lod) return;
  const c = 0xc3c8c6;
  mb.use(c, M.STONE).cyl(x, y, z, 0.24, 0.14, 6);
  mb.cyl(x, y + 0.14, z, 0.09, h * 0.5, 6, { cap: false });
  mb.cyl(x, y + 0.14 + h * 0.5, z, 0.2, 0.1, 6, { capBottom: true });
  mb.use(0xfff0cc, M.EMISSIVE, 90).cbox(x, y + 0.24 + h * 0.5, z, 0.24, 0.24, 0.24, 'xXzZ');
  mb.use(c, M.STONE).cyl(x, y + 0.48 + h * 0.5, z, 0.32, 0.22, 6, { r1: 0.06, capBottom: true });
}
/** Boulder. */
function rock(mb, x, y, z, r, lod, hex = ROCK) {
  if (lod) return;
  mb.use(hex, M.STONE).sphere(x, y - r * 0.12, z, r, 7, 4, { half: true, sy: 0.85 });
}
/** Row of round arches between piers (wall frame), front face at depth z, thickness t. */
function arches(mb, L, y, h, z, n, hex, lod, { t = 0.3, pier = 0.42 } = {}) {
  const w = (L - pier) / n - pier,
    r = Math.min(w / 2, h * 0.34),
    sp = y + h - 0.32 - r,
    N = lod ? 3 : 7;
  mb.use(hex, M.PLASTER);
  for (let i = 0; i <= n; i++) {
    const x = i * (w + pier);
    mb.box(x, y, z - t, x + pier, y + h, z, lod ? 'xXZ' : 'xXzZ');
  }
  for (let i = 0; i < n; i++) {
    const x0 = i * (w + pier) + pier,
      x1 = x0 + w,
      cx = (x0 + x1) / 2,
      Y = y + h;
    let p = null;
    for (let j = 0; j <= N; j++) {
      const a = Math.PI - (Math.PI * j) / N,
        q = [cx + (Math.cos(a) * w) / 2, sp + Math.sin(a) * r];
      if (p) {
        mb.quad([p[0], p[1], z], [q[0], q[1], z], [q[0], Y, z], [p[0], Y, z]);
        if (!lod) {
          mb.quad([q[0], q[1], z - t], [p[0], p[1], z - t], [p[0], Y, z - t], [q[0], Y, z - t]);
          mb.quad([p[0], p[1], z - t], [q[0], q[1], z - t], [q[0], q[1], z], [p[0], p[1], z]);
        }
      }
      p = q;
    }
  }
}

// ================================================================================================ skins: walls, roof, windows of a house
const TILE = [0x5f6f88, 0x7a6a78, 0x4f6a72, 0xb5614c, 0x8c5f4e, 0x6e8a78, 0x66788f],
  METAL = [0x9fb4c4, 0x8597a8, 0xa9776a, 0x7f9a90, 0xc3ccd2, 0x6f7f93],
  WOODS = [0xb98a5e, 0x9c7454, 0xc99c6c, 0x8f6a4a, 0xa88a6e];
const SKINS = {
  showa: {
    walls: [0xf0e7d6, 0xe6dcc8, 0xeadfcb, 0xdfe3da, 0xf1e2c8, 0xd9d6cc, 0xe3e8ec],
    wm: [M.PLASTER, M.PLASTER, M.WALL_STAIN],
    win: 'sliding',
    frames: [0xd3dade, 0x8a7566, 0xc3ccd2],
    roofs: ['gable', 'hip', 'gable'],
    roof: TILE,
    rmat: M.ROOF_TILE,
    rail: ['bars', 'panel', 'wood'],
    fence: ['block', 'hedge', 'bamboo', 'metal'],
    pat: M.WIN_DOUBLE,
    door: ['panel', 'lattice'],
  },
  modern: {
    walls: [0xf4f2ec, 0xeef1f2, 0xe3e8ec, 0xf1ece0, 0xdadfe2, 0xe8e2d4],
    wm: [M.PLASTER, M.PLASTER, M.METAL_PANEL, M.CONCRETE],
    win: 'fixed',
    frames: [0x55657e, 0x6f7d92, 0xf4f4f0],
    roofs: ['flat', 'flat', 'shed'],
    roof: METAL,
    rmat: M.ROOF_METAL,
    rail: ['glass', 'wall', 'bars'],
    fence: ['plaster', 'slats', 'hedge', 'metal'],
    pat: M.WIN_PUNCHED,
    door: ['flat', 'glass', 'panel'],
  },
  wood: {
    walls: WOODS,
    wm: [M.WOOD],
    win: 'casement',
    frames: [0x6d5a4e, 0x55657e, 0xf0ece2],
    roofs: ['shed', 'gable', 'shed'],
    roof: METAL,
    rmat: M.ROOF_METAL,
    rail: ['wood', 'bars', 'slats'],
    fence: ['wood', 'hedge', 'picket'],
    pat: M.WIN_PUNCHED,
    door: ['panel', 'glass'],
  },
  west: {
    walls: [0xf7efdc, 0xf6e3bf, 0xf3d9c4, 0xdfeaf0, 0xf2e6e0, 0xe6eed8],
    wm: [M.PLASTER],
    win: 'grid',
    frames: [0xf6f4ee, 0xf6f4ee, 0x8a7566],
    roofs: ['hip', 'gable', 'hip'],
    roof: [0xb5614c, 0xc0705a, 0xa8654e, 0x8c5f4e, 0xd08a62],
    rmat: M.ROOF_TILE,
    rail: ['bars', 'wall'],
    fence: ['plaster', 'brick', 'hedge'],
    pat: M.WIN_PUNCHED,
    door: ['panel', 'double'],
    shutters: [0x5f8a78, 0x5b8fb0, 0x8f6a4a, 0xf4f1ea, 0x7f93a8],
  },
  concrete: {
    walls: [0xcbd0d2, 0xd6d9d8, 0xc4c9ca],
    wm: [M.CONCRETE],
    win: 'fixed',
    frames: [0x4f5f78, 0x6f7d92],
    roofs: ['flat'],
    roof: METAL,
    rmat: M.ROOF_METAL,
    rail: ['glass', 'bars'],
    fence: ['plaster', 'metal'],
    pat: M.WIN_PUNCHED,
    door: ['flat', 'panel'],
  },
};
/** Chooses a skin; the walls and the ground take their colours from P.c afterwards. */
function skin(P, names, W) {
  const r = P.S('skin'),
    n = W ? r.weighted(names, W) : r.pick(names),
    K = SKINS[n],
    wall = vary(r, r.pick(K.walls)),
    alt = r.pick(SKINS[r.pick(['wood', 'modern', 'showa'])].walls);
  P.c = {
    n,
    K,
    wall,
    wall2: vary(r, r.chance(0.5) ? alt : mixHex(wall, alt, 0.5)),
    wm: r.pick(K.wm),
    wm2: WOODS.includes(alt) ? M.WOOD : M.PLASTER,
    roof: vary(r, r.pick(K.roof)),
    rmat: K.rmat,
    kind: r.pick(K.roofs),
    rail: r.pick(K.rail),
    railHex: n === 'wood' ? 0xa07a56 : r.pick([0x8b99a8, 0xf0efe9, 0x6f7d92]),
    fence: r.pick(K.fence),
    frame: r.pick(K.frames),
    win: K.win,
    pat: K.pat,
    door: r.pick(K.door),
    doorHex: r.pick([0x8f6a4a, 0x6f8aa6, 0x5f8a78, 0xb5614c, 0x9a7253, 0x5f6f88]),
    accent: r.pick([0xe5522f, 0x4a8fc8, 0x5f9f78, 0xe2a23c, 0xc8506a, 0x6f86b8]),
    flat: vary(r, r.pick([0xc3ccd2, 0xb5c0c8, 0xd3d8d8, 0x9dbfa2, 0xa9c4d8]), 0.04),
    shutters: K.shutters && r.chance(0.65) ? r.pick(K.shutters) : undefined,
    trim: n === 'west' && r.chance(0.5) ? 0xfaf7ef : undefined,
  };
  if (P.c.fence === 'slats') P.c.fence = 'wood';
  const q = P.S('stone'),
    t = q.i(0, 4);
  P.wall = vary(q, [0xc4ccd0, ROCK, PALE, 0xc9bfae, 0xb9c4c0][t], 0.04);
  P.wmat = [M.CONCRETE, M.TATAMI_STONE, M.WALL_STAIN, M.TATAMI_STONE, M.TATAMI_STONE][t];
  P.pave = q.pick(['paving', 'stone', 'concrete', 'brick', 'setts', 'gravel']);
  P.green = q.chance(0.65) ? 'grass' : 'gravel';
  return P.c;
}
const look = (P, o = {}) => ({
  hex: P.c.wall,
  wm: P.c.wm,
  pat: { f: P.c.pat, b: P.c.pat, l: M.WIN_SMALL, r: M.WIN_SMALL },
  ...o,
});

const leg = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]),
  stubs = (p) => {
    while (p.length > 2 && leg(p[0], p[1]) < 0.3) p.shift();
    while (p.length > 2 && leg(p[p.length - 1], p[p.length - 2]) < 0.3) p.pop();
    return p;
  };
/** Drops stubs at the ends of paths and the shorter one of two parallel runs on nearly the same line: fences and rails never stand inside each other. */
function tidy(paths) {
  const S = [];
  for (const { pts: p, closed } of paths) {
    if (!closed) stubs(p);
    for (let i = 0; i < p.length - (closed ? 0 : 1); i++) {
      const a = p[i],
        b = p[(i + 1) % p.length],
        k = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) ? 0 : 1;
      S.push({ p, i, k, at: a[1 - k], lo: Math.min(a[k], b[k]), hi: Math.max(a[k], b[k]) });
    }
  }
  const cut = S.filter((s, i) =>
    S.some((q, j) => {
      const l = q.hi - q.lo - s.hi + s.lo;
      return (
        i !== j &&
        q.k === s.k &&
        Math.abs(q.at - s.at) < 0.16 &&
        Math.min(q.hi, s.hi) - Math.max(q.lo, s.lo) > 0.03 &&
        (l > 1e-6 || (l > -1e-6 && j < i))
      );
    }),
  );
  if (!cut.length) return paths;
  const out = [];
  for (const { pts: p, closed } of paths) {
    const c = new Set(cut.filter((s) => s.p === p).map((s) => s.i));
    if (!c.size) {
      out.push({ pts: p, closed });
      continue;
    }
    const n = p.length,
      m = closed ? n : n - 1,
      s0 = closed ? [...c][0] + 1 : 0;
    let cur = [];
    for (let j = 0; j < m; j++) {
      const i = (s0 + j) % n;
      if (c.has(i)) {
        if (cur.length > 1) out.push({ pts: cur, closed: false });
        cur = [];
      } else {
        if (!cur.length) cur.push(p[i]);
        cur.push(p[(i + 1) % n]);
      }
    }
    if (cur.length > 1) out.push({ pts: cur, closed: false });
  }
  return out.filter((q) => q.closed || stubs(q.pts).length > 2 || leg(q.pts[0], q.pts[1]) > 0.35);
}
// ================================================================================================ things on walls
/** One window; false when there is no room. */
function win(P, w, u, y, W, H, o = {}) {
  if (u - W / 2 < 0.14 || u + W / 2 > w.L - 0.14 || y < w.v.y0 - 0.01 || y + H > w.v.y1 - 0.12) return false;
  const c = P.c,
    sh = o.shutters ?? (W < 1.3 && H > 1 ? c.shutters : undefined),
    e = sh !== undefined ? W / 2 + 0.06 : c.trim ? 0.19 : 0.1,
    sill = H < 1.95 && y - w.v.y0 > 0.3,
    room = w.room - 0.03;
  if (room < 0.18) return false;
  return w.put(
    w.box(
      u - W / 2 - e,
      u + W / 2 + e,
      y - (sill ? 0.17 : -0.01),
      y + H + (o.hood ? 0.34 : 0.1),
      0,
      o.hood ? 0.45 : 0.17,
    ),
    (mb) =>
      windowGeo(
        mb,
        u,
        y,
        0,
        W,
        H,
        {
          kind: H > 2 && c.win === 'grid' ? 'casement' : c.win,
          hex: c.frame,
          shutters: sh,
          trim: c.trim,
          sill: sill ? undefined : false,
          ...o,
        },
        0,
      ),
  );
}
/** Windows on all storeys of a wall. role: 'view' big, 'back' mixed, 'side' few small ones. */
function windows(P, v, s, role, tag, o = {}) {
  const w = P.on(v, s),
    r = P.S('w' + tag + s),
    big = role === 'view',
    n = Math.max(1, Math.round(w.L / (o.bay ?? (big ? 2.5 : role === 'side' ? 3.6 : 2.9)))),
    sel = range(n).map(() => r.next()),
    z = P.on(v, s).at(w.L / 2)[1],
    sty = r.next();
  for (let y = v.fl + Math.ceil((v.y0 - v.fl) / v.fh - 0.02) * v.fh, k = 0; y < v.y1 - 1.9; y += v.fh, k++)
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) * w.L) / n,
        m = w.L / n,
        q = (sel[i] * 7.3 + (role === 'side' ? k * 0.31 : 0)) % 1,
        low = y < 0 ? Math.max(y, P.gy(z) + 0.35) : y,
        th = (h, W, H, x = {}) =>
          low <= y + h &&
          win(P, w, u, y + h, Math.min(W, m - 0.3), Math.min(H, v.y1 - y - h - 0.2), { ...o.win, ...x });
      if (big) {
        if (q < 0.55) th(0.12, sty < 0.5 ? 2.2 : 1.7, 2.05) || th(0.85, 1.6, 1.25);
        else if (q < 0.9) th(0.85, 1.7, 1.25);
        else th(0.4, 0.9, 1.7);
      } else if (role === 'back') {
        if (q < 0.35) th(0.85, 1.6, 1.2);
        else if (q < 0.6) th(0.12, 1.7, 2) || th(1, 1, 1);
        else if (q < 0.9) th(1.1, 0.75, 0.95);
      } else if (q < 0.4) th(1.1, 0.65, 0.95);
      else if (q < 0.55) th(0.9, 1.3, 1.1);
      else if (q < 0.68) th(1.7, 1.2, 0.45);
    }
}
/** Balcony with its window door and some life. */
function balc(P, v, s, u0, u1, y, o = {}) {
  const w = P.on(v, s),
    r = P.S('b' + s + Math.round(u0 * 10) + '_' + Math.round(y * 10) + v.kind),
    d = o.depth ?? 1.2,
    h = 1.05,
    rail = o.rail ?? P.c.rail,
    hex = o.hex ?? (rail === 'wall' ? v.hex : P.c.railHex),
    life = r.next();
  u0 = Math.max(0.12, u0);
  u1 = Math.min(w.L - 0.12, u1);
  if (u1 - u0 < 1.2 || w.room < d - 0.55 || (y - P.F < 2.8 && w.room < d + 0.05)) return false;
  const ok = w.put(
    [
      w.box(u0, u1, y - 0.18, y - 0.001, 0, d),
      w.box(u0, u0 + 0.13, y, y + h, 0, d),
      w.box(u1 - 0.13, u1, y, y + h, 0, d),
      w.box(u0, u1, y, y + h, d - 0.14, d),
    ],
    (mb, lod) =>
      balcony(
        mb,
        u0,
        u1,
        0,
        y,
        { depth: d, rail, h, hex, slab: mixHex(v.hex, 0xe3e6e6, 0.6), far: u1 - u0 > w.L * 0.22 },
        lod,
      ),
    2,
    0.02,
  );
  if (!ok) return false;
  const L = u1 - u0,
    n = Math.max(1, Math.floor(L / 2.6));
  if (o.doors !== false)
    for (let i = 0; i < n; i++) win(P, w, u0 + ((i + 0.5) * L) / n, y + 0.03, Math.min(1.9, L / n - 0.4), 2.05);
  if (life < 0.35 && L > 1.8)
    w.put(w.box(u0 + 0.3, u1 - 0.3, y + 1.15, y + 1.98, d * 0.4 - 0.12, d * 0.4 + 0.12), (mb) =>
      laundry(mb, u0 + 0.3, Math.min(u1 - 0.3, u0 + 2.6), y + 1.95, d * 0.4, P.S('ld' + y + u0)),
    );
  else if (life < 0.6)
    for (const e of [0.35, 0.72])
      w.put(w.box(u0 + e, u0 + e + 0.36, y, y + 0.8, d - 0.55, d - 0.19), (mb) =>
        planterPot(mb, u0 + e + 0.18, y, d - 0.37, 0.15, P.S('pp' + y + e)),
      );
  if (life > 0.5)
    w.put(w.box(u1 - 1.05, u1 - 0.15, y, y + 0.7, 0, 0.36), (mb) => acUnit(mb, u1 - 0.6, y + 0.02, 0, { foot: true }));
  return true;
}
/** House door with canopy, lamp, letter box and name plate at height y. */
function entry(P, v, s, u, y, o = {}) {
  const w = P.on(v, s),
    c = P.c,
    r = P.S('door' + s),
    W = o.slim ? 0.9 : (o.w ?? r.pick([0.95, 1.1, 1.35])),
    can = o.canopy ?? Math.min(r.pick([0.7, 0.9, 1.1]), w.room - 0.05),
    kind = o.kind ?? c.door;
  u = clamp(u, W / 2 + (o.slim ? 0.1 : 0.35), w.L - W / 2 - (o.slim ? 0.1 : 0.35));
  if (can < 0.25) return false;
  return w.put(
    [
      w.box(u - W / 2 - (o.slim ? 0.08 : 0.12), u + W / 2 + (o.slim ? 0.08 : 0.12), y, y + 2.45, 0, Math.min(can, 0.5)),
      ...(o.slim ? [] : [w.box(u - W / 2 - 0.45, u + W / 2 + 0.52, y + 1, y + 2.2, 0, 0.22)]),
      w.box(u - W / 2 - 0.5, u + W / 2 + 0.5, y + 2.46, y + 2.75, 0, can),
    ],
    (mb, lod) => {
      if (lod > 1 && (can < 0.55 || W + 0.9 < w.L * 0.22)) return;
      door(mb, u, y, 0, W, 2.1, { kind, hex: c.doorHex, frame: c.frame, lamp: !o.slim }, lod);
      mb.use(o.roof ?? mixHex(v.hex, 0xffffff, 0.3), M.PLAIN).box(
        u - W / 2 - 0.45,
        y + 2.52,
        0,
        u + W / 2 + 0.45,
        y + 2.66,
        can,
        'xXyYZ',
      );
      if (!lod && !o.slim) {
        mb.use(0x55657e, M.PLAIN).box(u + W / 2 + 0.17, y + 1.1, 0, u + W / 2 + 0.47, y + 1.4, 0.13, 'xXyYZ');
      }
    },
    2,
  );
}
/** Air conditioners, pipes, meters, vents on the walls away from the street. */
function service(P, v, sides = 'lrb', k = 1) {
  const r = P.S('svc' + Math.round(v.x0 * 7 + v.z0 * 3 + v.y0));
  for (const s of sides) {
    const w = P.on(v, s),
      q = range(8).map(() => r.next());
    if (w.room < 0.42 || w.L < 1.5) continue;
    const lo = Math.max(v.y0, (P.gy(w.at(0)[1]) + 0.3) * (v.y0 < 0 ? 1 : 0)),
      H = v.y1 - lo;
    if (q[0] < 0.8 * k) {
      const u = q[1] < 0.5 ? 0.3 : w.L - 0.3;
      w.put(w.box(u - 0.09, u + 0.09, lo, v.y1 - 0.02, 0, 0.17), (mb) =>
        pipeRun(mb, u, lo + 0.05, v.y1 - 0.35, 0, { r: 0.045, shoe: true }),
      );
    }
    for (let i = 0; i < 3; i++)
      if (q[2 + i] < 0.55 * k) {
        const u = 0.7 + q[5 + i] * (w.L - 1.4),
          y = lo + (i ? (i * 0.33 + 0.12) * H : 0.05);
        w.put(w.box(u - 0.5, u + 0.5, y - 0.12, y + 0.7, 0, 0.36), (mb) =>
          acUnit(mb, u, y, 0, { foot: !i, pipe: 0.3 }),
        );
      }
    if (q[0] > 0.35) {
      const u = 0.5 + q[4] * (w.L - 1);
      w.put(w.box(u - 0.33, u + 0.33, lo + 1.15, lo + 1.62, 0, 0.16), (mb) => meterBoxes(mb, u, lo + 1.2, 0, 2));
    }
    if (q[6] < 0.6) {
      const u = 0.4 + q[7] * (w.L - 0.8),
        y = v.y1 - 0.75;
      w.put(w.box(u - 0.2, u + 0.2, y, y + 0.4, 0, 0.24), (mb) => vent(mb, u, y, 0, {}));
    }
  }
}
/** Everything ordinary on one volume. o: view = side with the big windows, blind = sides without windows. */
function dress(P, v, tag, o = {}) {
  const view = o.view ?? (P.down ? 'b' : 'f');
  for (const s of 'frbl') {
    if (o.blind?.includes(s)) continue;
    windows(P, v, s, s === view || s === 'f' ? 'view' : s === 'b' || s === P.st ? 'back' : 'side', tag, o);
  }
  service(P, v, o.svc ?? 'lrb');
}

// ================================================================================================ access and yards
/** Stairs from the street to a terrace at height y. a: left end in plan coordinates. mode 'in' climbs into the lot, 'along' beside the street. Returns { len, dep, top: [x, z] } in plan coordinates. */
function stairs(P, a, y, o = {}) {
  const H = y - P.F,
    w = o.w ?? 1.25,
    Z = P.Z,
    mode = o.mode ?? 'in',
    wall = { wall: P.wall, wm: P.wmat, pri: 1 };
  if (H < 0.3) {
    P.gate(a, a + w, Z - 0.6, Z + 0.3, y);
    return { len: w, dep: 0, top: [a + w / 2, Z] };
  }
  const tr = o.tread ?? 0.27,
    n = Math.ceil(H / 0.178),
    run = n * tr;
  if (mode === 'in') {
    P.cell(a, a + w, Z - run, Z, P.F, 'none', wall);
    P.gate(a, a + w, Z - run - 0.3, Z - run + 0.3, y);
    const [x0, x1] = P.mx(a, a + w);
    P.draw(
      (mb, lod) =>
        straightStair(
          mb,
          (x0 + x1) / 2,
          Z,
          P.F,
          y,
          {
            w: w - 0.004,
            n,
            tread: tr,
            hex: o.hex ?? 0xd3d6d4,
            mat: o.mat ?? M.CONCRETE,
            rail: H > 0.8 ? (w > 2.2 ? 'middle' : 'side') : false,
            back: false,
          },
          lod,
        ),
      1,
    );
    P.claims.push({ x0, x1, z0: Z - run, z1: Z, y0: P.F, y1: y + 2 });
    return { len: w, dep: run, top: [a + w / 2, Z - run - 0.2] };
  }
  const f = P.F + 0.17,
    land = 0.95,
    h2 = y - f,
    m = Math.ceil(h2 / 0.178),
    L = land + m * tr,
    dir = P.m;
  P.cell(a, a + land, Z - w, Z, f, 'concrete', wall);
  P.cell(a + land, a + L, Z - w, Z, f, 'none', wall);
  P.gate(a + L - 0.3, a + L + 0.3, Z - w, Z, y);
  const [x0, x1] = P.mx(a, a + L),
    foot = dir > 0 ? x0 + land : x1 - land,
    zc = Z - w / 2;
  P.draw(
    (mb, lod) =>
      at(
        mb,
        foot,
        0,
        zc - 0.013 /* its open side stands 3 cm behind the wall it ends at */,
        dir > 0 ? -Math.PI / 2 : Math.PI / 2,
        () =>
          straightStair(
            mb,
            0,
            0,
            f,
            y,
            {
              w: w - 0.03,
              n: m,
              tread: tr,
              hex: o.hex ?? 0xd3d6d4,
              mat: o.mat ?? M.CONCRETE,
              rail: 'both',
              back: false,
            },
            lod,
          ),
      ),
    1,
  );
  P.claims.push({ x0, x1, z0: Z - w, z1: Z, y0: P.F, y1: y + 2 });
  return { len: L, dep: w, top: [a + L + 0.4, Z - w / 2], L };
}
Plan.prototype.gate = function (x0, x1, z0, z1, y) {
  [x0, x1] = this.mx(x0, x1);
  this.gates.push({ x0, x1, z0, z1, y });
};
const alongLen = (H, tr = 0.27) => 0.95 + Math.ceil((H - 0.17) / 0.178) * tr;
/** Garage doors in the front face of a terrace: a recess with a roller, slatted or panel door. */
function garage(P, a, w, h, i = 0) {
  const Z = P.Z,
    r = P.S('gar' + i),
    kind = r.i(0, 2),
    hex = r.pick([0xd9dee2, 0xb9c4cc, 0x9c7454, 0x7f93a8, 0xe9e4d8, 0x8b99a8]),
    dep = 0.5;
  P.cell(a, a + w, Z - dep, Z, P.F + 0.03, 'concrete', { pri: 1 });
  const [x0, x1] = P.mx(a, a + w),
    z = Z - dep,
    y = P.F + 0.03;
  P.draw((mb, lod) => {
    if (kind === 0 || lod) rollerDoor(mb, x0 + 0.12, x1 - 0.12, y, z, h, { hex }, lod);
    else door(mb, (x0 + x1) / 2, y, z, w - 0.36, h - 0.08, { kind: 'garage', hex }, lod);
    if (!lod) lampWall(mb, (x0 + x1) / 2, y + h + 0.16 + 0.04, z, 'tube');
  }, 1);
  P.claims.push({ x0, x1, z0: z, z1: Z, y0: P.F, y1: P.F + h });
}
/** Small life on a free part of the ground (plan coordinates when mirror is true). list: names with weights. */
const LIFE = {
  tree: (P, x, z, y, r) => {
    const id = r.pick(P.trees ?? ['tree_round_s', 'tree_pine', 'tree_sakura', 'tree_round_s']),
      s = r.f(0.45, 0.72),
      a = r.f(0, 6);
    return [[0.7, 0.7, 2.2], (mb) => prop(mb, id, x, y, z, a, s, r.i(1, 999)), 1];
  },
  bush: (P, x, z, y, r) => {
    const id = r.pick(['bush_a', 'bush_b']),
      s = r.f(0.6, 0.95),
      a = r.f(0, 6);
    return [[1, 1, 0.9], (mb) => prop(mb, id, x, y, z, a, s, 5), 1];
  },
  pot: (P, x, z, y, r) => {
    const q = r.fork(1);
    return [[0.4, 0.4, 0.8], (mb) => planterPot(mb, x, y, z, 0.17, q)];
  },
  bike: (P, x, z, y, r) => {
    const a = r.pick([0, Math.PI]);
    return [[0.7, 1.8, 1.1], (mb) => prop(mb, 'bicycle_parked', x, y, z, a, 1, r.i(1, 99)), 0];
  },
  ishi: (P, x, z, y, r) => {
    const h = r.f(0.8, 1.5);
    return [[0.7, 0.7, 1.9], (mb, l) => ishi(mb, x, y, z, h, l)];
  },
  rock: (P, x, z, y, r) => {
    const s = r.f(0.35, 0.6),
      h = r.pick([ROCK, 0xa9b0b2, 0xc3bfb2]);
    return [[1.2, 1.2, 0.6], (mb, l) => rock(mb, x, y, z, s, l, h)];
  },
  bench: (P, x, z, y, r) => [[1.7, 0.7, 1], (mb) => prop(mb, 'bench', x, y, z, 0, 1, 3), 0],
  dry: (P, x, z, y, r) => {
    const q = r.fork(2);
    return [[2.7, 0.9, 2], (mb) => laundryFrame(mb, x - 1.1, x + 1.1, z, y, q)];
  },
  shed: (P, x, z, y, r) => {
    const w = r.chance(0.5),
      h = r.pick([0xcfd9d2, 0xb9c4cc, 0xd9cdb8]);
    return [[1.9, 1.3, 2.2], (mb, l) => gardenShed(mb, x - 0.85, z - 0.55, 1.7, 1.1, y, { wood: w, hex: h }, l), 0];
  },
  gas: (P, x, z, y) => [
    [0.9, 0.5, 1.5],
    (mb, l) => {
      if (l) return;
      for (const s of [-1, 1]) {
        mb.use(0xc9d2d8, M.PLAIN).cyl(x + s * 0.2, y, z, 0.17, 1.15, 8);
        mb.use(0x8b99a8, M.PLAIN).cyl(x + s * 0.2, y + 1.15, z, 0.07, 0.14, 6);
      }
    },
  ],
  table: (P, x, z, y, r) => {
    const h = r.pick([0xe5522f, 0xf4f1ea, 0x4a8fc8, 0xf2b33c, 0x5f9f78]);
    return [
      [2.1, 2.1, 2.6],
      (mb, l) => {
        if (l) return;
        mb.use(0xf0ece2, M.PLAIN).cyl(x, y + 0.68, z, 0.5, 0.05, 9, { capBottom: true });
        mb.use(STEEL, M.PLAIN).cyl(x, y, z, 0.035, 2.35, 5);
        mb.use(h, M.PLAIN).cyl(x, y + 2.02, z, 1.15, 0.42, 8, { r1: 0.05, cap: false });
        mb.cyl(x, y + 2, z, 1.15, 0.42, 8, { r1: 0.05, cap: false, capBottom: true });
        for (const a of [0.4, 2.5, 4.4])
          mb.use(0xb98a5e, M.WOOD).cbox(x + Math.cos(a) * 0.78, y, z + Math.sin(a) * 0.78, 0.36, 0.44, 0.36, 'xXYzZ');
      },
    ];
  },
  vend: (P, x, z, y) => [[1.1, 0.9, 1.95], (mb) => prop(mb, 'vending_machine', x, y, z, 0, 1, 7), 1],
};
/** Scatters things over the tops of volumes. */
function life(P, list, tops, tag, n) {
  const names = Object.keys(list),
    W = names.map((k) => list[k]),
    r = P.S('life' + tag);
  if (!tops.length) return;
  const A = tops.map((v) => (v.x1 - v.x0) * (v.z1 - v.z0));
  for (let i = 0; i < n; i++) {
    const q = r.fork(i),
      v = q.weighted(tops, A),
      k = q.weighted(names, W),
      x = q.f(v.x0 + 0.3, v.x1 - 0.3),
      z = q.f(v.z0 + 0.3, v.z1 - 0.3),
      y = v.y1,
      [s, fn, lod = 0] = LIFE[k](P, x, z, y, q);
    const b = P.spot(x, z, y, s[0], s[1], s[2]);
    if (b.x0 < v.x0 + 0.02 || b.x1 > v.x1 - 0.02 || b.z0 < v.z0 + 0.02 || b.z1 > v.z1 - 0.02) continue;
    P.put(b, fn, lod, 0.06);
  }
}
/** Car on a pad: centre in plan coordinates, along z. */
function car(P, a, z, y, i = 0) {
  const r = P.S('car' + i),
    x = P.m * a,
    id = r.weighted(['car_kei', 'car_compact', 'car_wagon', 'car_suv', 'car_sedan'], [4, 4, 2, 2, 2]),
    q = r.chance(0.7),
    yaw = r.chance(0.6) ? Math.PI : 0;
  const b = P.spot(x, z, y, 2, 4.9, 1.9);
  if (P.free(b)) {
    P.claims.push(b);
    if (q) P.draw((mb) => prop(mb, id, x, y, z, yaw, 1, r.i(1, 999)), 1);
    return true;
  }
  return false;
}
/** Post from the foundation to height y1 with a footing. */
function post(P, x, z, y0, y1, w, hex, mat = M.WOOD) {
  P.claims.push({ x0: x - w / 2, x1: x + w / 2, z0: z - w / 2, z1: z + w / 2, y0, y1 });
  P.draw((mb, lod) => {
    mb.use(hex, mat).cbox(x, y0, z, w, y1 - y0, w, 'xXzZ');
  }, 1);
}
/** Grid of stilts under a floor at height y (real coordinates) with diagonal braces. */
function stilts(P, v, y, o = {}) {
  const w = o.w ?? 0.2,
    hex = o.hex ?? DARKWOOD,
    nx = Math.max(1, Math.round((v.x1 - v.x0 - 0.5) / (o.gap ?? 2.8))),
    nz = Math.max(1, Math.round((v.z1 - v.z0 - 0.5) / (o.gap ?? 2.8))),
    X = (i) => off(lerp(v.x0 + 0.25, v.x1 - 0.25, i / nx), 'x'),
    Z = (j) => off(lerp(v.z0 + 0.25, v.z1 - 0.25, j / nz), 'z'),
    y0 = -P.D,
    off = (u, k) =>
      P.V.some((q) => [q[k + 0], q[k + 1]].some((f) => Math.abs(Math.abs(u - f) - w / 2) < 0.012)) ? u + 0.03 : u; // no post face in the plane of a wall
  for (let i = 0; i <= nx; i++)
    for (let j = 0; j <= nz; j++)
      if (
        P.free({ x0: X(i) - w, x1: X(i) + w, z0: Z(j) - w, z1: Z(j) + w, y0: Math.min(y - 0.5, -0.02), y1: y - 0.01 })
      )
        post(P, X(i), Z(j), y0, y, w, hex, o.mat);
  if (o.brace !== false && y - y0 > 1.8)
    for (const q of [
      { x0: v.x0, x1: v.x1, z0: v.z0 - 0.1, z1: v.z0 + 0.45 },
      { x0: v.x0 - 0.1, x1: v.x0 + 0.45, z0: v.z0, z1: v.z1 },
      { x0: v.x1 - 0.45, x1: v.x1 + 0.1, z0: v.z0, z1: v.z1 },
    ])
      P.claims.push({ ...q, y0, y1: y - 0.02 });
  const side = (u, d, k, ax) => {
    u += d * (w * 0.5 + 0.04) * k;
    while (P.V.some((q) => [q[ax + 0], q[ax + 1]].some((f) => Math.abs(Math.abs(u - f) - 0.035) < 0.014)))
      u += d * 0.03;
    return u;
  }; // nor a brace
  if (o.brace !== false && y - y0 > 1.8)
    P.draw((mb) => {
      mb.use(mixHex(hex, 0xffffff, 0.12), o.mat ?? M.WOOD);
      for (const s of 'blr') {
        const f = s === 'b',
          n = f ? nx : nz;
        for (let i = 0; i < n; i++) {
          const q = (e) => (f ? [X(i + e), Z(0) - 0.0] : [s === 'l' ? X(0) : X(nx), Z(i + e)]),
            a = q(0),
            c = q(1),
            lo = Math.max(y0 + 0.4, y - 3.4),
            hi = y - 0.35;
          const p = (u, h, k) =>
            f ? [u[0], h, side(u[1], -1, k, 'z')] : [side(u[0], s === 'l' ? -1 : 1, k, 'x'), h, u[1]];
          beam(mb, p(a, lo, 1), p(c, hi, 1), 0.07, 0.12);
          beam(mb, p(a, hi, 2.1), p(c, lo, 2.1), 0.07, 0.12);
        }
      }
    }, 0);
}

// ================================================================================================ archetypes
export const archetypes = [];
function reg(id, zh, o, plan) {
  const make = (b, rng) => {
    const P = new Plan(b, rng);
    plan.mass(P);
    if (!P.C.length) P.cell(-P.X, P.X, -P.Z, P.Z, 0, P.green);
    P.ground();
    return P;
  };
  archetypes.push({
    id,
    zh,
    floorH: 3,
    int: [0, 1],
    ...o,
    build(b, mb, lod, rng) {
      const P = make(b, rng);
      for (const q of P.rails)
        if (lod < 2)
          P.edge([q.v], { parapet: true, h: q.h, hex: q.hex ?? q.v.hex, mat: q.v.wm >= 40 ? M.PLASTER : q.v.wm });
        else if (
          !q.v.small &&
          !P.V.some(
            (o) =>
              o !== q.v &&
              o.kind === 'bld' &&
              o.y0 < q.v.y1 + 0.1 &&
              o.y1 > q.v.y1 + 0.1 &&
              o.x0 < q.v.x1 + 0.01 &&
              o.x1 > q.v.x0 - 0.01 &&
              o.z0 < q.v.z1 + 0.01 &&
              o.z1 > q.v.z0 - 0.01,
          )
        )
          mb.use(q.hex ?? q.v.hex, M.PLASTER).box(q.v.x0, q.v.y1, q.v.z0, q.v.x1, q.v.y1 + q.h, q.v.z1, 'xXzZ');
      fences(P, plan.fence);
      plan.dress(P, lod); // the large parts (item level 2: porches, skirt roofs, balconies, stair houses) stay up to the far boxes

      P.drawBoxes(mb, lod);
      P.drawRoofs(mb, lod);
      for (const q of P.items) if (lod <= q.lod) q.fn(mb, lod);
      if (!lod) P.wallLife(mb);
    },
    far(b, rng) {
      const P = make(b, rng),
        L = P.V.filter((v) => v.kind === 'bld' && !v.small)
          .sort((p, q) => vol(q) - vol(p))
          .slice(0, 3);
      return {
        color: P.c.wall,
        roof: P.farRoof ?? (P.roofs.length ? P.c.roof : P.c.flat),
        fac: plan.fac ?? FAR.HOUSE,
        boxes: L.map((v) => [
          (v.x0 + v.x1) / 2,
          (v.z0 + v.z1) / 2,
          v.x1 - v.x0,
          v.z1 - v.z0,
          Math.max(0, v.y0 < 0.4 ? 0 : v.y0),
          Math.max(0.5, v.y1 + (v.rise || 0) * 0.55),
        ]),
      };
    },
  });
}
const vol = (v) => (v.x1 - v.x0) * (v.z1 - v.z0) * (v.y1 - Math.max(0, v.y0));

/** Massing of an ordinary house of n storeys on a rectangle, floor at y. Fills P.house = { main, parts, terraces }. */
function house(P, x0, x1, z0, z1, y, n, o = {}) {
  const r = P.S('house' + (o.tag || '')),
    fh = P.b.floorH,
    W = x1 - x0,
    D = z1 - z0,
    u = r.next(),
    base = o.base ?? y,
    H = { parts: [], terraces: [] },
    lk = (e) => look(P, { fl: y, ...e }),
    fr = o.front ?? 'f',
    back = fr === 'b',
    kind = o.kind ?? P.c.kind,
    sec = r.chance(0.45) ? { hex: P.c.wall2, wm: P.c.wm2 } : {};
  const add = (v) => {
    if (v) H.parts.push(v);
    return v;
  };
  const top = (v, e = {}) =>
      kind === 'flat'
        ? P.roof(v, 'flat', { h: r.f(0.25, 0.7) })
        : P.roof(v, kind, {
            over: r.f(0.35, 0.65),
            k: r.f(0.36, 0.62),
            axis: r.pick([undefined, 'x', 'z']),
            high: r.pick(['b', 'b', 'f', 'l', 'r']),
            rise: kind === 'shed' ? r.f(0.8, 1.7) : undefined,
            ...e,
          }),
    deck = (v) => {
      v.top = r.pick(['wood', 'tile', 'wood']);
      H.terraces.push(v);
    };
  if (n > 1 && u < 0.3 && D > 6.2) {
    // the upper storeys step back from the view
    const s = r.f(1.5, Math.min(2.8, D * 0.32)),
      a = add(P.vol(x0, x1, z0, z1, base, y + fh, lk()));
    deck(a);
    H.main = add(
      P.vol(
        x0 + (r.chance(0.4) ? Math.min(1.4, W * 0.2) : 0),
        x1,
        back ? z0 + s : z0,
        back ? z1 : z1 - s,
        y + fh,
        y + n * fh,
        lk(sec),
      ),
    );
    top(H.main);
    H.low = a;
  } else if (n > 1 && u < 0.62 && W > 6.4 && !o.full) {
    // a lower wing beside the main house
    const w = W * r.f(0.52, 0.68),
      s = Math.min(D * 0.25, r.f(0.5, 1.8));
    H.main = add(P.vol(x0, x0 + w, z0, z1, base, y + n * fh, lk()));
    const a = add(P.vol(x0 + w, x1, z0 + (back ? s : 0), z1 - (back ? 0 : s), base, y + (n - 1) * fh, lk(sec)));
    top(H.main);
    if (r.chance(0.6)) deck(a);
    else P.roof(a, 'shed', { rise: 0.7, high: P.sd('l'), over: 0.3 });
    H.low = H.main;
  } else if (n > 1 && u < 0.8 && o.jetty !== false) {
    const s = r.f(0.45, 0.8),
      a = add(P.vol(x0, x1, z0, z1, base, y + fh, lk(sec)));
    a.top = 'none';
    H.main = add(P.vol(x0, x1, back ? z0 - s : z0, back ? z1 : z1 + s, y + fh, y + n * fh, lk()));
    top(H.main);
    H.low = a;
  } else if (n > 1 && r.chance(0.65)) {
    const g = r.chance(0.6) ? 1 : n - 1;
    H.low = add(P.vol(x0, x1, z0, z1, base, y + g * fh, lk({ hex: P.c.wall2, wm: P.c.wm2, top: 'none' })));
    H.main = add(P.vol(x0, x1, z0, z1, y + g * fh, y + n * fh, lk()));
    top(H.main); // two-tone
  } else {
    H.main = H.low = add(P.vol(x0, x1, z0, z1, base, y + n * fh, lk()));
    top(H.main);
  }
  return (P.house = H);
}
/** Doors, balconies, windows and services of P.house. door: [side, u as share of the wall], y = floor level. */
function dressHouse(P, H, y, o = {}) {
  const r = P.S('dh'),
    fh = P.b.floorH,
    view = o.view ?? (P.down ? 'b' : 'f'),
    low = H.low;
  if (o.door !== false) {
    const [s, k] = o.door ?? ['f', r.f(0.2, 0.8)],
      w = P.on(low, s);
    for (const [e, slim] of o.near
      ? [[k, false], [k, true], ...[-0.3, 0.3, -0.6, 0.6].map((d) => [k + d / w.L, true])]
      : [k, 0.5, 0.25, 0.75, 0.12, 0.88].map((e) => [e, o.slim]))
      if (entry(P, low, s, e * w.L, y + (o.dy ?? 0.05), { slim }) || o.slim) break;
  } /* near: the door stays at the head of its stairs */
  for (const v of H.terraces) P.edge([v], { kind: P.c.rail, hex: P.c.rail === 'wall' ? v.hex : P.c.railHex, h: 1.05 });
  const m = H.main;
  for (let q = m.y1 - fh; q > (o.balcFrom ?? y) - fh * 3; q -= fh)
    if (q > m.y0 + 0.5 && r.chance(0.62) && (q > y - 0.1 || q > -P.D + 2.4)) {
      const L = P.on(m, view).L,
        a = r.pick([0, 0, 0.3]),
        e = r.pick([1, 1, 0.65]);
      balc(P, m, view, L * a, L * Math.max(e, a + 0.5), q + 0.02, { depth: r.f(1, 1.5) });
    }
  H.parts.forEach((v, i) => dress(P, v, i, { view }));
  if (H.terraces.length) life(P, { pot: 4, table: 1.5, dry: 1.2, bench: 0.6 }, H.terraces, 'tr', 9);
  if (m && !m.pitched) {
    const q = r.next();
    if (q < 0.4)
      P.put(P.spot((m.x0 + m.x1) / 2, (m.z0 + m.z1) / 2, m.y1, 3.2, 2.2, 1), (mb, lod) =>
        solarArray(
          mb,
          (m.x0 + m.x1) / 2 - 1.5,
          (m.z0 + m.z1) / 2 - 1,
          (m.x0 + m.x1) / 2 + 1.5,
          (m.z0 + m.z1) / 2 + 1,
          m.y1,
          {},
          lod,
        ),
      );
    else if (q < 0.7)
      P.put(P.spot(m.x0 + 0.8, m.z0 + 0.8, m.y1 + 0.02, 1.4, 1.6, 2.7), (mb) =>
        antenna(mb, m.x0 + 0.8, m.z0 + 0.8, m.y1, { kind: 'tv' }),
      );
  }
}
/** Fences on all free edges of the ground; made before anything else so that things keep clear of them. o: fence, min. */
function fences(P, o = {}) {
  if (P.F > -0.3 && !P.gates.some((g) => g.z1 > P.Z)) {
    P.gate(-P.X, -P.X * 0.08, P.Z - 0.6, P.Z + 0.3, 0);
    P.gate(P.X * 0.42, P.X * 0.42 + 1.3, P.Z - 0.6, P.Z + 0.3, 0);
  }
  const L = P.V.filter(
      (v) => v.kind === 'earth' && v.cell.kind !== 'none' && v.cell.kind !== 'concrete' && !v.cell.bare,
    ),
    by = new Map();
  for (const v of L) {
    const k = Math.round(v.y1 * 50);
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(v);
  }
  const f = o.fence ?? P.c.fence,
    r = P.S('yard');
  for (const l of by.values())
    P.edge(l, {
      fence: f,
      h: f === 'hedge' ? 1 : r.f(0.95, 1.3),
      hex: f === 'plaster' ? P.c.wall : undefined,
      min: o.min ?? 0.45,
    });
}
/** Things standing on the ground. */
function yard(P, o = {}) {
  const L = P.V.filter(
    (v) => v.kind === 'earth' && v.cell.kind !== 'none' && v.cell.kind !== 'concrete' && !v.cell.bare,
  );
  life(
    P,
    o.list ?? { tree: 3, bush: 4, pot: 2, bike: 1.2, rock: 0.6, shed: 0.7, gas: 0.7, dry: 0.8, bench: 0.3 },
    L,
    'yard',
    o.n ?? 16,
  );
}

const HILL = (w = 1, o = {}) => ({
  zones: { HILLSIDE: w, SUBURB: 0.03 },
  w: [6.5, 34],
  d: [8.5, 28],
  floors: [1, 3],
  ...o,
});

// ---------------------------------------------------------------- garage below, house above
const garageHouse = {
  mass(P) {
    skin(P, ['showa', 'modern', 'west', 'wood', 'concrete'], [3, 3, 2, 1.2, 0.8]);
    const r = P.S('m'),
      { X, Z, F, W } = P,
      T = F < -2.3 ? 0 : F + r.f(2.6, 2.9),
      H = T - F,
      two = W > 12.5 && r.chance(0.6),
      gw = two ? 5.3 : 2.95,
      la = alongLen(H),
      along = gw + la + 2 <= W && 2 * Z > 10.5,
      off = r.f(0.35, 0.6),
      box = T > 0.3 && r.chance(0.5) && 2 * Z > 12;
    P.T = T;
    P.cell(-X, X, -Z, Z, box ? 0 : T, P.green);
    if (box) P.cell(-X, X, Z - 6, Z, T, P.pave);
    else P.cell(-X, X, Z - r.f(1.9, 2.6), Z, T, P.pave);
    garage(P, -X + off, gw, Math.min(2.25, H - 0.32));
    P.st0 = along
      ? stairs(P, -X + off + gw + 0.45, T, { mode: 'along', w: 1.2 })
      : stairs(P, X - 1.62, T, { mode: 'in', w: 1.25 });
    P.along = along;
    const s = along ? r.f(1.75, 2.9) : r.f(1.2, 1.9),
      x1 = along ? X - r.f(0.75, 1.1) : X - 1.95,
      x0 = -X + r.f(0.7, 1),
      z1 = Z - s,
      z0 = Math.max(-Z + r.f(0.9, 2.2), z1 - 11),
      n = Math.max(1, Math.min(P.b.floors, 3));
    house(P, x0 + Math.max(0, (x1 - x0 - 13) * 0.8), x1, z0, z1, T, n, { base: box ? 0 : T });
  },
  dress(P) {
    const w = P.on(P.house.low, P.along ? 'f' : P.sd('r')),
      t = P.st0.top[1];
    dressHouse(P, P.house, P.T, {
      door: P.along
        ? ['f', P.m > 0 ? 0.75 : 0.25]
        : [P.sd('r'), clamp((P.m > 0 ? w.v.z1 - t + 0.7 : t - 0.7 - w.v.z0) / w.L, 0.1, 0.9)],
      near: !P.along,
      view: P.S('vw').chance(P.down ? 0.5 : 0.12) ? 'b' : 'f',
    });
    yard(P);
  },
};
reg('hs_garage', '车库石垣上的住宅', HILL(1.5, { floors: [1, 3] }), garageHouse);

// ---------------------------------------------------------------- on stilts
const stiltHouse = {
  fence: { fence: 'wood', min: 0.6 },
  mass(P) {
    skin(P, ['wood', 'showa', 'modern'], [3, 1.6, 1.2]);
    const r = P.S('m'),
      { X, Z, F } = P,
      d = 2 * Z,
      n = P.b.floors,
      x0 = -X + r.f(0.75, 1.2);
    let x1 = X - r.f(0.75, 1.2);
    P.posts = [];
    if (P.c.kind === 'hip') P.c.kind = 'gable';
    if (F > -1 && P.D > 1.5) {
      const up = F < -0.3 ? Math.ceil(-F / 0.178) * 0.27 + 0.85 : 0,
        f = Math.max(up, d > 13.5 && r.chance(0.7) && !up ? 5.4 : r.f(1.3, 2.4)),
        dk = Math.min(r.f(1.6, 2.6), d * 0.18);
      P.mode = 'down';
      P.cell(-X, X, -Z, Z, -1, 'open');
      P.cell(-X, X, Z - f, Z, 0, P.pave);
      if (up) stairs(P, X - 1.7, 0, { w: 1.4 });
      P.y = 0.1;
      house(P, x0, x1, -Z + 0.35 + dk, Z - f - 0.01, P.y, Math.max(1, n), { front: 'b', jetty: false });
      P.deck = P.slab(x0 - 0.35, x1 + 0.3, -Z + 0.35, -Z + 0.35 + dk, P.y - 0.02);
      P.deck2 = P.slab(x1, x1 + 0.6, -Z + 0.35 + dk, Z - f, P.y - 0.02);
      P.f = f;
      if (r.chance(0.6)) {
        const m = P.house.low;
        P.vol(
          x0 + 0.4,
          x0 + 0.4 + (x1 - x0) * r.f(0.35, 0.55),
          Z - f - r.f(3, 4.5),
          Z - f - 0.01,
          -P.D,
          P.y,
          look(P, { hex: P.c.wall2, wm: M.CONCRETE, pat: M.PLASTER, top: 'none', small: true }),
        );
      }
    } else if (F < -1) {
      P.mode = 'up';
      x1 = X - 1.95;
      const s = d * 0.42;
      P.cell(-X, X, -Z, Z, 0, P.green);
      P.cell(-X, X, Z - s, Z, F, 'open');
      P.cell(X - 1.9, X, Z - s, Z, 0, P.pave);
      P.st0 = stairs(P, X - 1.55, 0, { w: 1.25 });
      P.y = 0.32;
      house(P, x0, x1, -Z + r.f(0.9, 1.8), Z - r.f(1.5, 2.1), P.y, Math.max(1, n), { jetty: false });
      P.deck = P.slab(x0 - 0.2, x1, P.house.low.z1, P.house.low.z1 + 1.15, P.y - 0.02);
    } else {
      P.mode = 'flat';
      const L = F + 0;
      P.cell(-X, X, -Z, Z, 0, P.pave);
      if (F < -0.3) stairs(P, X - 1.7, 0, { w: 1.4 });
      P.y = r.f(2.45, 2.75);
      house(P, x0, x1, -Z + r.f(0.9, 1.7), Z - r.f(1.3, 2.4), P.y, Math.max(1, n - 1), { jetty: false });
      const m = P.house.low,
        w = Math.min(3.4, (x1 - x0) * 0.42);
      P.core = P.vol(
        x1 - w,
        x1 - 0.25,
        m.z0 + 0.3,
        m.z1 - 1.1,
        0,
        P.y,
        look(P, { hex: P.c.wall2, wm: P.c.wm2, top: 'none', small: true, pat: M.PLASTER }),
      );
    }
  },
  dress(P) {
    const H = P.house,
      hex = P.c.n === 'modern' ? 0xc3ccd2 : DARKWOOD,
      mat = P.c.n === 'modern' ? M.CONCRETE : M.WOOD;
    for (const v of H.parts)
      if (v.y0 > -0.05 && v.y0 < 3) stilts(P, v, v.y0, { hex, mat, w: mat === M.CONCRETE ? 0.3 : 0.2 });
    for (const k of [P.deck]) if (k) stilts(P, k, k.y0, { hex, mat, w: 0.16, brace: false });
    if (P.deck)
      P.edge([P.deck, P.deck2].filter(Boolean), {
        kind: P.c.n === 'modern' ? 'glass' : 'wood',
        h: 1.05,
        hex: P.c.n === 'modern' ? undefined : 0xa07a56,
      });
    const v = P.mode === 'down' ? 'b' : 'f';
    if (P.core) {
      entry(P, P.core, 'f', P.on(P.core, 'f').L / 2, 0.02, { canopy: 0.6 });
      car(P, -P.X * 0.35, P.Z - 3.6, 0);
    }
    dressHouse(P, H, P.y, {
      view: v,
      door: P.core ? false : P.mode === 'up' ? [P.sd('r'), P.m > 0 ? 0.6 : 0.4] : ['f', P.m > 0 ? 0.75 : 0.25],
      dy: 0.02,
    });
    if (P.mode === 'down' && P.f > 5) car(P, -P.X * 0.42, P.Z - 2.75, 0);
    if (P.deck) life(P, { pot: 3, table: 1, bench: 1 }, [P.deck], 'dk', 5);
    yard(P);
    if (P.mode !== 'flat') {
      const r = P.S('wild');
      for (let i = 0; i < 6; i++) {
        const x = r.f(-P.X + 0.5, P.X - 0.5),
          z = P.mode === 'down' ? r.f(-P.Z + 0.5, 0) : r.f(P.Z * 0.3, P.Z - 0.5),
          y = P.gy(z) - 0.25,
          s = r.f(0.6, 1),
          id = r.pick(['bush_a', 'bush_b']);
        P.put(P.spot(x, z, y, 0.9, 0.9, 0.8), (mb) => prop(mb, id, x, y, z, i, s, i), 1);
      }
    }
  },
};
reg('hs_stilt', '吊脚屋', HILL(1.3), stiltHouse);

// ---------------------------------------------------------------- white cubes stepping along the slope
const terraces = {
  mass(P) {
    skin(P, ['modern', 'west', 'concrete', 'wood'], [4, 1.6, 1.4, 0.7]);
    P.c.kind = 'flat';
    const r = P.S('m'),
      { X, Z, F } = P,
      d = 2 * Z,
      fh = P.b.floorH;
    let n = Math.max(2, P.b.floors);
    const x0 = -X + r.f(0.75, 1.1),
      x1 = X - r.f(0.75, 1.1),
      W = x1 - x0;
    P.steps = [];
    const add = (...a) => {
        const v = P.vol(...a);
        if (v) P.steps.push(v);
        return v;
      },
      tops = ['wood', 'tile', 'grass', 'wood', 'stone'];
    if (P.down) {
      const lower = clamp(Math.floor((P.D - 0.3) / fh), 0, 2),
        up = Math.max(1, n - lower),
        rise = F < -0.3 ? Math.ceil(-F / 0.178) * 0.27 + 0.85 : 0,
        f = Math.max(rise, r.f(1.4, 2.6)),
        zf = Z - f,
        zb = -Z + 0.8,
        S0 = r.f(1.9, 3),
        dep = Math.max(0, d - f - 6),
        s = Math.max(1.2, Math.min(S0, dep / (lower + up))),
        K = Math.floor(dep / s + 0.01),
        in1 = W * r.f(0, 0.3);
      P.cell(-X, X, -Z, Z, -1, 'open');
      P.cell(-X, X, zf - 0.6, Z, 0, P.pave);
      if (rise) stairs(P, X - 1.7, 0, { w: 1.3 });
      const N = lower + up;
      for (let k = 0; k < N; k++) {
        const y0 = (up - 1 - k) * fh,
          last = k === N - 1 || (k === up - 1 && !lower),
          in0 = k || in1 < 1 ? 0 : in1;
        add(
          x0 + in0,
          x1,
          Math.max(zb, zf - 5.2 - s * Math.min(k + 1, K)),
          k >= up ? zf - 0.62 : zf,
          last ? -P.D : y0,
          y0 + fh,
          look(P, {
            fl: y0,
            hex: k % 2 && r.chance(0.5) ? P.c.wall2 : P.c.wall,
            wm: P.c.wm,
            top: k ? r.pick(tops) : 'roof',
          }),
        );
      }
      P.y = 0;
      P.view = 'b';
    } else {
      const T = 0;
      P.cell(-X, X, -Z, Z, T, P.green);
      const H = T - F,
        f = H > 0.3 ? r.f(1.75, 2.6) : r.f(1.3, 5.4),
        la = alongLen(H);
      P.cell(-X, X, Z - f, Z, T, P.pave);
      if (H > 2.3) garage(P, -X + 0.5, 2.9, Math.min(2.2, H - 0.3));
      if (H > 0.3)
        stairs(P, H > 2.3 && la + 5 < 2 * X ? -X + 3.9 : la + 2.2 < 2 * X && H <= 2.3 ? X - la - 1.4 : X - 1.6, T, {
          mode: la + (H > 2.3 ? 5 : 2.2) < 2 * X ? 'along' : 'in',
          w: 1.15,
        });
      const zf = Z - (la + (H > 2.3 ? 5 : 2.2) < 2 * X ? f : Math.max(f, 1.8)),
        zb = -Z + r.f(0.8, 1.8),
        lane = H > 0.3 && !(la + (H > 2.3 ? 5 : 2.2) < 2 * X) ? 1.1 : 0,
        s = Math.min(r.f(1.7, 3), (zf - zb - 3.6) / Math.max(1, n - 1));
      if (s < 1.2) n = Math.max(2, Math.min(n, 1 + Math.floor((zf - zb - 3.6) / 1.2)));
      const sd = r.pick([0, 0, W * 0.24]);
      for (let k = 0; k < n; k++)
        add(
          x0 + (k > 1 ? sd : 0),
          x1 - lane,
          zb,
          zf - s * k,
          T + k * fh,
          T + (k + 1) * fh,
          look(P, { hex: k % 2 && r.chance(0.5) ? P.c.wall2 : P.c.wall, top: k < n - 1 ? r.pick(tops) : 'roof' }),
        );
      P.y = T;
      P.view = 'f';
    }
    const t = P.steps.find((v) => v.top === 'roof');
    if (t) P.roof(t, 'flat', { h: r.f(0.3, 0.9) });
  },
  dress(P) {
    const r = P.S('d'),
      g = P.steps.find((v) => Math.abs(v.fl - P.y) < 0.1),
      dn = P.view === 'b';
    entry(P, g, 'f', P.on(g, 'f').L * (P.m > 0 ? 0.8 : 0.2), P.y + 0.03);
    for (const v of P.steps)
      if (v.top !== 'roof') {
        P.edge([v], { kind: r.pick([P.c.rail, 'glass']), hex: P.c.rail === 'wall' ? v.hex : P.c.railHex, h: 1.05 });
        life(P, { bush: 3, pot: 4, table: 2, bench: 1, dry: 0.8 }, [v], 't' + v.y1.toFixed(1), 9);
      }
    P.steps.forEach((v, i) => {
      const L = P.on(v, P.view).L;
      if (!dn && i === 0) return;
      for (let u = 0; u < Math.max(1, Math.round(L / 3)); u++) {
        const m = L / Math.max(1, Math.round(L / 3));
        win(P, P.on(v, P.view), (u + 0.5) * m, v.fl + 0.06, m - 0.6, 2.25, { kind: 'fixed' });
      }
    });
    P.steps.forEach((v, i) => dress(P, v, i, { view: P.view }));
    const t = P.steps.find((v) => v.top === 'roof');
    if (t)
      P.draw(
        (mb, lod) => roofClutter(mb, t.x0, t.z0, t.x1, t.z1, t.y1, P.S('rc'), { density: 0.35, house: false }, lod),
        2,
      );
    if (!dn && P.F > -0.3) car(P, -P.X * 0.4, P.Z - 2.7, P.y);
    yard(P);
  },
};
reg('hs_terrace', '层层退台宅', HILL(1.2, { floors: [2, 4], int: [0.3, 1] }), terraces);

// ---------------------------------------------------------------- entered from above: a bridge from the street, storeys below it
const bridgeHouse = {
  fence: { min: 0.7 },
  mass(P) {
    skin(P, ['modern', 'wood', 'concrete', 'showa'], [2.5, 2, 1.4, 1.2]);
    const r = P.S('m'),
      { X, Z, F } = P,
      d = 2 * Z,
      fh = P.b.floorH,
      n = P.b.floors,
      x0 = -X + r.f(0.75, 1.2),
      x1 = X - r.f(0.75, 1.2);
    if (P.down) {
      const up = F < -0.3 ? Math.ceil(-F / 0.178) * 0.27 + 0.35 : 0,
        e = 0.6 + up,
        g = Math.max(d > 14 ? r.f(4.9, 5.4) : r.f(1.8, 2.6), e + 0.9),
        bw = r.f(1.7, 2);
      P.mode = 'down';
      P.cell(-X, X, -Z, Z, -1, 'open');
      P.cell(-X, X, Z - e, Z, 0, P.pave, { bare: false });
      house(P, x0, x1, -Z + r.f(1, 2.2), Z - g, 0.08, n, { base: -P.D, front: 'b', jetty: false, full: true });
      P.br = P.slab(x1 - bw - 0.5, x1 - 0.5, Z - g, Z - e, 0.06, { hex: r.pick([0xd3d6d4, BARK]) });
      if (up) stairs(P, x1 - 0.5 - bw / 2 - 0.65, 0, { w: 1.3 });
      else P.gate(x1 - 0.5 - bw, x1 - 0.5, Z - 0.6, Z + 0.3, 0);
      /* the fence opens before the bridge */ if (g > 4.5 && 2 * X > 8.4) {
        P.cp = P.slab(x0 - 0.1, x0 + 2.9, Z - g, Z - e, 0.06, { hex: 0xcfd4d6, wm: M.CONCRETE, top: 'concrete' });
        if (!up) P.gate(x0, x0 + 2.8, Z - 0.6, Z + 0.3, 0);
      }
      P.y = 0.08;
      P.g = g;
    } else {
      P.mode = 'tower';
      const g = clamp(d * 0.34, 3.4, 5.2),
        tw = 2.3,
        T = 0;
      P.cell(-X, X, -Z, Z, T, P.green);
      const H = -F;
      if (H > 1) {
        const k = H > 2 ? 3 : 2;
        for (let i = 0; i < k; i++)
          P.cell(-X, X, Z - g * 0.86 + (g * 0.86 * i) / k, Z, lerp(0, F, (i + 0.65) / k), i % 2 ? 'grass' : P.green, {
            wm: M.TATAMI_STONE,
            bare: true,
          });
      }
      if (n > 1) P.cell(X - 0.45 - tw - 0.6, X, Z - 0.8, Z, F + 0.02, 'paving', { bare: true });
      const y1 = Math.max(fh, F + 2 * 2.7);
      house(P, x0, x1, -Z + r.f(0.8, 1.8), Z - g - r.f(0.1, 0.5), T, n, { jetty: false, full: n > 1 });
      if (n < 2) {
        if (F < -0.3) {
          P.cell(X - 1.75, X - 0.45, Z - g - 0.6, Z, 0, P.pave, { pri: 0.5, bare: true });
          stairs(P, X - 1.75, 0, { w: 1.3 });
        }
      } else
        P.tw = P.vol(
          X - 0.45 - tw,
          X - 0.45,
          Z - 0.75 - 2.4,
          Z - 0.75,
          F + 0.02 - 0.1,
          y1 + 2.6,
          look(P, { hex: P.c.wall2, wm: P.c.wm2, fl: F + 0.02, pat: M.PLASTER, top: 'roof' }),
        );
      if (P.tw) P.roof(P.tw, 'flat', { h: 0.25 });
      const m = P.house.main;
      if (n > 1)
        P.br = P.slab(X - 0.45 - tw + 0.3, X - 0.45 - 0.3, Math.max(m.z1, P.house.low.z1), P.tw.z0, fh, {
          hex: 0xcfd4d6,
          wm: M.CONCRETE,
          top: 'concrete',
        });
      P.y = T;
    }
  },
  dress(P) {
    const H = P.house;
    if (P.br) P.edge([P.br], { kind: P.c.rail === 'wall' ? 'glass' : P.c.rail, h: 1.05, hex: P.c.railHex });
    if (P.cp) {
      P.edge([P.cp], { kind: 'pipe', h: 0.9 });
      stilts(P, P.cp, P.cp.y0, { hex: 0xb9c4cc, mat: M.CONCRETE, w: 0.26, brace: false });
      car(P, -P.X + 2.45, P.Z - 3.1, 0.06);
    }
    if (P.tw) {
      entry(P, P.tw, 'f', P.on(P.tw, 'f').L / 2, P.F + 0.05, { canopy: 0.6 });
      const w = P.on(P.tw, 'f');
      win(P, w, w.L / 2, P.F + 3, 0.7, P.tw.y1 - P.F - 3.7, { kind: 'fixed', sill: false });
      if (P.br) {
        const q = P.on(P.house.main.z1 >= P.br.z0 - 0.01 ? P.house.main : P.house.low, 'f');
        entry(
          P,
          q.v,
          'f',
          (P.br.x0 + P.br.x1) / 2 - q.v.x0 + 0.03 /* its frame never in the plane of the rail */,
          P.br.y1 + 0.02,
          { canopy: 0.5, slim: true },
        );
      }
    }
    const x = P.br ? (P.br.x0 + P.br.x1) / 2 - H.low.x0 : 0;
    dressHouse(P, H, P.y, {
      slim: P.mode === 'down',
      door: P.mode === 'down' ? ['f', x / P.on(H.low, 'f').L] : ['f', P.m > 0 ? 0.25 : 0.75],
      dy: 0.02,
      view: P.mode === 'down' ? 'b' : 'f',
      balcFrom: P.mode === 'down' ? -P.D + 2 : P.y,
    });
    yard(P, { list: P.mode === 'down' ? { pot: 1 } : undefined });
    const r = P.S('g');
    for (const v of P.V.filter((q) => q.kind === 'earth' && q.cell.bare && q.cell.kind !== 'paving'))
      life(P, { bush: 4, rock: 1.4, tree: 1, ishi: 0.3 }, [v], 'tg' + v.y1, 6);
  },
};
reg('hs_bridge', '栈桥入户宅', HILL(1.1, { floors: [1, 3], d: [10, 28] }), bridgeHouse);

// ---------------------------------------------------------------- small block of flats stepped along the slope
const flats = {
  fac: FAR.BALCONY,
  mass(P) {
    skin(P, ['modern', 'west', 'showa', 'concrete'], [3, 1.4, 1.6, 1]);
    const r = P.S('m'),
      { X, Z, F, W } = P,
      d = 2 * Z,
      fh = P.b.floorH,
      n = Math.max(2, P.b.floors),
      T = 0,
      H = T - F,
      along = H > 0.3 && alongLen(H) + (H > 2.4 ? 4.6 : 1.8) < W,
      dn = P.down,
      x0 = -X + r.f(0.7, 1),
      x1 = X - r.f(0.7, 1) - (H > 0.3 && !along ? 1.3 : 0);
    P.y = T;
    const f = d > 15 && H < 0.3 ? 5.3 : r.f(1.8, 2.6),
      zf = Z - f;
    P.cell(-X, X, -Z, Z, dn ? -1 : T, dn ? 'open' : P.green);
    P.cell(-X, X, zf - (dn ? 0.5 : 0), Z, T, P.pave);
    if (H > 2.4) garage(P, -X + 0.45, W > 13 && !along ? 5.3 : 2.95, Math.min(2.2, H - 0.3));
    if (H > 0.3) stairs(P, along ? X - alongLen(H) - 1.2 : X - 1.62, T, { mode: along ? 'along' : 'in', w: 1.3 });
    P.f = f;
    const zb = -Z + r.f(0.8, 1.6),
      L = zf - zb,
      k = Math.min(n, L > 11 ? 3 : 2),
      low = dn ? clamp(Math.floor((P.D - 0.4) / fh), 0, 2) : 0,
      cw = Math.min(2.6, (x1 - x0) * 0.32),
      eq = r.f(0.9, 1.1);
    P.bl = [];
    P.cw = cw;
    for (let i = 0; i < k; i++) {
      const a = zb + (L * i) / k,
        c = zb + (L * (i + 1)) / k,
        m = dn ? n - (k - 1 - i) : n - i,
        y1 = T + Math.max(1, m) * fh;
      const v = P.vol(
        x0 + (i % 2 ? 0 : 0.35),
        x1,
        a,
        c,
        dn && i < k - 1 ? -P.D : i === k - 1 && dn ? -P.D : T,
        y1,
        look(P, {
          fl: T,
          hex: i % 2 ? P.c.wall : mixHex(P.c.wall, P.c.wall2, 0.35),
          bay: 3,
          pat: { f: M.WIN_DOUBLE, b: M.WIN_DOUBLE, l: M.WIN_SMALL, r: M.WIN_SMALL },
        }),
      );
      P.bl.push(v);
    }
    const hi = P.bl.reduce((p, q) => (q.y1 > p.y1 ? q : p));
    for (const v of P.bl) {
      if (v === hi)
        P.roof(v, P.c.kind === 'gable' ? 'hip' : P.c.kind === 'flat' ? 'flat' : 'shed', {
          over: 0.35,
          rise: P.c.kind === 'shed' ? 1 : undefined,
          high: 'b',
        });
      else v.top = r.pick(['tile', 'grass', 'wood', 'stone']);
    }
    P.hi = hi;
  },
  dress(P) {
    const r = P.S('d'),
      fh = P.b.floorH,
      fr = P.bl[P.bl.length - 1],
      w = P.on(fr, 'f'),
      dn = P.down,
      eu = w.L * (P.m > 0 ? 0.86 : 0.14),
      side = P.sd('r');
    w.put(
      [w.box(eu - 1, eu + 1, P.y, P.y + 2.7, 0, 1.2), w.box(eu - 1.2, eu + 1.2, P.y + 2.71, P.y + 3, 0, 1.35)],
      (mb, lod) => {
        door(mb, eu, P.y + 0.03, 0, 1.5, 2.15, { kind: 'double', lamp: true, hex: P.c.frame }, lod);
        mb.use(P.c.accent, M.PLAIN).box(eu - 1.15, P.y + 2.74, 0, eu + 1.15, P.y + 2.92, 1.3, 'xXyYZ');
      },
      1,
    );
    const bu = eu + (P.m > 0 ? -1.7 : 1.7);
    w.put(w.box(bu - 0.62, bu + 0.62, P.y + 0.8, P.y + 1.7, 0, 0.35), (mb, lod) =>
      mailboxes(mb, bu, P.y + 0.85, 0, 6, {}, lod),
    );
    for (let y = P.y + fh; y < fr.y1 - 1; y += fh) win(P, w, eu, y + 0.4, 1.1, 1.9, { kind: 'fixed' });
    for (const [v, s] of [
      [fr, 'f'],
      [P.bl[0], 'b'],
    ]) {
      const q = P.on(v, s),
        a = s === 'f' && P.m < 0 ? 0.28 * q.L : 0.2,
        c = s === 'f' && P.m > 0 ? 0.72 * q.L : q.L - 0.2,
        u = Math.max(1, Math.round((c - a) / 4.2));
      for (let y = v.fl + (s === 'f' ? fh : dn ? -2 * fh : fh); y < v.y1 - 1; y += fh)
        if (y > -P.D + 2.2 || y > 0.5)
          for (let i = 0; i < u; i++)
            balc(P, v, s, lerp(a, c, i / u) + 0.12, lerp(a, c, (i + 1) / u) - 0.12, y + 0.02, { depth: 1.25 });
    }
    for (const v of P.bl)
      if (v !== P.hi) P.edge([v], { kind: P.c.rail, hex: P.c.rail === 'wall' ? v.hex : P.c.railHex, h: 1.05 });
    P.bl.forEach((v, i) => {
      if (v !== P.hi) {
        life(P, { pot: 3, dry: 1.4, table: 1, bush: 2 }, [v], 'r' + i, 7);
        for (const s of 'fb') {
          const q = P.on(P.hi, s);
          if (q.L > 3) win(P, q, q.L * 0.5, v.y1 + 0.05, 1.8, 2.05);
        }
      }
      dress(P, v, i, { view: dn ? 'b' : 'f' });
    });
    if (!P.hi.pitched)
      P.draw(
        (mb, lod) =>
          roofClutter(mb, P.hi.x0, P.hi.z0, P.hi.x1, P.hi.z1, P.hi.y1, P.S('rc'), { density: 0.6, hex: P.c.wall }, lod),
        2,
      );
    if (P.f > 5) for (let i = 0; i < Math.floor(P.W / 2.8); i++) car(P, -P.X + 1.5 + i * 2.6, P.Z - 2.7, P.y, i);
    yard(P, { list: { bike: 4, bush: 3, tree: 1.5, pot: 1, vend: 0.5, gas: 0.6 } });
  },
};
reg('hs_flats', '坡地叠落公寓', HILL(0.7, { floors: [2, 5], w: [8, 38], d: [10.5, 40] }), flats);

// ---------------------------------------------------------------- two halves shifted by half a storey
const split = {
  mass(P) {
    skin(P, ['wood', 'modern', 'west', 'showa'], [2, 2.4, 0.8, 1.2]);
    const r = P.S('m'),
      { X, Z, F } = P,
      d = 2 * Z,
      fh = P.b.floorH,
      n = Math.max(1, P.b.floors),
      T = 0,
      H = -F,
      x0 = -X + r.f(0.75, 1.1),
      x1 = X - r.f(0.75, 1.1),
      zb = -Z + r.f(0.9, 1.9),
      half = r.f(1.2, 1.5),
      m = lerp(x0, x1, r.f(0.42, 0.58)),
      dn = P.down;
    const la = alongLen(H),
      al = H > 0.3 && la + 1.6 < 2 * X,
      f = H > 0.3 ? (al ? r.f(1.8, 2.8) : 3.2) : d > 14 ? r.f(3, 5.5) : r.f(1.4, 2.4),
      zf = Z - f,
      sh = r.f(0.8, 2);
    P.cell(-X, X, -Z, Z, dn ? -1 : 0, dn ? 'open' : P.green);
    P.cell(-X, X, zf - sh - 0.4, Z, 0, P.pave);
    if (H > 0.3) stairs(P, al ? X - la - 1.2 : X - 1.7, 0, { mode: al ? 'along' : 'in' });
    if (H > 1.2) P.cell(-X, m - 0.5, zf - sh * 0.2, Z, -H * 0.45, 'grass', { wm: M.TATAMI_STONE });
    const b0 = dn ? -P.D : 0;
    P.a = P.vol(x0, m, zb, zf - sh, b0, half + n * fh, look(P, { fl: half }));
    P.bb = P.vol(
      m,
      x1,
      zb + (d > 13 ? r.f(0.4, 1.6) : 0.3),
      zf,
      b0,
      n * fh,
      look(P, { fl: 0, hex: P.c.wall2, wm: P.c.wm2 }),
    );
    const L = P.sd('l'),
      R = P.sd('r'),
      t = r.i(0, 2),
      kw = { over: 0.4 };
    if (t === 0) {
      P.roof(P.a, 'shed', { rise: 1.3, high: R, ...kw });
      P.roof(P.bb, 'shed', { rise: 1.1, high: r.pick([R, 'f']), ...kw });
    } else if (t === 1) {
      P.roof(P.a, 'gable', { axis: 'z', ...kw });
      P.roof(P.bb, 'flat', { h: 0.5 });
    } else {
      P.roof(P.a, 'flat', { h: 0.35 });
      P.roof(P.bb, 'shed', { rise: 1, high: 'b', ...kw });
    }
    P.house = { low: P.bb, main: P.a, parts: [P.a, P.bb], terraces: [] };
  },
  dress(P) {
    const q = P.on(P.a, 'f'),
      v = P.down ? 'b' : 'f';
    win(P, q, q.L / 2, P.a.y1 - 2.7, Math.min(q.L - 0.8, 3.4), 2.3, { kind: 'fixed' });
    dressHouse(P, P.house, 0, { view: v, door: ['f', 0.5], dy: 0.03, balcFrom: P.down ? -P.D + 2 : 0 });
    if (P.F > -0.3) car(P, -P.X * 0.45, P.Z - 2.7, 0);
    yard(P);
  },
};
reg('hs_split', '错层坡屋宅', HILL(1, { floors: [1, 3], w: [7.5, 34] }), split);

// ---------------------------------------------------------------- small houses in a row, each a few steps higher
const stepRow = {
  fence: { fence: 'pipe', min: 0.4 },
  mass(P) {
    const r = P.S('m'),
      { X, Z, F } = P,
      k = clamp(Math.round((2 * X - 0.8) / r.f(4.3, 5.4)), 2, 4),
      fh = P.b.floorH,
      dy = Math.min(r.f(0.5, 0.85), 2.4 / k),
      T0 = F < -0.3 ? Math.max(F + 0.35, -0.9) : 0,
      w = (2 * X - 0.8) / k;
    P.un = [];
    const c0 = r.next();
    let last = null;
    for (let i = 0; i < k; i++) {
      const S = P.S;
      P.S = (t) => S.call(P, t + '_' + i);
      const c = skin(P, ['showa', 'west', 'wood', 'showa'], [3, 1, 1, 1]);
      P.S = S;
      if (i && c.wall === last) c.wall = c.wall2;
      last = c.wall;
      const y = T0 + i * dy,
        a = -X + 0.4 + i * w,
        f = r.f(1.75, 2.6),
        n = clamp(P.b.floors - (r.chance(0.25) ? 1 : 0), 1, 3),
        z0 = -Z + r.f(1, 2.4);
      P.cell(
        i ? a - 0.16 : -X,
        i === k - 1 ? X : a + w - 0.16,
        -Z,
        Z,
        y,
        r.pick(['concrete', 'gravel', 'stone', 'soil']),
        { wall: P.wall, far: false },
      );
      if (y - F > 0.3) stairs(P, a + (P.m > 0 ? 0.25 : w - 1.5), y, { w: 0.95 });
      const st = Math.ceil(Math.max(0, y - F) / 0.178) * 0.27;
      const v = P.vol(a + 0.17, a + w - 0.17, z0, Z - Math.max(f, y - F > 0.3 ? st + 0.95 : 0), y, y + n * fh, {
        ...look(P),
        c,
      });
      if (!v) continue;
      P.un.push(v);
      const kind = r.pick(['gable', 'gable', 'shed', 'gable']);
      P.roof(v, kind, {
        over: 0.11,
        axis: c0 < 0.6 ? 'z' : 'x',
        k: r.f(0.42, 0.6),
        hex: c.roof,
        mat: c.rmat,
        rise: kind === 'shed' ? 0.9 : undefined,
        high: 'b',
        raft: false,
      });
      v.y = y;
    }
    if (P.un.length) P.c = P.un[0].c;
  },
  dress(P) {
    if (!P.un.length) return;
    const r = P.S('d'),
      fh = P.b.floorH;
    P.un.forEach((v, i) => {
      P.c = v.c;
      const w = P.on(v, 'f');
      entry(P, v, 'f', w.L * (P.m > 0 ? 0.25 : 0.75), v.y + 0.03, { w: 0.95, canopy: 0.7 });
      const room = w.room > 1.3;
      if (v.y1 - v.y > 4 && r.chance(0.55) && room)
        balc(P, v, 'f', 0.2, w.L - 0.2, v.y + fh + 0.02, { depth: 0.85, rail: r.pick(['bars', 'panel', 'wood']) });
      if (v.y1 - v.y > 4 && P.free(w.box(0.1, w.L - 0.1, v.y + fh - 0.35, v.y + fh + 0.1, 0, 0.6)))
        w.put(
          w.box(0.06, w.L - 0.06, v.y + fh - 0.32, v.y + fh + 0.05, 0, 0.62),
          (mb, lod) => skirt(mb, 0.06, w.L - 0.06, v.y + fh + 0.02, 0.6, v.c.roof, v.c.rmat, lod),
          2,
        );
      windows(P, v, 'f', 'view', 'u' + i, { bay: 2 });
      windows(P, v, 'b', 'back', 'u' + i, { bay: 2.2 });
      if (!i) windows(P, v, P.sd('l'), 'side', 'u' + i);
      if (i === P.un.length - 1) windows(P, v, P.sd('r'), 'side', 'u' + i);
      service(P, v, 'fb', 0.8);
    });
    P.c = P.un[0].c;
    yard(P, { n: 18, list: { pot: 6, bike: 1.4, bush: 2, gas: 1.2, dry: 1, shed: 0.6 } });
  },
};
reg(
  'hs_steprow',
  '石阶联排小屋',
  HILL(0.8, { floors: [1, 3], w: [8.2, 34], int: [0, 0.8], corner: 'never', floorH: 2.8 }),
  stepRow,
);

// ---------------------------------------------------------------- slim tower house
const slim = {
  mass(P) {
    skin(P, ['modern', 'concrete', 'wood', 'west'], [3, 2, 1, 0.6]);
    P.c.kind = P.c.n === 'wood' ? 'shed' : 'flat';
    const r = P.S('m'),
      { X, Z, F } = P,
      d = 2 * Z,
      fh = P.b.floorH,
      n = Math.max(2, P.b.floors),
      H = -F;
    P.cell(-X, X, -Z, Z, 0, P.green);
    const g = H > 2.3,
      la = alongLen(H),
      al = la + (g ? 5 : 1.6) < 2 * X;
    P.cell(-X, X, Z - 2.6, Z, 0, P.pave);
    if (g) garage(P, -X + 0.5, 2.95, Math.min(2.2, H - 0.3));
    if (H > 0.3) stairs(P, al ? X - la - 1.15 : X - 1.62, 0, { mode: al ? 'along' : 'in' });
    const w = clamp(2 * X - 1.7 - (H > 0.3 && !al ? 1.1 : 0), 4.2, r.f(5.6, 7.4)),
      D = clamp(d - (H > 0.3 ? 3 : 3.4), 5, r.f(6.4, 9)),
      x0 = -X + 0.8,
      z1 = Z - (H > 0.3 ? r.f(1.8, 2.2) : Math.min(d - D - 0.8, r.f(1.6, 5.4))),
      T = n * fh,
      y0 = P.down ? -P.D : 0;
    P.a = P.vol(x0, x0 + w, z1 - D, z1, y0, fh, look(P, { fl: 0, hex: P.c.wall2, wm: P.c.wm2, top: 'wood' }));
    const j = Math.min(0.7, Z - z1 - 0.3),
      bk = Math.min(1.2, D * 0.18);
    P.t = P.vol(x0, x0 + w, z1 - D + bk, z1 + j, fh, T, look(P, { fl: 0 }));
    P.roof(P.t, P.c.kind === 'shed' ? 'shed' : 'flat', { h: 0.9, rise: 1.2, high: r.pick(['b', 'l']) });
    if (P.c.kind === 'flat') {
      P.t.pitched = false;
      P.pent = P.vol(
        x0 + 0.5,
        x0 + Math.min(w - 1.6, 3),
        P.t.z0 + 0.4,
        P.t.z0 + 3,
        T,
        T + 2.5,
        look(P, { hex: P.c.wall2, wm: P.c.wm2, small: true, pat: M.PLASTER }),
      );
      P.roof(P.pent, 'flat', { h: 0.12 });
    }
    P.house = { low: P.a, main: P.t, parts: [P.a, P.t], terraces: [] };
    if (2 * X - w > 4.6) {
      const q = P.vol(x0 + w, X - 0.8, z1 - D * 0.75, z1 - 1, y0, fh, look(P, { fl: 0, hex: P.c.wall, top: 'wood' }));
      if (q) {
        P.house.parts.push(q);
        P.house.terraces.push(q);
      }
    }
  },
  dress(P) {
    const r = P.S('d'),
      t = P.t,
      w = P.on(t, 'f'),
      fh = P.b.floorH;
    for (let y = fh; y < t.y1 - 1; y += fh)
      if (r.chance(0.6)) win(P, w, w.L / 2, y + 0.35, w.L - 0.9, fh - 0.95, { kind: 'fixed' });
    if (P.pent) {
      P.draw(
        (mb, lod) =>
          railing(
            mb,
            [
              [t.x0 + 0.35, t.z1 - 0.35],
              [t.x1 - 0.35, t.z1 - 0.35],
              [t.x1 - 0.35, t.z0 + 0.35],
            ],
            t.y1,
            { kind: 'bars', h: 1.25, hex: P.c.railHex },
            lod,
          ),
        0,
      );
      entry(P, P.pent, 'f', P.on(P.pent, 'f').L / 2, t.y1 + 0.03, { canopy: 0.5, w: 0.85 });
      life(P, { pot: 4, table: 2, dry: 2 }, [t], 'rt', 8);
    }
    if (!P.down && P.F > -0.3) car(P, -P.X + 1.9, P.Z - 2.7, 0);
    dressHouse(P, P.house, 0, { door: ['f', P.m > 0 ? 0.75 : 0.25], view: P.down ? 'b' : 'f' });
    yard(P);
  },
};
reg('hs_slim', '细高塔宅', HILL(0.7, { floors: [2, 4], w: [6.5, 17], int: [0.3, 1] }), slim);

// ---------------------------------------------------------------- old farmhouse on dry stone walls with a white storehouse
const kominka = {
  mass(P) {
    skin(P, ['showa']);
    const r = P.S('m'),
      { X, Z, F } = P;
    P.wmat = M.TATAMI_STONE;
    P.wall = vary(r, r.pick([0xb9bfb8, 0xc3bfb0, 0xa9b3b4]), 0.04);
    Object.assign(P.c, {
      wall: vary(r, r.pick([0xf0e8d8, 0xe6dcc6, 0xb98a5e, 0xa07a58])),
      roof: vary(r, r.pick([0x5f6f88, 0x5a6a7e, 0x7a6a78, 0x6b6257, 0xa98a62])),
      door: 'lattice',
      fence: r.pick(['bamboo', 'hedge', 'stone']),
      rail: 'wood',
      frame: 0x8a7566,
      wm: P.c.wm,
    });
    if ([0xb98a5e, 0xa07a58].some((h) => Math.abs((h >> 8) - (P.c.wall >> 8)) < 0x0a0a)) P.c.wm = M.WOOD;
    P.trees = ['tree_pine', 'tree_ginkgo', 'tree_sakura', 'tree_bamboo'];
    const T = F < -1 ? 0 : F + r.f(0.9, 1.5),
      H = T - F,
      la = alongLen(H),
      W = 2 * X,
      f = r.f(2, 3.4),
      al = la + 1.6 < W && r.chance(0.5);
    P.T = T;
    P.cell(-X, X, -Z, Z, T, 'gravel');
    P.cell(-X, X, -Z, -Z + 1.2, T, 'grass');
    stairs(P, al ? X - la - 1.2 : r.f(-0.6, 0.6), T, { mode: al ? 'along' : 'in', w: 1.4, mat: M.STONE });
    const run = al ? 0 : Math.ceil(H / 0.178) * 0.27;
    const kw = W > 12.5 ? r.f(3.4, 4.4) : 0,
      x0 = -X + 1.05,
      x1 = X - (kw ? kw + 1.6 : 1.05),
      z1 = Z - Math.max(f, run + 1),
      z0 = Math.max(-Z + 1.1, z1 - r.f(7, 9)),
      h = 2.75,
      two = P.b.floors > 1;
    P.a = P.vol(x0, x1, z0, z1, T, T + h + (two ? 0 : 0), look(P, { fl: T, top: 'none' }));
    if (two) {
      const i = 0.95;
      P.u = P.vol(x0 + i, x1 - i, z0 + i, z1 - i, T + h, T + h + 2.4, look(P, { fl: T + h }));
      P.roof(P.u, r.pick(['irimoya', 'irimoya', 'gable']), { over: 0.75, k: 0.6, axis: 'x', orn: true });
      P.a.pitched = true;
    } else P.roof(P.a, r.pick(['irimoya', 'irimoya', 'hip']), { over: 0.95, k: r.f(0.62, 0.8) });
    if (kw) {
      const k0 = r.f(-Z + 1.2, z1 - 5);
      P.k = P.vol(X - 0.75 - kw, X - 0.75, k0, k0 + r.f(3.8, 4.8), T, T + 4.6, {
        hex: 0xf4f2ec,
        pat: M.WIN_SMALL,
        fl: T,
      });
      P.roof(P.k, 'gable', { over: 0.45, k: 0.55, axis: r.pick(['x', 'z']) });
    }
  },
  dress(P) {
    const { a, T } = P,
      c = P.c,
      w = P.on(a, 'f');
    if (P.u)
      (P.draw((mb, lod) => {
        mb.use(c.roof, c.rmat);
        const p = [
            [a.x0, a.z1],
            [a.x1, a.z1],
            [a.x1, a.z0],
            [a.x0, a.z0],
          ],
          y = a.y1;
        sweep(
          mb,
          p,
          [
            [-0.95, y + 0.42],
            [0.62, y - 0.28],
          ],
          { closed: true },
        );
        if (lod > 1) return;
        mb.use(mixHex(c.roof, 0xffffff, 0.4), M.PLAIN);
        sweep(
          mb,
          p,
          [
            [0.62, y - 0.28],
            [0.62, y - 0.4],
            [0, y - 0.12],
          ],
          { closed: true },
        );
      }, 2),
        P.claims.push(
          ...'frbl'.split('').map((s) => {
            const q = P.on(a, s);
            return q.box(-0.6, q.L + 0.6, a.y1 - 0.42, a.y1 + 0.5, 0, 0.62);
          }),
          ...'frbl'.split('').map((s) => {
            const q = P.on(P.u, s);
            return q.box(0, q.L, a.y1, a.y1 + 0.5, 0, 0.9);
          }),
        ));
    const e = w.L * P.S('e').f(0.3, 0.7);
    entry(P, a, 'f', e, T + 0.03, { kind: 'lattice', w: 1.7, canopy: 0.8, roof: c.roof });
    for (const s of [0, 1]) {
      const u0 = s ? e + 1.6 : 0.3,
        u1 = s ? w.L - 0.3 : e - 1.6;
      if (u1 - u0 > 1.8)
        w.put(w.box(u0, u1, T, T + 0.5, 0.17, 0.85), (mb) => {
          mb.use(0xb98a5e, M.WOOD).box(u0, T + 0.34, 0.17, u1, T + 0.42, 0.82, 'xXyYZ');
          for (let i = 0; i <= 2; i++) mb.cbox(lerp(u0 + 0.1, u1 - 0.1, i / 2), T, 0.74, 0.1, 0.34, 0.1, 'xXzZ');
        });
      const n = Math.max(1, Math.round((u1 - u0) / 1.9));
      if (u1 - u0 > 1.2)
        for (let i = 0; i < n; i++)
          win(P, w, u0 + ((i + 0.5) * (u1 - u0)) / n, T + 0.5, Math.min(1.75, (u1 - u0) / n - 0.25), 1.75, {
            kind: 'grid',
            sill: false,
          });
    }
    dress(P, a, 0, { view: 'f' });
    if (P.u) {
      windows(P, P.u, 'f', 'back', 'u', { bay: 2.2, win: { kind: 'grid' } });
      windows(P, P.u, 'b', 'back', 'u');
    }
    if (P.k) {
      const k = P.on(P.k, 'f');
      k.put(
        k.box(0.04, k.L - 0.04, T, T + 0.9, 0, 0.04).x0 !== undefined
          ? k.box(k.L / 2 - 0.75, k.L / 2 + 0.75, T, T + 2.5, 0, 0.3)
          : [],
        (mb) => door(mb, k.L / 2, T + 0.05, 0, 1.2, 2.1, { kind: 'metal', hex: 0x55657e, canopy: 0 }),
      );
      for (const s of 'flr') {
        const q = P.on(P.k, s);
        win(P, q, q.L / 2, T + 3.1, 0.6, 0.7, { kind: 'grid', hood: 'flat', shutters: undefined });
      }
    }
    yard(P, { list: { tree: 4, bush: 3, rock: 2, ishi: 1.2, pot: 2, dry: 1, shed: 0.6 }, n: 20 });
  },
};
reg(
  'hs_kominka',
  '石垣古民家',
  {
    zones: { HILLSIDE: 0.7, FARM: 0.05, HERITAGE: 0.05 },
    w: [8.5, 34],
    d: [10.5, 28],
    floors: [1, 2],
    floorH: 2.8,
    int: [0, 0.85],
  },
  kominka,
);

// ---------------------------------------------------------------- tea house and cafe with a view terrace
const tea = {
  fence: { fence: 'bamboo' },
  mass(P) {
    skin(P, ['wood', 'showa', 'modern'], [3, 1.4, 0.6]);
    const r = P.S('m'),
      { X, Z, F } = P,
      d = 2 * Z,
      n = P.b.floors,
      fh = P.b.floorH;
    P.c.kind = r.pick(['gable', 'irimoya', 'hip', 'shed']);
    if (P.c.kind === 'irimoya') {
      P.c.rmat = M.ROOF_TILE;
      P.c.roof = vary(r, r.pick([0x5f6f88, 0x4f6a72, 0x7a6a78]));
    }
    const H = -F,
      side = r.f(0.8, 1.1),
      dk = clamp(d * 0.27, 2.6, 4.4);
    P.trees = ['tree_sakura', 'tree_pine', 'tree_bamboo'];
    if (P.down || (P.D > 1.4 && F > -1)) {
      const f = r.f(1.5, 2.6);
      P.cell(-X, X, -Z, Z, -1, 'open');
      P.cell(-X, X, Z - f, Z, 0, P.pave);
      P.y = 0.12;
      P.a = P.vol(-X + side, X - side, -Z + 0.3 + dk, Z - f - 0.01, P.y, P.y + n * fh, look(P));
      P.dk = P.slab(-X + 0.25, X - 0.25, -Z + 0.3, -Z + 0.3 + dk, P.y - 0.02);
      P.view = 'b';
    } else {
      const T = H > 1 ? 0 : F + 1.05;
      P.cell(-X, X, -Z, Z, T, P.green);
      const la = alongLen(T - F),
        al = la + 1.6 < 2 * X && T - F > 1.6;
      stairs(P, al ? X - la - 1.2 : X - 2.1, T, { mode: al ? 'along' : 'in', w: 1.5 });
      const s0 = al ? 1.6 : 0.3,
        z1 = Z - s0 - dk;
      P.y = T + 0.12;
      P.cell(-X, X, Z - s0, Z, T, P.pave);
      P.a = P.vol(-X + side, X - side, Math.max(-Z + 0.9, z1 - 8), z1, T, P.y + n * fh, look(P, { fl: P.y }));
      P.dk = P.slab(-X + 0.3, al ? X - 0.3 : X - 2.3, z1, z1 + dk, P.y - 0.02, { th: 0.11 });
      P.view = 'f';
    }
    P.roof(P.a, P.c.kind, {
      over: P.c.kind === 'shed' ? 0.6 : 0.8,
      k: r.f(0.45, 0.7),
      rise: P.c.kind === 'shed' ? 1.3 : undefined,
      orn: P.c.kind === 'gable',
    });
    P.grp = r.pick(['food', 'old']);
  },
  dress(P) {
    const { a, dk, y } = P,
      r = P.S('d'),
      v = P.view;
    if (y - dk.y1 < 1 && dk.y0 - -P.D > 0.6 && v === 'b') stilts(P, dk, dk.y0, { gap: 2.4 });
    if (v === 'b') stilts(P, a, a.y0, {});
    P.edge([dk], { kind: 'wood', h: 1, hex: r.pick([RED, 0xa07a56, 0xb98a5e]), min: v === 'b' ? 0.5 : 0.1 });
    const f = P.on(a, 'f'),
      u = f.L * r.f(0.35, 0.65),
      top = y + 2.75;
    f.put(
      [f.box(u - 1, u + 1, y, y + 2.68, 0, 0.3)],
      (mb, lod) => {
        door(mb, u, y + 0.03, 0, 1.6, 2.1, { kind: 'lattice', hex: 0x8f6a4a }, lod);
        noren(
          mb,
          u - 0.8,
          u + 0.8,
          y + 2.24,
          0.24,
          { hex: r.fork(1).pick([0x4a5a94, 0xb5503f, 0x5f8a78, 0x7a5a8a]) },
          lod,
        );
      },
      1,
    );
    f.put(
      f.box(u + 1.25, u + 1.25 + Math.min(2.6, f.L - u - 1.5), y + 2.1, y + 2.7, 0, 0.22),
      (mb, lod) =>
        fasciaSign(
          mb,
          u + 1.25 + Math.min(2.6, f.L - u - 1.5) / 2,
          y + 2.12,
          0,
          Math.min(2.4, f.L - u - 1.7),
          0.55,
          { group: P.grp },
          P.S('sg'),
          lod,
        ),
      1,
    );
    for (const s of [-1, 1])
      f.put(f.box(u + s * 1.15 - 0.2, u + s * 1.15 + 0.2, y + 1.5, y + 2.1, 0, 0.5), (mb, lod) =>
        lantern(mb, u + s * 1.15, y + 2.08, 0.28, 0.17, { arm: 0 }, lod),
      );
    const w = P.on(a, v),
      n = Math.max(1, Math.round(w.L / 2.6));
    for (let i = 0; i < n; i++)
      win(P, w, ((i + 0.5) * w.L) / n, y + 0.06, w.L / n - 0.45, 2.15, { kind: i % 2 ? 'grid' : 'fixed' });
    dress(P, a, 0, { view: v });
    life(P, { table: 6, bench: 2.5, pot: 2 }, [dk], 'dk', 14);
    const z = P.Z - 0.55;
    for (const k of [-0.75, 0.2]) {
      const x = k * P.X;
      P.put(P.spot(x, z, P.F < -1 ? 0 : a.y0 > 0 ? 0 : a.y0, 0.8, 0.7, 2.8), (mb, lod) =>
        nobori(mb, x, P.F < -1 ? 0 : a.y0 > 0 ? 0 : a.y0, z, { n: 1, group: 'food' }, P.S('nb' + k), lod),
      );
    }
    yard(P, { list: { bush: 3, tree: 1.6, ishi: 1.4, rock: 1.6, pot: 2 } });
  },
};
reg(
  'hs_teahouse',
  '观景茶屋',
  { zones: { HILLSIDE: 0.16, HERITAGE: 0.04 }, w: [7.5, 34], d: [11, 28], floors: [1, 2], floorH: 3, int: [0, 1] },
  tea,
);

// ================================================================================================ 汤守: the hot spring town
const YUMORI = (w = 1, o = {}) => ({
  zones: { HILLSIDE: w },
  style: 'onsen',
  w: [6, 60],
  d: [6.4, 60],
  floorH: 3,
  ...o,
});
function onsenSkin(P) {
  const c = skin(P, ['showa']),
    r = P.S('on'),
    w = r.pick([0xf1e7d4, 0xe8dcc4, 0xf4ecdf, 0xb98a5e, 0x9c7454, 0xc69a6a, 0xdccbb0]),
    wood = [0xb98a5e, 0x9c7454, 0xc69a6a].includes(w);
  Object.assign(c, {
    wall: vary(r, w),
    wm: wood ? M.WOOD : M.PLASTER,
    roof: vary(r, r.pick([0x5f6f88, 0x66748a, 0x7a6a78, 0x6e8a78, 0x857268, 0x8c5f4e, 0x5a6a7e, 0x74808c])),
    rmat: M.ROOF_TILE,
    post: r.pick([0x7d5a44, 0x8f6a4a, 0x6f564a, 0xa9654a]),
    rail: 'wood',
    railHex: r.pick([RED, RED, 0xc8705a, 0x8f6a4a, 0xb98a5e]),
    frame: 0x8a6a52,
    win: 'grid',
    door: 'lattice',
    doorHex: 0x9c7454,
    fence: r.pick(['bamboo', 'bamboo', 'wood', 'hedge']),
    cloth: r.pick([0x4a5a94, 0xb5503f, 0x5f7a9a, 0x7a5a8a, 0x3f7a78]),
    shutters: undefined,
    trim: undefined,
  });
  c.wall2 = vary(r, wood ? 0xf1e7d4 : r.pick([0xb98a5e, 0x9c7454, 0xe0c9a4]));
  c.wm2 = wood ? M.PLASTER : M.WOOD;
  P.trees = ['tree_pine', 'tree_pine', 'tree_sakura', 'tree_bamboo', 'tree_round_s'];
  P.wmat = M.TATAMI_STONE;
  P.pave = r.pick(['stone', 'setts', 'paving', 'gravel']);
  P.green = r.pick(['gravel', 'grass', 'gravel']);
  return c;
}
const onLook = (P, o = {}) =>
  look(P, { pat: { f: M.WOOD_LATTICE, b: M.WIN_DOUBLE, l: M.WIN_SMALL, r: M.WIN_SMALL }, bay: 1.9, ...o });
/** Way from the street to level T: open, stairs in the middle, along the street, or at the side (then `lane` metres stay free there). Returns { f: free depth in front, lane, cx }. */
function approach(P, T, o = {}) {
  const r = P.S('app'),
    H = T - P.F,
    W = 2 * P.X,
    d = 2 * P.Z,
    w = o.w ?? 1.6,
    f0 = r.f(o.min ?? 1.8, o.max ?? 2.8),
    n = Math.ceil(H / 0.178),
    run = n * 0.27,
    la = alongLen(H);
  if (H < 0.3) {
    const cx = r.f(-0.15, 0.15) * W;
    P.gate(cx - w * 0.75, cx + w * 0.75, P.Z - 0.6, P.Z + 0.3, T);
    return { f: f0, lane: 0, cx };
  }
  if (run < d * 0.24 || run < 1.7) {
    const cx = r.f(-0.15, 0.15) * W;
    stairs(P, cx - w / 2, T, { w: Math.min(w, W * 0.4), mat: o.mat });
    return { f: Math.max(f0, run + 0.7), lane: 0, cx };
  }
  if (la + 1.7 < W) {
    stairs(P, P.X - la - 1.25, T, { mode: 'along', w: 1.25, mat: o.mat });
    return { f: Math.max(f0, 2.2), lane: 0, cx: 0.2 * W, wall: [-P.X, P.X - la - 1.25] };
  }
  stairs(P, P.X - 1.6, T, { w: 1.3, mat: o.mat });
  return { f: Math.max(1.2, f0 - 0.7), lane: 1.35, cx: 0.1 * W, wall: [-P.X, P.X - 1.6] };
}
/** Gabled porch on two posts in front of a door, with curtain, lamps and name board. */
function porch(P, v, u, y, o = {}) {
  const w = P.on(v, 'f'),
    W = Math.min(o.w ?? 2.6, w.L - 0.4),
    d = Math.min(o.d ?? 1.7, w.room - 0.05),
    h = 2.5,
    c = P.c,
    g = o.from ? o.from + 0.03 : 0;
  u = clamp(u, W / 2 + 0.2, w.L - W / 2 - 0.2);
  if (d < g + 0.6) return entry(P, v, 'f', u, y, { kind: 'lattice', w: 1.5, canopy: clamp(g || d, 0.3, 0.8) });
  return w.put(
    [
      w.box(u - W / 2 - 0.1, u + W / 2 + 0.1, y, y + h + 0.05, 0, d),
      w.box(u - W / 2 - 0.35, u + W / 2 + 0.35, y + h - 0.2, y + h + 1.15, g, d + 0.1),
    ],
    (mb, lod) => {
      if (lod < 2) {
        door(mb, u, y + 0.03, 0, Math.min(1.7, W - 0.5), 2.15, { kind: 'lattice', hex: c.doorHex }, lod);
        mb.use(c.post, M.WOOD);
        for (const s of [-1, 1]) mb.cbox(u + s * (W / 2 - 0.12), y, d - 0.18, 0.17, h, 0.17, 'xXzZ');
        mb.box(u - W / 2 - 0.05, y + h - 0.22, d - 0.28, u + W / 2 + 0.05, y + h - 0.02, d - 0.09, 'xXyzZ');
      }
      gableRoof(
        mb,
        u - W / 2,
        g + 0.24,
        u + W / 2,
        d - 0.06,
        y + h,
        0.78,
        { axis: 'z', over: 0.2, hex: c.roof, mat: c.rmat, gable: 0xf1e7d4 },
        lod,
      );
      if (!lod) {
        noren(mb, u - W / 2 + 0.3, u + W / 2 - 0.3, y + 2.28, d - 0.42, { hex: c.cloth, h: 0.75 }, lod);
        mb.use(0xfff0cc, M.EMISSIVE, 100);
        for (const s of [-1, 1]) mb.cyl(u + s * (W / 2 - 0.12), y + 1.72, d + 0.0, 0.1, 0.3, 6, { capBottom: true });
      }
    },
    2,
  );
}
/** Sliding paper or glass doors with a fine wooden grid, cheap: for the long walls behind galleries. */
function shoji(P, w, u, y, W, H, paper) {
  return (
    u - W / 2 > 0.1 &&
    u + W / 2 < w.L - 0.1 &&
    y + H < w.v.y1 - 0.05 &&
    w.put(
      w.box(u - W / 2 - 0.02, u + W / 2 + 0.02, y, y + H, 0, 0.13),
      (mb) => {
        const x0 = u - W / 2,
          x1 = u + W / 2,
          z = 0.09,
          q = (a, b, c, d) => mb.box(a, b, z, c, d, z, 'Z');
        if (paper) mb.use(0xf3e6c8, M.EMISSIVE, 45).box(x0, y, 0.045, x1, y + H, 0.045, 'Z');
        else pane(mb, x0, y, x1, y + H, 0.045);
        mb.use(P.c.frame, M.WOOD);
        mb.box(x0, y, 0, x1, y + 0.1, z, 'Z');
        mb.box(x0 - 0.02, y + H - 0.1, 0, x1 + 0.02, y + H, 0.12, 'xXyYZ');
        for (const e of [0, 0.5, 1]) q(lerp(x0, x1 - 0.08, e), y + 0.1, lerp(x0 + 0.08, x1, e), y + H - 0.1);
        const n = clamp(Math.round(W / 0.45), 2, 6);
        for (let i = 1; i < n; i++)
          if (i * 2 !== n) q(lerp(x0, x1, i / n) - 0.015, y + 0.5, lerp(x0, x1, i / n) + 0.015, y + H - 0.1);
        mb.use(P.c.frame, M.WOOD);
        mb.box(x0 + 0.08, y + 0.44, 0.07, x1 - 0.08, y + 0.5, 0.07, 'Z');
        mb.box(x0 + 0.08, y + H * 0.62, 0.07, x1 - 0.08, y + H * 0.62 + 0.035, 0.07, 'Z');
      },
      0,
      0.01,
    )
  );
}
/** Paper lanterns under an eave: a row of small glowing cylinders (wall frame). */
const lamps = (mb, x0, x1, y, z, hex) => {
  const n = clamp(Math.round((x1 - x0) / 1.3), 2, 9);
  for (let i = 0; i < n; i++) {
    const x = lerp(x0, x1, (i + 0.5) / n);
    mb.use(hex, M.EMISSIVE, 110).cyl(x, y - 0.42, z, 0.13, 0.34, 7, { capBottom: true });
    mb.use(0x55657e, M.PLAIN).cbox(x, y - 0.08, z, 0.03, 0.08, 0.03, 'xXzZ');
  }
};
/** Wooden galleries on the storeys from `first` on, with lattice wall behind. */
function galleries(P, v, s, first, d, o = {}) {
  const w = P.on(v, s),
    c = P.c;
  for (let y = v.fl + first * v.fh; y < v.y1 - 1; y += v.fh) {
    if (y < v.y0 - 0.1) continue;
    const Y = y + 0.02,
      rf = P.roofs.find((q) => q.v === v),
      h =
        y + v.fh > v.y1 - 1 && rf
          ? Math.min(
              v.fh - 0.03,
              v.y1 -
                Math.min(rf.over, d) * (rf.kind === 'shed' ? 0.2 : (rf.rise * 2) / Math.min(v.x1 - v.x0, v.z1 - v.z0)) +
                0.1 -
                Y,
            )
          : v.fh - 0.03,
      soft = P.soft;
    P.soft = P.soft.filter((q) => q.v !== v);
    const ok = w.put(
      [
        w.box(0.05, w.L - 0.05, Y - 0.17, Y, 0, d),
        w.box(0.05, w.L - 0.05, Y, Y + h - 0.17, d - 0.18, d),
        w.box(0.05, 0.17, Y, Y + 0.95, 0, d),
        w.box(w.L - 0.17, w.L - 0.05, Y, Y + 0.95, 0, d),
      ],
      (mb, lod) => gallery(mb, 0.05, w.L - 0.05, Y, h, d, { hex: c.post, rail: c.railHex }, lod),
      2,
    );
    P.soft = soft;
    if (ok && o.lamps && y + v.fh > v.y1 - 1)
      w.draw((mb) => lamps(mb, 0.4, w.L - 0.4, Y + h - 0.12, d - 0.32, o.lamps));
  }
}
/** Steam somewhere on the lot: well tower, pipe or a rocky pool. */
function steamThing(P, x, z, y, kind) {
  const r = P.S('st' + kind + Math.round(x * 5));
  if (kind === 'tower') {
    const h = r.f(3.4, 5.2);
    return P.put(P.spot(x, z, y, 1.75, 1.75, h + 1), (mb, lod) => yagura(mb, x, y, z, h, lod), 1);
  }
  if (kind === 'pool') {
    const R = r.f(1.1, 1.6);
    return P.put(
      P.spot(x, z, y, 2 * R + 1, 2 * R + 1, 0.7),
      (mb, lod) => {
        mb.use(0x8fd0dc, M.WATER_STILL).cyl(x, y + 0.02, z, R, 0.24, 12, {});
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * TAU;
          rock(
            mb,
            x + Math.cos(a) * (R + 0.12),
            y,
            z + Math.sin(a) * (R + 0.12),
            0.32 + 0.1 * ((i * 7) % 3),
            lod,
            i % 2 ? ROCK : 0xa9b0b2,
          );
        }
        steam(mb, x, y + 0.5, z, 1.9, 0.42, lod);
      },
      1,
    );
  }
  return P.put(
    P.spot(x, z, y, 0.7, 0.7, 1.8),
    (mb, lod) => {
      mb.use(0xb9c4cc, M.PLAIN).cyl(x, y, z, 0.16, 1.2, 7);
      if (!lod) mb.use(0x8b99a8, M.PLAIN).cyl(x, y + 0.9, z, 0.22, 0.12, 7, { capBottom: true });
      steam(mb, x, y + 1.35, z, 1.9, 0.34, lod);
    },
    1,
  );
}
/** Foot bath: wooden trough with hot water, benches, optional roof on posts. Centre x, z; w along x. */
function footBath(P, x, z, y, w, roof, o = {}) {
  const d = 1.9,
    c = P.c,
    H = 2.45;
  return P.put(
    [
      P.spot(x, z, y, w, d, 0.65),
      ...(roof
        ? [
            {
              x0: x - w / 2 - 0.35,
              x1: x + w / 2 + 0.35,
              z0: z - d / 2 - 0.35,
              z1: z + d / 2 + 0.35,
              y0: y + H - 0.25,
              y1: y + H + 1.1,
            },
          ]
        : []),
    ],
    (mb, lod) => {
      if (lod > 1) {
        if (roof)
          gableRoof(
            mb,
            x - w / 2,
            z - d / 2,
            x + w / 2,
            z + d / 2,
            y + H,
            0.75,
            { over: 0.3, hex: c.roof, mat: c.rmat, gable: 0xc79a6c, gableMat: M.WOOD },
            lod,
          );
        return;
      }
      mb.use(0xc79a6c, M.WOOD);
      for (const s of [-1, 1])
        mb.box(
          x - w / 2,
          y,
          s > 0 ? z + d / 2 - 0.5 : z - d / 2,
          x + w / 2,
          y + 0.44,
          s > 0 ? z + d / 2 : z - d / 2 + 0.5,
          'xXYzZ',
        );
      for (const s of [-1, 1])
        mb.box(
          s > 0 ? x + w / 2 - 0.3 : x - w / 2,
          y,
          z - d / 2 + 0.5,
          s > 0 ? x + w / 2 : x - w / 2 + 0.3,
          y + 0.4,
          z + d / 2 - 0.5,
          'xXY',
        );
      mb.use(0x8fd0dc, M.WATER_STILL).box(
        x - w / 2 + 0.3,
        y + 0.3,
        z - d / 2 + 0.5,
        x + w / 2 - 0.3,
        y + 0.3,
        z + d / 2 - 0.5,
        'Y',
      );
      steam(mb, x - w * 0.2, y + 0.5, z, 1.5, 0.3, lod);
      if (roof) {
        mb.use(c.post, M.WOOD);
        for (const a of [-1, 1])
          for (const e of [-1, 1])
            mb.cbox(x + a * (w / 2 - 0.12), y + 0.44, z + e * (d / 2 - 0.12), 0.14, H - 0.44, 0.14, 'xXzZ');
        gableRoof(
          mb,
          x - w / 2,
          z - d / 2,
          x + w / 2,
          z + d / 2,
          y + H,
          0.75,
          { over: 0.3, hex: c.roof, mat: c.rmat, gable: 0xc79a6c, gableMat: M.WOOD },
          lod,
        );
        if (!lod) lamps(mb, x - w / 2 + 0.3, x + w / 2 - 0.3, y + H - 0.02, z + d / 2 - 0.12, 0xf29a5a);
      }
    },
    2,
  );
}
const onsenYard = (P, o = {}) =>
  yard(P, { list: { tree: 3.5, bush: 3, ishi: 2, rock: 2, pot: 1, bench: 0.6 }, n: 16, ...o });

// ---------------------------------------------------------------- wooden inn with galleries on every storey
const ryokan = {
  fence: { min: 0.6 },
  mass(P) {
    onsenSkin(P);
    const r = P.S('m'),
      { X, Z } = P,
      W = 2 * X,
      d = 2 * Z,
      n = P.b.floors,
      fh = P.b.floorH,
      T = 0,
      y = 0.25;
    P.y = y;
    P.cell(-X, X, -Z, Z, T, P.green);
    const a = approach(P, T, { min: 1.7, max: Math.min(4, d * 0.22), w: 2 });
    P.a = a;
    const g = d > 9 ? r.f(1, 1.25) : 0.75;
    P.g = g;
    if (P.down) P.cell(-X, X, -Z, Z - a.f - g - 0.4, -1, 'open');
    P.cell(-X, X, Z - a.f, Z, T, P.pave);
    const mg = W < 8 ? 0.55 : r.f(0.75, 1.1),
      x0 = -X + mg,
      x1 = X - mg - a.lane,
      z1 = Z - a.f - g,
      z0 = Math.max(-Z + Math.min(1, d * 0.09), z1 - 13),
      L = x1 - x0,
      wing = L > 11 && r.chance(0.7) ? L * r.f(0.28, 0.42) : 0,
      low = n > 1 && r.chance(0.75) ? n - 1 : n,
      tur = !wing && n < 4 && L > 7.5 && r.chance(0.5);
    P.cx = a.cx;
    const base = P.down ? -P.D : T;
    P.m1 = P.vol(x0, x1 - wing, z0, z1, base, y + n * fh, onLook(P, { fl: y }));
    P.roof(P.m1, r.pick(['irimoya', 'irimoya', 'hip', 'gable']), {
      over: Math.min(1, g + 0.05),
      k: r.f(0.5, 0.72),
      axis: 'x',
      orn: true,
    });
    if (wing) {
      P.w1 = P.vol(
        x1 - wing,
        x1,
        z0 + r.f(0.3, 1.4),
        z1 - r.f(0.6, 1.8),
        base,
        y + low * fh,
        onLook(P, { fl: y, hex: P.c.wall2, wm: P.c.wm2 }),
      );
      P.roof(P.w1, r.pick(['hip', 'gable']), { over: 0.6, k: 0.55 });
    }
    if (tur) {
      const s = 2.9,
        i = r.f(0.8, Math.max(0.9, L - s - 0.8));
      P.tu = P.vol(
        x0 + i,
        x0 + i + s,
        z1 - s - 0.6,
        z1 - 0.6,
        y + n * fh + 0.1,
        y + n * fh + 3.5,
        onLook(P, { fl: y + n * fh + 0.9, hex: P.c.wall, pat: M.WOOD_LATTICE, near: true }),
      );
      P.roof(P.tu, 'hip', { over: 0.6, k: 0.7 });
    }
  },
  dress(P) {
    const { m1, y } = P,
      r = P.S('d'),
      w = P.on(m1, 'f'),
      c = P.c;
    const u = clamp(P.m * P.cx - m1.x0, 1.6, w.L - 1.6);
    porch(P, m1, u, 0.03, { from: P.g, d: P.g + Math.min(1.6, P.a.f - 0.9), w: 2.8 });
    galleries(P, m1, 'f', 1, P.g, { lamps: r.pick([0xf29a5a, 0xf6c06a, 0xe5583f]) });
    if (P.down) galleries(P, m1, 'b', -2, 0.7);
    for (const [a, e] of [
      [0.06, u - 1.75],
      [u + 1.75, w.L - 0.06],
    ])
      if (e - a > 1)
        w.put(
          [w.box(a, e, y + 2.35, y + 2.78, 0, P.g - 0.05)],
          (mb, lod) => skirt(mb, a, e, y + 2.74, P.g - 0.05, c.roof, c.rmat, lod),
          2,
        );
    for (let k = 0; k * m1.fh + y < m1.y1 - 1; k++) {
      const nb = Math.max(1, Math.round(w.L / 1.9));
      for (let i = 0; i < nb; i++)
        shoji(
          P,
          w,
          ((i + 0.5) * w.L) / nb,
          y + k * m1.fh + (k ? 0.05 : 0.3),
          w.L / nb - 0.22,
          k ? 2.1 : 1.85,
          P.S('pa' + i + '_' + k).chance(0.45),
        );
    }
    for (const v of [m1, P.w1].filter(Boolean)) {
      windows(P, v, 'b', 'back', 'b' + v.x0.toFixed(1), { bay: 2.3 });
      for (const s of 'lr') windows(P, v, s, P.st === s ? 'back' : 'side', 's' + v.x0.toFixed(1), {});
      service(P, v, 'b', 1);
    }
    if (P.w1) {
      windows(P, P.w1, 'f', 'view', 'wf', { bay: 2 });
    }
    const sx = r.f(-0.7, 0.7) * P.X;
    steamThing(P, sx, -P.Z + 1.2, 0, 'pipe') || steamThing(P, -sx, -P.Z + 0.8, 0, 'pipe');
    if (P.a.f > 3.2) steamThing(P, (P.m > 0 ? -1 : 1) * (P.X - 1.4), P.Z - 1.5, 0, 'tower');
    onsenYard(P);
  },
};
reg('onsen_ryokan', '木造回廊旅馆', YUMORI(1.4, { floors: [2, 4], w: [6, 60], d: [7.5, 60] }), ryokan);

// ---------------------------------------------------------------- public bath house
const bath = {
  fence: { min: 0.6 },
  mass(P) {
    onsenSkin(P);
    const r = P.S('m'),
      { X, Z } = P,
      W = 2 * X,
      d = 2 * Z,
      n = P.b.floors,
      fh = 3.2,
      y = 0.3;
    P.y = y;
    P.cell(-X, X, -Z, Z, 0, P.green);
    const a = approach(P, 0, { min: Math.min(2.4, d * 0.2), max: Math.min(4.6, d * 0.33), w: 2.2 });
    P.a = a;
    if (P.down) P.cell(-X, X, -Z, Z - a.f - 0.6, -1, 'open');
    P.cell(-X, X, Z - a.f, Z, 0, 'stone');
    const mg = 0.95,
      x0 = -X + mg,
      x1 = X - mg - a.lane,
      z1 = Z - a.f,
      z0 = Math.max(-Z + 0.9, z1 - 14),
      base = P.down ? -P.D : 0,
      L = x1 - x0,
      two = n > 1 && L > 8 && r.chance(0.55);
    P.c.wall = vary(r, r.pick([0xf4ecdf, 0xefe2ca, 0xe6d3b6]));
    P.c.wm = M.PLASTER;
    if (two) {
      const k = lerp(x0, x1, r.f(0.45, 0.6));
      P.m1 = P.vol(x0, k, z0, z1, base, y + 2 * fh, onLook(P, { fl: y, fh }));
      P.m2 = P.vol(
        k,
        x1,
        z0 + 0.6,
        z1 - r.f(0.5, 1.5),
        base,
        y + fh,
        onLook(P, { fl: y, fh, hex: P.c.wall2, wm: P.c.wm2 }),
      );
      P.roof(P.m2, 'gable', { over: 0.7, k: 0.6, axis: 'z', orn: true });
    } else P.m1 = P.vol(x0, x1, z0, z1, base, y + (n > 1 ? 4.6 : 3.4), onLook(P, { fl: y, fh }));
    P.roof(P.m1, r.pick(['irimoya', 'hip', 'irimoya', 'gable']), {
      over: 0.85,
      k: r.f(0.5, 0.7),
      axis: r.pick(['x', 'z']),
      orn: true,
    });
    P.cup = P.m2 || P.m1;
  },
  dress(P) {
    const { m1, y } = P,
      r = P.S('d'),
      c = P.c,
      w = P.on(m1, 'f'),
      u = w.L * r.f(0.35, 0.65);
    porch(P, m1, u, 0.03, { w: Math.min(3.6, w.L * 0.6), d: Math.min(2, P.a.f - 1.05) });
    const v = P.cup,
      cx = (v.x0 + v.x1) / 2,
      cz = (v.z0 + v.z1) / 2,
      yy = v.y1 + (v.rise || 1) * 0.62,
      X = v.x1 - v.x0 > v.z1 - v.z0,
      cw = 1.7,
      cd = 1.3,
      top = v.y1 + (v.rise || 1) + 1.15;
    P.draw(
      (mb, lod) =>
        at(mb, cx, 0, cz, X ? 0 : Math.PI / 2, () => {
          mb.use(0xa07a58, M.WOOD).cbox(0, yy, 0, cw, top - yy, cd, 'xXzZ');
          if (!lod)
            for (const s of [0, Math.PI])
              at(mb, 0, 0, 0, s, () => {
                for (let i = 0; i < 3; i++)
                  mb.use(0x6f5a4c, M.PLAIN).box(
                    -cw / 2 + 0.12,
                    top - 0.62 + i * 0.18,
                    cd / 2,
                    cw / 2 - 0.12,
                    top - 0.52 + i * 0.18,
                    cd / 2 + 0.05,
                    'yYZ',
                  );
              });
          gableRoof(
            mb,
            -cw / 2,
            -cd / 2,
            cw / 2,
            cd / 2,
            top,
            0.5,
            { over: 0.3, hex: c.roof, mat: c.rmat, gable: 0xa07a58, gableMat: M.WOOD },
            lod,
          );
          steam(mb, 0.1, top + 0.6, 0, 2.8, 0.55, lod);
        }),
      1,
    );
    w.put(
      w.box(u - 1.5, u + 1.5, y + 3.75, y + 4.55, 0, 0.2),
      (mb, lod) => fasciaSign(mb, u, y + 3.8, 0, 2.8, 0.7, { group: 'old', hex: 0xc79a6c }, P.S('sg'), lod),
      1,
    );
    for (const s of 'frbl')
      for (const q of [m1, P.m2].filter(Boolean)) {
        const k = P.on(q, s),
          m = Math.max(1, Math.round(k.L / 2));
        for (let i = 0; i < m; i++)
          win(P, k, ((i + 0.5) * k.L) / m, y + 1.75, Math.min(1.3, k.L / m - 0.3), 0.75, {
            kind: 'grid',
            glass: 0xe9eef0,
          });
        if (q.y1 > y + 5)
          for (let i = 0; i < m; i++)
            win(P, k, ((i + 0.5) * k.L) / m, y + 3.2 + 0.7, Math.min(1.4, k.L / m - 0.3), 1.4, {
              kind: 'grid',
              sill: false,
            });
        if (s !== 'f') service(P, q, s, 0.8);
      }
    const z = P.Z - 1.15,
      side = P.m > 0 ? -1 : 1;
    if (P.a.f > 3.1 && !P.a.lane) footBath(P, side * (P.X - 2.2), z, 0, 2.8, r.chance(0.6));
    steamThing(P, side * (P.X - 1), -P.Z + 0.9, 0, 'pipe');
    if (P.a.f > 3) steamThing(P, -side * (P.X - 1.2), P.Z - 1.2, 0, 'tower');
    onsenYard(P);
  },
};
reg('onsen_bathhouse', '共同浴场外汤', YUMORI(0.6, { floors: [1, 2], w: [7, 60], d: [8.5, 60], floorH: 3.2 }), bath);

// ---------------------------------------------------------------- shop with steaming buns, rooms above
const onShop = {
  fence: { min: 0.6 },
  mass(P) {
    onsenSkin(P);
    const r = P.S('m'),
      { X, Z } = P,
      W = 2 * X,
      d = 2 * Z,
      n = P.b.floors,
      fh = P.b.floorH,
      f0 = 3.3;
    P.cell(-X, X, -Z, Z, 0, 'concrete');
    const a = approach(P, 0, { min: 1.3, max: 2.2, w: 2.2 });
    P.a = a;
    if (P.down) P.cell(-X, X, -Z, Z - a.f - 0.6, -1, 'open');
    P.cell(-X, X, Z - a.f, Z, 0, P.pave);
    const k = W > 13 ? clamp(Math.round((W - 1) / 7.5), 2, 5) : 1,
      w = (W - 0.9 - a.lane) / k,
      base = P.down ? -P.D : 0;
    P.un = [];
    P.f0 = f0;
    for (let i = 0; i < k; i++) {
      const x0 = -X + 0.45 + i * w + (i ? 0.17 : 0),
        x1 = -X + 0.45 + (i + 1) * w - (i < k - 1 ? 0.17 : 0),
        S = P.S;
      if (i) {
        P.S = (t) => S.call(P, t + 'u' + i);
        onsenSkin(P);
        P.S = S;
      }
      const m = clamp(n - (i && r.chance(0.5) ? 1 : 0), 1, 3),
        z1 = Z - a.f - (i ? r.f(0, 0.5) : 0),
        z0 = Math.max(-Z + r.f(0.7, 1.6), z1 - 12),
        v = P.vol(x0, x1, z0, z1, base, f0 + (m - 1) * fh, onLook(P, { fl: f0 - fh, c: P.c }));
      P.roof(v, r.pick(['gable', 'gable', 'hip', 'irimoya']), {
        over: k > 1 || W < 8 ? 0.1 : 0.5,
        k: r.f(0.45, 0.65),
        axis: r.pick(['x', 'z', 'x']),
        orn: k < 2,
        hex: P.c.roof,
      });
      P.un.push(v);
    }
    P.c = P.un[0].c;
  },
  dress(P) {
    const r = P.S('d'),
      f0 = P.f0,
      fh = P.b.floorH;
    P.un.forEach((v, i) => {
      P.c = v.c;
      const c = v.c,
        w = P.on(v, 'f'),
        L = w.L,
        side = L > 6 ? 1.7 : 0,
        kind = r.pick(['old', 'restaurant', 'open', 'cafe', 'old']),
        g = r.pick(['food', 'old', 'shop']);
      P.claims.push(w.box(0, L, 0, f0 - 0.05, 0, kind === 'cafe' ? 1.25 : 0.3));
      w.draw(
        (mb, lod) =>
          shopFront(
            mb,
            0.05,
            L - 0.05 - side,
            0.02,
            0.05,
            f0 - 0.5,
            {
              kind,
              group: g,
              awning: false,
              goods: kind === 'open' || undefined,
              front: Math.min(1, w.room),
              hex: v.hex,
            },
            P.S('sh' + i),
            lod,
          ),
        1,
      );
      if (side) w.draw((mb, lod) => door(mb, L - side / 2, 0.03, 0, 1.2, 2.1, { kind: 'lattice', lamp: true }, lod), 1);
      w.put(
        w.box(0.03, L - 0.03, f0 - 0.42, f0 + 0.1, 0, 0.95),
        (mb, lod) => {
          skirt(mb, 0.03, L - 0.03, f0 + 0.05, 0.92, c.roof, c.rmat, lod);
          if (!lod) lamps(mb, 0.3, L - 0.3, f0 - 0.38, 0.72, 0xe5583f);
        },
        2,
      );
      galleries(P, v, 'f', 2, 0.8);
      windows(P, v, 'f', 'view', 'f' + i, { bay: 1.9 });
      windows(P, v, 'b', 'back', 'b' + i);
      for (const s of 'lr') windows(P, v, s, 'side', 's' + i);
      service(P, v, 'b');
      const bx = L > 4 ? L - 0.25 : L - 0.2;
      w.put(
        w.box(bx - 0.18, bx + 0.18, f0 + 0.5, Math.min(v.y1 - 0.5, f0 + 3), 0, 0.72),
        (mb, lod) =>
          bladeSigns(
            mb,
            bx,
            f0 + 0.55,
            Math.min(v.y1 - 0.6, f0 + 2.9),
            0,
            { group: 'old', w: 0.6, one: true },
            P.S('bl' + i),
            lod,
          ),
        1,
      );
      const [sx, sz] = w.at(Math.min(1, L * 0.25), 1.05),
        y = 0;
      if (w.room > 1.5 && kind !== 'cafe')
        P.put(
          P.spot(sx, sz, y, 1, 0.8, 1.6),
          (mb, lod) => {
            mb.use(0x9c7454, M.WOOD).cbox(sx, y, sz, 0.95, 0.75, 0.7, 'xXYzZ');
            if (!lod)
              for (const e of [-0.22, 0.22])
                for (let k = 0; k < 3; k++)
                  mb.use(k % 2 ? 0xd3ae82 : 0xc99c6c, M.PLAIN).cyl(sx + e, y + 0.75 + k * 0.16, sz, 0.2, 0.15, 8);
            steam(mb, sx, y + 1.35, sz, 1.5, 0.28, lod);
          },
          1,
        );
    });
    P.c = P.un[0].c;
    steamThing(P, 0, -P.Z + 0.45, 0, 'pipe');
    onsenYard(P, { list: { pot: 3, bench: 1.5, ishi: 1, bush: 1, bike: 0.6, vend: 0.6 }, n: 12 });
  },
};
reg('onsen_shop', '蒸汽馒头铺与土产店', YUMORI(1, { floors: [1, 3], w: [6, 34], d: [6.4, 34], int: [0, 1] }), onShop);

// ---------------------------------------------------------------- detached room with pond, bridge and open-air bath
const hanare = {
  fence: { min: 0.6 },
  mass(P) {
    onsenSkin(P);
    const r = P.S('m'),
      { X, Z } = P,
      W = 2 * X,
      d = 2 * Z,
      n = Math.min(2, P.b.floors),
      fh = 2.8,
      y = 0.45;
    P.y = y;
    P.cell(-X, X, -Z, Z, 0, r.pick(['grass', 'gravel', 'grass']));
    const a = approach(P, 0, { min: Math.min(2.6, d * 0.24), max: Math.min(4.8, d * 0.34), w: 1.5 });
    P.a = a;
    const w = clamp(W * r.f(0.5, 0.64), 4, 12),
      x0 = -X + 0.95,
      z1 = Z - a.f,
      z0 = Math.max(-Z + 0.95, z1 - r.f(6.5, 9));
    P.m1 = P.vol(x0, x0 + w, z0, z1, P.down ? -P.D : 0, y + n * fh, onLook(P, { fl: y, fh }));
    P.roof(P.m1, r.pick(['irimoya', 'hip', 'gable']), { over: 0.85, k: r.f(0.55, 0.8), orn: true });
    const px0 = x0 + w + 0.9,
      px1 = X - 0.8,
      pz1 = Math.min(z1 + 0.6, Z - a.f + 0.6),
      pz0 = z0 + (z1 - z0) * 0.45;
    P.pond =
      px1 - px0 > 2 && pz1 - pz0 > 1.8
        ? P.cell(px0, px1, pz0, pz1, -0.22, 'water', { wall: ROCK, wm: M.STONE, bare: true })
        : null;
    const pc = a.lane ? 0 : a.cx;
    P.cell(pc - 0.6, pc + 0.6, z1, Z - (P.F < -0.3 ? a.f - 0.5 : 0), 0, 'stone');
  },
  dress(P) {
    const { m1, y } = P,
      c = P.c,
      r = P.S('d'),
      w = P.on(m1, 'f'),
      side = P.sd('r'),
      q = P.on(m1, side);
    const pn = P.pond;
    if (pn && pn.z1 - pn.z0 > 1.8) {
      const z = lerp(pn.z0, pn.z1, 0.45),
        a = pn.x0 - 0.35,
        e = pn.x1 + 0.35;
      P.put(
        [{ x0: a, x1: e, z0: z - 0.6, z1: z + 0.6, y0: 0.0, y1: 1.6 }],
        (mb, lod) =>
          redBridge(mb, a, e, 0.02, z, 1.1, Math.min(0.7, (e - a) * 0.16), lod, c.railHex === RED ? RED : 0xc8503a),
        1,
      );
      const er = P.S('pr');
      for (let i = 0; i < 10; i++) {
        const s = i % 4,
          x = s < 2 ? er.f(pn.x0, pn.x1) : s === 2 ? pn.x0 - 0.12 : pn.x1 + 0.12,
          zz = s === 0 ? pn.z0 - 0.12 : s === 1 ? pn.z1 + 0.12 : er.f(pn.z0, pn.z1),
          R = er.f(0.25, 0.42);
        P.put(P.spot(x, zz, 0, R * 1.5, R * 1.5, 0.5), (mb, lod) =>
          rock(mb, x, -0.02, zz, R, lod, i % 3 ? ROCK : 0xa9b0b2),
        );
      }
    }
    porch(P, m1, w.L * 0.5, 0.03, { from: 0.8, w: 2.2, d: Math.min(2.3, P.a.f - 0.9) });
    galleries(P, m1, 'f', 1, 0.8);
    q.put(
      [q.box(0.1, q.L - 0.1, 0.02, y - 0.01, 0, 0.85)],
      (mb, lod) => {
        mb.use(0xc79a6c, M.WOOD).box(0.1, y - 0.12, 0, q.L - 0.1, y - 0.03, 0.82, 'xXyYZ');
        if (!lod)
          for (let i = 0; i <= 3; i++) mb.cbox(lerp(0.25, q.L - 0.25, i / 3), 0, 0.7, 0.1, y - 0.12, 0.1, 'xXzZ');
      },
      1,
    );
    for (const [v, s] of [
      [m1, 'f'],
      [m1, side],
    ]) {
      const k = P.on(v, s),
        m = Math.max(1, Math.round(k.L / 1.9));
      for (let i = 0; i < m; i++)
        for (let e = 0; y + e * m1.fh < m1.y1 - 1; e++)
          shoji(P, k, ((i + 0.5) * k.L) / m, y + e * m1.fh + 0.04, k.L / m - 0.22, 2, (i + e) % 2);
    }
    dress(P, m1, 0, { view: P.down ? 'b' : 'f' });
    const bx = P.m * (P.X - 2.1),
      bz = -P.Z + 2.1;
    if (steamThing(P, bx, bz, 0, 'pool'))
      (P.draw(
        (mb, lod) =>
          fence(
            mb,
            P.m > 0
              ? [
                  [bx - 1.9, bz + 1.75],
                  [P.X - 0.35, bz + 1.75],
                ]
              : [
                  [-P.X + 0.35, bz + 1.75],
                  [bx + 1.9, bz + 1.75],
                ],
            0,
            { kind: 'bamboo', h: 1.7 },
            lod,
          ),
        0,
      ),
        P.claims.push({ x0: bx - 1.95, x1: bx + 1.95, z0: bz + 1.68, z1: bz + 1.82, y0: 0, y1: 1.8 }));
    onsenYard(P, { n: 24 });
  },
};
reg(
  'onsen_villa',
  '庭园离れ与露天风吕',
  YUMORI(0.8, { floors: [1, 2], w: [8.5, 34], d: [8.5, 34], floorH: 2.8 }),
  hanare,
);

// ---------------------------------------------------------------- inn climbing the slope: houses at different heights, a red bridge between them
const stack = {
  fence: { min: 0.6 },
  mass(P) {
    onsenSkin(P);
    const r = P.S('m'),
      { X, Z } = P,
      d = 2 * Z,
      fh = P.b.floorH,
      n = Math.max(2, P.b.floors),
      y = 0.2,
      dn = P.down;
    P.y = y;
    P.cell(-X, X, -Z, Z, 0, 'gravel');
    const a = approach(P, 0, { min: 1.4, max: 2.2, w: 1.6 });
    P.a = a;
    P.cell(-X, X, Z - a.f, Z, 0, P.pave);
    const x0 = -X + 0.8,
      x1 = X - 0.8 - a.lane,
      L = x1 - x0,
      z1 = Z - a.f - 0.9,
      zb = -Z + 0.9,
      D = z1 - zb,
      gap = clamp(D * 0.2, 1.7, 3.4),
      df = clamp(D * 0.36, 2.8, 7),
      nf = Math.max(1, n - r.i(1, 2)),
      sh = L > 9 ? L * r.f(0.15, 0.3) : 0;
    const lv = dn ? clamp(Math.floor((P.D - 0.6) / fh), 0, 1) : 0;
    P.fv = P.vol(x0 + sh, x1, z1 - df, z1, dn ? -P.D : 0, y + nf * fh, onLook(P, { fl: y }));
    P.roof(P.fv, r.pick(['irimoya', 'gable']), { over: 0.7, k: 0.62, axis: 'x', orn: true });
    const h = y + n * fh;
    P.bv = P.vol(
      x0,
      x1 - sh,
      zb,
      z1 - df - gap,
      dn ? -P.D : 0,
      h,
      onLook(P, {
        fl: y,
        hex: P.c.wall2,
        wm: P.c.wm2,
        pat: { f: M.WOOD_LATTICE, b: M.WOOD_LATTICE, l: M.WIN_SMALL, r: M.WIN_SMALL },
      }),
    );
    P.roof(P.bv, r.pick(['irimoya', 'hip', 'irimoya']), { over: 0.8, k: 0.6, axis: 'x', orn: true });
    P.gap = gap;
    P.nf = nf;
    if (dn) P.cell(-X, X, -Z, z1 - 0.5, -1, 'open');
  },
  dress(P) {
    const { fv, bv, y } = P,
      c = P.c,
      fh = P.b.floorH,
      r = P.S('d'),
      w = P.on(fv, 'f'),
      b = P.on(bv, 'f');
    porch(P, fv, clamp(P.m * P.a.cx - fv.x0, 1.4, w.L - 1.4), 0.03, { from: 0.85, w: 2.4, d: 2.1 });
    galleries(P, fv, 'f', 1, 0.85, { lamps: 0xf29a5a });
    const x = clamp((Math.max(fv.x0, bv.x0) + Math.min(fv.x1, bv.x1)) / 2, fv.x0 + 1, fv.x1 - 1),
      by = y + fh * Math.max(1, Math.min(P.nf - 1, 1)) + 0.03,
      z0 = bv.z1,
      z1 = fv.z0;
    if (P.nf > 1)
      P.put(
        [{ x0: x - 0.75, x1: x + 0.75, z0: z0 + 0.01, z1: z1 - 0.01, y0: by - 0.3, y1: by + 2.3 }],
        (mb, lod) => {
          at(mb, x, 0, (z0 + z1) / 2, Math.PI / 2, () =>
            redBridge(mb, -(z1 - z0) / 2 + 0.01, (z1 - z0) / 2 - 0.01, by, 0, 1.46, 0.35, lod),
          );
          if (!lod) {
            onSide(mb, bv, 'f', () => door(mb, x - bv.x0, by, 0, 1, 2, { kind: 'lattice' }, 0));
            onSide(mb, fv, 'b', () => door(mb, fv.x1 - x, by, 0, 1, 2, { kind: 'lattice' }, 0));
          }
        },
        1,
      );
    galleries(P, bv, 'f', P.nf + 1, Math.min(0.9, P.gap - 0.6), { lamps: 0xf6c06a });
    if (P.down) galleries(P, bv, 'b', -2, 0.75);
    for (const v of [fv, bv]) {
      const L = P.on(v, 'f').L,
        m = Math.max(1, Math.round(L / 1.9));
      for (const s of 'fb')
        for (let i = 0; i < m; i++)
          for (let k = s === 'b' && P.down ? -2 : 0; y + k * fh < v.y1 - 1; k++)
            if (y + k * fh > -P.D + 1.5)
              shoji(
                P,
                P.on(v, s),
                ((i + 0.5) * L) / m,
                y + k * fh + 0.06,
                L / m - 0.24,
                2.05,
                P.S('pa' + i + s + k).chance(0.4),
              );
      for (const s of 'lr') windows(P, v, s, 'side', 's' + v.z0.toFixed(1));
      service(P, v, v === bv ? 'b' : 'lr', 0.8);
    }
    steamThing(P, fv.x0 > bv.x0 + 1.9 ? (bv.x0 + fv.x0) / 2 : -99, fv.z0 + 1.2, 0, 'tower');
    steamThing(P, P.m * (P.X - 1), (z0 + z1) / 2, 0, 'pipe');
    onsenYard(P);
  },
};
reg('onsen_stack', '依山叠屋与红桥旅馆', YUMORI(1.1, { floors: [2, 4], w: [7, 34], d: [11, 34] }), stack);

// ---------------------------------------------------------------- foot bath garden with a steaming well
const ashiyu = {
  fence: { min: 0.6 },
  mass(P) {
    onsenSkin(P);
    const r = P.S('m'),
      { X, Z } = P;
    P.cell(-X, X, -Z, Z, 0, 'stone');
    const a = approach(P, 0, { w: 2.4, min: 1, max: 1.4 });
    P.a = a;
    P.cell(-X, X, -Z, -Z + 1.4, 0, 'grass');
    P.cell(-X, -X + 1.2, -Z, Z - 1, 0, 'grass');
    const w = clamp(X * r.f(0.7, 0.95), 3, 7),
      z0 = -Z + 0.9;
    P.m1 = P.vol(X - 0.9 - w, X - 0.9, z0, z0 + clamp(Z * 0.7, 2.6, 5), P.down ? -P.D : 0, 2.9, onLook(P, { fl: 0 }));
    P.roof(P.m1, r.pick(['gable', 'irimoya', 'hip']), { over: 0.7, k: 0.65, orn: true });
  },
  dress(P) {
    const { m1 } = P,
      r = P.S('d'),
      w = P.on(m1, 'f');
    entry(P, m1, 'f', w.L * 0.3, 0.03, { kind: 'lattice', w: 1.4, canopy: 0.8 });
    w.put(w.box(w.L * 0.55, w.L - 0.3, 0.9, 2.3, 0, 0.3), (mb, lod) => {
      pane(mb, w.L * 0.55 + 0.1, 1, w.L - 0.4, 2.1, 0.05, 0xfff0cc);
      noren(mb, w.L * 0.55 + 0.1, w.L - 0.4, 2.12, 0.16, { hex: P.c.cloth }, lod);
    });
    for (const s of 'lrb') windows(P, m1, s, 'side', 'x', { bay: 2.2 });
    const zf = P.Z - P.a.f - 1.6,
      fw = Math.min(5.5, P.W - 2.4);
    footBath(P, -P.m * 0.3, zf, 0, fw, true);
    if (zf - 3.4 > m1.z1 + 1.2) footBath(P, 0, zf - 3.4, 0, fw * 0.8, false);
    const ex = -P.m * (P.X - 1.9);
    steamThing(P, ex, m1.z0 + 1.6, 0, 'tower') || steamThing(P, ex, m1.z0 + 1, 0, 'pipe');
    for (const k of [-1, 1]) {
      const x = k * (P.X - 0.6),
        z = P.Z - P.a.f - 0.2;
      P.put(P.spot(x, z, 0, 0.7, 0.7, 1.9), (mb, lod) => ishi(mb, x, 0, z, 1.4, lod));
    }
    onsenYard(P, { n: 20, list: { tree: 3, bush: 3, bench: 2, rock: 1.5, ishi: 1 } });
  },
};
reg('onsen_ashiyu', '足汤广场', YUMORI(0.14, { floors: [1, 1], w: [8, 34], d: [10, 34] }), ashiyu);

// ================================================================================================ 半山: the Mid-Levels
const HANZAN = (w = 1, o = {}) => ({
  zones: { HILLSIDE: w },
  style: 'midlevels',
  w: [6, 60],
  d: [7, 60],
  int: [0, 1],
  ...o,
});
const MIDS = [0xf3e3d3, 0xf0d3c8, 0xeadcc6, 0xe3e8ec, 0xcfe0e6, 0xf4f1ea, 0xe6d3c0, 0xdfe6da, 0xd9e2ea, 0xf2e4d0];
function midSkin(P) {
  const c = skin(P, ['modern', 'west'], [3, 1]),
    r = P.S('mid');
  c.wall = vary(r, r.pick(MIDS));
  c.wall2 = vary(r, r.pick([0xffffff, ...MIDS, 0xc8a48c, 0xb9c8d4]));
  c.wm = M.PLASTER;
  P.wall = vary(r, r.pick([0xcbbfae, 0xc4ccd0, 0xb9c0bc, 0xd3cabb]), 0.04);
  P.wmat = r.pick([M.STONE, M.TATAMI_STONE, M.WALL_STAIN]);
  P.trees = ['tree_palm', 'tree_round_s', 'tree_camphor', 'tree_round_s'];
  return c;
}

// ---------------------------------------------------------------- slim apartment tower on a car park podium
const tower = {
  fac: FAR.PUNCHED,
  mass(P) {
    midSkin(P);
    const r = P.S('m'),
      { X, Z, F } = P,
      W = 2 * X,
      d = 2 * Z,
      n = P.b.floors,
      fh = P.b.floorH,
      s = W < 12 ? 0.3 : r.f(0.6, 1.6),
      f = r.f(1.2, 2),
      back = r.f(0.6, 1.4),
      pf = clamp(Math.round(n * r.f(0.12, 0.2)), 2, 5),
      py = F + pf * 3.1 + 0.9;
    P.py = py;
    P.f = f;
    P.cell(-X, X, -Z, Z, F + 0.05, 'none', { wall: P.wall });
    P.cell(-X, X, Z - f, Z, F + 0.05, 'paving', { bare: true });
    for (const k of [-1, 1])
      P.cell(k < 0 ? -X : X - s, k < 0 ? -X + s : X, -Z, Z - f, F + 0.05, 'concrete', { bare: true });
    P.cell(-X, X, -Z, -Z + back, F + 0.05, 'concrete', { bare: true });
    const q = { x0: -X + s, x1: X - s, z0: -Z + back, z1: Z - f };
    P.pod = P.vol(
      q.x0,
      q.x1,
      q.z0,
      q.z1,
      F + 0.05,
      py,
      look(P, {
        hex: P.c.wall2,
        side: mixHex(P.c.wall2, 0xc4ccd0, 0.5),
        pat: { f: M.PARKING_DECK, b: M.LOUVER, l: M.LOUVER, r: M.LOUVER },
        near: true,
        fh: 3.1,
        bay: 5,
        fl: F,
        top: r.pick(['tile', 'paving', 'plaza']),
      }),
    );
    const tw = clamp(q.x1 - q.x0 - r.f(0.6, 2.4), 5, r.f(15, 26)),
      td = clamp(q.z1 - q.z0 - r.f(1, 3.5), 5.5, r.f(13, 22)),
      cx = (q.x0 + q.x1) / 2 + r.f(-1, 1) * Math.max(0, (q.x1 - q.x0 - tw) / 2 - 0.35),
      z1 = q.z1 - r.f(0.4, Math.max(0.5, Math.min(3, q.z1 - q.z0 - td))),
      z0 = Math.max(q.z0 + 0.2, z1 - td),
      top = F + n * fh,
      kind = tw > 9 && td > 8 ? r.pick(['bays', 'cross', 'notch', 'twin', 'bays']) : r.pick(['bays', 'plain']);
    P.kind = kind;
    const pf1 = r.pick([M.WIN_DOUBLE, M.WIN_RIBBON, M.BALCONY_GLASS, M.WIN_PUNCHED, M.WIN_TONGLAU, M.BALCONY_RAIL]),
      ps = r.pick([M.WIN_PUNCHED, M.WIN_SMALL, M.WIN_DOUBLE]);
    const T = (a, c, e, g, y1 = top, o = {}) =>
        P.vol(
          cx + a,
          cx + c,
          e,
          g,
          py,
          y1,
          look(P, { fl: py, near: true, bay: 3, pat: { f: pf1, b: ps, l: ps, r: ps }, ...o }),
        ),
      h = tw / 2,
      D = z1 - z0;
    P.tw = [];
    if (kind === 'cross') {
      P.tw.push(
        T(-h * 0.45, h * 0.45, z0, z1),
        T(-h, -h * 0.45, z0 + D * 0.25, z1 - D * 0.22, top - fh, { hex: P.c.wall2 }),
        T(h * 0.45, h, z0 + D * 0.25, z1 - D * 0.22, top - fh, { hex: P.c.wall2 }),
      );
    } else if (kind === 'notch') {
      P.tw.push(
        T(-h, -h * 0.12, z0, z1),
        T(h * 0.12, h, z0, z1),
        T(-h * 0.12, h * 0.12, z0 + D * 0.2, z1 - 1.8, top + 2.4, {
          hex: P.c.wall2,
          pat: { f: M.LOUVER, b: M.LOUVER, l: M.PLASTER, r: M.PLASTER },
        }),
      );
    } else if (kind === 'twin') {
      P.tw.push(
        T(-h, h * 0.1, z0 + D * 0.12, z1),
        T(h * 0.1, h, z0, z1 - D * 0.2, top - fh * r.i(2, 4), { hex: P.c.wall2 }),
      );
    } else {
      P.tw.push(T(-h, h, z0, z1 - (kind === 'bays' ? 0.9 : 0)));
      if (kind === 'bays') {
        const k = Math.max(1, Math.round(tw / 5.2)),
          bw = tw / k;
        for (let i = 0; i < k; i++)
          P.tw.push(
            T(-h + i * bw + bw * 0.24, -h + (i + 1) * bw - bw * 0.24, z1 - 0.9, z1, top - fh, {
              hex: P.c.wall2,
              pat: { f: M.CURTAIN_BLUE, l: M.CURTAIN_BLUE, r: M.CURTAIN_BLUE, b: M.PLASTER },
              bay: 2.6,
              small: k > 2,
            }),
          );
      }
    }
    P.main = P.tw[0];
    P.top = top;
    for (const v of P.tw) if (!(kind === 'bays' && v !== P.main)) P.roof(v, 'flat', { h: v === P.main ? 1.4 : 1 });
    const m = P.main,
      cw = Math.min(5, (m.x1 - m.x0) * 0.6),
      cd = Math.min(4, (m.z1 - m.z0) * 0.45);
    P.crown = P.vol(
      (P.m * (m.x0 + m.x1)) / 2 - cw / 2,
      (P.m * (m.x0 + m.x1)) / 2 + cw / 2,
      m.z0 + 1,
      m.z0 + 1 + cd,
      top,
      top + r.f(3.4, 5.5),
      look(P, { hex: P.c.wall2, pat: r.pick([M.LOUVER, M.PLASTER]), near: true }),
    );
    P.roof(P.crown, 'flat', { h: 0.5 });
    P.farRoof = P.c.flat;
  },
  dress(P) {
    const { pod, py, F } = P,
      r = P.S('d'),
      fh = P.b.floorH,
      w = P.on(pod, 'f'),
      L = w.L,
      y = F + 0.07,
      lw = Math.min(L * 0.5, r.f(3.6, 7)),
      gw = Math.min(L - lw - 0.8, L > 12 ? 5.6 : 3),
      left = P.m > 0;
    const a = left ? 0.25 : L - 0.25 - lw,
      g = left ? L - 0.35 - gw : 0.35,
      room = w.room;
    w.put(
      [w.box(a, a + lw, y, y + 3.3, 0, 0.28), w.box(a - 0.1, a + lw + 0.1, y + 3.31, y + 3.7, 0, Math.min(1.5, room))],
      (mb, lod) => {
        mb.use(P.c.accent, M.STONE).box(a, y, 0, a + lw, y + 3.3, 0.06, 'xXYZ');
        const n = Math.max(1, Math.round((lw - 0.4) / 1.5));
        if (lod) pane(mb, a + 0.2, y + 0.05, a + lw - 0.2, y + 2.9, 0.18);
        else
          for (let i = 0; i < n; i++)
            at(mb, 0, 0, 0.06, 0, () =>
              sash(mb, a + 0.2 + ((lw - 0.4) * i) / n, y + 0.02, a + 0.2 + ((lw - 0.4) * (i + 1)) / n, y + 2.9, 0.12, {
                t: 0.07,
                hex: 0x8a96a4,
              }),
            );
        mb.use(P.c.wall, M.PLASTER).box(
          a - 0.05,
          y + 3.35,
          0,
          a + lw + 0.05,
          y + 3.62,
          Math.min(1.4, room - 0.05),
          'xXyYZ',
        );
      },
      1,
    );
    if (gw > 2.4)
      w.put(
        w.box(g, g + gw, y, y + 3.1, 0, 0.3),
        (mb, lod) => {
          rollerDoor(mb, g + 0.1, g + gw - 0.1, y, 0.06, 2.5, { hex: 0xb9c4cc, open: 0.85 }, lod);
          mb.use(0xf2c33c, M.PLAIN).box(g + 0.1, y + 2.82, 0, g + gw - 0.1, y + 3.02, 0.2, 'xXyYZ');
        },
        1,
      );
    w.put(
      w.box(a + 0.2, a + lw - 0.2, y + 3.75, y + 4.5, 0, 0.2),
      (mb, lod) =>
        fasciaSign(mb, a + lw / 2, y + 3.8, 0, Math.min(3, lw - 0.6), 0.6, { group: 'office' }, P.S('sg'), lod),
      1,
    );
    P.edge([pod], { kind: r.pick(['glass', 'bars', 'wall']), hex: P.c.wall2, h: 1.15 });
    const wf = P.on(P.main, 'f'),
      kind = P.kind;
    const bal = (v, u0, u1) => {
      const nf = Math.floor((v.y1 - py - 0.5) / fh),
        nn = Math.max(1, Math.round((u1 - u0) / 3.6));
      P.on(v, 'f').draw(
        (mb, lod) =>
          balconyStack(
            mb,
            u0,
            u1,
            0,
            py + fh,
            nf - 1,
            fh,
            {
              depth: 1.05,
              units: nn,
              rail: P.c.rail === 'bars' ? 'bars' : P.c.rail,
              hex: P.c.rail === 'wall' ? P.c.wall2 : undefined,
              life: 0.75,
              fine: 2,
              doors: false,
              gap: nn > 1 ? 0.4 : 0,
            },
            P.S('bs' + u0),
            lod,
          ),
        0,
      );
    };
    if (kind === 'notch')
      for (const v of [P.tw[0], P.tw[1]]) {
        const l = v.x1 - v.x0;
        if (P.Z - v.z1 > 1.1) bal(v, l * 0.14, l * 0.86);
      }
    else if (kind === 'plain' || kind === 'cross') {
      if (P.Z - P.main.z1 > 1.1) bal(P.main, wf.L * 0.12, wf.L * 0.88);
    } else if (kind === 'twin' && P.Z - P.tw[1].z1 > 1.1) bal(P.tw[1], 0.3, P.on(P.tw[1], 'f').L - 0.4);
    for (const v of P.tw)
      if (!v.small)
        for (const s of 'lrb') {
          const q = P.on(v, s);
          if (q.L < 3) continue;
          const k = q.L * r.f(0.3, 0.7),
            n = Math.floor((v.y1 - py - 2) / fh);
          q.put(q.box(k - 0.75, k + 0.75, py + 1, v.y1 - 0.8, 0, 0.42), (mb) => {
            mb.use(mixHex(v.hex, 0xffffff, 0.35), M.PLASTER);
            for (const e of [-0.72, 0.62]) mb.box(k + e, py + 1, 0, k + e + 0.1, v.y1 - 1, 0.4, 'xXyYZ');
            for (let i = 0; i < n; i++) {
              const Y = py + 1.3 + i * fh;
              mb.box(k - 0.62, Y, 0, k + 0.62, Y + 0.07, 0.34, 'yYZ');
              if ((i * 7 + (P.b.seed & 7)) % 5) acUnit(mb, k + ((i % 2) - 0.5) * 0.3, Y + 0.095, 0, {});
            }
          });
        }
    const cr = P.crown,
      m = P.main;
    P.draw(
      (mb, lod) =>
        roofClutter(
          mb,
          m.x0,
          m.z0,
          m.x1,
          m.z1,
          m.y1,
          P.S('rc'),
          { density: 0.6, house: false, avoid: [cr], margin: 0.9, hex: P.c.wall },
          lod,
        ),
      2,
    );
    life(P, { tree: 5, bush: 5, table: 2, bench: 1.5, pot: 2 }, [pod], 'pod', 18);
    for (const k of [-1, 1])
      P.put(P.spot(k * P.X * 0.55, P.Z - 0.5, F + 0.05, 0.8, 0.6, 0.9), (mb) =>
        planterPot(mb, k * P.X * 0.55, F + 0.05, P.Z - 0.5, 0.28, P.S('pt' + k)),
      );
  },
};
reg('mid_tower', '半山高层公寓', HANZAN(1.1, { floors: [15, 35], floorH: 3.1, w: [9, 60], d: [11, 60] }), tower);

// ---------------------------------------------------------------- villa of the colonial period with arcaded verandas
const villa = {
  mass(P) {
    midSkin(P);
    const r = P.S('m'),
      { X, Z } = P,
      W = 2 * X,
      d = 2 * Z,
      n = P.b.floors,
      fh = P.b.floorH,
      y = P.F < -0.5 ? 0.16 : 0.45 /* the flight from the street ends right before the porch: one low step */,
      c = P.c;
    P.y = y;
    Object.assign(c, {
      wall: vary(r, r.pick([0xf4ecd8, 0xf3dfb8, 0xe6eed8, 0xf3d9cc, 0xdfe9f0, 0xf4f1ea, 0xeac9a8])),
      wall2: 0xf8f5ec,
      roof: vary(r, r.pick([0xb5614c, 0x8c5f4e, 0x5f6f88, 0xc0705a, 0x6e8a78])),
      rmat: M.ROOF_TILE,
      shutters: r.pick([0x5f8a78, 0x6f8aa6, 0x7d5a44, 0xf4f1ea]),
      win: r.pick(['sash', 'grid', 'casement']),
      frame: 0xf6f4ee,
      trim: 0xfaf7ef,
      fence: r.pick(['plaster', 'hedge', 'metal']),
      wm: r.chance(0.2) ? M.BRICK : M.PLASTER,
    });
    if (c.wm === M.BRICK) c.wall = vary(r, 0xcf8d72);
    P.cell(-X, X, -Z, Z, 0, 'grass');
    const a = approach(P, 0, { min: Math.min(2.2, d * 0.18), max: Math.min(5.5, d * 0.34), w: 2 });
    P.a = a;
    if (P.F < -2.4 && a.wall && a.wall[1] - a.wall[0] > 4) garage(P, -X + 0.5, 2.9, 2.1);
    P.cell(a.cx - 1.1, a.cx + 1.1, Z - a.f - 0.3, Z - (P.F < -0.3 ? 1.3 : 0), 0, r.pick(['tile', 'stone', 'brick']));
    const g = clamp(d * 0.13, 1.4, 2.4),
      x0 = -X + r.f(0.9, 1.4),
      x1 = X - r.f(0.9, 1.4) - a.lane,
      z1 = Z - a.f - g,
      z0 = Math.max(-Z + 1, z1 - 12),
      base = P.down ? -P.D : 0;
    P.g = g;
    P.m1 = P.vol(
      x0,
      x1,
      z0,
      z1,
      base,
      y + n * fh,
      look(P, { fl: y, pat: { f: M.WIN_ARCH, b: M.WIN_PUNCHED, l: M.WIN_PUNCHED, r: M.WIN_PUNCHED }, bay: 2.8 }),
    );
    P.flatV = r.chance(0.35);
    P.ve = P.vol(x0, x1, z1, z1 + g, y + n * fh - 0.42, y + n * fh, {
      hex: c.wall2,
      fl: 0,
      pat: M.PLASTER,
      small: true,
      top: 'tile',
      far2: { y0: P.F, fl: y, pat: { f: M.WIN_ARCH, b: M.PLASTER, l: M.PLASTER, r: M.PLASTER }, bay: 2.8 },
    });
    P.fl = [];
    for (let k = 0; k < n; k++)
      P.fl.push(
        P.vol(x0, x1, z1, z1 + g, k ? y + k * fh - 0.3 : 0, y + k * fh, {
          hex: k ? c.wall2 : P.wall,
          wm: k ? M.PLASTER : P.wmat,
          pat: M.PLASTER,
          small: true,
          top: 'tile',
        }),
      );
    if (P.flatV) P.roof(P.m1, 'flat', { h: 0.9, hex: c.wall2 });
    else P.roof(P.m1, 'hip', { over: 0.02, k: r.f(0.45, 0.65) });
    P.farRoof = P.flatV ? c.flat : c.roof;
  },
  dress(P) {
    const { m1, y, g } = P,
      c = P.c,
      n = P.b.floors,
      fh = P.b.floorH,
      w = P.on(m1, 'f'),
      r = P.S('d'),
      L = w.L,
      k = clamp(Math.round(L / r.f(2.2, 3.1)), 2, 9),
      sq = r.chance(0.35);
    P.edge([P.ve], { kind: 'bars', h: 0.95, hex: 0xf4f1ea });
    for (let e = 0; e < n; e++) {
      const Y = y + e * fh,
        h = fh - (e === n - 1 ? 0.42 : 0.3);
      w.draw((mb, lod) => {
        if (sq && e) {
          mb.use(c.wall2, M.PLASTER);
          for (let i = 0; i <= k; i++)
            mb.cyl(lerp(0.22, L - 0.22, i / k), Y, g - 0.24, 0.15, h, lod ? 5 : 9, { cap: false });
        } else arches(mb, L, Y, h, g - 0.03, k, c.wall2, lod);
      }, 1);
      if (e || y > 0.8)
        w.draw((mb, lod) => {
          const bw = sq && e ? (L - 0.44) / k : (L - 0.42) / k;
          for (let i = 0; i < k; i++)
            railing(
              mb,
              [
                [(sq && e ? 0.22 : 0.42) + i * bw + (sq && e ? 0.22 : 0.05), g - 0.2],
                [(sq && e ? 0.22 : 0) + (i + 1) * bw - (sq && e ? 0.22 : 0.05), g - 0.2],
              ],
              Y,
              {
                kind: r.fork(e).pick(['bars', 'wall', 'bars']),
                hex: r.fork(e).chance(0.5) ? c.wall2 : c.shutters,
                h: 0.95,
              },
              lod,
            );
        }, 1);
      P.claims.push(w.box(0, L, Y, Y + h, g - 0.45, g));
      for (let i = 0; i < k; i++)
        if (e || i !== k >> 1)
          win(P, w, ((i + 0.5) * L) / k, Y + 0.05, Math.min(1.1, L / k - 1), 2.25, {
            kind: 'casement',
            sill: false,
            shutters: undefined,
          });
    }
    const uc = (L * ((k >> 1) + 0.5)) / k;
    w.put(
      w.box(uc - 0.75, uc + 0.75, y, y + 2.5, 0, 0.25),
      (mb, lod) => door(mb, uc, y + 0.02, 0, 1.3, 2.25, { kind: 'double', hex: c.shutters }, lod),
      1,
    );
    const f = P.on(P.fl[0], 'f');
    if (f.room > 0.9)
      f.put(
        f.box(uc - 0.9, uc + 0.9, 0, 0.6, 0.04, 0.8),
        (mb, lod) =>
          at(mb, uc, 0, 0.81, 0, () =>
            straightStair(
              mb,
              0,
              0,
              0,
              y,
              { w: 1.8, n: y > 0.3 ? 3 : 1, tread: 0.27, rail: false, back: false, hex: 0xe6e0d2, mat: M.STONE },
              lod,
            ),
          ),
        1,
      );
    for (const s of 'lrb') windows(P, m1, s, 'view', 'v', { bay: 2.8, win: { kind: 'sash' } });
    service(P, m1, 'b', 0.8);
    if (!P.flatV)
      P.draw((mb) => {
        const u = (m1.x1 - m1.x0) * 0.25,
          e = Math.abs(Math.abs(u - (m1.z1 - m1.z0) / 2) - 0.35) < 0.06 ? 0.15 : 0;
        /* clear of the ridge end */ mb.use(0xf4f1ea, M.PLASTER).cbox(
          m1.x0 + u + e,
          m1.y1 + 0.2,
          (m1.z0 + m1.z1) / 2 + 0.2,
          0.7,
          m1.rise + 0.7,
          0.55,
          'xXYzZ',
        );
      }, 1);
    life(P, { table: 2, bench: 2, pot: 3 }, [P.fl[0]], 'ver', 5);
    yard(P, { n: 22, list: { tree: 4, bush: 5, table: 1, pot: 1, bench: 0.6 } });
  },
};
reg(
  'mid_villa',
  '殖民式外廊洋房',
  HANZAN(1.2, { floors: [2, 3], floorH: 3.6, w: [8.5, 34], d: [9.5, 34], int: [0.3, 1] }),
  villa,
);

// ---------------------------------------------------------------- walk-up flats of the thirties: rounded corner, bands, garage below
const deco = {
  fac: FAR.RIBBON,
  mass(P) {
    midSkin(P);
    const r = P.S('m'),
      { X, Z, F } = P,
      W = 2 * X,
      d = 2 * Z,
      n = P.b.floors,
      fh = P.b.floorH,
      g0 = Math.max(3.3, 0.35 - F),
      base = F + 0.05,
      y0 = F + g0;
    P.y0 = y0;
    P.cell(-X, X, -Z, Z, F + 0.05, 'none');
    const s = 0.6,
      f0 = r.f(1.1, 1.9),
      f =
        F < -0.8
          ? Math.min(f0, 0.75)
          : f0 /* against a slope the front stands near the street: further in the ground would lie before the doors */,
      back = r.f(1, 2.2);
    P.f = f;
    P.cell(-X, X, Z - f, Z, F + 0.05, 'paving', { bare: true });
    for (const k of [-1, 1])
      P.cell(k < 0 ? -X : X - s, k < 0 ? -X + s : X, -Z, Z - f, F + 0.05, 'concrete', { bare: true });
    P.cell(-X, X, -Z, -Z + back, F + 0.05, 'concrete', { bare: true });
    P.pod = P.vol(
      -X + s,
      X - s,
      -Z + back,
      Z - f,
      base,
      y0,
      look(P, {
        hex: P.c.wall2,
        pat: { f: M.PLASTER, b: M.PLASTER, l: M.PLASTER, r: M.PLASTER },
        wm: P.wmat,
        top: 'none',
      }),
    );
    const side = P.st || (r.chance(0.5) ? 'l' : 'r'),
      R = Math.min(r.f(1.6, 3), (W - 2 * s) * 0.32, (d - f - back) * 0.4),
      q = { x0: -X + s, x1: X - s, z0: -Z + back, z1: Z - f },
      up = Math.max(1, n - 1),
      top = y0 + up * fh,
      both = r.chance(0.35) && W > 9;
    P.poly = roundedCorner(q, R, both ? ['fl', 'fr'] : ['f' + side], 7);
    P.q = q;
    P.R = R;
    P.rs = both ? 'lr' : side;
    const pat = r.pick([M.WIN_RIBBON, M.WIN_DOUBLE, M.WIN_BAND_BRICK, M.WIN_RIBBON]);
    P.t = P.vol(
      P.m > 0 ? q.x0 : -q.x1,
      P.m > 0 ? q.x1 : -q.x0,
      q.z0,
      q.z1,
      y0,
      top,
      look(P, {
        fl: y0,
        pat: { f: pat, b: M.WIN_PUNCHED, l: M.WIN_SMALL, r: M.WIN_SMALL },
        own: (mb, lod) => {
          mb.use(P.c.wall, M.PLASTER).prism(P.poly, y0, top, { sideMat: pat, bay: 3, floorH: fh, top: false });
          parapet(mb, P.poly, top, { kind: 'coping', h: 1, hex: P.c.wall, roof: P.c.flat }, lod);
          mb.use(P.c.wall, M.PLASTER).poly(P.poly, y0, false);
        },
      }),
    );
    P.t.pitched = false;
    P.top = top;
    const cw = 3;
    P.core = P.vol(
      -cw / 2,
      cw / 2,
      q.z0 + 0.6,
      q.z0 + 3.8,
      top,
      top + 2.7,
      look(P, { hex: P.c.wall2, small: true, pat: M.PLASTER }),
    );
    P.roof(P.core, 'flat', { h: 0.15 });
    P.farRoof = P.c.flat;
  },
  dress(P) {
    const { pod, y0, t, q } = P,
      r = P.S('d'),
      F = P.F,
      y = F + 0.07,
      w = P.on(pod, 'f'),
      L = w.L,
      fh = P.b.floorH,
      c = P.c,
      eu = P.m > 0 ? L - 1.5 : 1.5,
      n = Math.max(0, Math.floor((L - 3.2) / 3));
    w.put(
      [
        w.box(eu - 0.85, eu + 0.85, y, y + 2.75, 0, 0.3),
        w.box(eu - 1.2, eu + 1.2, y + 2.76, y + 3, 0, Math.min(1.1, w.room)),
      ],
      (mb, lod) => {
        door(mb, eu, y, 0, 1.4, 2.3, { kind: 'double', hex: c.accent, lamp: true }, lod);
        mb.use(c.wall, M.PLASTER).box(
          eu - 1.15,
          y + 2.8,
          0,
          eu + 1.15,
          y + 2.96,
          Math.min(1.05, w.room - 0.05),
          'xXyYZ',
        );
      },
      1,
    );
    for (let i = 0; i < n; i++) {
      const a = P.m > 0 ? 0.3 + i * 3 : L - 0.3 - (i + 1) * 3,
        shop = P.S('gs' + i).chance(0.25);
      w.put(
        w.box(a + 0.1, a + 2.8, y, y + 2.7, 0, 0.3),
        (mb, lod) => {
          if (shop) {
            pane(mb, a + 0.25, y + 0.4, a + 2.65, y + 2.4, 0.06);
            mb.use(c.frame, M.PLAIN).box(a + 0.15, y + 2.4, 0, a + 2.75, y + 2.55, 0.12, 'xXyYZ');
          } else
            rollerDoor(
              mb,
              a + 0.2,
              a + 2.7,
              y,
              0,
              2.25,
              { hex: r.fork(i).pick([0xd9dee2, 0x9fb4c4, 0xe9e4d8, 0xb9c4cc]) },
              lod,
            );
        },
        1,
      );
    }
    const pts = P.poly;
    P.draw((mb, lod) => {
      mb.use(mixHex(c.wall2, 0xffffff, 0.3), M.PLASTER);
      const cl = pts,
        loop = signed(cl) ? cl : cl.slice().reverse();
      for (let e = 0; e * fh < P.top - y0 + 0.5; e++) {
        const Y = y0 + e * fh;
        if (Y > P.top - 0.4) continue;
        strip(mb, loop, 0.24, Y - 0.12, Y + 0.12, { closed: true, off: 0.12, bottom: true });
      }
    }, 0);
    const v = { ...t, y0 },
      B = P.on(v, 'b');
    service(P, { ...v, y0: y0 + 0.2 }, 'b', 1);
    const mid = B.L / 2;
    for (let k = 1; y0 + k * fh < P.top - 1; k++)
      B.put(B.box(mid + 1.8 - 1.2, mid + 1.8 + 1.2, y0 + k * fh - 0.17, y0 + k * fh + 1.1, 0, 1.0), (mb, lod) =>
        balcony(mb, mid + 0.6, mid + 3, 0, y0 + k * fh + 0.2, { depth: 0.95, rail: 'bars' }, lod),
      );
    const x = P.rs === 'l' ? L - 0.5 : 0.5;
    if (P.rs.length < 2)
      w.put(
        w.box(x - 0.3, x + 0.3, y0 + 0.4, P.top + 1.8, 0, 0.5),
        (mb) => mb.use(c.accent, M.PLASTER).box(x - 0.12, y0 + 0.4, 0.03, x + 0.12, P.top + 1.8, 0.45, 'xXyYZz'),
        1,
      );
    P.draw(
      (mb, lod) =>
        roofClutter(
          mb,
          q.x0 + 0.8,
          q.z0 + 0.2,
          q.x1 - 0.8,
          q.z1 - P.R * 0.6,
          P.top,
          P.S('rc'),
          { density: 0.8, house: false, avoid: [P.core], hex: c.wall },
          lod,
        ),
      2,
    );
    entry(P, P.core, 'f', P.on(P.core, 'f').L / 2, P.top + 0.03, { canopy: 0.5, w: 0.9 });
  },
};
const signed = (p) => {
  let s = 0;
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length];
    s += a[0] * b[1] - b[0] * a[1];
  });
  return s < 0;
};
reg('mid_deco', '流线转角唐楼', HANZAN(0.9, { floors: [3, 9], w: [7, 40], d: [9, 40] }), deco);

// The general hillside types with their own weights in the quarters of the plan.
reg('mid_terrace', '半山退台住宅', HANZAN(0.7, { floors: [2, 4], w: [6.5, 34], d: [8.5, 28] }), terraces);
reg('mid_flats', '半山叠落公寓', HANZAN(0.7, { floors: [2, 5], w: [8, 38], d: [10.5, 40] }), flats);
reg('mid_garage', '半山车库洋房', HANZAN(0.6, { floors: [1, 3], w: [6.5, 34], d: [8.5, 28] }), garageHouse);
archetypes.forEach(fitHouse); // far boxes and the colours of the simpler levels follow the mesh
