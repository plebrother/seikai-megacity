// Application shell. Pages: index.html (city) and lab.html (single modules).
//   app.settings   { pixelRatio (in effect), maxPixelRatio, maxPixels, crowd, traffic, far }  the last three are factors, 1 = normal, set by the quality level
//   app.onProgress = (share 0..1, text) => {}   while the city starts; app.share, app.stage: the latest of it. app.step { from, to, ms, since }: the
//                    piece of work that is going on now, where the bar will stand after it and how long it usually takes (src/ui/boot.js moves on evenly)
//   app.settling   true while a picture is being waited for (start, screenshots): streaming then works without limits per frame
import * as THREE from 'three';
import { G } from './globals.js';
import { Pipeline } from './pipeline.js';
import { Programs } from './app.programs.js';
import { BuildPool } from './pool.js';
import { TileSystem } from './tiles.js';
import { samples, unpacking } from './tiles.mat.js';
import { loadProps } from './props.js';
import { makeCityMaterial } from '../materials/city.js';
import { makeSignAtlas } from '../materials/signs.js';
import { HeightField } from '../../core/heightfield.js';
import { decodePack } from '../../core/pack.js';

// Usual milliseconds of the systems that take their time at the start, and what the loading screen says meanwhile. All others: 60 ms.
const COST = {
    clouds: 400,
    backdrop: 1500,
    foliage: 1400,
    farterrain: 1000,
    farcity: 600,
    farroads: 400,
    water: 2900,
    railways: 150,
    trains: 350,
    traffic: 550,
    aircraft: 280,
  },
  SAY = [
    [/tod|furniture|sky|clouds|backdrop/, '正在铺开天空'],
    [/foliage|farterrain/, '正在种下树木'],
    [/farcity|farroads/, '正在建造远处的城市'],
    [/water/, '正在注入海湾与河流'],
    [/landmarks|ferris/, '正在竖起地标'],
    [/railways|metro|trains/, '正在铺设铁路'],
    [/traffic|pedestrians/, '正在请车辆与行人上街'],
    [/./, '正在点亮街灯'],
  ];
const BAR = { data: 0.05, tiles: 0.1, systems: 0.62, shaders: 0.76 }; // share of the bar at the end of a stage, the first picture takes the rest
const missing = (m) => /Failed to fetch|error loading/i.test(m) && !/public/.test(m),
  KEEP = 'seikai.resume';
