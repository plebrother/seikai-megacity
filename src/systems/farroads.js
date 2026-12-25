// Expressways, ramps and big bridges outside the streamed tiles, from majors.json. An edge is hidden exactly while the tile that
// owns it (the one with its middle, same rule as the baker) is shown, so near and far version never overlap.
// Everything is one primitive, a bar between two cross sections: decks, piers, arch ribs, truss chords, pylons. Bars thinner than a
// pixel are widened to one pixel and take on the colour of the ground in proportion, so distant lines neither break up nor shimmer.
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { UNIFORMS, FUNCS } from '../materials/common.glsl.js';
import { ROADS as R, tileOf } from '../../core/constants.js';
import { hashN, hash01 } from '../../core/rng.js';
import { lefts, len3 } from '../../core/ribbon.js';

const CHUNK = 6000,
  STEEL = [0x8fb8dc, 0xa9c4d8, 0xe9eef1, 0xc8705a, 0x9dbfa2, 0x7fa3c8, 0xd98b66],
  CONC = 0xcbd3da,
  PIER = 0xc2cbd4,
  PYLON = 0xe9eef0; // STEEL as in structures-bridge.js
const SIDE = { DECK: 1, GROUND: 2, PART: 0 }; // aT.z: deck with a roadway on top, same on the ground, plain part

// ------------------------------------------------------------------------------------------------ data
class Bars {
  constructor() {
    this.c = new Map();
  }
  /** Bar from a to b. na, nb: vectors (x, z) to the left at the ends (mitred; for upright bars any side), hw / hh: half width and height, road: half width of the roadway. */
  add(tile, kind, a, b, na, nb, hw, hh, road, hex) {
    const cx = Math.floor((a[0] + 24000) / CHUNK),
      cz = Math.floor((a[2] + 24000) / CHUNK),
      k = cx + ',' + cz;
    let c = this.c.get(k);
    if (!c)
      this.c.set(k, (c = { x: cx * CHUNK - 24000, z: cz * CHUNK - 24000, main: [], piers: [], box: new THREE.Box3() }));
    (kind === 'pier' ? c.piers : c.main).push([
      a[0] - c.x,
      a[1],
      a[2] - c.z,
      b[0] - c.x,
      b[1],
      b[2] - c.z,
      na[0],
      na[1],
      nb[0],
      nb[1],
      hw,
      hh,
      road,
      hex,
      tile[0],
      tile[1],
      SIDE[kind] ?? SIDE.PART,
    ]);
    for (const p of [a, b]) c.box.expandByPoint(new THREE.Vector3(p[0] - c.x, p[1], p[2] - c.z));
  }
}
const num = (v) => (Number.isFinite(v) ? v : 0),
  unit = (a, b) => {
    const x = b[0] - a[0],
      z = b[2] - a[2],
      l = Math.hypot(x, z) || 1;
    return [x / l, z / l];
  };
