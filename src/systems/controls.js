// Free camera.
//   drag            orbit around the ground point under the cursor (on the sky: look around)
//   right / Space   drag pans                  wheel      zooms to the cursor, 2 m to 16 km
//   WASD, arrows    fly                        Q / E      down / up         Shift  faster
//   double click    flies to the place         R          turns north
//   touch           one finger pans, two fingers zoom, turn and (moved up or down together) tilt, double tap flies
// API: app.controls.enabled, .mode ('free' | 'flight' | 'walk' | 'tour' | 'ride', can be set), .flyTo({x,y,z,yaw,pitch,fov}, seconds) -> Promise<arrived>,
//      .visit(x, z, { dist, yaw, pitch, seconds }) flies to a place and looks at it, .north(), .cancel(), .easeFov(fov, seconds), .pick(px, py)
// The camera stays above ground and water, climbs over roofs and never forces its own idea on a view that something else has set.
import { worldOf } from './walk.world.js';
import { arc, smooth, nearTurn } from './controls.path.js';
const { min, max, abs, hypot, sin, cos, exp, PI } = Math,
  DEG = 180 / PI,
  CEIL = 16000,
  LOW = 1.75,
  MOVE = {
    KeyW: 1,
    KeyS: 1,
    KeyA: 1,
    KeyD: 1,
    KeyQ: 1,
    KeyE: 1,
    ArrowUp: 1,
    ArrowDown: 1,
    ArrowLeft: 1,
    ArrowRight: 1,
  };
export const typing = (e) => {
  const t = e.target;
  return !!t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
};

