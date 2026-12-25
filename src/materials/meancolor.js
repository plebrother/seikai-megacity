// Mean colour of a surface by day, seen from far away (all patterns faded to their average, no shadow), linear RGB with the share of the mirrored sky.
// JS version of the far limit (cV = 0, cK = 1, view along the normal) of surface() and facade() in src/materials/facades.glsl.js; the numbers come from its own table.
import { TABLE } from './facades.glsl.js';
export const toLin = (v) => {
  v /= 255;
  return v * (v * (v * 0.305306011 + 0.682171111) + 0.012522878);
};
export const toSrgb = (v) => (v <= 0 ? 0 : Math.min(1, 1.055 * Math.pow(v, 0.416666667) - 0.055));
const hexL = (h) => [toLin(h >> 16), toLin((h >> 8) & 255), toLin(h & 255)],
  fr = (v) => v - Math.floor(v),
  mix = (a, b, t) => a.map((v, i) => v + ((typeof b === 'number' ? b : b[i]) - v) * t),
  mul = (a, k) => a.map((v) => v * k),
  T = (row, i) => {
    const o = (row * 12 + i) * 4,
      D = TABLE.data;
    return [D[o], D[o + 1], D[o + 2], D[o + 3]];
  };
const h42 = (x, y) => {
  let q = [fr(x * 0.1031), fr(y * 0.103), fr(x * 0.0973), fr(y * 0.1099)];
  const d = q[0] * (q[3] + 33.33) + q[1] * (q[2] + 33.33) + q[2] * (q[1] + 33.33) + q[3] * (q[0] + 33.33);
  q = q.map((v) => v + d);
  return [fr((q[0] + q[1]) * q[2]), fr((q[0] + q[2]) * q[1]), fr((q[1] + q[2]) * q[3]), fr((q[2] + q[3]) * q[0])];
};
const SKY = [0.47, 0.71, 0.93],
  NF = 47;
