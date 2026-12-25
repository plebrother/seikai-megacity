// Railway operation: a deterministic periodic timetable for every line of rail.json. Pure JS (node, workers, browser).
//
//   const net = buildNetwork(railJson);            net.lines (Map id -> op), net.trains [{ id, op, sv, k, cars, len, t0 }]
//   position(op, train, t, out)                    O(1): { s, v, dir, state, station, next, door, left } at any time t (seconds)
//   carPose(op, train, out, i, pose)               world pose of car i for that state, bending along the track (y = top of the rails)
//   crossovers(op), passingLoops(op), trackDirs(op)   turnouts and running directions, for whoever draws the track
//   departures(net, stationName, t, n)             next trains of a station, for displays
//   approach(op, arcAt(op, x, z), t, ahead)        seconds until a train reaches a place on the line, for level crossings
//
// How it works. All trains of a service repeat one cycle of N * headway seconds, train k is k headways late. The cycle is a list of
// segments with constant acceleration, so a position is one table lookup and one quadratic. Traffic keeps to the LEFT: a train going
// up in arc position s runs on the left track of its pair, its opposite on the right one. Lateral offsets are metres to the left of
// increasing s and come from src/layers/rail-geom.js, the rules the track itself is drawn with. Four-track loops run both directions
// side by side (slow outside, fast inside); four-track lines with a terminus are two independent double tracks (slow pair left, fast
// pair right), so that turning trains never cross the rails of the other service. Trains only call where their track has a platform:
// with platforms at the outer tracks alone, whatever runs on the inner tracks passes as an express and both pairs serve all stations.
// Single track: two trains meet in the passing loop of a station (mountain) or half way (funicular, two cars on one cable).
import { hashStr } from './rng.js';
import * as RG from '../src/layers/rail-geom.js';

// v km/h, head s between trains, a / b acceleration and service brake m/s2, p speed (m/s) above which power limits acceleration,
// lat comfortable lateral acceleration in curves (cant included), block smallest distance between two trains on
// one track m, turn [min,max] terminal turnback s, dw [min,max] station dwell s, x length of a crossover m, w curvature window m
const K = (v, head, a, b, p, lat, block, turn, dw, x, w) => ({ v, head, a, b, p, lat, block, turn, dw, x, w });
export const RAIL_KIND = {
  loop: K(90, 180, 0.85, 0.85, 12, 1.2, 150, [60, 90], [42, 60], 60, 40),
  main: K(100, 240, 0.8, 0.85, 12, 1.2, 200, [60, 120], [41, 60], 60, 40),
  private: K(90, 300, 0.8, 0.85, 12, 1.15, 200, [60, 180], [25, 45], 60, 35),
  metro: K(70, 210, 0.9, 0.95, 11, 1.1, 120, [45, 100], [25, 45], 50, 30),
  hsr: K(270, 600, 0.6, 0.6, 25, 1.45, 1200, [200, 420], [62, 100], 90, 90),
  freight: K(75, 1500, 0.16, 0.35, 7, 0.9, 600, [300, 1200], [60, 90], 80, 40),
  mountain: K(45, 1200, 0.6, 0.7, 7, 1.0, 200, [60, 900], [30, 45], 45, 25),
  monorail: K(75, 360, 0.85, 0.9, 11, 1.1, 150, [60, 240], [25, 45], 45, 30),
  tram: K(35, 300, 0.9, 1.0, 6, 0.8, 30, [40, 230], [25, 40], 22, 10),
  funicular: K(17, 480, 0.3, 0.3, 9, 9, 40, [60, 420], [60, 420], 0, 25), // two cars on one cable: the same speed at every moment, so no other limits
};
export const railKind = (k) => RAIL_KIND[k] || RAIL_KIND.main;
/** Stations of these single track lines have a passing loop: the straight track stays on the axis, the second one lies one track
 *  spacing to the right and joins between `out` and `flat` metres behind the platform ends (Path.loop in src/layers/rail-path.js). */
const LOOP = { mountain: { out: 60, flat: 15 } };

// Cars: [length over couplers, bogie distance]. The meshes in src/props/trains.js ('train_' + id) use the same numbers.
export const CARS = {};
const car = (ids, len, base) => {
  for (const i of ids.split(' ')) CARS[i] = { id: i, len, base };
};
car(
  'loop_c loop_m loop_p chuo_c chuo_m chuo_p keihin_c keihin_m keihin_p soto_c soto_m soto_p joban_c joban_m joban_p takasaki_c takasaki_m takasaki_p',
  20,
  13.8,
);
car('keio_c keio_m keio_p tobu_c tobu_m tobu_p', 20, 13.6);
car('toyoko_c toyoko_m toyoko_p seibu_c seibu_m seibu_p keisei_c keisei_m keisei_p', 18, 12.2);
car('m2_c m2_m m3_c m3_m m4_c m4_m m6_c m6_m m7_c m7_m m8_c m8_m', 20, 13.6);
car('m1_c m1_m m5_c m5_m', 16, 10.6);
car('hsrw_c hsrn_c', 26.5, 16.5);
car('hsrw_m hsrw_p hsrn_m hsrn_p', 25, 17.5);
car('yumori_a yumori_b', 16, 10.4);
car('monoair_c monoair_m monosen_c monosen_m', 15, 9.4);
car('niji_c niji_m', 9.4, 5.6);
car('tram_dd tram_ddn', 9.2, 3.2);
car('tram_old', 11.6, 5.6);
car('tram_new_c', 9.6, 4.4);
car('tram_new_m', 7.4, 3.4);
export const FUNI_GRADES = [14, 20, 27, 34, 43]; // per cent; the steps of a funicular car are made for one gradient
for (const g of FUNI_GRADES) car(`funi_a${g} funi_b${g} funi_c${g} funi_d${g}`, 12.8, 7);
car('loco', 17.6, 10.2);
car('cont_a cont_b cont_c', 20.4, 14.2);
car('tank', 14, 8.6);
car('hopper', 12.4, 7.4);

const EMU = (p, n) => ({ n, c: p + '_c', m: p + '_m', p: p + '_p' }),
  MET = (p, n) => ({ n, c: p + '_c', m: p + '_m', p: p + '_m' });
