// Stage 22: the railway. Plan: plan/rail.js. Steps: track axes (rail-align), trams in their streets, long profiles (rail-profile), structure letters, what changes about the main
// roads (rail-roads), stations with exits (rail-stations), yards (rail-yards).
// Out: rail.json { lines, yards }, extras rail, stations, railyards, mains.skt (the main roads of stage 20 with everything the railway changes about them).
import * as P from '../../plan/masterplan.js';
import { TILE } from '../../core/constants.js';
import { annotate } from '../../src/layers/rail-geom.js';
import { railPieces } from '../lib/tram-follow.mjs';
import { buildNetwork } from '../../core/railops.js';
import { alignRails, arcs, at, staSpec } from '../lib/rail-align.mjs';
import { Scene, solveProfile, ROAD_ABOVE, ROAD_BELOW } from '../lib/rail-profile.mjs';
import { layTram, crossRoads, holdBelow } from '../lib/rail-roads.mjs';
import { addExits, describe, rankOf } from '../lib/rail-stations.mjs';
import { buildYard, yardPieces } from '../lib/rail-yards.mjs';
const hyp = Math.hypot,
  r2 = (v) => Math.round(v * 100) / 100,
  clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  tile = (v) => Math.floor((v + 24000) / TILE);
/** The lines with the strictest needs get their height first, tunnels of the metro last, shallow ones before deep ones. */
const ORDER = { loop: 0, hsr: 1, main: 2, freight: 3, private: 4, mountain: 5, funicular: 6, monorail: 7, metro: 9 };

