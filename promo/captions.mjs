// Times and words of the captions, tied to the pieces of the path: node promo/captions.mjs [clean] > file.json. clean: nothing but the length, for the version without words (it only fades out at the end).
import { make } from './film.mjs';
const f = make(),
  M = f.mark,
  U = f.under,
  L = [],
  put = (t, T, kind, text = '', sub = '', o = {}) =>
    L.push({ t0: +t.toFixed(3), t1: +(t + T).toFixed(3), kind, text, sub, ...o }),
  place = (part, dt, text, sub = '', T = 2.1) => put(M[part] + dt, T, 'place', text, sub);
put(0.7, 2.8, 'line', '程序内实机画面　一镜到底');
place('orbit', 0.2, '鱼市前站');
place('slide', 2.6, '崖下');
place('out', 2.9, '湾仔町　鹭湾');
place('neon', -0.2, '鹭湾・千德里');
put(M.coast - 0.9, 2.7, 'place', '刚才看到的，只是这一条海岸');
put(M.title - 0.6, 3, 'city', '霁海都', '48 × 48 公里');
place('round', 5, '地铁透视', '8 条线路，列车按时刻表运行', 2.8);
place('under', U.when(2), '北丸门站');
place('under', U.when(18), '辰巳口站');
place('under', U.when(28), '中央站');
place('skyline', -0.5, '丸台商务区');
place('tower', -0.4, '霁海塔', '333 米');
place('castle', -0.4, '霁海城');
place('spire', -0.4, '云顶塔', '634 米');
place('temple', -0.4, '云见寺');
place('opera', -0.4, '潮音歌剧院');
place('ferris', -0.4, '虹岛乐园');
place('bridge', -0.4, '海虹大桥');
place('plane', -0.2, '霁海国际机场');
for (const [k, n] of [
  ['resort', '虹岛'],
  ['hai', '灰町市场'],
  ['danchi', '大岛团地'],
  ['kame', '龟泽'],
  ['arcade', '押川商店街'],
  ['kura', '仓里'],
  ['onsen', '汤守温泉街'],
  ['london', '白庭'],
  ['cbd', '丸台路'],
  ['denki', '电气町'],
  ['sakaya', '坂谷夜市'],
  ['kamon', '歌门'],
])
  place(k, 0.1, n);
const e = M.end + 0.2,
  N = [
    ['2,730,416', '栋建筑'],
    ['586', '种建筑设计'],
    ['505', '列列车'],
    ['7,536', '个红绿灯路口'],
    ['8', '条地铁线'],
    ['48 × 48', '公里'],
  ];
put(e, f.t - e, 'dim');
N.forEach(([a, b], i) => {
  const t = e + 0.3 + i * 0.16;
  put(t, f.t - t, 'num', a, b, { x: 440 + (i % 3) * 360, y: i < 3 ? 380 : 540 });
});
put(e + 1.5, f.t - e - 1.5, 'note', '地形、河流、道路、铁路和建筑全部由代码生成，没有下载任何模型或贴图', '', {
  y: 690,
});
console.log(JSON.stringify({ T: f.t, list: process.argv[2] === 'clean' ? [] : L }, null, 1));
