// People: about 30 types put together from bodies, hair, clothes and things they carry. All face +z and stand on y = 0.
//
// The same geometry serves two users:
// 1. static props (`props`, drawn with the city material in their default colours, arms hanging);
// 2. the crowd (src/systems/pedestrians*.js), whose vertex shader moves the limbs and recolours the clothes. For it every vertex carries
//    aMat.y = bone (BONE), aMat.z = body scale in percent (joints sit at SK * scale) and the vertex alpha holds the colour slot:
//    alpha = 255 - 8 * slot - shade, slot 0 = own colour, 1 skin, 2 hair, 3 top, 4 bottom, 5 accent, 6 skin with a face on it.
// A person's left is +x. uv is only used by the face: head coordinates in metres.
import { M } from '../../core/matids.js';

export const SK = { hip: 0.9, knee: 0.49, shoulder: 1.345, elbow: 1.09, sx: 0.195 };
export const BONE = {
  BODY: 0,
  HEAD: 1,
  UARM_L: 2,
  FARM_L: 3,
  UARM_R: 4,
  FARM_R: 5,
  THIGH_L: 6,
  SHIN_L: 7,
  THIGH_R: 8,
  SHIN_R: 9,
  SKIRT: 10,
  HAND_R: 11,
  HAND_L: 12,
  GROUND: 13,
  DOG: 14,
  DOG_A: 15,
  DOG_B: 16,
  CANE: 17,
  PHONE: 18,
  UMBRELLA: 19,
  CAMERA: 20,
};
export const SLOT = { OWN: 0, SKIN: 1, HAIR: 2, TOP: 3, BOTTOM: 4, ACCENT: 5, FACE: 6 };
export const SHADES = [1, 0.84, 0.68, 1.12];
/** Arm poses, see POSE in pedestrians-material.js. */
export const ARMS = {
  WALK: 0,
  PHONE: 1,
  UMBRELLA: 2,
  CAMERA: 3,
  PUSH: 4,
  BAG: 5,
  TALK: 6,
  RUN: 7,
  CANE: 8,
  CARRY: 9,
  PULL: 10,
  LEASH: 11,
  FOLD: 12,
};

const B = BONE,
  S = SLOT,
  PI = Math.PI;
const shadeHex = (h, f) => {
  const c = (s) => Math.min(255, Math.round(((h >> s) & 255) * f));
  return (c(16) << 16) | (c(8) << 8) | c(0);
};

/** Builder state of one person: default palette, body scale, simple lofted shapes. */
class Kit {
  constructor(mb, T) {
    this.mb = mb;
    this.T = T;
    this.k100 = Math.round(T.k * 100);
    this.pal = [0xffffff, 0xf6d3b6, T.hairs[0], T.tops[0], T.bottoms[0], T.accents[0], 0xf6d3b6];
  }
  /** Colour slot (or own colour with hex), bone and outline id for what follows. */
  use(slot, bone = 0, id = 0, shade = 0, hex) {
    this.mb
      .color(shadeHex(slot ? this.pal[slot] : hex, SHADES[shade]), 255 - slot * 8 - shade)
      .mat(M.PLAIN, bone, this.k100)
      .setSeed(id);
    return this;
  }
  own(hex, bone = 0, id = 0) {
    return this.use(0, bone, id, 0, hex);
  }
  /** Surface through elliptical rings [y, rx, rz, x, z, bone, dy(angle)] from bottom to top; rx = 0 closes it with a point. Angle 0 is the front.
   *  a0, a1: only this part of the way round. face: write head coordinates into uv. */
  loft(R, seg, { a0 = 0, a1 = PI * 2, face = false } = {}) {
    const mb = this.mb,
      full = a1 - a0 > PI * 2 - 1e-6,
      n = seg + (full && !face ? 0 : 1),
      id = [],
      bone = mb.p0;
    const P = R.map(([y, rx, rz, x = 0, z = 0, , dy]) =>
      Array.from({ length: n }, (_, i) => {
        const a = a0 + ((a1 - a0) * i) / seg;
        return [x + Math.sin(a) * rx, y + (dy ? dy(a) : 0), z + Math.cos(a) * rz];
      }),
    );
    for (let k = 0; k < R.length; k++) {
      id.push([]);
      mb.p0 = R[k][5] ?? bone;
      for (let i = 0; i < n; i++) {
        const w = full ? (face ? seg : n) : 0,
          l = P[k][full ? (i + w - 1) % w : Math.max(0, i - 1)],
          r = P[k][full ? (i + 1) % w : Math.min(n - 1, i + 1)],
          u = P[Math.min(k + 1, R.length - 1)][i],
          d = P[Math.max(0, k - 1)][i],
          p = P[k][i],
          A = [r[0] - l[0], r[1] - l[1], r[2] - l[2]],
          U = [u[0] - d[0], u[1] - d[1], u[2] - d[2]];
        let nx = A[1] * U[2] - A[2] * U[1],
          ny = A[2] * U[0] - A[0] * U[2],
          nz = A[0] * U[1] - A[1] * U[0];
        if (Math.hypot(nx, ny, nz) < 1e-7) {
          nx = nz = 0;
          ny = k ? 1 : -1;
        }
        const back = Math.cos(a0 + ((a1 - a0) * i) / seg) < -0.01;
        id[k].push(mb.v(p[0], p[1], p[2], nx, ny, nz, face ? p[0] : 0, face ? (back ? 9 : p[1]) : 0));
      }
    }
    for (let k = 1; k < R.length; k++)
      for (let i = 0; i < seg; i++) {
        const j = (i + 1) % n,
          [a, b, c, d] = [id[k - 1][i], id[k - 1][j], id[k][j], id[k][i]];
        if (R[k - 1][1] > 1e-4) mb.i3(a, b, c);
        if (R[k][1] > 1e-4) mb.i3(a, c, d);
      }
    mb.p0 = bone;
    return this;
  }
  box(x0, y0, z0, x1, y1, z1, f = 'xXYyzZ') {
    this.mb.box(x0, y0, z0, x1, y1, z1, f);
    return this;
  }
  beam(a, b, w, h = w, ends = false) {
    this.mb.beam(a, b, w, h, ends);
    return this;
  }
}

// ------------------------------------------------------------------------------------------------ head
const front = (a) => Math.max(0, Math.cos(a)),
  side = (a) => Math.abs(Math.sin(a)),
  rear = (a) => Math.max(0, -Math.cos(a));
