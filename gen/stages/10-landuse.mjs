// Stage 10: land use. Zones, districts, intensity (2400 x 2400 cells of 20 m) and the height plan. How it is decided: gen/lib/landuse-zones.mjs, land: landuse-nature.mjs, heights: landuse-limits.mjs.
// In: terrain_raw.f32, water_mask.u8, rivers.json, coast.json, plan. Out: zones.u8, district.u16, intensity.u8, hlimit.u16 (metres above ground, 65535 = no limit), districts.json
import { ZONES as Z, ZONE_LIST } from '../../core/constants.js';
import { lotCorners, inPoly, closestOnLine } from '../../core/geo.js';
import * as PLAN from '../../plan/masterplan.js';
import { N, NN, cx, fillPoly, pieces, distance } from '../lib/landuse-grid.mjs';
import { relief, banks, wild, woodland, corridors, stations } from '../lib/landuse-nature.mjs';
import { districts, access, zoning, intensity, HUBS } from '../lib/landuse-zones.mjs';
import { limits } from '../lib/landuse-limits.mjs';
import { obstacles } from '../lib/obstacles.mjs';

export async function run(ctx, P = PLAN) {
  const rv = ctx.readJSON('rivers.json'),
    coast = ctx.readJSON('coast.json'),
    R = relief(ctx),
    C = corridors(P),
    S = stations(P, HUBS),
    bank = banks(rv, R.wat);
  ctx.log('land read, stations', S.length);
  // ---- land whose use is given: water, islands, parks, pads, yards, banks, wild slopes
  const hot = P.DISTRICTS.filter(
      (d) => d.zone === 'HILLSIDE' || d.zone === 'POOR' || d.zone === 'VERTICAL' || d.zone === 'HERITAGE',
    ),
    high = (k) => {
      const x = cx(k % N),
        z = cx((k / N) | 0);
      return hot.some((d) => Math.hypot(x - d.x, z - d.z) < d.r * 1.3) ? 420 : 205 + (z < -9000 && x > -12500 ? 90 : 0);
    };
  const forest = wild(R.y, R.sl, R.wat, high),
    fix = new Uint8Array(NN);
  for (let k = 0; k < NN; k++) fix[k] = R.wat[k] ? Z.WATER : bank[k] ? Z.RIVERSIDE : forest[k] ? Z.FOREST : 0;
  const land = (poly, z) =>
      fillPoly(poly, (k) => {
        if (!R.wat[k]) fix[k] = z;
      }),
    IS = { niji: Z.RESORT, airport: Z.AIRPORT, port_a: Z.PORT };
  const offshore = islands(R, coast, (id, natural) => IS[id] ?? (natural ? Z.FOREST : Z.PORT), fix);
  for (const o of obstacles())
    if (o.kind === 'park' || o.kind === 'yard')
      land(o.poly || lotCorners(o.x, o.z, o.yaw, o.w, o.d), o.kind === 'yard' ? Z.RAILYARD : Z.PARK);
  for (const p of P.LANDMARKS.filter((l) => l.w * l.d >= 4.4e4 && Z[l.zone] && l.zone !== 'WATER'))
    land(lotCorners(p.x, p.z, p.yaw, p.w, p.d), Z[p.zone]); // pads stand on top of parks
  for (const id of ['power_station', 'refinery']) {
    const l = P.LANDMARKS.find((q) => q.id === id);
    if (l)
      seaward(l, R, (k) => {
        fix[k] = Z.RIVERSIDE;
      });
  }
  const { D, T } = districts(P, R, C, fix, offshore),
    acc = access(S);
  ctx.log('districts');
  const q = zoning(P, R, C, fix, woodland(R.y, R.sl, R.wat), D, T, S, acc, rv, ctx.log);
  ctx.log('zones, belt of works around the port, ha', belt(q.zones), 'scraps joined, cells', scraps(q.zones));
  const I = intensity(P, R, q.zones, q.dist, T, q.piece, acc, S),
    u = new Uint8Array(NN);
  for (let k = 0; k < NN; k++) {
    u[k] = Math.round(I[k] * 255);
    if (q.zones[k] === Z.WATER) {
      q.dist[k] = 0;
      u[k] = 0;
    }
  }
  ctx.writeArr('zones.u8', q.zones);
  ctx.writeArr('district.u16', q.dist);
  ctx.writeArr('intensity.u8', u);
  ctx.writeArr('hlimit.u16', limits(P, R, q.zones, q.dist, coast));
  ctx.writeJSON('districts.json', P.DISTRICTS);
  ctx.log('height plan');
}
/** Pieces of a quarter below 1 ha that the parks, pads and belts have cut off join the quarter beside them, or the park around them. Changes z, returns the number of cells. */
function scraps(z) {
  const U = Uint8Array.from(z, (v) => (ZONE_LIST[v].urban ? v + 1 : 0)),
    Q = pieces(U),
    n = new Int32Array(Q.n + 1),
    by = new Map();
  let c = 0;
  for (let k = 0; k < NN; k++) n[Q.id[k]]++;
  const small = (k) => Q.id[k] && n[Q.id[k]] < 25;
  for (let k = 0; k < NN; k++)
    if (small(k))
      for (const j of [k - 1, k + 1, k - N, k + N])
        if (z[j] !== Z.WATER && Q.id[j] !== Q.id[k] && !small(j)) {
          let m = by.get(Q.id[k]);
          if (!m) by.set(Q.id[k], (m = {}));
          m[z[j]] = (m[z[j]] || 0) + 1;
        }
  for (let k = 0; k < NN; k++) {
    const m = by.get(Q.id[k]);
    if (!m && small(k)) {
      z[k] = Z.RIVERSIDE;
      c++;
    }
    /* an islet in the river */ if (m) {
      z[k] = +Object.entries(m).sort(
        (a, b) => !!ZONE_LIST[b[0]].urban - !!ZONE_LIST[a[0]].urban || b[1] - a[1] || a[0] - b[0],
      )[0][0];
      c++;
    }
  }
  return c;
}
/** Homes never stand beside container yards: a belt of works and warehouses 160 m deep lies between a port and housing. Pieces of less than 4 ha stay housing. Changes z, returns hectares. */
function belt(z) {
  const HOMES = new Set([Z.RES_LOW, Z.RES_MID, Z.SUBURB, Z.HILLSIDE, Z.DANCHI, Z.RES_HIGH, Z.HERITAGE]),
    d = distance(Uint8Array.from(z, (v) => (v === Z.PORT ? 1 : 0))),
    m = Uint8Array.from(z, (v, k) => (HOMES.has(v) && d[k] < 160 ? 1 : 0)),
    Q = pieces(m),
    n = new Int32Array(Q.n + 1);
  let c = 0;
  for (let k = 0; k < NN; k++) if (m[k]) n[Q.id[k]]++;
  for (let k = 0; k < NN; k++)
    if (m[k] && n[Q.id[k]] >= 100) {
      z[k] = Z.INDUSTRIAL;
      c++;
    }
  const L = pieces(Uint8Array.from(z, (v) => (HOMES.has(v) ? v + 1 : 0))),
    h = new Int32Array(L.n + 1);
  for (let k = 0; k < NN; k++) h[L.id[k]]++; // what the belt cuts off and is too small for a quarter goes with it
  for (let k = 0; k < NN; k++)
    if (L.id[k] && h[L.id[k]] < 100 && d[k] < 420) {
      z[k] = Z.INDUSTRIAL;
      c++;
    }
  return Math.round(c * 0.04);
}
/** Land that the sea separates from the mainland gets the use of its island (nearest outline), breakwaters and rocks stay open shore. Returns a mask of these cells. */
function islands(R, coast, use, fix) {
  const Q = pieces(Uint8Array.from(R.wat, (v) => (v === 1 ? 0 : 1))),
    n = new Int32Array(Q.n + 1),
    off = new Uint8Array(NN),
    at = new Map();
  for (let k = 0; k < NN; k++) n[Q.id[k]]++;
  n[0] = 0;
  const main = n.indexOf(Math.max(...n));
  for (let k = 0; k < NN; k++) {
    const p = Q.id[k];
    if (!p || p === main) continue;
    if (!at.has(p)) at.set(p, near(cx(k % N), cx((k / N) | 0), n[p]));
    fix[k] = at.get(p);
    off[k] = 1;
  }
  function near(x, z, cells) {
    let b = null,
      m = 150;
    for (const s of coast.islands) {
      const d = inPoly(s.poly, x, z) ? 0 : closestOnLine([...s.poly, s.poly[0]], x, z).d;
      if (d < m) {
        m = d;
        b = s;
      }
    }
    return b ? use(b.id, b.kind === 'natural') : cells > 120 ? Z.FOREST : Z.RIVERSIDE;
  }
  for (const s of coast.islands)
    fillPoly(s.poly, (k) => {
      if (R.wat[k] !== 1) {
        fix[k] = R.wat[k] ? Z.WATER : use(s.id, s.kind === 'natural');
        off[k] = 1;
      }
    });
  return off;
}
/** Land between a plant and the sea: quays and embankment, no building lots. The front of the plant (+z) faces the water. */
function seaward(l, R, put) {
  const s = Math.sin(l.yaw),
    c = Math.cos(l.yaw),
    D = l.d / 2 + 1200;
  fillPoly(lotCorners(l.x + s * (l.d / 2 + 600), l.z + c * (l.d / 2 + 600), l.yaw, l.w + 160, D), (k, x, z) => {
    if (!R.wat[k] && (x - l.x) * s + (z - l.z) * c > l.d / 2) put(k);
  });
}
