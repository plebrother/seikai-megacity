// Drawing kit for the sign atlas: palettes, fonts, text fitting, patterns, neon, weathering.
// Everything is a plain function on a 2D context, coordinates are pixels inside one slot.
import { ICONS } from './signs-icons.js';

/** Colour families: [board, lettering, accent, second accent]. */
export const PAL = Object.fromEntries(
  Object.entries({
    red: 'E8483F FFF8EC FFD23F 8E1F2A',
    crimson: 'C8323A FFF3D6 F2B84B 7A1B2B',
    tomato: 'F2643D FFFFFF FFE27A 9A2F22',
    orange: 'FB8433 FFFFFF FFE9A8 7A3214',
    mango: 'FFB52E 5A2C12 E4472F FFFFFF',
    yellow: 'FFD23F 3F3050 E8483F FFFFFF',
    lemon: 'FFE97A 2F5D8A F06A5A FFFFFF',
    cream: 'FFF4DC A63A2B E8A23C 5A7D5A',
    ivory: 'FBF3E2 3F4E66 D2603E 9DB7A0',
    white: 'FBFAF5 1F5FAE E8483F 8FC3EA',
    whitegreen: 'F8FAF3 1F8A5B F2B233 A8D8B0',
    whitered: 'FBF8F2 D8353B 2F5FA8 F6C445',
    mint: 'BFE8D4 1E6B5C F27C66 FFFFFF',
    green: '2F9E68 FFFFFF FFE06B 17583F',
    forest: '2C6E54 F7EFD2 E6B34A 174236',
    grass: '9AD07A 24503A FFFFFF F2A93C',
    teal: '1FA0A0 FFFFFF FFE28A 0F5A66',
    sky: '4FAEEA FFFFFF FFE46B 1F5FA8',
    blue: '1F6FD6 FFFFFF FFD23F 123F8A',
    cobalt: '2B55B8 F8F4E3 FF8A70 16306E',
    navy: '2B3A66 F6EBCB E9B44C 5C86C8',
    indigo: '34487E F5F1E4 C9D6EE 1E2C55',
    lilac: 'CDBBEE 4A3590 E8508C FFFFFF',
    violet: '6A4BC0 FFFFFF FFD84F 3A2680',
    grape: '7E3F98 FFF1FA 8FE3D9 4A205F',
    pink: 'F27DAA FFFFFF FFF0A8 B5386F',
    blush: 'FBD9E3 B8436E 6DBB8A FFFFFF',
    rose: 'E0527F FFFFFF FFE3A0 8F2750',
    choco: '6B4636 FBEBCF E9A55A 3F2A28',
    coffee: '8A5E44 FFF5E2 E8C079 4F352C',
    wood: 'B98A5E 3B2A2A 8F2D24 8F6A4A',
    woodd: '8F6A4A FBEFD4 E9C06A 5A4032',
    woodl: 'D9B483 4A2F26 B8402F A87C50',
    ink: '26304F FF6F9F 6FE7F2 FFE27A',
    night: '1F3358 6FE7F2 FF7FA8 FFE27A',
    plum: '3A2A55 FFD86B FF7FAE 7FE3E8',
    pine: '1E3F47 8DF0B4 FFE27A FF8A7A',
    wine: '4A2440 FFA071 FFE08A 8FE3F2',
    steel: 'C9D3DB 34507A E8722E 8FA0B0',
    grey: 'E3E8EC 3C5B80 F2A03C A9B8C6',
    rust: 'B9694A F7E8D2 F2C33C 7E4536',
    fblue: '86A9C8 F7F3E6 F0DD9C 4F7494',
    fgreen: '93B899 F8F5E6 F0B070 527D65',
    fred: 'CE8371 FCF3E4 F3DDA2 95544B',
    fyel: 'E6CF8E 4F5260 B9694A FBF3DC',
    stone: 'B9C2C8 3A4660 8F4A3A 8C98A4',
    lacquer: '3A3346 E9C06A C8454A FFF1CF',
    gold: 'E3B44E 6A2430 FFF5D8 A9762A',
  }).map(([k, v]) => [k, v.split(' ').map((c) => '#' + c)]),
);

