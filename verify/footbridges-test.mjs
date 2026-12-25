// Checks footbridges and underpasses with numbers that do not come from their planner: clear heights, stairs and columns against carriageways, tracks, lots, doors and
// other bridges, free passage on the sidewalk, step sizes, feet on the ground, openings of underpasses, drawn geometry, determinism.
//   node verify/footbridges-test.mjs [--build build] [--base build] [--data public/dev/<name>] [--list 20]
// With --data it also builds the tiles that hold a bridge and counts trees, lamps, signs and boxes of other layers that reach into the space of a bridge (extras foot_clear).
import fs from 'node:fs';
import { makeCtx } from '../gen/lib/ctx.mjs';
import { SpatialGrid, inPoly } from '../core/geo.js';
import { ROADS as R, ZONES as Z } from '../core/constants.js';
import { MeshBuilder } from '../core/meshbuilder.js';
import { openGround, groundAt } from '../core/ground.js';
import { coplanar, sanity } from '../core/lint.js';
import { flights, foldPlates, spiral, DESIGNS } from '../src/layers/footbridges-geom.js';
import layer from '../src/layers/footbridges.js';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  build = arg('build', 'build'),
  base = arg('base', 'build'),
  rd = (f) => {
    for (const d of [build, base])
      if (fs.existsSync(`${d}/${f}`)) return JSON.parse(fs.readFileSync(`${d}/${f}`, 'utf8'));
    return [];
  };
const ctx = makeCtx({ build, base, data: arg('data', 'public/data') }),
  F = rd('extras_footbridges.json'),
  clear = rd('extras_foot_clear.json'),
  g = ctx.readGraph('net.skt'),
  H = ctx.height('terrain.f32'),
  pack = ctx.readPack('buildings.skt'),
  B = pack.arrays.b_f32,
  ground = rd('extras_ground.json'),
  rail = rd('extras_rail.json'),
  sky = rd('extras_skywalks.json'),
  holes = rd('extras_holes.json').filter((h) => h.src === 'foot'),
  stations = rd('extras_stations.json');
const err = new Map(),
  fail = (k, r, v) => {
    if (!err.has(k)) err.set(k, []);
    err.get(k).push([v, r]);
  },
  stat = {},
  low = (k, v) => {
    const s = (stat[k] ||= [1e9, -1e9]);
    s[0] = Math.min(s[0], v);
    s[1] = Math.max(s[1], v);
  };
// ---- data near the bridges
const roads = new SpatialGrid(60),
  tracks = new SpatialGrid(60),
  lots = new SpatialGrid(60),
  near = new SpatialGrid(100);
for (const r of F) near.insert(r, r.x - 90, r.z - 90, r.x + 90, r.z + 90);
const by = (x, z) => {
  let n = false;
  near.query(x, z, x, z, () => {
    n = true;
  });
  return n;
};
for (const e of g.edges) {
  let s = 0;
  const P = e.pts;
  let L = 0;
  for (let i = 1; i < P.length; i++) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]);
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1],
      b = P[i],
      l = Math.hypot(b[0] - a[0], b[2] - a[2]),
      h = e.w / 2 + 8;
    let c = false;
    for (let m = Math.ceil(l / 60), q = 0; q <= m && !c; q++)
      c = by(a[0] + ((b[0] - a[0]) * q) / m, a[2] + ((b[2] - a[2]) * q) / m);
    if (l > 0 && c)
      roads.insert(
        { e, a, b, l, s, L },
        Math.min(a[0], b[0]) - h,
        Math.min(a[2], b[2]) - h,
        Math.max(a[0], b[0]) + h,
        Math.max(a[2], b[2]) + h,
      );
    s += l;
  }
}
for (const p of rail)
  for (let i = 1; i < (p.p || []).length; i++) {
    const a = p.p[i - 1],
      b = p.p[i];
    if (by(a[0], a[2]))
      tracks.insert(
        { p, a, b, h: ((p.tracks || 2) - 1) * 2 + 1.7 },
        Math.min(a[0], b[0]) - 14,
        Math.min(a[2], b[2]) - 14,
        Math.max(a[0], b[0]) + 14,
        Math.max(a[2], b[2]) + 14,
      );
  }
for (let i = 0; i < B.length; i += 9)
  if (by(B[i], B[i + 2])) {
    const q = Math.hypot(B[i + 4], B[i + 5]) / 2;
    lots.insert(
      {
        x: B[i],
        z: B[i + 2],
        c: Math.cos(B[i + 3]),
        s: Math.sin(B[i + 3]),
        w: B[i + 4] / 2,
        d: B[i + 5] / 2,
        y: B[i + 1],
      },
      B[i] - q,
      B[i + 2] - q,
      B[i] + q,
      B[i + 2] + q,
    );
  }
