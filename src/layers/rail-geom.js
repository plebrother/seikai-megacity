// Shared rail geometry rules. Pure JS: used by the rail layer, the far railways, the trains and the generator.
// Lateral offsets are positive to the LEFT of the a->b direction of a line. Trains running a->b use the left tracks.
import { lefts } from '../../core/ribbon.js';
import { SpatialGrid } from '../../core/geo.js';

// g gauge, sp track spacing, edge track centre to platform edge, pf platform height above the rail,
// out outermost track to the outside of the parapet / formation, pr wins when two lines occupy the same place
const K = (g, sp, edge, pf, out, pr, o) => ({ g, sp, edge, pf, out, pr, wire: true, ...o });
export const KINDS = {
  hsr: K(1.435, 4.3, 1.8, 1.25, 3.7, 9),
  loop: K(1.067, 3.8, 1.62, 1.1, 3.0, 8),
  main: K(1.067, 3.8, 1.62, 1.1, 3.0, 7),
  private: K(1.067, 3.8, 1.62, 1.1, 3.0, 6),
  monorail: K(0, 3.8, 1.62, 1.1, 2.0, 5, { wire: false }),
  freight: K(1.067, 3.8, 1.62, 0.9, 3.0, 4),
  mountain: K(1.067, 4.0, 1.58, 0.9, 2.9, 3),
  tram: K(1.067, 3.8, 1.36, 0.28, 1.5, 2),
  funicular: K(1.067, 3.4, 1.55, 0.9, 2.2, 3, { wire: false }),
  metro: K(1.067, 3.8, 1.62, 1.1, 3.0, 1),
};
/** Funiculars: one track, both cars pass each other half way. Half length of the straight part of the passing loop and of the turnouts beside it. */
export const FUNI = { flat: 34, taper: 26 };
/** How far each of the two funicular tracks lies from the axis, u = arc distance from the middle of the line. The car that runs a->b takes the left one. */
export const passHalf = (u) => (KINDS.funicular.sp / 2) * smooth((FUNI.flat + FUNI.taper - Math.abs(u)) / FUNI.taper);
export const kindOf = (kind) => KINDS[kind] || KINDS.main;
export const TAPER = 90,
  FLAT = 14; // tracks spread for island platforms over TAPER metres and run straight FLAT metres before the platform
export const REACH = 170; // stations are listed on every piece that comes this close to the platform end

