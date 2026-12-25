// Lorries, emergency and service vehicles, airport vehicles. Geometry kit: vehicles.kit.js. Front = +z, driver on the right (-x).
import {
  S,
  paint,
  plain,
  set,
  hull,
  rbox,
  slab,
  panel,
  pill,
  both,
  wheel,
  wheelFar,
  limb,
  blob,
  shell,
  boxPlan,
  numberPlate,
  rider,
} from './vehicles.kit.js';
import { car, farBox } from './vehicles.cars.js';
import { van, lampsBig, bigMirror } from './vehicles.buses.js';
import { M } from '../../core/matids.js';

const PI = Math.PI,
  T = paint(10),
  RED = plain(0xe0463a, 10),
  WHITE = plain(0xf6f4ee, 10),
  ALU = plain(0xc9d3da, 60),
  CARGO = plain(0xf4f2ea, 100),
  SOIL = plain(0xb08a66, 60, M.SOIL),
  CREAM = plain(0xf7efdc, 100);
const sign = (mb, kind, slot, sx, x, y, z, w) =>
  mb.setSeed(100).sign(kind, slot, sx * x, y, z, w, undefined, (sx * PI) / 2);

// --- parts -------------------------------------------------------------------------------------------------------------------
/** Forward control cab. c: { w, z0, z1, y0, H, belt, top, slope, axle, r, body, lower, crew } */
function cab(mb, lod, c) {
  const B = c.body || T,
    L = c.lower || S.trim,
    { w, z0, z1, y0, H, belt, top } = c,
    len = z1 - z0;
  if (lod === 1) {
    const plan = [
        { x: w * 0.85, z: z1 },
        { x: w, z: z1 - 0.22 },
        { x: w, z: z0 },
      ],
      lean = (y) => c.slope * Math.max(0, (y - belt) / (H - belt)),
      at = (y) => (p) => [p.x, y, p.z - (p.z > z0 + 0.1 ? lean(y) : 0)];
    return shell(mb, {
      plan,
      rings: [at(y0), at(belt), at(top), at(H)],
      style: (k, i) => (k === 'cap' ? B : k === 1 && i !== 2 ? S.glass : B),
    });
  }
  const f = z1 - 0.12,
    dr = c.crew ? z0 + len * 0.52 : z0 + Math.min(0.55, len * 0.32),
    marks = [
      [z1, 'win0'],
      [dr, 'pil'],
      ...(c.crew
        ? [
            [dr - 0.1, 'win1'],
            [z0 + 0.32, 'back'],
          ]
        : [[dr - 0.02, 'back']]),
    ];
  hull(mb, {
    w,
    z0,
    z1,
    H,
    bow: 0.1,
    cr: 0.12,
    rr: 0.13,
    crown: 0.04,
    crear: 0.05,
    tw: w - 0.05,
    ty: belt,
    lz: Math.min(1.1, len * 0.7),
    an: 4,
    arches: c.axle === undefined ? [] : [{ z: c.axle, r: c.r, ra: c.r + 0.08 }],
    marks,
    rings: [
      ['sill', y0],
      ['door', y0 + (belt - y0) * 0.36],
      ['glass', belt],
      ['head', top],
    ],
    lean: [
      [0, 0],
      [belt, -0.03],
      [H, -c.slope],
    ],
    style: (b, t) =>
      b === 'sill'
        ? t === 'win1'
          ? { ...L, s: L.s + 24 }
          : L
        : b === 'glass'
          ? t === 'rear'
            ? S.glassDark
            : t === 'back' || t === 'rc'
              ? B
              : t === 'pil'
                ? c.crew
                  ? S.dark
                  : B
                : S.glass
          : t === 'win0' && b === 'door'
            ? { ...B, s: 34 }
            : t === 'win1' && b === 'door'
              ? { ...B, s: 58 }
              : B,
  });
  const ly = y0 + (belt - y0) * 0.2,
    gy = y0 + (belt - y0) * 0.66;
  lampsBig(mb, w, f + 0.12, 0.1, ly, { w: 0.3 * w, h: 0.14 + 0.03 * w, r: 0.05 });
  panel(mb, [0, gy, z1], 0, pill(w * 1.25, (belt - y0) * 0.3, 0.05, 3), S.dark, { off: 0.022 });
  panel(mb, [0, gy, z1], 0, pill(w * 0.9, 0.05), S.chrome, { off: 0.046 });
  numberPlate(mb, [0, y0 + 0.13, z1], 0, S.plateBiz);
  both((s) => {
    panel(mb, [s * w * 0.88, gy, z1 - 0.1], s * 0.5, pill(0.1, 0.09), S.blink, { off: 0.024 });
    slab(mb, s, w - 0.004, belt - 0.2, belt - 0.16, dr + 0.06, dr + 0.28, S.dark, 0.034);
    panel(
      mb,
      [s * w * 0.4, belt + 0.07, z1 - 0.05],
      0,
      [
        [-w * 0.3, -0.05, -0.02],
        [w * 0.28, 0.02, 0.05],
      ],
      S.dark,
      { off: 0.026 },
    );
  });
  bigMirror(mb, w, top - 0.02, z1 - 0.34, S.dark, 0.2 + 0.12 * w);
}
/** lod 2 cab: 12 triangles, the wind screen is a part of the front face. */
function cabFar(mb, w, H, belt, top, z0, z1, st) {
  set(mb, st).box(-w, 0.25, z0, w, H, z1, 'xXY').box(-w, 0.25, z0, w, belt, z1, 'Z').box(-w, top, z0, w, H, z1, 'Z');
  set(mb, S.glass).box(-w, belt, z0, w, top, z1, 'Z');
}
const frame = (mb, w, y, z0, z1) => set(mb, S.under).box(-w, y - 0.26, z0, w, y, z1, 'xXyzZ');
/** Rear end: bumper beam, lamps, plate, mud flaps. */
function rear(mb, w, y, z, st = S.trim) {
  set(mb, st).box(-w + 0.04, y, z - 0.02, w - 0.04, y + 0.16, z + 0.1, 'xXyYzZ');
  both((s) => {
    let x = w - 0.14;
    for (const [q, sw] of [
      [S.tail, 0.2],
      [S.blink, 0.1],
      [S.reverse, 0.1],
    ]) {
      set(mb, q).box(s * x - sw / 2, y + 0.03, z - 0.045, s * x + sw / 2, y + 0.13, z - 0.02, 'xXyYz');
      x -= sw / 2 + 0.07;
    }
  });
  numberPlate(mb, [0, y + 0.08, z - 0.02], PI, S.plateBiz);
}
function axle(mb, lod, w, z, r, { dual = true, seg = 12, hub, tread = true } = {}) {
  both((s) =>
    lod
      ? wheelFar(mb, s * (w - 0.02), z, r, 0.3, s, tread, 6)
      : wheel(mb, s * (w - 0.03), z, r, dual ? 0.5 : 0.28, s, { kind: dual ? 'dual' : 'steel', rim: 0.6, seg, hub }),
  );
}
const flaps = (mb, w, z, r) =>
  both((s) =>
    set(mb, S.dark).box(
      s * (w - 0.3) - 0.24,
      0.12,
      z - r - 0.13,
      s * (w - 0.3) + 0.24,
      r * 2 + 0.02,
      z - r - 0.1,
      'xXzZ',
    ),
  );
/** Side underrun guard: two rails on posts. */
const guards = (mb, w, z0, z1) =>
  both((s) => {
    set(mb, S.steel);
    for (const y of [0.5, 0.74]) mb.box(s * (w - 0.07) - 0.02, y, z0, s * (w - 0.07) + 0.02, y + 0.1, z1, 'xXyYzZ');
    set(mb, S.under);
    for (const z of [z0 + 0.25, z1 - 0.3])
      mb.box(s * (w - 0.12) - 0.03, 0.52, z, s * (w - 0.12) + 0.03, 0.98, z + 0.05, 'xXzZ');
  });
