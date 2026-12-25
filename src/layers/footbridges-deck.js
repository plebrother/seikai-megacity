// Footbridges above the ground: looks of the nine designs, deck, columns, superstructure, lifts, ramps, signs, walkable surfaces.
import { M } from '../../core/matids.js';
import { ZONES as Z } from '../../core/constants.js';
import { triangulate } from '../../core/geo.js';
import { bridge } from '../../core/ground.js';
import { hash01 } from '../../core/rng.js';
import { plate } from '../props/signs3d.js';
import { DESIGNS, flights, gates, foldPlates, spiral, insetRing } from './footbridges-geom.js';
import {
  on,
  line,
  bar,
  sheet,
  rod,
  steps,
  ringWall,
  ringRail,
  sideRail,
  stair,
  textBoard,
  wordBoard,
  mix,
} from './footbridges-kit.js';

const STEEL = [0xa9cdb4, 0xa6cbe0, 0xbcd6c2, 0x9fc4d8, 0xe6dfc6, 0xc7d8df, 0xd9c7a2],
  pick = (a, h) => a[Math.min(a.length - 1, Math.floor(h * a.length))];
/** Colours and materials of one bridge. */
function lookOf(r) {
  const h = (k) => hash01(r.sd, k, 72),
    ds = DESIGNS[r.ds] || 'girder',
    poor = r.zn === Z.POOR || r.zn === Z.INDUSTRIAL || r.zn === Z.PORT || (r.int < 0.28 && h(9) < 0.5),
    old = poor ? 0.35 + 0.4 * h(1) : 0,
    L = {
      ds,
      poor,
      block: false,
      glass: 0xb5d8f2,
      cap: 0xe4e8ea,
      edge: 0xe7c95a,
      step: 0xcdd2d5,
      stepMat: M.CONCRETE,
      top: 0xd9dfe3,
      sideMat: M.PLAIN,
      roof: 0xdfe7ec,
      wall: 0xe9e7df,
      wallMat: M.CONCRETE,
      rail: 'bars',
      floor: pick([0xb77f6b, 0x8fae9a, 0xb9bdbf, 0xc9b28e], h(2)),
      floorMat: M.PAVING,
      soffit: 0xc6d0d6,
    };
  const steel = (c) => {
    const v = mix(c, 0xa2674a, old * 0.55);
    L.hex = v;
    L.side = mix(v, 0x6f8794, 0.12);
    L.soffit = mix(v, 0x7f909c, 0.35);
    L.main = v;
  };
  let rust = poor ? M.RUST : M.PLAIN;
  if (ds === 'girder') {
    steel(pick(STEEL, h(3)));
    L.hand = 1;
  } else if (ds === 'pony') {
    steel(pick([0x9fb7a4, 0xb7a78e, 0x8fa9b8], h(3)));
  } else if (ds === 'concrete') {
    steel(0x8fa0ad);
    L.rail = 'solid';
    L.main = L.side = poor ? 0xc2bfb5 : pick([0xdde0de, 0xe6dfd2, 0xd3dade], h(3));
    L.wall = L.main;
    L.wallMat = poor ? M.WALL_STAIN : h(4) < 0.4 ? M.TILE_SMALL : M.CONCRETE;
    L.sideMat = poor ? M.WALL_STAIN : M.CONCRETE;
    L.soffit = mix(L.main, 0x8b98a4, 0.25);
    L.block = true;
    rust = M.CONCRETE;
  } else if (ds === 'arch') {
    steel(pick([0xf4f3ee, 0xf0f2f2, 0x8fc1e0, 0xe98f6f, 0x8cc7b4], h(3)));
    L.hex = 0xe3e9ec;
    L.side = 0xdde3e6;
  } else if (ds === 'truss') {
    steel(pick([0xf1f3f3, 0x9cc3d8, 0xc9dcc4, 0xeadfc8], h(3)));
    L.roof = pick([0x8fb3c8, 0xc77e66, 0x9dbfa2, 0xdfe5e8], h(5));
  } else if (ds === 'cable') {
    steel(0xf4f5f2);
    L.rail = h(4) < 0.5 ? 'glass' : 'bars';
    L.floor = pick([0xc49a6c, 0xb9bdbf, 0xc9b28e], h(2));
    L.floorMat = h(2) < 0.34 ? M.WOOD : M.PAVING;
    L.side = 0xe2e6e6;
  } else if (ds === 'red') {
    L.hex = 0xd9553c;
    L.side = 0xb8452f;
    L.main = 0xcf4f38;
    L.soffit = 0x9a5a42;
    L.rail = 'wood';
    L.floor = 0xb98a5e;
    L.floorMat = M.WOOD;
    L.step = 0xc79a6c;
    L.edge = 0xa8794f;
    L.sideMat = M.WOOD;
    rust = M.WOOD;
  } else if (ds === 'glass') {
    steel(0xeef2f4);
    L.rail = 'glass';
    L.floor = 0xd9dcdc;
    L.main = 0xe4eaed;
    L.side = 0xdfe6ea;
    L.roof = 0xe9eef0;
  } else if (ds === 'cover') {
    steel(0x7f98a8);
    L.rail = 'tiled';
    L.wall = pick([0xd9e4dc, 0xe8dccb, 0xcfdde6], h(3));
    L.wallMat = M.TILE_SMALL;
    L.main = 0xd9dcda;
    L.side = 0xd3d6d4;
    L.sideMat = M.CONCRETE;
    L.soffit = 0xc3c9cb;
    L.roof = 0xd7dcda;
    L.floor = 0xc4a78f;
    L.block = true;
    rust = M.CONCRETE;
  }
  L.mainMat = L.sideMat === M.PLAIN ? rust : L.sideMat;
  if (r.k === 'ring' || r.k === 'cross') L.bars = 0.32;
  return L; // large bridges: wider spaced bars
}
const tris = (p, h) => {
  const R = h?.length
    ? bridge(
        p.map((q) => [q[0], q[1], 0]),
        h.map((q) => q.map((v) => [v[0], v[1], 0])),
      )
    : p;
  return triangulate(R).map((t) => t.map((q) => (typeof q === 'number' ? R[q] : q)));
};
const plane = (mb, T, y, up) => {
  for (const [a, b, c] of T) {
    const s = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0 === up,
      [p, q] = s ? [c, b] : [b, c];
    mb.tri([a[0], y, a[1]], [p[0], y, p[1]], [q[0], y, q[1]]);
  }
};

