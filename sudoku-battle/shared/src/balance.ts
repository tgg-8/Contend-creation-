/**
 * ALLE Balancing-Werte an einem Ort.
 * Werte wurden mit `npm run sim` abgestimmt (Ziel: 10–15 Minuten pro Partie).
 */
import type { Difficulty } from './sudoku';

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

  /** Grenzen und Standardwerte der Fairness-Einstellungen pro Spieler. */
  settings: {
    defaults: { difficulty: 'mittel' as Difficulty, hp: 120, attack: 100, hints: 3 },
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
