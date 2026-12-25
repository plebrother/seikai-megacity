// Geometry kit for boats: lofted hulls, deck houses with windows, rails, masts, people. Used by boats.*.js only.
// Local frame of every vessel: bow = +z, port (left) = +x, y = 0 is the waterline, origin amidships.
// Flicker safety: a hull is ONE closed skin whose rows carry the colour bands (boot topping, waterline stripe, paint), nothing is
// painted on top of it. Things that stand on a deck have no bottom face. Hulls are open below the water, where nobody looks.
// Tint: `paint` is white with alpha 255 and takes the instance colour, everything else has alpha 254 and keeps its own.
import { M } from '../../core/matids.js';
export { M };
export const KEEP = 254,
  PI = Math.PI;
export const C = {
  white: 0xf6f4ee,
  cream: 0xf1e9d8,
  pale: 0xe2e8ec,
  grey: 0xc3ccd2,
  steel: 0x9fadb9,
  dark: 0x4f5c70,
  ink: 0x3f4a5e,
  boot: 0xb8584c,
  bootBlue: 0x4a6fa0,
  deck: 0xb7685a,
  deckGreen: 0x8fb096,
  deckGrey: 0xb3bec5,
  teak: 0xd3ae82,
  wood: 0xb98a5e,
  woodD: 0x8f6a4a,
  orange: 0xf0803c,
  red: 0xdd5244,
  yellow: 0xf2c33c,
  green: 0x57a878,
  blue: 0x3f7fd0,
  sky: 0x9cc7ea,
  navy: 0x4a5f8c,
  tyre: 0x4a5463,
  warm: 0xffd9a0,
  rope: 0xe2d8c8,
};
export const use = (mb, hex, mat = M.PLAIN, p0 = 0, p1 = 0) => mb.color(hex, KEEP).mat(mat, p0, p1);
export const paint = (mb, mat = M.PLAIN) => mb.color(0xffffff, 255).mat(mat);
export const lerp = (a, b, t) => a + (b - a) * t,
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Smooth skin through a grid of points: columns run to the right, rows upwards, both seen from outside. */
export function loft(mb, R) {
  const m = R.length,
    n = R[0].length,
    base = mb.nv;
  let far = 0;
  for (let r = 0; r < m; r++) {
    let u = 0;
    for (let c = 0; c < n; c++) {
      const p = R[r][c],
        N = [0, 0, 0];
      if (c) u += Math.hypot(p[0] - R[r][c - 1][0], p[2] - R[r][c - 1][2]);
      for (const [a, b] of [
        [c, c + 1],
        [c - 1, c],
      ]) {
        if (a < 0 || b >= n) continue;
        const q = cross(sub(R[r][b], R[r][a]), sub(R[Math.min(m - 1, r + 1)][c], R[Math.max(0, r - 1)][c])),
          l = Math.hypot(...q);
        if (l > 1e-7) for (let k = 0; k < 3; k++) N[k] += q[k] / l;
      }
      if (Math.hypot(...N) < 1e-6) N[1] = 1;
      mb.v(p[0], p[1], p[2], N[0], N[1], N[2], u, p[1]);
      far = Math.max(far, u);
    }
  }
  const same = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 1e-5;
  for (let r = 0; r < m - 1; r++)
    for (let c = 0; c < n - 1; c++) {
      const a = base + r * n + c,
        A = R[r][c],
        B = R[r][c + 1],
        D = R[r + 1][c + 1],
        E = R[r + 1][c];
      if (!same(A, B) && !same(B, D) && !same(A, D)) mb.i3(a, a + 1, a + n + 1);
      if (!same(D, E) && !same(A, E) && !same(A, D)) mb.i3(a, a + n + 1, a + n);
    }
}
/**
 * Hull. o: L, B, H (deck above the water amidships), D (skin below the water), bow / stern (rise of the deck line), bowAt (where it starts, 0..1),
 * eb, ew (length of the bow taper at deck and waterline, share of L), sb, sw (breadth of the transom at deck and waterline), ts (stern taper),
 * rake, rakeS (overhang in m), p (fullness of the bow), bw (bulwark), deck (colour), bands [[y, style], ...] from below: style colours the skin up to y,
 * the last one runs to the top. style = hex or null (instance tint).
 * Returns { half(z, y), deck(z) } to place things on it.
 */
