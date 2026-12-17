import { describe, it, expect } from 'vitest';
import { BALANCE } from '../src/balance';
import { MONSTERS, STARTERS } from '../src/monsters';
import {
  abilitySpec, addXp, adventureSetups, applyAdventureResult, applyDuelResult, isBossStage, makeEnemy,
  newProfile, normalizeProfile, pull, recordPace, rollMonster, selectMonster, statBonus, xpToNext,
} from '../src/progress';
import { createRng } from '../src/rng';

describe('Profil', () => {
  it('startet mit den Start-Monstern, ohne Coins, Stufe 1', () => {
    const p = newProfile(1);
    expect(Object.keys(p.monsters).sort()).toEqual([...STARTERS].sort());
    expect(p.coins).toBe(0);
    expect(p.adventure.stage).toBe(1);
    expect(selectMonster(p, 'drachi')).toBe(false);
    expect(selectMonster(p, 'glimmi')).toBe(true);
  });

  it('repariert alte Profile (unbekannte Monster raus, Start-Monster rein)', () => {
    const p = newProfile(1);
    (p.monsters as Record<string, unknown>).katze = { level: 3, xp: 0, nickname: 'x' };
    delete p.monsters.blubb;
    p.selected = 'katze' as never;
    normalizeProfile(p);
    expect(p.monsters).not.toHaveProperty('katze');
    expect(p.monsters.blubb).toBeTruthy();
    expect(p.selected).toBe('blubb');
  });
});

describe('Erfahrung und Level', () => {
  it('steigt mit wachsenden Schwellen und kann mehrere Level auf einmal steigen', () => {
    expect(xpToNext(1)).toBe(BALANCE.progression.xpBase);
    expect(xpToNext(10)).toBeGreaterThan(xpToNext(5));
    const p = newProfile(1);
    const r = addXp(p, 'blubb', xpToNext(1) + xpToNext(2) + 5);
    expect(r).toEqual({ levelBefore: 1, levelAfter: 3 });
    expect(p.monsters.blubb!.xp).toBe(5);
  });

  it('endet beim Höchstlevel', () => {
    const p = newProfile(1);
    addXp(p, 'blubb', 10_000_000);
    expect(p.monsters.blubb!.level).toBe(BALANCE.progression.maxLevel);
    expect(p.monsters.blubb!.xp).toBe(0);
  });

  it('Werte wachsen mit Level und Seltenheit, im Duell gibt es keine', () => {
    expect(statBonus('blubb', 1)).toEqual({ hp: 0, attack: 0 });
    expect(statBonus('blubb', 10).hp).toBeGreaterThan(0);
    expect(statBonus('drachi', 10).hp).toBeGreaterThan(statBonus('blubb', 10).hp);
    expect(statBonus('drachi', 30, true)).toEqual({ hp: 0, attack: 0 });
  });

  it('Fähigkeit: Meilensteine machen sie stärker und schneller', () => {
    const a1 = abilitySpec('blubb', 1);
    const a10 = abilitySpec('blubb', 10);
    const a20 = abilitySpec('blubb', 20);
    expect(a1.every).toBe(BALANCE.abilities.every);
    expect(a10.every).toBe(BALANCE.abilities.every - 1);
    expect(a20.every).toBe(BALANCE.abilities.every - 2);
    expect(a10.power).toBeGreaterThan(a1.power);
    expect(abilitySpec('drachi', 1).power).toBeGreaterThan(a1.power);
  });

  it('Duell: alle Monster gleiche Stärke und Ladedauer, egal welches Level', () => {
    const specs = MONSTERS.map((m) => abilitySpec(m.id, 1 + (m.id.length % 30), true));
    expect(new Set(specs.map((s) => s.power)).size).toBe(1);
    expect(new Set(specs.map((s) => s.every)).size).toBe(1);
  });
});