/** Closed cargo body with metal corner posts, a coloured lower band and rear doors. */
function cargo(mb, lod, w, y, z0, z1, H, { low = T, up = CARGO, band = 0.34, post = ALU, doors = true } = {}) {
  const ym = y + (H - y) * band;
  if (lod === 2) return farBox(mb, w, y, H, z0, z1, up);
  if (lod === 1) {
    set(mb, low).box(-w, y, z0, w, ym, z1, 'xXzZ');
    set(mb, up).box(-w, ym, z0, w, H, z1);
    return;
  }
  const plan = boxPlan(w, z0, z1, 0.06),
    o = (d, yy) => (p) => [p.x - p.nx * d, yy, p.z - p.nz * d];
  shell(mb, {
    plan,
    rings: [o(0, y), o(0, ym), o(0, H - 0.05), o(0.05, H)],
    style: (k, i) =>
      k === 'cap' || k === 2 ? { ...ALU, c: 0xdde4e8 } : i === 0 || i === 2 ? post : k === 0 ? low : up,
  });
  set(mb, S.under);
  mb.quad([-w + 0.05, y, z0 + 0.05], [w - 0.05, y, z0 + 0.05], [w - 0.05, y, z1 - 0.05], [-w + 0.05, y, z1 - 0.05]);
  if (doors) {
    set(mb, S.steel);
    for (const x of [-w * 0.42, 0, w * 0.42]) mb.box(x - 0.022, y + 0.08, z0 - 0.035, x + 0.022, H - 0.14, z0, 'xXyYz');
  }
}
/** Open box: outer and inner walls, rim and floor. */
function tray(mb, w, y, z0, z1, h, st, inn = st, t = 0.06) {
  const a = -w + t,
    b = w - t,
    c = z0 + t,
    d = z1 - t,
    Y = y + h,
    f = y + 0.05;
  set(mb, st).box(-w, y, z0, w, Y, z1, 'xXzZ');
  mb.quad([-w, Y, z1], [w, Y, z1], [b, Y, d], [a, Y, d]);
  mb.quad([w, Y, z1], [w, Y, z0], [b, Y, c], [b, Y, d]);
  mb.quad([w, Y, z0], [-w, Y, z0], [a, Y, c], [b, Y, c]);
  mb.quad([-w, Y, z0], [-w, Y, z1], [a, Y, d], [a, Y, c]);
  set(mb, inn);
  mb.quad([b, f, d], [a, f, d], [a, Y, d], [b, Y, d]);
  mb.quad([b, f, c], [b, f, d], [b, Y, d], [b, Y, c]);
  mb.quad([a, f, c], [b, f, c], [b, Y, c], [a, Y, c]);
  mb.quad([a, f, d], [a, f, c], [a, Y, c], [a, Y, d]);
  mb.quad([a, f, d], [b, f, d], [b, f, c], [a, f, c]);
}
/** Emergency light bar across the roof. */
function lightbar(mb, y, z, w, l = S.red, r = S.red, d = 0.13) {
  set(mb, S.white).box(-w * 0.28, y, z - d, w * 0.28, y + 0.13, z + d);
  both((s) =>
    rbox(
      mb,
      s > 0 ? w * 0.28 : -w,
      y,
      z - d - 0.01,
      s > 0 ? w : -w * 0.28,
      y + 0.15,
      z + d + 0.01,
      0.04,
      s > 0 ? l : r,
    ),
  );
  set(mb, S.dark);
  both((s) => mb.box(s * w * 0.7 - 0.05, y - 0.05, z - 0.05, s * w * 0.7 + 0.05, y, z + 0.05, 'xXzZ'));
}
/** Ladder lying along z at height y. */
function ladder(mb, x, y, z0, z1, w, st = S.steel, n = 8, dy = 0) {
  set(mb, st);
  both((s) => mb.beam([x + s * w, y, z0], [x + s * w, y + dy, z1], 0.05, 0.1));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    mb.beam(
      [x - w + 0.025, y + dy * t, z0 + (z1 - z0) * t],
      [x + w - 0.025, y + dy * t, z0 + (z1 - z0) * t],
      0.05,
      0.04,
      false,
    );
  }
}

/**
 * Rigid lorry. t: { L W r, cab: { L H y0 belt top slope body lower crew }, axles: [front, rear...], y: height of the load bed, seg, rearY,
 * body(mb, lod, { w, y, z0, z1 }) } ; z0 / z1 are the ends of the load area.
 */
function lorry(mb, lod, t) {
  const w = t.W / 2,
    F = t.L / 2,
    R = -F,
    zc = F - t.cab.L,
    k = { w: w - (t.inset ?? 0), y: t.y, z0: R + (t.back ?? 0), z1: zc - (t.gap ?? 0.1) },
    cw = t.cab.w ? t.cab.w / 2 : w - 0.03;
  if (lod === 2) {
    cabFar(mb, cw, t.cab.H, t.cab.belt, t.cab.top, zc, F, t.cab.body || T);
    return t.body(mb, 2, k);
  }
  cab(mb, lod, {
    ...t.cab,
    w: cw,
    z0: zc,
    z1: F,
    y0: lod ? Math.min(t.cab.belt - 0.3, t.r * 2 + 0.02) : t.cab.y0,
    axle: t.axles[0],
    r: t.r,
  });
  if (lod) set(mb, S.under).box(-w + 0.35, 0.3, R + 0.2, w - 0.35, t.y - 0.1, F - 0.1, 'xXzZ');
  else {
    frame(mb, w * 0.42, t.y, R + 0.1, zc + 0.1);
    set(mb, S.under).box(-cw + 0.33, 0.3, zc + 0.08, cw - 0.33, t.r * 2 + 0.16, F - 0.12, 'xXyzZ');
  }
  t.axles.forEach((z, i) => axle(mb, lod, i ? w : cw, z, t.r, { dual: i > 0 && !t.single, seg: t.seg || 12 }));
  if (!lod) {
    flaps(mb, w, Math.min(...t.axles), t.r);
    rear(mb, w, t.rearY ?? 0.52, R + 0.04);
    if (t.guard !== false) {
      const a = t.axles[0] - t.r - 0.25,
        b = t.axles[1] + t.r + 0.18;
      if (a - b > 1) guards(mb, w, b, a);
    }
  }
  t.body(mb, lod, k);
}
const CAB4 = { L: 1.75, H: 2.2, y0: 0.42, belt: 1.28, top: 1.96, slope: 0.36 },
  CAB10 = { L: 2.25, H: 2.95, y0: 0.42, belt: 1.72, top: 2.6, slope: 0.3 };
const BOX4 = { L: 6.4, W: 2.2, r: 0.4, cab: CAB4, axles: [2.18, -1.6], y: 0.95 },
  T10 = { L: 11.9, W: 2.5, r: 0.5, cab: CAB10, axles: [4.55, -2.7, -4.0], y: 1.18, seg: 11 },
  T8 = { L: 8, W: 2.5, r: 0.5, cab: { ...CAB10, L: 2.15 }, axles: [2.65, -1.5, -2.75], y: 1.15, seg: 11 };

// --- bodies ------------------------------------------------------------------------------------------------------------------
const boxBody =
  (H, slot, o = {}) =>
  (mb, lod, { w, y, z0, z1 }) => {
    cargo(mb, lod, w, y, z0, z1, H, o);
    if (lod) return;
    const len = z1 - z0;
    both((s) => sign(mb, 'h', slot, s, w + 0.025, y + (H - y) * 0.68, (z0 + z1) / 2, Math.min(4.4, len * 0.6)));
    if (o.fridge) {
      rbox(mb, -w * 0.62, H - 1.0, z1 - 0.01, w * 0.62, H - 0.18, z1 + 0.36, 0.06, S.white, { floor: true });
      set(mb, S.dark).box(-w * 0.45, H - 0.86, z1 + 0.36, w * 0.45, H - 0.42, z1 + 0.39, 'xXyYZ');
    }
  };
