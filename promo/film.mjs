// The promo film, second version: one shot. A fishing village, the coast beside it, the vertical city, then the whole city; the underground and a train; the landmarks; the streets.
// All places are positions in the world (x east, z south, y up), yaw 0 = north, 90 = east. Yaw values run on, so that the camera turns the way that is meant.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Film, at, eye, rail, street, camera } from './path.mjs';
import * as A from '../core/airport.js';
import { flights, locate } from '../core/airport.traffic.js';
const read = (n) => {
    try {
      return JSON.parse(fs.readFileSync(fileURLToPath(new URL(n, import.meta.url)), 'utf8'));
    } catch {
      return {};
    }
  },
  S = read('./streets.json'),
  TUNED = read('./flights.json'),
  R = Math.PI / 180; // flights.json: found by tune.mjs
/** The traveller on the beach: walks from (x0, z0) to the water between t0 and t1, then looks at the sea. */
export const FIGURE = { x: -22776.8, y: 1.55, z: 7591, yaw: 150, x0: -22770.9, y0: 1.65, z0: 7582.9, t0: 20.5, t1: 27 };
/** Point of an underground station: x to the left, y above the rails, z along the line. */
const inside = (q, x, y, z) => {
  const dx = Math.sin(q.yaw),
    dz = Math.cos(q.yaw);
  return [q.x + dz * x + dx * z, q.y + y, q.z - dx * x + dz * z];
};
const KITA = { x: -3046.2, y: -15.3, z: 2278.1, yaw: 0.481 },
  TATSU = { x: -1788, y: -19, z: 4042.8, yaw: 1.2372 }; // 北丸门 (deep), 辰巳口 (close to the street), both on line 3

/** Things that the program does not count as buildings but the camera has to miss (for tune.mjs): [x0, z0, x1, z1, half width, y0, y1]. The glass roofs of the arcade (it is open at the crossings), the gate of the market, the sculpture in 歌门. */
export const BLOCKS = (() => {
  const on = (L, s) => {
      let a = 0;
      for (let i = 1; i < L.length; i++) {
        const d = Math.hypot(L[i][0] - L[i - 1][0], L[i][2] - L[i - 1][2]);
        if (a + d >= s) {
          const t = (s - a) / d;
          return L[i].map((v, k) => L[i - 1][k] + (v - L[i - 1][k]) * t);
        }
        a += d;
      }
      return L[L.length - 1];
    },
    seg = (L, a, b, w, y0, y1) => {
      const p = on(L, a),
        q = on(L, b);
      return [p[0], p[2], q[0], q[2], w, p[1] + y0, p[1] + y1];
    };
  return [
    ...[
      [9, 45],
      [57, 93.5],
      [105.5, 140.5],
      [156.5, 189],
      [201.5, 222.5],
    ].map(([a, b]) => seg(S.arc, Math.max(0, a), b, 5, 5.2, 11)),
    seg(S.hai, 5, 12, 5, 4.2, 8.5),
    seg(S.kamon, 50, 57, 2.6, 0, 5.5),
    seg(S.kuraG, 18.5, 22.5, 5, 3.1, 8),
  ];
})();
/** The aircraft that takes off: state of a camera that looks at it. az 0: beside it, -90: in front of it, 90: behind it; r: metres, h: metres above it. */
const PLANE = flights().filter((f) => f.side === 0 && f.td === 120)[0],
  po = {};
const plane = (T) => {
  locate(PLANE, T, po);
  const g = A.TYPES[PLANE.type].ng,
    u = po.u - Math.cos(po.psi) * g,
    v = po.v - Math.sin(po.psi) * g,
    C = Math.cos(A.YAW),
    Q = Math.sin(A.YAW),
    O = A.wv(0, 0),
    cu = Math.cos(po.psi),
    su = Math.sin(po.psi);
  return {
    x: O[0] + u * C + v * Q,
    y: A.TOP + po.y,
    z: O[1] - u * Q + v * C,
    yaw: Math.atan2(cu * C + su * Q, -(su * C - cu * Q)) / R,
    up: po.y,
  };
};
const beside = (T, az, r, h, fov, base) => {
  const p = plane(T),
    y = p.yaw + 270 + az;
  return at(
    p.x,
    p.y + 5,
    p.z,
    Math.hypot(r, h - 5),
    y + 360 * Math.round((base - y) / 360),
    -Math.atan2(h - 5, r) / R,
    fov,
  );
};