const blocks = new SpatialGrid(100);
for (const it of ground) {
  let q = 0;
  for (let k = 0; k < it.p.length; k += 3) q = Math.max(q, Math.abs(it.p[k]), Math.abs(it.p[k + 1]));
  q /= 100;
  let any = false;
  near.query(it.x - q, it.z - q, it.x + q, it.z + q, () => {
    any = true;
  });
  if (!any) continue;
  blocks.insert(it, it.x - q, it.z - q, it.x + q, it.z + q);
}
const seg = (x, z, a, b) => {
  const dx = b[0] - a[0],
    dz = b[2] - a[2],
    l2 = dx * dx + dz * dz || 1,
    t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / l2));
  return { d: Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t), t, y: a[1] + (b[1] - a[1]) * t };
};
/** Roads at a point: [{ e, d lateral distance, y surface, mid: between the junction areas }] */
const nearRoads = (x, z, m) => {
  const best = new Map();
  roads.query(x - 0.1, z - 0.1, x + 0.1, z + 0.1, (q) => {
    const v = seg(x, z, q.a, q.b),
      o = best.get(q.e.id);
    if (v.d < q.e.w / 2 + m && !(o && o.d <= v.d)) {
      const s = q.s + v.t * q.l,
        dx = (q.b[0] - q.a[0]) / q.l,
        dz = (q.b[2] - q.a[2]) / q.l;
      best.set(q.e.id, {
        e: q.e,
        d: v.d,
        y: v.y,
        dx,
        dz,
        sw: (x - q.a[0]) * dz - (z - q.a[2]) * dx > 0 ? q.e.swL : q.e.swR,
        mid: s > q.e.ta && s < q.L - q.e.tb,
      });
    }
  });
  return [...best.values()];
};
const roadAt = (x, z, m = 0) => nearRoads(x, z, Math.max(m, 0.01)),
  inLot = (x, z, m = 0) => {
    let v = false;
    lots.query(x - 1, z - 1, x + 1, z + 1, (b) => {
      const dx = x - b.x,
        dz = z - b.z;
      if (Math.abs(dx * b.c - dz * b.s) < b.w + m && Math.abs(dx * b.s + dz * b.c) < b.d + m) v = true;
    });
    return v;
  };
const TIN = new Map(),
  inBlock = (x, z) => {
    let y = null;
    blocks.query(x, z, x, z, (it) => {
      if (!TIN.has(it)) TIN.set(it, openGround(it));
      const v = groundAt(TIN.get(it), x, z);
      if (Number.isFinite(v)) y = v;
    });
    return y;
  },
  inRail = (x, z, y) => {
    let v = false;
    tracks.query(x, z, x, z, (q) => {
      if (q.p.st === 'T') return;
      const s = seg(x, z, q.a, q.b);
      if (s.d < q.h && y - s.y < 4 && y - s.y > -3) v = true;
    });
    return v;
  };
const grid = (P, step, fn) => {
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9;
  for (const [x, z] of P) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  }
  for (let x = x0; x <= x1; x += step) for (let z = z0; z <= z1; z += step) if (inPoly(P, x, z)) fn(x, z);
};
// ---- each bridge
const kinds = {},
  tri = [[], [], []];
let spanM = 0,
  stairs = 0;
