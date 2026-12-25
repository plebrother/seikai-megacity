// Gates with the name of the street, one form per kind. Local frame: origin on the street axis, +z looks out of the street, x across.
import { M } from '../../core/matids.js';
import { canWrite } from '../../core/roadsignatlas.js';
import { framed, letters } from '../props/signs3d.js';
import { beam, probe } from './streetscape-kit.js';
import { mix } from './roads.kit.js';

const DARK = 0x4a5266,
  PALE = 0xf4f1ea,
  { min, max, PI, sin, cos } = Math;
const both = (mb, f) => {
  for (const a of [0, PI]) {
    mb.push().rotateY(a);
    f(a > 0);
    mb.pop();
  }
};
/** Name board with a rim on both sides, centre height y, half thickness t. Returns its size. */
function nameBoard(mb, nm, y, W, H, t, hex, lod) {
  const n = [...nm].length || 1,
    s = min(H - 0.24, (W - 0.4) / (n * 1.04)),
    w = max(min(W, n * s * 1.04 + 0.5), min(W, 1.2)),
    h = min(H, s + 0.3);
  mb.use(hex, M.PLAIN).box(-w / 2 - 0.07, y - h / 2 - 0.07, -t, w / 2 + 0.07, y + h / 2 + 0.07, t, 'xXyYzZ');
  both(mb, () => {
    if (lod) mb.use(0x2f63b8).box(-w / 2, y - h / 2, t + 0.12, w / 2, y + h / 2, t + 0.12, 'Z');
    else {
      framed(mb, 0, 0, y, w, h, t + 0.022, 0.05);
      if (canWrite(nm)) letters(mb, nm, 0, y, s, t + 0.044);
    }
  });
  return [w, h];
}
const pillar = (mb, x, w, y0, y1, hex, m = M.PLAIN, faces = 'xXYzZ') =>
  mb.use(hex, m).cbox(x, y0, 0, w, y1 - y0, w, faces);
/** Half disc of coloured rays above a beam, both sides. */
function fan(mb, R, H, y, C, lod) {
  const n = lod ? 5 : 10;
  both(mb, () => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI,
        b = ((i + 1) / n) * PI;
      mb.use(C[i % C.length]);
      mb.tri([0, y, 0.07], [cos(a) * R, y + sin(a) * H, 0.07], [cos(b) * R, y + sin(b) * H, 0.07]);
    }
  });
  if (!lod) {
    mb.use(DARK);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI,
        b = ((i + 1) / n) * PI;
      beam(mb, [cos(a) * R, y + sin(a) * H, 0], [cos(b) * R, y + sin(b) * H, 0], 0.2, 0.12, false);
    }
  }
}

