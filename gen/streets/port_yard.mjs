// Container port and warehouse land, after Oi, Aomi and Rotterdam. From the water: 60 to 70 m of quay without buildings, the quay road, container blocks parallel to the quay, the through road of the port,
// gates, lorry parks, sheds. Behind the coast: streets of warehouses, empty box depots, silos and heaps at the canals. Few and wide roads.
// `areas`: { type: 'site', kind, poly, yaw? (facing the quay) }, { type: 'quay', pts } = line of the quay roads for cranes and later layers.
import {
  R,
  area,
  polyLen,
  round,
  axis,
  shoreAxis,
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
  cell,
  compose,
  rests,
  sea,
  closestOnLine,
} from '../lib/street-industrial_super.mjs';

const D = {
  38: {
    cut: [
      [460, 290],
      [370, 260],
      [420, 330],
      [340, 230],
    ],
    quay: { yard: 6, cars: 0.5, bulk: 0.5, reefer: 0.6 },
    land: { sheds: 3, logi: 2.4, empties: 1.8, reefer: 1.2, trucks: 1, bulk: 0.7, office: 0.6, cars: 0.5 },
    names: ['东浜埠头通', '港湾中央通', '集装箱通', '岸壁一条', '仓库街通', '税关前通', '冷藏库通'],
  },
  84: {
    cut: [
      [420, 280],
      [360, 240],
    ],
    quay: { bulk: 4, cars: 3.4, yard: 0.6 },
    land: { cars: 2.4, sheds: 1.6, logi: 1.4, bulk: 1.4, trucks: 0.8, empties: 0.6, office: 0.5 },
    names: ['辰滨矿石通', '自动车埠头通', '辰滨中央通', '岸壁通'],
  },
};
const FOUR = { cls: R.INDUSTRIAL, lf: 2, lb: 2, sw: 2.5 };

