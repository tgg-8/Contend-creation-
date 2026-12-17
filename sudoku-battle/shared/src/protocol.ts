/** Nachrichten zwischen Gerät und Server (JSON über WebSocket). */
import type { AnimalId } from './animals';
import type { PresetId } from './balance';
import type { GameEvent, PlayerIndex } from './engine';
import type { PlayerSettings } from './settings';
import type { GameView } from './view';

export type Phase = 'lobby' | 'playing' | 'paused' | 'finished';

export type ClientMsg =
  | { t: 'join'; token?: string }
  | { t: 'profile'; name: string; animal: AnimalId; animalName: string }
  | { t: 'settings'; player: PlayerIndex; settings: PlayerSettings }
  | { t: 'preset'; preset: PresetId; favored: PlayerIndex }
  | { t: 'ready'; ready: boolean }
  | { t: 'place'; cell: number; value: number }
  | { t: 'hint'; cell?: number }
  | { t: 'rematch' };

export interface SeatView {
  name: string;
  animal: AnimalId;
  animalName: string;
  ready: boolean;
  connected: boolean;
}

export interface RoomView {
  code: string;
  phase: Phase;
  me: PlayerIndex;
  seats: [SeatView | null, SeatView | null];
  settings: [PlayerSettings, PlayerSettings];
  preset: { id: PresetId; favored: PlayerIndex } | null;
  game: GameView | null;
}

export type ServerMsg =
  | { t: 'welcome'; token: string; seat: PlayerIndex }
  | { t: 'error'; code: 'voll' | 'unbekannt' | 'ungueltig'; message: string }
  | { t: 'room'; room: RoomView; events: GameEvent[] };

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 4;

export function isRoomCode(s: string): boolean {
  return s.length === ROOM_CODE_LENGTH && [...s].every((c) => ROOM_CODE_ALPHABET.includes(c));
}
