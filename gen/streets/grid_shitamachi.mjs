// Low town: planned grids after fire and war. Long narrow blocks, lanes of 4 m, alleys with row houses inside the blocks, one shopping street that leads to the station or the temple.
// Every superblock is cut into quarters (chome) by its local main streets and canals; every quarter has a grid of its own, turned to the street, canal or river it was laid out from.
import { ROADS as R } from '../../core/constants.js';
import { OLD_ROADS } from '../../plan/masterplan.js';
import {
  polyLen,
  area,
  station,
  oldRoad,
  near,
  slopes,
  warp,
  mainLine,
  quarters,
  axisOf,
  fillGrid,
  split,
  norm,
  closestOnLine,
  inPoly,
  fold,
} from '../lib/street-grid_shitamachi.mjs';

const TWO = { cls: R.LANE, w: 5.5, sw: 0 },
  one = (w, s) => ({ cls: R.LANE, w, lf: 1, lb: 0, sw: 0, one: s }),
  YARD = { cls: R.LANE, w: 4.2, lf: 1, lb: 1, sw: 0 },
  roji = (w) => ({ cls: R.ALLEY, w, lf: 0, lb: 0, sw: 0, pr: -5 });
/** Characters of the low town. dep: weighted depths of the rows between street centres, len: block length, two: share of two-way lanes, al: weights of [no alley, alleys across the block, alley along the block, dead ends], tu/tv: size of a quarter. */
const KIND = {
  monzen: {
    tu: 390,
    tv: 300,
    len: [98, 126],
    dep: [
      [44, 5],
      [48, 3],
      [58, 1.4],
    ],
    aligned: 0.9,
    merge: 0.12,
    skip: 0.05,
    two: 0.25,
    al: [6.6, 1.8, 0.8, 1],
    street: { cls: R.STREET, sw: 2 },
    arcade: 1,
  },
  nagaya: {
    tu: 440,
    tv: 340,
    len: [112, 142],
    dep: [
      [45, 4],
      [49, 3],
      [58, 3],
    ],
    aligned: 0.9,
    merge: 0.12,
    skip: 0.06,
    two: 0.2,
    al: [6.8, 1.9, 2.2, 0.7],
    street: { cls: R.STREET, w: 5.8, sw: 1.2 },
    arcade: 0.5,
  },
  canal: {
    tu: 520,
    tv: 400,
    len: [118, 142],
    dep: [
      [45, 5],
      [49, 3],
    ],
    aligned: 0.86,
    merge: 0.1,
    skip: 0.04,
    two: 0.25,
    al: [5.4, 3, 0.7, 0.6],
    street: { cls: R.STREET, sw: 1.8 },
    arcade: 0.6,
  },
  mid: {
    tu: 480,
    tv: 370,
    len: [100, 130],
    dep: [
      [47, 4],
      [53, 4],
      [61, 2],
    ],
    aligned: 0.86,
    merge: 0.1,
    skip: 0.06,
    two: 0.42,
    al: [6.5, 1, 0.9, 1.1],
    street: { cls: R.STREET, sw: 2.2 },
    arcade: 0.4,
  },
  mixed: {
    tu: 410,
    tv: 320,
    len: [92, 122],
    dep: [
      [45, 3],
      [50, 4],
      [58, 1.5],
    ],
    aligned: 0.87,
    merge: 0.12,
    skip: 0.06,
    two: 0.4,
    al: [6.5, 1.5, 0.9, 1.1],
    street: { cls: R.STREET, sw: 2.5 },
    arcade: 0.8,
  },
  renewal: {
    tu: 460,
    tv: 350,
    len: [100, 136],
    dep: [
      [44, 4],
      [50, 3],
      [58, 2],
    ],
    aligned: 0.86,
    merge: 0.13,
    skip: 0.06,
    two: 0.32,
    al: [5.6, 1.4, 1.6, 1.3],
    street: { cls: R.STREET, w: 7, sw: 3 },
    arcade: 0.4,
  },
  post: {
    tu: 450,
    tv: 320,
    len: [108, 140],
    dep: [
      [48, 4],
      [53, 3],
      [60, 2],
    ],
    aligned: 0.88,
    merge: 0.1,
    skip: 0.07,
    two: 0.22,
    al: [9, 1.2, 1.7, 0.4],
    street: { cls: R.STREET, w: 5.8, sw: 1.2 },
    arcade: 1,
  },
};
const OF = {
  9: 'monzen',
  66: 'monzen',
  11: 'nagaya',
  67: 'nagaya',
  70: 'nagaya',
  12: 'canal',
  10: 'mixed',
  30: 'mixed',
  32: 'renewal',
  24: 'mid',
  33: 'mid',
  42: 'mid',
  90: 'mid',
  68: 'post',
  93: 'field',
};
/** Districts cut into small pieces by railways: their edge streets come on top, so the grid is a little wider. */
const WIDER = { 68: 1.09, 90: 1.09, 30: 1.09 };
const NAME = {
  9: ['仲见世通', '雷神小路', '六区通', '花川通'],
  66: ['船宿通', '柳小路', '料亭横丁'],
  11: ['佐竹商店街', '车坂通', '长屋横丁'],
  67: ['钱汤通', '铃森银座', '町工场通'],
  70: ['平井银座', '堤下通', '渡口道'],
  12: ['龟泽天神通', '水渠通', '锦通'],
  10: ['押川商店街', '云顶塔通', '业平通'],
  30: ['王泽银座', '印刷通', '飞鸟坂通'],
  32: ['绫川防灾通', '绫濑商店街', '乐市通'],
  24: ['七滨商店街', '海苔通', '浜风通'],
  33: ['体育馆通', '东川台中央通', '水元通'],
  42: ['千川银座', '东部中央通', '葛通'],
  90: ['梅里银座', '梅见通', '右岸通'],
  68: ['宿场町通', '千宿商店街', '药师横丁'],
  93: ['条里通', '用水通', '桂通'],
};

