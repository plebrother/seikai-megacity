// Trains on every line of rail.json. The timetable lives in core/railops.js, the cars in src/props/trains.js.
//   app.trains.net                     the timetable network (lines, trains, stations)
//   app.trains.list(kind | lineId)     snapshot of all trains: { id, line, zh, kind, color, fast, to, cars, len, x, y, z, yaw, speed (m/s),
//                                      dir, s, state: 'run' | 'dwell' | 'turn', at, next, left (s), underground }
//   app.trains.near(x, z, r, n)        the nearest trains within r metres, nearest first, with d = distance
//   app.trains.info(id)                the same record for one train
//   app.trains.follow(id, mode)        ride along: 'chase' | 'cab' | 'side' | 'track' (trains.ride.js). follow(null) ends it
//   app.trains.departures(name, n)     departure board of a station
//   app.trains.crossing(x, z)          seconds until a train reaches the level crossing at this place, 0 while it passes, Infinity when none
//                                      comes within 45 s. crossing(line, x, z) looks at one line only
//   app.trains.underground = true      also draw trains inside tunnels (the city view leaves them out)
// Every car type is one InstancedMesh per level: lod 0 to 420 m, lod 1 to 6 km, then boxes to 12 km that are refreshed in turns.
// All matrices are relative to an origin near the camera, so nothing trembles far away from the middle of the map.
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { buildProp } from '../engine/props.js';
import { makeCityMaterial, toGeometry } from '../materials/city.js';
import { UNIFORMS, FUNCS } from '../materials/common.glsl.js';
import { MeshBuilder } from '../../core/meshbuilder.js';
import { M } from '../../core/matids.js';
import {
  buildNetwork,
  position,
  carPose,
  platformSide,
  departures,
  headsign,
  lateral,
  crossovers,
  arcAt,
  approach,
  railLift,
} from '../../core/railops.js';
import { props } from '../props/trains.js';
import { FLAG } from '../props/trains.kit.js';
import { Ride } from './trains.ride.js';
import { turnout, turnoutOrigin } from './trains.turnouts.js';
import { StreetLift } from './trains.street.js';

const LOD0 = 420,
  NEAR = 6000,
  FAR = 12000,
  SHADOW = 1300,
  SWITCH = 520,
  TURNS = 8,
  SHIFT = 1500;
const CROSS = 22; // metres from the axis of a line within which a level crossing belongs to it (parallel lines share one)
const INSIDE = 24; // a car is left out when it is completely this deep in a tunnel (portals are modelled 26 m deep)

