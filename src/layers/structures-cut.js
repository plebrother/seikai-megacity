// Tunnels (portal, lit tube, ventilation building) and underpasses (trench walls, coping over the terrain cut, railings).
import { ROADS as R } from '../../core/constants.js';
import { inPoly } from '../../core/geo.js';
import { len3 } from '../../core/ribbon.js';
import { M } from '../../core/matids.js';
import { hash01 } from '../../core/rng.js';
import {
  C,
  clamp,
  at,
  cut,
  sweep,
  bar,
  cap,
  local,
  frame,
  mirror,
  runs,
  sane,
  styleHash,
  roadTest,
  WILD,
  isFast,
  grass,
  levelled,
  isBox,
  bore,
  WALL,
  ROOF,
} from './structures-util.js';
import { hillWall } from './structures-earth.js';
import { nodeRing, sideFrame } from './structures-viaduct.js';

// ------------------------------------------------------------------------------------------------ tunnel
/** The same seen from a node, whose arm may belong to a tunnel of another tile. */
const armBox = (A, n, a) => {
  const e = A.byId.get(a.e);
  return e ? isBox(e) : a.cls >= R.TRUNK && (Number.isFinite(a.lvl) ? a.lvl < 0 : n.arms.some((k) => k.st === 'U'));
};
const armBore = (A, n, a) =>
  bore({ hL: a.w / 2 + a.swL, hR: a.w / 2 + a.swR, swL: a.swL, swR: a.swR, cls: a.cls }, armBox(A, n, a));
/** Arch line from the left foot over the crown to the right foot: [[d, y]...]. */
function vault(b, n, g = 0) {
  const c = (b.l - b.r) / 2,
    h = (b.l + b.r) / 2 + g,
    o = [[c + h, 0]];
  if (b.box)
    return [
      [b.l + g, 0],
      [b.l + g, b.top + g],
      [-b.r - g, b.top + g],
      [-b.r - g, 0],
    ];
  for (let i = 0; i <= n; i++) {
    const a = (Math.PI * i) / n;
    o.push([c + Math.cos(a) * h, b.y + Math.sin(a) * (b.top - b.y + g)]);
  }
  o.push([c - h, 0]);
  return o;
}

export function tunnel(t, A, e, out, lod) {
  const f = frame(e);
  if (!f) return;
  const mb = out.mesh(),
    b = bore(e);
  lining(mb, f, e, b, lod);
  shell(mb, A, f, e, b, lod);
}
/** Outside of the tube along its whole length. The hill hides it; where the ground is lower than the crown it shows as a cut-and-cover gallery with a planted
 *  roof. Nothing is tested here, because the terrain at the far end of a long tunnel belongs to other tiles. */
function shell(mb, A, f, e, b, lod) {
  const g = cut(f, 0, f.L, lod ? 30 : 15),
    xl = b.l + WALL,
    xr = b.r + WALL,
    top = b.top + ROOF,
    k = b.box ? 0.15 : 0.9,
    side = (s, d) => {
      const q = at(f, s),
        h = A.ground(q.x + q.vx * d, q.z + q.vz * d);
      return h.sure ? h.y - q.y : NaN;
    },
    stone = !b.box && styleHash(e, 23) % 3 === 0;
  const lo = g.s.map((s) =>
      Math.min(-1.5, ...[side(s, xl + 1), side(s, -xr - 1)].map((v) => (Number.isFinite(v) ? v - 1.2 : -16))),
    ),
    c = at(f, f.L / 2);
  mb.use(stone ? 0xc4bfb0 : C.concrete, stone ? M.TATAMI_STONE : M.WALL_STAIN);
  sweep(mb, g, (i) => [
    [-xr, lo[i]],
    [-xr, top - k],
  ]);
  sweep(mb, g, (i) => [
    [xl, top - k],
    [xl, lo[i]],
  ]);
  mb.use(C.parapet, M.CONCRETE);
  sweep(mb, g, [
    [-xr, top - k],
    [-xr + k, top],
  ]);
  sweep(mb, g, [
    [xl - k, top],
    [xl, top - k],
  ]);
  mb.use(...(b.box ? [C.soffit, M.CONCRETE] : [grass(A, c.x, c.z), M.GRASS]));
  sweep(mb, g, [
    [-xr + k, top],
    [xl - k, top],
  ]);
  if (lod === 2) return;
  if (A.holes.length) {
    mb.use(grass(A, c.x, c.z), M.GRASS); // where the ground climbs over the roof the cut-out ends in the slope: turf at the height of the ground closes it
    const D = [xl - 0.05, xl - k, xl / 2, 0, -xr / 2, k - xr, 0.05 - xr],
      lowY = [top - k - 0.1, top - 0.3, top - 0.3, top - 0.3, top - 0.3, top - 0.3, top - k - 0.1],
      up = (s, i) => {
        const q = at(f, s),
          x = q.x + q.vx * D[i],
          z = q.z + q.vz * D[i];
        return Math.max(lowY[i], A.inside(x, z) ? Math.min(A.height(x, z) - q.y - 0.16, top + 9) : -99);
      };
    const cutAt = (s) =>
      [-0.8, 0, 0.8].some((v) => {
        const q = at(f, clamp(s + v * 2, 0, f.L));
        return A.holes.some((H) =>
          [-0.8, 0, 0.8].some((w) =>
            inPoly(H, q.x + q.vx * w * (w > 0 ? b.l : b.r), q.z + q.vz * w * (w > 0 ? b.l : b.r)),
          ),
        );
      });
    for (const [s0, s1] of runs(f.L, 1.5, (s) => cutAt(s) && D.some((_, i) => up(s, i) > lowY[i] + 0.1))) {
      const g2 = cut(f, Math.max(0, s0 - 0.5), Math.min(f.L, s1 + 0.5), 1.5),
        Y = g2.s.map((s) => D.map((d, i) => [d, up(s, i)]).reverse());
      sweep(mb, g2, (i) => Y[i]);
    }
  }
  for (const sg of [1, -1]) {
    const x = sg > 0 ? xl : xr,
      open = (v) => (s) => side(s, sg * (x + 1)) < v;
    mb.use(C.parapet, M.CONCRETE);
    for (const [s0, s1] of runs(f.L, 5, open(top - 0.6), 5)) {
      const d = sg * (x - k + 0.12);
      const g2 = cut(f, s0, s1),
        q = [
          [d - 0.18, top - 0.45],
          [d - 0.18, top + 0.34],
          [d + 0.18, top + 0.34],
          [d + 0.18, top - 0.45],
        ];
      bar(mb, g2, d - 0.18, d + 0.18, top - 0.45, top + 0.34, 'lrt');
      if (s0 > 0.3) cap(mb, g2, 0, q, -1);
      if (s1 < f.L - 0.3) cap(mb, g2, g2.p.length - 1, q, 1);
    } // open where a portal or the next tube follows
    if (!lod && !b.box)
      for (const [s0, s1] of runs(f.L, 5, open(0.6), 10)) {
        const n = Math.max(1, Math.round((s1 - s0) / 5)),
          w = (s1 - s0) / n;
        for (let i = 0; i < n; i++)
          local(mb, at(f, s0 + (i + 0.5) * w), () => {
            const box = (o, y0, y1, z0, z1) =>
              mb.box(sg > 0 ? x : -x - o, y0, z0, sg > 0 ? x + o : -x, y1, z1, sg > 0 ? 'XyYzZ' : 'xyYzZ'); // buttresses and lights
            mb.use(C.parapet, M.CONCRETE);
            box(0.3, -1, top - k - 0.25, w / 2 - 0.38, w / 2 + 0.38);
            box(0.1, 1.9, 3.5, -w * 0.27, w * 0.27);
            mb.use(C.glass, M.GLASS);
            box(0.14, 2.05, 3.35, -w * 0.27 + 0.15, w * 0.27 - 0.15);
          });
      }
  }
}
/** Terrain cut-outs of an edge for the generator (t.meta.holes): convex pieces [[x, z]...]. Tunnels: wherever the ground would stand inside the tube; the pieces
 *  stay within the shell, so nothing has to cover their rim. Trenches, bridges and viaducts: wherever the ground is not below the road; the coping of the
 *  walls beside the road covers the rim. height(x, z) = terrain. */
