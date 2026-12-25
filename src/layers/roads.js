// Streets: asphalt, gutters, kerbs, sidewalks, medians and everything painted on them, from the edges and nodes of a tile.
//   roads.kit.js      frames, strips, marking painter, colours        roads.section.js  cross section of a road
//   roads.paint.js    markings, manholes, patches of an edge          roads.node.js     junctions, bends, gores
//   roads.special.js  shopping streets and stairs                     roads.glyphs.js   words and arrows as polygons
//   roads.clip.js     cuts road pieces that overlap others
// Nodes are drawn from the baked arms through core/junction.js, edges between their trims through core/ribbon.js, so both share the
// same end lines. Bridges, tunnels, walls and barriers are the work of the structures layer: nothing here leaves the road surface.
import { ROADS as R, ROAD_LIST, TILE, LAYER } from '../../core/constants.js';
import { segInt } from '../../core/geo.js';
import { approachOf } from '../../core/junction.js';
import { pointOn } from '../../core/lanes.js';
import { M } from '../../core/matids.js';
import { sane, num, fin, isPoint, look, edgeFrame, capAt, part, at, WHITE, mix } from './roads.kit.js';
import { section, profile } from './roads.section.js';
import { paintEdge, covers, tints, decode } from './roads.paint.js';
import { pedestrian, stair } from './roads.special.js';
import { drawNode, layoutOf, outlineY } from './roads.node.js';
import { clashes, edgePiece, nodePiece, cutAway } from './roads.clip.js';

const list = (v) => (Array.isArray(v) ? v : []),
  info = new WeakMap(),
  COBBLED = new Set(['mews', 'yokocho', 'sando']),
  TRACK = 3.4; // TRACK: distance of two tram tracks
