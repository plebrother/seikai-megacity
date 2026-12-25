// Traffic beyond the simulated radius: a steady flow along the expressways and bridges of majors.json and, when the data set has
// it, along the main roads of majors.json. The vertex shader moves the vehicles, the CPU only lists the visible stretches.
//   Paths     edges that continue each other are joined and resampled every ~16 m into a float texture (x, y, z, share of traffic)
//   Flow      every lane is a conveyor with one possible vehicle per GAP metres. Vehicle j of a lane has always the same looks, and
//             whether it exists is a hash against the local share of traffic, so nothing jumps when a vehicle enters the next chunk
//   Day       small boxes, never thinner than a pixel: what is thinner takes on the colour of the road instead
//   Night     streaks of light along the road: white when the traffic comes towards the camera, red when it goes away
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { UNIFORMS, FUNCS } from '../materials/common.glsl.js';
import { ROADS as R, ROAD_LIST } from '../../core/constants.js';
import { laneOffset } from '../../core/lanes.js';
import { hourFactor, laneDensity } from './traffic-sim.js';
import { glowMaterial, RIBBON } from './traffic-lights.js';

const GAP = 40,
  SLOTS = 24,
  CHUNK = GAP * SLOTS,
  STEP = 16,
  TEX = 1024,
  PEAK = 1000 / GAP,
  LIFT = 0.45; // PEAK: vehicles per km and lane when every place is taken; LIFT: see lift()
const FLOWS = [21.5, 25.5, 28, 13, 11.5, 13.5]; // m/s: expressway lanes from the kerb, ramps, main road kerb lane and others
const RANGE = [8300, 5200]; // metres: expressways, everything else
const lanesOf = (e) => {
  const t = ROAD_LIST[e.cls];
  return [Number.isFinite(e.lf) ? e.lf : t.lf, Number.isFinite(e.lb) ? e.lb : t.lb];
};
const ok = (e) =>
  e &&
  ROAD_LIST[e.cls] &&
  Array.isArray(e.p) &&
  e.p.length > 1 &&
  e.p.every((q) => Array.isArray(q) && Number.isFinite(q[0] + q[1] + q[2]));