function head(q, T, lod) {
  const mb = q.mb,
    h = T.hair,
    H = B.HEAD;
  mb.push().translate(0, 1.43, 0).scale(T.hs).translate(0, -1.43, 0);
  if (lod) {
    q.use(S.SKIN, H, 20).loft(
      [
        [1.44, 0.05, 0.06, 0, 0.012],
        [1.62, 0.1, 0.108],
      ],
      4,
      { a0: PI / 4, a1: PI * 2.25 },
    );
    if (T.hat === 'none' || h === 'long' || h === 'bob')
      q.use(S.HAIR, H, 70).loft(
        [
          [
            1.6,
            0.13,
            0.14,
            0,
            -0.012,
            ,
            (a) => (h === 'long' ? -0.3 : h === 'bob' ? -0.13 : -0.07) * (Math.cos(a) < 0 ? 1 : 0),
          ],
          [1.66, 0.125, 0.135, 0, -0.008],
          [1.728, 0, 0, 0, -0.01],
        ],
        4,
        { a0: PI / 4, a1: PI * 2.25 },
      );
    hat(q, T.hat, 1);
    mb.pop();
    return;
  }
  q.use(S.SKIN, B.BODY, 20).loft(
    [
      [1.385, 0.052, 0.05, 0, -0.012],
      [1.47, 0.046, 0.046, 0, -0.008],
    ],
    5,
  );
  q.use(S.FACE, H, 20).loft(
    [
      [1.432, 0, 0, 0, 0.045],
      [1.44, 0.03, 0.03, 0, 0.048],
      [1.482, 0.077, 0.082, 0, 0.018],
      [1.545, 0.101, 0.106],
      [1.625, 0.1, 0.106],
    ],
    8,
    { face: true },
  );
  const covered = ['toque', 'helmet', 'moto', 'cap', 'safari', 'straw', 'kid', 'flat'].includes(T.hat);
  if (h !== 'bald') {
    // fringe: the hair line is high at the parting and comes down at the temples
    const drop = {
        short: [0.025, 0.045, 0.1],
        crop: [0, 0.02, 0.07],
        bob: [0.03, 0.125, 0.15],
        long: [0.025, 0.14, 0.34],
        tail: [0.02, 0.06, 0.09],
        bun: [0.005, 0.055, 0.09],
        twin: [0.03, 0.07, 0.1],
      }[h],
      k = h === 'bob' || h === 'long' ? 1.07 : 1;
    const R = [
      [
        1.618,
        0.116 * k,
        0.123 * k,
        0,
        -0.006,
        ,
        (a) => -drop[0] * front(a) - drop[1] * side(a) ** 3 - drop[2] * rear(a),
      ],
      covered ? [1.642, 0.1, 0.106] : [1.645, 0.12, 0.128, 0, -0.008],
    ];
    if (!covered) R.push([1.695, 0.09, 0.098, 0, -0.012], [1.726, 0, 0, 0, -0.014]);
    q.use(S.HAIR, H, 70).loft(R, 8);
    if (!covered && h !== 'crop')
      q.use(S.HAIR, H, 74, 1)
        .mb.tri([-0.075, 1.655, 0.112], [-0.012, 1.572, 0.1335], [0.02, 1.662, 0.1315])
        .tri([0.028, 1.66, 0.131], [0.05, 1.578, 0.124], [0.088, 1.645, 0.102]); // two locks over the forehead
    if (h === 'tail')
      q.use(S.HAIR, H, 72).loft(
        [
          [1.36, 0, 0, 0, -0.17],
          [1.46, 0.036, 0.032, 0, -0.178],
          [1.6, 0.032, 0.03, 0, -0.165],
          [1.64, 0, 0, 0, -0.118],
        ],
        4,
      );
    if (h === 'twin')
      for (const s of [1, -1])
        q.use(S.HAIR, H, 72).loft(
          [
            [1.36, 0, 0, s * 0.16, -0.03],
            [1.45, 0.034, 0.034, s * 0.165, -0.03],
            [1.585, 0.03, 0.03, s * 0.145, -0.03],
            [1.62, 0, 0, s * 0.11, -0.03],
          ],
          4,
        );
    if (h === 'bun')
      q.use(S.HAIR, H, 72).loft(
        [
          [1.605, 0, 0, 0, -0.142],
          [1.65, 0.05, 0.045, 0, -0.142],
          [1.705, 0, 0, 0, -0.135],
        ],
        6,
      );
  } else {
    q.use(S.SKIN, H, 20).loft(
      [
        [1.625, 0.1, 0.106],
        [1.672, 0.078, 0.084],
        [1.697, 0, 0],
      ],
      8,
    );
    q.use(S.HAIR, H, 70).loft(
      [
        [1.51, 0.108, 0.114, 0, -0.006],
        [1.61, 0.114, 0.121, 0, -0.006],
      ],
      6,
      { a0: PI * 0.62, a1: PI * 1.38 },
    );
  }
  hat(q, T.hat, 0);
  mb.pop();
}
function hat(q, id, lod) {
  const H = B.HEAD,
    n = lod ? 4 : 8,
    o = lod ? { a0: PI / 4, a1: PI * 2.25 } : {},
    g = lod ? 1.16 : 1;
  const R = (L) => L.map(([y, a, b, x, z]) => [y, a * g, b * g, x, z]);
  switch (id) {
    case 'helmet':
      q.own(0xf4c63d, H, 110).loft(
        R([
          [1.632, 0.135, 0.145],
          [1.69, 0.122, 0.132],
          [1.752, 0, 0],
        ]),
        n,
        o,
      );
      if (!lod) q.own(0xe8b52c, H, 112).box(-0.08, 1.632, 0.12, 0.08, 1.648, 0.195, 'xXYyZ');
      break;
    case 'moto':
      q.use(S.ACCENT, H, 110).loft(
        R(
          [
            [1.56, 0.135, 0.142, 0, -0.01],
            [1.66, 0.142, 0.15, 0, -0.008],
            [1.735, 0.1, 0.108, 0, -0.008],
            [1.768, 0, 0, 0, -0.008],
          ]
            .filter((_, i) => !lod || i !== 2)
            .map((v, i) => (i ? v : [v[0] + 0.03, ...v.slice(1)])),
        ),
        n,
        o,
      );
      if (!lod)
        q.own(0x7fb2e0, H, 112).loft(
          [
            [1.585, 0.14, 0.16],
            [1.64, 0.148, 0.163],
          ],
          4,
          { a0: -1.1, a1: 1.1 },
        );
      break;
    case 'toque':
      q.own(0xf8f6f0, H, 110).loft(
        R(
          [
            [1.636, 0.126, 0.134],
            [1.72, 0.12, 0.128],
            [1.79, 0.15, 0.155],
            [1.845, 0, 0],
          ].slice(lod ? 1 : 0),
        ),
        n,
        o,
      );
      break;
    case 'cap':
      q.use(S.ACCENT, H, 110).loft(
        R([
          [1.638, 0.126, 0.134],
          [1.7, 0.108, 0.116],
          [1.745, 0, 0],
        ]),
        n,
        o,
      );
      if (!lod) q.box(-0.075, 1.64, 0.115, 0.075, 1.655, 0.225, 'xXYyZ');
      break;
    case 'flat':
      q.use(S.ACCENT, H, 110).loft(
        R([
          [1.645, 0.128, 0.146, 0, 0.012],
          [1.695, 0.136, 0.15, 0, 0.012],
          [1.735, 0, 0, 0, -0.03],
        ]),
        n,
        o,
      );
      break;
    case 'safari':
    case 'straw':
    case 'kid': {
      const c = id === 'kid' ? 0xf7cf3f : id === 'straw' ? 0xecd49a : 0xd9cba8,
        r = id === 'straw' ? 0.27 : id === 'kid' ? 0.19 : 0.215;
      q.own(c, H, 110);
      if (!lod)
        q.loft(
          [
            [1.627, r, r * 1.04, 0, 0, , (a) => -0.012 * rear(a)],
            [1.65, 0.128, 0.136],
            [1.715, 0.108, 0.116],
            [1.748, 0, 0],
          ],
          8,
        ).loft(
          [
            [1.64, 0.122, 0.13],
            [1.612, r - 0.004, r * 1.02],
          ],
          8,
        );
      else
        q.loft(
          [
            [1.632, r * 1.1, r * 1.14],
            [1.76, 0, 0],
          ],
          4,
          o,
        );
      if (!lod && id === 'straw')
        q.use(S.ACCENT, H, 114).loft(
          [
            [1.652, 0.14, 0.148],
            [1.678, 0.133, 0.141],
          ],
          8,
        );
      break;
    }
    case 'phones':
      if (!lod) {
        q.use(S.ACCENT, H, 110);
        for (const s of [1, -1]) q.box(s * 0.118, 1.52, -0.04, s * 0.15, 1.6, 0.04, s > 0 ? 'XYyzZ' : 'xYyzZ');
        q.beam([0.132, 1.6, -0.005], [0.098, 1.728, -0.005], 0.03, 0.02)
          .beam([-0.132, 1.6, -0.005], [-0.098, 1.728, -0.005], 0.03, 0.02)
          .beam([-0.1, 1.735, -0.005], [0.1, 1.735, -0.005], 0.03, 0.02);
      }
      break;
    case 'band':
      if (!lod)
        q.use(S.ACCENT, H, 110).loft(
          [
            [1.625, 0.128, 0.137, 0, -0.008],
            [1.652, 0.13, 0.139, 0, -0.008],
          ],
          8,
        );
      break;
  }
}

