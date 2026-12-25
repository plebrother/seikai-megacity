// Everything between land and water: bank walls, quays, sea walls, castle walls, flood walls and dike paths (extras wfront), natural banks, single works (extras wfitem,
// src/layers/waterfront-works.js) and areas laid on the terrain (extras wfdrape). Data: gen/stages/74-waterfront.mjs.
// A wall is one closed profile swept along the shore: foot below the bed, face, coping, path, planting, back edge in the earth; so no two of its faces lie on each other.
import { M } from '../../core/matids.js';
import { Rng, hashN } from '../../core/rng.js';
import { clipHalf } from '../../core/geo.js';
import { works } from './waterfront-works.js';
import { GLOW, LIFT } from './night.kit.js';
let footClear = () => false;
try {
  footClear = (await import('./footbridges-geom.js')).footClear || footClear;
} catch {
  /* no footbridges */
}

const ST = [
  // wall styles: face [hex, material], coping, path
  [
    [0xd3d8da, M.CONCRETE],
    [0xe4e6e4, M.CONCRETE],
  ],
  [
    [0xcbc5b6, M.STONE],
    [0xdad5c8, M.CONCRETE],
  ],
  [
    [0xdccfb9, M.BRICK],
    [0xeee6d6, M.STONE],
  ],
  [
    [0xb98f78, M.CORRUGATED],
    [0xd5d8d8, M.CONCRETE],
  ],
  [
    [0xc6cac8, M.WALL_STAIN],
    [0xd8dad8, M.CONCRETE],
  ],
  [
    [0xc9c5ba, M.TATAMI_STONE],
    [0xc9c5ba, M.TATAMI_STONE],
  ],
];
const PATHS = [
    [0xe3dccd, M.PAVING],
    [0xd8d6d0, M.PAVING],
    [0xe8d2bd, M.PAVING],
    [0xcfd3d6, M.ASPHALT],
    [0xdccbaa, M.SOIL],
  ],
  TURF = [0x9ccb74, M.GRASS],
  WET = 0x9fae9d,
  RAIL = [0, 0x6f8fae, 0, 0xe2dccf, 0xb98a5e, 0xd7e3ea, 0x8fa9a0, 0xf2c33c];
const DRAPE = {
  bar: [0xd9d3c3, M.GRAVEL, 0.05, 0.1],
  path: [0xe2cfa9, M.SOIL, 0.09, 0.2],
  turf: [0xa5d47c, M.COURT, 0.05, 0.2],
  earth: [0xdcb98c, M.SOIL, 0.1, 0.3],
  court: [0x6fb3a0, M.COURT, 0.05, 0.2],
  line: [0xfafaf6, M.PLAIN, 0.14, 0],
};
const SOFT = 'LNKBO',
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t;

export default {
  lods: [0, 1, 2],
  build(t, lod, out) {
    const F = Array.isArray(t.meta.wfront) ? t.meta.wfront : [],
      D = Array.isArray(t.meta.wfdrape) ? t.meta.wfdrape : [],
      I = Array.isArray(t.meta.wfitem) ? t.meta.wfitem : [];
    for (const r of F) {
      if (!r.p || !t.inCell(r.x, r.z)) continue;
      if (r.t === 'D') crown(t, lod, out, r);
      else if (SOFT.includes(r.t)) {
        if (lod < 2) bank(t, lod, out, r);
      } else wall(t, lod, out, r);
    }
    if (lod < 2) for (const d of D) if (d.p && t.inCell(d.x, d.z)) drape(t, lod, out, d);
    for (const o of I) if (t.inCell(o.x, o.z)) works(t, lod, out, o);
  },
};

// ---------------------------------------------------------------- walls
function stations(r) {
  const p = r.p,
    S = [];
  let s = 0;
  for (let i = 0; i + 7 < p.length; i += 8) {
    const a = p[i + 2] / 1000,
      q = {
        x: r.x + p[i] / 100,
        z: r.z + p[i + 1] / 100,
        nx: Math.cos(a),
        nz: Math.sin(a),
        lv: p[i + 3] / 100,
        ft: p[i + 4] / 100,
        y: p[i + 5] / 100,
        B: p[i + 6] / 100,
        tb: p[i + 7] / 100,
      },
      b = S[S.length - 1],
      k = (i / 8) * 3;
    if (r.e) {
      q.E = Math.max(q.B, r.e[k] / 100);
      q.ye = r.e[k + 1] / 100;
      q.k = r.e[k + 2];
    }
    if (b) s += Math.hypot(q.x - b.x, q.z - b.z);
    q.s = s;
    S.push(q);
  }
  return S;
}
/** Inside a tight bend the back edge of the wall ends where two sections would cross: it never runs backwards. */
function narrow(S) {
  for (let i = 1; i < S.length; i++) {
    const a = S[i - 1],
      b = S[i],
      hx = b.x - a.x,
      hz = b.z - a.z,
      X = (p, qx, qz) => p.nx * qz - p.nz * qx,
      ab = X(a, b.nx, b.nz);
    let e = 1e9;
    /* where the back end of one section reaches the line of the other */ for (const [c, m] of [
      [X(a, hx, hz), ab],
      [X(b, -hx, -hz), -ab],
    ])
      if (c * m < 0) e = Math.min(e, -c / m);
    if (e > 1e8) continue;
    e = Math.max(0.6, e * 0.97);
    if (Math.max(a.B, b.B) <= e) continue;
    /* E, the end of the fill behind it, stays */ a.B = Math.min(a.B, e);
    b.B = Math.min(b.B, e);
  }
}
function at(S, s) {
  let i = 1;
  while (i < S.length - 1 && S[i].s < s) i++;
  const a = S[i - 1],
    b = S[i],
    t = clamp((s - a.s) / (b.s - a.s || 1), 0, 1),
    o = {};
  for (const k in a) o[k] = lerp(a[k], b[k], t);
  const l = Math.hypot(o.nx, o.nz) || 1;
  o.nx /= l;
  o.nz /= l;
  return o;
}
const cut = (S, a, b) => {
    const c = cutAt(S, a, b);
    c.u0 = S.u0;
    return c;
  },
  cutAt = (S, a, b) => {
    const L = S[S.length - 1].s;
    a = Math.max(0, a);
    b = Math.min(L, b);
    if (b - a < 0.15) return [];
    return [
      a < 0.02 ? S[0] : at(S, a),
      ...S.filter((q) => q.s > a + 0.05 && q.s < b - 0.05),
      b > L - 0.02 ? S[S.length - 1] : at(S, b),
    ];
  };
