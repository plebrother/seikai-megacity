// Rolling stock, one design per line, all liveries invented. Ids are 'train_' + car id of core/railops.js CARS (same lengths and bogie
// distances). Origin on the rail top in the middle of the car, +z = front. c = cab car, m = middle car, p = middle car with pantograph.
import { M } from '../../core/matids.js';
import { CARS, FUNI_GRADES } from '../../core/railops.js';
import { RAIL } from '../../plan/masterplan.js';
import { funicular } from './trains.funi.js';
import {
  C,
  FLAG,
  LAMP,
  TAIL,
  BLIND,
  BLINDW,
  WIRE,
  pane,
  profile,
  columns,
  body,
  endWall,
  front,
  onFront,
  bogie,
  under,
  acUnit,
  pantograph,
  nose,
  skin,
  face,
  dip,
  lerp,
  clamp,
  ss,
  U0,
  U1,
} from './trains.kit.js';

const col = (id, d) => RAIL.find((l) => l.id === id)?.color ?? d,
  GAP = 0.25; // half of the space between two cars
const mix = (a, b, t) => {
  const f = (s) => Math.round(lerp((a >> s) & 255, (b >> s) & 255, t));
  return (f(16) << 16) | (f(8) << 8) | f(0);
};
const spots = { 4: [-7.22, -2.41, 2.41, 7.22], 3: [-6.0, 0, 6.0], 2: [-4.6, 4.6] };
const roundLamp = (mb, F, u, y, r, p, lod, out = 0.07) => {
  const q = F.at(u, y);
  if (lod) {
    dip(mb, p);
    mb.box(q[0] - r, y - r, q[2] - 0.05, q[0] + r, y + r, q[2] + Math.max(out, 0.14), 'Z');
    return;
  }
  dip(mb, C.steel);
  mb.push()
    .translate(q[0], y, q[2] - 0.25)
    .rotateX(Math.PI / 2)
    .cyl(0, 0, 0, r * 1.18, 0.25 + out - 0.03, 12, { cap: true });
  dip(mb, p);
  mb.cyl(0, 0.24, 0, r, out, 12).pop();
};

// ------------------------------------------------------------------------------------------ fronts
const FRONTS = {
  /** Flat modern face: a black mask across the full width, coloured frame, slim lamps. */
  mask: (s, o = {}) => ({
    len: 0.75,
    ys: [s.pr.y0, 1.32, 1.72, 2.02, 2.78, s.pr.eave],
    ys1: [s.pr.y0, 1.32, 1.72, s.pr.eave],
    z: (u, y) => 0.75 - 0.16 * u * u - (o.lean ?? 0.22) * clamp((y - 1.7) / 2),
    w: () => 0.955,
    cheek: (y) => (y > 1.72 && o.wrap ? C.darker : s.face),
    crown: s.crown ?? s.face,
    crease: 30,
    paint: (u, y) =>
      y > 1.72 && Math.abs(u) < (o.wide ?? 0.9)
        ? y > 2.02 && y < 2.78 && Math.abs(u) < 0.84
          ? [C.glassDark, M.GLASS]
          : C.darker
        : y < 1.32
          ? (s.low ?? s.face)
          : s.face,
    extra(mb, F, lod) {
      onFront(mb, F, 0, 2.94, 1.15, 0.2, BLIND, 0.03);
      if (o.top) for (const x of [-0.62, 0.62]) onFront(mb, F, x, 2.94, 0.34, 0.14, LAMP, 0.035);
      for (const x of [-0.7, 0.7]) {
        if (!o.top) onFront(mb, F, x, 1.55, 0.4, 0.13, LAMP, 0.045);
        onFront(mb, F, x, o.top ? 1.55 : 1.36, 0.4, 0.08, TAIL, 0.045);
      }
      if (!lod && o.bar !== undefined) onFront(mb, F, 0, 1.52, 1.35, 0.11, o.bar, 0.035);
    },
  }),
  /** Face with a gangway door in the middle and a window on each side. */
  gangway: (s, o = {}) => ({
    len: 0.7,
    ys: [s.pr.y0, 1.3, 1.85, 2.72, s.pr.eave],
    ys1: [s.pr.y0, 1.85, 2.72, s.pr.eave],
    U: [-1, -0.955, -0.84, -0.6, -0.27, 0, 0.27, 0.6, 0.84, 0.955, 1],
    z: (u, y) => 0.7 - (o.bevel ?? 0.1) * Math.max(0, Math.abs(u) - 0.27) * 3 - 0.12 * clamp((y - 1.9) / 1.8),
    w: () => 0.96,
    cheek: () => s.face,
    crown: s.crown ?? s.face,
    crease: 26,
    paint: (u, y) => {
      const a = Math.abs(u);
      return y > 1.85 && y < 2.72 && a > 0.27 && a < 0.84
        ? [C.glassDark, M.GLASS]
        : o.black && y > 1.85 && a < 0.955
          ? C.darker
          : y < 1.3
            ? (s.low ?? s.face)
            : s.stripe !== undefined && y < 1.85 && a > 0.27 && o.band
              ? s.stripe
              : s.face;
    },
    extra(mb, F, lod) {
      onFront(mb, F, 0, 2.02, 0.66, 1.92, o.door ?? s.face, 0.07);
      if (!lod) {
        onFront(mb, F, 0, 2.3, 0.42, 0.72, [C.glassDark, M.GLASS], 0.1);
      }
      onFront(mb, F, 0, 3.12, 0.72, 0.18, BLIND, 0.05);
      for (const x of [-0.62, 0.62]) {
        roundLamp(mb, F, x, 1.58, 0.11, LAMP, lod);
        onFront(mb, F, x * 1.32, 1.56, 0.14, 0.14, TAIL, 0.05);
      }
    },
  }),
  /** Classic round face: curved in plan and section, two windows, big lamp eyes. */
  round: (s, o = {}) => ({
    len: 1.25,
    ys: [s.pr.y0, 1.25, s.split ?? 1.7, 1.98, 2.76, s.pr.eave],
    ys1: [s.pr.y0, 1.9, 2.76, s.pr.eave],
    z: (u, y) => 1.25 - 0.85 * u * u - 0.34 * ((y - 1.7) / 1.9) ** 2,
    w: () => 0.93,
    cheek: (y) => s.at(y),
    crown: s.roof ?? C.roof,
    crease: 70,
    drop: 0.16,
    paint: (u, y) => {
      const a = Math.abs(u);
      return y > 1.98 && y < 2.76 && a > (o.three ? 0 : 0) && a < 0.84 ? [C.glassDark, M.GLASS] : s.at(y);
    },
    extra(mb, F, lod) {
      for (const x of o.three ? [-0.32, 0.32] : [0]) onFront(mb, F, x, 2.37, 0.12, 0.82, s.at(2.4), 0.03);
      if (o.one) roundLamp(mb, F, 0, 3.22, 0.16, LAMP, lod, 0.12);
      else for (const x of [-0.6, 0.6]) roundLamp(mb, F, x, 1.52, 0.15, LAMP, lod, 0.1);
      for (const x of [-0.6, 0.6]) onFront(mb, F, x, o.one ? 1.5 : 1.22, 0.16, 0.12, TAIL, 0.06);
      if (!lod) {
        onFront(mb, F, 0, 1.36, 0.5, 0.34, o.plate ?? C.ivory, 0.05);
        onFront(mb, F, 0, 2.9, 0.9, 0.16, BLINDW, 0.05);
      }
    },
  }),
  /** Raked wedge with a large sloping windscreen. */
  slant: (s, o = {}) => {
    const L = o.len ?? 1.5;
    return {
      len: L,
      ys: [s.pr.y0, 1.3, 1.62, 1.9, 2.4, 2.95, s.pr.eave],
      ys1: [s.pr.y0, 1.62, 2.4, s.pr.eave],
      z: (u, y) =>
        L -
        0.32 * u * u * (1 + 0.6 * clamp((y - 1.6) / 2)) -
        (L - 0.55) * ss((y - 1.45) / 2.3) -
        0.22 * clamp((1.45 - y) / 0.55),
      w: (y) => 0.95 - 0.05 * clamp((y - 1.8) / 1.8),
      cheek: (y) => (y > 1.9 && !o.plain ? C.darker : s.at(y)),
      crown: o.crown ?? s.face,
      crease: 45,
      drop: 0.1,
      paint: (u, y) => {
        const a = Math.abs(u);
        return y > 1.9 && a < 0.955
          ? y < 3.2 && a < 0.84
            ? [C.glassDark, M.GLASS]
            : C.darker
          : y > 1.3 && y < 1.62 && o.belt !== undefined
            ? o.belt
            : s.at(y);
      },
      extra(mb, F, lod) {
        for (const x of [-0.68, 0.68]) {
          onFront(mb, F, x, 1.46, 0.46, 0.13, LAMP, 0.05);
          onFront(mb, F, x, 1.24, 0.3, 0.08, TAIL, 0.05);
        }
        if (!lod) onFront(mb, F, 0, 1.76, 1.0, 0.16, BLIND, 0.045);
      },
    };
  },
  /** Long curved nose of a sightseeing express with a panorama window. */
  stream: (s, o = {}) => {
    const L = 3.6;
    return {
      len: L,
      ys: [s.pr.y0, 1.25, 1.55, 1.95, 2.35, 2.75, s.pr.eave],
      ys1: [s.pr.y0, 1.55, 2.35, s.pr.eave],
      z: (u, y) =>
        L * (1 - 0.42 * Math.abs(u) ** 2.4) * (1 - ss((y - 0.9) / 3.0) * 0.86) - 0.3 * clamp((1.3 - y) / 0.4),
      w: (y) => 0.88 - 0.05 * clamp((y - 1.6) / 2),
      cheek: (y) => (y > 1.95 && y < 2.75 ? [C.glassDark, M.GLASS] : s.at(y)),
      crown: s.crown ?? C.white,
      crease: 70,
      drop: 0.12,
      paint: (u, y) => (y > 1.95 && y < 3.2 ? [C.glassDark, M.GLASS] : s.at(y)),
      extra(mb, F) {
        for (const x of [-0.62, 0.62]) {
          onFront(mb, F, x, 1.42, 0.42, 0.14, LAMP, 0.12, 0.3);
          onFront(mb, F, x, 1.12, 0.3, 0.09, TAIL, 0.1, 0.3);
        }
        if (o.star !== undefined) onFront(mb, F, 0, 1.4, 0.34, 0.34, o.star, 0.06, 0.2);
      },
    };
  },
};

