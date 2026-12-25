// One design per kind of park. Every design works on a Plan (park-plan.mjs): water and large areas first, then ways from the gates, then buildings, things and plants.
import { hash01, hashN } from '../../core/rng.js';
import { Noise } from '../../core/noise.js';
import {
  catmull,
  inPoly,
  signedArea,
  orient,
  offsetLine,
  lotCorners,
  polyLen,
  bbox,
  pointAt as along,
} from '../../core/geo.js';
import { even, WIDTH } from './park-plan.mjs';
const N = new Noise(911),
  TAU = Math.PI * 2,
  pointAt = (p, s) => {
    const q = along(p, s);
    return [q.x, q.z];
  };
/** Which design a park gets: by id for the ones with a character of their own, else by kind. */
export const STYLE = {
  castle_park: 'castle',
  kurari: 'ruin',
  harbor: 'seaside',
  niji_beach: 'seaside',
  shiokaze: 'seaside',
  mizumoto: 'wetland',
  yacho: 'wetland',
  sumida: 'riverside',
  nanahama: 'pinebeach',
  gyoen: 'english',
  greenpark: 'english',
  kinuta: 'english',
  minami: 'english',
  hama: 'japanese',
  rikugi: 'japanese',
  fukakyo: 'japanese',
  akasaka: 'japanese',
  asuka: 'hill',
  showa: 'meadow',
  ayase: 'plum',
  chizakura: 'cherry',
  shaku: 'lake',
  inokashira: 'lake',
  tower_park: 'tower',
};
const BY_KIND = {
  garden: 'english',
  castle: 'ruin',
  shrine: 'shrine',
  zoo: 'zoo',
  sports: 'sports',
  waterfront: 'seaside',
  cemetery: 'cemetery',
  botanical: 'botanical',
  plaza: 'plaza',
  golf: 'golf',
  forest: 'forest',
};
export const styleOf = (p) => STYLE[p.id] || BY_KIND[p.kind] || 'english';

const rot = (x, z, yaw, u, v) => [x + u * Math.cos(yaw) + v * Math.sin(yaw), z - u * Math.sin(yaw) + v * Math.cos(yaw)];
const circle = (x, z, r, n = 28, a = 0) =>
  orient(
    Array.from({ length: n }, (_, i) => [x + Math.cos(a + (i / n) * TAU) * r, z + Math.sin(a + (i / n) * TAU) * r]),
  );
const rect = (x, z, yaw, w, d) => orient(lotCorners(x, z, yaw, w, d));
/** Rectangle with round ends (running track, r = half width). */
const stadium = (x, z, yaw, L, r, n = 14) => {
  const o = [];
  for (let i = 0; i <= n; i++) {
    const a = -Math.PI / 2 + (i / n) * Math.PI;
    o.push(rot(x, z, yaw, L / 2 + Math.cos(a) * r, Math.sin(a) * r));
  }
  for (let i = 0; i <= n; i++) {
    const a = Math.PI / 2 + (i / n) * Math.PI;
    o.push(rot(x, z, yaw, -L / 2 + Math.cos(a) * r, Math.sin(a) * r));
  }
  return orient(o);
};
const ringOf = (outer, inner) => ({ p: outer, holes: [inner] });
/** The place farthest from everything. */
/** First gate; a park no street reaches is laid out from the middle of its longest side. */
function door(P) {
  if (P.gates[0]) return P.gates[0];
  let b = null;
  const q = P.poly;
  for (let i = 0; i < q.length; i++) {
    const a = q[i],
      c = q[(i + 1) % q.length],
      l = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (!b || l > b.l) b = { l, x: (a[0] + c[0]) / 2, z: (a[1] + c[1]) / 2 };
  }
  const l = Math.hypot(P.cx - b.x, P.cz - b.z) || 1;
  return { x: b.x, z: b.z, dx: (P.cx - b.x) / l, dz: (P.cz - b.z) / l, lane: 0, w: 0 };
}
function heart(P, bias = () => 0) {
  const D = P.room(),
    R = P.R;
  let b = [-1e9, P.cx, P.cz, 0];
  for (let j = 0; j < R.nz; j += 3)
    for (let i = 0; i < R.nx; i += 3) {
      const k = j * R.nx + i;
      if (D[k] < 6) continue;
      const x = R.X(i),
        z = R.Z(j),
        s = D[k] + bias(x, z);
      if (s > b[0]) b = [s, x, z, D[k]];
    }
  return { x: b[1], z: b[2], r: b[3] };
}

