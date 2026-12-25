// All lines of the main road network before noding (stage 20): 1. named roads look for the best course near their guide line (arterial-plan.mjs, arterial-align.mjs), trunks run under the
// elevated expressways, old highways cut through the grids, roads go round the big parks and along the rivers; 2. evenly spaced avenues follow a direction field between them (arterial-field.mjs);
// 3. free ends run on to the next road, parks and rivers get enough ways out and bridges.
import { ROADS as R, ZONE_LIST, ROAD_LIST } from '../../core/constants.js';
import { Rng } from '../../core/rng.js';
import { resample, polyLen, dist2, offsetLine, pointAt, orient } from '../../core/geo.js';
import { expresswayLines, railLines, inBox } from './corridors.mjs';
import { ROUTES, SEP, CROSS, LINKS, NO_FRONT } from './arterial-plan.mjs';
import { Near, alignRoute, fair } from './arterial-align.mjs';
import { Field, Lines, trace } from './arterial-field.mjs';
import * as P from '../../plan/masterplan.js';

const km = (p) => p.map((q) => [q[0] * 1000, q[1] * 1000]),
  axis = (o) => [
    [Math.cos(o.yaw), -Math.sin(o.yaw)],
    [Math.sin(o.yaw), Math.cos(o.yaw)],
  ];