const P3 = (q, e, y) => [q.x + q.nx * e, y, q.z + q.nz * e];
/** Rows of stones stay level because v starts at the height of the foot. Sweeps profile points f(station) = [[e, y], ...] (from the water up and over to the land); looks[k] paints the band between points k and k + 1. */
function sweep(mb, S, f, looks) {
  let a = f(S[0]),
    qa = S[0];
  for (let i = 1; i < S.length; i++) {
    const qb = S[i],
      b = f(qb),
      g = S.u0 || 0;
    let v = a[0][1],
      z = b[0][1];
    for (let k = 0; k + 1 < a.length; k++) {
      const da = Math.hypot(a[k + 1][0] - a[k][0], a[k + 1][1] - a[k][1]),
        db = Math.hypot(b[k + 1][0] - b[k][0], b[k + 1][1] - b[k][1]),
        w = Math.max(da, db),
        L = looks[k];
      if (w > 0.004 && L) {
        mb.use(L[0], L[1]);
        const A = P3(qa, ...a[k]),
          B = P3(qb, ...b[k]),
          C = P3(qb, ...b[k + 1]),
          D = P3(qa, ...a[k + 1]),
          u = [
            [g + qa.s, v],
            [g + qb.s, z],
            [g + qb.s, z + db],
            [g + qa.s, v + da],
          ];
        if (da < 0.004) mb.tri(A, B, C, [u[0], u[1], u[2]]);
        else if (db < 0.004) mb.tri(A, B, D, [u[0], u[1], u[3]]);
        else mb.quad(A, B, C, D, u);
      }
      v += da;
      z += db;
    }
    a = b;
    qa = qb;
  }
}
/** Closes the end of a wall: the area under the profile down to its foot. */
function cap(mb, q, pts, low, look, start) {
  mb.use(look[0], look[1]);
  for (let k = 0; k + 1 < pts.length; k++) {
    const [e0, y0] = pts[k],
      [e1, y1] = pts[k + 1];
    if (e1 - e0 < 0.01) continue;
    const l = low(e0, e1),
      A = P3(q, e0, l),
      B = P3(q, e1, l),
      C = P3(q, e1, y1),
      D = P3(q, e0, y0);
    if (start) mb.quad(B, A, D, C);
    else mb.quad(A, B, C, D);
  }
}
/** Box between two lateral offsets that follows the wall. */
const rod = (mb, S, e0, e1, y0, y1, look) => {
  sweep(
    mb,
    S,
    (q) => [
      [e0, q.y + y0],
      [e0, q.y + y1],
      [e1, q.y + y1],
      [e1, q.y + y0],
    ],
    [look, look, look],
  );
};
const under = (mb, S, e0, e1, y0, look) =>
  sweep(
    mb,
    S,
    (q) => [
      [e1, q.y + y0],
      [e0, q.y + y0],
    ],
    [look],
  );
function post(mb, q, e, y0, y1, w, look, d = w) {
  mb.use(look[0], look[1])
    .push()
    .translate(q.x + q.nx * e, q.y, q.z + q.nz * e)
    .rotateY(Math.atan2(q.nx, q.nz))
    .cbox(0, y0, 0, w, y1 - y0, d, 'xXYzZ')
    .pop();
}

/** Outline of a wall type: points before the coping, coping, and the looks of the bands. */
function face(r, q) {
  const { lv, ft, y } = q,
    wet = Math.min(lv + 0.5, y - 0.45),
    h = y - ft;
  if (r.t === 'M') {
    const g = (u) => -(0.05 + 0.34 * h * (1 - u) ** 1.5);
    return [
      [g(0), ft],
      [g(0.35), lerp(ft, y, 0.35)],
      [g(0.7), lerp(ft, y, 0.7)],
      [0, y],
      [0, y + 0.01],
    ];
  }
  if (r.t === 'S')
    return [
      [-0.24 * h, ft],
      [-0.24 * (y - wet), wet],
      [0, y - 0.02],
      [0, y - 0.01],
      [0, y],
    ];
  if (r.t === 'A')
    return [
      [-0.5, ft],
      [-0.3, wet],
      [-0.02, y + 0.1],
      [-0.02, y + 0.55],
      [-0.24, y + 1.02],
      [-0.24, y + 1.15],
    ];
  if (r.t === 'P' && r.r === 2)
    return [
      [-0.12, ft],
      [-0.08, wet],
      [0, y - 0.3],
      [0, y + 0.45],
      [-0.16, y + 0.84],
      [-0.16, y + 0.96],
    ];
  return [
    [0, ft],
    [0, wet],
    [0, y - 0.24],
    [-0.06, y - 0.2],
    [-0.06, y + 0.12],
  ];
}
const LOW = { C: 0.12, T: 0.12, W: 0.12, F: 0.12, P: 0.12, Q: 0.12, S: 0, M: 0, A: 1.15 };

