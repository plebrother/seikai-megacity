// Is the rest of the city seen too early? node promo/veil.mjs [film.mjs] [name of the first piece in which it may be seen]
// Rays through every picture (4 a second) against terrain and buildings; counts those that end in the built-up city outside the west coast.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { makeCtx } from '../gen/lib/ctx.mjs';
const N = 4801,
  RES = 10,
  H = 24000,
  BIG = 800;
/** Surface of terrain and buildings on a grid of 10 m, coarse maxima over 80 m, and which cells belong to the city that has to stay hidden. */
export function world() {
  const ctx = makeCtx({}),
    T = ctx.readArr('terrain.f32'),
    S = Float32Array.from(T),
    F = ctx.readPack('buildings.skt').arrays.b_f32,
    D = ctx.readArr('district.u16'),
    Z = ctx.readArr('zones.u8'),
    hide = new Uint8Array(2400 * 2400),
    G = new Uint8Array(2400 * 2400);
  for (let i = 0; i < F.length; i += 9) {
    const x = F[i],
      y = F[i + 1],
      z = F[i + 2],
      a = F[i + 3],
      w = F[i + 4] / 2,
      d = F[i + 5] / 2,
      h = F[i + 6],
      c = Math.abs(Math.cos(a)),
      s = Math.abs(Math.sin(a)),
      rx = w * c + d * s,
      rz = w * s + d * c;
    G[
      Math.min(2399, Math.max(0, Math.floor((z + H) / 20))) * 2400 +
        Math.min(2399, Math.max(0, Math.floor((x + H) / 20)))
    ] = 1;
    for (let j = Math.ceil((z - rz + H) / RES); j <= Math.floor((z + rz + H) / RES); j++)
      for (let k = Math.ceil((x - rx + H) / RES); k <= Math.floor((x + rx + H) / RES); k++)
        if (j >= 0 && k >= 0 && j < N && k < N && S[j * N + k] < y + h) S[j * N + k] = y + h;
  }
  for (let j = 0; j < 2400; j++)
    for (let k = 0; k < 2400; k++) {
      const x = k * 20 - H + 10,
        z = j * 20 - H + 10;
      const west = x < -13350 && z > 5900 - 0.35 * Math.max(0, x + 17500);
      if (west || x < -22000) continue;
      let n = 0;
      for (let a = -2; a <= 2; a++)
        for (let b = -2; b <= 2; b++)
          n += G[Math.min(2399, Math.max(0, j + a)) * 2400 + Math.min(2399, Math.max(0, k + b))];
      if (n >= 5) hide[j * 2400 + k] = 1;
    }
  const m = Math.ceil(N / 8),
    C = new Float32Array(m * m).fill(-1e9);
  for (let j = 0; j < N; j++)
    for (let k = 0; k < N; k++) {
      const q = (j >> 3) * m + (k >> 3);
      if (S[j * N + k] > C[q]) C[q] = S[j * N + k];
    }
  let top = -1e9;
  for (const v of C) if (v > top) top = v;
  void D;
  void Z;
  /** First surface point on a ray, or null for sky and sea outside the map. */
  const hit = (x, y, z, dx, dy, dz, far = 60000) => {
    let t = y > top && dy < 0 ? (top - y) / dy : 2;
    for (let n = 0; n < 4000 && t < far; n++) {
      const X = x + dx * t,
        Y = y + dy * t,
        Q = z + dz * t;
      if (Y > top && dy >= 0) return null;
      if (Math.abs(X) > H || Math.abs(Q) > H) {
        if (Y < 0) return null;
        t += 100;
        continue;
      }
      const a = Math.min(m - 1, ((Q + H) / RES) >> 3),
        b = Math.min(m - 1, ((X + H) / RES) >> 3);
      if (Y > C[a * m + b]) {
        const l = Math.max(Math.abs(dx), Math.abs(dz), 1e-6),
          fx = ((X + H) / 80) % 1,
          fz = ((Q + H) / 80) % 1,
          tx = dx > 0 ? ((1 - fx) * 80) / dx : dx < 0 ? (fx * 80) / -dx : 1e9,
          tz = dz > 0 ? ((1 - fz) * 80) / dz : dz < 0 ? (fz * 80) / -dz : 1e9;
        void l;
        t += Math.max(0.5, Math.min(tx, tz) + 0.05);
        continue;
      }
      const s = S[Math.round((Q + H) / RES) * N + Math.round((X + H) / RES)];
      if (Y <= s) return [X, Q, t];
      t += 5;
    }
    return null;
  };
  return {
    hit,
    hidden: (x, z) =>
      hide[
        Math.min(2399, Math.max(0, Math.floor((z + H) / 20))) * 2400 +
          Math.min(2399, Math.max(0, Math.floor((x + H) / 20)))
      ] === 1,
  };
}
/** Share of the picture that shows the hidden city, and where in the picture (x 0..1, y 0..1) it is. */
export function share(W, c, nx = 80, ny = 45) {
  const r = Math.PI / 180,
    t = Math.tan((c.fov / 2) * r),
    a = c.yaw * r,
    p = c.pitch * r,
    f = [Math.sin(a) * Math.cos(p), Math.sin(p), -Math.cos(a) * Math.cos(p)],
    R = [Math.cos(a), 0, Math.sin(a)],
    U = [-Math.sin(a) * Math.sin(p), Math.cos(p), Math.cos(a) * Math.sin(p)];
  let n = 0,
    sx = 0,
    sy = 0,
    fx = 0,
    fz = 0;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const u = ((i + 0.5) / nx - 0.5) * 2 * t * (16 / 9),
        v = (0.5 - (j + 0.5) / ny) * 2 * t,
        d = [f[0] + R[0] * u + U[0] * v, f[1] + U[1] * v, f[2] + R[2] * u + U[2] * v],
        l = Math.hypot(...d),
        h = W.hit(c.x, c.y, c.z, d[0] / l, d[1] / l, d[2] / l);
      if (h && W.hidden(h[0], h[1])) {
        n++;
        sx += i / nx;
        sy += j / ny;
        fx += h[0];
        fz += h[1];
      }
    }
  return {
    share: n / (nx * ny),
    at: n ? [sx / n, sy / n] : null,
    place: n ? [Math.round(fx / n), Math.round(fz / n)] : null,
  };
}
if (process.argv[1]?.endsWith('veil.mjs')) {
  const [file = 'promo/film.mjs', until = 'reveal'] = process.argv.slice(2),
    W = world();
  if (file.endsWith('.json')) {
    for (const s of JSON.parse(fs.readFileSync(file, 'utf8'))) {
      const [x, y, z, yaw, pitch, fov] = s.cam,
        q = share(W, { x, y, z, yaw, pitch, fov });
      console.log(
        s.n,
        (q.share * 100).toFixed(2) + ' %',
        q.at?.map((v) => v.toFixed(2)).join(',') ?? '',
        q.place ?? '',
      );
    }
  } else {
    const { make } = await import(pathToFileURL(path.resolve(file)).href),
      f = make(),
      b = f.bake(4),
      end = f.mark[until] ?? f.t;
    let open = null,
      seen = 0;
    const say = () => {
      if (open)
        console.log(
          `${open.a.toFixed(2)}-${open.b.toFixed(2)} s ${open.name}: up to ${(open.m * 100).toFixed(1)} % of the picture, at ${open.at.map((v) => v.toFixed(2)).join(',')}, place ${open.place}`,
        );
      open = null;
    };
    for (let i = 0; i < b.n && i / 4 < end; i++) {
      const q = share(W, { x: b.x[i], y: b.y[i], z: b.z[i], yaw: b.yaw[i], pitch: b.pitch[i], fov: b.fov[i] }),
        t = i / 4;
      if (q.share > 0.0004) {
        seen++;
        if (!open) open = { a: t, m: 0 };
        open.b = t;
        if (q.share > open.m)
          Object.assign(open, {
            m: q.share,
            at: q.at,
            place: q.place,
            name: f.parts.filter((p) => p.t <= t).pop().name,
          });
      } else say();
    }
    say();
    console.log(`${seen} of ${Math.floor(Math.min(b.n / 4, end) * 4)} pictures show it`);
  }
}
