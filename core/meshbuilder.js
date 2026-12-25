// MeshBuilder: the only way geometry is produced for the city. Pure JS, runs in workers and node.
// Vertex: pos f32x3, nor i8x4, col u8x4 (sRGB), uv f32x2, mat u8x4 (id, p0, p1, seed). Index u32.
//
// Winding: front faces are counter-clockwise seen from outside (three.js default). Back faces are
// culled, so two coplanar faces looking in OPPOSITE directions never fight, two looking the same way do.
// Never emit a face that is hidden behind another part: use the `faces` option of box().
import { M } from './matids.js';
import { signUV, SIGN_KINDS } from './signatlas.js';
import { signedArea, triangulate } from './geo.js';

export class MeshBuilder {
  constructor(cap = 4096) {
    this.nv = 0;
    this.ni = 0;
    this._alloc(cap, cap * 2);
    this.m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]; // 3x4 row major
    this.stack = [];
    this.r = 255;
    this.g = 255;
    this.b = 255;
    this.a = 255;
    this.id = 0;
    this.p0 = 0;
    this.p1 = 0;
    this.seed = 0;
  }
  _alloc(v, i) {
    this.capV = v;
    this.capI = i;
    this.pos = new Float32Array(v * 3);
    this.nor = new Int8Array(v * 4);
    this.col = new Uint8Array(v * 4);
    this.uv = new Float32Array(v * 2);
    this.mat4 = new Uint8Array(v * 4);
    this.idx = new Uint32Array(i);
  }
  _growV(n) {
    if (this.nv + n <= this.capV) return;
    this.capV = Math.max(this.capV * 2, this.nv + n);
    const g = (o, k, T) => {
      const a = new T(this.capV * k);
      a.set(o.subarray(0, this.nv * k));
      return a;
    };
    this.pos = g(this.pos, 3, Float32Array);
    this.nor = g(this.nor, 4, Int8Array);
    this.col = g(this.col, 4, Uint8Array);
    this.uv = g(this.uv, 2, Float32Array);
    this.mat4 = g(this.mat4, 4, Uint8Array);
  }
  _growI(n) {
    if (this.ni + n <= this.capI) return;
    this.capI = Math.max(this.capI * 2, this.ni + n);
    const a = new Uint32Array(this.capI);
    a.set(this.idx.subarray(0, this.ni));
    this.idx = a;
  }
  reset() {
    this.nv = this.ni = 0;
    this.identity();
    return this;
  }
  get tris() {
    return this.ni / 3;
  }

  // --- state -----------------------------------------------------------------------------------
  /** colour as 0xrrggbb (sRGB) */
  color(hex, a = 255) {
    this.r = (hex >> 16) & 255;
    this.g = (hex >> 8) & 255;
    this.b = hex & 255;
    this.a = a;
    return this;
  }
  /** material id with optional parameters 0..255 */
  mat(id, p0 = 0, p1 = 0) {
    this.id = id;
    this.p0 = p0;
    this.p1 = p1;
    return this;
  }
  setSeed(s) {
    this.seed = s & 255;
    return this;
  }
  /** shorthand: colour + material */
  use(hex, id = M.PLAIN, p0 = 0, p1 = 0) {
    return this.color(hex).mat(id, p0, p1);
  }

  // --- transform -------------------------------------------------------------------------------
  identity() {
    this.m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
    return this;
  }
  push() {
    this.stack.push(this.m.slice());
    return this;
  }
  pop() {
    this.m = this.stack.pop();
    return this;
  }
  _mul(b) {
    const a = this.m,
      o = new Array(12);
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 4; c++)
        o[r * 4 + c] =
          a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0);
    this.m = o;
    return this;
  }
  translate(x, y, z) {
    return this._mul([1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z]);
  }
  /** yaw: rotates local +z towards world (sin a, cos a), same convention as building records */
  rotateY(a) {
    const c = Math.cos(a),
      s = Math.sin(a);
    return this._mul([c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0]);
  }
  rotateX(a) {
    const c = Math.cos(a),
      s = Math.sin(a);
    return this._mul([1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0]);
  }
  rotateZ(a) {
    const c = Math.cos(a),
      s = Math.sin(a);
    return this._mul([c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0]);
  }
  /** positive scale factors only (a mirror would flip the winding) */
  scale(x, y = x, z = x) {
    return this._mul([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0]);
  }

  // --- raw -------------------------------------------------------------------------------------
  /** Adds one vertex, returns its index. The normal is in local space. */
  v(x, y, z, nx, ny, nz, u = 0, w = 0) {
    if (this.nv + 1 > this.capV) this._growV(1);
    const m = this.m,
      i = this.nv++;
    this.pos[i * 3] = m[0] * x + m[1] * y + m[2] * z + m[3];
    this.pos[i * 3 + 1] = m[4] * x + m[5] * y + m[6] * z + m[7];
    this.pos[i * 3 + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
    const X = m[0] * nx + m[1] * ny + m[2] * nz,
      Y = m[4] * nx + m[5] * ny + m[6] * nz,
      Z = m[8] * nx + m[9] * ny + m[10] * nz;
    const l = 127 / (Math.hypot(X, Y, Z) || 1),
      k = i * 4;
    this.nor[k] = Math.round(X * l);
    this.nor[k + 1] = Math.round(Y * l);
    this.nor[k + 2] = Math.round(Z * l);
    this.nor[k + 3] = 0;
    this.col[k] = this.r;
    this.col[k + 1] = this.g;
    this.col[k + 2] = this.b;
    this.col[k + 3] = this.a;
    this.uv[i * 2] = u;
    this.uv[i * 2 + 1] = w;
    this.mat4[k] = this.id;
    this.mat4[k + 1] = this.p0;
    this.mat4[k + 2] = this.p1;
    this.mat4[k + 3] = this.seed;
    return i;
  }
  /** Adds an indexed triangle. */
  i3(a, b, c) {
    if (this.ni + 3 > this.capI) this._growI(3);
    this.idx[this.ni++] = a;
    this.idx[this.ni++] = b;
    this.idx[this.ni++] = c;
  }

  /** Flat triangle, points [x,y,z] counter-clockwise from outside. uvs optional [[u,v]x3]. */
  tri(a, b, c, uvs) {
    const n = nrm(a, b, c),
      U = uvs || planarUV([a, b, c], n);
    const i = this.v(a[0], a[1], a[2], n[0], n[1], n[2], U[0][0], U[0][1]);
    this.v(b[0], b[1], b[2], n[0], n[1], n[2], U[1][0], U[1][1]);
    this.v(c[0], c[1], c[2], n[0], n[1], n[2], U[2][0], U[2][1]);
    this.i3(i, i + 1, i + 2);
    return this;
  }
  /** Flat quad a,b,c,d counter-clockwise from outside. uvs optional; default is metres in the plane. */
  quad(a, b, c, d, uvs) {
    let n = nrm(a, b, c);
    if (!isFinite(n[0]) || (n[0] === 0 && n[1] === 0 && n[2] === 0)) n = nrm(a, c, d);
    const U = uvs || planarUV([a, b, c, d], n);
    const i = this.v(a[0], a[1], a[2], n[0], n[1], n[2], U[0][0], U[0][1]);
    this.v(b[0], b[1], b[2], n[0], n[1], n[2], U[1][0], U[1][1]);
    this.v(c[0], c[1], c[2], n[0], n[1], n[2], U[2][0], U[2][1]);
    this.v(d[0], d[1], d[2], n[0], n[1], n[2], U[3][0], U[3][1]);
    this.i3(i, i + 1, i + 2);
    this.i3(i, i + 2, i + 3);
    return this;
  }

  // --- boxes and walls -------------------------------------------------------------------------
  /**
   * Axis aligned box from min to max corner.
   * faces: string of faces to emit: x(-x) X(+x) y(bottom) Y(top) z(-z) Z(+z). Default omits the
   * bottom. Leave out every face that touches another solid.
   */
  box(x0, y0, z0, x1, y1, z1, faces = 'xXYzZ') {
    if (x1 < x0) [x0, x1] = [x1, x0];
    if (y1 < y0) [y0, y1] = [y1, y0];
    if (z1 < z0) [z0, z1] = [z1, z0];
    const w = x1 - x0,
      h = y1 - y0,
      d = z1 - z0;
    for (const f of faces)
      switch (f) {
        case 'Z':
          this.quad(
            [x0, y0, z1],
            [x1, y0, z1],
            [x1, y1, z1],
            [x0, y1, z1],
            [
              [0, y0],
              [w, y0],
              [w, y1],
              [0, y1],
            ],
          );
          break;
        case 'z':
          this.quad(
            [x1, y0, z0],
            [x0, y0, z0],
            [x0, y1, z0],
            [x1, y1, z0],
            [
              [0, y0],
              [w, y0],
              [w, y1],
              [0, y1],
            ],
          );
          break;
        case 'X':
          this.quad(
            [x1, y0, z1],
            [x1, y0, z0],
            [x1, y1, z0],
            [x1, y1, z1],
            [
              [0, y0],
              [d, y0],
              [d, y1],
              [0, y1],
            ],
          );
          break;
        case 'x':
          this.quad(
            [x0, y0, z0],
            [x0, y0, z1],
            [x0, y1, z1],
            [x0, y1, z0],
            [
              [0, y0],
              [d, y0],
              [d, y1],
              [0, y1],
            ],
          );
          break;
        case 'Y':
          this.quad(
            [x0, y1, z1],
            [x1, y1, z1],
            [x1, y1, z0],
            [x0, y1, z0],
            [
              [x0, z1],
              [x1, z1],
              [x1, z0],
              [x0, z0],
            ],
          );
          break;
        case 'y':
          this.quad(
            [x0, y0, z0],
            [x1, y0, z0],
            [x1, y0, z1],
            [x0, y0, z1],
            [
              [x0, z0],
              [x1, z0],
              [x1, z1],
              [x0, z1],
            ],
          );
          break;
      }
    return this;
  }
  /** Box by centre (x,z), base y and size. */
  cbox(cx, y0, cz, w, h, d, faces) {
    return this.box(cx - w / 2, y0, cz - d / 2, cx + w / 2, y0 + h, cz + d / 2, faces);
  }
  /**
   * Facade wall: vertical quad from (x0,z0) to (x1,z1), outside is on the RIGHT when walking from
   * 0 to 1 seen from above (front wall of a lot: x0 = -w/2 -> x1 = +w/2 at z = +d/2).
   * bay and floorH are wishes in metres; both are adjusted so whole windows fit exactly.
   * v0 lets you continue the floor count of a wall below (default 0 = wall starts a floor).
   */
  facade(x0, z0, x1, z1, y0, y1, matId, bay = 3.2, floorH = 3.2, hex, v0 = 0) {
    if (hex !== undefined) this.color(hex);
    const L = Math.hypot(x1 - x0, z1 - z0),
      H = y1 - y0;
    if (L < 0.05 || H < 0.05) return this;
    const nb = Math.max(1, Math.round(L / bay)),
      nf = Math.max(1, Math.round(H / floorH));
    const sid = this.id,
      s0 = this.p0,
      s1 = this.p1;
    this.mat(matId, Math.min(255, Math.round((L / nb) * 10)), Math.min(255, Math.round((H / nf) * 10)));
    this.quad(
      [x0, y0, z0],
      [x1, y0, z1],
      [x1, y1, z1],
      [x0, y1, z0],
      [
        [0, v0],
        [nb, v0],
        [nb, v0 + nf],
        [0, v0 + nf],
      ],
    );
    this.id = sid;
    this.p0 = s0;
    this.p1 = s1;
    return this;
  }
  /**
   * Four facade walls around a rectangle. mats: one material id or {f,b,l,r} (front +z, back, left -x,
   * right +x), use -1 to skip a side. Roof is not included.
   */
  facadeBox(x0, z0, x1, z1, y0, y1, mats, bay = 3.2, floorH = 3.2, hex, v0 = 0) {
    const g = (k) => (typeof mats === 'number' ? mats : (mats[k] ?? -1));
    if (g('f') >= 0) this.facade(x0, z1, x1, z1, y0, y1, g('f'), bay, floorH, hex, v0);
    if (g('r') >= 0) this.facade(x1, z1, x1, z0, y0, y1, g('r'), bay, floorH, hex, v0);
    if (g('b') >= 0) this.facade(x1, z0, x0, z0, y0, y1, g('b'), bay, floorH, hex, v0);
    if (g('l') >= 0) this.facade(x0, z0, x0, z1, y0, y1, g('l'), bay, floorH, hex, v0);
    return this;
  }
  /** Extruded polygon ([x,z] points, any winding). Options: top, bottom, sides (booleans), sideMat. */
  prism(
    poly,
    y0,
    y1,
    { top = true, bottom = false, sides = true, bay, floorH, sideMat, sideHex, topHex, topMat } = {},
  ) {
    const p = signedArea(poly) < 0 ? poly.slice().reverse() : poly,
      n = p.length; // positive = clockwise from above
    const s = [this.r, this.g, this.b, this.a, this.id, this.p0, this.p1];
    if (sides) {
      if (sideHex !== undefined) this.color(sideHex);
      let acc = 0;
      for (let i = 0; i < n; i++) {
        const a = p[(i + 1) % n],
          b = p[i],
          L = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (L < 1e-4) continue;
        if (sideMat !== undefined && sideMat >= 40) this.facade(a[0], a[1], b[0], b[1], y0, y1, sideMat, bay, floorH);
        else {
          if (sideMat !== undefined) this.mat(sideMat);
          this.quad(
            [a[0], y0, a[1]],
            [b[0], y0, b[1]],
            [b[0], y1, b[1]],
            [a[0], y1, a[1]],
            [
              [acc, y0],
              [acc + L, y0],
              [acc + L, y1],
              [acc, y1],
            ],
          );
        }
        acc += L;
      }
    }
    [this.r, this.g, this.b, this.a, this.id, this.p0, this.p1] = s;
    if (top || bottom) {
      if (topHex !== undefined) this.color(topHex);
      if (topMat !== undefined) this.mat(topMat);
      if (top) this.poly(p, y1, true);
      if (bottom) this.poly(p, y0, false);
      [this.r, this.g, this.b, this.a, this.id, this.p0, this.p1] = s;
    }
    return this;
  }
  /** Horizontal polygon at height y (number, or function (x,z)->y). up=false makes it face down. */
  poly(p, y, up = true) {
    const T = triangulate(p),
      base = this.nv,
      f = typeof y === 'function' ? y : () => y;
    for (const q of p) this.v(q[0], f(q[0], q[1]), q[1], 0, up ? 1 : -1, 0, q[0], q[1]);
    const pos = signedArea(p) > 0;
    for (const [a, b, c] of T) {
      const flip = pos === up;
      this.i3(base + a, base + (flip ? c : b), base + (flip ? b : c));
    }
    return this;
  }

  // --- round things ----------------------------------------------------------------------------
  /** Cylinder / cone frustum, base centre (cx,y0,cz). cap: top cap. Smooth normals. */
  cyl(cx, y0, cz, r0, h, seg = 12, { r1 = r0, cap = true, capBottom = false, a0 = 0, a1 = Math.PI * 2, matUV } = {}) {
    const full = Math.abs(a1 - a0 - Math.PI * 2) < 1e-6,
      slope = (r0 - r1) / (h || 1),
      base = this.nv;
    const per = Math.max(r0, r1) * (a1 - a0);
    for (let i = 0; i <= seg; i++) {
      const a = a0 + ((a1 - a0) * i) / seg,
        c = Math.cos(a),
        s = Math.sin(a);
      const u = matUV ? (matUV[0] * i) / seg : (per * i) / seg;
      this.v(cx + c * r0, y0, cz - s * r0, c, slope, -s, u, matUV ? 0 : y0);
      this.v(cx + c * r1, y0 + h, cz - s * r1, c, slope, -s, u, matUV ? matUV[1] : y0 + h);
    }
    for (let i = 0; i < seg; i++) {
      const k = base + i * 2;
      if (r0 > 1e-4) this.i3(k, k + 2, k + 1);
      if (r1 > 1e-4) this.i3(k + 1, k + 2, k + 3);
    }
    const ring = (y, r, up) => {
      const b = this.nv;
      this.v(cx, y, cz, 0, up ? 1 : -1, 0, cx, cz);
      for (let i = 0; i <= seg; i++) {
        const a = a0 + ((a1 - a0) * i) / seg;
        this.v(
          cx + Math.cos(a) * r,
          y,
          cz - Math.sin(a) * r,
          0,
          up ? 1 : -1,
          0,
          cx + Math.cos(a) * r,
          cz - Math.sin(a) * r,
        );
      }
      for (let i = 0; i < seg; i++) up ? this.i3(b, b + 1 + i, b + 2 + i) : this.i3(b, b + 2 + i, b + 1 + i);
    };
    if (cap && r1 > 1e-4) ring(y0 + h, r1, true);
    if (capBottom && r0 > 1e-4) ring(y0, r0, false);
    void full;
    return this;
  }
  /** UV sphere or dome (half=true keeps the upper half). */
  sphere(cx, cy, cz, r, seg = 12, rings = 8, { half = false, sy = 1 } = {}) {
    const base = this.nv,
      v0 = half ? 0 : -Math.PI / 2;
    for (let j = 0; j <= rings; j++) {
      const v = v0 + ((Math.PI / 2 - v0) * j) / rings,
        cv = Math.cos(v),
        sv = Math.sin(v);
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2,
          c = Math.cos(a) * cv,
          s = -Math.sin(a) * cv;
        this.v(cx + c * r, cy + sv * r * sy, cz + s * r, c, sv / sy, s, a * r, v * r);
      }
    }
    for (let j = 0; j < rings; j++)
      for (let i = 0; i < seg; i++) {
        const k = base + j * (seg + 1) + i,
          l = k + seg + 1;
        if (j > 0 || half) this.i3(k, k + 1, l);
        if (j < rings - 1) this.i3(k + 1, l + 1, l);
        else if (half && j === 0 && rings === 1) this.i3(k, k + 1, l);
      }
    return this;
  }
  /** Square beam between two points, width w (horizontal), height h. ends: emit end caps. */
  beam(a, b, w, h = w, ends = true) {
    let dx = b[0] - a[0],
      dy = b[1] - a[1],
      dz = b[2] - a[2];
    const L = Math.hypot(dx, dy, dz);
    if (L < 1e-5) return this;
    dx /= L;
    dy /= L;
    dz /= L;
    let sx = -dz,
      sz = dx,
      sl = Math.hypot(sx, sz);
    if (sl < 1e-4) {
      sx = 1;
      sz = 0;
      sl = 1;
    }
    sx /= sl;
    sz /= sl; // side (right of heading)
    const ux = -sz * dy,
      uy = sz * dx - sx * dz,
      uz = sx * dy; // up = side x dir
    const P = (p, s, u) => [
      p[0] + (sx * s * w) / 2 + (ux * u * h) / 2,
      p[1] + (uy * u * h) / 2,
      p[2] + (sz * s * w) / 2 + (uz * u * h) / 2,
    ];
    const A = [P(a, -1, -1), P(a, 1, -1), P(a, 1, 1), P(a, -1, 1)],
      B = [P(b, -1, -1), P(b, 1, -1), P(b, 1, 1), P(b, -1, 1)];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4,
        t = i % 2 ? h : w;
      this.quad(A[j], A[i], B[i], B[j], [
        [0, t],
        [0, 0],
        [L, 0],
        [L, t],
      ]);
    }
    if (ends) {
      this.quad(A[0], A[1], A[2], A[3]);
      this.quad(B[3], B[2], B[1], B[0]);
    }
    return this;
  }
  /** Round pipe through points [x,y,z]. */
  tube(pts, r, seg = 6) {
    const n = pts.length,
      base = this.nv;
    let px = null,
      acc = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)],
        b = pts[Math.min(n - 1, i + 1)];
      const t = norm3([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
      if (!px) px = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      let s = norm3(cross(t, px));
      if (!isFinite(s[0])) s = [1, 0, 0];
      const u = cross(s, t);
      px = u;
      if (i) acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
      for (let k = 0; k <= seg; k++) {
        const q = (k / seg) * Math.PI * 2,
          c = Math.cos(q),
          d = Math.sin(q),
          nx = s[0] * c + u[0] * d,
          ny = s[1] * c + u[1] * d,
          nz = s[2] * c + u[2] * d;
        this.v(pts[i][0] + nx * r, pts[i][1] + ny * r, pts[i][2] + nz * r, nx, ny, nz, acc, q * r);
      }
    }
    for (let i = 0; i < n - 1; i++)
      for (let k = 0; k < seg; k++) {
        const a = base + i * (seg + 1) + k,
          b = a + seg + 1;
        this.i3(a, b, a + 1);
        this.i3(a + 1, b, b + 1);
      }
    return this;
  }

  // --- roofs -----------------------------------------------------------------------------------
  /** Gable roof over a rectangle. axis 'x' or 'z' = ridge direction. over = eave overhang, th = slab thickness.
   *  Also emits the triangular gable walls (material gableMat/gableHex). */
  gable(
    x0,
    z0,
    x1,
    z1,
    y0,
    rise,
    { axis = 'x', over = 0.4, verge = [over, over], th = 0.18, gableHex, gableMat = M.PLASTER } = {},
  ) {
    const s = [this.r, this.g, this.b, this.a, this.id, this.p0, this.p1];
    const X = axis === 'x',
      a0 = X ? x0 : z0,
      a1 = X ? x1 : z1,
      b0 = X ? z0 : x0,
      b1 = X ? z1 : x1,
      bm = (b0 + b1) / 2,
      half = (b1 - b0) / 2;
    const k = rise / half,
      P = (a, b, y) => (X ? [a, y, b] : [b, y, a]);
    const yE = y0 - over * k,
      A0 = a0 - verge[0],
      A1 = a1 + verge[1],
      B0 = b0 - over,
      B1 = b1 + over,
      yR = y0 + rise,
      sl = Math.hypot(half + over, rise + over * k),
      L = A1 - A0;
    const Q = (a, b, c, d, uv) => (X ? this.quad(a, b, c, d, uv) : this.quad(b, a, d, c, [uv[1], uv[0], uv[3], uv[2]]));
    const uv = [
      [0, 0],
      [L, 0],
      [L, sl],
      [0, sl],
    ];
    // top slopes
    Q(P(A0, B1, yE + th), P(A1, B1, yE + th), P(A1, bm, yR + th), P(A0, bm, yR + th), uv);
    Q(P(A1, B0, yE + th), P(A0, B0, yE + th), P(A0, bm, yR + th), P(A1, bm, yR + th), uv);
    // eave fascia
    Q(P(A0, B1, yE), P(A1, B1, yE), P(A1, B1, yE + th), P(A0, B1, yE + th), [
      [0, 0],
      [L, 0],
      [L, th],
      [0, th],
    ]);
    Q(P(A1, B0, yE), P(A0, B0, yE), P(A0, B0, yE + th), P(A1, B0, yE + th), [
      [0, 0],
      [L, 0],
      [L, th],
      [0, th],
    ]);
    // soffits (visible from the street)
    if (over > 0) {
      Q(P(A1, B1, yE), P(A0, B1, yE), P(A0, b1, y0), P(A1, b1, y0), [
        [0, 0],
        [L, 0],
        [L, over],
        [0, over],
      ]);
      Q(P(A0, B0, yE), P(A1, B0, yE), P(A1, b0, y0), P(A0, b0, y0), [
        [0, 0],
        [L, 0],
        [L, over],
        [0, over],
      ]);
      const uo = [
        [0, 0],
        [over, 0],
        [over, sl],
        [0, sl],
      ]; // underside of the overhang at both gable ends
      for (const [p, q] of [
        [a1, A1],
        [A0, a0],
      ]) {
        Q(P(q, b1, y0), P(p, b1, y0), P(p, bm, yR), P(q, bm, yR), uo);
        Q(P(p, b0, y0), P(q, b0, y0), P(q, bm, yR), P(p, bm, yR), uo);
      }
    }
    // verge (gable end) slab edges
    for (const e of [0, 1]) {
      const A = e ? A1 : A0;
      const q = (b, y) => P(A, b, y);
      const f = (p, r, t, u) => {
        if (e === (X ? 1 : 0)) this.quad(p, r, t, u);
        else this.quad(r, p, u, t);
      };
      f(q(B1, yE), q(bm, yR), q(bm, yR + th), q(B1, yE + th));
      f(q(bm, yR), q(B0, yE), q(B0, yE + th), q(bm, yR + th));
    }
    // gable triangles
    if (gableHex !== undefined) this.color(gableHex);
    this.mat(gableMat);
    const t1 = [P(a1, b1, y0), P(a1, b0, y0), P(a1, bm, yR)],
      t0 = [P(a0, b0, y0), P(a0, b1, y0), P(a0, bm, yR)];
    if (X) {
      this.tri(...t1);
      this.tri(...t0);
    } else {
      this.tri(t1[1], t1[0], t1[2]);
      this.tri(t0[1], t0[0], t0[2]);
    }
    [this.r, this.g, this.b, this.a, this.id, this.p0, this.p1] = s;
    return this;
  }
  /** Hip roof over a rectangle (pyramid when square). */
  hip(x0, z0, x1, z1, y0, rise, { over = 0.4, th = 0.18 } = {}) {
    const w = x1 - x0,
      d = z1 - z0,
      h = Math.min(w, d) / 2,
      k = rise / h;
    const X0 = x0 - over,
      X1 = x1 + over,
      Z0 = z0 - over,
      Z1 = z1 + over,
      yE = y0 - over * k + th,
      yR = y0 + rise + th,
      cx = (x0 + x1) / 2,
      cz = (z0 + z1) / 2;
    const r0 = w >= d ? [x0 + h, yR, cz] : [cx, yR, z0 + h],
      r1 = w >= d ? [x1 - h, yR, cz] : [cx, yR, z1 - h];
    const a = [X0, yE, Z1],
      b = [X1, yE, Z1],
      c = [X1, yE, Z0],
      e = [X0, yE, Z0];
    if (w >= d) {
      this._roofPoly([a, b, r1, r0]);
      this._roofPoly([b, c, r1]);
      this._roofPoly([c, e, r0, r1]);
      this._roofPoly([e, a, r0]);
    } else {
      this._roofPoly([a, b, r1]);
      this._roofPoly([b, c, r0, r1]);
      this._roofPoly([c, e, r0]);
      this._roofPoly([e, a, r1, r0]);
    }
    this.box(X0, yE - th, Z0, X1, yE, Z1, 'xXzZ');
    if (over > 0) {
      // soffit ring, facing down
      const y = yE - th;
      const f = (q) => this.quad(...q);
      f([
        [X0, y, z1],
        [X1, y, z1],
        [X1, y, Z1],
        [X0, y, Z1],
      ]);
      f([
        [X0, y, Z0],
        [X1, y, Z0],
        [X1, y, z0],
        [X0, y, z0],
      ]);
      f([
        [X0, y, z0],
        [x0, y, z0],
        [x0, y, z1],
        [X0, y, z1],
      ]);
      f([
        [x1, y, z0],
        [X1, y, z0],
        [X1, y, z1],
        [x1, y, z1],
      ]);
    }
    return this;
  }
  _roofPoly(p) {
    // uv: u along the eave, v up the slope, in metres
    const n = nrm(p[0], p[1], p[2]),
      e = norm3([p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]]),
      s = cross(n, e);
    const U = p.map((q) => {
      const d = [q[0] - p[0][0], q[1] - p[0][1], q[2] - p[0][2]];
      return [d[0] * e[0] + d[1] * e[1] + d[2] * e[2], d[0] * s[0] + d[1] * s[1] + d[2] * s[2]];
    });
    if (p.length === 3) this.tri(p[0], p[1], p[2], U);
    else this.quad(p[0], p[1], p[2], p[3], U);
  }
  /** Flat roof with parapet inside the rectangle: roof slab at y, parapet of height ph and thickness t. */
  flatRoof(
    x0,
    z0,
    x1,
    z1,
    y,
    { ph = 0.9, t = 0.25, roofHex = 0xb9c2c6, roofMat = M.ROOF_FLAT, wallHex, wallMat = M.CONCRETE } = {},
  ) {
    const s = [this.r, this.g, this.b, this.a, this.id, this.p0, this.p1];
    this.use(roofHex, roofMat).quad(
      [x0 + t, y, z1 - t],
      [x1 - t, y, z1 - t],
      [x1 - t, y, z0 + t],
      [x0 + t, y, z0 + t],
      [
        [x0, z1],
        [x1, z1],
        [x1, z0],
        [x0, z0],
      ],
    );
    [this.r, this.g, this.b, this.a] = s;
    if (wallHex !== undefined) this.color(wallHex);
    this.mat(wallMat);
    const Y = y + ph;
    // outer faces
    this.quad([x0, y, z1], [x1, y, z1], [x1, Y, z1], [x0, Y, z1]);
    this.quad([x1, y, z1], [x1, y, z0], [x1, Y, z0], [x1, Y, z1]);
    this.quad([x1, y, z0], [x0, y, z0], [x0, Y, z0], [x1, Y, z0]);
    this.quad([x0, y, z0], [x0, y, z1], [x0, Y, z1], [x0, Y, z0]);
    // inner faces
    const a = x0 + t,
      b = x1 - t,
      c = z0 + t,
      d = z1 - t;
    this.quad([b, y, d], [a, y, d], [a, Y, d], [b, Y, d]);
    this.quad([b, y, c], [b, y, d], [b, Y, d], [b, Y, c]);
    this.quad([a, y, c], [b, y, c], [b, Y, c], [a, Y, c]);
    this.quad([a, y, d], [a, y, c], [a, Y, c], [a, Y, d]);
    // coping
    this.quad([x0, Y, z1], [x1, Y, z1], [b, Y, d], [a, Y, d]);
    this.quad([x1, Y, z1], [x1, Y, z0], [b, Y, c], [b, Y, d]);
    this.quad([x1, Y, z0], [x0, Y, z0], [a, Y, c], [b, Y, c]);
    this.quad([x0, Y, z0], [x0, Y, z1], [a, Y, d], [a, Y, c]);
    [this.r, this.g, this.b, this.a, this.id, this.p0, this.p1] = s;
    return this;
  }

  // --- signs -----------------------------------------------------------------------------------
  /** Shop sign from the atlas on a vertical rectangle centred at (cx,cy,cz), facing yaw (0 = +z).
   *  kind 'h' (4:1), 'v' (1:4) or 's' (1:1). Only the front is emitted: keep it >= 0.02 off the wall. */
  sign(kind, slot, cx, cy, cz, w, h = w / SIGN_KINDS[kind].aspect, yaw = 0) {
    const [u0, v0, u1, v1] = signUV(kind, slot),
      s = [this.r, this.g, this.b, this.a, this.id, this.p0, this.p1];
    this.push().translate(cx, cy, cz).rotateY(yaw).use(0xffffff, M.SIGN);
    this.quad(
      [-w / 2, -h / 2, 0],
      [w / 2, -h / 2, 0],
      [w / 2, h / 2, 0],
      [-w / 2, h / 2, 0],
      [
        [u0, v1],
        [u1, v1],
        [u1, v0],
        [u0, v0],
      ],
    );
    this.pop();
    [this.r, this.g, this.b, this.a, this.id, this.p0, this.p1] = s;
    return this;
  }
  /** Sign box standing off a wall (blade sign): two printed faces and a rim. Thickness along local x. */
  bladeSign(kind, slot, cx, cy, cz, w, h = w / SIGN_KINDS[kind].aspect, th = 0.25, rim = 0xf2f4f6) {
    const s = [this.r, this.g, this.b, this.a, this.id, this.p0, this.p1];
    this.use(rim, M.PLAIN).box(cx - th / 2, cy - h / 2, cz - w / 2, cx + th / 2, cy + h / 2, cz + w / 2, 'yYzZ');
    this.sign(kind, slot, cx + th / 2, cy, cz, w, h, Math.PI / 2);
    this.sign(kind, slot, cx - th / 2, cy, cz, w, h, -Math.PI / 2);
    [this.r, this.g, this.b, this.a, this.id, this.p0, this.p1] = s;
    return this;
  }

  // --- output ----------------------------------------------------------------------------------
  /** Appends another builder's mesh through the current transform. */
  append(o) {
    this._growV(o.nv);
    this._growI(o.ni);
    const b = this.nv,
      keep = [this.r, this.g, this.b, this.a, this.id, this.p0, this.p1, this.seed];
    for (let i = 0; i < o.nv; i++) {
      const k = i * 4;
      this.r = o.col[k];
      this.g = o.col[k + 1];
      this.b = o.col[k + 2];
      this.a = o.col[k + 3];
      this.id = o.mat4[k];
      this.p0 = o.mat4[k + 1];
      this.p1 = o.mat4[k + 2];
      this.seed = o.mat4[k + 3];
      this.v(
        o.pos[i * 3],
        o.pos[i * 3 + 1],
        o.pos[i * 3 + 2],
        o.nor[k],
        o.nor[k + 1],
        o.nor[k + 2],
        o.uv[i * 2],
        o.uv[i * 2 + 1],
      );
    }
    for (let i = 0; i < o.ni; i++) this.idx[this.ni++] = b + o.idx[i];
    [this.r, this.g, this.b, this.a, this.id, this.p0, this.p1, this.seed] = keep;
    return this;
  }
  /** Compact copies ready for transfer. Null when empty. */
  finish() {
    if (!this.ni) return null;
    const n = this.nv,
      p = this.pos;
    let x0 = 1e9,
      y0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      y1 = -1e9,
      z1 = -1e9;
    for (let i = 0; i < n * 3; i += 3) {
      const x = p[i],
        y = p[i + 1],
        z = p[i + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    return {
      pos: p.slice(0, n * 3),
      nor: this.nor.slice(0, n * 4),
      col: this.col.slice(0, n * 4),
      uv: this.uv.slice(0, n * 2),
      mat: this.mat4.slice(0, n * 4),
      idx: n < 65536 ? Uint16Array.from(this.idx.subarray(0, this.ni)) : this.idx.slice(0, this.ni),
      box: [x0, y0, z0, x1, y1, z1],
    };
  }
}

function nrm(a, b, c) {
  const x1 = b[0] - a[0],
    y1 = b[1] - a[1],
    z1 = b[2] - a[2],
    x2 = c[0] - a[0],
    y2 = c[1] - a[1],
    z2 = c[2] - a[2];
  const x = y1 * z2 - z1 * y2,
    y = z1 * x2 - x1 * z2,
    z = x1 * y2 - y1 * x2,
    l = Math.hypot(x, y, z);
  return l > 0 ? [x / l, y / l, z / l] : [0, 0, 0];
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm3 = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
};
function planarUV(p, n) {
  // metres in the plane; walls get v = height
  if (Math.abs(n[1]) > 0.7) return p.map((q) => [q[0], q[2]]);
  const l = Math.hypot(n[0], n[2]) || 1,
    tx = n[2] / l,
    tz = -n[0] / l;
  return p.map((q) => [q[0] * tx + q[2] * tz, q[1]]);
}
