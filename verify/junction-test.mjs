// Fuzz test of core/junction.js: thousands of random junctions (2 to 6 arms, any class, width and angle, roundabouts, scrambles,
// limited room). Proves for every one of them that
//   - the carriageway polygon is simple, contains the node and ends in exactly the end lines of the trimmed ribbons,
//   - polygon, corner sidewalks, ribbons, ribbon sidewalks never overlap each other, and kerb lines are shared vertex by vertex,
//   - crossings, stop lines and islands lie inside the polygon and never touch each other,
//   - the layout rebuilt from baked (rounded) trims is the same geometry.
// Then draws a part of them with the real road layer (src/layers/roads.js) on all levels of detail and proves for the finished meshes that
//   - no two surfaces lie in the same place (lint, equal colours included), and every spot of the outlines is paved.
// Turning places at the ends of streets (one arm) are tested in the same way, cases 1000000 and up.
//   node verify/junction-test.mjs [--n 6000] [--draw 600] [--heads 600] [--seed 1] [--case k]   (--case prints one junction)
import { computeJunction, junctionLayout, onArm } from '../core/junction.js';
import { ROAD_LIST, roadWidth } from '../core/constants.js';
import { triangulate, signedArea, segInt, convexOverlap, area, bbox, inPoly } from '../core/geo.js';
import { Rng, hashN } from '../core/rng.js';
import { coplanar, sanity } from '../core/lint.js';
import { tileView, buildCell } from '../src/engine/build.js';
import roads from '../src/layers/roads.js';
import { layoutOf } from '../src/layers/roads.node.js';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  N = +arg('n', 6000),
  seed = +arg('seed', 1),
  only = arg('case'),
  DRAW = +arg('draw', 600),
  HEADS = +arg('heads', 600),
  HEAD = 1e6;
const NARROW = { 7: [4, 5.5], 8: [2.7, 3.5], 11: [2, 20], 12: [1.6, 5] },
  KINDS = ['', 'arcade', 'mall', 'market', 'yokocho', 'sando', 'mews', 'greenway', 'promenade']; // widths and characters of the small streets
const TOL = 2e-3; // m2: rounding of trims to centimetres may cost a few millimetres along a border

const tris = (p) => triangulate(p).map((t) => t.map((i) => p[i])),
  shape = (name, p) => ({ name, p, t: tris(p), b: bbox(p), a: area(p) });
const hit = (a, b) => a.b.x0 < b.b.x1 && b.b.x0 < a.b.x1 && a.b.z0 < b.b.z1 && b.b.z0 < a.b.z1;
function overlapArea(A, B) {
  if (!hit(A, B)) return 0;
  let s = 0;
  for (const a of A.t) for (const b of B.t) s += convexOverlap(a, b);
  return s;
}
function selfHit(p) {
  const n = p.length;
  for (let i = 0; i < n; i++)
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const h = segInt(p[i], p[(i + 1) % n], p[j], p[(j + 1) % n], 0);
      if (h) return [h.x, h.z];
    }
  return null;
}
const near = (a, b, e = 0.012) => Math.hypot(a[0] - b[0], a[1] - b[1]) < e,
  hasEdge = (p, a, b) =>
    p.some((q, i) => near(q, a) && (near(p[(i + 1) % p.length], b) || near(p[(i + p.length - 1) % p.length], b)));

/** A street that ends in a round turning place. */
function head(k) {
  const r = new Rng(hashN(seed, k)),
    cls = r.pick([5, 6, 6, 7, 7, 7, 8]),
    c = ROAD_LIST[cls],
    w = cls === 5 ? 8 : r.f(cls === 6 ? 5.5 : 3.5, cls === 6 ? 7 : 5.5),
    a = r.f(0, 2 * Math.PI),
    sw = () => (r.chance(0.4) ? 0 : c.sw * r.f(0.8, 1.3));
  return {
    node: { id: k, x: r.f(-24000, 24000), z: r.f(-24000, 24000), ctrl: 0, kind: 2, turn: r.f(5.5, 7.5) },
    arms: [{ id: 0, dx: Math.cos(a), dz: Math.sin(a), w, hw: w / 2, swL: sw(), swR: sw(), cls, li: 1, lo: 1, med: 0 }],
  };
}