// ------------------------------------------------------------------------------------------------ body
function torso(q, T, lod) {
  const f = T.sex === 'f',
    t = T.top,
    w = f ? [0.142, 0.118, 0.15, 0.158] : [0.142, 0.138, 0.176, 0.178],
    long = t === 'coat' ? 0.62 : t === 'apron' || t === 'chef' ? 0.8 : 0.86;
  if (t === 'kimono') return kimono(q, T, lod);
  if (lod) {
    q.use(S.TOP, 0, 40).loft(
      [
        [0.84, w[0] * 1.1, 0.12],
        [1.36, w[3] * 1.12, 0.12],
        [1.41, 0, 0],
      ],
      4,
      { a0: PI / 4, a1: PI * 2.25 },
    );
    return;
  }
  const skirt = T.legs === 'skirt' || T.legs === 'long',
    e = skirt && t !== 'tee' ? 0.032 : 0; // over a skirt: shirts are tucked in, everything else hangs clearly outside
  const hem =
    t === 'coat'
      ? [
          [long, w[0] + 0.05, 0.155, 0, 0, B.SKIRT],
          [0.88, w[0] + 0.03, 0.13],
        ]
      : skirt && !e
        ? [[0.965, 0.122, 0.096]]
        : [[long, w[0] + 0.02 + e, 0.124 + e]];
  q.use(S.TOP, 0, 40).loft(
    [...hem, [1.03, w[1] + 0.012, 0.104], [1.23, w[2], 0.12], [1.355, w[3], 0.094], [1.42, 0.062, 0.058, 0, -0.008]],
    8,
  );
  const tie = (y, z) =>
    q.use(S.ACCENT, 0, 52).mb.quad([-0.024, y, z], [0.024, y, z], [0.017, 1.39, 0.09], [-0.017, 1.39, 0.09]);
  const V = (c0, c1, d) => {
    q.own(c0, 0, 48).mb.quad([-0.052, 1.405, 0.066], [0, 1.2 - d, 0.137], [0.052, 1.405, 0.066], [0, 1.418, 0.06]);
    if (c1) tie(1.2 - d, 0.153);
  };
  if (t === 'suit') V(0xf8f6f0, !f, 0);
  else if (t === 'coat') V(0xf4ead8, 0, -0.04);
  else if (t === 'blazer') {
    V(0xf8f6f0, 1, 0.02);
  }
  if (t === 'shirt') tie(1.08, 0.142);
  if (t === 'sailor') {
    q.use(S.BOTTOM, 0, 50).loft(
      [
        [1.27, 0.13, 0.134],
        [1.352, 0.15, 0.118],
        [1.426, 0.06, 0.062, 0, -0.006],
      ],
      6,
    );
    q.use(S.ACCENT, 0, 52).mb.tri([0, 1.32, 0.139], [-0.065, 1.19, 0.15], [0.065, 1.19, 0.15]);
  }
  if (t === 'gakuran') {
    q.own(0xf2c33c, 0, 52);
    for (const y of [1.32, 1.24, 1.16, 1.08])
      q.mb.quad([-0.011, y, 0.131], [0.011, y, 0.131], [0.011, y + 0.022, 0.131], [-0.011, y + 0.022, 0.131]);
  }
  if (t === 'hoodie')
    q.use(S.TOP, 0, 50, 1).loft(
      [
        [1.36, 0.115, 0.115, 0, -0.03],
        [1.43, 0.088, 0.095, 0, -0.035],
        [1.4, 0.06, 0.05, 0, -0.03],
      ],
      5,
    );
  if (t === 'vest') {
    q.own(0xf58a3c, 0, 50).loft(
      [
        [0.875, w[0] + 0.036, 0.137],
        [1.04, w[1] + 0.034, 0.127],
        [1.23, w[2] + 0.02, 0.142],
        [1.335, w[3] - 0.016, 0.12],
      ],
      8,
    );
    q.own(0xf4f5d8, 0, 54).loft(
      [
        [1.07, w[1] + 0.054, 0.148],
        [1.115, w[1] + 0.056, 0.151],
      ],
      8,
    );
  }
  if (t === 'apron') {
    q.use(S.ACCENT, 0, 50).loft(
      [
        [0.56, w[0] + 0.05, 0.215, 0, 0, B.SKIRT],
        [0.8, w[0] + 0.035, 0.142],
        [1.03, w[1] + 0.034, 0.13],
        [1.27, 0.14, 0.14],
      ],
      4,
      { a0: -1.25, a1: 1.25 },
    );
  }
  if (t === 'chef') {
    q.use(S.ACCENT, 0, 50).loft(
      [
        [1.36, 0.092, 0.1],
        [1.415, 0.08, 0.082],
      ],
      6,
    );
    q.own(0xf8f6f0, 0, 54).loft(
      [
        [0.52, w[0] + 0.05, 0.215, 0, 0, B.SKIRT],
        [0.78, w[0] + 0.04, 0.148],
        [0.99, w[1] + 0.032, 0.126],
      ],
      4,
      { a0: -1.5, a1: 1.5 },
    );
  }
  if (t === 'cardigan')
    q.own(0xf8f6f0, 0, 50).loft(
      [
        [0.88, w[0] + 0.03 + e, 0.134 + e],
        [1.03, w[1] + 0.03, 0.124],
        [1.23, w[2] + 0.016, 0.139],
        [1.37, 0.1, 0.112],
      ],
      2,
      { a0: -0.35, a1: 0.35 },
    );
}
function kimono(q, T, lod) {
  if (lod) {
    q.use(S.TOP, 0, 40).loft(
      [
        [0.08, 0.16, 0.14, 0, 0, B.SKIRT],
        [0.86, 0.17, 0.14],
        [1.36, 0.18, 0.12],
        [1.41, 0, 0],
      ],
      4,
      { a0: PI / 4, a1: PI * 2.25 },
    );
    return;
  }
  q.use(S.TOP, 0, 40).loft(
    [
      [0.075, 0.135, 0.13, 0, 0, B.SKIRT],
      [0.47, 0.158, 0.142, 0, 0, B.SKIRT],
      [0.86, 0.156, 0.125],
      [1.1, 0.135, 0.115],
      [1.25, 0.158, 0.12],
      [1.355, 0.16, 0.094],
      [1.42, 0.064, 0.06, 0, -0.008],
    ],
    8,
  );
  q.use(S.ACCENT, 0, 50).loft(
    [
      [0.99, 0.166, 0.142],
      [1.17, 0.162, 0.14],
    ],
    8,
  );
  if (T.sex === 'f') q.use(S.ACCENT, 0, 54, 1).box(-0.1, 0.97, -0.215, 0.1, 1.19, -0.135, 'xXYyz');
  q.own(0xf8f3ea, 0, 48).mb.quad([-0.045, 1.408, 0.064], [0, 1.255, 0.138], [0.045, 1.408, 0.064], [0, 1.42, 0.058]);
}
function arms(q, T, lod) {
  const f = T.sex === 'f',
    x0 = f ? 0.172 : 0.198,
    r = f ? 0.9 : 1,
    short = T.sleeve === 'short',
    wide = T.top === 'kimono';
  for (const s of [1, -1]) {
    const U = s > 0 ? B.UARM_L : B.UARM_R,
      F = s > 0 ? B.FARM_L : B.FARM_R,
      X = s * x0,
      W = s * (x0 + 0.03),
      E = s * (x0 + 0.016);
    if (lod) {
      q.use(S.TOP, U, 40, 1).loft(
        [
          [0.8, 0.036, 0.04, W, 0, F],
          [1.38, 0.056, 0.056, X],
        ],
        3,
      );
      continue;
    }
    if (T.gloves) q.own(0xf2f0e8, F, 24);
    else q.use(S.SKIN, F, 20);
    q.loft(
      [
        [0.765, 0, 0, W, 0.012],
        [0.8, 0.024, 0.037, W, 0.008],
        [0.875, 0.027 * r, 0.029 * r, W],
      ],
      4,
    );
    if (short) {
      q.use(S.SKIN, F, 20).loft(
        [
          [0.87, 0.028 * r, 0.03 * r, W],
          [SK.elbow, 0.037 * r, 0.038 * r, E, 0, U],
          [1.2, 0.041 * r, 0.043 * r, E, 0, U],
        ],
        4,
      );
      q.use(S.TOP, U, 40).loft(
        [
          [1.165, 0.059 * r, 0.063 * r, E],
          [1.335, 0.057 * r, 0.064 * r, X],
          [1.392, 0, 0, X * 0.92],
        ],
        4,
      );
    } else if (wide)
      q.use(S.TOP, U, 40).loft(
        [
          [0.8, 0.045, 0.125, W, -0.05, F],
          [0.9, 0.05, 0.12, W, -0.045, F],
          [1.05, 0.055, 0.075, E],
          [1.335, 0.058, 0.066, X],
          [1.392, 0, 0, X * 0.92],
        ],
        5,
      );
    else
      q.use(S.TOP, U, 40).loft(
        [
          [0.85, 0.036 * r, 0.038 * r, W, 0, F],
          [SK.elbow, 0.045 * r, 0.047 * r, E],
          [1.335, 0.054 * r, 0.061 * r, X],
          [1.392, 0, 0, X * 0.92],
        ],
        5,
      );
  }
}
function legs(q, T, lod) {
  const f = T.sex === 'f',
    l = T.legs,
    x = f ? 0.07 : 0.078,
    shoe = T.shoe ?? 0x5a4c48;
  for (const s of [1, -1]) {
    const H = s > 0 ? B.THIGH_L : B.THIGH_R,
      K = s > 0 ? B.SHIN_L : B.SHIN_R,
      X = s * x,
      bare = l === 'skirt' || l === 'shorts';
    if (lod) {
      if (T.top === 'kimono') continue;
      q.use(bare ? S.SKIN : S.BOTTOM, H, bare ? 20 : 60).loft(
        [
          [0, 0.05, 0.075, X, 0.02, K],
          [0.92, 0.075, 0.08, X],
        ],
        3,
      );
      continue;
    }
    q.own(shoe, K, 90).box(X - 0.042, 0, -0.07, X + 0.042, 0.078, 0.165, 'xXYzZ');
    if (T.top === 'kimono') {
      q.own(0xf8f3ea, K, 92).loft(
        [
          [0.07, 0.036, 0.045, X],
          [0.3, 0.04, 0.045, X],
        ],
        5,
      );
      continue;
    }
    if (l === 'skirt' || l === 'long') {
      const sock = T.sock;
      q.own(sock ?? 0x5a5562, K, 94).loft(
        sock === undefined
          ? [
              [0.07, 0.034, 0.038, X],
              [0.12, 0.036, 0.04, X],
            ]
          : [
              [0.07, 0.036, 0.042, X],
              [0.365, 0.061, 0.067, X],
            ],
        5,
      );
      if (l === 'skirt')
        q.use(S.SKIN, H, 20).loft(
          [
            [
              sock === undefined ? 0.11 : 0.35,
              sock === undefined ? 0.034 : 0.044,
              sock === undefined ? 0.038 : 0.049,
              X,
              0,
              K,
            ],
            [SK.knee, 0.05, 0.054, X],
            [0.72, 0.066, 0.07, X],
          ],
          5,
        );
      continue;
    }
    if (l === 'shorts') {
      q.own(T.sock ?? 0xf4f2ea, K, 94).loft(
        [
          [0.07, 0.04, 0.046, X],
          [0.17, 0.045, 0.051, X],
        ],
        4,
      );
      q.use(S.SKIN, H, 20).loft(
        [
          [0.16, 0.038, 0.044, X, 0, K],
          [SK.knee, 0.053, 0.058, X],
          [0.62, 0.06, 0.064, X],
        ],
        4,
      );
      q.use(S.BOTTOM, H, 60).loft(
        [
          [0.57, 0.086, 0.096, X],
          [0.8, 0.081, 0.095, X],
          [0.92, 0.055, 0.07, X * 0.9],
        ],
        5,
      );
      continue;
    }
    const tight = l === 'tights';
    q.use(S.BOTTOM, H, 60).loft(
      [
        [0.055, tight ? 0.038 : 0.064, tight ? 0.042 : 0.084, X, 0, K],
        [SK.knee, tight ? 0.052 : 0.062, tight ? 0.056 : 0.07, X],
        [0.8, 0.08, 0.092, X],
        [0.92, 0.055, 0.07, X * 0.9],
      ],
      6,
    );
  }
  if (T.top === 'kimono') return;
  if (l === 'skirt' || l === 'long') {
    const y = l === 'long' ? 0.2 : (T.hem ?? 0.45),
      w = l === 'long' ? 0.215 : 0.2;
    if (lod)
      q.use(S.BOTTOM, B.SKIRT, 60).loft(
        [
          [y, w * 1.1, w],
          [0.98, 0.13, 0.11, 0, 0, 0],
        ],
        4,
        { a0: PI / 4, a1: PI * 2.25 },
      );
    else
      q.use(S.BOTTOM, B.SKIRT, 60).loft(
        [
          [y, w, w * 0.94],
          [0.84, 0.168, 0.138, 0, 0, 0],
          T.top === 'tee' ? [1.0, 0.143, 0.118, 0, 0, 0] : [0.98, 0.124, 0.1, 0, 0, 0],
        ],
        8,
      );
  } else if (!lod)
    q.use(S.BOTTOM, 0, 60).loft(
      [
        [0.8, 0.122, 0.088],
        [0.98, 0.128, 0.09],
      ],
      8,
    );
}