/** Joins edges to long paths: [{ cls, w, lf, lb, med, p: [[x, y, z]], st: [structure of every segment] }]. */
export function chain(list) {
  const E = list
      .filter(ok)
      .map((e) => {
        const [lf, lb] = lanesOf(e);
        return { e, lf, lb, w: Number.isFinite(e.w) ? e.w : 9.5, used: false };
      })
      .filter((q) => q.lf + q.lb > 0),
    at = new Map(),
    key = (q) => `${Math.round(q[0] * 2)},${Math.round(q[1] / 2)},${Math.round(q[2] * 2)}`;
  const put = (k, v) => {
    const l = at.get(k);
    if (l) l.push(v);
    else at.set(k, [v]);
  };
  for (const q of E) {
    put(key(q.e.p[0]), [q, 1]);
    put(key(q.e.p[q.e.p.length - 1]), [q, -1]);
  }
  /** The edge that carries on from q (walked in direction d): same kind of road, no sharp corner, best aligned. */
  const next = (q, d) => {
    const p = q.e.p,
      n = p.length,
      a = d > 0 ? p[n - 2] : p[1],
      b = d > 0 ? p[n - 1] : p[0],
      l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
    let best = null,
      m = 0.7;
    for (const [o, s] of at.get(key(b)) || []) {
      if (o.used || o.e.cls !== q.e.cls || Math.abs(o.w - q.w) > 0.5) continue;
      const same = s === d;
      if (same ? o.lf !== q.lf || o.lb !== q.lb : o.lf !== q.lb || o.lb !== q.lf) continue;
      const P = o.e.p,
        u = s > 0 ? P[0] : P[P.length - 1],
        v = s > 0 ? P[1] : P[P.length - 2],
        c =
          ((b[0] - a[0]) * (v[0] - u[0]) + (b[2] - a[2]) * (v[2] - u[2])) /
          (l * (Math.hypot(v[0] - u[0], v[2] - u[2]) || 1));
      if (c > m) {
        m = c;
        best = [o, s];
      }
    }
    return best;
  };
  const out = [];
  for (const q of E) {
    if (q.used) continue;
    q.used = true;
    const run = [[q, 1]];
    for (let c = [q, 1]; (c = next(c[0], c[1]));) {
      c[0].used = true;
      run.push(c);
    }
    for (let c = [q, -1]; (c = next(c[0], c[1]));) {
      c[0].used = true;
      run.unshift([c[0], -c[1]]);
    }
    const p = [],
      st = [];
    for (const [o, s] of run) {
      const P = s > 0 ? o.e.p : [...o.e.p].reverse();
      for (let i = p.length ? 1 : 0; i < P.length; i++) {
        if (p.length) st.push(o.e.st);
        p.push(P[i]);
      }
    }
    const [f, d] = run[0];
    out.push({ cls: q.e.cls, w: q.w, med: q.e.med || 0, lf: d > 0 ? f.lf : f.lb, lb: d > 0 ? f.lb : f.lf, p, st });
  }
  return out;
}
/** Samples every path: { D: texels, n: count, paths: [{ o, m, ds, L, ... }] }. The fourth value is the share of traffic, 0 inside tunnels. */
export function sample(paths, zoneAt) {
  const S = paths.map((q) => {
      const s = [0];
      for (let i = 1; i < q.p.length; i++)
        s.push(s[i - 1] + Math.hypot(q.p[i][0] - q.p[i - 1][0], q.p[i][2] - q.p[i - 1][2]));
      return s;
    }),
    out = [];
  let n = 0;
  paths.forEach((q, k) => {
    const L = S[k][S[k].length - 1];
    if (L < 60) return;
    const m = Math.max(2, Math.round(L / STEP) + 1);
    out.push({ ...q, s: S[k], L, m, ds: L / (m - 1), o: n });
    n += m;
  });
  const D = new Float32Array(TEX * Math.max(1, Math.ceil(n / TEX)) * 4);
  for (const q of out) {
    let i = 0;
    const T = [];
    for (let k = 0; k < q.m; k++) {
      const s = Math.min(q.L, k * q.ds);
      while (i < q.p.length - 2 && q.s[i + 1] < s) i++;
      const a = q.p[i],
        b = q.p[i + 1],
        f = (s - q.s[i]) / (q.s[i + 1] - q.s[i] || 1),
        j = (q.o + k) * 4,
        x = a[0] + (b[0] - a[0]) * f,
        z = a[2] + (b[2] - a[2]) * f,
        o = q.st[i] === 'T' && q.cls > R.RAMP ? null : zoneAt(x, z);
      D[j] = x;
      D[j + 1] = a[1] + (b[1] - a[1]) * f;
      D[j + 2] = z;
      D[j + 3] = Math.min(1, (laneDensity(q.cls, o?.zone, o?.int ?? 0.5) * 1000) / PEAK);
      T.push(q.st[i] === 'T');
    }
    for (let k = 0; k < q.m; k++)
      if (T[k] && T[Math.max(0, k - 1)] && T[Math.min(q.m - 1, k + 1)]) D[(q.o + k) * 4 + 3] = 0;
  }
  return { D, n, paths: out };
}

