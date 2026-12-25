// Geometry kit for rolling stock (trains.js). A car stands at the origin on the rail top, +z is its front, +x its left side.
// Walls are cut: windows are recessed panes, doors are openings with sliding leaves in front of a bright inner box, so no two
// surfaces ever lie on each other. On lod 1 windows are flush panes between wall pieces (also cut, never overlapping).
// The third material byte (p1) marks parts that src/systems/trains.js animates per car; any other material ignores it:
export const FLAG = { HEAD: 1, TAIL: 2, HEAD_R: 3, TAIL_R: 4, WINDOW: 5, SIGN: 6, DOOR: 10, DOOR_GLASS: 14 }; // *_R: lamps of the rear end; DOOR + 0 left/+z 1 left/-z 2 right/+z 3 right/-z
import { M } from '../../core/matids.js';

export const C = {
  dark: 0x4a5566,
  darker: 0x414c5e,
  under: 0x66717f,
  under2: 0x7b8794,
  frame: 0x596576,
  wheel: 0x7d8793,
  roof: 0xc6cfd6,
  ac: 0xd9dfe4,
  grille: 0x78848f,
  glass: 0x6f9cc4,
  glassDark: 0x4a6a92,
  steel: 0xd6dde3,
  white: 0xf5f5f1,
  ivory: 0xf2e8d2,
  inner: 0xf2e6cd,
  seal: 0x6a778b,
  copper: 0xb98a5e,
  bellows: 0x5b6573,
  gold: 0xd8b25a,
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  unit = (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
export const lerp = (a, b, t) => a + (b - a) * t,
  clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)),
  ss = (t) => {
    t = clamp(t);
    return t * t * (3 - 2 * t);
  };
/** Quad that faces towards N whatever the point order is. */
export function face(mb, a, b, c, d, N) {
  const n = cross(sub(c, a), sub(d, b));
  if (dot(n, N) < 0) mb.quad(a, d, c, b);
  else mb.quad(a, b, c, d);
}
/** Flat strip between two polylines A and B that run side by side, facing towards N. Neighbouring strips that list the same points share every
 *  vertex: no hairline can open between them. */
export function strip(mb, A, B, N) {
  const O = A[0],
    e = sub(A[A.length - 1], O),
    l = dot(e, e) || 1,
    t = (p) => dot(sub(p, O), e) / l,
    turn = dot(cross(e, sub(B[0], O)), N) < 0,
    put = (a, b, c) => (turn ? mb.tri(a, c, b) : mb.tri(a, b, c));
  if (A.length === 2 && B.length === 2) {
    if (turn) mb.quad(A[0], B[0], B[1], A[1]);
    else mb.quad(A[0], A[1], B[1], B[0]);
    return;
  }
  for (let i = 0, j = 0; i < A.length - 1 || j < B.length - 1;)
    if (j === B.length - 1 || (i < A.length - 1 && t(A[i + 1]) <= t(B[j + 1]))) {
      put(A[i], A[i + 1], B[j]);
      i++;
    } else {
      put(A[i], B[j + 1], B[j]);
      j++;
    }
}
/** Paint: [hex, material, p0, p1] or a plain colour. */
export const dip = (mb, p) =>
  typeof p === 'number' ? mb.use(p, M.PLAIN) : mb.use(p[0], p[1] ?? M.PLAIN, p[2] || 0, p[3] || 0);
export const pane = (hex = C.glass) => [hex, M.GLASS, 0, FLAG.WINDOW];

