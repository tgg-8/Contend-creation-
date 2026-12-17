/**
 * Simuliert viele Partien mit Bot-Spielern, um das Balancing zu prüfen.
 * Aufruf: npm run sim            (Standard: 400 Partien je Paarung)
 *         npm run sim -- 1000
 */
import { createGame, placeNumber, useHint, advanceTime, type GameState, type PlayerIndex } from '../shared/src/engine';
import { applyPreset, type PlayerSettings } from '../shared/src/settings';
import { createRng, type Rng } from '../shared/src/rng';
import type { Difficulty } from '../shared/src/sudoku';
import { BALANCE, type PresetId } from '../shared/src/balance';

/** Sekunden pro richtig gesetzter Zahl und Fehlerquote je Schwierigkeit. Grobe Werte typischer Spieler. */
export interface Skill {
  label: string;
  secondsPerCell: Record<Difficulty, number>;
  errorRate: Record<Difficulty, number>;
}

export const SKILLS: Record<string, Skill> = {
  stark: {
    label: 'stark',
    secondsPerCell: { leicht: 6, mittel: 9, schwer: 15, experte: 24 },
    errorRate: { leicht: 0.02, mittel: 0.03, schwer: 0.04, experte: 0.05 },
  },
  mittel: {
    label: 'durchschnittlich',
    secondsPerCell: { leicht: 11, mittel: 17, schwer: 30, experte: 48 },
    errorRate: { leicht: 0.04, mittel: 0.06, schwer: 0.08, experte: 0.1 },
  },
  schwach: {
    label: 'Anfänger',
    secondsPerCell: { leicht: 17, mittel: 30, schwer: 55, experte: 90 },
    errorRate: { leicht: 0.07, mittel: 0.1, schwer: 0.14, experte: 0.18 },
  },
};

interface Bot {
  skill: Skill;
  nextAt: number;
}

function thinkTime(rng: Rng, mean: number): number {
  // log-normal-artige Streuung, mindestens 1,5 s
  const z = Math.sqrt(-2 * Math.log(rng() || 1e-9)) * Math.cos(2 * Math.PI * rng());
  return Math.max(1.5, mean * Math.exp(0.45 * z - 0.1)) * 1000;
}

export interface Result {
  winner: PlayerIndex | null;
  minutes: number;
  wrong: [number, number];
  laps: [number, number];
  solved: [number, number];
}

export function simulateGame(skills: [Skill, Skill], settings: [PlayerSettings, PlayerSettings], seed: number): Result {
  const rng = createRng(seed);
  const g: GameState = createGame(
    [
      { name: 'A', animal: 'katze', animalName: 'A', settings: settings[0] },
      { name: 'B', animal: 'hase', animalName: 'B', settings: settings[1] },
    ],
    seed ^ 0x9e3779b9,
  );
  const bots: Bot[] = skills.map((s, i) => ({ skill: s, nextAt: thinkTime(rng, s.secondsPerCell[settings[i].difficulty]) }));
  const LIMIT = 60 * 60 * 1000;
  while (g.winner === null && g.time < LIMIT) {
    const p: PlayerIndex = bots[0].nextAt <= bots[1].nextAt ? 0 : 1;
    const bot = bots[p];
    advanceTime(g, bot.nextAt - g.time);
    if (g.winner !== null) break;
    const pl = g.players[p];
    const d = pl.settings.difficulty;
    const empty = pl.board.map((v, i) => (v === 0 ? i : -1)).filter((i) => i >= 0);
    const cell = empty[Math.floor(rng() * empty.length)];
    // Hinweise: werden über das Sudoku verteilt genutzt, wenn man "hängt".
    if (pl.hintsLeft > 0 && rng() < pl.hintsLeft / Math.max(1, empty.length)) {
      useHint(g, p, cell);
      bot.nextAt = g.time + 2000;
      continue;
    }
    if (rng() < bot.skill.errorRate[d]) {
      const sol = pl.puzzle.solution[cell];
      placeNumber(g, p, cell, ((sol + Math.floor(rng() * 8)) % 9) + 1);
      bot.nextAt = g.time + thinkTime(rng, bot.skill.secondsPerCell[d] * 0.4);
    } else {
      placeNumber(g, p, cell, pl.puzzle.solution[cell]);
      bot.nextAt = g.time + thinkTime(rng, bot.skill.secondsPerCell[d]);
    }
  }
  return {
    winner: g.winner,
    minutes: g.time / 60000,
    wrong: [g.players[0].stats.wrong, g.players[1].stats.wrong],
    laps: [g.players[0].stats.laps, g.players[1].stats.laps],
    solved: [g.players[0].stats.solved, g.players[1].stats.solved],
  };
}

