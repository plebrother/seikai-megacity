// Time of day: sun and moon path, light, sky and haze colours, lamps and lit windows.
//   app.tod.setHour(h)            jump to hour h (0..24)          app.tod.hour
//   app.tod.go(h, seconds)        glide there, always forward      app.tod.preset('day' | 'evening' | 'night', seconds)
//   app.tod.speed                 running clock: simulated seconds per real second, 0 = stopped
import * as THREE from 'three';
import { G } from '../engine/globals.js';
const LAT = 35.4 * (Math.PI / 180),
  NOON = 11.72,
  D2R = Math.PI / 180,
  SUN_DEC = 22.5 * D2R,
  MOON_DEC = -8 * D2R,
  MOON_LEAD = 25;
export const PRESETS = { day: 12.6, evening: 18.2, night: 21 };
// hour, sun, shade, skyUp, skyLow, haze, air, hazeSun, night. Sunrise 4.6 h, sunset 18.9 h; where sun == shade there is no
// directional light, there the light changes over between sun and moon (3.8 h and 19.7 h).
const K = [
  [
    0.0,
    [0.14, 0.2, 0.41],
    [0.072, 0.108, 0.255],
    [0.01, 0.026, 0.088],
    [0.045, 0.092, 0.225],
    [0.05, 0.092, 0.205],
    [0.032, 0.066, 0.17],
    [0.06, 0.1, 0.21],
    1,
  ],
  [
    3.0,
    [0.135, 0.195, 0.4],
    [0.072, 0.108, 0.255],
    [0.011, 0.028, 0.092],
    [0.05, 0.096, 0.232],
    [0.052, 0.095, 0.21],
    [0.034, 0.068, 0.172],
    [0.07, 0.105, 0.21],
    1,
  ],
  [
    3.8,
    [0.1, 0.14, 0.31],
    [0.1, 0.14, 0.31],
    [0.03, 0.07, 0.21],
    [0.2, 0.22, 0.38],
    [0.13, 0.16, 0.3],
    [0.08, 0.12, 0.27],
    [0.2, 0.19, 0.28],
    0.85,
  ],
  [
    4.6,
    [0.44, 0.34, 0.44],
    [0.25, 0.29, 0.54],
    [0.09, 0.2, 0.5],
    [0.78, 0.55, 0.52],
    [0.52, 0.44, 0.54],
    [0.26, 0.32, 0.54],
    [0.95, 0.56, 0.36],
    0.42,
  ],
  [
    5.5,
    [0.98, 0.7, 0.5],
    [0.36, 0.42, 0.7],
    [0.12, 0.34, 0.74],
    [0.86, 0.74, 0.7],
    [0.68, 0.66, 0.72],
    [0.36, 0.48, 0.72],
    [1.05, 0.76, 0.52],
    0.1,
  ],
  [
    7.0,
    [1.06, 0.93, 0.76],
    [0.43, 0.52, 0.82],
    [0.12, 0.42, 0.86],
    [0.72, 0.86, 0.94],
    [0.64, 0.77, 0.865],
    [0.36, 0.57, 0.81],
    [1.02, 0.9, 0.74],
    0,
  ],
  [
    9.0,
    [1.05, 1.0, 0.92],
    [0.45, 0.55, 0.85],
    [0.12, 0.44, 0.88],
    [0.7, 0.88, 0.98],
    [0.63, 0.785, 0.885],
    [0.36, 0.58, 0.82],
    [1.0, 0.94, 0.84],
    0,
  ],
  [
    15.0,
    [1.05, 1.0, 0.92],
    [0.45, 0.55, 0.85],
    [0.12, 0.44, 0.88],
    [0.7, 0.88, 0.98],
    [0.63, 0.785, 0.885],
    [0.36, 0.58, 0.82],
    [1.0, 0.94, 0.84],
    0,
  ],
  [
    16.8,
    [1.08, 0.92, 0.72],
    [0.43, 0.5, 0.8],
    [0.13, 0.39, 0.8],
    [0.8, 0.82, 0.84],
    [0.69, 0.73, 0.8],
    [0.38, 0.53, 0.76],
    [1.08, 0.86, 0.62],
    0,
  ],
  [
    18.2,
    [1.24, 0.78, 0.5],
    [0.37, 0.36, 0.62],
    [0.14, 0.25, 0.58],
    [0.96, 0.62, 0.5],
    [0.8, 0.54, 0.52],
    [0.42, 0.38, 0.58],
    [1.18, 0.64, 0.32],
    0.24,
  ],
  [
    18.9,
    [0.58, 0.36, 0.4],
    [0.25, 0.25, 0.52],
    [0.09, 0.15, 0.43],
    [0.74, 0.42, 0.42],
    [0.52, 0.36, 0.46],
    [0.26, 0.25, 0.46],
    [1.02, 0.46, 0.24],
    0.55,
  ],
  [
    19.7,
    [0.11, 0.145, 0.33],
    [0.11, 0.145, 0.33],
    [0.03, 0.065, 0.2],
    [0.22, 0.2, 0.36],
    [0.15, 0.165, 0.31],
    [0.085, 0.12, 0.27],
    [0.3, 0.2, 0.26],
    0.9,
  ],
  [
    20.6,
    [0.15, 0.21, 0.42],
    [0.078, 0.115, 0.265],
    [0.012, 0.03, 0.096],
    [0.055, 0.1, 0.24],
    [0.056, 0.098, 0.215],
    [0.036, 0.07, 0.178],
    [0.08, 0.11, 0.22],
    1,
  ],
  [
    24.0,
    [0.14, 0.2, 0.41],
    [0.072, 0.108, 0.255],
    [0.01, 0.026, 0.088],
    [0.045, 0.092, 0.225],
    [0.05, 0.092, 0.205],
    [0.032, 0.066, 0.17],
    [0.06, 0.1, 0.21],
    1,
  ],
];
// share of lit windows, brightness of street lamps
const WIN = [
  [0, 0.22],
  [1, 0.11],
  [2, 0.06],
  [4, 0.05],
  [5, 0.1],
  [6, 0.16],
  [7, 0.06],
  [8, 0],
  [16.6, 0],
  [17.4, 0.1],
  [18.2, 0.34],
  [19, 0.62],
  [20, 0.72],
  [21, 0.7],
  [22, 0.6],
  [23, 0.38],
  [24, 0.22],
];
const LAMP = [
  [0, 1],
  [4.2, 1],
  [5.0, 0],
  [17.7, 0],
  [18.3, 0.55],
  [18.9, 1],
  [24, 1],
];
const curve = (T, h) => {
  let i = 1;
  while (i < T.length - 1 && T[i][0] < h) i++;
  const a = T[i - 1],
    b = T[i];
  return a[1] + (b[1] - a[1]) * Math.min(1, Math.max(0, (h - a[0]) / (b[0] - a[0])));
};
/** Unit vector to a body with declination dec and hour angle ha (radians): x east, y up, z south. */
const body = (out, dec, ha) =>
  out.set(
    -Math.cos(dec) * Math.sin(ha),
    Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(ha),
    Math.sin(LAT) * Math.cos(dec) * Math.cos(ha) - Math.cos(LAT) * Math.sin(dec),
  );
