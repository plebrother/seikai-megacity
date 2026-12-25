// Water of the whole city: sea, rivers, streams, canals, lakes and moats as one mesh (water-geometry.js), one material (water-shader.js).
//   app.water.level(x, z)      surface height, or null where there is no water (or the ground is above it)
//   app.water.current(x, z, out = [0, 0])   flow in m/s [east, south]
//   app.water.wake(slot, x, z, heading, speed, size)   slots 0..63, call it every frame for a moving boat. heading = yaw of the boat
//                              (0 = +z south, bow along (sin, cos)), speed m/s, size = length in m. speed or size 0 removes the wake.
//   app.water.id(x, z)         id of the river / lake, 'sea' or null
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { buildWater } from './water-geometry.js';
import { ShoreWindow } from './water-shore.js';
import { STROKES, VERT, FRAG } from './water-shader.js';
const SLOTS = 64,
  WM = 192,
  WC = 250;

function paintStrokes(r) {
  const rt = new THREE.WebGLRenderTarget(1024, 1024, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    anisotropy: Math.min(8, r.capabilities.getMaxAnisotropy()),
  });
  const m = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      vertexShader: 'out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: STROKES,
    }),
    g = new THREE.PlaneGeometry(2, 2),
    q = new THREE.Mesh(g, m),
    s = new THREE.Scene();
  q.frustumCulled = false;
  s.add(q);
  const old = r.getRenderTarget();
  r.setRenderTarget(rt);
  r.render(s, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1));
  r.setRenderTarget(old);
  m.dispose();
  g.dispose();
  return rt.texture;
}
export async function create(app) {
  const R = await app.json('rivers.json').catch((e) => {
      console.error('[water] rivers.json', e);
      return { rivers: [], lakes: [], coast: [], sea: { level: 0 } };
    }),
    W = buildWater(R, app.coarse),
    F = W.field;
  const g = new THREE.BufferGeometry(),
    at = (n, a, k) => g.setAttribute(n, new THREE.BufferAttribute(a, k));
  at('position', W.pos, 3);
  at('aFlow', W.flow, 4);
  at('aInfo', W.info, 4);
  at('aDir', W.dir, 3);
  g.setIndex(new THREE.BufferAttribute(W.idx, 1));
  const shore = new ShoreWindow(app, W.shores),
    ids = new Uint8Array(WM * WM * 8),
    map = new THREE.DataTexture(ids, WM, WM * 2, THREE.RGBAFormat, THREE.UnsignedByteType),
    A = Array.from({ length: SLOTS }, () => new THREE.Vector4()),
    B = Array.from({ length: SLOTS }, () => new THREE.Vector4());
  map.needsUpdate = true;
  const far = app.farterrain?.object?.children?.[0]?.material?.uniforms,
    blank = new THREE.DataTexture(new Float32Array(1), 1, 1, THREE.RedFormat, THREE.FloatType);
  blank.needsUpdate = true; // the grid that the far terrain draws
  const hi = new THREE.Vector3(),
    lo = new THREE.Vector3(),
    u = {
      ...G,
      uCamHi: { value: hi },
      uCamLo: { value: lo },
      uFine: { value: shore.tex },
      uWin: { value: shore.win },
      uStroke: { value: paintStrokes(app.renderer) },
      uGroundOn: { value: 0 },
      uFarH: far?.tH || { value: blank },
      uFarGrid: { value: new THREE.Vector2(far?.tH ? far.uMax.value : 0, far?.tH ? far.uCell.value : 50) },
      uWakeMap: { value: map },
      uWakeA: { value: A },
      uWakeB: { value: B },
    };
  const m = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: u,
      vertexShader: VERT,
      fragmentShader: FRAG,
    }),
    o = new THREE.Mesh(g, m);
  o.name = 'water';
  o.frustumCulled = false;
  o.renderOrder = 500; // after the city: hidden water costs nothing
  // The camera position is passed in two parts, whole 64 m steps and the rest: no trembling shore lines far from the origin.
  o.onBeforeRender = (r, s, cam) => {
    const p = cam.position;
    hi.set(Math.round(p.x / 64) * 64, Math.round(p.y / 64) * 64, Math.round(p.z / 64) * 64);
    lo.subVectors(p, hi);
    u.uGroundOn.value = G.uGround.value ? 1 : 0;
    m.uniformsNeedUpdate = true;
  };
  app.materials.water = m;
  app.scene.add(o);

  const boats = Array.from({ length: SLOTS }, () => ({ on: false, x: 0, z: 0, L: 0 })),
    touched = [];
  let dirty = false;
  /** Lists in every 250 m cell the wakes that can reach it (eight at most: four in the lower, four in the upper half of the map). */
  function sortWakes() {
    const H = WM * WM * 4;
    for (const k of touched) for (let q = 0; q < 4; q++) ids[k * 4 + q] = ids[H + k * 4 + q] = 0;
    touched.length = 0;
    for (let i = 0; i < SLOTS; i++) {
      const b = boats[i];
      if (!b.on) continue;
      const a = A[i],
        L = b.L,
        x1 = b.x - a.z * L,
        z1 = b.z - a.w * L,
        w = L * 0.27 + B[i].y,
        i0 = Math.max(0, Math.floor((Math.min(b.x, x1) - w + 24000) / WC)),
        i1 = Math.min(WM - 1, Math.floor((Math.max(b.x, x1) + w + 24000) / WC)),
        j0 = Math.max(0, Math.floor((Math.min(b.z, z1) - w + 24000) / WC)),
        j1 = Math.min(WM - 1, Math.floor((Math.max(b.z, z1) + w + 24000) / WC));
      for (let j = j0; j <= j1; j++)
        for (let c = i0; c <= i1; c++) {
          const mx = (c + 0.5) * WC - 24000 - b.x,
            mz = (j + 0.5) * WC - 24000 - b.z,
            t = Math.max(0, Math.min(L, -(mx * a.z + mz * a.w)));
          if (Math.hypot(mx + a.z * t, mz + a.w * t) > w + 177) continue;
          const k = j * WM + c;
          if (!ids[k * 4]) touched.push(k);
          for (let q = 0; q < 8; q++) {
            const o = (q > 3 ? H : 0) + k * 4 + (q & 3);
            if (!ids[o]) {
              ids[o] = i + 1;
              break;
            }
          }
        }
    }
    map.needsUpdate = true;
    dirty = false;
  }
  return {
    object: o,
    field: F,
    warnings: W.warnings,
    level(x, z) {
      const y = F.level(x, z);
      return y === null || app.ground(x, z) > y + 0.02 ? null : y;
    },
    current(x, z, out = [0, 0]) {
      return F.current(x, z, out);
    },
    id(x, z) {
      return F.name(x, z);
    },
    wake(slot, x, z, heading, speed, size) {
      const b = boats[slot];
      if (!b) return;
      const on = speed > 0.15 && size > 0 && Number.isFinite(x + z + heading + speed + size);
      if (!on) {
        if (b.on) {
          b.on = false;
          dirty = true;
        }
        return;
      }
      const beam = size * (size < 15 ? 0.34 : size < 60 ? 0.24 : 0.16);
      b.on = true;
      b.x = x;
      b.z = z;
      b.L = Math.min(420, size * 1.5 + speed * (7 + size * 0.12));
      dirty = true;
      A[slot].set(x, z, Math.sin(heading), Math.cos(heading));
      B[slot].set(Math.min(1, speed / (1.2 + size * 0.035)), size, beam, b.L);
    },
    pending: () => shore.queue,
    update() {
      shore.update(app.camera);
      if (dirty) sortWakes();
    },
  };
}
