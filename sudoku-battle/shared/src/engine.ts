/**
 * Spiellogik des Battle-Modus. Rein und deterministisch:
 * Zufall steckt im Zustand (rngState), Zeit kommt nur über `advanceTime`.
 * Läuft auf dem Server und in der Simulation.
 */
import { BALANCE, type SurpriseEffect, type TileType } from './balance';
import type { AbilityId, MonsterId } from './monsters';
import { type Grid, type Puzzle, pickPuzzle } from './sudoku';
import type { PlayerSettings } from './settings';

export type PlayerIndex = 0 | 1;

/** Fähigkeit mit fertig ausgerechneter Stärke (siehe progress.ts). */
export interface AbilitySpec {
  id: AbilityId;
  /** Multiplikator auf die Grundwerte in BALANCE.abilities.values. */
  power: number;
  /** Richtige Zahlen bis zum Auslösen. */
  every: number;
}

/** Computergegner (Abenteuer): handelt im Takt statt Sudoku zu lösen. */
export interface BotSpec {
  /** Mittlere Zeit zwischen zwei Aktionen in ms. */
  intervalMs: number;
  /** Zufällige Streuung ± Anteil. */
  jitter: number;
}

export interface PlayerSetup {
  name: string;
  monster: MonsterId;
  monsterName: string;
  settings: PlayerSettings;
  /** Anzeige: Level des Monsters. */
  level?: number;
  /** Zuschläge in Prozent (aus Level und Seltenheit). */
  bonus?: { hp: number; attack: number };
  ability?: AbilitySpec;
  bot?: BotSpec;
  /** Anzeige: Farbvariante (Farbton-Drehung in Grad) und Boss. */
  hue?: number;
  boss?: boolean;
}

export interface PlayerStats {
  correct: number;
  wrong: number;
  damageDealt: number;
  healed: number;
  laps: number;
  solved: number;
  hintsUsed: number;
  abilities: number;
}

export interface Poison {
  ticksLeft: number;
  nextAt: number;
  damage: number;
  /** Wer das Gift gelegt hat (für die Statistik). */
  from: PlayerIndex;
}

export interface PlayerState extends PlayerSetup {
  maxHp: number;
  hp: number;
  /** Angriffsfaktor (1 = 100 %). */
  attackMult: number;
  pos: number;
  /** Netto-Felder seit dem letzten Rundenbonus; falsche Zahlen ziehen ab. */
  lapProgress: number;
  shield: number;
  doubleNext: boolean;
  weakened: boolean;
  poison: Poison | null;
  puzzle: Puzzle;
  board: Grid;
  hintsLeft: number;
  stats: PlayerStats;
  /** Richtige Zahlen seit dem letzten Auslösen der Fähigkeit. */
  charge: number;
  /** Treffer, die noch teilweise zurückgeworfen werden (Steinpanzer). */
  thorns: number;
  /** Gelähmt: nächster eigener Angriff verpufft. */
  stunned: boolean;
  /** Nur Bots: Spielzeit der nächsten Aktion. */
  botNextAt: number | null;
}

export type GameEvent =
  | { t: 'attack'; from: PlayerIndex; amount: number; blocked: number; kind: 'normal' | 'extra' | 'lap' | 'finale' | 'gift' | 'doppelt' | 'faehigkeit' | 'stachel' }
  | { t: 'heal'; p: PlayerIndex; amount: number }
  | { t: 'shield'; p: PlayerIndex; amount: number }
  | { t: 'status'; p: PlayerIndex; kind: 'doppelt' | 'schwaechen' | 'gift' | 'brand' | 'gelaehmt' | 'verpufft' | 'stacheln' }
  | { t: 'ability'; p: PlayerIndex; ability: AbilityId }
  | { t: 'act'; p: PlayerIndex; value: number }
  | { t: 'move'; p: PlayerIndex; from: number; to: number; steps: number }
  | { t: 'tile'; p: PlayerIndex; tile: TileType; effect: SurpriseEffect | 'start' }
  | { t: 'correct'; p: PlayerIndex; cell: number; value: number }
  | { t: 'wrong'; p: PlayerIndex; cell: number; value: number }
  | { t: 'hint'; p: PlayerIndex; cell: number; value: number }
  | { t: 'lap'; p: PlayerIndex }
  | { t: 'solved'; p: PlayerIndex }
  | { t: 'win'; p: PlayerIndex };