const STOCK = {
  loop: EMU('loop', 11),
  chuo: EMU('chuo', 10),
  keihin: EMU('keihin', 10),
  soto: EMU('soto', 10),
  joban: EMU('joban', 8),
  takasaki: EMU('takasaki', 8),
  keio: EMU('keio', 8),
  toyoko: EMU('toyoko', 8),
  seibu: EMU('seibu', 8),
  tobu: EMU('tobu', 6),
  keisei: EMU('keisei', 8),
  hsr_w: EMU('hsrw', 16),
  hsr_n: EMU('hsrn', 10),
  m1: MET('m1', 6),
  m2: MET('m2', 6),
  m3: MET('m3', 8),
  m4: MET('m4', 6),
  m5: MET('m5', 8),
  m6: MET('m6', 8),
  m7: MET('m7', 8),
  m8: MET('m8', 8),
  mono_air: MET('monoair', 6),
  mono_sen: MET('monosen', 4),
  niji: MET('niji', 6),
};
const BY_KIND = {
  loop: ['loop'],
  main: ['chuo', 'keihin', 'soto', 'joban', 'takasaki'],
  private: ['keio', 'toyoko', 'seibu', 'tobu', 'keisei'],
  metro: ['m2', 'm3', 'm4', 'm6', 'm7', 'm8'],
  hsr: ['hsr_w', 'hsr_n'],
  monorail: ['mono_air', 'niji', 'mono_sen'],
};
/** Cars of one train, front (+s end) first: [{ id, len, base, off, flip }]; off = car centre relative to the train centre along s. */
export function formation(line, k, maxLen = 1e9) {
  let ids;
  const kind = line.kind,
    h = hashStr(String(line.id));
  if (kind === 'tram') {
    const q = /鹭/.test(line.zh || '') ? (h + k) % 5 : 3 + ((h + k) % 2);
    ids =
      q === 4
        ? ['tram_new_c', 'tram_new_m', 'tram_new_c']
        : q === 3
          ? ['tram_old']
          : [q === 1 ? 'tram_ddn' : 'tram_dd'];
  } else if (kind === 'mountain') ids = ['yumori_a', 'yumori_b'];
  else if (kind === 'funicular') {
    // a red and a blue or a claret and a green car, always with the same end uphill
    const p = line.pts || [],
      a = p[0] || [0, 0, 0],
      b = p[p.length - 1] || a,
      up = b[1] - a[1],
      g = (Math.abs(up) / Math.max(1, Math.hypot(b[0] - a[0], b[2] - a[2]))) * 100,
      q = FUNI_GRADES.reduce((r, v) => (Math.abs(v - g) < Math.abs(r - g) ? v : r)),
      id = `funi_${'abcd'[(h & 1) * 2 + (k & 1)]}${q}`;
    return [{ id, len: CARS[id].len, base: CARS[id].base, off: 0, flip: up < 0 ? 1 : 0 }];
  } else if (kind === 'freight') {
    // wagons run in blocks, a locomotive at each end
    const pat = [
      ['cont_a', 'cont_b', 'cont_a', 'cont_c'],
      ['tank', 'tank', 'tank', 'tank'],
      ['hopper', 'hopper', 'hopper', 'hopper'],
      ['cont_c', 'cont_a', 'cont_b', 'cont_b'],
    ];
    ids = ['loco'];
    for (let i = 0; i < 4; i++) ids.push(...pat[(h + k * 3 + i * (1 + (k & 1))) % 4]);
    ids.push('loco');
  } else {
    const st = STOCK[line.id] || STOCK[(BY_KIND[kind] || BY_KIND.main)[h % (BY_KIND[kind] || BY_KIND.main).length]],
      step = kind === 'hsr' ? 8 : 3;
    let n = st.n;
    const L = (c) => 2 * CARS[st.c].len + (c - 2) * CARS[st.m].len;
    while (n > 2 && L(n) > maxLen + 4) n--;
    ids = Array.from({ length: n }, (_, i) =>
      i === 0 || i === n - 1 ? st.c : i % step === (step >> 1) + (step === 3 ? 1 : 0) ? st.p : st.m,
    );
  }
  const len = ids.reduce((s, i) => s + CARS[i].len, 0);
  let q = len / 2;
  const last = ids.length - 1;
  return ids.map((id, i) => {
    const c = CARS[id],
      off = q - c.len / 2;
    q -= c.len;
    return { id, len: c.len, base: c.base, off, flip: last > 0 && i === last ? 1 : 0 };
  });
}

/** Centre line of a rail line with O(1) lookup. Positions between points are linear with mitred offsets, exactly like core/ribbon.js draws it. */
export class RailPath {
  constructor(line) {
    const p = (line.pts || []).filter((q) => q && q.length > 2 && q.every(Number.isFinite)),
      P = [],
      st = line.st || '';
    let T = '';
    p.forEach((q, i) => {
      const a = P[P.length - 1];
      if (a && Math.hypot(q[0] - a[0], q[2] - a[2]) < 0.05) return;
      if (a) T += st[Math.min(i - 1, st.length - 1)] || 'G';
      P.push(q);
    });
    if (P.length < 2) throw new Error(`line ${line.id}: no geometry`);
    this.closed = !!line.closed;
    if (this.closed && Math.hypot(P[0][0] - P[P.length - 1][0], P[0][2] - P[P.length - 1][2]) > 0.05) {
      P.push(P[0].slice());
      T += T[0];
    }
    const n = (this.n = P.length),
      S = (this.S = new Float64Array(n));
    this.P = P;
    this.st = T;
    for (let i = 1; i < n; i++) S[i] = S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]);
    this.L = S[n - 1];
    const N = (this.N = new Float64Array(n * 2));
    for (let i = 0; i < n; i++) {
      const a = i ? P[i - 1] : this.closed ? P[n - 2] : null,
        b = P[i],
        c = i < n - 1 ? P[i + 1] : this.closed ? P[1] : null;
      let ax = a ? b[0] - a[0] : c[0] - b[0],
        az = a ? b[2] - a[2] : c[2] - b[2],
        cx = c ? c[0] - b[0] : ax,
        cz = c ? c[2] - b[2] : az;
      const la = Math.hypot(ax, az),
        lc = Math.hypot(cx, cz);
      ax /= la;
      az /= la;
      cx /= lc;
      cz /= lc;
      let x = az + cz,
        z = -ax - cx;
      const l = Math.hypot(x, z) || 1;
      x /= l;
      z /= l;
      const m = 1 / Math.max(0.4, x * az - z * ax);
      N[i * 2] = x * m;
      N[i * 2 + 1] = z * m;
    }
    this.tail = [0, 0]; // straight track behind a terminus, before the first and after the last point
    this.g = 1 / Math.max(2, this.L / n / 2);
    const m = Math.ceil(this.L * this.g) + 1,
      G = (this.G = new Uint32Array(m));
    for (let i = 0, j = 0; i < m; i++) {
      while (j < n - 2 && S[j + 1] <= i / this.g) j++;
      G[i] = j;
    }
  }
  /** Span index at arc position s (wrapped on closed lines, clamped on open ones). */
  span(s) {
    const S = this.S;
    let i = this.G[Math.max(0, Math.min(this.G.length - 1, (s * this.g) | 0))];
    while (i < this.n - 2 && S[i + 1] <= s) i++;
    return i;
  }
  wrap(s) {
    return this.closed ? ((s % this.L) + this.L) % this.L : s;
  }
  /** World position at s, offset metres to the left. Open lines continue straight beyond their ends. Writes o[k..k+2], returns the span. */
  at(s, off, o, k = 0) {
    s = this.wrap(s);
    const i = this.span(s),
      S = this.S,
      t = (s - S[i]) / (S[i + 1] - S[i]),
      a = this.P[i],
      b = this.P[i + 1],
      N = this.N,
      j = i * 2;
    o[k] = a[0] + N[j] * off + (b[0] + N[j + 2] * off - a[0] - N[j] * off) * t;
    o[k + 1] = a[1] + (b[1] - a[1]) * t;
    o[k + 2] = a[2] + N[j + 1] * off + (b[2] + N[j + 3] * off - a[2] - N[j + 1] * off) * t;
    return i;
  }
  /** Signed curvature (1/m, positive = turning left) around s from the angle between two chords of length w. */
  curve(s, w) {
    const a = [0, 0, 0],
      b = [0, 0, 0],
      c = [0, 0, 0];
    if (!this.closed) s = Math.max(w, Math.min(this.L - w, s));
    this.at(s - w, 0, a);
    this.at(s, 0, b);
    this.at(s + w, 0, c);
    let d = Math.atan2(b[2] - a[2], b[0] - a[0]) - Math.atan2(c[2] - b[2], c[0] - b[0]);
    d -= Math.round(d / 6.283185307179586) * 6.283185307179586;
    return d / w;
  }
}