// ------------------------------------------------------------------------------------------ electric multiple units
/**
 * Electric multiple unit car. d: { id, pr, doors 2|3|4, dw, bands, face, stripe, f: [front type, options], ac: units per car, unit: window width,
 * win: [y0, y1], ...body options }. role c | m | p.
 */
function emu(d, role) {
  const { len, base } = CARS[d.id + '_' + (role === 'p' && !CARS[d.id + '_p'] ? 'm' : role)],
    L = len - 2 * GAP;
  return (mb, lod, rng) => {
    const pr = profile(d.pr),
      s = {
        win: [[1.92, 2.78]],
        floor: 1.1,
        dtop: 2.9,
        ...d,
        pr,
        at: (y) => (d.bands.find((q) => y < q[0]) || d.bands[d.bands.length - 1])[1],
      },
      zb = base / 2,
      a = -L / 2;
    s.win = d.win || s.win;
    s.shoulder ??= d.bands[d.bands.length - 1][1];
    const f = role === 'c' ? FRONTS[d.f[0]](s, d.f[1]) : null,
      b = f ? L / 2 - f.len : L / 2,
      k = len / 20;
    s.U = f?.U;
    const dz = (d.doorsAt || spots[d.doors]).map((z) => z * k),
      dw = d.dw ?? 1.3,
      cab = f ? b - 1.25 : b; // cab side: a door-sized window behind the front
    s.cols = columns(a, cab, {
      doors: dz.filter((z) => z + dw / 2 < cab - 0.2),
      dw,
      unit: d.unit ?? 1.7,
      mull: d.mull ?? 0.14,
      pier: d.pier ?? 0.32,
    });
    if (f) s.cols.push({ z0: b - 0.95, z1: b - 0.3, t: 'g' });
    if (role === 'm' && d.deck) return deck(mb, lod, rng, s, a, b, zb, d);
    mb.setSeed(20 + (d.id.charCodeAt(0) % 7));
    body(mb, s, a, b, lod);
    endWall(mb, s, a, -1, lod);
    if (f) {
      const F = front(mb, s, b, f, lod);
      f.extra(mb, F, lod);
      nose(mb, b + f.len - 0.12, lod, { plough: d.plough ?? C.dark, y: pr.y0, link: pr.y0 > 0.8 });
    } else endWall(mb, s, b, 1, lod);
    if (!lod && d.sign !== false)
      for (const x of [-1, 1]) {
        dip(mb, BLIND);
        const X = x * (pr.x(3.0) + 0.02);
        mb.box(x * (pr.x(3.0) - 0.05), 2.95, -3.9 * k, X, 3.05, -3.1 * k, x > 0 ? 'XYyzZ' : 'xYyzZ');
      }
    for (const z of [-zb, zb]) bogie(mb, z, lod);
    under(mb, -zb + 1.75, zb - 1.75, lod, rng);
    const n = lod ? Math.min(d.third ? 1 : 2, d.ac ?? 1) : (d.ac ?? 1),
      pan = role === 'p',
      wire = !d.third;
    for (let i = 0; i < n; i++) {
      const z =
        n === 1
          ? pan && wire
            ? -1.2
            : 0
          : (i - (n - 1) / 2) * (L / n) * (pan && wire ? 0.72 : 1) - (pan && wire ? 1.6 : 0);
      acUnit(mb, pr, z, n === 1 ? 3.6 : n > 3 ? 1.5 : 2.5, d.acw ?? 1.9, n > 3 ? 0.2 : 0.28, lod, d.achex);
    }
    if (pan && wire) {
      pantograph(mb, pr.roof - 0.02, zb - 0.4, 1, lod);
      if (d.pans === 2 && !lod) pantograph(mb, pr.roof - 0.02, -zb - 0.2, -1, lod);
      if (!lod) {
        dip(mb, C.under2);
        if (n < 4) mb.box(-0.55, pr.roof - 0.1, zb - 3.4, 0.55, pr.roof + 0.17, zb - 2.5, 'xXYzZ');
        mb.beam([0.62, pr.top(0.43) + 0.1, zb - 0.4], [0.62, pr.top(0.43) + 0.1, -zb + 1], 0.05);
      }
    } else if (!lod) {
      dip(mb, C.ac);
      for (const z of [-L * 0.36, L * 0.3])
        if (n < 4 && z < b - 0.6) mb.box(-0.3, pr.top(0.2) - 0.06, z - 0.5, 0.3, pr.roof + 0.14, z + 0.5, 'xXYzZ');
      if (f) {
        dip(mb, C.under2);
        mb.beam([0.4, pr.top(0.3) - 0.02, b - 1.2], [0.4, pr.roof + 0.42, b - 1.35], 0.04);
      }
    }
  };
}
/** Double-deck middle car: two window rows between the bogies, doors above them. */
function deck(mb, lod, rng, s, a, b, zb, d) {
  const pr = profile({ ...d.pr, eave: 3.75, roof: 4.12, belt: 2.7, tilt: 0.22 }),
    low = [1.3, 1.95],
    up = [2.72, 3.42],
    m = columns(-zb + 1.55, zb - 1.55, { unit: 1.55, skip: 0.1 }),
    D = [-1, 1].map((q) => q * (zb + 0.55)),
    c = [...columns(a, b, { doors: D, dw: 1.1, unit: 1.55, pier: 0.5 }).filter((x) => x.t === 'd'), ...m].sort(
      (x, y) => x.z0 - y.z0,
    );
  const q = {
    ...s,
    pr,
    cols: c,
    win: [low, up],
    dtop: 2.62,
    floor: 1.1,
    dglass: [1.75, 2.45],
    shoulder: d.bands[d.bands.length - 1][1],
  };
  mb.setSeed(24);
  body(mb, q, a, b, lod);
  endWall(mb, q, a, -1, lod);
  endWall(mb, q, b, 1, lod);
  dip(mb, s.at(1));
  mb.box(-1.38, 0.3, -zb + 1.6, 1.38, 0.93, zb - 1.6, 'xXyzZ');
  for (const z of [-zb, zb]) bogie(mb, z, lod);
  for (const z of [-zb, zb]) acUnit(mb, pr, z, 2.6, 1.7, 0.22, lod);
}

