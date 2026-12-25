// Which lots would stay empty or monotonous? Counts candidate archetypes for every zone or lot table, lot size and intensity, and names the storeys and special uses nobody draws yet.
//   node verify/coverage.mjs [--zone RES_LOW] [--min 3]      Exits with 1 when a lot size has no choice at all or a use has no archetype.
import os from 'node:os';
try {
  os.setPriority(os.constants.priority[process.env.HEAVY_FIRST ? 'PRIORITY_BELOW_NORMAL' : 'PRIORITY_LOW']);
} catch {
  /* keep the normal one */
}
import { ZONES } from '../core/constants.js';
import { loadRegistry } from '../src/buildings/index.js';
import { USES } from '../src/buildings/uses.js';
import { LOT_KINDS, SHARES, BINS, BAND } from '../gen/lib/lot-table.mjs';
const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
/** Zone and quarter whose archetypes stand on the lots of a table of gen/lib/lot-table.mjs. */
const home = (tab) =>
  ZONES[tab] !== undefined
    ? [tab]
    : tab === 'TERRACE'
      ? ['RES_MID', 'london']
      : [Object.values(BAND).find((q) => q[1] === tab)?.[0] || 'MIXED'];
const reg = await loadRegistry(),
  min = +arg('min', 3),
  only = arg('zone');
for (const e of reg.errors) console.log('LOAD ERROR', e.family, e.error);
let holes = 0,
  none = 0;
for (const [tab, kinds] of Object.entries(LOT_KINDS)) {
  const [zone, style] = home(tab);
  if (only && only !== zone && only !== tab) continue;
  const L = reg.list.filter(
      (a) => a.zones?.[zone] && a.family !== 'generic' && !a.use && (style ? a.style === style : !a.style),
    ),
    bad = [];
  let n = 0,
    sum = 0;
  for (const {
    r: [w0, w1, d0, d1],
  } of kinds)
    for (let i = 0; i <= 8; i++)
      for (let j = 0; j <= 6; j++)
        for (const int of [0.15, 0.4, 0.65, 0.9]) {
          const w = w0 + ((w1 - w0) * i) / 8,
            d = d0 + ((d1 - d0) * j) / 6,
            c = L.filter(
              (a) =>
                w >= a.w[0] &&
                w <= a.w[1] &&
                d >= a.d[0] &&
                d <= a.d[1] &&
                int >= (a.int?.[0] ?? 0) - 0.08 &&
                int <= (a.int?.[1] ?? 1) + 0.08 &&
                a.corner !== 'only',
            ).length;
          n++;
          sum += c;
          if (!c) none++;
          if (c < min) bad.push(`${w.toFixed(0)}x${d.toFixed(0)}@${int}:${c}`);
        }
  const dry = BINS.filter(
    ([lo, hi], i) => (SHARES[tab]?.[i] || 0) >= 2 && !L.some((a) => a.floors[0] <= hi && a.floors[1] >= lo),
  ).map(([lo, hi]) => (lo === hi ? lo : `${lo}-${hi}`));
  holes += bad.length;
  console.log(
    `${tab.padEnd(11)}${(tab === zone ? '' : `(${style || zone})`).padEnd(13)} ${String(L.length).padStart(3)} archetypes, mean choice ${(sum / n).toFixed(1).padStart(5)}, thin spots ${((bad.length / n) * 100).toFixed(0).padStart(3)} %  ${bad.filter((_, i) => i % Math.ceil(bad.length / 6 || 1) === 0).join(' ')}${dry.length ? `  NO HOUSES OF ${dry.join(', ')} FLOORS` : ''}`,
  );
}
const by = new Map();
for (const a of reg.list) if (a.use) by.set(a.use, (by.get(a.use) || 0) + 1);
const lost = Object.keys(USES).filter((u) => !by.has(u)),
  odd = [...by.keys()].filter((u) => !USES[u]);
console.log(`special uses with archetypes: ${[...by].map(([u, n]) => `${u} ${n}`).join(', ') || 'none'}`);
if (lost.length) console.log(`USES WITHOUT ARCHETYPE (family): ${lost.map((u) => `${u} (${USES[u].by})`).join(', ')}`);
if (odd.length) console.log(`unknown uses: ${odd.join(' ')}`);
console.log(
  holes
    ? `${holes} thin spots (fewer than ${min} choices), ${none} of them without any choice`
    : 'every lot has a choice',
);
process.exitCode = none || lost.length ? 1 : 0;
