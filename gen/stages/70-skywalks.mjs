// Stage 70: elevated walkways between buildings (Hong Kong Central, Shinjuku) and the hillside escalator.
// Networks are planned by rules in gen/lib/skywalk-*.mjs, one job per area. In: net.skt, junctions.skt, buildings.skt, terrain, zones, extras_rail.json,
// extras_stations.json. Out, as extras by tile:
//   skywalks   pieces of walkway, all with p = [[x, y, z]...] (height of the floor) and w (width); the fields of every kind are listed in src/layers/skywalks.js
//   sky_clear  { x, z, cx, cz, yaw, w, d, y0, y1 }: boxes that lamps, trees, signals and signs leave free (x, z lie in the tile, cx, cz is the middle of the box)
//   skydoors   { x, z, lx, lz, lot, s, u, y, w, k }: doors of buildings on the walkway level. lot = number of the building in buildings.skt, s = side f b l r, u = metres along the
//              wall from its middle, y = height of the floor, k = 'wall' | 'terrace' | 'hall',
//              n = outward direction of the wall (doors of walkways and of station halls); a hall has its station number as lot; terrace doors of a house in another tile are repeated there with far: 1 and the place of the door in dx, dz
// and skywalks.json with the networks for verify/skywalks-test.mjs.
import { DISTRICTS } from '../../plan/masterplan.js';
import { LANDMARKS } from '../../plan/landmarks.js';
import { ZONE_LIST } from '../../core/constants.js';
import { armsOf } from '../lib/netfaces.mjs';
import { parallel, sharedCopy } from '../lib/parallel.mjs';
import { kindOf } from '../../src/layers/rail-geom.js';
import { Path } from '../../src/layers/rail-path.js';
import { design, layout, slabLow } from '../../src/layers/rail-station.js';

// [district or station hub, buildings to connect, radius, designs that may be used there (1 to 7, see src/layers/skywalks.js), round bridge, tubes between towers]
const AREAS = [
  { d: '鹭湾', n: 38, r: 760, ds: [2, 1, 3], tubes: 6 },
  { d: '湾仔町', n: 28, r: 640, ds: [2, 7, 6], tubes: 2 },
  { d: '汐见町', n: 34, r: 720, ds: [1, 3, 6], ring: 1, tubes: 5 },
  { d: '西京', n: 38, r: 760, ds: [4, 1, 6], ring: 1, tubes: 5, decks: 3 },
  { d: '丸台', n: 38, r: 800, ds: [3, 1, 4], ring: 1, tubes: 6 },
  { d: '北苑', n: 22, r: 560, ds: [7, 4, 6], ring: 1, tubes: 1, decks: 1 },
  ...['坂谷', '鹿野', '电气町', '银汐', '鹤崎'].map((hub, i) => ({
    hub,
    n: 18,
    r: 430,
    ds: [
      [4, 6, 1],
      [7, 2, 4],
      [1, 7, 6],
      [6, 1, 3],
      [4, 2, 6],
    ][i],
    ring: 1,
    tubes: 1,
    decks: [2, 1, 0, 0, 2][i],
  })),
];
export const areasOf = (stations) =>
  AREAS.map((a) => {
    if (a.hub) {
      const s = stations
        .filter((q) => q.name === a.hub)
        .sort((p, q) => (q.rank || 0) - (p.rank || 0) || (p.kind === 'elevated' ? -1 : 1))[0];
      return s && { ...a, name: a.hub, x: s.x, z: s.z, hx: s.x, hz: s.z };
    }
    const d = DISTRICTS.find((q) => q.zh === a.d);
    if (!d) return null;
    const { x, z } = d,
      near = stations
        .map((s) => ({ s, v: (s.rank || 0) * 260 + (s.kind === 'elevated' ? 150 : 0) - Math.hypot(s.x - x, s.z - z) }))
        .filter((q) => Math.hypot(q.s.x - x, q.s.z - z) < (d.r || 800) + 250)
        .sort((p, q) => q.v - p.v)[0]?.s,
      k = near ? 0.45 : 0;
    return {
      ...a,
      name: a.d,
      x: x + ((near?.x ?? x) - x) * k,
      z: z + ((near?.z ?? z) - z) * k,
      hx: near?.x ?? x,
      hz: near?.z ?? z,
      cx: 2 * x - (near?.x ?? x) * 0.6 - x * 0.4,
      cz: 2 * z - (near?.z ?? z) * 0.6 - z * 0.4,
    }; // cx, cz: the other side of the middle, for a second network
  }).filter(Boolean);