const HEAD = /* glsl */ `${UNIFORMS}
in vec4 iA, iB; // first texel, texels, metres per texel, chunk number | lateral offset, direction, flow, length of the path
uniform sampler2D uPath; uniform int uFlowN[${FLOWS.length}]; uniform float uFlowF[${FLOWS.length}]; uniform vec4 uNear; uniform vec2 uRange; uniform float uHour; uniform sampler2D uTileMask;
/** The decks of farroads.js, shown where no tile is streamed, are higher than the real road surface. */
float lift(vec2 p){ return texelFetch(uTileMask,clamp(ivec2((p+24000.)/500.),ivec2(0),ivec2(95)),0).r>.5?0.:${LIFT}; }
float hj(int j,int k){ uint h=uint(j)*2654435761u^uint(k)*2246822519u; h^=h>>15; h*=2246822519u; h^=h>>13; h*=3266489917u; h^=h>>16; return float(h>>8)/16777216.; }
vec4 px(float t){ int i=int(iA.x)+int(clamp(t,0.,iA.y-1.)); return texelFetch(uPath,ivec2(i%${TEX},i/${TEX}),0); }
/** Place of vehicle gl_InstanceID % ${SLOTS}: c = centre on the road (world), f = heading, j = its number, size 0..1; false when there is none. */
bool car(out vec3 c,out vec3 f,out int j,out int lane,out float size){
  int m=gl_InstanceID%${SLOTS},fl=int(iB.z+.5); lane=int(iA.x)*7+int(iB.x*8.+400.)*31+fl; j=(m+int(iA.w)*${SLOTS}-uFlowN[fl])&4095;
  float s=(float(m)+uFlowF[fl]+(hj(j,lane)-.5)*.7)*${GAP}.+iA.w*${CHUNK}.; if(s<0.||s>iB.w) return false; float q=(iB.y>0.?s:iB.w-s)/iA.z,b=floor(min(q,iA.y-2.)); vec4 P0=px(b),P1=px(b+1.); vec4 P=mix(P0,P1,q-b);
  vec3 d=normalize(P1.xyz-P0.xyz); vec2 l=normalize(vec2(d.z,-d.x)); c=P.xyz; c.xz+=l*iB.x; f=d*iB.y;
  size=smoothstep(0.,.05,P.w*uHour-hj(j,lane+77))*smoothstep(0.,14.,s)*smoothstep(0.,14.,iB.w-s); vec2 n=c.xz-uNear.xy; float r=length(n); size*=uNear.z>0.?smoothstep(-20.,25.,r-uNear.z):1.; return size>.01; // the simulation fades out over the same distance
}`;
const BODY = /* glsl */ `${HEAD}
out vec3 vVP, vN; out float vY; flat out vec3 vC; flat out float vCov; // vY: height on the side faces, 0 on the roof
void main(){
  gl_Position=vec4(2.,2.,2.,1.); vec3 c,f; int j,ln; float z; if(!car(c,f,j,ln,z)) return; vec3 v=c-uCamPos; float L=length(v); if(L>uRange.x) return;
  float k=hj(j,ln+5),big=hj(j,ln+9); vec3 S=big<.80?vec3(1.78,1.5,4.5):big<.92?vec3(2.2,3.1,7.):vec3(2.5,3.7,12.5); S*=mix(.4,1.,z);
  vec3 t=vec3(normalize(vec2(f.z,-f.x)),0.).xzy,u=cross(f,t),d=v/L; float w=max(S.x*abs(dot(t,d))+S.z*abs(dot(f,d)),.01),h=max(S.y*sqrt(max(0.,1.-d.y*d.y))+S.x*.5*abs(d.y),.01),p=1.25*uPix*L,kw=max(1.,p/w),kh=max(1.,p/h); vCov=z/(kw*kh); if(vCov<.04) return;
  vec3 q=v+(t*position.x*S.x+f*position.z*S.z)*kw+u*(position.y*S.y*kh+.05); q.y+=lift(c.xz);
  vC=k<.34?vec3(.93):k<.52?vec3(.72,.76,.80):k<.66?vec3(.20,.23,.29):k<.75?vec3(.42,.47,.54):k<.83?vec3(.26,.46,.78):k<.89?vec3(.80,.26,.24):k<.94?vec3(.97,.78,.22):vec3(.36,.62,.56); if(big>.80) vC=mix(vC,vec3(.90,.92,.93),.65);
  vY=normal.y<.5?position.y:0.; vN=t*normal.x+u*normal.y+f*normal.z; vec4 e=vec4(mat3(viewMatrix)*q,1.); vVP=e.xyz; gl_Position=projectionMatrix*e;
}`;
const BODY_F = /* glsl */ `precision highp float; layout(location=0) out vec4 oColor; layout(location=1) out vec4 oNormal; ${UNIFORMS}${FUNCS}
in vec3 vVP, vN; in float vY; flat in vec3 vC; flat in float vCov;
void main(){ vec3 n=normalize(vN),vn=mat3(viewMatrix)*n; float w=max(fwidth(vY),1e-3),g=(clamp((vY-.56)/w+.5,0.,1.)-clamp((vY-.90)/w+.5,0.,1.))*.8; // window band
  vec3 a=mix(vec3(.31,.35,.40),toLin(mix(vC,vec3(.52,.74,.93),g)),clamp(vCov*1.1,0.,1.)); oColor=vec4(aerial(toonLight(a,n,vn,vVP),vVP,normalize(vVP*mat3(viewMatrix))),1.); oNormal=vec4(vn*.5+.5,.6); }`;
