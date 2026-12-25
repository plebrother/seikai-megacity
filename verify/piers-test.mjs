// Checks the piers of stage 65 with measurements that do not come from their planner: columns against carriageways, sidewalks, junctions, tracks, lots, station exits, other decks
// and navigation channels, headroom under crossheads, feet on the ground, and from the records alone: which decks rest on what, how long the spans are.
//   node --max-old-space-size=8000 verify/piers-test.mjs [--build build/dev/<name>] [--base build] [--region x0,z0,x1,z1] [--list 12]
// Exit code 1 when a column stands in a roadway, on a track, in a lot, in a doorway, in a channel or through a deck, or when more than 1 % of the spans leave the range of their type.
import { makeCtx } from '../gen/lib/ctx.mjs';
import { SpatialGrid, inPoly } from '../core/geo.js';
import { kindOf, trackOffsets } from '../src/layers/rail-geom.js';
import { lineStyle } from '../src/layers/rail-track.js';
import { channelHalf, HEAD, bounds } from '../gen/lib/piers-env.mjs';
import { Roads, RULE } from '../gen/lib/piers-plan.mjs';
import { frame, at } from '../src/layers/structures-util.js';
import { jointNormal } from '../gen/lib/netfaces.mjs';
import { FAIRWAYS, MAIN_BRIDGE } from '../plan/masterplan.js';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  build = arg('build', 'build'),
  R = arg('region')?.split(',').map(Number),
  ctx = makeCtx({
    build,
    base: arg('base', 'build'),
    data: arg('data', 'public/dev/piers'),
    region: R ? { x0: R[0], z0: R[1], x1: R[2], z1: R[3] } : null,
  }),
  LIST = +arg('list', 8);
const g = ctx.readGraph('net.skt'),
  J = ctx.readPack('junctions.skt').arrays,
  F = ctx.readPack('buildings.skt').arrays.b_f32,
  H = ctx.height('terrain.f32'),
  rail = ctx.readJSON('extras_rail.json'),
  rv = ctx.readJSON('rivers.json'),
  sta = ctx.readJSON('extras_stations.json'),
  piers = ctx.readJSON('extras_piers.json').filter((p) => ctx.inRegion(p.x, p.z)),
  spans = ctx.readJSON('extras_spans.json');
const bad = {},
  warn = {},
  note = (o, k, p, more = '') => {
    (o[k] ||= []).push(`${p.k} own ${p.own} at ${p.x},${p.z} ${more}`);
  },
  put = (G, o, P, m) => {
    const b = bounds(P);
    G.insert(o, b[0] - m, b[1] - m, b[2] + m, b[3] + m);
  },
  segD = (a, b, x, z) => {
    const dx = b[0] - a[0],
      dz = b[2] - a[2],
      t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1e-9)));
    return [Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t), a[1] + (b[1] - a[1]) * t, t];
  };
// ---- the world
const G = new SpatialGrid(50);
for (const e of g.edges) {
  if (!e || e.dead || e.st === 'T') continue;
  const P =
    e.st === 'G' || e.st === 'U'
      ? e.pts
      : (() => {
          try {
            return (
              frame({ p: e.pts, ta: e.ta, tb: e.tb, ja: jointNormal(g, e, true), jb: jointNormal(g, e, false) })?.p ||
              e.pts
            );
          } catch {
            return e.pts;
          }
        })();
  for (let i = 1; i < P.length; i++) put(G, { t: 'road', e, a: P[i - 1], b: P[i] }, [P[i - 1], P[i]], e.w / 2 + 6);
}
for (const n of g.nodes) {
  const a = J.off[n.id],
    b = J.off[n.id + 1];
  if (b - a < 3) continue;
  const P = [];
  for (let k = a; k < b; k++) P.push([J.P[k * 2], n.y, J.P[k * 2 + 1]]);
  put(G, { t: 'node', n, P: P.map((p) => [p[0], p[2]]) }, P, 3);
}
for (const p of rail) {
  if (p.st === 'T' || p.kind === 'metro') continue;
  for (let i = 1 + (p.pre ? 1 : 0); i < p.p.length - (p.post ? 1 : 0); i++)
    put(G, { t: 'rail', p, a: p.p[i - 1], b: p.p[i], o: trackOffsets(p.kind, p.tracks)[0] }, [p.p[i - 1], p.p[i]], 14);
}
for (const r of rv.rivers)
  for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1],
      b = r.pts[i],
      A = [a.x, a.level, a.z],
      B = [b.x, b.level, b.z];
    put(G, { t: 'river', r, a: A, b: B, wa: a.w, wb: b.w }, [A, B], Math.max(a.w, b.w) / 2 + 3);
  }
