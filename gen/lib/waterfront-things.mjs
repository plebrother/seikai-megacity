// Single things at the water: weirs, gates, locks, landing stages, stairs, dike paths, sports grounds on the flood plain, beach life, groynes, moles, piers.
// Everything is tested against roads, lots, tracks and decks before it is put down. Item: { k: kind, x, z, y, a: yaw, ... } metres, see src/layers/waterfront-works.js.
import { Rng, hashN, hashStr, hash01 } from '../../core/rng.js';
import { clamp, lerp } from '../../core/noise.js';
import { ZONES as Z } from '../../core/constants.js';
import * as P from '../../plan/masterplan.js';
import { paved } from './waterfront-runs.mjs';
import { wharves } from './waterfront-harbour.mjs';
const f2 = (v) => Math.round(v * 100) / 100,
  yawOf = (dx, dz) => Math.round(Math.atan2(dx, dz) * 1e4) / 1e4;

/** Places of the fishing harbours, chosen before the walls are laid out: a quay of 130 m on the lowest shore near a fishing village and two moles in front of it. */
export function harbours(S, env) {
  const coast = S.lines.find((l) => l.id === 'coast'),
    out = [],
    T = (x, z) => env.T.at(x, z);
  if (!coast) return out;
  const over = (x, z) =>
    env.things(x - 3, z - 3, x + 3, z + 3).some((o) => o.up && env.on(o, x, z, 3) && env.y(o, x, z) - o.D < 6);
  for (const d of P.DISTRICTS) {
    if (
      !/渔村|渔港/.test(
        Object.values(d)
          .filter((v) => typeof v === 'string')
          .join(' '),
      )
    )
      continue;
    let best = null;
    for (let s = 0; s < coast.L; s += 20) {
      const q = coast.at(s),
        D = Math.hypot(q.x - d.x, q.z - d.z);
      if ((!best || D < best.D) && D < 2200) best = { D, s };
    }
    if (!best) continue;
    let pick = null;
    for (let ds = -600; ds <= 600; ds += 40) {
      const s = best.s + ds,
        q = coast.at(s),
        A = coast.at(s - 85),
        B = coast.at(s + 85),
        off = (p, e) => [p.x - q.nx * e, p.z - q.nz * e],
        a2 = off(A, 92),
        a3 = off(A, 104),
        b2 = off(B, 66),
        X = B.x - A.x,
        Zz = B.z - A.z;
      if ([0, -85, 85].some((k) => coast.wet(s + k))) continue;
      const arms = [
        [off(A, -4), off(A, 45), [a2[0] + X * 0.22, a2[1] + Zz * 0.22], [a3[0] + X * 0.62, a3[1] + Zz * 0.62]],
        [off(B, -4), off(B, 40), [b2[0] - X * 0.13, b2[1] - Zz * 0.13]],
      ];
      if (arms.some((a) => a.slice(1).some((p) => S.inWater(p[0], p[1]) !== 'sea' || over(p[0], p[1])))) continue;
      let cost = Math.abs(ds) * 0.01;
      for (const k of [-60, -30, 0, 30, 60]) {
        const p = coast.at(s + k),
          h = T(p.x + p.nx * 9, p.z + p.nz * 9),
          hit = env.probe(p, 0, 9, 1).hit;
        cost += Math.max(0, h - 3) + (hit ? 9 - hit.e : 0) + (p.nx * q.nx + p.nz * q.nz < 0.8 ? 5 : 0);
      }
      if (!pick || cost < pick.cost) pick = { cost, s, q, arms, s0: s - 66, s1: s + 66, slip: coast.at(s + 48) };
    }
    if (pick) out.push(pick);
  }
  return out;
}

