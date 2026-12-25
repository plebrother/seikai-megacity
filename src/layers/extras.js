// Street level parts of the metro: station entrances, lifts, totems and ventilation shafts around every underground station.
// Everything stands at the back of a wide sidewalk (kerb side stays free for trees and lamps) or on a small paved plaza behind it.
// Exits planned by the generator (station.exits = [{ x, z, yaw, name }]) decide the places; without them the best sidewalks are chosen.
//   stationEntrances(t) -> groups with their sidewalk positions; depends on the tile meta only, so other layers can call it to keep clear:
//   [{ st: [stations], items: [{ kind: 'entrance' | 'lift' | 'vent', x, z, y, yaw, w, l, e: edge id }] }]   (rectangle w across, l along local z)
import { ROADS as R, LAYER, ZONES as Z } from '../../core/constants.js';
import { edgeRibbon } from '../../core/ribbon.js';
import { pointOn } from '../../core/lanes.js';
import { hashStr, hash01, Rng } from '../../core/rng.js';
import { inPoly, lotCorners, obbHit } from '../../core/geo.js';
import { openGround, groundAt } from '../../core/ground.js';
import { entrance, lift, vent, totem, ventTower, plaza } from './extras-metro.js';
import { flights, foldPlates } from './footbridges-geom.js';
const cache = new WeakMap(),
  LEN = 6.6,
  OK = new Set([R.TRUNK, R.BOULEVARD, R.AVENUE, R.COLLECTOR, R.STREET, R.INDUSTRIAL]),
  segD = (x, z, a, b) => {
    const dx = b[0] - a[0],
      dz = b[2] - a[2],
      t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t);
  };
