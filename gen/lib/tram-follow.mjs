// Tram tracks lie in the street: after the last word on heights (stage 50) every tram line takes the height of the street it runs in, with a point wherever the street has one.
import { SpatialGrid } from '../../core/geo.js';
/** Changes the tram lines of rail (rail.json) in place. Returns { lines, points, most: largest change in metres }. */
export function followStreets(g, rail) {
  const G = new SpatialGrid(40);
  let n = 0,
    most = 0,
    lines = 0;
  for (const e of g.edges) {
    if (e.dead || !e.x?.tram) continue;
    for (let i = 1; i < e.pts.length; i++) {
      const a = e.pts[i - 1],
        b = e.pts[i];
      G.insert({ a, b }, Math.min(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[0], b[0]), Math.max(a[2], b[2]));
    }
  }
  /** Height of the street at a place, or null when there is no tram street within 6 m. */ const at = (x, z) => {
    let d = 6,
      y = null;
    G.query(x - 6, z - 6, x + 6, z + 6, ({ a, b }) => {
      const dx = b[0] - a[0],
        dz = b[2] - a[2],
        t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1))),
        q = Math.hypot(a[0] + dx * t - x, a[2] + dz * t - z);
      if (q < d) {
        d = q;
        y = a[1] + (b[1] - a[1]) * t;
      }
    });
    return y;
  };
  for (const l of rail.lines) {
    if (l.kind !== 'tram') continue;
    lines++;
    const P = [],
      St = [],
      old = l.pts,
      S = [0],
      to = [0];
    for (let i = 1; i < old.length; i++)
      S.push(S[i - 1] + Math.hypot(old[i][0] - old[i - 1][0], old[i][2] - old[i - 1][2]));
    const put = (x, y0, z, st) => {
      const y = at(x, z) ?? y0;
      most = Math.max(most, Math.abs(y - y0));
      if (P.length) St.push(st);
      P.push([+x.toFixed(2), +y.toFixed(3), +z.toFixed(2)]);
      n++;
    };
    put(old[0][0], old[0][1], old[0][2]);
    for (let i = 1; i < old.length; i++) {
      const a = old[i - 1],
        b = old[i],
        L = S[i] - S[i - 1],
        cut = new Set();
      for (let s = 6; s < L - 3; s += 6) cut.add(s);
      G.query(
        Math.min(a[0], b[0]) - 3,
        Math.min(a[2], b[2]) - 3,
        Math.max(a[0], b[0]) + 3,
        Math.max(a[2], b[2]) + 3,
        ({ a: u, b: v }) => {
          for (const q of [u, v]) {
            const s = ((q[0] - a[0]) * (b[0] - a[0]) + (q[2] - a[2]) * (b[2] - a[2])) / (L || 1);
            if (
              s > 0.8 &&
              s < L - 0.8 &&
              Math.abs((q[0] - a[0]) * (b[2] - a[2]) - (q[2] - a[2]) * (b[0] - a[0])) / (L || 1) < 3
            )
              cut.add(s);
          }
        },
      );
      let last = 0;
      for (const s of [...cut].sort((p, q) => p - q)) {
        if (s - last < 0.8) continue;
        last = s;
        const t = s / L;
        put(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, l.st[i - 1]);
      }
      put(b[0], b[1], b[2], l.st[i - 1]);
      to.push(P.length - 1);
    }
    if (l.cuts) l.cuts = l.cuts.map((i) => to[i]);
    l.pts = P;
    l.st = typeof l.st === 'string' ? St.join('') : St;
    for (const s of l.stations || []) {
      const y = at(s.x, s.z);
      if (y !== null) s.y = +y.toFixed(3);
      if (s.idx !== undefined) {
        let b = 0;
        P.forEach((p, i) => {
          if (Math.hypot(p[0] - s.x, p[2] - s.z) < Math.hypot(P[b][0] - s.x, P[b][2] - s.z)) b = i;
        });
        s.idx = b;
      }
    }
  }
  return { lines, points: n, most: +most.toFixed(2) };
}
const r2 = (v) => Math.round(v * 100) / 100;
/** Pieces of all lines for the tiles (extras `rail`): the parts between two cuts with one point more on both sides. */
export function railPieces(lines) {
  const pc = [];
  for (const l of lines) {
    const c = [...l.cuts, l.pts.length - 1];
    for (let k = 0; k < c.length - 1; k++) {
      const i = c[k],
        j = c[k + 1],
        a = l.pts[(i + j - 1) >> 1],
        b = l.pts[((i + j - 1) >> 1) + 1];
      pc.push({
        x: r2((a[0] + b[0]) / 2),
        z: r2((a[2] + b[2]) / 2),
        line: l.id,
        kind: l.kind,
        tracks: l.tracks,
        st: l.st[i],
        i0: i,
        p: l.pts.slice(Math.max(0, i - 1), Math.min(l.pts.length, j + 2)),
        pre: i > 0 ? 1 : 0,
        post: j < l.pts.length - 1 ? 1 : 0,
      });
    }
  }
  return pc;
}
