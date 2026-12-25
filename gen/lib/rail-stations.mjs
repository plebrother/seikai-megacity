// Stations: rank, platforms, level, transfers and exits. Exits lie on sidewalks of main roads; small stations without a main road get their exits on the square beside the platforms.
import { ROADS as R } from '../../core/constants.js';
import { SpatialGrid } from '../../core/geo.js';
import { platforms } from '../../src/layers/rail-geom.js';
const hyp = Math.hypot,
  r1 = (v) => +v.toFixed(1),
  clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const EXITS = { 1: [2, 2], 2: [2, 4], 3: [4, 7], 4: [8, 13], 5: [16, 30] }; // number of exits per rank, all lines of a hub together
const HALL = 8; // metres per level: ground concourse, +8, +16; metro -10, -20, -30
/** Importance 1 (stop) to 5 (main hub) from the lines that meet and the density around. */
export function rankOf(kinds, dens) {
  const w = {
      hsr: 2,
      loop: 1.6,
      main: 1.1,
      metro: 0.8,
      private: 0.8,
      monorail: 0.5,
      tram: 0.2,
      mountain: 0.4,
      funicular: 0.3,
      freight: 0,
    },
    s = kinds.reduce((a, k) => a + (w[k] ?? 0.5), 0);
  return s >= 4 ? 5 : s >= 2.6 ? 4 : s >= 1.5 || (s >= 0.8 && dens > 0.62) ? 3 : s >= 0.7 ? 2 : 1;
}
/** Exits of all stations. sta: [{ q (record of rail.json), l (line) }], g: main roads after crossRoads(), lines: solved lines, blocked(x, z): water, pads, yards. */
export function addExits(sta, g, lines, blocked) {
  const G = new SpatialGrid(120),
    T = new SpatialGrid(100);
  for (const e of g.edges) {
    if (e.dead || e.lvl !== 0 || e.st !== 'G' || e.cls < R.TRUNK || !(e.swL > 1.8 && e.swR > 1.8)) continue;
    let s = 0,
      L = 0;
    for (let i = 1; i < e.pts.length; i++) L += hyp(e.pts[i][0] - e.pts[i - 1][0], e.pts[i][2] - e.pts[i - 1][2]);
    for (let i = 1; i < e.pts.length; i++) {
      const a = e.pts[i - 1],
        b = e.pts[i],
        l = hyp(b[0] - a[0], b[2] - a[2]);
      G.insert(
        { e, a, b, s, l, L },
        Math.min(a[0], b[0]),
        Math.min(a[2], b[2]),
        Math.max(a[0], b[0]),
        Math.max(a[2], b[2]),
      );
      s += l;
    }
  }
  for (const l of lines) {
    if (l.kind === 'metro' || l.kind === 'tram') continue;
    for (let i = 5; i < l.P.length; i += 5) {
      if (l.st5[i - 1] === 'T') continue;
      const a = l.P[i - 5],
        b = l.P[i],
        h = Math.max(l.hw[i], l.hw[i - 5]);
      T.insert(
        { a, b, h },
        Math.min(a[0], b[0]) - h,
        Math.min(a[1], b[1]) - h,
        Math.max(a[0], b[0]) + h,
        Math.max(a[1], b[1]) + h,
      );
    }
  }
  const onTrack = (x, z, m) =>
    T.query(x - m, z - m, x + m, z + m, ({ a, b, h }) => {
      const dx = b[0] - a[0],
        dz = b[1] - a[1],
        t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      return hyp(x - a[0] - dx * t, z - a[1] - dz * t) < h + m;
    });
  const hubs = new Map();
  for (const s of sta) {
    if (s.l.kind === 'tram' || s.l.kind === 'freight') {
      s.q.exits = [];
      continue;
    }
    if (!hubs.has(s.q.name)) hubs.set(s.q.name, []);
    hubs.get(s.q.name).push(s);
  }
  const taken = new SpatialGrid(60);
  for (const [, list] of [...hubs].sort((a, b) => b[1][0].q.rank - a[1][0].q.rank || (a[0] < b[0] ? -1 : 1))) {
    const rank = list[0].q.rank,
      [lo, hi] = EXITS[rank],
      want = clamp(Math.round(lo + (list.length - 1) * (rank > 3 ? 3 : 1) + (list[0].q.dens || 0) * 2), lo, hi),
      C = [],
      reach = [0, 150, 180, 210, 240, 270][rank],
      cx = list.reduce((s, v) => s + v.q.x, 0) / list.length,
      cz = list.reduce((s, v) => s + v.q.z, 0) / list.length;
    for (const { q } of list) {
      const dx = Math.sin(q.yaw),
        dz = Math.cos(q.yaw),
        h = q.len / 2,
        r = reach + h;
      q.exits = [];
      G.query(q.x - r, q.z - r, q.x + r, q.z + r, (t) => {
        const { e, a, b, l } = t,
          ux = (b[0] - a[0]) / (l || 1),
          uz = (b[2] - a[2]) / (l || 1);
        for (let v = (12 - (t.s % 12)) % 12; v < l; v += 12) {
          const s = t.s + v;
          if (s < 26 || s > t.L - 26) continue;
          for (const sd of [1, -1]) {
            const sw = sd > 0 ? e.swL : e.swR,
              o = sd * (e.w / 2 + sw - 1.2),
              x = a[0] + ux * v + uz * o,
              z = a[2] + uz * v - ux * o,
              u = clamp((x - q.x) * dx + (z - q.z) * dz, -h, h),
              d = hyp(x - q.x - dx * u, z - q.z - dz * u);
            if (d > reach) continue;
            C.push({
              x,
              z,
              ux,
              uz,
              q,
              d,
              c: d + Math.abs(u) * 0.12 + (sw < 2.4 ? 14 : 0),
              y: a[1] + (b[1] - a[1]) * (v / (l || 1)),
            });
          }
        }
      });
    }
    C.sort((a, b) => a.c - b.c || a.x - b.x);
    const got = [],
      free = (x, z, m) => !taken.query(x - m, z - m, x + m, z + m, (p) => hyp(p.x - x, p.z - z) < m),
      put = (x, z, yaw, q, sq) => {
        const p = { x: r1(x), z: r1(z), yaw: +yaw.toFixed(3) };
        if (sq) p.sq = 1;
        got.push({ p, q });
        taken.insert({ x, z }, x, z, x, z);
      };
    for (const gap of [46, 30])
      for (const c of C) {
        if (got.length >= want) break;
        if (!free(c.x, c.z, gap) || blocked(c.x, c.z) || onTrack(c.x, c.z, 2.5)) continue;
        const s = Math.sign(c.ux * (c.x - cx) + c.uz * (c.z - cz)) || 1;
        put(c.x, c.z, Math.atan2(c.ux * s, c.uz * s), c.q);
      }
    // squares on both sides of the platforms where the main roads offer too little
    const min = Math.min(want, rank > 3 ? 6 : rank === 3 ? 3 : 2);
    for (const { q } of list)
      for (const u of [0, 0.36, -0.36, 0.62, -0.62])
        for (const sd of [1, -1]) {
          if (got.length >= min) break;
          const dx = Math.sin(q.yaw),
            dz = Math.cos(q.yaw);
          for (const off of [
            q.kind === 'under' ? 13 : q.width / 2 + 9,
            q.width / 2 + 20,
            q.width / 2 + 34,
            q.width / 2 + 50,
          ]) {
            const x = q.x + dx * u * q.len + dz * sd * off,
              z = q.z + dz * u * q.len - dx * sd * off;
            if (blocked(x, z) || onTrack(x, z, 2) || !free(x, z, 16)) continue;
            put(x, z, Math.atan2(dz * sd, -dx * sd), q, 1);
            break;
          }
        }
    // names: compass points for stations above ground, letters per side and numbers for metro stations
    const side = (x, z) => {
        const a = Math.atan2(x - cx, cz - z),
          k = Math.round(a / (Math.PI / 2));
        return ['北', '东', '南', '西'][(k + 4) % 4];
      },
      cnt = {},
      under = list.every((s) => s.q.kind === 'under');
    got.sort((a, b) => Math.atan2(a.p.x - cx, cz - a.p.z) - Math.atan2(b.p.x - cx, cz - b.p.z));
    for (const { p, q } of got) {
      const c = side(p.x, p.z);
      if (under || (q.kind === 'under' && got.length > 6)) {
        const L = { 北: 'A', 东: 'B', 南: 'C', 西: 'D' }[c];
        cnt[L] = (cnt[L] || 0) + 1;
        p.name = L + cnt[L];
      } else {
        cnt[c] = (cnt[c] || 0) + 1;
        p.name = cnt[c] === 1 ? c + '口' : c + cnt[c] + '口';
      }
      q.exits.push(p);
    }
  }
}
/** The fields of a station that follow from its line: platforms, level (0 ground, 1 = +8, 2 = +16, -1 = -10, -2 = -20, -3 = -30), kind. */
export function describe(q, l, ground) {
  const h = q.y - ground,
    pl = platforms(l.kind, l.tracks, q);
  q.kind = l.kind === 'metro' || h < -6 ? 'under' : h > 2.6 ? 'elevated' : 'ground';
  q.level =
    q.kind === 'under'
      ? -Math.max(1, Math.round(-h / 10))
      : q.kind === 'ground'
        ? 0
        : Math.max(1, Math.round(h / HALL));
  q.h = r1(h);
  q.platforms = {
    type: q.platform,
    n: pl.length,
    len: q.len,
    w: pl.length ? r1(Math.min(...pl.map((p) => p.hi - p.lo))) : 0,
  };
  return q;
}
