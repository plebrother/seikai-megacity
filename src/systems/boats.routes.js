// The harbour master: finds quays, landing stages, basins, lanes and canal reaches in the data and plans who sails where.
// Pure JS, used by the browser (boats.js) and by verify/boats.mjs. planBoats() is a generator: it yields between small pieces of work.
// Result: { vessels: [Vessel], pairs: [TugPair], still: [{ id, x, y, z, h, seed, name? }] (moored and anchored, they float),
//           fixed: [{ id, x, y, z, h, sy?, shear? }] (piers, docks, buoys: `sway` floats), warnings, tracks }
import { Rng, hashStr } from '../../core/rng.js';
import { FAIRWAYS, ISLANDS, LANDMARKS, DISTRICTS, STYLES, MAIN_BRIDGE } from '../../plan/masterplan.js';
import { Nav, Track, fillet, shift, even, clamp, lerp, wrap } from './boats.nav.js';
import { Vessel, TugPair } from './boats.sim.js';
import { works as harbourWorks, rest } from './boats.harbour.js';

const SEA_W = [-4600, 39000],
  SEA_E = [17500, 39000],
  TAU = Math.PI * 2,
  WIND = 0.55; // anchored ships look into the wind (yaw)
const hyp = Math.hypot,
  smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
const SPAN = { girder: 42, arch: 75, truss: 92, cable: 60, canal: 30, stone: 25 },
  CLOSED = new Set(['weir', 'drop', 'sabo', 'fall', 'lock', 'floodgate', 'stones']);