/** Left normals at joints of exactly two edges, as the baker computes ja / jb. */
function joints(list) {
  const at = new Map(),
    key = (p) => `${Math.round(p[0] * 10)},${Math.round(p[1] * 2)},${Math.round(p[2] * 10)}`;
  for (const e of list) {
    const p = e.p,
      n = p.length;
    for (const [end, a, b] of [
      [0, p[0], p[1]],
      [1, p[n - 1], p[n - 2]],
    ]) {
      const k = key(a),
        o = at.get(k);
      if (o) o.push({ e, end, u: unit(a, b) });
      else at.set(k, [{ e, end, u: unit(a, b) }]);
    }
  }
  for (const m of at.values()) {
    if (m.length !== 2) continue;
    for (const [s, o] of [
      [m[0], m[1]],
      [m[1], m[0]],
    ]) {
      const f = s.end ? -1 : 1,
        dx = (s.u[0] - o.u[0]) * f,
        dz = (s.u[1] - o.u[1]) * f,
        l = Math.hypot(dx, dz);
      if (l > 0.2) s.e[s.end ? 'jb' : 'ja'] = [dz / l, -dx / l];
    }
  }
}
/** Bridges in a row share one colour: edge -> smallest id of the row (rule of structures-bridge.js). */
function rows(list) {
  const at = new Map(),
    key = (p) => `${Math.round(p[0] * 10)},${Math.round(p[1] * 2)},${Math.round(p[2] * 10)}`,
    up = new Map(),
    top = (e) => {
      while (up.get(e) !== e) e = up.get(e);
      return e;
    };
  for (const e of list) {
    if (e.st === 'B') up.set(e, e);
    for (const p of [e.p[0], e.p[e.p.length - 1]]) {
      const k = key(p),
        o = at.get(k);
      if (o) o.push(e);
      else at.set(k, [e]);
    }
  }
  for (const m of at.values()) {
    if (m.length !== 2 || m[0].st !== 'B' || m[1].st !== 'B') continue;
    const a = top(m[0]),
      b = top(m[1]);
    if (a !== b) {
      if (a.id < b.id) up.set(b, a);
      else up.set(a, b);
    }
  }
  return { get: (e) => (up.has(e) ? top(e).id : e.id) };
}
function collect(majors, ground) {
  const B = new Bars(),
    list = (Array.isArray(majors) ? majors : majors?.edges || [])
      .filter(
        (e) =>
          e &&
          e.st !== 'T' &&
          Array.isArray(e.p) &&
          e.p.length > 1 &&
          e.p.every((q) => Array.isArray(q) && Number.isFinite(q[0] + q[1] + q[2])),
      )
      .map((e) => ({ ...e }));
  joints(list);
  const row = rows(list);
  for (const e of list) {
    const p = e.p,
      L = len3(p);
    if (L < 1) continue;
    const m = p.length === 2 ? [(p[0][0] + p[1][0]) / 2, 0, (p[0][2] + p[1][2]) / 2] : p[p.length >> 1],
      tile = [tileOf(m[0]), tileOf(m[2])],
      N = lefts(p, e.ja, e.jb),
      up = e.st === 'V' || e.st === 'B',
      fast = e.cls <= R.RAMP;
    const road = (num(e.w) || 9.5) / 2,
      l = road + num(e.swL) + 0.34,
      r = road + num(e.swR) + 0.34,
      hw = (l + r) / 2,
      sh = (l - r) / 2,
      br = up && e.st === 'B' ? e.br || '' : '',
      D = br === 'suspension' ? 0.4 : !up ? 0.7 : e.cls === R.RAMP ? 1.45 : fast ? 2.2 : 1.7,
      hang = br !== 'suspension';
    // deck: top 0.45 above the road, between its surface and the top of the parapets
    const q = p.map((v, i) => [v[0] + N[i][0] * N[i][2] * sh, v[1] + 0.45, v[2] + N[i][1] * N[i][2] * sh]),
      hh = (D + 0.45) / 2,
      acc = [0],
      at = (s) => {
        let i = 1;
        while (i < p.length - 1 && acc[i] < s) i++;
        const k = Math.min(1, Math.max(0, (s - acc[i - 1]) / (acc[i] - acc[i - 1] || 1))),
          a = q[i - 1],
          b = q[i],
          u = unit(a, b);
        return {
          x: a[0] + (b[0] - a[0]) * k,
          y: a[1] - 0.45 + (b[1] - a[1]) * k,
          z: a[2] + (b[2] - a[2]) * k,
          u,
          n: [u[1], -u[0]],
        };
      };
    for (let i = 1; i < q.length; i++) {
      acc.push(acc[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]));
      const a = q[i - 1],
        b = q[i],
        s = (v) => [v[0] * v[2], v[1] * v[2]];
      if (acc[i] - acc[i - 1] < 0.05) continue;
      B.add(
        tile,
        up ? 'DECK' : 'GROUND',
        [a[0], a[1] - hh, a[2]],
        [b[0], b[1] - hh, b[2]],
        s(N[i - 1]),
        s(N[i]),
        hw,
        hh,
        road,
        CONC,
      );
    }
    if (!up) continue;
    const o = (g, d) => [g.x + g.n[0] * d, g.z + g.n[1] * d],
      stand = (g, d, w, th, y1, hex) => {
        const [x, z] = o(g, d),
          y0 = Math.min(ground(x, z), y1 - 1) - 4;
        B.add(tile, 'pier', [x, y0, z], [x, y1, z], g.n, g.n, w, th, 0, hex);
      };
    if (hang) {
      // piers with a crosshead, portal frames under the upper level
      const n =
        br === 'cable'
          ? 0
          : br === 'arch'
            ? Math.max(1, Math.round(L / 92))
            : br === 'truss'
              ? Math.max(1, Math.round(L / 75))
              : e.st === 'B'
                ? Math.max(1, Math.round(L / 42))
                : L > 14
                  ? Math.max(1, Math.round(L / 34))
                  : 0;
      for (let k = e.st === 'B' ? 1 : 0; k < n; k++) {
        const g = at(((k + (e.st === 'B' ? 0 : 0.5)) * L) / n),
          y1 = g.y - D,
          gy = ground(g.x, g.z),
          two = num(e.lvl) > 1 || hw > 10.5;
        if (y1 - gy < 2) continue;
        for (const d of two ? [-(hw + (num(e.lvl) > 1 ? 1 : -hw * 0.42)), hw + (num(e.lvl) > 1 ? 1 : -hw * 0.42)] : [0])
          stand(g, d, e.st === 'B' ? hw * 0.8 : two ? 0.95 : 1.25, 1, y1 - 1, PIER);
        const w = num(e.lvl) > 1 ? hw + 1.9 : hw * 0.86,
          a = o(g, w),
          b = o(g, -w);
        if (e.st !== 'B')
          B.add(tile, 'pier', [a[0], y1 - 0.75, a[1]], [b[0], y1 - 0.75, b[1]], g.u, g.u, 1.1, 0.75, 0, PIER);
      }
    }
    const paint = STEEL[hashN(row.get(e), 9) % STEEL.length],
      line = (path, d, w, h) => {
        for (let i = 1; i < path.length; i++) {
          const [a, b] = [path[i - 1], path[i]].map(([s, y]) => {
            const g = at(s),
              [x, z] = o(g, d);
            return { P: [x, g.y + y, z], n: g.n };
          });
          B.add(tile, 'part', a.P, b.P, a.n, b.n, w, h, 0, paint);
        }
      };
    if (br === 'arch') {
      const n = Math.max(1, Math.round(L / 92));
      for (let k = 0; k < n; k++) {
        const a = (k * L) / n + 0.5,
          S = L / n - 1,
          rise = Math.min(26, Math.max(4, S * 0.19)),
          path = Array.from({ length: 9 }, (_, i) => [a + (S * i) / 8, 0.75 + rise * (1 - (i / 4 - 1) ** 2)]);
        for (const d of [-hw - 0.7, hw + 0.7]) line(path, d, 0.42, Math.max(0.5, S * 0.0085));
      }
    }
    if (br === 'truss') {
      const n = Math.max(1, Math.round(L / 75));
      for (let k = 0; k < n; k++) {
        const a = (k * L) / n + 0.5,
          S = L / n - 1,
          H = Math.min(8.5, Math.max(6.6, S * 0.1)) + 0.35;
        for (const d of [-hw - 0.6, hw + 0.6])
          line(
            [
              [a, 0.5],
              [a + S * 0.14, H],
              [a + S * 0.5, H + (S > 60 ? S * 0.04 : 0)],
              [a + S * 0.86, H],
              [a + S, 0.5],
            ],
            d,
            0.26,
            0.42,
          );
      }
    }
    if (br === 'cable') {
      const two = L > 230,
        main = two ? L * 0.54 : L * 0.5,
        H = Math.min(95, Math.max(16, main * (two ? 0.27 : 0.4))),
        t = Math.min(1.9, Math.max(0.9, H * 0.03));
      for (const f of two ? [0.23, 0.77] : [hash01(e.id, 5, 3) < 0.5 ? 0.5 : 0.4]) {
        const g = at(L * f),
          d = hw + 1.8 + t;
        for (const s of [-1, 1]) {
          const a = o(g, s * d),
            b = o(g, s * d * 0.35),
            y0 = Math.min(ground(...a), g.y - 3) - 4;
          B.add(tile, 'part', [a[0], y0, a[1]], [a[0], g.y, a[1]], g.n, g.n, t * 0.62, t, 0, PYLON);
          B.add(tile, 'part', [a[0], g.y, a[1]], [b[0], g.y + H, b[1]], g.n, g.n, t * 0.55, t, 0, PYLON);
        }
        const a = o(g, d * 0.6),
          b = o(g, -d * 0.6);
        B.add(
          tile,
          'part',
          [a[0], g.y + H * 0.62, a[1]],
          [b[0], g.y + H * 0.62, b[1]],
          g.u,
          g.u,
          t * 0.7,
          0.8,
          0,
          PYLON,
        );
      }
    }
  }
  return B.c;
}

