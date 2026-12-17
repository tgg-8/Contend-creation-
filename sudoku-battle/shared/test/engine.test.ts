import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { BALANCE } from '../src/balance';
import { advanceTime, createGame, placeNumber, useHint, type GameState, type PlayerIndex, type PlayerSetup } from '../src/engine';
import { defaultSettings, applyPreset, sanitizeSettings } from '../src/settings';
import { viewFor } from '../src/view';

const L = BALANCE.path.tiles.length;
const HP = BALANCE.settings.defaults.hp;
const COMEBACK = BALANCE.combat.comeback;
// Die meisten Tests prüfen Grundwerte ohne Aufholmechanik.
beforeAll(() => { (BALANCE.combat as { comeback: number }).comeback = 0; });
afterAll(() => { (BALANCE.combat as { comeback: number }).comeback = COMEBACK; });

function setup(over: Partial<PlayerSetup['settings']> = {}): PlayerSetup {
  return { name: 'A', monster: 'blubb', monsterName: 'Mochi', settings: { ...defaultSettings(), ...over } };
}
function game(seed = 7, s0 = {}, s1 = {}): GameState {
  return createGame([setup(s0), setup(s1)], seed);
}
function emptyCell(g: GameState, p: PlayerIndex, value?: number): number {
  const pl = g.players[p];
  return pl.board.findIndex((v, i) => v === 0 && (value === undefined || pl.puzzle.solution[i] === value));
}
function wrongValue(g: GameState, p: PlayerIndex, cell: number): number {
  return (g.players[p].puzzle.solution[cell] % 9) + 1;
}
/** Bereitet Spieler so vor, dass er auf einem bestimmten Feld landet. */
function placeAt(g: GameState, p: PlayerIndex, pos: number) {
  g.players[p].pos = pos;
  g.players[p].lapProgress = pos;
}

describe('richtige Zahl', () => {
  it('trägt ein, greift mit Grundschaden an und rückt um den Zahlwert vor', () => {
    const g = game();
    // Feld 0 + v soll ein "heilen"-Feld sein, damit kein Zusatzschaden stört.
    const healTile = BALANCE.path.tiles.indexOf('heilen');
    const cell = emptyCell(g, 0, healTile)!;
    expect(cell).toBeGreaterThanOrEqual(0);
    const ev = placeNumber(g, 0, cell, healTile);
    expect(g.players[0].board[cell]).toBe(healTile);
    expect(g.players[1].hp).toBe(HP - BALANCE.combat.baseDamage);
    expect(g.players[0].pos).toBe(healTile);
    expect(ev.map((e) => e.t)).toEqual(['correct', 'attack', 'move', 'tile', 'heal']);
  });

  it('ignoriert vorgegebene und bereits gelöste Felder (kein doppelter Angriff)', () => {
    const g = game();
    const given = g.players[0].board.findIndex((v) => v !== 0);
    expect(placeNumber(g, 0, given, g.players[0].board[given])).toEqual([]);
    const cell = emptyCell(g, 0);
    const v = g.players[0].puzzle.solution[cell];
    placeNumber(g, 0, cell, v);
    const hp = g.players[1].hp;
    expect(placeNumber(g, 0, cell, v)).toEqual([]);
    expect(g.players[1].hp).toBe(hp);
  });

  it('ignoriert ungültige Eingaben', () => {
    const g = game();
    expect(placeNumber(g, 0, -1, 3)).toEqual([]);
    expect(placeNumber(g, 0, 81, 3)).toEqual([]);
    expect(placeNumber(g, 0, emptyCell(g, 0), 0)).toEqual([]);
    expect(placeNumber(g, 0, emptyCell(g, 0), 10)).toEqual([]);
    expect(placeNumber(g, 0, 1.5, 3)).toEqual([]);
  });

  it('Angriffsstärke skaliert den Schaden', () => {
    const g = game(7, { attack: 200 });
    const healTile = BALANCE.path.tiles.indexOf('heilen');
    placeNumber(g, 0, emptyCell(g, 0, healTile), healTile);
    expect(g.players[1].hp).toBe(HP - BALANCE.combat.baseDamage * 2);
  });
});

describe('falsche Zahl', () => {
  it('wird nicht eingetragen, 3 Felder zurück, kein Feldeffekt, Rundenfortschritt sinkt', () => {
    const g = game();
    placeAt(g, 0, 10);
    const cell = emptyCell(g, 0);
    const hp0 = g.players[0].hp, hp1 = g.players[1].hp;
    const ev = placeNumber(g, 0, cell, wrongValue(g, 0, cell));
    expect(g.players[0].board[cell]).toBe(0);
    expect(g.players[0].pos).toBe(7);
    expect(g.players[0].lapProgress).toBe(7);
    expect(ev.map((e) => e.t)).toEqual(['wrong', 'move']);
    expect([g.players[0].hp, g.players[1].hp]).toEqual([hp0, hp1]);
    expect(g.players[0].stats.wrong).toBe(1);
  });

  it('am Start rückwärts über die Startlinie: kein Rundenbonus durch Raten', () => {
    const g = game();
    const cell = emptyCell(g, 0);
    placeNumber(g, 0, cell, wrongValue(g, 0, cell));
    expect(g.players[0].pos).toBe(L - 3);
    expect(g.players[0].lapProgress).toBe(-3);
    // 3 Felder vor → wieder auf Start, aber kein Bonus
    const c3 = emptyCell(g, 0, 3);
    const ev = placeNumber(g, 0, c3, 3);
    expect(g.players[0].pos).toBe(0);
    expect(ev.some((e) => e.t === 'lap')).toBe(false);
  });
});

