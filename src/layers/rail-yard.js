// Depots and freight yards. Input, extras `railyards` (gen/lib/rail-yards.mjs): the yard { id, line, kind, x, z, yaw, w, d, y (ground), platforms, tracks }
// and its track pieces { x, z, yard, line, i, p, pre, post, end }. The tracks come from the planner; what stands between them is found here by
// planYard(), either in the generator (rail-near.js, extras `railnear`, one item per tile) or, without those items, when the tile is built.
// Local axes of a yard: u along (x + cos yaw, z - sin yaw), v across.
import { M } from '../../core/matids.js';
import { hashStr, hash01, hashN } from '../../core/rng.js';
import { formation } from '../../core/railops.js';
import { RAIL } from '../../plan/masterplan.js';
import { Path, sweep, rail, cap, frame } from './rail-path.js';
import { C, panels, pick } from './rail-track.js';
import { bufferStop } from './rail-extra.js';

const BED = 0.62,
  KIND = new Map(RAIL.map((r) => [r.id, r.kind])),
  hyp = Math.hypot,
  r2 = (v) => Math.round(v * 100) / 100;
const isBody = (q) => q && Number.isFinite(q.w + q.d) && !q.p,
  isTrack = (q) => q && Array.isArray(q.p) && q.p.length - (q.pre ? 1 : 0) - (q.post ? 1 : 0) > 1;
/** Track pieces of a yard that only has whole tracks. */
function cutTracks(y) {
  const o = [];
  (y.tracks || []).forEach((t, i) => {
    for (let a = 0; a < t.length - 1;) {
      let b = a + 1,
        s = 0;
      while (b < t.length - 1 && s < 170) {
        s += hyp(t[b][0] - t[b - 1][0], t[b][2] - t[b - 1][2]);
        b++;
      }
      const m = t[(a + b) >> 1];
      o.push({
        x: m[0],
        z: m[2],
        yard: y.id,
        line: y.line,
        i,
        p: t.slice(Math.max(0, a - 1), Math.min(t.length, b + 2)),
        pre: a ? 1 : 0,
        post: b < t.length - 1 ? 1 : 0,
        end: b === t.length - 1 ? 1 : 0,
      });
      a = b;
    }
  });
  return o;
}
/** Whole tracks of a yard, put together from its pieces when the yard itself does not carry them. */
function tracksOf(y, items) {
  if (y.tracks?.length) return y.tracks;
  const by = new Map();
  for (const q of items)
    if (isTrack(q) && q.yard === y.id) {
      if (!by.has(q.i)) by.set(q.i, []);
      by.get(q.i).push(q);
    }
  return [...by.values()].flatMap((l) => {
    const first = l.find((q) => !q.pre);
    if (!first) return [];
    const o = first.p.slice(0, first.p.length - (first.post ? 1 : 0));
    for (let n = first; n?.post;) {
      const e = o[o.length - 1];
      n = l.find((q) => q !== n && q.pre && hyp(q.p[1][0] - e[0], q.p[1][2] - e[2]) < 0.05);
      if (n) o.push(...n.p.slice(2, n.p.length - (n.post ? 1 : 0)));
    }
    return [o];
  });
}