const lineD = (p, x, z) => {
  let d = 1e9;
  for (let i = 1; i < p.length; i++) d = Math.min(d, segD(x, z, p[i - 1], p[i]));
  return d;
};
/** Underground stations of the tile, interchanges merged. A record without a name is a pass-through point, not a station. */
function groups(meta) {
  const G = [];
  for (const s of meta.stations || []) {
    if (!s || s.kind !== 'under' || !s.name || !Number.isFinite(s.x) || !Number.isFinite(s.z)) continue;
    const g = G.find((q) => q.st.some((o) => Math.hypot(o.x - s.x, o.z - s.z) < 180));
    if (g) g.st.push(s);
    else G.push({ st: [s], items: [], far: [] });
  }
  for (const g of G) {
    g.st.sort((a, b) => (String(a.id) < String(b.id) ? -1 : 1));
    const a = g.st[0];
    g.x = a.x;
    g.z = a.z;
    g.key = hashStr(String(a.id));
    g.lines = [...new Map(g.st.map((s) => [s.line ?? s.id, { color: s.color, id: String(s.line ?? '') }])).values()];
  }
  for (const g of G) {
    g.exits = [];
    for (const s of g.st)
      for (const e of Array.isArray(s.exits) ? s.exits : [])
        if (
          e &&
          Number.isFinite(e.x) &&
          Number.isFinite(e.z) &&
          g.exits.length < 10 &&
          Math.hypot(e.x - g.x, e.z - g.z) < 400 &&
          !g.exits.some((o) => Math.hypot(o.x - e.x, o.z - e.z) < 9)
        )
          g.exits.push(e);
  }
  return G;
}
const distTo = (g, x, z) => {
  let b = 1e9,
    q = 0;
  g.st.forEach((s) => {
    const yaw = s.yaw || 0,
      dx = x - s.x,
      dz = z - s.z,
      u = dx * Math.sin(yaw) + dz * Math.cos(yaw),
      v = dx * Math.cos(yaw) - dz * Math.sin(yaw),
      d = Math.hypot(Math.max(0, Math.abs(u) - (s.len || 160) / 2), Math.max(0, Math.abs(v) - 6));
    if (d < b) {
      b = d;
      q = (u > 0 ? 1 : 0) + (v > 0 ? 2 : 0);
    }
  });
  return [b, q];
};
export function stationEntrances(t) {
  const meta = t.meta || t;
  let G = cache.get(meta);
  if (G) return G;
  G = groups(meta);
  cache.set(meta, G);
  if (!G.length) return G;
  const near = meta.near || {},
    all = [...(meta.edges || []), ...(near.edges || [])].filter((e) => e?.p?.length > 1),
    rail = [...(meta.rail || []), ...(near.rail || [])].filter((r) => r?.p?.length > 1 && r.st !== 'T');
  /* what of a footbridge stands on the sidewalk: [ax, az, bx, bz, half width] */ const FB = (meta.footbridges || [])
    .filter((r) => r.k !== 'under')
    .flatMap((r) => {
      const at = (x, z, dx, dz, l, w) => [r.x + x, r.z + z, r.x + x + dx * l, r.z + z + dz * l, w];
      return [
        ...(r.li || []).map(([x, z, dx, dz, w, d]) => at(x, z, dx, dz, d, w / 2)),
        ...(r.st || []).map(([x, z, dx, dz, w, y]) => at(x, z, dx, dz, flights(Math.max(0.2, r.y - y)).run, w / 2)),
        ...(r.co || []).map(([x, z]) => at(x, z, 0, 0, 0, 0.5)),
        ...(r.sr || []).map(([x, z, dx, dz, side, w, q]) =>
          at(x + dz * side * q, z - dx * side * q, 0, 0, 0, q + w / 2),
        ),
        ...(r.fr || []).flatMap((f) =>
          foldPlates(f, r.y).map(([x0, z0, , x1, z1, , w]) => [r.x + x0, r.z + z0, r.x + x1, r.z + z1, w / 2]),
        ),
      ];
    });
  for (const g of G) {
    const E = all.filter((e) => e.st !== 'T' && lineD(e.p, g.x, g.z) < 420),
      Rb = [],
      rl = rail.filter((r) => lineD(r.p, g.x, g.z) < 420),
      C = [];
    const clash = (x, z, e, r) => {
      for (const [ax, az, bx, bz, w] of FB) {
        const dx = bx - ax,
          dz = bz - az,
          u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        if (Math.hypot(x - ax - dx * u, z - az - dz * u) < w + r + 1) return true;
      }
      for (const o of E)
        if (
          o !== e &&
          (o.st === 'G' || o.st === 'U') &&
          lineD(o.p, x, z) < o.w / 2 + Math.max(o.swL || 0, o.swR || 0) + r
        )
          return true;
      for (const q of rl) if (lineD(q.p, x, z) < (q.tracks || 2) * 2.1 + 2.5) return true;
      for (const q of meta.nodes || [])
        if (q.poly?.length > 2 && Math.hypot(q.x - x, q.z - z) < 60 && inPoly(q.poly, x, z)) return true;
      return false;
    };
    const cand = ({ e, p, L }, sd, s, lim, steep = 0.055) => {
      // compact stair below 2.4 m, only where a station would have no way out otherwise
      const sw = (sd > 0 ? e.swL : e.swR) || 0;
      if (sw < 1.9 || s < LEN / 2 + 8 || s > L - LEN / 2 - 8) return null;
      const w = Math.min(2.5, sw < 2.4 ? 1.05 : sw < 3 ? 1.25 : sw - 1.74),
        o = e.w / 2 + sw - 0.17 - w / 2,
        c = pointOn(p, s, sd * o),
        a = pointOn(p, s - LEN / 2, sd * o),
        b = pointOn(p, s + LEN / 2, sd * o);
      if (a.dx * b.dx + a.dz * b.dz < 0.9985) return null;
      const [d, q] = distTo(g, c.x, c.z);
      if (d > lim) return null;
      const gr = Math.abs(a.y - b.y) / LEN;
      if (gr > steep) return null;
      return {
        e,
        sd,
        s,
        sw,
        w,
        L,
        p,
        o,
        c,
        d,
        q,
        y: Math.max(a.y, b.y, c.y),
        y0: Math.min(a.y, b.y, c.y),
        v:
          Math.min(sw, 5) * 9 -
          Math.max(0, d - 30) * 0.3 -
          gr * 260 +
          hash01(g.key, Math.round(c.x), Math.round(c.z)) * 9,
      };
    };
    for (const e of E) {
      if (e.st !== 'G' || !OK.has(e.cls)) continue;
      const rb = edgeRibbon(e);
      if (!rb) continue;
      const { p } = rb;
      let L = 0;
      for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
      const R0 = { e, p, L };
      Rb.push(R0);
      for (const sd of [1, -1])
        for (let s = LEN / 2 + 8; s < L - LEN / 2 - 8; s += 7) {
          const c = cand(R0, sd, s, 230);
          if (c) C.push(c);
        }
    }
    if (C.length < 12)
      for (const q of Rb)
        for (const sd of [1, -1])
          for (let s = LEN / 2 + 8; s < q.L - LEN / 2 - 8; s += 7) {
            const c = cand(q, sd, s, 400, 0.085);
            if (c && !C.some((o) => o.e === c.e && o.sd === sd && Math.abs(o.s - s) < 1)) C.push(c);
          } // stations in hills and beside large grounds: longer ways and steeper sidewalks
    const V = E.filter((o) => o.st === 'V' || o.st === 'B'),
      over = (x, z) => V.some((o) => lineD(o.p, x, z) < o.w / 2 + 6); // piers of elevated roads stand on the sidewalks below
    const r = new Rng(g.key),
      hub = g.lines.length,
      want = g.exits.length ? 2 : Math.min(6, 2 + hub + (r.chance(0.5) ? 1 : 0)),
      used = [0, 0, 0, 0],
      put = (kind, c, w, l, extra) => {
        g.items.push({
          kind,
          x: c.x,
          z: c.z,
          y: extra.y,
          y0: extra.y0,
          yaw: extra.yaw,
          w,
          l,
          e: extra.e.id,
          sd: extra.sd,
          back: extra.back,
        });
      };
    const free = (x, z, m) => g.items.every((i) => Math.hypot(i.x - x, i.z - z) > m);
    const blocked = (b) =>
      clash(b.c.x, b.c.z, b.e, 1) ||
      clash(b.c.x + b.c.dx * 4, b.c.z + b.c.dz * 4, b.e, 0.5) ||
      clash(b.c.x - b.c.dx * 4, b.c.z - b.c.dz * 4, b.e, 0.5);
    const place = (b, dir) => {
      const yaw = Math.atan2(b.c.dx * dir, b.c.dz * dir);
      put('entrance', b.c, b.w, LEN, {
        y: b.y + LAYER.SIDEWALK,
        y0: b.y0 + LAYER.SIDEWALK,
        yaw,
        e: b.e,
        sd: b.sd,
        back: dir * b.sd,
      });
      used[b.q]++;
      const at = (k, l, w) => {
        const s = b.s - dir * k;
        if (s < l / 2 + 7 || s > b.L - l / 2 - 7) return null;
        const o = b.e.w / 2 + b.sw - 0.17 - w / 2,
          c = pointOn(b.p, s, b.sd * o),
          a1 = pointOn(b.p, s - l / 2, 0),
          b1 = pointOn(b.p, s + l / 2, 0);
        return a1.dx * b1.dx + a1.dz * b1.dz < 0.9985 || clash(c.x, c.z, b.e, 1.4) || !free(c.x, c.z, 7)
          ? null
          : { c, y: Math.max(a1.y, b1.y) + LAYER.SIDEWALK, y0: Math.min(a1.y, b1.y) + LAYER.SIDEWALK };
      };
      if (b.sw >= 3.4 && !g.items.some((i) => i.kind === 'lift')) {
        const w = Math.min(2.2, b.sw - 1.74),
          q = at(LEN / 2 + 4.2, 2.3, w);
        if (q) put('lift', q.c, w, 2.3, { ...q, yaw, e: b.e, sd: b.sd, back: dir * b.sd });
      }
      if (r.chance(0.55)) {
        const l = r.f(2.6, 4.4),
          q = at(LEN / 2 + 12 + r.f(0, 6), l, 0.95);
        if (q) put('vent', q.c, 0.95, l, { ...q, yaw, e: b.e, sd: b.sd, back: dir * b.sd });
      }
    };
    let n = 0;
    for (const x of g.exits) {
      // planned exits: the nearest sidewalk within reach, otherwise a pocket plaza (build)
      const K = C.filter((c) => Math.hypot(c.c.x - x.x, c.c.z - x.z) < 32),
        hx = Math.sin(x.yaw || 0),
        hz = Math.cos(x.yaw || 0);
      for (const q of Rb) {
        let bd = 1e9,
          bs = 0,
          l = 0;
        for (let i = 1; i < q.p.length; i++) {
          const a = q.p[i - 1],
            dx = q.p[i][0] - a[0],
            dz = q.p[i][2] - a[2],
            m = Math.hypot(dx, dz) || 1,
            t = Math.max(0, Math.min(1, ((x.x - a[0]) * dx + (x.z - a[2]) * dz) / (m * m))),
            d = Math.hypot(x.x - a[0] - dx * t, x.z - a[2] - dz * t);
          if (d < bd) {
            bd = d;
            bs = l + m * t;
          }
          l += m;
        }
        if (bd < 40)
          for (const sd of [1, -1]) {
            const c = cand(q, sd, Math.max(LEN / 2 + 8, Math.min(q.L - LEN / 2 - 8, bs)), 400);
            if (c && Math.hypot(c.c.x - x.x, c.c.z - x.z) < 32) K.push(c);
          }
      }
      const key = (c) =>
        Math.hypot(c.c.x - x.x, c.c.z - x.z) +
        (c.sw < 2.4 ? 14 : c.sw < 3 ? 5 : 0) +
        (c.e.under || over(c.c.x, c.c.z) ? 10 : 0);
      K.sort((a, b) => key(a) - key(b));
      const b = K.find((c) => free(c.c.x, c.c.z, 13) && !blocked(c));
      if (!b) {
        g.far.push(x);
        continue;
      }
      const f = b.c.dx * hx + b.c.dz * hz;
      place(b, Number.isFinite(x.yaw) && Math.abs(f) > 0.2 ? Math.sign(f) : r.sign());
      n++;
    }
    while (n < want) {
      // best place first, spread over the four corners of the station
      let b = null,
        bv = -1e9;
      for (const c of C) {
        if (c.dead || (c.sw < 2.4 && n > 1)) continue;
        const v =
          c.v -
          used[c.q] * 26 -
          (c.sw < 2.4 ? 40 : c.sw < 3 ? 14 : 0) -
          (c.up ??= c.e.under || over(c.c.x, c.c.z) ? 60 : 0);
        if (v > bv) {
          b = c;
          bv = v;
        }
      }
      if (!b || (bv < -36 && n >= 2)) break;
      b.dead = true;
      if (!free(b.c.x, b.c.z, 34) || blocked(b)) continue;
      place(b, r.sign());
      n++;
    }
  }
  return G;
}
/** Pocket plaza behind a sidewalk: looks for a free place between the lots of this cell when the sidewalks offer too little.
 *  It lies one step above the block ground (generator data without block grounds: at sidewalk height). */