/** Checked edges and nodes of the whole tile, the same for every quadrant and level of detail. */
function tileInfo(t) {
  let I = info.get(t.meta);
  if (I) return I;
  const edges = new Map(),
    nodes = new Map();
  info.set(
    t.meta,
    (I = {
      edges,
      nodes,
      clash: [],
      rail: list(t.meta.rail).filter(
        (r) => r && Array.isArray(r.p) && r.p.length > 1 && r.st === 'G' && r.p.every((q) => isPoint(q)),
      ),
    }),
  );
  for (const r of list(t.meta.edges)) {
    const e = sane(r);
    if (e && !edges.has(e.id)) edges.set(e.id, e);
  }
  const all = list(t.meta.nodes).filter((n) => n && isPoint([n.x, n.y, n.z]));
  let lost = 0;
  for (const n of all) {
    // an arm whose edge is in this tile must start at the node; a node without any known arm cannot be checked
    const arms = [];
    let known = 0,
      bad = false;
    for (const a of list(n.arms)) {
      if (!a || !ROAD_LIST[a.cls] || !(num(a.w, 0, 90) > 0.5)) continue;
      const e = edges.get(a.e),
        q = armOf(n, a, e);
      if (!q) {
        bad = true;
        break;
      }
      if (e) known++;
      arms.push(q);
    }
    if (bad) {
      lost++;
      continue;
    }
    if (!known && arms.length) lost++;
    nodes.set(n.id, {
      id: num(n.id, 0, 4e9),
      x: n.x,
      y: n.y,
      z: n.z,
      k: n.k,
      c: num(n.c, 0, 3),
      scramble: n.scramble,
      arms,
      known,
      gore: list(n.gore).filter((g) => list(g).length > 2 && g.every((p) => isPoint(p, p?.[2] === undefined ? 2 : 3))),
    });
  }
  if (lost > 4 && lost > all.length * 0.5) for (const [id, n] of nodes) if (!n.known) nodes.delete(id);
  rebuild(t, edges, nodes);
  return I;
}
function armOf(n, a, e) {
  let dx = a.dx,
    dz = a.dz,
    yt = n.y,
    F = null;
  const end = a.end ? 1 : 0,
    t = num(a.t, 0, 300);
  if (e) {
    const p = e.p,
      i = end ? p.length - 1 : 0,
      j = end ? i - 1 : 1,
      l = Math.hypot(p[j][0] - p[i][0], p[j][2] - p[i][2]);
    if (Math.hypot(p[i][0] - n.x, p[i][2] - n.z) > (e.cls <= R.RAMP ? 30 : 1.5)) return null;
    if (l > 0.01) {
      dx = (p[j][0] - p[i][0]) / l;
      dz = (p[j][2] - p[i][2]) / l;
    }
    yt = pointOn(end ? p.slice().reverse() : p, t).y;
    if (!(t > 0)) F = edgeFrame(e, 1);
  }
  if (!fin(dx + dz) || Math.hypot(dx, dz) < 0.5) return null;
  return {
    id: a.e,
    e: e || null,
    end,
    F,
    yt,
    dx,
    dz,
    w: num(a.w, 0, 90),
    swL: num(a.swL, 0, 30),
    swR: num(a.swR, 0, 30),
    t,
    cls: a.cls,
    li: num(a.li, 0, 6),
    lo: num(a.lo, 0, 6),
    med: Math.min(num(a.med, 0, 40), num(a.w, 0, 90) * 0.6),
    st: typeof a.st === 'string' ? a.st : 'G',
  };
}
/** Overlapping road pieces of the tile (roads.clip.js), found once per level of detail. */
function clashOf(I, lod) {
  return (I.clash[lod] ||= clashes([
    ...[...I.edges.values()].map((e) => edgePiece(e, lod)),
    ...[...I.nodes.values()].map((n) => {
      const L = layoutOf(n, lod);
      return nodePiece(n, L, L ? outlineY(n, L) : () => n.y);
    }),
  ]));
}
/** An edge end inside the tile without a usable node record: rebuild the node from the edges that meet there. */
function rebuild(t, edges, nodes) {
  const by = new Map(),
    rev = (e, end) => (end ? e.p.slice().reverse() : e.p);
  for (const e of edges.values())
    for (const end of [0, 1]) {
      const id = end ? e.b : e.a,
        p = rev(e, end)[0];
      if (
        !((end ? e.tb : e.ta) > 0) ||
        nodes.has(id) ||
        p[0] < t.ox ||
        p[0] >= t.ox + TILE ||
        p[2] < t.oz ||
        p[2] >= t.oz + TILE
      )
        continue;
      (by.get(id) || by.set(id, []).get(id)).push([e, end]);
    }
  for (const [id, L] of by) {
    if (L.length < 2) continue;
    const p = rev(...L[0])[0],
      n = {
        id,
        x: p[0],
        z: p[2],
        y: Math.max(...L.flatMap(([e, end]) => [rev(e, end)[0][1], pointOn(rev(e, end), end ? e.tb : e.ta).y])),
      }; // higher than all its arms, so that the ground stays below
    const arms = L.map(([e, end]) =>
      armOf(
        n,
        {
          e: e.id,
          end,
          t: end ? e.tb : e.ta,
          cls: e.cls,
          w: e.w,
          swL: end ? e.swR : e.swL,
          swR: end ? e.swL : e.swR,
          li: end ? e.lf : e.lb,
          lo: end ? e.lb : e.lf,
          med: e.med,
          st: e.st,
        },
        e,
      ),
    );
    if (arms.every(Boolean)) nodes.set(id, { ...n, k: 1, c: 0, arms, known: arms.length, gore: [] });
  }
}
/** What waits at an end of an edge: { ctrl, turns, yields }. */
function approach(I, e, end) {
  const v = end ? e.nb : e.na;
  if (v) return decode(v);
  const n = I.nodes.get(end ? e.b : e.a);
  if (!n || n.arms.length < 3) return decode(0);
  const i = n.arms.findIndex((a) => a.id === e.id && a.end === end);
  return decode(i < 0 ? 0 : approachOf(n, i));
}

/** Tracks that cross the edge at street level or run along it. gaps: arc ranges without paint, stops: stop lines [s, dir], ban: lateral ranges,
 *  flat: arc ranges of the crossings themselves, where the deck of the rail layer lies on a road without median and raised sidewalks. */
