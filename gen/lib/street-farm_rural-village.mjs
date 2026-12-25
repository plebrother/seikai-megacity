// Settlements in the farmland (pattern farm_rural). All of them fill whole blocks of the lattice (gen/lib/street-farm_rural.mjs), so the field roads around them are their outer roads.
//   village   20 to 60 farmsteads along a winding street with back lanes; shrine, temple, graveyard, meeting hall, shop; the outline is a rounded cloud around the street, not the rectangle
//   ribbon    settlers' village of the dry fields: farmsteads in one row on both sides of a straight farm road, 600 to 1200 m long
//   estate    30 to 80 small houses that a developer put on one block of fields: two parallel lanes or a ring, one or two entrances
import { ROADS as R } from '../../core/constants.js';
import { Rng, hashN, hash01 } from '../../core/rng.js';
import { BU, BV, OFF, CU, CV, frame, toWorld } from './street-farm_rural.mjs';
const K = (d, m, n) => ((m + 512) * 1024 + n + 512) * 2 + d,
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** Road widths tell layoutBlock what a street is (blocks of farmland get no `areas` from stage 60): no other street of this pattern has one of these widths. */
export const WID = { main: 5.5, branch: 5.2, lane: 4.3, narrow: 3.9, ribbon: 5.3, estate: 5.1, estate2: 4.15 };
export const roleOf = (s) => {
  if (s.cls !== R.STREET && s.cls !== R.LANE) return '';
  const is = (w) => Math.abs(s.W - w) < 0.015;
  return is(WID.main) && s.cls === R.STREET
    ? 'main'
    : is(WID.branch)
      ? 'branch'
      : is(WID.lane) || is(WID.narrow)
        ? 'back'
        : is(WID.ribbon)
          ? 'ribbon'
          : is(WID.estate) || is(WID.estate2)
            ? 'estate'
            : '';
};
export const LANE = (o) => ({ cls: R.LANE, w: 4.4, sw: 0, pr: 14, ...o }),
  VL = (o) => LANE({ w: WID.lane, ...o });
const ringOf = (F, m0, n0, a, b, g = 0) =>
  [
    [-g, -g],
    [a * BU + g, -g],
    [a * BU + g, b * BV + g],
    [-g, b * BV + g],
  ].map(([u, v]) => toWorld(F, m0 * BU + OFF + u, n0 * BV + OFF + v).map((q) => Math.round(q * 10) / 10));

