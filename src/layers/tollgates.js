// Toll gates and parking areas of the expressways (extras tolls and parkareas of gen/stages/25-expressways.mjs) and the equipment along the carriageways that
// no other layer has: emergency telephones, reflector posts, cameras, message boards. The things themselves: src/props/tollgates.js.
// Every place is chosen from data of the whole tile, so all levels of detail and all cells agree. Runs after signage and before vegetation (LAYER_FILES).
import { ROADS as R, ROAD_LIST, NODE_KIND as K, LAYER } from '../../core/constants.js';
import { M } from '../../core/matids.js';
import { Rng, hashN, hashStr } from '../../core/rng.js';
import { lefts, len3 } from '../../core/ribbon.js';
import { laneOffset, pointOn } from '../../core/lanes.js';
import { canWrite } from '../../core/roadsignatlas.js';
import { DISTRICTS } from '../../plan/masterplan.js';
import { planSigns, expresswayOf } from './signage.js';
import { skyFloor } from './skywalks-clear.js';
import { axis, pool, halo, GLOW } from './night.kit.js';
import { plazaDeck, QUEUE } from './tollgates-plaza.js';
import {
  plazaPlan,
  rampGate,
  mainGate,
  phone,
  delineator,
  camera,
  messageBoard,
  serviceHouse,
  parkingSign,
  approachSign,
} from '../props/tollgates.js';

const num = Number.isFinite,
  UP = new Set(['V', 'B', 'G']),
  cache = new WeakMap(),
  WARM = 0xfff0c4,
  COOL = 0xeaf4ff,
  AMBER = 0xffc96e;
const lampStep = (e) => (e.cls === R.RAMP ? 34 : 42);
/** Lamps that the furniture layer sets on the left side of an edge, as arc positions. */
const lampsOf = (e, L) => {
  const n = Math.max(L > 9 ? 1 : 0, Math.round(L / lampStep(e)));
  return Array.from({ length: n }, (_, k) => ((k + 0.5) * L) / n);
};
function project(p, x, z) {
  let acc = 0,
    b = null;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1],
      c = p[i],
      dx = c[0] - a[0],
      dz = c[2] - a[2],
      l = Math.hypot(dx, dz);
    if (l < 1e-6) continue;
    const u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / l / l)),
      d = Math.hypot(a[0] + dx * u - x, a[2] + dz * u - z);
    if (!b || d < b.d) b = { d, s: acc + u * l, y: a[1] + (c[1] - a[1]) * u };
    acc += l;
  }
  return b;
}
/** A district that lies ahead, for the message boards: { zh, km }. */
function goal(q, pick) {
  const l = DISTRICTS.map((d) => {
      const x = d.x - q.x,
        z = d.z - q.z,
        r = Math.hypot(x, z) || 1;
      return { zh: d.zh, r, k: (x * q.dx + z * q.dz) / r };
    })
      .filter((d) => d.r > 2000 && d.r < 9000 && d.k > 0.92 && canWrite(d.zh))
      .sort((a, b) => a.r - b.r)
      .slice(0, 3),
    d = l[pick % Math.max(1, l.length)];
  return d ? { zh: d.zh, km: Math.round((d.r * 1.12) / 1000) } : null;
}
const fine = (e) =>
  e &&
  Array.isArray(e.p) &&
  e.p.length > 1 &&
  num(e.w) &&
  ROAD_LIST[e.cls] &&
  e.p.every((q) => num(q[0] + q[1] + q[2]));

