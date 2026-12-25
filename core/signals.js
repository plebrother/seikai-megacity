// Traffic signals: one deterministic clock for the lamps, the cars and the people.
// Every function takes the time in seconds (app.time or G.uTime; cycles divide 3600, where uTime wraps).
import { hash01 } from './rng.js';
const CYC = [60, 72, 75, 80, 90, 100, 120, 144, 150, 180, 200, 225, 240]; // divisors of 3600 that fit into the 8 bits of a lamp code
const YELLOW = 3,
  STEADY = 7,
  WALK = 1.2,
  SCRAMBLE = 45,
  AHEAD = 0.88; // yellow; least time to step off the kerb; walking speed m/s; people-only phase of a scramble crossing in seconds; cosine of 28 degrees: up to there a car goes straight on
const WAVE = 11,
  FIT = [60, 120]; // speed of the green waves in m/s, cycles that fit each other
const LOAD = [6, 3, 6, 5, 4.5, 2.5, 1.4, 0.7, 0.5, 1.4, 2.2, 0, 0, 0.7]; // how much green a road of each class (core/constants.js) asks for
/** Phase plan of a signalled node { id, scramble, sg, arms:[{dx,dz,cls,w,t,li,lo}] }. Arms that face each other share a phase; arms that nobody arrives on have none.
 *  Returns { cycle, offset, least, phases: [{ start, green, blink }], arm: [phase index per arm, -1 none], walk: [phase in which people cross that arm, -1 never] } in seconds.
 *  blink: last seconds of the walking time, long enough for somebody who has just stepped off the kerb. People cross an arm in a phase in which no car drives straight on into it
 *  (turning cars wait for them); where there is no such phase, and at a scramble node, they get one of their own. The red between two phases grows with the junction.
 *  Neighbours are coordinated by their place alone: all cycles are 60 or 120 s (longer only where the walking times ask for it) and the green travels along the streets at WAVE m/s,
 *  so that a platoon meets green after green in at least one direction. sg: [cycle, offset] in the node record, if a planner has worked out something better, comes first. */
