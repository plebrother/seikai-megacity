// Passenger car generator: a tub (bumpers, wings, bonnet) and a glass house, both lofted from the numbers of a spec.
import {
  S,
  paint,
  plain,
  curve,
  lerp,
  shell,
  panel,
  pill,
  mirrorCols,
  both,
  wheel,
  wheelFar,
  arch,
  liner,
  blob,
  limb,
  rbox,
  set,
  numberPlate,
} from './vehicles.kit.js';

const PI = Math.PI;
// Spec: L W H length, width, height; sill; r wheel radius, ra arch radius; zf zr axles; deck [[z, height]...] rear to front (boot, belt line, bonnet);
// nose / tail: how far the top edge leans back; bow: plan curvature; cab { z0 z1 at the belt, t0 t1 at the roof, w tw half widths, b B-pillar, c end of the side window }.
const NOSE = [0.05, 0, 0.012, 0.05, 0.14],
  TAIL = [0.05, 0, 0.01, 0.035, 0.1];
export function car(mb, lod, c) {
  return lod === 0 ? near(mb, c) : lod === 1 ? mid(mb, c) : far(mb, c);
}

function near(mb, c) {
  const w = c.W / 2 - 0.012,
    F = c.L / 2 - 0.0,
    R = -c.L / 2,
    bow = c.bow ?? 0.1,
    cd = c.cd ?? 0.14,
    ra = c.ra ?? c.r + 0.055,
    deck = (z) => curve(c.deck, z),
    lip = c.sill + 0.03;
  const side = (z, tag) => ({ x: w, z, lo: c.sill, tag });
  const plan = [
    { x: 0, z: F, lo: lip, tag: 'nose' },
    { x: w * 0.52, z: F - bow * 0.3, lo: lip, tag: 'nose' },
    { x: w * 0.84, z: F - bow, lo: lip, tag: 'corner' },
    { x: w - 0.012, z: F - bow - cd * 0.55, lo: lip, tag: 'corner' },
    ...arch(c.zf, c.r, ra, c.sill, 5).map((p) => ({ x: w, ...p })),
    side(c.zf - ra - 0.07, 'door1'),
    side(c.cab.b, c.doors === 2 ? 'after' : 'door2'),
    ...arch(c.zr, c.r, ra, c.sill, 5).map((p) => ({ x: w, ...p })),
    { x: w - 0.012, z: R + bow + cd * 0.55, lo: lip, tag: 'corner' },
    { x: w * 0.84, z: R + bow, lo: lip, tag: 'tail' },
    { x: w * 0.52, z: R + bow * 0.3, lo: lip, tag: 'tail' },
    { x: 0, z: R, lo: lip, tag: 'end' },
  ];
  const nose = c.nose || NOSE,
    tail = c.tail || TAIL,
    mid0 = c.cab.z0 + 0.14,
    mid1 = c.cab.z1 - 0.16;
  const ring = (k, y, out) => (p) => {
    const s = Math.max(0, p.nz),
      t = Math.max(0, -p.nz),
      d = -(out[0] * Math.abs(p.nx) + nose[k] * s + tail[k] * t);
    return [Math.max(0, p.x + p.nx * d), Math.max(y(p), p.lo + k * 0.036), p.z + p.nz * d];
  };
  const sh = c.shoulder ?? 0.075,
    low = (p) => ring(0, () => p.lo, [p.lo > c.sill + 0.05 ? -0.006 : 0.03])(p),
    top = ring(4, (p) => deck(p.z), [sh]),
    cr = c.crown ?? 0.035,
    rise = (z) =>
      cr * Math.min(1, Math.max(0, F - nose[4] - 0.04 - z) / 0.45, Math.max(0, z - R - tail[4] - 0.04) / 0.3);
  const R0 = [
    ['sill', low],
    ['side', ring(1, () => c.sill + 0.13, [0])],
    ...(c.lower ? [['waist', ring(2, (p) => lerp(c.sill, deck(p.z), 0.56), [-0.01])]] : []),
    ['shoulder', ring(3, (p) => deck(p.z) - 0.075, [0.004])],
    ['edge', top],
    [
      'deck',
      (p) => {
        const q = top(p);
        return [q[0] * 0.7, q[1] + rise(q[2]) * 0.6, q[2]];
      },
    ],
    [
      'ridge',
      (p) => {
        const q = top(p);
        return [0, q[1] + rise(q[2]), q[2]];
      },
    ],
  ];
  const seed = { nose: 82, corner: 10, arch: 10, after: 10, door1: 34, door2: 58, tail: 82 },
    P = {},
    pt = (s) => (P[s] ||= paint(s)),
    lowS = c.low || S.trim,
    two = c.lower; // two: paint of the lower half (police)
  shell(mb, {
    plan,
    rings: R0.map((r) => r[1]),
    cap: 'ridge',
    style: (k, i) => {
      const b = R0[k][0],
        t = plan[i].tag,
        m = (plan[i].z + plan[i + 1].z) / 2;
      if (b === 'sill' && (c.clad || t === 'nose' || t === 'tail')) return lowS;
      if (b === 'edge' || b === 'deck') {
        if (b === 'deck' && Math.max(plan[i].z, plan[i + 1].z) < mid1 && Math.min(plan[i].z, plan[i + 1].z) > mid0)
          return null;
        return m > c.cab.t1 ? c.hood || pt(34) : m < c.cab.t0 ? pt(34) : pt(10);
      }
      if (two && (b === 'sill' || b === 'side')) return { ...two, s: seed[t] };
      return b !== 'sill' && b !== 'side' && (t === 'nose' || t === 'tail') ? pt(10) : pt(seed[t]);
    },
  });
  liner(mb, plan, low, 0.3);
  set(mb, S.under).box(
    -w + 0.29,
    c.sill - 0.03,
    c.zr - ra - 0.06,
    w - 0.29,
    c.sill + c.r + 0.1,
    c.zf + ra + 0.06,
    'xXyzZ',
  );
  if (c.open) openCabin(mb, c, deck, w);
  else cabin(mb, c, deck);
  const wz = [c.zf, c.zr];
  for (const z of wz)
    both((s) =>
      wheel(mb, s * (w - 0.022), z, c.r, 0.2, s, { kind: c.wheel || 'star', rim: c.rim ?? 0.7, hub: c.hub || S.rim }),
    );
  details(mb, c, { w, F, R, bow, deck });
}

