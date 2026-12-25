// Planning atlas: four sheets with names and legends (relief and water, zones and districts, roads, railways).
//   node tools/atlas.mjs [--build build] [--out docs/atlas] [--px 2000] [--only zones,rail]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { makeCtx } from '../gen/lib/ctx.mjs';
import { ZONE_LIST, ROAD_LIST } from '../core/constants.js';
import * as P from '../plan/masterplan.js';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  B = arg('build', 'build'),
  out = arg('out', 'docs/atlas'),
  px = +arg('px', 2000),
  only = arg('only')?.split(','),
  ctx = makeCtx({ build: B, base: null }),
  S = px / 48000,
  X = (x) => +((x + 24000) * S).toFixed(1),
  hex = (c) => '#' + (c >>> 0).toString(16).padStart(6, '0'),
  esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
fs.mkdirSync(out, { recursive: true });
const tmp = fs.mkdtempSync(path.join(process.env.TEMP || '.', 'atlas-')),
  base = (layers) => {
    const f = path.join(tmp, layers.replace(/,/g, '_') + '.png');
    if (!fs.existsSync(f))
      execFileSync(
        process.execPath,
        ['--max-old-space-size=12000', 'tools/map.mjs', f, '--build', B, '--px', String(px), '--layers', layers],
        { stdio: 'ignore' },
      );
    return pathToFileURL(f).href;
  };
/** Labels that do not cover each other, the important ones first: [x, z, text, size, colour, weight, offset upwards]; one with an offset (beside a dot) also tries below, right and left. */
function labels(L) {
  const R = [];
  let o = '';
  for (const [x, z, t, s, c = '#1d2a3a', w = 600, dy = 0] of L.slice().sort((a, b) => b[3] - a[3])) {
    const h = s * 0.62,
      wd = [...t].reduce((q, k) => q + (k.charCodeAt(0) > 255 ? 1 : 0.55), 0) * s * 0.53,
      at = [
        [0, dy],
        ...(dy
          ? [
              [0, 3 - dy],
              [wd + 11, 0],
              [-wd - 11, 0],
            ]
          : []),
      ];
    let cx,
      cy,
      q = null;
    for (const [a, b] of at) {
      cx = X(x) + a;
      cy = X(z) + b;
      q = [cx - wd, cy - h, cx + wd, cy + h];
      if (
        q[0] < 2 ||
        q[2] > px - 2 ||
        q[1] < 2 ||
        q[3] > px - 2 ||
        R.some((r) => q[0] < r[2] && q[2] > r[0] && q[1] < r[3] && q[3] > r[1])
      )
        q = null;
      else break;
    }
    if (!q) continue;
    R.push(q);
    o += `<text x="${cx}" y="${cy}" font-size="${s}" font-weight="${w}" fill="${c}">${esc(t)}</text>`;
  }
  return o;
}
const dots = (L, r, f, st = '#fff') =>
    L.map(
      ([x, z]) => `<circle cx="${X(x)}" cy="${X(z)}" r="${r}" fill="${f}" stroke="${st}" stroke-width="1.6"/>`,
    ).join(''),
  rows = (L) =>
    L.map(
      ([c, t, n, k]) =>
        `<div class="r"><i style="${k === 'line' ? `height:9px;border-radius:4px;box-shadow:0 0 0 1.5px rgba(30,50,70,.45);` : ''}background:${c}"></i><span>${esc(t)}</span><b>${esc(n ?? '')}</b></div>`,
    ).join('');
const D = P.DISTRICTS,
  LM = P.LANDMARKS.map((l) => [l.x, l.z, l.zh, 17, '#9c2f1f', 700, -15]),
  fmt = (v) => (v >= 100 ? Math.round(v).toLocaleString('en') : v.toFixed(1));