export async function run(ctx) {
  const H = ctx.height('terrain_raw.f32'),
    W = ctx.readArr('water_mask.u8'),
    g = ctx.readGraph('arterials.skt'),
    IT = ctx.has('intensity.u8') ? ctx.lu('intensity.u8') : null;
  const pads = P.LANDMARKS.filter((l) => l.w > 0 && l.id !== 'rainbow_bridge'),
    sc = new Scene({ H, W, rivers: ctx.readJSON('rivers.json'), graph: g, pads });
  const lines = alignRails(),
    rank = (l) => (ORDER[l.kind] ?? 8) + (l.dep || 0) * 0.1;
  for (const l of lines) for (const w of l.warn) ctx.log('alignment:', w);
  for (const l of lines.filter((q) => q.id === 'niji')) onBridge(l);
  const heights = (list) => {
    for (const l of list.sort((a, b) => rank(a) - rank(b))) {
      solveProfile(l, sc);
      for (let k = 0; k < 2 && surface(l, ctx.log); k++) solveProfile(l, sc);
      if (l.fixY) holdBridge(l);
      sc.add(l);
      for (const b of l.bad.slice(0, 4))
        ctx.log(`profile of ${l.id}: a clearance is not kept at km ${(b[0] / 1000).toFixed(2)} (height ${b[2]})`);
    }
  };
  heights(lines.filter((l) => l.kind !== 'metro'));
  for (const r of P.RAIL)
    if (r.streets) {
      const l = layTram(g, r, lines, ctx.log, pads);
      if (l) lines.push(l);
    }
  ctx.log('lines', lines.length, 'km', (lines.reduce((s, l) => s + l.L, 0) / 1000).toFixed(0));
  for (const l of lines) if (l.kind !== 'metro') l.st5 = letters(l, sc);
  crossRoads(
    g,
    lines.filter((l) => l.kind !== 'tram' && l.kind !== 'metro'),
    ctx.log,
  );
  holdBelow(
    g,
    lines.filter((l) => l.kind !== 'tram' && l.kind !== 'metro'),
    H,
    ctx.log,
  );
  sc.dig();
  heights(lines.filter((l) => l.kind === 'metro'));
  for (const l of lines) if (l.kind === 'metro') l.st5 = letters(l, sc); // the metro comes last: it has to pass below the underpasses that the surface lines just caused
  for (const e of g.edges) if (!e.dead && e.x && !Object.keys(e.x).length) e.x = null;

  // ---- rail.json
  const order = new Map(P.RAIL.map((r, i) => [r.id, i]));
  lines.sort((a, b) => order.get(a.id) - order.get(b.id));
  const out = [],
    sta = [],
    at2 = new Map();
  for (const l of lines)
    for (const q of l.sta) {
      if (!at2.has(q.name)) at2.set(q.name, []);
      if (!at2.get(q.name).includes(l)) at2.get(q.name).push(l);
    }
  const ground = (x, z) => {
      const m = sc.water(x, z);
      return m ? m.level : Math.max(0, H.at(x, z));
    },
    dens = (x, z) =>
      IT
        ? (Math.max(IT.at(x, z), IT.at(x + 160, z), IT.at(x - 160, z), IT.at(x, z + 160), IT.at(x, z - 160)) || 0) / 255
        : 0.4;
  for (const l of lines) {
    const ix = thin(l),
      pts = ix.map((i) => [r2(l.P[i][0]), r2(l.y[i]), r2(l.P[i][1])]);
    if (l.closed) pts[pts.length - 1] = pts[0].slice();
    const S = [0];
    for (let i = 1; i < pts.length; i++) S.push(S[i - 1] + hyp(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]));
    let st = '';
    const hold = new Set();
    for (let k = 1; k < ix.length; k++) {
      const c = {};
      let lc = 0;
      for (let i = ix[k - 1]; i < ix[k]; i++) {
        c[l.st5[i]] = (c[l.st5[i]] || 0) + 1;
        const x = l.lcx?.get(i);
        if (x && !x.e.dead) lc = 1;
      } // the road stays on the level (a road that dives is a new edge)
      if (lc) hold.add(k - 1);
      st += lc ? 'G' : c.B ? 'B' : Object.keys(c).sort((a, b) => c[b] - c[a] || (a < b ? -1 : 1))[0];
    }
    st = settle(st, ix, l, hold, H);
    const o = {
      id: l.id,
      zh: l.zh,
      kind: l.kind,
      color: l.color,
      closed: !!l.closed,
      tracks: l.tracks || 2,
      ...(l.open0 ? { open0: true } : l.closed ? {} : { open0: false }),
      ...(l.open1 ? { open1: true } : l.closed ? {} : { open1: false }),
      pts,
      st,
    };
    o.stations = l.sta.map((q, i) => {
      let k = 0;
      while (k < ix.length - 2 && l.S[ix[k + 1]] < q.s) k++;
      const f = clamp((q.s - l.S[ix[k]]) / (l.S[ix[k + 1]] - l.S[ix[k]] || 1), 0, 1),
        mix = (d) => pts[k][d] + (pts[k + 1][d] - pts[k][d]) * f,
        x = mix(0),
        y = mix(1),
        z = mix(2),
        ks = at2.get(q.name),
        D = dens(x, z);
      const s = {
        id: `${l.id}_${i}`,
        name: q.name,
        s: r2(S[k] + (S[k + 1] - S[k]) * f),
        idx: f > 0.5 ? k + 1 : k,
        x: r2(x),
        y: r2(y),
        z: r2(z),
        yaw: +q.yaw.toFixed(4),
        len: q.len,
        width: q.width,
        platform: q.platform,
        rank: rankOf(
          ks.map((m) => m.kind),
          D,
        ),
        transfers: ks.filter((m) => m !== l).map((m) => m.id),
      };
      describe(s, l, ground(x, z));
      Object.defineProperty(s, 'dens', { value: D, enumerable: false });
      sta.push({ q: s, l });
      return s;
    });
    o.cuts = cuts(o);
    out.push(o);
    l.out = o;
  }
  // ---- yards
  const yards = P.RAILYARDS.filter((y) => y.line).map((y) =>
      buildYard(
        lines.find((l) => l.id === y.line),
        y,
        H,
      ),
    ),
    ybox = yards.map((y) => ({
      x: y.x,
      z: y.z,
      c: Math.cos(y.yaw),
      s: Math.sin(y.yaw),
      w: y.w / 2 + 2,
      d: y.d / 2 + 2,
    })),
    pbox = pads.map((p) => ({
      x: p.x,
      z: p.z,
      c: Math.cos(p.yaw || 0),
      s: Math.sin(p.yaw || 0),
      w: p.w / 2 + 1,
      d: p.d / 2 + 1,
    }));
  const inside = (b, x, z) => {
    const dx = x - b.x,
      dz = z - b.z;
    return Math.abs(dx * b.c - dz * b.s) < b.w && Math.abs(dx * b.s + dz * b.c) < b.d;
  };
  addExits(
    sta,
    g,
    lines,
    (x, z) => sc.wet(x, z) || ybox.some((b) => inside(b, x, z)) || pbox.some((b) => inside(b, x, z)),
  );

  // ---- pieces for the tiles
  const pc = railPieces(out);
  // single track: the timetable says at which station two trains meet, that one gets a platform at the loop track too
  for (const op of buildNetwork({ lines: out.filter((l) => l.kind === 'mountain') }).lines.values())
    for (const v of op.services) if (v.meet?.i !== undefined) op.stations[v.meet.i].ref.loop = 1;
  annotate(out, pc);
  ctx.writeJSON('rail.json', { lines: out, yards });
  ctx.writeExtras('rail', pc);
  ctx.writeExtras(
    'stations',
    sta.map(({ q, l }) => ({ ...q, line: l.id, lineKind: l.kind, tracks: l.tracks })),
  );
  ctx.writeExtras(
    'railyards',
    yards.flatMap((y) => {
      const { tracks, ...body } = y;
      void tracks;
      return [body, ...yardPieces(y)];
    }),
  );
  ctx.writeGraph('mains.skt', g.compact());
  const km = {};
  for (const l of out)
    for (let i = 1; i < l.pts.length; i++)
      km[l.st[i - 1]] =
        (km[l.st[i - 1]] || 0) + hyp(l.pts[i][0] - l.pts[i - 1][0], l.pts[i][2] - l.pts[i - 1][2]) / 1000;
  ctx.log(
    'km by structure',
    Object.entries(km)
      .map(([k, v]) => k + ' ' + v.toFixed(0))
      .join(', '),
    '| stations',
    sta.length,
    'names',
    at2.size,
    'exits',
    sta.reduce((s, q) => s + q.q.exits.length, 0),
    '| yards',
    yards.length,
    '| pieces',
    pc.length,
  );
  void arcs;
  void at;
  void staSpec;
}

