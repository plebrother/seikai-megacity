// lab.html?module=/src/layers/yards-lab.js[&own=cars,rail][&w=&d=][&lod=1]   all own yards side by side, or chosen ones in four sizes
import { archetypes as A } from './yards-heavy.js';
import { archetypes as B } from './yards-city.js';
import { io } from './buildings.js';
import { Out, buildArchetype } from '../engine/build.js';
import { loadProps, buildProp } from '../engine/props.js';
import { toGeometry } from '../materials/city.js';
import { hashN } from '../../core/rng.js';
export async function lab(app) {
  const P = app.params,
    T = app.THREE,
    lod = +(P.get('lod') || 0),
    only = P.get('own')?.split(','),
    out = new Out(0, 0),
    mb = out.mesh(),
    info = [],
    SZ = [
      [52, 38],
      [36, 26],
      [80, 46],
      [22, 18],
    ];
  mb.io = lod < 2 ? io(mb, out) : null;
  let x = 0,
    z = 0,
    row = 0,
    right = 0;
  const pick = (r, v) => Math.max(r[0], Math.min(r[1], v));
  for (const a of [...A, ...B]) {
    if (only && !only.includes(a.id.slice(5))) continue;
    for (let k = 0; k < (only ? 4 : 1); k++) {
      const w = pick(a.w, +(P.get('w') || SZ[k][0])),
        d = pick(a.d, +(P.get('d') || SZ[k][1]));
      if (x + w > 300) {
        x = 0;
        z += row + 8;
        row = 0;
      }
      const n = mb.ni;
      mb.push().translate(x + w / 2, 0.2, z + d / 2);
      buildArchetype(
        a,
        {
          w,
          d,
          h: 8,
          floors: 1,
          drop: 0.4,
          front: 0,
          gate: w * 0.12,
          seed: hashN(a.id.length, k, a.id.charCodeAt(6)),
          zone: 'PORT',
          int: 0.5,
          flags: 0,
        },
        mb,
        lod,
      );
      mb.pop();
      info.push(`${a.id} ${a.zh} ${w}x${d} ${(mb.ni - n) / 3} tris`);
      x += w + 6;
      right = Math.max(right, x);
      row = Math.max(row, d);
    }
  }
  mb.io = null;
  const o = new T.Mesh(toGeometry(mb.finish()), app.materials.city);
  o.layers.enable(1);
  app.scene.add(o);
  const { defs } = await loadProps(),
    q = new T.Object3D(),
    c = new T.Color();
  for (const [id, l] of out.i) {
    const def = defs.get(id),
      f = def && buildProp(def, id, lod);
    if (!f) {
      info.push('no prop ' + id);
      continue;
    }
    const n = l.length / 6,
      m = new T.InstancedMesh(toGeometry(f), app.materials.city, n);
    for (let i = 0; i < n; i++) {
      const p = l.slice(i * 6, i * 6 + 6);
      q.position.set(p[0], p[1], p[2]);
      q.rotation.y = p[3];
      q.scale.setScalar(p[4]);
      q.updateMatrix();
      m.setMatrixAt(i, q.matrix);
      if (def.tint) m.setColorAt(i, c.set(def.tint[Math.abs(p[5]) % def.tint.length]));
    }
    m.layers.enable(1);
    app.scene.add(m);
  }
  return { center: [right / 2, 2, (z + row) / 2], radius: Math.max(right, z + row) / 2, info };
}
