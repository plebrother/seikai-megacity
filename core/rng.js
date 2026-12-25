// Deterministic hashing and random numbers. Never use Math.random() in generators or layers.
export function hash32(a) {
  a = a | 0;
  a = a ^ 61 ^ (a >>> 16);
  a = (a + (a << 3)) | 0;
  a ^= a >>> 4;
  a = Math.imul(a, 0x27d4eb2d);
  a ^= a >>> 15;
  return a >>> 0;
}
/** Hash any number of integers to a uint32. */
export function hashN(...v) {
  let h = 0x811c9dc5;
  for (let i = 0; i < v.length; i++) {
    h = Math.imul(h ^ (v[i] | 0), 0x01000193);
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995);
    h ^= h >>> 15;
  }
  return h >>> 0;
}
export function hashStr(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return hash32(h);
}
/** Hash to a float in [0,1). */
export const hash01 = (...v) => hashN(...v) / 4294967296;

export class Rng {
  constructor(seed) {
    this.s = (typeof seed === 'string' ? hashStr(seed) : seed) >>> 0;
  }
  next() {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  /** float in [a,b) */
  f(a = 0, b = 1) {
    return a + (b - a) * this.next();
  }
  /** integer in [a,b] inclusive */
  i(a, b) {
    return a + Math.floor(this.next() * (b - a + 1));
  }
  chance(p) {
    return this.next() < p;
  }
  sign() {
    return this.next() < 0.5 ? -1 : 1;
  }
  pick(arr) {
    return arr[Math.floor(this.next() * arr.length)];
  }
  /** pick by weights; weights is an array the same length as items */
  weighted(items, weights) {
    let t = 0;
    for (const w of weights) t += w;
    if (t <= 0) return items[0];
    let r = this.next() * t;
    for (let i = 0; i < items.length; i++) {
      r -= weights[i];
      if (r < 0) return items[i];
    }
    return items[items.length - 1];
  }
  gauss(mean = 0, sd = 1) {
    const u = 1 - this.next(),
      v = this.next();
    return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = this.i(0, i);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  uint() {
    return Math.floor(this.next() * 4294967296) >>> 0;
  }
  /** independent child stream, so adding draws in one place does not disturb another */
  fork(tag) {
    return new Rng(hashN(this.s, typeof tag === 'string' ? hashStr(tag) : tag));
  }
}
