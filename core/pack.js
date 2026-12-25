// "Pack": one binary container = JSON header + named typed arrays. Works in node and browsers.
// encodePack({ meta: anyJSON, arrays: { name: TypedArray } }) -> Uint8Array
// decodePack(ArrayBuffer | Uint8Array) -> { meta, arrays }   (arrays are views, not copies)
const TYPES = {
  f32: Float32Array,
  f64: Float64Array,
  u8: Uint8Array,
  i8: Int8Array,
  u16: Uint16Array,
  i16: Int16Array,
  u32: Uint32Array,
  i32: Int32Array,
};
const nameOf = (a) => {
  for (const k in TYPES) if (a instanceof TYPES[k]) return k;
  throw new Error('pack: unsupported array ' + a?.constructor?.name);
};

export function encodePack({ meta = {}, arrays = {} }) {
  const dir = [];
  let off = 0;
  for (const [name, a] of Object.entries(arrays)) {
    off = (off + 7) & ~7;
    dir.push({ name, t: nameOf(a), n: a.length, off });
    off += a.byteLength;
  }
  const head = new TextEncoder().encode(JSON.stringify({ meta, dir }));
  const base = (12 + head.length + 7) & ~7;
  const out = new Uint8Array(base + off),
    dv = new DataView(out.buffer);
  dv.setUint32(0, 0x4b504b53, true);
  dv.setUint32(4, head.length, true);
  dv.setUint32(8, base, true);
  out.set(head, 12);
  let i = 0;
  for (const a of Object.values(arrays))
    out.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), base + dir[i++].off);
  return out;
}
export function decodePack(buf) {
  let u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (u8.byteOffset & 7) u8 = u8.slice();
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (dv.getUint32(0, true) !== 0x4b504b53) throw new Error('pack: bad magic');
  const hl = dv.getUint32(4, true),
    base = dv.getUint32(8, true);
  const { meta, dir } = JSON.parse(new TextDecoder().decode(u8.subarray(12, 12 + hl)));
  const arrays = {};
  for (const d of dir) arrays[d.name] = new TYPES[d.t](u8.buffer, u8.byteOffset + base + d.off, d.n);
  return { meta, arrays };
}