// ------------------------------------------------------------------------------------------ high-speed trains
/** d.lamp = [t0, t1, t2]: tail lamp from t0 to t1 and head lamp from t1 to t2 along the nose. */
function hsr(d, role) {
  const id = d.id + '_' + role,
    { len, base } = CARS[id],
    L = len - 2 * GAP;
  return (mb, lod, rng) => {
    const pr = profile({ hw: 1.69, y0: 0.62, belt: 1.95, eave: 2.95, roof: 3.62, tilt: 0.2, tuck: 0.24, round: 2.1 }),
      s = {
        ...d,
        pr,
        floor: 1.25,
        dtop: 3.0,
        win: [[2.02, 2.62]],
        leaf: 1,
        dglass: [2.05, 2.62],
        door: d.bands[d.bands.length - 1][1],
        at: (y) => (d.bands.find((q) => y < q[0]) || d.bands[d.bands.length - 1])[1],
      },
      a = -L / 2,
      zb = base / 2,
      nz = role === 'c' ? d.nose : 0,
      b = L / 2 - nz,
      dw = 0.85;
    s.shoulder = s.at(3.2);
    const D = role === 'c' ? [a + 1.5, b - 1.3] : [a + 1.5, b - 1.5];
    s.cols = columns(a, b, { doors: D, dw, unit: 1.02, mull: 0.4, pier: 0.75, skip: 9 });
    mb.setSeed(31);
    body(mb, s, a, b, lod);
    endWall(mb, s, a, -1, lod, { bellows: 0.23, gw: 1.2 });
    if (role !== 'c') endWall(mb, s, b, 1, lod, { bellows: 0.23, gw: 1.2 });
    else {
      // nose: the outline of the body shrinks along its own curves
      const U = lod ? U1 : U0,
        ys = lod
          ? [pr.y0, 1.1, pr.eave]
          : [...new Set([pr.y0, 1.1, 1.5, 2.02, 2.45, pr.eave, ...d.bands.map((q) => q[0])])]
              .filter((y) => y <= pr.eave)
              .sort((p, q) => p - q),
        O = [
          ...ys.map((y) => [-pr.x(y), y, 0]),
          ...U.slice(1, -1).map((u) => [pr.x(pr.eave) * u, pr.top(u), 1]),
          ...ys
            .slice()
            .reverse()
            .map((y) => [pr.x(y), y, 0]),
        ];
      const T = lod
          ? [0, 0.28, 0.5, 0.8, 1]
          : [
              ...new Set([0, 0.08, 0.16, 0.24, 0.32, 0.4, 0.48, 0.56, 0.64, 0.72, 0.8, 0.87, 0.93, 0.97, 1, ...d.lamp]),
            ].sort((p, q) => p - q),
        cv = (Q, t) => {
          for (let i = 1; i < Q.length; i++)
            if (t <= Q[i][0])
              return lerp(
                Q[i - 1][1],
                Q[i][1],
                ss((t - Q[i - 1][0]) / (Q[i][0] - Q[i - 1][0])) * 0.6 +
                  ((t - Q[i - 1][0]) / (Q[i][0] - Q[i - 1][0])) * 0.4,
              );
          return Q[Q.length - 1][1];
        };
      const P = T.map((t) => {
        const top = cv(d.top, t),
          bot = cv(d.bot, t),
          wf = cv(d.wide, t),
          h = pr.roof - pr.y0;
        return O.map(([x, y]) => {
          const v = (y - pr.y0) / h;
          return [x * wf * (1 - cv(d.pinch, t) * ss((v - 0.35) / 0.65)), bot + v * (top - bot), b + t * nz];
        });
      });
      const mid = T.map((t) => (cv(d.top, t) + cv(d.bot, t)) / 2),
        [w0, w1] = d.screen;
      skin(
        mb,
        P,
        (k, i) => {
          const t = (T[k] + T[k + 1]) / 2,
            y = (O[i][1] + O[i + 1][1]) / 2,
            x = Math.abs(O[i][0] + O[i + 1][0]) / 2;
          if (t > w0 && t < w1 && O[i][1] >= pr.eave - 0.01 && O[i + 1][1] >= pr.eave - 0.01 && x < 1.2)
            return [C.glassDark, M.GLASS];
          if (!lod && y > 2.02 && y < 2.45 && t > d.lamp[0] && t < d.lamp[2]) return t < d.lamp[1] ? TAIL : LAMP;
          return y > pr.eave - 0.02 ? (d.hood ?? s.roof ?? s.shoulder) : s.at(y);
        },
        (k) => [0, mid[k], b + ((T[k] + T[k + 1]) / 2) * nz - (k > T.length - 4 ? 0.8 : 0)],
        62,
      );
      const e = P[P.length - 1];
      dip(mb, s.at(1));
      const B = mb.nv,
        yc = mid[mid.length - 1];
      mb.v(0, yc, b + nz + 0.02, 0, 0, 1);
      for (const p of e) mb.v(p[0], p[1], p[2], 0, 0, 1);
      for (let i = 0; i < e.length; i++) mb.i3(B, B + 1 + ((i + 1) % e.length), B + 1 + i);
      dip(mb, C.under);
      for (let k = 1; k < P.length; k++) {
        const p = P[k - 1],
          q = P[k],
          n = p.length - 1;
        face(mb, p[0], p[n], q[n], q[0], [0, -1, 0]);
      }
      const lamp = (t, v, w, h, p) => {
        const top = cv(d.top, t),
          bot = cv(d.bot, t),
          y = lerp(bot, top, v),
          hw = 1.69 * cv(d.wide, t) * (1 - cv(d.pinch, t) * ss((v - 0.35) / 0.65));
        for (const x of [-1, 1]) {
          dip(mb, p);
          mb.push()
            .translate(x * (hw - 0.1), y, b + t * nz)
            .rotateY(x * 0.75);
          mb.box(-w / 2, -h / 2, -0.35, w / 2, h / 2, 0.16, 'xXyYZ').pop();
        }
      };
      if (lod) {
        lamp(d.lamp[2], 0.6, 0.42, 0.16, LAMP);
        lamp(d.lamp[1], 0.46, 0.3, 0.09, TAIL);
      } // near by the lamps are cells of the skin
    }
    for (const z of [-zb, zb]) bogie(mb, z, lod, { base: 2.5, gauge: 0.72, hw: 1.24, top: 0.7, r: 0.43 });
    dip(mb, d.skirt);
    const m = [[-zb + 1.95, zb - 1.95], [a + 0.15, -zb - 1.95], ...(role === 'c' ? [] : [[zb + 1.95, b - 0.15]])];
    for (const [p, q] of m) if (q - p > 0.4) mb.box(-1.36, 0.24, p, 1.36, 0.64, q, 'xXyzZ');
    if (!lod) {
      dip(mb, C.ac);
      for (const z of [-L * 0.28, L * 0.12])
        if (z < b - 2) mb.box(-0.62, pr.top(0.38) - 0.05, z - 1.3, 0.62, pr.roof + 0.1, z + 1.3, 'xXYzZ');
      for (const x of [-1, 1]) {
        dip(mb, d.mark);
        const X = pr.x(1.75) + 0.022;
        mb.box(x * (X - 0.05), 1.62, a + 2.5, x * X, 1.86, a + 3.6, x > 0 ? 'XyYzZ' : 'xyYzZ');
      }
    }
    if (role === 'p') {
      dip(mb, s.roof ?? C.white);
      for (const x of [-1, 1])
        mb.box(x * 1.02 - 0.06, pr.top(0.68) - 0.08, 3.2, x * 1.02 + 0.06, pr.roof + 0.62, 8.2, 'xXYzZ');
      pantograph(mb, pr.roof - 0.02, 5.7, 1, lod, { w: 1.6 });
    }
  };
}

