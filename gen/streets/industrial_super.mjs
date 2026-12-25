// Works, estates and workshops, after the Keihin and Chiba coast, Kawasaki and Ota ward. Every superblock is cut into sites; a site is one works with one gate, an industrial estate, a logistics
// park or a quarter of small workshops, chosen by what lies around it: heavy works at the water, halls at the expressway, workshops and green belts towards housing.
// `areas`: { type: 'site', kind, poly }, { type: 'belt', pts, d } and, for later layers, { type: 'pipes' | 'siding', pts } on strips that no lot covers.
import {
  R,
  area,
  polyLen,
  round,
  axis,
  coast,
  rims,
  banks,
  around,
  deep,
  centroid,
  roadHalf,
  gateSide,
  facing,
  siteOf,
  inBelt,
  trim,
  thin,
  sites,
  graded,
  compose,
  rests,
  sea,
} from '../lib/street-industrial_super.mjs';

/** Characters of the districts. cut: size of the first sites, mix: weights of the kinds, belt: green strip towards housing, names: streets people know. */
const D = {
    37: {
      cut: [
        [330, 230],
        [420, 260],
        [280, 210],
      ],
      mix: { logi: 3.2, koba: 0.4, mill: 1.1, estate: 2.8, assembly: 0.7, steel: 0.4 },
      belt: 0,
      names: ['编组站通', '木场仓库通', '贮木场路', '锯木通', '货栈一条'],
    },
    39: {
      cut: [
        [480, 350],
        [400, 300],
        [620, 340],
      ],
      mix: { steel: 3, assembly: 1.6, estate: 1.8, logi: 1.7, chem: 1, tank: 0.6, power: 0.6, koba: 0.12 },
      belt: 28,
      names: ['滨见工业通', '高炉通', '制铁所前通', '发电所通', '轧钢二条', '焦炉路'],
    },
    40: {
      cut: [
        [440, 330],
        [520, 380],
        [360, 300],
      ],
      mix: { chem: 4, tank: 2, steel: 0.4, power: 0.7, estate: 1.4, logi: 1, assembly: 0.5 },
      belt: 32,
      names: ['油津化学通', '精炼所通', '管廊通', '乙烯通', '储罐一条', '石化中央通'],
    },
    62: {
      cut: [
        [320, 240],
        [380, 260],
        [290, 200],
      ],
      mix: { koba: 1.05, mill: 2.5, steel: 1.9, estate: 1.8, scrap: 0.9, logi: 0.8, chem: 0.5 },
      belt: 0,
      names: ['川崎浜本通', '铸物通', '町工场一条', '砖厂路', '堤外通', '螺丝通'],
    },
    79: {
      cut: [
        [400, 300],
        [460, 340],
      ],
      mix: { ship: 3, steel: 1.6, estate: 1.2, scrap: 0.5, logi: 0.7, koba: 0.5 },
      belt: 24,
      names: ['船渠通', '船台路', '钢构通', '锚链通'],
    },
    80: {
      cut: [
        [460, 300],
        [380, 260],
        [520, 320],
      ],
      mix: { estate: 4, logi: 2.4, assembly: 2, power: 0.3, tech: 1.5 },
      belt: 34,
      names: ['工团中央通', '樟树大道', '技术通', '物流环路', '团地北通'],
      green: 1,
    },
  },
  BASE = {
    cut: [
      [400, 300],
      [330, 240],
    ],
    mix: { estate: 3, logi: 2, steel: 1, assembly: 0.6, koba: 0.8 },
    belt: 24,
    names: ['工业通', '工场通'],
  };