/** Door leaves, lamps and lit windows are moved and switched in the vertex shader from the flags of trains.kit.js. aTrain = (door left, door right, lead, id). */
const PATCH = /* glsl */ `
in vec4 aTrain; uniform float uTrainNight;
bool trainFlag(){ return aMat.x<39.5&&aMat.z>.5; }
bool trainGlass(){ return trainFlag()&&(aMat.z==${FLAG.WINDOW}.||aMat.z>=${FLAG.DOOR_GLASS}.)&&uTrainNight>.3; }
float trainLamp(){ float c=aMat.z; return c==1.||c==4.?step(.5,aTrain.z):step(.5,-aTrain.z); }
vec3 trainPos(){ vec3 p=position; if(trainFlag()&&aMat.z>=${FLAG.DOOR}.){ float k=mod(aMat.z-${FLAG.DOOR}.,4.); p.z+=(mod(k,2.)<.5?1.:-1.)*(k<1.5?aTrain.x:aTrain.y)*aMat.y*.01; } return p; }
vec4 trainMat(){ vec4 m=aMat; if(!trainFlag()) return m; if(m.z<4.5){ m.x=trainLamp()>.5?${M.EMISSIVE}.:0.; m.y=240.; } else if(m.z!=${FLAG.SIGN}.) m.y=0.; if(trainGlass()) m.x=${M.EMISSIVE}.; m.z=0.; return m; }
vec4 trainCol(){ vec4 c=aCol; if(trainFlag()&&aMat.z<4.5&&trainLamp()<.5) c.rgb=aMat.z==1.||aMat.z==3.?vec3(.80,.84,.87):vec3(.56,.20,.22); if(trainGlass()) c.rgb=vec3(1.,.87,.62)*(.80+.12*fract(aTrain.w*7.31+floor(position.z*.6)*.37)); return c; }
#define position trainPos()
#define aMat trainMat()
#define aCol trainCol()
`;
export function trainMaterial() {
  const m = makeCityMaterial(),
    v = m.vertexShader,
    i = v.lastIndexOf('void main');
  m.vertexShader = (v.slice(0, i) + PATCH + v.slice(i)).replace(
    /vIns\s*=\s*fract\([^;]*instanceMatrix[^;]*;/,
    'vIns=fract(aTrain.w);',
  ); // the outline id must not change while the car moves
  m.uniforms.uTrainNight = G.uNight;
  return m;
}
/** Soft light spots in front of the lamps: additive, never written to depth, at least a few pixels wide. */
function haloMaterial() {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    uniforms: { ...G },
    vertexShader: `${UNIFORMS}in vec4 aHalo; out vec2 vQ; out vec3 vC; out vec3 vVP; void main(){ vec4 c=viewMatrix*modelMatrix*vec4(instanceMatrix[3].xyz,1.); vec3 n=normalize(mat3(viewMatrix*modelMatrix)*instanceMatrix[2].xyz); float f=clamp(dot(n,-normalize(c.xyz))*1.6+.1,0.,1.)*uLamp; float px=2.*-c.z/(projectionMatrix[1][1]*uRes.y); float r=max(aHalo.w,2.2*px); vC=aHalo.rgb*f*mix(1.,.35,step(aHalo.w,2.*px)); vQ=position.xy; c.xy+=position.xy*r; c.xyz-=normalize(c.xyz)*min(.6,-c.z*.2); vVP=c.xyz; gl_Position=f>.01?projectionMatrix*c:vec4(2.,2.,2.,1.); }`,
    fragmentShader: `precision highp float; layout(location=0) out vec4 oColor; layout(location=1) out vec4 oNormal; ${UNIFORMS}${FUNCS} in vec2 vQ; in vec3 vC; in vec3 vVP; void main(){ float d=length(vQ); if(d>1.) discard; float a=pow(1.-d,2.6)*.9+smoothstep(.22,.06,d)*.6; oColor=vec4(vC*a*exp(-length(vVP)/uHazeDist),0.); oNormal=vec4(0.); }`,
  });
}

