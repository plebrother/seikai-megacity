// Stage 76: the named parks of plan/districts.js. Every park gets a design (gen/lib/park-designs.mjs): water, squares, pitches, a net of ways that starts at gates on the
// streets, buildings, things and plants. Written: extras `parkland` (one item per 250 m cell, drawn by src/layers/parks.js), `park_plan` (outlines for other layers),
// `holes` (ponds are cut out of the terrain), park_marks.json (colours of the far map), park_net.json (gates, ways, ponds: verify/parks-test.mjs).
// Neighbourhood parks need nothing from here: src/layers/parks-pocket.js derives them from the block ground.
import * as Pn from '../../plan/masterplan.js';
import { bbox, orient, lotCorners, clipHalf, inPoly } from '../../core/geo.js';
import { flights } from '../../src/layers/footbridges-geom.js';
import { ROADS as R, ROAD_LIST } from '../../core/constants.js';
import { parallel, sharedCopy } from '../lib/parallel.mjs';
import { lawns, restore } from '../lib/park-lawns.mjs';
const LANE = {
    [R.TRUNK]: 2.2,
    [R.BOULEVARD]: 3,
    [R.AVENUE]: 3,
    [R.COLLECTOR]: 2.4,
    [R.STREET]: 1.4,
    [R.LANE]: 1,
    [R.ALLEY]: 0.6,
    [R.PEDESTRIAN]: 2,
    [R.MOUNTAIN]: 1,
    [R.INDUSTRIAL]: 0.8,
  },
  r2 = (v) => Math.round(v * 100) / 100;
