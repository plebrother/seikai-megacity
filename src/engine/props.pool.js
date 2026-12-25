// Shared drawing of props. Every cell brings its own instance lists (a cell has 30 to 60 kinds of props, there are more than a hundred cells),
// but in the picture they are drawn from one InstancedMesh per kind, level and region: a hundred draw calls instead of thousands. The lists of the
// cells in view are copied together whenever a cell enters the picture. The meshes of the cells stay for their shadows and for the
// moments when a cell fades in or out.
// Kinds with a middle shape (field mid of the prop, a level between 0 and 1) are drawn with it beyond `near` metres: the lists are split again whenever
// the camera has moved STEP metres, never by a small move, so that nothing changes in a steady picture.
import * as THREE from 'three';
const STEP = 22;
const box = new THREE.Box3(),
  sphere = new THREE.Sphere(new THREE.Vector3(), 1e6),
  M = new THREE.Matrix4();
export class PropPools {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'props';
    this.group.matrixAutoUpdate = false;
    this.group.updateMatrixWorld = () => {};
    this.map = new Map();
    this.cells = [new Set(), new Set(), new Set()];
    this.drawn = [new Set(), new Set(), new Set()];
    this.dirty = [false, false, false];
    this.fr = new THREE.Frustum();
    this.bytes = 0;
    this.mid = null;
    /* (id) => middle geometry or null */ this.eye = new THREE.Vector3(1e9, 0, 0);
    this.turn = 0;
    this.near = 95;
    this.stats = { draws: 0, instances: 0, copies: 0 };
  }
  /** e: { lod, g (group at the region origin), box (world), props: [InstancedMesh] with name 'prop:<id>' }. The materials the props have now are kept. */
  add(e) {
    if (!e.props.length || e.pooled) return;
    e.pooled = true;
    this.cells[e.lod].add(e);
    this.dirty[e.lod] = true;
    for (const o of e.props) {
      const p = this.pool(o, e);
      p.list.set(e, o);
      p.stale = true;
    }
  }
  remove(e) {
    if (!e.pooled) return;
    e.pooled = false;
    this.cells[e.lod].delete(e);
    this.drawn[e.lod].delete(e);
    this.dirty[e.lod] = true;
    for (const o of e.props) {
      const p = this.pool(o, e);
      p.list.delete(e);
      p.stale = true;
      if (!p.list.size) {
        p.mesh.visible = false;
        if (p.mesh2) p.mesh2.visible = false;
        p.idle = performance.now();
      }
    }
  }
  pool(o, e) {
    const mat = o.userData.base || o.material,
      k = `${o.name}|${e.lod}|${e.region}|${mat.id}`;
    let p = this.map.get(k);
    if (p) return p;
    const far = (e.lod === 0 && this.mid?.(o.name.slice(5))) || null;
    p = {
      k,
      lod: e.lod,
      list: new Map(),
      mesh: null,
      far,
      mesh2: null,
      geo: o.geometry,
      mat,
      tint: !!o.instanceColor,
      at: e.g.position.clone(),
      name: o.name,
      n: 0,
      stale: true,
      idle: 0,
    };
    this.map.set(k, p);
    this.grow(p, Math.max(64, o.count * 4));
    return p;
  }
  drop(p) {
    for (const m of [p.mesh, p.mesh2])
      if (m) {
        this.group.remove(m);
        m.dispose();
        this.bytes -= p.cap * (p.tint ? 76 : 64);
      }
    p.mesh = p.mesh2 = null;
  }
  grow(p, n) {
    this.drop(p);
    p.cap = n;
    p.mesh = this.shape(p, p.geo, n);
    if (p.far) p.mesh2 = this.shape(p, p.far, n);
    p.stale = true;
    p.sig = '';
  }
  shape(p, geo, n) {
    this.bytes += n * (p.tint ? 76 : 64);
    const m = new THREE.InstancedMesh(geo, p.mat, n);
    m.name = 'pool:' + p.name.slice(5);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (p.tint) {
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    m.count = 0;
    m.frustumCulled = false;
    m.boundingSphere = sphere;
    m.matrixAutoUpdate = false;
    m.position.copy(p.at);
    m.updateMatrix();
    m.matrixWorld.copy(m.matrix);
    m.visible = false;
    this.group.add(m);
    return m;
  }
  update(cam) {
    this.fr.setFromProjectionMatrix(
      M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
      cam.coordinateSystem,
      cam.reversedDepth,
    );
    const c = cam.position,
      moved = this.eye.distanceToSquared(c) > STEP * STEP;
    if (moved) {
      this.eye.copy(c);
      this.turn++;
    }
    for (let l = 0; l < 3; l++) {
      const D = this.drawn[l];
      let go = this.dirty[l];
      if (!go)
        for (const e of this.cells[l])
          if (!D.has(e) && this.fr.intersectsBox(e.box)) {
            go = true;
            break;
          }
      if (!go) {
        if (moved && !l) for (const p of this.map.values()) if (p.far && p.list.size) this.fill(p, D);
        continue;
      }
      this.dirty[l] = false;
      D.clear(); // a wide margin, so that a turning view does not need new lists in every frame
      for (const e of this.cells[l]) {
        const m = 30 + 0.28 * box.copy(e.box).distanceToPoint(c);
        if (this.fr.intersectsBox(box.expandByScalar(m))) D.add(e);
      }
      for (const p of this.map.values()) if (p.lod === l) this.fill(p, D);
    }
    if (!(this.tick = ((this.tick || 0) + 1) % 600))
      for (const [k, p] of this.map)
        if (!p.list.size && performance.now() - p.idle > 20000) {
          this.drop(p);
          this.map.delete(k);
        }
  }
  fill(p, D) {
    let n = 0,
      sig = p.far ? this.turn + ':' : '';
    for (const [e, o] of p.list)
      if (D.has(e)) {
        n += o.count;
        sig += e.key + ',';
      }
    if (!p.stale && sig === p.sig) return;
    p.stale = false;
    if (n > p.cap) this.grow(p, Math.ceil(n * 1.5));
    p.sig = sig;
    p.stale = false;
    if (p.far) return this.split(p, D);
    const m = p.mesh,
      A = m.instanceMatrix,
      C = m.instanceColor;
    let k = 0;
    for (const [e, o] of p.list)
      if (D.has(e)) {
        A.array.set(o.userData.m, k * 16);
        if (C) C.array.set(o.userData.c, k * 3);
        k += o.count;
      }
    m.count = n;
    m.visible = n > 0;
    if (n)
      for (const [a, s] of C
        ? [
            [A, 16],
            [C, 3],
          ]
        : [[A, 16]]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, n * s);
        a.needsUpdate = true;
      }
    this.stats.copies += n;
  }
  /** Near instances into the full shape, the others into the middle one. */
  split(p, D) {
    const R = this.near * this.near,
      Q = [p.mesh, p.mesh2],
      K = [0, 0],
      ex = this.eye.x - p.at.x,
      ey = this.eye.y - p.at.y,
      ez = this.eye.z - p.at.z;
    for (const [e, o] of p.list)
      if (D.has(e)) {
        const A = o.userData.m,
          C = o.userData.c;
        for (let i = 0, j = 0; i < o.count; i++, j += 16) {
          const x = A[j + 12] - ex,
            y = A[j + 13] - ey,
            z = A[j + 14] - ez,
            s = x * x + y * y + z * z > R ? 1 : 0,
            m = Q[s],
            k = K[s]++,
            B = m.instanceMatrix.array;
          for (let t = 0; t < 16; t++) B[k * 16 + t] = A[j + t];
          if (C && m.instanceColor) {
            const c = m.instanceColor.array;
            c[k * 3] = C[i * 3];
            c[k * 3 + 1] = C[i * 3 + 1];
            c[k * 3 + 2] = C[i * 3 + 2];
          }
        }
      }
    Q.forEach((m, s) => {
      const n = (m.count = K[s]);
      m.visible = n > 0;
      if (n)
        for (const [a, w] of m.instanceColor
          ? [
              [m.instanceMatrix, 16],
              [m.instanceColor, 3],
            ]
          : [[m.instanceMatrix, 16]]) {
          a.clearUpdateRanges();
          a.addUpdateRange(0, n * w);
          a.needsUpdate = true;
        }
    });
    this.stats.copies += K[0] + K[1];
  }
  /** The prop meshes for a compile run and for statistics. */
  count() {
    let d = 0,
      n = 0;
    for (const p of this.map.values())
      for (const m of [p.mesh, p.mesh2])
        if (m?.visible) {
          d++;
          n += m.count;
        }
    this.stats.draws = d;
    this.stats.instances = n;
    return this.stats;
  }
}
