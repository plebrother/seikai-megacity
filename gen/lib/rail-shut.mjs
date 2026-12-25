// Streets that came into the track after all: snapped to a junction on the wrong side, joined across a low viaduct, or laid along the edge of the ballast. Stage 40 calls
// this once the level crossings are made. A crossing without room for barriers is closed (the streets end at the fence), a street that touches the track bed is moved away from it.
import { ROADS as R, NODE_KIND } from '../../core/constants.js';
import { SpatialGrid, segInt } from '../../core/geo.js';
import { trackOffsets, stationOffsets, spread } from '../../src/layers/rail-geom.js';
const dirAt = (p, k) => {
  const a = p[Math.max(0, k - 1)],
    b = p[Math.min(p.length - 1, k + 1)],
    l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
  return [(b[0] - a[0]) / l, (b[2] - a[2]) / l];
};
const hyp = Math.hypot,
  BODY = 1.95,
  ROOM = 5; // half a vehicle with its gauge; rail above the street from which even a footpath fits below the deck
/** Every span of surface track that a street cannot pass below: { l, a, b, h: distance from the axis to the edge of the track bed, st }. H: height field of the terrain. */
function spans(rail, H, deck = false) {
  const G = new SpatialGrid(60);
  for (const l of rail.lines) {
    if (l.kind === 'metro' || l.kind === 'tram' || l.kind === 'monorail') continue;
    let s = 0;
    const L = l.pts.reduce((q, p, i) => (i ? q + hyp(p[0] - l.pts[i - 1][0], p[2] - l.pts[i - 1][2]) : 0), 0),
      o = trackOffsets(l.kind, l.tracks)[0],
      half = (s0) => {
        let m = o;
        for (const q of l.stations || []) {
          let u = s0 - q.s;
          if (l.closed) u -= Math.round(u / L) * L;
          const f = spread(q, u);
          if (f > 0) m = Math.max(m, o + (stationOffsets(l.kind, l.tracks, q)[0] - o) * f);
        }
        return m + BODY;
      };
    for (let i = 1; i < l.pts.length; i++) {
      const a = l.pts[i - 1],
        b = l.pts[i],
        d = hyp(b[0] - a[0], b[2] - a[2]) || 1e-6,
        st = l.st[i - 1],
        ya = a[1] - Math.max(0, H.at(a[0], a[2])),
        yb = b[1] - Math.max(0, H.at(b[0], b[2])),
        y = Math.min(ya, yb);
      s += d;
      if (st === 'T' || ((st === 'V' || st === 'B') && y > ROOM && !deck)) continue;
      const h = Math.max(half(s - d), half(s - d / 2), half(s));
      G.insert(
        { l, a: [a[0], a[2]], b: [b[0], b[2]], ya, yb, y0: a[1], y1: b[1], d, h, st },
        Math.min(a[0], b[0]) - 14,
        Math.min(a[2], b[2]) - 14,
        Math.max(a[0], b[0]) + 14,
        Math.max(a[2], b[2]) + 14,
      );
    }
  }
  return G;
}
/** How deep a street of half width w that runs in the direction (cx, cz) reaches into the track bed at x, z, and the way out: [metres, dx, dz]. */
function depth(G, x, z, w, cx, cz) {
  let m = [0, 0, 0];
  G.query(x, z, x, z, (t) => {
    const ux = (t.b[0] - t.a[0]) / t.d,
      uz = (t.b[1] - t.a[1]) / t.d,
      u = (x - t.a[0]) * ux + (z - t.a[1]) * uz;
    if (u < -0.5 || u > t.d + 0.5) return;
    const v = (x - t.a[0]) * uz - (z - t.a[1]) * ux,
      d = t.h + w * Math.abs(ux * cx + uz * cz) - Math.abs(v);
    if (d > m[0]) m = v < 0 ? [d, -uz, ux] : [d, uz, -ux];
  });
  return m;
}
/** Changes the minor streets of g, rail: contents of rail.json. only: '' looks at everything (heights of the streets are not known yet), 'ground' only at streets that
 *  cross track on the ground (before the heights are solved), 'deck' only at streets below a deck, with their real heights. Returns { closed, moved, shortened } and the places in `at`. */
