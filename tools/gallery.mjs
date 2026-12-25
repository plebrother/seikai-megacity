// Acceptance pictures: every view of tools/views.json (and its evening and night versions) as shots/gallery/<name>.jpg plus contact sheets with Chinese captions (sheet_1.jpg ...).
//   node tools/gallery.mjs [--data data] [--out shots/gallery] [--only bay,port] [--w 1920 --h 1080] [--hours 1]     --hours 1: also the evening and night list
//        --part 1/3: only every third view, without the contact sheets (three of these can run at the same time); then --sheets 1: only the contact sheets
// Views close to the ground take their camera from the film (src/systems/tour.shots.js), which plans it from the data: they still fit when a new build has moved streets and houses.
import fs from 'node:fs';
import path from 'node:path';
import { openPage } from './lib/page.mjs';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  out = arg('out', 'shots/gallery'),
  only = arg('only')?.split(','),
  data = arg('data', ''),
  V = JSON.parse(fs.readFileSync(new URL('./views.json', import.meta.url), 'utf8')),
  W = +arg('w', 1920),
  H = +arg('h', 1080);
/** The great weir of the Sumikawa with its gates and its foam: the shot of the film passes over a small one. */

/** view: [film shot, share of its length, hour]; x-ray view with 1 at the end. `metro` exists only here. */
const FILM = {
  river: ['river', 0.52, 14.3],
  highway: ['expressway', 0.5, 15.4],
  stairs: ['stairs', 0.35, 17],
  arcade: ['arcade', 0.5, 19.8],
  neon_street: ['neon', 0.45, 20.5],
  skywalks: ['canyon', 0.4, 17.4],
  interchange: ['knot', 0.5, 15.1],
  metro: ['metro', 0.6, 22, 1],
};
const ZH = {
  bay: '湾岸全景',
  ref: '海岸与超高层',
  cbd_air: '丸台商务区',
  cbd_street: '丸台街口',
  sakaya: '坂谷',
  saikyo: '西京新都心',
  oldtown: '藏造老街',
  cape: '鹭湾与狮子岭',
  hillside: '山坡住宅',
  danchi: '绿之台团地',
  industry: '滨见工业带',
  port: '东浜港',
  airport: '霁海机场',
  river: '澄川',
  suburb: '郊外新市镇',
  dam: '澄川大坝',
  mountain: '苍岳群山',
  island: '虹岛',
  highway: '高架高速',
  farm: '田代农田',
  terminal: '澄川河口',
  westcoast: '西海岸',
  castle: '霁海城',
  civic: '霞城官厅街',
  commercial: '坂谷商业区',
  tower_town: '塔下',
  homes: '低层住宅区',
  midrise: '中层住宅区',
  towers: '晴海高层住宅',
  waterfront: '深渠水岸',
  vertical: '竖向之城',
  hill_poor: '崖下坡屋',
  poor: '灰町',
  temple_town: '谷寺寺町',
  onsen: '汤守温泉',
  resort: '虹岛度假区',
  campus: '学园都市',
  tea: '茶山',
  lantern_alley: '灯笼小巷',
  home_street: '住宅小路',
  shop_corner: '商店街角',
  neon_street: '霓虹街',
  neon_air: '电气町夜景',
  evening_air: '黄昏的坂谷',
  cranes: '岸边集装箱起重机',
  apron: '停机坪',
  interchange: '立体交叉',
  weir: '河堰',
  cherry_river: '樱花河岸',
  temple: '云见寺',
  arcade: '拱廊商店街',
  neon_square: '歌门广场',
  ferris: '虹岛摩天轮',
  tower_night: '霁海塔夜景',
  skywalks: '空中步道',
  paddies: '晨雾水田',
  crossing: '坂谷十字路口',
  stairs: '石阶',
  metro: '地下铁道透视',
};
const LATE = [
    ['bay', 18.2],
    ['cbd_air', 18.4],
    ['sakaya', 21],
    ['cbd_street', 21],
    ['oldtown', 20.4],
    ['hk_street', 21],
    ['island', 19.2],
    ['highway', 21],
  ],
  L = [];
