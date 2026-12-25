// Movement of vessels along their itineraries. A vessel repeats a list of legs:
//   { t: 'go', track, v, slowIn, slowOut, lock, leave }  sails a track. slowIn / slowOut: creeps near its end / start. leave: berth that is given back under way
//   { t: 'pose', x, z, h, T, turn, lock, free }          is pushed, towed or manoeuvres to a pose in T seconds (turn: +1 / -1 forces the direction)
//                                                        straight: share of the way next to the berth without any turning (arrival; departure with away: 1), so that no stern sweeps over the quay
//   { t: 'stay', T, free }                               lies at a berth or fishing ground
//   { t: 'jump' }                                        out at sea, behind the horizon: back to the start of the list
// lock: a berth or basin that takes one vessel; it is asked for before the end of the leg and given back when a leg with `free` ends.
// Right of way: the vessel ahead of one that overtakes, then the bigger one. The other slows down early, long before it is close.
import { clamp, wrap, lerp } from './boats.nav.js';
const OUT = 29500; // beyond this z, kilometres outside the map, ships on their way in and out do not wait for each other (a ring of them would never dissolve)
const LEAVE = 200; // metres after which a berth is given back
const SEA = 22500,
  VEER = 80; // south of this z there is open water everywhere: big ships that meet head-on both turn to starboard by so many metres
const P = [0, 0, 0],
  Q = [0, 0, 0],
  ease = (t) => t * t * t * (t * (6 * t - 15) + 10);

