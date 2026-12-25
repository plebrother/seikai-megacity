// The interface: bar (time of day, modes, quality), places panel with search and card, status card (compass, height, clock), help, hint,
// keyboard. Every button calls the public interface of the other systems and is hidden while its system is missing.
//   app.ui.show(place, fly)  app.ui.hidden  app.ui.hide(on)  app.ui.selected  app.ui.toast(text, seconds)
// With ?shot the interface stays away unless ?ui=1.
import { h, icon, root, shield, setText, setAttr, store, running, visible } from '../ui/dom.js';
import { places, search, viewOf, zoneName } from '../ui/places.js';
import { zoneMap, hex } from '../ui/mapdata.js';
import { labels } from '../ui/labels.js';
import { streets } from '../ui/streets.js';
import { flyTo, flyStep, stopFly } from '../ui/fly.js';
import { zoneOf } from '../../core/constants.js';
const TIMES = [
    ['day', '昼', 12.6, '白昼（1）'],
    ['evening', '夕', 18.2, '黄昏（2）'],
    ['night', '夜', 21, '夜晚（3）'],
  ],
  LEVELS = [
    ['auto', '自动'],
    ['high', '高'],
    ['medium', '中'],
    ['low', '低'],
  ],
  CLOCK = 900;
const KEYS = [
  ['1 2 3', '昼 / 夕 / 夜'],
  ['T', '自动巡游'],
  ['G', '街头漫步'],
  ['Z', '分区图'],
  ['X', '地铁透视'],
  ['M', '大地图'],
  ['/', '搜索地点'],
  ['L', '地标与街道名称'],
  ['B', '天气：晴 花吹雪 阴 雨 雪'],
  ['N', '环境声音'],
  ['H', '隐藏界面（截图）'],
  ['?', '本帮助'],
];
const MOVE = [
    ['拖动', '绕光标处转动'],
    ['右键拖动', '平移'],
    ['滚轮', '向光标缩放'],
    ['双击', '飞往该处'],
    ['W A S D', '飞行（方向键亦可）'],
    ['Q / E', '下降 / 上升'],
    ['Shift', '加速'],
    ['R', '转向正北'],
    ['C', '跟车兜风，再按换视角'],
    ['点击地标名称', '查看介绍'],
    ['点击地图', '飞往该处'],
  ],
  TOUCH = [
    ['单指拖动', '平移'],
    ['双指', '缩放、旋转、俯仰'],
    ['双击', '飞往该处'],
    ['点按地标名称', '查看介绍'],
    ['点按地图', '飞往该处'],
  ];
