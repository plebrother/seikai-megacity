// Junction geometry shared by the generator (stage 50), the road layer, the traffic simulation and the validators.
//
//   computeJunction(node, arms) -> { trims, poly, walks, cross, stops, islands, approach, layout }
//     arms: [{ id, end, dx, dz (unit direction pointing AWAY from the node), hw or w, swL, swR (sidewalks left / right of that
//     direction), cls, li, lo (lanes entering / leaving), med, max (optional: longest trim this arm can afford) }]
//     trims: metres per arm. poly: carriageway polygon [[x,z]..] between the trimmed ends ([] = plain joint, trims 0).
//     Edges must be straight and level from the node to their trim, and ta + tb must stay below the edge length.
//   junctionLayout(node, arms with t) -> the same geometry rebuilt from baked trims, in full detail (kerb lines, crossings...).
//
// How it works: arms are sorted by angle. Everything between arm a and the next arm b lies in the sector between their axes, so
// two corners can never touch. A corner is a `fillet` (kerb return with a radius), a `taper` (obtuse corner between roads of
// different width) or a `sweep` (the outside of a bend, angle >= 180 degrees). `ring` replaces fillets at roundabouts.
// One arm: a street that ends. With node.turn (radius in metres) or a baked trim it ends in a round turning place around the node, otherwise there is no polygon.
import { ROADS as R, ROAD_LIST, NODE_CTRL as C, NODE_KIND as K } from './constants.js';
const { PI, abs, min, max, hypot, sqrt, sin, cos, tan, atan2, asin, acos, ceil } = Math,
  TAU = PI * 2;
const clamp = (v, a, b) => max(a, min(b, v)),
  lerp = (a, b, t) => a + (b - a) * t;

// by road class id:   EXP RAMP TRNK BLVD AVE COLL STR LANE ALLEY MTN IND PED STAIR SERV
export const KERB_R = [12, 10, 12, 10, 8, 6, 4.5, 3, 3, 8, 10, 2, 1, 5]; // kerb return radius of a square corner
const BEND_R = [60, 20, 14, 12, 9, 5, 2.5, 1.5, 1, 7, 8, 1.5, 0.6, 3]; // extra radius inside a bend, beyond the sidewalk
const ZEBRA = [0, 4, 5, 5, 4, 4, 3, 3, 0, 3, 4, 0, 0, 3]; // crossing width
const GAP = [0, 1.6, 2, 2, 1.8, 1.5, 1.2, 1, 0.8, 1.2, 1.8, 0, 0, 1.2]; // crossing to stop line
export const STOP_W = (cls) => (cls <= R.COLLECTOR || cls === R.INDUSTRIAL ? 0.45 : 0.3);
const foot = (cls) => cls === R.PEDESTRIAN || cls === R.STAIR;

/** Point s metres out on arm a and u metres to its right (negative: left). */
export const onArm = (O, a, s, u) => [O.x + a.dx * s - a.dz * u, O.z + a.dz * s + a.dx * u];
// Where the line u right of a meets the line v left of b (angle th from a to b): distances along a and along b.
const meet = (u, v, th) => {
  const c = cos(th),
    s = sin(th);
  return [(v + u * c) / s, (u + v * c) / s];
};
const arcSeg = (r, ang, tol) => (r < 0.05 ? 1 : clamp(ceil(abs(ang) / (2 * acos(max(0.2, 1 - tol / r)))), 1, 14));

function prepare(node, arms, turn = 0) {
  const A = arms
    .map((a, i) => {
      const l = hypot(a.dx, a.dz) || 1,
        cls = ROAD_LIST[a.cls] ? a.cls : R.STREET,
        hw = max(0.4, a.hw ?? a.w / 2) || 3,
        sl = max(0, a.swL || 0),
        sr = max(0, a.swR || 0),
        dx = a.dx / l || 0,
        dz = a.dz / l || 0;
      return {
        i,
        id: a.id ?? a.e,
        dx: dx || dz ? dx : 1,
        dz,
        hw,
        swL: sl,
        swR: sr,
        WL: hw + sl,
        WR: hw + sr,
        cls,
        pr: cls === R.RAMP ? 5 : ROAD_LIST[cls].pr,
        li: a.li ?? 1,
        lo: a.lo ?? 1,
        med: a.med || 0,
        max: a.max ?? Infinity,
        t: max(0, a.t || 0),
        ang: atan2(dz, dx),
      };
    })
    .sort((a, b) => a.ang - b.ang || a.i - b.i);
  const n = A.length,
    J = {
      O: { x: node.x, z: node.z },
      A,
      n,
      ctrl: node.ctrl ?? node.c ?? 0,
      ring: (node.kind ?? node.k) === K.ROUNDABOUT && n > 1,
      head: null,
      scramble: !!node.scramble,
      Q: [],
    };
  for (let k = 0; k < n; k++) {
    const a = A[k],
      b = A[(k + 1) % n];
    let th = b.ang - a.ang;
    if (k === n - 1) th += TAU;
    J.Q.push(plan(a, b, clamp(th, 0, TAU)));
  }
  if (n === 1) headPlan(J, turn);
  roles(J);
  if (J.ring) ringPlan(J);
  return J;
}

