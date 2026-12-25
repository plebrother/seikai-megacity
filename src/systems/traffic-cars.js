// Drawing of the simulated vehicles. Everything is relative to an origin near the camera, so nothing trembles far from the map centre.
//   lod 0  the real model, one InstancedMesh per kind, the nearest ones cast their own shadow
//   lod 1, 2  all kinds in ONE draw call per level: the vertices of every model lie in a float texture and are fetched by gl_VertexID
//   shadows of everything that is not near come from two simple proxy bodies that only the shadow cameras see (layer 1)
// Brake lights, turn signals and the fade at the rim are done in the vertex shader from aCar = (fade, brake, blink, seed).
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { buildProp } from '../engine/props.js';
import { makeCityMaterial, toGeometry } from '../materials/city.js';
import { MeshBuilder } from '../../core/meshbuilder.js';
import { M } from '../../core/matids.js';

export const LOD = [95, 420]; // metres at a 50 degree lens
const REAL_SHADOW = 60,
  TEX_W = 512,
  HEAD = 70,
  TAIL = 45,
  BLINK = 35,
  WHITE = [0xf7f7f3, 0xd3d9de, 0x7fb0e6, 0xe8685a];
/** Lamp switching. The models mark lamps as EMISSIVE with fixed strengths (vehicles.kit.js: head 70, tail 45, blink 35). +x is the left side. */
const LAMPS = /* glsl */ `
in vec4 aCar; out float vFade;
vec4 carM, carC;
void carLamps(float x){
  if(carM.x!=${M.EMISSIVE}.) return; float k=carM.y; if(k!=${HEAD}.&&k!=${TAIL}.&&k!=${BLINK}.) return;
  bool on=(aCar.z>1.5||(abs(aCar.z)>.5&&x*aCar.z>0.))&&fract(uTime*1.45+aCar.w*7.)<.55;
  if(on){ carC.rgb=vec3(1.,.60,.12); carM.y=255.; }
  else if(k==${TAIL}.){ if(aCar.y>.5){ carC.rgb=vec3(1.,.20,.15); carM.y=255.; } else { carC.rgb=vec3(.72,.17,.17); if(uNight<.3) carM.x=${M.PLAIN}.; } }
  else if(k==${BLINK}.){ carC.rgb=vec3(.86,.55,.24); carM.x=${M.PLAIN}.; }
}
`;
const PULL = /* glsl */ `
in float aBase; uniform sampler2D uVerts; uniform float uPull;
vec4 vt(int k){ int i=(int(aBase)+gl_VertexID)*4+k; return texelFetch(uVerts,ivec2(i%${TEX_W},i/${TEX_W}),0); }
`;
/** City material with per-instance lamps, fade and outline id. pull: texture with the vertices; without it they come from attributes. Both cases are ONE program (uPull), because every program costs seconds at the first start. */
let blank = null;
export function carMaterial(pull) {
  if (!pull && !blank) {
    blank = new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType);
    blank.needsUpdate = true;
  }
  const m = makeCityMaterial({
    uniforms: { ...G, uFade: { value: 1 }, uVerts: { value: pull || blank }, uPull: { value: pull ? 1 : 0 } },
  });
  let v = m.vertexShader,
    f = m.fragmentShader;
  if (!/uniform\s+float[^;]*\buTime\b/.test(v)) v = 'uniform float uTime, uNight;\n' + v;
  const at = v.lastIndexOf('void main'),
    body = v
      .slice(at)
      .replace(/vIns\s*=\s*fract\([^;]*instanceMatrix[^;]*;/, 'vIns=aCar.w;')
      .replace(/vCol\.rgb\s*\*=\s*instanceColor;/, 'if(vCol.a>.998) vCol.rgb*=instanceColor;')
      .replace(
        /void main\s*\(\s*\)\s*\{/,
        'void main(){ vFade=aCar.x; vec3 carP=position,carN=normal; vec2 carU=uv; carC=aCol; carM=aMat; if(uPull>.5){ vec4 q0=vt(0),q1=vt(1); carP=q0.xyz; carN=q1.xyz; carU=vec2(q0.w,q1.w); carC=vt(2); carM=vt(3); } carLamps(carP.x);\n#define position carP\n#define normal carN\n#define uv carU\n#define aCol carC\n#define aMat carM\n',
      );
  m.vertexShader = v.slice(0, at) + PULL + LAMPS + body;
  const fa = f.lastIndexOf('void main');
  m.fragmentShader =
    f.slice(0, fa) +
    'in float vFade;\n' +
    f
      .slice(fa)
      .replace(/void main\s*\(\s*\)\s*\{/, 'void main(){ if(vFade<.999&&vFade<=bayer(gl_FragCoord.xy)) discard;');
  return m;
}

/** Simple body for a kind without a model. */
function plainCar(mb, [w, h, l], lod) {
  const x = w / 2,
    z = l / 2,
    tall = h > 2.2,
    y = tall ? h : h * 0.6;
  mb.use(0xffffff, M.PLAIN).box(-x, 0.25, -z, x, y, z, 'xXYzZ');
  if (!tall) mb.use(0x8fb6d8, M.PLAIN).box(-x * 0.86, y, -z * 0.8, x * 0.86, h, z * 0.35, 'xXYzZ');
  if (lod > 1) return;
  for (const s of [1, -1]) {
    mb.use(0xfff4dc, M.EMISSIVE, HEAD).box(s * x * 0.7 - 0.15, 0.6, z, s * x * 0.7 + 0.15, 0.76, z + 0.03, 'xXyYZ');
    mb.use(0xf0392f, M.EMISSIVE, TAIL).box(s * x * 0.7 - 0.15, 0.7, -z - 0.03, s * x * 0.7 + 0.15, 0.86, -z, 'xXyYz');
    for (const q of [z * 0.6, -z * 0.6])
      mb.use(0x414a58, M.PLAIN).box(s * x - 0.06, 0, q - 0.3, s * x + 0.04, 0.6, q + 0.3, 'xXyYzZ');
  }
}
const dyn = (a) => {
  a.setUsage(THREE.DynamicDrawUsage);
  return a;
};
const push = (a, n) => {
  a.clearUpdateRanges();
  a.addUpdateRange(0, n * a.itemSize);
  a.needsUpdate = true;
};

/** One instanced draw call: matrix, tint and aCar per vehicle, optionally the model number for vertex fetching. */
class Batch {
  constructor(geo, mat, cap, group, name, pulled) {
    this.geo = geo;
    this.cap = cap;
    this.n = this.cast = 0;
    this.ncast = 0;
    const m = (this.mesh = new THREE.InstancedMesh(geo, mat, cap));
    this.X = dyn(m.instanceMatrix).array;
    m.instanceColor = dyn(new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3));
    this.C = m.instanceColor.array;
    geo.setAttribute('aCar', (this.car = dyn(new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4))));
    if (pulled)
      geo.setAttribute('aBase', (this.base = dyn(new THREE.InstancedBufferAttribute(new Float32Array(cap), 1))));
    m.frustumCulled = false;
    m.count = 0;
    m.visible = false;
    m.name = name;
    group.add(m);
  }
  flush() {
    const m = this.mesh;
    m.visible = this.n > 0;
    if (!this.n) return;
    m.count = this.n;
    push(m.instanceMatrix, this.n);
    push(m.instanceColor, this.n);
    push(this.car, this.n);
    if (this.base) push(this.base, this.n);
  }
}
/** Writes a rigid pose: position, forward vector (unit), scale per axis. */
function pose(X, k, x, y, z, fx, fy, fz, sx, sy, sz) {
  const l = 1 / Math.sqrt(fx * fx + fz * fz || 1),
    rx = fz * l,
    rz = -fx * l;
  X[k] = rx * sx;
  X[k + 1] = 0;
  X[k + 2] = rz * sx;
  X[k + 3] = 0;
  X[k + 4] = fy * rz * sy;
  X[k + 5] = (fz * rx - fx * rz) * sy;
  X[k + 6] = -fy * rx * sy;
  X[k + 7] = 0;
  X[k + 8] = fx * sz;
  X[k + 9] = fy * sz;
  X[k + 10] = fz * sz;
  X[k + 11] = 0;
  X[k + 12] = x;
  X[k + 13] = y;
  X[k + 14] = z;
  X[k + 15] = 1;
}

