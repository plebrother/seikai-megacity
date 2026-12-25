// Worker of verify/checks/timetable.mjs. Two kinds of jobs: 'line' follows every train of one line for the whole time, 'hit' looks for trains that touch, all lines together.
import { buildNetwork, position, carPose, lateral, platformSide, passingLoops } from '../core/railops.js';
import * as K from './rail-kit.mjs';
const { hyp } = K;
let net,
  L,
  W = 2.9;
/** Body widths (m); half of the height difference below which two cars touch is taken from the loading gauge. */
export const WIDTH = { hsr: 3.35, tram: 2.45, mountain: 2.6, funicular: 2.5, monorail: 2.98, metro: 2.8 };
const TALL = 3.9;
export function init(s) {
  net = buildNetwork(s.rail);
  L = new Map(s.rail.lines.map((l) => [l.id, new K.Line(l)]));
  for (const p of s.plant || []) {
    const t = net.byId.get(p.train);
    if (p.late) t.t0 += p.late;
    if (p.shift) for (const c of (t.cars = t.cars.map((q) => ({ ...q })))) c.off += p.shift;
  } // planted faults, see checks/timetable.mjs
}
export const job = (j, s) => (j.k === 'line' ? line(j, s) : hits(j));

function line({ id, end, lcs }) {
  const op = net.lines.get(id),
    l = L.get(id),
    bad = [],
    m = {
      id,
      kind: op.kind,
      trains: op.trains.length,
      vmax: 0,
      lat: 0,
      dwell: [1e9, 0],
      turn: [1e9, 0],
      doors: 0,
      dist: 0,
      time: 0,
      minGap: 1e9,
      stop: 0,
      grade: 0,
    },
    w = WIDTH[op.kind] || W,
    freight = op.kind === 'freight';
  const note = (what, x, z, v, lim, sev = 1) => {
    const o = bad.find((b) => b.what === what && hyp(b.at[0] - x, b.at[1] - z) < 150);
    if (o) {
      o.n++;
      if (sev > o.sev) Object.assign(o, { v, sev });
    } else if (bad.length < 60) bad.push({ what, at: [x, z], v, lim, sev, n: 1 });
  };
  // curvature of the track every 10 m, over a chord as long as the bogie distance of three cars; the drawn polyline has points every 25 m
  const D = 10,
    n = Math.ceil(l.L / D) + 1,
    tr = l.off.length,
    h = { tram: 9, mountain: 18, funicular: 18, hsr: 60 }[op.kind] || 30,
    rad = Array.from({ length: tr }, (_, i) =>
      Float32Array.from({ length: n }, (_, k) => {
        const s = Math.min(l.L, k * D);
        if (!l.closed && (s < h || s > l.L - h)) return 1e9;
        return K.radius(l.track(i, s - h), l.track(i, s), l.track(i, s + h));
      }),
    );
  const calls = new Map(),
    key = (o) => o.at.i * 2 + (o.dir > 0 ? 1 : 0),
    O = op.trains.map(() => ({})),
    Q = op.trains.map(() => null),
    X = lcs.map((c) => ({ ...c, closed: 0 })),
    xw = [...(op.services || [])].flatMap((v) => [v.xA, v.xB]).filter(Boolean),
    wander = (s) => xw.some((x) => s > x[0] - 5 && s < x[1] + 5);
  for (let t = 0; t <= end; t++) {
    const T = [];
    op.trains.forEach((q, i) => {
      const o = O[i],
        b = Q[i],
        half = q.len / 2;
      position(op, q, t, o);
      const at = l.at(o.s),
        on = o.state !== 'off';
      if (b) {
        // appears and disappears only beyond the edge of the map, moves without jumps
        if (on !== b.on) {
          const p = on ? at : l.at(b.s);
          if (Math.max(Math.abs(p.x), Math.abs(p.z)) < 23700)
            note(
              'train appears or disappears inside the city',
              p.x,
              p.z,
              Math.round(Math.max(Math.abs(p.x), Math.abs(p.z))),
              'edge of the map',
              6,
            );
        }
        if (on && b.on) {
          const d = Math.abs(l.near(o.s - b.s));
          if (d > Math.max(o.v, b.v) + 1.2) note('train jumps', at.x, at.z, d, Math.max(o.v, b.v) + 1.2, 6);
          if (Math.abs(o.v - b.v) > 1.45) note('acceleration', at.x, at.z, Math.abs(o.v - b.v), 1.4, 2);
          m.dist += d;
          m.time++;
          if (Math.abs(b.off - lateral(op, q.sv, o.dir, o.s)) > (op.kind === 'tram' ? 0.24 : 0.12) * d + 0.35)
            note('train jumps sideways', at.x, at.z, Math.abs(b.off - lateral(op, q.sv, o.dir, o.s)), 0.35, 5);
        }
      }
      if (on) {
        m.vmax = Math.max(m.vmax, o.v);
        if (o.v > 4) m.grade = Math.max(m.grade, Math.abs(at.g));
        const k = q.sv.single ? 0 : o.dir > 0 ? q.sv.up : q.sv.down;
        if (t % 3 === 0 && o.v > 3 && op.kind !== 'funicular')
          for (let u = -half; u <= half; u += Math.max(10, half / 4)) {
            const s = l.wrap(o.s + u);
            if (s < 0 || s > l.L || wander(s)) continue;
            const r = rad[Math.min(k, tr - 1)][Math.round(s / D)],
              a = (o.v * o.v) / r;
            if (a > m.lat) {
              m.lat = a;
              m.latAt = [Math.round(at.x), Math.round(at.z)];
            }
            const lim = op.kind === 'hsr' ? (o.v < 56 ? 2.4 : 1.8) : 1.8;
            if (a > lim * 1.1) note('too fast for the curve', at.x, at.z, a, lim, a / lim);
          }
      }
      if (on && o.at && (o.state === 'dwell' || o.state === 'turn')) {
        const S = l.sta[o.at.i],
          fresh = !b || !b.on || b.state !== o.state || b.ai !== o.at.i || b.dir !== o.dir;
        if (fresh) {
          const full = o.left + (b && b.on ? 0 : 1e9),
            side = platformSide(op, o);
          if (full < 1e6) {
            const r = o.state === 'dwell' ? m.dwell : m.turn;
            r[0] = Math.min(r[0], full);
            r[1] = Math.max(r[1], full);
          }
          const e = l.near(o.s - S.s),
            out = Math.max(...q.cars.map((c) => Math.abs(e + c.off) + c.len / 2)) - S.len / 2;
          m.stop = Math.max(m.stop, Math.abs(e));
          if (!freight && out > 0.6) note(`train reaches beyond the platform: ${S.name}`, S.x, S.z, out, 0.6, 5);
          if (!freight) {
            const d = lateral(op, q.sv, o.dir, o.s),
              P = l.platforms(o.at.i),
              g = side
                ? Math.min(...P.map((p) => (side > 0 ? p.lo - d : d - p.hi)).map((v) => (v > 0 ? v - w / 2 : 99)))
                : 99;
            if (!side) note(`stops without a platform: ${S.name}`, S.x, S.z, 'doors stay shut', 'platform', 4);
            else if (!(g > -0.02 && g < 0.45))
              note(`doors open beside no platform: ${S.name}`, S.x, S.z, g, '0 .. 0.45', 5);
            else {
              m.doors++;
              const c = calls.get(key(o)) || [];
              c.push(t);
              calls.set(key(o), c);
              if (o.state === 'turn') {
                const r = o.at.i * 2 + (o.dir > 0 ? 0 : 1),
                  z = calls.get(r) || [];
                z.push(t);
                calls.set(r, z);
              }
            }
          }
        }
      }
      if (on) T.push({ q, o, half, off: lateral(op, q.sv, o.dir, o.s) });
      Q[i] = { on, s: o.s, v: o.v, dir: o.dir, state: o.state, ai: o.at?.i, off: lateral(op, q.sv, o.dir, o.s) };
      for (const c of X)
        if (on) {
          const d = l.near(c.s - o.s) * o.dir;
          if (d < half + Math.max(20, o.v * 27) && d > -half - 8 && !(o.v === 0 && d > half + 20)) c.now = 1;
        }
    });
    for (const c of X) {
      c.closed += c.now || 0;
      c.now = 0;
    }
    // the train behind can always stop before the place where the tail of the next one is now: service brake 0.8 m/s2 less the pull of the slope, 5 s reaction, 30 m margin
    if (t % 2 === 0 && op.kind !== 'funicular')
      for (const a of T) {
        let g = 1e9,
          B = null;
        for (const b of T) {
          if (b === a || Math.abs(b.off - a.off) > 1.6) continue;
          const d = l.near(b.o.s - a.o.s) * a.o.dir;
          if (d > 0 && d - a.half - b.half < g) {
            g = d - a.half - b.half;
            B = b;
          }
        }
        if (!B) continue;
        m.minGap = Math.min(m.minGap, g);
        const p = l.at(a.o.s),
          need =
            a.o.v < 0.3
              ? 3
              : (op.kind === 'tram' ? 8 : a.o.v * 5 + 30) +
                (a.o.v * a.o.v) / 2 / Math.max(0.35, (op.kind === 'freight' ? 0.45 : 0.8) - Math.abs(p.g) * 9.81);
        if (g < need) {
          const front = l.at(a.o.s + a.o.dir * (a.half + g / 2));
          const loops = passingLoops(op).some((x) => a.o.s > x.s0 - 400 && a.o.s < x.s3 + 400);
          if (B.o.dir !== a.o.dir && (a.o.next || loops)) {
            const stop = a.o.next ? Math.abs(l.near(a.o.next.s - a.o.s)) : 0;
            if (stop + 5 < g) continue;
          }
          note(
            'trains closer than the braking distance',
            front.x,
            front.z,
            g,
            Math.round(need),
            3 + need / Math.max(1, g),
          );
        }
      }
  }
  // every platform served: at each stop a train in both directions, and the longest wait
  const A = l.sta.map((_, i) => i).filter((i) => !freight && (op.kind !== 'funicular' || l.sta[i].name));
  let wait = 0,
    waitAt = null,
    shortest = 1e9;
  for (const i of A)
    for (const d of [0, 1]) {
      const c = calls.get(i * 2 + d) || [],
        S = l.sta[i],
        last = !l.closed && ((i === l.sta.length - 1 && d === 1 && !l.open1) || (i === 0 && d === 0 && !l.open0));
      if (!c.length) {
        if (
          last ||
          (!l.closed &&
            ((i === 0 && !l.open0) || (i === l.sta.length - 1 && !l.open1)) &&
            (calls.get(i * 2 + 1 - d) || []).length)
        )
          continue;
        note(
          `station never served ${l.closed ? (d ? 'by the outer loop' : 'by the inner loop') : d ? 'up' : 'down'}: ${S.name}`,
          S.x,
          S.z,
          0,
          1,
          7,
        );
        continue;
      }
      for (let k = 1; k < c.length; k++) {
        shortest = Math.min(shortest, c[k] - c[k - 1]);
        if (c[k] - c[k - 1] > wait) {
          wait = c[k] - c[k - 1];
          waitAt = S;
        }
      }
    }
  return {
    m: { ...m, wait, waitAt: waitAt && [waitAt.x, waitAt.z, waitAt.name], shortest, services: op.services.length },
    bad,
    X: X.map((c) => ({ ...c, share: c.closed / end })),
  };
}