/** Looks for places, best first per cell of 1200 m: on flat land that is a little higher than the land around it, away from other housing. style: shares per cell { village, ribbon, estate }. */
export function settle(net, style, names) {
  const { sb } = net,
    lines = [],
    areas = [],
    hs = (p) => sb.hs(p[0], p[1]);
  let no = 0;
  for (const f of net.F) {
    const F = frame(f),
      r = net.range(f),
      node = (m, n) => net.node(f, m, n),
      taken = new Set();
    /** all blocks free, flat, farmland, nothing runs through */
    const free = (m0, n0, a, b) => {
      for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) if (taken.has((m0 + i) * 4096 + n0 + j)) return false;
      for (let m = m0; m <= m0 + a; m++) for (let n = n0; n <= n0 + b; n++) if (!node(m, n).in) return false;
      const q = net.rect(m0, n0, a, b);
      for (const [d, m, n] of [...q.rim, ...q.core]) if (!net.way(f, d, m, n)?.full) return false;
      for (let i = 0; i < a; i++)
        for (let j = 0; j < b; j++) {
          const p = toWorld(F, (m0 + i + 0.5) * BU, (n0 + j + 0.5) * BV);
          if (sb.zoneAt(p[0], p[1]) !== 'FARM' || !sb.inside(p[0], p[1]) || net.G.near(p[0], p[1], 55)) return false;
        }
      return true;
    };
    const take = (m0, n0, a, b) => {
      for (let i = -1; i <= a; i++) for (let j = -1; j <= b; j++) taken.add((m0 + i) * 4096 + n0 + j);
      const q = net.rect(m0, n0, a, b);
      for (const [d, m, n] of q.core) {
        net.ban[f].add(K(d, m, n));
        net.on[f].delete(K(d, m, n));
      }
      for (const [d, m, n] of q.rim) net.on[f].add(K(d, m, n));
    };
    for (let I = Math.floor(r.m0 / CU); I <= Math.floor(r.m1 / CU); I++)
      for (let J = Math.floor(r.n0 / CV); J <= Math.floor(r.n1 / CV); J++) {
        let part = 0;
        for (let i = 0; i < 4; i++)
          for (let j = 0; j < 4; j++) if (node(I * CU + ((i * 3) >> 1), J * CV + Math.floor(j * 2.5)).in) part++;
        if (part < 2) continue;
        part = Math.min(1, part / 13);
        const rng = new Rng(hashN(I, J, f, 501)),
          M = I * CU,
          N = J * CV;
        if (rng.chance(style.village * part)) {
          const [a, b] = rng.pick(style.sizes),
            best = [];
          for (let m = M; m <= M + CU - a; m++)
            for (let n = N; n <= N + CV - b; n++) {
              const c = toWorld(F, (m + a / 2) * BU, (n + b / 2) * BV),
                h = hs(c);
              let o = 0;
              for (let k = 0; k < 6; k++) o += hs([c[0] + 420 * Math.cos(k * 1.047), c[1] + 420 * Math.sin(k * 1.047)]);
              best.push([clamp(h - o / 6, -3, 3) + 2.4 * hash01(m, n, f, 9), m, n]);
            }
          best.sort((p, q) => q[0] - p[0]);
          for (const [, m, n] of best.slice(0, 16))
            if (free(m, n, a, b)) {
              take(m, n, a, b);
              village(
                F,
                m,
                n,
                a,
                b,
                new Rng(hashN(m, n, f, 502)),
                names[no++ % names.length] + (no > names.length ? '新田' : ''),
                lines,
                areas,
              );
              break;
            }
        }
        if (rng.chance(style.ribbon * part)) {
          for (let t = 0; t < 24; t++) {
            const len = Math.max(2, rng.i(4, 6) - (t >> 3)),
              m = M + rng.i(0, CU - len),
              n = N + (t < 5 ? 0 : rng.i(0, CV - 1));
            let ok = true;
            for (let i = 0; i < len; i++)
              if (
                taken.has((m + i) * 4096 + n) ||
                taken.has((m + i) * 4096 + n - 1) ||
                !net.way(f, 0, m + i, n, true)?.full
              )
                ok = false;
            if (ok) {
              for (let i = 0; i < len; i++) {
                net.on[f].add(K(0, m + i, n));
                net.rib[f].add(K(0, m + i, n));
                taken.add((m + i) * 4096 + n);
                taken.add((m + i) * 4096 + n - 1);
              }
              const u0 = m * BU + OFF,
                u1 = u0 + len * BU,
                v = n * BV + OFF,
                q = (u, w) => toWorld(F, u, w).map((x) => Math.round(x * 10) / 10);
              areas.push({
                role: 'ribbon',
                ring: [q(u0 - 5, v - 26), q(u1 + 5, v - 26), q(u1 + 5, v + 26), q(u0 - 5, v + 26)],
              });
              break;
            }
          }
        }
        const near = (() => {
          const p = toWorld(F, (M + 3) * BU, (N + 5) * BV);
          return !!net.G.near(
            p[0],
            p[1],
            760,
            (s) => (s.t === 'road' && s.cls <= R.AVENUE) || (s.t === 'land' && s.id !== 'none'),
          );
        })();
        if (rng.chance(style.estate * part * (near ? 1 : 0.22)))
          for (let t = 0; t < 14; t++) {
            const m = M + rng.i(0, CU - 1),
              n = N + rng.i(0, CV - 1);
            if (!free(m, n, 1, 1)) continue;
            take(m, n, 1, 1);
            estate(F, m, n, rng, lines, areas);
            break;
          }
      }
  }
  return { lines, areas };
}