export function make(tuned = TUNED) {
  // ---- 1. The village: station sign, shopping street, crossing, up over the roofs, past the traveller on the beach
  const walk = rail(
    [
      [-22773.7, 11.2, 7158, 1.8, -112, 7.6, 50],
      [-22777.9, 10.95, 7161.6, 5.5, -107, 3, 56],
      [-22785.5, 10.9, 7165, 11, -114, 0, 62],
      [-22792.5, 10.8, 7168.8, 12.1, -141, -1],
      [-22796.8, 10.8, 7176.8, 13.8, -182, -1],
      [-22791.5, 10.3, 7195, 18.2, null, 0],
      [-22784, 9.9, 7212, 17.6, null, 1],
      [-22780, 9.6, 7223, 16, null, 2],
      [-22769.3, 9, 7250, 13.8, null, 3],
      [-22762.8, 8.75, 7268, 12.7, null, 4],
      [-22755.5, 8.5, 7284, 12.7, null, 4],
      [-22748, 8.25, 7301, 14.3, null, 3],
      [-22742.5, 8.2, 7311, 15.4, null, 2],
      [-22731, 8.2, 7328, 16.5, null, 1],
      [-22725.5, 8.4, 7343, 18.2, null, 1],
      [-22721.5, 11, 7362, 22, -176, 0],
      [-22722, 17, 7390, 27.5, -172, -5],
      [-22733, 23, 7430, 34.1, -166, -8],
      [-22749, 25, 7480, 35.2, -168, -10],
      [-22763, 22.3, 7524, 29.7, -180, -10],
      [-22776, 15.2, 7550, 22, -197, -10],
      [-22789, 7.4, 7567, 16.5, -216, -7, 58],
      [-22799, 7.6, 7577, 15.4, -236, -9, 57],
      [-22812, 17, 7578, 26, -249, -18, 55],
      [-22850, 66, 7550, 85, -257, -33, 52],
      [-22945, 200, 7465, 150, -261, -44, 50],
      [-23070, 362, 7357, 120, -262, -48, 50],
    ],
    { D: [8, 480], from: 0.72 },
  );
  const f = new Film(walk(0)),
    LOW = { rho: 1.1 },
    near = (y) => y + 360 * Math.round((f.s.yaw - y) / 360),
    turn = (b) => ({ ...b, yaw: near(b.yaw) });
  const line = (name, T, b, o = {}) => {
    const a = f.s,
      g = (t) => {
        const s = {},
          e = o.ease ? t * t * (3 - 2 * t) : t;
        for (const k in b)
          s[k] =
            a[k] +
            (b[k] - a[k]) * (o.lead && k === 'yaw' ? 1 - (1 - e) ** o.lead : o.lead && k === 'pitch' ? e ** o.lead : e);
        return s;
      };
    g.end = b;
    return f.add(name, T, g, o);
  };
  // Every flight can be built with other settings (q): shift (metres along the street), T, and the options of hop
  let last = 0;
  f.flights = {};
  const flight = (name, build, room) => {
    f.flights[name] = { a: f.s, prev: f.parts[f.parts.length - 1], build, room };
    const r = build(tuned[name] || {});
    f.hop(name, r.T, r.b, r.o);
    return r;
  };
  const go = (name, T, b, o = {}) => {
    b = turn(b);
    flight(name, ({ shift, ...q }) => ({ T: q.T ?? T, b, o: { ...LOW, ...o, ...q } }), null);
    last = 0;
  };
  /** Flies to a street and runs through it. */
  const run = (name, T, p, o = {}) => {
    const L = S[p.l ?? name],
      v0 = last,
      k = f.s.yaw;
    let len = 0;
    for (let i = 1; i < L.length; i++) len += Math.hypot(L[i][0] - L[i - 1][0], L[i][2] - L[i - 1][2]);
    const r = flight(
      'to_' + name,
      ({ shift = 0, cut = 0, ...q }) => {
        const r = street(L, { ...p, a: p.a + shift, b: p.b + shift + cut }),
          d = 360 * Math.round((k - r.start.yaw) / 360),
          g = (t) => {
            const s = r(t);
            return { ...s, yaw: s.yaw + d };
          };
        g.end = g(1);
        return {
          T: q.T ?? T,
          b: g(0),
          r,
          g,
          o: { ...LOW, up: 0.3, down: 0.4, v0, fwd: v0 ? 2 : 0, v1: r.v0, refB: 200, ...o, ...q },
        };
      },
      p.fix ? [0, 0] : [-p.a, len - p.b],
    );
    last = r.r.v1;
    return f.add(name, r.r.T, r.g, { soft: 0.25 });
  };
  f.add('walk', walk.T, walk, { soft: 0.28 });
  // A quarter of a circle around it, until 崖下 shows in the upper corner; then the picture tilts down and slides over the hill, the camera turns to the left and looks back from the right: sea, town and mountains
  line('orbit', 5.9, at(-22300, 8, 7250, 1250, -332, -32, 50), { soft: 0.9 });
  line('corner', 1.1, at(-22230, 8, 7245, 1290, -333.5, -32.3, 50), { soft: 0.9 });
  line('over', 2.7, at(-21250, 5, 7420, 1750, -352, -69, 50), { soft: 0.9 });
  line('slide', 3.3, at(-19700, 20, 7300, 2600, -430, -24, 46), { soft: 0.8, lead: 1.7 });
  line('cliff', 2.4, at(-19560, 20, 7360, 2420, -437, -22.6, 46), { soft: 0.7 });
  // ---- 2. Down into it, the old street, back out along the coast, the vertical city
  run(
    'steps',
    2.7,
    {
      l: 'cliff',
      a: 4,
      b: 82,
      h: 2.7,
      v: [
        [0, 14],
        [40, 17],
        [78, 18],
      ],
      pitch: 1,
    },
    { air: -42 },
  );
  run(
    'pagoda',
    2.5,
    {
      a: 24,
      b: 104,
      h: 2.7,
      v: [
        [0, 15],
        [80, 18],
      ],
      pitch: 1,
    },
    { air: -46 },
  );
  go('out', 3.8, at(-15900, 60, 8800, 2650, 271, -24.5, 45), { air: -30, v0: last, fwd: 2 });
  line('heron', 2.4, at(-15820, 60, 8830, 2450, f.s.yaw - 5, -23.5, 45), { soft: 0.7 });
  run(
    'canyon',
    2.9,
    {
      a: 24,
      b: 112,
      h: 3.9,
      v: [
        [0, 16],
        [88, 19],
      ],
      pitch: 3,
      fov: 66,
    },
    { air: -44, refB: 260 },
  );
  run(
    'neon',
    2.7,
    {
      l: 'wanzai',
      a: 0,
      b: 72,
      h: 3.4,
      v: [
        [0, 17],
        [46, 16.5],
        [72, 4],
      ],
      pitch: 4,
      fov: 66,
    },
    { air: -46, refB: 260 },
  );
  // ---- 3. Straight back until all that has been seen lies there: sea, mountains, one strip of lights. Then the head turns to the right, and there is the city
  go('back', 4.4, at(-16252, 0, 9293, 4835, 261.3, -23.1, 38.2), { air: -26, up: 0.25, down: 0.5 });
  line('coast', 1.7, at(-16290, 0, 9320, 4960, f.s.yaw - 1.2, -23, 38.2), { soft: 0.8 });
  const Y = near(360);
  line('reveal', 5.4, at(0, 0, 2200, 26800, Y, -36.2, 50), { ease: true, soft: 1 });
  line('title', 2.8, at(0, 0, 2200, 26500, Y + 12, -36, 50), { soft: 1 });
  line('round', 7.6, at(-900, 0, 2700, 17000, Y + 100, -32, 50), { soft: 1 });
  // ---- 4. Under the streets: tunnel, platform and escalators of a deep station, along the line to the next one, up and into the main station, and out of it with a train
  const k = (q, x, y, z, ...r) => [...inside(q, x, y, z), ...r],
    U = [
      k(KITA, 0, 13, -340, 129, 152.4, -7),
      k(KITA, 0, 7.6, -240, 121, 152.4, -4),
      k(KITA, 0, 4.9, -140, 81, 152.4, -1.5),
      k(KITA, 0, 4.4, -80, 49, 152.4, 0),
      k(KITA, 0, 4.4, -30, 38, 152.4, 0),
      k(KITA, 0, 4.4, 14, 34, 152.4, 4),
      k(KITA, 0, 5.4, 42, 30, 152.4, 13),
      k(KITA, 0, 13.4, 60, 29, 152.4, 18),
      k(KITA, 0, 21.4, 74, 29, 152.4, 12),
      k(KITA, 0, 27.6, 85, 32, 152.4, 1),
      k(KITA, 0, 29.6, 100, 43, 152.4, -5),
      k(KITA, 0, 34, 118, 78, 152, -9),
      [-2905, 42, 2550, 426, null, -14],
      [-2705, 78, 2950, 952, null, -17],
      [-2445, 86, 3440, 1120, null, -17],
      [-2200, 60, 3795, 851, null, -14],
      [-2030, 26, 3950, 370, null, -13],
      k(TATSU, 0.6, 22, -130, 112, null, -13),
      k(TATSU, 1.4, 12.6, -75, 56, 109.1, -11),
      k(TATSU, 2.3, 9.3, -40, 38, 109.1, -5),
      k(TATSU, 2.5, 8.9, 0, 34, 109.1, -2),
      k(TATSU, 2.3, 11, 28, 38, 109, 0),
      k(TATSU, 1.5, 15.5, 52, 62, 105, 1),
      k(TATSU, -8, 34, 100, 190, null, 0),
      [-1440, 78, 3925, 430, 113, -8],
      [-1080, 118, 3770, 480, 142, -12],
      [-830, 92, 3790, 320, 166, -12],
      [-752, 48, 3925, 210, 177, -9],
      [-747.2, 23, 4085, 106, 180, -3],
      [-746.9, 17.6, 4180, 52, 180, 0],
      [-746.9, 17.4, 4250, 38, 180, 0.5],
      [-746.9, 17.4, 4330, 35, 180, 0.5],
      [-746.9, 17.7, 4400, 34, 180, 0],
      [-745.8, 19.4, 4440, 35, 180, -1.5],
      [-744, 23, 4484, 37, 180, -4],
    ],
    under = rail(
      U.map((q, i) => {
        const d = tuned.under?.[i];
        return d ? [q[0] + d[0], q[1] + d[1], q[2] + d[2], ...q.slice(3)] : q;
      }),
      { D: 12, look: 14, fov: 66 },
    );
  {
    const d = near(under(0).yaw) - under(0).yaw,
      g = (t) => {
        const s = under(t);
        return { ...s, yaw: s.yaw + d };
      };
    g.end = g(1);
    go('dive', 4.2, g(0), { air: -34, up: 0.3, down: 0.45, v1: 110, refB: 500 });
    f.add('under', under.T, g, { soft: 0.22 });
  }
  // ---- 5. Landmarks, one after the other, none for long. Night, dawn, and a take-off into the rising sun
  const see = (name, T, b, T2, d, o) => {
    go('to_' + name, T, b, { rho: 1.15, ...o });
    f.drift(name, T2, d);
  };
  see(
    'skyline',
    2.7,
    at(-1620, 240, 5350, 1000, 236, -9, 48),
    1.7,
    { yaw: 9, zoom: 0.94 },
    { air: -20, v0: 46, fwd: 2, refA: 300 },
  );
  see('tower', 2, at(-2350, 125, 7350, 370, 238, 2, 55), 1.7, { yaw: 17, zoom: 0.95 }, { air: -16 });
  see('castle', 2.3, at(-3600, 34, 3260, 262, 292, -13.5, 50), 1.7, { yaw: 14, zoom: 0.9 }, { air: -30 });
  see('spire', 3.2, at(5450, 330, 1450, 570, 48, 4, 54), 1.7, { yaw: 14, y: 40, pitch: -6 }, { air: -26 });
  see('temple', 2.3, at(3720, 14, -450, 215, 28, -14, 50), 1.7, { yaw: -14, zoom: 0.88 }, { air: -34, refA: 130 });
  see('opera', 2.6, at(2350, 26, 11170, 340, 44, -13, 50), 1.6, { yaw: -14, zoom: 0.92 }, { air: -32 });
  see('ferris', 2.3, at(-4550, 58, 12350, 420, 26, -8, 50), 1.7, { yaw: -15, zoom: 0.92 }, { air: -28 });
  see('bridge', 1.9, at(-5980, 50, 10200, 700, 342, -8, 50), 1.5, { yaw: -12, zoom: 0.95 }, { air: -20 });
  // The aircraft: the camera flies beside it and swings behind it while it leaves the ground
  const T4 = 3033.5,
    TP = 7.8,
    pace = 1.5,
    e = (t) => t * t * (3 - 2 * t),
    pose = (t, base) =>
      beside(T4 + t * TP * pace, -24 + 128 * (0.55 * t + 0.45 * e(t)), 72 + 62 * e(t), 8 + 24 * e(t), 55, base),
    P0 = plane(T4),
    off = (T) => {
      const p = plane(T);
      return [p.x - P0.x, p.y - P0.y, p.z - P0.z];
    };
  {
    const T = 2.8,
      b = pose(0, f.s.yaw);
    go('to_plane', T, b, { air: -26, rho: 1.15, mb: (t) => off(T4 - (1 - t) * T * pace) });
    const g = (t) => pose(t, b.yaw + 60);
    g.end = g(1);
    f.add('plane', TP, g, { soft: 0.3 });
  }
  const P1 = plane(T4 + TP * pace),
    away = (T) => (t) => {
      const p = plane(T4 + TP * pace + t * T);
      return [p.x - P1.x, p.y - P1.y, p.z - P1.z];
    };
  // ---- 6. Streets, one after the other: every quarter has its own houses. Morning to night
  const fast = { rho: 1.15, air: -46 };
  run(
    'resort',
    3,
    {
      a: 6,
      b: 82,
      h: 2.7,
      v: [
        [0, 17],
        [76, 19],
      ],
      pitch: 1,
    },
    { ...fast, ma: away(3), refA: 900 },
  );
  run(
    'hai',
    3,
    {
      fix: true,
      a: 0,
      b: 82,
      h: 2.6,
      v: [
        [0, 16],
        [82, 19],
      ],
      pitch: 1,
    },
    fast,
  );
  run(
    'danchi',
    2.4,
    {
      a: 6,
      b: 82,
      h: 2.6,
      v: [
        [0, 18],
        [76, 19],
      ],
      pitch: 1,
    },
    fast,
  );
  run(
    'kame',
    2.6,
    {
      a: 4,
      b: 84,
      h: 2.5,
      v: [
        [0, 17],
        [80, 19],
      ],
      pitch: 1,
    },
    fast,
  );
  run(
    'arcade',
    2.6,
    {
      fix: true,
      l: 'arc',
      a: 57,
      b: 141,
      h: 2.7,
      v: [
        [0, 17],
        [84, 19],
      ],
      pitch: 2,
    },
    fast,
  );
  run(
    'kura',
    3,
    {
      fix: true,
      l: 'kuraG',
      a: 34,
      b: 114,
      h: 2.1,
      v: [
        [0, 16],
        [80, 18],
      ],
      pitch: 1,
    },
    fast,
  );
  run(
    'onsen',
    3.2,
    {
      l: 'ons',
      a: 56,
      b: 134,
      h: 2.6,
      v: [
        [0, 17],
        [78, 19],
      ],
      pitch: 1,
    },
    fast,
  );
  run(
    'london',
    3.1,
    {
      a: 0,
      b: 80,
      h: 2.7,
      v: [
        [0, 17],
        [80, 19],
      ],
      pitch: 1,
    },
    fast,
  );
  run(
    'cbd',
    2.7,
    {
      a: 0,
      b: 96,
      h: 4.4,
      v: [
        [0, 20],
        [96, 23],
      ],
      pitch: 4,
      fov: 68,
    },
    { ...fast, refB: 260 },
  );
  run(
    'denki',
    2.5,
    {
      a: 0,
      b: 82,
      h: 2.7,
      v: [
        [0, 17],
        [82, 18],
      ],
      pitch: 3,
      fov: 66,
    },
    { ...fast, refB: 230 },
  );
  run(
    'sakaya',
    3,
    {
      a: 6,
      b: 86,
      h: 2.2,
      v: [
        [0, 17],
        [80, 18],
      ],
      pitch: 3,
      fov: 66,
    },
    { ...fast, refB: 230 },
  );
  run(
    'kamon',
    2.8,
    {
      fix: true,
      a: 64,
      b: 162,
      h: 2.9,
      v: [
        [0, 18],
        [98, 19],
      ],
      pitch: 5,
      fov: 68,
    },
    { ...fast, refB: 230 },
  );
  // ---- 7. Up once more, over the river: the numbers
  go('last', 5.2, eye(-3600, 900, -2500, 180, -14, 52, 3700), { air: -20, v0: last, fwd: 2, rho: 1.15, down: 0.6 });
  f.drift('end', 7, { go: 420, yaw: 3 }, { soft: 0.8 });
  // ---- Clock of the day
  const H = [
    ['walk', 0, 5.25],
    ['walk', 3, 5.8],
    ['walk', 7, 7.1],
    ['walk', 14, 8.4],
    ['walk', 22, 9.4],
    ['orbit', 0, 10.2],
    ['over', 0, 11.1],
    ['slide', 0, 11.5],
    ['cliff', 0, 11.9],
    ['steps', 0, 12.4],
    ['pagoda', 0, 13.6],
    ['out', 0, 14],
    ['heron', 0, 16.2],
    ['canyon', 0, 17.35],
    ['to_neon', 0, 17.75],
    ['neon', 0, 19.5],
    ['back', 0, 19.85],
    ['coast', 0, 20.1],
    ['reveal', 0, 20.2],
    ['title', 0, 20.45],
    ['round', 0, 20.6],
    ['dive', 0, 21.3],
    ['under', 0, 21.8],
    ['skyline', 0, 22.9],
    ['tower', 0, 23.2],
    ['castle', 0, 23.7],
    ['spire', 0, 24.6],
    ['to_temple', 0, 24.9],
    ['temple', 0, 28.95],
    ['opera', 0, 29.2],
    ['ferris', 0, 29.36],
    ['bridge', 0, 29.46],
    ['plane', 0, 29.6],
    ['plane', TP, 29.95],
    ['resort', 0, 31.2],
    ['hai', 0, 32.5],
    ['danchi', 0, 33.2],
    ['kame', 0, 34.2],
    ['arcade', 0, 35],
    ['kura', 0, 36.2],
    ['onsen', 0, 37.9],
    ['london', 0, 39.3],
    ['cbd', 0, 41.1],
    ['denki', 0, 42.65],
    ['sakaya', 0, 43.15],
    ['kamon', 0, 44],
    ['last', 0, 44.3],
    ['end', 0, 44.5],
    ['end', 7, 44.65],
  ];
  for (const h of H) f.hour(...h);
  // ---- Clock of the program: 2929 s: two trains in the deep station; 2968 s: a train leaves the main station; 3033.5 s: 33.5 s after the start of the run of the aircraft
  const wk = (i) => under.when(i);
  f.time('dive', 0, 2929 - (f.mark.under + wk(3) - f.mark.dive) * 1.75, 1)
    .time('under', wk(3), 2929, 2.5)
    .time('under', wk(29), 2970.5, 1.1)
    .time('plane', 0, T4, pace)
    .time('plane', TP, T4 + TP * pace, pace)
    .time('resort', 0, T4 + TP * pace + 3.2, 1);
  // ---- What is switched on the way. Everything goes through the program's own interface
  f.on('walk', walk.when(14) + 0.2, 'walk', false)
    .on('to_neon', 0, 'weather', 'rain', 3)
    .on('back', 0.2, 'weather', 'clear', 4)
    .on('reveal', 1.6, 'map', 0.625)
    .on('round', 4.6, 'xray', true)
    .on('under', wk(2) - 0.6, 'panel', false)
    .on('under', wk(24) - 0.2, 'xray', false)
    .on('under', wk(24) + 0.6, 'map', 2.56)
    .on('to_skyline', 0.6, 'map', 1)
    .on('to_resort', 0.4, 'map', 2.56)
    .on('last', 1.2, 'map', 0.625);
  f.under = under;
  f.keys = U;
  return f;
}
if (process.argv[1]?.endsWith('film.mjs')) {
  const f = make(),
    b = f.bake(10);
  console.log(
    'seconds',
    f.t.toFixed(1),
    '| clock at start',
    f.clock(0).toFixed(2),
    '|',
    f.events.map((e) => `${e.t.toFixed(1)} ${e.what} ${e.arg}`).join('; '),
  );
  let s = '';
  for (const p of f.parts) {
    let hi = 0,
      spin = 0;
    const a = Math.round(p.t * 10),
      e = Math.min(b.n - 1, Math.round((p.t + p.T) * 10));
    for (let i = a + 1; i <= e; i++) {
      hi = Math.max(hi, b.y[i]);
      spin = Math.max(spin, Math.abs(b.yaw[i] - b.yaw[i - 1]) * 10);
    }
    s += `${p.name} @${p.t.toFixed(1)} ${p.T.toFixed(1)}s top${Math.round(hi)} spin${Math.round(spin)}  `;
  }
  console.log(s);
  let slow = 9,
    quick = 0;
  for (let i = 1; i < b.n; i++) {
    const r = (b.clock[i] - b.clock[i - 1]) * 10;
    slow = Math.min(slow, r);
    quick = Math.max(quick, r);
  }
  console.log('pace of the clock', slow.toFixed(2), 'to', quick.toFixed(2));
}
