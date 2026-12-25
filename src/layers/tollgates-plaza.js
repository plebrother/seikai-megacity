// Wide deck of a toll plaza on the main line: edge field plaza { s, w, a, t, p } of gen/stages/82-tolls.mjs. The carriageway keeps its lanes; on its left side the deck
// grows by w metres for two lanes with cabins. The field op of the edge keeps the parapet, lamps and signs of the other layers away from this side.
import { LAYER } from '../../core/constants.js';
import { M } from '../../core/matids.js';
import { around, frame, cut, at, sweep, cap, local, octa, C } from './structures-util.js';
import { edgeWall, styleOf, lampSpots, LIP } from './structures-viaduct.js';
import { plazaPlan } from '../props/tollgates.js';

const WHITE = 0xf8f8f4,
  ROAD = 0x8b94a2,
  clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** Extra width at arc position s. */
export const widthAt = (q, s) => q.w * clamp((q.a + q.t - Math.abs(s - q.s)) / q.t, 0, 1);
/** Flat painted strip along the frame between arc positions, from offset d0 to the larger offset d1 (numbers or functions of s). */
function paint(mb, f, s0, s1, d0, d1, step = 1e9, y = LAYER.MARKING) {
  const g = cut(f, s0, s1, step);
  sweep(mb, g, (i) => [
    [typeof d0 === 'function' ? d0(g.s[i]) : d0, y],
    [typeof d1 === 'function' ? d1(g.s[i]) : d1, y],
  ]);
}