const KINDS = {
  车站: 'station',
  站: 'station',
  chezhan: 'station',
  地标: 'landmark',
  dibiao: 'landmark',
  街区: 'district',
  jiequ: 'district',
}; // words of the tabs typed into the search field
const FOOT = [
  ['W A S D', '行走，Shift 跑步'],
  ['一直向前', '翻过矮栏、矮墙与台坎'],
  ['E', '上下车、上下楼梯'],
  ['V', '身后视角'],
  ['L', '锁定鼠标'],
];
const clock = (t) => {
  const m = Math.floor((((t % 24) + 24) % 24) * 60 + 0.01);
  return `${String((m / 60) | 0).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
export async function create(app) {
  if (!visible(app)) return null;
  const R = root(),
    lb = labels(app),
    town = streets(app),
    seen = {},
    touch = matchMedia('(pointer:coarse)').matches;
  let all = [],
    selected = null,
    hidden = false,
    zmap = null;
  zoneMap(app).then((z) => {
    zmap = z;
  });
  // ------------------------------------------------------------------ actions
  const setTime = (i) => {
    const t = app.tod;
    if (!t) return;
    t.speed = 0;
    const [, , hour] = TIMES[i];
    if (t.go) t.go(hour, 2.2);
    else t.setHour(hour);
  };
  /** Running state; a tour that the same click has just ended counts as running, so that the button switches it off. */
  const mode = (name) => {
      const v = running(app[name]);
      return v === undefined ? !!seen[name + 'Own'] : v;
    },
    was = (name) => mode(name) || performance.now() - (seen[name] || -1e9) < 350;
  const act = {
    tour() {
      const s = app.tour;
      if (!s) return;
      stopFly(app);
      if (was('tour')) {
        s.stop?.();
        seen.tourOwn = false;
      } else {
        if (mode('walk')) app.walk.leave?.();
        endToast();
        s.start?.();
        seen.tourOwn = true;
      }
      seen.tour = -1e9;
    },
    walk() {
      const s = app.walk;
      if (!s) return;
      stopFly(app);
      if (was('walk')) {
        s.leave?.();
        seen.walkOwn = false;
        endToast();
      } else {
        if (mode('tour')) app.tour.stop?.();
        app.traffic?.follow?.(null);
        s.enter?.();
        seen.walkOwn = true;
        toast(
          touch
            ? '左半屏拖动行走，右半屏拖动环顾 · 再点一次返回空中'
            : 'WASD 行走 · Shift 跑步 · E 乘车、上下楼梯 · 再按 G 返回空中',
          6,
        );
      }
      seen.walk = -1e9;
    },
    /** Along with the nearest car; once more: the next camera. Escape or a movement key ends it (traffic-ride.js). */
    car() {
      const t = app.traffic;
      if (!t?.follow) return;
      if (t.ride?.on) {
        const M = ['chase', 'driver', 'side', 'above'],
          i = (M.indexOf(t.ride.mode) + 1) % 4;
        t.follow(t.ride.i, M[i]);
        toast(['车后', '车内', '车旁', '俯视'][i], 1.4);
        return;
      }
      stopFly(app);
      if (mode('tour')) app.tour.stop?.();
      if (mode('walk')) app.walk.leave?.({ fly: false });
      toast(t.follow('near') ? '跟车 · 再按 C 换视角 · 拖动环顾 · Esc 结束' : '附近没有车辆，飞近街道再试', 4);
    },
    zones() {
      app.zones?.toggle();
    },
    metro() {
      const x = app.metro;
      if (!x) return;
      if (!x.xray) app.zones?.set(false);
      x.setXray(!x.xray);
      if (x.xray) {
        panel(false);
        x.overview?.();
      }
    },
    labels() {
      const v = bLabel._a['aria-pressed'] !== 'true';
      press(bLabel, v);
      store.set('labels', v ? 1 : 0);
    },
    map() {
      app.minimap?.toggle();
    },
  };
  app.metro?.onChange?.(() => {
    if (app.metro.xray) app.zones?.set(false);
  });
  // ------------------------------------------------------------------ bar
  const seg = (b, on = false) => {
    b.classList.add('seg');
    setAttr(b, 'aria-pressed', String(on));
    return b;
  };
  const tBtn = TIMES.map(([, zh, , tip], i) =>
      seg(h('button', { title: tip, 'aria-label': tip, text: zh, onclick: () => setTime(i) })),
    ),
    tool = (id, zh, key, f) =>
      seg(
        h('button.tool', {
          title: `${zh}（${key}）`,
          'data-id': id,
          html: icon(id) + `<span>${zh}</span>`,
          onclick: f,
        }),
      );
  const bTour = tool('tour', '自动巡游', 'T', act.tour),
    bWalk = tool('walk', '街头漫步', 'G', act.walk),
    bZones = tool('zones', '分区图', 'Z', act.zones),
    bMetro = tool('metro', '地铁透视', 'X', act.metro);
  const qBtn = LEVELS.map(([id, zh]) =>
      seg(
        h('button', {
          text: zh,
          'aria-label': '画质' + zh,
          onclick: () => {
            app.quality?.set(id);
            qPop(false);
          },
        }),
      ),
    ),
    qOpen = h('button.seg.tool.q-open', {
      title: '画质',
      'aria-expanded': 'false',
      html: icon('quality') + '<span>画质</span>',
      onclick: () => qPop(!qGroup.classList.contains('open')),
    }),
    qGroup = h('div.q-list', { role: 'group', 'aria-label': '画质' }, h('span.q-name', { text: '画质' }), ...qBtn),
    qWrap = h('div.group.q', { hidden: true }, qOpen, qGroup);
  const qPop = (v) => {
    qGroup.classList.toggle('open', v);
    setAttr(qOpen, 'aria-expanded', String(v));
  };
  addEventListener(
    'pointerdown',
    (e) => {
      if (!qWrap.contains(e.target)) qPop(false);
    },
    true,
  );
  const bHelp = h('button.seg.square', {
    title: '帮助（?）',
    'aria-label': '帮助',
    html: icon('help'),
    onclick: () => help(true),
  });
  const gTime = h('div.group.time', { role: 'group', 'aria-label': '时间' }, ...tBtn),
    gTools = h('div.group.tools', { role: 'group', 'aria-label': '模式' }, bTour, bWalk, bZones, bMetro),
    bar = shield(h('nav.bar', { 'aria-label': '控制栏' }, gTime, gTools, qWrap, h('div.group.more', {}, bHelp)));
  gTime.hidden = !app.tod;
  // ------------------------------------------------------------------ places
  const input = h('input', {
      type: 'search',
      placeholder: '搜索地点、车站、线路',
      'aria-label': '搜索地点，可用汉字或拼音',
      autocomplete: 'off',
      spellcheck: 'false',
      enterkeyhint: 'search',
    }),
    bFind = h('button.seg.square.find', {
      title: '搜索地点（/）',
      'aria-label': '搜索地点',
      'aria-expanded': 'false',
      html: icon('search'),
      onclick: () => {
        const v = !pan.classList.contains('open');
        panel(v);
        if (v) input.focus();
      },
    });
  const bLabel = seg(
      h('button.square', {
        title: '地标与街道名称（L）',
        'aria-label': '显示地标与街道名称',
        html: icon('label'),
        onclick: () => act.labels(),
      }),
      true,
    ),
    tabs = [
      ['landmark', '地标'],
      ['district', '街区'],
      ['station', '车站'],
    ].map(([id, zh]) =>
      h('button', {
        role: 'tab',
        'aria-selected': 'false',
        text: zh,
        onclick: () => {
          tab = id;
          input.value = '';
          fill();
        },
      }),
    ),
    listEl = h('ul', { 'aria-label': '地点' }),
    note = h('p.none', { text: '没有找到，试试拼音，或“海边”“夜景”“地铁”这样的词', hidden: true });
  const card = h('article.place', { hidden: true, 'aria-live': 'polite' }),
    pan = h(
      'div.panel.card',
      { role: 'region', 'aria-label': '地点' },
      h('div.tabs', { role: 'tablist' }, ...tabs),
      listEl,
      note,
    ),
    side = shield(h('div.side', {}, h('div.find-row', {}, bFind, h('div.field', {}, input), bLabel), pan, card));
  let tab = 'landmark',
    rows = [];
  function panel(v) {
    pan.classList.toggle('open', v);
    side.classList.toggle('open', v);
    setAttr(bFind, 'aria-expanded', String(v));
    if (v) {
      fill();
      endToast();
      if (matchMedia('(max-width:760px)').matches) card.hidden = true;
    } else if (document.activeElement === input) input.blur();
  }
  function fill() {
    const w = input.value,
      cat = KINDS[w.trim().toLowerCase()],
      q = cat ? '' : w;
    if (cat) tab = cat;
    tabs.forEach((b, i) =>
      setAttr(b, 'aria-selected', String(!q.trim() && ['landmark', 'district', 'station'][i] === tab)),
    );
    rows = search(all, q, q.trim() ? null : tab, 80);
    note.hidden = rows.length > 0 || !all.length;
    listEl.replaceChildren(
      ...rows.map((p) =>
        h(
          'li',
          {},
          h(
            'button',
            { onclick: () => show(p, false) },
            mark(p),
            h('span.nm', { text: p.name }),
            h('span.sm', {
              text:
                p.type === 'station'
                  ? ''
                  : p.type === 'line'
                    ? `${p.stops} 站`
                    : p.type === 'district'
                      ? zoneName(p.zone)
                      : p.h >= 20
                        ? `${Math.round(p.h)} m`
                        : '',
            }),
            ...(p.type === 'station'
              ? p.lines.slice(0, 5).map((l) => h('i.ln', { style: `background:${l.color}`, title: l.zh }))
              : []),
          ),
        ),
      ),
    );
    listEl.scrollTop = 0;
  }
  const mark = (p) =>
    h('i.mark.' + p.type, {
      style:
        p.type === 'line'
          ? `background:${p.color};border-radius:3px;height:5px`
          : p.type === 'station'
            ? `border-color:${p.lines[0]?.color || '#2b3d5e'}`
            : p.type === 'district'
              ? `background:${hex(zoneOf(p.zone).color)}`
              : null,
    });
  input.addEventListener('input', () => {
    if (!pan.classList.contains('open')) panel(true);
    else fill();
  });
  input.addEventListener('focus', () => {
    if (!pan.classList.contains('open')) panel(true);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && rows[0]) {
      show(rows[0], true);
      input.blur();
    } else if (e.key === 'ArrowDown') {
      listEl.querySelector('button')?.focus();
      e.preventDefault();
    } else if (e.key === 'Escape') {
      if (input.value) {
        input.value = '';
        fill();
      } else panel(false);
      e.stopPropagation();
    }
  });
  listEl.addEventListener('keydown', (e) => {
    const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!d) return;
    const b = [...listEl.querySelectorAll('button')],
      i = b.indexOf(document.activeElement) + d;
    (i < 0 ? input : b[i])?.focus();
    e.preventDefault();
    e.stopPropagation();
  });
  /** Card of a place; fly = go there at once. */
  function show(p, fly) {
    selected = p;
    endToast();
    const meta = [
      p.kind,
      p.zone ? zoneName(p.zone) : '',
      p.type === 'landmark' && p.h >= 20 ? `高 ${Math.round(p.h)} m` : '',
      p.type === 'station' && p.under ? '地下站' : '',
    ]
      .filter(Boolean)
      .join(' · ');
    card.replaceChildren(
      h('button.x', { 'aria-label': '关闭', html: icon('close'), onclick: () => unselect() }),
      h('h2', { text: p.name }),
      ...(p.en ? [h('div.en', { text: p.en })] : []),
      h('div.meta', { text: meta }),
      ...(p.type === 'station'
        ? [h('div.lines', {}, ...p.lines.map((l) => h('span', { style: `background:${l.color}`, text: l.zh })))]
        : [h('p', { text: p.note ? p.note.replace(/。?$/, '。') : '' })]),
      h('button.go', {
        html: icon('fly') + `<span>${p.metro ? '透视这条线路' : '飞到这里'}</span>`,
        onclick: () => goTo(p),
      }),
    );
    card.hidden = false;
    lb.set(
      'picked',
      p.type === 'landmark' || p.type === 'line'
        ? []
        : [
            {
              id: p.id,
              name: p.name,
              x: p.x,
              z: p.z,
              y: Math.max(0, app.ground(p.x, p.z) || 0) + 45,
              color: '#e4472b',
              near: 0,
              far: 60000,
              data: p,
            },
          ],
    );
    lb.pinned = lb.items.find((q) => q.id === p.id && q.key !== 'districts') || null;
    if (matchMedia('(max-width:760px)').matches || app.metro?.xray) panel(false);
    if (fly) goTo(p);
  }
  const unselect = () => {
      selected = null;
      card.hidden = true;
      lb.set('picked', []);
      lb.pinned = null;
    },
    goTo = (p) => {
      if (p.metro && app.metro?.focus) {
        if (!app.metro.xray) {
          app.zones?.set(false);
          app.metro.setXray(true);
        }
        const s = app.metro.focus(p.ref)?.stations || [];
        panel(false);
        unselect();
        /* the whole line in the picture */ if (!s.length) return;
        const X = s.map((q) => q.x),
          Z = s.map((q) => q.z),
          x0 = Math.min(...X),
          x1 = Math.max(...X),
          z0 = Math.min(...Z),
          z1 = Math.max(...Z);
        app.controls?.visit?.((x0 + x1) / 2, (z0 + z1) / 2, {
          dist: Math.max(3500, Math.min(15000, Math.max(x1 - x0, (z1 - z0) * 1.6) * 0.85)),
          yaw: 0,
          pitch: -48,
          seconds: 3.5,
        });
        return;
      }
      if (app.metro?.xray && p.type === 'station' && app.metro.flyTo?.(p.ref)) return;
      flyTo(app, viewOf(app, p));
    };
  // ------------------------------------------------------------------ status card
  const dial = h('span.dial', {
      html: '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18"/><g><path d="M20 5l4.6 15h-9.2z" class="n"/><path d="M20 35l4.6-15h-9.2z" class="s"/></g></svg>',
    }),
    needle = dial.querySelector('g'),
    bNorth = h(
      'button.compass',
      {
        title: '转向正北',
        'aria-label': '指南针，点击转向正北',
        onclick: () => {
          if (app.controls?.north) {
            app.controls.north();
            return;
          }
          const c = app.camera;
          flyTo(
            app,
            {
              x: c.position.x,
              y: c.position.y,
              z: c.position.z,
              yaw: 0,
              pitch: (c.rotation.x * 180) / Math.PI,
              fov: c.fov,
            },
            0.8,
          );
        },
      },
      dial,
    );
  const eWhere = h('b'),
    eAlt = h('span'),
    slider = h('input', { type: 'range', min: '0', max: '24', step: '0.05', 'aria-label': '时刻' }),
    eClock = h('output'),
    bPlay = h('button.play', {
      'aria-label': '播放时间流逝',
      title: '播放 / 暂停时间',
      html: icon('play'),
      onclick: () => {
        const t = app.tod;
        if (t) t.speed = t.speed ? 0 : CLOCK;
      },
    }),
    hourRow = h('div.hour', {}, bPlay, slider, eClock);
  hourRow.hidden = !app.tod;
  slider.addEventListener('input', () => {
    if (app.tod) {
      app.tod.speed = 0;
      app.tod.setHour(Math.min(23.99, +slider.value));
    }
  });
  slider.addEventListener('pointerup', () => slider.blur());
  const status = shield(
    h(
      'section.card.status',
      { 'aria-label': '位置与时刻' },
      h('div.where', {}, bNorth, h('div.txt', {}, eWhere, eAlt)),
      hourRow,
      h('div.sky', { role: 'group', 'aria-label': '天气与声音', hidden: true }),
    ),
  );
  // weather and sound; both systems start later than the interface
  const skyRow = status.querySelector('.sky'),
    wBtn = [],
    bSound = h('button.sound', {
      title: '环境声音（N）',
      'aria-label': '环境声音',
      'aria-pressed': 'false',
      hidden: true,
      html: icon('mute'),
      onclick: () => app.ambience?.toggle(),
    });
  skyRow.append(bSound);
  function skyTick() {
    const w = app.weather,
      a = app.ambience;
    if (w?.states && !wBtn.length) {
      for (const s of w.states) {
        const b = h('button', {
          text: w.names[s],
          'aria-pressed': 'false',
          onclick: () => {
            w.set(s);
            skyTick();
          },
        });
        b._s = s;
        wBtn.push(b);
      }
      skyRow.prepend(...wBtn);
    }
    for (const b of wBtn) setAttr(b, 'aria-pressed', String(b._s === w.state));
    if (a) {
      const v = !!a.enabled;
      if (bSound._v !== v) {
        bSound._v = v;
        bSound.innerHTML = icon(v ? 'sound' : 'mute');
        setAttr(bSound, 'aria-pressed', String(v));
      }
    }
    if (bSound.hidden === !!a) bSound.hidden = !a;
    const none = !wBtn.length && !a;
    if (skyRow.hidden !== none) skyRow.hidden = none;
  }
  const nextWeather = () => {
    const w = app.weather;
    if (!w?.states) return;
    const i = (w.states.indexOf(w.state) + 1) % w.states.length;
    w.set(w.states[i]);
    toast('天气：' + w.names[w.states[i]], 1.6);
    skyTick();
  };
  // ------------------------------------------------------------------ help, hint
  const rowsOf = (t) => t.map(([k, v]) => h('div.kr', {}, h('kbd', { text: k }), h('span', { text: v }))),
    dlg = shield(
      h(
        'div.sheet.help',
        { role: 'dialog', 'aria-modal': 'true', 'aria-label': '帮助', hidden: true },
        h(
          'div.card.help-box',
          {},
          h(
            'header',
            {},
            h('h2', { text: '操作说明' }),
            h('button.mb', { 'aria-label': '关闭帮助', html: icon('close'), onclick: () => help(false) }),
          ),
          h(
            'div.cols',
            {},
            h('div', {}, h('h3', { text: touch ? '触摸' : '视角' }), ...rowsOf(touch ? TOUCH : MOVE)),
            touch ? null : h('div', {}, h('h3', { text: '快捷键' }), ...rowsOf(KEYS)),
            touch ? null : h('div.foot', {}, h('h3', { text: '街头漫步时' }), ...rowsOf(FOOT)),
          ),
          h('button.go.plain', {
            html: icon('hide') + '<span>隐藏界面</span>',
            onclick: () => {
              help(false);
              hide(true);
            },
          }),
        ),
      ),
    );
  let back = null;
  function help(v) {
    if (v === !dlg.hidden) return;
    if (v) {
      back = document.activeElement;
      endToast();
    }
    dlg.hidden = !v;
    R.classList.toggle('modal', v);
    if (v) dlg.querySelector('button').focus({ preventScroll: true });
    else back?.focus?.({ preventScroll: true });
  }
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) help(false);
  });
  dlg.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const b = [...dlg.querySelectorAll('button')],
      i = b.indexOf(document.activeElement);
    e.preventDefault();
    b[(i + (e.shiftKey ? -1 : 1) + b.length) % b.length].focus();
  });
  const tip = h('div.toast', { role: 'status' });
  let tipEnd = 0;
  const endToast = () => {
    if (tipEnd) tipEnd = 1;
  };
  function toast(t, s = 2.5) {
    setText(tip, t);
    tip.classList.add('on');
    tipEnd = performance.now() + s * 1000;
  }
  function hide(v) {
    hidden = v;
    R.classList.toggle('off', v);
    document.documentElement.classList.toggle('ui-off', v);
    lb.on = !v;
    if (v) {
      app.minimap?.close();
      help(false);
      toast(touch ? '轻点画面恢复界面' : '按 H 恢复界面', 1.6);
      if (R.contains(document.activeElement)) document.activeElement.blur();
    }
  }
  R.append(side, bar, status, dlg);
  document.body.append(tip);
  // ------------------------------------------------------------------ keyboard, clicks on labels
  addEventListener(
    'keydown',
    (e) => {
      const t = e.target,
        text =
          /^(TEXTAREA|SELECT)$/.test(t?.tagName || '') ||
          t?.isContentEditable ||
          (t?.tagName === 'INPUT' && t.type !== 'range');
      if (e.key === 'Escape') {
        if (hidden) hide(false);
        else if (!dlg.hidden) help(false);
        else if (app.minimap?.isOpen) app.minimap.close();
        else if (qGroup.classList.contains('open')) qPop(false);
        else if (!text && !card.hidden) unselect();
        else if (!text && pan.classList.contains('open')) panel(false);
        else return;
        if (!text) e.stopImmediatePropagation();
        return;
      } // one Escape closes one thing
      if (text || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const f =
        {
          Digit1: () => setTime(0),
          Digit2: () => setTime(1),
          Digit3: () => setTime(2),
          KeyT: act.tour,
          KeyG: act.walk,
          KeyZ: act.zones,
          KeyX: act.metro,
          KeyM: act.map,
          KeyC: act.car,
          KeyL: act.labels,
          KeyB: nextWeather,
          KeyN: () => {
            app.ambience?.toggle();
            skyTick();
          },
          KeyH: () => hide(!hidden),
        }[e.code] ||
        (e.key === '?'
          ? () => help(dlg.hidden)
          : e.key === '/'
            ? () => {
                hide(false);
                panel(true);
                input.focus();
              }
            : null);
      if (!f || (hidden && /^Key[ML]$/.test(e.code)) || (e.code === 'KeyL' && mode('walk'))) return; // L locks the pointer while walking
      if (!dlg.hidden && e.key !== '?') help(false);
      if (e.code === 'KeyT' || e.code === 'KeyG') app.minimap?.close();
      f();
      e.preventDefault();
      e.stopImmediatePropagation(); // other systems with the same key do not act twice
    },
    true,
  );
  const el = app.renderer.domElement;
  let down = null,
    over = null,
    overAt = 0;
  el.addEventListener('pointerdown', (e) => {
    down = [e.clientX, e.clientY, performance.now()];
    stopFly(app);
    if (matchMedia('(max-width:760px)').matches) panel(false);
  });
  el.addEventListener('wheel', () => stopFly(app), { passive: true });
  addEventListener('keydown', (e) => {
    if (/^(Key[WASDQE]|Arrow)/.test(e.code) && e.target?.tagName !== 'INPUT') stopFly(app);
  });
  el.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6 || performance.now() - down[2] > 500) return;
    if (hidden) {
      if (e.pointerType === 'touch') hide(false);
      return;
    }
    const q = lb.hit(e.clientX, e.clientY);
    if (q?.data) show(q.data, false);
  });
  el.addEventListener('pointermove', (e) => {
    over = e.buttons ? null : [e.clientX, e.clientY];
  });
  // ------------------------------------------------------------------ state shown ten times per second
  let last = 0,
    cursor = false,
    dist = [];
  const press = (b, v) => setAttr(b, 'aria-pressed', String(!!v)),
    have = (b, s) => {
      if (b.hidden === !!s) b.hidden = !s;
    };
  function tick(now) {
    skyTick();
    for (const n of ['tour', 'walk']) if (mode(n)) seen[n] = now;
    have(bTour, app.tour);
    have(bWalk, app.walk);
    have(bZones, app.zones?.available);
    have(bMetro, app.metro);
    have(qWrap, app.quality?.set);
    gTools.hidden = !(app.tour || app.walk || app.zones || app.metro);
    press(bTour, mode('tour'));
    press(bWalk, mode('walk'));
    press(bZones, app.zones?.on);
    press(bMetro, app.metro?.xray);
    const lv = app.quality?.level;
    if (lv !== undefined)
      LEVELS.forEach(([id], i) =>
        press(qBtn[i], app.quality.auto === true ? id === 'auto' : id === (lv === 'ultra' ? 'high' : lv)),
      );
    const au = app.quality?.auto === true ? `自动 · ${{ low: '低', medium: '中' }[lv] || '高'}` : '自动';
    if (tick.au !== au) {
      tick.au = au;
      setText(qBtn[0], au);
      setAttr(qBtn[0], 'title', au === '自动' ? '自动调整画质' : `自动调整画质，目前为${au.slice(5)}`);
    }
    const c = app.camera,
      x = c.position.x,
      z = c.position.z,
      yaw = ((((-c.rotation.y * 180) / Math.PI) % 360) + 360) % 360,
      deg = Math.round(yaw);
    if (tick.deg !== deg) {
      tick.deg = deg;
      needle.setAttribute('transform', `rotate(${-deg} 20 20)`);
    }
    let near = null,
      b = 1.15;
    for (const p of dist) {
      const q = Math.hypot(p.x - x, p.z - z) / p.r;
      if (q < b) {
        b = q;
        near = p;
      }
    }
    const zn = zmap?.at(x, z) || 0,
      out = Math.max(Math.abs(x), Math.abs(z)) > 24000,
      alt = Math.round(c.position.y),
      g = Math.max(0, app.ground(x, z) || 0),
      up = Math.max(0, Math.round(c.position.y - g));
    const place = out ? '城外' : zn === 26 ? '水面上空' : near ? near.name : zn ? zoneName(zn) : '霁海都',
      road = town.here();
    setText(eWhere, !road ? place : near && !out && !road.startsWith(near.name) ? `${near.name} · ${road}` : road);
    const foot = app.walk?.active && app.walk.phase !== 'enter';
    setText(
      eAlt,
      foot
        ? `海拔 ${Math.round(app.walk.position.y)} m · ${app.walk.phase === 'ride' ? '乘车' : '步行'}`
        : up < 60
          ? `海拔 ${alt} m · 离地 ${up} m`
          : `海拔 ${alt.toLocaleString('en-US')} m`,
    );
    const t = app.tod;
    if (t) {
      const hr = t.hour,
        i = hr >= 5.5 && hr < 16.9 ? 0 : hr >= 16.9 && hr < 19.6 ? 1 : 2;
      tBtn.forEach((q, j) => press(q, i === j));
      const s = clock(hr);
      setText(eClock, s);
      if (document.activeElement !== slider && tick.h !== s) {
        tick.h = s;
        slider.value = hr;
        setAttr(slider, 'aria-valuetext', s);
      }
      const pl = !!t.speed;
      if (tick.pl !== pl) {
        tick.pl = pl;
        bPlay.innerHTML = icon(pl ? 'pause' : 'play');
        setAttr(bPlay, 'aria-label', pl ? '暂停时间' : '播放时间流逝');
      }
    }
    const nt = app.G.uNight.value > 0.6;
    if (tick.nt !== nt) {
      tick.nt = nt;
      R.classList.toggle('night', nt);
      tip.classList.toggle('night', nt);
    }
    if (tipEnd && now > tipEnd) {
      tipEnd = 0;
      tip.classList.remove('on');
    }
    const film = mode('tour');
    if (tick.film !== film) {
      tick.film = film;
      R.classList.toggle('film', film);
      if (film) endToast(); /* no hint over the captions, whoever started the film */
    }
    const showL = !film && !app.metro?.xray && !app.zones?.on;
    lb.toggle('landmarks', showL && bLabel._a['aria-pressed'] === 'true');
    lb.toggle('picked', !app.metro?.xray);
    const st = showL && lb.on && bLabel._a['aria-pressed'] === 'true';
    lb.toggle('streets', st);
    town.update(now, st);
    if (now - (tick.r || -1e9) > 1000) {
      tick.r = now;
      lb.block = [side, bar, status, ...R.querySelectorAll('.mini')].map((q) => q.getBoundingClientRect());
    }
    if (over && now - overAt > 100) {
      overAt = now;
      const v = !!lb.hit(over[0], over[1]);
      if (v !== cursor) {
        cursor = v;
        el.style.cursor = v ? 'pointer' : '';
      }
    }
  }
  press(bLabel, store.get('labels', '1') !== '0');
  places(app).then((p) => {
    all = p;
    dist = p.filter((q) => q.type === 'district');
    fill();
    lb.set(
      'landmarks',
      p
        .filter((q) => q.type === 'landmark')
        .map((q) => ({
          id: q.id,
          name: q.name,
          x: q.x,
          y: q.y + q.h + 6,
          z: q.z,
          near: Math.max(q.w, q.d) * 0.55,
          far: 9000 + q.h * 26,
          weight: 1 + q.h / 220,
          color: '#2a62c4',
          data: q,
        })),
    );
  });
  if (!store.get('seen', '')) {
    const first = () => {
      store.set('seen', 1);
      if (hidden || side.classList.contains('open') || !card.hidden || app.minimap?.isOpen || mode('tour')) return;
      toast(
        touch ? '单指拖动，双指缩放 · 点按左上角搜索地点' : '拖动转动视角 · 滚轮缩放 · WASD 飞行 · 按 ? 查看全部操作',
        11,
      );
    };
    const wait = setInterval(() => {
      if (window.__READY) {
        clearInterval(wait);
        setTimeout(first, 900);
      }
    }, 200);
  }
  return {
    show,
    hide,
    toast,
    help,
    get hidden() {
      return hidden;
    },
    get selected() {
      return selected;
    },
    update() {
      const now = performance.now();
      flyStep(app);
      if (now - last >= 100) {
        last = now;
        tick(now);
      }
      lb.update();
    },
  };
}
