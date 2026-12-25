// Puts the numbers of a world into README.md, between the marks <!-- numbers --> and <!-- /numbers -->.
//   node --max-old-space-size=8000 tools/numbers.mjs --build build --data public/data --json build/numbers.json && node tools/readme.mjs [--json build/numbers.json]
import fs from 'node:fs';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  N = JSON.parse(fs.readFileSync(arg('json', 'build/numbers.json'), 'utf8')),
  n = (v) => Math.round(v).toLocaleString('en-US'),
  s = N.streets,
  r = N.rail,
  b = N.buildings,
  w = N.water,
  a = N.addons,
  st = (k) => s.structuresKm[k] || { pieces: 0, km: 0 },
  z = N.zonesKm2,
  urban = [
    'CBD',
    'COMMERCIAL',
    'MIXED',
    'RES_HIGH',
    'RES_MID',
    'RES_LOW',
    'DANCHI',
    'OLDTOWN',
    'POOR',
    'HILLSIDE',
    'VERTICAL',
    'SUBURB',
    'INDUSTRIAL',
    'PORT',
    'TECH',
    'CIVIC',
    'HERITAGE',
    'RESORT',
    'WATERFRONT',
    'AIRPORT',
  ].reduce((t, k) => t + (z[k] || 0), 0);
const rows = [
  ['范围', `48 × 48 公里（2,304 平方公里），其中城市用地约 ${n(urban)} 平方公里；98 个区，${N.plan.landmarks} 处地标`],
  ['建筑', `${n(b.count)} 栋，${b.typesUsed} 种参数化建筑；${n(b.above150m)} 栋超过 150 米`],
  [
    '道路',
    `车行道 ${n(s.carKm)} 公里，步行街与步道 ${n(s.footKm)} 公里，台阶 ${n(s.stairs)} 处；路口 ${n(s.junctions)} 个，其中信号灯路口 ${n(s.signals)} 个`,
  ],
  [
    '高速与立体交通',
    `高速公路 ${n(s.byClassKm.EXPRESSWAY / 2)} 公里（上下行分开），匝道 ${n(s.byClassKm.RAMP)} 公里，高架路面 ${n(st('V').km)} 公里，桥梁 ${n(st('B').pieces)} 座，隧道与地道 ${n(st('T').pieces + st('U').pieces)} 处，收费站 ${n(a.tolls)} 处，过街天桥 ${n(a.footbridges)} 座`,
  ],
  [
    '轨道',
    `${r.lines} 条线路共 ${n(r.km)} 公里，停靠站 ${n(r.stops)} 个（地铁 ${r.kinds.metro.lines} 条 ${n(r.kinds.metro.km)} 公里），铁路道口 ${n(s.levelCrossings)} 处`,
  ],
  [
    '水系',
    `河流 ${w.kinds.river.n} 条 ${n(w.kinds.river.km)} 公里，溪流 ${w.kinds.stream.n} 条 ${n(w.kinds.stream.km)} 公里，运河 ${w.kinds.canal.n} 条 ${n(w.kinds.canal.km)} 公里，湖泊水库 ${w.lakes} 个，堰坝、跌水、船闸等 ${n(Object.values(w.structures).reduce((t, v) => t + v, 0))} 处`,
  ],
  [
    '街道生活',
    `空中步道网 ${n(a.walkwayNetworks)} 处，街角公园与绿地 ${n(a.smallParks)} 处，道路施工 ${n(a.roadworks)} 处，路边停靠与摊位等 ${n(a.kerbGroups)} 组`,
  ],
];
let t = fs.readFileSync('README.md', 'utf8');
const A = '<!-- numbers -->',
  B = '<!-- /numbers -->',
  i = t.indexOf(A),
  j = t.indexOf(B);
if (i < 0 || j < 0) throw new Error('README.md has no marks for the numbers');
t =
  t.slice(0, i + A.length) +
  '\n| | |\n|---|---|\n' +
  rows.map((q) => `| ${q[0]} | ${q[1]} |`).join('\n') +
  '\n' +
  t.slice(j);
fs.writeFileSync('README.md', t);
console.log(rows.map((q) => q.join(': ')).join('\n'));
