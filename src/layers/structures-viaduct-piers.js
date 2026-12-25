// Draws the piers of roads that gen stage 65 has placed. The record says where everything is (gen/stages/65-piers.mjs), nothing is decided here but the look.
import { M } from '../../core/matids.js';
import { hashN } from '../../core/rng.js';
import { skyTop } from './skywalks-clear.js';
import { C, local, extrude, octa, roadTest } from './structures-util.js';

const cache = new WeakMap();
/** Entry of `spans` for an edge ('e'), a node ('n') or a piece of track ('l', id = line + ':' + i0), or null when the data has none: then the old rules apply. */
export function planned(meta, key, id) {
  if (!Array.isArray(meta?.spans)) return null;
  let c = cache.get(meta);
  if (!c) {
    c = new Map();
    for (const s of meta.spans)
      c.set(s.l !== undefined ? 'l' + s.l + ':' + s.i : s.e !== undefined ? 'e' + s.e : 'n' + s.n, s);
    cache.set(meta, c);
  }
  return c.get(key + id) || null;
}
/** Extra depth of the girder at arc s from the entries [[s, extra, len]...]: a parabola over every pier that carries a long span. */
export const deeper = (q, s) => {
  let d = 0;
  for (const [a, x, l] of q || []) {
    const u = Math.abs(s - a) / l;
    if (u < 1) d = Math.max(d, x * (1 - u) * (1 - u));
  }
  return d;
};
/** Arc positions where the bottom of a haunched girder needs a section. */
export const knots = (q, L) => {
  const o = [];
  for (const [a, x, l] of q || [])
    for (const k of x < 0.5 ? [-1, -0.42, 0, 0.42, 1] : [-1, -0.6, -0.27, 0, 0.27, 0.6, 1]) {
      const s = a + k * l;
      if (s > 0.3 && s < L - 0.3) o.push(s);
    }
  return o;
};

const PIER = [C.pier, 0xbfc9d3, 0xd0d5d6],
  SHAPE = ['rect', 'flare', 'steel', 'round'],
  HEDGE = [0x7fb866, 0x8cc272, 0x74ad6a];
