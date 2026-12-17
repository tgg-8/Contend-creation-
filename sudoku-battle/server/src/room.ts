/** Durable Object: ein Raum. Dünne Schicht um RoomCore (WebSockets, Speicher, Wecker). */
import { DurableObject } from 'cloudflare:workers';
import { RoomCore, newRoom, STALE_MS, type Out, type RoomState } from './roomCore';
import { randomSeed } from '../../shared/src/rng';
import type { PlayerIndex } from '../../shared/src/engine';
import { isProfileCode, type ServerMsg } from '../../shared/src/protocol';
import { STARTERS, isMonsterId } from '../../shared/src/monsters';
import type { Reward } from '../../shared/src/progress';

export interface RoomEnv {
  PROFILES: DurableObjectNamespace;
}

/** Unbenutzte Räume werden nach einer Woche gelöscht. */
const CLEANUP_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

interface Attachment {
  seat: PlayerIndex | null;
}

function token(): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export class Room extends DurableObject<RoomEnv> {
  private core: RoomCore | null = null;

  constructor(ctx: DurableObjectState, env: RoomEnv) {
    super(ctx, env);
    // Herzschlag der Geräte beantwortet Cloudflare selbst, ohne den Raum aufzuwecken.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => {
      const s = await ctx.storage.get<RoomState>('state');
      if (s) this.core = new RoomCore(s, token, randomSeed);
    });
  }

  /** Speichert den Zustand. `touch` = echte Aktivität (verschiebt das Aufräumen). */
  private async save(touch = true): Promise<void> {
    if (!this.core) return;
    await this.ctx.storage.put('state', this.core.state);
    const now = Date.now();
    if (touch) await this.ctx.storage.put('lastActive', now);
    // Ohne laufendes Spiel: Wecker zum Aufräumen unbenutzter Räume.
    await this.ctx.storage.setAlarm(this.core.nextWakeup(now) ?? now + CLEANUP_AFTER_MS);
  }

  private send(ws: WebSocket, msg: ServerMsg): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* Verbindung schon weg */
    }
  }

  private deliver(out: Out[], self?: WebSocket): void {
    for (const o of out) {
      if (o.to === 'self') {
        if (self) this.send(self, o.msg);
        continue;
      }
      for (const ws of this.ctx.getWebSockets()) {
        const a = ws.deserializeAttachment() as Attachment | null;
        if (a?.seat === o.to) this.send(ws, o.msg);
      }
    }
  }

  private socketsOf(seat: PlayerIndex, except?: WebSocket): WebSocket[] {
    return this.ctx.getWebSockets().filter((ws) => ws !== except && (ws.deserializeAttachment() as Attachment | null)?.seat === seat);
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/init') {
      if (this.core) return new Response('exists', { status: 409 });
      const code = url.searchParams.get('code') ?? '';
      this.core = new RoomCore(newRoom(code, Date.now()), token, randomSeed);
      await this.save();
      return new Response('ok');
    }
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Erwartet WebSocket', { status: 426 });
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ seat: null } satisfies Attachment);
    if (!this.core) {
      this.send(server, { t: 'error', code: 'unbekannt', message: 'Diesen Raum gibt es nicht (mehr).' });
      server.close(4004, 'unbekannt');
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    if (!this.core || typeof data !== 'string' || data.length > 2000) return;
    let msg: { t?: string; token?: string };
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }
    const now = Date.now();
    const att = ws.deserializeAttachment() as Attachment;
    if (msg.t === 'join') {
      const { seat, out } = this.core.join(typeof msg.token === 'string' ? msg.token : undefined, now);
      if (seat !== null) {
        // Ältere Verbindungen desselben Spielers (z. B. vor dem Neuladen) schließen.
        for (const old of this.socketsOf(seat, ws)) {
          old.serializeAttachment({ seat: null } satisfies Attachment);
          try { old.close(4001, 'ersetzt'); } catch { /* egal */ }
        }
        ws.serializeAttachment({ seat } satisfies Attachment);
      }
      this.deliver(out, ws);
      if (seat === null) ws.close(4003, 'voll');
      await this.save();
      return;
    }
    if (att?.seat == null) return;
    if (msg.t === 'profile') await this.checkOwnership(msg as Record<string, unknown>);
    this.deliver(this.core.handle(att.seat, msg, Date.now()), ws);
    await this.rewards();
    await this.save();
  }

  private profileStub(code: string) {
    return this.env.PROFILES.get(this.env.PROFILES.idFromName(code));
  }

  /** Nur Monster aus dem eigenen Profil (oder Start-Monster) dürfen mitspielen. */
  private async checkOwnership(msg: Record<string, unknown>): Promise<void> {
    let owned: string[] = STARTERS;
    if (isProfileCode(msg.profile)) {
      try {
        const res = await this.profileStub(msg.profile).fetch('https://profil/api/owns', { method: 'POST' });
        if (res.ok) owned = ((await res.json()) as { monsters: string[] }).monsters;
        else delete msg.profile;
      } catch {
        delete msg.profile;
      }
    } else {
      delete msg.profile;
    }
    if (!isMonsterId(msg.monster) || !owned.includes(msg.monster)) delete msg.monster;
  }

  /** Nach Spielende: Coins und EP in beiden Profilen verbuchen. */
  private async rewards(): Promise<void> {
    if (!this.core) return;
    for (const job of this.core.takeRewardJobs()) {
      try {
        const res = await this.profileStub(job.profile).fetch('https://profil/api/duel-result', {
          method: 'POST',
          body: JSON.stringify({ won: job.won, monster: job.monster, key: job.key }),
        });
        if (!res.ok) continue;
        const { reward } = (await res.json()) as { reward: Reward };
        this.deliver(this.core.setReward(job.seat, reward));
      } catch {
        /* Profil nicht erreichbar – Partie zählt dann nicht */
      }
    }
  }

  private async dropped(ws: WebSocket): Promise<void> {
    const att = ws.deserializeAttachment() as Attachment | null;
    if (!this.core || att?.seat == null) return;
    ws.serializeAttachment({ seat: null } satisfies Attachment);
    if (this.socketsOf(att.seat, ws).length > 0) return;
    this.deliver(this.core.leave(att.seat, Date.now()));
    await this.save();
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    await this.dropped(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.dropped(ws);
  }

  async alarm(): Promise<void> {
    if (!this.core) return;
    const now = Date.now();
    const lastActive = (await this.ctx.storage.get<number>('lastActive')) ?? now;
    if (this.ctx.getWebSockets().length === 0 && this.core.state.phase !== 'playing' && now - lastActive >= CLEANUP_AFTER_MS) {
      // Eine Woche nichts passiert → Raum samt Speicher löschen.
      this.core = null;
      await this.ctx.storage.deleteAll();
      return;
    }
    // Geräte, die lange keinen Herzschlag geschickt haben, gelten als getrennt.
    for (const ws of this.ctx.getWebSockets()) {
      const last = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0;
      const att = ws.deserializeAttachment() as Attachment | null;
      if (att?.seat != null && last && now - last > STALE_MS) {
        await this.dropped(ws);
        try { ws.close(4008, 'zeitüberschreitung'); } catch { /* egal */ }
      }
    }
    this.deliver(this.core.wake(now));
    await this.rewards();
    await this.save(false);
  }
}
