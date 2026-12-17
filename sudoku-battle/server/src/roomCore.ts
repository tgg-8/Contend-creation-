/**
 * Ablauf eines Raums – unabhängig von Cloudflare und damit direkt testbar.
 * Der Durable Object (room.ts) reicht nur Nachrichten, Zeit und Speicher durch.
 */
import { BALANCE, type PresetId } from '../../shared/src/balance';
import { STARTERS, isMonsterId, monsterById, type MonsterId } from '../../shared/src/monsters';
import { abilitySpec, type Reward } from '../../shared/src/progress';
import {
  advanceTime, createGame, nextScheduledTime, placeNumber, useHint,
  type GameEvent, type GameState, type PlayerIndex,
} from '../../shared/src/engine';
import { applyPreset, defaultSettings, sanitizeSettings, type PlayerSettings } from '../../shared/src/settings';
import type { ClientMsg, Phase, RoomView, SeatView, ServerMsg } from '../../shared/src/protocol';
import { viewFor } from '../../shared/src/view';

export interface Seat {
  token: string;
  name: string;
  monster: MonsterId;
  monsterName: string;
  ready: boolean;
  connected: boolean;
  /** Profil-Code des Geräts (wird nie verschickt). */
  profile?: string;
  /** Belohnung der letzten Partie. */
  reward?: Reward | null;
}

/** Auftrag an den Durable Object: Belohnung im Profil verbuchen. */
export interface RewardJob {
  seat: PlayerIndex;
  profile: string;
  won: boolean;
  monster: MonsterId;
  /** Eindeutig je Partie (gegen doppeltes Verbuchen). */
  key: string;
}

export interface RoomState {
  code: string;
  phase: Phase;
  seats: [Seat | null, Seat | null];
  settings: [PlayerSettings, PlayerSettings];
  preset: { id: PresetId; favored: PlayerIndex } | null;
  game: GameState | null;
  /** Wanduhr-Zeit, bis zu der die Spielzeit verrechnet ist. */
  lastWall: number;
  /** Belohnungen dieser Partie schon verteilt? */
  rewarded?: boolean;
  /** Zähler der gestarteten Partien. */
  gameNo?: number;
  /** Zufallskennung des Raums (Codes werden nach einer Woche neu vergeben). */
  roomId?: string;
}

export type Out = { to: PlayerIndex | 'self'; msg: ServerMsg };

/** Wie oft der Server bei laufendem Spiel prüft, ob beide Geräte noch da sind. */
export const HEARTBEAT_MS = 15_000;
/** Ab so langer Funkstille gilt ein Gerät als getrennt. */
export const STALE_MS = 35_000;

const MAX_NAME = 20;

function cleanName(s: unknown, fallback: string): string {
  if (typeof s !== 'string') return fallback;
  const t = s.replace(/[\u0000-\u001f]/g, '').trim().slice(0, MAX_NAME);
  return t || fallback;
}

export function newRoom(code: string, now: number): RoomState {
  return {
    code,
    phase: 'lobby',
    seats: [null, null],
    settings: [defaultSettings(), defaultSettings()],
    preset: { id: 'ausgeglichen', favored: 0 },
    game: null,
    lastWall: now,
  };
}

export class RoomCore {
  constructor(
    public state: RoomState,
    private makeToken: () => string,
    private makeSeed: () => number,
  ) {}

  // ---------- Verbindungen ----------

  /** Neues Gerät meldet sich. Gibt den Sitzplatz zurück (oder null = abgewiesen). */
  join(token: string | undefined, now: number): { seat: PlayerIndex | null; out: Out[] } {
    const s = this.state;
    let seat = ([0, 1] as PlayerIndex[]).find((i) => token && s.seats[i]?.token === token) ?? null;
    if (seat === null) {
      seat = ([0, 1] as PlayerIndex[]).find((i) => s.seats[i] === null) ?? null;
      if (seat === null) {
        return { seat: null, out: [{ to: 'self', msg: { t: 'error', code: 'voll', message: 'Dieser Raum ist schon voll.' } }] };
      }
      const monster = monsterById(STARTERS[seat]);
      s.seats[seat] = {
        token: this.makeToken(),
        name: seat === 0 ? 'Spieler 1' : 'Spieler 2',
        monster: monster.id,
        monsterName: monster.label,
        ready: false,
        connected: true,
      };
    }
    s.seats[seat]!.connected = true;
    const events = this.maybeResume(now);
    return {
      seat,
      out: [{ to: 'self', msg: { t: 'welcome', token: s.seats[seat]!.token, seat } }, ...this.broadcast(events)],
    };
  }

  /** Letzte Verbindung eines Sitzplatzes ist weg. */
  leave(seat: PlayerIndex, now: number): Out[] {
    const s = this.state;
    if (!s.seats[seat]) return [];
    const events = this.catchUp(now);
    s.seats[seat]!.connected = false;
    if (s.phase === 'playing') s.phase = 'paused';
    if (s.phase === 'lobby') s.seats[seat]!.ready = false;
    return this.broadcast(events);
  }

  private maybeResume(now: number): GameEvent[] {
    const s = this.state;
    if (s.phase === 'paused' && s.seats.every((x) => x?.connected)) {
      s.phase = 'playing';
      s.lastWall = now;
    }
    return [];
  }

  /** Spielzeit bis `now` nachholen (nur während das Spiel läuft). */
  catchUp(now: number): GameEvent[] {
    const s = this.state;
    if (s.phase !== 'playing' || !s.game) {
      s.lastWall = now;
      return [];
    }
    const dt = Math.max(0, now - s.lastWall);
    s.lastWall = now;
    const ev = advanceTime(s.game, dt);
    this.checkFinished();
    return ev;
  }

