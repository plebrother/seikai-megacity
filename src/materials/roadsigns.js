// Draws the road sign atlas (layout: core/roadsignatlas.js): traffic signs, direction strips, station boards, glyphs, shields.
import * as THREE from 'three';
import {
  RS_SIZE,
  FRAME,
  SIGNS,
  PLACES,
  STATIONS,
  GLYPHS,
  CHARS,
  WORDS,
  SHIELDS,
  cell,
  pad,
} from '../../core/roadsignatlas.js';
import { RAIL } from '../../plan/masterplan.js';

const BLUE = '#1f5bc4',
  GREEN = '#0f8258',
  RED = '#d92b2f',
  YEL = '#ffcf2b',
  WHITE = '#fbfbf7',
  INK = '#26304d',
  FONT = '"Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif';
const rad = Math.PI / 180;

/** Drawing kit in cell units: origin at the cell centre, x and y in -1..1, y down. */
function kit(g) {
  const k = {
    fill(c) {
      g.fillStyle = c;
      g.fillRect(-1.2, -1.2, 2.4, 2.4);
      return k;
    },
    disc(c, r = 1, x = 0, y = 0) {
      g.fillStyle = c;
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
      return k;
    },
    poly(c, p) {
      g.fillStyle = c;
      g.beginPath();
      p.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])));
      g.closePath();
      g.fill();
      return k;
    },
    line(c, w, p, cap = 'round') {
      g.strokeStyle = c;
      g.lineWidth = w;
      g.lineCap = cap;
      g.lineJoin = 'round';
      g.beginPath();
      p.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])));
      g.stroke();
      return k;
    },
    arc(c, w, x, y, r, a, b) {
      g.strokeStyle = c;
      g.lineWidth = w;
      g.lineCap = 'butt';
      g.beginPath();
      g.arc(x, y, r, a * rad, b * rad);
      g.stroke();
      return k;
    },
    rect(c, x, y, w, h, r = 0) {
      g.fillStyle = c;
      g.beginPath();
      g.roundRect(x, y, w, h, r);
      g.fill();
      return k;
    },
    text(t, x, y, size, c = INK, max = 1.8, weight = 700) {
      g.save();
      g.translate(x, y);
      g.scale(0.01, 0.01);
      g.fillStyle = c;
      g.font = `${weight} ${size * 100}px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(t, 0, size * 4, max * 100);
      g.restore();
      return k;
    },
    /** Arrow head at (x,y) pointing along angle a (0 = up, clockwise). */
    head(c, x, y, s, a = 0) {
      const q = a * rad,
        u = [Math.sin(q), -Math.cos(q)],
        v = [-u[1], u[0]];
      return k.poly(c, [
        [x + u[0] * s, y + u[1] * s],
        [x + v[0] * s * 0.95 - u[0] * s * 0.35, y + v[1] * s * 0.95 - u[1] * s * 0.35],
        [x - v[0] * s * 0.95 - u[0] * s * 0.35, y - v[1] * s * 0.95 - u[1] * s * 0.35],
      ]);
    },
    arrow(c, w, p, s) {
      const a = p[p.length - 2],
        b = p[p.length - 1];
      k.line(c, w, p, 'butt');
      return k.head(c, b[0], b[1], s, Math.atan2(b[0] - a[0], a[1] - b[1]) / rad);
    },
    /** Walking person, h = height, feet at (x, y). */
    man(c, x, y, h, d = 1) {
      const s = h,
        w = h * 0.12;
      k.disc(c, s * 0.115, x + d * s * 0.04, y - s * 0.88);
      k.line(c, w * 1.35, [
        [x, y - s * 0.68],
        [x - d * s * 0.02, y - s * 0.42],
      ]);
      k.line(c, w * 0.85, [
        [x, y - s * 0.68],
        [x + d * s * 0.2, y - s * 0.5],
        [x + d * s * 0.26, y - s * 0.4],
      ]);
      k.line(c, w * 0.85, [
        [x, y - s * 0.68],
        [x - d * s * 0.17, y - s * 0.52],
        [x - d * s * 0.18, y - s * 0.38],
      ]);
      k.line(c, w, [
        [x, y - s * 0.42],
        [x + d * s * 0.14, y - s * 0.22],
        [x + d * s * 0.16, y - s * 0.03],
      ]);
      return k.line(c, w, [
        [x - d * s * 0.02, y - s * 0.42],
        [x - d * s * 0.06, y - s * 0.22],
        [x - d * s * 0.2, y - s * 0.04],
      ]);
    },
    bike(c, x, y, s) {
      k.arc(c, s * 0.08, x - s * 0.42, y, s * 0.26, 0, 360).arc(c, s * 0.08, x + s * 0.42, y, s * 0.26, 0, 360);
      k.line(c, s * 0.08, [
        [x - s * 0.42, y],
        [x - s * 0.12, y - s * 0.42],
        [x + s * 0.3, y - s * 0.42],
        [x + s * 0.02, y],
        [x - s * 0.42, y],
      ]);
      k.line(c, s * 0.08, [
        [x + s * 0.02, y],
        [x - s * 0.17, y - s * 0.56],
        [x - s * 0.3, y - s * 0.56],
      ]);
      return k.line(c, s * 0.08, [
        [x + s * 0.42, y],
        [x + s * 0.26, y - s * 0.6],
        [x + s * 0.42, y - s * 0.62],
      ]);
    },
    /** Vehicle seen from the front (tall = lorry, bus). */
    car(c, hole, x, y, w, tall = 0) {
      const h = w * (0.62 + tall * 0.55);
      k.rect(c, x - w / 2, y - h * (tall ? 1 : 0.62), w, h * (tall ? 1 : 0.62), w * 0.1);
      if (!tall)
        k.poly(c, [
          [x - w * 0.4, y - h * 0.6],
          [x - w * 0.3, y - h],
          [x + w * 0.3, y - h],
          [x + w * 0.4, y - h * 0.6],
        ]);
      k.rect(
        hole,
        x - w * (tall ? 0.38 : 0.27),
        y - h * 0.9,
        w * (tall ? 0.76 : 0.54),
        h * (tall ? 0.36 : 0.26),
        w * 0.04,
      );
      k.disc(hole, w * 0.075, x - w * 0.32, y - h * 0.25).disc(hole, w * 0.075, x + w * 0.32, y - h * 0.25);
      return k.rect(c, x - w * 0.42, y - 0.01, w * 0.17, w * 0.13).rect(c, x + w * 0.25, y - 0.01, w * 0.17, w * 0.13);
    },
  };
  return k;
}
// red signs carry a thin white edge: painted, so it is filtered, while a red outline against the sky would crawl
const ban = (k, bg = WHITE) => k.fill(WHITE).disc(RED, 0.945).disc(bg, 0.77),
  slash = (k) =>
    k.line(
      RED,
      0.15,
      [
        [-0.6, -0.6],
        [0.6, 0.6],
      ],
      'butt',
    ),
  must = (k) => k.fill(BLUE).disc(WHITE).disc(BLUE, 0.93),
  warn = (k) =>
    k
      .fill(YEL)
      .poly(INK, [
        [0, -0.93],
        [0.93, 0],
        [0, 0.93],
        [-0.93, 0],
      ])
      .poly(YEL, [
        [0, -0.86],
        [0.86, 0],
        [0, 0.86],
        [-0.86, 0],
      ]),
  info = (k, c = BLUE) => k.fill(WHITE).rect(c, -0.93, -0.93, 1.86, 1.86, 0.1);
const tri = (k) =>
  k
    .fill(WHITE)
    .poly(RED, [
      [-0.93, -0.87],
      [0.93, -0.87],
      [0.06, 0.88],
      [-0.06, 0.88],
    ])
    .poly(WHITE, [
      [-0.7, -0.71],
      [0.7, -0.71],
      [0, 0.6],
    ]);
const limit = (n) => (k) => ban(k).text(n, 0, 0, n.length > 2 ? 0.86 : 1.08, '#1d4fb0', 1.36, 800),
  height = (n) => (k) =>
    ban(k)
      .text(n, 0, 0, 0.62, INK, 0.98)
      .poly(INK, [
        [-0.16, -0.7],
        [0.16, -0.7],
        [0, -0.45],
      ])
      .poly(INK, [
        [-0.16, 0.7],
        [0.16, 0.7],
        [0, 0.45],
      ]);
const curve = (d) => (k) =>
  warn(k).arrow(
    INK,
    0.15,
    [
      [-0.12 * d, 0.5],
      [-0.12 * d, 0.1],
      [0.02 * d, -0.15],
      [0.26 * d, -0.32],
    ],
    0.24,
  );
const bends = (d) => (k) =>
    warn(k).arrow(
      INK,
      0.14,
      [
        [-0.02 * d, 0.55],
        [-0.02 * d, 0.32],
        [0.2 * d, 0.1],
        [0.18 * d, -0.08],
        [-0.16 * d, -0.22],
        [-0.08 * d, -0.42],
      ],
      0.21,
    ),
  hair = (d) => (k) => {
    warn(k)
      .line(
        INK,
        0.14,
        [
          [-0.24 * d, 0.45],
          [-0.24 * d, -0.1],
        ],
        'butt',
      )
      .arc(INK, 0.14, 0, -0.1, 0.24, 180, 360);
    return k.arrow(
      INK,
      0.14,
      [
        [0.24 * d, -0.11],
        [0.24 * d, 0.16],
      ],
      0.2,
    );
  };
const slope = (up, n) => (k) => {
  const m = up ? 1 : -1;
  return warn(k)
    .poly(INK, [
      [0.5 * m, 0.34],
      [-0.42 * m, 0.34],
      [0.5 * m, -0.12],
    ])
    .text(n + '%', -0.08 * m, -0.24, 0.42, INK, 0.7);
};
const merge = (d) => (k) =>
  warn(k)
    .arrow(
      INK,
      0.15,
      [
        [-0.05 * d, 0.55],
        [-0.05 * d, -0.3],
      ],
      0.24,
    )
    .line(
      INK,
      0.12,
      [
        [0.32 * d, 0.45],
        [0.3 * d, 0.2],
        [-0.02 * d, -0.1],
      ],
      'butt',
    );
const oneway = (d) => (k) =>
  k
    .fill(BLUE)
    .rect(WHITE, -1, -0.5, 2, 1)
    .rect(BLUE, -0.96, -0.46, 1.92, 0.92, 0.04)
    .poly(
      WHITE,
      [
        [-0.82, -0.14],
        [0.24, -0.14],
        [0.24, -0.34],
        [0.84, 0],
        [0.24, 0.34],
        [0.24, 0.14],
        [-0.82, 0.14],
      ].map(([x, y]) => [x * d, y]),
    )
    .text('一方通行', -0.24 * d, 0, 0.21, BLUE, 1);
const arrowSign = (c, a) => (k) => {
  k.fill(c);
  const q = a * rad,
    u = [Math.sin(q), -Math.cos(q)];
  return k.arrow(
    WHITE,
    0.26,
    [
      [-u[0] * 0.72, -u[1] * 0.72],
      [u[0] * 0.36, u[1] * 0.36],
    ],
    0.46,
  );
};
const dia = (l, u, r) => (k) => {
  k.fill(BLUE)
    .line(
      WHITE,
      0.24,
      [
        [0, 0.98],
        [0, 0],
      ],
      'butt',
    )
    .rect(WHITE, -0.12, -0.12, 0.24, 0.24);
  if (u)
    k.arrow(
      WHITE,
      0.24,
      [
        [0, 0.1],
        [0, -0.68],
      ],
      0.3,
    );
  if (l)
    k.arrow(
      WHITE,
      0.2,
      [
        [0.1, 0],
        [-0.7, 0],
      ],
      0.28,
    );
  if (r)
    k.arrow(
      WHITE,
      0.2,
      [
        [-0.1, 0],
        [0.7, 0],
      ],
      0.28,
    );
  return k;
};
const chev = (d) => (k) => {
  k.fill(YEL);
  for (const y of [-0.62, 0, 0.62])
    k.poly(
      INK,
      [
        [-0.34, y - 0.26],
        [-0.02, y - 0.26],
        [0.36, y],
        [-0.02, y + 0.26],
        [-0.34, y + 0.26],
        [0.04, y],
      ].map(([a, b]) => [a * d, b]),
    );
  return k;
};
const waves = (k, c, y, w = 0.09) =>
  k.line(
    c,
    w,
    Array.from({ length: 25 }, (_, i) => [-0.66 + (i / 24) * 1.32, y + Math.sin(i * 0.95) * 0.06]),
  );

const DRAW = {
  stop: (k) =>
    k
      .fill(WHITE)
      .poly(WHITE, [
        [-0.93, -0.87],
        [0.93, -0.87],
        [0.06, 0.88],
        [-0.06, 0.88],
      ])
      .poly(RED, [
        [-0.85, -0.81],
        [0.85, -0.81],
        [0.03, 0.78],
        [-0.03, 0.78],
      ])
      .text('止まれ', 0, -0.44, 0.44, WHITE, 1.2, 800)
      .text('STOP', 0, -0.06, 0.26, WHITE, 0.62),
  slow: (k) => tri(k).text('徐行', 0, -0.44, 0.42, '#1d4fb0', 0.86, 800).text('SLOW', 0, -0.1, 0.23, '#1d4fb0', 0.5),
  yield: (k) => tri(k).text('让', 0, -0.36, 0.56, INK, 0.7, 800),
  v20: limit('20'),
  v30: limit('30'),
  v40: limit('40'),
  v50: limit('50'),
  v60: limit('60'),
  v80: limit('80'),
  v100: limit('100'),
  vend: (k) => {
    k.fill(WHITE).disc('#c9d2de').disc(WHITE, 0.93);
    for (const o of [-0.18, 0, 0.18])
      k.line(
        INK,
        0.07,
        [
          [-0.6 + o, 0.6 + o],
          [0.6 + o, -0.6 + o],
        ],
        'butt',
      );
    return k;
  },
  no_entry: (k) => k.fill(WHITE).disc(RED, 0.94).rect(WHITE, -0.68, -0.17, 1.36, 0.34),
  no_vehicles: (k) =>
    ban(k)
      .line(
        RED,
        0.15,
        [
          [-0.56, -0.56],
          [0.56, 0.56],
        ],
        'butt',
      )
      .line(
        RED,
        0.15,
        [
          [-0.56, 0.56],
          [0.56, -0.56],
        ],
        'butt',
      ),
  no_parking: (k) => slash(ban(k, BLUE)),
  no_stopping: (k) =>
    slash(ban(k, BLUE)).line(
      RED,
      0.15,
      [
        [-0.6, 0.6],
        [0.6, -0.6],
      ],
      'butt',
    ),
  no_uturn: (k) =>
    slash(
      ban(k)
        .line(
          INK,
          0.15,
          [
            [0.28, 0.5],
            [0.28, -0.12],
          ],
          'butt',
        )
        .arc(INK, 0.15, 0, -0.12, 0.28, 180, 360)
        .arrow(
          INK,
          0.15,
          [
            [-0.28, -0.13],
            [-0.28, 0.2],
          ],
          0.24,
        ),
    ),
  no_overtake: (k) =>
    ban(k)
      .arrow(
        INK,
        0.12,
        [
          [0.3, 0.5],
          [0.3, -0.36],
        ],
        0.2,
      )
      .arrow(
        INK,
        0.12,
        [
          [-0.05, 0.5],
          [-0.3, 0.12],
          [-0.3, -0.36],
        ],
        0.2,
      )
      .line(
        RED,
        0.12,
        [
          [-0.56, -0.56],
          [0.56, 0.56],
        ],
        'butt',
      ),
  no_left: (k) =>
    slash(
      ban(k).arrow(
        INK,
        0.16,
        [
          [0.22, 0.5],
          [0.22, -0.1],
          [-0.25, -0.1],
        ],
        0.26,
      ),
    ),
  no_right: (k) =>
    slash(
      ban(k).arrow(
        INK,
        0.16,
        [
          [-0.22, 0.5],
          [-0.22, -0.1],
          [0.25, -0.1],
        ],
        0.26,
      ),
    ),
  no_trucks: (k) => slash(ban(k).car(INK, WHITE, 0, 0.42, 0.68, 1)),
  no_bikes: (k) => slash(ban(k).bike(INK, 0, 0.2, 0.8)),
  no_peds: (k) => slash(ban(k).man(INK, 0, 0.6, 1.2)),
  h35: height('3.5m'),
  h38: height('3.8m'),
  h41: height('4.1m'),
  h45: height('4.5m'),
  h47: height('4.7m'),
  w5: (k) => ban(k).text('5.5t', 0, 0, 0.62, INK, 1.1),
  min50: (k) => must(k).text('50', 0, -0.06, 0.92, WHITE, 1.3, 800).rect(WHITE, -0.5, 0.48, 1, 0.09),
  only_up: (k) =>
    must(k).arrow(
      WHITE,
      0.22,
      [
        [0, 0.62],
        [0, -0.22],
      ],
      0.38,
    ),
  only_left: (k) =>
    must(k).arrow(
      WHITE,
      0.22,
      [
        [0.3, 0.6],
        [0.3, -0.05],
        [-0.22, -0.05],
      ],
      0.36,
    ),
  only_right: (k) =>
    must(k).arrow(
      WHITE,
      0.22,
      [
        [-0.3, 0.6],
        [-0.3, -0.05],
        [0.22, -0.05],
      ],
      0.36,
    ),
  only_upleft: (k) =>
    must(k)
      .arrow(
        WHITE,
        0.2,
        [
          [0.2, 0.64],
          [0.2, -0.32],
        ],
        0.32,
      )
      .arrow(
        WHITE,
        0.2,
        [
          [0.2, 0.2],
          [-0.3, 0.2],
        ],
        0.3,
      ),
  only_upright: (k) =>
    must(k)
      .arrow(
        WHITE,
        0.2,
        [
          [-0.2, 0.64],
          [-0.2, -0.32],
        ],
        0.32,
      )
      .arrow(
        WHITE,
        0.2,
        [
          [-0.2, 0.2],
          [0.3, 0.2],
        ],
        0.3,
      ),
  keep_left: (k) =>
    must(k).arrow(
      WHITE,
      0.22,
      [
        [0.42, -0.42],
        [-0.18, 0.18],
      ],
      0.38,
    ),
  bikes_only: (k) => must(k).bike(WHITE, 0, 0.22, 1.0),
  bike_ped: (k) => must(k).man(WHITE, 0, -0.02, 0.78).bike(WHITE, 0, 0.55, 0.62),
  roundabout: (k) => {
    must(k);
    for (const a of [90, 210, 330]) {
      k.arc(WHITE, 0.17, 0, 0, 0.5, a, a + 78);
      const q = (a + 80) * rad;
      k.head(WHITE, Math.cos(q) * 0.5, Math.sin(q) * 0.5, 0.24, a + 80 + 180);
    }
    return k;
  },
  curve_l: curve(-1),
  curve_r: curve(1),
  bends_l: bends(-1),
  bends_r: bends(1),
  hair_l: hair(-1),
  hair_r: hair(1),
  up6: slope(1, 6),
  up8: slope(1, 8),
  up10: slope(1, 10),
  up12: slope(1, 12),
  down6: slope(0, 6),
  down8: slope(0, 8),
  down10: slope(0, 10),
  down12: slope(0, 12),
  merge_l: merge(-1),
  merge_r: merge(1),
  lane_ends: (k) =>
    warn(k)
      .line(
        INK,
        0.1,
        [
          [-0.32, 0.45],
          [-0.32, -0.45],
        ],
        'butt',
      )
      .line(
        INK,
        0.1,
        [
          [0.34, 0.45],
          [0.34, 0.12],
          [0.06, -0.14],
          [0.06, -0.45],
        ],
        'butt',
      )
      .line(
        INK,
        0.06,
        [
          [0, 0.42],
          [0, 0.22],
        ],
        'butt',
      ),
  signals: (k) =>
    warn(k)
      .rect(INK, -0.56, -0.23, 1.12, 0.46, 0.2)
      .disc('#2fc08a', 0.15, -0.34)
      .disc('#ffd84a', 0.15)
      .disc('#ef4a3c', 0.15, 0.34),
  crossroads: (k) =>
    warn(k)
      .line(
        INK,
        0.2,
        [
          [0, -0.55],
          [0, 0.55],
        ],
        'butt',
      )
      .line(
        INK,
        0.2,
        [
          [-0.55, 0],
          [0.55, 0],
        ],
        'butt',
      ),
  tee: (k) =>
    warn(k)
      .line(
        INK,
        0.2,
        [
          [0, 0.5],
          [0, -0.2],
        ],
        'butt',
      )
      .line(
        INK,
        0.2,
        [
          [-0.5, -0.2],
          [0.5, -0.2],
        ],
        'butt',
      ),
  rocks: (k) =>
    warn(k)
      .poly(INK, [
        [-0.5, 0.36],
        [-0.5, -0.24],
        [-0.3, -0.44],
        [-0.18, -0.1],
        [-0.05, 0.1],
        [0.08, 0.36],
      ])
      .poly(INK, [
        [0.05, -0.32],
        [0.2, -0.36],
        [0.26, -0.22],
        [0.12, -0.14],
      ])
      .poly(INK, [
        [0.16, 0.0],
        [0.34, -0.03],
        [0.38, 0.13],
        [0.22, 0.18],
      ])
      .poly(INK, [
        [0.28, 0.36],
        [0.32, 0.24],
        [0.46, 0.24],
        [0.52, 0.36],
      ]),
  slippery: (k) =>
    warn(k)
      .car(INK, YEL, 0, 0.02, 0.5)
      .line(INK, 0.06, [
        [-0.18, 0.12],
        [-0.3, 0.24],
        [-0.1, 0.34],
        [-0.22, 0.46],
      ])
      .line(INK, 0.06, [
        [0.18, 0.12],
        [0.06, 0.24],
        [0.26, 0.34],
        [0.14, 0.46],
      ]),
  deer: (k) => {
    warn(k).poly(INK, [
      [-0.36, -0.04],
      [0.14, -0.12],
      [0.26, -0.36],
      [0.44, -0.3],
      [0.46, -0.22],
      [0.33, -0.2],
      [0.24, 0.12],
      [-0.3, 0.16],
      [-0.4, 0.06],
    ]);
    k.line(INK, 0.07, [
      [-0.3, 0.1],
      [-0.42, 0.3],
      [-0.5, 0.42],
    ])
      .line(INK, 0.07, [
        [-0.22, 0.12],
        [-0.2, 0.3],
        [-0.26, 0.46],
      ])
      .line(INK, 0.07, [
        [0.16, 0.08],
        [0.3, 0.2],
        [0.24, 0.36],
      ])
      .line(INK, 0.07, [
        [0.1, 0.1],
        [0.1, 0.3],
        [0.04, 0.44],
      ]);
    return k
      .line(INK, 0.05, [
        [0.28, -0.34],
        [0.2, -0.54],
        [0.28, -0.66],
      ])
      .line(INK, 0.05, [
        [0.2, -0.5],
        [0.08, -0.6],
      ])
      .line(INK, 0.05, [
        [0.32, -0.34],
        [0.36, -0.52],
        [0.46, -0.58],
      ])
      .line(INK, 0.06, [
        [-0.38, 0],
        [-0.46, -0.08],
      ]);
  },
  wind: (k) =>
    warn(k)
      .line(INK, 0.08, [
        [-0.42, 0.5],
        [-0.42, -0.4],
      ])
      .poly(INK, [
        [-0.42, -0.42],
        [0.02, -0.3],
        [0.02, -0.02],
        [-0.42, 0.02],
      ])
      .poly(INK, [
        [0.1, -0.27],
        [0.34, -0.2],
        [0.34, -0.06],
        [0.1, -0.03],
      ])
      .poly(INK, [
        [0.42, -0.18],
        [0.6, -0.12],
        [0.42, -0.07],
      ]),
  works: (k) => {
    warn(k)
      .disc(INK, 0.1, -0.02, -0.45)
      .line(INK, 0.16, [
        [-0.06, -0.26],
        [-0.2, 0.02],
      ])
      .line(INK, 0.1, [
        [-0.2, 0.04],
        [-0.06, 0.2],
        [-0.12, 0.44],
      ])
      .line(INK, 0.1, [
        [-0.22, 0.04],
        [-0.34, 0.24],
        [-0.42, 0.44],
      ]);
    return k
      .line(INK, 0.08, [
        [-0.04, -0.24],
        [0.1, -0.04],
        [0.2, -0.02],
      ])
      .line(INK, 0.06, [
        [-0.06, -0.12],
        [0.38, 0.26],
      ])
      .poly(INK, [
        [0.16, 0.46],
        [0.36, 0.22],
        [0.56, 0.46],
      ]);
  },
  rail: (k) =>
    warn(k)
      .rect(INK, -0.4, -0.22, 0.72, 0.36, 0.05)
      .rect(INK, 0.02, -0.42, 0.3, 0.22)
      .rect(YEL, 0.09, -0.35, 0.16, 0.13)
      .rect(INK, -0.32, -0.38, 0.12, 0.18)
      .disc(INK, 0.1, -0.26, 0.18)
      .disc(INK, 0.1, 0, 0.18)
      .disc(INK, 0.1, 0.24, 0.18)
      .line(INK, 0.06, [
        [-0.52, 0.32],
        [0.52, 0.32],
      ]),
  bump: (k) =>
    warn(k)
      .poly(INK, [
        [-0.55, 0.2],
        [-0.3, 0.16],
        [-0.16, -0.12],
        [0, -0.18],
        [0.16, -0.12],
        [0.3, 0.16],
        [0.55, 0.2],
      ])
      .rect(INK, -0.55, 0.18, 1.1, 0.1),
  caution: (k) =>
    warn(k)
      .poly(INK, [
        [-0.13, -0.56],
        [0.13, -0.56],
        [0.07, 0.14],
        [-0.07, 0.14],
      ])
      .disc(INK, 0.12, 0, 0.36),
  crosswalk: (k) => {
    k.fill(BLUE)
      .poly(WHITE, [
        [-0.93, 0.85],
        [0.93, 0.85],
        [0.93, 0.0],
        [0, -0.89],
        [-0.93, 0.0],
      ])
      .poly(BLUE, [
        [-0.86, 0.79],
        [0.86, 0.79],
        [0.86, 0.03],
        [0, -0.79],
        [-0.86, 0.03],
      ]);
    k.man(WHITE, 0.02, 0.42, 1.0);
    for (const x of [-0.62, -0.31, 0, 0.31, 0.62])
      k.poly(WHITE, [
        [x - 0.1, 0.7],
        [x + 0.1, 0.7],
        [x * 0.86 + 0.08, 0.5],
        [x * 0.86 - 0.08, 0.5],
      ]);
    return k;
  },
  school: (k) =>
    k
      .fill(YEL)
      .poly(INK, [
        [-0.94, 0.86],
        [0.94, 0.86],
        [0.94, 0.0],
        [0, -0.9],
        [-0.94, 0.0],
      ])
      .poly(YEL, [
        [-0.88, 0.8],
        [0.88, 0.8],
        [0.88, 0.03],
        [0, -0.81],
        [-0.88, 0.03],
      ])
      .man(INK, -0.26, 0.62, 1.05)
      .man(INK, 0.34, 0.62, 0.82)
      .rect(INK, -0.56, -0.06, 0.16, 0.24, 0.03),
  peds_only: (k) => info(k).man(WHITE, -0.3, 0.62, 1.2).man(WHITE, 0.34, 0.62, 0.86),
  parking: (k) => info(k).text('P', 0, 0, 1.5, WHITE, 1.6, 800),
  hospital: (k) => info(k).text('H', 0, 0, 1.4, WHITE, 1.6, 800),
  airport: (k) =>
    info(k).poly(WHITE, [
      [-0.07, -0.74],
      [0, -0.82],
      [0.07, -0.74],
      [0.09, -0.28],
      [0.76, 0.12],
      [0.76, 0.28],
      [0.09, 0.08],
      [0.06, 0.48],
      [0.26, 0.64],
      [0.26, 0.76],
      [0, 0.68],
      [-0.26, 0.76],
      [-0.26, 0.64],
      [-0.06, 0.48],
      [-0.09, 0.08],
      [-0.76, 0.28],
      [-0.76, 0.12],
      [-0.09, -0.28],
    ]),
  port: (k) => {
    info(k)
      .poly(WHITE, [
        [-0.74, 0.08],
        [0.74, 0.08],
        [0.52, 0.42],
        [-0.56, 0.42],
      ])
      .rect(WHITE, -0.42, -0.2, 0.78, 0.22)
      .rect(WHITE, -0.26, -0.44, 0.46, 0.2)
      .rect(WHITE, -0.12, -0.7, 0.16, 0.24);
    return waves(k, WHITE, 0.6);
  },
  train: (k) =>
    info(k)
      .rect(WHITE, -0.44, -0.72, 0.88, 1.14, 0.2)
      .rect(BLUE, -0.32, -0.46, 0.64, 0.4, 0.05)
      .disc(BLUE, 0.08, -0.24, 0.18)
      .disc(BLUE, 0.08, 0.24, 0.18)
      .line(WHITE, 0.1, [
        [-0.28, 0.46],
        [-0.48, 0.74],
      ])
      .line(WHITE, 0.1, [
        [0.28, 0.46],
        [0.48, 0.74],
      ])
      .line(WHITE, 0.08, [
        [-0.36, 0.6],
        [0.36, 0.6],
      ]),
  bus: (k) => info(k).car(WHITE, BLUE, 0, 0.5, 0.95, 1),
  taxi: (k) =>
    info(k)
      .car(WHITE, BLUE, 0, 0.24, 1.15)
      .rect(WHITE, -0.17, -0.7, 0.34, 0.16)
      .text('TAXI', 0, 0.66, 0.36, WHITE, 1.1),
  evac: (k) =>
    info(k, '#0f9a62')
      .man(WHITE, -0.22, 0.5, 1.16)
      .rect(WHITE, 0.42, -0.74, 0.34, 1.26)
      .arrow(
        '#0f9a62',
        0.1,
        [
          [0.46, -0.1],
          [0.6, -0.1],
        ],
        0.11,
      )
      .line(WHITE, 0.09, [
        [-0.74, 0.7],
        [0.76, 0.7],
      ]),
  toilet: (k) =>
    info(k)
      .disc(WHITE, 0.15, -0.38, -0.56)
      .rect(WHITE, -0.56, -0.36, 0.36, 0.5, 0.06)
      .rect(WHITE, -0.5, 0.1, 0.1, 0.52)
      .rect(WHITE, -0.35, 0.1, 0.1, 0.52)
      .rect(WHITE, -0.03, -0.7, 0.06, 1.4)
      .disc(WHITE, 0.15, 0.4, -0.56)
      .poly(WHITE, [
        [0.32, -0.36],
        [0.48, -0.36],
        [0.66, 0.2],
        [0.14, 0.2],
      ])
      .rect(WHITE, 0.3, 0.2, 0.08, 0.42)
      .rect(WHITE, 0.43, 0.2, 0.08, 0.42),
  info: (k) =>
    info(k)
      .disc(WHITE, 0.14, 0, -0.5)
      .rect(WHITE, -0.12, -0.24, 0.24, 0.84)
      .rect(WHITE, -0.24, -0.24, 0.3, 0.12)
      .rect(WHITE, -0.26, 0.52, 0.52, 0.12),
  service: (k) => info(k, GREEN).text('SA', 0, -0.2, 0.8, WHITE, 1.4, 800).text('服务区', 0, 0.48, 0.4, WHITE, 1.5),
  toll: (k) => info(k, GREEN).text('ETC', 0, -0.2, 0.7, WHITE, 1.5, 800).text('收费站', 0, 0.48, 0.4, WHITE, 1.5),
  arrow_up: arrowSign(BLUE, 0),
  arrow_ul: arrowSign(BLUE, -45),
  arrow_ur: arrowSign(BLUE, 45),
  arrow_left: arrowSign(BLUE, -90),
  arrow_right: arrowSign(BLUE, 90),
  garrow_up: arrowSign(GREEN, 0),
  garrow_ul: arrowSign(GREEN, -45),
  garrow_ur: arrowSign(GREEN, 45),
  dia_all: dia(1, 1, 1),
  dia_left: dia(1, 1, 0),
  dia_right: dia(0, 1, 1),
  dia_lr: dia(1, 0, 1),
  oneway_l: oneway(-1),
  oneway_r: oneway(1),
  chev_l: chev(-1),
  chev_r: chev(1),
};

/** Paints the whole atlas into a new canvas. */
export function paintRoadSigns() {
  const c = document.createElement('canvas');
  c.width = c.height = RS_SIZE;
  const g = c.getContext('2d');
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = BLUE;
  g.fillRect(0, 0, RS_SIZE, RS_SIZE);
  const at = (r, f) => {
    if (!r) return;
    g.save();
    g.beginPath();
    g.rect(r.x, r.y, r.w, r.h);
    g.clip();
    const p = pad(r);
    g.translate(r.x + p, r.y + p);
    g.scale(1 - (2 * p) / r.w, 1 - (2 * p) / r.h);
    f(r.w, r.h);
    g.restore();
  };
  const ground = (col, w, h, y = 0) => {
    g.fillStyle = col;
    g.fillRect(-w, y ? y : -h, w * 3, h * 3);
  }; // runs on into the gutter
  const put = (t, x, y, px, col, max, weight = 700) => {
    g.fillStyle = col;
    g.font = `${weight} ${px}px ${FONT}`;
    g.fillText(t, x, y + px * 0.04, max);
  };
  /** Two-line strip: large name with its latin form below; the name gets letter spacing so that short names fill the strip. */
  const strip = (w, h, bg, fg, zh, en) => {
    ground(bg, w, h);
    const n = [...zh].length,
      px = Math.min(60, (w - 14) / n / 1.04),
      gap = n === 2 ? 34 : n === 3 ? 12 : 0;
    [...zh].forEach((ch, i) => put(ch, w / 2 + (i - (n - 1) / 2) * (px + gap), 36, px, fg, px * 1.1));
    put(en, w / 2, 79, 27, fg, w - 14, 600);
  };
  for (const [key] of SIGNS)
    at(cell.sign(key), (w, h) => {
      g.translate(w / 2, h / 2);
      g.scale(w / 2, h / 2);
      DRAW[key](kit(g));
    });
  PLACES.forEach((p, i) => {
    at(cell.place(i, false), (w, h) => strip(w, h, BLUE, WHITE, p.zh, p.en));
    at(cell.place(i, true), (w, h) => strip(w, h, GREEN, WHITE, p.zh, p.en));
  });
  STATIONS.forEach((s) =>
    at(cell.station(s), (w0, h0) => {
      g.scale(w0 / 256, h0 / 96);
      const w = 256,
        h = 96,
        l = RAIL.find((r) => r.stations.some((q) => q[0] === s)),
        n = [...s].length,
        px = Math.min(54, 200 / n);
      ground(WHITE, w, h);
      ground('#' + l.color.toString(16).padStart(6, '0'), w, h, 66);
      [...s].forEach((ch, i) => put(ch, w / 2 + (i - (n - 1) / 2) * (px + (n < 4 ? 14 : 0)), 34, px, INK, px * 1.1));
      put(l.zh, w / 2, 81, 23, WHITE, w - 12);
    }),
  );
  GLYPHS.forEach((ch) => at(cell.glyph(ch), (w, h) => put(ch, w / 2, h / 2, 50, WHITE, 54)));
  [
    [BLUE, WHITE],
    [GREEN, WHITE],
    [WHITE, INK],
  ].forEach(([bg, fg], s) =>
    [...CHARS].forEach((ch) =>
      at(cell.char(ch, s), (w, h) => {
        ground(bg, w, h);
        if (ch === '-') {
          g.fillStyle = fg;
          g.fillRect(7, 30, 22, 7);
        } else put(ch, w / 2, h / 2 + (ch === 'm' ? 3 : 0), 'km%'.includes(ch) ? 46 : 58, fg, w - 2, 700);
      }),
    ),
  );
  [BLUE, GREEN, WHITE, YEL, '#8a5a34'].forEach((col, i) => at(cell.plain(i), (w, h) => ground(col, w, h)));
  // the rim runs on around the cell, so that distant boards keep a clean mix of rim and field
  [BLUE, GREEN].forEach((col, i) => {
    const r = cell.frame(i),
      f = FRAME.rim;
    g.fillStyle = WHITE;
    g.fillRect(r.x - 48, r.y, 160, r.h);
    g.fillStyle = col;
    g.fillRect(r.x + f, r.y + f, r.w - 2 * f, r.h - 2 * f);
  });
  WORDS.forEach((t, i) =>
    at(cell.word(i), (w, h) => {
      const [bg, fg] = i < 8 ? [GREEN, WHITE] : i < 24 ? [WHITE, INK] : [BLUE, WHITE];
      ground(bg, w, h);
      put(t, w / 2, h / 2, 48, fg, w - 16);
    }),
  );
  SHIELDS.forEach((id) =>
    at(cell.shield(id), (w) => {
      const m = w / 2,
        r = (p, col) => {
          g.fillStyle = col;
          g.beginPath();
          p.forEach(([x, y], i) => (i ? g.lineTo(m + x * m, m + y * m) : g.moveTo(m + x * m, m + y * m)));
          g.closePath();
          g.fill();
        },
        k = (s) => (p) => [p[0] * s, p[1] * s];
      if (id[0] !== '#') {
        const o = [
          [-0.62, -0.92],
          [0.62, -0.92],
          [0.92, -0.5],
          [0.92, 0.5],
          [0.62, 0.92],
          [-0.62, 0.92],
          [-0.92, 0.5],
          [-0.92, -0.5],
        ];
        ground(GREEN, w, w);
        r(o, WHITE);
        r(o.map(k(0.9)), '#0b6d49');
        put(id, m, m, id.length > 1 ? 74 : 92, WHITE, 96, 800);
        return;
      }
      const nat = id[1] === 'N',
        o = nat
          ? [
              [-0.8, -0.86],
              [0.8, -0.86],
              [0.94, -0.6],
              [0.5, 0.56],
              [0.2, 0.92],
              [-0.2, 0.92],
              [-0.5, 0.56],
              [-0.94, -0.6],
            ]
          : [
              [-0.52, -0.9],
              [0.52, -0.9],
              [0.98, 0],
              [0.52, 0.9],
              [-0.52, 0.9],
              [-0.98, 0],
            ];
      r(o, WHITE);
      r(o.map(k(0.9)), '#1a4fae');
      put(nat ? '国道' : '都道', m, 32, 21, WHITE, 70);
      put(id.slice(2), m, 68, 58, WHITE, 76, 800);
    }),
  );
  return c;
}
/** Texture for G.uRoadSigns. */
export function makeRoadSignAtlas() {
  const t = new THREE.CanvasTexture(paintRoadSigns());
  t.flipY = false;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.colorSpace = THREE.NoColorSpace;
  return t;
}