function wall(t, lod, out, r) {
  const S = stations(r);
  if (S.length < 2) return;
  narrow(S);
  S.u0 = (r.o || 0) % 512;
  const mb = out.mesh('city'),
    L = S[S.length - 1].s,
    sty = ST[r.s] || ST[0],
    rng = new Rng(hashN(r.q || 0, Math.round((r.o || 0) * 100), 74)),
    big = 'WFQPAM'.includes(r.t),
    port = r.t === 'Q' && !!r.e && r.e.some((v, i) => i % 3 === 2 && v);
  mb.setSeed((r.q || 0) & 255);
  if (lod === 2) {
    if (!big) return;
    const T = S.filter((q, i) => i % 3 === 0 || i === S.length - 1);
    sweep(
      mb,
      T,
      (q) => [
        [0, Math.max(q.ft, q.lv - 3)],
        [0, q.y + 0.35],
        [Math.max(0.5, q.k ? FLAT(q) : q.B), q.y + 0.35],
        ...(r.e ? [[Math.max(0.5, q.E), q.ye + 0.35]] : []),
        [Math.max(0.5, r.e ? q.E : q.B), (r.e ? q.ye : Math.min(q.y, q.tb)) - 1],
      ],
      [
        sty[0],
        r.t === 'M' ? TURF : port ? APRON : PATHS[(r.q || 0) % 3],
        ...(r.e ? [port ? APRON2 : FILL(r)] : []),
        sty[0],
      ],
    );
    return;
  }
  const parapet = !r.u && (r.t === 'A' || r.r === 2 || (r.t === 'F' && r.r === 2)),
    curved = parapet && (r.t === 'A' || r.t === 'P'),
    top = r.u ? 0.03 : parapet ? (curved ? (r.t === 'A' ? 1.15 : 0.96) : 1.0) : LOW[r.t],
    cw = parapet ? 0.3 : r.t === 'Q' ? 0.55 : r.t === 'M' ? 0.5 : 0.36,
    PW =
      r.t === 'W'
        ? 3.6
        : r.t === 'M'
          ? 1
          : r.t === 'F'
            ? 4.2
            : r.t === 'P'
              ? 5.2
              : r.t === 'Q'
                ? 99
                : r.t === 'A'
                  ? 4
                  : 2.9;
  const path =
      r.t === 'Q'
        ? [0xd2d5d5, M.CONCRETE]
        : r.t === 'M'
          ? TURF
          : r.t === 'F'
            ? PATHS[3]
            : r.t === 'S'
              ? PATHS[4]
              : r.zo === 4 || r.zo === 15
                ? PATHS[(r.q || 0) % 2 ? 4 : 0]
                : PATHS[(r.q || 0) % 4],
    kerb = [0xd9dbd8, M.CONCRETE];
  // an opening of the parapet (stairs, jetties) splits it; the rest of the profile runs through
  const gaps = [];
  for (let i = 0; i + 1 < (r.g || []).length; i += 2) gaps.push([r.g[i] / 10, r.g[i + 1] / 10]);
  const open = [];
  let s = 0;
  for (const [a, b] of gaps.sort((p, q) => p[0] - q[0])) {
    if (a > s) open.push([s, a]);
    s = Math.max(s, b);
  }
  if (s < L) open.push([s, L]);
  const front = (q) => {
      let f = r.u
        ? [
            [0, q.ft],
            [0, Math.min(q.lv + 0.5, q.y - 0.1)],
            [0, q.y + 0.03],
          ]
        : face(r, q);
      return f;
    },
    back = (q) => {
      if (port) return apron(q, c0(q), lod);
      const B = q.B,
        c = Math.min(cw, B * 0.55),
        lk = r.t === 'W' ? Math.min(1.7, (B - c) * 0.3) : Math.min(0.14, (B - c) * 0.22),
        kk = Math.min(0.12, (B - c) * 0.2),
        e = Math.max(c, Math.min(PW, B - lk - kk)),
        up = r.e && q.E > q.B + 0.01 ? q.y : Math.max(q.y, q.tb + 0.08),
        ku = r.t === 'M' || r.t === 'F' ? 0 : 0.1;
      return [
        [c, q.y],
        [e, q.y],
        [e, q.y + ku],
        [e + kk, q.y + ku],
        [e + kk, q.y],
        [B - lk, q.y],
        r.t === 'W' ? [B - lk + 0.01, q.y] : [B - lk, up],
        [B, up],
        ...(r.e
          ? [
              [q.E, q.E > B + 0.01 ? q.ye : up],
              [q.E, Math.min(q.E > B + 0.01 ? q.ye : up, q.E > B + 0.01 ? q.ye : q.tb) - 0.6],
            ]
          : [[B, Math.min(up, q.tb, q.y) - 0.35]]),
      ];
    },
    c0 = (q) => Math.min(cw, q.B * 0.55);
  const profile = (tp) => (q) => {
    const f = front(q),
      c = Math.min(cw, q.B * 0.55),
      e = f[f.length - 1][0];
    if (!curved) f[f.length - 1] = [e, q.y + tp];
    else if (tp < 0.5) {
      for (const v of f) v[1] = Math.min(v[1], q.y + tp);
    }
    return [...f, [c, q.y + tp], ...back(q)];
  };
  const nf = front(S[0]).length,
    looks = [];
  for (let k = 0; k < nf - 1; k++)
    looks.push(k === 0 ? [WET, sty[0][1]] : k < (r.u ? 9 : r.t === 'M' ? 9 : 2) ? sty[0] : curved ? sty[0] : sty[1]);
  looks.push(
    sty[1],
    sty[1],
    path,
    ...(r.t === 'M' ? [TURF, TURF, TURF] : [kerb, kerb, kerb]),
    TURF,
    kerb,
    r.t === 'W' ? TURF : kerb,
    ...(r.e ? [FILL(r)] : []),
    sty[0],
  );
  if (port) looks.splice(nf + 1, 99, ...apronLooks(lod));
  if (lod === 1 && r.e) sweep(mb, S, profile(top), looks);
  else if (lod === 1) {
    const prof = profile(top);
    sweep(
      mb,
      S,
      (q) => {
        const p = prof(q),
          n = p.length;
        return [p[0], p[1], p[nf - 1], p[nf], p[nf + 1], p[nf + 2], p[n - 4], p[n - 3], p[n - 2], p[n - 1]];
      },
      [
        [WET, sty[0][1]],
        sty[0],
        sty[1],
        sty[1],
        path,
        r.t === 'Q' ? path : TURF,
        kerb,
        r.t === 'W' ? TURF : kerb,
        sty[0],
      ],
    );
  } else {
    const put = (a, b, tp) => {
      const C = cut(S, a, b);
      if (C.length > 1) sweep(mb, C, profile(tp), looks);
      return C;
    };
    if (parapet && gaps.length) {
      for (const [a, b] of open) put(a, b, top);
      for (const [a, b] of gaps) put(a, b, 0.02);
      for (const [a, b] of gaps)
        for (const [s1, st] of [
          [a, 0],
          [b, 1],
        ]) {
          const q = at(S, s1),
            c = Math.min(cw, q.B * 0.55),
            e = curved ? -0.1 : 0;
          mb.use(sty[1][0], sty[1][1]);
          const A = P3(q, e, q.y + 0.02),
            B = P3(q, c, q.y + 0.02),
            C = P3(q, c, q.y + top),
            D = P3(q, e, q.y + top);
          if (st) mb.quad(B, A, D, C);
          else mb.quad(A, B, C, D);
        }
    } else put(0, L, top);
  }
  for (const [end, st] of [
    [r.a, 1],
    [r.b, 0],
  ])
    if (end) {
      const iq = (lod ? 0.12 : 0.04) * (r.t === 'F' ? 2.2 : 1),
        q = at(S, st ? Math.min(iq, L * 0.3) : L - Math.min(iq, L * 0.3)),
        p = profile(top)(q);
      /* a little inside: at a corner the end would lie in the face of the other wall */ cap(
        mb,
        q,
        p.slice(nf - 1).map((v) => [Math.max(0, v[0]), v[1]]),
        () => q.ft,
        sty[0],
        st,
      );
      if (r.t === 'M' || r.t === 'S' || curved) {
        const f = p.slice(0, nf),
          P = f.map((v) => P3(q, ...v));
        P.push(P3(q, 0, q.y + (curved ? top : 0)), P3(q, 0, q.ft));
        mb.use(sty[0][0], sty[0][1]);
        const c = P3(q, 0, lerp(q.ft, q.y, 0.7));
        for (let k = 0; k < P.length - 2; k++) {
          if (Math.abs(f[Math.min(k, nf - 1)][0]) < 0.001 && Math.abs((f[k + 1] || [0])[0]) < 0.001) continue;
          if (st) mb.tri(P[k + 1], P[k], c);
          else mb.tri(P[k], P[k + 1], c);
        }
      }
    }
  if (lod === 0 && port) yard(out, S);
  else if (lod === 0) {
    for (let i = 1; i < S.length; i++) {
      const a = S[i - 1],
        b = S[i];
      if (Math.min(a.B, b.B) > 0.9)
        out.walk([P3(a, 0.05, a.y + 0.01), P3(b, 0.05, b.y + 0.01), P3(b, b.B, b.y + 0.01), P3(a, a.B, a.y + 0.01)]);
      if (r.e && Math.min(a.E - a.B, b.E - b.B) > 0.5)
        out.walk([P3(a, a.B, a.y + 0.01), P3(b, b.B, b.y + 0.01), P3(b, b.E, b.ye + 0.01), P3(a, a.E, a.ye + 0.01)]);
    }
  }
  if (r.u) return;
  if (!parapet && r.r && r.r !== 7) railing(mb, out, lod, S, open, r, rng);
  if (parapet && lod === 0) for (const [a, b] of open) solid(out, cut(S, a, b), 0.15, 0, 1);
  if (r.t !== 'M' && r.t !== 'S' && r.t !== 'Q')
    for (const [end, st] of [
      [r.a, 1],
      [r.b, 0],
    ])
      if (end && L > 3) {
        const q = at(S, st ? 0.4 : L - 0.4);
        if (q.B > 0.6) post(mb, q, 0.2, 0.0, curved ? 1.45 : 1.3, 0.54, sty[1]);
      }
  furnish(t, lod, out, S, L, r, rng, gaps, sty);
}
function solid(out, S, e, y0, y1) {
  for (let i = 1; i < S.length; i++) {
    const a = S[i - 1],
      b = S[i];
    out.block({
      x: (a.x + b.x) / 2 + a.nx * e,
      z: (a.z + b.z) / 2 + a.nz * e,
      yaw: Math.atan2(a.nx, a.nz),
      w: Math.hypot(b.x - a.x, b.z - a.z),
      d: 0.25,
      y0: Math.min(a.y, b.y) + y0,
      y1: Math.max(a.y, b.y) + y1,
    });
  }
}

