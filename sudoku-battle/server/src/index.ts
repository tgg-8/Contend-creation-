/** Einstieg: liefert die App aus und leitet Raum-Anfragen an den passenden Durable Object. */
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, isRoomCode } from '../../shared/src/protocol';
export { Room } from './room';

interface Env {
  ROOMS: DurableObjectNamespace;
  ASSETS: Fetcher;
}

function randomCode(): string {
  const b = new Uint8Array(ROOM_CODE_LENGTH);
  crypto.getRandomValues(b);
  return [...b].map((x) => ROOM_CODE_ALPHABET[x % ROOM_CODE_ALPHABET.length]).join('');
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);

    if (url.pathname === '/api/rooms' && req.method === 'POST') {
      for (let i = 0; i < 5; i++) {
        const code = randomCode();
        const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
        const res = await stub.fetch(`https://room/init?code=${code}`);
        if (res.ok) return Response.json({ code });
      }
      return new Response('Kein freier Raumcode gefunden', { status: 503 });
    }

    const m = url.pathname.match(/^\/api\/rooms\/([A-Z0-9]+)\/ws$/);
    if (m) {
      if (!isRoomCode(m[1])) return new Response('Ungültiger Code', { status: 400 });
      const stub = env.ROOMS.get(env.ROOMS.idFromName(m[1]));
      return stub.fetch(req);
    }

    return env.ASSETS.fetch(req);
  },
};