export function footbridge(r, lod, out) {
  const mb = out.mesh(),
    L = lookOf(r),
    G = gates(r),
    rings = [r.o, ...(r.h || [])],
    y = r.y,
    t = r.t,
    T = tris(r.o, r.h),
    roofed = L.ds === 'glass' || L.ds === 'cover';
  mb.setSeed(r.sd & 255);
  mb.push().translate(r.x, 0, r.z);
  // deck
  if (lod === 2) {
    mb.use(L.main, M.PLAIN);
    rings.forEach((p) => ringWall(mb, p, null, 0, 0, y - t, y + (roofed ? 0.3 : 0.95), 'o'));
    plane(mb, T, y + (roofed ? 0.3 : 0.95), true);
    plane(mb, T, y - t, false);
  } else {
    mb.use(L.floor, L.floorMat);
    plane(mb, T, y, true);
    const box = L.ds === 'concrete' || L.ds === 'cover';
    mb.use(box ? L.main : L.hex, box ? L.mainMat : M.PLAIN);
    rings.forEach((p) => ringWall(mb, p, null, 0, 0, y - 0.22, y, 'o'));
    if (lod) {
      mb.use(L.main, L.mainMat);
      const q = rings.map((p) => insetRing(p, 0.16));
      rings.forEach((p) => ringWall(mb, p, null, 0.16, 0.16, y - t, y - 0.22, 'o'));
      mb.use(L.soffit, M.PLAIN);
      plane(mb, tris(q[0], q.slice(1)), y - t, false);
      rings.forEach((p) => ringWall(mb, p, null, 0, 0.16, y - 0.22, y, 'b'));
    } else if (box) {
      const d = 0.3,
        q = rings.map((p) => insetRing(p, d));
      mb.use(L.main, L.mainMat);
      rings.forEach((p) => ringWall(mb, p, null, 0, d, y - 0.22, y, 'b'));
      rings.forEach((p) => ringWall(mb, p, null, d, d, y - t, y - 0.22, 'o'));
      mb.use(L.soffit, M.CONCRETE);
      plane(mb, tris(q[0], q.slice(1)), y - t, false);
    } else {
      mb.use(L.soffit, M.PLAIN);
      plane(mb, T, y - 0.22, false);
      mb.use(L.main, L.mainMat);
      rings.forEach((p) => {
        ringWall(mb, p, null, 0.15, 0.19, y - t + 0.05, y - 0.22, 'oi');
        ringWall(mb, p, null, 0.05, 0.33, y - t, y - t + 0.05, 'oitb');
      });
      for (const s of r.sp || [])
        span(mb, r, s, (l, w) => {
          for (const z of steps(0.6, l - 0.6, 1.5))
            for (const e of [-1, 1])
              mb.box(
                e * (w / 2 - 0.15),
                y - t + 0.05,
                z - 0.02,
                e * (w / 2 - 0.07),
                y - 0.22,
                z + 0.02,
                e > 0 ? 'XzZ' : 'xzZ',
              );
        });
    }
    rings.forEach((p, i) => ringRail(mb, p, G[i], y, L, lod));
  }
  for (const c of r.co || []) column(mb, c, y - t, L, lod);
  for (const s of r.sp || []) span(mb, r, s, (l, w) => upper(mb, r, L, l, w, lod));
  if (roofed) {
    const q = rings.map((p) => insetRing(p, -0.3)),
      h0 = y + 2.75,
      th = L.ds === 'cover' ? 0.26 : 0.14;
    mb.use(L.roof, L.ds === 'cover' ? M.CONCRETE : M.METAL_PANEL);
    const R = tris(q[0], q.slice(1));
    plane(mb, R, h0 + th, true);
    plane(mb, R, h0, false);
    q.forEach((p) => ringWall(mb, p, null, 0, 0, h0, h0 + th, 'o'));
    if (lod < 2) {
      rings.forEach((p, k) =>
        p.forEach((a, i) => {
          const b = p[(i + 1) % p.length],
            l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (l < 0.6) return;
          const I = insetRing(p, L.ds === 'cover' ? 0.32 : 0.24);
          mb.use(L.ds === 'cover' ? 0xcfd8d8 : L.hex, M.PLAIN);
          const n = Math.max(1, Math.round(l / (lod ? 6 : 3.2)));
          for (let j = 0; j < n; j++) {
            const f = j / n;
            if ((G[k]?.[i] || []).some(([u, v]) => f > u - 0.02 && f < v + 0.02)) continue;
            const a1 = I[i],
              b1 = I[(i + 1) % p.length];
            rod(
              mb,
              a1[0] + (b1[0] - a1[0]) * f,
              y - 0.02,
              h0 + 0.02,
              a1[1] + (b1[1] - a1[1]) * f,
              L.ds === 'cover' ? 0.11 : 0.06,
              lod ? 4 : 8,
            );
          }
        }),
      );
      if (!lod)
        for (const s of r.sp || [])
          span(mb, r, s, (l) => {
            mb.use(0xfff1cf, M.EMISSIVE, 90);
            for (const z of steps(1.2, l - 1.2, 3.4))
              mb.box(-0.5, h0 - 0.06, z - 0.09, 0.5, h0 - 0.02, z + 0.09, 'xXyzZ');
          });
    }
  }
  if (r.net && lod < 2) for (const s of r.sp || []) span(mb, r, s, (l, w) => nets(mb, l, w, y, L, lod));
  // ways up
  for (const s of r.st || []) on(mb, s[0], y, s[1], s[2], s[3], () => stair(mb, y - s[5], s[4], s[6] || 0, L, lod));
  for (const s of r.li || []) on(mb, s[0], 0, s[1], s[2], s[3], () => lift(mb, s[4], s[5], s[6], y, L, lod));
  for (const f of r.fr || []) folded(mb, f, y, L, lod);
  for (const s of r.sr || []) spiralRamp(mb, s, y, L, lod);
  if (lod === 0) signs(mb, r, L);
  mb.pop();
  if (lod === 0) use(r, T, G, rings, out, L);
  else if (lod === 1) lamps(r, out, L);
}
/** Runs fn(length, width) in the frame of a span: origin at its start on height 0, z along it, x to the left. */
function span(mb, r, [ax, az, bx, bz, w], fn) {
  const l = Math.hypot(bx - ax, bz - az);
  if (l > 1) on(mb, ax, 0, az, (bx - ax) / l, (bz - az) / l, () => fn(l, w));
}