/** Everything that stands in a yard, placed clear of the tracks: [{ x, z, yard, yaw, t, ... }]. */
export function planYard(y, all = [y]) {
  const T = tracksOf(y, all);
  if (!T.length) return [];
  const c = Math.cos(y.yaw || 0),
    sn = Math.sin(y.yaw || 0),
    W = y.w / 2,
    D = y.d / 2,
    Y = Number.isFinite(y.y) ? y.y : T[0][T[0].length - 1][1] - BED,
    h = hashStr('yard:' + y.id),
    out = [],
    box = y.kind === 'container';
  const put = (t, u, v, o) =>
      out.push({
        x: r2(y.x + u * c + v * sn),
        z: r2(y.z - u * sn + v * c),
        y: r2(Y),
        yaw: y.yaw || 0,
        yard: y.id,
        t,
        k: hashN(h, Math.round(u), Math.round(v)) % 9973,
        ...o,
      }),
    L = T.map((t) =>
      t.map((p) => {
        const dx = p[0] - y.x,
          dz = p[2] - y.z;
        return [dx * c - dz * sn, dx * sn + dz * c, p[1]];
      }),
    );
  // ground taken by tracks and by things, one cell per metre
  const nu = Math.ceil(y.w) + 1,
    nv = Math.ceil(y.d) + 1,
    G = new Uint8Array(nu * nv),
    take = (u0, u1, v0, v1) => {
      for (let j = Math.max(0, Math.floor(v0 + D)); j <= Math.min(nv - 1, Math.ceil(v1 + D)); j++)
        for (let i = Math.max(0, Math.floor(u0 + W)); i <= Math.min(nu - 1, Math.ceil(u1 + W)); i++) G[j * nu + i] = 1;
    };
  const free = (u, v, ru, rv) => {
    if (u - ru < -W + 1 || u + ru > W - 1 || v - rv < -D + 1 || v + rv > D - 1) return false;
    for (let j = Math.floor(v - rv + D); j <= v + rv + D; j++)
      for (let i = Math.floor(u - ru + W); i <= u + ru + W; i++) if (G[j * nu + i]) return false;
    return true;
  };
  for (const t of L)
    for (let i = 1; i < t.length; i++) {
      const [a, b] = [t[i - 1], t[i]],
        n = Math.ceil(hyp(b[0] - a[0], b[1] - a[1]));
      for (let k = 0; k <= n; k++) {
        const u = a[0] + ((b[0] - a[0]) * k) / n,
          v = a[1] + ((b[1] - a[1]) * k) / n;
        take(u - 1.5, u + 1.5, v - 1.5, v + 1.5);
      }
    }
  // straight storage tracks
  const S = [];
  L.forEach((t, i) => {
    let a = 0;
    for (let j = 1; j <= t.length; j++)
      if (j === t.length || Math.abs(t[j][1] - t[j - 1][1]) > 0.03 || Math.abs(t[j][2] - Y - BED) > 0.1) {
        const u0 = Math.min(t[a][0], t[j - 1][0]),
          u1 = Math.max(t[a][0], t[j - 1][0]);
        if (u1 - u0 > 60 && Math.abs(t[a][2] - Y - BED) < 0.1) S.push({ i, u0, u1, v: t[a][1] });
        a = j;
      }
  });
  S.sort((a, b) => a.v - b.v);
  let hall = null;
  if (!box)
    for (let k = Math.min(6, S.length); k >= 3 && !hall; k--) {
      let best = 0;
      for (let a = 0; a + k <= S.length; a++) {
        const w = S.slice(a, a + k);
        if (w.some((s, i) => i && (s.v - w[i - 1].v > 5.4 || s.v - w[i - 1].v < 4.2))) continue;
        const u0 = Math.max(...w.map((s) => s.u0)),
          u1 = Math.min(...w.map((s) => s.u1)),
          len = Math.min(150, u1 - u0 - 24);
        if (len < 70) continue;
        const um = (u0 + u1) / 2,
          v0 = w[0].v - 2.25,
          v1 = w[k - 1].v + 2.25,
          ids = new Set(w.map((s) => s.i));
        if (
          L.some(
            (t, i) =>
              !ids.has(i) &&
              t.some(
                (p, j) =>
                  j &&
                  [0, 0.25, 0.5, 0.75, 1].some((f) => {
                    const u = p[0] + (t[j - 1][0] - p[0]) * f,
                      v = p[1] + (t[j - 1][1] - p[1]) * f;
                    return Math.abs(u - um) < len / 2 + 3 && v > v0 - 1.8 && v < v1 + 1.8;
                  }),
              ),
          )
        )
          continue;
        const q = len + Math.abs((v0 + v1) / 2) * 0.4;
        if (q > best) {
          best = q;
          hall = { u: um, len, v0, v1, vs: w.map((s) => s.v), ids };
        }
      }
    }
  if (hall) {
    take(hall.u - hall.len / 2 - 2, hall.u + hall.len / 2 + 2, hall.v0 - 1, hall.v1 + 1);
    const vm = (hall.v0 + hall.v1) / 2;
    put('hall', hall.u, vm, { w: r2(hall.len), d: r2(hall.v1 - hall.v0), vs: hall.vs.map((v) => r2(v - vm)) });
  }
  for (const p of y.platforms || []) {
    const dx = p.x - y.x,
      dz = p.z - y.z,
      u = dx * c - dz * sn,
      v = dx * sn + dz * c;
    let d = p.d;
    while (d > 12 && !free(u, v, 1, d / 2)) d -= 1;
    if (d <= 12) continue;
    const n = Math.max(1, Math.round(p.w / 60)),
      l = p.w / n;
    for (let i = 0; i < n; i++)
      put('pad', u - p.w / 2 + (i + 0.5) * l, v, { w: r2(l), d: r2(d), crane: i % 4 === 1 ? 1 : 0 });
    take(u - p.w / 2, u + p.w / 2, v - d / 2, v + d / 2);
  }
  // fence around the yard, open where a track comes in
  const near = (u, v, r) =>
      L.some((t) =>
        t.some((p, i) => {
          if (!i) return false;
          const a = t[i - 1],
            du = p[0] - a[0],
            dv = p[1] - a[1],
            f = Math.max(0, Math.min(1, ((u - a[0]) * du + (v - a[1]) * dv) / (du * du + dv * dv || 1)));
          return hyp(u - a[0] - du * f, v - a[1] - dv * f) < r;
        }),
      ),
    out1 = 0.6;
  for (const [au, av, bu, bv] of [
    [-W + out1, -D + out1, W - out1, -D + out1],
    [W - out1, -D + out1, W - out1, D - out1],
    [W - out1, D - out1, -W + out1, D - out1],
    [-W + out1, D - out1, -W + out1, -D + out1],
  ]) {
    const l = hyp(bu - au, bv - av),
      n = Math.round(l / 5);
    let a = null;
    const at = (i) => [au + ((bu - au) * i) / n, av + ((bv - av) * i) / n];
    for (let i = 0; i <= n; i++) {
      const p = at(Math.min(i, n - 1) + 0.5),
        open = i === n || near(p[0], p[1], 4.4);
      if (!open) a ??= i;
      if (a !== null && (open || i - a >= 8)) {
        const P = at(a),
          Q = at(i),
          m = [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2];
        put('fence', m[0], m[1], {
          w: r2(hyp(Q[0] - P[0], Q[1] - P[1])),
          yaw: (y.yaw || 0) + Math.atan2(P[1] - Q[1], Q[0] - P[0]),
        });
        a = open ? null : i;
      }
    }
  }
  // buildings and stores where no track runs, from the outer edge inwards
  const list = box
      ? ['stack', 'truckpark', 'office', 'stack', 'shed', 'stack', 'substation']
      : ['office', 'carpark', 'shed', 'substation', 'sleepers', 'shed', 'trees', 'carpark'],
    size = {
      office: [17, 7.5],
      carpark: [17, 9],
      truckpark: [20, 9.5],
      shed: [13, 7.5],
      substation: [9, 6.5],
      sleepers: [8, 5],
      trees: [9, 4],
      stack: [14.5, 8.5],
    };
  let n = 0;
  const sides = [1, -1]
    .map((s) => {
      let a = 0;
      for (let u = -W + 12; u < W - 12; u += 8) if (free(u, s * (D - 10), 4, 7)) a++;
      return [a, s];
    })
    .sort((a, b) => b[0] - a[0]);
  for (const [, s] of sides)
    for (let row = 0; row < (box ? 3 : 5); row++)
      for (let u = -W + 14; u < W - 14 && n < (box ? 70 : 130);) {
        const t = list[(n + row) % list.length],
          [ru, rv] = size[t],
          v = s * (D - 4 - rv - row * 20);
        if (Math.abs(v) < 8 || !free(u + ru, v, ru + 1, rv + 1)) {
          u += 6;
          continue;
        }
        put(t, u + ru, v, { s });
        take(u, u + 2 * ru, v - rv, v + rv);
        n++;
        u += 2 * ru + 5 + hash01(h, n) * 26;
      }
  // container yards: blocks of stacks with aisles for the lorries fill the land beside the tracks, a row of waiting trailers between two rows of blocks
  if (box)
    for (let v = -D + 60, row = 0; v < D - 30; v += 1) {
      let any = 0;
      const park = row % 3 === 1,
        rv = park ? 9 : 17;
      for (let u = -W + 44; u < W - 40; u += park ? 47 : 71) {
        if (hash01(h, Math.round(u), row, 11) < 0.1 || !free(u, v, park ? 22 : 34, rv + 4)) continue;
        any++;
        if (park) put('trailers', u, v, {});
        else put('pad', u, v, { w: 58, d: 34, crane: 0, bay: 1 });
      }
      if (any) {
        for (const q of out)
          if (q.row === undefined && (q.t === 'trailers' || q.bay)) {
            q.row = row;
            const dx = q.x - y.x,
              dz = q.z - y.z,
              u = dx * c - dz * sn;
            take(u - (park ? 21 : 29), u + (park ? 21 : 29), v - rv, v + rv);
          }
        v += rv + 8;
        row++;
      }
    }
  for (let u = -W + 30; u < W - 20; u += 62)
    for (let v = -D + 5, last = -1e9; v < D - 4; v += 1)
      if (v - last > 38 && free(u, v, 0.8, 0.8)) {
        put('mast', u, v, {});
        take(u - 1, u + 1, v - 1, v + 1);
        last = v;
      }
  // overhead line: portals over groups of straight tracks, wires are drawn with the tracks
  if (!box && KIND.get(y.line) !== 'monorail')
    for (let u = -W + 25; u < W - 20; u += 48) {
      const on = S.filter(
        (s) => u > s.u0 + 4 && u < s.u1 - 4 && !(hall && hall.ids.has(s.i) && Math.abs(u - hall.u) < hall.len / 2 + 6),
      );
      for (let a = 0; a < on.length;) {
        let b = a;
        while (b + 1 < on.length && b - a < 5 && on[b + 1].v - on[b].v < 5.4) b++;
        const v0 = on[a].v - 2.25,
          v1 = on[b].v + 2.25;
        if (!near(u, v0, 2.0) && !near(u, v1, 2.0)) put('gantry', u, (v0 + v1) / 2, { d: r2(v1 - v0) });
        a = b + 1;
      }
    }
  // parked trains
  const kind = KIND.get(y.line) || (box ? 'freight' : 'private');
  S.forEach((s, j) => {
    const inside = hall?.ids.has(s.i),
      k = hashN(h, j, 7) % 1000;
    if (hash01(h, j) > (box ? 0.55 : 0.7)) return;
    const room = s.u1 - s.u0 - 24;
    if (room < 40) return;
    const F = formation(
        { id: y.line, kind: kind === 'monorail' ? 'private' : kind },
        k % 7,
        Math.min(room, inside ? 150 : 210),
      ),
      len = F.reduce((a, q) => a + q.len, 0);
    if (len > room) return;
    const m = inside ? hall.u : s.u0 + 12 + len / 2 + hash01(h, j, 3) * (room - len);
    for (const q of F) put('car', m + q.off, s.v, { id: q.id, flip: q.flip, len: q.len, i: s.i });
  });
  return out;
}

