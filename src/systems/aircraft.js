// Air traffic: the timetable of the airport (core/airport.traffic.js), helicopters between their pads, contrails high up, lights at night, the airport buildings seen from afar.
//   app.aircraft.list()   what is under way now: [{ id, type, x, y, z, yaw, speed, state }]  state 1 landing side, 2 at the stand, 3 departing, 4 helicopter     (tour, minimap, tests)
// Everything follows from the clock, nothing is stored, so any moment can be shown at once. Matrices are relative to a group that keeps close to the camera.
import * as THREE from 'three';
import * as A from '../../core/airport.js';
import { flights, locate } from '../../core/airport.traffic.js';
import { MeshBuilder } from '../../core/meshbuilder.js';
import { hashN, Rng } from '../../core/rng.js';
import { buildProp } from '../engine/props.js';
import { G } from '../engine/globals.js';
import { toGeometry } from '../materials/city.js';
import { props } from '../props/aircraft.js';
import { props as trucks } from '../props/trucks.js';
import { buildSite } from '../layers/airfield.sites.js';
import { airfield } from '../layers/airfield.plan.js';
import { additive, FRAG_HEAD, SPRITE, quads, lightMesh } from './nightlights.glow.js';
import { FarPlanes, FAR_FROM } from './aircraft.far.js';
import { UNIFORMS } from '../materials/common.glsl.js';
const { sin, cos, hypot, atan2, sqrt, max, min, floor, PI } = Math,
  clamp = (x, a, b) => max(a, min(b, x)),
  smooth = (t) => ((t = clamp(t, 0, 1)), t * t * (3 - 2 * t)),
  mod = (x, m) => ((x % m) + m) % m;
const C = cos(A.YAW),
  S = sin(A.YAW),
  O0 = A.wv(0, 0),
  TOP = A.TOP,
  FAR = [420, 1700, 26000];
const DEFS = { ...trucks, ...props };

