// Draws one atlas off the main thread: receives its name, answers with an ImageBitmap (or an error text).
import { ATLASES } from './signs-atlas.js';
onmessage = ({ data }) => {
  try {
    const { w, h, draw } = ATLASES[data],
      c = new OffscreenCanvas(w, h),
      x = c.getContext('2d', { alpha: false, willReadFrequently: true });
    draw(x);
    const image = c.transferToImageBitmap();
    postMessage({ image }, [image]);
  } catch (e) {
    postMessage({ error: String(e.message || e) });
  }
};