/** Cars of different trains as rectangles seen from above; two that overlap at the same height went through each other. */
function hits({ from, to, step }) {
  const C = 40,
    N = 1300,
    head = new Int32Array(N * N).fill(-1),
    max = 6000,
    next = new Int32Array(max),
    F = new Float64Array(max * 8),
    who = new Array(max),
    out = new Map(),
    o = {},
    p = {};
  let least = 1e9,
    pairs = 0,
    cars = 0;
  for (let t = from; t < to; t += step) {
    const used = [];
    let n = 0;
    net.trains.forEach((tr) => {
      position(tr.op, tr, t, o);
      if (o.state === 'off') return;
      const w = WIDTH[tr.op.kind] || W;
      for (let i = 0; i < tr.cars.length; i++) {
        carPose(tr.op, tr, o, i, p);
        if (!p.on) continue;
        const x = p.x,
          z = p.z,
          c = Math.floor((z + 26000) / C) * N + Math.floor((x + 26000) / C);
        if (c < 0 || c >= N * N) continue;
        const k = n++,
          q = k * 8;
        F[q] = x;
        F[q + 1] = p.y;
        F[q + 2] = z;
        const l = hyp(p.fx, p.fz) || 1;
        F[q + 3] = p.fx / l;
        F[q + 4] = p.fz / l;
        F[q + 5] = tr.cars[i].len / 2 - 0.35;
        F[q + 6] = w / 2;
        who[k] = tr;
        // against everything already placed in the neighbouring cells
        for (let a = -1; a <= 1; a++)
          for (let b = -1; b <= 1; b++)
            for (let e = head[c + a * N + b]; e >= 0; e = next[e]) {
              if (who[e] === tr) continue;
              const r = e * 8,
                dy = Math.abs(F[r + 1] - F[q + 1]);
              if (dy > TALL) continue;
              pairs++;
              const dx = F[r] - x,
                dz = F[r + 2] - z;
              if (dx * dx + dz * dz > 900) continue;
              const g = gap(q, r, dx, dz);
              if (g < 0.02) {
                const id =
                    [who[e].op.id, tr.op.id].sort().join(' and ') + Math.round(x / 150) + ',' + Math.round(z / 150),
                  h = out.get(id);
                if (!h) out.set(id, { a: who[e].id, b: tr.id, x, z, t, g, n: 1 });
                else {
                  h.n++;
                  h.g = Math.min(h.g, g);
                }
              } else least = Math.min(least, g);
            }
        next[k] = head[c];
        head[c] = k;
        used.push(c);
      }
    });
    cars += n;
    for (const c of used) head[c] = -1;
  }
  return { hits: [...out.values()], least, pairs, cars };
  /** Free distance of two rectangles (separating axes, negative when they overlap). */
  function gap(q, r, dx, dz) {
    let best = -1e9;
    for (const [k, m] of [
      [q, r],
      [r, q],
    ]) {
      const ux = F[k + 3],
        uz = F[k + 4],
        c = Math.abs(F[m + 3] * ux + F[m + 4] * uz),
        s = Math.abs(F[m + 3] * uz - F[m + 4] * ux);
      best = Math.max(
        best,
        Math.abs(dx * ux + dz * uz) - F[k + 5] - F[m + 5] * c - F[m + 6] * s,
        Math.abs(dx * uz - dz * ux) - F[k + 6] - F[m + 5] * s - F[m + 6] * c,
      );
    }
    return best;
  }
}