// ------------------------------------------------------------------------------------------------ things to carry
const wheel = (q, x, z, r, w, n = 6) => {
  const mb = q.mb;
  mb.push()
    .translate(x, r, z)
    .rotateZ(PI / 2)
    .cyl(0, -w / 2, 0, r, w, n, { capBottom: true })
    .pop();
};
const STRAP = [
  [1.02, 0.128],
  [1.24, 0.14],
  [1.385, 0.078],
  [1.413, -0.03],
];
const straps = (q) => {
  for (const x of [0.105, -0.105])
    for (let i = 1; i < 4; i++) {
      const [y0, z0] = STRAP[i - 1],
        [y1, z1] = STRAP[i];
      q.mb.quad([x - 0.019, y0, z0], [x + 0.019, y0, z0], [x + 0.019, y1, z1], [x - 0.019, y1, z1]);
    }
};
const ITEMS = {
  briefcase: (q, l) =>
    q.own(0x7a5a46, B.HAND_R, 100).box(-0.265, 0.47, -0.19, -0.195, 0.75, 0.21, l ? 'xYzZ' : 'xXYyzZ'),
  schoolbag: (q, l) => {
    q.own(0x5a4c55, B.HAND_L, 100).box(0.185, 0.5, -0.18, 0.27, 0.74, 0.2, l ? 'XYzZ' : 'xXYyzZ');
    if (!l) q.use(S.ACCENT, B.HAND_L, 104).box(0.27, 0.52, 0.12, 0.3, 0.6, 0.17, 'XYyzZ');
  },
  tote: (q, l) => {
    q.use(S.ACCENT, 0, 100).box(0.185, 0.78, -0.17, 0.27, 1.06, 0.17, l ? 'XYzZ' : 'xXYyzZ');
    if (!l)
      q.use(S.ACCENT, 0, 100, 1)
        .beam([0.215, 1.06, 0.1], [0.165, 1.4, 0.03], 0.02, 0.028)
        .beam([0.165, 1.4, -0.03], [0.215, 1.06, -0.1], 0.02, 0.028);
  },
  crossbag: (q, l) => {
    q.use(S.ACCENT, 0, 100).box(-0.27, 0.8, -0.13, -0.18, 0.99, 0.13, l ? 'xYzZ' : 'xXYyzZ');
    if (!l)
      q.use(S.ACCENT, 0, 100, 1)
        .beam([-0.19, 0.99, 0.1], [0.02, 1.24, 0.134], 0.03, 0.016)
        .beam([0.02, 1.24, 0.134], [0.12, 1.4, 0.055], 0.03, 0.016);
  },
  backpack: (q, l) => {
    q.use(S.ACCENT, 0, 100).box(-0.145, 0.95, -0.3, 0.145, 1.36, -0.125, l ? 'xXYz' : 'xXYyz');
    if (!l) {
      q.use(S.ACCENT, 0, 104, 1).box(-0.105, 0.98, -0.35, 0.105, 1.14, -0.3, 'xXYyz');
      straps(q);
    }
  },
  randoseru: (q, l) => {
    q.use(S.ACCENT, 0, 100).box(-0.15, 0.95, -0.33, 0.15, 1.36, -0.125, l ? 'xXYz' : 'xXYyz');
    if (!l) {
      q.use(S.ACCENT, 0, 104, 1).box(-0.155, 1.06, -0.36, 0.155, 1.385, -0.33, 'xXYyz');
      straps(q);
    }
  },
  thermobox: (q, l) => {
    q.use(S.ACCENT, 0, 100).box(-0.23, 0.98, -0.56, 0.23, 1.5, -0.13, l ? 'xXYz' : 'xXYyzZ');
    if (!l) q.own(0xf8f6f0, 0, 104).box(-0.25, 1.36, -0.58, 0.25, 1.4, -0.11, 'xXYyzZ');
  },
  camera: (q, l) => {
    if (l) return;
    q.own(0x4a5463, B.CAMERA, 100)
      .box(-0.062, 1.13, 0.13, 0.062, 1.21, 0.185)
      .mb.push()
      .translate(0, 1.165, 0.185)
      .rotateX(PI / 2)
      .cyl(0, 0, 0, 0.032, 0.05, 6)
      .pop();
    q.own(0x4a5463, 0, 100)
      .beam([0.055, 1.2, 0.14], [0.05, 1.41, 0.055], 0.018, 0.012)
      .beam([-0.055, 1.2, 0.14], [-0.05, 1.41, 0.055], 0.018, 0.012);
  },
  shopping: (q, l) => {
    q.use(S.ACCENT, B.HAND_L, 100).box(0.19, 0.42, -0.13, 0.3, 0.7, 0.15, l ? 'XYzZ' : 'xXYyzZ');
    if (!l) q.own(0xf4ead8, B.HAND_R, 102).box(-0.29, 0.46, -0.11, -0.2, 0.7, 0.13);
  },
  leek: (q, l) => {
    q.own(0xf7f5ec, B.HAND_L, 100).box(0.185, 0.45, -0.14, 0.29, 0.7, 0.14, l ? 'XYzZ' : 'xXYyzZ');
    if (!l) q.own(0x7cc06a, B.HAND_L, 104).beam([0.24, 0.7, 0.06], [0.25, 0.93, 0.17], 0.035, 0.035, true);
  },
  clipboard: (q, l) => {
    if (!l) q.own(0xf4ead8, B.FARM_L, 100).box(0.17, 0.78, 0.05, 0.19, 1.02, 0.24);
  },
  tray: (q, l) => {
    if (!l) q.own(0xb98a5e, B.HAND_L, 100).box(0.24, 0.6, -0.16, 0.262, 0.86, 0.18);
  },
  baton: (q, l) => {
    if (!l) q.own(0xff5a48, B.HAND_R, 100).beam([-0.225, 0.8, 0.02], [-0.23, 0.42, 0.05], 0.04, 0.04, true);
  },
  cane: (q, l) => {
    if (!l)
      q.own(0x8f6a4a, B.CANE, 100)
        .beam([-0.235, 0, 0.12], [-0.228, 0.8, 0.03], 0.024, 0.024)
        .beam([-0.228, 0.81, -0.05], [-0.228, 0.81, 0.08], 0.028, 0.026, true);
  },
  phone: (q, l) => {
    if (!l) q.own(0x4a5a78, B.PHONE, 100).box(-0.265, 0.72, 0.03, -0.19, 0.865, 0.045);
  },
  suitcase: (q, l) => {
    q.use(S.ACCENT, B.GROUND, 100).box(-0.42, 0.07, -0.72, -0.16, 0.64, -0.36, l ? 'xXYzZ' : 'xXYyzZ');
    if (l) return;
    q.use(S.ACCENT, B.GROUND, 104, 1).box(-0.43, 0.32, -0.73, -0.15, 0.36, -0.35, 'xXYyzZ');
    q.own(0xb9c3cb, B.GROUND, 106);
    for (const x of [-0.34, -0.24]) q.beam([x, 0.64, -0.39], [x, 0.87, -0.31], 0.018, 0.018);
    q.beam([-0.37, 0.88, -0.305], [-0.21, 0.88, -0.305], 0.026, 0.026, true);
    q.own(0x4a5463, B.GROUND, 108);
    for (const x of [-0.39, -0.19])
      for (const z of [-0.67, -0.41]) q.box(x - 0.015, 0, z - 0.035, x + 0.015, 0.07, z + 0.035, 'xXzZ');
  },
  cart: (q, l) => {
    q.use(S.ACCENT, B.GROUND, 100).box(-0.4, 0.13, -0.66, -0.12, 0.68, -0.4, l ? 'xXYzZ' : 'xXYyzZ');
    if (l) return;
    q.own(0xb9c3cb, B.GROUND, 106)
      .beam([-0.26, 0.68, -0.41], [-0.255, 0.86, -0.3], 0.024, 0.024)
      .beam([-0.34, 0.87, -0.295], [-0.18, 0.87, -0.295], 0.028, 0.028, true);
    q.own(0x4a5463, B.GROUND, 108);
    for (const x of [-0.37, -0.15]) wheel(q, x, -0.56, 0.08, 0.03);
  },
  stroller: (q, l) => {
    const g = B.GROUND;
    if (l) {
      q.use(S.ACCENT, g, 100).box(-0.22, 0.32, 0.55, 0.22, 0.95, 1.1, 'xXYzZ');
      return;
    }
    q.own(0xe8ecee, g, 106);
    for (const s of [1, -1])
      q.beam([s * 0.24, 1.0, 0.34], [s * 0.24, 0.6, 0.6], 0.028, 0.028).beam(
        [s * 0.24, 0.6, 0.6],
        [s * 0.24, 0.12, 1.12],
        0.028,
        0.028,
      );
    q.beam([-0.26, 1.01, 0.335], [0.26, 1.01, 0.335], 0.035, 0.035, true);
    q.use(S.ACCENT, g, 100).box(-0.21, 0.4, 0.62, 0.21, 0.56, 1.1).box(-0.21, 0.56, 0.6, 0.21, 0.98, 0.68, 'xXYzZ');
    q.mb
      .push()
      .translate(0, 0.78, 0.76)
      .rotateZ(PI / 2);
    q.use(S.ACCENT, g, 104, 1).mb.cyl(0, -0.215, 0, 0.27, 0.43, 5, {
      a0: PI * -0.3,
      a1: PI * 0.62,
      cap: true,
      capBottom: true,
    });
    q.mb.pop();
    q.own(0xfff0d0, g, 112).loft(
      [
        [0.56, 0.1, 0.13, 0, 0.85],
        [0.68, 0.08, 0.1, 0, 0.82],
        [0.72, 0, 0, 0, 0.8],
      ],
      5,
    );
    q.own(0x4a5463, g, 108);
    for (const x of [-0.26, 0.26])
      for (const z of [0.62, 1.1])
        q.mb
          .push()
          .translate(x, 0.1, z)
          .rotateZ(PI / 2)
          .cyl(0, -0.02, 0, 0.1, 0.04, 6, { capBottom: true })
          .pop();
  },
  dog: (q, l) => {
    const X = -0.42,
      Z = 0.85,
      d = B.DOG,
      c = q.T.dog ?? 0xd9a066;
    const along = (R, n) => {
      q.mb
        .push()
        .translate(X, 0, 0)
        .rotateX(PI / 2);
      q.loft(
        R.map(([z, r, y, h = r]) => [z, r, h, 0, -y]),
        n,
      );
      q.mb.pop();
    };
    if (l) {
      q.own(c, d, 120).box(X - 0.08, 0.2, Z - 0.24, X + 0.08, 0.38, Z + 0.3, 'xXYzZ');
      return;
    }
    q.own(c, d, 120);
    along(
      [
        [Z - 0.27, 0, 0.33],
        [Z - 0.22, 0.075, 0.31, 0.08],
        [Z + 0.12, 0.085, 0.3, 0.095],
        [Z + 0.22, 0.05, 0.38, 0.06],
        [Z + 0.23, 0, 0.4],
      ],
      6,
    );
    along(
      [
        [Z + 0.14, 0, 0.45],
        [Z + 0.18, 0.068, 0.455],
        [Z + 0.28, 0.055, 0.45],
        [Z + 0.38, 0.026, 0.43],
        [Z + 0.39, 0, 0.43],
      ],
      5,
    );
    q.own(0xf6ead6, d, 122).beam([X, 0.36, Z - 0.25], [X, 0.5, Z - 0.33], 0.035, 0.035, true);
    for (const s of [1, -1]) {
      q.own(c, d, 124).mb.tri(
        [X + s * 0.02 - 0.02, 0.5, Z + 0.215],
        [X + s * 0.05 + 0.012, 0.5, Z + 0.215],
        [X + s * 0.05, 0.575, Z + 0.2],
      );
      q.mb.tri(
        [X + s * 0.05 + 0.012, 0.5, Z + 0.21],
        [X + s * 0.02 - 0.02, 0.5, Z + 0.21],
        [X + s * 0.05, 0.575, Z + 0.195],
      );
      for (const e of [1, -1])
        q.own(c, s * e > 0 ? B.DOG_A : B.DOG_B, 120).loft(
          [
            [0, 0.022, 0.026, X + s * 0.05, Z + (e > 0 ? 0.13 : -0.19)],
            [0.27, 0.03, 0.036, X + s * 0.05, Z + (e > 0 ? 0.12 : -0.18)],
          ],
          3,
        );
    }
    q.own(0xe05a4a, d, 126).loft(
      [
        [0.38, 0.062, 0.062, X, Z + 0.17],
        [0.41, 0.06, 0.06, X, Z + 0.18],
      ],
      5,
    );
    q.own(0xe05a4a, B.GROUND, 128).beam([X, 0.42, Z + 0.12], [-0.24, 0.93, 0.33], 0.012, 0.012);
  },
};