/** Doors in the walls below the platforms of elevated stations. The walls come from the same functions as the drawing (concourse() in rail-station.js). */
export function hallsOf(pieces, T) {
  const out = [];
  for (const pc of pieces) {
    if ((pc.st !== 'V' && pc.st !== 'B') || pc.kind === 'tram' || pc.kind === 'monorail' || !pc.sta?.length) continue;
    const P = new Path(pc);
    if (!P.ok) continue;
    for (const st of P.sta) {
      if (st.kind !== 'elevated') continue;
      try {
        const D = design(P, st, pc.kind, pc.line),
          Y = layout(P, st, pc.kind),
          low = slabLow(pc.kind),
          k = kindOf(pc.kind),
          doors = [],
          c = st.c;
        if (!(D.cc > 14)) continue;
        const off = Array.from({ length: P.tracks }, (_, i) => P.offI(i, c));
        for (const u of [15, -25, 25, -15, 35, -35, 5]) {
          const s = c + u;
          if (Math.abs(u) > D.cc - 4 || s < P.s0 + 6 || s > P.s1 - 6) continue;
          const m = P.at(s),
            WL = Math.min(off[0] + k.out, m.L) - 1.2,
            WR = Math.min(-off[off.length - 1] + k.out, m.R) - 1.2,
            oL = Y.L ? Y.L.hi : WL,
            oR = Y.R ? -Y.R.lo : WR;
          let g = -1e9;
          for (const d of [oL, WL, 0, -WR, -oR]) {
            const p = P.pt(s, d);
            g = Math.max(g, T.at(p[0], p[2]));
          }
          for (const [sd, W, o] of [
            [1, WL, oL],
            [-1, WR, oR],
          ]) {
            const p = P.pt(s, sd * W);
            if (doors.filter((q) => q.sd === sd).length > 2) continue;
            doors.push({
              sd,
              x: p[0],
              z: p[2],
              nx: m.nx * sd,
              nz: m.nz * sd,
              cov: Math.max(0, o - W),
              low: m.y + low,
              y0: g + 0.12,
            });
          }
        }
        if (doors.length) {
          const q = P.at(c);
          out.push({
            id: st.id,
            name: st.name,
            x: q.x,
            z: q.z,
            rank: st.rank || 1,
            low: Math.min(...doors.map((d) => d.low)),
            y0: Math.max(...doors.map((d) => d.y0)),
            doors,
          });
        }
      } catch {
        /* a station that cannot be measured gets no door */
      }
    }
  }
  return out;
}

/** Everything the planner needs, and `cutout(x0, z0, x1, z1)` = the part of it inside a rectangle. Also used by verify/skywalks-test.mjs. Null when the city is not there yet. */
export function load(ctx) {
  const get = (f, d) => {
    try {
      return f() ?? d;
    } catch (e) {
      ctx.log('skywalks: missing input', String(e.message).slice(0, 90));
      return d;
    }
  };
  const stations = get(() => ctx.readJSON('extras_stations.json'), []),
    g = get(() => ctx.readGraph('net.skt'), null),
    B = get(() => ctx.readPack('buildings.skt'), null);
  if (!g || !B) return null;
  const J = get(() => ctx.readPack('junctions.skt').arrays, null),
    rails = get(() => ctx.readJSON('extras_rail.json'), []),
    H = ctx.height('terrain.f32');
  const F = B.arrays.b_f32,
    U = B.arrays.b_u32,
    names = B.meta.archetypes,
    shared = {
      T: sharedCopy(ctx.readArr('terrain.f32')),
      W: sharedCopy(ctx.readArr('water_mask.u8')),
      Z: sharedCopy(ctx.readArr('zones.u8')),
    };
  const lotOf = (i) => {
    const o = i * 9,
      f = U[i * 3 + 2];
    return {
      id: i,
      x: F[o],
      y: F[o + 1],
      z: F[o + 2],
      yaw: F[o + 3],
      w: F[o + 4],
      d: F[o + 5],
      h: F[o + 6],
      drop: F[o + 7],
      front: F[o + 8],
      arch: names[U[i * 3]],
      seed: U[i * 3 + 1],
      floors: f & 255,
      zone: ZONE_LIST[(f >>> 8) & 255]?.key,
      int: ((f >>> 16) & 255) / 255,
      flags: f >>> 24,
    };
  };
  const cutout = (x0, z0, x1, z1) => {
    const inB = (x, z, m = 0) => x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m,
      edges = [],
      nodes = [],
      keep = new Set();
    for (const e of g.edges) {
      const a = g.nodes[e.a],
        b = g.nodes[e.b];
      if (!inB(a.x, a.z, 60) && !inB(b.x, b.z, 60) && !e.pts.some((p) => inB(p[0], p[2]))) continue;
      keep.add(e.a);
      keep.add(e.b);
      edges.push({
        id: e.id,
        a: e.a,
        b: e.b,
        cls: e.cls,
        w: e.w,
        swL: e.swL,
        swR: e.swR,
        med: e.med,
        st: e.st,
        lvl: e.lvl,
        nm: g.names[e.name] || '',
        x: e.x || {},
        ta: e.ta || 0,
        tb: e.tb || 0,
        p: e.pts,
      });
    }
    const have = new Set(edges.map((e) => e.id));
    for (const i of keep) {
      const n = g.nodes[i],
        poly = [];
      if (J) for (let k = J.off[i]; k < J.off[i + 1]; k++) poly.push([J.P[k * 2], J.P[k * 2 + 1]]);
      nodes.push({
        id: i,
        x: n.x,
        y: n.y,
        z: n.z,
        kind: n.kind,
        ctrl: n.ctrl,
        ex: n.ex,
        arms: get(() => armsOf(g, n), []).filter((a) => have.has(a.e)),
        poly,
      });
    }
    const lots = [];
    for (let i = 0; i < F.length / 9; i++) if (inB(F[i * 9], F[i * 9 + 2])) lots.push(lotOf(i));
    const near = rails.filter((q) => q.p?.some((p) => inB(p[0], p[2], 120)));
    return {
      nodes,
      edges,
      lots,
      rails: near,
      stations: stations.filter((s) => inB(s.x, s.z, 200)),
      pads: LANDMARKS.filter((l) => l.w && l.d && inB(l.x, l.z, 250)).map((l) => ({
        id: 'L:' + l.id,
        x: l.x,
        z: l.z,
        yaw: l.yaw || 0,
        w: l.w,
        d: l.d,
        h: l.h,
      })),
      halls: hallsOf(near, H),
    };
  };
  return { shared, cutout, stations };
}