// Office installs the ST* faces, every Windows has the fallbacks after them.
const FONTS = {
  hei: ['700', '"Microsoft YaHei","SimHei","PingFang SC","Noto Sans CJK SC",sans-serif'],
  black: ['400', '"SimHei","Microsoft YaHei",sans-serif'],
  kai: ['700', '"KaiTi","STKaiti","Kaiti SC",serif'],
  song: ['700', '"STZhongsong","SimSun","Songti SC","Noto Serif CJK SC",serif'],
  xing: ['400', '"STXingkai","KaiTi","Xingkai SC",cursive'],
  wei: ['400', '"STXinwei","KaiTi",serif'],
  li: ['400', '"LiSu","STLiti","KaiTi",serif'],
  hu: ['400', '"STHupo","Microsoft YaHei",sans-serif'],
  you: ['700', '"YouYuan","Microsoft YaHei",sans-serif'],
  lat: ['800', '"Segoe UI","Microsoft YaHei",sans-serif'],
  ser: ['italic 700', 'Georgia,"Times New Roman",serif'],
  imp: ['400', 'Impact,"Arial Black",sans-serif'],
  rnd: ['400', '"Arial Rounded MT Bold","Segoe UI",sans-serif'],
  scr: ['400', '"Brush Script MT","Segoe Script",cursive'],
  mono: ['700', 'Consolas,"Courier New",monospace'],
};
export const setFont = (x, f, size) => {
  const q = FONTS[f] || FONTS.hei;
  x.font = `${q[0]} ${Math.round(size)}px ${q[1]}`;
};