describe('Gacha', () => {
  it('kostet Coins und geht ohne Coins nicht', () => {
    const p = newProfile(1);
    expect(pull(p, createRng(1))).toBeNull();
    p.coins = BALANCE.gacha.cost * 2;
    const r = pull(p, createRng(1))!;
    expect(r).toBeTruthy();
    expect(p.coins).toBe(BALANCE.gacha.cost);
    expect(p.monsters[r.monster]).toBeTruthy();
    expect(p.stats.pulls).toBe(1);
  });

  it('doppelt gezogene Monster geben EP', () => {
    const p = newProfile(1);
    for (const m of MONSTERS) p.monsters[m.id] = { level: 1, xp: 0, nickname: m.label };
    p.coins = BALANCE.gacha.cost;
    const r = pull(p, createRng(5))!;
    expect(r.isNew).toBe(false);
    expect(r.xp).toBe(BALANCE.rewards.duplicateXp);
    expect(p.monsters[r.monster]!.level > 1 || p.monsters[r.monster]!.xp > 0).toBe(true);
  });

  it('Seltenheiten kommen ungefähr nach Gewicht', () => {
    const rng = createRng(99);
    const n = 20_000;
    let leg = 0;
    let common = 0;
    for (let i = 0; i < n; i++) {
      const m = rollMonster(rng);
      if (m === 'drachi') leg++;
      if (STARTERS.includes(m)) common++;
    }
    const total = Object.values(BALANCE.rarities).reduce((s, r) => s + r.weight, 0);
    expect(leg / n).toBeCloseTo(BALANCE.rarities.legendaer.weight / total, 2);
    expect(common / n).toBeCloseTo(BALANCE.rarities.haeufig.weight / total, 1);
  });
});

describe('Belohnungen', () => {
  it('Duell: Sieg mehr als Niederlage, EP für das gespielte Monster', () => {
    const p = newProfile(1);
    const w = applyDuelResult(p, true, 'glimmi');
    const l = applyDuelResult(p, false, 'glimmi');
    expect(w.coins).toBeGreaterThan(l.coins);
    expect(w.monster).toBe('glimmi');
    expect(p.coins).toBe(w.coins + l.coins);
    expect(p.stats).toMatchObject({ duelsWon: 1, duelsLost: 1 });
  });
});

describe('Abenteuer', () => {
  it('Gegner bleibt bis zum Kampf gleich, Boss alle 10 Stufen', () => {
    const p = newProfile(42);
    expect(makeEnemy(p)).toEqual(makeEnemy(p));
    p.adventure.stage = 10;
    expect(isBossStage(10)).toBe(true);
    const boss = makeEnemy(p);
    expect(boss.boss).toBe(true);
    expect(['selten', 'episch', 'legendaer']).toContain(MONSTERS.find((m) => m.id === boss.monster)!.rarity);
  });

  it('Gegner-Level folgt der Stufe, aber nicht weit über das eigene Level', () => {
    const p = newProfile(3);
    p.adventure.stage = 25;
    const e = makeEnemy(p);
    expect(e.level).toBe(1 + BALANCE.adventure.levelAhead);
    addXp(p, 'blubb', 100_000);
    p.adventure.stage = 4;
    expect(makeEnemy(p).level).toBe(4);
  });

  it('Sieg: nächste Stufe, neuer Gegner, Anpassung steigt; Niederlage: gleiche Stufe, Anpassung sinkt', () => {
    const p = newProfile(3);
    const e = makeEnemy(p);
    const adapt = p.adventure.adapt;
    const r = applyAdventureResult(p, e, true, 15000, 1234);
    expect(r.coins).toBe(BALANCE.rewards.adventure.win.coins);
    expect(p.adventure.stage).toBe(2);
    expect(p.adventure.adapt).toBeGreaterThan(adapt);
    expect(p.adventure.pace.mittel).toBe(15000);
    const e2 = makeEnemy(p);
    applyAdventureResult(p, e2, false, null, 999);
    expect(p.adventure.stage).toBe(2);
    expect(makeEnemy(p)).toEqual(e2);
    expect(p.adventure.adapt).toBeLessThan(adapt + BALANCE.adventure.adapt.win);
  });

  it('Gegner-Takt richtet sich nach dem gemessenen Tempo', () => {
    const p = newProfile(3);
    recordPace(p, 'mittel', 10_000);
    const fast = adventureSetups(p, makeEnemy(p))[1].bot!.intervalMs;
    const q = newProfile(3);
    recordPace(q, 'mittel', 30_000);
    const slow = adventureSetups(q, makeEnemy(q))[1].bot!.intervalMs;
    expect(slow).toBeGreaterThan(fast * 2);
  });
});
