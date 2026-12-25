// Railways of a tile: track, viaducts, bridges, overhead line, stations, level crossings. The parts are in rail-*.js.
import { planned } from './structures-viaduct-piers.js';
import { inTruss } from './rail-track-piers.js';
import { ZONE_LIST } from '../../core/constants.js';
import { SpatialGrid, inPoly, closestOnLine } from '../../core/geo.js';
import { RAIL, MAIN_BRIDGE } from '../../plan/masterplan.js';
import { annotate, trackOffsets, kindOf } from './rail-geom.js';
import { Path, cap, sweep } from './rail-path.js';
import {
  bufferStop,
  isEnd,
  headOf,
  endWall,
  headHouse,
  exitSigns,
  funicularTrack,
  funicularSteps,
  funicularStation,
} from './rail-extra.js';
import { yardItems, yardTrack, yardThing, yardWire } from './rail-yard.js';
import {
  lineStyle,
  lateral,
  track,
  ground,
  sides,
  deck,
  supports,
  monoPiers,
  bridge,
  overhead,
  trackside,
  deckTop,
} from './rail-track.js';
import { crossings, fenceGaps, crossingDeck, crossingGear, tramTrack, tramWire, portal } from './rail-cross.js';
import { design, layout, station, roofOver } from './rail-station.js';
import { near } from './rail-near.js';
import { M } from '../../core/matids.js';
import { wireSeg } from './rail-track.js';

const LINES = new Map(RAIL.map((r) => [r.id, r]));
const good = (pc) =>
  pc &&
  Array.isArray(pc.p) &&
  pc.p.length - (pc.pre ? 1 : 0) - (pc.post ? 1 : 0) >= 2 &&
  pc.p.every((q) => Array.isArray(q) && q.length > 2 && Number.isFinite(q[0] + q[1] + q[2]));
const cache = new WeakMap();

