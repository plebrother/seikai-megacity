// Records the film frame by frame from the running program: node promo/record.mjs <out.mp4> [--from s] [--to s] [--fps 60] [--px 2.4] [--q ultra] [--cq 17] [--near]
// Every frame waits until everything in view is loaded, then the page (city + interface) is photographed and handed to the encoder. The program's clock follows Film.clock (trains and aircraft are on cue), the interface runs in film time.
// --near: also reports where something is so close in front of the camera that it covers a part of the picture (trees, wires, vehicles, people: everything that is drawn).
import { spawn } from 'node:child_process';
import { openPage } from '../tools/lib/page.mjs';
import { make, FIGURE } from './film.mjs';
const A = process.argv.slice(2),
  arg = (k, d) => {
    const i = A.indexOf('--' + k);
    return i < 0 ? d : A[i + 1];
  },
  out = A[0],
  fps = +arg('fps', 60),
  px = +arg('px', 2.4),
  q = arg('q', 'ultra'),
  cq = arg('cq', '17'),
  f = make(),
  from = +arg('from', 0),
  to = Math.min(+arg('to', 1e9), f.t),
  W = 1600,
  H = 900,
  NEAR = A.includes('--near');
const { page, logs, close } = await openPage(`index.html?data=data&ui=1&q=${q}&weather=clear&pr=${px}`, {
    w: W,
    h: H,
    dpr: px,
    timeout: 120000,
  }),
  cdp = await page.context().newCDPSession(page);
let enc = null;
// the size is set here once more and no picture is taken with a clip: a clip sets the page back to a pixel ratio of 1, and the city would be drawn at 1600 x 900 and blown up
const size = () =>
  cdp.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: px, mobile: false });