const GLOW = /* glsl */ `${HEAD}${RIBBON}
out vec2 vQ; out vec3 vL; out float vD;
void main(){
  gl_Position=vec4(2.,2.,2.,1.); vQ=position.xy; vL=vec3(0.); vD=0.; vec3 c,f; int j,ln; float z,k; if(!car(c,f,j,ln,z)) return; c.y+=.8+lift(c.xz); vec3 v=c-uCamPos; float d=length(v); vD=d; if(d>uRange.y) return;
  float to=-dot(f,v)/d; bool head=to>0.; float see=smoothstep(.02,.4,abs(to)); if(see<=0.) return; float run=mix(5.,24.,smoothstep(900.,3500.,d))*(.7+.6*hj(j,ln+5)); vec3 p=v+f*(head?2.:-2.);
  gl_Position=ribbon(mat3(viewMatrix)*p,mat3(viewMatrix)*(p+f*(head?run:-run)),position.xy,.62,head?1.7:1.5,k); vL=(head?vec3(1.,.90,.70)*1.45:vec3(1.,.10,.06)*1.35)*see*z*uLamp*mix(.55,1.,k);
}`;
const GLOW_F = /* glsl */ `precision highp float; layout(location=0) out vec4 oColor; layout(location=1) out vec4 oNormal; ${UNIFORMS}
in vec2 vQ; in vec3 vL; in float vD; void main(){ float x=vQ.x,d=length(vec2(max(0.,abs(x)-.6)/.4,vQ.y)); if(d>1.) discard; oColor=vec4(vL*pow(1.-d,1.7)*1.25*exp(-vD/uHazeDist),0.); oNormal=vec4(0.); }`;

