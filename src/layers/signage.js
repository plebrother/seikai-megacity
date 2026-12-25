// Road signs and wayfinding. planSigns() decides once per tile what stands where (pure data, also useful to keep trees and lamps away
// from the boards), build() draws the items of one cell. Every item addresses a driver heading (hx, hz); with left-hand traffic its pole
// stands on the left of that heading, off the lanes, and overhead boards keep 5.2 m of clearance.
import {
  ROADS as R,
  ROAD_LIST,
  NODE_KIND as K,
  NODE_CTRL as C,
  ZONES as Z,
  zoneOf,
  LAYER,
} from '../../core/constants.js';
import { pointOn } from '../../core/lanes.js';
import { len3 } from '../../core/ribbon.js';
import { segInt } from '../../core/geo.js';
import { hash01, hashN, hashStr } from '../../core/rng.js';
import { cell, placeIndex, canWrite, PLACES, STREET_NAMES } from '../../core/roadsignatlas.js';
import { DISTRICTS, EXPRESSWAYS, RIVERS, RIDGES, COAST } from '../../plan/masterplan.js';
import { districtAt, nearestDistrict } from '../../core/districts.js';
import { skyHit } from './skywalks-clear.js';
let entrances = null;
try {
  entrances = (await import('./extras.js')).stationEntrances;
} catch {
  /* no metro layer: nothing to keep clear */
}
import { ownStreet } from './streetscape-geom.js';
import { inPier } from './structures-viaduct-piers.js';
import {
  print,
  digits,
  plate,
  letters,
  signPost,
  board,
  mast,
  portal,
  pole,
  nameFlag,
  blockPlate,
  stationTotem,
  props as SIGN_PROPS,
} from '../props/signs3d.js';

const NUM = ['', '一', '二', '三', '四', '五', '六', '七', '八'],
  ALPHA = Math.PI / 180;
const V = [20, 30, 40, 50, 60, 80, 100],
  speedKey = (v) => 'v' + V.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));

// ------------------------------------------------------------------------------------------------ places and directions
const seaAt = (() => {
  const c = COAST;
  return (x, z) => {
    for (let i = 1; i < c.length; i++)
      if (x <= c[i][0]) {
        const a = c[i - 1],
          b = c[i],
          t = (x - a[0]) / (b[0] - a[0] || 1);
        return z > a[1] + (b[1] - a[1]) * t + 250;
      }
    return false;
  };
})();
export { nearestDistrict };
const here = (t, x, z) => districtAt(t, x, z) || nearestDistrict(x, z);
/** Quarter number of a place inside its district: 1 to 4 around the anchor, 5 to 8 further out. */
export function chome(d, x, z) {
  const a = (Math.atan2(z - d.z, x - d.x) / Math.PI + 1) * 2;
  return 1 + (Math.floor(a) & 3) + (Math.hypot(x - d.x, z - d.z) > d.r * 0.55 ? 4 : 0);
}
const quarter = (t, x, z) => {
  const d = here(t, x, z);
  return `${d.zh}${NUM[chome(d, x, z)]}丁目`;
};
/** Best known district reached from (x, z) along the unit direction (hx, hz): near the axis, not too far, prominent. */
export function districtToward(x, z, hx, hz, skip = []) {
  let best = null,
    bs = 1e9;
  for (const d of DISTRICTS) {
    if (d.zone === 'AIRPORT' || d.zone === 'RESORT' || skip.includes(d.id)) continue;
    const dx = d.x - x,
      dz = d.z - z,
      l = Math.hypot(dx, dz);
    if (l < Math.max(700, d.r * 0.75) || l > 14000) continue;
    const c = (dx * hx + dz * hz) / l;
    if (c < 0.72) continue;
    const s = ((l + 600) * (1 + 6 * (1 - c))) / (0.35 + d.p);
    if (s >= bs) continue;
    let wet = 0;
    for (let i = 1; i < 8; i++) if (seaAt(x + (dx * i) / 8, z + (dz * i) / 8)) wet++;
    if (wet > 1) continue;
    bs = s;
    best = d;
  }
  return best;
}
const LINES = EXPRESSWAYS.map((e) => {
  // polyline with arc positions, and the districts along it
  const p = e.closed ? [...e.pts, e.pts[0]] : e.pts,
    a = [0];
  for (let i = 1; i < p.length; i++) a.push(a[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  return { e, p, a, L: a[a.length - 1], idx: placeIndex(e.id) };
});
function project(l, x, z) {
  let b = { d: 1e9, s: 0, tx: 1, tz: 0 };
  for (let i = 1; i < l.p.length; i++) {
    const [ax, az] = l.p[i - 1],
      dx = l.p[i][0] - ax,
      dz = l.p[i][1] - az,
      q = dx * dx + dz * dz || 1,
      t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / q)),
      d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < b.d) {
      const n = Math.sqrt(q);
      b = { d, s: l.a[i - 1] + n * t, tx: dx / n, tz: dz / n };
    }
  }
  return b;
}
for (const l of LINES)
  l.stops = DISTRICTS.map((d) => ({ d, q: project(l, d.x, d.z) }))
    .filter((o) => o.q.d < Math.max(1300, o.d.r))
    .map((o) => ({ id: o.d.id, s: o.q.s, p: o.d.p }));
/** Expressway an edge belongs to: by its name, otherwise the closest line of the plan. */
export function expresswayOf(name, x, z) {
  let l = name
    ? LINES.find((q) => q.e.zh === name || q.e.id === name) || LINES.find((q) => String(name).includes(q.e.zh))
    : null;
  if (!l) {
    let b = 700;
    for (const q of LINES) {
      const d = project(q, x, z).d;
      if (d < b) {
        b = d;
        l = q;
      }
    }
  }
  return l || null;
}
/** Districts ahead on an expressway: [{ id, km }], nearest first. */
function ahead(l, x, z, hx, hz, n) {
  const q = project(l, x, z),
    dir = q.tx * hx + q.tz * hz >= 0 ? 1 : -1,
    out = [],
    want = [1500, 5500, 12000];
  const c = l.stops
    .map((o) => {
      let g = (o.s - q.s) * dir;
      if (l.e.closed) g = ((g % l.L) + l.L) % l.L;
      return { id: o.id, g, p: o.p };
    })
    .filter((o) => o.g > 1200 && (!l.e.closed || o.g < l.L * 0.6))
    .sort((a, b) => a.g - b.g);
  for (const w of want) {
    if (out.length >= n) break;
    let b = null;
    for (const o of c)
      if (
        o.g >= w &&
        o.g < w * 2.2 + 1500 &&
        !out.some((k) => k.id === o.id) &&
        (!b || o.p - o.g / 20000 > b.p - b.g / 20000)
      )
        b = o;
    if (b) out.push(b);
  }
  if (dir < 0 && l.e.id[0] === 'R' && out.length < n && q.s > 2500) out.push({ id: 'centre', g: q.s }); // radial routes start at the inner ring
  return out.sort((a, b) => a.g - b.g).map((o) => ({ id: o.id, km: Math.max(1, Math.round(o.g / 1000)) }));
}
/** Places announced by pictogram on the main roads around them. */
const GATES = DISTRICTS.filter((d) => d.zone === 'AIRPORT' || d.zone === 'PORT').map((d) => ({
  x: d.x,
  z: d.z,
  r: d.r,
  key: d.zone === 'AIRPORT' ? 'airport' : 'port',
}));
const place = (id) => placeIndex(typeof id === 'number' ? 'd' + id : id);

// ------------------------------------------------------------------------------------------------ street names
const isExp = (s) => LINES.some((l) => String(s).includes(l.e.zh));
/** Name as it can be printed: the real one when all characters exist, a fixed stand-in otherwise, '' for unnamed roads. */
export function printableName(s) {
  if (!s || isExp(s)) return '';
  const t = [...String(s).toUpperCase().replace(/\s+/g, '')].slice(0, 8).join('');
  return canWrite(t) ? t : STREET_NAMES[hashStr(String(s)) % STREET_NAMES.length];
}
const routeShield = (e) =>
  !e.nm || isExp(e.nm)
    ? null
    : e.cls === R.TRUNK || e.cls === R.BOULEVARD
      ? '#N' + (1 + (hashStr(e.nm) % 14))
      : '#P' + [4, 8, 15, 23, 36, 52][hashStr(e.nm) % 6];

