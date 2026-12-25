// Turns the shore lines into runs of equal section with stations every few metres. A station: position on the wall line, direction inland, water level, foot of the wall,
// top y of the paving behind it, its width B and the terrain at its back. Widths end at the first road, block, lot or track, or half way to the next wall (Voronoi).
import { ZONES as Z } from '../../core/constants.js';
import { SpatialGrid, convexOverlap, signedArea } from '../../core/geo.js';
import { clamp, lerp } from '../../core/noise.js';
import { hashN, hashStr } from '../../core/rng.js';
import { Line, TERRACE } from './waterfront-shore.mjs';

/** Walls: nominal height of the street above the water, lowest and highest top, widest strip behind the wall. */
export const WALL = {
  T: { h: 3.3, lo: 1.5, hi: 6.9, B: 6 },
  C: { h: 1.5, lo: 1, hi: 4.4, B: 6 },
  W: { h: 1.55, lo: 1.55, hi: 1.55, B: TERRACE + 0.04 },
  F: { h: 4.6, lo: 3, hi: 6.5, B: 5.4 },
  S: { h: 1.35, lo: 1, hi: 3, B: 3.2 },
  Q: { h: 2.4, lo: 2, hi: 4, B: 9 },
  P: { h: 2.4, lo: 1.8, hi: 5, B: 7 },
  A: { h: 3.4, lo: 3, hi: 6.2, B: 6 },
  M: { h: 5, lo: 2, hi: 9, B: 8 },
};
export const SOFT = 'LNKBO',
  FLAT = 15; // a port apron is level for 15 m (crane rails), then it slopes to the road behind
const YARD = new Set([Z.PORT, Z.INDUSTRIAL, Z.WATER]);
/** Height of the paving behind a wall e metres inland. */
export const paved = (p, e) => {
  const f = p.port ? Math.min(p.E, FLAT) : p.B;
  return e <= f || p.E - f < 0.01 ? p.y : lerp(p.y, p.ye, Math.min(1, (e - f) / (p.E - f)));
};
const URBAN = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 14, 15, 16, 17, 20, 21, 22, 23]),
  pick = (h, a) => a[h % a.length];
/** Wall style 0 concrete, 1 rubble masonry, 2 ashlar, 3 sheet piles, 4 stained concrete, 5 castle; railing 0 none, 1 steel bars, 2 parapet, 3 stone posts with chain, 4 wood, 5 glass, 6 mesh, 7 quay kerb. */
function look(ty, z, h) {
  if (ty === 'M') return [5, 0];
  if (ty === 'Q') return [z === Z.INDUSTRIAL && h & 1 ? 0 : 3, 7];
  if (ty === 'A') return [0, 2];
  if (ty === 'S') return [1, 0];
  if (ty === 'P')
    return [
      pick(h, [2, 0, 2]),
      z === Z.INDUSTRIAL || z === Z.PORT
        ? 2
        : z === Z.PARK || z === Z.RESORT
          ? pick(h, [1, 5, 3])
          : pick(h >>> 3, [1, 5, 1, 3]),
    ];
  if (ty === 'W') return [pick(h, [2, 0, 1]), pick(h >>> 2, [3, 1, 1])];
  if (ty === 'F') return [pick(h, [2, 4, 0, 1]), pick(h >>> 3, [2, 1, 2])];
  if (z === Z.HERITAGE || z === Z.PARK) return [1, pick(h, [4, 4, 3])];
  if (z === Z.OLDTOWN) return [pick(h, [1, 1, 4, 0]), pick(h >>> 2, [1, 4, 2, 6])];
  if (z === Z.INDUSTRIAL || z === Z.PORT) return [ty === 'C' ? 3 : 4, ty === 'C' ? 7 : 6];
  if (z === Z.POOR) return [4, pick(h, [6, 2, 1])];
  if (z === Z.CBD || z === Z.COMMERCIAL || z === Z.CIVIC || z === Z.WATERFRONT || z === Z.RES_HIGH || z === Z.TECH)
    return [pick(h, [2, 2, 0]), pick(h >>> 2, [5, 1, 3])];
  return [pick(h, [0, 4, 1, 0, 2]), pick(h >>> 3, [1, 6, 1, 2])];
}
const step = (a, w, f) =>
  a.map((_, i) => {
    let v = a[i];
    for (let k = Math.max(0, i - w); k <= Math.min(a.length - 1, i + w); k++) v = f(v, a[k]);
    return v;
  });
