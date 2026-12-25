// The underground railway made visible: an x-ray view of tunnels, stations and trains under a blueprint of the city.
//   app.metro.setXray(on, { instant })   app.metro.focus(lineId | null) -> { id, zh, color, stations: [...] }   app.metro.flyTo(stationId)
//   app.metro.xray, app.metro.lines, app.metro.onChange(cb), key X.  Start with ?xray=1 or ?line=m1.
// While the view is off nothing is rendered, hooked or updated: the only thing that stays is the parsed line list.
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { toGeometry } from '../materials/city.js';
import { MeshBuilder } from '../../core/meshbuilder.js';
import { M } from '../../core/matids.js';
import { buildNet, classify, latAt, css, TUBE_R, TUBE_CY } from './metro-net.js';
import {
  buildStation,
  buildGallery,
  buildPassage,
  buildCar,
  buildDoors,
  bend,
  place,
  transferShafts,
  W,
  P,
  HALL,
  HALL_Z,
  TAN,
  GAL,
  Shell,
} from './metro-station.js';
import { X, MAXST, tubeMaterial, solidMaterial, markerMaterial, compositeMaterial, makeTarget } from './metro-mat.js';
import { trainSource } from './metro-trains.js';
import { makeHud } from './metro-hud.js';
const MIN_PX = 1.7,
  CHUNK = 400,
  NEAR_ST = 950,
  DUR = 0.8,
  LANE = 2.12,
  CAR = 20,
  MAXCAR = 520,
  MAXTRAIN = 420,
  ease = (t) => t * t * (3 - 2 * t);

export async function create(app) {
  let json = null;
  try {
    json = await app.json('rail.json');
  } catch {
    return null;
  }
  const entr = new Map(); // street entrances found by the tile layer: station id -> [{x,y,z,dx,dz}]
  app.tiles?.onCell?.((ev, c) => {
    if (ev === 'show') for (const e of c.data?.extra?.metro || []) for (const id of e.st) entr.set(id, e.exits);
  });
  let V = null,
    on = false,
    k = 0,
    fly = null;
  const cbs = [],
    tell = () => {
      for (const f of cbs) f(api);
    };
  const view = () => (V ||= new View(app, json, entr, api));
  const api = {
    get xray() {
      return on;
    },
    get amount() {
      return k;
    },
    get focused() {
      return V?.focusId ?? null;
    },
    lines: (json.lines || []).filter((l) => l.kind === 'metro').map((l) => ({ id: l.id, zh: l.zh, color: l.color })),
    /** The scene behind the view (null until first use), for tools and tests. */
    get view() {
      return V;
    },
    onChange(cb) {
      cbs.push(cb);
    },
    setXray(v, { instant = false } = {}) {
      v = !!v;
      if (v === on && !instant) return;
      on = v;
      if (v) view().start();
      if (instant) k = v ? 1 : 0;
      if (!v && !k) V?.stop();
      if (V) V.k = ease(k);
      tell();
    },
    /** Highlights one line (null = all lines again), opens its station list and returns it. Switches the x-ray view on. */
    focus(id) {
      if (id == null) {
        V?.focus(null);
        tell();
        return null;
      }
      const r = view().focus(String(id));
      if (r && !on) api.setXray(true);
      tell();
      return r;
    },
    /** Moves the camera to a station (id or name), looking at it from obliquely above. */
    flyTo(id) {
      const g = view().net.groups.find((q) => q.name === id || q.st.some((s) => s.id === id));
      if (!g) return false;
      view().visit(g);
      const c = app.camera,
        a = Math.atan2(c.position.x - g.x, c.position.z - g.z),
        y = (g.y0 + g.y1) / 2,
        d = 150 + g.r * 0.35,
        top = Math.max(app.ground(g.x, g.z), y) + 6;
      const to = new THREE.Vector3(g.x + Math.sin(a) * d, Math.max(top + 24, y + d * 0.62), g.z + Math.cos(a) * d),
        dy = y + 3 - to.y;
      const wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x));
      fly = {
        t: 0,
        from: c.position.clone(),
        to,
        ya: c.rotation.y,
        yb: c.rotation.y + wrap(a - c.rotation.y),
        pa: c.rotation.x,
        pb: Math.atan2(dy, d),
        T: Math.min(2.6, 0.9 + c.position.distanceTo(to) / 6000),
      };
      return true;
    },
    /** Called when a visitor switches the view on: where fewer than three stations are in the picture (low over the sea, at the horizon), flies to the nearest ones. */
    overview() {
      const c = app.camera,
        v = new THREE.Vector3(),
        W = app.controls;
      if (!on || !W?.visit || app.walk?.active) return false;
      let n = 0,
        best = null,
        bd = 1e12;
      const f = c.getWorldDirection(new THREE.Vector3()),
        l = Math.hypot(f.x, f.z) || 1,
        X = c.position.x + (f.x / l) * 900,
        Z = c.position.z + (f.z / l) * 900;
      for (const g of view().net.groups) {
        v.set(g.x, (g.y0 + g.y1) / 2, g.z);
        const d = v.distanceTo(c.position),
          deep = c.position.y - v.y > d * 0.14;
        v.project(c);
        if (deep && d < 4500 && v.z > -1 && v.z < 1 && Math.abs(v.x) < 0.9 && v.y < 0.55 && v.y > -0.95) n++;
        const q = Math.hypot(g.x - X, g.z - Z);
        if (q < bd) {
          bd = q;
          best = g;
        }
      }
      if (n > 2 || !best) return false;
      W.visit(best.x, best.z, { dist: 1500, pitch: -36, seconds: 2.4 });
      return true;
    },
    pending() {
      return on || k > 0 ? (V && !fly ? V.pending() + (k !== (on ? 1 : 0) ? 1 : 0) : 1) : 0;
    },
    update(dt, time) {
      if (!on && k === 0 && !fly) return;
      const d = dt || (app.frozen ? 1 / 60 : 0);
      if (fly) {
        fly.t = Math.min(1, fly.t + d / fly.T);
        const e = ease(fly.t),
          c = app.camera;
        c.position.lerpVectors(fly.from, fly.to, e);
        c.position.y += Math.sin(Math.PI * e) * Math.min(900, fly.from.distanceTo(fly.to) * 0.12);
        c.rotation.set(fly.pa + (fly.pb - fly.pa) * e, fly.ya + (fly.yb - fly.ya) * e, 0);
        app.viewChanged = true;
        if (fly.t >= 1) fly = null;
        if (!on && k === 0) return;
      }
      const g = on ? 1 : 0;
      if (k !== g) {
        k = on ? Math.min(1, k + d / DUR) : Math.max(0, k - d / DUR);
        V.k = ease(k);
        if (k === 0) {
          V.stop();
          return;
        }
      }
      V.update(d, time);
    },
  };
  const stopFly = () => {
    fly = null;
  };
  addEventListener('pointerdown', (e) => {
    if (e.target === app.renderer.domElement) stopFly();
  });
  addEventListener('keydown', (e) => {
    if (/INPUT|TEXTAREA/.test(e.target?.tagName || '') || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented)
      return;
    stopFly();
    if (e.code === 'KeyX' && !e.repeat) api.setXray(!on);
  });
  if (app.params?.get('line')) {
    api.setXray(true, { instant: true });
    api.focus(app.params.get('line'));
  } else if (app.params?.get('xray') === '1') api.setXray(true, { instant: true });
  return api;
}