function column(mb, [x, z, yg, half, ux, uz], y1, L, lod) {
  const H = y1 - yg;
  if (H < 0.4) return;
  on(mb, x, yg, z, ux, uz, () => {
    if (lod === 2) {
      mb.use(L.main, M.PLAIN).box(-0.35, -0.4, -0.35, 0.35, H, 0.35, 'xXzZ');
      return;
    }
    mb.use(L.main, L.mainMat);
    if (H > 1.2) mb.box(-0.36, H - 0.42, -half, 0.36, H + 0.03, half, 'xXyzZ');
    const top = H > 1.2 ? H - 0.42 : H + 0.03;
    if (L.block || L.ds === 'red' || lod) mb.box(-0.3, -0.5, -0.38, 0.3, top, 0.38, 'xXzZ');
    else mb.cyl(0, -0.5, 0, 0.3, top + 0.5, 16, { cap: false });
    if (lod) return;
    mb.use(0xc9cfd4, M.CONCRETE).box(-0.48, -0.5, -0.5, 0.48, 0.18, 0.5, 'xXYzZ');
    if (H < 2.5) return;
    for (let i = 0; i < 5; i++) {
      mb.use(i % 2 ? 0x46505e : 0xf2c33c, M.PLAIN);
      if (L.block || L.ds === 'red')
        mb.box(
          -0.32,
          0.75 + i * 0.16,
          -0.4,
          0.32,
          0.91 + i * 0.16,
          0.4,
          i === 0 ? 'xXyzZ' : i === 4 ? 'xXYzZ' : 'xXzZ',
        );
      else mb.cyl(0, 0.75 + i * 0.16, 0, 0.325, 0.16, 16, { cap: i === 4 });
    }
    mb.use(0xffa33a, M.EMISSIVE, 60);
    for (const s of [-1, 1]) mb.box(s * 0.33, 1.68, -0.05, s * 0.37, 1.8, 0.05, 'xXyYzZ');
  });
}
/** What rises above the deck: arch, truss, pylon. */
function upper(mb, r, L, l, w, lod) {
  const y = r.y,
    k = w / 2,
    s2 = [-1, 1],
    hex = L.main;
  if (L.ds === 'arch') {
    const n = lod === 2 ? 6 : lod ? 10 : 18,
      rise = Math.max(2.9, Math.min(7.5, l * 0.19)),
      P = Array.from({ length: n + 1 }, (_, i) => {
        const u = i / n;
        return [0.25 + (l - 0.5) * u, y - 0.1 + rise * 4 * u * (1 - u)];
      }),
      S = line(P);
    mb.use(hex, M.PLAIN);
    for (const s of s2) {
      const a = s * (k + 0.06),
        b = s * (k + 0.34);
      bar(mb, S, Math.min(a, b), Math.max(a, b), -0.16, 0.18, lod === 2 ? 'tblr' : 'tblr');
      if (lod < 2)
        mb.box(Math.min(a, b) - 0.02, y - r.t * 0.96, 0.05, Math.max(a, b) + 0.02, y + 0.1, l - 0.05, 'xXyYzZ');
      if (lod < 2) {
        mb.use(0xe8edf0, M.PLAIN);
        for (const z of steps(0, l, lod ? 4.5 : 2.2).slice(1, -1)) {
          const u = (z - 0.25) / (l - 0.5),
            h = rise * 4 * u * (1 - u) - 0.2;
          if (h > 0.5) rod(mb, s * (k + 0.2), y + 0.05, y + h, z, lod ? 0.05 : 0.028, 4);
        }
        mb.use(hex, M.PLAIN);
      }
    }
    if (rise > 3.4 && lod < 2)
      for (const z of steps(l * 0.32, l * 0.68, 3.4)) {
        const u = (z - 0.25) / (l - 0.5),
          h = y - 0.1 + rise * 4 * u * (1 - u);
        if (h > y + 2.95) mb.box(-k - 0.1, h - 0.12, z - 0.1, k + 0.1, h + 0.12, z + 0.1, 'yYzZ');
      }
    return;
  }
  if (L.ds === 'truss' || L.ds === 'pony') {
    const hi = L.ds === 'truss' ? 2.75 : 1.55,
      n = Math.max(3, Math.round(l / (hi > 2 ? 2.6 : 2))),
      q = l / n,
      m = lod ? 0.16 : 0.13;
    mb.use(hex, L.mainMat);
    for (const s of s2) {
      const x0 = s > 0 ? k + 0.03 : -k - 0.03 - m,
        x1 = x0 + m;
      if (lod === 2) {
        if (hi > 2)
          for (let i = 0; i <= n; i += 2) mb.box(x0, y + 0.95, i * q - 0.12, x1, y + hi, i * q + 0.12, 'xXzZ');
        continue;
      }
      mb.box(x0, y - r.t * 0.9, 0.04, x1, y - 0.02, l - 0.04, 'xXyYzZ').box(
        x0,
        y + hi - 0.16,
        0.04,
        x1,
        y + hi,
        l - 0.04,
        'xXyYzZ',
      );
      const c = (x0 + x1) / 2;
      for (let i = 0; i <= n; i++) {
        const z = Math.max(0.14, Math.min(l - 0.14, i * q));
        mb.box(x0 + 0.02, y - 0.02, z - 0.06, x1 - 0.02, y + hi - 0.16, z + 0.06, 'xXzZ');
        if (i < n) {
          const up = i < n / 2;
          mb.beam(
            [c, up ? y + 0.02 : y + hi - 0.2, i * q + 0.1],
            [c, up ? y + hi - 0.2 : y + 0.02, (i + 1) * q - 0.1],
            0.07,
            0.07,
            false,
          );
        }
      }
    }
    if (hi > 2) {
      const R = [
          [-k - 0.55, 2.78],
          [-k * 0.55, 3.12],
          [0, 3.22],
          [k * 0.55, 3.12],
          [k + 0.55, 2.78],
        ],
        e = 0.25;
      mb.use(L.roof, M.ROOF_METAL);
      for (let i = 1; i < R.length; i++) {
        const [a, b] = [R[i - 1], R[i]];
        mb.quad([a[0], y + a[1], l + e], [b[0], y + b[1], l + e], [b[0], y + b[1], -e], [a[0], y + a[1], -e]);
        if (lod < 2)
          mb.quad(
            [a[0], y + a[1] - 0.07, -e],
            [b[0], y + b[1] - 0.07, -e],
            [b[0], y + b[1] - 0.07, l + e],
            [a[0], y + a[1] - 0.07, l + e],
          );
      }
      if (lod < 2) {
        mb.use(mix(L.roof, 0xffffff, 0.35), M.PLAIN);
        for (let i = 1; i < R.length; i++) {
          const [a, b] = [R[i - 1], R[i]];
          for (const [z, f] of [
            [l + e, 1],
            [-e, 0],
          ]) {
            const A = [a[0], y + a[1] - 0.07, z],
              B = [b[0], y + b[1] - 0.07, z],
              C = [b[0], y + b[1], z],
              D = [a[0], y + a[1], z];
            f ? mb.quad(A, B, C, D) : mb.quad(B, A, D, C);
          }
        }
        for (const s of s2) {
          const x = s * (k + 0.55);
          s > 0
            ? mb.quad([x, y + 2.71, l + e], [x, y + 2.71, -e], [x, y + 2.78, -e], [x, y + 2.78, l + e])
            : mb.quad([x, y + 2.71, -e], [x, y + 2.71, l + e], [x, y + 2.78, l + e], [x, y + 2.78, -e]);
        }
        if (!lod) {
          mb.use(hex, M.PLAIN);
          for (let i = 0; i <= n; i++) {
            const z = Math.max(0.14, Math.min(l - 0.14, i * q));
            mb.box(-k - 0.05, y + hi - 0.13, z - 0.05, k + 0.05, y + hi - 0.03, z + 0.05, 'yYzZ');
          }
          mb.use(0xfff1cf, M.EMISSIVE, 90);
          for (let i = 0; i < n; i++)
            mb.box(-0.07, y + hi - 0.02, (i + 0.2) * q, 0.07, y + hi + 0.05, (i + 0.8) * q, 'xXyzZ');
        }
      }
    }
    return;
  }
  if (L.ds === 'cable') {
    const end = hash01(r.sd, 31) < 0.5,
      z0 = end ? 0.4 : l - 0.4,
      d = end ? 1 : -1,
      H = Math.max(6, l * 0.42),
      one = hash01(r.sd, 32) < 0.4;
    mb.use(hex, M.PLAIN);
    const legs = one
      ? [
          [-1, 0.18],
          [1, 0.18],
        ]
      : [
          [-1, 0.9],
          [1, 0.9],
        ];
    for (const [s, f] of legs) mb.beam([s * (k + 0.24), y - r.t, z0], [s * (k + 0.24) * f, y + H, z0], 0.3, 0.3, true);
    if (!one) mb.box(-k - 0.05, y + H * 0.8, z0 - 0.12, k + 0.05, y + H * 0.8 + 0.3, z0 + 0.12, 'yYzZ');
    mb.box(-k - 0.4, y - r.t - 0.02, z0 - 0.22, k + 0.4, y - r.t + 0.24, z0 + 0.22, 'xXyYzZ');
    if (lod === 2) return;
    mb.use(0xe9eef2, M.PLAIN);
    const m = lod ? 3 : 6;
    for (const s of s2)
      for (let i = 1; i <= m; i++) {
        const u = i / (m + 0.35),
          f = 1 - 0.1 * (m - i),
          a = [s * (k + 0.24) * (1 + (legs[0][1] - 1) * f), y + H * f, z0 + d * 0.1];
        mb.beam(a, [s * (k + 0.09), y + 0.03, z0 + d * (l - 0.8) * u], lod ? 0.07 : 0.04, lod ? 0.07 : 0.04, false);
      }
    if (!lod)
      for (const s of s2)
        for (let i = 1; i <= m; i++) {
          const u = i / (m + 0.35);
          mb.use(hex, M.PLAIN).box(
            s > 0 ? k - 0.02 : -k - 0.17,
            y - 0.16,
            z0 + d * (l - 0.8) * u - 0.1,
            s > 0 ? k + 0.17 : -k + 0.02,
            y + 0.06,
            z0 + d * (l - 0.8) * u + 0.1,
            s > 0 ? 'XyYzZ' : 'xyYzZ',
          );
        }
    return;
  }
}
/** High fences above a railway or expressway. */
function nets(mb, l, w, y, L, lod) {
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - 0.27);
    mb.use(0xdfe8e6, M.MESH);
    sheet(
      mb,
      line([
        [0.1, y],
        [l - 0.1, y],
      ]),
      x,
      0.1,
      2.35,
    );
    mb.use(L.hex, M.PLAIN).box(x - 0.03, y + 2.35, 0.1, x + 0.03, y + 2.41, l - 0.1, 'xXyYzZ');
    if (!lod)
      for (const z of steps(0.13, l - 0.13, 2))
        mb.box(x - 0.025, y - 0.01, z - 0.025, x + 0.025, y + 2.35, z + 0.025, 'xXzZ');
  }
}

