// Worker part of verify/checks/people.mjs. 'links': the walking network of a block of tiles against roads, junctions and buildings, 'sim': the crowd of one place, judged by the positions of the people.
// Taken from the runtime is only what is under test: the links (src/systems/pedestrians-nav.js) and the crowd (pedestrians-sim.js). Roads, lots and lights are looked up in the tiles.
import fs from 'node:fs';
import path from 'node:path';
import { TILE, TILES, ROADS as R, ROAD_LIST } from '../../core/constants.js';
import { junctionLayout } from '../../core/junction.js';
import { signalPlan, walkState } from '../../core/signals.js';
import { parseTile } from '../../src/engine/build.js';
import { NavBuilder, KIND, at } from '../../src/systems/pedestrians-nav.js';
import { Crowd, ST } from '../../src/systems/pedestrians-sim.js';

const { hypot, abs, min, max, floor } = Math,
  T = (v) => floor((v + 24000) / TILE),
  NAMES = Object.keys(KIND);
const cache = new Map();
function tile(dir, i, j) {
  if (i < 0 || j < 0 || i >= TILES || j >= TILES) return null;
  const k = j * 96 + i;
  if (cache.has(k)) return cache.get(k);
  const f = path.join(dir, `${i}_${j}.skt`);
  let t = null;
  if (fs.existsSync(f)) {
    const b = fs.readFileSync(f);
    t = parseTile(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  }
  cache.set(k, t);
  if (cache.size > 90) cache.delete(cache.keys().next().value);
  return t;
}
const around = (dir, i, j) => {
  const o = [];
  for (let b = -1; b < 2; b++)
    for (let a = -1; a < 2; a++) {
      const t = tile(dir, i + a, j + b);
      if (t) o.push(t);
    }
  return o;
};

/** What stands where: carriageways (with cars), areas of junctions, lots with a building. Cells of 20 m. */
export class Ground {
  constructor(tiles) {
    this.g = new Map();
    this.nodes = new Map();
    const E = new Map(),
      put = (x0, z0, x1, z1, o) => {
        for (let j = floor(z0 / 20); j <= floor(z1 / 20); j++)
          for (let i = floor(x0 / 20); i <= floor(x1 / 20); i++) {
            const k = i * 8192 + j;
            let l = this.g.get(k);
            if (!l) this.g.set(k, (l = []));
            l.push(o);
          }
      };
    for (const t of tiles)
      for (const e of t.meta.edges) {
        if (E.has(e.id)) continue;
        E.set(e.id, e);
        if (!(e.lf || e.lb) || !(ROAD_LIST[e.cls].lw > 0) || e.cls === R.PEDESTRIAN || e.cls === R.STAIR) continue;
        const small = !(e.swL >= 1.2) || !(e.swR >= 1.2);
        let L = 0;
        for (let i = 1; i < e.p.length; i++) L += hypot(e.p[i][0] - e.p[i - 1][0], e.p[i][2] - e.p[i - 1][2]);
        let s = 0;
        for (let i = 1; i < e.p.length; i++) {
          const a = e.p[i - 1],
            b = e.p[i],
            l = hypot(b[0] - a[0], b[2] - a[2]);
          if (l < 0.01) continue;
          const h = e.w / 2;
          put(min(a[0], b[0]) - h, min(a[2], b[2]) - h, max(a[0], b[0]) + h, max(a[2], b[2]) + h, {
            t: 0,
            a,
            b,
            l,
            h,
            s,
            L,
            e,
            small,
          });
          s += l;
        }
      }
    for (const t of tiles)
      for (const n of t.meta.nodes) {
        this.nodes.set(n.id, n);
        const C = n.arms.filter((a) => (a.li || a.lo) && a.cls !== R.PEDESTRIAN && a.cls !== R.STAIR);
        if (
          !n.poly ||
          n.poly.length < 3 ||
          !C.length ||
          (C.length === 1 && n.arms.length > 1 && !(C[0].swL >= 1.2 && C[0].swR >= 1.2))
        )
          continue;
        /* the end of a street that goes on as footpath or stairs: a shared place */ const X = n.poly.map((p) => p[0]),
          Z = n.poly.map((p) => p[1]),
          q = { t: 1, n, g: n.poly };
        put(min(...X), min(...Z), max(...X), max(...Z), q);
      }
    for (const t of tiles) {
      const F = t.A.b_f32 || [];
      for (let o = 0; o + 8 < F.length; o += 9) {
        const w = F[o + 4] / 2,
          d = F[o + 5] / 2,
          r = hypot(w, d);
        put(F[o] - r, F[o + 2] - r, F[o] + r, F[o + 2] + r, {
          t: 2,
          x: F[o],
          y: F[o + 1],
          z: F[o + 2],
          c: Math.cos(F[o + 3]),
          s: Math.sin(F[o + 3]),
          w,
          d,
          h: F[o + 6],
          drop: F[o + 7],
        });
      }
    }
  }
  /** Metres that a point lies inside a carriageway (0 = beside), with the road; people on small streets without sidewalk belong to its edge. */
  road(x, y, z, skipNode) {
    const l = this.g.get(floor(x / 20) * 8192 + floor(z / 20));
    let m = 0,
      who = null;
    if (l)
      for (const q of l) {
        if (q.t === 0) {
          const { a, b } = q,
            ux = (b[0] - a[0]) / q.l,
            uz = (b[2] - a[2]) / q.l,
            u = (x - a[0]) * ux + (z - a[2]) * uz;
          if (u < 0 || u > q.l) continue;
          const s = q.s + u;
          if (
            s < (q.e.ta || 0) ||
            s > q.L - (q.e.tb || 0) ||
            (q.small && ((s < 3 && !(q.e.ta > 0.6)) || (s > q.L - 3 && !(q.e.tb > 0.6))))
          )
            continue;
          const ry = a[1] + ((b[1] - a[1]) * u) / q.l;
          if (abs(ry - y) > 1.2) continue;
          const v = (x - a[0]) * uz - (z - a[2]) * ux /* + = left */,
            d = q.h - abs(v),
            sw = v > 0 ? q.e.swL : q.e.swR,
            over = sw >= 1.2 ? d : d - 1.15;
          if (over > m) {
            m = over;
            who = q;
          }
        } else if (q.t === 1) {
          if (q.n.id === skipNode || abs(q.n.y - y) > 1.2) continue;
          const d = mouth(q.n, x, z) ? 0 : depth(q.g, x, z);
          if (d > m) {
            const bare = q.n.arms.some((a) => !(a.swL >= 1.2) || !(a.swR >= 1.2));
            const over = bare ? d - 1.3 : d;
            if (over > m) {
              m = over;
              who = q;
            }
          }
        }
      }
    return m > 0 ? [m, who] : null;
  }
  /** Metres that a point lies inside a building. */
  wall(x, y, z) {
    const l = this.g.get(floor(x / 20) * 8192 + floor(z / 20));
    let m = 0;
    if (l)
      for (const q of l)
        if (q.t === 2) {
          if (y > q.y + q.h || y < q.y - 2.5) continue;
          const dx = x - q.x,
            dz = z - q.z,
            d = min(q.w - abs(dx * q.c - dz * q.s), q.d - abs(dx * q.s + dz * q.c));
          if (d > m) m = d;
        }
    return m;
  }
}
/** The area of a junction reaches into streets without cars too: is the point there, beside every road with cars? */
function mouth(n, x, z) {
  let foot = false;
  for (const a of n.arms) {
    const s = (x - n.x) * a.dx + (z - n.z) * a.dz,
      q = abs((x - n.x) * a.dz - (z - n.z) * a.dx),
      on = s > -a.w / 2 && q < a.w / 2;
    if (a.cls === R.PEDESTRIAN || a.cls === R.STAIR || !(ROAD_LIST[a.cls].lw > 0)) foot ||= s > 0 && q < a.w / 2 + 3.5;
    else if (on) return false;
  }
  return foot;
}
/** Depth of a point inside a polygon, 0 outside. */
function depth(g, x, z) {
  let inn = false,
    m = 1e18;
  for (let i = 0, j = g.length - 1; i < g.length; j = i++) {
    const a = g[i],
      b = g[j];
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) inn = !inn;
    const ex = b[0] - a[0],
      ez = b[1] - a[1],
      t = max(0, min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1)));
    m = min(m, (a[0] + ex * t - x) ** 2 + (a[1] + ez * t - z) ** 2);
  }
  return inn ? Math.sqrt(m) : 0;
}

