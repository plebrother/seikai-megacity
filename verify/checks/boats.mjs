// Ships and boats: every route of the browser's harbour master (src/systems/boats.routes.js) against the artifacts of the generator: water_mask.u8, water_level.f32 and terrain.f32 (10 m grids),
// net.skt and rail.json for the bridges. Then hours of traffic: no contacts, no crowding, nobody held up for long. The older tool verify/boats.mjs judges by the water of the browser; this check does not use it.
import fs from 'node:fs';
import path from 'node:path';
import { decodePack } from '../../core/pack.js';
import { RoadGraph } from '../../core/graph.js';
import { HeightField } from '../../core/heightfield.js';
import { ROADS as R } from '../../core/constants.js';
import { buildWater } from '../../src/systems/water-geometry.js';
import { planBoats } from '../../src/systems/boats.routes.js';
import { Traffic } from '../../src/systems/boats.sim.js';
import { props } from '../../src/props/boats.js';
export const title = 'boats: water under the keel, bridges, berths, contacts';

const { hypot, min, max, floor, sin, cos, abs } = Math,
  HALF = 24000,
  HULL = [-0.42, -0.2, 0, 0.2, 0.42];
export async function check({ build, data, log }) {
  const file = (n) => [build, 'build'].map((d) => path.join(d, n)).find((f) => fs.existsSync(f)),
    raw = (n, T) => {
      const b = fs.readFileSync(file(n));
      return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
    },
    rd = (n) => JSON.parse(fs.readFileSync(path.join(data, n))),
    opt = (n, d) => {
      const f = path.join(data, n);
      return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : d;
    },
    F = new Map(),
    fail = (what, at, value, limit) => {
      const q = F.get(what) || [];
      if (!q.length) F.set(what, q);
      q.push({ what, at: at.map(Math.round), value: typeof value === 'number' ? +value.toFixed(2) : value, limit });
    };
  // ---- the water of the generator
  const mask = raw('water_mask.u8', Uint8Array),
    level = raw('water_level.f32', Float32Array),
    ter = raw('terrain.f32', Float32Array),
    n = Math.round(Math.sqrt(mask.length)),
    nt = Math.round(Math.sqrt(ter.length)),
    res = (2 * HALF) / (n - 1),
    fine = new HeightField(ter, nt, (2 * HALF) / (nt - 1)),
    idx = (v) => max(0, min(n - 1, Math.round((v + HALF) / res)));
  /** [water level, kind], null on land. The mask has a step of 10 m: the nearest water within one step counts. */
  const water = (x, z) => {
    if (z > HALF - 20 || abs(x) > HALF - 20) return [0, 1];
    const i = idx(x),
      j = idx(z);
    if (mask[j * n + i]) return [level[j * n + i], mask[j * n + i]];
    let b = null,
      m = 11 * 11;
    for (let v = max(0, j - 1); v <= min(n - 1, j + 1); v++)
      for (let u = max(0, i - 1); u <= min(n - 1, i + 1); u++) {
        if (!mask[v * n + u]) continue;
        const d = (u * res - HALF - x) ** 2 + (v * res - HALF - z) ** 2;
        if (d < m) {
          m = d;
          b = [level[v * n + u], mask[v * n + u]];
        }
      }
    return b;
  };
  // ---- bridges: every road and railway that is not on the ground, where there is water below
  const B = new Map(),
    put = (x, z, y, half, what) => {
      const k = floor(x / 25) * 4096 + floor(z / 25);
      let l = B.get(k);
      if (!l) B.set(k, (l = []));
      l.push([x, z, y, half, what]);
    };
  let bridges = 0;
  const span = (p, half, thick, what) => {
    let any = false;
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1],
        b = p[i],
        l = hypot(b[0] - a[0], b[2] - a[2]),
        m = Math.ceil(l / 5);
      for (let k = 0; k < m; k++) {
        const u = (k + 0.5) / m,
          x = a[0] + (b[0] - a[0]) * u,
          z = a[2] + (b[2] - a[2]) * u,
          w = mask[idx(z) * n + idx(x)];
        if (!w) continue;
        const y = a[1] + (b[1] - a[1]) * u;
        if (y < level[idx(z) * n + idx(x)] - 1) continue;
        any = true;
        put(x, z, y - thick, half, what);
      }
    }
    if (any) bridges++;
  };
  const g = RoadGraph.decode(fs.readFileSync(file('net.skt')));
  for (const e of g.edges)
    if (!e.dead && e.st !== 'T' && e.st !== 'U')
      span(e.pts, e.w / 2, e.cls <= R.EXPRESSWAY + 1 ? 1.6 : 0.8, 'road ' + e.id);
  const rl = JSON.parse(fs.readFileSync(file('rail.json')));
  for (const l of rl.lines || []) {
    const p = l.pts,
      st = l.st;
    if (!Array.isArray(p)) continue;
    let run = [];
    const end = () => {
      if (run.length > 1) span(run, 5, 1.5, 'railway ' + l.id);
      run = [];
    };
    p.forEach((q, i) => {
      const s =
        typeof st === 'string' ? st[i] : (st || []).find?.((v) => Array.isArray(v) && i >= v[0] && i <= v[1])?.[2];
      if (s === 'T' || q[1] < -3) end();
      else run.push(q);
    });
    end();
  }
  /** Lowest thing above a point: metres above y, with its name. */
  const above = (x, z, y) => {
    let m = 1e9,
      who = null;
    for (let i = -1; i < 2; i++)
      for (let j = -1; j < 2; j++)
        for (const b of B.get((floor(x / 25) + i) * 4096 + floor(z / 25) + j) || [])
          if (hypot(b[0] - x, b[1] - z) < b[3] + 2 && b[2] - y < m) {
            m = b[2] - y;
            who = b[4];
          }
    return [m, who];
  };
  // ---- the plan of the browser
  const b5 = fs.readFileSync(path.join(data, 'height50.skt')),
    p5 = decodePack(b5.buffer.slice(b5.byteOffset, b5.byteOffset + b5.length)),
    H = Float32Array.from(p5.arrays.h, (v) => p5.meta.h0 + v * p5.meta.hs),
    ground = new HeightField(H, p5.meta.n, p5.meta.res),
    rivers = rd('rivers.json'),
    defs = new Map(Object.entries(props)),
    t0 = performance.now();
  let longest = 0,
    last = t0;
  const G = planBoats({
    field: buildWater(rivers, ground).field,
    ground,
    rivers,
    majors: [...rd('majors.json'), ...opt('bridges.json', [])],
    rail: rd('rail.json'),
    defs,
    harbour: opt('harbour.json', null),
  });
  let r;
  while (!(r = G.next()).done) {
    const t = performance.now();
    longest = max(longest, t - last);
    last = t;
  }
  const P = r.value,
    plan = Math.round(performance.now() - t0),
    o = [0, 0, 0, 0];
  log('planned', P.vessels.length, 'vessels,', P.still.length, 'moored,', bridges, 'bridges');
  const num = {
      bridges,
      moving: P.vessels.length,
      moored: P.still.length,
      fixed: P.fixed.length,
      tracks: P.tracks.length,
      trackKm: 0,
      warnings: P.warnings.length,
      planMs: plan,
      longestStepMs: Math.round(longest),
    },
    room = [],
    air = [],
    draft = (id) => defs.get(id)?.draft ?? 1,
    high = (id) => defs.get(id)?.air ?? defs.get(id)?.size?.[1] ?? 3;
  for (const w of P.warnings) fail('planner: ' + w, [0, 0], 1, 0);
  /** Hull at a pose: [metres of water below the keel, worst point], null on land. */ const keel = (x, z, h, L, d) => {
    let m = 1e9,
      w = null;
    for (const k of HULL) {
      const a = x + sin(h) * L * k,
        b = z + cos(h) * L * k,
        q = water(a, b);
      if (!q) return [-99, [a, b]];
      if (abs(a) > HALF - 30 || b > HALF - 30) continue;
      const c = q[0] - fine.at(a, b) - d;
      if (c < m) {
        m = c;
        w = [a, b];
      }
    }
    return [m, w];
  };
  const seen = new Set(),
    all = [...P.vessels, ...P.pairs.flatMap((q) => q.tugs)],
    route = (v, move) => {
      for (const l of v.out
        ? [
            { t: 'go', track: v.out },
            { t: 'go', track: v.home },
          ]
        : v.legs) {
        if (l.t === 'pose') {
          const k = keel(l.x, l.z, l.h, v.L, 0);
          if (k[0] === -99) fail('berth on land: ' + v.prop, k[1], 1, 'water');
          continue;
        }
        if (l.t !== 'go') continue;
        const key = v.prop + P.tracks.indexOf(l.track);
        if (seen.has(key) && !move) continue;
        seen.add(key);
        num.trackKm += l.track.len / 1000;
        let dry = 0,
          at = null,
          low = 1e9,
          la = null,
          who = null,
          sh = 1e9,
          sa = null;
        for (let s = 0; s <= l.track.len; s += 8) {
          v.on(l.track, s, o);
          const x = o[0] + move,
            z = o[1],
            k = keel(x, z, o[3], v.L, draft(v.prop)),
            w = water(x, z);
          if (k[0] === -99) {
            dry++;
            at = k[1];
          } else if (k[0] < sh) {
            sh = k[0];
            sa = k[1];
          }
          if (w) {
            const a = above(x, z, w[0]);
            if (a[0] - high(v.prop) < low) {
              low = a[0] - high(v.prop);
              la = [x, z];
              who = a[1];
            }
          }
        }
        if (dry) fail('route over land: ' + v.prop, at, dry * 8, '0 m');
        if (sh < 1e8) {
          room.push(sh);
          if (sh < -0.05) fail('not enough water: ' + v.prop, sa, sh, '0 below the keel');
        }
        if (low < 1e8) {
          air.push(low);
          if (low < 0) fail(`does not fit below a bridge: ${v.prop}, ${who}`, la, low, 0);
        }
      }
    };
  for (const v of all) route(v, 0);
  const box = (x, z, h, L, W) => [x, z, sin(h), cos(h), L / 2, W / 2],
    apart = (a, b) => {
      const dx = b[0] - a[0],
        dz = b[1] - a[1];
      let m = -1e9;
      for (let q = 0; q < 4; q++) {
        const s = q < 2 ? a : b,
          x = q & 1 ? -s[3] : s[2],
          z = q & 1 ? s[2] : s[3],
          ra = a[4] * abs(a[2] * x + a[3] * z) + a[5] * abs(-a[3] * x + a[2] * z),
          rb = b[4] * abs(b[2] * x + b[3] * z) + b[5] * abs(-b[3] * x + b[2] * z);
        m = max(m, abs(dx * x + dz * z) - ra - rb);
      }
      return m;
    };
  const S = P.still.map((s) => {
    const [W, , L] = props[s.id].size,
      k = keel(s.x, s.z, s.h, L, 0);
    if (k[0] === -99) fail('moored on land: ' + s.id, [s.x, s.z], 1, 'water');
    else if (k[0] < 0.05) fail('moored on the ground: ' + s.id, [s.x, s.z], k[0], 0.05);
    const w = water(s.x, s.z);
    if (w && above(s.x, s.z, w[0])[0] < high(s.id))
      fail('moored below a bridge: ' + s.id, [s.x, s.z], above(s.x, s.z, w[0])[0] - high(s.id), 0);
    return Object.assign(box(s.x, s.z, s.h, L, W), { id: s.id });
  });
  const cell = new Map();
  S.forEach((s, i) => {
    const k = floor(s[0] / 400) * 1000 + floor(s[1] / 400);
    let l = cell.get(k);
    if (!l) cell.set(k, (l = []));
    l.push(i);
  });
  const nearS = (x, z) => {
    const l = [];
    for (let i = -1; i < 2; i++)
      for (let j = -1; j < 2; j++) l.push(...(cell.get((floor(x / 400) + i) * 1000 + floor(z / 400) + j) || []));
    return l;
  };
  S.forEach((s, i) => {
    for (const j of nearS(s[0], s[1]))
      if (j > i && hypot(S[j][0] - s[0], S[j][1] - s[1]) < s[4] + S[j][4] + 2) {
        const d = apart(s, S[j]);
        if (d < -0.4) fail(`two moored boats in one place: ${s.id}, ${S[j].id}`, [s[0], s[1]], -d, 0.4);
      }
  });
  // ---- traffic: four hours in steps of half a second, looked at every 15 s
  const T = new Traffic(P.vessels),
    hours = +(process.env.BOAT_HOURS || 4),
    dt = 0.5,
    big = P.vessels.filter((v) => !v.lone),
    M = [...big, ...P.pairs.flatMap((q) => q.tugs)],
    held = new Map();
  let ms = 0,
    steps = 0,
    worst = 0;
  const hit = new Map();
  for (let t = 0; t < hours * 3600; t += dt) {
    const a = performance.now();
    T.update(dt);
    for (const q of P.pairs) q.update(dt);
    ms += performance.now() - a;
    steps++;
    if (steps % 30) continue;
    const X = M.map((v) => box(v.x, v.z, v.h, v.L, v.B));
    M.forEach((v, i) => {
      if (!Number.isFinite(v.x + v.z + v.h)) {
        fail('position is not a number: ' + v.prop, [0, 0], 1, 0);
        return;
      }
      const w = (v.leg?.t === 'go' && v.v < 0.05 ? held.get(v) || 0 : -15) + 15;
      held.set(v, w);
      worst = max(worst, w);
      if (abs(v.x) > HALF + 5000 || v.z > 30000) return;
      const meet = (b, id) => {
        const d = apart(X[i], b);
        if (d < -0.6) {
          const k = v.prop + ' + ' + id,
            h = hit.get(k);
          if (!h || d < h[0]) hit.set(k, [d, v.x, v.z, (h?.[3] || 0) + 1]);
          else h[3]++;
        }
      };
      for (let j = i + 1; j < M.length; j++) {
        const u = M[j];
        if (hypot(u.x - v.x, u.z - v.z) < (u.L + v.L) / 2 + 2 && !(v.tug && u.L > 80) && !(u.tug && v.L > 80))
          meet(X[j], u.prop);
      }
      for (const j of nearS(v.x, v.z))
        if (hypot(S[j][0] - v.x, S[j][1] - v.z) < v.L / 2 + S[j][4] + 2 && !(v.tug && S[j][4] > 40))
          meet(S[j], S[j].id + ' (moored)');
    });
  }
  for (const [k, h] of hit) fail(`contact: ${k}, ${h[3]} times`, [h[1], h[2]], -h[0], 0.6);
  if (worst > 1200) fail('vessel that waits for a berth or a free way, seconds', [0, 0], worst, 1200);
  const q = (l, u) => {
    const s = [...l].sort((a, b) => a - b);
    return s.length ? +s[floor((s.length - 1) * u)].toFixed(2) : null;
  };
  num.trackKm = Math.round(num.trackKm);
  const failures = [...F.values()].flat(),
    before = failures.length;
  route(P.vessels.find((v) => v.prop === 'ferry_pax') || P.vessels[0], 2500);
  if (
    ![...F.values()]
      .flat()
      .slice(0)
      .some((f) => f.what.startsWith('route over land') || f.what.startsWith('not enough')) ||
    [...F.values()].flat().length === before
  )
    failures.push({ what: 'SELF TEST: a route moved by 2500 m was not noticed' });
  const kinds = {};
  for (const f of failures) kinds[f.what.split(':')[0]] = (kinds[f.what.split(':')[0]] || 0) + 1;
  return {
    pass: !failures.length,
    failures: failures.slice(0, 200),
    metrics: {
      ...num,
      waterBelowKeel: { worst: q(room, 0), p10: q(room, 0.1), median: q(room, 0.5) },
      roomBelowBridges: { worst: q(air, 0), p10: q(air, 0.1) },
      hours,
      msPerStep: +(ms / steps).toFixed(3),
      longestWait: worst,
      kinds,
    },
  };
}
