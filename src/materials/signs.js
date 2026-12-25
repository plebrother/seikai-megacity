// The shop sign atlas of the whole city (4096 x 4096, layout: core/signatlas.js). Drawn once at start-up.
// makeSignAtlas() returns at once: the texture shows plain board colours until signs-worker.js has drawn the signs (one to four seconds,
// no load on the main thread). Under the screenshot tools (?shot) it is drawn at once on the page, so that pictures are repeatable.
// Buildings pick slots by number. Agreed grouping (also exported as SIGN_GROUPS / SIGN_TRADES in signs-names.js):
//   h   0- 39 shops and cafes            v  0-31 colourful entertainment and food
//   h  40- 59 restaurants and izakaya    v 32-55 Hong Kong style neon boards (dark sheet, bright tubes)
//   h  60- 79 offices, clinics, schools, banks   v 56-75 offices and clinics
//   h  80- 95 entertainment, games, karaoke      v 76-95 old town, shrines and temples
//   h  96-111 old-town wooden signs, noren       s  0-31 plates: 0-1 parking, 2-3 pharmacy, 4-6 convenience store,
//   h 112-127 industry, port, faded                      7-9 cafe and bakery, 10-30 trades, 31 city crest
// Files: signs-atlas.js draws everything, signs-names.js texts per slot, signs-boards / -blades / -plates.js layouts, signs-draw.js kit, signs-icons.js icons,
// signs-screens.js pictures and shader function for M.SCREEN, signs-lab.js viewer (lab.html?module=/src/materials/signs-lab.js).
// Slots are aligned to their own power of two, so the automatic mipmaps stay free of neighbours down to a height of 2 pixels.
import * as THREE from 'three';
import { ATLASES } from './signs-atlas.js';

/** Draws an atlas on a page canvas. That reaches WebGL without a read back, an OffscreenCanvas took 30 to 50 % longer in Chrome. */
export function drawAtlas(id, shrink = 0) {
  const a = ATLASES[id],
    c = document.createElement('canvas'),
    k = shrink || 1;
  c.width = a.w / k;
  c.height = a.h / k;
  const x = c.getContext('2d', { alpha: false });
  if (shrink) a.preview(x, k);
  else a.draw(x);
  return c;
}
function atlasTexture(id, anisotropy) {
  const P = new URLSearchParams(location.search),
    later = P.has('signs') ? P.get('signs') === 'async' : !P.has('shot'),
    t = new THREE.CanvasTexture(drawAtlas(id, later ? 64 : 0));
  t.flipY = false;
  t.anisotropy = anisotropy;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.colorSpace = THREE.NoColorSpace;
  if (!later) return t;
  const swap = (image) => {
    t.dispose();
    t.image = image;
    t.needsUpdate = true;
    t.userData.ready = true;
  };
  let w; // dispose: the storage gets a new size
  const fail = (why) => {
    w?.terminate();
    if (!t.userData.ready) {
      console.warn('sign worker: ' + why);
      swap(drawAtlas(id));
    }
  };
  try {
    w = new Worker(new URL('./signs-worker.js', import.meta.url), { type: 'module' });
    w.onerror = (e) => fail(e.message);
    w.onmessage = ({ data }) => {
      if (data.error) return fail(data.error);
      swap(data.image);
      w.terminate();
    };
    w.postMessage(id);
  } catch (e) {
    fail(e.message);
  }
  return t;
}
export const makeSignAtlas = () => atlasTexture('signs', 8);
/** Pictures for the video walls, see SCREEN_GLSL in signs-screens.js. */
export const makeScreenAtlas = () => atlasTexture('screens', 4);