/** One track of a line: lateral offset along s, spread around island platforms, and its speed limits. */
const STEP = 5,
  smooth = (t) => {
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return t * t * (3 - 2 * t);
  };
class Track {
  constructor(line, path, q, i, curv) {
    this.i = i;
    this.path = path;
    this.base = RG.trackOffsets(line.kind, line.tracks)[i];
    const n = curv.length,
      L = path.L,
      T = (this.tab = new Float32Array(n + 1).fill(this.base));
    for (const st of line.stations || []) {
      if (!st?.name || st.platform !== 'island' || !Number.isFinite(st.s)) continue; // stations without a name are not drawn
      const r = (st.len || 200) / 2 + RG.FLAT + RG.TAPER;
      for (let j = 0; j < n; j++) {
        let u = j * STEP - st.s;
        if (path.closed) u -= Math.round(u / L) * L;
        if (Math.abs(u) > r) continue;
        const v = RG.trackOffset(line.kind, line.tracks, i, [{ ...st, u }]);
        if (Math.abs(v - this.base) > Math.abs(T[j] - this.base)) T[j] = v;
      }
    }
    T[n] = T[n - 1];
    const lim = (this.limit = new Float32Array(n)),
      w = 8,
      vm = q.v / 3.6,
      at = (j) => T[path.closed ? (j + n - 1) % (n - 1) : Math.max(0, Math.min(n - 1, j))];
    for (let j = 0; j < n; j++) {
      const k = curv[j] + (at(j - w) - 2 * at(j) + at(j + w)) / (w * w * STEP * STEP);
      lim[j] = Math.max(3.5, Math.min(vm, Math.sqrt(q.lat / Math.max(1e-6, Math.abs(k)))));
    }
  }
  /** Lateral offset at arc position s. */
  off(s) {
    const p = this.path;
    s = p.closed ? p.wrap(s) : s < 0 ? 0 : s > p.L ? p.L : s;
    const x = s / STEP,
      j = x | 0,
      T = this.tab;
    return T[j] + (T[j + 1] - T[j]) * (x - j);
  }
}

/** Everything needed to run one line. importance(name) 0..1 lengthens the dwell at interchanges. */
export function buildLine(line, importance = () => 0) {
  const q = railKind(line.kind),
    path = new RailPath(line),
    L = path.L,
    closed = path.closed,
    hash = hashStr(String(line.id)),
    curv = Float64Array.from({ length: Math.ceil(L / STEP) + 1 }, (_, i) => path.curve(Math.min(L, i * STEP), q.w)),
    n = RG.trackOffsets(line.kind, line.tracks).length;
  const op = {
    id: line.id,
    zh: line.zh || String(line.id),
    kind: line.kind,
    color: line.color ?? 0x8090a0,
    line,
    q,
    path,
    gap: RG.kindOf(line.kind).sp,
    tracks: Array.from({ length: n }, (_, i) => new Track(line, path, q, i, curv)),
    services: [],
    trains: [],
    stations: [],
  };
  let st = (line.stations || [])
    .map((s, i) => ({
      i,
      name: s.name || '',
      s: Number.isFinite(s.s) ? s.s : NaN,
      len: s.len || 100,
      platform: s.platform || 'side',
      ref: s,
    }))
    .filter((s) => Number.isFinite(s.s) && s.s > -1 && s.s < L + 1)
    .sort((a, b) => a.s - b.s);
  if (closed) st = st.filter((s, i) => s.name && !(i && L - s.s < 1 && st[0].s < 1)); // the closing station may be listed twice
  const edge = (i) => {
      const p = path.P[i];
      return Math.max(Math.abs(p[0]), Math.abs(p[2])) > 23400;
    },
    named = st.filter((s) => s.name);
  if (!closed && !named.length) return op;
  // an end is open when the line leaves the map there: trains run out at speed and come back later
  op.stations = named;
  op.openA = !closed && !!(line.open0 ?? (edge(0) && (!st[0].name || named[0].s > 900)));
  op.openB =
    !closed && !!(line.open1 ?? (edge(path.n - 1) && (!st[st.length - 1].name || L - named[named.length - 1].s > 900)));
  if (!closed)
    for (const s of named) {
      const need = s.len / 2 + 16;
      if (!op.openA) path.tail[0] = Math.max(path.tail[0], need - s.s);
      if (!op.openB) path.tail[1] = Math.max(path.tail[1], need - L + s.s);
    } // same rule as the track layer
  const freight = line.kind === 'freight',
    stops = named
      .map((s, i) => i)
      .filter((i) => !freight || i === 0 || i === named.length - 1 || /货|码头|场/.test(named[i].name));
  const both = n >= 4 ? stops.filter((i) => doorSide(op, 1, i) && doorSide(op, n - 2, i)) : [],
    inner = both.length * 2 >= stops.length; // inner: the tracks in the middle have platforms at most stations
  const svc = (o) => addService(op, { stops, head: q.head, dir: 0, up: 0, down: 0, tag: '', phase: hash % 997, ...o }),
    fast =
      n >= 4 &&
      (inner
        ? { stops: major(named, stops, importance), head: q.head * 2, fast: 1 }
        : closed
          ? { stops: both, head: q.head * 2, fast: 1 }
          : { phase: (hash % 997) + q.head / 2 });
  if (closed) {
    svc({ dir: 1, up: 0, tag: 'A' });
    if (n > 1) svc({ dir: -1, down: n - 1, tag: 'B' });
    if (n >= 4) {
      svc({ dir: 1, up: 1, tag: 'C', ...fast });
      svc({ dir: -1, down: n - 2, tag: 'D', ...fast });
    }
  } else if (line.kind === 'funicular') svc({ single: 1, cable: 1, stops: [0, named.length - 1] });
  else if (n === 1) svc({ single: 1 });
  else if (n < 4) svc({ up: 0, down: n - 1 });
  else {
    svc({ up: 0, down: 1, tag: 'L' });
    svc({ up: 2, down: 3, tag: 'R', ...fast });
  }
  return op;

  function addService(o, d) {
    const sv = makeService(o, d, importance);
    if (!sv) return;
    sv.index = o.services.length;
    o.services.push(sv);
    for (let k = 0; k < sv.N; k++)
      o.trains.push({
        id: `${o.id}:${d.tag}${k + 1}`,
        op: o,
        sv,
        k,
        t0: sv.phase + k * sv.head,
        cars: sv.forms[k % sv.forms.length],
        len: sv.forms[k % sv.forms.length].reduce((s, c) => s + c.len, 0),
        color: o.color,
      });
  }
}
/** Stops of a fast service: both ends and the interchanges, at most half of all stations. */
function major(named, stops, imp) {
  const r = stops
      .map((i) => [i, imp(named[i].name)])
      .sort((a, b) => b[1] - a[1] || a[0] - b[0])
      .slice(0, Math.max(2, Math.ceil(stops.length * 0.45)))
      .map((x) => x[0]),
    s = new Set([...r, stops[0], stops[stops.length - 1]]);
  return stops.filter((i) => s.has(i));
}

