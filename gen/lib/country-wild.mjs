// Forest and mountains: hiking trails from the roads to the summits with signs, benches, rest huts and view decks, masts, one ropeway, quarries, cemeteries on terraces at the
// foot of the hills, clearings with log piles beside the forest roads. Everything keeps off roads, lots, tracks and water (raster `busy`, 10 m squares).
import { ZONES as Z, ROADS as R } from '../../core/constants.js';
import { HeightField, CellGrid } from '../../core/heightfield.js';
import { hash01 } from '../../core/rng.js';
import { chaikin, resample } from '../../core/geo.js';
import { relief, clear } from './country-power.mjs';
import { THINGS, TI, sagOf } from '../../src/layers/countryside-fields.js';
const NB = 4800,
  ci = (v) => Math.max(0, Math.min(NB - 1, Math.floor((v + 24000) / 10))),
  r2 = (v) => Math.round(v * 100) / 100,
  LIM = 23700;
export function wild(D, ras, taken, log) {
  const T = new HeightField(D.H, 4801, 10),
    zones = new CellGrid(D.zones, 2400, 20),
    { busy } = ras,
    things = [],
    works = [],
    cables = [],
    clearings = [],
    marks = [],
    use = taken.slice(),
    wood = (x, z) => zones.at(x, z) === Z.FOREST;
  // exact tests for the trails: water, river beds with their banks, tracks, openings of the terrain, lots
  const nw = D.water ? Math.round(Math.sqrt(D.water.length)) : 0,
    wetAt = (x, z) => {
      if (!nw) return false;
      for (const a of [-2, 2])
        for (const b of [-2, 2])
          if (
            D.water[
              Math.max(0, Math.min(nw - 1, Math.round((z + b + 24000) / 10))) * nw +
                Math.max(0, Math.min(nw - 1, Math.round((x + a + 24000) / 10)))
            ]
          )
            return true;
      return false;
    };
  const blocked = (x, z) => {
    if (wetAt(x, z)) return true;
    const k =
        Math.max(0, Math.min(95, Math.floor((z + 24000) / 500))) * 96 +
        Math.max(0, Math.min(95, Math.floor((x + 24000) / 500))),
      S = D.seg,
      L = D.lots;
    for (let q = D.segB.off[k]; q < D.segB.off[k + 1]; q++) {
      const o = D.segB.ix[q] * 7,
        kd = S[o + 5];
      if (kd !== 3 && kd !== 4 && kd !== 6) continue;
      const dx = S[o + 2] - S[o],
        dz = S[o + 3] - S[o + 1],
        t = Math.max(0, Math.min(1, ((x - S[o]) * dx + (z - S[o + 1]) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(x - S[o] - dx * t, z - S[o + 1] - dz * t) < (kd === 4 ? S[o + 6] : S[o + 4]) + 1.5) return true;
    }
    for (let q = D.lotB.off[k]; q < D.lotB.off[k + 1]; q++) {
      const o = D.lotB.ix[q] * 6,
        c = Math.cos(L[o + 2]),
        s = Math.sin(L[o + 2]),
        dx = x - L[o],
        dz = z - L[o + 1];
      if (Math.abs(dx * c - dz * s) < L[o + 3] / 2 + 1.5 && Math.abs(dx * s + dz * c) < L[o + 4] / 2 + 1.5) return true;
    }
    return false;
  };
  // ways never cross or touch each other: places of all ways laid so far
  const laid = new Map(),
    lk = (x, z) => Math.floor(x / 10) * 9001 + Math.floor(z / 10),
    lay = (L) => {
      for (let i = 1; i < L.length; i++) {
        const a = L[i - 1],
          b = L[i],
          n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
        for (let k = 0; k <= n; k++) {
          const p = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n],
            q = lk(...p);
          if (!laid.has(q)) laid.set(q, []);
          laid.get(q).push(p);
        }
      }
    },
    touches = (L, r = 5) => {
      for (let i = 1; i < L.length; i++) {
        const a = L[i - 1],
          b = L[i],
          n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
        for (let k = 0; k <= n; k++) {
          const x = a[0] + ((b[0] - a[0]) * k) / n,
            z = a[1] + ((b[1] - a[1]) * k) / n;
          for (let u = -1; u <= 1; u++)
            for (let v = -1; v <= 1; v++)
              for (const p of laid.get(lk(x + u * 10, z + v * 10)) || [])
                if (Math.hypot(p[0] - x, p[1] - z) < r) return true;
        }
      }
      return false;
    };
  const straight = (q, b) => {
    const a = [q[0] + q[2] * (q[4] + 0.4), q[1] + q[3] * (q[4] + 0.4)],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let s = 0; s <= l; s += 2) {
      const x = a[0] + ((b[0] - a[0]) * s) / l,
        z = a[1] + ((b[1] - a[1]) * s) / l;
      if (blocked(x, z)) return false;
    }
    return !touches([a, b]);
  };
  const hit = (x, z, r) => use.some((q) => Math.hypot(q[0] - x, q[1] - z) < r + q[2]),
    take = (x, z, r) => use.push([x, z, r]),
    put = (id, x, z, y, yaw = 0, s = 1, seed = 0) => things.push([id, r2(x), r2(z), r2(y), yaw, s, seed]);
  /** Thing on natural ground: on the highest place below it. */
  const stand = (id, x, z, yaw, lim, up = 0) => {
    const [, w, d] = THINGS[TI[id]],
      [lo, hi] = relief(T, x, z, yaw, w, d, 2.5);
    if (hi - lo > lim || !clear(busy, x, z, yaw, w, d) || Math.abs(x) > LIM || Math.abs(z) > LIM) return false;
    put(id, x, z, hi + up, yaw, 1, Math.floor(hash01(Math.round(x), Math.round(z), 5) * 250));
    return true;
  };
  // places beside roads that have wood behind them: [x, z, outwards dx, dz, half width of the corridor, class]
  const side = [];
  for (const e of D.roads) {
    const p = e.pts;
    let acc = 0;
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1],
        b = p[i],
        l = Math.hypot(b[0] - a[0], b[2] - a[2]);
      acc += l;
      if (acc < 40 || l < 1) continue;
      acc = 0;
      const x = (a[0] + b[0]) / 2,
        z = (a[2] + b[2]) / 2,
        dx = (b[0] - a[0]) / l,
        dz = (b[2] - a[2]) / l,
        h = e.w / 2 + Math.max(e.swL || 0, e.swR || 0);
      for (const s of [1, -1]) if (wood(x + dz * s * 40, z - dx * s * 40)) side.push([x, z, dz * s, -dx * s, h, e.cls]);
    }
  }
  const forestRoad = side.filter((q) => q[5] === R.MOUNTAIN),
    key = (q, k) => hash01(Math.round(q[0]), Math.round(q[1]), k);
  // ---- quarries: benches of rock that climb the slope above a level yard
  const benches = (q, W, depths, kind, jag, minRise, start) => {
    // q: place beside a road; returns false when the ground does not suit
    const [x0, z0, gx, gz, h] = q,
      ax = -gz,
      az = gx,
      P = (a, s) => [x0 + gx * (h + start + s) + ax * a, z0 + gz * (h + start + s) + az * a],
      n = Math.round(W / 8),
      lines = [];
    let s = 0;
    for (let i = 0; i <= depths.length; i++) {
      const l = [];
      for (let k = 0; k <= n; k++)
        l.push([(k / n - 0.5) * W, s + (jag && i ? (hash01(i, k, Math.round(x0), 61) - 0.5) * jag : 0)]);
      lines.push(l);
      s += depths[i] || 0;
    }
    const out = [];
    let prev = null;
    for (let i = 0; i < depths.length; i++) {
      const poly = [...lines[i], ...lines[i + 1].slice().reverse()].map(([a, b]) => P(a, b));
      let lo = 1e9,
        hi = -1e9;
      for (let k = 0; k <= n; k++)
        for (let j = 0; j <= 4; j++) {
          const [x, z] = P(lines[i][k][0], lines[i][k][1] + ((lines[i + 1][k][1] - lines[i][k][1]) * j) / 4),
            y = T.at(x, z);
          lo = Math.min(lo, y);
          hi = Math.max(hi, y);
        }
      const y = Math.max(hi + 0.15, prev === null ? -1e9 : prev + minRise),
        c = poly.reduce((m, v) => [m[0] + v[0] / poly.length, m[1] + v[1] / poly.length], [0, 0]);
      out.push({
        k: 'bench',
        q: kind,
        x: r2(c[0]),
        z: r2(c[1]),
        y: r2(y),
        y0: r2(lo - 1.2),
        b: prev === null ? null : r2(prev),
        p: poly.flatMap((v) => [Math.round((v[0] - r2(c[0])) * 100), Math.round((v[1] - r2(c[1])) * 100)]),
        n: n + 1,
        i,
        last: i === depths.length - 1 ? 1 : 0,
      });
      prev = y;
    }
    return { out, P, yaw: Math.atan2(gx, gz), depth: s };
  };
  const area = (q, W, L, start) => {
      const [x0, z0, gx, gz, h] = q,
        cx = x0 + gx * (h + start + L / 2),
        cz = z0 + gz * (h + start + L / 2);
      return { cx, cz, yaw: Math.atan2(gx, gz) };
    },
    prof = (q, start, s) => T.at(q[0] + q[2] * (q[4] + start + s), q[1] + q[3] * (q[4] + start + s));
  let nq = 0;
  const sites = [],
    cand = []; // roads through the hills first, other roads at the edge of the forest next; where the full size does not fit, a smaller one
  for (const [W, QD, more] of [
    [96, [30, 13, 12, 12, 11, 11, 10], 0],
    [96, [30, 13, 12, 12, 11, 11, 10], 1],
    [74, [26, 12, 11, 10, 9], 1],
  ]) {
    const QL = QD.reduce((a, b) => a + b),
      f0 = QD[0],
      C = (more ? side.filter((q) => q[5] >= R.COLLECTOR) : forestRoad)
        .map((q) => {
          const f = (prof(q, 25, f0) - prof(q, 25, 0)) / f0,
            s = (prof(q, 25, QL) - prof(q, 25, f0)) / (QL - f0);
          return {
            q,
            c:
              s > 0.24 && s < 0.62 && f > -0.05 && f < 0.32
                ? Math.max(0, f) * 5 + Math.abs(s - 0.42) * 2 + key(q, 3) * 0.3
                : 99,
          };
        })
        .filter((v) => v.c < 9)
        .sort((a, b) => a.c - b.c);
    cand.push(...C);
    for (const { q } of C) {
      if (nq >= 3) break;
      const a = area(q, W, QL, 25);
      if (
        sites.some((s) => Math.hypot(s[0] - a.cx, s[1] - a.cz) < 4500) ||
        hit(a.cx, a.cz, 80) ||
        !clear(busy, a.cx, a.cz, a.yaw, W + 8, QL + 4) ||
        !wood(a.cx, a.cz)
      )
        continue;
      const B = benches(q, W, QD, 'rock', 4.5, 2.2, 25);
      if (B.out[0].y - B.out[0].y0 > 12.5 || !straight(q, B.P(0, 0.4))) continue;
      nq++;
      sites.push([a.cx, a.cz]);
      take(a.cx, a.cz, 80);
      works.push(...B.out);
      const Y = B.out[0].y,
        at = (id, u, s, t, o = 0) => {
          const [x, z] = B.P((u * W) / 96, s);
          put(id, x, z, Y + 0.01 + o, B.yaw + t, 1, nq);
        };
      at('cty_crusher', -26, 14, Math.PI / 2);
      at('cty_cone', 6, 17, 0);
      at('cty_cone', 23, 14, 0);
      at('truck_dump', 36, 8, 1.4);
      at('truck_dump', -8, 7, 1.7);
      at('cty_dozer', 40, 21, 2.2);
      const [ex, ez] = B.P(14, 30 + 8);
      put('con_excavator', ex, ez, B.out[1].y + 0.01, B.yaw + 2.6, 1, 1);
      clearings.push(...rectOf(B.P, W, QL, 4));
      const outl = [B.P(-W / 2, 0), B.P(W / 2, 0), B.P(W / 2, QL), B.P(-W / 2, QL)];
      marks.push({ poly: outl.map((v) => v.map(r2)), kind: 'quarry', color: 0xcfc6b6 });
      road([[q[0] + q[2] * (q[4] + 0.4), q[1] + q[3] * (q[4] + 0.4)], B.P(0, 0.4)], 4.2, 'gravel');
    }
  }
  // ---- cemeteries on terraces at the edge of the city
  let nc = 0;
  const CD = [7, 7, 7, 7, 7, 7],
    CL = 42,
    cc = side
      .filter((q) => q[5] !== R.MOUNTAIN && q[5] >= R.AVENUE)
      .map((q) => {
        const s = (prof(q, 24, CL) - prof(q, 24, 0)) / CL;
        return { q, c: s > 0.13 && s < 0.36 ? Math.abs(s - 0.22) + key(q, 4) * 0.2 : 99 };
      })
      .filter((v) => v.c < 9)
      .sort((a, b) => a.c - b.c),
    cs = [];
  for (const { q } of cc) {
    if (nc >= 7) break;
    const a = area(q, 46, CL, 24);
    if (
      cs.some((s) => Math.hypot(s[0] - a.cx, s[1] - a.cz) < 2600) ||
      hit(a.cx, a.cz, 40) ||
      !clear(busy, a.cx, a.cz, a.yaw, 48, CL)
    )
      continue;
    const B = benches(q, 46, CD, 'stone', 0, 0.75, 24);
    if (
      B.out[0].y - B.out[0].y0 > 7 ||
      !straight(q, B.P(0, 0.4)) ||
      B.out.some((o, i) => i && o.y - B.out[i - 1].y > 3.6)
    )
      continue;
    nc++;
    cs.push([a.cx, a.cz]);
    take(a.cx, a.cz, 36);
    works.push(...B.out.map((o) => ({ ...o, st: 1 })));
    clearings.push(...rectOf(B.P, 46, CL, 2));
    marks.push({
      poly: [B.P(-23, 0), B.P(23, 0), B.P(23, CL), B.P(-23, CL)].map((v) => v.map(r2)),
      kind: 'cemetery',
      color: 0xc9cbc4,
    });
    B.out.forEach((o, i) => {
      for (const u of [-15.4, -6.6, 6.6, 15.4])
        for (const s of [2.4, 5.4])
          if (hash01(nc, i, Math.round(u), s) > 0.06) {
            const [x, z] = B.P(u, i * 7 + s);
            put(
              hash01(nc, i, Math.round(u * 3), 8) < 0.5 ? 'park_graves_a' : 'park_graves_b',
              x,
              z,
              o.y + 0.01,
              B.yaw + Math.PI,
              1,
              i,
            );
          }
    });
    road([[q[0] + q[2] * (q[4] + 0.4), q[1] + q[3] * (q[4] + 0.4)], B.P(0, 0.4)], 2.4, 'stone');
  }
  // ---- clearings with timber beside the forest roads
  let nl = 0;
  const cl = [];
  for (const q of forestRoad) {
    if (key(q, 6) > 0.4) continue;
    const r = 11 + key(q, 7) * 6,
      x = q[0] + q[2] * (q[4] + r + 14),
      z = q[1] + q[3] * (q[4] + r + 14);
    if (
      cl.some((s) => Math.hypot(s[0] - x, s[1] - z) < 330) ||
      hit(x, z, r + 6) ||
      !wood(x, z) ||
      T.slope(x, z) > 0.36 ||
      !straight(q, [x, z]) ||
      !clear(busy, x, z, 0, r * 1.5, r * 1.5)
    )
      continue;
    const yaw = Math.atan2(q[2], q[3]);
    let k = 0;
    for (const [u, v] of [
      [-4, 3],
      [4, 3.4],
      [-3.6, -2],
      [4.4, -2.2],
    ])
      if (
        stand(
          'cty_logs',
          x + Math.cos(yaw) * u + Math.sin(yaw) * v,
          z - Math.sin(yaw) * u + Math.cos(yaw) * v,
          yaw,
          2.2,
        )
      )
        k++;
    if (!k) continue;
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4 + key(q, 9) * 6,
        d = 0.8 + i * 0.42,
        X = x + q[2] * 9.4 + Math.cos(a) * d,
        W = z + q[3] * 9.4 + Math.sin(a) * d;
      if (!clear(busy, X, W, 0, 1, 1) || Math.abs(X) > LIM || Math.abs(W) > LIM) continue;
      const [lo, hi] = relief(T, X, W, a, 0.8, 0.8, 0.8);
      if (hi - lo < 0.5) put('cty_stumps', X, W, lo + 0.05, a, 0.8 + hash01(i, nl, 7) * 0.5);
    }
    if (key(q, 8) < 0.4) stand('cty_dozer', x - q[2] * 7, z - q[3] * 7, yaw + 1, 0.3, -0.3);
    nl++;
    cl.push([x, z]);
    take(x, z, r);
    clearings.push({ x: r2(x), z: r2(z), r: r2(r), p: [[r2(x), r2(z)]] });
    road(
      [
        [q[0] + q[2] * (q[4] + 0.4), q[1] + q[3] * (q[4] + 0.4)],
        [x - q[2] * 9.5, z - q[3] * 9.5],
      ],
      3,
      'gravel',
    );
  }
  // ---- summits and the trails up to them
  const tops = [];
  for (let j = 5; j < 475; j++)
    for (let i = 5; i < 475; i++) {
      const x = i * 100 - 23950,
        z = j * 100 - 23950;
      if (!wood(x, z)) continue;
      let b = [x, z, T.at(x, z)];
      if (b[2] < 110) continue;
      for (let k = 0; k < 14; k++) {
        let m = b;
        for (let a = 0; a < 8; a++) {
          const X = b[0] + Math.cos(a * 0.785) * 12,
            W = b[1] + Math.sin(a * 0.785) * 12,
            y = T.at(X, W);
          if (y > m[2]) m = [X, W, y];
        }
        if (m === b) break;
        b = m;
      }
      if (Math.hypot(b[0] - x, b[1] - z) > 90) continue;
      let ok = true;
      for (let a = 0; a < 16 && ok; a++)
        for (const r of [120, 260, 420])
          if (T.at(b[0] + Math.cos(a * 0.3927) * r, b[1] + Math.sin(a * 0.3927) * r) > b[2] - 0.5) {
            ok = false;
            break;
          }
      if (ok && !tops.some((t) => Math.hypot(t[0] - b[0], t[1] - b[1]) < 300)) tops.push(b);
    }
  const grid = new Map(),
    gk = (x, z) => Math.floor(x / 500) * 1000 + Math.floor(z / 500);
  for (const q of side) {
    const k = gk(q[0], q[1]);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(q);
  }
  const nearest = (x, z) => {
    let b = null,
      bd = 3200;
    for (let a = -7; a <= 7; a++)
      for (let c = -7; c <= 7; c++)
        for (const q of grid.get(gk(x + a * 500, z + c * 500)) || []) {
          const d = Math.hypot(q[0] - x, q[1] - z) + (q[2] * (x - q[0]) + q[3] * (z - q[1]) < 0 ? 200 : 0);
          if (d < bd) {
            bd = d;
            b = q;
          }
        }
    return b && [b, bd];
  };
  const list = tops
      .map((t) => {
        const n = nearest(t[0], t[1]);
        return n && { t, q: n[0], d: n[1] };
      })
      .filter(
        (v) =>
          v && v.d > 160 && !hit(v.t[0], v.t[1], 60) && Math.abs(v.t[0]) < LIM - 300 && Math.abs(v.t[1]) < LIM - 300,
      )
      .sort((a, b) => a.d - b.d),
    done = [];
  let km = 0;
  for (const { t, q } of list) {
    if (done.length >= 34) break;
    if (done.some((v) => Math.hypot(v.t[0] - t[0], v.t[1] - t[1]) < 1150)) continue;
    const s = [q[0] + q[2] * (q[4] + 1), q[1] + q[3] * (q[4] + 1)],
      path = climb([s[0] + q[2] * 12, s[1] + q[3] * 12], t);
    if (!path) continue;
    const L = resample([s, ...path], 7);
    if (L.some((p) => blocked(p[0], p[1])) || touches(L)) continue;
    km += (L.length * 7) / 1000;
    done.push({ t, q });
    road(L, 1.4, 'trail');
    clearings.push(...pieces(L, 1.3));
    const at = (i, o) => {
        const a = L[Math.max(0, i - 1)],
          b = L[Math.min(L.length - 1, i + 1)],
          l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return [
          L[i][0] + ((b[1] - a[1]) / l) * o,
          L[i][1] - ((b[0] - a[0]) / l) * o,
          Math.atan2(b[0] - a[0], b[1] - a[1]),
        ];
      },
      small = (id, i, o, turn) => {
        const [x, z, y] = at(i, o);
        if (busy[ci(z) * NB + ci(x)] && i > 4) return;
        const [, w, d] = THINGS[TI[id]],
          [lo, hi] = relief(T, x, z, y + turn, w, d, 0.6),
          g = T.at(x, z) - 0.03;
        if (hi - g > 0.42 || g - lo > 0.42 || wetAt(x, z)) return;
        put(id, x, z, g, y + turn, 1, i);
        clearings.push({ x: r2(x), z: r2(z), r: 0.8, p: [[r2(x), r2(z)]] });
      };
    small('cty_sign', Math.min(2, L.length - 1), 1.7, Math.PI);
    for (let i = 55; i < L.length - 12; i += 58) {
      small('cty_sign', i, 1.6, Math.PI / 2);
      small('cty_bench', i + 5, -1.9, Math.PI / 2);
    }
    for (let i = Math.floor(L.length * 0.5); i < L.length * 0.8; i += 2) {
      const [x, z, y] = at(i, 5);
      if (L.length > 60 && stand('cty_hut', x, z, y - Math.PI / 2, 1.3, 0.05)) {
        clearings.push({ x: r2(x), z: r2(z), r: 5, p: [[r2(x), r2(z)]] });
        break;
      }
    }
    for (let a = 0; a < 8; a++) {
      const x = t[0] + Math.cos(a * 0.785) * 6.5,
        z = t[1] + Math.sin(a * 0.785) * 6.5,
        yaw = Math.atan2(t[0] * -0.2 + 2000 - x, 3000 - z);
      if (stand('cty_view', x, z, yaw, 3.4, 0.35)) {
        clearings.push({ x: r2(x), z: r2(z), r: 9, p: [[r2(x), r2(z)]] });
        break;
      }
    }
    take(t[0], t[1], 24);
  }
  // ---- masts on the six best summits near the city
  let nm = 0;
  for (const t of tops
    .slice()
    .sort((a, b) => b[2] - Math.hypot(b[0], b[1]) * 0.03 - (a[2] - Math.hypot(a[0], a[1]) * 0.03))) {
    if (nm >= 6) break;
    if (use.some((q) => q[3] === 'mast' && Math.hypot(q[0] - t[0], q[1] - t[1]) < 4200)) continue;
    for (let a = 0; a < 10; a++) {
      const x = t[0] + Math.cos(a * 0.63) * 17,
        z = t[1] + Math.sin(a * 0.63) * 17;
      if (stand('cty_mast', x, z, a, 3.2, 0.1)) {
        nm++;
        use.push([x, z, 10, 'mast']);
        clearings.push({ x: r2(x), z: r2(z), r: 7, p: [[r2(x), r2(z)]] });
        break;
      }
    }
  }
  // ---- one ropeway
  let rope = 0;
  for (const { t, q } of list) {
    if (rope) break;
    const d = Math.hypot(t[0] - q[0], t[1] - q[1]),
      rise = t[2] - T.at(q[0], q[1]);
    if (d < 750 || d > 2400 || rise < 190) continue;
    const dx = (t[0] - q[0]) / d,
      dz = (t[1] - q[1]) / d,
      yaw = Math.atan2(dx, dz);
    let A = null,
      B = null;
    for (let s = 24; s < 120 && !A; s += 6) {
      const x = q[0] + dx * s,
        z = q[1] + dz * s,
        [lo, hi] = relief(T, x, z, yaw, 15, 22);
      if (hi - lo < 10 && clear(busy, x, z, yaw, 17, 24) && !hit(x, z, 12)) A = [x, z, hi + 0.2];
    }
    for (let s = 20; s < 160 && !B; s += 6) {
      const x = t[0] - dx * s,
        z = t[1] - dz * s,
        [lo, hi] = relief(T, x, z, yaw, 15, 22);
      if (hi - lo < 10.4 && clear(busy, x, z, yaw, 17, 24)) B = [x, z, hi + 0.2];
    }
    if (!A || !B) continue;
    const D2 = Math.hypot(B[0] - A[0], B[1] - A[1]),
      n = Math.round(D2 / 125),
      P = [[A[0] + dx * 9, A[2], A[1] + dz * 9, yaw, 'cty_ropestn']];
    let ok = true;
    for (let i = 1; i < n; i++) {
      const s = (i / n) * D2,
        x = A[0] + dx * s,
        z = A[1] + dz * s;
      if (!clear(busy, x, z, yaw, 6, 6)) {
        ok = ok && T.at(x, z) > 0;
        continue;
      }
      P.push([x, T.at(x, z), z, yaw, 'cty_ropetower']);
    }
    P.push([B[0] - dx * 9, B[2], B[1] - dz * 9, yaw, 'cty_ropestn']);
    const h = (p) => p[1] + (p[4] === 'cty_ropestn' ? 5.6 : 14.6);
    for (let i = 1; i < P.length && ok; i++) {
      const a = P[i - 1],
        b = P[i],
        l = Math.hypot(b[0] - a[0], b[2] - a[2]);
      for (let k = 1; k < 12; k++) {
        const u = k / 12,
          y = h(a) + (h(b) - h(a)) * u - sagOf(l) * 4 * u * (1 - u);
        if (y - T.at(a[0] + (b[0] - a[0]) * u, a[2] + (b[2] - a[2]) * u) < 4.2 && k > 1 && k < 11) ok = false;
      }
    }
    if (!ok) continue;
    rope = 1;
    put('cty_ropestn', A[0], A[1], A[2], yaw);
    put('cty_ropestn', B[0], B[1], B[2], yaw + Math.PI);
    for (const p of P) if (p[4] === 'cty_ropetower') put(p[4], p[0], p[2], p[1], yaw);
    clearings.push(
      { x: r2(A[0]), z: r2(A[1]), r: 14, p: [[r2(A[0]), r2(A[1])]] },
      { x: r2(B[0]), z: r2(B[1]), r: 14, p: [[r2(B[0]), r2(B[1])]] },
      ...pieces(
        resample(
          [
            [A[0], A[1]],
            [B[0], B[1]],
          ],
          60,
        ),
        4.5,
      ),
    );
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1],
        b = P[i],
        l = Math.hypot(b[0] - a[0], b[2] - a[2]);
      cables.push({
        x: r2((a[0] + b[0]) / 2),
        z: r2((a[2] + b[2]) / 2),
        a: [r2(a[0]), r2(a[1]), r2(a[2]), +yaw.toFixed(4), TI[a[4]]],
        b: [r2(b[0]), r2(b[1]), r2(b[2]), +yaw.toFixed(4), TI[b[4]]],
        f: [0, 1],
      });
      const u = 0.5,
        y = h(a) + (h(b) - h(a)) * u - sagOf(l);
      const o = i % 2 ? 2.4 : -2.4;
      put('cty_cabin', (a[0] + b[0]) / 2 + Math.cos(yaw) * o, (a[2] + b[2]) / 2 - Math.sin(yaw) * o, y, yaw, 1, i);
    }
  }
  log(`candidates: quarry ${cand.length}, cemetery ${cc.length}, ropeway ${list.length}`);
  log(
    `wild: ${nq} quarries, ${nc} cemeteries, ${nl} clearings with timber, ${done.length} trails (${km.toFixed(1)} km), ${nm} masts, ${rope} ropeway, ${tops.length} summits`,
  );
  return { things, works, cables, clearings, marks };

  /** A way that lies on the ground, cut into cells of 250 m (each cell gets the points it needs, one more on both sides). */
  function road(L, w, q) {
    const pts = L.length < 3 ? resample(L, 5) : L,
      cells = new Map();
    lay(pts);
    if (q !== 'trail') clearings.push(...pieces(pts, w / 2 + 0.4));
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i],
        b = pts[i + 1],
        x0 = Math.min(a[0], b[0]) - w,
        x1 = Math.max(a[0], b[0]) + w,
        z0 = Math.min(a[1], b[1]) - w,
        z1 = Math.max(a[1], b[1]) + w;
      for (let c = Math.floor(x0 / 250); c <= Math.floor(x1 / 250); c++)
        for (let d = Math.floor(z0 / 250); d <= Math.floor(z1 / 250); d++) {
          const k = c * 1000 + d;
          if (!cells.has(k)) cells.set(k, { c, d, s: [] });
          cells.get(k).s.push(i);
        }
    }
    for (const { c, d, s } of cells.values()) {
      let i = 0;
      while (i < s.length) {
        let j = i;
        while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
        const a = Math.max(0, s[i] - 1),
          b = Math.min(pts.length - 1, s[j] + 2),
          x = c * 250 + 125,
          z = d * 250 + 125;
        works.push({
          k: 'way',
          q,
          w,
          x,
          z,
          a: s[i] - a,
          b: b - s[j] - 1,
          p: pts.slice(a, b + 1).flatMap((v) => [Math.round((v[0] - x) * 100), Math.round((v[1] - z) * 100)]),
        });
        i = j + 1;
      }
    }
  }
  function climb(a, b) {
    const G = 24,
      m = 14,
      x0 = Math.min(a[0], b[0]) - m * G,
      z0 = Math.min(a[1], b[1]) - m * G,
      nx = Math.ceil((Math.abs(a[0] - b[0]) + 2 * m * G) / G),
      nz = Math.ceil((Math.abs(a[1] - b[1]) + 2 * m * G) / G),
      H = new Float32Array(nx * nz),
      W = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const x = x0 + i * G,
          z = z0 + j * G,
          q = busy[ci(z) * NB + ci(x)];
        H[j * nx + i] = T.at(x, z);
        W[j * nx + i] =
          Math.abs(x) > LIM || Math.abs(z) > LIM
            ? 900
            : q === 2
              ? 400
              : q
                ? 40
                : hit(x, z, 3) && Math.hypot(x - b[0], z - b[1]) > 30
                  ? 60
                  : 1;
      }
    const c = (p) => Math.round((p[1] - z0) / G) * nx + Math.round((p[0] - x0) / G),
      s = c(a),
      g = c(b),
      D3 = new Float64Array(nx * nz).fill(Infinity),
      from = new Int32Array(nx * nz).fill(-1),
      heap = [[0, s]];
    D3[s] = 0;
    const N8 = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
      [2, 1],
      [1, 2],
      [-2, 1],
      [-1, 2],
      [2, -1],
      [1, -2],
      [-2, -1],
      [-1, -2],
    ];
    const push = (e) => {
        heap.push(e);
        let i = heap.length - 1;
        while (i) {
          const p = (i - 1) >> 1;
          if (heap[p][0] <= heap[i][0]) break;
          [heap[p], heap[i]] = [heap[i], heap[p]];
          i = p;
        }
      },
      pop = () => {
        const r = heap[0],
          l = heap.pop();
        if (heap.length) {
          heap[0] = l;
          let i = 0;
          for (;;) {
            let k = i * 2 + 1;
            if (k >= heap.length) break;
            if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++;
            if (heap[i][0] <= heap[k][0]) break;
            [heap[k], heap[i]] = [heap[i], heap[k]];
            i = k;
          }
        }
        return r;
      };
    while (heap.length) {
      const [, k] = pop();
      if (k === g) break;
      const i = k % nx,
        j = (k / nx) | 0;
      for (const [u, v] of N8) {
        const x = i + u,
          z = j + v;
        if (x < 0 || z < 0 || x >= nx || z >= nz) continue;
        const q = z * nx + x,
          l = Math.hypot(u, v) * G,
          gr = Math.abs(H[q] - H[k]) / l,
          d = D3[k] + l * (1 + (gr / 0.2) ** 2 * 1.1) * ((W[k] + W[q]) / 2);
        if (d < D3[q] - 1e-9) {
          D3[q] = d;
          from[q] = k;
          push([d + Math.hypot(x0 + x * G - b[0], z0 + z * G - b[1]), q]);
        }
      }
    }
    if (!(D3[g] < 60000)) return null;
    const p = [];
    for (let k = g; k !== -1; k = from[k]) p.push([x0 + (k % nx) * G, z0 + ((k / nx) | 0) * G]);
    p.reverse();
    if (p.length < 3) return null;
    p[0] = a;
    p[p.length - 1] = [b[0], b[1]];
    return chaikin(p, 2);
  }
}
/** Outline of a site as a capsule list for the vegetation. */
function rectOf(P, W, L, m) {
  const r = Math.min(13, L / 2),
    o = [],
    n = Math.max(1, Math.ceil((L + 2 * m - 2 * r) / (1.5 * r)));
  for (let k = 0; k <= n; k++) {
    const s = r - m + ((L + 2 * m - 2 * r) * k) / n,
      a = P(-W / 2 - m + r, s).map(r2),
      b = P(W / 2 + m - r, s).map(r2);
    o.push({ x: a[0], z: a[1], r, p: [a, b] });
  }
  return o;
}
/** A line cut into pieces of at most 200 m. */
function pieces(L, r) {
  const o = [];
  let i = 0;
  while (i < L.length - 1) {
    let j = i,
      s = 0;
    while (j < L.length - 1 && s < 170) {
      s += Math.hypot(L[j + 1][0] - L[j][0], L[j + 1][1] - L[j][1]);
      j++;
    }
    const p = L.slice(i, j + 1)
        .filter((_, k, a) => k % 3 === 0 || k === a.length - 1)
        .map((v) => v.map(r2)),
      m = p[p.length >> 1];
    o.push({ x: m[0], z: m[1], r, p });
    i = j;
  }
  return o;
}