export async function job(o, sh) {
  return o.kind === 'links' ? links(o, sh) : simulate(o, sh);
}

// ---------------------------------------------------------------- the walking network
export function links({ i0, j0, n, damage }, { data }) {
  const dir = path.join(data, 'tiles'),
    nav = new NavBuilder(),
    bad = [],
    m = { tiles: 0, links: 0, km: 0, crossings: 0, withSignals: 0 },
    kinds = {},
    F = new Map(),
    fail = (what, at, value, limit) => {
      const q = F.get(what) || [];
      if (!q.length) F.set(what, q);
      q.push([value, at, limit]);
    };
  for (let j = j0; j < j0 + n; j++)
    for (let i = i0; i < i0 + n; i++) {
      const t = tile(dir, i, j);
      if (!t) continue;
      const near = around(dir, i, j),
        G = new Ground(near),
        L = nav.tile(j * 96 + i, t, near).links;
      m.tiles++;
      if (damage)
        for (const l of L)
          if (l.kind === KIND.WALK)
            for (let k = 0; k < l.P.length; k += 6) {
              const e = l.side * (damage === 2 ? 7 : -3);
              l.P[k] += l.P[k + 3] * e;
              l.P[k + 2] += l.P[k + 4] * e;
            }
      for (const l of L) {
        m.links++;
        m.km += l.len / 1000;
        kinds[NAMES[l.kind]] = (kinds[NAMES[l.kind]] || 0) + 1;
        const cross = l.kind === KIND.CROSS;
        if (cross) {
          m.crossings++;
          if (l.sig) m.withSignals++;
          const N = G.nodes.get(l.node),
            lit = N && (N.c ?? N.ctrl) === 1;
          if (N && lit && l.arm >= 0 && !l.sig)
            fail('crossing at a junction with signals that does not look at the lamp', [N.x, N.z], 1, 0);
        }
        const K = max(1, Math.ceil(l.len / 2.5));
        let deep = 0,
          dp = null,
          wall = 0,
          wp = null;
        for (let k = 0; k <= K; k++)
          for (const lat of [l.lo, (l.lo + l.hi) / 2, l.hi]) {
            const p = at(l, (l.len * k) / K, lat);
            if (!Number.isFinite(p[0] + p[1] + p[2])) {
              fail('way with a broken point', [t.ox, t.oz], 1, 0);
              break;
            }
            if (!cross) {
              const r = G.road(p[0], p[1], p[2]);
              if (r && r[0] > deep) {
                deep = r[0];
                dp = p;
              }
            }
            const w = G.wall(p[0], p[1], p[2]);
            if (w > wall) {
              wall = w;
              wp = p;
            }
          }
        if (deep > 0.35) fail(`people walk on the carriageway (${NAMES[l.kind]})`, [dp[0], dp[2]], deep, 0.35);
        if (wall > 0.35) fail(`way through a building (${NAMES[l.kind]})`, [wp[0], wp[2]], wall, 0.35);
      }
    }
  for (const [what, l] of F) {
    l.sort((a, b) => b[0] - a[0]);
    bad.push({
      what,
      n: l.length,
      worst: l
        .slice(0, 12)
        .map(([v, p, lim]) => ({ at: p.map((q) => Math.round(q)), value: +v.toFixed(2), limit: lim })),
    });
  }
  return { m, kinds, bad };
}