function makeService(op, d, imp) {
  const { q, path } = op,
    L = path.L,
    closed = path.closed,
    nm = op.stations,
    forms = [],
    short = Math.min(...(d.stops.length ? d.stops : [0]).map((i) => nm[i]?.len ?? 200), Infinity);
  for (let k = 0; k < 20; k++)
    forms.push(formation(op.line, k, op.kind === 'freight' ? L * 0.2 : Math.min(short, L * 0.3)));
  const len = Math.max(...forms.map((f) => f.reduce((s, c) => s + c.len, 0)));
  const sv = {
    tag: d.tag,
    fast: !!d.fast,
    dir: d.dir,
    up: d.up,
    down: d.down,
    single: !!d.single,
    len,
    forms,
    stops: [],
    xA: null,
    xB: null,
    tA: d.down,
    tB: d.up,
    meet: null,
  }; // tA, tB: track at the platform of the first and last station
  // stopping points: platform centre, moved inwards where the track ends too early for the train
  const lo = len / 2 + 2,
    clampS = (s) => (closed ? s : Math.max(lo - path.tail[0], Math.min(L + path.tail[1] - lo, s)));
  for (const i of d.stops) {
    const s = clampS(nm[i].s),
      p = sv.stops[sv.stops.length - 1];
    if (closed && !doorSide(op, d.dir > 0 ? d.up : d.down, i)) continue;
    if (!p || Math.abs(s - p.s) > 60)
      sv.stops.push({
        i,
        s,
        name: nm[i].name,
        imp: imp(nm[i].name),
        len: Math.max(len, nm[i].len),
        side: doorSide(op, d.up, i),
        sideDown: doorSide(op, d.down, i),
        sideLoop: d.single ? doorSide(op, 0, i, -op.gap) : 0,
      });
  }
  if (!closed && (!sv.stops.length || sv.stops.length + !!op.openA + !!op.openB < 2)) return null;
  if (d.cable) {
    // both cars hang on one cable: they stand and run mirrored about the middle of the line, where the passing loop is
    const m = L / 2,
      A = sv.stops[0],
      B = sv.stops[1],
      h = B && Math.min(m - A.s, B.s - m),
      F = RG.FUNI;
    if (!(h > F.flat + F.taper + len)) return null;
    A.s = m - h;
    B.s = m + h;
    sv.mid = m;
    sv.meet = [m - F.flat - F.taper, m - F.flat, m + F.flat, m + F.flat + F.taper];
  }
  // at a terminus the train stands on the track with a platform and changes tracks before or behind the station accordingly
  if (!closed && sv.stops.length) {
    const A = sv.stops[0],
      B = sv.stops[sv.stops.length - 1];
    if (!op.openA) {
      if (!A.sideDown && A.side) sv.tA = d.up;
      else A.side = A.sideDown;
      A.sideDown = A.side;
    }
    if (!op.openB) {
      if (!B.side && B.sideDown) sv.tB = d.down;
      else B.sideDown = B.side;
      B.side = B.sideDown;
    }
  }
  const mid = sv.stops.slice(1, -1);
  sv.express = [-1, 0, 1].map(
    (k) => sv.fast || (!d.single && mid.filter((x) => !(k > 0 ? x.side : x.sideDown)).length * 2 > mid.length),
  ); // by direction + 1
  if (!closed && !d.single && d.up !== d.down) {
    const A = sv.stops[0],
      B = sv.stops[sv.stops.length - 1],
      room = (B.s - A.s) / 2 - 5,
      away = (x) => Math.min(x.len / 2 + (nm[x.i].platform === 'island' ? RG.FLAT + RG.TAPER : 12), room - q.x);
    if (!op.openA) {
      const s0 = A.s + away(A);
      sv.xA = [s0, s0 + q.x];
    }
    if (!op.openB) {
      const s0 = B.s - away(B);
      sv.xB = [s0 - q.x, s0];
    }
  } // crossovers lie outside the platforms and the spread of the tracks
  // limits for the train centre: the slowest place anywhere under the train counts, crossovers are 40 km/h (only for the train that uses them)
  const W = [slowest(op.tracks[d.down], len, closed), null, slowest(op.tracks[d.up], len, closed)],
    n = W[0].length;
  const lp = LOOP[op.kind],
    xv = op.kind === 'tram' ? 4 : 11,
    lv = lp ? Math.min(xv, Math.sqrt((q.lat * (lp.out - lp.flat) ** 2) / (6 * op.gap))) : xv,
    near = (x, s) => x && s > x[0] - len / 2 - STEP && s < x[1] + len / 2 + STEP,
    out = len / 2 + 80;
  const limit = (s, dir, f) => {
    if (d.cable) return (q.v / 3.6) * f;
    const z = closed ? path.wrap(s) : Math.max(0, Math.min(L, s));
    let v = W[dir + 1][Math.min(n - 1, Math.round(z / STEP))] * f;
    const me = dir > 0 ? d.up : d.down;
    if ((sv.tA !== me && near(sv.xA, s)) || (sv.tB !== me && near(sv.xB, s))) v = Math.min(v, xv);
    if (sv.meet && s > sv.meet[0] - len / 2 - STEP && s < sv.meet[3] + len / 2 + STEP) v = Math.min(v, lv);
    return v;
  };
  /** Leg between two places as constant acceleration segments [dt, s, v, a]. e0/e1: standing start / stop, otherwise at line speed. */
  const leg = (s0, s1, e0, e1, f) => {
    const D = Math.abs(s1 - s0),
      dir = Math.sign(s1 - s0),
      c = Math.max(2, Math.ceil(D / 8)),
      h = D / c,
      v = new Float64Array(c + 1),
      at = (i) => limit(s0 + dir * h * i, dir, f);
    for (let i = 0; i <= c; i++) v[i] = at(i);
    if (e0) v[0] = 0;
    if (e1) v[c] = 0;
    for (let round = closed && !e0 && !e1 ? 0 : 1; round < 2; round++) {
      if (closed && !e0 && !e1) v[0] = v[c] = Math.min(v[0], v[c]); // non-stop around the loop: end as fast as begun
      for (let i = 0; i < c; i++) {
        const a = v[i] < q.p ? q.a : (q.a * q.p) / v[i];
        v[i + 1] = Math.min(v[i + 1], Math.sqrt(v[i] * v[i] + 2 * a * h));
      }
      for (let i = c; i > 0; i--) v[i - 1] = Math.min(v[i - 1], Math.sqrt(v[i] * v[i] + 2 * q.b * h));
    }
    const o = [];
    let T = 0;
    for (let i = 0; i < c; i++) {
      const a = (v[i + 1] * v[i + 1] - v[i] * v[i]) / (2 * h),
        dt = (2 * h) / (v[i] + v[i + 1]),
        p = o[o.length - 1];
      T += dt;
      if (p && Math.abs(p[3] - a) < 1e-7) {
        p[0] += dt;
      } else o.push([dt, s0 + dir * h * i, v[i], a]);
    }
    return { o, T, dir };
  };
  const dwell = (x, cap = 1) => q.dw[0] + (q.dw[1] - q.dw[0]) * Math.min(1, (0.15 + x.imp * 0.5) * cap),
    S = sv.stops,
    last = S.length - 1;
  let H = d.head;
  /** Places of the cycle in order: run to s, then wait. Every wait has a range that may absorb slack. */
  const plan = (f) => {
    const r = [],
      go = (s0, s1, e0, e1, w) => r.push({ ...leg(s0, s1, e0, e1, f), ...w });
    const wait = (x) => ({ kind: 'dwell', at: x, lo: q.dw[0] + (dwell(x) - q.dw[0]) * 0.5, hi: q.dw[1] }),
      turn = (x) => ({
        kind: 'turn',
        at: x,
        lo: q.turn[0],
        hi: Math.max(q.turn[0], Math.min(q.turn[1], H - q.turn[0] - 50)),
      }),
      gone = () => ({ kind: 'off', at: null, lo: 40, hi: 1e9 });
    if (closed) {
      const o = d.dir > 0 ? S : S.slice().reverse();
      if (!o.length) go(0, d.dir * L, 0, 0, { kind: 'run', at: null, lo: 0, hi: 0 });
      for (let i = 0; i < o.length; i++) {
        const a = o[i].s,
          b = o[(i + 1) % o.length];
        let e = b.s;
        if (d.dir > 0 && e <= a) e += L;
        if (d.dir < 0 && e >= a) e -= L;
        go(a, e, 1, 1, wait(b));
      }
      return r;
    }
    const A = op.openA ? -out : S[0].s,
      B = op.openB ? L + out : S[last].s;
    let s = A,
      stand = !op.openA;
    for (let i = op.openA ? 0 : 1; i <= last; i++) {
      const end = i === last && !op.openB;
      if (!end && !S[i].side) continue;
      go(s, S[i].s, stand, 1, end ? turn(S[i]) : wait(S[i]));
      s = S[i].s;
      stand = true;
    }
    if (op.openB) {
      go(s, B, stand, 0, gone());
      stand = false;
    }
    s = B;
    for (let i = op.openB ? last : last - 1; i >= 0; i--) {
      const end = i === 0 && !op.openA;
      if (!end && !S[i].sideDown) continue;
      go(s, S[i].s, stand, 1, end ? turn(S[i]) : wait(S[i]));
      s = S[i].s;
      stand = true;
    }
    if (op.openA) go(s, A, stand, 0, gone());
    return r;
  };
  let R, C, N;
  const settle = () => {
    // choose the number of trains, then spread the spare time over the waits so that the cycle is N headways
    for (let f = 1; ; f -= 0.02) {
      R = plan(f);
      const min = R.reduce((s, r) => s + r.T + r.lo, 0),
        cap = R.reduce((s, r) => s + (r.kind === 'off' ? 1e9 : r.hi - r.lo), 0);
      N = Math.max(1, Math.ceil(min / H - 1e-9));
      const slack = N * H - min,
        open = R.filter((r) => r.kind === 'off');
      if (slack > cap && cap > 0 && f > 0.8) continue;
      if (slack > cap) H = (min + cap) / N; // cannot be absorbed: a slightly shorter headway keeps the cycle whole
      const sp = N * H - min;
      const own = R.filter((r) => r.kind !== 'off'),
        room = own.reduce((x, r) => x + r.hi - r.lo, 0),
        use = Math.min(open.length ? sp * 0.5 : sp, room); // outside the map any time can be spent
      for (const r of own) r.w = r.lo + (room ? ((r.hi - r.lo) * use) / room : 0);
      for (const r of open) r.w = r.lo + (sp - use) / open.length;
      break;
    }
    C = N * H;
  };
  if (d.cable) {
    R = plan(1);
    const w = Math.max(q.turn[0], Math.min(q.turn[1], H - R[0].T));
    for (const r of R) r.w = w;
    H = R[0].T + w;
    N = 2;
    C = 2 * H;
  } else if (d.single && !closed && last > 0) {
    // one track: two trains meet in the passing loop of a station in the middle, or one train shuttles
    let best = null;
    for (let i = 1; lp && i < last; i++) {
      const c = nm[S[i].i].s,
        h = nm[S[i].i].len / 2;
      if (
        c - h - lp.out < S[0].s + len / 2 ||
        c + h + lp.out > S[last].s - len / 2 ||
        len > nm[S[i].i].len + 2 * lp.flat
      )
        continue;
      sv.meet = [c - h - lp.out, c - h - lp.flat, c + h + lp.flat, c + h + lp.out];
      const r = plan(1);
      for (const x of r) x.w = x.kind === 'dwell' ? q.dw[1] : 0;
      let t = 0;
      const arr = [];
      r.forEach((x) => {
        t += x.T;
        arr.push([x, t]);
        t += x.w;
      });
      const ab = arr[last - 1][1],
        ba = t - ab,
        up = arr[i - 1][1],
        dn = arr[last - 1 + (last - i)][1] - ab,
        need = q.turn[0] + Math.max(ab + dn - up, ba + up - dn);
      if (!best || need < best.need) best = { need, i, r, ab, ba, up, dn, meet: sv.meet };
    }
    if (best && !op.openA && !op.openB) {
      sv.meet = Object.assign(best.meet, { i: S[best.i].i });
      H = Math.max(H, best.need);
      N = 2;
      C = 2 * H;
      R = best.r;
      const wb = best.up + H - best.ab - best.dn;
      R[last - 1].w = wb;
      R[R.length - 1].w = 2 * H - best.ab - best.ba - wb;
    } else {
      sv.meet = null;
      R = plan(1);
      const min = R.reduce((s, r) => s + r.T + r.lo, 0);
      N = 1;
      H = C = Math.max(H, min);
      const e = R.filter((r) => r.kind !== 'dwell');
      for (const r of R) r.w = r.lo + (e.includes(r) ? (C - min) / e.length : 0);
    }
  } else settle();
  const assemble = () => {
    const T = [0],
      s = [],
      v = [],
      a = [],
      D = [],
      E = [],
      ev = [];
    let t = 0;
    const add = (dt, x, y, z, dir) => {
      s.push(x);
      v.push(y);
      a.push(z);
      D.push(dir);
      E.push(ev.length - 1);
      t += dt;
      T.push(t);
    };
    const wrapEv = R.map((r, i) => R[(i + 1) % R.length]);
    R.forEach((r, i) => {
      ev.push({ kind: 'run', dir: r.dir, next: r.at, t0: t, dt: r.T });
      for (const g of r.o) add(g[0], g[1], g[2], g[3], r.dir);
      const end = r.o.length ? endOf(r) : 0;
      ev.push({ kind: r.kind, dir: r.dir, at: r.at, next: wrapEv[i].at, t0: t, dt: r.w });
      add(r.w, end, 0, 0, r.dir);
    });
    sv.T = Float64Array.from(T);
    sv.T[T.length - 1] = C;
    sv.S = Float64Array.from(s);
    sv.V = Float64Array.from(v);
    sv.A = Float64Array.from(a);
    sv.D = Int8Array.from(D);
    sv.E = Uint16Array.from(E);
    sv.ev = ev;
    sv.bk = 0.25;
    const nb = Math.ceil(C * sv.bk) + 1;
    sv.B = new Uint32Array(nb);
    for (let i = 0, j = 0; i < nb; i++) {
      while (j < s.length - 1 && sv.T[j + 1] <= i / sv.bk) j++;
      sv.B[i] = j;
    }
    sv.head = H;
    sv.cycle = C;
    sv.N = N;
    sv.phase = d.phase % H;
  };
  assemble();
  for (let k = 0; k < 12 && sv.N > 1; k++) {
    const g = closest(op, sv);
    sv.minGap = g;
    if (g >= q.block) break;
    if (d.single) break;
    H *= 1.08;
    settle();
    assemble();
  } // block signalling: stretch the headway until it fits
  return sv;
}
/** Limits for a train centre: the slowest place anywhere under the train counts (sliding minimum). */
function slowest(track, len, closed) {
  const lim = track.limit,
    m = Math.ceil((len / 2 + 2 * STEP) / STEP),
    n = lim.length,
    W = new Float32Array(n),
    at = (i) => lim[closed ? ((i % (n - 1)) + n - 1) % (n - 1) : Math.max(0, Math.min(n - 1, i))],
    dq = new Int32Array(n + 2 * m + 2);
  for (let i = -m, h = 0, e = 0; i < n + m; i++) {
    const v = at(i);
    while (e > h && at(dq[e - 1]) >= v) e--;
    dq[e++] = i;
    if (dq[h] < i - 2 * m) h++;
    if (i >= m) W[i - m] = at(dq[h]);
  }
  return W;
}
/** Platform side seen along +s of track i (or of a track with offset d) at a station: 1 left, -1 right, 0 no platform. */
function doorSide(op, i, si, d) {
  const { line, tracks } = op,
    st = op.stations[si].ref,
    o = d ?? RG.stationOffsets(line.kind, line.tracks, st)[i],
    e = RG.kindOf(line.kind).edge;
  for (const p of RG.platforms(line.kind, line.tracks, st)) {
    if (Math.abs(p.lo - o - e) < 0.4) return 1;
    if (Math.abs(o - e - p.hi) < 0.4) return -1;
  }
  return d === undefined && tracks.length < 3 ? (o < 0 ? -1 : 1) : 0;
}
const endOf = (r) => {
  const g = r.o[r.o.length - 1];
  return g[1] + r.dir * (g[2] * g[0] + 0.5 * g[3] * g[0] * g[0]);
};