/** Middle of the left lamp of a kind (FLAG.HEAD or TAIL) in a car mesh: [x, y, z], x = 0 for a single lamp in the middle, null without lamps. */
function lampAt({ pos, mat }, flag) {
  const l = [];
  for (let i = 0; i < pos.length / 3; i++)
    if (mat[i * 4] < 40 && mat[i * 4 + 2] === flag && pos[i * 3] > 0.02) l.push(i);
  if (!l.length) return null;
  const x = l.reduce((a, i) => a + pos[i * 3], 0) / l.length;
  return [
    x < 0.3 ? 0 : x,
    l.reduce((a, i) => a + pos[i * 3 + 1], 0) / l.length,
    Math.max(...l.map((i) => pos[i * 3 + 2])),
  ];
}
/** All cars of one type on one level of detail. */
export class CarMesh {
  constructor(id, lod, mat, group) {
    const f = buildProp(props['train_' + id], 'train_' + id, lod);
    Object.assign(this, {
      n: 0,
      shadow: 0,
      group,
      mat,
      id,
      lod,
      geo: f ? toGeometry(f) : null,
      lamps: f ? [lampAt(f, FLAG.HEAD), lampAt(f, FLAG.TAIL)] : null,
    });
    this.alloc(16);
  }
  alloc(cap) {
    if (!this.geo) return;
    const o = this.mesh,
      m = new THREE.InstancedMesh(this.geo, this.mat, cap),
      a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    a.setUsage(THREE.DynamicDrawUsage);
    if (o) {
      m.instanceMatrix.array.set(o.instanceMatrix.array);
      a.array.set(this.geo.attributes.aTrain.array);
      this.group.remove(o);
      this.geo = this.geo.clone();
      m.geometry = this.geo;
      o.geometry.dispose();
      o.dispose();
    }
    this.geo.setAttribute('aTrain', a);
    this.cap = cap;
    this.mesh = m;
    this.X = m.instanceMatrix.array;
    this.T = a.array;
    m.frustumCulled = false;
    m.count = 0;
    m.visible = false;
    m.name = `train:${this.id}:${this.lod}`;
    m.layers.enable(1);
    this.group.add(m);
    m.onBeforeRender = (r, s, cam) => {
      m.count = cam.isOrthographicCamera ? this.shadow : this.n;
    }; // nearest cars come first: only those cast shadows
  }
  /** Writes the next instance: position relative to the origin, forward vector (unit), the four values of aTrain. */
  put(x, y, z, fx, fy, fz, a, b, c, d) {
    if (!this.geo) return;
    if (this.n >= this.cap) this.alloc(this.cap * 2);
    const X = this.X,
      T = this.T,
      k = this.n * 16,
      j = this.n * 4,
      l = 1 / Math.sqrt(fx * fx + fz * fz),
      sx = fz * l,
      sz = -fx * l;
    this.n++;
    X[k] = sx;
    X[k + 2] = sz;
    X[k + 4] = fy * sz;
    X[k + 5] = fz * sx - fx * sz;
    X[k + 6] = -fy * sx;
    X[k + 8] = fx;
    X[k + 9] = fy;
    X[k + 10] = fz;
    X[k + 12] = x;
    X[k + 13] = y;
    X[k + 14] = z;
    X[k + 15] = 1;
    T[j] = a;
    T[j + 1] = b;
    T[j + 2] = c;
    T[j + 3] = d;
  }
  flush() {
    const m = this.mesh;
    if (!m) return;
    m.visible = this.n > 0;
    if (!this.n) return;
    const a = m.instanceMatrix,
      b = this.geo.attributes.aTrain;
    m.count = this.n;
    a.clearUpdateRanges();
    a.addUpdateRange(0, this.n * 16);
    a.needsUpdate = true;
    b.clearUpdateRanges();
    b.addUpdateRange(0, this.n * 4);
    b.needsUpdate = true;
  }
}
const WAGON = {
  loco: 0x3f6fb4,
  tank: 0xdfe5e8,
  hopper: 0x8a6f62,
  cont_a: 0x5b8fd0,
  cont_b: 0xc8553f,
  cont_c: 0x4fa27c,
};
/** Colour of a car seen from more than 6 km. */
function farColor(op, id) {
  const c = new THREE.Color().setHex(WAGON[id] ?? op.color, THREE.LinearSRGBColorSpace);
  return WAGON[id] ? c : c.lerp(new THREE.Color(1, 1, 1), op.kind === 'hsr' || op.kind === 'monorail' ? 0.65 : 0.38);
}
/** Tunnel parts of a line as arc ranges. */
function tunnels(P) {
  const r = [];
  for (let i = 0; i < P.n - 1; i++)
    if (P.st[i] === 'T') {
      const l = r[r.length - 1];
      if (l && l[1] === P.S[i]) l[1] = P.S[i + 1];
      else r.push([P.S[i], P.S[i + 1]]);
    }
  return r;
}

export async function create(app) {
  let rail = null;
  try {
    rail = await app.json('rail.json');
  } catch (e) {
    console.warn('[trains] no rail.json', e.message);
  }
  const net = buildNetwork(rail);
  for (const e of net.errors) console.warn('[trains]', e);
  return new Trains(app, net);
}

