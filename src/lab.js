// Module viewer. Examples (all accept hour=, lod=0..2, yaw=, pitch=, dist=, seed=, info=0):
//   lab.html?family=houses            every archetype of a family        &n=3 variants each  &cols=3 columns
//   lab.html?arch=gen_house,gen_block given archetypes                   &w= &d= &floors= &zone= &slope=1
//   lab.html?prop=tree_a,lamp_b       props          lab.html?props=trees  a whole prop file
//   lab.html?landmark=seikai_tower    one landmark (lod 0 or 1)
//   lab.html?module=/src/x.js         calls the module's exported `lab(app)`; it may return {center:[x,y,z], radius}
import { App } from './engine/app.js';
import { loadRegistry } from './buildings/index.js';
import { loadProps, buildProp } from './engine/props.js';
import { buildArchetype, buildLandmark } from './engine/build.js';
import { toGeometry } from './materials/city.js';
import { MeshBuilder } from '../core/meshbuilder.js';
import { M } from '../core/matids.js';
import { Rng, hashN } from '../core/rng.js';
import { LANDMARKS } from '../plan/masterplan.js';
const app = new App({ canvas: document.getElementById('c') }),
  P = app.params,
  T = app.THREE;
window.__app = app;
const info = [],
  num = (k, d) => (P.has(k) ? +P.get(k) : d);