/** Finish k over colour c: joints and mortar at their share, everything else is 0 on average. Returns [colour, mirror share]. */
function finish(k, c, W = 0) {
  const A = T(k, 0),
    J = T(k, 1),
    X = T(k, 6),
    a = A[2],
    b = A[3],
    j = a + b - a * b;
  void W;
  return [
    c.map(
      (v, i) =>
        v * (1 - X[0]) * (1 - J[1] * j * (J[3] > 0 ? 1 : [1.04, 1, 0.9][i])) +
        ([0.78, 0.77, 0.74][i] * (1 - (J[3] > 0.8 ? 0 : 0.35)) + v * (J[3] > 0.8 ? 0 : 0.35)) * J[3] * j,
    ),
    X[0] * (1 - j * (J[1] >= 0.5 ? 1 : 0)),
  ];
}
/** id, colour bytes, p0, p1, seed of a vertex -> linear mean colour with the sky it mirrors. */
export function dayColor(id, r, g, b, p0, p1, seed) {
  let alb = [toLin(r), toLin(g), toLin(b)];
  if (id === 0) return alb;
  if (id === 20 || id === 32) return [0.5, 0.45, 0.42];
  if (id === 22) return [0.25, 0.27, 0.32];
  if (id === 19) return mul(alb, 1 + (p0 / 255) * 0.6);
  if (id === 21) return mul(alb, 0.98);
  if (id === 35) return [0.1, 0.1, 0.1];
  if (id < 40) {
    if (id === 33) alb = mix(alb, [0.34, 0.6, 0.8], 0.55);
    else if (id === 25) alb = mix(alb, hexL(0x2f4f86), 0.7);
    else if (id === 13) alb = mix(alb, [0.24, 0.46, 0.7], 0.35);
    else if (id === 18) alb = mul(alb, 0.62);
    else if (id === 24) alb = mix(alb, hexL(0xa8674a), 0.3);
    const [c, R] = finish(id === 15 && p0 ? 35 + Math.min(p0, 3) : id, alb);
    return c.map((v, i) => v + R * SKY[i]);
  }
  if (id > 67) return alb;
  let W = p0 ? p0 / 10 : 3.2;
  const H = p1 ? p1 / 10 : 3.2,
    sd = seed,
    hb = h42(sd * 1.37 + id, sd + 0.5);
  if ((id === 40 || id === 64 || id === 53) && W > 4.4) W /= 2;
  const P = Array.from({ length: 12 }, (_, i) => T(id + 24, i)),
    base = alb,
    [fc] = finish(Math.floor((hb[2] < P[9][2] ? P[9][0] : P[9][1]) + 0.5), alb),
    kind = Math.round(P[8][3]),
    deep = kind === 1,
    curt = kind === 3,
    shop = id === 50 || id === 57;
  const rect = (q) =>
    (Math.max(0, Math.min(W, q[2]) - Math.max(0, q[0])) * Math.max(0, Math.min(H, q[3]) - Math.max(0, q[1]))) / (W * H);
  let F =
    P[10][0] >= 0
      ? P[10].slice(0, 3)
      : hexL(hb[3] < 0.42 ? 0xf4f4f0 : hb[3] < 0.68 ? 0xc3ccd4 : hb[3] < 0.85 ? 0x7d6e60 : 0x55657e);
  const w0 = Math.min(W * (P[0][0] + P[0][1] * hb[0]) - P[0][2], P[0][3]),
    full = P[0][0] > 0.95,
    x0 = full ? (deep ? W - w0 : P[0][2] * 0.5) : (W - w0) * 0.5,
    O = [x0, H * P[1][0] + P[1][1], full && !deep ? W - P[0][2] * 0.5 : Math.min(x0 + w0, W), H * P[1][2] + P[1][3]];
  if (id === 43 || id === 42) O[1] += H * (hb[0] - 0.5) * 0.1;
  const rail = hb[0] < P[6][3];
  if (id === 47 && !rail) O[1] = hb[0] < 0.75 ? 1.04 : 1.16;
  const Ob = [
    O[0] + P[2][1] * w0 + P[2][2],
    O[1] + P[2][3],
    O[2] - P[2][1] * w0 - P[2][2],
    O[3] - H * P[3][0] - P[3][1],
  ];
  if (id === 49) Ob[2] = O[2] - 0.4;
  const G = [Math.max(O[0], Ob[0]), Math.max(O[1], Ob[1]), Math.min(O[2], Ob[2]), Math.min(O[3], Ob[3])],
    fw = P[10][3],
    Fr =
      fw > 0
        ? [Math.max(O[0], G[0] - fw), Math.max(O[1], G[1] - fw), Math.min(O[2], G[2] + fw), Math.min(O[3], G[3] + fw)]
        : O;
  let cO = rect(O),
    cF = rect(Fr),
    cG = rect(G),
    pres = 1,
    ring = 0;
  if (id === 64) pres = 0.68;
  if (kind === 2) cG = cF = 0;
  if (id === 53) {
    pres = 1 - (0.2146 * w0 * 0.5) / (O[3] - O[1]);
    ring = 0.07;
  }
  cO *= pres;
  cF *= pres;
  cG *= pres;
  const gl = mix(P[7].slice(0, 3), base, P[7][3]);
  let wall = fc,
    inn = deep ? mul(base, 0.97) : F,
    Rs = 0;
  if (curt && id !== 66) {
    Rs = hb[1] < 0.5 ? 0.42 : 0.16;
    wall = mul(hb[1] < 0.5 ? mul(gl, 0.82) : mix(gl, hexL(0xeef3f7), 0.45), 1 - Rs);
    F = mix(base, hexL(0xf4f7fa), 0.62);
    inn = F;
  }
  if (id === 62) inn = P[7].slice(0, 3);
  if (kind === 2) {
    wall = mul(base, id === 61 ? 0.8 : 1.02);
    inn = fc;
    if (id === 51) wall = mix(base, 0.8, 0.5);
  }
  const solid = deep && !(rail && id !== 62) ? 1 : 0;
  if (deep && id !== 62 && hb[1] > 0.55)
    wall = mix(
      wall,
      mix(wall, hexL(hb[1] < 0.8 ? 0xb9d3e4 : 0xd9a98a), 0.55),
      (rect([0, 0.2, W, O[1]]) * solid) / Math.max(1 - cO, 0.05),
    );
  const sill = P[9][3] > 1.5 ? 9 : 0.07,
    ln = deep ? 1 : P[9][3] > 0.5 ? 1 : 0,
    y1 = deep ? O[1] + 0.08 : O[1],
    sr = [deep ? 0 : Math.max(O[0] - sill, 0), y1 - 0.08, deep ? W : Math.min(O[2] + sill, W), y1];
  wall = wall.map((v, i) => v + ln * rect(sr) * pres * (base[i] * 0.55 + 0.93 * 0.45 - base[i]));
  wall = mul(wall, 1 - ln * 0.22 * pres * rect([sr[0], sr[1] - 0.11, sr[2], sr[1]]));
  if (!curt)
    wall = mul(
      wall,
      1 -
        0.1 * rect([0, 0, W, 0.025]) -
        (hb[2] > 0.62 && kind === 0 && !shop && id !== 60 ? 0.16 * rect([0, H - 0.2, W, H - 0.14]) : 0),
    );
  wall = wall.map((v, i) => v + ring * (base[i] * 0.45 + 0.95 * 0.55 - base[i]));
  // behind the glass
  const gs = [Math.max(Ob[2] - Ob[0], 0.05), Math.max(Ob[3] - Ob[1], 0.05)],
    N = [
      Math.max(1, Math.floor(gs[0] / (P[3][2] * (curt ? 0.75 + 0.6 * hb[2] : 1)) + 0.5)),
      P[3][3] + (id === 40 || id === 65 ? +(hb[2] >= 0.7) : 0),
    ],
    [R0, pc, pb, pw] = P[4],
    cu = 0.6 * pc,
    bl = pb * (id === 63 ? 1 : 0.5),
    pl = pc >= 0.5 ? 0.012 : 0;
  let cu3 = [0.7, 0.7, 0.7];
  if (id === 59) cu3 = mix(cu3, hexL(0xefe2c8), 0.6);
  if (id === 63) cu3 = mix(hexL(0xb8946a), hexL(0xa8937c), 0.5);
  const cv = (1 - (1 - cu) * (1 - bl)) * (curt ? 0.55 : 1);
  let ic = mix(mix(gl, mul(cu3, 0.92), cv), hexL(0x6fae66), pl),
    R = R0 * (1 - 0.65 * cv) * (1 - pl);
  const glow = [0.36, 0.28, 0.205];
  if (shop) ic = mul(glow, 0.62);
  const mk = pw * (curt ? 0.6 + 1.5 * hb[3] * hb[3] : 1),
    mn = [(mk * N[0]) / gs[0], (mk * N[1]) / gs[1]];
  let mu = 1 - (1 - Math.min(mn[0], 0.5)) * (1 - (N[1] > 1.5 ? Math.min(mn[1], 0.5) : 0));
  if (id === 63) mu *= 1 - bl;
  const gx = mix(mul(ic, 1 - R), F, mu);
  R *= 1 - mu;
  const ins = [0, 1, 2].map((i) => inn[i] * (cO - cF) + F[i] * (cF - cG) + gx[i] * cG),
    un = mul(ins, 1 / Math.max(cO, 0.01));
  let c = wall.map((v, i) => v * (1 - cO) + ins[i]),
    refl = cG * R + (1 - cO) * Rs,
    emi = shop ? mul([glow[0] * 1.05, glow[1] * 0.95, glow[2] * 0.8], 0.46 * (1 - mu) * cG) : [0, 0, 0];
  const cover = (k) => {
      const v = Math.min(k / Math.max(cO, 0.02), 1);
      refl *= 1 - v;
      emi = mul(emi, 1 - v);
    },
    over = (k, kn, u) => {
      c = c.map((v, i) => v + k * (kn[i] - u[i]));
    };
  if (P[11][3] > 0) {
    const car = id === 62,
      yt = Math.min(car ? 1.58 : id === 47 ? 2.02 : O[1] + 0.02, O[3]),
      yb = Math.max(car ? 1 : yt - 0.6, car || id === 47 ? O[1] : 0.2),
      k = 0.74 * rect([car ? 0 : 0.35, yb, car ? W : W - 0.35, Math.max(yt, yb)]) * (car ? 0.78 : P[11][3] * 0.85);
    over(k, car ? [0.335, 0.371, 0.461] : [0.77, 0.72, 0.7], un);
    cover(k);
  }
  if (P[6][3] > 0) {
    let px = P[5][2];
    const bw = P[5][3];
    if (id === 60 || id === 48) px = 1;
    const ex = id === 54 ? 0.1 : id === 41 ? 0.04 : 0,
      gr =
        id === 60
          ? [0, 0, W, H]
          : [
              Math.max(O[0] - ex, 0),
              Math.max(O[1] + P[5][0], 0),
              Math.min(O[2] + ex, W),
              P[5][1] > 0 ? Math.min(O[1] + P[5][0] + P[5][1], H) : O[3],
            ],
      has = id === 54 ? P[6][3] : rail ? 1 : 0,
      ff = Math.max(px > 0 ? bw : 0, P[6][0] > 0 ? P[6][1] : 0),
      top = deep || id === 41 || id === 58 ? rect([gr[0], gr[3] - 0.06, gr[2], gr[3]]) : 0,
      k = Math.min(1, Math.max(rect(gr) * ff, top) * has);
    const kn =
      id === 47 && hb[1] > 0.6 ? hexL(0x8a97a6) : P[8][0] >= 0 ? P[8].slice(0, 3) : curt && id !== 66 ? F : base;
    if (curt || id === 60) {
      over(k, kn, c.slice());
      refl *= 1 - k;
    } else {
      over(k, kn, un);
      cover(k);
    }
  }
  const ob = Math.round(P[11][1]),
    pr = P[11][2];
  if (ob === 1) over(rect([0, 0, 0.78, 0.56]) * pr, mul(hexL(0xeef0ee), 0.9), base);
  else if (ob === 2 && O[2] + 0.06 + Math.min(0.5, W - O[2] - 0.1) <= W - 0.02 && hb[3] <= pr)
    over(
      rect([O[2] + 0.06, O[1] - 0.03, O[2] + 0.06 + Math.min(0.5, W - O[2] - 0.1), O[3] + 0.04]),
      mul(mix(base, 0.8, 0.5), 0.95),
      base,
    );
  else if (ob === 3) {
    const k = rect([Math.max(0.36, O[0]), O[1], Math.min(1.28, O[2]), Math.min(2.1, O[3])]);
    over(k, hexL(hb[0] < 0.3 ? 0x7f9fb8 : hb[0] < 0.55 ? 0xa8685a : hb[0] < 0.8 ? 0x6f8f7c : 0xcfc3ae), inn);
    cover(k);
  }
  if (id === 45) {
    const a = 0.52 / (2 * W),
      d = 2 * a - a * a;
    c = mix(c, hexL(0xeef2f5), d);
    refl *= 1 - d;
  }
  if (id === 48) {
    const a = rect([0.07, 0.28, W, 1.2]) * 0.5;
    over(a, mul(mix(hexL(0xa9d3ec), base, 0.25), 0.62), un);
    cover(a);
    refl += a * 0.44;
  }
  if (id === 60) c = mix(c, hexL(0xc49a62), 0.13 / H);
  if (id === 50) {
    const acc = [0.558, 0.46, 0.425],
      b2 = mix(base, acc, 0.35);
    over(rect([0, O[3], W, H]), b2, base);
    const bh = Math.max(0, H - 0.22 - O[3]),
      bw = Math.min(W - 0.44, bh * 4);
    over((bw * bh * 0.66) / (W * H), [0.5, 0.45, 0.42], b2);
    const ca = rect([0.05, O[3] - 0.57, W - 0.05, O[3] + 0.04]) * 0.38;
    c = mix(c, mul(mix(acc, hexL(0xf6f3ea), 0.5), 0.94), ca);
    refl *= 1 - ca;
  }
  return c.map((v, i) => v + refl * SKY[i] + emi[i]);
}
/** Mean colour of the walls of a far box (fragment shader of src/systems/farcity.js): fac 0..7, linear. */
export function farWall(fac, hex) {
  const a = hexL(hex);
  if (!fac) return a;
  const r = [
      0,
      [0.24, 0.76, 0.28, 0.8],
      [0, 1, 0.32, 0.8],
      [0.05, 0.95, 0.1, 0.94],
      [0.1, 0.9, 0.34, 0.92],
      [0.12, 0.88, 0.58, 0.8],
      [0.28, 0.72, 0.34, 0.74],
      [0.3, 0.78, 0.06, 0.96],
    ][fac],
    w = (r[1] - r[0]) * (r[3] - r[2]),
    gl = fac === 3 || fac === 7 ? [0.295, 0.54, 0.74] : fac === 4 ? [0.3, 0.42, 0.54] : [0.24, 0.42, 0.6];
  return mix(fac === 4 ? mul(a, 1 + 0.1 * (1 - (r[3] - r[2]))) : a, gl, w * (fac === 3 ? 0.88 : 0.74));
}
/** Remembers the results of dayColor. Material and colour bytes of a vertex are 56 bits, more than a number holds exactly, so the table has two levels. */
export class DayColors {
  constructor(limit = 20000) {
    this.limit = limit;
    this.clear();
  }
  clear() {
    this.rows = new Map();
    this.n = 0;
  }
  /** M: material bytes, K: colour bytes, m: offset of the vertex in both. */
  get(M, K, m) {
    const a = M[m] * 65536 + M[m + 1] * 256 + M[m + 2],
      b = M[m + 3] * 16777216 + K[m] * 65536 + K[m + 1] * 256 + K[m + 2];
    let row = this.rows.get(a),
      c = row?.get(b);
    if (c) return c;
    if (this.n >= this.limit) {
      this.clear();
      row = undefined;
    }
    if (!row) this.rows.set(a, (row = new Map()));
    row.set(b, (c = dayColor(M[m], K[m], K[m + 1], K[m + 2], M[m + 1], M[m + 2], M[m + 3])));
    this.n++;
    return c;
  }
}
