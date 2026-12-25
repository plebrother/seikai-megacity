// Airliners more than some kilometres away: 60 triangles in light colours instead of the model, whose shaded facets are thinner than a pixel up there and come out as
// dark specks. Drawn without depth and without an outline id, so the ink pass leaves them alone. One draw call.
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { UNIFORMS, FUNCS } from '../materials/common.glsl.js';
export const FAR_FROM = 6000;
/** Aircraft of length 1, nose at +z, origin near the ground like the models. */
function shape() {
  const P = [],
    N = [],
    C = [],
    tri = (a, b, c, col) => {
      const u = [0, 1, 2].map((i) => b[i] - a[i]),
        v = [0, 1, 2].map((i) => c[i] - a[i]),
        n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
        l = Math.hypot(...n) || 1;
      for (const p of [a, b, c]) {
        P.push(...p);
        N.push(n[0] / l, n[1] / l, n[2] / l);
        C.push(...col);
      }
    },
    quad = (a, b, c, d, col) => {
      tri(a, b, c, col);
      tri(a, c, d, col);
    };
  const body = [0.97, 0.96, 0.94],
    wing = [0.86, 0.9, 0.94],
    fin = [0.5, 0.7, 0.9],
    y = 0.1,
    R = [
      [0.5, 0.004],
      [0.44, 0.04],
      [0.34, 0.05],
      [-0.22, 0.05],
      [-0.5, 0.008],
    ],
    k = 6;
  for (let i = 0; i + 1 < R.length; i++)
    for (let s = 0; s < k; s++) {
      const p = ([z, r], q) => {
        const a = (q / k) * Math.PI * 2;
        return [Math.cos(a) * r, y + Math.sin(a) * r + (z < -0.3 ? 0.03 : 0), z];
      };
      quad(p(R[i], s), p(R[i], s + 1), p(R[i + 1], s + 1), p(R[i + 1], s), body);
    }
  for (const s of [1, -1]) {
    for (const f of [1, -1]) {
      const e = 0.004 * f,
        w = (x, h, z) => [x * s, h + e, z];
      const q = [w(0.04, y - 0.02, 0.13), w(0.46, y + 0.02, -0.1), w(0.46, y + 0.02, -0.14), w(0.04, y - 0.02, -0.07)],
        t = [w(0.02, y + 0.04, -0.36), w(0.17, y + 0.05, -0.45), w(0.17, y + 0.05, -0.48), w(0.02, y + 0.04, -0.46)];
      for (const o of [q, t]) {
        if (s * f > 0) o.reverse();
        quad(...o, wing);
      }
    }
  }
  for (const s of [1, -1]) {
    const o = [
      [0.004 * s, y + 0.04, -0.33],
      [0.004 * s, y + 0.21, -0.46],
      [0.004 * s, y + 0.21, -0.52],
      [0.004 * s, y + 0.04, -0.47],
    ];
    if (s < 0) o.reverse();
    quad(...o, fin);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('aC', new THREE.Float32BufferAttribute(C, 3));
  return g;
}
export class FarPlanes {
  constructor(group) {
    this.n = 0;
    this.cap = 64;
    const m = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { ...G },
      vertexShader:
        'in vec3 aC; out vec3 vN,vC,vP; void main(){ vC=aC; vN=mat3(instanceMatrix)*normal; vec4 v=modelViewMatrix*instanceMatrix*vec4(position,1.); vP=v.xyz; gl_Position=projectionMatrix*v; }',
      fragmentShader: /* glsl */ `precision highp float; layout(location=0) out vec4 oC; layout(location=1) out vec4 oN; ${UNIFORMS}${FUNCS} in vec3 vN,vC,vP; void main(){ vec3 n=normalize(vN+vec3(0.,1e-5,0.)),V=normalize(vP*mat3(viewMatrix)); float l=smoothstep(-.15,.35,dot(n,uSunDir)); vec3 c=toLin(vC)*mix(uShadeCol*1.45,uSunCol,.25+.75*l); oC=vec4(aerial(c,vP,V),1.); oN=vec4(.5,.5,1.,0.); }`,
    });
    const o = (this.mesh = new THREE.InstancedMesh(shape(), m, this.cap));
    o.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    o.frustumCulled = false;
    o.visible = false;
    o.renderOrder = 4;
    o.name = 'aircraft:far';
    this.X = o.instanceMatrix.array;
    group.add(o);
  }
  /** m: matrix of the model, len: length in metres */
  put(m, len) {
    if (this.n >= this.cap) return;
    const o = this.n++ * 16,
      X = this.X;
    for (let i = 0; i < 12; i++) X[o + i] = m[i] * len;
    X[o + 3] = X[o + 7] = X[o + 11] = 0;
    for (let i = 12; i < 16; i++) X[o + i] = m[i];
  }
  flush() {
    const o = this.mesh;
    o.visible = this.n > 0;
    o.count = this.n;
    if (this.n) {
      o.instanceMatrix.clearUpdateRanges();
      o.instanceMatrix.addUpdateRange(0, this.n * 16);
      o.instanceMatrix.needsUpdate = true;
    }
    this.n = 0;
  }
}