export const FORMS = {
  arcade(mb, { h, v, nm, E, lod }) {
    // two pillars, header with the name, a fan of coloured glass in front of the vault
    const x = h - 1.02,
      C = [
        [0xf2b33c, 0xf4f1ea, 0xe5522f],
        [0x4f8fd0, 0xf4f1ea, 0x8fd0e8],
        [0xf2a9c0, 0xf4f1ea, 0x9a86cc],
        [0x4fa27c, 0xf4f1ea, 0xf2d95c],
      ][v % 4],
      b = mix(C[0], DARK, 0.25);
    for (const s of [-1, 1]) {
      pillar(mb, s * x, 0.3, -0.3, E, b);
      if (!lod) mb.use(PALE).cbox(s * x, 0.02, 0, 0.4, 0.5, 0.4, 'xXYzZ');
    }
    mb.use(PALE).box(-x - 0.15, E, -0.16, x + 0.15, E + 0.22, 0.16, 'xXyYzZ');
    mb.use(b).box(-x + 0.15, E - 1.2, -0.1, x - 0.15, E, 0.1, 'yzZ');
    nameBoard(mb, nm, E - 0.6, 2 * x - 0.7, 1.0, 0.14, C[0], lod);
    fan(mb, x, min(1.9, x * 0.62), E + 0.22, C, lod);
    if (!lod) {
      mb.use(0xffeab0, M.EMISSIVE, 130);
      const n = max(4, Math.round(x * 2.2));
      for (let i = 0; i < n; i++)
        mb.cbox(-x + 0.4 + ((2 * x - 0.8) * i) / (n - 1), E - 1.29, 0, 0.09, 0.09, 0.09, 'xXyzZ');
    }
    return { post: x, low: E - 1.29, top: E + 2.1 };
  },
  mall(mb, { h, v, nm, lod }) {
    // slender arch with the board hanging in it
    const x = h - 0.95,
      c = [0x4f8fd0, 0xe5627a, 0x4fa27c, 0x6a5fa8][v % 4],
      n = lod ? 4 : 10,
      Y = (u) => 5.2 + 0.75 * (1 - u * u);
    mb.use(c);
    for (const s of [-1, 1]) {
      mb.cyl(s * x, -0.3, 0, 0.13, 5.5, lod ? 5 : 9, { cap: false });
      if (!lod)
        mb.use(PALE)
          .cyl(s * x, 0, 0, 0.24, 0.55, 9, { r1: 0.18 })
          .use(c);
    }
    for (const o of lod ? [0] : [0, -0.5])
      for (let i = 0; i < n; i++) {
        const a = -1 + (2 * i) / n,
          b = -1 + (2 * (i + 1)) / n;
        beam(mb, [a * x, Y(a) + o, 0], [b * x, Y(b) + o, 0], o ? 0.08 : 0.2, o ? 0.08 : 0.24, i === 0 || i === n - 1);
      }
    nameBoard(mb, nm, 4.72, min(2 * x - 1, 5.2), 0.8, 0.09, PALE, lod);
    if (!lod) for (const s of [-0.9, 0.9]) beam(mb, [s, 5.05, 0], [s, Y(s / x) - 0.55, 0], 0.05);
    return { post: x, low: 4.2, top: 6.1 };
  },
  market(mb, { h, v, nm, lod }) {
    const x = h - 0.9,
      c = [0xe5522f, 0x3f6fb4, 0x4fa27c][v % 3];
    for (const s of [-1, 1]) pillar(mb, s * x, 0.24, -0.3, 5.25, 0x8a6a4c, M.WOOD);
    mb.use(0x8a6a4c, M.WOOD).box(-x - 0.3, 5.25, -0.13, x + 0.3, 5.45, 0.13, 'xXyYzZ');
    nameBoard(mb, nm, 4.72, 2 * x - 0.6, 0.86, 0.08, c, lod);
    if (!lod) {
      mb.use(DARK);
      for (const s of [-0.8, 0.8]) mb.cbox(s, 5.1, 0, 0.05, 0.15, 0.05, 'xXzZ');
    }
    const n = lod ? 1 : 10;
    for (let i = 0; i < n; i++) {
      const a = -x - 0.3 + ((2 * x + 0.6) * i) / n,
        b = a + (2 * x + 0.6) / n;
      mb.use(lod ? mix(c, PALE, 0.4) : i & 1 ? PALE : c);
      mb.quad([a, 5.5, 0.45], [b, 5.5, 0.45], [b, 5.95, 0], [a, 5.95, 0]);
      mb.quad([b, 5.5, -0.45], [a, 5.5, -0.45], [a, 5.95, 0], [b, 5.95, 0]);
    }
    mb.use(mix(c, DARK, 0.4));
    mb.quad([-x - 0.3, 5.5, -0.45], [x + 0.3, 5.5, -0.45], [x + 0.3, 5.5, 0.45], [-x - 0.3, 5.5, 0.45]);
    for (const s of [-1, 1]) {
      const q = s * (x + 0.3);
      s > 0
        ? mb.tri([q, 5.5, 0.45], [q, 5.5, -0.45], [q, 5.95, 0])
        : mb.tri([q, 5.5, -0.45], [q, 5.5, 0.45], [q, 5.95, 0]);
    }
    return { post: x, low: 4.2, top: 5.95 };
  },
  yokocho(mb, { h, v, nm, lod }) {
    const x = h - 0.3,
      c = [0xb5432f, 0x3f4a66, 0x7a5a42][v % 3];
    for (const s of [-1, 1]) pillar(mb, s * x, 0.12, -0.3, 3.45, 0x6f5442, M.WOOD);
    mb.use(0x7a8494, M.ROOF_TILE);
    const w = x + 0.12;
    mb.quad([-w, 3.45, 0.32], [w, 3.45, 0.32], [w, 3.66, 0], [-w, 3.66, 0]);
    mb.quad([w, 3.45, -0.32], [-w, 3.45, -0.32], [-w, 3.66, 0], [w, 3.66, 0]);
    mb.use(0x6f5442, M.WOOD);
    mb.quad([-w, 3.45, -0.32], [w, 3.45, -0.32], [w, 3.45, 0.32], [-w, 3.45, 0.32]);
    for (const s of [-1, 1])
      s > 0
        ? mb.tri([w, 3.45, 0.32], [w, 3.45, -0.32], [w, 3.66, 0])
        : mb.tri([-w, 3.45, -0.32], [-w, 3.45, 0.32], [-w, 3.66, 0]);
    nameBoard(mb, nm, 3.05, 2 * x - 0.3, 0.52, 0.05, c, lod);
    return { post: x, low: 2.72, top: 3.66 };
  },
  shrine(mb, { h, nm, lod }) {
    // torii
    const x = h > 2.4 ? h - 1.0 : h - 0.5,
      H = min(4.8, max(3.95, x * 1.9)),
      r = 0.09 + x * 0.045,
      R = 0xdf5a3a,
      n = lod ? 6 : 12;
    for (const s of [-1, 1]) {
      mb.use(R).cyl(s * x, -0.3, 0, r, H + 0.3, n, { r1: r * 0.85, cap: false });
      mb.use(DARK).cyl(s * x, -0.25, 0, r * 1.35, 0.6, n);
    }
    const e = x + min(0.3, h - x - 0.12);
    mb.use(R).box(-x - 0.08, H - 0.75, -r * 0.6, x + 0.08, H - 0.5, r * 0.6, 'xXyYzZ');
    mb.box(-e, H, -r * 1.1, e, H + 0.2, r * 1.1, 'xXyzZ');
    mb.use(DARK).box(-e - 0.06, H + 0.2, -r * 1.3, e + 0.06, H + 0.34, r * 1.3, 'xXyYzZ');
    const k = [...nm],
      s = min(0.24, 0.62 / max(1, k.length));
    void s;
    nameBoard(mb, nm, H - 1.08, min(2 * x - 0.6, 2.4), 0.5, 0.05, 0xc9a86a, lod);
    return { post: x, low: H - 1.4, top: H + 0.34 };
  },
  sando(mb, { h, nm, lod }) {
    // wooden gate with a tiled roof
    const x = h > 2.4 ? h - 1.0 : h - 0.5,
      H = 3.9,
      c = 0x9a6f4c;
    for (const s of [-1, 1]) {
      pillar(mb, s * x, 0.26, -0.3, H, c, M.WOOD);
      if (!lod) mb.use(0xb9bfbd, M.STONE).cbox(s * x, -0.25, 0, 0.42, 0.42, 0.42, 'xXYzZ');
    }
    mb.use(c, M.WOOD).box(-x - 0.2, H, -0.2, x + 0.2, H + 0.24, 0.2, 'xXyzZ');
    if (!lod) mb.box(-x + 0.13, H - 0.98, -0.08, x - 0.13, H - 0.84, 0.08, 'yYzZ');
    mb.use(0x6f7c90, M.ROOF_TILE).gable(-x - 0.14, -0.55, x + 0.14, 0.55, H + 0.24, 0.62, {
      over: 0.16,
      th: 0.1,
      gableHex: 0xefe6d6,
    });
    nameBoard(mb, nm, H - 0.42, min(2 * x - 0.6, 3), 0.62, 0.06, 0xc9a86a, lod);
    return { post: x, low: H - 0.98, top: H + 1 };
  },
  /** Low marker stone at the side, for greenways, promenades, mews and stairs. */
  stone(mb, { h, nm, lod, v }) {
    const k = [...nm].length,
      H = max(0.95, k * 0.2 + 0.4),
      x = h - 0.42;
    mb.use([0xc3c8c6, 0xd6d0c2][v & 1], M.STONE).box(x - 0.17, -0.3, -0.15, x + 0.17, H, 0.15, 'xXzZ');
    mb.quad([x - 0.17, H, 0.15], [x + 0.17, H, 0.15], [x + 0.17, H + 0.06, -0.15], [x - 0.17, H + 0.06, -0.15]);
    mb.tri([x + 0.17, H, 0.15], [x + 0.17, H, -0.15], [x + 0.17, H + 0.06, -0.15]);
    mb.tri([x - 0.17, H, -0.15], [x - 0.17, H, 0.15], [x - 0.17, H + 0.06, -0.15]);
    mb.quad([x + 0.17, H, -0.15], [x - 0.17, H, -0.15], [x - 0.17, H + 0.06, -0.15], [x + 0.17, H + 0.06, -0.15]);
    if (!lod) {
      framed(mb, 0, x, H / 2 + 0.06, 0.25, k * 0.2 + 0.12, 0.172, 0.02);
      if (canWrite(nm)) letters(mb, nm, x, H / 2 + 0.06, 0.19, 0.194, true);
    }
    return { post: null, low: 9, top: H, side: x };
  },
};
/** Builds the gate of one end of a street. end 0 | 1. Returns its measures or null when there is no room for it. */
export function gate(K, form, end, o = {}) {
  const { S, lod, mb } = K,
    s = end ? S.L - 0.6 : 0.6;
  if (S.L < 3 || !canWrite(S.r.nm || '')) return null;
  const tall =
    form === 'arcade'
      ? (o.E || 6.5) + 2.4
      : { mall: 6.4, market: 6.2, yokocho: 3.9, shrine: 5.3, sando: 5.1, stone: 1.8 }[form];
  if (S.clear(s - 0.8, s + 0.8) < tall) return null;
  const q = S.q(s),
    [dx, dz] = S.dir(s),
    sg = end ? 1 : -1,
    yaw = Math.atan2(dx * sg, dz * sg),
    nm = S.r.nm || '';
  const x0 =
    form === 'stone'
      ? S.h - 0.42
      : S.h - (form === 'yokocho' ? 0.3 : form === 'shrine' || form === 'sando' ? (S.h > 2.4 ? 1 : 0.5) : 0.95);
  for (const k of form === 'stone' ? [1] : [-1, 1]) {
    const c = Math.cos(yaw),
      n = Math.sin(yaw),
      px = q.x + k * x0 * c,
      pz = q.z - k * x0 * n;
    if (K.blocked(px, pz, q.y, tall, 0.12)) return null;
    if (form === 'stone' && S.door(k * sg > 0 ? -1 : 1, s - 0.3, s + 0.3)) return null;
  }
  mb.push().translate(q.x, q.y, q.z).rotateY(yaw);
  const r = FORMS[form](mb, { h: S.h, v: S.r.v || 0, nm, lod, ...o });
  mb.pop();
  const c = Math.cos(yaw),
    n = Math.sin(yaw);
  for (const k of r.post ? [-1, 1] : [1]) {
    const u = k * (r.post || r.side);
    if (!lod) K.out.block({ x: q.x + u * c, z: q.z - u * n, yaw, w: 0.4, d: 0.4, y0: q.y - 0.3, y1: q.y + 2.5 });
    const side = k * sg > 0 ? -1 : 1;
    S.take(side, s - 0.45, s + 0.45);
    if (probe.on) probe.on.push({ k: 'post', e: S.e.id, x: q.x + u * c, z: q.z - u * n, y: q.y });
  }
  if (probe.on)
    probe.on.push({
      k: 'gate',
      form,
      e: S.e.id,
      end,
      nm,
      ok: canWrite(nm),
      x: q.x,
      y: q.y,
      z: q.z,
      low: r.low,
      top: r.top,
      free: r.post ? 2 * r.post - 0.3 : S.h * 2 - 0.62,
    });
  return r;
}
