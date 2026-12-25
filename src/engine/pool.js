// Pool of build workers with a priority queue. request(msg, priority, key) -> { promise, cancel(), setPriority(p), started }
//   key: requests with the same key (one tile file) go to the same worker when it is free.
//   Answers are unpacked in drain(ms), called once per frame, so that a burst of finished cells cannot stop a frame. Without frames a timer does it.
//   hold = true: hand out no new cells, the main thread is behind. The small answers that finished cells wait for still go out.
const DEEP = 2; // requests a worker has at a time: the next file loads while it builds
const LIFE = 220; // cells a worker builds before a fresh one takes its place: garbage piles up to 300 MB in each of them and cannot be collected from outside
export class BuildPool {
  constructor(n, base, world, layers) {
    this.q = [];
    this.id = 1;
    this.errors = [];
    this.ws = [];
    this.inbox = [];
    this.home = new Map();
    this.hold = false;
    this.dirty = false;
    this.timer = 0;
    this.last = 0;
    this.make = () =>
      new Promise((ok) => {
        const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
        w.jobs = [];
        w.up = false;
        w.built = 0;
        w.onmessage = (ev) => {
          if (!w.up && !w.old) {
            w.up = true;
            for (const e of ev.data.errors)
              if (!this.errors.some((x) => x.error === e.error && x.family === e.family && x.layer === e.layer))
                this.errors.push(e);
            this.ws.push(w);
            ok(w); // every worker finds the same ones
            this.pump();
            return;
          }
          this.inbox.push({ ev, it: w.jobs.shift() });
          if (w.old && !w.jobs.length) this.end(w);
          this.timer ||= setTimeout(() => this.late(), 120);
          this.pump();
        };
        w.onerror = (e) => {
          this.report(e.message || 'worker error');
          if (!w.up) {
            w.terminate();
            ok(null);
          }
        };
        w.postMessage({ type: 'init', base, world, layers });
      });
    this.ready = Promise.all(Array.from({ length: n }, () => this.make()));
  }
  /** The next one is started first and takes over when it can work, so that nobody waits. One at a time. */
  renew(w) {
    if (this.renewing || w.old) return;
    this.renewing = true;
    this.make().then((v) => {
      this.renewing = false;
      if (!v) {
        w.built = 0;
        return;
      }
      w.old = true;
      w.up = false;
      if (!w.jobs.length) this.end(w);
    });
  }
  end(w) {
    const i = this.ws.indexOf(w);
    if (i >= 0) this.ws.splice(i, 1);
    for (const [k, v] of this.home) if (v === w) this.home.delete(k);
    w.terminate();
  }
  report(e) {
    if (this.errors.length < 200) {
      this.errors.push(e);
      console.error('[build]', e);
    }
  }
  request(msg, pr = 0, key = null) {
    const it = {
      msg: { ...msg, id: this.id++ },
      pr,
      key,
      dead: false,
      started: false,
      cancel: () => {
        if (!it.started && !it.dead) {
          it.dead = true;
          this.dirty = true;
        }
      },
      setPriority: (p) => {
        it.pr = p;
        this.dirty = true;
      },
    };
    it.promise = new Promise((ok, fail) => {
      it.ok = ok;
      it.fail = fail;
    });
    this.q.push(it);
    this.dirty = true;
    this.soon ||=
      queueMicrotask(() => {
        this.soon = null;
        this.pump();
      }) || 1;
    return it;
  }
  pump() {
    if (this.dirty) {
      this.q = this.q.filter((i) => !i.dead).sort((a, b) => a.pr - b.pr);
      this.dirty = false;
    }
    for (let i = 0; i < this.q.length;) {
      if (this.hold && this.q[i].msg.type === 'cell') {
        i++;
        continue;
      }
      let w = this.home.get(this.q[i].key);
      if (!w || w.jobs.length >= DEEP || !w.up) {
        w = null;
        for (const v of this.ws) if (v.up && v.jobs.length < DEEP && (!w || v.jobs.length < w.jobs.length)) w = v;
      }
      if (!w) return;
      const it = this.q.splice(i, 1)[0];
      if (it.key !== null) {
        this.home.delete(it.key);
        this.home.set(it.key, w);
        if (this.home.size > 400) this.home.delete(this.home.keys().next().value);
      }
      it.started = true;
      w.jobs.push(it);
      w.postMessage(it.msg);
      if (it.msg.type === 'cell' && ++w.built > LIFE) this.renew(w);
    }
  }
  /** Hands results to whoever asked, for at most ms milliseconds (at least one). Reading ev.data is what takes the time. */
  drain(ms) {
    const t0 = (this.last = performance.now());
    let n = 0;
    while (n < this.inbox.length && (!n || performance.now() - t0 < ms)) {
      const { ev, it } = this.inbox[n++],
        d = ev.data;
      if (d.errors?.length) for (const e of d.errors) this.report(e);
      if (d.failed) {
        this.report(d.failed);
        it.fail(new Error(d.failed));
      } else it.ok(d);
    }
    this.inbox.splice(0, n);
    this.pump();
  }
  late() {
    this.timer = 0;
    if (!this.inbox.length) return;
    if (performance.now() - this.last > 100) this.drain(1000);
    if (this.inbox.length) this.timer = setTimeout(() => this.late(), 120);
  }
  /** Unfinished requests that belong to no tile: props, landmarks. */
  get loose() {
    let n = 0;
    for (const i of this.q) if (!i.dead && i.key === null) n++;
    for (const b of this.inbox) if (b.it.key === null) n++;
    for (const w of this.ws) for (const i of w.jobs) if (i.key === null) n++;
    return n;
  }
  get pending() {
    let n = this.inbox.length;
    for (const i of this.q) if (!i.dead) n++;
    for (const w of this.ws) n += w.jobs.length;
    return n;
  }
}
