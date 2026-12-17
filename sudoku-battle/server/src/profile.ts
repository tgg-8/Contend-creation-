/** Durable Object: ein Profil (Coins, Monster, Abenteuer). Dünne Schicht um ProfileCore. */
import { DurableObject } from 'cloudflare:workers';
import { ProfileCore, newProfileState, type ProfileState } from './profileCore';
import { STALE_MS } from './roomCore';
import { randomSeed } from '../../shared/src/rng';
import type { ServerMsg } from '../../shared/src/protocol';

export class Profile extends DurableObject<Record<string, never>> {
  private core: ProfileCore | null = null;

  constructor(ctx: DurableObjectState, env: Record<string, never>) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => {
      const s = await ctx.storage.get<ProfileState>('state');
      if (s) this.core = new ProfileCore(s, randomSeed);
    });
  }

  private async save(): Promise<void> {
    if (!this.core) return;
    await this.ctx.storage.put('state', this.core.state);
    const next = this.core.nextWakeup(Date.now());
    if (next !== null) await this.ctx.storage.setAlarm(next);
    else await this.ctx.storage.deleteAlarm();
  }

  private sendAll(msgs: ServerMsg[]): void {
    for (const ws of this.ctx.getWebSockets()) {
      for (const m of msgs) {
        try {
          ws.send(JSON.stringify(m));
        } catch {
          /* weg */
        }
      }
    }
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/create') {
      if (this.core) return new Response('exists', { status: 409 });
      this.core = new ProfileCore(newProfileState(randomSeed()), randomSeed);
      await this.save();
      return Response.json({ view: this.core.view() });
    }
    const m = url.pathname.match(/^\/api\/([a-z-]+)$/);
    if (m) {
      if (!this.core) return Response.json({ error: 'Profil nicht gefunden.' }, { status: 404 });
      const text = await req.text();
      if (text.length > 2000) return Response.json({ error: 'Zu groß' }, { status: 413 });
      let body: Record<string, unknown> = {};
      try {
        body = text ? JSON.parse(text) : {};
      } catch {
        return Response.json({ error: 'Ungültig' }, { status: 400 });
      }
      this.core.catchUp(Date.now());
      const res = this.core.api(m[1], body);
      if (m[1] !== 'get' && m[1] !== 'owns') await this.save();
      return Response.json(res.body, { status: res.status });
    }
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Erwartet WebSocket', { status: 426 });
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    if (!this.core) {
      this.ctx.acceptWebSocket(server);
      server.send(JSON.stringify({ t: 'error', code: 'unbekannt', message: 'Profil nicht gefunden.' } satisfies ServerMsg));
      server.close(4004, 'unbekannt');
      return new Response(null, { status: 101, webSocket: client });
    }
    // Nur ein Gerät gleichzeitig im Abenteuer: ältere Verbindungen schließen.
    for (const old of this.ctx.getWebSockets()) {
      try { old.close(4001, 'ersetzt'); } catch { /* egal */ }
    }
    this.ctx.acceptWebSocket(server);
    const msgs = this.core.connect(Date.now());
    for (const msg of msgs) server.send(JSON.stringify(msg));
    await this.save();
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(_ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    if (!this.core || typeof data !== 'string' || data.length > 2000) return;
    let msg: unknown;
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }
    this.sendAll(this.core.handle(msg, Date.now()));
    await this.save();
  }

  private async dropped(ws: WebSocket): Promise<void> {
    if (!this.core) return;
    if (this.ctx.getWebSockets().some((x) => x !== ws && x.readyState === 1)) return;
    this.core.disconnect(Date.now());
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
    for (const ws of this.ctx.getWebSockets()) {
      const last = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0;
      if (last && now - last > STALE_MS) {
        try { ws.close(4008, 'zeitüberschreitung'); } catch { /* egal */ }
        await this.dropped(ws);
      }
    }
    this.sendAll(this.core.wake(now));
    await this.save();
  }
}
