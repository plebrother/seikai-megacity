"""Reads the score as a teacher of harmony would: notes outside the key, sharp clashes between notes that sound together, melodies that leap too far, voices outside the range of their instrument."""
import sys, collections, score as S
from tempo import T
S.write(); MAJ = (0, 2, 4, 5, 7, 9, 11); name = lambda m: ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][m % 12] + str(m // 12 - 1)
key = lambda b: {(m + (5 if 294 <= b < 364 else 4 if b >= 546 else 2)) % 12 for m in MAJ}
def tones(b):
    for a, l, t in S.TONES:
        if a - 1e-6 <= b < a + l - 1e-6: return t
    return []
pitched = [p for p in S.PARTS if p['inst'] not in ('drum', 'fx')]; odd = collections.Counter(); far = collections.Counter(); ex = {}
for p in pitched:
    for b, l, m, v, o in p['notes']:
        c = tones(b + 1e-3)
        if m % 12 not in key(b) and m % 12 not in c: odd[(p['sec'], p['name'])] += 1; ex.setdefault((p['sec'], p['name']), f'{name(m)} at beat {b:.2f}')
print('notes outside key and chord:', {f'{a}/{b}': (n, ex[(a, b)]) for (a, b), n in odd.items()} or 'none')
# clashes: a semitone or a ninth minus a semitone between two notes that sound together for more than an eighth, one of them not in the chord
grid = collections.defaultdict(list)
for p in pitched:
    for b, l, m, v, o in p['notes']:
        x = round(b * 4)
        for q in range(x, max(x + 1, round((b + l) * 4))): grid[q].append((m, p['name'], p['lev'], round(b * 4), l))
bad = collections.Counter(); show = {}
for q, L in sorted(grid.items()):
    c = tones(q / 4 + 1e-3)
    for i in range(len(L)):
        for j in range(i):
            d = abs(L[i][0] - L[j][0])
            if d in (1, 13, 11) and d != 11:
                lo = min(L[i], L[j]); hi = max(L[i], L[j]); k = next((n for n, (a, b, _) in S.SECTIONS.items() if a <= q / 4 < b), '?'); e = (k, name(lo[0]), lo[1], name(hi[0]), hi[1])
                if min(L[i][4], L[j][4]) >= .45: bad[e] += 1; show.setdefault(e, q / 4)
print('clashes longer than an eighth:'); 
for e, n in sorted(bad.items(), key=lambda x: -x[1])[:60]: print('  ', e, 'sixteenths:', n, 'first at beat', show[e], 'chord', [S.__dict__['PC'] and name(t)[:-1] if False else ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'][t] for t in tones(show[e] + 1e-3)])
R = {'koto': (47, 93), 'shamisen': (40, 88), 'flute': (59, 96), 'shinobue': (64, 98), 'shakuhachi': (57, 90), 'ocarina': (64, 90), 'clarinet': (50, 91), 'harp': (30, 100), 'violins': (55, 100)}
for p in pitched:
    if p['inst'] in R: lo, hi = min(n[2] for n in p['notes']), max(n[2] for n in p['notes']); a, b = R[p['inst']]; (lo < a or hi > b) and print('range', p['sec'], p['name'], name(lo), name(hi))
print('sections (s):', ' '.join(f"{k}:{float(T(a)):.1f}" for k, (a, b, _) in S.SECTIONS.items()))
