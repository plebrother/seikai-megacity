// 街头漫步: walking through the city at eye height.
//   WASD / arrows walk, Shift runs, mouse drag looks around (L or a double click locks the pointer), wheel or V: third person,
//   low rails, walls and ledges are climbed over when the walker keeps pushing against them, E steps onto a train, a tram or a staircase / escalator and off again, Esc ends the walk. Touch: left half of the screen moves, right half looks.
// API: app.walk.enter(x?, z?, { yaw, seconds }) -> Promise<arrived>, .leave({ fly: true }), .active, .position { x, y, z }, .yaw, .pitch, .dist (0 = first person),
//      .riding (train record or null), .hint (what E would do now, '' when nothing), .interact(), .lock()
import { worldOf } from './walk.world.js';
import { Avatar } from './walk.avatar.js';
import { typing } from './controls.js';
import { smooth } from './controls.path.js';
import { ROADS as R } from '../../core/constants.js';
import { position, carPose } from '../../core/railops.js';
const { min, max, abs, hypot, sin, cos, exp, PI, atan2 } = Math,
  DEG = 180 / PI,
  EYE = 1.65,
  STEP = 0.45,
  RAD = 0.32,
  WALK = 2.3,
  RUN = 6.8,
  FOV = 62,
  SUB = 0.2;
const FLOOR = { tram: 0.42, monorail: 1.15, hsr: 1.3 }; // car floor above the rail
const wrap = (a) => a - Math.round(a / (2 * PI)) * 2 * PI;

