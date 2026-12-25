// Soundscape of the city, fully synthesised (ambience.synth.js). Silent and without any audio object until it is switched on.
//   app.ambience.setEnabled(true | false)   call it from a click or key press, browsers allow sound only then          .enabled
//   app.ambience.volume = 0..1 (default 0.6)      .levels  loudness of the beds now      .onChange(cb)      remembered: when sound was on at the last visit, the first click or key brings it back
// What is heard depends on height, zone, hour and weather: the sea near the coast, wind high up, the hum of the city, big roads, passing cars, pedestrian signals
// in step with the lamps, trains with their joints, level crossings, station melodies, birds, cicadas, crickets, the temple bell at dusk, horns in the harbour.
import { G } from '../engine/globals.js';
import { ZONES as Z, NODE_CTRL } from '../../core/constants.js';
import { signalPlan, walkState } from '../../core/signals.js';
import { Rng } from '../../core/rng.js';
import { zoneMap, data } from '../ui/mapdata.js';
import { store } from '../ui/dom.js';
import { Soundscape, BEDS } from './ambience.synth.js';
const { min, max, hypot, exp, floor, sin, cos, atan2 } = Math,
  clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v),
  ramp = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  },
  span = (h, a, b, c, d) => ramp(a, b, h) * (1 - ramp(c, d, h));
const URBAN = new Set([
    Z.CBD,
    Z.COMMERCIAL,
    Z.MIXED,
    Z.RES_HIGH,
    Z.RES_MID,
    Z.VERTICAL,
    Z.INDUSTRIAL,
    Z.PORT,
    Z.WATERFRONT,
    Z.OLDTOWN,
    Z.CIVIC,
    Z.POOR,
  ]),
  GREEN = new Set([Z.PARK, Z.FOREST, Z.HERITAGE, Z.RIVERSIDE, Z.FARM, Z.HILLSIDE, Z.SUBURB]),
  WOOD = new Set([Z.FOREST, Z.PARK, Z.HERITAGE]),
  RING = Array.from({ length: 8 }, (_, i) => [cos(i * 0.7854), sin(i * 0.7854)]),
  RC = 120;