function lift(mb, w, d, yg, y, L, lod) {
  const k = w / 2,
    h = y + 3.1;
  if (lod === 2) {
    mb.use(0xb5d3e6, M.PLAIN).box(-k, yg - 0.3, 0.12, k, h, d, 'xXYzZ');
    return;
  }
  const g = L.ds === 'concrete' || L.ds === 'cover' ? 0xdfe3e3 : L.hex;
  mb.use(0xb5d8f2, M.GLASS).box(-k + 0.08, yg + 0.3, 0.2, k - 0.08, h - 0.3, d - 0.08, 'xXzZ');
  mb.use(0xd3d8da, M.CONCRETE).box(-k - 0.03, yg - 0.45, 0.13, k + 0.03, yg + 0.3, d + 0.03, 'xXYzZ');
  mb.use(g, M.METAL_PANEL).box(-k - 0.12, h - 0.3, 0.05, k + 0.12, h, d + 0.12, 'xXyYzZ');
  mb.use(g, M.PLAIN);
  for (const x of [-k, k - 0.14])
    for (const z of [0.13, d - 0.14]) mb.box(x, yg + 0.3, z, x + 0.14, h - 0.3, z + 0.14, 'xXzZ');
  if (lod) return;
  for (let v = yg + 2.9; v < h - 0.6; v += 1.6) mb.box(-k + 0.05, v, 0.17, k - 0.05, v + 0.09, d - 0.05, 'xXyYzZ');
  mb.box(-Math.min(0.75, k - 0.2), y - 0.2, -0.05, Math.min(0.75, k - 0.2), y + 0.02, 0.2, 'xXyYZ');
  for (const [y0, z, f] of [
    [yg + 0.03, d, 1],
    [y + 0.04, 0.2, -1],
  ]) {
    const a = Math.min(0.62, k - 0.3);
    mb.use(0x8fa3b3, M.PLAIN).box(-a - 0.08, y0, z, a + 0.08, y0 + 2.2, z + f * 0.09, 'xXYzZ');
    mb.use(0xdfe6ea, M.METAL_PANEL)
      .box(-a, y0, z + f * 0.09, -0.012, y0 + 2.1, z + f * 0.115, 'xXYzZ')
      .box(0.012, y0, z + f * 0.09, a, y0 + 2.1, z + f * 0.115, 'xXYzZ');
    mb.use(0x4f8fd0, M.EMISSIVE, 120);
    mb.box(-0.2, y0 + 2.3, z, 0.2, y0 + 2.62, z + f * 0.07, 'xXyYzZ');
  }
}
/** Slab with railings along sections. open: ends that stay open. */
function rampSlab(mb, S, w, L, lod, sides = [1, -1]) {
  const k = w / 2;
  if (lod === 2) {
    mb.use(L.side, M.PLAIN);
    bar(mb, S, -k, k, -0.28, 0.7, 'tblr');
    return;
  }
  mb.use(L.floor, L.floorMat === M.WOOD ? M.PAVING : L.floorMat);
  bar(mb, S, -k, k, -0.26, 0, 't');
  mb.use(L.side, L.sideMat);
  bar(mb, S, -k, k, -0.26, 0, 'blrse');
  for (const s of sides) {
    const x0 = s > 0 ? k - 0.12 : -k + 0.03,
      x1 = x0 + 0.09,
      c = (x0 + x1) / 2;
    mb.use(L.hex, M.PLAIN);
    bar(mb, S, x0, x1, 1.05, 1.11, 'tblrse');
    if (lod) {
      mb.use(L.hex, M.MESH);
      sheet(mb, S, c, 0.05, 1.05);
      continue;
    }
    bar(mb, S, x0, x1, -0.01, 0.07, 'tlrse');
    for (let i = 1; i < S.length; i++) {
      const a = S[i - 1],
        b = S[i],
        l = Math.hypot(b.x - a.x, b.z - a.z),
        n = Math.max(1, Math.round(l / 0.21));
      for (let j = i === 1 ? 0 : 1; j <= n; j++) {
        const f = j / n,
          X = a.x + (b.x - a.x) * f + (a.lx + (b.lx - a.lx) * f) * c,
          Q = a.z + (b.z - a.z) * f + (a.lz + (b.lz - a.lz) * f) * c,
          Y = a.y + (b.y - a.y) * f;
        rod(mb, X, Y + 0.05, Y + 1.07, Q, j % 9 === 0 ? 0.03 : 0.012, j % 9 === 0 ? 4 : 3);
      }
    }
  }
}
function folded(mb, f, y, L, lod) {
  const P = foldPlates(f, y),
    w = f[7],
    low = f[9];
  P.forEach(([x0, z0, y0, x1, z1, y1, , kind], i) => {
    const l = Math.hypot(x1 - x0, z1 - z0),
      dx = (x1 - x0) / l,
      dz = (z1 - z0) / l;
    if (kind) {
      on(mb, x0, 0, z0, dx, dz, () => {
        mb.use(L.floor, L.floorMat === M.WOOD ? M.PAVING : L.floorMat).box(-w / 2, y0 - 0.26, 0, w / 2, y0, l, 'Y');
        mb.use(L.side, L.sideMat).box(-w / 2, y0 - 0.26, 0, w / 2, y0, l, 'xXyzZ');
        const Q = P[i - 1],
          out1 = (Q[3] - Q[0]) * dz - (Q[4] - Q[1]) * dx > 0 ? 1 : -1;
        if (lod === 2) return;
        const x = out1 * (w / 2 - 0.08);
        mb.use(L.hex, lod ? M.MESH : M.PLAIN);
        const S = line([
          [0.03, y0],
          [l - 0.03, y0],
        ]);
        if (lod) sheet(mb, S, x, 0.05, 1.05);
        else {
          bar(mb, S, x - 0.045, x + 0.045, 1.05, 1.11);
          for (const z of steps(0.08, l - 0.08, 0.21)) rod(mb, x, y0 - 0.01, y0 + 1.07, z, 0.013, 3);
        }
        for (const z of [0.08, l - 0.08]) {
          mb.use(L.hex, M.PLAIN).box(-w / 2 + 0.05, y0 + 1.05, z - 0.045, w / 2 - 0.05, y0 + 1.11, z + 0.045, 'xXyYzZ');
          if (!lod)
            for (const v of steps(-w / 2 + 0.1, w / 2 - 0.1, 0.21)) rod(mb, v, y0 - 0.01, y0 + 1.07, z, 0.013, 3);
        }
        if (y0 - low > 1.2)
          for (const z of [w / 2, l - w / 2])
            mb.use(L.side, L.sideMat).box(-0.18, low - 0.9, z - 0.18, 0.18, y0 - 0.24, z + 0.18, 'xXzZ');
      });
      return;
    }
    const S = [
      [0, y0],
      [l, y1],
    ].map(([u, v]) => ({ x: x0 + dx * u, y: v, z: z0 + dz * u, lx: dz, lz: -dx }));
    rampSlab(mb, S, w, L, lod);
    mb.use(L.side, L.sideMat);
    if (lod < 2)
      for (const u of steps(5, l - 5, 7)) {
        const v = y0 + ((y1 - y0) * u) / l;
        if (v - low > 1)
          on(mb, x0 + dx * u, 0, z0 + dz * u, dx, dz, () =>
            mb.box(-0.5, low - 0.9, -0.16, 0.5, v - 0.23, 0.16, 'xXzZ'),
          );
      }
  });
}
function spiralRamp(mb, s, y, L, lod) {
  const G = spiral(s, y),
    n = Math.max(8, Math.round((G.A / (2 * Math.PI)) * (lod === 2 ? 10 : lod ? 18 : 32))),
    S = Array.from({ length: n + 1 }, (_, i) => {
      const p = G.at(i / n),
        o = -G.turn;
      return { x: p[0], y: p[1], z: p[2], lx: -p[3] * o, lz: -p[4] * o };
    });
  rampSlab(mb, S, G.w, L, lod);
  mb.use(L.side, L.sideMat).cyl(G.cx, G.yg - 0.6, G.cz, 0.42, y - G.yg + 0.5, lod ? 8 : 18, { cap: true });
  if (lod === 2) return;
  const turns = G.A / (2 * Math.PI);
  for (let q = 0.06; q < 1; q += 0.25 / turns) {
    const p = G.at(q);
    if (p[1] - G.yg > 1.2)
      mb.beam(
        [G.cx + p[3] * 0.3, p[1] - 0.75, G.cz + p[4] * 0.3],
        [G.cx + p[3] * (G.r + 0.8), p[1] - 0.33, G.cz + p[4] * (G.r + 0.8)],
        0.22,
        0.26,
        true,
      );
  }
}
/** Name, height limit, warning stripes, school banner on both sides of every span over a road; lamps. */
function signs(mb, r, L) {
  const y = r.y,
    off = { arch: 0.42, truss: 0.24, pony: 0.24, cable: 0.25 }[L.ds] ?? 0.05,
    limit = r.c >= 4.7 && r.c < 5.3 ? 'h47' : '';
  for (const s of r.sp || []) {
    if (!s[5]) continue;
    span(mb, r, s, (l, w) => {
      for (const e of [1, -1]) {
        mb.push()
          .translate(e * (w / 2 + off), 0, l / 2)
          .rotateY((e * Math.PI) / 2);
        const c = 0.075,
          cy = L.ds === 'glass' || L.rail === 'solid' || L.rail === 'tiled' ? y + 0.5 : y + 0.55;
        let x = 0;
        if (r.nm) x = textBoard(mb, r.nm, 0, cy, 0.5, c, L.ds === 'red' ? 4 : L.poor ? 1 : 0) / 2;
        if (l > 13) {
          if (limit) {
            const u = -Math.max(x + 1.4, l * 0.28);
            mb.use(0xf4f6f5, M.PLAIN).box(u - 0.52, cy - 0.52, c - 0.07, u + 0.52, cy + 0.52, c, 'xXyYzZ');
            plate(mb, limit, u, cy, 0.94, c + 0.025, false);
          }
          if (r.why === 'school' && l > 15) wordBoard(mb, '学校区域', Math.max(x + 1.6, l * 0.3), cy, 2.4, c);
          else if (hash01(r.sd, 41) < 0.4 && l > 15) wordBoard(mb, '慢行 SLOW', Math.max(x + 1.6, l * 0.3), cy, 2.4, c);
        }
        if (r.c < 5.3) {
          const n = Math.floor((l - 0.4) / 0.5);
          for (let i = 0; i < n; i++) {
            const a = -l / 2 + 0.2 + i * 0.5;
            mb.use(i % 2 ? 0x46505e : 0xf2c33c, M.PLAIN).quad(
              [a, y - r.t - 0.03, 0.035],
              [a + 0.5, y - r.t - 0.03, 0.035],
              [a + 0.5, y - r.t + 0.17, 0.035],
              [a, y - r.t + 0.17, 0.035],
            );
          }
          mb.use(0x59636f, M.PLAIN).box(
            -l / 2 + 0.2,
            y - r.t - 0.03,
            -0.12 - off,
            -l / 2 + 0.2 + n * 0.5,
            y - r.t + 0.17,
            0.034,
            'xXyYz',
          );
        }
        mb.pop();
      }
    });
  }
  for (const [x, z] of lampSpots(r, L)) {
    mb.use(L.top, M.PLAIN);
    rod(mb, x, y - 0.02, y + 2.9, z, 0.035, 6);
    mb.use(0xe4e9ec, M.PLAIN).cyl(x, y + 3.02, z, 0.17, 0.07, 10, { cap: true, capBottom: true });
    mb.use(0xfff0cc, M.EMISSIVE, 120).cyl(x, y + 2.86, z, 0.11, 0.16, 8, { cap: false, capBottom: true });
  }
}
/** Lamps stand in the corners of the deck, away from stairs. */
function lampSpots(r, L) {
  if (['truss', 'glass', 'cover'].includes(L.ds)) return [];
  const p = insetRing(r.o, 0.3),
    o = [];
  for (const q of p) {
    if (o.some((a) => Math.hypot(a[0] - q[0], a[1] - q[1]) < 9)) continue;
    if (
      [...(r.st || []), ...(r.li || []), ...(r.fr || []), ...(r.sr || [])].some((s) => {
        const u = (q[0] - s[0]) * s[2] + (q[1] - s[1]) * s[3],
          v = Math.abs((q[0] - s[0]) * s[3] - (q[1] - s[1]) * s[2]);
        return Math.abs(u) < 0.6 && v < 1.02;
      })
    )
      continue;
    o.push(q);
    if (o.length > 5) break;
  }
  return o;
}
function lamps(r, out, L) {
  const d = [];
  for (const [x, z] of lampSpots(r, L)) d.push(+(r.x + x).toFixed(2), +(r.y + 2.9).toFixed(2), +(r.z + z).toFixed(2));
  if (d.length) out.extra('lamps', { d });
}