/** What the layer has to draw in a tile: { tracks, things }. */
export function yardItems(meta) {
  const a = (meta.railyards || []).filter((q) => q && Number.isFinite(q.x + q.z)),
    near = (meta.railnear || []).filter((q) => q.t && q.yard),
    own = a.filter(isTrack),
    bodies = a.filter(isBody);
  if (!a.length && !near.length) return null;
  const have = new Set(own.map((q) => q.yard));
  return {
    tracks: [...own, ...bodies.filter((y) => !have.has(y.id)).flatMap(cutTracks)],
    things: near.length ? near : bodies.flatMap((y) => (y.tracks?.length ? planYard(y) : [])),
  };
} // the pieces of one tile do not tell where all tracks are

const drop = (i) => ((i || 0) % 4) * 0.016; // tracks that meet in a switch lie a little lower than the one they leave
/** One piece of yard track. lead: it starts on the track of the line, whose own bed carries it at first. */
export function yardTrack(mb, it, lod, h, lead, deckAt) {
  const P = new Path({ p: it.p, pre: it.pre, post: it.post, kind: 'freight', tracks: 1 });
  if (!P.ok) return;
  const y0 = -drop(it.i),
    first = !it.pre,
    s1 = it.end ? P.s1 - 2.2 : P.s1,
    sr = first ? 7 : 0,
    sb = first ? (lead ? 28 : 17) : 0;
  if (s1 - sr < 3) return;
  const g = (q, d = 0) => h(q.x + q.nx * d, q.z + q.nz * d),
    grade = (s) => {
      const q = P.at(Math.min(s, P.s1 - 0.01), false);
      return q.y - BED - g(q);
    };
  if (s1 > sb + 1) {
    const R = P.run(sb, s1, 12.5),
      high = R.some((q) => q.y - BED - g(q) > 0.45);
    if (lod === 2) {
      mb.use(0xb1a79f, M.PLAIN);
      sweep(mb, R, [
        [-1.35, y0 - 0.12],
        [1.35, y0 - 0.12],
      ]);
    } else {
      mb.use(C.ballast, M.GRAVEL);
      sweep(mb, R, [
        [-2.12, y0 - 0.66],
        [-1.5, y0 - 0.22],
        [1.5, y0 - 0.22],
        [2.12, y0 - 0.66],
      ]);
      const pr = [
        [-2.12, y0 - 0.66],
        [-1.5, y0 - 0.22],
        [1.5, y0 - 0.22],
        [2.12, y0 - 0.66],
      ];
      if (first) cap(mb, R, 0, pr);
      if (it.end) cap(mb, R, 1, pr);
    }
    if (high) {
      // the lead comes down from a viaduct or climbs to it: bed between retaining walls
      const a = lead ? 44 : 0;
      mb.use(C.concS, M.CONCRETE);
      rail(mb, R, -2.4, 2.4, y0 - 1.15, y0 - 0.68, 'tlrb');
      const R2 = s1 > Math.max(a, sb) + 1 ? P.run(Math.max(a, sb), s1, 12.5) : null;
      if (R2 && grade((a + s1) / 2) < 6.5) {
        const low = (sd) => (r) => Math.min(y0 - 1.2, g(r, sd * 2.6) - r.y - 0.7),
          top = y0 + 0.35;
        mb.use(C.conc, M.WALL_STAIN);
        sweep(mb, R2, [
          [2.44, y0 - 0.7],
          [2.44, top],
          [2.68, top],
          [2.68, low(1)],
        ]);
        sweep(mb, R2, [
          [-2.68, low(-1)],
          [-2.68, top],
          [-2.44, top],
          [-2.44, y0 - 0.7],
        ]);
      } else if (R2) {
        mb.use(C.conc, M.CONCRETE);
        for (const sd of [1, -1])
          rail(mb, R2, sd > 0 ? 2.44 : -2.68, sd > 0 ? 2.68 : -2.44, y0 - 1.0, y0 + 0.35, 'tlrb');
        if (lod < 2)
          panels(mb, P, Math.max(a, sb), s1, 14, (q) => {
            const b = g(q);
            if (q.y - b < 2.4) return;
            mb.use(C.conc, M.CONCRETE).cyl(q.x, b - 1, q.z, 0.75, q.y - 1.16 - b + 1, lod ? 6 : 12, { cap: false });
          });
      }
    }
  }
  if (lod === 2) return;
  const R = P.run(sr, s1),
    G = 0.5335;
  if (lod === 1) {
    mb.use(0xa89f98, M.PLAIN);
    if (s1 > sb + 1)
      sweep(mb, P.run(sb, s1), [
        [-0.95, y0 - 0.12],
        [0.95, y0 - 0.12],
      ]);
    return;
  }
  mb.use(C.sleeper, M.PLAIN);
  if (s1 > sb + 1)
    panels(mb, P, sb, s1, 0.95, (q) => {
      if (lead && q.y + y0 - 0.145 < deckAt(q.x, q.z) + 0.04) return;
      frame(mb, q, 0, y0);
      mb.box(-1.0, -0.23, -0.12, 1.0, -0.145, 0.12, 'YzZ');
      mb.pop();
    });
  for (const o of [G, -G]) {
    mb.use(C.steel, M.PLAIN);
    sweep(mb, R, [
      [o - 0.045, y0],
      [o + 0.045, y0],
    ]);
    mb.use(C.rust, M.PLAIN);
    sweep(mb, R, [
      [o - 0.045, y0 - 0.15],
      [o - 0.045, y0],
    ]);
    sweep(mb, R, [
      [o + 0.045, y0],
      [o + 0.045, y0 - 0.15],
    ]);
  }
  if (it.end) bufferStop(mb, P.at(s1 - 0.3), 0, 1, -0.62, lod);
}

