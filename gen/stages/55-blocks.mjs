// Stage 55: the land between the streets. In: net.skt, junctions.skt. Out: blocks.skt (outlines with labels, ground surfaces), terrain.f32, pads.json
// Every face of the street network becomes one or more blocks: outline along sidewalks and kerbs, minus water, parks and landmark pads. Closed city
// blocks get a ground surface through the heights of their border (core/ground.js); hills, farmland and forest edges stay open terrain.
import { HM, LAYER, ROADS as R } from '../../core/constants.js';
import { bbox, inPoly, SpatialGrid, offsetLine, signedArea } from '../../core/geo.js';
import { parallel, sharedCopy, sharedArr } from '../lib/parallel.mjs';
import { traceFaces, bounds } from '../lib/netfaces.mjs';
import { wideWater, narrowWater, reserved, touches } from '../lib/waterpoly.mjs';
import { railStrips, wayStrips } from '../lib/strips.mjs';
import { underDecks, easeMade } from '../lib/ground-ease.mjs';
import { roadWater } from '../lib/heights-water.mjs';
import { dikes } from '../lib/ground-dikes.mjs';
import * as P from '../../plan/masterplan.js';
const LAB = { water: -2, park: -3, landmark: -4, yard: -5, canal: -6, rail: -7, way: -8 };
export async function run(ctx) {
  const g = ctx.readGraph('net.skt'),
    J = ctx.readPack('junctions.skt').arrays,
    rv = ctx.readJSON('rivers.json'),
    n = HM.n,
    h = 24000,
    RW = roadWater(ctx),
    W = sharedCopy(RW.W),
    T0 = sharedCopy(ctx.readArr('terrain_raw.f32')),
    G = ctx.region;
  const pads = padHeights(g, ctx),
    F = traceFaces(g, J);
  ctx.log('faces traced', F.length);
  // ---- separate pieces of network are holes of the face around them
  const land = F.filter((f) => f.area > 1.5),
    sg = new SpatialGrid(300);
  for (const f of land) {
    f.b = bbox(f.p);
    f.holes = [];
    sg.insert(f, f.b.x0, f.b.z0, f.b.x1, f.b.z1);
  }
  let lost = 0;
  for (const o of F) {
    if (o.area > -1.5) continue;
    const [x, z] = o.p[0];
    let best = null;
    sg.query(x, z, x, z, (f) => {
      if (f.area > -o.area && (!best || f.area < best.area) && inPoly(f.p, x, z)) best = f;
    });
    if (best) best.holes.push(o);
    else lost++;
  }
  const use = land.filter((f) => !G || ctx.inRegion(f.b.x0, f.b.z0, f.b.x1, f.b.z1)).sort((a, b) => a.b.z0 - b.b.z0);
  // ---- clip polygons
  const clip = [];
  for (const w of wideWater(rv, { river: 12, sea: 6, lake: 6 }))
    clip.push({ pts: w.pts, set: 1, lab: LAB.water, b: w.b });
  for (const r of reserved())
    clip.push({
      pts: r.pts,
      set: 2,
      lab: LAB[r.kind] ?? -5,
      y: r.kind === 'landmark' && pads[r.id] !== undefined ? pads[r.id] - LAYER.BLOCK : undefined,
      b: r.b,
    });
  for (const c of narrowWater(rv))
    for (let i = 0; i + 1 < c.pts.length; i += 8) {
      const p = c.pts.slice(i, i + 9),
        w = Math.max(...c.w.slice(i, i + 9)) / 2 + 1.2,
        q = [...offsetLine(p, w), ...offsetLine(p, -w).reverse()],
        s = signedArea(q) < 0 ? q.reverse() : q;
      clip.push({ pts: s, set: 3, lab: LAB.canal, b: bbox(s) });
    }
  const Hn = ctx.height('terrain_raw.f32'),
    strips = [
      ...(ctx.has('rail.json') ? railStrips(ctx.readJSON('rail.json'), Hn, true) : []),
      ...wayStrips(g, Hn, true),
    ];
  for (const s of strips) clip.push({ pts: s.pts, set: 4, lab: s.lab, b: s.b });
  // ---- blocks, in parallel
  const jobs = [];
  let cur = [],
    pts = 0;
  const flush = () => {
    if (!cur.length) return;
    const off = [0],
      face = [0],
      Pt = [],
      L = [];
    for (const f of cur) {
      for (const r of [f, ...f.holes]) {
        for (let i = 0; i < r.p.length; i++) {
          Pt.push(r.p[i][0], r.p[i][1], r.p[i][2]);
          L.push(r.lab[i]);
        }
        off.push(L.length);
      }
      face.push(off.length - 1);
    }
    jobs.push({
      off: Uint32Array.from(off),
      face: Uint32Array.from(face),
      P: Float64Array.from(Pt),
      L: Int32Array.from(L),
    });
    cur = [];
    pts = 0;
  };
  for (const f of use) {
    cur.push(f);
    pts += f.p.length;
    if (pts > 40000) flush();
  }
  flush();
  const sh = {
      T: T0,
      Z: sharedCopy(ctx.readArr('zones.u8')),
      I: sharedCopy(ctx.readArr('intensity.u8')),
      D: sharedCopy(ctx.readArr('district.u16')),
      clip,
    },
    out = await parallel(new URL('../lib/block-kernel.mjs', import.meta.url), jobs, { shared: sh });
  const bi = [],
    bf = [],
    ro = [0],
    items = [];
  let np = 0,
    nt = 0;
  for (const o of out) {
    np += o.L.length;
    nt += o.tri.length;
  }
  const Pa = new Float64Array(np * 3),
    La = new Int32Array(np),
    yards = ctx.has('rail.json') ? ctx.readJSON('rail.json').yards || [] : [],
    TS = sharedArr(Float32Array, nt + yards.length * 18);
  np = nt = 0;
  for (const o of out) {
    const r0 = ro.length - 1;
    for (let i = 0; i < o.bi.length; i += 5)
      bi.push(o.bi[i], o.bi[i + 1], o.bi[i + 2], o.bi[i + 3] + r0, o.bi[i + 4] + r0);
    for (const v of o.bf) bf.push(v);
    for (let i = 1; i < o.ro.length; i++) ro.push(o.ro[i] + np);
    Pa.set(o.P, np * 3);
    La.set(o.L, np);
    np += o.L.length;
    TS.set(o.tri, nt);
    nt += o.tri.length;
    for (const it of o.items) items.push(it);
  }
  const go = [0],
    gp = [];
  for (const it of items) {
    if (it) {
      gp.push(it.x, it.z);
      for (const v of it.p) gp.push(v);
    }
    go.push(gp.length);
  }
  const cover = roadside(g, J, { bi, ro, go, P: Pa, L: La });
  ctx.writePack('blocks.skt', {
    meta: { labels: LAB },
    arrays: {
      ...cover,
      bi: Int32Array.from(bi),
      bf: Float64Array.from(bf),
      ro: Uint32Array.from(ro),
      P: Pa,
      L: La,
      go: Uint32Array.from(go),
      gp: Int32Array.from(gp),
    },
  });
  const gone = out.flatMap((o) => o.gone).sort((a, b) => b[2] - a[2]),
    sv = out.reduce((s, o) => s.map((v, k) => v + o.saved[k]), [0, 0, 0, 0]);
  ctx.log(
    'blocks cut where their outline retraces itself',
    sv[0],
    ', outlines repaired by leaving out points',
    sv.slice(1).join(' '),
    '; blocks given up',
    gone.length,
    'with',
    (gone.reduce((s, q) => s + q[2], 0) / 1e4).toFixed(2),
    'ha',
    gone
      .slice(0, 8)
      .map((q) => `${Math.round(q[0])},${Math.round(q[1])} ${Math.round(q[2])} m2`)
      .join(' | '),
  );
  ctx.writeJSON(
    'blocks_lost.json',
    gone.map(([x, z, a, rings]) => ({ x, z, a, rings })),
  );
  const cnt = [0, 0, 0];
  for (let i = 0; i < bi.length; i += 5) cnt[bi[i + 1]]++;
  ctx.log(
    'blocks',
    bi.length / 5,
    'levelled',
    cnt[0],
    'open',
    cnt[1],
    'farm',
    cnt[2],
    'ground triangles',
    nt / 9,
    'loose outlines',
    lost,
  );
  // ---- terrain
  const S = [];
  for (const e of g.edges) {
    const deck = e.st === 'B' && e.lvl === 0 && !e.dead;
    if (!deck && (e.st !== 'G' || !bounds(e))) continue;
    const c = e.w / 2 + Math.max(e.swL, e.swR),
      kind = deck ? 1 : e.cls === R.STAIR ? 3 : 0,
      d = deck ? 0.1 : 0;
    for (let s = 1; s < e.pts.length; s++) {
      const a = e.pts[s - 1],
        b = e.pts[s];
      S.push(a[0], a[2], a[1] - d, b[0], b[2], b[1] - d, c, kind);
    }
  } // kind: 0 road, 1 deck of a bridge (the ground only has to stay below it), 2 railway, yard, 3 stair
  for (const s of strips) {
    const d = s.kind === 'rail' ? 0.55 : 0;
    for (let i = 1; i < s.axis.length; i++) {
      const st = s.sp ? s.sp[i - 1] : s.st;
      if (st !== 'G' && st !== 'U') continue;
      const a = s.axis[i - 1],
        b = s.axis[i];
      S.push(a[0], a[2], a[1] - d, b[0], b[2], b[1] - d, s.half, 2);
    }
  } // ballast and formation are 0.62 deep
  // the ground of the rail yards is level, 0.1 m below their surface, and runs out into the land around
  yards.forEach((q, i) => {
    const c = Math.cos(q.yaw),
      s = Math.sin(q.yaw),
      y = q.y - 0.1,
      C = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([a, b]) => {
        const u = (a * q.w) / 2,
          v = (b * q.d) / 2;
        return [q.x + u * c + v * s, q.z - u * s + v * c];
      });
    [0, 1, 2, 0, 2, 3].forEach((k, m) => TS.set([C[k][0], C[k][1], y + 0.25], nt + i * 18 + m * 3));
    for (let k = 0; k < 4; k++) {
      const a = C[k],
        b = C[(k + 1) % 4];
      S.push(a[0], a[1], y - LAYER.TERRAIN_UNDER_ROAD, b[0], b[1], y - LAYER.TERRAIN_UNDER_ROAD, 0, 2);
    }
  });
  const RS = sharedArr(Float32Array, S.length);
  RS.set(S);
  const T = sharedCopy(T0),
    LO = sharedArr(Float32Array, n * n),
    IN = sharedArr(Uint8Array, n * n),
    band = [];
  for (let j = 0; j < n; j += 100) band.push({ j0: j, j1: Math.min(n, j + 100) }); // beside water the ground stays above the water level
  const DK = sharedArr(Uint8Array, n * n),
    near = dikes(RW.rv, T0, W, DK),
    WL = RW.WL,
    BL = sharedArr(Float32Array, n * n).fill(-1e9);
  for (let j = 2; j < n - 2; j++)
    for (let i = 2; i < n - 2; i++) {
      const q = j * n + i;
      if (
        !W[q] ||
        (W[q - 2] && W[q + 2] && W[q - 2 * n] && W[q + 2 * n] && W[q - 1] && W[q + 1] && W[q - n] && W[q + n])
      )
        continue;
      const l = WL[q];
      if (!(l > -1e8)) continue;
      for (let b = -2; b <= 2; b++)
        for (let a = -2; a <= 2; a++) {
          const k = q + b * n + a;
          if (a * a + b * b < 6 && !W[k] && BL[k] < l) BL[k] = l;
        }
    }
  const wet = await parallel(new URL('../lib/ground-kernel.mjs', import.meta.url), band, {
    shared: { T0, W, T, LO, RS, TS, BL, IN, DK },
  });
  ctx.log(
    'terrain points beside water that a road or block keeps below the water level:',
    wet.reduce((a, b) => a + b, 0),
  );
  for (const l of P.LANDMARKS) {
    const y = pads[l.id];
    if (y === undefined) continue;
    const c = Math.cos(l.yaw),
      s = Math.sin(l.yaw),
      Fd = 30,
      Rr = Math.hypot(l.w, l.d) / 2 + Fd;
    for (let j = Math.max(0, Math.floor((l.z - Rr + h) / 10)); j <= Math.min(n - 1, (l.z + Rr + h) / 10); j++)
      for (let i = Math.max(0, Math.floor((l.x - Rr + h) / 10)); i <= Math.min(n - 1, (l.x + Rr + h) / 10); i++) {
        const x = -h + i * 10 - l.x,
          z = -h + j * 10 - l.z,
          u = Math.abs(x * c - z * s) - l.w / 2 - 14,
          v = Math.abs(x * s + z * c) - l.d / 2 - 14,
          d = Math.hypot(Math.max(0, u), Math.max(0, v)),
          k = j * n + i;
        if (d >= Fd || W[k]) continue;
        T[k] = Math.min(LO[k], T[k] + (y + LAYER.TERRAIN_UNDER_LOT - T[k]) * (1 - d / Fd));
      }
  }
  const deck = underDecks(T, LO, W, strips),
    bank = easeMade(T, T0, W, LO, IN, 1);
  ctx.log('ground below low decks lowered:', deck, 'feet of steep banks filled up:', bank);
  const KG = new URL('../lib/ground-kernel.mjs', import.meta.url),
    XS = ribbons(S, near),
    fin = { shared: { T, W, IN, TS, XS } },
    a1 = await parallel(
      KG,
      band.map((b) => ({ fix: 1, j0: b.j0, j1: b.j1 - 1 })),
      fin,
    ),
    a2 = await parallel(
      KG,
      band.slice(0, -1).map((b) => ({ fix: 1, j0: b.j1 - 1, j1: b.j1 })),
      fin,
    );
  ctx.log(
    'places where the terrain still came through a block',
    [...a1, ...a2].reduce((a, b) => a + b, 0),
  );
  ctx.log('steep walls of cuts taken down:', easeMade(T, T0, W, LO, IN, -1));
  ctx.writeJSON('pads.json', pads);
  ctx.writeArr('terrain.f32', new Float32Array(T));
  void touches;
}
/** Triangles of the roads beside a dike, of steep roads, stairs and all bridge decks for the exact last pass: there the first guess leaves the ground as high as it may be. */
function ribbons(S, near) {
  const o = [];
  for (let i = 0; i < S.length; i += 8) {
    const dx = S[i + 3] - S[i],
      dz = S[i + 4] - S[i + 1],
      l = Math.hypot(dx, dz);
    if (
      l < 0.02 ||
      S[i + 7] === 2 ||
      (S[i + 7] === 0 && Math.abs(S[i + 5] - S[i + 2]) < 0.07 * l && !near(S[i], S[i + 1]) && !near(S[i + 3], S[i + 4]))
    )
      continue;
    const c = S[i + 6] + 0.3,
      X = (dz / l) * c,
      Z = (-dx / l) * c,
      a = S[i + 2] - 0.2,
      b = S[i + 5] - 0.2,
      x = S[i],
      z = S[i + 1],
      u = S[i + 3],
      v = S[i + 4];
    o.push(x + X, z + Z, a, u + X, v + Z, b, u - X, v - Z, b, x + X, z + Z, a, u - X, v - Z, b, x - X, z - Z, a);
  }
  const A = sharedArr(Float32Array, o.length);
  A.set(o);
  return A;
}
/** Ground height of every landmark pad: the level of the streets around it, or of the terrain where there are none. */
function padHeights(g, ctx) {
  const G = new SpatialGrid(120),
    H = ctx.height('terrain_raw.f32'),
    out = {};
  for (const e of g.edges) if (bounds(e) && e.st === 'G') for (const p of e.pts) G.insert(p, p[0], p[2], p[0], p[2]);
  for (const l of P.LANDMARKS) {
    if (l.zone === 'WATER' || !l.w || l.id === 'dam') continue;
    const c = Math.cos(l.yaw),
      s = Math.sin(l.yaw),
      R = Math.hypot(l.w, l.d) / 2 + 90,
      v = [];
    G.query(l.x - R, l.z - R, l.x + R, l.z + R, (p) => {
      const x = p[0] - l.x,
        z = p[2] - l.z,
        d = Math.hypot(Math.max(0, Math.abs(x * c - z * s) - l.w / 2), Math.max(0, Math.abs(x * s + z * c) - l.d / 2));
      if (d < 70) v.push([p[1], 1 / (d + 8) ** 2]);
    });
    let y;
    if (v.length > 5) {
      const w = v.reduce((a, q) => a + q[1], 0);
      y = v.reduce((a, q) => a + q[0] * q[1], 0) / w + 0.15;
    } else {
      const q = [];
      for (let i = -4; i <= 4; i++)
        for (let j = -4; j <= 4; j++) {
          const a = (i / 8) * l.w,
            b = (j / 8) * l.d;
          q.push(H.at(l.x + a * c + b * s, l.z - a * s + b * c));
        }
      q.sort((a, b) => a - b);
      y = q[Math.floor(q.length * 0.6)] + 0.3;
    }
    out[l.id] = +Math.max(2.2, y).toFixed(2);
  }
  return out;
}
/** Which road sides and street corners have a levelled block behind them. gi: [edge, side (0 left, 1 right), from, to] along the centre line in metres;
 *  gn: 1 for every junction arm (index as in junctions.skt aoff) whose corner towards the next arm (ascending angle) has one. */
