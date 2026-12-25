// Traffic signals. The lenses carry the switching times of their junction in the vertex colour (core/signals.js lampCode), so the
// layer builds them straight into the cell mesh with the functions below; the props are samples and the plain poles.
import { M } from '../../core/matids.js';
import { signalPlan, lampCode } from '../../core/signals.js';
import { beam, withBeam } from './street.kit.js';
const BODY = 0xcdd6da,
  BACK = 0x55627c,
  POLE = 0xb4bfc7,
  G0 = -0.3,
  HOOD = 0xa9b4bc;
/** Disc facing +z, centre (x,y,z). */
function disc(mb, x, y, z, r, seg) {
  const p = Array.from({ length: seg }, (_, i) => {
    const a = (i / seg) * Math.PI * 2;
    return mb.v(x + Math.cos(a) * r, y + Math.sin(a) * r, z, 0, 0, 1, Math.cos(a), Math.sin(a));
  });
  for (let i = 1; i < seg - 1; i++) mb.i3(p[0], p[i], p[i + 1]);
}
const lens = (mb, c) => mb.color(c.color).mat(M.SIGNAL_LAMP, c.p0, c.p1);
/** Visor over a lens: part of a tube open at the front, seen from both sides. */
function hood(mb, x, y, z, r, d) {
  const n = 6,
    a0 = -0.15,
    a1 = Math.PI + 0.15;
  mb.use(HOOD);
  for (let i = 0; i < n; i++) {
    const a = a0 + ((a1 - a0) * i) / n,
      b = a0 + ((a1 - a0) * (i + 1)) / n,
      A = [x + Math.cos(a) * r, y + Math.sin(a) * r],
      B = [x + Math.cos(b) * r, y + Math.sin(b) * r],
      k = 0.93,
      C = [x + Math.cos(a) * r * k, y + Math.sin(a) * r * k],
      D = [x + Math.cos(b) * r * k, y + Math.sin(b) * r * k];
    mb.quad([A[0], A[1], z + d], [A[0], A[1], z], [B[0], B[1], z], [B[0], B[1], z + d]);
    mb.quad([C[0], C[1], z], [C[0], C[1], z + d], [D[0], D[1], z + d], [D[0], D[1], z]);
    mb.quad([C[0], C[1], z + d], [A[0], A[1], z + d], [B[0], B[1], z + d], [D[0], D[1], z + d]);
  }
}

