// Course of every river, stream and canal: a pure function of plan/water.js, shared by the relief (valleys, flood plains) and the water stage (channels).
import { Rng, hashStr, hashN } from '../../core/rng.js';
import { Noise, clamp, lerp, smooth } from '../../core/noise.js';
import { catmull, closestOnLine, segInt } from '../../core/geo.js';
import * as P from '../../plan/masterplan.js';

// Cross-sections: heights above the water. fl = flat ground beside the water (its height `fh`), crest = top of dike, wall or street edge.
export const SECTION = {
  gorge: { fh: 1.4, crest: null, bank: 'rock', depth: 1.8 }, // rock bed, a strip of boulders, then the valley sides
  valley: { fh: 1.8, crest: null, bank: 'gravel', depth: 1.5 }, // gravel banks and meadows up to the foot of the valley sides
  fan: { fh: 1.0, crest: null, bank: 'gravel', depth: 1.4 }, // wide gravel bed with several arms
  levee: { fh: 2.2, crest: 8, bank: 'levee', depth: 3 }, // grass bed, dike 1:2.5, crown 6 m
  wall: { fh: 1.4, crest: 4.6, bank: 'wall', depth: 5 }, // riverside walk 8 m, flood wall, path 5 m on top
  trench: { fh: 5, crest: 5, bank: 'trench', depth: 1.2 }, // vertical concrete, street on both sides
  canal: { fh: 2, crest: 2, bank: 'canal', depth: 2 }, // quay wall
  mouth: { fh: 1.4, crest: 5.5, bank: 'wall', depth: 5 },
};
export const CROWN = 6,
  SLOPE = 2.5; // dike crown (m) and slope (horizontal per vertical)

// ---------------------------------------------------------------- meanders: sine-generated half waves from apex to apex
const J0 = [],
  F0 = [],
  TS = 0.01; // forward and sideways progress per metre of channel for a largest direction angle of i * TS
for (let i = 0; i <= 150; i++) {
  let c = 0,
    s = 0;
  for (let k = 0; k < 40; k++) {
    const a = i * TS * Math.sin(((k + 0.5) / 40) * Math.PI);
    c += Math.cos(a);
    s += Math.sin(a);
  }
  J0.push(c / 40);
  F0.push(s / 40);
}
const look = (T, om) => {
  const i = Math.min(149, om / TS),
    a = i | 0;
  return lerp(T[a], T[a + 1], i - a);
};
const solve = (f) => {
  let a = 0,
    b = 1.49;
  for (let i = 0; i < 24; i++) {
    const m = (a + b) / 2;
    if (f(m)) a = m;
    else b = m;
  }
  return a;
};
/** Offsets from the axis: [[u, n]...]. at(u) = { w, S, cap }; free water swings by its own rules, S <= 1.01 keeps to the axis. */
function meander(U0, U1, at, rng) {
  const out = [[U0, 0]];
  let u = U0,
    n = 0,
    sg = rng.sign();
  while (u < U1 - 1) {
    const q = at(u),
      len = q.w * q.wave * 0.5 * rng.f(0.84, 1.2);
    let du = Math.max(12, len),
      n1 = 0;
    if (u + du * 1.6 > U1) du = U1 - u;
    else if (at(u + du).S > 1.01 && q.S > 1.01) {
      const om = solve((o) => 1 / look(J0, o) < 1 + (q.S - 1) * rng0(rng)),
        D = (du * look(F0, om)) / look(J0, om);
      n1 = sg * Math.min(q.cap, (D / 2) * rng.f(0.8, 1.2));
    }
    let om, L;
    for (let i = 0; i < 40; i++) {
      const r = Math.abs(n1 - n) / du;
      om = solve((o) => look(F0, o) / look(J0, o) < r);
      L = du / look(J0, om);
      if (om < 0.02 || L / (om * Math.PI) > q.rmin * q.w || u + du >= U1 - 1) break;
      n1 = n + (n1 - n) * 0.94;
    }
    const m = Math.max(4, Math.ceil(L / 6)),
      s = Math.sign(n1 - n),
      k = om < 1e-3 ? 0 : Math.abs(n1 - n) / (L * look(F0, om));
    let a = 0,
      b = 0;
    for (let i = 0; i < m; i++) {
      const t = om * Math.sin(((i + 0.5) / m) * Math.PI);
      a += (Math.cos(t) * L) / m;
      b += (Math.sin(t) * L * k) / m;
      out.push([Math.min(u + a, U1), n + s * b]);
    }
    u += du;
    n = n1;
    sg = -sg;
  }
  return out;
}
const rng0 = (r) => r.f(0.8, 1.25);

