// Shapes of the finished profile of main roads (used by heights.mjs after the general rounding of crests and sags).
const { abs, max, min, ceil, floor } = Math;
const sampler = (s, y) => {
  let k = 1;
  return (d) => {
    while (k < s.length - 1 && s[k] < d) k++;
    while (k > 1 && s[k - 1] > d) k--;
    const t = (d - s[k - 1]) / (s[k] - s[k - 1] || 1);
    return y[k - 1] + (y[k] - y[k - 1]) * max(0, min(1, t));
  };
};
/** Takes out humps and dips of a few decimetres within 40 m, which no hill explains. r: rounded profile or null (then s, y count). Returns a profile, or r when nothing had to change. */
export function flatten(r, s, y, held, low) {
  const L = s[s.length - 1];
  if (L < 45) return r;
  const n = r ? r.y.length - 1 : max(4, ceil(L / 3.5)),
    h = L / n,
    at = r ? null : sampler(s, y),
    v = Float64Array.from({ length: n + 1 }, (_, i) => (r ? r.y[i] : at(i * h))),
    w = max(2, floor(20 / h)),
    fx = Uint8Array.from(v, (_, i) => (i === 0 || i === n || held(i * h) ? 1 : 0)),
    lo = Float64Array.from(v, (q, i) => min(q, low(i * h)));
  let any = false;
  for (let it = 0; it < 60; it++) {
    const mark = new Uint8Array(n + 1);
    let c = 0;
    for (let i = w; i <= n - w; i++) {
      const a = v[i] - v[i - w],
        b = v[i] - v[i + w];
      if (a * b > 0 && min(abs(a), abs(b)) > 0.24) {
        c++;
        for (let k = max(1, i - w); k <= min(n - 1, i + w); k++) mark[k] = 1;
      }
    }
    if (!c) break;
    any = true;
    const o = v.slice();
    for (let i = 1; i < n; i++)
      if (mark[i] && !fx[i]) {
        const e = min(w >> 1, i, n - i);
        let m = 0;
        for (let k = -e; k <= e; k++) m += o[i + k];
        v[i] = max(lo[i], (o[i] + (2 * m) / (2 * e + 1)) / 3);
      }
  }
  return any ? { step: h, y: v } : r;
}
/** The slope next to a level junction must not be steeper than g: heights stay inside the cones of slope g around both ends, so a rise that was squeezed into a metre runs out over the whole
 *  piece. When the ends themselves lie too far apart, the slope is even. Changes y, returns true when something moved. */
export function spread(s, y, g, low) {
  const n = s.length - 1,
    L = s[n],
    a = y[0],
    b = y[n],
    G = max(g, (abs(b - a) / L) * 1.01);
  let c = false;
  if (L < 1) return false;
  for (let i = 1; i < n; i++) {
    const u = G * s[i],
      w = G * (L - s[i]),
      v = max(a - u, b - w, min(a + u, b + w, y[i]));
    if (abs(v - y[i]) > 0.01) {
      const q = max(v, min(y[i], low(s[i])));
      if (abs(q - y[i]) > 0.01) {
        y[i] = q;
        c = true;
      }
    }
  }
  return c;
}
export function resampled(s, y) {
  const L = s[s.length - 1],
    n = max(4, ceil(L / 2)),
    at = sampler(s, y);
  return { step: L / n, y: Float64Array.from({ length: n + 1 }, (_, i) => at((i * L) / n)) };
}
