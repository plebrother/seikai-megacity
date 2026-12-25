// The sounds of the program along the path of the film: node promo/sound.mjs <folder> [--from s] [--to s]
// Runs the city through the film without taking pictures. The program's own soundscape (src/systems/ambience.js) decides what is heard; every order it gives to its instruments is written down with the time in the film,
// and afterwards the same instruments play the list into files, one for each group of sounds. Also written: events.json (the list, heights, trains and people near the camera), for the mix.
import fs from 'node:fs';
import { openPage } from '../tools/lib/page.mjs';
import { make } from './film.mjs';
const A = process.argv.slice(2),
  arg = (k, d) => {
    const i = A.indexOf('--' + k);
    return i < 0 ? d : +A[i + 1];
  },
  out = A[0],
  FPS = 30,
  f = make(),
  b = f.bake(FPS),
  i0 = Math.round(arg('from', 0) * FPS),
  i1 = Math.min(b.n, Math.round(arg('to', 1e9) * FPS)),
  T = b.n / FPS + 1.5;
fs.mkdirSync(out, { recursive: true });
const { page, logs, close } = await openPage('index.html?data=data&q=low&weather=clear&pr=0.5', {
    w: 640,
    h: 360,
    timeout: 120000,
  }),
  t0 = Date.now();