/** A gate whose road is known to the neighbour tile only: a straight, level piece of road at its place. */
const lone = (q) => {
  const x = Math.sin(q.yaw),
    z = Math.cos(q.yaw),
    n = q.lanes || 1;
  return {
    s: 15,
    e: {
      id: -1,
      cls: q.main ? R.EXPRESSWAY : R.RAMP,
      lf: n,
      lb: 0,
      w: q.w || n * 3.5 + 2.5,
      st: 'G',
      p: [-15, 0, 15].map((d) => [q.x + x * d, q.y, q.z + z * d]),
    },
  };
};
/** Everything this layer sets in a tile: { gates, parks, kit }, worked out once. */
export function planOf(t) {
  let P = cache.get(t.meta);
  if (P) return P;
  cache.set(t.meta, (P = { gates: [], parks: [], kit: [] }));
  const all = [...(t.meta.edges || []), ...(t.meta.near || [])].filter(fine),
    fast = all.filter((e) => e.cls <= R.RAMP && e.lf > 0),
    signs = planSigns(t),
    over = [
      ...all.map((e) => ({ e, p: e.p, h: e.w / 2, d: 1.9 })),
      ...(t.meta.rail || [])
        .filter((r) => r.st !== 'T' && r.p?.length > 1)
        .map((r) => ({ p: r.p, h: (r.tracks || 2) * 2.2 + 1, d: 2.3 })),
    ];
  const box = (o) => {
    if (o.b) return o.b;
    let a = 1e9,
      b = 1e9,
      c = -1e9,
      d = -1e9;
    for (const q of o.p) {
      a = Math.min(a, q[0]);
      b = Math.min(b, q[2]);
      c = Math.max(c, q[0]);
      d = Math.max(d, q[2]);
    }
    return (o.b = [a, b, c, d]);
  };
  /** Free height over a place within r metres. */
  const room = (own, x, y, z, r) => {
    let h = skyFloor(t.meta, x, z, r) - y;
    for (const o of over) {
      if (o.e === own) continue;
      const b = box(o),
        m = o.h + r;
      if (x < b[0] - m || x > b[2] + m || z < b[1] - m || z > b[3] + m) continue;
      const q = project(o.p, x, z);
      if (q.d < m && q.y - y > 1.5) h = Math.min(h, q.y - y - o.d);
    }
    return h;
  };
  const edgeAt = (x, z, y, cls) => {
    let b = null;
    for (const e of fast) {
      if (cls !== undefined && e.cls !== cls) continue;
      const q = project(e.p, x, z);
      if (q.d < 1.2 && Math.abs(q.y - y) < 3 && (!b || q.d < b.d)) b = { ...q, e };
    }
    return b;
  };
  const joined = (e, side, s, pad) => (e.op || []).some((o) => o[0] === side && s > o[1] - pad && s < o[2] + pad),
    frame = (e, s) => {
      const q = pointOn(e.p, s),
        a = pointOn(e.p, Math.max(0, s - 4)),
        b = pointOn(e.p, s + 4),
        l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      return { x: q.x, y: q.y, z: q.z, yaw: Math.atan2(b.x - a.x, b.z - a.z), g: (b.y - a.y) / l };
    };
  const near = (x, z, r, y) => signs.some((o) => Math.abs(o.y - y) < 6 && Math.hypot(o.x - x, o.z - z) < r),
    busy = new Map(),
    take = (e, a, b) => (busy.get(e.id) || busy.set(e.id, []).get(e.id)).push([a, b]);

  for (const q of t.meta.tolls || []) {
    if (!num(q?.x + q?.z + q?.y)) continue;
    const at = edgeAt(q.x, q.z, q.y) || lone(q),
      { e } = at,
      L = len3(e.p),
      lamps = e.id < 0 ? [] : lampsOf(e, L),
      half = q.main ? 6.9 : 4.7,
      top = q.main ? 7.9 : 7.3;
    let best = e.plaza ? { c: 0, s: e.plaza.s } : null; // moved along the road where a lamp, a sign or a bridge is in the way
    for (let d = 0; d <= 24 && !e.plaza; d += 0.5)
      for (const sg of d ? [1, -1] : [1]) {
        const s = at.s + d * sg;
        if (s < half + 0.4 || s > L - half - 0.4) continue;
        const w = pointOn(e.p, s);
        if (joined(e, 1, s, half) || joined(e, -1, s, half)) continue;
        if (!lamps.every((l) => Math.abs(l - s) > (q.main ? 6.5 : 3.9))) continue;
        const free = Math.min(
          ...[-half, 0, half].map((k) => {
            const v = pointOn(e.p, s + k);
            return room(e, v.x, v.y, v.z, e.w / 2 + 1);
          }),
        );
        if (free < top + 0.2) continue;
        const hit = signs.filter(
            (o) => Math.abs(o.y - w.y) < 6 && Math.hypot(o.x - w.x, o.z - w.z) < half + 2.2,
          ).length,
          c = d + hit * 5;
        if (!best || c < best.c) best = { c, s };
      }
    if (!best) continue;
    const own = [...DISTRICTS].filter((d) => q.name.includes(d.zh)).sort((a, b) => b.zh.length - a.zh.length)[0],
      line = expresswayOf(q.name, q.x, q.z)?.e,
      text = q.name.replace(/^.* /, '').replace('收费站', ''),
      short = canWrite('收费站') ? text + '收费站' : text;
    const f = frame(e, best.s),
      lanes = Array.from({ length: Math.max(1, e.lf) }, (_, i) => laneOffset(e, 1, i));
    take(e, best.s - half - 3, best.s + half + 3);
    P.gates.push({
      ...f,
      ox: q.x,
      oz: q.z,
      e,
      s: best.s,
      main: !!q.main,
      plaza: !!e.plaza,
      w: e.w,
      lanes,
      name: { line: line?.id, place: q.main ? line?.id : own && 'd' + own.id, text: short, entry: !q.main },
    });
    const ap = best.s - (q.main ? 62 : 1e9);
    if (ap > 3 && !joined(e, 1, ap, 3) && lamps.every((l) => Math.abs(l - ap) > 1.2)) {
      const v = frame(e, ap),
        c = pointOn(e.p, ap, e.w / 2 - 0.55);
      if (!near(c.x, c.z, 1.5, c.y)) {
        take(e, ap - 2, ap + 2);
        P.kit.push({ ...v, x: c.x, z: c.z, k: 'approach', ox: c.x, oz: c.z });
      }
    }
  }
  for (const q of t.meta.parkareas || []) {
    if (!num(q?.x + q?.z + q?.y)) continue;
    const at = edgeAt(q.x, q.z, q.y, R.RAMP);
    if (at && at.e.w > 12) {
      take(at.e, 0, 1e9);
      P.parks.push({ ox: q.x, oz: q.z, e: at.e, L: len3(at.e.p), name: String(q.name || '').replace('停车区', '') });
    }
  }

  // equipment: only edges of this tile, each thing belongs to the cell in which it stands
  for (const e of t.meta.edges || []) {
    if (!fine(e) || e.cls > R.RAMP || !UP.has(e.st) || !(e.lf > 0) || e.lb > 0) continue;
    const L = len3(e.p),
      h = e.w / 2,
      lamps = lampsOf(e, L),
      main = e.cls === R.EXPRESSWAY,
      bay = main && L >= 90 && hashN(e.id, 77) % 4 === 0,
      H = (k) => hashN(e.id, k, 5113),
      used = busy.get(e.id) || [];
    const ok = (s, side, pad, r = 1.1, in_ = 0.42) => {
      if (
        s < e.ta + pad + 0.5 ||
        s > L - e.tb - pad - 0.5 ||
        joined(e, side, s, pad + 2) ||
        (side > 0 && (lamps.some((l) => Math.abs(l - s) < r) || (bay && Math.abs(s - L / 2) < 21))) ||
        used.some((u) => s > u[0] - pad && s < u[1] + pad)
      )
        return null;
      const c = pointOn(e.p, s, side * (h - in_));
      return near(c.x, c.z, r + 0.35, c.y) ? null : c;
    };
    const put = (k, s, side, c, o) => {
      const f = frame(e, s);
      P.kit.push({ ...f, x: c.x, y: c.y, z: c.z, ox: c.x, oz: c.z, k, side, ...o });
    };
    const n = lamps.length,
      step = L / Math.max(1, n);
    if (main && n) {
      if (!bay && H(1) % 3 === 0)
        for (const s of [Math.ceil(n / 2) * step, step, 1.5 * step + 3]) {
          const c = ok(s, 1, 1);
          if (c) {
            put('phone', s, 1, c);
            used.push([s - 1.2, s + 1.2]);
            break;
          }
        }
      if (H(2) % 9 === 0)
        for (const s of [step * 0.98, step * 2 - 1.5, step * 3]) {
          const c = ok(s, 1, 4, 3.2, 0.55),
            v = c && pointOn(e.p, s);
          if (
            !c ||
            room(e, v.x, v.y, v.z, h) < 8.6 ||
            signs.some((o) => o.big && Math.hypot(o.x - v.x, o.z - v.z) < 70)
          )
            continue;
          const z = goal(v, H(3)),
            v0 = /环状|都心/.test(e.nm || '') ? 60 : 80;
          put('board', s, 1, c, {
            text: z?.zh || '市中心',
            num: z?.km ?? Math.max(1, Math.round(Math.hypot(v.x + 1350, v.z - 4900) / 900)),
            speed: H(4) % 4 ? v0 : v0 - 20,
          });
          used.push([s - 3, s + 3]);
          break;
        }
      if (H(5) % 7 === 0)
        for (const s of [L - step * 0.98, L - 1.6 * step]) {
          const c = ok(s, 1, 1, 1.4);
          if (c && room(e, c.x, c.y, c.z, 0.5) > 8.8) {
            put('camera', s, 1, c);
            used.push([s - 0.8, s + 0.8]);
            break;
          }
        }
    }
    const m = Math.max(1, Math.round(L / (main ? 21 : 14)));
    for (let i = 0; i < m; i++)
      for (const side of [1, -1]) {
        const s = ((i + 0.5) * L) / m + (side > 0 ? 1.6 : 0),
          c = ok(s, side, 0.4, 0.5, 0.13);
        if (c) put('post', s, side, c);
      }
  }
  // cameras at the forks
  for (const n of t.meta.nodes || []) {
    if (n.k !== K.DIVERGE || !num(n.x + n.y + n.z)) continue;
    const a = (n.arms || []).find((q) => q.li > 0 && q.cls === R.EXPRESSWAY),
      e = a && t.edgeById.get(a.e);
    if (!e || !fine(e) || !UP.has(e.st)) continue;
    const L = len3(e.p);
    for (const d of [24, 30, 17, 38]) {
      const s = a.end ? L - d : d,
        side = -1;
      if (s < 2 || s > L - 2 || joined(e, side, s, 2) || (busy.get(e.id) || []).some((u) => s > u[0] && s < u[1]))
        continue;
      const c = pointOn(e.p, s, side * (e.w / 2 - 0.42));
      if (near(c.x, c.z, 1.8, c.y) || room(e, c.x, c.y, c.z, 0.5) < 8.8) continue;
      P.kit.push({ ...frame(e, s), x: c.x, y: c.y, z: c.z, ox: c.x, oz: c.z, k: 'camera', side });
      break;
    }
  }
  return P;
}
/** Local frame at a place: +z along the road, +x left, y rises with the slope of the road. */
function inFrame(mb, q, fn) {
  mb.push().translate(q.x, q.y, q.z).rotateY(q.yaw);
  mb.m[6] += q.g;
  fn();
  mb.pop();
}