  private checkFinished(): void {
    if (this.state.game?.winner != null) this.state.phase = 'finished';
  }

  /** Nächster Zeitpunkt (Wanduhr), zu dem der Server geweckt werden muss. */
  nextWakeup(now: number): number | null {
    const s = this.state;
    if (s.phase !== 'playing' || !s.game) return null;
    const next = nextScheduledTime(s.game);
    const heartbeat = now + HEARTBEAT_MS;
    if (next === null) return heartbeat;
    return Math.min(heartbeat, now + Math.max(0, next - s.game.time));
  }

  /** Geweckt: Zeit nachholen und Änderungen verteilen. */
  wake(now: number): Out[] {
    const ev = this.catchUp(now);
    return ev.length ? this.broadcast(ev) : [];
  }

  // ---------- Nachrichten ----------

  handle(seat: PlayerIndex, raw: unknown, now: number): Out[] {
    const s = this.state;
    const msg = raw as ClientMsg;
    if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return [];
    const me = s.seats[seat];
    if (!me) return [];
    const events = this.catchUp(now);

    switch (msg.t) {
      case 'profile':
        if (s.phase !== 'lobby') break;
        me.name = cleanName(msg.name, me.name);
        if (isMonsterId(msg.monster)) me.monster = msg.monster;
        me.monsterName = cleanName(msg.monsterName, me.monsterName);
        if (typeof msg.profile === 'string' && msg.profile.length <= 64) me.profile = msg.profile;
        break;
      case 'settings':
        if (s.phase !== 'lobby' || (msg.player !== 0 && msg.player !== 1)) break;
        s.settings[msg.player] = sanitizeSettings(msg.settings);
        s.preset = null;
        this.unready();
        break;
      case 'preset':
        if (s.phase !== 'lobby' || !(msg.preset in BALANCE.presets)) break;
        {
          const favored: PlayerIndex = msg.favored === 1 ? 1 : 0;
          s.settings = applyPreset(msg.preset, favored);
          s.preset = { id: msg.preset, favored };
        }
        this.unready();
        break;
      case 'ready':
        if (s.phase !== 'lobby') break;
        me.ready = !!msg.ready;
        this.maybeStart(now);
        break;
      case 'place':
        if (s.phase !== 'playing' || !s.game) break;
        events.push(...placeNumber(s.game, seat, msg.cell, msg.value));
        this.checkFinished();
        break;
      case 'hint':
        if (s.phase !== 'playing' || !s.game) break;
        events.push(...useHint(s.game, seat, msg.cell));
        this.checkFinished();
        break;
      case 'rematch':
        if (s.phase !== 'finished') break;
        s.phase = 'lobby';
        s.game = null;
        s.rewarded = false;
        for (const x of s.seats) if (x) x.reward = null;
        this.unready();
        break;
      default:
        return [];
    }
    return this.broadcast(events);
  }

  private unready(): void {
    for (const x of this.state.seats) if (x) x.ready = false;
  }

  private maybeStart(now: number): void {
    const s = this.state;
    const [a, b] = s.seats;
    if (!a || !b || !a.ready || !b.ready || !a.connected || !b.connected) return;
    const setup = (x: Seat, i: PlayerIndex) => ({
      name: x.name,
      monster: x.monster,
      monsterName: x.monsterName,
      settings: s.settings[i],
      level: BALANCE.duel.level,
      ability: abilitySpec(x.monster, BALANCE.duel.level, true),
    });
    s.game = createGame([setup(a, 0), setup(b, 1)], this.makeSeed());
    s.rewarded = false;
    s.gameNo = (s.gameNo ?? 0) + 1;
    s.roomId ??= this.makeToken();
    s.phase = 'playing';
    s.lastWall = now;
  }

  // ---------- Ansichten ----------

  viewFor(seat: PlayerIndex): RoomView {
    const s = this.state;
    const seatView = (x: Seat | null): SeatView | null =>
      x && { name: x.name, monster: x.monster, monsterName: x.monsterName, ready: x.ready, connected: x.connected };
    return {
      code: s.code,
      mode: 'duell',
      reward: s.seats[seat]?.reward ?? null,
      phase: s.phase,
      me: seat,
      seats: [seatView(s.seats[0]), seatView(s.seats[1])],
      settings: s.settings,
      preset: s.preset,
      game: s.game ? viewFor(s.game, seat) : null,
    };
  }

  /**
   * Nach Spielende einmalig: Belohnungen, die der Durable Object in den Profilen verbuchen soll.
   * Nur wenn beide Geräte verschiedene Profile haben (kein Coin-Sammeln gegen sich selbst).
   */
  takeRewardJobs(): RewardJob[] {
    const s = this.state;
    if (s.phase !== 'finished' || !s.game || s.game.winner === null || s.rewarded) return [];
    s.rewarded = true;
    const [a, b] = s.seats;
    if (!a?.profile || !b?.profile || a.profile === b.profile) return [];
    return ([0, 1] as PlayerIndex[]).map((i) => ({
      seat: i,
      profile: s.seats[i]!.profile!,
      won: s.game!.winner === i,
      monster: s.seats[i]!.monster,
      key: `${s.code}:${s.roomId ?? ''}:${s.gameNo ?? 0}`,
    }));
  }

  /** Verbuchte Belohnung anzeigen. */
  setReward(seat: PlayerIndex, reward: Reward): Out[] {
    const x = this.state.seats[seat];
    if (!x) return [];
    x.reward = reward;
    return this.broadcast([]);
  }

  broadcast(events: GameEvent[]): Out[] {
    return ([0, 1] as PlayerIndex[])
      .filter((i) => this.state.seats[i])
      .map((i) => ({ to: i, msg: { t: 'room', room: this.viewFor(i), events } as ServerMsg }));
  }
}