export interface GameState {
  /** Gespielte Zeit in ms (ohne Pausen). */
  time: number;
  players: [PlayerState, PlayerState];
  winner: PlayerIndex | null;
  rngState: number;
}

const other = (p: PlayerIndex): PlayerIndex => (p === 0 ? 1 : 0);

/** mulberry32-Schritt auf dem Zustand. */
function rand(g: GameState): number {
  g.rngState = (g.rngState + 0x6d2b79f5) >>> 0;
  let t = g.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function newPuzzleFor(g: GameState, pl: PlayerState): void {
  pl.puzzle = pickPuzzle(pl.settings.difficulty, () => rand(g));
  pl.board = pl.puzzle.givens.slice();
  pl.hintsLeft = pl.settings.hints;
}

function botDelay(g: GameState, bot: BotSpec): number {
  return Math.max(500, Math.round(bot.intervalMs * (1 + bot.jitter * (2 * rand(g) - 1))));
}

function createPlayer(g: GameState, s: PlayerSetup): PlayerState {
  const bonus = s.bonus ?? { hp: 0, attack: 0 };
  const maxHp = Math.round(s.settings.hp * (1 + bonus.hp / 100));
  const pl: PlayerState = {
    ...s,
    maxHp,
    hp: maxHp,
    attackMult: (s.settings.attack / 100) * (1 + bonus.attack / 100),
    pos: 0,
    lapProgress: 0,
    shield: 0,
    doubleNext: false,
    weakened: false,
    poison: null,
    puzzle: { givens: [], solution: [] },
    board: [],
    hintsLeft: 0,
    stats: { correct: 0, wrong: 0, damageDealt: 0, healed: 0, laps: 0, solved: 0, hintsUsed: 0, abilities: 0 },
    charge: 0,
    thorns: 0,
    stunned: false,
    botNextAt: null,
  };
  if (s.bot) pl.botNextAt = botDelay(g, s.bot);
  else newPuzzleFor(g, pl);
  return pl;
}

export function createGame(setups: [PlayerSetup, PlayerSetup], seed: number): GameState {
  const g = { time: 0, winner: null, rngState: seed >>> 0 } as unknown as GameState;
  g.players = [createPlayer(g, setups[0]), createPlayer(g, setups[1])];
  return g;
}

// ---------- Kampf ----------

/** Angriff von `from` auf das gegnerische Tier. `consume` = verbraucht Doppelt/Schwächung. */
function attack(g: GameState, from: PlayerIndex, base: number, kind: Extract<GameEvent, { t: 'attack' }>['kind'], ev: GameEvent[], consume = true): number {
  if (g.winner !== null) return 0;
  const a = g.players[from];
  const d = g.players[other(from)];
  let amount = base * a.attackMult;
  let shownKind = kind;
  if (consume && a.stunned) {
    a.stunned = false;
    ev.push({ t: 'status', p: from, kind: 'verpufft' });
    return 0;
  }
  if (consume) {
    if (a.doubleNext) {
      amount *= BALANCE.effects.doubleFactor;
      a.doubleNext = false;
      if (kind === 'normal') shownKind = 'doppelt';
    }
    if (a.weakened) {
      amount *= BALANCE.effects.weakenFactor;
      a.weakened = false;
    }
  }
  amount *= overtimeFactor(g);
  const lead = d.hp / d.maxHp - a.hp / a.maxHp; // > 0: Gegner steht besser da
  if (lead > 0) amount *= 1 + BALANCE.combat.comeback * lead;
    amount = Math.max(1, Math.round(amount));
  const blocked = Math.min(d.shield, amount);
  d.shield -= blocked;
  const dealt = amount - blocked;
  d.hp = Math.max(0, d.hp - dealt);
  a.stats.damageDealt += dealt;
  ev.push({ t: 'attack', from, amount: dealt, blocked, kind: shownKind });
  checkWin(g, ev);
  // Steinpanzer: ein Teil des Treffers fliegt zurück.
  if (d.thorns > 0 && dealt > 0 && g.winner === null) {
    d.thorns--;
    const back = Math.min(a.hp, Math.max(1, Math.round(dealt * (BALANCE.abilities.values.steinpanzer.thornsFactor ?? 0.5))));
    a.hp -= back;
    d.stats.damageDealt += back;
    ev.push({ t: 'attack', from: other(from), amount: back, blocked: 0, kind: 'stachel' });
    checkWin(g, ev);
  }
  return dealt;
}

function addShield(g: GameState, p: PlayerIndex, amount: number, max: number, ev: GameEvent[]): void {
  const pl = g.players[p];
  const before = pl.shield;
  pl.shield = Math.max(before, Math.min(max, pl.shield + Math.round(amount)));
  ev.push({ t: 'shield', p, amount: pl.shield - before });
}

function burn(g: GameState, p: PlayerIndex, ticks: number, ev: GameEvent[]): void {
  const opp = g.players[other(p)];
  const left = opp.poison && opp.poison.from === p ? opp.poison.ticksLeft : 0;
  opp.poison = {
    ticksLeft: Math.max(left, ticks),
    nextAt: opp.poison?.nextAt ?? g.time + BALANCE.effects.poison.intervalMs,
    damage: BALANCE.effects.poison.damagePerTick,
    from: p,
  };
  ev.push({ t: 'status', p: other(p), kind: 'brand' });
}

function fireAbility(g: GameState, p: PlayerIndex, ev: GameEvent[]): void {
  const pl = g.players[p];
  const spec = pl.ability;
  if (!spec || g.winner !== null) return;
  const V = BALANCE.abilities.values[spec.id];
  const pw = spec.power;
  const opp = g.players[other(p)];
  pl.stats.abilities++;
  ev.push({ t: 'ability', p, ability: spec.id });
  switch (spec.id) {
    case 'heilquelle':
      heal(g, p, (V.heal ?? 0) * pw, ev);
      break;
    case 'funkenregen':
    case 'feueratem':
      attack(g, p, (V.damage ?? 0) * pw, 'faehigkeit', ev, false);
      if (g.winner === null) burn(g, p, Math.round((V.burnTicks ?? 0) * pw), ev);
      break;
    case 'flauschschild':
      addShield(g, p, (V.shield ?? 0) * pw, BALANCE.abilities.maxShield, ev);
      break;
    case 'sporen':
      attack(g, p, (V.damage ?? 0) * pw, 'faehigkeit', ev, false);
      if (g.winner === null) {
        opp.weakened = true;
        ev.push({ t: 'status', p: other(p), kind: 'schwaechen' });
      }
      break;
    case 'schnappbiss':
      attack(g, p, (V.damage ?? 0) * pw, 'faehigkeit', ev, false);
      break;
    case 'steinpanzer':
      addShield(g, p, (V.shield ?? 0) * pw, BALANCE.abilities.maxShield, ev);
      pl.thorns = Math.max(pl.thorns, Math.round((V.thorns ?? 0) * Math.min(pw, 1.5)));
      ev.push({ t: 'status', p, kind: 'stacheln' });
      break;
    case 'blitz':
      attack(g, p, (V.damage ?? 0) * pw, 'faehigkeit', ev, false);
      if (g.winner === null) {
        opp.stunned = true;
        if (opp.botNextAt !== null) opp.botNextAt += BALANCE.abilities.stunDelayMs;
        ev.push({ t: 'status', p: other(p), kind: 'gelaehmt' });
      }
      break;
    case 'mondbiss': {
      const dealt = attack(g, p, (V.damage ?? 0) * pw, 'faehigkeit', ev, false);
      if (g.winner === null && dealt > 0) heal(g, p, dealt, ev);
      break;
    }
  }
}

/** Nach jeder richtigen Zahl / Bot-Aktion: Fähigkeit aufladen und ggf. auslösen. */
function charge(g: GameState, p: PlayerIndex, ev: GameEvent[]): void {
  const pl = g.players[p];
  if (!pl.ability || g.winner !== null) return;
  pl.charge++;
  if (pl.charge >= pl.ability.every) {
    pl.charge = 0;
    fireAbility(g, p, ev);
  }
}

/** Verlängerung: Angriffe werden nach langer Spielzeit stärker. */
export function overtimeFactor(g: { time: number }): number {
  const o = BALANCE.combat.overtime;
  const over = g.time / 60_000 - o.startMin;
  return over > 0 ? 1 + over * o.perMin : 1;
}

function heal(g: GameState, p: PlayerIndex, amount: number, ev: GameEvent[]): void {
  const pl = g.players[p];
  const real = Math.min(pl.maxHp - pl.hp, Math.round(amount));
  pl.hp += real;
  pl.stats.healed += real;
  ev.push({ t: 'heal', p, amount: real });
}

function checkWin(g: GameState, ev: GameEvent[]): void {
  if (g.winner !== null) return;
  for (const p of [0, 1] as PlayerIndex[]) {
    if (g.players[p].hp <= 0) {
      g.winner = other(p);
      ev.push({ t: 'win', p: g.winner });
      return;
    }
  }
}

function applyEffect(g: GameState, p: PlayerIndex, effect: SurpriseEffect, mult: number, ev: GameEvent[]): void {
  const E = BALANCE.effects;
  const me = g.players[p];
  const opp = g.players[other(p)];
  switch (effect) {
    case 'extra':
      attack(g, p, E.extraDamage * mult, 'extra', ev, false);
      break;
    case 'gift':
      opp.poison = {
        ticksLeft: Math.round(E.poison.ticks * mult),
        nextAt: g.time + E.poison.intervalMs,
        damage: E.poison.damagePerTick,
        from: p,
      };
      ev.push({ t: 'status', p: other(p), kind: 'gift' });
      break;
    case 'schwaechen':
      opp.weakened = true;
      ev.push({ t: 'status', p: other(p), kind: 'schwaechen' });
      break;
    case 'heilen':
      heal(g, p, E.heal * mult, ev);
      break;
    case 'schild':
      addShield(g, p, E.shield * mult, E.maxShield, ev);
      break;
    case 'doppelt':
      me.doubleNext = true;
      ev.push({ t: 'status', p, kind: 'doppelt' });
      break;
  }
}

function landOn(g: GameState, p: PlayerIndex, ev: GameEvent[]): void {
  const tile = BALANCE.path.tiles[g.players[p].pos];
  if (tile === 'start') {
    ev.push({ t: 'tile', p, tile, effect: 'start' });
    heal(g, p, BALANCE.combat.startHeal, ev);
    return;
  }
  if (tile === 'ueberraschung') {
    const list = BALANCE.effects.surprise;
    const total = list.reduce((s, e) => s + e.weight, 0);
    let r = rand(g) * total;
    let chosen = list[0].effect;
    for (const e of list) {
      r -= e.weight;
      if (r < 0) {
        chosen = e.effect;
        break;
      }
    }
    ev.push({ t: 'tile', p, tile, effect: chosen });
    applyEffect(g, p, chosen, BALANCE.effects.surpriseMultiplier, ev);
    return;
  }
  ev.push({ t: 'tile', p, tile, effect: tile });
  applyEffect(g, p, tile, 1, ev);
}

function move(g: GameState, p: PlayerIndex, steps: number, ev: GameEvent[]): void {
  const pl = g.players[p];
  const L = BALANCE.path.tiles.length;
  const from = pl.pos;
  pl.pos = (pl.pos + steps) % L;
  pl.lapProgress += steps;
  ev.push({ t: 'move', p, from, to: pl.pos, steps });
  while (pl.lapProgress >= L && g.winner === null) {
    pl.lapProgress -= L;
    pl.stats.laps++;
    ev.push({ t: 'lap', p });
    attack(g, p, BALANCE.combat.lapBonus.damage, 'lap', ev, false);
    heal(g, p, BALANCE.combat.lapBonus.heal, ev);
  }
  if (g.winner === null) landOn(g, p, ev);
}

function isSolved(pl: PlayerState): boolean {
  return pl.board.every((v) => v !== 0);
}

function afterFill(g: GameState, p: PlayerIndex, ev: GameEvent[]): void {
  const pl = g.players[p];
  if (g.winner !== null || !isSolved(pl)) return;
  pl.stats.solved++;
  ev.push({ t: 'solved', p });
  attack(g, p, BALANCE.combat.finaleDamage, 'finale', ev, false);
  if (g.winner === null) newPuzzleFor(g, pl);
}

// ---------- Aktionen ----------

function validCell(cell: unknown): cell is number {
  return typeof cell === 'number' && Number.isInteger(cell) && cell >= 0 && cell < 81;
}

/** Spieler `p` trägt `value` in `cell` ein. Liefert Ereignisse (leer = ignoriert). */
export function placeNumber(g: GameState, p: PlayerIndex, cell: number, value: number): GameEvent[] {
  const ev: GameEvent[] = [];
  if (g.winner !== null || !validCell(cell)) return ev;
  if (!Number.isInteger(value) || value < 1 || value > 9) return ev;
  const pl = g.players[p];
  if (pl.bot) return ev;
  if (pl.board[cell] !== 0) return ev; // vorgegeben oder schon gelöst
  if (pl.puzzle.solution[cell] === value) {
    pl.board[cell] = value;
    pl.stats.correct++;
    ev.push({ t: 'correct', p, cell, value });
    attack(g, p, BALANCE.combat.baseDamage, 'normal', ev, true);
    if (g.winner === null) move(g, p, value, ev);
    afterFill(g, p, ev);
    charge(g, p, ev);
  } else {
    pl.stats.wrong++;
    const L = BALANCE.path.tiles.length;
    const back = BALANCE.combat.wrongStepBack;
    const from = pl.pos;
    pl.pos = (((pl.pos - back) % L) + L) % L;
    pl.lapProgress -= back;
    ev.push({ t: 'wrong', p, cell, value });
    ev.push({ t: 'move', p, from, to: pl.pos, steps: -back });
  }
  return ev;
}

/** Hinweis: trägt die richtige Zahl ein (gewählte Zelle oder zufällige), ohne Angriff/Bewegung. */
export function useHint(g: GameState, p: PlayerIndex, cell?: number): GameEvent[] {
  const ev: GameEvent[] = [];
  const pl = g.players[p];
  if (g.winner !== null || pl.hintsLeft <= 0 || pl.bot) return ev;
  let target = validCell(cell) && pl.board[cell] === 0 ? cell : -1;
  if (target < 0) {
    const empty = pl.board.map((v, i) => (v === 0 ? i : -1)).filter((i) => i >= 0);
    if (empty.length === 0) return ev;
    target = empty[Math.floor(rand(g) * empty.length)];
  }
  pl.hintsLeft--;
  pl.stats.hintsUsed++;
  pl.board[target] = pl.puzzle.solution[target];
  ev.push({ t: 'hint', p, cell: target, value: pl.board[target] });
  afterFill(g, p, ev);
  return ev;
}

/** Bot-Aktion: würfelt 1–9, greift an, zieht und lädt die Fähigkeit. */
function botAct(g: GameState, p: PlayerIndex, ev: GameEvent[]): void {
  const pl = g.players[p];
  const value = 1 + Math.floor(rand(g) * 9);
  pl.stats.correct++;
  ev.push({ t: 'act', p, value });
  attack(g, p, BALANCE.combat.baseDamage, 'normal', ev, true);
  if (g.winner === null) move(g, p, value, ev);
  charge(g, p, ev);
  pl.botNextAt = g.time + botDelay(g, pl.bot!);
}

/** Nächstes geplantes Ereignis (Gift oder Bot), sortiert nach Zeit. */
function nextEvent(g: GameState): { at: number; p: PlayerIndex; kind: 'gift' | 'bot' } | null {
  let best: { at: number; p: PlayerIndex; kind: 'gift' | 'bot' } | null = null;
  for (const p of [0, 1] as PlayerIndex[]) {
    const pl = g.players[p];
    if (pl.poison && (!best || pl.poison.nextAt < best.at)) best = { at: pl.poison.nextAt, p, kind: 'gift' };
    if (pl.botNextAt !== null && (!best || pl.botNextAt < best.at)) best = { at: pl.botNextAt, p, kind: 'bot' };
  }
  return best;
}

/** Lässt Spielzeit vergehen (nur während das Spiel läuft!). Verarbeitet Gift und Bot-Aktionen. */
export function advanceTime(g: GameState, ms: number): GameEvent[] {
  const ev: GameEvent[] = [];
  if (g.winner !== null || ms <= 0) return ev;
  const end = g.time + ms;
  for (;;) {
    const next = nextEvent(g);
    if (!next || next.at > end || g.winner !== null) break;
    g.time = Math.max(g.time, next.at);
    if (next.kind === 'bot') {
      botAct(g, next.p, ev);
      continue;
    }
    const victim = g.players[next.p];
    const po = victim.poison!;
    const dmg = Math.min(victim.hp, po.damage);
    victim.hp -= dmg;
    g.players[po.from].stats.damageDealt += dmg;
    ev.push({ t: 'attack', from: po.from, amount: dmg, blocked: 0, kind: 'gift' });
    po.ticksLeft--;
    po.nextAt += BALANCE.effects.poison.intervalMs;
    if (po.ticksLeft <= 0) victim.poison = null;
    checkWin(g, ev);
  }
  if (g.winner === null) g.time = end;
  return ev;
}

/** Zeitpunkt (Spielzeit) des nächsten geplanten Ereignisses, oder null. */
export function nextScheduledTime(g: GameState): number | null {
  if (g.winner !== null) return null;
  return nextEvent(g)?.at ?? null;
}
