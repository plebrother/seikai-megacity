// Viewer of the sign atlas: lab.html?module=/src/materials/signs-lab.js&view=h0|h1|h2|h3|v0|v1|v2|v3|s|mip|screens|wall
//   h0..s    slots at 1:1 with their numbers      mip   every slot at 1/2 .. 1/16, as a distant street shows them
//   screens  the pictures for M.SCREEN            wall  signs in the 3D scene through the real city material (default)
import { SIGN_KINDS, SIGN_SIZE, signRect } from '../../core/signatlas.js';
import { MeshBuilder } from '../../core/meshbuilder.js';
import { M } from '../../core/matids.js';
import { SIGN_ROWS } from './signs-names.js';
import * as THREE from 'three';
import { drawAtlas, makeScreenAtlas } from './signs.js';
import { SCREEN_GLSL } from './signs-screens.js';
import { UNIFORMS, FUNCS } from './common.glsl.js';
import { toGeometry } from './city.js';
/** Stand-alone material for the lab, plays the screens without the facade shader. Attribute aSeed 0..255. */
function makeScreenLabMaterial(G) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { ...G, uScreens: { value: makeScreenAtlas() } },
    vertexShader:
      'in float aSeed; out vec2 vUv; out vec3 vWP,vVP,vVN; flat out float vS; void main(){ vUv=uv; vS=aSeed; vec4 w=modelMatrix*vec4(position,1.); vWP=w.xyz; vec4 v=viewMatrix*w; vVP=v.xyz; vVN=normalize(normalMatrix*normal); gl_Position=projectionMatrix*v; }',
    fragmentShader: `precision highp float; precision highp int; layout(location=0) out vec4 oColor; layout(location=1) out vec4 oNormal; ${UNIFORMS}${FUNCS} uniform sampler2D uScreens; in vec2 vUv; in vec3 vWP,vVP,vVN; flat in float vS; ${SCREEN_GLSL}
    void main(){ vec3 c=toLin(screenColor(uScreens,vUv,vVP,vS,uTime)); oColor=vec4(aerial(c*(.95+.5*uLamp),vVP,normalize(vWP-uCamPos)),1.); oNormal=vec4(normalize(vVN)*.5+.5,.3); }`,
  });
}

function page(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.style.cssText = 'position:fixed;left:0;top:0;z-index:5;background:#dfe6ea';
  document.body.append(c);
  return c.getContext('2d');
}
const tag = (x, s, a, b) => {
  x.font = '11px Consolas';
  x.fillStyle = '#123';
  x.textAlign = 'left';
  x.textBaseline = 'alphabetic';
  x.fillText(s, a, b);
};

function flat(view, info) {
  const t0 = performance.now(),
    atlas = drawAtlas('signs'),
    x = page(innerWidth, innerHeight);
  x.drawImage(atlas, 0, 0, 1, 1, 0, 0, 1, 1);
  x.getImageData(0, 0, 1, 1);
  info.push(`atlas ${(performance.now() - t0).toFixed(0)} ms`);
  const kind = view[0],
    k = SIGN_KINDS[kind] || SIGN_KINDS.h,
    put = (kd, i, a, b, w, h) => {
      const q = signRect(kd, i);
      x.drawImage(atlas, q.x, q.y, q.w, q.h, a, b, w, h);
    };
  if (view === 'mip') {
    // box filtered steps like the GPU makes them
    let src = atlas,
      n = SIGN_SIZE,
      y = 4;
    for (let l = 1; l <= 4; l++) {
      n /= 2;
      const c = document.createElement('canvas');
      c.width = c.height = n;
      c.getContext('2d').drawImage(src, 0, 0, n, n);
      src = c;
      if (l === 1) x.drawImage(c, 0, 0, 1590, 380, 4, y, 1590, 380);
      else x.drawImage(c, l === 2 ? 4 : l === 3 ? 1034 : 1034, l === 4 ? y + 520 : y, n, n);
      if (l === 1) y += 390;
    }
    return;
  }
  const per = kind === 'h' ? 32 : kind === 'v' ? 24 : 32,
    first = (+view.slice(1) || 0) * per,
    sc = +(new URLSearchParams(location.search).get('sc') || (kind === 's' ? 0.75 : 0.77)),
    cols = Math.floor(innerWidth / (k.w * sc + 5));
  for (let j = 0; j < per && first + j < k.n; j++) {
    const a = 3 + (j % cols) * (k.w * sc + 5),
      b = 12 + Math.floor(j / cols) * (k.h * sc + 14);
    put(kind, first + j, a, b, k.w * sc, k.h * sc);
    tag(x, `${kind}${first + j} ${SIGN_ROWS[kind][first + j].layout}`, a, b - 2);
  }
}

export async function lab(app) {
  const P = app.params,
    view = P.get('view') || 'wall',
    info = [],
    T = app.THREE;
  if (view === 'screens') {
    const x = page(innerWidth, innerHeight);
    x.drawImage(drawAtlas('screens'), 0, 0, innerWidth, innerWidth / 2);
    return { info };
  }
  if (view !== 'wall') {
    flat(view, info);
    return { info };
  }
  const mb = new MeshBuilder(8192);
  let i = 0; // three street fronts at growing distance plus blades and screens
  for (let s = 0; s < 3; s++) {
    const z = -s * 46,
      w = 74;
    mb.use([0xf4f1ea, 0xe3e8ec, 0xf2e4d0][s], M.PLAIN).box(-w / 2, 0, z - 8, w / 2, 15, z, 'xXYZ');
    for (let f = 0; f < 5; f++)
      for (let c = 0; c < 9; c++, i++)
        mb.sign('h', (i * 1 + s * 6) % 128, -w / 2 + 6 + c * 7.8, 2.4 + f * 2.7, z + 0.08, 6.6);
    for (let c = 0; c < 10; c++) mb.bladeSign('v', (s * 32 + c * 3) % 96, -w / 2 + 2 + c * 7.8, 8, z + 1.3, 1.5);
    for (let c = 0; c < 9; c++) mb.bladeSign('s', s * 9 + c, -w / 2 + 9.6 + c * 7.8, 1.3, z + 0.9, 1.3);
  }
  const m = new T.Mesh(toGeometry(mb.finish()), app.materials.city);
  m.layers.enable(1);
  app.scene.add(m);
  const sm = makeScreenLabMaterial(app.G),
    add = (cx, cy, w, h, seed) => {
      const q = new T.Mesh(new T.PlaneGeometry(w, h), sm);
      q.position.set(cx, cy, 1);
      q.geometry.setAttribute('aSeed', new T.BufferAttribute(new Float32Array(4).fill(seed), 1));
      app.scene.add(q);
    };
  add(-22, 24, 24, 12, 3);
  add(2, 24, 16, 9, 40);
  add(20, 25, 7, 14, 90);
  add(32, 24, 12, 12, 170);
  add(0, 34, 70, 4, 211);
  info.push('signs through M.SIGN, screens through signs-screens.js');
  return { center: [0, 15, 0], radius: 30, info };
}