export class FarFlow {
  /** edges: majors.json, zoneAt as in TrafficSim. */
  constructor(scene, edges, zoneAt) {
    const { D, n, paths } = sample(chain(edges), zoneAt),
      tex = new THREE.DataTexture(D, TEX, D.length / 4 / TEX, THREE.RGBAFormat, THREE.FloatType);
    tex.needsUpdate = true;
    this.paths = paths;
    this.texels = n;
    this.lanes = [];
    this.near = [];
    this.n = 0;
    this.cars = 0;
    this.at = new THREE.Vector3(1e9, 0, 0);
    this.box = new THREE.Sphere();
    const at = (q, s, o) => {
        const j = (q.o + Math.min(q.m - 1, Math.max(0, Math.round(s / q.ds)))) * 4;
        return o.set(D[j], D[j + 1], D[j + 2]);
      },
      a = new THREE.Vector3(),
      b = new THREE.Vector3();
    for (const q of paths)
      for (const dir of [1, -1]) {
        const m = dir > 0 ? q.lf : q.lb;
        for (let c = 0; c * CHUNK < q.L; c++) {
          const s0 = c * CHUNK,
            s1 = Math.min(q.L, s0 + CHUNK),
            ce = new THREE.Vector3(),
            g = (s) => (dir > 0 ? s : q.L - s);
          at(q, g((s0 + s1) / 2), ce);
          let r = 0;
          for (let k = 0; k <= 8; k++) r = Math.max(r, at(q, g(s0 + ((s1 - s0) * k) / 8), a).distanceTo(ce));
          void b;
          const rec = new Float32Array(m * 8);
          for (let i = 0; i < m; i++) {
            const fl = q.cls === R.EXPRESSWAY ? Math.min(2, i) : q.cls === R.RAMP ? 3 : i ? 5 : 4;
            rec.set(
              [
                q.o,
                q.m,
                q.ds,
                c,
                laneOffset({ cls: q.cls, w: q.w, lf: q.lf, lb: q.lb, med: q.med }, dir, i),
                dir,
                fl,
                q.L,
              ],
              i * 8,
            );
          }
          if (m) this.lanes.push({ c: ce, r: r + 90, rec, n: m, far: RANGE[q.cls <= R.RAMP ? 0 : 1] });
        }
      } // 90: vehicles may stand a little outside of their chunk
    this.U = {
      uPath: { value: tex },
      uFlowN: { value: new Int32Array(FLOWS.length) },
      uFlowF: { value: new Float32Array(FLOWS.length) },
      uNear: { value: new THREE.Vector4() },
      uRange: { value: new THREE.Vector2(RANGE[0], RANGE[0]) },
      uHour: { value: 1 },
    };
    this.group = new THREE.Group();
    this.group.name = 'traffic:far';
    scene.add(this.group);
    const P = [],
      N = [],
      I = [],
      face = (n, q) => {
        const o = P.length / 3;
        for (const v of q) {
          P.push(...v);
          N.push(...n);
        }
        I.push(o, o + 1, o + 2, o, o + 2, o + 3);
      },
      x = 0.5,
      z = 0.5; // open below: nobody sees the underside
    face(
      [0, 1, 0],
      [
        [-x, 1, z],
        [x, 1, z],
        [x, 1, -z],
        [-x, 1, -z],
      ],
    );
    face(
      [1, 0, 0],
      [
        [x, 0, z],
        [x, 0, -z],
        [x, 1, -z],
        [x, 1, z],
      ],
    );
    face(
      [-1, 0, 0],
      [
        [-x, 0, -z],
        [-x, 0, z],
        [-x, 1, z],
        [-x, 1, -z],
      ],
    );
    face(
      [0, 0, 1],
      [
        [-x, 0, z],
        [x, 0, z],
        [x, 1, z],
        [-x, 1, z],
      ],
    );
    face(
      [0, 0, -1],
      [
        [x, 0, -z],
        [-x, 0, -z],
        [-x, 1, -z],
        [x, 1, -z],
      ],
    );
    this.cap = 1024;
    this.data = new THREE.InstancedInterleavedBuffer(new Float32Array(this.cap * 8), 8, SLOTS);
    this.data.setUsage(THREE.DynamicDrawUsage);
    const f = (v) => new THREE.Float32BufferAttribute(v, 3),
      body = this.geo({ position: f(P), normal: f(N) }, I),
      glow = this.geo({ position: f([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]) }, [0, 1, 2, 0, 2, 3]);
    this.body = new THREE.Mesh(
      body,
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        uniforms: { ...G, ...this.U },
        vertexShader: BODY,
        fragmentShader: BODY_F,
      }),
    );
    this.glow = new THREE.Mesh(glow, glowMaterial(GLOW, GLOW_F, this.U));
    this.glow.renderOrder = 5;
    for (const [m, s] of [
      [this.body, 'bodies'],
      [this.glow, 'streaks'],
    ]) {
      m.name = 'traffic:far ' + s;
      m.frustumCulled = false;
      m.visible = false;
      this.group.add(m);
    }
  }
  geo(attr, idx) {
    const g = new THREE.InstancedBufferGeometry();
    for (const k in attr) g.setAttribute(k, attr[k]);
    g.setIndex(idx);
    this.bind(g);
    return g;
  }
  bind(g) {
    g.setAttribute('iA', new THREE.InterleavedBufferAttribute(this.data, 4, 0));
    g.setAttribute('iB', new THREE.InterleavedBufferAttribute(this.data, 4, 4));
  }
  grow(n) {
    while (this.cap < n) this.cap *= 2;
    this.data = new THREE.InstancedInterleavedBuffer(new Float32Array(this.cap * 8), 8, SLOTS);
    this.data.setUsage(THREE.DynamicDrawUsage);
    this.bind(this.body.geometry);
    this.bind(this.glow.geometry);
    for (const m of [this.body, this.glow]) m.geometry._maxInstanceCount = undefined;
  }
  /** time: seconds, not wrapped. hour: 0..24. (x, z, rg): circle of the simulation, rg 0 when it sleeps. fr: camera frustum. */
  update(time, hour, cam, x, z, rg, fr) {
    const U = this.U,
      c = cam.position,
      night = G.uNight.value;
    for (let k = 0; k < FLOWS.length; k++) {
      const u = (time * FLOWS[k]) / GAP,
        n = Math.floor(u);
      U.uFlowN.value[k] = n % 4096;
      U.uFlowF.value[k] = u - n;
    }
    U.uNear.value.set(x, z, rg, 0);
    U.uHour.value = hourFactor(hour);
    const zoom = Math.max(1, 0.4663 / Math.tan((cam.fov * Math.PI) / 360));
    U.uRange.value.set(Math.min(RANGE[0], (night > 0.5 ? 2600 : 5200) * zoom), RANGE[0]);
    if (this.at.distanceToSquared(c) > 200 * 200) {
      this.at.copy(c);
      this.near.length = 0;
      for (const l of this.lanes) if (l.c.distanceTo(c) - l.r < l.far + 250) this.near.push(l);
    }
    let n = 0;
    let A = this.data.array;
    const lit = G.uLamp.value > 0.02;
    for (const l of this.near) {
      const d = l.c.distanceTo(c) - l.r;
      if (d > (lit ? l.far : U.uRange.value.x)) continue;
      const hx = l.c.x - x,
        hz = l.c.z - z;
      if (rg > 0 && Math.sqrt(hx * hx + hz * hz) + l.r < rg - 20) continue;
      this.box.center.copy(l.c);
      this.box.radius = l.r;
      if (!fr.intersectsSphere(this.box)) continue;
      if (n + l.n > this.cap) {
        const old = A;
        this.grow(n + l.n);
        A = this.data.array;
        A.set(old);
      }
      A.set(l.rec, n * 8);
      n += l.n;
    }
    this.n = n;
    this.cars = n * SLOTS;
    this.body.visible = n > 0;
    this.glow.visible = n > 0 && lit;
    if (!n) return;
    this.body.geometry.instanceCount = this.glow.geometry.instanceCount = n * SLOTS;
    this.data.clearUpdateRanges();
    this.data.addUpdateRange(0, n * 8);
    this.data.needsUpdate = true;
  }
}