const cabFn = (c, deck) => {
  const q = c.cab,
    H = c.H - (q.crown ?? 0.045),
    wf = q.wf ?? 0.84,
    m =
      (f, d = 0) =>
      (p) => {
        const x = p.x * lerp(1, q.tw / q.w, f),
          z = lerp(p.z, q.t0 + ((p.z - q.z0) / (q.z1 - q.z0)) * (q.t1 - q.t0), f);
        return [Math.max(0, x - p.nx * d), z - p.nz * d];
      };
  const at = (f, y, d) => {
      const g = m(f, d);
      return (p) => {
        const [x, z] = g(p);
        return [x, y(p), z];
      };
    },
    belt = (p) => deck(p.z),
    e = H - 0.055;
  return { H, wf, e, at, belt };
};

function cabin(mb, c, deck) {
  const q = c.cab,
    { H, wf, e, at, belt } = cabFn(c, deck),
    w = q.w,
    cp = q.corner ?? 0.1,
    bow = q.bow ?? 0.07;
  const plan = [
    { x: 0, z: q.z1 },
    { x: w * 0.5, z: q.z1 - bow * 0.3 },
    { x: w - 0.075, z: q.z1 - bow - 0.03 },
    { x: w, z: q.z1 - bow - cp - 0.03 },
    { x: w, z: q.b + 0.04 },
    { x: w, z: q.b - 0.04 },
    { x: w, z: q.c },
    { x: w, z: q.z0 + cp + 0.04 },
    { x: w - 0.075, z: q.z0 + 0.05 },
    { x: 0, z: q.z0 },
  ];
  const roof = c.roof || paint(10),
    body = paint(10),
    top = at(1, () => H - 0.012, 0.07),
    pil = q.pillar || body,
    gl = c.glass || S.glass,
    dome = (z) =>
      (c.H - H + 0.012) *
      Math.min(1, Math.max(0, q.t1 - bow * 0.3 - 0.05 - z) / 0.3, Math.max(0, z - q.t0 - 0.05) / 0.2);
  const band = (i) =>
    i < 2 || i === 3 || i === 5
      ? gl
      : i === 4
        ? S.dark
        : i === 2
          ? pil
          : i === 8
            ? q.blind
              ? body
              : gl
            : i === 6 && q.dpillar
              ? q.dpillar
              : body;
  shell(mb, {
    plan,
    cap: 'ridge',
    crease: 42,
    rings: [
      at(0, (p) => belt(p) - 0.06, 0),
      at(0.02, (p) => belt(p) + 0.035, 0),
      at(wf, (p) => lerp(belt(p), e, wf), 0),
      at(1, () => e, 0),
      top,
      (p) => {
        const t = top(p);
        return [t[0] * 0.55, H - 0.012 + dome(t[2]) * 0.7, t[2]];
      },
      (p) => {
        const t = top(p);
        return [0, H - 0.012 + dome(t[2]), t[2]];
      },
    ],
    style: (k, i) =>
      k === 0 ? (i < 2 || i === 8 ? S.dark : body) : k === 1 ? band(i) : k === 2 ? c.roof || body : roof,
  });
}
function openCabin(mb, c, deck, w) {
  // roadster: raked screen, seats, steering wheel on the right
  const q = c.cab,
    y = deck(0),
    z = q.z1 - 0.06;
  set(mb, plain(0x6b5a52, 60));
  const iw = q.w - 0.06;
  mb.quad([-iw, y + 0.06, q.z0 + 0.2], [-iw, y + 0.06, z - 0.05], [iw, y + 0.06, z - 0.05], [iw, y + 0.06, q.z0 + 0.2]);
  limb(
    mb,
    [
      [-iw - 0.03, y + 0.03, z, 0.028],
      [-q.tw, c.H - 0.05, q.t1, 0.024],
      [q.tw, c.H - 0.05, q.t1, 0.024],
      [iw + 0.03, y + 0.03, z, 0.028],
    ],
    S.dark,
    5,
  );
  set(mb, S.glass);
  const a = [-iw + 0.02, y + 0.03, z],
    b = [iw - 0.02, y + 0.03, z],
    d = [q.tw - 0.05, c.H - 0.07, q.t1],
    e = [-q.tw + 0.05, c.H - 0.07, q.t1];
  mb.quad(a, b, d, e);
  mb.quad(b, a, e, d);
  const seat = plain(0xd9a878, 90);
  both((s) => {
    rbox(mb, s * 0.36 - 0.24, y + 0.061, q.t0 - 0.02, s * 0.36 + 0.24, y + 0.34, q.t0 + 0.16, 0.06, seat);
    blob(mb, s * 0.36, y + 0.38, q.t0 + 0.06, 0.13, 0.08, 0.06, seat, 6, 4);
  });
  const n = 8,
    sw = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * PI * 2;
    sw.push([-0.36 + Math.cos(t) * 0.16, y + 0.2 + Math.sin(t) * 0.14, z - 0.42 - Math.sin(t) * 0.05, 0.016]);
  }
  limb(mb, sw, S.dark, 4, false);
}