/** Pieces with their annotations and lookup grids, shared by all cells of a tile. */
function prepare(t) {
  let c = cache.get(t.meta);
  if (c) return c;
  const src = (t.meta.rail || [])
    .filter(good)
    .map((p) => ({ ...p, st: p.st || 'G', kind: p.kind || 'main', tracks: p.tracks || 2, i0: p.i0 || 0 }));
  if (src.some((p) => !p.sta)) annotate(localLines(t, src), src);
  for (const p of src) if (p.kind === 'tram') p.sta = p.sta.map((s) => ({ ...s, len: Math.min(s.len, 38) }));
  const own = new Set((t.meta.edges || []).map((e) => e.id)),
    beyond = near(t.meta.railnear, src),
    nodes = new Set((t.meta.nodes || []).map((n) => n.id)),
    home = (x, z) => x > t.ox - 9 && x < t.ox + 509 && z > t.oz - 9 && z < t.oz + 509;
  const edges = new SpatialGrid(40),
    polys = new SpatialGrid(40),
    rails = new SpatialGrid(40);
  for (const e of [...(t.meta.edges || []), ...beyond.roads.filter((e) => !own.has(e.id))]) {
    if (e.st === 'T' || !Array.isArray(e.p)) continue;
    const h = (e.w || 6) / 2 + Math.max(e.swL || 0, e.swR || 0);
    for (let i = 1; i < e.p.length; i++) {
      const p = e.p[i - 1],
        q = e.p[i];
      edges.insert(
        { e, p, q, h },
        Math.min(p[0], q[0]) - h,
        Math.min(p[2], q[2]) - h,
        Math.max(p[0], q[0]) + h,
        Math.max(p[2], q[2]) + h,
      );
    }
  }
  for (const n of [...(t.meta.nodes || []), ...beyond.nodes.filter((n) => !nodes.has(n.id))])
    if (n.poly?.length > 2) {
      let x0 = 1e9,
        z0 = 1e9,
        x1 = -1e9,
        z1 = -1e9;
      for (const q of n.poly) {
        x0 = Math.min(x0, q[0]);
        x1 = Math.max(x1, q[0]);
        z0 = Math.min(z0, q[1]);
        z1 = Math.max(z1, q[1]);
      }
      polys.insert(n, x0, z0, x1, z1);
    }
  for (const pc of src) {
    if (pc.st === 'T' || pc.kind === 'tram') continue;
    const o = trackOffsets(pc.kind, pc.tracks)[0];
    for (let i = 1; i < pc.p.length; i++) {
      const p = pc.p[i - 1],
        q = pc.p[i];
      rails.insert(
        { line: pc.line, p, q, o },
        Math.min(p[0], q[0]) - 14,
        Math.min(p[2], q[2]) - 14,
        Math.max(p[0], q[0]) + 14,
        Math.max(p[2], q[2]) + 14,
      );
    }
  }
  const on = (p, q, x, z) => {
    const dx = q[0] - p[0],
      dz = q[2] - p[2],
      l2 = dx * dx + dz * dz || 1,
      k = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[2]) * dz) / l2));
    return [Math.hypot(x - p[0] - dx * k, z - p[2] - dz * k), p[1] + (q[1] - p[1]) * k];
  };
  const env = {
    meta: t.meta,
    edges,
    h: (x, z) => (home(x, z) ? null : beyond.h(x, z)) ?? t.h.at(x, z),
    inside: (x, z) => home(x, z) || beyond.h(x, z) !== null,
    zone: (x, z) => ZONE_LIST[t.zone(x, z)]?.key || 'NONE',
    water: (x, z) => t.zone(x, z) === 26,
    /** a street (sidewalks included) lower than yMax covers the point; a column of radius inMedian may stand in a wide median */
    road: (x, z, m, yMax, inMedian = 9) =>
      edges.query(x - m, z - m, x + m, z + m, ({ e, p, q, h }) => {
        const [d, y] = on(p, q, x, z);
        return d < h + m && y < yMax && d + inMedian > (e.med || 0) / 2;
      }) ||
      polys.query(
        x - m,
        z - m,
        x + m,
        z + m,
        (n) => n.y < yMax && (inPoly(n.poly, x, z) || closestOnLine([...n.poly, n.poly[0]], x, z).d < m),
      ),
    /** a road bridge so low above the track at q that a mast would reach into its girders: the wires hang from the bridge */
    deckOver: (q) =>
      edges.query(q.x - 6, q.z - 6, q.x + 6, q.z + 6, ({ e, p, q: r, h }) => {
        if (e.st !== 'V' && e.st !== 'B') return false;
        const [d, v] = on(p, r, q.x, q.z);
        return d < h + 5 && v > q.y + 5 && v < q.y + 10.2;
      }),
    junction: (x, z, m) => polys.query(x - m, z - m, x + m, z + m, (n) => inPoly(n.poly, x, z)),
    /** height of the roadway at a point, null beside it */
    roadAt: (x, z, yMax) => {
      let b = null,
        bd = 1e9;
      if (
        polys.query(x, z, x, z, (n) => {
          if (n.y < yMax && inPoly(n.poly, x, z)) {
            b = n.y;
            return true;
          }
        })
      )
        return b;
      edges.query(x, z, x, z, ({ p, q, h }) => {
        const [d, y] = on(p, q, x, z);
        if (d < h && d < bd && y < yMax) {
          bd = d;
          b = y;
        }
      });
      return b;
    },
    /** tracks of another line lower than yMax within r of its outer track */
    track: (x, z, yMax, r, line) =>
      rails.query(x, z, x, z, (s) => {
        if (s.line === line) return;
        const [d, y] = on(s.p, s.q, x, z);
        return d < s.o + r && y < yMax;
      }),
  };
  // leads of yards: they start on a track of a line, which leaves its edge open there
  const yard = yardItems(t.meta),
    leads = [];
  if (yard)
    for (const q of yard.tracks)
      if (
        !q.pre &&
        rails.query(q.p[0][0], q.p[0][2], q.p[0][0], q.p[0][2], (s) => {
          const [d, y] = on(s.p, s.q, q.p[0][0], q.p[0][2]);
          return d < s.o + 1 && Math.abs(y - q.p[0][1]) < 1.5;
        })
      )
        leads.push(q);
  env.deckAt = (x, z) => {
    let b = -1e9;
    rails.query(x, z, x, z, (s) => {
      const [d, y] = on(s.p, s.q, x, z);
      if (d < s.o + 4.2) b = Math.max(b, y - 0.62);
    });
    return b;
  };
  c = { src, env, yard, leads };
  cache.set(t.meta, c);
  return c;
}
/** Line fragments rebuilt from the pieces of one tile, for data whose pieces carry no annotations. Stations of the neighbouring tiles
 *  are estimated from the city plan, so platforms do not stop at a tile border. */