for (const r of F) {
  kinds[r.k] = (kinds[r.k] || 0) + 1;
  for (const w of sky) {
    const P = w.p?.length ? w.p : [[w.x, 0, w.z]];
    for (const p of P)
      if (Math.hypot(p[0] - r.x, p[2] - r.z) < 60) {
        fail('closer than 60 m to a walkway network', r, 0);
        break;
      }
  }
  for (const lod of [0, 1, 2]) {
    const M = {},
      out = {
        mesh: (b = 'city') => (M[b] ||= new MeshBuilder().translate(-r.x, 0, -r.z)),
        walk() {},
        block(b) {
          if (!Object.values(b).every(Number.isFinite)) fail('solid box with NaN', r, 0);
        },
        extra() {},
        inst() {},
      };
    layer.build({ meta: { footbridges: [r] }, inCell: () => true }, lod, out);
    let n = 0;
    for (const b of Object.values(M)) {
      const m = b.finish();
      if (!m) continue;
      n += m.idx.length / 3;
      if (sanity(m).nan) fail('NaN in the mesh', r, lod);
      const c = coplanar(m, { minArea: 0.01 });
      if (c.pairs) fail('coplanar faces within a bridge, lod ' + lod, r, c.area);
    }
    tri[lod].push(n);
  }
  if (r.k === 'under') {
    const at = (u, v) => [r.x + r.ux * u + r.uz * v, r.z + r.uz * u - r.ux * v];
    if (r.ce - r.f < 2.3) fail('passage lower than 2.3 m', r, r.ce - r.f);
    for (const [u0, v0, u1, v1] of r.rm)
      for (let i = 0; i <= 8; i++)
        for (let j = 0; j <= 30; j++) {
          const [x, z] = at(u0 + ((u1 - u0) * i) / 8, v0 + ((v1 - v0) * j) / 30),
            y = H.at(x, z);
          low('underpass: earth above the ceiling (m)', y - r.ce);
          if (y < r.ce + 0.1) fail('ceiling of an underpass above the ground', r, y - r.ce);
          for (const q of roadAt(x, z))
            if (q.e.st !== 'T' && q.y > r.f - 1 && q.y < r.ce + 0.4)
              fail('road surface too close to an underpass', r, q.y - r.ce);
        }
    for (const [u0, u1, v0, v1, y] of r.en) {
      stairs++;
      const h = y + 0.08 - r.f,
        f = flights(h);
      if (Math.abs(Math.abs(u1 - u0) - f.run) > 0.01) fail('stairs of an underpass do not fit its opening', r, f.run);
      low('underpass: step height (m)', f.r);
      for (let i = 0; i <= 10; i++)
        for (const v of [v0 - Math.sign(v0) * 0.2, (v0 + v1) / 2, v1]) {
          const [x, z] = at(u0 + ((u1 - u0) * i) / 10, v);
          if (roadAt(x, z).some((q) => q.e.st !== 'T')) fail('underpass opening in a carriageway', r, 0);
          if (inLot(x, z, 0.3)) fail('underpass opening in a lot', r, 0);
          if (inRail(x, z, y)) fail('underpass opening on a track', r, 0);
          const b = i > 0 && i < 10 && v === (v0 + v1) / 2 ? inBlock(x, z) : null;
          if (b !== null) fail('block ground not opened above a stair', r, 0);
          if (i > 0 && i < 10 && v === (v0 + v1) / 2 && !holes.some((o) => inPoly(o.poly, x, z)))
            fail('no terrain opening above a stair', r, 0);
        }
      for (const v of [v0, (v0 + v1) / 2, v1]) {
        const [x, z] = at(u1 + Math.sign(u1 - u0) * 1, v),
          b = inBlock(x, z) ?? H.at(x, z);
        low('underpass: threshold above the ground (m)', y + 0.08 - b);
        if (y + 0.08 - b < -0.02 || y + 0.08 - b > 0.45)
          fail('threshold of an underpass not on the ground', r, y + 0.08 - b);
      }
    }
    continue;
  }
  const O = r.o.map(([x, z]) => [r.x + x, r.z + z]),
    U = r.y - r.t,
    need = r.zn === Z.VERTICAL ? 5.5 : 4.7;
  for (const s of r.sp) {
    const l = Math.hypot(s[2] - s[0], s[3] - s[1]);
    spanM += l;
    low('span (m)', l);
    if (l > 75) fail('span longer than 75 m', r, l);
  }
  grid(O, 0.6, (x, z) => {
    for (const q of roadAt(x, z)) {
      if (q.e.st === 'T') continue;
      if (q.e.st === 'B' || q.e.lvl > 0) {
        if (q.y > r.y && q.y < r.y + 4.2) fail('deck under a low road bridge', r, q.y - r.y);
        if (q.y > r.y - 1) continue;
      }
      const c = U - q.y;
      low('clear height above roads (m)', c);
      if (c < need - 0.01) fail('clear height above a road below ' + need, r, c);
    }
    tracks.query(x, z, x, z, (q) => {
      const v = seg(x, z, q.a, q.b);
      if (q.p.st === 'T' || v.d > q.h) return;
      if (v.y > r.y) {
        if (v.y < r.y + 4) fail('deck under a low railway', r, v.y - r.y);
        return;
      }
      low('clear height above tracks (m)', U - v.y);
      if (U - v.y < 6.5) fail('clear height above a track below 6.5', r, U - v.y);
    });
    if (inLot(x, z)) {
      fail('deck above a lot', r, 0);
    }
  });
  for (const [x, z, yg, , ux, uz] of r.co || []) {
    for (const [i, j] of [
      [0, 0],
      [0.4, 0.4],
      [-0.4, 0.4],
      [0.4, -0.4],
      [-0.4, -0.4],
    ]) {
      const X = r.x + x + ux * i + uz * j,
        Q = r.z + z + uz * i - ux * j;
      for (const q of roadAt(X, Q))
        if (q.e.st !== 'T' && q.e.st !== 'B' && q.mid && q.d > (q.e.med >= 2 ? q.e.med / 2 - 0.2 : 0))
          fail('column in a carriageway', r, q.d);
      if (inLot(X, Q)) fail('column in a lot', r, 0);
      if (inRail(X, Q, yg)) fail('column on a track', r, 0);
    }
    let h = inBlock(r.x + x, r.z + z) ?? H.at(r.x + x, r.z + z);
    for (const q of nearRoads(r.x + x, r.z + z, 8)) if (q.d < q.e.w / 2 + q.sw && q.e.st === 'G') h = q.y + 0.15;
    low('column base above the ground (m)', yg - h);
    if (yg - h > 0.35 || yg - h < -1) fail('column does not stand on the ground', r, yg - h);
  }
  for (const [x, z, dx, dz, w, yb, bits] of r.st || []) {
    stairs++;
    const f = flights(r.y - yb);
    low('step height (m)', f.r);
    low('stair run (m)', f.run);
    if (f.r > 0.165 || f.r < 0.1) fail('step height', r, f.r);
    let since = 0;
    for (const p of f.parts)
      if (p[4]) {
        since = p[3] - p[1];
        if (since > 3.1) fail('more than 3 m without a landing', r, since);
      }
    const P = (u, v) => [r.x + x + dx * u + dz * v, r.z + z + dz * u - dx * v];
    for (let u = 0.2; u <= f.run + 1.2; u += 0.4)
      for (const v of [-w / 2, 0, w / 2]) {
        const [X, Q] = P(u, v);
        for (const q of roadAt(X, Q))
          if (q.e.st !== 'T' && q.e.st !== 'B' && q.e.w / 2 - q.d > 0.02) {
            fail(q.mid ? 'stair in a carriageway' : 'stair in a junction area', r, q.e.w / 2 - q.d);
          }
        if (inLot(X, Q, 0.2)) fail('stair in a lot', r, 0);
        if (inRail(X, Q, yb)) fail('stair on a track', r, 0);
      }
    if (!(bits & 4))
      for (let u = 1; u <= f.run; u += 1) {
        const [X, Q] = P(u, 0);
        for (const q of roadAt(X, Q, 9)) {
          if (!q.mid || q.e.st !== 'G' || q.e.cls > R.COLLECTOR || Math.abs(q.dx * dz - q.dz * dx) > 0.05) continue;
          const sw = q.sw,
            off = q.d - q.e.w / 2;
          if (off > sw) continue;
          const free = sw - off - w / 2;
          low('free passage beside stairs (m)', free);
          if (free < 1.45) fail('less than 1.5 m free beside a stair', r, free);
          break;
        }
      }
    for (const v of [-w / 2, 0, w / 2]) {
      const [X, Q] = P(f.run + 0.5, v);
      let y = H.at(X, Q),
        kind = 'terrain';
      const b = inBlock(X, Q);
      if (b !== null) {
        y = b;
        kind = 'block';
      }
      for (const q of nearRoads(X, Q, 8))
        if (q.d < q.e.w / 2 + q.sw && q.e.st === 'G') {
          y = q.y + 0.15;
          kind = 'sidewalk';
        }
      low(`foot above ${kind} (m)`, yb - y);
      if (yb - y > 0.4 || yb - y < -0.12) fail(`foot of a stair not on the ${kind}`, r, yb - y);
    }
  }
  for (const f of r.fr || []) {
    const p = foldPlates(f, r.y).at(-1);
    low('ramp foot above ground (m)', p[5] - H.at(r.x + p[3], r.z + p[4]));
    for (const q of foldPlates(f, r.y))
      if (!q[7]) {
        const s = Math.abs(q[5] - q[2]) / Math.hypot(q[3] - q[0], q[4] - q[1]);
        if (s > 0.0851) fail('ramp steeper than 1 to 12', r, s);
      }
  }
  for (const s of r.sr || []) {
    const G = spiral(s, r.y),
      sl = (r.y - G.yg) / (G.A * G.r);
    low('slope of spiral ramps', sl);
    if (sl > 0.0851) fail('ramp steeper than 1 to 12', r, sl);
  }
  for (const s of stations)
    if (s.kind !== 'under')
      for (const e of s.exits || [])
        for (const [x, z, dx, dz, w, yb] of r.st || []) {
          const u = (e.x - r.x - x) * dx + (e.z - r.z - z) * dz,
            v = Math.abs((e.x - r.x - x) * dz - (e.z - r.z - z) * dx);
          if (u > -1 && u < flights(r.y - yb).run + 1 && v < w / 2 + 1.2)
            fail('stair in front of a station exit', r, v);
        }
}
for (let i = 0; i < F.length; i++)
  for (let j = i + 1; j < F.length; j++)
    if (Math.hypot(F[i].x - F[j].x, F[i].z - F[j].z) < 90) fail('two bridges closer than 90 m', F[i], 0);