// ------------------------------------------------------------------------------------------------ plan of one tile
const URBAN = (z) => zoneOf(z).urban,
  num = Number.isFinite;
class Plan {
  constructor(t) {
    this.t = t;
    this.items = [];
    this.E = t.edgeById;
    this.N = new Map((t.meta.nodes || []).map((n) => [n.id, n]));
    this.L = new Map();
    this.box = [];
    this.over = [];
    this.tracks = (t.meta.rail || []).filter(
      (r) => r.st === 'G' && r.kind !== 'tram' && r.kind !== 'monorail' && r.p?.length > 1,
    );
    for (const e of t.meta.edges || []) {
      const p = e.p;
      if (!p || p.length < 2 || !num(e.w) || !ROAD_LIST[e.cls] || p.some((q) => !num(q[0]) || !num(q[1]) || !num(q[2])))
        continue;
      const l = len3(p);
      if (l < 1) continue;
      this.L.set(e.id, l);
      let x0 = 1e9,
        z0 = 1e9,
        x1 = -1e9,
        z1 = -1e9;
      for (const q of p) {
        x0 = Math.min(x0, q[0]);
        x1 = Math.max(x1, q[0]);
        z0 = Math.min(z0, q[2]);
        z1 = Math.max(z1, q[2]);
      }
      const b = { e, p, h: e.w / 2, x0, z0, x1, z1 };
      if (e.st !== 'T') this.box.push(b);
      if (e.st === 'V' || e.st === 'B') this.over.push(b);
    }
    for (const r of t.meta.rail || [])
      if ((r.st === 'V' || r.st === 'B') && r.p?.length > 1) {
        let x0 = 1e9,
          z0 = 1e9,
          x1 = -1e9,
          z1 = -1e9;
        for (const q of r.p) {
          x0 = Math.min(x0, q[0]);
          x1 = Math.max(x1, q[0]);
          z0 = Math.min(z0, q[2]);
          z1 = Math.max(z1, q[2]);
        }
        this.over.push({ e: null, p: r.p, h: (r.tracks || 2) * 2.2 + 1.5, x0, z0, x1, z1 });
      }
  }
  /** Visits every ribbon of `list` within `pad` metres of (x, z): f(lateral distance to its axis, axis height, record). */
  near(list, x, z, pad, f) {
    for (const b of list) {
      const m = b.h + pad;
      if (x < b.x0 - m || x > b.x1 + m || z < b.z0 - m || z > b.z1 + m) continue;
      let d = 1e9,
        y = 0;
      for (let i = 1; i < b.p.length; i++) {
        const a = b.p[i - 1],
          c = b.p[i],
          dx = c[0] - a[0],
          dz = c[2] - a[2],
          q = dx * dx + dz * dz || 1,
          u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / q)),
          e = Math.hypot(x - a[0] - dx * u, z - a[2] - dz * u);
        if (e < d) {
          d = e;
          y = a[1] + (c[1] - a[1]) * u;
        }
      }
      if (d < m && f(d, y, b)) return true;
    }
    return false;
  }
  /** Free height above a road point (surface of the lowest deck above minus its assumed 2 m depth). */
  headroom(x, z, y, pad = 3) {
    let c = 99;
    this.near(this.over, x, z, pad, (d, yo) => {
      if (yo - y > 3) c = Math.min(c, yo - y - 2);
    });
    return c;
  }
  inRoad(x, z, y, own) {
    return this.near(this.box, x, z, 0, (d, yo, b) => b.e !== own && Math.abs(yo - y) < 3.5 && d < b.h - 0.25);
  }
  /** True when a side of an edge borders another carriageway at arc position s (no room for a post there). */
  joined(e, side, s, pad = 4) {
    return Array.isArray(e.op) && e.op.some((o) => o[0] === side && s > o[1] - pad && s < o[2] + pad);
  }
  /** Expressway decks may widen to an emergency bay around the middle of an edge (src/layers/structures-viaduct.js): keep out. */
  bay(e, s) {
    const L = this.L.get(e.id);
    return e.cls === R.EXPRESSWAY && L >= 90 && hashN(e.id, 77) % 4 === 0 && Math.abs(s - L / 2) < 27;
  }
  /** Lateral offset and base height of a pole beside an edge. side 1 = left of a to b. */
  shoulder(e, side) {
    const h = e.w / 2,
      sw = side > 0 ? e.swL : e.swR,
      up = e.st === 'V' || e.st === 'B';
    if (sw >= 1.2) return { off: h + 0.42, y: LAYER.SIDEWALK, base: -0.1 };
    if (sw > 0.4) return { off: h + sw / 2, y: LAYER.SIDEWALK, base: -0.1 };
    if (e.cls <= R.RAMP || up) return { off: h - 0.02, y: 0, base: up ? -0.3 : -0.8, rail: true }; // rises before the parapet, clear of the posts of noise walls (from h + 0.04 on), plates hang inwards over the shoulder
    if (e.cls === R.MOUNTAIN) return { off: h + 0.6, y: 0, base: -1 };
    return { off: h - Math.min(0.12, ROAD_LIST[e.cls].sh * 0.5), y: 0, base: -0.06 };
  }
  /** Spot beside edge e at arc s for traffic running in direction dir (1 = a to b); left = false takes the right side. */
  spot(e, s, dir, { left = true, off } = {}) {
    const side = left ? dir : -dir,
      o = this.shoulder(e, side),
      q = pointOn(e.p, s, side * (off ?? o.off));
    if (!num(q.x) || !num(q.y)) return null;
    return {
      x: q.x,
      z: q.z,
      y: q.y + o.y,
      base: o.base,
      ry: q.y,
      rail: !!o.rail,
      inw: left ? 1 : -1,
      hx: q.dx * dir,
      hz: q.dz * dir,
      e,
      s,
      dir,
      side,
    };
  }
  /** Follows an arm away from its node over plain joints up to `want` metres: { e, s, out, d }, or null when nothing >= min is free. */
  trace(n, arm, want, min = 0) {
    let acc = 0,
      a = arm,
      best = null;
    for (let g = 0; g < 12; g++) {
      const e = this.E.get(a.e),
        L = e && this.L.get(e.id);
      if (!L || e.st === 'T') break;
      const near = a.end ? e.tb : e.ta,
        far = a.end ? e.ta : e.tb,
        lo = acc + (near || 0) + 1,
        hi = acc + L - (far || 0) - (far > 0 ? 7 : 1),
        d = Math.min(want, hi);
      if (d >= lo && d >= min) best = { e, out: a.end ? -1 : 1, d, s: a.end ? L - (d - acc) : d - acc };
      if (want <= hi) break;
      acc += L;
      const o = this.N.get(a.end ? e.a : e.b);
      if (!o || o.arms?.length !== 2 || (o.k !== K.JOINT && o.poly)) break;
      const b = o.arms.find((q) => q.e !== e.id);
      if (!b || b.cls !== a.cls) break;
      a = b;
    }
    return best;
  }
  /** Spot at distance d from a node for approaching (in) or leaving traffic; uses the arm direction when the edge is in another tile. */
  atArm(n, arm, d, approaching, left = true, off) {
    const t = this.trace(n, arm, d, 0);
    if (t) return Math.abs(t.d - d) > 6 ? null : this.spot(t.e, t.s, approaching ? -t.out : t.out, { left, off });
    if (this.E.has(arm.e) || !ROAD_LIST[arm.cls] || arm.st === 'T') return null;
    const side = left === approaching ? -1 : 1,
      o = this.shoulder({ ...arm, op: null }, side),
      l = side * (off ?? o.off),
      x = n.x + arm.dx * d + arm.dz * l,
      z = n.z + arm.dz * d - arm.dx * l,
      k = approaching ? -1 : 1;
    return {
      x,
      z,
      y: n.y + o.y,
      base: o.base - 0.2,
      ry: n.y,
      rail: !!o.rail,
      inw: left ? 1 : -1,
      hx: arm.dx * k,
      hz: arm.dz * k,
      e: null,
      s: 0,
      dir: k,
      side,
    };
  }
  /** Registers an item unless it would stand on a road or in another sign. */
  add(p, o) {
    if (!p || !(num(p.x) && num(p.y) && num(p.z) && num(p.hx) && num(p.hz) && num(o.w ?? 0))) return false;
    const r = o.r ?? 0.7;
    if (this.inRoad(p.x, p.z, p.ry, p.e)) return false;
    for (const q of this.items)
      if (
        Math.abs(q.x - p.x) < r + q.r &&
        Math.abs(q.z - p.z) < r + q.r &&
        Math.hypot(q.x - p.x, q.z - p.z) < r + q.r &&
        Math.abs(q.y - p.y) < 6
      )
        return false;
    const t = this.t;
    this.items.push({
      ...p,
      e: undefined,
      r,
      ox: Math.max(t.ox + 0.01, Math.min(t.ox + 499.99, p.x)),
      oz: Math.max(t.oz + 0.01, Math.min(t.oz + 499.99, p.z)),
      ...o,
    });
    return true;
  }
  sign(p, list, o = {}) {
    return this.add(p, { k: 'sign', list, low: p?.rail ? 1.35 : 2, ...o });
  }
}

