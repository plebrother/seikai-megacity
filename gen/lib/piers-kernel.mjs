// Worker of stage 65: rates the places along the decks. It knows everything but the piers themselves, which the main thread adds one row after the other.
import { Env } from './piers-env.mjs';
import { Roads } from './piers-plan.mjs';
import { Rails } from './piers-rail.mjs';
import { lineStyle } from '../../src/layers/rail-track.js';

let roads,
  rails,
  rows,
  memo = null;
export function init(S) {
  const env = Env.open(S.env);
  rails = new Rails(env);
  rails.list(S.pieces, () => true);
  roads = new Roads(env);
  rows = S.rows.map((r) => ({
    L: r.L,
    list: r.list.map(([id, rev, off]) => ({ D: env.decks.get(id), rev: !!rev, off })),
  }));
  rows.forEach((ch, i) => {
    roads.order.set(ch, i);
    for (const q of ch.list) roads.place.set(q.D.id, { ch, q });
  });
}
/** { r: run, k: piece } of a railway or { c: row, a, b: places from..to } of a road. */
export function job(j) {
  if (j.r !== undefined) {
    const run = rails.runs[j.r];
    return rails.sections(run.list[j.k], run.line, run.kind, lineStyle(run.line, run.kind)).map((v) => rails.strip(v));
  }
  const ch = rows[j.c];
  if (memo?.c !== j.c) memo = { c: j.c, S: roads.sections(ch) };
  const S = memo.S;
  roads.rate(ch, S, j.a, j.b);
  return S.slice(j.a, j.b).map((u) => (u.carried ? 0 : u.b ? roads.strip(u.b) : null));
}
