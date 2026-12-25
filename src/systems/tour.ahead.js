// Loads the first picture of the next shot while the present one is still running: asks the tile system for the cells that this picture will need and keeps
// them alive. They are built and uploaded at low priority and shown by the normal selection as soon as the camera stands there.
import { TILE, TILES, CELL, RANGE } from '../../core/constants.js';
const { min, max, hypot, floor, ceil, tan, PI } = Math,
  HALF = 24000,
  GAP = 3; // GAP: how much less urgent than anything the present picture needs

export class Ahead {
  constructor(app) {
    const { PerspectiveCamera, Frustum, Matrix4, Box3 } = app.THREE;
    this.app = app;
    this.cam = new PerspectiveCamera(50, 1, 0.3, 9000);
    this.cam.rotation.order = 'YXZ';
    this.fr = new Frustum();
    this.m = new Matrix4();
    this.b = new Box3();
    this.list = [];
  }
  /** Chooses the cells for a pose { x, y, z, yaw, pitch, fov }, the same way as TileSystem.select(). */
  aim(p) {
    const { app, cam, b } = this,
      T = app.tiles;
    this.list = [];
    if (!T?.want || !Number.isFinite(p?.x)) return;
    cam.position.set(p.x, p.y, p.z);
    cam.rotation.set((p.pitch * PI) / 180, (-p.yaw * PI) / 180, 0);
    cam.fov = p.fov;
    cam.aspect = app.camera.aspect;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    this.fr.setFromProjectionMatrix(
      this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
      cam.coordinateSystem,
    );
    const g = app.ground(p.x, p.z),
      h = max(0, p.y - (Number.isFinite(g) ? g : 0)) * 0.9,
      zoom = max(0.85, min(1.9, 0.4663 / tan((p.fov * PI) / 360))),
      Q = T.q,
      k = Q.scale * T.mem,
      R0 = RANGE.lod0 * k * Q.near,
      R1 = RANGE.lod1 * k,
      R2 = RANGE.lod2 * k,
      r = ceil((R2 * zoom) / TILE) + 1,
      cx = floor((p.x + HALF) / TILE),
      cz = floor((p.z + HALF) / TILE);
    const dist = (x, z, s) => hypot(max(x - p.x, 0, p.x - x - s), max(z - p.z, 0, p.z - z - s), h),
      seen = (x, z, s, y) => {
        b.min.set(x - 20, y - 60, z - 20);
        b.max.set(x + s + 20, y + 260, z + s + 20);
        return this.fr.intersectsBox(b);
      };
    for (let j = max(0, cz - r); j <= min(TILES - 1, cz + r); j++)
      for (let i = max(0, cx - r); i <= min(TILES - 1, cx + r); i++) {
        if (!T.present.has(j * TILES + i)) continue;
        const x = i * TILE - HALF,
          z = j * TILE - HALF,
          y = app.coarse?.at(x + 250, z + 250) ?? 0,
          vis = seen(x, z, TILE, y),
          d = dist(x, z, TILE) / (vis ? zoom : 1);
        if (d > (vis ? R2 : 260)) continue;
        if (d >= R1) {
          this.list.push([i, j, 2, -1, d / R2 + 0.5, d]);
          continue;
        }
        for (let q = 0; q < 4; q++) {
          const X = x + (q & 1) * CELL,
            Z = z + (q >> 1) * CELL,
            sv = vis && seen(X, Z, CELL, y),
            e = dist(X, Z, CELL) / (sv ? zoom : 1);
          if (e < R0) this.list.push([i, j, 0, q, e / R0 + (sv ? 0 : 0.6), e]);
          if (e >= R0 * 0.7) this.list.push([i, j, 1, q, e / R1 + (sv ? 0.3 : 1), e]);
        }
      }
    this.list.sort((a, c) => a[4] - c[4]);
    if (this.list.length > 420) this.list.length = 420;
  }
  /** Once per frame while the cells are wanted. */
  keep() {
    const T = this.app.tiles;
    for (const [i, j, lod, q, pr] of this.list) T.want(i, j, lod, q, GAP + pr);
  }
  /** Share of the chosen cells within r metres that are built and on the graphics card, 1 = all. */
  share(r = 1e9) {
    const T = this.app.tiles;
    let n = 0,
      ok = 0;
    for (const [i, j, lod, q, , d] of this.list) {
      if (d > r) continue;
      n++;
      const e = T.peek(i, j, lod, q);
      if (e && (e.state === 2 || e.failed)) ok++;
    }
    return n ? ok / n : 1;
  }
}
