import { type Rng, shuffle, randInt } from './rng';
import { BALANCE } from './balance';
import pool from './puzzles.json';

/** 81 Zahlen, 0 = leer. Index = Zeile * 9 + Spalte. */
export type Grid = number[];
export type Difficulty = 'leicht' | 'mittel' | 'schwer' | 'experte';
export const DIFFICULTIES: Difficulty[] = ['leicht', 'mittel', 'schwer', 'experte'];

export interface Puzzle {
  givens: Grid;
  solution: Grid;
}

const PEERS: number[][] = (() => {
  const peers: number[][] = [];
  for (let i = 0; i < 81; i++) {
    const r = Math.floor(i / 9), c = i % 9;
    const br = r - (r % 3), bc = c - (c % 3);
    const s = new Set<number>();
    for (let k = 0; k < 9; k++) {
      s.add(r * 9 + k);
      s.add(k * 9 + c);
      s.add((br + Math.floor(k / 3)) * 9 + bc + (k % 3));
    }
    s.delete(i);
    peers.push([...s]);
  }
  return peers;
})();

export function peersOf(cell: number): number[] {
  return PEERS[cell];
}

function candidates(grid: Grid, cell: number): number[] {
  const used = new Array(10).fill(false);
  for (const p of PEERS[cell]) used[grid[p]] = true;
  const out: number[] = [];
  for (let v = 1; v <= 9; v++) if (!used[v]) out.push(v);
  return out;
}

/** Zählt Lösungen bis `limit` (Backtracking mit "wenigste Kandidaten zuerst"). */
export function countSolutions(input: Grid, limit = 2): number {
  const grid = input.slice();
  let count = 0;
  const rec = (): boolean => {
    let best = -1;
    let bestCands: number[] | null = null;
    for (let i = 0; i < 81; i++) {
      if (grid[i] !== 0) continue;
      const c = candidates(grid, i);
      if (c.length === 0) return false;
      if (!bestCands || c.length < bestCands.length) {
        best = i;
        bestCands = c;
        if (c.length === 1) break;
      }
    }
    if (best === -1) {
      count++;
      return count >= limit;
    }
    for (const v of bestCands!) {
      grid[best] = v;
      if (rec()) return true;
    }
    grid[best] = 0;
    return false;
  };
  rec();
  return count;
}

export function solve(input: Grid, rng?: Rng): Grid | null {
  const grid = input.slice();
  const rec = (): boolean => {
    let best = -1;
    let bestCands: number[] | null = null;
    for (let i = 0; i < 81; i++) {
      if (grid[i] !== 0) continue;
      const c = candidates(grid, i);
      if (c.length === 0) return false;
      if (!bestCands || c.length < bestCands.length) {
        best = i;
        bestCands = c;
        if (c.length === 1) break;
      }
    }
    if (best === -1) return true;
    const order = rng ? shuffle(rng, bestCands!) : bestCands!;
    for (const v of order) {
      grid[best] = v;
      if (rec()) return true;
    }
    grid[best] = 0;
    return false;
  };
  return rec() ? grid : null;
}

export function isValidSolution(grid: Grid): boolean {
  if (grid.length !== 81) return false;
  for (let i = 0; i < 81; i++) {
    if (grid[i] < 1 || grid[i] > 9) return false;
    for (const p of PEERS[i]) if (grid[p] === grid[i]) return false;
  }
  return true;
}

/** Erzeugt ein eindeutig lösbares Rätsel. Nur offline/in Tests nutzen (zu langsam für den Server). */
export function generatePuzzle(difficulty: Difficulty, rng: Rng): Puzzle {
  const [minClues, maxClues] = BALANCE.sudoku.clues[difficulty];
  const target = randInt(rng, minClues, maxClues);
  for (;;) {
    const solution = solve(new Array(81).fill(0), rng)!;
    const givens = solution.slice();
    let clues = 81;
    // Symmetrisch entfernen, solange die Lösung eindeutig bleibt.
    for (const i of shuffle(rng, [...Array(41).keys()])) {
      if (clues <= target) break;
      const j = 80 - i;
      const removed = i === j ? 1 : 2;
      if (clues - removed < target - 1) continue;
      const a = givens[i], b = givens[j];
      givens[i] = 0;
      givens[j] = 0;
      if (countSolutions(givens, 2) === 1) clues -= removed;
      else {
        givens[i] = a;
        givens[j] = b;
      }
    }
    if (clues >= minClues && clues <= maxClues) return { givens, solution };
  }
}