function localLines(t, src) {
  const by = new Map(),
    out = [];
  for (const p of src) {
    if (!by.has(p.line)) by.set(p.line, []);
    by.get(p.line).push(p);
  }
  for (const [id, list] of by) {
    list.sort((a, b) => a.i0 - b.i0);
    let l = null,
      last = null;
    const plan = LINES.get(id);
    const close = () => {
      if (!l) return;
      const mine = (t.meta.stations || []).filter((s) => s.line === id && s.name),
        names = new Set(mine.map((s) => s.name)),
        S = [0];
      for (let i = 1; i < l.pts.length; i++)
        S.push(S[i - 1] + Math.hypot(l.pts[i][0] - l.pts[i - 1][0], l.pts[i][2] - l.pts[i - 1][2]));
      const nm = plan?.stations.map((s) => s[0]) || [],
        nb = (n, d) => {
          const i = nm.indexOf(n);
          return i < 0 ? '' : nm[plan.closed ? (i + d + nm.length) % nm.length : i + d] || '';
        };
      l.stations = mine
        .filter(
          (s) =>
            closestOnLine(
              l.pts.map((q) => [q[0], q[2]]),
              s.x,
              s.z,
            ).d < 30,
        )
        .map((s) => ({ ...s, prev: nb(s.name, -1), next: nb(s.name, 1) }));
      if (plan)
        for (const [end, a, b, on] of [
          [0, l.pts[0], l.pts[1], l.cont0],
          [1, l.pts[l.pts.length - 1], l.pts[l.pts.length - 2], l.cont1],
        ])
          if (on)
            for (const [name, kx, kz] of plan.stations) {
              if (!name || names.has(name)) continue;
              const x = kx * 1000,
                z = kz * 1000,
                d = Math.hypot(x - a[0], z - a[2]),
                k = l.kind === 'hsr' ? 400 : 200;
              if (
                d > k / 2 + 190 ||
                (x - a[0]) * (a[0] - b[0]) + (z - a[2]) * (a[2] - b[2]) < d * Math.hypot(a[0] - b[0], a[2] - b[2]) * 0.6
              )
                continue;
              const like = mine[0];
              l.stations.push({
                id: `${id}~${name}`,
                name,
                x,
                z,
                at: end ? S[S.length - 1] + d : -d,
                len: like?.len || k,
                width: like?.width || (l.tracks > 2 ? 34 : 18),
                platform: like?.platform || 'side',
                kind: like?.kind || 'elevated',
                prev: nb(name, -1),
                next: nb(name, 1),
              });
            }
      // the same station name gives the same design whichever tile draws it
      out.push(l);
      l = null;
    };
    for (const p of list) {
      const a = p.pre ? 1 : 0,
        b = p.p.length - (p.post ? 1 : 0),
        n = b - a - 1;
      if (!l || p.i0 !== last) {
        close();
        l = {
          id,
          kind: p.kind,
          tracks: p.tracks,
          closed: false,
          base: p.i0 - a,
          cont0: !!p.pre,
          cont1: !!p.post,
          pts: p.p.slice(0, a + 1),
          st: p.st.repeat(a),
          stations: [],
        };
      }
      l.pts.push(...p.p.slice(a + 1));
      l.st += p.st.repeat(n + (p.post ? 1 : 0));
      if (p.post) {
        l.pts.pop();
        l.st = l.st.slice(0, -1);
        l.tail = p.p[p.p.length - 1];
      } else l.tail = null;
      l.cont1 = !!p.post;
      last = p.i0 + n;
    }
    close();
  }
  return out;
}
const onBridge = (x, z) => {
  const b = MAIN_BRIDGE,
    dx = x - b.cx,
    dz = z - b.cz,
    s = dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw),
    d = dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw);
  return Math.abs(s) < b.half + 5 && Math.abs(d) < b.deckW / 2;
};