await size();
try {
  const b = f.bake(fps),
    pre = Math.min(from, 1.5),
    warm = 20,
    i0 = Math.round((from - pre) * fps),
    i1 = Math.min(b.n, Math.round(to * fps)),
    pack = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
  await page.evaluate(
    async ({ d, n, fps, FIGURE, events, i0, warm, NEAR, OLD }) => {
      const app = window.__app,
        real = performance.now.bind(performance),
        un = (s) => new Float64Array(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer),
        P = {};
      for (const k in d) P[k] = un(d[k]);
      const { Avatar } = await import('/src/systems/walk.avatar.js'),
        who = new Avatar(app),
        G = who.group,
        $ = (s) => document.querySelector(s),
        sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      let vt = real(),
        last = P.hour[i0],
        done = 0,
        thick = () => {};
      const dt = 1 / fps,
        zoom = { k: 1 },
        stat = { wait: 0, n: 0, worst: 0, late: 0 };
      const cam = (i) =>
        app.setView({ x: P.x[i], y: P.y[i], z: P.z[i], yaw: P.yaw[i], pitch: P.pitch[i], fov: P.fov[i] });
      const map = (z) => {
        const B = document.querySelectorAll('.mini-zoom button');
        while (z / zoom.k > 1.3) {
          B[0].click();
          zoom.k *= 1.6;
        }
        while (z / zoom.k < 0.77) {
          B[1].click();
          zoom.k /= 1.6;
        }
      };
      const act = {
        weather: (n, s) => app.weather.set(n, s),
        map,
        xray: (on) => {
          app.metro.setXray(on);
          thick();
        },
        panel: (on) => document.querySelector('.mx-p')?.classList.toggle('h', !on),
        async walk(on) {
          if (on) {
            let ok = 0;
            app.walk.enter(P.x[i0], P.z[i0], { yaw: P.yaw[i0], seconds: 0.01 }).then(() => {
              ok = 1;
            });
            for (let k = 0; k < 3000 && !ok; k++) {
              app.tick(0.02);
              await sleep(3);
            }
          } else app.walk.leave({ fly: false });
        },
      };
      // Near and far models change into each other within 0.3 s of film time. The program does it with a fine pattern of dots, and the ground, the lamps and the water jump. The film does better:
      // while a change runs, every picture is taken twice, with the new models (b) and with the old ones, and the encoder mixes the two. The same for the light: at 3.8 h and 19.7 h it changes
      // from the sun to the moon or back, and the glitter on the sea would jump
      const T = app.tiles,
        begin = T.begin.bind(T),
        advance = T.advance.bind(T);
      let soften = false;
      const there = (e, on) => {
        T.dress(e, 'off');
        e.g.visible = on;
        if (!e.guest) T.shade.cells[on ? 'add' : 'delete'](e);
        T.shade.version++;
      };
      const sh = app.pipe.sh;
      sh.sync = true;
      sh.step = () => {}; // every picture has the shadows of its own models: the two far maps are normally drawn in turns, here both every time (paint)
      const expose = (b) => {
        for (const c of T.fade.list) {
          for (const e of c.ins) there(e, b);
          for (const e of c.outs) there(e, !b);
          if (c.far) T.maskData[c.t.k] = T.farData[c.t.k] = b === c.far > 0 ? 255 : 0;
        }
        T.mask.needsUpdate = T.farTex.needsUpdate = true;
      };
      const rest = () => {
        const F = T.fade;
        if (!F) return;
        for (const c of F.list) {
          for (const e of c.ins) there(e, true);
          for (const e of c.outs) {
            there(e, false);
            e.g.visible = true;
          }
          if (c.far) {
            T.maskData[c.t.k] = 0;
            T.farData[c.t.k] = c.far > 0 ? F.step : 128 + F.step;
          }
        }
        T.mask.needsUpdate = T.farTex.needsUpdate = true;
      }; // both are there: the far systems keep drawing these places
      T.advance = (now) => {
        const F = T.fade;
        advance(now);
        if (!F || T.fade) return;
        for (const c of F.list) {
          for (const e of c.ins) {
            e.g.visible = true;
            if (!e.guest) T.shade.cells.add(e);
          }
          if (c.far > 0) T.maskData[c.t.k] = 255;
        }
        T.mask.needsUpdate = true;
      };
      T.begin = (now, dur) => {
        begin(now, soften ? (stat.dive ? 180 : 300) : dur);
        if (soften) rest();
      };
      // The program does not load the finest models while the camera is fast, and starts with them only when it is near. In the film every picture waits for them, so there is no need for that: they are chosen by distance alone,
      // and in a dive for the place where the camera will be a second later, so that a street is complete before the camera gets there
      if (OLD !== 1) {
        const select = T.select.bind(T),
          eye = app.camera.position.clone();
        T.select = (cam) => {
          eye.copy(cam.position);
          const j = Math.round(stat.i ?? i0),
            g = (k) => P.y[k] - (app.ground(P.x[k], P.z[k]) || 0);
          let low = g(j) - 25;
          for (let k = 1; k <= fps; k += Math.max(1, Math.round(fps / 15))) {
            const m = Math.min(n - 1, j + k),
              h = g(m);
            if (h < low) {
              low = h;
              eye.set(P.x[m], P.y[m], P.z[m]);
            }
          }
          stat.dive = eye.y < cam.position.y - 20;
          return select(
            {
              position: eye,
              fov: cam.fov,
              projectionMatrix: cam.projectionMatrix,
              matrixWorldInverse: cam.matrixWorldInverse,
              coordinateSystem: cam.coordinateSystem,
              reversedDepth: cam.reversedDepth,
            },
            0,
          );
        };
      }
      const cells = () => {
        let n = T.extra.length;
        for (const t of T.t.values())
          if (t.hot)
            for (const e of [t.l2, ...t.q.flatMap((u) => (u ? [u[0], u[1]] : []))])
              if (e && !e.dead && !e.failed && e.state !== 2 && e.used >= T.tick - 1) n++;
        return n;
      };
      const open = () =>
          (T.fade ? cells() : T.waiting || 0) +
          app.programs.late +
          (app.pool?.loose || 0) +
          app.systems.reduce((s, q) => s + Math.max(0, (q.pending?.() || 0) - (soft.has(q) ? 1 : 0)), 0),
        soft = new Set([app.metro, app.zones].filter(Boolean));
      const load = async (max) => {
        const t = real();
        app.settling = true;
        while (open() > 0 && real() - t < max) {
          app.tick(0);
          if (app.programs.late) app.programs.poll();
          await sleep(2);
        }
        app.settling = false;
        const w = real() - t;
        stat.wait += w;
        stat.worst = Math.max(stat.worst, w);
        if (open()) {
          stat.late++;
          stat.what =
            app.systems
              .filter((q) => q.pending?.() > (soft.has(q) ? 1 : 0))
              .map((q) => q.name)
              .join() + ` tiles ${app.tiles.waiting} programs ${app.programs.late} pool ${app.pool?.loose}`;
        }
      };
      const anim = (ms) => {
        for (const a of document.getAnimations()) {
          if (!a.__t) {
            a.__t = 1;
            a.pause();
          }
          const e = a.effect?.getComputedTiming().endTime ?? 0;
          if (a.currentTime + ms >= e && Number.isFinite(e)) a.finish();
          else a.currentTime += ms;
        }
      };
      const step = (i, dt, draw = true, film = dt) => {
        // dt: seconds of the program, film: seconds of the film
        vt += film * 1000;
        const j = Math.max(0, Math.min(n - 1, i));
        stat.i = j;
        const h = P.hour[j] % 24;
        cam(j);
        if (app.walk.active) {
          const p = app.walk.position;
          p.x = P.x[j];
          p.z = P.z[j];
          p.y = P.y[j] - 1.65;
        }
        app.tod.setHour(h - dt * 0.25);
        app.tod.speed = 900;
        app.settling = true;
        app.tick(dt);
        app.settling = false;
        cam(j);
        if (i % 6 === 0 || !draw) clear(j);
        const y = app.camera.position,
          far = Math.hypot(y.x - FIGURE.x, y.y - FIGURE.y, y.z - FIGURE.z);
        G.visible = far < 1500;
        if (G.visible) {
          const w = Math.max(0, Math.min(1, (j / fps - FIGURE.t0) / (FIGURE.t1 - FIGURE.t0))),
            go = w > 0 && w < 1,
            X = FIGURE.x + (FIGURE.x0 - FIGURE.x) * (1 - w),
            Z = FIGURE.z + (FIGURE.z0 - FIGURE.z) * (1 - w);
          who.pose(
            X,
            FIGURE.y + (FIGURE.y0 - FIGURE.y) * (1 - w),
            Z,
            go ? Math.atan2(FIGURE.x - FIGURE.x0, FIGURE.z - FIGURE.z0) : Math.PI - (FIGURE.yaw * Math.PI) / 180,
            go ? Math.hypot(FIGURE.x - FIGURE.x0, FIGURE.z - FIGURE.z0) / (FIGURE.t1 - FIGURE.t0) : 0,
            dt,
          );
        }
        if (draw) anim(film * 1000);
      };
      const clear = (i) => {
        const C = app.pedestrians.crowd,
          X = P.x[i],
          Y = P.y[i],
          Z = P.z[i];
        if (!C?.alive || Y - (app.ground(X, Z) || 0) > 9) return;
        for (let k = 0; k < C.alive.length; k++) {
          if (!C.alive[k] || C.dfade[k] < 0) continue;
          const d = Math.hypot(C.x[k] - X, C.z[k] - Z);
          if (d > 45 || d < 0.7 || Math.abs(C.y[k] - Y + 1.65) > 2.2) continue;
          let m = 9,
            wx = 0,
            wz = 0,
            at = 9;
          for (let s = 0.1; s < 9; s += 0.1) {
            const j = Math.min(n - 1, i + Math.round(s * fps));
            if (Math.abs(P.y[j] - Y) > 4) break;
            const u = C.x[k] + C.vx[k] * s - P.x[j],
              w = C.z[k] + C.vz[k] * s - P.z[j],
              q = Math.hypot(u, w);
            if (q < m) {
              m = q;
              wx = u;
              wz = w;
              at = s;
            }
          }
          if (m > 0.78) continue;
          if (d > 11) {
            C.dfade[k] = -2.2;
            stat.sent = (stat.sent || 0) + 1;
            continue;
          }
          const l = C.link[k];
          if (!l || l.gone || !C.lat) continue;
          const p = C.place(l, C.s[k]),
            t = p.nx * wx + p.nz * wz,
            side = Math.abs(t) > 0.05 ? Math.sign(t) : l.ehi - C.lat[k] > C.lat[k] - l.elo ? 1 : -1;
          C.lat[k] = Math.max(l.elo, Math.min(l.ehi, C.lat[k] + side * 0.07));
          stat.aside = (stat.aside || 0) + 1; // too near to disappear: a step to the side
          if (m < 0.6 && d > 1.8 && at < 2.2) {
            C.dfade[k] = -3;
            stat.near = (stat.near || 0) + 1;
          } // that was not enough
        }
      };
      // The program fills the streets around the camera when it arrives somewhere: evenly, and only later do people gather at the crossings and vehicles queue at the lights. In a dive of three seconds
      // there is no time for that. So at 150 m, where the ground still rushes by, both go on for 40 s in one go, signals included
      // whoever would come within 1.1 m of the camera in the next 14 s (1.6 m for somebody who stands or goes the same way, for he stays in the picture until he is overtaken), or walk right in
      // front of it for more than half a second, leaves before it lands. Nobody keeps an even pace, so it is looked at with several
      const away = (i, ahead) => {
        const C = app.pedestrians.crowd;
        for (let k = 0; k < C.alive.length; k++)
          if (C.alive[k])
            for (const pace of [1, 0, 0.6, 1.4]) {
              let front = 0,
                gone = false;
              for (let j = i; j < Math.min(n - 1, i + 14 * fps); j += 6) {
                const s = ((j - i) / fps + ahead) * pace,
                  y = P.y[j] - C.y[k];
                if (y > 2.6 || y < -0.5) continue;
                const u = C.x[k] + C.vx[k] * s - P.x[j],
                  w = C.z[k] + C.vz[k] * s - P.z[j],
                  d = Math.hypot(u, w),
                  q = (P.yaw[j] * Math.PI) / 180,
                  same = C.vx[k] * (P.x[j + 1] - P.x[j]) + C.vz[k] * (P.z[j + 1] - P.z[j]) >= 0;
                if (pace === 1 && d < 4.2 && (u * Math.sin(q) - w * Math.cos(q)) / d > 0.93) front += 6 / fps;
                if (d < (same ? 1.6 : 1.1) || front > 0.5) {
                  C.dfade[k] = -3;
                  stat.away = (stat.away || 0) + 1;
                  gone = true;
                  break;
                }
              }
              if (gone) break;
            }
      };
      // for the report: who is seen nearer than 1.2 m in front of the camera
      const close = (i) => {
        const C = app.pedestrians.crowd,
          X = P.x[i],
          Z = P.z[i],
          q = (P.yaw[i] * Math.PI) / 180;
        if (!C?.alive) return;
        for (let k = 0; k < C.alive.length; k++) {
          if (!C.alive[k] || C.fade[k] < 0.3) continue;
          const u = C.x[k] - X,
            w = C.z[k] - Z,
            d = Math.hypot(u, w);
          if (
            d > 1.2 ||
            P.y[i] - C.y[k] > 2.6 ||
            P.y[i] - C.y[k] < -0.5 ||
            (u * Math.sin(q) - w * Math.cos(q)) / d < 0.6
          )
            continue;
          const L = (stat.close ||= []),
            o = L[L.length - 1];
          if (o && o[2] === k && i / fps - o[3] < 1) {
            o[1] = Math.min(o[1], +d.toFixed(2));
            o[3] = i / fps;
          } else L.push([+(i / fps).toFixed(2), +d.toFixed(2), k, i / fps]);
        }
      };
      let high = true;
      const people = async (i) => {
        const c = app.camera.position,
          a = c.y - (app.ground(c.x, c.z) || 0),
          C = app.pedestrians.crowd,
          S = app.traffic.sim,
          now = app.time % 3600;
        if (a > 170) high = true;
        if (a > 150 || !high) return;
        high = false;
        app.frozen = true;
        for (let g = 0; g < 2; g++) {
          C.warm = 1;
          C.passes = 2;
          for (let k = 0; k < 5; k++) app.tick(0);
          app.frozen = false;
          await load(20000);
          app.frozen = true;
        }
        C.warm = 0;
        app.frozen = false;
        for (let k = 400; k > 0; k--) {
          if (k === 10) away(i, 1);
          S.time = now - k / 10;
          S.advance(0.1);
          C.update(0.1, now - k / 10 + 0.1);
        }
        S.time = now;
      };
      const paint = () => {
        sh.maps[3].ok = sh.maps[4].ok = false;
        app.renderer.info.reset();
        app.pipe.render(app.scene, app.camera);
        app.programs.after();
      };
      // now and then one pixel gets a colour below zero for one picture, and the glow makes a dark spot of thirty pixels of it: such colours are kept out of the glow
      {
        const o = app.scene.getObjectByName('night:sky'),
          was = 'smoothstep(aS.x*.55,aS.x*1.7,length(d))',
          M = o?.material;
        if (!M?.vertexShader.includes(was)) throw new Error('glow of the centres not found');
        M.vertexShader = M.vertexShader.replace(was, was + '*(1.-smoothstep(.14,.30,-d.y/length(d)))');
        M.needsUpdate = true;
      } // upright sprites: seen from above they cut the sea in a straight line
      {
        const D = app.pipe.m.down,
          bad = 'min(textureLod(tA,p,0.).rgb,vec3(4.))';
        if (!D.fragmentShader.includes(bad)) throw new Error('glow shader has changed');
        D.fragmentShader = D.fragmentShader.replace(bad, 'clamp(textureLod(tA,p,0.).rgb,vec3(0.),vec3(4.))');
        D.needsUpdate = true;
      }
      // Far lamps are drawn at least two pixels wide, and the glow spreads by pixels too. At 4K they would be tiny, and the whole city by night would have less than half the light of a window 900 high (measured 43 %). So in the film
      // lights and glow keep the size on the screen that they have in a window 900 high, everything else is drawn at full size
      const K = app.pipe.h / 900;
      if (K > 1.2) {
        const small = { value: app.G.uRes.value.clone().set(1600, 900) },
          lit = new Set();
        app.scene.traverse((o) => {
          for (const m of [].concat(o.material || [])) if (m.uniforms?.uRes === app.G.uRes) lit.add(m);
        });
        for (const m of lit) {
          m.uniforms.uRes = small;
          m.fragmentShader = m.fragmentShader.replace('fwidth(q.x)', `(fwidth(q.x)*${K.toFixed(3)})`);
          m.needsUpdate = true;
        }
        stat.lights = lit.size;
        if (!lit.size) throw new Error('no lights found');
        // the same for the tubes, stations and trains of the underground view, which exists only once it has been opened (act.xray)
        thick = () => {
          const V = app.metro?.view;
          if (!V || V.__film) return;
          V.__film = true;
          const update = V.update;
          V.update = function (...q) {
            const P = app.pipe,
              h = P.h;
            P.h = 900;
            try {
              return update.apply(this, q);
            } finally {
              P.h = h;
            }
          };
          const v = V.comp.uniforms.uRes.value;
          v.set = () => {
            v.x = 1600;
            v.y = 900;
            return v;
          };
          stat.metro = 1;
        };
        const more = Math.round(Math.log2(K)),
          RT = app.pipe.rt.constructor,
          F = { type: 1016, depthBuffer: false, minFilter: 1006, magFilter: 1006, generateMipmaps: false };
        app.pipe.bloom = function (k) {
          // as in the program, with more steps between the full size and the smallest one
          const m = this.m,
            D = m.down.uniforms,
            U = m.up.uniforms,
            N = 5 + more;
          if (!this.bl) {
            this.bl = [];
            let w = this.w,
              h = this.h;
            for (let i = 0; i < N; i++) {
              w = Math.max(2, w >> 1);
              h = Math.max(2, h >> 1);
              this.bl.push(new RT(w, h, F));
              if (i > more && i < N - 1) this.bl[i].up = new RT(w, h, F);
            }
          }
          const b = this.bl;
          let src = this.rt.textures[0],
            sw = this.w,
            sh = this.h;
          D.uThr.value = 1.15 - 0.35 * app.G.uNight.value;
          for (const t of b) {
            D.tA.value = src;
            D.uP.value.set(1 / sw, 1 / sh);
            this.pass(m.down, t);
            D.uThr.value = 0;
            src = t.texture;
            sw = t.width;
            sh = t.height;
          }
          let up = b[N - 1];
          for (let i = N - 2; i > more; i--) {
            U.tA.value = up.texture;
            U.tB.value = b[i].texture;
            U.uP.value.set(0.5 / up.width, 0.5 / up.height);
            U.uK.value = 0.9;
            this.pass(m.up, b[i].up);
            up = b[i].up;
          }
          m.grade.uniforms.tBloom.value = up.texture;
          m.grade.uniforms.uBloom.value = k;
        };
      }
      // The vault of a deep station is a closed surface, also where the escalators leave it. A camera on the way up goes through it, and the picture would change from white to dark within one frame. So the vault
      // fades out in the last half second before that: again two states, with it and without it. metro-station.js: springing at 1.9 m, crown at 7.3 m
      const vault = { value: app.camera.position.clone().set(0, 0, 0) };
      let ways = null;
      const lining = () => {
        const V = app.metro?.view;
        if (!V) return;
        V.scene.traverse((o) => {
          const m = o.material;
          if (!m?.uniforms?.tName || m.__open) return;
          const id = /if\(m==(\d+)\) c\*=1\.-\.10\*grid/.exec(m.fragmentShader)?.[1],
            a = 'uniform float uFade,uOn;',
            c = 'int m=int(vM+.5);';
          if (!id || !m.fragmentShader.includes(a) || !m.fragmentShader.includes(c))
            throw new Error('shader of the stations has changed');
          m.__open = true;
          m.uniforms.uOpen = vault;
          m.fragmentShader = m.fragmentShader
            .replace(a, a + ' uniform vec3 uOpen;')
            .replace(c, `${c} if(uOpen.x>.5&&m==${id}&&vW.y>uOpen.y&&vW.y<uOpen.z) discard;`);
          m.needsUpdate = true;
        });
        if (!ways && V.classified) {
          ways = [];
          for (const g of V.net.groups)
            for (const q of g.st)
              if (q.type === 'deep' || q.type === 'lower')
                for (let i = Math.max(1, i0); i < n; i++) {
                  const top = q.y + 7.3;
                  if (P.y[i] >= top !== P.y[i - 1] >= top && Math.hypot(P.x[i] - q.x, P.z[i] - q.z) < q.len / 2)
                    ways.push({ i, up: P.y[i] >= top, y0: q.y + 1.88, y1: top + 0.12 });
                }
          stat.vaults = ways.map((w) => +(w.i / fps).toFixed(2));
        }
      };
      // what is closer than 1.5 m, and how much of the picture it covers: 48 x 27 cells with 25 samples each
      const look = (() => {
        if (!NEAR) return null;
        const p = app.pipe,
          u = p.m.ink.uniforms,
          M = new p.m.ink.constructor({
            glslVersion: p.m.ink.glslVersion,
            depthTest: false,
            depthWrite: false,
            vertexShader: p.m.ink.vertexShader,
            uniforms: { tDep: u.tDep, uNear: u.uNear, uFar: u.uFar, uRev: u.uRev },
            fragmentShader: `precision highp float; precision highp sampler2D; layout(location=0) out vec4 oC; in vec2 vUv; uniform sampler2D tDep; uniform float uNear,uFar,uRev;
      float inv(vec2 p){ float d=textureLod(tDep,p,0.).r; return uRev>.5? (d*(uFar-uNear)+uNear)/(uNear*uFar) : (uFar-d*(uFar-uNear))/(uNear*uFar); }
      void main(){ float m=0.,c=0.; for(int j=0;j<5;j++) for(int i=0;i<5;i++){ float v=inv(vUv+(vec2(float(i),float(j))-2.)/5./vec2(48.,27.)); m=max(m,v); c+=step(1./1.5,v); } oC=vec4(1.-min(1./m,20.)/20.,c/25.,0.,1.); }`,
          }),
          T = new p.rt.constructor(48, 27, { depthBuffer: false }),
          B = new Uint8Array(48 * 27 * 4);
        stat.touch = [];
        return (i) => {
          p.pass(M, T);
          app.renderer.readRenderTargetPixels(T, 0, 0, 48, 27, B);
          app.renderer.setRenderTarget(null);
          let m = 0,
            c = 0;
          for (let k = 0; k < B.length; k += 4) {
            m = Math.max(m, B[k]);
            c += B[k + 1];
          }
          const near = 20 * (1 - m / 255),
            share = c / 255 / 48 / 27;
          if (share < 0.01) return;
          const L = stat.touch,
            o = L[L.length - 1],
            t = i / fps;
          if (o && t - o.b < 0.2) {
            o.b = t;
            o.near = Math.min(o.near, near);
            if (share > o.share) {
              o.share = share;
              o.t = t;
            }
          } else L.push({ a: t, b: t, near, share, t });
        };
      })();
      app.scene.add(G);
      app.pedestrians.demand = 1.5;
      $('.toast').style.display = 'none';
      app.time = P.clock[i0] - warm;
      cam(i0);
      app.tod.setHour(P.hour[i0] % 24);
      await app.settle(40000);
      vt = real();
      performance.now = () => vt;
      map(events.filter((e) => e.what === 'map' && e.t <= i0 / fps).pop()?.arg[0] ?? 2.56);
      if (events.some((e) => e.what === 'walk' && e.t > i0 / fps)) await act.walk(true);
      app.time = P.clock[i0] - warm;
      for (let k = 0; k < warm * 20; k++) {
        step(i0, 0.05, false);
        if (k % 10 === 0) await load(3000);
      }
      for (const a of document.getAnimations()) a.finish?.();
      soften = true;
      const turns = [];
      for (let i = 1; i < n; i++)
        for (const X of [3.8, 19.7, 27.8, 43.7]) if (P.hour[i - 1] < X && P.hour[i] >= X) turns.push({ i, X });
      const ease = (q) => {
          q = Math.max(0, Math.min(1, q));
          return q * q * (3 - 2 * q);
        },
        both = (w) =>
          w < 0.004
            ? [[false, 1]]
            : w > 0.996
              ? [[true, 1]]
              : [
                  [true, w],
                  [false, 1 - w],
                ];
      let plan = [];
      const views = (i) => {
        const F = soften && T.fade,
          c = turns.find((c) => Math.abs(i - c.i) < fps),
          L = [],
          V = ways?.find((w) => w.up && i > w.i - 0.75 * fps && i < w.i + 8 * fps);
        for (const [models, w] of F ? both(ease((vt - F.t0) / F.dur)) : [[null, 1]])
          for (const [moon, v] of c ? both(ease((i - c.i) / fps / 2 + 0.5)) : [[null, 1]])
            for (const [open, u] of V ? both(ease(((i - V.i) / fps + 0.75) / 0.7)) : [[false, 1]])
              L.push({
                models,
                moon,
                vault: V && [open ? 1 : 0, V.y0, V.y1],
                w: w * v * u,
                X: c?.X,
                h: P.hour[Math.max(0, Math.min(n - 1, i))],
              });
        return L;
      };
      const show = (k) => {
        const q = plan[k],
          end = k === plan.length - 1;
        vault.value.set(...(q.vault || [0, 0, 0]));
        if (q.models !== null) expose(q.models);
        if (q.moon !== null) app.tod.setHour(q.moon ? Math.max(q.h, q.X + 1e-4) : Math.min(q.h, q.X - 1e-4));
        paint();
        if (end && q.models !== null) rest();
      };
      window.__film = {
        stat,
        probe: () => ({
          ...app.pedestrians.stats(),
          pend: app.pedestrians.pending(),
          warm: app.pedestrians.crowd.warm,
          goal: app.pedestrians.crowd.goal,
          hour: app.tod.hour,
          rain: app.weather.rain,
          cars: app.traffic?.sim?.count,
          traffic: (({ target, standing, radius, kmh }) => ({ target, standing, radius, kmh }))(app.traffic.stats()),
          near: app.traffic.near(app.camera.position.x, app.camera.position.z, 120, 60).length,
          scale: app.traffic.sim.scale,
          place: document.querySelector('.status b')?.textContent,
        }),
        async frame(i) {
          for (const e of events) if (e.t > (i - 1) / fps && e.t <= i / fps) await act[e.what](...e.arg);
          step(i, i > 0 && i < n ? Math.max(0, P.clock[i] - P.clock[i - 1]) : dt, true, dt);
          await load(20000);
          await people(i);
          cam(Math.min(n - 1, i));
          close(Math.max(0, Math.min(n - 1, i)));
          stat.n++;
          lining();
          plan = views(i);
          show(0);
          if (NEAR) look(i);
          return plan.map((q) => q.w);
        },
        show,
      };
    },
    {
      d: Object.fromEntries(['x', 'y', 'z', 'yaw', 'pitch', 'fov', 'hour', 'clock'].map((k) => [k, pack(b[k])])),
      n: b.n,
      fps,
      FIGURE,
      events: f.events,
      i0,
      warm,
      NEAR,
      OLD: A.includes('--old') ? 1 : 0,
    },
  );
  for (let k = 0; k < 2; k++) {
    const w = await page.evaluate((i) => window.__film.frame(i), i0);
    if (w.length > 1) await page.evaluate((k) => window.__film.show(k), w.length - 1);
    await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 50 });
  }
  const drawn = await page.evaluate(() => [window.__app.pipe.rt.width, window.__app.pipe.rt.height]);
  console.log(`drawn at ${drawn.join(' x ')}`);
  if (Math.abs(drawn[0] - W * px) > 2) throw new Error('the city is not drawn at the size of the film');
  // to the encoder: length, share in the finished picture, 1 = more views of the same picture follow, JPEG
  const shot = async (w, more) => {
    const r = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 95 }),
      buf = Buffer.from(r.data, 'base64'),
      head = Buffer.alloc(12);
    head.writeUInt32LE(buf.length);
    head.writeFloatLE(w, 4);
    head.writeUInt32LE(more, 8);
    if (!enc.stdin.write(Buffer.concat([head, buf]))) await new Promise((r) => enc.stdin.once('drain', r));
  };
  let two = 0;
  enc = spawn('py', ['-3.11', 'promo/encode.py', out, String(fps), cq], { stdio: ['pipe', 'inherit', 'inherit'] });
  const t0 = Date.now();
  let say = t0,
    k = 0;
  const first = Math.round(from * fps);
  for (let i = i0; i < i1; i++) {
    const w = await page.evaluate((i) => window.__film.frame(i), i);
    if (i < first) {
      if (w.length > 1) await page.evaluate((k) => window.__film.show(k), w.length - 1);
      continue;
    }
    for (let m = 0; m < w.length; m++) {
      if (m) await page.evaluate((k) => window.__film.show(k), m);
      await shot(w[m], m < w.length - 1 ? 1 : 0);
    }
    k++;
    two += w.length > 1 ? 1 : 0;
    if (arg('probe') && i % Math.round(fps * +arg('probe')) === 0)
      console.log((i / fps).toFixed(1), JSON.stringify(await page.evaluate(() => window.__film.probe())));
    if (Date.now() - say > 30000) {
      say = Date.now();
      const s = await page.evaluate(() => {
        const s = window.__film.stat,
          r = { ...s };
        s.wait = s.n = s.worst = 0;
        return r;
      });
      console.log(
        `${(i / fps).toFixed(1)} s, ${k} frames, ${((Date.now() - t0) / k).toFixed(0)} ms each, loading ${(s.wait / Math.max(1, s.n)).toFixed(0)} ms (worst ${s.worst.toFixed(0)}), incomplete ${s.late} ${s.what || ''}`,
      );
    }
  }
  if ((await page.evaluate(() => window.__app.pipe.rt.width)) !== drawn[0])
    throw new Error('the size of the picture has changed on the way');
  console.log(
    'people',
    JSON.stringify(
      await page.evaluate(() => {
        const s = window.__film.stat;
        return {
          away: s.away,
          sent: s.sent,
          aside: s.aside,
          near: s.near,
          close: (s.close || []).map((o) => [o[0], +o[3].toFixed(2), o[1]]),
          lights: s.lights,
          metro: s.metro,
          vaults: s.vaults,
        };
      }),
    ),
  );
  if (NEAR)
    for (const o of await page.evaluate(() => window.__film.stat.touch)) {
      const k = Math.round(o.t * fps);
      console.log(
        `touch ${o.a.toFixed(2)}-${o.b.toFixed(2)} s ${f.parts.filter((p) => p.t <= o.t).pop().name}: ${(o.share * 100).toFixed(0)} % of the picture closer than 1.5 m at ${o.t.toFixed(2)} s, nearest ${o.near.toFixed(1)} m, camera ${[b.x[k], b.y[k], b.z[k]].map((v) => v.toFixed(1)).join(', ')}`,
      );
    }
  console.log(`done: ${k} frames (${two} of several views) in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
} finally {
  for (const l of [...new Set(logs)].slice(0, 6)) console.log(l.slice(0, 240));
  if (enc) {
    enc.stdin.end();
    await new Promise((r) => enc.once('close', r));
  }
  await close();
}
process.exit(0);