/** Height of the crosshead: lower than planned where a walkway passes below its end. */
function slim(meta, p, hd, ux, uz) {
  let h = p.h;
  if (meta?.sky_clear?.length)
    for (let i = 0, n = Math.ceil(p.w); i <= n; i++) {
      const d = p.w * (i / n - 0.5),
        y = skyTop(meta, p.x + ux * d, p.z + uz * d, p.y1 - p.h, p.y1, hd);
      if (y < p.y1) h = Math.min(h, Math.max(Math.min(p.h, 1.15), p.y1 - y - 0.1));
    }
  return h;
}
/** One pier: crosshead(s), columns, bearings, feet, pipe, plate, posts and fence or hedge. */
export function drawPier(mb, out, p, lod, A) {
  const shape = SHAPE[p.s] || 'rect',
    steel = shape === 'steel',
    seed = hashN(Math.round(p.x), Math.round(p.z)),
    col = steel ? p.c : PIER[seed % 3],
    mat = steel ? M.PLAIN : M.CONCRETE,
    hd = p.d / 2,
    b0 = hd / 1.12,
    ux = Math.cos(p.yaw),
    uz = -Math.sin(p.yaw),
    two = p.legs.length > 1,
    x0 = -p.w / 2,
    x1 = p.w / 2,
    top = p.y1,
    h = slim(A?.meta, p, hd, ux, uz),
    cols = p.legs.map(([dx, dz, r, y, f, b]) => ({ d: dx * ux + dz * uz, r, y, f: f || 0, b: b || 0 }));
  local(mb, { x: p.x, y: 0, z: p.z, vx: 0, vz: 0, yaw: p.yaw }, () => {
    mb.setSeed(seed & 255).use(col, mat);
    const lower = p.u ? p.u.y1 : null;
    if (lod === 2) {
      mb.box(x0, top - h * 0.9, -hd, x1, top, hd, 'xXyzZ');
      if (lower !== null) mb.box(x0, lower - p.u.h, -hd, x1, lower, hd, 'xXyYzZ');
      for (const c of cols) mb.box(c.d - c.r, c.y - 1 - c.b, -b0 * 0.9, c.d + c.r, top - h * 0.9, b0 * 0.9, 'xXzZ');
      return;
    }
    const flare = shape === 'flare' ? 2.3 : 1.15,
      beam = (yt, ht) => {
        const k = Math.min(1.1, ht * 0.45),
          o = [
            [x0, yt],
            [x0, yt - ht + k],
          ];
        if (two)
          o.push(
            [Math.min(x0 + k * 0.8, cols[0].d), yt - ht],
            [Math.max(x1 - k * 0.8, cols[cols.length - 1].d), yt - ht],
          );
        else
          o.push(
            [Math.max(x0 + 0.1, cols[0].d - cols[0].r * flare), yt - ht],
            [Math.min(x1 - 0.1, cols[0].d + cols[0].r * flare), yt - ht],
          );
        o.push([x1, yt - ht + k], [x1, yt]);
        extrude(mb, o, -hd, hd);
      };
    beam(top, h);
    if (lower !== null) beam(lower, p.u.h);
    if (steel && !lod && !p.int)
      for (let x = x0 + 1.4; x < x1 - 1; x += 1.7)
        for (const s of [1, -1])
          mb.box(
            x - 0.05,
            top - h * 0.55,
            s > 0 ? hd : -hd - 0.09,
            x + 0.05,
            top - 0.06,
            s > 0 ? hd + 0.09 : -hd,
            s > 0 ? 'xXyYZ' : 'xXyYz',
          );
    cols.forEach((c, i) => {
      const wet = c.f & 4 && p.wl !== undefined,
        yb = c.y - (wet ? 2 : 1.1) - c.b,
        yt = top - h + (two ? 0.02 : 0),
        a = c.r,
        b = b0;
      mb.use(col, mat);
      if (shape === 'round') mb.cyl(c.d, yb, 0, two ? a : a * 0.98, yt - yb, lod ? 10 : two ? 18 : 20, { cap: false });
      else if (shape === 'flare' && !two) {
        const yk = Math.max(yb + 1, yt - Math.min(4.2, (yt - c.y) * 0.45));
        octa(mb, c.d, 0, a, b, 0.35, yb, yk);
        octa(mb, c.d, 0, a, b, 0.35, yk, yt, { a1: Math.min(a * 2.3, p.w / 2 - 0.15), b1: b });
      } else octa(mb, c.d, 0, a, b, steel ? 0.06 : 0.28, yb, yt);
      if (lod) return;
      const y = c.y,
        room = yt - y;
      if (wet) {
        mb.use(C.foot, M.CONCRETE);
        octa(mb, c.d, 0, a + 1.3, b + 1.3, 0.9, yb, p.wl + 0.7, { top: true });
      } else {
        const lo = Math.min(1.05, room * 0.4);
        /* step at 0.31: the lower rail of the fences in parks lies at 0.33 to 0.37 */ mb.use(C.foot, M.CONCRETE);
        octa(mb, c.d, 0, a + 0.42, b + 0.42, 0.42, y - 0.6, y + lo * 0.3, { top: true });
        octa(mb, c.d, 0, a + 0.24, b + 0.24, 0.34, y + lo * 0.3, y + lo, { a1: a + 0.02, b1: b + 0.02 });
        if (c.f & 1 && room > 3) {
          mb.use(C.yellow, M.PLAIN);
          for (let k = 0; k < 3; k++)
            octa(mb, c.d, 0, a + 0.035, b + 0.035, 0.3, y + 1.15 + k * 0.42, y + 1.35 + k * 0.42, { top: false });
        }
        for (const [bit, s] of [
          [16, 1],
          [32, -1],
        ])
          if (c.f & bit)
            for (const e of [-1, 1]) {
              const x = c.d + e * Math.max(0.2, a * 0.55),
                z = s * (b + 1.0);
              mb.use(C.yellow, M.PLAIN)
                .cyl(x, y - 0.3, z, 0.11, 1.2, 8)
                .use(0x3a4660, M.PLAIN)
                .cyl(x, y + 0.42, z, 0.135, 0.16, 8, { cap: false });
            } // posts that stop a car
        if (c.f & 8 && room > 1.6)
          for (const g of [0.62, 0.35, 0.12])
            if (apart(A, p, c.d, a + g + 0.7, b + g + 0.7)) {
              guard(mb, c.d, y, a + g, b + g, seed + i);
              break;
            }
      }
      const dry = wet ? p.wl + 0.75 : y + 0.1;
      if (i === 0 && room > 2.6) {
        mb.use(0x9aa8b5, M.PLAIN);
        const xf = c.d + a * 0.35,
          zf = b + 0.11,
          zo = Math.abs(hd + 0.2 - b - 0.42) < 0.03 ? hd + 0.14 : hd + 0.2;
        /* never flush with the foot */ mb.box(xf - 0.09, dry, zf - 0.09, xf + 0.09, top - h * 0.5, zo, 'xXyZ');
        if (!wet && room > 3.4) {
          const pz = shape === 'round' ? Math.max(a, b) : b;
          mb.use(C.white, M.PLAIN)
            .box(c.d - 0.29, y + 2.55, -pz - 0.045, c.d + 0.25, y + 2.95, -pz + 0.05, 'xXyYz')
            .use(0x2f6fd0, M.PLAIN)
            .box(c.d - 0.25, y + 2.59, -pz - 0.07, c.d - 0.09, y + 2.91, -pz - 0.03, 'xXyYz');
        }
      } // drain pipe, number plate
      out.block({
        x: p.x + ux * c.d,
        z: p.z + uz * c.d,
        yaw: p.yaw,
        w: 2 * a + 0.8,
        d: 2 * b + 0.8,
        y0: c.y - 1,
        y1: Math.min(c.y + 3, yt),
      });
    });
    if (lod) return;
    mb.use(0x8794a3, M.PLAIN);
    const bears = (B, yt) => {
      for (const [d, y] of B || [])
        if (y > yt + 0.02) mb.box(d - 0.42, yt - 0.02, -0.36, d + 0.42, y + 0.03, 0.36, 'xXzZ');
    };
    bears(p.b, top);
    if (lower !== null) bears(p.u.b, lower);
  });
}
/** Does a rectangle of half size w x d around a column keep clear of streets and of the wall that carries their edge? */
function apart(A, p, off, w, d) {
  if (!A) return true;
  const c = Math.cos(p.yaw),
    s = Math.sin(p.yaw),
    hit = (p.road ||= roadTest(
      A,
      {
        p: [
          [p.x - p.w, 0, p.z - p.w],
          [p.x + p.w, 0, p.z + p.w],
        ],
      },
      [],
    ));
  for (let i = 0; i <= 6; i++)
    for (const [x, z] of [
      [-w + (i * w) / 3, -d],
      [-w + (i * w) / 3, d],
      [-w, -d + (i * d) / 3],
      [w, -d + (i * d) / 3],
    ])
      if (hit(p.x + (off + x) * c + z * s, p.z - (off + x) * s + z * c, 0.5)) return false;
  return true;
}
/** What keeps people and cars off a foot on open ground: a clipped hedge in a kerb or a low mesh fence. a, b: half size inside. */
export function guard(mb, x, y, a, b, seed) {
  const W = a + 0.55,
    D = b + 0.55,
    ring = (i, o, y0, y1, f) => {
      mb.box(x - o[0], y0, -o[1], x + o[0], y1, -i[1], f)
        .box(x - o[0], y0, i[1], x + o[0], y1, o[1], f)
        .box(x - o[0], y0, -i[1], x - i[0], y1, i[1], f.replace(/[zZ]/g, ''))
        .box(x + i[0], y0, -i[1], x + o[0], y1, i[1], f.replace(/[zZ]/g, ''));
    };
  if (seed % 3) {
    mb.use(C.foot, M.CONCRETE);
    ring([W - 0.02, D - 0.02], [W + 0.1, D + 0.1], y - 0.4, y + 0.16, 'xXYzZ');
    mb.use(HEDGE[seed % 3], M.LEAVES);
    ring([a, b], [W - 0.03, D - 0.03], y - 0.2, y + 0.52 + (seed % 4) * 0.06, 'xXYzZ');
    return;
  }
  mb.use(0xe3e8ea, M.PLAIN);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      mb.box(x + sx * W - 0.05, y - 0.3, sz * D - 0.05, x + sx * W + 0.05, y + 1.12, sz * D + 0.05, 'xXYzZ');
  for (const h of [0.2, 0.62, 1.0]) {
    for (const s of [-1, 1]) {
      mb.box(x - W + 0.05, y + h, s * D - 0.025, x + W - 0.05, y + h + 0.06, s * D + 0.025, 'yYzZ');
      mb.box(x + s * W - 0.025, y + h, -D + 0.05, x + s * W + 0.025, y + h + 0.06, D - 0.05, 'xXyY');
    }
  }
}
const feet = new WeakMap(),
  beams = new WeakMap();
