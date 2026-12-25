// Ride-along camera (app.traffic.follow). Modes: 'chase' behind the vehicle, 'driver' from the seat, 'side' beside the front wheel,
// 'above' like a helicopter. Drag looks around, the wheel changes the distance, Escape or a movement key ends the ride.
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
  turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const MODES = ['chase', 'driver', 'side', 'above'];

export class CarRide {
  constructor(traffic) {
    this.tr = traffic;
    this.app = traffic.app;
    this.i = -1;
    this.gen = 0;
    this.mode = 'chase';
    this.yaw = 0;
    this.pitch = 0;
    const L = (this.look = { yaw: 0, pitch: 0, dist: 1, drag: false }),
      el = this.app.renderer.domElement;
    el.addEventListener('pointerdown', () => {
      L.drag = this.on;
    });
    addEventListener('pointerup', () => {
      L.drag = false;
    });
    el.addEventListener('pointermove', (e) => {
      if (!L.drag || !this.on) return;
      L.yaw += e.movementX * 0.003;
      L.pitch = clamp(L.pitch + e.movementY * 0.003, -1, 1.2);
    });
    el.addEventListener(
      'wheel',
      (e) => {
        if (this.on) L.dist = clamp(L.dist * Math.exp(e.deltaY * 0.001), 0.4, 6);
      },
      { passive: true },
    );
    addEventListener('keydown', (e) => {
      if (this.on && e.target?.tagName !== 'INPUT' && /^(Escape|Key[WASDQE]|Arrow)/.test(e.code)) this.stop();
    });
  }
  get on() {
    return this.i >= 0;
  }
  start(i, mode) {
    if (!this.on) {
      const c = this.app.controls;
      if (c) {
        this.was = c.enabled;
        c.enabled = false;
      }
    }
    this.i = i;
    this.gen = this.tr.sim.gen[i];
    this.mode = MODES.includes(mode) ? mode : 'chase';
    Object.assign(this.look, { yaw: 0, pitch: 0, dist: 1 });
    this.fresh = true;
  }
  stop() {
    if (!this.on) return;
    this.i = -1;
    const c = this.app.controls;
    if (c) c.enabled = this.was ?? true;
  }
  /** Moves the camera to the vehicle. Call after the simulation has advanced. */
  update(dt) {
    const S = this.tr.sim,
      p = this.tr.P;
    if (!S.alive[this.i] || S.gen[this.i] !== this.gen) {
      const n = this.tr.pick('near', this.last);
      if (n < 0) return this.stop();
      this.i = n;
      this.gen = S.gen[n];
    } // it drove into a car park or off the map: change to the next one
    if (this.app.controls?.enabled) this.app.controls.enabled = false;
    this.tr.locate(this.i, p);
    this.last = { x: p.x, y: p.y, z: p.z, yaw: Math.atan2(p.fx, p.fz) };
    const L = this.look,
      cam = this.app.camera,
      k = this.fresh || !dt ? 1 : 1 - Math.exp(-dt * 3.2),
      len = S.lenA[this.i],
      h = S.hgt[this.i],
      w = S.wid[this.i],
      yaw = Math.atan2(p.fx, p.fz),
      pit = Math.asin(clamp(p.fy, -0.5, 0.5));
    this.yaw = turn(this.yaw + turn(yaw - this.yaw) * k);
    this.pitch += (pit - this.pitch) * k;
    this.fresh = false;
    let e, a;
    const at = (f, s, u, y = yaw) => [
      p.x + Math.sin(y) * f + Math.cos(y) * s,
      p.y + u + Math.tan(pit) * f,
      p.z + Math.cos(y) * f - Math.sin(y) * s,
    ];
    if (this.mode === 'driver') {
      const u = h > 2.4 ? h * 0.72 : h * 0.86;
      e = at(len / 2 - (h > 2.4 ? 0.1 : len * 0.3), h > 2.4 ? -w * 0.22 : 0, u + (h > 2.4 ? 0 : 0.32));
      a = at(len / 2 + 40, 0, u - 1.2);
    } else if (this.mode === 'side') {
      const y = this.yaw - L.yaw;
      e = at(-len * 0.5 - 1.2, -(w / 2 + 1.7 * L.dist), 1.15, y);
      a = at(len * 1.6, -w * 0.4, 0.9, y);
    } else {
      const up = this.mode === 'above' ? 1.05 : 0.27,
        r = (this.mode === 'above' ? 34 : 6.5 + len * 0.85) * L.dist,
        n = clamp(up + L.pitch, 0.05, 1.5),
        y = this.yaw - L.yaw;
      e = at(-Math.cos(n) * r, 0, h * 0.7 + Math.sin(n) * r, y);
      e[1] = p.y + h * 0.7 + Math.sin(n) * r - this.pitch * Math.cos(n) * r;
      a = at(this.mode === 'above' ? 0 : len * 0.5 + 5, 0, h * 0.75);
    }
    const g = this.app.ground(e[0], e[2]);
    if (Number.isFinite(g) && p.y > g - 2) e[1] = Math.max(e[1], g + 0.6);
    const x = a[0] - e[0],
      y = a[1] - e[1],
      z = a[2] - e[2],
      free = this.mode === 'driver';
    cam.position.set(e[0], e[1], e[2]);
    cam.rotation.set(
      clamp(Math.atan2(y, Math.hypot(x, z)) - (free ? L.pitch : 0), -1.5, 1.5),
      Math.atan2(-x, -z) + (free ? L.yaw : 0),
      0,
    );
    this.app.viewChanged = true;
  }
}
