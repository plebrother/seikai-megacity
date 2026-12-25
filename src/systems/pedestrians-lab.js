// Lab page of the crowd: every type in rows, walking on the spot, standing, sitting or with an open umbrella.
//   lab.html?module=/src/systems/pedestrians-lab.js&info=0&yaw=20&pitch=-10[&set=0..3 (8 types each)][&at=x,y,z&dist=..]
import { create } from './pedestrians.js';
import { ST } from './pedestrians-sim.js';
import { PEOPLE, ARMS } from '../props/people.js';
import { KIND } from './pedestrians-nav.js';
export async function lab(app) {
  const set = app.params.has('set') ? +app.params.get('set') : -1,
    L = PEOPLE.map((_, i) => i).filter((i) => set < 0 || i >> 3 === set),
    s = await create(app),
    c = s.crowd,
    cols = 8,
    rows = Math.ceil(L.length / cols);
  app.ground = () => 0;
  const link = {
    id: 1,
    kind: KIND.DECK,
    P: Float64Array.from([-500, 0, 0, 0, 1, 0, 500, 0, 0, 0, 1, 1000]),
    len: 1000,
    lo: -9,
    hi: 9,
    elo: -9,
    ehi: 9,
    br: [],
    dens: 0,
    zone: 3,
  };
  c.addLink(link, 0);
  c.warm = 1;
  const put = (t, x, z, f) => {
    const i = c.born(link, 500, 0, t);
    if (i < 0) return;
    c.x[i] = x;
    c.z[i] = z;
    c.y[i] = -0.05;
    c.yaw[i] = 0.2;
    c.umb[i] = 0;
    f(i);
  };
  L.forEach((t, k) => {
    const x = ((k % cols) - (cols - 1) / 2) * 1.5,
      z = (Math.floor(k / cols) - (rows - 1) / 2) * 7,
      T = PEOPLE[t];
    put(t, x, z + 1.6, (i) => {
      c.amp[i] = T.arms === ARMS.RUN ? 0.75 : 0.38;
      c.w[i] = 6;
    });
    put(t, x + 0.3, z - 0.6, (i) => {
      c.yaw[i] = 2.6;
      c.state[i] = ST.STAND;
    });
    if (T.sit)
      put(t, x, z - 2.4, (i) => {
        c.sit[i] = 1;
        c.state[i] = ST.SIT;
      });
    if (T.rain)
      put(t, x, z - 4, (i) => {
        c.umb[i] = 1;
        c.amp[i] = 0.3;
      });
  });
  c.update = (dt) => {
    for (let i = 0; i < c.cap; i++) if (c.alive[i]) c.phase[i] += c.w[i] * dt;
  };
  app.systems.push(s);
  return { center: [0, 0.9, 0], radius: 5, info: ['people'] };
}
