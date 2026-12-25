// Test wall of the uber shader: lab.html?module=/src/materials/facades-lab.js
//   (default) one panel per material id with its number and name     &ids=40,47   only these     &cols=8
//   &mode=seeds&ids=47   the same material on 12 buildings (seeds and wall colours)
//   &labels=0   walls only, for flicker tests
//   &mode=depth&ids=40,43&noground=1   the same wall at 30 m .. 4 km side by side, to judge how a pattern dissolves (use --cam "0,0,0,0,0,50")
// In the page:  await (await import('/src/materials/facades-lab.js')).averages(__app)   compares the mean colour of every material
// between close and far views (same view rays, different pixel size) and returns those that drift.
import * as THREE from 'three';
import { M, MAT_NAMES } from '../../core/matids.js';
import { MeshBuilder } from '../../core/meshbuilder.js';
import { toGeometry } from './city.js';

// id: [bay, floor height, wall colour]
const FAC = {
  40: [3, 3.2, 0xf4f1ea],
  41: [3.2, 2.9, 0xf2e4d0],
  42: [3.4, 3.6, 0xe3e8ec],
  43: [3, 3.9, 0xb5d8f2],
  44: [3, 3.9, 0xc9e4f4],
  45: [3, 3.9, 0xa9d3e8],
  46: [3.6, 3.9, 0x7fb2e0],
  47: [3.6, 3, 0xf4f1ea],
  48: [4, 3.1, 0xe3e8ec],
  49: [4.6, 2.9, 0xede7db],
  50: [4.5, 3.8, 0xede7db],
  51: [3.2, 3.4, 0xc7cdd0],
  52: [3.2, 3, 0xd3ae82],
  53: [2.8, 4, 0xe9d9c3],
  54: [3.4, 3, 0xdce6e2],
  55: [4.5, 4.2, 0xd8e2ea],
  56: [3, 3.4, 0xd3d8d8],
  57: [6, 5, 0xe3e8ec],
  58: [4.5, 3.6, 0xf4f1ea],
  59: [3.6, 3.2, 0xebc49a],
  60: [3.6, 3.2, 0x9cc7ea],
  61: [6, 2.6, 0xc8705a],
  62: [5.2, 3.2, 0xdde2e5],
  63: [3, 3.1, 0xd9d7d0],
  64: [2.8, 3, 0xf2e4d0],
  65: [4, 3.6, 0xd98b66],
  66: [3.4, 3.8, 0xe9d9c3],
  67: [4.2, 4.2, 0xc8705a],
};
const SURF = {
  0: 0xf4f1ea,
  1: 0xcbd3da,
  2: 0xf4f1ea,
  3: 0xc8705a,
  4: 0xd8e2ea,
  5: 0xb98a5e,
  6: 0xa9c4d8,
  7: 0xdde2e5,
  8: 0xd9d2c4,
  9: 0x5f6f88,
  10: 0x8c5f4e,
  11: 0xc3ccd2,
  12: 0x6e8a78,
  13: 0xb5d8f2,
  14: 0x8f97a3,
  15: 0xd9d7d0,
  16: 0xa6d27c,
  17: 0xb99c78,
  18: 0x4faaec,
  19: 0xffd9a0,
  20: 0xffffff,
  21: 0xf06aa0,
  22: 0xffffff,
  23: 0x6fb45c,
  24: 0xb0714f,
  25: 0x3a5f96,
  26: 0xe3e8ec,
  27: 0xe5522f,
  28: 0xc3c4bf,
  29: 0xc4c2bb,
  30: 0xead9b4,
  31: 0xd98b66,
  32: 0xffffff,
  33: 0xb5d8f2,
  34: 0xc6cac8,
  35: 0x003c78,
};
const FLOOR = new Set([14, 15, 16, 17, 18, 29, 30, 31]),
  ROOF = new Set([9, 10, 11, 12, 25, 33]),
  VARI = [
    0xf4f1ea, 0xe9d9c3, 0xcfdce8, 0xd98b66, 0xf2e4d0, 0xdce6e2, 0xe3e8ec, 0xebc49a, 0xf6f3ee, 0xb9c9d6, 0xe2a77a,
    0xede7db,
  ];
export const IDS = [...Object.keys(SURF), ...Object.keys(FAC)].map(Number);