export function plazaDeck(t, e0, lod, out) {
  const A = around(t),
    e = A.byId.get(e0.id),
    f = e && frame(e);
  if (!f) return;
  const q = e0.plaza,
    h = e.hL,
    st = styleOf(e),
    k = [q.s - q.a - q.t, q.s - q.a, q.s + q.a, q.s + q.a + q.t],
    sh = (s) => widthAt(q, s),
    mb = out.mesh('city'),
    gr = out.mesh('ground');
  // the border: the frame of the road moved outwards section by section, so that parapet, sound barrier and lamp brackets of the viaducts follow it
  const F = cut(f, 0, f.L, 60, k);
  F.p = F.p.map((p, i) => [p[0] + F.v[i][0] * sh(F.s[i]), p[1], p[2] + F.v[i][1] * sh(F.s[i])]);
  edgeWall(mb, F, e, 1, { s0: 0, s1: F.L, t: 'open' }, st, A, lod);
  const g = cut(f, k[0], k[3], 60, k);
  gr.use(ROAD, M.ASPHALT);
  {
    const [u, y] = [
      [0, 0],
      [0.3, -0.03],
      [0.5, -0.06],
    ][lod];
    sweep(gr, g, (i) => [
      [h - u, y],
      [h + sh(g.s[i]), y],
    ]);
  } // the road itself is drawn with fewer points far away: there the deck passes a little below it
  mb.use(C.soffit, M.CONCRETE);
  sweep(mb, g, (i) => [
    [h + sh(g.s[i]), -LIP],
    [h, -LIP],
  ]);
  // girders, beams across, piers
  const D = 1.75,
    rows = [
      [2.9, q.a + q.t * 0.62],
      [7.4, q.a + q.t * 0.14],
    ];
  mb.use(lod < 2 ? st.paint : C.soffit, M.PLAIN);
  for (const [d, r] of rows) {
    const w = cut(f, q.s - r, q.s + r),
      P = [
        [h + d + 0.5, -LIP],
        [h + d + 0.42, -D],
        [h + d - 0.42, -D],
        [h + d - 0.5, -LIP],
      ];
    sweep(mb, w, P);
    if (lod < 2)
      for (const [i, z] of [
        [0, -1],
        [w.p.length - 1, 1],
      ])
        cap(mb, w, i, P, z);
  }
  if (lod === 0)
    for (let s = k[0] + 9; s < k[3] - 8; s += 5.6) {
      const w = sh(s) - 0.12;
      if (w > 1.2) local(mb, at(f, s), () => mb.box(h + 0.15, -LIP - 0.62, -0.12, h + w, -LIP, 0.12, 'xXyzZ'));
    }
  for (const [s, ...feet] of q.p || []) {
    const c = at(f, s),
      one = feet.length < 2,
      r = one ? 0.95 : 0.62;
    local(mb, c, () => {
      mb.use(C.pier, M.CONCRETE).box(h + 1.4, -D - 1.25, -0.8, h + 8.9, -D - 0.12, 0.8, 'xXyYzZ');
      for (const [d, , , y] of feet) {
        const y0 = y - c.y;
        if (lod === 2) {
          mb.box(h + d - r, y0 - 2, -r, h + d + r, -D - 1.25, r, 'xXzZ');
          continue;
        }
        octa(mb, h + d, 0, r, r, 0.2, y0 - 1.4, -D - 1.25);
        if (!lod)
          mb.use(C.foot, M.CONCRETE)
            .box(h + d - r - 0.5, y0 - 1.4, -r - 0.5, h + d + r + 0.5, y0 + 0.3, r + 0.5, 'xXYzZ')
            .use(C.pier, M.CONCRETE);
      }
      if (!lod) mb.use(C.dark, M.PLAIN);
      if (!lod) for (const [d] of rows) mb.box(h + d - 0.36, -D - 0.12, -0.4, h + d + 0.36, -D - 0.001, 0.4, 'xXzZ');
    });
    if (lod === 0)
      for (const [, x, z, y] of feet)
        out.block({ x, z, yaw: c.yaw, w: r * 2 + 0.4, d: r * 2 + 0.4, y0: y - 1, y1: y + 6 });
  }
  if (lod === 2) return;
  // ---- paint: border of the through lanes, outer edge, dividers, hatched fields in front of and behind the islands
  const B = plazaPlan(h),
    edge = h - 1.25,
    nose = [q.s - 12.2, q.s + 9],
    mk = out.mesh('ground');
  mk.use(WHITE, M.PLAIN);
  for (const [a, b] of [
    [0, k[0] + 6],
    [k[3] - 6, f.L],
  ])
    if (b - a > 1) paint(mk, f, a, b, edge - 0.1, edge + 0.1);
  if (lod === 0) {
    paint(
      mk,
      f,
      k[0] + 8,
      k[3] - 8,
      (s) => h + sh(s) - 0.57,
      (s) => h + sh(s) - 0.42,
      6,
    );
    const dash = [h - 0.62, h + 0.12]; // here the roads layer paints the short dashes of an open side
    for (const [a, b] of B.islands)
      for (const [s0, dir] of [
        [nose[0], -1],
        [nose[1] + 0.4, 1],
      ]) {
        const c = (a + b) / 2,
          R = 20;
        for (let i = 0; i < 9; i++) {
          const u = 0.4 + i * 2.1,
            w = ((b - a) / 2) * (1 - u / R);
          if (w < 0.12) break;
          const x = s0 + dir * u,
            y = s0 + dir * (u + 0.8);
          if (Math.min(x, y) < 1 || Math.max(x, y) > f.L - 1) break;
          for (const [u0, u1] of c < h + 1
            ? [
                [c - w, Math.min(c + w, dash[0])],
                [Math.max(c - w, dash[1]), c + w],
              ]
            : [[c - w, c + w]])
            if (u1 - u0 > 0.1) paint(mk, f, Math.min(x, y), Math.max(x, y), u0, u1);
        }
      }
  }
  // lamps along the new border, at the places where the furniture layer would have set them
  const heads = [];
  for (const s of lampSpots(e, f.L)) {
    const c = at(F, s),
      d = h - 0.125,
      x = c.x + c.vx * d,
      z = c.z + c.vz * d;
    out.inst('lamp_expressway', x, c.y, z, c.yaw - Math.PI / 2, 1, 0);
    heads.push(+(x - c.vx * 2.4).toFixed(2), +(c.y + 10.3).toFixed(2), +(z - c.vz * 2.4).toFixed(2));
  }
  out.extra('lamps', { d: heads });
  if (lod) return;
  for (let i = 1; i < g.p.length; i++) {
    const P = (j, d) => [g.p[j][0] + g.v[j][0] * d, g.p[j][1], g.p[j][2] + g.v[j][1] * d];
    out.walk([P(i - 1, h), P(i, h), P(i, h + sh(g.s[i])), P(i - 1, h + sh(g.s[i - 1]))]);
  }
}
/** Cars that wait at the cabins: [id, lane, metres before the arm]. */
export const QUEUE = [
  ['car_sedan', 0, 0.2],
  ['van_delivery', 0, -7.2],
  ['car_kei', 0, -13.4],
  ['truck_box', 1, -2.2],
  ['car_wagon', 1, -11.4],
];
