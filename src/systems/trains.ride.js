// Ride-along camera of the trains (app.trains.follow). Modes: 'chase' beside the head of the train, 'cab' driver's view, 'side' out
// of a window, 'track' from fixed places beside the line. Drag looks around, the wheel changes the distance, Escape or a movement key
// ends the ride. The chase and track cameras keep out of buildings: they test the blocks of the streamed cells and pick a free side.
import { lateral, position, railLift } from '../../core/railops.js';

const EYE = { hsr: 2.5, tram: 2.0, monorail: 2.1 },
  WINDOW = { hsr: 3.4 },
  RADIUS = { hsr: 42, tram: 17, mountain: 27, monorail: 30 }; // metres above the rails; the window seat of high-speed trains looks over the noise barriers
// chase positions in order of preference: [azimuth from the running direction, elevation, distance]; positive azimuth = outer side of the
// line. Between tall houses only the corridor of the line itself is free: the last ones stand close to the train right above the track.
const FREE = [
    [0.62, 0.26, 1],
    [-0.62, 0.26, 1],
    [0.34, 0.2, 1],
    [-0.34, 0.2, 1],
    [0.62, 0.55, 1],
    [-0.62, 0.55, 1],
    [0.45, 0.35, 0.62],
    [-0.45, 0.35, 0.62],
    [0.16, 0.26, 1],
    [-0.16, 0.26, 1],
    [0.12, 0.34, 0.7],
    [-0.12, 0.34, 0.7],
    [0.1, 0.55, 0.7],
  ],
  HALL = [
    [0.2, 0.12, 1],
    [-0.2, 0.12, 1],
  ];
const POSTS = [
  [13, 4.5],
  [-13, 4.5],
  [9, 6],
  [-9, 6],
  [13, 11],
  [-13, 11],
  [7, 17],
]; // beside the track: [metres left, height]
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
  cut = [0, 1];
/** Cuts the part of the way from u to v that lies between lo and hi out of the range `cut`. */
function slab(u, v, lo, hi) {
  const d = v - u;
  if (Math.abs(d) < 1e-6) {
    if (u < lo || u > hi) cut[1] = -1;
    return;
  }
  const m = (lo - u) / d,
    n = (hi - u) / d;
  cut[0] = Math.max(cut[0], Math.min(m, n));
  cut[1] = Math.min(cut[1], Math.max(m, n));
}

export class Ride {
  constructor(app) {
    this.app = app;
    this.t = null;
    this.mode = 'chase';
    this.look = { yaw: 0, pitch: 0, dist: 1, drag: false };
    this.pose = null;
    this.wait = 0;
    this.cells = new Set();
    app.tiles?.onCell?.((ev, c) => {
      if (ev === 'show' && c.lod === 0 && c.data?.blocks?.length) this.cells.add(c);
      else this.cells.delete(c);
    });
    const el = app.renderer.domElement,
      L = this.look;
    el.addEventListener('pointerdown', () => {
      L.drag = !!this.t;
    });
    addEventListener('pointerup', () => {
      L.drag = false;
    });
    el.addEventListener('pointermove', (e) => {
      if (!L.drag || !this.t) return;
      L.yaw += e.movementX * 0.003;
      L.pitch = clamp(L.pitch + e.movementY * 0.003, -1.2, 1.2);
    });
    el.addEventListener(
      'wheel',
      (e) => {
        if (this.t) L.dist = clamp(L.dist * Math.exp(e.deltaY * 0.001), 0.35, 8);
      },
      { passive: true },
    );
    addEventListener('keydown', (e) => {
      if (this.t && e.target?.tagName !== 'INPUT' && /^(Escape|Key[WASDQE]|Arrow)/.test(e.code)) this.stop();
    });
  }
  start(t, mode) {
    const { walk, tour, controls } = this.app;
    if (!this.t) {
      if (tour?.active) tour.stop({ quiet: true });
      if (walk?.active) walk.leave({ fly: false });
      controls?.cancel?.();
      this.hold(true);
    }
    this.t = t;
    this.mode = mode;
    Object.assign(this.look, { yaw: 0, pitch: 0, dist: 1 });
    this.pose = null;
    this.post = null;
  }
  stop() {
    if (!this.t) return;
    this.t = null;
    this.hold(false);
  }
  /** The free camera rests during the ride. */
  hold(on) {
    const c = this.app.controls;
    if (!c) return;
    if (on) {
      this.was = c.enabled;
      c.enabled = false;
    } else c.enabled = this.was ?? true;
  }

