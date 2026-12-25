// What the pattern organic_tokyo knows about the city beyond its superblock: stations and their exits, viaducts, old highways, valley floors. The same lines are seen from both sides of a
// main road, so that a path or an old road goes on in the next superblock. Reads the finished files of the earlier stages once per worker.
import fs from 'node:fs';
import { workerData } from 'node:worker_threads';
import { polyLen, resample, chaikin, bbox, closestOnLine } from '../../core/geo.js';
import { hash01, hashStr } from '../../core/rng.js';
import { OLD_ROADS } from '../../plan/districts.js';
import { railHalf } from './strips.mjs';
import { noise } from './street-organic_tokyo.mjs';

/** A file of this very run: stage 40 says where it lies. The folder build/ may hold an older city, or nothing. */
const file = (n) => {
  const f = workerData?.shared?.files?.[n];
  return f ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
};
let C = null;
export function city() {
  if (C) return C;
  const rail = file('rail.json'),
    rel = file('relief.json'),
    wander = (p, a, l, seed) => p.map(([x, z]) => [x + a * noise(x, z, l, seed), z + a * noise(x, z, l, seed + 1)]),
    box = (o) => ({ ...o, b: bbox(o.pts) });
  C = { stations: [], viaducts: [], old: [], valleys: [] };
  // stations people walk to, transfers counted once
  for (const l of rail?.lines || []) {
    if (['tram', 'freight', 'funicular', 'mountain'].includes(l.kind)) continue;
    for (const s of l.stations || []) {
      const o = C.stations.find(
          (q) => Math.hypot(q.x - s.x, q.z - s.z) < 170 && (q.name === s.name || Math.hypot(q.x - s.x, q.z - s.z) < 90),
        ),
        e = (s.exits || []).map((q) => ({ x: q.x, z: q.z }));
      if (o) {
        o.rank = Math.max(o.rank, s.rank || 2);
        for (const q of e) if (!o.exits.some((w) => Math.hypot(w.x - q.x, w.z - q.z) < 35)) o.exits.push(q);
      } else
        C.stations.push({
          x: s.x,
          z: s.z,
          name: s.name,
          rank: s.rank || 2,
          exits: e,
          seed: hashStr(s.name || String(s.x)),
        });
    }
  }
  // viaducts: the street that runs along them, on one side or on both
  for (const l of rail?.lines || []) {
    if (['tram', 'metro', 'monorail'].includes(l.kind)) continue;
    const S = [0];
    for (let i = 1; i < l.pts.length; i++)
      S.push(S[i - 1] + Math.hypot(l.pts[i][0] - l.pts[i - 1][0], l.pts[i][2] - l.pts[i - 1][2]));
    for (let i = 0; i < l.pts.length - 1;) {
      if (l.st[i] !== 'V') {
        i++;
        continue;
      }
      let j = i + 1;
      while (j < l.pts.length - 1 && l.st[j] === 'V' && S[j] - S[i] < 900) j++;
      if (S[j] - S[i] > 80) {
        const p = l.pts.slice(i, j + 1).map((q) => [q[0], q[2]]),
          h = Math.max(...l.pts.slice(i, j + 1).map((_, k) => railHalf(l, S[i + k], S[S.length - 1])));
        C.viaducts.push(
          box({
            id: l.id,
            pts: p,
            half: h,
            side: hash01(hashStr(l.id), 5) < 0.5 ? 1 : -1,
            both: hash01(hashStr(l.id), i, 6) < 0.35,
          }),
        );
      }
      i = j;
    }
  }
  for (const o of OLD_ROADS)
    C.old.push(box({ zh: o.zh, id: o.id, pts: wander(resample(chaikin(o.pts, 4), 14), 26, 230, 21) }));
  (rel?.valleys || []).forEach((v, i) => {
    const p = v.map((q) => [q[0], q[1]]);
    if (polyLen(p) < 260) return;
    C.valleys.push(box({ id: i, use: hash01(i, 91), pts: wander(resample(chaikin(p, 2), 12), 9, 96, 31) }));
  });
  void closestOnLine;
  return C;
}
export const touching = (b, a, m = 0) => a.x0 - m <= b.x1 && a.x1 + m >= b.x0 && a.z0 - m <= b.z1 && a.z1 + m >= b.z0;

// ---------------------------------------------------------------- names (characters, invented)
const SHOP = [
  '铃兰通商店街',
  '银座通商店街',
  '日之出商店街',
  '花水木商店街',
  '本町商店街',
  '柳通商店街',
  '六角桥商店街',
  '朝市通商店街',
  '福来商店街',
  '笑门商店街',
  '白鹭商店街',
  '一番街',
  '仲见商店街',
  '月见商店街',
  '鲷烧横丁商店街',
  '南口银座',
  '北口本通',
  '踏切通商店街',
];
const SLOPE = [
  '富士见坂',
  '团子坂',
  '狸坂',
  '暗闇坂',
  '芋洗坂',
  '汐见坂',
  '南部坂',
  '菊坂',
  '鼠坂',
  '相生坂',
  '稻荷坂',
  '道灌坂',
  '合欢坂',
  '鳗绳手坂',
  '三浦坂',
  '夕烧坂',
  '藤坂',
  '炭团坂',
  '切通坂',
  '御殿坂',
  '胸突坂',
  '无缘坂',
  '寺坂',
  '观音坂',
  '大银杏坂',
  '茶木坂',
];
const OLD = [
  '旧道',
  '本村道',
  '庚申通',
  '地藏通',
  '水车道',
  '玉木通',
  '薮下通',
  '镰仓古道',
  '一本杉通',
  '上水通',
  '荒玉道',
  '郷社道',
  '梅屋敷通',
  '宿场通',
  '御岳道',
  '八幡通',
  '桑畑道',
  '六所道',
  '权现道',
  '钟楼通',
];
const GREEN = [
  '暗渠绿道',
  '蛇崩绿道',
  '乌山绿道',
  '桃园川绿道',
  '藤川绿道',
  '萤绿道',
  '蓝染绿道',
  '猫川小径',
  '芹泽绿道',
  '柳濑绿道',
  '泷之川绿道',
  '小泽绿道',
];
const YOKO = ['吞兵卫横丁', '灯笼横丁', '回忆横丁', '月光小路', '狸小路', '三角小路', '鳗鱼横丁', '风铃小路'];
export const NAMES = { SHOP, SLOPE, OLD, GREEN, YOKO };
export const nameOf = (kind, ...seed) =>
  NAMES[kind][Math.floor(hash01(...seed, kind.length * 31) * NAMES[kind].length)];