/** Railings stand on the coping, their line follows it; openings keep free. */
function railing(mb, out, lod, S, open, r, rng) {
  const e = 0.14,
    k = r.r,
    c = [RAIL[k] || 0x9fb0bd, k === 4 ? M.WOOD : k === 3 ? M.STONE : M.PLAIN],
    top = LOW[r.t];
  if (k === 1) c[0] = [0x6f8fae, 0xe9edf0, 0x7a9a8c, 0x5e6f8c][(r.q || 0) % 4];
  void rng;
  for (const [a, b] of open) {
    const C = cut(S, a + (a > 0 ? 0.05 : r.a ? 0.55 : 0), b - (b < S[S.length - 1].s - 0.01 ? 0.05 : r.b ? 0.55 : 0));
    if (C.length < 2) continue;
    const L0 = C[0].s,
      L1 = C[C.length - 1].s;
    if (lod === 1) {
      if (k === 5 || k === 6) continue;
      rod(mb, C, e - 0.05, e + 0.05, k === 3 ? 0.62 : 0.95, k === 3 ? 0.7 : 1.08, c);
      under(mb, C, e - 0.05, e + 0.05, k === 3 ? 0.62 : 0.95, c);
      continue;
    }
    solid(out, C, e, 0, 1.1);
    const bars =
      k === 1
        ? [
            [0.42, 0.46, 0.02],
            [0.68, 0.72, 0.02],
            [1.08, 1.15, 0.035],
          ]
        : k === 4
          ? [
              [0.5, 0.6, 0.04],
              [0.95, 1.07, 0.05],
            ]
          : k === 3
            ? [[0.62, 0.67, 0.022]]
            : k === 5
              ? [[1.08, 1.14, 0.04]]
              : [
                  [0.16, 0.2, 0.02],
                  [1.5, 1.55, 0.025],
                ];
    for (const [y0, y1, w] of bars) {
      rod(mb, C, e - w, e + w, y0, y1, c);
      under(mb, C, e - w, e + w, y0, c);
    }
    if (k === 5)
      (sweep(
        mb,
        C,
        (q) => [
          [e, q.y + 0.2],
          [e, q.y + 1.02],
        ],
        [[0xbfe3ee, M.GLASS]],
      ),
        sweep(
          mb,
          C,
          (q) => [
            [e + 0.02, q.y + 1.02],
            [e + 0.02, q.y + 0.2],
          ],
          [[0xbfe3ee, M.GLASS]],
        ));
    if (k === 6)
      (sweep(
        mb,
        C,
        (q) => [
          [e, q.y + 0.2],
          [e, q.y + 1.5],
        ],
        [[0x9fb9b0, M.MESH]],
      ),
        sweep(
          mb,
          C,
          (q) => [
            [e + 0.004, q.y + 1.5],
            [e + 0.004, q.y + 0.2],
          ],
          [[0x9fb9b0, M.MESH]],
        ));
    const n = Math.max(1, Math.round((L1 - L0) / (k === 3 ? 2.6 : k === 6 ? 2.5 : 2))),
      h = k === 3 ? 0.86 : k === 6 ? 1.6 : k === 4 ? 1.12 : 1.1,
      w = k === 3 ? 0.2 : k === 4 ? 0.13 : 0.075;
    for (let i = 0; i <= n; i++) {
      const q = at(S, lerp(L0 + 0.12, L1 - 0.12, i / n));
      post(mb, q, e, top - 0.04, h, w, c);
    }
  }
}

