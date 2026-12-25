// Index of roads, junctions and rivers for gen/lib/parcel-clash.mjs, made by the main thread of stage 60 (a worker must not import what imports parallel.mjs: it would wait for itself).
import { linear } from '../../verify/checks/lots.mjs';
import { sortCells, sharedCopy } from '../../verify/lib/urban-data.mjs';
const C = 40; // cells of 40 m, the same number as in parcel-clash.mjs
/** Index for the workers. */
export function clashIndex(ctx, g, rail, T) {
  const s0 = linear({ g, rail: { lines: [] }, rivers: ctx.readJSON('rivers.json'), T }),
    keep = [];
  for (let i = 0; i < s0.length; i += 7) if (s0[i + 6] !== 4) for (let k = 0; k < 7; k++) keep.push(s0[i + k]);
  const seg = sharedCopy(Float32Array.from(keep)),
    box = (i) => {
      const o = i * 7,
        h = seg[o + 4];
      return [
        Math.min(seg[o], seg[o + 2]) - h,
        Math.min(seg[o + 1], seg[o + 3]) - h,
        Math.max(seg[o], seg[o + 2]) + h,
        Math.max(seg[o + 1], seg[o + 3]) + h,
      ];
    };
  const J = ctx.readPack('junctions.skt').arrays,
    jo = sharedCopy(J.off),
    jp = sharedCopy(J.P),
    jb = (i) => {
      let a = 1e9,
        b = 1e9,
        c = -1e9,
        d = -1e9;
      for (let k = jo[i]; k < jo[i + 1]; k++) {
        a = Math.min(a, jp[k * 2]);
        c = Math.max(c, jp[k * 2]);
        b = Math.min(b, jp[k * 2 + 1]);
        d = Math.max(d, jp[k * 2 + 1]);
      }
      return a > c ? [-23999, -23999, -23999, -23999] : [a, b, c, d];
    };
  const jb4 = sharedCopy(new Float32Array((jo.length - 1) * 4));
  for (let i = 0; i < jo.length - 1; i++) jb4.set(jb(i), i * 4);
  return { jb: jb4, seg, S: sortCells(seg.length / 7, C, box), jo, jp, J: sortCells(jo.length - 1, C, jb) };
}