export function generate(sb, kit) {
  const { rng } = sb,
    lines = [],
    areas = [],
    big = sb.area > 6e5,
    low = ['RES_LOW', 'SUBURB', 'FARM'].includes(sb.zone),
    key = OF[sb.d.id] || (sb.zone === 'OLDTOWN' ? 'nagaya' : sb.zone === 'MIXED' ? 'mixed' : 'mid'),
    names = (NAME[sb.d.id] || []).slice(),
    name = (k = 0) => names.splice(Math.min(k, names.length - 1), 1)[0];
  if (sb.area < 9000) return { lines }; // too small for a street of its own
  const K = KIND[key] || KIND.mid,
    st = station(sb),
    old = sb.d.r < 5000 ? oldRoad(sb) : null,
    cuts = [],
    sando = temple(sb, kit, lines, name);
  // ---- the local main street: old highway, or from the station side to the far side
  let main = null;
  if (sb.area > (sando ? 3e5 : 7e4)) {
    if (old) main = { pts: old.pts, old: 1 };
    else
      main = mainLine(sb, kit, st && st.d < 330 ? st : null, { bend: rng.f(0.1, 0.5), min: 170, max: big ? 900 : 700 });
    if (main && sando && closestOnLine(main.pts, ...sando).d < 110) main = null;
  }
  if (main) {
    const L = polyLen(main.pts),
      shop = (st || main.old || key === 'post') && rng.chance(K.arcade * (main.old ? 1 : st ? 0.85 : 0.5)),
      a = shop ? Math.min(L * 0.62, rng.f(180, 330)) : 0,
      nm = name();
    cuts.push(main.pts);
    const wide = big && !shop ? { cls: R.COLLECTOR } : { ...K.street },
      foot =
        key === 'mixed' || key === 'mid'
          ? { cls: R.PEDESTRIAN, w: 7, x: { kind: rng.chance(0.5) ? 'mall' : 'arcade' } }
          : { cls: R.PEDESTRIAN, w: rng.f(5.6, 7), x: { kind: 'arcade' } };
    if (key === 'post') {
      wide.w = 7;
      wide.sw = 1.8;
      wide.x = { kind: '', tree: 'none' };
    }
    if (key === 'renewal') wide.x = { tree: 'ginkgo' };
    if (a > 120) {
      const [p, q] = split(kit, main.pts, [a]);
      lines.push({ ...foot, pts: p, pr: 60, name: nm });
      if (q) lines.push({ ...wide, pts: q, pr: 58, name: nm });
    } else lines.push({ ...wide, pts: main.pts, pr: 60, name: nm });
    areas.push({
      type: main.old || key === 'post' ? 'post' : 'main',
      pts: main.pts.map((p) => p.map((v) => Math.round(v * 10) / 10)),
    });
  }
  // an old embankment or a buried stream: a bent street that the grids on both sides do not care about
  if (main && sb.area > 3.2e5 && rng.chance(key === 'field' ? 0.25 : 0.42)) {
    const l = mainLine(
      sb,
      kit,
      { x: sb.box.x0 + rng.next() * (sb.box.x1 - sb.box.x0), z: sb.box.z0 + rng.next() * (sb.box.z1 - sb.box.z0) },
      { bend: 0.75, min: 220, max: 900 },
    );
    if (l) {
      const m = l.pts,
        A = closestOnLine(main.pts, ...m[0]).d,
        B = closestOnLine(main.pts, ...m[m.length - 1]).d;
      if (A > 90 && B > 90) {
        cuts.push(m);
        lines.push({
          ...(rng.chance(0.4)
            ? { cls: R.LANE, w: 5, sw: 0, x: { kind: 'greenway', tree: 'sakura' } }
            : { ...TWO, x: { tree: 'sakura' } }),
          pts: m,
          pr: 40,
          name: name(1),
        });
      }
    }
  }
  if (key === 'field') return field(sb, kit, cuts, lines, areas, low);
  // ---- quarters
  const border = (A) =>
      A > 5.5e5
        ? { cls: R.COLLECTOR, pr: 30 }
        : A > 1.5e5 || rng.chance(0.4)
          ? { ...K.street, pr: 20 }
          : { ...TWO, pr: 15 },
    s = (low ? 1.08 : 1) * (WIDER[sb.d.id] || 1),
    Q = quarters(sb, kit, cuts, { tu: K.tu * s, tv: K.tv * s, regular: 1, jitter: 0.26, bend: 0.06, border });
  lines.push(...Q.lines);
  const yoko = st && st.d < 260 && (key === 'monzen' || key === 'mixed' || rng.chance(0.45));
  let nr = 0;
  const bars = { n: key === 'monzen' || key === 'mixed' ? 5 : 2 };
  const ends = Q.lines.flatMap((l) => [l.pts[0], l.pts[l.pts.length - 1]]);
  for (const q of Q.quarters) {
    const A = area(q);
    if (A < 2600) continue;
    const c = kit.pointAt([...q, q[0]], 0),
      ax = axisOf(sb, q, key === 'canal' ? 0.6 : 0.32),
      river = shore(sb, q),
      flip = river === null ? rng.chance(key === 'canal' ? 0.15 : 0.3) : Math.abs(fold(ax - river, Math.PI)) < 0.8;
    void c;
    // long blocks lie across the river or canal, as on the old landing places: their short sides look at the water
    const lng = ax + (flip ? Math.PI / 2 : 0),
      pick = () =>
        rng.weighted(
          K.dep,
          K.dep.map((d) => d[1]),
        )[0] *
        rng.f(0.95, 1.06) *
        s,
      w1 = rng.f(3.8, 4.3),
      near1 = yoko && Math.hypot(...mid(q, st)) < 330,
      two = low ? K.two * 0.7 : K.two;
    let dir = rng.sign(),
      dirc = rng.sign();
    const wideRow = rng.i(0, 2);
    const G = fillGrid(sb, kit, q, {
      ends,
      ang: lng,
      len: K.len.map((v) => v * s),
      dep: pick,
      aligned: K.aligned,
      merge: low ? 0.07 : K.merge,
      skip: K.skip,
      row: (i, n) =>
        (i + wideRow) % 4 === 0 && n > 4 && rng.chance(0.5)
          ? { ...K.street, pr: 6 }
          : rng.chance(two)
            ? { ...TWO, pr: 2 }
            : { ...one(w1, (dir = -dir)), pr: 1 },
      col: (i, n) =>
        n > 3 && i === (n >> 1) - 1
          ? { ...TWO, pr: 4 }
          : rng.chance(two + 0.12)
            ? { ...TWO, pr: 3 }
            : { ...one(rng.f(3.8, 4.4), (dirc = -dirc)), pr: 2 },
      alley: (c) => alleys(c, K, near1 && bars, low, areas, nr++),
    });
    lines.push(...G.lines);
  }
  const old2 = { nagaya: 0.75, post: 0.6, renewal: 0.45, mid: 0.3, monzen: 0.25 }[key] ?? 0;
  if (rng.chance(old2)) {
    const mv = warp(sb, lines, rng.f(3.5, key === 'nagaya' ? 8 : 6), rng.f(260, 420));
    for (const a of areas) if (a.pts) a.pts = a.pts.map((p) => mv(p).map((v) => Math.round(v * 10) / 10));
  } // quarters that kept their field paths
  slopes(sb, lines);
  return {
    lines,
    areas,
    minBlock: 320,
    minThick: 10,
    minDead: 17,
    edgeCls: sb.int > 0.62 && key !== 'nagaya' ? R.STREET : R.LANE,
  };
}
const mid = (q, st) => {
  let x = 0,
    z = 0;
  for (const p of q) {
    x += p[0];
    z += p[1];
  }
  return [x / q.length - st.x, z / q.length - st.z];
};
/** Direction of the river or canal along a quarter, or null. */
function shore(sb, q) {
  let b = null,
    L = 60;
  for (const s of [...sb.sides.filter((k) => k.t === 'water').map((k) => k.pts), ...sb.canals.map((c) => c.pts)]) {
    let run = 0,
      dx = 0,
      dz = 0;
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1],
        c = s[i],
        l = Math.hypot(c[0] - a[0], c[1] - a[1]),
        m = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
      if (closestOnLine([...q, q[0]], ...m).d < 14) {
        run += l;
        const g = dx * (c[0] - a[0]) + dz * (c[1] - a[1]) < 0 ? -1 : 1;
        dx += g * (c[0] - a[0]);
        dz += g * (c[1] - a[1]);
      }
    }
    if (run > L) {
      L = run;
      b = Math.atan2(dz, dx);
    }
  }
  return b;
}