const mean = (a, w) => {
  const s = [0];
  for (const v of a) s.push(s[s.length - 1] + v);
  return a.map((_, i) => {
    const k = Math.min(w, i, a.length - 1 - i);
    return (s[i + k + 1] - s[i - k]) / (2 * k + 1);
  });
};

export function makeRuns(S, env, inR, log, ports = []) {
  const G = new SpatialGrid(40),
    H = env.T,
    runs = [],
    holes = [],
    soft = [];
  const reg = (l) => {
    for (let i = 0; i + 1 < l.P.length; i++) {
      const a = l.P[i],
        b = l.P[i + 1];
      G.insert({ l, a, b }, Math.min(a.x, b.x), Math.min(a.z, b.z), Math.max(a.x, b.x), Math.max(a.z, b.z));
    }
  };
  for (const l of S.lines) if (!SOFT.includes(l.P[0].ty) || l.kind !== 'sea') reg(l);
  // walls that meet at a confluence differ in height by a few centimetres, so that their copings never lie in one plane
  const lift = new Map(),
    meet = new Map(S.lines.map((l) => [l, new Set()]));
  for (const l of S.lines)
    for (const p of [l.P[0], l.P[l.P.length - 1], ...l.cuts.flat().map((c) => l.at(Math.max(0, Math.min(l.L, c))))])
      G.query(p.x - 9, p.z - 9, p.x + 9, p.z + 9, ({ l: m }) => {
        if (m !== l && meet.has(m)) {
          meet.get(l).add(m);
          meet.get(m).add(l);
        }
      });
  for (const l of S.lines) {
    const used = new Set([...meet.get(l)].map((m) => lift.get(m)));
    let k = 0;
    while (used.has(k) && k < 5) k++;
    lift.set(l, k);
  }
  /** Largest e up to B at which the ray of l at q is still nearer to its own wall than to any other. */
  const share = (l, q, B, own = null) => {
    const x = q.x + (q.nx * B) / 2,
      z = q.z + (q.nz * B) / 2,
      r = B * 1.6 + 1,
      near = [];
    G.query(x - r, z - r, x + r, z + r, (o) => {
      if (o.l !== own) near.push(o);
    });
    if (!near.length) return B;
    const bad = (e) => {
      const px = q.x + q.nx * e,
        pz = q.z + q.nz * e;
      for (const { l: m, a, b } of near) {
        const dx = b.x - a.x,
          dz = b.z - a.z,
          t = clamp(((px - a.x) * dx + (pz - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1),
          s = a.s + (b.s - a.s) * t;
        if (m === l) {
          let d = Math.abs(s - q.s);
          if (l.closed) d = Math.min(d, l.L - d);
          if (d < e * 2.6 + 6) continue;
        }
        if (m.wet(s)) continue;
        if (Math.hypot(px - a.x - dx * t, pz - a.z - dz * t) < e + 0.04) return true;
      }
      return false;
    };
    for (let e = 0.5; e <= B + 0.01; e += 0.5)
      if (bad(Math.min(e, B))) {
        let a = e - 0.5,
          b = e;
        for (let i = 0; i < 6; i++) {
          const m = (a + b) / 2;
          if (bad(m)) b = m;
          else a = m;
        }
        return a;
      }
    return B;
  };
  const grade = (q, e) => H.at(q.x + q.nx * e, q.z + q.nz * e);

  /** Walks a line in steps of about 1 m and gives a type and a state to every step. */
  function walk(l, typeOf) {
    const P = l.P;
    let part = [],
      last = -9;
    const flush = () => {
      if (part.length > 1) sections(l, part);
      part = [];
    };
    for (let i = 0; i + 1 < P.length; i++) {
      const a = P[i],
        b = P[i + 1];
      if (
        Math.max(Math.abs(a.x), Math.abs(a.z)) > 23990 ||
        !inR(Math.min(a.x, b.x) - 60, Math.min(a.z, b.z) - 60, Math.max(a.x, b.x) + 60, Math.max(a.z, b.z) + 60)
      ) {
        flush();
        continue;
      }
      const m = Math.max(1, Math.round(b.s - a.s));
      for (let k = 0; k <= m; k++) {
        const s = a.s + ((b.s - a.s) * k) / m;
        if (s - last < 0.2 && part.length) continue;
        let cut = null;
        for (const c of l.cuts) if (s > c[0] && s < c[1]) cut = c;
        if (cut) {
          if (part.length && cut[0] > last) {
            part.push(one(l, cut[0], typeOf));
          }
          flush();
          last = s;
          continue;
        }
        if (!part.length)
          for (const c of l.cuts) if (c[1] <= s && c[1] > s - 1.6 && c[1] > 0) part.push(one(l, c[1], typeOf));
        if (part.length && s - part[part.length - 1].q.s < 0.05) continue;
        part.push(one(l, s, typeOf));
        last = s;
      }
    }
    flush();
  }
  function one(l, s, typeOf) {
    const q = l.at(s);
    return { q, ty: typeOf(l, q) };
  }
  function sections(l, A) {
    // types and looks change only every 30 m or more
    for (let i = 0; i < A.length;) {
      let j = i;
      while (j < A.length && A[j].q.s - A[i].q.s < 32) j++;
      const c = {};
      for (let k = i; k < j; k++) c[A[k].ty] = (c[A[k].ty] || 0) + 1;
      const ks = Object.keys(c);
      if (ks.length > 1) {
        const t = ks.reduce((a, b) => (c[b] > c[a] ? b : a));
        for (let k = i; k < j; k++) A[k].ty = t;
      }
      i = j;
    }
    for (const a of A) {
      const { q } = a,
        W = WALL[a.ty];
      a.st = 0;
      if (a.ty === '-') {
        a.st = 2;
        continue;
      }
      if (!W) {
        const p = env.probe(q, -0.5, 1.5, 1);
        a.st = p.hit || p.over < q.lv + 2.5 ? 2 : 0;
        continue;
      }
      const p = env.probe(q, -0.4, W.B, 1.5),
        hit = p.hit;
      if (hit && hit.e < 0.3) {
        a.st = 2;
        continue;
      }
      if (l.f && share(l, q, 1, l.f) < 0.9) {
        a.st = 2;
        continue;
      }
      let B = W.B,
        y = q.lv + W.h;
      const fix = a.ty === 'W';
      if (hit) {
        B = Math.max(0.3, hit.e - 0.03);
        if (!fix) y = hit.y - 0.03;
      } else if (!fix) {
        if (a.ty === 'F' && q.crest !== null) y = q.crest;
        else y = Math.max(grade(q, B) + 0.06, a.ty === 'M' ? 0 : q.lv + W.h * 0.72);
      }
      y = clamp(y, q.lv + W.lo, q.lv + W.hi);
      a.over = p.over;
      for (const [e, v] of p.decks) if (v < y + 2.2 && e - 0.4 < B) B = e - 0.4;
      if (p.over < q.lv + 0.6) {
        a.st = 2;
        continue;
      }
      if (p.over < y + 2.3) {
        a.st = 1;
        y = clamp(p.over - 0.35, q.lv + 0.12, y);
      }
      a.y = a.y0 = y;
      a.B = B;
      a.hit = hit;
      a.top = Math.min(p.over, ...p.decks.map((d) => d[1]));
    }
    for (let i = 0; i < A.length - 1;) {
      let j = i + 1;
      while (j < A.length && A[j].ty === A[i].ty && A[j].st === A[i].st) j++;
      if (A[i].ty === 'S' && (A[i].st === 1 || (!A[i].st && A[j - 1].q.s - A[i].q.s < 14))) {
        i = j;
        continue;
      }
      const R = A.slice(
        i,
        Math.min(A.length, j + (j < A.length && A[j].st !== 2 && A[i].st !== 2 && A[j].st <= A[i].st ? 1 : 0)),
      );
      if (i > 0 && A[i].st === 1 && !A[i - 1].st && WALL[A[i - 1].ty])
        R.unshift({
          ...A[i - 1],
          ty: A[i].ty,
          st: 1,
          y: Math.min(A[i].y, A[i - 1].y0),
          B: Math.min(A[i].B, A[i - 1].B),
          hit: A[i].hit,
        });
      if (R.length > 1 && A[i].st !== 2 && R[R.length - 1].q.s - R[0].q.s > 1.2)
        (WALL[A[i].ty] ? emit : emitSoft)(l, R, A[i].ty, A[i].st);
      i = j;
    }
  }
  const seedOf = (l, s) => hashN(hashStr(l.id), Math.floor(s / 190));
  function emitSoft(l, R, ty) {
    const P = [],
      last = R.length - 1;
    let s = -99;
    R.forEach((a, i) => {
      if (a.q.s - s < 11 && i !== last) return;
      s = a.q.s;
      P.push(a.q);
    });
    soft.push({ l, ty, P });
  }
  function emit(l, R, ty, st) {
    const W = WALL[ty],
      n = R.length;
    R[n - 1] = {
      ...R[n - 1],
      ...(R[n - 1].ty !== ty || R[n - 1].st !== st
        ? { y: R[n - 2].y, B: Math.min(R[n - 2].B, R[n - 1].B ?? 99), hit: R[n - 2].hit }
        : {}),
    };
    const Y = mean(
      step(
        R.map((a) => a.y),
        3,
        Math.min,
      ),
      5,
    ); // the paving follows the ground behind it without jumps
    const up = st || l.f ? 0 : 0.03 * (lift.get(l) || 0);
    R.forEach((a, i) => {
      a.y = st ? Math.min(a.y, Y[i]) : Math.max(Y[i], a.q.lv + W.lo) + up;
      if (!a.hit && ty !== 'W')
        for (let e = 1; e < W.B; e += 0.5)
          if (grade(a.q, e) >= a.y - 0.05) {
            a.B = Math.min(a.B, Math.max(1, e + 0.3));
            break;
          }
      if (!l.f || ty === 'F') a.B = Math.max(0.3, share(l, a.q, a.B, l.f));
    });
    const ks = [0];
    for (let i = 1; i < n; i++) {
      const d = R[i].q.s - R[ks[ks.length - 1]].q.s,
        e = R[n - 1].q.s - R[i].q.s,
        near = i < 5 || n - 1 - i < 5;
      if (
        i === n - 1 ||
        (e > 0.8 &&
          (d > 4.6 ||
            (near && d > 1.1) ||
            (d > 0.9 && l.P.some((p) => Math.abs(p.turn) > 0.05 && Math.abs(p.s - R[i].q.s) < 0.55))))
      )
        ks.push(i);
    }
    const ST = ks.map((k, m) => {
      const a = R[k],
        q = a.q;
      let B = a.B;
      for (let i = ks[Math.max(0, m - 1)]; i <= ks[Math.min(ks.length - 1, m + 1)]; i++) B = Math.min(B, R[i].B);
      for (let g = 0; g < 12 && B > 0.6; g++) {
        const u = q.x + q.nx * (B - 0.06),
          v = q.z + q.nz * (B - 0.06);
        if (!env.things(u, v, u, v).some((o) => !o.up && env.on(o, u, v))) break;
        B -= 0.4;
      }
      const bed = Math.min(q.bed, grade(q, -3), grade(q, -6)),
        tb = grade(q, B + 0.12);
      return {
        s: q.s,
        w: q.w,
        x: q.x,
        z: q.z,
        nx: q.nx,
        nz: q.nz,
        lv: q.lv,
        foot: ty === 'F' ? q.lv + WALL.W.h - 0.5 : Math.max(q.lv - 20, bed - 0.6),
        y: a.y,
        B,
        tb,
        hit: !!a.hit,
      };
    });

    // on the inner side of a bend the paving ends where the lines of two stations cross
    for (let d = 1; d < 14; d++)
      for (let i = 0; i + d < ST.length; i++) {
        const p = ST[i],
          q = ST[i + d],
          c = p.nx * q.nz - p.nz * q.nx;
        if (Math.abs(c) < 0.004 || q.s - p.s > 34) continue;
        const dx = q.x - p.x,
          dz = q.z - p.z,
          e = (dx * q.nz - dz * q.nx) / c,
          f = (dx * p.nz - dz * p.nx) / c;
        if (e > 0 && f > 0 && e < p.B + 0.02 && f < q.B + 0.02) {
          p.B = Math.max(0.3, Math.min(p.B, e - 0.03));
          q.B = Math.max(0.3, Math.min(q.B, f - 0.03));
          p.tb = grade(p, p.B + 0.12);
          q.tb = grade(q, q.B + 0.12);
        }
      }
    const m = ST[ST.length >>> 1],
      zo = env.zone(m.x + m.nx * 12, m.z + m.nz * 12),
      h = seedOf(l, m.s),
      [style, rail] = look(ty, zo, h);
    const port =
      ty === 'Q' && !st && YARD.has(zo) && !(l.id === 'coast' && ports.some((p) => m.s > p.s0 && m.s < p.s1));
    const bare = []; // stretches below low decks and around columns, where no tree, lamp or bench stands on the paving
    if (!st)
      for (const a of R) {
        const { q } = a;
        if (!(
          a.top < a.y + 7.5 ||
          (a.B > 2 && [2.6, 5.6].some((e) => e < a.B + 1 && env.stands(q.x + q.nx * e, q.z + q.nz * e, 1.8)))
        ))
          continue;
        const b = bare[bare.length - 1];
        if (b && q.s - 2.6 <= b[1]) b[1] = q.s + 2.6;
        else bare.push([q.s - 2.6, q.s + 2.6]);
      }
    backfill(l, ST, ty, port);
    runs.push({ bare, l, ty, st, style, rail: st ? 0 : rail, seed: h, zo, P: ST, port });
    cutTerrain(ST, ty);
  }
  /** Ground behind a wall: the apron of a port quay as far as the road, elsewhere a fill where the land lies below the water. Sets E (end inland) and ye (height there). */
  function backfill(l, P, ty, port) {
    if (port) {
      const y = P.map((p) => p.y),
        w = P.map((_, i) => {
          let k = 0;
          while (k < 14 && i - k > 0 && i + k < P.length - 1 && !P[i - k].hit && !P[i + k].hit) k++;
          return k;
        });
      P.forEach((p, i) => {
        if (w[i]) p.y = Math.max(p.lv + 2, y.slice(i - w[i], i + w[i] + 1).reduce((a, b) => a + b, 0) / (2 * w[i] + 1));
      });
    } // cranes need a level quay
    let any = false;
    for (const p of P) {
      p.E = p.B;
      p.ye = p.y;
      p.port = false;
      if (ty === 'W' || ty === 'M') continue;
      if (p.hit) {
        const x = p.x + p.nx * (p.B + 0.4),
          z = p.z + p.nz * (p.B + 0.4);
        if (env.things(x, z, x, z).some((o) => !o.up && env.on(o, x, z, 0.1))) continue;
      }
      let low = false;
      for (let e = p.B + 0.3; e < p.B + 14 && !low; e += 1.2) low = grade(p, e) < p.lv + 0.2;
      if (!low && !port) continue;
      const { hit, decks } = env.probe(p, p.B + 0.05, port ? 92 : 27, 1);
      let E = 0,
        ye = 0;
      if (port) {
        if (hit) {
          E = hit.e - 0.03;
          ye = hit.y - 0.03;
        } else {
          E = 46;
          ye = Math.max(grade(p, 46), p.lv + 0.6) + 0.1;
        }
        p.port = E > p.B + 6 && Math.abs(ye - p.y) < (E - Math.min(E - 1, FLAT)) * 0.12 + 0.3;
      }
      if (!p.port) {
        if (!low) continue;
        E = p.B + 1.5;
        while (E < 26 && !(grade(p, E) >= p.lv + 0.45 && grade(p, E + 2.5) >= p.lv + 0.45)) E += 0.75;
        ye = Math.max(grade(p, E), p.lv + 0.45) + 0.08;
        if (hit && hit.e - 0.03 <= E) {
          E = hit.e - 0.03;
          ye = hit.y - 0.03;
        }
      }
      for (const [e, v] of decks) if (v < Math.max(p.y, ye) + (p.port ? 6 : 2.4)) E = Math.min(E, e - 1);
      p.E0 = E;
      p.ye0 = ye;
      setE(p, Math.min(E, share(l, p, E, l.f)));
      if (p.E > p.B) any = true;
    }
    if (!any) return;
    for (let i = 0; i < P.length; i++)
      for (let j = i + 1; j < P.length; j++) {
        const p = P[i],
          q = P[j];
        if (q.s - p.s > 2.6 * Math.max(p.E, q.E) + 8) break;
        if (p.E <= p.B && q.E <= q.B) continue;
        const c = p.nx * q.nz - p.nz * q.nx;
        if (Math.abs(c) < 0.004) continue;
        const dx = q.x - p.x,
          dz = q.z - p.z,
          e = (dx * q.nz - dz * q.nx) / c,
          f = (dx * p.nz - dz * p.nx) / c;
        if (e > 0 && f > 0 && e < p.E + 0.05 && f < q.E + 0.05) {
          setE(p, e - 0.05);
          setE(q, f - 0.05);
        }
      }
    const bad = (p, q) => {
      const n = Math.ceil((Math.max(p.E, q.E) - Math.min(p.B, q.B)) / 1.6);
      if (p.E <= p.B && q.E <= q.B) return false;
      for (const t of [0.04, 0.27, 0.5, 0.73, 0.96])
        for (let k = 0; k <= n; k++) {
          const u = k / n,
            a = lerp(p.B, p.E, u) - (k === n ? 0.05 : 0),
            b = lerp(q.B, q.E, u) - (k === n ? 0.05 : 0),
            x = lerp(p.x + p.nx * a, q.x + q.nx * b, t),
            z = lerp(p.z + p.nz * a, q.z + q.nz * b, t);
          if (k && (env.things(x, z, x, z).some((o) => !o.up && env.on(o, x, z)) || S.inWater(x, z))) return true;
        }
      return false;
    };
    for (let g = 0; g < 3; g++)
      for (let i = 0; i + 1 < P.length; i++)
        for (let k = 0; k < 70 && bad(P[i], P[i + 1]); k++) {
          const p = P[i],
            q = P[i + 1],
            w = Math.abs(p.E - q.E) < 0.8 ? [p, q] : p.E - p.B > q.E - q.B ? [p] : [q],
            d = k < 12 ? 0.3 : 1.2;
          for (const v of w) setE(v, v.E - d);
        }
  }
  function setE(p, E) {
    if (E < p.B + 0.5) {
      p.E = p.B;
      p.ye = p.y;
      p.port = false;
      return;
    }
    p.E = E;
    p.ye = p.ye0;
    if (E < p.E0 - 0.01) p.ye = Math.max(paved({ ...p, E: p.E0 }, E), grade(p, E) + 0.08, p.lv + 0.45);
    if (p.port && E < p.B + 3) p.port = false;
  }
  /** Openings of the terrain where it would stick out of the water in front of the wall or through the paving behind it. */
  function cutTerrain(P, ty) {
    let run = null;
    const C = [];
    const T = (p, e) => H.at(p.x + p.nx * e, p.z + p.nz * e),
      flush = () => {
        if (!run) return;
        const a = run.i,
          b = run.j;
        run = null;
        const f = Math.max(...P.slice(a, b + 1).map((p) => p.F)),
          G = b - a > 1 ? Math.min(...C.slice(a, b).flat()) : null,
          v = (p, e) => [p.x + p.nx * e, p.z + p.nz * e],
          q = [v(P[a], -f), v(P[b], -f), v(P[b], Math.max(0.2, G ?? C[a][1])), v(P[a], Math.max(0.2, G ?? C[a][0]))];
        if (Math.abs(signedArea(q)) > 0.3) holes.push(q);
      };
    for (const p of P) {
      const lim = ty === 'F' ? 0 : ty === 'M' ? 7 : 9;
      p.F = 0.25;
      let front = false;
      if (lim)
        for (let e = 0.6; e <= lim; e += 0.7)
          if (T(p, -e) > p.lv - 0.12) {
            front = true;
            p.F = e + 0.8;
          }
      p.cut = front;
      for (let e = 0.3; !p.cut && e < p.B - 0.2; e += 0.7) if (T(p, e) > p.y - 0.09) p.cut = true;
      p.F = Math.min(p.F, lim || 0.25);
    }
    for (let i = 0; i + 1 < P.length; i++) {
      const p = P[i],
        q = P[i + 1];
      let c = p.cut || q.cut;
      if (!c) {
        const mx = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2, nx: p.nx, nz: p.nz };
        for (let e = 0.4; e < Math.min(p.B, q.B) - 0.2; e += 0.8) if (T(mx, e) > (p.y + q.y) / 2 - 0.09) c = true;
      }
      let deep = p.port && q.port;
      if (!deep && (p.E > p.B || q.E > q.B))
        for (const t of [0, 0.5, 1])
          for (let u = 0; u <= 1 && !deep; u += 0.08) {
            const a = lerp(p.B, p.E, u),
              b = lerp(q.B, q.E, u);
            if (
              H.at(lerp(p.x + p.nx * a, q.x + q.nx * b, t), lerp(p.z + p.nz * a, q.z + q.nz * b, t)) >
              lerp(paved(p, a), paved(q, b), t) - 0.09
            )
              deep = true;
          }
      C[i] = deep ? [Math.max(p.B - 0.06, p.E - 0.3), Math.max(q.B - 0.06, q.E - 0.3)] : [p.B - 0.06, q.B - 0.06];
      if (!c && !deep) {
        flush();
        continue;
      }
      if (run) {
        const a = P[run.i];
        if (
          a.nx * q.nx + a.nz * q.nz < 0.9995 ||
          Math.abs(C[run.i][0] - C[i][1]) > 0.5 ||
          Math.abs(C[run.i][0] - C[i][0]) > 0.5 ||
          Math.abs(a.F - q.F) > 1.5 ||
          run.j - run.i >= 6 ||
          Math.abs((q.x - a.x) * a.nx + (q.z - a.z) * a.nz) > 0.25
        )
          flush();
      }
      if (run) run.j = i + 1;
      else run = { i, j: i + 1 };
    }
    flush();
  }

  const beach = env.parks.filter((q) => /beach/.test(q.id)),
    inBeach = (x, z) => beach.some((q) => x > q.b.x0 - 40 && x < q.b.x1 + 40 && z > q.b.z0 - 40 && z < q.b.z1 + 40);
  const typeOf = (l, q) => {
    const ty = q.ty;
    if (l.kind === 'sea') {
      const zo = env.zone(q.x + q.nx * 25, q.z + q.nz * 25),
        h = hashN(hashStr(l.id), Math.floor(q.s / 420));
      if (l.id === 'coast' && ports.some((p) => q.s > p.s0 && q.s < p.s1)) return 'Q';
      if (inBeach(q.x, q.z) && grade(q, 12) < 2.6) return 'B';
      if (ty === 'P') return zo === Z.PORT || zo === Z.INDUSTRIAL ? 'Q' : zo === Z.AIRPORT ? 'A' : 'P';
      if (ty === 'Q')
        return zo === Z.PORT || l.id !== 'coast'
          ? 'Q'
          : zo === Z.INDUSTRIAL
            ? h % 5 < 3
              ? 'Q'
              : 'A'
            : zo === Z.RIVERSIDE
              ? 'A'
              : 'P';
      return ty;
    }
    if (ty === 'N' && q.w < 26 && URBAN.has(env.zone(q.x + q.nx * 14, q.z + q.nz * 14))) {
      const p = env.probe(q, 1, 17, 1);
      if (p.hit && grade(q, 8) < q.lv + 4) return 'S';
    }
    return ty;
  };
  for (const l of S.lines) walk(l, typeOf);
  const first = runs.length;
  // ---- second line of the walled rivers: the flood wall at the back of the terrace
  for (const l of S.lines) {
    if (!l.P.some((p) => p.ty === 'W')) continue;
    let o = [];
    const flush = () => {
      if (o.length > 2) {
        const f = new Line(o, l.id + 'F' + Math.round(o[0].x), l.group, { kind: l.kind, f: l, river: l.river });
        walk(f, () => 'F');
      }
      o = [];
    };
    for (const p of l.P) {
      if (p.ty !== 'W' || l.wet(p.s)) {
        flush();
        continue;
      }
      const x = p.x + p.n[0] * TERRACE,
        z = p.z + p.n[1] * TERRACE,
        b = o[o.length - 1];
      if (b && (x - b.x) * (p.x - b.px) + (z - b.z) * (p.z - b.pz) <= 0) continue;
      o.push({ ...p, x, z, px: p.x, pz: p.z, ty: 'F' });
    }
    flush();
  }
  log(
    'wall runs',
    runs.length,
    'flood walls',
    runs.length - first,
    'soft banks',
    soft.length,
    'terrain openings',
    holes.length,
  );
  void convexOverlap;
  return { runs, soft, holes, typeOf };
}