// ------------------------------------------------------------------------------------------------ parts that many designs share
/** Round square where ways meet. deco: fountain, clock, statue, tree, bed */
function square(P, x, z, r, deco = 'fountain', kind = 'plaza') {
  const ok = P.val(P.solid(), x, z) > r + 1;
  if (!ok) return false;
  P.area(kind, circle(x, z, r, Math.max(20, Math.round(r * 2))), 4, 0.6);
  if (r > 7) P.areas.push({ k: 'plazab', p: circle(x, z, r * 0.62, 28), holes: [circle(x, z, r * 0.52, 28)] });
  if (deco === 'fountain') P.prop('park_fountain', x, z, 0, 6.5, Math.min(1.15, r / 13));
  else if (deco === 'tree') {
    P.area('bedgre', circle(x, z, 2.6, 14));
    P.plants.push([3, x, z, 1.05]);
    P.note(x, z, 4);
  } else if (deco === 'bed') {
    P.area(P.rng.pick(['bedred', 'bedyel', 'bedpin']), circle(x, z, r * 0.3, 20));
    P.prop('park_sculpt', x, z, 0, 2);
  } else if (deco) P.prop(deco, x, z, 0, 2);
  const n = Math.max(4, Math.round(r * 0.55));
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * TAU,
      u = x + Math.cos(a) * (r * 0.84),
      v = z + Math.sin(a) * (r * 0.84);
    if (P.pathGap(u, v) > 0.6) P.prop('bench', u, v, Math.atan2(x - u, z - v), 0.9);
  }
  return true;
}
/** Formal flower garden: beds of colour around crossing walks. w along yaw. */
function parterre(P, x, z, yaw, w, d, cols = ['bedred', 'bedyel', 'bedwhi', 'bedvio', 'bedpin']) {
  if (!P.fits(rect(x, z, yaw, w, d), 1)) return false;
  P.area('side', rect(x, z, yaw, w, d), 4, 0.6);
  const nx = Math.max(2, Math.round(w / 15)),
    nz = Math.max(2, Math.round(d / 15)),
    cw = w / nx,
    cd = d / nz,
    k0 = Math.floor(hash01(x, z) * 5);
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const u = -w / 2 + (i + 0.5) * cw,
        v = -d / 2 + (j + 0.5) * cd,
        a = (cw - 3) / 2,
        b = (cd - 3) / 2,
        c = rot(x, z, yaw, u, v),
        k = (i + j) % 2;
      P.areas.push({
        k: 'bedgre',
        p: rect(c[0], c[1], yaw, a * 2, b * 2),
        holes: [rect(c[0], c[1], yaw, a * 2 - 1.1, b * 2 - 1.1)],
      });
      if (k) {
        P.area(cols[(k0 + i + j) % cols.length], rect(c[0], c[1], yaw, a * 2 - 1.4, b * 2 - 1.4));
      } else
        for (const [e, f] of [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ]) {
          const q = rot(x, z, yaw, u + (e * a) / 2, v + (f * b) / 2);
          P.area(
            cols[(k0 + i + j + (e > 0 ? 1 : 0) + (f > 0 ? 2 : 0)) % cols.length],
            circle(q[0], q[1], Math.min(a, b) * 0.36, 12),
          );
        }
      P.prop('park_topiary', c[0], c[1], 0, 0.8, 1.5);
    }
  return true;
}
/** Children's playground on sand or gravel. Returns its centre. */
const PLAY = [
  ['park_combo', 5.2],
  ['park_swing', 3.3],
  ['park_octopus', 4.8],
  ['park_dome', 2.6],
  ['park_slide', 2.9],
  ['park_sandpit', 2.7],
  ['park_seesaw', 2.4],
  ['park_bars', 2.6],
  ['park_spring', 1.1],
  ['park_spring', 1.1],
  ['park_spring', 1.1],
  ['park_tires', 2.2],
];
function playground(P, r = 17, near = null) {
  const Dp = P.R.edt((k) => P.use[k] === 1),
    s = P.spot(r * 2, r * 2, {
      margin: 2,
      step: 12,
      score: (x, z) =>
        -Math.abs(P.val(Dp, x, z) - r - 6) / 6 + (near ? -Math.hypot(x - near[0], z - near[1]) / 160 : 0),
    });
  if (!s) return null;
  const ring = P.blob(s.x, s.z, r, r * 0.86, s.yaw, 0.08, 26, r);
  P.area(P.rng.pick(['sand', 'gravel']), ring, 4, 0.8);
  P.line(
    'low',
    ring.map((q) => [s.x + (q[0] - s.x) * 1.05, s.z + (q[1] - s.z) * 1.05]),
    { closed: true, gap: 1.2 },
  );
  const put = [],
    list = PLAY.slice();
  if (r < 15) list.splice(2, 1);
  for (const [id, q] of list)
    for (let t = 0; t < 40; t++) {
      const a = P.f(0, TAU),
        m = Math.sqrt(P.f(0, 1)) * (r * 0.86 - q - 0.6),
        x = s.x + Math.cos(a) * m,
        z = s.z + Math.sin(a) * m;
      if (m < 0 || put.some((e) => Math.hypot(e[0] - x, e[1] - z) < e[2] + q + 0.7)) continue;
      put.push([x, z, q]);
      P.prop(id, x, z, P.f(0, TAU), q);
      break;
    }
  for (let i = 0; i < 4; i++) {
    const a = i * 1.57 + 0.6,
      x = s.x + Math.cos(a) * (r + 2.4),
      z = s.z + Math.sin(a) * (r + 2.4);
    if (P.spare(x, z, 0.9, 0.5)) P.prop('bench', x, z, Math.atan2(s.x - x, s.z - z), 0.9);
  }
  tie(P, [s.x, s.z], 'side');
  return s;
}
/** Ties an area to the nearest way (from its middle, the area covers the first part). */
function tie(P, c, cls = 'side', far = 90) {
  const n = P.nearest(c[0], c[1], far, (q) => q.cls !== 'bridge');
  if (!n) return P.join(c, cls, { wind: 0.2 });
  const L = [c, [n[0], n[1]]],
    D = P.solid();
  if (even(L, 2).every((q) => P.val(D, q[0], q[1]) > 2.2)) return P.lay(even(L, 6), cls);
  return P.join(c, cls, { wind: 0.2 });
}
/** A building beside a way, front to the way, with its own short approach. */
function front(
  P,
  type,
  w,
  d,
  { gap = 3.5, cls = null, score = () => 0, o = {}, margin = 1.5, tieW = 2.2, apart = 60 } = {},
) {
  const c = [];
  for (const p of P.paths) {
    if (p.cls === 'trail' || p.cls === 'bridge' || (cls && !cls.includes(p.cls))) continue;
    P.beside(
      p,
      14,
      gap + d / 2,
      (x, z, yaw, e, k) => {
        if (P.occ[P.R.at(x, z)] === 0)
          c.push([score(x, z) + hash01(x, z, P.seed) * 0.6 + (P.val(P.room(), x, z) > 14 ? 0.3 : 0), x, z, yaw, p.w]);
      },
      { both: true },
    );
  }
  c.sort((a, b) => b[0] - a[0]);
  let n = 0;
  for (const [, x, z, yaw, pw] of c) {
    if (n++ > 400) break;
    if (P.builds.some((b) => b.t === type && Math.hypot(b.x - x, b.z - z) < apart)) continue;
    if (!P.fits(rect(x, z, yaw, w, d), margin)) continue;
    const b = P.build(type, x, z, yaw, w, d, o);
    if (tieW) {
      const q0 = rot(x, z, yaw, 0, d / 2 + 0.3),
        q1 = rot(x, z, yaw, 0, d / 2 + gap + pw / 2);
      P.lay([q0, q1], 'side', { w: tieW });
    }
    return b;
  }
  return null;
}
/** Toilets, kiosk, shelters, drinking fountains: numbers by size. */
function facilities(P, { wc = 1, shelter = 1, cafe = 0, kiosk = 0, play = 1, big = 0 } = {}) {
  P.weld();
  const ha = P.area_ / 1e4,
    m = P.gates[0];
  if (cafe)
    front(P, 'cafe', 17, 11, {
      score: (x, z) => (P.ponds.length ? -Math.abs(P.val(wetD(P), x, z) - 16) / 30 : 0),
      cls: ['main', 'side', 'approach'],
    });
  for (let i = 0; i < Math.max(1, Math.round((ha / 16) * wc)); i++)
    front(P, 'wc', 8, 5, { apart: 230, score: (x, z) => (i ? 0 : m ? -Math.hypot(x - m.x, z - m.z) / 200 : 0) });
  for (let i = 0; i < Math.max(1, Math.round((ha / 14) * shelter)); i++)
    front(P, i % 3 === 2 ? 'pergola' : 'azumaya', i % 3 === 2 ? 11 : 6, i % 3 === 2 ? 4 : 6, {
      apart: 150,
      score: (x, z) => (P.ponds.length && i % 2 ? -Math.abs(P.val(wetD(P), x, z) - 10) / 20 : 0),
    });
  if (kiosk) front(P, 'kiosk', 6, 4, { score: (x, z) => (m ? -Math.abs(Math.hypot(x - m.x, z - m.z) - 60) / 80 : 0) });
  for (let i = 0; i < Math.round((ha / 30) * play) + (play ? 1 : 0) && i < 4; i++)
    playground(P, i ? 13 : 17 + big, i ? null : m && [m.x + m.dx * 90, m.z + m.dz * 90]);
}
const wetD = (P) => {
  if (P._wn !== P.ponds.length) {
    P._w = P.R.edt((k) => P.use[k] === 2);
    P._wn = P.ponds.length;
  }
  return P._w;
};
/** Lamps, benches, bins, boards along the ways. */
function furnish(
  P,
  { lamp = 'lamp_globe', bench = 32, lampStep = 30, bins = true, seat = 'bench', trailLamps = false } = {},
) {
  for (const p of P.paths) {
    if (p.cls === 'trail' || p.cls === 'cart' || p.w < 2.3 || polyLen(p.pts) < 14) continue;
    const big = p.w > 4.4;
    if (lamp && (big || trailLamps || p.id % 2 === 0))
      P.beside(
        p,
        lampStep * (big ? 1 : 1.25),
        0.7,
        (x, z, yaw) => {
          if (P.spare(x, z, 0.35, 0.45)) P.prop(lamp, x, z, yaw, 0.4);
        },
        { from: 9 },
      );
    if (bench)
      P.beside(
        p,
        bench,
        0.75,
        (x, z, yaw, e, k) => {
          if (P.spare(x, z, 0.95, 0.4)) {
            P.prop(seat, x, z, yaw, 1);
            if (bins && k % 3 === 1) {
              const q = [x - Math.cos(yaw) * 1.9, z + Math.sin(yaw) * 1.9];
              if (P.spare(q[0], q[1], 0.4, 0.4)) P.prop('bin', q[0], q[1], yaw, 0.6);
            } else if (k % 7 === 3) {
              const q = [x - Math.cos(yaw) * 2, z + Math.sin(yaw) * 2];
              if (P.spare(q[0], q[1], 0.5, 0.4)) P.prop('park_tap', q[0], q[1], yaw, 0.6);
            }
          }
        },
        { from: bench * 0.6 },
      );
  }
  P.gates.forEach((g, i) => {
    if (!g.w) return;
    const nx = g.dz,
      nz = -g.dx,
      w = g.w / 2;
    for (const [u, v, id, r, f] of [
      [w + 1.6, 9, 'map_board', 1, 1],
      [-w - 1.6, 9, i % 3 === 0 ? 'vending_pair' : 'park_board', 1.2, 1],
      [-w - 1.5, 12.4, 'bin', 0.6, 0],
    ]) {
      const x = g.x + nx * u + g.dx * v,
        z = g.z + nz * u + g.dz * v,
        yaw = f
          ? Math.atan2(-g.dx * 0.9 - nx * Math.sign(u) * 0.5, -g.dz * 0.9 - nz * Math.sign(u) * 0.5)
          : Math.atan2(-nx * Math.sign(u), -nz * Math.sign(u));
      if (P.spare(x, z, r * 0.8, 0.3)) P.prop(id, x, z, yaw, r);
    }
    if (g.w > 3.4)
      for (const u of g.w > 5 ? [-1.7, 0, 1.7] : [-0.85, 0.85])
        P.prop('bollard', g.x + nx * u + g.dx * 7, g.z + nz * u + g.dz * 7, 0, 0.2);
  });
}
/** Scattered plants. pal: species of groves, code 0 = background with share p0 of its places. */
const WOOD = ['forest_tree', 'forest_tree', 'forest_tree', 'forest_tree', 'forest_cedar'];
function plant(
  P,
  {
    pal = ['tree_zelkova', 'tree_camphor', 'tree_sakura', 'tree_round_s'],
    p0 = 0.24,
    belt = 13,
    beltPal = null,
    wood = WOOD,
    bush = 0.12,
    bamboo = false,
  } = {},
) {
  const g = 6.2,
    O = P.rim(),
    H = P.hard(),
    b = P.box,
    S = P.slope;
  const pick = (l, x, z, r) =>
    l[Math.min(l.length - 1, Math.floor(((N.s2(x / 60 + 5, z / 60 - 3) * 0.5 + 0.5) * 0.65 + r * 0.35) * l.length))];
  for (let j = Math.floor(b.z0 / g); j <= b.z1 / g; j++)
    for (let i = Math.floor(b.x0 / g); i <= b.x1 / g; i++) {
      const h = hashN(i, j, 61),
        x = (i + 0.5 + ((h & 1023) / 1024 - 0.5) * 0.78) * g,
        z = (j + 0.5 + (((h >>> 10) & 1023) / 1024 - 0.5) * 0.78) * g,
        k = P.R.at(x, z);
      if (k < 0 || P.occ[k] !== 0 || S[k] > 0.8) continue;
      const u = P.use[k];
      if (u && u !== 5 && u !== 1) continue;
      const c = P.veg[k],
        o = O[k];
      if (o < 2.6 || H[k] < 2.6) continue;
      const r = hash01(i, j, 62),
        q = hash01(i, j, 63),
        gap = P.pathGap(x, z),
        sc = 0.84 + 0.3 * hash01(i, j, 64);
      if (gap < 1.2) continue;
      if (belt && o < belt && c !== 3 && c !== 9 && H[k] > 3) {
        if (r < 0.72) {
          if (gap > 5 && q < 0.7) P.tree(wood[Math.floor(q * 6.9) % wood.length], x, z, sc * 0.95, 2, 2.3);
          else P.tree(pick(beltPal || pal, x, z, q), x, z, sc * 0.92, 1.2, 2.6);
        } else if (gap > 0.9 && r < 0.9) P.tree('bush_a', x, z, sc * 1.2, 0.9, 0.8);
        continue;
      }
      switch (c) {
        case 1:
          if (r < 0.66) {
            if (gap < 7 && q < 0.4) P.tree(pick(pal, x, z, q * 2.5), x, z, sc, 1.3, 2.6);
            else P.tree(wood[Math.floor(q * wood.length)], x, z, sc * 1.1, 1.8, 2.2);
          }
          break;
        case 2:
          if (r < 0.52) P.tree(pick(pal, x, z, q), x, z, sc, 1.2, 3);
          else if (r < 0.52 + bush) P.tree(q < 0.5 ? 'bush_a' : 'bush_b', x, z, sc * 1.2, 0.9, 0.9);
          break;
        case 3:
          break;
        case 9:
          break;
        case 4:
          if (r < 0.022) P.tree(pick(pal, x, z, q), x, z, sc * 1.08, 1.6, 4.4);
          break;
        case 5:
          if (r < 0.5) P.tree('tree_pine', x, z, sc * (0.7 + 0.5 * q), 1.2, 2.4);
          else if (r < 0.62) P.tree('bush_b', x, z, 1 + q * 0.8, 0.8, 0.8);
          break;
        case 6:
          if (r < 0.5) P.tree('tree_sakura', x, z, sc * 1.02, 1.3, 3.1);
          break;
        case 7:
          if (r < 0.97) P.tree(gap < 6 ? 'tree_bamboo' : 'forest_bamboo', x, z, sc, 1.2, 1.9);
          break;
        case 8:
          if ((i + j) % 1 === 0 && r < 0.72) P.tree('tree_sakura', x, z, sc * 0.62, 1.1, 2.2);
          break;
        default: {
          const cl = N.s2(x / 75, z / 75) * 0.5 + 0.5;
          if (r < p0 * (0.25 + 1.7 * cl)) P.tree(pick(pal, x, z, q), x, z, sc, 1.3, 3);
          else if (r > 1 - bush * 0.5 * cl) P.tree(q < 0.5 ? 'bush_a' : 'bush_b', x, z, sc * 1.25, 0.9, 0.9);
        }
      }
    }
  void bamboo;
}
/** Lawns: rounded meadows on the free places, trees only here and there. */
function lawns(P, n, { min = 26, max = 80, kind = 'lawn', code = 4 } = {}) {
  const out = [],
    R = P.R,
    F0 = new Float32Array(R.n);
  for (let i = 0; i < n; i++) {
    const F = R.edt((k) => P.occ[k] > 0 || P.use[k] > 0 || P.veg[k] > 0);
    let b = null;
    for (let j = 0; j < R.nz; j += 3)
      for (let q = 0; q < R.nx; q += 3) {
        const k = j * R.nx + q;
        if (!b || F[k] > b[0]) b = [F[k], R.X(q), R.Z(j)];
      }
    if (!b || b[0] < min) break;
    // the meadow fills its place between the ways, its edge stays a few metres off
    const r = Math.min(max, b[0] * 1.5),
      hem = Math.min(7, b[0] * 0.25);
    F0.fill(-1);
    const [, , i0, i1, j0, j1] = [
      0,
      0,
      Math.max(1, Math.floor((b[1] - R.x0 - r * 1.4) / R.res)),
      Math.min(R.nx - 2, Math.ceil((b[1] - R.x0 + r * 1.4) / R.res)),
      Math.max(1, Math.floor((b[2] - R.z0 - r * 1.4) / R.res)),
      Math.min(R.nz - 2, Math.ceil((b[2] - R.z0 + r * 1.4) / R.res)),
    ];
    for (let j = j0; j <= j1; j++)
      for (let q = i0; q <= i1; q++) {
        const k = j * R.nx + q,
          x = R.X(q),
          z = R.Z(j),
          d = Math.hypot(x - b[1], z - b[2]);
        F0[k] = Math.min(F[k] - hem, r * (1 + 0.28 * N.s2(x / 48 + i, z / 48)) - d);
      }
    const L = R.contour(F0, 0).find((l) => signedArea(l) > 0 && inPoly(l, b[1], b[2]));
    if (!L) {
      P.R.poly(P.veg, circle(b[1], b[2], b[0] * 0.8), code);
      continue;
    }
    let p = even([...L, L[0]], 7);
    p.pop();
    for (let t = 0; t < 2; t++)
      p = p.map((q, k) => {
        const a = p[(k + p.length - 1) % p.length],
          c = p[(k + 1) % p.length];
        return [(a[0] + 2 * q[0] + c[0]) / 4, (a[1] + 2 * q[1] + c[1]) / 4];
      });
    P.lawn(p, kind, code);
    out.push({ x: b[1], z: b[2], r });
  }
  return out;
}
/** Cross links between far apart places of the ways, so that no big area stays without one. */
function cross(P, n, cls, { wind = 1.1, reach = 95, min = 26 } = {}) {
  let m = 0;
  const main = P.paths.filter((p) => p.cls !== 'bridge' && p.cls !== 'bike');
  if (!main.length) return 0;
  for (let i = 0; i < n * 5 && m < n; i++) {
    const D = P.R.edt((k) => P.use[k] === 1 || P.occ[k] > 0 || P.use[k] === 2 || P.use[k] === 3),
      R = P.R;
    let b = null;
    for (let j = 1; j < R.nz; j += 4)
      for (let q = 1; q < R.nx; q += 4) {
        const k = j * R.nx + q;
        if (P.val(P.solid(), R.X(q), R.Z(j)) > 6 && (!b || D[k] > b[0])) b = [D[k], R.X(q), R.Z(j)];
      }
    if (!b || b[0] < reach / 2) break;
    const c = [b[1], b[2]],
      a = P.f(0, TAU),
      ends = [];
    for (let t = 0; t < 8; t++) {
      const g = a + t * 0.785;
      let hit = null;
      for (let s = b[0] * 0.8; s < 420; s += 3) {
        const x = c[0] + Math.cos(g) * s,
          z = c[1] + Math.sin(g) * s,
          k = R.at(x, z);
        if (k < 0 || P.occ[k] > 1) break;
        if (P.use[k] === 1) {
          hit = [x, z, g];
          break;
        }
      }
      if (hit && ends.every((e) => Math.cos(e[2] - g) < 0.2)) ends.push(hit);
      if (ends.length === (i % 2 ? 3 : 2)) break;
    }
    let ok = 0;
    const first = P.join(c, cls, { wind, sd: i * 3 + 1 });
    if (first) ok++;
    for (const e of ends) ok += P.link(c, e, cls, { wind, sd: i * 7 + 2, min });
    if (!ok) break;
    m++;
  }
  return m;
}
/** Small trails through the woods. */
const trails = (P, n) => cross(P, n, 'trail', { wind: 2.2, reach: 62, min: 20 });
/** Raised lookout: a grassy hill with steps on two sides and a deck on top. */
function hill(P, r = 26, h = 6, o = {}) {
  const s = P.spot(r * 2.3, r * 2.3, { margin: 3, step: 14, ...o });
  if (!s) return null;
  const a = o.dir ?? P.f(0, TAU);
  P.builds.push({ t: 'hill', x: s.x, z: s.z, yaw: a, w: r * 2, d: r * 2, h, seed: 7 });
  P.R.poly(P.use, circle(s.x, s.z, r + 1), 3, 1);
  P.dirty();
  for (const e of [0, 1]) {
    const g = a + e * Math.PI,
      q = [s.x + Math.sin(g) * (r + 0.6), s.z + Math.cos(g) * (r + 0.6)],
      q2 = [s.x + Math.sin(g) * (r + 6.5), s.z + Math.cos(g) * (r + 6.5)];
    const j = P.join(q2, 'side', { wind: 0.3, sd: e });
    if (j) P.lay([q, q2], 'side');
  }
  return s;
}
/** Rocks along a shore. */
function stones(P, W, step = 7, id = 'park_rock') {
  for (const l of [W.p, ...W.holes]) {
    const p = even([...l, l[0]], step);
    p.forEach((q, i) => {
      const h = hash01(q[0], q[1]);
      if (h > 0.6) return;
      const a = p[Math.max(0, i - 1)],
        b = p[Math.min(p.length - 1, i + 1)],
        L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
        x = q[0] + ((b[1] - a[1]) / L) * 0.9,
        z = q[1] - ((b[0] - a[0]) / L) * 0.9;
      if (P.pathGap(x, z) > 1.2) P.prop(id, x, z, h * 20, 1, 0.7 + h);
    });
  }
}
/** Water plants in the shallow edge of a pond. */
function reeds(P, W, step = 2.6, id = 'park_reeds', share = 0.5, inn = 1.7) {
  for (const l of [W.p]) {
    const p = even([...l, l[0]], step);
    for (let i = 1; i + 1 < p.length; i++) {
      const q = p[i],
        a = p[i - 1],
        b = p[i + 1],
        L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      if (N.s2(q[0] / 23, q[1] / 23) * 0.5 + 0.5 > share) continue;
      const x = q[0] - ((b[1] - a[1]) / L) * inn,
        z = q[1] + ((b[0] - a[0]) / L) * inn;
      if (P.pathGap(x, z) > 0.8 && !P.bridges.some((B) => Math.hypot(B.x - x, B.z - z) < 6))
        P.boards.push([id, x, z, W.lv - 0.12]);
    }
  }
}
const pondRows = (P, W, sp, step = 9) => {
  const p = even([...W.p, W.p[0]], step);
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1],
      b = p[i],
      L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      nx = (b[1] - a[1]) / L,
      nz = -(b[0] - a[0]) / L;
    P.tree(sp, b[0] + nx * 3.2, b[1] + nz * 3.2, 0.95 + 0.15 * hash01(b[0], b[1]), 1, 2.8);
  }
};
/** A court or pitch with its lines, seen from the middle, u along yaw's x axis. */
function pitch(P, type, x, z, yaw) {
  const R = (u, v, w, d) => {
      const c = rot(x, z, yaw, u, v);
      return rect(c[0], c[1], yaw, w, d);
    },
    ln = (u, v, w, d, k = 'line') => P.areas.push({ k, p: R(u, v, w, d), m: 1 }),
    ring = (r, t = 0.12, u = 0, v = 0) => {
      const c = rot(x, z, yaw, u, v);
      P.areas.push({ k: 'line', p: circle(c[0], c[1], r, 24), holes: [circle(c[0], c[1], r - t, 24)], m: 1 });
    },
    box = (w, d, t = 0.12, u = 0, v = 0) =>
      P.areas.push({ k: 'line', p: R(u, v, w, d), holes: [R(u, v, w - t * 2, d - t * 2)], m: 1 }),
    at = (id, u, v, a = 0, r = 1, s = 1) => {
      const c = rot(x, z, yaw, u, v);
      P.prop(id, c[0], c[1], yaw + a, r, s);
    };
  if (type === 'football') {
    P.area('turf', R(0, 0, 113, 76), 3, 1.5);
    box(105, 68, 0.14);
    ln(0, 0, 0.14, 67.7);
    ring(9.15, 0.14);
    for (const s of [-1, 1]) {
      P.areas.push({ k: 'line', p: R(s * 44.3, 0, 16.4, 40.3), holes: [R(s * 44.37, 0, 16.26, 40.02)], m: 1, cut: 1 });
      at('park_goal', s * 53.2, 0, (-s * Math.PI) / 2, 3);
    }
  }
  if (type === 'baseball') {
    const H = [-34, 34];
    P.area(
      'turf',
      orient(
        [
          [-46, 46],
          [-46, -52],
          [-30, -62],
          [10, -58],
          [44, -44],
          [58, -10],
          [62, 30],
          [52, 46],
        ].map(([u, v]) => rot(x, z, yaw, u, v)),
      ),
      3,
      1.5,
    );
    const D = [
      [0, 0],
      [27.4, 0],
      [27.4, -27.4],
      [0, -27.4],
    ].map(([u, v]) => rot(x, z, yaw, H[0] + u, H[1] + v));
    P.area(
      'clay',
      orient(
        [
          [-5, 5],
          [31, 5],
          [38, -14],
          [32, -32],
          [14, -38],
          [-5, -31],
        ].map(([u, v]) => rot(x, z, yaw, H[0] + u, H[1] + v)),
      ),
      0,
    );
    for (const q of D) P.areas.push({ k: 'line', p: rect(q[0], q[1], yaw, 0.7, 0.7), m: 1 });
    for (const [a, b] of [
      [
        [0, 0],
        [86, 0],
      ],
      [
        [0, 0],
        [0, -86],
      ],
    ])
      ln(
        H[0] + (a[0] + b[0]) / 2,
        H[1] + (a[1] + b[1]) / 2,
        Math.abs(b[0] - a[0]) + 0.12 - (b[0] ? 2 : 0),
        Math.abs(b[1] - a[1]) + 0.12 - (b[1] ? 2 : 0),
      );
    at('park_backstop', H[0] - 5.4, H[1] + 5.4, (Math.PI * 3) / 4, 4);
  }
  if (type === 'tennis') {
    P.area('court', R(0, 0, 18, 36), 3, 1);
    box(10.97, 23.77, 0.09);
    ln(0, 6.4, 8.05, 0.09);
    ln(0, -6.4, 8.05, 0.09);
    ln(0, 0, 0.09, 12.6);
    for (const s of [-4.12, 4.12]) ln(s, 0, 0.09, 23.5);
    at('park_net', 0, 0, 0, 0.1);
  }
  if (type === 'basket') {
    P.area('court', R(0, 0, 30, 17), 3, 1);
    box(28, 15, 0.1);
    ln(0, 0, 0.1, 14.7);
    ring(1.8, 0.1);
    for (const s of [-1, 1]) {
      P.areas.push({ k: 'line', p: R(s * 11, 0, 5.7, 4.9), holes: [R(s * 11, 0, 5.5, 4.7)], m: 1 });
      at('park_hoop', s * 13.9, 0, (-s * Math.PI) / 2, 0.6);
    }
  }
  if (type === 'track') {
    P.areas.push({ k: 'track', p: stadium(x, z, yaw, 84.4, 46.5), holes: [stadium(x, z, yaw, 84.4, 36.5)] });
    P.area('turf', stadium(x, z, yaw, 84.4, 36.5), 0);
    P.R.poly(P.use, stadium(x, z, yaw, 84.4, 47), 3, 1);
    P.dirty();
    for (let i = 1; i < 8; i++)
      P.areas.push({
        k: 'line',
        p: stadium(x, z, yaw, 84.4, 36.5 + i * 1.25 + 0.04),
        holes: [stadium(x, z, yaw, 84.4, 36.5 + i * 1.25 - 0.04)],
        m: 2,
      });
    box(100, 64, 0.14);
    ln(0, 0, 0.14, 63.7);
    ring(9.15, 0.14);
    for (const s of [-1, 1]) at('park_goal', s * 50.6, 0, (-s * Math.PI) / 2, 3);
  }
}
const PITCH = { football: [116, 79], baseball: [112, 112], tennis: [19, 37], basket: [32, 19], track: [181, 97] };
/** Finds room for a pitch near the ways to come. */
function field(P, type, o = {}) {
  const [w, d] = PITCH[type],
    s = P.spot(w, d, { margin: 4, step: 9, ...o });
  if (!s) return null;
  pitch(P, type, s.x, s.z, s.yaw);
  s.type = type;
  s.w = w;
  s.d = d;
  return s;
}
/** Block of n tennis courts with one fence around it. */
function tennis(P, n, o = {}) {
  const w = n * 18.6 + 1,
    d = 38,
    s = P.spot(w + 2, d + 2, { margin: 4, step: 9, ...o });
  if (!s) return null;
  for (let i = 0; i < n; i++) {
    const c = rot(s.x, s.z, s.yaw, (i - (n - 1) / 2) * 18.6, 0);
    pitch(P, 'tennis', c[0], c[1], s.yaw);
  }
  fenceRect(P, s, w + 1.2, d + 1.4, 'fence', [[0, 1]]);
  s.w = w;
  s.d = d;
  return s;
}
/** Fence around a rectangle with gaps of 3 m in the given sides ([u, side]). */
function fenceRect(P, s, w, d, kind = 'fence', gates = []) {
  const c = [
    [-w / 2, d / 2],
    [w / 2, d / 2],
    [w / 2, -d / 2],
    [-w / 2, -d / 2],
  ];
  for (let i = 0; i < 4; i++) {
    const a = c[i],
      b = c[(i + 1) % 4],
      g = gates.find((q) => (q[1] > 0 ? i === 0 : i === 2)),
      put = (p, q) =>
        P.lines.push({
          k: kind,
          p: [rot(s.x, s.z, s.yaw, ...p), rot(s.x, s.z, s.yaw, ...q)].map((v) =>
            v.map((e) => Math.round(e * 100) / 100),
          ),
        });
    if (g) {
      const m = [(a[0] + b[0]) / 2, a[1]],
        dir = Math.sign(b[0] - a[0]);
      put(a, [m[0] - 1.5 * dir, a[1]]);
      put([m[0] + 1.5 * dir, a[1]], b);
    } else put(a, b);
  }
}
const padAxis = (P) => P.pads[0];