for (const s of sta) for (const e of s.exits || []) put(G, { t: 'exit', x: e.x, z: e.z }, [[e.x, 0, e.z]], 5);
for (const f of FAIRWAYS)
  for (let i = 1; i < f.pts.length; i++) {
    const A = [f.pts[i - 1][0], 0, f.pts[i - 1][1]],
      B = [f.pts[i][0], 0, f.pts[i][1]];
    put(G, { t: 'fair', a: A, b: B }, [A, B], 40);
  }
const want = new SpatialGrid(50);
for (const p of piers) want.insert(p, p.x - 30, p.z - 30, p.x + 30, p.z + 30);
for (let o = 0; o < F.length; o += 9) {
  const r = Math.hypot(F[o + 4], F[o + 5]) / 2;
  if (want.query(F[o] - r, F[o + 2] - r, F[o] + r, F[o + 2] + r, () => true))
    put(G, { t: 'lot', o }, [[F[o], 0, F[o + 2]]], r + 2);
}
// ---- every column
let legs = 0;
const gapRoad = [],
  gapTrack = [],
  walks = [],
  decksOf = new Map();
for (const s of spans) if (s.e !== undefined) decksOf.set(s.e, s);
for (const p of piers) {
  const yh = p.y1 - (p.h || 0);
  let tooLow = false;
  p.legs.forEach(([dx, dz, r, yg]) => {
    legs++;
    const x = p.x + dx,
      z = p.z + dz;
    if (yg !== undefined && yg - H.at(x, z) < -0.4)
      note(warn, 'foot below the terrain', p, (yg - H.at(x, z)).toFixed(2));
    if (yg !== undefined && yg - H.at(x, z) > 1.4)
      note(warn, 'foot above the terrain', p, (yg - H.at(x, z)).toFixed(2));
    G.query(x - r - 1, z - r - 1, x + r + 1, z + r + 1, (o) => {
      if (o.t === 'road') {
        const [d, y] = segD(o.a, o.b, x, z),
          e = o.e;
        if (e.st === 'G' || e.st === 'U') {
          if (y > p.y1 - 0.5) return;
          const inMed = e.med >= 2 && d + r <= e.med / 2,
            gap = inMed ? e.med / 2 - d - r : d - e.w / 2 - r;
          if (gap < 0) note(bad, 'in a carriageway', p, `edge ${e.id} ${gap.toFixed(2)}`);
          else {
            gapRoad.push(gap);
            const sw =
                (x - o.a[0]) * (o.b[2] - o.a[2]) - (z - o.a[2]) * (o.b[0] - o.a[0]) > 0 ? e.swL || 0 : e.swR || 0,
              free = e.w / 2 + sw - d - r;
            if (!inMed && e.st === 'G' && sw > 0 && d - r < e.w / 2 + sw) {
              walks.push(free);
              if (free < 1) note(bad, 'blocks a sidewalk (less than 1 m left)', p, `edge ${e.id} ${free.toFixed(2)}`);
            }
            if (gap < (inMed ? 0.3 : 0.55))
              note(warn, 'less than 0.55 m from a kerb', p, `edge ${e.id} ${gap.toFixed(2)}`);
          }
        } else if (e.id !== p.own && y < p.y1 - 0.3 && d < e.w / 2 + Math.max(e.swL, e.swR) + r)
          note(bad, 'through a deck', p, `edge ${e.id}`);
      } else if (o.t === 'node') {
        if (o.n.y > p.y1 - 0.5 || (p.k === 'node' && o.n.id === p.own)) return;
        if (inPoly(o.P, x, z)) note(bad, 'on a junction', p, `node ${o.n.id}`);
      } else if (o.t === 'rail') {
        const [d, y] = segD(o.a, o.b, x, z);
        if (o.p.line === p.own || y > p.y1) return;
        const gap = d - o.o - r;
        if (gap < (o.p.st === 'G' || o.p.st === 'U' ? 2.9 : kindOf(o.p.kind).out))
          note(bad, 'on a track', p, `${o.p.line} ${gap.toFixed(2)}`);
        else gapTrack.push(gap);
      } else if (o.t === 'lot') {
        const k = o.o,
          c = Math.cos(F[k + 3]),
          s = Math.sin(F[k + 3]),
          u = x - F[k],
          v = z - F[k + 2],
          a = Math.abs(u * c - v * s) - F[k + 4] / 2,
          b = Math.abs(u * s + v * c) - F[k + 5] / 2;
        if (Math.max(a, b) < r) note(bad, 'in a lot', p);
        else if (Math.max(a, b) < r + 0.35) note(warn, 'less than 0.35 m from a lot', p);
      } else if (o.t === 'exit') {
        if (Math.hypot(x - o.x, z - o.z) < r + 1.8) note(bad, 'in a doorway', p);
      } else if (o.t === 'river') {
        const [d, , t] = segD(o.a, o.b, x, z),
          w = o.wa + (o.wb - o.wa) * t;
        if (d < channelHalf(w, o.r.kind) + r - 0.3 && !(w >= 70 && d + r <= w * 0.2 - 5.7))
          note(bad, 'in the navigation channel', p, `${o.r.id} width ${w.toFixed(0)} off axis ${d.toFixed(1)}`);
      } else if (o.t === 'fair') {
        if (segD(o.a, o.b, x, z)[0] < 30) note(bad, 'in the navigation channel', p, 'fairway');
      }
    });
  });
  if (['wall', 'pylon', 'node', 'river', 'column'].includes(p.k)) continue;
  const ux = Math.cos(p.yaw),
    uz = -Math.sin(p.yaw);
  for (let d = -p.w / 2; d <= p.w / 2 && !tooLow; d += 1.2) {
    const x = p.x + ux * d,
      z = p.z + uz * d;
    G.query(x, z, x, z, (o) => {
      if (o.t !== 'road' || (o.e.st !== 'G' && o.e.st !== 'U')) return;
      const [q, y] = segD(o.a, o.b, x, z);
      if (q < o.e.w / 2 && y < yh && yh - y < HEAD.road - 0.5) {
        tooLow = true;
        note(warn, 'crosshead lower than 4.2 m above a roadway', p, `edge ${o.e.id} ${(yh - y).toFixed(2)}`);
      }
    });
  }
}
// ---- which decks rest on which piers: the head reaches below the axis of the deck and ends close to its underside
const P2 = new SpatialGrid(50);
for (const p of ctx.readJSON('extras_piers.json')) {
  const ux = (Math.cos(p.yaw) * p.w) / 2,
    uz = (-Math.sin(p.yaw) * p.w) / 2,
    q = { p, a: [p.x - ux, 0, p.z - uz], b: [p.x + ux, 0, p.z + uz] };
  put(P2, q, [q.a, q.b], 6);
}
const cross = (p, q, a, b) => {
  const d1x = q[0] - p[0],
    d1z = q[2] - p[2],
    d2x = b[0] - a[0],
    d2z = b[2] - a[2],
    den = d1x * d2z - d1z * d2x;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((a[0] - p[0]) * d2z - (a[2] - p[2]) * d2x) / den,
    u = ((a[0] - p[0]) * d1z - (a[2] - p[2]) * d1x) / den;
  return t >= -0.001 && t <= 1.001 && u >= -0.2 && u <= 1.2 ? t : null;
};
const rests = (A, off, own, node = false) => {
  const o = [];
  for (let i = 1; i < A.p.length; i++) {
    const p = A.p[i - 1],
      q = A.p[i];
    P2.query(
      Math.min(p[0], q[0]) - 4,
      Math.min(p[2], q[2]) - 4,
      Math.max(p[0], q[0]) + 4,
      Math.max(p[2], q[2]) + 4,
      (h) => {
        const t = cross(p, q, h.a, h.b);
        if (t === null) return;
        const y = p[1] + (q[1] - p[1]) * t,
          tops = [h.p.y1, ...(h.p.u ? [h.p.u.y1] : [])];
        if (!tops.some((v) => y - v > 0.2 && y - v < 5.2)) return;
        if (typeof own === 'string' && h.p.own !== own) return;
        o.push(off + A.s[i - 1] + (A.s[i] - A.s[i - 1]) * t);
      },
    );
  }
  void node;
  return o;
};
const table = {},
  count = (k, L, U, list, end) => {
    const o = (table[k] ||= { n: 0, out: 0, min: 1e9, max: 0, sum: 0, over: 0 });
    o.n++;
    o.sum += L;
    o.min = Math.min(o.min, L);
    o.max = Math.max(o.max, L);
    const lo = end ? U.lo * 0.4 : U.lo * 0.75;
    if (L < lo || L > U.x + 0.6) {
      o.out++;
      if (L > U.x + 0.6) {
        o.over++;
        (bad2[k] ||= []).push(list);
      } else (short[k] ||= []).push(list);
    }
    if (L > U.hi) o.cross = (o.cross || 0) + 1;
  },
  bad2 = {},
  short = {},
  merge = (S) => {
    S.sort((a, b) => a - b);
    const o = [];
    for (const s of S) if (!o.length || s - o[o.length - 1] > 1.5) o.push(s);
    return o;
  };