/** Random junction. Angles: evenly spread, near T / cross, or wild with gaps down to 12 degrees. */
function make(k) {
  if (k >= HEAD) return head(k);
  const r = new Rng(hashN(seed, k)),
    n = r.i(2, 6),
    mode = r.i(0, 3),
    node = { id: k, x: r.f(-24000, 24000), z: r.f(-24000, 24000), ctrl: r.i(0, 3), kind: 1 };
  if (r.chance(0.08)) node.kind = 5;
  if (n > 3 && r.chance(0.15)) {
    node.scramble = 1;
    node.ctrl = 1;
  }
  let ang;
  for (let g = 0; ; g++) {
    const o = r.f(0, 360);
    ang = Array.from({ length: n }, (_, i) =>
      mode === 0 ? (i * 360) / n + r.f(-12, 12) : mode === 1 ? i * 90 + (r.chance(0.5) ? 0 : r.f(-6, 6)) : r.f(0, 360),
    );
    if (mode === 1 && n > 4) ang = ang.map((_, i) => (i * 360) / n);
    const s = ang.slice().sort((a, b) => a - b),
      min = mode === 2 ? 25 : 12;
    if (s.every((a, i) => (i ? a - s[i - 1] : a + 360 - s[n - 1]) >= min)) {
      ang = ang.map((a) => a + o);
      break;
    }
    if (g > 400) {
      ang = ang.map((_, i) => o + (i * 360) / n);
      break;
    }
  }
  const same = r.chance(0.3) ? r.i(2, 13) : -1;
  const arms = ang.map((d, i) => {
    const cls = same >= 0 ? same : r.i(1, 13),
      c = ROAD_LIST[cls];
    let li = c.lb,
      lo = c.lf;
    if (r.chance(0.2) && li) {
      li += r.i(0, 1);
      lo += r.i(0, 1);
    }
    if (r.chance(0.1)) {
      [li, lo] = [li + lo, 0];
    }
    const med = r.chance(0.2) ? 0 : c.med,
      w =
        NARROW[cls] && r.chance(0.7)
          ? r.f(...NARROW[cls])
          : roadWidth(cls, lo, li, med) + (r.chance(0.15) ? r.f(0, 4) : 0),
      sw = () => (r.chance(0.12) ? 0 : c.sw * (r.chance(0.25) ? r.f(0.6, 1.6) : 1));
    const a = (d * Math.PI) / 180;
    return {
      id: i,
      end: 0,
      cls,
      dx: Math.cos(a),
      dz: Math.sin(a),
      hw: w / 2,
      w,
      swL: sw(),
      swR: sw(),
      li,
      lo,
      med,
      ...(r.chance(0.2) ? { max: r.f(6, 40) } : {}),
    };
  });
  return { node, arms };
}

