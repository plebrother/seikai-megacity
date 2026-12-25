// Layout of the shop sign atlas (4096 x 4096). Pure layout, so workers can pick a slot without the
// texture. The pixels are drawn on the main thread by src/materials/signs.js.
//   'h' : 4:1 boards,   128 slots of 512x128
//   'v' : 1:4 blades,    96 slots of 128x512
//   's' : 1:1 plates,    32 slots of 256x256
export const SIGN_SIZE = 4096;
export const SIGN_KINDS = {
  h: { n: 128, w: 512, h: 128, cols: 8, x0: 0, y0: 0, aspect: 4 },
  v: { n: 96, w: 128, h: 512, cols: 32, x0: 0, y0: 2048, aspect: 0.25 },
  s: { n: 32, w: 256, h: 256, cols: 16, x0: 0, y0: 3584, aspect: 1 },
};
/** Pixel rectangle of a slot. */
export function signRect(kind, slot) {
  const k = SIGN_KINDS[kind],
    i = ((slot % k.n) + k.n) % k.n;
  return { x: k.x0 + (i % k.cols) * k.w, y: k.y0 + Math.floor(i / k.cols) * k.h, w: k.w, h: k.h };
}
/** [u0,v0,u1,v1] with v0 at the TOP of the sign (atlas is uploaded with flipY = false). */
export function signUV(kind, slot) {
  const r = signRect(kind, slot),
    e = 1.5;
  return [(r.x + e) / SIGN_SIZE, (r.y + e) / SIGN_SIZE, (r.x + r.w - e) / SIGN_SIZE, (r.y + r.h - e) / SIGN_SIZE];
}