/** Tractor with semi-trailer, 16.5 m. */
function semi(mb, lod, trailer, { ty = 1.3, axles = [-4.4, -5.7], cabH = 3.15 } = {}) {
  const w = 1.25,
    F = 8.25,
    c = { ...CAB10, H: cabH, w: w - 0.03, z0: F - 2.3, z1: F, top: 2.62 },
    k = { w, y: ty, z0: -8.25, z1: 5.3 },
    ax = [6.75, 2.75, ...axles];
  if (lod === 2) {
    cabFar(mb, w, cabH, c.belt, c.top, c.z0, F, T);
    return trailer(mb, 2, k);
  }
  cab(mb, lod, { ...c, y0: lod ? 1.05 : 0.42, axle: ax[0], r: 0.5 });
  if (lod) {
    set(mb, S.under)
      .box(-0.8, 0.35, 1.4, 0.8, 1.02, F - 0.1, 'xXzZ')
      .box(-0.8, 0.35, -8.0, 0.8, ty - 0.1, -3.6, 'xXzZ');
  } else {
    frame(mb, 0.48, 1.02, 2.0, F - 2.2);
    set(mb, S.under)
      .box(-0.9, 0.3, F - 2.2, 0.9, 1.16, F - 0.12, 'xXyzZ')
      .box(-0.5, ty - 0.24, -8.1, 0.5, ty - 0.001, 2.0, 'xXyzZ');
    rbox(mb, 0.72, 0.42, 4.35, 1.18, 0.98, 5.55, 0.08, S.steel, { floor: true });
    rbox(mb, -1.18, 0.42, 4.5, -0.72, 0.98, 5.4, 0.05, S.trim, { floor: true }); // tank, battery box
    both((s) => {
      set(mb, S.under)
        .box(s * 0.7 - 0.06, 0.12, 0.4, s * 0.7 + 0.06, ty - 0.02, 0.52, 'xXzZ')
        .box(s * 0.7 - 0.16, 0.04, 0.32, s * 0.7 + 0.16, 0.12, 0.6, 'xXYzZ');
    }); // landing legs
    guards(mb, w, -3.6, 0.1);
    flaps(mb, w, axles[axles.length - 1], 0.5);
    rear(mb, w, 0.55, -8.2);
  }
  for (const [i, z] of ax.entries()) axle(mb, lod, i ? w : w - 0.03, z, 0.5, { dual: i > 0, seg: 11, tread: false });
  trailer(mb, lod, k);
}
function container(mb, lod, w, y, z0, z1, H, st, slot) {
  if (lod) return farBox(mb, w - 0.03, y, H, z0, z1, st);
  const c = { ...st, m: M.CORRUGATED },
    fr = { ...st, c: st.c === 0xffffff ? 0xe6e8ea : st.c, s: 70 },
    x = w - 0.03;
  shell(mb, {
    plan: boxPlan(x, z0, z1, 0.1),
    rings: [0, 0.14, H - y - 0.12, H - y].map((q) => (p) => [p.x, y + q, p.z]),
    style: (k, i) => (k === 'cap' ? c : k !== 1 || i === 0 || i === 2 ? fr : c),
  });
  set(mb, S.steel);
  for (const q of [-0.7, -0.3, 0.3, 0.7]) mb.box(q - 0.02, y + 0.16, z0 - 0.04, q + 0.02, H - 0.14, z0, 'xXyYz');
  if (slot !== undefined) both((s) => sign(mb, 'h', slot, s, x + 0.025, y + (H - y) * 0.66, (z0 + z1) / 2 + 1.5, 3.4));
}
const flatDeck = (mb, w, y, z0, z1, st = S.wood) => {
  set(mb, S.trim).box(-w, y - 0.16, z0, w, y, z1, 'xXyzZ');
  set(mb, st).box(-w, y - 0.16, z0, w, y, z1, 'Y');
};
function tank(mb, lod, { w, y, z0, z1 }, st = CARGO, slot = 33) {
  const r = 0.98,
    cy = y + r + 0.02,
    len = z1 - z0;
  if (lod) {
    set(mb, st);
    if (lod === 2) return farBox(mb, w - 0.1, y, cy + r, z0, z1, st);
    return void limb(
      mb,
      [
        [0, cy, z0 + 0.55, r * 1.05],
        [0, cy, z1 - 0.52, r * 1.05],
      ],
      st,
      7,
    );
  }
  mb.push().translate(0, cy, 0).scale(1.2, 1, 1);
  limb(
    mb,
    [
      [0, 0, z0 + 0.38, r * 0.7],
      [0, 0, z0 + 0.46, r * 0.94],
      [0, 0, z0 + 0.6, r],
      [0, 0, z0 + len * 0.4, r],
      [0, 0, z1 - 0.6, r],
      [0, 0, z1 - 0.46, r * 0.94],
      [0, 0, z1 - 0.38, r * 0.7],
    ],
    (k) => (k === 0 || k === 7 ? S.steel : st),
    15,
  );
  mb.pop();
  set(mb, S.steel).box(-0.3, cy + r - 0.02, z0 + 0.6, 0.3, cy + r + 0.06, z1 - 0.6, 'xXYzZ');
  for (let i = 0; i < 3; i++) mb.cyl(0, cy + r + 0.05, z0 + len * (0.22 + i * 0.28), 0.22, 0.14, 8);
  both((s) => {
    set(mb, S.trim).box(s * (w - 0.1) - 0.1, y - 0.1, z0 + 0.4, s * (w - 0.1) + 0.1, y + 0.02, z1 - 0.4, 'xXyYzZ');
    sign(mb, 'h', slot, s, r * 1.2 + 0.03, cy, z0 + len * 0.68, 2.2);
  });
  set(mb, S.under).box(-0.7, y - 0.1, z0 + 0.3, 0.7, y + 0.3, z1 - 0.3, 'xXyzZ');
  ladder(mb, 0.55, y + 0.1, z0 + 0.03, z0 + 0.05, 0.17, S.steel, 6, 1.7);
}
function mixer(mb, lod, { w, y, z0, z1 }) {
  const a = [0, y + 1.72, z0 + 0.95],
    b = [0, y + 1.08, z1 - 0.55],
    P = [
      [-0.02, 0.62],
      [0.16, 0.86],
      [0.42, 1.12],
      [0.62, 1.15],
      [0.84, 0.98],
      [1, 0.66],
    ],
    at = (t, r) => [0, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, r];
  if (lod === 2) return farBox(mb, 1.0, y, y + 2.2, z0 + 0.6, z1, T);
  if (lod === 1) return void limb(mb, [at(0, 0.62), at(0.45, 1.14), at(1, 0.66)], T, 7);
  limb(
    mb,
    P.map(([t, r]) => at(t, r)),
    (k, i) => (i % 6 < 2 && k > 0 && k < 6 ? S.white : T),
    18,
    true,
    0.42,
  ); // the drum: white spiral on paint
  set(mb, S.trim).box(-0.55, y, z1 - 0.5, 0.55, y + 1.0, z1 - 0.12, 'xXYzZ');
  both((s) => {
    mb.beam([s * 0.85, y, z0 + 0.6], [s * 0.5, y + 1.3, z0 + 0.95], 0.12, 0.12);
  });
  rbox(mb, -0.42, 0.55 + y * 0.35, z1 - 1.1, 0.42, y - 0.02, z1 - 0.5, 0.06, S.trim);
  // hopper, chute, ladder, water tank
  set(mb, S.trim).cyl(0, y + 2.0, z0 + 0.72, 0.28, 0.42, 10, { r1: 0.5, cap: false });
  set(mb, S.dark).cyl(0, y + 2.34, z0 + 0.72, 0.46, 0.02, 10);
  limb(
    mb,
    [
      [0, y + 1.35, z0 + 0.4, 0.2],
      [0, y + 0.75, z0 + 0.05, 0.17],
      [0.1, y + 0.35, z0 - 0.12, 0.15],
    ],
    S.trim,
    7,
    false,
  );
  ladder(mb, 0.72, y, z0 + 0.35, z0 + 0.4, 0.17, S.steel, 5, 1.7);
  limb(
    mb,
    [
      [-0.8, y + 0.32, z1 - 1.75, 0.27],
      [-0.8, y + 0.32, z1 - 0.75, 0.27],
    ],
    S.white,
    9,
  );
  both((s) => {
    set(mb, T).box(s * (w - 0.22) - 0.2, y - 0.06, z0 + 0.35, s * (w - 0.22) + 0.2, y + 0.02, z0 + 3.0, 'xXyYzZ');
  });
}
function dump(mb, lod, { w, y, z0, z1 }) {
  const h = 1.15;
  if (lod === 2) return farBox(mb, w - 0.06, y, y + h, z0, z1, T);
  if (lod === 1) {
    set(mb, T).box(-w + 0.05, y, z0, w - 0.05, y + h, z1, 'xXzZ');
    set(mb, SOIL).box(-w + 0.05, y, z0, w - 0.05, y + h - 0.12, z1, 'Y');
    return;
  }
  tray(mb, w - 0.06, y + 0.06, z0, z1, h, T, S.steel, 0.07);
  set(mb, { ...T, s: 34 });
  both((s) => {
    for (let i = 0; i < 6; i++) {
      const z = z0 + 0.25 + ((z1 - z0 - 0.62) * i) / 5;
      const x = s * (w - 0.06);
      mb.box(
        Math.min(x, x + s * 0.05),
        y + 0.1,
        z,
        Math.max(x, x + s * 0.05),
        y + h - 0.02,
        z + 0.12,
        s > 0 ? 'XyYzZ' : 'xyYzZ',
      );
    }
  });
  const x = w - 0.06;
  mb.box(-x, y + h - 0.05, z1 + 0.001, x, y + h + 0.1, z1 + 0.75, 'xXYyZ');
  mb.box(-x * 0.6, y + 0.3, z0 - 0.05, -x * 0.6 + 0.1, y + h - 0.1, z0, 'xXyYz').box(
    x * 0.6 - 0.1,
    y + 0.3,
    z0 - 0.05,
    x * 0.6,
    y + h - 0.1,
    z0,
    'xXyYz',
  ); // cab shield, tailgate ribs
  mb.push().translate(0, y + 0.62, (z0 + z1) / 2);
  blob(mb, 0, 0, -0.1, w - 0.16, 0.78, (z1 - z0) / 2 - 0.12, SOIL, 12, 6);
  mb.pop();
  limb(
    mb,
    [
      [0, y - 0.1, z1 - 0.25, 0.1],
      [0, y + 0.06, z1 - 0.22, 0.1],
    ],
    S.chrome,
    6,
    false,
  );
}
function carrier(mb, lod, { w, z0, z1 }) {
  const lo = 0.92,
    hi = 2.42,
    cols = [0xd1504e, 0xf7f7f3, 0x5d92d6, 0xf5dfa2, 0xb4c0ca, 0xa6d6ee],
    small = {
      L: 3.9,
      W: 1.7,
      H: 1.32,
      sill: 0.2,
      r: 0.28,
      zf: 1.22,
      zr: -1.28,
      deck: [
        [-1.95, 0.85],
        [0.3, 0.84],
        [1, 0.8],
        [1.95, 0.62],
      ],
      cab: { z0: -1.6, z1: 1.0, t0: -1.2, t1: 0.3, w: 0.76, tw: 0.62, b: -0.2, c: -1.05 },
    };
  const place = [
    [lo, -5.9],
    [lo, -1.85],
    [hi, -6.0],
    [hi, -2.0],
    [hi, 2.0],
  ];
  if (lod) {
    set(mb, T)
      .box(-w + 0.25, lo - 0.16, z0, w - 0.25, lo, z1, 'xXz')
      .box(-w, hi - 0.12, z0, w, hi, z1, lod === 1 ? 'xXYzZ' : 'xXY');
    if (lod === 1)
      for (const [i, [q, z]] of place.entries()) {
        set(mb, plain(cols[i], 10)).box(-0.82, q + 0.18, z - 1.9, 0.82, q + 1.05, z + 1.9, 'xXYzZ');
      }
    return;
  }
  const deck = (q) => {
    both((s) => {
      set(mb, T).box(s * (w - 0.11) - 0.11, q - 0.14, z0, s * (w - 0.11) + 0.11, q, z1, 'xXyYzZ');
      set(mb, S.steel).box(s * 0.66 - 0.24, q - 0.1, z0 + 0.02, s * 0.66 + 0.24, q - 0.03, z1 - 0.02, 'xXyYzZ');
    });
  };
  deck(lo);
  deck(hi);
  both((s) => {
    set(mb, T);
    for (const z of [z0 + 0.12, -4, 0.1, 4.2, z1 - 0.14])
      mb.box(s * (w - 0.06) - 0.05, lo, z - 0.06, s * (w - 0.06) + 0.05, hi - 0.14, z + 0.06, 'xXzZ');
    limb(
      mb,
      [
        [s * (w - 0.04), hi + 0.42, z0 + 0.05, 0.022],
        [s * (w - 0.04), hi + 0.42, z1 - 0.05, 0.022],
      ],
      S.chrome,
      4,
      false,
    );
    for (let i = 0; i < 4; i++)
      set(mb, S.chrome).box(
        s * (w - 0.04) - 0.02,
        hi,
        z0 + 0.1 + (i * (z1 - z0 - 0.24)) / 3,
        s * (w - 0.04) + 0.02,
        hi + 0.4,
        z0 + 0.14 + (i * (z1 - z0 - 0.24)) / 3,
        'xXzZ',
      );
  });
  for (const [i, [q, z]] of place.entries()) {
    mb.push().translate(0, q - 0.03, z);
    const mark = mb.nv;
    car(mb, 1, small);
    mb.pop();
    for (let v = mark; v < mb.nv; v++)
      if (mb.col[v * 4] === 255 && mb.col[v * 4 + 1] === 255 && mb.col[v * 4 + 2] === 255) {
        mb.col[v * 4] = cols[i] >> 16;
        mb.col[v * 4 + 1] = (cols[i] >> 8) & 255;
        mb.col[v * 4 + 2] = cols[i] & 255;
        mb.col[v * 4 + 3] = 254;
      }
  }
}
function garbage(mb, lod, { w, y, z0, z1 }) {
  const H = 2.55,
    zh = z0 + 1.25;
  if (lod === 2) return farBox(mb, w, y, H, z0, z1, T);
  if (lod === 1) {
    set(mb, T).box(-w, y, zh, w, H, z1);
    set(mb, S.trim).box(-w + 0.1, y - 0.3, z0, w - 0.1, H - 0.35, zh, 'xXYz');
    return;
  }
  rbox(mb, -w, y, zh, w, H, z1, 0.12, T, { floor: true });
  both((s) => {
    for (let i = 0; i < 3; i++)
      slab(
        mb,
        s,
        w,
        y + 0.12,
        H - 0.2,
        zh + 0.35 + i * ((z1 - zh - 0.6) / 3),
        zh + 0.43 + i * ((z1 - zh - 0.6) / 3),
        { ...T, s: 34 },
        0.04,
      );
  });
  // packer: side view polygon swept across the width
  const P = [
      [zh - 0.002, y - 0.32],
      [zh - 0.002, H - 0.08],
      [z0 + 0.72, H - 0.12],
      [z0 + 0.16, H - 0.75],
      [z0 + 0.12, y + 0.75],
      [z0 + 0.5, y + 0.62],
      [z0 + 0.42, y + 0.18],
      [z0 + 0.02, y + 0.12],
      [z0 + 0.06, y - 0.2],
      [z0 + 0.4, y - 0.36],
    ],
    x = w - 0.05;
  for (let i = 1; i < P.length - 1; i++) {
    const a = P[i],
      b = P[(i + 1) % P.length];
    set(mb, i === 4 || i === 5 || i === 6 ? S.dark : { ...T, s: 58 });
    mb.quad([-x, a[1], a[0]], [x, a[1], a[0]], [x, b[1], b[0]], [-x, b[1], b[0]]);
  }
  both((s) => {
    mb.push()
      .translate(s * x, 0, 0)
      .rotateZ(-PI / 2);
    set(mb, { ...T, s: 58 }).poly(
      P.map(([z, yy]) => [-yy, z]),
      0,
      s > 0,
    );
    mb.pop();
    slab(mb, s, x, y + 0.9, y + 1.0, z0 + 0.35, zh - 0.2, S.yellow, 0.035);
    set(mb, S.steel).box(s * (x - 0.2) - 0.16, y - 0.46, z0 - 0.06, s * (x - 0.2) + 0.16, y - 0.4, z0 + 0.3, 'xXyYzZ');
  });
  both((s) => sign(mb, 's', 9, s, w + 0.055, y + 0.95, z1 - 0.62, 0.62));
  rbox(mb, -0.32, H - 0.06, z1 - 0.5, 0.32, H + 0.1, z1 - 0.2, 0.04, S.amber);
}
function fireBody(mb, lod, k, big) {
  const { w, z0, z1 } = k,
    H = big ? 2.35 : 2.45,
    y0 = 0.6;
  if (lod === 2) return farBox(mb, w, y0, H, z0, z1, RED);
  if (lod === 1) {
    set(mb, RED).box(-w, 1.02, z0, w, H, z1);
    set(mb, S.white)
      .box(-w - 0.1, 1.16, z0, -w, 1.3, z1, 'xyYzZ')
      .box(w, 1.16, z0, w + 0.1, 1.3, z1, 'XyYzZ');
    if (big) set(mb, S.steel).box(-0.45, H + 0.1, z0 + 0.2, 0.45, H + 0.7, 5.3, 'xXyYzZ');
    return;
  }
  rbox(mb, -w, 1.1, z0, w, H, z1, 0.06, RED, { floor: true });
  const a = k.ax,
    r = 0.5,
    gaps = [
      [z0, Math.min(...a) - r - 0.12],
      [Math.max(...a) + r + 0.12, z1],
    ];
  set(mb, RED);
  for (const [q0, q1] of gaps) if (q1 - q0 > 0.2) mb.box(-w, y0, q0, w, 1.1, q1, 'xXyzZ');
  const n = big ? 5 : 4;
  both((s) => {
    for (let i = 0; i < n; i++) {
      const q = (z1 - z0 - 0.3) / n,
        z = z0 + 0.15 + i * q;
      slab(mb, s, w, 1.42, H - 0.16, z + 0.04, z + q - 0.04, { ...ALU, s: 70 + i * 20 }, 0.024);
    }
    slab(mb, s, w, 1.16, 1.3, z0 + 0.05, z1 - 0.02, S.white, 0.024);
  });
  set(mb, S.steel);
  both((s) => mb.box(s * w * 0.72 - 0.3, 1.3, z0 - 0.045, s * w * 0.72 + 0.1, H - 0.2, z0, 'xXyYz'));
  set(mb, S.trim).box(-w * 0.35, 1.2, z0 - 0.04, w * 0.35, 2.0, z0, 'xXyYz');
  if (big) {
    // turntable ladder in three sections, basket in front of the cab
    set(mb, S.trim).cyl(0, H, z0 + 1.3, 0.72, 0.3, 12);
    rbox(mb, -0.62, H + 0.3, z0 + 0.6, 0.62, H + 0.85, z0 + 1.7, 0.08, RED);
    for (const [i, [x, dy, q0, q1]] of [
      [0.5, 0.42, z0 + 1.72, 3.0],
      [0.38, 0.56, z0 + 1.72, 4.0],
      [0.26, 0.7, z0 + 1.72, 4.64],
    ].entries())
      ladder(mb, 0, H + dy, q0, q1, x, i === 1 ? S.chrome : S.steel, 6);
    tray(mb, 0.55, H + 0.3, 4.66, 5.46, 0.75, S.white, S.trim, 0.05);
  } else {
    ladder(mb, -0.55, H + 0.12, z0 + 0.1, z1 - 0.1, 0.24, S.chrome, 9);
    limb(
      mb,
      [
        [0.55, H + 0.12, z0 + 0.3, 0.1],
        [0.55, H + 0.12, z1 - 0.3, 0.1],
      ],
      plain(0xf0e2c0, 60),
      7,
    );
    rbox(mb, 0.1, H - 0.03, z1 - 1.3, 0.95, H + 0.32, z1 - 0.35, 0.06, S.redPaint);
  }
  lightbar(mb, H, z0 + 0.25, 0.85, S.red, S.red, 0.1);
}
function craneBody(mb, lod, { w, y, z0, z1 }) {
  if (lod === 2) return farBox(mb, 0.9, y, y + 1.7, z0, 5.2, T);
  const p = [-0.35, y + 1.35, -2.3],
    q = [-0.35, y + 1.9, 5.42],
    at = (t) => p.map((v, i) => v + (q[i] - v) * t);
  if (lod === 1) {
    set(mb, S.trim).box(-w, y - 0.15, z0, w, y, z1, 'xXYzZ');
    set(mb, T).box(-1.15, y, -4.6, 1.15, y + 1.35, -1.6);
    mb.beam(p, q, 0.62, 0.7);
    return;
  }
  flatDeck(mb, w, y, z0, z1, S.trim);
  set(mb, S.trim).cyl(0, y, -2.6, 0.95, 0.22, 14);
  rbox(mb, 0.12, y + 0.22, -3.0, 1.15, y + 1.85, -1.35, 0.14, (k, i) =>
    k === 0 && (i === 1 || i === -1) ? S.glass : T,
  );
  rbox(mb, -1.15, y + 0.22, -4.3, 0.06, y + 1.1, -1.5, 0.1, T);
  rbox(mb, -1.15, y + 0.22, -5.15, 1.15, y + 1.25, -4.32, 0.12, { ...T, s: 58 });
  for (const [i, [a, b, d, e]] of [
    [0, 0.72, 0.62, 0.72],
    [0.72, 0.87, 0.5, 0.58],
    [0.87, 1, 0.4, 0.46],
  ].entries()) {
    set(mb, { ...T, s: 10 + i * 24 });
    mb.beam(at(a), at(b), d, e);
  }
  set(mb, S.dark).beam(at(1), at(1.035), 0.46, 0.7);
  limb(
    mb,
    [
      [-0.35, y + 0.75, -1.3, 0.12],
      [-0.35, y + 1.35, 1.0, 0.12],
    ],
    S.chrome,
    7,
  );
  const h = at(0.99);
  mb.push()
    .translate(h[0] + 0.24, h[1], h[2])
    .rotateZ(-PI / 2);
  set(mb, S.yellow).cyl(0, 0, 0, 0.26, 0.1, 10);
  mb.pop();
  for (const z of [2.0, -4.95]) {
    rbox(mb, -w + 0.03, 0.62, z - 0.2, w - 0.03, 0.95, z + 0.2, 0.04, S.yellow, { floor: true });
    both((s) =>
      set(mb, S.steel)
        .box(s * (w - 0.14) - 0.08, 0.36, z - 0.08, s * (w - 0.14) + 0.08, 0.62, z + 0.08, 'xXzZ')
        .box(s * (w - 0.2) - 0.17, 0.28, z - 0.18, s * (w - 0.2) + 0.17, 0.36, z + 0.18, 'xXyYzZ'),
    );
  }
}
function foodBody(mb, lod, { w, z0, z1 }) {
  const H = 2.75,
    y0 = 0.62;
  if (lod === 2) return farBox(mb, w, y0, H, z0, z1, T);
  if (lod === 1) {
    set(mb, T).box(-w, 0.8, z0, w, 1.3, z1, 'xXzZ');
    set(mb, CREAM).box(-w, 1.3, z0, w, H, z1);
    set(mb, S.orange).box(w, 2.1, z0 + 0.5, w + 0.6, 2.2, z1 - 0.4, 'XyYzZ');
    return;
  }
  cargo(mb, 0, w, y0 + 0.25, z0, z1, H, { up: CREAM, band: 0.3, doors: false, post: T });
  const a = z0 + 0.45,
    b = z1 - 0.35,
    ym = 1.42,
    yt = 2.2; // serving hatch on the kerb side with awning, counter, menu
  slab(mb, 1, w, ym, yt, a, b, S.dark, 0.022);
  set(mb, plain(0xffe2ad, 200, M.EMISSIVE, 70)).box(
    w + 0.022,
    ym + 0.48,
    a + 0.1,
    w + 0.045,
    yt - 0.06,
    b - 0.1,
    'XyYzZ',
  );
  slab(mb, 1, w, ym - 0.1, ym - 0.03, a - 0.05, b + 0.05, S.wood, 0.34);
  const n = 8;
  for (let i = 0; i < n; i++) {
    const p = a - 0.08 + ((b - a + 0.16) * i) / n,
      q = a - 0.08 + ((b - a + 0.16) * (i + 1)) / n,
      x0 = w + 0.02,
      x1 = w + 0.78;
    set(mb, i % 2 ? S.white : S.redPaint);
    mb.quad([x1, yt - 0.05, q], [x1, yt - 0.05, p], [x0, yt + 0.24, p], [x0, yt + 0.24, q]);
    mb.quad([x0, yt + 0.24, q], [x0, yt + 0.24, p], [x1, yt - 0.05, p], [x1, yt - 0.05, q]);
    mb.quad([x1, yt - 0.18, q], [x1, yt - 0.18, p], [x1, yt - 0.05, p], [x1, yt - 0.05, q]);
    mb.quad([x1, yt - 0.18, p], [x1, yt - 0.18, q], [x1, yt - 0.05, q], [x1, yt - 0.05, p]);
  }
  for (const [i, z] of [
    [0, a + 0.25],
    [1, a + 0.6],
    [2, b - 0.35],
  ])
    set(mb, [S.orange, S.greenPaint, S.redPaint][i]).cyl(w + 0.2, ym - 0.03, z, 0.05, 0.17, 7, { r1: 0.04 });
  sign(mb, 'h', 6, 1, w + 0.03, H - 0.24, (a + b) / 2, 1.3);
  sign(mb, 'h', 6, -1, w + 0.03, 1.95, (a + b) / 2, 2.3);
  sign(mb, 's', 12, 1, w + 0.03, 1.12, b - 0.3, 0.36);
  rbox(mb, -0.4, H - 0.03, z0 + 0.6, 0.4, H + 0.24, z0 + 1.3, 0.06, S.steel);
  set(mb, S.steel).cyl(0.55, H - 0.02, z1 - 0.6, 0.12, 0.35, 8);
  set(mb, S.dark).cyl(0.55, H + 0.36, z1 - 0.6, 0.19, 0.07, 8);
}