/** Points of the finished line: 25 m apart, closer in tight curves. Returns indices into the dense line. */
function thin(l) {
  const n = l.P.length,
    o = [0],
    hd = (i) => Math.atan2(l.P[i + 1][1] - l.P[i][1], l.P[i + 1][0] - l.P[i][0]),
    turn = (a, b) => {
      let d = hd(Math.min(n - 2, b)) - hd(a);
      d -= Math.round(d / 6.2831853) * 6.2831853;
      return Math.abs(d);
    };
  for (let i = 0; i < n - 1;) {
    let k = Math.min(5, n - 1 - i);
    while (k > 1 && turn(i, i + k - 1) > 0.06) k--;
    if (n - 1 - i - k === 1 || n - 1 - i - k === 2) k = Math.max(1, Math.floor((n - 1 - i) / 2));
    i += k;
    o.push(i);
  }
  return o;
}
/** Pieces end at tile borders, where the structure changes and after 8 spans. */
function cuts(l) {
  const n = l.pts.length - 1,
    c = [],
    t = (i) => tile((l.pts[i][0] + l.pts[i + 1][0]) / 2) * 1000 + tile((l.pts[i][2] + l.pts[i + 1][2]) / 2);
  for (let i = 0; i < n;) {
    c.push(i);
    let j = i + 1;
    while (j < n && j - i < 8 && l.st[j] === l.st[i] && t(j) === t(i)) j++;
    i = j;
  }
  return c;
}