/** Who gives way, who gets a crossing and a stop line. */
function roles(J) {
  const V = J.A.filter((a) => !foot(a.cls) && a.li + a.lo > 0),
    hp = max(0, ...V.map((a) => a.pr)),
    M = V.filter((a) => a.pr === hp);
  let main = M;
  if (M.length > 2) {
    let best = 2;
    for (const a of M)
      for (const b of M) {
        if (a.i >= b.i) continue;
        const d = a.dx * b.dx + a.dz * b.dz + (a.i + b.i) * 1e-4;
        if (d < best) {
          best = d;
          main = [a, b];
        }
      }
  }
  const sw = J.A.some((a) => a.swL + a.swR > 0);
  J.likely = !J.ctrl && !J.ring && V.length > 2 && V.filter((a) => a.pr >= 5).length > 2;
  for (const a of J.A) {
    const v = V.includes(a),
      sig = J.ctrl === C.SIGNAL;
    a.zw = J.scramble && ZEBRA[a.cls] > 0 ? 8 : ZEBRA[a.cls];
    /* wide bands at a scramble crossing */ a.minor = v && J.n > 2 && !main.includes(a);
    if (J.n < 3 && !J.ring) continue;
    if (J.ring) {
      a.wc = v && a.swL + a.swR > 0 && ZEBRA[a.cls] > 0;
      a.ws = false;
      continue;
    }
    a.wc = v && ZEBRA[a.cls] > 0 && (sig ? sw || a.hw > 2.5 : J.ctrl > 0 && a.minor && a.swL + a.swR > 0);
    a.ws = v && a.li > 0 && (sig || a.minor);
  }
}

/** Shape of the corner between a (its right side) and b (its left side): kind, hard trim needs na nb, comfortable ends fa fb. */
function plan(a, b, th) {
  const q = { a, b, th, hA: a.hw, hB: b.hw, WA: a.WR, WB: b.WL, r: 0, na: 0, nb: 0, fa: 0, fb: 0 },
    dw = max(abs(q.hA - q.hB), abs(q.WA - q.WB));
  if (th >= PI - 1e-6) {
    q.kind = 'sweep';
    q.fa = q.fb = min(14, 2.2 * dw);
    return q;
  }
  const T = max(th, 0.03);
  q.cot = 1 / tan(T / 2);
  q.k = meet(q.hA, q.hB, T);
  q.X = meet(q.WA, q.WB, T);
  q.th = T;
  q.kind = 'fillet';
  q.na = max(0, q.k[0], q.X[0]);
  q.nb = max(0, q.k[1], q.X[1]);
  const tm = max(q.WA, q.WB) * q.cot;
  if (T > 1.75 && max(q.na, q.nb) > tm * 1.15 + 1) {
    q.kind = 'taper';
    q.na = q.nb = tm;
    q.fa = q.fb = max(tm + 0.05, min(14, 2.2 * dw));
    return q;
  }
  q.r = niceRadius(q);
  q.fa = max(q.k[0] + q.r * q.cot, 0);
  q.fb = max(q.k[1] + q.r * q.cot, 0);
  return q;
}
function niceRadius(q) {
  const { a, b, th, hA, hB, WA, WB, k, X, cot } = q,
    r0 = min(KERB_R[a.cls], KERB_R[b.cls]),
    sa = WA - hA,
    sb = WB - hB;
  let r = min(r0 * clamp(1 / cot, 1, 2.5), ((r0 >= 8 && th < 1.25 ? 2.4 : 1.3) * r0) / cot);
  if (sa > 0 && sb > 0) {
    // the kerb must leave a walkable strip in front of the lot corner X
    const keep = min(max(0.8, 0.45 * min(sa, sb)), 0.7 * min(sa, sb));
    if (cornerRoom(q, r) < keep) {
      let lo = 0,
        hi = r;
      for (let i = 0; i < 16; i++) {
        const m = (lo + hi) / 2;
        if (cornerRoom(q, m) < keep) hi = m;
        else lo = m;
      }
      r = lo;
    }
  } else if (sa > 0) r = min(r, (X[1] - k[1] - 0.15 - 1.1 * max(0, -cos(th) / sin(th))) / cot);
  else if (sb > 0) r = min(r, (X[0] - k[0] - 0.15 - 1.1 * max(0, -cos(th) / sin(th))) / cot);
  return max(0, r);
}
/** Narrowest place of the sidewalk between a kerb return of radius r and the lots, which fill the wedge beyond both outer lines. */
function cornerRoom({ th, hA, WA, WB, k, X, cot }, r) {
  const c = cos(th),
    s = sin(th),
    ms = k[0] + r * cot,
    mu = hA + r;
  let best = 1e9; // frame of arm a: s along, u to the right
  for (let i = 0; i <= 12; i++) {
    const f = -PI / 2 - ((PI - th) * i) / 12,
      p = ms + cos(f) * r,
      u = mu + sin(f) * r,
      dx = p - X[0],
      du = u - WA,
      ta = max(0, dx),
      tb = max(0, dx * c + du * s);
    if (u > WA && p * s - u * c > WB) return -1;
    best = min(best, hypot(dx - ta, du), hypot(dx - tb * c, du - tb * s));
  }
  return best;
}
/** Roundabout: outer radius ro so that every entry curve (radius re) fits between its neighbours. */
function ringPlan(J) {
  const top = max(...J.A.map((a) => (foot(a.cls) ? 0 : a.pr))),
    lanes = max(1, ...J.A.map((a) => a.li)),
    sw = max(...J.A.map((a) => max(a.swL, a.swR))),
    re = max(5, sw + 2),
    wc = lanes > 1 ? 9 : 5.8,
    w = max(...J.A.map((a) => a.hw));
  let ro = max(top >= 8 ? 24 : top >= 6 ? 18 : top >= 5 ? 14 : 11, w + 3, wc + 4);
  const al = (a, o) => asin(min(1, (a.hw + re) / (o + re)));
  for (; ro < 44; ro += 0.5) if (J.Q.every((q) => al(q.a, ro) + al(q.b, ro) < q.th - 0.02)) break;
  if (ro >= 44) {
    J.ring = false;
    roles(J);
    return;
  }
  J.ring = { re, wc, lanes: lanes > 1 ? 2 : 1 };
  ringShape(J, ro);
}
const headEase = (a) => max(3, max(a.swL || 0, a.swR || 0) + 1);
/** Radius of the turning place at the end of a street with a baked arm (0: there is none): it follows from the trim, so no other number has to be stored. */
export function headRadius(a) {
  const re = headEase(a);
  return a.t > 0 ? sqrt(a.t ** 2 + ((a.hw ?? a.w / 2) + re) ** 2) - re : 0;
}
/** Turning place: a circle of radius ro around the node, joined to the kerbs with curves of radius re. */
function headPlan(J, r) {
  const a = J.A[0],
    q = J.Q[0],
    re = headEase(a),
    ro = r || headRadius(a);
  if (ro < a.hw + 0.8) return;
  J.head = { re, ro };
  q.kind = 'ring';
  q.th = TAU;
  q.na = q.nb = q.fa = q.fb = r ? sqrt((r + re) ** 2 - (a.hw + re) ** 2) : a.t;
  q.r = re;
}
function ringShape(J, ro) {
  const g = J.ring,
    re = g.re,
    s = (a) => sqrt((ro + re) ** 2 - (a.hw + re) ** 2);
  g.ro = ro;
  g.ri = ro - g.wc;
  for (const q of J.Q) {
    q.kind = 'ring';
    q.na = q.fa = s(q.a);
    q.nb = q.fb = s(q.b);
    q.r = re;
  }
}

