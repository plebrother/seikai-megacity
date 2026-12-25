// Gives houses a new seed (another variant of the same type on the same lot) where the check of all tiles found faces that share a plane inside a house or between two lots.
//   node verify/tiles-all.mjs --data public/data_new --out build/lint --lods 0        first the check, which names the lots
//   node tools/unflicker.mjs --build build/_new --data public/data_new --lint build/lint/lod0.jsonl[,more.jsonl] [--threads 10] [--apply 1]
//   node gen/run.mjs --only 90 --build build/_new --data public/data_new                  then bake again (tiles and far city)
// A seed is taken when the house and all its neighbours have no such faces at lods 0, 1 and 2. A house that shares a plane with something else (wall, bridge, pier) moves by some centimetres until the
// whole cell is free of it. Without --apply nothing is written. The former file stays as buildings.before.skt.
import fs from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
if (!isMainThread) {
  const { parseTile, tileView, buildArchetype, buildCell } = await import('../src/engine/build.js'),
    { loadLayers } = await import('../src/engine/build.js'),
    { loadRegistry } = await import('../src/buildings/index.js'),
    { MeshBuilder } = await import('../core/meshbuilder.js'),
    { coplanar } = await import('../core/lint.js'),
    { data } = workerData,
    reg = await loadRegistry(),
    world = JSON.parse(fs.readFileSync(data + '/world.json', 'utf8')),
    io = { inst() {}, block() {}, walk() {} };
  /** Pairs of faces in one plane when these lots are drawn together. */
  const pairs = (L, lod, ox, oz) => {
    const mb = new MeshBuilder(1 << 16);
    mb.translate(-ox, 0, -oz);
    mb.io = lod < 2 ? io : null;
    for (const b of L) {
      const a = reg.byId.get(b.arch);
      if (!a) continue;
      mb.push().translate(b.x, b.y, b.z).rotateY(b.yaw);
      try {
        buildArchetype(a, b, mb, lod);
      } finally {
        mb.pop();
      }
    }
    const m = mb.finish();
    return m ? coplanar(m, { minArea: 0.02 }).pairs : 0;
  };
  const next = (a, b) => {
    const r = Math.hypot(a.w, a.d) / 2 + Math.hypot(b.w, b.d) / 2 + 2.5;
    return (a.x - b.x) ** 2 + (a.z - b.z) ** 2 < r * r;
  };
  const { layers } = await loadLayers(),
    all = (t, q) => {
      const r = buildCell(tileView(t, 0, q, world.archetypes), layers, reg);
      let n = 0;
      for (const [b, m] of Object.entries(r.meshes)) if (b !== 'glow') n += coplanar(m, { minArea: 0.02 }).pairs;
      return n;
    };
  /** A lot that shares a plane with something that is no house: moved along the normal of that plane until its cell has fewer pairs. */
  const shift = (k, want) => {
    const t = parseTile(fs.readFileSync(`${data}/tiles/${k}.skt`)),
      F = t.A.b_f32,
      U = t.A.b_u32,
      out = [];
    for (const [arch, x, z, n] of want) {
      let i = -1,
        bd = 1.5;
      for (let j = 0; j < U.length / 3; j++) {
        const d = Math.hypot(F[j * 9] - x, F[j * 9 + 2] - z);
        if (world.archetypes[U[j * 3]] === arch && d < bd) {
          bd = d;
          i = j;
        }
      }
      if (i < 0) {
        out.push({ k, arch, x, z, no: 1 });
        continue;
      }
      const o = i * 9,
        p = [F[o], F[o + 1], F[o + 2]],
        q = (p[0] - t.ox >= 250 ? 1 : 0) + (p[2] - t.oz >= 250 ? 2 : 0),
        was = all(t, q),
        l = Math.hypot(...n) || 1;
      let best = null;
      if (!was) {
        out.push({ k, arch, x: p[0], z: p[2], clean: 1 });
        continue;
      }
      for (const s of [0.026, -0.026, 0.04, -0.04, 0.055, -0.055, 0.07, -0.07]) {
        for (let d = 0; d < 3; d++) F[o + d] = p[d] + (n[d] / l) * s;
        const c = all(t, q);
        if (c < (best ? best.c : was)) best = { c, s, to: [F[o], F[o + 1], F[o + 2]] };
        if (!c) break;
      }
      const to = best ? best.to : p;
      for (let d = 0; d < 3; d++) F[o + d] = to[d];
      out.push({ k, arch, x: p[0], z: p[2], old: U[i * 3 + 1], move: best?.to, was, now: best?.c });
    }
    return out;
  };
  parentPort.on('message', ({ k, want, push }) => {
    if (push) {
      parentPort.postMessage(shift(k, push));
      return;
    }
    const out = [],
      t = parseTile(fs.readFileSync(`${data}/tiles/${k}.skt`)),
      B = tileView(t, 0, -1, world.archetypes).buildings;
    for (const [arch, x, z] of want) {
      const b = B.filter((q) => q.arch === arch).reduce(
        (p, q) => (Math.hypot(q.x - x, q.z - z) < (p ? Math.hypot(p.x - x, p.z - z) : 1.5) ? q : p),
        null,
      );
      if (!b) {
        out.push({ k, arch, x, z, no: 1 });
        continue;
      }
      const N = B.filter((q) => q !== b && next(q, b)),
        base = [0, 1, 2].map((lod) => pairs(N, lod, t.ox, t.oz)),
        old = b.seed,
        was = [0, 1, 2].map((lod) => pairs([b, ...N], lod, t.ox, t.oz) - base[lod]);
      let best = null;
      if (was.every((v) => v <= 0)) {
        out.push({ k, arch, x: b.x, z: b.z, clean: 1 });
        continue;
      }
      for (let i = 1; i <= 60 && !best; i++) {
        b.seed = ((old & 0xfffff000) | ((old + i * 977) & 0xfff)) >>> 0;
        if (
          pairs([b, ...N], 0, t.ox, t.oz) <= base[0] &&
          pairs([b, ...N], 1, t.ox, t.oz) <= base[1] &&
          pairs([b, ...N], 2, t.ox, t.oz) <= base[2]
        )
          best = b.seed;
      }
      if (!best) b.seed = old;
      out.push({ k, arch, x: b.x, z: b.z, w: b.w, d: b.d, old, seed: best, was });
    }
    parentPort.postMessage(out);
  });
  parentPort.postMessage(null);
} else {
  const arg = (k, d) => {
      const i = process.argv.indexOf('--' + k);
      return i > 0 ? process.argv[i + 1] : d;
    },
    build = arg('build', 'build'),
    data = arg('data', 'public/data'),
    { decodePack, encodePack } = await import('../core/pack.js'),
    T = new Map(),
    X = new Map(),
    t0 = Date.now();
  for (const f of arg('lint', 'build/lint/lod0.jsonl').split(','))
    for (const l of fs.readFileSync(f, 'utf8').split('\n')) {
      if (!l.endsWith('}')) continue;
      const o = JSON.parse(l);
      for (const w of o.worst || []) {
        const L = [w.wa, w.wb]
          .map((s) => /^(\w+)@(-?\d+),(-?\d+) /.exec(s || ''))
          .filter(Boolean)
          .map((m) => [m[1], +m[2], +m[3]]);
        if (!L.length) continue;
        if (L.length < 2 && /\d+:\d+/.test(w.wa || '') && /\d+:\d+/.test(w.wb || '')) {
          const m = X.get(o.k) || X.set(o.k, new Map()).get(o.k);
          if (!m.has(L[0].join())) m.set(L[0].join(), [...L[0], w.n]);
          continue;
        }
        const m = T.get(o.k) || T.set(o.k, new Map()).get(o.k);
        m.set(L[0].join(), L[0]);
      }
    }
  const jobs = [
      ...[...X].map(([k, m]) => ({ k, push: [...m.values()] })),
      ...[...T].map(([k, m]) => ({ k, want: [...m.values()] })),
    ],
    res = [];
  console.log(
    `${[...T.values()].reduce((s, m) => s + m.size, 0)} lots with flicker of their own or between two lots, ${[...X.values()].reduce((s, m) => s + m.size, 0)} that touch something else, in ${new Set([...T.keys(), ...X.keys()]).size} tiles`,
  );
  await new Promise((ok) => {
    let n = 0,
      live = Math.min(+arg('threads', 10), jobs.length);
    if (!live) return ok();
    for (let i = live; i > 0; i--) {
      const w = new Worker(fileURLToPath(import.meta.url), {
        workerData: { data },
        resourceLimits: { maxOldGenerationSizeMb: 3000 },
      });
      w.on('error', (e) => {
        console.error('worker', e.message);
        if (!--live) ok();
      });
      w.on('message', (r) => {
        if (r) res.push(...r);
        if (n < jobs.length) w.postMessage(jobs[n++]);
        else
          w.terminate().then(() => {
            if (!--live) ok();
          });
      });
    }
  });
  const good = res.filter((r) => r.seed || r.move),
    none = res.filter((r) => !r.seed && !r.move && !r.clean && !r.no);
  console.log(
    `moved: ${res.filter((r) => r.move).length}, of these with something left in their cell: ${res.filter((r) => r.move && r.now).length}`,
  );
  console.log(
    `${good.length} lots get a new seed, ${res.filter((r) => r.clean).length} are clean by themselves, ${none.length} find none, ${res.filter((r) => r.no).length} not found, ${((Date.now() - t0) / 1000).toFixed(0)} s`,
  );
  const by = {};
  for (const r of none) (by[r.arch] ||= []).push(`${r.x.toFixed(1)},${r.z.toFixed(1)}`);
  for (const [a, l] of Object.entries(by)
    .sort((p, q) => q[1].length - p[1].length)
    .slice(0, 20))
    console.log(`  no clean seed: ${a} ${l.length} x, first at ${l[0]}`);
  if (arg('apply') && good.length) {
    const f = `${build}/buildings.skt`,
      P = decodePack(fs.readFileSync(f)),
      F = P.arrays.b_f32,
      U = P.arrays.b_u32,
      M = new Map(good.map((r) => [`${Math.fround(r.x)},${Math.fround(r.z)}`, r]));
    let n = 0;
    for (let i = 0; i < U.length / 3; i++) {
      const r = M.get(`${F[i * 9]},${F[i * 9 + 2]}`);
      if (r && U[i * 3 + 1] === r.old) {
        if (r.seed) U[i * 3 + 1] = r.seed;
        else for (let d = 0; d < 3; d++) F[i * 9 + d] = r.move[d];
        n++;
      }
    }
    fs.copyFileSync(f, `${build}/buildings.before.skt`);
    fs.writeFileSync(f, encodePack(P));
    fs.writeFileSync(`${build}/unflicker.json`, JSON.stringify(res));
    console.log(
      `written: ${n} lots in ${f}; bake again now: node gen/run.mjs --only 90 --build ${build} --data ${data}`,
    );
  }
}
