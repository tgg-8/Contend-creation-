/** Verbindung zum Raum-Server: hält den Zustand, verbindet automatisch neu. */
import type { ClientMsg, RoomView, ServerMsg } from '../../../shared/src/protocol';
import type { GameEvent } from '../../../shared/src/engine';

type Status = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'failed';

/** code = Raumcode, oder 'ABENTEUER' für den Solo-Kampf (dann ist adventure der Profil-Code). */
export const conn = $state<{ status: Status; code: string | null; adventure: string | null; room: RoomView | null; error: string | null }>({
  status: 'idle',
  code: null,
  adventure: null,
  room: null,
  error: null,
});

type Listener = (events: GameEvent[], room: RoomView) => void;
const listeners = new Set<Listener>();
export function onEvents(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

let ws: WebSocket | null = null;
let retry = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let pingTimer: ReturnType<typeof setInterval> | null = null;
let wanted = false; // soll verbunden sein?

const tokenKey = (code: string) => `sb:token:${code}`;

export async function createRoom(): Promise<string> {
  const res = await fetch('/api/rooms', { method: 'POST' });
  if (!res.ok) throw new Error('Raum konnte nicht erstellt werden.');
  const { code } = (await res.json()) as { code: string };
  return code;
}

export function connect(code: string): void {
  conn.code = code;
  conn.adventure = null;
  conn.error = null;
  wanted = true;
  open();
}

/** Abenteuer: Verbindung zum eigenen Profil-Server. */
export function connectAdventure(profileCode: string): void {
  conn.code = 'ABENTEUER';
  conn.adventure = profileCode;
  conn.room = null;
  conn.error = null;
  wanted = true;
  open();
}

export function disconnect(): void {
  wanted = false;
  cleanup();
  conn.status = 'idle';
}

function cleanup(): void {
  if (retryTimer) clearTimeout(retryTimer);
  if (pingTimer) clearInterval(pingTimer);
  retryTimer = pingTimer = null;
  if (ws) {
    ws.onclose = ws.onmessage = ws.onopen = ws.onerror = null;
    try { ws.close(); } catch { /* egal */ }
  }
  ws = null;
}

function open(): void {
  cleanup();
  if (!conn.code) return;
  conn.status = conn.room ? 'reconnecting' : 'connecting';
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const path = conn.adventure ? `/api/adventure/ws?p=${conn.adventure}` : `/api/rooms/${conn.code}/ws`;
  const sock = new WebSocket(`${proto}://${location.host}${path}`);
  ws = sock;
  sock.onopen = () => {
    retry = 0;
    if (!conn.adventure) {
      const token = localStorage.getItem(tokenKey(conn.code!)) ?? undefined;
      sock.send(JSON.stringify({ t: 'join', token } satisfies ClientMsg));
    }
    pingTimer = setInterval(() => sock.readyState === 1 && sock.send('ping'), 10_000);
  };
  sock.onmessage = (e) => {
    if (e.data === 'pong') return;
    const msg = JSON.parse(e.data) as ServerMsg;
    if (msg.t === 'welcome') {
      localStorage.setItem(tokenKey(conn.code!), msg.token);
      conn.status = 'open';
    } else if (msg.t === 'error') {
      conn.error = msg.message;
      if (msg.code === 'voll' || msg.code === 'unbekannt') {
        wanted = false;
        conn.status = 'failed';
      }
    } else if (msg.t === 'room') {
      conn.room = msg.room;
      conn.status = 'open';
      if (msg.events.length) for (const l of listeners) l(msg.events, msg.room);
    }
  };
  sock.onclose = (e) => {
    if (ws !== sock) return;
    ws = null;
    if (pingTimer) clearInterval(pingTimer);
    if (e.code === 4001) {
      // Auf einem anderen Gerät / Tab geöffnet → nicht zurückkämpfen.
      wanted = false;
      conn.status = 'failed';
      conn.error = 'Das Spiel wurde auf einem anderen Gerät oder Tab geöffnet.';
      return;
    }
    if (!wanted) return;
    conn.status = 'reconnecting';
    const delay = Math.min(5000, 500 * 2 ** retry++);
    retryTimer = setTimeout(open, delay);
  };
}

export function send(msg: ClientMsg): void {
  if (ws?.readyState === 1) ws.send(JSON.stringify(msg));
}

// Handy gesperrt / App gewechselt → Verbindung trennen (Spiel pausiert), beim Zurückkommen neu verbinden.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!wanted) return;
    if (document.hidden) cleanup();
    else open();
  });
  window.addEventListener('online', () => wanted && open());
}