if (F.length && !clear.length) fail('no foot_clear boxes', F[0], 0);
// ---- other layers in the space of the bridges
if (process.argv.includes('--data') && F.length) {
  const { loadLayers, parseTile, tileView, buildCell } = await import('../src/engine/build.js'),
    { loadRegistry } = await import('../src/buildings/index.js'),
    data = arg('data'),
    world = JSON.parse(fs.readFileSync(data + '/world.json', 'utf8')),
    reg = await loadRegistry(),
    use = 'vegetation,furniture,signage,streetscape,kerbside,parks'.split(','),
    all = await loadLayers(use),
    L = all.layers,
    hit = {},
    tiles = [...new Set(F.map((r) => `${Math.floor((r.x + 24000) / 500)}_${Math.floor((r.z + 24000) / 500)}`))].filter(
      (k) => fs.existsSync(`${data}/tiles/${k}.skt`),
    ),
    max = +arg('tiles', 24);
  for (const k of tiles.slice(0, max)) {
    const t = parseTile(fs.readFileSync(`${data}/tiles/${k}.skt`));
    for (const q of [0, 1, 2, 3])
      for (const l of L) {
        let c;
        const v = tileView(t, 0, q, world.archetypes);
        try {
          c = buildCell(v, [l], reg);
        } catch {
          continue;
        }
        const pts = [];
        for (const [id, d] of Object.entries(c.inst || {}))
          for (let i = 0; i + 5 < d.length; i += 6)
            pts.push([id, d[i] + (v.ox ?? v.cx ?? 0), d[i + 1], d[i + 2] + (v.oz ?? v.cz ?? 0)]);
        for (const b of clear) {
          if (b.y > 1e5) continue;
          const s = Math.sin(b.yaw),
            co = Math.cos(b.yaw);
          for (const [id, x, y, z] of pts) {
            const u = (x - b.x) * s + (z - b.z) * co,
              v = (x - b.x) * co - (z - b.z) * s;
            if (Math.abs(u) < b.d / 2 && Math.abs(v) < b.w / 2 && y < b.y + 1 && y > b.y - 8) {
              const n = `${l.id}:${id}`;
              hit[n] = (hit[n] || 0) + 1;
            }
          }
        }
      }
  }
  console.log(
    `other layers inside foot_clear boxes, ${Math.min(max, tiles.length)} tiles:`,
    JSON.stringify(
      Object.fromEntries(
        Object.entries(hit)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 12),
      ),
    ),
  );
}
// ---- report
const avg = (a) => Math.round(a.reduce((x, y) => x + y, 0) / Math.max(1, a.length)),
  ds = {};