export function clearTrack(g, rail, H, only = '') {
  const G = spans(rail, H, only === 'deck'),
    N = g.nodes,
    out = { closed: 0, moved: 0, shortened: 0, at: [] },
    free = (e) => !e.dead && e.dist > 0 && e.lvl === 0 && e.st === 'G' && e.cls >= R.TRUNK,
    note = (e, w) => {
      const p = e.pts[e.pts.length >> 1];
      out.at.push(`${w} ${p[0].toFixed(0)},${p[2].toFixed(0)}`);
    };
  const hits = (e) => {
    const o = [];
    let s = 0;
    for (let k = 1; k < e.pts.length; k++) {
      const a = [e.pts[k - 1][0], e.pts[k - 1][2]],
        b = [e.pts[k][0], e.pts[k][2]],
        l = hyp(b[0] - a[0], b[1] - a[1]) || 1e-6;
      G.query(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), (t) => {
        const r = segInt(a, b, t.a, t.b);
        if (r && (t.st === 'G' || t.st === 'U' || only === 'deck' || t.ya + (t.yb - t.ya) * r.u < ROOM))
          o.push({
            t,
            y: t.y0 + (t.y1 - t.y0) * r.u,
            v: e.pts[k - 1][1] + (e.pts[k][1] - e.pts[k - 1][1]) * r.t,
            s: s + l * r.t,
            sin: Math.abs((b[0] - a[0]) * (t.b[1] - t.a[1]) - (b[1] - a[1]) * (t.b[0] - t.a[0])) / (l * t.d),
          });
      });
      s += l;
    }
    return o;
  };
  /** room between the outer rail and the next junction for the barriers and a car */ const NEAR = (e) =>
      e.x?.lc ? 4 : 6,
    joint = (v) => N[v].edges.length === 2,
    cross = new Set();
  for (const e of g.edges) {
    if (!free(e)) continue;
    const X = hits(e).filter(
      (h) =>
        only === 'ground'
          ? h.t.st === 'G'
          : only === 'deck'
            ? (h.t.st === 'V' || h.t.st === 'B') && h.y - h.v > -2 && h.y - h.v < ROOM
            : h.t.st === 'G' ||
              h.t.st === 'U' ||
              h.y - Math.min(...e.pts.map((p) => Math.max(0, H.at(p[0], p[2])))) <
                ROOM /* the street may dive below the deck */,
    );
    if (!X.length) continue;
    const len = g.length(e),
      bad = X.some((h) => {
        const need = (h.t.h + NEAR(e)) / Math.max(0.35, h.sin);
        return h.t.st !== 'G' || h.sin < 0.7 || (h.s < need && !joint(e.a)) || (len - h.s < need && !joint(e.b));
      });
    if (bad) {
      note(e, 'closed');
      g.removeEdge(e);
      out.closed++;
    } else {
      cross.add(e);
      if (!e.x?.lc && X.some((h) => h.t.st === 'G')) e.x = { ...(e.x || {}), lc: ['*'] };
    }
  }
  // streets beside the track: the points inside the bed go out sideways, with their junctions
  const fixed = (v) => N[v].edges.some((i) => !free(g.edges[i]) || cross.has(g.edges[i])),
    touched = new Set();
  if (only) return out;
  for (let round = 0; round < 3; round++)
    for (const e of g.edges) {
      if (!free(e) || cross.has(e)) continue;
      const w = e.w / 2 + 0.25;
      let deep = 0;
      const P = [e.pts[0]];
      for (let k = 1; k < e.pts.length; k++) {
        const a = e.pts[k - 1],
          b = e.pts[k],
          n = Math.max(1, Math.ceil(hyp(b[0] - a[0], b[2] - a[2]) / 6));
        for (let j = 1; j <= n; j++)
          P.push([a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n, a[2] + ((b[2] - a[2]) * j) / n]);
      }
      const D = P.map((p, k) => {
        const d = depth(G, p[0], p[2], w, ...dirAt(P, k));
        deep = Math.max(deep, d[0]);
        return d;
      });
      if (deep < 0.3) continue;
      touched.add(e);
      if (deep > 4.5) continue; // comes from the side: shortened below
      P.forEach((p, k) => {
        const [d, x, z] = D[k],
          end = k === 0 ? e.a : k === P.length - 1 ? e.b : -1;
        if (!d || (end >= 0 && fixed(end))) return;
        p[0] += x * d;
        p[2] += z * d;
        if (end >= 0) {
          N[end].x = p[0];
          N[end].z = p[2];
          for (const i of N[end].edges) {
            const f = g.edges[i],
              q = f.a === end ? f.pts[0] : f.pts[f.pts.length - 1];
            if (f !== e) {
              q[0] = p[0];
              q[2] = p[2];
            }
          }
        }
      });
      e.pts = P;
    }
  for (const e of touched) {
    if (e.dead) continue;
    const w = 0.3,
      d = e.pts.map((p, k) => depth(G, p[0], p[2], w, ...dirAt(e.pts, k))[0]);
    if (Math.max(...d) < 0.3) {
      out.moved++;
      note(e, 'moved');
      continue;
    }
    for (const end of [0, 1]) {
      const v = end ? e.b : e.a;
      if (N[v].edges.length !== 1) continue;
      const p = end ? e.pts.slice().reverse() : e.pts;
      let k = 0;
      while (k < p.length - 1 && depth(G, p[k][0], p[k][2], e.w / 2 + 0.5, ...dirAt(p, k))[0] > 0) k++;
      if (k && k < p.length - 1) {
        const q = p.slice(k);
        e.pts = end ? q.reverse() : q;
        N[v].x = q[end ? q.length - 1 : 0][0];
        N[v].z = q[end ? q.length - 1 : 0][2];
        out.shortened++;
        note(e, 'shortened');
      } else if (k) {
        note(e, 'closed');
        g.removeEdge(e);
        out.closed++;
        break;
      }
    }
  }
  return out;
}

