// Draws whole atlases on a canvas. No THREE here, so it runs on the page and in signs-worker.js.
import { SIGN_SIZE, SIGN_KINDS, signRect } from '../../core/signatlas.js';
import { Rng, hashN } from '../../core/rng.js';
import { SIGN_ROWS } from './signs-names.js';
import { BOARDS } from './signs-boards.js';
import { BLADES } from './signs-blades.js';
import { PLATES } from './signs-plates.js';
import { drawScreens, SCREEN_W, SCREEN_H } from './signs-screens.js';
import { PAL, rect, name, nameV } from './signs-draw.js';

const LAYOUTS = { h: BOARDS, v: BLADES, s: PLATES };

/** Draws one slot with its top left corner at (0, 0). A failing layout falls back to a plain board, never to a hole. */
export function drawSign(x, kind, slot) {
  const k = SIGN_KINDS[kind],
    L = SIGN_ROWS[kind],
    q = L[slot % L.length],
    p = PAL[q.pal] || PAL.white,
    r = new Rng(hashN(4711, kind.charCodeAt(0), slot));
  x.save();
  x.beginPath();
  x.rect(0, 0, k.w, k.h);
  x.clip();
  try {
    LAYOUTS[kind][q.layout](x, { ...q, p, r });
  } catch (e) {
    console.warn(`sign ${kind}${slot} (${q.layout}): ${e.message}`);
    rect(x, p[0], 0, 0, k.w, k.h);
    if (kind === 'v') nameV(x, q.n, k.w / 2, 16, k.h - 16, 96, 'hei', p[1]);
    else name(x, q.n, 16, k.w - 16, k.h / 2, k.h * 0.6, 'hei', p[1]);
  }
  x.restore();
}
const each = (fn) => {
  for (const kind of ['h', 'v', 's']) for (let i = 0; i < SIGN_KINDS[kind].n; i++) fn(kind, i, signRect(kind, i));
};
export const ATLASES = {
  signs: {
    w: SIGN_SIZE,
    h: SIGN_SIZE,
    draw(x) {
      each((kind, i, q) => {
        x.setTransform(1, 0, 0, 1, q.x, q.y);
        drawSign(x, kind, i);
      });
    },
    preview(x, k) {
      each((kind, i, q) => rect(x, (PAL[SIGN_ROWS[kind][i].pal] || PAL.white)[0], q.x / k, q.y / k, q.w / k, q.h / k));
    },
  }, // plain board colours
  screens: {
    w: SCREEN_W,
    h: SCREEN_H,
    draw: drawScreens,
    preview(x, k) {
      rect(x, '#4faeea', 0, 0, SCREEN_W / k, SCREEN_H / k);
    },
  },
};