export function cutHoles(edge, height) {
  const e = sane(edge),
    f = e && e.st !== 'G' ? frame(e) : null;
  if (!f) return [];
  const T = e.st === 'T',
    b = T ? bore(e) : null,
    top = T ? b.top + ROOF * 0.6 : 1e9,
    off = e.st === 'U' ? 0.3 : cutSide(e) + 0.3,
    hl = T ? b.l + WALL / 2 : e.hL + off,
    hr = T ? b.r + WALL / 2 : e.hR + off,
    low = T ? -0.3 : e.st === 'U' ? -0.2 : -0.12,
    o = [];
  for (const [s0, s1] of runs(f.L, 1, (s) => {
    const q = at(f, s);
    return [-1, -0.5, 0, 0.5, 1].some((k) => {
      const d = k < 0 ? k * hr : k * hl,
        h = height(q.x + q.vx * d, q.z + q.vz * d) - q.y;
      return h > low && h < top;
    });
  })) {
    const g = cut(f, Math.max(0, s0 - 0.5), Math.min(f.L, s1 + 0.5), 25),
      p = (i, d) => [g.p[i][0] + g.v[i][0] * d, g.p[i][2] + g.v[i][1] * d];
    for (let i = 1; i < g.p.length; i++) o.push([p(i - 1, hl), p(i, hl), p(i, -hr), p(i - 1, -hr)]);
  }
  return o;
}
const SEG = 12; // sides of the arch, the same for headwall and lining, so that no slit opens between them
/** Lining on every level of detail (the cells of portal and tube may differ), walkways, lights and jet fans close by. The floor
 *  lies 10 cm under the asphalt, it only shows if nothing else covers it. */
