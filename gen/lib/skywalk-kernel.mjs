// Worker of stage 70: one job = one walkway network (skywalk-net.mjs chooses, skywalk-build.mjs measures) or the hillside escalator (skywalk-escalator.mjs).
import { loadRegistry } from '../../src/buildings/index.js';
import { hashStr } from '../../core/rng.js';
import { Env, DECK, ROOM } from './skywalk-env.mjs';
import { Facades, outward } from './skywalk-facade.mjs';
import { Net, cum, pt } from './skywalk-net.mjs';
import { Build, stairRun, SPAN, RISER, GOING, REST, FLIGHT } from './skywalk-build.mjs';
import { fitDoors } from './skywalk-fit.mjs';
import { hillEscalator } from './skywalk-escalator.mjs';

const { min, max, abs, hypot, ceil, floor, round, sin, cos, atan2 } = Math,
  r2 = (v) => round(v * 100) / 100,
  r3 = (v) => round(v * 1000) / 1000,
  q2 = (p) => p.map(r2),
  q3 = (p) => p.map(r3);
let reg, S;
export async function init(shared) {
  S = shared;
  reg = await loadRegistry();
}

export async function job({ kind, area, A }) {
  const t0 = performance.now(),
    log = [],
    env = new Env(A, S),
    res = { items: [], clear: [], doors: [], nets: [], log };
  try {
    const r = kind === 'hill' ? hillEscalator(env, area) : network(env, area, log);
    log.push(...(r.note || []));
    Object.assign(res, r, { log });
  } catch (e) {
    log.push(`${area.name}: ${e.stack || e}`);
  }
  log.push(`${area.name}: ${((performance.now() - t0) / 1000).toFixed(1)} s, ${res.items.length} pieces`);
  return res;
}
/** One or more networks of an area: when the streets do not let all buildings hang together, a second and third one is laid beside the first. */
function network(env, area, log) {
  const fac = new Facades(reg);
  let net = new Net(env, fac, area, new Set()),
    first = null;
  const all = { items: [], clear: [], doors: [], nets: [] };
  let left = area.n;
  if (DEBUG) {
    const N = {};
    for (const e of net.E) N[e.kind] = (N[e.kind] || 0) + 1;
    log.push(
      `  ${area.name}: chains ${net.chain.length} usable ${net.chain.filter((c) => c.ok).length} lines ${net.lines.length} buildings ${net.B.length} halls ${env.A.halls.length}/${net.ST.length} edges ${JSON.stringify(N)} not free ${JSON.stringify(net.why)}`,
    );
    const C = new Int32Array(net.V.length).fill(-1),
      Z = [];
    for (const v of net.V) {
      if (C[v.id] >= 0) continue;
      const Q = [v.id],
        c = Z.length,
        o = { v: 0, b: 0 };
      C[v.id] = c;
      while (Q.length) {
        const u = net.V[Q.pop()];
        o.v++;
        if (u.lot) o.b++;
        for (const e of u.E)
          for (const w of [e.a, e.b])
            if (C[w] < 0) {
              C[w] = c;
              Q.push(w);
            }
      }
      Z.push(o);
    }
    log.push(
      '    components ' +
        Z.sort((a, b) => b.b - a.b)
          .slice(0, 9)
          .map((o) => o.v + '/' + o.b)
          .join(' '),
    );
  }
  const wide = area.n >= 34;
  for (let k = 0; k < 5 && (left > 4 || (wide && k === 1)); k++) {
    const second = wide && k === 1,
      r = k
        ? single(env, second ? { ...area, hx: area.cx, hz: area.cz } : area, log, net, second ? max(left, 20) : left, k)
        : (({ net, first } = start(env, fac, area, log, net)), first);
    if (!r.net) break;
    if (r.net.lots.length < (k ? 5 : 3)) break;
    left -= r.net.lots.length;
    put(r, k);
  }
  function put(r, k) {
    all.items.push(...r.items);
    all.clear.push(...r.clear);
    all.doors.push(...r.doors);
    all.nets.push(r.net);
    for (const i of r.items) i.part = k;
    const P = [];
    for (const i of r.items)
      for (let n = 1; n < i.p.length; n++) {
        const a = i.p[n - 1],
          c = i.p[n],
          m = max(1, ceil(hypot(c[0] - a[0], c[2] - a[2]) / 4));
        for (let q = 0; q <= m; q++) P.push([a[0] + ((c[0] - a[0]) * q) / m, a[2] + ((c[2] - a[2]) * q) / m]);
      }
    net.close_off(P, new Set(r.net.lots), 14);
  }
  // halls that the big networks did not reach get a small one of their own
  for (const v of net.ST) {
    const nm = v.hall.name;
    if (all.nets.length > 4 || !v.E.length || all.nets.some((q) => q.halls.includes(nm))) continue;
    const r = single(env, { ...area, only: v.hall.id }, log, net, 14, 9);
    if (!r.net || r.net.lots.length < 4) continue;
    put(r, all.nets.length);
  }
  const f = fitDoors(all.items, reg, env);
  log.push(
    `  ${area.name}: ${f.moved} doors moved by some centimetres against flicker${f.left ? `, ${f.left} still flicker` : ''}`,
  );
  return all;
}
/** The first network of an area. With fewer than three ways down to the street it is laid again from other buildings and without a round bridge; the plan with the most stairs stays. */
function start(env, fac, area, log, net) {
  const skip = new Set();
  let best = { net, first: single(env, { ...area, skip }, log, net, area.n, 0) };
  const good = (r) => min(3, r.net?.stairs || 0) + (r.net?.lots.length || 0) / 1000;
  for (let i = 0; i < 4 && best.first.net && best.first.net.stairs < 3; i++) {
    if (best.first.root !== undefined) skip.add(best.first.root);
    const other = new Net(env, fac, area, new Set()),
      r = single(
        env,
        { ...area, skip: new Set(skip), ring: i % 2 ? area.ring : 0 },
        log,
        other,
        area.n - (i > 1 ? 3 : 0),
        0,
      );
    if (r.root !== undefined && i % 2) skip.add(r.root);
    if (r.net && r.net.lots.length >= area.n * 0.7 && good(r) > good(best.first)) best = { net: other, first: r };
  }
  return best;
}
const DEBUG = !!process.env.SKY_DEBUG;
function single(env, area, log, net, n, k) {
  let b = null,
    tree = null,
    best = null,
    last = null;
  const A = { ...area, n },
    TURNS = 26;
  net.area = A;
  for (let turn = 0; turn < TURNS; turn++) {
    if (!net.B.length) {
      log.push(`${area.name}: no building with a door`);
      break;
    }
    const c = choose(net, A, last);
    if (!c || c.tree.got.length < (area.only ? 5 : k ? 10 : 3)) {
      if (!k) log.push(`${area.name}: only ${c?.tree.got.length || 0} buildings in reach`);
      break;
    }
    last = c.id;
    tree = c.tree;
    b = new Build(net, tree, A, c.root);
    if (area.ring && !k) b.findRing();
    b.prune();
    let worst = b.level();
    if (!worst.length) {
      b.stairs();
      b.prune();
      b.stairs();
      b.prune();
      b.joints();
      if (b.fail) worst = [b.fail];
      else {
        b.runs();
        worst = b.clash();
        if (!worst.length) b.columns();
        for (const [gap, r, p, q] of b.log.long) {
          const n0 = worst.length;
          for (const e of r.list) if (e.e.kind !== 'door' && min(e.s1, q) - max(e.s0, p) > 5) worst.push(e.e);
          if (worst.length === n0) worst.push(...r.list.map((e) => e.e));
          if (DEBUG)
            log.push(
              `    span ${gap} of ${r.kind} L ${r2(r.L)} from ${r2(p)} to ${r2(q)} w ${r.w} class ${r.e.c?.cls ?? r.e.ln?.c.cls} ends ${r.A?.type}${r.A?.hub?.cols?.length ?? ''} ${r.B?.type}${r.B?.hub?.cols?.length ?? ''} at ${pt(
                r.P,
                r.S,
                max(0, min(r.L, (p + q) / 2)),
              )
                .slice(0, 2)
                .map(round)} marks ${r.marks.length}`,
            );
        }
      }
    }
    if (DEBUG)
      log.push(
        `  ${area.name} ${k} turn ${turn}: ${tree.got.filter((v) => b.adj(v).length).length} buildings, dropped ${worst.length} ${[...new Set(worst.map((e) => e.kind))].join(' ')}; stairs ${b.st?.length} of ${tree.sites.length} refused ${JSON.stringify(b.why)} ring ${b.log.ring} ${JSON.stringify(b.log.rw)} halls ${JSON.stringify(b.log.hall)}`,
      );
    if (!worst.length) {
      best = b;
      break;
    }
    if (turn === TURNS - 1) break;
    for (const e of new Set(worst)) net.drop(e);
  }
  if (!best) return {};
  best.tubes(k ? 2 : area.tubes || 0);
  return { ...output(best, env, A, net, tree, log), root: last };
}
/** Root and tree: the station hall or a big building close to the middle of the traffic from where most buildings and most stairs can be reached. */
function choose(net, area, last) {
  const id = (v) => v.lot?.id ?? v.hall.id,
    all = [...net.ST, ...net.B].filter(
      (v) => v.E.length && !area.skip?.has(id(v)) && (!area.only || id(v) === area.only),
    ),
    plant = (root) => {
      const tree = net.grow(root);
      net.close(tree, 2 + round(area.n / 6));
      net.sites(tree, ceil(area.n / 3) + 3);
      return { root, tree, id: id(root) };
    },
    val = (c, q) => (c.tree.got.length + 2.5 * min(5, c.tree.sites.length)) * (1 + q / 900);
  const old = last && all.find((v) => id(v) === last);
  if (old) {
    const c = plant(old);
    if (c.tree.got.length > area.n * 0.7) return c;
  }
  const C = all
    .map((v) => [v.prize * Math.exp(-hypot(v.x - area.hx, v.z - area.hz) / 220) * (v.hall ? 3 : 1), v])
    .sort((a, b) => b[0] - a[0] || a[1].id - b[1].id);
  let best = null;
  const seen = new Set();
  for (const [q, v] of C) {
    if (seen.size > 9) break;
    if (best?.c.tree.T.has(v.id) && !v.hall) continue;
    seen.add(v.id);
    const c = plant(v),
      s = val(c, q);
    if (!best || s > best.s) best = { s, c };
    if (c.tree.got.length >= area.n && c.tree.sites.length > 3) break;
  }
  return best?.c;
}