/** Surface through the points P[k][i]. paint(k, i) -> paint or null. Normals point away from `axis(k, i)` and are smooth below the crease angle. */
export function skin(mb, P, paint, axis, crease = 40) {
  const K = P.length - 1,
    I = P[0].length - 1,
    lim = Math.cos((crease * Math.PI) / 180),
    F = [],
    U = [];
  for (let k = 0; k < K; k++) {
    F.push([]);
    U.push([]);
    for (let i = 0; i < I; i++) {
      let n = cross(sub(P[k + 1][i + 1], P[k][i]), sub(P[k + 1][i], P[k][i + 1]));
      const m = [0, 1, 2].map((d) => (P[k][i][d] + P[k + 1][i][d] + P[k][i + 1][d] + P[k + 1][i + 1][d]) / 4);
      if (dot(n, sub(m, axis(k, i))) < 0) n = n.map((v) => -v);
      F[k].push(n);
      U[k].push(unit(n));
    }
  }
  const at = (k, i, u) => {
    let s = [0, 0, 0];
    for (const [a, b] of [
      [k - 1, i - 1],
      [k - 1, i],
      [k, i - 1],
      [k, i],
    ])
      if (a >= 0 && b >= 0 && a < K && b < I && dot(U[a][b], u) > lim)
        s = [s[0] + F[a][b][0], s[1] + F[a][b][1], s[2] + F[a][b][2]];
    return s;
  };
  for (let k = 0; k < K; k++)
    for (let i = 0; i < I; i++) {
      const p = paint(k, i);
      if (p === null || p === undefined) continue;
      const u = U[k][i];
      if (Math.hypot(...F[k][i]) < 1e-6) continue;
      dip(mb, p);
      const c = [
          [k, i],
          [k, i + 1],
          [k + 1, i + 1],
          [k + 1, i],
        ],
        q = c.map(([a, b]) => P[a][b]),
        id = c.map(([a, b], j) => {
          const n = at(a, b, u);
          return mb.v(q[j][0], q[j][1], q[j][2], n[0], n[1], n[2], q[j][0] + q[j][2], q[j][1]);
        });
      const t = (x, y, z) => {
        const n = cross(sub(q[y], q[x]), sub(q[z], q[x]));
        if (Math.hypot(...n) < 1e-7) return;
        if (dot(n, u) > 0) mb.i3(id[x], id[y], id[z]);
        else mb.i3(id[x], id[z], id[y]);
      };
      t(0, 1, 2);
      t(0, 2, 3);
    }
}

// --------------------------------------------------------------------------------------------- body
export const U0 = [-1, -0.955, -0.84, -0.64, -0.36, 0, 0.36, 0.64, 0.84, 0.955, 1],
  U1 = [-1, -0.8, 0, 0.8, 1];
/** Cross-section: half width at height y and roof height at u = x / half width of the eave. */
export function profile({
  hw = 1.45,
  y0 = 0.92,
  belt = 2.05,
  eave = 3.05,
  roof = 3.68,
  tilt = 0.07,
  tuck = 0.06,
  round = 2.3,
} = {}) {
  const x = (y) =>
    y < 1.25
      ? hw - tuck * (1 - clamp((y - y0) / (1.25 - y0))) ** 2
      : y > belt
        ? hw - tilt * clamp((y - belt) / (eave - belt)) ** 1.6
        : hw;
  return { hw, y0, belt, eave, roof, x, top: (u) => eave + (roof - eave) * (1 - Math.abs(u) ** round) ** (1 / round) };
}
/** Evenly spaced doors; returns wall columns [{ z0, z1, t: 'd' | 'g' }] between a and b. o: { doors:[z...], dw, win(gap, z0, z1) -> [[z0, z1]...] } */
export function columns(a, b, { doors = [], dw = 1.3, pier = 0.32, mull = 0.14, unit: un = 1.7, skip = 0.55 } = {}) {
  const c = doors.map((z) => ({ z0: z - dw / 2, z1: z + dw / 2, t: 'd' })).sort((p, q) => p.z0 - q.z0),
    cuts = [a, ...c.flatMap((d) => [d.z0, d.z1]), b];
  for (let i = 0; i < cuts.length; i += 2) {
    const s = cuts[i] + (i ? pier : skip),
      e = cuts[i + 1] - (i < cuts.length - 2 ? pier : skip),
      L = e - s;
    if (L < 0.5) continue;
    const n = Math.max(1, Math.round(L / un)),
      w = (L - mull * (n - 1)) / n;
    for (let k = 0; k < n; k++) c.push({ z0: s + k * (w + mull), z1: s + k * (w + mull) + w, t: 'g', g: i });
  }
  return c.sort((p, q) => p.z0 - q.z0);
}
/**
 * Car body between z = a and b. s: { pr: profile, cols, bands: [[top y, hex]...] from below, win: [[y0, y1, cols?]...], floor, dtop: door top,
 * door: paint hex, leaf: 1 single leaf, roof: hex, cant: hex above the windows from the last band, glass, right / left: columns of one side, U / U1: roof points of the front }
 */