/** How the surroundings change the weights: [near the sea, near housing, near an expressway]. */
const PULL = {
  steel: [2.4, 0.15, 0.7],
  chem: [2.6, 0.02, 0.8],
  tank: [3.2, 0.02, 0.8],
  power: [2.6, 0.15, 0.8],
  assembly: [0.6, 0.5, 1.2],
  ship: [5, 0.05, 0.5],
  logi: [0.8, 0.5, 3.2],
  estate: [0.4, 1.4, 1],
  tech: [0.2, 1.4, 1],
  koba: [0.1, 2.4, 0.6],
  mill: [0.7, 1.5, 0.7],
  scrap: [1.2, 0.5, 1],
};
/** Kinds that are cut again: [length, depth] of the blocks, class of the first and the other streets. */
const FINE = {
  estate: [
    [250, 150],
    [220, 165],
    [290, 140],
  ],
  tech: [[240, 170]],
  logi: [
    [330, 215],
    [280, 230],
  ],
  koba: [
    [112, 60],
    [98, 54],
    [126, 64],
  ],
  mill: [
    [260, 160],
    [230, 140],
  ],
};
const near = (m, e) =>
  Object.entries(m).map(([k, w]) => {
    const p = PULL[k] || [1, 1, 1],
      f = (t, v) => 1 + (v - 1) * Math.min(1, t);
    return [k, w * f(e.shore * 3.2, p[0]) * f(e.home * 2.4, p[1]) * f(e.way, p[2])];
  });