// ---------------------------------------------------------------- the crowd of one place
export function simulate({ name, x, z, hour, minutes, damage, start = hour * 100 }, { data }) {
  const dir = path.join(data, 'tiles'),
    nav = new NavBuilder(),
    c = new Crowd({ cap: 3000, radius: 350 }),
    F = new Map(),
    fail = (what, at, value, limit) => {
      const q = F.get(what);
      if (!q) F.set(what, { what, at, value: +value.toFixed(2), limit, n: 1 });
      else {
        q.n++;
        if (value > q.value) {
          q.value = +value.toFixed(2);
          q.at = at;
        }
      }
    },
    all = new Set(),
    LS = [];
  for (let j = T(z - 350); j <= T(z + 350); j++)
    for (let i = T(x - 350); i <= T(x + 350); i++) {
      const t = tile(dir, i, j);
      if (!t) continue;
      const near = around(dir, i, j);
      near.forEach((q) => all.add(q));
      const r = nav.tile(j * 96 + i, t, near);
      c.addTile(j * 96 + i, r.links, r.joins);
      LS.push(...r.links);
    }
  const G = new Ground([...all]),
    plans = new Map(),
    planOf = (id) => {
      let p = plans.get(id);
      if (p === undefined) {
        const n = G.nodes.get(id);
        plans.set(id, (p = n && (n.c ?? n.ctrl) === 1 ? signalPlan(n) : null));
      }
      return p;
    };
  c.clear = () => true;
  c.hour = hour;
  c.view(x, 0, z, 0, -1, 0.6);
  let time = start;
  for (let k = 0; k < 90; k++) c.update(1 / 30, (time += 1 / 30));
  const dt = 1 / 30,
    steps = Math.round((minutes * 60) / dt),
    px = new Float64Array(3000),
    pz = new Float64Array(3000),
    was = new Uint8Array(3000),
    zeb = new Map(),
    born0 = c.log.born;
  const flow = new Float64Array(LS.length);
  let ms = 0,
    look = 0,
    cross = 0,
    red = 0,
    sum = 0,
    sp = 0,
    spn = 0,
    worst = 0;
  for (let i = 0; i < 3000; i++) {
    was[i] = 0;
  }
  /** Is the point on a painted crossing of node N? */ const onZebra = (id, X, Z) => {
    let L = zeb.get(id);
    if (L === undefined) {
      const n = G.nodes.get(id);
      L = null;
      if (n)
        try {
          L = junctionLayout(n, n.arms).cross.filter((q) => q.poly);
        } catch {
          /* odd node */
        }
      zeb.set(id, L);
    }
    return (
      !L ||
      L.some((q) => {
        const u = (X - q.x) * q.ux + (Z - q.z) * q.uz,
          v = (X - q.x) * -q.uz + (Z - q.z) * q.ux;
        return abs(u) < q.len / 2 + 1.5 && abs(v) < q.wid / 2 + 0.9;
      })
    );
  };
  for (let k = 0; k < steps; k++) {
    time += dt;
    const t0 = performance.now();
    c.update(dt, time % 3600);
    const e = performance.now() - t0;
    ms += e;
    if (e > worst) worst = e;
    sum += c.count;
    if (damage && k === 300) {
      let n = 0;
      for (let i = 0; i < 3000 && n < 5; i++)
        if (c.alive[i] && c.link[i]?.kind === KIND.WALK && c.state[i] === ST.WALK) {
          const l = c.link[i],
            p = at(l, l.len / 2, -l.side * 5);
          c.x[i] = p[0];
          c.z[i] = p[2];
          n++;
        }
    }
    if (k % 6 && !(damage && k === 300)) continue;
    look++;
    if (k % 30 === 0) for (let q = 0; q < LS.length; q++) flow[q] += LS[q].cnt;
    for (let i = 0; i < 3000; i++) {
      if (!c.alive[i]) {
        was[i] = 0;
        continue;
      }
      const X = c.x[i],
        Z = c.z[i],
        Y = c.y[i],
        at2 = [Math.round(X), Math.round(Z)],
        l = c.link[i];
      if (!Number.isFinite(X + Y + Z)) {
        fail('position is not a number', [x, z], 1, 0);
        continue;
      }
      if (was[i] === (c.log.gone & 0) + 1) {
        const d = hypot(X - px[i], Z - pz[i]);
        if (d < 3) {
          sp += d;
          spn++;
        }
      }
      px[i] = X;
      pz[i] = Z;
      was[i] = 1;
      if (!l) continue;
      const w = G.wall(X, Y, Z);
      if (w > 0.45) fail('somebody walks inside a building', at2, w, 0.45);
      const r = G.road(X, Y, Z);
      if (!r || r[0] < 0.45) continue;
      if (l.kind !== KIND.CROSS) {
        fail(`somebody walks on the carriageway (${NAMES[l.kind]})`, at2, r[0], 0.45);
        continue;
      }
      cross++;
      const P = planOf(l.node);
      if (l.arm >= 0 && P && !onZebra(l.node, X, Z)) fail('beside the painted crossing', at2, 1, 0);
      if (P) {
        const arms = l.arm >= 0 ? [l.arm] : P.walk.map((q, a) => a).filter((a) => P.walk[a] >= 0),
          t = time % 3600;
        if (arms.some((a) => walkState(P, a, t) === 'D' && walkState(P, a, t - 1.5) === 'D')) {
          red++;
          fail('on the roadway while people have red', at2, r[0], 0);
        }
      }
    }
  }
  const area = Math.PI * 0.35 ** 2,
    v = sp / max(1, spn) / (6 * dt),
    Q = LS.map((l, q) => [(flow[q] / Math.ceil(steps / 30) / l.len) * v * 60, l])
      .filter((q) => q[1].len > 20 && (q[1].kind === KIND.WALK || q[1].kind === KIND.PED))
      .sort((a, b) => b[0] - a[0]);
  return {
    name,
    bad: [...F.values()],
    m: {
      name,
      at: [x, z],
      hour,
      people: Math.round(sum / steps),
      perKm2: Math.round(sum / steps / area),
      wayKm: +(LS.reduce((s, l) => s + l.len, 0) / 1000).toFixed(1),
      kmh: +((sp / max(1, spn) / (6 * dt)) * 3.6).toFixed(2),
      onCrossings: cross,
      redShare: +(red / max(1, cross)).toFixed(4),
      born: c.log.born - born0,
      late: c.log.late,
      flowPerMin: {
        max: Q.length ? +Q[0][0].toFixed(1) : null,
        p90: Q.length ? +Q[floor(Q.length * 0.1)][0].toFixed(1) : null,
        median: Q.length ? +Q[floor(Q.length / 2)][0].toFixed(1) : null,
      },
      msPerFrame: +(ms / steps).toFixed(3),
      msWorst: +worst.toFixed(1),
    },
  };
}