/** Structure letter of every 5 m step: G ground, U cutting, V viaduct (also low ones on walls), B bridge over water, T tunnel. */
function letters(l, sc) {
  const n = l.P.length,
    h = new Float64Array(n),
    hl = new Float64Array(n),
    o = new Array(n - 1),
    low = 1.6;
  if (l.kind === 'metro') return o.fill('T');
  for (let i = 0; i < n; i++) {
    const c = l.wat[i] ? l.zt[i] : Math.max(0, sc.H.at(l.P[i][0], l.P[i][1])),
      a = l.y[i] - l.zt[i],
      b = l.y[i] - c;
    h[i] = Math.abs(a) > Math.abs(b) ? a : b;
    hl[i] = l.y[i] - Math.min(l.zlo[i], c);
  } // height above the ground, and above its lowest point across the formation
  for (let i = 0; i < n - 1; i++) {
    const d = Math.min(h[i], h[i + 1]),
      w = l.wat[i] || l.wat[i + 1];
    o[i] = w
      ? l.y[i] < w.bed - 6
        ? 'T'
        : 'B'
      : l.kind === 'monorail'
        ? 'V'
        : l.kind === 'tram'
          ? 'G'
          : Math.max(hl[i], hl[i + 1]) < -8.6
            ? 'T'
            : d < -1.4
              ? 'U'
              : d < low
                ? 'G'
                : 'V';
  }
  if (l.kind === 'tram') return o;
  const runs = () => {
      const r = [];
      for (let i = 0; i < n - 1;) {
        let j = i + 1;
        while (j < n - 1 && o[j] === o[i]) j++;
        r.push([i, j, o[i]]);
        i = j;
      }
      return r;
    },
    fill = (a, b, c) => {
      for (let i = Math.max(0, a); i < Math.min(n - 1, b); i++) o[i] = c;
    };
  // a road over a cutting: the track runs in a short tunnel below it
  for (const c of l.cr || []) {
    const i = Math.round((c.s / l.L) * (n - 1)),
      k = Math.ceil((c.half + 6) / 5);
    const dy = l.y[clamp(i, 0, n - 1)] - c.y;
    if (dy > ROAD_BELOW - 0.6) {
      for (let j = i - k; j < i + k; j++)
        if (o[j] === 'G' || o[j] === 'U') {
          o[j] = 'V';
          (l.bridge ||= new Set()).add(j);
        }
    } /* a road in a cutting below the track: a bridge, not an embankment */ else if (dy < -ROAD_ABOVE + 0.6) {
      for (let j = i - k; j < i + k; j++) if (o[j] === 'U' && h[j] < -7.2) o[j] = 'T';
    } else if (Math.abs(dy) < 1.8)
      for (let j = Math.max(0, i - k); j < Math.min(n - 1, i + k); j++)
        if (o[j] !== 'T') {
          o[j] = 'G';
          if (j === Math.floor((c.s / l.L) * (n - 1) + 1e-6)) (l.lcx ||= new Map()).set(j, c);
        }
  }
  for (const [a, b, c] of runs()) {
    if (c === 'B') {
      if (o[a - 1] !== 'T') fill(a - 3, a, 'B');
      if (o[b] !== 'T') fill(b, b + 3, 'B');
    }
  }
  // tunnels reach out to where 7.6 m of soil remain, short gaps between two tunnels are covered, very short tunnels become cuttings
  for (const [a, b, c] of runs())
    if (c === 'T') {
      let i = a - 1;
      while (i >= 0 && o[i] === 'U' && hl[i] < -8) o[i--] = 'T';
      i = b;
      while (i < n - 1 && o[i] === 'U' && hl[i] < -8) o[i++] = 'T';
    }
  const road = new Uint8Array(n);
  for (const c of l.cr || []) {
    const i = Math.round((c.s / l.L) * (n - 1));
    for (let j = -3; j <= 3; j++) if (i + j >= 0 && i + j < n) road[i + j] = 1;
  }
  {
    const r = runs();
    r.forEach(([a, b, c], k) => {
      if (c === 'U' && b - a < 14 && r[k - 1]?.[2] === 'T' && r[k + 1]?.[2] === 'T' && Math.max(...h.slice(a, b)) < -7)
        fill(a, b, 'T');
    });
  }
  for (const [a, b, c] of runs())
    if (c === 'T' && b - a < 12 && a > 0 && b < n - 1 && !road.slice(a, b).some((v) => v)) fill(a, b, 'U');
  for (let it = 0; it < 4; it++) {
    const r = runs();
    let ch = false;
    r.forEach(([a, b, c], k) => {
      if (
        b - a >= 10 ||
        (l.bridge && o.slice(a, b).some((_, i) => l.bridge.has(a + i))) ||
        c === 'B' ||
        c === 'T' ||
        !r[k - 1] ||
        !r[k + 1] ||
        ch
      )
        return;
      const p = r[k - 1],
        q = r[k + 1],
        t =
          p[2] === 'B' || p[2] === 'T'
            ? q[2]
            : q[2] === 'B' || q[2] === 'T'
              ? p[2]
              : p[1] - p[0] > q[1] - q[0]
                ? p[2]
                : q[2];
      if (t === 'B' || t === 'T' || t === c) return;
      const m = Math.max(...h.slice(a, b + 1)),
        k2 = Math.min(...h.slice(a, b + 1));
      if ((t === 'G' && (m > 2.4 || k2 < -2.2)) || (t === 'V' && k2 < 0.4) || (t === 'U' && m > 0.2)) return;
      fill(a, b, t);
      ch = true;
    });
    if (!ch) break;
  }
  return o;
}
/** Stations that the profile leaves deep inside a hill move along their straight to daylight, or are given up. True when something changed. */
function surface(l, log) {
  if (l.kind === 'metro' || l.kind === 'tram' || l.kind === 'funicular' || l.closed) return false;
  const n = l.P.length - 1,
    h = (s) => {
      const i = Math.max(0, Math.min(n, Math.round((s / l.L) * n)));
      return l.y[i] - l.zt[i];
    };
  let ch = false;
  for (const q of l.sta.slice()) {
    if (h(q.s) > -11) continue;
    const k = l.sta.indexOf(q),
      a = l.sta[k - 1],
      b = l.sta[k + 1],
      half = q.len / 2 + 40;
    if ((!a && !l.open0) || (!b && !l.open1)) continue;
    let bs = -1,
      bc = 1e9;
    for (
      let s = Math.max(half + 20, (a ? a.s + a.len / 2 : 0) + 650);
      s < Math.min(l.L - half - 20, (b ? b.s - b.len / 2 : l.L) - 650);
      s += 25
    ) {
      const u = [-1, -0.5, 0, 0.5, 1].map((t) => at(l, s + t * half)),
        bend = Math.max(...u.map((p) => Math.abs(p.dx * u[2].dz - p.dz * u[2].dx))),
        m = Math.max(...[-0.8, 0, 0.8].map((t) => Math.abs(h(s + t * half) - 3)));
      if (bend > 0.004 || m > 13) continue;
      const c = Math.abs(s - q.s) + m * 40;
      if (c < bc) {
        bc = c;
        bs = s;
      }
    }
    ch = true;
    if (bs < 0) {
      log(`${l.id}: ${q.name} would lie ${Math.round(-h(q.s))} m below the ground and is left out`);
      l.sta.splice(k, 1);
      continue;
    }
    log(`${l.id}: ${q.name} moves ${Math.round(bs - q.s)} m out of the hill`);
    const p = at(l, bs);
    Object.assign(q, { s: bs, x: p.x, z: p.z, yaw: Math.atan2(p.dx, p.dz) });
  }
  return ch;
}
/** Last look at the letters of the finished spans: what the centre line really does over the ground decides, level crossings and bridges stay. */
function settle(st, ix, l, hold, H) {
  if (l.kind === 'metro' || l.kind === 'tram' || l.kind === 'monorail') return st;
  const s = st.split(''),
    R = s.map((_, k) => {
      let lo = 1e9,
        hi = -1e9,
        sum = 0;
      for (let i = ix[k]; i <= ix[k + 1]; i++) {
        const h = l.y[i] - (l.wat[i] ? l.zt[i] : Math.max(0, H.at(l.P[i][0], l.P[i][1])));
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
        sum += h / (ix[k + 1] - ix[k] + 1);
      }
      return [lo, hi, sum];
    }),
    road = new Set();
  for (const c of l.cr || []) {
    const i = (c.s / l.L) * (l.P.length - 1);
    for (let k = 0; k < s.length; k++) if (i > ix[k] - 4 && i < ix[k + 1] + 4) road.add(k);
  }
  for (let it = 0; it < 6; it++)
    for (let k = 0; k < s.length; k++)
      if (s[k] === 'T' && (s[k - 1] !== 'T' || s[k + 1] !== 'T') && R[k][1] > -7.5 && !road.has(k)) s[k] = 'U';
  for (let k = 0; k < s.length; k++) {
    if (hold.has(k) || s[k] === 'B' || s[k] === 'T') continue;
    if (l.bridge) {
      let b = false;
      for (let i = ix[k]; i < ix[k + 1]; i++) b ||= l.bridge.has(i);
      if (b) {
        s[k] = 'V';
        continue;
      }
    }
    const m = R[k][2];
    if (s[k] === 'G' && Math.abs(m) > 2.5) s[k] = m > 0 ? 'V' : 'U';
    else if (s[k] === 'U' && m > -0.2) s[k] = m > 1.6 ? 'V' : 'G';
    else if (s[k] === 'V' && m < 0.4) s[k] = m < -1 ? 'U' : 'G';
  }
  return s.join('');
}
/** The island line runs on the lower deck of the main bridge. */
function onBridge(l) {
  const B = P.MAIN_BRIDGE,
    sn = Math.sin(B.yaw),
    cs = Math.cos(B.yaw);
  l.fixY = l.P.map(([x, z]) => {
    const dx = x - B.cx,
      dz = z - B.cz,
      s = dx * sn + dz * cs,
      d = dx * cs - dz * sn;
    return Math.abs(d) < 3 && Math.abs(s) <= B.half + 2 ? P.bridgeDeck(clamp(s, -B.half, B.half)).y - B.lower : NaN;
  });
}
function holdBridge(l) {
  const f = l.fixY,
    n = f.length;
  for (let i = 0; i < n; i++) {
    if (f[i] === f[i]) {
      l.y[i] = f[i];
      continue;
    }
    let k = -1,
      bd = 90;
    for (let j = Math.max(0, i - 90); j < Math.min(n, i + 90); j++)
      if (f[j] === f[j] && Math.abs(j - i) < bd) {
        bd = Math.abs(j - i);
        k = j;
      }
    if (k < 0) continue;
    const e = f[k] - (l.y0 ||= l.y.slice())[k],
      t = 1 - bd / 90;
    l.y[i] += e * t * t * (3 - 2 * t);
  }
}