export function generate(sb, kit) {
  const { rng } = sb,
    C = D[sb.d.id] || BASE,
    lines = [],
    areas = [];
  if (sb.area < 14000 || thin(sb)) return { lines, noEdge: true };
  const names = rng.shuffle ? rng.shuffle(C.names.slice()) : C.names.slice(),
    ang = axis(sb),
    hw = roadHalf(R.INDUSTRIAL),
    big = sb.area > 9e4;
  const E = rims(sb, {
    belt: big && C.belt && rng.chance(0.85) ? C.belt * rng.f(0.9, 1.15) : 0,
    canal: rng.chance(0.5) ? { cls: R.STREET, sw: 1.5 } : { cls: R.LANE, w: 5.5, sw: 0 },
  });
  lines.push(...E.lines);
  areas.push(...E.areas);
  // the road along the water: 25 to 33 m behind the sea wall (the ground right at the wall is uneven), close to the dike at rivers
  const o = rng.f(25, 33),
    W = coast(sb, (s) => (sea(s) ? o : 3) + hw);
  for (const p of W.lines) lines.push({ cls: R.INDUSTRIAL, pts: p, pr: 41 });
  let S = [];
  const T = rng.pick(C.cut);
  for (const p of banks(sb, W.inner)) {
    if (area(p) < 5000) continue;
    const k = sites(sb, kit, p, T[0] * rng.f(0.92, 1.12), T[1] * rng.f(0.92, 1.12), {
      ang,
      jitter: rng.f(0.12, 0.3),
      cls: () => R.INDUSTRIAL,
    });
    for (const l of k.lines) lines.push({ ...l, pr: l.a > 3e5 ? 20 : 10 });
    S.push(...k.blocks);
  }
  const L = lines.filter((l) => l.cls === R.INDUSTRIAL && l.pr <= 20).sort((a, b) => polyLen(b.pts) - polyLen(a.pts));
  if (sb.area > 25e4)
    L.slice(0, 2).forEach((l, i) => {
      if (polyLen(l.pts) > 260) l.name = names[i];
    });
  if (C.green)
    L.slice(0, 1).forEach((l) => {
      Object.assign(l, {
        cls: R.INDUSTRIAL,
        lf: 1,
        lb: 1,
        med: 3,
        sw: 3.5,
        x: { tree: rng.pick(['camphor', 'zelkova', 'ginkgo']) },
      });
    });
  // what stands on the sites
  const used = {};
  S = S.filter((p) => area(p) > 2500).sort((a, b) => area(b) - area(a));
  for (const p of S) {
    const A = area(p),
      c = centroid(p),
      e = around(sb, c[0], c[1]),
      K = near(C.mix, e).map(([k, w]) => [
        k,
        w *
          Math.pow(0.5, used[k] || 0) *
          (A < 45000 && ['steel', 'chem', 'assembly', 'ship', 'tank'].includes(k) ? 0.15 : 1),
      ]),
      kind = rng.weighted(
        K,
        K.map((q) => q[1]),
      )[0];
    used[kind] = (used[kind] || 0) + 1;
    if (FINE[kind] && A > 30000) {
      const [tu, tv] = rng.pick(FINE[kind]),
        small = kind === 'koba',
        turn = small && rng.chance(0.35) ? Math.PI / 2 : 0,
        f = rng.f(0.94, 1.1),
        k = kit.subdivide(
          sb,
          {
            tu: tu * f,
            tv: tv * f,
            ang: ang + turn,
            regular: 1,
            jitter: small ? 0.1 : 0.16,
            bend: 0,
            cls: (a) =>
              small ? (a > A * 0.45 ? R.STREET : R.LANE) : a > A * 0.6 && !C.green ? R.INDUSTRIAL : R.STREET,
          },
          p,
        );
      let n = 0;
      for (const l of k.lines)
        lines.push({
          ...l,
          pr: small ? 1 : 4,
          ...(l.cls === R.LANE
            ? { w: rng.pick([4.6, 5, 5.5]), sw: 0 }
            : l.cls === R.STREET && !small
              ? {
                  w: C.green ? 7 : 7.5,
                  sw: C.green ? 3 : 2,
                  ...(C.green ? { x: { tree: rng.pick(['zelkova', 'camphor']) } } : {}),
                }
              : {}),
          ...(small && l.cls === R.STREET && !n++ && C.names.length > 3 ? { name: names[2] } : {}),
        });
      if (!small)
        for (const q of k.blocks) {
          const d = deep(q, rng.f(0.35, 0.65));
          if (d && d.L > 135 && d.W > 170 && rng.chance(kind === 'logi' ? 0.25 : 0.4)) {
            const t = Math.min(d.L * 0.62, d.L - 48);
            lines.push({
              cls: R.STREET,
              w: 7.5,
              sw: 1.5,
              pr: 0,
              pts: [d.a, [d.a[0] + d.dir[0] * t, d.a[1] + d.dir[1] * t]],
            });
          }
        }
    }
    areas.push({ type: 'site', kind, poly: round(p), A: Math.round(A), ...(e.home > 0.25 ? { home: 1 } : {}) });
    if ((kind === 'chem' || kind === 'tank' || kind === 'steel') && A > 60000) {
      const d = deep(p, 0.5);
      if (d) {
        const a = d.a,
          u = [d.dir[1], -d.dir[0]],
          h = d.W / 2 - 25,
          q = [
            [a[0] - u[0] * h, a[1] - u[1] * h],
            [a[0] + u[0] * h, a[1] + u[1] * h],
          ];
        areas.push({
          type: kind === 'steel' ? 'siding' : 'pipes',
          pts: round(q.map((v) => [v[0] + d.dir[0] * (hw + 5), v[1] + d.dir[1] * (hw + 5)])),
        });
      }
    }
  }
  const rim = E.lines.filter((l) => l.pr >= 24 && l.pr < 45 && l.cls !== R.PEDESTRIAN),
    all = lines.flatMap((l) => (l.pr > 20 || rim.includes(l) ? [l] : trim(sb, rim, l)));
  return {
    lines: graded(sb, all),
    areas,
    noEdge: true,
    minLen: 24,
    endSnap: 13,
    minDead: 34,
    minBlock: 360,
    minThick: 5.6,
  };
}

// ---------------------------------------------------------------- lots
const office = (r) => ({ w: r.f(34, 52), fl: r.i(3, 5) }),
  park = (r) => ({ w: r.f(30, 40), use: 'carpark', d: 34 }),
  trucks = (r) => ({ w: r.f(70, 105), use: 'trucks' }),
  hall =
    (a, b, fl = 1) =>
    (i, r) => ({ w: r.f(a, b), fl: Array.isArray(fl) ? r.i(fl[0], fl[1]) : fl });