/** Blue-violet fields that lead into the lanes of a gate. They follow the road. */
function guide(mb, g, z0) {
  mb.use(0x9d97cf, M.PLAIN);
  for (const c of g.lanes)
    for (let i = 0; i < 3; i++) {
      const a = g.s + z0 - i * 5,
        b = a + 2.6;
      if (a < 0.5) continue;
      const A = pointOn(g.e.p, a, c - 1.15),
        B = pointOn(g.e.p, b, c - 1.15),
        C = pointOn(g.e.p, b, c + 1.15),
        D = pointOn(g.e.p, a, c + 1.15);
      if (Math.abs(A.dx - B.dx) + Math.abs(A.dz - B.dz) > 0.02) continue;
      const y = LAYER.MARKING;
      mb.quad([A.x, A.y + y, A.z], [B.x, B.y + y, B.z], [C.x, C.y + y, C.z], [D.x, D.y + y, D.z]);
    }
}
/** Lit faces of the boards by night: a soft additive field in front of each of them. */
function shine(glow, g, lod) {
  const z = (g.main ? -6 : -3.4) - (lod ? 0.42 : 0.24),
    Y = g.main ? 6.26 : 5.81,
    B = g.plaza && plazaPlan(g.w / 2),
    cx = B ? (-g.w / 2 - 1.52 + B.kerb[1] + 0.9) / 2 : 0,
    W = g.main ? 3.1 : 2.6;
  inFrame(glow, g, () => {
    const f = (x, y0, w, h, hex, k) => {
      glow.color(hex, 255).mat(GLOW.PLAIN, 0, Math.round(k * 255));
      glow.quad([x + w, y0, z], [x - w, y0, z], [x - w, y0 + h, z], [x + w, y0 + h, z]);
    };
    f(cx, Y, W, 1.12, 0x8fe0c0, 0.3);
    for (const l of g.lanes) f(l + 0.42, 4.78, 0.87, 0.78, 0x9fc4ff, 0.16);
    if (B) for (const l of B.lanes) f(l, 4.78, 1.25, 0.86, 0x8fe0c0, 0.3);
  });
}
function gate(mb, g, lod, out) {
  inFrame(mb, g, () =>
    g.main
      ? mainGate(mb, lod, g.name, { w: g.w, lanes: g.lanes, plaza: g.plaza })
      : rampGate(mb, lod, g.name, { w: g.w }),
  );
  if (lod === 0 && g.e.id >= 0) guide(mb, g, g.main ? -13 : -10);
  const glow = out.mesh('glow'),
    ax = axis(g.e.p, g.e.ja, g.e.jb),
    h = g.w / 2,
    c = Math.cos(g.yaw),
    s = Math.sin(g.yaw),
    at = (x, z) => [g.x + x * c + z * s, g.z - x * s + z * c],
    y = g.y;
  for (const l of g.lanes) {
    pool(glow, ax, g.s, l, g.main ? 11 : 8, 4.2, -h + 0.1, h - 0.1, COOL, 0.55, lod === 0);
  }
  if (lod === 2) {
    const p = at(0, 0);
    halo(glow, p[0], y + 5, p[1], 4, WARM, 0.8);
    return;
  }
  if (g.plaza) {
    const B = plazaPlan(h);
    for (const l of B.lanes) pool(glow, ax, g.s, l, 11, 4, h, h + 9.3, COOL, 0.55, lod === 0);
    for (const [u, v] of B.islands) {
      const p = at((u + v) / 2, -0.1);
      halo(glow, p[0], y + 2.1, p[1], 2.2, WARM, 0.4);
      if (lod === 0) out.block({ x: p[0], z: p[1], yaw: g.yaw, w: 1.4, d: 3, y0: y - 0.2, y1: y + 2.8 });
    }
    QUEUE.forEach(([id, l, z], i) => {
      const p = at(B.lanes[l], z);
      out.inst(id, p[0], y + g.g * z, p[1], g.yaw, 1, hashN(g.e.id, i) % 9999);
    });
  }
  shine(glow, g, lod);
  const b = at(g.main ? -h - 1.2 : -h + 0.6, g.main ? 2.3 : -0.1);
  halo(glow, b[0], y + (g.main ? 2.2 : 2), b[1], 2.2, WARM, 0.45);
  if (lod === 0) {
    out.block({ x: b[0], z: b[1], yaw: g.yaw, w: 1.2, d: 2.6, y0: y - 0.3, y1: y + 2.8 });
    const p = at(0, -3.4),
      q = at(0, 3.4);
    for (const v of [p, q]) for (const x of [-h - 1.6, h + 1.6]) out.inst('sign_clear', v[0] + x * c, y, v[1] - x * s);
  }
}