/** Room an arm wants beyond the corners, for the crossing and the stop line. */
function wish(a, sig) {
  const z = a.wc || (sig && ZEBRA[a.cls] > 0 && !foot(a.cls)) ? (a.zw ?? ZEBRA[a.cls]) : 0,
    st = a.ws || (sig && a.li > 0) ? STOP_W(a.cls) + 0.2 : 0;
  return z ? a.soft + 0.25 + z + (st ? GAP[a.cls] + st : 0.2) : st ? a.clear + 0.3 + st : 0;
}
/** Per arm: g where the straight approach begins, soft the first place for a crossing, clear beyond the crossing road. */
function settle(J) {
  for (const a of J.A) {
    a.g = J.n > 2 ? 0.5 : 0;
    a.soft = 0.5;
    a.clear = 0;
  }
  const put = (a, g, soft, clear) => {
    a.g = max(a.g, g);
    a.soft = max(a.soft, soft);
    a.clear = max(a.clear, clear);
  };
  for (const q of J.Q) {
    const { a, b } = q;
    if (q.kind === 'sweep') {
      const na = q.hA > q.hB + 0.05 ? q.fa : 0,
        nb = q.hB > q.hA + 0.05 ? q.fb : 0;
      put(a, q.fa, na, na);
      put(b, q.fb, nb, nb);
      continue;
    }
    if (q.kind === 'taper' || q.kind === 'bad') {
      put(a, q.fa, q.fa, q.fa);
      put(b, q.fb, q.fb, q.fb);
      continue;
    }
    if (q.kind === 'ring') {
      put(a, q.fa, q.fa, q.fa);
      put(b, q.fb, q.fb, q.fb);
      continue;
    }
    const x = min(q.r * q.cot, q.r > 0.8 ? sqrt(1.6 * q.r - 0.64) : q.r); // the kerb is within 0.8 m of its straight line from here on
    put(a, q.WA > q.hA ? max(q.na, q.fa) : q.fa, max(q.fa - x, q.k[0] + 0.4), q.na);
    put(b, q.WB > q.hB ? max(q.nb, q.fb) : q.fb, max(q.fb - x, q.k[1] + 0.4), q.nb);
  }
}