export function body(mb, s, a, b, lod) {
  const { pr } = s,
    y0 = pr.y0,
    ev = pr.eave,
    floor = s.floor ?? 1.1,
    dt = s.dtop ?? 2.92,
    wins = s.win,
    R = s.recess ?? 0.035;
  const bands = lod
      ? s.bands.filter((q, i) => i === s.bands.length - 1 || q[0] - (s.bands[i - 1]?.[0] ?? y0) > 0.13)
      : s.bands,
    hex = (y) => (bands.find((q) => y < q[0]) || bands[bands.length - 1])[1],
    ys = [
      ...new Set([
        y0,
        ev,
        ...(lod ? [] : [floor, dt, ...(ev > pr.belt + 0.5 ? [(pr.belt + ev) / 2] : [])]),
        ...wins.flatMap((w) => [w[0], w[1]]),
        ...bands.map((q) => q[0]),
      ]),
    ]
      .filter((y) => y >= y0 && y <= ev)
      .sort((p, q) => p - q),
    own = (y) => s.door !== undefined && s.door !== hex(y);
  s.rows = ys;
  for (const sg of [1, -1]) {
    const cols = (sg > 0 ? s.left : s.right) || s.cols,
      doors = cols.filter((c) => c.t === 'd'),
      X = (y, d = 0) => sg * (pr.x(y) - d),
      quad = (z0, z1, ya, yb, d = 0) =>
        face(mb, [X(ya, d), ya, z1], [X(ya, d), ya, z0], [X(yb, d), yb, z0], [X(yb, d), yb, z1], [sg, 0, 0]);
    const rows = [];
    for (let j = 1; j < ys.length; j++) {
      const ya = ys[j - 1],
        yb = ys[j],
        ym = (ya + yb) / 2,
        w = wins.find((q) => ym > q[0] && ym < q[1]),
        cut = [];
      if (yb - ya < 1e-3) continue;
      const inDoor = ym > floor && ym < dt;
      if (inDoor && !lod) cut.push(...doors);
      if (w) {
        const gl = (w[2] || cols).filter((c) => c.t === 'g');
        if (lod) {
          for (const c of gl) {
            const p = cut[cut.length - 1];
            if (p && c.z0 - p.z1 < 0.45) p.z1 = c.z1;
            else cut.push({ ...c });
          }
          if (own(ym) && inDoor) cut.push(...doors);
        } else cut.push(...gl);
      } else if (lod && inDoor && own(ym)) cut.push(...doors);
      cut.sort((p, q) => p.z0 - q.z0);
      const wall = [];
      let z = a;
      for (const c of cut) {
        if (c.z0 > z + 0.01) wall.push([z, c.z0]);
        z = Math.max(z, c.z1);
      }
      if (b > z + 0.01) wall.push([z, b]);
      rows.push({
        ya,
        yb,
        hex: hex(ym),
        wall,
        Z: [...new Set([...wall.flat(), ...cut.flatMap((c) => [c.z0, c.z1])])].sort((p, q) => p - q),
      });
      if (lod)
        for (const c of cut) {
          dip(mb, c.t === 'g' ? pane(s.glass) : s.door);
          quad(c.z0, c.z1, ya, yb);
        }
    }
    rows.forEach((r, j) => {
      const edge = (y, o, p, q) =>
        [p, ...(lod || !o ? [] : o.Z.filter((z) => z > p + 1e-4 && z < q - 1e-4)), q].map((z) => [X(y), y, z]);
      dip(mb, r.hex);
      for (const [p, q] of r.wall) strip(mb, edge(r.ya, rows[j - 1], p, q), edge(r.yb, rows[j + 1], p, q), [sg, 0, 0]);
    });
    if (lod) continue;
    const reveal = (c, ya, yb, d, sill = true) => {
      const xa = X(ya),
        xb = X(yb),
        ia = X(ya, d),
        ib = X(yb, d),
        Y = ys.filter((y) => y >= ya && y <= yb),
        out = (z) => Y.map((y) => [X(y), y, z]),
        inn = (z) => [
          [ia, ya, z],
          [ib, yb, z],
        ];
      strip(mb, out(c.z0), inn(c.z0), [0, 0, 1]);
      strip(mb, out(c.z1), inn(c.z1), [0, 0, -1]);
      face(mb, [xb, yb, c.z0], [ib, yb, c.z0], [ib, yb, c.z1], [xb, yb, c.z1], [0, -1, 0]);
      if (sill) face(mb, [xa, ya, c.z0], [ia, ya, c.z0], [ia, ya, c.z1], [xa, ya, c.z1], [0, 1, 0]);
    };
    for (const w of wins)
      for (const c of (w[2] || cols).filter((q) => q.t === 'g')) {
        dip(mb, s.seal ?? C.seal);
        reveal(c, w[0], w[1], R);
        dip(mb, pane(s.glass));
        quad(c.z0, c.z1, w[0], w[1], R);
      }
    const D = 0.34,
      g0 = s.dglass?.[0] ?? wins[0][0] - 0.05,
      g1 = s.dglass?.[1] ?? wins[0][1];
    for (const c of doors) {
      // opening, leaves behind the skin and the window panes, glass standing 26 mm in front of the leaf; p0 = travel in cm
      dip(mb, C.steel);
      reveal(c, floor, dt, D);
      const lv = s.leaf
        ? [[c.z0, c.z1, sg > 0 ? 1 : 0]]
        : [
            [c.z0, (c.z0 + c.z1) / 2, 1],
            [(c.z0 + c.z1) / 2, c.z1, 0],
          ];
      for (const [z0, z1, dir] of lv) {
        const f = (sg > 0 ? 0 : 2) + dir,
          wide = z1 - z0,
          go = Math.round(wide * 94);
        dip(mb, [s.door ?? C.steel, M.PLAIN, go, FLAG.DOOR + f]);
        quad(z0, z1, floor, g0, 0.088);
        quad(z0, z1, g0, dt, 0.088);
        dip(mb, [s.glass ?? C.glass, M.GLASS, go, FLAG.DOOR_GLASS + f]);
        quad(z0 + wide * 0.16, z1 - wide * 0.16, g0, g1, 0.062);
        if (s.dband !== undefined) {
          dip(mb, [s.dband, M.PLAIN, go, FLAG.DOOR + f]);
          quad(z0, z1, g0 - 0.42, g0 - 0.22, 0.062);
        }
      }
    }
  }
  // roof, underside, inner box seen through open doors (far away: a lining in the colours of the wall, so that a seam between wall pieces never flashes)
  const U = lod ? s.U1 || U1 : s.U || U0,
    h = pr.x(ev),
    arc = (z) => U.map((u) => [h * u, pr.top(u), z]);
  skin(
    mb,
    [arc(a), arc(b)],
    (k, i) => (s.shoulder !== undefined && !lod && (i < 1 || i > U.length - 3) ? s.shoulder : (s.roof ?? C.roof)),
    () => [0, y0, (a + b) / 2],
    60,
  );
  dip(mb, C.under);
  face(mb, [-pr.x(y0), y0, a], [pr.x(y0), y0, a], [pr.x(y0), y0, b], [-pr.x(y0), y0, b], [0, -1, 0]);
  const q = lod ? 0.12 : 0.37;
  if (lod) {
    const L = [];
    let y = y0;
    for (const [top, c] of bands) {
      const t = Math.min(top, ev),
        l = L[L.length - 1];
      if (t - y < 0.3) continue;
      if (l?.[2] === c) l[1] = t;
      else L.push([y, t, c]);
      y = t;
    }
    for (const [p, t, c] of L) {
      dip(mb, c);
      const w = Math.min(pr.x(p), pr.x(t)) - q;
      mb.box(-w, p, a + 0.1, w, t, b - 0.1, 'xX');
    }
  } else {
    dip(mb, [C.inner, M.PLAIN, 0, FLAG.WINDOW]);
    mb.box(-pr.hw + q, floor, a + 0.1, pr.hw - q, dt + 0.02, b - 0.1, 'xX');
  }
}
/** Flat end wall at z (dir +1 or -1) with gangway bellows reaching half the gap between two cars. */
export function endWall(
  mb,
  s,
  z,
  dir,
  lod,
  { bellows = 0.22, hex = s.end ?? s.bands[s.bands.length - 1][1], gw = 0.62 } = {},
) {
  const { pr } = s,
    U = lod ? s.U1 || U1 : s.U || U0,
    ys = lod ? [pr.y0, pr.eave] : [pr.y0, 1.25, pr.belt, pr.eave],
    P = [
      ...ys.map((y) => [-pr.x(y), y]),
      ...U.slice(1).map((u) => [pr.x(pr.eave) * u, pr.top(u)]),
      ...ys
        .slice(0, -1)
        .reverse()
        .map((y) => [pr.x(y), y]),
    ];
  dip(mb, hex);
  const b = mb.nv;
  mb.v(0, 2, z, 0, 0, dir);
  for (const p of P) mb.v(p[0], p[1], z, 0, 0, dir, p[0], p[1]);
  for (let i = 0; i < P.length; i++) {
    const j = (i + 1) % P.length;
    if (dir > 0) mb.i3(b, b + 1 + j, b + 1 + i);
    else mb.i3(b, b + 1 + i, b + 1 + j);
  }
  if (bellows) {
    dip(mb, C.bellows);
    mb.box(-gw, (s.floor ?? 1.1) - 0.1, z, gw, (s.floor ?? 1.1) + 2.0, z + dir * bellows, lod ? 'xXY' : 'xXYy');
  }
}
/**
 * Front of a car from the body end at z = zc forward. f: { ys: heights of the rows, z(u, y) distance in front of zc, w(y) width factor of the front
 * edge, paint(u, y) -> paint, cheek: paint(y), crown: paint, crease }. The top row follows the roof arc.
 */