/** Stations in the country whose exits lie away from every street get a footpath, a flight of stairs where it is steep, to the nearest road that can be reached without crossing the track.
 *  stations: extras_stations.json, wet(x, z). Stage 40, after clearTrack(). Returns the names. */
export function stationPaths(g, rail, stations, H, wet) {
  const T = spans(rail, H, true),
    G = new SpatialGrid(80),
    out = [],
    ok = (e) => !e.dead && e.lvl === 0 && e.st === 'G' && e.cls > R.BOULEVARD && !e.x?.lc && !e.x?.foot && !e.x?.noside;
  for (const e of g.edges)
    if (!e.dead && e.lvl === 0 && e.cls >= R.TRUNK)
      for (let k = 1; k < e.pts.length; k++) {
        const a = e.pts[k - 1],
          b = e.pts[k];
        G.insert(
          { e, a: [a[0], a[2]], b: [b[0], b[2]] },
          Math.min(a[0], b[0]),
          Math.min(a[2], b[2]),
          Math.max(a[0], b[0]),
          Math.max(a[2], b[2]),
        );
      }
  const box = (a, b, m) => [
    Math.min(a[0], b[0]) - m,
    Math.min(a[1], b[1]) - m,
    Math.max(a[0], b[0]) + m,
    Math.max(a[1], b[1]) + m,
  ];
  for (const s of stations) {
    if (!s.exits?.length || s.lineKind === 'tram' || s.lineKind === 'metro' || s.lineKind === 'monorail') continue;
    let best = null,
      near = 1e9;
    for (const q of s.exits)
      G.query(q.x - 190, q.z - 190, q.x + 190, q.z + 190, (t) => {
        const dx = t.b[0] - t.a[0],
          dz = t.b[1] - t.a[1],
          u = Math.max(0, Math.min(1, ((q.x - t.a[0]) * dx + (q.z - t.a[1]) * dz) / (dx * dx + dz * dz || 1))),
          c = [t.a[0] + dx * u, t.a[1] + dz * u],
          d = hyp(q.x - c[0], q.z - c[1]);
        near = Math.min(near, d - t.e.w / 2);
        if (!ok(t.e) || (best && d >= best.d)) return;
        const p = [q.x, q.z],
          e1 = [c[0] + ((p[0] - c[0]) * 1.5) / d, c[1] + ((p[1] - c[1]) * 1.5) / d];
        let hit = false;
        T.query(...box(p, c, 0), (v) => {
          if (segInt(p, c, v.a, v.b)) hit = true;
        });
        if (!hit)
          G.query(...box(p, e1, 0), (v) => {
            if (v.e !== t.e && segInt(p, e1, v.a, v.b)) hit = true;
          });
        for (let k = 0; k <= d && !hit; k += 5)
          if (wet(p[0] + ((c[0] - p[0]) * k) / d, p[1] + ((c[1] - p[1]) * k) / d)) hit = true;
        if (!hit) best = { d, e: t.e, p, c };
      });
    if (near < 14 || !best) continue;
    const { d, e, p, c } = best;
    let at = 0,
      m = 1e9,
      acc = 0;
    for (let k = 1; k < e.pts.length; k++) {
      const a = e.pts[k - 1],
        b = e.pts[k],
        l = hyp(b[0] - a[0], b[2] - a[2]) || 1e-6,
        u = Math.max(0, Math.min(1, ((c[0] - a[0]) * (b[0] - a[0]) + (c[1] - a[2]) * (b[2] - a[2])) / (l * l))),
        v = hyp(a[0] + (b[0] - a[0]) * u - c[0], a[2] + (b[2] - a[2]) * u - c[1]);
      if (v < m) {
        m = v;
        at = acc + l * u;
      }
      acc += l;
    }
    let n;
    if (at < 14) n = g.nodes[e.a];
    else if (at > acc - 14) n = g.nodes[e.b];
    else {
      const r = g.splitEdge(e, at);
      n = r.node;
      n.kind = NODE_KIND.JUNCTION;
      for (const h of [r.e1, r.e2])
        for (let k = 1; k < h.pts.length; k++) {
          const a = h.pts[k - 1],
            b = h.pts[k];
          G.insert(
            { e: h, a: [a[0], a[2]], b: [b[0], b[2]] },
            Math.min(a[0], b[0]),
            Math.min(a[2], b[2]),
            Math.max(a[0], b[0]),
            Math.max(a[2], b[2]),
          );
        }
    }
    const steep = Math.abs(H.at(p[0], p[1]) - H.at(n.x, n.z)) > 0.1 * d,
      end = g.addNode(p[0], p[1], 0, NODE_KIND.END),
      k = Math.max(2, Math.ceil(d / 12)),
      pts = Array.from({ length: k + 1 }, (_, i) => [
        n.x + ((p[0] - n.x) * i) / k,
        i ? 0 : n.y || 0,
        n.z + ((p[1] - n.z) * i) / k,
      ]);
    g.addEdge(n, end, steep ? R.STAIR : R.PEDESTRIAN, pts, { dist: e.dist || 1, w: 3, swL: 0, swR: 0 });
    out.push(`${s.name} ${Math.round(d)} m`);
  }
  return out;
}