// ground behind the wall: port apron with crane rails, or a fill where the land lies low
const APRON = [0xd2d5d5, M.CONCRETE],
  APRON2 = [0xc3c9cc, M.ASPHALT],
  RAILS = [0x56606c, M.PLAIN],
  LINE = [0xf2c33c, M.PLAIN],
  FLAT = (q) => Math.max(q.B, Math.min(q.E, 15)),
  BANDS = [2, 2.2, 3, 3.14, 13.5, 13.64],
  TOWN = new Set([1, 2, 3, 8, 9, 10, 11, 14, 16, 17, 23, 26]),
  FILL = (r) => (TOWN.has(r.zo) ? [0xd8d6d0, M.PAVING] : TURF);
/** Level part with bands for the painted line and the rails (they are part of the surface), then the slope to the road. Every station gives the same number of points. */
function apron(q, c, lod) {
  const F = Math.max(c + 0.05, FLAT(q)),
    E = Math.max(F, q.E),
    ye = E > F + 0.01 ? q.ye : q.y,
    B = lod ? [] : BANDS.map((b) => [q.k ? Math.min(b, F) : F, q.y]);
  return [[c, q.y], ...B, [F, q.y], [E, ye], [E, Math.min(ye, q.E > q.B + 0.01 ? ye : q.tb) - 0.6]];
}
/** Walkable ground of a port apron in few large pieces (every piece brings its own people). */
function yard(out, S) {
  const line = (i, a, b, f) => {
    const k = (S[i].s - S[a].s) / (S[b].s - S[a].s);
    return Math.abs(f(S[a]) + (f(S[b]) - f(S[a])) * k - f(S[i])) < 0.05;
  };
  for (let a = 0; a < S.length - 1;) {
    let b = a + 1;
    while (b < S.length - 1) {
      let ok = true;
      for (let i = a + 1; i <= b && ok; i++)
        ok = line(i, a, b + 1, (q) => q.y) && line(i, a, b + 1, (q) => q.ye) && line(i, a, b + 1, (q) => FLAT(q) / 6);
      if (!ok) break;
      b++;
    }
    const p = S[a],
      q = S[b],
      F = FLAT(p),
      G = FLAT(q);
    if (Math.min(F, G) > 0.9)
      out.walk([P3(p, 0.05, p.y + 0.01), P3(q, 0.05, q.y + 0.01), P3(q, G, q.y + 0.01), P3(p, F, p.y + 0.01)]);
    if (Math.min(p.E - F, q.E - G) > 0.5)
      out.walk([P3(p, F, p.y + 0.01), P3(q, G, q.y + 0.01), P3(q, q.E, q.ye + 0.01), P3(p, p.E, p.ye + 0.01)]);
    a = b;
  }
}
const apronLooks = (lod) =>
  lod ? [APRON, APRON2, APRON] : [APRON, LINE, APRON, RAILS, APRON, RAILS, APRON, APRON2, APRON];

