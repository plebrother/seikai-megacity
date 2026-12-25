// Checks the plan of the airport (core/airport.js): dimensions and separations of ICAO Annex 14, nothing overlaps, everything on the island, heights below the obstacle surfaces,
// main roads and railways kept free. --png out.png [--rect u0,v0,u1,v1] [--px 1600] also draws the plan. The timetable is checked by verify/airport-traffic.mjs.
import fs from 'node:fs';
import { PNG } from 'pngjs';
import * as A from '../core/airport.js';
import { intersect } from '../core/polybool.js';
import { segSegDist, inPoly, bbox, signedArea } from '../core/geo.js';
const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
let bad = 0;
const say = (ok, s) => {
    if (!ok) bad++;
    if (!ok || process.argv.includes('-v')) console.log((ok ? 'ok   ' : 'FAIL ') + s);
  },
  done = (s, n0) => console.log(`${bad === n0 ? 'ok   ' : 'FAIL '}${s}`);
const segs = (p, closed = true) =>
  p.map((a, i) => [a, p[(i + 1) % p.length]]).slice(0, closed ? p.length : p.length - 1);
export const gap = (a, b, ca = true, cb = true) => {
  if ((ca && inPoly(a, b[0][0], b[0][1])) || (cb && inPoly(b, a[0][0], a[0][1]))) return 0;
  let d = 1e9;
  for (const [p, q] of segs(a, ca)) for (const [r, s] of segs(b, cb)) d = Math.min(d, segSegDist(p, q, r, s));
  return d;
};
const P0 = [
    [A.PAD.u0, A.PAD.v0],
    [A.PAD.u1, A.PAD.v0],
    [A.PAD.u1, A.PAD.v1],
    [A.PAD.u0, A.PAD.v1],
  ],
  stands = A.STANDS.filter((s) => !s.off),
  foot = new Map(stands.map((s) => [s, A.footprint(s.type, s.u, s.v, s.d)])),
  near = (a, b, r) => Math.hypot(a.u - b.u, a.v - b.v) < r;
let n0 = bad;
for (const r of A.RUNWAYS) {
  const l = r.u1 - r.u0;
  say(l >= 2500 && l <= 3400 && r.w >= 45 && r.w <= 60, `runway ${r.id} ${l} x ${r.w}`);
  for (const e of [r.u0 - A.RESA, r.u1 + A.RESA])
    for (const s of [-75, 75]) say(A.onIsland(e, r.v + s), `runway ${r.id}: safety area on the island`);
  say(A.HD - Math.abs(r.v) >= A.STRIP, `runway ${r.id}: strip on the island`);
  const hd = Math.round(((Math.PI / 2 - A.YAW) * 18) / Math.PI);
  say(
    Math.abs(+r.a.slice(0, 2) - hd) <= 1 && +r.b.slice(0, 2) === +r.a.slice(0, 2) + 18,
    `runway ${r.id}: number ${r.a} for heading ${hd}0`,
  );
}
done('runways: length, width, numbers, strips and safety areas', n0);
n0 = bad;
for (const a of A.TAXI) {
  const H = a.pts[0][1] === a.pts[1][1];
  if (H)
    for (const r of A.RUNWAYS)
      say(Math.abs(a.pts[0][1] - r.v) >= 172.5, `taxiway ${a.id} to runway ${r.id}: ${Math.abs(a.pts[0][1] - r.v)} m`);
  for (const b of A.TAXI) {
    if (b.id <= a.id || H !== (b.pts[0][1] === b.pts[1][1])) continue;
    const k = H ? 1 : 0,
      o = 1 - k,
      d = Math.abs(a.pts[0][k] - b.pts[0][k]),
      lo = Math.max(Math.min(a.pts[0][o], a.pts[1][o]), Math.min(b.pts[0][o], b.pts[1][o])),
      hi = Math.min(Math.max(a.pts[0][o], a.pts[1][o]), Math.max(b.pts[0][o], b.pts[1][o]));
    if (hi - lo > 5) say(d >= 76, `taxiways ${a.id} and ${b.id}: ${d} m apart`);
  }
}
done('taxiways: at least 172.5 m from runways, 76 m from each other', n0);
n0 = bad;
for (const t of A.TAXI)
  for (const s of stands) {
    const own = s.lane === t.id || (s.lane === 'C' && t.id === 'C'),
      small = ['N1', 'N6', 'N2'].includes(t.id),
      need = own ? (small ? 26 : 36) : t.kind === 'lane' ? (small ? 26 : 40) : 43.5;
    for (const f of foot.get(s)) {
      const g = gap(t.pts, f, false);
      if (g < need) {
        say(false, `stand ${s.id} (${s.type}) ${g.toFixed(1)} m from ${t.id}, needs ${need}`);
        break;
      }
    }
  }
