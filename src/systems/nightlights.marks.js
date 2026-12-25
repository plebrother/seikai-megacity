// Single lights that make the skyline: red obstacle lights on everything tall, the beam of the lighthouse, floodlit landmarks, the glow of the big
// centres against the sky.
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { FAR_CHUNK, decSize } from '../../core/farpack.js';
import { hash01 } from '../../core/rng.js';
import { UNIFORMS, FUNCS } from '../materials/common.glsl.js';
import { unpacking } from '../engine/tiles.mat.js';
import { additive, quads, lightMesh, FRAG_HEAD, SPRITE, LAMPLIGHT } from './nightlights.glow.js';

// ------------------------------------------------------------------------------------------------ obstacle lights
/** Runs f(cx, cz, p, s, n) over the far-city records: from the loaded meshes when they are there, else from the file. */
async function farRecords(app, f) {
  const m = (app.farcity?.group?.children || []).filter(
    (o) => o.geometry?.attributes?.aP?.itemSize === 4 && o.geometry.attributes.aS?.itemSize === 4,
  );
  if (m.length) {
    for (const o of m) {
      const a = o.geometry.attributes;
      f(o.position.x, o.position.z, a.aP.array, a.aS.array, a.aP.count);
    }
    return;
  }
  const { meta, arrays: A } = await app.pack('far.skt');
  for (const c of meta.chunks)
    f(
      c.cx * FAR_CHUNK - 24000,
      c.cz * FAR_CHUNK - 24000,
      A.p.subarray(c.start * 4, (c.start + c.n) * 4),
      A.s.subarray(c.start * 4, (c.start + c.n) * 4),
      c.n,
    );
}
/** Lamps [x, y, z, blink phase or -1 = steady] of all buildings above 70 m; of a dense group only the tallest carry lights. */
async function towerLights(app) {
  const best = new Map(),
    tall = [],
    ground = (x, z) => app.coarse?.at(x, z) ?? 0;
  await farRecords(app, (ox, oz, p, s, n) => {
    for (let i = 0; i < n; i++) {
      const k = i * 4,
        top = p[k + 2] * 0.05 - 100 + p[k + 3] * 0.01;
      if (p[k + 3] < 800 || top < 70) continue;
      const x = ox + (p[k] / 65535) * FAR_CHUNK,
        z = oz + (p[k + 1] / 65535) * FAR_CHUNK,
        h = top - ground(x, z);
      if (h < 70) continue;
      const b = { x, z, top, h, w: decSize(s[k]), d: decSize(s[k + 1]), a: (s[k + 2] / 256) * Math.PI * 2 },
        cell = h >= 140 ? 45 : 130,
        key = `${cell}|${Math.floor(x / cell)}|${Math.floor(z / cell)}`,
        o = best.get(key);
      if (!o || o.h < h) best.set(key, b);
    }
  });
  for (const b of best.values()) {
    const c = Math.cos(b.a),
      s = Math.sin(b.a),
      at = (u, v, y, ph) => {
        const x = u * b.w * 0.46,
          z = v * b.d * 0.46;
        tall.push(b.x + x * c + z * s, y, b.z - x * s + z * c, ph);
      },
      ph = b.h >= 140 ? hash01(Math.round(b.x), Math.round(b.z), 5) : -1,
      y = b.top + 1.2;
    if (Math.min(b.w, b.d) < 9) at(0, 0, y, ph);
    else if (hash01(Math.round(b.x), Math.round(b.z), 6) < 0.5) {
      at(-1, -1, y, ph);
      at(1, 1, y, ph);
    } else {
      at(1, -1, y, ph);
      at(-1, 1, y, ph);
    }
  }
  return tall;
}
/** Highest points of a landmark mesh, one per 40 m, plus two at half height when it is very tall. World coordinates. */
export function peaks(o, l) {
  const P = [],
    v = new THREE.Vector3();
  o.updateMatrixWorld(true);
  for (const m of o.children) {
    if (m.name !== 'city' || !m.geometry?.attributes?.position) continue;
    const a = m.geometry.attributes.position;
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld);
      if (v.y - l.y < l.h * 0.35) continue;
      P.push([v.x, v.y, v.z]);
    }
  }
  if (!P.length) return [];
  P.sort((a, b) => b[1] - a[1]);
  const y0 = l.y,
    H = P[0][1] - y0,
    tops = [];
  for (const p of P) {
    if (p[1] - y0 < Math.max(45, H * 0.8) || tops.length > 5) break;
    if (tops.every((q) => Math.hypot(q[0] - p[0], q[2] - p[2]) > 40)) tops.push([p[0], p[1] + 1, p[2]]);
  }
  if (H > 150)
    for (const f of [0.5, 0.75]) {
      let a = null,
        b = null;
      for (const p of P) {
        if (Math.abs(p[1] - y0 - H * f) > H * 0.05) continue;
        if (!a || p[0] < a[0]) a = p;
        if (!b || p[0] > b[0]) b = p;
      }
      if (a && b) {
        tops.push(a);
        if (b[0] - a[0] > 8) tops.push(b);
      }
    }
  return tops;
}
export class Beacons {
  constructor(app, group) {
    this.app = app;
    this.pos = [];
    this.group = group;
    this.mesh = null;
    this.seen = new Set();
    this.mat = additive(
      /* glsl */ `${UNIFORMS}${SPRITE} uniform sampler2D uTileMask; in vec4 aP; out vec2 vQ; out vec3 vC; out float vD; // aP.w: phase of the pulse, +2 = landmark, -1 = steady
void main(){ // near a landmark its own lamps are visible, so these stay off. In streamed tiles src/layers/night.js reads the lights off the real roofs
  vQ=position.xy; vC=vec3(0.); vD=0.; gl_Position=vec4(2.,2.,2.,1.); if(aP.w<1.5&&texelFetch(uTileMask,clamp(ivec2(floor((aP.xz+24000.)/500.)),ivec2(0),ivec2(95)),0).r>.5) return; vec3 c=mat3(viewMatrix)*(aP.xyz-uCamPos); if(c.z>10.) return; vD=length(c); float k,on=aP.w<0.?.62:mix(.22,1.25,pow(.5+.5*sin((uTime/3.+aP.w)*6.2831853),2.)); gl_Position=sprite(c,vQ,3.2,1.9,k); vC=vec3(1.,.13,.09)*uLamp*on*max(k,.30*exp(-vD/15000.))*smoothstep(170.,420.,vD);
}`,
      /* glsl */ `${FRAG_HEAD} in vec2 vQ; in vec3 vC; in float vD; void main(){ float a=ball(vQ); if(a<=0.) discard; emit(vC*a*1.2,vD); }`,
      { uTileMask: G.uTileMask },
    );
  }
  build() {
    if (this.mesh) {
      this.group.remove(this.mesh);
      this.mesh.geometry.dispose();
    }
    const n = this.pos.length / 4;
    this.mesh = n ? lightMesh('beacons', quads({ aP: [new Float32Array(this.pos), 4] }, n), this.mat, 7) : null;
    if (this.mesh) this.group.add(this.mesh);
  }
  async load() {
    this.pos.push(...(await towerLights(this.app)));
    this.build();
  }
  /** Landmarks arrive one by one; their lights are read off the mesh. */
  landmark(q, o) {
    if (this.seen.has(q.l.id)) return;
    this.seen.add(q.l.id);
    if (!(q.l.h >= 60)) return;
    const ph = hash01(q.l.x | 0, q.l.z | 0, 9);
    for (const p of peaks(o, q.l)) this.pos.push(p[0], p[1], p[2], ph + 2);
    this.dirty = true;
  }
}