// ------------------------------------------------------------------------------------------ monorails, trams, mountain railcar
/** Straddle monorail: skirts down both sides of it. */
function mono(d, role) {
  const { len, base } = CARS[d.id + '_' + role],
    L = len - 2 * GAP;
  return (mb, lod, rng) => {
    const pr = profile(d.pr),
      s = {
        ...d,
        pr,
        floor: pr.y0 + 0.22,
        at: (y) => (d.bands.find((q) => y < q[0]) || d.bands[d.bands.length - 1])[1],
      },
      a = -L / 2,
      f = role === 'c' ? FRONTS[d.f[0]](s, d.f[1]) : null,
      b = f ? L / 2 - f.len : L / 2;
    s.shoulder = d.bands[d.bands.length - 1][1];
    if (f) {
      const p = f.paint,
        c = f.cheek;
      f.paint = (u, y) => (y < 1.7 ? s.at(y) : p(u, y));
      f.cheek = (y) => (y < 1.9 ? s.at(y) : c(y));
    }
    s.cols = columns(a, f ? b - 1.2 : b, { doors: d.doorsAt, dw: d.dw, unit: d.unit, pier: 0.25 });
    if (f) s.cols.push({ z0: b - 0.95, z1: b - 0.25, t: 'g' });
    mb.setSeed(41);
    body(mb, s, a, b, lod);
    endWall(mb, s, a, -1, lod);
    if (f) {
      f.extra(mb, front(mb, s, b, f, lod), lod);
    } else endWall(mb, s, b, 1, lod);
    const x0 = 0.66,
      x1 = pr.x(pr.y0) - 0.04;
    dip(mb, d.skirt);
    for (const x of [-1, 1])
      for (const [p, q] of [
        [a + 0.1, -0.12],
        [0.12, b - 0.05],
      ])
        mb.box(x * x0, d.low, p, x * x1, pr.y0, q, 'xXyzZ'); // skirts in two parts with a joint
    if (!lod)
      for (const x of [-1, 1])
        for (const z of [-base / 2, base / 2]) {
          dip(mb, C.dark);
          const X = x1 + 0.03;
          mb.box(x * (X - 0.05), d.low + 0.2, z - 1.0, x * X, pr.y0 - 0.25, z + 1.0, x > 0 ? 'XyYzZ' : 'xyYzZ');
        }
    acUnit(mb, pr, f ? -1.6 : 0, d.id === 'niji' ? 2.4 : 3.4, 1.7, 0.2, lod);
  };
}
/** Tram car. d: { id, half: front only at +z (articulated end), pr, bands, win, doorsAt, ... } */
function tram(d) {
  const { len } = CARS[d.id],
    L = len - (d.gap ?? 0.5);
  return (mb, lod, rng) => {
    const pr = profile(d.pr),
      s = {
        ...d,
        pr,
        U1: [-1, -0.8, 0.8, 1],
        door: lod && d.truck ? undefined : d.door,
        at: (y) => (d.bands.find((q) => y < q[0]) || d.bands[d.bands.length - 1])[1],
      },
      n = d.fl ?? 0.55,
      fz = d.mid ? L / 2 : L / 2 - n,
      a = d.mid || d.half ? -L / 2 : -fz;
    s.shoulder = s.at(pr.eave);
    s.cols = columns(a, fz, {
      doors: d.doorsAt,
      dw: d.dw ?? 0.9,
      unit: d.unit ?? 1.0,
      mull: 0.12,
      pier: 0.16,
      skip: 0.18,
    });
    mb.setSeed(51 + d.id.length);
    body(mb, s, a, fz, lod);
    const w = d.win,
      top = w[w.length - 1],
      fr = {
        z: (u, y) => n - n * 0.62 * Math.abs(u) ** (d.curve ?? 3) - (d.lean ?? 0.05) * clamp((y - 1) / 3),
        w: () => 0.93,
        ys: [...new Set([pr.y0, ...d.bands.map((q) => q[0]), ...w.flatMap((q) => [q[0] - 0.02, q[1]]), pr.eave])]
          .filter((y) => y >= pr.y0 && y <= pr.eave)
          .sort((p, q) => p - q),
        crease: d.crease ?? 30,
        crown: d.roof ?? C.roof,
        cheek: (y) => s.at(y),
        drop: 0.08,
        paint: (u, y) =>
          w.some((q) => y > q[0] - 0.02 && y < q[1]) && Math.abs(u) < 0.84
            ? [C.glassDark, M.GLASS, 0, FLAG.WINDOW]
            : s.at(y),
      };
    fr.ys1 = [pr.y0, ...w.flat(), pr.eave];
    fr.U1 = s.U1;
    const end = () => {
      const F = front(mb, s, fz, fr, lod),
        r = lamps.r;
      if (!d.modern && !lod)
        for (const u of [-0.36, 0.36])
          for (const q of w) onFront(mb, F, u, (q[0] + q[1]) / 2, 0.08, q[1] - q[0] - 0.04, s.at(q[1] + 0.05), 0.03);
      if (d.modern) {
        for (const x of [-0.66, 0.66]) onFront(mb, F, x, d.ly, 0.32, 0.13, lamps.h, 0.05);
        for (const x of [-0.66, 0.66]) onFront(mb, F, x, d.ly - 0.2, 0.24, 0.08, r, 0.05);
      } else {
        roundLamp(mb, F, 0, d.ly, 0.13, lamps.h, lod, 0.1);
        for (const x of [-0.6, 0.6]) onFront(mb, F, x, d.ly - 0.12, 0.12, 0.12, r, 0.05);
      }
      onFront(mb, F, 0, d.by, d.bw ?? 1.0, 0.26, d.modern ? BLIND : BLINDW, 0.05);
      if (!lod) {
        dip(mb, C.dark);
        mb.box(-0.8, 0.2, fz + 0.05, 0.8, pr.y0, fz + n * 0.55, 'xXyZ');
      }
    };
    const lamps = { h: LAMP, r: TAIL };
    if (!d.mid) end();
    if (d.mid || d.half) {
      endWall(mb, s, a, -1, lod, { bellows: 0.24, gw: 0.8 });
      if (d.mid) endWall(mb, s, fz, 1, lod, { bellows: 0.24, gw: 0.8 });
    } else {
      lamps.h = [LAMP[0], LAMP[1], LAMP[2], FLAG.HEAD_R];
      lamps.r = [TAIL[0], TAIL[1], TAIL[2], FLAG.TAIL_R];
      mb.push().rotateY(Math.PI);
      end();
      mb.pop();
    }
    if (d.truck) bogie(mb, 0, lod, { base: d.truck, r: 0.34, hw: 0.84, top: pr.y0 });
    else for (const z of d.bogies) bogie(mb, z, lod, { base: 1.6, r: 0.31, hw: 0.9, top: pr.y0 });
    if (d.belt)
      for (const x of [-1, 1]) {
        dip(mb, d.belt);
        const y = d.beltY,
          X = pr.x(y) + 0.03;
        if (!lod) mb.box(x * (X - 0.06), y - 0.03, a + 0.05, x * X, y + 0.03, fz - 0.05, x > 0 ? 'XyYzZ' : 'xyYzZ');
      }
    if (d.ad && !lod)
      for (const x of [-1, 1])
        mb.sign('h', d.ad + (x > 0 ? 0 : 7), x * (pr.x(d.adY) + 0.03), d.adY, 0, 2.4, 0.5, (x * Math.PI) / 2);
    if (d.clere) {
      dip(mb, d.roof);
      mb.box(-0.42, pr.top(0.42) - 0.04, a + 0.9, 0.42, pr.roof + 0.24, fz - 0.9, 'xXYzZ');
      if (!lod) {
        dip(mb, pane());
        for (const x of [-1, 1])
          mb.box(x * 0.4, pr.roof + 0.02, a + 1.2, x * 0.445, pr.roof + 0.17, fz - 1.2, x > 0 ? 'XyYzZ' : 'xyYzZ');
      }
    }
    if (d.ac && !(lod && d.truck)) acUnit(mb, pr, 0, d.ac, 1.3, 0.22, lod);
    if (d.pan) pantograph(mb, pr.roof - 0.02, d.pan === true ? 0.6 : d.pan, 1, lod, { w: 1.5, wire: WIRE });
    if (d.bow && !lod) {
      dip(mb, C.frame);
      const y = pr.roof - 0.02,
        h = Math.max(y + 0.55, WIRE);
      mb.beam([-0.35, y, -0.2], [-0.6, h, -1.5], 0.06, 0.06, false);
      mb.beam([0.35, y, -0.2], [0.6, h, -1.5], 0.06, 0.06, false);
      mb.beam([-0.75, h, -1.5], [0.75, h, -1.5], 0.09);
    }
  };
}
function railcar(d, pan) {
  const e = { ...d },
    { len, base } = CARS[d.id + (pan ? '_a' : '_b')],
    L = len - 2 * GAP;
  return (mb, lod, rng) => {
    const pr = profile(d.pr),
      s = {
        ...e,
        pr,
        at: (y) => (d.bands.find((q) => y < q[0]) || d.bands[d.bands.length - 1])[1],
        floor: 1.12,
        dtop: 2.86,
        win: [[1.86, 2.74]],
        leaf: 1,
      },
      f = FRONTS.gangway(s, { band: 1, door: d.gate, bevel: 0.14 }),
      a = -L / 2,
      b = L / 2 - f.len;
    s.U = f.U;
    s.shoulder = s.at(pr.eave);
    s.cols = columns(a, b - 1.2, { doors: [a + 1.25, b - 2.1], dw: 0.95, unit: 1.35, mull: 0.2 });
    s.cols.push({ z0: b - 0.95, z1: b - 0.35, t: 'g' });
    mb.setSeed(61);
    body(mb, s, a, b, lod);
    endWall(mb, s, a, -1, lod);
    const F = front(mb, s, b, f, lod);
    f.extra(mb, F, lod);
    roundLamp(mb, F, 0, 3.42, 0.15, LAMP, lod, 0.14);
    nose(mb, b + f.len + 0.25, lod, { plough: 0xe0a83c, out: 0.3, low: 0.12, w: 1.3 });
    for (const z of [-base / 2, base / 2]) bogie(mb, z, lod);
    under(mb, -base / 2 + 1.7, base / 2 - 1.7, lod, rng, { y0: 0.42 });
    if (pan) {
      pantograph(mb, pr.roof - 0.02, 3.4, 1, lod);
      acUnit(mb, pr, -2.6, 2.2, 1.5, 0.24, lod);
    } else {
      acUnit(mb, pr, 0.4, 2.2, 1.5, 0.24, lod);
      if (!lod) {
        dip(mb, C.under2);
        for (const z of [-5, -4, 4]) mb.cyl(0, pr.roof - 0.1, z, 0.22, 0.26, 10);
      }
    }
  };
}