/** Lateral track offsets on open line, left to right. */
export function trackOffsets(kind, tracks) {
  const k = kindOf(kind),
    n = Math.max(1, Math.min(8, tracks || 2));
  return Array.from({ length: n }, (_, i) => ((n - 1) / 2 - i) * k.sp);
}
/** Same count of offsets, inside a station. 'side' keeps them, 'island' puts a platform between the running lines. */
export function stationOffsets(kind, tracks, st) {
  const o = trackOffsets(kind, tracks),
    k = kindOf(kind),
    n = o.length;
  if (st?.platform !== 'island' || n < 2 || kind === 'tram') return o;
  const W = (st.width || 18) / 2;
  if (n < 4) {
    const pw = Math.max(5, Math.min(12, 2 * (W - 2.6 - 2 * k.edge) + 2 * k.edge)),
      h = pw / 2 + k.edge;
    return n === 2 ? [h, -h] : [h, -h, -h - k.sp];
  }
  const pw = Math.max(5, Math.min(12, W - 2.6 - k.sp / 2 - 2 * k.edge)); // island | two through tracks | island
  return o.map((v, i) =>
    i === 0 ? k.sp / 2 + 2 * k.edge + pw : i === n - 1 ? -(k.sp / 2 + 2 * k.edge + pw) : ((n - 3) / 2 - (i - 1)) * k.sp,
  );
}
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** 1 along the platform, 0 on open line; u = arc distance from the station centre. */
export const spread = (st, u) => smooth(1 - (Math.abs(u) - (st.len || 200) / 2 - FLAT) / TAPER);
/** Offset of track i. stations: [{ u, ...station }] with u = arc position minus station centre. This is the function trains must use. */
export function trackOffset(kind, tracks, i, stations) {
  const o = trackOffsets(kind, tracks)[i];
  let best = 0,
    v = o;
  for (const s of stations || []) {
    if (s.platform !== 'island') continue;
    const f = spread(s, s.u);
    if (f > best) {
      best = f;
      v = o + (stationOffsets(kind, tracks, s)[i] - o) * f;
    }
  }
  return v;
}
/** The same for a line of rail.json: offset of track i at arc position s (line length L, needed for closed lines). */
export function lineTrackOffset(line, i, s, L) {
  const near = [];
  for (const q of line.stations || []) {
    let u = s - q.s;
    if (line.closed && L) u -= Math.round(u / L) * L;
    if (Math.abs(u) < (q.len || 200) / 2 + FLAT + TAPER) near.push({ ...q, u });
  }
  return trackOffset(line.kind, line.tracks, i, near);
}
/** Platforms of a station: [{ lo, hi, side }] lateral range; side 1 left outer, -1 right outer, 0 island with tracks on both sides. L / R limit the outer edges. */
export function platforms(kind, tracks, st, L = 1e9, R = 1e9) {
  const k = kindOf(kind),
    o = stationOffsets(kind, tracks, st),
    n = o.length,
    W = (st.width || 18) / 2,
    out = [],
    tram = kind === 'tram';
  if (st.platform === 'island' && n > 1 && !tram) {
    out.push({ lo: o[1] + k.edge, hi: o[0] - k.edge, side: 0 });
    if (n >= 4) out.push({ lo: o[n - 1] + k.edge, hi: o[n - 2] - k.edge, side: 0 });
    return out;
  }
  const a = o[0] + k.edge,
    b = -o[n - 1] + k.edge,
    wl = Math.min(tram ? a + 1.9 : Math.max(W, a + 3.2), L),
    wr = Math.min(tram ? b + 1.9 : Math.max(W, b + 3.2), R),
    min = tram ? 1.4 : 2.4;
  if (wl - a >= min) out.push({ lo: a, hi: wl, side: 1 });
  if (wr - b >= min && !(n === 1 && out.length)) out.push({ lo: -wr, hi: -b, side: -1 });
  if (n === 1 && st.loop && !tram) {
    const e = k.sp + k.edge,
      w = Math.min(Math.max(W, e + 3), R);
    if (w - e >= min) out.push({ lo: -w, hi: -e, side: -1 });
  } // station where two trains meet: the second track lies one spacing to the right
  return out;
}

/** Piece boundaries of a line: at most 8 spans of one structure type. rail.json may override them with line.cuts = [start index, ...]. */
export function pieceCuts(line) {
  if (Array.isArray(line.cuts)) return line.cuts;
  const n = line.pts.length - 1,
    c = [];
  for (let i = 0; i < n;) {
    c.push(i);
    let j = i + 1;
    while (j < n && j - i < 8 && line.st[j] === line.st[i]) j++;
    i = j;
  }
  return c;
}

