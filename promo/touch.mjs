// Ways out of a street and into it that miss lanterns, wires, awnings and trees as well: node promo/touch.mjs <flight> [<flight> ...] -> promo/tmp/touch_<flight>.json
// First the settings that miss all buildings (as in tune.mjs), then for the best of them the depth of the drawn picture, 15 pictures a second, in the first and the last second of the flight.
import fs from 'node:fs';
import { make } from './film.mjs';
import { lab, mini, rough, track, FPS } from './flightlab.mjs';
const tuned = JSON.parse(fs.readFileSync('promo/flights.json', 'utf8')),
  t0 = Date.now(),
  { close, test, near } = await lab({ w: 480, h: 270 });
const poses = (m, a, z) => {
  const L = [];
  for (let i = Math.round(a); i <= z; i += 4)
    L.push(Object.fromEntries(['x', 'y', 'z', 'yaw', 'pitch', 'fov'].map((k) => [k, +m.b[k][i].toFixed(2)])));
  return L;
};
try {
  for (const name of process.argv.slice(2)) {
    const f0 = make(tuned),
      names = Object.keys(f0.flights),
      before = names[names.indexOf(name) - 1],
      keep = tuned[before] || {},
      base = tuned[name] || {},
      q0 = f0.flights[name],
      room = q0.room,
      b0 = q0.build(base),
      air0 = b0.o.air,
      T = b0.T;
    const score = async (list, part) => {
      const M = list.map((c) => mini(c.q, c.s)),
        hits = await test(M.map((m) => (part ? track(m, 0.5, 1) : track(m, 0, 0.5)))),
        L = list
          .map((c, i) => ({ ...c, m: M[i], n: hits[i].n, r: rough(M[i]) }))
          .filter((c) => c.n === 0)
          .sort((x, y) => x.c - y.c)
          .slice(0, 9);
      if (!L.length) return [{ ...list[0], n: 99, share: 9, c: 99 }];
      for (const c of L) {
        const a = part ? c.m.i1 - 1.25 * FPS : c.m.i0,
          z = part ? c.m.i1 : c.m.i0 + 1.3 * FPS,
          v = await near(poses(c.m, a, z));
        c.share = Math.max(...v);
        c.sum = v.reduce((x, y) => x + Math.max(0, y - 0.03), 0);
        c.c += c.sum * 30 + c.share * 10;
        if (c.share < 0.025) break;
      }
      return L.filter((c) => c.share != null).sort((x, y) => x.c - y.c);
    };
    const out = [],
      into = [];
    for (const cut of room && f0.flights[before].room ? [0, 8, 16, 28, -8, -16] : [0]) {
      const q = cut ? make({ ...tuned, [before]: { ...keep, cut: (keep.cut || 0) + cut } }).flights[name] : q0;
      for (const fwd of b0.o.v0 ? [b0.o.fwd, 1.15, 1.35, 1.7, 2.2] : [0])
        for (const refA of [b0.o.refA ?? 400, 200, 100, 60])
          out.push({
            q,
            cut,
            s: { ...base, T, fwd, refA },
            c: Math.abs(cut) / 8 + (refA < 100 ? 1 : 0) + Math.abs(fwd - 1.7) * 0.6,
          });
    }
    for (const shift of (room ? [0, 6, -6, 12, -12, 18] : [0])
      .map((d) => (base.shift || 0) + d)
      .filter((v) => !room || (v >= room[0] && v <= room[1])))
      for (const refB of [b0.o.refB, 230, 130, 90, 60])
        for (const air of [air0, -46, -56, -66, -74])
          into.push({
            q: q0,
            s: { ...base, T, shift, refB, air },
            c: Math.abs(shift - (base.shift || 0)) / 8 + (refB < 80 ? 1 : 0) + Math.abs(air + 50) / 12,
          });
    const a = (await score(out, 0))[0],
      b = (await score(into, 1))[0],
      s = { ...b.s, fwd: a.s.fwd, refA: a.s.refA },
      qf = a.cut ? make({ ...tuned, [before]: { ...keep, cut: (keep.cut || 0) + a.cut } }).flights[name] : q0,
      m = mini(qf, s),
      all = (await test([track(m, 0, 1)]))[0],
      r = rough(m);
    console.log(
      `${name}: way out ${(a.share * 100).toFixed(0)} %, way in ${(b.share * 100).toFixed(0)} % of the picture closer than 1.5 m, ${all.n} hits, cut ${a.cut}, ${JSON.stringify(s)} spin ${r.spin.toFixed(0)} tilt ${r.tilt.toFixed(0)}`,
    );
    fs.writeFileSync(
      `promo/tmp/touch_${name}.json`,
      JSON.stringify({ [name]: s, ...(a.cut ? { [before]: { ...keep, cut: (keep.cut || 0) + a.cut } } : {}) }),
    );
  }
} finally {
  await close();
}
console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s`);
process.exit(0);