function tracks(I, e, F) {
  const o = { gaps: [], stops: [], ban: [], flat: [] };
  if (e.st !== 'G' && e.st !== 'B') return o;
  const add = (a, b) => {
    if (b > 0.2 && a < F.L - 0.2 && !o.flat.some((g) => a < g[1] + 2 && b > g[0] - 2)) o.flat.push([a, b]);
  };
  for (const v of list(e.lc)) {
    if (Array.isArray(v) && fin(v[0]) && fin(v[1])) add(Math.min(v[0], v[1]) - e.ta, Math.max(v[0], v[1]) - e.ta);
    else if (fin(v?.s ?? v)) add((v?.s ?? v) - e.ta - 4.2, (v?.s ?? v) - e.ta + 4.2);
  }
  for (const r of I.rail) {
    const tram = r.kind === 'tram',
      w = ((num(r.tracks, 1, 8) || 2) - 1) * (TRACK / 2) + (tram ? 1.25 : 2.4);
    for (let i = 1; i < F.S.length; i++) {
      const a = F.S[i - 1],
        b = F.S[i],
        l = b.s - a.s,
        hx = (b.x - a.x) / l,
        hz = (b.z - a.z) / l;
      for (let k = 1; k < r.p.length; k++) {
        const p = r.p[k - 1],
          q = r.p[k],
          L = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1,
          sin = Math.abs(((q[0] - p[0]) * hz - (q[2] - p[2]) * hx) / L);
        if (tram && sin < 0.3) {
          const d0 = (p[0] - a.x) * hz - (p[2] - a.z) * hx,
            d1 = (q[0] - a.x) * hz - (q[2] - a.z) * hx,
            s0 = (p[0] - a.x) * hx + (p[2] - a.z) * hz,
            s1 = (q[0] - a.x) * hx + (q[2] - a.z) * hz;
          if (
            Math.max(s0, s1) < 0 ||
            Math.min(s0, s1) > l ||
            Math.min(Math.abs(d0), Math.abs(d1)) > e.w / 2 ||
            Math.abs(p[1] - a.y) > 3
          )
            continue;
          const lo = Math.min(d0, d1) - w,
            hi = Math.max(d0, d1) + w,
            z = o.ban[0];
          if (z) {
            z[0] = Math.min(z[0], lo);
            z[1] = Math.max(z[1], hi);
          } else o.ban.push([lo, hi]);
          continue;
        }
        if (sin < 0.3) continue;
        const X = segInt([a.x, a.z], [b.x, b.z], [p[0], p[2]], [q[0], q[2]]);
        if (!X || Math.abs(a.y + (b.y - a.y) * X.t - p[1] - (q[1] - p[1]) * X.u) > 1.8) continue;
        const s = a.s + l * X.t,
          half = w / sin + (e.w / 2) * (Math.sqrt(1 - sin * sin) / sin);
        add(s - half, s + half);
      }
    }
  }
  // no paint on the crossing itself and a stop line on either side, but none between two crossings that leave no room for a car
  o.flat.sort((a, b) => a[0] - b[0]);
  o.flat.forEach(([a, b], i) => {
    if (e.lf && a > 2.9 && !(a - o.flat[i - 1]?.[1] < 14)) o.stops.push([a - 1.9, 1]);
    if (e.lb && b < F.L - 2.9 && !(o.flat[i + 1]?.[0] - b < 14)) o.stops.push([b + 1.9, -1]);
    o.gaps.push([a - 2.3, b + 2.3]);
  });
  return o;
}
const DIP = 1.2; // length of the ramps of a sidewalk that goes down to a level crossing
/** The road in pieces: at a crossing the median ends and the sidewalks go down to the level of the road. Both ends of the edge keep their height. */
function pieces(F, flat) {
  const Z = flat.map(([a, b]) => [Math.max(a, DIP), Math.min(b, F.L - DIP)]).filter(([a, b]) => b - a > 0.5);
  if (!Z.length) return [[0, F.L, false]];
  const o = [];
  let s = 0;
  const lift = (q) => {
    let v = 1;
    for (const [a, b] of Z) v = Math.min(v, Math.max(a - q.s, q.s - b, 0) / DIP);
    return LAYER.SIDEWALK * v;
  };
  for (const [a, b] of Z) {
    if (a - DIP - s > 0.01) o.push([s, a - DIP, null]);
    for (const [u, v] of [
      [a - DIP, a],
      [a, b],
      [b, b + DIP],
    ])
      if (v - Math.max(u, s) > 0.001) {
        o.push([Math.max(u, s), v, lift]);
        s = v;
      }
  }
  if (F.L - s > 0.01) o.push([s, F.L, null]);
  return o;
}