  /** True when the straight line between two points runs through a building (1.5 m of air included). */
  blocked(a, b) {
    const x0 = Math.min(a[0], b[0]),
      x1 = Math.max(a[0], b[0]),
      z0 = Math.min(a[2], b[2]),
      z1 = Math.max(a[2], b[2]),
      low = Math.min(a[1], b[1]);
    for (const c of this.cells) {
      const X = c.tx * 500 - 24000 + (c.q & 1) * 250,
        Z = c.tz * 500 - 24000 + (c.q >> 1) * 250;
      if (x1 < X - 40 || x0 > X + 290 || z1 < Z - 40 || z0 > Z + 290) continue;
      for (const q of c.data.blocks) {
        const r = (q.w + q.d) / 2 + 2;
        if (low > q.y1 + 1 || x1 < q.x - r || x0 > q.x + r || z1 < q.z - r || z0 > q.z + r) continue;
        const sn = Math.sin(q.yaw),
          cs = Math.cos(q.yaw),
          ax = a[0] - q.x,
          az = a[2] - q.z,
          bx = b[0] - q.x,
          bz = b[2] - q.z;
        cut[0] = 0;
        cut[1] = 1;
        slab(ax * cs - az * sn, bx * cs - bz * sn, -q.w / 2 - 1.5, q.w / 2 + 1.5);
        slab(ax * sn + az * cs, bx * sn + bz * cs, -q.d / 2 - 1.5, q.d / 2 + 1.5);
        slab(a[1], b[1], q.y0 - 1, q.y1 + 1);
        if (cut[0] < cut[1]) return true;
      }
    }
    return false;
  }
  /** Moves the camera. Call after app.time has advanced. */
  update(dt, time) {
    const { op, tr } = this.t,
      o = position(op, tr, time, this.t.o),
      P = op.path,
      L = this.look,
      cam = this.app.camera,
      h = tr.len / 2,
      dir = o.state === 'turn' && o.left < 6 ? -o.dir : o.dir,
      f = o.s + dir * h,
      eye = EYE[op.kind] || 2.6;
    if (this.app.controls?.enabled) this.app.controls.enabled = false; // the control system may have started later than the ride
    const pt = (s) => {
        const b = [0, 0, 0];
        P.at(s, lateral(op, o.sv, o.dir, s), b);
        b[1] += railLift(op, s);
        return b;
      },
      out = (lateral(op, o.sv, o.dir, f) >= 0 ? 1 : -1) * dir;
    let e, a;
    if (this.mode === 'cab') {
      e = pt(f - dir * 0.2);
      a = pt(f + dir * 45);
      e[1] += eye;
      a[1] += eye - 1.2;
    } else if (this.mode === 'side') {
      const s = o.s + dir * h * 0.35,
        q = pt(s),
        w = pt(s + dir * 4),
        dx = w[0] - q[0],
        dz = w[2] - q[2],
        l = Math.hypot(dx, dz) || 1,
        X = (dz / l) * out,
        Z = (-dx / l) * out;
      e = [q[0] + X * 1.62, q[1] + (WINDOW[op.kind] || 2.45), q[2] + Z * 1.62];
      a = [e[0] + dx * 3 + X * 40, e[1] - 3, e[2] + dz * 3 + Z * 40];
    } else if (this.mode === 'track') {
      a = pt(o.s + dir * h * 0.8);
      a[1] += 1.5;
      e = this.trackside(o, dir, pt, a);
    } else {
      const b = Math.min(14, h);
      a = pt(f - dir * b);
      a[1] += 2.2;
      e = this.chase(o, dir, dt, out, f, b, pt, a);
    }
    const x = a[0] - e[0],
      y = a[1] - e[1],
      z = a[2] - e[2],
      free = this.mode === 'cab' || this.mode === 'side'; // looking around turns the head there, elsewhere the camera swings around the train
    cam.position.set(e[0], e[1], e[2]);
    cam.rotation.set(
      clamp(Math.atan2(y, Math.hypot(x, z)) + (free ? L.pitch : 0), -1.5, 1.5),
      Math.atan2(-x, -z) + (free ? L.yaw : 0),
      0,
    );
    this.app.viewChanged = true;
  }
  chase(o, dir, dt, out, f, back, pt, a) {
    const { op, tr } = this.t,
      L = this.look,
      w = pt(f + dir * 40),
      v = pt(f - dir * Math.min(60, tr.len)),
      th = Math.atan2(w[0] - v[0], w[2] - v[2]),
      r = (RADIUS[op.kind] || 34) * L.dist; // heading from points ahead and behind: soft in curves
    const at = (c, [phi, el, far]) => {
      const k = th + phi * out + L.yaw,
        n = clamp(el - L.pitch, -0.1, 1.45),
        d = r * far,
        q = Math.cos(n) * d;
      return [c[0] + Math.sin(k) * q, c[1] + 1 + Math.sin(n) * d, c[2] + Math.cos(k) * q];
    };
    this.wait -= dt;
    if (!this.pose || this.wait < 0) {
      // twice a second: the first position with a free view of the train now and two seconds later
      const hall =
          op.kind !== 'tram' &&
          op.stations.some((q) => {
            let d = f - q.s;
            if (op.path.closed) d -= Math.round(d / op.path.L) * op.path.L;
            return Math.abs(d) < q.len / 2 + 45;
          }),
        c2 = pt(f + dir * (o.v * 2 - back));
      c2[1] += 2.2;
      let best = null,
        cost = 1e9;
      (hall ? [...HALL, ...FREE] : FREE).forEach((c, i) => {
        const q =
          i +
          (this.blocked(a, at(a, c)) ? (Math.abs(c[0]) < 0.15 ? 40 : 60) : 0) +
          (o.v > 1 && this.blocked(c2, at(c2, c)) ? 20 : 0) -
          (this.goal && c[0] === this.goal[0] && c[1] === this.goal[1] ? 1.5 : 0);
        if (q < cost) {
          cost = q;
          best = c;
        }
      });
      this.goal = best;
      this.wait = 0.5;
    }
    const g = this.goal;
    if (!this.pose || !dt) this.pose = [...g];
    else {
      const k = 1 - Math.exp(-dt * 1.6);
      this.pose[0] += (g[0] - this.pose[0]) * k;
      this.pose[1] += (g[1] - this.pose[1]) * k;
      this.pose[2] += (g[2] - this.pose[2]) * k;
    }
    const e = at(a, this.pose),
      gy = this.app.ground(e[0], e[2]);
    if (Number.isFinite(gy)) e[1] = Math.max(e[1], gy + 2);
    return e;
  }
  /** Fixed camera places every 420 m; the train passes, then the picture cuts to the next one. */
  trackside(o, dir, pt, a) {
    const g = Math.floor((o.s * dir) / 420) * 420 + 300,
      k = `${this.t.tr.id}|${dir}|${g}`;
    if (this.post?.k === k && (this.post.ok || (this.post.n += 1) % 30)) return this.post.e;
    const q = pt(g * dir),
      w = pt(g * dir + dir * 5),
      dx = w[0] - q[0],
      dz = w[2] - q[2],
      l = Math.hypot(dx, dz) || 1,
      c = [q[0], q[1] + 2, q[2]];
    let e = null,
      ok = false;
    for (const [d, y] of POSTS) {
      const p = [q[0] + (dz / l) * d, q[1] + y, q[2] - (dx / l) * d],
        gy = this.app.ground(p[0], p[2]);
      if (Number.isFinite(gy)) p[1] = Math.max(p[1], gy + 2);
      e ??= p;
      if (!this.blocked(c, p) && !this.blocked(a, p)) {
        e = p;
        ok = true;
        break;
      }
    }
    this.post = { k, e, ok, n: 0 };
    return e;
  }
}
