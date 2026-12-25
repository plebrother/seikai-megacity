// The instruments of the soundscape, all synthesised with WebAudio. Knows nothing about the city: works on an AudioContext or an OfflineAudioContext.
//   const s = new Soundscape(ctx); s.out.connect(ctx.destination); s.set({ sea: 0.5, ... }); s.chirp(when, volume, pan, kind) ...
// Beds are endless loops whose gain glides, single sounds start and end at zero: no clicks anywhere.
import { Rng, hashStr } from '../../core/rng.js';
const TAU = Math.PI * 2,
  { sin, cos, exp, min, max, pow, PI } = Math;
export const BEDS = ['sea', 'wind', 'hum', 'road', 'rain', 'train', 'cicada', 'cricket'],
  LEVEL = { sea: 0.19, wind: 0.17, hum: 0.13, road: 0.15, rain: 0.12, train: 0.2, cicada: 0.055, cricket: 0.075 };
/** Two channels of noise, seamless: the end is blended into the start. kind 0 pink, 1 brown. */
function noise(ctx, seconds, kind, seed) {
  const sr = ctx.sampleRate,
    n = Math.floor(seconds * sr),
    x = Math.floor(sr * 0.5),
    b = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const o = b.getChannelData(c),
      t = new Float32Array(n + x);
    let s = (seed * 7919 + c * 104729) | 1,
      a = 0,
      d = 0,
      e = 0,
      f = 0,
      e2 = 0;
    const w = () => {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      return s / 2147483648;
    };
    for (let i = 0; i < n + x; i++) {
      const v = w();
      if (kind) {
        a = a * 0.996 + v * 0.055;
        t[i] = a;
      } else {
        d = 0.99765 * d + v * 0.099;
        e = 0.963 * e + v * 0.2965;
        f = 0.57 * f + v * 1.0527;
        t[i] = (d + e + f + v * 0.1848) * 0.16;
      }
      e2 += t[i] * t[i];
    }
    const g = 0.25 / Math.sqrt(e2 / (n + x));
    for (let i = 0; i < n; i++) o[i] = g * (i < x ? t[i] * Math.sqrt(i / x) + t[n + i] * Math.sqrt(1 - i / x) : t[i]);
  }
  return b;
}
/** Insects as a loop. Every voice is a whole number of its own periods long, so the loop has no seam. */
function insects(ctx, seconds, voices) {
  const sr = ctx.sampleRate,
    n = Math.floor(seconds * sr),
    b = ctx.createBuffer(2, n, sr),
    L = b.getChannelData(0),
    R = b.getChannelData(1),
    whole = (f) => Math.round(f * seconds) / seconds;
  for (const v of voices) {
    const f = whole(v.f) * TAU,
      am = whole(v.am) * TAU,
      sl = whole(v.slow) * TAU,
      l = Math.sqrt(1 - v.pan),
      r = Math.sqrt(v.pan);
    for (let i = 0; i < n; i++) {
      const t = i / sr,
        s = 0.5 + 0.5 * sin(t * sl + v.p),
        env = v.gate ? pow(max(0, sin(t * sl + v.p)), 0.6) : 0.25 + 0.75 * s,
        q = sin(t * f + 1.8 * sin(t * am) * v.fm) * pow(0.5 + 0.5 * sin(t * am), v.sharp) * env * v.g;
      L[i] += q * l;
      R[i] += q * r;
    }
  }
  return b;
}
export class Soundscape {
  constructor(ctx) {
    this.ctx = ctx;
    const G = (v, to) => {
      const g = ctx.createGain();
      g.gain.value = v;
      if (to) g.connect(to);
      return g;
    };
    this.out = G(1);
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -16;
    lim.knee.value = 12;
    lim.ratio.value = 8;
    lim.attack.value = 0.004;
    lim.release.value = 0.25;
    lim.connect(this.out);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 45;
    hp.connect(lim);
    this.bus = G(1, hp);
    this.G = G;
    this.level = {};
    this.bed = {};
    // a small bright room for the single sounds: two quiet echoes
    this.dry = G(1, this.bus);
    const e = ctx.createDelay(1),
      f = G(0.22),
      w = G(0.16, this.bus),
      lp = ctx.createBiquadFilter();
    e.delayTime.value = 0.19;
    lp.type = 'lowpass';
    lp.frequency.value = 2200;
    this.dry.connect(e);
    e.connect(lp);
    lp.connect(f);
    f.connect(e);
    lp.connect(w);
    const pink = noise(ctx, 7.3, 0, 11),
      brown = (this.brown = noise(ctx, 8.9, 1, 5));
    this.pink = pink;
    const bed = (name) => {
        this.level[name] = 0;
        return (this.bed[name] = G(0, this.bus));
      },
      loop = (b, off = 0, rate = 1) => {
        const s = ctx.createBufferSource();
        s.buffer = b;
        s.loop = true;
        s.playbackRate.value = rate;
        s.start(0, off);
        return s;
      };
    const fil = (type, f, q = 0.7) => {
        const b = ctx.createBiquadFilter();
        b.type = type;
        b.frequency.value = f;
        b.Q.value = q;
        return b;
      },
      chain = (...a) => {
        for (let i = 1; i < a.length; i++) a[i - 1].connect(a[i]);
        return a.at(-1);
      };
    const lfo = (f, depth, ...to) => {
      const o = ctx.createOscillator(),
        g = G(depth);
      o.frequency.value = f;
      o.connect(g);
      for (const p of to) g.connect(p);
      o.start();
      return o;
    };
    {
      const o = bed('sea'),
        low = G(0.75, o),
        wash = G(0.24, o);
      chain(loop(brown), fil('lowpass', 420), low);
      chain(loop(pink, 1), fil('bandpass', 1500, 0.4), wash);
      lfo(0.113, 0.28, low.gain);
      lfo(0.113, 0.15, wash.gain);
      lfo(0.071, 0.16, low.gain);
      lfo(0.047, 0.07, wash.gain);
    }
    {
      const o = bed('wind'),
        b = fil('bandpass', 380, 0.8),
        g = G(0.8, o);
      chain(loop(pink, 2.2, 0.8), b, g);
      lfo(0.09, 120, b.frequency);
      lfo(0.053, 0.28, g.gain);
      lfo(0.131, 0.18, g.gain);
    }
    {
      const o = bed('hum'),
        g = G(0.9, o);
      chain(loop(brown, 3), fil('lowpass', 190), g);
      lfo(0.031, 0.12, g.gain);
      chain(loop(pink, 4, 0.7), fil('bandpass', 520, 0.5), G(0.1, o));
    }
    {
      const o = bed('road'),
        g = G(0.7, o);
      chain(loop(pink, 5, 0.9), fil('bandpass', 640, 0.45), fil('lowpass', 1700), g);
      lfo(0.17, 0.22, g.gain);
      lfo(0.073, 0.16, g.gain);
      chain(loop(brown, 1), fil('lowpass', 130), G(0.5, o));
    }
    {
      const o = bed('rain');
      chain(loop(pink, 0.4, 1.3), fil('highpass', 900), fil('lowpass', 7500), G(1.0, o));
      chain(loop(pink, 3.4, 0.6), fil('bandpass', 420, 0.6), G(0.35, o));
    }
    {
      const o = bed('train');
      chain(loop(brown, 2, 1.2), fil('lowpass', 260), G(0.8, o));
      chain(loop(pink, 6), fil('bandpass', 1250, 0.9), G(0.11, o));
    }
    this.lazy = {
      cicada: () =>
        insects(ctx, 9, [
          { f: 4650, am: 96, slow: 1 / 4.5, p: 0, fm: 0.5, sharp: 1.6, g: 0.42, pan: 0.25 },
          { f: 5230, am: 112, slow: 1 / 3, p: 2, fm: 0.4, sharp: 1.4, g: 0.34, pan: 0.75 },
          { f: 3980, am: 74, slow: 2 / 9, p: 4, fm: 0.6, sharp: 1.8, g: 0.24, pan: 0.5 },
        ]),
      cricket: () =>
        insects(ctx, 8, [
          { f: 4210, am: 27, slow: 0.75, p: 0, fm: 0.05, sharp: 2.2, g: 0.4, pan: 0.2, gate: 1 },
          { f: 4480, am: 31, slow: 0.625, p: 2.4, fm: 0.05, sharp: 2.2, g: 0.32, pan: 0.8, gate: 1 },
          { f: 3120, am: 19, slow: 0.375, p: 4, fm: 0.04, sharp: 1.6, g: 0.22, pan: 0.55, gate: 1 },
        ]),
    };
    this.loop = loop;
    bed('cicada');
    bed('cricket');
  }
  /** Wanted loudness 0..1 of the beds; they glide there within about tau seconds. */
  set(L, tau = 0.9) {
    const t = this.ctx.currentTime;
    for (const k of BEDS) {
      const v = min(1, max(0, +L[k] || 0));
      if (Math.abs(v - this.level[k]) < 0.012 && (v > 0 || this.level[k] === 0)) continue;
      if (v > 0 && this.lazy[k]) {
        this.loop(this.lazy[k]()).connect(this.bed[k]);
        this.lazy[k] = null;
      }
      this.level[k] = v;
      this.bed[k].gain.setTargetAtTime(v * LEVEL[k], t, tau);
    }
  }
  /** Output of a single sound: volume and place in the stereo picture. */
  to(vol, pan = 0) {
    const g = this.G(vol),
      p = this.ctx.createStereoPanner();
    p.pan.value = max(-0.85, min(0.85, pan));
    g.connect(p);
    p.connect(this.dry);
    return g;
  }
  /** One partial: rises within a, falls to silence at the end of dur. f1: glides there. */
  tone(to, t, f, dur, vol, { type = 'sine', a = 0.008, f1 = f, hold = 0 } = {}) {
    const o = this.ctx.createOscillator(),
      g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f1 !== f) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const v = g.gain;
    v.setValueAtTime(0, t);
    v.linearRampToValueAtTime(vol, t + a);
    if (hold) v.setValueAtTime(vol, t + a + hold);
    v.exponentialRampToValueAtTime(vol * 0.0015, t + dur);
    v.linearRampToValueAtTime(0, t + dur + 0.02);
    o.connect(g);
    g.connect(to);
    o.start(t);
    o.stop(t + dur + 0.03);
  }
  /** A breath of noise through a band filter that glides from f to f1. */
  hiss(to, t, dur, vol, f, f1, q, a = 0.01, buf = this.pink) {
    const s = this.ctx.createBufferSource(),
      b = this.ctx.createBiquadFilter(),
      g = this.ctx.createGain();
    s.buffer = buf;
    s.loop = true;
    b.type = 'bandpass';
    b.Q.value = q;
    b.frequency.setValueAtTime(f, t);
    b.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const v = g.gain;
    v.setValueAtTime(0, t);
    v.linearRampToValueAtTime(vol, t + a);
    v.exponentialRampToValueAtTime(vol * 0.002, t + dur);
    v.linearRampToValueAtTime(0, t + dur + 0.02);
    s.connect(b);
    b.connect(g);
    g.connect(to);
    s.start(t, (t * 1.37) % 5);
    s.stop(t + dur + 0.03);
  }
  /** Pedestrian signal: 0 two falling peeps, 1 two calm notes. */
  chirp(t, vol, pan, kind) {
    const o = this.to(vol * 0.1, pan);
    if (kind) {
      this.tone(o, t, 1180, 0.17, 0.8);
      this.tone(o, t + 0.21, 935, 0.24, 0.8);
    } else for (const d of [0, 0.15]) this.tone(o, t + d, 2550, 0.1, 0.75, { f1: 1850 });
  }
  /** Level crossing: one stroke of the bell. */
  ding(t, vol, pan) {
    const o = this.to(vol * 0.1, pan);
    this.tone(o, t, 705, 0.36, 0.55, { a: 0.004 });
    this.tone(o, t, 948, 0.3, 0.42, { a: 0.004 });
    this.tone(o, t, 2110, 0.09, 0.18, { a: 0.003 });
  }
  /** Two axles over a rail joint. gap: seconds between them. */
  clack(t, vol, pan, gap) {
    const o = this.to(vol * 0.21, pan);
    for (const [d, v] of [
      [0, 1],
      [gap, 0.8],
    ]) {
      this.hiss(o, t + d, 0.09, v, 950, 520, 1.4, 0.004);
      this.tone(o, t + d, 128, 0.11, 0.55 * v, { f1: 74, a: 0.005 });
    }
  }
  whoosh(t, vol, pan, dur) {
    this.hiss(this.to(vol * 0.3, pan), t, dur, 1, 780, 420, 0.7, dur * 0.42);
  }
  /** Departure melody of a station: every name has its own, made from a pentatonic scale. */
  melody(t, vol, pan, name) {
    const r = new Rng(hashStr('melody ' + name)),
      S = [0, 2, 4, 7, 9, 12, 14, 16, 19],
      base = 392 * pow(2, r.i(0, 5) / 12),
      beat = r.f(0.19, 0.25),
      o = this.to(vol * 0.085, pan);
    let k = r.i(2, 5),
      u = t;
    const n = r.i(9, 13),
      up = r.i(3, 5);
    for (let i = 0; i < n; i++) {
      const last = i === n - 1;
      if (last) k = 5;
      else k = max(0, min(8, k + (i % up === up - 1 ? -r.i(1, 3) : r.i(-1, 2))));
      const f = base * pow(2, S[k] / 12),
        d = last ? 1.8 : 0.75;
      this.tone(o, u, f, d, 0.62, { a: 0.006 });
      this.tone(o, u, f * 2.003, d * 0.6, 0.22, { a: 0.006 });
      this.tone(o, u, f * 4.01, 0.16, 0.1, { a: 0.004 });
      if (i % 4 === 0 || last) this.tone(o, u, f / 2, d * 1.1, 0.26, { a: 0.012 });
      u += beat * (r.chance(0.28) ? 2 : 1);
    }
    return u - t + 1.8;
  }
  /** Big temple bell, heard from far away. */
  bell(t, vol, pan) {
    const o = this.to(vol * 0.13, pan);
    for (const [q, v, d] of [
      [1, 0.62, 9],
      [1.006, 0.34, 9],
      [2.02, 0.3, 5.5],
      [2.74, 0.17, 3.6],
      [3.76, 0.09, 2.2],
      [5.1, 0.04, 1.1],
    ])
      this.tone(o, t, 118 * q, d, v, { a: 0.018 });
    this.hiss(o, t, 0.14, 0.2, 420, 210, 0.8, 0.008);
  }
  /** Ship's horn across the harbour. */
  horn(t, vol, pan, low) {
    const o = this.to(vol * 0.13, pan),
      l = this.ctx.createBiquadFilter();
    l.type = 'lowpass';
    l.frequency.value = 420;
    l.connect(o);
    const f = low ? 82 : 116;
    for (const [q, v] of [
      [1, 0.5],
      [1.503, 0.32],
      [1.004, 0.4],
    ])
      this.tone(l, t, f * q, 3.1, v, { type: 'sawtooth', a: 0.28, hold: 1.7 });
  }
  /** Voices of birds: 'tit' | 'warbler' | 'sparrow' | 'gull' | 'crow' | 'kite' | 'swallow'. r: Rng. */
  bird(t, vol, pan, kind, r) {
    if (kind === 'tit') {
      const o = this.to(vol * 0.055, pan),
        f = r.f(3500, 4300);
      for (let i = 0, n = r.i(3, 5); i < n; i++) {
        this.tone(o, t + i * 0.3, f * 1.16, 0.09, 0.8);
        this.tone(o, t + i * 0.3 + 0.12, f * 0.9, 0.13, 0.7);
      }
    } else if (kind === 'warbler') {
      const o = this.to(vol * 0.062, pan),
        f = r.f(1650, 1850);
      this.tone(o, t, f, 0.95, 0.7, { a: 0.35, hold: 0.45 });
      this.tone(o, t + 1.02, f * 1.5, 0.11, 0.9, { f1: f * 2.1 });
      this.tone(o, t + 1.15, f * 2.2, 0.12, 0.9, { f1: f * 1.35 });
      this.tone(o, t + 1.29, f * 1.3, 0.26, 0.8, { f1: f * 1.75, a: 0.02 });
    } else if (kind === 'sparrow' || kind === 'swallow') {
      const o = this.to(vol * 0.045, pan),
        n = kind === 'swallow' ? r.i(5, 9) : r.i(2, 5);
      let u = t;
      for (let i = 0; i < n; i++) {
        const f = r.f(3300, 5200);
        this.tone(o, u, f, r.f(0.05, 0.09), 0.8, { f1: f * r.f(0.72, 1.25) });
        u += kind === 'swallow' ? r.f(0.06, 0.11) : r.f(0.13, 0.34);
      }
    } else if (kind === 'kite') {
      const o = this.to(vol * 0.055, pan),
        f = r.f(2350, 2700);
      this.tone(o, t, f, 0.75, 0.8, { f1: f * 1.12, a: 0.12, hold: 0.35 });
      for (let i = 0; i < 9; i++) {
        const q = f * (1.08 - i * 0.035);
        this.tone(o, t + 0.72 + i * 0.115, q, 0.12, 0.75 - i * 0.05, { f1: q * 0.86, a: 0.02 });
      }
    } else {
      // rough voices: a saw through the throat
      const crow = kind === 'crow',
        o = this.to(vol * (crow ? 0.1 : 0.075), pan),
        b = this.ctx.createBiquadFilter();
      b.type = 'bandpass';
      b.frequency.value = crow ? 1250 : 2100;
      b.Q.value = crow ? 1.6 : 2.2;
      b.connect(o);
      const n = crow ? r.i(2, 3) : r.i(2, 5),
        f = crow ? r.f(430, 520) : r.f(880, 1080);
      for (let i = 0; i < n; i++) {
        const u = t + i * (crow ? 0.62 : 0.36);
        if (crow) {
          this.tone(b, u, f * 1.08, 0.4, 0.8, { type: 'sawtooth', f1: f * 0.84, a: 0.04, hold: 0.16 });
          this.tone(b, u, f * 1.63, 0.34, 0.3, { type: 'sawtooth', f1: f * 1.3, a: 0.04, hold: 0.1 });
        } else {
          this.tone(b, u, f, 0.13, 0.7, { type: 'sawtooth', f1: f * 1.55, a: 0.03, hold: 0.06 });
          this.tone(b, u + 0.09, f * 1.5, 0.25, 0.8, { type: 'sawtooth', f1: f * 0.95, a: 0.03, hold: 0.05 });
        }
      }
    }
  }
}