// --- light vehicles ------------------------------------------------------------------------------------------------------------
const POLICE = {
  L: 4.7,
  W: 1.8,
  H: 1.46,
  sill: 0.2,
  r: 0.325,
  zf: 1.42,
  zr: -1.4,
  lower: { ...S.dark, c: 0x434c5c },
  hood: { ...WHITE, s: 34 },
  wheel: 'cap',
  deck: [
    [-2.35, 0.94],
    [-1.4, 0.99],
    [-0.6, 0.95],
    [0.8, 0.92],
    [1.3, 0.88],
    [2.35, 0.7],
  ],
  cab: { z0: -1.66, z1: 1.16, t0: -0.9, t1: 0.3, w: 0.8, tw: 0.61, b: -0.16, c: -0.98 },
  det: { grille: { y: 0.58, w: 0.7, h: 0.13, rim: S.chrome }, badge: false, fin: false, fog: false, revb: false },
};
function police(mb, lod) {
  car(mb, lod, POLICE);
  if (lod === 0) {
    lightbar(mb, 1.5, -0.2, 0.55, S.red, S.red, 0.12);
    both((s) => panel(mb, [s * 0.89, 0.72, 0.42], (s * PI) / 2, pill(0.17, 0.17, 0.05), S.yellow));
  } else if (lod === 1) set(mb, S.red).box(-0.5, 1.46, -0.3, 0.5, 1.6, -0.08, 'YzZ');
}
function ambulance(mb, lod) {
  const v = {
    W: 1.9,
    H: 2.38,
    L: 5.65,
    r: 0.34,
    zf: 1.75,
    zr: -1.6,
    by: 1.16,
    wy: 1.86,
    slope: 0.8,
    doorZ: [1.95, 0.85, -0.9],
    body: WHITE,
    plate: S.plate,
    lz: 1.4,
  };
  van(mb, lod, v);
  if (lod === 2) return;
  if (lod === 1) {
    set(mb, S.red).box(-0.7, 2.38, 1.0, 0.7, 2.56, 1.35);
    both((s) =>
      set(mb, S.redPaint).box(s * 1.0 - 0.05, 0.82, -2.8, s * 1.0 + 0.05, 0.96, 1.2, s > 0 ? 'XyYzZ' : 'xyYzZ'),
    );
    return;
  }
  const w = 0.95;
  both((s) => {
    slab(mb, s, w, 0.84, 0.94, -2.72, 0.72, S.redPaint, 0.022);
    slab(mb, s, w, 0.84, 0.94, 0.8, 1.9, S.redPaint, 0.022);
    panel(mb, [s * w, 1.52, -1.86], (s * PI) / 2, pill(0.44, 0.44, 0.13), S.bluePaint, { off: 0.024 });
    slab(mb, s, w, 1.36, 1.68, -1.9, -1.82, S.white, 0.048);
    slab(mb, s, w, 1.48, 1.56, -2.02, -1.901, S.white, 0.048);
    slab(mb, s, w, 1.48, 1.56, -1.819, -1.7, S.white, 0.048);
    slab(mb, s, w, 1.3, 1.76, -1.2, 0.4, S.glassDark, 0.024);
  });
  lightbar(mb, 2.36, 1.1, 0.8, S.red, S.red, 0.15);
  lightbar(mb, 2.36, -2.4, 0.7, S.red, S.red, 0.1);
  rbox(mb, -0.42, 2.35, -1.2, 0.42, 2.49, -0.3, 0.05, S.white);
}
function keiTruck(mb, lod) {
  lorry(mb, lod, {
    L: 3.4,
    W: 1.48,
    r: 0.27,
    single: true,
    cab: { L: 1.38, H: 1.78, y0: 0.28, belt: 1.0, top: 1.6, slope: 0.36, lower: T },
    axles: [1.15, -0.95],
    y: 0.66,
    gap: 0.06,
    guard: false,
    rearY: 0.36,
    body(m, l, { w, y, z0, z1 }) {
      if (l === 2) return farBox(m, w, y - 0.1, y + 0.3, z0, z1, T);
      if (l === 1) {
        set(m, T).box(-w, y - 0.1, z0, w, y + 0.3, z1, 'xXzZ');
        return void set(m, S.wood).box(-w, y - 0.1, z0, w, y + 0.2, z1, 'Y');
      }
      tray(m, w, y - 0.02, z0, z1, 0.3, T, S.steel, 0.04);
      both((s) => {
        set(m, S.dark);
        for (const z of [z0 + 0.3, z1 - 0.4])
          m.box(s * (w + 0.012) - 0.012, y + 0.02, z, s * (w + 0.012) + 0.012, y + 0.2, z + 0.06, 'xXyYzZ');
      });
      set(m, S.steel);
      both((s) => m.box(s * (w - 0.1) - 0.02, y + 0.03, z1 - 0.12, s * (w - 0.1) + 0.02, 1.74, z1 - 0.08, 'xXzZ'));
      m.box(-w + 0.08, 1.74, z1 - 0.12, w - 0.08, 1.78, z1 - 0.08, 'xXyYzZ').box(
        -w + 0.12,
        1.3,
        z1 - 0.115,
        w - 0.12,
        1.34,
        z1 - 0.085,
        'yYzZ',
      ); // guard frame, then crates of vegetables
      for (const [x, z, h, c] of [
        [-0.42, -0.85, 0.24, S.greenPaint],
        [0.02, -0.85, 0.24, S.bluePaint],
        [0.44, -0.88, 0.24, S.greenPaint],
        [-0.4, -0.3, 0.26, S.bluePaint],
        [0.1, -0.32, 0.26, S.wood],
        [-0.4, -1.36, 0.24, S.wood],
      ]) {
        set(m, c).box(x - 0.19, y + 0.031, z - 0.24, x + 0.19, y + 0.03 + h, z + 0.24, 'xXzZ');
        blob(
          m,
          x,
          y + h,
          z,
          0.18,
          0.09,
          0.23,
          c === S.greenPaint ? S.orange : c === S.wood ? S.redPaint : plain(0x8cc66e, 60),
          6,
          3,
        );
      }
    },
  });
}
// --- airport and warehouse -----------------------------------------------------------------------------------------------------
function tug(mb, lod) {
  const w = 0.75;
  if (lod === 2) return farBox(mb, w, 0.2, 1.0, -1.45, 1.45, T);
  if (lod === 1) {
    set(mb, T).box(-w, 0.25, -1.45, w, 0.95, 1.45);
    set(mb, S.white).box(-0.65, 1.7, -0.95, 0.65, 1.8, 0.25, 'xXyYzZ');
    set(mb, S.glass).box(-0.65, 0.95, -0.95, 0.65, 1.7, 0.2, 'zZ');
    for (const z of [0.88, -0.9]) both((s) => wheelFar(mb, s * (w + 0.1), z, 0.3, 0.1, s, false));
    return;
  }
  const arches = [
    { z: 0.88, r: 0.3, ra: 0.37 },
    { z: -0.9, r: 0.33, ra: 0.4 },
  ];
  hull(mb, {
    w,
    z0: -1.45,
    z1: 1.45,
    H: 0.98,
    bow: 0.05,
    cr: 0.1,
    rr: 0.07,
    crown: 0.02,
    arches,
    marks: [[1.45, 'side']],
    rings: [
      ['sill', 0.22],
      ['band', 0.76],
    ],
    style: (b, t) => (b === 'band' && t !== 'front' ? S.dark : T),
  });
  both((s) => {
    wheel(mb, s * (w - 0.02), 0.88, 0.3, 0.22, s, { kind: 'steel' });
    wheel(mb, s * (w - 0.02), -0.9, 0.33, 0.24, s, { kind: 'steel' });
    set(mb, S.dark);
    for (const z of [0.2, -0.99])
      mb.beam([s * 0.6, 0.94, z], [s * 0.58, 1.68, z - (z > 0 ? 0.1 : 0)], 0.06, 0.06, false);
  });
  rbox(mb, -0.68, 1.67, -1.05, 0.68, 1.75, 0.22, 0.05, S.white, { floor: true });
  set(mb, S.under).box(-0.42, 0.18, -1.2, 0.42, 0.6, 1.2, 'xXyzZ');
  rbox(mb, -0.6, 0.97, -0.92, 0.6, 1.18, -0.42, 0.05, S.trim);
  rbox(mb, -0.6, 0.97, -0.98, 0.6, 1.55, -0.86, 0.04, S.trim);
  lampsBig(mb, w, 1.45, 0.05, 0.55, { w: 0.18, h: 0.14, r: 0.05 });
  set(mb, S.amber).cyl(0, 1.74, -0.7, 0.08, 0.14, 8);
  both((s) => set(mb, S.tail).box(s * 0.55 - 0.08, 0.5, -1.48, s * 0.55 + 0.08, 0.6, -1.45, 'xXyYz'));
  set(mb, S.dark).box(-0.1, 0.3, -1.66, 0.1, 0.42, -1.45, 'xXyYz');
  panel(mb, [0, 0.5, 1.45], 0, pill(0.7, 0.12), S.dark);
  rider(
    mb,
    {
      hip: [0.09, 1.25, -0.62],
      chest: [0, 1.38, -0.68],
      head: [0, 1.5, -0.64],
      hand: [0.2, 1.2, -0.2],
      knee: [0.13, 1.22, -0.22],
      foot: [0.13, 0.93, -0.1],
      elbow: [0.27, 1.22, -0.5],
    },
    { top: S.yellow },
  );
}
function pushback(mb, lod) {
  const w = 1.6,
    F = 4;
  if (lod === 2) return farBox(mb, w, 0.3, 1.3, -F, F, T);
  if (lod === 1) {
    set(mb, T).box(-w, 0.35, -F, w, 1.25, F);
    set(mb, S.glass).box(-1.3, 1.25, 2.1, 1.3, 1.95, 3.6, 'xXzZ');
    set(mb, S.white).box(-1.3, 1.25, 2.1, 1.3, 1.95, 3.6, 'Y');
    for (const z of [2.4, -2.4]) both((s) => wheelFar(mb, s * (w + 0.1), z, 0.52, 0.1, s, false));
    return;
  }
  hull(mb, {
    w,
    z0: -F,
    z1: F,
    H: 1.28,
    bow: 0.12,
    cr: 0.2,
    rr: 0.1,
    crown: 0.02,
    crear: 0.16,
    arches: [
      { z: 2.4, r: 0.52, ra: 0.6 },
      { z: -2.4, r: 0.52, ra: 0.6 },
    ],
    marks: [
      [F, 'side'],
      [1.5, 'mid'],
      [-1.5, 'side'],
    ],
    rings: [
      ['sill', 0.32],
      ['band', 0.6],
    ],
    style: (b, t) => (b === 'sill' ? S.trim : t === 'mid' ? { ...T, s: 34 } : T),
  });
  hull(mb, {
    w: 1.35,
    z0: 2.0,
    z1: 3.75,
    H: 2.05,
    bow: 0.08,
    cr: 0.1,
    rr: 0.09,
    crown: 0.03,
    marks: [
      [3.75, 'win'],
      [2.8, 'pil'],
      [2.7, 'win'],
    ],
    rings: [
      ['base', 1.24],
      ['glass', 1.38],
      ['head', 1.88],
    ],
    lean: [
      [1.2, 0],
      [2.05, -0.22],
    ],
    lz: 0.9,
    tw: 1.25,
    ty: 1.4,
    style: (b, t) => (b === 'glass' ? (t === 'pil' || t === 'rc' || t === 'fc' ? S.dark : S.glass) : S.white),
  });
  for (const z of [2.4, -2.4])
    both((s) => wheel(mb, s * (w - 0.03), z, 0.52, 0.45, s, { kind: 'steel', rim: 0.58, hub: S.white }));
  set(mb, S.under).box(-1.1, 0.25, -3.6, 1.1, 1.1, 3.6, 'xXyzZ');
  rbox(mb, -1.1, 1.24, -2.9, 1.1, 1.42, -0.2, 0.08, { ...T, s: 58 });
  set(mb, S.dark);
  for (let i = 0; i < 4; i++) mb.box(-0.8, 1.41, -2.5 + i * 0.55, 0.8, 1.45, -2.25 + i * 0.55, 'xXYzZ');
  lampsBig(mb, w, F, 0.12, 0.78, { w: 0.3, h: 0.2, r: 0.06 });
  both((s) => {
    set(mb, S.tail).box(s * 1.2 - 0.15, 0.75, -F - 0.04, s * 1.2 + 0.15, 0.88, -F, 'xXyYz');
    slab(mb, s, w, 0.92, 1.08, -1.4, 1.4, S.white, 0.022);
    limb(
      mb,
      [
        [s * 1.45, 1.24, 1.6, 0.025],
        [s * 1.45, 1.75, 1.6, 0.025],
        [s * 1.45, 1.75, 0.2, 0.025],
        [s * 1.45, 1.24, 0.2, 0.025],
      ],
      S.yellow,
      5,
      false,
    );
  });
  set(mb, S.amber).cyl(0.8, 2.02, 2.4, 0.1, 0.17, 8);
  set(mb, S.trim).box(-0.28, 0.45, F - 0.05, 0.28, 0.75, F + 0.22, 'xXyYZ');
  panel(mb, [0, 1.0, F], 0, pill(1.5, 0.1, 0, 3), S.dark, { off: 0.022 });
}
function forklift(mb, lod) {
  mb.push().translate(0, 0, -0.39);
  forkliftParts(mb, lod);
  mb.pop();
}
function forkliftParts(mb, lod) {
  const mast = 0.78;
  if (lod === 2) {
    farBox(mb, 0.55, 0.15, 1.1, -1.15, 0.9, T);
    return;
  }
  if (lod === 1) {
    set(mb, T).box(-0.55, 0.2, -1.15, 0.55, 1.05, 0.6);
    set(mb, S.trim)
      .box(-0.5, 2.05, -0.85, 0.5, 2.12, 0.5, 'xXyYzZ')
      .box(-0.36, 0.1, mast, 0.36, 2.0, mast + 0.12, 'xXYzZ')
      .box(-0.4, 0.06, 0.95, 0.4, 0.12, 1.9, 'xXYzZ');
    both((s) => {
      mb.box(s * 0.46 - 0.04, 1.05, -0.8, s * 0.46 + 0.04, 2.05, -0.72, 'xXzZ');
      wheelFar(mb, s * 0.65, 0.35, 0.33, 0.1, s, false);
      wheelFar(mb, s * 0.65, -0.8, 0.27, 0.1, s, false);
    });
    set(mb, S.bluePaint).box(-0.2, 1.05, -0.5, 0.2, 1.85, -0.15);
    return;
  }
  hull(mb, {
    w: 0.55,
    z0: -1.15,
    z1: 0.62,
    H: 0.98,
    bow: 0.02,
    cr: 0.06,
    rr: 0.09,
    crown: 0.02,
    crear: 0.2,
    arches: [
      { z: 0.17, r: 0.33, ra: 0.39 },
      { z: -0.74, r: 0.27, ra: 0.33 },
    ],
    marks: [
      [0.62, 'side'],
      [-0.45, 'back'],
    ],
    rings: [
      ['sill', 0.3],
      ['band', 0.72],
    ],
    style: (b, t) => (t === 'back' || t === 'rear' || t === 'rc' ? S.trim : T),
  });
  both((s) => {
    wheel(mb, s * 0.525, 0.17, 0.33, 0.2, s, { kind: 'cap', rim: 0.55 });
    wheel(mb, s * 0.525, -0.74, 0.27, 0.18, s, { kind: 'cap', rim: 0.55 });
    limb(
      mb,
      [
        [s * 0.46, 0.9, 0.5, 0.032],
        [s * 0.45, 2.06, 0.22, 0.032],
        [s * 0.45, 2.06, -0.82, 0.032],
        [s * 0.46, 0.9, -0.98, 0.032],
      ],
      S.dark,
      5,
      false,
    );
    set(mb, S.trim).box(s * 0.3 - 0.05, 0.08, mast - 0.06, s * 0.3 + 0.05, 2.15, mast + 0.1, 'xXyYzZ');
    set(mb, S.steel)
      .box(s * 0.28 - 0.06, 0.06, mast + 0.17, s * 0.28 + 0.06, 0.11, mast + 1.2, 'xXyYZ')
      .box(s * 0.28 - 0.06, 0.06, mast + 0.12, s * 0.28 + 0.06, 0.7, mast + 0.17, 'xXyYzZ');
    set(mb, S.head).box(s * 0.38 - 0.06, 1.78, 0.36, s * 0.38 + 0.06, 1.9, 0.44, 'xXyYzZ');
    set(mb, S.tail).box(s * 0.36 - 0.06, 0.78, -1.19, s * 0.36 + 0.06, 0.88, -1.12, 'xXyYz');
  });
  set(mb, S.dark);
  for (let i = 0; i < 6; i++) mb.box(-0.43, 2.05, -0.76 + i * 0.17, 0.43, 2.09, -0.7 + i * 0.17, 'yYzZ');
  set(mb, S.trim)
    .box(-0.26, 0.5, mast - 0.03, 0.26, 0.6, mast + 0.05, 'yYzZ')
    .box(-0.26, 2.0, mast - 0.03, 0.26, 2.1, mast + 0.05, 'yYzZ');
  rbox(mb, -0.24, 0.94, -0.72, 0.24, 1.08, -0.2, 0.05, S.dark);
  rbox(mb, -0.24, 1.0, -0.8, 0.24, 1.42, -0.68, 0.04, S.dark, { floor: true });
  set(mb, S.amber).cyl(-0.28, 2.06, -0.7, 0.05, 0.11, 7);
  set(mb, S.under).box(-0.3, 0.12, -0.9, 0.3, 0.6, 0.5, 'xXyzZ');
  rider(
    mb,
    {
      hip: [0.09, 1.16, -0.44],
      chest: [0, 1.5, -0.46],
      head: [0, 1.8, -0.43],
      hand: [0.13, 1.36, 0.02],
      knee: [0.14, 1.14, -0.02],
      foot: [0.14, 0.92, 0.1],
      elbow: [0.28, 1.34, -0.26],
    },
    { top: S.bluePaint, helmet: S.white },
  );
  limb(
    mb,
    [
      [0, 0.96, 0.32, 0.03],
      [0, 1.32, 0.1, 0.025],
    ],
    S.dark,
    5,
  );
  set(mb, S.wood).box(-0.5, 0.115, mast + 0.24, 0.5, 0.24, mast + 1.2, 'xXyYzZ');
  rbox(mb, -0.44, 0.241, mast + 0.28, 0.44, 0.86, mast + 1.14, 0.03, plain(0xd9b98c, 100));
}