for (let i = 0; i < stands.length; i++)
  for (let j = i + 1; j < stands.length; j++) {
    const a = stands[i],
      b = stands[j];
    if (!near(a, b, 190)) continue;
    let d = 1e9;
    for (const f of foot.get(a)) for (const g of foot.get(b)) d = Math.min(d, gap(f, g));
    const need = A.TYPES[a.type].code === 'E' || A.TYPES[b.type].code === 'E' ? 7.5 : 4.5;
    if (d < need) say(false, `stands ${a.id} and ${b.id}: ${d.toFixed(1)} m, needs ${need}`);
  }
done(`stands: ${stands.length} aircraft clear of taxiways and of each other`, n0);
n0 = bad;
const ap = [...A.AREAS.filter((a) => a.kind === 'apron').map((a) => a.poly), P0];
for (const s of stands)
  for (const f of foot.get(s))
    for (const p of f)
      if (!ap.some((a) => inPoly(a, p[0], p[1]))) {
        say(false, `stand ${s.id}: aircraft beyond the apron at ${p.map(Math.round)}`);
        break;
      }
const inside = (p, w) =>
  p.forEach((q) => {
    if (!A.onIsland(q[0], q[1])) say(false, `${w} leaves the island at ${q.map(Math.round)}`);
  });
for (const a of A.AREAS) inside(a.poly, a.id);
for (const b of A.SITES) inside(A.siteBox(b), b.kind);
inside(A.PERIMETER, 'perimeter road');
for (const f of A.FENCES) inside(f, 'fence');
for (const t of [...A.TAXI, ...A.EXITS]) inside(A.ribbon(t.pts, A.TS), t.id);
done('everything on the island', n0);
n0 = bad;
for (let i = 0; i < A.AREAS.length; i++)
  for (let j = i + 1; j < A.AREAS.length; j++) {
    const a = A.AREAS[i],
      b = A.AREAS[j],
      q = bbox(a.poly),
      r = bbox(b.poly);
    if (Math.min(q.x1, r.x1) - Math.max(q.x0, r.x0) > 0.01 && Math.min(q.z1, r.z1) - Math.max(q.z0, r.z0) > 0.01)
      say(intersect([a.poly], [b.poly]).length === 0, `areas ${a.id} and ${b.id} overlap`);
  }
for (const f of A.FOREIGN) {
  const r = A.ribbon(f.pts, f.half);
  for (const a of A.AREAS)
    say(
      gap(r, a.poly) > (f.id === 'mono' || f.id === 'A1' ? 0 : 3),
      `area ${a.id} too close to ${f.id}: ${gap(r, a.poly).toFixed(1)}`,
    );
  for (const b of A.SITES) say(gap(r, A.siteBox(b)) > 5, `${b.kind} ${b.u},${b.v} too close to ${f.id}`);
  for (const s of A.SERVICE)
    say(gap(r, s.pts, true, false) > 4 || f.id === 'mono', `service road ${s.id} meets ${f.id}`);
}
for (let i = 0; i < A.SITES.length; i++) {
  const a = A.SITES[i],
    Q = A.siteBox(a);
  for (let j = i + 1; j < A.SITES.length; j++) {
    const b = A.SITES[j];
    if (a.kind === 'satellite' && b.kind === 'satellite') continue;
    if (near(a, b, 900))
      say(
        gap(Q, A.siteBox(b)) > 6,
        `${a.kind} ${a.u},${a.v} and ${b.kind} ${b.u},${b.v}: ${gap(Q, A.siteBox(b)).toFixed(1)} m`,
      );
  }
  if (a.kind !== 'solar')
    for (const s of stands)
      if (near(a, s, 400)) {
        const d = Math.min(...foot.get(s).map((f) => gap(Q, f)));
        say(d > (s.mx || s.gate === 2 ? 3 : 8), `${a.kind} ${a.u},${a.v} ${d.toFixed(1)} m from stand ${s.id}`);
      }
  for (const t of A.TAXI) {
    const d = gap(t.pts, Q, false);
    say(d > (t.id === 'R' ? -1 : 43), `${a.kind} ${a.u},${a.v} ${d.toFixed(1)} m from taxiway ${t.id}`);
  }
  for (const s of A.SERVICE)
    say(
      gap(s.pts, Q, false) > 4 || (s.id.startsWith('fuel') && a.kind === 'fuel'),
      `${a.kind} ${a.u},${a.v} on service road ${s.id}`,
    );
  for (const [c, p] of A.LANDSIDE) {
    const d = gap(p, Q, false);
    say(d > (c === 'COLLECTOR' ? 10 : 6), `${a.kind} ${a.u},${a.v} ${d.toFixed(1)} m from a landside road`);
  }
  // obstacle surfaces: 1 : 7 beside the strip, 2 percent from 60 m behind the end; 45 m above the airport
  for (const r of A.RUNWAYS)
    for (const [u, v] of Q) {
      const e = Math.max(r.u0 - 60 - u, u - r.u1 - 60, 0),
        h = Math.max(0, Math.abs(v - r.v) - 140 - 0.15 * e) / 7 + e * 0.02;
      if (a.h > Math.min(h, 45)) {
        say(false, `${a.kind} ${a.u},${a.v} h ${a.h} above the obstacle surface ${h.toFixed(0)} of ${r.id}`);
        break;
      }
    }
}
for (const [, p] of A.LANDSIDE)
  for (const a of A.AREAS)
    say(gap(p, a.poly, false) > 5, `landside road at ${p[1]} ${gap(p, a.poly, false).toFixed(1)} m from area ${a.id}`);
