// Pictures for the video walls (M.SCREEN) and the shader function that plays them.
//   makeScreenAtlas()  (exported by signs.js) 2048 x 1024 texture: 8 landscape pictures of 512 x 256 (upper half), 8 portrait ones of 256 x 512 (lower half)
//   SCREEN_GLSL        vec3 screenColor(sampler2D atlas, vec2 uv, vec3 vp, float seed, float time)
//                      uv 0..1 over the wall with v = 1 at the top, vp VIEW position (vVP; world positions are too coarse far out), seed 0..255 -> sRGB colour.
//                      Finds the proportions of the wall itself, repeats and crops the picture instead of stretching it by more than a fifth, changes the
//                      picture every 7 to 12 s with a wipe, shows LED dots from close by and fades them out with distance.
import {
  rect,
  rr,
  disc,
  shape,
  line,
  grad,
  star,
  icon,
  text,
  name,
  nameV,
  rays,
  dots,
  waveLine,
  arrow,
  light,
} from './signs-draw.js';

export const SCREEN_W = 2048,
  SCREEN_H = 1024;
const skyline = (x, c, W, y, n, seed, win) => {
  for (let k = 0; k < n; k++) {
    const w = W / n,
      h = 18 + ((k * k * 7 + k * 29 + seed * 31) % 53) * 1.3;
    rect(x, c, k * w, y - h, w - 2, h + 60);
    if (win) for (let j = 0; j < h - 12; j += 12) rect(x, win, k * w + 4 + ((j + k * 5) % 3) * 4, y - h + 6 + j, 4, 5);
  }
};

