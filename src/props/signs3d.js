// Road sign hardware: plates, boards, poles, masts and gantries, shared by the signage layer and by the sign props below.
// Local frame everywhere: origin on the ground at the pole, +z faces the reader, +x is the reader's right (towards the road for a pole
// on the left kerb). Printed layers sit 22 mm (lod 1: 120 mm) in front of each other, so nothing overlaps within the flicker limit.
import { M } from '../../core/matids.js';
import { cell, rectUV, FRAME, RS_SIZE, signShape, SHAPES, wordIndex, canWrite } from '../../core/roadsignatlas.js';
const LIFT = [0.022, 0.12];
const STEEL = 0xdde3e8,
  BACK = 0xaeb8c2,
  DARK = 0x8f9aa6;

/** Printed rectangle facing +z, centred at (cx, cy). r = atlas cell (missing cells draw nothing). */
export function print(mb, r, cx, cy, w, h, z) {
  if (!r) return;
  const [u0, v0, u1, v1] = rectUV(r);
  mb.use(0xffffff, M.ROADSIGN);
  mb.quad(
    [cx - w / 2, cy - h / 2, z],
    [cx + w / 2, cy - h / 2, z],
    [cx + w / 2, cy + h / 2, z],
    [cx - w / 2, cy + h / 2, z],
    [
      [u0, v1],
      [u1, v1],
      [u1, v0],
      [u0, v0],
    ],
  );
}
/** Plain coloured rectangle in sign material: k 0 blue, 1 green, 2 white, 3 yellow, 4 brown. */
export function panel(mb, k, cx, cy, w, h, z) {
  const r = cell.plain(k),
    u = (r.x + r.w / 2) / RS_SIZE,
    v = (r.y + r.h / 2) / RS_SIZE;
  mb.use(0xffffff, M.ROADSIGN).quad(
    [cx - w / 2, cy - h / 2, z],
    [cx + w / 2, cy - h / 2, z],
    [cx + w / 2, cy + h / 2, z],
    [cx - w / 2, cy + h / 2, z],
    [
      [u, v],
      [u, v],
      [u, v],
      [u, v],
    ],
  );
}
/** Coloured field with a white rim in one plane: k 0 blue, 1 green. The rim is painted, not modelled: a modelled edge of that contrast crawls. */
export function framed(mb, k, cx, cy, w, h, z, rim) {
  const r = cell.frame(k),
    { out, slice } = FRAME,
    c = Math.min((rim * (slice - out)) / (FRAME.rim - out), w / 2 - 0.001, h / 2 - 0.001),
    X = [cx - w / 2, cx - w / 2 + c, cx + w / 2 - c, cx + w / 2],
    Y = [cy + h / 2, cy + h / 2 - c, cy - h / 2 + c, cy - h / 2],
    T = [out, slice, r.w - slice, r.w - out],
    U = T.map((t) => (r.x + t) / RS_SIZE),
    V = T.map((t) => (r.y + t) / RS_SIZE);
  mb.use(0xffffff, M.ROADSIGN);
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 3; i++)
      mb.quad(
        [X[i], Y[j + 1], z],
        [X[i + 1], Y[j + 1], z],
        [X[i + 1], Y[j], z],
        [X[i], Y[j], z],
        [
          [U[i], V[j + 1]],
          [U[i + 1], V[j + 1]],
          [U[i + 1], V[j]],
          [U[i], V[j]],
        ],
      );
}
/** Digits and units in a row (characters of CHARS). align -1 left, 0 centre, 1 right of cx. */
export function digits(mb, str, cx, cy, h, scheme, z, align = 0) {
  const w = h * 0.5625,
    s = String(str);
  let x = cx - ((align + 1) * s.length * w) / 2 + w / 2;
  for (const ch of s) {
    print(mb, cell.char(ch, scheme), x, cy, w, h, z);
    x += w;
  }
  return s.length * w;
}
/** White characters on blue in a row or column centred at (cx, cy). */
export function letters(mb, str, cx, cy, size, z, vertical = false, step = 1.02) {
  const a = [...str],
    n = a.length;
  a.forEach((ch, i) => {
    const o = (i - (n - 1) / 2) * size * step;
    if (ch !== ' ') print(mb, cell.glyph(ch), vertical ? cx : cx + o, vertical ? cy - o : cy, size, size, z);
  });
}
/** Round post at (x, z). */
export function pole(mb, h, r = 0.04, { x = 0, z = 0, y0 = -0.12, seg = 6 } = {}) {
  mb.use(STEEL).cyl(x, y0, z, r, h - y0, seg);
}
/** Traffic sign plate of the given height with a grey back. key = SIGNS key. */
export function plate(mb, key, cx, cy, size, z = 0.055, back = true) {
  const r = cell.sign(key);
  if (!r) return;
  const pts = SHAPES[signShape(key)],
    [u0, v0, u1, v1] = rectUV(r),
    n = pts.length,
    k = signShape(key) === 'w' ? 1.6 : 1;
  let b = mb.use(0xffffff, M.ROADSIGN).nv;
  for (const [x, y] of pts)
    mb.v(
      cx + x * size * k,
      cy + y * size * k,
      z,
      0,
      0,
      1,
      u0 + (x * 0.99 + 0.5) * (u1 - u0),
      v1 - (y * 0.99 + 0.5) * (v1 - v0),
    );
  for (let i = 2; i < n; i++) mb.i3(b, b + i - 1, b + i);
  if (!back) return;
  b = mb.use(BACK).nv;
  for (const [x, y] of pts) mb.v(cx + x * size * k, cy + y * size * k, z, 0, 0, -1, x, y);
  for (let i = 2; i < n; i++) mb.i3(b, b + i, b + i - 1);
}
/** Supplementary plate below a sign. */
export function aux(mb, word, cx, cy, w, z = 0.055) {
  const r = cell.word(typeof word === 'number' ? word : wordIndex(word));
  if (!r) return;
  const h = w / 4;
  print(mb, r, cx, cy, w, h, z);
  mb.use(BACK).quad(
    [cx + w / 2, cy - h / 2, z],
    [cx - w / 2, cy - h / 2, z],
    [cx - w / 2, cy + h / 2, z],
    [cx + w / 2, cy + h / 2, z],
  );
}
/** Pole with one or more plates from top to bottom. list: [key, size] or ['#word', width]. low = underside of the lowest plate. */
export function signPost(mb, list, { low = 1.9, y0 = -0.12, r = 0.036, z = r + 0.025, x = 0 } = {}) {
  let y = low;
  const at = [];
  for (const [k, s] of list.slice().reverse()) {
    const h = k[0] === '#' ? s / 4 : signShape(k) === 'w' ? s * 0.8 : s;
    at.push([k, s, y + h / 2]);
    y += h + 0.05;
  }
  pole(mb, y, r, { y0 });
  for (const [k, s, c] of at)
    if (k[0] === '#') aux(mb, k.slice(1), x, c, s, z);
    else plate(mb, k, x, c, s, z);
}
/** Board body: grey box with the framed field on its front. Returns z of the printed layer. col: 0 blue, 1 green. */
export function board(mb, lod, cx, y0, w, h, z, col, rim = 0.055) {
  const y1 = y0 + h;
  mb.use(BACK).box(cx - w / 2, y0, z - 0.06, cx + w / 2, y1, z, 'xXyYz');
  if (!lod && w > 2)
    for (const f of [0.22, 0.78])
      mb.use(DARK).box(
        cx - w / 2 + 0.15,
        y0 + h * f - 0.04,
        z - 0.1,
        cx + w / 2 - 0.15,
        y0 + h * f + 0.04,
        z - 0.06,
        'xXyYz',
      );
  framed(mb, col, cx, y0 + h / 2, w, h, z, rim);
  return z + LIFT[lod ? 1 : 0]; // 22 mm: enough for the depth buffer, too little to cast a visible shadow
}
/** Tapered mast with two arms reaching to x = reach, for a board between y0 and y1 whose back is at z = 0.13. */
export function mast(mb, lod, y0, y1, reach, base = -0.3) {
  mb.use(STEEL).cyl(0, base, 0, 0.13, y1 + 0.35 - base, lod ? 4 : 8, { r1: 0.1 });
  if (!lod) mb.use(DARK).box(-0.24, base, -0.24, 0.24, 0.06, 0.24, 'xXYzZ');
  mb.use(STEEL);
  for (const f of lod ? [0.5] : [0.22, 0.78]) {
    const y = y0 + (y1 - y0) * f;
    mb.box(0.09, y - 0.055, -0.055, reach, y + 0.055, 0.055, 'XyYzZ');
    if (!lod) for (const q of [0.55, 0.92]) mb.box(reach * q, y - 0.03, 0.055, reach * q + 0.1, y + 0.03, 0.09, 'xXyY');
  }
}
/** Portal over a carriageway: origin on its centre line, legs at x = xl and xr, box beam from y 7.0 to 7.9 behind the boards. */
export function portal(mb, lod, xl, xr, base) {
  const a = 0.17;
  mb.use(STEEL);
  for (const x of [xl, xr]) mb.box(x - a, base, -0.27, x + a, 8.0, 0.07, 'xXyYzZ');
  if (lod) {
    mb.box(xl + a, 6.95, -0.24, xr - a, 7.75, 0.04, 'yYzZ');
    return;
  }
  for (const y of [6.95, 7.63]) mb.box(xl + a, y, -0.24, xr - a, y + 0.14, 0.04, 'yYzZ');
  const n = Math.max(3, Math.round((xr - xl) / 1.3)),
    s = (xr - xl - 2 * a) / n;
  mb.use(0xd3dae0);
  for (let i = 0; i < n; i++) {
    const x = xl + a + i * s,
      u = i % 2;
    mb.beam([x, u ? 7.6 : 7.12, -0.1], [x + s, u ? 7.12 : 7.6, -0.1], 0.08, 0.08, false);
  }
}
/** Double-sided name plate (white letters on blue) starting at the pole and pointing along local +x. Two lines when sub is given. */
export function nameFlag(mb, str, y, size, { x0 = 0.05, pad = 0.09, z = 0 } = {}) {
  if (!canWrite(str)) return;
  const n = [...str].length,
    w = n * size * 1.02 + pad * 2,
    h = size + pad * 2,
    cx = x0 + w / 2,
    t = 0.02;
  mb.use(STEEL).box(x0, y - h / 2, z - t, x0 + w, y + h / 2, z + t, 'XyY');
  for (const s of [1, -1]) {
    mb.push().translate(cx, y, z);
    if (s < 0) mb.rotateY(Math.PI);
    framed(mb, 0, 0, 0, w, h, t, 0.025);
    letters(mb, str, 0, 0, size, t + 0.022);
    mb.pop();
  }
}
/** Vertical block address plate (district, chome, block number), front only with a grey back. */
export function blockPlate(mb, str, cx, y, size, z) {
  const n = [...str].length,
    h = n * size * 1.02 + 0.08,
    w = size + 0.08;
  if (!canWrite(str)) return;
  mb.use(BACK).quad(
    [cx + w / 2, y - h / 2, z],
    [cx - w / 2, y - h / 2, z],
    [cx - w / 2, y + h / 2, z],
    [cx + w / 2, y + h / 2, z],
  );
  panel(mb, 0, cx, y, w, h, z);
  letters(mb, str, cx, y, size, z + 0.022, true);
}
/** Station totem: two printed sides, name board and train pictogram. */
export function stationTotem(mb, lod, name) {
  mb.use(0xf1f3f3).box(-0.5, -0.1, -0.11, 0.5, 3.1, 0.11, 'xXYzZ');
  mb.use(0x2f66c4).box(-0.54, 3.1, -0.14, 0.54, 3.22, 0.14, 'xXyYzZ');
  for (const s of [0, Math.PI]) {
    mb.push().rotateY(s);
    print(mb, cell.sign('train'), 0, 2.55, 0.8, 0.8, 0.13);
    print(mb, cell.station(name), 0, 1.85, 0.93, 0.35, 0.13);
    if (!lod) print(mb, cell.word(wordIndex('无障碍')), 0, 0.75, 0.6, 0.15, 0.13);
    mb.pop();
  }
}