// ------------------------------------------------------------------------------------------ freight
function loco(mb, lod, rng) {
  const L = CARS.loco.len - 0.6,
    base = CARS.loco.base,
    blue = 0x3f6fb4,
    cream = 0xf2e6c8,
    pr = profile({ hw: 1.42, y0: 0.95, belt: 2.5, eave: 3.2, roof: 3.75, tilt: 0.05, round: 3 }),
    s = {
      pr,
      bands: [
        [1.35, blue],
        [1.62, cream],
        [3.3, blue],
      ],
      win: [[2.1, 2.75]],
      floor: 1.2,
      dtop: 2.9,
      cols: [],
      U1: [-1, -0.8, 0.8, 1],
      face: blue,
      stripe: cream,
      roof: 0xa9b5c0,
      shoulder: 0xa9b5c0,
    };
  s.at = (y) => s.bands.find((q) => y < q[0])[1];
  const f = {
      len: 0.9,
      ys: [pr.y0, 1.35, 1.62, 2.05, 2.8, pr.eave],
      ys1: [pr.y0, 1.62, 2.05, 2.8, pr.eave],
      U1: s.U1,
      z: (u, y) => 0.9 - 0.2 * u * u - 0.42 * clamp((y - 1.8) / 1.6) - 0.18 * clamp((1.62 - y) / 0.7),
      w: () => 0.95,
      crease: 28,
      crown: 0xa9b5c0,
      cheek: (y) => s.at(Math.min(y, 3.2)),
      paint: (u, y) => (y > 2.05 && y < 2.8 && Math.abs(u) < 0.84 ? [C.glassDark, M.GLASS] : s.at(Math.min(y, 3.2))),
    },
    b = L / 2 - f.len;
  s.cols = [
    { z0: -b + 0.35, z1: -b + 1.0, t: 'g' },
    { z0: b - 1.0, z1: b - 0.35, t: 'g' },
  ];
  mb.setSeed(71);
  body(mb, s, -b, b, lod);
  const end = (h, r) => {
    const F = front(mb, s, b, f, lod);
    onFront(mb, F, 0, 2.42, 0.1, 0.76, blue, 0.03);
    for (const x of [-0.6, 0.6]) {
      roundLamp(mb, F, x, 1.49, 0.13, h, lod, 0.09);
      onFront(mb, F, x * 1.35, 1.48, 0.14, 0.14, r, 0.05);
    }
    onFront(mb, F, 0, 1.48, 0.8, 0.24, 0xc9d2d9, 0.05);
    onFront(mb, F, 0, 3.0, 0.5, 0.18, BLINDW, 0.05);
    nose(mb, b + 0.72, lod, { y: 0.95, w: 1.2 });
  };
  end(LAMP, TAIL);
  mb.push().rotateY(Math.PI);
  end([LAMP[0], LAMP[1], LAMP[2], FLAG.HEAD_R], [TAIL[0], TAIL[1], TAIL[2], FLAG.TAIL_R]);
  mb.pop();
  for (const x of [-1, 1]) {
    dip(mb, [mix(blue, 0xffffff, 0.12), M.CORRUGATED]);
    const X = pr.x(2.4) + 0.03;
    if (!lod)
      for (const z of [-3.6, 0, 3.6]) {
        mb.box(x * (X - 0.08), 2.0, z - 1.35, x * X, 2.85, z + 1.35, x > 0 ? 'XyYzZ' : 'xyYzZ');
      }
    if (!lod) {
      dip(mb, C.steel);
      for (const z of [-6.3, 6.3])
        mb.box(x * (pr.x(2) - 0.02), 1.7, z - 0.36, x * (pr.x(2) + 0.03), 2.95, z + 0.36, x > 0 ? 'XyYzZ' : 'xyYzZ');
    }
  }
  for (const z of [-base / 2, base / 2]) bogie(mb, z, lod, { base: 2.8, r: 0.5, top: 0.95 });
  if (!lod) bogie(mb, 0, 0, { base: 2.2, r: 0.5, top: 0.95 });
  for (const z of lod ? [1] : [-1, 1]) pantograph(mb, pr.roof - 0.02, z * 5.2, z, lod);
  dip(mb, 0x8d9aa6);
  mb.box(-0.8, pr.roof - 0.2, -2.8, 0.8, pr.roof + 0.24, 2.8, 'xXYzZ');
  if (!lod) {
    mb.box(-0.5, pr.roof - 0.1, -3.9, 0.5, pr.roof + 0.14, -3.1, 'xXYzZ');
    mb.beam([0.7, pr.roof + 0.42, -4.6], [0.7, pr.roof + 0.42, 4.6], 0.05);
    dip(mb, 0xb9695a);
    for (const z of [-4, -1.4, 1.4, 4]) mb.cyl(0.7, pr.roof - 0.1, z, 0.06, 0.5, 5, { cap: false });
  }
}
/** Chassis of a wagon: sills, buffer beams, two bogies. */
function chassis(mb, lod, len, base, y = 1.1, hex = 0x5f7f9f) {
  const L = len - 0.7;
  dip(mb, hex);
  mb.box(-1.28, y - 0.22, -L / 2, 1.28, y, L / 2, lod ? 'xXYzZ' : 'xXyYzZ');
  if (!lod) {
    for (const x of [-1, 1])
      mb.box(x * 0.55 - 0.1, y - 0.5, -base / 2 + 1.5, x * 0.55 + 0.1, y - 0.22, base / 2 - 1.5, 'xXyzZ');
    dip(mb, C.under2);
    for (const z of [-1, 1]) mb.box(-0.15, y - 0.4, z * (L / 2 - 0.1), 0.15, y - 0.24, z * (L / 2 + 0.34), 'xXyYzZ');
  }
  for (const z of [-base / 2, base / 2]) bogie(mb, z, lod, { base: 1.9, r: 0.41, top: y - 0.22, hex: 0x5a6878 });
}
const BOXES = {
  cont_a: [
    [0x5b8fd0, 12],
    [0x5b8fd0, 12],
    [0xd9a14a, 12],
    [0x5b8fd0, 12],
    [0x7a5fa8, 12],
  ],
  cont_b: [
    [0xc8553f, 40],
    [0xe6e9e4, 20],
  ],
  cont_c: [
    [0x4fa27c, 20],
    [0xd06a86, 20],
    [0x4c78b4, 20],
  ],
};
const container = (id) => (mb, lod, rng) => {
  const { len, base } = CARS[id];
  chassis(mb, lod, len, base);
  mb.setSeed(81);
  const set = BOXES[id],
    ft = { 12: 3.68, 20: 6.06, 40: 12.19 },
    total = set.reduce((s, q) => s + ft[q[1]], 0) + (set.length - 1) * 0.12;
  let z = -total / 2;
  for (const [hex, n] of set) {
    const l = ft[n],
      h = n === 12 ? 2.5 : 2.59,
      y = 1.16;
    dip(mb, [hex, M.CORRUGATED]);
    mb.box(-1.22, y, z, 1.22, y + h, z + l, lod ? 'xXYzZ' : 'xXYyzZ');
    if (!lod) {
      dip(mb, mix(hex, 0x30405a, 0.25));
      for (const x of [-1, 1])
        for (const e of [z + 0.02, z + l - 0.16])
          mb.box(x * 1.2, y - 0.02, e, x * 1.255, y + h + 0.025, e + 0.14, x > 0 ? 'XyYzZ' : 'xyYzZ');
      dip(mb, C.white);
      for (const x of [-1, 1])
        mb.box(
          x * 1.2,
          y + h - 0.75,
          z + l * 0.5 - l * 0.16,
          x * 1.25,
          y + h - 0.35,
          z + l * 0.5 + l * 0.16,
          x > 0 ? 'XyYzZ' : 'xyYzZ',
        );
    }
    z += l + 0.12;
  }
};
function tank(mb, lod, rng) {
  const { len, base } = CARS.tank,
    r = 1.28,
    y = 2.52,
    h = len / 2 - 0.95,
    body = 0xdfe5e8,
    seg = lod ? 8 : 18;
  chassis(mb, lod, len, base, 1.1, 0x4f5f74);
  mb.setSeed(91);
  const T = lod
    ? [
        [-h, 0],
        [-h, 1],
        [h, 1],
        [h, 0],
      ]
    : [
        [-h - 0.32, 0],
        [-h - 0.27, 0.5],
        [-h - 0.12, 0.85],
        [-h + 0.12, 1],
        [-h * 0.5, 1],
        [-h * 0.5 + 0.5, 1],
        [h * 0.5 - 0.5, 1],
        [h * 0.5, 1],
        [h - 0.12, 1],
        [h + 0.12, 0.85],
        [h + 0.27, 0.5],
        [h + 0.32, 0],
      ];
  skin(
    mb,
    T.map(([z, k]) =>
      Array.from({ length: seg + 1 }, (_, i) => {
        const a = (i / seg) * Math.PI * 2;
        return [Math.cos(a) * r * k, y + Math.sin(a) * r * k, z];
      }),
    ),
    (k) => (!lod && (k === 4 || k === 6) ? 0x3f9f8a : body),
    (k) => [0, y, (T[k][0] + T[k + 1][0]) / 2 - Math.sign(T[k][0] + T[k + 1][0]) * (T[k][1] === T[k + 1][1] ? 0 : 1)],
    45,
  );
  dip(mb, 0x4f5f74);
  for (const z of [-h * 0.72, h * 0.72]) mb.box(-1.0, 1.1, z - 0.22, 1.0, 1.72, z + 0.22, 'xXzZ');
  if (lod) return;
  dip(mb, C.steel);
  mb.cyl(0, y + r - 0.08, 0, 0.42, 0.34, 12);
  mb.box(-0.34, y + r + 0.05, -1.9, 0.34, y + r + 0.1, -0.5, 'xXyYzZ');
  mb.box(-0.34, y + r + 0.05, 0.5, 0.34, y + r + 0.1, 1.9, 'xXyYzZ');
  for (const x of [-1, 1]) {
    for (const q of [-0.22, 0.22]) mb.beam([x * (r + 0.12), 1.1, q], [x * 0.55, y + r + 0.05, q], 0.05);
    for (let i = 1; i < 6; i++) {
      const t = i / 6,
        X = x * lerp(r + 0.12, 0.55, t),
        Y = lerp(1.1, y + r + 0.05, t);
      mb.beam([X, Y, -0.22], [X, Y, 0.22], 0.04, 0.04, false);
    }
  }
}
function hopper(mb, lod, rng) {
  const { len, base } = CARS.hopper,
    h = len / 2 - 0.75,
    hex = 0x8a6f62,
    top = 3.35,
    mid = 2.0;
  chassis(mb, lod, len, base, 1.1, 0x5a5f6c);
  mb.setSeed(95);
  const x1 = 1.36,
    x0 = 0.7,
    zb = h - 1.7;
  dip(mb, [hex, M.CORRUGATED]);
  for (const x of [-1, 1]) {
    face(mb, [x * x1, mid, -h], [x * x1, mid, h], [x * x1, top, h], [x * x1, top, -h], [x, 0, 0]);
    face(mb, [x * x0, 1.1, -zb], [x * x0, 1.1, zb], [x * x1, mid, h], [x * x1, mid, -h], [x, -0.8, 0]);
  }
  for (const z of [-1, 1]) {
    face(mb, [-x1, mid, z * h], [x1, mid, z * h], [x1, top, z * h], [-x1, top, z * h], [0, 0, z]);
    face(mb, [-x0, 1.1, z * zb], [x0, 1.1, z * zb], [x1, mid, z * h], [-x1, mid, z * h], [0, -0.8, z]);
  }
  dip(mb, 0x9a8f86);
  const P = [-1, -0.5, 0, 0.5, 1];
  skin(
    mb,
    P.map((q) =>
      P.map((u) => [
        u * (x1 - 0.1),
        top - 0.28 + 0.36 * (1 - u * u) * (0.55 + 0.45 * Math.abs(Math.cos(q * 5.2))),
        q * (h - 0.1),
      ]),
    ),
    () => [0x9a8f86, M.GRAVEL],
    () => [0, 0, 0],
    80,
  ); // load: gravel heaps
  if (lod) return;
  dip(mb, mix(hex, 0x30405a, 0.3));
  for (const x of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const z = lerp(-h + 0.25, h - 0.25, i / 5);
      mb.box(x * (x1 - 0.02), mid, z - 0.07, x * (x1 + 0.09), top - 0.08, z + 0.07, x > 0 ? 'XyzZ' : 'xyzZ');
    }
    mb.box(x * (x1 - 0.05), top - 0.08, -h - 0.04, x * (x1 + 0.12), top + 0.06, h + 0.04, 'xXyYzZ');
  }
  for (const z of [-1, 1]) mb.box(-x1 + 0.05, top - 0.08, z * (h - 0.05), x1 - 0.05, top + 0.05, z * (h + 0.1), 'yYzZ');
}

