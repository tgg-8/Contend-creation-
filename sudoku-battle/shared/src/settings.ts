import { BALANCE, type PresetId } from './balance';
import { DIFFICULTIES, type Difficulty } from './sudoku';


export interface PlayerSettings {
  difficulty: Difficulty;
  /** Lebenspunkte des Tiers. */
  hp: number;
  /** Angriffsstärke in Prozent. */
  attack: number;
  /** Hinweise pro Sudoku. */
  hints: number;
}

export function defaultSettings(): PlayerSettings {
  return { ...BALANCE.settings.defaults };
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** Prüft und begrenzt Einstellungen, die vom Gerät kommen. */
export function sanitizeSettings(input: unknown): PlayerSettings {
  const d = defaultSettings();
  const s = (input ?? {}) as Partial<Record<keyof PlayerSettings, unknown>>;
  const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : fallback);
  const lim = BALANCE.settings;
  return {
    difficulty: DIFFICULTIES.includes(s.difficulty as Difficulty) ? (s.difficulty as Difficulty) : d.difficulty,
    hp: clamp(num(s.hp, d.hp), lim.hp.min, lim.hp.max),
    attack: clamp(num(s.attack, d.attack), lim.attack.min, lim.attack.max),
    hints: clamp(num(s.hints, d.hints), lim.hints.min, lim.hints.max),
  };
}

/** Voreinstellung anwenden. `favored` bekommt den Vorteil (bei "ausgeglichen" egal). */
export function applyPreset(preset: PresetId, favored: 0 | 1): [PlayerSettings, PlayerSettings] {
  const p = BALANCE.presets[preset];
  const base: PlayerSettings = { ...defaultSettings(), difficulty: p.strongDifficulty };
  const fav: PlayerSettings = sanitizeSettings({
    difficulty: p.favoredDifficulty,
    hp: base.hp + Math.round((base.hp * p.hpBonus) / 100),
    attack: base.attack + p.attackBonus,
    hints: base.hints + p.hintBonus,
  });
  return favored === 0 ? [fav, base] : [base, fav];
}