function drawEdge(t, I, e, lod, out) {
  if (e.st === 'T' && lod === 2) return;
  const F = edgeFrame(e, lod);
  if (!F || F.L < 0.05) return;
  const mb = out.mesh('ground'),
    m = e.p.length >> 1,
    c = e.p.length === 2 ? [(e.p[0][0] + e.p[1][0]) / 2, 0, (e.p[0][2] + e.p[1][2]) / 2] : e.p[m],
    C = look(t, c[0], c[2], e.cls, e.id),
    skirt = e.st === 'G';
  if (e.cls === R.STAIR) {
    stair(mb, lod ? mb : out.mesh(), e, F, C, lod, out);
    return;
  }
  if (e.cls === R.PEDESTRIAN) {
    pedestrian(mb, e, F, C, lod, skirt);
    return;
  }
  const X = tracks(I, e, F);
  const tint = tints(e, C),
    pr = profile(e, lod),
    old =
      (e.cls === R.ALLEY && (C.key === 'OLDTOWN' || C.key === 'HERITAGE')) || (e.cls >= R.LANE && COBBLED.has(e.kind));
  if (old) {
    C.walk = mix(C.walk, 0xb8b0a4, 0.4);
    C.pat = 3;
  }
  const base = { skirt, st: e.st, cls: e.cls, pave: old },
    cut =
      pr.m > 0 && !X.ban.length && lod < 2
        ? (s, dir) => {
            mb.use(C.kerb, M.CONCRETE);
            capAt(mb, at(F, s), pr.m, -pr.m, 0, LAYER.SIDEWALK, dir);
          }
        : null;
  for (const [a, b, lift] of X.flat.length && (e.swL > 0 || e.swR > 0 || pr.m > 0)
    ? pieces(F, X.flat)
    : [[0, F.L, null]]) {
    section(
      mb,
      part(F, a, b),
      pr,
      pr,
      C,
      lod,
      lift ? { ...base, lift, flush: true } : { ...base, tint, flush: X.ban.length > 0 },
    );
    if (cut && !lift) {
      if (b < F.L - 0.01) cut(b, 1);
      if (a > 0.01) cut(a, -1);
    }
    if (cut && lift) {
      if (a < 0.01 && e.ta > 0) cut(a, 1);
      if (b > F.L - 0.01 && e.tb > 0) cut(b, -1);
    }
  }
  if (lod === 2) return;
  const P = paintEdge(mb, e, F, C, lod, {
    ends: [approach(I, e, 0), approach(I, e, 1)],
    gaps: X.gaps,
    ban: X.ban,
    stone: old,
  });
  if (P)
    for (const [s, dir] of X.stops) {
      const n = dir > 0 ? e.lf : e.lb,
        w = e.w / 2 - 0.3,
        u = n === e.lf + e.lb ? -w : Math.max(0.12, e.med / 2 + 0.2),
        d0 = dir > 0 ? u : -w,
        d1 = dir > 0 ? w : -u;
      P.rect(s - 0.225, s + 0.225, d0, d1, WHITE);
    }
  if (lod === 0) covers(mb, e, F, C, X);
}

export default {
  build(t, lod, out) {
    const I = tileInfo(t);
    let first = null;
    const safe = (fn) => {
      try {
        fn();
      } catch (e) {
        first ||= e;
      }
    }; // one odd record must not cost the whole tile
    let X = new Map();
    safe(() => {
      X = clashOf(I, lod);
    });
    const mb = out.mesh('ground'),
      piece = (key, fn) => {
        const i0 = mb.ni,
          c = X.get(key);
        safe(fn);
        if (c) safe(() => cutAway(mb, i0, c, t.ox, t.oz, lod));
      };
    for (const id of new Set(list(t.edges).map((r) => r?.id))) {
      const e = I.edges.get(id);
      if (e) piece('e' + e.id, () => drawEdge(t, I, e, lod, out));
    }
    for (const n of I.nodes.values())
      if (t.inCell(n.x, n.z)) {
        piece('n' + n.id, () => {
          for (const a of n.arms)
            if (a.e && a.ban === undefined) {
              const F = edgeFrame(a.e, 2),
                X = F ? tracks(I, a.e, F) : null;
              a.ban = X ? X.ban.map(([lo, hi]) => (a.end ? [-hi, -lo] : [lo, hi])) : [];
              a.flush = a.ban.length > 0;
            }
          drawNode(t, n, lod, out);
        });
      }
    if (first) throw first;
  },
};