export function front(mb, s, zc, f, lod) {
  const { pr } = s,
    U = lod ? f.U1 || U1 : f.U || U0,
    w = f.w || (() => 0.94),
    ys = lod ? f.ys1 || [pr.y0, f.sill ?? 1.95, pr.eave] : f.ys,
    h = pr.x(pr.eave),
    drop = f.drop ?? 0.06;
  const G = ys.map((y) => U.map((u) => [pr.x(y) * u * w(y), y, zc + f.z(u, y)]));
  const topY = (u) => lerp(pr.eave, pr.top(u) - drop, 0.985);
  G.push(U.map((u) => [h * u * w(pr.roof), topY(u), zc + f.z(u, topY(u))]));
  skin(
    mb,
    G,
    (k, i) => {
      const um = (U[i] + U[i + 1]) / 2,
        ym = k < ys.length - 1 ? (ys[k] + ys[k + 1]) / 2 : (pr.eave + pr.roof) / 2;
      return f.paint(um, ym, k);
    },
    () => [0, 2, zc - 3],
    f.crease ?? 32,
  );
  const all = lod ? ys : [...new Set([...ys, ...s.rows])].sort((a, b) => a - b),
    on = (R, y, val) => {
      let i = 1;
      while (i < R.length - 1 && R[i] < y) i++;
      const t = clamp((y - R[i - 1]) / (R[i] - R[i - 1]));
      return val(i - 1, 1 - t) + val(i, t);
    }; // both edges follow the polylines of wall and front, so no hairline opens
  for (const e of [0, U.length - 1])
    skin(
      mb,
      all.map((y) => [
        [(e ? 1 : -1) * on(s.rows, y, (i, t) => pr.x(s.rows[i]) * t), y, zc],
        [0, 1, 2].map((d) => (d === 1 ? y : on(ys, y, (i, t) => G[i][e][d] * t))),
      ]),
      (k) => f.cheek((all[k] + all[k + 1]) / 2),
      () => [0, 2, zc - 1],
      20,
    );
  skin(
    mb,
    [U.map((u) => [h * u, pr.top(u), zc]), G[G.length - 1]],
    () => f.crown,
    () => [0, 1.5, zc],
    30,
  );
  if (!lod) dip(mb, C.under);
  const B = G[0];
  if (!lod)
    for (let i = 0; i < U.length - 1; i++)
      face(mb, [pr.x(pr.y0) * U[i], pr.y0, zc], [pr.x(pr.y0) * U[i + 1], pr.y0, zc], B[i + 1], B[i], [0, -1, 0]);
  return { lod, at: (u, y) => [pr.x(y) * u * w(y), y, zc + f.z(u, y)] };
}
/** Small block standing on a front at (u, y), leaning with it: lamps, blinds, plates, pillars. `out` metres proud; far away only its face is left. */
export function onFront(mb, F, u, y, w, h, paint, out = 0.05, deep = 0.12) {
  const p = F.at(u, y),
    a = y - h / 2,
    b = y + h / 2,
    za = F.at(u, a)[2],
    zb = F.at(u, b)[2],
    o = (F.lod ? Math.max(out, 0.11) : out) + Math.max(0, p[2] - (za + zb) / 2),
    x0 = p[0] - w / 2,
    x1 = p[0] + w / 2,
    q = (x, v) => [x, v, (v === a ? za : zb) + o],
    r = (x, v) => [x, v, (v === a ? za : zb) - deep];
  dip(mb, paint);
  mb.quad(q(x0, a), q(x1, a), q(x1, b), q(x0, b));
  if (F.lod) return;
  mb.quad(q(x1, a), r(x1, a), r(x1, b), q(x1, b));
  mb.quad(r(x0, a), q(x0, a), q(x0, b), r(x0, b));
  mb.quad(q(x0, b), q(x1, b), r(x1, b), r(x0, b));
  mb.quad(r(x0, a), r(x1, a), q(x1, a), q(x0, a));
}
export const LAMP = [0xfff3da, M.EMISSIVE, 200, FLAG.HEAD],
  TAIL = [0xf0382c, M.EMISSIVE, 200, FLAG.TAIL],
  BLIND = [0xffb84a, M.EMISSIVE, 150, FLAG.SIGN],
  BLINDW = [0xfff6e2, M.EMISSIVE, 130, FLAG.SIGN];