// ---------------------------------------------------------------- helpers on lines
const len = (l) => {
  const s = [0];
  for (let i = 1; i < l.length; i++) s.push(s[i - 1] + Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]));
  return s;
};
const pick = (l, S, s) => {
  let a = 0,
    b = S.length - 1;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (S[m] <= s) a = m;
    else b = m;
  }
  const t = clamp((s - S[a]) / (S[b] - S[a] || 1), 0, 1);
  return l[a].map((v, i) => lerp(v, l[b][i], t));
};
/** Monotone interpolation through [s, y] knots (Fritsch, Carlson). */
function mono(K) {
  const d = K.slice(1).map((q, i) => (q[1] - K[i][1]) / Math.max(1e-6, q[0] - K[i][0])),
    m = K.map((_, i) =>
      i === 0
        ? d[0]
        : i === K.length - 1
          ? d[i - 1]
          : d[i - 1] * d[i] <= 0
            ? 0
            : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]),
    );
  return (s) => {
    let i = 0;
    while (i < K.length - 2 && s > K[i + 1][0]) i++;
    const h = K[i + 1][0] - K[i][0],
      t = clamp((s - K[i][0]) / (h || 1), 0, 1),
      t2 = t * t,
      t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * K[i][1] +
      (t3 - 2 * t2 + t) * h * m[i] +
      (-2 * t3 + 3 * t2) * K[i + 1][1] +
      (t3 - t2) * h * m[i + 1]
    );
  };
}
/** Closest place on a finished river: { x, z, i, t, d, w, level, dx, dz }. */
export function onRiver(r, x, z) {
  let best = null;
  for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1],
      b = r.pts[i],
      dx = b.x - a.x,
      dz = b.z - a.z,
      l2 = dx * dx + dz * dz || 1,
      t = clamp(((x - a.x) * dx + (z - a.z) * dz) / l2, 0, 1),
      d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
    if (!best || d < best.d) best = { i: i - 1, t, d };
  }
  const { i, t } = best,
    a = r.pts[i],
    b = r.pts[i + 1],
    A = r.pts[Math.max(0, i - 2)],
    B = r.pts[Math.min(r.pts.length - 1, i + 3)],
    l = Math.hypot(B.x - A.x, B.z - A.z) || 1;
  return {
    ...best,
    x: lerp(a.x, b.x, t),
    z: lerp(a.z, b.z, t),
    w: lerp(a.w, b.w, t),
    level: lerp(a.level, b.level, t),
    dx: (B.x - A.x) / l,
    dz: (B.z - A.z) / l,
  };
}

/** Rounds off what is bent tighter than 1.9 widths. The last `tail` metres stay as they are. */
function soften(L, tail) {
  const s = len(L),
    n = Math.max(8, Math.round(s[s.length - 1] / 8));
  let p = Array.from({ length: n + 1 }, (_, i) => pick(L, s, (s[s.length - 1] * i) / n));
  const end = n - Math.ceil(tail / 8);
  for (let it = 0; it < 400; it++) {
    const hot = new Uint8Array(n + 1);
    let any = 0;
    for (let i = 2; i < n - 1; i++) {
      const h = Math.min(i, n - i, Math.max(2, Math.round(p[i][2] * 0.05))),
        a = p[i - h],
        b = p[i],
        c = p[i + h],
        x = b[0] - a[0],
        z = b[1] - a[1],
        u = c[0] - b[0],
        v = c[1] - b[1],
        an = Math.abs(Math.atan2(x * v - z * u, x * u + z * v)),
        l = (Math.hypot(x, z) + Math.hypot(u, v)) / 2;
      if (an * 1.9 * b[2] > l) {
        any = 1;
        const m = Math.round(p[i][2] * 0.1) + 2;
        for (let j = Math.max(1, i - m); j <= Math.min(n - 1, i + m); j++) if (j < end) hot[j] = 1;
      }
    }
    if (!any) break;
    for (let r = 0; r < 4; r++) {
      const q = p.map((v) => v);
      for (let i = 1; i < n; i++)
        if (hot[i])
          q[i] = [
            p[i][0] * 0.5 + (p[i - 1][0] + p[i + 1][0]) * 0.25,
            p[i][1] * 0.5 + (p[i - 1][1] + p[i + 1][1]) * 0.25,
            p[i][2],
            p[i][3],
          ];
      p = q;
    }
  }
  return p;
}