/** First row behind the gate: office block, car park, a shop floor or two. */
const front = (d, ...more) => ({
  d,
  gap: 13,
  side: 9,
  next: (i, r, L) =>
    i === 0
      ? office(r)
      : i === 1 && L > 30
        ? park(r)
        : more.length
          ? more[(i - 2) % more.length](i, r)
          : { w: r.f(48, 90), fl: r.i(1, 3) },
});
const mix = (list) => (i, r) => {
  const k = r.weighted(
    list,
    list.map((q) => q[0]),
  );
  return k[1](i, r);
};
const use =
    (u, a, b, o = {}) =>
    (i, r) => ({ w: r.f(a, b), use: u, ...o }),
  silo = (i, r) => ({ w: r.f(42, 60), zone: 'PORT', tab: 'PORT', fl: 6 }),
  stack = (i, r) => ({ w: r.f(72, 105), fl: 5 }),
  open = (a, b) => (i, r) => ({ w: r.f(a, b), skip: 1 });
const spare = (list) => (r, w, d) => {
  const m = Math.min(w, d),
    M = Math.max(w, d),
    ok = list.filter((k) => k[1] <= m && k[2] <= M);
  if (!ok.length) return null;
  return r.weighted(
    ok,
    ok.map((k) => k[0]),
  )[3](r);
};
const S_ = (u, w, d) => () => ({ use: u, w, d }),
  yard = spare([
    [3, 30, 35, S_('trucks', 118, 88)],
    [2, 20, 20, S_('scrap', 68, 58)],
    [2.5, 35, 40, S_('bulk', 148, 108)],
    [2, 22, 26, () => ({ fl: 1 })],
    [2, 14, 14, S_('carpark', 38, 34)],
    [2.2, 14, 14, () => null],
  ]);