/** plan: only { trims, tight } (fast, for the passes that search the trims of a whole network). */
export function computeJunction(node, arms, { plan: planOnly = false } = {}) {
  const n = arms.length,
    trims = new Array(n).fill(0),
    none = {
      trims,
      poly: [],
      walks: [],
      cross: [],
      stops: [],
      islands: [],
      approach: arms.map(() => 0),
      layout: null,
      tight: [],
    };
  if (!n || (n < 2 && !node.turn)) return none;
  const J = prepare(node, arms, node.turn),
    [a, b] = J.A;
  if (n < 2 && !J.head) return none;
  if (n === 2 && !J.ring) {
    const c = a.dx * b.dx + a.dz * b.dz,
      d = max(abs(a.hw - b.hw), abs(a.swL - b.swR), abs(a.swR - b.swL), abs(a.med - b.med));
    if (c < -0.96 && d < 0.05) return none;
    const al = min(J.Q[0].th, J.Q[1].th),
      W = J.Q[0].th <= PI ? max(a.WR, b.WL) : max(a.WL, b.WR),
      t =
        max(
          (W + min(BEND_R[a.cls], BEND_R[b.cls])) / tan(al / 2),
          d >= 0.05 ? clamp(4 * d, 2, a.cls <= R.RAMP ? 40 : 16) : 0,
          1,
        ) + 0.05;
    for (const q of J.A) {
      q.hard = (W + 0.3) / tan(al / 2) + 0.05;
      q.t = q.max < t ? max(q.hard, q.max) : t;
    }
    if (a.t !== b.t && d < 0.05) a.t = b.t = min(a.t, b.t);
  } else {
    settle(J);
    for (const q of J.Q) {
      q.a.hard = max(q.a.hard || 1, q.na + 0.05);
      q.b.hard = max(q.b.hard || 1, q.nb + 0.05);
    }
    for (const p of J.A) {
      const g = max(p.hard, p.g + 0.05),
        w = max(g, wish(p, J.likely));
      p.t = w <= p.max ? w : max(p.hard, p.max);
    }
  }
  const tight = [];
  for (const p of J.A) {
    p.t = ceil(p.t * 100 - 1e-6) / 100;
    trims[p.i] = p.t;
    if (p.t > p.max + 0.02) tight.push(p.i);
  }
  if (planOnly) return { ...none, tight };
  const L = junctionLayout(
    node,
    arms.map((p, i) => ({ ...p, t: trims[i] })),
  );
  return {
    trims,
    poly: L.poly,
    walks: L.walks,
    cross: L.cross,
    stops: L.stops,
    islands: L.islands,
    approach: arms.map((_, i) => approachCode(J, i)),
    layout: L,
    tight,
  };
}

/** Turns possible for a vehicle arriving on arm i: bit 0 left, bit 1 straight on, bit 2 right. arms as in computeJunction. */
export function turnsFrom(arms, i) {
  const a = arms[i];
  let m = 0;
  arms.forEach((b, j) => {
    if (j === i || !((b.lo ?? 1) > 0) || foot(b.cls)) return;
    const c = -(a.dx * b.dx + a.dz * b.dz),
      s = a.dx * b.dz - a.dz * b.dx,
      t = atan2(s, c);
    if (abs(t) < 0.65) m |= 2;
    else if (abs(t) < 2.9) m |= t > 0 ? 1 : 4;
  });
  return m;
}
/** One small number per arm that tells an edge what waits at its end: control | turns << 2 | gives way << 5. Stage 50 may store it in the edge
 *  extras as na / nb, because the node itself often lives in another tile. */
function approachCode(J, i) {
  const S = J.A.slice().sort((p, q) => p.i - q.i);
  return J.n < 3 ? 0 : J.ctrl | (turnsFrom(S, i) << 2) | (S[i].minor ? 32 : 0);
}
export const approachOf = (node, i) => approachCode(prepare(node, node.arms), i);
export const approachCodes = (node, arms) => {
  const J = prepare(node, arms);
  return arms.map((_, i) => approachCode(J, i));
};

/** Full layout from baked trims (arm.t). tol: chord error of curves in metres. */
export function junctionLayout(node, arms, { tol = 0.04 } = {}) {
  const J = prepare(node, arms),
    { O, A, n, Q } = J,
    L = {
      O,
      arms: A,
      corners: Q,
      n,
      ctrl: J.ctrl,
      ring: null,
      bend: null,
      poly: [],
      walks: [],
      cross: [],
      stops: [],
      islands: [],
      diagonals: [],
      core: null,
    };
  if (!n || (n < 2 && !J.head) || A.every((a) => a.t <= 0)) return L;
  if (n === 2 && !J.ring && bend(J, L, tol)) return L;
  if (J.ring) {
    const ok = () => A.every((a, k) => a.t >= max(Q[k].fa, Q[(k + n - 1) % n].fb));
    for (let i = 0; i < 3 && !ok(); i++) ringShape(J, J.ring.ro - 0.5);
    if (!ok()) {
      J.ring = false;
      roles(J);
      Q.forEach((q, k) => {
        Q[k] = plan(q.a, q.b, q.th);
      });
    }
  }
  for (const q of Q) {
    fit(q);
    if (q.kind !== 'fillet' && q.kind !== 'ring') {
      if (q.a.t - q.fa < 0.03) q.fa = q.a.t;
      if (q.b.t - q.fb < 0.03) q.fb = q.b.t;
    }
  }
  settle(J);
  L.ring = J.ring || null;
  for (const a of A) {
    a.t = max(a.t, 0.01);
    a.g = min(a.g, a.t);
  }
  for (const q of Q) shape(O, q, tol, J.ring || J.head);
  // markings: crossing [s0,s1] and stop line [s0,s1] along the arm
  for (const a of A) {
    const lim = a.t - 0.12,
      c0 = a.soft + 0.25,
      sw = STOP_W(a.cls),
      Z = a.zw ?? ZEBRA[a.cls],
      need = a.ws ? GAP[a.cls] + sw : 0;
    a.cross = a.stop = null;
    if (a.wc) {
      let d = min(Z, lim - c0 - need);
      if (d < 2.4) d = min(Z, lim - c0);
      if (d >= 2.2) a.cross = [c0, c0 + d];
    }
    if (a.ws) {
      const s0 = a.cross ? min(a.cross[1] + GAP[a.cls], lim - sw) : a.clear + 0.3;
      if (s0 + sw <= lim + 0.01 && s0 >= (a.cross ? a.cross[1] + 0.7 : 0)) a.stop = [s0, s0 + sw];
    }
    if (a.cross) {
      const [s0, s1] = a.cross,
        m = onArm(O, a, (s0 + s1) / 2, 0);
      L.cross.push({
        arm: a.i,
        s0,
        s1,
        x: m[0],
        z: m[1],
        ux: -a.dz,
        uz: a.dx,
        len: 2 * a.hw,
        wid: s1 - s0,
        poly: [onArm(O, a, s0, -a.hw), onArm(O, a, s1, -a.hw), onArm(O, a, s1, a.hw), onArm(O, a, s0, a.hw)],
      });
    }
    if (a.stop) {
      const [s0, s1] = a.stop,
        [u0, u1] = inbound(a);
      L.stops.push({
        arm: a.i,
        s0,
        s1,
        u0,
        u1,
        poly: [onArm(O, a, s0, u0), onArm(O, a, s1, u0), onArm(O, a, s1, u1), onArm(O, a, s0, u1)],
      });
    }
  }
  // a pedestrian street that runs into a road without signals gets a crossing in the middle of the junction
  if (n > 2 && !J.ring && J.ctrl !== C.SIGNAL && !J.scramble) {
    const f = A.find((a) => a.cls === R.PEDESTRIAN),
      V = A.filter((a) => !foot(a.cls));
    if (f && V.length > 1 && V.length < 4) L.core = middle(O, f, V);
  }
  if (L.core) L.cross.push({ arm: -1, ...L.core, poly: null });
  if (J.scramble && n > 2 && !J.ring) diagonals(L, J);
  // the polygons, all the way out to the trims
  const P = [];
  A.forEach((a, k) => {
    const q = Q[k];
    P.push(onArm(O, a, a.t, -a.hw), onArm(O, a, a.t, a.hw), ...inner(O, q));
    const w = walkPoly(O, q);
    if (w) L.walks.push(w);
  });
  L.poly = clean(P);
  for (const q of Q) if (q.island) L.islands.push(q.island);
  if (J.ring)
    L.islands.push(
      Array.from({ length: 28 }, (_, i) => [
        O.x + cos((i / 28) * TAU) * J.ring.ri,
        O.z + sin((i / 28) * TAU) * J.ring.ri,
      ]),
    );
  return L;
}
/** Crossing in the middle of a junction, in line with the pedestrian street f. arm.over: how far it reaches into the arms V. Null when it would
 *  touch a crossing or stop line, run far along an arm or have no room. */