// ------------------------------------------------------------------------------------------------ lighthouse
/** Two opposite beams that turn once in 12 s, and the flash when one of them points at the camera. */
export function lighthouse(l) {
  const SEG = 14,
    P = [],
    I = [];
  for (const s of [1, -1])
    for (let i = 0; i <= SEG; i++) {
      const o = P.length / 3;
      P.push(i / SEG, -1, s, i / SEG, 1, s);
      if (i < SEG) I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    }
  const f = P.length / 3;
  P.push(-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0);
  I.push(f, f + 1, f + 2, f, f + 2, f + 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(I);
  return lightMesh(
    'lighthouse',
    g,
    additive(
      /* glsl */ `${UNIFORMS}${SPRITE} uniform vec3 uAt; out vec2 vQ; out float vI,vD; flat out int vK;
void main(){
  float a=uTime/12.*6.2831853; vec3 dir=vec3(sin(a),-.004,cos(a)),cam=uCamPos-uAt; float d=length(cam); vD=d; vQ=position.xy;
  if(abs(position.z)<.5){ float hit=abs(dot(normalize(vec3(cam.x,0.,cam.z)),normalize(vec3(dir.x,0.,dir.z)))),k; vK=1; vI=uLamp*(.35+2.6*pow(hit,220.)); gl_Position=sprite(mat3(viewMatrix)*(uAt-uCamPos),vQ,3.+16.*pow(hit,160.),2.,k); vI*=max(k,.4); return; }
  vK=0; float t=position.x*position.x,L=t*3200.; vec3 p=uAt+dir*position.z*(1.2+L),toCam=uCamPos-p,side=cross(dir,toCam); float sl=length(side); side/=max(sl,1e-3);
  p+=side*position.y*(.8+L*.030); vD=length(toCam); vI=uLamp*.34*exp(-L/900.)*(1.-smoothstep(.7,1.,position.x))*smoothstep(0.,25.,sl)*(.5+.5*uNight); gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*(p-uCamPos),1.);
}`,
      /* glsl */ `${FRAG_HEAD} in vec2 vQ; in float vI,vD; flat in int vK; void main(){ float a=vK==1?ball(vQ):pow(max(0.,1.-vQ.y*vQ.y),2.5); emit(vec3(1.,.93,.74)*a*vI,vD); }`,
      { uAt: { value: new THREE.Vector3(l.x, l.y + 24.7, l.z) } },
    ),
    8,
  );
}

// ------------------------------------------------------------------------------------------------ floodlights
// colour, strength, share of the height the light climbs, share that lights the whole building evenly
const FLOOD = {
  seikai_tower: [0xff8a3c, 0.62, 0.55, 0.75],
  sky_spire: [0x7fa8ff, 0.42, 0.5, 0.6],
  castle: [0xffe2b0, 0.75, 1.2, 0.35],
  diet: [0xffe6c0, 0.6, 0.9, 0.25],
  unkenji: [0xff9a62, 0.62, 1.0, 0.35],
  central_station: [0xffc88a, 0.5, 0.8, 0.15],
  museum_quarter: [0xffdcae, 0.42, 0.8, 0.12],
  twin_city_hall: [0xcfd8ff, 0.3, 0.4, 0.15],
  rainbow_bridge: [0xdfe9ff, 0.5, 1.2, 0.4],
  ferris_park: [0xffb890, 0.62, 0.8, 0.45],
  niji_mall: [0xc4d8ff, 0.42, 0.7, 0.3],
  power_station: [0xffc48a, 0.4, 0.5, 0.25],
  refinery: [0xffb870, 0.55, 0.7, 0.35],
  container_port: [0xffc88c, 0.5, 0.8, 0.35],
  airport_terminal: [0xe8f0ff, 0.34, 1.2, 0.3],
  giant_robot: [0xe6efff, 0.6, 1.3, 0.3],
  opera_house: [0xbfd6ff, 0.62, 1.1, 0.35],
  dome_stadium: [0xcfe4ff, 0.4, 0.9, 0.3],
  olympic_stadium: [0xffe0b4, 0.36, 0.8, 0.2],
  peak_tower: [0xffd9a4, 0.45, 1, 0.3],
  dam: [0xe6eeff, 0.34, 1.4, 0.25],
  lighthouse: [0xfff0cf, 0.6, 1.2, 0.3],
  campus_clock: [0xffd9a0, 0.5, 1.1, 0.2],
  mountain_temple: [0xffa466, 0.5, 1.1, 0.3],
  jingu_shrine: [0xffbe80, 0.3, 1, 0.2],
  clock_street: [0xffcf92, 0.45, 1.2, 0.25],
  observatory: [0xcfdcff, 0.25, 1, 0.2],
  global_center: [0xe4edff, 0.24, 0.25, 0.12],
  seiran_building: [0xa6f0e0, 0.22, 0.3, 0.12],
  mizuho_spiral: [0xffd6a8, 0.24, 0.3, 0.12],
  sakaya_sky: [0xe7dcff, 0.24, 0.35, 0.12],
  racecourse: [0xf2f5ff, 0.3, 1.2, 0.2],
};
const V_FLOOD = /* glsl */ `${UNIFORMS} in vec4 aCol,aMat; out vec3 vVP,vWP,vWN,vA; out float vH; flat out float vS; uniform vec4 uBase; // uBase: ground height, height, climb, even share
void main(){
  int id=int(aMat.x+.5); vS=id>=40?.34:id==13||id==33?.25:1.; vec3 c=aCol.rgb; vA=c*(c*(c*.305306011+.682171111)+.012522878); vWP=(modelMatrix*vec4(position,1.)).xyz; vWN=mat3(modelMatrix)*normal; vH=(vWP.y-uBase.x)/uBase.y;
  vec4 mv=modelViewMatrix*vec4(position,1.); vVP=mv.xyz; float L=length(mv.xyz); mv.xyz*=1.-min(.3,(.03+L*.00004)/L); gl_Position=projectionMatrix*mv; // the light lies in front of the surface it falls on, on the same pixels
  if((id>=19&&id<=22)||id==26||id==27||id==35) gl_Position=vec4(2.,2.,2.,1.); // lamps, signs, nets
}`;
const F_FLOOD = /* glsl */ `${FRAG_HEAD} uniform vec4 uBase; uniform vec3 uTint; in vec3 vVP,vWP,vWN,vA; in float vH; flat in float vS;
void main(){ // spotlights stand around the foot: bright near the ground, in soft fans, walls more than roofs, undersides of eaves most
  vec3 n=normalize(vWN+vec3(0.,1e-5,0.)); float wall=clamp(1.-n.y*1.15,.06,1.25),h=max(vH,0.),along=dot(vWP.xz,normalize(vec2(-n.z,n.x)+1e-4)),fan=mix(.72+.28*cos(along*.42),1.,smoothstep(0.,.35,h)+smoothstep(.5,1.6,fwidth(along*.42)));
  emit(vA*uTint*uLamp*mix(.35,1.,uNight)*vS*wall*(uBase.w+(1.-uBase.w)*exp(-h/uBase.z*2.2)*fan),length(vVP));
}`;
export class Floods {
  constructor() {
    this.mats = [];
    this.done = new WeakSet();
  }
  /** Gives a landmark level its layer of light: the same geometry once more, drawn with the flood material. */
  add(q, o) {
    if (this.done.has(o)) return;
    this.done.add(o);
    const f = FLOOD[q.l.id];
    if (!f) return;
    const h = q.l.h > 0 ? q.l.h : 30,
      c = new THREE.Color().setHex(f[0], THREE.SRGBColorSpace),
      g = q.l.id === 'dam' ? -h : 0; // THREE.Color keeps linear values
    const m = (q.flood ||= unpacking(
      additive(V_FLOOD, F_FLOOD, {
        uBase: { value: new THREE.Vector4(q.l.y + g, h, f[2], f[3]) },
        uTint: { value: new THREE.Vector3(c.r, c.g, c.b).multiplyScalar(f[1]) },
      }),
    ));
    if (!this.mats.includes(m)) {
      m.side = THREE.FrontSide;
      this.mats.push(m);
    }
    for (const s of o.children.slice()) {
      if (s.name !== 'city' || s.isInstancedMesh) continue;
      const k = new THREE.Mesh(s.geometry, m);
      k.name = 'night:flood';
      k.renderOrder = 4;
      k.matrixAutoUpdate = false;
      s.add(k);
    }
  }
}

/** Points of light that show from about 100 m. P: x, y, z, kind of LAMPLIGHT + random share (0..0.9) of each. */
function lampPoints(name, P) {
  return lightMesh(
    name,
    quads({ aP: [new Float32Array(P), 4] }, P.length / 4),
    additive(
      /* glsl */ `${UNIFORMS}${SPRITE}${LAMPLIGHT} in vec4 aP; out vec2 vQ; out vec3 vC; out float vD;
void main(){ vQ=position.xy; vec3 c=mat3(viewMatrix)*(aP.xyz-uCamPos); vD=length(c); vC=vec3(0.); gl_Position=vec4(2.,2.,2.,1.); if(c.z>10.) return; int t=int(aP.w); float k; gl_Position=sprite(c,vQ,LAMP_R[t],LAMP_PX[t],k); vC=lampHue(t,fract(aP.w))*LAMP_S[t]*uLamp*lampKeep(k)*smoothstep(70.,260.,vD); }`,
      /* glsl */ `${FRAG_HEAD} in vec2 vQ; in vec3 vC; in float vD; void main(){ float a=ball(vQ); if(a<=0.) discard; emit(vC*a,vD); }`,
    ),
  );
}
/** Two rows of lamps along the wharves and promenade piers of public/data/harbour.json, where the props of src/props/boats.harbour.js have theirs or could have them. */
export function wharfLamps(harbour) {
  const P = [];
  for (const w of harbour?.wharves || []) {
    const walk = w.id === 'wharf_promenade',
      kind = w.id === 'wharf_cargo' ? 2 : 0,
      s = Math.sin(w.h),
      c = Math.cos(w.h),
      e = w.W / 2 - (walk ? 0.6 : 1.5),
      end = w.L / 2 - (walk ? 38 : 4); // promenade: masts of 4.6 m on both sides in turn
    for (const g of [-1, 1])
      for (let v = 10 - w.L / 2 + (g > 0 ? 0 : 10); v < end; v += 20)
        P.push(
          w.x + c * g * e + s * v,
          w.y + (walk ? 8 : 9.5),
          w.z - s * g * e + c * v,
          kind + hash01(w.q, Math.round(v), g + 2) * 0.6,
        );
  }
  return P.length ? lampPoints('wharves', P) : null;
}
/** Lamps on the grounds of large landmarks, seen from more than about 100 m: spacing in m, height, kind of LAMPLIGHT. What stands inside a building is hidden by it. */
const YARD = {
  container_port: [48, 17, 2],
  power_station: [44, 11, 2],
  refinery: [36, 13, 1],
  ferris_park: [26, 4.5, 0],
  olympic_stadium: [34, 6, 1],
  dome_stadium: [34, 6, 1],
  castle: [42, 5, 1],
  museum_quarter: [36, 5, 0],
  jingu_shrine: [36, 4, 0],
  campus_clock: [34, 5, 0],
};
export function yardLamps(l) {
  const y = YARD[l.id];
  if (!y) return null;
  const [step, h, kind] = y,
    P = [],
    c = Math.cos(l.yaw || 0),
    s = Math.sin(l.yaw || 0),
    nx = Math.max(2, Math.round(l.w / step)),
    nz = Math.max(2, Math.round(l.d / step));
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const r = hash01(i, j, l.w),
        q = hash01(j, i, l.d),
        x = ((i + 0.3 + 0.4 * r) / nx - 0.5) * l.w,
        z = ((j + 0.3 + 0.4 * q) / nz - 0.5) * l.d;
      P.push(l.x + x * c + z * s, l.y + h, l.z - x * s + z * c, kind + r * 0.9);
    }
  return lampPoints('yard:' + l.id, P);
}