function check(k) {
  const { node, arms } = make(k),
    bad = [],
    R = computeJunction(node, arms),
    L = R.layout,
    fail = (what, v) => bad.push(what + (v === undefined ? '' : ' ' + (typeof v === 'number' ? v.toFixed(4) : v)));
  let sum = 0;
  if (R.trims.some((t) => !Number.isFinite(t) || t < 0)) fail('trim not finite', String(R.trims));
  if (!R.poly.length) {
    if (R.trims.some((t) => t > 0)) fail('no polygon but trims');
    return { bad, plain: 1, node, arms, R };
  }
  const S = [shape('poly', R.poly), ...R.walks.map((w, i) => shape('walk' + i, w))];
  if (signedArea(R.poly) <= 0) fail('winding');
  for (const s of S) {
    const h = selfHit(s.p);
    if (h) fail(s.name + ' crosses itself at', h.map((v, i) => (v - (i ? node.z : node.x)).toFixed(2)).join());
  }
  if (arms.length > 2 && !inPoly(R.poly, node.x, node.z)) fail('node outside');
  const nWalk = arms.reduce((s, a) => s + (a.swL > 0) + (a.swR > 0), 0);
  let joined = 0;
  for (const a of L.arms) {
    const t = R.trims[a.i],
      P = (s, u) => onArm(node, a, s, u),
      kl = P(t, -a.hw),
      kr = P(t, a.hw),
      at = R.poly.findIndex((q) => near(q, kl, 1e-6)),
      E = 40;
    if (
      at < 0 ||
      (!near(R.poly[(at + 1) % R.poly.length], kr, 1e-6) &&
        !near(R.poly[(at + R.poly.length - 1) % R.poly.length], kr, 1e-6))
    )
      fail('ribbon end not shared, arm', a.i);
    const box = (n, s0, s1, u0, u1) => S.push(shape(n + a.i, [P(s0, u0), P(s1, u0), P(s1, u1), P(s0, u1)]));
    box('road', t, t + E, -a.hw, a.hw);
    if (a.swL > 0) {
      box('swL', t, t + E, -a.WL, -a.hw);
      if (R.walks.some((w) => hasEdge(w, kl, P(t, -a.WL)))) joined++;
    }
    if (a.swR > 0) {
      box('swR', t, t + E, a.hw, a.WR);
      if (R.walks.some((w) => hasEdge(w, kr, P(t, a.WR)))) joined++;
    }
  }
  const tight = R.tight.length > 0;
  if (joined !== nWalk) fail('sidewalk not joined', `${joined}/${nWalk}`);
  for (let i = 0; i < S.length; i++)
    for (let j = i + 1; j < S.length; j++) {
      const o = overlapArea(S[i], S[j]);
      if (o > TOL) fail(`${S[i].name} x ${S[j].name}`, o);
      sum += o;
    }
  for (const w of R.walks) {
    let on = 0;
    w.forEach((q, i) => {
      const p = w[(i + 1) % w.length];
      if (hasEdge(R.poly, q, p)) on++;
    });
    if (!on && w.length > 4) fail('walk and carriageway share no kerb');
  }
  const M = [
    ...L.arms
      .filter((a) => a.cross)
      .map((a) =>
        shape('cross' + a.i, [
          onArm(node, a, a.cross[0], -a.hw),
          onArm(node, a, a.cross[1], -a.hw),
          onArm(node, a, a.cross[1], a.hw),
          onArm(node, a, a.cross[0], a.hw),
        ]),
      ),
    ...R.stops.map((s) => shape('stop' + s.arm, s.poly)),
    ...R.islands.map((p, i) => shape('island' + i, p)),
  ];
  for (let i = 0; i < M.length; i++) {
    const o = overlapArea(M[i], S[0]);
    if (Math.abs(o - M[i].a) > 0.02) fail(M[i].name + ' leaves the carriageway', M[i].a - o);
    for (let j = i + 1; j < M.length; j++) {
      const q = overlapArea(M[i], M[j]);
      if (q > 1e-4) fail(`${M[i].name} x ${M[j].name}`, q);
    }
  }
  for (const [i, a] of arms.entries())
    if (a.max && R.trims[i] > a.max + 0.02 && !R.tight.includes(i)) fail('longer than max', R.trims[i]);
  // baked round trip: node 1 mm, sizes 1 cm, directions 1e-5 (same shape; a circle may be found one 0.5 m step smaller) and 1e-3 (still a clean polygon with the same ribbon ends)
  const q = (v, e) => Math.round(v * e) / e;
  for (const e of [1e5, 1e3]) {
    const nb = { ...node, turn: 0, x: q(node.x, 1e3), z: q(node.z, 1e3) },
      B = junctionLayout(
        nb,
        arms.map((a, i) => ({
          ...a,
          hw: undefined,
          w: q(a.w, 100),
          swL: q(a.swL, 100),
          swR: q(a.swR, 100),
          dx: q(a.dx, e),
          dz: q(a.dz, e),
          t: q(R.trims[i], 100),
        })),
      );
    if (B.poly.length < 3) fail('round trip lost the polygon');
    else {
      const d = Math.abs(area(B.poly) - S[0].a);
      if (e > 1e4 && d > (L.ring ? 0.05 : 0.004) * S[0].a + 0.3) fail('round trip area', d);
      if (selfHit(B.poly)) fail('round trip polygon crosses itself');
      for (const a of B.arms)
        if (!hasEdge(B.poly, onArm(nb, a, a.t, -a.hw), onArm(nb, a, a.t, a.hw))) fail('round trip ribbon end', a.i);
    }
  }
  return {
    bad,
    tight,
    sum,
    node,
    arms,
    R,
    kinds: L.bend ? ['bend'] : L.corners.map((q) => q.kind),
    nc: R.cross.length,
    ns: R.stops.length,
    ni: R.islands.length,
  };
}