/** Arms whose drivers must stop or give way at a node without signals: the weaker roads, or the ending road of a tee. */
export function yieldingArms(n) {
  const A = n.arms.map((a, i) => ({ a, i, pr: ROAD_LIST[a.cls]?.pr ?? 0 })),
    m = Math.max(...A.map((q) => q.pr));
  let w = A.filter((q) => q.pr < m);
  if (!w.length && A.length > 2) {
    let b = null,
      bd = 2;
    for (let i = 0; i < A.length; i++)
      for (let j = i + 1; j < A.length; j++) {
        const d = A[i].a.dx * A[j].a.dx + A[i].a.dz * A[j].a.dz - ((A[i].a.w || 0) + (A[j].a.w || 0)) * 0.004;
        if (d < bd - 1e-6) {
          bd = d;
          b = [i, j];
        }
      }
    w = A.filter((q) => !b.includes(q.i));
  }
  return w.filter((q) => q.a.li > 0).map((q) => q.i);
}
/** Sorts the exits of a junction for one approach: { l, u, r } arm indices or -1. */
function turns(n, i) {
  const h = n.arms[i],
    hx = -h.dx,
    hz = -h.dz,
    o = { l: -1, u: -1, r: -1 },
    s = { l: 1e9, u: 1e9, r: 1e9 };
  n.arms.forEach((a, j) => {
    if (j === i || !(a.lo > 0) || (a.cls > R.STREET && a.cls !== R.MOUNTAIN && a.cls !== R.INDUSTRIAL)) return;
    const g = Math.atan2(a.dz * hx - a.dx * hz, a.dx * hx + a.dz * hz) / ALPHA,
      k = Math.abs(g) < 40 ? 'u' : Math.abs(g) > 145 ? null : g < 0 ? 'l' : 'r';
    if (!k) return;
    const e = Math.abs(k === 'u' ? g : Math.abs(g) - 90);
    if (e < s[k]) {
      s[k] = e;
      o[k] = j;
    }
  });
  return o;
}

function junction(P, n) {
  const T = P.t,
    A = n.arms,
    z = T.zone(n.x, n.z),
    named = A.map((a) => printableName(P.E.get(a.e)?.nm)),
    H = (k) => hash01(n.id, k);
  let blockAt = null;
  // stop and give way, with the crossing sign for the priority road
  if (n.c === C.STOP || n.c === C.YIELD) {
    const w = yieldingArms(n);
    w.forEach((i, q) => {
      const p = P.atArm(n, A[i], A[i].t + 1.3, true),
        blk = q === 0 && URBAN(z) && H(3) < 0.55;
      if (
        P.sign(p, [[n.c === C.STOP ? 'stop' : 'slow', 0.62]], {
          block: blk ? quarter(T, n.x, n.z) + (1 + (hashN(n.id, 9) % 38)) : '',
        }) &&
        blk
      )
        blockAt = p;
    });
    A.forEach((a, i) => {
      if (!w.includes(i) && a.li > 0 && (a.cls === R.AVENUE || a.cls === R.COLLECTOR) && H(20 + i) < 0.5)
        P.sign(P.atArm(n, a, a.t + 1.5, true), [['crosswalk', 0.62]]);
    });
  }
  // one-way streets: arrow along the street at its entrance, no entry at its exit; lanes for pedestrians
  A.forEach((a, i) => {
    if (a.cls <= R.RAMP) return;
    if (a.cls === R.PEDESTRIAN) {
      if (H(30 + i) < 0.8 && !ownStreet(P.E.get(a.e)))
        P.sign(P.atArm(n, a, a.t + 1.2, false), [
          ['peds_only', 0.56],
          ['#步行街', 0.56],
        ]);
      return;
    }
    if (!(a.li > 0) && a.lo > 0 && A.length > 2) P.add(P.atArm(n, a, a.t + 1.6, false), { k: 'oneway' });
    if (a.li > 0 && !(a.lo > 0) && A.length > 2) {
      P.sign(P.atArm(n, a, a.t + 1.3, false), [
        ['no_entry', 0.6],
        ...(a.cls >= R.LANE && H(33 + i) < 0.5 ? [['#自行车除外', 0.5]] : []),
      ]);
      if (a.w > 6) P.sign(P.atArm(n, a, a.t + 1.3, false, false), [['no_entry', 0.6]]);
    }
  });
  const corner = (d, k) => {
    // outer edge of the sidewalk between two neighbouring arms
    const s = A.map((a, i) => ({ a, i, g: Math.atan2(a.dz, a.dx) })).sort((u, v) => u.g - v.g),
      m = s.length;
    for (let q = 0; q < m; q++) {
      const u = s[(q + k) % m],
        v = s[(q + k + 1) % m],
        g = ((v.g - u.g) / ALPHA + 720) % 360;
      if (g < 55 || g > 125 || u.a.swR < 1.2 || v.a.swL < 1.2 || u.a.cls <= R.RAMP) continue;
      const p = P.atArm(n, u.a, u.a.t + d, false, false, u.a.w / 2 + u.a.swR - 0.32);
      if (p) return { p, u, v };
    }
    return null;
  };
  if (n.c === C.SIGNAL) {
    const c = corner(1.1, hashN(n.id, 5) % A.length);
    if (c) {
      const u = named[c.u.i],
        v = named[c.v.i];
      const f = [];
      if (u) f.push({ s: u, dx: c.u.a.dx, dz: c.u.a.dz });
      if (v && v !== u) f.push({ s: v, dx: -c.v.a.dx, dz: -c.v.a.dz });
      f.push({ s: quarter(T, n.x, n.z), dx: -c.v.a.dx, dz: -c.v.a.dz });
      if (
        P.add(c.p, { k: 'names', flags: f, block: URBAN(z) ? quarter(T, n.x, n.z) + (1 + (hashN(n.id, 9) % 38)) : '' })
      )
        blockAt = c.p;
    }
    A.forEach((a, i) => {
      if (a.li > 0) approach(P, n, i);
    });
  }
  if (!blockAt && URBAN(z) && A.length > 2 && H(4) < 0.4) {
    const c = corner(1.5, hashN(n.id, 6) % A.length);
    if (c) P.add(c.p, { k: 'block', block: quarter(T, n.x, n.z) + (1 + (hashN(n.id, 9) % 38)), r: 0.5 });
  }
  // speed limit where the road class changes, expressway entrances
  A.forEach((a, i) => {
    if (!(a.lo > 0)) return;
    const c = ROAD_LIST[a.cls];
    if (!c) return;
    if (a.cls === R.RAMP) {
      const e = P.E.get(a.e),
        l = expresswayOf(e?.nm, n.x, n.z);
      if (l && A.some((q) => q.cls > R.RAMP)) {
        P.add(P.atArm(n, a, (a.t || 0) + 9, false), { k: 'entry', line: l.e.id, r: 1.2 });
        P.sign(P.atArm(n, a, (a.t || 0) + 15, false), [
          ['no_bikes', 0.55],
          ['no_peds', 0.55],
        ]);
      }
      return;
    }
    if (!A.some((q, j) => j !== i && q.li > 0 && q.cls > R.RAMP && Math.abs((ROAD_LIST[q.cls]?.v ?? c.v) - c.v) >= 10))
      return;
    const low = a.cls >= R.STREET && a.cls !== R.MOUNTAIN && a.cls !== R.INDUSTRIAL;
    if (H(40 + i) > (low ? 0.3 : a.cls === R.COLLECTOR ? 0.6 : 1) || a.cls === R.ALLEY) return;
    const res = z === Z.RES_LOW || z === Z.RES_MID || z === Z.SUBURB || z === Z.OLDTOWN;
    P.sign(P.atArm(n, a, a.t + 13, false), [[speedKey(c.v), 0.6], ...(low && res ? [['#学校区域', 0.55]] : [])]);
  });
  // bridges and tunnels start here: river name, tunnel name
  A.forEach((a, i) => {
    if (a.st !== 'T' && a.st !== 'B') return;
    const f = A.find((q, j) => j !== i && q.st !== a.st && q.li > 0 && q.dx * a.dx + q.dz * a.dz < -0.6);
    if (!f || a.lo <= 0) return;
    const e = P.E.get(a.e);
    if (a.st === 'T') {
      const g = RIDGES.map((r) => ({ r, d: Math.min(...r.pts.map((p) => Math.hypot(p[0] - n.x, p[1] - n.z))) })).sort(
          (x, y) => x.d - y.d,
        )[0],
        own = printableName(e?.nm),
        s = own.includes('隧') ? own : (g && g.d < 3500 ? g.r.zh : nearestDistrict(n.x, n.z).zh) + '隧道';
      P.add(P.atArm(n, f, (f.t || 0) + 14, true), { k: 'plate', text: s, r: 1.2 });
      return;
    }
    let b = null,
      bd = 420;
    const qx = n.x + a.dx * 40,
      qz = n.z + a.dz * 40;
    for (const r of RIVERS)
      for (let k = 1; k < r.pts.length; k++) {
        const p = r.pts[k - 1],
          q = r.pts[k],
          dx = q[0] - p[0],
          dz = q[1] - p[1],
          u = Math.max(0, Math.min(1, ((qx - p[0]) * dx + (qz - p[1]) * dz) / (dx * dx + dz * dz))),
          d = Math.hypot(qx - p[0] - dx * u, qz - p[1] - dz * u);
        if (d < bd) {
          bd = d;
          b = r;
        }
      }
    const own = printableName(e?.nm),
      text = own.endsWith('桥') ? own : '';
    if ((b || text) && f.cls <= R.COLLECTOR && f.cls > R.RAMP)
      P.add(P.atArm(n, f, (f.t || 0) + 5, true), { k: 'river', id: b?.id, text, r: 1 });
  });
}

