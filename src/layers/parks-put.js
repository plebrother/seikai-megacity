// Plants and things of the parks: instances close by, simple shapes merged into the mesh of the cell farther out.
import { M } from '../../core/matids.js';
import { hashN } from '../../core/rng.js';
import { buildProp } from '../engine/props.js';
import { props as TREES } from '../props/trees.js';
import { props as SHRUBS } from '../props/plants.js';
import { props as PARK, INFO } from '../props/park.js';
import { props as STREET } from '../props/street.js';
import { PLANTS } from './parks-kinds.js';
const DEFS = { ...STREET, ...TREES, ...SHRUBS, ...PARK },
  tpl = new Map(),
  TAU = Math.PI * 2;
/** Height of the light above the foot, for halos. */
const LIGHT = { lamp_globe: 3.9, lamp_slim: 4.7, lamp_andon: 1.9, lamp_iron: 3.45, lamp_avenue: 9.8 };
/** Solid boxes of street things for walk mode [w, d, h]. */
const SOLID = {
  bench: [1.8, 0.6, 0.8],
  bench_stone: [1.8, 0.5, 0.45],
  map_board: [1.6, 0.3, 1.9],
  vending_pair: [2.2, 0.8, 1.9],
  bin: [0.6, 0.5, 0.9],
  lamp_globe: [0.25, 0.25, 3],
  lamp_slim: [0.25, 0.25, 3],
  lamp_andon: [0.4, 0.4, 1.9],
  lamp_iron: [0.3, 0.3, 3],
  lamp_avenue: [0.35, 0.35, 3],
  bollard: [0.2, 0.2, 0.8],
};
function template(id, lod) {
  const k = id + lod;
  let m = tpl.get(k);
  if (m === undefined) {
    m = null;
    try {
      if (DEFS[id]) m = buildProp(DEFS[id], id, lod);
    } catch {
      /* a thing without a shape on this level */
    }
    tpl.set(k, m && m.idx?.length ? m : null);
    m = tpl.get(k);
  }
  return m;
}
/** Copies a prop into a mesh (tint and leaf colours as src/systems/foliage.js does for instances). */
export function merge(mb, id, lod, x, y, z, yaw, s, seed) {
  const T = template(id, lod);
  if (!T) return;
  const n = T.pos.length / 3,
    c = Math.cos(yaw),
    q = Math.sin(yaw),
    tint = DEFS[id].tint?.[seed % DEFS[id].tint.length] ?? 0xffffff,
    r = (tint >> 16) / 255,
    g = ((tint >> 8) & 255) / 255,
    b = (tint & 255) / 255,
    X = x + mb.m[3],
    Y = y + mb.m[7],
    W = z + mb.m[11],
    o = mb.nv,
    sd = hashN(x * 10, z * 10) & 255,
    pink = r > g * 1.04;
  mb._growV(n);
  mb._growI(T.idx.length);
  for (let i = 0; i < n; i++) {
    const i3 = i * 3,
      i4 = i * 4,
      j3 = (o + i) * 3,
      j4 = (o + i) * 4,
      px = T.pos[i3] * s,
      pz = T.pos[i3 + 2] * s,
      nx = T.nor[i4],
      nz = T.nor[i4 + 2];
    mb.pos[j3] = X + px * c + pz * q;
    mb.pos[j3 + 1] = Y + T.pos[i3 + 1] * s;
    mb.pos[j3 + 2] = W - px * q + pz * c;
    mb.nor[j4] = Math.round(nx * c + nz * q);
    mb.nor[j4 + 1] = T.nor[i4 + 1];
    mb.nor[j4 + 2] = Math.round(-nx * q + nz * c);
    mb.nor[j4 + 3] = 0;
    let cr = T.col[i4],
      cg = T.col[i4 + 1],
      cb = T.col[i4 + 2];
    if (pink && cg > cr && T.mat[i4] === M.LEAVES) {
      const d = cg - cr,
        k = 1 + (d / 255) * 1.7;
      cr = Math.min(255, (cr + d) * k);
      cg = Math.min(255, cg * k);
      cb = Math.min(255, (cb + d * 0.4) * k);
    }
    mb.col[j4] = cr * r;
    mb.col[j4 + 1] = cg * g;
    mb.col[j4 + 2] = cb * b;
    mb.col[j4 + 3] = 255;
    mb.uv[(o + i) * 2] = T.uv[i * 2];
    mb.uv[(o + i) * 2 + 1] = T.uv[i * 2 + 1];
    mb.mat4[j4] = T.mat[i4];
    mb.mat4[j4 + 1] = T.mat[i4 + 1];
    mb.mat4[j4 + 2] = T.mat[i4 + 2];
    mb.mat4[j4 + 3] = sd;
  }
  for (let i = 0; i < T.idx.length; i++) mb.idx[mb.ni++] = o + T.idx[i];
  mb.nv += n;
}
/** Woods trees that stand for a species in the depth of a grove (lod 0) and far away (lod 2): prop, crown radius of the species. */
const STAND = {
  tree_zelkova: ['forest_tree', 4.6],
  tree_ginkgo: ['forest_tree', 3.4],
  tree_sakura: ['forest_tree', 4.6],
  tree_camphor: ['forest_tree', 6.4],
  tree_round_s: ['forest_tree', 2.3],
  tree_pine: ['forest_cedar', 3.2],
  tree_cedar: ['forest_cedar', 2.9],
  tree_bamboo: ['forest_bamboo', 2.6],
  forest_tree: ['forest_tree', 4.6],
  forest_cedar: ['forest_cedar', 2.6],
  forest_bamboo: ['forest_bamboo', 2.4],
};
/** Crown radius of the woods trees on lod 0 and on lod 2, where one crown stands for several. */
const CROWN = { forest_tree: [4.8, 10.4], forest_cedar: [2.8, 7.4], forest_bamboo: [3.6, 8.3] },
  FINE = 55,
  PLAIN = 165,
  FAR = 250;
