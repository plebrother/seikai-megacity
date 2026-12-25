// Where the metro trains are. Uses the city timetable (core/railops.js, or the network app.trains already built);
// a line the timetable cannot run gets a simple shuttle service so that no tunnel is ever empty.
const OPS = () => import('../../core/railops.js').catch(() => null);
const CARS = Array.from({ length: 8 }, (_, i) => ({ off: (3.5 - i) * 20, len: 20 }));
/** Even headway shuttle: accelerate, cruise, brake, wait 30 s. */
class Shuttle {
  constructor(l) {
    const st = l.stations
        .filter((q) => q.kind === 'under' || l.metro)
        .map((q) => q.s)
        .sort((a, b) => a - b),
      n = st.length;
    this.l = l;
    this.ok = n > 1 && l.L > 400;
    if (!this.ok) return;
    const V = 19,
      A = 0.9,
      legs = [],
      leg = (a, b) => {
        const d = Math.abs(b - a),
          v = Math.min(V, Math.sqrt(d * A));
        legs.push({ a, b, d, v, t: d / v + v / A, dir: Math.sign(b - a) });
      };
    if (l.closed) for (let i = 0; i < n; i++) leg(st[i], i === n - 1 ? st[0] + l.L : st[i + 1]);
    else {
      for (let i = 1; i < n; i++) leg(st[i - 1], st[i]);
      for (let i = n - 1; i > 0; i--) leg(st[i], st[i - 1]);
    }
    this.A = A;
    this.legs = legs;
    this.C = 0;
    for (const g of legs) {
      g.t0 = this.C;
      this.C += g.t + 30;
    }
    this.n = Math.max(1, Math.round(this.C / 200));
  }
  each(t, out, cb) {
    for (const rev of this.l.closed ? [0, 1] : [0])
      for (let k = 0; k < this.n; k++) {
        const p = (((t + (k * this.C) / this.n + rev * 77) % this.C) + this.C) % this.C;
        let i = this.legs.length - 1;
        while (i && this.legs[i].t0 > p) i--;
        const g = this.legs[i],
          u = Math.min(p - g.t0, g.t),
          ta = g.v / this.A,
          d = u < ta ? (this.A * u * u) / 2 : u < g.t - ta ? g.v * (u - ta / 2) : g.d - (this.A * (g.t - u) ** 2) / 2;
        let s = g.a + g.dir * d;
        if (rev) s = this.l.L - s;
        out.cars = CARS;
        out.dir = rev ? -g.dir : g.dir;
        cb(this.l, s, out);
      }
  }
}
class Timetable {
  constructor(l, op, O) {
    this.l = l;
    this.op = op;
    this.O = O;
    this.o = {};
  }
  each(t, out, cb) {
    const { op, O, o } = this;
    for (const tr of op.trains) {
      O.position(op, tr, t, o);
      if (o.state === 'off') continue;
      out.cars = tr.cars;
      out.dir = o.dir;
      out.op = op;
      out.sv = tr.sv;
      out.O = O;
      out.door = o.door || 0;
      out.doorSide = out.door > 0 ? O.platformSide(op, o) : 0;
      cb(this.l, o.s + (this.l.pre || 0), out);
    }
  }
}
export function trainSource(app, lines, json, jobs) {
  const src = new Map(),
    out = {
      cars: CARS,
      dir: 1,
      door: 0,
      doorSide: 0,
      op: null,
      sv: null,
      O: null,
      /** Side of the axis at s, -1..1 (1 = left track); between them in crossovers. */ side(l, s) {
        if (!this.op) return this.dir;
        const q = s - (l.pre || 0),
          b = Math.abs(this.op.tracks[0].off(q)) || 1.9;
        return Math.max(-1, Math.min(1, this.O.lateral(this.op, this.sv, this.dir, q) / b));
      },
    };
  const use = new Map();
  for (const l of json.lines || [])
    for (const n of new Set((l.stations || []).map((s) => s.name).filter(Boolean))) use.set(n, (use.get(n) || 0) + 1);
  const imp = (n) => Math.min(1, ((use.get(n) || 1) - 1) / 3);
  let ready = false;
  OPS().then((O) => {
    for (const l of lines)
      jobs.push(() => {
        let s = null;
        if (O)
          try {
            const op =
              app.trains?.net?.lines?.get?.(l.id) ||
              O.buildLine(
                json.lines.find((q) => String(q.id) === l.id),
                imp,
              );
            if (op.trains.length) s = new Timetable(l, op, O);
          } catch {
            s = null;
          }
        if (!s) {
          s = new Shuttle(l);
          if (!s.ok) return;
        }
        src.set(l.id, s);
      });
    ready = true;
  });
  return {
    get ready() {
      return ready;
    },
    each(t, cb) {
      for (const s of src.values()) {
        out.op = null;
        out.door = 0;
        out.doorSide = 0;
        s.each(t, out, cb);
      }
    },
  };
}