/**
 * Mischt ein Rätsel neu, ohne Eindeutigkeit zu verändern:
 * Ziffern tauschen, Zeilen in Bändern, Bänder, Spalten in Stapeln, Stapel, optional spiegeln.
 */
export function transformPuzzle(p: Puzzle, rng: Rng): Puzzle {
  const digits = [0, ...shuffle(rng, [1, 2, 3, 4, 5, 6, 7, 8, 9])];
  const perm = (): number[] => {
    const groups = shuffle(rng, [0, 1, 2]);
    const out: number[] = [];
    for (const g of groups) for (const k of shuffle(rng, [0, 1, 2])) out.push(g * 3 + k);
    return out;
  };
  const rows = perm(), cols = perm();
  const transpose = rng() < 0.5;
  const map = (g: Grid): Grid => {
    const out = new Array(81);
    for (let r = 0; r < 9; r++)
      for (let c = 0; c < 9; c++) {
        let sr = rows[r], sc = cols[c];
        if (transpose) [sr, sc] = [sc, sr];
        out[r * 9 + c] = digits[g[sr * 9 + sc]];
      }
    return out;
  };
  return { givens: map(p.givens), solution: map(p.solution) };
}

export function parseGrid(s: string): Grid {
  return [...s].map((ch) => (ch === '.' ? 0 : Number(ch)));
}
export function gridToString(g: Grid): string {
  return g.map((v) => (v === 0 ? '.' : String(v))).join('');
}

type Pool = Record<Difficulty, { p: string; s: string }[]>;

export function poolSize(d: Difficulty): number {
  return (pool as Pool)[d].length;
}

/** Wählt ein Rätsel aus dem vorab erzeugten Pool und mischt es (schnell genug für den Server). */
export function pickPuzzle(difficulty: Difficulty, rng: Rng): Puzzle {
  const list = (pool as Pool)[difficulty];
  const e = list[Math.floor(rng() * list.length)];
  return transformPuzzle({ givens: parseGrid(e.p), solution: parseGrid(e.s) }, rng);
}

/** true, wenn das Rätsel nur mit "einzigen Kandidaten" und "versteckten Einern" lösbar ist (= einsteigerfreundlich). */
export function solvableBySingles(input: Grid): boolean {
  const g = input.slice();
  const units: number[][] = [];
  for (let k = 0; k < 9; k++) {
    units.push([...Array(9).keys()].map((c) => k * 9 + c));
    units.push([...Array(9).keys()].map((r) => r * 9 + k));
    const br = Math.floor(k / 3) * 3, bc = (k % 3) * 3;
    units.push([...Array(9).keys()].map((i) => (br + Math.floor(i / 3)) * 9 + bc + (i % 3)));
  }
  let progress = true;
  while (progress) {
    progress = false;
    for (let i = 0; i < 81; i++) {
      if (g[i]) continue;
      const c = candidates(g, i);
      if (c.length === 0) return false;
      if (c.length === 1) {
        g[i] = c[0];
        progress = true;
      }
    }
    for (const u of units) {
      for (let v = 1; v <= 9; v++) {
        if (u.some((i) => g[i] === v)) continue;
        const spots = u.filter((i) => g[i] === 0 && candidates(g, i).includes(v));
        if (spots.length === 1) {
          g[spots[0]] = v;
          progress = true;
        }
      }
    }
  }
  return g.every((v) => v !== 0);
}