/** Collects the plants of a cell (lod 2: of a tile) and draws them together: all as instances close by; on lod 1 some 70 good crowns as instances and up to 190 simple ones in the mesh;
 *  on lod 2 at most 250 of the plainest crowns. Where trees are left out the others grow by as much as the ground they cover needs. */
export class Grove {
  constructor(out, lod) {
    this.out = out;
    this.lod = lod;
    this.L = [];
  }
  add(id, x, y, z, s, bush = false, deep = false) {
    if (bush && this.lod) return;
    const h = hashN(x * 100, z * 100),
      yaw = (((h >>> 8) & 255) / 255) * TAU,
      seed = id === 'tree_sakura' ? (((h >>> 16) & 15) < 11 ? (h >>> 20) & 3 : 4 + ((h >>> 20) % 3)) : (h >>> 16) & 63;
    if (this.lod === 0) {
      const S = deep && !id.startsWith('forest_') && STAND[id];
      if (S)
        this.out.inst(
          S[0],
          x,
          y,
          z,
          yaw,
          (s * S[1]) / CROWN[S[0]][0],
          id === 'tree_sakura' ? 9 + (seed & 1) : S[0] === 'forest_tree' ? seed % 9 : seed,
        );
      else this.out.inst(id, x, y, z, yaw, s, seed);
      return;
    }
    this.L.push([h & 0xffff, id, x, y, z, yaw, s, seed]);
  }
  flush() {
    const { L, out, lod } = this,
      n = L.length;
    if (!lod || !n) return;
    L.sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[4] - b[4]);
    const m = Math.min(n, lod === 1 ? FINE + PLAIN : FAR),
      k = n / m,
      big = Math.min(1.4, Math.sqrt(k));
    let mb = null;
    for (let i = 0; i < m; i++) {
      const [, id, x, y, z, yaw, s, seed] = L[i],
        wood = id.startsWith('forest_');
      if (lod === 1 && (i < FINE || wood)) {
        out.inst(id, x, y, z, yaw, s * (wood ? Math.min(1.1, big) : big), seed);
        continue;
      }
      mb ||= out.mesh('foliage');
      const S = lod === 2 && STAND[id];
      if (S)
        merge(
          mb,
          S[0],
          2,
          x,
          y - 0.3,
          z,
          yaw,
          Math.max(0.6, Math.min(1.15, (S[1] * s * Math.sqrt(k)) / CROWN[S[0]][1])),
          id === 'tree_sakura' ? 9 + (seed & 1) : S[0] === 'forest_tree' ? seed % 9 : seed,
        );
      else merge(mb, id, 2, x, y, z, yaw, s * big, seed);
    }
  }
}
/** Plants of a park cell. Trees far from every way with others all around them are drawn as plain woods trees. */
export function plants(t, lod, c, grove) {
  const T = c.t || [];
  let G = null,
    ways = null;
  if (lod === 0 && T.length > 400) {
    G = new Map();
    ways = new Set();
    for (let i = 0; i < T.length; i += 4)
      if (!PLANTS[T[i]]?.[2]) {
        const k = Math.floor((c.x + T[i + 1] / 100) / 9) * 65537 + Math.floor((c.z + T[i + 2] / 100) / 9);
        G.set(k, (G.get(k) || 0) + 1);
      }
    for (const q of t.meta.parkland || [])
      for (const [, , P] of q.g || [])
        for (let i = 2; i < P.length; i += 2) {
          const ax = q.x + P[i - 2] / 100,
            az = q.z + P[i - 1] / 100,
            bx = q.x + P[i] / 100,
            bz = q.z + P[i + 1] / 100,
            n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 3));
          for (let e = 0; e <= n; e++)
            ways.add(Math.floor((ax + ((bx - ax) * e) / n) / 4) * 65537 + Math.floor((az + ((bz - az) * e) / n) / 4));
        }
  }
  const deep = (x, z) => {
    if (!G || x - t.ox < 10 || z - t.oz < 10 || t.ox + 500 - x < 10 || t.oz + 500 - z < 10) return false;
    const u = Math.floor(x / 4),
      v = Math.floor(z / 4);
    for (let a = -2; a < 3; a++) for (let b = -2; b < 3; b++) if (ways.has((u + a) * 65537 + v + b)) return false;
    let n = 0;
    for (let a = -1; a < 2; a++)
      for (let b = -1; b < 2; b++) n += G.get((Math.floor(x / 9) + a) * 65537 + Math.floor(z / 9) + b) || 0;
    return n > 4;
  };
  for (let i = 0; i < T.length; i += 4) {
    const P = PLANTS[T[i]];
    if (!P || (lod && P[2])) continue;
    const x = c.x + T[i + 1] / 100,
      z = c.z + T[i + 2] / 100,
      e = 0.4,
      H = t.h,
      y = Math.min(H.at(x + e, z), H.at(x - e, z), H.at(x, z + e), H.at(x, z - e));
    grove.add(P[0], x, y, z, T[i + 3] / 100, !!P[2], !P[2] && P[0] !== 'tree_palm' && deep(x, z));
  }
}
/** One thing: instance, solid box, halo of the lamps. */
export function thing(out, lod, id, x, y, z, yaw, s, seed, lamps) {
  const I = INFO[id];
  if (lod === 0) {
    out.inst(id, x, y, z, yaw, s, seed);
    const q = I?.solid || SOLID[id];
    if (q) out.block({ x, z, yaw, w: q[0] * s, d: q[1] * s, y0: y - 0.2, y1: y + q[2] * s });
  } else if (I ? I.far >= lod : lod === 1 && /^(lamp_|vending|car_)/.test(id)) {
    if (id.startsWith('car_')) out.inst(id, x, y, z, yaw, s, seed);
    else if (LIGHT[id]) {
      const mb = out.mesh('city'),
        h = LIGHT[id];
      mb.push().translate(x, y, z).rotateY(yaw);
      mb.use(0x6f7680, M.PLAIN).cbox(0, -0.3, 0, 0.13, h + 0.15, 0.13, 'xXzZ');
      mb.use(0xf4efe2, M.PLAIN).cbox(0, h - 0.15, 0, 0.42, 0.34, 0.42, 'xXYzZ');
      mb.pop();
    } else merge(out.mesh('city'), id, lod, x, y, z, yaw, s, seed);
  }
  if (lod < 2 && LIGHT[id]) lamps.push(+x.toFixed(2), +(y + LIGHT[id]).toFixed(2), +z.toFixed(2));
}
export function things(t, lod, out, c, tops) {
  const lamps = [];
  for (const [id, P] of Object.entries(c.p || {})) {
    if (lod === 2 && !(INFO[id]?.far >= 2)) continue;
    for (let i = 0; i < P.length; i += 4) {
      const x = c.x + P[i] / 100,
        z = c.z + P[i + 1] / 100,
        y = t.h.at(x, z) + (tops ? tops.at(x, z) : lod === 1 ? 0.2 : 0.5);
      thing(out, lod, id, x, y, z, P[i + 2] / 100, P[i + 3] / 100, hashN(x * 10, z * 10) & 63, lamps);
    }
  }
  if (lod < 2)
    for (const [id, x, z, y] of c.n || []) {
      if (lod && !(INFO[id]?.far >= 1)) continue;
      const X = c.x + x / 100,
        W = c.z + z / 100,
        h = hashN(X * 100, W * 100);
      thing(out, lod, id, X, y / 100, W, ((h & 255) / 255) * TAU, 0.85 + ((h >>> 8) & 255) / 850, h & 63, lamps);
    }
  if (lamps.length) out.extra('lamps', { d: lamps });
}