try {
  await app.addSystems(['tod', 'sky', 'clouds', 'nightlights']);
  const lod = num('lod', 0),
    mb = new MeshBuilder(65536),
    n = num('n', 3),
    seed = num('seed', 1);
  let R = 20,
    C = [0, 6, 0];
  const labels = [],
    insts = [];
  const add = (m, x = 0, z = 0, mat = 'city') => {
    const f = m.finish();
    if (!f) return;
    const o = new T.Mesh(toGeometry(f), app.materials[mat]);
    o.position.set(x, 0, z);
    o.layers.enable(1);
    app.scene.add(o);
    return o;
  };
  if (P.has('family') || P.has('arch')) {
    const reg = await loadRegistry();
    info.push(...reg.errors.map((e) => `ERROR ${e.family}: ${e.error}`));
    const ids = P.get('arch')?.split(','),
      L = reg.list.filter((a) => (ids ? ids.includes(a.id) : a.family === P.get('family')));
    let z = 0,
      maxX = 0,
      X0 = 0,
      zMin = 0,
      k = 0;
    const per = Math.ceil(L.length / num('cols', L.length > 5 ? 3 : 1)); // archetypes one behind the other, in &cols= columns
    for (const a of L) {
      let x = X0,
        tr = 0,
        dep = 0;
      for (let i = 0; i < n; i++) {
        const r = new Rng(hashN(seed, i, a.id.length, a.id.charCodeAt(a.id.length - 1))),
          t = n > 1 ? i / (n - 1) : 0.5,
          w = num('w', a.w[0] + (a.w[1] - a.w[0]) * t),
          d = num('d', a.d[0] + (a.d[1] - a.d[0]) * r.next()),
          fl = num('floors', Math.round(a.floors[0] + (a.floors[1] - a.floors[0]) * t));
        const b = {
          w,
          d,
          floors: fl,
          h: fl * a.floorH,
          drop: P.has('slope') ? 3 : 0.6,
          front: P.has('slope') ? -1.5 : 0,
          seed: r.uint(),
          zone: P.get('zone') || Object.keys(a.zones)[0],
          int: ((a.int?.[0] ?? 0) + (a.int?.[1] ?? 1)) / 2,
          flags: 0,
        };
        const m = new MeshBuilder(8192),
          P0 = [x + w / 2, z - d / 2];
        m.io = {
          inst: (id, px, py, pz, yw = 0, sc = 1) => {
            const q = m.m;
            insts.push([
              id,
              q[0] * px + q[1] * py + q[2] * pz + q[3] + P0[0],
              q[4] * px + q[5] * py + q[6] * pz + q[7],
              q[8] * px + q[9] * py + q[10] * pz + q[11] + P0[1],
              yw + Math.atan2(q[2], q[0]),
              sc,
            ]);
          },
        };
        buildArchetype(a, b, m, lod);
        tr += m.tris;
        add(m, ...P0);
        labels.push([a.id, x, z]);
        x += w + 6;
        dep = Math.max(dep, d);
      }
      maxX = Math.max(maxX, x);
      info.push(`${a.id.padEnd(24)} ${a.zh}  avg ${Math.round(tr / n)} tris`);
      z -= dep + 12;
      zMin = Math.min(zMin, z);
      if (++k % per === 0) {
        X0 = maxX + 10;
        z = 0;
      }
    }
    if (insts.length) {
      const { defs } = await loadProps(),
        by = new Map();
      for (const q of insts) (by.get(q[0]) || by.set(q[0], []).get(q[0])).push(q);
      for (const [id, l] of by) {
        const d = defs.get(id),
          f = d && buildProp(d, id, lod);
        if (!f) {
          info.push('no prop ' + id);
          continue;
        }
        const o = new T.InstancedMesh(toGeometry(f), app.materials.city, l.length),
          q = new T.Object3D(),
          c = new T.Color();
        l.forEach((p, i) => {
          q.position.set(p[1], p[2], p[3]);
          q.rotation.y = p[4];
          q.scale.setScalar(p[5]);
          q.updateMatrix();
          o.setMatrixAt(i, q.matrix);
          if (d.tint) o.setColorAt(i, c.set(d.tint[i % d.tint.length]));
        });
        o.layers.enable(1);
        app.scene.add(o);
      }
    }
    const hgt = Math.max(...L.map((a) => a.floors[1] * a.floorH), 6);
    C = [maxX / 2, Math.min(hgt * 0.35, 60), zMin / 2];
    R = Math.max(maxX / 2, -zMin / 2, hgt * 0.5);
  } else if (P.has('prop') || P.has('props')) {
    const { defs, errors } = await loadProps();
    info.push(...errors);
    const ids = P.get('prop')?.split(',') || [...defs].filter(([, d]) => d.file === P.get('props')).map(([k]) => k);
    let x = 0,
      h = 2,
      rows = Math.ceil(Math.sqrt(ids.length)),
      z = 0,
      rowD = 0,
      maxX = 0;
    ids.forEach((id, i) => {
      const f = buildProp(defs.get(id), id, lod);
      if (!f) {
        info.push(id + ' (empty)');
        return;
      }
      const w = f.box[3] - f.box[0],
        d = f.box[5] - f.box[2];
      h = Math.max(h, f.box[4]);
      const o = new T.Mesh(toGeometry(f), app.materials.city);
      o.position.set(x - f.box[0], 0, z);
      o.layers.enable(1);
      app.scene.add(o);
      info.push(
        `${id.padEnd(24)} ${f.idx.length / 3} tris  ${w.toFixed(1)} x ${f.box[4].toFixed(1)} x ${d.toFixed(1)} m`,
      );
      x += w + 1.2 + h * 0.1;
      rowD = Math.max(rowD, d);
      maxX = Math.max(maxX, x);
      if ((i + 1) % rows === 0) {
        x = 0;
        z -= rowD + 2.5;
        rowD = 0;
      }
    });
    C = [maxX / 2, h * 0.4, z / 2];
    R = Math.max(maxX / 2, -z / 2, h * 0.6);
  } else if (P.has('landmark')) {
    const L = LANDMARKS.find((l) => l.id === P.get('landmark')),
      r = await buildLandmark(L, lod);
    info.push(`${L.id} ${L.zh}  ${r.tris} tris`, ...(r.missing ? ['(no module yet: placeholder)'] : []), ...r.errors);
    const { defs } = await loadProps();
    for (const [b, m] of Object.entries(r.meshes)) {
      if (b === 'glow' && !app.materials.glow) continue;
      const o = new T.Mesh(toGeometry(m), app.materials[b] || app.materials.city);
      o.layers.enable(1);
      app.scene.add(o);
    }
    for (const [id, a] of Object.entries(r.inst)) {
      const d = defs.get(id);
      if (!d) {
        info.push('unknown prop ' + id);
        continue;
      }
      const g = toGeometry(buildProp(d, id, lod)),
        o = new T.InstancedMesh(g, app.materials.city, a.length / 6),
        q = new T.Object3D();
      for (let i = 0; i < a.length / 6; i++) {
        q.position.set(a[i * 6], a[i * 6 + 1], a[i * 6 + 2]);
        q.rotation.y = a[i * 6 + 3];
        q.scale.setScalar(a[i * 6 + 4]);
        q.updateMatrix();
        o.setMatrixAt(i, q.matrix);
        if (d.tint)
          o.setColorAt(i, new T.Color().setHex(d.tint[(a[i * 6 + 5] >>> 0) % d.tint.length], T.LinearSRGBColorSpace));
      }
      o.layers.enable(1);
      app.scene.add(o);
    }
    C = [0, L.h * 0.45, 0];
    R = Math.max(L.w, L.d, L.h) * 0.62;
  } else if (P.has('module')) {
    const m = await import(P.get('module')),
      r = await m.lab(app);
    if (r?.center) C = r.center;
    if (r?.radius) R = r.radius;
    if (r?.info) info.push(...[].concat(r.info));
  }
  if (!P.has('noground')) {
    const g = new MeshBuilder(64),
      S = Math.max(600, R * 8);
    g.use(0xc9d6c0, M.PAVING).box(-S, -1, -S, S, -0.05, S, 'Y');
    const o = add(g, C[0], C[2]);
    o.name = 'ground';
    g.reset();
  }
  const h = new MeshBuilder(64);
  h.use(0xe0503a).box(-0.25, 0, -0.15, 0.25, 1.7, 0.15);
  add(h, C[0], C[2] + R * 0.02 + (P.has('family') ? -C[2] + 3 : 0)); // 1.7 m figure for scale
  const yaw = num('yaw', 28),
    pitch = num('pitch', -22),
    dist = num('dist', R * 2.35),
    a = (yaw * Math.PI) / 180,
    e = (-pitch * Math.PI) / 180;
  if (P.has('at')) C = P.get('at').split(',').map(Number);
  app.setView({
    x: C[0] + Math.sin(a) * Math.cos(e) * dist,
    y: C[1] + Math.sin(e) * dist,
    z: C[2] + Math.cos(a) * Math.cos(e) * dist,
    yaw: -yaw,
    pitch,
    fov: num('fov', 45),
  });
  await app.addSystems(['controls']);
  if (P.get('info') !== '0') document.getElementById('i').textContent = info.join('\n');
  window.__info = info;
  app.coarse = { at: () => -1e4 };
  app.start();
  if (P.has('shot')) {
    app.paused = true;
    for (let i = 0; i < 4; i++) {
      app.frame(0.016);
      await new Promise((r) => setTimeout(r, 30));
    }
  }
  window.__READY = true;
} catch (e) {
  console.error(e);
  document.getElementById('i').textContent = String(e.stack || e);
  window.__FAILED = String(e.stack || e);
}