/** What lies inside one block. */
function alleys(c, K, yoko, low, areas) {
  const { rng, u0, u1, v0, v1, l, d, line, free, mark } = c,
    r = Math.round;
  if (c.n > 1) {
    // joined blocks: a school, a factory, a temple, or a yard street with houses around it
    const p = c.pt((u0 + u1) / 2, (v0 + v1) / 2);
    if (rng.chance(0.5)) {
      areas.push({ type: 'big', x: r(p[0]), z: r(p[1]) });
      return;
    }
    if (c.n === 3) {
      const u = (u0 + u1) / 2 + rng.f(-12, 12);
      if (d > 38 && free(u, 0)) {
        mark(u, 0);
        line(u, v0, u, v0 + d * 0.62, YARD);
      }
      return;
    }
    const v = (v0 + v1) / 2 + rng.f(-4, 4),
      n = rng.chance(0.5) ? 1 : -1,
      a = n > 0 ? u0 : u1,
      e = a + n * Math.min(l - 26, rng.f(46, 74));
    line(a, v, e, v, YARD);
    if (l > 90 && rng.chance(0.55)) line(e, v, e, v + rng.sign() * (d / 2 + 2), roji(3));
    return;
  }
  if (yoko && yoko.n > 0 && rng.chance(0.4) && l > 60) {
    yoko.n--;
    const v = (v0 + v1) / 2;
    line(u0, v, u1, v, { cls: R.PEDESTRIAN, w: rng.f(2.4, 3.2), sw: 0, x: { kind: 'yokocho' }, pr: 1 });
    return;
  } // bars behind the station
  const [none, cross, along, dead] = K.al,
    deep = d > 50,
    k = rng.weighted(
      [0, 1, 2, 3],
      [none, low ? cross * 0.2 : cross, deep ? along * 3 : d > 44 ? along * 0.25 : 0, dead * (deep ? 1.5 : 1)],
    );
  if (!k || l < 56) return;
  if (k === 1) {
    const n = Math.max(1, r(l / rng.f(29, 38)) - 1),
      w = rng.f(2.7, 3.1);
    for (let i = 1; i <= n; i++) {
      const u = u0 + (l * i) / (n + 1);
      if (!free(u, 0)) continue;
      mark(u, 0);
      if (free(u, 1)) {
        mark(u, 1);
        line(u, v0, u, v1, roji(w));
      } else if (rng.chance(0.3)) line(u, v0, u, v0 + Math.max(24, d - 14), roji(w));
    }
    return;
  }
  if (k === 2) {
    const v = (v0 + v1) / 2 + rng.f(-1.5, 1.5),
      w = rng.f(2.7, 3.2);
    if (rng.chance(0.8)) line(u0, v, u1, v, roji(w));
    else {
      const n = rng.sign(),
        a = n > 0 ? u0 : u1;
      line(a, v, a + n * l * rng.f(0.6, 0.76), v, roji(w));
    }
    return;
  }
  const n = l > 92 && rng.chance(0.4) ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const u = u0 + l * (n > 1 ? 0.33 + 0.34 * i : rng.f(0.34, 0.66)),
      s = rng.i(0, 1),
      e = Math.max(24, d * rng.f(0.6, 0.68));
    if (d < 38 || !free(u, s)) continue;
    mark(u, s);
    const at = low || rng.chance(0.45) ? YARD : roji(rng.f(2.8, 3.4));
    line(u, s ? v1 : v0, u, s ? v1 - e : v0 + e, at);
  }
}