// ------------------------------------------------------------------------------------------------ types
const HAIR_D = [0x54464a, 0x4d4a5c, 0x6a5048, 0x7d5a46, 0x4a5068, 0x8f6648],
  HAIR_Y = [0x5a4a4c, 0x6e5148, 0x4d5270, 0x96694a, 0xb98a58, 0x6f7fb0, 0xb5707c, 0xd9b878, 0x585068],
  GREY = [0xc3c8cf, 0xe4e2dc, 0xa3abb5, 0xd3cfc8];
const LIGHT = [0xf4f1ea, 0xcfe2f2, 0xf3dcc8, 0xe2ecd9, 0xf6d2da, 0xe3dcf0],
  CLEAR = [0xe88a73, 0x7fb2e0, 0xf0c45a, 0x8fcab0, 0xb7a6d9, 0xf0a9bc, 0xf4f1ea, 0xd9705f, 0x6f97cc, 0xa8c67c],
  DARK = [0x54678c, 0x5f6b80, 0x6a6470, 0x4d5c78, 0x7a6f68],
  JEANS = [0x6f8fbe, 0x5a77a6, 0x87a3c8, 0x55688a, 0xc9b594, 0x8c8678],
  BAGS = [0xc8705a, 0xd9a35c, 0x5f86b8, 0x7aa88a, 0xe6d3b0, 0x9a6f9c, 0xf0c45a];
