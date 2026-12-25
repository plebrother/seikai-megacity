// 自动巡游: a film of the city that shoots itself. The shots (tour.shots.js) are planned from the data files while the film runs. Cuts are short cross-fades out of
// the last picture of a shot into the running next one, whose streets were loaded meanwhile (tour.ahead.js); some shots are joined by a flight.
// API: app.tour.start(index | id = 0), .stop(), .next(), .prev(), .active, .index, .current { id, zh, sub, hour, T }, .list, .onShot(cb), .captions = true | false,
//      .loop = true, .plan(index, lead) -> planned shot (for checks), .gaps: seconds every cut stood still (the last 40)
// A click on the picture, a wheel turn or a key ends the tour, the free camera goes on from there and the old time of day comes back. Keys that only change how
// the film is presented (H interface, B weather, N sound) leave it running. The buttons fade out while the mouse rests.
import { Kit } from './tour.kit.js';
import { SHOTS } from './tour.shots.js';
import { Ahead } from './tour.ahead.js';
import { arc, smooth } from './controls.path.js';
import { typing } from './controls.js';
const FADE = 0.45,
  MELT = 0.75,
  HOLD = 3,
  REST = 2200,
  CSS = 'position:fixed;pointer-events:none;',
  LIGHT = '#cfe6f6',
  NIGHT = '#16264c';
const STYLE =
  '.touring #ui .side,.touring #ui .status,.touring #ui .mini,.touring #ui .mx-p{opacity:0!important;visibility:hidden!important}.touring #ui .bar{transition:opacity .5s}.touring.resting #ui .bar:not(:has(:focus-visible)){opacity:0}.touring.resting canvas{cursor:none}';