export async function create(app) {
  const c = app.coarse;
  if (c?.d) {
    // coarse terrain for the vertical light gradient
    const n = c.d.length,
      a = new Uint16Array(n);
    for (let i = 0; i < n; i++) a[i] = THREE.DataUtils.toHalfFloat(Math.max(-60000, Math.min(60000, c.d[i] || 0)));
    const t = new THREE.DataTexture(a, c.n, c.n, THREE.RedFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    G.uTerrain.value = t;
  }
  const sh = app.pipe?.sh;
  if (sh) {
    // what the shadows want to know about the city
    sh.groundAt = (x, z) => app.ground(x, z);
    sh.sync = app.params.has('shot'); // screenshots: complete shadow maps every frame
    sh.lighter = (o) =>
      o.name.startsWith('prop:') && app.tiles?.propGeo ? app.tiles.propGeo(o.name.slice(5), 1) : null;
  }
  const cols = [G.uSunCol, G.uShadeCol, G.uSkyUp, G.uSkyLow, G.uHaze, G.uAir, G.uHazeSun],
    now = cols.map(() => new THREE.Vector3()),
    sun = new THREE.Vector3(),
    dir = new THREE.Vector3();
  let night = 0,
    lamp = 0,
    win = 0,
    glide = null;
  function compute(h) {
    let i = 1;
    while (i < K.length - 1 && K[i][0] < h) i++;
    const a = K[i - 1],
      b = K[i],
      t = Math.min(1, Math.max(0, (h - a[0]) / (b[0] - a[0]))),
      m = (x, y) => x + (y - x) * t;
    now.forEach((v, k) => v.set(m(a[k + 1][0], b[k + 1][0]), m(a[k + 1][1], b[k + 1][1]), m(a[k + 1][2], b[k + 1][2])));
    night = m(a[8], b[8]);
    lamp = curve(LAMP, h);
    win = curve(WIN, h);
    const ha = (h - NOON) * 15;
    body(sun, SUN_DEC, ha * D2R);
    const day = h >= 3.8 && h < 19.7;
    if (day) dir.copy(sun);
    else body(dir, MOON_DEC, (ha + 180 + MOON_LEAD) * D2R);
    dir.y = Math.max(dir.y, day ? 0.03 : 0.12);
    dir.normalize(); // the light itself never comes from below the horizon
  }
  function write() {
    cols.forEach((u, k) => u.value.copy(now[k]));
    G.uSunDir.value.copy(dir);
    G.uSunPos.value.copy(sun);
    G.uNight.value = night;
    G.uLamp.value = lamp;
    G.uWindowLit.value = win;
  }
  const s = {
    hour: 12.6,
    speed: 0,
    presets: PRESETS,
    setHour(h) {
      if (!Number.isFinite(+h)) return;
      glide = null;
      this.hour = ((+h % 24) + 24) % 24;
      compute(this.hour);
      write();
    },
    go(h, seconds = 3) {
      const d = (((h - this.hour) % 24) + 24) % 24;
      if (!(seconds > 0) || d < 1e-3) this.setHour(h);
      else glide = { from: this.hour, d, t: 0, T: seconds };
    },
    preset(name, seconds = 0) {
      if (PRESETS[name] !== undefined) this.go(PRESETS[name], seconds);
    },
    update(dt) {
      if (glide && dt) {
        glide.t += dt;
        const q = Math.min(1, glide.t / glide.T);
        this.hour = (glide.from + glide.d * q * q * (3 - 2 * q)) % 24;
        compute(this.hour);
        if (q >= 1) glide = null;
      } else if (this.speed && dt) {
        this.hour = (((this.hour + (dt * this.speed) / 3600) % 24) + 24) % 24;
        compute(this.hour);
      }
      write();
    },
  };
  s.setHour(+(app.params.get('hour') || PRESETS.day));
  return s;
}