const SHEETS = {
  relief: () => {
    const T = ctx.readArr('terrain.f32');
    let top = 0;
    for (let i = 0; i < T.length; i += 3) if (T[i] > top) top = T[i];
    const R = ctx.readJSON('rivers.json'),
      rv = (Array.isArray(R) ? R : R.rivers || []).filter((r) => r.pts?.length > 8),
      len = (r) => r.pts.reduce((s, p, i) => (i ? s + Math.hypot(p.x - r.pts[i - 1].x, p.z - r.pts[i - 1].z) : 0), 0),
      big = rv.map((r) => [r, len(r)]).sort((a, b) => b[1] - a[1]);
    const names = new Map((P.RIVERS || []).map((r) => [r.id, r.zh || r.name])),
      nm = (r) => r.zh || r.name || names.get(r.id) || '';
    return {
      title: '地形与水系',
      note: `最高点 ${Math.round(top)} 米，河流与运河 ${rv.length} 条，共 ${fmt(big.reduce((s, q) => s + q[1], 0) / 1000)} 公里。山脉由噪声加水力侵蚀生成，河流按汇水面积决定宽度、坡降和弯曲。`,
      img: base('relief'),
      svg:
        dots(
          P.LANDMARKS.map((l) => [l.x, l.z]),
          5,
          '#c0432b',
        ) +
        labels([
          ...LM,
          ...big
            .slice(0, 22)
            .filter(([r]) => nm(r))
            .map(([r, l], i) => {
              const p = r.pts[Math.floor(r.pts.length * 0.45)];
              return [p.x, p.z, nm(r), i < 3 ? 24 : 16, '#11508c', 700];
            }),
          ...(P.RIDGES || [])
            .filter((q) => q.zh)
            .map((q) => {
              const p = q.at || q.pts?.[Math.floor(q.pts.length / 2)] || [q.x, q.z];
              return [Array.isArray(p) ? p[0] : p.x, Array.isArray(p) ? p[1] : p.z, q.zh, 22, '#2d5a3a', 700];
            }),
        ]),
      legend:
        rows([
          ['#cfe3b8', '海拔 0 – 40 米', ''],
          ['#e3e6b4', '40 – 120 米', ''],
          ['#e0cf9a', '120 – 300 米', ''],
          ['#c9a978', '300 – 700 米', ''],
          ['#a88a70', '700 – 1300 米', ''],
          ['#c0432b', '地标', '', 'line'],
        ]) +
        '<h3>主要河流</h3>' +
        rows(
          big
            .slice(0, 14)
            .filter(([r]) => nm(r))
            .map(([r, l]) => ['#4aa0dc', nm(r), fmt(l / 1000) + ' km', 'line']),
        ),
    };
  },
  zones: () => {
    const Z = ctx.readArr('zones.u8'),
      n = new Array(ZONE_LIST.length).fill(0);
    for (let i = 0; i < Z.length; i++) n[Z[i]]++;
    const cell = (48000 * 48000) / Z.length / 1e6;
    return {
      title: '分区与街区',
      note: `${D.length} 个街区，${n.filter((v, i) => v && i && ZONE_LIST[i]?.key !== 'WATER').length} 种用地。`,
      img: base('relief,zones,roads'),
      svg: labels(
        D.map((d) => [
          d.x,
          d.z,
          d.zh,
          d.zone === 'CBD' ? 27 : Math.max(16, Math.min(23, (d.r || 900) / 62)),
          '#14202e',
          700,
        ]),
      ),
      legend: rows(
        ZONE_LIST.map((z, i) => [hex(z.color), z.zh, n[i] ? fmt(n[i] * cell) + ' km²' : '', '', n[i]])
          .filter((r) => r[4] && r[1] !== '未分配')
          .sort((a, b) => b[4] - a[4]),
      ),
    };
  },
  roads: () => {
    const g = ctx.readGraph('net.skt'),
      km = {};
    for (const e of g.edges) {
      let l = 0;
      for (let i = 1; i < e.pts.length; i++)
        l += Math.hypot(e.pts[i][0] - e.pts[i - 1][0], e.pts[i][2] - e.pts[i - 1][2]);
      km[e.cls] = (km[e.cls] || 0) + l / 1000;
    }
    const col = [
        0x2f9e44, 0x51cf66, 0xe8590c, 0xe8590c, 0xf08c00, 0xffffff, 0xffffff, 0xf4f4f4, 0xe4e4e4, 0xc98f4a, 0xd0c8e0,
        0xffc0cb, 0xb08968, 0xdddddd,
      ],
      sum = Object.values(km).reduce((a, b) => a + b, 0);
    return {
      title: '道路网',
      note: `道路总长 ${fmt(sum)} 公里，左侧通行；高速公路 ${P.EXPRESSWAYS.length} 条。`,
      img: base('relief,roads'),
      svg: labels(
        P.EXPRESSWAYS.map((r) => {
          const p = r.pts[Math.floor(r.pts.length * (r.closed ? 0.12 : 0.5))];
          return [p[0], p[1], `${r.id} ${r.zh || r.name}`, 22, '#0d6b2f', 700];
        }).concat(D.filter((d) => d.p >= 0.9 || d.zone === 'CBD').map((d) => [d.x, d.z, d.zh, 17, '#27364a', 600])),
      ),
      legend: rows(
        ROAD_LIST.map((c, i) => [
          hex(col[i]),
          c.zh || c.name || c.key,
          km[i] ? fmt(km[i]) + ' km' : '',
          'line',
          km[i],
        ]).filter((r) => r[4]),
      ),
    };
  },
  rail: () => {
    const J = ctx.readJSON('rail.json').lines,
      kinds = {
        loop: '环状线',
        hsr: '新干线',
        main: '干线',
        private: '私铁',
        freight: '货运',
        mountain: '登山铁路',
        funicular: '缆车',
        monorail: '单轨',
        tram: '有轨电车',
        metro: '地铁',
      },
      len = (l) =>
        l.pts.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - l.pts[i - 1][0], p[2] - l.pts[i - 1][2]) : 0), 0) / 1000,
      use = new Map(),
      st = [];
    for (const l of J)
      for (const q of l.stations || [])
        if (q.name) {
          const u = use.get(q.name) || { n: 0, x: q.x, z: q.z };
          u.n++;
          use.set(q.name, u);
          st.push([q.x, q.z]);
        }
    const path1 = (l, a, w) => {
        let d = '',
          on = false;
        l.pts.forEach((p, i) => {
          const t = (l.st?.[Math.min(i, l.st.length - 1)] === 'T') === a;
          if (t) {
            d += (on ? 'L' : 'M') + X(p[0]) + ' ' + X(p[2]);
            on = true;
          } else {
            if (on) d += 'L' + X(p[0]) + ' ' + X(p[2]);
            on = false;
          }
        });
        return `<path d="${d}" fill="none" stroke="${hex(l.color)}" stroke-width="${w}"${a ? ' stroke-dasharray="7 4"' : ''} stroke-linejoin="round"/>`;
      },
      w = (l) => ({ hsr: 6, loop: 6, main: 5, metro: 3.6, tram: 2.6 })[l.kind] || 4;
    return {
      title: '轨道交通',
      note: `${J.length} 条线路，共 ${fmt(J.reduce((s, l) => s + len(l), 0))} 公里，${use.size} 座车站；虚线为隧道。列车按时刻表运行。`,
      img: base('relief'),
      fade: 0.5,
      svg:
        J.map((l) => path1(l, false, w(l)) + path1(l, true, w(l))).join('') +
        dots(st, 2.6, '#fff', '#33404f') +
        labels(
          [...use]
            .filter(([, u]) => u.n > 1)
            .map(([n, u]) => [u.x, u.z, n, Math.min(22, 12 + 2.2 * u.n), '#1d2a3a', 700, -12]),
        ),
      legend: rows(
        J.map((l) => [
          hex(l.color),
          `${l.zh}（${kinds[l.kind] || l.kind}）`,
          `${fmt(len(l))} km · ${(l.stations || []).length} 站`,
          'line',
        ]),
      ),
    };
  },
};
const html = (s) =>
  `<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box;margin:0}body{width:${px + 560}px;height:${px}px;display:flex;background:#f6f8fa;font-family:"Microsoft YaHei","Noto Sans SC",sans-serif;color:#1d2a3a}.m{position:relative;width:${px}px;height:${px}px;background:#fff}.m img{width:100%;height:100%;opacity:${s.fade || 1}}.m svg{position:absolute;inset:0}text{text-anchor:middle;dominant-baseline:central;paint-order:stroke;stroke:rgba(255,255,255,.88);stroke-width:4.5px;stroke-linejoin:round}.l{width:560px;padding:44px 40px;display:flex;flex-direction:column}h2{font-size:24px;font-weight:600;color:#5a6b7d}h1{font-size:46px;margin:6px 0 18px}p{font-size:21px;line-height:1.65;color:#41525f;margin-bottom:26px}.r{display:flex;align-items:center;gap:14px;font-size:20px;padding:6.5px 0}.r i{width:34px;height:20px;border-radius:4px;flex:none;box-shadow:0 0 0 1px rgba(30,50,70,.25)}.r span{flex:1}.r b{font-weight:500;color:#5a6b7d}h3{font-size:22px;margin:22px 0 8px;color:#41525f}.f{margin-top:auto;font-size:18px;color:#7a8998}</style><div class="m"><img src="${s.img}"><svg viewBox="0 0 ${px} ${px}" width="${px}" height="${px}">${s.svg}<g transform="translate(40,${px - 40})"><rect width="${5000 * S}" height="8" fill="#1d2a3a"/><rect x="${2500 * S}" width="${2500 * S}" height="8" fill="#fff" stroke="#1d2a3a"/><text x="${2500 * S}" y="-18" font-size="20">5 公里</text></g></svg></div><div class="l"><h2>霁海都 SEIKAI 规划图册</h2><h1>${s.title}</h1><p>${s.note}</p>${s.legend}<div class="f">48 × 48 公里，上方为北</div></div>`;
const exe = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ].find((p) => fs.existsSync(p)),
  b = await chromium.launch({ executablePath: exe, headless: true }),
  page = await b.newPage({ viewport: { width: px + 560, height: px } });
try {
  for (const [id, f] of Object.entries(SHEETS)) {
    if (only && !only.includes(id)) continue;
    const s = f(),
      h = path.join(tmp, id + '.html');
    fs.writeFileSync(h, html(s));
    await page.goto(pathToFileURL(h).href);
    await page.waitForFunction('document.images[0].complete');
    await page.screenshot({ path: `${out}/${id}.jpg`, type: 'jpeg', quality: 88 });
    console.log('saved', `${out}/${id}.jpg`, Math.round(fs.statSync(`${out}/${id}.jpg`).size / 1024), 'KB:', s.note);
  }
} finally {
  await b.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
