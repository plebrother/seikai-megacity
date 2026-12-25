// Layer `skywalks`: elevated walkway networks (Hong Kong, Shinjuku) and the hillside escalator, drawn from the extras of stage 70 (gen/stages/70-skywalks.mjs).
// Every record has x, z (its cell), p = [[x, y, z]...] = floor line, w = width, d = design 1..7 (STYLE in skywalks-deck.js), s = seed. Records by k:
//   l  link   e: kinds of both ends (h platform, s side of another link, d door, c goes on in the next piece), va / vb: side vectors of ends that are not square,
//             o: [left, right] openings in the parapets [[s0, s1]...], c: columns [s, d, ground, median], u: arc offset, t: 0 along a street 1 across 2 to a door,
//             dr: { k: wall | terrace | hall, n: outward direction of the wall, cov }, nm: street name
//   h  platform at a joint   q: outline, y, o: openings [side, from, to, stairs], c: columns [x, z, ground], m: 1 between the round bridge and a link
//   s  stairs from p[0] (top) to the sidewalk   ws: width of the steps, es: side of the escalator beside them (0 none), n: risers, g: ground below the points
//   e  lift   y floor, g ground, v direction away from the platform          r  round bridge   r outer radius, K sides, o: openings [angle, angle], c: columns
//   t  closed tube between two towers          u  unit of the hillside escalator   sd: side of the street, rw: width of the roof, g: heights of the stairs below it
import { link, hub, ring, tube, setWide, openGate } from './skywalks-deck.js';
import { stair, lift, unit } from './skywalks-stairs.js';
import { skyFit } from './skywalks-clear.js';
import { props as TREES } from '../props/trees.js';
import { buildProp } from '../engine/props.js';
const DRAW = { l: link, h: hub, s: stair, e: lift, r: ring, t: tube, u: unit };
const size = new Map(); // height and crown radius of a tree at scale 1
function sizeOf(id) {
  let q = size.get(id);
  if (q === undefined) {
    q = null;
    if (TREES[id]) {
      const b = buildProp(TREES[id], id, 0).box;
      q = [b[4], Math.max(-b[0], b[3], -b[2], b[5])];
    }
    size.set(id, q);
  }
  return q;
}
/** Trees that yards and parks have set beside a deck: smaller where the crown would grow into it, gone where there is no room. (Street trees look for themselves.) */
function prune(t, out) {
  if (!t.meta?.sky_clear?.length || !(out.i instanceof Map)) return;
  for (const [id, a] of out.i) {
    const q = id.startsWith('tree_') ? sizeOf(id) : null;
    if (!q) continue;
    let n = 0;
    for (let i = 0; i + 5 < a.length; i += 6) {
      const s = skyFit(t.meta, a[i] + out.ox, a[i + 2] + out.oz, a[i + 1], q[0], q[1], a[i + 4]);
      if (!s) continue;
      for (let k = 0; k < 6; k++) a[n + k] = a[i + k];
      a[n + 4] = s;
      n += 6;
    }
    a.length = n;
  }
}
const STEPS = new WeakMap();
/** Step of 13 mm for every record of a tile: pieces that touch or lie on each other never get the same one, so no two decks share a plane. */
function steps(list) {
  let L = STEPS.get(list);
  if (L) return L;
  L = new Uint8Array(list.length);
  STEPS.set(list, L);
  const { hypot, max, min } = Math;
  const S = list.map((o) => {
    const h = max(0.1, (o.w || 1) / 2),
      P = o.k === 'h' && o.q ? [...o.q, o.q[0]] : o.p.map((q) => [q[0], q[2]]);
    if (o.k === 'r') P.push(P[0]);
    const r = o.k === 'h' ? 0.1 : h,
      X = P.map((q) => q[0]),
      Z = P.map((q) => q[1]);
    return { P, r, hub: o.k === 'h', b: [min(...X) - r, min(...Z) - r, max(...X) + r, max(...Z) + r] };
  });
  const near = (p, a, b) => {
      const dx = b[0] - a[0],
        dz = b[1] - a[1],
        t = max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
      return hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t);
    },
    inside = (P, [x, z]) => {
      let c = false;
      for (let i = 0, j = P.length - 1; i < P.length; j = i++)
        if (P[i][1] > z !== P[j][1] > z && x < ((P[j][0] - P[i][0]) * (z - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0])
          c = !c;
      return c;
    };
  const cross = (a, b, c, d) => {
    const s = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0;
  };
  const touch = (A, B) => {
    if (A.b[0] > B.b[2] || B.b[0] > A.b[2] || A.b[1] > B.b[3] || B.b[1] > A.b[3]) return false;
    const g = A.r + B.r + 0.3;
    if ((A.hub && inside(A.P, B.P[0])) || (B.hub && inside(B.P, A.P[0]))) return true;
    for (let i = 1; i < A.P.length; i++)
      for (let j = 1; j < B.P.length; j++) {
        const [a, b, c, d] = [A.P[i - 1], A.P[i], B.P[j - 1], B.P[j]];
        if (cross(a, b, c, d) || near(a, c, d) < g || near(b, c, d) < g || near(c, a, b) < g || near(d, a, b) < g)
          return true;
      }
    return false;
  };
  for (let i = 1; i < list.length; i++) {
    let used = 0,
      k = 0;
    for (let j = 0; j < i; j++) if (!((used >> L[j]) & 1) && touch(S[i], S[j])) used |= 1 << L[j];
    while ((used >> k) & 1) k++;
    L[i] = k;
  }
  return L;
}
export default {
  lods: [0, 1, 2],
  build(t, lod, out) {
    prune(t, out);
    if (lod === 0)
      for (const d of t.meta?.skydoors || [])
        if (d.k === 'terrace' && t.inCell(d.lx, d.lz)) openGate(out.mesh('city'), out.ox, out.oz, d);
    const list = t.meta?.skywalks;
    if (!list?.length) return;
    let mb = null;
    if (lod === 0)
      out.reach = (it, p) => {
        let b = 1e9;
        for (const o of list)
          if (o !== it && o.k === 'l')
            for (let i = 1; i < o.p.length; i++) {
              const [q, r] = [o.p[i - 1], o.p[i]],
                dx = r[0] - q[0],
                dz = r[2] - q[2],
                u = Math.max(0, Math.min(1, ((p.x - q[0]) * dx + (p.z - q[2]) * dz) / (dx * dx + dz * dz || 1)));
              b = Math.min(b, Math.hypot(q[0] + dx * u - p.x, q[2] + dz * u - p.z));
            }
        return b < 5 ? b : 1.6;
      }; // from the side of a deck to its middle
    if (lod === 0)
      out.round = (h) =>
        list
          .filter((o) => o.k === 'r')
          .sort((a, b) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z))[0] || null; // the round bridge of a joint
    let m = 0;
    if (lod === 0)
      for (const it of list)
        if (t.inCell(it.x, it.z))
          m +=
            it.k === 'r'
              ? 160
              : it.k === 's' || it.k === 'u'
                ? 30
                : it.k === 'l'
                  ? it.p.reduce((a, p, i, P) => (i ? a + Math.hypot(p[0] - P[i - 1][0], p[2] - P[i - 1][2]) : 0), 0)
                  : 0;
    setWide(1 + 0.6 * Math.max(0, Math.min(1, (m - 450) / 250))); // cells with several networks get by with fewer posts
    for (const it of list) {
      const f = DRAW[it.k];
      if (!f || !Number.isFinite(it.x + it.z) || !t.inCell(it.x, it.z)) continue;
      mb ||= out.mesh('city');
      mb.setSeed((it.s || 0) & 255);
      mb.push().translate(0, steps(list)[list.indexOf(it)] * 0.013, 0);
      f(mb, out, it, lod);
      mb.pop();
    }
  },
};