/** Direction board 60 to 100 m before a signalled junction. */
function approach(P, n, i) {
  const a = n.arms[i];
  if (a.cls !== R.TRUNK && a.cls !== R.BOULEVARD && a.cls !== R.AVENUE) return;
  const g = turns(n, i),
    t = P.trace(n, a, 64 + 34 * hash01(n.id, i, 50), Math.max(32, a.t + 14));
  if (!t) return;
  const d = {},
    skip = [nearestDistrict(n.x, n.z).id];
  for (const k of ['u', 'l', 'r']) {
    const j = g[k];
    if (j < 0) continue;
    const b = n.arms[j];
    if (b.cls === R.RAMP) {
      const l = expresswayOf(P.E.get(b.e)?.nm, n.x, n.z);
      if (l) d[k] = { i: l.idx, green: true };
      continue;
    }
    const q = districtToward(n.x, n.z, b.dx, b.dz, skip);
    if (q) {
      skip.push(q.id);
      d[k] = { i: place(q.id) };
    }
  }
  if (!d.l && !d.r) return;
  const own = P.E.get(a.e),
    it = { k: 'dir', big: true, d, shield: own && routeShield(own), f: a.cls === R.AVENUE ? 1 : 1.15, r: 1.2 };
  for (const back of [0, 12, -14]) {
    const s = t.s + back * t.out,
      L = P.L.get(t.e.id);
    if (s < t.e.ta + 3 || s > L - t.e.tb - 3 || (a.end === (t.out > 0 ? 0 : 1) && t.d + back < 30)) continue;
    const p = P.spot(t.e, s, -t.out);
    if (p && !p.rail && P.headroom(p.x, p.z, p.ry, 6) > 9 && P.add(p, it)) break;
  }
  if (own?.cls <= R.BOULEVARD && hash01(n.id, i, 51) < 0.5) P.sign(P.atArm(n, a, a.t + 9, true), [['no_uturn', 0.6]]);
}

/** Overhead and roadside signs of expressway forks and merges. */
function interchange(P, n) {
  const A = n.arms,
    main = (f) => A.filter((a) => a.cls === R.EXPRESSWAY && f(a)).sort((a, b) => (b.w || 0) - (a.w || 0)),
    dot = (a, b) => a.dx * b.dx + a.dz * b.dz,
    leftOf = (h, a) => {
      const e = P.E.get(a.e),
        q = e && P.L.has(e.id) ? e.p[a.end ? e.p.length - 1 : 0] : null,
        l = q ? (q[0] - n.x) * h.z - (q[2] - n.z) * h.x : 0;
      return Math.abs(l) > 0.6 ? l > 0 : a.dx * h.z - a.dz * h.x > 0;
    };
  if (n.k === K.DIVERGE) {
    const m = main((a) => a.li > 0)[0],
      o = A.filter((a) => a.lo > 0 && a !== m);
    if (!m || o.length < 2) return;
    const go = o.slice().sort((a, b) => dot(a, m) - dot(b, m) + ((a.cls === R.RAMP) - (b.cls === R.RAMP)) * 3)[0],
      br = o.find((a) => a !== go),
      h = { x: -m.dx, z: -m.dz },
      left = leftOf(h, br),
      own = P.E.get(m.e),
      l = expresswayOf(own?.nm, n.x, n.z);
    // where does the branch lead: follow it to another expressway, otherwise it is an exit to the district below
    let x = n.x,
      z = n.z,
      a = br,
      to = null;
    for (let g = 0; g < 12; g++) {
      const e = P.E.get(a.e);
      if (!e || !P.L.has(e.id)) break;
      const other = e.nm && LINES.find((q) => e.nm.includes(q.e.zh));
      if (other && other !== l) {
        to = other;
        break;
      }
      const q = P.N.get(a.end ? e.a : e.b);
      [x, , z] = e.p[a.end ? 0 : e.p.length - 1];
      if (!q) break;
      const c = (q.arms || []).filter((k) => k.e !== e.id && k.lo > 0),
        y = c.find((k) => k.cls === R.EXPRESSWAY);
      if (y) {
        const w = expresswayOf(P.E.get(y.e)?.nm, q.x, q.z);
        if (w && w !== l) to = w;
        break;
      }
      if (c.length !== 1) break;
      a = c[0];
    }
    const text = P.E.get(br.e)?.nm || '',
      dst = to
        ? to.idx
        : place((DISTRICTS.find((d) => text.includes(d.zh)) || nearestDistrict(x + br.dx * 150, z + br.dz * 150)).id),
      exit = l ? Math.round(project(l, n.x, n.z).s / 1000) + 1 : 1,
      info = {
        left,
        to: to?.e.id || null,
        dst,
        exit,
        line: l?.e.id || null,
        next: l
          ? ahead(l, n.x, n.z, h.x, h.z, 3)
              .filter((q) => place(q.id) !== dst)
              .slice(0, 2)
          : [],
      };
    let last = 1e9;
    for (const [want, min] of [
      [330, 130],
      [45, 18],
    ]) {
      const t = P.trace(n, m, want, min);
      if (!t || last - t.d < 80) continue;
      last = t.d;
      gantry(P, t, {
        k: 'exit',
        ...info,
        dist: want < 60 ? 0 : t.d >= 100 ? Math.round(t.d / 50) * 50 : Math.round(t.d / 10) * 10,
      });
    }
    if (br.cls === R.RAMP) {
      const t = P.trace(n, br, 38, 8);
      if (t)
        for (const lf of [true, false]) {
          const p = P.spot(t.e, t.s, t.out, { left: lf });
          if (p && !P.joined(t.e, p.side, t.s) && P.sign(p, [['v40', 0.7]])) break;
        }
    }
  } else if (n.k === K.MERGE) {
    const m = main((a) => a.lo > 0)[0],
      ins = A.filter((a) => a.li > 0 && a !== m);
    if (!m || ins.length < 2) return;
    const thru = ins.slice().sort((a, b) => dot(a, m) - dot(b, m) + ((a.cls === R.RAMP) - (b.cls === R.RAMP)) * 3)[0],
      br = ins.find((a) => a !== thru),
      left = leftOf({ x: m.dx, z: m.dz }, br);
    const warn = (arm, want, key) => {
      const t = P.trace(n, arm, want, 12);
      if (t)
        for (const lf of [true, false]) {
          const p = P.spot(t.e, t.s, -t.out, { left: lf });
          if (
            p &&
            !P.joined(t.e, p.side, t.s) &&
            P.sign(p, [
              [key, 0.9],
              ['#合流注意', 0.86],
            ])
          )
            break;
        }
    };
    warn(thru, 140, left ? 'merge_l' : 'merge_r');
    warn(br, 70, left ? 'merge_r' : 'merge_l');
    const t = P.trace(n, m, 170, 40),
      l = t && expresswayOf(t.e.nm, n.x, n.z),
      list = l ? ahead(l, n.x, n.z, m.dx, m.dz, 3) : [];
    if (list.length) gantry(P, { ...t, out: -t.out }, { k: 'route', line: l.e.id, list });
  }
}
/** Puts an overhead structure at a traced spot; t.out points away from the node, traffic runs against it. */
function gantry(P, t, o) {
  for (const b of [0, 10, -10, 22, 34]) {
    const s = t.s + b * t.out,
      e = t.e,
      dir = -t.out;
    if (s < e.ta + 1 || s > P.L.get(e.id) - e.tb - 1 || t.d + b < 10 || P.bay(e, s)) continue;
    const q = pointOn(e.p, s, 0);
    if (!num(q.x) || P.headroom(q.x, q.z, q.y, e.w / 2) < 9.3) continue;
    const l = !P.joined(e, dir, s, 1),
      r = !P.joined(e, -dir, s, 1),
      h = e.w / 2 + 0.68;
    if (!l && !r) continue;
    const at = (d) => pointOn(e.p, s, d),
      pl = at(dir * h),
      pr = at(-dir * h);
    if ((l && P.inRoad(pl.x, pl.z, q.y, e)) || (r && P.inRoad(pr.x, pr.z, q.y, e))) continue;
    if (
      P.add(
        {
          x: q.x,
          z: q.z,
          y: q.y,
          ry: q.y,
          base: e.st === 'V' || e.st === 'B' ? -0.55 : -0.9,
          hx: q.dx * dir,
          hz: q.dz * dir,
          e,
        },
        { ...o, big: true, w: e.w, l, r: 4, rr: r, deck: e.st === 'V' || e.st === 'B' },
      )
    )
      return true;
  }
  return false;
}