function village(F, m0, n0, a, b, rng, name, lines, areas) {
  const W = a * BU,
    H = b * BV,
    turn = H > W,
    S = turn ? H : W,
    T = turn ? W : H,
    gs = turn ? BV : BU,
    gt = turn ? BU : BV,
    wd = (s, t) =>
      turn ? toWorld(F, m0 * BU + OFF + t, n0 * BV + OFF + s) : toWorld(F, m0 * BU + OFF + s, n0 * BV + OFF + t);
  const t0 = T * rng.f(0.38, 0.6),
    t1 = T * rng.f(0.4, 0.62),
    A = rng.f(11, 23),
    la = rng.f(1.1, 1.9),
    ph = rng.f(0, 6.28),
    mid = (s) => {
      const x = clamp(s / S, 0, 1),
        e = x * x * (3 - 2 * x);
      return t0 + (t1 - t0) * e + A * Math.sin(la * 6.283 * x + ph) * Math.sqrt(Math.sin(Math.PI * x) + 1e-9);
    };
  const p1 = rng.f(0, 6),
    p2 = rng.f(0, 6),
    P = (s, t) => {
      const g = clamp(Math.min(s, S - s, t, T - t) / 60, 0, 1);
      return wd(
        s + g * (5 * Math.sin(t / 41 + p1) + 3 * Math.sin(t / 17 + p2)),
        t + g * (6 * Math.sin(s / 52 + p2) + 3 * Math.sin(s / 21 + p1)),
      );
    };
  const put = (o, L) => {
    const q = [];
    for (let i = 1; i < L.length; i++) {
      const l = Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]),
        n = Math.max(1, Math.round(l / 14));
      for (let k = i > 1 ? 1 : 0; k <= n; k++)
        q.push(P(L[i - 1][0] + ((L[i][0] - L[i - 1][0]) * k) / n, L[i - 1][1] + ((L[i][1] - L[i - 1][1]) * k) / n));
    }
    lines.push({ ...o, pts: q });
  };
  const rows = Array.from({ length: 21 }, (_, i) => [(S * i) / 20, mid((S * i) / 20)]);
  rows[0][0] = -3;
  rows[20][0] = S + 3;
  put({ cls: R.STREET, w: WID.main, sw: 0, pr: 24, name: name + '本通' }, rows);
  const on = [0, S],
    fresh = (s, L = on, g = 27) => {
      for (let k = 0; k < 9 && L.some((q) => Math.abs(q - s) < g); k++) s += (k % 2 ? -1 : 1) * 13 * (k + 1);
      L.push(s);
      return s;
    },
    off = (s) => {
      const q = s - Math.round(s / gs) * gs;
      return Math.abs(q) < 24 ? s + (q < 0 ? -1 : 1) * (24 - Math.abs(q)) : s;
    },
    D = [0, 0];
  for (const k of rng.chance(0.5) ? [1, -1] : [-1, 1]) {
    const room = k > 0 ? T - Math.max(t0, t1) - A * 0.6 : Math.min(t0, t1) - A * 0.6,
      rim = k > 0 ? T + 3 : -3,
      d = rng.f(87, 98),
      i = k > 0 ? 1 : 0;
    if (S > 380 && room > 120 && room < 330 && rng.chance(0.42)) {
      const x1 = fresh(S * rng.f(0.2, 0.34)),
        dir = 1,
        e = off(clamp(x1 + rng.f(0.75, 1.15) * room, S * 0.4, S - 60)),
        L = [
          [x1, mid(x1)],
          [x1 + 8, mid(x1) + k * 30],
          [x1 + (e - x1) * 0.42, mid(x1) + k * room * 0.5],
          [e - 14, mid(x1) + k * room * 0.86],
          [e, rim],
        ];
      void dir;
      D[i] = Math.min(room, 170);
      put(VL({ w: WID.branch, pr: 20 }), L);
      const x3 = fresh(Math.min(S - 70, e + rng.f(20, 70))),
        m = L[2];
      if (x3 - m[0] > 60)
        put(VL({ w: WID.narrow }), [
          [m[0] + 4, m[1] + k * 4],
          [m[0] + 40, m[1] + k * 6],
          [x3 - 14, m[1] - k * 6],
          [x3, mid(x3)],
        ]);
    } else if (room > d + 34) {
      D[i] = d;
      const x1 = fresh(S * rng.f(0.13, 0.24)),
        x2 = fresh(S * rng.f(0.72, 0.86)),
        back = (s) => mid(s) + k * d,
        L = [
          [x1, mid(x1)],
          [x1 + 2, back(x1) - k * 26],
          [x1 + 8, back(x1) - k * 9],
          [x1 + 24, back(x1 + 24)],
        ];
      for (let s = x1 + 50; s < x2 - 40; s += 26) L.push([s, back(s)]);
      L.push([x2 - 24, back(x2 - 24)], [x2 - 8, back(x2) - k * 9], [x2 - 2, back(x2) - k * 26], [x2, mid(x2)]);
      put(VL({ pr: 18 }), L);
      const B = [x1 + 8, x2 - 8];
      if (x2 - x1 > 250) {
        const s = fresh((x1 + x2) / 2 + rng.f(-45, 45));
        B.push(s);
        put(VL({ w: WID.narrow }), [
          [s, mid(s)],
          [s + rng.f(-9, 9), back(s) + k * 2],
        ]);
      }
      const s = off(fresh(x1 + (x2 - x1) * rng.f(0.2, 0.8), B, 30));
      put(VL({}), [
        [s, back(s) - k * 2],
        [s, rim],
      ]);
      if (room - d > 95 && rng.chance(0.6)) {
        const c = fresh(x1 + (x2 - x1) * rng.f(0.2, 0.8), B, 34);
        put(VL({ w: WID.narrow, x: { turn: 1 } }), [
          [c, back(c) - k * 2],
          [c + rng.f(-8, 8), back(c) + k * rng.f(48, 62)],
        ]);
      }
    } else
      for (const e of S > 480 ? [0.3, 0.7] : [rng.f(0.35, 0.65)]) {
        const s = off(fresh(S * (e + rng.f(-0.06, 0.06))));
        put(VL({}), [
          [s, mid(s)],
          [s + 3, rim],
        ]);
      }
  }
  void gt;
  void D;
  areas.push({ role: 'village', name, ring: ringOf(F, m0, n0, a, b) });
}