export async function create(app) {
  let ctx = null,
    syn = null,
    on = false,
    volume = 0.6,
    stop = 0,
    turn = 0,
    clock = 0,
    zones = null,
    roads = null,
    roadJob = null,
    asked = false;
  const r = new Rng(20261223),
    cbs = [],
    cells = new Set(),
    L = Object.fromEntries(BEDS.map((k) => [k, 0]));
  const env = { agl: 0, near: 1, green: 0, wood: 0, urban: 0, port: 0, sea: 0, road: 0 },
    next = { bird: 0, gull: 0, horn: 0, bell: 0, chirp: 0, ding: 0, clack: 0, strokes: 0 },
    passed = new Map(),
    played = new Map();
  let ringing = Infinity,
    train = null,
    node = null,
    plan = null,
    nx = 1e9,
    nz = 1e9;
  app.tiles?.onCell((ev, c) => {
    if (c.lod !== 0) return;
    if (ev === 'show') {
      cells.add(c);
      nx = 1e9;
    } else cells.delete(c);
  });
  const cam = app.camera.position,
    pan = (x, z) => {
      const a = atan2(x - cam.x, -(z - cam.z)) + app.camera.rotation.y,
        d = hypot(x - cam.x, z - cam.z);
      return sin(a) * 0.8 * min(1, d / 15);
    }; // yaw 0 looks north
  // ---- what is around the camera; one of these small questions per turn
  const tasks = [
    () => {
      // height, zone, coast
      env.agl = max(0, cam.y - max(0, app.ground(cam.x, cam.z) || 0));
      env.near = exp(-env.agl / 70);
      let g = 0,
        w = 0,
        u = 0,
        p = 0,
        s = 0;
      const R = 90 + env.agl * 0.5;
      for (const [i, [a, b]] of RING.entries()) {
        const k = i & 1 ? R : R * 0.4,
          z = zones?.at(cam.x + a * k, cam.z + b * k) ?? 0;
        g += GREEN.has(z);
        w += WOOD.has(z);
        u += URBAN.has(z);
        p += z === Z.PORT || z === Z.WATERFRONT;
        for (const [d, v] of [
          [40, 0.5],
          [130, 0.28],
          [320, 0.14],
          [700, 0.08],
        ])
          if ((app.coarse?.at(cam.x + a * d, cam.z + b * d) ?? 9) < -0.8) s += v / 5;
      }
      env.green = g / 8;
      env.wood = w / 8;
      env.urban = u / 8;
      env.port = p / 8;
      env.sea = clamp(s) * exp(-env.agl / 220);
    },
    () => {
      // big roads
      if (roadJob) {
        for (let n = 0; n < 400 && roadJob.i < roadJob.a.length; n++) {
          const e = roadJob.a[roadJob.i++],
            v = e?.cls === 0 ? 1 : e?.cls === 2 ? 0.85 : e?.cls === 3 || e?.cls === 4 ? 0.5 : 0;
          if (!v || e.st === 'T' || !Array.isArray(e.p)) continue;
          let acc = 99;
          for (let k = 0; k < e.p.length; k++) {
            const q = e.p[k];
            if (k) acc += hypot(q[0] - e.p[k - 1][0], q[2] - e.p[k - 1][2]);
            if (acc < 40) continue;
            acc = 0;
            const key = floor(q[0] / RC) * 4096 + floor(q[2] / RC);
            let c = roads.get(key);
            if (!c) roads.set(key, (c = []));
            c.push(q[0], q[1], q[2], v);
          }
        }
        if (roadJob.i >= roadJob.a.length) roadJob = null;
      }
      let m = 0,
        sum = 0;
      if (roads && env.agl < 400) {
        const i = floor(cam.x / RC),
          j = floor(cam.z / RC);
        for (let a = -1; a < 2; a++)
          for (let b = -1; b < 2; b++) {
            const c = roads.get((i + a) * 4096 + j + b);
            if (c)
              for (let k = 0; k < c.length; k += 4) {
                const v = c[k + 3] * exp(-hypot(c[k] - cam.x, c[k + 1] - cam.y, c[k + 2] - cam.z) / 65);
                sum += v;
                if (v > m) m = v;
              }
          }
      }
      env.road = min(1, m * 0.8 + sum * 0.06);
    },
    () => {
      // trains, station melodies
      train = null;
      if (env.agl > 400 || !app.trains?.near) return;
      const a = app.trains.near(cam.x, cam.z, 380, 3);
      for (const t of a) {
        if (t.underground) continue;
        const d = hypot(t.d, max(0, Math.abs(t.y - cam.y) - 2));
        if (!train || d < train.dist) {
          train = t;
          t.dist = d;
          t.at0 = clock;
        }
        const key = `${t.id}|${t.at ?? ''}`;
        if (
          t.state === 'dwell' &&
          t.left < 7.5 &&
          d < 130 &&
          !(clock - (played.get(key) ?? -1e9) < 60) &&
          clock - (played.get('any') ?? -1e9) > 9
        ) {
          played.set(key, clock);
          played.set('any', clock);
          if (played.size > 50) played.clear();
          syn.melody(
            ctx.currentTime + 0.05,
            0.9 * (1 - ramp(20, 130, d)),
            pan(t.x, t.z),
            String(t.at?.name ?? t.at ?? t.line),
          );
        }
      }
    },
    () => {
      // level crossing bell, pedestrian signal
      ringing = env.agl < 150 ? (app.railways?.ringing?.(cam.x, cam.z, 170) ?? Infinity) : Infinity;
      if (env.agl > 45) {
        node = null;
        nx = 1e9;
        return;
      }
      if (hypot(cam.x - nx, cam.z - nz) < 9) return;
      nx = cam.x;
      nz = cam.z;
      node = null;
      let b = 60;
      for (const c of cells) {
        const i = c.tx * 500 - 24000,
          j = c.tz * 500 - 24000;
        if (cam.x < i - 60 || cam.x > i + 560 || cam.z < j - 60 || cam.z > j + 560) continue;
        for (const n of c.data?.net?.nodes || [])
          if (n.c === NODE_CTRL.SIGNAL && n.arms?.length > 2) {
            const d = hypot(n.x - cam.x, n.z - cam.z);
            if (d < b) {
              b = d;
              node = n;
            }
          }
      }
      plan = node ? signalPlan(node) : null;
    },
    () => {
      // cars that pass close by
      if (env.agl > 25 || !app.traffic?.near) return;
      for (const v of app.traffic.near(cam.x, cam.z, 26, 4)) {
        if (!(v.speed > 5) || clock - (passed.get(v.slot) ?? -99) < 7) continue;
        passed.set(v.slot, clock);
        if (passed.size > 60) passed.clear();
        syn.whoosh(
          ctx.currentTime + 0.05,
          min(1, v.speed / 16) * (1 - v.d / 30) * (v.len > 7 ? 1 : 0.7),
          pan(v.x, v.z),
          1.2 + 6 / v.speed,
        );
      }
    },
  ];
  function mix(h) {
    const day = span(h, 5, 7, 20, 23),
      k = env.near,
      rain = app.weather?.rain || 0,
      snow = app.weather?.snow || 0,
      hush = 1 - 0.5 * snow,
      wet = 1 - 0.8 * rain;
    L.sea = env.sea;
    L.wind = clamp(0.1 + 0.75 * ramp(60, 900, env.agl) + 0.25 * (rain + snow) + 0.12 * env.wood);
    L.hum =
      env.urban *
      (0.35 + 0.65 * day) *
      (0.55 + 0.45 * ramp(0, 120, env.agl)) *
      (1 - 0.75 * ramp(500, 2500, env.agl)) *
      hush;
    L.road = env.road * (0.35 + 0.65 * day) * hush;
    L.rain = rain * (0.35 + 0.65 * exp(-env.agl / 300));
    L.cicada = env.wood * span(h, 12.4, 14, 17.6, 18.8) * k * wet * (1 - snow);
    L.cricket = clamp(env.green * 1.2 + 0.08) * max(ramp(19, 20.2, h), 1 - ramp(3.6, 4.8, h)) * k * wet * (1 - snow);
    L.train = train ? clamp(train.speed / 22) * exp(-train.dist / 75) * (0.4 + 0.6 * k) : 0;
  }
  const near = (d, a) => exp(-d / a);
  function events(h) {
    // single sounds, planned a little ahead in audio time
    const t = ctx.currentTime,
      dry = 1 - 0.85 * max(app.weather?.rain || 0, app.weather?.snow || 0);
    if (t > next.bird) {
      next.bird = t + r.f(1.6, 6.5);
      const v = env.green * span(h, 4.4, 5.4, 18.2, 19.2) * env.near * dry;
      if (v > 0.05 && r.chance(0.35 + 0.6 * env.green))
        syn.bird(
          t + 0.05,
          v * r.f(0.35, 1),
          r.f(-0.8, 0.8),
          env.wood > 0.3 && r.chance(0.22) ? 'warbler' : r.chance(0.45) ? 'tit' : 'sparrow',
          r,
        );
    }
    if (t > next.gull) {
      next.gull = t + r.f(2.5, 8);
      const a = app.birds?.near?.(cam.x, cam.z, 420);
      if (a?.length) {
        const b = a[r.i(0, a.length - 1)],
          kind = { gull: 'gull', ferry: 'gull', kite: 'kite', crow: 'crow', swallow: 'swallow' }[b.kind];
        if (kind) syn.bird(t + 0.05, near(hypot(b.d, b.y - cam.y), 170) * dry, pan(b.x, b.z), kind, r);
      }
    }
    if (t > next.horn) {
      if (next.horn) {
        const q = app.landmarks?.list?.find?.((l) => l.id === 'container_port'),
          d = q ? hypot(q.x - cam.x, q.z - cam.z) : 1e9,
          v = max(near(d, 1700), 0.5 * env.port, 0.35 * env.sea) * exp(-env.agl / 900);
        if (v > 0.08) {
          const p = q && d < 6000 ? pan(q.x, q.z) : r.f(-0.6, 0.6),
            low = r.chance(0.6);
          syn.horn(t + 0.1, v, p, low);
          if (r.chance(0.35)) syn.horn(t + 4.4, v, p, low);
        }
      }
      next.horn = t + r.f(45, 130);
    }
    if (h > 17.5 && h < 18.7) {
      if (t > next.bell) {
        let d = 1e9,
          q = null;
        for (const l of app.landmarks?.list || [])
          if (l.id === 'unkenji' || l.id === 'mountain_temple') {
            const e = hypot(l.x - cam.x, l.z - cam.z, cam.y - (l.y || 0));
            if (e < d) {
              d = e;
              q = l;
            }
          }
        if (q && d < 3200) syn.bell(t + 0.1, near(d, 1000), pan(q.x, q.z));
        next.strokes = (next.strokes + 1) % 6;
        next.bell = t + (next.strokes ? 13 : 100);
      }
    } else next.strokes = 0; // six strokes, then a long rest
    if (ringing < 170 && t + 0.25 > next.ding) {
      if (next.ding < t) next.ding = t + 0.03;
      syn.ding(next.ding, near(ringing, 55), 0);
      next.ding += 0.46;
    }
    if (train && train.speed > 2.5 && train.dist < 220) {
      const car = 20 / train.speed;
      if (next.clack < t) next.clack = t + 0.03;
      while (next.clack < t + 0.3) {
        syn.clack(
          next.clack,
          near(train.dist, 48) * min(1, 0.4 + train.speed / 25),
          pan(train.x, train.z),
          2.1 / train.speed,
        );
        next.clack += max(0.24, car);
      }
    }
    if (node && t > next.chirp) {
      let k = -1;
      const a = node.arms;
      for (let i = 0; i < a.length && k < 0; i++)
        if (walkState(plan, i, G.uTime.value) === 'W') k = Math.abs(a[i].dx) > Math.abs(a[i].dz) ? 1 : 0;
      if (k >= 0 && h > 6.5 && h < 21.5) {
        syn.chirp(t + 0.03, near(hypot(node.x - cam.x, node.z - cam.z, cam.y - node.y), 24), pan(node.x, node.z), k);
        next.chirp = t + 1.35;
      } else next.chirp = t + 0.4;
    }
  }
  const api = {
    get enabled() {
      return on;
    },
    get volume() {
      return volume;
    },
    set volume(v) {
      volume = clamp(+v || 0);
      store.set('volume', String(volume));
      if (on && syn) syn.out.gain.setTargetAtTime(volume * 1.5, ctx.currentTime, 0.08);
    },
    get context() {
      return ctx;
    },
    levels: L,
    env,
    onChange(cb) {
      cbs.push(cb);
    },
    setEnabled(v) {
      v = !!v;
      if (v === on) return on;
      clearTimeout(stop);
      store.set('sound', v ? '1' : '0');
      if (v) {
        const C = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!C) return false;
        try {
          if (!ctx) {
            ctx = new C({ latencyHint: 'playback' });
            syn = new Soundscape(ctx);
            syn.out.gain.value = 0;
            syn.out.connect(ctx.destination);
          }
        } catch (e) {
          console.warn('[ambience]', e.message);
          ctx = null;
          return false;
        }
        ctx.resume?.().catch(() => {});
        for (const k in next) if (next[k] < ctx.currentTime) next[k] = k === 'horn' ? ctx.currentTime + 12 : 0;
        syn.out.gain.cancelScheduledValues(ctx.currentTime);
        syn.out.gain.setTargetAtTime(volume * 1.5, ctx.currentTime + 0.05, 0.6);
        if (!asked) {
          asked = true;
          zoneMap(app)
            .then((m) => {
              zones = m;
            })
            .catch(() => {});
          data(app, 'majors.json')
            .then((a) => {
              if (Array.isArray(a)) {
                roads = new Map();
                roadJob = { a, i: 0 };
              }
            })
            .catch(() => {});
        }
      } else if (ctx) {
        syn.out.gain.cancelScheduledValues(ctx.currentTime);
        syn.out.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
        stop = setTimeout(() => ctx.suspend?.().catch(() => {}), 700);
      }
      on = v;
      for (const f of cbs)
        try {
          f(on);
        } catch (e) {
          console.error('[ambience]', e);
        }
      return on;
    },
    toggle() {
      return api.setEnabled(!on);
    },
    wait: 0,
    update(dt) {
      if (!on || ctx.state !== 'running') return;
      clock += dt;
      if ((this.wait -= dt || 0.016) > 0) return;
      this.wait = 0.1;
      const h = app.tod?.hour ?? 12.6; // ten times a second: one question, then the mix
      tasks[(turn = (turn + 1) % tasks.length)]();
      mix(h);
      syn.set(L);
      events(h);
    },
  };
  const v = parseFloat(store.get('volume', '0.6'));
  if (Number.isFinite(v)) volume = clamp(v);
  document.addEventListener('visibilitychange', () => {
    if (!on || !ctx) return;
    (document.hidden ? ctx.suspend() : ctx.resume()).catch(() => {});
  });
  if (store.get('sound', '0') === '1' && !app.params.has('shot')) {
    const go = () => {
      removeEventListener('pointerdown', go, true);
      removeEventListener('keydown', go, true);
      if (store.get('sound', '0') === '1') api.setEnabled(true);
    };
    addEventListener('pointerdown', go, true);
    addEventListener('keydown', go, true);
  }
  return api;
}