/** speed m/s, r = room a person needs (radius), rain: may hold an umbrella, sit: may sit down, day: weights of the hours (see WHEN), zones: groups of zones (see WHERE). */
const def = (id, zh, o) => ({
  id: 'person_' + id,
  zh,
  k: 1,
  hs: 1,
  sex: 'm',
  hair: 'short',
  hat: 'none',
  top: 'tee',
  legs: 'trousers',
  sleeve: 'long',
  items: [],
  arms: ARMS.WALK,
  speed: 1.32,
  r: 0.3,
  front: 0.3,
  back: 0.3,
  rain: 1,
  sit: 1,
  hairs: HAIR_D,
  tops: CLEAR,
  bottoms: JEANS,
  accents: BAGS,
  ...o,
});
const F = { sex: 'f' };
export const PEOPLE = [
  def('salaryman', '上班族', {
    top: 'suit',
    items: ['briefcase'],
    tops: DARK,
    bottoms: DARK,
    match: 1,
    accents: [0xc8504a, 0x4f7fc0, 0xd9a35c, 0x5f9a80],
    arms: ARMS.CARRY,
    speed: 1.5,
    w: { office: 9, shop: 2, home: 1.6, station: 5 },
    t: 'work',
  }),
  def('officeman', '衬衫职员', {
    top: 'shirt',
    items: ['phone'],
    tops: LIGHT,
    bottoms: DARK,
    accents: [0x4f7fc0, 0xc8504a, 0x6a6fa8],
    speed: 1.45,
    w: { office: 7, shop: 2, home: 1, station: 4 },
    t: 'work',
  }),
  def('officelady', '职业女性', {
    ...F,
    hair: 'bob',
    top: 'suit',
    legs: 'skirt',
    items: ['tote'],
    tops: [0x5f6b80, 0xe6d8c4, 0x7f8fb0, 0xc3ccd6, 0xb08a90],
    bottoms: DARK,
    match: 0.6,
    shoe: 0x4d4854,
    arms: ARMS.BAG,
    speed: 1.36,
    w: { office: 7, shop: 2, home: 1.2, station: 4 },
    t: 'work',
  }),
  def('officelady_b', '通勤女性', {
    ...F,
    hair: 'long',
    top: 'coat',
    legs: 'tights',
    items: ['phone', 'tote'],
    tops: [0xd9c4a0, 0xb9c8d8, 0xe8c8c0, 0x8fa0b8],
    bottoms: DARK,
    shoe: 0x6a5048,
    arms: ARMS.BAG,
    w: { office: 5, shop: 3, home: 1.4, station: 3 },
    t: 'work',
  }),
  def('sailor', '水手服女生', {
    ...F,
    k: 0.93,
    hs: 1.05,
    hair: 'long',
    top: 'sailor',
    legs: 'skirt',
    hem: 0.47,
    items: ['schoolbag'],
    sock: 0xf6f4ee,
    tops: [0xf8f6f0],
    bottoms: [0x54678c, 0x5a6f98],
    accents: [0xe0564a, 0x4f86d0, 0xf0c45a],
    hairs: HAIR_Y,
    arms: ARMS.CARRY,
    speed: 1.25,
    w: { shop: 2.4, home: 2.6, station: 2, civic: 3 },
    t: 'school',
  }),
  def('blazer', '西装校服女生', {
    ...F,
    k: 0.94,
    hs: 1.05,
    hair: 'tail',
    top: 'blazer',
    legs: 'skirt',
    hem: 0.47,
    items: ['backpack'],
    sock: 0x4d5a78,
    tops: [0x5a6f98, 0x7a6a5e, 0x6a8478],
    bottoms: [0xb0707a, 0x7f8fb0, 0x8f8a80],
    accents: [0xe0564a, 0x5f86b8, 0xf0c45a],
    hairs: HAIR_Y,
    speed: 1.25,
    w: { shop: 2.2, home: 2.2, station: 2, civic: 3 },
    t: 'school',
  }),
  def('gakuran', '学生服男生', {
    k: 0.98,
    hs: 1.03,
    top: 'gakuran',
    items: ['schoolbag'],
    tops: [0x4d566e, 0x4a5a80],
    bottoms: [0x4d566e, 0x4a5a80],
    match: 1,
    hairs: HAIR_Y,
    arms: ARMS.CARRY,
    w: { shop: 1.8, home: 2.4, station: 2, civic: 3 },
    t: 'school',
  }),
  def('boyblazer', '校服男生', {
    k: 0.98,
    hs: 1.03,
    top: 'blazer',
    items: ['backpack'],
    tops: [0x5a6f98, 0x7a6a5e],
    bottoms: [0x9aa3b0, 0x8f8a80],
    hairs: HAIR_Y,
    w: { shop: 1.8, home: 2, station: 2, civic: 3 },
    t: 'school',
  }),
  def('oldman', '拄杖老人', {
    k: 0.94,
    hair: 'bald',
    hat: 'flat',
    top: 'cardigan',
    items: ['cane'],
    tops: [0xb99a78, 0x8fa08a, 0x9aa3b0, 0xa8806a],
    bottoms: [0x8c8678, 0x7a808c],
    hairs: GREY,
    accents: [0x8a7a68, 0x6f7f90, 0xa08a70],
    arms: ARMS.CANE,
    speed: 0.78,
    w: { shop: 1, home: 3, old: 6, park: 4 },
    t: 'elder',
  }),
  def('oldlady', '推车奶奶', {
    ...F,
    k: 0.88,
    hair: 'bun',
    top: 'cardigan',
    legs: 'long',
    items: ['cart'],
    tops: [0xc6a0b0, 0x9fb09a, 0xb9a6c8, 0xd9b8a0],
    bottoms: [0x7a7480, 0x6f7f90, 0x8a7068],
    hairs: GREY,
    arms: ARMS.PULL,
    speed: 0.75,
    back: 0.75,
    sit: 0,
    rain: 0,
    w: { shop: 1, home: 3, old: 6, park: 1.5 },
    t: 'elder',
  }),
  def('child_red', '小学生', {
    ...F,
    k: 0.73,
    hs: 1.22,
    hair: 'twin',
    hat: 'kid',
    top: 'tee',
    legs: 'skirt',
    hem: 0.47,
    sleeve: 'short',
    items: ['randoseru'],
    sock: 0xf6f4ee,
    shoe: 0xe88a73,
    tops: LIGHT,
    bottoms: [0x6f97cc, 0xe88a73, 0x7a86b0],
    accents: [0xd9504a, 0xe87f9a, 0xb58ad0],
    hairs: HAIR_Y,
    speed: 1.08,
    sit: 0,
    r: 0.26,
    w: { home: 3, old: 2.5, shop: 0.8, civic: 3 },
    t: 'school',
  }),
  def('child_boy', '小男孩', {
    k: 0.72,
    hs: 1.22,
    hat: 'kid',
    legs: 'shorts',
    sleeve: 'short',
    items: ['randoseru'],
    shoe: 0x5f86b8,
    bottoms: [0x55688a, 0x8c8678, 0x5f7f6a],
    accents: [0x4d5c78, 0x4f86c0, 0x5f9a80],
    hairs: HAIR_Y,
    speed: 1.12,
    sit: 0,
    r: 0.26,
    w: { home: 3, old: 2.5, shop: 0.8, civic: 3 },
    t: 'school',
  }),
  def('kid_play', '玩耍的孩子', {
    k: 0.66,
    hs: 1.26,
    hair: 'bob',
    legs: 'shorts',
    sleeve: 'short',
    shoe: 0xe88a73,
    bottoms: CLEAR,
    hairs: HAIR_Y,
    speed: 1.15,
    sit: 0,
    r: 0.25,
    w: { home: 1.4, park: 6, shop: 1.2, fun: 4 },
    t: 'leisure',
  }),
  def('tourist', '相机游客', {
    hat: 'safari',
    top: 'tee',
    sleeve: 'short',
    legs: 'shorts',
    items: ['camera', 'backpack'],
    sock: 0x9aa3b0,
    shoe: 0x9a7a58,
    bottoms: [0xc9b594, 0x8c8678, 0x7f9070],
    speed: 1.05,
    back: 0.4,
    w: { shop: 2, sight: 9, fun: 4, station: 1.5 },
    t: 'leisure',
    tour: 1,
  }),
  def('traveler', '拉行李箱的旅客', {
    ...F,
    hair: 'tail',
    top: 'hoodie',
    legs: 'tights',
    items: ['suitcase'],
    shoe: 0xf4f1ea,
    hairs: HAIR_Y,
    arms: ARMS.PULL,
    speed: 1.2,
    back: 0.85,
    sit: 0,
    rain: 0,
    w: { shop: 0.8, sight: 2, station: 6, office: 0.8, air: 9 },
    t: 'leisure',
    tour: 1,
  }),
  def('runner', '跑步男子', {
    top: 'tee',
    sleeve: 'short',
    legs: 'shorts',
    hat: 'band',
    hair: 'crop',
    shoe: 0xf4f1ea,
    accents: CLEAR,
    bottoms: DARK,
    arms: ARMS.RUN,
    speed: 2.75,
    rain: 0,
    sit: 0,
    front: 0.5,
    w: { home: 0.35, park: 3, water: 3 },
    t: 'sport',
  }),
  def('runner_f', '跑步女子', {
    ...F,
    top: 'tee',
    sleeve: 'short',
    legs: 'tights',
    hat: 'cap',
    hair: 'tail',
    shoe: 0xf0a9bc,
    accents: LIGHT,
    bottoms: DARK,
    arms: ARMS.RUN,
    speed: 2.6,
    rain: 0,
    sit: 0,
    front: 0.5,
    w: { home: 0.35, park: 3, water: 3 },
    t: 'sport',
  }),
  def('worker', '建筑工人', {
    hat: 'helmet',
    hair: 'crop',
    top: 'vest',
    gloves: 1,
    shoe: 0x6a5a50,
    tops: [0x7f9fc0, 0x8f9aa8, 0x9aa88a],
    bottoms: [0x6f86a8, 0x7a808c, 0x8a8f7a],
    speed: 1.25,
    w: { office: 0.5, shop: 0.4, home: 0.4, ind: 9 },
    t: 'work',
  }),
  def('chef', '厨师', {
    hat: 'toque',
    hair: 'crop',
    top: 'chef',
    tops: [0xf8f6f0, 0xeef2f4],
    bottoms: DARK,
    accents: [0xd9504a, 0x4f7fc0, 0xf0c45a],
    items: ['phone'],
    rain: 0.3,
    w: { shop: 0.7, old: 0.5, fun: 0.5 },
    t: 'shop',
  }),
  def('clerk', '店员', {
    ...F,
    hair: 'tail',
    top: 'apron',
    legs: 'trousers',
    items: ['tray'],
    tops: LIGHT,
    bottoms: DARK,
    accents: [0x5f9a80, 0xc8705a, 0x5a77a6, 0xd9a35c],
    w: { shop: 1.6, old: 1, fun: 1 },
    t: 'shop',
  }),
  def('kimono', '和服女子', {
    ...F,
    hair: 'bun',
    top: 'kimono',
    legs: 'long',
    tops: [0xf0b6c4, 0x9cc4e6, 0xb7a6d9, 0xa8d0b4, 0xf0d9a8, 0xd98a8a],
    accents: [0xd9705f, 0xe8bf5a, 0x5a6e96, 0x7aa88a, 0xf4ead8],
    shoe: 0x8a4a48,
    speed: 0.85,
    sit: 0.5,
    w: { sight: 5, old: 0.8, shop: 0.4 },
    t: 'leisure',
  }),
  def('yukata', '羽织男子', {
    hair: 'short',
    top: 'kimono',
    legs: 'long',
    tops: [0x6a7a98, 0x7f8f86, 0x8a7a70, 0x5f6f88],
    accents: [0x4d5c78, 0xb99a78, 0xe6dcc8],
    shoe: 0x7a5a46,
    speed: 0.95,
    sit: 0.5,
    w: { sight: 2.5, old: 0.6, shop: 0.2 },
    t: 'leisure',
  }),
  def('stroller', '推婴儿车的家长', {
    ...F,
    hair: 'bob',
    top: 'cardigan',
    legs: 'trousers',
    items: ['stroller'],
    tops: [0xa8c6e0, 0xf0c0b0, 0xc6d8a8, 0xe3d0ea],
    accents: [0x5f86b8, 0xd98a78, 0x7aa88a, 0x8a84a8],
    arms: ARMS.PUSH,
    speed: 1.02,
    front: 1.3,
    r: 0.36,
    sit: 0,
    rain: 0,
    w: { home: 1.2, park: 2.4, shop: 0.8, water: 1.4 },
    t: 'leisure',
  }),
  def('dogwalker', '遛狗的人', {
    hat: 'cap',
    top: 'hoodie',
    items: ['dog'],
    arms: ARMS.LEASH,
    speed: 1.05,
    front: 1.2,
    r: 0.42,
    sit: 0,
    rain: 0,
    w: { home: 1.5, park: 3, water: 3, old: 1 },
    t: 'sport',
  }),
  def('courier', '外卖骑手', {
    hat: 'moto',
    hair: 'crop',
    top: 'tee',
    items: ['thermobox', 'phone'],
    tops: [0xf4f1ea, 0x5f7f98],
    bottoms: DARK,
    accents: [0x3fb5a8, 0xf08a4a, 0xf0c038],
    arms: ARMS.WALK,
    speed: 1.7,
    back: 0.6,
    sit: 0,
    rain: 0,
    w: { shop: 0.9, office: 0.6, home: 0.5 },
    t: 'shop',
  }),
  def('youth', '耳机青年', {
    hair: 'short',
    hat: 'phones',
    top: 'hoodie',
    items: ['phone', 'crossbag'],
    shoe: 0xf4f1ea,
    hairs: HAIR_Y,
    w: { shop: 6, home: 2, station: 3, fun: 5, civic: 5, office: 1 },
    t: 'leisure',
  }),
  def('summergirl', '草帽少女', {
    ...F,
    hair: 'long',
    hat: 'straw',
    top: 'tee',
    sleeve: 'short',
    legs: 'long',
    items: ['crossbag'],
    shoe: 0xd9b08a,
    tops: LIGHT,
    bottoms: [0xf4f1ea, 0xbcd8f0, 0xf6d2da, 0xf3e2b0],
    hairs: HAIR_Y,
    speed: 1.12,
    w: { shop: 3, home: 1.2, park: 3, fun: 5, water: 4, sight: 3 },
    t: 'leisure',
  }),
  def('shopper', '购物的女性', {
    ...F,
    hair: 'long',
    top: 'cardigan',
    legs: 'long',
    items: ['shopping'],
    tops: CLEAR,
    bottoms: [0xe6d8c4, 0x8fa0b8, 0xc9a0a0, 0xd9d4cc],
    arms: ARMS.CARRY,
    speed: 1.12,
    w: { shop: 7, home: 1, fun: 2, station: 1 },
    t: 'leisure',
  }),
  def('housewife', '买菜归来', {
    ...F,
    hair: 'bun',
    top: 'tee',
    sleeve: 'short',
    legs: 'trousers',
    items: ['leek', 'tote'],
    tops: LIGHT,
    bottoms: JEANS,
    arms: ARMS.CARRY,
    speed: 1.18,
    w: { home: 4, old: 5, shop: 1.4 },
    t: 'day',
  }),
  def('polo', '休闲男子', {
    hair: 'crop',
    top: 'tee',
    sleeve: 'short',
    items: ['phone'],
    bottoms: JEANS,
    speed: 1.25,
    w: { shop: 5, home: 3.5, old: 3, park: 4, fun: 4, station: 2, water: 4, office: 1, ind: 2 },
    t: 'leisure',
  }),
  def('casual_f', '休闲女子', {
    ...F,
    hair: 'bob',
    top: 'hoodie',
    legs: 'skirt',
    items: ['crossbag', 'phone'],
    sock: 0xf6f4ee,
    shoe: 0xf4f1ea,
    bottoms: JEANS,
    hairs: HAIR_Y,
    w: { shop: 6, home: 2.6, old: 2, park: 3, fun: 4, station: 2, water: 3, civic: 4, office: 1 },
    t: 'leisure',
  }),
  def('guard', '保安', {
    hat: 'cap',
    hair: 'crop',
    top: 'shirt',
    items: ['baton'],
    tops: [0x9cc0e0, 0xb8c8d8],
    bottoms: [0x4d5c78],
    accents: [0x4d5c78, 0x55688a],
    gloves: 1,
    shoe: 0x4a4650,
    speed: 1.0,
    sit: 0,
    w: { office: 0.5, shop: 0.35, station: 1, ind: 1.5 },
    t: 'any',
  }),
];
export const TYPE_INDEX = Object.fromEntries(PEOPLE.map((t, i) => [t.id, i]));

