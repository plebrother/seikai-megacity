// Building blocks for the things in parks.
import { M } from '../../core/matids.js';
import { mixHex } from '../../core/plantkit.js';
export const TAU = Math.PI * 2,
  G0 = -0.18;
export const C = {
  red: 0xe5522f,
  blue: 0x3f86d6,
  yellow: 0xf6c53c,
  green: 0x52b06a,
  white: 0xf6f4ee,
  wood: 0xb98a5e,
  dark: 0x7a5a44,
  steel: 0x8b99a8,
  stone: 0xb9bcb8,
  pink: 0xf28fb2,
  sand: 0xf0e1bb,
  conc: 0xcfcdc6,
};
/** Pipe through points. */
export const pipe = (mb, hex, pts, r = 0.04, seg = 6) => mb.use(hex, M.PLAIN).tube(pts, r, seg);
/** Upright pole from below the ground. */
export const pole = (mb, hex, x, z, r, h, seg = 6, o = {}) =>
  mb.use(hex, o.mat ?? M.PLAIN).cyl(x, G0, z, r, h - G0, seg, { r1: o.r1 ?? r, cap: o.cap ?? true });
/** Box centred in x and z. */
export const slab = (mb, hex, x, y, z, w, h, d, faces = 'xXYzZ', mat = M.PLAIN) =>
  mb.use(hex, mat).cbox(x, y, z, w, h, d, faces);
/** Four-legged animal. o: body length, height of the back, width, colours, neck [length, angle], head [l, h, w], legs, extras. x = 0, head towards +z. */
export function beast(
  mb,
  lod,
  { l, h, w, hex, belly = hex, neck = 0.3, up = 0.9, head = [0.4, 0.3, 0.28], leg = 0.12, tail = 0.5, legHex = hex },
) {
  const lh = h * 0.52,
    b = h - lh,
    z0 = l / 2,
    n = lod ? 5 : 9;
  mb.push()
    .translate(0, lh + b / 2, 0)
    .rotateX(Math.PI / 2);
  mb.use(hex, M.PLAIN).cyl(0, -z0 * 0.82, 0, w * 0.5, l * 0.82, n, { r1: w * 0.44, cap: true, capBottom: true });
  mb.pop();
  if (!lod) {
    mb.use(hex, M.PLAIN).sphere(0, lh + b / 2, -z0 * 0.72, w * 0.5, 9, 6);
    mb.sphere(0, lh + b / 2, z0 * 0.72, w * 0.47, 9, 6);
  }
  for (const s of [-1, 1])
    for (const e of [-1, 1])
      mb.use(legHex, M.PLAIN).cyl(s * w * 0.3, -0.05, e * z0 * 0.68, leg, lh + b * 0.35, lod ? 4 : 7, {
        r1: leg * 1.25,
        cap: false,
      });
  const nx = [0, h - b * 0.25, z0 * 0.75],
    top = [0, nx[1] + Math.sin(up) * neck, nx[2] + Math.cos(up) * neck];
  mb.use(hex, M.PLAIN);
  if (neck > 0.05) mb.beam(nx, top, head[2] * 0.85, head[1] * 1.05);
  mb.cbox(0, top[1] - head[1] * 0.4, top[2] + head[0] * 0.25, head[2], head[1], head[0], 'xXyYzZ');
  if (!lod) {
    mb.use(belly, M.PLAIN).cbox(
      0,
      top[1] - head[1] * 0.38,
      top[2] + head[0] * 0.8,
      head[2] * 0.72,
      head[1] * 0.55,
      head[0] * 0.3,
      'xXyYZ',
    );
    mb.use(0x2f3340, M.PLAIN);
    for (const s of [-1, 1])
      mb.cbox(s * head[2] * 0.5, top[1] + head[1] * 0.2, top[2] + head[0] * 0.5, 0.03, 0.06, 0.06, 'xXyYzZ');
    mb.use(hex, M.PLAIN);
    for (const s of [-1, 1])
      mb.cbox(s * head[2] * 0.42, top[1] + head[1] * 0.55, top[2], head[2] * 0.22, head[1] * 0.35, 0.06, 'xXYzZ');
    if (tail) mb.beam([0, h - b * 0.2, -z0 * 0.98], [0, h - b * 0.2 - tail * 0.8, -z0 - tail * 0.35], 0.05, 0.05);
  }
  return { top, lh, b, z0 };
}
/** Gravestone set: base, pillar, flower holders. */
export function grave(mb, x, z, k, h, lod, hex, old) {
  const y = 0.02;
  if (lod) {
    mb.use(hex, M.STONE).cbox(x, G0, z, 0.42 * k, h * 0.95 - G0, 0.42 * k, 'xXYzZ');
    return;
  }
  mb.use(hex, M.STONE)
    .cbox(x, G0, z, 0.9 * k, 0.22 * h - G0, 0.9 * k, 'xXYzZ')
    .cbox(x, 0.22 * h, z, 0.6 * k, 0.24 * h, 0.6 * k, 'xXYzZ')
    .cbox(x, 0.46 * h, z, 0.32 * k, 0.6 * h, 0.32 * k, 'xXYzZ');
  if (old) mb.use(0xc9b277, M.WOOD).cbox(x + 0.2, y, z - 0.42 * k, 0.08, 1.5, 0.03, 'xXYzZ');
  else {
    mb.use(mixHex(hex, 0x2f3340, 0.35), M.PLAIN).cbox(x, 0.56 * h, z + 0.162 * k, 0.1, 0.36 * h, 0.012, 'xXYyZ');
    mb.use(0xf28fb2, M.LEAVES).cbox(x - 0.3 * k, 0.22 * h, z + 0.36 * k, 0.12, 0.26, 0.12, 'xXYzZ');
  }
}