function details(mb, c, { w, F, R, bow, deck }) {
  const d = c.det || {},
    ny = deck(F),
    ty = deck(R),
    hd = { y: ny - 0.13, x: 0.72, w: 0.3, h: 0.13, a: 0.42, r: 0.05, skew: 0.03, ...d.head },
    tl = { y: ty - 0.16, x: 0.76, w: 0.24, h: 0.16, a: 0.45, r: 0.04, skew: 0, ...d.tail };
  both((s) => {
    panel(
      mb,
      [s * w * hd.x, hd.y, F - bow * 0.7],
      s * hd.a,
      mirrorCols(pill(hd.w, hd.h, hd.r, 2, hd.skew), s),
      S.head,
      { rim: S.chrome, bow: 0.012, rows: 3 },
    );
    panel(
      mb,
      [s * w * tl.x, tl.y, R + bow * 0.7],
      PI - s * tl.a,
      mirrorCols(pill(tl.w, tl.h, tl.r, 2, tl.skew), -s),
      S.tail,
      { bow: 0.01 },
    );
    if (d.fog !== false)
      panel(mb, [s * w * 0.7, c.sill + 0.2, F - bow * 0.6], s * 0.3, pill(0.12, 0.06), S.reverse, { off: 0.022 });
    if (d.revb !== false)
      panel(mb, [s * w * 0.62, c.sill + 0.2, R + bow * 0.5], PI - s * 0.2, pill(0.16, 0.045), S.blink, { off: 0.022 });
    for (const z of d.handles || [c.cab.b + 0.14, c.cab.c + 0.12])
      panel(mb, [s * w, deck(z) - (d.hy ?? 0.12), z], (s * PI) / 2, pill(0.19, 0.034), d.handle || paint(130), {
        off: 0.03,
      });
    panel(
      mb,
      [s * w, c.sill + 0.42, c.zf - (c.ra ?? c.r + 0.055) - 0.02 + 0.0],
      (s * PI) / 2,
      pill(0.07, 0.032),
      S.blink,
      { off: 0.021 },
    );
    const mz = c.cab.z1 - (d.mz ?? 0.34),
      my = deck(mz) + 0.11,
      mx = c.cab.w;
    blob(mb, s * (mx + 0.115), my, mz, 0.105, 0.075, 0.055, (k) => d.mirror || (k < 1 ? S.dark : paint(34)), 6, 3);
    set(mb, S.dark).beam([s * (mx - 0.03), my - 0.05, mz], [s * (mx + 0.08), my - 0.035, mz], 0.05, 0.03, false);
    set(mb, S.dark);
    if (!c.open && d.wiper !== false) {
      const q = c.cab,
        z = q.z1 - 0.05,
        y = deck(z);
      panel(
        mb,
        [s * 0.3 - 0.06, y + 0.11, z],
        0,
        [
          [-0.26, -0.045, -0.022],
          [0.24, 0.035, 0.057],
        ],
        S.dark,
        { off: 0.027 },
      );
    }
  });
  if (d.grille !== null) {
    const g = { y: ny - 0.13, w: w * 0.86, h: 0.1, st: S.dark, ...d.grille };
    panel(mb, [0, g.y, F], 0, pill(g.w, g.h, 0.03, 3), g.st, { off: 0.022, rim: g.rim });
    if (d.badge !== false) panel(mb, [0, g.y + (d.by ?? 0), F], 0, pill(0.11, 0.055), S.chrome, { off: 0.045 });
  }
  if (d.intake !== null) {
    const g = { y: c.sill + 0.19, w: w * 1.0, h: 0.1, ...d.intake };
    panel(mb, [0, g.y, F], 0, pill(g.w, g.h, 0.035, 3), S.dark, { off: 0.022 });
  }
  numberPlate(mb, [0, d.pf ?? c.sill + 0.2, F], 0, c.plate, 0.055);
  numberPlate(mb, [0, d.pr ?? ty - 0.2, R], PI, c.plate);
  if (d.garnish) panel(mb, [0, (d.pr ?? ty - 0.2) + 0.12, R], PI, pill(0.6, 0.035, 0.01, 2), S.chrome, { off: 0.024 });
  if (d.lightbar) panel(mb, [0, tl.y, R], PI, pill(w * 1.1, 0.045, 0.01, 4), S.tail, { off: 0.022 });
  if (d.exhaust)
    both(
      (s) =>
        (s > 0 || d.exhaust > 1) &&
        limb(
          mb,
          [
            [s * w * 0.6, c.sill + 0.02, R + 0.22, 0.035],
            [s * w * 0.6, c.sill + 0.02, R + 0.015, 0.035],
          ],
          S.steel,
          5,
        ),
    );
  const q = c.cab;
  if (!c.open && d.fin !== false) {
    set(mb, c.roof || paint(34));
    const z = q.t0 + 0.28,
      y = c.H - 0.02;
    mb.tri([0.022, y, z - 0.07], [0.022, y, z + 0.1], [0, y + 0.075, z - 0.07]);
    mb.tri([-0.022, y, z + 0.1], [-0.022, y, z - 0.07], [0, y + 0.075, z - 0.07]);
    mb.tri([-0.022, y, z - 0.07], [0.022, y, z - 0.07], [0, y + 0.075, z - 0.07]);
    mb.tri([0.022, y, z + 0.1], [-0.022, y, z + 0.1], [0, y + 0.075, z - 0.07]);
  }
  if (d.rails)
    both((s) =>
      limb(
        mb,
        [
          [s * (q.tw - 0.1), c.H - 0.05, q.t0 + 0.2, 0.018],
          [s * (q.tw - 0.1), c.H + 0.025, q.t0 + 0.34, 0.018],
          [s * (q.tw - 0.1), c.H + 0.025, q.t1 - 0.5, 0.018],
          [s * (q.tw - 0.1), c.H - 0.05, q.t1 - 0.36, 0.018],
        ],
        S.steel,
        4,
        false,
      ),
    );
  if (d.spoiler) {
    const s = d.spoiler;
    rbox(mb, -s.w, s.y, s.z, s.w, s.y + 0.04, s.z + s.d, 0.02, s.st || paint(34), { floor: true });
    if (s.legs)
      both((q2) =>
        set(mb, S.dark).box(
          q2 * s.w * 0.6 - 0.025,
          s.y - s.legs,
          s.z + 0.05,
          q2 * s.w * 0.6 + 0.025,
          s.y,
          s.z + 0.16,
          'xXzZ',
        ),
      );
  }
}