export function hull(mb, o, lod) {
  const {
    L,
    B,
    H,
    D = 1,
    bow = 0,
    stern = 0,
    bowAt = 0.8,
    eb = 0.2,
    ew = 0.32,
    sb = 0.85,
    sw = 0.6,
    ts = 0.18,
    rake = 2,
    rakeS = 1,
    p = 2,
    bw = 0,
    deck = C.deckGrey,
    deckMat = M.PLAIN,
    bands,
  } = o;
  const V = (y) => clamp(y / H, 0, 1.25),
    z0 = (v) => -L / 2 + rakeS * (1 - Math.min(1, v)),
    z1 = (v) => L / 2 - rake * (1 - v),
    Z = (t, v) => lerp(z0(v), z1(v), t);
  const half = (t, v) => {
    const e = lerp(ew, eb, Math.min(1, v)),
      s = lerp(sw, sb, Math.min(1, v)),
      q = clamp((t - 1 + e) / e, 0, 1);
    return (
      (B / 2) *
      (q > 0 ? Math.max(0, 1 - q ** p) ** 0.8 : 1) *
      (t < ts ? s + (1 - s) * Math.sin(((t / ts) * PI) / 2) : 1)
    );
  };
  const top = (t) => H + bow * smooth(bowAt - 0.04, 1, t) + stern * smooth(0.22, 0.02, t),
    n = [9, 5, 2][lod],
    T = lod < 2 ? [0, ts / 2, ts] : [0];
  if (lod > 1 && L > 60) T.push(ts);
  for (let i = 0; i <= n; i++) T.push(1 - ew + ew * (1 - (1 - i / n) ** 1.35));
  if (lod < 2 && bow && bowAt < 1 - ew) T.push(bowAt - 0.04, bowAt);
  T.sort((a, b) => a - b);
  const S = T.filter((t, i) => !i || t - T[i - 1] > 0.004);
  const ring = (f) => {
    const a = S.map((t) => {
      const y = f(t),
        v = V(y);
      return [-half(t, v), y, Z(t, v)];
    });
    return [
      ...a,
      ...a
        .slice(0, -1)
        .reverse()
        .map((q) => [-q[0], q[1], q[2]]),
    ];
  };
  let lo = () => -D;
  const Bd = lod > 1 ? bands.slice(-1) : bands;
  Bd.forEach(([y, style], i) => {
    const last = i === Bd.length - 1,
      hi = last ? (t) => top(t) + bw : () => y,
      l0 = lo;
    if (style === null) paint(mb);
    else use(mb, style);
    if (last && lod > 1) lo = () => -D;
    const rows = [l0];
    if (last && lod === 0)
      rows.push(
        (t) => lerp(l0(t), hi(t), 0.36),
        (t) => lerp(l0(t), hi(t), 0.7),
      );
    rows.push(hi);
    const R = rows.map(ring);
    loft(mb, R);
    for (let r = 0; r < R.length - 1; r++) {
      const a = R[r],
        b = R[r + 1],
        k = a.length - 1;
      if (Math.abs(a[k][0]) > 0.01) mb.quad(a[k], a[0], b[0], b[k]);
    } // transom
    lo = hi;
  });
  // deck, with the inside of the bulwark on lod 0
  const th = Math.min(0.25, B * 0.02),
    up = lod ? bw : 0,
    inner = bw && !lod,
    dk = S.map((t) => {
      const y = top(t) + up,
        v = V(y),
        h = Math.max(0, half(t, v) - (inner ? th : 0));
      return [h, y, Z(t, v) - (inner ? th * (t > 0.99 ? 3 : t < 0.01 ? -1 : 0) : 0)];
    });
  use(mb, deck, deckMat);
  for (let i = 0; i < dk.length - 1; i++) {
    const a = dk[i],
      b = dk[i + 1];
    if (b[0] < 0.01) mb.tri([0, b[1], b[2]], [a[0], a[1], a[2]], [-a[0], a[1], a[2]]);
    else mb.quad([-b[0], b[1], b[2]], [b[0], b[1], b[2]], [a[0], a[1], a[2]], [-a[0], a[1], a[2]]);
  }
  if (inner) {
    const f = Bd.at(-1)[1];
    if (f === null) paint(mb);
    else use(mb, f);
    const lw = [...dk.map((q) => [-q[0], q[1], q[2]]), ...dk.slice(0, -1).reverse()],
      hi = lw.map((q, i) => {
        const t = S[i < S.length ? i : 2 * S.length - 2 - i],
          y = top(t) + bw;
        return [q[0], y, q[2]];
      }),
      out = ring((t) => top(t) + bw);
    loft(mb, [lw.slice().reverse(), hi.slice().reverse()]);
    const k = lw.length - 1;
    mb.quad(lw[0], lw[k], hi[k], hi[0]);
    for (let i = 0; i < k; i++) {
      const a = out[i],
        b = out[i + 1];
      if (Math.hypot(a[0] - b[0], a[2] - b[2]) > 1e-4) mb.quad(a, b, hi[i + 1], hi[i]);
    }
    mb.quad(out[k], out[0], hi[0], hi[k]);
  }
  const tOf = (z, v) => clamp((z - z0(v)) / (z1(v) - z0(v)), 0, 1);
  return { half: (z, y) => half(tOf(z, V(y)), V(y)), deck: (z) => top(tOf(z, 1)) + up, H, L, B };
}
/** Skin over arched cross sections: Z ascending, prof(z) = [half breadth, height] above y0. pw: 1 = ellipse, smaller = boxier. */
export function arch(mb, Z, prof, y0, seg, pw = 1) {
  const col = (z) => {
    const [w, h] = prof(z),
      o = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * PI,
        c = Math.cos(a),
        s = Math.sin(a);
      o.push([Math.sign(c) * Math.abs(c) ** pw * w, y0 + s ** pw * h, z]);
    }
    return o;
  };
  const cs = Z.map(col),
    n = cs.length; // columns must run to the right seen from outside while rows go up: on the port side that is from bow to stern
  const rows = [];
  for (let i = 0; i <= seg; i++) rows.push(cs.map((_, k) => cs[n - 1 - k][i]));
  loft(mb, rows);
}
/** Ends of an arch: half disc facing forward (s = 1) or aft (s = -1). */
export function archEnd(mb, z, w, h, y0, seg, s, pw = 1) {
  const P = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * PI,
      c = Math.cos(a),
      q = Math.sin(a);
    P.push([Math.sign(c) * Math.abs(c) ** pw * w, y0 + q ** pw * h, z]);
  }
  for (let i = 0; i < seg; i++) {
    const m = [0, y0, z];
    if (s > 0) mb.tri(m, P[i], P[i + 1]);
    else mb.tri(m, P[i + 1], P[i]);
  }
}
/** Deck house: windows all round (or per side) and a slab roof that overhangs. */
export function house(
  mb,
  x0,
  z0,
  x1,
  z1,
  y0,
  y1,
  { mat = M.WIN_SMALL, bay = 3, fh = 2.8, hex = C.white, roof = C.pale, over = 0.15, th = 0.12, tint = false } = {},
  lod = 0,
) {
  if (tint) paint(mb);
  else use(mb, hex);
  if (lod > 1) {
    mb.box(x0, y0, z0, x1, y1, z1, 'xXzZ');
    use(mb, roof).box(x0, y1, z0, x1, y1, z1, 'Y');
    return;
  }
  mb.facadeBox(x0, z0, x1, z1, y0, y1, mat, bay, fh);
  use(mb, roof);
  if (lod || !over) mb.box(x0, y1, z0, x1, y1, z1, 'Y');
  else mb.box(x0 - over, y1, z0 - over, x1 + over, y1 + th, z1 + over, 'xXyYzZ');
}
/** Railing along points [x, y, z]: hand rail, one middle bar, posts. */
export function railing(mb, P, { h = 1, step = 2.2, hex = C.white, bars = 1, t = 0.05 } = {}, lod = 0) {
  if (lod) return;
  use(mb, hex);
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1],
      b = P[i],
      L = Math.hypot(b[0] - a[0], b[2] - a[2]),
      n = Math.max(1, Math.round(L / step));
    mb.beam([a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]], t, t, false);
    for (let k = 1; k <= bars; k++) {
      const y = (h * k) / (bars + 1);
      mb.beam([a[0], a[1] + y, a[2]], [b[0], b[1] + y, b[2]], t * 0.6, t * 0.6, false);
    }
    for (let k = i > 1 ? 1 : 0; k <= n; k++) {
      const u = k / n;
      mb.cbox(lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u), t, h - t / 2, t, 'xXzZ');
    }
  }
}
export const pole = (mb, x, y, z, h, r, hex = C.white, seg = 6) => use(mb, hex).cyl(x, y, z, r, h, seg, { cap: false });
/** Mast with yard, radar and lamp. */
export function mast(mb, x, y, z, h, s, lod, hex = C.white) {
  if (lod > 1) return;
  if (lod) {
    use(mb, hex).cbox(x, y, z, 0.22 * s, h, 0.22 * s, 'xXzZ');
    return;
  }
  use(mb, hex).cyl(x, y, z, 0.13 * s, h, 6, { r1: 0.07 * s });
  mb.cbox(x, y + h * 0.72, z, 2 * s, 0.1 * s, 0.1 * s, 'xXyYzZ');
  mb.cbox(x, y + h * 0.42, z + 0.42 * s, 0.7 * s, 0.1 * s, 0.7 * s, 'xXyYzZ');
  use(mb, C.grey).cbox(x, y + h * 0.42 + 0.1 * s, z + 0.42 * s, 0.3 * s, 0.22 * s, 0.3 * s);
  use(mb, C.white).cbox(x, y + h * 0.42 + 0.34 * s, z + 0.42 * s, 1.5 * s, 0.14 * s, 0.16 * s, 'xXyYzZ');
}
/** Little figure, standing or sitting (feet or seat at y). */
export function person(mb, x, y, z, yaw, hex, sit = false) {
  mb.push().translate(x, y, z).rotateY(yaw);
  if (sit) use(mb, C.navy).cbox(0, 0, 0.2, 0.34, 0.16, 0.42);
  else use(mb, C.navy).cbox(0, 0, 0, 0.3, 0.8, 0.2, 'xXzZ');
  const b = sit ? 0.02 : 0.8;
  use(mb, hex).cbox(0, b, 0, 0.42, 0.56, 0.24);
  use(mb, 0xf2cba8).cyl(0, b + 0.6, 0, 0.11, 0.24, 6, { capBottom: true, cap: false });
  use(mb, 0x5a4a48).cyl(0, b + 0.78, -0.02, 0.14, 0.12, 6, { r1: 0.08 });
  mb.pop();
}
/** Orange and white life ring on a wall facing `yaw`, centre at x, y, z. */
export function lifeRing(mb, x, y, z, yaw, r = 0.36) {
  mb.push().translate(x, y, z).rotateY(yaw);
  for (let i = 0; i < 8; i++) {
    const a = (i * PI) / 4,
      b = a + PI / 4,
      q = r * 0.55,
      P = (t, k, w) => [Math.cos(t) * k, Math.sin(t) * k, w];
    use(mb, i % 2 ? C.white : C.orange);
    mb.quad(P(a, q, 0.09), P(a, r, 0.09), P(b, r, 0.09), P(b, q, 0.09));
    mb.quad(P(a, r, 0.09), P(a, r, 0), P(b, r, 0), P(b, r, 0.09));
  }
  mb.pop();
}
/** Covered lifeboat hanging along the side. */
export function lifeboat(mb, x, y, z, L, lod, hex = C.orange) {
  const w = L * 0.17,
    prof = (u) => {
      const q = 1 - Math.abs(u) ** 2.6;
      return Math.max(0.02, q);
    },
    n = lod ? 2 : 4,
    Z = [];
  for (let i = -n; i <= n; i++) Z.push(((i / n) * L) / 2);
  mb.push().translate(x, y, z);
  use(mb, hex);
  arch(mb, Z, (q) => [w * prof((2 * q) / L), w * 0.95 * prof((2 * q) / L) ** 0.6], 0, lod ? 3 : 6);
  use(mb, C.white);
  const R = [-0.8, 0].map((v) => {
    const k = v ? 0.45 : 1,
      a = Z.map((q) => [-w * k * prof((2 * q) / L), v * w, q * (v ? 0.9 : 1)]);
    return [
      ...a,
      ...a
        .slice()
        .reverse()
        .map((p) => [-p[0], p[1], p[2]]),
    ];
  });
  loft(mb, R);
  mb.pop();
}
/** Funnel with a coloured band. f: colour of the band (null = tint). */
export function funnel(mb, x, y, z, w, d, h, { hex = C.white, band = null, rake = 0.12 } = {}, lod = 0) {
  const seg = lod ? 6 : 14,
    ring = (k) => {
      const o = [];
      for (let i = 0; i <= seg; i++) {
        const a = PI / 2 + (i / seg) * 2 * PI,
          s = 1 - 0.12 * k;
        o.push([x + ((Math.cos(a) * w) / 2) * s, y + h * k, z - ((Math.sin(a) * d) / 2) * s - rake * h * k]);
      }
      return o;
    };
  const seq =
    lod > 1
      ? [[0, 1, band]]
      : [
          [0, 0.45, hex],
          [0.45, 0.8, band],
          [0.8, 1, C.ink],
        ];
  for (const [a, b, c] of seq) {
    if (c === null) paint(mb);
    else use(mb, c);
    loft(mb, [ring(a), ring(b)]);
  }
  use(mb, C.dark);
  const R = ring(1);
  for (let i = 0; i < seg; i++) mb.tri([x, y + h, z - rake * h], R[i], R[i + 1]);
}
/** Deck crane: pedestal, cab, jib resting towards `yaw`. */
export function deckCrane(mb, x, y, z, h, jib, yaw, hex, lod) {
  mb.push().translate(x, y, z).rotateY(yaw);
  use(mb, hex);
  if (lod) {
    mb.cbox(0, 0, 0, 2.2, h, 2.2, 'xXYzZ');
    mb.beam([0, h * 0.8, 1], [0, h * 0.95, jib], 0.9, 0.9);
    mb.pop();
    return;
  }
  mb.cyl(0, 0, 0, 1.3, h * 0.72, 12, { cap: false });
  mb.cbox(0, h * 0.72, -0.4, 3.4, h * 0.28, 4, 'xXyYzZ');
  use(mb, C.sky, M.GLASS).cbox(1.2, h * 0.76, 1.85, 1.3, h * 0.12, 0.5, 'xXyYZ');
  use(mb, hex);
  for (const s of [-1, 1]) mb.beam([s * 1.1, h * 0.8, 1.6], [s * 0.4, h * 0.95, jib], 0.45, 0.8);
  for (let i = 1; i < 6; i++) {
    const k = i / 6,
      q = lerp(1.1, 0.4, k);
    mb.beam(
      [-q + 0.2, lerp(h * 0.8, h * 0.95, k), lerp(1.6, jib, k)],
      [q - 0.2, lerp(h * 0.8, h * 0.95, k), lerp(1.6, jib, k)],
      0.24,
      0.3,
      false,
    );
  }
  use(mb, C.dark).beam([0, h, -1], [0, h * 0.95 + 0.4, jib - 0.3], 0.1, 0.1, false);
  mb.cbox(0, h * 0.95 - 3, jib, 0.7, 1.4, 0.7, 'xXyYzZ').cbox(0, h * 0.95 - 1.6, jib, 0.08, 1.3, 0.08, 'xXzZ');
  mb.pop();
}
/** Row of tyres or cylinders as fenders on a vertical side at x (outside = sign of x). */
export function fenders(mb, x, y, Z, r = 0.42, hex = C.tyre) {
  const s = Math.sign(x);
  for (const z of Z) {
    mb.push()
      .translate(x, y, z)
      .rotateZ((-s * PI) / 2);
    use(mb, hex).cyl(0, 0, 0, r, 0.24, 8);
    mb.pop();
  }
}
/** Lamp that shines at night only. */
export const lamp = (mb, x, y, z, s = 0.25, hex = 0xfff0d0) =>
  use(mb, hex, M.EMISSIVE).cbox(x, y, z, s, s, s, 'xXyYzZ');
/** Windows as real panes on a vertical wall x = const (outside = sign of nx) or z = const. */
export function pane(mb, axis, at, a0, a1, y0, y1, s, hex = C.sky, mat = M.GLASS) {
  use(mb, hex, mat);
  const d = 0.04 * s;
  if (axis === 'x') mb.box(at, y0, a0, at + d, y1, a1, s > 0 ? 'XyYzZ' : 'xyYzZ');
  else mb.box(a0, y0, at, a1, y1, at + d, s > 0 ? 'xXyYZ' : 'xXyYz');
}
