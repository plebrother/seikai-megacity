// Underground network model for the x-ray view. Pure JS (runs in node for tests).
// Turns rail.json into lines that can be sampled by arc position and that never run through each other:
// platforms are levelled, and where two tunnels would touch, the later line dives under the earlier one.
// Data that already keeps its clearances passes through unchanged.
import { hashStr } from '../../core/rng.js';
export const TUBE_R = 4.6,
  TUBE_CY = 2.4; // tunnel radius and axis height above the rail
const CLEAR = 9.2,
  NEAR = 15,
  SLOPE = 0.035,
  GRADE = 0.04; // vertical spacing of crossing tunnels, plan distance that counts, dive gradient, steepest track
export const css = (c) => '#' + (c >>> 0).toString(16).padStart(6, '0').slice(-6);

const neg = (Y) => Float64Array.from(Y, (y) => -y);
/** Lateral distance of the track centres from the line axis per station type. */
export const LAT = { side: 1.9, island: 6.4, deep: 6.4, lower: 6.4 };

export class Line {
  constructor(l, idx) {
    this.id = String(l.id);
    this.idx = idx;
    this.zh = l.zh || this.id;
    this.kind = l.kind || 'main';
    this.metro = this.kind === 'metro';
    this.color = l.color ?? 0x5e8fc2;
    this.closed = !!l.closed;
    this.tracks = l.tracks || 2;
    let p = (l.pts || []).filter((q) => q && q.length > 2 && q.every(Number.isFinite));
    const st = l.st || '';
    this.ok = p.length > 1;
    if (!this.ok) {
      this.stations = [];
      return;
    }
    const letter = (i) => (typeof st === 'string' ? st[i] : Array.isArray(st) ? st[i] : 0) || (this.metro ? 'T' : 'V');
    // underground records without a name are pass-through points: no platform there
    this.stations = (l.stations || [])
      .filter((s) => s && Number.isFinite(s.x) && Number.isFinite(s.z) && (s.name || (s.kind && s.kind !== 'under')))
      .map((s, i) => ({
        id: s.id || `${this.id}_${i}`,
        name: s.name || '',
        s: s.s ?? 0,
        x: s.x,
        y: s.y ?? 0,
        z: s.z,
        len: Math.max(60, Math.min(420, s.len || 160)),
        kind: s.kind || 'elevated',
        platform: s.platform,
        exits: Array.isArray(s.exits) ? s.exits.filter((e) => e && Number.isFinite(e.x) && Number.isFinite(e.z)) : [],
        line: this,
      }));
    // a terminus sits on the last point: give the platform (and a short tail track) room beyond it
    let pre = 0;
    const seg = (a, b) => Math.hypot(b[0] - a[0], b[2] - a[2]);
    let L = 0;
    for (let i = 1; i < p.length; i++) L += seg(p[i - 1], p[i]);
    const seq = p.map((q, i) => [q[0], q[1], q[2], letter(Math.min(i, p.length - 2))]);
    if (!this.closed && this.metro)
      for (const s of this.stations) {
        const ext = (a, b, d) => {
          const k = d / (seg(a, b) || 1);
          return [b[0] + (b[0] - a[0]) * k, b[1], b[2] + (b[2] - a[2]) * k, b[3]];
        };
        const over = s.len / 2 + 14;
        if (s.s < over && !pre) {
          pre = over - s.s;
          seq.unshift(ext(seq[1], seq[0], pre));
        }
        if (L - s.s < over && !this.tail) {
          this.tail = over - (L - s.s);
          seq.push(ext(seq[seq.length - 2], seq[seq.length - 1], this.tail));
        }
      }
    this.pre = pre;
    for (const s of this.stations) s.s += pre;
    const n = seq.length;
    this.n = n;
    this.X = new Float64Array(n);
    this.Y = new Float64Array(n);
    this.Z = new Float64Array(n);
    this.S = new Float64Array(n);
    this.st = seq.map((q) => q[3]);
    seq.forEach((q, i) => {
      this.X[i] = q[0];
      this.Y[i] = q[1];
      this.Z[i] = q[2];
      this.S[i] = i ? this.S[i - 1] + Math.hypot(q[0] - seq[i - 1][0], q[2] - seq[i - 1][2]) : 0;
    });
    this.L = this.S[n - 1];
    this.lane = new Float32Array(n);
    this.under = this.st.some((c) => c === 'T' || c === 'U');
  }
  wrap(s) {
    return this.closed ? ((s % this.L) + this.L) % this.L : s;
  }
  /** Distance along the line between two positions (shortest way on a loop), signed. */
  ds(a, b) {
    let d = b - a;
    if (this.closed) {
      d = ((d % this.L) + this.L) % this.L;
      if (d > this.L / 2) d -= this.L;
    }
    return d;
  }
  seg(s) {
    let a = 0,
      b = this.n - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (this.S[m] <= s) a = m;
      else b = m;
    }
    return a;
  }
  /** Point on the axis: writes x, y (rail top), z, unit heading dx, dz into o. Beyond the ends the line runs straight on. */
  at(s, o = {}) {
    s = this.wrap(s);
    const i = this.seg(s),
      S = this.S,
      l = S[i + 1] - S[i] || 1,
      t = (s - S[i]) / l,
      u = Math.max(0, Math.min(1, t)),
      X = this.X,
      Z = this.Z;
    o.x = X[i] + (X[i + 1] - X[i]) * t;
    o.y = this.Y[i] + (this.Y[i + 1] - this.Y[i]) * u;
    o.z = Z[i] + (Z[i + 1] - Z[i]) * t;
    // heading blends between the segment and its neighbours, so things swept along the line do not kink
    const T = this.T || this.tangents(),
      j = i * 2;
    let dx = T[j] + (T[j + 2] - T[j]) * u,
      dz = T[j + 1] + (T[j + 3] - T[j + 1]) * u;
    const q = Math.hypot(dx, dz) || 1;
    o.dx = dx / q;
    o.dz = dz / q;
    o.grade = (this.Y[i + 1] - this.Y[i]) / l;
    return o;
  }
  tangents() {
    const { n, X, Z } = this,
      T = (this.T = new Float64Array(n * 2)),
      dir = (a, b) => {
        const x = X[b] - X[a],
          z = Z[b] - Z[a],
          l = Math.hypot(x, z) || 1;
        return [x / l, z / l];
      };
    for (let i = 0; i < n; i++) {
      const a = i ? dir(i - 1, i) : this.closed ? dir(n - 2, n - 1) : dir(0, 1),
        b = i < n - 1 ? dir(i, i + 1) : this.closed ? dir(0, 1) : a;
      const x = a[0] + b[0],
        z = a[1] + b[1],
        l = Math.hypot(x, z);
      T[i * 2] = l > 0.05 ? x / l : b[0];
      T[i * 2 + 1] = l > 0.05 ? z / l : b[1];
    }
    return T;
  }
  /** Splits the line so that station ends are vertices, resolution stays at most `step`. */
  resample(step = 25) {
    const cut = new Set([0, this.L]);
    for (const q of this.stations)
      if (q.kind === 'under')
        for (const d of [-q.len / 2, q.len / 2]) {
          const s = this.wrap(q.s + d);
          if (s > 0 && s < this.L) cut.add(s);
        }
    for (let i = 1; i < this.n - 1; i++) {
      let ok = true;
      for (const c of cut) if (Math.abs(c - this.S[i]) < 2 && c !== 0 && c !== this.L) ok = false;
      if (ok) cut.add(this.S[i]);
    }
    const a = [...cut].sort((p, q) => p - q),
      f = [];
    for (let i = 0; i < a.length; i++) {
      if (i) {
        const d = a[i] - a[i - 1],
          k = Math.ceil(d / step - 0.2);
        for (let j = 1; j < k; j++) f.push(a[i - 1] + (d * j) / k);
      }
      f.push(a[i]);
    }
    const X = [],
      Y = [],
      Z = [],
      st = [],
      o = {};
    for (const s of f) {
      const i = this.seg(s);
      this.at(s === this.L ? s - 1e-7 : s, o);
      X.push(o.x);
      Y.push(o.y);
      Z.push(o.z);
      st.push(this.st[i]);
    }
    this.n = f.length;
    this.S = Float64Array.from(f);
    this.X = Float64Array.from(X);
    this.Y = Float64Array.from(Y);
    this.Z = Float64Array.from(Z);
    this.st = st;
    this.lane = new Float32Array(this.n);
    this.T = null;
  }
  level() {
    for (const q of this.stations) {
      if (q.kind !== 'under') continue;
      const y = this.at(q.s).y;
      q.y = y;
      const h = q.len / 2 + 12,
        b = 110;
      for (let i = 0; i < this.n; i++) {
        const d = Math.abs(this.ds(q.s, this.S[i]));
        if (d < h + b) {
          const t = d < h ? 1 : 1 - (d - h) / b,
            k = t * t * (3 - 2 * t);
          this.Y[i] += (y - this.Y[i]) * k;
        }
      }
    }
  }
  /** Lowers the track where it is steeper than `max`, platforms stay level. */
  ease(max) {
    for (let r = 0; r < 4; r++) {
      const v = neg(this.Y);
      this.spread(v, max);
      let ch = 0;
      for (const q of this.stations) {
        if (q.kind !== 'under') continue;
        const h = q.len / 2 + 12;
        let m = -1e9;
        for (let k = 0; k < 2; k++)
          for (let i = 0; i < this.n; i++)
            if (Math.abs(this.ds(q.s, this.S[i])) < h) {
              if (k) {
                ch = Math.max(ch, m - v[i]);
                v[i] = m;
              } else m = Math.max(m, v[i]);
            }
      }
      for (let i = 0; i < this.n; i++) this.Y[i] = -v[i];
      if (ch < 0.01) break;
    }
  }
  /** Spreads a per point value along the line so that it changes by at most `slope` per metre (upper envelope). */
  spread(v, slope) {
    const n = this.n;
    for (let r = 0; r < (this.closed ? 2 : 1); r++) {
      for (let i = 1; i < n; i++) v[i] = Math.max(v[i], v[i - 1] - slope * (this.S[i] - this.S[i - 1]));
      for (let i = n - 2; i >= 0; i--) v[i] = Math.max(v[i], v[i + 1] - slope * (this.S[i + 1] - this.S[i]));
      if (this.closed) v[0] = v[n - 1] = Math.max(v[0], v[n - 1]);
    }
    return v;
  }
}