export async function run(ctx) {
  const P = plan(ctx);
  if (!P) return;
  write(ctx, await parallel(new URL('../lib/skywalk-kernel.mjs', import.meta.url), P.jobs, { shared: P.shared }));
}
/** The jobs of a run, one per area. Null when the city is not there yet (empty extras are written then). */
export function plan(ctx) {
  const L = load(ctx);
  if (!L) {
    for (const k of ['skywalks', 'sky_clear', 'skydoors']) ctx.writeExtras(k, []);
    ctx.writeJSON('skywalks.json', { nets: [] });
    return null;
  }
  const { shared, cutout, stations } = L;
  const areas = areasOf(stations).filter((a) => ctx.inRegion(a.x - a.r, a.z - a.r, a.x + a.r, a.z + a.r)),
    wantHill = ctx.inRegion(-18200, 6900, -15600, 9900);
  const jobs = areas.map((a) => ({
    kind: 'net',
    area: a,
    A: cutout(a.x - a.r - 130, a.z - a.r - 130, a.x + a.r + 130, a.z + a.r + 130),
  }));
  if (wantHill)
    jobs.push({ kind: 'hill', area: { name: '半山', ...hillEnds() }, A: cutout(-18300, 6900, -15600, 9600) });
  ctx.log('skywalks: areas', areas.map((a) => a.name).join(' '), wantHill ? '+ hillside escalator' : '');
  jobs.sort((a, b) => b.A.lots.length - a.A.lots.length);
  return { jobs, shared };
}
/** Joins the results of the jobs and writes the extras. */
export function write(ctx, R) {
  const items = [],
    clear = [],
    doors = [],
    nets = [];
  for (const r of R) {
    for (const l of r.log) ctx.log('  ' + l);
    const k = nets.length;
    for (const it of r.items) {
      it.N = k + (it.part || 0);
      delete it.part;
      items.push(it);
    }
    for (const c of r.clear) clear.push(c);
    for (const d of r.doors) doors.push(d);
    nets.push(...(r.nets || []));
  }
  // boxes that reach into other tiles are listed in all of them, with a place (x, z) inside the tile
  const spread = [];
  for (const c of clear) {
    const e = Math.hypot(c.w, c.d) / 2,
      t = (v) => Math.floor((v + 24000) / 500);
    for (let j = t(c.z - e); j <= t(c.z + e); j++)
      for (let i = t(c.x - e); i <= t(c.x + e); i++) {
        const x0 = i * 500 - 24000,
          z0 = j * 500 - 24000,
          x = Math.max(x0 + 0.1, Math.min(x0 + 499.9, c.x)),
          z = Math.max(z0 + 0.1, Math.min(z0 + 499.9, c.z));
        spread.push({ x: r2(x), z: r2(z), cx: c.x, cz: c.z, yaw: c.yaw, w: c.w, d: c.d, y0: c.y0, y1: c.y1 });
      }
  }
  // doors of a house whose middle lies in another tile are listed there too (far: 1, x and z = the house, dx and dz = the door), because the house is drawn there
  const tileOf = (x, z) => Math.floor((x + 24000) / 500) + '_' + Math.floor((z + 24000) / 500),
    nd = doors.length;
  for (const d of doors.slice())
    if (d.k === 'terrace' && tileOf(d.x, d.z) !== tileOf(d.lx, d.lz))
      doors.push({ ...d, x: d.lx, z: d.lz, dx: d.x, dz: d.z, far: 1 });
  ctx.writeExtras('skywalks', items);
  ctx.writeExtras('sky_clear', spread);
  ctx.writeExtras('skydoors', doors);
  ctx.writeJSON('skywalks.json', { nets });
  ctx.log(`skywalks: ${nets.length} networks, ${items.length} pieces, ${nd} doors, ${spread.length} clearance boxes`);
}
const r2 = (v) => Math.round(v * 100) / 100;
/** From where to where the hillside escalator climbs: middle of 鹭湾 and of 半山. */
function hillEnds() {
  const f = (n) => {
    const d = DISTRICTS.find((q) => q.zh === n);
    return d ? [d.x, d.z, d.r || 900] : null;
  };
  return { low: f('鹭湾'), high: f('半山') };
}
