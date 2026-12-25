// Search for faces in one plane on the graphics card (WebGPU). Loaded by gpulint.mjs in a headless browser; same method as coplanar() in core/lint.js, but a little more generous:
// it returns candidates (pairs of triangle numbers), checkPairs() in core/lint.js decides about them with full precision.
const WGSL = /* wgsl */ `
struct P { nt: u32, mask: u32, start: u32, maxE: u32, cap: u32, minArea: f32, gap: f32, parts: u32 };
struct T { n: vec3f, w: f32, lo: vec3f, id: u32, hi: vec3f, size: u32 };
@group(0) @binding(0) var<uniform> C: P;
@group(0) @binding(1) var<storage, read> pos: array<f32>; // nine numbers per triangle
@group(0) @binding(2) var<storage, read> ids: array<u32>;
@group(0) @binding(3) var<storage, read> first: array<u32>; // first triangle of every mesh of the job
@group(0) @binding(4) var<storage, read_write> tri: array<T>;
@group(0) @binding(5) var<storage, read_write> head: array<atomic<u32>>;
@group(0) @binding(6) var<storage, read_write> ent: array<vec2u>;
@group(0) @binding(7) var<storage, read_write> cnt: array<atomic<u32>, 4>;
@group(0) @binding(8) var<storage, read_write> res: array<vec2u>;
const CELL = array<f32, 3>(2.0, 16.0, 128.0);
fn at(i: u32) -> vec3f { return vec3f(pos[i * 3u], pos[i * 3u + 1u], pos[i * 3u + 2u]); } // corner i % 3 of triangle i / 3
fn mixed(d: vec3i, x: i32, y: i32, o: i32, L: u32, w: u32) -> u32 { var h = (w * 0x9e3779b9u) ^ (u32((d.x + 32) * 4096 + (d.y + 32) * 64 + d.z + 32) * 0x9e3779b1u); h ^= u32(x) * 0x85ebca6bu; h ^= u32(y) * 0xc2b2ae35u; h ^= (u32(o) * 4u + L) * 0x27d4eb2fu; h ^= h >> 15u; h *= 0x2c1b3c6du; return (h ^ (h >> 13u)) & C.mask; }
fn axisOf(d: vec3i) -> u32 { let a = abs(d); if (a.x > a.y) { return select(2u, 0u, a.x > a.z); } return select(2u, 1u, a.y > a.z); }
fn step(v: vec3f) -> vec3i { return vec3i(floor(v * 20.0 + 0.5)); }
@compute @workgroup_size(64) fn plane(@builtin(global_invocation_id) g: vec3u) {
  let t = g.x + C.start; if (t >= C.nt) { return; } let a = at(t * 3u); let b = at(t * 3u + 1u); let c = at(t * 3u + 2u); let q = cross(b - a, c - a); let l = length(q); var o: T; o.size = 9u; var part = 0u; while (part + 1u < C.parts && first[part + 1u] <= t) { part++; }
  if (l >= 1.99 * C.minArea) { o.n = q / l; o.w = dot(o.n, a); o.lo = min(a, min(b, c)); o.hi = max(a, max(b, c)); o.id = ids[t]; let e = o.hi - o.lo; let s = max(e.x, max(e.y, e.z)); o.size = select(select(2u, 1u, s < 48.0), 0u, s < 6.0) | (part << 8u); } tri[t] = o;
}
@compute @workgroup_size(64) fn insert(@builtin(global_invocation_id) g: vec3u) {
  let t = g.x + C.start; if (t >= C.nt) { return; } let q = tri[t]; if (q.size == 9u) { return; } let size = q.size & 255u; let part = q.size >> 8u; let c = CELL[size]; let o = i32(floor(q.w * 4.0 + 0.5)); let a = step(q.n - 0.0045); let b = step(q.n + 0.0045);
  for (var i = a.x; i <= b.x; i++) { for (var j = a.y; j <= b.y; j++) { for (var k = a.z; k <= b.z; k++) { let d = vec3i(i, j, k); let ax = axisOf(d); let u = (ax + 1u) % 3u; let v = (ax + 2u) % 3u; let x1 = i32(floor(q.hi[u] / c)); let y0 = i32(floor(q.lo[v] / c)); let y1 = i32(floor(q.hi[v] / c));
    for (var x = i32(floor(q.lo[u] / c)); x <= x1; x++) { for (var y = y0; y <= y1; y++) { let e = atomicAdd(&cnt[0], 1u); if (e < C.maxE) { ent[e] = vec2u(t, atomicExchange(&head[mixed(d, x, y, o, size, part)], e + 1u)); } } } } } }
}
/** Common area of two triangles seen along one axis, and its middle; all relative to the point m. */
fn common_(t: u32, s: u32, u: u32, v: u32, m: vec2f) -> vec3f {
  var q: array<vec2f, 10>; var r: array<vec2f, 10>; var S: array<vec2f, 3>; for (var k = 0u; k < 3u; k++) { let a = at(t * 3u + k); q[k] = vec2f(a[u], a[v]) - m; let b = at(s * 3u + k); S[k] = vec2f(b[u], b[v]) - m; }
  let e1 = S[1] - S[0]; let e2 = S[2] - S[0]; if (e1.x * e2.y - e1.y * e2.x < 0.0) { let h = S[1]; S[1] = S[2]; S[2] = h; } var n = 3u;
  for (var i = 0u; i < 3u && n > 2u; i++) { let p = S[i]; let f = S[(i + 1u) % 3u] - p; let N = vec2f(-f.y, f.x); var k = 0u;
    for (var j = 0u; j < n; j++) { let c = q[j]; let d = q[(j + 1u) % n]; let dc = dot(c - p, N); let dd = dot(d - p, N); if (dc >= 0.0) { r[k] = c; k++; } if ((dc >= 0.0) != (dd >= 0.0)) { r[k] = c + (d - c) * (dc / (dc - dd)); k++; } } q = r; n = k; }
  if (n < 3u) { return vec3f(0.0); } var A = 0.0; var z = vec2f(0.0); for (var j = 0u; j < n; j++) { z += q[j]; } for (var j = 1u; j + 1u < n; j++) { let a = q[j] - q[0]; let b = q[j + 1u] - q[0]; A += a.x * b.y - a.y * b.x; } return vec3f(abs(A) * 0.5, z / f32(n));
}
@compute @workgroup_size(64) fn search(@builtin(global_invocation_id) g: vec3u) {
  let t = g.x + C.start; if (t >= C.nt) { return; } let q = tri[t]; if (q.size == 9u) { return; } let size = q.size & 255u; let part = q.size >> 8u; let oa = i32(floor(q.w * 4.0 + 0.22)); let ob = i32(floor(q.w * 4.0 + 0.78)); let a = step(q.n - 0.0045); let b = step(q.n + 0.0045); let p0 = at(t * 3u);
  for (var i = a.x; i <= b.x; i++) { for (var j = a.y; j <= b.y; j++) { for (var k = a.z; k <= b.z; k++) { let d = vec3i(i, j, k); let ax = axisOf(d); let u = (ax + 1u) % 3u; let v = (ax + 2u) % 3u; let m = vec2f(p0[u], p0[v]);
    for (var L = size; L < 3u; L++) { let c = CELL[L]; let x0 = i32(floor(q.lo[u] / c)); let x1 = i32(floor(q.hi[u] / c)); let y0 = i32(floor(q.lo[v] / c)); let y1 = i32(floor(q.hi[v] / c));
      for (var x = x0; x <= x1; x++) { for (var y = y0; y <= y1; y++) { for (var o = oa; o <= ob; o++) { var e = atomicLoad(&head[mixed(d, x, y, o, L, part)]);
        while (e != 0u) { let E = ent[e - 1u]; e = E.y; let s = E.x; if (s == t) { continue; } let z = tri[s]; if (z.id == q.id || (z.size >> 8u) != part || z.size < q.size || (z.size == q.size && s < t)) { continue; } if (abs(q.w - z.w) > C.gap + 0.065) { continue; }
          if (z.lo[u] >= q.hi[u] || z.hi[u] <= q.lo[u] || z.lo[v] >= q.hi[v] || z.hi[v] <= q.lo[v]) { continue; } if (dot(q.n, z.n) < 0.99948) { continue; }
          // only once: in the cell where the common part of the two boxes begins
          if (i32(floor(max(z.lo[u], q.lo[u]) / c)) != x || i32(floor(max(z.lo[v], q.lo[v]) / c)) != y) { continue; }
          let O = common_(t, s, u, v, m); if (O.x / abs(q.n[ax]) < 0.97 * C.minArea) { continue; } let s0 = at(s * 3u); let ds = O.yz + m - vec2f(s0[u], s0[v]);
          let wt = p0[ax] - (q.n[u] * O.y + q.n[v] * O.z) / q.n[ax]; let ws = s0[ax] - (z.n[u] * ds.x + z.n[v] * ds.y) / z.n[ax]; if (abs(wt - ws) * abs(q.n[ax]) > C.gap + 0.001) { continue; }
          let at_ = atomicAdd(&cnt[1], 1u); if (at_ < C.cap) { res[at_] = vec2u(t, s); } } } } } } } } }
}`;
const need = (b, n, usage, dev) => {
  if (b.buf && b.size >= n) return b.buf;
  b.buf?.destroy();
  b.size = Math.ceil((n * 1.25) / 256) * 256;
  b.buf = dev.createBuffer({ size: b.size, usage });
  return b.buf;
};
const TIMES = (window.TIMES = {});
export async function start() {
  const ad = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }),
    big = Math.min(ad.limits.maxStorageBufferBindingSize, ad.limits.maxBufferSize),
    dev = await ad.requestDevice({
      requiredLimits: {
        maxStorageBufferBindingSize: big,
        maxBufferSize: ad.limits.maxBufferSize,
        maxStorageBuffersPerShaderStage: 8,
      },
    }),
    mod = dev.createShaderModule({ code: WGSL }),
    info = await mod.getCompilationInfo();
  const bad = info.messages.filter((m) => m.type === 'error');
  if (bad.length) throw new Error(bad.map((m) => `${m.lineNum}: ${m.message}`).join(' | '));
  dev.lost.then((l) => {
    window.LOST = l.message || 'lost';
  });
  const U = GPUBufferUsage,
    layout = dev.createBindGroupLayout({
      entries: [0, 1, 2, 3, 4, 5, 6, 7, 8].map((binding) => ({
        binding,
        visibility: GPUShaderStage.COMPUTE,
        buffer: {
          type: binding === 0 ? 'uniform' : binding < 4 ? 'read-only-storage' : 'storage',
          hasDynamicOffset: binding === 0,
        },
      })),
    }),
    pl = dev.createPipelineLayout({ bindGroupLayouts: [layout] }),
    pipe = {};
  for (const k of ['plane', 'insert', 'search'])
    pipe[k] = await dev.createComputePipelineAsync({ layout: pl, compute: { module: mod, entryPoint: k } });
  const STEP = 65536,
    CAP = 1 << 18,
    NEAR = 4096;
  window.DONE = 0;
  const wait = [],
    asked = [];
  let over = 0;
  const FETCH = 2; // jobs that are on their way or wait here while the card works
  const get = async () => {
    for (;;) {
      window.ASK = (window.ASK || 0) + 1;
      const r = await fetch('/job?' + window.ASK, { method: 'POST', cache: 'no-store' });
      /* never twice the same request: the cache of the browser would send one of them again */ window.GOT =
        (window.GOT || 0) + 1;
      if (r.status === 204) {
        if (++over === FETCH) for (const f of asked.splice(0)) f(null);
        return;
      }
      let t = performance.now();
      const ab = await r.arrayBuffer();
      lap('receive', t);
      TIMES.MB = (TIMES.MB || 0) + ab.byteLength / 1e6;
      if (asked.length) asked.shift()(ab);
      else await new Promise((ok) => wait.push([ab, ok]));
    }
  };
  const lap = (k, t) => {
      const q = performance.now();
      TIMES[k] = (TIMES[k] || 0) + q - t;
      if (k !== 'receive') window.AT = 'after ' + k + ' at ' + Math.round(q);
      return q;
    },
    next = () => {
      if (wait.length) {
        const [ab, ok] = wait.shift();
        ok();
        return ab;
      }
      return over === FETCH ? null : new Promise((ok) => asked.push(ok));
    };
  const work = async () => {
    const B = Array.from({ length: 9 }, () => ({}));
    for (;;) {
      let t = performance.now();
      const ab = await next();
      if (!ab) return;
      t = lap('idle', t);
      const H = new Uint32Array(ab, 0, 8),
        F = new Float32Array(ab, 0, 8),
        [id, np, nt] = H,
        minArea = F[3],
        gap = F[4];
      let maxE = nt * 6 + 4096,
        out = null;
      for (let tryy = 0; tryy < 3 && !out; tryy++) {
        const bits = Math.max(10, Math.min(23, Math.ceil(Math.log2(nt * 2 + 1)))),
          S = U.STORAGE | U.COPY_DST,
          parts = Math.ceil(nt / STEP),
          size = [0, nt * 36, nt * 4, np * 4, nt * 48, 4 << bits, maxE * 8, 16, CAP * 8],
          buf = size.map((n, k) =>
            k ? need(B[k], n, k > 6 ? S | U.COPY_SRC : S, dev) : need(B[0], 256 * parts, U.UNIFORM | U.COPY_DST, dev),
          ),
          [uni, , , , , head, , cnt, res] = buf;
        const u = new ArrayBuffer(256 * parts);
        for (let k = 0; k < parts; k++) {
          const a = new Uint32Array(u, k * 256, 8),
            f = new Float32Array(u, k * 256, 8);
          a[0] = nt;
          a[1] = (1 << bits) - 1;
          a[2] = k * STEP;
          a[3] = maxE;
          a[4] = CAP;
          f[5] = minArea;
          f[6] = gap;
          a[7] = np;
        }
        dev.queue.writeBuffer(uni, 0, u);
        if (!tryy) {
          let o = 32;
          for (const k of [1, 2, 3]) {
            dev.queue.writeBuffer(buf[k], 0, ab, o, size[k]);
            o += size[k];
          }
        }
        t = lap('write', t);
        const g = dev.createBindGroup({
          layout,
          entries: buf.map((buffer, binding) => ({
            binding,
            resource: binding ? { buffer, size: size[binding] } : { buffer, size: 32 },
          })),
        });
        let e = dev.createCommandEncoder();
        e.clearBuffer(head, 0, 4 << bits);
        e.clearBuffer(cnt, 0, 16);
        for (const k of ['plane', 'insert']) {
          const p = e.beginComputePass();
          p.setPipeline(pipe[k]);
          for (let i = 0; i < parts; i++) {
            p.setBindGroup(0, g, [i * 256]);
            p.dispatchWorkgroups(Math.ceil(Math.min(STEP, nt - i * STEP) / 64));
          }
          p.end();
        }
        dev.queue.submit([e.finish()]);
        const back = dev.createBuffer({ size: 16 + NEAR * 8, usage: U.MAP_READ | U.COPY_DST });
        for (let i = 0; i < parts; i++) {
          e = dev.createCommandEncoder();
          const p = e.beginComputePass();
          p.setPipeline(pipe.search);
          p.setBindGroup(0, g, [i * 256]);
          p.dispatchWorkgroups(Math.ceil(Math.min(STEP, nt - i * STEP) / 64));
          p.end();
          if (i === parts - 1) {
            e.copyBufferToBuffer(cnt, 0, back, 0, 16);
            e.copyBufferToBuffer(res, 0, back, 16, NEAR * 8);
          }
          dev.queue.submit([e.finish()]);
        }
        window.AT = 'waits for the card, job ' + id + ', ' + nt + ' triangles';
        await back.mapAsync(GPUMapMode.READ);
        const R = new Uint32Array(back.getMappedRange().slice(0));
        back.destroy();
        t = lap('compute', t);
        if (R[0] > maxE) {
          maxE = Math.ceil(R[0] * 1.05);
          continue;
        }
        if (R[1] > CAP) break;
        const n = R[1];
        if (n <= NEAR) out = R.slice(4, 4 + n * 2);
        else {
          const b = dev.createBuffer({ size: n * 8, usage: U.MAP_READ | U.COPY_DST }),
            c = dev.createCommandEncoder();
          c.copyBufferToBuffer(res, 0, b, 0, n * 8);
          dev.queue.submit([c.finish()]);
          await b.mapAsync(GPUMapMode.READ);
          out = new Uint32Array(b.getMappedRange().slice(0));
          b.destroy();
        }
      }
      window.DONE++;
      const say = (left) =>
        fetch(`/done?id=${id}&ok=${out ? 1 : 0}`, { method: 'POST', body: out || new Uint32Array(0) })
          .then((r) => r.text())
          .catch((e) => {
            window.NOTE = 'answer ' + id + ': ' + e.message;
            if (left) return say(left - 1);
            throw e;
          });
      say(3).catch(failed);
    }
  };
  const failed = (e) => {
    window.FAIL = String(e.stack || e);
    fetch('/fail', { method: 'POST', body: window.FAIL });
  };
  for (let i = 0; i < FETCH; i++) get().catch(failed);
  work().catch(failed);
  return ad.info?.vendor + ' ' + ad.info?.architecture;
}