/** Builds one type. lod 0: 330 to 400 triangles for the body, plus hat, bags and what the person pushes or leads; lod 1: 50 to 76. */
export function buildPerson(mb, T, lod) {
  if (lod > 1) return;
  const q = new Kit(mb, T);
  mb.push().scale(T.k);
  head(q, T, lod);
  torso(q, T, lod);
  arms(q, T, lod);
  legs(q, T, lod);
  for (const i of T.items) ITEMS[i](q, lod);
  mb.pop();
}
/** Open umbrella in the coordinates of its bearer (hand of pose ARMS.UMBRELLA). */
export function buildUmbrella(mb, lod) {
  const q = new Kit(mb, UMBRELLA),
    n = lod ? 6 : 8,
    x = -0.13,
    z = 0.12,
    R = [
      [1.9, 0.52, 0.52, x, z],
      [2.03, 0.33, 0.33, x + 0.01, z],
      [2.12, 0, 0, x + 0.02, z],
    ];
  q.use(S.ACCENT, B.UMBRELLA, 130).loft(lod ? [R[0], R[2]] : R, n);
  q.use(S.ACCENT, B.UMBRELLA, 134, 2).loft(
    [
      [2.085, 0, 0, x + 0.02, z],
      [1.9, 0.515, 0.515, x, z],
    ],
    n,
  );
  if (lod) return;
  q.own(0x6a7686, B.UMBRELLA, 138)
    .beam([-0.2, 1.24, 0.335], [x + 0.02, 2.07, z], 0.018, 0.018)
    .beam([-0.205, 1.17, 0.352], [-0.198, 1.27, 0.328], 0.03, 0.03, true);
}
export const UMBRELLA = def('umbrella', '雨伞', {
  accents: [0xf0f4f6, 0x7fb2e0, 0xe88a73, 0x54678c, 0xf0c45a, 0x8fcab0, 0xb7a6d9, 0xd9504a],
});