// ------------------------------------------------------------------------------------------------ glow of the centres
/** Warm air above the big centres: wide flat sprites that stand behind the skyline. They vanish when the camera is among the buildings. */
export function skyGlow(list, ground) {
  const P = [],
    S = [];
  for (const [x, z, r, k] of list) {
    P.push(x, ground(x, z), z);
    S.push(r, r * 0.24, k);
  }
  return lightMesh(
    'sky',
    quads({ aP: [new Float32Array(P), 3], aS: [new Float32Array(S), 3] }, list.length),
    additive(
      /* glsl */ `${UNIFORMS} in vec3 aP,aS; out vec2 vQ; out float vI;
void main(){ vQ=position.xy; vec3 d=aP-uCamPos; float L=length(d.xz); vI=aS.z*uLamp*uNight*smoothstep(aS.x*.55,aS.x*1.7,length(d)); vec3 s=normalize(vec3(-d.z,0.,d.x)+1e-5); gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*(d+s*vQ.x*aS.x+vec3(0.,vQ.y*aS.y,0.)),1.); }`,
      /* glsl */ `${FRAG_HEAD} in vec2 vQ; in float vI; void main(){ float a=max(0.,1.-dot(vQ,vQ)); emit(mix(vec3(.30,.46,.85),vec3(1.,.66,.36),a*a)*a*a*vI,0.); }`,
    ),
    3,
  );
}
