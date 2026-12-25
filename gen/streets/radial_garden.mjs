// Garden suburbs (models Den-en-chofu, Letchworth, Welwyn, Hampstead Garden Suburb). One figure per district in world coordinates, the same from every superblock:
//   田园台  station square with a round green (124 m across), eight ginkgo streets as rays, further rays between them from the fourth ring on, closed rings 56 to 62 m apart
//   藤见台  large oval green in the middle, a parkway through it as axis, six sectors with crescents; the crescents of neighbouring sectors are shifted by half a block, so no ring closes: long bows and T junctions
// Outside the figure the engine of the planned suburbs goes on with the same centre and fades into ordinary garden streets.
import { ROADS as R } from '../../core/constants.js';
import { quarter, K, Segs, Pts, STREET, LANE, PATH, TAU, r1, clamp } from '../lib/street-suburb_loop.mjs';
import { simple, reachable, clean } from './suburb_loop.mjs';
import { hash01 } from '../../core/rng.js';
export { layoutBlock } from '../lib/street-suburb_loop-lots.mjs';
const { HA, area, polyLen, resample, inPoly, bbox } = K;

const FIG = {
  22: {
    c: [-12443, 5960],
    turn: -0.28,
    sx: 1,
    sz: 1,
    rays: 8,
    first: 62,
    rings: [118, 176, 236, 297, 359, 421, 483, 545, 607, 669, 731],
    more: 236,
    tree: 'ginkgo',
    side: 'sakura',
    names: [
      '银杏一番通',
      '银杏二番通',
      '银杏三番通',
      '银杏四番通',
      '银杏五番通',
      '银杏六番通',
      '银杏七番通',
      '银杏八番通',
    ],
    ring: ['内环通', '中环通', '外环通'],
    plan: { arc: 0.5, oval: 0.4, loop: 0.1 },
    main: ['田园通', '多摩川台通'],
    green: '宝来绿道',
  },
  94: {
    c: [16785, 612],
    turn: -0.175,
    sx: 1.24,
    sz: 0.94,
    rays: 6,
    first: 70,
    rings: [126, 182, 238, 294, 350, 406, 462, 518, 574, 630, 686],
    shift: 28,
    more: 350,
    axis: 1,
    tree: 'sakura',
    side: 'zelkova',
    names: ['藤见大道', '藤波通', '紫藤坂通', '藤见大道', '花园通', '果树园通'],
    ring: ['内新月街', '大新月街', '外新月街'],
    plan: { oval: 0.55, arc: 0.37, loop: 0.08 },
    main: ['藤棚通', '蔷薇园通'],
    green: '藤见绿道',
  },
};
const cache = new Map();
/** Streets of the figure as long lines, once per worker. */
function figure(id) {
  let f = cache.get(id);
  if (f) return f;
  const D = FIG[id],
    ct = Math.cos(D.turn),
    st = Math.sin(D.turn),
    at = (r, a) => {
      const u = Math.cos(a) * r * D.sx,
        v = Math.sin(a) * r * D.sz;
      return [D.c[0] + u * ct - v * st, D.c[1] + u * st + v * ct];
    },
    L = [],
    n = D.rays,
    out = D.rings[D.rings.length - 1] + (D.shift ? 66 : 0),
    bow = (r, a0, a1) => {
      const m = Math.max(3, Math.ceil(((a1 - a0) * r) / 9));
      return Array.from({ length: m + 1 }, (_, i) => at(r, a0 + ((a1 - a0) * i) / m));
    },
    step = TAU / n,
    ray = (a, r0, r1) => {
      const m = Math.max(2, Math.ceil((r1 - r0) / 13));
      return Array.from({ length: m + 1 }, (_, i) => at(r0 + ((r1 - r0) * i) / m, a));
    };
  L.push(
    {
      ...STREET({ w: 7, sw: 3, pr: 34, x: { tree: D.tree } }),
      pts: bow(D.first, 0, TAU),
      name: D.axis ? '藤见环形广场' : '站前喷泉广场',
    },
    { ...STREET({ w: 6, sw: 2, pr: 30, x: { tree: D.side } }), pts: bow(out, 0, TAU), name: D.ring[2] },
  );
  for (let i = 0; i < n; i++) {
    const a = i * step,
      ax = D.axis && i % 3 === 0;
    L.push({
      ...(ax
        ? { cls: R.COLLECTOR, w: 14, med: 6, sw: 3.5, pr: 36, x: { tree: D.tree } }
        : STREET({ w: i % 2 ? 6 : 7, sw: 3, pr: 33, x: { tree: D.tree } })),
      pts: ray(a, D.first - 1, out + 1),
      name: D.names[i],
    });
    if (D.more)
      L.push({
        ...STREET({ w: 5.5, sw: 1.5, pr: 22, x: { tree: D.side } }),
        pts: ray(a + step / 2, D.more - 1, out + 1),
      });
  }
  // rings or crescents, and short cross lanes that never meet those of the next ring
  for (let i = 0; i < n; i++) {
    const a0 = i * step,
      a1 = a0 + step,
      sh = D.shift && i % 2 ? D.shift : 0,
      S = [D.first, ...D.rings.map((r) => r + sh), out],
      rs = S.filter((r, k) => k === 0 || k === S.length - 1 || out - r > 40);
    for (let k = 1; k < rs.length; k++) {
      const r = rs[k];
      if (k < rs.length - 1)
        L.push({
          ...(k % 3 === 1
            ? LANE({ w: 5.6, sw: 1.2, pr: 18, x: { tree: D.side } })
            : LANE({ w: k % 2 ? 4.3 : 5.2, ...(k % 2 ? { lf: 1, lb: 0 } : {}), pr: 16 })),
          pts: k % 4 === 3 ? bow(r, a0, a1).reverse() : bow(r, a0, a1),
          name: k === 1 ? D.ring[0] : k === 4 ? D.ring[1] : undefined,
        });
      const m0 = (rs[k - 1] + r) / 2,
        parts = D.more && rs[k - 1] >= D.more - 1 ? 2 : 1,
        w = step / parts,
        len = w * m0 * (D.sx + D.sz) * 0.5,
        c = Math.floor(len / 140);
      for (let p = 0; p < parts; p++)
        for (let q = 1; q <= c; q++) {
          const t = (q + (k % 2 ? 0.16 : -0.16) + (hash01(id, i, k, q) - 0.5) * 0.1) / (c + 1);
          L.push({
            ...(hash01(id, i, k, q, 3) < 0.24 ? PATH({ w: 3, pr: 11 }) : LANE({ w: 4.4, pr: 11 })),
            pts: ray(a0 + p * w + w * clamp(t, 0.18, 0.82), rs[k - 1] - 0.8, r + 0.8),
          });
        }
    }
  }
  f = {
    D,
    L: L.map((l) => ({ l, b: bbox(l.pts) })),
    out,
    rad: (x, z) => {
      const dx = x - D.c[0],
        dz = z - D.c[1];
      return Math.hypot((dx * ct + dz * st) / D.sx, (-dx * st + dz * ct) / D.sz);
    },
    tangent: (x, z) => {
      const dx = x - D.c[0],
        dz = z - D.c[1],
        u = (dx * ct + dz * st) / (D.sx * D.sx),
        v = (-dx * st + dz * ct) / (D.sz * D.sz);
      return Math.atan2(u, -v) + D.turn;
    },
  };
  cache.set(id, f);
  return f;
}