function along(P, e) {
  const L = P.L.get(e.id);
  if (!L || e.st === 'T') return;
  const T = P.t,
    c = ROAD_LIST[e.cls],
    H = (k) => hash01(e.id, k),
    s0 = (e.ta || 0) + 1,
    s1 = L - (e.tb || 0) - 1,
    free = s1 - s0,
    mid = pointOn(e.p, L / 2),
    z = T.zone(mid.x, mid.z),
    dirs = [e.lf > 0 ? 1 : 0, e.lb > 0 ? -1 : 0].filter(Boolean);
  if (free < 8) return;
  if (e.cls === R.EXPRESSWAY) {
    // kilometre posts, repeated speed limit
    const l = expresswayOf(e.nm, mid.x, mid.z),
      dir = dirs[0] || 1;
    const sk = L * 0.14,
      qk = pointOn(e.p, sk);
    if (l && !P.joined(e, dir, sk))
      P.add(P.spot(e, sk, dir), { k: 'km', text: (project(l, qk.x, qk.z).s / 1000).toFixed(1), r: 0.5 });
    if (H(1) < 0.12 && free > 60 && !P.joined(e, dir, L * 0.2)) P.sign(P.spot(e, L * 0.2, dir), [[speedKey(c.v), 0.9]]);
    return;
  }
  bends(P, e, s0, s1, dirs);
  if (e.cls === R.RAMP) return;
  const g = (e.p[e.p.length - 1][1] - e.p[0][1]) / L,
    pc = Math.abs(g) * 100;
  if (pc > 5.5 && free > 40 && [R.TRUNK, R.BOULEVARD, R.AVENUE, R.COLLECTOR, R.MOUNTAIN].includes(e.cls))
    for (const d of dirs)
      if (e.cls === R.MOUNTAIN || H(2 + d) < 0.6)
        P.sign(P.spot(e, d > 0 ? s0 + 8 : s1 - 8, d), [
          [
            (g * d > 0 ? 'up' : 'down') +
              [6, 8, 10, 12].reduce((a, b) => (Math.abs(b - pc) < Math.abs(a - pc) ? b : a)),
            0.72,
          ],
        ]);
  under(P, e, L, s0, s1, dirs);
  railAhead(P, e, s0, s1, dirs);
  if (e.st === 'B' && L > 150 && e.cls <= R.COLLECTOR && z !== Z.CBD)
    for (const d of dirs) if (H(8 + d) < 0.4) P.sign(P.spot(e, d > 0 ? s0 + 12 : s1 - 12, d), [['wind', 0.72]]);
  if (e.cls === R.MOUNTAIN) {
    if (free > 60 && z === Z.FOREST) {
      const d = H(5) < 0.5 && dirs.includes(-1) ? -1 : dirs[0] || 1;
      if (H(6) < 0.22)
        P.sign(P.spot(e, L * 0.55, d), [
          ['deer', 0.74],
          ['#注意动物', 0.66],
        ]);
      else if (H(6) < 0.4)
        P.sign(P.spot(e, L * 0.55, d), [
          ['rocks', 0.74],
          ['#注意落石', 0.66],
        ]);
    }
  }
  const big = e.cls >= R.TRUNK && e.cls <= R.AVENUE;
  for (const d of dirs) {
    const k = d > 0 ? 10 : 20,
      at = (f) => P.spot(e, d > 0 ? s0 + free * f : s1 - free * f, d);
    if ((big || e.cls === R.MOUNTAIN) && free > 150 && H(k) < 0.6) {
      const q = pointOn(e.p, L / 2),
        list = [],
        skip = [here(P.t, q.x, q.z).id];
      for (let i = 0; i < 3; i++) {
        const o = districtToward(q.x, q.z, q.dx * d, q.dz * d, skip);
        if (!o) break;
        skip.push(o.id);
        list.push({ id: o.id, km: Math.max(1, Math.round((Math.hypot(o.x - q.x, o.z - q.z) * 1.25) / 1000)) });
      }
      list.sort((a, b) => a.km - b.km);
      const p = at(0.3);
      if (list.length > 1 && p && !p.rail && P.headroom(p.x, p.z, p.ry, 6) > 9)
        P.add(p, { k: 'dist', big: true, list, shield: routeShield(e), r: 1.2 });
    }
    if (big && free > 45 && H(k + 1) < 0.4)
      P.sign(at(0.42), [
        [e.cls === R.AVENUE ? 'no_parking' : 'no_stopping', 0.55],
        ...(H(k + 2) < 0.4 ? [['#7-19时', 0.5]] : []),
      ]);
    if (big && free > 90 && H(k + 3) < 0.12) P.sign(at(0.62), [[speedKey(c.v), 0.6]]);
    if (big && free > 70 && H(k + 5) < 0.2) {
      const g = GATES.find((o) => {
        const dx = o.x - mid.x,
          dz = o.z - mid.z,
          l = Math.hypot(dx, dz);
        return l > o.r && l < o.r + 6500 && (dx * mid.dx + dz * mid.dz) * d > 0.85 * l;
      });
      if (g)
        P.sign(at(0.72), [
          [g.key, 0.64],
          ['arrow_up', 0.44],
        ]);
    }
    if (big && Math.min(e.swL, e.swR) >= 4.6 && e.st === 'G' && free > 70 && H(k + 6) < 0.025) {
      const sw = d > 0 ? e.swL : e.swR;
      P.add(P.spot(e, d > 0 ? s0 + free * 0.82 : s1 - free * 0.82, d, { off: e.w / 2 + sw - 0.65 }), {
        k: 'works',
        r: 2.4,
      });
    } // barrier across the inner part of a wide sidewalk
    if (!URBAN(z) || free < 30) continue;
    const u = H(k + 4),
      sw = d > 0 ? e.swL : e.swR;
    if (
      e.cls >= R.COLLECTOR &&
      e.cls <= R.STREET &&
      u < 0.07 &&
      (z === Z.RES_LOW || z === Z.RES_MID || z === Z.SUBURB || z === Z.DANCHI)
    )
      P.sign(at(0.5), [
        ['school', 0.68],
        ['#学校 注意', 0.6],
      ]);
    else if (
      e.cls <= R.COLLECTOR &&
      sw >= 1.2 &&
      u < 0.14 &&
      (z === Z.COMMERCIAL || z === Z.MIXED || z === Z.CBD || z === Z.VERTICAL)
    )
      P.sign(at(0.55), [
        ['parking', 0.62],
        ['#停车场 P', 0.6],
      ]);
    else if (e.cls <= R.STREET && u > 0.994)
      P.sign(at(0.5), [
        ['hospital', 0.62],
        ['#此先200m', 0.6],
      ]);
    else if (e.cls <= R.COLLECTOR && sw >= 1.2 && u > 0.972)
      P.sign(at(0.5), [
        ['evac', 0.62],
        [mid.z > 6000 ? '#海啸避难' : '#避难场所', 0.6],
      ]);
  }
}
/** Chevrons on the outside of sharp bends, bend warnings before them (mountain roads and ramps). */
function bends(P, e, s0, s1, dirs) {
  if ((e.cls !== R.MOUNTAIN && e.cls !== R.RAMP) || s1 - s0 < 24) return;
  const W = 9,
    lim = e.cls === R.RAMP ? 75 : 70,
    runs = [];
  let cur = null;
  for (let s = s0 + W; s <= s1 - W; s += 3) {
    const a = pointOn(e.p, s - W),
      b = pointOn(e.p, s + W),
      t = Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz),
      k = Math.abs(t) > (2 * W) / lim ? Math.sign(t) : 0;
    if (k && cur?.k === k) {
      cur.b = s;
      cur.t = Math.max(cur.t, Math.abs(t));
    } else if (k) runs.push((cur = { k, a: s, b: s, t: Math.abs(t) }));
    else cur = null;
  } // k 1 = turns right
  for (const r of runs) {
    if (r.b - r.a < 6) continue;
    const n = Math.max(2, Math.round((r.b - r.a) / 11)),
      out = r.k; // the outside of a right bend is the left
    for (let i = 0; i < n; i++) {
      const s = r.a + ((r.b - r.a) * (i + 0.5)) / n,
        d = dirs[0] || 1;
      if (P.joined(e, out, s, 1)) continue;
      const p = P.spot(e, s, d, { left: out === d });
      P.add(p, { k: 'chev', right: r.k === d, two: dirs.length > 1, r: 0.5 });
    }
    for (const d of dirs) {
      const s = d > 0 ? r.a - 30 : r.b + 30;
      if (s < s0 || s > s1) continue;
      const right = r.k === d,
        next = runs[runs.indexOf(r) + d],
        wind = next && next.k !== r.k && Math.abs(d > 0 ? next.a - r.b : r.a - next.b) < 45,
        key = wind ? 'bends_' : r.t > 0.75 ? 'hair_' : 'curve_';
      P.sign(P.spot(e, s, d), [
        [key + (right ? 'r' : 'l'), 0.72],
        ...(key === 'hair_' ? [['#急弯慢行', 0.66]] : wind ? [['#连续弯道', 0.66]] : []),
      ]);
    }
  }
}
/** Height limits before low decks. */
function under(P, e, L, s0, s1, dirs) {
  let low = 99,
    at = 0;
  if (e.st === 'U') {
    low = 4.8;
    at = L / 2;
  }
  if (P.over.length)
    for (let s = s0; s <= s1; s += 4) {
      const q = pointOn(e.p, s),
        h = P.headroom(q.x, q.z, q.y, 0.5) + 0.3;
      if (h < low && h > 2.5) {
        low = h;
        at = s;
      }
    }
  if (low > 5.6) return; // headroom assumes 2 m of deck, most are 1.7 m
  const key = [4.7, 4.5, 4.1, 3.8, 3.5].find((v) => v <= low - 0.25) ?? 3.5;
  for (const d of dirs) {
    const s = d > 0 ? Math.max(s0 + 2, at - 28) : Math.min(s1 - 2, at + 28);
    P.sign(P.spot(e, s, d), [
      ['h' + key * 10, 0.72],
      ['#净高限制', 0.66],
    ]);
  }
}
/** Railway crossing ahead: 25 to 40 m before the first level crossing in each direction. */
function railAhead(P, e, s0, s1, dirs) {
  if (e.st !== 'G' || !P.tracks.length || (e.cls > R.STREET && e.cls !== R.MOUNTAIN && e.cls !== R.INDUSTRIAL)) return;
  let lo = 1e9,
    hi = -1e9,
    acc = 0;
  for (let i = 1; i < e.p.length; i++) {
    const p = e.p[i - 1],
      q = e.p[i],
      l = Math.hypot(q[0] - p[0], q[2] - p[2]);
    for (const t of P.tracks)
      for (let j = 1; j < t.p.length; j++) {
        const a = t.p[j - 1],
          b = t.p[j],
          x = segInt([p[0], p[2]], [q[0], q[2]], [a[0], a[2]], [b[0], b[2]]);
        if (x && Math.abs(p[1] + (q[1] - p[1]) * x.t - a[1] - (b[1] - a[1]) * x.u) < 1.6) {
          const s = acc + l * x.t;
          lo = Math.min(lo, s);
          hi = Math.max(hi, s);
        }
      }
    acc += l;
  }
  if (hi > 0)
    for (const d of dirs) {
      const c = d > 0 ? lo : hi,
        s = Math.max(s0 + 3, Math.min(s1 - 3, c - d * 38));
      if ((c - s) * d >= 25) P.sign(P.spot(e, s, d), [['rail', 0.72]]);
    }
}
function stations(P) {
  for (const q of P.t.meta.stations || []) {
    if (!cell.station(q.name) || q.lineKind === 'freight') continue;
    let best = null,
      bd = 160;
    for (const b of P.box) {
      const e = b.e;
      if (e.cls <= R.RAMP || e.cls > R.STREET || e.st !== 'G' || Math.min(e.swL, e.swR) < 1.6) continue;
      const L = P.L.get(e.id);
      for (let s = e.ta + 6; s < L - e.tb - 6; s += 9)
        for (const d of [1, -1]) {
          const p = pointOn(e.p, s, d * (e.w / 2 + 1)),
            k = Math.hypot(p.x - q.x, p.z - q.z);
          if (k > 24 && k < bd) {
            bd = k;
            best = { e, s, d };
          }
        }
    }
    if (best) {
      const sw = best.d > 0 ? best.e.swL : best.e.swR;
      P.add(P.spot(best.e, best.s, best.d, { off: best.e.w / 2 + Math.max(0.8, sw - 0.75) }), {
        k: 'station',
        name: q.name,
        r: 1,
      });
    }
  }
}
const plans = new WeakMap();
/** All signs of a tile: [{ k, x, y, z, hx, hz, r, big?, ... }] in world coordinates. Boards need about 6 m of free space towards the road. */
export function planSigns(t) {
  let P = plans.get(t.meta);
  if (P) return P.items;
  P = new Plan(t);
  plans.set(t.meta, P);
  const N = (t.meta.nodes || []).filter(
    (n) =>
      Array.isArray(n.arms) &&
      n.arms.every((a) => num(a.dx) && num(a.dz)) &&
      num(n.x) &&
      num(n.y) &&
      num(n.z) &&
      n.arms.some((a) => {
        const e = P.L.has(a.e) && P.E.get(a.e),
          q = e && e.p[a.end ? e.p.length - 1 : 0];
        return q && Math.hypot(q[0] - n.x, q[2] - n.z) < 25;
      }),
  ); // a node has to agree with at least one of its edges
  for (const n of N) if (n.k === K.MERGE || n.k === K.DIVERGE) interchange(P, n);
  for (const n of N) if (n.k !== K.MERGE && n.k !== K.DIVERGE) junction(P, n);
  stations(P);
  for (const e of t.meta.edges || []) along(P, e);
  return P.items;
}