const decks = new Map();
for (const e of g.edges)
  if (e && !e.dead && (e.st === 'V' || e.st === 'B') && decksOf.has(e.id)) {
    let f = null;
    try {
      f = frame({ p: e.pts, ta: e.ta || 0, tb: e.tb || 0, ja: jointNormal(g, e, true), jb: jointNormal(g, e, false) });
    } catch {
      /* unusable */
    }
    if (f) decks.set(e.id, { e, f, id: e.id, hL: e.w / 2 + (e.swL || 0), hR: e.w / 2 + (e.swR || 0) });
  }
const roads = new Roads({ g, decks }),
  hang = (D) => roads.info.get(D.id).hang;
let low = 0;
const measure = (ch, kind) => {
  const mid = ch.list[ch.list.length >> 1].D.f.p[0];
  if (!ctx.inRegion(mid[0], mid[2])) return;
  let S = [];
  for (const { D, off, rev } of ch.list) {
    const L = D.f.L;
    for (const s of rests(D.f, 0, D.id)) S.push(off + (rev ? L - s : s));
    const st = roads.info.get(D.id).st,
      sp = decksOf.get(D.id);
    for (const t of sp.t || []) S.push(off + t);
    if (kind === 'viaduct')
      for (let k = 0; k < L / 2; k++) {
        const q = at(D.f, (k + 0.5) * 2);
        if (q.y - H.at(q.x, q.z) < st.depth + 1.1) {
          S.push(off + (rev ? L - q.s : q.s));
          low += 2;
        }
      }
  }
  S = merge(S);
  const sup = [...(ch.ends[0] === 'sup' ? [0] : []), ...S, ...(ch.ends[1] === 'sup' ? [ch.L] : [])];
  for (let i = 1; i < sup.length; i++) {
    const a = sup[i - 1],
      b = sup[i],
      m = roads.at(ch, (a + b) / 2),
      st = roads.info.get(m.D.id).st,
      k = kind === 'viaduct' ? (st.ramp ? 'ramp' : st.kind === 'box' ? 'box' : 'girder') : kind,
      U = RULE[k === 'girder' && kind !== 'viaduct' ? 'bridge' : k] || RULE.bridge;
    if (b - a < 2.6) continue;
    if (kind !== 'viaduct' && !S.length) {
      table[k + ' single'] ||= { n: 0, out: 0, min: 1e9, max: 0, sum: 0 };
      const o = table[k + ' single'];
      o.n++;
      o.sum += b - a;
      o.min = Math.min(o.min, b - a);
      o.max = Math.max(o.max, b - a);
      continue;
    }
    if (kind === 'cable') continue;
    count(
      k,
      b - a,
      U,
      `${(b - a).toFixed(0)} m at ${m.q.x.toFixed(0)},${m.q.z.toFixed(0)} edge ${m.D.id}`,
      i === 1 || i === sup.length - 1,
    );
  }
};
for (const t of ['canal', 'girder', 'arch', 'truss', 'cable'])
  for (const c of roads.chains((D) => hang(D) && roads.typeOf(D) === t)) measure(c, t === 'girder' ? 'bridge' : t);