function lining(mb, f, e, b, lod) {
  const g = cut(f, 0, f.L, lod ? 1e9 : 25),
    v = vault(b, SEG),
    [w0, w1] = [v.slice(0, 2), v.slice(-2)],
    tint = [0x9a8d77, 0x8f8e8c, 0x988a80][styleHash(e, 21) % 3]; // dark colours: the lining shines by itself, day and night, as if the lamps lit it
  mb.use(0x868f9b, M.ASPHALT);
  sweep(mb, g, [
    [-b.r, -0.1],
    [b.l, -0.1],
  ]);
  mb.use(0x6c7078, M.EMISSIVE, 200);
  sweep(mb, g, v.slice(1, -1));
  mb.use(tint, M.EMISSIVE, 255);
  sweep(mb, g, w0);
  sweep(mb, g, w1);
  if (lod) return;
  mb.use(C.concrete, M.CONCRETE);
  if (!e.swL)
    sweep(
      mb,
      g,
      [
        [b.l, 0.28],
        [e.hL, 0.28],
        [e.hL, -0.1],
      ].reverse(),
    );
  if (!e.swR)
    sweep(mb, g, [
      [-b.r, 0.28],
      [-e.hR, 0.28],
      [-e.hR, -0.1],
    ]);
  mb.use([0xb3a891, 0xaaacac, 0xb1a599][styleHash(e, 21) % 3], M.EMISSIVE, 255);
  sweep(mb, g, [
    [b.l - 0.03, 0.34],
    [b.l - 0.03, 1.36],
  ]);
  sweep(mb, g, [
    [-b.r + 0.03, 1.36],
    [-b.r + 0.03, 0.34],
  ]); // washable tiles that throw the light back
  mb.use([0x3f7797, 0x4a8063, 0xa06f36][styleHash(e, 22) % 3], M.EMISSIVE, 255);
  sweep(mb, g, [
    [b.l - 0.03, 1.45],
    [b.l - 0.03, 1.62],
  ]);
  sweep(mb, g, [
    [-b.r + 0.03, 1.62],
    [-b.r + 0.03, 1.45],
  ]);
  const c = (b.l - b.r) / 2,
    h = (b.l + b.r) / 2,
    an = 0.92,
    ld = h * (b.box ? 0.5 : Math.cos(an)),
    ly = b.box ? b.top - 0.12 : b.y + Math.sin(an) * (b.top - b.y) - 0.24,
    n = Math.max(1, Math.round(f.L / 7));
  for (let i = 0; i < n; i++)
    local(mb, at(f, ((i + 0.5) * f.L) / n), () => {
      for (const s of [1, -1]) {
        mb.use(0xdfe5ea, M.PLAIN)
          .box(c + s * ld - 0.22, ly - 0.02, -0.95, c + s * ld + 0.22, ly + 0.12, 0.95, 'xXyzZ')
          .use(0xffe7bf, M.EMISSIVE, 200)
          .box(c + s * ld - 0.17, ly - 0.05, -0.88, c + s * ld + 0.17, ly - 0.02, 0.88, 'xXyzZ');
      }
    });
  if (b.box || (!isFast(e) && f.L < 200)) return;
  const m = Math.floor(f.L / 85);
  for (let i = 0; i < m; i++) {
    const q = at(f, ((i + 0.5) * f.L) / m);
    local(mb, q, () => {
      for (const x of [-1.15, 1.15]) {
        const y = b.top - 1.12;
        mb.push()
          .translate(c + x, y, -2)
          .rotateX(Math.PI / 2)
          .use(0xe4e9ec, M.PLAIN)
          .cyl(0, 0, 0, 0.62, 4, 14, { cap: false })
          .use(0x5a6880, M.PLAIN)
          .cyl(0, 0.08, 0, 0.6, 0.02, 14, { capBottom: true })
          .cyl(0, 3.9, 0, 0.6, 0.02, 14, { cap: true })
          .pop();
        mb.use(C.steel, M.PLAIN);
        for (const z of [-1.2, 1.2]) mb.box(c + x - 0.06, y + 0.55, z - 0.05, c + x + 0.06, b.top, z + 0.05, 'xXzZ');
      }
    });
    const s = at(f, ((i + 0.2) * f.L) / m);
    local(mb, s, () =>
      mb
        .use(0x35c07a, M.EMISSIVE, 160)
        .box(b.l - 0.12, 2.0, -0.6, b.l, 2.5, 0.6, 'xyYzZ')
        .use(0x3f9a6a, M.PLAIN)
        .box(b.l - 0.05, 0.28, -0.55, b.l, 1.9, 0.55, 'xYzZ'),
    );
  }
}
/** Every place where a tunnel comes to light: { n, q (local +z runs into the hill), e, b (bore), top, dep, z0, L, R (extent), joinL, joinR }. */
function portalsOf(A) {
  if (A.portals) return A.portals;
  const o = [];
  for (const n of A.node.values()) {
    const a = (n.arms || []).find((q) => q.st === 'T'),
      other = (n.arms || []).filter((q) => q.st !== 'T');
    if (!a || !other.length || !Number.isFinite(n.x + n.y + n.z + a.dx + a.dz + a.w)) continue;
    const s = a.t > 0 ? a.t : 0,
      q = {
        x: n.x + a.dx * s,
        y: n.y,
        z: n.z + a.dz * s,
        dx: a.dx,
        dz: a.dz,
        vx: a.dz,
        vz: -a.dx,
        yaw: Math.atan2(a.dx, a.dz),
      },
      swL = a.swL,
      swR = a.swR,
      b = armBore(A, n, a),
      e = A.byId.get(a.e) || A.byId.get(other[0].e) || { nm: '', cls: a.cls };
    let L = b.l + 2.6,
      R0 = b.r + 2.6,
      dep = 1.6,
      z0 = 0,
      wide = false;
    const P = { n, q, b, e, arm: a, cut: other.some((k) => k.st === 'U'), h: [a.w / 2 + swL, a.w / 2 + swR] };
    for (const H of A.holes) {
      const loc = H.map(([x, z]) => [(x - q.x) * q.vx + (z - q.z) * q.vz, (x - q.x) * q.dx + (z - q.z) * q.dz]);
      if (![1, 4, 8].some((z) => inPoly(loc, 0, z))) continue;
      for (const [d, z] of loc) {
        if (d > b.l + 1 || d < -b.r - 1) wide = true;
        dep = Math.max(dep, Math.min(z, 45));
        z0 = Math.min(z0, Math.max(z, -14));
        L = Math.max(L, Math.min(d + 0.7, b.l + 9));
        R0 = Math.max(R0, Math.min(-d + 0.7, b.r + 9));
      }
    }
    const gr = (d, z) => A.ground(q.x + q.vx * d + q.dx * z, q.z + q.vz * d + q.dz * z).y - q.y;
    const behind = Math.max(gr(0, 1.5), gr(b.l, 3), gr(-b.r, 3));
    o.push({
      ...P,
      gr,
      L,
      R: R0,
      dep,
      wide,
      z0,
      top: b.box
        ? clamp(Math.max(behind, gr(0, 4), gr(L, 2), gr(-R0, 2)) + 0.12, b.top + ROOF + 0.3, b.top + 6)
        : clamp(behind + 0.9, b.top + 1.5, b.top + 6),
    });
  }
  for (const P of o)
    for (const Q of o) {
      // twin tubes share one headwall
      if (P === Q || P.q.dx * Q.q.dx + P.q.dz * Q.q.dz < 0.97) continue;
      const x = Q.q.x - P.q.x,
        z = Q.q.z - P.q.z,
        d = x * P.q.vx + z * P.q.vz,
        u = x * P.q.dx + z * P.q.dz;
      if (Math.abs(u) > 3 || Math.abs(d) < 3 || Math.abs(d) > 45) continue;
      const gap = Math.abs(d) - (d > 0 ? P.b.l + Q.b.r : P.b.r + Q.b.l);
      if (gap < 0 || gap > 13) continue;
      const top = Math.max(P.top, Q.top),
        dep = Math.max(P.dep, Q.dep);
      P.top = Q.top = top;
      P.dep = Q.dep = dep;
      if (d > 0) {
        P.L = P.b.l + gap / 2;
        P.joinL = true;
      } else {
        P.R = P.b.r + gap / 2;
        P.joinR = true;
      }
    }
  return (A.portals = o);
}
/** Headwall with an arch opening, ring, coping and sign, the slope laid back over the terrain cut, wings beside the approach. */
export function portals(A, n, out, lod) {
  for (const P of portalsOf(A)) if (P.n === n) portal(out.mesh(), A, P, lod);
}
function portal(mb, A, P, lod) {
  const { q, e, b: B, top, gr } = P,
    n = lod === 2 ? 6 : SEG,
    stone = !B.box && styleHash(e, 23) % 3 === 0,
    hex = stone ? 0xc4bfb0 : 0xd6dbdd,
    mat = stone ? M.TATAMI_STONE : M.CONCRETE,
    xl = P.L,
    xr = -P.R,
    foot = Math.min(-1, gr(xl, -1) - 1, gr(xr, -1) - 1),
    v = vault(B, n),
    F = (a, c, d, g) => mb.quad(a, c, d, g);
  local(mb, q, () => {
    mb.use(hex, mat);
    F([xl, foot, 0], [B.l, foot, 0], [B.l, top, 0], [xl, top, 0]);
    F([-B.r, foot, 0], [xr, foot, 0], [xr, top, 0], [-B.r, top, 0]); // the face looks towards -z: +x is on the left there
    for (let i = 2; i < v.length - 1; i++)
      F([v[i - 1][0], v[i - 1][1], 0], [v[i][0], v[i][1], 0], [v[i][0], top, 0], [v[i - 1][0], top, 0]);
    if (!P.joinR) F([xr, foot, 1.1], [xr, foot, 0], [xr, top, 0], [xr, top, 1.1]);
    if (!P.joinL) F([xl, foot, 0], [xl, foot, 1.1], [xl, top, 1.1], [xl, top, 0]);
    const sl = Math.min(xl, B.l + WALL),
      sr = Math.max(xr, -B.r - WALL),
      back = (x0, x1, y) => x1 - x0 > 0.02 && F([x0, y, 1.1], [x1, y, 1.1], [x1, top, 1.1], [x0, top, 1.1]);
    back(xr, sr, foot);
    back(sr, sl, Math.min(top - 0.2, B.top - 0.4));
    back(sl, xl, foot); // the shell of the tube fills the middle
    mb.use(C.parapet, M.CONCRETE).box(
      P.joinR ? xr : xr - 0.22,
      top,
      -0.28,
      P.joinL ? xl : xl + 0.22,
      top + 0.42,
      1.32,
      (P.joinR ? '' : 'x') + (P.joinL ? '' : 'X') + 'yYzZ',
    );
    if (lod === 2) {
      mb.use(0x55657f, M.PLAIN);
      for (let i = 1; i < v.length; i++)
        mb.tri([(B.l - B.r) / 2, 0, 0.6], [v[i][0], v[i][1], 0.6], [v[i - 1][0], v[i - 1][1], 0.6]);
      return;
    }
    const c = (B.l - B.r) / 2,
      a = (B.l + B.r) / 2,
      ring = v.map(([x, y], i) => {
        const o =
            i === 0 || i === v.length - 1
              ? [Math.sign(x - c), 0]
              : B.box
                ? [Math.sign(x - c), 1]
                : [(x - c) / a, (y - B.y) / (B.top - B.y)],
          m = B.box ? 1 : Math.hypot(...o) || 1;
        return [x + (o[0] / m) * 0.62, y + (o[1] / m) * 0.62];
      }),
      Y = (p, z = -0.16) => [p[0], p[1], z],
      inn = v.map(([x, y], i) => [x - (ring[i][0] - x) * 0.1, y - (ring[i][1] - y) * 0.1]);
    inn[0][1] = inn[inn.length - 1][1] = v[0][1] = v[v.length - 1][1] = ring[0][1] = ring[ring.length - 1][1] = -0.4;
    mb.use(stone ? 0xded9ca : 0xe8ebeb, M.CONCRETE);
    for (let i = 1; i < v.length; i++) {
      const s = inn[i - 1],
        t = inn[i],
        u = ring[i],
        w = ring[i - 1],
        z = 0.3;
      F(Y(s), Y(t), Y(u), Y(w));
      F(Y(w, 0), Y(w), Y(u), Y(u, 0));
      F(Y(s), Y(s, z), Y(t, z), Y(t));
      F(Y(s, z), Y(v[i - 1], z), Y(v[i], z), Y(t, z));
    } // the reveal stands 6 cm inside the lining
    if (lod) return;
    const py = (B.top + 0.7 + top) / 2,
      sh = Math.min(0.36, (top - B.top - 0.9) / 2);
    if (sh > 0.2)
      mb.use(0x3f6f8f, M.PLAIN)
        .box(c - 2.1, py - sh, -0.09, c + 2.1, py + sh, 0, 'xXyYz')
        .use(0xe9edf0, M.PLAIN)
        .box(c - 1.7, py - sh * 0.45, -0.12, c + 1.7, py + sh * 0.45, -0.09, 'xXyYz');
    mb.use(C.white, M.PLAIN);
    const m = Math.max(1, Math.round((xl - xr) / 2.4));
    for (let i = 0; i <= m; i++)
      mb.box(
        xr + 0.3 + ((xl - xr - 0.6) * i) / m - 0.04,
        top + 0.42,
        0.46,
        xr + 0.3 + ((xl - xr - 0.6) * i) / m + 0.04,
        top + 1.4,
        0.54,
        'xXzZ',
      );
    for (const h of [0.5, 0.98])
      mb.box(
        P.joinR ? xr : xr + 0.3,
        top + 0.42 + h - 0.04,
        0.465,
        P.joinL ? xl : xl - 0.3,
        top + 0.42 + h + 0.04,
        0.535,
        'yYzZ',
      );
  });
  if (lod < 2 && P.wide) cover(mb, A, P);
  if (!P.joinL && (P.arm.cls === R.EXPRESSWAY || (P.e.st === 'T' && len3(P.e.p) > 240 && hash01(P.e.id, 33) < 0.6)))
    vent(mb, A, P, lod);
  if (P.cut || lod === 2) return; // the trench walls hold the ground there
  const along = (k) => k.dx * q.dx + k.dz * q.dz,
    road = P.n.arms.filter((k) => k !== P.arm).sort((u, w) => along(u) - along(w))[0],
    far = roadTest(
      A,
      {
        p: [
          [q.x - q.dx * 16, q.y, q.z - q.dz * 16],
          [q.x, q.y, q.z],
        ],
      },
      [P.arm.e, along(road || P.arm) < -0.8 ? road.e : -1],
    ),
    ring = P.n.arms.length > 2 ? nodeRing(P.n)?.ring : null,
    er = road && A.byId.get(road.e),
    Lr = er ? len3(er.p) : 0,
    block = (sg, z) => !!er && levelled({ ...er, ta: 0 }, road.end ? sg : -sg, road.end ? Lr - z : z),
    taboo = (x, z, r) => far(x, z, r) || !!(ring && inPoly(ring, x, z)); // wings stay off other roads and the junction
  for (const [d0, sg, skip] of [
    [xl - 0.6, 1, P.joinL],
    [xr + 0.6, -1, P.joinR],
  ]) {
    const beside = gr(d0 + sg * 1.2, -1.5);
    if (skip || beside < -2) continue;
    let len = Math.max(beside > 1.2 ? 13 : 6, -P.z0 + 1);
    for (let z = 0.5; z < len + 0.6; z += 0.75) {
      const d = d0 + sg * (0.3 + (z / len) * 2.2);
      if (block(sg, z) || taboo(q.x + q.vx * d - q.dx * z, q.z + q.vz * d - q.dz * z, 0.6)) {
        len = z - 1;
        break;
      }
    }
    if (len < 2) continue;
    const m = len < 7 ? 2 : 4,
      S = Array.from({ length: m + 1 }, (_, i) => {
        const z = (-len * i) / m,
          d = d0 + sg * (i / m) * 2.2;
        return {
          d,
          z,
          y: Math.min(top - (i / m) * 0.4, Math.max(gr(d + sg * 1.6, z) + 0.35, 0.3 + top * 0.7 * (1 - i / m))),
        };
      });
    const w = (p, y, o = 0) => {
        const d = p.d + sg * o;
        return [q.x + q.vx * d + q.dx * p.z, q.y + y, q.z + q.vz * d + q.dz * p.z];
      },
      G = (x1, x2, x3, x4) => (sg > 0 ? mb.quad(x1, x2, x3, x4) : mb.quad(x2, x1, x4, x3));
    for (let i = 1; i <= m; i++) {
      const a = S[i - 1],
        c = S[i],
        lo = Math.min(-1.2, gr(a.d, a.z) - 0.8, gr(c.d, c.z) - 0.8),
        W = 0.55;
      mb.use(hex, mat);
      G(w(c, lo), w(a, lo), w(a, a.y), w(c, c.y));
      G(w(a, lo, W), w(c, lo, W), w(c, c.y, W), w(a, a.y, W));
      if (i === m) G(w(c, lo, W), w(c, lo), w(c, c.y), w(c, c.y, W));
      mb.use(C.parapet, M.CONCRETE);
      G(w(c, c.y), w(a, a.y), w(a, a.y, W), w(c, c.y, W));
    }
    if (P.z0 < -0.3) {
      const h = P.h[sg > 0 ? 0 : 1],
        p = (d, z) => [q.x + q.vx * d + q.dx * z, q.y - 0.12, q.z + q.vz * d + q.dz * z];
      mb.use(0xb9b8aa, M.GRAVEL);
      for (let i = 1; i <= m; i++)
        G(p(S[i].d, S[i].z), p(sg * h, S[i].z), p(sg * h, S[i - 1].z), p(S[i - 1].d, S[i - 1].z));
    } // strip between road and wing over the cut
  }
}
/** Underground nodes: a wall across a dead end, a hall with a flat ceiling where tubes meet. */
export function tunnelNode(A, n, out, lod) {
  const tubes = n.arms.filter((a) => a.st === 'T');
  if (lod === 2 || !tubes.length || tubes.length < n.arms.length) return;
  const mb = out.mesh(),
    look = [0x8f8e8c, M.EMISSIVE, 255],
    hall = tubes.length > 1 && nodeRing(n);
  const mouth = (a, H) => {
    const hs = [a.w / 2 + a.swL, a.w / 2 + a.swR],
      v = vault(armBore(A, n, a), SEG),
      s = a.t;
    local(
      mb,
      { x: n.x + a.dx * s, y: n.y, z: n.z + a.dz * s, vx: a.dz, vz: -a.dx, yaw: Math.atan2(a.dx, a.dz) },
      () => {
        mb.use(...look);
        if (H === null) {
          const c = (hs[0] - hs[1]) / 2;
          for (let i = 1; i < v.length; i++)
            mb.tri([c, 0, 0.02], [v[i - 1][0], v[i - 1][1], 0.02], [v[i][0], v[i][1], 0.02]);
          return;
        } // seen from inside the tube
        for (let i = 2; i < v.length - 1; i++)
          mb.quad([v[i - 1][0], v[i - 1][1], 0], [v[i][0], v[i][1], 0], [v[i][0], H, 0], [v[i - 1][0], H, 0]);
        const [l, r] = [v[0][0], v[v.length - 1][0]];
        mb.quad([l + 3, 0, 0], [l, 0, 0], [l, H, 0], [l + 3, H, 0]);
        mb.quad([r, 0, 0], [r - 3, 0, 0], [r - 3, H, 0], [r, H, 0]);
      },
    );
  };
  if (!hall) {
    if (tubes.length === 1 && !(tubes[0].t > 0)) mouth(tubes[0], null);
    return;
  }
  const H = Math.max(...tubes.map((a) => armBore(A, n, a).top)) + 0.4;
  mb.use(...look);
  for (const { path } of hall.paths)
    for (let i = 1; i < path.length; i++)
      if (Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]) > 0.05) {
        const F = sideFrame(path[i - 1], path[i], n.y);
        sweep(mb, F, [
          [0.02, -0.1],
          [0.02, H],
        ]);
      }
  mb.use(0x6c7078, M.EMISSIVE, 200).poly(hall.ring, n.y + H, false);
  for (const a of tubes) mouth(a, H);
}
/** Grass laid over the terrain cut behind the headwall. It follows the slope and never comes nearer than 60 cm to the vault, not even at its own rim. */
function cover(mb, A, P) {
  const { q, b, gr, top } = P,
    z1 = P.dep + 1.2,
    x0 = -P.R - (P.joinR ? 0 : 1),
    x1 = P.L + (P.joinL ? 0 : 1),
    nx = Math.max(2, Math.ceil((x1 - x0) / 3)),
    nz = Math.max(2, Math.ceil((z1 - 1) / 2.5)),
    X = (i) => x0 + ((x1 - x0) * i) / nx,
    Z = (j) => 1 + ((z1 - 1) * j) / nz,
    H = [],
    pad = WALL + (x1 - x0) / nx;
  const way =
      P.e.st === 'T'
        ? (P.arm.end ? P.e.p.slice().reverse() : P.e.p).map(([x, y, z]) => [
            (x - q.x) * q.vx + (z - q.z) * q.vz,
            (x - q.x) * q.dx + (z - q.z) * q.dz,
            y - q.y,
          ])
        : [],
    mid = (z, c) => {
      for (let i = 1; i < way.length; i++)
        if (way[i][1] >= z && way[i - 1][1] < z)
          return way[i - 1][c] + ((way[i][c] - way[i - 1][c]) * (z - way[i - 1][1])) / (way[i][1] - way[i - 1][1]);
      return 0;
    },
    crown = (z) => b.top + Math.max(0, mid(z, 2)); // the tube may bend and climb
  const over = (x, z) => {
    const d = x - mid(z, 0);
    return d < b.l + pad && d > -b.r - pad;
  };
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const x = X(i),
        z = Z(j),
        edge = (i === 0 && !P.joinR) || (i === nx && !P.joinL) || j === nz;
      H.push(
        Math.min(
          Math.max(top, over(x, z) ? crown(z) + 0.72 : top) - 0.12 + (z - 1) * 1.6,
          Math.max(gr(x, z) + 0.22, edge && !over(x, z) ? -1e9 : crown(z) + 0.6),
        ),
      );
    }
  const p = (i, j, y = H[j * (nx + 1) + i]) => [
      q.x + q.vx * X(i) + q.dx * Z(j),
      q.y + y,
      q.z + q.vz * X(i) + q.dz * Z(j),
    ],
    dn = (i, j) => Math.max(H[j * (nx + 1) + i] - 1.2, over(X(i), Z(j)) ? crown(Z(j)) + 0.25 : -1e9);
  mb.use(grass(A, q.x + q.dx * z1, q.z + q.dz * z1), M.GRASS);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      mb.tri(p(i, j), p(i, j + 1), p(i + 1, j + 1));
      mb.tri(p(i, j), p(i + 1, j + 1), p(i + 1, j));
    }
  for (let j = 0; j < nz; j++) {
    if (!P.joinR) mb.quad(p(0, j, dn(0, j)), p(0, j + 1, dn(0, j + 1)), p(0, j + 1), p(0, j));
    if (!P.joinL) mb.quad(p(nx, j + 1, dn(nx, j + 1)), p(nx, j, dn(nx, j)), p(nx, j), p(nx, j + 1));
  }
  for (let i = 0; i < nx; i++) mb.quad(p(i, nz, dn(i, nz)), p(i + 1, nz, dn(i + 1, nz)), p(i + 1, nz), p(i, nz));
}
/** Ventilation building over an expressway tunnel (one for a pair of tubes), only where the ground above is free. */
function vent(mb, A, P, lod) {
  const W = 26,
    D = 17,
    d0 = P.joinR ? -P.R : 0,
    q = { ...P.q, x: P.q.x + P.q.dx * 48 + P.q.vx * d0, z: P.q.z + P.q.dz * 48 + P.q.vz * d0 };
  for (const [a, b] of [
    [0, 0],
    [W, 0],
    [-W, 0],
    [0, D],
    [0, -D],
  ]) {
    const x = q.x + q.vx * a + q.dx * b,
      z = q.z + q.vz * a + q.dz * b,
      g = A.ground(x, z);
    if (!g.sure || !WILD.has(A.zone(x, z)) || A.water(x, z) || (g.road && g.road.d < 30)) return;
  }
  const G = [
      [W / 2, D / 2],
      [W / 2, -D / 2],
      [-W / 2, D / 2],
      [-W / 2, -D / 2],
    ].map(([a, b]) => A.ground(q.x + q.vx * a + q.dx * b, q.z + q.vz * a + q.dz * b).y),
    y0 = Math.max(...G) + 0.2,
    lo = Math.min(...G) - 1;
  if (y0 - q.y < 9 || y0 - lo > 9) return;
  local(
    mb,
    q,
    () => {
      const w = W / 2,
        d = D / 2;
      mb.use(0xb9c1c6, M.CONCRETE).box(-w - 1.5, lo - y0, -d - 1.5, w + 1.5, 0, d + 1.5);
      mb.use(0xe9e4d8, M.TILE_SMALL);
      mb.box(-w, 0, -d, w, 9.5, d, 'xXzZ');
      mb.flatRoof(-w, -d, w, d, 9.5, { wallHex: 0xd9d3c4 });
      for (const x of [-w * 0.45, w * 0.45]) {
        mb.use(0xdde3e6, M.CONCRETE).box(x - 4, 9.5, -5, x + 4, 21, 5);
        if (lod < 2)
          for (const z of [-5.06, 5.06])
            for (let y = 16.2; y < 20.4; y += 0.7)
              mb.use(0x8fa0b2, M.PLAIN).box(
                x - 3.3,
                y,
                Math.min(z, Math.sign(z) * 5),
                x + 3.3,
                y + 0.42,
                Math.max(z, Math.sign(z) * 5),
                z > 0 ? 'xXyYZ' : 'xXyYz',
              );
      }
      if (lod < 2) {
        mb.use(0x7d8fa3, M.CORRUGATED)
          .box(-3, 0, d, 3, 4.6, d + 0.12, 'xXYZ')
          .use(0x9fb3c4, M.PLAIN);
        for (let i = -4; i <= 4; i++)
          if (Math.abs(i) > 1) mb.box(i * 2.6 - 0.8, 5.4, d, i * 2.6 + 0.8, 7.6, d + 0.1, 'xXyYZ');
      }
    },
    y0,
  );
}