const LV = 4.4; // structures closer than this in height share the space
const NEAR3 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]) < 0.6;
const wins = (a, b) => {
  const p = kindOf(a.kind).pr - kindOf(b.kind).pr;
  return p ? p > 0 : String(a.id) < String(b.id);
};
/** Position on own points a..b of a piece at arc s (straight continuation outside). */
function arcPoint(p, a, b, s) {
  for (let i = a + 1; i <= b; i++) {
    const u = p[i - 1],
      v = p[i],
      l = Math.hypot(v[0] - u[0], v[2] - u[2]) || 1e-6;
    if (s <= l || i === b) {
      const t = s / l;
      return [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * Math.max(0, Math.min(1, t)), u[2] + (v[2] - u[2]) * t];
    }
    s -= l;
  }
  return p[a];
}
/** Free half width [left, right] at a point with left normal n, 0 = nothing near. */
function room(c, n, q, G) {
  let L = 1e9,
    R = 1e9;
  const D = 46,
    own = q.off;
  G.query(c[0] - D, c[2] - D, c[0] + D, c[2] + D, ({ q: o, a, b }) => {
    if (o.l.id === q.l.id) return;
    const ex = b[0] - a[0],
      ez = b[2] - a[2],
      den = n[0] * ez - n[1] * ex;
    if (Math.abs(den) < 1e-6) return;
    const wx = a[0] - c[0],
      wz = a[2] - c[2],
      d = (wx * ez - wz * ex) / den,
      t = (wx * n[1] - wz * n[0]) / den;
    if (t < -0.001 || t > 1.001 || Math.abs(d) > D || Math.abs(a[1] + (b[1] - a[1]) * t - c[1]) > LV) return;
    const g = Math.abs(d) - own - o.off;
    if (g < 3) return;
    const w = own + g / 2 - 0.06;
    if (d > 0) L = Math.min(L, w);
    else R = Math.min(R, w);
  });
  return [L < 40 ? +L.toFixed(2) : 0, R < 40 ? +R.toFixed(2) : 0];
}
/** True when a line of higher priority runs through the tracks here. */
function taken(c, q, G) {
  const D = 24;
  return G.query(c[0] - D, c[2] - D, c[0] + D, c[2] + D, ({ q: o, a, b }) => {
    if (o.l.id === q.l.id || !wins(o.l, q.l)) return;
    const ex = b[0] - a[0],
      ez = b[2] - a[2],
      l2 = ex * ex + ez * ez || 1,
      t = Math.max(0, Math.min(1, ((c[0] - a[0]) * ex + (c[2] - a[2]) * ez) / l2));
    return (
      Math.abs(a[1] + (b[1] - a[1]) * t - c[1]) < LV &&
      Math.hypot(c[0] - a[0] - ex * t, c[2] - a[2] - ez * t) < q.off + o.off + 3
    );
  });
}
/**
 * Adds to every piece what one tile cannot know. Pieces that have `sta` are left alone. All arcs are metres from the piece's own first point.
 *   sta  stations nearby: [{ id, name, c: arc of the centre (may lie outside), len, width, kind, platform, tracks, rank: lines meeting there, prev, next }]
 *   lim  per own point [left, right]: half width that is free before the neighbouring line starts, 0 = unlimited (omitted when all 0)
 *   cut  [[s0, s1], ...] parts that another line of higher priority already occupies
 *   nb   [letter before, letter after] of the structure string, '' at a line end
 *   e0 / e1  metres of tail track behind a terminus platform
 *   mid  arc of the middle of a funicular, where its passing loop is
 * lines: [{ id, kind, tracks, closed, pts, st, stations }], pieces: [{ line, i0, p, pre, post }] with i0 = index of the first own point in line.pts.
 */