// ------------------------------------------------------------------------------------------------ parking areas
const CARS = [
    ['car_kei', 'car_compact', 'car_wagon', 'car_sedan', 'car_suv', 'van_delivery', 'van_passenger'],
    [3, 4, 4, 3, 3, 1.5, 1],
  ],
  BIG = [
    ['truck_box', 'truck_trailer', 'bus_coach', 'truck_tanker'],
    [4, 3, 1.4, 1],
  ],
  LEN = { truck_box: 8.5, truck_trailer: 16.5, bus_coach: 12, truck_tanker: 16.5 };
/**
 * The deck is 17 m wide: the lane in the middle, 5.5 m of bays on each side. The roads layer paints a line across the bays every 6 m from 6.6 m on (missing when the
 * edge has a field pk): cars stand two to a field on the left, lorries along three fields on the right, the house takes the four fields in the middle of the left side.
 */
function park(mb, q, lod, out) {
  const { e, L } = q,
    h = e.w / 2,
    own = Array.isArray(e.pk),
    f = Math.floor((L - 13.2 + 0.01) / 6),
    at = (s, d, dy = 0) => {
      const p = pointOn(e.p, s, d);
      return [p.x, p.y + dy, p.z];
    },
    rng = new Rng(hashStr(q.name + (e.id % 2))),
    yawAt = (s) => {
      const p = pointOn(e.p, s);
      return Math.atan2(p.dx, p.dz);
    };
  const mid = Math.floor(f / 2),
    h0 = mid - 2,
    h1 = mid + 2,
    S = (k) => 6.6 + 6 * k,
    sh = (S(h0) + S(h1)) / 2,
    H = { ...(({ x, y, z, dx, dz }) => ({ x, y, z, yaw: Math.atan2(dx, dz), g: 0 }))(pointOn(e.p, sh)) };
  H.g = (at(sh + 6, 0)[1] - at(sh - 6, 0)[1]) / 12;
  const line = (s0, s1, d0, d1) =>
    mb.quad(at(s0, d0, LAYER.MARKING), at(s1, d0, LAYER.MARKING), at(s1, d1, LAYER.MARKING), at(s0, d1, LAYER.MARKING));
  if (lod === 0) {
    mb.use(0xf8f8f4, M.PLAIN);
    for (let k = 0; k < f; k++) {
      const house = k >= h0 && k < h1;
      if (!house) line(S(k) + 2.94, S(k) + 3.06, h - 5.4, h - 0.5);
      if (own && !(k > h0 && k < h1)) line(S(k) - 0.06, S(k) + 0.06, h - 5.4, h - 0.5);
      if (own && k % 3 === 0) line(S(k) - 0.06, S(k) + 0.06, 0.5 - h, 5.4 - h);
    }
    if (own) line(S(f) - 0.06, S(f) + 0.06, h - 5.4, h - 0.5);
  }
  if (lod < 2) {
    for (let k = 0; k < f; k++) {
      if (k >= h0 && k < h1) continue;
      for (const o of [1.5, 4.5]) {
        const on = rng.chance(0.72),
          id = rng.weighted(...CARS),
          back = rng.chance(0.65),
          sd = rng.i(1, 9999),
          s = S(k) + o + rng.f(-0.1, 0.1),
          p = at(s, h - 0.62 - 2.42);
        if (lod === 0) {
          mb.use(0xdde2e5, M.CONCRETE);
          inFrame(mb, { x: p[0], y: p[1], z: p[2], yaw: yawAt(s), g: H.g }, () => {
            for (const z of [-0.45, 0.45]) mb.box(1.72, 0, z - 0.28, 1.86, 0.11, z + 0.28);
          });
        }
        if (on) out.inst(id, p[0], p[1], p[2], yawAt(s) + (back ? -1 : 1) * (Math.PI / 2), 1, sd);
      }
    }
    for (let k = 0; k + 3 <= f; k += 3) {
      const on = rng.chance(0.8),
        id = rng.weighted(...BIG),
        sd = rng.i(1, 9999),
        s = S(k) + 9 + rng.f(-0.4, 0.4),
        len = LEN[id],
        p = at(s, 2.0 + 2.05 - h);
      if (!on) continue;
      const y = yawAt(s);
      out.inst(id, p[0], p[1], p[2], y, 1, sd);
      if (lod === 0) out.block({ x: p[0], z: p[2], yaw: y, w: 2.5, d: len, y0: p[1], y1: p[1] + 3.6 });
    }
  }
  const x0 = h - 5.15,
    x1 = h - 0.2,
    zz = (6 * (h1 - h0)) / 2 - 0.2,
    F = 0.16;
  inFrame(mb, H, () => {
    if (lod < 2) mb.use(0xe2d8c8, M.PAVING).box(x0, 0, -zz, x1, F, zz, 'xYzZ');
    if (lod === 0) {
      mb.use(0xdde2e5, M.CONCRETE).box(x0 - 0.14, 0, -zz - 0.02, x0, F + 0.02, zz + 0.02, 'xYzZ');
      mb.use(0xf0ce4a).box(x0 + 0.35, F + 0.014, -zz + 0.6, x0 + 0.65, F + 0.014, zz - 0.6, 'Y');
    }
    serviceHouse(mb, lod, h - 4.35, h - 0.42, lod === 2 ? 0 : F);
    if (lod === 0) {
      for (const [a, b] of [
        [4.1, 1.6],
        [zz - 1.7, 1.3],
      ]) {
        mb.use(0xc9a889, M.STONE)
          .box(x1 - 2.2, F, a, x1 - 0.5, F + 0.45, a + b, 'xXzZ')
          .use(0x6fb45c, M.LEAVES)
          .box(x1 - 2.1, F, a + 0.1, x1 - 0.6, F + 0.52, a + b - 0.1, 'xXYzZ');
      }
    }
  });
  const c = Math.cos(H.yaw),
    s = Math.sin(H.yaw),
    W = (x, z) => [H.x + x * c + z * s, H.y + H.g * z + F, H.z - x * s + z * c],
    put = (id, x, z, yaw, sc = 1, seed = 0) => {
      const p = W(x, z);
      out.inst(id, p[0], p[1], p[2], H.yaw + yaw, sc, seed);
    },
    IN = -Math.PI / 2;
  if (lod < 2) {
    put('vending_trio', x1 - 0.75, 7.9, IN);
    put('vending_pair', x1 - 0.75, 10.4, IN);
    put('tree_round_s', x1 - 1.35, 4.9, 0, 0.62, 3);
    put('lamp_slim', x0 + 0.95, 6.6, IN);
    put('lamp_slim', x0 + 0.95, -zz + 0.5, IN);
  }
  if (lod === 0) {
    put('bench', x0 + 1.7, 5.0, IN);
    put('bench', x0 + 1.7, 8.2, IN);
    put('bin_round', x0 + 1.7, 9.7, IN);
    put('phone_booth', x1 - 0.8, -zz + 0.65, IN);
    const b = W(h - 1.95, -3.7);
    out.block({ x: b[0], z: b[2], yaw: H.yaw, w: 2.9, d: 12.6, y0: b[1] - 0.2, y1: b[1] + 3.3 });
    const v = W(x1 - 0.75, 8.6);
    out.block({ x: v[0], z: v[2], yaw: H.yaw, w: 0.9, d: 4.6, y0: v[1], y1: v[1] + 1.9 });
  }
  if (lod < 2) {
    const k = 3.2,
      p = at(k, h - 1.5);
    inFrame(mb, { x: p[0], y: p[1], z: p[2], yaw: yawAt(k), g: 0 }, () => parkingSign(mb, lod, q.name, -1));
  }
  const glow = out.mesh('glow'),
    ax = axis(e.p, e.ja, e.jb);
  pool(glow, ax, sh, h - 5, 14, 6, -h + 0.1, h - 0.1, WARM, 0.5, lod === 0);
  for (const z of [-7, -1, 7.5]) {
    const p = W(x0 + 0.9, z);
    halo(glow, p[0], p[1] + 2.4, p[2], 3, WARM, 0.45);
  }
}
const DRAW = {
  phone: (mb, o, lod) => phone(mb, lod),
  camera: (mb, o, lod) => camera(mb, lod, -o.side),
  board: (mb, o, lod) => messageBoard(mb, lod, o, -1),
  approach: (mb, o, lod) => approachSign(mb, lod, ['toll', 'v40']),
  post: (mb, o) => delineator(mb, o.side * 0.06, 0, o.side > 0),
};
const LOD1 = new Set(['board', 'camera']);
export default {
  lods: [0, 1, 2],
  build(t, lod, out) {
    const P = planOf(t),
      mb = out.mesh('city');
    mb.setSeed(11);
    for (const e of t.edges) if (e.plaza?.p) plazaDeck(t, e, lod, out);
    for (const g of P.gates) if (t.inCell(g.ox, g.oz)) gate(mb, g, lod, out);
    for (const q of P.parks) if (t.inCell(q.ox, q.oz)) park(mb, q, lod, out);
    if (lod === 2) return;
    for (const o of P.kit) {
      if ((lod && !LOD1.has(o.k)) || !t.inCell(o.ox, o.oz)) continue;
      inFrame(mb, o, () => DRAW[o.k](mb, o, lod));
      if (o.k === 'board' || o.k === 'phone')
        halo(
          out.mesh('glow'),
          o.x,
          o.y + (o.k === 'phone' ? 2.4 : 6.2),
          o.z,
          o.k === 'phone' ? 1 : 1.6,
          o.k === 'phone' ? 0xbff5d0 : AMBER,
          0.35,
        );
    }
  },
};