/** Junction k with 90 m of road on every arm as a tile of its own, drawn by the road layer. */
function draw(k) {
  const { node, arms } = make(k),
    r = new Rng(hashN(seed, k, 7)),
    x = Math.floor(node.x / 500) * 500 + 250,
    z = Math.floor(node.z / 500) * 500 + 250,
    q = (v, e) => Math.round(v * e) / e,
    R = computeJunction(node, arms),
    bad = [],
    y = 5,
    zone = r.i(1, 23),
    pts = [];
  const A = arms.map((a, i) => ({
      e: i + 1,
      end: r.i(0, 1),
      dx: a.dx,
      dz: a.dz,
      w: q(a.w, 100),
      swL: q(a.swL, 100),
      swR: q(a.swR, 100),
      t: R.trims[i],
      cls: a.cls,
      li: a.li,
      lo: a.lo,
      med: a.med,
      st: 'G',
    })),
    n = { id: 1, x, y, z, k: node.kind, c: node.ctrl, scramble: node.scramble, arms: A, poly: null };
  const edges = A.map((a, i) => {
    const s = a.t + r.f(20, 90),
      g = r.f(-0.05, 0.05),
      p = [
        [x, y, z],
        [x + a.dx * a.t, y, z + a.dz * a.t],
        [x + a.dx * s, y + g * (s - a.t), z + a.dz * s],
      ].filter((v, j) => j !== 1 || a.t > 0),
      e = {
        id: a.e,
        a: 1,
        b: 2 + i,
        cls: a.cls,
        lf: a.lo,
        lb: a.li,
        w: a.w,
        swL: a.swL,
        swR: a.swR,
        med: a.med,
        st: 'G',
        lvl: 0,
        nm: '',
        ta: a.t,
        tb: 0,
        p,
        ...(a.cls >= 7
          ? { kind: KINDS[hashN(k, i) % 9] }
          : hashN(k, i, 5) % 3
            ? {}
            : { lc: [[a.t - 5 + r.f(0, 40), a.t + 5 + r.f(40, 60)]] }),
      };
    return a.end
      ? {
          ...e,
          a: e.b,
          b: 1,
          lf: e.lb,
          lb: e.lf,
          swL: e.swR,
          swR: e.swL,
          ta: 0,
          tb: a.t,
          p: p.slice().reverse(),
          lc: e.lc?.map(([u, v]) => [s - v, s - u]),
        }
      : e;
  });
  const ox = x - 250,
    oz = z - 250,
    t = {
      meta: { tx: 0, tz: 0, edges, nodes: [n] },
      A: { b_f32: [], b_u32: [], lu: new Uint8Array(625).fill(zone) },
      ox,
      oz,
      h: { at: () => 4 },
      edgeById: new Map(edges.map((e) => [e.id, e])),
    };
  const take = (P) => {
    for (const [a, b, c] of tris(P))
      for (let i = 0; i < 6; i++) {
        let u = r.f(0.04, 0.96),
          v = r.f(0.04, 0.96);
        if (u + v > 1) {
          u = 1 - u;
          v = 1 - v;
        }
        pts.push([a[0] + (b[0] - a[0]) * u + (c[0] - a[0]) * v, a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v]);
      }
  };
  for (const lod of [0, 1, 2]) {
    const J = layoutOf({ ...n }, lod);
    pts.length = 0;
    if (J) for (const P of [J.poly, ...J.walks]) if (P.length > 2) take(P); // random points of the outline that this level draws
    const all = [];
    for (const c of lod < 2 ? [0, 1, 2, 3] : [-1]) {
      const o = buildCell(tileView(t, lod, c, []), [{ id: 'roads', ...roads }], {});
      for (const e of o.errors) bad.push('draw threw ' + e.split('\n').slice(0, 2).join(' '));
      const m = o.meshes.ground;
      if (!m) continue;
      all.push(m);
      if (sanity(m).nan) bad.push('NaN');
      const col = m.col.slice();
      for (let i = 0; i < col.length / 4; i++) {
        col[i * 4] = i & 255;
        col[i * 4 + 1] = i >> 8;
      }
      const w = coplanar({ ...m, col }, { gap: 0.0115, minArea: 0.01 });
      if (w.pairs)
        bad.push(
          `lod ${lod} surfaces in one place ${w.worst[0].area} m2 at ${w.worst[0].at.map((v, i) => (v + (i === 0 ? ox - x : i === 2 ? oz - z : 0)).toFixed(2))} gap ${w.worst[0].gap} ${w.worst[0].a.split(' ')[0]} ${w.worst[0].b.split(' ')[0]}`,
        );
    }
    const T = all.flatMap((m) => {
        const o = [];
        for (let i = 0; i < m.idx.length; i += 3)
          if (m.nor[m.idx[i] * 4 + 1] > 60) {
            const p = [0, 1, 2].map((j) => [m.pos[m.idx[i + j] * 3] + ox, m.pos[m.idx[i + j] * 3 + 2] + oz]);
            o.push({ p, b: bbox(p) });
          }
        return o;
      }),
      tol = 0.03,
      inside = ({ p, b }, u, v) =>
        u > b.x0 - tol &&
        u < b.x1 + tol &&
        v > b.z0 - tol &&
        v < b.z1 + tol &&
        [0, 1, 2].every((i) => {
          const a = p[i],
            c = p[(i + 1) % 3],
            l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
          return ((c[0] - a[0]) * (v - a[1]) - (c[1] - a[1]) * (u - a[0])) / l < tol;
        });
    const miss = pts.filter(([u, v]) => !T.some((f) => inside(f, u, v)));
    if (miss.length)
      bad.push(
        `lod ${lod} not paved: ${miss.length} of ${pts.length} points, e.g. ${miss[0].map((v, i) => (v - (i ? z : x)).toFixed(2))}`,
      );
  }
  return bad;
}