describe('Rundenbonus', () => {
  it('nach 30 Netto-Feldern: Bonusschaden + Heilung', () => {
    const g = game();
    placeAt(g, 0, L - 2);
    g.players[0].hp = 50;
    const c = emptyCell(g, 0, 3);
    const ev = placeNumber(g, 0, c, 3);
    expect(g.players[0].pos).toBe(1);
    expect(g.players[0].lapProgress).toBe(1);
    expect(g.players[0].stats.laps).toBe(1);
    expect(ev.some((e) => e.t === 'lap')).toBe(true);
    expect(ev.some((e) => e.t === 'attack' && e.kind === 'lap')).toBe(true);
  });
});

describe('Feldeffekte', () => {
  function landOnTile(tile: string, seed = 7) {
    const g = game(seed);
    const idx = BALANCE.path.tiles.indexOf(tile as never);
    placeAt(g, 0, idx - 1);
    const ev = placeNumber(g, 0, emptyCell(g, 0, 1), 1);
    return { g, ev };
  }

  it('Extraschaden', () => {
    const { g } = landOnTile('extra');
    expect(g.players[1].hp).toBe(HP - BALANCE.combat.baseDamage - BALANCE.effects.extraDamage);
  });

  it('Gift tickt nur mit vergehender Spielzeit', () => {
    const { g } = landOnTile('gift');
    const hp = g.players[1].hp;
    expect(g.players[1].poison).not.toBeNull();
    const P = BALANCE.effects.poison;
    advanceTime(g, P.intervalMs - 1);
    expect(g.players[1].hp).toBe(hp);
    advanceTime(g, 1);
    expect(g.players[1].hp).toBe(hp - P.damagePerTick);
    advanceTime(g, P.intervalMs * 100);
    expect(g.players[1].hp).toBe(hp - P.damagePerTick * P.ticks);
    expect(g.players[1].poison).toBeNull();
  });

  it('Schwächung halbiert den nächsten gegnerischen Angriff', () => {
    const { g } = landOnTile('schwaechen');
    expect(g.players[1].weakened).toBe(true);
    g.players[1].attackMult = 4;
    const healTile = BALANCE.path.tiles.indexOf('heilen');
    const before = g.players[0].hp;
    placeNumber(g, 1, emptyCell(g, 1, healTile), healTile);
    expect(before - g.players[0].hp).toBe(Math.round(BALANCE.combat.baseDamage * 4 * BALANCE.effects.weakenFactor));
    expect(g.players[1].weakened).toBe(false);
  });

  it('Heilung, aber nie über das Maximum', () => {
    const { g } = landOnTile('heilen');
    expect(g.players[0].hp).toBe(HP);
    g.players[0].hp = HP - 20;
    placeAt(g, 0, BALANCE.path.tiles.indexOf('heilen') - 1);
    placeNumber(g, 0, emptyCell(g, 0, 1), 1);
    expect(g.players[0].hp).toBe(HP - 20 + BALANCE.effects.heal);
  });

  it('Schild fängt Schaden ab', () => {
    const { g } = landOnTile('schild');
    expect(g.players[0].shield).toBe(BALANCE.effects.shield);
    const healTile = BALANCE.path.tiles.indexOf('heilen');
    placeNumber(g, 1, emptyCell(g, 1, healTile), healTile);
    expect(g.players[0].hp).toBe(HP);
    expect(g.players[0].shield).toBe(BALANCE.effects.shield - BALANCE.combat.baseDamage);
  });

  it('Doppelt verdoppelt den nächsten eigenen Angriff', () => {
    const { g } = landOnTile('doppelt');
    expect(g.players[0].doubleNext).toBe(true);
    const healTile = BALANCE.path.tiles.indexOf('heilen');
    const hp = g.players[1].hp;
    placeAt(g, 0, 0);
    placeNumber(g, 0, emptyCell(g, 0, healTile), healTile);
    expect(hp - g.players[1].hp).toBe(BALANCE.combat.baseDamage * 2);
    expect(g.players[0].doubleNext).toBe(false);
  });

  it('Überraschungsfeld wählt einen Effekt aus der Liste', () => {
    const allowed = BALANCE.effects.surprise.map((s) => s.effect);
    const seen = new Set<string>();
    for (let seed = 1; seed < 60; seed++) {
      const { ev } = landOnTile('ueberraschung', seed);
      const t = ev.find((e) => e.t === 'tile');
      expect(t && t.t === 'tile' && allowed.includes(t.effect as never)).toBe(true);
      if (t && t.t === 'tile') seen.add(t.effect);
    }
    expect(seen.size).toBeGreaterThan(3);
  });
});