export class App {
  constructor({ canvas, params = new URLSearchParams(location.search) }) {
    this.THREE = THREE;
    this.G = G;
    this.params = params;
    this.base = `/public/${params.get('data') || 'data'}/`;
    this.fallback = params.get('base') ? `/public/${params.get('base')}/` : null;
    const r = (this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      reversedDepthBuffer: true,
      powerPreference: 'high-performance',
      stencil: false,
      preserveDrawingBuffer: params.has('shot'),
    }));
    r.setPixelRatio(1);
    r.info.autoReset = false;
    this.scene = new THREE.Scene();
    this.scene.matrixWorldAutoUpdate = true;
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.3, 160000);
    this.camera.rotation.order = 'YXZ';
    this.pipe = new Pipeline(r);
    this.programs = new Programs(r, this.scene, this.camera, () => this.pipe.rt);
    this.systems = [];
    this.time = 0;
    this.frozen = false;
    this.settling = false;
    this.interval = 16;
    this.cpu = 0;
    this.onProgress = null;
    this.lost = false;
    this.settings = {
      pixelRatio: 1,
      maxPixelRatio: +(params.get('pr') || 1.5),
      maxPixels: Infinity,
      crowd: 1,
      traffic: 1,
      far: 1,
    };
    G.uSigns.value = makeSignAtlas();
    const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    white.needsUpdate = true;
    G.uRoadSigns.value = white;
    this.signs = import('../materials/roadsigns.js')
      .then((m) => {
        G.uRoadSigns.value = m.makeRoadSignAtlas();
      })
      .catch((e) => {
        if (!missing(String(e.message || e))) console.error('[road signs]', e);
      });
    this.materials = { city: unpacking(makeCityMaterial()), ground: unpacking(makeCityMaterial()) };
    this.resize();
    addEventListener('resize', () => {
      this.resized = true;
      if (this.paused) this.resize();
    });
    this.watchRatio();
    this.watchContext(canvas);
  }
  /** to, ms: where the bar stands after the piece of work that begins now, and its usual time. */
  progress(share, text, to = share, ms = 1000) {
    this.share = share;
    this.stage = text;
    this.step = { from: share, to, ms, since: performance.now() };
    try {
      this.onProgress?.(share, text);
    } catch (e) {
      console.warn(e);
    }
  }
  /** Follows the window, the pixel ratio of the screen it is on and the limits in app.settings. */
  resize() {
    this.resized = false;
    const w = innerWidth,
      h = innerHeight,
      S = this.settings;
    if (w < 2 || h < 2) return;
    const p = Math.max(0.3, Math.min(devicePixelRatio, S.maxPixelRatio, Math.sqrt(S.maxPixels / (w * h)))),
      k = `${w} ${h} ${p}`;
    if (k === this.sized) return;
    this.sized = k;
    S.pixelRatio = p;
    this.renderer.setPixelRatio(p);
    this.renderer.setSize(w, h, true);
    this.pipe.setSize(Math.floor(w * p), Math.floor(h * p));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  watchRatio() {
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener(
      'change',
      () => {
        this.resized = true;
        this.watchRatio();
      },
      { once: true },
    );
  }
  /** The graphics driver may throw everything away (sleep, driver update). Tile buffers are not kept in main memory, so the page starts again at the same view. */
  watchContext(canvas) {
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
      const c = this.camera,
        d = 180 / Math.PI,
        old = this.resumed || { n: 0 };
      this.note = document.createElement('div');
      this.note.textContent = '显卡连接中断，正在恢复…';
      this.note.style.cssText =
        'position:fixed;inset:0;display:grid;place-items:center;background:#bfe3fb;color:#1f4470;font-size:18px;z-index:60';
      document.body.append(this.note);
      try {
        sessionStorage.setItem(
          KEEP,
          JSON.stringify({
            x: c.position.x,
            y: c.position.y,
            z: c.position.z,
            yaw: -c.rotation.y * d,
            pitch: c.rotation.x * d,
            fov: c.fov,
            hour: this.tod?.hour,
            n: performance.now() < 60000 ? old.n + 1 : 1,
          }),
        );
      } catch {
        /* private mode: starts at the standard view */
      }
    });
    canvas.addEventListener('webglcontextrestored', () => {
      if ((this.resumed?.n || 0) < 3 || performance.now() > 60000) location.reload();
      else this.note.textContent = '显卡反复中断，请降低画质后刷新页面';
    });
    try {
      this.resumed = JSON.parse(sessionStorage.getItem(KEEP));
      sessionStorage.removeItem(KEEP);
    } catch {
      this.resumed = null;
    }
  }
  /** Data file from the data set, or from the ?base= data set when it is missing there (small regional test sets). */
  async file(n) {
    let r = await fetch(this.base + n);
    if (!r.ok && this.fallback) r = await fetch(this.fallback + n);
    if (!r.ok) throw new Error(n + ' ' + r.status);
    return r;
  }
  async json(n) {
    return (await this.file(n)).json();
  }
  async pack(n) {
    return decodePack(await (await this.file(n)).arrayBuffer());
  }
  async initCity() {
    this.progress(0.02, '正在展开地形', BAR.data, 900);
    this.compile(false);
    const P = this.params,
      [world, h50, props] = await Promise.all([
        this.json('world.json'),
        this.pack('height50.skt'),
        loadProps(),
        this.signs,
      ]);
    this.world = world;
    this.props = props;
    const h = new Float32Array(h50.arrays.h.length);
    for (let i = 0; i < h.length; i++) h[i] = h50.meta.h0 + h50.arrays.h[i] * h50.meta.hs;
    this.coarse = new HeightField(h, h50.meta.n, h50.meta.res);
    // at most two fifths of the threads: the page, the GPU process and the browser itself need theirs. A worker needs 200 to 300 MB of memory
    this.progress(BAR.data, '正在规划街区', BAR.tiles, 500);
    const n = Math.max(2, Math.min(5, Math.floor((navigator.hardwareConcurrency || 8) * 0.4)));
    this.pool = new BuildPool(
      +(P.get('workers') || n),
      this.base,
      { archetypes: world.archetypes, pack: P.get('pack') !== '0' },
      P.get('layers')?.split(','),
    );
    this.pool.errors.push(...props.errors);
    this.tiles = new TileSystem(this, this.pool, world, props);
    await this.addSystems(['quality']); // the workers load their modules meanwhile, requests wait for them
  }
  get bar() {
    return BAR;
  }
  /** Loads systems by file name (src/systems/<name>.js exporting create(app)). A broken one is skipped and reported. */
  async addSystems(names) {
    const todo = names.filter((n) => !this.systems.some((s) => s.name === n)),
      files = todo.map((n) => import(`../systems/${n}.js`));
    for (const f of files) f.catch(() => {});
    await this.signs;
    const show = todo.length > 3,
      cost = (n) => COST[n] ?? 60,
      all = todo.reduce((s, n) => s + cost(n), 0);
    let sum = 0;
    this.took ||= {};
    for (const [i, n] of todo.entries()) {
      const t0 = performance.now(),
        at = (v) => BAR.tiles + (BAR.systems - BAR.tiles) * (v / all);
      if (show) {
        this.progress(at(sum), SAY.find(([r]) => r.test(n))[1], at(sum + cost(n)), cost(n));
        if (cost(n) > 150)
          await new Promise((r) => {
            requestAnimationFrame(() => setTimeout(r));
            setTimeout(r, 120);
          }); /* the bar is on its way before the page is busy */
      }
      try {
        const m = await files[i],
          s = await m.create(this);
        if (s) {
          s.name = n;
          this.systems.push(s);
          this[n] ??= s;
        }
        if (this.materials.foliage) unpacking(this.materials.foliage);
        this.programs.prepare(); // the driver works on its shaders while the next system is made
      } catch (e) {
        const m = String(e.message || e);
        if (!missing(m)) {
          console.error(`[system ${n}]`, e);
          this.errors = [...(this.errors || []), `${n}: ${m}`];
        }
      }
      sum += cost(n);
      this.took[n] = Math.round(performance.now() - t0);
    }
  }
  /** Starts the shaders of the tiles to come and, with all, of everything in the scene and waits for them. The page stays alive meanwhile. */
  async compile(all = true, maxMs = 90000, onShare) {
    const extra = samples(this.materials);
    this.programs.prepare(extra);
    if (!all) return;
    this.programs.prepare();
    const ok = await this.programs.ready(maxMs, (k) => onShare?.(k * 0.25));
    await this.programs.touch((k) => onShare?.(0.25 + k * 0.75));
    this.programs.guard = true;
    if (!ok) console.warn('[compile] not finished, what is missing appears later');
  }
  /** Terrain height as rendered (streamed 10 m grid when loaded, coarse 50 m grid otherwise). */
  ground(x, z) {
    return this.tiles?.heightAt(x, z) ?? this.coarse?.at(x, z) ?? 0;
  }
  /** yaw 0 looks north (-z), positive turns right (clockwise on the map); pitch negative looks down. Degrees. */
  setView({ x, y, z, yaw = 0, pitch = 0, fov, hour }) {
    const c = this.camera;
    if (x !== undefined) c.position.set(x, y, z);
    c.rotation.set((pitch * Math.PI) / 180, (-yaw * Math.PI) / 180, 0);
    if (fov) {
      c.fov = fov;
      c.updateProjectionMatrix();
    }
    if (hour !== undefined) this.tod?.setHour(hour);
    this.viewChanged = true;
  }
  /** One step of time without a picture: systems and streaming. */
  tick(dt) {
    if (this.lost) return;
    if (this.resized) this.resize();
    if (!this.frozen) {
      this.time += dt;
      G.uTime.value = this.time % 3600;
    } else dt = 0;
    for (const s of this.systems)
      try {
        s.update?.(dt, this.time);
      } catch (e) {
        if (!s.failed) {
          s.failed = 1;
          console.error(`[system ${s.name}]`, e);
        }
      }
    this.tiles?.update(this.camera, this.settling);
  }
  frame(dt) {
    if (this.lost) return;
    const t0 = performance.now();
    this.tick(dt);
    this.renderer.info.reset();
    this.pipe.render(this.scene, this.camera);
    this.programs.after();
    this.cpu = performance.now() - t0;
  }
  start() {
    let last = performance.now();
    const loop = (now) => {
      this.raf = requestAnimationFrame(loop);
      this.interval = now - last;
      const dt = Math.max(0, Math.min(0.1, this.interval / 1000));
      last = now;
      this.fps = (this.fps || 60) * 0.95 + (dt > 0 ? 1 / dt : 60) * 0.05;
      if (!this.paused) this.frame(dt);
    };
    this.raf = requestAnimationFrame(loop);
  }
  /** What is still missing in the current picture: cells in view or close enough to throw a shadow into it, props, landmarks, systems. */
  get open() {
    return (
      (this.tiles?.waiting || 0) +
      this.programs.late +
      (this.pool?.loose || 0) +
      this.systems.reduce((s, q) => s + (q.pending?.() || 0), 0)
    );
  }
  /** Resolves when streaming has caught up with the current view. Time goes on without pictures meanwhile, they would cost more than building the city. */
  async settle(maxMs = 45000, onOpen) {
    const t0 = performance.now();
    let ok = 0,
      last = t0;
    this.settling = true;
    try {
      while (performance.now() - t0 < maxMs) {
        const draw = ok > 0 || performance.now() - last > 4000;
        if (draw) {
          this.frame(0.016);
          last = performance.now();
        } else {
          this.tick(0.016);
          if (this.programs.late) this.programs.poll();
        }
        await new Promise((r) => setTimeout(r, draw ? 16 : 8));
        const w = this.open;
        onOpen?.(w);
        ok = w ? 0 : ok + 1;
        if (ok > 4) return true;
      }
      this.frame(0.016);
      return false;
    } finally {
      this.settling = false;
    }
  }
}