/** Smallest distance (tail to head, metres) between two trains of a service on the same track. The pattern repeats every headway. */
export function closest(op, sv, step = 2) {
  let g = Infinity;
  const tr = Array.from({ length: sv.N }, (_, k) => ({ sv, t0: sv.phase + k * sv.head, len: sv.len }));
  for (let t = 0; t < sv.head; t += step) g = Math.min(g, trackGap(op, tr, t).gap);
  return g;
}
const _o = {};
/** Parts of the tracks under a train: [track, s0, s1] (single track line: 0 and 2 the line before and behind the passing loop, +-1 the two tracks of the loop). A train in a crossover blocks both tracks. */
export function occupancy(op, tr, t, out = []) {
  const o = position(op, tr, t, _o),
    sv = tr.sv,
    h = tr.len / 2,
    a = o.s - h,
    b = o.s + h,
    L = op.path.L;
  if (o.state === 'off') return out;
  const add = (k, x, y) => {
    if (y <= x) return;
    if (op.path.closed) {
      x = op.path.wrap(x);
      const e = x + tr.len;
      if (e > L) {
        out.push([k, x, L], [k, 0, e - L]);
        return;
      }
      y = e;
    }
    out.push([k, x, y]);
  };
  if (sv.single) {
    const m = sv.meet;
    if (!m) add(0, a, b);
    else {
      add(0, a, Math.min(b, m[1]));
      add(2, Math.max(a, m[2]), b);
      add(o.dir, Math.max(a, m[0]), Math.min(b, m[3]));
    }
  } else if (sv.dir) add(sv.dir > 0 ? sv.up : sv.down, a, b);
  else {
    const { xA, xB, tA, tB } = sv,
      me = o.dir > 0 ? sv.up : sv.down,
      x = xA && tA !== me,
      y = xB && tB !== me;
    if (x) add(tA, a, Math.min(b, xA[1]));
    if (y) add(tB, Math.max(a, xB[0]), b);
    add(me, x ? Math.max(a, xA[0]) : a, y ? Math.min(b, xB[1]) : b);
  }
  return out;
}
/** Smallest free distance between neighbouring trains on any track at time t: { gap, a, b, track, s }. */
export function trackGap(op, trains, t) {
  const L = op.path.L,
    m = new Map();
  trains.forEach((tr) => {
    for (const i of occupancy(op, tr, t)) {
      i[3] = tr;
      let q = m.get(i[0]);
      if (!q) m.set(i[0], (q = []));
      q.push(i);
    }
  });
  let r = { gap: Infinity };
  for (const [k, l] of m) {
    l.sort((x, y) => x[1] - y[1]);
    for (let i = 1; i < l.length; i++)
      if (l[i][3] !== l[i - 1][3]) {
        const g = l[i][1] - l[i - 1][2];
        if (g < r.gap) r = { gap: g, a: l[i - 1][3], b: l[i][3], track: k, s: l[i][1] };
      }
    if (op.path.closed && l.length > 1 && l[0][3] !== l[l.length - 1][3]) {
      const g = l[0][1] + L - l[l.length - 1][2];
      if (g < r.gap) r = { gap: g, a: l[l.length - 1][3], b: l[0][3], track: k, s: l[0][1] };
    }
  }
  return r;
}

