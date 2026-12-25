// Do the checks of the road geometry find faults? Plants faults into the network in memory (nothing is written), runs checks/alignment, junctions and profile on it and looks whether every one of
// them is reported at its place. Places are only taken where the check reports nothing before.   node --max-old-space-size=12000 verify/roads-selftest.mjs [--build build] [--data public/data]
import fs from 'node:fs';
import path from 'node:path';
import { ROADS as R, NODE_CTRL as C } from '../core/constants.js';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  build = arg('build', 'build'),
  data = arg('data', 'public/data'),
  { hypot, abs } = Math;
const ref = (n) => JSON.parse(fs.readFileSync(new URL(`../docs/reference/${n}.json`, import.meta.url), 'utf8')),
  kind = (q) => q.what.split(':')[0];
const len = (e) => {
    let s = 0;
    for (let i = 1; i < e.pts.length; i++) s += hypot(e.pts[i][0] - e.pts[i - 1][0], e.pts[i][2] - e.pts[i - 1][2]);
    return s;
  },
  straight = (e) => {
    const a = e.pts[0],
      b = e.pts[e.pts.length - 1];
    return hypot(b[0] - a[0], b[2] - a[2]) > len(e) * 0.9995;
  };
/** The edge drawn anew with a point every 2 m; f(s, L) = [metres to the side, metres up]. */
const bend = (e, f) => {
  const a = e.pts[0],
    b = e.pts[e.pts.length - 1],
    L = hypot(b[0] - a[0], b[2] - a[2]),
    dx = (b[0] - a[0]) / L,
    dz = (b[2] - a[2]) / L,
    n = 2 * Math.round(L / 4);
  e.pts = Array.from({ length: n + 1 }, (_, i) => {
    const s = (L * i) / n,
      [o, h] = f(s, L);
    return [a[0] + dx * s + dz * o, a[1] + ((b[1] - a[1]) * s) / L + h, a[2] + dz * s - dx * o];
  });
};
const mid = (e) => {
    const a = e.pts[0],
      b = e.pts[e.pts.length - 1];
    return [(a[0] + b[0]) / 2, (a[2] + b[2]) / 2];
  },
  wave = (s, L, w, h) => (abs(s - L / 2) < w / 2 ? (h * (1 + Math.cos((2 * Math.PI * (s - L / 2)) / w))) / 2 : 0);

const avenue = (e) => e.cls === R.AVENUE && e.lvl === 0 && e.st === 'G' && !e.x?.foot && len(e) > 130 && straight(e),
  poly = (J, n) => J.off[n + 1] > J.off[n];
const river = JSON.parse(
    fs.readFileSync(
      ['build', build]
        .map((b) => path.join(b, 'rivers.json'))
        .filter((f) => fs.existsSync(f))
        .pop(),
      'utf8',
    ),
  ).rivers.flatMap((r) => r.pts),
  level = (x, z) => river.find((q) => hypot(q.x - x, q.z - z) < q.w / 2)?.level;
