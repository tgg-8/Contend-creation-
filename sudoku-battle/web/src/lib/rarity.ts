import type { Rarity } from '../../../shared/src/monsters';

/** Rahmen- und Abzeichenfarben je Seltenheit (wie im Gacha-Automaten). */
export const RARITY_COLOR: Record<Rarity, { frame: string; badge: string; glow: string }> = {
  haeufig: { frame: '#8f8596', badge: '#b3aab8', glow: '#e7e1ea' },
  fein: { frame: '#6f9a2e', badge: '#9cc04a', glow: '#e4f4c4' },
  selten: { frame: '#2f6f9e', badge: '#4f9fd6', glow: '#cfe9fb' },
  episch: { frame: '#6a3aa0', badge: '#9a5ad8', glow: '#e9d7ff' },
  legendaer: { frame: '#c47a12', badge: '#f0a028', glow: '#ffe6b3' },
};