export function signalPlan(n) {
  const A = n.arms,
    N = A.length,
    arm = new Array(N).fill(-1),
    W = (i) => A[i].w || 6,
    T = (i) => A[i].t || W(i) / 2 + 4,
    comes = (i) => !(A[i].li === 0) && !(A[i].cls > 10 && A[i].cls < 13),
    drives = (i) => comes(i) || A[i].lo > 0,
    dot = (i, j) => A[i].dx * A[j].dx + A[i].dz * A[j].dz;
  const mate = arm.slice(),
    pairs = [];
  for (let i = 0; i < N; i++)
    for (let j = i + 1; j < N; j++)
      if (comes(i) && comes(j) && dot(i, j) < -0.75)
        pairs.push([dot(i, j) + Math.min(0.2, Math.abs(W(i) - W(j)) * 0.015), i, j]);
  pairs.sort((p, q) => p[0] - q[0]);
  for (const [, i, j] of pairs)
    if (mate[i] < 0 && mate[j] < 0) {
      mate[i] = j;
      mate[j] = i;
    }
  const G = [];
  for (let i = 0; i < N; i++) if (comes(i) && !(mate[i] >= 0 && mate[i] < i)) G.push(mate[i] < 0 ? [i] : [i, mate[i]]);
  const wide = (g) => Math.max(...g.map(W));
  G.sort((p, q) => wide(q) - wide(p) || p[0] - q[0]);
  G.forEach((g, k) => {
    for (const i of g) arm[i] = k;
  });
  const cars = G.length,
    all = !!n.scramble && cars > 1;
  let own = all;
  const walk = A.map((_, i) => {
    if (all) return cars;
    if (!drives(i)) return cars > 1 ? 0 : -1;
    let b = -1,
      bs = AHEAD;
    for (let k = 0; k < cars; k++) {
      if (k === arm[i]) continue;
      const s = A[i].lo === 0 ? -1 : Math.max(...G[k].map((j) => -dot(i, j)));
      if (s < bs) {
        b = k;
        break;
      }
    }
    if (b < 0) {
      own = true;
      return cars;
    }
    return b;
  }); // groups are sorted by width: the first one that fits lasts longest
  const need = G.map(() => 8),
    blink = need.slice();
  if (own) {
    need.push(8);
    blink.push(5);
  }
  walk.forEach((k, i) => {
    if (k < 0) return;
    blink[k] = Math.max(blink[k], Math.ceil((W(i) * (all ? 1.35 : 1)) / WALK));
  }); // 1.35: the diagonals of a scramble crossing
  for (let k = 0; k < need.length; k++) if (walk.includes(k)) need[k] = Math.max(need[k], STEADY + blink[k]);
  if (all) {
    need[cars] = SCRAMBLE;
    blink[cars] = Math.min(blink[cars], SCRAMBLE - 12);
  }
  // from the end of a green to the next one: yellow, then red until the last car (6 m long, 10 m/s, 7 m/s when it turns) has left the paths of the next phase, whose first car may arrive at 11 m/s
  const way = (i, j) => Math.sqrt(Math.max(0, T(i) ** 2 + T(j) ** 2 - 2 * T(i) * T(j) * dot(i, j))) * 1.06,
    out = (i, x) => (way(i, x) + 7.5) / (dot(i, x) < -0.8 ? 10 : 7),
    P = need.length; // length of the way from arm i to arm j, seconds until the tail has left it
  const gap = need.map((_, k) => {
    const m = (k + 1) % P;
    let s = 2;
    if (k < cars && P > 1)
      for (const i of G[k]) {
        if (m >= cars) {
          s = Math.max(s, (T(i) * 2 + 7) / 10);
          continue;
        }
        for (const j of G[m]) {
          s = Math.max(s, (T(i) + W(j) / 2 + 7.5) / 10 - Math.max(0, T(j) - W(i) / 2) / 11.1);
          for (let x = 0; x < N; x++)
            if (x !== i && A[x].lo !== 0) s = Math.max(s, out(i, x) - (x === j ? 4 : way(j, x)) / 11.1);
        }
      }
    return YELLOW + Math.min(15, Math.ceil(s - 0.2));
  }); // they meet in the middle, or where both leave the junction by the same arm, or beside the stop line of arm j
  const sum = (l) => l.reduce((a, b) => a + b, 0),
    least = sum(need) + sum(gap),
    load = need.map((_, k) => (k < cars ? Math.max(...G[k].map((i) => LOAD[A[i].cls] ?? 1.4)) : 0));
  /** Greens for a cycle: every phase gets what it needs, the rest goes to the roads with the most traffic. */
  const split = (c) => {
    const g = need.slice();
    let rest = c - least;
    for (; rest > 0; rest--) {
      let b = 0,
        bs = -1;
      for (let k = 0; k < cars; k++) {
        const s = load[k] / (g[k] + 1);
        if (s > bs) {
          bs = s;
          b = k;
        }
      }
      g[b]++;
    }
    return g;
  };
  const base = all ? 120 : FIT.find((c) => c >= least && split(c)[0] >= c * (cars > 2 ? 0.3 : 0.34)) || 120,
    wave = n.sg && n.sg[0] >= least,
    cycle = wave ? n.sg[0] : CYC.find((c) => c >= least && c >= base) || Math.ceil(least);
  let t = 0;
  const phases = split(cycle).map((green, k) => {
    const p = { start: t, green, blink: blink[k] };
    t += green + gap[k];
    return p;
  });
  let offset = n.sg?.[1];
  if (!wave)
    offset = Number.isFinite(n.x) && cars ? passing(n, G, A, phases, cycle) : Math.floor(hash01(n.id, 77) * cycle);
  return { cycle, offset, least, phases, arm, walk };
}
/** Offset with which the green starts when the wave passes. The wave follows the grid of the streets: its directions (steps of 22.5 degrees) are those of the strongest road and of the one across. */
function passing(n, G, A, phases, cycle) {
  let m = 0,
    bs = -1;
  G.forEach((g, k) => {
    const l = Math.max(...g.map((i) => LOAD[A[i].cls] ?? 1.4)) * 2 + g.length;
    if (l > bs) {
      bs = l;
      m = k;
    }
  });
  const q = Math.PI / 8,
    d = A[G[m][0]],
    turn = (((Math.round(Math.atan2(d.dz, d.dx) / q) % 4) + 4) % 4) * q,
    c = Math.cos(turn),
    s = Math.sin(turn);
  let k = 0,
    best = -1;
  G.forEach((g, i) => {
    const v = Math.max(...g.map((j) => Math.abs(A[j].dx * c + A[j].dz * s)));
    if (v > best) {
      best = v;
      k = i;
    }
  });
  return ((Math.round(phases[k].start - (n.x * (c - s) + n.z * (s + c)) / WAVE) % cycle) + cycle) % cycle;
}
const phaseTime = (plan, k, t) => ((((t + plan.offset) % plan.cycle) + plan.cycle) % plan.cycle) - plan.phases[k].start;
/** State of an arm at time t: 'G' | 'Y' | 'R'. Cars entering the junction from that arm obey it. */
export function signalState(plan, armIndex, t) {
  const k = plan.arm[armIndex];
  if (!(k >= 0)) return 'R';
  const u = phaseTime(plan, k, t),
    g = plan.phases[k].green;
  return u >= 0 && u < g ? 'G' : u >= g && u < g + YELLOW ? 'Y' : 'R';
}
/** Seconds that people may still be on the crossing of arm i (blinking included), 0 while they have to wait. */
export function walkLeft(plan, armIndex, t) {
  const k = plan.walk[armIndex];
  if (!(k >= 0)) return 0;
  const u = phaseTime(plan, k, t),
    g = plan.phases[k].green;
  return u >= 0 && u < g ? g - u : 0;
}
/** May people step on the crossing of arm i (over its mouth)? 'W' walk | 'B' blinking: finish, do not start | 'D' wait */
export function walkState(plan, armIndex, t) {
  const l = walkLeft(plan, armIndex, t);
  return l > (plan.phases[plan.walk[armIndex]]?.blink ?? 5) ? 'W' : l > 0 ? 'B' : 'D';
}
/** Vertex colour + material parameters for a lamp lens drawn with M.SIGNAL_LAMP. kind: 0 green 1 yellow 2 red 3 walk 4 don't walk.
 *  mb.color(c).mat(M.SIGNAL_LAMP, p0, p1). start / green are in the plan's seconds, p1 of the walking man: seconds of blinking. */
export function lampCode(plan, armIndex, kind) {
  const p = plan.phases[kind >= 3 ? plan.walk[armIndex] : plan.arm[armIndex]] || { start: 0, green: 0 },
    s = (((p.start - plan.offset) % plan.cycle) + plan.cycle) % plan.cycle;
  return {
    color: ((s & 255) << 16) | ((p.green & 255) << 8) | (plan.cycle & 255),
    p0: kind,
    p1: kind === 3 ? p.blink || 0 : 0,
  };
}
