/** Nachrichten zwischen Gerät und Server (JSON über WebSocket). */
import type { MonsterId } from './monsters';
import type { Reward } from './progress';
import type { PresetId } from './balance';
import type { GameEvent, PlayerIndex } from './engine';
import type { PlayerSettings } from './settings';
import type { GameView } from './view';

export type Phase = 'lobby' | 'playing' | 'paused' | 'finished';

export type ClientMsg =
  | { t: 'join'; token?: string }
  /** `profile` = Profil-Code (nur Server; prüft Besitz und verteilt Belohnungen). */
  | { t: 'profile'; name: string; monster: MonsterId; monsterName: string; profile?: string }
  | { t: 'settings'; player: PlayerIndex; settings: PlayerSettings }
  | { t: 'preset'; preset: PresetId; favored: PlayerIndex }
  | { t: 'ready'; ready: boolean }
  | { t: 'place'; cell: number; value: number }
  | { t: 'hint'; cell?: number }
  | { t: 'rematch' }
  /** Abenteuer: Kampf gegen den nächsten Gegner starten / aufgeben. */
  | { t: 'adv-start' }
  | { t: 'give-up' };

export interface SeatView {
  name: string;
  monster: MonsterId;
  monsterName: string;
  ready: boolean;
  connected: boolean;
}

export interface RoomView {
  code: string;
  mode: 'duell' | 'abenteuer';
  phase: Phase;
  me: PlayerIndex;
  seats: [SeatView | null, SeatView | null];
  settings: [PlayerSettings, PlayerSettings];
  preset: { id: PresetId; favored: PlayerIndex } | null;
  game: GameView | null;
  /** Belohnung für mich nach Spielende (sobald verbucht). */
  reward: Reward | null;
  /** Abenteuer: Stufe des laufenden Kampfs. */
  stage?: number;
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

/** Profil-Code = geheimer Schlüssel und Wiederherstellungscode (ohne Bindestriche). */
export const PROFILE_CODE_LENGTH = 16;

export function isProfileCode(s: unknown): s is string {
  return typeof s === 'string' && s.length === PROFILE_CODE_LENGTH && [...s].every((c) => ROOM_CODE_ALPHABET.includes(c));
}

/** Eingabe des Nutzers (mit Leerzeichen/Bindestrichen, klein geschrieben) bereinigen. */
export function cleanProfileCode(s: string): string {
  return [...s.toUpperCase()].filter((c) => ROOM_CODE_ALPHABET.includes(c)).join('');
}

export function formatProfileCode(s: string): string {
  return s.match(/.{1,4}/g)?.join('-') ?? s;
}