/** One panel of w x h metres, facing +z, lower left corner at the origin. */
function panel(mb, id, w, h, seed, hex) {
  mb.setSeed(seed);
  if (FAC[id]) {
    const [bay, fl, c] = FAC[id];
    mb.facade(0, 0, w, 0, 0, h, id, bay, fl, hex ?? c);
    return;
  }
  mb.use(hex ?? SURF[id], id, id === 19 ? 120 : 0);
  if (id === M.SIGN) {
    for (let j = 0; j < 4; j++) mb.sign('h', seed + j, w / 2, h * (0.14 + 0.24 * j), 0.05, w * 0.9);
    return;
  }
  const a = FLOOR.has(id) ? 0.96 : ROOF.has(id) ? 0.6 : 0,
    uv =
      id === M.SCREEN || id === M.ROADSIGN
        ? [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ]
        : [
            [0, 0],
            [w, 0],
            [w, h],
            [0, h],
          ];
  const y = h * Math.cos(a),
    z = -h * Math.sin(a),
    q = [
      [0, 0, 0],
      [w, 0, 0],
      [w, y, z],
      [0, y, z],
    ];
  if (id === 26 || id === 27) {
    mb.use(0xe5a070, 0).quad([0, 0, -4], [w, 0, -4], [w, h, -4], [0, h, -4]);
    mb.use(SURF[id], id);
  }
  mb.quad(...q, uv);
}
function label(text, w) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#26324e';
  x.fillRect(0, 0, 512, 64);
  x.fillStyle = '#fff';
  x.font = '700 42px sans-serif';
  x.textBaseline = 'middle';
  x.fillText(text, 14, 34);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { t: { value: t } },
    vertexShader: 'out vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader:
      'precision highp float; uniform sampler2D t; in vec2 u; layout(location=0) out vec4 c; layout(location=1) out vec4 n; void main(){ c=vec4(texture(t,u).rgb,1.); n=vec4(.5,.5,1.,.5); }',
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, w / 8), m);
}
export function lab(app) {
  const P = app.params,
    ids = P.get('ids')?.split(',').map(Number) || IDS,
    mode = P.get('mode') || 'wall',
    labels = P.get('labels') !== '0',
    info = [];
  const add = (f, x, y, z) => {
    const mb = new MeshBuilder(256);
    f(mb);
    const o = new THREE.Mesh(toGeometry(mb.finish()), app.materials.city);
    o.position.set(x, y, z);
    o.layers.enable(1);
    app.scene.add(o);
    return o;
  };
  if (mode === 'depth') {
    // every wall fills the same angle, centred on the eye height 0
    const D = [30, 100, 250, 500, 1000, 2000, 4000],
      n = ids.length;
    ids.forEach((id, k) =>
      D.forEach((d, i) => {
        const w = d * 0.13,
          h = d * Math.min(0.17, 0.84 / n);
        add((mb) => panel(mb, id, w, h * 0.94, 5 + k), (i - 3.5) * d * 0.15, (n / 2 - k - 1) * h, -d);
      }),
    );
    return {
      center: [0, 0, 0],
      radius: 12,
      info: ['distance ' + D.join(', ') + ' m, best with &noground=1 and --cam "0,0,0,0,0,50"'],
    };
  }
  const list =
    mode === 'seeds'
      ? ids.flatMap((id) =>
          VARI.map((hex, i) => ({
            id,
            seed: 11 + i * 19,
            hex:
              FAC[id] && id > 42 && id < 47 ? [0xb5d8f2, 0x9cc7ea, 0xc9e4f4, 0xa9d3e8, 0x7fb2e0, 0xd8e2ea][i % 6] : hex,
          })),
        )
      : ids.map((id) => ({ id, seed: 7 + id * 3 }));
  const cols = +(P.get('cols') || (mode === 'seeds' ? 6 : 10)),
    w = 13,
    h = 11,
    gx = 2,
    gy = 2.6,
    rows = Math.ceil(list.length / cols);
  list.forEach((q, i) => {
    const x = (i % cols) * (w + gx),
      y = (rows - 1 - Math.floor(i / cols)) * (h + gy) + 1.6;
    add(
      (mb) => {
        panel(mb, q.id, w, h, q.seed, q.hex);
        if (labels) mb.use(0xb9c2cc).box(-0.4, -0.3, -0.6, w + 0.4, -0.02, 0.4);
      },
      x,
      y,
      0,
    );
    if (!labels) return;
    const l = label(`${q.id} ${MAT_NAMES[q.id]}${mode === 'seeds' ? ' s' + q.seed : ''}`, 9);
    l.position.set(x + 4.4, y - 0.95, 0.5);
    app.scene.add(l);
  });
  add((mb) => mb.use(0xdfe6ec).box(-3, 0, -9.5, cols * (w + gx) + 1, rows * (h + gy) + 2, -9), 0, 0, 0);
  return {
    center: [(cols * (w + gx)) / 2 - 1, (rows * (h + gy)) / 2 + 1, 0],
    radius: Math.max((cols * (w + gx)) / 2, rows * (h + gy) * 0.8),
    info,
  };
}
/** Mean linear colour of every material at several pixel sizes, seen along the same direction. tol in linear units, hex = other wall colour. */
export function averages(
  app,
  {
    ids = IDS.filter((i) => ![20, 22, 32, 35].includes(i)),
    px = [0.03, 0.1, 0.3, 1, 2, 4],
    seeds = 6,
    tol = 0.02,
    dir = [0.42, 0.36, 1],
    hex: wall,
  } = {},
) {
  const G = app.G,
    pipe = app.pipe,
    sc = new THREE.Scene(),
    cam = new THREE.PerspectiveCamera(20, pipe.w / pipe.h, 1, 20000),
    keep = [pipe.shadows, G.uHazeDist.value, app.pipe.outline];
  pipe.shadows = false;
  G.uHazeDist.value = 1e9;
  const S = 60,
    dist = 1500,
    d = new THREE.Vector3(...dir).normalize(),
    out = [];
  cam.position.copy(d).multiplyScalar(dist);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();
  const buf = new Uint16Array(pipe.w * pipe.h * 4),
    hf = THREE.DataUtils.fromHalfFloat;
  for (const id of ids) {
    const res = px.map(() => [0, 0, 0]);
    for (let s = 0; s < seeds; s++) {
      const mb = new MeshBuilder(64);
      mb.translate(-S / 2, -S / 2, 0);
      mb.setSeed(3 + s * 37);
      const hex = wall ?? FAC[id]?.[2] ?? SURF[id];
      if (FAC[id]) mb.facade(0, 0, S, 0, 0, S, id, FAC[id][0], FAC[id][1], hex);
      else {
        mb.use(hex, id);
        mb.quad([0, 0, 0], [S, 0, 0], [S, S, 0], [0, S, 0]);
      }
      const o = new THREE.Mesh(toGeometry(mb.finish()), app.materials.city);
      if (FLOOR.has(id)) {
        o.rotation.x = -0.9;
      }
      sc.add(o);
      px.forEach((p, k) => {
        cam.fov = (Math.atan((p * pipe.h) / 2 / dist) * 360) / Math.PI;
        cam.updateProjectionMatrix();
        pipe.render(sc, cam);
        const n = Math.max(3, Math.min(pipe.h - 2, Math.floor((S * 0.62) / p))),
          x0 = (pipe.w - n) >> 1,
          y0 = (pipe.h - n) >> 1;
        app.renderer.readRenderTargetPixels(pipe.rt, x0, y0, n, n, buf);
        const a = [0, 0, 0];
        for (let i = 0; i < n * n; i++) for (let c = 0; c < 3; c++) a[c] += hf(buf[i * 4 + c]);
        for (let c = 0; c < 3; c++) res[k][c] += a[c] / (n * n) / seeds;
      });
      sc.remove(o);
      o.geometry.dispose();
    }
    const ref = res[1],
      dv = res.map((r) => Math.max(...r.map((v, c) => Math.abs(v - ref[c]))));
    out.push({
      id,
      name: MAT_NAMES[id],
      drift: dv.map((v) => +v.toFixed(3)),
      near: ref.map((v) => +v.toFixed(3)),
      far: res[px.length - 1].map((v) => +v.toFixed(3)),
      ok: Math.max(...dv.slice(2)) <= tol,
    });
  }
  [pipe.shadows, G.uHazeDist.value, pipe.outline] = keep;
  return out;
}