/** Returns { lines, groups }. A group is a set of underground stations that belong together (interchange). */
export function buildNet(json) {
  const lines = (json?.lines || []).map((l, i) => new Line(l, i)).filter((l) => l.ok);
  const deep = lines.filter((l) => l.metro || l.under),
    cell = 40,
    H = new Map(),
    key = (x, z) => Math.floor(x / cell) * 100003 + Math.floor(z / cell);
  for (const l of deep) l.resample();
  for (const l of deep) l.level();
  for (const l of deep.sort((a, b) => a.metro - b.metro || a.idx - b.idx)) {
    const T = l.tangents(),
      under = (i) => l.st[i] === 'T' || l.st[i] === 'U';
    const near = (i, cb) => {
      const x = l.X[i],
        z = l.Z[i];
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (const q of H.get(key(x + a * cell, z + b * cell)) || []) {
            const dx = x - q.x,
              dz = z - q.z,
              al = dx * q.dx + dz * q.dz;
            if (Math.abs(al) < 14 && Math.abs(dx * q.dz - dz * q.dx) < NEAR) cb(q);
          }
    };
    if (l.metro)
      for (let it = 0; it < 12; it++) {
        // push down until nothing touches
        const need = new Float64Array(l.n);
        let any = false;
        for (let i = 0; i < l.n; i++) {
          if (!under(i)) continue;
          const c = [];
          near(i, (q) => c.push(q.y));
          c.sort((a, b) => b - a);
          let y = l.Y[i];
          for (const o of c) if (Math.abs(y - o) < CLEAR - 0.6) y = o - CLEAR;
          need[i] = l.Y[i] - y;
          if (need[i] > 0.01) any = true;
        }
        if (!any) break;
        for (const q of l.stations) {
          if (q.kind !== 'under') continue;
          let m = 0;
          const h = q.len / 2 + 30;
          for (let k = 0; k < 2; k++)
            for (let i = 0; i < l.n; i++)
              if (Math.abs(l.ds(q.s, l.S[i])) < h) {
                if (k) need[i] = m;
                else m = Math.max(m, need[i]);
              }
        }
        l.spread(need, SLOPE);
        for (let i = 0; i < l.n; i++) l.Y[i] -= need[i];
        l.ease(GRADE);
      }
    // lines that share a corridor get lanes: seen from far away they are drawn next to each other like on a map
    const lane = new Float32Array(l.n),
      run = new Float32Array(l.n);
    for (let i = 0; i < l.n; i++)
      near(i, (q) => {
        const c = q.dx * T[i * 2] + q.dz * T[i * 2 + 1];
        if (Math.abs(c) < 0.94) return;
        const v = Math.abs(q.lane) + 1;
        if (v > Math.abs(lane[i])) lane[i] = v * Math.sign(c);
      });
    let a = 0;
    for (let i = 1; i <= l.n; i++)
      if (i === l.n || lane[i] !== lane[a]) {
        if (l.S[Math.min(i, l.n - 1)] - l.S[a] > 260) for (let k = a; k < i; k++) run[k] = lane[k];
        a = i;
      }
    const P = l.spread(
        run.map((v) => Math.max(0, v)),
        1 / 260,
      ),
      N = l.spread(
        run.map((v) => Math.max(0, -v)),
        1 / 260,
      );
    for (let i = 0; i < l.n; i++) l.lane[i] = P[i] - N[i];
    for (let i = 0; i < l.n; i++) {
      if (!under(i)) continue;
      const k = key(l.X[i], l.Z[i]);
      let q = H.get(k);
      if (!q) H.set(k, (q = []));
      q.push({ x: l.X[i], y: l.Y[i], z: l.Z[i], dx: T[i * 2], dz: T[i * 2 + 1], lane: run[i] });
    }
  }
  // interchanges
  const S = [],
    groups = [];
  for (const l of lines)
    for (const q of l.stations) {
      if (q.kind !== 'under') continue;
      const o = l.at(q.s);
      q.x = o.x;
      q.y = o.y;
      q.z = o.z;
      q.yaw = Math.atan2(o.dx, o.dz);
      S.push(q);
    }
  const varied = new Set(S.map((q) => q.platform)).size > 1;
  for (const q of S) {
    let g = groups.find((r) =>
      r.st.some((o) => o.line !== q.line && Math.hypot(o.x - q.x, o.z - q.z) < (o.name === q.name ? 420 : 90)),
    );
    if (!g) groups.push((g = { st: [] }));
    g.st.push(q);
    q.group = g;
  }
  for (const g of groups) {
    g.st.sort((a, b) => b.y - a.y);
    g.name = g.st.find((q) => q.name)?.name || '';
    g.x = g.st.reduce((s, q) => s + q.x, 0) / g.st.length;
    g.z = g.st.reduce((s, q) => s + q.z, 0) / g.st.length;
    g.y1 = g.st[0].y + 9;
    g.y0 = g.st[g.st.length - 1].y;
    g.r = Math.max(...g.st.map((q) => Math.hypot(q.x - g.x, q.z - g.z) + q.len / 2));
    g.st.forEach((q, i) => {
      const under = g.st.slice(0, i).some((o) => Math.hypot(o.x - q.x, o.z - q.z) < 60);
      q.stacked = under;
      q.type = under
        ? 'lower'
        : q.platform === 'deep'
          ? 'deep'
          : varied && q.platform === 'island'
            ? 'island'
            : varied
              ? 'side'
              : hashStr(q.id) % 5 < 2
                ? 'side'
                : 'island';
    });
    g.other = [];
    for (const l of lines)
      for (const q of l.stations)
        if (
          q.kind !== 'under' &&
          l.kind !== 'freight' &&
          q.name &&
          Math.hypot(q.x - g.x, q.z - g.z) < (q.name === g.name ? 420 : 150)
        )
          g.other.push(q);
  }
  return { lines, groups, stations: S };
}
/** Depth below the street decides between a shallow box and a deep station; called once the ground height is known. */
export function classify(net, ground) {
  for (const g of net.groups)
    for (const q of g.st) {
      const h = ground(q.x, q.z);
      q.ground = Number.isFinite(h) && h > -500 ? Math.max(h, q.y + 7) : q.y + 17;
      q.depth = q.ground - q.y;
      if (q.type !== 'lower' && q.depth > 25) q.type = 'deep';
      q.lat = LAT[q.type];
    }
}
/** Lateral track distance along a line: tracks spread out around island platforms (same taper as src/layers/rail-geom.js). */
export function latAt(line, s) {
  let v = 1.9;
  for (const q of line.stations) {
    if (q.kind !== 'under' || !(q.lat > 2)) continue;
    const d = Math.abs(line.ds(q.s, s)) - q.len / 2 - 14;
    if (d < 90) {
      const t = Math.min(1, Math.max(0, 1 - d / 90));
      v = Math.max(v, 1.9 + (q.lat - 1.9) * t * t * (3 - 2 * t));
    }
  }
  return v;
}
