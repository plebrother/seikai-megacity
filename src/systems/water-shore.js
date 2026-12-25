// Heights of the bed and distance to the drawn shore lines for the water shader: a window of 12 x 12 tiles around the camera on the
// 10 m grid, addressed modulo 12 so that a moving window only rewrites the tiles that enter it, a few per frame. `win` = first tile and size of
// the part that is valid: while new tiles are being filled it is what the old and the new window have in common.
import * as THREE from 'three';
import { TILE, TILES } from '../../core/constants.js';
const N = 12,
  S = 51,
  W = N * S,
  FAR = 60;
export class ShoreWindow {
  constructor(app, shores) {
    this.app = app;
    this.data = new Float32Array(W * W * 2).fill(-30);
    this.tex = new THREE.DataTexture(this.data, W, W, THREE.RGFormat, THREE.FloatType);
    this.win = new THREE.Vector4(0, 0, 0, 0);
    this.x = this.z = -1;
    this.slot = Array.from({ length: N * N }, () => ({ tx: -1, tz: -1, near: -1 }));
    this.seg = new Map();
    this.key = [];
    this.queue = 0;
    for (const s of shores) {
      const x0 = Math.floor((Math.min(s[0], s[2]) - FAR + 24000) / TILE),
        x1 = Math.floor((Math.max(s[0], s[2]) + FAR + 24000) / TILE),
        z0 = Math.floor((Math.min(s[1], s[3]) - FAR + 24000) / TILE),
        z1 = Math.floor((Math.max(s[1], s[3]) + FAR + 24000) / TILE);
      for (let j = z0; j <= z1; j++)
        for (let i = x0; i <= x1; i++) {
          const k = j * TILES + i,
            a = this.seg.get(k);
          if (a) a.push(s);
          else this.seg.set(k, [s]);
        }
    }
  }
  /** Tile (tx, tz) as the renderer shows it right now: 10 m samples when streamed, the coarse grid otherwise. */
  fill(q, near) {
    const { data, app } = this,
      f = near ? app.tiles.heights.get(`${q.tx}_${q.tz}`) : null,
      H = f || app.coarse,
      x0 = q.tx * TILE - 24000,
      z0 = q.tz * TILE - 24000,
      o = ((q.tz % N) * S * W + (q.tx % N) * S) * 2,
      seg = this.seg.get(q.tz * TILES + q.tx);
    for (let j = 0; j < S; j++)
      for (let i = 0; i < S; i++) {
        const x = x0 + i * 10,
          z = z0 + j * 10,
          k = o + (j * W + i) * 2;
        let d = FAR;
        data[k] = f ? f.d[(j + 1) * f.n + i + 1] : H.at(x, z);
        if (seg)
          for (const s of seg) {
            const dx = s[2] - s[0],
              dz = s[3] - s[1],
              l = dx * dx + dz * dz,
              t = l > 0 ? Math.max(0, Math.min(1, ((x - s[0]) * dx + (z - s[1]) * dz) / l)) : 0,
              e = Math.hypot(x - s[0] - dx * t, z - s[1] - dz * t);
            if (e < d) d = e;
          }
        data[k + 1] = d;
      }
    q.near = near;
  }
  update(cam) {
    const T = this.app.tiles,
      w = this.win;
    if (!T || !this.app.coarse) return;
    const lim = (v) => Math.max(0, Math.min(TILES - N, Math.floor((v + 24000) / TILE) - N / 2)),
      x0 = lim(cam.position.x),
      z0 = lim(cam.position.z),
      first = this.x < 0;
    if (x0 !== this.x || z0 !== this.z) {
      const a = Math.max(x0, w.x),
        b = Math.max(z0, w.y),
        c = Math.min(x0 + N, w.x + w.z) - a,
        d = Math.min(z0 + N, w.y + w.w) - b;
      if (c > 0 && d > 0) w.set(a, b, c, d);
      else w.set(0, 0, 0, 0);
      this.x = x0;
      this.z = z0;
    }
    const budget = first ? 999 : w.z ? 4 : 16;
    let left = budget,
      wait = 0,
      fresh = 0;
    for (let j = z0; j < z0 + N; j++)
      for (let i = x0; i < x0 + N; i++) {
        const q = this.slot[(j % N) * N + (i % N)],
          other = q.tx !== i || q.tz !== j,
          near = T.maskData[j * TILES + i] && T.heights.has((this.key[j * TILES + i] ||= i + '_' + j)) ? 1 : 0;
        if (!other && q.near === near) continue;
        if (left-- <= 0) {
          wait++;
          if (other) fresh++;
          continue;
        }
        q.tx = i;
        q.tz = j;
        this.fill(q, near);
      }
    if (!fresh) w.set(x0, z0, N, N);
    if (left < budget) this.tex.needsUpdate = true;
    this.queue = wait;
  }
}