// ---------------------------------------------------------------- one river
const WAVE = { gorge: 11, mountain: 11, valley: 11.5, fan: 12, levee: 12, wall: 13, trench: 24, canal: 20, mouth: 20 };
function river(r, done, N) {
  const rng = new Rng(hashN(P.CITY.seed, hashStr(r.id))),
    canal = r.kind === 'canal',
    G = r.pts.map((p) => p.slice()),
    to = r.joins && done.get(r.joins),
    from = r.from && done.get(r.from),
    seaEnd = !r.joins;
  if (from) {
    const q = onRiver(from, G[0][0], G[0][1]);
    G[0][0] = q.x;
    G[0][1] = q.z;
    r.src = q;
  }
  let tail = 0,
    end = null;
  const last = G[G.length - 1];
  if (to) {
    // the last stretch runs straight into the centre line of the joined river, pointing downstream
    end = onRiver(to, last[0], last[1]);
    last[0] = end.x;
    last[1] = end.z;
    if (!canal && !/^canal/.test(r.joins)) {
      let p = G[G.length - 2];
      tail = end.w / 2 + Math.max(50, 5 * last[2]);
      while (G.length > 3 && Math.hypot(p[0] - end.x, p[1] - end.z) < tail * 1.5) {
        G.splice(G.length - 2, 1);
        p = G[G.length - 2];
      }
      const lx = end.dz,
        lz = -end.dx,
        side = (p[0] - end.x) * lx + (p[1] - end.z) * lz > 0 ? 1 : -1,
        ix = end.x - p[0],
        iz = end.z - p[1],
        il = Math.hypot(ix, iz),
        al = clamp(Math.acos(clamp((ix * end.dx + iz * end.dz) / il, -1, 1)), 0.96, 1.36),
        c = Math.cos(al),
        s = Math.sin(al) * side,
        dx = end.dx * c - lx * s,
        dz = end.dz * c - lz * s;
      G.splice(G.length - 1, 0, [
        end.x - dx * tail,
        end.z - dz * tail,
        last[2],
        lerp(p[3], end.level, il < 1 ? 1 : 1 - tail / Math.max(il, tail * 1.5)),
        last[4],
        1,
        last[6],
      ]);
    }
  }
  const mouth = (l) => {
    // to 90 m beyond the coast line
    const c = catmull(P.COAST, 300);
    for (let i = Math.max(1, l.length >> 1); i < l.length; i++)
      for (let j = 1; j < c.length; j++) {
        const h = segInt(l[i - 1], l[i], c[j - 1], c[j]);
        if (h) {
          l.length = i;
          break;
        }
        if (l.length === i) break;
      }
    const a = l[Math.max(0, l.length - 6)],
      b = l[l.length - 1],
      q = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      e = clamp(b[2] * 0.4, 30, 90);
    l.push(b.map((v, i) => (i === 0 ? v + ((b[0] - a[0]) / q) * e : i === 1 ? v + ((b[1] - a[1]) / q) * e : v)));
    return l;
  };
  const col = (t, c) => {
      const i = Math.min(G.length - 2, Math.floor(t));
      return lerp(G[i][c], G[i + 1][c], t - i);
    },
    row = (t) => G[Math.min(G.length - 1, Math.floor(t + 1e-6))],
    T = G.length - 1;
  let L; // dense line [x, z, w, t], t = position along the guide points
  if (canal) {
    L = [];
    for (let i = 0; i < T; i++) {
      const a = G[i],
        b = G[i + 1],
        n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10));
      for (let j = 0; j < n; j++)
        L.push([lerp(a[0], b[0], j / n), lerp(a[1], b[1], j / n), lerp(a[2], b[2], j / n), i + j / n]);
    }
    L.push([last[0], last[1], last[2], T]);
  } else {
    const A = catmull(
      G.map((g, i) => [g[0], g[1], i]),
      20,
    );
    for (let i = 1; i < A.length; i++) A[i][2] = clamp(Math.max(A[i][2], A[i - 1][2]), 0, T);
    const free = (t) => {
        const S = col(t, 5);
        return S > 1.01 && row(t)[5] > 1.01 ? clamp((S - 1.03) / 0.12, 0, 1) : 0;
      },
      S0 = len(A); // slow wandering of the valley itself, none where the river is regulated
    const W = A.map((p, i) => {
      const a = A[Math.max(0, i - 1)],
        b = A[Math.min(A.length - 1, i + 1)],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
        e = smooth(0, 500, Math.min(S0[i], S0[S0.length - 1] - tail - S0[i])),
        sc = r.kind === 'river' ? 2600 : 1700,
        o = N.fbm(S0[i] / sc, hashStr(r.id) % 977, 3) * sc * (r.kind === 'river' ? 0.07 : 0.12) * free(p[2]) * e;
      return [p[0] + ((b[1] - a[1]) / l) * o, p[1] - ((b[0] - a[0]) / l) * o, p[2]];
    });
    const S1 = len(W),
      E = S1[S1.length - 1],
      at = (u) => {
        const t = pick(W, S1, u)[2],
          w = Math.max(13, col(t, 2)),
          cs = row(t)[4],
          reg = cs === 'wall' || cs === 'mouth' || (cs === 'levee' && row(t)[5] < 1.1);
        return {
          w,
          S: Math.min(row(t)[5], Math.max(1, col(Math.min(T, t + 0.02), 5) + 0.12)),
          wave: WAVE[cs] ?? 12,
          rmin: reg || cs === 'trench' ? 3 : 2.1,
          cap: reg ? 86 : 900,
        };
      };
    const O = meander(0, E - tail, at, rng);
    if (tail) O.push([E, 0]);
    const nrm = W.map((p, i) => {
      const a = W[Math.max(0, i - 2)],
        b = W[Math.min(W.length - 1, i + 2)],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
    });
    L = O.map(([u, n]) => {
      const p = pick(W, S1, u),
        q = pick(nrm, S1, u),
        l = Math.hypot(q[0], q[1]) || 1;
      return [p[0] + (q[0] / l) * n, p[1] + (q[1] / l) * n, col(p[2], 2), p[2]];
    });
  }
  if (seaEnd) L = mouth(L);
  if (!canal) L = soften(L, tail);
  const S = len(L),
    E = S[S.length - 1];
  // ------------------------------------------------------------ levels: falls, weirs and the dam are taken out of the slope between the guide points
  const works = [],
    near = (x, z, d) =>
      [...done.values()].some(
        (q) =>
          q.id !== r.id &&
          (q.joins === r.id || q.from === r.id) &&
          Math.hypot(
            q.pts[q.joins === r.id ? q.pts.length - 1 : 0].x - x,
            q.pts[q.joins === r.id ? q.pts.length - 1 : 0].z - z,
          ) < d,
      ) ||
      P.RIVERS.some(
        (q) =>
          q.id !== r.id &&
          ((q.joins === r.id && Math.hypot(q.pts[q.pts.length - 1][0] - x, q.pts[q.pts.length - 1][1] - z) < d + 120) ||
            (q.from === r.id && Math.hypot(q.pts[0][0] - x, q.pts[0][1] - z) < d + 120)),
      );
  const sOf = (x, z) => {
      const q = closestOnLine(L, x, z);
      return lerp(S[q.i], S[Math.min(S.length - 1, q.i + 1)], q.t);
    },
    sg = G.map((g, i) => {
      let b = 0,
        bd = 1e9;
      for (let j = 0; j < L.length; j++) {
        const d = Math.abs(L[j][3] - i);
        if (d < bd) {
          bd = d;
          b = j;
        }
      }
      return S[b];
    });
  sg[0] = 0;
  sg[sg.length - 1] = E;
  let K,
    steps = [];
  if (canal) {
    let lv = r.pound,
      first = r.src ? r.src.level : lv,
      e = end ? end.level : 0;
    if (Math.abs(first - lv) < 0.004) first = lv;
    const cut = (s, l, kind) => {
      steps.push({ s, run: 1.5, h: lv - l, kind, to: l });
      lv = l;
    };
    lv = first;
    if (first !== r.pound) cut(r.src.w / 2 + 34, r.pound, 'gate');
    for (const [x, z, l, kind] of r.locks || []) cut(sOf(x, z), l, kind);
    if (lv - e > 0.004) cut(E - (end ? end.w / 2 + 44 : 40), e, /^(canal_h|canal_f)$/.test(r.id) ? 'lock' : 'gate');
    K = null;
    r.first = first;
  } else {
    if (end) G[T][3] = end.level;
    for (let i = T - 1; i >= 0; i--) G[i][3] = Math.max(G[i][3], G[i + 1][3]);
    for (const [x, z, h] of r.falls || []) steps.push({ s: sOf(x, z) - 5, run: 10, h, kind: 'fall' });
    const D = r.id === 'sumikawa' ? P.LAKES.find((l) => l.dam).dam : null;
    if (D) steps.push({ s: sOf(D.x, D.z) - 8, run: 38, h: 54, kind: 'dam' });
    if (r.weirs)
      for (let i = 1; i <= T; i++) {
        // drops per stretch between guide points, at most half of its fall
        const a = sg[i - 1],
          b = sg[i],
          has = steps.filter((q) => q.s >= a && q.s < b).reduce((v, q) => v + q.h, 0),
          fall = G[i - 1][3] - G[i][3] - has,
          m = Math.min(Math.round((b - a) / r.weirs[0] + rng.f(-0.3, 0.3)), Math.floor((fall * 0.55) / 0.7));
        if (m < 1 || G[i][3] < 0.55 || G[i - 1][4] === 'fan') continue;
        const h = Math.min(r.weirs[1], (fall * 0.55) / m, 3);
        for (let j = 0; j < m; j++) {
          const s = a + ((b - a) * (j + rng.f(0.35, 0.65))) / m,
            p = pick(L, S, s),
            wd = p[2];
          if (s < 60 || E - s < tail + 60 || near(p[0], p[1], 110 + wd) || steps.some((q) => Math.abs(q.s - s) < 190))
            continue;
          steps.push({
            s,
            run: clamp(h, 1.2, 3),
            h: h * rng.f(0.85, 1),
            kind: wd < 9 && G[i - 1][4] !== 'trench' ? 'sabo' : wd < 17 ? 'drop' : 'weir',
          });
        }
      }
    steps.sort((a, b) => a.s - b.s);
    const above = (s) => steps.reduce((v, q) => v + (q.s < s ? q.h : 0), 0);
    const kn = G.map((g, i) => [sg[i], g[3] + above(sg[i])]);
    if (end) {
      const q = E - end.w / 2 - 14;
      while (kn.length > 2 && kn[kn.length - 2][0] > q - 40) kn.splice(kn.length - 2, 1);
      kn.splice(kn.length - 1, 0, [q, end.level + 0.05 + above(q)]);
    } // level with the main river from its bank on
    K = mono(
      kn.filter(
        (q, i, a) => (!i || q[0] > a[i - 1][0] + 1) && !steps.some((e) => q[0] > e.s - 2 && q[0] < e.s + e.run + 2),
      ),
    );
  }
  const level = (s) => {
    if (K) {
      let v = K(s);
      for (const q of steps) v -= q.h * clamp((s - q.s) / q.run, 0, 1);
      return v;
    }
    let v = r.first;
    for (const q of steps) if (s > q.s) v = lerp(v, q.to, clamp((s - q.s) / q.run, 0, 1));
    return v;
  };
  // ------------------------------------------------------------ points: closer together in bends, one on each side of every drop
  const curv = (s, h) => {
    const a = pick(L, S, Math.max(0, s - h)),
      b = pick(L, S, s),
      c = pick(L, S, Math.min(E, s + h)),
      ax = b[0] - a[0],
      az = b[1] - a[1],
      bx = c[0] - b[0],
      bz = c[1] - b[1];
    return Math.atan2(ax * bz - az * bx, ax * bx + az * bz) / h;
  }; // > 0 turns right
  const at = new Set([0, E]);
  for (const q of steps) {
    at.add(q.s);
    at.add(q.s + q.run);
  }
  if (canal) sg.forEach((s) => at.add(s));
  for (let s = 0; s < E;) {
    const w = pick(L, S, s)[2],
      R = 1 / Math.max(1e-4, Math.abs(curv(s, Math.max(10, w * 0.3))));
    s += canal ? 34 : clamp(Math.min(0.42 * R, w * 1.8), 11, 34);
    if (s < E - 4 && ![...steps].some((q) => s > q.s - 5 && s < q.s + q.run + 5)) at.add(s);
  }
  const lakeS = r.id === 'sumikawa' ? [sg[2], steps.find((q) => q.kind === 'dam').s] : null,
    list = [...at].sort((a, b) => a - b).filter((s, i, a) => !i || s - a[i - 1] > 1 || s === E),
    seed = hashStr(r.id) % 311;
  /** Flat ground left and right, its height and the height of the crest above the water for one cross-section. inner = share of the right bank. */
  const section = (cs, C, w, y, inner) => {
    const Q = SECTION[cs],
      small = r.kind === 'river' && w < 70,
      both = (v) => [v, v];
    let ch = Q.crest,
      fh = Q.fh,
      fl;
    if (cs === 'trench') ch = fh = clamp(4 + (w - 7) * 0.12, 4, 5.4);
    if (cs === 'canal') ch = fh = canal ? Math.max(2.2 - y, 1.9) : 2.6;
    if (cs === 'wall' || cs === 'mouth') ch = Math.max(5.4 - y, 4.6);
    if (cs === 'levee' && small) {
      ch = 4.6;
      fh = 1.4;
    }
    if (cs === 'levee') {
      const sum = Math.max(small ? 14 : 60, C - w - 2 * (SLOPE * (ch - fh) + CROWN / 2));
      fl = [sum * (1 - inner), sum * inner];
    } else if (cs === 'fan') fl = both(150);
    else if (cs === 'trench') fl = both(clamp(w * 6, 45, 95));
    else if (cs === 'canal') fl = both(12);
    else if (cs === 'valley') {
      const b = clamp(w * 2.6, 26, 130);
      fl = [b * (1.7 - 1.2 * inner), b * (0.5 + 1.2 * inner)];
    } else if (cs === 'gorge') {
      const b = clamp(w * 0.35, 3, 16) * 2;
      fl = [b * (1 - inner), b * inner];
    } else fl = both(8.5);
    return { fl, fh, ch };
  };
  const pts = list.map((s) => {
    const p = pick(L, S, s),
      t = p[3],
      g = row(Math.min(T - 1e-3, t)),
      nx = row(Math.min(T, Math.floor(t) + 1)),
      f = t - Math.floor(t),
      cs = g[4],
      Q = SECTION[cs],
      nat = cs === 'gorge' || cs === 'valley' || cs === 'fan',
      y = level(s);
    let w = p[2];
    if (nat && s > 30 && s < E - tail) w *= 1 + 0.12 * N.fbm(s / Math.max(80, w * 9), seed, 2);
    w = Math.max(10, w);
    const c = curv(s, Math.max(12, w * 0.8)) * w; // bend: the outer side gets the narrow bank
    const inner = clamp(0.5 + c * 1.1 + 0.2 * N.fbm(s / 1300, seed + 50, 2), 0.14, 0.86),
      A = section(cs, lerp(g[6], nx[6] || g[6], f), w, y, inner),
      B = nx[4] !== cs ? section(nx[4], nx[6] || g[6], w, y, inner) : null,
      k = B ? smooth(0.72, 1, f) : 0,
      m = (u, v) => (B && v !== null ? lerp(u, v, k) : u);
    const fl = m(A.fl[0], B?.fl[0] ?? null),
      fr = m(A.fl[1], B?.fl[1] ?? null),
      fh = m(A.fh, B?.fh ?? null),
      crest = A.ch === null ? null : y + m(A.ch, B?.ch ?? null),
      sup = P.SUPER_LEVEES.filter((q) => q.river === r.id && p[1] > q.z0 && p[1] < q.z1),
      sl = sup.some((q) => q.side === 'L'),
      sr = sup.some((q) => q.side === 'R');
    const mg = (b, sp) =>
      cs === 'levee'
        ? b + SLOPE * (crest - y - fh) + CROWN + (sp ? 6 : SLOPE * Math.max(1, crest - y - 1.2) + 6)
        : cs === 'wall' || cs === 'mouth'
          ? b + 6 + (sp ? 4 : 2 * Math.max(1, crest - Math.max(2.5, y + 2)) + 6)
          : cs === 'trench'
            ? 5
            : cs === 'canal'
              ? 5
              : cs === 'fan'
                ? b + 14
                : cs === 'valley'
                  ? Math.min(b, 14 + w * 0.5)
                  : Math.min(b + 6, 18);
    const depth = nat || cs === 'trench' ? (w > 15 ? 2.4 : 1.8) : Math.max(2.4, Q.depth * (0.6 + w / 300)),
      o = {
        x: +p[0].toFixed(2),
        z: +p[1].toFixed(2),
        w: +w.toFixed(1),
        level: +y.toFixed(3) + 0,
        bed: +(y - Math.min(6.2, depth)).toFixed(2),
        bankL: sl ? 'super' : Q.bank,
        bankR: sr ? 'super' : Q.bank,
        cs,
        fh: +fh.toFixed(2),
        flL: Math.round(fl),
        flR: Math.round(fr),
        crestL: crest === null ? null : +crest.toFixed(2),
        crestR: crest === null ? null : +crest.toFixed(2),
        mgL: Math.round(mg(fl, sl)),
        mgR: Math.round(mg(fr, sr)),
      };
    if (lakeS && s >= lakeS[0] && s <= lakeS[1] + 1) {
      o.lake = 1;
      o.bed = +lerp(148.5, 95, (s - lakeS[0]) / (lakeS[1] - lakeS[0])).toFixed(2);
    }
    return o;
  });
  for (let i = 1; i < pts.length; i++) pts[i].level = Math.min(pts[i].level, pts[i - 1].level);
  if (end) {
    const q = pts[pts.length - 1];
    q.x = +end.x.toFixed(2);
    q.z = +end.z.toFixed(2);
    q.level = +end.level.toFixed(3);
    for (let i = pts.length - 2; i >= 0 && pts[i].level < q.level; i--) pts[i].level = q.level;
  }
  if (r.src) {
    pts[0].x = +r.src.x.toFixed(2);
    pts[0].z = +r.src.z.toFixed(2);
  }
  for (const q of steps) {
    const p = pick(L, S, q.s + q.run / 2),
      a = pick(L, S, q.s),
      b = pick(L, S, q.s + q.run),
      i = list.findIndex((s) => Math.abs(s - q.s) < 0.01);
    works.push({
      kind: q.kind,
      x: +p[0].toFixed(2),
      z: +p[1].toFixed(2),
      yaw: +Math.atan2(b[0] - a[0], b[1] - a[1]).toFixed(4),
      w: +p[2].toFixed(1),
      h: +(pts[i].level - pts[i + 1].level).toFixed(2),
      level: pts[i].level,
      level2: pts[i + 1].level,
      river: r.id,
    });
  }
  return {
    id: r.id,
    zh: r.zh,
    en: r.en,
    kind: r.kind,
    ...(r.joins ? { joins: r.joins } : {}),
    ...(r.from ? { from: r.from } : {}),
    pts,
    works,
    belts: belts(pts),
  };
}
/** Dikes run more evenly than the river: beside its smoothed course. Sets flL and flR of the points and returns one line per diked reach, w = distance between the inner toes. */
function belts(pts) {
  const S = len(pts.map((p) => [p.x, p.z])),
    out = [];
  for (let a = 0; a < pts.length; a++) {
    if (pts[a].cs !== 'levee') continue;
    let b = a;
    while (b < pts.length - 1 && pts[b + 1].cs === 'levee') b++;
    const wm = pts.slice(a, b + 1).reduce((v, p) => v + p.w, 0) / (b - a + 1),
      wide = [],
      shut = pts[b + 1]?.crestL != null;
    let A,
      sg = 3 * wm;
    for (let i = a; i <= b; i++) wide.push(pts[i].w + pts[i].flL + pts[i].flR);
    for (let bad = true; bad; sg *= 0.8) {
      bad = false;
      A = [];
      for (let i = a; i <= b; i++) {
        const g = Math.max(1, sg * (shut ? clamp((S[b] - S[i]) / 500, 0, 1) : 1));
        let x = 0,
          z = 0,
          q = 0;
        for (const d of [-1, 1])
          for (let j = d < 0 ? i : i + 1; j >= 0 && j < pts.length && Math.abs(S[j] - S[i]) < 3 * g; j += d) {
            const v =
              Math.exp(-0.5 * ((S[j] - S[i]) / g) ** 2) * (S[Math.min(pts.length - 1, j + 1)] - S[Math.max(0, j - 1)]);
            x += pts[j].x * v;
            z += pts[j].z * v;
            q += v;
          }
        A.push([x / q, z / q]);
        if (Math.hypot(x / q - pts[i].x, z / q - pts[i].z) + pts[i].w / 2 + 12 > wide[i - a] / 2) bad = true;
      }
      if (sg < 0.5 * wm) break;
    }
    for (let i = a; i <= b; i++) {
      const p = pts[i],
        u = pts[Math.max(0, i - 1)],
        v = pts[Math.min(pts.length - 1, i + 1)],
        l = Math.hypot(v.x - u.x, v.z - u.z),
        j0 = Math.max(0, i - a - 26),
        B = A.slice(j0, i - a + 27);
      if (B.length < 2) continue;
      for (const [k, d] of [
        ['L', 1],
        ['R', -1],
      ]) {
        let e = 6;
        for (; e < 700; e += 3) {
          const q = closestOnLine(
            B,
            p.x + ((v.z - u.z) / l) * d * (p.w / 2 + e),
            p.z - ((v.x - u.x) / l) * d * (p.w / 2 + e),
          );
          if (q.d > lerp(wide[j0 + q.i], wide[Math.min(b - a, j0 + q.i + 1)], q.t) / 2) break;
        }
        p['mg' + k] += e - p['fl' + k];
        p['fl' + k] = e;
      }
    }
    out.push(
      A.map((q, i) => ({
        x: +q[0].toFixed(2),
        z: +q[1].toFixed(2),
        w: +wide[i].toFixed(1),
        level: pts[a + i].level,
        fh: pts[a + i].fh,
        crestL: pts[a + i].crestL,
        crestR: pts[a + i].crestR,
        bankL: pts[a + i].bankL,
        bankR: pts[a + i].bankR,
        cs: 'levee',
        flL: 0,
        flR: 0,
      })),
    );
    a = b;
  }
  return out;
}
/** Side arms of the braided bed: they leave the main river, swing out over the gravel and come back. */
function arms(m) {
  const out = [],
    a = m.pts.findIndex((p) => p.cs === 'fan'),
    b = m.pts.findLastIndex((p) => p.cs === 'fan'),
    S = len(m.pts.map((p) => [p.x, p.z])),
    rng = new Rng(hashN(P.CITY.seed, hashStr(m.id + 'arms')));
  if (a < 0) return out;
  for (const side of [1, -1]) {
    let s = S[a] + rng.f(60, 420);
    for (let k = 0; ; k++) {
      const l = rng.f(480, 820),
        e = s + l;
      if (e > S[b] - 80) break;
      const A = l * rng.f(0.13, 0.17),
        w = rng.f(12, 22),
        n = Math.ceil(l / 17),
        pts = [],
        L = m.pts.map((p) => [p.x, p.z, p.level, p.w]);
      for (let i = 0; i <= n; i++) {
        const t = i / n,
          q = s + l * t,
          p = pick(L, S, q),
          c = pick(L, S, Math.max(0, q - 60)),
          d = pick(L, S, q + 60),
          h = Math.hypot(d[0] - c[0], d[1] - c[1]) || 1,
          o = side * A * (1 - Math.abs(2 * t - 1) ** 4) * (1 + 0.16 * Math.sin(t * 9 + k * 2));
        pts.push({
          x: +(p[0] + ((d[1] - c[1]) / h) * o).toFixed(2),
          z: +(p[1] - ((d[0] - c[0]) / h) * o).toFixed(2),
          w: +(w * (1 + 0.15 * Math.sin(t * 14 + k))).toFixed(1),
          level: +p[2].toFixed(3),
          bed: +(p[2] - 2).toFixed(2),
          bankL: 'gravel',
          bankR: 'gravel',
          cs: 'fan',
          fh: 1,
          flL: 20,
          flR: 20,
          crestL: null,
          crestR: null,
          mgL: 30,
          mgR: 30,
        });
      }
      out.push({
        id: `${m.id}_${side > 0 ? 'l' : 'r'}${k}`,
        zh: m.zh,
        en: m.en,
        kind: 'stream',
        arm: 1,
        from: m.id,
        joins: m.id,
        pts,
        works: [],
      });
      s = e + rng.f(160, 560);
    }
  }
  return out;
}
let memo = null;
/**
 * [{ id, zh, en, kind: 'river' | 'stream' | 'canal', joins, from, arm, pts, works, belts }]: from the source to the mouth, points at most 40 m apart. Point:
 *   x, z, w (width of the water), level (height of the water, never rising downstream), bed (bottom of the channel; in the reservoir, `lake` = 1, bottom of the valley)
 *   cs     cross-section 'gorge' | 'valley' | 'fan' | 'levee' | 'wall' | 'trench' | 'canal' | 'mouth'
 *   flL, flR   flat ground from the water's edge outwards (m), lying `fh` above the water: valley floor, gravel bed, high-water bed inside the dikes, walk below the
 *              flood wall; at trenches and canals the street level (= crest), so a valley with a trench has its floor there
 *   crestL, crestR   top of dike, flood wall, trench or quay wall above sea level, null for natural banks. Behind a dike or flood wall the land lies lower again
 *   mgL, mgR   metres from the water that streets and lots stay away
 *   bankL, bankR   'rock' | 'gravel' | 'levee' | 'super' (super levee: falls 1:30 from the crest, buildings on it) | 'wall' | 'trench' | 'canal'
 * belts: one line per diked reach, [{ x, z, w (between the inner toes), level, fh, crestL, crestR, bankL, bankR }]: the dikes follow it, not every bend of the river.
 * L and R as seen in flow direction (left of (dx, dz) is (dz, -dx)). works: drops of the river { kind: weir drop sabo fall dam lock gate, x, z, yaw (downstream), w, h, level, level2, river }.
 */
export function riverLines() {
  if (memo) return memo;
  const N = new Noise(P.CITY.seed),
    done = new Map(),
    left = P.RIVERS.slice();
  while (left.length) {
    const i = left.findIndex(
      (r) => (!r.joins || done.has(r.joins) || r.id === 'ayase') && (!r.from || done.has(r.from)),
    );
    const r = left.splice(i < 0 ? 0 : i, 1)[0];
    done.set(r.id, river(r, done, N));
    if (r.id === 'sumikawa') for (const a of arms(done.get(r.id))) done.set(a.id, a);
  }
  return (memo = [...done.values()]);
}
