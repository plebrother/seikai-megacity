// Dead ends of streets that reach into another way (ramp, motorway, trench or bridge of a main road, another street, track bed, the piers of a low railway viaduct): the street
// ends in front of it. Works on the solved heights (stage 50), so ramps count exactly where they are too low to pass below them. Junctions and their trims stay as they are.
import { ROADS as R } from '../../core/constants.js';
import { SpatialGrid, closestOnLine } from '../../core/geo.js';
const FREE = 5.6 /* surface to surface: less than this and one way stands in the other */,
  MOST = 18,
  STEP = 0.25,
  REST = 4;
export function clearEnds(g, rail) {
  const E = g.edges,
    N = g.nodes,
    G = new SpatialGrid(40),
    side = (e) => Math.max(e.swL, e.swR),
    half = (e) => e.w / 2 + side(e);
  const add = (id, a, b, h, y0, y1, up) =>
    G.insert(
      { id, a, b, h, y0, y1, up },
      Math.min(a[0], b[0]) - h,
      Math.min(a[1], b[1]) - h,
      Math.max(a[0], b[0]) + h,
      Math.max(a[1], b[1]) + h,
    );
  for (const e of E) {
    if (e.dead) continue;
    const fast = e.cls < R.TRUNK || e.lvl !== 0 || e.st !== 'G',
      h = half(e) + (fast ? 0.75 : 0.3);
    for (let i = 1; i < e.pts.length; i++) {
      const p = e.pts[i - 1],
        q = e.pts[i];
      add(e.id, [p[0], p[2]], [q[0], q[2]], h, p[1], q[1], FREE);
    }
  }
  for (const l of rail?.lines || []) {
    if (l.kind === 'tram' || l.kind === 'tram_old') continue;
    for (let i = 1; i < l.pts.length; i++) {
      const st = l.st[i - 1],
        p = l.pts[i - 1],
        q = l.pts[i];
      if (st !== 'T')
        add(
          -1,
          [p[0], p[2]],
          [q[0], q[2]],
          ((l.tracks || 1) * 4.4) / 2 + (st === 'V' ? 0.6 : 1.4),
          p[1],
          q[1],
          st === 'V' ? 14 : FREE,
        );
    }
  }
  let last = 0;
  const n = { cut: 0, turn: 0, left: 0, m: 0 },
    at = [];
  for (const q of N) {
    if (q.edges.length !== 1) continue;
    const e = E[q.edges[0]];
    if (e.dead || e.lvl || e.st !== 'G' || !(e.dist > 0) || e.x?.lc || e.x?.foot || e.cls < R.TRUNK) continue;
    const st = e.a === q.id,
      p = st ? e.pts : e.pts.slice().reverse(),
      S = [0];
    for (let i = 1; i < p.length; i++) S.push(S[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]));
    const L = S[S.length - 1],
      far = Math.min(MOST, L - (st ? e.tb : e.ta) - REST),
      h = half(e),
      foot = e.cls === R.PEDESTRIAN || e.cls === R.STAIR; /* these lead to stations */
    const other = N[st ? e.b : e.a],
      own = new Set(other.edges),
      at0 = (s) => {
        let i = 1;
        while (i < p.length - 1 && S[i] < s) i++;
        const l = S[i] - S[i - 1] || 1,
          t = (s - S[i - 1]) / l;
        return {
          i,
          x: p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t,
          y: p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t,
          z: p[i - 1][2] + (p[i][2] - p[i - 1][2]) * t,
          ux: (p[i][0] - p[i - 1][0]) / l,
          uz: (p[i][2] - p[i - 1][2]) / l,
        };
      };
    const hits = (x, y, z, r) => {
      let hit = false;
      G.query(x - r, z - r, x + r, z + r, (t) => {
        if (hit || own.has(t.id)) return;
        if (t.id < 0 && foot) return;
        const c = closestOnLine([t.a, t.b], x, z);
        if (c.d >= t.h + r) return;
        const v = t.y0 + (t.y1 - t.y0) * (c.t ?? 0.5) - y;
        if (v < t.up && v > -FREE) {
          hit = true;
          last = t.id;
        }
      });
      return hit;
    };
    const bad = (s) => {
      const c = at0(s);
      for (const w of [-1, -0.5, 0, 0.5, 1]) if (hits(c.x + c.uz * h * w, c.y, c.z - c.ux * h * w, 0)) return true;
      return false;
    };
    if (q.turn) {
      if (!hits(q.x, q.y, q.z, q.turn + side(e) - 0.4)) continue;
      /* no room for the turning place after all */ q.turn = 0;
      if (st) e.ta = 0;
      else e.tb = 0;
      if (e.x) {
        const { turn, na, nb, ...x } = e.x;
        void turn;
        if (na && !st) x.na = na;
        if (nb && st) x.nb = nb;
        if (other.turn) x.turn = 1;
        e.x = Object.keys(x).length ? x : null;
      }
      n.turn++;
    }
    if (!bad(0)) continue;
    const why =
      last < 0 ? 'rail' : E[last].cls < R.TRUNK ? 'ramp' : E[last].lvl || E[last].st !== 'G' ? 'deck' : 'road';
    let s = STEP;
    while (s <= far && bad(s)) s += STEP;
    if (s > far) {
      n.left++;
      at.push(`${q.x.toFixed(0)},${q.z.toFixed(0)} ${why}`);
      continue;
    }
    const c = at0(s),
      o = [[c.x, c.y, c.z], ...p.slice(c.i).filter((_, k) => S[c.i + k] > s + 0.05)];
    e.pts = st ? o : o.reverse();
    q.x = c.x;
    q.y = c.y;
    q.z = c.z;
    n.cut++;
    n.m += s;
    n[why] = (n[why] || 0) + 1;
  }
  return { ...n, m: Math.round(n.m), at: at.slice(0, 12) };
}
