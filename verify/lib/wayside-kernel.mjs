// Kernel of verify/wayside.mjs: reads tile files and asks the walker's own world (src/systems/walk.world.js) what lies behind a promenade and in front of a station exit. Changes nothing.
import fs from 'node:fs';
import { decodePack } from '../../core/pack.js';
import { HeightField } from '../../core/heightfield.js';
import { worldOf } from '../../src/systems/walk.world.js';
import { buildWater } from '../../src/systems/water-geometry.js';
let S, W, water;
const F = [],
  { min, max, abs, hypot, cos, sin, PI } = Math,
  SOFT = 'LNKBO',
  T = (v) => Math.floor((v + 24000) / 500);
export async function init(s) {
  S = s;
  const J = (f) => JSON.parse(fs.readFileSync(`${s.data}/${f}`, 'utf8')),
    h = decodePack(fs.readFileSync(s.data + '/height50.skt')),
    H = new Float32Array(h.arrays.h.length);
  for (let i = 0; i < H.length; i++) H[i] = h.meta.h0 + h.arrays.h[i] * h.meta.hs;
  const coarse = new HeightField(H, h.meta.n, h.meta.res);
  water = buildWater(J('rivers.json'), coarse).field;
  W = worldOf({
    world: J('world.json'),
    ground: (x, z) => coarse.at(x, z),
    water: { level: () => null },
    landmarks: { list: [], items: [] },
    tiles: { present: new Set(J('world.json').tiles) },
    file: async (f) => ({
      arrayBuffer: async () => {
        const b = fs.readFileSync(`${s.data}/${f}`);
        return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
      },
    }),
  });
}
/** Highest paved surface (road, sidewalk, block ground) at a place near height y, or null; terrain height in t. */
const at = (x, z, y, tol) => {
  W.floors(x, z, F);
  let p = null,
    t = null;
  for (let i = 0; i < F.length; i += 2) {
    if (F[i + 1] === 0) t = F[i];
    else if (abs(F[i] - y) < tol && (p === null || F[i] > p)) p = F[i];
  }
  return { p, t };
};
export async function job(q) {
  return q.exit ? exit(q) : shore(q);
}
/** Paved ground within 6 m of a station exit? */
async function exit({ x, z, y }) {
  await W.need(x, z, 30);
  let d = null,
    n = 1e9;
  for (let r = 0; r <= 24 && d === null; r += 1.5)
    for (let k = 0; k < (r ? 16 : 1) && d === null; k++) {
      const a = (k * PI) / 8,
        v = at(x + cos(a) * r, z + sin(a) * r, y ?? 0, y === undefined ? 1e9 : 6);
      if (v.p !== null) d = r;
      if (v.t !== null) n = min(n, v.t);
    }
  return { d };
}
async function shore({ i, j }) {
  const f = `${S.data}/tiles/${i}_${j}.skt`;
  if (!fs.existsSync(f)) return null;
  const runs = decodePack(fs.readFileSync(f)).meta.wfront || [],
    out = { ends: [], dike: [], gap: [], len: 0, gapLen: 0, slip: 0 };
  if (!runs.length) return out;
  await W.need((i + 0.5) * 500 - 24000, (j + 0.5) * 500 - 24000, 300);
  for (const r of runs) {
    if (!r.p || SOFT.includes(r.t)) continue;
    const n = r.t === 'D' ? 6 : 8,
      P = [];
    for (let k = 0; k + n - 1 < r.p.length; k += n) {
      const a = r.p[k + 2] / 1000,
        e = r.e?.length ? r.e[(k / n) * 3] / 100 : 0,
        ye = r.e?.length ? r.e[(k / n) * 3 + 1] / 100 : 0;
      P.push({
        x: r.x + r.p[k] / 100,
        z: r.z + r.p[k + 1] / 100,
        nx: cos(a),
        nz: sin(a),
        y: r.p[k + (n === 6 ? 3 : 5)] / 100,
        B: n === 6 ? 1.9 : r.p[k + 6] / 100,
        e,
        ye,
      });
    }
    if (P.length < 2) continue;
    const a = P[0],
      b = P[P.length - 1],
      en = (p, q, c) => ({
        x: +p.x.toFixed(2),
        z: +p.z.toFixed(2),
        y: p.y,
        u: r.u ? 1 : 0,
        t: r.t,
        B: p.B,
        dx: +(p.x - q.x).toFixed(2),
        dz: +(p.z - q.z).toFixed(2),
        c: c ? 1 : 0,
      });
    (r.t === 'D' ? out.dike : out.ends).push(en(a, P[1], r.a), en(b, P[P.length - 2], r.b));
    if (r.t === 'D' || r.u || r.t === 'Q' || r.t === 'M') continue;
    for (let k = 0; k + 1 < P.length; k++) {
      const p = P[k],
        q = P[k + 1],
        l = hypot(q.x - p.x, q.z - p.z),
        m = max(1, Math.round(l / 2));
      for (let c = 0; c < m; c++) {
        const t = (c + 0.5) / m,
          L = (u, v) => u + (v - u) * t,
          x = L(p.x, q.x),
          z = L(p.z, q.z),
          nx = L(p.nx, q.nx),
          nz = L(p.nz, q.nz),
          far = p.e > p.B + 0.01 && q.e > q.B + 0.01,
          B = far ? L(p.e, q.e) : L(p.B, q.B),
          y = far ? L(p.ye, q.ye) : L(p.y, q.y),
          w = l / m;
        if (B < 1.2) continue;
        out.len += w;
        const g = (e) => at(x + nx * (B + e), z + nz * (B + e), y, 0.8);
        let low = 1e9,
          e = 0.3,
          v = g(e);
        if (v.p !== null) continue;
        const back = v.t;
        for (; e < 4 && v.p === null; e += 0.3, v = g(e)) if (v.t !== null) low = min(low, v.t);
        const wl = water?.level ? water.level(x + nx * B, z + nz * B) : null;
        if (back === null) continue;
        const under = W.land(x + nx * (B - 0.6), z + nz * (B - 0.6));
        if (y - back > 0.46 && y - back < 1.6 && !(wl !== null && wl > under + 0.35)) out.slip += w; // from the ground behind it a walker gets below the paving
        if (v.p !== null && min(y, v.p) - low > 0.45) {
          out.gapLen += w;
          out.gap.push([
            +(x + nx * (B + e / 2)).toFixed(1),
            +(z + nz * (B + e / 2)).toFixed(1),
            +(min(y, v.p) - low).toFixed(2),
            +e.toFixed(1),
            +w.toFixed(1),
          ]);
        }
      }
    }
  }
  return out;
}
