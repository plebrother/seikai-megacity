// What fills the bay: wharves with the ships that lie at them, breakwaters with beacons, moorings of yachts, oyster farms and set nets. Used by boats.routes.js (browser and checks).
//   harbour: harbour.json of stage 74, { wharves: [{ id, x, z, y, h, L, W, H, q }], small: [[x0, z0, x1, z1, radius]] }; without it only the works that touch no land are built.
import { Rng, hashN } from '../../core/rng.js';
import { FAIRWAYS, ISLANDS } from '../../plan/masterplan.js';
import { clamp } from './boats.nav.js';
const hyp = Math.hypot;
/** Distance to a polyline of [x, z]. */
export const lineDist = (p, x, z) => {
  let m = 1e9;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1],
      b = p[i],
      dx = b[0] - a[0],
      dz = b[1] - a[1],
      t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    m = Math.min(m, hyp(x - a[0] - dx * t, z - a[1] - dz * t));
  }
  return m;
};

/** Before any route is planned. k: tools of planBoats. Returns the landing places at the heads of the ferry wharves. */
export function* works(k, harbour) {
  const { nav, still, fixed, take, isFree, size, shore, low, crossings, basins } = k,
    heads = [];
  heads.liner = null;
  for (const s of harbour?.small || []) {
    const n = Math.max(1, Math.ceil(hyp(s[2] - s[0], s[3] - s[1]) / 40));
    for (let i = 0; i <= n; i++) take(s[0] + ((s[2] - s[0]) * i) / n, s[1] + ((s[3] - s[1]) * i) / n, s[4]);
  }
  const inBasin = (x, z, r) =>
    basins.some((q) => hyp(q.x + (q.nx * q.d) / 2 - x, q.z + (q.nz * q.d) / 2 - z) < q.w / 2 + r);
  yield;
  for (const w of harbour?.wharves || []) {
    const rng = new Rng(hashN(w.q, 5)),
      s = Math.sin(w.h),
      c = Math.cos(w.h),
      at = (u, v) => [w.x + c * u + s * v, w.z - s * u + c * v],
      a = -w.L / 2,
      b = w.L / 2;
    fixed(w.id, w.x, w.z, w.h, { y: w.y, seed: w.q });
    for (let v = a; v <= b + 10; v += 30) take(...at(0, v), w.W / 2 + 62);
    nav.block(...at(0, a), ...at(0, b), w.W / 2 + 90);
    nav.wall(...at(0, a), ...at(0, b - 45));
    /** Ship alongside: side of the wharf, middle at v. */
    const lie = (id, side, v, need = 4, o = {}) => {
      const [B, , L] = size(id),
        u = side * (w.W / 2 + 0.55 + B / 2 + 0.35);
      if (
        v - L / 2 < a + 6 ||
        inBasin(...at(u, v), L / 2 + 30) ||
        [-0.45, 0, 0.45].some((q) => nav.depth(...at(u, v + q * L)) < need)
      )
        return false;
      still(id, ...at(u, v), w.h + (rng.chance(0.5) ? Math.PI : 0), { berth: 1, name: 1, ...o });
      return true;
    };
    if (w.id === 'wharf_cargo')
      for (const side of [-1, 1]) {
        if (rng.chance(0.25) && lie('ship_feeder', side, b - 82, 5)) {
          if (rng.chance(0.6)) lie('barge_hopper', side, a + 78, 2.5);
          continue;
        }
        if (rng.chance(0.85)) lie('ship_freighter', side, b - 52);
        if (rng.chance(0.7) && !lie('ship_freighter', side, b - 156)) lie('barge_hopper', side, b - 140, 2.5);
        if (rng.chance(0.6)) lie('boat_tug', side, a + 62, 2.5, { name: 0 });
      }
    else if (w.id === 'wharf_passenger') {
      lie('ferry_pax', -1, a + 300, 3);
      lie('ferry_pax', 1, a + 250, 3);
      lie('ferry_pax', -1, a + 210, 3);
      lie('yacht_motor_l', 1, a + 180, 2);
      const [x, z] = at(0, b);
      heads.liner = { x, z, nx: s, nz: c, key: 'cruise' };
      take(...at(0, b + 30), 230);
      take(...at(0, b + 260), 230);
    } else if (w.id === 'wharf_ferry') {
      for (const side of [-1, 1])
        for (const v of [b - 26, b - 74, b - 122]) if (rng.chance(0.62)) lie('ferry_pax', side, v, 2.5);
      heads.push({ x: at(0, b)[0], z: at(0, b)[1], nx: s, nz: c, h: w.h, key: 'wharf' + w.q });
      take(...at(0, b + 90), 90);
    } else
      for (const side of [-1, 1])
        for (const v of rng.pick([
          [-78, -36, 6],
          [-60, -18],
          [-36, 6, 48],
        ])) {
          // yacht pontoons across the promenade pier
          const u = side * (w.W / 2 + 31.4);
          if (
            inBasin(...at(u, v), 40) ||
            [-28, 0, 28].some((q) => nav.depth(...at(u + q, v - 12)) < 1.6 || nav.depth(...at(u + q, v + 12)) < 1.6)
          )
            continue;
          fixed('marina_dock', ...at(u, v), w.h + Math.PI / 2, {});
          for (let q = 0; q < 7; q++)
            for (const e of [-1, 1])
              if (rng.chance(0.8)) {
                const id = rng.pick([
                    'yacht_sail_moored',
                    'yacht_sail_moored',
                    'yacht_motor_s',
                    'yacht_motor_s',
                    'boat_skiff',
                  ]),
                  L = size(id)[2];
                still(
                  id,
                  ...at(u + (-22 + q * 8 - (q === 6 ? 1.6 : 0)), v - e * (1.9 + L / 2)),
                  w.h + (e > 0 ? Math.PI : 0) + (rng.chance(0.3) ? Math.PI : 0),
                );
              }
        }
  }
  yield;
  let tries = 0;
  // ---- breakwaters in front of the built shore, open where a river, a channel or a bridge needs room
  const F = FAIRWAYS.map((f) => [f.pts, f.w / 2]),
    laid = [];
  for (const o of shore) {
    if (o.line !== 'coast' || Math.min(o.back, o.fwd) < 60 || Math.abs(o.x) > 22500 || o.x > 8000) continue;
    const e0 = hashN(laid.length, 77),
      n = 2 + (e0 % 3),
      L = n * 160,
      off = 560 + ((e0 >> 4) % 5) * 55,
      x = o.x + o.nx * off,
      z = o.z + o.nz * off,
      skew = (((e0 >> 8) % 7) - 3) * 0.055,
      h = Math.atan2(o.nx, o.nz) + skew,
      tx = Math.cos(h),
      tz = -Math.sin(h),
      nx = Math.sin(h),
      nz = Math.cos(h);
    if (++tries % 60 === 0) yield;
    if (laid.some((q) => hyp(q[0] - x, q[1] - z) < 1500 + ((e0 >> 12) % 5) * 230)) continue; // no two alike
    let ok = true;
    for (let i = -L / 2 - 60; i <= L / 2 + 60 && ok; i += 40)
      for (const e of [-60, 0, 60]) {
        const px = x + tx * i + nx * e,
          pz = z + tz * i + nz * e,
          d = nav.depth(px, pz);
        if (
          d < 3 ||
          d > 15 ||
          F.some((f) => lineDist(f[0], px, pz) < f[1] + 70) ||
          low.some((l) => hyp(l[0] - px, l[1] - pz) < 260) ||
          !isFree(px, pz, 20)
        ) {
          ok = false;
          break;
        }
      }
    if (!ok || crossings.some((q) => hyp(q.x - o.x, q.z - o.z) < 400)) continue;
    const ax = tx,
      az = tz;
    laid.push([x, z]);
    for (let i = 0; i < n; i++) {
      const u = (i - (n - 1) / 2) * 160;
      fixed('mole_160', x + ax * u, z + az * u, h);
    }
    for (const e of [-1, 1])
      fixed(e > 0 ? 'beacon_red' : 'beacon_white', x + ax * e * (L / 2 + 5.6), z + az * e * (L / 2 + 5.6), h);
    for (let i = -L / 2; i <= L / 2; i += 40) take(x + ax * i, z + az * i, 60);
    nav.block(x - (ax * L) / 2, z - (az * L) / 2, x + (ax * L) / 2, z + (az * L) / 2, 110);
    nav.wall(x - (ax * L) / 2, z - (az * L) / 2, x + (ax * L) / 2, z + (az * L) / 2);
  }
  yield;
  return heads;
}