// ------------------------------------------------------------------------------------------------ the designs
export const DESIGNS = {
  /** English landscape park: lake with island, meadows, groves, winding ways. */
  english(P) {
    P.enter(Math.min(9, 4 + Math.round(P.area_ / 12e4)), 150);
    const h = heart(P),
      a = Math.min(h.r * 0.52, 34 + P.area_ / 7000),
      off = h.r * 0.16,
      W = P.pond(h.x + Math.cos(P.seed) * off, h.z + Math.sin(P.seed) * off, a * 1.25, a * 0.72, P.f(0, 3), {
        rough: 0.32,
        islands: 1 + (P.area_ > 4e5 ? 1 : 0),
      });
    if (P.area_ > 4.5e5) {
      const q = heart(P);
      P.pond(q.x, q.z, Math.min(46, q.r * 0.42), Math.min(26, q.r * 0.26), P.f(0, 3), { rough: 0.3, sd: 4 });
    }
    P.loops(Math.min(34, P.reach * 0.3), 'main', { max: 1 });
    P.shore(6.5, 'side');
    P.connect();
    for (const w of P.ponds)
      P.join([w.p[0][0] + (w.p[0][0] - w.x) * 0.25, w.p[0][1] + (w.p[0][1] - w.z) * 0.25], 'side', {
        only: (q) => q.cls === 'main',
        wind: 0.4,
      });
    if (W) P.islands(W, 'arch');
    const m = P.gates[0];
    if (m) {
      const s = P.spot(46, 32, {
        margin: 5,
        score: (x, z) => -Math.hypot(x - m.x - m.dx * 80, z - m.z - m.dz * 80) / 60,
      });
      if (s && parterre(P, s.x, s.z, s.yaw, 46, 32)) {
        tie(P, rot(s.x, s.z, s.yaw, 0, 16.5));
        tie(P, rot(s.x, s.z, s.yaw, 0, -16.5));
      }
    }
    if (P.area_ > 5e5) {
      const g = P.house('glasshouse', 44, 20, {
        margin: 8,
        score: (x, z) => -Math.abs(P.val(P.rim(), x, z) - 55) / 40,
      });
      if (g) tie(P, rot(g.x, g.z, g.yaw, 0, 14));
    }
    cross(P, 5, 'side');
    facilities(P, { cafe: 1, kiosk: 1 });
    lawns(P, 4 + Math.round(P.area_ / 9e4));
    for (let i = 0; i < 3; i++) lawns(P, 1, { kind: 'moss', code: 1, max: 42, min: 16 });
    for (const w of P.ponds) {
      stones(P, w, 11);
      reeds(P, w, 3, 'park_reeds', 0.35);
    }
    if (W) pondRows(P, W, 'tree_sakura', 10);
    furnish(P);
    P.border('hedge');
    plant(P, { pal: ['tree_zelkova', 'tree_camphor', 'tree_sakura', 'tree_ginkgo', 'tree_cedar'], p0: 0.3 });
  },
  /** Stroll garden around a pond with many bays, tea houses, lanterns, clipped shrubs and pines. */
  japanese(P) {
    P.enter(Math.min(4, 2 + Math.round(P.area_ / 25e4)), 200);
    const h = heart(P),
      a = Math.min(h.r * 0.62, 30 + P.area_ / 4200);
    const W = P.pond(h.x, h.z, a * 1.2, a * 0.78, P.f(0, 3), {
        rough: 0.5,
        islands: a > 34 ? 3 : 2,
        margin: 12,
        edge: 'rock',
      }),
      big = P.area_ > 2.2e5;
    if (big) {
      const q = heart(P);
      P.pond(q.x, q.z, q.r * 0.45, q.r * 0.3, P.f(0, 3), { rough: 0.45, islands: 1, edge: 'rock', sd: 3 });
    }
    P.loops(Math.min(26, P.reach * 0.26), 'main', { w: 3.6, kind: 'side', max: 1 });
    P.shore(5, 'side', { w: 2.4 });
    P.connect((g) => ({ cls: 'main', w: g.main ? 4.5 : 3.4, kind: 'side', wind: 1.2 }));
    for (const w of P.ponds) {
      P.join([w.p[3][0] * 1.0 + (w.p[3][0] - w.x) * 0.22, w.p[3][1] + (w.p[3][1] - w.z) * 0.22], 'side', {
        only: (q) => q.cls === 'main',
        wind: 0.8,
      });
      P.islands(w, w === W ? 'red' : 'plank', 2.2);
    }
    hill(P, big ? 24 : 15, big ? 5.5 : 3.6, { score: (x, z) => (W ? -Math.abs(P.val(wetD(P), x, z) - 34) / 30 : 0) });
    for (let i = 0; i < (big ? 3 : 1); i++)
      front(P, 'teahouse', 13, 9, { gap: 4, apart: 120, score: (x, z) => -Math.abs(P.val(wetD(P), x, z) - 17) / 12 });
    cross(P, 4, 'side', { wind: 1.8 });
    trails(P, big ? 5 : 2);
    facilities(P, { play: 0, wc: 0.7 });
    const s = P.spot(big ? 60 : 30, big ? 26 : 16, { margin: 2, step: 12 });
    if (s) {
      P.area('iris', P.blob(s.x, s.z, big ? 30 : 15, big ? 13 : 8, s.yaw, 0.1, 30, 5), 3, 0.5);
      for (let i = 0; i < (big ? 260 : 90); i++) {
        const u = P.f(-0.8, 0.8),
          v = P.f(-0.7, 0.7);
        if (u * u + v * v > 0.62) continue;
        const q = rot(s.x, s.z, s.yaw, u * (big ? 30 : 15), (Math.round(v * 5) / 5) * (big ? 13 : 8));
        P.plants.push([17, q[0], q[1], P.f(0.8, 1.2)]);
      }
    }
    for (const w of P.ponds) {
      stones(P, w, 3.4);
      const e = even([...w.p, w.p[0]], 17);
      e.forEach((q, i) => {
        if (i % 2) return;
        const u = q[0] + (q[0] - w.x) * 0.06,
          v = q[1] + (q[1] - w.z) * 0.06;
        if (P.spare(u, v, 0.7, 0.6))
          P.prop(i % 4 ? 'park_lantern' : 'park_yukimi', u, v, Math.atan2(w.x - u, w.z - v), 0.8);
      });
    }
    {
      const s2 = P.spot(40, 40, { margin: 1, step: 14 });
      if (s2) P.grow(circle(s2.x, s2.z, 26), 7);
    }
    lawns(P, 2, { max: 34, min: 14, code: 5 });
    lawns(P, 6, { max: 30, min: 12, kind: 'moss', code: 5 });
    for (const p of P.paths)
      if (p.cls !== 'bridge') {
        P.beside(p, 9, 0.9, (x, z) => {
          if (hash01(x, z, 4) < 0.5)
            for (let k = 0; k < 3; k++) {
              const u = x + P.f(-1.6, 1.6),
                v = z + P.f(-1.6, 1.6);
              if (P.spare(u, v, 0.5, 0.7)) {
                P.plants.push([18, u, v, P.f(0.8, 1.5)]);
                P.note(u, v, 0.6);
              }
            }
        });
        P.beside(
          p,
          34,
          0.8,
          (x, z, yaw) => {
            if (P.spare(x, z, 0.5, 0.4)) P.prop('park_lantern', x, z, yaw, 0.6);
          },
          { from: 20 },
        );
      }
    furnish(P, { lamp: 'lamp_andon', seat: 'bench_stone', bench: 48, lampStep: 24, bins: false });
    P.border('wall', 2.2);
    const m = P.gates[0];
    if (m)
      P.builds.push({
        t: 'kabuki',
        x: m.x + m.dx * 8,
        z: m.z + m.dz * 8,
        yaw: Math.atan2(-m.dx, -m.dz),
        w: m.w + 1.4,
        d: 2,
        seed: 3,
      });
    plant(P, {
      pal: ['tree_pine', 'tree_pine', 'tree_sakura', 'tree_zelkova', 'tree_round_s', 'tree_camphor'],
      p0: 0.42,
      bush: 0.3,
    });
  },
  /** Hill for cherry blossom viewing with lookouts, steps and a big playground. */
  hill(P) {
    P.enter(6, 110);
    const s = hill(P, Math.min(44, P.reach * 0.42), 9, { score: (x, z) => P.val(P.rim(), x, z) / 40 });
    hill(P, 24, 5);
    P.loops(26, 'main', { max: 1 });
    P.connect();
    if (s) for (const g of P.gates.slice(0, 2)) P.link([s.x, s.z + 1], [g.x + g.dx * 8, g.z + g.dz * 8], 'side');
    cross(P, 6, 'side', { reach: 80 });
    facilities(P, { play: 2, big: 5, cafe: 1, kiosk: 1 });
    const m = heart(P);
    P.build('monument', m.x, m.z, 0, 5, 5);
    tie(P, [m.x + 4.5, m.z]);
    lawns(P, 4, { max: 46, min: 16 });
    for (const p of P.paths) if (p.cls === 'main' || p.cls === 'side') P.avenue(p, 'tree_sakura', 9.5, 2.6, 0.98);
    furnish(P, { lamp: 'lamp_andon', lampStep: 22 });
    P.border('hedge');
    plant(P, { pal: ['tree_sakura', 'tree_sakura', 'tree_sakura', 'tree_zelkova'], p0: 0.4 });
  },
  /** Large meadow with one big tree, ginkgo avenue, canal with fountains, bicycle road, flower fields, boating pond. */
  meadow(P) {
    P.enter(7, 200, (g) => (g.dx < 0 ? 1.5 : 0));
    const g = door(P),
      h = heart(P),
      yaw = Math.atan2(g.dx, g.dz);
    P.lawn(P.blob(h.x, h.z, h.r * 0.52, h.r * 0.44, P.yaw, 0.06, 44), 'lawn', 3);
    P.R.poly(P.use, P.blob(h.x, h.z, h.r * 0.5, h.r * 0.42, P.yaw, 0.06, 44), 3);
    P.dirty();
    P.plants.push([0, h.x, h.z, 1.7]);
    P.note(h.x, h.z, 8);
    const c = [g.x + g.dx * 190, g.z + g.dz * 190],
      q = rect(g.x + g.dx * 115, g.z + g.dz * 115, yaw, 10, 130);
    if (P.fits(q, 3)) {
      P.pool(q);
      for (const u of [-1, 1]) {
        const a = rot(g.x, g.z, yaw, u * 15, 22),
          b = rot(g.x, g.z, yaw, u * 15, 205);
        for (const p of P.straight(a, b, 'main', { w: 5 })) P.avenue(p, 'tree_ginkgo', 7.5, 2, 1.02);
      }
      for (let i = 0; i < 5; i++)
        P.boards.push([
          'park_jet',
          g.x + g.dx * (62 + i * 26),
          g.z + g.dz * (62 + i * 26),
          P.ponds[P.ponds.length - 1].lv,
        ]);
    }
    void c;
    const w = heart(P),
      W = P.pond(w.x, w.z, w.r * 0.62, w.r * 0.42, P.f(0, 3), { rough: 0.3, islands: 1 });
    P.loops(20, 'bike', { max: 1 });
    P.loops(40, 'main', { max: 1 });
    P.shore(6, 'side');
    P.connect();
    if (W) {
      P.islands(W, 'arch');
      front(P, 'boathouse', 16, 9, { score: (x, z) => -Math.abs(P.val(wetD(P), x, z) - 14) / 8 });
    }
    hill(P, 30, 6);
    const k = 6;
    for (let i = 0; i < k; i++) {
      const s = P.spot(64, 34, { margin: 5, step: 14 });
      if (!s) break;
      ['bedred', 'bedyel', 'bedpin', 'bedvio', 'bedwhi', 'bedred', 'bedyel']
        .slice(i % 3, (i % 3) + 5)
        .forEach((b, j) => P.area(b, rect(...rot(s.x, s.z, s.yaw, 0, (j - 2) * 6.6), s.yaw, 62, 4.4), 3, 0.6));
      tie(P, rot(s.x, s.z, s.yaw, 0, 19.6));
    }
    cross(P, 7, 'side', { reach: 110 });
    facilities(P, { play: 1.6, big: 6, cafe: 1, kiosk: 1 });
    lawns(P, 6, { max: 70 });
    lawns(P, 4, { kind: 'moss', code: 1, max: 50, min: 18 });
    for (const p of P.paths) if (p.cls === 'main' && p.id % 2 && !p.done) P.avenue(p, 'tree_zelkova', 11, 2.6);
    furnish(P);
    P.border('hedge');
    plant(P, { p0: 0.26 });
  },
  /** Plum orchard with a tea house, tsubaki and a small stream pond. */
  plum(P) {
    P.enter(5, 170);
    const h = heart(P),
      W = P.pond(h.x, h.z, 36, 20, P.f(0, 3), { rough: 0.35, islands: 1, edge: 'rock' });
    P.loops(28, 'main', { w: 4.6, max: 1 });
    P.shore(5.5, 'side');
    P.connect();
    if (W) {
      P.join([W.p[0][0] + 5, W.p[0][1]], 'side', { only: (q) => q.cls === 'main' });
      P.islands(W, 'red');
    }
    front(P, 'teahouse', 14, 10, { gap: 4 });
    front(P, 'hall', 18, 11, { gap: 6 });
    cross(P, 8, 'side', { reach: 88 });
    facilities(P, { kiosk: 1 });
    hill(P, 22, 5);
    for (let i = 0; i < 9; i++)
      lawns(P, 1, { max: 62, min: 14, kind: i % 3 === 2 ? 'lawn' : 'meadow', code: i % 3 === 2 ? 4 : 8 });
    if (W) stones(P, W, 4);
    furnish(P, { lamp: 'lamp_andon' });
    P.border('bamboo');
    plant(P, { pal: ['tree_round_s', 'tree_pine', 'tree_zelkova'], p0: 0.3 });
  },
  /** A thousand cherry trees: rows on every way, blossom groves, meadows for picnics. */
  cherry(P) {
    P.enter(9, 160);
    const h = heart(P),
      W = P.pond(h.x, h.z, Math.min(74, h.r * 0.6), Math.min(36, h.r * 0.34), P.yaw + 0.4, { rough: 0.3, islands: 1 });
    P.loops(30, 'main', { max: 1 });
    if (P.reach > 120) P.loops(Math.min(105, P.reach * 0.62), 'main', { max: 1 });
    P.shore(7, 'main', { w: 4.4 });
    P.connect();
    if (W) {
      P.islands(W, 'red', 2.6);
      P.join([W.x + W.a * 1.3, W.z], 'main', { only: (q) => q.cls === 'main' && q.id < 2 });
    }
    cross(P, 6, 'side');
    facilities(P, { cafe: 1, kiosk: 1, play: 1.2 });
    hill(P, 26, 6);
    for (const p of P.paths) if (p.cls !== 'bridge') P.avenue(p, 'tree_sakura', 9, 2.7, 1.04);
    if (W) pondRows(P, W, 'tree_sakura', 8.6);
    for (let i = 0; i < 12; i++) lawns(P, 1, { max: 52, min: 15, code: i % 2 ? 6 : 4 });
    furnish(P, { lamp: 'lamp_andon', lampStep: 20 });
    P.border('low');
    plant(P, { pal: ['tree_sakura', 'tree_sakura', 'tree_sakura', 'tree_zelkova'], p0: 0.4, beltPal: ['tree_sakura'] });
  },
  /** Long lake with boats, an island shrine and woods on the slopes. */
  lake(P) {
    P.enter(9, 150);
    const h = heart(P),
      L = P.area_ / (P.reach * 4),
      W = P.pond(h.x, h.z, Math.min(210, L * 1.05), Math.min(62, h.r * 0.42), P.yaw, {
        rough: 0.34,
        islands: 3,
        margin: 16,
      });
    if (P.area_ > 5e5) {
      const q = heart(P);
      P.pond(q.x, q.z, q.r * 0.5, q.r * 0.3, P.f(0, 3), { rough: 0.4, islands: 1, sd: 5 });
    }
    P.loops(24, 'main', { max: 1 });
    P.shore(6, 'main', { w: 4 });
    P.connect();
    for (const w of P.ponds) {
      for (const e of [0, 0.5]) {
        const q = w.p[Math.floor(w.p.length * e)];
        P.join([q[0] + (q[0] - w.x) * 0.15, q[1] + (q[1] - w.z) * 0.15], 'side', {
          only: (p) => p.id === 0,
          wind: 0.8,
        });
      }
      P.islands(w, w === W ? 'red' : 'plank', 2.6);
    }
    if (W) {
      const i = W.holes.find((e) => e.used);
      if (i) {
        const b = bbox(i),
          x = (b.x0 + b.x1) / 2,
          z = (b.z0 + b.z1) / 2;
        P.builds.push({ t: 'hokora', x, z: z - 2.8, yaw: 0, w: 4, d: 4, seed: 1 });
        P.note(x, z - 2.8, 3);
      }
      front(P, 'boathouse', 18, 10, { score: (x, z) => -Math.abs(P.val(wetD(P), x, z) - 13) / 6 });
    }
    cross(P, 7, 'side');
    trails(P, 6);
    facilities(P, { cafe: 1, kiosk: 1, play: 1.3 });
    if (P.area_ > 6e5) {
      const s = field(P, 'track');
      if (s) tie(P, rot(s.x, s.z, s.yaw, 0, 50));
    }
    lawns(P, 4);
    lawns(P, 8, { kind: 'moss', code: 1, max: 60, min: 16 });
    for (const w of P.ponds) {
      stones(P, w, 9);
      reeds(P, w, 2.6, 'park_reeds', 0.4);
      pondRows(P, w, 'tree_sakura', 9);
    }
    furnish(P);
    P.border('hedge');
    plant(P, { pal: ['tree_zelkova', 'tree_camphor', 'tree_cedar', 'tree_ginkgo'], p0: 0.45 });
  },
  /** Park at the foot of the tower: straight walks to the pad, lawns, rose garden. */
  tower(P) {
    const p = padAxis(P);
    P.enter(10, 90);
    P.loops(24, 'main', { max: 1 });
    if (p) {
      const D = P.R.edt((k) => P.occ[k] === 6);
      P.loops(9, 'main', { field: D, max: 1, w: 7, soft: 1, keep: (l) => signedArea(l) < 0 });
    }
    P.connect((g, i) => ({
      cls: 'main',
      w: i < 2 ? 7 : 5,
      wind: 0.2,
      to: p ? [p.x + (g.x - p.x) * 0.36, p.z + (g.z - p.z) * 0.36] : null,
    }));
    if (p)
      for (let i = 0; i < 4; i++) {
        const a = p.yaw + (i * Math.PI) / 2,
          q = [p.x + Math.sin(a) * (p.d / 2 + 9), p.z + Math.cos(a) * (p.d / 2 + 9)];
        for (const l of P.straight(q, [q[0] + Math.sin(a) * 260, q[1] + Math.cos(a) * 260], 'main', { w: 6.5 })) {
          P.avenue(l, i % 2 ? 'tree_ginkgo' : 'tree_sakura', 8.5, 2.4);
          P.join([l.pts[l.pts.length - 1][0], l.pts[l.pts.length - 1][1]], 'main', { only: (e) => e.id < 1 });
        }
        const s = [q[0] + Math.sin(a) * 42, q[1] + Math.cos(a) * 42];
        square(P, s[0], s[1], 12, i ? 'bed' : 'fountain');
      }
    const s = P.spot(50, 30, { margin: 4 });
    if (s && parterre(P, s.x, s.z, s.yaw, 50, 30)) {
      tie(P, rot(s.x, s.z, s.yaw, 0, 15.5));
    }
    const w = heart(P);
    P.pond(w.x, w.z, w.r * 0.5, w.r * 0.32, 1, { rough: 0.3 });
    P.shore(5, 'side');
    for (const q of P.ponds)
      P.join([q.p[0][0] + (q.p[0][0] - q.x) * 0.3, q.p[0][1] + (q.p[0][1] - q.z) * 0.3], 'side', {
        only: (e) => e.cls === 'main',
      });
    cross(P, 5, 'side', { reach: 80 });
    facilities(P, { cafe: 1, kiosk: 1, play: 1.4 });
    lawns(P, 8, { max: 48, min: 15 });
    furnish(P, { lampStep: 24 });
    P.border('low');
    plant(P, { pal: ['tree_sakura', 'tree_zelkova', 'tree_ginkgo', 'tree_camphor'], p0: 0.3 });
  },
  /** City square garden: axis, fountains, parterres, double rows of trees, food trucks, stage. */
  plaza(P) {
    P.enter(8, 85, (g) => g.lane * 0.3);
    const g = door(P),
      h = heart(P),
      dir = Math.atan2(h.x - g.x, h.z - g.z),
      al = Math.round((dir - P.yaw) / (Math.PI / 2)) * (Math.PI / 2) + P.yaw,
      u = [Math.sin(al), Math.cos(al)],
      v = [u[1], -u[0]];
    const A = [
        ...P.straight([h.x, h.z], [h.x + u[0] * 500, h.z + u[1] * 500], 'main', { w: 11, kind: 'main' }),
        ...P.straight([h.x, h.z], [h.x - u[0] * 500, h.z - u[1] * 500], 'main', { w: 11, kind: 'main' }),
      ],
      C = [
        ...P.straight([h.x, h.z], [h.x + v[0] * 400, h.z + v[1] * 400], 'main', { w: 7 }),
        ...P.straight([h.x, h.z], [h.x - v[0] * 400, h.z - v[1] * 400], 'main', { w: 7 }),
      ];
    const r = Math.min(30, h.r * 0.42);
    square(P, h.x, h.z, r, 'fountain');
    for (const p of A) {
      P.avenue(p, 'tree_ginkgo', 8, 2.4, 1.02);
      const L = polyLen(p.pts);
      for (const s of [r + 34, r + 92])
        if (s + 16 < L) {
          const c = pointAt(p.pts, s);
          for (const e of [-1, 1]) parterre(P, c[0] + v[0] * e * 24, c[1] + v[1] * e * 24, al, 22, 32);
        }
    }
    for (const p of C) P.avenue(p, 'tree_zelkova', 9, 2.4);
    P.loops(16, 'main', { max: 1 });
    P.connect((g2, i) => ({ cls: 'main', w: i < 3 ? 7 : 5, wind: 0 }));
    for (const p of [...A, ...C]) {
      const e = p.pts[p.pts.length - 1];
      P.join([e[0], e[1]], 'main', { only: (q) => q.cls === 'main' && ![...A, ...C].includes(q), wind: 0 });
    }
    const s = P.spot(46, 34, { margin: 3, step: 8 });
    if (s) {
      P.area('plaza', s.poly, 4, 0.8);
      P.prop('park_stage', ...rot(s.x, s.z, s.yaw, 0, -11), s.yaw, 6);
      for (let i = 0; i < 3; i++)
        P.prop('park_foodtruck', ...rot(s.x, s.z, s.yaw, -14 + i * 9, 12.4), s.yaw + Math.PI, 3.2);
      for (let i = 0; i < 10; i++)
        P.prop('park_umbrella', ...rot(s.x, s.z, s.yaw, -16 + (i % 5) * 7.5, 1.5 + Math.floor(i / 5) * 4.6), i, 1.4);
      tie(P, rot(s.x, s.z, s.yaw, 0, 16), 'main');
    }
    const q = P.spot(40, 14, { margin: 3, step: 8 });
    if (q) {
      P.pool(q.poly);
      for (let i = -2; i < 3; i++)
        P.boards.push(['park_jet', ...rot(q.x, q.z, q.yaw, i * 7.4, 0), P.ponds[P.ponds.length - 1].lv]);
    }
    cross(P, 6, 'side', { reach: 64, wind: 0.2 });
    facilities(P, { cafe: 1, kiosk: 1 });
    lawns(P, 8, { max: 40, min: 13, code: 3 });
    furnish(P, { lamp: 'lamp_avenue', lampStep: 26, bench: 22 });
    P.border('low');
    plant(P, { pal: ['tree_zelkova', 'tree_ginkgo', 'tree_round_s'], p0: 0.28, belt: 9 });
  },
  /** Shrine wood: one broad gravel approach under torii, camphor forest, iris garden. */
  shrine(P) {
    let p = padAxis(P);
    P.enter(5, 190, (g) =>
      p ? (2.4 * Math.max(-1, Math.sin(p.yaw) * (g.x - p.x) + Math.cos(p.yaw) * (g.z - p.z))) / 500 : g.lane * 0.4,
    );
    const g0 = door(P);
    if (!p) {
      const h = heart(P, (x, z) => Math.hypot(x - g0.x, z - g0.z) * 0.12),
        yaw = Math.atan2(g0.x - h.x, g0.z - h.z),
        s = P.spot(78, 96, {
          yaws: [yaw, P.yaw, P.yaw + Math.PI, P.yaw + Math.PI / 2, P.yaw - Math.PI / 2],
          margin: 8,
          step: 12,
          score: (x, z, y) => Math.cos(y - yaw) - Math.hypot(x - h.x, z - h.z) / 90,
        });
      if (s) {
        P.build('shrine', s.x, s.z, s.yaw, 78, 96);
        p = { ...s, w: 78, d: 96 };
      }
    }
    const goal = p ? [p.x + Math.sin(p.yaw) * (p.d / 2 + 7), p.z + Math.cos(p.yaw) * (p.d / 2 + 7)] : null;
    if (goal) {
      square(P, goal[0] + Math.sin(p.yaw) * 9, goal[1] + Math.cos(p.yaw) * 9, 11, null, 'gravel');
      P.lay(
        [
          [p.x + Math.sin(p.yaw) * (p.d / 2 + 0.4), p.z + Math.cos(p.yaw) * (p.d / 2 + 0.4)],
          [goal[0] + Math.sin(p.yaw) * 9, goal[1] + Math.cos(p.yaw) * 9],
        ],
        'approach',
        { w: 10 },
      );
    }
    P.connect((g, i) =>
      i
        ? { cls: 'main', w: i === 1 ? 8 : 4.6, kind: 'approach', wind: 1 }
        : {
            cls: 'approach',
            w: 9.6,
            kind: 'approach',
            wind: 0.9,
            to: goal && [goal[0] + Math.sin(p.yaw) * 12, goal[1] + Math.cos(p.yaw) * 12],
          },
    );
    const main = P.paths.filter((q) => q.w > 7 && q.cls !== 'bridge');
    for (const q of main) {
      const L = polyLen(q.pts);
      if (L < 60) continue;
      const gates = [16, L * 0.55];
      for (const s of gates) {
        const a = pointAt(q.pts, s),
          b = pointAt(q.pts, s + 2);
        P.builds.push({
          t: 'torii',
          x: a[0],
          z: a[1],
          yaw: Math.atan2(b[0] - a[0], b[1] - a[1]),
          w: q.w + 1.6,
          d: 1.4,
          seed: q.id,
        });
      }
      P.beside(
        q,
        13,
        1.1,
        (x, z, yaw) => {
          if (P.spare(x, z, 0.6, 0.6)) P.prop('park_lantern', x, z, yaw, 0.8, 1.25);
        },
        { both: true, from: 8 },
      );
    }
    if (P.wet) P.shore(7, 'side', { water: true });
    else {
      const h = heart(P);
      const W = P.pond(h.x, h.z, 34, 20, 1, { rough: 0.35, islands: 1, edge: 'rock' });
      P.shore(6, 'side');
      if (W) {
        P.islands(W, 'red');
        stones(P, W, 4);
      }
    }
    for (const q of P.paths.filter((e) => e.ring)) void q;
    cross(P, 4, 'side', { reach: 130 });
    trails(P, 7);
    const s = P.spot(54, 24, { margin: 4 });
    if (s) {
      P.area('iris', P.blob(s.x, s.z, 27, 11, s.yaw, 0.1, 30, 5), 3, 0.5);
      for (let i = 0; i < 230; i++) {
        const u = P.f(-0.85, 0.85),
          v = Math.round(P.f(-0.7, 0.7) * 4) / 4;
        if (u * u + v * v > 0.68) continue;
        P.plants.push([17, ...rot(s.x, s.z, s.yaw, u * 27, v * 11), P.f(0.8, 1.2)]);
      }
      tie(P, rot(s.x, s.z, s.yaw, 0, 13));
    }
    facilities(P, { play: 0, wc: 0.6, shelter: 0.6 });
    front(P, 'hall', 20, 12, { gap: 6, cls: ['approach', 'main'] });
    for (const l of lawns(P, 1, { min: 40, max: 60 })) void l;
    P.R.poly(P.veg, P.poly, (k) => {
      if (!P.veg[k]) P.veg[k] = 1;
    });
    furnish(P, { lamp: 'lamp_andon', seat: 'bench_stone', bench: 60, bins: false });
    P.border('stone', 2.2);
    plant(P, {
      pal: ['tree_camphor', 'tree_camphor', 'tree_zelkova', 'tree_cedar'],
      wood: ['forest_tree', 'forest_tree', 'forest_tree', 'forest_cedar'],
    });
  },
  /** Outer gardens of the castle: broad gravel walks over the causeways, lawns with single pines, cherry trees along the moats. */
  castle(P) {
    P.enter(8, 260);
    const D = P.R.edt((k) => P.occ[k] === 5),
      pr = (P.prom = P.R.edt((k) => P.occ[k] > 0));
    void pr;
    P.connect((g) => ({ cls: 'approach', w: 8, kind: 'approach', wind: 0, to: [P.cx, P.cz] }));
    if (!P.paths.length) return DESIGNS.english(P);
    for (const l of P.loops(11, 'main', { field: D, max: 3, w: 5, min: 500, keep: () => true })) l.moat = true;
    for (const p of P.paths.filter((q) => q.moat)) {
      const e = p.pts[0];
      for (const f of [0, 0.25, 0.5, 0.75]) {
        const q = p.pts[Math.floor((p.pts.length - 1) * f)];
        void e;
        P.join([q[0], q[1]], 'main', { only: (o) => o !== p && !o.moat, wind: 0 });
      }
    }
    cross(P, 16, 'main', { reach: 150, wind: 0.6 });
    cross(P, 12, 'side', { reach: 96 });
    for (const g of P.gates) {
      const s = front(P, 'yagura', 15, 11, {
        gap: 8,
        cls: ['approach'],
        apart: 200,
        tieW: 0,
        score: (x, z) => -Math.hypot(x - g.x - g.dx * 100, z - g.z - g.dz * 100) / 60,
      });
      void s;
    }
    for (let i = 0; i < 3; i++) front(P, 'hall', 24, 13, { gap: 8, apart: 260 });
    const s = P.spot(92, 64, { margin: 5, step: 16 });
    if (s && parterre(P, s.x, s.z, s.yaw, 92, 64)) {
      tie(P, rot(s.x, s.z, s.yaw, 0, 33), 'side');
      tie(P, rot(s.x, s.z, s.yaw, 0, -33), 'side');
    }
    const h = heart(P),
      W = P.pond(h.x, h.z, Math.min(70, h.r * 0.5), Math.min(40, h.r * 0.32), 0.5, {
        rough: 0.4,
        islands: 2,
        edge: 'rock',
      });
    P.shore(6, 'side');
    if (W) {
      P.islands(W, 'red');
      stones(P, W, 4);
      P.join([W.p[0][0] + (W.p[0][0] - W.x) * 0.2, W.p[0][1] + (W.p[0][1] - W.z) * 0.2], 'side', {
        only: (q) => q.cls === 'main',
      });
      front(P, 'teahouse', 14, 10, { score: (x, z) => -Math.abs(P.val(wetD(P), x, z) - 16) / 10 });
    }
    facilities(P, { cafe: 1, kiosk: 1, wc: 0.5, shelter: 0.6, play: 0.25 });
    lawns(P, 12, { max: 95, min: 30, code: 5, kind: 'lawn' });
    P.R.poly(P.veg, P.poly, (k) => {
      if (P.veg[k] === 5) P.veg[k] = hash01(k, 3) < 0.4 ? 5 : 3;
    });
    lawns(P, 10, { max: 70, min: 20 });
    lawns(P, 8, { kind: 'moss', code: 1, max: 80, min: 16 });
    for (const p of P.paths)
      if (p.moat) P.avenue(p, 'tree_sakura', 9.5, 2.6, 1.05);
      else if (p.cls === 'approach') P.avenue(p, 'tree_pine', 12, 3, 1.05);
    furnish(P, { lampStep: 34, bench: 46 });
    plant(P, { pal: ['tree_pine', 'tree_zelkova', 'tree_camphor', 'tree_ginkgo'], p0: 0.24 });
  },
  /** Ruins of a hill castle: stone keep base, turrets, ramparts, cherry trees. */
  ruin(P) {
    P.enter(5, 120);
    const s = P.spot(44, 38, { margin: 9, step: 9, score: (x, z) => P.h(x, z) / 6 + P.val(P.rim(), x, z) / 60 });
    if (s) {
      P.build('keepbase', s.x, s.z, s.yaw, 34, 28);
    }
    P.loops(24, 'main', { max: 1 });
    P.connect();
    if (s) for (const e of [1]) tie(P, rot(s.x, s.z, s.yaw, 0, e * 18.5), 'main');
    for (let i = 0; i < 3; i++) front(P, 'yagura', 13, 10, { gap: 5, apart: 110 });
    front(P, 'hall', 26, 14, { gap: 7 });
    const h = heart(P),
      W = P.pond(h.x, h.z, h.r * 0.5, h.r * 0.3, 1, { rough: 0.2, edge: 'rock' });
    if (W) {
      P.shore(5, 'side');
      P.join([W.p[0][0] + (W.p[0][0] - W.x) * 0.3, W.p[0][1] + (W.p[0][1] - W.z) * 0.3], 'side', {
        only: (q) => q.cls === 'main',
      });
      stones(P, W, 4);
    }
    cross(P, 6, 'side', { reach: 72 });
    trails(P, 3);
    facilities(P, { kiosk: 1 });
    for (const l of P.loops(46, 'trail', { max: 1, min: 200 })) {
      P.line('stone', offsetLine(l.pts, -2.4), { gap: 0.8, min: 14 });
    }
    lawns(P, 6, { max: 40, min: 13 });
    for (const p of P.paths) if (p.cls === 'main') P.avenue(p, 'tree_sakura', 9, 2.6, 1);
    furnish(P, { lamp: 'lamp_andon' });
    P.border('stone', 2.2);
    plant(P, { pal: ['tree_sakura', 'tree_pine', 'tree_zelkova', 'tree_sakura'], p0: 0.42 });
  },
  /** Sports park: stadium surroundings, running track, pitches, courts, gym, jogging way. */
  sports(P) {
    P.enter(Math.min(12, 6 + Math.round(P.area_ / 15e4)), 130, (g) => g.lane * 0.3);
    const big = P.area_ > 4e5,
      g = door(P);
    if (P.pads.length) {
      const D = P.R.edt((k) => P.occ[k] === 6);
      P.loops(13, 'main', { field: D, w: 12, soft: 1, max: 3, keep: (l) => signedArea(l) < 0 });
    }
    const F = [];
    const add = (t, o) => {
      const s = field(P, t, { margin: 8, ...o });
      if (s) F.push(s);
      return s;
    };
    const tr = add('track', { score: (x, z) => P.val(P.rim(), x, z) / 90 });
    if (tr) {
      const q = rot(tr.x, tr.z, tr.yaw, 0, 56);
      if (P.fits(rect(q[0], q[1], tr.yaw, 70, 11), 1)) P.build('grandstand', q[0], q[1], tr.yaw + Math.PI, 70, 11);
      for (const [u, v] of [
        [-86, -44],
        [86, -44],
        [-86, 44],
        [86, 44],
      ]) {
        const e = rot(tr.x, tr.z, tr.yaw, u, v);
        P.prop('park_flood', e[0], e[1], Math.atan2(tr.x - e[0], tr.z - e[1]), 1.5);
      }
    }
    const n = Math.max(1, Math.round(P.area_ / 13e4));
    for (let i = 0; i < n; i++) add('baseball');
    for (let i = 0; i < n; i++) add('football');
    for (let i = 0; i < Math.max(1, n >> 1); i++) {
      const s = tennis(P, big ? 6 : 4, { margin: 7 });
      if (s) F.push({ ...s, type: 'tennis' });
    }
    for (let i = 0; i < Math.max(2, n >> 1); i++) add('basket');
    {
      const s = P.spot(44, 30, { margin: 8 });
      if (s) {
        P.area('plaza', P.blob(s.x, s.z, 21, 14, s.yaw, 0.12, 30), 4, 1);
        for (const [u, v, id] of [
          [-12, 0, 'park_ramp'],
          [12, 0, 'park_ramp'],
          [0, 5, 'park_rail'],
          [0, -5, 'park_rail'],
        ])
          P.prop(id, ...rot(s.x, s.z, s.yaw, u, v), s.yaw + (u > 0 ? -Math.PI / 2 : u < 0 ? Math.PI / 2 : 0), 3);
        s.type = 'skate';
        s.d = 30;
        F.push(s);
      }
    }
    if (big || !P.pads.length) {
      const b = P.house('gymhall', 62, 40, {
        margin: 10,
        score: (x, z) => -Math.hypot(x - g.x - g.dx * 90, z - g.z - g.dz * 90) / 120,
      });
      if (b) {
        F.push({ x: b.x, z: b.z, yaw: b.yaw, d: 42 });
      }
    }
    for (const s of F)
      if (s.type === 'football' || s.type === 'baseball') {
        const w = s.type === 'football' ? 116 : 114,
          d = s.type === 'football' ? 79 : 114;
        if (s.type === 'baseball') fenceRect(P, s, w, d, 'net', [[0, 1]]);
        for (const u of [-1, 1])
          for (const v of [-1, 1]) {
            const e = rot(s.x, s.z, s.yaw, (u * w) / 2 + u * 1.5, (v * d) / 2 + v * 1.5);
            P.prop('park_flood', e[0], e[1], Math.atan2(s.x - e[0], s.z - e[1]), 1.2);
          }
      }
    P.loops(15, 'bike', { max: 1, w: 3.4 });
    P.loops(27, 'main', { gap: 8.2, max: 1 });
    P.connect((q, i) => ({ cls: 'main', w: i < 3 ? 8 : 5.4, wind: 0 }));
    for (const s of F) {
      const q = rot(s.x, s.z, s.yaw, 0, (s.d || 40) / 2 + 3.5),
        q2 = rot(s.x, s.z, s.yaw, 0, -(s.d || 40) / 2 - 3.5);
      if (!tie(P, q, 'main', 26)) tie(P, q2, 'main', 60);
    }
    cross(P, 7, 'main', { reach: 78, wind: 0.2, min: 18 });
    if (P.gates[0]) {
      const q = P.gates[0];
      square(P, q.x + q.dx * 34, q.z + q.dz * 34, 15, 'park_clock');
    }
    facilities(P, { cafe: 1, kiosk: 1, wc: 1.2, shelter: 0.6, play: 1 });
    lawns(P, 6, { max: 50, min: 15 });
    for (const p of P.paths) if (p.cls === 'main') P.avenue(p, p.id % 3 ? 'tree_zelkova' : 'tree_ginkgo', 10, 2.6);
    furnish(P, { lamp: 'lamp_avenue', lampStep: 32 });
    P.border('low');
    plant(P, { pal: ['tree_zelkova', 'tree_ginkgo', 'tree_sakura', 'tree_camphor'], p0: 0.24 });
  },
  /** Seaside park as in the reference picture: green bank, pink cherry trees, broad promenade by the water. */
  seaside(P, beach = false) {
    P.enter(Math.min(12, 5 + Math.round(P.area_ / 6e4)), 130);
    const S = P.seaD,
      near = P.R.edt((k) => S[k] < 26 || (P.occ[k] > 1 && P.occ[k] !== 5));
    void near;
    const L = P.loops(17, 'main', { max: 2, w: 6.4, min: 260, soft: 5 });
    void L;
    const w = heart(P, (x, z) => -P.val(S, x, z) * 0.05);
    if (w.r > 46) {
      const W = P.pond(w.x, w.z, Math.min(56, w.r * 0.8), Math.min(26, w.r * 0.36), P.yaw, { rough: 0.3 });
      if (W) {
        P.shore(6, 'side');
        P.join([W.p[0][0] + (W.p[0][0] - W.x) * 0.2, W.p[0][1] + (W.p[0][1] - W.z) * 0.2], 'side', {
          only: (q) => q.cls === 'main',
        });
      }
    }
    P.connect((g, i) => ({ cls: 'main', wind: 0.5, w: i < 3 ? 6 : 4.6 }));
    const c = [];
    for (const p of P.paths)
      if (p.cls === 'main')
        P.beside(
          p,
          34,
          12,
          (x, z) => {
            if (P.val(S, x, z) < 45 && P.val(P.room(), x, z) > 9) c.push([x, z]);
          },
          { both: true },
        );
    const dk = [];
    for (const q of c)
      if (dk.length < 6 && dk.every((e) => Math.hypot(e[0] - q[0], e[1] - q[1]) > 190)) {
        dk.push(q);
        square(P, q[0], q[1], 9, dk.length % 2 ? 'park_sculpt' : 'park_clock');
        tie(P, q, 'side');
      }
    cross(P, 7, 'side', { reach: 66 });
    facilities(P, { cafe: 1, kiosk: 1, play: 2.4, big: 3, wc: 1.3 });
    const f = field(P, 'basket');
    if (f) tie(P, rot(f.x, f.z, f.yaw, 0, 12));
    const b = P.spot(48, 22, { margin: 4 });
    if (b) {
      P.area('gravel', b.poly, 4, 0.8);
      for (let i = 0; i < 10; i++)
        P.prop(
          i % 2 ? 'park_table' : 'park_bbq',
          ...rot(b.x, b.z, b.yaw, -19 + (i % 5) * 9.5, i < 5 ? -5 : 5),
          b.yaw,
          1.5,
        );
      tie(P, rot(b.x, b.z, b.yaw, 0, 10));
    }
    lawns(P, 9, { max: 56, min: 15 });
    hill(P, 22, 4.6);
    for (const p of P.paths)
      if (p.cls === 'main') P.avenue(p, p.id % 4 === 3 ? 'tree_palm' : 'tree_sakura', 8.6, 2.5, 1.02);
    furnish(P, { lamp: 'lamp_slim', lampStep: 24, bench: 24 });
    P.border('low');
    plant(P, {
      pal: beach ? ['tree_pine'] : ['tree_sakura', 'tree_camphor', 'tree_palm', 'tree_zelkova', 'tree_round_s'],
      p0: 0.22,
      belt: 9,
      beltPal: ['tree_sakura', 'tree_camphor', 'tree_sakura'],
    });
  },
  /** Old pine wood behind the beach. */
  pinebeach(P) {
    P.enter(7, 130);
    P.loops(22, 'main', { w: 4.4, max: 2, min: 200 });
    P.connect(() => ({ cls: 'main', w: 4.4, wind: 1.2 }));
    cross(P, 6, 'side', { reach: 80, wind: 1.6 });
    trails(P, 8);
    front(P, 'teahouse', 14, 10, { gap: 4 });
    front(P, 'monument', 5, 5, { gap: 3 });
    facilities(P, { cafe: 1, kiosk: 1, play: 1 });
    for (let i = 0; i < 5; i++) lawns(P, 1, { kind: 'sand', max: 34, min: 14, code: 3 });
    P.R.poly(P.veg, P.poly, (k) => {
      if (!P.veg[k]) P.veg[k] = 5;
    });
    for (const p of P.paths) P.avenue(p, 'tree_pine', 8, 2, 1.1);
    furnish(P, { lamp: 'lamp_andon' });
    P.border('bamboo');
    plant(P, { pal: ['tree_pine'], beltPal: ['tree_pine'], wood: ['tree_pine'], p0: 0.5 });
  },
  /** Promenade on the river bank with lawns, cherry trees and courts. */
  riverside(P) {
    P.enter(8, 100);
    P.loops(15, 'main', { w: 5, max: 1 });
    P.connect();
    const b = field(P, 'basket'),
      t = tennis(P, 3);
    if (b) tie(P, rot(b.x, b.z, b.yaw, 0, 12));
    if (t) tie(P, rot(t.x, t.z, t.yaw, 0, 23));
    const h = heart(P);
    if (square(P, h.x, h.z, 14, 'fountain')) tie(P, [h.x, h.z], 'main');
    cross(P, 7, 'side', { reach: 62 });
    facilities(P, { cafe: 1, kiosk: 1, play: 2 });
    lawns(P, 9, { max: 46, min: 13 });
    for (const p of P.paths) if (p.cls === 'main') P.avenue(p, 'tree_sakura', 8.6, 2.5, 1.02);
    furnish(P, { lampStep: 24, bench: 24 });
    P.border('low');
    plant(P, { pal: ['tree_sakura', 'tree_zelkova', 'tree_sakura'], p0: 0.3, belt: 9 });
  },
  /** Wetland: chain of ponds with reeds, board walks, iris beds, bird hides, rows of dawn redwoods. */
  wetland(P) {
    P.enter(7, 200);
    const bird = P.id === 'yacho';
    for (let i = 0; i < (P.area_ > 6e5 ? 4 : 3); i++) {
      const h = heart(P);
      if (h.r < 34) break;
      const W = P.pond(h.x, h.z, Math.min(120, h.r * 0.72), Math.min(70, h.r * 0.52), i * 1.3 + P.yaw, {
        rough: 0.4,
        islands: i % 2 ? 1 : 2,
        margin: 13,
        sd: i + 2,
      });
      if (W) W.boards = true;
    }
    P.loops(17, 'main', { max: 1, w: 4.6 });
    P.shore(7, 'side');
    P.connect();
    for (const w of P.ponds) {
      for (const e of [0, 0.4, 0.7]) {
        const q = w.p[Math.floor(w.p.length * e)];
        P.join([q[0] + (q[0] - w.x) * 0.14, q[1] + (q[1] - w.z) * 0.14], 'side', {
          only: (p) => p.id === 0,
          wind: 0.7,
        });
      }
      if (!bird) P.islands(w, 'plank', 2.4);
      reeds(P, w, 1.9, 'park_reeds', 0.72, 1.6);
      reeds(P, w, 2.3, 'park_reeds', 0.6, 3.2);
    }
    for (let i = 0; i < 3; i++) {
      front(P, bird ? 'hide' : 'azumaya', bird ? 9 : 6, bird ? 3.4 : 6, {
        gap: 2,
        apart: 150,
        score: (x, z) => -Math.abs(P.val(wetD(P), x, z) - 5) / 3,
      });
      const s = P.spot(66, 26, { margin: 3, step: 12 });
      if (!s || bird) continue;
      P.area('iris', P.blob(s.x, s.z, 33, 12, s.yaw, 0.08, 30, 5 + i), 3, 0.5);
      for (let q = 0; q < 300; q++) {
        const u = P.f(-0.86, 0.86),
          v = Math.round(P.f(-0.75, 0.75) * 5) / 5;
        if (u * u + v * v > 0.7) continue;
        P.plants.push([17, ...rot(s.x, s.z, s.yaw, u * 33, v * 12), P.f(0.8, 1.2)]);
      }
      tie(P, rot(s.x, s.z, s.yaw, 0, 14));
    }
    cross(P, 4, 'side', { reach: 100 });
    trails(P, 5);
    front(P, 'hall', 22, 12, { gap: 6 });
    facilities(P, { play: bird ? 0 : 1, cafe: bird ? 0 : 1, wc: 0.6 });
    lawns(P, 4, { kind: 'meadow' });
    lawns(P, 5, { kind: 'moss', code: 1, max: 40, min: 14 });
    for (const p of P.paths) if (p.cls === 'main') P.avenue(p, 'tree_cedar', 7.5, 2.6, 0.95);
    furnish(P, { bench: 50, lampStep: 40 });
    P.border('low');
    plant(P, { pal: ['tree_zelkova', 'tree_cedar', 'tree_sakura', 'tree_camphor'], p0: 0.2 });
  },
  /** Cemetery: central avenue, lanes, rows of graves between trees. */
  cemetery(P) {
    P.enter(5, 180);
    const h = heart(P),
      g = door(P),
      yaw = P.yaw,
      u = [Math.cos(yaw), -Math.sin(yaw)],
      v = [Math.sin(yaw), Math.cos(yaw)];
    if (!g) return;
    for (const [d, w] of [
      [u, 7],
      [v, 6],
    ])
      for (const s of [1, -1])
        for (const p of P.straight([h.x, h.z], [h.x + d[0] * s * 900, h.z + d[1] * s * 900], 'main', { w }))
          P.avenue(p, 'tree_sakura', 9, 2.4, 1);
    square(P, h.x, h.z, 14, 'bed');
    P.loops(13, 'main', { max: 1, w: 5 });
    const o1 = front(P, 'office', 22, 12, {
      gap: 5,
      cls: ['main'],
      score: (x, z) => -Math.hypot(x - g.x, z - g.z) / 90,
    });
    void o1;
    {
      const b = P.house('columbarium', 26, 26, { margin: 10 });
      if (b) tie(P, rot(b.x, b.z, b.yaw, 0, 16));
    }
    // lanes: a grid along the axes, blocks of graves between them
    const G = 64,
      H = 44,
      b = P.box,
      rad = Math.hypot(b.x1 - b.x0, b.z1 - b.z0) / 2 + 60;
    for (let i = -Math.ceil(rad / G); i <= rad / G; i++) {
      if (!i) continue;
      const q = [h.x + u[0] * i * G, h.z + u[1] * i * G];
      P.straight([q[0] - v[0] * rad, q[1] - v[1] * rad], [q[0] + v[0] * rad, q[1] + v[1] * rad], 'side', {
        w: 3,
        min: 10,
      });
    }
    for (let i = -Math.ceil(rad / H); i <= rad / H; i++) {
      if (!i) continue;
      const q = [h.x + v[0] * i * H, h.z + v[1] * i * H];
      P.straight([q[0] - u[0] * rad, q[1] - u[1] * rad], [q[0] + u[0] * rad, q[1] + u[1] * rad], 'side', {
        w: 2.4,
        min: 10,
        kind: 'side',
      });
    }
    P.connect((q, i) => ({ cls: 'main', w: i ? 5 : 7, wind: 0 }));
    P.weld();
    P.prune();
    facilities(P, { play: 0, shelter: 0.5, wc: 0.7 });
    const inner = P.rim();
    for (let i = -Math.ceil(rad / G); i < rad / G; i++)
      for (let j = -Math.ceil(rad / H); j < rad / H; j++) {
        const cu = (i + 0.5) * G,
          cv = (j + 0.5) * H,
          c = [h.x + u[0] * cu + v[0] * cv, h.z + u[1] * cu + v[1] * cv];
        if (P.val(inner, c[0], c[1]) < 20) continue;
        const t = hash01(i, j, P.seed),
          ya = yaw,
          bw = G - 11,
          bd = H - 9;
        const q = rect(c[0], c[1], ya, bw, bd);
        if (!P.fits(q, 1.2)) continue;
        if (t < 0.12) {
          P.lawn(q, 'lawn', 2);
          continue;
        }
        P.area('grave', q, 3, 0.4);
        P.line(
          'low',
          q.map((e) => [c[0] + (e[0] - c[0]) * 1.02, c[1] + (e[1] - c[1]) * 1.02]),
          { closed: true, gap: 0.8, lawn: false },
        );
        const st = t < 0.3 ? 5.6 : 4.2;
        for (let y = -bd / 2 + 2.4; y < bd / 2 - 1.6; y += st)
          for (let x = -bw / 2 + 4.4; x < bw / 2 - 3.8; x += 8.4) {
            const e = rot(c[0], c[1], ya, x, y);
            if (hash01(e[0], e[1]) < 0.05) continue;
            P.props.push([
              t < 0.3 ? 'park_graves_big' : hash01(e[0], e[1], 2) < 0.5 ? 'park_graves_a' : 'park_graves_b',
              Math.round(e[0] * 100) / 100,
              Math.round(e[1] * 100) / 100,
              Math.round((y / st) % 2 ? (ya + Math.PI) * 100 : ya * 100) / 100,
              1,
            ]);
          }
      }
    furnish(P, { lampStep: 40, bench: 70, seat: 'bench_stone' });
    P.border('stone', 2.2);
    plant(P, { pal: ['tree_sakura', 'tree_zelkova', 'tree_ginkgo', 'tree_pine'], p0: 0.5 });
  },
  /** Botanical garden: glass house on an axis, beds by colour, rose garden, arboretum by species. */
  botanical(P) {
    P.enter(4, 200);
    const g = door(P),
      h = heart(P);
    const b = P.house('glasshouse', Math.min(90, P.reach * 0.75), 34, {
      margin: 14,
      score: (x, z) => -Math.hypot(x - h.x, z - h.z) / 60,
      yaws: [P.yaw, P.yaw + Math.PI, P.yaw + Math.PI / 2, P.yaw - Math.PI / 2]
        .sort((a, c) => Math.cos(c - Math.atan2(g.x - h.x, g.z - h.z)) - Math.cos(a - Math.atan2(g.x - h.x, g.z - h.z)))
        .slice(0, 1),
    });
    if (b) {
      const f = rot(b.x, b.z, b.yaw, 0, 34);
      square(P, f[0], f[1], 13, 'fountain');
      P.lay([rot(b.x, b.z, b.yaw, 0, 17.4), f], 'main', { w: 6 });
      for (const p of P.straight(f, rot(b.x, b.z, b.yaw, 0, 240), 'main', { w: 7 })) p.axis = 1;
      for (const s of [-1, 1])
        for (const k of [0, 1]) {
          const c = rot(b.x, b.z, b.yaw, s * 26, 70 + k * 44);
          parterre(P, c[0], c[1], b.yaw, 38, 36);
        }
    }
    const w = heart(P),
      W = P.pond(w.x, w.z, w.r * 0.6, w.r * 0.38, 0.7, { rough: 0.35, islands: 1 });
    P.loops(24, 'main', { max: 1 });
    P.shore(6, 'side');
    P.connect();
    if (W) {
      P.islands(W, 'plank');
      P.join([W.p[0][0] + (W.p[0][0] - W.x) * 0.2, W.p[0][1] + (W.p[0][1] - W.z) * 0.2], 'side', {
        only: (q) => q.cls === 'main',
      });
      reeds(P, W, 2.4, 'park_reeds', 0.4);
      for (let i = 0; i < 40; i++) {
        const u = P.f(-0.6, 0.6),
          v = P.f(-0.6, 0.6),
          q = rot(W.x, W.z, W.yaw, u * W.a, v * W.b);
        if (inPoly(W.p, ...q) && !W.holes.some((e) => inPoly(e, ...q)) && P.pathGap(...q) > 2)
          P.boards.push(['park_lotus', q[0], q[1], W.lv + 0.02]);
      }
    }
    for (const p of P.paths.filter((q) => q.axis)) {
      P.join(p.pts[p.pts.length - 1], 'main', { only: (q) => !q.axis && q.cls === 'main', wind: 0 });
      P.avenue(p, 'tree_palm', 9, 2.4);
    }
    for (let i = 0; i < 7; i++) {
      const s = P.spot(40, 26, { margin: 4, step: 12, tries: 900 });
      if (!s) break;
      for (let j = 0; j < 5; j++) {
        const c = rot(s.x, s.z, s.yaw, 0, (j - 2) * 5);
        P.area(
          ['bedred', 'bedyel', 'bedvio', 'bedwhi', 'bedpin', 'bedgre'][(i * 2 + j) % 6],
          rect(c[0], c[1], s.yaw, 38, 3),
          3,
          0.5,
        );
      }
      tie(P, rot(s.x, s.z, s.yaw, 0, 14.6));
    }
    {
      const s = P.spot(54, 26, { margin: 5 });
      if (s) {
        for (let i = -1; i < 2; i++) P.build('greenhouse', ...rot(s.x, s.z, s.yaw, i * 17, 0), s.yaw, 9, 24);
        tie(P, rot(s.x, s.z, s.yaw, 8.5, 14));
      }
    }
    cross(P, 7, 'side', { reach: 90 });
    trails(P, 3);
    front(P, 'hall', 24, 13, { gap: 6, score: (x, z) => -Math.hypot(x - g.x, z - g.z) / 90 });
    facilities(P, { cafe: 1, play: 0.3 });
    for (const c of [2, 6, 1, 7, 4, 2, 5, 4, 1])
      lawns(P, 1, { max: 52, min: 15, code: c, kind: c === 1 || c === 7 ? 'moss' : 'lawn' });
    if (W) stones(P, W, 6);
    furnish(P);
    P.border('iron', 2);
    plant(P, {
      pal: ['tree_ginkgo', 'tree_zelkova', 'tree_camphor', 'tree_cedar', 'tree_sakura', 'tree_round_s'],
      p0: 0.34,
    });
  },
  /** Zoo: round walk past the enclosures, aviary, big wheel, food square. */
  zoo(P) {
    P.enter(3, 260);
    const g = door(P),
      h = heart(P);
    const lakeR = P.wet ? 0 : h.r;
    const W = lakeR > 60 ? P.pond(h.x, h.z, lakeR * 0.36, lakeR * 0.22, 0.6, { rough: 0.3, islands: 2 }) : null;
    P.loops(Math.min(62, P.reach * 0.42), 'main', { max: 1, w: 6.4, min: 200 });
    if (P.reach > 130) P.loops(Math.min(130, P.reach * 0.78), 'main', { max: 1, min: 140 });
    if (P.wet) P.shore(8, 'side', { water: true });
    else P.shore(6, 'side');
    P.connect((q) => ({ cls: 'main', w: q.main ? 8 : 5, wind: 0.5 }));
    if (W) {
      P.join([W.p[0][0] + (W.p[0][0] - W.x) * 0.2, W.p[0][1] + (W.p[0][1] - W.z) * 0.2], 'side', {
        only: (q) => q.cls === 'main',
      });
      P.islands(W, 'plank');
      for (let i = 0; i < 14; i++) {
        const u = P.f(-0.7, 0.7),
          v = P.f(-0.6, 0.6),
          q = rot(W.x, W.z, W.yaw, u * W.a, v * W.b);
        if (inPoly(W.p, ...q) && !W.holes.some((e) => inPoly(e, ...q)) && P.pathGap(...q) > 2)
          P.boards.push(['park_flamingo', q[0], q[1], W.lv - 0.25]);
      }
    }
    cross(P, 4, 'main', { reach: 120, wind: 0.8 });
    cross(P, 4, 'side', { reach: 84 });
    P.house('wheel', 40, 14, {
      margin: 8,
      score: (x, z) => -Math.hypot(x - g.x - g.dx * 150, z - g.z - g.dz * 150) / 90,
    });
    const wh = P.builds.find((b) => b.t === 'wheel');
    if (wh) tie(P, rot(wh.x, wh.z, wh.yaw, 0, 11));
    front(P, 'carousel', 14, 14, { gap: 3, score: (x, z) => (wh ? -Math.hypot(x - wh.x, z - wh.z) / 60 : 0) });
    front(P, 'aviary', 34, 24, { gap: 4, margin: 2 });
    front(P, 'cafe', 20, 12);
    front(P, 'hall', 26, 14, { gap: 5 });
    front(P, 'kiosk', 6, 4);
    front(P, 'kiosk', 6, 4);
    const A = ['elephant', 'giraffe', 'zebra', 'lion', 'bear', 'monkey', 'rhino', 'capybara', 'panda', 'penguin'];
    let k = 0;
    const c = [];
    for (const p of P.paths)
      if (p.cls === 'main') P.beside(p, 46, 0, (x, z, yaw, e) => c.push([x, z, yaw]), { both: true });
    c.sort((a, b) => hash01(a[0], a[1]) - hash01(b[0], b[1]));
    for (const [x, z, yaw] of c) {
      if (k > 33) break;
      const kind = A[k % A.length],
        a = ['elephant', 'giraffe', 'zebra', 'rhino'].includes(kind)
          ? [27, 18]
          : ['penguin', 'monkey', 'capybara'].includes(kind)
            ? [14, 10]
            : [20, 13.5],
        q = [x - Math.sin(yaw) * (a[1] + 3.4), z - Math.cos(yaw) * (a[1] + 3.4)],
        pl = P.blob(q[0], q[1], a[0], a[1], yaw, 0.07, 30, k);
      if (!P.fits(pl, 1.4)) continue;
      k++;
      P.area(
        kind === 'penguin'
          ? 'plazab'
          : ['lion', 'elephant', 'rhino', 'zebra', 'monkey'].includes(kind)
            ? 'sand'
            : 'meadow',
        pl,
        3,
        0.6,
      );
      (P.shut ||= []).push(pl);
      P.lines.push({
        k: a[0] > 20 ? 'rail' : 'fence',
        p: [...pl, pl[0]].map((e) => e.map((f) => Math.round(f * 100) / 100)),
      });
      P.boards.push(['', 0, 0, 0]);
      P.builds.push({
        t: 'den',
        x: q[0] - Math.sin(yaw) * a[1] * 0.56,
        z: q[1] - Math.cos(yaw) * a[1] * 0.56,
        yaw,
        w: Math.min(9, a[0] * 0.5),
        d: 4,
        seed: k,
      });
      if (kind === 'penguin' || kind === 'bear' || kind === 'elephant')
        P.areas.push({
          k: 'pool',
          p: P.blob(...rot(q[0], q[1], yaw, a[0] * 0.42, a[1] * 0.18), a[0] * 0.3, a[1] * 0.32, yaw, 0.1, 18, 3),
        });
      const n = ['penguin', 'monkey', 'capybara'].includes(kind) ? 7 : kind === 'zebra' ? 4 : 2;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < 9; j++) {
          const r = rot(q[0], q[1], yaw, P.f(-0.66, 0.6) * a[0], P.f(-0.3, 0.6) * a[1]);
          if (P.clearOf(r[0], r[1], n > 5 ? 0.6 : 1.6)) {
            P.prop('park_' + kind, r[0], r[1], P.f(0, TAU), n > 5 ? 0.6 : 2);
            break;
          }
        }
      P.prop('park_rock', ...rot(q[0], q[1], yaw, -a[0] * 0.55, -a[1] * 0.4), k, 2, 2.4);
      P.prop('park_sign', ...rot(q[0], q[1], yaw, a[0] * 0.5, a[1] * 1.12), yaw, 0.5);
    }
    P.boards = P.boards.filter((b) => b[0]);
    facilities(P, { play: 1, shelter: 0.6, wc: 1.2 });
    lawns(P, 5, { max: 40, min: 14 });
    lawns(P, 10, { kind: 'moss', code: 1, max: 60, min: 14 });
    furnish(P, { bench: 26 });
    P.border('iron', 2);
    for (const p of P.paths) if (p.cls === 'main') P.avenue(p, 'tree_zelkova', 13, 2.4);
    plant(P, { p0: 0.4, belt: 18 });
  },
  /** Golf course: holes on parallel lanes, greens, tees, bunkers, ponds, club house, practice range. */
  golf(P) {
    P.enter(2, 300);
    const g = door(P);
    const cl = P.house('clubhouse', 46, 20, {
      margin: 12,
      step: 12,
      yaws: [P.yaw, P.yaw + Math.PI, P.yaw + Math.PI / 2, P.yaw - Math.PI / 2],
      score: (x, z, y) =>
        -Math.hypot(x - g.x - g.dx * 55, z - g.z - g.dz * 55) / 40 + 0.6 * Math.cos(y - Math.atan2(g.x - x, g.z - z)),
    });
    const cart = (q) => ({
      cls: 'main',
      w: 6,
      kind: 'cart',
      wind: 0,
      to: q.main && cl ? rot(cl.x, cl.z, cl.yaw, 0, 14.5) : null,
    });
    if (cl) P.drive(cart); // the drive comes before the parking, the range and the course
    {
      const s = P.spot(52, 30, {
        margin: 4,
        score: (x, z) => -Math.hypot(x - g.x - g.dx * 45, z - g.z - g.dz * 45) / 30,
      });
      if (s) {
        P.area('cart', s.poly, 4, 0.6);
        s.car = true;
        for (let r = -1; r < 2; r += 2)
          for (let i = 0; i < 17; i++) {
            P.areas.push({ k: 'mark', p: rect(...rot(s.x, s.z, s.yaw, -24 + i * 3, r * 10), s.yaw, 0.12, 5), m: 1 });
            if (i < 16 && hash01(i, r, P.seed) < 0.6)
              P.props.push([
                ['car_sedan', 'car_suv', 'car_wagon', 'car_compact'][i % 4],
                ...rot(s.x, s.z, s.yaw, -22.5 + i * 3, r * 10).map((e) => Math.round(e * 100) / 100),
                Math.round(s.yaw * 100) / 100,
                1,
              ]);
          }
        P.lot = s;
      }
    }
    const rg = P.spot(86, 190, {
      margin: 5,
      step: 14,
      score: (x, z) => -Math.hypot(x - g.x, z - g.z) / 200 - P.val(P.rim(), x, z) / 200,
    });
    if (rg) {
      P.area('fairway', rect(rg.x, rg.z, rg.yaw, 82, 184), 3, 1.5);
      P.build('range', ...rot(rg.x, rg.z, rg.yaw, 0, 98), rg.yaw + Math.PI, 72, 9);
      fenceRect(P, rg, 86, 188, 'golfnet', []);
      P.lines.splice(-4, 1);
      for (let i = 1; i < 6; i++)
        P.area('green', circle(...rot(rg.x, rg.z, rg.yaw, ((i % 3) - 1) * 20, 80 - i * 28), 5, 16));
    }
    // lanes along the longer side, played there and back
    const yaw = P.w >= P.d ? P.yaw : P.yaw + Math.PI / 2,
      u = [Math.cos(yaw), -Math.sin(yaw)],
      v = [Math.sin(yaw), Math.cos(yaw)],
      D = P.room().slice(),
      b = P.box,
      R = Math.hypot(b.x1 - b.x0, b.z1 - b.z0) / 2,
      H = [],
      GAP = 74;
    for (let j = -Math.ceil(R / GAP); j <= R / GAP; j++) {
      let run = null;
      const c = (s) => [
          P.cx + u[0] * s + v[0] * (j * GAP + 14 * Math.sin(s / 95 + j * 1.7)),
          P.cz + u[1] * s + v[1] * (j * GAP + 14 * Math.sin(s / 95 + j * 1.7)),
        ],
        end = (s1) => {
          if (run === null) return;
          const L = s1 - run;
          if (L > 130) {
            const n = L > 620 ? Math.ceil(L / 480) : L > 520 ? 2 : 1;
            for (let k = 0; k < n; k++) H.push([run + (L * k) / n + 6, run + (L * (k + 1)) / n - 14, c, j]);
          }
          run = null;
        };
      for (let s = -R; s <= R; s += 8) {
        const q = c(s);
        if (P.val(D, q[0], q[1]) > 27) {
          if (run === null) run = s;
        } else end(s);
      }
      end(R);
    }
    H.sort((a, q) => q[1] - q[0] - (a[1] - a[0]));
    const ends = [];
    H.slice(0, 18).forEach(([s0, s1, c, j], i) => {
      const f = j % 2 ? 1 : -1,
        S = (t) => c(f > 0 ? s0 + t * (s1 - s0) : s1 - t * (s1 - s0)),
        L = s1 - s0,
        tee = S(0.03),
        gr = S(0.95),
        mid = [];
      for (let t = L > 200 ? 0.24 : 0.6; t <= 0.9; t += 0.06) mid.push(S(t));
      if (mid.length > 2) {
        const w = 15 + 5 * hash01(i, 4),
          l = offsetLine(mid, w),
          r = offsetLine(mid, -w);
        const e = catmull([...l, ...r.reverse()], 7, true);
        P.area('fairway', e, 5, 0);
      }
      P.area('green', P.blob(gr[0], gr[1], 14, 10.5, hash01(i, 2) * 3, 0.14, 22, i), 3, 0.5);
      P.prop('park_golfflag', gr[0] + 3, gr[1] - 2, 0, 0.4);
      const ty = Math.atan2(S(0.1)[0] - tee[0], S(0.1)[1] - tee[1]);
      for (let k = 0; k < 3; k++) P.area('green', rect(...rot(tee[0], tee[1], ty, 0, k * 11 - 6), ty, 9, 7), 3, 0.5);
      for (let k = 0; k < 2 + (i % 3); k++) {
        const a = hash01(i, k, 9) * TAU,
          q = [gr[0] + Math.cos(a) * 21, gr[1] + Math.sin(a) * 18];
        const p = P.blob(q[0], q[1], 7.5, 4.6, a, 0.25, 18, i + k);
        if (P.fits(p, 1)) P.area('sand', p, 3, 0.5);
      }
      for (let k = 0; k < 2; k++) {
        const m = S(0.45 + k * 0.2),
          q = [m[0] + v[0] * (k ? 23 : -23), m[1] + v[1] * (k ? 23 : -23)],
          p = P.blob(q[0], q[1], 9, 5.5, i, 0.25, 18, i + k + 5);
        if (P.fits(p, 1)) P.area('sand', p, 3, 0.5);
      }
      ends.push([tee, gr]);
    });
    for (let i = 0; i < 4; i++) {
      const q = heart(P);
      if (q.r < 17) break;
      const W = P.pond(q.x, q.z, q.r * 1.1, q.r * 0.62, i, { rough: 0.3, margin: 4, sd: i });
      if (W) {
        stones(P, W, 9);
        reeds(P, W, 3, 'park_reeds', 0.4);
      }
    }
    P.connect(cart);
    if (cl) {
      P.lay([rot(cl.x, cl.z, cl.yaw, 0, 10.4), rot(cl.x, cl.z, cl.yaw, 0, 14.5)], 'main', { w: 6, kind: 'cart' });
      tie(P, rot(cl.x, cl.z, cl.yaw, 0, 14.5), 'cart');
    }
    if (P.lot) tie(P, [P.lot.x, P.lot.z], 'main');
    for (const [t, q] of ends) {
      P.join([t[0] + 9 * v[0], t[1] + 9 * v[1]], 'cart', { wind: 0.4 });
      P.join([q[0] + 17 * v[0], q[1] + 17 * v[1]], 'cart', { wind: 0.4 });
    }
    P.weld();
    front(P, 'wc', 8, 5, { cls: ['cart', 'main'] });
    P.R.poly(P.veg, P.poly, (k) => {
      if (!P.veg[k] && P.use[k] === 5) P.veg[k] = 3;
    });
    P.border('hedge');
    plant(P, { pal: ['tree_pine', 'tree_zelkova', 'tree_cedar', 'tree_pine'], p0: 0.42, belt: 16 });
  },
  /** Forest park: trails, glades, camp ground, adventure playground, lookout tower. */
  forest(P) {
    P.enter(8, 190);
    const h = heart(P),
      W = P.pond(h.x + 30, h.z, Math.min(62, h.r * 0.4), Math.min(34, h.r * 0.24), P.f(0, 3), {
        rough: 0.4,
        islands: 1,
      });
    P.loops(46, 'main', { w: 4.2, max: 1, soft: 6 });
    P.connect((g, i) => ({ cls: i < 3 ? 'main' : 'side', w: i < 3 ? 4.4 : 3, wind: 1.4 }));
    P.shore(6, 'side');
    if (W) {
      P.join([W.p[0][0] + (W.p[0][0] - W.x) * 0.2, W.p[0][1] + (W.p[0][1] - W.z) * 0.2], 'side', {
        only: (q) => q.cls === 'main',
        wind: 1,
      });
      P.islands(W, 'plank');
      reeds(P, W, 2.4, 'park_reeds', 0.5);
      stones(P, W, 8);
    }
    const s = P.spot(70, 50, { margin: 5 });
    if (s) {
      P.lawn(P.blob(s.x, s.z, 34, 24, s.yaw, 0.12, 34), 'meadow', 3);
      for (let i = 0; i < 14; i++) {
        const q = rot(s.x, s.z, s.yaw, P.f(-26, 26), P.f(-16, 16));
        if (P.spare(q[0], q[1], 2.4, 2)) P.prop(i % 3 ? 'park_tent' : 'park_table', q[0], q[1], P.f(0, 6), 2.6);
      }
      tie(P, [s.x, s.z], 'side');
      for (let i = 0; i < 6; i++)
        front(P, 'cabin', 6, 5, {
          gap: 5,
          apart: 16,
          tieW: 1.4,
          cls: ['side', 'main'],
          score: (x, z) => -Math.hypot(x - s.x, z - s.z) / 40,
        });
    }
    front(P, 'watchtower', 6, 6, { gap: 6, score: (x, z) => P.h(x, z) / 5 });
    front(P, 'hall', 24, 13, { gap: 7, cls: ['main'] });
    cross(P, 6, 'side', { wind: 1.8, reach: 130 });
    trails(P, 14);
    facilities(P, { play: 1.2, big: 5, wc: 0.7, shelter: 0.8 });
    lawns(P, 3, { kind: 'meadow', max: 46, min: 24 });
    {
      const q = P.spot(50, 50, { margin: 1 });
      if (q) P.grow(circle(q.x, q.z, 30), 7);
    }
    P.R.poly(P.veg, P.poly, (k) => {
      if (!P.veg[k]) P.veg[k] = 1;
    });
    furnish(P, { bench: 70, lampStep: 46, bins: false });
    P.border('bamboo');
    plant(P, { pal: ['tree_zelkova', 'tree_camphor', 'tree_cedar', 'tree_ginkgo'] });
  },
};
export { WIDTH };
