// Checks the finished walkways of stage 70 with numbers, against the streets, junctions, lots, tracks and viaducts they stand between.
//   node verify/skywalks-test.mjs [--build build/dev/x] [--base build] [--only 西京] [--data public/dev/x: also what other layers put into the walkways]
import { makeCtx } from '../gen/lib/ctx.mjs';
import { load } from '../gen/stages/70-skywalks.mjs';
import { Env, onSeg } from '../gen/lib/skywalk-env.mjs';
import { inPoly, convexOverlap, lotCorners } from '../core/geo.js';
import { ROADS as R } from '../core/constants.js';
import { Way } from '../src/layers/skywalks-deck.js';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  build = arg('build', 'build'),
  ctx = makeCtx({ build, base: arg('base', 'build') }),
  L = load(ctx),
  items = ctx.readJSON('extras_skywalks.json'),
  doors = ctx.readJSON('extras_skydoors.json').filter((d) => !d.far),
  nets = ctx.readJSON('skywalks.json').nets,
  only = arg('only');
const { min, max, abs, hypot, ceil, round, atan2 } = Math,
  DECK = 0.8;
let failed = 0,
  S = L.shared;
S = { ...S };
for (const [N, net] of nets.entries()) {
  if (only && net.name !== only) continue;
  const I = items.filter((i) => i.N === N);
  if (!I.length) continue;
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  for (const i of I)
    for (const p of i.p) {
      x0 = min(x0, p[0]);
      x1 = max(x1, p[0]);
      z0 = min(z0, p[2]);
      z1 = max(z1, p[2]);
    }
  const env = new Env(L.cutout(x0 - 180, z0 - 180, x1 + 180, z1 + 180), S),
    bad = [],
    no = (what, it, v) => bad.push(`${what} ${v} (${it.k} at ${round(it.x)},${round(it.z)})`),
    num = {};
  const low = (k, v) => {
      num[k] = min(num[k] ?? 1e9, v);
    },
    high = (k, v) => {
      num[k] = max(num[k] ?? -1e9, v);
    };
  if (net.hill) {
    let gap = 0;
    for (const it of I) {
      const [a, b] = it.p,
        l = hypot(b[0] - a[0], b[2] - a[2]),
        W = new Way(it.p),
        r = { x: (a[0] + b[0]) / 2, z: (a[2] + b[2]) / 2, yaw: atan2(b[0] - a[0], b[2] - a[2]), w: it.w, d: l };
      high('slope of a belt', (b[1] - a[1]) / (l - 2.3));
      low('unit length', l);
      high('unit length max', l);
      if (env.lotAt(r, -0.05)) no('unit in a building', it, '');
      for (let s = 0; s <= l; s += 2)
        for (const d of [-it.w / 2, it.w / 2]) {
          const p = W.pt(s, d),
            n = env.at(p[0], p[2]).filter((q) => q.d < q.e.w / 2 - 0.02);
          if (n.some((q) => q.e.cls !== R.STAIR && q.e.cls !== R.PEDESTRIAN && !q.e.x?.esc))
            no('unit on a carriageway', it, n[0].e.cls);
          const g = env.ground(p[0], p[2]);
          if (n.length) {
            gap = max(gap, p[1] - g);
            low('belt above the stairs', p[1] - g);
          }
        }
    }
    num['belt highest above the stairs'] = gap;
    report(net, I, num, bad, `${I.length} units, ${net.len} m of way, ${net.rise} m up`);
    continue;
  }
  const rects = [];
  let cols = 0,
    walks = 0;
  const under = (it, W, w) => {
    for (let s = 0, n = ceil(W.L / 1.5); s <= n; s++)
      for (const d of [-w / 2, 0, w / 2]) {
        const [x, y, z] = W.pt((W.L * s) / n, d);
        road(it, x, y, z);
        if (env.hitsDeck(x, z, y, 0.2, it.k === 'l' && it.dr?.k === 'hall' ? -9 : 3.1)) {
          if (it.dr?.k === 'hall' || (it.hl !== undefined && (W.L * s) / n < it.hl + 5.6)) continue;
          no('meets an elevated road or viaduct', it, '');
          return;
        }
      }
  };
  const road = (it, x, y, z) => {
    for (const q of env.at(x, z, 0)) {
      const c = y - DECK - q.y;
      if (q.d < q.e.w / 2 && q.e.cls !== R.STAIR && q.e.cls !== R.PEDESTRIAN) {
        low('clear height over streets', c);
        if (c < 5.45)
          no(
            'too low over a street',
            it,
            c.toFixed(2) +
              ' at ' +
              x.toFixed(1) +
              ',' +
              z.toFixed(1) +
              ' road ' +
              q.y.toFixed(2) +
              ' d ' +
              q.d.toFixed(2) +
              ' w ' +
              q.e.w +
              ' c ' +
              q.e.cls,
          );
      } else {
        low('clear height over sidewalks', c);
        if (c < 3.4) no('too low over a sidewalk', it, c.toFixed(2));
      }
    }
    env.rails.query(x, z, x, z, (q) => {
      const [d, t] = onSeg(q.a, q.b, x, z);
      if (d > q.hw) return;
      const c = y - DECK - (q.a[1] + (q.b[1] - q.a[1]) * t);
      low('clear height over rails', c);
      if (c < 6.4) no('too low over rails', it, c.toFixed(2));
    });
  };
  const column = (it, x, z, g, med) => {
    cols++;
    const y = env.ground(x, z);
    if (abs(y - g) > 0.3) no('column foot off the ground', it, (g - y).toFixed(2));
    for (const q of env.at(x, z, 1)) {
      const c = q.d - q.e.w / 2;
      if (med === 1 && q.d < q.e.med / 2 - 0.5) continue;
      if (q.e.sw !== 0) low('column to the carriageway', c - 0.3);
      if (c < 0.7) no('column on a carriageway', it, c.toFixed(2));
    }
    env.polys.query(x, z, x, z, (n) => {
      if (inPoly(n.poly, x, z)) no('column in a junction', it, '');
    });
    if (med !== 1 && env.landing(x, z, 0.2)) no('column at a crossing', it, '');
    const l = env.lotAt({ x, z, yaw: 0, w: 0.6, d: 0.6 }, 0.3);
    if (l) no('column at a building', it, l.id);
    env.rails.query(x, z, x, z, (q) => {
      if (onSeg(q.a, q.b, x, z)[0] < q.hw + 0.3) no('column on a track', it, '');
    });
  };
  const free = (it, a, b, w, own, m = 0.6) => {
    const r = Env.rect([a[0], a[2]], [b[0], b[2]], w),
      l = env.lotAt(r, m, own);
    if (l) no('closer than ' + m + ' m to building', it, l.id);
    rects.push({ it, y: (a[1] + b[1]) / 2, p: lotCorners(r.x, r.z, r.yaw, r.w - 0.1, max(0.1, r.d - 0.1)) });
  };
  for (const it of I) {
    if (it.k === 'l' || it.k === 't') {
      const W = new Way(it.p, it.va, it.vb),
        own =
          it.k === 't'
            ? doors.filter((d) => it.p.some((p) => hypot(p[0] - d.x, p[2] - d.z) < 0.3)).map((d) => d.lot)
            : it.dr
              ? doors
                  .filter((d) => hypot(it.p[it.p.length - 1][0] - d.x, it.p[it.p.length - 1][2] - d.z) < 0.3)
                  .map((d) => d.lot)
              : null;
      under(it, W, it.w);
      walks += W.L;
      for (let i = 1; i < it.p.length; i++) {
        const a = it.p[i - 1],
          b = it.p[i],
          l = hypot(b[0] - a[0], b[2] - a[2]);
        free(it, a, b, it.w, own, it.k === 't' || it.dr ? 0.2 : 0.6);
        const g = abs(b[1] - a[1]) / l;
        if (g > 0.0005) {
          if (g < 0.2) {
            high('steepest ramp 1 : ', 0);
            num['steepest ramp 1 : '] = min(num.ramp ?? 1e9, 1 / g);
            num.ramp = min(num.ramp ?? 1e9, 1 / g);
            if (g > 1 / 11.9) no('ramp too steep', it, (1 / g).toFixed(1));
          } else {
            high('steepest steps', g);
            if (g > 0.56) no('steps too steep', it, g.toFixed(2));
          }
        }
      }
      for (const c of it.c || []) {
        const q = W.square(c[0]);
        column(it, q.x + q.nx * c[1], q.z + q.nz * c[1], c[2], c[3]);
      }
      if (it.k === 'l')
        for (const [e, p] of [
          [it.e[0], it.p[0]],
          [it.e[1], it.p[it.p.length - 1]],
        ]) {
          const near =
            I.some(
              (o) =>
                o !== it &&
                (e === 'h'
                  ? o.k === 'h' && abs(o.y - p[1]) < 0.02 && edgeD(o.q, p[0], p[2]) < 0.03
                  : e === 's'
                    ? o.k === 'l' && o.t !== 2 && wayD(o, p) < 0.06
                    : e === 'c'
                      ? o.k === 'l' &&
                        (hypot(o.p[0][0] - p[0], o.p[0][1] - p[1], o.p[0][2] - p[2]) < 0.02 ||
                          hypot(
                            o.p[o.p.length - 1][0] - p[0],
                            o.p[o.p.length - 1][1] - p[1],
                            o.p[o.p.length - 1][2] - p[2],
                          ) < 0.02)
                      : false),
            ) ||
            (e === 'd' && !!own?.length);
          if (!near) no('end that joins nothing', it, e);
        }
    } else if (it.k === 'h') {
      for (const q of it.q) road(it, q[0], it.y, q[1]);
      for (const c of it.c) column(it, c[0], c[1], c[2], 0);
      const xs = it.q;
      rects.push({ it, y: it.y, p: xs, hub: 1 });
      const l = env.lotAt({ x: it.x, z: it.z, yaw: 0, w: 0.5, d: 0.5 }, 0.4);
      if (l) no('platform in a building', it, l.id);
    } else if (it.k === 'r') {
      const W = new Way(it.p);
      under(it, W, it.w);
      for (const c of it.c) column(it, c[0], c[1], c[2], c[3]);
      walks += W.L;
      for (let i = 1; i < it.p.length; i++) free(it, it.p[i - 1], it.p[i], it.w, null, 0.5);
    } else if (it.k === 's') {
      const W = new Way(it.p, it.va),
        f = it.p[it.p.length - 1],
        g = env.ground(f[0], f[2]);
      high('stair foot off the sidewalk', abs(f[1] - g));
      if (abs(f[1] - g) > 0.12) no('stair foot off the sidewalk', it, (f[1] - g).toFixed(2));
      for (let s = 0.2; s < W.L; s += 1)
        for (const d of [-it.w / 2, it.w / 2]) {
          const p = W.pt(s, d);
          if (env.at(p[0], p[2]).some((q) => q.d < q.e.w / 2 + 0.05)) {
            if (p[1] - env.ground(p[0], p[2]) < 5.4) {
              no('stairs over a carriageway', it, s.toFixed(0));
              break;
            }
          }
          if (
            p[1] - env.ground(p[0], p[2]) < 2.6 &&
            env.lotAt({ x: p[0], z: p[2], yaw: 0, w: 0.1, d: 0.1 }, net.tight ? 0.75 : 1.35) &&
            env.lotAt({ x: W.pt(s, -d)[0], z: W.pt(s, -d)[2], yaw: 0, w: 0.1, d: 0.1 }, net.tight ? 0.75 : 1.35)
          ) {
            no('stairs leave no room to pass', it, '');
            break;
          }
        }
    } else if (it.k === 'e') {
      const l = env.lotAt({ x: it.x, z: it.z, yaw: atan2(...it.v), w: it.w, d: it.w }, 0.9);
      if (l) no('lift at a building', it, l.id);
      if (env.at(it.x, it.z).some((q) => q.d < q.e.w / 2 + it.w / 2)) no('lift on a carriageway', it, '');
    }
  }
  // no two decks in the same place
  for (let i = 0; i < rects.length; i++)
    for (let k = i + 1; k < rects.length; k++) {
      const a = rects[i],
        b = rects[k];
      if (a.it === b.it || abs(a.y - b.y) > 3 || hypot(a.p[0][0] - b.p[0][0], a.p[0][1] - b.p[0][1]) > 150) continue;
      if (a.hub && b.hub) continue;
      const A = a.hub ? hull(a.p) : a.p,
        B = b.hub ? hull(b.p) : b.p,
        o = convexOverlap(A, B);
      if (o > (a.hub || b.hub ? 4 : 1.6))
        no('decks overlap', a.it, `${o.toFixed(1)} m2 with ${b.it.k} at ${round(b.it.x)},${round(b.it.z)}`);
    }
  for (const d of doors)
    if (net.lots.includes(d.lot)) {
      const l = env.A.lots.find((q) => q.id === d.lot);
      if (l) {
        const r = max(0, hypot(d.x - l.x, d.z - l.z) - hypot(l.w, l.d) / 2);
        high('door off its lot', r);
        if (r > 1) no('door away from its building', { k: 'd', ...d }, r.toFixed(1));
      }
    }
  high('longest span', max(...net.spans));
  const dead = net.ends.filter((e) => e === 'none').length;
  if (dead) bad.push('dead ends ' + dead);
  if (net.lots.length + net.halls.length < 5) bad.push('only ' + net.lots.length + ' buildings');
  report(
    net,
    I,
    num,
    bad,
    `${net.lots.length} buildings, station halls [${net.halls}], stairs at [${net.near}], ${round(walks)} m of decks, ${cols} columns, ${net.stairs} stairs, ${net.lifts} lifts, ${net.tubes} tubes, round bridge ${net.ring || '-'}, ends ${JSON.stringify(net.ends.reduce((o, e) => ({ ...o, [e]: (o[e] || 0) + 1 }), {}))}`,
  );
}
function edgeD(q, x, z) {
  let d = 1e9;
  for (let i = 0; i < q.length; i++) {
    const a = q[i],
      b = q[(i + 1) % q.length];
    d = min(d, onSeg([a[0], 0, a[1]], [b[0], 0, b[1]], x, z)[0]);
  }
  return d;
}
function wayD(o, p) {
  let b = 1e9;
  for (let i = 1; i < o.p.length; i++) {
    const [d, t] = onSeg(o.p[i - 1], o.p[i], p[0], p[2]),
      y = o.p[i - 1][1] + (o.p[i][1] - o.p[i - 1][1]) * t;
    if (abs(y - p[1]) < 0.05) b = min(b, abs(d - o.w / 2));
  }
  return b;
}
function hull(p) {
  const P = p.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]),
    c = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]),
    h = (L) => {
      const r = [];
      for (const q of L) {
        while (r.length > 1 && c(r[r.length - 2], r[r.length - 1], q) <= 0) r.pop();
        r.push(q);
      }
      r.pop();
      return r;
    };
  return [...h(P), ...h(P.reverse())];
}
function report(net, I, num, bad, head) {
  delete num.ramp;
  const K = new Map();
  for (const b of bad) {
    const k = b.replace(/[-\d.]+ ?\(.*|\(.*/, '').trim();
    if (!K.has(k)) K.set(k, []);
    K.get(k).push(b);
  }
  console.log(`\n${bad.length ? 'FAIL' : 'ok  '} ${net.name}: ${head}`);
  console.log(
    '     ' +
      Object.entries(num)
        .map(([k, v]) => `${k} ${(+v).toFixed(2)}`)
        .join(', '),
  );
  for (const [k, v] of K) console.log(`     ${v.length} x ${k}: ${v.slice(0, 3).join('; ')}`);
  if (bad.length) failed++;
}
// ---- what the other layers put into the space of the walkways, in baked tiles
if (arg('data')) {
  const fs = await import('node:fs'),
    { parallel } = await import('../gen/lib/parallel.mjs'),
    data = arg('data'),
    T = [...new Set(items.map((i) => `${Math.floor((i.x + 24000) / 500)}_${Math.floor((i.z + 24000) / 500)}`))].filter(
      (k) => fs.existsSync(`${data}/tiles/${k}.skt`),
    ),
    all = {};
  const res = await parallel(new URL('./skywalks-test-pierce.mjs', import.meta.url), T, {
    shared: { data },
    threads: +(process.env.GEN_THREADS || 6),
  });
  for (const r of res)
    for (const [k, h] of Object.entries(r.hits)) {
      const o = (all[k] ||= { n: 0, deep: 0, at: null, c: {} });
      o.n += h.n;
      Object.assign(o.c, h.c);
      if (h.deep > o.deep) {
        o.deep = h.deep;
        o.at = h.at;
      }
    }
  console.log(`\nother layers inside walkways, ${T.length} tiles:`);
  for (const [k, h] of Object.entries(all).sort((a, b) => b[1].deep - a[1].deep))
    console.log(
      `     ${k}: ${h.n}, deepest ${h.deep.toFixed(2)} m at ${h.at}; ${Object.keys(h.c).length} places ${Object.entries(
        h.c,
      )
        .sort((a, b) => b[1][0] - a[1][0])
        .slice(0, +arg('list', 0))
        .map(([g, v]) => g + ' (' + v + ')')
        .join('  ')}`,
    );
}
console.log(`\n${failed ? failed + ' networks with problems' : 'all networks good'}`);
process.exit(failed ? 1 : 0);