function middle(O, f, V) {
  const len = 2 * max(...V.map((a) => a.hw)) + 0.5,
    wid = min(5, 2 * f.hw - 1);
  if (wid < 2) return null;
  for (const a of V) {
    let s = 0;
    for (let i = 0; i <= 12; i++)
      for (const u of [-wid / 2, 0, wid / 2]) {
        const v = (i / 12 - 0.5) * len,
          x = f.dx * v - f.dz * u,
          z = f.dz * v + f.dx * u;
        if (abs(z * a.dx - x * a.dz) < a.hw + 0.3) s = max(s, x * a.dx + z * a.dz);
      }
    a.over = s;
    const first = min(a.cross ? a.cross[0] : a.t, a.stop ? a.stop[0] : a.t);
    if (first < s + 0.3) return null;
  }
  return { x: O.x, z: O.z, ux: f.dx, uz: f.dz, len, wid };
}
/** Lateral range (to the right of the outward direction) of the lanes that enter the node; on roads narrower than their lanes a fair share of the width. */
export function inbound(a) {
  const c = ROAD_LIST[a.cls],
    u1 = a.hw - min(0.35, c.sh),
    u0 =
      a.lo > 0
        ? a.med > 0
          ? a.med / 2 + 0.2
          : max(a.hw - c.sh - a.li * c.lw + 0.12, u1 - (2 * a.hw * a.li) / (a.li + a.lo))
        : -u1;
  return [min(u0, u1 - 1), u1];
}

/** Adapts the planned corner to the trims that were really baked. */
function fit(q) {
  const { a, b, th } = q,
    E = 0.015 + 0.005 * max(q.na, q.nb);
  if (q.kind === 'ring') return;
  if (q.kind === 'sweep') {
    q.fa = min(q.fa, a.t);
    q.fb = min(q.fb, b.t);
    return;
  }
  const m = (ta, tb) => ta >= q.WB * sin(th) + tb * cos(th) - E && tb >= q.WA * sin(th) + ta * cos(th) - E;
  if (q.kind === 'fillet') {
    if (a.t >= q.na - E && b.t >= q.nb - E) {
      q.r = max(0, min(q.r, (a.t - q.k[0]) / q.cot, (b.t - q.k[1]) / q.cot));
      q.fa = max(q.k[0] + q.r * q.cot, 0);
      q.fb = max(q.k[1] + q.r * q.cot, 0);
      return;
    }
    q.fa = q.fb = max(q.WA, q.WB) * q.cot + 0.05;
  }
  q.kind = 'taper';
  const fa = min(q.fa, a.t),
    fb = min(q.fb, b.t);
  if (th > PI / 2 && m(fa, fb)) {
    q.fa = fa;
    q.fb = fb;
  } else if (th > PI / 2 && m(a.t, b.t)) {
    q.fa = a.t;
    q.fb = b.t;
  } else {
    q.kind = 'bad';
    q.fa = a.t;
    q.fb = b.t;
  } // trims too short for any clean corner
}