export function annotate(lines, pieces) {
  const G = new SpatialGrid(80),
    by = new Map(),
    names = new Map();
  for (const l of lines) {
    const S = [0];
    for (let i = 1; i < l.pts.length; i++)
      S.push(S[i - 1] + Math.hypot(l.pts[i][0] - l.pts[i - 1][0], l.pts[i][2] - l.pts[i - 1][2]));
    const q = { l, S, L: S[S.length - 1], off: trackOffsets(l.kind, l.tracks)[0], sta: [] };
    if (!by.has(l.id)) by.set(l.id, []);
    by.get(l.id).push(q);
    if (l.kind !== 'tram')
      for (let i = 1; i < l.pts.length; i++) {
        if (l.st[i - 1] === 'T') continue;
        const a = l.pts[i - 1],
          b = l.pts[i];
        G.insert({ q, a, b }, Math.min(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[0], b[0]), Math.max(a[2], b[2]));
      }
    const all = (l.stations || []).filter((s) => s && s.name && Number.isFinite(s.x) && Number.isFinite(s.z)),
      nm = (j) => (l.closed ? all[(j + all.length) % all.length] : all[j])?.name || '';
    all.forEach((s, i) => {
      if (!names.has(s.name)) names.set(s.name, new Set());
      names.get(s.name).add(l.id);
      let at = s.at,
        bd = 60;
      if (at === undefined)
        for (let k = 1; k < l.pts.length; k++) {
          const a = l.pts[k - 1],
            b = l.pts[k],
            dx = b[0] - a[0],
            dz = b[2] - a[2],
            t = Math.max(0, Math.min(1, ((s.x - a[0]) * dx + (s.z - a[2]) * dz) / (dx * dx + dz * dz || 1))),
            d = Math.hypot(s.x - a[0] - dx * t, s.z - a[2] - dz * t);
          if (d < bd) {
            bd = d;
            at = S[k - 1] + (S[k] - S[k - 1]) * t;
          }
        }
      if (at !== undefined)
        q.sta.push({
          s: at,
          id: s.id,
          name: s.name,
          exits: s.exits,
          len: Math.max(20, Math.min(440, s.len || 200)),
          width: s.width || 18,
          kind: s.kind,
          platform: s.platform || 'side',
          tracks: l.tracks,
          prev: s.prev ?? nm(i - 1),
          next: s.next ?? nm(i + 1),
          ...(s.loop ? { loop: 1 } : {}),
        });
    });
  }
  for (const v of by.values())
    for (const q of v) {
      const { l } = q,
        n = l.pts.length - 1;
      q.t0 = q.t1 = 0;
      for (const s of q.sta) {
        s.rank = names.get(s.name).size;
        if (l.closed) continue;
        const need = s.len / 2 + 16;
        if (!l.cont0) q.t0 = Math.max(q.t0, need - s.s);
        if (!l.cont1) q.t1 = Math.max(q.t1, need - q.L + s.s);
      }
      for (const [t, a, b] of [
        [q.t0, l.pts[0], l.pts[1]],
        [q.t1, l.pts[n], l.pts[n - 1]],
      ])
        if (t > 0 && l.kind !== 'tram') {
          const k = t / (Math.hypot(a[0] - b[0], a[2] - b[2]) || 1),
            c = [a[0] + (a[0] - b[0]) * k, a[1], a[2] + (a[2] - b[2]) * k];
          G.insert(
            { q, a, b: c },
            Math.min(a[0], c[0]),
            Math.min(a[2], c[2]),
            Math.max(a[0], c[0]),
            Math.max(a[2], c[2]),
          );
        } // tail tracks
    }
  for (const pc of pieces) {
    if (pc.sta) continue;
    pc.sta = [];
    const a = pc.pre ? 1 : 0,
      n = pc.p.length - a - (pc.post ? 1 : 0),
      q = by.get(pc.line)?.find(({ l }) => {
        const k = pc.i0 - (l.base || 0);
        return k >= 0 && k < l.pts.length - 1 && NEAR3(l.pts[k], pc.p[a]);
      });
    if (!q || n < 2) continue;
    const { l, S } = q,
      k0 = pc.i0 - (l.base || 0),
      k1 = Math.min(l.pts.length - 1, k0 + n - 1),
      s0 = S[k0],
      len = S[k1] - s0,
      wrap = l.closed ? q.L : 0;
    pc.nb = [l.st[k0 - 1] ?? (wrap ? l.st[l.st.length - 1] : ''), l.st[k1] ?? (wrap ? l.st[0] : '')];
    for (const s of q.sta) {
      let c = s.s - s0;
      if (wrap) c -= Math.round((c - len / 2) / wrap) * wrap;
      if (c - s.len / 2 - REACH < len && c + s.len / 2 + REACH > 0) {
        const { s: _, ...r } = s;
        pc.sta.push({ ...r, c: +c.toFixed(2) });
      }
    }
    if (l.kind === 'funicular' && Math.abs(q.L / 2 - s0 - len / 2) < len / 2 + FUNI.flat + FUNI.taper)
      pc.mid = +(q.L / 2 - s0).toFixed(2);
    if (k0 === 0 && q.t0 > 0) pc.e0 = +q.t0.toFixed(1);
    if (k1 === l.pts.length - 1 && q.t1 > 0) pc.e1 = +q.t1.toFixed(1);
    if (l.kind === 'tram' || pc.st === 'T') continue;
    const N = lefts(pc.p),
      lim = [];
    for (let j = 0; j < n; j++) lim.push(room(pc.p[a + j], N[a + j], q, G));
    if (lim.some((m) => m[0] || m[1])) pc.lim = lim;
    const S0 = -(pc.e0 || 0),
      tot = len + (pc.e1 || 0) - S0,
      m = Math.max(2, Math.ceil(tot / 4)),
      cut = [];
    let from = null;
    for (let k = 0; k <= m; k++) {
      const s = S0 + (tot * k) / m,
        hit = taken(arcPoint(pc.p, a, a + n - 1, s), q, G);
      if (hit && from === null) from = k ? s - tot / m : s;
      if (from !== null && (!hit || k === m)) {
        cut.push([+from.toFixed(1), +s.toFixed(1)]);
        from = null;
      }
    }
    if (cut.length) pc.cut = cut;
  }
  return pieces;
}