export async function run(ctx) {
  const only = process.env.PARKS_ONLY?.split(','),
    parks = (Pn.PARKS || []).filter(
      (p) =>
        (!only || only.includes(p.id)) &&
        Number.isFinite(p.cx) &&
        ctx.inRegion(p.cx - p.w * 0.75, p.cz - p.d * 0.75, p.cx + p.w * 0.75, p.cz + p.d * 0.75),
    );
  const old = ctx.has('extras_holes.json') ? ctx.readJSON('extras_holes.json').filter((q) => q.src !== 'park') : [];
  const read = (n, f) => {
    try {
      return ctx.has(n) ? ctx.readJSON(n) : f;
    } catch {
      return f;
    }
  };
  // large empty lawns and forecourts between the houses become laid out greens (gen/lib/park-lawns.mjs)
  if (ctx.has('extras_ground.json') && ctx.has('extras_pocket.json') && ctx.has('blocks.skt')) {
    const L = ctx.readJSON('extras_ground.json'),
      pocket = restore(L, ctx.readJSON('extras_pocket.json'));
    try {
      const t0 = performance.now(),
        Y = ctx.height(),
        sq = read('superblocks.json', [])
          .flatMap((q) => q.areas || [])
          .filter((a) => Number.isFinite(a.x) && (a.kind === 'station' || a.kind === 'square' || a.role === 'square'))
          .map((a) => [a.x, a.z]),
        low = (q) => Number.isFinite(q?.x) && q.w > 0 && (q.y ?? q.y0) < Y.at(q.x, q.z) + 2.6;
      const works = [
        ...read('extras_foot_clear.json', [])
          .filter(low)
          .map((q) => [q.x, q.z, q.yaw, q.w, q.d]),
        ...read('extras_sky_clear.json', [])
          .filter(low)
          .map((q) => [q.cx ?? q.x, q.cz ?? q.z, q.yaw, q.w, q.d]),
        ...read('extras_wfkeep.json', [])
          .filter((q) => Number.isFinite(q?.x) && q.w > 0)
          .map((q) => [q.x, q.z, q.a || 0, q.w, q.d]),
        ...Pn.LANDMARKS.filter((l) => l.w && l.id !== 'rainbow_bridge').map((l) => [
          l.x,
          l.z,
          l.yaw || 0,
          l.w + 4,
          l.d + 4,
        ]),
      ];
      const shapes = [
        ...read('extras_wfdrape.json', [])
          .filter((q) => q?.p?.length > 5 && q.k !== 'line')
          .map((q) =>
            Array.from({ length: q.p.length / 2 }, (_, i) => [q.x + q.p[i * 2] / 100, q.z + q.p[i * 2 + 1] / 100]),
          ),
        ...read('extras_holes.json', [])
          .filter((h) => h?.poly?.length > 2 && h.src !== 'park')
          .map((h) => h.poly),
      ];
      const q = await lawns({
        L,
        pocket,
        Bl: ctx.readPack('blocks.skt').arrays,
        F: ctx.readPack('buildings.skt').arrays.b_f32,
        works,
        shapes,
        points: sq,
        parks: (Pn.PARKS || []).map((p) => p.poly || lotCorners(p.cx, p.cz, p.yaw || 0, p.w, p.d)),
        inRegion: (x, z) => !ctx.region || ctx.inRegion(x, z),
      });
      ctx.writeExtras('pocket', q.list);
      ctx.log(
        `greens between the houses ${q.n.made} of ${q.n.looked} open places, ${q.n.ha.toFixed(0)} ha in ${((performance.now() - t0) / 1000).toFixed(1)} s`,
        JSON.stringify(q.n.kinds),
      );
    } catch (e) {
      ctx.log('GREENS FAILED', e.stack);
      ctx.writeExtras('pocket', pocket);
    }
    ctx.writeExtras('ground', L);
  }
  // neighbourhood parks that share their ground with buildings: the layer must know those lots, also the ones of other cells
  {
    const F = ctx.readPack('buildings.skt').arrays.b_f32,
      G = new Map(),
      D = 64,
      own = [],
      H = ctx.height();
    for (let i = 0; i < F.length; i += 9) {
      const k = Math.floor(F[i] / D) * 65537 + Math.floor(F[i + 2] / D);
      (G.get(k) || G.set(k, []).get(k)).push(i);
    }
    const works = [
      ...read('extras_foot_clear.json', [])
        .filter((q) => Number.isFinite(q?.x) && q.w > 0 && q.y < H.at(q.x, q.z) + 2.6)
        .map((q) => [q.x, q.z, q.yaw, q.w, q.d]),
      ...read('extras_holes.json', [])
        .filter((h) => h?.src === 'foot' && h.poly?.length === 4)
        .map((h) => {
          const [a, b, c] = h.poly,
            w = Math.hypot(b[0] - a[0], b[1] - a[1]);
          return [
            (a[0] + c[0]) / 2,
            (a[1] + c[1]) / 2,
            Math.atan2(-(b[1] - a[1]), b[0] - a[0]),
            w,
            Math.hypot(c[0] - b[0], c[1] - b[1]),
          ];
        }),
    ]; // stairs of footbridges, wells of underpasses
    for (const it of read('extras_pocket.json', [])) {
      if (!it?.ring?.length || (ctx.region && !ctx.inRegion(it.x - 200, it.z - 200, it.x + 200, it.z + 200))) continue;
      const R = it.ring.map((q) => [q[0], q[1]]),
        b = bbox(R),
        l = [];
      for (let x = Math.floor((b.x0 - 40) / D); x <= Math.floor((b.x1 + 40) / D); x++)
        for (let z = Math.floor((b.z0 - 40) / D); z <= Math.floor((b.z1 + 40) / D); z++)
          for (const i of G.get(x * 65537 + z) || []) {
            const q = lotCorners(F[i], F[i + 2], F[i + 3], F[i + 4], F[i + 5]);
            if ([[F[i], F[i + 2]], ...q].some((p) => inPoly(R, p[0], p[1])) || R.some((p) => inPoly(q, p[0], p[1])))
              l.push([r2(F[i]), r2(F[i + 2]), Math.round(F[i + 3] * 1e4) / 1e4, r2(F[i + 4]), r2(F[i + 5])]);
          }
      for (const q of works) {
        if (q[0] < b.x0 - 20 || q[0] > b.x1 + 20 || q[1] < b.z0 - 20 || q[1] > b.z1 + 20) continue;
        const c = lotCorners(...q);
        if ([[q[0], q[1]], ...c].some((p) => inPoly(R, p[0], p[1])) || R.some((p) => inPoly(c, p[0], p[1])))
          l.push(q.map((v, i) => (i === 2 ? Math.round(v * 1e4) / 1e4 : r2(v))));
      }
      if (l.length) own.push({ x: it.x, z: it.z, l, ...(it.n === undefined ? {} : { n: it.n }) });
    }
    ctx.writeExtras('pocket_lots', own);
  }
  if (!parks.length) {
    ctx.writeExtras('parkland', []);
    ctx.writeExtras('park_plan', []);
    ctx.writeExtras('holes', old);
    ctx.writeJSON('park_marks.json', []);
    ctx.writeJSON('park_net.json', []);
    return;
  }
  const g = ctx.readGraph('net.skt'),
    Jn = ctx.readPack('junctions.skt').arrays,
    Bl = ctx.readPack('blocks.skt').arrays,
    F = ctx.readPack('buildings.skt').arrays.b_f32,
    rail = read('extras_rail.json', []),
    stations = read('extras_stations.json', []),
    W = read('rivers.json', { rivers: [], lakes: [] }),
    H = ctx.readArr('terrain.f32'),
    M = ctx.readArr('water_mask.u8');
  const J = parks.map((park) => {
      const poly = orient(park.poly || lotCorners(park.cx, park.cz, park.yaw || 0, park.w, park.d)),
        b = bbox(poly);
      return {
        park,
        b: { x0: b.x0 - 110, z0: b.z0 - 110, x1: b.x1 + 110, z1: b.z1 + 110 },
        roads: [],
        nodes: [],
        gates: [],
        lots: [],
        blocks: [],
        rail: [],
        pads: [],
        lakes: [],
        rivers: [],
        foot: [],
        shut: [],
      };
    }),
    hit = (b, x0, z0, x1, z1) => x1 > b.x0 && x0 < b.x1 && z1 > b.z0 && z0 < b.z1,
    near = (x0, z0, x1, z1, fn) => {
      for (const j of J) if (hit(j.b, x0, z0, x1, z1)) fn(j);
    };
  const deg = new Map();
  for (const e of g.edges) {
    if (e.dead) continue;
    deg.set(e.a, (deg.get(e.a) || 0) + 1);
    deg.set(e.b, (deg.get(e.b) || 0) + 1);
  }
  for (const e of g.edges) {
    const p = e.pts;
    if (!p || p.length < 2) continue;
    let x0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      z1 = -1e9;
    for (const q of p) {
      x0 = Math.min(x0, q[0]);
      x1 = Math.max(x1, q[0]);
      z0 = Math.min(z0, q[2]);
      z1 = Math.max(z1, q[2]);
    }
    near(x0, z0, x1, z1, (j) => {
      const up = e.lvl > 0 || e.st === 'V' || e.st === 'B';
      if (
        e.st === 'T' &&
        p.every((q) => H[Math.round((q[2] + 24000) / 10) * 4801 + Math.round((q[0] + 24000) / 10)] - q[1] > 7)
      )
        return;
      j.roads.push({ v: up, r: e.w / 2 + Math.max(e.swL || 0, e.swR || 0), p: p.map((q) => [q[0], q[2]]) });
      if (up || e.lvl || e.st !== 'G' || !LANE[e.cls] || e.x?.foot) return;
      // places beside the road where a gate could be: every 5 m on both sides, away from the junctions
      let L = 0;
      const S = [0];
      for (let i = 1; i < p.length; i++) S.push((L += Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2])));
      for (let s = (e.ta || 0) + 6; s < L - (e.tb || 0) - 6; s += 5) {
        let i = 1;
        while (i < p.length - 1 && S[i] < s) i++;
        const a = p[i - 1],
          c = p[i],
          l = S[i] - S[i - 1] || 1,
          t = (s - S[i - 1]) / l,
          ux = (c[0] - a[0]) / l,
          uz = (c[2] - a[2]) / l;
        if (Math.min(s - S[i - 1], S[i] - s) < 2 && i > 1 && i < p.length - 1) continue;
        for (const k of [1, -1]) {
          const sw = (k > 0 ? e.swL : e.swR) || 0,
            o = e.w / 2 + sw + 0.03,
            nx = uz * k,
            nz = -ux * k;
          j.gates.push({
            x: r2(a[0] + (c[0] - a[0]) * t + nx * o),
            z: r2(a[2] + (c[2] - a[2]) * t + nz * o),
            dx: nx,
            dz: nz,
            y: r2(a[1] + (c[1] - a[1]) * t + (sw > 0.3 ? 0.15 : 0)),
            lane: LANE[e.cls] + (sw > 0.3 ? 0.2 : 0),
            e: e.id,
          });
        }
      }
      for (const [n, a, c] of [
        [e.a, p[0], p[1]],
        [e.b, p[p.length - 1], p[p.length - 2]],
      ])
        if (deg.get(n) === 1) {
          const l = Math.hypot(a[0] - c[0], a[2] - c[2]) || 1,
            dx = (a[0] - c[0]) / l,
            dz = (a[2] - c[2]) / l;
          j.gates.push({
            x: r2(a[0] + dx * 0.03),
            z: r2(a[2] + dz * 0.03),
            dx,
            dz,
            y: r2(a[1]),
            lane: 0.7,
            max: Math.max(1.6, Math.min(5, e.w)),
            end: 1,
            e: e.id,
          });
        }
    });
  }
  for (const n of g.nodes) {
    const a = Jn.off[n.id],
      b = Jn.off[n.id + 1];
    if (b - a > 2)
      near(n.x - 40, n.z - 40, n.x + 40, n.z + 40, (j) => {
        const q = [];
        for (let k = a; k < b; k++) q.push([Jn.P[k * 2], Jn.P[k * 2 + 1]]);
        j.nodes.push(q);
      });
  }
  for (let i = 0; i < F.length; i += 9) {
    const r = Math.hypot(F[i + 4], F[i + 5]) / 2;
    near(F[i] - r, F[i + 2] - r, F[i] + r, F[i + 2] + r, (j) =>
      j.lots.push([F[i], F[i + 2], F[i + 3], F[i + 4], F[i + 5]]),
    );
  }
  for (let k = 0; k < Bl.bi.length / 5; k++) {
    if (Bl.bi[k * 5 + 1] !== 0 && !(Bl.go && Bl.go[k + 1] > Bl.go[k])) continue;
    const r0 = Bl.bi[k * 5 + 3],
      a = Bl.ro[r0],
      b = Bl.ro[r0 + 1];
    let x0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      z1 = -1e9;
    for (let i = a; i < b; i++) {
      x0 = Math.min(x0, Bl.P[i * 3]);
      x1 = Math.max(x1, Bl.P[i * 3]);
      z0 = Math.min(z0, Bl.P[i * 3 + 1]);
      z1 = Math.max(z1, Bl.P[i * 3 + 1]);
    }
    near(x0, z0, x1, z1, (j) => {
      const ring = (u, v) => {
          const q = [];
          for (let i = u; i < v; i++) q.push([Bl.P[i * 3], Bl.P[i * 3 + 1]]);
          return q;
        },
        holes = [];
      for (let r = r0 + 1; r < Bl.bi[k * 5 + 4]; r++) holes.push(ring(Bl.ro[r], Bl.ro[r + 1]));
      j.blocks.push({
        q: ring(a, b),
        holes,
        g: Bl.go && Bl.go[k + 1] > Bl.go[k] ? Array.from(Bl.gp.subarray(Bl.go[k], Bl.go[k + 1])) : null,
      });
    });
  }
  for (const r of rail) {
    if (r.st === 'T' || !r.p) continue;
    const b = bbox(r.p.map((q) => [q[0], q[2]]));
    near(b.x0, b.z0, b.x1, b.z1, (j) =>
      j.rail.push({ v: r.st === 'V' || r.st === 'B', r: (r.tracks || 2) * 2.1 + 3, p: r.p.map((q) => [q[0], q[2]]) }),
    );
  }
  for (const s of stations) {
    if (s.kind === 'under' || !Number.isFinite(s.yaw)) continue;
    const l = (s.len || 160) / 2,
      dx = Math.sin(s.yaw) * l,
      dz = Math.cos(s.yaw) * l;
    near(s.x - l, s.z - l, s.x + l, s.z + l, (j) =>
      j.rail.push({
        v: false,
        r: (s.width || 18) / 2 + 3,
        p: [
          [s.x - dx, s.z - dz],
          [s.x + dx, s.z + dz],
        ],
      }),
    );
  }
  for (const l of Pn.LANDMARKS) {
    if (l.id === 'rainbow_bridge' || !l.w) continue;
    const r = Math.hypot(l.w, l.d) / 2;
    near(l.x - r, l.z - r, l.x + r, l.z + r, (j) =>
      j.pads.push({ id: l.id, x: l.x, z: l.z, yaw: l.yaw || 0, w: l.w, d: l.d }),
    );
  }
  for (const q of read('extras_foot_clear.json', []))
    if (Number.isFinite(q?.x) && q.w > 0) {
      const m = Math.hypot(q.w, q.d) / 2;
      near(q.x - m, q.z - m, q.x + m, q.z + m, (j) => j.foot.push(q));
    }
  // what the waterfront (stage 74) has built on land: walls with their promenades, single works, paths and pitches on the terrain, crowns of dikes
  const taken = (q) => {
    const b = bbox(q);
    near(b.x0, b.z0, b.x1, b.z1, (j) => j.shut.push(q.map((e) => [r2(e[0]), r2(e[1])])));
  };
  for (const q of read('extras_wfkeep.json', []))
    if (Number.isFinite(q?.x) && q.w > 0 && q.d > 0) taken(lotCorners(q.x, q.z, q.a || 0, q.w, q.d));
  for (const q of read('extras_wfdrape.json', []))
    if (q?.p?.length > 5 && q.k !== 'bar' && q.k !== 'line') {
      const o = [];
      for (let i = 0; i < q.p.length; i += 2) o.push([q.x + q.p[i] / 100, q.z + q.p[i + 1] / 100]);
      taken(orient(o));
    }
  for (const q of read('extras_wfront.json', [])) {
    const n = q?.t === 'D' ? 6 : 'LNKBO'.includes(q?.t) ? 0 : 8;
    if (!n || !q.p) continue;
    const S = [];
    for (let i = 0; i + n <= q.p.length; i += n) {
      const a = q.p[i + 2] / 1000,
        e = q.e?.[(i / n) * 3] ?? 0,
        w = n === 6 ? 2 : Math.max(q.p[i + 6], e) / 100 + 0.6;
      S.push([q.x + q.p[i] / 100, q.z + q.p[i + 1] / 100, Math.cos(a), Math.sin(a), w]);
    }
    for (let i = 1; i < S.length; i++) {
      const a = S[i - 1],
        b = S[i],
        u = n === 6 ? 2 : 0.5;
      taken(
        orient([
          [a[0] - a[2] * u, a[1] - a[3] * u],
          [b[0] - b[2] * u, b[1] - b[3] * u],
          [b[0] + b[2] * b[4], b[1] + b[3] * b[4]],
          [a[0] + a[2] * a[4], a[1] + a[3] * a[4]],
        ]),
      );
    }
  }
  // stairs of footbridges that come down on open ground (bit 4) are entrances as well
  for (const q of read('extras_footbridges.json', []))
    for (const s of q?.st || [])
      if (s[6] & 4) {
        const f = flights(q.y - s[5]).run + 1.45,
          x = q.x + s[0] + s[2] * f,
          z = q.z + s[1] + s[3] * f;
        near(x, z, x, z, (j) =>
          j.gates.push({
            x: r2(x),
            z: r2(z),
            dx: s[2],
            dz: s[3],
            y: s[5],
            lane: 2,
            max: Math.min(3, s[4] + 0.6),
            foot: q.id,
          }),
        );
      }
  for (const l of W.lakes || [])
    if (l?.poly?.length > 2) {
      const b = bbox(l.poly);
      near(b.x0, b.z0, b.x1, b.z1, (j) => j.lakes.push({ poly: l.poly, holes: l.holes, causeways: l.causeways }));
    }
  for (const r of W.rivers || [])
    if (r?.pts?.length > 1)
      for (const j of J) {
        let run = [];
        const q = r.pts;
        for (let i = 1; i < q.length; i++) {
          const a = q[i - 1],
            c = q[i],
            m = Math.max(a.w || 0, c.w || 0) / 2 + 4;
          if (
            hit(j.b, Math.min(a.x, c.x) - m, Math.min(a.z, c.z) - m, Math.max(a.x, c.x) + m, Math.max(a.z, c.z) + m)
          ) {
            if (!run.length) run.push([a.x, a.z, a.w || 6]);
            run.push([c.x, c.z, c.w || 6]);
          } else if (run.length) {
            j.rivers.push(run);
            run = [];
          }
        }
        if (run.length) j.rivers.push(run);
      }
  ctx.log('parks', J.length, 'planning');
  J.sort((a, b) => b.park.w * b.park.d - a.park.w * a.park.d);
  const out = await parallel(new URL('../lib/park-kernel.mjs', import.meta.url), J, {
    shared: { height: sharedCopy(H), water: sharedCopy(M), n: 4801 },
  });
  out.sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const o of out) if (o.err) ctx.log('PARK FAILED', o.err);
  const land = out.flatMap((o) => o.cells),
    holes = [],
    plan = [];
  for (const o of out)
    for (const p of o.holes) {
      const b = bbox(p);
      for (let j = Math.floor((b.z0 - 12 + 24000) / 500); j <= Math.floor((b.z1 + 12 + 24000) / 500); j++)
        for (let i = Math.floor((b.x0 - 12 + 24000) / 500); i <= Math.floor((b.x1 + 12 + 24000) / 500); i++)
          holes.push({ x: i * 500 - 23750, z: j * 500 - 23750, poly: p, src: 'park' });
    }
  rims(ctx, J, out);
  // outlines per 250 m: the park, and inside it what nobody strolls over: kind `water` (ponds with their islands) and `shut` (animals); `way`: approach from the street over the ground of a block
  for (const o of out)
    for (const [kind, P] of [
      [o.net.kind, o.net.poly],
      ...o.net.ponds.map((w) => ['water', w.p]),
      ...o.net.shut.map((w) => ['shut', w]),
      ...o.net.gates.filter((g) => g.over).map((g) => ['way', g.over]),
    ]) {
      const b = bbox(P);
      for (let z = Math.floor(b.z0 / 250) * 250; z < b.z1; z += 250)
        for (let x = Math.floor(b.x0 / 250) * 250; x < b.x1; x += 250) {
          let q = P;
          for (const [px, pz, nx, nz] of [
            [x, 0, 1, 0],
            [x + 250, 0, -1, 0],
            [0, z, 0, 1],
            [0, z + 250, 0, -1],
          ])
            q = q.length ? clipHalf(q, px, pz, nx, nz) : q;
          if (q.length > 2)
            plan.push({ x: x + 125, z: z + 125, id: o.id, kind, poly: q.map((v) => [r2(v[0]), r2(v[1])]) });
        }
    }
  ctx.writeExtras('parkland', land);
  ctx.writeExtras('park_plan', plan);
  ctx.writeExtras('holes', [...old, ...holes]);
  ctx.writeJSON(
    'park_marks.json',
    out.flatMap((o) => o.marks),
  );
  ctx.writeJSON(
    'park_net.json',
    out.map((o) => o.net),
  );
  const sum = (f) => out.reduce((s, o) => s + f(o), 0);
  ctx.log(
    `parks ${out.length}: ${land.length} cells ${(JSON.stringify(land).length / 1e6).toFixed(1)} MB, ${sum((o) => o.net.gates.length)} gates, ${sum((o) => o.net.paths.length)} ways, ${sum((o) => o.net.ponds.length)} ponds (${holes.length} openings), ${sum((o) => o.net.n.plants)} plants, ${sum((o) => o.net.n.props)} things, ${sum((o) => o.net.builds.length)} buildings, slowest ${Math.max(...out.map((o) => o.ms))} ms`,
  );
  void ROAD_LIST;
}
/** Between a main road and the park behind it lies levelled ground with few or no buildings: a lawn, not an asphalt yard. The old kind stays in k0, so that a second run starts from the same data. */
function rims(ctx, J, out) {
  if (!ctx.has('extras_ground.json')) return;
  const L = ctx.readJSON('extras_ground.json'),
    Bl = new Map();
  let n = 0;
  for (const j of J) {
    const net = out.find((o) => o.id === j.park.id)?.net,
      P = net?.poly;
    if (!P) continue;
    const near = (x, z) =>
      inPoly(P, x, z) ||
      P.some((a, i) => {
        const b = P[(i + 1) % P.length],
          dx = b[0] - a[0],
          dz = b[1] - a[1],
          t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
        return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < 24;
      });
    for (const b of j.blocks) {
      if (!b.g) continue;
      const q = b.q,
        A = Math.abs(area2(q)) / 2 - b.holes.reduce((v, h) => v + Math.abs(area2(h)) / 2, 0),
        all = [q, ...b.holes].flat(),
        m = all.reduce((v, p) => v + (near(p[0], p[1]) ? 1 : 0), 0);
      if (A < 200 || (m < 3 && m < all.length * 0.4)) continue;
      const bb = bbox(q);
      let c = 0;
      for (const l of j.lots)
        if (
          l[0] > bb.x0 &&
          l[0] < bb.x1 &&
          l[1] > bb.z0 &&
          l[1] < bb.z1 &&
          inPoly(q, l[0], l[1]) &&
          !b.holes.some((h) => inPoly(h, l[0], l[1]))
        )
          c += l[3] * l[4];
      if (c < A * 0.3) Bl.set(`${b.g[0]},${b.g[1]}`, 1);
    }
  }
  for (const g of L) {
    if (g.k0 !== undefined) {
      g.k = g.k0;
      delete g.k0;
    }
    if (g.k !== 7 && g.k !== 4 && g.k !== 5 && g.k !== 6 && g.k !== 8 && Bl.has(`${g.x},${g.z}`)) {
      g.k0 = g.k;
      g.k = 4;
      n++;
    }
  }
  ctx.writeExtras('ground', L);
  ctx.log('lawns between streets and parks', n);
}
const area2 = (q) =>
  q.reduce((v, p, i) => {
    const r = q[(i + 1) % q.length];
    return v + p[0] * r[1] - r[0] * p[1];
  }, 0);
