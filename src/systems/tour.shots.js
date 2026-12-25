// The shots of the tour. plan(k) gets the Kit and returns { track } or { live(t, out), T }; everything is computed from the data files, so it follows new data.
//   k.lead: seconds until the shot begins (for what runs by the timetable); xray: true shows the underground railway; late: how many seconds after the planned
//   moment a live shot may still begin; ease ends low, so that the picture stands nearly still when the cut comes
//   later: true asks for another shot first, because the right moment has not come (the people at the scramble crossing wait for their green)
//   hour: clock time at the start, or [from, to] when the light changes during the shot; join 'fly': the next shot is reached in one flight
import { ROADS as R } from '../../core/constants.js';
import { position, lateral, approach, arcAt } from '../../core/railops.js';
import { signalPlan, walkLeft } from '../../core/signals.js';
import { cbd, lerp } from './tour.kit.js';
import { smooth } from './controls.path.js';
const { min, max, abs, hypot, sin, cos, PI } = Math;
const need = (v, what) => {
    if (!v) throw new Error('no ' + what);
    return v;
  },
  place = (k, id, x, z) => k.D[id] || { x, z };
/** Point in the frame of a landmark (x right, z out of its front), y above its base. */
const local = (l) => {
  const c = cos(l.yaw || 0),
    s = sin(l.yaw || 0);
  return (x, y, z) => [l.x + x * c + z * s, l.y + y, l.z - x * s + z * c];
};

/** Level crossings with houses close by (x, z). The one where a train comes at the right moment is taken, after a look into the road data. */
const LC = [
  6090, -5917, 5374, -5392, 19326, -2425, 5617, -5570, 5669, -5608, 4347, -4639, 8749, -952, 5849, -9897, 5885, -9352,
  7284, -6792, -11811, 671, 5835, -10106, 5966, -5826, 5858, -9761, 4080, -4443, -17933, -560, -12321, 893, -15233,
  2820, 144, -7110, -18048, -900, -16853, 2618, -16585, 3408, 5890, -9266, 9432, -3773, 8677, -894, 5872, -9550, 171,
  -7051, 19324, -2541, 19332, -2146, -12120, 805, -10864, 7570, -18715, 8464, 4878, -14813, 4292, -4599, 10891, 4904,
  -11073, 7553, -1266, -10396, 7794, -7166, 7395, -6874, 9587, -1673, -11745, 643, 11261, 2091, 11298, 5039, -14954,
  -5346, -16543, 3531, 8936, 10851, -1302, -10897, 7214, -6741, -17438, 897, -15615, 3258, -11142, 7547, -10655, 7587,
  4601, -14853, 11470, 2125, -10789, 7576, 5432, -14734, -16045, -2047, 9229, -1334, -17666, 225, -17512, 680, 5500,
  -5485, 8986, -1140, 9395, -1467, 11391, 2112, -16652, 3211, -15798, 3467, 10768, 4863,
];

