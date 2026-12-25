// Checks the streets with a character on baked tiles: free passage, roofs clear of the houses, nothing on crossings, tracks or in houses, a name on every gate, things on the ground.
//   node verify/streetscape-test.mjs [--data public/data] [--n 40] [--tile 46_62] [--kind sando] [--v] [--extras build/dev/x]   (extras: results of stage 79 that are not baked yet)
import fs from 'node:fs';
import { loadLayers, parseTile, tileView, buildCell } from '../src/engine/build.js';
import { loadRegistry } from '../src/buildings/index.js';
import { probe } from '../src/layers/streetscape-kit.js';
import { Street, recordOf, lotsOf, ownStreet, passage } from '../src/layers/streetscape-geom.js';
import { coplanar } from '../core/lint.js';
import { canWrite } from '../core/roadsignatlas.js';
import { inPoly, SpatialGrid } from '../core/geo.js';
import { openGround, groundAt } from '../core/ground.js';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  data = arg('data', 'public/data'),
  N = +arg('n', 40),
  one = arg('tile'),
  talk = process.argv.includes('--v'),
  dir = data + '/tiles/';
let files = one
  ? [one + '.skt']
  : fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.skt'))
      .sort();
const { layers } = await loadLayers(),
  reg = await loadRegistry(),
  world = JSON.parse(fs.readFileSync(data + '/world.json', 'utf8')),
  pickL = (...k) => layers.filter((l) => k.includes(l.id));
import { loadProps, buildProp } from '../src/engine/props.js';
const T = {},
  PROPS = (await loadProps()).defs,
  F = {},
  at = {},
  bad = (k, m) => {
    F[k] = (F[k] || 0) + 1;
    const l = (at[k] ||= []);
    if (l.length < (talk ? 40 : 4)) l.push(m);
  },
  C = {},
  add = (k, n = 1) => {
    C[k] = (C[k] || 0) + n;
  },
  cell = [],
  gapMin = { v: 9 };
const f1 = (v) => v.toFixed(1),
  W = (o) => `${f1(o.x)},${f1(o.y ?? 0)},${f1(o.z)}`;
const XT = arg('extras'),
  kind = arg('kind'),
  more = new Map();
if (XT)
  for (const k of ['streetscape', 'ssplace', 'sspave', 'sshedge', 'sspipe', 'sssiding'])
    for (const o of JSON.parse(fs.readFileSync(`${XT}/extras_${k}.json`))) {
      const q = `${Math.floor((o.x + 24000) / 500)}_${Math.floor((o.z + 24000) / 500)}`;
      let m = more.get(q);
      if (!m) more.set(q, (m = {}));
      (m[k] ||= []).push(o);
    }
const load = (key) => {
  const t = parseTile(fs.readFileSync(dir + key + '.skt'));
  if (XT) Object.assign(t.meta, more.get(key));
  return t;
};
if (XT && !one)
  files = files.filter((f) => {
    const m = more.get(f.slice(0, -4));
    return m && (!['place', 'pave', 'hedge', 'pipe', 'siding'].includes(kind) || m['ss' + kind]);
  });
const tiles = [];
for (const f of files) {
  const t = load(f.slice(0, -4)),
    n0 =
      t.meta.edges.filter(ownStreet).length +
      (t.meta.ssplace?.length ? 3 : 0) +
      (t.meta.sspipe?.length ? 3 : 0) +
      (t.meta.sssiding?.length ? 3 : 0) +
      (t.meta.streetscape || []).filter((r) => r.k).length * 0.2,
    n = kind
      ? t.meta.edges.filter((e) => e.kind === kind && ownStreet(e)).length + (t.meta['ss' + kind]?.length || 0)
      : n0;
  if (n > 0) tiles.push([n, f.slice(0, -4)]);
}
tiles.sort((a, b) => b[0] - a[0]);
const step = kind ? 1 : Math.max(1, tiles.length / N),
  use = [];