for (const r of F) if (r.k !== 'under') ds[DESIGNS[r.ds]] = (ds[DESIGNS[r.ds]] || 0) + 1;
console.log(
  `${F.length} places ${JSON.stringify(kinds)}, designs ${JSON.stringify(ds)}, ${stairs} stairs, ${Math.round(spanM)} m of spans, ${clear.length} clear boxes, ${holes.length} openings`,
);
console.log(
  'triangles per bridge (mean / largest):',
  tri.map((t, i) => `lod${i} ${avg(t)}/${Math.max(0, ...t)}`).join('  '),
);
for (const [k, [a, b]] of Object.entries(stat)) console.log(`  ${k}: ${a.toFixed(2)} to ${b.toFixed(2)}`);
let bad = 0;
for (const [k, l] of [...err].sort((a, b) => b[1].length - a[1].length)) {
  const s = new Set(l.map((q) => q[1]));
  bad += s.size;
  const w = [...s]
    .slice(0, +arg('list', 3))
    .map((r) => `#${r.id} ${r.k} (${r.x},${r.z}) ${Number(l.find((q) => q[1] === r)[0]).toFixed(2)}`);
  console.log(`FAIL ${k}: ${s.size} places, ${l.length} points   ${w.join('  ')}`);
}
console.log(bad ? `${bad} problems` : 'all footbridge checks passed');
process.exit(bad ? 1 : 0);
