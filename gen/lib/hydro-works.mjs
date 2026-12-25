// What people built into the water, and the gravel the rivers leave: weirs, gates, pump stations, locks, stepping stones, jetties, bars.
import { Rng, hashStr } from '../../core/rng.js';
import { clamp } from '../../core/noise.js';
import { bbox, orient } from '../../core/geo.js';
const yawOf = (dx, dz) => +Math.atan2(dx, dz).toFixed(4),
  f2 = (v) => +v.toFixed(2);
/** Direction of flow at point i. */
export const dirAt = (p, i) => {
  const a = p[Math.max(0, i - 1)],
    b = p[Math.min(p.length - 1, i + 1)],
    l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return [(b.x - a.x) / l, (b.z - a.z) / l];
};
export const arcs = (p) => {
  const s = [0];
  for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z));
  return s;
};

/** [{ kind, x, z, yaw, w, h, level, level2, river, ... }]. yaw = direction of flow (jetty: from the bank out into the water), w across the water, h height of the drop (gates and
 *  pump stations: height of the building above the crest, jetty and lock: `len` along yaw). kinds: weir, drop (step in a trench), sabo (dam in a mountain stream), fall, floodgate, pump, lock, stones, jetty */
export function structures(rivers) {
  const out = [],
    free = (x, z, d) => out.every((q) => Math.hypot(q.x - x, q.z - z) > d);
  for (const r of rivers)
    for (const w of r.works) {
      if (w.kind === 'dam') continue;
      const near = r.pts.reduce(
          (b, p, i) => {
            const d = Math.hypot(p.x - w.x, p.z - w.z);
            return d < b.d ? { d, i } : b;
          },
          { d: 1e9, i: 0 },
        ).i,
        p = r.pts[near],
        q = { ...w, w: p.w, bed: p.bed, crestL: p.crestL, crestR: p.crestR };
      if (w.kind === 'gate') out.push({ ...q, kind: 'floodgate', drop: q.h, h: 9 });
      else if (w.kind === 'lock') out.push({ ...q, drop: q.h, h: 7, len: 46 });
      else out.push(q);
    }
  const mouth = (r, i, h) => {
    const p = r.pts[i],
      [dx, dz] = dirAt(r.pts, i);
    if (!free(p.x, p.z, 60)) return;
    out.push({
      kind: 'floodgate',
      x: p.x,
      z: p.z,
      yaw: yawOf(dx, dz),
      w: p.w,
      h,
      drop: 0,
      level: p.level,
      level2: p.level,
      river: r.id,
      bed: p.bed,
      crestL: p.crestL,
      crestR: p.crestR,
    });
  };
  for (const r of rivers) {
    // tidal brooks and the sea ends of the canals close their mouths against storm surges
    const p = r.pts,
      s = arcs(p),
      E = s[s.length - 1],
      end = p[p.length - 1],
      to = rivers.find((q) => q.id === r.joins);
    if (r.arm || r.kind === 'river' || end.level > 0.7 || (to && to.kind === 'canal')) continue;
    const back = to
      ? to.pts.reduce(
          (b, q) => {
            const d = Math.hypot(q.x - end.x, q.z - end.z);
            return d < b.d ? { d, w: q.w } : b;
          },
          { d: 1e9, w: 0 },
        ).w /
          2 +
        46
      : 150;
    mouth(
      r,
      s.findIndex((v) => v >= E - back),
      to ? 9 : 12,
    );
  }
  for (const g of out.filter((q) => q.kind === 'floodgate' || q.kind === 'lock')) {
    const r = rivers.find((q) => q.id === g.river);
    if (r.kind === 'canal' && g.w > 40) continue;
    const s = hashStr(g.river + g.kind) & 1 ? 1 : -1,
      d = g.w / 2 + 19,
      X = Math.cos(g.yaw) * s,
      Z = -Math.sin(g.yaw) * s;
    out.push({
      kind: 'pump',
      x: f2(g.x + X * d),
      z: f2(g.z + Z * d),
      yaw: g.yaw,
      w: 22,
      len: 16,
      h: 9,
      level: g.level,
      level2: g.level2,
      river: g.river,
      side: s > 0 ? 'L' : 'R',
    });
  }
  for (const r of rivers) {
    if (r.arm) continue;
    const p = r.pts,
      s = arcs(p),
      rng = new Rng(hashStr(r.id + 'works'));
    let t = rng.f(300, 900),
      side = 1;
    for (let i = 2; i < p.length - 2; i++) {
      if (s[i] < t || p[i].lake) continue;
      const q = p[i],
        [dx, dz] = dirAt(p, i),
        clear = free(q.x, q.z, 90 + q.w);
      if ((q.cs === 'levee' || q.cs === 'valley') && q.w > 11 && q.w < 48 && q.level > 1.2) {
        if (clear)
          out.push({
            kind: 'stones',
            x: q.x,
            z: q.z,
            yaw: yawOf(dx, dz),
            w: q.w,
            h: 0.4,
            level: q.level,
            level2: q.level,
            river: r.id,
          });
        t = s[i] + rng.f(1300, 2600);
      } else if (
        (q.cs === 'wall' || q.cs === 'mouth' || r.kind === 'canal' || (q.cs === 'levee' && q.w > 120)) &&
        q.level < 2.5
      ) {
        side = -side;
        const X = dz * side,
          Z = -dx * side,
          big = r.kind !== 'canal';
        if (clear)
          out.push({
            kind: 'jetty',
            x: f2(q.x + (X * q.w) / 2),
            z: f2(q.z + (Z * q.w) / 2),
            yaw: yawOf(-X, -Z),
            w: big ? 5 : 2.5,
            len: big ? 22 : clamp(q.w * 0.18, 4, 9),
            h: 1.2,
            level: q.level,
            level2: q.level,
            river: r.id,
            side: side > 0 ? 'L' : 'R',
          });
        t = s[i] + (big ? rng.f(700, 1300) : rng.f(260, 620));
      } else t = s[i] + 120;
    }
  }
  return out;
}
/** Gravel bars on the inner side of the bends: [{ river, x, z, poly }], outline from the water's edge up the flat bank. */
export function bars(rivers) {
  const out = [];
  for (const r of rivers) {
    if (r.kind === 'canal' || r.arm) continue;
    const p = r.pts;
    for (const [sd, sg] of [
      ['L', 1],
      ['R', -1],
    ]) {
      let run = [];
      const flush = () => {
        if (run.length > 3) {
          const m = run.length,
            inn = [],
            far = [];
          run.forEach((i, k) => {
            const q = p[i],
              [dx, dz] = dirAt(p, i),
              e = Math.sin((Math.PI * (k + 0.15)) / (m - 0.7)),
              w = clamp(e, 0, 1) * Math.min(q['fl' + sd] * 0.55, q.w * 0.75, 60);
            inn.push([q.x + dz * sg * (q.w / 2 - 1.5), q.z - dx * sg * (q.w / 2 - 1.5)]);
            far.push([q.x + dz * sg * (q.w / 2 + 1 + w), q.z - dx * sg * (q.w / 2 + 1 + w)]);
          });
          const poly = orient([...inn, ...far.reverse()]).map((q) => [f2(q[0]), f2(q[1])]),
            b = bbox(poly);
          out.push({ river: r.id, x: f2((b.x0 + b.x1) / 2), z: f2((b.z0 + b.z1) / 2), poly });
        }
        run = [];
      };
      for (let i = 0; i < p.length; i++) {
        const q = p[i],
          ok =
            !q.lake &&
            (q.cs === 'valley' || q.cs === 'fan' || (q.cs === 'levee' && q.level > 3)) &&
            q['fl' + sd] / (q.flL + q.flR + 1) > 0.6;
        if (ok) run.push(i);
        else flush();
        if (run.length > 30) flush();
      }
      flush();
    }
  }
  return out;
}
