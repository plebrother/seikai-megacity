// Quality levels. app.quality.set('auto' | 'low' | 'medium' | 'high' | 'ultra'), .level (what is in effect), .auto (true while it adjusts itself).
// A level sets the number of pixels, the ranges and the memory of the tiles, shadows and anti-aliasing (pipe.setQuality) and the factors
// app.settings.far / .crowd / .traffic. In 'auto' the frame time decides, one step at a time and slow to go back up, so that it never swings.
// It asks who is late: is it the graphics card, pixels and ranges go down a rung; is it the page itself, fewer people and cars (.life, 1 = all) come first,
// because fewer pixels would not help. The way back up depends on the frame time and the card alone.
// ?q=<level> fixes the level. Under the screenshot tools it is always 'high', so that pictures are repeatable.
const LEVELS = {
  low: {
    pixels: 1.3e6,
    tiles: { scale: 0.5, near: 0.8, bytes: 450e6, upload: 2.5e6 },
    pipe: { samples: 0, shadowSize: 1024, shadowDistance: 1000, ao: 0 },
    far: 0.35,
    crowd: 0.35,
    traffic: 0.45,
  },
  medium: {
    pixels: 2.6e6,
    tiles: { scale: 0.75, near: 0.9, bytes: 900e6, upload: 4e6 },
    pipe: { samples: 2, shadowSize: 1024, shadowDistance: 2000, ao: 1 },
    far: 0.65,
    crowd: 0.65,
    traffic: 0.75,
  },
  high: {
    pixels: 4.2e6,
    tiles: { scale: 1, near: 1, bytes: 1500e6, upload: 5e6 },
    pipe: { samples: 4, shadowSize: 2048, shadowDistance: 3200, ao: 1 },
    far: 1,
    crowd: 1,
    traffic: 1,
  },
  ultra: {
    pixels: 9e6,
    tiles: { scale: 1.35, near: 1.35, bytes: 2600e6, upload: 7e6 },
    pipe: { samples: 4, shadowSize: 2048, shadowDistance: 4200, ao: 1 },
    far: 1.6,
    crowd: 1.25,
    traffic: 1.2,
  },
};
const RUNGS = [
    ['low', 0.65],
    ['low', 1],
    ['medium', 0.75],
    ['medium', 1],
    ['high', 0.8],
    ['high', 1],
  ],
  KEY = 'seikai.quality'; // steps of 'auto': level, share of its pixels
const WINDOW = 2000,
  SLOW = 1000 / 54,
  FAST = 1000 / 57,
  BUDGET = 9.5,
  LIFE = [1, 0.65, 0.4]; // ms: one judgement, slower than this goes down, faster may go up when the card needs less than BUDGET