export async function create(app) {
  const c = app.camera,
    el = app.renderer.domElement,
    W = worldOf(app),
    k = new Set(),
    F = [],
    S = { x: 0, y: 0, kind: 0 },
    body = { x: 0, y: 0, z: 0 },
    near = { on: false, x: 0, y: 0, z: 0, k: 0 },
    q = { x: 0, z: 0 };
  let phase = '',
    token = 0,
    vx = 0,
    vz = 0,
    ry = 0,
    rx = 0,
    eye = 0,
    kind = 0,
    bob = 0,
    sway = 0,
    dist = 0,
    distTo = 0,
    look = null,
    stick = null,
    ride = null,
    glide = null,
    hintT = 0,
    avatar = null,
    turnTo = 0,
    stuck = 0,
    hop = null;

  // ---------------------------------------------------------------- what carries and what stops a person
  /** Surface a person at height `feet` would stand on at (x, z). Writes S and returns true, or false where nobody can go. */
  function stand(x, z, feet, from) {
    if (!W.loaded(x, z)) return false;
    W.floors(x, z, F);
    let y = -1e9,
      t = 0;
    for (let i = 0; i < F.length; i += 2)
      if (F[i] <= feet + STEP && F[i] > y) {
        y = F[i];
        t = F[i + 1];
      }
    if (y < -1e8 || feet - y > (from === 0 ? 1.2 : 0.6)) return false;
    if (t === 0) {
      const w = W.water(x, z);
      if (w !== null && w > y + 0.35) return false;
    }
    S.y = y;
    S.kind = t;
    return true;
  }
  /** Moves q out of buildings and landmark walls. */
  function push(y) {
    for (let it = 0; it < 3; it++) {
      let hit = false;
      W.blocks(q.x, q.z, RAD, (b) => {
        if (y + 1.7 < b.y0 || y + STEP > b.y1) return;
        const dx = q.x - b.x,
          dz = q.z - b.z,
          u = dx * b.c - dz * b.s,
          v = dx * b.s + dz * b.c,
          eu = abs(u) - b.hx,
          ev = abs(v) - b.hz;
        let a = 0,
          e = 0;
        if (eu <= 0 && ev <= 0) {
          if (max(eu, ev) < -1.2) return;
          if (eu > ev) a = (u < 0 ? -1 : 1) * (RAD - eu);
          else e = (v < 0 ? -1 : 1) * (RAD - ev);
        } else {
          const pu = max(0, eu),
            pv = max(0, ev),
            d = hypot(pu, pv);
          if (d >= RAD) return;
          a = ((u < 0 ? -1 : 1) * pu * (RAD - d)) / d;
          e = ((v < 0 ? -1 : 1) * pv * (RAD - d)) / d;
        }
        q.x += a * b.c + e * b.s;
        q.z += -a * b.s + e * b.c;
        hit = true;
      });
      W.walls(q.x, q.z, y, (ax, az, bx, bz) => {
        const ux = bx - ax,
          uz = bz - az,
          l = ux * ux + uz * uz,
          t = l > 1e-9 ? max(0, min(1, ((q.x - ax) * ux + (q.z - az) * uz) / l)) : 0,
          dx = q.x - ax - ux * t,
          dz = q.z - az - uz * t,
          d = hypot(dx, dz);
        if (d >= RAD || d < 1e-6) return;
        q.x += (dx / d) * (RAD - d);
        q.z += (dz / d) * (RAD - d);
        hit = true;
      });
      if (!hit) return;
    }
  }
  /** Is a shoulder over nothing but ground that is too high to step on, or too deep to climb down (retaining walls, brinks with a railing)? */
  function tight(x, z, y, dx, dz) {
    for (const s of [1, -1]) {
      W.floors(x - dz * s * 0.28, z + dx * s * 0.28, F);
      let ok = !F.length;
      for (let i = 0; i < F.length; i += 2) if (F[i] > y - 1.35 && F[i] <= y + STEP) ok = true;
      if (!ok) return s;
    }
    return 0;
  }
  /** One short step. Slides along edges and railings: the first direction near the wanted one that has a floor is taken. */
  function advance(dx, dz) {
    const l = hypot(dx, dz),
      N = near;
    if (l < 1e-6) return;
    N.on = false;
    for (const a of [0, 0.3, -0.3, 0.6, -0.6, 0.95, -0.95, 1.3, -1.3]) {
      const f = cos(a),
        s = sin(a);
      q.x = body.x + (dx * f - dz * s) * f;
      q.z = body.z + (dx * s + dz * f) * f;
      push(body.y);
      if ((q.x - body.x) * dx + (q.z - body.z) * dz < -1e-5 * l) continue;
      if (hypot(q.x - body.x, q.z - body.z) > l + 0.4 || !stand(q.x, q.z, body.y, kind)) continue;
      const y = S.y,
        t = S.kind;
      if (!tight(q.x, q.z, y, dx / l, dz / l)) {
        body.x = q.x;
        body.z = q.z;
        body.y = y;
        kind = t;
        return;
      }
      if (!N.on) {
        N.on = true;
        N.x = q.x;
        N.z = q.z;
        N.y = y;
        N.k = t;
      }
    }
    const side = N.on ? tight(body.x, body.z, body.y, dx / l, dz / l) : 0;
    if (side) {
      const w = min(l, 0.05),
        x = N.x + (dz / l) * side * w,
        z = N.z - (dx / l) * side * w;
      if (stand(x, z, N.y, N.k) && tight(x, z, S.y, dx / l, dz / l) !== -side) {
        N.x = x;
        N.z = z;
        N.y = S.y;
        N.k = S.kind;
      }
      body.x = N.x;
      body.z = N.z;
      body.y = N.y;
      kind = N.k;
      return;
    } // already on the brink: away from it little by little, unless the path is too narrow
    vx *= 0.5;
    vz *= 0.5;
  }
  /** Whoever keeps pushing against a knee-high to waist-high obstacle climbs over it, or up and down a ledge of about a metre: a guard rail, a quay step, a low wall.
   *  (dx, dz) = unit vector of the wish. Private gardens stay private, and nobody climbs into water. */
  function climb(dx, dz) {
    let top = body.y,
      inside = false,
      deep = false;
    W.blocks(body.x, body.z, RAD, (b, d) => {
      if (b.yard) inside = true;
      if (d < 0.2 && b.y0 < body.y + 1.7 && b.y1 > body.y + STEP) deep = true;
    });
    if (deep)
      for (let r = 0.2; r < 3.2; r += 0.2)
        for (let i = 0; i < 16; i++) {
          // caught inside of something (a lot that arrived late): out by the shortest way, forwards first
          const t = ((i + 1) >> 1) * (i & 1 ? 1 : -1) * (PI / 8),
            x = body.x + (dx * cos(t) - dz * sin(t)) * r,
            z = body.z + (dx * sin(t) + dz * cos(t)) * r;
          q.x = x;
          q.z = z;
          push(body.y);
          if (hypot(q.x - x, q.z - z) > 0.02 || !stand(x, z, body.y, 0)) continue;
          hop = { x0: body.x, y0: body.y, z0: body.z, x, y: S.y, z, k: S.kind, t: 0, T: 0.35, up: 0 };
          vx = vz = 0;
          return true;
        }
    for (let d = 0.2; d < 2.3; d += 0.1) {
      const x = body.x + dx * d,
        z = body.z + dz * d;
      let bad = false;
      W.blocks(x, z, 0.12, (b) => {
        if (b.y0 > body.y + 1.7 || b.y1 < body.y + STEP) return;
        if (b.y1 > body.y + 1.15 || ((b.lot || b.yard) && !inside)) bad = true;
        else top = max(top, b.y1);
      });
      if (!bad)
        W.walls(x, z, body.y + 0.65, (ax, az, bx, bz) => {
          const ux = bx - ax,
            uz = bz - az,
            l = ux * ux + uz * uz,
            t = l > 1e-9 ? max(0, min(1, ((x - ax) * ux + (z - az) * uz) / l)) : 0;
          if (hypot(x - ax - ux * t, z - az - uz * t) < 0.15) bad = true;
        });
      if (bad) return false;
      if (d < 0.65 || !W.loaded(x, z)) continue;
      W.floors(x, z, F);
      let y = null,
        t = 0;
      for (let i = 0; i < F.length; i += 2)
        if (F[i] <= body.y + 0.95 && F[i] >= body.y - 1.35 && (y === null || F[i] > y)) {
          y = F[i];
          t = F[i + 1];
        }
      if (y === null) continue;
      const w = t === 0 ? W.water(x, z) : null;
      if (w !== null && w > y + 0.1) return false;
      q.x = x;
      q.z = z;
      push(y);
      if (hypot(q.x - x, q.z - z) > 0.02) continue;
      hop = {
        x0: body.x,
        y0: body.y,
        z0: body.z,
        x,
        y,
        z,
        k: t,
        t: 0,
        T: 0.45 + d * 0.14 + abs(y - body.y) * 0.12,
        up: max(top, y, body.y) + 0.06,
      };
      vx = vz = 0;
      return true;
    }
    return false;
  }
  function hopOn(h) {
    const p = hop;
    p.t = min(1, p.t + h / p.T);
    const e = smooth(p.t),
      l = p.y0 + (p.y - p.y0) * e,
      m = p.up - (p.y0 + p.y) / 2;
    body.x = p.x0 + (p.x - p.x0) * e;
    body.z = p.z0 + (p.z - p.z0) * e;
    body.y = l + max(0, m) * 4 * e * (1 - e);
    kind = p.k;
    if (p.t >= 1) {
      body.y = p.y;
      hop = null;
    }
  }
  /** Back onto the nearest surface when the ground has changed under the feet (another level of detail, a corrected height). */
  function ground() {
    if (hop) return;
    if (stand(body.x, body.z, body.y, 0)) {
      body.y = S.y;
      kind = S.kind;
      return;
    }
    if (!W.loaded(body.x, body.z)) return;
    W.floors(body.x, body.z, F);
    let y = null;
    for (let i = 0; i < F.length; i += 2)
      if (y === null || abs(F[i] - body.y) < abs(y - body.y)) {
        y = F[i];
        kind = F[i + 1];
      }
    if (y !== null) body.y = y;
  }

  // ---------------------------------------------------------------- trains
  const O = {},
    C = {};
  /** The car nearest to a point: { t, i, u, v } with u along and v across the car, or null. */
  function carAt(x, y, z, reach) {
    const T = app.trains;
    if (!T?.near || !T.net?.byId) return null;
    let best = null;
    for (const r of T.near(x, z, reach + 30, 5)) {
      if (r.underground || r.kind === 'freight') continue;
      const tr = T.net.byId.get(r.id),
        op = tr?.op;
      if (!op) continue;
      position(op, tr, T.time, O);
      for (let i = 0; i < tr.cars.length; i++) {
        carPose(op, tr, O, i, C);
        if (!C.on || C.st === 'T') continue;
        const dx = x - C.x,
          dz = z - C.z,
          l = hypot(C.fx, C.fz) || 1,
          fx = C.fx / l,
          fz = C.fz / l,
          u = dx * fx + dz * fz,
          v = dx * fz - dz * fx,
          h = tr.cars[i].len / 2,
          d = hypot(max(0, abs(u) - h + 1), v),
          up = C.y + (FLOOR[op.kind] ?? 1.1) - y;
        if (abs(up) > 2.2 || d > reach) continue;
        if (!best || d < best.d)
          best = { d, tr, op, i, u: max(1 - h, min(h - 1, u)), v: max(-0.9, min(0.9, v)), speed: O.v, rec: r };
      }
    }
    return best;
  }
  function board(b) {
    ride = { ...b, off: wrap(ry - yawOf(b)) };
    const dir = O.dir < 0 ? -1 : 1,
      half = b.tr.cars[b.i].len / 2;
    ride.v = b.v < 0 ? -0.8 : 0.8;
    ride.u = max(-half * 0.55, min(half * 0.55, b.u));
    ride.turn = wrap((dir > 0 ? 0 : PI) + (b.v < 0 ? -1 : 1) * dir * 1.15 - ride.off);
    vx = vz = 0;
    phase = 'ride';
    ride.k = 0; // to the window, looking out and a little ahead
    ride.from = [c.position.x, c.position.y, c.position.z];
  }
  const yawOf = (b) => {
    position(b.op, b.tr, app.trains.time, O);
    carPose(b.op, b.tr, O, b.i, C);
    return atan2(-C.fx, -C.fz);
  };
  function alight() {
    const b = ride;
    yawOf(b);
    if (O.v > 2) {
      tell('列车行驶中，停稳后按 E 下车', 2);
      return;
    }
    const l = hypot(C.fx, C.fz) || 1,
      fx = C.fx / l,
      fz = C.fz / l,
      fy = C.y + (FLOOR[b.op.kind] ?? 1.1);
    let best = null;
    for (const sd of b.v < 0 ? [-1, 1] : [1, -1])
      for (let d = 1.9; d < 7; d += 0.4) {
        const x = C.x + fx * b.u + fz * sd * d,
          z = C.z + fz * b.u - fx * sd * d;
        W.floors(x, z, F);
        for (let i = 0; i < F.length; i += 2) {
          const up = abs(F[i] - fy),
            m = d + up * 2.5;
          if (up > 1.9 || (F[i + 1] === 0 && b.op.kind !== 'tram' && d < 3)) continue;
          q.x = x;
          q.z = z;
          push(F[i]);
          if (hypot(q.x - x, q.z - z) > 0.05) continue;
          if (!best || m < best.m) best = { m, x, y: F[i], z, kind: F[i + 1] };
        }
      }
    ride = null;
    if (!best) {
      phase = '';
      api.enter(C.x, C.z);
      return;
    }
    body.x = best.x;
    body.y = best.y;
    body.z = best.z;
    kind = best.kind;
    phase = 'walk';
    settleEye = 0.5;
    blend.x = c.position.x;
    blend.y = c.position.y;
    blend.z = c.position.z;
    eye = best.y;
    const a = ry;
    const u = atan2(-fx, -fz);
    ry = abs(wrap(a - u)) < PI / 2 ? u : wrap(u + PI);
    blend.yaw = wrap(a - ry); // look along the platform
  }
  let settleEye = 0;
  const blend = { x: 0, y: 0, z: 0, yaw: 0 }; // camera glides from the car to the platform

  // ---------------------------------------------------------------- stairs and escalators
  /** Line to be carried along from here: escalators of the tile layers, stair streets, steep narrow walkways. */
  function stairs() {
    const x = body.x,
      z = body.z,
      y = body.y,
      hx = -sin(ry),
      hz = -cos(ry);
    let best = null;
    const add = (p, v, zh) => {
      const a = p[0],
        b = p[p.length - 1],
        da = hypot(a[0] - x, a[2] - z, (a[1] - y) * 2),
        db = hypot(b[0] - x, b[2] - z, (b[1] - y) * 2),
        d = min(da, db);
      if (d > 3.5 || (best && best.d <= d)) return;
      const line = da <= db ? p : p.slice().reverse(),
        s = line[0],
        e = line[line.length - 1];
      if ((e[0] - s[0]) * hx + (e[2] - s[2]) * hz < 0) return;
      best = { d, line, v, up: e[1] > s[1], zh };
    };
    for (const cell of W.cells.keys())
      for (const e of cell.data?.extra?.escalators || [])
        if (e?.a && e?.b && hypot(e.a[0] - x, e.a[2] - z) < 80) {
          if (e.v && !(e.dir === 0)) {
            const d = hypot(e.a[0] - x, e.a[2] - z);
            if (d < 3.5 && abs(e.a[1] - y) < 1.5)
              best = { d, line: [e.a, e.b], v: max(1.1, e.v), up: e.b[1] > e.a[1], zh: '扶梯' };
          } else add([e.a, e.b], 1.2, '扶梯');
        }
    const tx = Math.floor((x + 24000) / 500),
      tz = Math.floor((z + 24000) / 500);
    for (let j = -1; j < 2; j++)
      for (let i = -1; i < 2; i++)
        for (const e of W.t.get((tz + j) * 96 + tx + i)?.edges || [])
          if (e.cls === R.STAIR && e.p?.length > 1 && e.st !== 'T') add(e.p, 1.7, '阶梯');
    if (!best)
      for (const r of [0.2, 1.1, 2]) {
        const D = W.deck(x + hx * r, z + hz * r, y, 1.6);
        if (!D) continue;
        const p = D.p,
          lo = min(...p.map((v) => v[1])),
          hi = max(...p.map((v) => v[1])),
          mid = (t) => {
            const g = p.filter((v) => abs(v[1] - t) < 0.12);
            return [0, 1, 2].map((n) => g.reduce((s, v) => s + v[n], 0) / g.length);
          },
          a = mid(lo),
          b = mid(hi),
          run = hypot(a[0] - b[0], a[2] - b[2]);
        if (hi - lo > 1.5 && (hi - lo) / max(run, 0.01) > 0.32 && run > 2) {
          add([a, b], 1.2, '扶梯');
          break;
        }
      }
    return best;
  }
  function carry(h) {
    const g = glide,
      L = g.line;
    let s = (g.s += g.v * h),
      i = 1,
      l = 0;
    for (; i < L.length; i++) {
      l = hypot(L[i][0] - L[i - 1][0], L[i][2] - L[i - 1][2]);
      if (s <= l || i === L.length - 1) break;
      s -= l;
    }
    const t = min(1, s / (l || 1)),
      a = L[i - 1],
      b = L[i];
    g.w = min(1, g.w + h * 1.2);
    const x = a[0] + (b[0] - a[0]) * t,
      y = a[1] + (b[1] - a[1]) * t,
      z = a[2] + (b[2] - a[2]) * t;
    body.x += (x - body.x) * g.w;
    body.y += (y - body.y) * g.w;
    body.z += (z - body.z) * g.w;
    kind = 2;
    if (i === L.length - 1 && t >= 1) {
      glide = null;
      vx = vz = 0;
      const u = hypot(b[0] - a[0], b[2] - a[2]) || 1;
      for (let n = 0; n < 5; n++) advance(((b[0] - a[0]) / u) * 0.15, ((b[2] - a[2]) / u) * 0.15);
    }
  }

  // ---------------------------------------------------------------- hint line
  const tip = document.createElement('div');
  tip.id = 'walk-hint';
  Object.assign(tip.style, {
    position: 'fixed',
    left: '50%',
    bottom: '11%',
    transform: 'translateX(-50%)',
    padding: '7px 16px',
    borderRadius: '6px',
    background: 'rgba(28,48,78,.78)',
    color: '#fff',
    font: '14px "Microsoft YaHei UI","PingFang SC",sans-serif',
    letterSpacing: '.04em',
    opacity: 0,
    transition: 'opacity .25s',
    pointerEvents: 'none',
    zIndex: 20,
  });
  document.body.appendChild(tip);
  let said = 0;
  const show = (t) => {
      if (api.hint === t) return;
      api.hint = t;
      if (t) tip.textContent = t;
      tip.style.opacity = t ? 1 : 0;
    },
    tell = (t, s) => {
      show(t);
      said = s;
    };
  function hints(h) {
    if (said > 0) {
      said -= h;
      return;
    }
    hintT -= h;
    if (hintT > 0) return;
    hintT = 0.3;
    if (phase === 'ride') {
      const r = app.trains?.info?.(ride.tr.id);
      show(r ? `${r.zh}　${r.at ? `停靠 ${r.at}　按 E 下车` : r.next ? `下一站 ${r.next}` : '行驶中'}` : '');
      return;
    }
    if (phase !== 'walk') {
      show('');
      return;
    }
    if (glide) {
      show('按 E 离开');
      return;
    }
    const b = carAt(body.x, body.y, body.z, 5.5);
    if (b) {
      show(`按 E 乘坐${b.rec.zh || '列车'}${b.rec.to ? `（往 ${b.rec.to}）` : ''}`);
      return;
    }
    const s = stairs();
    show(s ? `按 E 沿${s.zh}${s.up ? '上行' : '下行'}` : '');
  }

  // ---------------------------------------------------------------- the walk
  const api = {
    active: false,
    hint: '',
    world: W,
    get position() {
      return body;
    },
    get yaw() {
      return -ry * DEG;
    },
    get pitch() {
      return rx * DEG;
    },
    get dist() {
      return dist;
    },
    set dist(v) {
      distTo = max(0, min(9, +v || 0));
    },
    get riding() {
      return ride ? app.trains.info(ride.tr.id) : null;
    },
    get phase() {
      return phase;
    },
    /** Goes down to the nearest sidewalk of (x, z), or of the place in the middle of the picture. */
    async enter(x, z, { yaw, seconds } = {}) {
      const me = ++token,
        T = app.controls,
        p = c.position;
      app.tour?.stop?.({ quiet: true });
      app.trains?.follow?.(null);
      const was = -c.rotation.y * DEG;
      if (!Number.isFinite(x) || !Number.isFinite(z)) {
        x = p.x;
        z = p.z;
        if (p.y - W.floor(x, z) > 45) {
          const r = el.getBoundingClientRect(),
            h = p.y - W.floor(x, z),
            q = T?.pick?.(r.left + r.width / 2, r.top + r.height / 2);
          if (q && !q.sky && hypot(q.x - x, q.z - z) < max(1200, h * 6)) {
            x = q.x;
            z = q.z;
          }
        }
      }
      this.active = true;
      phase = 'enter';
      ride = glide = null;
      hop = null;
      stuck = 0;
      vx = vz = dist = distTo = 0;
      k.clear();
      if (T) T.enabled = false;
      show('');
      const spot = await W.landing(x, z, Number.isFinite(yaw) ? yaw : was).catch((e) => {
        console.error('[walk]', e);
        return { x, z, y: W.land(x, z), yaw: was };
      });
      if (me !== token) return false;
      await W.need(spot.x, spot.z, 300);
      if (me !== token) return false;
      W.around(spot.x, spot.z);
      const a = Number.isFinite(yaw) ? yaw : spot.yaw;
      if (T?.flyTo) {
        const ok = await T.flyTo(
          { x: spot.x, y: spot.y + EYE, z: spot.z, yaw: a, pitch: 0, fov: FOV, low: true },
          seconds,
        );
        if (me !== token) return false;
        if (!ok) {
          this.leave({ fly: false });
          return false;
        }
      } else {
        c.position.set(spot.x, spot.y + EYE, spot.z);
        c.fov = FOV;
        c.updateProjectionMatrix();
      }
      body.x = spot.x;
      body.y = spot.y;
      body.z = spot.z;
      ry = -a / DEG;
      rx = 0;
      kind = spot.kind === 'land' ? 0 : 1;
      ground();
      eye = body.y;
      bob = sway = 0;
      settleEye = 0.35;
      blend.x = c.position.x;
      blend.y = c.position.y;
      blend.z = c.position.z;
      blend.yaw = 0;
      phase = 'walk';
      return true;
    },
    /** Ends the walk. With fly the camera rises to a view over the roofs. */
    leave({ fly = true } = {}) {
      if (!this.active) return Promise.resolve(false);
      token++;
      this.active = false;
      W.rest();
      const was = phase;
      phase = '';
      ride = glide = null;
      k.clear();
      look = stick = null;
      show('');
      if (avatar) avatar.group.visible = false;
      if (document.pointerLockElement === el) document.exitPointerLock();
      const T = app.controls;
      if (!T) return Promise.resolve(true);
      T.cancel?.();
      T.enabled = true;
      if (!fly || was === 'enter') {
        T.easeFov?.(50);
        return Promise.resolve(true);
      }
      const x = c.position.x + sin(ry) * 90,
        z = c.position.z + cos(ry) * 90,
        t = W.top(c.position.x, c.position.z, 60);
      return T.flyTo({
        x,
        z,
        y: max(body.y + 70, W.top(x, z, 12) + 14, min(t, body.y + 160) + 12),
        yaw: -ry * DEG,
        pitch: -30,
        fov: 50,
      });
    },
    interact() {
      if (phase === 'ride') {
        alight();
        return;
      }
      if (phase !== 'walk') return;
      if (glide) {
        glide = null;
        return;
      }
      const b = carAt(body.x, body.y, body.z, 5.5);
      if (b) {
        if (b.speed > 17) {
          tell('车速太快，等它靠站', 1.6);
          return;
        }
        board(b);
        hintT = 0;
        return;
      }
      const s = stairs();
      if (s) {
        glide = { line: s.line, v: s.v, s: 0, w: 0.02 };
        hintT = 0;
      }
    },
    lock() {
      try {
        el.requestPointerLock?.()?.catch?.(() => {});
      } catch {
        /* not allowed here */
      }
    },
    pending() {
      let n = 0;
      if (this.active) for (const t of W.t.values()) if (!t.ok) n++;
      return n;
    },
    update(dt) {
      if (!this.active || phase === 'enter') return;
      const h = min(dt, 0.1);
      hints(h || 0.016);
      if (phase === 'ride') {
        inCar(h);
        return;
      }
      if (phase !== 'walk') return;
      W.need(body.x, body.z, 200);
      W.prepare(body.x, body.z);
      W.around(body.x, body.z);
      const on = (a, b) => (k.has(a) || k.has(b) ? 1 : 0);
      let mx = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'),
        mz = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown');
      if (stick) {
        mx = stick.x;
        mz = -stick.y;
      }
      const l = hypot(mx, mz),
        fast = k.has('ShiftLeft') || k.has('ShiftRight') || (stick && l > 0.92),
        sp = (fast ? RUN : WALK) / max(1, l),
        a = cos(ry),
        b = sin(ry),
        w = 1 - exp(-h * 9),
        ox = body.x,
        oz = body.z;
      if (glide) {
        if (l > 0.3 && glide.w >= 1) glide = null;
        else carry(h);
      }
      if (hop) hopOn(h);
      else if (!glide) {
        vx += ((a * mx - b * mz) * sp - vx) * w;
        vz += ((-b * mx - a * mz) * sp - vz) * w;
        if (l < 0.01 && hypot(vx, vz) < 0.02) vx = vz = 0;
        const d = hypot(vx, vz) * h,
          n = Math.ceil(d / SUB);
        for (let i = 0; i < n; i++) advance((vx * h) / n, (vz * h) / n);
        if (!n) ground();
        const go = hypot(body.x - ox, body.z - oz);
        stuck = l > 0.3 && h > 0 && go < sp * l * h * 0.3 ? stuck + h : 0;
        if (stuck > 0.3) {
          stuck = 0;
          const g = hypot(a * mx - b * mz, b * mx + a * mz) || 1;
          climb((a * mx - b * mz) / g, (-b * mx - a * mz) / g);
        }
      }
      const real = h > 0 ? hypot(body.x - ox, body.z - oz) / h : 0,
        go = min(1, (glide ? 0 : real) / WALK),
        run = max(0, min(1, (real - WALK) / (RUN - WALK)));
      eye += (body.y - eye) * (1 - exp(-h * 11));
      if (abs(eye - body.y) > 1.6) eye = body.y + (eye < body.y ? -1.6 : 1.6);
      sway += (go - sway) * (1 - exp(-h * 6));
      bob += h * 2 * PI * (0.95 + run * 0.5) * min(1.15, go + 0.001) * (go > 0.02 ? 1 : 0);
      view(h, real);
    },
  };
  function view(h, speed) {
    dist += (distTo - dist) * (1 - exp(-h * 8));
    if (distTo === 0 && dist < 0.02) dist = 0;
    const near = dist < 0.4,
      m = near ? sway : 0,
      side = sin(bob) * 0.018 * m,
      up = -abs(cos(bob)) * 0.042 * m + 0.021 * m;
    let x = body.x + cos(ry) * side,
      y = eye + EYE + up,
      z = body.z - sin(ry) * side;
    if (dist > 0 || reach > 0) {
      const X = x,
        Z = z,
        fx = sin(ry) * cos(rx),
        fy = -sin(rx),
        fz = cos(ry) * cos(rx),
        ry0 = y + 0.15 * min(1, reach);
      let d = 0;
      for (let s = 0.3; ; s += 0.3) {
        const t = min(s, dist),
          px = X + fx * t,
          py = ry0 + fy * t,
          pz = Z + fz * t;
        let bad = py < min(W.land(px, pz), body.y + 1) + 0.25;
        W.blocks(px, pz, 0.25, (b) => {
          if (py > b.y0 && py < b.y1 + 0.2) bad = true;
        });
        if (bad) break;
        d = t;
        if (t >= dist) break;
      }
      reach += (d - reach) * (1 - exp(-h * (d < reach ? 30 : 5)));
      x = X + fx * reach;
      y = ry0 + fy * reach;
      z = Z + fz * reach;
      if (dist === 0 && reach < 0.004) reach = 0;
    }
    if (dist > 0.4) {
      avatar ||= new Avatar(app);
      avatar.group.visible = reach > 0.7;
      if (speed > 0.25) turnTo = atan2(vx, vz);
      avatar.pose(body.x, eye, body.z, turnTo, speed, h);
    } else if (avatar) avatar.group.visible = false;
    if (settleEye > 0) {
      settleEye = max(0, settleEye - h);
      const e = smooth(settleEye / 0.5);
      x += (blend.x - x) * e;
      y += (blend.y - y) * e;
      z += (blend.z - z) * e;
    }
    c.position.set(x, y, z);
    c.rotation.set(rx, ry + blend.yaw * (settleEye > 0 ? smooth(settleEye / 0.5) : 0), 0);
  }
  let reach = 0;
  /** The camera stands in the car: it moves and turns with it, and the walker can stroll along the train. */
  function inCar(h) {
    const b = ride,
      n = b.tr.cars.length;
    position(b.op, b.tr, app.trains.time, O);
    carPose(b.op, b.tr, O, b.i, C);
    if (O.state === 'off' || !C.on) {
      ride = null;
      phase = '';
      api.enter(c.position.x, c.position.z);
      return;
    }
    if (b.k < 1) {
      const e = smooth(min(1, b.k + h / 0.9)) - smooth(b.k);
      b.off += b.turn * e;
    }
    const y0 = atan2(-C.fx, -C.fz);
    ry = y0 + b.off;
    const mx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0),
      mz = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0),
      a = cos(b.off),
      s = sin(b.off),
      len = b.tr.cars[b.i].len / 2;
    b.u += (a * mz + s * mx) * 1.6 * h;
    b.v = max(-1.0, min(1.0, b.v - (a * mx - s * mz) * 1.6 * h));
    if (b.u > len && b.i > 0) {
      b.i--;
      b.u = -b.tr.cars[b.i].len / 2 + (b.u - len);
    } else if (b.u < -len && b.i < n - 1) {
      b.i++;
      b.u = b.tr.cars[b.i].len / 2 + (b.u + len);
    } else b.u = max(1 - len, min(len - 1, b.u));
    if (b.u !== b.u) b.u = 0;
    carPose(b.op, b.tr, O, b.i, C);
    const l = hypot(C.fx, C.fz) || 1,
      fx = C.fx / l,
      fz = C.fz / l;
    let x = C.x + fx * b.u + fz * b.v,
      y = C.y + C.fy * b.u + (FLOOR[b.op.kind] ?? 1.1) + EYE - 0.05,
      z = C.z + fz * b.u - fx * b.v;
    body.x = x;
    body.y = y - EYE;
    body.z = z;
    if (O.v < 14 && (b.look = (b.look || 0) - h) <= 0) {
      b.look = 0.5;
      W.need(C.x, C.z, 120);
      W.prepare(C.x, C.z);
      W.around(C.x, C.z);
    }
    if (b.k < 1) {
      b.k = min(1, b.k + h / 0.9);
      const e = b.k * b.k * (3 - 2 * b.k);
      x = b.from[0] + (x - b.from[0]) * e;
      y = b.from[1] + (y - b.from[1]) * e;
      z = b.from[2] + (z - b.from[2]) * e;
    }
    if (avatar) avatar.group.visible = false;
    c.position.set(x, y, z);
    c.rotation.set(rx, ry, 0);
  }

  // ---------------------------------------------------------------- input
  const turn = (dx, dy, f) => {
      const s = f * (c.fov / 60);
      ry -= dx * s;
      if (ride) ride.off -= dx * s;
      rx = max(-1.45, min(1.45, rx - dy * s));
    },
    live = () => api.active && phase !== 'enter';
  addEventListener('keydown', (e) => {
    if (!api.active || typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Escape') {
      api.leave();
      return;
    }
    if (/^(Key[WASD]|Arrow|Shift)/.test(e.code)) {
      k.add(e.code);
      if (e.code.startsWith('Arrow')) e.preventDefault();
    }
    if (e.repeat || !live()) return;
    if (e.code === 'KeyE') api.interact();
    else if (e.code === 'KeyV') distTo = distTo > 0 ? 0 : 3.4;
    else if (e.code === 'KeyL') api.lock();
  });
  addEventListener('keyup', (e) => k.delete(e.code));
  addEventListener('blur', () => {
    k.clear();
    look = stick = null;
  });
  el.addEventListener('pointerdown', (e) => {
    if (!live()) return;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic event */
    }
    if (e.pointerType === 'touch' && !stick && e.clientX < innerWidth * 0.42)
      stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0 };
    else look = { id: e.pointerId, x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch' };
  });
  el.addEventListener('pointermove', (e) => {
    if (!live()) return;
    if (document.pointerLockElement === el) {
      turn(e.movementX, e.movementY, 0.0022);
      return;
    }
    if (stick && e.pointerId === stick.id) {
      const x = (e.clientX - stick.x0) / 60,
        y = (e.clientY - stick.y0) / 60,
        l = max(1, hypot(x, y));
      stick.x = x / l;
      stick.y = y / l;
      return;
    }
    if (!look || look.id !== e.pointerId) return;
    turn(look.x - e.clientX, look.y - e.clientY, 0.0032);
    look.x = e.clientX;
    look.y = e.clientY;
  });
  for (const n of ['pointerup', 'pointercancel'])
    el.addEventListener(n, (e) => {
      if (stick?.id === e.pointerId) stick = null;
      if (look?.id === e.pointerId) look = null;
    });
  el.addEventListener('dblclick', () => {
    if (live()) api.lock();
  });
  el.addEventListener(
    'wheel',
    (e) => {
      if (!live()) return;
      e.preventDefault();
      distTo = e.deltaY > 0 ? min(9, max(2.2, distTo * 1.25)) : distTo <= 2.3 ? 0 : distTo * 0.8;
    },
    { passive: false },
  );
  return api;
}
