// Machine-wide slots for heavy programs (pages on the GPU, generator runs): many runs share one computer. First come, first served.
// A slot is the file build/.locks/<kind>-<i>, a waiting program has a ticket in build/.locks/queue. SLOT_FIRST=1 in the environment goes to the head of the queue.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const LOCK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../build/.locks'),
  QUEUE = path.join(LOCK, 'queue'),
  me = String(process.pid);
let serial = 0;
const alive = (p) => {
    try {
      process.kill(p, 0);
      return true;
    } catch (e) {
      return e.code === 'EPERM';
    }
  },
  gone = (f) => {
    try {
      fs.unlinkSync(f);
    } catch {
      /* already gone */
    }
  };
/** Waits for one of n slots of a kind. Returns the function that gives it back (also done when the program ends); its `id` is the name of the slot. wait: longest time in ms. */
export async function slot(kind, n, { wait = Infinity, onWait } = {}) {
  fs.mkdirSync(QUEUE, { recursive: true });
  const t0 = Date.now(),
    name = `${kind}-${process.env.SLOT_FIRST ? 0 : 1}${String(t0).padStart(14, '0')}-${me}-${serial++}`,
    ticket = path.join(QUEUE, name),
    leave = () => gone(ticket);
  fs.writeFileSync(ticket, me);
  process.on('exit', leave);
  try {
    for (let k = 0; ; k++) {
      if (k % 8 === 7)
        try {
          const d = new Date();
          fs.utimesSync(ticket, d, d);
        } catch {
          fs.writeFileSync(ticket, me);
        }
      let ahead = 0;
      for (const f of fs.readdirSync(QUEUE)) {
        if (!f.startsWith(kind + '-') || f >= name) continue;
        const q = path.join(QUEUE, f);
        let age = 0;
        try {
          age = Date.now() - fs.statSync(q).mtimeMs;
        } catch {
          continue;
        }
        if (age > 900000 || !alive(+f.split('-')[2])) gone(q);
        else if (age < 60000) ahead++;
      }
      const free = [];
      for (let i = 0; i < n; i++) {
        const f = path.join(LOCK, `${kind}-${i}`);
        let p;
        try {
          p = +fs.readFileSync(f, 'utf8');
        } catch {
          free.push(f);
          continue;
        }
        if (p && !alive(p)) {
          gone(f);
          free.push(f);
        }
      }
      if (ahead < free.length)
        for (const f of free)
          try {
            fs.writeFileSync(f, me, { flag: 'wx' });
            const back = () => {
              try {
                if (fs.readFileSync(f, 'utf8') === me) fs.unlinkSync(f);
              } catch {
                /* already free */
              }
            };
            process.on('exit', back);
            back.id = path.basename(f);
            return back;
          } catch {
            /* somebody was faster */
          }
      if (!k) onWait?.();
      if (Date.now() - t0 > wait) throw new Error(`no free ${kind} slot after ${Math.round(wait / 60000)} minutes`);
      await new Promise((r) => setTimeout(r, 250 + Math.random() * 250));
    }
  } finally {
    leave();
  }
}
