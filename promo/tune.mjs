// Looks for flights that touch nothing: node promo/tune.mjs [name,name,...|all] -> promo/flights.json
// Second form: node promo/tune.mjs --deep <name> <out.json>: also other lengths of the run before it, other times and less smoothing.
// Every flight is tried with several hundred settings (how steeply it leaves and arrives, how high, where the run through the street begins), smoothed as in the film, and tested against the buildings and the ground of the program.
import fs from 'node:fs';
import { make } from './film.mjs';
import { lab, mini, rough, track } from './flightlab.mjs';
const deep = process.argv[2] === '--deep',
  OUT = 'promo/flights.json',
  want = process.argv[deep ? 3 : 2] || 'all',
  tuned = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {},
  t00 = Date.now();
const { close, test } = await lab();
if (deep)
  try {
    const f0 = make(tuned),
      before = Object.keys(f0.flights)[Object.keys(f0.flights).indexOf(want) - 1],
      room = f0.flights[before].room,
      keep = tuned[before] || {},
      all = [];
    for (const cut of room ? [0, -10, 10, -20, 20, 32] : [0]) {
      if (room && (keep.shift || 0) + cut > room[1]) continue;
      const q = make({ ...tuned, [before]: { ...keep, cut } }).flights[want],
        b0 = q.build({}),
        air0 = b0.o.air ?? -46,
        L = [],
        shifts = q.room ? [0, 15, 30, 45, 60, 75, -12].filter((v) => v >= q.room[0] && v <= q.room[1]) : [0];
      for (const T of [b0.T, b0.T + 0.4])
        for (const air of [air0, air0 - 10, air0 - 20]) {
          const la = [],
            ld = [];
          for (const fwd of b0.o.v0 ? [1.15, 1.35, 1.7, 2.2] : [0])
            for (const refA of [300, 130, 70]) la.push({ T, air, fwd, refA, soft: 0.22 });
          for (const shift of shifts)
            for (const refB of [230, 130, 75])
              for (const down of [0.4, 0.58]) ld.push({ T, air, shift, refB, down, soft: 0.22 });
          const ra = await test(la.map((s) => track(mini(q, s), 0, 0.5))),
            rd = await test(ld.map((s) => track(mini(q, s), 0.5, 1))),
            top = (l, r) =>
              l
                .map((s, i) => ({
                  s,
                  c: r[i].n * 10 + (s.refA < 100 ? 1 : 0) + (s.refB < 100 ? 1 : 0) + Math.abs(s.shift || 0) / 40,
                }))
                .sort((x, y) => x.c - y.c)
                .slice(0, 4);
          for (const x of top(la, ra)) for (const y of top(ld, rd)) L.push({ ...x.s, ...y.s });
        }
      const M = L.map((s) => mini(q, s)),
        rc = await test(M.map((m) => track(m, 0, 1)));
      L.forEach((s, i) => {
        const r = rough(M[i]);
        all.push({
          s,
          cut,
          n: rc[i].n,
          at: rc[i].at,
          r,
          c:
            rc[i].n * 8 +
            (air0 - s.air) / 10 +
            Math.abs(cut) / 20 +
            (s.T - b0.T) * 2 +
            Math.max(0, r.spin - 70) * 0.15 +
            Math.max(0, r.tilt - 55) * 0.12,
        });
      });
    }
    all.sort((x, y) => x.c - y.c);
    const e = all[0];
    console.log(
      `${want}: ${e.n} hits, cut ${before} ${e.cut}, ${JSON.stringify(e.s)} spin ${e.r.spin.toFixed(0)} tilt ${e.r.tilt.toFixed(0)} ${e.n ? JSON.stringify(e.at) : ''}`,
    );
    fs.writeFileSync(process.argv[4], JSON.stringify({ [want]: e.s, [before]: { ...keep, cut: e.cut } }));
  } finally {
    await close();
  }
else
  try {
    for (const name of Object.keys(make(tuned).flights)) {
      if (name === 'dive') continue; // through the ground, on purpose
      if (want !== 'all' && !want.split(',').includes(name)) continue;
      let q = make(tuned).flights[name];
      const now = tuned[name] || {},
        base = (await test([track(mini(q, now), 0, 1)]))[0];
      if (!base.n) {
        const r = rough(mini(q, now));
        console.log(`${name}: free (spin ${r.spin.toFixed(0)}, tilt ${r.tilt.toFixed(0)})`);
        continue;
      }
      const o = q.build({}).o,
        air0 = o.air ?? -46,
        moving = !!o.v0,
        L = [],
        A = [],
        hold = now.T ? { T: now.T } : {};
      const airs = [air0, air0 - 9, air0 - 18, air0 - 27].filter((v) => v > -84),
        shifts = q.room
          ? [0, 10, 20, 30, 40, 50, 60, 75, -10, -20].filter((v) => v >= q.room[0] && v <= q.room[1])
          : [0];
      for (const air of airs) {
        for (const fwd of moving ? [2, 1.35, 1.6, 2.6] : [o.fwd ?? 0])
          for (const refA of [o.refA ?? 400, 200, 110, 60])
            for (const nearA of [150, 260, 420]) L.push({ air, fwd, refA, nearA });
        for (const shift of shifts)
          for (const refB of [o.refB ?? 400, 130, 90, 60])
            for (const nearB of [150, 260, 420]) A.push({ air, shift, refB, nearB });
      }
      const rl = await test(L.map((s) => track(mini(q, { ...hold, ...s }), 0, 0.5))),
        ra = await test(A.map((s) => track(mini(q, { ...hold, ...s }), 0.5, 1)));
      const taste = (s) =>
          ((air0 - s.air) / 9) * 1.2 +
          Math.abs((s.fwd ?? 2) - 2) * 0.8 +
          ((s.nearA ?? 150) - 150) / 150 +
          ((s.nearB ?? 150) - 150) / 150 +
          Math.abs(s.shift ?? 0) / 40 +
          (s.refA < 100 ? 1.2 : s.refA < 180 ? 0.4 : 0) +
          (s.refB < 80 ? 1.4 : s.refB < 100 ? 0.6 : 0),
        C = [];
      for (const air of airs) {
        const best = (list, res) =>
          list
            .map((s, i) => ({ s, c: res[i].n * 6 + taste(s) }))
            .filter((v) => v.s.air === air)
            .sort((a, b) => a.c - b.c)
            .slice(0, 5);
        for (const l of best(L, rl)) for (const a of best(A, ra)) C.push({ ...hold, ...l.s, ...a.s });
      }
      const M = C.map((s) => mini(q, s)),
        rc = await test(M.map((m) => track(m, 0, 1))),
        end = C.map((s, i) => {
          const r = rough(M[i]);
          return {
            s,
            n: rc[i].n,
            at: rc[i].at,
            r,
            c: rc[i].n * 8 + taste(s) + Math.max(0, r.spin - 70) * 0.15 + Math.max(0, r.tilt - 60) * 0.12,
          };
        }).sort((a, b) => a.c - b.c)[0];
      tuned[name] = end.s;
      console.log(
        `${name}: ${base.n} -> ${end.n} hits, ${JSON.stringify(end.s)} spin ${end.r.spin.toFixed(0)} tilt ${end.r.tilt.toFixed(0)} ${end.n ? JSON.stringify(end.at) : ''}`,
      );
      fs.writeFileSync(OUT, JSON.stringify(tuned, null, 1));
    }
  } finally {
    await close();
  }
console.log(`${((Date.now() - t00) / 1000).toFixed(0)} s`);
process.exit(0);