const LAND = [
  // 512 x 256
  (x) => {
    grad(x, '#ffd45c', '#ff8f3f', 0, 0, 512, 256);
    rays(x, '#ffe58f', 370, 130, 420, 20);
    disc(x, '#fff6d8', 370, 130, 104);
    icon(x, 'orange', 370, 130, 190, '#fb8433', '#5bb36a', '#ffd9a0');
    name(x, '夏日果汁', 20, 270, 92, 66, 'hu', '#ffffff', { ow: 12, oc: '#c2452a' });
    text(x, 'FRESH EVERY DAY', 145, 156, 240, 28, 'lat', '#7a3214');
    rr(x, '#c2452a', 40, 186, 210, 40, 20);
    text(x, '新登场', 145, 206, 180, 28, 'hei', '#fff6d8');
  },
  (x) => {
    grad(x, '#4faeea', '#c8ecfb', 0, 0, 512, 256);
    disc(x, '#ffd86b', 104, 116, 56);
    icon(x, 'cloud', 150, 148, 120, '#ffffff', '#ffffff00');
    text(x, '28°', 330, 104, 220, 130, 'lat', '#ffffff');
    text(x, '霁海都 晴 南风二级', 340, 188, 300, 30, 'hei', '#1f4f8f');
    rect(x, '#1f6fd6', 0, 220, 512, 36);
    text(x, '明日 27°  ·  后日 29°  ·  浪高 0.5 m', 256, 238, 480, 21, 'hei', '#ffffff');
  },
  (x) => {
    grad(x, '#2b55b8', '#7fb8ee', 0, 0, 512, 256);
    skyline(x, '#dcecf8', 512, 190, 22, 3);
    disc(x, '#fbdcc8', 388, 122, 34);
    shape(x, '#34507a', [330, 214, 346, 168, 388, 156, 430, 168, 446, 214]);
    x.beginPath();
    x.arc(388, 112, 37, 3, 6.4);
    x.fillStyle = '#4a3a3a';
    x.fill();
    rr(x, '#e8483f', 20, 20, 166, 42, 6);
    text(x, '霁海新闻', 103, 41, 150, 32, 'hei', '#ffffff');
    rect(x, '#fbfaf5', 0, 206, 512, 50);
    rect(x, '#e8483f', 0, 206, 88, 50);
    text(x, '速报', 44, 231, 80, 32, 'hei', '#ffffff');
    text(x, '湾岸线新匝道今日通车 樱川花期将至', 298, 231, 400, 27, 'hei', '#26304f');
  },
  (x) => {
    grad(x, '#26306a', '#c86fb0', 0, 0, 512, 256);
    for (let k = 0; k < 46; k++) disc(x, '#ffffff', (k * 97) % 512, (k * 53) % 170, 1 + (k % 3));
    disc(x, '#ffb56b', 402, 236, 130);
    disc(x, '#ffd59a', 380, 250, 116);
    icon(x, 'rocket', 384, 96, 130, '#ffffff', '#e8483f', '#4faeea', 0.5);
    name(x, '星之渡', 20, 290, 104, 86, 'wei', '#fff3c8');
    text(x, 'THE FERRYMAN OF STARS', 155, 170, 270, 20, 'lat', '#ffffff');
    text(x, '本周五上映', 155, 212, 250, 32, 'hei', '#ffe46b');
  },
  (x) => {
    rect(x, '#8fd9c8', 0, 0, 512, 256);
    dots(x, '#a9e6d8', 0, 0, 512, 256, 44, 9);
    icon(x, 'cat', 150, 146, 250, '#fff6e4', '#fff', '#3f4660');
    disc(x, '#f7a9b8', 74, 182, 15);
    disc(x, '#f7a9b8', 226, 182, 15);
    rr(x, '#ffffff', 290, 40, 204, 150, 34);
    shape(x, '#ffffff', [262, 146, 304, 104, 304, 150]);
    name(x, '喵?', 300, 484, 96, 92, 'hu', '#e0527f');
    text(x, '猫咪日 2.22', 392, 160, 180, 26, 'hei', '#3f4660');
    icon(x, 'paw', 440, 226, 44, '#ffffff');
    icon(x, 'paw', 380, 218, 36, '#ffffff');
  },
  (x) => {
    grad(x, '#5fb0f0', '#ddf1fb', 0, 0, 512, 160);
    icon(x, 'cloud', 420, 52, 100, '#ffffff', '#ffffff00');
    shape(x, '#5ba35a', [250, 160, 320, 92, 372, 118, 420, 80, 512, 160]);
    shape(x, '#8cc66e', [220, 160, 300, 126, 400, 140, 512, 124, 512, 160]);
    waveLine(x, '#2f8fe0', 156, 512, 256, 128, 5);
    waveLine(x, '#4faaec', 190, 512, 256, 90, 6, 1);
    waveLine(x, '#1f6fd6', 226, 512, 256, 110, 6, 2);
    icon(x, 'ship', 366, 168, 130, '#ffffff', '#e5522f', '#2f6fd0');
    name(x, '虹岛航线', 16, 270, 66, 60, 'you', '#ffffff', { ow: 10, oc: '#1f5fa8' });
    text(x, '每二十分钟一班', 140, 122, 240, 28, 'hei', '#1f4f8f');
  },
  (x) => {
    grad(x, '#3a2680', '#f06aa0', 0, 0, 512, 256);
    for (let k = 0; k < 7; k++)
      shape(x, k & 1 ? '#8f6ad8' : '#ff9ac0', [
        k * 86 - 10,
        0,
        k * 86 + 14,
        0,
        256 + (k - 3) * 130,
        256,
        256 + (k - 3) * 130 - 60,
        256,
      ]);
    for (let k = 0; k < 40; k++) {
      const h = 20 + 46 * Math.abs(Math.sin(k * 0.7) * Math.cos(k * 0.21));
      disc(x, '#26204f', k * 13, 256 - h * 0.4, 12);
      if (k % 4 === 1) rect(x, '#26204f', k * 13 - 3, 256 - h, 6, h);
    }
    icon(x, 'mic', 420, 90, 120, '#fff6d8', '#26204f', '#f06aa0');
    name(x, '海风音乐节', 14, 356, 76, 72, 'hei', '#ffffff', { ow: 10, oc: '#3a2680' });
    text(x, 'UMIKAZE LIVE  7.26 - 7.28', 186, 146, 330, 28, 'lat', '#ffe46b', { ow: 6, oc: '#3a2680' });
  },
  (x) => {
    rect(x, '#fbfaf5', 0, 0, 512, 256);
    rect(x, '#8ac43f', 0, 0, 512, 60);
    text(x, '环状线 正常运行', 256, 31, 460, 38, 'hei', '#ffffff');
    line(x, '#8ac43f', 14, [40, 132, 472, 132]);
    ['中央', '银汐', '鹤崎', '坂谷', '西京'].forEach((t, k) => {
      const u = 56 + k * 100;
      disc(x, '#26304f', u, 132, 15);
      disc(x, k === 2 ? '#e8483f' : '#ffffff', u, 132, 10);
      text(x, t, u, 174, 92, 32, 'hei', '#26304f');
    });
    text(x, '下一班 3 分钟', 170, 226, 280, 32, 'hei', '#1f6fd6');
    arrow(x, '#e8483f', 440, 226, 24);
  },
];
const PORT = [
  // 256 x 512
  (x) => {
    grad(x, '#fbd9e3', '#fff6ec', 0, 0, 256, 512);
    disc(x, '#ffffff', 128, 232, 112);
    icon(x, 'dress', 128, 236, 220, '#e0527f', '#ffd86b', '#ffffff');
    icon(x, 'hat', 128, 92, 120, '#f2d08a', '#e0527f');
    name(x, '夏装上市', 14, 242, 412, 58, 'song', '#8f2750');
    text(x, 'SUMMER COLLECTION', 128, 468, 224, 24, 'ser', '#8f2750');
  },
  (x) => {
    grad(x, '#2b3a66', '#7c6fc0', 0, 0, 256, 512);
    rays(x, '#5a5fae', 128, 220, 420, 26);
    icon(x, 'gem', 128, 220, 180, '#bfe8fb', '#fff', '#5c9fd8');
    star(x, '#ffffff', 196, 138, 4, 34, 7);
    star(x, '#ffffff', 58, 290, 4, 24, 5);
    name(x, '永恒之光', 16, 240, 400, 54, 'song', '#fff3c8');
    text(x, 'LUMIERE', 128, 456, 200, 34, 'ser', '#ffffff');
    text(x, '银汐百货 2F', 128, 62, 200, 28, 'hei', '#ffffff');
  },
  (x) => {
    grad(x, '#4fc3d8', '#d8f5ee', 0, 0, 256, 512);
    disc(x, '#fff0a8', 220, 90, 66);
    rr(x, '#26304f', 62, 90, 132, 250, 22);
    grad(x, '#ff9ac0', '#6a4bc0', 72, 104, 112, 222);
    icon(x, 'rabbit', 128, 214, 110, '#ffffff', '#fff', '#6a4bc0');
    name(x, '兔子手机', 14, 242, 394, 58, 'hu', '#1f4f8f');
    text(x, 'NEW  5 COLORS', 128, 452, 220, 30, 'lat', '#e0527f');
  },
  (x) => {
    grad(x, '#1f2f66', '#5a5fae', 0, 0, 256, 512);
    [
      [80, 120, '#ffd86b', 74],
      [186, 200, '#ff8fb4', 62],
      [64, 270, '#8fe3f2', 50],
    ].forEach(([u, v, c, r]) => {
      for (let k = 0; k < 16; k++) {
        const a = k * 0.3927;
        line(x, c, 4, [
          u + Math.cos(a) * r * 0.3,
          v + Math.sin(a) * r * 0.3,
          u + Math.cos(a) * r * 0.8,
          v + Math.sin(a) * r * 0.8,
        ]);
        disc(x, light(c, 0.5), u + Math.cos(a) * r, v + Math.sin(a) * r, 4);
      }
    });
    nameV(x, '花火大会', 196, 262, 420, 46, 'xing', '#ffffff');
    text(x, '8.12', 78, 370, 130, 64, 'imp', '#ffe46b');
    skyline(x, '#16204a', 256, 506, 12, 5, '#ffe08a');
  },
  (x) => {
    rect(x, '#e8483f', 0, 0, 256, 512);
    rays(x, '#f2643d', 128, 300, 420, 24);
    icon(x, 'ramen', 128, 316, 230, '#fff3d6', '#ffd23f', '#8e1f2a');
    name(x, '小熊拉面', 12, 244, 86, 60, 'hei', '#fff8ec', { ow: 10, oc: '#8e1f2a' });
    text(x, '浓汤 · 粗面 · 大碗', 128, 146, 224, 28, 'hei', '#ffd23f');
    rr(x, '#ffd23f', 34, 436, 188, 52, 26);
    text(x, '¥ 780', 128, 462, 160, 42, 'imp', '#8e1f2a');
  },
  (x) => {
    rect(x, '#26304f', 0, 0, 256, 512);
    const c = ['#6fe7f2', '#ff7fa8', '#ffe27a', '#8df0b4'];
    for (let j = 0; j < 4; j++)
      for (let k = 0; k < 4; k++)
        icon(x, 'invader', 38 + k * 60, 130 + j * 56, 48, c[(j + (k & 1)) % 4], c[0], '#26304f');
    name(x, '像素天堂', 14, 242, 56, 56, 'black', '#ffffff');
    rect(x, '#8df0b4', 104, 430, 48, 14);
    rect(x, '#8df0b4', 122, 414, 12, 18);
    rect(x, '#ffe27a', 126, 360, 4, 26);
    text(x, 'HI-SCORE 072600', 128, 480, 224, 26, 'mono', '#ffe27a');
  },
  (x) => {
    grad(x, '#9fd6f6', '#fff0f4', 0, 0, 256, 512);
    shape(x, '#8cb4dc', [0, 392, 90, 270, 150, 330, 256, 392]);
    shape(x, '#ffffff', [66, 303, 90, 270, 118, 298, 100, 306, 88, 296]);
    rect(x, '#8cc66e', 0, 390, 256, 122);
    for (const [u, v, r] of [
      [30, 40, 74],
      [110, 20, 88],
      [200, 46, 60],
      [244, 120, 48],
      [70, 90, 46],
    ])
      disc(x, '#f7c6d6', u, v, r);
    for (let k = 0; k < 26; k++)
      icon(
        x,
        'sakura',
        (k * 83) % 256,
        (k * 61) % 420,
        18 + (k % 4) * 6,
        k & 1 ? '#f2a9c0' : '#ffffff',
        '#f2c33c',
        '#fff',
        k,
      );
    nameV(x, '春之霁海', 128, 150, 430, 66, 'xing', '#b5386f', { ow: 8, oc: '#ffffff' });
    text(x, 'SAKURA WEEK', 128, 468, 220, 30, 'lat', '#ffffff');
  },
  (x) => {
    grad(x, '#5fb0f0', '#e6f5fc', 0, 0, 256, 512);
    icon(x, 'cloud', 60, 150, 110, '#ffffff', '#ffffff00');
    rect(x, '#d8e2ea', 96, 150, 92, 290);
    rect(x, '#b5c9dc', 162, 150, 26, 290);
    for (let k = 0; k < 16; k++) {
      rect(x, '#7fb2e0', 102, 162 + k * 17, 54, 9);
      rect(x, '#6a9fd0', 166, 162 + k * 17, 18, 9);
    }
    rect(x, '#8cc66e', 0, 436, 256, 76);
    for (let k = 0; k < 7; k++) disc(x, k & 1 ? '#6fb45c' : '#5ba35a', 14 + k * 40, 430, 22);
    name(x, '湾岸之塔', 12, 244, 60, 58, 'song', '#1f4f8f');
    text(x, 'TOWER RESIDENCE', 128, 110, 220, 22, 'lat', '#1f4f8f');
    text(x, '全室海景 预约参观', 128, 486, 236, 28, 'hei', '#174236');
  },
];

