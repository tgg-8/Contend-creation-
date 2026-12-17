/**
 * Profil und Abenteuer-Kampf – unabhängig von Cloudflare und damit direkt testbar.
 * Der Durable Object (profile.ts) reicht nur Anfragen, Zeit und Speicher durch.
 */
import {
  advanceTime, createGame, nextScheduledTime, placeNumber, useHint,
  type GameEvent, type GameState,
} from '../../shared/src/engine';
import {
  adventureSetups, applyAdventureResult, applyDuelResult, makeEnemy, newProfile, normalizeProfile, pull,
  renameMonster, renamePlayer, selectMonster, setDifficulty,
  type Enemy, type Profile, type PullResult, type Reward,
} from '../../shared/src/progress';
import { createRng } from '../../shared/src/rng';
import { isMonsterId } from '../../shared/src/monsters';
import type { ClientMsg, Phase, RoomView, ServerMsg } from '../../shared/src/protocol';
import { viewFor } from '../../shared/src/view';
import { HEARTBEAT_MS } from './roomCore';

export interface Fight {
  enemy: Enemy;
  game: GameState;
  phase: Exclude<Phase, 'lobby'>;
  lastWall: number;
  reward: Reward | null;
}

export interface ProfileState {
  profile: Profile;
  fight: Fight | null;
  /** Bereits verbuchte Duelle (gegen doppelte Belohnung). */
  duelKeys: string[];
}

export interface ProfileView {
  profile: Profile;
  enemy: Enemy;
  /** Läuft ein Abenteuer-Kampf (oder ist pausiert)? */
  fightActive: boolean;
}

export type ApiResult = { status: number; body: unknown };

export function newProfileState(seed: number): ProfileState {
  return { profile: newProfile(seed), fight: null, duelKeys: [] };
}

export class ProfileCore {
  constructor(
    public state: ProfileState,
    private makeSeed: () => number,
  ) {
    normalizeProfile(state.profile);
  }

  get profile(): Profile {
    return this.state.profile;
  }

  view(): ProfileView {
    const f = this.state.fight;
    return { profile: this.profile, enemy: makeEnemy(this.profile), fightActive: !!f && f.phase !== 'finished' };
  }

  // ---------- HTTP-Aktionen ----------

  api(action: string, body: Record<string, unknown>): ApiResult {
    const p = this.profile;
    const ok = (extra: Record<string, unknown> = {}): ApiResult => ({ status: 200, body: { ...extra, view: this.view() } });
    const bad = (msg: string): ApiResult => ({ status: 400, body: { error: msg } });
    const busy = () => this.state.fight && this.state.fight.phase !== 'finished';
    switch (action) {
      case 'get':
        return ok();
      case 'pull': {
        const res: PullResult | null = pull(p, createRng(this.makeSeed()));
        return res ? ok({ pull: res }) : bad('Nicht genug Coins.');
      }
      case 'select':
        if (busy()) return bad('Erst den laufenden Kampf beenden.');
        return selectMonster(p, body.monster) ? ok() : bad('Dieses Monster hast du noch nicht.');
      case 'rename':
        return renameMonster(p, body.monster, body.name) ? ok() : bad('Ungültiger Name.');
      case 'name':
        return renamePlayer(p, body.name) ? ok() : bad('Ungültiger Name.');
      case 'difficulty':
        if (busy()) return bad('Erst den laufenden Kampf beenden.');
        return setDifficulty(p, body.difficulty) ? ok() : bad('Ungültige Schwierigkeit.');
      case 'owns':
        return { status: 200, body: { monsters: Object.keys(p.monsters), name: p.name } };
      case 'duel-result': {
        const key = typeof body.key === 'string' ? body.key.slice(0, 80) : '';
        if (!key || this.state.duelKeys.includes(key)) return bad('Schon verbucht.');
        this.state.duelKeys = [...this.state.duelKeys, key].slice(-30);
        const monster = isMonsterId(body.monster) ? body.monster : undefined;
        return { status: 200, body: { reward: applyDuelResult(p, body.won === true, monster) } };
      }
      default:
        return { status: 404, body: { error: 'Unbekannt' } };
    }
  }