function mid(mb, c) {
  const w = c.W / 2,
    F = c.L / 2,
    R = -F,
    ra = c.ra ?? c.r + 0.055,
    deck = (z) => curve(c.deck, z),
    q = c.cab,
    pb = paint(10),
    low = c.lower ? { ...c.lower, s: 10 } : pb;
  const A = (z) => [
    { x: w, z: z + ra, lo: c.sill },
    { x: w, z: z + ra * 0.62, lo: c.r + ra * 0.86 },
    { x: w, z: z - ra * 0.62, lo: c.r + ra * 0.86 },
    { x: w, z: z - ra, lo: c.sill },
  ];
  const plan = [
      { x: w * 0.55, z: F, lo: c.sill },
      { x: w - 0.02, z: F - 0.2, lo: c.sill },
      ...A(c.zf),
      ...A(c.zr),
      { x: w - 0.02, z: R + 0.2, lo: c.sill },
      { x: w * 0.55, z: R, lo: c.sill },
    ],
    n = plan.length;
  if (F - 0.2 < c.zf + ra) plan[1].z = c.zf + ra + 0.04;
  if (R + 0.2 > c.zr - ra) plan[n - 2].z = c.zr - ra - 0.04;
  shell(mb, {
    plan,
    rings: [
      (p) => [p.x, p.lo, p.z],
      (p) => [p.x, Math.max(p.lo + 0.03, lerp(c.sill, deck(p.z), 0.6)), p.z],
      (p) => [p.x - Math.abs(p.nx) * 0.07, deck(p.z), p.z - p.nz * 0.1],
    ],
    style: (k, i) =>
      k === 'cap'
        ? plan[i].z < q.z1 - 0.2 && plan[i + 1].z > q.z0 + 0.2
          ? null
          : c.hood || pb
        : k === 1 && i === 0
          ? S.head
          : k === 1 && i === n - 2
            ? S.tail
            : k === 0
              ? low
              : pb,
  });
  const { e, at, belt } = cabFn(c, deck),
    cp = [
      { x: q.w - 0.2, z: q.z1 },
      { x: q.w, z: q.z1 - 0.25 },
      { x: q.w, z: q.z0 + 0.2 },
      { x: q.w - 0.2, z: q.z0 },
    ],
    gl = c.glass || S.glass;
  if (!c.open)
    shell(mb, {
      plan: cp,
      rings: [at(0, (p) => belt(p) - 0.025, 0), at(1, () => e + 0.03, 0)],
      style: (k, i) => (k === 'cap' ? c.roof || pb : i === 1 || i === -1 || i === 0 ? gl : q.blind ? pb : gl),
    });
  else
    set(mb, S.glass).quad(
      [-q.w, deck(q.z1) - 0.02, q.z1],
      [q.w, deck(q.z1) - 0.02, q.z1],
      [q.tw, c.H, q.t1],
      [-q.tw, c.H, q.t1],
    );
  set(mb, S.under).box(-w + 0.24, 0.13, R + 0.3, w - 0.24, c.sill + 0.3, F - 0.3, 'xX');
  for (const z of [c.zf, c.zr]) both((s) => wheelFar(mb, s * (w - 0.06), z, c.r, 0.2, s, false, c.lower ? 5 : 6));
}
export function farBox(mb, w, y0, y1, z0, z1, st, faces = 'xXYzZ') {
  set(mb, st).box(-w, y0, z0, w, y1, z1, faces);
}
function far(mb, c) {
  const w = c.W / 2,
    F = c.L / 2,
    q = c.cab,
    d = (curve(c.deck, F) + curve(c.deck, 0)) / 2;
  farBox(mb, w, 0.2, d, -F, F, paint(10));
  if (!c.open) {
    const a = [-q.w, q.w],
      t = c.H,
      P = (x, z, f) => [f ? (x * q.tw) / q.w : x, f ? t : d, z];
    set(mb, c.glass || S.glass);
    mb.quad(P(a[0], q.z1), P(a[1], q.z1), P(a[1], q.t1, 1), P(a[0], q.t1, 1));
    mb.quad(P(a[1], q.z1), P(a[1], q.z0), P(a[1], q.t0, 1), P(a[1], q.t1, 1));
    mb.quad(P(a[1], q.z0), P(a[0], q.z0), P(a[0], q.t0, 1), P(a[1], q.t0, 1));
    mb.quad(P(a[0], q.z0), P(a[0], q.z1), P(a[0], q.t1, 1), P(a[0], q.t0, 1));
    set(mb, c.roof || paint(10)).quad(P(a[0], q.t1, 1), P(a[1], q.t1, 1), P(a[1], q.t0, 1), P(a[0], q.t0, 1));
  }
}
