/**
 * Erzeugt den Rätsel-Vorrat (shared/src/puzzles.json).
 * Aufruf: npm run gen-puzzles
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRng } from '../src/rng';
import { BALANCE } from '../src/balance';
import { DIFFICULTIES, countSolutions, generatePuzzle, gridToString, solvableBySingles, type Difficulty } from '../src/sudoku';

const rng = createRng(20261217);
const out = {} as Record<Difficulty, { p: string; s: string }[]>;
for (const d of DIFFICULTIES) {
  out[d] = [];
  while (out[d].length < BALANCE.sudoku.poolSize) {
    const pz = generatePuzzle(d, rng);
    if (countSolutions(pz.givens, 2) !== 1) continue;
    const singles = solvableBySingles(pz.givens);
    // leicht/mittel: nur mit einfachen Techniken lösbar; schwer/experte: braucht mehr.
    if ((d === 'leicht' || d === 'mittel') !== singles) continue;
    out[d].push({ p: gridToString(pz.givens), s: gridToString(pz.solution) });
  }
  console.log(d, out[d].length);
}
writeFileSync(fileURLToPath(new URL('../src/puzzles.json', import.meta.url)), JSON.stringify(out));
