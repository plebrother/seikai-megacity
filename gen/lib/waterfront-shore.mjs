// Shore lines of all water, taken from the same data as the water surface: river banks at w / 2 of rivers.json (same cross directions as
// src/systems/water-geometry.js), coast, islands, moats and ponds. Every line runs with the LAND ON ITS LEFT, so (dz, -dx) points inland.
// A line knows water level, bed, crest and type at every arc position; `cuts` are the stretches where other water opens it (river mouths).
import { SpatialGrid, signedArea, inPoly, bbox, lotCorners } from '../../core/geo.js';
import { clamp, lerp } from '../../core/noise.js';

/** Section letters: T concrete trench, C canal quay, W terrace of a walled river, F flood wall (second line, 8.5 m behind W), L grass bank of a dike river, N natural bank,
 *  P promenade, Q quay for ships, A armoured sea wall, B beach, K rock and cliff, M moat, O pond, - nothing. */
export const TY = { gorge: 'N', valley: 'N', fan: 'N', levee: 'L', wall: 'W', mouth: 'W', trench: 'T', canal: 'C' };
export const TERRACE = 8.5; // width of the walk between water and flood wall

export class Line {
  /** P: [{ x, z, lv, bed, crest, ty, w, mg }], id for the seed, group: lines of the same water do not cut each other. */
  constructor(P, id, group, o = {}) {
    const q = [];
    for (const p of P) {
      const l = q[q.length - 1];
      if (!l || Math.hypot(p.x - l.x, p.z - l.z) > 0.3) q.push({ ...p });
    }
    this.P = q;
    this.id = id;
    this.group = group;
    Object.assign(this, o);
    let s = 0;
    q.forEach((p, i) => {
      if (i) s += Math.hypot(p.x - q[i - 1].x, p.z - q[i - 1].z);
      p.s = s;
    });
    this.L = s;
    const n = q.length,
      T = [];
    for (let i = 0; i + 1 < n; i++) {
      const l = q[i + 1].s - q[i].s || 1;
      T.push([(q[i + 1].x - q[i].x) / l, (q[i + 1].z - q[i].z) / l]);
    }
    for (let i = 0; i < n; i++) {
      const a = T[i - 1] || (o.closed ? T[n - 2] : T[0]),
        b = T[i] || (o.closed ? T[0] : T[n - 2]),
        x = a[0] + b[0],
        z = a[1] + b[1],
        l = Math.hypot(x, z);
      q[i].n = l < 0.2 ? [a[1], -a[0]] : [z / l, -x / l];
      q[i].turn = Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]);
    }
    this.k = 0;
    this.cuts = [];
  }
  /** Everything at arc position s: position, inward normal n, level, bed ... */
  at(s) {
    const P = this.P;
    let k = this.k;
    if (P[k].s > s) k = 0;
    while (k < P.length - 2 && P[k + 1].s < s) k++;
    this.k = k;
    const a = P[k],
      b = P[k + 1],
      t = clamp((s - a.s) / (b.s - a.s || 1), 0, 1),
      nx = lerp(a.n[0], b.n[0], t),
      nz = lerp(a.n[1], b.n[1], t),
      l = Math.hypot(nx, nz) || 1,
      c = t < 0.5 ? a : b;
    return {
      s,
      x: lerp(a.x, b.x, t),
      z: lerp(a.z, b.z, t),
      nx: nx / l,
      nz: nz / l,
      lv: lerp(a.lv, b.lv, t),
      bed: lerp(a.bed, b.bed, t),
      crest: a.crest == null || b.crest == null ? null : lerp(a.crest, b.crest, t),
      ty: c.ty,
      w: lerp(a.w, b.w, t),
      lake: c.lake,
    };
  }
  wet(s) {
    for (const c of this.cuts) if (s > c[0] && s < c[1]) return true;
    return false;
  }
}

