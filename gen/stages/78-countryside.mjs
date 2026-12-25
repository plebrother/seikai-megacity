// Stage 78: farmland, forest and mountains beyond the city, power lines. Fields themselves are painted by src/layers/terrain.paint.js; this stage says where they are free and puts things on them.
// In: terrain.f32, zones.u8, net.skt, junctions.skt, buildings.skt, blocks.skt, rivers.json, extras rail / stations. Out, all drawn by src/layers/countryside.js:
//   extras country      one item per 250 m cell: m / t = free squares of flat fields / terraces (packMask), o = things [index in THINGS, dx, dz (cm from the corner of the cell), y (cm), yaw (mrad), scale %, seed]...
//   extras ctyworks     water of flooded fields, ponds, benches of quarries and cemeteries, ways and trails          extras powerlines  pieces of cable between pylons, poles, ropeway towers
//   extras clearings    { r, p: [[x, z]...] }: no trees within r of this line (for src/layers/vegetation.js)           field_marks.json   colours of the far map
//   country_sites.json  the plan of power lines, quarries, trails: a district run takes it from the last run of the whole city, so that a district looks as it does there
import { gather, rasters } from '../lib/country-data.mjs';
import * as Power from '../lib/country-power.mjs';
import { wild } from '../lib/country-wild.mjs';
import { parallel, sharedCopy } from '../lib/parallel.mjs';
import { ZONES as Z } from '../../core/constants.js';
import { THINGS, TI } from '../../src/layers/countryside-fields.js';
export async function run(ctx) {
  const D = gather(ctx);
  ctx.log('countryside: data', D.seg.length / 7, 'pieces of road, track, water', D.lots.length / 6, 'lots');
  let site = null;
  if (ctx.region && ctx.has('country_sites.json'))
    try {
      site = ctx.readJSON('country_sites.json');
    } catch {
      site = null;
    }
  if (!site) {
    const ras = rasters(D),
      { subs, jobs } = Power.routes(D, ras, ctx.log),
      res = jobs.length
        ? await parallel(new URL('../lib/country-power.mjs', import.meta.url), jobs, { shared: { H: D.H, ...ras } })
        : [];
    for (let k = 0; k < 3; k++) {
      const again = Power.clashes(jobs, res);
      if (!again.length) break;
      const r = await parallel(
        new URL('../lib/country-power.mjs', import.meta.url),
        again.slice(0, 1).map((q) => q.job),
        { shared: { H: D.H, ...ras } },
      );
      res[again[0].i] = r[0];
    }
    const pw = Power.assemble(res, subs, D, ras, ctx.log),
      taken = pw.things.map((t) => [t[1], t[2], t[0] === 'cty_substation' ? 42 : 9]);
    let w = { things: [], works: [], cables: [], clearings: [], marks: [] };
    try {
      w = wild(D, ras, taken, ctx.log);
    } catch (e) {
      ctx.log('WILD FAILED', e.stack);
    }
    const feet = pw.things
      .filter((t) => t[0] !== 'cty_pole')
      .map((t) => ({ x: t[1], z: t[2], r: t[0] === 'cty_substation' ? 40 : 8, p: [[t[1], t[2]]] }));
    site = {
      things: [...pw.things, ...w.things],
      works: w.works,
      cables: [...pw.cables, ...w.cables],
      clearings: [...w.clearings, ...feet],
      marks: w.marks,
      subs: Object.values(subs).map(({ id, zh, x, z, y, yaw }) => ({ id, zh, x, z, y, yaw })),
    };
    if (!ctx.region) ctx.writeJSON('country_sites.json', site);
  }
  const taken = sharedCopy(
      Float64Array.from(
        site.things.flatMap((t) => {
          const q = THINGS[TI[t[0]]];
          return [t[1], t[2], t[4], q[1] + 1, q[2] + 1];
        }),
      ),
    ),
    jobs = [];
  for (let tz = 0; tz < 96; tz++)
    for (let tx = 0; tx < 96; tx++) {
      const x = tx * 500 - 24000,
        z = tz * 500 - 24000;
      if (!ctx.inRegion(x, z, x + 500, z + 500)) continue;
      let farm = false;
      for (let j = 0; j < 25 && !farm; j++)
        for (let i = 0; i < 25; i++)
          if (D.zones[(tz * 25 + j) * 2400 + tx * 25 + i] === Z.FARM) {
            farm = true;
            break;
          }
      if (farm) jobs.push({ tx, tz });
    }
  const G = D.ground || {},
    out = jobs.length
      ? await parallel(new URL('../lib/country-land.mjs', import.meta.url), jobs, {
          shared: {
            H: D.H,
            zones: D.zones,
            seg: D.seg,
            segOff: D.segB.off,
            segIx: D.segB.ix,
            lots: D.lots,
            lotOff: D.lotB.off,
            lotIx: D.lotB.ix,
            taken,
            bi: G.bi,
            ro: G.ro,
            P: G.P,
            grOff: G.off,
            grIx: G.ix,
          },
        })
      : [];
  const cells = new Map(),
    works = [],
    marks = site.marks.slice(),
    n = new Array(THINGS.length).fill(0);
  for (const o of out) {
    if (!o) continue;
    for (const c of o.cells) cells.set(c.x + '_' + c.z, c);
    for (const w of o.works)
      if (w.k === 'mark') marks.push({ poly: w.poly, kind: w.kind, color: w.color });
      else works.push(w);
    for (const k in o.counts) n[k] += o.counts[k];
  }
  const inR = (q) => ctx.inRegion(q.x - 260, q.z - 260, q.x + 260, q.z + 260);
  for (const [id, x, z, y, yaw, s = 1, seed = 0] of site.things) {
    if (!ctx.inRegion(x, z)) continue;
    const cx = Math.floor(x / 250) * 250,
      cz = Math.floor(z / 250) * 250,
      k = `${cx + 125}_${cz + 125}`;
    let c = cells.get(k);
    if (!c) cells.set(k, (c = { x: cx + 125, z: cz + 125 }));
    (c.o ||= []).push(
      TI[id],
      Math.round((x - cx) * 100),
      Math.round((z - cz) * 100),
      Math.round(y * 100),
      Math.round(yaw * 1000),
      Math.round(s * 100),
      seed,
    );
    n[TI[id]]++;
  }
  works.push(...site.works.filter(inR));
  const cables = site.cables.filter(inR),
    C = [...cells.values()].sort((a, b) => a.z - b.z || a.x - b.x);
  // clearings go to every tile they touch (a tile knows only its own extras)
  const clearings = [];
  for (const c of site.clearings) {
    if (!inR(c)) continue;
    let x0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      z1 = -1e9;
    for (const [x, z] of c.p) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    const m = c.r + 12,
      t = (v) => Math.floor((v + 24000) / 500);
    for (let j = t(z0 - m); j <= t(z1 + m); j++)
      for (let i = t(x0 - m); i <= t(x1 + m); i++)
        if (i >= 0 && j >= 0 && i < 96 && j < 96)
          clearings.push({ x: i * 500 - 23750, z: j * 500 - 23750, r: c.r, p: c.p });
  }
  ctx.writeExtras('country', C);
  ctx.writeExtras('ctyworks', works);
  ctx.writeExtras('powerlines', cables);
  ctx.writeExtras('clearings', clearings);
  ctx.writeJSON('field_marks.json', groups(marks));
  ctx.log(
    `countryside: ${C.length} cells ${(JSON.stringify(C).length / 1e6).toFixed(1)} MB, ${works.length} works, ${cables.length} cables, ${marks.length} marks`,
  );
  ctx.log(
    THINGS.map((t, i) => (n[i] ? t[0].replace('cty_', '') + ' ' + n[i] : ''))
      .filter(Boolean)
      .join(', '),
  );
}
/** Greenhouses and solar panels count for the far map where at least one hectare of them stands together. */
function groups(marks) {
  const M = marks.map((m) => {
    let A = 0,
      x = 0,
      z = 0;
    m.poly.forEach((p, i) => {
      const q = m.poly[(i + 1) % m.poly.length];
      A += p[0] * q[1] - q[0] * p[1];
      x += p[0] / m.poly.length;
      z += p[1] / m.poly.length;
    });
    return { m, A: Math.abs(A) / 2, x, z };
  });
  return M.filter(
    (a) =>
      (a.m.kind !== 'greenhouse' && a.m.kind !== 'solar') ||
      M.reduce(
        (s, b) => s + (b.m.kind === a.m.kind && Math.abs(a.x - b.x) < 170 && Math.abs(a.z - b.z) < 170 ? b.A : 0),
        0,
      ) >= 1e4,
  ).map((a) => a.m);
}
