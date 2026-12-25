// Doors against flicker: draws the end of a walkway together with the houses there and moves the end by one to five centimetres until no surface lies in the plane of another one.
import { MeshBuilder } from '../../core/meshbuilder.js';
import { coplanar } from '../../core/lint.js';
import { buildArchetype } from '../../src/engine/build.js';
import layer from '../../src/layers/skywalks.js';

const { max, abs } = Math,
  REACH = 4.5,
  stub = { inst() {}, walk() {}, block() {}, extra() {}, i: null };
/** [further into the house, higher, to the left] in metres. */
const TRY = [[0, 0, 0]];
for (const y of [0, 0.016, -0.016, 0.03])
  for (const e of [0, 0.02, -0.02, 0.04, -0.035])
    for (const l of [0, 0.02, -0.02]) if (e || y || l) TRY.push([e, y, l]);
TRY.sort((a, b) => a.reduce((s, v) => s + abs(v), 0) - b.reduce((s, v) => s + abs(v), 0));

/** Triangles of mb whose box meets the box q = [x0, y0, z0, x1, y1, z1], added to m. */
function near(m, mb, q) {
  const P = mb.pos,
    I = mb.idx;
  for (let t = 0; t < mb.ni; t += 3) {
    let ok = true;
    for (let c = 0; c < 3 && ok; c++) {
      const a = P[I[t] * 3 + c],
        b = P[I[t + 1] * 3 + c],
        d = P[I[t + 2] * 3 + c];
      ok = max(a, b, d) > q[c] && Math.min(a, b, d) < q[c + 3];
    }
    if (!ok) continue;
    for (let k = 0; k < 3; k++) {
      const v = I[t + k];
      m.idx.push(m.pos.length / 3);
      m.pos.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
      for (let c = 0; c < 4; c++) {
        m.col.push(mb.col[v * 4 + c]);
        m.mat.push(mb.mat4[v * 4 + c]);
      }
    }
  }
  return m;
}

/** Sets it.j (link: its last point) or it.ja and it.jb (tube) where the plain end would flicker. lots: houses that may stand there. */
export function fitDoors(items, reg, env) {
  let moved = 0,
    left = 0;
  const mb = new MeshBuilder(1 << 15),
    city = { ...stub, mesh: () => mb };
  for (const it of items) {
    if (!(it.k === 't' || (it.k === 'l' && it.dr && it.dr.k !== 'hall'))) continue;
    for (const end of it.k === 't' ? [0, 1] : [1]) {
      const p = it.p[end ? it.p.length - 1 : 0],
        key = it.k === 't' ? (end ? 'jb' : 'ja') : 'j',
        q = [-REACH, p[1] - 1.4, -REACH, REACH, p[1] + 3.6, REACH],
        houses = new Set();
      env.lots.query(p[0] - 6, p[2] - 6, p[0] + 6, p[2] + 6, (l) => {
        if (!l.pad) houses.add(l);
        return false;
      });
      const start = () => {
          mb.reset();
          mb.stack.length = 0;
          mb.push().translate(-p[0], 0, -p[2]);
        },
        walls = [0, 1].map((lod) => {
          start();
          for (const l of [...houses].sort((a, b) => a.id - b.id)) {
            const a = reg.byId.get(l.arch);
            if (!a) continue;
            mb.push().translate(l.x, l.y, l.z).rotateY(l.yaw);
            try {
              buildArchetype(a, { ...l }, mb, lod);
            } catch {
              /* the city shows no such house either */
            }
            mb.pop();
          }
          mb.pop();
          return near({ pos: [], idx: [], col: [], mat: [] }, mb, q);
        });
      const flicker = () => {
        let s = 0;
        for (const lod of [0, 1]) {
          const w = walls[lod],
            n = w.idx.length / 3;
          if (!n) continue;
          start();
          layer.build({ meta: { skywalks: [it] }, inCell: () => true }, lod, city);
          mb.pop();
          const m = near({ pos: w.pos.slice(), idx: w.idx.slice(), col: w.col.slice(), mat: w.mat.slice() }, mb, q);
          for (const c of coplanar(m, { gap: 0.0095, minArea: 0.012, max: 400 }).worst)
            if (c.ta < n !== c.tb < n) s += c.area;
        }
        return s;
      };
      let best = null;
      for (const t of TRY) {
        if (t[0] || t[1] || t[2]) it[key] = t;
        else delete it[key];
        const s = flicker();
        if (!best || s < best.s - 1e-4) best = { s, t };
        if (!s) break;
      }
      if (best.t.some(Boolean)) {
        it[key] = best.t;
        moved++;
      } else delete it[key];
      if (best.s) left++;
    }
  }
  return { moved, left };
}