/** Former fields: squares of 109 m, each divided its own way. */
function field(sb, kit, cuts, lines, areas, low) {
  const { rng } = sb,
    T = 109,
    Q = quarters(sb, kit, cuts, {
      tu: 640,
      tv: 540,
      ang: sb.ang,
      regular: 1,
      jitter: 0.12,
      bend: 0,
      border: (A) => (A > 4.5e5 ? { cls: R.COLLECTOR, pr: 30 } : { cls: R.STREET, w: 6, sw: 1.5, pr: 20 }),
    });
  lines.push(...Q.lines);
  let w = 0;
  const ends = Q.lines.flatMap((l) => [l.pts[0], l.pts[l.pts.length - 1]]);
  for (const q of Q.quarters) {
    if (area(q) < 2600) continue;
    const G = fillGrid(sb, kit, q, {
      ends,
      ang: axisOf(sb, q, 0.8),
      len: [T - 4, T + 6],
      dep: () => T * rng.f(0.95, 1.05),
      aligned: 0.88,
      merge: 0.03,
      skip: 0,
      maxDep: 240,
      row: (i) => ({ ...(i % 3 === 1 ? { cls: R.STREET, w: 5.6, sw: 1 } : i % 3 ? one(4.2, 1) : TWO), pr: 5 }),
      col: (i) => ({
        ...(i % 4 === 2 ? { cls: R.STREET, w: 5.6, sw: 1 } : i % 2 ? one(4.2, i % 4 === 1 ? 1 : -1) : TWO),
        pr: 4,
      }),
      alley: (c) => {
        const { u0, u1, v0, v1, l, d, line, pt } = c,
          k = rng.next(),
          s = rng.sign(),
          h = low ? YARD : { ...one(4.1, 1) };
        if (c.n > 1 || l < 70 || d < 70) {
          const p = pt((u0 + u1) / 2, (v0 + v1) / 2);
          if (c.n > 1) areas.push({ type: 'big', x: Math.round(p[0]), z: Math.round(p[1]) });
          return;
        }
        const { one: _, ...lane } = h,
          flip = (w++ + c.j) % 2,
          um = (u0 + u1) / 2 + rng.f(-4, 4),
          vm = (v0 + v1) / 2 + rng.f(-4, 4);
        if (k < 0.04) {
          const p = pt(um, vm);
          areas.push({ type: 'big', x: Math.round(p[0]), z: Math.round(p[1]) });
          return;
        }
        if (k < 0.42) {
          if (flip) line(u0, vm, u1, vm, lane);
          else line(um, v0, um, v1, lane);
          if (rng.chance(0.55)) {
            const f = rng.f(0.3, 0.7);
            if (flip) line(u0 + l * f, vm, u0 + l * f, vm + s * 33, YARD);
            else line(um, v0 + d * f, um + s * 33, v0 + d * f, YARD);
          }
          return;
        } // halves
        if (k < 0.72) {
          if (flip) {
            for (const f of [0.35, 0.68]) line(u0, v0 + d * f, u1, v0 + d * f, lane);
          } else for (const f of [0.35, 0.68]) line(u0 + l * f, v0, u0 + l * f, v1, lane);
          return;
        } // thirds
        if (k < 0.88) {
          line(um, s > 0 ? v0 : v1, um, vm, YARD);
          line(u0, vm, u1, vm, lane);
          return;
        } // a lane and a branch
        const e = 0.7;
        if (flip) {
          line(u0, vm, u0 + l * e, vm, YARD);
          line(u0 + l * e, vm, u0 + l * e, s > 0 ? v0 : v1, YARD);
        } else {
          line(um, v0, um, v0 + d * e, YARD);
          line(um, v0 + d * e, s > 0 ? u0 : u1, v0 + d * e, YARD);
        }
      },
    });
    lines.push(...G.lines);
  }
  return { lines, areas, minBlock: 420, minThick: 12, edgeCls: R.LANE };
}

