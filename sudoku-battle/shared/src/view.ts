/** Was ein Gerät sehen darf. Enthält NIE die Lösung. */
import type { GameState, PlayerIndex, PlayerState, PlayerStats } from './engine';
import type { AbilityId, MonsterId } from './monsters';
import type { PlayerSettings } from './settings';

export interface PublicPlayer {
  name: string;
  monster: MonsterId;
  monsterName: string;
  level: number;
  hue: number;
  boss: boolean;
  bot: boolean;
  ability: AbilityId | null;
  /** Ladung der Fähigkeit: charge von every. */
  charge: number;
  every: number;
  thorns: number;
  stunned: boolean;
  hp: number;
  maxHp: number;
  pos: number;
  lapProgress: number;
  shield: number;
  doubleNext: boolean;
  weakened: boolean;
  poisoned: boolean;
  /** Ausgefüllte Felder / alle Felder im aktuellen Sudoku. */
  filled: number;
  settings: PlayerSettings;
  stats: PlayerStats;
}

export interface MyBoard {
  /** Aktuelle Werte (inkl. Vorgaben). */
  board: number[];
  /** true = vorgegebene Zahl. */
  given: boolean[];
  hintsLeft: number;
}

export interface GameView {
  time: number;
  winner: PlayerIndex | null;
  me: PlayerIndex;
  players: [PublicPlayer, PublicPlayer];
  board: MyBoard;
}

function pub(pl: PlayerState): PublicPlayer {
  return {
    name: pl.name,
    monster: pl.monster,
    monsterName: pl.monsterName,
    level: pl.level ?? 1,
    hue: pl.hue ?? 0,
    boss: !!pl.boss,
    bot: !!pl.bot,
    ability: pl.ability?.id ?? null,
    charge: pl.charge,
    every: pl.ability?.every ?? 0,
    thorns: pl.thorns,
    stunned: pl.stunned,
    hp: pl.hp,
    maxHp: pl.maxHp,
    pos: pl.pos,
    lapProgress: pl.lapProgress,
    shield: pl.shield,
    doubleNext: pl.doubleNext,
    weakened: pl.weakened,
    poisoned: pl.poison !== null,
    filled: pl.board.filter((v) => v !== 0).length,
    settings: pl.settings,
    stats: { ...pl.stats },
  };
}

export function viewFor(g: GameState, me: PlayerIndex): GameView {
  const pl = g.players[me];
  return {
    time: g.time,
    winner: g.winner,
    me,
    players: [pub(g.players[0]), pub(g.players[1])],
    board: {
      board: pl.board.slice(),
      given: pl.puzzle.givens.map((v) => v !== 0),
      hintsLeft: pl.hintsLeft,
    },
  };
}