export function* planBoats({ field, ground, rivers: R, majors, rail, defs, harbour = null, seed = 7 }) {
  const out = { vessels: [], pairs: [], still: [], fixed: [], warnings: [], tracks: [] },
    rng = new Rng(hashStr('boats' + seed)),
    used = [];
  const guard = function* (name, fn) {
    try {
      yield* fn();
    } catch (e) {
      out.warnings.push(name + ': ' + (e?.message || e));
    }
    yield;
  };
  const list = (v) => (Array.isArray(v) ? v.filter(Boolean) : []),
    size = (id) => defs.get(id)?.size || [4, 4, 12],
    air = (id) => defs.get(id)?.air ?? size(id)[1],
    draft = (id) => defs.get(id)?.draft ?? 1;
  const level = (x, z) => field.level(x, z);

  // ---------------------------------------------------------------- bridges
  const low = [],
    crossings = []; // crossings: [x, z, y below the girder, point and direction along the bridge, span]
  for (const e of list(majors?.edges || majors)) {
    if (!Array.isArray(e.p) || e.st === 'T' || e.st === 'U') continue;
    spanWater(e.p, e.cls <= 3 ? 2.2 : 1.1, e.st === 'G', SPAN[e.br] || 42, (e.w || 8) / 2 + 3);
  }
  for (const l of list(rail?.lines)) {
    const p = list(l.pts);
    let run = [];
    for (let i = 0; i < p.length; i++) {
      const t = structure(l, i);
      if (t !== 'T') run.push(p[i]);
      if (t === 'T' || i === p.length - 1) {
        if (run.length > 1) spanWater(run, 2.2, false, 40, 8);
        run = [];
      }
    }
  }
  function structure(l, i) {
    const s = l.st;
    if (typeof s === 'string') return s[i];
    for (const q of list(s)) {
      const a = Array.isArray(q) ? q[0] : (q.a ?? q.from),
        b = Array.isArray(q) ? q[1] : (q.b ?? q.to),
        k = Array.isArray(q) ? q[2] : (q.st ?? q.k);
      if (i >= a && i <= b) return k;
    }
    return l.pts[i][1] < -3 ? 'T' : 'G';
  }
  function spanWater(p, thick, flat, span, half) {
    let L = 0;
    const len = [];
    for (let i = 1; i < p.length; i++) len.push(hyp(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]));
    const all = len.reduce((a, b) => a + b, 0),
      n = Math.max(1, Math.round(all / span));
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1],
        b = p[i],
        l = len[i - 1];
      if (l < 0.5) continue;
      const m = Math.ceil(l / 12);
      for (let k = 0; k < m; k++) {
        const u = (k + 0.5) / m,
          x = lerp(a[0], b[0], u),
          z = lerp(a[2], b[2], u),
          y = lerp(a[1], b[1], u),
          w = level(x, z);
        if (w === null || y < w - 1) continue;
        const id = field.name(x, z);
        if (id === 'sea') {
          if (!flat)
            low.push([
              lerp(a[0], b[0], k / m),
              lerp(a[2], b[2], k / m),
              lerp(a[0], b[0], (k + 1) / m),
              lerp(a[2], b[2], (k + 1) / m),
              y - thick - w,
            ]);
        } else
          crossings.push({
            x,
            z,
            free: y - thick - w,
            s: L + l * u,
            L: all,
            step: all / n,
            dx: (b[0] - a[0]) / l,
            dz: (b[2] - a[2]) / l,
            half,
            id,
          });
      }
      L += l;
    }
  }
  const nav = (out.nav = new Nav(field, ground, low));
  yield;
  yield* nav.scan();
  {
    const b = MAIN_BRIDGE,
      at = (s) => [b.cx + Math.sin(b.yaw) * s, b.cz + Math.cos(b.yaw) * s];
    for (const s of [-1, 1]) {
      const [x, z] = at(s * b.tower);
      nav.block(x, z, x, z, 90);
    }
    for (const s of [-1, 1]) nav.block(...at(s * b.tower), ...at(s * b.half), 60);
  }

  // ---------------------------------------------------------------- shore
  const lines = [];
  if (list(R?.coast).length > 1) lines.push({ id: 'coast', p: list(R.coast).filter((q) => Math.abs(q[0]) < 23600) });
  const isl = list(R?.islands);
  if (isl.length) {
    for (const i of isl)
      if (list(i.poly).length > 3 && !String(i.id).startsWith('rock'))
        lines.push({ id: i.id, p: [...i.poly, i.poly[0]] });
  } else
    for (const I of ISLANDS) {
      const c = Math.cos(I.yaw),
        s = Math.sin(I.yaw),
        o =
          I.kind === 'reclaimed' && I.out
            ? I.out.flatMap((q) => (q.arc ? q.arc : [q]))
            : [
                [-I.w / 2, -I.d / 2],
                [I.w / 2, -I.d / 2],
                [I.w / 2, I.d / 2],
                [-I.w / 2, I.d / 2],
              ],
        p = o.map(([u, v]) => [I.cx + c * u + s * v, I.cz - s * u + c * v]);
      lines.push({ id: I.id, p: [...p, p[0]] });
    }
  const shore = []; // { x, z, nx, nz (to the water), back, fwd (straight quay in metres), line }
  for (const l of lines) {
    const P = even(l.p, 20),
      n = P.length,
      S = [];
    if (n < 4) continue;
    for (let i = 1; i < n - 1; i++) {
      const a = P[i - 1],
        b = P[i + 1],
        k = hyp(b[0] - a[0], b[1] - a[1]) || 1,
        tx = (b[0] - a[0]) / k,
        tz = (b[1] - a[1]) / k,
        [x, z] = P[i];
      let nx = -tz,
        nz = tx;
      const A = nav.depth(x + nx * 45, z + nz * 45),
        B = nav.depth(x - nx * 45, z - nz * 45);
      if (B > A) {
        nx = -nx;
        nz = -nz;
      }
      S.push({
        x,
        z,
        nx,
        nz,
        line: l.id,
        i,
        ok: Math.max(A, B) > 0.6 && Math.min(A, B) <= 0.6,
        kink: Math.abs((x - a[0]) * nx + (z - a[1]) * nz - ((b[0] - a[0]) * nx + (b[1] - a[1]) * nz) / 2),
      });
    }
    const go = (i, d) => {
      const o = S[i];
      let k = 0;
      for (let j = i + d; j >= 0 && j < S.length && k < 700; j += d) {
        const q = S[j];
        if (
          !q.ok ||
          q.nx * o.nx + q.nz * o.nz < 0.998 ||
          Math.abs((q.x - o.x) * o.nx + (q.z - o.z) * o.nz) > 3 + k * 0.012
        )
          break;
        k += 20;
      }
      return k;
    };
    S.forEach((o, i) => {
      o.back = go(i, -1);
      o.fwd = go(i, 1);
    });
    shore.push(...S.filter((o) => o.ok));
    yield;
  }
  const isFree = (x, z, r) => used.every((u) => hyp(u[0] - x, u[1] - z) > u[2] + r),
    take = (x, z, r) => used.push([x, z, r]);
  /** Shoreline nearest to a hint with `len` metres of straight quay and nothing else in the way. */
  function quay(hint, { len = 40, need = 1.5, off = 30, max = 2500, r = len / 2, tall = 0, line = null } = {}) {
    let best = null,
      bd = max;
    for (const o of shore) {
      const d = hyp(o.x - hint[0], o.z - hint[1]);
      if (d >= bd || (line && o.line !== line) || Math.min(o.back, o.fwd) < len / 2) continue;
      const x = o.x + o.nx * off,
        z = o.z + o.nz * off,
        k = len * 0.45;
      if (
        nav.depth(x - o.nz * k, z + o.nx * k) < need ||
        nav.depth(x + o.nz * k, z - o.nx * k) < need ||
        nav.depth(x, z) < need ||
        !isFree(x, z, r)
      )
        continue;
      if (tall && low.some((l) => l[4] < tall + 2 && hyp(l[0] - x, l[1] - z) < len / 2 + 70)) continue;
      bd = d;
      best = o;
    }
    return best;
  }
  const basins = []; // bays cut into a quay: { x, z (middle of the back wall), nx, nz, w, d, line }
  for (const l of lines)
    for (let i = 1; i < l.p.length - 2; i++) {
      const [a, b, c, d] = l.p.slice(i - 1, i + 3),
        w = hyp(c[0] - b[0], c[1] - b[1]);
      if (w < 110 || w > 420) continue;
      const x = (b[0] + c[0]) / 2,
        z = (b[1] + c[1]) / 2;
      let nx = -(c[1] - b[1]) / w,
        nz = (c[0] - b[0]) / w;
      if (nav.depth(x + nx * 45, z + nz * 45) < nav.depth(x - nx * 45, z - nz * 45)) {
        nx = -nx;
        nz = -nz;
      }
      const da = (a[0] - b[0]) * nx + (a[1] - b[1]) * nz,
        dc = (d[0] - c[0]) * nx + (d[1] - c[1]) * nz;
      if (da > 70 && dc > 70 && nav.depth(x + nx * 50, z + nz * 50) > 1 && level(x - nx * 60, z - nz * 60) === null)
        basins.push({ x, z, nx, nz, w, d: Math.min(da, dc, 260), line: l.id });
    }
  out.basins = basins;
  yield;

  // ---------------------------------------------------------------- helpers
  const track = (P, o) => {
    const t = new Track(P, o?.ds || 10, o);
    out.tracks.push(t);
    return t;
  };
  const vessel = (id, legs, o = {}) => {
    const [B, , L] = size(id),
      v = new Vessel({ prop: id, B, L, legs, phase: rng.f(0, 1), seed: rng.i(0, 1e6), ...o });
    out.vessels.push(v);
    return v;
  };
  /** Is there a bridge over the sea at (x, z) that is too low for the masts of a boat? */
  const below = (id, x, z) => {
    const t = air(id) + 1,
      r = size(id)[2] / 2 + 14;
    return low.some((l) => {
      if (l[4] >= t) return false;
      const dx = l[2] - l[0],
        dz = l[3] - l[1],
        u = clamp(((x - l[0]) * dx + (z - l[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      return hyp(l[0] + dx * u - x, l[1] + dz * u - z) < r;
    });
  };
  const still = (id, x, z, h, o = {}) => {
    if (below(id, x, z)) {
      if (!id.startsWith('yacht') || below('boat_skiff', x, z)) return null;
      id = 'boat_skiff';
    }
    const s = { id, x, z, y: level(x, z) ?? 0, h, seed: rng.i(0, 1e6), ...o };
    out.still.push(s);
    return s;
  };
  const fixed = (id, x, z, h, o = {}) => out.fixed.push({ id, x, z, y: 0, h, seed: rng.i(0, 1e6), ...o });
  const lane = (id) => list(FAIRWAYS.find((f) => f.id === id)?.pts).map((p) => [p[0], p[1]]);
  /** Way over the bay. Tries less room and less depth when the sea bed of the data does not give more. side: metres to starboard of the middle. */
  function* sea(P, { need = 3, clear = 180, R: rad = 300, air: a = 0, side = 0, fade = 900 } = {}) {
    for (const [n, c] of [
      [need, clear],
      [need * 0.7, clear * 0.6],
      [Math.min(need * 0.45, 3), clear * 0.35],
    ]) {
      nav.clearance(n, a);
      yield;
      const w = nav.route(P, { need: n, air: a, clear: c, R: rad });
      yield;
      if (!w) continue;
      if (!side) return w;
      const q = shift(w, (s, L) => side * smooth(0, fade, s) * smooth(0, fade, L - s)),
        C = nav.clearance(n, a);
      return q.every(
        (p, i) =>
          hyp(p[0] - P[0][0], p[1] - P[0][1]) < 900 ||
          hyp(p[0] - P.at(-1)[0], p[1] - P.at(-1)[1]) < 900 ||
          nav.free(C, p[0], p[1]) > 60 ||
          nav.free(C, w[i][0], w[i][1]) < 60,
      )
        ? q
        : w;
    }
    return null;
  }
  const plen = (w) => {
    let L = 0;
    for (let i = 1; i < w.length; i++) L += hyp(w[i][0] - w[i - 1][0], w[i][1] - w[i - 1][1]);
    return L;
  };
  /** From the open sea to a point, along the dredged lane that is shorter. */
  function* fromSea(to, o) {
    let best = null;
    for (const [id, start] of [
      ['lane', SEA_W],
      ['lane_e', SEA_E],
    ]) {
      const F = lane(id)
          .reverse()
          .filter((p) => p[1] < 23500),
        C = nav.clearance(Math.min(o.need, 6), o.air),
        via = F.filter((p) => nav.free(C, p[0], p[1]) > 150);
      let k = via.length,
        d = Infinity;
      via.forEach((p, i) => {
        const q = hyp(p[0] - to[0], p[1] - to[1]);
        if (q < d) {
          d = q;
          k = i;
        }
      });
      const w = yield* sea([start, ...via.slice(0, k), to], o);
      if (w && (!best || plen(w) < plen(best))) best = w;
    }
    return best;
  }
  const headOf = (w, end) => {
    const n = w.length,
      a = end ? w[Math.max(0, n - 6)] : w[0],
      b = end ? w[n - 1] : w[Math.min(n - 1, 5)];
    return Math.atan2(b[0] - a[0], b[1] - a[1]);
  };
  /** Round trip sea, berth, sea of a big ship. b: { x, z, nx, nz, key }, x, z = middle of the ship alongside. */
  function* call(id, b, { T = 3000, v = 6.5, tugs = null, far = 280 } = {}) {
    const [B, , L] = size(id),
      P = [b.x + b.nx * far, b.z + b.nz * far],
      o = { need: draft(id) + 1, clear: 190, R: Math.max(220, L * 1.7), air: air(id), side: 95 },
      a = yield* fromSea(P, o);
    yield;
    if (!a) {
      out.warnings.push(`no way for ${id} to ${b.key}`);
      still(id, b.x, b.z, Math.atan2(b.nz, -b.nx), { berth: 1, name: 1 });
      return null;
    }
    const back = (yield* sea([P, ...lineBack(a), a[0]], o)) || [...a].reverse();
    yield;
    const hq = Math.atan2(b.nz, -b.nx),
      ha = headOf(a, 1),
      h = Math.abs(wrap(ha - hq)) < Math.PI / 2 ? hq : hq + Math.PI,
      ho = headOf(back, 0),
      side = Math.sin(h + Math.PI / 2) * b.nx + Math.cos(h + Math.PI / 2) * b.nz > 0 ? 1 : -1;
    const straight = Math.min(0.8, (L / 2 + 12) / far),
      legs = [
        { t: 'go', track: track(a), v, slowIn: 1.6, lock: b.key, lockAt: 900 },
        { t: 'pose', x: b.x, z: b.z, h, T: 420 + L, assist: true, side, straight },
        { t: 'stay', T },
        { t: 'pose', x: P[0], z: P[1], h: ho, T: 480 + L, assist: true, side, straight, away: 1 },
        { t: 'go', track: track(back), v, slowOut: 1.4, free: b.key },
        { t: 'jump' },
      ];
    legs[3].free = b.key;
    delete legs[4].free;
    const ship = vessel(id, legs, { name: 1 });
    if (tugs) {
      const T2 = yield* tugPair(ship, P, b);
      if (T2) out.pairs.push(T2);
    }
    return ship;
  }
  const lineBack = (w) => {
    const n = w.length,
      o = [];
    for (let i = n - 1 - Math.round(n * 0.1); i > n * 0.1; i -= Math.max(1, Math.round(n / 14))) o.push(w[i]);
    return o.length > 12 ? o : [];
  };
  const tugSpots = [];
  function* tugPair(ship, P, b) {
    const T = [],
      near = [...tugSpots].sort((p, q) => hyp(p.x - P[0], p.z - P[1]) - hyp(q.x - P[0], q.z - P[1]));
    for (const s of near) {
      if (T.length > 1) break;
      if (hyp(s.x - P[0], s.z - P[1]) > 5000) break;
      const k = T.length,
        spot = {
          x: P[0] + b.nx * (110 + k * 45) - b.nz * (k ? -70 : 70),
          z: P[1] + b.nz * (110 + k * 45) + b.nx * (k ? -70 : 70),
        },
        a = yield* sea([[s.x + Math.sin(s.h) * 20, s.z + Math.cos(s.h) * 20], s.gate, [spot.x, spot.z]], {
          need: 4,
          clear: 70,
          R: 60,
          air: 14,
        });
      if (!a || plen(a) > 8000) continue;
      tugSpots.splice(tugSpots.indexOf(s), 1);
      const home = [...a].reverse();
      spot.h = headOf(home, 0);
      const t = new Vessel({ prop: 'boat_tug', B: 10.6, L: 31, legs: [], seed: rng.i(0, 1e6), lone: 1, tug: 1 });
      Object.assign(t, { pier: { x: s.x, z: s.z, h: s.h, y: 0 }, out: track(a), home: track(home), spot });
      T.push(t);
    }
    return T.length ? new TugPair(ship, T) : null;
  }
  /** Straight berth at a quay. */
  function berth(id, hint, key, o = {}) {
    const [B, , L] = size(id),
      q = quay(hint, {
        len: L * 0.94,
        need: Math.min(draft(id), 3),
        off: B / 2 + 8,
        r: L / 2 + 12,
        tall: air(id),
        ...o,
      });
    if (!q) {
      out.warnings.push(`no berth for ${id} (${key})`);
      return null;
    }
    const d = B / 2 + 2.6,
      b = { x: q.x + q.nx * d, z: q.z + q.nz * d, nx: q.nx, nz: q.nz, key, q };
    take(b.x, b.z, L / 2 + 12);
    nav.block(b.x - q.nz * L * 0.5, b.z + q.nx * L * 0.5, b.x + q.nz * L * 0.5, b.z - q.nx * L * 0.5, B / 2 + 45);
    return b;
  }
  /** Jetty in deep water with a trestle to the shore. */
  function jetty(id, hint, key, { mods = 4, belt = false, need = 9 } = {}) {
    const [B, , L] = size(id),
      q = quay(hint, { len: 60, need: 1, off: 40, r: L / 2 });
    if (!q) {
      out.warnings.push('no shore for jetty ' + key);
      return null;
    }
    let D = 0;
    for (let n = 2; n <= 14; n++) {
      const e = n * 50 + 2 + 8 + B;
      if (
        [-0.4, 0, 0.4].every((k) => nav.depth(q.x + q.nx * e - q.nz * L * k, q.z + q.nz * e + q.nx * L * k) >= need)
      ) {
        D = n * 50 + 2;
        break;
      }
    }
    if (!D) {
      if (need > 4) return jetty(id, hint, key, { mods, belt, need: need - 1.5 });
      out.warnings.push('too shallow for jetty ' + key);
      return null;
    }
    const h = Math.atan2(q.nx, q.nz),
      at = (u, v) => [q.x + q.nx * v + Math.cos(h) * u, q.z + q.nz * v - Math.sin(h) * u];
    for (let i = 0; i < mods; i++) fixed('jetty_module', ...at((i - (mods - 1) / 2) * 50, D), h);
    for (let v = D - 7 - 25; v > -26; v -= 50) fixed(belt ? 'jetty_belt' : 'jetty_trestle', ...at(0, v), h);
    if (belt) for (const u of [-46, 38]) fixed('jetty_unloader', ...at(u, D), h);
    else fixed('jetty_arms', ...at(4, D), h);
    const b = { x: 0, z: 0, nx: q.nx, nz: q.nz, key };
    [b.x, b.z] = at(0, D + 8.4 + B / 2);
    take(b.x, b.z, L / 2 + 40);
    take(...at(0, D / 2), 40);
    nav.block(...at(-L / 2, D), ...at(L / 2, D), B + 60);
    nav.block(...at(0, 0), ...at(0, D), 60);
    return b;
  }
  /** Landing stage for passenger boats: pontoon and gangway, with a pier in front where the beach is flat. Returns the middle of the outer edge. */
  function landing(hint, { max = 1500, line = null, need = 2 } = {}) {
    const q = quay(hint, { len: 40, need: 0.7, off: 55, r: 40, max, line, tall: 12 });
    if (!q) return null;
    let d = 17;
    while (
      d < 130 &&
      Math.min(
        nav.depth(q.x + q.nx * (d + 6), q.z + q.nz * (d + 6)),
        nav.depth(q.x + q.nx * (d + 30), q.z + q.nz * (d + 30)),
      ) < need
    )
      d += 20;
    const h = Math.atan2(q.nx, q.nz),
      at = (v) => [q.x + q.nx * v, q.z + q.nz * v],
      n = Math.round((d - 17) / 20),
      g = clamp(Math.max(ground.at(...at(-8)), n ? 3.4 : 1), 1, 5.6);
    for (let i = 0; i < n; i++) fixed('pier_module', ...at(9 + i * 20 - 6), h);
    fixed('pier_gangway', ...at(d - 1.2), h, { shear: ((n ? 3.4 : g) - 3.4) / 16 });
    fixed('pier_pontoon', ...at(d + 2.3), h);
    const e = d + 5.8;
    take(...at(e), 40);
    nav.block(...at(0), ...at(e), 30);
    const [x, z] = at(e);
    return { x, z, nx: q.nx, nz: q.nz, h, key: 'landing' + out.fixed.length };
  }

  // ---------------------------------------------------------------- wharves and breakwaters, before anybody looks for a way
  const tools = { out, nav, still, fixed, take, isFree, size, shore, low, crossings, basins };
  let heads = [];
  yield* guard('harbour works', function* () {
    heads = yield* harbourWorks(tools, harbour);
  });

  // ---------------------------------------------------------------- basins: tugs, yachts, fishing boats, service boats
  const near = (b, p) => hyp(b.x - p[0], b.z - p[1]),
    port = ISLANDS.find((i) => i.id === 'port_a'),
    fishy = DISTRICTS.filter((d) => STYLES[d.id] === 'fishing').map((d) =>
      Math.abs(d.x ?? d.cx) < 30 ? [(d.x ?? d.cx) * 1000, (d.z ?? d.cz) * 1000] : [d.x ?? d.cx, d.z ?? d.cz],
    );
  yield* guard('basins', function* () {
    const left = [...basins],
      best = (p, max) => {
        let k = -1,
          d = max;
        left.forEach((b, i) => {
          const q = near(b, p);
          if (q < d) {
            d = q;
            k = i;
          }
        });
        return k < 0 ? null : left.splice(k, 1)[0];
      };
    const frame = (b) => {
      const h = Math.atan2(b.nx, b.nz);
      return { h, at: (u, v) => [b.x + b.nx * v + Math.cos(h) * u, b.z + b.nz * v - Math.sin(h) * u] };
    };
    /** Boats side by side with the stern to the back wall. */
    const sterns = (b, ids, gap = 1.6, from = -b.w / 2 + 14, to = b.w / 2 - 14) => {
      const f = frame(b);
      let u = from;
      while (true) {
        const id = rng.pick(ids),
          [B, , L] = size(id);
        if (u + B > to) break;
        if (rng.chance(0.86)) still(id, ...f.at(u + B / 2, L / 2 + 7 + rng.f(0, 1)), f.h + rng.f(-0.03, 0.03), {});
        u += B + gap + rng.f(0, 1);
      }
    };
    const tugAt = (b, n) => {
      const f = frame(b);
      for (let i = 0; i < n; i++) {
        const s = i % 2 ? 1 : -1,
          v = b.d - 26 - (i >> 1) * 42;
        if (v < 26) break;
        const [x, z] = f.at(s * (b.w / 2 - 14), v),
          g = f.at(0, b.d + 60);
        if (below('boat_tug', x, z) || below('boat_tug', ...g)) continue;
        tugSpots.push({ x, z, h: f.h, gate: f.at(0, b.d + 60) });
      }
    };
    if (port)
      for (let i = 0; i < 4 && tugSpots.length < 8; i++) {
        const b = best([port.cx, port.cz], 2600);
        if (!b) break;
        tugAt(b, 4);
        const f = frame(b);
        if (!i) sterns(b, ['boat_pilot', 'boat_fire', 'boat_police', 'boat_pilot']);
        else sterns(b, ['boat_skiff', 'boat_pilot', 'boat_fishing_b', 'boat_fishing_a'], 4);
      }
    for (const p of [...fishy, [-19000, 8800], [21500, 19800]])
      for (let i = 0; i < 2; i++) {
        const b = best(p, 2600);
        if (!b) break;
        sterns(b, ['boat_fishing_a', 'boat_fishing_a', 'boat_fishing_b', 'boat_skiff']);
        const f = frame(b);
        for (const s of [-1, 1])
          for (let v = 40; v < b.d - 14; v += 23)
            if (rng.chance(0.8)) {
              const id = rng.pick(['boat_fishing_b', 'boat_fishing_a']);
              still(id, ...f.at(s * (b.w / 2 - 6 - size(id)[0] / 2), v), f.h + (rng.chance(0.4) ? Math.PI : 0));
            }
        fixed(i ? 'breakwater_white' : 'breakwater_red', ...f.at(-b.w / 2 - 9, b.d - 12), f.h, { y: 1.4 });
      }
    yield;
    let k = 0;
    for (const b of left) {
      const f = frame(b);
      if (b.x > 8400 && b.line === 'coast') {
        sterns(b, ['barge_hopper', 'boat_tug', 'boat_pilot'], 5);
        continue;
      }
      if (k++ % 4 === 3) {
        sterns(b, ['boat_yakata', 'boat_yakata', 'boat_river'], 2);
        continue;
      }
      const n = Math.max(1, Math.floor((b.w - 24) / 30)),
        m = b.d > 150 ? 2 : 1; // yacht harbour
      for (let i = 0; i < n; i++) {
        const u = (i - (n - 1) / 2) * 30;
        if (n * 30 > b.w) continue;
        fixed('pier_gangway', ...f.at(u, 15.2), f.h, {
          shear: (clamp(ground.at(...f.at(u, -8)), 1.5, 5.6) - 3.4) / 16,
        });
        for (let j = 0; j < m; j++) {
          const v0 = 15 + 30 + j * 60;
          if (v0 + 34 > b.d) break;
          fixed('marina_dock', ...f.at(u, v0), f.h);
          for (let q = 0; q < 7; q++)
            for (const s of [-1, 1]) {
              if (!rng.chance(0.84)) continue;
              const id = rng.pick([
                  'yacht_sail_moored',
                  'yacht_sail_moored',
                  'yacht_motor_s',
                  'yacht_motor_s',
                  'boat_skiff',
                ]),
                L = size(id)[2];
              still(
                id,
                ...f.at(u + s * (1.9 + L / 2), v0 - 22 + q * 8 - (q === 6 ? 1.6 : 0)),
                f.h + (s * Math.PI) / 2 + (rng.chance(0.3) ? Math.PI : 0),
              );
            }
        }
      }
      for (const s of [-1, 1])
        for (let v = 34; v < b.d - 16; v += 30)
          if (n * 30 + 34 < b.w && rng.chance(0.7)) still('yacht_motor_l', ...f.at(s * (b.w / 2 - 7), v), f.h);
    }
  });

  // ---------------------------------------------------------------- port: container quay, coal, gas, oil, cars, cruise liner
  const LM = (id) => {
    const l = LANDMARKS.find((q) => q.id === id);
    return l ? [l.x, l.z] : null;
  };
  yield* guard('port', function* () {
    if (!port) return;
    const c = Math.cos(port.yaw),
      s = Math.sin(port.yaw),
      P = (u, v) => [port.cx + c * u + s * v, port.cz - s * u + c * v],
      line = isl.length ? 'port_a' : null,
      o = { line, max: 420 };
    const A = berth('ship_container', P(960, port.d / 2), 'quay_a', o),
      F = berth('ship_feeder', P(700, port.d / 2), 'quay_f', o),
      Bq = berth('ship_container', P(-110, port.d / 2), 'quay_b', o),
      D = berth('ship_container', P(-480, port.d / 2), 'quay_c', o),
      E = berth('ship_feeder', P(-740, port.d / 2), 'quay_d', o),
      G = berth('ship_freighter', P(-900, port.d / 2), 'quay_e', o);
    const N1 = berth('ship_freighter', P(500, -port.d / 2), 'quay_n', o),
      N2 = berth('ship_freighter', P(-300, -port.d / 2), 'quay_o', o);
    yield;
    const lie = (id, b) =>
      b && still(id, b.x, b.z, Math.atan2(b.nz, -b.nx) + (rng.chance(0.5) ? Math.PI : 0), { berth: 1, name: 1 });
    if (A) yield* call('ship_container', A, { T: 4200, tugs: 1 });
    lie('ship_container', D);
    if (Bq) yield* call('ship_container', Bq, { T: 5200, tugs: 1 });
    if (E) yield* call('ship_feeder', E, { T: 2600, v: 6 });
    lie('ship_feeder', F);
    lie('ship_freighter', N1);
    lie('ship_freighter', N2);
    if (G) yield* call('ship_freighter', G, { T: 1800, v: 5.5, far: 200 });
  });
  yield* guard('industry', function* () {
    const pw = LM('power_station'),
      rf = LM('refinery');
    if (pw) {
      const b = jetty('ship_bulk', [pw[0] - 60, pw[1] + 300], 'coal', { belt: true, mods: 5, need: 13.4 });
      if (b) yield* call('ship_bulk', b, { T: 6000 });
    }
    if (pw && rf) {
      const b = jetty('ship_lng', [lerp(pw[0], rf[0], 0.5), lerp(pw[1], rf[1], 0.5) + 200], 'gas', {
        mods: 5,
        need: 13.4,
      });
      if (b) yield* call('ship_lng', b, { T: 5400, tugs: 1 });
    }
    if (rf) {
      const b = jetty('ship_tanker', [rf[0] - 250, rf[1] + 300], 'oil', { mods: 3, need: 11.4 });
      if (b) yield* call('ship_tanker', b, { T: 3000, v: 6 });
    }
    const car = DISTRICTS.find((d) => d.zh === '辰滨');
    if (car) {
      const k = Math.abs(car.x ?? car.cx) < 30 ? 1000 : 1,
        b = berth('ship_carcarrier', [(car.x ?? car.cx) * k, (car.z ?? car.cz) * k + 700], 'cars', { max: 2200 });
      if (b) yield* call('ship_carcarrier', b, { T: 3600 });
    }
  });
  yield* guard('passengers', function* () {
    let carHead = null;
    const op = LM('opera_house') || [2350, 11170],
      along = (id, h) => {
        const [B, , L] = size(id),
          d = B / 2 + 1.6,
          b = { ...h, x: h.x + h.nx * d, z: h.z + h.nz * d };
        nav.block(b.x - h.nz * L * 0.5, b.z + h.nx * L * 0.5, b.x + h.nz * L * 0.5, b.z - h.nx * L * 0.5, B / 2 + 45);
        return b;
      },
      deep = (id, h) =>
        [-0.42, 0, 0.42].every(
          (q) =>
            nav.depth(
              h.x + (h.nx * size(id)[0]) / 2 + h.nz * q * size(id)[2],
              h.z + (h.nz * size(id)[0]) / 2 - h.nx * q * size(id)[2],
            ) >
            draft(id) + 0.4,
        ); // across the head of a wharf
    const b =
      heads.liner && deep('ship_cruise', heads.liner)
        ? along('ship_cruise', heads.liner)
        : berth('ship_cruise', [op[0] + 1500, op[1] + 330], 'cruise', { max: 2500 });
    if (b) yield* call('ship_cruise', b, { T: 9000, v: 6 });
    carHead =
      heads
        .filter((h) => h.x > op[0] - 6000 && deep('ferry_car', h))
        .sort((p, q) => hyp(p.x - op[0] - 2750, p.z - op[1]) - hyp(q.x - op[0] - 2750, q.z - op[1]))[0] || null;
    if (carHead) heads.splice(heads.indexOf(carHead), 1);
    const f = carHead
      ? along('ferry_car', { ...carHead, key: 'carferry' })
      : berth('ferry_car', [op[0] + 2750, op[1] + 650], 'carferry', { max: 2500 });
    if (f) {
      yield* call('ferry_car', f, { T: 1500, v: 9, far: 170 });
    }
  });

  // ---------------------------------------------------------------- roadstead, buoys, dredging
  yield* guard('roadstead', function* () {
    const L = FAIRWAYS.map((f) => list(f.pts)),
      segD = (x, z) => {
        let m = 1e9;
        for (const p of L)
          for (let i = 1; i < p.length; i++) {
            const a = p[i - 1],
              b = p[i],
              dx = b[0] - a[0],
              dz = b[1] - a[1],
              t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
            m = Math.min(m, hyp(x - a[0] - dx * t, z - a[1] - dz * t));
          }
        return m;
      };
    const C = nav.clearance(6, 0),
      way = (x, z, r) =>
        out.tracks.every((t) => {
          for (let i = 0; i < t.n; i += 8) if (hyp(t.d[i * 3] - x, t.d[i * 3 + 1] - z) < r) return false;
          return true;
        }),
      S = [],
      anchor = (id, box, r = 420, room = 500, off = 380) => {
        for (let k = 0; k < 60; k++) {
          const x = rng.f(box[0], box[2]),
            z = rng.f(box[1], box[3]);
          if (
            nav.free(C, x, z) < room ||
            segD(x, z) < off + 100 ||
            S.some((q) => hyp(q[0] - x, q[1] - z) < r + q[2]) ||
            !way(x, z, off)
          )
            continue;
          S.push([x, z, r]);
          nav.block(x, z, x, z, size(id)[2] + 120);
          still(id, x, z, WIND + rng.f(-0.1, 0.1), { anchor: 1, name: 1, swing: 1 });
          return;
        }
      };
    for (const id of [
      'ship_bulk',
      'ship_tanker',
      'ship_container',
      'ship_freighter',
      'ship_feeder',
      'ship_freighter',
      'ship_lng',
    ])
      anchor(id, [-11500, 16500, -5200, 22500]);
    yield;
    for (const id of ['ship_bulk', 'ship_tanker', 'ship_freighter', 'ship_carcarrier'])
      anchor(id, [9800, 18800, 15500, 23200]);
    for (const id of [
      'ship_bulk',
      'ship_tanker',
      'ship_feeder',
      'ship_carcarrier',
      'ship_freighter',
      'ship_feeder',
      'ship_freighter',
      'ship_freighter',
      'ship_tanker',
      'ship_freighter',
    ])
      anchor(id, [-3600, 12400, 5200, 15800], 260, 300, 260);
    for (const id of ['ship_bulk', 'ship_freighter', 'ship_carcarrier', 'ship_feeder', 'ship_freighter', 'ship_tanker'])
      anchor(id, [-15000, 10800, -8200, 16500], 380);
    for (const id of ['ship_freighter', 'ship_feeder', 'ship_freighter', 'ship_bulk'])
      anchor(id, [-22500, 10500, -15500, 15500], 380);
    yield;
    anchor('barge_crane', [-3400, 13500, 1500, 15800], 300);
    const w = out.still.at(-1);
    if (w?.id === 'barge_crane') {
      still('barge_hopper', w.x + Math.cos(w.h) * 20, w.z - Math.sin(w.h) * 20, w.h);
      still('barge_hopper', w.x + Math.cos(w.h) * 90, w.z - Math.sin(w.h) * 90 + 60, w.h + 0.2);
      for (const [a, b] of [
        [-150, -130],
        [170, -130],
        [170, 160],
        [-150, 160],
      ])
        fixed('buoy_yellow', w.x + a, w.z + b, 0, { sway: 1 });
    }
    yield;
    for (const f of FAIRWAYS) {
      const P = even(
        list(f.pts)
          .filter((p) => p[1] < 23800)
          .map((p) => [p[0], p[1]]),
        560,
      );
      for (let i = 1; i < P.length; i++) {
        const a = P[i - 1],
          b = P[Math.min(i + 1, P.length - 1)],
          l = hyp(b[0] - a[0], b[1] - a[1]) || 1,
          nx = -(b[1] - a[1]) / l,
          nz = (b[0] - a[0]) / l; // the lists run from the port to the sea: starboard of an incoming ship is on the left of this direction
        for (const s of [-1, 1]) {
          const x = P[i][0] + nx * s * (f.w / 2 + 25),
            z = P[i][1] + nz * s * (f.w / 2 + 25);
          if (
            nav.depth(x, z) > 3 &&
            nav.free(C, x, z) > 110 &&
            way(x, z, 65) &&
            isFree(x, z, 60) &&
            !low.some((q) => hyp(q[0] - x, q[1] - z) < 90)
          )
            fixed(s < 0 ? 'buoy_red' : 'buoy_green', x, z, 0, { sway: 1 });
        }
      }
    }
  });

  // ---------------------------------------------------------------- ferries
  const stops = {},
    stop = (k, hint, o) => {
      const l = landing(hint, o);
      if (l) stops[k] = l;
      else out.warnings.push('no landing ' + k);
    };
  yield* guard('landings', function* () {
    const n = ISLANDS.find((i) => i.id === 'niji'),
      t = ISLANDS.find((i) => i.id === 'tomari'),
      a = ISLANDS.find((i) => i.id === 'airport'),
      on = (I, u, v) => [
        I.cx + Math.cos(I.yaw) * u + Math.sin(I.yaw) * v,
        I.cz - Math.sin(I.yaw) * u + Math.cos(I.yaw) * v,
      ],
      op = LM('opera_house') || [2350, 11170],
      line = (id) => (isl.length ? id : null);
    stop('sagi', [-16500, 9600], { line: 'coast' });
    stop('tsuru', [-7000, 9150], { line: 'coast' });
    stop('park', [-3300, 9850], { line: 'coast' });
    stop('opera', [op[0] + 340, op[1] + 130], { line: 'coast' });
    stop('east', [6100, 12000], { line: 'coast' });
    yield;
    if (n) {
      stop('niji_n', on(n, -800, -n.d / 2), { line: line('niji') });
      stop('niji_s', on(n, -500, n.d / 2), { line: line('niji') });
      stop('niji_e', on(n, n.w / 2, 100), { line: line('niji') });
    }
    if (t) stop('tomari', on(t, 120, -t.d / 2), { line: line('tomari'), max: 900 });
    if (a) stop('air', on(a, -a.w / 2, -600), { line: line('airport'), max: 1600 });
  });
  function* ferryLine(id, keys, { n = 2, v = 7, T = 100, R: rad = 90 } = {}) {
    const S = keys.map((k) => stops[k]).filter(Boolean);
    if (S.length < 2) return;
    const [B, , L] = size(id),
      seq = [...S.keys(), ...[...S.keys()].slice(1, -1).reverse()],
      legs = [],
      O = (s) => [s.x + s.nx * 62, s.z + s.nz * 62],
      W = [];
    for (let i = 0; i < seq.length; i++) {
      const a = S[seq[i]],
        b = S[seq[(i + 1) % seq.length]],
        w = yield* sea([O(a), O(b)], { need: draft(id) + 0.6, clear: 110, R: rad, air: air(id), side: 45, fade: 220 });
      yield;
      if (!w) {
        out.warnings.push('ferry: no way ' + keys.join('-') + ' ' + i);
        return;
      }
      W.push(w);
    }
    seq.forEach((k, i) => {
      const s = S[k],
        w = W[i],
        q = W[(i + W.length - 1) % W.length],
        hq = s.h + Math.PI / 2,
        h = Math.abs(wrap(headOf(q, 1) - hq)) < Math.PI / 2 ? hq : hq + Math.PI,
        p = O(s);
      legs.push(
        { t: 'pose', x: s.x + s.nx * (B / 2 + 0.7), z: s.z + s.nz * (B / 2 + 0.7), h, T: 48, lock: s.key },
        { t: 'stay', T },
        { t: 'pose', x: p[0], z: p[1], h: headOf(w, 0), T: 46 },
        {
          t: 'go',
          leave: s.key,
          track: track(w),
          v,
          slowOut: 1.5,
          slowIn: 1.5,
          lock: S[seq[(i + 1) % seq.length]].key,
          lockAt: 260,
        },
      );
    });
    const f = rng.f(0, 1);
    for (let i = 0; i < n; i++) vessel(id, legs, { phase: f + i / n, name: 1, agile: 1 });
  }
  yield* guard('ferries', function* () {
    yield* ferryLine('ferry_pax', ['opera', 'park', 'niji_n', 'tsuru', 'sagi'], { n: 3 });
    yield* ferryLine('ferry_pax', ['park', 'niji_e', 'niji_s', 'tomari'], { n: 2 });
    yield* ferryLine('ferry_pax', ['opera', 'air'], { n: 2, v: 9 });
    yield* ferryLine('ferry_pax', ['opera', 'east'], { n: 1, v: 6 });
    // the ferry wharves: lines along the coast and over to the islands
    const W = heads
        .map((h, i) => [`w${i}`, h])
        .filter(([k, h]) => {
          stops[k] = h;
          return nav.depth(h.x + h.nx * 62, h.z + h.nz * 62) > 2.6;
        }),
      isle = ISLANDS.find((i) => i.id === 'niji');
    if (!W.length || !isle) return;
    const west = W.filter(([, h]) => h.x < isle.cx - isle.w)
        .sort((a, b) => a[1].x - b[1].x)
        .map((q) => q[0]),
      east = W.filter(([, h]) => h.x > isle.cx + isle.w / 2)
        .sort((a, b) => a[1].x - b[1].x)
        .map((q) => q[0]);
    const on = (I, u, v) => [
        I.cx + Math.cos(I.yaw) * u + Math.sin(I.yaw) * v,
        I.cz - Math.sin(I.yaw) * u + Math.cos(I.yaw) * v,
      ],
      own = (k, hint) => {
        const l = landing(hint, { line: isl.length ? 'niji' : null, max: 420 });
        if (l) stops[k] = l;
        return !!l;
      }; // every line has its own stops: ferries of two lines that share one meet head on in front of it
    if (west.length && own('niji_w', on(isle, -isle.w / 2, 100)))
      yield* ferryLine('ferry_pax', [...west.slice(-4), 'niji_w'], { n: 3, v: 7.5 });
    if (east.length && own('niji_e2', on(isle, isle.w / 2, -450)))
      yield* ferryLine('ferry_pax', ['niji_e2', ...east.slice(0, 3)], { n: 3, v: 7.5 });
    if (east.length > 4) yield* ferryLine('ferry_pax', east.slice(3, 7), { n: 2 });
  });

  // ---------------------------------------------------------------- rivers and canals
  const works = [...list(R?.structures)],
    byId = new Map(list(R?.rivers).map((r) => [r.id, r]));
  /** Reach of a river as even points with direction, width and everything that blocks it. */
  function reach(r) {
    const p = list(r.pts).filter((q) => Number.isFinite(q.x + q.z)),
      Q = [],
      step = 10;
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1],
        b = p[i],
        l = hyp(b.x - a.x, b.z - a.z),
        n = Math.max(1, Math.round(l / step));
      for (let k = 0; k < n; k++) {
        const u = k / n;
        Q.push({ x: lerp(a.x, b.x, u), z: lerp(a.z, b.z, u), w: lerp(a.w, b.w, u), y: lerp(a.level, b.level, u) });
      }
    }
    const n = Q.length;
    Q.forEach((q, i) => {
      const a = Q[Math.max(0, i - 3)],
        b = Q[Math.min(n - 1, i + 3)],
        l = hyp(b.x - a.x, b.z - a.z) || 1;
      q.tx = (b.x - a.x) / l;
      q.tz = (b.z - a.z) / l;
      q.shut = field.name(q.x, q.z) === r.id ? 0 : 1;
    });
    for (const o of list(R?.rivers))
      if (o !== r)
        for (const p of list(o.pts))
          for (const i0 of [0, n - 18])
            for (let i = Math.max(0, i0); i < Math.min(n, i0 + 18); i++)
              if (Math.abs(p.x - Q[i].x) < 60 && hyp(p.x - Q[i].x, p.z - Q[i].z) < p.w / 2 + 22) Q[i].shut = 1; // where it joins another water
    return Q;
  }
  const nearest = (Q, x, z) => {
    let k = 0,
      d = 1e9;
    for (let i = 0; i < Q.length; i += 2) {
      const e = hyp(Q[i].x - x, Q[i].z - z);
      if (e < d) {
        d = e;
        k = i;
      }
    }
    return [k, d];
  };
  function survey(r, height) {
    const Q = reach(r),
      B = [];
    if (Q.length < 20) return null;
    const ow = works.filter((s) => s.river === r.id && CLOSED.has(s.kind));
    for (const s of ow) {
      const [k, d] = nearest(Q, s.x, s.z),
        m = Math.ceil((22 + (s.len || 0) / 2) / 10);
      if (d < 60) for (let i = Math.max(0, k - m); i <= Math.min(Q.length - 1, k + m); i++) Q[i].shut = 1;
    }
    for (const c of crossings) {
      if (c.id !== r.id) continue;
      const [k, d] = nearest(Q, c.x, c.z);
      if (d > Q[k].w * 0.5 + 12) continue;
      const m = Math.ceil((c.half + 5) / 10);
      if (c.free < height + 0.25)
        for (let i = Math.max(0, k - m); i <= Math.min(Q.length - 1, k + m); i++) Q[i].shut = 1;
      else if (d < 9) B.push({ k, c });
    }
    for (let i = 1; i < Q.length; i++) if (Q[i - 1].y - Q[i].y > 0.12) Q[i].shut = 1;
    return { Q, B };
  }
  /** Both ways through a reach as one closed way. o(q, i, dir): metres to starboard. dir 1 = upstream first. */
  function circuit(Q, i0, i1, off) {
    const run = (dir) => {
      const o = [];
      for (let i = dir > 0 ? i1 : i0; dir > 0 ? i >= i0 : i <= i1; i -= dir) {
        const q = Q[i],
          k = off(q, i, dir);
        o.push([q.x + q.tz * k * dir, q.z - q.tx * k * dir]);
      }
      return o;
    }; // starboard of upstream travel (-t) is (tz, -tx)
    const turn = (q, dir, k) => {
      const o = [];
      for (let j = 1; j < 9; j++) {
        const a = (j / 9) * Math.PI,
          s = Math.cos(a) * k,
          f = Math.sin(a) * k;
        o.push([q.x + q.tz * s * dir - q.tx * f * dir, q.z - q.tx * s * dir - q.tz * f * dir]);
      }
      return o;
    };
    return {
      up: run(1),
      top: turn(Q[i0], 1, off(Q[i0], i0, 1)),
      down: run(-1),
      foot: turn(Q[i1], -1, off(Q[i1], i1, -1)),
    };
  }
  /** Lane beside the middle that goes through the middle of a bridge opening. */
  const bridgeLane = (B, base) => (q, i, dir) => {
    let o = base(q);
    for (const { k, c } of B) {
      const d = Math.abs(i - k) * 10;
      if (d > 80) continue;
      const g = Q0(c, q, dir, o),
        f = 1 - smooth(c.half + 8, 80, d);
      o = lerp(o, g, f);
    }
    return clamp(o, 0, q.w / 2 - 5);
  };
  const Q0 = (c, q, dir, o) => {
    const sx = q.tz * dir,
      sz = -q.tx * dir,
      along = c.dx * sx + c.dz * sz;
    if (Math.abs(along) < 0.5) return o;
    const s = c.s + (q.x + sx * o - c.x) * c.dx + (q.z + sz * o - c.z) * c.dz,
      m = (Math.floor(s / c.step) + 0.5) * c.step,
      r = o + (m - s) / along;
    return r > 3 && r < q.w / 2 - 9 ? r : r + c.step < q.w / 2 - 9 && r + c.step > 3 ? r + c.step : o;
  };
  yield* guard('rivers', function* () {
    for (const [id, props, max] of [
      ['sumikawa', ['boat_river', 'boat_river_drop', 'boat_river', 'boat_yakata', 'boat_river'], 9500],
      ['azuma', ['boat_river', 'boat_yakata'], 8000],
    ]) {
      const r = byId.get(id),
        sv = r && survey(r, 3);
      if (!sv) continue;
      const { Q, B } = sv,
        i1 = Q.length - 4;
      let i0 = i1;
      while (i0 > 5 && (i1 - i0) * 10 < max && !Q[i0 - 1].shut && Q[i0 - 1].w > 80 && Q[i0 - 1].y < 2.4) i0--;
      i0 += 6;
      if (i1 - i0 < 120) {
        out.warnings.push(id + ': reach too short');
        continue;
      }
      yield;
      const st = [],
        jets = works.filter((s) => /jetty|pier/.test(s.kind) && s.river === id),
        clearOf = (x, z) =>
          jets.every((j) => hyp(j.x - x, j.z - z) > 55) &&
          crossings.every((c) => c.id !== id || hyp(c.x - x, c.z - z) > c.half + 45) &&
          isFree(x, z, 40);
      for (let g = i0 + 60, dir = 1; g < i1 - 25; g += 175, dir = -dir)
        for (let j = 0; j < 60; j++) {
          const i = g + (j % 2 ? -1 : 1) * (j >> 1) * 2,
            q = Q[i];
          if (!q || i > i1 - 20 || i < i0 + 20) continue;
          const e = q.w / 2 - 11.5,
            x = q.x + q.tz * e * dir,
            z = q.z - q.tx * e * dir,
            a = Q[i - 5],
            b = Q[i + 5];
          if (Math.abs(a.tx * b.tz - a.tz * b.tx) > 0.06 || !clearOf(x, z)) continue;
          st.push({ i, dir, x, z });
          take(x, z, 40);
          break;
        }
      for (const s of st) {
        const q = Q[s.i],
          nx = -q.tz * s.dir,
          nz = q.tx * s.dir,
          h = Math.atan2(nx, nz),
          g = clamp(ground.at(s.x - nx * 21, s.z - nz * 21) - q.y, 0.9, 5.5);
        s.key = id + s.i;
        fixed('pier_pontoon', s.x, s.z, h, { y: q.y });
        fixed('pier_gangway', s.x - nx * 3.5, s.z - nz * 3.5, h, { y: q.y, shear: (g - 3.4) / 16 });
      }
      yield;
      const B2 = 3.6,
        lane0 = bridgeLane(B, (q) => q.w * 0.2),
        off = (q, i, dir) => {
          let o = lane0(q, i, dir);
          for (const s of st)
            if (s.dir === dir)
              o = lerp(o, q.w / 2 - 11.5 - 3.5 - 0.7 - B2, 1 - smooth(30, 170, Math.abs(i - s.i) * 10));
          return o;
        };
      const c = circuit(Q, i0, i1, off),
        all = [...c.up, ...c.top, ...c.down, ...c.foot],
        n1 = c.up.length,
        n2 = n1 + c.top.length,
        at = (s) => (s.dir > 0 ? i1 - s.i : n2 + s.i - i0),
        S = [...st].sort((a, b) => at(a) - at(b));
      if (!S.length) continue;
      const legs = [];
      S.forEach((s, k) => {
        const e = S[(k + 1) % S.length],
          a = at(s),
          b = at(e),
          P = b > a ? all.slice(a, b + 1) : [...all.slice(a), ...all.slice(0, b + 1)];
        legs.push(
          { t: 'stay', T: 45, lock: s.key, free: s.key },
          { t: 'go', track: track(P, { level, ds: 6 }), v: 4.2, lock: e.key, lockAt: 45 },
        );
      });
      const f = rng.f(0, 1);
      props.forEach((p, i) => vessel(p, legs, { phase: f + i / props.length }));
      yield;
    }
  });
  yield* guard('canals', function* () {
    let count = 0;
    for (const r of list(R?.rivers)) {
      if (r.kind !== 'canal') continue;
      const sv = survey(r, 1.75);
      if (!sv) continue;
      const { Q, B } = sv;
      let a = -1;
      const S = [];
      for (let i = 3; i <= Q.length - 3; i++) {
        const ok = i < Q.length - 3 && !Q[i].shut && Q[i].w > 19;
        if (ok && a < 0) a = i;
        if (!ok && a >= 0) {
          if (i - a > 55) S.push([a + 3, i - 4]);
          a = -1;
        }
      }
      yield;
      S.sort((p, q) => q[1] - q[0] - p[1] + p[0]);
      const off = bridgeLane(B, (q) =>
        Math.max(2.8, Math.min(q.w * 0.2, q.w / 2 - 8.6)),
      ); /* narrow canals: away from the foot of the walls */
      const T = [];
      for (const q of S) if (T.length < 3 && T.every((t) => q[0] > t[1] + 14 || q[1] < t[0] - 14)) T.push(q);
      for (const [i0, i1] of T) {
        const c = circuit(Q, i0, i1, off),
          t = track([...c.up, ...c.top, ...c.down, ...c.foot], { closed: true, level, ds: 3 }),
          n = clamp(Math.round(t.len / 2600), 1, 4);
        for (let i = 0; i < n; i++)
          vessel(rng.chance(0.85) ? 'boat_canal' : 'boat_skiff', [{ t: 'go', track: t, v: 2.2 }], {
            phase: (i + 0.3) / n,
          });
      }
      for (let i = 8, d = 1; i < Q.length - 8 && count < 230; i += rng.i(3, 9), d = rng.chance(0.6) ? d : -d) {
        // moored along the walls
        const q = Q[i];
        if (q.w < 28 || Q[i - 2].shut || q.shut || Q[i + 2].shut || rng.chance(0.45)) continue;
        const id = rng.pick(['boat_canal', 'boat_skiff', 'boat_skiff', 'boat_yakata', 'boat_fishing_a']),
          [bw, , L] = size(id),
          e = q.w / 2 - 1.6 - bw / 2,
          x = q.x + q.tz * e * d,
          z = q.z - q.tx * e * d;
        if (
          crossings.some((c) => hyp(c.x - x, c.z - z) < c.half + L / 2 + 14) ||
          works.some((w) => hyp(w.x - x, w.z - z) < 22) ||
          out.still.some((o) => hyp(o.x - x, o.z - z) < 19)
        )
          continue;
        const y = level(x, z),
          side = level(q.x + q.tz * (q.w / 2 + 6) * d, q.z - q.tx * (q.w / 2 + 6) * d);
        if (y === null || side !== null || ground.at(x, z) > y + 1.5) continue;
        still(id, x, z, Math.atan2(q.tx, q.tz) + (rng.chance(0.5) ? Math.PI : 0));
        count++;
      }
    }
  });

  // ---------------------------------------------------------------- pleasure, fishing and service boats on the bay
  const rings = []; /** Closed way of about radius r somewhere in a box with enough water, away from the others. */
  function ring(box, r, { need = 2.5, clear = 90, air: a = 0, sep = 40, tries = 40 } = {}) {
    const C = nav.clearance(need, a);
    for (let k = 0; k < tries; k++) {
      const x = rng.f(box[0], box[2]),
        z = rng.f(box[1], box[3]),
        e = rng.f(0.55, 0.9),
        t = rng.f(0, 3);
      if (rings.some((q) => hyp(q[0] - x, q[1] - z) < q[2] + r + sep)) continue;
      const P = [];
      for (let i = 0; i < 8; i++) {
        const u = (i / 8) * TAU,
          q = r * rng.f(0.85, 1.1),
          cx = Math.cos(u) * q,
          cz = Math.sin(u) * q * e;
        P.push([x + cx * Math.cos(t) - cz * Math.sin(t), z + cx * Math.sin(t) + cz * Math.cos(t)]);
      }
      if (P.some((p) => nav.free(C, p[0], p[1]) < clear)) continue;
      rings.push([x, z, r]);
      return track(fillet(P, r * 0.6, 6, true), { closed: true, ds: 6 });
    }
    return null;
  }
  yield* guard('bay', function* () {
    {
      // coasters that pass through the outer bay on a round, one behind the other
      const w = yield* sea(
        [
          [-21000, 13500],
          [-14500, 13600],
          [-8300, 16300],
          [-2500, 15600],
          [-2600, 17600],
          [-9000, 18600],
          [-16000, 17000],
          [-21000, 13500],
        ],
        { need: 7, clear: 170, R: 500, air: 32 },
      );
      if (w) {
        const t = track(w, { closed: true }),
          L = [
            'ship_freighter',
            'ferry_car',
            'ship_freighter',
            'ship_feeder',
            'ship_freighter',
            'ship_freighter',
            'ship_feeder',
          ];
        L.forEach((id, i) => vessel(id, [{ t: 'go', track: t, v: 6 }], { phase: i / L.length, name: 1 }));
      }
    }
    const go = (id, box, r, v, n = 1, o = {}) => {
      const t = ring(box, r, { need: draft(id) + 0.6, air: air(id), ...o });
      if (t) for (let i = 0; i < n; i++) vessel(id, [{ t: 'go', track: t, v }], { phase: i / n + rng.f(0, 0.1) });
    };
    for (let i = 0; i < 9; i++)
      go(i % 3 ? 'boat_fishing_a' : 'boat_fishing_b', [-22500, 8800, -17600, 12000], rng.f(120, 260), rng.f(1.2, 2.4));
    for (let i = 0; i < 4; i++) go('boat_fishing_b', [-22000, 11500, -16000, 15500], 90, 0.8);
    yield;
    for (let i = 0; i < 9; i++)
      go('yacht_sail', [-14800, 10200, -8200, 13400], rng.f(220, 420), rng.f(2, 3.4), rng.i(1, 2), { clear: 120 });
    for (let i = 0; i < 9; i++)
      go('yacht_sail', [-3200, 11000, 3400, 14000], rng.f(160, 260), rng.f(2, 3), 1, { clear: 120 });
    yield;
    for (let i = 0; i < 9; i++)
      go(i % 2 ? 'yacht_motor_l' : 'yacht_motor_s', [-13500, 10200, 3000, 14200], rng.f(260, 520), rng.f(5, 8));
    for (let i = 0; i < 12; i++)
      go(i % 4 ? 'yacht_sail' : 'yacht_motor_l', [-9000, 9800, -2600, 14200], rng.f(130, 260), rng.f(2, 3.4), 1, {
        clear: 80,
      });
    for (let i = 0; i < 8; i++)
      go('yacht_sail', [-19500, 9600, -13500, 12800], rng.f(150, 280), rng.f(2, 3.2), 1, { clear: 90 });
    yield;
    for (let i = 0; i < 6; i++) go('boat_yakata', [-3800, 10300, 900, 11900], rng.f(60, 110), 1.2, 1, { clear: 60 });
    yield;
    const n = ISLANDS.find((i) => i.id === 'niji');
    if (n) {
      const P = [
          [-1, -1],
          [-1, 1],
          [1, 1],
          [1, -1],
        ].map(([a, b]) => [n.cx + a * (n.w / 2 + 420), n.cz + b * (n.d / 2 + 420)]),
        w = yield* sea([...P, P[0]], { need: 2, clear: 160, R: 260, air: 7 });
      if (w) {
        const t = track(w, { closed: true });
        vessel('boat_police', [{ t: 'go', track: t, v: 6 }]);
        vessel('yacht_motor_l', [{ t: 'go', track: t, v: 5 }]);
      }
    }
    yield;
    const F = lane('lane'),
      w =
        F.length > 5 &&
        (yield* sea([F[1], F[3], F[5], [F[5][0] - 700, F[5][1] - 500], [F[3][0], F[3][1] - 900], F[1]], {
          need: 2,
          clear: 120,
          R: 180,
          air: 7,
        }));
    if (w) vessel('boat_pilot', [{ t: 'go', track: track(w, { closed: true }), v: 7 }]);
  });

  yield* guard('moorings', function* () {
    yield* rest(
      tools,
      (x, z, r) =>
        out.tracks.every((t) => {
          const m = Math.max(1, Math.floor(r / 2 / t.ds));
          for (let i = 0; i <= t.n; i += m) if (hyp(t.d[i * 3] - x, t.d[i * 3 + 1] - z) < r) return false;
          return true;
        }),
      WIND,
    );
  });

  // ---------------------------------------------------------------- park ponds
  yield* guard('ponds', function* () {
    for (const l of list(R?.lakes)) {
      if (!/pond|moat|lake/.test(l.kind || 'pond') || list(l.poly).length < 4) continue;
      const rings2 = [l.poly, ...list(l.holes)],
        X = l.poly.map((p) => p[0]),
        Z = l.poly.map((p) => p[1]),
        inside = (x, z) => {
          let c = false;
          for (const P of rings2)
            for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
              const a = P[i],
                b = P[j];
              if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
            }
          return c;
        };
      const room = (x, z) => {
        if (!inside(x, z)) return 0;
        let m = 1e9;
        for (const P of rings2)
          for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
            const a = P[j],
              b = P[i],
              dx = b[0] - a[0],
              dz = b[1] - a[1],
              t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
            m = Math.min(m, hyp(x - a[0] - dx * t, z - a[1] - dz * t));
          }
        return m;
      };
      const box = [Math.min(...X), Math.min(...Z), Math.max(...X), Math.max(...Z)],
        big = l.kind === 'moat' ? 14 : 34,
        spots = [];
      for (let k = 0; k < 260 && spots.length < (l.kind === 'moat' ? 6 : 7); k++) {
        const x = rng.f(box[0], box[2]),
          z = rng.f(box[1], box[3]),
          q = Math.min(room(x, z) - 7, big);
        if (
          q < 6 ||
          spots.some((s) => hyp(s[0] - x, s[1] - z) < s[2] + q + 4) ||
          list(l.causeways).some((c) => hyp(c.x - x, c.z - z) < q + c.len / 2) ||
          crossings.some((c) => hyp(c.x - x, c.z - z) < q + c.half + 4)
        )
          continue;
        spots.push([x, z, q]);
      }
      yield;
      for (const [x, z, q] of spots) {
        const P = [];
        for (let i = 0; i < 9; i++) {
          const u = (i / 9) * TAU,
            d = q * rng.f(0.72, 1);
          P.push([x + Math.cos(u) * d, z + Math.sin(u) * d]);
        }
        const t = track(fillet(P, q * 0.5, 1.5, true), { closed: true, ds: 1.5, level }),
          n = clamp(Math.floor(t.len / 34), 1, 4),
          swan = l.kind !== 'moat' && rng.chance(0.6),
          v = rng.f(0.55, 0.8);
        for (let i = 0; i < n; i++)
          vessel(swan ? 'boat_swan' : 'boat_row', [{ t: 'go', track: t, v }], {
            phase: (i + rng.f(0, 0.3)) / n,
            lone: 1,
          });
      }
      if (!spots.length || l.kind === 'reservoir') continue;
      let e = null,
        d = 1e9;
      const P = l.poly;
      for (let i = 1; i < P.length; i++) {
        const a = P[i - 1],
          b = P[i],
          m = hyp(b[0] - a[0], b[1] - a[1]);
        if (m < 9) continue;
        const x = (a[0] + b[0]) / 2,
          z = (a[1] + b[1]) / 2,
          k = hyp(x - spots[0][0], z - spots[0][1]);
        if (k < d && ground.at(x, z) < (l.level ?? 0) + 0.4) {
          d = k;
          e = { x, z, tx: (b[0] - a[0]) / m, tz: (b[1] - a[1]) / m };
        }
      }
      if (!e) continue;
      let nx = -e.tz,
        nz = e.tx;
      if (!inside(e.x + nx * 4, e.z + nz * 4)) {
        nx = -nx;
        nz = -nz;
      }
      const h = Math.atan2(nx, nz),
        at = (u, v) => [e.x + nx * v + Math.cos(h) * u, e.z + nz * v - Math.sin(h) * u];
      if ([-8, 0, 8].some((u) => !inside(...at(u, 4)) || !inside(...at(u, 11)))) continue;
      fixed('pond_stage', ...at(0, 3.6), h, { y: l.level });
      for (let i = 0; i < 6; i++)
        if (i !== 2 && i !== 3)
          still(l.kind === 'moat' || i < 3 ? 'boat_row' : 'boat_swan', ...at(-6 + i * 2.4, 7.6), h + Math.PI);
    }
  });
  return out;
}