  // ---------- Abenteuer-Kampf ----------

  /** Gerät verbunden: Kampf läuft weiter (falls pausiert). */
  connect(now: number): ServerMsg[] {
    const f = this.state.fight;
    if (f && f.phase === 'paused') {
      f.phase = 'playing';
      f.lastWall = now;
    }
    return [this.roomMsg([])];
  }

  /** Letztes Gerät weg: Kampf pausiert. */
  disconnect(now: number): void {
    const f = this.state.fight;
    if (!f) return;
    this.catchUp(now);
    if (f.phase === 'playing') f.phase = 'paused';
  }

  catchUp(now: number): GameEvent[] {
    const f = this.state.fight;
    if (!f || f.phase !== 'playing') {
      if (f) f.lastWall = now;
      return [];
    }
    const dt = Math.max(0, now - f.lastWall);
    f.lastWall = now;
    const ev = advanceTime(f.game, dt);
    this.checkFinished();
    return ev;
  }

  private checkFinished(): void {
    const f = this.state.fight;
    if (!f || f.phase === 'finished' || f.game.winner === null) return;
    f.phase = 'finished';
    const me = f.game.players[0];
    const pace = me.stats.correct >= 8 ? f.game.time / me.stats.correct : null;
    f.reward = applyAdventureResult(this.profile, f.enemy, f.game.winner === 0, pace, this.makeSeed());
  }

  nextWakeup(now: number): number | null {
    const f = this.state.fight;
    if (!f || f.phase !== 'playing') return null;
    const next = nextScheduledTime(f.game);
    const heartbeat = now + HEARTBEAT_MS;
    if (next === null) return heartbeat;
    return Math.min(heartbeat, now + Math.max(0, next - f.game.time));
  }

  wake(now: number): ServerMsg[] {
    const ev = this.catchUp(now);
    return ev.length ? [this.roomMsg(ev)] : [];
  }

  handle(raw: unknown, now: number): ServerMsg[] {
    const msg = raw as ClientMsg;
    if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return [];
    const events = this.catchUp(now);
    const f = this.state.fight;
    switch (msg.t) {
      case 'adv-start':
        if (f && f.phase !== 'finished') break;
        {
          const enemy = makeEnemy(this.profile);
          this.state.fight = {
            enemy,
            game: createGame(adventureSetups(this.profile, enemy), this.makeSeed()),
            phase: 'playing',
            lastWall: now,
            reward: null,
          };
        }
        break;
      case 'place':
        if (!f || f.phase !== 'playing') break;
        events.push(...placeNumber(f.game, 0, msg.cell, msg.value));
        this.checkFinished();
        break;
      case 'hint':
        if (!f || f.phase !== 'playing') break;
        events.push(...useHint(f.game, 0, msg.cell));
        this.checkFinished();
        break;
      case 'give-up':
        if (!f || f.phase === 'finished') break;
        f.game.players[0].hp = 0;
        f.game.winner = 1;
        events.push({ t: 'win', p: 1 });
        this.checkFinished();
        break;
      default:
        return [];
    }
    return [this.roomMsg(events)];
  }

  roomView(): RoomView {
    const f = this.state.fight;
    const g = f?.game;
    const seat = (i: 0 | 1) =>
      g ? { name: g.players[i].name, monster: g.players[i].monster, monsterName: g.players[i].monsterName, ready: true, connected: true } : null;
    return {
      code: 'ABENTEUER',
      mode: 'abenteuer',
      phase: f ? f.phase : 'lobby',
      me: 0,
      seats: [seat(0), seat(1)],
      settings: g ? [g.players[0].settings, g.players[1].settings] : [this.defaultSettings(), this.defaultSettings()],
      preset: null,
      game: g ? viewFor(g, 0) : null,
      reward: f?.reward ?? null,
      stage: f?.enemy.stage,
    };
  }

  private defaultSettings() {
    return { difficulty: this.profile.adventure.difficulty, hp: 0, attack: 100, hints: 0 };
  }

  roomMsg(events: GameEvent[]): ServerMsg {
    return { t: 'room', room: this.roomView(), events };
  }
}
