import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { BALANCE } from '../src/balance';
import { advanceTime, createGame, placeNumber, type AbilitySpec, type GameEvent, type GameState, type PlayerIndex, type PlayerSetup } from '../src/engine';
import { defaultSettings } from '../src/settings';
import { viewFor } from '../src/view';
import type { AbilityId } from '../src/monsters';

const COMEBACK = BALANCE.combat.comeback;
beforeAll(() => { (BALANCE.combat as { comeback: number }).comeback = 0; });
afterAll(() => { (BALANCE.combat as { comeback: number }).comeback = COMEBACK; });

function setup(ability?: Partial<AbilitySpec> & { id: AbilityId }, extra: Partial<PlayerSetup> = {}): PlayerSetup {
  return {
    name: 'A', monster: 'blubb', monsterName: 'A', settings: defaultSettings(),
    ability: ability ? { power: 1, every: 1, ...ability } : undefined,
    ...extra,
  };
}
function game(a?: AbilityId, b?: AbilityId, every = 1): GameState {
  return createGame([setup(a ? { id: a, every } : undefined), setup(b ? { id: b, every } : undefined)], 11);
}
function correct(g: GameState, p: PlayerIndex): GameEvent[] {
  const pl = g.players[p];
  const cell = pl.board.findIndex((v) => v === 0);
  return placeNumber(g, p, cell, pl.puzzle.solution[cell]);
}
function after(ev: GameEvent[], t: string) {
  const i = ev.findIndex((e) => e.t === 'ability');
  return ev.slice(i + 1).filter((e) => e.t === t);
}

describe('Fähigkeiten', () => {
  it('laden mit richtigen Zahlen und lösen nach `every` aus', () => {
    const g = game('schnappbiss', undefined, 3);
    expect(correct(g, 0).some((e) => e.t === 'ability')).toBe(false);
    expect(correct(g, 0).some((e) => e.t === 'ability')).toBe(false);
    expect(g.players[0].charge).toBe(2);
    expect(correct(g, 0).some((e) => e.t === 'ability')).toBe(true);
    expect(g.players[0].charge).toBe(0);
    expect(g.players[0].stats.abilities).toBe(1);
  });

  it('falsche Zahlen und Hinweise laden nicht', () => {
    const g = game('schnappbiss', undefined, 2);
    const pl = g.players[0];
    const cell = pl.board.findIndex((v) => v === 0);
    placeNumber(g, 0, cell, (pl.puzzle.solution[cell] % 9) + 1);
    expect(pl.charge).toBe(0);
  });

  it('Heilquelle heilt', () => {
    const g = game('heilquelle');
    g.players[0].hp = 40;
    const heal = after(correct(g, 0), 'heal')[0] as Extract<GameEvent, { t: 'heal' }>;
    expect(heal.amount).toBe(Math.round(BALANCE.abilities.values.heilquelle.heal!));
  });

  it('Schnappbiss macht Fähigkeitsschaden', () => {
    const g = game('schnappbiss');
    const hit = after(correct(g, 0), 'attack')[0] as Extract<GameEvent, { t: 'attack' }>;
    expect(hit.kind).toBe('faehigkeit');
    expect(hit.amount).toBe(Math.round(BALANCE.abilities.values.schnappbiss.damage!));
  });

  it('Funkenregen und Feueratem setzen in Brand (Schaden über Zeit)', () => {
    for (const id of ['funkenregen', 'feueratem'] as const) {
      const g = game(id);
      correct(g, 0);
      expect(g.players[1].poison?.from).toBe(0);
      const hp = g.players[1].hp;
      const ev = advanceTime(g, 60_000);
      expect(ev.filter((e) => e.t === 'attack' && e.kind === 'gift').length).toBeGreaterThan(0);
      expect(g.players[1].hp).toBeLessThan(hp);
    }
  });

  it('Flauschschild baut Schild auf (mit Obergrenze)', () => {
    const g = game('flauschschild');
    for (let i = 0; i < 6; i++) correct(g, 0);
    expect(g.players[0].shield).toBeGreaterThan(0);
    expect(g.players[0].shield).toBeLessThanOrEqual(BALANCE.abilities.maxShield);
  });

  it('Sporenwolke schwächt den Gegner', () => {
    const g = game('sporen');
    correct(g, 0);
    expect(g.players[1].weakened).toBe(true);
  });

  it('Blitzschlag lähmt: nächster Angriff des Gegners verpufft', () => {
    const g = game('blitz');
    correct(g, 0);
    expect(g.players[1].stunned).toBe(true);
    const hp = g.players[0].hp;
    const ev = correct(g, 1);
    expect(ev.some((e) => e.t === 'status' && e.kind === 'verpufft')).toBe(true);
    expect(ev.some((e) => e.t === 'attack' && e.from === 1 && e.kind === 'normal')).toBe(false);
    expect(g.players[1].stunned).toBe(false);
    expect(g.players[0].hp).toBeLessThanOrEqual(hp);
  });

  it('Steinpanzer wirft Treffer teilweise zurück', () => {
    const g = game('steinpanzer');
    correct(g, 0);
    expect(g.players[0].thorns).toBeGreaterThan(0);
    g.players[0].shield = 0;
    const ev = correct(g, 1);
    expect(ev.some((e) => e.t === 'attack' && e.kind === 'stachel' && e.from === 0)).toBe(true);
  });

  it('Mondbiss heilt um den angerichteten Schaden', () => {
    const g = game('mondbiss');
    g.players[0].hp = 30;
    const ev = correct(g, 0);
    const i = ev.findIndex((e) => e.t === 'ability');
    const hit = ev.slice(i).find((e) => e.t === 'attack') as Extract<GameEvent, { t: 'attack' }>;
    const heal = ev.slice(i).find((e) => e.t === 'heal') as Extract<GameEvent, { t: 'heal' }>;
    expect(heal.amount).toBe(hit.amount);
  });
});