const post = (list, opt) => ({
  build(mb, lod) {
    if (lod < 2) signPost(mb, list, lod ? { ...opt, r: 0.05, z: 0.15 } : opt);
  },
  maxLod: 1,
});
export const props = {
  sign_clear: { build() {}, cast: false }, // draws nothing: marks ground that trees have to keep free (placed by src/layers/signage.js)
  sign_stop: post([['stop', 0.7]]),
  sign_no_parking: post([
    ['no_parking', 0.55],
    ['#7-19时', 0.5],
  ]),
  sign_speed30: post([
    ['v30', 0.55],
    ['#学校区域', 0.55],
  ]),
  sign_crosswalk: post([['crosswalk', 0.65]]),
  sign_school: post([
    ['school', 0.7],
    ['#学校 注意', 0.6],
  ]),
  sign_deer: post([
    ['deer', 0.75],
    ['#注意动物', 0.65],
  ]),
  sign_rocks: post([
    ['rocks', 0.75],
    ['#注意落石', 0.65],
  ]),
  sign_height: post([
    ['h45', 0.6],
    ['#净高限制', 0.6],
  ]),
  sign_parking: post(
    [
      ['parking', 0.7],
      ['#停车场 P', 0.68],
    ],
    { low: 2.2 },
  ),
  sign_hospital: post([['hospital', 0.75]], { low: 2.2 }),
  sign_airport: post([['airport', 0.75]], { low: 2.2 }),
  sign_port: post([['port', 0.75]], { low: 2.2 }),
  sign_taxi: post([['taxi', 0.62]], { low: 2.1 }),
  sign_toilet: post([['toilet', 0.5]], { low: 2 }),
  sign_info: post([['info', 0.55]], { low: 2 }),
  sign_evac: post(
    [
      ['evac', 0.7],
      ['#避难场所', 0.7],
    ],
    { low: 1.9 },
  ),
  sign_tsunami: post(
    [
      ['evac', 0.6],
      ['#海啸避难', 0.62],
    ],
    { low: 1.9 },
  ),
  sign_service_area: post([['service', 1.1]], { low: 2.6, r: 0.06 }),
  sign_toll: post([['toll', 1.1]], { low: 2.6, r: 0.06 }),
  // bus stop flag: disc with the bus pictogram and a timetable panel, both readable from two sides
  sign_bus_flag: {
    build(mb, lod) {
      if (lod > 1) return;
      pole(mb, 2.75, 0.035);
      mb.use(0xe9edef).cyl(0, -0.05, 0, 0.24, 0.13, lod ? 6 : 12, { r1: 0.2 });
      for (const s of [0, Math.PI]) {
        mb.push().rotateY(s);
        plate(mb, 'bus', 0, 2.42, 0.56, 0.05, false);
        aux(mb, '公交专用', 0, 2.02, 0.56, 0.05);
        if (!lod) mb.use(0xf6f5ee).quad([-0.2, 1.05, 0.05], [0.2, 1.05, 0.05], [0.2, 1.65, 0.05], [-0.2, 1.65, 0.05]);
        mb.pop();
      }
    },
    maxLod: 1,
  },
  // road works: folding stand with the sign, striped barrier beside it
  sign_works: {
    build(mb, lod) {
      if (lod > 1) return;
      for (const x of [-0.3, 0.3])
        (mb.use(0xe8912e).beam([x, -0.02, 0.22], [x, 1.25, 0], 0.045),
          mb.beam([x, -0.02, -0.28], [x, 1.2, -0.04], 0.045));
      plate(mb, 'works', 0, 1.0, 0.8, 0.14);
      aux(mb, '施工中', 0, 0.42, 0.66, 0.24);
      const n = lod ? 1 : 8;
      for (let i = 0; i < n; i++)
        mb.use(lod ? 0xf0a84a : i % 2 ? 0x2f3b58 : 0xffc62e).box(
          0.7 + (i * 1.6) / n,
          0.72,
          -0.03,
          0.7 + ((i + 1) * 1.6) / n,
          0.94,
          0.03,
          (i ? '' : 'x') + (i === n - 1 ? 'X' : '') + 'yYzZ',
        );
      for (const x of [0.86, 2.14])
        mb.use(0xe8912e)
          .box(x - 0.03, 0, -0.03, x + 0.03, 0.72, 0.03, 'xXzZ')
          .box(x - 0.04, 0, -0.3, x + 0.04, 0.05, -0.03, 'xXYz')
          .box(x - 0.04, 0, 0.03, x + 0.04, 0.05, 0.3, 'xXYZ');
    },
    maxLod: 1,
  },
};