done('buildings: clear of roads, taxiways, aircraft, each other and the obstacle surfaces', n0);
n0 = bad;
const S = A.surfaces(),
  ar = (r) => Math.abs(signedArea(r.poly)) - r.holes.reduce((s, h) => s + Math.abs(signedArea(h)), 0),
  sum = S.list.reduce((s, r) => s + ar(r), 0) + A.PAD.w * A.PAD.d,
  rim = S.rim.reduce((s, r) => s + ar(r), 0);
say(Math.abs(sum - rim) < 60, `partition: pieces ${sum.toFixed(0)} m2, outline ${rim.toFixed(0)} m2`);
done(`surfaces: ${S.list.length} pieces without overlap, ${(rim / 1e6).toFixed(2)} km2 paved`, n0);
if (arg('png')) {
  const [u0, v0, u1, v1] = arg('rect', '-2850,-1550,2850,1550').split(',').map(Number),
    W = +arg('px', 1600),
    k = W / (u1 - u0),
    H = Math.round((v1 - v0) * k),
    png = new PNG({ width: W, height: H });
  png.data.fill(255);
  const fill = (p, hex, a = 1) => {
      const Y = p.map((q) => (q[1] - v0) * k),
        X = p.map((q) => (q[0] - u0) * k);
      for (let y = Math.max(0, Math.floor(Math.min(...Y))); y < Math.min(H, Math.ceil(Math.max(...Y))); y++) {
        const o = [];
        for (let i = 0; i < p.length; i++) {
          const j = (i + 1) % p.length;
          if (Y[i] > y + 0.5 !== Y[j] > y + 0.5) o.push(X[i] + ((y + 0.5 - Y[i]) / (Y[j] - Y[i])) * (X[j] - X[i]));
        }
        o.sort((m, n) => m - n);
        for (let i = 0; i + 1 < o.length; i += 2)
          for (let x = Math.max(0, Math.round(o[i])); x < Math.min(W, Math.round(o[i + 1])); x++) {
            const c = (y * W + x) * 4;
            for (let m = 0; m < 3; m++) png.data[c + m] += (((hex >> (16 - 8 * m)) & 255) - png.data[c + m]) * a;
          }
      }
    },
    line = (p, w, hex) => segs(p, false).forEach(([a, b]) => fill(A.ribbon([a, b], Math.max(w, 0.8 / k)), hex));
  fill(
    [
      [u0, v0],
      [u1, v0],
      [u1, v1],
      [u0, v1],
    ],
    0x5aa9e8,
  );
  fill(A.ISLAND, 0xa6d27c);
  const COL = {
    runway: 0x70798a,
    taxi: 0xa9adb3,
    apron: 0xd3d8dc,
    yard: 0xb9b2aa,
    gravel: 0x8fa4bf,
    road: 0x858585,
    shoulder: 0x93a08c,
  };
  for (const r of S.list) {
    fill(r.poly, COL[r.kind]);
    r.holes.forEach((h) => fill(h, 0xa6d27c));
  }
  fill(P0, 0xf0e2c0);
  for (const f of A.FOREIGN) line(f.pts, f.half, f.id === 'mono' ? 0x40a0c8 : f.id === 'A1' ? 0xe09040 : 0x606060);
  for (const [, p] of A.LANDSIDE) line(p, 4, 0x909090);
  for (const t of [...A.TAXI, ...A.EXITS]) line(t.pts, 1, 0xf2c33c);
  for (const t of A.CURVES) line(t.pts, 0.8, t.rw ? 0xffffff : 0xf2a03c);
  for (const b of A.SITES) fill(A.siteBox(b), 0x4a7fd6);
  for (const f of A.FENCES) line(f, 0.6, 0xc03030);
  for (const s of stands) for (const f of foot.get(s)) fill(f, s.fly ? 0xe5522f : 0xffffff);
  for (const h of A.HOLDS)
    fill(
      [
        [h.u - 12, h.v - 2],
        [h.u + 12, h.v - 2],
        [h.u + 12, h.v + 2],
        [h.u - 12, h.v + 2],
      ],
      0xff00ff,
    );
  for (const [u, v] of A.HELIPADS)
    fill(
      [
        [u - 9, v - 9],
        [u + 9, v - 9],
        [u + 9, v + 9],
        [u - 9, v + 9],
      ],
      0x30a060,
    );
  fs.writeFileSync(arg('png'), PNG.sync.write(png));
}
console.log(bad ? `\n${bad} problem(s)` : '\nall good');
process.exitCode = bad ? 1 : 0;