// ------------------------------------------------------------------------------------------ the fleet
const J = { hw: 1.45, y0: 0.92, eave: 3.05, roof: 3.66 },
  SL = 0xdbe2e7,
  W = C.white,
  sub2 = { hw: 1.4, y0: 0.92, eave: 2.95, roof: 3.55 };
const g = col('loop', 0x8ac43f),
  o = col('chuo', 0xf0862b),
  sky = col('keihin', 0x35b0e0),
  y = col('soto', 0xf2c230),
  teal = col('joban', 0x20a08a),
  coral = col('takasaki', 0xe06a50);
const FLEET = {
  loop: {
    pr: J,
    doors: 4,
    bands: [
      [1.5, W],
      [1.72, g],
      [3.4, W],
    ],
    door: g,
    face: g,
    f: ['mask', { wrap: 1, top: 1 }],
    ac: 1,
    roof: 0xcfd8dd,
    pans: 1,
  },
  chuo: {
    pr: J,
    doors: 4,
    bands: [
      [1.44, SL],
      [1.74, o],
      [2.98, SL],
      [3.4, o],
    ],
    door: SL,
    face: SL,
    low: o,
    f: ['mask', { lean: 0.42, bar: o }],
    ac: 1,
    achex: 0xd3dade,
  },
  keihin: {
    pr: J,
    doors: 4,
    bands: [
      [1.3, sky],
      [1.42, W],
      [1.62, sky],
      [3.4, W],
    ],
    door: W,
    face: sky,
    f: ['slant', { len: 1.2, belt: W }],
    ac: 2,
  },
  soto: {
    pr: { ...J, tilt: 0.03 },
    doors: 4,
    bands: [[3.4, y]],
    door: mix(y, 0xffffff, 0.12),
    face: y,
    low: y,
    f: ['gangway', { black: 1, door: y }],
    ac: 1,
    roof: 0xb9c3cb,
    unit: 1.2,
    win: [[1.96, 2.74]],
    pans: 2,
  },
  joban: {
    pr: J,
    doors: 4,
    bands: [
      [1.4, SL],
      [1.56, teal],
      [1.64, SL],
      [1.8, mix(teal, 0xffffff, 0.45)],
      [3.4, SL],
    ],
    door: SL,
    face: W,
    stripe: teal,
    low: teal,
    f: ['gangway', { band: 1, bevel: 0.16, door: teal }],
    ac: 1,
  },
  takasaki: {
    pr: J,
    doors: 3,
    bands: [
      [1.72, coral],
      [1.8, W],
      [3.4, C.ivory],
    ],
    door: C.ivory,
    face: coral,
    f: ['mask', { lean: 0.5, wide: 0.955, bar: C.ivory }],
    ac: 1,
    deck: 1,
    unit: 2.1,
  },
  keio: {
    pr: J,
    doors: 4,
    bands: [
      [1.5, C.ivory],
      [1.66, col('keio', 0xd0408a)],
      [1.74, C.ivory],
      [1.82, 0x3c4f94],
      [3.4, C.ivory],
    ],
    door: C.ivory,
    face: C.ivory,
    f: ['round', { three: 1, plate: col('keio', 0xd0408a) }],
    ac: 4,
    acw: 1.4,
    unit: 1.3,
  },
  toyoko: {
    pr: J,
    doors: 3,
    bands: [
      [1.82, col('toyoko', 0xd83a3a)],
      [2.86, W],
      [3.4, col('toyoko', 0xd83a3a)],
    ],
    door: W,
    face: col('toyoko', 0xd83a3a),
    f: ['slant', { len: 1.7, crown: col('toyoko', 0xd83a3a), plain: 1 }],
    ac: 2,
    unit: 1.5,
  },
  seibu: {
    pr: { ...J, round: 2 },
    doors: 3,
    split: 1.78,
    bands: [
      [1.78, col('seibu', 0x3a78c8)],
      [2.9, C.ivory],
      [3.4, col('seibu', 0x3a78c8)],
    ],
    door: C.ivory,
    face: C.ivory,
    f: ['round', { one: 1, plate: W }],
    ac: 4,
    acw: 1.3,
    roof: 0xaab7c2,
    unit: 1.0,
    mull: 0.2,
    pans: 1,
    win: [[1.9, 2.72]],
  },
  tobu: {
    pr: { ...J, eave: 2.95, roof: 3.62, tilt: 0.12 },
    doorsAt: [-7.6],
    dw: 0.95,
    leaf: 1,
    bands: [
      [1.24, col('tobu', 0x4a5fb0)],
      [1.3, C.gold],
      [3.4, W],
    ],
    door: W,
    face: W,
    f: ['stream', { star: C.gold }],
    ac: 1,
    unit: 2.3,
    mull: 0.1,
    pier: 0.5,
    win: [[1.72, 2.72]],
    roof: 0xe4e8ea,
    plough: col('tobu', 0x4a5fb0),
  },
  keisei: {
    pr: J,
    doors: 3,
    bands: [
      [1.45, SL],
      [1.62, 0xd8463c],
      [1.8, col('keisei', 0x2060a0)],
      [2.94, SL],
      [3.4, col('keisei', 0x2060a0)],
    ],
    door: SL,
    face: W,
    stripe: col('keisei', 0x2060a0),
    low: 0xd8463c,
    f: ['gangway', { black: 1, band: 1, bevel: 0.2, door: C.darker }],
    ac: 1,
    unit: 1.5,
  },
  m1: {
    pr: sub2,
    doors: 3,
    bands: [[3.4, col('m1', 0xf5a01a)]],
    door: mix(col('m1', 0xf5a01a), 0xffffff, 0.15),
    dband: 0xb5654a,
    face: col('m1', 0xf5a01a),
    f: ['round', { one: 1, plate: 0xb5654a }],
    ac: 2,
    third: 1,
    roof: 0xb5785a,
    shoulder: 0xb5785a,
    unit: 1.2,
  },
  m2: {
    pr: J,
    doors: 3,
    bands: [
      [1.76, col('m2', 0xe5383b)],
      [2.84, W],
      [3.4, col('m2', 0xe5383b)],
    ],
    door: col('m2', 0xe5383b),
    face: col('m2', 0xe5383b),
    f: ['mask', { lean: 0.35, wide: 0.84 }],
    ac: 2,
    third: 1,
    unit: 1.0,
    mull: 0.24,
  },
  m3: {
    pr: J,
    doors: 4,
    dw: 1.7,
    bands: [
      [1.5, SL],
      [1.8, col('m3', 0x1e9ed8)],
      [3.4, SL],
    ],
    door: SL,
    face: W,
    low: col('m3', 0x1e9ed8),
    f: ['slant', { len: 1.3, belt: col('m3', 0x1e9ed8) }],
    ac: 2,
    third: 1,
  },
  m4: {
    pr: J,
    doors: 4,
    bands: [
      [1.56, SL],
      [1.86, col('m4', 0x1fae8c)],
      [2.96, SL],
      [3.4, col('m4', 0x1fae8c)],
    ],
    door: SL,
    face: W,
    low: col('m4', 0x1fae8c),
    f: ['mask', { lean: 0.6, bar: col('m4', 0x1fae8c) }],
    ac: 2,
    third: 1,
  },
  m5: {
    pr: { hw: 1.25, y0: 0.72, belt: 1.9, eave: 2.62, roof: 3.08 },
    floor: 0.85,
    dtop: 2.5,
    win: [[1.6, 2.36]],
    doors: 3,
    bands: [
      [1.3, C.ivory],
      [1.5, col('m5', 0xb52a7a)],
      [3, C.ivory],
    ],
    door: C.ivory,
    face: col('m5', 0xb52a7a),
    f: ['slant', { len: 1.2 }],
    ac: 2,
    acw: 1.3,
    third: 1,
    sign: false,
  },
  m6: {
    pr: J,
    doors: 3,
    bands: [
      [1.3, col('m6', 0xe85298)],
      [1.36, W],
      [1.7, mix(col('m6', 0xe85298), 0xffffff, 0.45)],
      [3.4, W],
    ],
    door: W,
    face: col('m6', 0xe85298),
    f: ['gangway', { bevel: 0.22, door: W }],
    ac: 1,
    third: 1,
    unit: 1.4,
  },
  m7: {
    pr: { ...J, hw: 1.5 },
    doors: 4,
    dw: 1.5,
    bands: [
      [1.62, col('m7', 0x0a78c0)],
      [3.4, W],
    ],
    door: mix(col('m7', 0x0a78c0), 0xffffff, 0.55),
    face: col('m7', 0x0a78c0),
    f: ['mask', { wrap: 1, wide: 0.955 }],
    ac: 2,
    third: 1,
  },
  m8: {
    pr: J,
    doors: 4,
    bands: [
      [1.36, SL],
      [1.5, mix(col('m8', 0x8a6fc0), 0xffffff, 0.5)],
      [1.84, col('m8', 0x8a6fc0)],
      [3.4, SL],
    ],
    door: SL,
    face: W,
    low: col('m8', 0x8a6fc0),
    f: ['slant', { len: 1.5, belt: col('m8', 0x8a6fc0) }],
    ac: 1,
    third: 1,
    unit: 1.4,
  },
};
const hw = col('hsr_w', 0x2f6fd0),
  hn = col('hsr_n', 0x2f9a5f),
  DUCK = {
    top: [
      [0, 3.62],
      [0.14, 3.5],
      [0.42, 2.35],
      [0.62, 1.95],
      [0.86, 1.5],
      [1, 1.02],
    ],
    bot: [
      [0, 0.62],
      [0.5, 0.45],
      [1, 0.62],
    ],
    wide: [
      [0, 1],
      [0.35, 0.97],
      [0.6, 0.94],
      [0.84, 0.76],
      [0.95, 0.52],
      [1, 0.3],
    ],
    pinch: [
      [0, 0],
      [0.18, 0.08],
      [0.42, 0.3],
      [0.62, 0.22],
      [1, 0.1],
    ],
  };