/** Pieces of a line that lie in the superblock and do not run beside a main road. */
function pieces(sb, S, pts) {
  const o = [];
  let run = [],
    from = null;
  const bend = (A, E, B) =>
      [0.3, 0.55, 0.8, 1].map((t) => [0, 1].map((k) => A[k] * (1 - t) ** 2 + 2 * E[k] * t * (1 - t) + B[k] * t * t)),
    end = (n) => {
      if (run.length > 4 && polyLen(run) > 40) {
        if (n) run.splice(-1, 1, ...bend(run[run.length - 2], run[run.length - 1], [n.x, n.z]));
        if (from) run.splice(0, 1, ...bend(run[1], run[0], from).reverse());
      }
      if (run.length > 1 && polyLen(run) > 9) o.push(run);
      run = [];
      from = null;
    },
    q = resample(pts, 9),
    near = (x, z) => x > sb.box.x0 - 12 && x < sb.box.x1 + 12 && z > sb.box.z0 - 12 && z < sb.box.z1 + 12;
  for (let i = 0; i < q.length; i++) {
    const [x, z] = q[i];
    if (!near(x, z)) {
      end();
      continue;
    }
    const a = q[Math.max(0, i - 1)],
      b = q[Math.min(q.length - 1, i + 1)],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      dx = (b[0] - a[0]) / l,
      dz = (b[1] - a[1]) / l,
      n = S.near(x, z, 34, (s) => Math.abs(s.dx * dx + s.dz * dz) > 0.84);
    if (n) {
      end(n);
      from = [n.x, n.z];
    } else run.push(q[i]);
  }
  end();
  return o.filter((r) => r.some((p) => inPoly(sb.poly, p[0], p[1])));
}