function median(a: number[]): number {
  const s = a.slice().sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
}
function pct(a: number[], q: number): number {
  const s = a.slice().sort((x, y) => x - y);
  return s[Math.floor(s.length * q)];
}

export interface Summary {
  label: string;
  winRateB: number;
  median: number;
  p10: number;
  p90: number;
  avgLaps: number;
  avgSolved: number;
}

export function run(label: string, skills: [Skill, Skill], settings: [PlayerSettings, PlayerSettings], n: number): Summary {
  const rs = Array.from({ length: n }, (_, i) => simulateGame(skills, settings, 1000 + i * 7919));
  const mins = rs.map((r) => r.minutes);
  return {
    label,
    winRateB: rs.filter((r) => r.winner === 1).length / n,
    median: median(mins),
    p10: pct(mins, 0.1),
    p90: pct(mins, 0.9),
    avgLaps: rs.reduce((s, r) => s + r.laps[0] + r.laps[1], 0) / n / 2,
    avgSolved: rs.reduce((s, r) => s + r.solved[0] + r.solved[1], 0) / n / 2,
  };
}

export function scenarios(n: number): Summary[] {
  const out: Summary[] = [];
  const eq = applyPreset('ausgeglichen', 1);
  out.push(run('durchschnittlich vs. durchschnittlich, Ausgeglichen', [SKILLS.mittel, SKILLS.mittel], eq, n));
  const both = (d: Difficulty): [PlayerSettings, PlayerSettings] => [{ ...eq[0], difficulty: d }, { ...eq[1], difficulty: d }];
  out.push(run('stark vs. stark, beide schwer', [SKILLS.stark, SKILLS.stark], both('schwer'), n));
  out.push(run('Anfänger vs. Anfänger, beide leicht', [SKILLS.schwach, SKILLS.schwach], both('leicht'), n));
  for (const weak of ['mittel', 'schwach'] as const) {
    for (const preset of ['ausgeglichen', 'leicht', 'gross'] as PresetId[]) {
      out.push(run(`stark vs. ${SKILLS[weak].label} (B), ${BALANCE.presets[preset].label}`, [SKILLS.stark, SKILLS[weak]], applyPreset(preset, 1), n));
    }
  }
  return out;
}

// Direkt ausgeführt → Tabelle ausgeben
if (process.argv[1]?.includes('simulate')) {
  const n = Number(process.argv[2] ?? 400);
  console.log(`Simulation mit ${n} Partien je Zeile\n`);
  console.log('Szenario'.padEnd(55), 'Sieg B', 'Median', '10%–90%', 'Runden', 'Sudokus');
  for (const s of scenarios(n)) {
    console.log(
      s.label.padEnd(55),
      `${(s.winRateB * 100).toFixed(0)}%`.padStart(6),
      `${s.median.toFixed(1)}m`.padStart(6),
      `${s.p10.toFixed(1)}–${s.p90.toFixed(1)}m`.padStart(11),
      s.avgLaps.toFixed(1).padStart(6),
      s.avgSolved.toFixed(2).padStart(7),
    );
  }
}