class View {
  constructor(app, json, entr, api) {
    this.app = app;
    this.api = api;
    this.json = json;
    this.entr = entr;
    this.net = buildNet(json);
    this.k = 0;
    this.focusId = null;
    this.jobs = [];
    this.running = false;
    this.station = null;
    import('../../core/railops.js').then(
      (O) => {
        this.O = O;
      },
      () => {},
    );
    this.scene = new THREE.Scene();
    this.scene.matrixWorldAutoUpdate = true;
    this.o = {};
    this.v = new THREE.Vector3();
    this.metro = this.net.lines.filter((l) => l.metro);
    this.byId = new Map(this.net.lines.map((l) => [l.id, l]));
    this.net.stations.forEach((q, i) => {
      q.slot = i < MAXST ? i + 1 : 0;
    });
    for (const l of this.net.lines) {
      l.on = 1;
      l.mats = [];
      l.chunks = new Map();
    }
  }
  /** Ground heights come from the loaded terrain, so depth classes are fixed on first use. */
  ground() {
    if (this.classified) return;
    this.classified = true;
    classify(this.net, (x, z) => this.app.coarse?.at(x, z) ?? NaN);
    const par = (a, b) => Math.abs(Math.sin(a.yaw - b.yaw)) < 0.2;
    for (const g of this.net.groups)
      for (const q of g.st)
        if (q.type === 'lower')
          for (const u of g.st)
            if (u.type === 'side' && par(u, q)) {
              u.type = 'island';
              u.lat = 6.4;
            }
  }
  start() {
    if (this.running) return;
    this.running = true;
    this.ground();
    if (!this.built) {
      this.built = true;
      this.init();
    }
    this.hook();
    this.hud ||= makeHud(this);
    this.hud.show(true);
  }
  stop() {
    if (!this.running) return;
    this.running = false;
    this.unhook();
    this.hud.show(false);
    this.rt?.dispose();
    this.rt?.depthTexture?.dispose();
    this.rt = null;
  }
  /** Draws the overlay after the normal frame. When another system has wrapped the pipeline on top of this hook it cannot be taken out: it then stays, does nothing, and is used again next time. */
  hook() {
    const p = this.app.pipe;
    if (this.hooked) return;
    const own = Object.hasOwn(p, 'render'),
      prev = p.render,
      me = this,
      f = function (s, c) {
        prev.call(this, s, c);
        if (me.running && me.k > 0) me.overlay(c);
      };
    p.render = f;
    this.hooked = true;
    this.unhook = () => {
      if (p.render !== f) return;
      this.hooked = false;
      if (own) p.render = prev;
      else delete p.render;
    };
  }