export function drawScreens(x) {
  const cell = (fn, a, b, w, h) => {
    x.setTransform(1, 0, 0, 1, a, b);
    x.save();
    x.beginPath();
    x.rect(0, 0, w, h);
    x.clip();
    try {
      fn(x);
    } catch (e) {
      console.warn('screen picture: ' + e.message);
      rect(x, '#4faeea', 0, 0, w, h);
    }
    x.restore();
  };
  LAND.forEach((fn, k) => cell(fn, (k % 4) * 512, (k >> 2) * 256, 512, 256));
  PORT.forEach((fn, k) => cell(fn, k * 256, 512, 256, 512));
}

export const SCREEN_GLSL = /* glsl */ `
float scrHash(float a,float b){ return fract(sin(a*12.9898+b*78.233)*43758.5453); }
vec3 scrPick(sampler2D t,vec2 q,float n,bool land,vec4 gr){ // one picture, q 0..1 with y downwards
  vec2 size=land?vec2(.25,.25):vec2(.125,.5), org=land?vec2(mod(n,4.)*.25,floor(n/4.)*.25):vec2(n*.125,.5); vec2 gx=gr.xy*size,gy=gr.zw*size;
  float px=max(length(gx*vec2(2048.,1024.)),length(gy*vec2(2048.,1024.))); float k=min(1.,16./max(px,1e-4)); vec2 pad=vec2(min(px,16.)+1.)/vec2(2048.,1024.);
  return textureGrad(t,org+clamp(q*size,pad,size-pad),gx*k,gy*k).rgb; }
vec3 screenColor(sampler2D t,vec2 uv,vec3 vp,float seed,float time){
  vec2 ux=dFdx(uv),uy=dFdy(uv); vec3 px=dFdx(vp),py=dFdy(vp); float det=ux.x*uy.y-ux.y*uy.x; det=abs(det)<1e-12?1e-12:det;
  vec2 sz=clamp(vec2(length(px*uy.y-py*ux.y),length(py*ux.x-px*uy.x))/abs(det),vec2(.2),vec2(400.)); // wall size in metres
  float A=exp2(floor(log2(sz.x/sz.y)*12.+.5)/12.); // in steps: derivative noise must not move the picture
  bool land=A>.95; float want=land?2.:.5; vec2 rep=max(vec2(1.),floor(vec2(A/want,want/A)+.5)); // square walls show two pictures
  vec2 g=vec2(uv.x,1.-uv.y)*rep, id=min(floor(g),rep-1.), f=g-id; float a=A*rep.y/rep.x; want=clamp(a,want*.82,want*1.22); vec2 cr=a>want?vec2(1.,want/a):vec2(a/want,1.);
  float T=7.+mod(seed,6.), s=time/T+seed*.37, k=floor(s), e=(s-k)*T, sh=dot(id,vec2(3.,5.))+floor(seed*.5);
  vec2 q=.5+(f-.5)*cr*(1.-.02*sin(time*.5+seed)); vec4 gr=vec4(ux*vec2(1.,-1.)*rep*cr,uy*vec2(1.,-1.)*rep*cr);
  float n0=mod(k*3.+sh+floor(3.*scrHash(k,seed)),8.), n1=mod((k-1.)*3.+sh+floor(3.*scrHash(k-1.,seed)),8.); // neighbours in time always differ
  float w=smoothstep(0.,.9,e)*1.2-.1; float m=1.-smoothstep(w-.06,w+.06,mod(k,2.)<.5?f.x:f.y);
  vec3 c=mix(scrPick(t,q,n1,land,gr),scrPick(t,q,n0,land,gr),m);
  vec2 led=f*(land?vec2(128.,64.):vec2(64.,128.)),lw=vec2(length(gr.xz),length(gr.yw))/cr*(land?vec2(128.,64.):vec2(64.,128.)); float fw=max(lw.x,lw.y); vec2 d=abs(fract(led)-.5); // LED modules
  float grid=1.-smoothstep(.30,.30+max(fw,.2),max(d.x,d.y))*.06; return c*mix(grid,.975,smoothstep(.12,.32,fw)); }`;