for (let i = 0; i < tiles.length && use.length < N; i += step) use.push(tiles[Math.floor(i)][1]);
const segD = (x, z, a, b) => {
  const dx = b[0] - a[0],
    dz = b[2] - a[2],
    u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a[0] - dx * u, z - a[2] - dz * u);
};
for (const key of use) {
  const t = load(key),
    v = tileView(t, 0, -1, world.archetypes);
  probe.on = [];
  const r = buildCell(v, pickL('roads', 'streetscape'), reg);
  for (const e of r.errors) bad('error', `${key} lod0 ${e.slice(0, 200)}`);
  const P = probe.on;
  probe.on = null;
  {
    const c = coplanar(buildCell(v, pickL('streetscape', 'buildings'), reg).meshes.city, { minArea: 0.02 }),
      own = coplanar(buildCell(v, pickL('streetscape'), reg).meshes.city || { idx: [] }, { minArea: 0.02 });
    if (own.pairs)
      bad('flicker', `${key} ${own.pairs} pairs ${JSON.stringify(own.worst[0])} at tile + ${t.ox},${t.oz}`);
    const hs = coplanar(buildCell(v, pickL('buildings'), reg).meshes.city || { idx: [] }, { minArea: 0.02 });
    if (c.pairs > own.pairs + hs.pairs)
      bad(
        'flicker with houses',
        `${key} ${c.pairs - own.pairs - hs.pairs} pairs ${JSON.stringify(c.worst.find((w) => !hs.worst.some((h) => h.at[0] === w.at[0])) || '')} at tile + ${t.ox},${t.oz}`,
      );
  }
  for (const q of [0, 1, 2, 3]) {
    const w = tileView(t, 0, q, world.archetypes),
      s = buildCell(w, pickL('streetscape'), reg);
    let n = 0;
    for (const [id, a] of Object.entries(s.inst)) n += (a.length / 6) * trisOf(id);
    cell.push([s.tris + n, s.tris, key + ' q' + q]);
  }
  for (const lod of [1, 2]) {
    const s = buildCell(tileView(t, lod, lod === 1 ? 0 : -1, world.archetypes), pickL('streetscape'), reg);
    add('tris lod' + lod, s.tris);
    for (const e of s.errors) bad('error', `${key} lod${lod} ${e.slice(0, 200)}`);
  }
  const lots = lotsOf(v),
    ST = new Map(),
    street = (id) => {
      if (!ST.has(id)) {
        const e = t.edgeById.get(id);
        ST.set(id, new Street(v, e, recordOf(v, e), lots));
      }
      return ST.get(id);
    },
    by = new Map();
  for (const o of P) {
    add(o.k);
    if (o.e !== undefined) (by.get(o.e) || by.set(o.e, []).get(o.e)).push(o);
  }
  const roads = [...t.meta.edges, ...(t.meta.nb?.edges || [])].filter(
      (e) => (e.st === 'G' || e.st === undefined) && !e.lvl && e.p?.length > 1,
    ),
    nodes = t.meta.nodes.filter((n) => n.poly?.length > 2),
    rail = [...(t.meta.rail || []), ...(t.meta.nb?.rail || [])].filter((q) => q.st === 'G' && q.p);
  const lotIn = (x, z, m) =>
    lots.some((b) => {
      const s = Math.sin(b[2]),
        c = Math.cos(b[2]),
        dx = x - b[0],
        dz = z - b[1];
      return Math.abs(dx * c - dz * s) < b[3] / 2 - m && Math.abs(dx * s + dz * c) < b[4] / 2 - m;
    });
  // ---- passage and places of all things
  for (const [id, L] of by) {
    const S = street(id),
      T = L.filter((o) => o.k === 'thing' || o.k === 'post'),
      items = T.map((o) => {
        const p = o.d === undefined ? S.project(o.x, o.z) : null,
          s = o.s ?? (p ? p.s : S.project(o.x, o.z).s),
          d = o.d ?? p.d;
        return { s, d, r: o.reach ?? 0.12, l: o.len ?? 0.12, id: o.id || 'post' };
      });
    const need = passage(S.kind, S.e.w);
    add('streets');
    for (let s = S.m0; s < S.L - S.m1; s += 0.5) {
      const I = items
        .filter((o) => Math.abs(o.s - s) < o.l)
        .map((o) => [o.d - o.r, o.d + o.r, o.id])
        .sort((a, b) => a[0] - b[0]);
      if (!I.length) continue;
      let x = -S.h,
        best = 0;
      for (const [a, b] of I) {
        best = Math.max(best, a - x);
        x = Math.max(x, b);
      }
      best = Math.max(best, S.h - x);
      if (best < need - 0.03) {
        const p = S.P(s, 0);
        bad(
          'passage',
          `${S.kind} e${id} ${f1(p[0])},${f1(p[1])},${f1(p[2])} free ${best.toFixed(2)} of ${need.toFixed(2)} w ${S.e.w} ${I.map((q) => q[2]).join('+')}`,
        );
        break;
      }
    }
    for (const o of L) if (o.k === 'hang' && o.low < 2.1) bad('hangs too low', `${o.id} ${o.low.toFixed(2)} ${W(o)}`);
    const c = recordOf(v, S.e).c;
    if (['arcade', 'mall', 'market', 'yokocho'].includes(S.kind) && !S.stair && S.L > 3)
      for (const end of [0, 1])
        if (c[end] === 'g') {
          if (L.some((o) => o.k === 'gate' && o.end === end)) add('ends with gate');
          else add('ends without room for a gate');
        }
  }
  for (const o of P) {
    if (o.k === 'gate') {
      if (!o.nm || !canWrite(o.nm)) bad('gate without name', `${o.form} '${o.nm}' ${W(o)}`);
      if (o.form !== 'stone' && o.low < 2.5) bad('gate too low', `${o.form} ${o.low.toFixed(2)} ${W(o)}`);
      if (
        o.free <
        passage(o.form === 'stone' ? 'mews2' : o.form === 'yokocho' ? 'yokocho' : 'sando', 2 * street(o.e).h) - 0.05
      )
        bad('gate too narrow', `${o.form} ${o.free.toFixed(2)} ${W(o)}`);
    }
    if (!['thing', 'post', 'place', 'pipe', 'siding'].includes(o.k)) continue;
    for (const e of roads)
      if (e.id !== o.e)
        for (let i = 1; i < e.p.length; i++)
          if (segD(o.x, o.z, e.p[i - 1], e.p[i]) < e.w / 2) {
            bad('in another street', `${o.id || o.k} ${W(o)} on edge ${e.id} cls ${e.cls}`);
            break;
          }
    for (const n of nodes) if (inPoly(n.poly, o.x, o.z)) bad('on a junction', `${o.id || o.k} ${W(o)} node ${n.id}`);
    for (const q of rail)
      for (let i = 1; i < q.p.length; i++)
        if (segD(o.x, o.z, q.p[i - 1], q.p[i]) < (q.tracks || 2) * 1.9 + 1.2) {
          bad('on a railway', `${o.id || o.k} ${W(o)}`);
          break;
        }
    if (lotIn(o.x, o.z, 0.02)) bad('in a house', `${o.id || o.k} ${W(o)}`);
  }
  // ---- ground under the things that do not stand on a street
  const G = (t.meta.ground || []).map((it) => {
      let a = 1e9,
        b = 1e9,
        c = -1e9,
        d = -1e9;
      for (let i = 0; i < it.p.length; i += 3) {
        a = Math.min(a, it.p[i]);
        c = Math.max(c, it.p[i]);
        b = Math.min(b, it.p[i + 1]);
        d = Math.max(d, it.p[i + 1]);
      }
      return { it, x0: it.x + a / 100, x1: it.x + c / 100, z0: it.z + b / 100, z1: it.z + d / 100 };
    }),
    gy = (x, z) => {
      for (const q of G)
        if (x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1) {
          const y = groundAt((q.G ||= openGround(q.it)), x, z);
          if (Number.isFinite(y)) return y;
        }
      return null;
    };
  for (const o of P)
    if (o.k === 'place' || o.k === 'pipe') {
      const y = gy(o.x, o.z);
      if (y === null) {
        add('ground in the neighbour tile');
        continue;
      }
      const d = o.y - y;
      if (d > 0.08 || d < -0.45) bad(d > 0 ? 'floats' : 'sinks', `${o.id || o.k} ${d.toFixed(2)} ${W(o)}`);
    }
  for (const o of t.meta.sspave || []) {
    const y = gy(o.x, o.z);
    if (y !== null) {
      const d = (o.y[0] + o.y[1] + o.y[2] + o.y[3]) / 4 + 0.022 - y;
      if (d < 0.012 || d > 0.04) bad('paving plate off the ground', `${d.toFixed(3)} ${f1(o.x)},${f1(o.z)}`);
      add('plates');
    }
  }
  // ---- real house geometry against the roofs
  const roofs = P.filter((o) => o.k === 'roof');
  if (roofs.length) {
    const g = new SpatialGrid(20);
    for (const o of roofs) {
      const S = street(o.e),
        Q = S.F.S;
      for (let i = 1; i < Q.length; i++) {
        const a = Q[i - 1],
          b = Q[i],
          m = S.h + 1;
        g.insert(
          { a, b, o, S },
          Math.min(a.x, b.x) - m,
          Math.min(a.z, b.z) - m,
          Math.max(a.x, b.x) + m,
          Math.max(a.z, b.z) + m,
        );
      }
    }
    const m = buildCell(v, pickL('buildings'), reg).meshes.city;
    let hits = 0;
    if (m)
      for (let i = 0; i < m.pos.length; i += 3) {
        const x = m.pos[i] + t.ox,
          y = m.pos[i + 1],
          z = m.pos[i + 2] + t.oz;
        g.query(x, z, x, z, (s) => {
          const dx = s.b.x - s.a.x,
            dz = s.b.z - s.a.z,
            l = Math.hypot(dx, dz) || 1,
            u = ((x - s.a.x) * dx + (z - s.a.z) * dz) / l;
          if (u < 0 || u > l) return;
          const S = s.a.s + u;
          if (S < s.o.s0 || S > s.o.s1) return;
          const d = Math.abs((x - s.a.x) * dz - (z - s.a.z) * dx) / l,
            h = y - s.a.y - ((s.b.y - s.a.y) * u) / l;
          if (h < s.o.eave - 0.1 || h > s.o.top + 0.3 || d > s.S.h + 0.5) return;
          const gap = d - s.o.b - 0.02;
          if (gap < gapMin.v) {
            gapMin.v = gap;
            gapMin.at = `${f1(x)},${f1(y)},${f1(z)}`;
          }
          if (gap < 0.05) {
            hits++;
            if (hits === 1) bad('house touches the roof', `gap ${gap.toFixed(2)} ${f1(x)},${f1(y)},${f1(z)}`);
          }
        });
      }
    add('roof metres', Math.round(roofs.reduce((s, o) => s + o.s1 - o.s0, 0)));
  }
}
function trisOf(id) {
  return (T[id] ??= (() => {
    const d = PROPS.get(id);
    if (!d) {
      bad('unknown prop', id);
      return 0;
    }
    return buildProp(d, id, 0).idx.length / 3;
  })());
}
cell.sort((a, b) => b[0] - a[0]);
console.log(`${use.length} tiles of ${tiles.length} with such streets: ${use.slice(0, 12).join(' ')}`);
console.log(JSON.stringify(C));
console.log('smallest gap between houses and arcade roofs', gapMin.v.toFixed(2), 'm', gapMin.at || '');
console.log(
  'triangles per 250 m cell lod 0 (with props / own mesh):',
  cell
    .slice(0, 4)
    .map((c) => `${c[2]} ${c[0]} / ${c[1]}`)
    .join(', '),
  '| median',
  cell[cell.length >> 1]?.[0],
);
const bads = Object.keys(F);
for (const k of bads) console.log(`FAIL ${k}: ${F[k]}\n   ` + at[k].join('\n   '));
console.log(bads.length ? `${bads.length} kinds of faults` : 'streetscape: all checks passed');
process.exit(bads.length ? 1 : 0);