// ------------------------------------------------------------------------------------------------ drawing
const VERT = /* glsl */ `
in vec3 aA,aB; in vec4 aN; in vec3 aS; in vec4 aC,aT; uniform sampler2D uTileMask; uniform vec3 uCamPos; uniform float uPix;
out vec3 vVP,vWP,vN; out vec2 vU; flat out vec4 vC; flat out vec3 vS; out float vCov;
void main(){
  if(texelFetch(uTileMask,ivec2(aT.xy+.5),0).r>.5){ gl_Position=vec4(2.,2.,2.,1.); return; } // streamed: the structures layer draws it
  float e=position.z; vec2 n2=mix(aN.xy,aN.zw,e)*4.; vec3 org=vec3(modelMatrix[3].x,0.,modelMatrix[3].z),c=org+mix(aA,aB,e),d=c-uCamPos,A=vec3(n2.x,0.,n2.y),T=normalize(aB-aA),Bv=abs(T.y)>.75?normalize(vec3(n2.y,0.,-n2.x)):vec3(0.,1.,0.); float L=length(d),px=L*uPix;
  vec3 s=cross(d/L,T); s/=max(length(s),.05); float w=2.*(aS.x*abs(dot(A,s))+aS.y*abs(dot(Bv,s))),k=max(1.,1.15*px/max(w,1e-3)); // width on the screen in metres, widened to 1.15 pixels
  vCov=1./k; k*=smoothstep(.1,.16,vCov); // below a tenth of a pixel the section shrinks to nothing, each end for itself
  vec3 q=c+(A*aS.x*position.x+Bv*aS.y*position.y)*k;
  vN=normal.x!=0.?normalize(A)*normal.x:Bv*normal.y; vWP=q; vU=vec2(position.x*aS.x,position.y); vC=vec4(toL(aC.rgb),aT.z); vS=vec3(aS.xz,normal.y);
  vec4 v=vec4(mat3(viewMatrix)*(q-uCamPos),1.); vVP=v.xyz; if(aT.z>1.5) v.xyz*=1.-min(.5,(2.+1.5*px)/L); // roads on the ground win against the coarse far terrain
  gl_Position=projectionMatrix*v;
}`.replace('void main', 'vec3 toL(vec3 c){ return c*(c*(c*0.305306011+0.682171111)+0.012522878); }\nvoid main');
const FRAG = /* glsl */ `precision highp float; layout(location=0) out vec4 oC; layout(location=1) out vec4 oN; ${UNIFORMS}${FUNCS}
uniform sampler2D uGround; in vec3 vVP,vWP,vN; in vec2 vU; flat in vec4 vC; flat in vec3 vS; in float vCov;
void main(){
  vec3 n=normalize(vN),V=normalize(vWP-uCamPos),a=vC.rgb; float road=0.;
  if(vC.a>.5){ if(vS.z>.5){ float f=max(fwidth(vU.x),1e-3); road=clamp((vS.y-abs(vU.x))/f+.5,0.,1.); road=mix(road,vS.y/vS.x,smoothstep(vS.x*.35,vS.x,f)); a=mix(vec3(.723,.761,.787),vec3(.305,.342,.394),road*.96); } // asphalt with a little paint between the parapets
    else if(vS.z>-.5){ float f=fwidth(vU.y),t=mix(clamp((vU.y+.05)/max(f,1e-3)+.5,0.,1.),.5,smoothstep(.6,1.6,f)); a*=mix(.86,1.12,t); } }                            // girders darker than the parapet
  vec3 g=toLin(texture(uGround,(vWP.xz+24000.)/48000.).rgb); if(g.r+g.g+g.b>.01) a=mix(g,a,clamp(vCov*1.05,0.,1.));
  vec3 c=toonLight(a,n,mat3(viewMatrix)*n,vVP); c+=vec3(1.,.66,.32)*uLamp*.26*road*vCov; oC=vec4(aerial(c,vVP,V),1.); oN=vec4((mat3(viewMatrix)*n)*.5+.5,.6);
}`;
/** Open box from z = 0 to 1 with x, y in -1..1; the normal says which half axis a face looks along. */
function bar() {
  const P = [],
    N = [],
    I = [];
  for (const [nx, ny] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    const o = P.length / 3,
      c = nx
        ? [
            [nx, -nx],
            [nx, nx],
          ]
        : [
            [ny, ny],
            [-ny, ny],
          ];
    for (const z of [0, 1])
      for (const [x, y] of c) {
        P.push(x, y, z);
        N.push(nx, ny, 0);
      }
    I.push(o, o + 3, o + 2, o, o + 1, o + 3);
  }
  return { position: new THREE.Float32BufferAttribute(P, 3), normal: new THREE.Float32BufferAttribute(N, 3), index: I };
}
export async function create(app) {
  const majors = await app.json('majors.json').catch(() => []),
    ground = (x, z) => app.coarse?.at(x, z) ?? 0,
    group = new THREE.Group(),
    base = bar(),
    items = [];
  group.name = 'farroads';
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { ...G },
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.FrontSide,
  });
  for (const c of collect(majors, ground).values()) {
    const L = [...c.main, ...c.piers],
      n = L.length,
      A = new Float32Array(n * 3),
      B = new Float32Array(n * 3),
      N = new Int16Array(n * 4),
      S = new Float32Array(n * 3),
      C = new Uint8Array(n * 4),
      T = new Uint8Array(n * 4);
    L.forEach((q, i) => {
      A.set(q.slice(0, 3), i * 3);
      B.set(q.slice(3, 6), i * 3);
      for (let k = 0; k < 4; k++) N[i * 4 + k] = Math.max(-32767, Math.min(32767, Math.round((q[6 + k] / 4) * 32767)));
      S.set(q.slice(10, 13), i * 3);
      C.set([q[13] >> 16, (q[13] >> 8) & 255, q[13] & 255, 255], i * 4);
      T.set([q[14], q[15], q[16], 0], i * 4);
    });
    const g = new THREE.InstancedBufferGeometry(),
      at = (a, k, norm) => new THREE.InstancedBufferAttribute(a, k, norm);
    g.setAttribute('position', base.position);
    g.setAttribute('normal', base.normal);
    g.setIndex(base.index);
    g.setAttribute('aA', at(A, 3));
    g.setAttribute('aB', at(B, 3));
    g.setAttribute('aN', at(N, 4, true));
    g.setAttribute('aS', at(S, 3));
    g.setAttribute('aC', at(C, 4, true));
    g.setAttribute('aT', at(T, 4, false));
    c.box.expandByVector(new THREE.Vector3(40, 30, 40));
    g.boundingBox = c.box;
    g.boundingSphere = c.box.getBoundingSphere(new THREE.Sphere());
    g.instanceCount = n;
    const o = new THREE.Mesh(g, mat);
    o.position.set(c.x, 0, c.z);
    o.name = 'farroads';
    o.matrixAutoUpdate = false;
    o.updateMatrix();
    group.add(o);
    items.push({ o, box: c.box, x: c.x, z: c.z, all: n, main: c.main.length });
  }
  app.scene.add(group);
  return {
    group,
    update() {
      // piers are thinner than a tenth of a pixel beyond a certain distance: do not even send them
      const p = app.camera.position,
        far = 22 / Math.max(1e-5, G.uPix.value);
      for (const q of items) {
        const b = q.box,
          d = Math.hypot(
            Math.max(b.min.x + q.x - p.x, 0, p.x - b.max.x - q.x),
            Math.max(0, p.y - b.max.y),
            Math.max(b.min.z + q.z - p.z, 0, p.z - b.max.z - q.z),
          ),
          n = d < far ? q.all : q.main;
        q.o.geometry.instanceCount = n;
        q.o.visible = n > 0;
      }
    },
  };
}