// --------------------------------------------------------------------------------------------- below the floor and on the roof
/** Wheel with a visible outer disc, axis along x. */
function wheel(mb, x, z, r, seg) {
  mb.push()
    .translate(x, r, z)
    .rotateZ(x > 0 ? -Math.PI / 2 : Math.PI / 2);
  dip(mb, C.wheel);
  mb.cyl(0, 0, 0, r, 0.12, seg, { r1: r - 0.03 });
  dip(mb, C.dark);
  mb.cyl(0, 0.1, 0, r * 0.42, 0.07, 6);
  mb.pop();
}
export function bogie(mb, z, lod, { base = 2.1, r = 0.42, hw = 1.08, gauge = 0.53, hex = C.frame, top = 0.92 } = {}) {
  if (lod) {
    dip(mb, hex);
    mb.box(-hw, 0.16, z - base / 2 - 0.45, hw, top, z + base / 2 + 0.45, 'xXzZ');
    return;
  }
  for (const w of [-1, 1]) for (const x of [-1, 1]) wheel(mb, x * gauge, z + (w * base) / 2, r, 10);
  dip(mb, hex);
  const L = base / 2 + 0.42;
  for (const x of [-1, 1]) {
    const a = x * (hw - 0.17),
      b = x * hw;
    mb.box(a, 0.46, z - L, b, 0.66, z + L, 'xXyYzZ');
    mb.box(a, 0.3, z - 0.42, b, 0.46, z + 0.42, 'xXyzZ');
    dip(mb, C.under2);
    for (const w of [-1, 1])
      mb.box(
        a + x * 0.04,
        0.28,
        z + (w * base) / 2 - 0.17,
        b + x * 0.05,
        0.6,
        z + (w * base) / 2 + 0.17,
        x > 0 ? 'XyYzZ' : 'xyYzZ',
      );
    dip(mb, C.under);
    mb.cyl(x * (hw - 0.3), 0.66, z, 0.26, top - 0.66, 8, { cap: false });
    dip(mb, hex);
  }
  mb.box(-hw + 0.17, 0.4, z - 0.2, hw - 0.17, 0.64, z + 0.2, 'yYzZ');
}
/** Equipment boxes between the bogies. */
export function under(mb, a, b, lod, rng, { y0 = 0.36, y1 = 0.92, hw = 1.22, fill = 0.8 } = {}) {
  const L = b - a,
    n = Math.max(2, Math.round(L / 2.1)),
    it = Array.from({ length: n }, () => [rng.f(0.55, 1), rng.f(0, 0.16), rng.next() < fill, rng.i(0, 2)]);
  if (lod) {
    dip(mb, C.under);
    mb.box(-hw, y0 + 0.08, a, hw, y1, b, 'xXzZ');
    return;
  }
  const p = L / n;
  it.forEach(([w, dy, on, c], i) => {
    if (!on) return;
    const m = a + (i + 0.5) * p,
      l = p * w * 0.46;
    dip(mb, [C.under, C.under2, C.frame][c]);
    mb.box(-hw + dy * 0.4, y0 + dy, m - l, hw - dy * 0.4, y1, m + l, 'xXyzZ');
    if (c === 1) {
      dip(mb, C.dark);
      for (const x of [-1, 1])
        mb.box(
          x * (hw - dy * 0.4),
          y0 + dy + 0.1,
          m - l * 0.7,
          x * (hw - dy * 0.4 + 0.03),
          y1 - 0.12,
          m + l * 0.7,
          x > 0 ? 'XyYzZ' : 'xyYzZ',
        );
    }
  });
}
/** Roof air conditioner: a low box with sloped sides, grilles on top. */
export function acUnit(mb, pr, z, len, w, h, lod, hex = C.ac) {
  const x = w / 2,
    y = pr.top(Math.min(0.97, x / pr.x(pr.eave))) - 0.05,
    t = pr.roof + h,
    i = 0.14;
  dip(mb, hex);
  const A = [
      [-x, y, z - len / 2],
      [x, y, z - len / 2],
      [x, y, z + len / 2],
      [-x, y, z + len / 2],
    ],
    B = [
      [-x + i, t, z - len / 2 + i],
      [x - i, t, z - len / 2 + i],
      [x - i, t, z + len / 2 - i],
      [-x + i, t, z + len / 2 - i],
    ];
  const N = [
    [0, 0, -1],
    [1, 0, 0],
    [0, 0, 1],
    [-1, 0, 0],
  ];
  for (let k = 0; k < 4; k++) {
    const j = (k + 1) % 4;
    face(mb, A[k], A[j], B[j], B[k], N[k]);
  }
  face(mb, ...B, [0, 1, 0]);
  if (lod) return;
  dip(mb, C.grille);
  const n = len > 2.4 ? 2 : 1;
  for (let k = 0; k < n; k++) {
    const m = z + (k - (n - 1) / 2) * (len / n),
      r = Math.min(0.42, w * 0.24);
    mb.cyl(0, t, m, r, 0.045, 12);
  }
  if (w > 1.4)
    for (const s of [-1, 1])
      mb.box(s * w * 0.31 - 0.11, t, z - len * 0.36, s * w * 0.31 + 0.11, t + 0.03, z + len * 0.36, 'xXYzZ');
}
export const WIRE = 5.1; // contact wire above the rail
/** Single-arm pantograph raised to the wire. y roof height, dir +1 knee towards the front. */
export function pantograph(mb, y, z, dir, lod, { hex = C.frame, wire = WIRE, w = 1.7 } = {}) {
  const k = [0, lerp(y, wire, 0.52), z - dir * 1.05],
    h = [0, wire - 0.05, z + dir * 0.12],
    f = [0, y + 0.3, z + dir * 0.45];
  dip(mb, hex);
  if (lod) {
    mb.beam([0, y, f[2]], k, 0.16, 0.12, false);
    mb.beam(k, h, 0.13, 0.1, false);
    mb.beam([-w / 2, h[1], h[2]], [w / 2, h[1], h[2]], 0.22, 0.09);
    return;
  }
  for (const x of [-0.5, 0.5]) mb.box(x - 0.05, y + 0.2, z - 0.75, x + 0.05, y + 0.3, z + 0.75, 'xXyYzZ');
  for (const q of [-0.62, 0.62]) mb.box(-0.45, y + 0.21, z + q - 0.05, 0.45, y + 0.29, z + q + 0.05, 'yYzZ');
  dip(mb, 0xb9695a);
  for (const x of [-0.5, 0.5]) for (const q of [-0.6, 0.6]) mb.cyl(x, y - 0.12, z + q, 0.075, 0.32, 6, { cap: false });
  dip(mb, hex);
  mb.beam([0.09, f[1], f[2]], [0.05, k[1], k[2]], 0.09);
  mb.beam([-0.16, f[1], f[2] - dir * 0.35], [-0.05, k[1] + 0.06, k[2]], 0.045);
  mb.beam(k, h, 0.07);
  dip(mb, C.under2);
  for (const q of [-0.16, 0.16]) mb.beam([-w * 0.3, h[1], h[2] + q], [w * 0.3, h[1], h[2] + q], 0.05, 0.06);
  for (const s of [-1, 1]) {
    mb.beam([s * w * 0.3, h[1], h[2] - 0.16], [s * w * 0.3, h[1], h[2] + 0.16], 0.05, 0.05);
    for (const q of [-0.16, 0.16])
      mb.beam([s * w * 0.3, h[1], h[2] + q], [s * w * 0.52, h[1] - 0.18, h[2] + q], 0.04, 0.05);
  }
}
/** Coupler and snow plough below a front. */
export function nose(
  mb,
  zf,
  lod,
  { plough = C.dark, y = 0.92, w = 1.12, out = 0.0, deep = 0.45, low = 0.2, link = true } = {},
) {
  dip(mb, plough);
  const a = [
      [-w, low, zf - deep],
      [0, low, zf + out],
      [w, low, zf - deep],
    ],
    b = [
      [-w, y, zf - deep - 0.1],
      [0, y, zf + out - 0.25],
      [w, y, zf - deep - 0.1],
    ];
  for (let i = 0; i < 2; i++) face(mb, a[i], a[i + 1], b[i + 1], b[i], [i ? 1 : -1, 0, 1]);
  if (lod || !link) return;
  dip(mb, C.under2);
  mb.box(-0.16, 0.72, zf - 0.35, 0.16, 0.98, zf + 0.14, 'xXyYZ');
}