/** All aircraft of one prop on one level of detail. */
class Fleet {
  constructor(id, lod, mat, group) {
    this.n = 0;
    const d = DEFS[id],
      m = d ? buildProp(d, id, lod) : null;
    if (!m?.idx?.length) return;
    const o = (this.mesh = new THREE.InstancedMesh(toGeometry(m), mat, 24));
    this.cap = 24;
    o.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    o.frustumCulled = false;
    o.count = 0;
    o.visible = false;
    o.name = `aircraft:${id}:${lod}`;
    if (lod < 2) o.layers.enable(1);
    this.X = o.instanceMatrix.array;
    group.add(o);
  }
  put(m) {
    if (!this.mesh || this.n >= this.cap) return;
    this.X.set(m, this.n++ * 16);
  }
  flush() {
    const o = this.mesh;
    if (!o) return;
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
/** Lights in the air and on the ground: camera-facing sprites (kind 0) and flat pools in front of the landing lights (kind 1). */
class Lights {
  constructor(group) {
    const N = 900;
    this.N = N;
    this.n = 0;
    this.P = new Float32Array(N * 4);
    this.K = new Float32Array(N * 4);
    this.D = new Float32Array(N * 2);
    const vs = (pool) =>
      /* glsl */ `${UNIFORMS}${SPRITE} in vec4 aP,aK; in vec2 aD; out vec2 vQ; out vec3 vC; out float vD; void main(){ float on=mix(uLamp,1.,aK.w); vQ=position.xy; ${pool ? 'vec2 f=vec2(aD.x,aD.y); vec3 p=aP.xyz+vec3(f.x,0.,f.y)*position.y*34.+vec3(f.y,0.,-f.x)*position.x*aP.w; vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; vD=length(mv.xyz); vC=aK.rgb*on;' : 'vec4 mv=modelViewMatrix*vec4(aP.xyz,1.); float k; vD=length(mv.xyz); gl_Position=sprite(mv.xyz,position.xy,aP.w,1.7,k); vC=aK.rgb*on*max(k,.25)*smoothstep(2.,8.,vD);'} }`;
    const fs = (pool) =>
      /* glsl */ `${FRAG_HEAD} in vec2 vQ; in vec3 vC; in float vD; void main(){ float a=${pool ? 'max(0.,1.-dot(vQ,vQ)); a*=a' : 'ball(vQ)'}; emit(vC*a,vD); }`;
    this.g = quads({ aP: [this.P, 4], aK: [this.K, 4], aD: [this.D, 2] }, 0);
    this.mesh = lightMesh('aircraft', this.g, additive(vs(0), fs(0)), 7);
    this.mesh.visible = true;
    group.add(this.mesh);
    this.pn = 0;
    this.pP = new Float32Array(96 * 4);
    this.pK = new Float32Array(96 * 4);
    this.pD = new Float32Array(96 * 2);
    this.pg = quads({ aP: [this.pP, 4], aK: [this.pK, 4], aD: [this.pD, 2] }, 0);
    this.pool = lightMesh('aircraft-pools', this.pg, additive(vs(1), fs(1)), 6);
    group.add(this.pool);
    for (const g of [this.g, this.pg])
      for (const k of ['aP', 'aK', 'aD']) g.attributes[k].setUsage(THREE.DynamicDrawUsage);
  }
  add(x, y, z, r, cr, cg, cb, day) {
    if (this.n >= this.N) return;
    const i = this.n++ * 4;
    this.P[i] = x;
    this.P[i + 1] = y;
    this.P[i + 2] = z;
    this.P[i + 3] = r;
    this.K[i] = cr;
    this.K[i + 1] = cg;
    this.K[i + 2] = cb;
    this.K[i + 3] = day;
  }
  lie(x, y, z, fx, fz, w, k) {
    if (this.pn >= 96) return;
    const i = this.pn * 4,
      j = this.pn++ * 2,
      l = hypot(fx, fz) || 1;
    this.pP[i] = x;
    this.pP[i + 1] = y;
    this.pP[i + 2] = z;
    this.pP[i + 3] = w;
    this.pK[i] = k;
    this.pK[i + 1] = k * 0.94;
    this.pK[i + 2] = k * 0.82;
    this.pK[i + 3] = 0;
    this.pD[j] = fx / l;
    this.pD[j + 1] = fz / l;
  }
  flush() {
    const up = (g, n) => {
      g.instanceCount = n;
      for (const k of ['aP', 'aK', 'aD']) g.attributes[k].needsUpdate = true;
    };
    this.mesh.visible = this.n > 0;
    if (this.n) up(this.g, this.n);
    this.pool.visible = this.pn > 0 && G.uLamp.value > 0.01;
    if (this.pool.visible) up(this.pg, this.pn);
    this.n = this.pn = 0;
  }
}
/** wing tip [x left, y, z], tail [y, z], landing light at the wing root [x, y, z], beacon on the back [y, z], from the drawings in src/props/aircraft.js */
const LAMPS = {
  nb: [17.95, 5, -3.2, 4.4, -20.9, 2.4, 2.9, 7.6, 5.8, 1],
  nl: [17.95, 5, -3.2, 4.4, -24, 2.4, 2.9, 7.6, 5.8, 1],
  wb: [30.1, 7.8, -5, 6.2, -33.5, 3.4, 4.2, 13.6, 8.3, 2],
  wl: [32.3, 8, -5.4, 6.4, -38.1, 3.6, 4.4, 15.2, 8.8, 2],
  jb: [32.1, 9, -9, 6.6, -37.7, 3.8, 4.5, 14.8, 9.1, -4],
  tp: [13.4, 4.2, 0.4, 7.4, -14.9, 1.6, 2, 5, 3.9, -4],
  bj: [9.9, 2.6, -4.6, 6.4, -10.2, 1.2, 1.6, 4.6, 3.2, 0],
  he: [1.6, 1.2, 0.6, 2.6, -9, 0.4, 0.7, 2.6, 3.3, -2],
};

/** Height of the helipad of src/landmarks/sakaya_sky.js above its base. */
const ROOF = 229.6;
/** Route of a helicopter: legs between pads, each with a lift, a flight along a smooth curve and a set-down. */
class Tour {
  constructor(legs, wait) {
    this.legs = [];
    let t = 0;
    for (const L of legs) {
      const c = new THREE.CatmullRomCurve3(
          L.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
          false,
          'centripetal',
        ),
        n = Math.ceil(c.getLength() / 45),
        P = c.getSpacedPoints(n),
        D = [0];
      for (let i = 1; i <= n; i++) D.push(D[i - 1] + P[i].distanceTo(P[i - 1]));
      const len = D[n],
        V = 58,
        a = 1.3,
        ta = V / a,
        sa = (V * ta) / 2,
        cruise = max(0, (len - 2 * sa) / V),
        T = 2 * ta + cruise;
      this.legs.push({ P, D, n, len, V, a, ta, sa, cruise, T, t0: t, wait, lift: 9 });
      t += wait + 9 + T + 9;
    }
    this.period = t;
    this.legs.forEach((l, i) => {
      const q = this.legs[(i + this.legs.length - 1) % this.legs.length],
        y = (A0, B0) => atan2(B0.x - A0.x, B0.z - A0.z);
      l.y0 = y(q.P[q.n - 2], q.P[q.n]);
      l.y1 = y(l.P[0], l.P[2]);
    });
  }
  /** o: x, y, z, yaw, pitch, roll, rotor 0..1, air */
  at(t, o) {
    t = mod(t, this.period);
    let l = this.legs[this.legs.length - 1];
    for (const q of this.legs) if (t >= q.t0) l = q;
    let x = t - l.t0;
    const p0 = l.P[0],
      H = 16;
    o.pitch = o.roll = 0;
    o.air = 0;
    if (x < l.wait + l.lift) {
      const k = smooth((x - l.wait) / l.lift),
        d = atan2(sin(l.y1 - l.y0), cos(l.y1 - l.y0));
      o.x = p0.x;
      o.z = p0.z;
      o.y = p0.y - H * (1 - k);
      o.yaw = l.y0 + d * smooth((x - l.wait - 2) / (l.lift - 2));
      o.rotor = max(smooth((14 - x) / 10), smooth((x - l.wait + 22) / 14));
      o.air = x > l.wait ? 1 : 0;
      return o;
    }
    x -= l.wait + l.lift;
    o.rotor = 1;
    o.air = 1;
    if (x > l.T) {
      const e = l.P[l.n];
      o.x = e.x;
      o.z = e.z;
      o.y = e.y - H * smooth((x - l.T) / 9);
      const a = l.P[l.n - 2];
      o.yaw = atan2(e.x - a.x, e.z - a.z);
      return o;
    }
    const s =
        x < l.ta ? (l.a * x * x) / 2 : x > l.T - l.ta ? l.len - (l.a * (l.T - x) ** 2) / 2 : l.sa + (x - l.ta) * l.V,
      f = clamp((s / l.len) * l.n, 0, l.n - 0.001),
      i = floor(f),
      k = f - i,
      a = l.P[i],
      b = l.P[i + 1];
    o.x = a.x + (b.x - a.x) * k;
    o.y = a.y + (b.y - a.y) * k;
    o.z = a.z + (b.z - a.z) * k;
    const h = (j) => {
        const u = l.P[max(0, j - 1)],
          v = l.P[min(l.n, j + 1)];
        return atan2(v.x - u.x, v.z - u.z);
      },
      h0 = h(i),
      dh = atan2(sin(h(i + 1) - h0), cos(h(i + 1) - h0));
    o.yaw = h0 + dh * k;
    const v = min(l.V, l.a * min(x, l.T - x));
    o.roll = clamp((-dh / 45) * v * v * 0.08, -0.4, 0.4);
    o.pitch =
      -0.05 * (v / l.V) -
      0.1 * smooth(x / 6) * (1 - smooth((x - l.ta + 8) / 8)) +
      0.11 * smooth((x - l.T + l.ta) / 8) * (1 - smooth((x - l.T + 8) / 8));
    return o;
  }
}
/** White trails of airliners that pass eleven kilometres above the city. */
class Contrails {
  constructor(group) {
    const n = 40,
      v = [],
      ix = [];
    for (let i = 0; i <= n; i++) {
      v.push(-1, i / n, 0, 1, i / n, 0);
      if (i < n) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.setIndex(ix);
    this.items = [];
    for (let k = 0; k < 3; k++) {
      const u = { uA: { value: new THREE.Vector4() }, uB: { value: new THREE.Vector4() } },
        m = new THREE.Mesh(
          g,
          additive(
            /* glsl */ `${UNIFORMS} uniform vec4 uA,uB; out vec2 vQ; out float vS; void main(){ float s=position.y*uB.z; vec3 p=uA.xyz-vec3(uB.x,0.,uB.y)*(s+70.); float w=8.+s*.005; vS=s; vQ=vec2(position.x,position.y); p+=vec3(uB.y,0.,-uB.x)*position.x*w; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
            /* glsl */ `${FRAG_HEAD} uniform vec4 uA,uB; in vec2 vQ; in float vS; void main(){ float x=abs(vQ.x), two=mix(smoothstep(.95,.62,x)*smoothstep(.12,.34,x),smoothstep(1.,.2,x),smoothstep(300.,2600.,vS)), n=.82+.18*sin(vS*.013+uA.w*7.)*sin(vS*.0041+uA.w), f=pow(max(0.,1.-vQ.y),1.25)*smoothstep(0.,60.,vS); /* max: at the edge of the last piece vQ.y passes 1, the power of a negative number is no number and came out as a black dash */ vec3 c=mix(vec3(.62,.70,.80),vec3(.055,.065,.10),uNight); oColor=vec4(c*two*n*f*uB.w,0.); oNormal=vec4(0.); }`,
            u,
          ),
          5,
        );
      m.frustumCulled = false;
      m.renderOrder = 3;
      m.visible = false;
      m.name = 'aircraft:contrail';
      group.add(m);
      this.items.push({ m, u });
    }
  }
  update(t, org, put) {
    const EV = 210,
      V = 232,
      R = 62000;
    for (const q of this.items) q.m.visible = false;
    for (let k = floor(t / EV), i = 0; i < 3; i++, k--) {
      const h = hashN(k, 77),
        r = (n) => (hashN(k, 131 + n) >>> 8) / 16777216;
      if (h % 4 === 0) continue;
      const s = (t - k * EV) * V - R,
        a = r(1) * 2 * PI,
        dx = sin(a),
        dz = cos(a),
        off = (r(2) - 0.5) * 30000,
        y = 9800 + r(3) * 1500,
        x = dx * s + dz * off,
        z = dz * s - dx * off;
      if (s > R) continue;
      const q = this.items[i];
      q.u.uA.value.set(x - org.x, y - org.y, z - org.z, r(4));
      q.u.uB.value.set(dx, dz, 9000 + r(5) * 16000, 1.25);
      q.m.visible = true;
      put(['ac_wl_ch', 'ac_jb_sk', 'ac_wb_ho', 'ac_wb_mo'][h % 4], x, y, z, dx, dz);
    }
  }
}
/** Buildings and parked aircraft of the airfield where the tile engine shows nothing: the lod 2 shapes in one mesh whose index list is written anew when cells come and go. */
class FarField {
  constructor(app, mat) {
    this.count = new Map();
    this.items = [];
    const mb = new MeshBuilder(65536),
      parts = [];
    for (const [key, c] of airfield())
      for (const o of c.things || []) {
        const n0 = mb.ni;
        mb.push().rotateY(A.YAW);
        if (o.k === 'site' && !['radar', 'met', 'training'].includes(o.b.kind)) {
          mb.push().translate(o.b.u, 0, o.b.v).rotateY(atan2(o.b.f[0], o.b.f[1]));
          buildSite(mb, o.b, 2, new Rng(o.b.seed * 7919 + 5));
          mb.pop();
        } else if (o.k === 'mast') mb.use(0xe3e8ec, 0).cbox(o.u, o.y, o.v, 0.6, o.h, 0.6, 'xXzZ');
        mb.pop();
        if (mb.ni > n0) parts.push({ key, i0: n0, n: mb.ni - n0 });
      }
    const f = mb.finish(),
      g = toGeometry(f);
    this.src = Uint32Array.from(g.index.array);
    this.parts = parts;
    this.idx = new Uint32Array(this.src.length);
    g.setIndex(new THREE.BufferAttribute(this.idx, 1));
    this.g = g;
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.position.set(O0[0], TOP, O0[1]);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'aircraft:airfield-far';
    app.scene.add(this.mesh);
    this.dirty = true;
    app.tiles?.onCell((ev, c) => {
      const x = c.tx * 2,
        z = c.tz * 2,
        d = ev === 'show' ? 1 : -1,
        on = (i, j) => {
          const k = i + 1000 * j;
          this.count.set(k, (this.count.get(k) || 0) + d);
          this.dirty = true;
        };
      if (c.lod === 2 || c.q === undefined || c.q < 0)
        for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) on(x + i, z + j);
      else on(x + (c.q & 1), z + (c.q >> 1));
    });
  }
  update() {
    if (!this.dirty) return;
    this.dirty = false;
    let n = 0;
    for (const p of this.parts) {
      if ((this.count.get(p.key) || 0) > 0) continue;
      this.idx.set(this.src.subarray(p.i0, p.i0 + p.n), n);
      n += p.n;
    }
    this.g.index.needsUpdate = true;
    this.g.setDrawRange(0, n);
    this.mesh.visible = n > 0;
  }
}

const W = (u, v, y) => {
  const p = A.wv(u, v);
  return [p[0], y, p[1]];
};
function tours() {
  const T = TOP + 16,
    p0 = W(930, -405, T),
    p1 = W(985, -405, T),
    sky = [-9360, 4660, 0.6],
    c = cos(sky[2]),
    s = sin(sky[2]),
    roof = [sky[0] - 20 * c - 21.5 * s, 0, sky[1] + 20 * s - 21.5 * c];
  return (roofY) => {
    roof[1] = roofY + 16;
    const out = [W(1300, -430, 60), W(2300, -520, 150), W(2900, -1500, 190), W(2300, -3000, 260)],
      home = [W(2600, -3100, 260), W(3100, -1700, 190), W(2500, -560, 130), W(1400, -430, 50)];
    return [
      new Tour(
        [
          [p0, ...out, [3200, 420, 13200], [-1500, 440, 10300], [-6500, 430, 7300], [-8900, roof[1] + 60, 5250], roof],
          [
            roof,
            [-9700, roof[1] + 50, 4300],
            [-10300, 430, 5600],
            [-6200, 440, 8300],
            [-900, 420, 11300],
            [4300, 320, 13700],
            ...home,
            p0,
          ],
        ],
        75,
      ),
      new Tour(
        [
          [
            p1,
            ...out,
            [2600, 300, 13900],
            [-2600, 260, 13100],
            [-5100, 250, 12700],
            [-5200, 270, 11500],
            [-3700, 330, 9300],
            [-3300, 420, 7300],
            [-2300, 430, 6700],
            [-1500, 430, 7600],
            [1800, 380, 9800],
            [5200, 330, 12800],
            ...home,
            p1,
          ],
        ],
        95,
      ),
    ];
  };
}

export async function create(app) {
  const group = new THREE.Group(),
    org = new THREE.Vector3(1e9, 0, 0),
    mat = app.materials.city,
    F = flights(),
    fleets = new Map(),
    queue = [],
    cam = app.camera.position;
  group.name = 'aircraft';
  app.scene.add(group);
  const lights = new Lights(group),
    trails = new Contrails(group),
    afar = new FarPlanes(group),
    far = new FarField(app, mat);
  const sakaya = app.landmarks?.items?.find?.((q) => (q.l?.id || q.id) === 'sakaya_sky'),
    mk = tours();
  let H = mk((sakaya?.l?.y ?? sakaya?.y ?? 23.67) + ROOF + 0.05).map((tour, i) => ({
    tour,
    prop: i ? 'ac_he_b' : 'ac_he_r',
    off: i * 137 + 40,
  }));
  const get = (id, lod) => {
      const k = id + lod;
      let f = fleets.get(k);
      if (f === undefined) {
        fleets.set(k, null);
        queue.push([id, lod, k]);
        f = null;
      }
      return f;
    },
    need = (id, lod) => get(id, lod) || get(id, 2) || get(id, 1);
  for (const id of new Set([
    ...F.map((f) => f.prop),
    ...F.map((f) => 'gear_' + f.type),
    'ac_he_r',
    'ac_he_b',
    'heli_rotor',
    'airport_pushback',
    'ac_wl_ch',
    'ac_jb_sk',
    'ac_wb_ho',
    'ac_wb_mo',
  ]))
    for (const l of [2, 1, 0]) get(id, l);
  const o = {},
    M = new Float32Array(16),
    R = new Float32Array(16),
    cur = F.map((f) => ({ f, x: 0, y: 0, z: 0, yaw: 0, w: 0, s: 0 }));
  let turn = 0,
    sc = 1;
  /** Matrix M from position, forward vector on the ground, pitch and roll (positive: to the right). */
  const pose = (x, y, z, fx, fz, pitch, roll) => {
    const cp = cos(pitch),
      sp = sin(pitch),
      cr = cos(roll),
      sr = sin(roll),
      Fx = fx * cp,
      Fz = fz * cp,
      Lx = fz,
      Lz = -fx,
      Ux = -fx * sp,
      Uy = cp,
      Uz = -fz * sp;
    M[0] = Lx * cr + Ux * sr;
    M[1] = Uy * sr;
    M[2] = Lz * cr + Uz * sr;
    M[4] = Ux * cr - Lx * sr;
    M[5] = Uy * cr;
    M[6] = Uz * cr - Lz * sr;
    M[8] = Fx;
    M[9] = sp;
    M[10] = Fz;
    M[12] = x - org.x;
    M[13] = y - org.y;
    M[14] = z - org.z;
    M[15] = 1;
  };
  const lp = (x, y, z, r, a, b, c, d) =>
      lights.add(
        M[0] * x + M[4] * y + M[8] * z + M[12],
        M[1] * x + M[5] * y + M[9] * z + M[13],
        M[2] * x + M[6] * y + M[10] * z + M[14],
        r,
        a,
        b,
        c,
        d,
      ),
    lodOf = (d) => (d < FAR[0] * sc ? 0 : d < FAR[1] * sc ? 1 : 2);
  /** Navigation lights, strobes, beacon and landing lights at the matrix M. land 0..1 */
  const lamps = (type, d, t, seed, land, strobe, fx, fz) => {
    const q = LAMPS[type];
    if (!q || d > 22000) return;
    const near = d < 9000,
      z = type === 'he' ? 0.4 : 1;
    if (near) {
      lp(q[0], q[1], q[2], 0.9 * z, 1.5, 0.12, 0.08, 0.1);
      lp(-q[0], q[1], q[2], 0.9 * z, 0.1, 1.4, 0.35, 0.1);
      lp(0, q[3], q[4], 0.8 * z, 1.1, 1.1, 1.05, 0.05);
    }
    const x = mod(t + seed * 0.37, 1.25);
    if (strobe && (x < 0.07 || (x > 0.16 && x < 0.23)))
      for (const s of [1, -1]) lp(s * q[0], q[1] + 0.1, q[2], 2.6 * z, 2.6, 2.7, 3, 0.55);
    if (mod(t + seed * 0.53, 1.1) < 0.16) lp(0, q[8], q[9], 1.8 * z, 2.6, 0.2, 0.12, 0.4);
    if (land > 0) {
      const k = (-(M[12] + org.x - cam.x) * fx - (M[14] + org.z - cam.z) * fz) / max(1, d),
        g = max(0.05, k) ** 3 * land;
      if (g > 0.01) for (const s of [1, -1]) lp(s * q[5], q[6], q[7], 3.6 * z, 3.4 * g, 3.2 * g, 2.8 * g, 0.5);
    }
  };
  const list = () => [
    ...cur
      .filter((c) => c.s)
      .map((c) => ({
        id: c.f.stand.id,
        prop: c.f.prop,
        type: c.f.type,
        x: c.x,
        y: c.y,
        z: c.z,
        yaw: c.yaw,
        speed: c.w,
        state: c.s,
      })),
    ...H.map((h) => ({ id: h.prop, prop: h.prop, type: 'he', x: h.x, y: h.y, z: h.z, yaw: h.yaw, speed: 0, state: 4 })),
  ];
  const errors = [];
  return {
    errors,
    list,
    flights: F,
    pending: () => queue.length,
    update(dt, time) {
      const t = Number.isFinite(time) ? time : 0;
      sc = clamp(app.tiles?.scale || 1, 0.4, 2.5);
      for (let i = 0; i < 2 && queue.length; i++) {
        const [id, l, k] = queue.shift();
        try {
          fleets.set(k, new Fleet(id, l, mat, group));
        } catch (e) {
          errors.push(`${id}: ${e.message}`);
        }
      }
      if (Math.abs(cam.x - org.x) > 600 || Math.abs(cam.z - org.z) > 600 || Math.abs(cam.y - org.y) > 600) {
        org.set(Math.round(cam.x / 256) * 256, Math.round(cam.y / 256) * 256, Math.round(cam.z / 256) * 256);
        group.position.copy(org);
      }
      for (let i = 0; i < F.length; i++) {
        const f = F[i],
          q = cur[i],
          s = locate(f, t, o);
        q.s = s;
        if (!s) continue;
        const T = A.TYPES[f.type],
          cu = cos(o.psi),
          su = sin(o.psi),
          u = o.u - cu * T.ng,
          v = o.v - su * T.ng,
          x = O0[0] + u * C + v * S,
          z = O0[1] - u * S + v * C,
          y = TOP + o.y,
          fx = cu * C + su * S,
          fz = su * C - cu * S;
        q.x = x;
        q.y = y;
        q.z = z;
        q.yaw = atan2(fx, fz);
        q.w = o.w;
        const d = hypot(x - cam.x, y - cam.y, z - cam.z);
        if (d > FAR[2]) continue;
        const lod = lodOf(d * (40 / T.len));
        pose(x, y, z, fx, fz, o.pitch, o.roll);
        if (d > FAR_FROM) afar.put(M, T.len);
        else need(f.prop, lod)?.put(M);
        const up = s === 3 ? smooth((o.y - 14) / 45) : s === 1 ? smooth((o.y - 420) / 40) : 0;
        if (up < 1 && d < FAR_FROM) {
          if (up > 0) {
            const k = -up * T.h * 0.16;
            M[12] -= M[4] * k;
            M[13] -= M[5] * k;
            M[14] -= M[6] * k;
          }
          need('gear_' + f.type, lod)?.put(M);
          if (up > 0) pose(x, y, z, fx, fz, o.pitch, o.roll);
        }
        const air = o.y > 0.4 || o.w > 26;
        if (s !== 2)
          lamps(
            f.type,
            d,
            t,
            i,
            s === 1
              ? smooth((1500 - o.y) / 500) * (o.w > 3 ? 1 : 0.35)
              : air
                ? 1 - smooth((o.y - 900) / 500)
                : o.u < -1880 && o.w < 12
                  ? 0.8
                  : 0.4,
            air,
            fx,
            fz,
          );
        if (s !== 2 && o.y < 26 && o.w > 0.4 && d < 5000) {
          const l = T.nose + 30;
          lights.lie(x + fx * l - org.x, TOP + 0.24 - org.y, z + fz * l - org.z, fx, fz, 13, 0.55 * (1 - o.y / 28));
        }
        if (s !== 1 && d < 2500) {
          const w = (q.f.pushed ??= pushed(f)),
            k = mod(t - f.td - f.spanD[0], f.T),
            end = w.end - f.spanD[0];
          if (s === 2 ? f.T - mod(t - f.td - f.spanD[0], f.T) < 45 : k < end + 24) {
            const e = s === 2 ? 0 : max(0, k - end),
              l = T.ng + 5.6 + (e < 9 ? e * e * 0.09 : 7.29 + (e - 9) * 1.62),
              ty = need('airport_pushback', lodOf(d));
            if (ty) {
              pose(x + fx * l, TOP, z + fz * l, e > 0.01 ? fx : -fx, e > 0.01 ? fz : -fz, 0, 0);
              ty.put(M);
            }
          }
        }
      }
      turn += min(0.1, dt || 0) * 31;
      for (const h of H) {
        h.tour.at(t + h.off, o);
        h.x = o.x;
        h.y = o.y;
        h.z = o.z;
        h.yaw = o.yaw;
        const d = hypot(o.x - cam.x, o.y - cam.y, o.z - cam.z);
        if (d > 9000) continue;
        const fx = sin(o.yaw),
          fz = cos(o.yaw),
          l = lodOf(d * 2.4);
        pose(o.x, o.y, o.z, fx, fz, o.pitch, o.roll);
        need(h.prop, l)?.put(M);
        const a = (h.a = (h.a || 0) + min(0.1, dt || 0) * 31 * o.rotor),
          ca = cos(a),
          sa = sin(a);
        lamps('he', d, t, h.off, o.air ? 0.8 : 0, o.air, fx, fz);
        for (let k = 0; k < 3; k++) {
          R[k] = M[k] * ca - M[8 + k] * sa;
          R[4 + k] = M[4 + k];
          R[8 + k] = M[k] * sa + M[8 + k] * ca;
          R[12 + k] = M[12 + k] + M[4 + k] * 3.4;
        }
        R[3] = R[7] = R[11] = 0;
        R[15] = 1;
        need('heli_rotor', l)?.put(R);
      }
      trails.update(t, org, (id, x, y, z, fx, fz) => {
        pose(x, y, z, fx, fz, 0.02, 0);
        if (hypot(x - cam.x, y - cam.y, z - cam.z) > FAR_FROM) afar.put(M, 66);
        else fleets.get(id + 2)?.put(M);
      });
      afar.flush();
      for (const f of fleets.values()) f?.flush();
      lights.flush();
      far.update();
    },
  };
}
/** Clock of the departure track at the end of the pushback. */
function pushed(f) {
  const r = f.D,
    W7 = 7;
  let end = r[0];
  for (let i = W7; i < r.length; i += W7) {
    const du = r[i + 1] - r[i + 1 - W7],
      dv = r[i + 2] - r[i + 2 - W7];
    if (hypot(du, dv) < 1e-4) continue;
    if (du * cos(r[i + 4]) + dv * sin(r[i + 4]) > 0) break;
    end = r[i];
  }
  return { end };
}