/**
 * State of a train at time t. line: op or line id with `net`; train: object from op.trains or its index.
 * o.s arc position of the train centre (not wrapped on closed lines), o.v speed m/s, o.dir +1 / -1 heading along s,
 * o.state 'run' | 'dwell' | 'turn' | 'off' (outside the map), o.door 0..1 open, o.left seconds of this state left, o.at / o.next stops.
 */
export function position(op, tr, t, o = {}) {
  if (typeof tr === 'number') tr = op.trains[tr];
  const sv = tr.sv,
    C = sv.cycle,
    T = sv.T;
  let p = (t - tr.t0) % C;
  if (p < 0) p += C;
  if (!(p < C)) p = 0;
  let i = sv.B[(p * sv.bk) | 0];
  const n = sv.S.length - 1;
  while (i < n && T[i + 1] <= p) i++;
  const u = p - T[i],
    e = sv.ev[sv.E[i]],
    a = sv.A[i],
    v = sv.V[i];
  o.dir = sv.D[i];
  o.s = sv.S[i] + o.dir * (v * u + 0.5 * a * u * u);
  o.v = Math.max(0, v + a * u);
  o.state = e.kind;
  o.at = e.kind === 'run' ? null : e.at;
  o.next = e.next;
  const w = p - e.t0;
  o.left = e.dt - w;
  o.door = e.kind === 'dwell' || e.kind === 'turn' ? Math.max(0, Math.min(1, (w - 1.2) / 1.3, (o.left - 3) / 1.3)) : 0;
  o.sv = sv;
  return o;
}
/** Lateral offset of a point of the train at arc position s: station spread, crossovers after a turnback, passing loop on single track. */
export function lateral(op, sv, dir, s) {
  const T = op.tracks;
  if (sv.single) {
    const m = sv.meet,
      d = T[0].off(s);
    if (sv.mid !== undefined) return d + dir * RG.passHalf(s - sv.mid);
    return m && dir < 0
      ? d - op.gap * Math.min(smooth((s - m[0]) / (m[1] - m[0])), smooth((m[3] - s) / (m[3] - m[2])))
      : d;
  }
  const me = dir > 0 ? sv.up : sv.down,
    u = T[me].off(s),
    x = sv.xA,
    y = sv.xB;
  let k;
  if (x && s < x[1] && sv.tA !== me) {
    k = T[sv.tA].off(s);
    return k + (u - k) * smooth((s - x[0]) / (x[1] - x[0]));
  }
  if (y && s > y[0] && sv.tB !== me) {
    k = T[sv.tB].off(s);
    return k + (u - k) * smooth((y[1] - s) / (y[1] - y[0]));
  }
  return u;
}
/** Height of the rails above the line at arc position s. Tram rails lie in the paving, 7 cm up (tramTrack in src/layers/rail-cross.js), and higher
 *  where the street is higher: op.raise holds the values of every span on the grid of the track layer, see src/systems/trains.street.js. */