/** Cross directions as the water mesh has them: along the chord over about half a river width. */
function crossDirs(p) {
  const n = p.length,
    S = [0];
  for (let i = 1; i < n; i++) S.push(S[i - 1] + Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z));
  return p.map((q, i) => {
    const R = Math.max(4, q.w * 0.45);
    let a = i,
      b = i;
    while (a > 0 && S[i] - S[a] < R) a--;
    while (b < n - 1 && S[b] - S[i] < R) b++;
    const dx = p[b].x - p[a].x,
      dz = p[b].z - p[a].z,
      l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  });
}
const inside4 = (q, x, z) => {
  let c = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++)
    if (q[i][1] > z !== q[j][1] > z && x < ((q[j][0] - q[i][0]) * (z - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0])
      c = !c;
  return c;
};

export function shoreLines(rv, hit = () => true) {
  const lines = [],
    G = new SpatialGrid(80),
    quad = (q, id) => {
      const b = bbox(q);
      G.insert({ q, id, b }, b.x0, b.z0, b.x1, b.z1);
    };
  for (const r of rv.rivers || []) {
    if (!r || r.arm || !(r.pts?.length > 2)) continue;
    const p = [];
    for (const q of r.pts) {
      const l = p[p.length - 1];
      if (!l || Math.hypot(q.x - l.x, q.z - l.z) > 0.15) p.push(q);
    }
    const D = crossDirs(p),
      side = (k) => p.map((q, i) => ({ x: q.x + (D[i][1] * k * q.w) / 2, z: q.z - (D[i][0] * k * q.w) / 2 })),
      L = side(1),
      R = side(-1);
    for (let i = 1; i < p.length; i++)
      quad(
        [
          [L[i - 1].x, L[i - 1].z],
          [L[i].x, L[i].z],
          [R[i].x, R[i].z],
          [R[i - 1].x, R[i - 1].z],
        ],
        r.id,
      );
    for (const i of [0, p.length - 1]) {
      const q = p[i],
        h = q.w / 2 - 0.02,
        a = Array.from({ length: 14 }, (_, k) => [q.x + Math.cos(k * 0.4488) * h, q.z + Math.sin(k * 0.4488) * h]);
      quad(a, r.id);
    }
    for (const [side1, E, k] of [
      ['L', L, 1],
      ['R', R, -1],
    ]) {
      const o = [];
      E.forEach((e, i) => {
        const q = p[i],
          l = o[o.length - 1];
        if (l && (e.x - l.x) * D[i][0] + (e.z - l.z) * D[i][1] < 0.02 * Math.hypot(e.x - l.x, e.z - l.z)) {
          if (Math.abs(l.lv - q.level) < 0.3) return;
        }
        o.push({
          ...e,
          lv: q.level,
          bed: q.bed,
          crest: q['crest' + side1],
          w: q.w,
          lake: q.lake,
          ty: q.lake ? '-' : TY[q.cs] || 'N',
          fl: q['fl' + side1],
          fh: q.fh,
          mg: q['mg' + side1],
        });
      });
      if (o.length > 2)
        lines.push(new Line(k > 0 ? o : o.reverse(), r.id + side1, r.id, { kind: r.kind, side: k, river: r.id }));
    }
  }
  const sea = (pts, types, id, closed) => {
    const o = pts.map((p, i) => ({ x: p[0], z: p[1], lv: 0, bed: -2, crest: null, w: 200, ty: types(i) }));
    if (closed) o.push({ ...o[0] });
    if (o.length > 2) lines.push(new Line(o, id, 'sea', { kind: 'sea', closed }));
  };
  const CT = { cliff: 'K', rock: 'K', beach: 'B', wall: 'P', reclaimed: 'P', industrial: 'Q' },
    ct = rv.coastTypes || [];
  // a segment has a type, a point takes that of the segment behind it; `split` doubles the points where the type changes
  if (rv.coast?.length > 2) sea(rv.coast, (i) => CT[ct[Math.min(i, ct.length - 1)]] || 'K', 'coast', false);
  for (const q of rv.islands || [])
    if (q.poly?.length > 2) {
      const p = signedArea(q.poly) > 0 ? q.poly.slice().reverse() : q.poly;
      sea(
        p,
        () => (q.kind === 'natural' ? 'K' : q.id === 'airport' ? 'A' : /port/.test(q.id) ? 'Q' : 'P'),
        'isl_' + q.id,
        true,
      );
    }
  for (const l of rv.lakes || []) {
    if (!(l.poly?.length > 2) || l.kind === 'reservoir') continue;
    const ty = l.kind === 'moat' ? 'M' : 'O';
    [l.poly, ...(l.holes || [])].forEach((g, i) => {
      const p = signedArea(g) > 0 === (i === 0) ? g : g.slice().reverse(),
        o = p.map((q) => ({ x: q[0], z: q[1], lv: l.level, bed: l.level - 2, crest: null, w: 24, ty }));
      o.push({ ...o[0] });
      lines.push(
        new Line(o, l.id + i, l.id, { kind: 'lake', closed: true, lake: l.id, inner: i > 0, dams: l.causeways || [] }),
      );
    });
  }

  // ---- where other water opens a bank
  const coast = rv.coast || [],
    x0 = coast[0]?.[0] ?? 0,
    x1 = coast[coast.length - 1]?.[0] ?? 0,
    ring = coast.length > 2 ? [...coast, [x1, 60000], [x0, 60000]] : null,
    isl = (rv.islands || []).filter((q) => q.poly?.length > 2).map((q) => ({ p: q.poly, b: bbox(q.poly) }));
  const inSea = (x, z) =>
    ring &&
    inPoly(ring, x, z) &&
    !isl.some(({ p, b }) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && inPoly(p, x, z));
  for (const l of lines) {
    const dams = (l.dams || []).map((k) => lotCorners(k.x, k.z, k.yaw, k.w, k.len + 12)),
      P = l.P,
      near = (l.kind !== 'sea' && l.kind !== 'lake') || dams.length || l.id === 'coast';
    if (!near) continue;
    const tidal = (s) => l.kind !== 'sea' && l.kind !== 'lake' && l.at(s).lv < 0.35;
    const open = (s) => {
      const q = l.at(s);
      for (const d of dams) if (inside4(d, q.x, q.z)) return true;
      if (l.kind === 'lake') return false;
      let w = false;
      G.query(q.x, q.z, q.x, q.z, (o) => {
        if (
          o.id !== l.group &&
          q.x >= o.b.x0 &&
          q.x <= o.b.x1 &&
          q.z >= o.b.z0 &&
          q.z <= o.b.z1 &&
          inside4(o.q, q.x, q.z)
        ) {
          w = true;
          return true;
        }
      });
      return w || (tidal(s) && inSea(q.x, q.z));
    };
    let was = false,
      from = 0;
    const root = (a, b, v) => {
      for (let i = 0; i < 12; i++) {
        const m = (a + b) / 2;
        if (open(m) === v) a = m;
        else b = m;
      }
      return (a + b) / 2;
    };
    for (let i = 0; i + 1 < P.length; i++) {
      const a = P[i],
        b = P[i + 1];
      if (!hit(Math.min(a.x, b.x), Math.min(a.z, b.z), Math.max(a.x, b.x), Math.max(a.z, b.z))) {
        if (was) {
          l.cuts.push([from, a.s]);
          was = false;
        }
        continue;
      }
      const m = Math.max(1, Math.ceil((b.s - a.s) / 1.5));
      for (let k = 0; k <= m; k++) {
        const s = lerp(a.s, b.s, k / m),
          v = open(s);
        if (v !== was) {
          const r = s > 0 ? root(Math.max(0, s - 1.6), s, was) : 0;
          if (v) from = r;
          else l.cuts.push([from, r]);
          was = v;
        }
      }
    }
    if (was) l.cuts.push([from, l.L + 1]);
  }
  return {
    lines,
    water: G,
    inSea,
    inWater: (x, z, not) => {
      let w = null;
      G.query(x, z, x, z, (o) => {
        if (o.id !== not && inside4(o.q, x, z)) {
          w = o.id;
          return true;
        }
      });
      return w || (inSea(x, z) ? 'sea' : null);
    },
  };
}