/** Things on and in front of the wall, spaced along the arc of the whole shore so that they run on across the pieces. */
function furnish(t, lod, out, S, L, r, rng, gaps, sty) {
  const o = r.o || 0,
    h = t.h,
    inGap = (s, m = 1) => gaps.some(([a, b]) => s > a - m && s < b + m),
    each = (d, ph, f, m = 1) => {
      for (let k = Math.ceil((o - ph) / d); ; k++) {
        const s = ph + k * d - o;
        if (s > L - 0.8) break;
        if (s < 0.8 || inGap(s, m)) continue;
        f(at(S, s), k, s);
      }
    },
    bare = r.n || [],
    shut = (s) => {
      for (let i = 0; i + 1 < bare.length; i += 2) if (s > bare[i] / 10 && s < bare[i + 1] / 10) return true;
      return false;
    },
    put = (id, q, e, y, sc = 1, turn = 0) =>
      e > 0.9 && shut(q.s)
        ? 0
        : e > 0 &&
            footClear(
              t.meta,
              q.x + q.nx * e,
              q.z + q.nz * e,
              y + (id.startsWith('tree') ? 7 : id === 'wf_sakura' ? 4.8 : 1.6),
              0.5,
            )
          ? 0
          : out.inst(id, q.x + q.nx * e, y, q.z + q.nz * e, Math.atan2(-q.nx, -q.nz) + turn, sc, rng.i(0, 9999)),
    H = (q) => q.y - q.lv,
    ty = r.t,
    seed = (r.q || 0) % 37;
  if (ty === 'Q') {
    each(22, 3, (q) => {
      if (q.B > 1.2) put('wf_bollard', q, 0.32, q.y + 0.12);
    });
    each(r.zo === 11 ? 9 : 14, 7, (q, k) => put(k % 5 && r.zo === 11 ? 'wf_fender' : 'wf_tyre', q, 0, q.y - 0.1));
    if (!lod) {
      each(66, 12, (q) => put('wf_ladder', q, 0, q.y));
      each(120, 30, (q) => {
        if (q.B > 1.5) put('wf_lifebuoy', q, 0.9, q.y);
      });
    }
  }
  if (ty === 'A')
    each(4.7, 0, (q, k) => {
      const u = hashN(k, 5) % 100;
      if (u > 96) return;
      put(u & 1 ? 'wf_tetra' : 'wf_tetra_b', q, -3.1 + (u % 7) * 0.12, q.lv + 0.45, 1.12 + (u % 11) * 0.016, u);
      if (u % 3) put('wf_tetra_b', q, -6.6 - (u % 9) * 0.1, q.lv - 0.75, 1.18, u * 2);
    });
  // rows of trees: cherry on the terraces of the walled rivers, cherry, palm or plane trees behind the promenade of the town shores; none near the end of a wall, where a bridge crosses
  const row = (d, ph, f) =>
    each(
      d,
      ph,
      (q, k, s) => {
        if (!(r.a && s < 7) && !(r.b && s > L - 7)) f(q, k);
      },
      2,
    );
  if (ty === 'W' && r.q % 4 !== 1)
    row(12.6, 3, (q, k) => {
      if (q.B > 8) put('wf_sakura', q, 5.9, q.y - 0.05, 0.92 + (hashN(k, 17) % 20) / 100, k * 2.1);
    });
  if ((ty === 'C' || ty === 'T') && r.zo !== 10 && r.zo !== 11 && r.q % 5 !== 4) {
    const T = r.q % 5 === 3 ? 'tree_round_s' : 'wf_sakura';
    row(12.4, 5, (q, k) => {
      if (q.B > 4.7)
        put(
          T,
          q,
          (3.1 + q.B - 0.14) / 2,
          q.y - 0.05,
          (T === 'wf_sakura' ? 0.84 : 0.62) + (hashN(k, 23) % 18) / 100,
          k * 1.9,
        );
    });
  }
  if (ty === 'P' && r.zo !== 15 && r.zo !== 20 && r.zo !== 10 && r.zo !== 11) {
    const T = ['wf_sakura', 'tree_palm', 'wf_sakura', 'tree_round_s'][(r.q || 0) % 4];
    row(T === 'tree_palm' ? 13 : T === 'wf_sakura' ? 9 : 11, 4, (q, k) => {
      if (q.B > 6.6)
        put(
          T,
          q,
          (5.32 + q.B - 0.14) / 2,
          q.y - 0.05,
          (T === 'wf_sakura' ? 0.95 : 0.7) + (hashN(k, 19) % 20) / 100,
          k * 1.7,
        );
    });
  }
  // lamps of the terraces and promenades; the layer night draws the halo (extra 'lamps'), the light on the paving is cut to the paving here
  if (ty === 'W' || (ty === 'P' && r.zo !== 15 && r.zo !== 20)) {
    const heads = [];
    each(
      29,
      12.4,
      (q, k, s) => {
        const e = ty === 'W' ? 4.5 : Math.min(5, q.B - 0.5),
          x = q.x + q.nx * e,
          z = q.z + q.nz * e;
        if (e < 2 || shut(s) || (r.a && s < 4) || (r.b && s > L - 4) || footClear(t.meta, x, z, q.y + 5.2, 0.6)) return;
        const old = r.zo === 8 || r.zo === 22;
        out.inst(old ? 'lamp_andon' : 'lamp_slim', x, q.y, z, Math.atan2(-q.nx, -q.nz), 1, 0);
        heads.push(+x.toFixed(2), +(q.y + (old ? 1.9 : 4.7)).toFixed(2), +z.toFixed(2));
        light(
          out.mesh('glow'),
          S,
          L,
          s,
          e,
          0.1,
          Math.min(q.B, e + 7) - 0.1,
          old ? 5 : 8.5,
          old ? 0xffbd62 : 0xfff0d8,
          old ? 0.6 : 0.5,
        );
      },
      1,
    );
    if (heads.length) out.extra('lamps', { d: heads });
  }
  if (lod) {
    if (ty === 'P' && (r.zo === 15 || r.zo === 20))
      each(4.2, 0, (q, k) => put('wf_rock_big', q, -3.4, q.lv - 0.9, 0.62 + (hashN(k, 3) % 30) / 100, k));
    return;
  }
  if (ty === 'P') {
    if (r.zo === 15 || r.zo === 20) {
      each(4.2, 0, (q, k) => put('wf_rock_big', q, -3.4, q.lv - 0.9, 0.62 + (hashN(k, 3) % 30) / 100, k));
      each(5.7, 2, (q, k) => put('wf_rock_b', q, -5.8, q.lv - 0.6, 1, k * 2));
    } else {
      each(75, 11, (q) => put('wf_ladder', q, 0, q.y));
      if (r.q % 3) each(17, 5, (q) => put('wf_tyre', q, 0, q.y - 0.4));
    }
    each(160, 40, (q) => {
      if (q.B > 2.4) put('wf_telescope', q, 1.1, q.y);
    });
    each(90, 62, (q) => {
      if (q.B > 1.6) put('wf_lifebuoy', q, 0.8, q.y);
    });
    each(38, 20, (q) => {
      if (q.B > 4.6) put('bench', q, 3.9, q.y);
    });
  }
  if (ty === 'C') {
    each(
      47 + seed,
      9,
      (q) => {
        if (H(q) > 0.95 && H(q) < 5) put('wf_pipe', q, 0, q.lv + 0.55);
      },
      2,
    );
    each(
      58,
      21,
      (q) => {
        if (H(q) > 1.2) put('wf_ladder', q, 0, q.y);
      },
      2,
    );
    if (r.r === 7)
      each(26, 4, (q) => {
        if (q.B > 1) put('wf_bollard', q, 0.2, q.y + 0.12, 0.8);
      });
    each(150, 70, (q) => {
      if (q.B > 1.2) put('wf_lifebuoy', q, 0.72, q.y);
    });
    if (r.q % 3 !== 1)
      for (let j = 0; j < 3; j++) each(173, 30 + j * 7.5, (q) => put('wf_post', q, -1.5, q.lv - 0.15), 3);
  }
  if (ty === 'T') {
    each(37 + seed, 9, (q) => {
      if (H(q) > 1.4) put('wf_pipe', q, 0, q.lv + 1.05 + (seed % 3) * 0.2);
    });
    if (r.zo === 4 || r.zo === 15 || r.q % 4 === 0)
      each(14, 5, (q, k) => {
        if (hashN(k, 9) % 10 < 4)
          put('wf_tussock', q, -0.7, Math.max(q.lv, h.at(q.x - q.nx * 0.7, q.z - q.nz * 0.7)) - 0.1);
      });
    each(130, 88, (q) => {
      if (q.B > 1.2) put('wf_mark', q, -0.18, q.lv - 0.6);
    });
  }
  if ('CTF'.includes(ty) && r.q % 5 < 2)
    each(6.5, 2, (q, k) => {
      if (hashN(k, 11) % 10 < 5 && H(q) > 1.8) put('wf_vine', q, 0, q.y - 0.02, 0.8 + (k % 4) * 0.12);
    });
  if (ty === 'W') {
    each(9.5, 7.7, (q, k) => {
      const u = hashN(k, 21) % 10;
      if (q.B < 8) return;
      if (u < 4) put('hedge_m', q, 6.2, q.y);
      else if (u < 7) put(u & 1 ? 'bush_a' : 'bush_b', q, 5.7 + (u % 3) * 0.6, q.y);
      else if (u === 7) put('flowerbed', q, 5.6, q.y);
    });
    each(41, 17, (q) => {
      if (q.B > 8) put('bench', q, 3.1, q.y);
    });
    each(70, 33, (q) => put('wf_ladder', q, 0, q.y), 2);
    each(110, 52, (q) => put('wf_lifebuoy', q, 0.75, q.y));
    each(300, 140, (q) => put('wf_mark', q, 4.4, q.y));
  }
  if (ty === 'F')
    each(150, 44, (q) => {
      if (q.B > 4) put('wf_sign', q, 0.7, q.y, 1, Math.PI);
    });
  if (ty === 'S') {
    each(7, 2, (q, k) => {
      const u = hashN(k, 31) % 10;
      if (u < 5) put(u & 1 ? 'wf_rock_c' : 'wf_tussock', q, -0.9, q.lv - 0.1, 0.7, k);
    });
  }
  void sty;
}

