// Railways outside the streamed tiles and the moving parts of the near ones.
//   far        viaducts, embankments, bridges, platforms and station roofs from rail.json, one primitive as in farroads.js: a bar between two cross
//              sections. A piece is hidden exactly while the tile that draws it (src/layers/rail.js) is shown, so the two never overlap.
//   crossings  barrier arms and blinking lamps of the streamed level crossings (cell extra 'railx'), driven by the timetable (app.trains.crossing).
//   boards     departures on the platform displays (cell extra 'railboard'), from app.trains.departures.
// API: app.railways.closed(id)       true from the first flash until the arms are up again, id = `${line}:${edge}`; undefined for an unknown crossing
//      app.railways.ringing(x, z, r) distance to the nearest ringing crossing within r metres, Infinity when none
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { UNIFORMS, FUNCS } from '../materials/common.glsl.js';
import { MeshBuilder } from '../../core/meshbuilder.js';
import { toGeometry } from '../materials/city.js';
import { M } from '../../core/matids.js';
import { tileOf } from '../../core/constants.js';
import { hashStr } from '../../core/rng.js';
import { lefts } from '../../core/ribbon.js';
import { trackOffsets, stationOffsets, kindOf, pieceCuts, spread } from '../layers/rail-geom.js';
import { lineStyle } from '../layers/rail-track.js';

const CHUNK = 6000,
  CONC = 0xdde2e5,
  PIER = 0xc8d0d7,
  BRICK = 0xb9705a,
  BED = 0xb9b1a8,
  STEEL = 0xa9c4d8,
  ROOF = [0xb9cbd8, 0xa9c2b4, 0xc9b9a6, 0xaebfd3];
const WARN = 24,
  LOWER = 4,
  DROP = 5,
  RISE = 4; // seconds: warning before the train, pause before the arms move, time to go down, time to go up

// ------------------------------------------------------------------------------------------------ far
class Bars {
  constructor() {
    this.c = new Map();
  }
  add(tile, pier, a, b, na, nb, hw, hh, bed, hex, flat = 0) {
    if (!(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) > 0.05) || !(hh > 0)) return;
    const cx = Math.floor((a[0] + 24000) / CHUNK),
      cz = Math.floor((a[2] + 24000) / CHUNK),
      k = cx + ',' + cz;
    let c = this.c.get(k);
    if (!c)
      this.c.set(k, (c = { x: cx * CHUNK - 24000, z: cz * CHUNK - 24000, main: [], piers: [], box: new THREE.Box3() }));
    (pier ? c.piers : c.main).push([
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
      bed,
      hex,
      tile[0],
      tile[1],
      flat,
    ]);
    for (const p of [a, b]) c.box.expandByPoint(V.set(p[0] - c.x, p[1], p[2] - c.z));
  }
}
const V = new THREE.Vector3(),
  finite = (q) => Array.isArray(q) && q.length > 2 && Number.isFinite(q[0] + q[1] + q[2]);