// ------------------------------------------------------------------------------------------------ geometry
const strip = (mb, i, green, cx, cy, w, z) => print(mb, cell.place(i, green), cx, cy, w, w * 0.375, z);
/** Builders by item kind, in the local frame of src/props/signs3d.js. */
export const KIND = {
  sign(mb, o) {
    const x = o.rail ? o.inw * (Math.max(...o.list.map((q) => q[1])) / 2 + 0.1) : 0;
    signPost(mb, o.list, { low: o.low, y0: o.base, x });
    /* plates clear of the posts of noise walls, on two arms */ if (x)
      for (const v of [0.12, 0.3])
        mb.use(0xaeb8c2).box(Math.min(0, x), o.low + v, 0.006, Math.max(0, x), o.low + v + 0.04, 0.036, 'yYzZ');
    if (o.block) blockPlate(mb, o.block, 0, 1.38, 0.11, 0.062);
  },
  oneway(mb, o) {
    pole(mb, 2.62, 0.036, { y0: o.base });
    mb.rotateY(-Math.PI / 2);
    for (const s of [1, -1]) {
      mb.push();
      if (s < 0) mb.rotateY(Math.PI);
      plate(mb, s > 0 ? 'oneway_l' : 'oneway_r', 0, 2.35, 0.5, 0.062, false);
      mb.pop();
    }
  },
  names(mb, o) {
    const n = o.flags.length;
    pole(mb, 2.7 + n * 0.46, 0.045, { y0: o.base });
    mb.rotateY(-o.yaw);
    o.flags.forEach((f, i) => {
      mb.push().rotateY(Math.atan2(-f.dz, f.dx));
      nameFlag(mb, f.s, 2.7 + (n - 1 - i) * 0.46 + 0.2, 0.24);
      mb.pop();
    });
    mb.rotateY(o.yaw);
    if (o.block) blockPlate(mb, o.block, 0, 1.75, 0.12, 0.07);
  },
  block(mb, o) {
    pole(mb, 2.45, 0.032, { y0: o.base });
    blockPlate(mb, o.block, 0, 1.75, 0.12, 0.058);
  },
  km(mb, o) {
    pole(mb, 1.62, 0.03, { y0: o.base });
    mb.translate(o.inw * 0.24, 0, 0);
    mb.use(0xaeb8c2).box(-0.27, 1.12, 0.035, 0.27, 1.66, 0.055, 'xXyYz');
    print(mb, cell.plain(1), 0, 1.39, 0.54, 0.54, 0.055);
    digits(mb, o.text, 0, 1.49, 0.24, 1, 0.08);
    digits(mb, 'km', 0, 1.24, 0.17, 1, 0.08);
  },
  chev(mb, o) {
    const y = o.rail ? 1.0 : 0.65;
    pole(mb, y + 0.8, 0.036, { y0: o.base });
    if (o.rail) mb.translate(o.inw * 0.2, 0, 0);
    plate(mb, o.right ? 'chev_r' : 'chev_l', 0, y + 0.42, 0.84, 0.06);
    if (o.two) {
      mb.rotateY(Math.PI);
      plate(mb, o.right ? 'chev_l' : 'chev_r', 0, y + 0.42, 0.84, 0.06);
    }
  },
  plate(mb, o, lod) {
    const n = [...o.text].length,
      w = n * 0.36 + 0.3,
      y = o.rail ? 1.5 : 2.2;
    for (const x of [-w * 0.3, w * 0.3]) pole(mb, y + 0.5, 0.045, { x, y0: o.base });
    const z = board(mb, lod, 0, y, w, 0.62, 0.14, 0, 0.035);
    letters(mb, o.text, 0, y + 0.31, 0.34, z);
  },
  river(mb, o, lod) {
    const y = o.rail ? 1.4 : 2.1,
      two = o.text && o.id,
      h = (o.id ? 0.62 : 0) + (o.text ? 0.36 : 0);
    pole(mb, y + h - 0.05, 0.05, { y0: o.base });
    const z = board(mb, lod, 0, y, 1.6, h, 0.13, 0, 0.035);
    if (o.id) strip(mb, placeIndex(o.id), false, 0, y + 0.31, 1.36, z);
    if (o.text) {
      const n = [...o.text].length;
      letters(mb, o.text, 0, y + h - (two ? 0.2 : 0.18), Math.min(0.25, 1.4 / n), z);
    }
  },
  entry(mb, o, lod) {
    for (const x of [-0.7, 0.7]) pole(mb, 3.55, 0.055, { x, y0: o.base });
    const z = board(mb, lod, 0, 2.2, 2.0, 1.4, 0.15, 1);
    print(mb, cell.shield(o.line), -0.62, 3.05, 0.6, 0.6, z);
    print(mb, cell.word(1), 0.3, 3.05, 1.12, 0.28, z);
    strip(mb, placeIndex(o.line), true, 0, 2.53, 1.36, z);
  },
  works(mb, o, lod) {
    SIGN_PROPS.sign_works.build(mb, lod);
  },
  station(mb, o, lod) {
    mb.rotateY(Math.PI / 2);
    stationTotem(mb, lod, o.name);
  },
  /** Blue direction board with the junction diagram, names at the arrow heads. */
  dir(mb, o, lod) {
    const f = o.f,
      W = 4.5 * f,
      Ht = 2.7 * f,
      y0 = 5.3,
      x0 = f > 1 ? 2 : 1.4,
      cx = x0 + W / 2,
      cy = y0 + Ht / 2;
    mast(mb, lod, y0, y0 + Ht, x0 + W * 0.75, o.base);
    const z = board(mb, lod, cx, y0, W, Ht, 0.19, 0),
      { l, u, r } = o.d,
      key = u
        ? l && r
          ? 'dia_all'
          : l
            ? 'dia_left'
            : 'dia_right'
        : l && r
          ? 'dia_lr'
          : l
            ? 'arrow_left'
            : 'arrow_right',
      dy = u ? -0.32 : -0.22;
    if (!u && !(l && r)) {
      const q = l || r,
        d = l ? -1 : 1;
      print(mb, cell.sign(key), cx + d * 1.3 * f, cy - 0.22 * f, 1.5 * f, 1.5 * f, z);
      strip(mb, q.i, !!q.green, cx - d * 0.75 * f, cy - 0.22 * f, 2.5 * f, z);
      if (o.shield) print(mb, cell.shield(o.shield), cx - d * 1.6 * f, cy + 0.93 * f, 0.66 * f, 0.66 * f, z);
      return;
    }
    print(mb, cell.sign(key), cx, cy + dy * f, 1.45 * f, 1.45 * f, z);
    const name = (q, x, y, w) => {
      if (!q) return;
      strip(mb, q.i, !!q.green, x, y, w, z);
    };
    name(u, cx, cy + 0.88 * f, 1.95 * f);
    name(l, cx - 1.45 * f, cy + dy * f, 1.42 * f);
    name(r, cx + 1.45 * f, cy + dy * f, 1.42 * f);
    if (o.shield)
      print(mb, cell.shield(o.shield), cx + (u ? 1.72 : 0) * f, cy + (u ? 0.86 : 0.97) * f, 0.6 * f, 0.6 * f, z);
  },
  /** Distances to the next places, one per row. */
  dist(mb, o, lod) {
    const n = o.list.length,
      W = 3.5,
      Ht = n * 0.78 + 0.24,
      y0 = 5.3,
      cx = 1.4 + W / 2;
    mast(mb, lod, y0, y0 + Ht, 1.4 + W * 0.75, o.base);
    const z = board(mb, lod, cx, y0, W, Ht, 0.19, 0);
    o.list.forEach((q, i) => rowKm(mb, q, cx, y0 + Ht - 0.51 - i * 0.78, false, z));
    if (o.shield) shieldTag(mb, lod, o.shield, cx - W / 2 + 0.42, y0);
  },
  route(mb, o, lod) {
    const [xl, xr] = legs(mb, o, lod);
    const n = o.list.length,
      W = 3.9,
      Ht = n * 0.78 + 0.24,
      cx = o.l ? Math.max(xl + 0.4 + W / 2, -W / 2) : Math.min(xr - 0.4 - W / 2, W / 2),
      y0 = 5.5,
      z = board(mb, lod, cx, y0, W, Ht, 0.22, 1);
    o.list.forEach((q, i) => rowKm(mb, q, cx + 0.3, y0 + Ht - 0.51 - i * 0.78, true, z));
    print(mb, cell.shield(o.line), cx - W / 2 + 0.36, y0 + Ht / 2, 0.52, 0.52, z);
  },
  /** Exit or junction ahead: branch board on its side of the road, through route on the other. */
  exit(mb, o, lod) {
    const [xl, xr] = legs(mb, o, lod),
      s = o.left ? -1 : 1,
      W = Math.min(4.4, (xr - xl - 1.2) / 2),
      f = W / 4.4,
      Ht = 2.7,
      y0 = 5.5,
      free = [xl + 0.5 + W / 2, xr - 0.5 - W / 2],
      q = o.w / 4 + 0.1;
    let cx = Math.max(free[0], Math.min(free[1], s * Math.max(q, W / 2 + 0.15)));
    let z = board(mb, lod, cx, y0, W, Ht, 0.22, 1);
    print(mb, cell.word(o.to ? 6 : 0), cx - 0.6 * f, y0 + 2.22, 1.56 * f, 0.39 * f, z);
    if (o.to) print(mb, cell.shield(o.to), cx + 1.05 * f, y0 + 2.14, 0.78 * f, 0.78 * f, z);
    else digits(mb, o.exit, cx + 0.95 * f, y0 + 2.22, 0.66 * f, 1, z);
    strip(mb, o.dst, true, cx - s * 0.52 * f, y0 + 1.22, 2.75 * f, z);
    print(mb, cell.sign(o.left ? 'garrow_ul' : 'garrow_ur'), cx + s * 1.5 * f, y0 + 1.05, 1.05 * f, 1.05 * f, z);
    if (o.dist) digits(mb, o.dist + 'm', cx - s * 0.52 * f, y0 + 0.4, 0.56 * f, 1, z);
    if (!o.line) return;
    cx = Math.max(free[0], Math.min(free[1], -s * Math.max(q, W / 2 + 0.15)));
    z = board(mb, lod, cx, y0, W, Ht, 0.22, 1);
    print(mb, cell.shield(o.line), cx - 1.55 * f, y0 + 1.98, 0.92 * f, 0.92 * f, z);
    strip(mb, placeIndex(o.line), true, cx + 0.3 * f, y0 + 1.98, 2.5 * f, z);
    o.next.forEach((d, i) =>
      strip(
        mb,
        place(d.id),
        true,
        cx + (o.next.length < 2 ? -0.6 : i ? 0.15 : -1.35) * f,
        y0 + 0.78,
        (o.next.length < 2 ? 1.9 : 1.4) * f,
        z,
      ),
    );
    print(mb, cell.sign('garrow_up'), cx + 1.6 * f, y0 + 0.78, 0.86 * f, 0.86 * f, z);
  },
};
/** Route shield on its own plate, hanging from the lower edge of a board whose body spans z 0.13 to 0.19. */
function shieldTag(mb, lod, id, cx, y) {
  const s = 0.74,
    y1 = y - 0.1;
  if (!lod) for (const x of [cx - 0.22, cx + 0.22]) mb.use(0x8f9aa6).box(x - 0.03, y1, 0.14, x + 0.03, y, 0.18, 'xXzZ');
  mb.use(0xaeb8c2).box(cx - s / 2, y1 - s, 0.13, cx + s / 2, y1, 0.19, 'xXyYz');
  print(mb, cell.shield(id), cx, y1 - s / 2, s, s, 0.19);
}
/** Name and kilometres. */
function rowKm(mb, q, cx, y, green, z) {
  strip(mb, place(q.id), green, cx - 0.72, y, 1.72, z);
  digits(mb, q.km + 'km', cx + 1.5, y, 0.5, green ? 1 : 0, z, 1);
}
/** Gantry legs of an expressway item: a portal, or a half portal when one side borders another carriageway. Returns the usable span. */
function legs(mb, o, lod) {
  const h = o.w / 2 + 0.68,
    bracket = (s) => {
      if (o.deck)
        for (const y of [-0.28, 0.42])
          mb.use(0x8f9aa6).box(s * (h - 0.4), y, -0.24, s * (h - 0.17), y + 0.2, 0.04, 'yYzZ');
    }; // bolted to the outer face of the parapet
  if (o.l && o.rr) {
    portal(mb, lod, -h, h, o.base);
    bracket(-1);
    bracket(1);
    return [-h, h];
  }
  const s = o.l ? -1 : 1,
    a = 0.2;
  mb.use(0xdde3e8).box(s * h - a, o.base, -0.3, s * h + a, 8.0, 0.1, 'xXyYzZ');
  bracket(s);
  const x0 = s * (h - a),
    x1 = s * (h - Math.min(h * 1.7, 9));
  for (const y of lod ? [7.2] : [6.0, 7.45])
    mb.box(Math.min(x0, x1), y, -0.2, Math.max(x0, x1), y + 0.2, 0.02, (s < 0 ? 'X' : 'x') + 'yYzZ');
  return s < 0 ? [-h, x1 + 0.3] : [x1 - 0.3, h];
}