/** Shapes for the shadow pass, a little slimmer than the visible body so that nobody shades himself: upper body, one leg (joint at the origin), things. */
export const SHADOWS = {
  body(mb) {
    const k = (r) => r * 0.88,
      L = new Kit(mb, PEOPLE[0]);
    L.own(0xffffff).loft(
      [
        [0.8, k(0.14), k(0.1)],
        [1.03, k(0.135), k(0.1)],
        [1.34, k(0.19), k(0.1)],
        [1.42, 0.045, 0.045],
        [1.47, 0.06, 0.06],
        [1.57, 0.095, 0.1],
        [1.68, 0.08, 0.085],
        [1.71, 0, 0],
      ],
      6,
    );
    for (const s of [1, -1])
      L.loft(
        [
          [0.8, 0.022, 0.028, s * 0.215],
          [1.34, 0.04, 0.045, s * 0.185],
        ],
        3,
      );
  },
  leg(mb) {
    new Kit(mb, PEOPLE[0]).own(0xffffff).loft(
      [
        [-0.88, 0.036, 0.05, 0, 0.02],
        [-0.41, 0.045, 0.05],
        [0.02, 0.065, 0.07],
      ],
      4,
    );
  },
  skirt(mb) {
    new Kit(mb, PEOPLE[0]).own(0xffffff).loft(
      [
        [0.46, 0.17, 0.155],
        [0.86, 0.13, 0.11],
        [0.98, 0.1, 0.08],
      ],
      6,
    );
  },
  cart(mb) {
    mb.use(0xffffff).box(-0.18, 0.12, 0.6, 0.18, 0.92, 1.05, 'xXyYzZ');
  },
  trolley(mb) {
    mb.use(0xffffff).box(-0.38, 0.08, -0.66, -0.17, 0.62, -0.4, 'xXyYzZ');
  },
  dog(mb) {
    mb.use(0xffffff)
      .box(-0.47, 0.22, 0.64, -0.37, 0.36, 1.02, 'xXyYzZ')
      .box(-0.46, 0, 0.66, -0.38, 0.22, 0.7, 'xXzZ')
      .box(-0.46, 0, 0.95, -0.38, 0.22, 0.99, 'xXzZ');
  },
  umbrella(mb) {
    mb.use(0xffffff);
    mb.cyl(-0.13, 1.91, 0.12, 0.49, 0.17, 8, { r1: 0.02 });
  },
};
export const props = Object.fromEntries([
  ...PEOPLE.map((T) => [T.id, { build: (mb, lod) => buildPerson(mb, T, lod), cast: true, maxLod: 1 }]),
  [
    'umbrella_open',
    {
      build: (mb, lod) => {
        if (lod < 2) buildUmbrella(mb, lod);
      },
      cast: true,
      maxLod: 1,
    },
  ],
]);