export async function create(app) {
  const c = app.camera,
    o = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: 50 },
    first = {},
    cbs = [],
    ahead = new Ahead(app),
    root = document.documentElement;
  let kit = null,
    run = 0,
    idx = -1,
    shot = null,
    next = null,
    t = 0,
    phase = '',
    wait = 0,
    veil = 0,
    hour0 = null,
    speed0 = 0,
    tries = 0,
    flash = 0,
    melt = 0,
    rest = 0,
    xray0 = false,
    held = null;
  const done = new Set(); // shots shown in this lap; held: a shot that waits for its moment { i, n }
  const el = (tag, id, css) => {
      const e = document.createElement(tag);
      e.id = id;
      e.style.cssText = CSS + css;
      document.body.appendChild(e);
      return e;
    },
    sheet = document.createElement('style');
  sheet.textContent = STYLE;
  document.head.appendChild(sheet);
  const still = el('canvas', 'tour-still', 'inset:0;width:100vw;height:100vh;z-index:3;display:none'),
    cover = el('div', 'tour-veil', `inset:0;opacity:0;z-index:4;background:${LIGHT};display:none`),
    cap = el(
      'div',
      'tour-caption',
      'left:4vw;bottom:11vh;opacity:0;z-index:5;color:#fff;font-family:"Microsoft YaHei UI","PingFang SC",sans-serif;text-shadow:0 1px 10px rgba(20,44,84,.75),0 0 2px rgba(20,44,84,.6)',
    ),
    zh = document.createElement('div'),
    sub = document.createElement('div');
  zh.style.cssText = 'font-size:30px;font-weight:600;letter-spacing:.12em';
  sub.style.cssText = 'font-size:15px;margin-top:6px;letter-spacing:.06em';
  cap.append(zh, sub);
  let vo = -1,
    co = -1,
    so = 0;
  const cloak = (v) => {
      v = v < 0.004 ? 0 : v > 0.996 ? 1 : v;
      if (v !== vo) {
        vo = v;
        cover.style.opacity = v;
        cover.style.display = v ? 'block' : 'none';
      }
    },
    words = (v) => {
      v = api.captions ? Math.round(v * 100) / 100 : 0;
      if (v !== co) {
        co = v;
        cap.style.opacity = v;
      }
    };
  const thaw = (v) => {
    v = v < 0.004 ? 0 : v;
    if (v === so) return;
    so = v;
    still.style.opacity = v;
    still.style.display = v ? 'block' : 'none';
    if (!v) still.width = still.height = 1;
  }; // gives the memory back
  /** Keeps the present picture on the screen while the camera goes elsewhere. The drawing buffer is empty between frames, so it is drawn once more. */
  function freeze() {
    try {
      const g = app.renderer.domElement;
      app.pipe.render(app.scene, c);
      still.width = g.width;
      still.height = g.height;
      still.getContext('2d').drawImage(g, 0, 0);
      so = 0;
      thaw(1);
      melt = 1;
    } catch (e) {
      console.warn('[tour] still', e.message);
      melt = 0;
      veil = 1;
    }
  }
  const start = (h) => (Array.isArray(h) ? h[0] : h),
    dark = (h) => h > 18.7 || h < 5.2,
    tone = (h) => (cover.style.background = dark(h) ? NIGHT : LIGHT),
    pose = () => {
      c.position.set(o.x, o.y, o.z);
      c.rotation.set((o.pitch * Math.PI) / 180, (-o.yaw * Math.PI) / 180, 0);
      if (Math.abs(c.fov - o.fov) > 1e-4) {
        c.fov = o.fov;
        c.updateProjectionMatrix();
      }
      c.updateMatrixWorld();
    };
  const xray = (on) => {
    const m = app.metro;
    if (m?.setXray && m.xray !== !!on) {
      if (on) m.focus?.(null);
      m.setXray(!!on, { instant: true });
    }
  };

  /** Plans shot i, which begins in about `lead` seconds. A shot that cannot be planned with the present data gives null. */
  async function plan(i, lead = 1) {
    const S = SHOTS[i];
    try {
      kit ||= await new Kit(app).load();
      kit.t0 = performance.now();
      kit.lead = lead;
      const p = await S.plan(kit);
      return { ...S, ...p, index: i, T: p.T ?? p.track.T };
    } catch (e) {
      console.warn(`[tour] ${S.id}:`, e.message);
      return null;
    }
  }
  /** The first shot after i that this lap has not shown yet. */
  const after = (i) => {
    for (let k = i + 1; k < SHOTS.length; k++) if (!done.has(k)) return k;
    done.clear();
    return SHOTS.length;
  };
  const queue = (i, lead) => {
    const me = run,
      q = { i: ((i % SHOTS.length) + SHOTS.length) % SHOTS.length, shot: undefined };
    next = q;
    ahead.list = [];
    plan(q.i, lead).then((s) => {
      if (me !== run || next !== q) return;
      if (s?.later && phase === 'play' && (held?.n || 0) < 5) {
        held = { i: q.i, n: (held?.n || 0) + 1 };
        done.add(q.i);
        const j = after(q.i);
        if (j < SHOTS.length) {
          queue(j, lead);
          return;
        }
      }
      if (s === null && ++tries < SHOTS.length) {
        queue(q.i + 1, 1);
        return;
      }
      q.shot = s;
      if (s) {
        ahead.aim(
          evaluate(
            s,
            0,
            first,
            s.live ? Math.max(0, app.trains.time - s.sync + (phase === 'play' && shot ? shot.T - t : 0)) : 0,
          ),
        );
        if (phase === 'out') tone(start(s.hour));
      }
    });
  };
  const evaluate = (s, time, to = o, at = s.at) => (s.live ? s.live(time, at, to) : s.track.at(time, to));
  /** Cells around a low camera that still wait for their near version. */
  function bare() {
    let n = 0;
    for (const T of app.tiles?.t?.values?.() || []) {
      const dx = Math.max(T.i * 500 - 24000 - c.position.x, 0, c.position.x - T.i * 500 + 23500),
        dz = Math.max(T.j * 500 - 24000 - c.position.z, 0, c.position.z - T.j * 500 + 23500);
      if (dx * dx + dz * dz < 8100 && T.mode !== 2) n++;
    }
    return n;
  }
  function begin(s) {
    shot = s;
    idx = s.index;
    t = 0;
    tries = 0;
    if (s.live) s.at = app.trains.time - s.sync;
    phase = 'play';
    zh.textContent = s.zh;
    sub.textContent = s.sub;
    if (Array.isArray(s.hour)) app.tod?.go?.(s.hour[1], s.T);
    for (const f of cbs)
      try {
        f(api.current);
      } catch (e) {
        console.error('[tour]', e);
      }
    done.add(s.index);
    if (held && held.i === s.index) held = null;
    if (held) queue(held.i, s.T + 0.4);
    else {
      const j = after(s.index);
      if (j === SHOTS.length && !api.loop) next = null;
      else queue(j, s.T + 0.4);
    }
  }
  const clock = (s) => {
    const h = start(s.hour);
    if (app.tod && Math.abs(app.tod.hour - h) > 0.02) app.tod.setHour?.(h);
  };
  const awake = () => {
    rest = performance.now();
    root.classList.remove('resting');
  };

  const api = {
    active: false,
    captions: true,
    loop: true,
    gaps: [],
    list: SHOTS.map(({ id, zh, sub, hour }, index) => ({ index, id, zh, sub, hour: start(hour) })),
    get index() {
      return api.active ? idx : -1;
    },
    get current() {
      return shot && api.active
        ? { index: shot.index, id: shot.id, zh: shot.zh, sub: shot.sub, hour: start(shot.hour), T: shot.T, t }
        : null;
    },
    get phase() {
      return phase;
    },
    get ahead() {
      return ahead.share();
    },
    onShot(cb) {
      cbs.push(cb);
    },
    plan,
    start(index = 0) {
      const T = app.controls;
      if (!this.active) {
        app.walk?.leave?.({ fly: false });
        app.trains?.follow?.(null);
        app.traffic?.follow?.(null);
        hour0 = app.tod?.hour ?? null;
        speed0 = app.tod?.speed ?? 0;
        xray0 = !!app.metro?.xray;
        if (app.tod) app.tod.speed = 0;
        awake();
      }
      T?.cancel?.();
      if (T) T.enabled = false;
      if (phase !== 'out') freeze();
      xray(false);
      run++;
      this.active = true;
      root.classList.add('touring');
      flash = 0;
      shot = null;
      tries = 0;
      held = null;
      done.clear();
      phase = 'out';
      wait = 0;
      words(0);
      const i =
        typeof index === 'string'
          ? Math.max(
              0,
              SHOTS.findIndex((s) => s.id === index),
            )
          : Math.floor(+index) || 0;
      queue(i, 1);
      if (veil === 0) tone(start(SHOTS[next.i].hour));
      return true;
    },
    next() {
      if (this.active) this.start((next?.i ?? idx + 1) === idx ? idx + 1 : (next?.i ?? idx + 1));
    },
    prev() {
      if (this.active) this.start(idx - 1);
    },
    /** Ends the tour where the camera is. quiet: another mode takes over at once. */
    stop({ quiet = false } = {}) {
      if (!this.active) return false;
      run++;
      this.active = false;
      phase = '';
      if (shot?.xray && !xray0) xray(false);
      shot = next = null;
      ahead.list = [];
      words(0);
      thaw(0);
      melt = 0;
      root.classList.remove('touring', 'resting');
      const T = app.controls,
        d = app.tod;
      if (T) {
        T.cancel?.();
        T.enabled = true;
        if (!quiet) T.easeFov?.(50, 0.8);
      }
      if (d && hour0 !== null) {
        const far = Math.abs(((d.hour - hour0 + 36) % 24) - 12) > 0.6;
        d.setHour?.(hour0);
        d.speed = speed0;
        if (far) {
          tone(hour0);
          flash = veil = Math.max(veil, 0.85);
        } else flash = veil;
      } else flash = veil;
      if (!flash) cloak(0);
      return true;
    },
    pending: () => (api.active && phase !== 'play' && phase !== 'fly' ? 1 : 0),
    update(dt) {
      if (!this.active) {
        if (flash > 0) {
          flash = Math.max(0, flash - (dt || 0.016) / 0.55);
          veil = flash;
          cloak(smooth(veil));
        }
        return;
      }
      const h = Math.min(dt, 0.1);
      if (performance.now() - rest > REST) root.classList.add('resting');
      if (phase === 'play') {
        t += h;
        evaluate(shot, Math.min(t, shot.T));
        pose();
        const fly = shot.join === 'fly' && next?.shot?.track && next.i === shot.index + 1;
        words(Math.min(smooth((t - 0.9) / 0.8), smooth((6.4 - t) / 0.9)));
        veil = Math.max(0, veil - h / 0.7);
        melt = Math.max(0, melt - h / MELT);
        thaw(smooth(melt));
        if (next?.shot && t > 1.2) ahead.keep();
        if (t >= shot.T) {
          if (fly) {
            const a = { ...o },
              b = next.shot.track.at(0, {});
            shot = { ...next.shot, way: arc(kit.W, a, b) };
            phase = 'fly';
            t = 0;
            app.tod?.go?.(start(shot.hour), shot.way.T);
          } else if (next) {
            freeze();
            if (shot.xray) xray(false);
            tone(dark(app.tod?.hour ?? 12) ? 22 : 12);
            phase = 'out';
            wait = 0;
            shot = null;
          } else {
            this.stop();
            return;
          }
        }
      } else if (phase === 'fly') {
        t += h;
        shot.way.at(Math.min(t, shot.way.T), o);
        pose();
        veil = Math.max(0, veil - h / 0.7);
        melt = Math.max(0, melt - h / MELT);
        thaw(smooth(melt));
        words(0);
        ahead.keep();
        if (t >= shot.way.T) begin(shot);
      }
      if (phase === 'out') {
        // behind the still: go to the first picture of the next shot and wait until the streets are there
        wait += dt;
        words(0);
        const s = next?.shot;
        if (wait > 3.4) veil = Math.min(1, veil + h / 0.9); // very slow machine: a still that stands too long looks like a crash
        if (s === null) {
          this.stop();
          return;
        }
        if (s) {
          if (s !== shot) {
            if (s.live) {
              s.at = app.trains.time - s.sync;
              if (s.at > s.late) {
                queue(s.index, 0.5);
                cloak(smooth(veil));
                return;
              }
            }
            shot = s;
            clock(s);
            xray(s.xray);
            this.since = wait;
          }
          if (s.live) s.at = app.trains.time - s.sync;
          evaluate(s, 0);
          pose();
          ahead.keep();
          const w = wait - this.since;
          if (
            w > (s.low ? HOLD : 1.4) ||
            (w > 0.12 && ahead.share(s.low ? 420 : 3000) > (s.low ? 0.97 : 0.8) && (!s.low || !bare()))
          ) {
            this.gaps.push(+wait.toFixed(2));
            if (this.gaps.length > 40) this.gaps.shift();
            begin(s);
          }
        }
      }
      cloak(smooth(veil));
    },
  };
  // any input on the picture ends the film; interface buttons keep their own meaning
  const end = () => {
      if (api.active) api.stop();
    },
    cv = app.renderer.domElement;
  addEventListener(
    'pointerdown',
    (e) => {
      if (e.target === cv) end();
      else awake();
    },
    true,
  );
  addEventListener(
    'pointermove',
    (e) => {
      if (api.active && (e.movementX || e.movementY)) awake();
    },
    { capture: true, passive: true },
  );
  addEventListener(
    'wheel',
    (e) => {
      if (e.target === cv) end();
    },
    { capture: true, passive: true },
  );
  addEventListener(
    'keydown',
    (e) => {
      if (e.code === 'Tab') {
        awake();
        return;
      }
      if (!typing(e) && !/^(Shift|Control|Alt|Meta|CapsLock|F\d)/.test(e.key || '') && !/^Key[HBN]$/.test(e.code || ''))
        end();
    },
    true,
  );
  return api;
}
