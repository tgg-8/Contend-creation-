import { describe, it, expect } from 'vitest';
import { createRng } from '../src/rng';
import { BALANCE } from '../src/balance';
import pool from '../src/puzzles.json' with { type: 'json' };
import {
  DIFFICULTIES, countSolutions, generatePuzzle, isValidSolution, parseGrid, pickPuzzle,
  solvableBySingles, solve, transformPuzzle,
} from '../src/sudoku';

describe('Sudoku-Generator', () => {
  it('erzeugt eindeutig lösbare Rätsel mit passender Hinweisanzahl', () => {
    const rng = createRng(1);
    for (const d of DIFFICULTIES) {
      const p = generatePuzzle(d, rng);
      const clues = p.givens.filter((v) => v).length;
      const [min, max] = BALANCE.sudoku.clues[d];
      expect(clues).toBeGreaterThanOrEqual(min);
      expect(clues).toBeLessThanOrEqual(max);
      expect(countSolutions(p.givens, 2)).toBe(1);
      expect(isValidSolution(p.solution)).toBe(true);
      expect(solve(p.givens)).toEqual(p.solution);
      p.givens.forEach((v, i) => v && expect(v).toBe(p.solution[i]));
    }
  });

  it('Transformation erhält Gültigkeit und Eindeutigkeit', () => {
    const rng = createRng(2);
    const p = generatePuzzle('mittel', rng);
    for (let k = 0; k < 20; k++) {
      const t = transformPuzzle(p, rng);
      expect(isValidSolution(t.solution)).toBe(true);
      expect(countSolutions(t.givens, 2)).toBe(1);
      expect(solve(t.givens)).toEqual(t.solution);
      expect(t.givens.filter((v) => v).length).toBe(p.givens.filter((v) => v).length);
    }
  });

  it('alle Pool-Rätsel sind eindeutig, korrekt und richtig eingestuft', () => {
    for (const d of DIFFICULTIES) {
      const list = (pool as Record<string, { p: string; s: string }[]>)[d];
      expect(list.length).toBe(BALANCE.sudoku.poolSize);
      for (const e of list) {
        const g = parseGrid(e.p);
        expect(countSolutions(g, 2)).toBe(1);
        expect(solve(g)).toEqual(parseGrid(e.s));
        expect(solvableBySingles(g)).toBe(d === 'leicht' || d === 'mittel');
      }
    }
  });

  it('pickPuzzle ist schnell genug für den Gratis-Server (<10 ms)', () => {
    const rng = createRng(3);
    pickPuzzle('schwer', rng);
    const t0 = performance.now();
    for (let i = 0; i < 100; i++) pickPuzzle('schwer', rng);
    expect((performance.now() - t0) / 100).toBeLessThan(2);
  });

  it('erkennt mehrdeutige Rätsel', () => {
    expect(countSolutions(new Array(81).fill(0), 2)).toBe(2);
  });
});
