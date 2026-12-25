// Long wharves of the bay: cargo wharves with sheds, promenade piers, ferry wharves, the passenger terminal. This file only chooses their places and opens the wall behind them.
// Out: items `wharf` (root plate, ground to walk on, bodies of the houses; src/layers/waterfront-works.js) and the global harbour.json, from which the ship system draws the wharves
// (props of src/props/boats.harbour.js, visible over the whole bay), moors ships at them and keeps the routes clear.
import { hashN } from '../../core/rng.js';
import { ZONES as Z } from '../../core/constants.js';
import * as P from '../../plan/masterplan.js';
const f2 = (v) => Math.round(v * 100) / 100,
  DECK = 3.4;
/** Length, width, width of the head, houses on the deck [x0, z0, x1, z1, height] from the land end. As in src/props/boats.harbour.js. */
export const WHARF = {
  cargo: {
    L: 300,
    W: 30,
    H: 30,
    solid: [
      [-7, 26, 7, 116, 7],
      [-6.4, 142, 6.4, 222, 6],
      [-3, 126, 3, 132, 11],
      [-3, 237, 3, 243, 11],
      [-7.3, 250.8, 6.1, 284.3, 5],
    ],
  },
  passenger: {
    L: 480,
    W: 44,
    H: 130,
    hl: 40,
    solid: [
      [-13, 46, 13, 286, 10],
      [-3.5, 296.5, 3.5, 303.5, 20],
      [-34, 452, 34, 468, 8],
    ],
  },
  ferry: {
    L: 290,
    W: 26,
    H: 26,
    solid: [
      [-10, 18, 10, 70, 9],
      [-3, 10.4, 3, 16.4, 21],
    ],
  },
  promenade: { L: 240, W: 11, H: 38, solid: [[-5.6, 215.4, 5.6, 226.6, 4.6]] },
};
/** Places the ship system needs for itself: landing stages, berths, entrances [x, z, radius]. */
function reserved() {
  const lm = (id) => P.LANDMARKS.find((l) => l.id === id),
    op = lm('opera_house'),
    n = P.ISLANDS.find((i) => i.id === 'niji'),
    b = P.MAIN_BRIDGE,
    out = [
      [-16500, 9600, 330],
      [-7000, 9150, 330],
      [-3300, 9850, 330],
      [6100, 12000, 330],
    ],
    on = (I, u, v) => [
      I.cx + Math.cos(I.yaw) * u + Math.sin(I.yaw) * v,
      I.cz - Math.sin(I.yaw) * u + Math.cos(I.yaw) * v,
    ];
  if (op) out.push([op.x, op.z, 190], [op.x + 340, op.z + 130, 260]);
  if (n)
    for (const [u, v] of [
      [-800, -n.d / 2],
      [-500, n.d / 2],
      [n.w / 2, 100],
    ])
      out.push([...on(n, u, v), 300]);
  if (b)
    for (let s = -b.half - 300; s <= b.half + 300; s += 100)
      out.push([b.cx + Math.sin(b.yaw) * s, b.cz + Math.cos(b.yaw) * s, 260]);
  for (const id of ['power_station', 'refinery']) {
    const l = lm(id);
    if (l) out.push([l.x, l.z + 200, 1500]);
  }
  if (lm('container_port')) out.push([lm('container_port').x, lm('container_port').z, 1500]);
  return out;
}
/** tools of things(): wallAt, clear, take, put, gap, deckOver, water, T, inR, keep. */
export function wharves({ S, env, W, clear, take, put, gap, deckOver, water, T, inR, log }) {
  const R = reserved(),
    list = [],
    small = [],
    n = {},
    term = P.LANDMARKS.find((l) => l.id === 'opera_house'),
    count = (id) => list.filter((q) => q.line === id).length;
  for (const id of ['coast', 'isl_niji']) {
    const line = S.lines.find((l) => l.id === id);
    if (!line) continue;
    const runs = W.runs.filter((r) => r.l === line && 'PQ'.includes(r.ty) && !r.st && r.P.length > 2),
      step = id === 'coast' ? 620 : 800;
    /** Wall at an arc position: run, station, height. */
    const wall = (s) => {
      for (const r of runs) {
        const p = r.P;
        if (s < p[0].s || s > p[p.length - 1].s) continue;
        let i = 1;
        while (i < p.length - 1 && p[i].s < s) i++;
        const a = p[i - 1],
          b = p[i],
          t = (s - a.s) / (b.s - a.s || 1),
          m = (k) => a[k] + (b[k] - a[k]) * t;
        return { r, x: m('x'), z: m('z'), y: m('y') };
      }
      return null;
    };
    const kindAt = (s, q) => {
      const z = env.zone(q.x + q.nx * 60, q.z + q.nz * 60);
      if ([Z.PORT, Z.INDUSTRIAL].includes(z)) return 'cargo';
      const k = hashN(Math.round(s / 40), id === 'coast' ? 7 : 11) % 10;
      return id === 'coast' ? (k < 4 ? 'promenade' : k < 7 ? 'cargo' : 'ferry') : k < 6 ? 'promenade' : 'ferry';
    };
    /** Room for a wharf at s: item or null. The deck lies above the highest coping under its root. */
    const at = (s, kind) => {
      const D = WHARF[kind],
        q = line.at(s),
        h = D.W / 2 + 4,
        a = wall(s - h),
        m = wall(s),
        b = wall(s + h);
      if (!a || !m || !b || a.r !== m.r || b.r !== m.r || [-h, 0, h, -90, 90].some((k) => line.wet(s + k))) return null;
      const l = Math.hypot(b.x - a.x, b.z - a.z),
        dx = (b.z - a.z) / l,
        dz = -(b.x - a.x) / l,
        k = dx * -q.nx + dz * -q.nz > 0 ? 1 : -1,
        ux = dx * k,
        uz = dz * k; // out over the water
      const ys = Array.from({ length: Math.ceil(h) + 1 }, (_, i) => wall(s - h + (2 * h * i) / Math.ceil(h))?.y ?? 99),
        y = Math.max(...ys);
      if (
        l < 2 * h - 0.4 ||
        Math.max(a.y, m.y, b.y) - Math.min(a.y, m.y, b.y) > 0.35 ||
        y - m.y > 0.8 ||
        y > 4.6 ||
        y < 2 ||
        Math.abs((m.x - a.x) * ux + (m.z - a.z) * uz) > 0.25
      )
        return null;
      const g = (u, e) => [m.x + ux * e + uz * u, m.z + uz * e - ux * u];
      if (
        R.some(
          (c) =>
            Math.hypot(g(0, D.L / 2)[0] - c[0], g(0, D.L / 2)[1] - c[1]) < c[2] + D.L * 0.3 ||
            Math.hypot(m.x - c[0], m.z - c[1]) < c[2],
        ) ||
        list.some((c) => Math.hypot(c.px - m.x, c.pz - m.z) < (c.kind === 'passenger' ? 520 : 330))
      )
        return null;
      for (let e = 6; e <= D.L + 60; e += 18)
        for (const u of [-D.H / 2 - 46, -D.W / 2, 0, D.W / 2, D.H / 2 + 46]) {
          const [x, z] = g(u, e);
          if (water(x, z) !== 'sea') return null;
          if (Math.abs(u) <= D.W / 2 && e > 24 && T(x, z) > -1.2) return null;
        }
      for (let e = 0; e <= D.L; e += 15) {
        const [x, z] = g(0, e);
        if (deckOver(x, z, y + 20)) return null;
      }
      if ([-190, 190].some((u) => water(...g(u, 45)) !== 'sea')) return null;
      /* not into the basins of the yachts and tugs */ if (T(...g(0, D.L)) > -3 || !clear(m.x, m.z, D.W / 2 + 6))
        return null;
      return { line: id, kind, px: m.x, pz: m.z, ux, uz, y: y + 0.19, m, s };
    };
    const lay = (o) => {
      const D = WHARF[o.kind],
        a = Math.round(Math.atan2(o.ux, o.uz) * 1e4) / 1e4,
        sa = Math.sin(a),
        ca = Math.cos(a),
        at2 = (e) => [o.px + sa * e, o.pz + ca * e],
        c = at2(0.35 + D.L / 2);
      list.push(o);
      n[o.kind] = (n[o.kind] || 0) + 1;
      for (let e = 0; e < D.L + 20; e += 20) take(...at2(e), D.W / 2 + 12);
      gap(o.m.r, o.s, Math.min(D.W / 2, 8));
      o.rec = {
        id: 'wharf_' + o.kind,
        x: f2(c[0]),
        z: f2(c[1]),
        y: f2(o.y - DECK),
        h: a,
        L: D.L,
        W: D.W,
        H: D.H,
        q: hashN(Math.round(o.px), Math.round(o.pz)) % 1000,
      };
      for (let e = 0; e < D.L; e += 60) {
        const [x, z] = at2(e),
          e1 = Math.min(D.L, e + 60),
          so = D.solid
            .filter((q) => (q[1] + q[3]) / 2 >= e && (q[1] + q[3]) / 2 < e1)
            .map((q) => [q[0], q[1] - e, q[2], q[3] - e, q[4]])
            .flat();
        put('wharf', x, z, o.y, a, {
          w: D.W,
          len: e1 - e,
          r: e ? 0 : 1,
          ...(so.length ? { so } : {}),
          ...(e1 === D.L && D.H > D.W ? { hw: D.H, hl: D.hl || 38 } : {}),
          ...(o.kind === 'passenger' && e >= 330 ? { w: 14 } : {}),
        });
      }
    };
    if (id === 'coast' && term) {
      let best = null;
      for (let s = 20; s < line.L; s += 20) {
        const q = line.at(s),
          d = Math.abs(Math.hypot(q.x - term.x, q.z - term.z) - 700) + (q.x > term.x ? 900 : 0);
        if (d < (best?.d ?? 1500)) {
          const o = at(s, 'passenger');
          if (o) best = { d, o };
        }
      }
      if (best) lay(best.o);
    }
    for (let s = 120; s < line.L - 100;) {
      const q = line.at(s),
        want = kindAt(s, q);
      let o = null;
      if (Math.abs(q.x) < 23000)
        for (const k of want === 'promenade'
          ? [want, 'ferry']
          : [want, want === 'cargo' ? 'ferry' : 'cargo', 'promenade']) {
          o = at(s, k);
          if (o) break;
        }
      if (o && (id === 'coast' || count(id) < 4)) {
        lay(o);
        s += step + (hashN(Math.round(s), 3) % 260);
      } else s += 20;
    }
  }
  log('wharves', list.length, JSON.stringify(n));
  return { wharves: list.filter((o) => inR(o.px, o.pz, o.px, o.pz)).map((o) => o.rec), small };
}
