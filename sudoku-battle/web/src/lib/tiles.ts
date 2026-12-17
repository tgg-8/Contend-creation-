import type { TileType, SurpriseEffect } from '../../../shared/src/balance';

/** Eigene Mini-Symbole (Pfad um 0,0 in einem 10×10-Feld) oder kurzer Text. */
export const TILE_INFO: Record<TileType, { label: string; color: string; icon?: string; text?: string }> = {
  start: { label: 'Start', color: '#ffc94d', icon: 'M0 -5 L1.5 -1.6 L5 -1.5 L2.3 0.8 L3.1 4.5 L0 2.5 L-3.1 4.5 L-2.3 0.8 L-5 -1.5 L-1.5 -1.6 Z' },
  extra: { label: 'Extraschaden', color: '#ff8fab', icon: 'M1.2 -5 L-3 1 L-0.2 1 L-1.2 5 L3 -1 L0.2 -1 Z' },
  gift: { label: 'Gift', color: '#8fd65a', icon: 'M0 -5 C2 -2 4 0 4 2 A4 3.6 0 0 1 -4 2 C-4 0 -2 -2 0 -5 Z' },
  schwaechen: { label: 'Schwächung', color: '#b6a6e0', icon: 'M-1.6 -5 H1.6 V0 H4 L0 5 L-4 0 H-1.6 Z' },
  heilen: { label: 'Heilung', color: '#5fcf9f', icon: 'M0 4.5 C-6.5 0 -4.5 -5.5 0 -2.4 C4.5 -5.5 6.5 0 0 4.5 Z' },
  schild: { label: 'Schild', color: '#6bb9f5', icon: 'M0 -5 L4.4 -3.2 C4.4 1 3 3.6 0 5 C-3 3.6 -4.4 1 -4.4 -3.2 Z' },
  doppelt: { label: 'Doppelter Schaden', color: '#ffa94d', text: '×2' },
  ueberraschung: { label: 'Überraschung', color: '#d796ff', text: '?' },
};

export function effectText(e: SurpriseEffect | 'start'): string {
  switch (e) {
    case 'start': return 'Startfeld: kleine Heilung';
    case 'extra': return 'Extraschaden!';
    case 'gift': return 'Gift für den Gegner!';
    case 'schwaechen': return 'Gegner geschwächt!';
    case 'heilen': return 'Heilung!';
    case 'schild': return 'Schild!';
    case 'doppelt': return 'Nächster Angriff doppelt!';
  }
}