/** Quarter in front of the big temple: a paved approach from the gate to the main road, a shopping lane on each side of it. Returns the place of the gate or null. */
function temple(sb, kit, lines, name) {
  const s = sb.sides
    .filter((k) => k.t === 'landmark' && /ji$|temple|shrine|taisha/.test(k.id || ''))
    .sort((a, b) => polyLen(b.pts) - polyLen(a.pts))[0];
  if (!s) return null;
  let a = null,
    zm = -1e9;
  for (let i = 1; i < s.pts.length; i++) {
    const p = s.pts[i - 1],
      q = s.pts[i],
      z = (p[1] + q[1]) / 2;
    if (Math.abs(q[0] - p[0]) > 60 && z > zm) {
      zm = z;
      a = [(p[0] + q[0]) / 2, z, Math.abs(q[0] - p[0])];
    }
  }
  if (!a) return null;
  let e = 0;
  for (let t = 12; t < 420; t += 6) {
    if (!sb.inside(a[0], a[1] + t)) break;
    e = t;
  }
  if (e < 45) return null;
  lines.push({
    cls: R.PEDESTRIAN,
    w: 9,
    x: { kind: 'sando', tree: 'none' },
    pts: [
      [a[0], a[1] + 3],
      [a[0], a[1] + e + 8],
    ],
    pr: 80,
    name: name(),
  });
  for (const k of [-1, 1])
    lines.push({
      cls: R.PEDESTRIAN,
      w: 5.6,
      x: { kind: k > 0 ? 'arcade' : 'market' },
      pts: [
        [a[0] + k * 58, a[1] + 14],
        [a[0] + k * 58, a[1] + e + 8],
      ],
      pr: 62,
    });
  return a;
}
void near;
void norm;
void inPoly;