function estate(F, m, n, rng, lines, areas) {
  const u0 = m * BU + OFF,
    v0 = n * BV + OFF,
    W = (l) =>
      l.map(([u, v]) => {
        const p = toWorld(F, u0 + (flip ? BU - u : u), v0 + (up ? BV - v : v));
        return p;
      }),
    flip = rng.chance(0.5),
    up = rng.chance(0.5),
    o = { cls: R.LANE, w: WID.estate, sw: 0, pr: 16 },
    kind = rng.next();
  if (kind < 0.42) {
    const e = 168;
    lines.push({
      ...o,
      pts: W([
        [-3, 40],
        [e - 8, 40],
        [e, 48],
        [e, 72],
        [e - 8, 80],
        [-3, 80],
      ]),
    });
    if (rng.chance(0.5))
      lines.push({
        ...o,
        w: WID.estate2,
        pts: W([
          [84, 40],
          [84, 80],
        ]),
      });
  } else if (kind < 0.75) {
    lines.push(
      {
        ...o,
        pts: W([
          [-3, 60],
          [34, 60],
        ]),
      },
      {
        ...o,
        pts: W([
          [34, 60],
          [34, 41],
          [41, 34],
          [159, 34],
          [166, 41],
          [166, 79],
          [159, 86],
          [41, 86],
          [34, 79],
          [34, 60],
        ]),
      },
    );
    if (rng.chance(0.6))
      lines.push({
        ...o,
        w: 2.5,
        cls: R.PEDESTRIAN,
        pr: 4,
        pts: W([
          [128, 86],
          [128, 123],
        ]),
      });
  } else {
    lines.push(
      {
        ...o,
        pts: W([
          [66, -3],
          [66, 123],
        ]),
      },
      {
        ...o,
        w: WID.estate2,
        x: { turn: 1 },
        pts: W([
          [66, 60],
          [186, 60],
        ]),
      },
      {
        ...o,
        w: WID.estate2,
        x: { turn: 1 },
        pts: W([
          [66, 82],
          [14, 82],
        ]),
      },
    );
  }
  areas.push({ role: 'estate', ring: ringOf(F, m, n, 1, 1) });
}