describe('Computergegner (Bot)', () => {
  function botGame(interval = 1000): GameState {
    return createGame([setup(), setup({ id: 'schnappbiss', every: 4 }, { bot: { intervalMs: interval, jitter: 0 } })], 5);
  }

  it('hat kein Sudoku und handelt im Takt', () => {
    const g = botGame();
    expect(g.players[1].board).toEqual([]);
    const ev = advanceTime(g, 10_500);
    expect(ev.filter((e) => e.t === 'act').length).toBe(10);
    expect(ev.some((e) => e.t === 'ability' && e.p === 1)).toBe(true);
    expect(g.players[0].hp).toBeLessThan(g.players[0].maxHp);
  });

  it('nimmt keine Zahlen und Hinweise an', () => {
    const g = botGame();
    expect(placeNumber(g, 1, 0, 1)).toEqual([]);
  });

  it('gelähmt zögert er', () => {
    const g = botGame(1000);
    g.players[0].ability = { id: 'blitz', power: 1, every: 1 };
    correct(g, 0);
    expect(g.players[1].botNextAt).toBe(1000 + BALANCE.abilities.stunDelayMs);
  });

  it('Ansicht zeigt Bot, Level und Ladung, aber keine Lösung', () => {
    const g = botGame();
    const v = viewFor(g, 0);
    expect(v.players[1].bot).toBe(true);
    expect(v.players[1].every).toBe(4);
    expect(JSON.stringify(v)).not.toContain('solution');
  });
});

describe('Verlängerung', () => {
  it('Angriffe werden nach langer Spielzeit stärker', () => {
    const g = game();
    const o = BALANCE.combat.overtime;
    g.time = (o.startMin + 5) * 60_000;
    const hp = g.players[1].hp;
    const ev = correct(g, 0);
    const hit = ev.find((e) => e.t === 'attack') as Extract<GameEvent, { t: 'attack' }>;
    expect(hit.amount).toBe(Math.round(BALANCE.combat.baseDamage * (1 + 5 * o.perMin)));
    expect(g.players[1].hp).toBeLessThan(hp);
  });
});