const HSR = {
  hsrw: {
    id: 'hsrw',
    nose: 9.4,
    bands: [
      [1.18, 0xb9c4cf],
      [1.52, W],
      [1.72, hw],
      [1.8, W],
      [1.88, hw],
      [3.6, W],
    ],
    roof: 0xf1f3f3,
    hood: W,
    skirt: 0xaebac6,
    mark: hw,
    ...DUCK,
    screen: [0.16, 0.4],
    lamp: [0.6, 0.64, 0.72],
  },
  hsrn: {
    id: 'hsrn',
    nose: 11.6,
    bands: [
      [1.5, W],
      [1.62, 0xf0a6bd],
      [3.6, mix(hn, 0x35b08a, 0.35)],
    ],
    roof: mix(hn, 0x35b08a, 0.35),
    skirt: 0xb4bfc9,
    mark: 0xf0a6bd,
    screen: [0.1, 0.27],
    lamp: [0.32, 0.35, 0.4],
    top: [
      [0, 3.62],
      [0.12, 3.42],
      [0.3, 2.62],
      [0.6, 1.75],
      [0.9, 1.2],
      [1, 0.9],
    ],
    bot: [
      [0, 0.62],
      [0.5, 0.4],
      [1, 0.45],
    ],
    wide: [
      [0, 1],
      [0.3, 0.98],
      [0.7, 0.9],
      [0.92, 0.7],
      [1, 0.5],
    ],
    pinch: [
      [0, 0],
      [0.12, 0.1],
      [0.3, 0.42],
      [0.55, 0.3],
      [1, 0.1],
    ],
  },
};
const mc = col('mono_air', 0x40a0c8),
  sc = col('mono_sen', 0x58b0a0),
  nc = col('niji', 0xf07aa8),
  tg = col('tram', 0x2f8f5a),
  ym = col('yumori', 0x9a4a3a);
