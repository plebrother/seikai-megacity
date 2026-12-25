// Kernel of lots.mjs: builds sample lots of one archetype with their neighbours and looks for nearly coplanar faces.
import { loadRegistry } from '../src/buildings/index.js';
import { loadProps } from '../src/engine/props.js';
import { buildArchetype } from '../src/engine/build.js';
import { MeshBuilder } from '../core/meshbuilder.js';
import { coplanar } from '../core/lint.js';
import { unpackInfo, ZONE_LIST } from '../core/constants.js';
Error.stackTraceLimit = 30;
const from = () =>
  new Error().stack
    .split('\n')
    .slice(3)
    .filter((l) => !/meshbuilder\.js/.test(l))
    .map((l) => /([\w-]+\.m?js):(\d+):(\d+)/.exec(l))
    .filter((m) => m && !/^(lots-kernel|build|parallel)\.m?js$/.test(m[1]))
    .slice(0, +process.env.DEEP || 4)
    .map((m) => `${m[1]}:${m[2]}:${m[3]}`)
    .join(' < ');
class Traced extends MeshBuilder {
  i3(a, b, c) {
    (this.src ||= [])[this.ni / 3] = from();
    super.i3(a, b, c);
  }
}
let reg;
export async function init() {
  reg = await loadRegistry();
  await loadProps();
}
const lotOf = (s, i) => {
  const o = i * 9,
    { F, U } = s,
    f = unpackInfo(U[i * 3 + 2]);
  return {
    i,
    x: F[o],
    y: F[o + 1],
    z: F[o + 2],
    yaw: F[o + 3],
    w: F[o + 4],
    d: F[o + 5],
    h: F[o + 6],
    drop: F[o + 7],
    front: F[o + 8],
    arch: s.names[U[i * 3]],
    seed: U[i * 3 + 1],
    floors: f.floors,
    zone: ZONE_LIST[f.zone].key,
    int: f.intensity,
    flags: f.flags,
  };
};
/** Gap between two lots seen as rectangles (separating axes), less than 0: overlap. */
function gap(a, b) {
  let g = -1e9;
  for (const [p, q] of [
    [a, b],
    [b, a],
  ]) {
    const c = Math.cos(p.yaw),
      s = Math.sin(p.yaw),
      dx = q.x - p.x,
      dz = q.z - p.z,
      u = dx * c - dz * s,
      v = dx * s + dz * c,
      t = q.yaw - p.yaw,
      C = Math.abs(Math.cos(t)),
      S = Math.abs(Math.sin(t));
    g = Math.max(g, Math.abs(u) - p.w / 2 - (q.w * C + q.d * S) / 2, Math.abs(v) - p.d / 2 - (q.w * S + q.d * C) / 2);
  }
  return g;
}
const near = (s, l) => {
  const r = [],
    { G, F, U } = s,
    cx = Math.floor((l.x + 24000) / 64),
    cz = Math.floor((l.z + 24000) / 64),
    k = 1 + (Math.max(l.w, l.d) > 60 ? 1 : 0);
  for (let j = cz - k; j <= cz + k; j++)
    for (let i = cx - k; i <= cx + k; i++)
      if (i >= 0 && j >= 0 && i < G && j < G)
        for (let q = s.start[j * G + i]; q < s.start[j * G + i + 1]; q++) {
          const t = s.item[q];
          if (t === l.i) continue;
          const o = t * 9;
          if (Math.hypot(F[o] - l.x, F[o + 2] - l.z) > (Math.hypot(F[o + 4], F[o + 5]) + Math.hypot(l.w, l.d)) / 2 + 1)
            continue;
          const b = lotOf(s, t);
          if (reg.byId.get(b.arch) && gap(l, b) < 0.9) r.push(b);
        }
  void U;
  return r;
};
export function job(J, s) {
  const out = { id: J.id, city: J.city, n: J.lots.length, groups: [], thrown: [], out: [] },
    K = new Map();
  for (const i of J.lots) {
    const l = lotOf(s, i),
      L = [l, ...near(s, l)],
      rg = [],
      mb = new MeshBuilder(1 << 15),
      put = (m, b) => {
        m.push()
          .translate(b.x - l.x, b.y - l.y, b.z - l.z)
          .rotateY(b.yaw);
        buildArchetype(reg.byId.get(b.arch), b, m, s.lod);
        m.pop();
      };
    let own = 0;
    try {
      for (const b of L) {
        rg.push(mb.ni / 3);
        put(mb, b);
        if (b === l) own = mb.ni / 3;
      }
    } catch (e) {
      out.thrown.push(e.stack.split('\n').slice(0, 2).join(' '));
      continue;
    }
    const m = mb.finish();
    if (!m) continue;
    {
      const c = Math.cos(l.yaw),
        S = Math.sin(l.yaw);
      let far = 0,
        ft = 0;
      for (let t = 0; t < own * 3; t++) {
        const v = m.idx[t] * 3,
          x = m.pos[v],
          z = m.pos[v + 2],
          u = x * c - z * S,
          w = x * S + z * c;
        const o = Math.max(Math.abs(u) - l.w / 2 - (l.flags & (u < 0 ? 16 : 32) ? 1 : 0), Math.abs(w) - l.d / 2);
        if (o > far) {
          far = o;
          ft = Math.floor(t / 3);
        }
      }
      if (far > (s.over || 0.75)) {
        const x = new Traced(8192);
        put(x, l);
        out.out.push([
          far,
          i,
          x.src[ft],
          `${l.w.toFixed(1)}x${l.d.toFixed(1)} fl ${l.floors} front ${l.front.toFixed(1)} at ${l.x.toFixed(1)},${l.y.toFixed(1)},${l.z.toFixed(1)}`,
        ]);
      }
    }
    const c = coplanar(m, { minArea: s.min, max: 400 });
    if (!c.pairs) continue;
    const at = (t) => {
        let k = L.length - 1;
        while (k && rg[k] > t) k--;
        return k;
      },
      src = new Map(),
      line = (t) => {
        const k = at(t);
        if (!src.has(k)) {
          const x = new Traced(8192);
          put(x, L[k]);
          src.set(k, x.src);
        }
        return src.get(k)[t - rg[k]];
      };
    for (const w of c.worst) {
      const a = at(w.ta),
        b = at(w.tb);
      if (a && b) continue;
      const next = a !== b,
        key = [line(w.ta), line(w.tb)].sort().join('  AND  '),
        g = K.get(key) || { key, next, n: 0, area: 0, w, eg: '' };
      if (!g.n || (!next && g.area < w.area)) {
        const q = L[a || b],
          c0 = Math.cos(l.yaw),
          s0 = Math.sin(l.yaw),
          [X, Y, Z] = w.at,
          [nx, ny, nz] = w.n;
        g.eg = `local ${(X * c0 - Z * s0).toFixed(2)},${Y.toFixed(2)},${(X * s0 + Z * c0).toFixed(2)} n ${(nx * c0 - nz * s0).toFixed(1)},${ny.toFixed(1)},${(nx * s0 + nz * c0).toFixed(1)} of ${l.arch} ${l.w.toFixed(1)}x${l.d.toFixed(1)} fl ${l.floors} drop ${l.drop.toFixed(1)} front ${l.front.toFixed(1)} flags ${l.flags} seed ${l.seed} at ${l.x.toFixed(1)},${l.y.toFixed(1)},${l.z.toFixed(1)}${next ? ` | ${q.arch} ${q.w.toFixed(1)}x${q.d.toFixed(1)} at ${q.x.toFixed(1)},${q.z.toFixed(1)}` : ''}`;
      }
      g.n++;
      g.area += w.area * (next ? 0.5 : 1);
      K.set(key, g);
    }
  }
  out.out.sort((a, b) => b[0] - a[0]);
  out.groups = [...K.values()];
  return out;
}