const PLANS = {
  alignment: [
    ['kink', avenue, (g, J, e) => bend(e, (s, L) => [4 * Math.max(0, 1 - abs(s - L / 2) / 20), 0])],
    ['curve too tight', avenue, (g, J, e) => bend(e, (s, L) => [wave(s, L, 70, 7), 0])],
    [
      'carriageways lie on each other',
      avenue,
      (g, J, e) => {
        const p = e.pts,
          a = p[0],
          b = p[p.length - 1],
          at = (f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f],
          u = at(0.45),
          v = at(0.55),
          m = [g.addNode(...u), g.addNode(...v)];
        g.addEdge(m[0].id, m[1].id, R.LANE, [u, v], { w: 4, lf: 1, lb: 1, dist: 1 });
      },
    ],
  ],
  junctions: [
    [
      'edge and node differ in height',
      avenue,
      (g, J, e) => {
        const n = g.nodes[e.a];
        n.y += 0.3;
        return [n.x, n.z];
      },
    ],
    [
      'road does not end at the outline of its junction',
      (e, g, J) => avenue(e) && poly(J, e.a),
      (g, J, e) => {
        for (let i = J.off[e.a]; i < J.off[e.a + 1]; i++) J.P[i * 2] += 0.5;
        const n = g.nodes[e.a];
        return [n.x, n.z];
      },
    ],
    [
      'two junctions overlap',
      (e, g, J) => avenue(e) && poly(J, e.a) && poly(J, e.b),
      (g, J, e) => {
        const a = g.nodes[e.a],
          b = g.nodes[e.b];
        for (let i = J.off[e.a]; i < J.off[e.a + 1]; i++) {
          J.P[i * 2] += b.x - a.x;
          J.P[i * 2 + 1] += b.z - a.z;
        }
        for (let i = J.coff[J.aoff[e.a]]; i < J.coff[J.aoff[e.a + 1]]; i++) {
          J.C[i * 2] += b.x - a.x;
          J.C[i * 2 + 1] += b.z - a.z;
        }
        return [b.x, b.z];
      },
    ],
    [
      'signal without a junction',
      (e, g) => e.cls === R.AVENUE && e.st === 'G' && g.nodes[e.a].edges.length === 2,
      (g, J, e) => {
        const n = g.nodes[e.a];
        n.ctrl = C.SIGNAL;
        return [n.x, n.z];
      },
    ],
    [
      'signals closer than 150 m without a common control',
      (e, g) =>
        e.cls === R.AVENUE &&
        e.st === 'G' &&
        len(e) < 120 &&
        [e.a, e.b].every((n) => g.nodes[n].edges.length > 2 && g.nodes[n].ctrl !== C.SIGNAL),
      (g, J, e) => {
        for (const n of [e.a, e.b]) g.nodes[n].ctrl = C.SIGNAL;
        for (const i of g.nodes[e.a].edges) if (i !== e.id) g.edges[i].w = 112;
        const n = g.nodes[Math.min(e.a, e.b)];
        return [n.x, n.z];
      },
    ],
    [
      'main roads meet too sharply',
      (e, g) =>
        avenue(e) &&
        g.nodes[e.a].edges.length > 2 &&
        g.nodes[e.a].edges.every((i) => g.edges[i].dist === 0 && g.edges[i].cls >= R.TRUNK),
      (g, J, e) => {
        const n = g.nodes[e.a],
          f = g.edges[n.edges.find((i) => i !== e.id)],
          st = f.a === n.id,
          p = st ? f.pts[1] : f.pts[f.pts.length - 2],
          d = [p[0] - n.x, p[2] - n.z],
          l = hypot(...d),
          c = Math.cos(0.35),
          s = Math.sin(0.35),
          q = [n.x + ((d[0] * c - d[1] * s) / l) * 60, n.y, n.z + ((d[0] * s + d[1] * c) / l) * 60];
        e.pts.splice(1, 0, q);
        return [n.x, n.z];
      },
    ],
    ['raised median on a zebra crossing', null],
  ],
  profile: [
    ['too steep', avenue, (g, J, e) => bend(e, (s, L) => [0, 4 * Math.max(0, 1 - abs(s - L / 2) / 25)])],
    ['crest too sharp', avenue, (g, J, e) => bend(e, (s, L) => [0, 1.4 * Math.max(0, 1 - abs(s - L / 2) / 40)])],
    ['dip', avenue, (g, J, e) => bend(e, (s, L) => [0, -wave(s, L, 60, 1.5)])],
    [
      'step at a node',
      avenue,
      (g, J, e) => {
        e.pts[0] = [e.pts[0][0], e.pts[0][1] + 0.1, e.pts[0][2]];
        const n = g.nodes[e.a];
        return [n.x, n.z];
      },
    ],
    ['step inside a road', avenue, (g, J, e) => bend(e, (s, L) => [0, s > L / 2 ? 2.2 : 0])],
    [
      'junction plate steeper than the crossfall of a street',
      (e) => avenue(e) && e.ta > 8,
      (g, J, e) => {
        bend(e, (s) => [0, Math.min(s, e.ta) * 0.09]);
        const n = g.nodes[e.a];
        return [n.x, n.z];
      },
    ],
    ['no sight over a crest', avenue, (g, J, e) => bend(e, (s, L) => [0, wave(s, L, 60, 4)])],
    [
      'lot far above or below its road',
      (e, g) =>
        e.cls === R.STREET &&
        e.st === 'G' &&
        len(e) > 60 &&
        straight(e) &&
        abs(e.pts[0][0]) < 9000 &&
        abs(e.pts[0][2]) < 9000,
      (g, J, e) => {
        const m = mid(e);
        for (const f of g.edges) {
          const q = mid(f);
          if (f.cls >= R.STREET && abs(q[0] - m[0]) < 150 && abs(q[1] - m[1]) < 150)
            f.pts = f.pts.map((p) => [p[0], p[1] - 6, p[2]]);
        }
      },
    ],
    [
      'road below the flood level of a river',
      (e) =>
        e.cls >= R.AVENUE &&
        e.cls <= R.STREET &&
        e.lvl === 0 &&
        e.st === 'B' &&
        len(e) > 20 &&
        level(...mid(e)) !== undefined,
      (g, J, e) => {
        const y = level(...mid(e)) - 0.5;
        e.pts = e.pts.map((p) => [p[0], y, p[2]]);
      },
    ],
  ],
};

let bad = 0;
for (const [name, plan] of Object.entries(PLANS)) {
  const { check } = await import(`./checks/${name}.mjs`),
    old = await check({ build, data, ref, plant: () => {} }),
    at = [];
  let before = old;
  if (name === 'junctions')
    before = { failures: old.failures.filter((q) => kind(q) !== 'raised median on a zebra crossing') };
  const now = await check({
    build,
    data,
    ref,
    plant: ({ g, J }) => {
      const near = (x, z, r, l) => l.some((q) => abs(q[0] - x) < r && abs(q[1] - z) < r),
        dirty = before.failures.map((q) => q.at),
        used = [];
      for (const [what, fit, act] of plan) {
        if (!fit) {
          at.push([what, null]);
          continue;
        }
        const seen = dirty.filter((_, i) => kind(before.failures[i]) === what);
        const e = g.edges.find((q) => fit(q, g, J) && !near(...mid(q), 150, seen) && !near(...mid(q), 1500, used));
        if (!e) {
          at.push([what, undefined]);
          continue;
        }
        const m = mid(e),
          p = act(g, J, e);
        used.push(m);
        at.push([what, Array.isArray(p) ? p : m]);
      }
    },
  });
  for (const [what, p] of at) {
    const hit =
      p === null
        ? now.failures.filter((q) => kind(q) === what).length > 0
        : p && now.failures.some((q) => kind(q) === what && abs(q.at[0] - p[0]) < 80 && abs(q.at[1] - p[1]) < 80);
    if (!hit) bad++;
    console.log(
      `${hit ? 'found ' : 'MISSED'} ${name.padEnd(10)} ${what}${p ? ` at ${p.map(Math.round)}` : p === undefined ? ' (no place for it)' : ''}`,
    );
  }
}
console.log(bad ? `FAIL ${bad} planted faults were not found` : 'PASS every planted fault was found');
process.exitCode = bad ? 1 : 0;