/** Lots: first the row houses along the alleys, narrow and shallow, then deep lots along the old highway, then the usual rows. */
export function layoutBlock(b, kit, { fill }) {
  if (b.mode !== 0 || b.use) return false;
  const T = { OLDTOWN: 1, MIXED: 1, RES_MID: 1 };
  if (!T[b.zone]) return false;
  let own = 0;
  const { rng } = b,
    home = b.zone;
  const post = b.areas.filter((a) => a.type === 'post');
  if (post.length || b.dist === 68)
    for (const s of b.sides)
      if (s.open && s.L > 18 && (b.dist === 68 ? s.cls <= R.STREET || s.cls === R.PEDESTRIAN : s.cls >= R.COLLECTOR)) {
        const m = b.at(s, s.L / 2);
        if (
          post.some((a) => closestOnLine(a.pts, m[0], m[1]).d < 12) ||
          (b.dist === 68 && OLD_ROADS.some((o) => closestOnLine(o.pts, m[0], m[1]).d < 32))
        ) {
          const deep = Math.min(38, Math.max(18, b.thick * 1.05));
          own += b.row(
            s,
            (k, r) => ({
              w: r.chance(0.12) ? r.f(9, 12) : r.f(5.4, 8),
              d: r.f(deep * 0.8, deep),
              zone: home,
              tab: 'SHOP',
            }),
            { w: 5, d: 13 },
            {
              dmax: 38,
              half: false,
              keep: 10.5,
              gap: [0.04, 0.4],
              inset: 0.3,
              on: () => ({ zone: home === 'OLDTOWN' ? 'OLDTOWN' : 'MIXED', tab: 'SHOP' }),
            },
          );
        }
      }
  for (const s of b.sides)
    if (s.open && s.cls === R.ALLEY && s.L > 16) {
      const d0 = Math.max(10.2, Math.min(13, b.thick * 0.62)),
        w0 = rng.f(4.8, 6.4);
      own += b.row(
        s,
        (k, r) => ({
          w: r.chance(0.1) ? w0 * 1.6 : w0 * r.f(0.95, 1.08),
          d: d0 * r.f(0.96, 1.04),
          zone: home,
          tab: 'OLDTOWN',
        }),
        { w: 4.6, d: 10 },
        {
          dmax: 13.5,
          gap: [0.04, 0.3],
          inset: 0.2,
          on: () => ({ zone: home === 'OLDTOWN' ? home : 'OLDTOWN', tab: 'OLDTOWN' }),
        },
      );
    }
  if (!own) return false;
  fill(b);
}