/** Adds q.path(da, db, walk): the kerb line moved da / db metres towards the sidewalk (negative: into the road) at the a / b end, always with the
 *  same number of points, first and last at a.g and b.g. With walk = true a side without sidewalk ends at the lot line instead.
 *  q.outer: lot side of the sidewalk, point by point (fillet: q.apex, one corner point). q.low[i]: arc position of point i on a and b. */
function shape(O, q, tol, ring) {
  const { a, b, th, hA, hB, WA, WB } = q,
    sa = WA - hA,
    sb = WB - hB;
  if (q.kind === 'fillet') {
    const r = q.r,
      seg = arcSeg(r, PI - th, tol),
      M = onArm(O, a, q.k[0] + r * q.cot, hA + r),
      A0 = a.ang - PI / 2,
      m = seg + 3;
    q.M = M;
    q.apex =
      sa > 0 && q.X[0] > a.t
        ? onArm(O, a, a.t, WA)
        : sb > 0 && q.X[1] > b.t
          ? onArm(O, b, b.t, -WB)
          : onArm(O, a, q.X[0], WA);
    q.m = m; // rounded trims may end a hair too early
    q.path = (da, db, walk) => {
      const P = [],
        D = (i) => lerp(da, db, i / (m - 1)),
        d0 = D(0),
        d1 = D(m - 1);
      P.push(walk && sa <= 0 ? onArm(O, a, meet(hA + d0, WB, th)[0], hA + d0) : onArm(O, a, a.g, hA + d0));
      for (let i = 0; i <= seg; i++) {
        const d = D(i + 1),
          f = A0 - ((PI - th) * i) / seg;
        if (d <= r) P.push([M[0] + cos(f) * (r - d), M[1] + sin(f) * (r - d)]);
        else P.push(onArm(O, a, meet(hA + d, hB + d, th)[0], hA + d));
      }
      P.push(walk && sb <= 0 ? onArm(O, b, meet(WA, hB + d1, th)[1], -hB - d1) : onArm(O, b, b.g, -hB - d1));
      return P;
    };
    q.room = sa > 0 && sb > 0 ? min(sa, sb, cornerRoom(q, r)) : max(sa, sb);
    island(O, q, tol);
    return;
  }
  const lat = (h, W, d) => (d > 0 ? min(h + d, W) : h + d),
    ends = (da, db, mid) => [
      onArm(O, a, a.g, lat(hA, WA, da)),
      onArm(O, a, q.fa, lat(hA, WA, da)),
      ...mid,
      onArm(O, b, q.fb, -lat(hB, WB, db)),
      onArm(O, b, b.g, -lat(hB, WB, db)),
    ];
  q.room = min(sa || 1e3, sb || 1e3);
  if (q.kind === 'taper' || q.kind === 'bad') {
    q.m = 4;
    q.path = (da, db) => ends(da, db, []);
    q.outer = q.kind === 'bad' ? null : ends(1e3, 1e3, []);
    return;
  }
  if (q.kind === 'sweep') {
    // width at the node: the mean of both roads when they run straight through, the smaller one around a bend
    const sw = th - PI,
      f0 = 0.5 - 0.5 * min(1, sw / 0.35),
      m = min(hA, hB) + f0 * abs(hA - hB),
      W = min(WA, WB) + f0 * abs(WA - WB),
      seg = sw < 0.01 ? 1 : arcSeg(max(W, 1), sw, tol),
      arc = (d0, d1) =>
        Array.from({ length: seg + 1 }, (_, i) => {
          const f = a.ang + PI / 2 + (sw * i) / seg,
            d = lat(m, W, lerp(d0, d1, (i + 2) / (seg + 4)));
          return [O.x + cos(f) * d, O.z + sin(f) * d];
        });
    q.m = seg + 5;
    q.path = (da, db) => ends(da, db, arc(da, db));
    q.outer = ends(1e3, 1e3, arc(1e3, 1e3));
    return;
  }
  // ring: entry curve, circle, exit curve
  const { ro, re } = ring,
    al = (p) => asin((p.hw + re) / (ro + re)),
    a0 = al(a),
    a1 = al(b),
    s1 = max(2, arcSeg(re, PI / 2 - a0, tol)),
    s2 = arcSeg(ro, th - a0 - a1, tol),
    s3 = max(2, arcSeg(re, PI / 2 - a1, tol)),
    m = s1 + s2 + s3 + 3;
  q.m = m;
  const Ma = onArm(O, a, q.fa, a.hw + re),
    Mb = onArm(O, b, q.fb, -b.hw - re),
    pts = (da, db) => {
      const D = (i) =>
          lerp(
            da,
            db,
            a === b ? clamp((i - s1 - 1) / s2, 0, 1) /* turning place: the width changes behind it */ : i / (m - 1),
          ),
        P = [onArm(O, a, a.g, hA + da)];
      let i = 1;
      for (let j = 0; j <= s1; j++, i++) {
        const f = a.ang - PI / 2 - ((PI / 2 - a0) * j) / s1,
          r = re - D(i);
        P.push([Ma[0] + cos(f) * r, Ma[1] + sin(f) * r]);
      }
      for (let j = 1; j < s2; j++, i++) {
        const f = a.ang + a0 + ((th - a0 - a1) * j) / s2,
          r = ro + D(i);
        P.push([O.x + cos(f) * r, O.z + sin(f) * r]);
      }
      for (let j = 0; j <= s3; j++, i++) {
        const f = b.ang + PI - a1 - ((PI / 2 - a1) * j) / s3,
          r = re - D(i);
        P.push([Mb[0] + cos(f) * r, Mb[1] + sin(f) * r]);
      }
      P.push(onArm(O, b, b.g, -hB - db));
      return P;
    };
  q.path = pts;
  q.outer = pts(sa, sb);
  const pull = (i, j, p, s, u) => {
    const e = onArm(O, p, p.t, u),
      f = p.t - s < 1e-4 ? 0 : (p.t - p.g) / (p.t - s);
    q.outer[i] = [lerp(e[0], q.outer[j][0], f), lerp(e[1], q.outer[j][1], f)];
  };
  pull(0, 1, a, q.fa, a.hw + sa);
  pull(m - 1, m - 2, b, q.fb, -b.hw - sb); // the width changes evenly from the trim on
  q.room = min(sa || 1e3, sb || 1e3);
}
/** Big acute corners: a triangular island between the kerb return and the through lanes, with a 4.5 m slip lane around it. */
function island(O, q, tol) {
  const { a, b, th, hA, hB, r, k, cot } = q;
  if (th > 1.25 || min(KERB_R[a.cls], KERB_R[b.cls]) < 8 || r / sin(th / 2) - r < 7) return;
  const e = 0.5,
    ro = r + 4.6,
    c = meet(hA + e, hB + e, th),
    x = sqrt(max(0, ro * ro - (r - e) ** 2)),
    s0 = k[0] + r * cot - x,
    s1 = k[1] + r * cot - x;
  if (s0 - c[0] < 2 || s1 - c[1] < 2) return;
  const p = onArm(O, a, s0, hA + e),
    z = onArm(O, b, s1, -hB - e),
    M = q.M,
    f0 = atan2(p[1] - M[1], p[0] - M[0]);
  let d = atan2(z[1] - M[1], z[0] - M[0]) - f0;
  d = atan2(sin(d), cos(d));
  const s = max(3, arcSeg(ro, d, tol)),
    P = [onArm(O, a, c[0] + 0.7, hA + e)];
  for (let i = 0; i <= s; i++) P.push([M[0] + cos(f0 + (d * i) / s) * ro, M[1] + sin(f0 + (d * i) / s) * ro]);
  P.push(onArm(O, b, c[1] + 0.7, -hB - e));
  q.island = P;
}
/** Kerb line between the two ribbon ends. Points that nearly fall onto an end are moved exactly there; rounded trims
 *  of a needle corner may end a hair before the kerbs meet: then the two ends are joined directly. */