export function generate(sb, kit) {
  if (!reachable(sb)) return { lines: [], noEdge: true };
  const id = FIG[sb.d?.id] ? sb.d.id : 22,
    F = figure(id),
    { D } = F,
    { rng } = sb,
    lines = [],
    areas = [],
    out = { lines, areas, minDead: 20, minBlock: 420, minThick: 11 };
  if (sb.area < 9000) return out;
  let n = 0,
    inside = 0;
  for (let i = 0; i < 240; i++) {
    const x = sb.box.x0 + (sb.box.x1 - sb.box.x0) * ((i * 0.61803) % 1),
      z = sb.box.z0 + (sb.box.z1 - sb.box.z0) * ((i * 0.75488) % 1);
    if (!inPoly(sb.poly, x, z)) continue;
    n++;
    if (F.rad(x, z) < F.out) inside++;
  }
  const S = new Segs();
  for (const s of sb.sides) S.add(s.pts, { k: s.t });
  const thick = (2 * sb.area) / polyLen([...sb.poly, sb.poly[0]]),
    st = K.stations(sb, 500),
    G = new Pts(),
    walls = [];
  if (inside) {
    for (const { l, b } of F.L)
      if (b.x0 < sb.box.x1 && b.x1 > sb.box.x0 && b.z0 < sb.box.z1 && b.z1 > sb.box.z0)
        for (const p of pieces(sb, S, l.pts)) {
          lines.push({ ...l, pts: p });
          if (l.name === D.ring[2]) walls.push({ pts: p });
        }
    if (inPoly(sb.poly, ...D.c)) {
      areas.push({ role: 'park', x: r1(D.c[0]), z: r1(D.c[1]) });
      if (D.axis) out.rounds = undefined;
    }
    areas.push({ role: 'figure', x0: r1(D.c[0]), z0: r1(D.c[1]), r: F.out, sx: D.sx, sz: D.sz, t: D.turn });
    if (inside > n * 0.93) return out;
  }
  const base = (plan, i) => ({
    plan,
    pitch: rng.f(60, 65),
    block: rng.f(155, 185),
    front: 40,
    land: 1,
    dead: 0.05,
    cross: 0.2,
    one: 0.24,
    foot: 0.12,
    tree: rng.pick([D.tree, D.side]),
    gate: 90,
    st,
    J: G,
    culMin: 15000,
    name: i < 1 ? { main: D.main[Math.floor(hash01(sb.id, 4) * D.main.length)], green: D.green } : {},
  });
  if (inside > n * 0.02 || thick < 70 || sb.area < 5 * HA) {
    if (!inside && (thick < 70 || sb.area < 4 * HA)) {
      lines.push(...simple(sb, kit));
      return out;
    }
    // the figure takes a part of this land: the streets behind the last ring keep turning around the same centre for a while
    const o = {
      ...base('arc', 0),
      center: D.c,
      walls,
      out: inside ? (x, z) => F.rad(x, z) < F.out : null,
      fade: inside
        ? (x, z) => {
            const w = Math.exp(-Math.max(0, F.rad(x, z) - F.out - 60) / 260);
            return w > 0.45 ? [F.tangent(x, z), 1] : null;
          }
        : null,
      green: 0.9,
    };
    if (!inside) o.plan = 'grid';
    const r = quarter(sb, K.dense(sb.poly), o);
    lines.push(...r.lines.map(clean));
    areas.push(...r.areas, {
      role: 'plan',
      plan: 'garden',
      seed: Math.floor(rng.next() * 1e6),
      poly: K.outline(sb.poly, 60),
    });
    return out;
  }
  let big = 0;
  const N = K.neighbourhoods(
    sb,
    {
      tu: 560,
      tv: 430,
      max: 44 * HA,
      regular: 0.4,
      jitter: 0.16,
      bend: 0.7,
      spec: (A) => STREET({ w: 7, sw: 3, pr: 32, x: { tree: A > 60 * HA && !big++ ? D.tree : D.side } }),
    },
    lines,
  ).map((p) => K.dense(p));
  if (sb.canals.length) K.bridges(sb, lines);
  const T = Object.keys(D.plan),
    W = T.map((k) => D.plan[k]);
  N.forEach((p, i) => {
    let plan = rng.weighted(T, W);
    if (plan !== 'arc' && area(p) < 9 * HA) plan = 'arc';
    if (plan === 'loop' && area(p) > 38 * HA) plan = 'oval';
    const o = base(plan, i);
    if (plan === 'arc' && Math.hypot((sb.box.x0 + sb.box.x1) / 2 - D.c[0], (sb.box.z0 + sb.box.z1) / 2 - D.c[1]) < 1100)
      o.center = D.c;
    const r = quarter(sb, p, o);
    lines.push(...(r.lines.length ? r.lines : simple(sb, kit, p)).map(clean));
    areas.push(...r.areas, { role: 'plan', plan: 'garden', seed: Math.floor(rng.next() * 1e6), poly: K.outline(p) });
  });
  return out;
}
