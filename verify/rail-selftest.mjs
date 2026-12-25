// Do the railway checks find faults?   node --max-old-space-size=12000 verify/rail-selftest.mjs [--build build] [--data public/data] [--only rail,stations,timetable]
// Every check runs on the untouched artifacts and again on a copy in memory with planted faults; each planted fault has to appear among the new failures. Nothing is written.
import fs from 'node:fs';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  build = arg('build', 'build'),
  data = arg('data', 'public/data'),
  only = arg('only', 'rail,stations,timetable').split(','),
  cache = {},
  ref = (k) => (cache[k] ||= JSON.parse(fs.readFileSync(`docs/reference/${k}.json`, 'utf8')));
const line = (r, id) => r.lines.find((l) => l.id === id),
  mid = (l, st) => {
    for (let i = 40; i < l.pts.length - 6; i++)
      if (
        [0, 1, 2, 3].every((k) => l.st[i + k] === st) &&
        !l.stations.some((s) => Math.hypot(s.x - l.pts[i][0], s.z - l.pts[i][2]) < 400)
      )
        return i;
    throw new Error(`no place to plant a fault in ${l.id}`);
  };
const P = {
  rail: {
    expect: [
      ['kink of 6 m in an open line', /radius/],
      ['step of 3 m in the height', /grade|vertical/],
      ['gap of 100 m', /gap|spacing of the points/],
      ['road laid 1 m over the rails at a level crossing', /not at rail height/],
    ],
    patch: {
      rail(r) {
        const a = line(r, 'joban'),
          i = mid(a, 'V');
        a.pts[i][0] += 6;
        const b = line(r, 'keio'),
          j = mid(b, 'V');
        b.pts[j][1] += 3;
        const c = line(r, 'tobu'),
          k = mid(c, 'V');
        c.pts.splice(k, 3);
        c.st = c.st.slice(0, k) + c.st.slice(k + 3);
      },
      net(g) {
        const e = g.edges.find((q) => !q.dead && q.x?.lc && q.st === 'G' && q.cls > 3);
        for (const p of e.pts) p[1] += 1;
      },
    },
  },
  stations: {
    expect: [
      ['platform 100 m long on a line with ten cars', /platform shorter than the train|platform length/],
      ['metro station raised to the street', /metro station reaches the street|platform depth/],
      ['station moved 700 m away from its transfer', /transfer too long|station beside its line/],
      ['metro tunnel raised 12 m below a river', /too close below a river/],
    ],
    patch: {
      rail(r) {
        line(r, 'chuo').stations.filter((s) => s.name)[5].len = 100;
        const m = line(r, 'm4'),
          s = m.stations.filter((q) => q.name)[6];
        s.y += 14;
        const t = line(r, 'm6');
        for (const p of t.pts) p[1] += 12;
        const q = line(r, 'soto').stations.filter((o) => o.name && o.transfers?.length)[2];
        q.x += 700;
      },
    },
  },
  timetable: {
    expect: [
      ['train of the loop 170 s late', /closer than the braking distance: loop/],
      ['train of m3 as late as the headway', /run through each other: m3/],
      ['station moved 60 m along the line, the trains stop at the old place', /reaches beyond the platform/],
    ],
    patch: {
      plant: [
        { train: 'loop:A3', late: 170 },
        { train: 'm3:4', late: 212 },
        { train: 'm6:2', shift: 60 },
      ],
    },
  },
};
let bad = 0;
for (const n of only) {
  const { check } = await import(`./checks/${n}.mjs`),
    a = await check({ build, data, ref, log() {} }),
    b = await check({ build, data, ref, log() {}, patch: P[n].patch }),
    old = new Set(a.failures.map((f) => f.what + f.at));
  const fresh = b.failures.filter((f) => !old.has(f.what + f.at));
  console.log(
    `${n}: ${a.failures.length} failures before, ${b.failures.length} with ${P[n].expect.length} planted faults`,
  );
  for (const [what, re] of P[n].expect) {
    const f = fresh.find((q) => re.test(q.what));
    if (!f) bad++;
    console.log(
      `  ${f ? 'found ' : 'MISSED'} ${what}${f ? ` -> ${f.what} at ${f.at} value ${f.value} limit ${f.limit}` : ''}`,
    );
  }
}
console.log(bad ? `${bad} planted faults missed` : 'all planted faults found');
process.exit(bad ? 1 : 0);