/** Pool of light around (s, ec) on the level top of a wall between the lateral offsets e0 and e1. */
function light(mb, S, L, s, ec, e0, e1, r, hex, k) {
  const a = Math.max(0, s - r),
    b = Math.min(L, s + r);
  if (b - a < 1 || e1 - e0 < 0.5) return;
  mb.color(hex).mat(GLOW.POOL, 0, Math.round(k * 255));
  const n = 6,
    v = (u, e) => {
      const q = at(S, u),
        p = P3(q, Math.min(e, q.B - 0.05), q.y + LIFT);
      return mb.v(...p, 0, 1, 0, (u - s) / r, (e - ec) / r);
    };
  let p0 = v(a, e0),
    p1 = v(a, e1);
  for (let i = 1; i <= n; i++) {
    const u = a + ((b - a) * i) / n,
      q0 = v(u, e0),
      q1 = v(u, e1);
    mb.i3(p0, q1, p1);
    mb.i3(p0, q0, q1);
    p0 = q0;
    p1 = q1;
  }
}

// ---------------------------------------------------------------- path on a dike
function crown(t, lod, out, r) {
  const p = r.p,
    S = [];
  let s = 0;
  for (let i = 0; i + 5 < p.length; i += 6) {
    const a = p[i + 2] / 1000,
      q = {
        x: r.x + p[i] / 100,
        z: r.z + p[i + 1] / 100,
        nx: Math.cos(a),
        nz: Math.sin(a),
        y: p[i + 3] / 100,
        l: p[i + 4] / 100,
        r: p[i + 5] / 100,
      },
      b = S[S.length - 1];
    if (b) s += Math.hypot(q.x - b.x, q.z - b.z);
    q.s = s;
    S.push(q);
  }
  // at the inside of a tight bend an edge of the path would run backwards and lie on itself: leave the section out
  for (let i = 1; i < S.length - 1;) {
    const a = S[i - 1],
      b = S[i],
      hx = b.x - a.x,
      hz = b.z - a.z;
    if ([-2.9, 2.9].some((d) => (hx + (b.nx - a.nx) * d) * hx + (hz + (b.nz - a.nz) * d) * hz <= 0)) S.splice(i, 1);
    else i++;
  }
  if (S.length < 2) return;
  const mb = out.mesh('ground'),
    A = (r.q & 3) === 1 ? [0xe0cda8, M.SOIL] : [0xc3c9cf, M.ASPHALT],
    W = [0xf6f6f0, M.PLAIN];
  if (lod === 2) return;
  const f = (q) => [
      [-2.9, q.r],
      [-1.9, q.y],
      [-1.72, q.y],
      [-1.62, q.y],
      [1.62, q.y],
      [1.72, q.y],
      [1.9, q.y],
      [2.9, q.l],
    ],
    line = A[1] === M.ASPHALT ? W : A;
  if (lod)
    sweep(
      mb,
      S,
      (q) => [
        [-2.9, q.r],
        [-1.9, q.y],
        [1.9, q.y],
        [2.9, q.l],
      ],
      [TURF, A, TURF],
    );
  else {
    sweep(mb, S, f, [TURF, A, line, A, line, A, TURF]);
    for (let i = 1; i < S.length; i++)
      out.walk([
        P3(S[i - 1], -1.9, S[i - 1].y),
        P3(S[i], -1.9, S[i].y),
        P3(S[i], 1.9, S[i].y),
        P3(S[i - 1], 1.9, S[i - 1].y),
      ]);
  }
  for (const [end, st] of [
    [r.a, 1],
    [r.b, 0],
  ])
    if (end) {
      const q = S[st ? 0 : S.length - 1];
      cap(
        mb,
        q,
        [
          [-2.9, q.r],
          [-1.9, q.y],
          [1.9, q.y],
          [2.9, q.l],
        ],
        () => Math.min(q.l, q.r) - 0.4,
        TURF,
        st,
      );
    }
}