export function railLift(op, s) {
  if (op.kind !== 'tram') return 0;
  if (!op.raise) return 0.07;
  const { S, L } = op.path;
  s = Math.max(0, Math.min(L, op.path.wrap(s)));
  const i = op.path.span(s),
    R = op.raise[i],
    n = R.length - 1,
    x = Math.max(0, Math.min(n, ((s - S[i]) / (S[i + 1] - S[i])) * n)),
    k = Math.min(n - 1, x | 0);
  return 0.07 + R[k] + (R[k + 1] - R[k]) * (x - k);
}
const _b = new Float64Array(6);
/** World pose of car i: p.x,y,z centre at rail top, p.fx,fy,fz unit vector towards the +s end, p.st structure letter, p.on false outside the map. */
export function carPose(op, tr, o, i, p) {
  const c = tr.cars[i],
    P = op.path,
    s = o.s + c.off,
    h = c.base / 2,
    sv = tr.sv,
    k = P.at(s + h, lateral(op, sv, o.dir, s + h), _b, 3),
    j = P.at(s - h, lateral(op, sv, o.dir, s - h), _b, 0),
    x = _b[3] - _b[0],
    u = railLift(op, s + h),
    v = railLift(op, s - h),
    y = _b[4] + u - _b[1] - v,
    z = _b[5] - _b[2],
    l = 1 / Math.sqrt(x * x + y * y + z * z);
  p.x = (_b[0] + _b[3]) / 2;
  p.y = (_b[1] + v + _b[4] + u) / 2;
  p.z = (_b[2] + _b[5]) / 2;
  p.fx = x * l;
  p.fy = y * l;
  p.fz = z * l;
  p.st = P.st[k] === 'T' && P.st[j] === 'T' ? 'T' : P.st[k] === 'T' ? P.st[j] : P.st[k];
  p.on = P.closed || (s > -1 - P.tail[0] && s < P.L + 1 + P.tail[1]);
  return p;
}
/** Side of the platform for a stopped train: +1 left of increasing s, -1 right, 0 none (doors stay shut). */
export function platformSide(op, o) {
  if (!o.at) return 0;
  return o.sv.single
    ? o.dir < 0 && o.sv.meet && o.at.i === o.sv.meet.i
      ? o.at.sideLoop
      : o.at.side
    : o.dir > 0
      ? o.at.side
      : o.at.sideDown;
}