const CONT = [0x4f8fc0, 0xd9694f, 0x5aa88f, 0xe3b04b, 0xe9ecec, 0x8a6fae, 0xc9584f];
const container = (mb, x, y, z, k, lod) => {
  mb.use(pick(CONT, k, 5), M.CONTAINER).box(x - 6.05, y, z - 1.2, x + 6.05, y + 2.55, z + 1.2, 'xXYzZ');
  if (!lod) mb.use(0xf4f4f0, M.PLAIN).box(x - 1.5, y + 1.5, z + 1.2, x + 1.5, y + 2.1, z + 1.225, 'xXyYZ');
};
/** One thing of a yard. */
export function yardThing(mb, gr, out, it, lod, h) {
  const y = h(it.x, it.z),
    k = it.k || 0;
  const at = (yy) =>
    mb
      .push()
      .translate(it.x, yy, it.z)
      .rotateY(it.yaw || 0);
  /** a paved slab of the ground mesh, at the place of the thing (mb already stands there) */ const slab = (
    yy,
    hex,
    ...b
  ) => {
    if (lod === 2) {
      mb.use(hex, M.ASPHALT).box(...b);
      return;
    }
    gr.push()
      .translate(it.x, yy, it.z)
      .rotateY(it.yaw || 0);
    gr.use(hex, M.ASPHALT).box(...b);
    gr.pop();
  };
  if (it.t === 'car') {
    const yaw = it.yaw + (it.flip ? -Math.PI / 2 : Math.PI / 2),
      rail0 = it.y + BED - drop(it.i);
    if (lod < 2) out.inst('train_' + it.id, it.x, rail0, it.z, yaw, 1, k % 255);
    else {
      at(rail0);
      mb.use(0xd5dbe0, M.PLAIN)
        .box(-it.len / 2 + 0.3, 0.9, -1.4, it.len / 2 - 0.3, 3.7, 1.4, 'xXYzZ')
        .pop();
    }
    return;
  }
  if (it.t === 'fence') {
    if (lod === 2) return;
    const c = Math.cos(it.yaw),
      s = Math.sin(it.yaw),
      w = it.w / 2,
      n = Math.max(1, Math.round(it.w / 10)),
      G = Array.from(
        { length: n + 1 },
        (_, i) => h(it.x + c * (-w + (i * it.w) / n), it.z - s * (-w + (i * it.w) / n)) - y,
      );
    at(y);
    for (let i = 0; i < n; i++) {
      const a = -w + (i * it.w) / n,
        b = a + it.w / n,
        p = [
          [a, G[i] + 0.1, 0],
          [b, G[i + 1] + 0.1, 0],
          [b, G[i + 1] + 2.1, 0],
          [a, G[i] + 2.1, 0],
        ];
      mb.use(C.fence, M.MESH).quad(...p);
      mb.quad(p[1], p[0], p[3], p[2]);
      if (!lod) {
        mb.use(0xb9c6c0, M.PLAIN);
        for (const t of [0, 0.25, 0.5, 0.75]) {
          const x = a + (b - a) * t,
            g = G[i] + (G[i + 1] - G[i]) * t;
          mb.box(x - 0.035, g - 0.3, -0.05, x + 0.035, g + 2.3, 0.05);
        }
      }
    }
    mb.pop();
    return;
  }
  if (it.t === 'mast') {
    if (lod === 2) return;
    at(y);
    mb.use(0xbcc7ce, M.METAL_PANEL).cyl(0, -0.4, 0, 0.26, 18.4, lod ? 5 : 8, { r1: 0.13, cap: false });
    mb.use(0x8d99a6, M.PLAIN).box(-1.3, 17.7, -0.1, 1.3, 17.9, 0.1);
    mb.use(0xfff2cf, M.EMISSIVE, 170);
    for (const s of [1, -1])
      for (const x of [-0.95, 0, 0.95])
        mb.box(x - 0.28, 17.35, s > 0 ? 0.14 : -0.5, x + 0.28, 17.68, s > 0 ? 0.5 : -0.14);
    if (!lod) {
      mb.use(0x9aa6b1, M.PLAIN);
      mb.cyl(0, -0.2, 0, 0.55, 0.5, 8);
      for (let i = 1; i < 34; i++) mb.box(-0.16, i * 0.5, 0.26, 0.16, i * 0.5 + 0.04, 0.32);
    }
    mb.pop();
    return;
  }
  if (it.t === 'gantry') {
    if (lod === 2) return;
    const d = it.d / 2,
      Y = it.y + BED + 6.1,
      w = 0.15;
    at(0);
    mb.use(0xb4c0ca, M.METAL_PANEL);
    for (const s of [1, -1]) mb.box(-w / 2, y - 0.4, s * d - w / 2, w / 2, Y + 0.45, s * d + w / 2, 'xXYzZ');
    if (lod) mb.box(-0.09, Y, -d + 0.1, 0.09, Y + 0.3, d - 0.1, 'xXyY');
    else {
      mb.box(-0.06, Y + 0.3, -d + 0.09, 0.06, Y + 0.4, d - 0.09, 'xXyY');
      mb.box(-0.06, Y, -d + 0.09, 0.06, Y + 0.08, d - 0.09, 'xXyY');
      const n = Math.round((2 * d) / 1.1);
      for (let i = 0; i < n; i++) {
        const a = -d + 0.12 + ((2 * d - 0.24) * i) / n,
          b = a + (2 * d - 0.24) / n;
        mb.beam([0, Y + (i & 1 ? 0.3 : 0.08), a], [0, Y + (i & 1 ? 0.08 : 0.3), b], 0.05, 0.05, false);
      }
    }
    mb.pop();
    return;
  }
  if (it.t === 'hall') {
    hall(mb, it, lod, y, k);
    return;
  }
  if (it.t === 'pad') {
    const w = it.w / 2,
      d = it.d / 2,
      p = it.y + 0.3;
    at(p);
    slab(p, 0xb4b8bd, -w, -1.1, -d, w, 0, d, 'xXYzZ');
    for (let c = 0; c < Math.floor(it.w / 13.5); c++)
      for (let r = 0; r < Math.floor((it.d - 11) / 2.9); r++) {
        const q = hash01(k, c, r),
          n = q < 0.25 ? 0 : q < 0.6 ? 1 : q < 0.88 ? 2 : 3,
          x = -w + 7.2 + c * 13.5,
          z = -d + 2.4 + r * 2.9;
        for (let l = 0; l < n; l++) container(mb, x, l * 2.59 + 0.02, z, hashN(k, c, r, l), lod);
      }
    if (it.crane) crane(mb, it.d, lod);
    mb.pop();
    return;
  }
  const S = -(it.s || 1);
  at(y);
  if (S < 0) mb.rotateY(Math.PI); // +z looks into the yard
  if (it.t === 'office') {
    const n = 2 + (k % 3),
      H = 0.35 + n * 3.4,
      w = pick([0xf4efe4, 0xe9e4da, 0xdfe7ea], k);
    mb.use(0xc9c9c4, M.CONCRETE).box(-15.2, -1, -5.2, 15.2, 0.35, 5.2, 'xXYzZ');
    mb.facadeBox(
      -15,
      -5,
      15,
      5,
      0.35,
      H,
      lod === 2 ? M.WIN_RIBBON : { f: M.WIN_RIBBON, b: M.WIN_PUNCHED, l: M.PLASTER, r: M.PLASTER },
      3.2,
      3.4,
      w,
    );
    mb.use(0xb9c0c2, M.ROOF_FLAT).box(-15.2, H, -5.2, 15.2, H + 0.5, 5.2, 'xXyYzZ');
    if (lod < 2) {
      mb.use(0x8fb7c9, M.PLAIN).box(-2, 2.9, 5.02, 2, 3.05, 6.8, 'xXyYZ');
      mb.use(0xdde3e4, M.LOUVER).box(5, H + 0.5, -2, 8.4, H + 2.1, 1.4, 'xXYzZ');
      mb.use(0xc8d2d6, M.METAL_PANEL).cyl(-8, H + 0.5, 0, 1.3, 2.2, 10);
    }
  } else if (it.t === 'shed') {
    mb.facadeBox(
      -12,
      -6,
      12,
      6,
      -0.6,
      5.4,
      { f: lod ? M.CORRUGATED : M.SHUTTER, b: M.CORRUGATED, l: M.CORRUGATED, r: M.CORRUGATED },
      4,
      6,
      pick([0xc7d6da, 0xe2ddcf, 0xb9cdb9], k),
    );
    mb.use(pick([0x5f87a5, 0x9c6a5a, 0x6f8f7d], k, 1), M.ROOF_METAL);
    mb.gable(-12, -6, 12, 6, 5.4, 1.5, { axis: 'x', over: 0.5, gableHex: 0xd5dcdc, gableMat: M.CORRUGATED });
  } else if (it.t === 'substation') {
    mb.use(0xc9c9c4, M.CONCRETE).box(-8.5, -0.8, -6, 8.5, 0.12, 6, 'xXYzZ');
    mb.use(0xdcd9cf, M.PLASTER).box(-7.5, 0.12, -5, -1.5, 3.9, 1, 'xXYzZ');
    mb.use(0x9fb0b6, M.LOUVER);
    for (const x of [2.2, 5.8]) mb.box(x - 1.1, 0.12, -3.6, x + 1.1, 2.7, 0.2, 'xXYzZ');
    if (!lod) {
      mb.use(0xbf7f5f, M.PLAIN);
      for (const x of [2.2, 5.8]) for (const z of [-3, -1.7, -0.4]) mb.cyl(x, 2.7, z, 0.13, 0.9, 6);
      mb.use(0xa8b3bb, M.METAL_PANEL);
      for (const x of [0.4, 7.8]) mb.box(x - 0.1, 0.12, 2.9, x + 0.1, 6.2, 3.1);
      mb.box(0.5, 5.9, 2.92, 7.7, 6.1, 3.08, 'yYzZ');
    }
    if (lod < 2) {
      mb.use(C.fence, M.MESH);
      for (const [a, b] of [
        [
          [-8.4, -5.9],
          [8.4, -5.9],
        ],
        [
          [8.4, -5.9],
          [8.4, 5.9],
        ],
        [
          [8.4, 5.9],
          [-8.4, 5.9],
        ],
        [
          [-8.4, 5.9],
          [-8.4, -5.9],
        ],
      ]) {
        mb.quad([a[0], 0.14, a[1]], [b[0], 0.14, b[1]], [b[0], 2.1, b[1]], [a[0], 2.1, a[1]]);
        mb.quad([b[0], 0.14, b[1]], [a[0], 0.14, a[1]], [a[0], 2.1, a[1]], [b[0], 2.1, b[1]]);
      }
    }
  } else if (it.t === 'carpark' || it.t === 'truckpark') {
    const w = it.t === 'carpark' ? 16.5 : 19.5,
      d = 8.8;
    slab(y, 0xa4a9b0, -w, -0.8, -d, w, 0.1, d, 'xXYzZ');
    if (lod < 2) {
      mb.pop();
      const c = Math.cos(it.yaw || 0),
        s = Math.sin(it.yaw || 0),
        truck = it.t !== 'carpark',
        st = truck ? 4.2 : 2.7,
        n = Math.floor((2 * w - 2) / st);
      for (const r of truck ? [0] : [-6, 6])
        for (let i = 0; i < n; i++) {
          if (hash01(k, i, r) < 0.3) continue;
          const u = -w + 1 + (i + 0.5) * st,
            v = r;
          out.inst(
            truck ? 'truck_kei' : pick(['car_sedan', 'car_kei', 'car_wagon', 'car_compact', 'car_suv'], k, i + r),
            it.x + u * c + v * s,
            y + 0.1,
            it.z - u * s + v * c,
            (it.yaw || 0) + (hash01(k, i, r, 2) < 0.5 ? 0 : Math.PI),
            1,
            hashN(k, i, r) % 255,
          );
        }
      return;
    }
  } else if (it.t === 'trailers') {
    slab(y, 0xa9afb6, -20.5, -0.8, -8.6, 20.5, 0.1, 8.6, 'xXYzZ');
    if (lod < 2) {
      if (!lod) {
        mb.use(0xf2f2ee, M.PLAIN);
        for (let i = 0; i <= 10; i++) mb.box(-20 + i * 4 - 0.07, 0.1, -8, -20 + i * 4 + 0.07, 0.13, 8, 'Y');
      }
      mb.pop();
      const c = Math.cos(it.yaw || 0),
        s = Math.sin(it.yaw || 0);
      for (let i = 0; i < 10; i++) {
        const q = hash01(k, i, 3);
        if (q < 0.28) continue;
        const u = -18 + i * 4;
        out.inst(
          pick(['truck_trailer', 'truck_container', 'truck_flatbed', 'truck_wing', 'truck_container'], k, i),
          it.x + u * c,
          y + 0.1,
          it.z - u * s,
          (it.yaw || 0) + (hash01(k, 5) < 0.5 ? 0 : Math.PI),
          1,
          hashN(k, i) % 255,
        );
      }
      return;
    }
    for (let i = 0; i < 10; i++)
      if (hash01(k, i, 3) >= 0.28) {
        mb.use(pick(CONT, k, i), M.CONTAINER).box(-19.2 + i * 4, 0.1, -6, -16.8 + i * 4, 3.6, 6, 'xXYzZ');
      }
  } else if (it.t === 'sleepers') {
    if (lod < 2)
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 2; j++) {
          const x = -5.4 + i * 4.2,
            z = -2.4 + j * 3.4,
            n = 2 + (hashN(k, i, j) % 4);
          mb.use(j ? 0xc9c4b8 : 0x9c8a74, j ? M.CONCRETE : M.WOOD).box(x, -0.3, z, x + 2.6, n * 0.32, z + 2.1, 'xXYzZ');
          if (!lod) {
            mb.use(0x8d99a6, M.PLAIN);
            for (const q of [0.5, 2.0])
              mb.box(x + q, n * 0.32, z - 0.05, x + q + 0.1, n * 0.32 + 0.08, z + 2.15, 'xXYzZ');
          }
        }
  } else if (it.t === 'stack') {
    mb.use(0xb4b8bd, M.ASPHALT).box(-14, -0.8, -8, 14, 0.1, 8, 'xXYzZ');
    for (const x of [-6.7, 6.7])
      for (let r = 0; r < 5; r++) {
        const n = hashN(k, r, Math.round(x)) % 4;
        for (let l = 0; l < n; l++)
          container(mb, x, 0.12 + l * 2.59, -5.9 + r * 2.95, hashN(k, r, l, Math.round(x)), lod);
      }
  }
  mb.pop();
  if (it.t === 'trees' && lod < 2)
    for (let i = 0; i < 4; i++) {
      const u = -6.6 + i * 4.4,
        c = Math.cos(it.yaw || 0),
        s = Math.sin(it.yaw || 0),
        x = it.x + u * c,
        z = it.z - u * s;
      out.inst(pick(['tree_zelkova', 'tree_camphor'], k), x, h(x, z), z, i, 0.8 + 0.1 * (i % 3), i * 40);
    }
}
/** Depot hall: the tracks run through it. Columns and walls stand in the gaps beside the outer tracks, monitor roof with glass bands. */
function hall(mb, it, lod, g, k) {
  const w = it.w / 2,
    d = it.d / 2,
    y = it.y - 0.02,
    H = 7.6,
    wall = pick([0xc6d5dc, 0xdfd9c8, 0xb8cfc4], k),
    n = Math.round(it.w / 7.5),
    p = it.w / n;
  mb.push()
    .translate(it.x, y, it.z)
    .rotateY(it.yaw || 0);
  mb.setSeed(k & 255);
  const gg = Math.min(0, g - y) - 0.8;
  for (const s of [1, -1]) {
    mb.use(wall, M.WIN_INDUSTRIAL);
    if (s > 0) {
      mb.facade(-w, d + 0.14, w, d + 0.14, 1.4, H, M.WIN_INDUSTRIAL, p, H - 1.4, wall);
      mb.use(0xb9c2c4, M.CONCRETE).box(-w, gg, d - 0.1, w, 1.4, d + 0.14, 'xXzZ');
      mb.use(wall, M.CORRUGATED).quad([w, 1.4, d - 0.1], [-w, 1.4, d - 0.1], [-w, H, d - 0.1], [w, H, d - 0.1]);
    } else {
      mb.facade(w, -d - 0.14, -w, -d - 0.14, 1.4, H, M.WIN_INDUSTRIAL, p, H - 1.4, wall);
      mb.use(0xb9c2c4, M.CONCRETE).box(-w, gg, -d - 0.165, w, 1.4, -d + 0.1, 'xXzZY');
      mb.use(wall, M.CORRUGATED).quad([-w, 1.4, -d + 0.1], [w, 1.4, -d + 0.1], [w, H, -d + 0.1], [-w, H, -d + 0.1]);
    }
    mb.use(wall, M.CORRUGATED);
    for (const x of [w, -w]) {
      const a = s > 0 ? d - 0.1 : -d - 0.14,
        b = a + 0.24;
      x > 0
        ? mb.quad([x, 1.4, b], [x, 1.4, a], [x, H, a], [x, H, b])
        : mb.quad([x, 1.4, a], [x, 1.4, b], [x, H, b], [x, H, a]);
    }
  }
  const rise = d * 0.22,
    P = (z) => H + rise * (1 - Math.abs(z) / (d + 0.6));
  mb.use(pick([0x8fa9b8, 0xb08f80, 0x88a596], k, 1), M.ROOF_METAL);
  const m = 2.4; // roof: two slopes and a raised monitor
  for (const s of [1, -1]) {
    const a = [s * (d + 0.6), P(d + 0.6)],
      b = [s * m, P(m)],
      q = [
        [-w - 0.8, a[1], a[0]],
        [w + 0.8, a[1], a[0]],
        [w + 0.8, b[1], b[0]],
        [-w - 0.8, b[1], b[0]],
      ];
    s > 0 ? mb.quad(...q) : mb.quad(q[1], q[0], q[3], q[2]);
    const l = q.map((v) => [v[0], v[1] - 0.25, v[2]]);
    mb.use(0xd8dfe2, M.CORRUGATED);
    s > 0 ? mb.quad(l[1], l[0], l[3], l[2]) : mb.quad(...l);
    mb.use(0x7f93a1, M.PLAIN);
    s > 0 ? mb.quad(l[0], l[1], q[1], q[0]) : mb.quad(l[1], l[0], q[0], q[1]);
    mb.use(0xcfe6ee, M.WIN_INDUSTRIAL);
    const u0 = -w + 2,
      u1 = w - 2,
      t = P(m) + 1.3;
    s > 0
      ? mb.facade(u0, m, u1, m, P(m) - 0.2, t, M.WIN_RIBBON, 3, 1.5, 0xdfe6e8)
      : mb.facade(u1, -m, u0, -m, P(m) - 0.2, t, M.WIN_RIBBON, 3, 1.5, 0xdfe6e8);
    mb.use(pick([0x8fa9b8, 0xb08f80, 0x88a596], k, 1), M.ROOF_METAL);
  }
  mb.box(-w + 1.5, P(m) + 1.3, -m - 0.5, w - 1.5, P(m) + 1.55, m + 0.5);
  mb.use(wall, M.CORRUGATED);
  for (const x of [-w + 2, w - 2]) {
    const q = [
      [x, P(m) - 0.2, m],
      [x, P(m) - 0.2, -m],
      [x, P(m) + 1.3, -m],
      [x, P(m) + 1.3, m],
    ];
    x > 0 ? mb.quad(...q) : mb.quad(q[1], q[0], q[3], q[2]);
  }
  // gables above the doors, with door numbers
  for (const s of [1, -1]) {
    const x = s * (w + 0.02),
      pts = [
        [-d - 0.14, 5.9],
        [d + 0.14, 5.9],
        [d + 0.14, P(d + 0.14) - 0.27],
        [m, P(m) - 0.27],
        [-m, P(m) - 0.27],
        [-d - 0.14, P(d + 0.14) - 0.27],
      ];
    mb.use(wall, M.CORRUGATED);
    for (const [xx, f] of [
      [x, s],
      [x - s * 0.2, -s],
    ])
      for (let i = 1; i < pts.length - 1; i++) {
        const t = [pts[0], pts[i], pts[i + 1]].map((q) => [xx, q[1], q[0]]);
        f > 0 ? mb.tri(t[2], t[1], t[0]) : mb.tri(...t);
      }
    mb.use(wall, M.PLAIN).quad(
      ...(s > 0
        ? [
            [x - 0.2, 5.9, -d - 0.14],
            [x, 5.9, -d - 0.14],
            [x, 5.9, d + 0.14],
            [x - 0.2, 5.9, d + 0.14],
          ]
        : [
            [x, 5.9, -d - 0.14],
            [x + 0.2, 5.9, -d - 0.14],
            [x + 0.2, 5.9, d + 0.14],
            [x, 5.9, d + 0.14],
          ]),
    );
    if (lod) continue;
    for (let i = 0; i < it.vs.length; i++) {
      const v = it.vs[i];
      mb.use(0xf3c843, M.PLAIN).box(
        s > 0 ? x : x - 0.08,
        6.2,
        v - 0.5,
        s > 0 ? x + 0.08 : x,
        7.0,
        v + 0.5,
        s > 0 ? 'XyYzZ' : 'xyYzZ',
      );
      mb.use(0x35425c, M.PLAIN);
      for (let j = 0; j <= i % 5; j++)
        mb.box(
          s > 0 ? x + 0.08 : x - 0.11,
          6.35,
          v - 0.36 + j * 0.16,
          s > 0 ? x + 0.11 : x - 0.08,
          6.85,
          v - 0.28 + j * 0.16,
          s > 0 ? 'XyYzZ' : 'xyYzZ',
        );
    }
  }
  if (!lod) {
    mb.use(0xa9b7c0, M.METAL_PANEL);
    for (let i = 1; i < n; i++) {
      const x = -w + i * p;
      for (const s of [1, -1])
        mb.box(x - 0.14, 0, s > 0 ? d - 0.36 : -d + 0.12, x + 0.14, H - 0.1, s > 0 ? d - 0.12 : -d + 0.36, 'xXzZ');
      mb.box(x - 0.1, H - 0.4, -d + 0.36, x + 0.1, H - 0.1, d - 0.36, 'xXyY');
      if (i % 2) {
        mb.use(0xfff4d6, M.EMISSIVE, 150);
        for (const v of it.vs) mb.box(x - 0.9, H - 0.56, v + 2.05, x + 0.9, H - 0.46, v + 2.2, 'xXyzZ');
        mb.use(0xa9b7c0, M.METAL_PANEL);
      }
    }
  }
  mb.pop();
}
/** Gantry crane over a loading platform and the tracks beside it. Origin: middle of the platform, floor level. */
function crane(mb, d, lod) {
  const z = d / 2 - 0.9,
    H = 12.5;
  mb.use(0xe8a13a, M.METAL_PANEL);
  for (const s of [1, -1]) {
    for (const x of [-5, 5]) mb.beam([x, 0.8, s * z], [x * 0.5, H, s * z], 0.6, 0.6, false);
    mb.box(-5.8, 0.25, s * z - 0.45, 5.8, 0.85, s * z + 0.45);
  }
  for (const x of [-2.4, 2.4]) mb.box(x - 0.5, H, -z - 5, x + 0.5, H + 1.5, z + 5);
  if (lod === 2) return;
  mb.use(0xf3f1ea, M.METAL_PANEL).box(-1.8, H - 0.6, -2.2, 1.8, H + 2.2, 1.4);
  mb.use(0x7fb4cc, M.PLAIN).box(-0.9, H - 2.6, 1.5, 0.9, H - 0.7, 3.1);
  mb.use(0x55637c, M.PLAIN);
  for (const x of [-1.2, 1.2])
    for (const q of [-1.6, 0.8]) mb.box(x - 0.04, 6.4, q - 0.04, x + 0.04, H - 0.6, q + 0.04, 'xXzZ');
  mb.use(0xe8604f, M.METAL_PANEL).box(-3.05, 6.0, -1.8, 3.05, 6.4, 1.0);
}
/** Contact wires over a straight or gently curved piece of yard track. */
export function yardWire(mb, it) {
  const P = new Path({ p: it.p, pre: it.pre, post: it.post, kind: 'freight', tracks: 1 });
  if (!P.ok) return;
  mb.use(C.wire, M.PLAIN);
  let q = null;
  for (const r of P.run(it.pre ? 0 : 17, P.s1 - (it.end ? 6 : 0))) {
    const n = [r.x, r.y + 5.55, r.z];
    if (q) {
      mb.beam(q, n, 0.035, 0.035, false);
      mb.beam([q[0], q[1] + 0.5, q[2]], [n[0], n[1] + 0.5, n[2]], 0.03, 0.03, false);
    }
    q = n;
  }
}
