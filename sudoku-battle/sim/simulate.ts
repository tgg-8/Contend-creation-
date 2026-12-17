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
import { MONSTERS, type MonsterId } from '../shared/src/monsters';
import { abilitySpec, adventureSetups, applyAdventureResult, makeEnemy, newProfile, myLevel, type Profile } from '../shared/src/progress';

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

/** Duell: beide Monster mit Duell-Werten (wie auf dem Server). Ohne Angabe: zufällige Monster. */
export function simulateGame(skills: [Skill, Skill], settings: [PlayerSettings, PlayerSettings], seed: number, monsters?: [MonsterId, MonsterId]): Result {
  const rng = createRng(seed);
  const ms = monsters ?? [MONSTERS[Math.floor(rng() * MONSTERS.length)].id, MONSTERS[Math.floor(rng() * MONSTERS.length)].id];
  const setup = (i: 0 | 1) => ({
    name: 'AB'[i], monster: ms[i], monsterName: 'AB'[i], settings: settings[i],
    ability: abilitySpec(ms[i], BALANCE.duel.level, true),
  });
  const g: GameState = createGame([setup(0), setup(1)], seed ^ 0x9e3779b9);
  return playOut(g, skills.map((s, i) => ({ skill: s, nextAt: thinkTime(rng, s.secondsPerCell[settings[i].difficulty]) })), rng);
}

/** Spielt eine Partie zu Ende. bots[i] = null → Spieler i ist ein Engine-Bot (Abenteuer-Gegner). */
function playOut(g: GameState, bots: (Bot | null)[], rng: Rng): Result {
  const LIMIT = 60 * 60 * 1000;
  while (g.winner === null && g.time < LIMIT) {
    const p: PlayerIndex = !bots[1] || (bots[0] && bots[0].nextAt <= bots[1].nextAt) ? 0 : 1;
    const bot = bots[p]!;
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

// ---------- Abenteuer ----------

export interface AdventureSummary {
  label: string;
  winRate: number;
  /** Siegquote in den ersten 10 Kämpfen / in den Kämpfen 41–60. */
  earlyWin: number;
  lateWin: number;
  medianMinutes: number;
  stage: number;
  level: number;
  coins: number;
}

/** Ein Spieler kämpft `fights`-mal hintereinander im Abenteuer (mit Level-Aufstieg und Anpassung). */
export function simulateAdventure(skill: Skill, difficulty: Difficulty, fights: number, seed: number, monster: MonsterId = 'blubb'): {
  wins: boolean[];
  minutes: number[];
  profile: Profile;
} {
  const rng = createRng(seed);
  const p = newProfile(seed);
  p.adventure.difficulty = difficulty;
  p.monsters[monster] ??= { level: 1, xp: 0, nickname: monster };
  p.selected = monster;
  const wins: boolean[] = [];
  const minutes: number[] = [];
  for (let i = 0; i < fights; i++) {
    const enemy = makeEnemy(p);
    const g = createGame(adventureSetups(p, enemy), Math.floor(rng() * 2 ** 32));
    const r = playOut(g, [{ skill, nextAt: thinkTime(rng, skill.secondsPerCell[difficulty]) }, null], rng);
    const me = g.players[0];
    const won = r.winner === 0;
    applyAdventureResult(p, enemy, won, me.stats.correct >= 8 ? g.time / me.stats.correct : null, Math.floor(rng() * 2 ** 32));
    wins.push(won);
    minutes.push(r.minutes);
  }
  return { wins, minutes, profile: p };
}

export function runAdventure(label: string, skill: Skill, difficulty: Difficulty, players: number, fights = 60): AdventureSummary {
  const all = Array.from({ length: players }, (_, i) => simulateAdventure(skill, difficulty, fights, 500 + i * 104729));
  const rate = (from: number, to: number) => {
    const xs = all.flatMap((a) => a.wins.slice(from, to));
    return xs.filter(Boolean).length / Math.max(1, xs.length);
  };
  const avg = (f: (a: (typeof all)[number]) => number) => all.reduce((s, a) => s + f(a), 0) / all.length;
  return {
    label,
    winRate: rate(0, fights),
    earlyWin: rate(0, 10),
    lateWin: rate(Math.max(0, fights - 20), fights),
    medianMinutes: median(all.flatMap((a) => a.minutes)),
    stage: avg((a) => a.profile.adventure.stage),
    level: avg((a) => myLevel(a.profile)),
    coins: avg((a) => a.profile.coins),
  };
}

/** Jede Fähigkeit im Duell gegen zufällige andere: Siegquote des Monsters (gleich starke Spieler). */
export function abilityMatrix(n: number): { monster: MonsterId; winRate: number }[] {
  const eq = applyPreset('ausgeglichen', 1);
  return MONSTERS.map((m, mi) => {
    let wins = 0;
    for (let i = 0; i < n; i++) {
      const otherM = MONSTERS[(mi + 1 + (i % (MONSTERS.length - 1))) % MONSTERS.length].id;
      const first = i % 2 === 0;
      const r = simulateGame([SKILLS.mittel, SKILLS.mittel], eq, 7000 + i * 31 + mi * 1_000_003, first ? [m.id, otherM] : [otherM, m.id]);
      if (r.winner === (first ? 0 : 1)) wins++;
    }
    return { monster: m.id, winRate: wins / n };
  });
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
  console.log('\nFähigkeiten im Duell (Siegquote je Monster, gleich starke Spieler)');
  for (const r of abilityMatrix(n)) console.log(r.monster.padEnd(10), `${(r.winRate * 100).toFixed(0)}%`);
  console.log('\nAbenteuer: 60 Kämpfe am Stück je Spieler (Blubb)');
  console.log('Spieler'.padEnd(34), 'Siege', '1–10', '41–60', 'Dauer', 'Stufe', 'Level', 'Coins');
  const advPlayers = Math.max(10, Math.round(n / 10));
  for (const [label, skill, d] of [
    ['durchschnittlich, mittel', SKILLS.mittel, 'mittel'],
    ['stark, schwer', SKILLS.stark, 'schwer'],
    ['Anfänger, leicht', SKILLS.schwach, 'leicht'],
    ['Anfänger, mittel', SKILLS.schwach, 'mittel'],
  ] as const) {
    const a = runAdventure(label, skill, d, advPlayers);
    console.log(
      label.padEnd(34),
      `${(a.winRate * 100).toFixed(0)}%`.padStart(5),
      `${(a.earlyWin * 100).toFixed(0)}%`.padStart(5),
      `${(a.lateWin * 100).toFixed(0)}%`.padStart(5),
      `${a.medianMinutes.toFixed(1)}m`.padStart(6),
      a.stage.toFixed(0).padStart(5),
      a.level.toFixed(1).padStart(5),
      a.coins.toFixed(0).padStart(5),
    );
  }
}
