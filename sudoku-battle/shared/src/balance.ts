/**
 * ALLE Balancing-Werte an einem Ort.
 * Werte wurden mit `npm run sim` abgestimmt (Ziel: 10–15 Minuten pro Partie).
 */
import type { Difficulty } from './grid';
import type { AbilityId, Rarity } from './monsters';

export type TileType =
  | 'start'
  | 'extra' // Extraschaden gegen das gegnerische Tier
  | 'gift' // Gift über mehrere Sekunden
  | 'schwaechen' // nächster gegnerischer Angriff schwächer
  | 'heilen'
  | 'schild'
  | 'doppelt' // nächster eigener Angriff doppelt
  | 'ueberraschung';

export type SurpriseEffect = Exclude<TileType, 'start' | 'ueberraschung'>;

export const BALANCE = {
  sudoku: {
    /** Anzahl vorgegebener Zahlen je Schwierigkeit [min, max]. */
    clues: {
      leicht: [38, 42],
      mittel: [32, 35],
      schwer: [28, 31],
      experte: [25, 27],
    } as Record<Difficulty, [number, number]>,
    /** Rätsel pro Schwierigkeit im vorab erzeugten Pool. */
    poolSize: 60,
  },

  path: {
    /** Rundkurs: Feld 0 ist der Start. Jedes Feld hat einen Effekt. */
    tiles: [
      'start', 'extra', 'heilen', 'gift', 'schild', 'extra',
      'doppelt', 'schwaechen', 'heilen', 'extra', 'ueberraschung', 'gift',
      'schild', 'extra', 'heilen', 'doppelt', 'schwaechen', 'extra',
      'gift', 'heilen', 'schild', 'extra', 'doppelt', 'schwaechen',
      'heilen', 'ueberraschung', 'gift', 'schild', 'doppelt', 'schwaechen',
    ] as TileType[],
  },

  combat: {
    /** Grundschaden pro richtiger Zahl (vor Angriffsstärke). */
    baseDamage: 2,
    /** Feld rückwärts bei falscher Zahl (ohne Feldeffekt, zählt gegen den Rundenbonus). */
    wrongStepBack: 3,
    /** Volle Runde. */
    lapBonus: { damage: 8, heal: 6 },
    /** Finale-Angriff, wenn ein Sudoku gelöst ist. */
    finaleDamage: 12,
    /**
     * Aufholmechanik ("Wut"): Schaden × (1 + comeback × Vorsprung des Gegners an Lebenspunkten in %).
     * 0 = aus. Macht Partien knapper und die Fairness-Stufen weniger empfindlich.
     */
    comeback: 1.5,
    /** Start-Feld: kleine Heilung. */
    startHeal: 2,
    /**
     * Verlängerung gegen endlose Partien: ab `startMin` Minuten Spielzeit wird jeder Angriff
     * pro weiterer Minute um `perMin` (Anteil) stärker.
     */
    overtime: { startMin: 10, perMin: 0.2 },
  },

  effects: {
    extraDamage: 4,
    poison: { ticks: 4, intervalMs: 2000, damagePerTick: 1 },
    /** Faktor für den nächsten Angriff des geschwächten Tiers. */
    weakenFactor: 0.5,
    heal: 5,
    /** Schild fängt so viele Schadenspunkte ab (stapelt bis maxShield). */
    shield: 5,
    maxShield: 15,
    doubleFactor: 2,
    /** Überraschungsfeld: Effekt und Gewicht; Werte dort sind stärker. */
    surprise: [
      { effect: 'extra', weight: 3 },
      { effect: 'gift', weight: 2 },
      { effect: 'schwaechen', weight: 2 },
      { effect: 'heilen', weight: 3 },
      { effect: 'schild', weight: 2 },
      { effect: 'doppelt', weight: 2 },
    ] as { effect: SurpriseEffect; weight: number }[],
    surpriseMultiplier: 1.5,
  },

  /** Fähigkeiten der Monster. Werte gelten für Stärke 1 (Level 1, häufig). */
  abilities: {
    /** Richtige Zahlen, bis die Fähigkeit auslöst (Level 1). */
    every: 6,
    /** Schild aus Fähigkeiten stapelt bis hierhin. */
    maxShield: 25,
    /** Gelähmt: nächster Angriff des Gegners verpufft; Bot-Gegner zögern zusätzlich so lange. */
    stunDelayMs: 3000,
    values: {
      heilquelle: { heal: 12.5 },
      funkenregen: { damage: 3.5, burnTicks: 7 },
      flauschschild: { shield: 11 },
      sporen: { damage: 7.5 },
      schnappbiss: { damage: 8.5 },
      steinpanzer: { shield: 4.5, thorns: 2, thornsFactor: 0.5 },
      blitz: { damage: 7.5 },
      mondbiss: { damage: 4.5 },
      feueratem: { damage: 6, burnTicks: 4 },
    } as Record<AbilityId, { damage?: number; heal?: number; shield?: number; burnTicks?: number; thorns?: number; thornsFactor?: number }>,
  },

  /** Seltenheit: Stärke der Fähigkeit und Werte-Zuwachs; Gewicht im Gacha-Automaten. */
  rarities: {
    haeufig: { power: 1, weight: 52 },
    fein: { power: 1.12, weight: 26 },
    selten: { power: 1.25, weight: 14 },
    episch: { power: 1.45, weight: 6 },
    legendaer: { power: 1.8, weight: 2 },
  } as Record<Rarity, { power: number; weight: number }>,

  /** Level, Erfahrung und Meilensteine. */
  progression: {
    maxLevel: 30,
    /** EP von Level n auf n+1: round(xpBase × xpGrowth^(n−1)). */
    xpBase: 40,
    xpGrowth: 1.09,
    /** Pro Level über 1: Lebenspunkte und Angriff in Prozent (× Seltenheits-Stärke). */
    hpPerLevel: 2,
    attackPerLevel: 2,
    /** Fähigkeit pro Level über 1 stärker (Anteil). */
    abilityPerLevel: 0.02,
    /** Freischaltungen. staerke = Fähigkeit +x %, oefter = eine richtige Zahl weniger, werte = LP und Angriff +x %. */
    milestones: [
      { level: 5, kind: 'staerke', value: 15 },
      { level: 10, kind: 'oefter', value: 1 },
      { level: 15, kind: 'werte', value: 5 },
      { level: 20, kind: 'oefter', value: 1 },
      { level: 25, kind: 'staerke', value: 25 },
      { level: 30, kind: 'staerke', value: 40 },
    ] as { level: number; kind: 'staerke' | 'oefter' | 'werte'; value: number }[],
  },

  /** Belohnungen. */
  rewards: {
    duel: { win: { coins: 2, xp: 60 }, loss: { coins: 1, xp: 30 } },
    adventure: { win: { coins: 1, xp: 50 }, boss: { coins: 3, xp: 120 }, loss: { coins: 0, xp: 20 } },
    /** Doppelt gezogenes Monster: so viele EP für dieses Monster. */
    duplicateXp: 80,
  },

  gacha: { cost: 3 },

  /** Duell zu zweit: beide Monster auf diesem Level, ohne Seltenheits- und Werte-Vorteil. */
  duel: { level: 10 },

  /** Abenteuer gegen erzeugte Gegner. */
  adventure: {
    /** Grund-Lebenspunkte beider Seiten (vor Level-Bonus). */
    hp: 60,
    hints: 3,
    bossEvery: 10,
    /** Gegner-Level = min(Stufe, eigenes Level + levelAhead); Bosse + bossLevelBonus. Gegner-Werte ohne Seltenheits-Faktor. */
    levelAhead: 0,
    bossLevelBonus: 3,
    bossHpFactor: 1.4,
    /** Erwartete ms pro richtiger Zahl, bis eigene Werte gemessen sind. */
    paceDefault: { leicht: 11000, mittel: 17000, schwer: 30000, experte: 48000 } as Record<Difficulty, number>,
    /** Gewicht neuer Messungen im gleitenden Mittel. */
    paceWeight: 0.35,
    /** Gegner handelt alle (Tempo × intervalFactor ÷ Anpassung) ms. */
    intervalFactor: 1.15,
    bossIntervalFactor: 1.0,
    /** Anpassung: steigt nach Sieg, sinkt nach Niederlage; höher = flinkere Gegner. */
    adapt: { start: 1, win: 0.04, loss: 0.1, min: 0.5, max: 1.6 },
    /** Kleine zufällige Streuung im Gegner-Takt (±Anteil). */
    jitter: 0.25,
  },

  /** Grenzen und Standardwerte der Fairness-Einstellungen pro Spieler. */
  settings: {
    defaults: { difficulty: 'mittel' as Difficulty, hp: 140, attack: 100, hints: 3 },
    hp: { min: 30, max: 300, step: 10 },
    /** Angriffsstärke in Prozent. */
    attack: { min: 50, max: 200, step: 5 },
    hints: { min: 0, max: 10 },
  },

  /**
   * Voreinstellungen: der Vorteil geht an den gewählten Spieler.
   * Abgestimmt per Simulation: stärkere Person spielt "schwer".
   */
  presets: {
    ausgeglichen: { label: 'Ausgeglichen', strongDifficulty: 'mittel' as Difficulty, favoredDifficulty: 'mittel' as Difficulty, hpBonus: 0, attackBonus: 0, hintBonus: 0 },
    leicht: { label: 'Leichter Vorteil', strongDifficulty: 'schwer' as Difficulty, favoredDifficulty: 'mittel' as Difficulty, hpBonus: 12, attackBonus: 12, hintBonus: 2 },
    gross: { label: 'Großer Vorteil', strongDifficulty: 'schwer' as Difficulty, favoredDifficulty: 'leicht' as Difficulty, hpBonus: 12, attackBonus: 12, hintBonus: 4 },
  },
} as const;

export type PresetId = keyof typeof BALANCE.presets;
