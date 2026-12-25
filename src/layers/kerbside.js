// Life at the kerb: parked cars in marked bays, deliveries, removals, refuse collection, taxi ranks, scooters, food vans, police, lollipop ladies. gen/stages/80-streetlife.mjs
// decides where; every group stands in its own rectangle (kerb_busy) that the traffic drives around. This layer also hands the obstacles of the tile to the traffic (extra road_obstacles).
import { M } from '../../core/matids.js';
import { LAYER } from '../../core/constants.js';
import { Rng } from '../../core/rng.js';
import { beam } from '../props/street.kit.js';
import { Frame, spot, PI } from './roadworks-frame.js';

const PAINT = LAYER.MARKING + 0.024,
  WHITE = 0xf4f3ee,
  YELLOW = 0xf2cc55,
  BIG = {
    bus_city: [10.6, 2.6, 3.2],
    bus_coach: [12, 2.6, 3.6],
    truck_box: [6.4, 2.3, 3],
    truck_fridge: [6.4, 2.3, 3],
    garbage_truck: [6.7, 2.3, 2.7],
    truck_food: [6, 2.4, 3],
    van_delivery: [4.8, 2, 2],
    rw_manhole: [1.5, 1.5, 1],
    ks_furniture: [3, 1.1, 1],
    ks_bags: [0.8, 2.1, 0.8],
    ks_bags_cage: [0.8, 2.1, 0.95],
    ks_stall: [2.2, 2.9, 2.4],
  };
const KIDS = ['person_child_red', 'person_child_boy', 'person_kid_play'],
  EAT = ['ks_customer', 'ks_customer_b', 'ks_customer_c'];
export default {
  lods: [0, 1],
  build(t, lod, out) {
    const closed = t.meta.lane_closed,
      busy = t.meta.kerb_busy;
    if (closed?.length || busy?.length) out.extra('road_obstacles', { closed: closed || [], busy: busy || [] });
    for (const r of Array.isArray(t.meta.kerbside) ? t.meta.kerbside : [])
      if (Number.isFinite(r?.x + r?.z + r?.yaw) && Array.isArray(r.i) && t.inCell(r.x, r.z))
        group(new Frame(r, out), t, lod, out);
  },
};
function group(F, t, lod, out) {
  const { r } = F,
    rng = new Rng(r.sd),
    up = r.k === 'school' ? LAYER.SIDEWALK : 0;
  for (const [id, a, v, turn, seed] of r.i) {
    if (up) {
      if (lod) continue;
      const [x, z] = F.xz(a, v);
      if (!spot(t, out, x, z, r.y + 2.2, 0.35)) return;
    }
    F.inst(id, a, v, turn, seed, up);
    const b = BIG[id];
    if (b) F.block(a, v, b[0], b[1], b[2], turn);
    else if (/^(car|taxi|police|truck)/.test(id)) F.block(a, v, 4.2, 1.7, 1.6, turn);
  }
  if (r.k === 'scoot' || r.k === 'bikes') F.block(0, r.h - 1.05, r.L - 0.3, 1.8, 1.1);
  if (lod) return;
  const mb = out.mesh(),
    L = r.L / 2,
    line = (a0, a1, v0, v1, c = WHITE) => {
      mb.color(c).mat(M.PLAIN, 0, 0);
      F.flat(mb, a0, a1, v0, v1, PAINT);
    };
  if (r.k === 'bays' || r.k === 'rank') {
    const n = Math.round(r.L / (r.k === 'bays' ? 5.8 : 5.7)),
      s = r.L / n,
      c = r.k === 'rank' ? YELLOW : WHITE,
      v0 = r.h - 2.18,
      v1 = r.h - 0.32;
    for (let i = 0; i <= n; i++) {
      const a = Math.min(L - 0.05, Math.max(-L + 0.05, -L + i * s));
      line(a - 0.05, a + 0.05, v0 + 0.1, v1, c);
    }
    line(-L, L, v0, v0 + 0.1, c);
  }
  if (r.k === 'scoot' || r.k === 'bikes') {
    const v0 = r.h - 2.02;
    line(-L, L, v0, v0 + 0.1);
    line(-L, -L + 0.1, v0 + 0.1, r.h - 0.32);
    line(L - 0.1, L, v0 + 0.1, r.h - 0.32);
    if (r.k === 'bikes') {
      const v = r.h - 0.42;
      mb.color(0xc3ccd6).mat(M.PLAIN, 0, 0);
      beam(mb, F.p(-L + 0.2, v, 0.62), F.p(L - 0.2, v, 0.62), 0.05);
      for (let a = -L + 0.35; a < L; a += (2 * L - 0.7) / 3)
        beam(mb, F.p(a, v, -0.02), F.p(a, v, 0.6), 0.045, 0.045, false);
    }
  }
  if (r.k === 'school') {
    for (let i = 0; i < 2; i++) {
      const [x, z] = F.xz(i ? 0.7 : -0.7, r.h + 1.25);
      if (r.sw > 2.2 && spot(t, out, x, z, r.y + 2, 0.3))
        F.inst(KIDS[rng.i(0, 2)], i ? 0.7 : -0.7, r.h + 1.25, -PI / 2, rng.i(0, 255), up);
    }
  }
  if (r.k === 'rank' && r.sw > 1.9) {
    const [x, z] = F.xz(L - 0.6, r.h + 0.5);
    if (spot(t, out, x, z, r.y + 3.6, 0.35)) F.inst('taxi_stand', L - 0.6, r.h + 0.5, -PI / 2, 0, LAYER.SIDEWALK);
  }
  if (r.k === 'food' && r.sw > 2.3) {
    let n = 0;
    for (const a of [0.4, -0.5, 1.3]) {
      const v = r.h + 0.75,
        [x, z] = F.xz(a, v);
      if (n < 2 && spot(t, out, x, z, r.y + 2, 0.3))
        F.inst(EAT[(rng.i(0, 1) + n++) % 3], a, v, -PI / 2 + rng.f(-0.2, 0.2), 0, LAYER.SIDEWALK);
    }
  }
}