/** Underside of the lowest crosshead above (x, y, z), which often reaches out beyond its deck; Infinity where there is none. */
export function beamOver(meta, x, z, y, pad = 0.35) {
  if (!Array.isArray(meta?.piers)) return Infinity;
  let G = beams.get(meta);
  if (!G) {
    G = new Map();
    for (const p of meta.piers)
      if (p.h > 0 && p.w > 0)
        for (let r = p.w / 2 + 1, i = Math.floor((p.x - r) / 32); i <= Math.floor((p.x + r) / 32); i++)
          for (let j = Math.floor((p.z - r) / 32); j <= Math.floor((p.z + r) / 32); j++) {
            const k = i + ':' + j;
            (G.get(k) || G.set(k, []).get(k)).push(p);
          }
    beams.set(meta, G);
  }
  let low = Infinity;
  for (const p of G.get(Math.floor(x / 32) + ':' + Math.floor(z / 32)) || []) {
    const c = Math.cos(p.yaw),
      s = Math.sin(p.yaw),
      dx = x - p.x,
      dz = z - p.z;
    if (Math.abs(dx * c - dz * s) > p.w / 2 + pad || Math.abs(dx * s + dz * c) > Math.max(p.d || 0, 0.9) / 2 + pad)
      continue;
    for (const b of [p.u ? p.u.y1 - p.u.h : Infinity, p.y1 - p.h]) if (b > y) low = Math.min(low, b);
  }
  return low;
}
/** Is (x, z) within `pad` metres of a column of the piers of this tile? For trees, furniture and signs that must not stand in one. */
export function inPier(meta, x, z, pad = 0.4) {
  if (!Array.isArray(meta?.piers)) return false;
  let G = feet.get(meta);
  if (!G) {
    G = new Map();
    for (const p of meta.piers)
      for (const [dx, dz, r] of p.legs) {
        const a = p.x + dx,
          b = p.z + dz,
          k = Math.floor(a / 8) + ':' + Math.floor(b / 8);
        (G.get(k) || G.set(k, []).get(k)).push([a, b, r]);
      }
    feet.set(meta, G);
  }
  const i = Math.floor(x / 8),
    j = Math.floor(z / 8);
  for (let u = i - 1; u <= i + 1; u++)
    for (let v = j - 1; v <= j + 1; v++)
      for (const [a, b, r] of G.get(u + ':' + v) || []) if (Math.hypot(x - a, z - b) < r + pad) return true;
  return false;
}
