// Shared by roadworks.js and kerbside.js: the local frame of a record of generator stage 80, and what already stands on a sidewalk.
import { MeshBuilder } from '../../core/meshbuilder.js';
import furniture from './furniture.js';
import { footClear } from './footbridges-geom.js';

const PI = Math.PI;
/** a = metres forward (heading yaw), v = metres to the left, y = metres above the road, which rises by g per metre of a. */
export class Frame {
  constructor(r, out) {
    this.r = r;
    this.out = out;
    this.ux = Math.sin(r.yaw);
    this.uz = Math.cos(r.yaw);
  }
  xz(a, v) {
    const { r, ux, uz } = this;
    return [r.x + ux * a + uz * v, r.z + uz * a - ux * v];
  }
  p(a, v, y = 0) {
    const [x, z] = this.xz(a, v);
    return [x, this.r.y + this.r.g * a + y, z];
  }
  inst(id, a, v, turn = 0, seed = 0, y = 0) {
    const p = this.p(a, v, y);
    this.out.inst(id, p[0], p[1], p[2], this.r.yaw + turn, 1, seed);
  }
  /** Solid thing l long (along a), w wide, from the road up to y1. */
  block(a, v, l, w, y1, turn = 0) {
    const p = this.p(a, v);
    this.out.block({ x: p[0], z: p[2], yaw: this.r.yaw + turn, w, d: l, y0: p[1] - 0.1, y1: p[1] + y1 });
  }
  /** Flat face looking up, following the slope of the road. */
  flat(mb, a0, a1, v0, v1, y) {
    mb.quad(this.p(a0, v0, y), this.p(a1, v0, y), this.p(a1, v1, y), this.p(a0, v1, y));
  }
  /** Slab lying on the road: top at y, four sides down to the asphalt, no face below. */
  slab(mb, a0, a1, v0, v1, y, y0 = -0.02) {
    this.flat(mb, a0, a1, v0, v1, y);
    const q = [
      [a0, v0],
      [a0, v1],
      [a1, v1],
      [a1, v0],
    ];
    for (let i = 0; i < 4; i++) {
      const [a, v] = q[i],
        [b, u] = q[(i + 1) & 3];
      mb.quad(this.p(b, u, y0), this.p(a, v, y0), this.p(a, v, y), this.p(b, u, y));
    }
  }
}
/** Places on the sidewalk that are already taken: everything the layers before and the street furniture put into this cell. */
const memo = new WeakMap();
export function taken(t, out) {
  let P = memo.get(t);
  if (P) return P;
  P = [];
  for (const l of out.i.values()) for (let i = 0; i < l.length; i += 6) P.push([l[i] + t.ox, l[i + 2] + t.oz]);
  const mb = new MeshBuilder(65536),
    add = (x, z) => P.push([x, z]),
    mesh = new Proxy(mb, {
      get(o, k) {
        if (k === 'translate')
          return (x, y, z) => {
            add(x, z);
            return mesh;
          };
        if (k === 'cyl' || k === 'cbox')
          return (x, y, z) => {
            add(x, z);
            return mesh;
          };
        const v = o[k];
        return typeof v === 'function' ? () => mesh : v;
      },
      set: () => true,
    });
  const probe = {
    ox: t.ox,
    oz: t.oz,
    i: new Map(),
    blocks: [],
    mesh: () => mesh,
    inst: (id, x, y, z) => add(x, z),
    block() {},
    walk() {},
    extra() {},
  };
  try {
    furniture.build(t, 0, probe);
  } catch {
    /* its own business */
  }
  memo.set(t, P);
  return P;
}
/** May something with radius r stand at (x, z) on the sidewalk, top metres high? */
export const spot = (t, out, x, z, top, r) =>
  t.inCell(x, z) &&
  !footClear(t.meta, x, z, top, r) &&
  !taken(t, out).some((q) => Math.hypot(q[0] - x, q[1] - z) < r + 0.45);
export { PI };