export class Trains {
  constructor(app, net) {
    this.app = app;
    this.net = net;
    this.underground = false;
    this.visible = true;
    this.time = app.time || 0;
    this.turn = 0;
    this.stats = { ms: 0, cars: 0, far: 0, trains: net.trains.length };
    this.group = new THREE.Group();
    this.group.name = 'trains';
    app.scene.add(this.group);
    this.org = new THREE.Vector3(1e9, 0, 0);
    this.mat = trainMaterial();
    for (const op of net.lines.values()) {
      op.tun = tunnels(op.path);
      op.deep = !/[^T]/.test(op.path.st);
    }
    this.street = new StreetLift(
      app,
      [...net.lines.values()].filter((op) => op.kind === 'tram'),
    );
    // far: drawn as boxes (or out of sight) instead of cars; next: the same for the round of far boxes that is being written
    this.T = net.trains.map((tr, i) => ({
      tr,
      op: tr.op,
      o: {},
      x: 0,
      y: 0,
      z: 0,
      d: 1e9,
      r: tr.len / 2 + 12,
      far: false,
      next: false,
      seed: ((i * 0.61803) % 1) * 0.98 + 0.01,
      col: tr.cars.map((c) => farColor(tr.op, c.id)),
    }));
    this.byId = new Map(this.T.map((t) => [t.tr.id, t]));
    this.N = [];
    this.pose = {};
    this.v = new Float64Array(3);
    this.fr = new THREE.Frustum();
    this.pm = new THREE.Matrix4();
    this.sph = new THREE.Sphere();
    this.places = new Map();
    this.makeFar();
    this.makeHalo();
    this.makeSwitches();
    this.ride = new Ride(app);
    this.meshes = new Map();
    this.queue = [];
    const seen = new Set();
    for (const t of this.T)
      if (!t.op.deep)
        for (const c of t.tr.cars)
          if (!seen.has(c.id)) {
            seen.add(c.id);
            this.queue.push([c.id, 1], [c.id, 0]);
          }
    this.queue.sort((a, b) => b[1] - a[1]);
  }
  /** 6 to 12 km: a car is a few pixels long, one box with a window band is enough. */
  makeFar() {
    const n = this.T.reduce((s, t) => s + (t.op.deep ? 0 : t.tr.cars.length), 0) || 1,
      mb = new MeshBuilder(64),
      w = 1.42;
    mb.use(0xffffff).box(-w, 0.7, -0.485, w, 1.9, 0.485, 'xXzZ');
    mb.use(0x8fb2d6, M.PLAIN, 0, FLAG.WINDOW).box(-w, 1.9, -0.485, w, 2.8, 0.485, 'xXzZ');
    mb.use(0xf2f4f6).box(-w, 2.8, -0.485, w, 3.6, 0.485, 'xXYzZ');
    const g = toGeometry(mb.finish()),
      m = new THREE.InstancedMesh(g, this.mat, n);
    g.setAttribute('aTrain', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4));
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    m.frustumCulled = false;
    m.count = 0;
    m.visible = false;
    m.name = 'train:far';
    this.group.add(m);
    this.box = { m, n: 0, w: -1, X: new Float32Array(n * 16), C: new Float32Array(n * 3) }; // w: instances written in this round, -1 between rounds
  }
  makeHalo() {
    const g = new THREE.PlaneGeometry(2, 2),
      n = 320,
      m = new THREE.InstancedMesh(g, haloMaterial(), n),
      a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    g.setAttribute('aHalo', a);
    m.frustumCulled = false;
    m.renderOrder = 5;
    m.count = 0;
    m.visible = false;
    m.name = 'train:halo';
    this.group.add(m);
    this.halo = { m, a, n: 0, cap: n };
  }
  /** Rails of the crossovers at the terminals, built when the camera comes near. */
  makeSwitches() {
    this.switches = [];
    for (const op of this.net.lines.values())
      if (!op.deep)
        for (const x of crossovers(op)) {
          const o = turnoutOrigin(op, x);
          if (op.path.st[op.path.span((x.s0 + x.s1) / 2)] !== 'T') this.switches.push({ op, x, o, mesh: undefined });
        }
  }
  showSwitches(cam, zoom) {
    let built = false;
    for (const q of this.switches) {
      const near = Math.hypot(q.o[0] - cam.x, q.o[1] - cam.y, q.o[2] - cam.z) < SWITCH / zoom && this.visible;
      if (near && q.mesh === undefined && !built) {
        built = true;
        const f = turnout(q.op, q.x)?.finish();
        q.mesh = null;
        if (f) {
          const m = (q.mesh = new THREE.Mesh(toGeometry(f), this.app.materials.city));
          m.position.set(...q.o);
          m.name = 'train:switch';
          this.app.scene.add(m);
        }
      }
      if (q.mesh) q.mesh.visible = near;
    }
  }
  mesh(id, lod) {
    const k = lod ? id : '0' + id,
      m = this.meshes.get(k);
    if (!m && !this.queue.some((q) => q[0] === id && q[1] === lod)) this.queue.unshift([id, lod]);
    return m;
  }
  buildNext(ms = 3) {
    const t0 = performance.now();
    while (this.queue.length && performance.now() - t0 < ms) {
      const [id, lod] = this.queue.shift(),
        k = lod ? id : '0' + id;
      if (this.meshes.has(k)) continue;
      try {
        this.meshes.set(k, new CarMesh(id, lod, this.mat, this.group));
      } catch (e) {
        console.error(`[trains] ${id}`, e);
        this.meshes.set(k, { put() {}, flush() {}, n: 0, shadow: 0, lamps: null });
      }
    }
  }
  pending() {
    return this.queue.length;
  }
  get following() {
    return this.ride.t;
  }

  update(dt, time) {
    const t0 = performance.now(),
      cam = this.app.camera,
      c = cam.position,
      T = this.T;
    this.time = time;
    this.group.visible = this.visible;
    if (this.queue.length) this.buildNext();
    if (this.ride.t) this.ride.update(dt, time);
    const zoom = Math.tan((cam.fov * Math.PI) / 360) / 0.4663;
    this.turn = (this.turn + 1) % TURNS;
    if (this.turn === 0) this.showSwitches(c, zoom);
    if (!this.visible) return;
    if (Math.abs(c.x - this.org.x) > SHIFT || Math.abs(c.z - this.org.z) > SHIFT) this.moveOrigin(c);
    const L0 = LOD0 / zoom,
      LN = NEAR / Math.min(1, zoom),
      ox = this.org.x,
      oz = this.org.z,
      N = this.N,
      p = this.pose,
      ug = this.underground,
      me = this.ride.t;
    let cars = 0,
      casting = true;
    cam.updateMatrixWorld();
    this.fr.setFromProjectionMatrix(
      this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
      cam.coordinateSystem,
      cam.reversedDepth,
    );
    this.sweep(this.turn, 1);
    if (this.turn === TURNS - 1) this.commit(); // before the near trains: a train changes from box to cars within one frame
    N.length = 0;
    for (const t of T) {
      if (t.op.deep ? !ug && t !== me : t.far) continue;
      this.place(t, c);
      if (t.o.state !== 'off' && (!t.op.deep || t.d - t.r < LN)) N.push(t);
    }
    for (let i = 1; i < N.length; i++) {
      const t = N[i];
      let j = i - 1;
      while (j >= 0 && N[j].d > t.d) {
        N[j + 1] = N[j];
        j--;
      }
      N[j + 1] = t;
    } // nearest first; nearly sorted from the last frame
    for (const m of this.meshes.values()) {
      m.n = 0;
      m.shadow = -1;
    }
    const H = this.halo,
      night = G.uLamp.value > 0.05;
    H.n = 0;
    for (const t of N) {
      const { tr, op, o, seed } = t,
        cs = tr.cars,
        last = cs.length - 1;
      if (casting && t.d - t.r > SHADOW) {
        casting = false;
        for (const m of this.meshes.values()) m.shadow = m.n;
      }
      this.sph.center.set(t.x, t.y, t.z);
      this.sph.radius = t.r + (t.d < SHADOW ? 60 : 0);
      if (!this.fr.intersectsSphere(this.sph)) continue;
      const side = o.door > 0 ? platformSide(op, o) : 0,
        dl = side > 0 ? o.door : 0,
        dr = side < 0 ? o.door : 0,
        lead = o.dir * (o.state === 'turn' && o.left < 25 ? -1 : 1),
        all = ug || t === me || !op.tun.length; // the driver changes ends before departure
      for (let i = 0; i <= last; i++) {
        const k = cs[i];
        carPose(op, tr, o, i, p);
        if (!p.on || (!all && this.inTunnel(op, o.s + k.off, k.len / 2))) continue;
        const d = Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z),
          m = this.mesh(k.id, d < L0 ? 0 : 1) || this.meshes.get(k.id),
          f = k.flip ? -1 : 1,
          end = i === 0 || i === last;
        if (!m) continue;
        cars++;
        m.put(
          p.x - ox,
          p.y,
          p.z - oz,
          p.fx * f,
          p.fy * f,
          p.fz * f,
          k.flip ? dr : dl,
          k.flip ? dl : dr,
          end ? lead * f : 0,
          seed,
        );
        if (night && end && d < 3500) {
          if (i === 0) this.spots(p, 1, m.lamps, lead > 0, d);
          if (i === last) this.spots(p, -1, m.lamps, lead < 0, d);
        }
      }
    }
    for (const m of this.meshes.values()) {
      if (m.shadow < 0) m.shadow = m.n;
      m.flush();
    }
    H.m.visible = H.n > 0;
    if (H.n) {
      H.m.count = H.n;
      H.m.instanceMatrix.needsUpdate = true;
      H.a.needsUpdate = true;
    }
    const s = this.stats;
    s.cars = cars;
    s.far = this.box.n;
    s.ms = s.ms * 0.95 + (performance.now() - t0) * 0.05;
  }
  /** Timetable state, centre and camera distance of a train. */
  place(t, c) {
    const b = this.v;
    position(t.op, t.tr, this.time, t.o);
    t.op.path.at(t.o.s, 0, b);
    t.x = b[0];
    t.y = b[1] + 2;
    t.z = b[2];
    t.d = Math.hypot(t.x - c.x, t.y - c.y, t.z - c.z);
  }
  inTunnel(op, s, h) {
    s = op.path.wrap(s);
    for (const q of op.tun) if (s - h > q[0] + INSIDE && s + h < q[1] - INSIDE) return true;
    return false;
  }
  /** Light spots at the front (e = 1) or rear (-1) end of a car pose: one on each lamp, far away one for both. */
  spots(p, e, lamps, white, d) {
    const l = lamps?.[white ? 0 : 1];
    if (!l) return;
    const pair = l[0] && d < 260;
    for (let k = pair ? -1 : 0; k < 2; k += 2) this.spot(p, e, k * l[0], l, white, pair ? 0.55 : 1);
  }
  spot(p, e, x, l, white, size) {
    const H = this.halo;
    if (H.n >= H.cap) return;
    const k = H.n * 16,
      X = H.m.instanceMatrix.array,
      A = H.a.array,
      j = H.n * 4,
      z = e * l[2],
      q = x / Math.sqrt(p.fx * p.fx + p.fz * p.fz);
    H.n++;
    X[k + 8] = p.fx * e;
    X[k + 9] = p.fy * e;
    X[k + 10] = p.fz * e;
    X[k + 12] = p.x + p.fx * z + p.fz * q - this.org.x;
    X[k + 13] = p.y + p.fy * z + l[1];
    X[k + 14] = p.z + p.fz * z - p.fx * q - this.org.z;
    X[k + 15] = 1;
    A[j] = white ? 1 : 0.9;
    A[j + 1] = white ? 0.9 : 0.07;
    A[j + 2] = white ? 0.66 : 0.05;
    A[j + 3] = (white ? 2.6 : 1.3) * size;
  }

  // ---------------------------------------------------------------------------------------- far trains
  /** Writes the boxes of every eighth train into the back buffer. commit() shows a complete round, so each train is drawn in exactly one way. */
  sweep(from, n) {
    const B = this.box,
      cam = this.app.camera,
      c = cam.position,
      zoom = Math.min(1, Math.tan((cam.fov * Math.PI) / 360) / 0.4663),
      p = this.pose,
      T = this.T,
      X = B.X;
    if (from === 0) B.w = 0;
    if (B.w < 0) return;
    for (let i = from; i < T.length; i += n < TURNS ? TURNS : 1) {
      const t = T[i];
      if (t.op.deep) continue;
      this.place(t, c);
      t.next = t.d - t.r > NEAR / zoom;
      if (!t.next || t.d > FAR / zoom || t.o.state === 'off') continue;
      for (let k = 0; k < t.tr.cars.length; k++) {
        carPose(t.op, t.tr, t.o, k, p);
        if (!p.on || p.st === 'T') continue;
        const j = B.w * 16,
          h = B.w * 3,
          L = t.tr.cars[k].len,
          l = 1 / Math.sqrt(p.fx * p.fx + p.fz * p.fz),
          q = t.col[k];
        B.w++;
        X[j] = p.fz * l;
        X[j + 2] = -p.fx * l;
        X[j + 5] = 1;
        X[j + 8] = p.fx * L;
        X[j + 9] = p.fy * L;
        X[j + 10] = p.fz * L;
        X[j + 12] = p.x - this.org.x;
        X[j + 13] = p.y;
        X[j + 14] = p.z - this.org.z;
        X[j + 15] = 1;
        B.C[h] = q.r;
        B.C[h + 1] = q.g;
        B.C[h + 2] = q.b;
      }
    }
  }
  commit() {
    const B = this.box,
      m = B.m;
    if (B.w < 0) return;
    const n = (B.n = m.count = B.w);
    m.visible = n > 0;
    B.w = -1;
    for (const t of this.T) t.far = t.next;
    if (!n) return;
    m.instanceMatrix.array.set(B.X.subarray(0, n * 16));
    m.instanceColor.array.set(B.C.subarray(0, n * 3));
    for (const [a, k] of [
      [m.instanceMatrix, 16],
      [m.instanceColor, 3],
    ]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * k);
      a.needsUpdate = true;
    }
  }
  /** The camera left the surroundings of the origin: short moves shift the far boxes, after a jump everything is sorted again at once. */
  moveOrigin(c) {
    const o = this.org,
      x = Math.round(c.x / 1000) * 1000,
      z = Math.round(c.z / 1000) * 1000,
      dx = o.x - x,
      dz = o.z - z;
    o.set(x, 0, z);
    this.group.position.copy(o);
    if (Math.abs(dx) + Math.abs(dz) > 5000) {
      this.sweep(0, TURNS);
      this.commit();
      return;
    }
    const B = this.box;
    for (const [X, n] of [
      [B.m.instanceMatrix.array, B.n],
      [B.X, Math.max(0, B.w)],
    ])
      for (let i = 0; i < n; i++) {
        X[i * 16 + 12] += dx;
        X[i * 16 + 14] += dz;
      }
    if (B.n) B.m.instanceMatrix.needsUpdate = true;
  }

  // ---------------------------------------------------------------------------------------- queries
  record(t) {
    const { tr, op } = t,
      o = position(op, tr, this.time, {}),
      P = op.path,
      b = [0, 0, 0],
      q = [0, 0, 0],
      r = [0, 0, 0];
    P.at(o.s, lateral(op, o.sv, o.dir, o.s), b);
    P.at(o.s - o.dir * 5, 0, q);
    P.at(o.s + o.dir * 5, 0, r);
    return {
      id: tr.id,
      line: op.id,
      zh: op.zh,
      kind: op.kind,
      color: op.color,
      fast: tr.sv.express[(o.state === 'turn' ? -o.dir : o.dir) + 1],
      to: headsign(op, tr.sv, o.state === 'turn' ? -o.dir : o.dir),
      cars: tr.cars.length,
      len: tr.len,
      x: b[0],
      y: b[1] + railLift(op, o.s),
      z: b[2],
      yaw: Math.atan2(r[0] - q[0], r[2] - q[2]),
      speed: o.v,
      dir: o.dir,
      s: P.wrap(o.s),
      state: o.state,
      at: o.at?.name || '',
      next: o.next?.name || '',
      left: o.left,
      underground: P.st[P.span(P.wrap(o.s))] === 'T',
    };
  }
  list(kind) {
    return this.T.filter((t) => !kind || t.op.kind === kind || t.op.id === kind)
      .map((t) => this.record(t))
      .filter((r) => r.state !== 'off');
  }
  info(id) {
    const t = this.byId.get(id);
    return t ? this.record(t) : null;
  }
  near(x, z, r = 2000, n = 8) {
    const o = {},
      a = [],
      b = this.v;
    for (const t of this.T) {
      position(t.op, t.tr, this.time, o);
      if (o.state === 'off') continue;
      t.op.path.at(o.s, 0, b);
      const d = Math.max(0, Math.hypot(b[0] - x, b[2] - z) - t.tr.len / 2);
      if (d < r) a.push([d, t]);
    }
    return a
      .sort((p, q) => p[0] - q[0])
      .slice(0, n)
      .map(([d, t]) => ({ ...this.record(t), d }));
  }
  departures(name, n = 6) {
    return departures(this.net, name, this.time, n);
  }
  crossing(line, x, z, ahead = 45) {
    if (typeof line === 'number') {
      [line, x, z] = [null, line, x];
    }
    const k = `${line}|${Math.round(x)}|${Math.round(z)}`;
    let A = this.places.get(k),
      r = Infinity;
    if (!A) {
      const b = this.v;
      A = [];
      for (const op of this.net.lines.values())
        if (line === null ? !op.deep : op.id === line) {
          const s = arcAt(op, x, z),
            st = op.path.st[op.path.at(s, 0, b)];
          if (line !== null || (st !== 'T' && st !== 'V' && Math.hypot(b[0] - x, b[2] - z) < CROSS)) A.push([op, s]);
        }
      if (this.places.size > 4000) this.places.clear();
      this.places.set(k, A);
    }
    for (const [op, s] of A) r = Math.min(r, approach(op, s, this.time, ahead));
    return r;
  }
  /** id: a train id or a record of list() / near(); null ends the ride. */
  follow(id, mode = 'chase') {
    const t = id ? this.byId.get(id.id ?? id) : null;
    if (!t) {
      this.ride.stop();
      return null;
    }
    this.ride.start(t, mode);
    this.ride.update(0, this.time);
    return this.record(t);
  }
}