const WORKS = {
  steel(b, yaw, V, r) {
    const D1 = r.f(88, 128);
    return [
      front(38, hall(60, 100, [1, 2])),
      { d: D1, gap: 18, side: 8, next: hall(120, 190, [2, 4]) },
      {
        d: r.f(60, 84),
        gap: 16,
        side: 12,
        next: mix([
          [2, silo],
          [2, stack],
          [2.4, hall(70, 120, [1, 2])],
          [1.2, use('substation', 48, 58)],
        ]),
      },
      { d: D1 * r.f(0.85, 1.1), gap: 18, side: 8, next: hall(110, 180, [1, 3]) },
      {
        d: r.f(70, 104),
        gap: 16,
        side: 14,
        next: mix([
          [4, use('bulk', 90, 148)],
          [1, use('scrap', 55, 68, { d: 58 })],
          [1.6, hall(80, 130, 1)],
        ]),
      },
      { d: 95, gap: 16, side: 10, next: hall(90, 170, [1, 2]) },
    ];
  },
  chem(b, yaw, V, r) {
    const c = mix([
      [4.5, hall(100, 160, [1, 3])],
      [2.6, use('tanks', 100, 150)],
      [1, silo],
      [0.8, stack],
      [0.7, use('substation', 48, 58)],
      [0.5, open(30, 60)],
    ]);
    return [
      front(36, hall(50, 90, [2, 3])),
      { d: r.f(88, 112), gap: 20, side: 16, next: c },
      { d: r.f(80, 100), gap: 20, side: 16, next: c },
      { d: r.f(90, 114), gap: 20, side: 16, next: use('tanks', 110, 156) },
      { d: r.f(85, 105), gap: 20, side: 16, next: c },
    ];
  },
  tank(b, yaw, V, r) {
    const t = mix([
      [5, use('tanks', 105, 156)],
      [1, hall(80, 120, [1, 2])],
      [0.7, open(40, 70)],
    ]);
    return [
      {
        d: 40,
        gap: 14,
        side: 9,
        next: (i, q) =>
          i === 0
            ? office(q)
            : i === 1
              ? use('trucks', 80, 110)(i, q)
              : i === 2
                ? use('substation', 46, 58)(i, q)
                : { w: q.f(60, 100), fl: 1 },
      },
      ...[0, 1, 2, 3].map(() => ({ d: r.f(84, 116), gap: 15, side: 13, next: t })),
    ];
  },
  power(b, yaw, V, r) {
    return [
      front(38, use('substation', 48, 58)),
      {
        d: r.f(95, 118),
        gap: 18,
        side: 14,
        next: mix([
          [2, stack],
          [2, use('waterworks', 110, 148)],
          [1.5, use('tanks', 100, 140)],
          [1, hall(90, 140, [2, 3])],
        ]),
      },
      {
        d: 52,
        gap: 16,
        side: 12,
        next: mix([
          [2, use('substation', 50, 60, { d: 50 })],
          [1.4, hall(60, 100, 2)],
          [1, silo],
        ]),
      },
      {
        d: r.f(90, 108),
        gap: 16,
        side: 14,
        next: mix([
          [3, use('bulk', 110, 148)],
          [2, use('tanks', 110, 150)],
          [0.6, open(50, 90)],
        ]),
      },
      { d: 90, gap: 16, side: 14, next: use('bulk', 100, 148) },
    ];
  },
  assembly(b, yaw, V, r) {
    const cars = (i, q) => ({ w: q.f(110, 180), zone: 'PORT', tab: 'PORT', fl: 1 });
    return [
      {
        d: 46,
        gap: 14,
        side: 10,
        next: (i, q) =>
          i === 0
            ? { w: q.f(46, 62), fl: 5 }
            : i === 1
              ? park(q)
              : i === 2 && q.chance(0.6)
                ? { w: q.f(80, 110), use: 'sports' }
                : trucks(q),
      },
      { d: r.f(130, 148), gap: 16, side: 4, next: hall(170, 200, [1, 2]) },
      {
        d: r.f(60, 80),
        gap: 15,
        side: 9,
        next: mix([
          [2, hall(80, 130, [1, 2])],
          [1, cars],
          [0.6, use('substation', 48, 58, { d: 48 })],
        ]),
      },
      { d: r.f(100, 145), gap: 16, side: 5, next: hall(150, 200, 1) },
      { d: 100, gap: 14, side: 8, next: cars },
    ];
  },
  ship(b, yaw, V, r) {
    const dock = (i, q) => ({ w: q.f(100, 158), zone: 'PORT', tab: 'PORT', fl: q.i(1, 3) });
    return [
      front(38, hall(60, 90, [2, 4])),
      { d: r.f(90, 118), gap: 18, side: 9, next: hall(110, 190, [1, 3]) },
      {
        d: r.f(60, 90),
        gap: 18,
        side: 13,
        next: mix([
          [2, use('scrap', 55, 68, { d: 58 })],
          [2.4, use('bulk', 90, 140)],
          [2, hall(70, 110, 1)],
        ]),
      },
      { d: r.f(95, 118), gap: 18, side: 20, next: dock },
      { d: 100, gap: 18, side: 20, next: dock },
    ];
  },
  logi(b, yaw, V, r) {
    const p = (i, q) => ({
        w: q.f(80, 170),
        ...(q.chance(0.55) ? { zone: 'PORT', tab: 'PORT' } : {}),
        fl: q.chance(0.45) ? q.i(3, 5) : 1,
      }),
      w = r.f(28, 38);
    return [
      { d: r.f(66, 86), gap: 13, side: 14, next: (i, q) => (i === 1 && q.chance(0.5) ? trucks(q) : p(i, q)) },
      { d: r.f(62, 92), gap: w, side: 14, next: p },
      { d: r.f(62, 92), gap: 13, side: 14, next: p },
      { d: 70, gap: w, side: 14, next: p },
    ];
  },
};
/** Lots along the streets of an estate, a verge in front of them; yards in the middle. */
function estate(b, { w = [42, 96], d = [44, 78], green = 0, fl = [1, 3], tech = 0 } = {}) {
  const { rng } = b,
    S = b.sides.filter((s) => s.open && s.L > 30).sort((p, q) => q.weight - p.weight),
    inset = green ? 7 : 1.5;
  if (green) b.kind = rng.chance(0.5) ? 4 : b.kind;
  for (const s of S) {
    const wf = rng.f(0.85, 1.2);
    b.row(
      s,
      (k, r) => ({ w: r.f(w[0], w[1]) * wf * (r.chance(0.18) ? 1.8 : 1), d: r.f(d[0], d[1]) }),
      { w: 26, d: 28 },
      {
        dmax: 120,
        gap: [2, green ? 14 : 6],
        inset,
        skip: 0.03,
        on: (k, i) =>
          tech && rng.chance(tech)
            ? { zone: 'TECH', tab: 'TECH', fixed: 1 }
            : { zone: b.zone, tab: b.zone, fixed: 1, ...(rng.chance(0.75) ? { fl: rng.i(fl[0], fl[1]) } : {}) },
      },
    );
  }
  rests(
    b,
    green
      ? spare([
          [2, 30, 35, S_('trucks', 110, 80)],
          [1, 30, 40, S_('sports', 110, 80)],
          [2, 24, 26, () => ({ fl: 1 })],
          [2, 14, 14, S_('carpark', 38, 34)],
          [1, 14, 14, () => null],
        ])
      : yard,
    { min: 14, count: 5, off: 3 },
  );
  return true;
}
/** Workshops and houses side by side, as in Ota ward. */
function koba(b, poor) {
  const { rng } = b,
    S = b.sides.filter((s) => s.open && s.L > 10).sort((p, q) => q.weight - p.weight),
    low = rng.f(0.14, 0.36),
    H = rng.chance(0.5) ? 'RES_LOW' : 'OLDTOWN';
  if (b.area > 2600 && rng.chance(0.28))
    b.whole({ w: [26, 58], d: [24, 52], zone: b.zone, tab: b.zone, fl: rng.i(2, 4) });
  for (const s of S)
    b.row(
      s,
      (k, r) => {
        const h = r.chance(low);
        return h
          ? { w: r.f(8, 11.5), d: r.f(12, 19), h: 1 }
          : { w: r.chance(0.2) ? r.f(24, 38) : r.f(10, 21), d: r.f(16, 27) };
      },
      { w: 8, d: 11 },
      {
        dmax: 30,
        gap: [0.3, 1.4],
        inset: 0.8,
        skip: 0.02,
        on: (k) =>
          k.h
            ? { zone: H, tab: H }
            : rng.chance(poor ? 0.07 : 0.025)
              ? { use: 'vacant' }
              : rng.chance(0.05)
                ? { use: 'carpark' }
                : { zone: b.zone, tab: b.zone, fl: rng.i(2, 3) },
      },
    );
  rests(
    b,
    (r, w, d) =>
      Math.min(w, d) < 14 ? null : r.chance(0.5) ? { use: 'carpark', w: 36, d: 32 } : { fl: 1, w: 60, d: 60 },
    { min: 12, count: 3, off: 1.5 },
  );
  return true;
}
/** Old works: a brick mill or two, sheds of all sizes, workshops towards the lane, scrap and empty plots. */
function mill(b, poor) {
  const { rng } = b,
    g = gateSide(b);
  if (!g) return false;
  const yaw = facing(b, g);
  if (b.thick > 55)
    compose(
      b,
      yaw,
      [
        {
          d: rng.f(40, 58),
          gap: 11,
          side: 9,
          next: (i, r) =>
            i === (b.k & 1)
              ? { w: r.f(80, 128), fl: r.i(4, 5) }
              : r.chance(0.35)
                ? { w: r.f(30, 60), fl: r.i(3, 5) }
                : { w: r.f(30, 75), fl: r.i(1, 2) },
        },
        {
          d: rng.f(42, 66),
          gap: 11,
          side: 9,
          next: mix([
            [2, hall(50, 110, [1, 2])],
            [1.4, (i, r) => ({ w: r.f(70, 125), fl: r.i(4, 5) })],
            [poor ? 1.4 : 0.6, use('scrap', 40, 68, { d: 58 })],
            [0.6, open(24, 40)],
          ]),
        },
        { d: 58, gap: 11, side: 8, next: hall(45, 100, [1, 3]) },
      ],
      { margin: 3, aves: [{ at: rng.f(0.3, 0.7), w: 11 }] },
    );
  for (const s of b.sides)
    if (s.open && s.L > 20)
      b.row(
        s,
        (k, r) => ({ w: r.f(12, 30), d: r.f(15, 26) }),
        { w: 10, d: 13 },
        {
          dmax: 32,
          gap: [0.6, 2],
          skip: 0.08,
          on: () =>
            rng.chance(poor ? 0.14 : 0.06) ? { use: 'vacant' } : { zone: b.zone, tab: b.zone, fl: rng.i(2, 3) },
        },
      );
  rests(b, yard, { min: 18, count: 4, off: 3 });
  return true;
}

