// Height plan of stage 10: how tall a building may be, in metres above the ground (Uint16, 65535 = no limit). The lowest of all rules counts.
import { ZONES as Z } from '../../core/constants.js';
import { clamp } from '../../core/noise.js';
import { lotCorners } from '../../core/geo.js';
import { N, NN, cx, col, distance, fillPoly } from './landuse-grid.mjs';

export function limits(P, R, zones, dist, coast) {
  const L = new Float32Array(NN).fill(65535),
    low = (k, h) => {
      if (h < L[k]) L[k] = Math.max(0, h);
    },
    box = (x, z, r, f) => {
      for (let j = col(z - r); j <= col(z + r); j++)
        for (let i = col(x - r); i <= col(x + r); i++) f(j * N + i, cx(i), cx(j));
    },
    mark = (id) => P.LANDMARKS.find((l) => l.id === id),
    byId = new Map(P.DISTRICTS.map((d) => [d.id, d]));
  airport(P, R, coast, low);
  // ---- quarters with a cornice of their own
  const castle = P.PARKS.find((p) => p.id === 'castle_park'),
    park = new Uint8Array(NN),
    hist = new Uint8Array(NN);
  for (let k = 0; k < NN; k++) {
    const d = byId.get(dist[k]),
      z = zones[k];
    if (!d) continue;
    if (z === Z.PARK) park[k] = 1;
    if (z === Z.HERITAGE) {
      hist[k] = 1;
      low(k, 31);
    }
    if (z === Z.RES_LOW && d.p >= 0.68) low(k, 10);
    else if (z === Z.HILLSIDE && d.id !== 58) low(k, d.p >= 0.74 ? 12 : 20); // garden suburbs and villa slopes; 半山 has its towers
    if (d.id === 3) low(k, 56);
    else if (d.id === 9 || (d.id === 49 && z !== Z.SUBURB)) low(k, 31);
  }
  const dPark = distance(park),
    dHist = distance(hist);
  for (let k = 0; k < NN; k++) {
    const z = zones[k];
    if (!z || z === Z.WATER) continue;
    if (dHist[k] > 0 && dHist[k] < 150 && z !== Z.CBD) low(k, 31 + dHist[k] * 0.35); // temple towns step up to their neighbours
    if (dPark[k] > 0 && dPark[k] < 200)
      low(
        k,
        z === Z.CBD || z === Z.COMMERCIAL || z === Z.VERTICAL || z === Z.RES_HIGH
          ? 45 + dPark[k] * 1.6
          : 22 + dPark[k] * 0.5,
      );
  } // no walls of towers right beside a park
  if (castle) {
    const m = P.LAKES.find((l) => l.ring)?.ring,
      a = Math.max(castle.w / 2, m ? m.rx + m.w / 2 : 0),
      b = Math.max(castle.d / 2, m ? m.rz + m.w / 2 : 0);
    box(castle.cx, castle.cz, 1500, (k, x, z) => {
      const e = Math.hypot(Math.max(0, Math.abs(x - castle.cx) - a), Math.max(0, Math.abs(z - castle.cz) - b));
      if (e < 160) low(k, 31);
      else if (e < 420) low(k, 31 + (e - 160) * (zones[k] === Z.CBD ? 0.9 : 0.35));
    });
  }
  // ---- single buildings that keep their surroundings
  const hall = mark('twin_city_hall');
  if (hall) {
    const ux = Math.sin(hall.yaw),
      uz = Math.cos(hall.yaw);
    box(hall.x, hall.z, 420, (k, x, z) => {
      const dx = x - hall.x,
        dz = z - hall.z,
        q = Math.hypot(dx, dz),
        f = q > 1 ? (dx * ux + dz * uz) / q : 1;
      if (q < 250) low(k, 120);
      if (f > 0.6 && q < 420) low(k, q < 300 ? 25 : 25 + (q - 300) * 0.6);
    });
  } // the front looks east over its plaza
  const op = mark('opera_house');
  if (op)
    box(op.x, op.z, 620, (k, x, z) => {
      const c = Math.cos(op.yaw),
        s = Math.sin(op.yaw),
        u = Math.abs((x - op.x) * c - (z - op.z) * s),
        v = (x - op.x) * s + (z - op.z) * c;
      if (v > -op.d / 2 && u < op.w / 2 + 240) low(k, 9);
      else if (Math.hypot(u, v) < 420) low(k, 31 + Math.max(0, Math.hypot(u, v) - 260) * 0.3);
    }); // free view of the bay
  const tw = mark('seikai_tower');
  if (tw)
    box(tw.x, tw.z, 700, (k, x, z) => {
      const q = Math.hypot(x - tw.x, z - tw.z);
      if (q < 700) low(k, 45 + Math.max(0, q - 350) * 0.4);
    });
  // ---- lines of sight
  const y = (x, z) => R.y[col(z) * N + col(x)];
  for (const v of P.VIEWS) {
    const l = typeof v.to === 'string' ? mark(v.to) : { x: v.to[0], z: v.to[1] };
    if (!l) continue;
    const [ax, az] = v.from,
      dx = l.x - ax,
      dz = l.z - az,
      D = Math.hypot(dx, dz),
      e = y(ax, az) + 1.7,
      t = typeof v.to === 'string' ? y(l.x, l.z) + v.see : v.see,
      run = Math.min(D - 60, 9000),
      w1 = v.w / 2,
      w2 = w1 + run * 0.012; // a peak: its height above the sea
    const nx = -dz / D,
      nz = dx / D,
      bx = ax + (dx / D) * run,
      bz = az + (dz / D) * run;
    fillPoly(
      [
        [ax + nx * w1, az + nz * w1],
        [bx + nx * w2, bz + nz * w2],
        [bx - nx * w2, bz - nz * w2],
        [ax - nx * w1, az - nz * w1],
      ],
      (k, x, z) => {
        const s = ((x - ax) * dx + (z - az) * dz) / D;
        low(k, Math.max(7, e + ((t - e) * s) / D - R.y[k]));
      },
    );
  }
  const out = new Uint16Array(NN);
  for (let k = 0; k < NN; k++) {
    const z = zones[k];
    out[k] = z === Z.WATER || L[k] > 700 ? 65535 : Math.round(L[k]);
  }
  return out;
}
/** Surfaces around the runways (docs/reference/airport-port-industry.md): 45 m above the airport within 4 km, then rising 5 percent to 145 m; in line with the runways 2 and 2.5 percent; beside them 1 : 7. */
function airport(P, R, coast, low) {
  const s = P.ISLANDS.find((q) => q.id === 'airport'),
    isl = coast.islands.find((q) => q.id === 'airport');
  if (!s) return;
  let x0 = s.cx,
    z0 = s.cz;
  const yaw = s.yaw ?? 0,
    base = isl?.h ?? s.h ?? 5.5;
  if (isl?.poly?.length > 2) {
    x0 = isl.poly.reduce((a, p) => a + p[0], 0) / isl.poly.length;
    z0 = isl.poly.reduce((a, p) => a + p[1], 0) / isl.poly.length;
    if (s.cx !== undefined) {
      x0 = s.cx;
      z0 = s.cz;
    }
  }
  const c = Math.cos(yaw),
    w = Math.sin(yaw),
    U0 = -350 - 1760,
    U1 = -350 + 1760,
    V = [-1300, -920, 920, 1300],
    far = 15000;
  for (let j = 0, k = 0; j < N; j++)
    for (let i = 0; i < N; i++, k++) {
      const dx = cx(i) - x0,
        dz = cx(j) - z0;
      if (Math.abs(dx) > far + 3000 || Math.abs(dz) > far + 3000) continue;
      const u = dx * c - dz * w,
        v = dx * w + dz * c,
        e = Math.hypot(Math.max(U0 - u, 0, u - U1), Math.max(-1300 - v, 0, v - 1300));
      let h = e < 4000 ? 45 : e < 6000 ? 45 + (e - 4000) * 0.05 : 65535;
      const a = Math.max(U0 - u, u - U1);
      if (a > 0 && a < far)
        for (const q of V) {
          const side = Math.abs(v - q) - (140 + 0.15 * a),
            g = a < 3000 ? a * 0.02 : a < 6600 ? 60 + (a - 3000) * 0.025 : 150;
          if (side < 0) h = Math.min(h, g);
          else if (side < 700) h = Math.min(h, g + side / 7);
        }
      else if (a <= 0) for (const q of V) h = Math.min(h, Math.max(0, (Math.abs(v - q) - 140) / 7));
      if (h < 60000) low(k, clamp(h + base - R.y[k], 0, 60000));
    }
}