/** taken: plazas already placed; at: planned exit the plaza must be close to. */
function findPlaza(t, g, taken, at, W = 11, D = 7.5) {
  if (!Number.isFinite(t.x0)) return null;
  const cx = at ? at.x : g.x,
    cz = at ? at.z : g.z,
    near = t.meta.near || {},
    hw = (e) => e.w / 2 + Math.max(e.swL || 0, e.swR || 0);
  const lots = [
      ...taken,
      ...(t.buildings || []),
      ...(near.lots || []).map(([x, z, yaw, w, d]) => ({ x, z, yaw, w, d })),
    ],
    E = [...(t.meta.edges || []), ...(near.edges || [])].filter((e) => e?.p?.length > 1 && lineD(e.p, cx, cz) < 330),
    parks = (t.meta.pocket || []).filter((q) => q.ring?.length > 2),
    rail = (t.meta.rail || []).filter((q) => q.st !== 'T' && q.p?.length > 1),
    banks = (t.meta.banks || []).filter((q) => q.p?.length);
  const open = new Map(),
    ground = (x, z) => {
      let k = -1,
        y = NaN;
      for (const it of t.meta.ground || []) {
        if (Math.hypot(it.x - x, it.z - z) > 500) continue;
        let G = open.get(it);
        if (!G) open.set(it, (G = openGround(it)));
        const v = groundAt(G, x, z);
        if (Number.isFinite(v)) {
          y = v;
          k = it.k;
          break;
        }
      }
      return [y, k];
    },
    hasG = (t.meta.ground || []).length > 0;
  let best = null,
    bv = 1e9;
  const hit = (o, K, m) => K.some(([x, z]) => lineD(o.p, x, z) < m);
  for (const e of E) {
    if (e.st !== 'G' || !OK.has(e.cls)) continue;
    const rb = edgeRibbon(e);
    if (!rb) continue;
    const p = rb.p;
    for (const sd of [1, -1]) {
      const sw = (sd > 0 ? e.swL : e.swR) || 0;
      for (let s = W / 2 + 5; s < rb.L - W / 2 - 5; s += 3) {
        const c = pointOn(p, s, sd * (e.w / 2 + sw + 0.05 + D / 2)),
          a = pointOn(p, s - W / 2, 0),
          b = pointOn(p, s + W / 2, 0),
          v = at ? Math.hypot(c.x - cx, c.z - cz) : distTo(g, c.x, c.z)[0];
        if (v > (at ? 60 : 190) || v >= bv || a.dx * b.dx + a.dz * b.dz < 0.9998 || Math.abs(a.y - b.y) > 0.4) continue;
        const zn = t.zone(c.x, c.z),
          m = near.lots ? 6 : zn === Z.INDUSTRIAL || zn === Z.PORT ? 60 : 32;
        if (c.x < t.x0 + m || c.x > t.x1 - m || c.z < t.z0 + m || c.z > t.z1 - m) continue;
        if (zn === Z.WATER || zn === Z.RAILYARD || zn === Z.AIRPORT || zn === Z.FOREST || zn === Z.RIVERSIDE) continue; // lots of the neighbour cells are unknown: keep away from the border
        const yaw = Math.atan2(-c.dz * sd, c.dx * sd),
          box = { x: c.x, z: c.z, yaw, w: W, d: D };
        if (lots.some((l) => obbHit(box, l, 0.3))) continue;
        const K = [...lotCorners(c.x, c.z, yaw, W, D), [c.x, c.z]];
        let y = Math.max(a.y, b.y) + LAYER.SIDEWALK;
        if (hasG) {
          const q = K.map(([x, z]) => ground(x, z)),
            hs = q.map((o) => o[0]);
          if (hs.some((h) => !Number.isFinite(h)) || q.some((o) => o[1] > 3) || Math.max(...hs) - Math.min(...hs) > 0.6)
            continue;
          y = Math.max(y, ...hs) + 0.14;
        } // yards and paving only: no lawns, parks or land below viaducts
        if (
          K.some(([x, z]) => {
            const h = t.h.at(x, z);
            return h > y - 0.12 || h < y - 2.2;
          })
        )
          continue;
        if (
          E.some((o) => o !== e && o.st !== 'T' && hit(o, K, hw(o) + 0.4)) ||
          parks.some((q) => K.some(([x, z]) => inPoly(q.ring, x, z))) ||
          rail.some((q) => hit(q, K, (q.tracks || 2) * 2.1 + 3)) ||
          banks.some((q) => q.p.some((k) => Math.hypot(k.x - c.x, k.z - c.z) < k.w / 2 + 12))
        )
          continue;
        best = { ...box, y, sd };
        bv = v;
      }
    }
  }
  return best;
}
const STYLE = (z, r) =>
  z === Z.OLDTOWN || z === Z.HERITAGE
    ? r.chance(0.7)
      ? 'tiled'
      : 'open'
    : z === Z.CBD || z === Z.TECH || z === Z.WATERFRONT
      ? r.pick(['wing', 'flat', 'arc', 'wing'])
      : z === Z.CIVIC || z === Z.RES_LOW || z === Z.HILLSIDE
        ? r.pick(['open', 'arc', 'flat'])
        : r.pick(['arc', 'flat', 'open', 'arc', 'wing']);