const MONO = {
  monoair: {
    id: 'monoair',
    pr: { hw: 1.48, y0: 0.88, belt: 2.2, eave: 3.2, roof: 3.75, tuck: 0.02 },
    bands: [
      [1.25, W],
      [1.57, mc],
      [1.65, W],
      [1.77, 0xf0862b],
      [3.5, W],
    ],
    win: [[1.95, 2.9]],
    dtop: 3.0,
    doorsAt: [-3.6, 3.6],
    dw: 1.3,
    unit: 1.6,
    door: W,
    face: W,
    f: ['slant', { len: 1.8, crown: W }],
    skirt: mc,
    low: -1.05,
    roof: 0xe8ecee,
  },
  niji: {
    id: 'niji',
    pr: { hw: 1.45, y0: 0.88, belt: 2.2, eave: 3.1, roof: 3.52, tuck: 0.02 },
    bands: [
      [1.45, nc],
      [1.57, W],
      [1.69, 0x7cc7ea],
      [3.5, W],
    ],
    win: [[1.87, 2.85]],
    dtop: 2.95,
    doorsAt: [0],
    dw: 1.4,
    unit: 1.5,
    door: nc,
    face: W,
    f: ['mask', { lean: 0.4, wide: 0.955 }],
    skirt: 0xdfe6ec,
    low: -0.95,
    roof: 0xe8ecee,
  },
  monosen: {
    id: 'monosen',
    pr: { hw: 1.48, y0: 0.88, belt: 2.2, eave: 3.2, roof: 3.75, tuck: 0.02 },
    bands: [
      [1.4, W],
      [1.5, 0xf4d06a],
      [1.86, sc],
      [3.0, W],
      [3.5, sc],
    ],
    win: [[1.95, 2.9]],
    dtop: 3.0,
    doorsAt: [-3.6, 3.6],
    dw: 1.3,
    unit: 1.1,
    mull: 0.2,
    door: sc,
    face: sc,
    f: ['mask', { lean: 0.55, wide: 0.955 }],
    skirt: W,
    low: -1.05,
    roof: 0xdfe8e6,
  },
};
const DD = {
  pr: { hw: 1.0, y0: 0.5, belt: 3.4, eave: 3.78, roof: 4.12, tilt: 0.04, tuck: 0.02, round: 2.6 },
  win: [
    [1.3, 2.05],
    [2.78, 3.5],
  ],
  floor: 0.62,
  dtop: 2.28,
  doorsAt: [-3.05, 3.05],
  dw: 0.8,
  leaf: 1,
  fl: 0.5,
  truck: 3.2,
  bow: 1,
  by: 2.42,
};
const TRAM = {
  tram_dd: {
    id: 'tram_dd',
    ...DD,
    bands: [
      [2.1, tg],
      [2.2, C.ivory],
      [2.72, tg],
      [3.9, C.ivory],
    ],
    door: 0x3a9f68,
    roof: 0xcfd6d2,
    unit: 0.95,
    ly: 1.02,
    belt: C.gold,
    beltY: 1.16,
    ad: 9,
    adY: 2.47,
  },
  tram_ddn: {
    id: 'tram_ddn',
    ...DD,
    pr: { ...DD.pr, round: 2.2 },
    bands: [
      [1.0, 0xe8604c],
      [1.22, W],
      [2.24, 0x2f7f9f],
      [2.7, 0xf4c63d],
      [3.9, 0x2f7f9f],
    ],
    door: W,
    roof: 0xe6ebec,
    modern: 1,
    curve: 2.4,
    crease: 60,
    unit: 1.5,
    ly: 1.12,
    bw: 1.2,
    ac: 2.4,
  },
  tram_old: {
    id: 'tram_old',
    pr: { hw: 1.12, y0: 0.62, belt: 2.2, eave: 2.62, roof: 3.05, tilt: 0.04, tuck: 0.02, round: 2 },
    bands: [
      [1.42, tg],
      [1.5, C.gold],
      [2.8, C.ivory],
    ],
    win: [[1.56, 2.36]],
    floor: 0.72,
    dtop: 2.42,
    doorsAt: [-4.4, 4.4],
    dw: 0.85,
    leaf: 1,
    fl: 0.7,
    curve: 2,
    crease: 65,
    bogies: [-2.8, 2.8],
    unit: 0.82,
    ly: 1.16,
    by: 2.5,
    bw: 0.8,
    clere: 1,
    roof: 0xa9b8b4,
    door: 0x9a6a48,
    pan: -0.8,
  },
  tram_new_c: {
    id: 'tram_new_c',
    gap: 0.5,
    half: 1,
    pr: { hw: 1.22, y0: 0.32, belt: 2.1, eave: 2.78, roof: 3.2, tilt: 0.1, tuck: 0.02 },
    bands: [
      [0.8, 0x3a4f63],
      [1.1, 0x55b8a6],
      [2.8, W],
    ],
    win: [[1.18, 2.42]],
    floor: 0.4,
    dtop: 2.48,
    doorsAt: [0.6],
    dw: 1.3,
    fl: 1.35,
    curve: 2.2,
    lean: 0.75,
    crease: 70,
    bogies: [-2.2],
    unit: 1.8,
    modern: 1,
    ly: 0.95,
    by: 2.58,
    ac: 2.6,
    door: W,
    roof: 0xe3e8ea,
  },
  tram_new_m: {
    id: 'tram_new_m',
    gap: 0.5,
    mid: 1,
    pr: { hw: 1.22, y0: 0.32, belt: 2.1, eave: 2.78, roof: 3.2, tilt: 0.1, tuck: 0.02 },
    bands: [
      [0.8, 0x3a4f63],
      [1.1, 0x55b8a6],
      [2.8, W],
    ],
    win: [[1.18, 2.42]],
    floor: 0.4,
    dtop: 2.48,
    doorsAt: [-1.6, 1.6],
    dw: 1.3,
    bogies: [0],
    unit: 1.5,
    pan: 0.9,
    door: W,
    roof: 0xe3e8ea,
  },
};
const YUMO = {
  id: 'yumori',
  pr: { hw: 1.4, y0: 0.95, eave: 3.0, roof: 3.6, round: 2 },
  bands: [
    [1.7, ym],
    [1.78, C.gold],
    [2.82, C.ivory],
    [3.4, ym],
  ],
  face: ym,
  stripe: C.ivory,
  low: ym,
  gate: C.ivory,
  door: ym,
  roof: 0xa2aeb8,
};

const PR = {},
  add = (id, build, n = 0) => {
    const c = CARS[id];
    PR['train_' + id] = { build, cast: true, size: [3, 4, c.len], budget: 1 + n };
  };
for (const [id, d] of Object.entries(FLEET))
  for (const r of ['c', 'm', 'p']) if (CARS[`${id}_${r}`]) add(`${id}_${r}`, emu({ id, ...d }, r));
for (const [id, d] of Object.entries(HSR)) for (const r of ['c', 'm', 'p']) add(`${id}_${r}`, hsr(d, r));
for (const [id, d] of Object.entries(MONO)) for (const r of ['c', 'm']) add(`${id}_${r}`, mono(d, r));
for (const [id, d] of Object.entries(TRAM)) add(id, tram(d));
const FUNI = {
  a: {
    low: col('kab_sogaku', 0xc8503c),
    line: C.gold,
    wall: C.ivory,
    top: col('kab_sogaku', 0xc8503c),
    roof: 0xc9cfd2,
  },
  b: { low: 0x4a86c0, line: C.gold, wall: C.ivory, top: 0x4a86c0, roof: 0xc9cfd2 },
  c: { low: 0x9a3f3c, line: C.gold, wall: 0x9a3f3c, top: C.ivory, roof: 0xb9a58c },
  d: { low: 0x3f8465, line: C.gold, wall: 0x3f8465, top: C.ivory, roof: 0xb9a58c },
};
for (const [k, d] of Object.entries(FUNI))
  for (const q of FUNI_GRADES) {
    const c = CARS[`funi_${k}${q}`];
    add(c.id, funicular({ ...d, skirt: mix(d.low, 0x3a4660, 0.35) }, q / 100, c.len, c.base));
  }
add('yumori_a', railcar(YUMO, true));
add('yumori_b', railcar(YUMO, false));
add('loco', loco);
add('tank', tank);
add('hopper', hopper);
for (const id of Object.keys(BOXES)) add(id, container(id));
for (const p of Object.values(PR)) {
  const b = p.build;
  p.build = (mb, lod, rng) => {
    if (lod < 2) b(mb, lod, rng);
  };
}
export const props = PR;