export function generate(sb, kit) {
  const { rng } = sb,
    C = D[sb.d.id] || D[38],
    lines = [],
    areas = [];
  if (sb.area < 16000 || thin(sb)) return { lines, noEdge: true };
  const names = rng.shuffle ? rng.shuffle(C.names.slice()) : C.names.slice(),
    hw = roadHalf(R.INDUSTRIAL),
    sa = sb.sides.some((s) => s.t === 'water' && sea(s)) ? shoreAxis(sb) : null,
    ang = sa === null ? axis(sb) : sa;
  const E = rims(sb, {
    belt: rng.chance(0.4) ? 24 : 0,
    canal: rng.chance(0.55) ? { cls: R.STREET, w: 7, sw: 1.5 } : { cls: R.INDUSTRIAL },
  });
  lines.push(...E.lines);
  areas.push(...E.areas);
  const o = rng.f(60, 68),
    W = coast(sb, (s) => (sea(s) ? o : 4) + hw, 9000),
    Q = W.lines.map((p) => p);
  for (const p of Q) {
    lines.push({ cls: R.INDUSTRIAL, w: 12, sw: 1.5, pts: p, pr: 44, ...(polyLen(p) > 350 ? { name: names[0] } : {}) });
    areas.push({ type: 'quay', pts: round(p) });
  }
  const S = [],
    quayed = (p) => {
      let L = 0;
      const q = [...p, p[0]];
      for (let i = 1; i < q.length; i++) {
        const a = q[i - 1],
          b = q[i],
          m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        for (const l of Q)
          if (closestOnLine(l, m[0], m[1]).d < 9) {
            L += Math.hypot(b[0] - a[0], b[1] - a[1]);
            break;
          }
      }
      return L > 110;
    };
  const T = rng.pick(C.cut);
  let main = 0;
  for (const p of banks(sb, W.inner)) {
    if (area(p) < 5000) continue;
    const at = sa !== null,
      k = sites(
        sb,
        kit,
        p,
        at ? rng.f(500, 620) : T[0] * rng.f(0.92, 1.12),
        at ? rng.f(290, 350) : T[1] * rng.f(0.92, 1.12),
        { ang, jitter: rng.f(0.1, 0.26), cls: () => R.INDUSTRIAL },
      );
    k.lines.sort((a, b) => polyLen(b.pts) - polyLen(a.pts));
    for (const l of k.lines) {
      const m = sb.area > 38e4 && polyLen(l.pts) > 480 && main < 1;
      if (m) main++;
      lines.push({
        ...l,
        ...(m ? { ...FOUR, name: names[1] } : { w: rng.chance(0.5) ? 11 : 12, sw: 1.5 }),
        pr: m ? 25 : l.a > 2.5e5 ? 20 : 10,
      });
    }
    S.push(...k.blocks);
  }
  if (!main && sb.area > 25e4) {
    const l = lines.filter((q) => q.pr <= 20).sort((a, b) => polyLen(b.pts) - polyLen(a.pts))[0];
    if (l && polyLen(l.pts) > 300) l.name = names[2];
  }
  const used = {};
  let ferry = Q.length && sb.area > 45e4 && rng.chance(0.6) ? 1 : 0;
  for (const p of S.filter((q) => area(q) > 2500).sort((a, b) => area(b) - area(a))) {
    const A = area(p),
      c = centroid(p),
      e = around(sb, c[0], c[1]),
      wet = Q.length && quayed(p);
    let kind, yaw;
    if (wet && ferry && A < 60000) {
      ferry = 0;
      kind = 'ferry';
    } else {
      const M = Object.entries(wet ? C.quay : C.land).map(([k, w]) => [
        k,
        w *
          Math.pow(0.55, used[k] && !wet ? used[k] : 0) *
          (k === 'logi' && e.way ? 2.4 : 1) *
          (e.home > 0.2 && ['bulk', 'empties', 'yard'].includes(k) ? 0.15 : 1) *
          (k === 'office' && A > 60000 ? 0.3 : 1) *
          (k === 'logi' && A < 30000 ? 0.2 : 1),
      ]);
      kind = rng.weighted(
        M,
        M.map((q) => q[1]),
      )[0];
    }
    used[kind] = (used[kind] || 0) + 1;
    if (wet) {
      let b = null;
      for (const l of Q) {
        const q = closestOnLine(l, c[0], c[1]);
        if (!b || q.d < b.d) b = { d: q.d, x: q.x, z: q.z };
      }
      if (b?.x !== undefined && b.d > 1) yaw = Math.atan2(b.x - c[0], b.z - c[1]);
      const base = Math.PI / 2 - ang;
      if (yaw !== undefined) {
        yaw = -ang + Math.round((yaw + ang) / (Math.PI / 2)) * (Math.PI / 2);
      }
      void base;
    }
    if (!wet && A > 105000 && (kind === 'sheds' || kind === 'logi' || kind === 'trucks' || kind === 'office')) {
      const k = kit.subdivide(
        sb,
        { tu: rng.f(290, 370), tv: rng.f(190, 240), ang, regular: 1, jitter: 0.16, bend: 0, cls: () => R.INDUSTRIAL },
        p,
      );
      for (const l of k.lines) lines.push({ ...l, w: 11, sw: 1.5, pr: 4 });
    } else if (!wet && A > 50000 && rng.chance(0.22)) {
      const d = deep(p, rng.f(0.35, 0.65));
      if (d && d.L > 170)
        lines.push({
          cls: R.INDUSTRIAL,
          w: 11,
          sw: 1.5,
          pr: 0,
          pts: [d.a, [d.a[0] + d.dir[0] * d.L * 0.55, d.a[1] + d.dir[1] * d.L * 0.55]],
        });
    }
    areas.push({
      type: 'site',
      kind,
      poly: round(p),
      A: Math.round(A),
      ...(yaw !== undefined ? { yaw: Math.round(yaw * 1e4) / 1e4 } : {}),
    });
  }
  const rim = E.lines.filter((l) => l.pr >= 24 && l.pr < 45 && l.cls !== R.PEDESTRIAN),
    all = lines.flatMap((l) => (l.pr > 25 || rim.includes(l) ? [l] : trim(sb, rim, l)));
  return {
    lines: graded(sb, all),
    areas,
    noEdge: true,
    minLen: 26,
    endSnap: 14,
    minDead: 45,
    minBlock: 400,
    minThick: 5.6,
  };
}

// ---------------------------------------------------------------- lots
const mix = (list) => (i, r) => {
    const k = r.weighted(
      list,
      list.map((q) => q[0]),
    );
    return k[1](i, r);
  },
  use =
    (u, a, b, o = {}) =>
    (i, r) => ({ w: r.f(a, b), use: u, ...o }),
  port =
    (a, b, f0 = 1, f1 = f0) =>
    (i, r) => ({ w: r.f(a, b), fl: r.i(f0, f1) }),
  open = (a, b) => (i, r) => ({ w: r.f(a, b), skip: 1 }),
  park = (r) => ({ w: r.f(30, 40), use: 'carpark', d: 34 });