const WHITES = [0xf7f7f3, 0xeef1f3, 0xf7f7f3, 0xa9cdec, 0xf3dfa8, 0xbfe0cf],
  CABS = [0xf7f7f3, 0x86b2ea, 0xf0897c, 0xa9cdf0, 0xf7f7f3, 0xa2d6b6, 0xf5dc8e],
  HEAVY = [0xf5d668, 0xf4b56e, 0xf7f7f3, 0x9cc4ee, 0xa2d6b6];
const def = (kind, size, build, o = {}) => ({
  kind,
  size,
  build,
  cast: true,
  lamps: { head: [size[0] * 0.38, 0.72, size[2] / 2], tail: [size[0] * 0.4, 0.62, -size[2] / 2] },
  ...o,
});
const truck = (t, H, tint, o) => def('truck', [t.W, H, t.L], (mb, lod) => lorry(mb, lod, t), { tint, ...o });
const pipes = (mb, lod, k) => {
  const { w, y, z0, z1 } = k;
  if (lod === 2) return farBox(mb, w, y - 0.16, y + 0.55, z0, z1, S.steel);
  if (lod === 1) {
    set(mb, S.trim).box(-w, y - 0.16, z0, w, y, z1, 'xXYzZ');
    set(mb, S.steel).box(-w + 0.3, y, z0 + 0.4, w - 0.3, y + 0.6, z1 - 0.4);
    return;
  }
  flatDeck(mb, w, y, z0, z1);
  set(mb, S.steel).box(-w, y, z1 - 0.08, w, y + 1.0, z1, 'xXYzZ');
  for (const z of [z0 + 0.9, (z0 + z1) / 2, z1 - 1.0])
    set(mb, S.wood).box(-w + 0.25, y, z - 0.06, w - 0.25, y + 0.1, z + 0.06, 'xXYzZ');
  for (const [x, yy] of [
    [-0.6, 0.27],
    [-0.24, 0.27],
    [0.12, 0.27],
    [0.48, 0.27],
    [-0.42, 0.58],
    [-0.06, 0.58],
  ])
    limb(
      mb,
      [
        [x, y + yy, z0 + 0.35, 0.165],
        [x, y + yy, z1 - 0.35, 0.165],
      ],
      yy > 0.5 ? ALU : S.steel,
      7,
    );
  for (const z of [z0 + 1.6, z1 - 1.7])
    set(mb, S.yellow).box(-0.8, y + 0.76, z - 0.04, 0.68, y + 0.79, z + 0.04, 'xXYzZ');
};
export const props = {
  truck_kei: def('truck', [1.48, 1.78, 3.4], keiTruck, { tint: [0xf7f7f3, 0xf7f7f3, 0xd3d9de, 0xa9cdec, 0xbfe0cf] }),
  truck_box: truck({ ...BOX4, body: boxBody(3.05, 12) }, 3.05, WHITES),
  truck_fridge: truck({ ...BOX4, gap: 0.42, body: boxBody(3.15, 47, { fridge: true, band: 0.16 }) }, 3.15, WHITES),
  truck_wing: truck({ ...T10, body: boxBody(3.75, 23, { band: 0.24 }) }, 3.75, CABS),
  truck_flatbed: truck({ ...T8, body: pipes }, 2.95, CABS),
  truck_dump: truck({ ...T8, body: dump }, 2.95, HEAVY),
  truck_mixer: truck({ ...T8, back: 0.24, body: mixer }, 3.7, [0xf7f7f3, 0xf5d668, 0x9cc4ee, 0xa2d6b6, 0xf4b56e]),
  truck_crane: truck(
    {
      L: 11.4,
      W: 2.5,
      r: 0.5,
      seg: 11,
      guard: false,
      cab: { ...CAB10, H: 2.7, belt: 1.5, top: 2.4 },
      axles: [4.3, -2.2, -3.55],
      y: 1.2,
      body: craneBody,
    },
    3.5,
    HEAVY,
  ),
  truck_trailer: def('truck', [2.5, 3.8, 16.5], (mb, lod) => semi(mb, lod, boxBody(3.8, 29, { band: 0.12 })), {
    tint: CABS,
  }),
  truck_container: def(
    'truck',
    [2.5, 3.9, 16.5],
    (mb, lod) =>
      semi(mb, lod, (m, l, k) => {
        if (!l) flatDeck(m, 0.6, k.y, k.z0 + 0.02, k.z1 - 0.1, S.trim);
        container(m, l, k.w, k.y + 0.02, l === 2 ? k.z0 : -7.05, 5.14, 3.9, T, 20);
      }),
    { tint: [0x7fabe2, 0xe98a70, 0x8fcca9, 0xe3e7ea, 0xf4cd78, 0x93acce] },
  ),
  truck_tanker: def('truck', [2.5, 3.32, 16.5], (mb, lod) => semi(mb, lod, tank), { tint: CABS }),
  truck_carrier: def('truck', [2.5, 3.65, 16.5], (mb, lod) => semi(mb, lod, carrier, { ty: 0.76 }), { tint: CABS }),
  truck_food: truck(
    {
      L: 5.9,
      W: 2.1,
      r: 0.38,
      cab: { ...CAB4, L: 1.55, lower: T },
      axles: [2.05, -1.6],
      y: 0.9,
      gap: 0.04,
      guard: false,
      body: foodBody,
    },
    2.75,
    [0x8fd0c4, 0xf4a58c, 0xf5d57e, 0xa6d6ee, 0xf2b3c4],
    { parked: true },
  ),
  garbage_truck: truck(
    { L: 6.6, W: 2.15, r: 0.4, cab: CAB4, axles: [2.25, -1.45], y: 0.95, guard: false, rearY: 0.36, body: garbage },
    2.6,
    [0x9ad0ee, 0xa6dcb8, 0xf7f7f3, 0xf5dfa2],
  ),
  firetruck: truck(
    {
      L: 7.4,
      W: 2.35,
      r: 0.48,
      cab: { ...CAB10, L: 3.05, H: 2.72, belt: 1.55, top: 2.4, slope: 0.24, body: RED, lower: S.white, crew: true },
      axles: [2.45, -1.75],
      y: 1.1,
      gap: 0.05,
      back: 0.14,
      guard: false,
      body: (mb, lod, k) => {
        fireBody(mb, lod, { ...k, ax: [-1.75] });
        if (lod < 2) lod ? set(mb, S.red).box(-0.8, 2.72, 2.4, 0.8, 2.9, 2.8) : lightbar(mb, 2.7, 2.55, 0.95);
      },
    },
    2.85,
  ),
  firetruck_ladder: truck(
    {
      L: 11,
      W: 2.5,
      r: 0.5,
      seg: 11,
      cab: { ...CAB10, L: 2.5, H: 2.5, belt: 1.45, top: 2.2, slope: 0.22, body: RED, lower: S.white },
      axles: [4.1, -2.1, -3.4],
      y: 1.1,
      gap: 0.05,
      back: 0.14,
      guard: false,
      body: (mb, lod, k) => {
        fireBody(mb, lod, { ...k, ax: [-2.1, -3.4] }, true);
        if (lod < 2)
          lod ? 0 : both((s) => rbox(mb, s * 0.92 - 0.2, 2.47, 4.1, s * 0.92 + 0.2, 2.64, 4.42, 0.05, S.red));
      },
    },
    3.45,
  ),
  ambulance: def('service', [1.9, 2.55, 5.65], ambulance),
  police: def('service', [1.8, 1.65, 4.7], police),
  airport_tug: def('airport', [1.5, 1.88, 3.1], tug, { tint: [0xf7f7f3, 0xf2cf4c, 0x7fb0e6] }),
  airport_pushback: def('airport', [3.2, 2.2, 8.25], pushback, { tint: [0xf7f7f3, 0xf2cf4c, 0xf7f7f3, 0x7fb0e6] }),
  forklift: def('yard', [1.12, 2.17, 3.15], forklift, { tint: [0xf4b56e, 0xf5d668, 0x9cc4ee, 0xa2d6b6] }),
};