for (const c of roads.chains((D) => !hang(D))) measure(c, 'viaduct');
// railways: spans along each line, brick arcades stand on the ground
const onBridge = (x, z) => {
  const b = MAIN_BRIDGE,
    dx = x - b.cx,
    dz = z - b.cz;
  return (
    Math.abs(dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw)) < b.half + 8 &&
    Math.abs(dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw)) < b.deckW / 2 + 2
  );
};
const by = new Map();
for (const p of rail)
  if (p.kind !== 'metro' && p.kind !== 'tram') (by.get(p.line) || by.set(p.line, []).get(p.line)).push(p);
for (const [line, list] of by) {
  list.sort((a, b) => a.i0 - b.i0);
  let S = [],
    solid = [],
    last = null,
    off = 0,
    next = null,
    info = [];
  const style = lineStyle(line, list[0].kind),
    flush = () => {
      S = merge(S);
      const on = (v) => solid.some((q) => Math.abs(q - v) < 1.6);
      for (let i = 1; i < S.length; i++) {
        const L = S[i] - S[i - 1],
          m = (S[i] + S[i - 1]) / 2,
          q = info.find((v) => m >= v.a && m <= v.b);
        if (!q || q.x === null) continue;
        const k =
          q.p.st === 'B'
            ? 'river'
            : q.sta(m)
              ? 'frame'
              : q.p.kind === 'monorail'
                ? 'mono'
                : style.via === 'frame'
                  ? 'frame'
                  : 'rail';
        if (style.via === 'arch' && !q.sta(m)) continue;
        if (q.cut(m) || L < 2 || (L < 14 && on(S[i]) && on(S[i - 1]))) continue;
        const near = on(S[i]) || on(S[i - 1]);
        count(
          k + ' ' + (k === 'river' ? '' : q.p.kind),
          L,
          RULE[k],
          `${L.toFixed(0)} m at ${q.p.x},${q.p.z} ${line}`,
          near || i === 1 || i === S.length - 1,
        );
      }
      S = [];
      solid = [];
      off = 0;
      info = [];
    };
  for (const p of list) {
    const a = p.pre ? 1 : 0,
      b = p.p.length - (p.post ? 1 : 0),
      P = p.p.slice(a, b),
      up = p.st === 'V' || p.st === 'B';
    if (!up || !ctx.inRegion(p.x, p.z)) {
      if (S.length && up === false) S.push(off);
      flush();
      next = p.i0 + P.length - 1;
      last = up;
      continue;
    }
    if (p.i0 !== next || last === false || last === null) {
      flush();
      S.push(0);
    }
    last = true;
    next = p.i0 + P.length - 1;
    const s = [0];
    for (let i = 1; i < P.length; i++) s.push(s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]));
    const L = s[s.length - 1],
      o0 = off;
    S.push(...rests({ p: P, s }, off, line));
    if (p.kind === 'monorail')
      for (let i = 1; i < P.length; i++)
        for (let k = 0; k < 1; k += 0.08) {
          const x = P[i - 1][0] + (P[i][0] - P[i - 1][0]) * k,
            z = P[i - 1][2] + (P[i][2] - P[i - 1][2]) * k;
          if (onBridge(x, z)) {
            const v = off + s[i - 1] + (s[i] - s[i - 1]) * k;
            S.push(v);
            solid.push(v);
          }
        }
    if (style.via !== 'arch')
      for (let i = 1; i < P.length; i++)
        for (let k = 0, m = Math.max(4, Math.ceil(s[i] - s[i - 1])); k < 1; k += 1 / m) {
          const x = P[i - 1][0] + (P[i][0] - P[i - 1][0]) * k,
            z = P[i - 1][2] + (P[i][2] - P[i - 1][2]) * k,
            y = P[i - 1][1] + (P[i][1] - P[i - 1][1]) * k;
          if (p.kind !== 'monorail' && y - H.at(x, z) < 3.3) {
            const v = off + s[i - 1] + (s[i] - s[i - 1]) * k;
            S.push(v);
            solid.push(v);
          }
        }
    info.push({
      p,
      a: off,
      b: off + L,
      sta: (m) => (p.sta || []).some((q) => Math.abs(m - o0 - q.c) < q.len / 2),
      cut: (m) => (p.cut || []).some(([u, v]) => m - o0 > u - 40 && m - o0 < v + 40),
    });
    off += L;
    if (p.nb?.[1] === '') S.push(off);
  }
  S.push(off);
  flush();
}
// ---- result
console.log(
  'piers',
  piers.length,
  'columns',
  legs,
  'spans per type (range: 0.75 lo .. x of RULE in gen/lib/piers-plan.mjs, end spans from 0.4 lo):',
);
let n = 0,
  out = 0;