const spare = (list) => (r, w, d) => {
    const m = Math.min(w, d),
      M = Math.max(w, d),
      ok = list.filter((k) => k[1] <= m && k[2] <= M);
    return ok.length
      ? r.weighted(
          ok,
          ok.map((k) => k[0]),
        )[3](r)
      : null;
  },
  S_ = (use, w, d) => () => ({ use, w, d });
const yard = spare([
  [3, 36, 50, S_('containers', 198, 60)],
  [2.4, 31, 36, S_('trucks', 118, 88)],
  [1.5, 36, 41, S_('bulk', 148, 108)],
  [1, 21, 21, S_('scrap', 66, 56)],
  [1.6, 36, 41, () => ({ fl: 1 })],
  [1, 14, 14, S_('carpark', 38, 34)],
  [2, 14, 14, () => null],
]);
/** Office block, car park, lorry gate: the front of every terminal. */
const front = (d, r) => ({
  d,
  gap: 18,
  side: 11,
  next: (i, q) =>
    i === 0
      ? { w: q.f(46, 70), fl: q.i(4, 7) }
      : i === 1
        ? park(q)
        : i === 2
          ? { w: q.f(80, 118), use: 'trucks' }
          : i === 3 && q.chance(0.5)
            ? { w: q.f(42, 56), use: 'substation', d: 46 }
            : mix([
                [2, port(60, 120, 1, 2)],
                [1, use('trucks', 70, 110)],
                [0.6, open(30, 60)],
              ])(i, q),
});
const SITES = {
  yard(b, r, V) {
    const n = Math.max(1, Math.floor((V - 60) / 68)),
      d = () => r.f(38, 58),
      rows = [];
    for (let i = 0; i < n; i++)
      rows.push({
        d: d(),
        gap: r.f(17, 23),
        side: 22,
        max: 62,
        next: (k, q) => (q.chance(0.06) ? { w: q.f(40, 80), skip: 1 } : { w: q.f(130, 198), use: 'containers' }),
      });
    rows.push({ ...front(48, r), gap: 14 });
    return rows;
  },
  sheds(b, r, V) {
    const w = r.f(26, 36),
      s = r.f(100, 150),
      a = r.f(38, 50),
      row = (g) => ({
        d: a,
        gap: g,
        side: 13,
        max: 64,
        next: (i, q) =>
          q.chance(0.08) ? { w: 80, use: 'trucks' } : { w: s * q.f(0.86, 1.14), fl: q.chance(0.8) ? 1 : 4 },
      });
    return [row(w), row(10), row(w), row(10), row(w), row(10)];
  },
  logi(b, r, V) {
    return [
      {
        d: r.f(78, 118),
        gap: 28,
        side: 18,
        next: mix([
          [4, port(100, 190, 3, 6)],
          [1, use('trucks', 80, 118)],
        ]),
      },
      {
        d: r.f(70, 100),
        gap: 26,
        side: 18,
        next: mix([
          [2, port(100, 180, 1, 3)],
          [1.6, port(90, 150, 4, 6)],
        ]),
      },
      { d: r.f(70, 110), gap: 18, side: 16, next: port(110, 190, 3, 6) },
    ];
  },
  empties(b, r, V) {
    return [
      front(44, r),
      ...Array.from({ length: 5 }, () => ({
        d: r.f(48, 92),
        gap: r.f(16, 22),
        side: 18,
        max: 118,
        next: mix([
          [5, use('containers', 90, 180)],
          [1, port(60, 120, 1)],
          [0.5, open(40, 70)],
        ]),
      })),
    ];
  },
  reefer(b, r, V) {
    return [
      { d: r.f(64, 100), gap: 24, side: 15, next: port(70, 150, 3, 5) },
      {
        d: r.f(50, 80),
        gap: 16,
        side: 13,
        next: mix([
          [2, port(80, 140, 1, 4)],
          [1, use('trucks', 80, 116)],
          [0.7, use('containers', 80, 140)],
        ]),
      },
      { d: r.f(66, 100), gap: 20, side: 15, next: port(70, 160, 2, 5) },
    ];
  },
  trucks(b, r, V) {
    return [
      front(46, r),
      { d: r.f(64, 88), gap: 14, side: 11, max: 90, next: use('trucks', 86, 118) },
      {
        d: r.f(50, 72),
        gap: 14,
        side: 11,
        max: 90,
        next: mix([
          [2, use('trucks', 80, 118)],
          [1.5, port(70, 130, 1)],
        ]),
      },
      {
        d: 76,
        gap: 14,
        side: 11,
        max: 90,
        next: mix([
          [2, use('trucks', 80, 118)],
          [1, port(80, 130, 1)],
          [0.6, use('scrap', 50, 66, { d: 56 })],
        ]),
      },
    ];
  },
  bulk(b, r, V) {
    const k = mix([
      [4.5, use('bulk', 100, 148)],
      [1.6, port(60, 120, 6)],
      [0.9, use('tanks', 90, 140)],
      [0.8, port(80, 130, 1)],
    ]);
    return [
      ...(V > 190 ? [{ d: r.f(88, 108), gap: 20, side: 16, max: 109, next: k }] : []),
      { d: r.f(84, 108), gap: 20, side: 16, max: 109, next: k },
      { ...front(46, r), gap: 14 },
    ];
  },
  cars(b, r, V) {
    const c = mix([
      [5, port(130, 198, 1, 1)],
      [1, port(100, 160, 4, 5)],
    ]);
    return [
      { d: r.f(90, 118), gap: 13, side: 13, max: 119, next: c },
      { d: r.f(80, 118), gap: 13, side: 13, max: 119, next: c },
      front(44, r),
      { d: 90, gap: 13, side: 13, max: 119, next: c },
    ];
  },
  office(b, r, V) {
    return [
      { d: r.f(48, 70), gap: 16, side: 16, next: (i, q) => (i === 1 ? park(q) : { w: q.f(46, 100), fl: q.i(5, 8) }) },
      {
        d: r.f(50, 76),
        gap: 14,
        side: 14,
        next: mix([
          [2, port(60, 120, 2, 5)],
          [1.2, use('trucks', 80, 110)],
          [0.5, use('sports', 80, 120)],
        ]),
      },
      { d: 70, gap: 14, side: 14, next: port(70, 140, 1, 3) },
    ];
  },
  ferry(b, r, V) {
    return [
      {
        d: r.f(50, 72),
        gap: 24,
        side: 20,
        next: (i, q) =>
          i === 0
            ? { w: q.f(95, 120), fl: 4 }
            : i === 1
              ? { w: q.f(60, 100), use: 'trucks' }
              : { w: q.f(80, 120), fl: 3 },
      },
      { d: 36, gap: 8, side: 9, max: 35, next: (i, q) => ({ w: 39, use: 'carpark' }) },
      {
        d: 70,
        gap: 14,
        side: 14,
        next: mix([
          [1, use('trucks', 80, 118)],
          [1, port(60, 110, 2, 4)],
        ]),
      },
    ];
  },
};
export function layoutBlock(b) {
  if (b.use === 1 || b.mode !== 0 || b.area < 1800 || b.thick < 14) return false;
  if (inBelt(b)) {
    b.use = 1;
    b.kind = 7;
    return true;
  }
  b.kind = 2;
  // the quay itself: a block between the quay road and the water stays free for cranes, rails and hatch covers
  if (
    b.sides.some((s) => s.kind === 'water' && s.L > 60) &&
    b.thick < 95 &&
    b.areas.some(
      (a) => a.type === 'quay' && b.sides.some((s) => s.open && closestOnLine(a.pts, ...b.at(s, s.L / 2)).d < 14),
    )
  )
    return true;
  const { rng } = b,
    st = siteOf(b),
    kind = SITES[st?.kind] ? st.kind : 'sheds',
    g = gateSide(b);
  if (!g || b.thick < 44) return false;
  const yaw = st?.yaw ?? facing(b, g),
    V = b.poly.reduce(
      (m, p) => {
        const v = p[0] * Math.sin(yaw) + p[1] * Math.cos(yaw);
        return [Math.min(m[0], v), Math.max(m[1], v)];
      },
      [1e9, -1e9],
    ),
    depth = V[1] - V[0],
    wide = b.area / depth > 380;
  const n = compose(b, yaw, SITES[kind](b, rng, depth), {
    margin: rng.f(4, 8),
    stretch: [0.82, 1.16],
    aves:
      kind === 'yard'
        ? [{ at: rng.f(0.42, 0.58), w: 24 }]
        : wide
          ? [
              { at: rng.f(0.3, 0.4), w: 18 },
              { at: rng.f(0.62, 0.72), w: 16 },
            ]
          : [{ at: rng.f(0.38, 0.62), w: 17 }],
  });
  if (!n) return false;
  rests(b, yard, { count: 6, off: 6, max: 190 });
  return true;
}
void cell;