  // ------------------------------------------------------------------------------------------------- scene
  init() {
    const add = (o, order = 0) => {
      o.frustumCulled = false;
      o.renderOrder = order;
      this.scene.add(o);
      return o;
    };
    this.comp = compositeMaterial();
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.comp);
    q.frustumCulled = false;
    this.fs = new THREE.Scene();
    this.fs.add(q);
    this.fc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    for (const l of this.net.lines) this.jobs.push(() => this.lineMeshes(l, add));
    // far markers: one per group, white for interchanges
    const n = this.net.groups.length,
      box = new MeshBuilder(64).box(-0.5, -0.5, -0.5, 0.5, 0.5, 0.5, 'xXyYzZ').finish(),
      geo = (b) => {
        const g = new THREE.InstancedBufferGeometry();
        for (const a in b.attributes) g.setAttribute(a, b.attributes[a]);
        g.setIndex(b.index);
        g.instanceCount = n;
        return g;
      };
    this.aP = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    this.aE = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    this.aT = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    const c = new THREE.Color();
    this.net.groups.forEach((g, i) => {
      const a = g.st[0],
        multi = g.st.length > 1;
      g.i = i;
      g.fade = 0;
      g.y = (g.y0 + g.y1) / 2;
      g.rad = multi ? 34 : 20;
      this.aP.setXYZW(i, multi ? g.x : a.x, g.y, multi ? g.z : a.z, a.yaw);
      this.aE.setXYZW(i, multi ? 15 : 9, (g.y1 - g.y0) / 2, multi ? 40 : a.len / 2, 1);
      c.setHex(multi ? 0x2f4a78 : a.line.color, THREE.LinearSRGBColorSpace);
      this.aT.setXYZW(i, c.r, c.g, c.b, 1);
    });
    for (const a of [this.aE, this.aT]) a.setUsage(THREE.DynamicDrawUsage);
    if (n)
      for (const [b, halo] of [
        [toGeometry(box), false],
        [new THREE.PlaneGeometry(1, 1), true],
      ]) {
        const g = geo(b);
        g.setAttribute('aP', this.aP);
        g.setAttribute('aE', this.aE);
        g.setAttribute('aT', this.aT);
        add(new THREE.Mesh(g, markerMaterial(halo)), halo ? 5 : 1);
      }
    this.stems(add);
    const inst = (m, cap) => {
      const o = add(new THREE.InstancedMesh(toGeometry(m.finish()), solidMaterial(), cap));
      o.setColorAt(0, c);
      o.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      o.instanceColor.setUsage(THREE.DynamicDrawUsage);
      o.count = 0;
      return o;
    };
    this.cars = inst(buildCar(0), MAXCAR);
    this.heads = inst(buildCar(0, 1), 160);
    this.doors = [0.45, 1].map((v) => inst(buildDoors(v), 200));
    this.pills = inst(new MeshBuilder(64).use(0xffffff).box(-0.5, -0.5, -0.5, 0.5, 0.5, 0.5, 'xXYzZ'), MAXTRAIN);
    this.trains = trainSource(this.app, this.metro, this.json, this.jobs);
  }
  /** Vertical lines from the stations to the street with a ring at ground level: they make the depth readable. */
  stems(add) {
    const p = [],
      c = [];
    for (const g of this.net.groups) {
      const a = g.st[0],
        gy = a.ground + 0.6,
        col =
          g.st.length > 1
            ? [0.18, 0.3, 0.5]
            : new THREE.Color().setHex(a.line.color, THREE.LinearSRGBColorSpace).toArray(),
        v = (x, y, z) => {
          p.push(x, y, z);
          c.push(...col);
        };
      const X0 = g.st.length > 1 ? g.x : a.x,
        Z0 = g.st.length > 1 ? g.z : a.z;
      v(X0, g.y1, Z0);
      v(X0, gy, Z0);
      for (const R of [30, 38])
        for (let i = 0; i < 40; i++)
          for (const j of [i, i + 1])
            v(X0 + Math.cos((j * Math.PI) / 20) * R, gy, Z0 + Math.sin((j * Math.PI) / 20) * R);
    }
    if (!p.length) return;
    const b = new THREE.BufferGeometry();
    b.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    b.setAttribute('aC', new THREE.Float32BufferAttribute(c, 3));
    add(
      new THREE.LineSegments(
        b,
        new THREE.ShaderMaterial({
          glslVersion: THREE.GLSL3,
          uniforms: { ...X },
          vertexShader:
            'in vec3 aC; uniform vec3 uCamPos; out vec3 vC; out float vF; void main(){ vC=aC; float d=distance(position,uCamPos); vF=(1.-smoothstep(2500.,9000.,d))*mix(.35,1.,smoothstep(120.,500.,d)); gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
          fragmentShader:
            'precision highp float; layout(location=0) out vec4 oC; layout(location=1) out vec4 oN; uniform float uNight; in vec3 vC; in float vF; void main(){ if(vF<=0.) discard; oC=vec4(mix(vC*vC,vC*.6+.4,uNight)*vF,vF); oN=vec4(.5,.5,1.,.3); }',
          transparent: true,
          blending: THREE.CustomBlending,
          blendSrc: THREE.OneFactor,
          blendDst: THREE.OneMinusSrcAlphaFactor,
        }),
      ),
      3,
    );
  }
  lineMeshes(l, add) {
    const under = (i) => l.st[i] === 'T' || l.st[i] === 'U',
      runs = [];
    let a = 0;
    for (let i = 1; i < l.n; i++)
      if (i === l.n - 1 || (l.metro ? false : under(i) !== under(a))) {
        runs.push([a, i, l.metro || under(a)]);
        a = i;
      }
    for (const [i0, i1, tube] of runs) {
      const seg = tube ? 14 : 6,
        pos = [],
        Q = [],
        Wd = [],
        idx = [],
        T = l.T || l.tangents(),
        R = tube ? (l.tracks > 2 ? 8 : TUBE_R) : 0.5;
      let last = -1;
      const slot = (s) => {
        for (const q of l.stations) if (q.slot && Math.abs(l.ds(q.s, s)) < q.len / 2) return q.slot;
        return 0;
      };
      const ring = (i, st) => {
        const b = pos.length / 3,
          s = l.S[i],
          hw = tube ? R + latAt(l, s) - 1.9 : R;
        for (let j = 0; j <= seg; j++) {
          pos.push(l.X[i], l.Y[i], l.Z[i]);
          Q.push(T[i * 2 + 1], -T[i * 2], (j / seg) * 2 - 1, l.lane[i]);
          Wd.push(hw, s, st);
        }
        return b;
      };
      for (let i = i0; i < i1; i++) {
        const st = tube && l.metro ? slot((l.S[i] + l.S[i + 1]) / 2) : 0;
        if (st !== last || i === i0) {
          this._r = ring(i, st);
          last = st;
        }
        const c = this._r,
          d = ring(i + 1, st);
        for (let j = 0; j < seg; j++) idx.push(c + j, d + j, c + j + 1, c + j + 1, d + j, d + j + 1);
        this._r = d;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('aQ', new THREE.Float32BufferAttribute(Q, 4));
      g.setAttribute('aW', new THREE.Float32BufferAttribute(Wd, 3));
      g.setIndex(idx);
      const mix = (h) => {
          const f = (s) => Math.round(((h >> s) & 255) * 0.45 + [226, 205, 178][s / 8] * 0.55) << s;
          return f(0) | f(8) | f(16);
        },
        m = tubeMaterial({
          color: tube ? l.color : mix(l.color),
          r: R,
          cy: tube ? TUBE_CY : 0.8,
          min: tube ? (l.metro ? MIN_PX : 1.2) : 0.7,
          trough: tube,
        });
      m.userData = { tube, r: R, min: m.uniforms.uMin.value, full: l.color, soft: tube ? l.color : mix(l.color) };
      l.mats.push(m);
      this.applyLine(l);
      add(new THREE.Mesh(g, m), tube ? 0 : -1);
    }
  }
  applyLine(l) {
    const f = this.focusId === l.id;
    for (const m of l.mats) {
      m.uniforms.uOn.value = l.on;
      const u = m.userData;
      if (!u.tube) {
        m.uniforms.uMin.value = f ? 1.7 : u.min;
        m.uniforms.uR.value = f ? 1.2 : u.r;
        m.uniforms.uCol.value.setHex(f ? u.full : u.soft, THREE.LinearSRGBColorSpace);
      } else m.uniforms.uMin.value = f ? u.min * 1.35 : u.min;
    }
  }

  // ------------------------------------------------------------------------------------------------- near detail
  /** Track bed, rails, lining ribs and lamps of 400 m of tunnel. */
  chunk(l, c) {
    const s0 = c * CHUNK,
      s1 = Math.min(l.L, s0 + CHUNK),
      mid = l.at((s0 + s1) / 2, {}),
      ox = mid.x,
      oz = mid.z,
      mb = new MeshBuilder(8192),
      S = [s0];
    for (let i = 1; i < l.n; i++) if (l.S[i] > s0 + 1 && l.S[i] < s1 - 1) S.push(l.S[i]);
    S.push(s1);
    const F = [];
    S.forEach((s, i) => {
      if (i) F.push((s + S[i - 1]) / 2);
      F.push(s);
    });
    const fr = F.map((s) => {
        const o = l.at(s === l.L ? s - 1e-6 : s, {});
        return { x: o.x - ox, y: o.y, z: o.z - oz, dx: o.dx, dz: o.dz, lat: latAt(l, s), s };
      }),
      pt = (f, x, y) => [f.x + f.dz * x, f.y + y, f.z - f.dx * x],
      inSt = (s) => l.stations.some((q) => q.kind === 'under' && Math.abs(l.ds(q.s, s)) < q.len / 2 + 0.5);
    const st = (a, b, x0, x1, ya, yb = ya) =>
      mb.quad(pt(a, x1[0], yb), pt(a, x0[0], ya), pt(b, x0[1], ya), pt(b, x1[1], yb)); // strip from lateral x0 to x1 (x1 > x0 looks up)
    for (let i = 1; i < fr.length; i++) {
      const a = fr[i - 1],
        b = fr[i],
        sta = inSt((a.s + b.s) / 2);
      for (const sd of [-1, 1]) {
        const A = sd * a.lat,
          B = sd * b.lat,
          off = (d) => [A + d, B + d];
        mb.use(0xccd5de, M.CONCRETE);
        st(a, b, off(-1.25), off(1.25), -0.24);
        mb.use(0x8e9cae, M.PLAIN);
        for (const e of [-1.25, 1.25]) {
          if (e > 0) mb.quad(pt(a, A + e, -0.9), pt(b, B + e, -0.9), pt(b, B + e, -0.24), pt(a, A + e, -0.24));
          else mb.quad(pt(b, B + e, -0.9), pt(a, A + e, -0.9), pt(a, A + e, -0.24), pt(b, B + e, -0.24));
        }
        for (const g of [-0.72, 0.72]) {
          mb.use(0xe9eef4, M.PLAIN);
          st(a, b, off(g - 0.05), off(g + 0.05), 0);
          mb.use(0x7d8ca0, M.PLAIN);
          mb.quad(
            pt(a, A + g + 0.05, -0.24),
            pt(b, B + g + 0.05, -0.24),
            pt(b, B + g + 0.05, 0),
            pt(a, A + g + 0.05, 0),
          );
          mb.quad(
            pt(b, B + g - 0.05, -0.24),
            pt(a, A + g - 0.05, -0.24),
            pt(a, A + g - 0.05, 0),
            pt(b, B + g - 0.05, 0),
          );
        }
      }
      if (sta) continue;
      const an = 1.2,
        y = TUBE_CY - Math.cos(an) * TUBE_R + 0.02,
        e = (f) => Math.sin(an) * (TUBE_R + f.lat - 1.9);
      mb.use(0xffffff, M.PLAIN, 1);
      st(a, b, [e(a) - 0.05, e(b) - 0.05], [e(a) + 0.7, e(b) + 0.7], y);
      st(a, b, [-e(a) - 0.7, -e(b) - 0.7], [-e(a) + 0.05, -e(b) + 0.05], y);
    }
    for (let s = Math.ceil(s0 / 12) * 12; s < s1; s += 12) {
      if (inSt(s)) continue;
      const o = l.at(s, {}),
        rw = TUBE_R + latAt(l, s) - 1.9;
      mb.push()
        .translate(o.x - ox, o.y, o.z - oz)
        .rotateY(Math.atan2(o.dx, o.dz));
      const n = 8,
        q = (i) => {
          const a = -1.12 + (2.24 * i) / n;
          return [Math.sin(a) * (rw - 0.14), TUBE_CY - Math.cos(a) * (TUBE_R - 0.14)];
        };
      mb.use(0xd9e1ea, M.PLAIN);
      for (let i = 0; i < n; i++) {
        const a = q(i),
          b = q(i + 1);
        mb.quad([a[0], a[1], 0.2], [b[0], b[1], 0.2], [b[0], b[1], -0.2], [a[0], a[1], -0.2]);
      }
      if ((s / 12) % 2 === 0)
        for (const e of [-1, 1])
          mb.use(0xfff0c4, M.EMISSIVE).cbox(e * (Math.sin(1.2) * rw + 0.33), 0.78, 0, 0.3, 0.34, 0.9, 'xXYzZ');
      mb.pop();
    }
    const m = mb.finish();
    if (!m) return null;
    const o = new THREE.Mesh(toGeometry(m), solidMaterial({ tint: l.color }));
    o.position.set(ox, 0, oz);
    return o;
  }
  updateChunks(cam) {
    const R = 750;
    let made = 0;
    for (const l of this.metro) {
      const n = Math.ceil(l.L / CHUNK);
      for (let c = 0; c < n; c++) {
        let e = l.chunks.get(c);
        if (e === undefined) {
          const o = l.at((c + 0.5) * CHUNK, {});
          l.chunks.set(c, (e = { x: o.x, y: o.y, z: o.z, m: null }));
        }
        const d = Math.hypot(e.x - cam.x, e.y - cam.y, e.z - cam.z);
        if (d < R + 200 && !e.m) {
          if (made || this.jobs.length) {
            this.busy = true;
            continue;
          }
          made++;
          e.m = this.chunk(l, c);
          if (e.m) this.scene.add(e.m);
        }
        if (e.m) {
          e.m.visible = d < R + 200;
          e.m.material.uniforms.uOn.value = l.on;
          if (d > R * 2.2) {
            this.scene.remove(e.m);
            e.m.geometry.dispose();
            e.m.material.dispose();
            e.m = null;
          }
        }
      }
    }
  }
  /** Station models of one group with transfers and street passages. */
  buildGroup(g) {
    const G0 = new THREE.Group(),
      ox = g.x,
      oz = g.z,
      mesh = (m, tint, name) => {
        if (!m) return;
        const o = new THREE.Mesh(toGeometry(m), solidMaterial({ tint, name }));
        o.position.set(ox, 0, oz);
        G0.add(o);
        return o;
      };
    g.disposables = [];
    const ps = new Shell(16384),
      rel = (p) => [p[0] - ox, p[1], p[2] - oz],
      halls = [],
      loc = (q, x, z) => {
        let t = 0;
        const o = {};
        for (let i = 0; i < 6; i++) {
          q.line.at(q.s + t, o);
          t += (x - o.x) * o.dx + (z - o.z) * o.dz;
        }
        q.line.at(q.s + t, o);
        return [(x - o.x) * o.dz - (z - o.z) * o.dx, t];
      };
    for (const q of g.st) q.land = [];
    const ways = [],
      claim = (pts) => {
        // a passage takes its space; false when it would run through an earlier one
        const S = [];
        pts.forEach((b, i) => {
          if (!i) return;
          const a = pts[i - 1],
            n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 1.5));
          for (let k = 0; k <= n; k++) S.push([0, 1, 2].map((c) => a[c] + ((b[c] - a[c]) * k) / n));
        });
        if (
          ways.some((W) =>
            S.some((p) => W.some((q) => Math.abs(p[1] - q[1]) < 3.2 && (p[0] - q[0]) ** 2 + (p[2] - q[2]) ** 2 < 17)),
          )
        )
          return false;
        ways.push(S);
        return true;
      };
    for (const q of g.st) {
      const above = g.st.filter((u) => u.y > q.y + 2 && Math.hypot(u.x - q.x, u.z - q.z) < 90),
        top = g.st.find((u) => u.type !== 'lower' && Math.hypot(u.x - q.x, u.z - q.z) < 90),
        hallY = top ? (top.type === 'deep' ? top.y + P : top.y + HALL) : q.y + 14,
        shafts = q.type === 'lower' ? transferShafts(q, above, hallY - 0.06) : [];
      const r = buildStation({ type: q.type, len: q.len, depth: q.depth, id: q.id, shafts }),
        tex = this.nameTexture(q);
      g.disposables.push(tex);
      mesh(bend(r.mb.finish(), q.line, q.s, q.y, ox, oz), q.line.color, tex);
      if (r.hall !== null) halls.push({ q, y: q.y + r.hall, ex: r.exits.map((e) => e), z: r.exits[0][2] });
      if (q.type === 'lower' && top) {
        const h = { q: top, y: hallY };
        for (const [z0, d, rise] of shafts) {
          const t = place(q.line, q.s, 0, [0, hallY, z0 + (d * rise) / TAN]),
            [x, z] = loc(top, t[0], t[2]),
            s = x < 0 ? -1 : 1;
          if (top.type === 'deep') continue;
          if (Math.abs(x) < W + 3 && Math.abs(z) > HALL_Z) {
            const w = [rel(t), rel(place(top.line, top.s, 0, [0, h.y, Math.sign(z) * HALL_Z]))];
            claim(w);
            buildPassage(ps, w, { w: 4.4 });
          } else top.land.push({ s, x: s * x, z, end: rel(t) });
        }
        if (!shafts.length)
          for (const d of [-1, 1]) {
            const b = place(q.line, q.s, 0, [0, q.y + P, d * (q.len / 2 - 5)]);
            this.tower(ps, rel(b), hallY - P - HALL + P + 3.4 - q.y);
          }
      }
    }
    // Ways out of the ticket halls: a gallery on both sides collects parallel branches to the street entrances, transfers and lifts.
    const GAP = 5.6,
      STEP = 3.8;
    for (const h of halls) {
      const q = h.q,
        side = (h.side = { 1: [], '-1': [] }),
        sts = g.st.filter((u) => u.type === 'lower' || u === q),
        list = [];
      for (const u of sts)
        for (const e of this.entr.get(u.id) || [])
          if (!list.some((f) => Math.hypot(f.x - e.x, f.z - e.z) < 1)) list.push(e);
      if (!list.length)
        for (const u of sts)
          for (const e of u.exits)
            if (!list.some((f) => Math.hypot(f.x - e.x, f.z - e.z) < 9)) {
              const a = Number.isFinite(e.yaw) ? e.yaw : Math.atan2(e.x - q.x, e.z - q.z);
              list.push({
                x: e.x,
                y: this.app.ground(e.x, e.z) || q.ground,
                z: e.z,
                dx: -Math.sin(a),
                dz: -Math.cos(a),
              });
            } // planned exits, until the street tiles are loaded
      if (!list.length)
        for (const s of [-1, 1])
          for (const d of [-1, 1]) {
            const p = place(q.line, q.s, 0, [s * 24, 0, h.z + d * 52]),
              o = q.line.at(q.s + h.z, {});
            list.push({ x: p[0], y: this.app.ground(p[0], p[2]) || q.ground, z: p[2], dx: -d * o.dx, dz: -d * o.dz });
          }
      for (const l of q.land) side[l.s].push(l);
      if (g.other.length) side[1].push({ x: GAL, z: h.z, lift: true });
      for (const e of list.slice(0, 8)) {
        if (halls.some((o) => o !== h && Math.hypot(o.q.x - e.x, o.q.z - e.z) < Math.hypot(q.x - e.x, q.z - e.z) - 1))
          continue;
        const y1 = e.y - 0.3,
          rise = y1 - h.y;
        if (rise < 1.5) continue;
        const run = rise / TAN + STEP / 2,
          [x, z] = loc(q, e.x + e.dx * run, e.z + e.dz * run),
          [xe, ze] = loc(q, e.x, e.z),
          s = xe < 0 ? -1 : 1,
          t = { x: Math.max(GAL + STEP / 2, s * x), z, ze, end: [e.x - ox, y1, e.z - oz] };
        if (Math.hypot(t.x - s * xe, z - ze) < run * 0.92) {
          const c = Math.max(GAL + 2.6, s * xe),
            l = Math.sqrt(Math.max(0, run * run - (c - s * xe) ** 2));
          t.x = c;
          t.z = ze + (z < ze ? -l : l);
        } // too close to the station for that direction: the escalator runs along the gallery instead
        side[s].push(t);
      }
    }
    for (let i = 1; i < halls.length; i++) {
      const a = halls[0],
        b = halls[i];
      for (const [u, v] of [
        [a, b],
        [b, a],
      ]) {
        const t = { x: GAL, z: u.z, door: i };
        u.side[loc(u.q, v.q.x, v.q.z)[0] < 0 ? -1 : 1].push(t);
        (b.doors ||= []).push([u, t]);
      }
    }
    const inner = (t) => t.end && t.x < GAL,
      floor = (h, s, z, x) => rel(place(h.q.line, h.q.s, 0, [s * x, h.y, z])); // inner: a transfer that arrives inside the gallery needs no opening
    for (const h of halls)
      for (const s of [-1, 1]) {
        // openings keep their distance; of two at the same place the one whose escalator leads further along comes last
        const T = h.side[s],
          bin = (t) => Math.round(t.z / GAP);
        T.sort((a, b) => bin(a) - bin(b) || (a.ze ?? a.z) - (b.ze ?? b.z));
        T.forEach((t, i) => {
          if (i) t.z = Math.max(t.z, T[i - 1].z + GAP);
          t.at = floor(h, s, t.z, GAL);
        });
      }
    for (const h of halls)
      if (h.doors) {
        // separate halls of one interchange: walking tunnel with escalators where the level changes
        const [[a, u], [b, v]] = h.doors,
          A = u.at,
          B = v.at,
          L = Math.hypot(A[0] - B[0], A[2] - B[2]),
          dy = b.y - a.y,
          run = Math.min(L * 0.9, Math.abs(dy) / TAN),
          at = (t, y) => [A[0] + (B[0] - A[0]) * t, y, A[2] + (B[2] - A[2]) * t];
        if (L > 8) {
          const w = Math.abs(dy) < 0.6 ? [A, B] : [A, at(0.5 - run / L / 2, A[1]), at(0.5 + run / L / 2, B[1]), B];
          claim(w);
          buildPassage(ps, w, { w: 6 });
        }
      }
    for (const first of [true, false])
      for (const h of halls)
        for (const s of [-1, 1])
          h.side[s] = h.side[s].filter((t) => {
            // transfers go before street exits
            const transfer = t.ze === undefined;
            if (transfer !== first || inner(t) || t.door || t.lift) return true;
            const w = transfer ? [t.at, t.end] : [t.at, floor(h, s, t.z, t.x), t.end];
            if (!claim(w)) return false;
            buildPassage(ps, w, { w: STEP });
            return true;
          });
    for (const h of halls)
      for (const s of [-1, 1]) {
        const q = h.q,
          T = h.side[s],
          mb = buildGallery({
            s,
            y: h.y - q.y,
            zE: h.z,
            z0: Math.min(h.z - 4, ...T.map((t) => t.z - 2.6)),
            z1: Math.max(h.z + 4, ...T.map((t) => t.z + 2.6)),
            gaps: T.filter((t) => !inner(t)).map((t) => [t.z, t.door ? 3 : t.lift ? 1.5 : STEP / 2]),
          });
        mesh(bend(mb.finish(), q.line, q.s, q.y, ox, oz), q.line.color, null);
        for (const t of T)
          if (t.lift)
            this.tower(
              ps,
              floor(h, s, t.z, GAL + 1.35),
              Math.max(q.ground + 3, Math.max(...g.other.map((o) => o.y)) + 1.2) - h.y,
            );
      }
    const m = ps.finish();
    if (m) mesh(m, g.st[0].line.color, null);
    return G0;
  }
  /** Glass lift tower. */
  tower(mb, p, h) {
    mb.use(0xb9dcf2, M.GLASS).cbox(p[0], p[1], p[2], 2.4, h, 2.4, 'xXzZ');
    mb.use(0xc6d0d9);
    for (const a of [-1.24, 1.24])
      for (const b of [-1.24, 1.24]) mb.cbox(p[0] + a, p[1], p[2] + b, 0.2, h + 0.15, 0.2, 'xXYzZ');
    mb.use(0xffffff, 0, 1);
    for (let y = 3.4; y < h; y += 4) mb.cbox(p[0], p[1] + y, p[2], 2.56, 0.18, 2.56, 'xXYyzZ');
    mb.cbox(p[0], p[1] + h, p[2], 2.78, 0.25, 2.78, 'xXYyzZ');
  }
  nameTexture(q) {
    const c = document.createElement('canvas');
    c.width = 768;
    c.height = 192;
    const x = c.getContext('2d'),
      l = q.line,
      i = l.stations.indexOf(q),
      n = l.stations.length,
      nb = (d) => {
        const o = l.stations[l.closed ? (i + d + n) % n : i + d];
        return o?.name || '';
      };
    x.fillStyle = '#fbfaf5';
    x.fillRect(0, 0, 768, 192);
    x.fillStyle = css(l.color);
    x.fillRect(0, 128, 768, 30);
    x.fillStyle = '#24344f';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    const F = '"Microsoft YaHei UI","PingFang SC","Noto Sans CJK SC",sans-serif';
    x.font = `700 84px ${F}`;
    x.fillText(q.name || '站台', 384, 66, 460);
    x.font = `600 30px ${F}`;
    x.textAlign = 'left';
    if (nb(-1)) x.fillText('◀ ' + nb(-1), 18, 100, 170);
    x.textAlign = 'right';
    if (nb(1)) x.fillText(nb(1) + ' ▶', 750, 100, 170);
    x.beginPath();
    x.arc(58, 44, 32, 0, 7);
    x.lineWidth = 9;
    x.strokeStyle = css(l.color);
    x.stroke();
    x.textAlign = 'center';
    x.font = `800 30px ${F}`;
    x.fillText(String(i + 1).padStart(2, '0'), 58, 46);
    const t = new THREE.CanvasTexture(c);
    t.flipY = false;
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 8;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    return t;
  }
  updateGroups(cam, dt) {
    let made = this.jobs.length;
    let dirty = false;
    for (const g of this.net.groups) {
      const d = Math.hypot(g.x - cam.x, g.y - cam.y, g.z - cam.z) - g.r * 0.5,
        near = d < NEAR_ST * (g.near ? 1.1 : 1);
      g.near = near;
      if (near && g.model && g.known !== this.known(g) && g.fade > 0.99) this.drop(g, true); // entrances have arrived since it was built
      if (near && !g.model) {
        if (made) {
          this.busy = true;
          continue;
        }
        made = 1;
        g.known = this.known(g);
        g.model = this.buildGroup(g);
        this.scene.add(g.model);
      }
      const want = near && g.model ? 1 : 0;
      if (g.fade !== want) {
        g.fade = want ? Math.min(1, g.fade + dt / 0.45) : Math.max(0, g.fade - dt / 0.45);
        this.busy = true;
        dirty = true;
        for (const q of g.st) if (q.slot) X.uSt.value[q.slot - 1] = g.fade > 0.5 ? 1 : 0;
        this.aE.array[g.i * 4 + 3] = 1 - ease(g.fade);
      }
      if (g.model) {
        g.model.visible = g.fade > 0;
        for (const o of g.model.children) {
          o.material.uniforms.uFade.value = g.fade;
          o.material.uniforms.uOn.value = g.on ?? 1;
        }
        if (!near && g.fade === 0 && d > NEAR_ST * 2.4) this.drop(g);
      }
    }
    if (dirty) this.aE.needsUpdate = true;
  }
  known(g) {
    let n = 0;
    for (const q of g.st) n += this.entr.get(q.id)?.length || 0;
    return n;
  }
  drop(g, keep) {
    this.scene.remove(g.model);
    for (const o of g.model.children) {
      o.geometry.dispose();
      o.material.dispose();
    }
    for (const t of g.disposables) t.dispose();
    g.model = null;
    if (keep) {
      g.fade = 0.98;
    }
  }

  // ------------------------------------------------------------------------------------------------- per frame
  update(dt, time) {
    const cam = this.app.camera,
      c = cam.position;
    this.busy = false;
    if (this.jobs.length) this.jobs.shift()();
    const px = (2 * Math.tan((cam.fov * Math.PI) / 360)) / (this.app.pipe.h || innerHeight);
    X.uPx.value = px;
    let fade = false;
    for (const l of this.net.lines) {
      const t = !this.focusId || this.focusId === l.id ? 1 : 0;
      if (l.on !== t) {
        l.on = t ? Math.min(1, l.on + dt * 3) : Math.max(0, l.on - dt * 3);
        this.applyLine(l);
        fade = true;
      }
    }
    if (fade || this.refocus) {
      this.refocus = false;
      for (const g of this.net.groups) {
        g.on = Math.max(...g.st.map((q) => q.line.on), ...g.other.map((q) => (q.line.id === this.focusId ? 1 : 0)));
        this.aT.array[g.i * 4 + 3] = g.on;
      }
      this.aT.needsUpdate = true;
    }
    this.updateGroups(c, dt);
    this.updateChunks(c);
    this.updateTrains(c, time, px);
    this.hud.update(cam);
  }
  updateTrains(cam, time, px) {
    let nc = 0,
      nh = 0,
      np = 0,
      n0 = 0,
      n1 = 0;
    const o = this.o,
      R = TUBE_R,
      cars = this.cars,
      heads = this.heads,
      pills = this.pills,
      col = (this._c ||= new THREE.Color()),
      far = Math.min(820, R / (MIN_PX * px));
    const put = (me, i, x, y, z, dx, dz, g, sx, sy, sz) => {
      const a = me.instanceMatrix.array,
        k = i * 16,
        q = 1 / Math.sqrt(1 + g * g);
      a[k] = dz * sx;
      a[k + 1] = 0;
      a[k + 2] = -dx * sx;
      a[k + 3] = 0;
      a[k + 4] = 0;
      a[k + 5] = sy;
      a[k + 6] = 0;
      a[k + 7] = 0;
      a[k + 8] = dx * q * sz;
      a[k + 9] = g * q * sz;
      a[k + 10] = dz * q * sz;
      a[k + 11] = 0;
      a[k + 12] = x;
      a[k + 13] = y;
      a[k + 14] = z;
      a[k + 15] = 1;
    };
    this.trains.each(time, (l, s, tr) => {
      // s = centre of the train on the line
      if (l.on < 0.5) return;
      l.at(s, o);
      const d = Math.hypot(o.x - cam.x, o.y - cam.y, o.z - cam.z);
      col.setHex(l.color, THREE.LinearSRGBColorSpace);
      const n = tr.cars.length;
      if (d < far) {
        for (let i = 0; i < n; i++) {
          const e = i === 0 || i === n - 1,
            me = e ? heads : cars;
          if (e ? nh >= 160 : nc >= MAXCAR) continue;
          const q = tr.cars[i],
            sc = s + q.off;
          l.at(sc, o);
          const x = tr.side(l, sc) * latAt(l, sc),
            sg = i === 0 ? 1 : -1,
            j = e ? nh++ : nc++;
          put(me, j, o.x + o.dz * x, o.y, o.z - o.dx * x, o.dx * sg, o.dz * sg, o.grade * sg, 1, 1, q.len / CAR);
          col.toArray(me.instanceColor.array, j * 3);
          const D = tr.door > 0.75 ? 1 : 0,
            sd = tr.doorSide,
            dn = D ? n1 : n0;
          if (tr.door > 0.12 && sd && dn < 200) {
            const dm = this.doors[D];
            put(dm, dn, o.x + o.dz * x, o.y, o.z - o.dx * x, o.dx * sd, o.dz * sd, o.grade * sd, 1, 1, q.len / CAR);
            col.toArray(dm.instanceColor.array, dn * 3);
            if (D) n1++;
            else n0++;
          }
        }
      } else if (np < MAXTRAIN) {
        const m = px * d,
          r = MIN_PX * m * (this.focusId ? 1.35 : 1),
          i = l.seg(l.wrap(s)),
          ln = l.lane[i] * LANE * (r - R) + tr.dir * r * 0.35;
        put(
          pills,
          np,
          o.x + o.dz * ln,
          o.y + TUBE_CY,
          o.z - o.dx * ln,
          o.dx,
          o.dz,
          o.grade,
          r * 1.15,
          r * 2.35,
          Math.max(150, 9 * m),
        );
        pills.instanceColor.array.fill(1, np * 3, np * 3 + 3);
        np++;
      }
    });
    for (const [me, n] of [
      [cars, nc],
      [heads, nh],
      [pills, np],
      [this.doors[0], n0],
      [this.doors[1], n1],
    ]) {
      me.count = n;
      me.visible = n > 0;
      if (n) {
        me.instanceMatrix.needsUpdate = true;
        me.instanceColor.needsUpdate = true;
      }
    }
  }
  overlay(cam) {
    const p = this.app.pipe,
      r = this.app.renderer,
      c = this.comp.uniforms,
      w = p.w || r.domElement.width,
      h = p.h || r.domElement.height;
    if (!this.rt || this.rt.width !== w || this.rt.height !== h) {
      this.rt?.dispose();
      this.rt?.depthTexture?.dispose();
      this.rt = makeTarget(w, h, p.samples ?? 4);
    }
    const cc = (this._cc ||= new THREE.Color()),
      auto = r.autoClear;
    r.getClearColor(cc);
    const ca = r.getClearAlpha();
    X.uEye.value.setFromMatrix4(cam.matrixWorld);
    r.autoClear = false;
    r.setClearColor(0, 0);
    r.setRenderTarget(this.rt);
    r.clear(true, true, false);
    r.render(this.scene, cam);
    r.setClearColor(cc, ca);
    const src = p.rt,
      has = !!(src?.textures?.length > 1 && src.depthTexture);
    c.uCity.value = has ? 1 : 0;
    if (has) {
      c.tC.value = src.textures[0];
      c.tN.value = src.textures[1];
      c.tD.value = src.depthTexture;
    }
    const io = p.ink?.texture ? (p.quality?.outline ?? 0) : 0;
    c.uInk.value = io > 0.1 ? io : 0;
    c.tInk.value = io > 0.1 ? p.ink.texture : null;
    c.tM.value = this.rt.textures[0];
    c.tMN.value = this.rt.textures[1];
    c.tMD.value = this.rt.depthTexture;
    const t = Math.tan((cam.fov * Math.PI) / 360);
    c.uTan.value.set(t * cam.aspect, t);
    c.uInv.value.setFromMatrix4(cam.matrixWorld);
    c.uRes.value.set(w, h);
    c.uNear.value = cam.near;
    c.uFar.value = cam.far;
    c.uRev.value = r.state.buffers.depth.getReversed() ? 1 : 0;
    c.uK.value = this.k;
    r.setRenderTarget(null);
    r.render(this.fs, this.fc);
    r.autoClear = auto;
  }
  pending() {
    return this.jobs.length + (this.busy || (this.trains && !this.trains.ready) ? 1 : 0);
  }
  /** The station whose next trains the panel shows. */
  visit(g) {
    this.ground();
    this.station = g;
    this.hud?.panel();
  }
  /** Next departures of the station that was visited last. */
  next() {
    const T = this.app.trains;
    return this.station && T?.net && this.O
      ? this.O.departures(T.net, this.station.name, T.time, 24)
          .filter((d) => /^m\d/i.test(d.line) && (!this.focusId || d.line === this.focusId))
          .slice(0, 4)
      : [];
  }
  focus(id) {
    const l = id && this.byId.get(id);
    if (id && !l) return null;
    this.focusId = l ? l.id : null;
    this.refocus = true;
    for (const q of this.net.lines) this.applyLine(q);
    this.ground();
    this.hud ||= makeHud(this);
    this.hud.panel();
    return l ? this.info(l) : null;
  }
  info(l) {
    return {
      id: l.id,
      zh: l.zh,
      color: l.color,
      closed: l.closed,
      km: +(l.L / 1000).toFixed(1),
      stations: l.stations
        .filter((q) => q.name)
        .map((q) => {
          const g = q.group || this.net.groups.find((r) => r.other.includes(q)),
            t = new Map();
          for (const o of g
            ? [...g.st, ...g.other]
            : this.net.lines.flatMap((m) => m.stations.filter((s) => Math.hypot(s.x - q.x, s.z - q.z) < 260)))
            if (o.line !== l) t.set(o.line.id, { id: o.line.id, zh: o.line.zh, color: o.line.color });
          return {
            id: q.id,
            name: q.name,
            km: +(q.s / 1000).toFixed(1),
            depth: q.kind === 'under' ? Math.round(q.depth) : 0,
            x: q.x,
            z: q.z,
            transfers: [...t.values()],
          };
        }),
    };
  }
}

/** lab.html?module=/src/systems/metro.js : the four station types next to each other. */
export async function lab(app) {
  const g = [];
  let x = 0;
  for (const [type, color, depth] of [
    ['side', 0xf5a01a, 18],
    ['island', 0xe5383b, 18],
    ['deep', 0x1e9ed8, 36],
    ['lower', 0x1fae8c, 27],
  ]) {
    const r = buildStation({
        type,
        len: 160,
        depth,
        id: 'lab' + type,
        shafts:
          type === 'lower'
            ? [
                [10, 1, 14.4],
                [-10, -1, 14.4],
              ]
            : [],
      }),
      o = new THREE.Mesh(toGeometry(r.mb.finish()), solidMaterial({ tint: color }));
    o.position.set(x, 1, 0);
    o.rotation.y = Math.PI / 2;
    o.position.set(0, 1, x);
    app.scene.add(o);
    x += 34;
    g.push(`${type} ${r.mb.tris} tris`);
  }
  X.uCamPos = G.uCamPos;
  return { center: [0, 4, x / 2 - 17], radius: 80, info: g };
}