export class CarPool {
  /** types: table of traffic-sim.js, defs: Map id -> prop, cap: most vehicles at a time. */
  constructor(group, types, defs, cap) {
    this.group = group;
    this.types = types;
    this.defs = defs;
    this.cap = cap;
    this.near = types.map(() => undefined);
    this.queue = types.map((_, i) => i);
    this.mat0 = carMaterial(null);
    this.errors = [];
    this.tint = types.map((t) => {
      const l = defs?.get(t.id)?.tint || (defs?.has(t.id) ? [0xffffff] : WHITE);
      return Float32Array.from(l.flatMap((c) => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255]));
    });
    this.lamps = Float32Array.from(
      types.flatMap((t) => {
        const q = defs?.get(t.id)?.lamps,
          [w, , l] = t.size;
        return [...(q?.head || [w * 0.36, 0.7, l / 2]), ...(q?.tail || [w * 0.4, 0.8, -l / 2])];
      }),
    );
    this.far = [this.pulled(1), this.pulled(2)];
    const box = (f) => {
      const mb = new MeshBuilder(64);
      f(mb);
      return toGeometry(mb.finish());
    }; // unit bodies, a little smaller than the vehicles so that they never shade their own paint
    this.shade = [
      box((m) => m.box(-0.42, 0.14, -0.46, 0.42, 0.52, 0.46).box(-0.36, 0.52, -0.38, 0.36, 0.86, 0.1, 'xXYzZ')),
      box((m) => m.box(-0.45, 0.12, -0.47, 0.45, 0.92, 0.47)),
    ].map((g, i) => {
      const m = new THREE.InstancedMesh(g, this.mat0, cap);
      dyn(m.instanceMatrix);
      m.layers.set(1);
      m.frustumCulled = false;
      m.count = 0;
      m.visible = false;
      m.name = 'traffic:shade' + i;
      group.add(m);
      return { m, X: m.instanceMatrix.array, n: 0 };
    });
  }
  build(i, lod) {
    const t = this.types[i],
      d = this.defs?.get(t.id);
    if (d)
      try {
        const m = buildProp(d, t.id, lod);
        if (m || lod < 2) return m;
      } catch (e) {
        this.errors.push(`${t.id}: ${e.message}`);
      }
    const mb = new MeshBuilder(256);
    plainCar(mb, t.size, lod);
    return mb.finish();
  }
  /** All models of one level in a texture: 4 texels per vertex (position + u, normal + v, colour, material), a block of the same size per kind. */
  pulled(lod) {
    const L = this.types.map((_, i) => this.build(i, lod)),
      nv = Math.max(3, ...L.map((m) => m?.idx.length || 0)),
      h = Math.ceil((L.length * nv * 4) / TEX_W),
      D = new Float32Array(TEX_W * h * 4);
    L.forEach((m, t) => {
      if (m)
        for (let k = 0; k < m.idx.length; k++) {
          const i = m.idx[k],
            o = (t * nv + k) * 16;
          D.set(
            [
              m.pos[i * 3],
              m.pos[i * 3 + 1],
              m.pos[i * 3 + 2],
              m.uv[i * 2],
              m.nor[i * 4] / 127,
              m.nor[i * 4 + 1] / 127,
              m.nor[i * 4 + 2] / 127,
              m.uv[i * 2 + 1],
              m.col[i * 4] / 255,
              m.col[i * 4 + 1] / 255,
              m.col[i * 4 + 2] / 255,
              m.col[i * 4 + 3] / 255,
              m.mat[i * 4],
              m.mat[i * 4 + 1],
              m.mat[i * 4 + 2],
              m.mat[i * 4 + 3],
            ],
            o,
          );
        }
    });
    const tex = new THREE.DataTexture(D, TEX_W, h, THREE.RGBAFormat, THREE.FloatType);
    tex.needsUpdate = true;
    const g = new THREE.BufferGeometry();
    for (const k of ['position', 'normal']) g.setAttribute(k, new THREE.BufferAttribute(new Uint8Array(nv * 3), 3)); // never read, but three.js makes another program for a geometry without normals
    const b = new Batch(g, carMaterial(tex), this.cap, this.group, 'traffic:lod' + lod, true);
    b.nv = nv;
    return b;
  }
  /** Near models are built one after the other, a few milliseconds each, most common kinds first. */
  buildNext(ms) {
    const t0 = performance.now();
    while (this.queue.length && performance.now() - t0 < ms) {
      const i = this.queue.shift();
      if (this.near[i] === undefined) this.model(i);
    }
  }
  model(i, cap = 12) {
    const old = this.near[i];
    let g;
    if (old) {
      g = old.geo.clone();
      g.deleteAttribute('aCar');
    } else {
      const m = this.build(i, 0);
      if (!m) return (this.near[i] = null);
      g = toGeometry(m);
    }
    const b = (this.near[i] = new Batch(g, this.mat0, cap, this.group, 'traffic:' + this.types[i].id, false));
    b.mesh.layers.enable(1);
    b.mesh.onBeforeRender = (r, s, cam) => {
      b.mesh.count = cam.isOrthographicCamera ? b.cast : b.n;
    }; // nearest first: only those cast their own shadow
    if (old) {
      b.X.set(old.X);
      b.C.set(old.C);
      b.car.array.set(old.car.array);
      b.n = old.n;
      b.cast = old.cast;
      this.group.remove(old.mesh);
      old.mesh.dispose();
      old.geo.dispose();
    }
    return b;
  }
  begin() {
    for (const b of this.near) if (b) b.n = b.cast = 0;
    for (const b of this.far) b.n = 0;
    for (const s of this.shade) s.n = 0;
  }
  /** Adds one vehicle (position relative to the group). real: casts the shadow of its own model; those must come before the others of the level. */
  put(type, lod, real, x, y, z, fx, fy, fz, seed, fade, brake, blink) {
    let b = lod ? this.far[lod - 1] : this.near[type];
    if (!b) {
      if (b === undefined && this.queue[0] !== type) this.queue.unshift(type);
      b = this.far[0];
      real = false;
      lod = 1;
    }
    if (b.n >= b.cap) {
      if (lod) return;
      b = this.model(type, b.cap * 2);
    }
    const i = b.n++,
      T = this.tint[type],
      c = (seed % (T.length / 3)) * 3,
      C = b.C,
      j = i * 3,
      A = b.car.array,
      k = i * 4;
    pose(b.X, i * 16, x, y, z, fx, fy, fz, 1, 1, 1);
    C[j] = T[c];
    C[j + 1] = T[c + 1];
    C[j + 2] = T[c + 2];
    A[k] = fade;
    A[k + 1] = brake;
    A[k + 2] = blink;
    A[k + 3] = (seed & 255) / 256;
    if (lod) b.base.array[i] = type * b.nv;
    if (real && !lod) {
      b.cast = b.n;
      return;
    }
    if (fade < 0.6) return;
    const z3 = this.types[type].size,
      s = this.shade[z3[1] > 2.2 ? 1 : 0];
    pose(s.X, s.n++ * 16, x, y, z, fx, fy, fz, z3[0], z3[1], z3[2]);
  }
  end() {
    for (const b of this.near) if (b) b.flush();
    for (const b of this.far) b.flush();
    for (const s of this.shade) {
      s.m.visible = s.n > 0;
      s.m.count = s.n;
      if (s.n) push(s.m.instanceMatrix, s.n);
    }
  }
}