/** land, rivers: see arterial-align.mjs, arterial-field.mjs; zo, IT: zone and intensity rasters; rv: rivers.json. Returns { lines, fronts, key, busy, sak }. */
export function drawLines(ctx, { land, rivers, zo, IT, rv }) {
  const lines = new Lines(rivers),
    field = new Field(),
    key = (x, z) => ZONE_LIST[zo.at(x, z)].key,
    sep = spacing(zo),
    urban = (x, z) => ZONE_LIST[zo.at(x, z)].urban,
    busy = (x, z) => IT.at(x, z) / 255;
  const X = expresswayLines(),
    companion = X.filter((x) => x.elevated !== false && !['A1', 'N1', 'C3'].includes(x.id)),
    env = { land, field, lines, rivers, sep };

  const fronts = frontPlaces(land.obs, (x, z) => land.wet(x, z));
  const front = (x, z, dx, dz) => {
    for (const f of fronts) {
      const a = (x - f.x) * f.dx + (z - f.z) * f.dz,
        b = Math.abs((x - f.x) * f.dz - (z - f.z) * f.dx);
      if (Math.abs(a) < f.half + 30 && b < 24 && Math.abs(dx * f.dx + dz * f.dz) > 0.85) return 0.75;
    }
    return 0;
  };

  // ---- direction field
  const hub = [-3600, 3300];
  field.each((k, x, z) => {
    field.vote(k, 0.06, Math.atan2(z - hub[1], x - hub[0]));
    const [gx, gz] = land.grad(x, z, 70),
      g = Math.hypot(gx, gz);
    if (g > 0.02) field.vote(k, Math.min(5, g * 26), Math.atan2(gz, gx));
  });
  for (const d of P.DISTRICTS) {
    const w = d.pat === 'hillside_contour' || d.pat === 'none' ? 0.1 : 1;
    field.around(d.x, d.z, d.r * 2.2, w * 1.3, (d.ang * Math.PI) / 180, d.r * 0.5);
  }
  for (const l of P.LANDMARKS)
    if (!NO_FRONT.has(l.id))
      field.around(l.x, l.z, Math.hypot(l.w, l.d) / 2 + 420, 2.2, -l.yaw, Math.hypot(l.w, l.d) / 2);
  for (const p of P.PARKS)
    if (p.w * p.d > 1.5e5)
      field.around(p.cx, p.cz, Math.hypot(p.w, p.d) / 2 + 420, 1.2, -p.yaw, Math.hypot(p.w, p.d) / 2);
  for (const r of rv.rivers)
    if (r.kind !== 'stream')
      field.along(
        r.pts.map((p) => [p.x, p.z]),
        r.kind === 'river' ? 700 : 380,
        0.8,
      );
  field.along(rv.coast, 900, 1);
  for (const x of companion) field.along(x.pts, 480, 1.2);

  // ---- named roads. pr = rank of a line among all
  const put = (pts, o) => lines.put({ pts, cls: R.AVENUE, pr: 5, ...o }),
    rmin = (l) => ROAD_LIST[l.cls].rmin * (l.cls <= R.AVENUE ? 1.12 : 1.05);
  /** Pieces of a line where ok(point) holds, at least min metres long. */
  const cut = (pts, ok, min, step = 20) => {
    const o = [],
      q = resample(pts, step),
      shut = dist2(q[0], q[q.length - 1]) < 1;
    let run = [];
    const end = () => {
      if (run.length > 1) o.push(run);
      run = [];
    };
    q.forEach((p, i) => {
      const a = q[Math.max(0, i - 1)],
        b = q[Math.min(q.length - 1, i + 1)],
        l = dist2(a, b) || 1;
      if (ok(p, (b[0] - a[0]) / l, (b[1] - a[1]) / l)) run.push(p);
      else end();
    });
    end();
    if (shut && o.length > 1 && dist2(o[0][0], o[o.length - 1].at(-1)) < 1) {
      const z = o.pop();
      o[0] = [...z, ...o[0].slice(1)];
    }
    return o.filter((r) => polyLen(r) > min);
  };
  /** Both ends of a line go over to a road that runs beside them within r metres. */
  const land2 = (p, r) => {
    for (const e of [0, 1]) {
      const q = p[e ? p.length - 1 : 0],
        m = lines.meet(q[0], q[1], -1, r);
      if (m && Math.hypot(m.x - q[0], m.z - q[1]) > 3) {
        if (e) p.push([m.x, m.z]);
        else p.unshift([m.x, m.z]);
      }
    }
    return p;
  };
  const ring = { C1: '环状2号', C2: '环状4号', B: '湾岸大道' },
    inTown = (p) => !['FOREST', 'FARM', 'NONE'].includes(key(p[0], p[1]));
  for (const x of companion) {
    let sea = 0;
    const dug = (x.tunnel || []).map((t) => {
        const l = resample(x.pts, 40),
          i = (q) => l.reduce((b, p, k) => (dist2(p, q) < dist2(l[b], q) ? k : b), 0),
          [a, b] = km(t).map(i);
        return l.slice(Math.min(a, b), Math.max(a, b) + 1);
      }),
      radial = /^R/.test(x.id);
    const ok = (p) => {
      const w = land.wet(...p);
      sea = w === 1 ? sea + 1 : 0;
      return (
        sea < 2 &&
        w !== 3 &&
        !land.hit(...p) &&
        inTown(p) &&
        !dug.some((l) => l.some((q) => dist2(p, q) < 45)) &&
        (!radial || Math.hypot(p[0] - hub[0], p[1] - hub[1]) < 13500)
      );
    };
    for (const p of cut(x.pts, ok, 900)) {
      while (p.length > 2 && land.wet(...p[p.length - 1])) p.pop();
      while (p.length > 2 && land.wet(...p[0])) p.shift();
      put(p, { cls: R.TRUNK, pr: 8.45, under: x.id, name: ring[x.id] || x.zh.replace('高速', '街道') });
    }
  }
  const loop = (o, off, r) => {
    const c = Math.cos(o.yaw),
      s = Math.sin(o.yaw),
      u = o.w / 2 + off,
      v = o.d / 2 + off,
      q = [];
    for (const [a, b, t] of [
      [1, 1, 0],
      [-1, 1, 1],
      [-1, -1, 2],
      [1, -1, 3],
    ])
      for (let i = 0; i <= 6; i++) {
        const an = ((t + i / 6) * Math.PI) / 2,
          lx = a * (u - r) + Math.cos(an) * r,
          lz = b * (v - r) + Math.sin(an) * r;
        q.push([o.x + lx * c + lz * s, o.z - lx * s + lz * c]);
      }
    q.push(q[0].slice());
    return q;
  };
  /** Closed line d metres outside a polygon. */
  const ringOf = (p, d) => {
    const q = resample([...p, p[0]], 20).slice(0, -1),
      n = q.length,
      o = offsetLine([q[n - 1], ...q, q[0]], d).slice(1, -1);
    return fair([...o, o[0]], 75, { soft: 0.01, it: 200 });
  };
  const moat = land.obs.find((o) => o.id === 'moat'),
    outer = land.obs.find((o) => o.id === 'castle_park');
  put(loop({ ...moat, w: Math.max(moat.w, outer?.w || 0), d: Math.max(moat.d, outer?.d || 0) }, 26, 160), {
    cls: R.TRUNK,
    pr: 9.2,
    name: '环状1号',
  });
  // a named road that would run beside such a trunk uses it: it is drawn to its axis, cut where it lies on it, and gives it its name there
  const low = lines.L.slice(),
    axes = new Near(
      low.filter((l) => l.under).map((l) => l.pts),
      640,
    ),
    beside = (x, z, dx, dz) => {
      const c = axes.at(x, z);
      return Math.abs(c.dx * dx + c.dz * dz) > 0.8 ? c.d : 1e9;
    };
  const gain = (x, z, dx, dz) => {
      const f = front(x, z, dx, dz);
      if (f) return f;
      const d = beside(x, z, dx, dz);
      return d < 12 ? 0.55 : 0;
    },
    crowd = (x, z, dx, dz) => {
      const d = beside(x, z, dx, dz);
      return d > 600 ? 0 : d < 12 ? 0 : 1.5 * (1 - d / 600);
    };
  for (const r of ROUTES) {
    const l = alignRoute(km(r.pts), land, {
      reach: r.reach,
      ends: [Math.min(120, r.reach), Math.min(120, r.reach)],
      gmax: 0.045,
      bonus: gain,
      penalty: crowd,
    });
    const on = resample(l, 20).map((p, i, a) => {
      const q = a[Math.min(a.length - 1, i + 1)],
        o = a[Math.max(0, i - 1)],
        d = dist2(o, q) || 1;
      return beside(p[0], p[1], (q[0] - o[0]) / d, (q[1] - o[1]) / d) < 26;
    });
    let k = -1;
    for (const p of cut(
      l,
      (q) => {
        k++;
        return (
          land.wet(...q) !== 1 &&
          !land.hit(...q) &&
          !(on[k] && on.slice(Math.max(0, k - 8), k + 9).filter(Boolean).length > 12)
        );
      },
      300,
    )) {
      put(fair(p, ROAD_LIST[r.cls].rmin * 1.25), {
        cls: r.cls,
        pr: r.pr,
        name: r.name,
        no: r.no,
        tree: r.tree,
        plan: r.id,
      });
    }
    r.near = new Near([l], 80);
  }
  for (const l of low) {
    if (!l.under) continue;
    const who = l.pts.map((p) => ROUTES.find((r) => r.cls === R.TRUNK && r.near.at(p[0], p[1]).d < 26)?.id || '');
    let s = 0;
    const cutAt = [];
    for (let i = 1; i <= who.length; i++)
      if (i === who.length || who[i] !== who[s]) {
        if (who[s] && i - s > 18) cutAt.push([s, i - 1, who[s]]);
        s = i;
      }
    if (!cutAt.length) continue;
    const all = l.pts;
    let e = 0;
    const parts = [];
    for (const [a, b, id] of cutAt) {
      if (a > e) parts.push([e, a, '']);
      parts.push([a, b, id]);
      e = b;
    }
    if (e < all.length - 1) parts.push([e, all.length - 1, '']);
    parts.forEach(([a, b, id], n) => {
      const r = ROUTES.find((q) => q.id === id),
        o = {
          pts: all.slice(a, b + 1),
          ...(r ? { name: r.name, no: r.no, pr: r.pr, plan: r.id } : { name: l.name, pr: l.pr }),
        };
      if (n) put(o.pts, { cls: R.TRUNK, under: l.under, ...o });
      else {
        Object.assign(l, o);
        l.len = polyLen(l.pts);
      }
    });
  }
  // the old highways cut through the grids; where one lies beside a national road that road has taken its place
  for (const o of P.OLD_ROADS || []) {
    const t = new Near(
        lines.L.map((l) => l.pts),
        260,
      ),
      by = (x, z, dx, dz) => {
        const c = t.at(x, z);
        return Math.abs(c.dx * dx + c.dz * dz) > 0.86 ? c.d : 1e9;
      },
      l = alignRoute(o.pts, land, {
        reach: 170,
        ends: [60, 100],
        gmax: 0.05,
        bonus: front,
        penalty: (x, z, dx, dz) => {
          const d = by(x, z, dx, dz);
          return d > 200 ? 0 : 1.2 * (1 - d / 200);
        },
      });
    for (const p of cut(l, (q, dx, dz) => !land.wet(...q) || land.wet(...q) > 1, 200))
      for (const r of cut(p, (q, dx, dz) => !land.hit(...q) && by(q[0], q[1], dx, dz) > 120, 700))
        put(fair(land2(r, 170), ROAD_LIST[R.AVENUE].rmin * 1.2), {
          cls: R.AVENUE,
          pr: 7.6,
          name: o.zh,
          plan: o.id,
          old: 1,
        });
  }
  // bridges to the harbour island and on to the airport
  for (const t of LINKS) {
    const p = fair(resample(km(t.pts), 20), t.r || 150);
    put(p, { cls: t.cls, pr: 7.9, name: t.name, lock: true, plan: t.id, isl: 1, fixed: t.sec });
  }
  // the tram runs in the middle of a street of its own
  for (const t of railLines().filter((r) => r.kind === 'tram'))
    for (const p of cut(t.pts, (q) => !land.wet(...q) && !land.hit(...q), 400))
      put(p, { cls: R.AVENUE, pr: 7.8, name: t.zh + '通', tram: 1 });
  // the famous crossing: two streets along the axes of its place
  const grow = (x, z, dx, dz, o = {}) => {
    if (
      !o.force &&
      (land.wet(x, z) ||
        land.hit(x, z) ||
        !sep(x, z) ||
        lines.near(x, z, dx, dz, sep(x, z) * 0.86) ||
        rivers.near(x, z, 10))
    )
      return null;
    const f = trace(env, x, z, dx, dz, o),
      b = trace(env, x, z, -dx, -dz, { ...o, back: f.pts.slice(10) });
    let pts = [...b.pts.slice().reverse(), [x, z], ...f.pts];
    if (o.core) pts = [...b.pts.slice().reverse(), ...o.core, ...f.pts];
    if (polyLen(pts) < (o.min ?? 1.15 * sep(x, z))) return null;
    for (let k = 0; k < 2; k++)
      pts = pts.map((v, i) =>
        i && i < pts.length - 1
          ? [(pts[i - 1][0] + 2 * v[0] + pts[i + 1][0]) / 4, (pts[i - 1][1] + 2 * v[1] + pts[i + 1][1]) / 4]
          : v,
      );
    const l = put(pts, { ends: [b.end, f.end], ...o });
    offer(l);
    return l;
  };
  const seeds = [],
    offer = (l) => {
      const p = resample(l.pts, 260);
      for (let i = 1; i < p.length - 1; i++) {
        const dx = p[i + 1][0] - p[i - 1][0],
          dz = p[i + 1][1] - p[i - 1][1],
          q = Math.hypot(dx, dz) || 1,
          s = sep(p[i][0], p[i][1]);
        if (!s) continue;
        for (const k of [1, -1]) seeds.push([p[i][0] - (dz / q) * s * k, p[i][1] + (dx / q) * s * k, dx / q, dz / q]);
        seeds.push([p[i][0], p[i][1], -dz / q, dx / q]);
      }
    };
  const sak = P.LANDMARKS.find((l) => l.id === 'sakaya_crossing');
  axis(sak).forEach((u, i) => {
    const c = [-90, -45, 0, 45, 90].map((s) => [sak.x + u[0] * s, sak.z + u[1] * s]);
    grow(sak.x + u[0] * 90, sak.z + u[1] * 90, ...u, {
      force: true,
      min: 200,
      cls: R.AVENUE,
      pr: 8.6,
      name: ['坂谷大街', '道玄坂'][i],
      core: c,
      close: 0.3,
      max: 60,
    });
  });
  for (const l of lines.L.slice()) offer(l);
  // round the big parks and the airfield of the racecourse
  for (const o of land.obs) {
    if (
      o.w * o.d < 150000 ||
      o.kind === 'yard' ||
      [
        'moat',
        'castle_park',
        'castle',
        'airport_terminal',
        'container_port',
        'refinery',
        'ferris_park',
        'harbor',
        'niji_beach',
      ].includes(o.id)
    )
      continue;
    const q = o.poly ? ringOf(orient(o.poly), 26) : loop(o, 26, 90);
    for (const p of cut(
      q,
      (p, dx, dz) =>
        !land.wet(...p) &&
        !land.obs.some((e) => e !== o && inBox(e, p[0], p[1], 12)) &&
        !lines.near(p[0], p[1], dx, dz, 62, 0.8),
      240,
    ))
      offer(put(dist2(p[0], p.at(-1)) < 1 ? p : land2(p, 95), { cls: R.AVENUE, pr: 6.5, loop: o.id, shy: 240 }));
  }
  // along the rivers, behind the bank or the levee
  for (const r of rivers.R) {
    if (r.kind !== 'river') continue;
    for (const side of [1, -1]) {
      const c = resample(r.p, 60),
        q = c.map((p, i) => {
          const a = c[Math.max(0, i - 2)],
            b = c[Math.min(c.length - 1, i + 2)],
            l = dist2(a, b) || 1,
            k = Math.min(r.raw.length - 1, Math.round((i / (c.length - 1)) * (r.raw.length - 1))),
            h = (rivers.half(r, k, side) + (rivers.type(r, k) === 'levee' && r.raw[k].cs === 'levee' ? 58 : 24)) * side;
          return [p[0] + ((b[1] - a[1]) / l) * h, p[1] - ((b[0] - a[0]) / l) * h];
        });
      for (const p of cut(
        q,
        (p, dx, dz) => urban(...p) && !land.wet(...p) && !land.hit(...p) && !lines.near(p[0], p[1], dx, dz, 90, 0.8),
        420,
      ))
        offer(
          put(land2(fair(p, 90, { soft: 0.02 }), 120), {
            cls: R.AVENUE,
            pr: 6.2,
            bank: r.id,
            name: r.zh + (side > 0 ? '左岸路' : '右岸路'),
          }),
        );
    }
  }
  // in front of the landmarks that no road passes yet
  const served = (f) =>
    lines.G.query(
      f.x - 60,
      f.z - 60,
      f.x + 60,
      f.z + 60,
      (s) => Math.hypot(s.x - f.x, s.z - f.z) < 46 && Math.abs(s.dx * f.dx + s.dz * f.dz) > 0.8,
    );
  for (const f of fronts) {
    if (served(f)) continue;
    const c = [];
    for (let s = -f.half; s <= f.half; s += 20) {
      const q = [f.x + f.dx * s, f.z + f.dz * s];
      if (!land.wet(...q)) c.push(q);
    }
    if (c.length < 3) continue;
    const a = c[0],
      b = c[c.length - 1],
      u = [f.dx, f.dz],
      F = trace(env, ...b, ...u, { close: 0.3 }),
      G = trace(env, ...a, -u[0], -u[1], { close: 0.3 });
    offer(put([...G.pts.slice().reverse(), ...c, ...F.pts], { cls: R.AVENUE, pr: 6.8, front: f.id }));
  }
  ctx.log('named lines', lines.L.length, 'fronts served by them', fronts.filter(served).length, 'of', fronts.length);

  // ---- everything else, the busiest places first
  const r = new Rng(P.CITY.seed + 20),
    spots = [];
  for (let z = -23600; z < 23600; z += 360)
    for (let x = -23600; x < 23600; x += 360) {
      const px = x + r.f(-120, 120),
        pz = z + r.f(-120, 120);
      spots.push([px, pz, IT.at(px, pz)]);
    }
  spots.sort((a, b) => b[2] - a[2]);
  let si = 0;
  for (const s of spots) {
    while (si < seeds.length) grow(...seeds[si++]);
    const a = field.at(s[0], s[1]);
    grow(s[0], s[1], Math.cos(a), Math.sin(a));
    grow(s[0], s[1], -Math.sin(a), Math.cos(a));
  }
  // free ends run on until they meet another main road (at most 1 km)
  for (const l of lines.L.slice())
    for (const e of [0, 1]) {
      const p = e ? l.pts : l.pts.slice().reverse(),
        n = p.length;
      if (n < 3) continue;
      const end = p[n - 1],
        q = p[Math.max(0, n - 4)],
        d = dist2(end, q) || 1,
        u = [(end[0] - q[0]) / d, (end[1] - q[1]) / d],
        far = (a, m) => [a[0] + u[0] * m, a[1] + u[1] * m],
        clear = (a, b) =>
          !resample([a, b], 15)
            .slice(0, -1)
            .some((w) => land.wet(...w) || land.hit(...w));
      if (lines.ahead(far(end, -30), far(end, 12), l.id)) continue;
      let add = null;
      const m = lines.ahead(end, far(end, 260), l.id);
      if (m && clear(end, m)) add = [m];
      else {
        const t = trace(env, ...end, ...u, { close: 0, max: 42, self: l.id });
        let a = end;
        const w = [];
        for (const b of t.pts) {
          const c = lines.ahead(a, b, l.id);
          if (c) {
            add = [...w, c];
            break;
          }
          w.push(b);
          a = b;
        }
      }
      if (add) l.pts = e ? [...l.pts, ...add] : [...add.reverse(), ...l.pts];
    }
  // roads round parks, along rivers and in front of landmarks need enough ways out: square to them, to the next road
  for (const l of lines.L.slice()) {
    if (!l.loop && !l.bank && !l.front) continue;
    const L = polyLen(l.pts),
      gap = l.loop ? Math.max(260, L / 5) : l.bank ? 900 : 500,
      at = [];
    let s = 0;
    for (let i = 1; i < l.pts.length; i++) {
      const a = l.pts[i - 1],
        b = l.pts[i],
        c = lines.ahead(a, b, l.id);
      if (c) at.push(s + dist2(a, c));
      s += dist2(a, b);
    }
    if (dist2(l.pts[0], l.pts.at(-1)) > 1) at.push(0, L);
    const near = (v) => at.some((u) => Math.min(Math.abs(u - v), l.loop ? L - Math.abs(u - v) : 1e9) < gap * 0.62),
      best = [];
    for (let v = 40; v < L - 30; v += 40) {
      const q = pointAt(l.pts, v);
      for (const k of [1, -1]) {
        const nx = q.dz * k,
          nz = -q.dx * k,
          a = [q.x + nx * 8, q.z + nz * 8],
          c = lines.ahead(a, [q.x + nx * 1500, q.z + nz * 1500], l.id);
        if (c && dist2(a, c) > 60 && !resample([a, c], 15).some((w) => land.wet(...w) || land.tight(...w, nx, nz)))
          best.push([dist2(a, c), v, [[q.x, q.z], c]]);
      }
    }
    best.sort((a, b) => a[0] - b[0]);
    for (const [d, v, p] of best)
      if (!near(v) && (d < 620 || at.length < 3)) {
        at.push(v);
        put(p, { cls: R.AVENUE, pr: 5.1, tie: 1 });
      }
  }
  // the squares of the important stations: a road past the station and one that leads to it
  let halts = 0;
  for (const c of stations()) {
    if (!sep(c.x, c.z) || land.wet(c.x, c.z)) continue;
    const meets = (r) => {
      const o = [];
      lines.G.query(c.x - r, c.z - r, c.x + r, c.z + r, (s) => {
        if (Math.hypot(s.x - c.x, s.z - c.z) < r) o.push(s);
      });
      return o.some((p) =>
        o.some(
          (q) => q.l !== p.l && Math.abs(p.dx * q.dx + p.dz * q.dz) < 0.75 && Math.hypot(p.x - q.x, p.z - q.z) < 60,
        ),
      );
    };
    if (meets(235)) continue;
    const a = field.at(c.x, c.z);
    let done = false;
    for (const off of [70, -70, 110, -110, 30, 150, -150]) {
      for (const k of [0, 1]) {
        const u = [Math.cos(a + (k * Math.PI) / 2), Math.sin(a + (k * Math.PI) / 2)],
          x = c.x - u[1] * off,
          z = c.z + u[0] * off;
        if (land.hit(x, z) || land.wet(x, z) || lines.near(x, z, u[0], u[1], 150)) continue;
        const f = lines.ahead([x, z], [x + u[0] * 900, z + u[1] * 900], -1),
          b = lines.ahead([x, z], [x - u[0] * 900, z - u[1] * 900], -1);
        if (
          !f ||
          !b ||
          dist2(f, b) < 160 ||
          resample([b, f], 15)
            .slice(1, -1)
            .some((w) => land.wet(...w) || land.tight(...w, u[0], u[1]))
        )
          continue;
        put([b, [x, z], f], { cls: R.AVENUE, pr: 5.4, halt: 1 });
        if (meets(235)) {
          done = true;
          break;
        }
      }
      if (done) break;
    }
    halts += done;
  }
  ctx.log('roads added for stations', halts);
  // rivers that would be crossed too rarely: straight bridges in the longest gaps, their roads run on until they meet another one
  let more = 0;
  for (const r of rivers.R)
    for (let guard = 0; guard < 60; guard++) {
      const x = [0, ...r.x, r.L];
      let b = null;
      for (let i = 1; i < x.length; i++) {
        const gap = x[i] - x[i - 1];
        for (const f of [0.5, 0.42, 0.58, 0.34, 0.66]) {
          const s = x[i - 1] + gap * f,
            c = rivers.pos(r, s),
            lim = CROSS[rivers.type(r, c.i)][1] * (urban(c.x, c.z) ? 1 : 2.3);
          if (gap < lim * 1.12 || (b && gap / lim <= b.v) || r.no?.has(Math.round(s / 60))) continue;
          b = { v: gap / lim, s, i: c.i };
        }
      }
      if (!b) break;
      (r.no ||= new Set()).add(Math.round(b.s / 60));
      const [ux, uz] = rivers.dir(r, b.s),
        c = rivers.span(r, b.s, uz, -ux),
        bad = (q) => land.wet(...q) === 1 || land.hit(...q) || !sep(...q);
      if (
        bad(c.a) ||
        bad(c.b) ||
        land.wet(...c.a) ||
        land.wet(...c.b) ||
        lines.near(c.c[0], c.c[1], c.n[0], c.n[1], 170)
      )
        continue;
      const go = (q, k) => {
          let a = [q[0] + c.n[0] * 15 * k, q[1] + c.n[1] * 15 * k];
          const w = [a];
          const m = lines.ahead(q, [q[0] + c.n[0] * 700 * k, q[1] + c.n[1] * 700 * k], -1);
          if (
            m &&
            !resample([a, m], 15)
              .slice(0, -1)
              .some((u) => land.wet(...u) || land.tight(...u, c.n[0], c.n[1]))
          )
            return [a, m];
          for (const u of trace(env, ...a, c.n[0] * k, c.n[1] * k, { close: 0, max: 60 }).pts) {
            const t = lines.ahead(a, u, -1);
            if (t) return [...w, t];
            w.push(u);
            a = u;
          }
          return null;
        },
        F = go(c.b, 1),
        G = go(c.a, -1);
      if (!F || !G) continue;
      put([...G.reverse(), c.a, c.c, c.b, ...F], { cls: R.AVENUE, pr: 5.6, bridge: 1 });
      more++;
    }
  ctx.log('bridges added in gaps', more);
  ctx.log('lines', lines.L.length, 'km', (lines.L.reduce((s, l) => s + l.len, 0) / 1000).toFixed(0));
  return { lines, fronts, key, busy, sak };
}
/** Wanted distance of parallel main roads: the table value of the zones averaged over 500 m, so that single lots of another kind do not count. */
export function spacing(zo) {
  const c = 100,
    n = 480,
    raw = new Float32Array(n * n),
    sum = new Float32Array(n * n),
    at = (x, z) =>
      Math.max(0, Math.min(n - 1, Math.floor((z + 24000) / c))) * n +
      Math.max(0, Math.min(n - 1, Math.floor((x + 24000) / c)));
  const S = ZONE_LIST.map((z) => SEP[z.key] ?? 900);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (const [a, b] of [
        [25, 25],
        [75, 25],
        [25, 75],
        [75, 75],
      ])
        s += S[zo.at(i * c - 24000 + a, j * c - 24000 + b)] / 4;
      raw[j * n + i] = s;
    }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      let s = 0,
        w = 0,
        z = 0;
      for (let b = -2; b <= 2; b++)
        for (let a = -2; a <= 2; a++) {
          const u = i + a,
            v = j + b;
          if (u < 0 || v < 0 || u >= n || v >= n) continue;
          const r = raw[v * n + u];
          if (r < 100) z++;
          else {
            s += r;
            w++;
          }
        }
      sum[j * n + i] = z > w ? 0 : s / w;
    }
  return (x, z) => sum[at(x, z)];
}
/** Places a main road has to pass: the front side (+z) of the landmarks, at the border of the park they stand in: [{ id, x, z, dx, dz, half }]. */
export function frontPlaces(obs, wet = () => false) {
  const fronts = [];
  for (const l of P.LANDMARKS) {
    if (NO_FRONT.has(l.id)) continue;
    const [u0, v] = axis(l);
    let s = l.d / 2 + 1,
      box = l;
    const at = (d) => [l.x + v[0] * d, l.z + v[1] * d];
    for (let guard = 0; guard < 400; guard++) {
      const o = obs.find((q) => q.kind !== 'landmark' && inBox(q, ...at(s), 1));
      if (!o) break;
      box = o;
      s += 5;
    }
    if (box === l && [s + 21, s + 60].some((d) => wet(...at(d)))) s = -s - 42; // the front is a quay: the road runs behind the building
    let u = u0;
    if (box !== l) {
      const [a, b] = axis(box);
      u = Math.abs(a[0] * v[0] + a[1] * v[1]) < 0.7 ? a : b;
    }
    const [x, z] = at(s + 21);
    fronts.push({
      id: l.id,
      x,
      z,
      dx: u[0],
      dz: u[1],
      half: Math.min(230, Math.max(80, (box === l ? l.w : 200) / 2 + 45)),
    });
  }
  return fronts;
}
/** The important stations, busiest first: interchanges and stations of the loop, main and high speed lines: [{ x, z, n, name }]. */
export function stations() {
  const m = new Map();
  for (const l of P.RAIL)
    for (const s of l.stations)
      if (s[0]) {
        const q = m.get(s[0]) || { name: s[0], x: s[1] * 1000, z: s[2] * 1000, n: 0 };
        q.n += ['loop', 'main', 'hsr'].includes(l.kind) ? 2 : 1;
        m.set(s[0], q);
      }
  return [...m.values()].filter((q) => q.n > 1).sort((a, b) => b.n - a.n);
}