/** All bars of the network. ground(x, z): height of the land. yards: rail.json yards, their tracks are drawn in stretches of at most 240 metres. */
export function collect(lines, ground, yards = []) {
  const B = new Bars();
  for (const y of yards)
    for (const t of y.tracks || [])
      if (t.every(finite)) {
        const N = lefts(t);
        for (let i = 1, a = 0; i < t.length; i++) {
          const p = t[a],
            q = t[i],
            e = t[i + 1],
            L = Math.hypot(q[0] - p[0], q[2] - p[2]);
          if (
            e &&
            L < 60 &&
            Math.abs((q[0] - p[0]) * (e[2] - p[2]) - (q[2] - p[2]) * (e[0] - p[0])) /
              (Math.hypot(e[0] - p[0], e[2] - p[2]) || 1) <
              0.5
          )
            continue;
          B.add(
            [tileOf((p[0] + q[0]) / 2), tileOf((p[2] + q[2]) / 2)],
            false,
            [p[0], p[1] - 1, p[2]],
            [q[0], q[1] - 1, q[2]],
            [N[a][0], N[a][1]],
            [N[i][0], N[i][1]],
            1.6,
            0.8,
            1.3,
            BED,
            2,
          );
          a = i;
        }
      }
  for (const l of lines) {
    if (
      !l ||
      l.kind === 'metro' ||
      l.kind === 'tram' ||
      !Array.isArray(l.pts) ||
      l.pts.length < 2 ||
      !l.pts.every(finite)
    )
      continue;
    const P = l.pts,
      N = lefts(P),
      S = [0];
    for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]));
    const k = kindOf(l.kind),
      style = lineStyle(l.id, l.kind),
      mono = l.kind === 'monorail',
      hsr = l.kind === 'hsr',
      half = mono ? 2.4 : trackOffsets(l.kind, l.tracks)[0] + k.out,
      sta = (l.stations || []).filter((s) => Number.isFinite(s.s)),
      low = mono ? -2.9 : hsr ? -2.5 : -2.25,
      sink = (9 - k.pr) * 0.12 + (hashStr(l.id) % 4) * 0.03; // lines that share a place do not share a plane
    const wide = (s) => {
      let w = half;
      for (const q of sta) {
        let u = s - q.s;
        if (l.closed) u -= Math.round(u / S[S.length - 1]) * S[S.length - 1];
        const f = spread(q, u);
        if (f > 0) w = Math.max(w, half + (stationOffsets(l.kind, l.tracks, q)[0] + k.out - half) * f);
      }
      return w;
    };
    const at = (s) => {
      let a = 1,
        b = S.length - 1;
      while (a < b) {
        const m = (a + b) >> 1;
        if (S[m] < s) a = m + 1;
        else b = m;
      }
      const f = (s - S[a - 1]) / (S[a] - S[a - 1] || 1),
        p = P[a - 1],
        q = P[a],
        dx = q[0] - p[0],
        dz = q[2] - p[2],
        L = Math.hypot(dx, dz) || 1;
      return {
        x: p[0] + dx * f,
        y: p[1] + (q[1] - p[1]) * f - sink,
        z: p[2] + dz * f,
        n: [dz / L, -dx / L],
        u: [dx / L, dz / L],
      };
    };
    const cuts = pieceCuts(l);
    cuts.forEach((i0, c) => {
      const i1 = cuts[c + 1] ?? P.length - 1,
        st = l.st?.[i0] || 'G',
        h = (i0 + i1 - 1) >> 1,
        m = l.cuts ? [(P[h][0] + P[h + 1][0]) / 2, 0, (P[h][2] + P[h + 1][2]) / 2] : P[(i0 + i1) >> 1],
        tile = [tileOf(m[0]), tileOf(m[2])];
      if (st === 'T' || tile[0] < 0 || tile[1] < 0 || tile[0] > 95 || tile[1] > 95) return;
      const up = st === 'V' || st === 'B',
        brick = st === 'V' && style.via === 'arch',
        top = up ? (hsr ? 1.5 : mono ? 0 : 0.6) : -0.15,
        bot = up ? (brick ? -1.4 : low) : -1.5,
        hh = (top - bot) / 2,
        v = (i) => [N[i][0] * N[i][2], N[i][1] * N[i][2]];
      // the deck, without the points a straight line does not need
      const K = [i0];
      for (let i = i0 + 1; i < i1; i++) {
        const a = P[K[K.length - 1]],
          p = P[i],
          b = P[i + 1],
          L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1,
          f = Math.hypot(p[0] - a[0], p[2] - a[2]) / L;
        if (
          Math.abs((b[0] - a[0]) * (p[2] - a[2]) - (b[2] - a[2]) * (p[0] - a[0])) / L > 0.35 ||
          Math.abs(a[1] + (b[1] - a[1]) * f - p[1]) > 0.15 ||
          Math.abs(wide(S[i]) - wide(S[K[K.length - 1]])) > 0.8
        )
          K.push(i);
      }
      K.push(i1);
      for (let j = 1; j < K.length; j++) {
        const i = K[j - 1],
          e = K[j],
          a = P[i],
          b = P[e],
          w = (wide(S[i]) + wide(S[e])) / 2;
        B.add(
          tile,
          false,
          [a[0], a[1] - sink + bot + hh, a[2]],
          [b[0], b[1] - sink + bot + hh, b[2]],
          v(i),
          v(e),
          w,
          hh,
          mono ? 0 : w - 0.5,
          up ? CONC : BED,
          up ? 1 : 2,
        );
        if (brick) {
          const ga = ground(a[0], a[2]) - 3,
            gb = ground(b[0], b[2]) - 3,
            g = Math.min(ga, gb),
            t = Math.min(a[1], b[1]) - sink - 1.3;
          if (t - g > 3)
            B.add(
              tile,
              true,
              [a[0], (g + t) / 2, a[2]],
              [b[0], (g + t) / 2, b[2]],
              v(i),
              v(e),
              w - 0.4,
              (t - g) / 2,
              0,
              BRICK,
            );
        }
      }
      if (up && !brick) {
        const L = S[i1] - S[i0],
          step = st === 'B' ? 62 : hsr ? 25 : 42,
          n = Math.max(1, Math.round(L / step));
        for (let j = 0; j < n; j++) {
          if (st === 'B' && !j) continue;
          const g = at(S[i0] + ((j + (st === 'B' ? 0 : 0.5)) * L) / n),
            y0 = ground(g.x, g.z),
            y1 = g.y + low + 0.1;
          if (y1 - y0 > 1)
            B.add(
              tile,
              true,
              [g.x, y0 - 4, g.z],
              [g.x, y1, g.z],
              g.n,
              g.n,
              st === 'B' ? half * 0.8 : mono ? 0.9 : Math.min(half * 0.55, 3.6),
              mono ? 0.9 : 1.1,
              0,
              PIER,
            );
        }
      }
      if (st === 'B' && !hsr && !mono && style.bridge !== 'girder') {
        // trusses and arches beside the track
        const L = S[i1] - S[i0],
          arch = style.bridge === 'arch',
          n = Math.max(1, Math.round(L / (arch ? 75 : 60)));
        for (let j = 0; j < n; j++) {
          const a = S[i0] + (j * L) / n + 0.4,
            s = L / n - 0.8,
            H = Math.min(arch ? 15 : 8, s * (arch ? 0.2 : 0.13)),
            path = arch
              ? Array.from({ length: 9 }, (_, i) => [a + (s * i) / 8, 0.6 + H * (1 - (i / 4 - 1) ** 2)])
              : [
                  [a, 0.4],
                  [a + s * 0.12, H],
                  [a + s * 0.5, H + (style.bridge === 'camel' ? 2 : 0)],
                  [a + s * 0.88, H],
                  [a + s, 0.4],
                ];
          for (const sd of [1, -1])
            for (let i = 1; i < path.length; i++) {
              const [p, q] = [path[i - 1], path[i]].map(([r, y]) => {
                const g = at(r),
                  d = sd * (half + 0.4);
                return { P: [g.x + g.n[0] * d, g.y + y, g.z + g.n[1] * d], n: g.n };
              });
              B.add(tile, false, p.P, q.P, p.n, q.n, 0.3, 0.5, 0, style.paint ?? STEEL);
            }
        }
      }
      for (const q of sta)
        for (const o of l.closed ? [0, S[S.length - 1], -S[S.length - 1]] : [0]) {
          // platforms with their roof, and the storeys below them
          const len = q.len || 200,
            s0 = Math.max(S[i0], q.s + o - len / 2),
            s1 = Math.min(S[i1], q.s + o + len / 2);
          if (s1 - s0 < 2) continue;
          const w = Math.max((q.width || 18) / 2, half + 1.5),
            a = at(s0),
            b = at(s1),
            roof = ROOF[style.h % ROOF.length],
            y = k.pf;
          B.add(tile, false, [a.x, a.y + y - 0.7, a.z], [b.x, b.y + y - 0.7, b.z], a.n, b.n, w, 0.65, 0, CONC);
          const f = len * (l.kind === 'mountain' || l.kind === 'funicular' ? 0.12 : 0.36),
            r0 = Math.max(s0, q.s + o - f),
            r1 = Math.min(s1, q.s + o + f);
          if (r1 - r0 > 2) {
            const c = at(r0),
              d = at(r1);
            B.add(tile, false, [c.x, c.y + y + 3.5, c.z], [d.x, d.y + y + 3.5, d.z], c.n, d.n, w - 0.4, 0.45, 0, roof);
            if (up && !mono) {
              const g = Math.min(ground(c.x, c.z), ground(d.x, d.z)) - 3,
                t = Math.min(c.y, d.y) + low;
              if (t - g > 4)
                B.add(
                  tile,
                  true,
                  [c.x, (g + t) / 2, c.z],
                  [d.x, (g + t) / 2, d.z],
                  c.n,
                  d.n,
                  w - 1.2,
                  (t - g) / 2,
                  0,
                  0xd9d7d0,
                );
            }
          }
        }
    });
  }
  return B.c;
}
const VERT = /* glsl */ `
in vec3 aA,aB; in vec4 aN; in vec3 aS; in vec4 aC,aT; uniform sampler2D uTileMask; uniform vec3 uCamPos; uniform float uPix;
out vec3 vVP,vWP,vN; out vec2 vU; flat out vec4 vC; flat out vec3 vS; out float vCov;
vec3 toL(vec3 c){ return c*(c*(c*0.305306011+0.682171111)+0.012522878); }
void main(){
  if(texelFetch(uTileMask,ivec2(aT.xy+.5),0).r>.5){ gl_Position=vec4(2.,2.,2.,1.); return; } // streamed: the rail layer draws it
  float e=position.z; vec2 n2=mix(aN.xy,aN.zw,e)*4.; vec3 org=vec3(modelMatrix[3].x,0.,modelMatrix[3].z),c=org+mix(aA,aB,e),d=c-uCamPos,A=vec3(n2.x,0.,n2.y),T=normalize(aB-aA),Bv=abs(T.y)>.75?normalize(vec3(n2.y,0.,-n2.x)):vec3(0.,1.,0.); float L=length(d),px=L*uPix;
  vec3 s=cross(d/L,T); s/=max(length(s),.05); float w=2.*(aS.x*abs(dot(A,s))+aS.y*abs(dot(Bv,s))),k=max(1.,1.15*px/max(w,1e-3)); // width on the screen in metres, widened to 1.15 pixels
  vCov=1./k; k*=smoothstep(.1,.16,vCov); // below a tenth of a pixel the section shrinks to nothing, each end for itself
  vec3 q=c+(A*aS.x*position.x+Bv*aS.y*position.y)*k;
  vN=normal.x!=0.?normalize(A)*normal.x:Bv*normal.y; vWP=q; vU=vec2(position.x*aS.x,position.y); vC=vec4(toL(aC.rgb),aT.z); vS=vec3(aS.xz,normal.y);
  vec4 v=vec4(mat3(viewMatrix)*(q-uCamPos),1.); vVP=v.xyz; if(aT.z>1.5) v.xyz*=1.-min(.5,(2.+1.5*px)/L); // track on the ground wins against the coarse far terrain
  gl_Position=projectionMatrix*v;
}`;
const FRAG = /* glsl */ `precision highp float; layout(location=0) out vec4 oC; layout(location=1) out vec4 oN; ${UNIFORMS}${FUNCS}
uniform sampler2D uGround; in vec3 vVP,vWP,vN; in vec2 vU; flat in vec4 vC; flat in vec3 vS; in float vCov;
void main(){
  vec3 n=normalize(vN),V=normalize(vWP-uCamPos),a=vC.rgb;
  if(vC.a>.5){ if(vS.z>.5){ float f=max(fwidth(vU.x),1e-3),t=clamp((vS.y-abs(vU.x))/f+.5,0.,1.); t=mix(t,vS.y/vS.x,smoothstep(vS.x*.35,vS.x,f)); a=mix(a,vec3(.40,.365,.335),t); } // ballast, sleepers and rails between the parapets
    else if(vS.z>-.5){ float f=fwidth(vU.y),t=mix(clamp((vU.y+.1)/max(f,1e-3)+.5,0.,1.),.5,smoothstep(.6,1.6,f)); a*=mix(.86,1.1,t); } }
  vec3 g=toLin(texture(uGround,(vWP.xz+24000.)/48000.).rgb); if(g.r+g.g+g.b>.01) a=mix(g,a,clamp(vCov*1.05,0.,1.));
  oC=vec4(aerial(toonLight(a,n,mat3(viewMatrix)*n,vVP),vVP,V),1.); oN=vec4((mat3(viewMatrix)*n)*.5+.5,.6);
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
class Far {
  constructor(app, lines, yards) {
    this.app = app;
    this.items = [];
    this.group = new THREE.Group();
    this.group.name = 'farrail';
    app.scene.add(this.group);
    const base = bar(),
      mat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        uniforms: { ...G },
        vertexShader: VERT,
        fragmentShader: FRAG,
        side: THREE.FrontSide,
      });
    for (const c of collect(lines, (x, z) => app.coarse?.at(x, z) ?? 0, yards).values()) {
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
        for (let k = 0; k < 4; k++)
          N[i * 4 + k] = Math.max(-32767, Math.min(32767, Math.round((q[6 + k] / 4) * 32767)));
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
      o.name = 'farrail';
      o.matrixAutoUpdate = false;
      o.updateMatrix();
      this.group.add(o);
      this.items.push({ o, box: c.box, x: c.x, z: c.z, all: n, main: c.main.length });
    }
  }
  update(p) {
    const far = 22 / Math.max(1e-5, G.uPix.value);
    for (const q of this.items) {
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
  }
}

// ------------------------------------------------------------------------------------------------ level crossings
/** Arm of 5 metres along +x with stripes, weight behind the pivot, small red lamps. */
function armGeometry() {
  const mb = new MeshBuilder(256);
  for (let i = 0; i < 10; i++) {
    const a = -0.3 + i * 0.53,
      h = 0.075 - i * 0.003;
    mb.use(i % 2 ? 0x3f4658 : 0xf6c431, M.PLAIN).box(
      a,
      -h,
      -0.04,
      a + 0.53,
      h,
      0.04,
      i === 9 ? 'xXyYzZ'.slice(1) : i ? 'yYzZ' : 'xyYzZ',
    );
  }
  mb.use(0x46506a, M.PLAIN).box(-0.95, -0.2, -0.09, -0.32, 0.16, 0.09);
  mb.use(0xe8604f, M.PLAIN);
  for (const x of [1.4, 2.9, 4.6]) mb.box(x - 0.07, -0.19, -0.07, x + 0.07, -0.085, 0.07);
  return toGeometry(mb.finish());
}
function lampGeometry() {
  const mb = new MeshBuilder(64);
  mb.use(0xff4030, M.EMISSIVE, 255);
  mb.push()
    .rotateX(Math.PI / 2)
    .cyl(0, 0, 0, 0.125, 0.03, 12)
    .pop();
  return toGeometry(mb.finish());
}
const m4 = new THREE.Matrix4(),
  q4 = new THREE.Quaternion(),
  qz = new THREE.Quaternion(),
  pos = new THREE.Vector3(),
  scl = new THREE.Vector3(),
  UP = new THREE.Vector3(0, 1, 0),
  FWD = new THREE.Vector3(0, 0, 1);
class Crossings {
  constructor(app) {
    this.app = app;
    this.x = new Map();
    this.list = [];
    this.dirty = false;
    this.turn = 0;
    this.org = new THREE.Vector3();
    this.group = new THREE.Group();
    this.group.name = 'crossings';
    app.scene.add(this.group);
    this.ga = armGeometry();
    this.gl = lampGeometry();
    this.arms = this.mesh(this.ga, 64, true);
    this.lamps = this.mesh(this.gl, 128, false);
  }
  mesh(g, n, cast) {
    const m = new THREE.InstancedMesh(g, this.app.materials.city, n);
    m.count = 0;
    m.frustumCulled = false;
    m.visible = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (cast) m.layers.enable(1);
    this.group.add(m);
    return m;
  }
  grow(m, g, n, cast) {
    if (m.instanceMatrix.count >= n) return m;
    this.group.remove(m);
    m.dispose();
    return this.mesh(g, Math.ceil(n * 1.5), cast);
  }
  show(cell, on) {
    const a = cell.data?.extra?.railx;
    if (!a) return;
    for (const r of a) {
      const o = this.x.get(r.id + '|' + r.s);
      if (on) {
        if (o) o.n++;
        else this.x.set(r.id + '|' + r.s, { r, n: 1, on: false, t: 0, arm: 0, drawn: -1, flash: -1, i: 0, j: 0 });
      } else if (o && --o.n <= 0) this.x.delete(r.id + '|' + r.s);
    }
    this.dirty = true;
  }
  rebuild() {
    this.dirty = false;
    this.list = [...this.x.values()];
    const c = this.app.camera.position;
    this.org.set(Math.round(c.x / 500) * 500, 0, Math.round(c.z / 500) * 500);
    this.group.position.copy(this.org);
    let i = 0,
      j = 0;
    for (const o of this.list) {
      o.i = i;
      o.j = j;
      o.drawn = o.flash = -1;
      i += o.r.arms.length;
      j += o.r.lamps.length;
    }
    this.arms = this.grow(this.arms, this.ga, i, true);
    this.lamps = this.grow(this.lamps, this.gl, j, false);
    this.arms.count = i;
    this.lamps.count = j;
    this.arms.visible = i > 0;
    this.lamps.visible = j > 0;
  }
  update(dt, time) {
    if (this.dirty) this.rebuild();
    const L = this.list,
      tr = this.app.trains;
    if (!L.length) return;
    const n = Math.min(L.length, Math.max(1, Math.ceil(L.length * Math.min(1, dt * 4))));
    let A = false,
      B = false;
    if (tr?.crossing)
      for (let k = 0; k < n; k++) {
        const o = L[(this.turn = (this.turn + 1) % L.length)],
          w = tr.crossing(o.r.line, o.r.x, o.r.z, WARN + 6) < WARN;
        if (w && !o.on) o.t = 0;
        o.on = w;
      }
    for (const o of L) {
      if (o.on) {
        o.t += dt;
        if (o.t > LOWER) o.arm = Math.min(1, o.arm + dt / DROP);
      } else if (o.arm > 0) o.arm = Math.max(0, o.arm - dt / RISE);
      if (o.arm !== o.drawn) {
        o.drawn = o.arm;
        A = true;
        const s = o.arm * o.arm * (3 - 2 * o.arm),
          up = (1 - s) * 1.45;
        for (let k = 0; k < o.r.arms.length; k++) {
          const a = o.r.arms[k];
          q4.setFromAxisAngle(UP, a[3] + (a[5] < 0 ? Math.PI : 0)).multiply(qz.setFromAxisAngle(FWD, up));
          this.arms.setMatrixAt(
            o.i + k,
            m4.compose(pos.set(a[0] - this.org.x, a[1], a[2] - this.org.z), q4, scl.set(a[4] / 5, 1, 1)),
          );
        }
      }
      const f = o.on || o.arm > 0.02 ? 1 + (Math.floor(time * 1.8) & 1) : 0;
      if (f !== o.flash) {
        o.flash = f;
        B = true;
        for (let k = 0; k < o.r.lamps.length; k++) {
          const a = o.r.lamps[k],
            lit = f && f - 1 === a[4];
          this.lamps.setMatrixAt(
            o.j + k,
            m4.compose(
              pos.set(a[0] - this.org.x, a[1], a[2] - this.org.z),
              q4.setFromAxisAngle(UP, a[3]),
              scl.setScalar(lit ? 1 : 0),
            ),
          );
        }
      }
    }
    if (A) this.arms.instanceMatrix.needsUpdate = true;
    if (B) this.lamps.instanceMatrix.needsUpdate = true;
  }
  closed(id) {
    let known;
    for (const o of this.list)
      if (o.r.id === id) {
        if (o.on || o.arm > 0.1) return true;
        known = false;
      }
    return known;
  }
  ringing(x, z, r) {
    let b = Infinity;
    for (const o of this.list) if (o.on) b = Math.min(b, Math.hypot(o.r.x - x, o.r.z - z));
    return b <= r ? b : Infinity;
  }
}

// ------------------------------------------------------------------------------------------------ departure boards
const SLOTS = 6,
  BOARDS = 24,
  SHOWN = 55,
  BW = 512,
  BH = 112;
const boardVert = /* glsl */ `uniform vec3 uCamPos; out vec3 vVP,vWP,vN; out vec2 vU; void main(){ vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vWP=w.xyz; vN=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*normal); vU=uv; vec4 v=modelViewMatrix*(instanceMatrix*vec4(position,1.)); vVP=v.xyz; gl_Position=projectionMatrix*v; }`;
const boardFrag = /* glsl */ `precision highp float; layout(location=0) out vec4 oC; layout(location=1) out vec4 oN; ${UNIFORMS}${FUNCS} uniform sampler2D uText; in vec3 vVP,vWP,vN; in vec2 vU;
void main(){ vec3 n=normalize(vN),t=toLin(texture(uText,vU).rgb); vec3 c=t*mix(1.15,1.7,uLamp); oC=vec4(aerial(c,vVP,normalize(vWP-uCamPos)),1.); oN=vec4((mat3(viewMatrix)*n)*.5+.5,.6); }`;
class Boards {
  constructor(app) {
    this.app = app;
    this.b = new Set();
    this.slots = [];
    this.t = 0;
    this.next = 0;
    this.group = new THREE.Group();
    this.group.name = 'railboards';
    app.scene.add(this.group);
    const g = new THREE.PlaneGeometry(1.84, 0.4);
    for (let i = 0; i < SLOTS; i++) {
      const cv = document.createElement('canvas');
      cv.width = BW;
      cv.height = BH;
      const tex = new THREE.CanvasTexture(cv);
      tex.anisotropy = 4;
      const mat = new THREE.ShaderMaterial({
          glslVersion: THREE.GLSL3,
          uniforms: { ...G, uText: { value: tex } },
          vertexShader: boardVert,
          fragmentShader: boardFrag,
        }),
        m = new THREE.InstancedMesh(g, mat, BOARDS);
      m.count = 0;
      m.visible = false;
      m.frustumCulled = false;
      this.group.add(m);
      this.slots.push({ key: '', name: '', line: '', cx: cv.getContext('2d'), tex, m, text: '' });
    }
  }
  show(cell, on) {
    const a = cell.data?.extra?.railboard;
    if (!a) return;
    for (const q of a)
      if (on) this.b.add(q);
      else this.b.delete(q);
    this.t = 0;
  }
  assign() {
    // a few times a second: which boards are close, one slot per station and line
    const c = this.app.camera.position,
      want = new Map();
    for (const q of this.b) {
      const d = Math.hypot(q.x - c.x, q.y - c.y, q.z - c.z);
      if (d > SHOWN) continue;
      const k = q.name + '|' + q.line,
        w = want.get(k);
      if (w) {
        w.d = Math.min(w.d, d);
        w.a.push(q);
      } else want.set(k, { k, d, a: [q] });
    }
    const L = [...want.values()].sort((a, b) => a.d - b.d).slice(0, SLOTS),
      keep = new Set(L.map((w) => w.k));
    for (const s of this.slots)
      if (!keep.has(s.key)) {
        s.key = '';
        s.m.visible = false;
        s.m.count = 0;
      }
    for (const w of L) {
      let s = this.slots.find((q) => q.key === w.k);
      if (!s) {
        s = this.slots.find((q) => !q.key);
        s.key = w.k;
        s.name = w.a[0].name;
        s.line = w.a[0].line;
        s.text = '';
        this.draw(s);
      }
      let n = 0;
      const o = w.a[0];
      s.m.position.set(o.x, o.y, o.z);
      for (const q of w.a)
        for (const f of [0, 1]) {
          if (n >= BOARDS) break;
          const y = q.yaw + f * Math.PI;
          m4.compose(
            pos.set(q.x - o.x + Math.sin(y) * 0.15, q.y - o.y, q.z - o.z + Math.cos(y) * 0.15),
            q4.setFromAxisAngle(UP, y),
            scl.setScalar(1),
          );
          s.m.setMatrixAt(n++, m4);
        }
      s.m.count = n;
      s.m.instanceMatrix.needsUpdate = true;
      s.m.visible = n > 0;
    }
  }
  draw(s) {
    let d = [];
    try {
      d = (this.app.trains?.departures?.(s.name, 10) || []).filter((q) => q.line === s.line).slice(0, 2);
    } catch {
      d = [];
    }
    const rows = d.map((q) => [
        q.fast ? '快速' : '各停',
        q.to || '',
        q.in < 20 ? '进站' : q.in < 60 ? '即将' : `${Math.floor(q.in / 60)}分`,
        q.fast,
      ]),
      text = JSON.stringify(rows);
    if (text === s.text) return;
    s.text = text;
    const c = s.cx;
    c.fillStyle = '#1b2333';
    c.fillRect(0, 0, BW, BH);
    c.textBaseline = 'middle';
    c.font = '600 40px "Microsoft YaHei","PingFang SC","Noto Sans SC",sans-serif';
    if (!rows.length) {
      c.fillStyle = '#ffb84a';
      c.textAlign = 'center';
      c.fillText(s.name, BW / 2, BH / 2);
    }
    rows.forEach((r, i) => {
      const y = 30 + i * 53;
      c.textAlign = 'left';
      c.fillStyle = r[3] ? '#ff7a55' : '#8fe07a';
      c.fillText(r[0], 14, y);
      c.fillStyle = '#ffc766';
      c.fillText(r[1], 116, y, 270);
      c.textAlign = 'right';
      c.fillStyle = '#ffffff';
      c.fillText(r[2], BW - 14, y);
    });
    s.tex.needsUpdate = true;
  }
  update(dt) {
    if ((this.t -= dt) > 0) return;
    this.t = 0.3;
    if (!this.b.size && !this.slots.some((s) => s.key)) return;
    this.assign();
    this.next = (this.next + 1) % SLOTS;
    const s = this.slots[this.next];
    if (s.key) this.draw(s);
  }
}

export async function create(app) {
  const data = await app.json('rail.json').catch(() => null),
    lines = Array.isArray(data) ? data : data?.lines || [],
    far = new Far(app, lines, data?.yards || []),
    cross = new Crossings(app),
    boards = new Boards(app);
  app.tiles?.onCell((ev, cell) => {
    cross.show(cell, ev === 'show');
    boards.show(cell, ev === 'show');
  });
  return {
    group: far.group,
    crossings: cross,
    boards,
    closed: (id) => cross.closed(id),
    ringing: (x, z, r = 150) => cross.ringing(x, z, r),
    update(dt, time) {
      far.update(app.camera.position);
      cross.update(dt, time);
      boards.update(dt);
    },
  };
}