export async function create(app) {
  const c = app.camera,
    el = app.renderer.domElement,
    W = worldOf(app),
    k = new Set(),
    V = new app.THREE.Vector3(),
    cb = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: 0 };
  let drag = null,
    wheel = null,
    zoom = 0,
    zv = 0,
    flight = null,
    fovTo = null,
    last = performance.now();
  const pend = { yaw: 0, pitch: 0, x: 0, z: 0 },
    rate = { yaw: 0, pitch: 0, x: 0, z: 0 },
    glide = { yaw: 0, pitch: 0, x: 0, z: 0 },
    P = { x: 0, y: 0, z: 0, d: 1, sky: false },
    seen = new Float64Array(6),
    fingers = new Map();
  let vx = 0,
    vy = 0,
    vz = 0,
    touch = null,
    tap = null,
    space = false,
    turn = null;

  // ---------------------------------------------------------------- picking
  const dir = (px, py) => {
    const r = el.getBoundingClientRect(),
      h = Math.tan((c.fov * PI) / 360);
    return V.set((((px - r.left) / r.width) * 2 - 1) * h * c.aspect, (1 - ((py - r.top) / r.height) * 2) * h, -1)
      .normalize()
      .applyQuaternion(c.quaternion);
  };
  const agl = () => max(2, c.position.y - W.floor(c.position.x, c.position.z));
  /** Point under a screen position, or a point in the air when the cursor is on the sky (sky = true). Far points are brought closer. */
  function pick(px, py) {
    const d = dir(px, py),
      h = agl(),
      q = W.ray(c.position, d),
      lim = min(30000, max(500, h * 14)),
      t = q ? min(q.dist, lim) : max(150, h * 2.5);
    return {
      x: c.position.x + d.x * t,
      y: c.position.y + d.y * t,
      z: c.position.z + d.z * t,
      d: t,
      sky: !q,
      kind: q?.kind || 'sky',
    };
  }
  const grab = (px, py) => Object.assign(P, pick(px, py));

  // ---------------------------------------------------------------- moves. They work on n = the next camera position and on the camera angles
  const n = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  /** Turns by (dy, dp) around a point that keeps its place on the screen. The pitch gives way where the camera would go under ground. */
  function orbit(Q, dy, dp) {
    dp = max(-1.565, min(0.85, n.pitch + dp)) - n.pitch;
    const rx = n.x - Q.x,
      ry = n.y - Q.y,
      rz = n.z - Q.z,
      c0 = cos(n.yaw),
      s0 = sin(n.yaw),
      ax = rx * c0 - rz * s0,
      az = rx * s0 + rz * c0,
      y1 = n.yaw + dy,
      c1 = cos(y1),
      s1 = sin(y1);
    let X, Y, Z;
    const put = (p) => {
      const a = cos(p),
        b = sin(p),
        by = ry * a - az * b,
        bz = ry * b + az * a;
      X = Q.x + ax * c1 + bz * s1;
      Y = Q.y + by;
      Z = Q.z - ax * s1 + bz * c1;
      return Y >= W.floor(X, Z) + LOW;
    };
    if (!put(dp) && dp > 0) {
      let a = 0,
        b = dp;
      if (put(0))
        for (let i = 0; i < 9; i++) {
          const m = (a + b) / 2;
          if (put(m)) a = m;
          else b = m;
        }
      dp = a;
      put(dp);
    }
    n.x = X;
    n.y = Y;
    n.z = Z;
    n.yaw = y1;
    n.pitch += dp;
  }
  /** Keeps the camera out of ground, water and buildings: rides over low roofs, climbs up facades, slides along them in slow flight. */
  function settle(h, fly) {
    const p = c.position;
    n.x = max(-42000, min(42000, n.x));
    n.z = max(-42000, min(42000, n.z));
    n.y = max(W.floor(n.x, n.z) + LOW, min(CEIL, n.y));
    if (n.y > 900) return;
    const top = W.inside(n.x, n.y, n.z, 1);
    if (top === null || W.inside(p.x, p.y, p.z, 0.9) !== null) return;
    if (p.y >= top + 0.9) {
      n.y = max(n.y, top + 1.05);
      return;
    }
    if (fly && top - p.y > 25) {
      for (const [x, z] of [
        [n.x, p.z],
        [p.x, n.z],
      ])
        if (W.inside(x, n.y, z, 1) === null) {
          n.x = x;
          n.z = z;
          n.y = max(n.y, W.floor(x, z) + LOW);
          return;
        }
      n.x = p.x;
      n.z = p.z;
      if (W.inside(n.x, n.y, n.z, 1) !== null) n.y = p.y;
      return;
    }
    n.x = p.x;
    n.z = p.z;
    n.y = min(top + 1.05, p.y + max(30, (top - p.y) * 3) * h);
  }
  /** Distance to the first building in level flight along the unit vector (x, z), up to m metres, for a body 3 m wide. */
  const E = { x: 0, y: 0, z: 0 },
    free = (x, z, m) => {
      if (!W.far.source()) return m;
      V.set(x, 0, z);
      E.y = n.y - 0.9;
      for (const o of [0, 1.5, -1.5]) {
        E.x = n.x - z * o;
        E.z = n.z + x * o;
        m = min(m, W.far.ray(E, V, m));
      }
      return m;
    };
  /** Bends the wanted speed (x, z) of level flight: climbs in time over low buildings, slows down in front of high ones and turns along their walls. */
  function foresee(x, z) {
    want.x = x;
    want.z = z;
    want.up = 0;
    const v = hypot(x, z);
    if (n.y > 900 || v < 1) return want;
    const ux = x / v,
      uz = z / v,
      far = v * 1.1 + 4,
      d = free(ux, uz, far);
    if (d >= far) return want;
    const top = W.inside(n.x + ux * (d + 0.6), n.y - 0.9, n.z + uz * (d + 0.6), 1.7),
      up = (top ?? 1e9) + 2.5 - n.y;
    if (up < 30) {
      const lift = max(9, min(70, v * 1.2)),
        go = min(v, (max(0, d - 2.5) * lift) / max(1, up));
      want.x = ux * go;
      want.z = uz * go;
      want.up = min(lift, 4 + up * 3);
      return want;
    }
    let best = -1;
    for (const t of [0, 0.5, -0.5, 1, -1, 1.45, -1.45]) {
      const c = cos(t),
        q = sin(t),
        dx = ux * c - uz * q,
        dz = ux * q + uz * c,
        g = min(v, max(0, (t ? free(dx, dz, far) : d) - 3) * 1.3) * c;
      if (g > best + 0.5) {
        best = g;
        want.x = dx * g;
        want.z = dz * g;
      }
    }
    return want;
  }
  const want = { x: 0, z: 0, up: 0 };
  const still = () => {
    zoom = zv = vx = vy = vz = 0;
    for (const o of [pend, rate, glide]) o.yaw = o.pitch = o.x = o.z = 0;
  };
  const remember = () => {
    const p = c.position;
    seen[0] = p.x;
    seen[1] = p.y;
    seen[2] = p.z;
    seen[3] = c.rotation.x;
    seen[4] = c.rotation.y;
    seen[5] = c.fov;
  };
  const moved = () => {
    const p = c.position;
    return (
      abs(seen[0] - p.x) + abs(seen[1] - p.y) + abs(seen[2] - p.z) > 1e-4 ||
      abs(seen[3] - c.rotation.x) + abs(seen[4] - c.rotation.y) > 1e-6
    );
  };
  const land = (ok) => {
    const f = flight;
    flight = null;
    f?.done(ok);
  };
  const input = () => {
    if (!flight) return;
    const f = flight,
      a = f.track.at(f.t, {}),
      b = f.track.at(f.t + 0.05, {});
    land(false);
    vx = max(-400, min(400, (b.x - a.x) * 10));
    vy = max(-300, min(300, (b.y - a.y) * 10));
    vz = max(-400, min(400, (b.z - a.z) * 10));
  }; // the flight runs out softly

  const s = {
    enabled: true,
    world: W,
    pick,
    get flying() {
      return !!flight;
    },
    get mode() {
      return app.tour?.active
        ? 'tour'
        : app.walk?.active
          ? 'walk'
          : app.trains?.following || app.traffic?.ride?.on
            ? 'ride'
            : flight
              ? 'flight'
              : 'free';
    },
    set mode(m) {
      if (m === this.mode) return;
      if (m === 'walk') app.walk?.enter();
      else if (m === 'tour') app.tour?.start();
      else {
        app.tour?.stop();
        app.walk?.leave();
        app.trains?.follow?.(null);
      }
    },
    /** Flies to a camera pose on an arc over the city. Angles in degrees as in app.setView; missing values keep what they are. seconds is optional. */
    flyTo(to = {}, seconds) {
      if (flight) land(false);
      still();
      const p = c.position,
        num = (v, d) => (Number.isFinite(+v) && v !== null && v !== undefined ? +v : d),
        a = { x: p.x, y: p.y, z: p.z, yaw: -c.rotation.y * DEG, pitch: c.rotation.x * DEG, fov: c.fov },
        b = {
          x: num(to.x, a.x),
          y: 0,
          z: num(to.z, a.z),
          yaw: num(to.yaw, a.yaw),
          pitch: max(-89.9, min(80, num(to.pitch, a.pitch))),
          fov: num(to.fov, a.fov),
        };
      b.y = max(num(to.y, a.y), W.floor(b.x, b.z) + (to.low ? 0 : 1.2));
      remember();
      fovTo = null;
      return new Promise((done) => {
        flight = { track: arc(W, a, b, seconds), t: 0, done };
      });
    },
    /** Flies to a place on the ground and looks at it from `dist` metres. */
    visit(x, z, { dist = 700, yaw = -c.rotation.y * DEG, pitch = -28, seconds } = {}) {
      const y = max(W.floor(x, z), 0),
        a = yaw / DEG,
        e = pitch / DEG,
        X = x - sin(a) * cos(e) * dist,
        Z = z + cos(a) * cos(e) * dist,
        t = W.top(X, Z, 8);
      return this.flyTo({ x: X, z: Z, y: max(y - sin(e) * dist, t + 12), yaw, pitch }, seconds);
    },
    /** Turns the view to the north around the middle of the screen. */
    north(seconds = 0.9) {
      const r = el.getBoundingClientRect(),
        q = pick(r.left + r.width / 2, r.top + r.height / 2),
        yaw = nearTurn(0, -c.rotation.y * DEG);
      if (abs(yaw) > 0.05) turn = { q, by: yaw / DEG, t: 0, T: seconds, last: 0 };
    },
    cancel() {
      if (flight) land(false);
      turn = fovTo = null;
      still();
    },
    stopGlide: still,
    easeFov(f, seconds = 0.6) {
      fovTo = abs(f - c.fov) > 0.01 ? { a: c.fov, b: f, t: 0, T: max(0.01, seconds) } : null;
    },
    update(dt) {
      const now = performance.now(),
        h = dt > 0 ? min(dt, 0.1) : min(0.05, (now - last) / 1000);
      last = now;
      if (h <= 0) return;
      if (fovTo) {
        fovTo.t += h;
        c.fov = fovTo.a + (fovTo.b - fovTo.a) * smooth(fovTo.t / fovTo.T);
        c.updateProjectionMatrix();
        if (fovTo.t >= fovTo.T) fovTo = null;
      }
      if (moved()) {
        if (flight) land(false);
        turn = null;
        still();
        remember();
      } // somebody else has set the view
      if (flight) {
        const f = flight;
        f.t += h;
        f.track.at(f.t, cb);
        c.position.set(cb.x, cb.y, cb.z);
        c.rotation.set(cb.pitch / DEG, -cb.yaw / DEG, 0);
        if (abs(cb.fov - c.fov) > 1e-3) {
          c.fov = cb.fov;
          c.updateProjectionMatrix();
        }
        remember();
        if (f.t >= f.track.T) land(true);
        return;
      }
      if (!this.enabled) {
        if (drag || k.size) {
          drag = null;
          k.clear();
          fingers.clear();
          touch = null;
        }
        return;
      }
      const p = c.position;
      n.x = p.x;
      n.y = p.y;
      n.z = p.z;
      n.yaw = c.rotation.y;
      n.pitch = c.rotation.x;
      let busy = false,
        fly = false;
      if (turn) {
        turn.t += h;
        const e = smooth(turn.t / turn.T);
        orbit(turn.q, (e - turn.last) * turn.by, 0);
        turn.last = e;
        busy = true;
        if (turn.t >= turn.T) turn = null;
      }
      // drags follow the hand with a short lag; when the hand lets go the motion runs on and fades
      const f = 1 - exp(-h * 22),
        g = exp(-h * 4.5);
      let dy = pend.yaw * f,
        dp = pend.pitch * f,
        dx = pend.x * f,
        dz = pend.z * f;
      pend.yaw -= dy;
      pend.pitch -= dp;
      pend.x -= dx;
      pend.z -= dz;
      if (drag || touch) {
        const w = 1 - exp(-h * 14);
        rate.yaw += (dy / h - rate.yaw) * w;
        rate.pitch += (dp / h - rate.pitch) * w;
        rate.x += (dx / h - rate.x) * w;
        rate.z += (dz / h - rate.z) * w;
      } else {
        dy += glide.yaw * h;
        dp += glide.pitch * h;
        dx += glide.x * h;
        dz += glide.z * h;
        glide.yaw *= g;
        glide.pitch *= g;
        glide.x *= g;
        glide.z *= g;
      }
      if (abs(dy) + abs(dp) > 1e-7) {
        busy = true;
        if (P.sky) {
          n.yaw -= dy;
          n.pitch = max(-1.565, min(1.35, n.pitch - dp));
        } else orbit(P, dy, dp);
      }
      if (abs(dx) + abs(dz) > 1e-6) {
        busy = true;
        n.x += dx;
        n.z += dz;
      }
      if (abs(zoom) + abs(zv) > 1e-5 && wheel) {
        busy = true;
        const w = touch ? 28 : 12,
          b = w * zoom - zv,
          e = exp(-w * h),
          r = (zoom + b * h) * e,
          z = zoom - r;
        zv = (w * (zoom + b * h) - b) * e;
        zoom = r;
        zoomBy(z);
      } // critically damped: the speed has no jumps
      const boost = k.has('ShiftLeft') || k.has('ShiftRight') ? 3.5 : 1,
        on = (a, b) => (k.has(a) || k.has(b) ? 1 : 0),
        mx = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'),
        mz = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'),
        my = on('KeyE') - on('KeyQ');
      if (mx || my || mz || abs(vx) + abs(vy) + abs(vz) > 0.02) {
        busy = fly = true;
        const a = cos(n.yaw),
          b = sin(n.yaw),
          sp = min(2600, 13 + agl() * 0.85) * boost,
          l = 1 / max(1, hypot(mx, mz)),
          w = 1 - exp(-h * (mx || my || mz ? 6 : 4.5));
        const q = foresee((a * mx - b * mz) * sp * l, (-b * mx - a * mz) * sp * l);
        vx += (q.x - vx) * w;
        vz += (q.z - vz) * w;
        const up = my * sp * 0.7;
        vy += ((q.up > 0 ? max(up, q.up) : up) - vy) * w;
        n.x += vx * h;
        n.y += vy * h;
        n.z += vz * h;
      }
      if (!busy) {
        remember();
        return;
      }
      settle(h, fly);
      p.set(n.x, n.y, n.z);
      c.rotation.set(n.pitch, n.yaw, 0);
      c.updateMatrixWorld();
      remember();
    },
  };
  /** One step of zoom towards (z < 0) or away from the point picked at the cursor. */
  function zoomBy(z) {
    const Q = wheel,
      rx = n.x - Q.x,
      ry = n.y - Q.y,
      rz = n.z - Q.z,
      d = hypot(rx, ry, rz) || 1;
    let q = max(2.2, d * exp(z)) / d;
    if (z > 0 && ry > 0) q = min(q, 1 + (max(0, CEIL - n.y) * 0.11) / ry);
    n.x = Q.x + rx * q;
    n.y = Q.y + ry * q;
    n.z = Q.z + rz * q;
    if (z > 0 && !Q.sky) {
      const want = -(9 + 41 * smooth(Math.log10(max(30, n.y) / 30) / 2.4)) / DEG;
      if (n.pitch > want) orbit(Q, 0, (want - n.pitch) * (1 - exp(-z * 1.1)));
    } // the way up looks down a little more, like leaving in a balloon
  }

  // ---------------------------------------------------------------- mouse
  const live = () => s.enabled;
  addEventListener('keydown', (e) => {
    if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Space') {
      if (live() && (e.target === document.body || e.target === el)) e.preventDefault();
      space = true;
      return;
    }
    if (!live()) return;
    if (e.code === 'KeyR' && !e.repeat) {
      input();
      s.north();
    }
    if (MOVE[e.code]) {
      if (!e.repeat) {
        input();
        turn = null;
      }
      k.add(e.code);
      if (e.code.startsWith('Arrow')) e.preventDefault();
    } else if (e.code.startsWith('Shift')) k.add(e.code);
  });
  addEventListener('keyup', (e) => {
    k.delete(e.code);
    if (e.code === 'Space') space = false;
  });
  addEventListener('blur', () => {
    k.clear();
    space = false;
    release();
  });
  const begin = (pan, x, y, id) => {
    input();
    turn = null;
    still();
    drag = { pan, x, y, id, t: performance.now() };
    grab(x, y);
    el.style.cursor = 'grabbing';
  };
  /** Hands the present speed over to the glide. */
  const release = () => {
    if (!drag && !touch) return;
    if (performance.now() - (drag || touch).t < 90) {
      Object.assign(glide, rate);
      pend.yaw = pend.pitch = pend.x = pend.z = 0;
    }
    drag = touch = null;
    el.style.cursor = '';
  };
  /** The ground point P follows the hand to the screen position (px, py). Near the horizon, where that would run away, the last motion (dx, dy) counts instead. */
  const panTo = (px, py, dx, dy) => {
    const p = c.position,
      d = dir(px, py);
    if (p.y > P.y + 0.5 && d.y < -0.09 && !P.sky) {
      const t = (P.y - p.y) / d.y;
      if (t < P.d * 2.5 + 20) {
        pend.x = P.x - p.x - d.x * t;
        pend.z = P.z - p.z - d.z * t;
        return;
      }
    }
    const a = cos(c.rotation.y),
      b = sin(c.rotation.y),
      m = (max(3, hypot(p.x - P.x, p.y - P.y, p.z - P.z)) * 2 * Math.tan((c.fov * PI) / 360)) / el.clientHeight,
      f = (dy * m) / max(0.32, abs(sin(c.rotation.x)));
    pend.x += -a * dx * m - b * f;
    pend.z += b * dx * m - a * f;
  };
  const turnBy = (dx, dy) => {
    const q = P.sky ? c.fov / 50 : 1;
    pend.yaw -= dx * 0.0042 * q;
    pend.pitch -= dy * 0.0034 * q;
  };
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('pointerdown', (e) => {
    if (!live()) return;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic event */
    }
    if (e.pointerType === 'touch') {
      finger(e, 0);
      return;
    }
    if (e.button === 1) e.preventDefault();
    begin(e.button !== 0 || space, e.clientX, e.clientY, e.pointerId);
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') {
      if (fingers.has(e.pointerId)) finger(e, 1);
      return;
    }
    if (!drag || !live() || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    drag.t = performance.now();
    if (drag.pan) panTo(e.clientX, e.clientY, dx, dy);
    else turnBy(dx, dy);
  });
  for (const n of ['pointerup', 'pointercancel'])
    el.addEventListener(n, (e) => {
      if (e.pointerType === 'touch') finger(e, 2);
      else if (drag && e.pointerId === drag.id) release();
    });
  el.addEventListener('dblclick', (e) => {
    if (live()) go(e.clientX, e.clientY);
  });
  el.addEventListener(
    'wheel',
    (e) => {
      if (!live()) return;
      e.preventDefault();
      input();
      turn = null;
      const t = performance.now(),
        d = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1) * (e.ctrlKey ? 4 : 1);
      if (
        !wheel ||
        t - wheel.t > 260 ||
        hypot(e.clientX - wheel.px, e.clientY - wheel.py) > 6 ||
        (zoom && zoom > 0 !== d > 0)
      ) {
        zoom = 0;
        wheel = pick(e.clientX, e.clientY);
      }
      wheel.t = t;
      wheel.px = e.clientX;
      wheel.py = e.clientY;
      zoom = max(-2.4, min(2.4, zoom + max(-240, min(240, d)) * 0.0019));
    },
    { passive: false },
  );
  /** Flies up to whatever is under the cursor and keeps looking at it. */
  function go(px, py) {
    const q = pick(px, py);
    if (q.sky) return;
    const a = -c.rotation.y,
      e = max(-0.75, min(-0.3, c.rotation.x)),
      d = max(70, min(900, q.d * 0.38));
    s.flyTo({
      x: q.x - sin(a) * cos(e) * d,
      y: q.y - sin(e) * d,
      z: q.z + cos(a) * cos(e) * d,
      yaw: a * DEG,
      pitch: e * DEG,
    });
  }

  // ---------------------------------------------------------------- fingers
  function finger(e, what) {
    const t = performance.now(),
      F = fingers;
    if (what === 2) {
      const f = F.get(e.pointerId);
      F.delete(e.pointerId);
      if (f && F.size === 0) {
        const quick = t - f.t0 < 260 && hypot(e.clientX - f.x0, e.clientY - f.y0) < 12;
        if (quick && tap && t - tap.t < 340 && hypot(tap.x - e.clientX, tap.y - e.clientY) < 34) {
          tap = null;
          touch = null;
          go(e.clientX, e.clientY);
          return;
        }
        tap = quick ? { t, x: e.clientX, y: e.clientY } : null;
        release();
      } else if (F.size === 1 && touch) {
        release();
        const r = [...F.values()][0];
        r.rx = r.x;
        r.ry = r.y;
      }
      return;
    } // the finger that stays down lets the motion run out until it moves on
    if (!live()) return;
    if (what === 0) {
      F.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: t });
      if (F.size < 3) hold();
      return;
    }
    const f = F.get(e.pointerId);
    f.x = e.clientX;
    f.y = e.clientY;
    if (!touch) {
      if (F.size === 1 && hypot(f.x - f.rx, f.y - f.ry) > 10) hold();
      return;
    }
    touch.t = t;
    if (F.size === 1) {
      panTo(f.x, f.y, f.x - touch.x, f.y - touch.y);
      touch.x = f.x;
      touch.y = f.y;
      return;
    }
    if (F.size !== 2) return;
    const m = spread(),
      T = touch;
    if (!T.kind) {
      const zoomed = abs(Math.log(m.d / T.d0)) * m.d,
        turned = abs(turnOf(m.a, T.a0)) * m.d * 0.5,
        up = abs(m.y - T.y0);
      if (max(zoomed, turned, up) < 9) return;
      T.kind = up > 1.6 * max(zoomed, turned) ? 'tilt' : 'pinch';
      Object.assign(T, m);
      return;
    } // the way to the decision is not made up for
    if (T.kind === 'tilt') pend.pitch -= (m.y - T.y) * 0.0042;
    else {
      zoom = max(-2.4, min(2.4, zoom + Math.log(T.d / m.d)));
      wheel = P;
      pend.yaw += turnOf(m.a, T.a);
      panTo(m.x, m.y, m.x - T.x, m.y - T.y);
    }
    Object.assign(T, m);
  }
  const turnOf = (a, b) => a - b - Math.round((a - b) / (2 * PI)) * 2 * PI;
  const spread = () => {
    const [a, b] = [...fingers.values()];
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      d: max(20, hypot(a.x - b.x, a.y - b.y)),
      a: Math.atan2(b.y - a.y, b.x - a.x),
    };
  };
  /** Starts a new gesture with the fingers that are down. */
  function hold() {
    input();
    turn = null;
    still();
    const m = fingers.size > 1 ? spread() : [...fingers.values()][0];
    touch = { ...m, kind: '', d0: m.d, a0: m.a, y0: m.y, t: performance.now() };
    grab(m.x, m.y);
  }
  remember();
  return s;
}