/** Horizontal three lens head, centre (x,y,z), facing +z: green on the kerb side (left), red towards the middle of the road. */
export function carHead(mb, lod, x, y, z, plan, arm) {
  const C = [0, 1, 2].map((k) => lampCode(plan, arm, k));
  mb.use(BODY).cbox(x, y - 0.23, z, 1.3, 0.46, 0.16, 'xXyYzZ');
  if (lod) {
    C.forEach((c, k) => {
      lens(mb, c);
      disc(mb, x + (k - 1) * 0.42, y, z + 0.2, 0.17, 5);
    });
    return;
  }
  mb.use(BACK).cbox(x, y - 0.19, z + 0.09, 1.24, 0.38, 0.04, 'xXyYZ');
  C.forEach((c, k) => {
    const X = x + (k - 1) * 0.42;
    lens(mb, c);
    disc(mb, X, y, z + 0.13, 0.15, 14);
    hood(mb, X, y, z + 0.11, 0.178, 0.2);
  });
}
/** Pole with an arm of length len over the road (dir 1: towards local +x, the driver's right; -1: towards -x) and a head near its end. The front (+z) looks at the approaching traffic. */
export function mast(mb, lod, { len, dir = 1, y = 5.75, plan, arm, extra = 0, box = false }) {
  const h = y + 0.85,
    e = dir * len;
  mb.use(POLE).cyl(0, G0, 0, 0.12, h - G0, lod ? 4 : 10, { r1: 0.085, cap: !lod });
  if (lod) {
    beam(mb, [0, y + 0.42, 0], [e, y + 0.5, 0], 0.08, 0.08, false);
  } else {
    mb.tube(
      [
        [dir * 0.05, y + 0.32, 0],
        [dir * Math.min(1, len * 0.3), y + 0.42, 0],
        [e, y + 0.46, 0],
      ],
      0.045,
      6,
    );
    mb.tube(
      [
        [dir * 0.05, y - 0.1, 0],
        [dir * Math.min(1.1, len * 0.35), y + 0.4, 0],
      ],
      0.028,
      5,
    );
    mb.cbox(0, 0.8, 0.13, 0.13, 0.34, 0.06, 'xXyYZ');
    mb.use(0x9aa5ae).cyl(0, G0, 0, 0.19, 0.4 - G0 - 0.15, 10, { r1: 0.17 });
    if (box) {
      mb.use(0xd5dadd).cbox(0, 1.75, -0.22, 0.42, 0.72, 0.26, 'xXyYzZ');
      mb.use(0xb7c0c6).cbox(0, 1.82, -0.36, 0.34, 0.58, 0.03, 'xXyYz');
      mb.use(0xe6ebee).cbox(0, h, 0, 0.26, 0.1, 0.2, 'xXyYzZ');
    }
  }
  const heads = [e - dir * 0.72];
  if (extra) heads.push(e - dir * (0.72 + extra));
  for (const x of heads) {
    carHead(mb, lod, x, y, 0.12, plan, arm);
    if (!lod) {
      mb.use(POLE);
      for (const k of [-0.35, 0.35]) mb.cbox(x + k, y + 0.23, 0.04, 0.05, 0.2, 0.05, 'xXzZ');
    }
  }
  return heads;
}
/** Pedestrian head: standing man above, walking man below, both with a strip of eight countdown lamps. Faces +z. */
export function pedHead(mb, x, y, z, plan, arm) {
  mb.use(BODY).cbox(x, y, z, 0.42, 0.86, 0.16, 'xXyYzZ');
  mb.use(BACK).cbox(x, y + 0.03, z + 0.09, 0.37, 0.8, 0.04, 'xXyYZ');
  const w = lampCode(plan, arm, 3),
    d = lampCode(plan, arm, 4),
    f = z + 0.13,
    q = (a, b, c, e) => mb.quad([x + a, y + b, f], [x + c, y + b, f], [x + c, y + e, f], [x + a, y + e, f]);
  lens(mb, d);
  disc(mb, x - 0.02, y + 0.735, f, 0.034, 8);
  q(-0.06, 0.58, 0.02, 0.695);
  q(-0.055, 0.49, -0.025, 0.575);
  q(-0.015, 0.49, 0.015, 0.575); // standing man
  lens(mb, w);
  disc(mb, x - 0.02, y + 0.34, f, 0.034, 8);
  q(-0.05, 0.195, 0.01, 0.3);
  mb.quad([x - 0.1, y + 0.09, f], [x - 0.065, y + 0.09, f], [x - 0.01, y + 0.19, f], [x - 0.045, y + 0.19, f]);
  mb.quad([x + 0.035, y + 0.09, f], [x + 0.07, y + 0.09, f], [x + 0.005, y + 0.19, f], [x - 0.03, y + 0.19, f]);
  const cyc = w.color & 255,
    g = (w.color >> 8) & 255,
    s = w.color >> 16;
  if (!g || cyc <= g) return; // countdown: every lamp is a lens that goes out one step later
  for (let k = 0; k < 8; k++) {
    const y0 = 0.07 + k * 0.038,
      on = Math.max(1, Math.round((g * (k + 1)) / 8)),
      rest = cyc - g,
      off = Math.max(1, Math.round((rest * (k + 1)) / 8));
    mb.color((s << 16) | (on << 8) | cyc).mat(M.SIGNAL_LAMP, 0, 0);
    q(0.115, y0, 0.155, y0 + 0.024);
    mb.color((((s + g + off) % cyc) << 16) | (Math.max(0, cyc - off - 3) << 8) | cyc).mat(M.SIGNAL_LAMP, 2, 0);
    q(0.115, y0 + 0.4, 0.155, y0 + 0.424);
  }
}
/** Short pole for a pedestrian head with the push button box. */
export function pedPole(mb, lod) {
  mb.use(POLE).cyl(0, G0, 0, 0.055, 3.35 - G0, 8, { r1: 0.05 });
  if (lod) return;
  mb.use(0xf2c33c).cbox(0, 0.95, 0.085, 0.13, 0.24, 0.08, 'xXyYZ');
  mb.use(0xd8473a).cbox(0, 1.02, 0.13, 0.06, 0.06, 0.03, 'xXyYZ');
}

const demo = signalPlan({
  id: 7,
  arms: [
    { dx: 0, dz: 1, w: 14 },
    { dx: 0, dz: -1, w: 14 },
    { dx: 1, dz: 0, w: 8 },
    { dx: -1, dz: 0, w: 8 },
  ],
});
export const props = {
  signal_car: {
    build(mb, lod) {
      if (lod < 2) mast(mb, lod, { len: 5, plan: demo, arm: 0, box: true });
    },
  },
  signal_ped: {
    build(mb, lod) {
      if (lod) return;
      withBeam(mb, () => {
        pedPole(mb, lod);
        pedHead(mb, 0, 2.35, 0.17, demo, 0);
      });
    },
  },
  signal_controller: {
    build(mb, lod) {
      if (lod) return;
      mb.use(0xc6cbcd, M.CONCRETE).cbox(0, -0.12, 0, 0.72, 0.22, 0.5);
      mb.use(0xd5dadd).cbox(0, 0.1, 0, 0.62, 1.3, 0.4, 'xXYzZ');
      mb.use(0xb7c0c6).cbox(0, 0.2, -0.21, 0.52, 1.1, 0.03, 'xXyYz');
      mb.use(0xf2c33c).cbox(-0.14, 1.1, -0.225, 0.14, 0.1, 0.03, 'xXyYz');
    },
  },
};