if (only !== undefined) {
  const c = check(+only);
  console.log(
    JSON.stringify(
      {
        bad: c.bad,
        drawn: draw(+only),
        node: c.node,
        arms: c.arms,
        trims: c.R.trims,
        kinds: c.kinds,
        corners: c.R.layout?.corners?.map((q) => ({
          k: q.kind,
          th: (q.th * 57.3).toFixed(1),
          r: q.r?.toFixed(2),
          na: q.na.toFixed(2),
          nb: q.nb.toFixed(2),
          fa: q.fa.toFixed(2),
          fb: q.fb.toFixed(2),
        })),
      },
      null,
      1,
    ),
  );
} else {
  let bad = 0,
    tight = 0,
    plain = 0;
  const kinds = {},
    S = { cross: 0, stops: 0, islands: 0 },
    trims = [],
    ex = [];
  const why = {};
  const list = [...Array(N).keys(), ...Array.from({ length: HEADS }, (_, i) => HEAD + i)];
  for (const k of list) {
    let c;
    try {
      c = check(k);
    } catch (e) {
      c = { bad: ['threw ' + e.stack.split('\n').slice(0, 3).join(' ')] };
    }
    if (c.plain) {
      plain++;
      if (!c.bad.length) continue;
    }
    if (c.tight) tight++;
    for (const q of c.kinds || []) kinds[q] = (kinds[q] || 0) + 1;
    S.cross += c.nc || 0;
    S.stops += c.ns || 0;
    S.islands += c.ni || 0;
    if (c.R) trims.push(...c.R.trims);
    if (c.bad.length) {
      bad++;
      for (const b of c.bad) {
        const w = b.replace(/[\d.,\-/]+/g, '#');
        why[w] = (why[w] || 0) + 1;
      }
      if (ex.length < 12) ex.push(`case ${k}: ${c.bad.slice(0, 4).join(' | ')}`);
    }
  }
  trims.sort((a, b) => a - b);
  console.log(
    `${N} junctions and ${HEADS} turning places (${plain} plain joints, ${tight} with less room than they need), corner kinds ${JSON.stringify(kinds)}, ${JSON.stringify(S)}, trims median ${trims[trims.length >> 1].toFixed(1)} m, 95% ${trims[Math.floor(trims.length * 0.95)].toFixed(1)} m`,
  );
  if (bad) console.log(why);
  for (const e of ex) console.log(e);
  let odd = 0;
  const ex2 = [];
  for (const k of [...list.slice(0, DRAW), ...list.slice(N, N + Math.ceil(DRAW / 3))]) {
    const b = draw(k);
    if (b.length) {
      odd++;
      if (ex2.length < 12) ex2.push(`case ${k}: ${b.slice(0, 3).join(' | ')}`);
    }
  }
  console.log(
    `${DRAW} and a third as many turning places drawn on 3 levels of detail, ${odd} with doubled or missing surfaces`,
  );
  for (const e of ex2) console.log(e);
  console.log(bad + odd ? `FAIL ${bad} outlines, ${odd} meshes` : 'PASS');
  process.exitCode = bad + odd ? 1 : 0;
}