function inner(O, q) {
  if (q.kind === 'fillet' && (q.k[0] > q.a.t || q.k[1] > q.b.t)) return [];
  const e = [onArm(O, q.a, q.a.t, q.hA), onArm(O, q.b, q.b.t, -q.hB)];
  return q
    .path(0, 0)
    .slice(1, -1)
    .map((p) => e.find((c) => hypot(p[0] - c[0], p[1] - c[1]) < 0.02) || p);
}
function walkPoly(O, q) {
  const { a, b, hA, hB, WA, WB } = q,
    sa = WA - hA > 0,
    sb = WB - hB > 0;
  if ((!sa && !sb) || q.kind === 'bad') return null;
  const mid = inner(O, q),
    P = [];
  if (q.kind === 'fillet') {
    if (sa) P.push(onArm(O, a, a.t, hA));
    P.push(...mid);
    if (sb) P.push(onArm(O, b, b.t, -hB), onArm(O, b, b.t, -WB));
    P.push(q.apex);
    if (sa) P.push(onArm(O, a, a.t, WA));
    return clean(P);
  }
  // kerb and lot line point by point; where one road has no sidewalk the strip runs out in a tip
  const I = [onArm(O, a, a.t, hA), ...mid, onArm(O, b, b.t, -hB)],
    T = [onArm(O, a, a.t, WA), ...q.outer.slice(1, -1), onArm(O, b, b.t, -WB)],
    wide = I.map((p, i) => hypot(p[0] - T[i][0], p[1] - T[i][1]) > 1e-3);
  let i0 = wide.indexOf(true),
    i1 = wide.lastIndexOf(true);
  if (i0 < 0) return null;
  i0 = max(0, i0 - 1);
  i1 = min(I.length - 1, i1 + 1);
  return clean([...I.slice(i0, i1 + 1), ...T.slice(i0, i1 + 1).reverse()]);
}
/** Two arms: the road simply bends (and may change its width). Rows [x, z, nx, nz, f]: left normal of the heading a -> b, f = 0 at a, 1 at b. */
function bend(J, L, tol) {
  const {
      O,
      A: [a, b],
      Q,
    } = J,
    al = min(Q[0].th, Q[1].th),
    phi = PI - al,
    right = Q[0].th <= PI,
    W = right ? max(a.WR, b.WL) : max(a.WL, b.WR),
    t = min(a.t, b.t),
    rad = phi < 1e-3 ? 1e6 : t / tan(phi / 2);
  if (rad < W + 0.2) return false;
  const rows = [],
    push = (x, z, hx, hz) => rows.push([x, z, hz, -hx, 0]),
    same = abs(a.hw - b.hw) < 0.05 && abs(a.WL - b.WR) < 0.05 && abs(a.WR - b.WL) < 0.05,
    seg = max(same ? 1 : 8, arcSeg(min(rad + W, 1e5), phi, tol));
  if (a.t > t + 0.01) push(...onArm(O, a, a.t, 0), -a.dx, -a.dz);
  // left of the heading into the node is the right side of a: when that is the inner side the road turns left
  const M = onArm(O, a, t, right ? rad : -rad),
    s = right ? -1 : 1,
    f0 = right ? a.ang - PI / 2 : a.ang + PI / 2;
  if (phi < 1e-3) {
    const p = onArm(O, a, t, 0),
      q = onArm(O, b, t, 0);
    for (let i = 0; i <= seg; i++)
      push(lerp(p[0], q[0], i / seg), lerp(p[1], q[1], i / seg), ...(i ? [b.dx, b.dz] : [-a.dx, -a.dz]));
  } else
    for (let i = 0; i <= seg; i++) {
      const f = f0 + (s * phi * i) / seg,
        c = cos(f),
        d = sin(f);
      if (i === 0) push(...onArm(O, a, t, 0), -a.dx, -a.dz);
      else if (i === seg) push(...onArm(O, b, t, 0), b.dx, b.dz);
      else push(M[0] + c * rad, M[1] + d * rad, -d * s, c * s);
    }
  if (b.t > t + 0.01) push(...onArm(O, b, b.t, 0), b.dx, b.dz);
  let S = 0;
  const acc = rows.map((p, i) => (S += i ? hypot(p[0] - rows[i - 1][0], p[1] - rows[i - 1][1]) : 0));
  rows.forEach((p, i) => {
    const u = S ? acc[i] / S : 0;
    p[4] = u * u * (3 - 2 * u);
  });
  const side = (u, v) =>
      rows.map((p) => {
        const d = lerp(u, v, p[4]);
        return [p[0] + p[2] * d, p[1] + p[3] * d];
      }),
    l = side(a.hw, b.hw),
    r = side(-a.hw, -b.hw);
  L.bend = { rows, rad, a, b };
  L.poly = clean(orientPos([...l, ...r.reverse()]));
  for (const [h0, h1, W0, W1, g] of [
    [a.hw, b.hw, a.WR, b.WL, 1],
    [a.hw, b.hw, a.WL, b.WR, -1],
  ])
    if (W0 > h0 || W1 > h1)
      L.walks.push(clean(orientPos([...side(h0 * g, h1 * g), ...side(W0 * g, W1 * g).reverse()])));
  return true;
}
/** Scramble crossing: bands between kerb corners that are not neighbours. */
function diagonals(L, J) {
  const m = J.Q.map((q) => {
      const p = q.path(0, 0);
      return p[p.length >> 1];
    }),
    n = J.n;
  if (n === 3) {
    // a street that ends at a main road: from two places on the long kerb to the corners opposite, so that the bands form an X
    const k = J.Q.findIndex((q) => q.th > 2.5 && q.th < 3.8),
      F = J.Q[k];
    if (!F) return;
    const p = F.path(0, 0),
      S = [0];
    for (let i = 1; i < p.length; i++) S.push(S[i - 1] + hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    const T = S[p.length - 1],
      on = (s) => {
        let i = 1;
        while (i < p.length - 1 && S[i] < s) i++;
        const f = (s - S[i - 1]) / (S[i] - S[i - 1] || 1);
        return [lerp(p[i - 1][0], p[i][0], f), lerp(p[i - 1][1], p[i][1], f)];
      };
    if (T < 12) return;
    for (const [j, u] of [
      [(k + 2) % 3, T - 4.5],
      [(k + 1) % 3, 4.5],
    ]) {
      if (J.Q[j].th >= PI) continue;
      const a = on(u),
        b = m[j],
        l = hypot(b[0] - a[0], b[1] - a[1]);
      if (l >= 8 && l < 45)
        L.diagonals.push({
          x: (a[0] + b[0]) / 2,
          z: (a[1] + b[1]) / 2,
          ux: (b[0] - a[0]) / l,
          uz: (b[1] - a[1]) / l,
          len: l,
          wid: 5,
        });
    }
    return;
  }
  for (let i = 0; i < n; i++)
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const a = m[i],
        b = m[j],
        l = hypot(b[0] - a[0], b[1] - a[1]),
        th = J.Q[i].th,
        tj = J.Q[j].th;
      if (l < 8 || th >= PI || tj >= PI) continue;
      L.diagonals.push({
        x: (a[0] + b[0]) / 2,
        z: (a[1] + b[1]) / 2,
        ux: (b[0] - a[0]) / l,
        uz: (b[1] - a[1]) / l,
        len: l,
        wid: clamp(l * 0.16, 3, 6),
      });
    }
}
const areaOf = (p) => {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
};
const orientPos = (p) => (areaOf(p) < 0 ? p.reverse() : p);
/** Drops repeated and collinear points. */
function clean(P) {
  let p = P.filter((q, i) => {
    const o = P[(i + P.length - 1) % P.length];
    return hypot(q[0] - o[0], q[1] - o[1]) > 0.004;
  });
  p = p.filter((q, i) => {
    const a = p[(i + p.length - 1) % p.length],
      b = p[(i + 1) % p.length],
      ux = q[0] - a[0],
      uz = q[1] - a[1],
      vx = b[0] - q[0],
      vz = b[1] - q[1];
    return abs(ux * vz - uz * vx) > 1e-7 * hypot(ux, uz) * hypot(vx, vz) || ux * vx + uz * vz < 0;
  });
  return p;
}