describe('Sudoku gelöst und Sieg', () => {
  it('gelöstes Sudoku: Finale-Angriff und sofort neues Sudoku', () => {
    const g = game(7);
    g.players[1].hp = g.players[1].maxHp = 100000;
    const pl = g.players[0];
    const old = pl.puzzle.solution.join('');
    let ev: ReturnType<typeof placeNumber> = [];
    while (pl.board.some((v) => v === 0)) {
      const c = emptyCell(g, 0);
      ev = placeNumber(g, 0, c, pl.puzzle.solution[c]);
      if (g.winner !== null || ev.some((e) => e.t === 'solved')) break;
    }
    expect(g.winner).toBeNull();
    expect(ev.some((e) => e.t === 'solved')).toBe(true);
    expect(ev.some((e) => e.t === 'attack' && e.kind === 'finale')).toBe(true);
    expect(pl.board.some((v) => v === 0)).toBe(true);
    expect(pl.puzzle.solution.join('')).not.toBe(old);
    expect(pl.stats.solved).toBe(1);
    expect(pl.hintsLeft).toBe(pl.settings.hints);
  });

  it('wer das gegnerische Tier auf 0 bringt, gewinnt; danach keine Aktionen mehr', () => {
    const g = game();
    g.players[1].hp = 1;
    const ev = placeNumber(g, 0, emptyCell(g, 0), g.players[0].puzzle.solution[emptyCell(g, 0)]);
    expect(g.winner).toBe(0);
    expect(ev.at(-1)).toEqual({ t: 'win', p: 0 });
    expect(placeNumber(g, 1, emptyCell(g, 1), 1)).toEqual([]);
    expect(advanceTime(g, 10000)).toEqual([]);
  });

  it('Gift kann den Sieg bringen', () => {
    const g = game();
    g.players[1].hp = 1;
    g.players[1].poison = { ticksLeft: 3, nextAt: 100, damage: 1, from: 0 };
    advanceTime(g, 200);
    expect(g.winner).toBe(0);
  });
});

describe('Aufholmechanik', () => {
  it('wer schlechter dasteht, macht mehr Schaden', () => {
    (BALANCE.combat as { comeback: number }).comeback = 1;
    const g = game();
    g.players[0].hp = HP / 2; // 50 % Rückstand
    const healTile = BALANCE.path.tiles.indexOf('heilen');
    placeNumber(g, 0, emptyCell(g, 0, healTile), healTile);
    expect(HP - g.players[1].hp).toBe(Math.round(BALANCE.combat.baseDamage * 1.5));
    (BALANCE.combat as { comeback: number }).comeback = 0;
  });
});

describe('Hinweise', () => {
  it('trägt eine richtige Zahl ein, ohne Angriff oder Bewegung; begrenzt', () => {
    const g = game(7, { hints: 1 });
    const cell = emptyCell(g, 0);
    const ev = useHint(g, 0, cell);
    expect(ev[0]).toMatchObject({ t: 'hint', cell });
    expect(g.players[0].board[cell]).toBe(g.players[0].puzzle.solution[cell]);
    expect(g.players[1].hp).toBe(HP);
    expect(g.players[0].pos).toBe(0);
    expect(useHint(g, 0)).toEqual([]);
  });
});

describe('Ansicht für das Gerät', () => {
  it('enthält nie die Lösung', () => {
    const g = game();
    const v = viewFor(g, 0);
    const json = JSON.stringify(v);
    expect(json).not.toContain('solution');
    expect(v.board.board).toEqual(g.players[0].board);
    expect(JSON.stringify(v.players[1])).not.toContain('board');
  });
});

describe('Einstellungen', () => {
  it('Voreinstellungen geben dem gewählten Spieler Vorteile', () => {
    const [a, b] = applyPreset('gross', 1);
    expect(a).toEqual({ ...defaultSettings(), difficulty: 'schwer' });
    expect(b.difficulty).toBe('leicht');
    expect(b.hp).toBeGreaterThan(a.hp);
    expect(b.attack).toBeGreaterThan(a.attack);
    expect(b.hints).toBeGreaterThan(a.hints);
    const [c, d] = applyPreset('ausgeglichen', 0);
    expect(c).toEqual(d);
  });

  it('begrenzt Werte vom Gerät', () => {
    expect(sanitizeSettings({ hp: 99999, attack: -5, hints: 'x', difficulty: 'hack' })).toEqual({
      difficulty: 'mittel', hp: BALANCE.settings.hp.max, attack: BALANCE.settings.attack.min, hints: 3,
    });
  });
});