export function things({ rv, S, env, W, inR, bars, ports, log }) {
  const grounds = [],
    meet = (a, b) =>
      [
        [a, b],
        [b, a],
      ].every(([p, q]) => {
        const c = Math.cos(p.yaw),
          s = Math.sin(p.yaw),
          X = q.x - p.x,
          Z = q.z - p.z,
          k = Math.abs(Math.cos(q.yaw - p.yaw)),
          v = Math.abs(Math.sin(q.yaw - p.yaw));
        return (
          Math.abs(X * c - Z * s) < p.w / 2 + (k * q.w + v * q.d) / 2 &&
          Math.abs(X * s + Z * c) < p.d / 2 + (v * q.w + k * q.d) / 2
        );
      }); // sports grounds never lie on each other, also where two rivers meet
  const items = [],
    drapes = [],
    holes = [],
    crowns = [],
    keep = [],
    H = env.T,
    T = (x, z) => H.at(x, z),
    used = [],
    owned = (x, z) => Math.abs(x) < 24000 && Math.abs(z) < 24000 && inR(x, z, x, z);
  const clear = (x, z, r) =>
      !env.stands(x, z, Math.min(r, 14)) &&
      used.every(
        (u) =>
          Math.abs(u[0] - x) > u[2] + r || Math.abs(u[1] - z) > u[2] + r || Math.hypot(u[0] - x, u[1] - z) > u[2] + r,
      ),
    take = (x, z, r) => used.push([x, z, r]);
  const put = (k, x, z, y, a, o = {}) => {
    if (!owned(x, z)) return;
    const r = { k, x: f2(x), z: f2(z), y: f2(y), a: Math.round(a * 1e4) / 1e4 };
    for (const q in o) r[q] = typeof o[q] === 'number' ? f2(o[q]) : o[q];
    items.push(r);
  };
  const byLine = new Map();
  for (const r of W.runs) {
    let a = byLine.get(r.l.id);
    if (!a) byLine.set(r.l.id, (a = []));
    a.push(r);
  }
  /** Station of the wall runs of a river bank that is nearest to a place. */
  const wallAt = (id, x, z, R = 25) => {
    let b = R,
      o = null;
    for (const r of byLine.get(id) || [])
      for (const p of r.P) {
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < b) {
          b = d;
          o = { r, p };
        }
      }
    return o;
  };

  const gap = (r, s, h) => (r.gaps ||= []).push([s - h, s + h]); // opening of the railing
  // ---------------------------------------------------------------- works of the water planner
  const cross = (s, d, l = 0) => [
      s.x + Math.cos(s.yaw) * d + Math.sin(s.yaw) * l,
      s.z - Math.sin(s.yaw) * d + Math.cos(s.yaw) * l,
    ],
    river = new Map((rv.rivers || []).map((r) => [r.id, r]));
  /** Water levels on both sides of a structure as the water surface really has them. */
  const levels = (s) => {
    let a = s.level,
      b = s.level2 ?? s.level,
      best = 4;
    const p = river.get(s.river)?.pts || [];
    for (let i = 1; i < p.length; i++) {
      const u = p[i - 1],
        v = p[i],
        d = Math.hypot((u.x + v.x) / 2 - s.x, (u.z + v.z) / 2 - s.z);
      if (d < best && u.level - v.level > 0.2 && Math.hypot(u.x - v.x, u.z - v.z) < 5) {
        best = d;
        a = u.level;
        b = v.level;
      }
    }
    return { ...s, level: a, level2: b };
  };
  for (const s0 of rv.structures || []) {
    const s = levels(s0);
    if (!owned(s.x, s.z) || s.kind === 'dam') continue;
    const w = s.w || 10,
      side = (k) => {
        const id = s.river + (k > 0 ? 'L' : 'R'),
          [x, z] = cross(s, (k * w) / 2),
          q = wallAt(id, x, z);
        return q ? { y: q.p.y, wall: 1 } : { y: Math.max(T(...cross(s, k * (w / 2 + 4))), s.level + 0.8), wall: 0 };
      },
      L = side(1),
      R = side(-1),
      base = {
        w,
        l1: s.level,
        l2: s.level2 ?? s.level,
        bed: Math.min(s.bed ?? s.level - 2, (s.level2 ?? s.level) - 1.2),
        gl: L.y,
        gr: R.y,
        wl: L.wall,
        wr: R.wall,
      };
    const deck = (l0, l1, h) => {
      for (let l = l0; l <= l1; l += 3)
        for (let d = -w / 2; d <= w / 2; d += 3) {
          const [x, z] = cross(s, d, l);
          for (const o of env.things(x, z, x, z))
            if (o.up && env.on(o, x, z, 1) && env.y(o, x, z) - o.D < h) return true;
        }
      return false;
    };
    if (s.kind === 'weir' || s.kind === 'drop' || s.kind === 'sabo' || s.kind === 'fall' || s.kind === 'stones') {
      const lo = deck(-6, 8, s.level + (s.kind === 'weir' && w > 40 ? 9 : 3));
      put(s.kind, s.x, s.z, s.level, s.yaw, { ...base, ...(lo ? { lo: 1 } : {}) });
      take(s.x, s.z, w / 2 + 8);
    } else if (s.kind === 'lock') {
      // chamber below the step, as long as bridges allow; the gates stand over the water only
      const hi = Math.max(L.y, R.y) + 2.5;
      let z0 = -5,
        z1 = 24;
      while (z1 > 4 && deck(-6, z1 + 1, hi)) z1 -= 2;
      if (z1 < 16) {
        let a = -24;
        while (a < -5 && deck(a - 1, 3, hi)) a += 2;
        if (z1 < -a) {
          z0 = a;
          z1 = 2.5;
        }
      }
      const no = deck(-6, 2, hi);
      put('lock', s.x, s.z, Math.max(L.y, R.y), s.yaw, {
        ...base,
        z0,
        z1,
        ...(no ? { lo: 1 } : {}),
        ...([
          [1, -3],
          [-1, -3],
          [1, -8],
          [-1, -8],
          [1, 5],
          [-1, 5],
        ]
          .filter(([k, l]) =>
            env.free(...cross(s, k * (w / 2 + 3.6), l), s.yaw, 4.8, 4.8, { m: 0.2, y: k > 0 ? L.y : R.y }),
          )
          .slice(0, 1)
          .map(([k, l]) => ({ tw: k, tz: l }))[0] || {}),
      });
      take(s.x, s.z, 30);
    } else if (s.kind === 'floodgate') {
      const len = 10,
        r = river.get(s.river),
        y = Math.max(L.y, R.y);
      let best = null;
      for (const d of (s.drop || 0) > 0.05 ? [0] : [0, 12, -12, 24, -24, 36, -36, 50, -50]) {
        const [x, z] = cross(s, 0, d),
          q = { ...s, x, z };
        if (r && d) {
          let b = 1e9;
          for (const p of r.pts) b = Math.min(b, Math.hypot(p.x - x, p.z - z));
          if (b > 22) continue;
        }
        if (env.free(x, z, s.yaw, w + 5, len, { m: 0.6, y, clear: 14 })) {
          best = q;
          break;
        }
      }
      if (best) {
        put(s.kind, best.x, best.z, y, s.yaw, { ...base, len });
        take(best.x, best.z, Math.max(w / 2 + 6, len / 2 + 4));
      } else {
        put(s.kind, s.x, s.z, y, s.yaw, { ...base, len, lo: 1 });
        take(s.x, s.z, w / 2 + 6);
      }
    }
  }
  for (const s of (rv.structures || []).filter((q) => q.kind === 'pump' && owned(q.x, q.z))) {
    // the station may stand on either bank within 70 m of its gate
    const r = river.get(s.river);
    if (!r) continue;
    let best = null;
    for (const p of r.pts) {
      const d = Math.hypot(p.x - s.x, p.z - s.z);
      if (d > 130) continue;
      for (const k of [1, -1])
        for (const [w, l] of [
          [22, 16],
          [16, 12],
          [11, 8],
        ])
          for (const e of [1.2, 4, 7, 11, 16]) {
            const i = r.pts.indexOf(p),
              a = r.pts[Math.max(0, i - 1)],
              b = r.pts[Math.min(r.pts.length - 1, i + 1)],
              L = Math.hypot(b.x - a.x, b.z - a.z) || 1,
              nx = ((b.z - a.z) / L) * k,
              nz = (-(b.x - a.x) / L) * k,
              o = p.w / 2 + e + l / 2,
              x = p.x + nx * o,
              z = p.z + nz * o,
              yaw = yawOf(-nx, -nz),
              cost = d + (22 - w) * 9;
            if (best && best.cost <= cost) continue;
            if (!clear(x, z, w / 2) || S.inWater(x, z) || !env.free(x, z, yaw, w, l, { m: 0.8 })) continue;
            best = { x, z, yaw, w, l, e, cost, lv: p.level };
          }
    }
    if (!best) continue;
    const c = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
      [0, 0],
    ].map(([u, v]) =>
      T(
        best.x + (Math.cos(best.yaw) * u * best.w + Math.sin(best.yaw) * v * best.l) / 2,
        best.z + (-Math.sin(best.yaw) * u * best.w + Math.cos(best.yaw) * v * best.l) / 2,
      ),
    );
    const wl = wallAt(s.river + 'L', best.x, best.z, 40) || wallAt(s.river + 'R', best.x, best.z, 40),
      y = Math.max(...c, wl ? wl.p.y : -9) + 0.12;
    put('pump', best.x, best.z, y, best.yaw, { w: best.w, d: best.l, e: best.e, lv: best.lv, y0: Math.min(...c) });
    take(best.x, best.z, best.w / 2 + 2);
  }

  // ---------------------------------------------------------------- along the walls: stairs to the water, landing stages, boat houses, stairs of the flood wall, piers
  const deckOver = (x, z, y) =>
      env.things(x - 3, z - 3, x + 3, z + 3).some((o) => o.up && env.on(o, x, z, 3) && env.y(o, x, z) - o.D < y + 4),
    water = (x, z) => S.inWater(x, z);
  const harbour = wharves({ S, env, W, clear, take, put, gap, deckOver, water, T, inR, log }); // first the long wharves, the small works take what is left
  for (const s of (rv.structures || []).filter((q) => q.kind === 'jetty' && owned(q.x, q.z))) {
    // jetties start exactly at the wall
    const q = wallAt(s.river + s.side, s.x, s.z, 12);
    if (!q || q.r.st) continue;
    const { p } = q,
      big = s.w > 4,
      x = p.x,
      z = p.z,
      yaw = yawOf(-p.nx, -p.nz);
    if (!clear(x, z, 14) || deckOver(x - p.nx * 6, z - p.nz * 6, p.y) || p.y - p.lv > 3.4) continue;
    const room = Math.min(15.5, (p.w || 30) * 0.28 - 2.4),
      dk = big ? 0.95 : 0.6,
      len = Math.min(s.len, room);
    if (len < Math.max(0.6, (p.y - p.lv - dk) * 2.1) + (big ? 5 : 2.2)) continue;
    /* boats pass at 0.29 of the width */ put('jetty', x, z, p.y, yaw, {
      lv: p.lv,
      w: s.w,
      len,
      big: big ? 1 : 0,
      bed: p.foot,
    });
    gap(q.r, p.s, 0.8);
    take(x, z, 14);
  }
  for (const r of W.runs) {
    if (r.st || r.P.length < 5 || !'CWTFPQ'.includes(r.ty)) continue;
    const L = r.P[r.P.length - 1].s - r.P[0].s,
      rng = new Rng(hashN(r.seed, Math.round(r.P[0].x), 5)),
      at = (s) => {
        let i = 1;
        while (i < r.P.length - 1 && r.P[i].s < s) i++;
        const a = r.P[i - 1],
          b = r.P[i],
          t = clamp((s - a.s) / (b.s - a.s || 1), 0, 1),
          o = {};
        for (const k of ['x', 'z', 'nx', 'nz', 'lv', 'y', 'B', 'w']) o[k] = lerp(a[k], b[k], t);
        return o;
      },
      s0 = r.P[0].s;
    const straight = (s, h) => {
      const a = at(s - h),
        m = at(s),
        b = at(s + h);
      const k = r.ty === 'P' ? 2.2 : 1;
      return (
        a.nx * b.nx + a.nz * b.nz > 1 - 0.001 * k * k &&
        Math.abs(a.y - b.y) < 0.12 * k &&
        Math.abs((a.x - m.x) * m.nx + (a.z - m.z) * m.nz) < 0.08 * k
      );
    };
    const nearly = (s, h) => {
      const a = at(s - h),
        m = at(s),
        b = at(s + h);
      return (
        a.nx * b.nx + a.nz * b.nz > 0.994 &&
        Math.max(a.y, b.y, m.y) - Math.min(a.y, b.y, m.y) < 0.5 &&
        Math.abs((a.x + b.x - 2 * m.x) * m.nx + (a.z + b.z - 2 * m.z) * m.nz) < 0.5
      );
    };
    const every = (d0, d1, h, f, line = straight) => {
      for (let s = s0 + h + rng.f(0.2, 0.8) * d0; s < s0 + L - h - 1;) {
        if (line(s, h) && f(at(s), s)) s += rng.f(d0, d1);
        else s += 9;
      }
    };
    if (r.ty === 'C' || r.ty === 'W')
      every(r.ty === 'C' ? 150 : 260, r.ty === 'C' ? 330 : 480, 7, (p, s) => {
        if (
          p.y - p.lv < 0.9 ||
          p.y - p.lv > 4 ||
          !clear(p.x, p.z, 9) ||
          deckOver(p.x, p.z, p.y) ||
          !water(p.x - p.nx * 3, p.z - p.nz * 3)
        )
          return false;
        put('wstair', p.x, p.z, p.y, yawOf(-p.nx, -p.nz), {
          lv: p.lv,
          h: p.y - p.lv - 0.35,
          st: r.style,
          m: rng.chance(0.5) ? 1 : 0,
        });
        gap(r, s, 0.65);
        take(p.x, p.z, 9);
        return true;
      });
    if (r.ty === 'F')
      every(170, 330, 8, (p, s) => {
        if (!clear(p.x, p.z, 9) || deckOver(p.x, p.z, p.y)) return false;
        put('tstair', p.x, p.z, p.y, yawOf(-p.nx, -p.nz), {
          lv: p.lv,
          h: p.y - p.lv - 1.55,
          st: r.style,
          m: rng.chance(0.5) ? 1 : 0,
        });
        gap(r, s, 0.75);
        take(p.x, p.z, 7);
        return true;
      });
    if (
      r.ty === 'C' &&
      (r.zo === Z.OLDTOWN ||
        r.zo === Z.RES_LOW ||
        r.zo === Z.MIXED ||
        r.zo === Z.POOR ||
        r.zo === Z.HERITAGE ||
        r.zo === Z.INDUSTRIAL)
    )
      every(190, 420, 6, (p, s) => {
        const room = (p.w || 30) * 0.28 - 2.4;
        if (
          room < 4.6 ||
          p.y - p.lv > 2.8 ||
          !clear(p.x, p.z, 11) ||
          deckOver(p.x - p.nx * 5, p.z - p.nz * 5, p.y) ||
          !water(p.x - p.nx * 18, p.z - p.nz * 18)
        )
          return false;
        put('boathouse', p.x, p.z, p.y, yawOf(-p.nx, -p.nz), {
          lv: p.lv,
          w: rng.f(4.6, 6.4),
          d: Math.min(room, rng.f(5.5, 7.5)),
          q: rng.i(0, 999),
        });
        gap(r, s, 0.6);
        take(p.x, p.z, 10);
        return true;
      });
    if (r.ty === 'P')
      every(700, 1300, 9, (p, s) => {
        const len = rng.pick([48, 60, 78]),
          pw = rng.f(6, 8.5);
        if (
          !clear(p.x, p.z, 30) ||
          r.zo === Z.AIRPORT ||
          [10, 30, len * 0.75, len + 25].some(
            (e) => water(p.x - p.nx * e, p.z - p.nz * e) !== 'sea' || T(p.x - p.nx * e, p.z - p.nz * e) > -1,
          ) ||
          deckOver(p.x - p.nx * len, p.z - p.nz * len, 3)
        )
          return false;
        put('pier', p.x, p.z, p.y, yawOf(-p.nx, -p.nz), {
          len,
          w: pw,
          q: rng.i(0, 999),
          bed: T(p.x - p.nx * len * 0.6, p.z - p.nz * len * 0.6),
        });
        gap(r, s, pw / 2);
        for (let e = 0; e < len; e += 20) take(p.x - p.nx * e, p.z - p.nz * e, 14);
        return true;
      });
    // broad steps down into the water on the promenades of the bay and the terraces of the wide rivers
    if ((r.ty === 'P' && ![Z.PORT, Z.INDUSTRIAL, Z.AIRPORT, 15, 20].includes(r.zo)) || r.ty === 'W')
      every(
        r.ty === 'P' ? 190 : 420,
        r.ty === 'P' ? 380 : 800,
        9,
        (p, s) => {
          const y = Math.min(p.y, at(s - 7).y, at(s + 7).y),
            H = y - p.lv,
            w = r.ty === 'P' ? rng.pick([12, 14, 16]) : 10,
            d = Math.ceil((H + 0.35) / 0.17) * 0.36 + 0.4;
          if (H < 1.2 || H > 4 || p.B < 2.5 || (r.ty === 'W' && p.w < 55) || !clear(p.x, p.z, 11)) return false;
          for (const u of [-w / 2, 0, w / 2])
            for (const e of [1.5, d, d + 3]) {
              const x = p.x - p.nx * e + p.nz * u,
                z = p.z - p.nz * e - p.nx * u;
              if (!water(x, z) || T(x, z) > p.lv + 0.1 || deckOver(x, z, p.y)) return false;
            }
          put('bstair', p.x, p.z, y, yawOf(-p.nx, -p.nz), {
            lv: p.lv,
            w,
            len: d,
            st: r.style,
            bed: Math.min(p.lv - 1, T(p.x - p.nx * d, p.z - p.nz * d)) - 0.6,
          });
          gap(r, s, w / 2 - 0.25);
          take(p.x, p.z, 11);
          return true;
        },
        nearly,
      );
  }

  // ---------------------------------------------------------------- port quays: cranes on their rails (3 m and 13.5 m behind the edge), cargo, light masts on the apron
  const term = P.LANDMARKS.find((l) => l.id === 'container_port'); // its own gantry cranes stand there
  for (const r of W.runs) {
    if (!r.port) continue;
    const p0 = r.P[0].s,
      p1 = r.P[r.P.length - 1].s,
      rng = new Rng(hashN(r.seed, Math.round(p0), 9)),
      mid = (s) => {
        let i = 1;
        while (i < r.P.length - 1 && r.P[i].s < s) i++;
        const a = r.P[i - 1],
          b = r.P[i],
          t = clamp((s - a.s) / (b.s - a.s || 1), 0, 1),
          o = { port: a.port && b.port };
        for (const k of ['x', 'z', 'nx', 'nz', 'lv', 'y', 'B', 'E', 'ye']) o[k] = lerp(a[k], b[k], t);
        o.E = Math.min(a.E, b.E);
        return o;
      };
    const flat = (s, h) => {
      const a = mid(s - h),
        b = mid(s + h),
        m = mid(s);
      return (
        a.port &&
        b.port &&
        m.port &&
        Math.min(a.E, b.E, m.E) >= 22 &&
        a.nx * b.nx + a.nz * b.nz > 0.998 &&
        Math.abs((a.x - m.x) * m.nx + (a.z - m.z) * m.nz) < 0.12 &&
        Math.max(Math.abs(a.y - m.y), Math.abs(b.y - m.y)) < 0.12
      );
    };
    const low = (x, z, R, y) =>
        env.things(x - R, z - R, x + R, z + R).some((o) => o.up && env.on(o, x, z, R) && env.y(o, x, z) - o.D < y),
      g = (p, e) => [p.x + p.nx * e, p.z + p.nz * e],
      heavy = r.zo !== Z.INDUSTRIAL;
    for (let s = p0 + 14 + rng.f(0, 50); s < p1 - 14;) {
      const p = mid(s),
        [x, z] = g(p, 8.32);
      if (
        flat(s, 5.5) &&
        !low(x, z, 22, p.y + 34) &&
        clear(x, z, 11) &&
        !(term && Math.hypot(x - term.x, z - term.z) < 620)
      ) {
        put('crane', x, z, p.y, yawOf(-p.nx, -p.nz), { q: rng.i(0, 999), m: rng.chance(0.5) ? 1 : 0 });
        take(x, z, 11);
        s += heavy ? rng.f(85, 150) : rng.f(170, 300);
      } else s += 12;
    }
    let last = -99;
    for (let s = p0 + 9; s < p1 - 9; s += 8.5) {
      const p = mid(s);
      if (!p.port || p.E < 27) continue;
      const a = mid(s - 8),
        b = mid(s + 8);
      if (!a.port || !b.port || a.nx * b.nx + a.nz * b.nz < 0.995 || Math.min(a.E, b.E) < p.E - 3) continue;
      const yard = hashN(r.seed, Math.floor(s / 70)) % 10,
        yaw = yawOf(-p.nx, -p.nz),
        k = Math.round((s - p0) / 8.5);
      if (s - last > 62) {
        const [x, z] = g(p, 17.6);
        if (!low(x, z, 5, p.y + 24) && clear(x, z, 3)) {
          put('p', x, z, paved(p, 17.6), yaw, {
            id: 'wf_mast',
            l: [
              f2(p.y - paved(p, 17.6)),
              f2(paved(p, Math.min(31.6, p.E)) - paved(p, 17.6)),
              f2(Math.min(14, p.E - 17.7)),
            ],
          });
          take(x, z, 2);
          last = s;
        }
      }
      if (yard > 7 || k % 2) continue;
      for (let e = 23; e < p.E - 7; e += yard < 4 ? 6.4 : 7) {
        if (!rng.chance(yard < 4 ? 0.62 : yard === 7 ? 0.14 : 0.42)) continue;
        const [x, z] = g(p, e);
        if (low(x, z, 7, p.y + 9) || !clear(x, z, 3)) continue;
        const id =
          yard < 4
            ? 'wf_box' + rng.i(1, 3)
            : yard === 4
              ? 'wf_coils'
              : yard === 5
                ? 'wf_timber'
                : yard === 6
                  ? 'wf_bags'
                  : rng.pick(['truck_container', 'truck_flatbed', 'forklift', 'truck_trailer']);
        put(
          'p',
          x,
          z,
          paved(p, e) - (id.startsWith('wf') ? 0.05 : 0),
          yaw + (id.startsWith('wf') ? 0 : (Math.PI / 2) * rng.pick([1, -1])),
          { id, q: rng.i(0, 99), ...(id.startsWith('wf_box') ? { b: +id[6] } : {}) },
        );
      }
    }
    for (let i = 0; i + 4 < r.P.length; i += 4) {
      const p = r.P[i],
        q = r.P[Math.min(r.P.length - 1, i + 4)],
        e = Math.max(p.E, q.E);
      if (e > p.B + 3)
        keep.push({
          x: f2((p.x + q.x + ((p.nx + q.nx) * e) / 2) / 2),
          z: f2((p.z + q.z + ((p.nz + q.nz) * e) / 2) / 2),
          a: yawOf(-p.nx, -p.nz),
          w: f2(q.s - p.s + 1),
          d: f2(e),
        });
    }
  }

  // ---------------------------------------------------------------- dikes: path on the crown, stairs, flood plain
  for (const l of S.lines) {
    if (!l.P.some((p) => p.ty === 'L')) continue;
    let run = [];
    const flush = () => {
      if (run.length > 12) crown(l, run);
      run = [];
    };
    for (let s = 0; s < l.L; s += 5) {
      const q = l.at(s);
      if (q.ty !== 'L' || l.wet(s) || !owned(q.x, q.z)) {
        flush();
        continue;
      }
      const p = l.P[l.k],
        E0 = Math.max(9, (p.fl || 20) * 0.45),
        E1 = Math.max(E0 + 10, (p.mg || 40) + 4),
        prev = run[run.length - 1];
      let b = -1e9,
        e1 = 0;
      for (let e = E0; e <= E1; e += 2) {
        const y =
          (T(q.x + q.nx * (e - 2), q.z + q.nz * (e - 2)) +
            2 * T(q.x + q.nx * e, q.z + q.nz * e) +
            T(q.x + q.nx * (e + 2), q.z + q.nz * (e + 2))) /
            4 -
          (prev ? Math.abs(e - prev.e) * 0.12 : 0);
        if (y > b) {
          b = y;
          e1 = e;
        }
      }
      if (b < q.lv + 4 || (prev && Math.abs(prev.e - e1) > 14)) {
        flush();
        continue;
      }
      run.push({ q, e: e1, s });
    }
    flush();
    if (l.kind === 'river' || l.kind === 'stream') plain(l);
  }
  function crown(l, R) {
    const n = R.length,
      E = R.map((_, i) => {
        const w = Math.min(9, i, n - 1 - i);
        let a = 0;
        for (let k = i - w; k <= i + w; k++) a += R[k].e;
        return a / (2 * w + 1);
      });
    let C = R.map(({ q }, i) => ({ x: q.x + q.nx * E[i], z: q.z + q.nz * E[i], e: E[i], q }));
    C = C.filter(
      (c, i) =>
        !i ||
        i === n - 1 ||
        (c.x - C[i - 1].x) * (R[i].q.x - R[i - 1].q.x) + (c.z - C[i - 1].z) * (R[i].q.z - R[i - 1].q.z) > 0,
    );
    if (C.length < 8) return;
    // stations at least 3 m apart on a rounded line; where the edges of the path would still cross in a bend, stations fall out until they do not
    {
      const K = [C[0]];
      for (const c of C) if (Math.hypot(c.x - K[K.length - 1].x, c.z - K[K.length - 1].z) > 3) K.push(c);
      C = K;
      for (let g = 0; g < 2; g++)
        C = C.map((c, i) =>
          i && i < C.length - 1
            ? { ...c, x: (C[i - 1].x + 2 * c.x + C[i + 1].x) / 4, z: (C[i - 1].z + 2 * c.z + C[i + 1].z) / 4 }
            : c,
        );
    }
    const turnNormals = () => {
      let s = 0;
      C.forEach((c, i) => {
        if (i) s += Math.hypot(c.x - C[i - 1].x, c.z - C[i - 1].z);
        c.s = s;
        const a = C[Math.max(0, i - 1)],
          b = C[Math.min(C.length - 1, i + 1)],
          L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        c.nx = (b.z - a.z) / L;
        c.nz = -(b.x - a.x) / L;
      });
    };
    for (let g = 0; g < 60; g++) {
      turnNormals();
      const out = new Set();
      for (let i = 1; i < C.length; i++) {
        const a = C[i - 1],
          b = C[i],
          dx = b.x - a.x,
          dz = b.z - a.z,
          L = Math.hypot(dx, dz) || 1;
        if ([-3.1, 3.1].some((e) => ((dx + (b.nx - a.nx) * e) * dx + (dz + (b.nz - a.nz) * e) * dz) / L < 0.15))
          out.add(i < C.length - 1 ? i : i - 1);
      }
      if (!out.size) break;
      C = C.filter((_, i) => !(out.has(i) && !out.has(i - 1)));
      if (C.length < 8) return;
    }
    const m = C.length;
    const top = C.map((c, i) => {
        let v = -1e9;
        const d = C[Math.min(m - 1, i + 1)];
        for (const t of [0, 0.33, 0.66])
          for (const o of [-2.2, -1.8, -1, 0, 1, 1.8, 2.2])
            v = Math.max(v, T(lerp(c.x, d.x, t) + c.nx * o, lerp(c.z, d.z, t) + c.nz * o));
        return v;
      }),
      hi = top.map((_, i) => Math.max(...top.slice(Math.max(0, i - 2), i + 3)));
    C.forEach((c, i) => {
      let a = 0,
        k = 0;
      for (let j = Math.max(0, i - 1); j <= Math.min(m - 1, i + 1); j++) {
        a += hi[j];
        k++;
      }
      c.y = Math.max(a / k, hi[i] - 0.05) + 0.1;
      c.yl = Math.min(T(c.x + c.nx * 2.9, c.z + c.nz * 2.9), c.y - 0.1) - 0.12;
      c.yr = Math.min(T(c.x - c.nx * 2.9, c.z - c.nz * 2.9), c.y - 0.1) - 0.12;
      c.ok =
        Math.min(c.yl, c.yr) > c.y - 2.2 &&
        env.free(c.x, c.z, yawOf(c.nz, -c.nx), 6.4, 5.4, { m: 0.4, y: c.y, clear: 3 }) &&
        !S.inWater(c.x, c.z);
    });
    let part = [];
    const flush = () => {
      if (part.length > 4) {
        crowns.push(part);
        stairs(part);
      }
      part = [];
    };
    for (const c of C) {
      if (c.ok) part.push(c);
      else flush();
    }
    flush();
  }
  function stairs(C) {
    const L = C[C.length - 1].s - C[0].s,
      rng = new Rng(hashN(Math.round(C[0].x), Math.round(C[0].z)));
    for (let s = C[0].s + 25 + rng.f(0, 90); s < C[0].s + L - 15; s += rng.f(150, 320)) {
      let i = C.findIndex((c) => c.s >= s);
      if (i < 1) break;
      const c = C[i];
      for (const k of [1, -1]) {
        const X = c.nx * k,
          Zz = c.nz * k,
          h = (e) => T(c.x + X * e, c.z + Zz * e);
        let e0 = 2.02;
        while (e0 < 14 && h(e0) > c.y - 0.3) e0 += 0.5;
        let e1 = e0 + 2;
        while (e1 < e0 + 40 && h(e1 + 1.5) < h(e1) - 0.2) e1 += 0.5;
        const y1 = h(e1) + 0.05,
          drop = c.y - y1;
        if (drop < 1.6 || (e1 - e0) / drop < 1.1) continue;
        let dev = 0;
        for (let e = e0; e <= e1; e += 1)
          for (const o of [-0.9, 0.9])
            dev = Math.max(dev, T(c.x + X * e - Zz * o, c.z + Zz * e + X * o) - lerp(c.y, y1, (e - e0) / (e1 - e0)));
        if (dev > 0.32) continue;
        const mx = c.x + (X * (2 + e1)) / 2,
          mz = c.z + (Zz * (2 + e1)) / 2;
        if (!env.free(mx, mz, yawOf(X, Zz), 2.4, e1, { m: 0.4, y: c.y, clear: 3 }) || !clear(mx, mz, 4)) continue;
        put('dstair', c.x, c.z, c.y, yawOf(X, Zz), { e0, e1, y1, up: dev + 0.03 });
        take(mx, mz, 4);
      }
    }
  }
  /** Sports ground: ground and lines are areas on the terrain, goals and fences props at the height of the terrain. */
  function pitch(k, at, w, d, yaw, q) {
    const area = (kind, L) => drapes.push({ k: kind, poly: L.map((v) => at(...v)), q }),
      rect = (kind, u0, v0, u1, v1) =>
        area(kind, [
          [u0, v0],
          [u1, v0],
          [u1, v1],
          [u0, v1],
        ]),
      prop = (id, u, v, turn) => {
        const [x, z] = at(u, v);
        put('p', x, z, T(x, z), yaw + turn, { id });
      },
      L = 0.06,
      seg = (u0, v0, u1, v1) => {
        const l = Math.hypot(u1 - u0, v1 - v0) || 1,
          a = (-(v1 - v0) / l) * L,
          b = ((u1 - u0) / l) * L;
        area('line', [
          [u0 - a, v0 - b],
          [u1 - a, v1 - b],
          [u1 + a, v1 + b],
          [u0 + a, v0 + b],
        ]);
      };
    const frame = (u0, v0, u1, v1) => {
      seg(u0, v0 - L, u0, v1 + L);
      seg(u1, v0 - L, u1, v1 + L);
      seg(u0 + L, v0, u1 - L, v0);
      seg(u0 + L, v1, u1 - L, v1);
    };
    if (k === 'bb') {
      rect('turf', -w / 2, -d / 2, w / 2, d / 2);
      const o = -d / 2 + 11,
        s = 21;
      const D = [[0, o - 4]];
      for (let i = 0; i <= 8; i++) {
        const a = -0.86 + (1.72 * i) / 8;
        D.push([Math.sin(a) * 29, o + Math.cos(a) * 29]);
      }
      area('earth', D.reverse());
      seg(0, o, s, o + s);
      seg(0, o, -s, o + s);
      prop('wf_backstop', 0, o - 4, 0);
    } else if (k === 'fb' || k === 'fb2') {
      rect('turf', -w / 2, -d / 2, w / 2, d / 2);
      const a = w / 2 - 4,
        b = d / 2 - 4;
      frame(-a, -b, a, b);
      seg(0, -b + L, 0, b - L);
      for (const e of [-1, 1]) {
        const f = a * 0.34,
          g = b * 0.56;
        seg(e * (a - f), -g, e * (a - f), g);
        seg(e * (a - f + L), -g, e * (a - L), -g);
        seg(e * (a - f + L), g, e * (a - L), g);
        prop('wf_goal', e * (a + 0.12), 0, (e * -Math.PI) / 2);
      }
      const r = b * 0.25;
      for (let i = 0; i < 14; i++) {
        const p = ((i + 0.08) / 14) * 6.2832,
          n = ((i + 0.92) / 14) * 6.2832;
        if (Math.abs(Math.cos((p + n) / 2)) < 0.01) continue;
        seg(Math.cos(p) * r, Math.sin(p) * r, Math.cos(n) * r, Math.sin(n) * r);
      }
    } else if (k === 'tn') {
      rect('court', -w / 2, -d / 2, w / 2, d / 2);
      for (const c of [-10, 10]) {
        frame(c - 5.5, -11.9, c + 5.5, 11.9);
        seg(c - 4.1, -11.8, c - 4.1, 11.8);
        seg(c + 4.1, -11.8, c + 4.1, 11.8);
        seg(c - 4, -6.4, c + 4, -6.4);
        seg(c - 4, 6.4, c + 4, 6.4);
      }
    } else {
      rect('earth', -w / 2, -d / 2, w / 2, d / 2);
      for (const u of [-10, 0, 10]) {
        frame(u - 0.9, -9, u + 0.9, 9);
      }
      prop('bench', -w / 2 - 1, 0, Math.PI / 2);
      prop('bench', w / 2 + 1, 4, -Math.PI / 2);
    }
  }
  /** Flood plain in front of the dike: path beside the water, sports grounds, golf range, flood marks. */
  function plain(l) {
    const rng = new Rng(hashStr(l.id + 'plain')),
      free = (x, z, yaw, w, d, y) =>
        env.free(x, z, yaw, w, d, { m: 1.5, y, clear: 5 }) && clear(x, z, Math.min(w, d) / 2);
    let prev = null,
      next = rng.f(60, 260);
    for (let s = 3; s < l.L; s += 6) {
      const q = l.at(s),
        p = l.P[l.k],
        ok = q.ty === 'L' && !l.wet(s) && owned(q.x, q.z) && (p.fl || 0) > 26,
        e = 11;
      if (!ok) {
        prev = null;
        continue;
      }
      const a = [q.x + q.nx * e, q.z + q.nz * e],
        b = [q.x + q.nx * (e + 2.6), q.z + q.nz * (e + 2.6)],
        y = T(...a),
        dry =
          y > q.lv + 0.7 &&
          Math.abs(T(...b) - y) < 1 &&
          env.free((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, yawOf(q.nx, q.nz), 3, 2.8, { m: 0.4, y, clear: 2.6 }) &&
          !S.inWater(...a);
      if (dry && prev && s - prev.s < 7) {
        const quad = [prev.a, a, b, prev.b];
        if (Math.hypot(a[0] - prev.a[0], a[1] - prev.a[1]) > 1.5) {
          drapes.push({ k: 'path', poly: quad });
          prev = { a, b, s };
        }
      } else prev = dry ? { a, b, s } : null;
      if (s < next) continue;
      const fl = p.fl || 0,
        opt = [
          ['bb', 78, 78, 3],
          ['fb', 96, 62, 3],
          ['fb2', 62, 42, 2],
          ['tn', 40, 36, 1.5],
          ['gt', 34, 28, 1.5],
          ['golf', 60, 130, fl > 160 ? 1.5 : 0.4],
        ].filter((o) => fl - 20 > o[2]);
      if (!opt.length) continue;
      const o =
          opt[
            rng.weighted(
              opt.map((_, i) => i),
              opt.map((v) => v[3]),
            )
          ],
        [k, w, d] = o,
        E = 17 + d / 2 + rng.f(0, Math.max(0, fl - 24 - d)),
        x = q.x + q.nx * E,
        z = q.z + q.nz * E,
        yaw = yawOf(-q.nx, -q.nz);
      next = s + 24;
      const at = (u, v) => [x + Math.cos(yaw) * u + Math.sin(yaw) * v, z - Math.sin(yaw) * u + Math.cos(yaw) * v];
      let lo = 1e9,
        hi = -1e9,
        wet = false;
      for (let i = -3; i <= 3; i++)
        for (let j = -3; j <= 3; j++) {
          const g = at((i / 6) * w, (j / 6) * d),
            h = T(...g);
          lo = Math.min(lo, h);
          hi = Math.max(hi, h);
          if ((i % 3 === 0 && j % 3 === 0 && S.inWater(...g)) || !owned(...g)) wet = true;
        }
      if (wet || lo < q.lv + 1 || hi - lo > 1.5 || !free(x, z, yaw, w + 6, d + 6, hi)) continue;
      const me = { x, z, yaw, w: w + 4, d: d + 4 };
      if (grounds.some((o) => meet(o, me))) continue;
      grounds.push(me);
      if (k === 'golf') {
        const p2 = [
          [-0.5, -0.32],
          [-0.5, 0],
          [-0.5, 0.25],
          [-0.5, 0.5],
          [-0.2, 0.5],
          [0.2, 0.5],
          [0.5, 0.5],
          [0.5, 0.25],
          [0.5, 0],
          [0.5, -0.32],
        ].map(([u, v]) => at(u * w, v * d));
        put('golf', x, z, T(x, z), yaw, {
          p: p2.flatMap((v) => [f2(v[0] - f2(x)), f2(v[1] - f2(z)), f2(T(...v))]),
          y0: T(...at(0, -0.42 * d)),
          v: -0.42 * d,
          w,
        });
      } else pitch(k, at, w, d, yaw, rng.i(0, 999));
      keep.push({ x: f2(x), z: f2(z), a: yaw, w: w + 6, d: d + 6 });
      take(x, z, Math.max(w, d) * 0.72);
      next = s + w + rng.f(40, 260);
    }
  }
  for (const b of bars || []) {
    const p = b.poly,
      m = p.length / 2;
    if (!inR(b.x - 200, b.z - 200, b.x + 200, b.z + 200) || m !== Math.floor(m)) continue;
    for (let i = 0; i + 1 < m; i++) {
      const q = [p[i], p[i + 1], p[2 * m - 2 - i], p[2 * m - 1 - i]],
        c = [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2];
      const L = env.things(c[0] - 14, c[1] - 14, c[0] + 14, c[1] + 14);
      if (
        L.some(
          (o) =>
            !o.up &&
            [
              ...q,
              c,
              ...q.map((v, k) => [(v[0] + q[(k + 1) % 4][0]) / 2, (v[1] + q[(k + 1) % 4][1]) / 2]),
              ...q.map((v) => [(v[0] + c[0]) / 2, (v[1] + c[1]) / 2]),
            ].some((v) => env.on(o, v[0], v[1], 0.6)),
        )
      )
        continue;
      drapes.push({ k: 'bar', poly: q });
    }
  }

  // ---------------------------------------------------------------- fishing harbours: moles with lights on their heads, slipway, market hall
  for (const { q, arms, slip } of ports) {
    arms.forEach((a, i) => {
      const m = a[1];
      put('mole', m[0], m[1], 2.3, 0, {
        p: a.flatMap((v) => [f2(v[0] - f2(m[0])), f2(v[1] - f2(m[1]))]),
        red: i,
        bed: Math.min(...a.map((v) => T(...v))),
      });
      for (let j = 1; j < a.length; j++) {
        const [p, r] = [a[j - 1], a[j]],
          n = Math.ceil(Math.hypot(r[0] - p[0], r[1] - p[1]) / 14);
        for (let k = 0; k <= n; k++) take(lerp(p[0], r[0], k / n), lerp(p[1], r[1], k / n), 20);
      }
    });
    {
      const w = wallAt('coast', slip.x, slip.z, 6);
      if (w && !w.r.st) put('slip', w.p.x, w.p.z, w.p.y, yawOf(-w.p.nx, -w.p.nz), { lv: 0, w: 8, len: 20 });
    }
    for (const e of [10.5, 14, 18, 24, 30, 38]) {
      const x = q.x + q.nx * e,
        z = q.z + q.nz * e,
        y = T(x, z),
        yaw = yawOf(-q.nx, -q.nz),
        g = [-14, 0, 14].flatMap((u) => [-5, 5].map((v) => T(x + q.nz * u + q.nx * v, z - q.nx * u + q.nz * v)));
      if (
        y > 0.8 &&
        Math.max(...g) < 9 &&
        env.free(x, z, yaw, 30, 12, { m: 0.8 }) &&
        Math.max(...g) - Math.min(...g) < 2.4
      ) {
        put('market', x, z, Math.max(...g, 1.9) + 0.15, yaw, { w: 28, d: 10, y0: Math.min(...g) });
        take(x, z, 18);
        break;
      }
    }
  }

  // ---------------------------------------------------------------- beaches
  for (const r of W.soft.filter((q) => q.ty === 'B')) {
    const { l } = r,
      a = r.P[0].s,
      b = r.P[r.P.length - 1].s,
      rng = new Rng(hashN(hashStr(l.id), Math.round(a)));
    if (b - a < 60) continue;
    const g = (q, e) => [q.x + q.nx * e, q.z + q.nz * e],
      sand = (q, e, w) => {
        const [x, z] = g(q, e),
          y = T(x, z);
        return y > 0.25 && y < 3 && env.free(x, z, yawOf(-q.nx, -q.nz), w, w, { m: 1 }) && clear(x, z, w / 2);
      };
    {
      let i = 0;
      for (let s = a + 70; s < b - 40; s += 115, i++) {
        const q = l.at(s);
        if (
          !owned(q.x, q.z) ||
          ![0, 25, 50].every((e) => clear(q.x - q.nx * e, q.z - q.nz * e, 8)) ||
          !clear(q.x - q.nx * 118, q.z - q.nz * 118, 40)
        )
          continue;
        const sea = (e) => S.inWater(q.x - q.nx * e, q.z - q.nz * e) === 'sea';
        if (i % 3 === 1) {
          if (
            sea(20) &&
            sea(62) &&
            !deckOver(q.x, q.z, 4) &&
            env.free(q.x + q.nx * 4, q.z + q.nz * 4, yawOf(-q.nx, -q.nz), 7, 20, { m: 1 })
          )
            put('groyne', q.x, q.z, 0, yawOf(-q.nx, -q.nz), {
              e0: -13,
              len: rng.f(44, 60),
              bed: T(q.x - q.nx * 45, q.z - q.nz * 45),
            });
        } else if (
          sea(100) &&
          sea(150) &&
          sea(200) &&
          T(q.x - q.nx * 118, q.z - q.nz * 118) > -6 &&
          ![0, 1, -1].some((k) => deckOver(q.x - q.nx * 118 + q.nz * k * 30, q.z - q.nz * 118 - q.nx * k * 30, 8))
        )
          put('reef', q.x - q.nx * 118, q.z - q.nz * 118, 0, yawOf(-q.nx, -q.nz), {
            len: 72,
            bed: T(q.x - q.nx * 118, q.z - q.nz * 118),
          });
      }
    }
    for (let s = a + 30, i = 0; s < b - 20; s += 22, i++) {
      const q = l.at(s),
        yaw = yawOf(-q.nx, -q.nz);
      if (!owned(q.x, q.z)) continue;
      const lay = (k, e, w, o) => {
        if (!sand(q, e, w)) return;
        const [x, z] = g(q, e);
        put(k, x, z, T(x, z), yaw, o);
        take(x, z, w / 2);
      };
      if (i % 6 === 2) lay('guard', 15, 3.4, { q: i });
      if (i % 9 === 4) lay('shower', 27, 3, {});
      if (i % 13 === 6) {
        for (let h = 0; h < 5; h++) {
          const q2 = l.at(Math.min(b, s + h * 4.6)),
            [x, z] = g(q2, 31),
            y = T(x, z);
          if (y > 0.8 && y < 3.6 && env.free(x, z, yaw, 4, 5, { m: 0.8 }) && clear(x, z, 1.9)) {
            put('hut', x, z, y, yawOf(-q2.nx, -q2.nz), { q: rng.i(0, 999) });
            take(x, z, 2);
          }
        }
      }
      if (i % 2 === 0)
        for (let h = 0; h < 4; h++) {
          const e = rng.f(8, 24),
            q2 = l.at(s + rng.f(-9, 9)),
            [x, z] = g(q2, e),
            y = T(x, z);
          if (y > 0.35 && y < 2.6 && env.free(x, z, 0, 3, 3) && clear(x, z, 1.7)) {
            put('parasol', x, z, y, rng.f(0, 6.28), { q: rng.i(0, 999) });
            take(x, z, 1.7);
          }
        }
    }
  }

  // ground that trees and street furniture have to leave free: x, z, yaw, width, depth
  const SIZE = { market: [34, 14], hut: [5, 6], guard: [4, 5], shower: [4, 4], pump: [0, 0], slip: [9, 6] };
  for (const o of items) {
    const s = SIZE[o.k];
    if (s && owned(o.x, o.z)) keep.push({ x: o.x, z: o.z, a: o.a, w: s[0] || o.w + 3, d: s[1] || o.d + 3 });
    else if (o.k === 'wharf' && o.r)
      keep.push({ x: f2(o.x - Math.sin(o.a) * 5), z: f2(o.z - Math.cos(o.a) * 5), a: o.a, w: o.w + 2, d: 14 });
    else if (o.k === 'pier')
      keep.push({ x: f2(o.x - Math.sin(o.a) * 5), z: f2(o.z - Math.cos(o.a) * 5), a: o.a, w: o.w + 4, d: 14 });
    else if (o.k === 'dstair') {
      const m = (1.9 + o.e1) / 2;
      keep.push({ x: f2(o.x + Math.sin(o.a) * m), z: f2(o.z + Math.cos(o.a) * m), a: o.a, w: 3.4, d: f2(o.e1) });
    }
  }
  for (const c of crowns)
    for (let i = 2; i < c.length; i += 4) {
      const p = c[i],
        q = c[i - 2];
      keep.push({ x: f2((p.x + q.x) / 2), z: f2((p.z + q.z) / 2), a: yawOf(p.x - q.x, p.z - q.z), w: 6, d: 21 });
    }
  for (const o of items) {
    const e = o.k === 'pier' ? o.len : o.k === 'groyne' ? o.len : o.k === 'bstair' ? 12 : 0;
    if (e)
      harbour.small.push([
        o.x,
        o.z,
        f2(o.x + Math.sin(o.a) * e),
        f2(o.z + Math.cos(o.a) * e),
        o.k === 'bstair' ? 14 : 24,
      ]);
    else if (o.k === 'reef')
      harbour.small.push([
        f2(o.x - Math.cos(o.a) * 36),
        f2(o.z + Math.sin(o.a) * 36),
        f2(o.x + Math.cos(o.a) * 36),
        f2(o.z - Math.sin(o.a) * 36),
        24,
      ]);
    else if (o.k === 'mole')
      for (let i = 2; i + 1 < o.p.length; i += 2)
        harbour.small.push([f2(o.x + o.p[i - 2]), f2(o.z + o.p[i - 1]), f2(o.x + o.p[i]), f2(o.z + o.p[i + 1]), 30]);
  } // what the ships must know about
  const n = {};
  for (const i of items) n[i.k] = (n[i.k] || 0) + 1;
  log('dike paths', crowns.length, JSON.stringify(n));
  void hash01;
  return { items, drapes, holes, crowns, keep, harbour };
}