// ------------------------------------------------------------------------------------------------ underpass
/** Lateral distance from (x, z) along (nx, nz) to the far side of the terrain cut-outs that contain or touch the ray. */
function holeReach(A, x, z, nx, nz) {
  let m = 0;
  for (const P of A.holes)
    for (let i = 0; i < P.length; i++) {
      const a = P[i],
        b = P[(i + 1) % P.length],
        ex = b[0] - a[0],
        ez = b[1] - a[1],
        cr = nx * ez - nz * ex;
      if (Math.abs(cr) < 1e-9) continue;
      const wx = a[0] - x,
        wz = a[1] - z,
        u = (wx * ez - wz * ex) / cr,
        v = (wx * nz - wz * nx) / cr;
      if (v >= 0 && v <= 1 && u > -0.5 && u < 7 && u > m) m = u;
    }
  return m;
}
/** Roads passing over the trench wall at section q, offset d: surface height, or null. */
function crossing(A, e, q, d) {
  const x = q.x + q.vx * d,
    z = q.z + q.vz * d;
  for (const o of A.edges) {
    if (o.id === e.id || o.st === 'T' || o.st === 'U') continue;
    for (let i = 1; i < o.p.length; i++) {
      const a = o.p[i - 1],
        b = o.p[i],
        dx = b[0] - a[0],
        dz = b[2] - a[2],
        l = Math.hypot(dx, dz) || 1,
        s = ((x - a[0]) * dx + (z - a[2]) * dz) / l;
      if (s < 0 || s > l) continue;
      const w = ((x - a[0]) * dz - (z - a[2]) * dx) / l;
      if (w < o.hL + 0.45 && w > -o.hR - 0.45) {
        const y = a[1] + ((b[1] - a[1]) * s) / l;
        if (y > q.y + 2.6 && y < q.y + 14) return y;
      }
    }
  }
  return null;
}
export function trench(t, A, e, out, lod) {
  const f = frame(e);
  if (f) walls(out.mesh(), A, e, f, lod);
}
/** Room beside a bridge or viaduct that runs through a hillside: outside of railings, parapets and the arches or trusses beyond them. */
const cutSide = (e) =>
  e.st === 'B' && !['girder', 'canal', 'stone', 'wood', 'suspension', ''].includes(e.br) ? 2.1 : 0.75;