/** Stretches [s0, s1] of a piece, left and right, where the lead of a yard crosses its edge. */
function openings(P, leads, wide) {
  const o = { L: [], R: [] };
  for (const q of leads) {
    let L = null,
      R = null;
    for (let i = 1; i < q.p.length; i++) {
      const a = q.p[i - 1],
        b = q.p[i],
        n = Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 2);
      for (let k = 0; k <= n; k++) {
        const x = a[0] + ((b[0] - a[0]) * k) / n,
          y = a[1] + ((b[1] - a[1]) * k) / n,
          z = a[2] + ((b[2] - a[2]) * k) / n;
        for (let j = 1; j < P.v.length; j++) {
          const u = P.v[j - 1],
            v = P.v[j],
            dx = v.x - u.x,
            dz = v.z - u.z,
            l2 = dx * dx + dz * dz,
            f = ((x - u.x) * dx + (z - u.z) * dz) / l2;
          if (f < 0 || f > 1 || Math.abs(u.y + (v.y - u.y) * f - y) > 1.6) continue;
          const d = (x - u.x) * u.nx + (z - u.z) * u.nz,
            s = u.s + (v.s - u.s) * f,
            w = d > 0 ? wide.wl : wide.wr;
          if (Math.abs(d) < w - 2.2 || Math.abs(d) > w + 2.9) continue;
          if (d > 0) L = L ? [Math.min(L[0], s), Math.max(L[1], s)] : [s, s];
          else R = R ? [Math.min(R[0], s), Math.max(R[1], s)] : [s, s];
        }
      }
    }
    if (L && L[1] - L[0] > 1) o.L.push(L);
    if (R && R[1] - R[0] > 1) o.R.push(R);
  }
  return o;
}
function drawPiece(t, lod, out, pc, env, leads) {
  const P = new Path(pc);
  if (!P.ok) return;
  const sp = planned(t.meta, 'l', pc.line + ':' + pc.i0),
    kind = pc.kind,
    st0 = pc.st,
    mb = ((P.sp = sp), out.mesh('city')),
    gr = out.mesh('ground'),
    line = LINES.get(pc.line),
    color = line?.color ?? 0x5e8fc2,
    style = lineStyle(pc.line, kind),
    nb = pc.nb || ['', ''],
    k = kindOf(kind);
  mb.setSeed(style.h & 255);
  const D = new Map(),
    Y = new Map();
  for (const s of P.sta) {
    D.set(s.id, design(P, s, kind, pc.line));
    Y.set(s.id, layout(P, s, kind));
  }
  const elevated = st0 === 'V' || st0 === 'B',
    X =
      lod < 2
        ? crossings(P, env).filter((x) => !P.sta.some((s) => x.b > s.c - s.len / 2 && x.a < s.c + s.len / 2))
        : [];
  P.archA = nb[0] === 'V';
  P.archB = nb[1] === 'V';
  const wide = lateral(P, P.s0, P.s1),
    num = (g) => (typeof g === 'function' ? g(P.at((P.s0 + P.s1) / 2, false)) : g),
    heads = [headOf(P, 0, kind), headOf(P, 1, kind)],
    ends = [isEnd(P, 0), isEnd(P, 1)],
    roofed = roofOver(P, kind, pc.line, D, Y, num(wide.wl), num(wide.wr));
  const gate = openings(P, kind === 'tram' ? [] : leads, { wl: num(wide.wl), wr: num(wide.wr) }),
    isOpen = (l, s) => l.some((g) => s > g[0] && s < g[1]);
  for (const [fa, fb] of P.free) {
    const cutA = fa > P.s0 + 0.1 || nb[0] === '',
      cutB = fb < P.s1 - 0.1 || nb[1] === '',
      B = [fa, fb];
    for (const s of P.sta) {
      B.push(s.c - s.len / 2, s.c + s.len / 2);
      if (kind === 'mountain') B.push(s.c - s.len / 2 - 60, s.c + s.len / 2 + 60);
    }
    for (const x of X) B.push(x.a, x.b);
    for (const g of [...gate.L, ...gate.R]) B.push(...g);
    for (const h of heads) if (h) B.push(h.stop);
    if (P.pc.mid !== undefined) B.push(P.pc.mid - 60, P.pc.mid + 60);
    const S = [...new Set(B)]
      .filter((s) => s >= fa && s <= fb)
      .sort((a, b) => a - b)
      .filter((s, i, a) => !i || s - a[i - 1] > 0.05);
    for (let i = 1; i < S.length; i++) {
      const a = S[i - 1],
        b = S[i],
        m = (a + b) / 2,
        st = P.station(m),
        x = X.find((q) => m > q.a && m < q.b),
        lat = lateral(P, a, b),
        d = st && D.get(st.id),
        y = st && Y.get(st.id),
        first = i === 1,
        last = i === S.length - 1;
      if (kind === 'tram') {
        tramTrack(gr, mb, P, a, b, lat, env, lod);
        if (st && lod < 2) station(mb, out, P, st, a, b, lod, lat, kind, style, env, d, y, color);
        continue;
      }
      if (kind === 'monorail' && !st) {
        track(mb, P, a, b, lod, lat, kind, { ends: [ends[0] && first, ends[1] && last] });
        const c = P.at(m);
        if (onBridge(c.x, c.z)) continue;
        if (st0 === 'B') bridge(mb, out, P, a, b, lod, lat, kind, style, env, [cutA && first, cutB && last], sp, last);
        else monoPiers(mb, out, P, a, b, lod, lat, env, style, sp, last);
        continue;
      }
      const gapL = !!y?.L,
        gapR = !!y?.R;
      if (elevated || kind === 'monorail') {
        if (st0 === 'B' && !st)
          bridge(mb, out, P, a, b, lod, lat, kind, style, env, [cutA && first, cutB && last], sp, last);
        else {
          deck(mb, P, a, b, lod, lat, kind, style, {
            gapL,
            gapR,
            noL: isOpen(gate.L, m),
            noR: isOpen(gate.R, m),
            capA: cutA && first,
            capB: cutB && last,
            brick: style.via === 'arch' && !st,
          });
          supports(mb, out, P, a, b, lod, lat, kind, style, env, st, sp, last);
        }
      } else ground(mb, gr, P, a, b, lod, lat, env, { platL: gapL, trough: !x });
      if (kind === 'funicular') {
        funicularTrack(mb, P, a, b, lod, lat);
        if (st) {
          if (lod < 2) funicularStation(mb, P, st, a, b, lod, lat, env, d, color);
        } else funicularSteps(mb, P, a, b, lat, lod);
        continue;
      }
      const head = heads.find((h) => h && h.st === st),
        behind = heads.some((h) => h && (m - h.stop) * h.dir > 0);
      if (behind) {
        if (kind !== 'hsr' && lod < 2) {
          mb.use(0xc2bab0, M.GRAVEL);
          sweep(
            mb,
            P.run(a, b),
            [
              [lat.neg(lat.wr), deckTop(kind) + 0.02],
              [lat.wl, deckTop(kind) + 0.02],
            ].map(([f, y], i) => [
              typeof f === 'function' ? (r) => f(r) + (i ? -0.24 : 0.24) : f + (i ? -0.24 : 0.24),
              y,
            ]),
          );
        }
      } else if (x) crossingDeck(mb, P, x, a, b, lat, env, lod);
      else track(mb, P, a, b, lod, lat, kind);
      if (st) station(mb, out, P, st, a, b, lod, lat, kind, style, env, d, y, color, head ? head.e : null);
    }
    if (!elevated && kind !== 'tram' && kind !== 'monorail' && lod < 2)
      for (const sd of [1, -1]) {
        // walls and fences: open at crossings and where platforms stand
        const gaps = X.length ? fenceGaps(X, sd * num(sd > 0 ? wide.wl : wide.wr)) : [],
          B2 = [fa, fb];
        gaps.push(...(sd > 0 ? gate.L : gate.R));
        for (const s of P.sta)
          if (kind === 'funicular' || (sd > 0 ? Y.get(s.id).L : Y.get(s.id).R))
            gaps.push([s.c - s.len / 2, s.c + s.len / 2, 1]);
        for (const q of P.pc.kind === 'mountain' ? P.sta : []) B2.push(q.c - q.len / 2 - 60, q.c + q.len / 2 + 60);
        for (const g of gaps) B2.push(g[0], g[1]);
        if (P.pc.mid !== undefined) B2.push(P.pc.mid - 60, P.pc.mid + 60);
        const T = B2.filter((s) => s >= fa && s <= fb).sort((a, b) => a - b),
          hole = (s) => gaps.some((g) => s > g[0] && s < g[1]);
        for (let i = 1; i < T.length; i++) {
          const a = T[i - 1],
            b = T[i],
            m = (a + b) / 2;
          if (b - a < 0.4 || hole(m)) continue;
          const lat = lateral(P, a, b);
          if (sd > 0 ? lat.openL : lat.openR)
            sides(
              mb,
              P,
              sd,
              a,
              b,
              lod,
              lat,
              env,
              (a > P.s0 + 0.1 && hole(a - 0.1)) || (cutA && a === fa)
                ? hole(b + 0.1)
                  ? 'ab'
                  : 'a'
                : (hole(b + 0.1) && b < P.s1 - 0.1) || (cutB && b === fb)
                  ? 'b'
                  : '',
            );
        }
      }
    if (!elevated && kind !== 'tram' && lod < 2)
      for (const [e, s] of [
        [0, fa],
        [1, fb],
      ])
        if (e ? fb > P.s1 - 0.1 && 'VB'.includes(nb[1] || '-') : fa < P.s0 + 0.1 && 'VB'.includes(nb[0] || '-')) {
          const R = P.run(Math.max(fa, s - 1), Math.min(fb, s + 1)),
            fn = (g) => (r) => (typeof g === 'function' ? g(r) : g),
            L = fn(wide.wl),
            W = fn(wide.wr),
            q = P.at(Math.max(P.s0, Math.min(P.s1 - 0.01, s))),
            g = env.h(q.x, q.z) - q.y - 1.5;
          mb.use(0xcbd3da, M.CONCRETE);
          if (g < -1.8)
            cap(mb, R, e, [
              [(r) => -W(r) - 0.24, g],
              [(r) => -W(r) - 0.24, -0.66],
              [(r) => L(r) + 0.24, -0.66],
              [(r) => L(r) + 0.24, g],
            ]);
        } // abutment
  }
  for (const e of [0, 1])
    if (nb[e] === 'T' && st0 !== 'T' && kind !== 'metro' && kind !== 'monorail' && kind !== 'tram' && lod < 2)
      portal(mb, P, e, wide, kind, env, lod);
  if (kind !== 'tram' && kind !== 'metro')
    for (const e of [0, 1])
      if (ends[e] && lod < 2) {
        const h = heads[e],
          q = P.at(e ? P.s1 - 0.01 : P.s0 + 0.01),
          o = P.off(q.s),
          wl = num(wide.wl),
          wr = num(wide.wr);
        if (kind !== 'monorail') endWall(mb, P, e, wl, wr, elevated, kind, env, lod);
        if (kind === 'monorail' || kind === 'funicular') continue;
        const s = h ? h.stop - h.dir * 0.4 : e ? P.s1 - 2.6 : P.s0 + 2.6;
        for (let i = 0; i < o.length; i++)
          if (P.has(s)) bufferStop(mb, P.at(s), P.offI(i, s), e ? 1 : -1, deckTop(kind), lod);
        if (h) {
          P.wire = P.wire || [-1e9, 1e9];
          P.wire[e] = h.stop;
          headHouse(mb, out, P, h, D.get(h.st.id), h.st, lateral(P, Math.min(h.a, h.b), Math.max(h.a, h.b)), kind, lod);
        }
      }
  if (lod === 2) return;
  for (const x of X) if (lod === 0) crossingGear(mb, out, P, x, wide, env, pc.line);
  if (kind === 'tram') {
    tramWire(mb, P, lod, style, env, wireSeg);
    return;
  }
  const floor = elevated ? deckTop(kind) : -0.62,
    bt = st0 === 'B' ? style.bridge : null,
    skip = (s) => {
      const q = P.station(s);
      return (
        (q && D.get(q.id).bridge && Math.abs(s - q.c) < 17) ||
        X.some((x) => s > x.a - 1 && s < x.b + 1) ||
        isOpen(gate.L, s) ||
        isOpen(gate.R, s) ||
        env.deckOver(P.at(s))
      );
    };
  overhead(mb, P, lod, kind, style, {
    bridgeType: bt,
    roofed,
    skip,
    trussed: (s) => inTruss(sp, s),
    base: (s, sd) => {
      const q = P.station(s),
        y = q && Y.get(q.id),
        p = y && (sd > 0 ? y.L : y.R);
      return p ? { d: Math.abs(sd > 0 ? p.hi : p.lo) - 0.42, y: k.pf } : { y: floor };
    },
  });
  if (lod === 0) trackside(mb, P, kind, style, floor);
}
export default {
  lods: [0, 1, 2],
  build(t, lod, out) {
    if (!t.meta.rail?.length && !t.meta.railyards?.length && !t.meta.railnear?.length) return;
    const { src, env, yard, leads } = prepare(t),
      mb = out.mesh('city');
    if (yard) {
      for (const q of yard.tracks)
        if (t.inCell(q.x, q.z)) {
          yardTrack(mb, q, lod, env.h, leads.includes(q), env.deckAt);
          if (lod === 0 && LINES.get(q.line)?.kind !== 'monorail' && q.wire !== 0) yardWire(mb, q);
        }
      for (const q of yard.things) if (t.inCell(q.x, q.z)) yardThing(mb, out.mesh('ground'), out, q, lod, env.h);
    }
    if (lod === 0) exitSigns(t, mb, env, (s) => LINES.get(s.line)?.color ?? 0x5e8fc2);
    for (const pc of src)
      if (pc.st !== 'T' && pc.kind !== 'metro' && t.inCell(pc.x, pc.z)) drawPiece(t, lod, out, pc, env, leads);
  },
};