// ---------------------------------------------------------------------- output
/** The line with points at most m apart: boxes along a stair follow its slope. */
const fine = (p, m) =>
  p.flatMap((q, i) => {
    if (!i) return [q];
    const a = p[i - 1],
      n = max(1, ceil(hypot(q[0] - a[0], q[2] - a[2]) / m));
    return Array.from({ length: n }, (_, k) => a.map((v, j) => v + ((q[j] - v) * (k + 1)) / n));
  });
const steps = (ya, yb) => {
  const dy = yb - ya,
    n = max(1, ceil(abs(dy) / RISER - 0.02)),
    f = ceil(n / FLIGHT),
    out = [];
  let s = 0,
    y = ya,
    k = 0;
  for (let i = 0; i < f; i++) {
    const m = floor(((i + 1) * n) / f) - k;
    k += m;
    if (i) {
      s += REST;
      out.push([s, y]);
    }
    s += m * GOING;
    y = i === f - 1 ? yb : y + (dy * m) / n;
    out.push([s, y]);
  }
  return out;
};
const ramp = (ya, yb) => {
  const L = abs(yb - ya) * 12,
    n = 1 + floor((L - 0.2) / 10),
    out = [];
  let s = 0;
  for (let i = 0; i < n; i++) {
    if (i) {
      s += 1.5;
      out.push([s, ya + ((yb - ya) * i) / n]);
    }
    s += L / n;
    out.push([s, ya + ((yb - ya) * (i + 1)) / n]);
  }
  return out;
};
function output(b, env, area, net, tree, log) {
  const items = [],
    clear = [],
    doors = [],
    seed = hashStr(area.name),
    box = (P, w, y0, y1, m = 0.4) => {
      for (let i = 1; i < P.length; i++) {
        const a = P[i - 1],
          c = P[i],
          L = hypot(c[0] - a[0], c[2] - a[2]);
        if (L < 0.05) continue;
        clear.push({
          x: r2((a[0] + c[0]) / 2),
          z: r2((a[2] + c[2]) / 2),
          yaw: r3(atan2(c[0] - a[0], c[2] - a[2])),
          w: r2(w + 2 * m),
          d: r2(L + 0.6),
          y0: r2(min(a[1], c[1]) + y0),
          y1: r2(max(a[1], c[1]) + y1),
        });
      }
    },
    post = (x, z, y0, y1) => clear.push({ x: r2(x), z: r2(z), yaw: 0, w: 1.4, d: 1.4, y0: r2(y0), y1: r2(y1) });
  const lists = tree.got.filter((v) => v.lot && b.adj(v).length),
    halls = tree.got.filter((v) => v.hall && b.adj(v).length),
    stats = {
      name: area.name,
      x: r2(area.x),
      z: r2(area.z),
      lots: lists.map((v) => v.lot.id),
      halls: halls.map((v) => v.hall.name),
      spans: [],
      cols: 0,
      len: 0,
      ring: b.log.ring || 0,
      tubes: b.tube.length,
      stairs: b.st.length,
      lifts: b.lift.length,
      tight: tree.tight,
      near: [
        ...new Set(
          env.A.stations
            .filter((q) =>
              b.st.some(
                (s) =>
                  hypot(q.x - s.v.x, q.z - s.v.z) < (q.lineKind === 'tram' ? 60 : 130) ||
                  (q.exits || []).some((e) => hypot(e.x - s.v.x, e.z - s.v.z) < 60),
              ),
            )
            .map((q) => q.name),
        ),
      ],
      slopes: [],
      ends: [],
    };
  // looks: the design changes from street to street, not from bridge to bridge
  const ds = area.ds,
    look = (r) => {
      if (r.kind === 'door') {
        let v = r.list[0].e,
          u = net.V[v.a];
        const n =
          b.R.find((q) => q !== r && q.marks.some((m) => m[1] === u)) ||
          b.R.find((q) => q.kind !== 'door' && q.list.some((e) => net.V[e.e.a] === u || net.V[e.e.b] === u));
        return n ? look(n) : ds[0];
      }
      const e = r.e,
        c = e.ln?.c || e.c,
        k = hashStr((c?.name || '') + ':' + (c?.name ? round((r.P[0][0] + r.P[0][1]) / 420) : c?.id || 0) + seed);
      return ds[k % 10 < 5 ? 0 : k % 10 < 8 ? 1 : min(2, ds.length - 1)];
    };
  for (const h of b.hubs) h.ds = 0;
  b.R.forEach((r, id) => {
    r.id = id;
    r.ds = r.w > 6 ? 4 : look(r);
    for (const [E, k] of [
      [r.A, 0],
      [r.B, 1],
    ])
      if (E?.hub && !E.hub.ds) E.hub.ds = r.ds;
    const Y = [];
    r.Y.forEach((y, i) => {
      Y.push([y[0], y[1]]);
      const n = r.Y[i + 1];
      if (n && (y[2] === 'step' || y[2] === 'ramp'))
        for (const q of (y[2] === 'step' ? steps : ramp)(y[1], n[1]).slice(0, -1)) Y.push([y[0] + q[0], q[1]]);
    });
    r.Y = Y.filter((y, i) => !i || y[0] > Y[i - 1][0] + 0.004);
    for (let i = 1; i < r.Y.length; i++) {
      const l = r.Y[i][0] - r.Y[i - 1][0],
        d = abs(r.Y[i][1] - r.Y[i - 1][1]);
      if (d > 0.004) stats.slopes.push([r3(d / l), r2(l)]);
    }
    stats.len += r.L;
    stats.spans.push(r2(r.gap || 0));
    stats.cols += r.cols.length;
    const E = [r.A, r.B].map((e) => (!e ? 'x' : e.type)),
      last = r.list[r.list.length - 1],
      dr = r.B?.type === 'door' ? last.e.door : r.A?.type === 'door' ? r.list[0].e.door : null;
    let P = r.P,
      L = r.L;
    if (r.A?.type === 'door') throw new Error('door at the wrong end');
    // pieces of at most 80 m, cut where nothing else happens
    const cuts = [0],
      busy = [...r.S.slice(1, -1), ...r.Y.map((y) => y[0]), ...r.open.flat(2)];
    while (L - cuts[cuts.length - 1] > 95) {
      const at = cuts[cuts.length - 1] + 70;
      let s = null;
      for (let k = 0; k < 24 && s === null; k += 0.7)
        for (const t of [at + k, at - k])
          if (
            !r.Y.some(
              (y, i) =>
                i &&
                t > r.Y[i - 1][0] - 0.5 &&
                t < y[0] + 0.5 &&
                abs(y[1] - r.Y[i - 1][1]) > 0.2 * (y[0] - r.Y[i - 1][0]),
            ) &&
            !busy.some((v) => abs(v - t) < 1) &&
            !r.open.some((o) => o.some((q) => t > q[0] - 1 && t < q[1] + 1)) &&
            !r.cols.some((c) => abs(c.s - t) < 1.2)
          ) {
            s = t;
            break;
          }
      cuts.push(s ?? at);
    }
    cuts.push(L);
    for (let i = 1; i < cuts.length; i++) {
      const s0 = cuts[i - 1],
        s1 = cuts[i],
        Q = [...new Set([s0, ...r.S, ...r.Y.map((y) => y[0]), s1].filter((s) => s >= s0 - 1e-6 && s <= s1 + 1e-6))]
          .sort((x, y) => x - y)
          .filter((s, k, a) => !k || s - a[k - 1] > 0.01),
        p = Q.map((s) => {
          const c = pt(P, r.S, s);
          return [r3(c[0]), r3(b.yAt(r, s)), r3(c[1])];
        }),
        rel = (o) =>
          o.filter((q) => q[1] > s0 && q[0] < s1).map((q) => [r2(max(s0, q[0]) - s0), r2(min(s1, q[1]) - s0)]);
      const it = {
        k: 'l',
        x: 0,
        z: 0,
        p,
        w: r.w,
        d: r.ds,
        e: [i === 1 ? E[0][0] : 'c', i === cuts.length - 1 ? E[1][0] : 'c'],
        u: r2(s0),
        o: r.open.map(rel),
        c: r.cols
          .filter((c) => c.s >= s0 && c.s < s1)
          .flatMap((c) => [
            [r2(c.s - s0), r2(c.d), r2(groundAt(env, c)), c.med ? 1 : 0],
            ...(c.twin ? [[r2(c.s - s0), r2(c.twin.d), r2(groundAt(env, c.twin)), 2]] : []),
          ]),
        s: (seed + id * 7919) & 0xffffff,
        t: r.kind === 'along' ? 0 : r.kind === 'cross' ? 1 : 2,
      };
      if (i === 1 && r.A?.vec) it.va = q3(r.A.vec);
      if (i === cuts.length - 1 && r.B?.vec) it.vb = q3(r.B.vec.map((v) => -v));
      if (dr && i === cuts.length - 1) {
        it.dr = dr.hall
          ? { k: 'hall', n: q3(dr.n), cov: r2(dr.cov || 0) }
          : { k: dr.fix !== undefined ? 'terrace' : 'wall', n: q3(dr.n) };
        const q = p[p.length - 1],
          [x, , z] = q;
        doors.push({
          x,
          z,
          n: it.dr.n,
          lx: r2((dr.lot || dr.hall).x),
          lz: r2((dr.lot || dr.hall).z),
          lot: dr.lot ? dr.lot.id : dr.hall.id,
          s: dr.s || 'f',
          u: r2(dr.u || 0),
          y: q[1],
          w: 2.6,
          k: it.dr.k,
        });
      }
      const nm = r.e.ln?.c?.name || r.e.c?.name;
      if (nm) it.nm = nm;
      const m = p[p.length >> 1];
      it.x = r2((p[0][0] + p[p.length - 1][0]) / 2);
      it.z = r2((p[0][2] + p[p.length - 1][2]) / 2);
      void m;
      items.push(it);
      box(p, r.w, -DECK - 0.1, ROOM);
      for (const c of r.cols) if (c.s >= s0 && c.s < s1) post(c.x, c.z, groundAt(env, c) - 0.5, b.yAt(r, c.s));
      if (r.w > 6) stats.decks = r2((stats.decks || 0) + r.L);
    }
  });
  for (const h of b.hubs) {
    const c = h.poly.reduce((a, p) => [a[0] + p[0] / h.poly.length, a[1] + p[1] / h.poly.length], [0, 0]),
      R = max(...h.poly.map((p) => hypot(p[0] - c[0], p[1] - c[1])));
    items.push({
      k: 'h',
      x: r2(c[0]),
      z: r2(c[1]),
      y: r3(h.y),
      q: h.poly.map(q3),
      o: h.open.map((o) => [o[0], r2(o[1]), o[2] > 50 ? 99 : r2(o[2]), o[3] || 0]),
      c: (h.cols || []).map(q2),
      d: h.ds || ds[0],
      w: r2(R * 2),
      p: [
        [r2(c[0] - 0.5), r3(h.y), r2(c[1])],
        [r2(c[0] + 0.5), r3(h.y), r2(c[1])],
      ],
      m: h.mouth || 0,
      s: (seed + round(c[0] * 3 + c[1])) & 0xffffff,
      nb: b.adj(h.v).length,
    });
    clear.push({
      x: r2(c[0]),
      z: r2(c[1]),
      yaw: 0,
      w: r2(2 * R + 0.8),
      d: r2(2 * R + 0.8),
      y0: r2(h.y - DECK - 0.1),
      y1: r2(h.y + ROOM + 0.3),
    });
    for (const q of h.cols || []) post(q[0], q[1], q[2] - 0.5, h.y);
    stats.cols += h.cols?.length || 0;
  }
  for (const s of b.st) {
    const o = s.top || s.C(s.t0);
    s.yb = env.ground(o[0] + s.d[0] * s.run, o[1] + s.d[1] * s.run);
    const n = s.n,
      f = ceil(n / FLIGHT),
      rise = (s.y - s.yb) / n,
      P = [[0, s.y]];
    let k = 0,
      t = 0;
    for (let i = 0; i < f; i++) {
      const m = floor(((i + 1) * n) / f) - k;
      k += m;
      if (i) {
        t += REST;
        P.push([t, P[P.length - 1][1]]);
      }
      t += m * GOING;
      P.push([t, s.y - k * rise]);
    }
    const top = s.top || s.C(s.t0),
      p = P.map(([q, y]) => [r3(top[0] + s.d[0] * q), r3(y), r3(top[1] + s.d[1] * q)]),
      it = {
        k: 's',
        x: r2((p[0][0] + p[p.length - 1][0]) / 2),
        z: r2((p[0][2] + p[p.length - 1][2]) / 2),
        p,
        w: r2(s.w),
        ws: r2(s.ws),
        es: s.esc ? (s.g > 0 ? 1 : -1) : 0,
        n,
        d: s.ds || ds[0],
        g: P.slice(1).map((q, i) => r2(env.ground(...[top[0] + s.d[0] * q[0], top[1] + s.d[1] * q[0]]) + 0 * i)),
        s: (seed + s.v.id * 31) & 0xffffff,
      };
    if (s.vec) it.va = q3(s.vec);
    const own =
      b.R.find((r) => r.e.ln === s.ln) || b.R.find((r) => r.list.some((e) => e.e.a === s.v.id || e.e.b === s.v.id));
    if (own) it.d = own.ds;
    const st = env.A.stations
      .filter((q) => q.lineKind !== 'tram')
      .map((q) => ({ n: q.name, d: hypot(q.x - s.v.x, q.z - s.v.z) }))
      .sort((a, c) => a.d - c.d)[0];
    if (st && st.d < 500) it.to = st.n;
    if (s.ln.c.name) it.nm = s.ln.c.name;
    items.push(it);
    box(fine(p, 1.6), s.w, -0.6, ROOM);
  }
  for (const l of b.lift) {
    const top = l.top || [l.x, l.z],
      D = (l.x - top[0]) * l.d[0] + (l.z - top[1]) * l.d[1],
      to =
        D < 0.72 && env.column(l.x + l.d[0] * (0.97 - D), l.z + l.d[1] * (0.97 - D), 0.95, 0.3, 1.15) === 1
          ? 0.97
          : abs(D - 0.7) < 0.012
            ? 0.72
            : abs(D - 0.74) < 0.013
              ? 0.765
              : D > 0.888 && D < 0.963
                ? 0.975
                : D;
    l.x += l.d[0] * (to - D);
    l.z += l.d[1] * (to - D);
    /* the lift stands before the platform, no post or pane of it in the plane of the edge */ const own = b.R.find(
      (r) => r.list.some((e) => e.e.a === l.v.id || e.e.b === l.v.id),
    );
    items.push({
      k: 'e',
      x: r2(l.x),
      z: r2(l.z),
      y: r3(l.y),
      g: r2(l.yb),
      v: q3(l.d),
      w: r2(l.w),
      t: q3(top),
      d: own?.ds || ds[0],
      p: [
        [r2(top[0]), r3(l.y), r2(top[1])],
        [r2(l.x), r3(l.y), r2(l.z)],
      ],
    });
    post(l.x, l.z, l.yb - 0.5, l.y + ROOM);
    clear.push({
      x: r2(l.x),
      z: r2(l.z),
      yaw: r3(atan2(...l.d)),
      w: r2(l.w + 0.6),
      d: r2(l.w + 0.6),
      y0: r2(l.yb - 0.5),
      y1: r2(l.y + ROOM + 0.5),
    });
  }
  if (b.ring) {
    const R = b.ring,
      y = b.y(R.at || R.C[0]),
      K = 64,
      p = Array.from({ length: K / 2 + 1 }, (_, i) => [
        r2(R.n.x + cos((i / (K / 2)) * 2 * Math.PI) * R.rc),
        r3(y),
        r2(R.n.z + sin((i / (K / 2)) * 2 * Math.PI) * R.rc),
      ]);
    items.push({
      k: 'r',
      x: r2(R.n.x),
      z: r2(R.n.z),
      y: r3(y),
      r: r3(R.ro),
      K,
      w: 4,
      o: (R.open || []).map(q3),
      c: R.cols.map((c) =>
        q2([c[0], c[1], env.ground(r2(c[0]), r2(c[1])), c[3] || 0]),
      ) /* the ground at the rounded place: borders of streets are steps */,
      d: 5,
      p,
      s: seed & 0xffffff,
    });
    for (let i = 0; i < p.length - 1; i += 2) box([p[i], p[i + 2] || p[i + 1]], 4, -DECK - 0.1, ROOM);
    for (const c of R.cols) post(c[0], c[1], env.ground(c[0], c[1]) - 0.5, y);
    stats.spans.push(r2(R.gap));
    stats.cols += R.cols.length;
  }
  for (const t of b.tube) {
    const p = [t.A, t.B].map((q) => [r3(q[0]), r3(t.y), r3(q[1])]);
    items.push({
      k: 't',
      x: r2((t.A[0] + t.B[0]) / 2),
      z: r2((t.A[1] + t.B[1]) / 2),
      p,
      w: 3,
      d: 3,
      c: t.cols.map((c) => [r2(c.s), r2(c.d), r2(groundAt(env, c)), 0]),
      s: (seed + t.b.id) & 0xffffff,
      ...(t.a.hall ? { hl: r2(t.cov) } : {}),
    });
    box(p, 3, -DECK, 3.6);
    for (const c of t.cols) post(c.x, c.z, groundAt(env, c) - 0.5, t.y);
    doors.push(
      {
        x: p[0][0],
        z: p[0][2],
        lx: r2(t.a.x),
        lz: r2(t.a.z),
        lot: t.a.id,
        s: t.sa,
        u: r2(t.ua),
        y: r3(t.y),
        w: 2.4,
        k: t.a.hall ? 'hall' : 'wall',
        ...(t.a.hall ? { n: q3(t.n) } : {}),
      },
      {
        x: p[1][0],
        z: p[1][2],
        lx: r2(t.b.x),
        lz: r2(t.b.z),
        lot: t.b.id,
        s: t.sb,
        u: r2(t.ub),
        y: r3(t.y),
        w: 2.4,
        k: 'wall',
      },
    );
    stats.spans.push(...[0, ...t.cols.map((c) => c.s), t.len].map((s, i, a) => (i ? r2(s - a[i - 1]) : 0)).slice(1));
    stats.cols += t.cols.length;
    for (const l of [t.a, t.b])
      if (l.hall) {
        if (!stats.halls.includes(l.hall)) stats.halls.push(l.hall);
      } else if (!stats.lots.includes(l.id)) stats.lots.push(l.id);
  }
  const D = b.deg();
  for (const [i, n] of D)
    if (n === 1)
      stats.ends.push(
        net.V[i].lot
          ? 'building'
          : net.V[i].hall
            ? 'station'
            : b.st.some((s) => s.v.id === i)
              ? 'stair'
              : net.V[i].ring
                ? 'round bridge'
                : 'none',
      );
  stats.len = r2(stats.len);
  stats.rooted = b.root.hall ? 'station ' + b.root.hall.name : 'building';
  log.push(
    `${area.name}: ${stats.lots.length} buildings, ${stats.halls.length} station halls, ${stats.len} m of decks, ${stats.stairs} stairs, ${stats.lifts} lifts, ${stats.tubes} tubes, ring ${stats.ring}, ${stats.cols} columns, longest span ${max(0, ...stats.spans)} m`,
  );
  return { items, clear, doors, net: stats };
}
const groundAt = (env, c) => env.ground(c.x, c.z);
void SPAN;
void stairRun;
void cum;
void outward;