/** Where a deck runs lower than the ground beside it (a bridge that ends in a slope) the generator cuts the terrain open: retaining walls and a floor beside the deck. */
export function deckCut(t, A, e, out, lod) {
  const f = A.holes.length && frame(e);
  if (!f) return;
  const off = cutSide(e),
    inside = (s) => {
      const q = at(f, s);
      return A.holes.some((H) => inPoly(H, q.x, q.z));
    };
  for (const [a, b] of runs(f.L, 1, inside)) {
    const s0 = Math.max(0, a - 0.4),
      c = cut(f, s0, Math.min(f.L, b + 0.4)),
      g = { ...c, s: c.s.map((s) => s - s0) },
      w = { ...e, hL: e.hL + off, hR: e.hR + off, ta: e.ta + s0 },
      mb = out.mesh();
    walls(mb, A, w, g, lod);
    mb.use(0xb9b8aa, M.GRAVEL);
    for (const side of [1, -1])
      sweep(
        mb,
        g,
        mirror(
          [
            [0.2 - off, -0.3],
            [0, -0.3],
          ],
          side,
          side > 0 ? w.hL : w.hR,
        ),
      );
  }
}
/** Retaining walls on both sides of a road that lies lower than the land: wall, coping over the terrain cut, railing, pilasters. */
function walls(mb, A, e, f, lod) {
  const h01 = hash01(styleHash(e, 24)),
    tone = [0xd3d8da, 0xc9d3da, 0xdcd6c8][Math.floor(h01 * 3)],
    mat = h01 < 0.4 ? M.WALL_STAIN : M.CONCRETE;
  for (const side of [1, -1]) {
    let known = Math.max(f.p[0][1], f.p[f.p.length - 1][1]) - 0.35; // beyond the height samples of the tile the last known level goes on
    const h = side > 0 ? e.hL : e.hR,
      info = (s) => {
        if (levelled(e, side, s)) return { reach: h + 1, hi: -9, lo: -9 };
        const q = at(f, s),
          n = Math.hypot(q.vx, q.vz),
          w = (d) => {
            const g = A.ground(q.x + (q.vx / n) * side * d, q.z + (q.vz / n) * side * d);
            return (g.sure ? (known = g.y) : known) - q.y;
          },
          reach = Math.max(
            h + 1,
            Math.min(
              h + 6.5,
              holeReach(
                A,
                q.x + (q.vx / n) * side * h,
                q.z + (q.vz / n) * side * h,
                (q.vx / n) * side,
                (q.vz / n) * side,
              ) +
                h +
                0.65,
            ),
          ),
          a = w(h + 0.4),
          b = w(reach),
          c = w(reach + 0.4);
        return { reach, hi: Math.max(b, c, A.holes.length ? -9 : a), lo: Math.min(a, b, c) };
      };
    if (!A.holes.length && runs(f.L, 10, (s) => info(s).hi > 1).length === 0) {
      hillWall(mb, A, f, side, h, 0, f.L, lod, tone, mat, (s) => !levelled(e, side, s));
      continue;
    }
    const bridged = runs(f.L, 1, (s) => crossing(A, e, at(f, s), side * (h + 0.35)) !== null),
      cuts = [0];
    for (const [a, b] of bridged) cuts.push(a, b);
    cuts.push(f.L);
    for (let k = 1; k < cuts.length; k++) {
      const s0 = cuts[k - 1],
        s1 = cuts[k],
        over = k % 2 === 0;
      if (s1 - s0 < 0.05) continue;
      const g = cut(f, s0, s1, lod === 2 ? 20 : 5),
        I = g.s.map((s) => info(s)),
        yo = over ? (crossing(A, e, at(f, (s0 + s1) / 2), side * (h + 0.35)) ?? 6) - 0.4 : 0;
      if (!over && Math.max(...I.map((q) => q.hi)) < 0.3) continue;
      const topAt = (i) => (over ? yo - at(f, g.s[i]).y : Math.max(0.2, I[i].hi + 0.14));
      mb.use(tone, mat);
      sweep(mb, g, (i) =>
        mirror(
          [
            [0, -0.3],
            [0, topAt(i)],
          ],
          side,
          h,
        ),
      );
      if (over) {
        mb.use(tone, M.CONCRETE);
        for (const [i, d] of [
          [0, -1],
          [g.p.length - 1, 1],
        ])
          if (g.s[i] > 0.1 && g.s[i] < f.L - 0.1)
            cap(
              mb,
              g,
              i,
              mirror(
                [
                  [0, Math.min(I[i].hi - 0.5, topAt(i) - 0.5)],
                  [0, topAt(i)],
                  [I[i].reach - h, topAt(i)],
                  [I[i].reach - h, Math.min(I[i].hi - 0.5, topAt(i) - 0.5)],
                ],
                side,
                h,
              ),
              d,
            );
        continue;
      }
      const W = (i) => I[i].reach - h,
        cope = (i) => [
          [-0.07, topAt(i) - 0.001],
          [-0.07, topAt(i) + 0.2],
          [W(i), topAt(i) + 0.2],
          [W(i), I[i].lo - 0.4],
        ];
      mb.use(C.parapet, M.CONCRETE);
      sweep(mb, g, (i) => mirror(cope(i), side, h));
      sweep(mb, g, (i) =>
        mirror(
          [
            [0, topAt(i) - 0.001],
            [-0.07, topAt(i) - 0.001],
          ],
          side,
          h,
        ),
      );
      for (const [i, d] of [
        [0, -1],
        [g.p.length - 1, 1],
      ])
        cap(
          mb,
          g,
          i,
          mirror(
            [
              [0, topAt(i) - 0.001],
              [-0.07, topAt(i) - 0.001],
              [-0.07, topAt(i) + 0.2],
              [W(i), topAt(i) + 0.2],
              [W(i), I[i].lo - 0.4],
              [0, I[i].lo - 0.4],
            ],
            side,
            h,
          ),
          d,
        );
      if (lod === 2) continue;
      const lift = { ...g, p: g.p.map((p, i) => [p[0], p[1] + topAt(i) + 0.2, p[2]]) },
        d0 = side * (h + 0.2);
      if (Math.max(...I.map((q) => q.hi)) < 0.9) continue;
      mb.use(C.white, M.PLAIN);
      if (lod) {
        bar(mb, lift, d0 - 0.05, d0 + 0.05, 0.35, 0.95, 'lrt');
        continue;
      }
      for (const y of [0.35, 0.65, 0.95]) bar(mb, lift, d0 - 0.035, d0 + 0.035, y, y + 0.07);
      const n = Math.max(1, Math.round(g.L / 2));
      for (let i = 0; i <= n; i++)
        local(mb, at(lift, s0 + clamp((i * g.L) / n, 0.08, g.L - 0.08)), () =>
          mb.box(d0 - 0.05, 0, -0.05, d0 + 0.05, 1.06, 0.05),
        );
      const m = Math.floor(g.L / 8);
      mb.use(tone, M.CONCRETE);
      for (let i = 1; i <= m; i++) {
        const s = s0 + (i * g.L) / (m + 1),
          T = at(lift, s).y - at(f, s).y - 0.24;
        if (T > 1.6)
          local(mb, at(f, s), () =>
            mb.box(
              Math.min(side * h, side * (h - 0.1)),
              0,
              -0.35,
              Math.max(side * h, side * (h - 0.1)),
              T,
              0.35,
              side > 0 ? 'xzZ' : 'XzZ',
            ),
          );
      }
    }
  }
}