export function layoutBlock(b) {
  if (b.use === 1 || b.mode !== 0 || b.area < 1500 || b.thick < 12) return false;
  if (inBelt(b)) {
    b.use = 1;
    b.kind = 7;
    return true;
  }
  const c = D[b.dist] || BASE,
    { rng } = b,
    poor = b.dist === 62 || b.int < 0.34,
    st = siteOf(b),
    kind = st?.kind || (b.area < 9000 ? 'koba' : 'estate');
  b.kind = 2;
  if (kind === 'koba' && b.area < 16000 && b.thick < 75) return koba(b, poor);
  if (b.area < 6500 || b.thick < 36)
    return b.area < 5000 && !c.green ? koba(b, poor) : estate(b, { w: [26, 58], d: [28, 50], green: c.green });
  if (kind === 'mill' || kind === 'koba') return mill(b, poor);
  if (kind === 'scrap') {
    for (let i = 0; i < 1 + b.area / 9000; i++)
      b.special('scrap', [20, 70, 20, 60], { w: rng.f(40, 68), d2: rng.f(36, 58), fixed: 1 });
    return mill(b, true);
  }
  if (kind === 'estate' || kind === 'tech' || !WORKS[kind] || b.thick < 62)
    return estate(b, {
      green: c.green,
      tech: kind === 'tech' ? 0.55 : 0,
      w: b.area > 60000 ? [60, 130] : rng.chance(0.4) ? [30, 64] : [42, 96],
      d: b.thick > 110 ? [58, 100] : [44, 78],
    });
  const g = gateSide(b);
  if (!g) return false;
  const yaw = facing(b, g),
    rows = WORKS[kind](b, yaw, b.thick, rng),
    wide = Math.sqrt(b.area) > 330;
  if (c.green && rng.chance(0.6)) b.kind = 4;
  compose(b, yaw, rows, {
    margin: c.green ? 11 : rng.f(5, 9),
    aves:
      wide && rng.chance(0.7)
        ? [
            { at: rng.f(0.28, 0.4), w: 15 },
            { at: rng.f(0.62, 0.74), w: 12 },
          ]
        : [{ at: rng.f(0.34, 0.66), w: 15 }],
  });
  rests(
    b,
    kind === 'logi'
      ? spare([
          [3, 30, 35, S_('trucks', 118, 88)],
          [2, 24, 26, () => ({ fl: 1 })],
          [1, 14, 14, S_('carpark', 38, 34)],
          [1, 14, 14, () => null],
        ])
      : yard,
    { count: 6 },
  );
  return true;
}