for (const [id, q] of [...Object.entries(V), ['metro', null]]) if (!only || only.includes(id)) L.push([id, q, id]);
if (arg('hours'))
  for (const [id, h] of LATE)
    if (V[id] && (!only || only.includes(id))) L.push([`${id}_${Math.round(h)}h`, [...V[id].slice(0, 6), h], id]);
fs.mkdirSync(out, { recursive: true });
const part = arg('part')?.split('/').map(Number),
  sheets = !!arg('sheets'),
  { page, logs, close, failed } = await openPage(
    sheets ? 'lab.html?blank=1' : 'index.html' + (data ? '?data=' + data : ''),
    { w: W, h: H, timeout: 240000 },
  );
if (failed) {
  console.log(logs.join('\n'));
  await close();
  process.exit(1);
}
if (!sheets) await page.addStyleTag({ content: '.mx-p{display:none!important}' }); // the panel of the x-ray view stays out of the pictures
for (const [id, v, base] of sheets ? [] : L.filter((_, i) => !part || i % part[1] === part[0] - 1)) {
  const film = FILM[base],
    late = id !== base;
  const note = await page.evaluate(
    async ([q, film, hour]) => {
      const a = window.__app;
      let r = '';
      if (film) {
        const i = a.tour?.list?.findIndex((s) => s.id === film[0]) ?? -1,
          s = i < 0 ? null : await a.tour.plan(i, 1),
          o = {};
        if (s?.track) {
          s.track.at(s.T * film[1], o);
          q = [o.x, o.y, o.z, o.yaw, o.pitch, o.fov, hour ?? film[2]];
        } else r = 'no film camera';
      }
      if (!q) return 'left out: ' + r;
      a.metro?.setXray?.(!!film?.[3], { instant: true });
      a.setView({ x: q[0], y: q[1], z: q[2], yaw: q[3], pitch: q[4], fov: q[5] || 50, hour: q[6] ?? 12.6 });
      await a.settle(60000);
      return r;
    },
    [v, film, late ? v[6] : null],
  );
  if (/^left/.test(note)) {
    console.log(id, note);
    continue;
  }
  await page.screenshot({ path: `${out}/${id}.jpg`, type: 'jpeg', quality: 90 });
  console.log('saved', id, note);
}
const errs = await page.evaluate(() => ({ build: window.__app?.pool?.errors?.slice(0, 8), sys: window.__app?.errors }));
if (errs.build?.length || errs.sys) console.log(JSON.stringify(errs).slice(0, 900));
if (logs.length) console.log(logs.slice(0, 6).join('\n').slice(0, 900));
// contact sheets, 16 pictures each
const done = L.filter(([id]) => fs.existsSync(`${out}/${id}.jpg`)),
  per = 16,
  cap = (id, base) => (ZH[base] || base) + (id === base ? '' : ' ' + id.slice(base.length + 1).replace('h', ':00'));
await page.goto('about:blank');
await page.setViewportSize({ width: 2400, height: 300 });
for (let k = 0; !only && !part && k < done.length; k += per) {
  const T = done.slice(k, k + per);
  await page.setContent(
    `<style>*{box-sizing:border-box}body{margin:0;padding:24px;background:#f4f8fb;display:grid;grid-template-columns:repeat(4,1fr);gap:20px 18px;font:600 24px "Microsoft YaHei",sans-serif;color:#1d2a3a}img{width:100%;display:block;border-radius:6px;margin-bottom:8px}</style>${T.map(([id, , b]) => `<div><img src="data:image/jpeg;base64,${fs.readFileSync(`${out}/${id}.jpg`).toString('base64')}">${cap(id, b)}</div>`).join('')}`,
    { timeout: 120000 },
  );
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
  const f = path.join(out, `sheet_${k / per + 1}.jpg`);
  await page.screenshot({ path: f, type: 'jpeg', quality: 86, fullPage: true });
  console.log('saved', f);
}
await close();