// ---------------------------------------------------------------- natural banks
function bank(t, lod, out, r) {
  const p = r.p,
    S = [];
  let s = 0;
  for (let i = 0; i + 3 < p.length; i += 4) {
    const a = p[i + 2] / 1000,
      q = { x: r.x + p[i] / 100, z: r.z + p[i + 1] / 100, nx: Math.cos(a), nz: Math.sin(a), lv: p[i + 3] / 100 },
      b = S[S.length - 1];
    if (b) s += Math.hypot(q.x - b.x, q.z - b.z);
    q.s = s;
    S.push(q);
  }
  if (S.length < 2) return;
  const L = s,
    rng = new Rng(hashN(r.q || 0, Math.round((r.o || 0) * 100), 75)),
    h = t.h,
    y0 = S[0].lv;
  const put = (id, q, e, sc, dy = 0, lim = 1.6) => {
    const x = q.x + q.nx * e,
      z = q.z + q.nz * e,
      g = h.at(x, z),
      y = Math.max(g, q.lv - 0.5);
    if (g > q.lv + lim && e < 6) return;
    out.inst(id, x, y + dy, z, rng.f(0, 6.28), sc, rng.i(0, 9999));
  };
  const steep = r.t === 'N' && y0 > 60,
    step = r.t === 'K' ? 6 : r.t === 'O' ? 8 : steep ? 4.4 : 6.2;
  if (r.t === 'B') return;
  for (let d = step * rng.f(0.2, 0.8); d < L; d += step * rng.f(0.6, 1.4)) {
    const q = at(S, d),
      u = rng.next(),
      patch = Math.sin((r.o + d) * 0.021 + (r.q % 7)) > (r.t === 'L' ? -0.1 : 0.15);
    if (r.t === 'K') {
      put(u < 0.55 ? 'wf_rock_big' : 'wf_rock_b', q, rng.f(-7, 1.5), rng.f(0.6, 1.5), -0.2, 5);
      if (u < 0.4) put('wf_rock_a', q, rng.f(-9, -2), rng.f(0.8, 1.6), 0.1, 5);
      if (!lod && u > 0.86) {
        const x = q.x + q.nx * 2,
          z = q.z + q.nz * 2,
          g = h.at(x, z);
        if (g < q.lv + 1.6) out.inst('wf_pool', x, g + 0.35, z, u * 9, 1.1, u);
      }
      continue;
    }
    if (steep) {
      if (u < 0.75)
        put(['wf_rock_a', 'wf_rock_b', 'wf_rock_c'][rng.i(0, 2)], q, rng.f(-1.4, 1.2), rng.f(0.55, 1.15), -0.1, 2.4);
      else put('wf_tussock', q, rng.f(0.3, 1.5), rng.f(0.9, 1.4));
      continue;
    }
    if (patch) {
      put(u < 0.5 ? 'wf_reed_a' : 'wf_reed_b', q, rng.f(-1.1, 0.7), rng.f(0.75, 1.2));
      if (!lod && u < 0.4) put('wf_tussock', q, rng.f(1, 2.4), rng.f(0.9, 1.5));
    } else if (u < 0.45) put('wf_rock_c', q, rng.f(-0.8, 0.8), rng.f(0.5, 1), -0.1);
    else if (!lod && u < 0.8) put('wf_tussock', q, rng.f(0.2, 1.8), rng.f(0.8, 1.4));
  }
}

// ---------------------------------------------------------------- areas on the terrain, cut along its triangles so that they lie parallel to it
function drape(t, lod, out, d) {
  const K = DRAPE[d.k];
  if (!K || (lod && !K[3])) return;
  const mb = out.mesh('ground'),
    dy = K[2 + lod],
    P = [];
  for (let i = 0; i + 1 < d.p.length; i += 2) P.push([d.x + d.p[i] / 100, d.z + d.p[i + 1] / 100]);
  if (P.length < 3) return;
  mb.use(d.k === 'court' && d.q & 1 ? 0x7fa8d4 : K[0], K[1]);
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9;
  for (const [x, z] of P) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  }
  const parts = convex(P) ? [P] : tris(P),
    g = 10;
  for (let j = Math.floor(z0 / g); j * g < z1; j++)
    for (let i = Math.floor(x0 / g); i * g < x1; i++) {
      const X = i * g,
        Z = j * g,
        a = t.h.at(X, Z),
        b = t.h.at(X + g, Z),
        c = t.h.at(X, Z + g),
        e = t.h.at(X + g, Z + g);
      for (const part of parts) {
        let q = clipHalf(part, X, Z, 1, 0);
        if (q.length > 2) q = clipHalf(q, X + g, Z, -1, 0);
        if (q.length > 2) q = clipHalf(q, X, Z, 0, 1);
        if (q.length > 2) q = clipHalf(q, X, Z + g, 0, -1);
        if (q.length < 3) continue;
        for (const s of [1, -1]) {
          const w = clipHalf(q, X, Z, s, -s);
          if (w.length < 3) continue;
          const y = (u, v) => {
              const fx = (u - X) / g,
                fz = (v - Z) / g;
              return dy + (s > 0 ? a + (b - a) * fx + (e - b) * fz : a + (c - a) * fz + (e - c) * fx);
            },
            V = w.map(([u, v]) => [u, y(u, v), v]);
          let ar = 0;
          for (let k = 0; k < w.length; k++) {
            const m = w[k],
              n = w[(k + 1) % w.length];
            ar += m[0] * n[1] - n[0] * m[1];
          }
          if (Math.abs(ar) < 0.004) continue;
          if (ar > 0) V.reverse();
          for (let k = 1; k + 1 < V.length; k++)
            mb.tri(
              V[0],
              V[k],
              V[k + 1],
              [V[0], V[k], V[k + 1]].map((o) => [o[0], o[2]]),
            );
        }
      }
    }
}
function convex(P) {
  let s = 0;
  for (let i = 0; i < P.length; i++) {
    const a = P[i],
      b = P[(i + 1) % P.length],
      c = P[(i + 2) % P.length],
      k = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(k) < 0.02) continue;
    if (s && Math.sign(k) !== s) return false;
    s = Math.sign(k);
  }
  return true;
}
/** Ear cutting for the few areas that are not convex. */
function tris(P) {
  const o = [];
  let p = P.slice(),
    ar = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length];
    ar += a[0] * b[1] - b[0] * a[1];
  }
  if (ar < 0) p.reverse();
  const X = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let n = 0; p.length > 3 && n < 90; n++) {
    let k = -1;
    for (let i = 0; i < p.length && k < 0; i++) {
      const a = p[(i + p.length - 1) % p.length],
        b = p[i],
        c = p[(i + 1) % p.length];
      if (
        X(a, b, c) > 0 &&
        !p.some((q) => q !== a && q !== b && q !== c && X(a, b, q) >= 0 && X(b, c, q) >= 0 && X(c, a, q) >= 0)
      )
        k = i;
    }
    if (k < 0) return o;
    o.push([p[(k + p.length - 1) % p.length], p[k], p[(k + 1) % p.length]]);
    p.splice(k, 1);
  }
  if (p.length === 3) o.push(p);
  return o;
}