const rgb = (h) => {
  const n = parseInt(h.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
export function mix(a, b, t) {
  const p = rgb(a),
    q = rgb(b);
  return (
    '#' +
    p
      .map((v, i) =>
        Math.round(v + (q[i] - v) * t)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}
const lum = (c) => {
  const [r, g, b] = rgb(c);
  return (0.3 * r * r + 0.59 * g * g + 0.11 * b * b) / 65025;
};
const contrast = (a, b) => {
  const p = lum(a),
    q = lum(b);
  return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05);
};
/** First colour that can be read on bg, otherwise ink or paper. */
export const on = (bg, ...c) =>
  c.find((k) => contrast(bg, k) > 2.6) || (lum(bg) > 0.35 ? mix(bg, '#26304f', 0.82) : '#fff8ec');
export const paler = (a, b) => (lum(a) > lum(b) ? a : b);
export const dark = (c, t = 0.25) => mix(c, '#1e2850', t),
  light = (c, t = 0.4) => mix(c, '#ffffff', t);

// --- shapes --------------------------------------------------------------------------------------
export const rect = (x, c, a, b, w, h) => {
  x.fillStyle = c;
  x.fillRect(a, b, w, h);
};
export function rr(x, c, a, b, w, h, r, sw = 0) {
  x.beginPath();
  x.roundRect(a, b, w, h, r);
  if (sw) {
    x.lineWidth = sw;
    x.strokeStyle = c;
    x.stroke();
  } else {
    x.fillStyle = c;
    x.fill();
  }
}
export function disc(x, c, cx, cy, r, sw = 0) {
  x.beginPath();
  x.arc(cx, cy, r, 0, 6.2832);
  if (sw) {
    x.lineWidth = sw;
    x.strokeStyle = c;
    x.stroke();
  } else {
    x.fillStyle = c;
    x.fill();
  }
}
export function shape(x, c, pts, sw = 0) {
  x.beginPath();
  for (let i = 0; i < pts.length; i += 2) x.lineTo(pts[i], pts[i + 1]);
  x.closePath();
  if (sw) {
    x.lineWidth = sw;
    x.strokeStyle = c;
    x.stroke();
  } else {
    x.fillStyle = c;
    x.fill();
  }
}
export function line(x, c, w, pts) {
  x.beginPath();
  for (let i = 0; i < pts.length; i += 2) x.lineTo(pts[i], pts[i + 1]);
  x.lineWidth = w;
  x.strokeStyle = c;
  x.stroke();
}
export function grad(x, c0, c1, a, b, w, h, horizontal = false) {
  const g = horizontal ? x.createLinearGradient(a, 0, a + w, 0) : x.createLinearGradient(0, b, 0, b + h);
  g.addColorStop(0, c0);
  g.addColorStop(1, c1);
  x.fillStyle = g;
  x.fillRect(a, b, w, h);
}
export function clipped(x, path, fn) {
  x.save();
  x.beginPath();
  path();
  x.clip();
  fn();
  x.restore();
}
export function star(x, c, cx, cy, n, r1, r2, rot = 0) {
  x.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = rot - 1.5708 + (i * Math.PI) / n,
      r = i & 1 ? r2 : r1;
    x.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  x.closePath();
  x.fillStyle = c;
  x.fill();
}

// --- icons ---------------------------------------------------------------------------------------
const cache = new Map(),
  n2 = (v) => +v.toFixed(2);
const NUM = '(-?[\\d.]+)',
  tok = (k, n, fn) => [
    new RegExp(k + Array(n).fill(NUM).join(' '), 'g'),
    (_, ...a) => fn(...a.slice(0, n).map(Number)),
  ];
const ell = (cx, cy, rx, ry) => `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`;
const polar = (cx, cy, r, a) => `${n2(cx + Math.sin(a) * r)} ${n2(cy - Math.cos(a) * r)}`;
const TOKENS = [
  tok('O', 3, (x, y, r) => ell(x, y, r, r)),
  tok('E', 4, ell),
  tok(
    'B',
    5,
    (x, y, w, h, r) =>
      `M${x + r} ${y}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - 2 * r}q0 ${r} ${-r} ${r}h${2 * r - w}q${-r} 0 ${-r} ${-r}v${2 * r - h}q0 ${-r} ${r} ${-r}Z`,
  ),
  tok(
    'S',
    5,
    (x, y, n, a, b) =>
      'M' + Array.from({ length: n * 2 }, (_, i) => polar(x, y, i & 1 ? b : a, (i * Math.PI) / n)).join('L') + 'Z',
  ),
  tok('G', 5, (x, y, n, a, b) => {
    const s = Math.PI / n;
    return (
      'M' +
      Array.from({ length: n }, (_, i) =>
        [
          [b, -0.62],
          [a, -0.36],
          [a, 0.36],
          [b, 0.62],
        ]
          .map(([r, o]) => polar(x, y, r, (2 * i + o) * s))
          .join('L'),
      ).join('L') +
      'Z'
    );
  }),
  tok('K', 3, (x, y, r) =>
    Array.from({ length: 5 }, (_, i) => {
      const a = i * 1.2566;
      return `M${x} ${y}Q${polar(x, y, r * 0.8, a - 0.75)} ${polar(x, y, r, a - 0.2)}L${polar(x, y, r * 0.8, a)}L${polar(x, y, r, a + 0.2)}Q${polar(x, y, r * 0.8, a + 0.75)} ${x} ${y}Z`;
    }).join(''),
  ),
];
/** Parsed icon: [[role, stroke width, Path2D]]. Roles a main, b second colour, c detail (usually the board colour). */
function iconParts(name) {
  let p = cache.get(name);
  if (p) return p;
  p = (ICONS[name] || ICONS.star).split(';').map((s) => {
    const k = s.indexOf(':');
    let d = s.slice(k + 1);
    for (const [re, fn] of TOKENS) d = d.replace(re, fn);
    return [s[0], +s.slice(1, k) || 0, new Path2D(d)];
  });
  cache.set(name, p);
  return p;
}
/** Draws an icon in a box of `size` pixels centred at (cx, cy). */
export function icon(x, name, cx, cy, size, a, b = a, c = '#ffffff', rot = 0) {
  x.save();
  x.translate(cx, cy);
  if (rot) x.rotate(rot);
  x.scale(size / 100, size / 100);
  x.lineJoin = x.lineCap = 'round';
  for (const [role, w, path] of iconParts(name)) {
    const col = role === 'a' ? a : role === 'b' ? b : c;
    if (w) {
      x.strokeStyle = col;
      x.lineWidth = w;
      x.stroke(path);
    } else {
      x.fillStyle = col;
      x.fill(path);
    }
  }
  x.restore();
}
/** Icon as a neon tube: outlines only. */
export function iconNeon(x, name, cx, cy, size, a, b = a) {
  x.save();
  x.translate(cx, cy);
  x.scale(size / 100, size / 100);
  x.lineJoin = x.lineCap = 'round';
  const k = 100 / size;
  for (const [role, , path] of iconParts(name)) {
    const col = role === 'a' ? a : b;
    for (const [w, al] of [
      [15, 0.14],
      [8, 0.3],
      [3.6, 1],
    ]) {
      x.globalAlpha = al;
      x.strokeStyle = al === 1 ? light(col, 0.35) : col;
      x.lineWidth = w * k;
      x.stroke(path);
    }
  }
  x.restore();
}

// --- text ----------------------------------------------------------------------------------------
/** Paints one string whose ink box is centred on (cx, cy). o: ow/oc outline, sx/sy/sc hard shadow, glow neon. */
function ink(x, s, cx, cy, m, col, o, sx = 1) {
  x.save();
  x.translate(cx, cy + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  if (sx !== 1) x.scale(sx, 1);
  x.lineJoin = 'round';
  if (o.sc) {
    x.fillStyle = o.sc;
    x.fillText(s, o.sx ?? 4, o.sy ?? 4);
    if (o.ow) {
      x.strokeStyle = o.sc;
      x.lineWidth = o.ow;
      x.strokeText(s, o.sx ?? 4, o.sy ?? 4);
    }
  }
  if (o.glow) {
    x.strokeStyle = o.glow;
    for (const [w, a] of [
      [17, 0.15],
      [8, 0.36],
    ]) {
      x.globalAlpha = a;
      x.lineWidth = w;
      x.strokeText(s, 0, 0);
    }
    x.globalAlpha = 1;
  }
  if (o.ow) {
    x.strokeStyle = o.oc;
    x.lineWidth = o.ow;
    x.strokeText(s, 0, 0);
  }
  if (o.fat) {
    x.strokeStyle = col;
    x.lineWidth = o.fat;
    x.strokeText(s, 0, 0);
  }
  x.fillStyle = col;
  x.fillText(s, 0, 0);
  x.restore();
}
/** Single line, condensed and then shrunk until it fits maxW. align: 'c' | 'l' | 'r' relative to px. Returns the drawn width. */
export function text(x, s, px, cy, maxW, size, f, col, o = {}) {
  if (!s) return 0;
  if (f === 'imp' && /[\u3000-\u9fff]/.test(s)) f = 'hei';
  setFont(x, f, size);
  x.textAlign = 'center';
  x.textBaseline = 'alphabetic';
  let m = x.measureText(s),
    sx = 1;
  if (m.width > maxW) {
    const k = maxW / m.width;
    if (k > 0.8) sx = k;
    else {
      sx = 0.86;
      setFont(x, f, (size * k) / 0.86);
      m = x.measureText(s);
      sx = Math.min(1, maxW / m.width);
    }
  }
  const w = m.width * sx;
  ink(x, s, o.al === 'l' ? px + w / 2 : o.al === 'r' ? px - w / 2 : px, cy, m, col, o, sx);
  return w;
}
/** Text turned 90 degrees clockwise (reads downwards). */
export function textV(x, s, cx, cy, maxL, size, f, col, o = {}) {
  x.save();
  x.translate(cx, cy);
  x.rotate(Math.PI / 2);
  text(x, s, 0, 0, maxL, size, f, col, o);
  x.restore();
}
const CJK = /^[\u3000-\u9fff]+$/,
  brush = (f, size, o) => (/xing|wei|li|kai/.test(f) ? { fat: size * (f === 'li' ? 0.012 : 0.03), ...o } : o); // thin brush faces get some weight for the distance
/** Shop name between x0 and x1: Chinese characters get even spacing, anything else is fitted. o.tilt rocks the letters, o.cols colours them one by one. */
export function name(x, s, x0, x1, cy, size, f, col, o = {}) {
  const n = s.length,
    W = x1 - x0;
  if (!CJK.test(s)) return text(x, s, (x0 + x1) / 2, cy, W, size, f, col, o);
  o = brush(f, size, o);
  const pitch = Math.min(W / n, size * (o.sp || 1.16)),
    sz = Math.min(size, pitch * 1.18),
    sx = Math.min(1, (pitch * 0.99) / sz);
  setFont(x, f, sz);
  x.textAlign = 'center';
  x.textBaseline = 'alphabetic';
  const mid = x.measureText('国'),
    a = o.al === 'l' ? x0 + pitch / 2 : (x0 + x1) / 2 - ((n - 1) * pitch) / 2;
  for (let i = 0; i < n; i++) {
    const c = o.cols ? o.cols[i % o.cols.length] : col,
      t = o.tilt ? (i & 1 ? 1 : -1) * o.tilt : 0;
    x.save();
    x.translate(a + i * pitch, cy + (o.tilt ? (i & 1 ? 1 : -1) * size * 0.05 : 0));
    if (t) x.rotate(t);
    ink(x, s[i], 0, 0, mid, c, o.glows ? { ...o, glow: o.glows[i % o.glows.length] } : o, sx);
    x.restore();
  }
  return n * pitch;
}
/** Vertical shop name between y0 and y1. Returns the character pitch and the first centre: [pitch, y]. */
export function nameV(x, s, cx, y0, y1, size, f, col, o = {}) {
  o = brush(f, size, o);
  const n = s.length,
    pitch = Math.min((y1 - y0) / n, size * (o.sp || 1.14)),
    sz = Math.min(size, pitch * 1.08),
    a = (y0 + y1) / 2 - ((n - 1) * pitch) / 2;
  setFont(x, f, sz);
  x.textAlign = 'center';
  x.textBaseline = 'alphabetic';
  const mid = x.measureText('国');
  for (let i = 0; i < n; i++) {
    const c = o.cols ? o.cols[i % o.cols.length] : col;
    o.under?.(cx, a + i * pitch, pitch, i);
    setFont(x, f, sz);
    x.textAlign = 'center';
    x.save();
    x.translate(cx + (o.zig ? (i & 1 ? o.zig : -o.zig) : 0), a + i * pitch);
    if (o.tilt) x.rotate((i & 1 ? 1 : -1) * o.tilt);
    ink(x, s[i], 0, 0, mid, c, o.glows ? { ...o, glow: o.glows[i % o.glows.length] } : o);
    x.restore();
  }
  return [pitch, a];
}
/** Letters along a circle, centred at angle `mid` (0 = top). inside = reads from the bottom. */
export function ringText(x, s, cx, cy, r, size, f, col, mid = 0, inside = false, step = size * 0.78) {
  setFont(x, f, size);
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillStyle = col;
  const d = (step / r) * (inside ? -1 : 1),
    a0 = mid - ((s.length - 1) * d) / 2;
  for (let i = 0; i < s.length; i++) {
    const a = a0 + i * d;
    x.save();
    x.translate(cx + Math.sin(a) * r, cy - Math.cos(a) * r);
    x.rotate(a + (inside ? Math.PI : 0));
    x.fillText(s[i], 0, 0);
    x.restore();
  }
}

// --- patterns ------------------------------------------------------------------------------------
/** Inner border line, inset in pixels. */
export const edge = (x, c, W, H, inset = 0, w = 5, r = 0) =>
  rr(x, c, inset + w / 2, inset + w / 2, W - 2 * inset - w, H - 2 * inset - w, r, w);
export function stripes(x, c, a, b, w, h, step, slant = h) {
  clipped(
    x,
    () => x.rect(a, b, w, h),
    () => {
      x.fillStyle = c;
      x.beginPath();
      for (let i = -slant; i < w + slant; i += step) {
        x.moveTo(a + i, b + h);
        x.lineTo(a + i + step / 2, b + h);
        x.lineTo(a + i + step / 2 + slant, b);
        x.lineTo(a + i + slant, b);
      }
      x.fill();
    },
  );
}
export function checker(x, c, a, b, w, h, s) {
  x.fillStyle = c;
  for (let j = 0; j * s < h; j++)
    for (let i = j & 1; i * s < w; i += 2)
      x.fillRect(a + i * s, b + j * s, Math.min(s, w - i * s), Math.min(s, h - j * s));
}
export function rays(x, c, cx, cy, R, n, rot = 0) {
  x.fillStyle = c;
  x.beginPath();
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * 6.2832,
      d = 3.1416 / n;
    x.moveTo(cx, cy);
    x.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
    x.lineTo(cx + Math.cos(a + d) * R, cy + Math.sin(a + d) * R);
  }
  x.fill();
}
export function dots(x, c, a, b, w, h, step, r0, r1 = r0) {
  x.fillStyle = c;
  x.beginPath();
  for (let j = 0, k = 0; j <= h; j += step * 0.5, k++)
    for (let i = k & 1 ? step / 2 : 0; i <= w; i += step) {
      const r = r0 + (r1 - r0) * (j / h);
      if (r > 0.4) {
        x.moveTo(a + i + r, b + j);
        x.arc(a + i, b + j, r, 0, 6.2832);
      }
    }
  x.fill();
}
/** Overlapping wave scales (seigaiha). */
export function scales(x, c, bg, a, b, w, h, r) {
  clipped(
    x,
    () => x.rect(a, b, w, h),
    () => {
      for (let j = 0, k = 0; j <= h + r * 2; j += r * 0.5, k++)
        for (let i = k & 1 ? r : 0; i <= w + r; i += r * 2) {
          disc(x, c, a + i, b + j + r * 0.5, r);
          disc(x, bg, a + i, b + j + r * 0.5, r * 0.82);
          disc(x, c, a + i, b + j + r * 0.5, r * 0.56);
          disc(x, bg, a + i, b + j + r * 0.5, r * 0.38);
        }
    },
  );
}
export function waveLine(x, c, y, W, H, len, amp, phase = 0) {
  x.fillStyle = c;
  x.beginPath();
  x.moveTo(0, H);
  for (let i = 0; i <= W + 8; i += 8) x.lineTo(i, y + Math.sin((i / len) * 6.2832 + phase) * amp);
  x.lineTo(W, H);
  x.fill();
}
/** Light bulbs along a rectangle. */
export function bulbs(x, W, H, inset, step, r, c0, c1 = c0) {
  const w = W - 2 * inset,
    h = H - 2 * inset,
    nx = Math.round(w / step),
    ny = Math.round(h / step),
    put = (px, py, i) => {
      const c = i & 1 ? c1 : c0;
      x.globalAlpha = 0.3;
      disc(x, c, px, py, r * 1.7);
      x.globalAlpha = 1;
      disc(x, light(c, 0.45), px, py, r);
    };
  let k = 0;
  for (let i = 0; i < nx; i++) put(inset + (w * i) / nx, inset, k++);
  for (let i = 0; i < ny; i++) put(W - inset, inset + (h * i) / ny, k++);
  for (let i = 0; i < nx; i++) put(W - inset - (w * i) / nx, H - inset, k++);
  for (let i = 0; i < ny; i++) put(inset, H - inset - (h * i) / ny, k++);
}
/** Neon tube along a path. */
export function tube(x, c, path, w = 4) {
  x.lineJoin = x.lineCap = 'round';
  x.strokeStyle = c;
  for (const [k, a] of [
    [4, 0.12],
    [2.3, 0.28],
  ]) {
    x.globalAlpha = a;
    x.lineWidth = w * k;
    x.beginPath();
    path();
    x.stroke();
  }
  x.globalAlpha = 1;
  x.strokeStyle = light(c, 0.35);
  x.lineWidth = w;
  x.beginPath();
  path();
  x.stroke();
}
export const tubeRect = (x, c, a, b, w, h, r, sw = 4) => tube(x, c, () => x.roundRect(a, b, w, h, r), sw);
/** Painted wood grain, along = 'x' or 'y'. */
export function grain(x, base, W, H, r, planks = 2, along = 'x') {
  rect(x, base, 0, 0, W, H);
  const L = along === 'x' ? W : H,
    D = along === 'x' ? H : W;
  x.save();
  if (along === 'y') {
    x.translate(W, 0);
    x.rotate(Math.PI / 2);
  }
  for (let p = 0; p < planks; p++) {
    const y0 = (D * p) / planks,
      h = D / planks;
    x.globalAlpha = 0.16;
    rect(x, p & 1 ? '#fff3d8' : '#5a3a2c', 0, y0, L, h);
    x.globalAlpha = 0.22;
    for (let i = 0; i < 9; i++) {
      const y = y0 + r.f(0.04, 0.96) * h,
        a = r.f(-6, 6);
      x.beginPath();
      x.moveTo(0, y);
      x.bezierCurveTo(L * 0.3, y + a, L * 0.6, y - a, L, y + a * 0.4);
      x.lineWidth = r.f(1, 3.4);
      x.strokeStyle = r.chance(0.6) ? dark(base, 0.55) : light(base, 0.5);
      x.stroke();
    }
    x.globalAlpha = 0.55;
    if (p) rect(x, dark(base, 0.6), 0, y0 - 1.5, L, 3);
  }
  x.globalAlpha = 1;
  x.restore();
}
/** Sun bleaching, rain streaks and chipped paint. k 0..1. */
export function weather(x, W, H, r, k = 0.6, under = '#a8705a') {
  x.save();
  x.globalAlpha = 0.13 * k;
  for (let i = 0; i < 26 * k; i++) {
    const a = r.f(0, W),
      w = r.f(3, 14);
    rect(x, r.chance(0.5) ? '#7e5a50' : '#fff8ea', a, r.f(0, H * 0.4), w, H);
  }
  x.globalAlpha = 0.85;
  for (let i = 0; i < 16 * k; i++) {
    const e = r.chance(0.5),
      a = e ? r.f(0, W) : r.chance(0.5) ? r.f(0, 14) : r.f(W - 14, W),
      b = e ? (r.chance(0.5) ? r.f(0, 10) : r.f(H - 10, H)) : r.f(0, H),
      s = r.f(3, 9);
    x.beginPath();
    for (let j = 0; j < 7; j++) {
      const t = j * 0.9;
      x.lineTo(a + Math.cos(t) * s * r.f(0.6, 1.5), b + Math.sin(t) * s * r.f(0.5, 1.1));
    }
    x.closePath();
    x.fillStyle = under;
    x.fill();
  }
  x.restore();
}
export function screws(x, W, H, i, c) {
  for (const [a, b] of [
    [i, i],
    [W - i, i],
    [i, H - i],
    [W - i, H - i],
  ]) {
    disc(x, dark(c, 0.3), a, b, 5);
    disc(x, light(c, 0.5), a - 0.8, b - 0.8, 3);
  }
}
/** Red seal stamp with one or two characters. */
export function seal(x, s, cx, cy, size, c = '#c23b34', paper = '#fff3e2') {
  rr(x, c, cx - size / 2, cy - size / 2, size, size, size * 0.14);
  rr(x, paper, cx - size * 0.41, cy - size * 0.41, size * 0.82, size * 0.82, size * 0.08, size * 0.04);
  if (s.length === 1) text(x, s, cx, cy, size, size * 0.66, 'li', paper);
  else
    [...s.slice(0, 2)].forEach((ch, i) =>
      text(x, ch, cx, cy + (i - 0.5) * size * 0.4, size * 0.7, size * 0.4, 'li', paper),
    );
}
export function arrow(x, c, cx, cy, s, dir = 0) {
  x.save();
  x.translate(cx, cy);
  x.rotate(dir);
  shape(x, c, [-s, -s * 0.28, 0, -s * 0.28, 0, -s * 0.72, s, 0, 0, s * 0.72, 0, s * 0.28, -s, s * 0.28]);
  x.restore();
}