export default {
  lods: [0, 1],
  build(t, lod, out) {
    for (const g of stationEntrances(t)) {
      if (!t.inCell(g.x, g.z)) continue;
      const mb = out.mesh('city'),
        r = new Rng(g.key ^ 0x51ed),
        style = STYLE(t.zone(g.x, g.z), r),
        lines = g.lines.map((l) => ({ ...l, color: l.color ?? LINE[l.id] ?? 0x3a78c8 })),
        exits = [];
      let no = 0;
      mb.setSeed(g.key & 255);
      const on = (o, y, f) => {
          mb.push().translate(o.x, y, o.z).rotateY(o.yaw);
          f();
          mb.pop();
        },
        wd = (o, x, z) => [
          o.x + x * Math.cos(o.yaw) + z * Math.sin(o.yaw),
          o.z - x * Math.sin(o.yaw) + z * Math.cos(o.yaw),
        ];
      const way = (o, l, y) => {
        const [x, z] = wd(o, 0, l / 2 - 1);
        exits.push({
          x: +x.toFixed(2),
          y: +y.toFixed(2),
          z: +z.toFixed(2),
          dx: +(-Math.sin(o.yaw)).toFixed(4),
          dz: +(-Math.cos(o.yaw)).toFixed(4),
        });
      };
      for (const o of g.items) {
        const drop = o.y - o.y0 + 0.12,
          q = r.fork(no * 7 + o.kind.length);
        if (o.kind === 'entrance') {
          no++;
          on(o, o.y, () => {
            entrance(mb, { w: o.w, l: o.l, drop, style, lines, no, back: o.back, lod, r: q });
            totem(mb, { x: o.back * (o.w / 2 - 0.2), z: o.l / 2 + 0.75, drop, lines, lod });
          });
          way(o, o.l, o.y);
          if (lod === 0) out.block({ x: o.x, z: o.z, yaw: o.yaw, w: o.w, d: o.l, y0: o.y0 - 0.2, y1: o.y + 2.8 });
        } else if (o.kind === 'lift') on(o, o.y, () => lift(mb, { w: o.w, l: o.l, drop, lines, lod }));
        else on(o, o.y, () => vent(mb, { w: o.w, l: o.l, drop, lod, r: q, back: o.back }));
        if (lod === 0 && o.kind !== 'entrance')
          out.block({
            x: o.x,
            z: o.z,
            yaw: o.yaw,
            w: o.w,
            d: o.l,
            y0: o.y0 - 0.2,
            y1: o.y + (o.kind === 'lift' ? 2.8 : 0.5),
          });
      }
      const pls = [];
      for (const x of g.far.slice(0, 4)) {
        const p = findPlaza(t, g, pls, x);
        if (p) pls.push(p);
      }
      if (
        !pls.length &&
        (g.items.filter((i) => i.kind === 'entrance').length < 3 ||
          g.lines.length > 1 ||
          !g.items.some((i) => i.kind === 'lift'))
      ) {
        const p = findPlaza(t, g, pls, null);
        if (p) pls.push(p);
      }
      for (const pl of pls) {
        no++;
        const q = r.fork(98 + no),
          a = { x: 0, z: -0.7, w: 3, l: LEN };
        on(pl, pl.y, () => {
          plaza(mb, { w: pl.w, d: pl.d, lod, r: q });
          mb.push()
            .translate(-1.6, 0, a.z + 0.1)
            .rotateY(Math.PI / 2);
          entrance(mb, { w: a.w, l: a.l, drop: -0.01, style, lines, no, back: 1, lod, r: q });
          mb.pop();
          totem(mb, { x: 2.3, z: 1.6, drop: -0.01, lines, lod });
          mb.push().translate(-1.6, 0, 2.55);
          lift(mb, { w: 2.1, l: 1.8, drop: -0.01, lines, lod });
          mb.pop();
          mb.push().translate(4.1, 0, -2.2);
          ventTower(mb, { lines, lod, r: q });
          mb.pop();
        });
        const o = { ...pl, yaw: pl.yaw + Math.PI / 2 },
          c = wd(pl, -1.6, a.z + 0.1);
        o.x = c[0];
        o.z = c[1];
        way(o, a.l, pl.y);
        if (lod === 0) {
          out.block({ x: o.x, z: o.z, yaw: o.yaw, w: a.w, d: a.l, y0: pl.y - 0.2, y1: pl.y + 2.9 });
          const k = wd(pl, 4.1, -2.2);
          out.block({ x: k[0], z: k[1], yaw: pl.yaw, w: 2, d: 2.6, y0: pl.y - 0.2, y1: pl.y + 5.4 });
        }
        out.walk(lotCorners(pl.x, pl.z, pl.yaw, pl.w, pl.d).map(([x, z]) => [x, pl.y, z]));
      }
      if (exits.length) out.extra('metro', { st: g.st.map((s) => s.id), exits });
    }
  },
};
// Line colours of plan/masterplan.js; the station records of the tiles carry only the line id.
const LINE = { m1: 0xf5a01a, m2: 0xe5383b, m3: 0x1e9ed8, m4: 0x1fae8c, m5: 0xb52a7a, m6: 0xe85298, m7: 0x0a78c0 };