const GROUPS = {
  sea: ['sea'],
  wind: ['wind'],
  city: ['hum', 'road', 'whoosh'],
  rain: ['rain'],
  train: ['train', 'clack'],
  nature: ['bird', 'cicada', 'cricket'],
  signals: ['chirp', 'ding', 'horn', 'bell'],
  melody: ['melody'],
};
try {
  await page.evaluate(
    async ({ P, n, FPS, events, i0 }) => {
      const app = window.__app,
        sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
        M = await import('/src/systems/ambience.synth.js'),
        { Rng } = await import('/core/rng.js'),
        log = [],
        keep = {},
        seen = [];
      let now = 0;
      for (const k of ['set', 'chirp', 'ding', 'clack', 'whoosh', 'melody', 'bell', 'horn', 'bird']) {
        keep[k] = M.Soundscape.prototype[k];
        M.Soundscape.prototype[k] = function (...a) {
          log.push([now, k, ...(k === 'set' ? [{ ...a[0] }] : k === 'bird' ? a.slice(0, 4) : a)]);
          return 4;
        };
      }
      globalThis.AudioContext = function () {
        const c = new OfflineAudioContext(2, 48000, 48000);
        Object.defineProperty(c, 'currentTime', { get: () => now });
        Object.defineProperty(c, 'state', { get: () => 'running' });
        c.resume = c.suspend = async () => {};
        return c;
      };
      const T = app.tiles,
        load = async (max) => {
          const t = performance.now();
          app.settling = true;
          while ((T.waiting || 0) + app.programs.late > 0 && performance.now() - t < max) {
            app.tick(0);
            if (app.programs.late) app.programs.poll();
            await sleep(2);
          }
          app.settling = false;
        };
      const cam = (i) =>
          app.setView({ x: P.x[i], y: P.y[i], z: P.z[i], yaw: P.yaw[i], pitch: P.pitch[i], fov: P.fov[i] }),
        agl = (i) => P.y[i] - (app.ground(P.x[i], P.z[i]) || 0);
      let high = true,
        bytes = null;
      const step = (i, dt) => {
        cam(i);
        app.tod.setHour(P.hour[i] % 24);
        app.settling = true;
        app.tick(dt);
        app.settling = false;
      };
      cam(i0);
      app.tod.setHour(P.hour[i0] % 24);
      await app.settle(40000);
      app.time = P.clock[i0] - 12;
      app.ambience.volume = 0.67;
      app.ambience.setEnabled(true);
      await sleep(1500);
      now = i0 / FPS;
      for (let k = 0; k < 240; k++) {
        step(i0, 0.05);
        if (k % 40 === 0) await load(4000);
      }
      log.splice(0, log.length, ...log.filter((e) => e[1] === 'set').slice(-1));
      window.__snd = {
        async run(a, b) {
          for (let i = a; i < b; i++) {
            now = i / FPS;
            for (const e of events)
              if (e.t > (i - 1) / FPS && e.t <= now && e.what === 'weather') app.weather.set(e.arg[0], e.arg[1]);
            step(i, i ? Math.max(0, P.clock[i] - P.clock[i - 1]) : 1 / FPS);
            if (i % 5 === 0) await load(1500);
            const h = agl(i);
            if (h > 170) high = true;
            else if (h < 150 && high) {
              high = false;
              const S = app.traffic.sim,
                t = app.time % 3600;
              await load(6000);
              for (let k = 300; k > 0; k--) {
                S.time = t - k / 10;
                S.advance(0.1);
              }
              S.time = t;
            }
            if (i % 3 === 0) {
              const C = app.pedestrians?.crowd;
              let c = 0;
              if (C?.alive && h < 60)
                for (let k = 0; k < C.alive.length; k++)
                  if (C.alive[k]) {
                    const d = Math.hypot(C.x[k] - P.x[i], C.z[k] - P.z[i], C.y[k] - P.y[i]);
                    if (d < 45) c += 1 / (1 + d / 6);
                  }
              const tr = (app.trains?.near?.(P.x[i], P.z[i], 400, 3) || []).map((t) => [
                t.id,
                +Math.hypot(t.d, t.y - P.y[i]).toFixed(1),
                +t.speed.toFixed(2),
                t.state,
                t.underground ? 1 : 0,
              ]);
              seen.push({
                t: +now.toFixed(3),
                h: +h.toFixed(1),
                hour: +(P.hour[i] % 24).toFixed(3),
                crowd: +c.toFixed(2),
                L: Object.fromEntries(Object.entries(app.ambience.levels).map(([k, v]) => [k, +v.toFixed(3)])),
                tr,
              });
            }
          }
          return [log.length, T.waiting];
        },
        out: () => ({ log, seen }),
        async render(names, seconds) {
          const ctx = new OfflineAudioContext(2, Math.ceil(seconds * 48000), 48000);
          let at = 0;
          Object.defineProperty(ctx, 'currentTime', { get: () => at });
          const s = new M.Soundscape(ctx);
          s.out.connect(ctx.destination);
          let first = true,
            k = 0;
          for (const [t, what, ...a] of log) {
            at = Math.max(0, t);
            if (what === 'set') {
              const L = {};
              for (const q of M.BEDS) L[q] = names.includes(q) ? a[0][q] : 0;
              keep.set.call(s, L, first ? 0.01 : 0.9);
              first = false;
            } else if (names.includes(what)) keep[what].call(s, ...a, ...(what === 'bird' ? [new Rng(4000 + k)] : []));
            k++;
          }
          const r = await ctx.startRendering(),
            x = new Float32Array(r.length * 2),
            l = r.getChannelData(0),
            q = r.getChannelData(1);
          for (let i = 0; i < r.length; i++) {
            x[2 * i] = l[i];
            x[2 * i + 1] = q[i];
          }
          bytes = new Uint8Array(x.buffer);
          return bytes.length;
        },
        part(a, b) {
          let s = '';
          const u = bytes.subarray(a, b);
          for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
          return btoa(s);
        },
      };
    },
    {
      P: Object.fromEntries(['x', 'y', 'z', 'yaw', 'pitch', 'fov', 'hour', 'clock'].map((k) => [k, Array.from(b[k])])),
      n: b.n,
      FPS,
      events: f.events,
      i0,
    },
  );
  console.log(`ready after ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  for (let i = i0; i < i1; i += 10 * FPS) {
    const r = await page.evaluate(([a, b]) => window.__snd.run(a, b), [i, Math.min(i1, i + 10 * FPS)]);
    if (i % (50 * FPS) === 0)
      console.log(`${(i / FPS).toFixed(0)} s, ${r[0]} orders, ${((Date.now() - t0) / 1000).toFixed(0)} s of work`);
  }
  fs.writeFileSync(out + '/events.json', JSON.stringify(await page.evaluate(() => window.__snd.out())));
  const head = (n) => {
    const h = Buffer.alloc(44);
    h.write('RIFF', 0);
    h.writeUInt32LE(36 + n, 4);
    h.write('WAVEfmt ', 8);
    h.writeUInt32LE(16, 16);
    h.writeUInt16LE(3, 20);
    h.writeUInt16LE(2, 22);
    h.writeUInt32LE(48000, 24);
    h.writeUInt32LE(48000 * 8, 28);
    h.writeUInt16LE(8, 32);
    h.writeUInt16LE(32, 34);
    h.write('data', 36);
    h.writeUInt32LE(n, 40);
    return h;
  };
  for (const [g, names] of Object.entries(GROUPS)) {
    const n = await page.evaluate(([a, s]) => window.__snd.render(a, s), [names, T]),
      fd = fs.openSync(`${out}/${g}.wav`, 'w');
    fs.writeSync(fd, head(n));
    for (let a = 0; a < n; a += 6e6)
      fs.writeSync(
        fd,
        Buffer.from(await page.evaluate(([a, b]) => window.__snd.part(a, b), [a, Math.min(n, a + 6e6)]), 'base64'),
      );
    fs.closeSync(fd);
  }
  console.log(`done in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
} finally {
  for (const l of [...new Set(logs)].slice(0, 6)) console.log(l.slice(0, 240));
  await close();
}
process.exit(0);