/** After all routes: things at rest in the places that no route needs. way(x, z, r): is no track within r metres? */
export function* rest(k, way, wind) {
  const { nav, still, fixed, take, isFree } = k,
    rng = new Rng(hashN(4711, 9)),
    lanes = FAIRWAYS.map((f) => [f.pts, f.w / 2 + 40]),
    used = [],
    C = nav.clearance(2, 0);
  const place = function* (box, r, lo, hi, tries = 60) {
    for (let i = 0; i < tries; i++) {
      if (i % 6 === 5) yield;
      const x = rng.f(box[0], box[2]),
        z = rng.f(box[1], box[3]),
        d = nav.depth(x, z);
      if (
        d < lo ||
        d > hi ||
        nav.free(C, x, z) < r + 60 ||
        used.some((q) => hyp(q[0] - x, q[1] - z) < q[2] + r) ||
        lanes.some((l) => lineDist(l[0], x, z) < l[1] + r) ||
        !isFree(x, z, r) ||
        !way(x, z, r + 25)
      )
        continue;
      used.push([x, z, r]);
      take(x, z, r);
      return [x, z];
    }
    return null;
  };
  // yachts at mooring buoys: rows that all look into the wind
  const n = ISLANDS.find((i) => i.id === 'niji'),
    t = ISLANDS.find((i) => i.id === 'tomari'),
    field = function* (box, rows, cols) {
      const w = (cols * 30) / 2,
        r = Math.max(w, (rows * 34) / 2) + 14,
        p = yield* place(box, r, 2.6, 16, 90);
      if (!p) return;
      const s = Math.sin(wind),
        c = Math.cos(wind);
      for (let i = 0; i < rows; i++)
        for (let j = 0; j < cols; j++) {
          if (rng.chance(0.18)) continue;
          const u = (j - (cols - 1) / 2) * 30 + (i % 2 ? 9 : -6),
            v = (i - (rows - 1) / 2) * 34,
            id = rng.pick([
              'yacht_sail_moored',
              'yacht_sail_moored',
              'yacht_sail_moored',
              'yacht_motor_s',
              'yacht_motor_l',
            ]);
          still(id, p[0] + c * u + s * v, p[1] - s * u + c * v, wind + rng.f(-0.05, 0.05), { swing: 1 });
        }
    };
  if (n)
    for (const b of [
      [-n.w / 2 - 700, -n.d / 2 - 500, n.w / 2, -n.d / 2 - 60],
      [n.w / 2 + 60, -n.d / 2, n.w / 2 + 800, n.d / 2],
      [-n.w / 2, n.d / 2 + 60, n.w / 2, n.d / 2 + 700],
      [-n.w / 2 - 800, -n.d / 2, -n.w / 2 - 80, n.d / 2],
    ])
      yield* field([n.cx + b[0], n.cz + b[1], n.cx + b[2], n.cz + b[3]], 5, 7);
  yield;
  for (const b of [
    [-12600, 9700, -9000, 11000],
    [-12600, 9700, -9000, 11200],
    [-3600, 10100, -400, 11300],
    [1500, 11500, 5200, 12500],
    [-19500, 9000, -14500, 10900],
    [-19500, 9000, -14500, 10900],
  ])
    yield* field(b, 4, 6);
  if (t) yield* field([t.cx - 900, t.cz - 900, t.cx + 900, t.cz + 900], 3, 5);
  yield;
  // oyster rafts and set nets at the edges of the bay, all rafts of a farm in one direction
  const farm = function* (box, count, h) {
    const p = yield* place(box, 45 + count * 34, 3, 18, 90);
    if (!p) return;
    const s = Math.sin(h),
      c = Math.cos(h);
    for (let i = 0; i < count; i++) {
      const u = (i - (count - 1) / 2) * 66;
      fixed('oyster_rafts', p[0] + c * u, p[1] - s * u, h);
    }
    for (const e of [-1, 1])
      fixed('buoy_yellow', p[0] + c * e * (count * 33 + 16), p[1] - s * e * (count * 33 + 16), 0, { sway: 1 });
    const q = [c * 20 + s * 66, -s * 20 + c * 66];
    still('boat_fishing_a', p[0] + q[0], p[1] + q[1], h + Math.PI / 2);
  };
  for (let i = 0; i < 9; i++) yield* farm([-22600, 9000, -14200, 13200], 2 + (i % 3), 0.5);
  for (let i = 0; i < 5; i++) yield* farm([-14000, 12200, -7600, 16800], 2 + (i % 2), 0.2);
  for (let i = 0; i < 3; i++) yield* farm([-3600, 13200, 400, 15800], 3, -0.3);
  yield;
  for (let i = 0; i < 12; i++) {
    const p = yield* place(i < 7 ? [-22500, 8800, -12800, 14500] : [-13500, 12500, -8000, 18000], 80, 4, 30);
    if (p) {
      fixed('set_net', p[0], p[1], rng.f(-0.6, 0.6));
      if (rng.chance(0.5)) still('boat_fishing_b', p[0] + 46, p[1] + 20, rng.f(0, 6));
    }
  }
  yield;
}