export class Vessel {
  constructor(o) {
    Object.assign(
      this,
      {
        x: 0,
        z: 0,
        y: 0,
        h: 0,
        v: 0,
        w: 0,
        s: 0,
        t: 0,
        i: 0,
        go: true,
        hold: 0,
        from: null,
        locks: [],
        aside: 0,
        dodge: 0,
      },
      o,
    );
    const big = this.L > 80;
    this.acc = big ? 0.03 : this.L > 25 ? 0.12 : 0.3;
    this.arm = this.L * 0.32;
    this.want = this.L > 150 ? 260 : this.L > 80 ? 170 : this.L > 25 ? 70 : this.L > 12 ? 34 : 16;
    this.leg = this.legs[0];
  }
  /** Pose on a track at s. */
  on(track, s, o) {
    track.at(s + this.arm, P);
    track.at(s - this.arm, Q);
    track.at(s, o);
    o[3] = Math.atan2(P[0] - Q[0], P[1] - Q[1]);
    return o;
  }
}
export class Traffic {
  constructor(list) {
    this.list = list;
    list.forEach((v, i) => {
      v.id = i;
      v.rank = v.L * 1000 - i;
    });
    this.locks = new Map();
    this.turn = 0;
    this.o = [0, 0, 0, 0];
    for (const v of list) this.place(v, v.phase ?? 0);
  }
  time(l, v) {
    return l.t === 'go' ? (l.track.len / l.v) * 1.12 : l.t === 'jump' ? 0 : l.T;
  }
  /** Puts a vessel at a fraction of its round; where the berth is taken or another vessel lies in the way it starts a little later in the round, never at the queue in front of the first berth. */
  place(v, f, n = 0) {
    const T = v.legs.map((l) => this.time(l, v)),
      sum = T.reduce((a, b) => a + b, 0);
    let t = (f - Math.floor(f)) * sum,
      i = 0;
    while (i < T.length - 1 && t >= T[i]) t -= T[i++];
    const held = new Set();
    for (let k = 0; k <= i; k++) {
      const l = v.legs[k];
      if (l.lock && (k < i || l.t !== 'go' || t / T[i] > 0.6)) held.add(l.lock);
      if (l.free && k < i) held.delete(l.free);
      if (l.leave && (k < i || (t / T[i]) * l.track.len > LEAVE)) held.delete(l.leave);
    }
    if ([...held].some((k) => this.locks.has(k))) {
      if (n < 60 && sum > 0) return this.place(v, f + 0.0163, n + 1);
      i = 0;
      t = 0;
      held.clear();
    }
    for (const k of held) this.locks.set(k, v);
    v.locks = [...held];
    v.i = i;
    const l = (v.leg = v.legs[i]);
    v.s = 0;
    v.t = 0;
    // the pose where the leg begins comes from the leg before
    for (let n = v.legs.length, k = i + n - 1, base = null; k >= i && !base; k--) {
      const b = v.legs[k % n];
      if (b.t === 'go') {
        base = v.on(b.track, b.track.len, [0, 0, 0, 0]);
        this.set(v, base);
      } else if (b.t === 'pose') {
        v.x = b.x;
        v.z = b.z;
        v.h = b.h;
        v.y = b.y ?? 0;
        base = v;
      }
    }
    if (l.t === 'go') {
      v.s = clamp(t / T[i], 0, 1) * l.track.len;
      v.v = this.limit(v, l) * 0.9;
      this.set(v, v.on(l.track, v.s, this.o));
    } else {
      v.t = t;
      v.v = 0;
      v.from = [v.x, v.z, v.h, v.y];
      if (l.t === 'pose') this.pose(v, l);
    }
    if (!v.lone && n < 60 && sum > 0 && !v.locks.length) {
      const a = [v.x, v.z, 0, v.h];
      for (let j = 0; j < v.id; j++) {
        const o = this.list[j];
        if (
          !o.lone &&
          Math.hypot(o.x - v.x, o.z - v.z) < (o.L + v.L) / 2 + 30 &&
          this.gap(v, a, o, [o.x, o.z, 0, o.h]) < 12
        )
          return this.place(v, f + 0.0163, n + 1);
      }
    }
  }
  /** aside: metres to starboard of the track, two ferries that meet give way to each other. */
  set(v, o) {
    v.h = o[3];
    v.x = o[0] - Math.cos(v.h) * v.aside;
    v.z = o[1] + Math.sin(v.h) * v.aside;
    v.y = o[2];
  }
  pose(v, l) {
    const u = ease(clamp(v.t / l.T, 0, 1)),
      a = v.from;
    let d = wrap(l.h - a[2]);
    if (l.turn && Math.sign(d) !== l.turn && Math.abs(d) > 0.3) d += 2 * Math.PI * l.turn;
    const x = lerp(a[0], l.x, u),
      z = lerp(a[1], l.z, u);
    v.x = x;
    v.z = z;
    v.y = lerp(a[3], l.y ?? a[3], u);
    v.h = a[2] + d * (l.straight ? ease(clamp((l.away ? u - l.straight : u) / (1 - l.straight), 0, 1)) : u);
  }
  limit(v, l) {
    let m = l.v;
    const e = l.track.len - v.s;
    if (l.slowIn) m = Math.min(m, l.slowIn + e / 420);
    if (l.slowOut) m = Math.min(m, l.slowOut + v.s / 420);
    if (!l.track.closed && !l.through) m = Math.min(m, Math.sqrt(2 * v.acc * Math.max(0, e)) + 0.35);
    return m;
  }
  next(v) {
    const l = v.leg;
    if (l.free) this.release(v, l.free);
    v.i = (v.i + 1) % v.legs.length;
    v.leg = v.legs[v.i];
    const n = v.leg;
    v.t = 0;
    if (n.t === 'go') {
      v.s = 0;
      if (!l.through) v.v = Math.min(v.v, 0.6);
      this.set(v, v.on(n.track, 0, this.o));
    } else v.from = [v.x, v.z, wrap(v.h), v.y];
    if (n.t !== 'go' && !l.through) v.v = 0;
    if (n.t === 'jump') {
      v.v = v.legs[(v.i + 1) % v.legs.length].v ?? 0;
      v.i = (v.i + 1) % v.legs.length;
      v.leg = v.legs[v.i];
      v.s = 0;
      this.set(v, v.on(v.leg.track, 0, this.o));
    }
  }
  release(v, k) {
    if (this.locks.get(k) === v) this.locks.delete(k);
    v.locks = v.locks.filter((q) => q !== k);
  }
  take(v, k) {
    const o = this.locks.get(k);
    if (o && o !== v) return false;
    if (!o) {
      this.locks.set(k, v);
      v.locks.push(k);
    }
    return true;
  }
  update(dt) {
    if (!(dt > 0)) return;
    const L = this.list,
      n = L.length;
    if (!n) return;
    for (const v of L) {
      const l = v.leg,
        x = v.x,
        z = v.z;
      if (l.t === 'go') {
        let m = this.limit(v, l);
        if (l.lock && !v.locks.includes(l.lock)) {
          const e = l.track.len - v.s - (l.lockAt ?? 300),
            b = (v.v * v.v) / (2 * v.acc) + 40;
          if (e < b && !this.take(v, l.lock)) m = Math.min(m, Math.sqrt(2 * v.acc * Math.max(0, e)));
        }
        if (v.hold > 0) m = 0;
        if (l.leave && v.s > LEAVE && v.locks.includes(l.leave)) this.release(v, l.leave);
        v.v += clamp(m - v.v, -v.acc * 1.6 * dt, v.acc * dt);
        if (v.v < 0.001) v.v = 0;
        v.s += v.v * dt;
        const len = l.track.len;
        if (l.track.closed) {
          if (v.s > len) v.s -= len;
        } else if (v.s >= len - 0.4) {
          this.next(v);
          continue;
        }
        if (v.agile || v.dodge || v.aside) {
          const e = l.track.len - v.s,
            q = !v.dodge ? 0 : !v.agile ? VEER : e > 150 && v.s > 60 ? 13 : 0;
          v.aside += clamp(q - v.aside, -0.5 * dt, 0.5 * dt);
          if (e < 40) v.aside = Math.min(v.aside, e * 0.3);
        }
        this.set(v, v.on(l.track, v.s, this.o));
        v.w = v.v;
      } else if (l.t === 'pose') {
        if (l.lock && !this.take(v, l.lock)) {
          v.w = 0;
          continue;
        }
        v.t += dt;
        this.pose(v, l);
        v.w = Math.hypot(v.x - x, v.z - z) / dt;
        if (v.t >= l.T) this.next(v);
      } else {
        v.w = 0;
        v.t += dt;
        if (v.t >= l.T) this.next(v);
      }
    }
    const many = Math.max(1, Math.ceil(n * Math.min(1, dt * 2)));
    for (let k = 0; k < many; k++) {
      this.turn = (this.turn + 1) % n;
      const v = L[this.turn];
      if (v.leg.t === 'go' && !v.lone) v.hold = this.mustYield(v) ? 1 : 0;
    }
  }
  /** Will v come too close to a vessel that goes first, if it keeps its speed? Both are moved along their real tracks. */
  mustYield(v) {
    v.dodge = 0;
    const H = v.L > 80 ? 420 : 110,
      step = H / 14,
      sp = Math.max(this.limit(v, v.leg) * 0.95, 0.5),
      hx = Math.sin(v.h),
      hz = Math.cos(v.h);
    for (const j of this.list) {
      if (j === v || j.lone || j.leg.t === 'stay') continue;
      const veer =
        v.L > 80 &&
        j.L > 80 &&
        v.z > SEA &&
        j.z > SEA &&
        j.leg.t === 'go' &&
        j.leg.track !== v.leg.track &&
        Math.abs(wrap(j.h - v.h)) > 2.5;
      if (!veer && v.z > OUT && j.z > OUT && j.leg.track !== v.leg.track) continue;
      const dx = j.x - v.x,
        dz = j.z - v.z,
        d0 = Math.hypot(dx, dz),
        sj = j.leg.t === 'go' ? j.v : 0;
      if (d0 > (sp + Math.max(sj, 1)) * H + v.want + j.want) continue;
      const same = Math.abs(wrap(j.h - v.h)) < 0.7,
        ahead = (dx * hx + dz * hz) / (d0 || 1),
        T = v.leg.track;
      let first = (same && ahead > 0.5) || j.rank > v.rank || j.leg.t === 'pose';
      if (j.leg.track === T) {
        let q = j.s - v.s;
        if (T.closed && q < 0) q += T.len;
        if (q <= 0 || q > (v.L + j.L) * 1.2 + 25) continue;
        first = true;
      } // on one track only the next vessel ahead counts, the lanes of both directions lie apart
      else if (same && ahead < -0.5) continue;
      const dodge = v.agile && j.agile && !same;
      if (!first && !dodge && !veer) continue;
      if (j.leg.lock && this.locks.get(j.leg.lock) === v) {
        first = false;
        if (!dodge) continue;
      }
      /* it waits for the berth that v is just leaving: v goes first, or both wait for ever */ const safe = Math.min(
        v.want,
        j.want,
      );
      if (d0 - (v.L + j.L) / 2 > (sp + Math.max(sj, 1)) * H + safe) continue;
      const start0 = j.L > 80 && j.leg.t === 'go' && j.s < 600 && !j.hold;
      const top = start0 ? this.limit(j, j.leg) : 0,
        start = top > sj + 0.5;
      /* it has just left its berth and is picking up speed */ let go = d0,
        stop = d0;
      for (let k = 1; k <= 14; k++) {
        const t = k * step,
          own = this.run(v, sp, t);
        for (const d of j.leg.t !== 'go'
          ? [0]
          : start
            ? [Math.max(sj, 0.3) * t, this.run(j, top, t)]
            : [Math.max(sj, 0.3) * t]) {
          const b = this.ahead(j, d, 1);
          go = Math.min(go, this.gap(v, this.ahead(v, own, 0), j, b));
          stop = Math.min(stop, this.gap(v, this.ahead(v, 0, 0), j, b));
        }
      }
      if (veer) {
        if (go < 40) v.dodge = 1;
        continue;
      }
      if (dodge && go < 14) v.dodge = 1;
      if (first && go < safe && go < d0 - v.L * 0.3 && stop > go + 1) return true; // waiting helps only outside the way of the other
    }
    return false;
  }
  /** Metres in t seconds for a ship that gathers way up to the speed top. */
  run(v, top, t) {
    const u = Math.max(0, (top - v.v) / v.acc);
    return t < u ? (v.v + (v.acc * t) / 2) * t : (v.v + (v.acc * u) / 2) * u + top * (t - u);
  }
  ahead(v, d, k) {
    const o = (this.buf ||= [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ])[k];
    if (v.leg.t !== 'go') {
      o[0] = v.x;
      o[1] = v.z;
      o[3] = v.h;
      return o;
    }
    const l = v.leg.track,
      s = v.s + d;
    return v.on(l, l.closed ? s : Math.min(s, l.len), o);
  }
  /** Water between two hulls (each a line from stern to bow with half its breadth). */
  gap(v, a, j, b) {
    let m = Infinity;
    for (const [p, o, L, q] of [
      [a, v, j.L, b],
      [b, j, v.L, a],
    ]) {
      const sx = Math.sin(q[3]),
        sz = Math.cos(q[3]),
        hx = Math.sin(p[3]),
        hz = Math.cos(p[3]);
      for (let k = -1; k <= 1; k++) {
        const x = p[0] + hx * k * o.L * 0.45 - q[0],
          z = p[1] + hz * k * o.L * 0.45 - q[1],
          t = clamp(x * sx + z * sz, -L / 2, L / 2),
          d = Math.hypot(x - sx * t, z - sz * t);
        if (d < m) m = d;
      }
    }
    return m - (v.B + j.B) / 2;
  }
}
/** Two harbour tugs of one berth: they wait at their pier, come out when the ship is due, push or pull it, and go home. */
export class TugPair {
  /** ship: Vessel with legs marked `assist`, out / home: tracks between the pier and the waiting place, poses at the pier. */
  constructor(ship, tugs) {
    this.ship = ship;
    this.tugs = tugs;
    tugs.forEach((t, k) => {
      t.k = k;
      t.mode = 'pier';
      t.u = 0;
      Object.assign(t, t.pier);
      t.w = 0;
    });
  }
  due() {
    const v = this.ship;
    let t = 0;
    for (let k = 0; k < v.legs.length; k++) {
      const l = v.legs[(v.i + k) % v.legs.length],
        all = l.t === 'go' ? l.track.len / (l.v * 0.8) : l.t === 'jump' ? 0 : l.T;
      if (l.assist) return k ? t : 0;
      t += k ? all : l.t === 'go' ? (l.track.len - v.s) / Math.max(1, Math.min(l.v * 0.8, v.v)) : all - v.t;
    }
    return Infinity;
  }
  update(dt) {
    if (!(dt > 0)) return;
    const v = this.ship,
      on = !!v.leg.assist,
      due = on ? 0 : this.due();
    for (const t of this.tugs) {
      const x = t.x,
        z = t.z;
      if (t.mode === 'pier') {
        if (due < t.out.len / 4 + 160) {
          t.mode = 'out';
          t.s = 0;
          t.from = [t.x, t.z, t.h];
          t.u = 0;
        }
      } else if (t.mode === 'out' || t.mode === 'home') {
        const tr = t.mode === 'out' ? t.out : t.home,
          m = Math.min(5, Math.sqrt(0.16 * Math.max(0, tr.len - t.s)) + 0.4, 0.8 + t.s / 40);
        t.s += m * dt;
        const o = (t.pose ||= [0, 0, 0, 0]);
        t.on(tr, Math.min(t.s, tr.len), o);
        t.u = Math.min(1, t.u + dt / 14);
        const e = ease(t.u);
        t.x = lerp(t.from[0], o[0], e);
        t.z = lerp(t.from[1], o[1], e);
        t.h = t.from[2] + wrap(o[3] - t.from[2]) * e;
        if (t.s >= tr.len) {
          t.from = [t.x, t.z, t.h];
          t.u = 0;
          t.mode = t.mode === 'out' ? 'wait' : 'dock';
        }
      } else if (t.mode === 'dock') {
        t.u = Math.min(1, t.u + dt / 30);
        const e = ease(t.u);
        t.x = lerp(t.from[0], t.pier.x, e);
        t.z = lerp(t.from[1], t.pier.z, e);
        t.h = t.from[2] + wrap(t.pier.h - t.from[2]) * e;
        if (t.u >= 1) t.mode = 'pier';
      } else if (t.mode === 'wait') {
        if (on) {
          t.mode = 'work';
          t.from = [t.x, t.z, t.h];
          t.u = 0;
        } else if (due > 1800) {
          t.mode = 'home';
          t.s = 0;
          t.from = [t.x, t.z, t.h];
          t.u = 0;
        }
      } else if (t.mode === 'work') {
        // side of the ship that looks at the open water
        t.u = Math.min(1, t.u + dt / 45);
        const e = ease(t.u),
          side = (t.side = v.leg.side ?? t.side ?? 1),
          a = (t.k ? -0.3 : 0.27) * v.L,
          off = v.B / 2 + t.L / 2 + 1.2,
          sx = Math.sin(v.h),
          sz = Math.cos(v.h),
          px = sz * side,
          pz = -sx * side,
          X = v.x + sx * a + px * off,
          Z = v.z + sz * a + pz * off;
        t.x = lerp(t.from[0], X, e);
        t.z = lerp(t.from[1], Z, e);
        t.h = t.from[2] + wrap(Math.atan2(-px, -pz) - t.from[2]) * e;
        if (!on) {
          t.mode = 'back';
          t.from = [t.x, t.z, t.h];
          t.u = 0;
        }
      } else if (t.mode === 'back') {
        t.u = Math.min(1, t.u + dt / 50);
        const e = ease(t.u);
        t.x = lerp(t.from[0], t.spot.x, e);
        t.z = lerp(t.from[1], t.spot.z, e);
        t.h = t.from[2] + wrap(t.spot.h - t.from[2]) * e;
        if (t.u >= 1) {
          t.mode = 'wait';
        }
      }
      t.w = Math.hypot(t.x - x, t.z - z) / dt;
    }
  }
}