for (const k of Object.keys(table).sort()) {
  const o = table[k];
  n += o.n;
  out += o.out;
  console.log(
    `  ${k.padEnd(16)} ${String(o.n).padStart(6)}  mean ${(o.sum / o.n).toFixed(1)}  ${o.min.toFixed(1)} .. ${o.max.toFixed(1)} m   above the usual length ${o.cross || 0}   outside ${o.out} (too long ${o.over || 0})`,
  );
}
const share = n ? (out / n) * 100 : 0;
console.log(`spans outside their range: ${out} of ${n} = ${share.toFixed(2)} %`);
const lo = (A) => (A.length ? A.reduce((a, b) => Math.min(a, b), 1e9).toFixed(2) : '-');
console.log(
  'smallest distance to a kerb',
  lo(gapRoad),
  'to a track centre',
  lo(gapTrack),
  'columns on sidewalks',
  walks.length,
  'free width there at least',
  lo(walks),
);
for (const k in bad2) console.log('  too long:', k, bad2[k].length, '|', bad2[k].slice(0, LIST).join(' | '));
for (const k in short)
  console.log('  too short:', k, short[k].length, '|', short[k].slice(0, Math.ceil(LIST / 2)).join(' | '));
for (const k in warn) console.log('  note:', k, warn[k].length, '|', warn[k].slice(0, 3).join(' | '));
let fail = 0;
for (const k in bad) {
  fail += bad[k].length;
  console.log('VIOLATION', k, bad[k].length, '|', bad[k].slice(0, LIST).join(' | '));
}
const good = !fail && share <= 1;
console.log(good ? 'all good' : 'FAILED');
process.exit(good ? 0 : 1);