/** First guess from the name of the graphics card. */
function guess(r) {
  const gl = r.getContext(),
    x = gl.getExtension('WEBGL_debug_renderer_info'),
    n = String(x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  if (/swiftshader|basic render|llvmpipe/i.test(n)) return 0;
  if (/RTX [2-9]0[789]0|RTX [3-9]060|RX (6[789]|7[789]|9[0-9])\d0|Apple M\d+ (Pro|Max|Ultra)/i.test(n)) return 5;
  if (/RTX|GTX 1[06][678]0|RX [5-9]\d{2,3}|Arc|Apple M\d/i.test(n)) return 3;
  return /Intel|UHD|Iris|Mali|Adreno|PowerVR/i.test(n) ? 1 : 2;
}
export async function create(app) {
  const P = app.params,
    S = app.settings,
    fixed = P.get('q') || (P.has('shot') ? 'high' : null),
    free = P.has('shot') && !P.has('q'),
    store = (v) => {
      try {
        if (v) localStorage.setItem(KEY, v);
        return (localStorage.getItem(KEY) || '').split(' ');
      } catch {
        return [];
      }
    };
  let rung = guess(app.renderer),
    t = 0,
    bad = 0,
    good = 0,
    clock = 0,
    crowd = 1,
    traffic = 1,
    life = 0,
    calm = 0;
  const times = [],
    cpu = [],
    barred = new Map(); // rung -> [until, times it failed]
  const q = {
    level: 'high',
    auto: false,
    levels: ['auto', ...Object.keys(LEVELS)],
    set,
    get life() {
      return LIFE[life];
    },
    stats: { frame: 0, cpu: 0, gpu: 0 },
    update,
  };
  function apply(level, share = 1) {
    const L = LEVELS[level];
    q.level = level;
    S.maxPixels = free && level === 'high' ? Infinity : L.pixels * share;
    S.far = L.far;
    crowds(L);
    app.tiles?.setQuality(L.tiles);
    app.pipe.setQuality(L.pipe);
    app.resize();
    people();
  }
  function crowds(L) {
    S.crowd = crowd = L.crowd * LIFE[life];
    S.traffic = traffic = L.traffic * LIFE[life];
  }
  /** Fewer or more people and cars, the picture stays as it is. */
  function lives(d) {
    life += d;
    crowds(LEVELS[q.level]);
    people();
    reset();
  }
  /** The systems start after this one, and they may set their own factor (1 = normal), so it is written only when the level changes or they appear. */
  function people() {
    if (app.pedestrians) app.pedestrians.demand = crowd;
    if (app.traffic) app.traffic.density = traffic;
    q.told = !!app.pedestrians + !!app.traffic;
  }
  function step(d) {
    rung = Math.max(0, Math.min(RUNGS.length - 1, rung + d));
    apply(...RUNGS[rung]);
    if (!fixed) store(`auto ${rung}`);
    reset();
  }
  function reset() {
    times.length = cpu.length = 0;
    t = 0;
    bad = good = calm = 0;
  }
  function set(id) {
    if (id !== 'auto' && !LEVELS[id]) return false;
    q.auto = id === 'auto';
    app.pipe.timing = q.auto;
    barred.clear();
    life = 0;
    if (q.auto) step(0);
    else {
      apply(id);
      if (!fixed) store(id);
    }
    return true;
  }
  const high = (a) => a.sort((x, y) => x - y)[Math.floor(a.length * 0.8)] || 0;
  function update() {
    if (q.told !== !!app.pedestrians + !!app.traffic) people();
    if (!q.auto || app.settling || app.paused) {
      if (times.length) reset();
      return;
    }
    const i = app.interval;
    if (i > 250) return; // hidden tab or a stop of the whole machine
    times.push(i);
    cpu.push(app.cpu);
    t += i;
    clock += i;
    if (t < WINDOW || times.length < 20) return;
    const g = app.pipe.gpu,
      gpu = (g.shadow || 0) + (g.scene || 0) + (g.post || 0),
      f = high(times),
      c = high(cpu),
      load = Math.max(gpu, c),
      busy = (app.tiles?.waiting || 0) > 40;
    Object.assign(q.stats, { frame: f, cpu: c, gpu });
    times.length = cpu.length = 0;
    t = 0;
    // a slow frame counts only when this page is the reason: a 30 Hz screen or another program is not
    if (f > SLOW && (load > 11 || !gpu) && !(busy && f < 40)) {
      good = 0;
      if (++bad >= (f > 45 ? 2 : 3) && (rung > 0 || life < LIFE.length - 1)) {
        if (((gpu && gpu < 0.7 * c) || !rung) && life < LIFE.length - 1) {
          lives(1);
          return;
        }
        if (!rung) {
          bad = 0;
          return;
        }
        const b = barred.get(rung) || [0, 0];
        barred.set(rung, [clock + 30000 * 2 ** Math.min(2, b[1]), b[1] + 1]);
        step(-1);
      }
      return;
    }
    bad = 0;
    const up = barred.get(rung + 1),
      fluid = f < FAST || load < BUDGET * 0.6;
    if (rung < RUNGS.length - 1 && !busy && fluid && (gpu || c) < BUDGET && !(up && up[0] > clock)) {
      if (++good >= 4) {
        step(1);
        return;
      }
    } else good = 0;
    if (life && fluid && c < 12) {
      if (++calm >= 6) lives(-1);
    } else calm = 0;
  }
  const [saved, at] = store();
  if (saved === 'auto' && at) rung = Math.max(0, Math.min(RUNGS.length - 1, +at || 0));
  if (!set(fixed || saved || 'auto')) set('auto');
  return q;
}