let footClear = () => false;
try {
  footClear = (await import('./footbridges-geom.js')).footClear || footClear;
} catch {
  /* no footbridges */
} // stairs, ramps and lifts of footbridges
/** Distance test against the furniture that is already in this cell (lamps, signal posts, planters...), in world coordinates. */
function obstacles(out) {
  const m = new Map(),
    key = (x, z) => Math.floor(x / 4) * 8191 + Math.floor(z / 4);
  if (out.i instanceof Map)
    for (const [id, a] of out.i)
      if (id !== 'sign_clear')
        for (let i = 0; i + 5 < a.length; i += 6) {
          const x = a[i] + out.ox,
            z = a[i + 2] + out.oz,
            k = key(x, z);
          (m.get(k) || m.set(k, []).get(k)).push([x, z, a[i + 1]]);
        }
  for (const q of out.stands || []) {
    const k = key(q[0], q[1]);
    (m.get(k) || m.set(k, []).get(k)).push(q);
  } // lamps and poles of lod 1 are no instances
  return (x, y, z, r) => {
    for (let i = -1; i < 2; i++)
      for (let j = -1; j < 2; j++)
        for (const q of m.get(key(x + i * 4, z + j * 4)) || [])
          if (Math.abs(q[2] - y) < 5 && Math.hypot(q[0] - x, q[1] - z) < r) return true;
    return false;
  };
}
export default {
  lods: [0, 1],
  build(t, lod, out) {
    const mb = out.mesh('city'),
      hit = obstacles(out);
    mb.setSeed(7);
    let stairs = [];
    try {
      stairs = (entrances?.(t) || []).flatMap((g) => g.items || []);
    } catch {
      /* odd station data */
    }
    const inStair = (x, z) =>
      stairs.some((i) => {
        const dx = x - i.x,
          dz = z - i.z,
          s = Math.sin(i.yaw),
          c = Math.cos(i.yaw);
        return Math.abs(dx * s + dz * c) < i.l / 2 + 0.5 && Math.abs(dx * c - dz * s) < i.w / 2 + 0.3;
      });
    for (let o of planSigns(t)) {
      if ((lod && !o.big) || !t.inCell(o.ox, o.oz)) continue;
      const foot = (x, z) => footClear(t.meta, x, z, o.y + 2.6, 0.35) || inPier(t.meta, x, z, 0.3) || inStair(x, z);
      if (!o.w)
        for (const d of inStair(o.x, o.z)
          ? [-1.6, 1.6, -3.2, 3.2, -4.8, 4.8, -8, 8]
          : [0, -0.8, 0.8, -1.6, 1.6, -2.4]) {
          const x = o.x + o.hx * d,
            z = o.z + o.hz * d;
          if (hit(x, o.y, z, 0.65) || foot(x, z)) continue;
          if (d) o = { ...o, x, z };
          break;
        }
      if (!o.w && foot(o.x, o.z)) continue; // step aside for a lamp or a planter
      const yaw = Math.atan2(-o.hx, -o.hz),
        nv = mb.nv,
        ni = mb.ni;
      mb.push().translate(o.x, o.y, o.z).rotateY(yaw);
      try {
        KIND[o.k](mb, o.k === 'names' ? { ...o, yaw } : o, lod);
      } finally {
        mb.pop();
      }
      if (skyHit(t.meta, mb, nv, out.ox, out.oz)) {
        mb.nv = nv;
        mb.ni = ni;
        continue;
      } // no room below an elevated walkway: taken back
      // empty marker instances: later layers keep trees off the pole, and off the line of sight before a large board
      if (!o.rail) out.inst('sign_clear', o.x, o.y, o.z);
      if (o.k === 'dir' || o.k === 'dist')
        for (let q = -1; q <= 16; q += 3)
          out.inst('sign_clear', o.x - o.hx * q + o.hz * 0.6, o.y, o.z - o.hz * q - o.hx * 0.6);
    }
  },
};