function roadside(g, J, { bi, ro, go, P, L }) {
  const gi = [],
    gn = new Uint8Array(J.aoff[J.aoff.length - 1] || 0),
    at = (e, x, z) => {
      const p = e.pts;
      let b = 1e18,
        r = null,
        s = 0;
      for (let i = 1; i < p.length; i++) {
        const dx = p[i][0] - p[i - 1][0],
          dz = p[i][2] - p[i - 1][2],
          l = Math.hypot(dx, dz) || 1e-9,
          t = Math.max(0, Math.min(1, ((x - p[i - 1][0]) * dx + (z - p[i - 1][2]) * dz) / (l * l))),
          d = (p[i - 1][0] + dx * t - x) ** 2 + (p[i - 1][2] + dz * t - z) ** 2;
        if (d < b) {
          b = d;
          r = [s + l * t, dx / l, dz / l];
        }
        s += l;
      }
      return r;
    };
  for (let k = 0; k < bi.length / 5; k++) {
    if (go[k + 1] <= go[k]) continue;
    for (let r = bi[k * 5 + 3]; r < bi[k * 5 + 4]; r++) {
      const a = ro[r],
        n = ro[r + 1] - a,
        V = (i) => (a + (((i % n) + n) % n)) * 3,
        dir = new Map();
      for (let i = 0; i < n; i++) {
        const e = L[a + i];
        if (e < 0) continue;
        const u = V(i),
          v = V(i + 1),
          dx = P[v] - P[u],
          dz = P[v + 1] - P[u + 1],
          E = g.edges[e],
          m = at(E, (P[u] + P[v]) / 2, (P[u + 1] + P[v + 1]) / 2),
          fw = dx * m[1] + dz * m[2] > 0,
          q0 = at(E, P[u], P[u + 1])[0],
          q1 = at(E, P[v], P[v + 1])[0];
        dir.set(i, fw);
        if (Math.abs(q1 - q0) > 0.01) gi.push(e, fw ? 1 : 0, Math.min(q0, q1), Math.max(q0, q1));
      }
      for (const [i, fw] of dir) {
        let j = i + 1;
        while (j < i + n && L[a + (j % n)] === -1) j++;
        const e2 = L[a + (j % n)];
        if (e2 < 0 || (j === i + 1 && e2 === L[a + i])) continue;
        const E = g.edges[L[a + i]],
          q = g.nodes[fw ? E.b : E.a],
          s = q.edges.indexOf(e2);
        if (s >= 0) gn[J.aoff[q.id] + s] = 1;
      }
    }
  }
  return { gi: Float32Array.from(gi), gn };
}