/** Walkable surfaces and solid parts. */
function use(r, T, G, rings, out, L) {
  const W = (p, y) => [r.x + p[0], y, r.z + p[1]],
    box = (x, z, dx, dz, w, d, y0, y1) => out.block({ x: r.x + x, z: r.z + z, yaw: Math.atan2(dx, dz), w, d, y0, y1 });
  lamps(r, out, L);
  for (const t of T) out.walk(t.map((p) => W(p, r.y)));
  rings.forEach((p, i) =>
    p.forEach((a, k) => {
      const b = p[(k + 1) % p.length],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 0.3) return;
      const dx = (b[0] - a[0]) / l,
        dz = (b[1] - a[1]) / l;
      let s = 0;
      for (const [u, v] of [...(G[i][k] || []), [1, 1]]) {
        if ((u - s) * l > 0.2) {
          const m = ((s + u) / 2) * l;
          box(a[0] + dx * m - dz * 0.1, a[1] + dz * m + dx * 0.1, dx, dz, 0.12, (u - s) * l, r.y - 0.2, r.y + 1.1);
        }
        s = Math.max(s, v);
      }
    }),
  );
  for (const c of r.co || []) box(c[0], c[1], c[4], c[5], 0.8, 0.8, c[2] - 0.3, r.y - r.t);
  for (const [x, z, dx, dz, w, d, yg] of r.li || [])
    box(x + dx * (d / 2 + 0.1), z + dz * (d / 2 + 0.1), dx, dz, w, d - 0.1, yg - 0.3, r.y + 3.1);
  for (const [x, z, dx, dz, w, yb] of r.st || []) {
    const F = flights(r.y - yb);
    for (const [z0, y0, z1, y1, m] of F.parts) {
      const q = (u, v, y) => [r.x + x + dx * u + dz * v, y, r.z + z + dz * u - dx * v],
        a = m ? y0 + F.r / 2 : y0,
        b = m ? y1 - F.r / 2 : y1;
      if (z1 - z0 < 0.05) continue;
      out.walk([
        q(z0, -w / 2 + 0.1, r.y - a),
        q(z1, -w / 2 + 0.1, r.y - b),
        q(z1, w / 2 - 0.1, r.y - b),
        q(z0, w / 2 - 0.1, r.y - a),
      ]);
      const n = Math.max(1, Math.round((z1 - z0) / 1.5));
      for (let i = 0; i < n; i++) {
        const u0 = z0 + ((z1 - z0) * i) / n,
          u1 = z0 + ((z1 - z0) * (i + 1)) / n,
          low = r.y - (y0 + ((y1 - y0) * (i + 1)) / n),
          hi = r.y - (y0 + ((y1 - y0) * i) / n),
          c = (u0 + u1) / 2;
        if (low - 0.45 > yb && low - 0.45 < yb + 2.1)
          box(x + dx * c, z + dz * c, dx, dz, w, u1 - u0, yb - 0.3, low - 0.45);
        for (const v of [-1, 1])
          box(
            x + dx * c + dz * v * (w / 2 - 0.05),
            z + dz * c - dx * v * (w / 2 - 0.05),
            dx,
            dz,
            0.1,
            u1 - u0,
            low - 0.2,
            hi + 1.1,
          );
      }
    }
  }
  for (const f of r.fr || [])
    for (const [x0, z0, y0, x1, z1, y1, w] of foldPlates(f, r.y)) {
      const l = Math.hypot(x1 - x0, z1 - z0),
        nx = ((z1 - z0) / l) * (w / 2 - 0.1),
        nz = (-(x1 - x0) / l) * (w / 2 - 0.1);
      out.walk([
        [r.x + x0 - nx, y0, r.z + z0 - nz],
        [r.x + x1 - nx, y1, r.z + z1 - nz],
        [r.x + x1 + nx, y1, r.z + z1 + nz],
        [r.x + x0 + nx, y0, r.z + z0 + nz],
      ]);
    }
  for (const s of r.sr || []) {
    const g = spiral(s, r.y),
      n = Math.round((g.A / (2 * Math.PI)) * 24),
      k = g.w / 2 - 0.1,
      P = (q, o) => {
        const p = g.at(q);
        return [r.x + p[0] + p[3] * o, p[1], r.z + p[2] + p[4] * o];
      };
    for (let i = 0; i < n; i++) out.walk([P(i / n, -k), P((i + 1) / n, -k), P((i + 1) / n, k), P(i / n, k)]);
    box(g.cx, g.cz, 1, 0, 0.8, 0.8, g.yg - 0.3, r.y);
  }
}