/** Every line of rail.json. A line with broken data is skipped and reported in net.errors. */
export function buildNetwork(rail) {
  const list = ((Array.isArray(rail) ? rail : rail?.lines) || []).filter(Boolean),
    use = new Map(),
    net = { lines: new Map(), trains: [], byId: new Map(), errors: [] };
  for (const l of list)
    for (const n of new Set((l.stations || []).map((s) => s.name).filter(Boolean))) use.set(n, (use.get(n) || 0) + 1);
  const imp = (n) => Math.min(1, ((use.get(n) || 1) - 1) / 3);
  for (const l of list)
    try {
      const op = buildLine(l, imp);
      net.lines.set(l.id, op);
      for (const t of op.trains) {
        net.trains.push(t);
        net.byId.set(t.id, t);
      }
    } catch (e) {
      net.errors.push(`${l?.id}: ${e.message}`);
    }
  return net;
}
/** Turnouts that trains really use, for the track layer: [{ s0, s1, from, to }], from the track index at s0 to the one at s1, blended with a smoothstep. */
export const crossovers = (op) =>
  op.services.flatMap((v) =>
    [
      v.xA && { s0: v.xA[0], s1: v.xA[1], from: v.tA, to: v.tA === v.up ? v.down : v.up },
      v.xB && { s0: v.xB[0], s1: v.xB[1], from: v.tB === v.up ? v.down : v.up, to: v.tB },
    ].filter(Boolean),
  );
/** Running direction of every track, left to right: +1 along increasing s, -1 against it, 0 both ways (single track). */
export const trackDirs = (op) =>
  op.tracks.map((_, i) =>
    op.services.reduce(
      (r, v) => (v.single ? 0 : v.dir >= 0 && v.up === i ? 1 : v.dir <= 0 && v.down === i ? -1 : r),
      0,
    ),
  );
/** Passing loops where trains meet: [{ s0, s1, s2, s3, offsets }] diverging s0..s1, two tracks s1..s2, merging s2..s3; offsets up, down. */
export const passingLoops = (op) =>
  op.services
    .filter((v) => v.meet)
    .map((v) => ({
      s0: v.meet[0],
      s1: v.meet[1],
      s2: v.meet[2],
      s3: v.meet[3],
      offsets: v.mid === undefined ? [0, -op.gap] : [op.gap / 2, -op.gap / 2],
    }));
/** Next n departures at a station (by name) after time t: [{ line, zh, color, to, in, train }] sorted by time. */
export function departures(net, name, t, n = 6) {
  const r = [];
  for (const op of net.lines.values())
    for (const sv of op.services)
      for (let i = 0; i < sv.ev.length; i++) {
        const e = sv.ev[i];
        if ((e.kind !== 'dwell' && e.kind !== 'turn') || e.at?.name !== name) continue;
        const nx = sv.ev[(i + 1) % sv.ev.length];
        for (let k = 0; k < Math.min(3, sv.N); k++) {
          let w = (e.t0 + e.dt + sv.phase - t) % sv.head;
          if (w < 0) w += sv.head;
          w += k * sv.head;
          const K = ((Math.round((t + w - e.t0 - e.dt - sv.phase) / sv.head) % sv.N) + sv.N) % sv.N;
          r.push({
            line: op.id,
            zh: op.zh,
            color: op.color,
            fast: sv.express[nx.dir + 1],
            to: headsign(op, sv, nx.dir, e.at),
            in: w,
            train: op.trains.find((q) => q.sv === sv && q.k === K)?.id,
          });
        }
      }
  return r.sort((a, b) => a.in - b.in).slice(0, n);
}
/** Arc position of the point of a line that is nearest to (x, z). */
export function arcAt(op, x, z) {
  const { P, S, n } = op.path;
  let best = 0,
    bd = Infinity;
  for (let i = 1; i < n; i++) {
    const a = P[i - 1],
      b = P[i],
      dx = b[0] - a[0],
      dz = b[2] - a[2],
      k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz))),
      d = (x - a[0] - dx * k) ** 2 + (z - a[2] - dz * k) ** 2;
    if (d < bd) {
      bd = d;
      best = S[i - 1] + (S[i] - S[i - 1]) * k;
    }
  }
  return best;
}
/** Seconds until the front of the next train reaches arc position s: 0 while a train stands or runs there (`room` metres kept free on
 *  both sides), Infinity when none comes within `ahead` seconds. Used by barriers: close when it falls below about 25 s. */
export function approach(op, s, t, ahead = 40, room = 8) {
  const L = op.path.L,
    wrap = op.path.closed;
  let r = Infinity;
  /** Distance from the train front to the place in running direction, negative once the front has passed. */
  const gap = (tr, at, turn) => {
    const o = position(op, tr, at, _o);
    if (o.state === 'off' || (turn && o.dir !== turn)) return NaN;
    let d = (s - o.s) * o.dir;
    if (wrap) d -= Math.round(d / L) * L;
    return d - tr.len / 2 - room;
  };
  for (const tr of op.trains) {
    let d = gap(tr, t),
      dir = _o.dir,
      a = 0;
    const left = _o.left,
      turns = _o.state === 'turn' && left < ahead;
    if (d <= 0 && d > -tr.len - 2 * room) return 0;
    if (turns) {
      a = left;
      dir = -dir;
      d = -d - tr.len - 2 * room;
    }
    if (!(d > 0) || d > (ahead * op.q.v) / 3.6 + 1) continue; // it leaves the terminus soon, the other way
    let b = Math.min(ahead, r);
    if (!(gap(tr, t + b, dir) <= 0)) continue; // not here in time, or it turns back before
    for (let i = 0; i < 9; i++) {
      const m = (a + b) / 2;
      if (gap(tr, t + m, dir) <= 0) b = m;
      else a = m;
    }
    r = b;
  }
  return r;
}
/** Destination text of a direction. */
export function headsign(op, sv, dir) {
  const s = op.stations;
  if (op.path.closed) return dir > 0 ? '外环' : '内环';
  const e = dir > 0 ? s[s.length - 1] : s[0];
  return e ? e.name : '';
}