export const SHOTS = [
  {
    id: 'bay',
    zh: '湾岸序曲',
    sub: '虹岛与海虹大桥之后，是霁海都的天际线',
    hour: 12.6,
    join: 'fly',
    plan(k) {
      // begins with everything at once: island in the corner, suspension bridge, green embankment, the tower before the skyline, mountains
      const b = need(k.L.rainbow_bridge, 'bridge'),
        t = need(k.L.seikai_tower, 'tower'),
        c = cbd(k),
        P = (x, y, z) => [b.x + x, y, b.z + z];
      return {
        track: k.bake(
          k.curve(
            [P(-1250, 480, 2150), P(-800, 460, 1600), P(300, 420, 700), P(1500, 380, -350), P(2500, 400, -1500)],
            20,
          ),
          {
            T: 21,
            ease: [0.12, 0],
            look: k.at(
              [lerp(b.x, t.x, 0.72), 60, lerp(b.z, t.z, 0.72)],
              [lerp(t.x, c.x, 0.55), t.y + 120, lerp(t.z, c.z, 0.55)],
            ),
            fov: [45, 47],
            soft: 1.2,
            wide: 4,
          },
        ),
      };
    },
  },
  {
    id: 'skyline',
    zh: '天际线',
    sub: '丸台超高层群',
    hour: 13.2,
    plan(k) {
      const c = cbd(k);
      return {
        track: k.bake(k.around(c.x, c.z, 1750, 1150, 158, 52, c.y + 420, c.y + 330), {
          T: 18,
          ease: [0, 0.12],
          look: k.at([c.x, c.y + 150, c.z], [c.x, c.y + 215, c.z]),
          fov: [50, 46],
          keep: { m: 35, r: 30, g: 60 },
          soft: 1,
          wide: 4,
        }),
      };
    },
  },
  {
    id: 'river',
    zh: '澄川桥影',
    sub: '贴着水面，从一座座桥下穿过',
    hour: 14.3,
    async plan(k) {
      const r = need(k.rivers.find((q) => q.id === 'sumikawa') || k.rivers.find((q) => q.kind === 'river'), 'river'),
        P = k.dense(
          r.pts.map((p) => [p.x, p.level, p.z]),
          10,
        ),
        c = cbd(k),
        len = 125,
        X = [];
      let best = null,
        on = null; // X: bridges over the river in its order; len * 10 m
      P.forEach((p, i) => {
        let g = null;
        k.decks(p[0], p[2], 0, (lo, hi, y, q) => {
          if (!g || q.e) g = { i, q, ok: lo - p[1] > 3.4 && q.e?.st === 'B' && q.e.cls > R.RAMP };
        });
        if (g && !on) X.push(g);
        on = g;
      });
      for (let i = 0; i + len < P.length; i += 4)
        for (const up of [0, 1]) {
          let b = 0;
          const seen = new Set();
          for (const x of X) {
            const j = up ? i + len - x.i : x.i - i;
            if (j < 38 || j > len - 26) continue;
            const kind = x.q.e?.br || 'rail';
            b += x.ok ? (seen.has(kind) ? 0.8 : 1.25) : -1.2;
            seen.add(kind);
          }
          const m = P[i + (len >> 1)],
            a = P[up ? i + len : i],
            e = P[up ? i : i + len],
            f =
              ((e[0] - a[0]) * (c.x - m[0]) + (e[2] - a[2]) * (c.z - m[2])) /
              (hypot(e[0] - a[0], e[2] - a[2]) * hypot(c.x - m[0], c.z - m[2]) || 1),
            s = min(b, 5) * 1.5 - hypot(m[0] - c.x, m[2] - c.z) / 4000 + f * 0.5;
          if (!best || s > best.s) best = { s, i, up };
        }
      await k.breath();
      let L = need(best, 'river stretch') && P.slice(best.i, best.i + len + 1);
      if (best.up) L = L.reverse();
      await k.near(L);
      const M = [];
      let was = null;
      L.forEach((p, i) => {
        let g = null;
        k.decks(p[0], p[2], 0, (lo, hi, y, q) => {
          if (!g || q.e) g = q;
        });
        if (g && !was) {
          const m = k.span(g, p[0], p[2]);
          M.push([i, m ? m[0] - p[0] : 0, m ? m[1] - p[2] : 0]);
        }
        was = g;
      }); // between the piers
      if (M.length)
        L = L.map((p, i) => {
          let j = M.findIndex((m) => m[0] >= i);
          if (j < 0) j = M.length;
          const a = M[max(0, j - 1)],
            b = M[min(M.length - 1, j)],
            t = b[0] > a[0] ? smooth((i - a[0]) / (b[0] - a[0])) : 0;
          return [p[0] + lerp(a[1], b[1], t), p[1], p[2] + lerp(a[2], b[2], t)];
        });
      const h = (u) => lerp(85, 4.4, smooth(u / 0.23)) + 62 * smooth((u - 0.87) / 0.13);
      return {
        track: k.bake(
          L.map((p, i) => [p[0], p[1] + h(i / len), p[2]]),
          {
            T: 17,
            ease: [0.8, 0.15],
            look: k.follow(L, 170, (u) => lerp(-60, 9, smooth((u - 0.04) / 0.24)) - 8 * smooth((u - 0.84) / 0.16)),
            fov: [54, 62],
            keep: { m: 10, r: 8, g: 1.8 },
            decks: 'under',
            soft: 0.7,
            turn: 1.1,
            wide: 1.6,
          },
        ),
        low: true,
      };
    },
  },
  {
    id: 'weir',
    zh: '樱川堰',
    sub: '一级级矮堰，两岸樱花',
    hour: 14.7,
    async plan(k) {
      // upstream over the weir, between the rows of cherry trees, where no bridge stands in the way
      const r = need(
          k.rivers.find((q) => q.id === 'sakura'),
          'river',
        ),
        P = k
          .dense(
            r.pts.map((p) => [p.x, p.level, p.z]),
            6,
          )
          .reverse(),
        c = cbd(k),
        n = 46;
      let best = null;
      for (const w of k.works) {
        if (w.kind !== 'weir' || w.river !== r.id) continue;
        let i = 0,
          d = 1e9;
        P.forEach((p, j) => {
          const q = hypot(p[0] - w.x, p[2] - w.z);
          if (q < d) {
            d = q;
            i = j;
          }
        });
        if (d > 40 || i < 34 || i + 14 > P.length) continue;
        await k.breath();
        const L = P.slice(i - 32, i + 14);
        let bad = 0;
        for (const p of L) k.decks(p[0], p[2], 6, () => bad++);
        const a = L[0],
          e = L[n - 8],
          s =
            k.walls(L, 60) * 0.5 - bad * 14 - hypot(w.x - c.x, w.z - c.z) / 250 + hypot(a[0] - e[0], a[2] - e[2]) / 12;
        if (!best || s > best.s) best = { s, L, w };
      }
      const { L, w } = need(best, 'weir');
      await k.near(L);
      return {
        track: k.bake(
          L.map((p, i) => [p[0], p[1] + lerp(4.6, 13, smooth(i / n)), p[2]]),
          {
            T: 15,
            ease: [0.8, 0.12],
            look: k.mix(k.at([w.x, w.level2 + 1, w.z]), k.follow(L, 90, -9), 0.3, 0.78),
            fov: [56, 58],
            keep: { m: null, g: 3.6 },
            decks: 'over',
            soft: 1.2,
            turn: 1.3,
          },
        ),
        low: true,
      };
    },
  },
  {
    id: 'knot',
    zh: '高架立交',
    sub: '匝道一圈绕着一圈，车流从不停歇',
    hour: 15.1,
    plan(k) {
      const d = place(k, 22, -12900, 6200),
        c = cbd(k),
        q = need(k.knot(d.x + 800, d.z - 1200, 2400) || k.knot(c.x, c.z, 14000), 'interchange');
      return {
        track: k.bake(k.around(q.x, q.z, 400, 270, 200, 128, q.y + 190, q.y + 96), {
          T: 15,
          ease: [0.8, 0.12],
          look: k.at([q.x, q.y - 14, q.z], [q.x, q.y - 4, q.z]),
          fov: [54, 52],
          keep: { m: 26, r: 16, g: 30 },
          soft: 1,
          wide: 4,
        }),
        low: true,
      };
    },
  },
  {
    id: 'expressway',
    zh: '都心环状线',
    sub: '高架上的午后车流',
    hour: 15.4,
    async plan(k) {
      const c = cbd(k),
        L = need(await k.expressway(c.x, c.z, 4200, 700), 'expressway');
      return {
        track: k.bake(
          L.map((p) => [p[0], p[1] + 4.4, p[2]]),
          {
            T: 15,
            ease: [0.85, 0.2],
            look: k.follow(L, 80, -2.5),
            fov: 60,
            keep: { m: null, g: 3 },
            decks: null,
            soft: 0.55,
            turn: 0.7,
          },
        ),
        low: true,
      };
    },
  },
  {
    id: 'railcross',
    zh: '铁道口',
    sub: '警铃响起，栏杆落下，电车从巷子尽头驶过',
    hour: 16,
    async plan(k) {
      const tr = need(k.app.trains?.net, 'timetable'),
        t0 = k.app.trains.time,
        ops = [...tr.lines.values()].filter((op) => !op.deep && /private|main/.test(op.kind)),
        V = [0, 0, 0],
        C = [];
      for (let i = 0; i < LC.length; i += 2) {
        await k.breath();
        for (const op of ops) {
          const s = arcAt(op, LC[i], LC[i + 1]);
          op.path.at(s, 0, V);
          if (hypot(V[0] - LC[i], V[2] - LC[i + 1]) > 9) continue;
          const w = approach(op, s, t0 + k.lead + 1.5, 14);
          if (w > 4.5 && w < 13.5) C.push({ op, s, w, i, x: V[0], y: V[1], z: V[2] });
        }
      }
      let best = null;
      for (const q of C.slice(0, 9)) {
        // stands on the road, a few steps from the barrier, on the side with the better view
        await k.W.need(q.x, q.z, 60);
        for (const t of k.W.t.values())
          for (const e of t.edges) {
            if (!e.lc?.length || !e.p.some((p) => hypot(p[0] - q.x, p[2] - q.z) < 120)) continue;
            const L = k.dense(e.p, 1.5);
            let j = -1,
              d = 5;
            L.forEach((p, i) => {
              const v = hypot(p[0] - q.x, p[2] - q.z);
              if (v < d) {
                d = v;
                j = i;
              }
            });
            if (j < 0) continue;
            const a = L[max(0, j - 5)],
              b = L[min(L.length - 1, j + 5)],
              l = hypot(b[0] - a[0], b[2] - a[2]) || 1,
              ux = (b[0] - a[0]) / l,
              uz = (b[2] - a[2]) / l;
            for (const f of [1, -1]) {
              const at = (m, y, r = 0) => [q.x + ux * f * m - uz * f * r, q.y + y, q.z + uz * f * m + ux * f * r],
                line = k.dense([at(33, 0), at(17, 0)], 2),
                F = [];
              let bad = k.hits(line, 4) * 4;
              for (const p of line) {
                k.W.floors(p[0], p[2], F);
                let ok = false;
                for (let i = 0; i < F.length; i += 2) if (F[i + 1] === 1 && abs(F[i] - q.y) < 2.5) ok = true;
                if (!ok) bad++;
              }
              const s =
                k.walls(line, 16) * 0.4 +
                k.shops([at(20, 0), at(8, 0), at(-10, 0), at(-24, 0)], 16) * 0.5 -
                bad * 12 -
                q.i * 0.05;
              if (!best || s > best.s) best = { s, q, at };
            }
          }
      }
      const { q, at } = need(best, 'train at a level crossing');
      return {
        track: k.bake(k.dense([at(34, 6.2, 0.6), at(18, 3.5, 0.2)], 0.5), {
          T: 17,
          ease: [0.7, 0.1],
          look: k.at(at(-2, 1.6), at(-6, 2.4)),
          fov: [60, 56],
          keep: { m: null, g: 1.6 },
          decks: null,
          soft: 0.8,
          turn: 1,
        }),
        low: true,
        info: [q.op.id, q.w, q.x, q.z],
      };
    },
  },
  {
    id: 'train',
    zh: '环状线',
    sub: '贴着车顶，穿过楼群',
    hour: 16.2,
    async plan(k) {
      const T = 16,
        app = k.app,
        tr = app.trains,
        c = cbd(k),
        o = {},
        now = (tr?.time ?? 0) + k.lead;
      let best = null;
      const top = (kind) => (kind === 'monorail' ? 6.5 : 10.5);
      if (tr?.net?.trains)
        for (const q of tr.net.trains) {
          const op = q.op;
          if (!op || !['loop', 'main', 'private', 'monorail', 'hsr'].includes(op.kind)) continue;
          position(op, q, now, o);
          if (o.state !== 'run' || o.left < T + 3 || o.v < 9) continue;
          const p = [0, 0, 0];
          op.path.at(o.s, 0, p);
          const d = hypot(p[0] - c.x, p[2] - c.z);
          if (d > 14000) continue;
          await k.breath();
          const s0 = o.s,
            L = [];
          let bad = 0;
          for (let t = 0; t <= T + 4; t += 0.5) {
            position(op, q, now + t, o);
            const v = [0, 0, 0],
              s = o.s + o.dir * (q.len / 2 - 30);
            op.path.at(s, lateral(op, o.sv, o.dir, s) + 2.5, v);
            for (const st of op.stations || []) {
              let u = abs(st.s - s);
              if (op.path.closed) u = min(u, op.path.L - u);
              if (u < (st.len || 200) / 2 + 15) bad += 0.7;
            }
            /* its roof would fill the picture */ if (op.path.st[op.path.span(op.path.wrap(s))] === 'T') bad += 9;
            else if (op.path.st[op.path.span(op.path.wrap(s))] === 'B') bad += 1;
            /* girders beside the roof */ L.push(v);
          }
          const s =
            k.walls(L, 50) -
            k.hits(L, top(op.kind), 3) * 120 -
            bad * 40 -
            d / 250 +
            (op.kind === 'loop' ? 25 : 0) +
            abs(o.s - s0) / 6;
          if (!best || s > best.s) best = { s, q, op };
        }
      if (best) {
        const { q, op } = best,
          t0 = now - 1.5,
          n = 24,
          line = [],
          G = [];
        for (let i = 0; i <= (T + 10) * n; i++) {
          position(op, q, t0 + i / n, o);
          const s = o.s + o.dir * (q.len / 2 - 30),
            f = o.s + o.dir * (q.len / 2 + 85),
            a = [0, 0, 0],
            b = [0, 0, 0];
          op.path.at(s, lateral(op, o.sv, o.dir, s) + 2.5, a);
          op.path.at(f, lateral(op, o.sv, o.dir, f), b);
          line.push([a[0], a[1] + top(op.kind), a[2]]);
          G.push(b);
        }
        const V = roof(line, G, n, 0),
          open = (sd) => {
            let w = 400;
            for (let t = 7; t <= T; t += 1) {
              const q = V(t, 0, {});
              for (const a of [12, 26]) {
                const y = ((q.yaw + sd * a) * PI) / 180;
                w = min(w, k.W.far.ray(q, { x: sin(y), y: 0, z: -cos(y) }, 400));
              }
            }
            return w;
          },
          a = open(1),
          b = open(-1),
          side = max(a, b) < 35 ? 0 : (a >= b ? 1 : -1) * (max(a, b) > 90 ? 20 : 11);
        return { live: roof(line, G, n, side), T, sync: t0, late: 7, low: true };
      } // plays along with the clock of the timetable
      const l = need(k.lines.find((q) => q.kind === 'loop') || k.lines.find((q) => q.kind === 'main'), 'railway'),
        S = (l.stations || []).filter((s) => Number.isFinite(s.s)),
        a = S[1]?.s ?? 0,
        L = [];
      for (let s = a + 180; s < a + 180 + 27 * T; s += 5) {
        const p = [0, 0, 0];
        l.path.at(s, 1.8, p);
        L.push([p[0], p[1] + top(l.kind), p[2]]);
      }
      return {
        track: k.bake(L, { T, look: k.ahead(80, -6), fov: 58, keep: { m: null, g: 3 }, decks: null, soft: 0.6 }),
        low: true,
      };
    },
  },
  {
    id: 'port',
    zh: '东浜码头',
    sub: '岸桥林立，万箱待发',
    hour: 16.4,
    plan(k) {
      const P = local(need(k.L.container_port, 'port'));
      return {
        track: k.bake(k.curve([P(500, 84, 74), P(250, 64, 52), P(-20, 54, 36)], 8), {
          T: 15,
          ease: [0.8, 0.12],
          look: k.at(P(-60, 20, 80), P(-420, 30, 110)),
          fov: [52, 54],
          keep: { m: null, g: 40 },
          marks: false,
          soft: 1.1,
          wide: 4,
        }),
      };
    },
  },
  {
    id: 'airport',
    zh: '霁海国际机场',
    sub: '填海而成的空港',
    hour: 16.8,
    plan(k) {
      const P = local(need(k.L.airport_terminal, 'airport'));
      return {
        track: k.bake(k.curve([P(-820, 62, -430), P(-400, 42, -330), P(60, 38, -310), P(520, 58, -380)], 8), {
          T: 16,
          ease: [0.8, 0.12],
          look: k.at(P(-260, 6, -130), P(140, 10, -90)),
          fov: [54, 52],
          keep: { m: null, g: 34 },
          marks: false,
          soft: 1.2,
          wide: 4,
        }),
      };
    },
  },
  {
    id: 'temple',
    zh: '云见寺',
    sub: '老城的黄昏，香火与五重塔',
    hour: 17.5,
    plan(k) {
      const l = need(k.L.unkenji, 'temple'),
        P = local(l);
      return {
        track: k.bake(
          k.curve([P(8, 27, 262), P(0, 19, 190), P(0, 19, 80), P(26, 30, -10), P(82, 50, -60), P(120, 66, -150)], 3),
          {
            T: 17,
            ease: [0.7, 0.12],
            look: k.mix(k.at(P(0, 6, 40), P(0, 12, -80)), k.at(P(-20, 18, -70), P(-40, 14, -40)), 0.5, 0.8),
            fov: [54, 50],
            keep: { m: 9, r: 7, g: 4 },
            marks: false,
            soft: 1,
            turn: 1.1,
          },
        ),
        low: true,
      };
    },
  },
  {
    id: 'stairs',
    zh: '山手石阶',
    sub: '石阶一路向下，尽头是海',
    hour: 17.2,
    async plan(k) {
      let L = need(
        await k.stairs(
          [
            [-14760, 8200],
            [-14100, 6900],
            [-15060, 5930],
            [-16200, 4900],
            [-17300, 7750],
            [-19200, 7050],
          ],
          420,
          [0.15, 1],
        ),
        'stairs',
      );
      L = L.slice(3, -4);
      const n = L.length,
        a = L[0],
        z = L[n - 1],
        v = L[max(0, n - 6)],
        G = [...L];
      for (let j = 1; j <= 14; j++)
        G.push([
          z[0] + ((z[0] - v[0]) / 5) * j,
          z[1] + max(-0.6, (z[1] - v[1]) / 5) * j * 0.6,
          z[2] + ((z[2] - v[2]) / 5) * j,
        ]);
      let i = 0;
      return {
        track: k.bake(
          L.map((p, j) => [p[0], p[1] + lerp(2.5, 2.9, j / n), p[2]]),
          {
            T: 16,
            ease: [0.45, 0.12],
            look: (u, x, y, z) => {
              while (i < n - 1 && hypot(L[i + 1][0] - x, L[i + 1][2] - z) <= hypot(L[i][0] - x, L[i][2] - z)) i++;
              const q = G[i + 8],
                e = G[min(G.length - 1, max(n + 6, i + 13))],
                t = smooth((u - 0.1) / 0.5) * 0.55;
              return [lerp(q[0], e[0], t), lerp(q[1] + 1.5, e[1] + 6, t), lerp(q[2], e[2], t)];
            },
            fov: [62, 58],
            keep: { m: null, g: 2.2 },
            decks: null,
            soft: 1.2,
            turn: 1.3,
          },
        ),
        low: true,
        info: a,
      };
    },
  },
  {
    id: 'canyon',
    zh: '鹭湾步道网',
    sub: '楼宇之间，人行天桥一层叠着一层',
    hour: 17.7,
    async plan(k) {
      const d = place(k, 56, -16400, 8750),
        L = need(
          await k.street(d.x - 200, d.z + 380, 900, 330, 13, [R.TRUNK, R.BOULEVARD, R.AVENUE, R.COLLECTOR, R.STREET], {
            score: (p) => {
              const c = k.crossed(p);
              return min(c.ways, 14) * 12 + min(c.side, 3) * 50 + min(c.cross, 5) * 26 + k.walls(p, 24) * 0.5;
            },
          }),
          'street',
        ).slice(0, -18);
      return {
        track: k.bake(
          L.map((p, i) => [p[0], p[1] + lerp(8.6, 15, smooth(i / L.length)), p[2]]),
          {
            T: 17,
            ease: [0.7, 0.12],
            look: k.follow(L, 60, (u) => lerp(-5, -10, smooth(u))),
            fov: 66,
            keep: { m: null, g: 6 },
            decks: 'over',
            soft: 1.1,
            turn: 1.1,
          },
        ),
        low: true,
        info: [L[0], L.at(-1), k.crossed(L)],
      };
    },
  },
  {
    id: 'peak',
    zh: '狮子岭日落',
    sub: '华灯初上的竖向之城',
    hour: [18.35, 19.7],
    plan(k) {
      const l = need(k.L.peak_tower, 'peak'),
        d = place(k, 56, -16400, 8750),
        a = Math.atan2(d.x - l.x, -(d.z - l.z)),
        P = (f, s, y) => [l.x + sin(a) * f - cos(a) * s, l.y + y, l.z - cos(a) * f - sin(a) * s],
        Q = (f, s, y) => {
          const p = P(f, s, 0);
          p[1] = y;
          return p;
        };
      return {
        track: k.bake(k.curve([P(-460, -330, 230), P(-270, -150, 190), P(-60, 90, 160), P(190, 260, 165)], 5), {
          T: 17,
          ease: [0.6, 0.12],
          look: k.at(Q(1700, 300, 20), Q(1500, -500, 60)),
          fov: [52, 48],
          soft: 1.2,
          wide: 4,
        }),
      };
    },
  },
  {
    id: 'crossing',
    zh: '坂谷十字路口',
    sub: '绿灯亮起，人潮从四面涌来',
    hour: 19.4,
    async plan(k) {
      // from above the traffic of one arm down towards the scramble crossing, the station tower behind it
      const l = need(k.L.sakaya_crossing, 'crossing'),
        s = k.L.sakaya_sky || { x: l.x + 200, z: l.z - 200, y: l.y, h: 200 },
        W = k.W;
      await W.need(l.x, l.z, 220);
      k.ways();
      let N = null;
      for (const t of W.t.values())
        for (const n of t.nodes) {
          const d = hypot(n.x - l.x, n.z - l.z);
          if (d > 180 || !(n.arms?.length > 2)) continue;
          const q = n.arms.reduce((v, a) => v + (a.w || 0), 0) - d * 0.3 + (n.scramble ? 1000 : 0);
          if (!N || q > N.q) N = { q, ...n };
        }
      need(N, 'junction');
      let best = null;
      for (const a of N.arms)
        for (const r of [-0.3, 0, 0.3]) {
          const at = (f, y, o = r) => [N.x + a.dx * f - a.dz * o * a.w, N.y + y, N.z + a.dz * f + a.dx * o * a.w],
            way = [at(54, 18), at(40, 13), at(25, 8.6), at(17, 6.8)],
            e = way[2],
            v = [s.x - e[0], s.z - e[2]],
            w = hypot(...v);
          let n =
            k.hits(k.curve(way, 4), 0, 0) * 4 +
            (a.w < 9 ? 6 : 0) +
            ((v[0] * a.dx + v[1] * a.dz) / w) * 5 -
            n0(k, N, a) / 30;
          for (const p of way) {
            const d = hypot(N.x - p[0], N.y - p[1], N.z - p[2]);
            if (
              W.far.ray(
                { x: p[0], y: p[1], z: p[2] },
                { x: (N.x - p[0]) / d, y: (N.y - p[1]) / d, z: (N.z - p[2]) / d },
                d,
              ) <
              d * 0.9
            )
              n += 8;
          }
          if (!best || n < best.n) best = { n, way, at };
        }
      const { way, at } = best,
        sig = signalPlan(N);
      const go = [];
      for (let t = 3; t < 21; t++)
        if (N.arms.some((_, i) => walkLeft(sig, i, k.app.time + k.lead + t) > 12)) go.push(t); // seconds in which people set out
      return {
        later: go.length < 6 || go[0] > 12,
        track: k.bake(k.curve(way, 1), {
          T: max(17, min(23, (go[0] || 0) + 11)),
          ease: [0.7, 0.1],
          look: k.mix(k.at(at(-2, 0, 0)), k.at(at(-16, 2.5, 0)), 0.45, 1),
          fov: [58, 64],
          keep: { m: null, g: 6 },
          decks: null,
          soft: 1,
          turn: 1.2,
        }),
        low: true,
        info: [way[0], go[0], go.length],
      };
    },
  },
  {
    id: 'arcade',
    zh: '押川商店街',
    sub: '拱廊下灯火相连，人声不散',
    hour: 19.8,
    async plan(k) {
      const L = need(
        await k.street(3300, -60, 900, 190, 3, [R.PEDESTRIAN], {
          kind: ['arcade'],
          score: (p) => min(k.shops(p), 40) * 4 - k.bends(p),
        }),
        'arcade',
      );
      return {
        track: k.bake(
          L.map((p) => [p[0], p[1] + 2.9, p[2]]),
          {
            T: 15,
            ease: [0.8, 0.12],
            look: k.follow(L, 26, 0.3),
            fov: 64,
            keep: { m: null, g: 2 },
            decks: null,
            soft: 1,
            turn: 1.1,
          },
        ),
        low: true,
        info: [L[0], L.at(-1)],
      };
    },
  },
  {
    id: 'neon',
    zh: '歌门之夜',
    sub: '不夜街的霓虹',
    hour: 20.5,
    async plan(k) {
      const d = place(k, 17, -10350, -1250),
        L = need(
          await k.street(d.x + 200, d.z - 190, 330, 220, 4, [R.PEDESTRIAN], {
            kind: ['mall'],
            name: /一番街/,
            score: (p) => min(k.shops(p), 45) * 5 + min(k.walls(p, 16), 25) * 3 - k.bends(p) * 1.5,
          }),
          'street',
        );
      return {
        track: k.bake(
          L.map((p, i) => [p[0], p[1] + lerp(4.3, 5.4, i / L.length), p[2]]),
          {
            T: 17,
            ease: [0.8, 0.12],
            look: k.follow(L, 32, 1.4),
            fov: 66,
            keep: { m: null, g: 2.4 },
            decks: 'under',
            soft: 1,
            turn: 1.1,
          },
        ),
        low: true,
        info: [L[0], L.at(-1)],
      };
    },
  },
  {
    id: 'park',
    zh: '虹岛夜色',
    sub: '摩天轮、大桥与对岸的灯火',
    hour: 20.9,
    plan(k) {
      const l = need(k.L.ferris_park, 'park'),
        c = cbd(k);
      return {
        track: k.bake(k.around(l.x, l.z, 620, 430, 128, 214, l.y + 72, l.y + 138), {
          T: 18,
          ease: [0.7, 0.12],
          look: k.at([l.x + 60, l.y + 45, l.z], [lerp(l.x, c.x, 0.22), l.y + 60, lerp(l.z, c.z, 0.22)]),
          fov: [50, 52],
          soft: 1,
          wide: 4,
        }),
      };
    },
  },
  {
    id: 'tower',
    zh: '霁海塔',
    sub: '夜里最亮的坐标',
    hour: 21.3,
    plan(k) {
      const l = need(k.L.seikai_tower, 'tower');
      return {
        track: k.bake(k.around(l.x, l.z, 640, 470, 232, 128, l.y + 120, l.y + 285), {
          T: 18,
          ease: [0.6, 0.12],
          look: k.at([l.x, l.y + 130, l.z], [l.x + 60, l.y + 190, l.z - 120]),
          fov: [54, 50],
          keep: { m: 22, r: 20, g: 30 },
          soft: 1,
          wide: 4,
        }),
      };
    },
  },
  {
    id: 'metro',
    zh: '地下之城',
    sub: '街道之下，八条地铁昼夜穿行',
    hour: 22,
    xray: true,
    plan(k) {
      const c = cbd(k);
      return {
        track: k.bake(k.around(c.x, c.z, 2300, 1250, 205, 140, c.y + 1050, c.y + 430), {
          T: 15,
          ease: [0.8, 0.12],
          look: k.at([c.x, c.y - 60, c.z], [c.x + 100, c.y - 40, c.z - 100]),
          fov: [50, 48],
          keep: { m: 60, r: 30, g: 60 },
          soft: 1,
          wide: 4,
        }),
      };
    },
  },
  {
    id: 'dam',
    zh: '苍岳与奥澄湖',
    sub: '破晓时分，城市的水源',
    hour: [4.9, 6.3],
    plan(k) {
      const l = need(k.L.dam, 'dam'),
        P = local(l);
      return {
        track: k.bake(
          k.curve(
            [
              P(120, 120, 1250),
              P(40, 70, 780),
              P(-20, 62, 400),
              P(-60, 95, 120),
              P(-160, 175, -330),
              P(-240, 250, -760),
            ],
            8,
          ),
          {
            T: 18,
            ease: [0.7, 0.12],
            look: k.mix(k.at(P(0, 40, 0), P(0, 50, -40)), k.at(P(-500, 60, -2300), P(-900, 120, -3000)), 0.42, 0.78),
            fov: [50, 54],
            keep: { m: 18, r: 14, g: 24 },
            marks: true,
            soft: 1.3,
            turn: 1.4,
            wide: 4,
          },
        ),
      };
    },
  },
  {
    id: 'fields',
    zh: '田代清晨',
    sub: '水田、散村与远山',
    hour: 7.1,
    plan(k) {
      const d = place(k, 52, 12600, -15000),
        m = k.L.observatory || { x: -20000, z: -16600 },
        L = k.above(
          k.curve(
            [
              [d.x + 1500, 0, d.z + 700],
              [d.x + 700, 0, d.z + 160],
              [d.x - 300, 0, d.z - 120],
              [d.x - 1300, 0, d.z - 40],
            ],
            10,
          ),
          (u) => lerp(150, 58, smooth(u * 1.4)),
        );
      return {
        track: k.bake(L, {
          T: 17,
          ease: [0.8, 0.12],
          look: k.mix(k.ahead(300, -75), () => [m.x, 520, m.z], 0.35, 1),
          fov: [52, 46],
          soft: 1.4,
          turn: 1.4,
          wide: 4,
          keep: { m: 25, r: 14, g: 25 },
        }),
      };
    },
  },
];
/** Ride above a train that runs by the timetable: line and gaze points at n samples per second from the time of planning; the view turns by `turn` degrees. */
function roof(line, gaze, n, turn) {
  const at = (A, t, k) => {
      const u = max(0, min(A.length - 1.001, t * n)),
        i = u | 0;
      return lerp(A[i][k], A[i + 1][k], u - i);
    },
    W = [];
  for (let i = -9; i <= 9; i++) W.push([i * 0.05, Math.exp((-i * i) / 32)]);
  const sum = W.reduce((s, w) => s + w[1], 0),
    soft = (A, t, k) => {
      let v = 0;
      for (const [d, w] of W) v += at(A, t + d, k) * w;
      return v / sum;
    };
  let last = null;
  return (t, sync, o) => {
    const s = max(0, t + sync) + 0.5,
      x = soft(line, s, 0),
      y = soft(line, s, 1),
      z = soft(line, s, 2),
      gx = soft(gaze, s, 0) - x,
      gy = soft(gaze, s, 1) - y,
      gz = soft(gaze, s, 2) - z,
      a = (Math.atan2(gx, -gz) * 180) / PI,
      side = turn * smooth((t - 7) / 7);
    o.x = x;
    o.y = y;
    o.z = z;
    if (last === null || t < 0.05) last = a;
    last = a - Math.round((a - last) / 360) * 360;
    o.yaw = last + side;
    o.pitch = (Math.atan2(gy, hypot(gx, gz)) * 180) / PI + 2;
    o.fov = 58;
    return o;
  };
}

/** How high the city stands behind a junction, seen from one of its arms. */
function n0(k, N, a) {
  return k.walls(
    [40, 60, 85].map((f) => [N.x - a.dx * f, N.y, N.z - a.dz * f]),
    40,
  );
}
