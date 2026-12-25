// Kernel of verify/access.mjs --doors: builds real lots, finds their doors, garages, parked cars and shop fronts and asks whether one can get there from a street.
import { init as i0, land } from './access-kernel.mjs';
import { init as i1, mesh, doors } from './doors-kernel.mjs';
import { ZONE_LIST, unpackInfo, BF } from '../../core/constants.js';
import { loadRegistry } from '../../src/buildings/index.js';
import { MeshBuilder } from '../../core/meshbuilder.js';
import { buildArchetype } from '../../src/engine/build.js';
let S, reg;
const mb = new MeshBuilder(1 << 15),
  CAR = /^(car_|taxi|van_|truck_|bus_)/;
export async function init(s) {
  S = s;
  i0(s);
  await i1();
  reg = await loadRegistry();
}
const rec = (n) => {
  const o = n * BF.N,
    q = unpackInfo(S.U[n * 3 + 2]),
    a = reg.byId.get(S.names[S.U[n * 3]]);
  return {
    arch: a.id,
    x: S.F[o],
    y: S.F[o + 1],
    z: S.F[o + 2],
    yaw: S.F[o + 3],
    w: S.F[o + 4],
    d: S.F[o + 5],
    h: S.F[o + 6],
    drop: S.F[o + 7],
    front: S.F[o + 8],
    floors: q.floors,
    zone: ZONE_LIST[q.zone].key,
    int: q.intensity,
    flags: q.flags,
    seed: S.U[n * 3 + 1],
  };
};
export function job({ k, want }) {
  const L = land(k),
    out = [];
  if (!L) return out;
  for (const q of L.lots) {
    if (!want.includes(q.n)) continue;
    const b = rec(q.n),
      [cls, gap] = L.judge(q),
      D = doors(mesh(b, 0)).filter((d) => d.foot < 1.6 && (d.nx || d.nz));
    let cars = 0;
    mb.reset();
    mb.io = {
      inst(id) {
        if (CAR.test(id)) cars++;
      },
    };
    try {
      buildArchetype(reg.byId.get(b.arch), b, mb, 0);
    } finally {
      mb.io = null;
    }
    const c = Math.cos(q.yaw),
      s = Math.sin(q.yaw),
      sideOf = (d) => (Math.abs(d.nz) >= Math.abs(d.nx) ? (d.nz > 0 ? 0 : 2) : d.nx > 0 ? 1 : 3),
      near = (e) => {
        const o = e % 2 ? [((e === 1 ? 1 : -1) * q.w) / 2, 0] : [0, ((e ? -1 : 1) * q.d) / 2];
        return L.street(q.x + o[0] * c + o[1] * s, q.z - o[0] * s + o[1] * c) < 2.2;
      },
      free = [0, 1, 2, 3].map((e) => near(e) || L.side(L.foot, q, e, 0.55)),
      drive = [0, 1, 2, 3].map((e) => near(e) || L.side(L.car, q, e, 1.3));
    let blind = 0,
      main = 0;
    for (const d of D) {
      if (d.k === 9) continue;
      const e = sideOf(d),
        x = (d.lo[0] + d.hi[0]) / 2,
        z = (d.lo[2] + d.hi[2]) / 2,
        a = L.ahead(q, q.x + x * c + z * s, q.z - x * s + z * c, d.nx * c + d.nz * s, -d.nx * s + d.nz * c);
      if (a < 1.3 && !near(e)) blind++;
      if (d.k === 2 || d.k === 1) main = Math.max(main, free[e] ? 2 : 1);
    }
    const garage = D.some((d) => d.k === 4),
      shop = D.some((d) => d.k === 3),
      dock = D.some((d) => d.k === 9);
    out.push([
      q.n,
      cls,
      D.length,
      blind,
      garage ? 1 : 0,
      shop ? 1 : 0,
      dock ? 1 : 0,
      cars,
      drive[0] ? 1 : 0,
      free.some(Boolean) ? 1 : 0,
      main,
      gap,
    ]);
  }
  return out;
}
