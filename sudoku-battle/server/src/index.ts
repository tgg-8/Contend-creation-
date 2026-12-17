/** Einstieg: liefert die App aus und leitet Raum-Anfragen an den passenden Durable Object. */
import { PROFILE_CODE_LENGTH, ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, isProfileCode, isRoomCode } from '../../shared/src/protocol';
export { Room } from './room';
export { Profile } from './profile';

interface Env {
  ROOMS: DurableObjectNamespace;
  PROFILES: DurableObjectNamespace;
  ASSETS: Fetcher;
}

function randomCode(len = ROOM_CODE_LENGTH): string {
  const b = new Uint8Array(len);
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

    // ---------- Profile ----------
    if (url.pathname === '/api/profile' && req.method === 'POST') {
      for (let i = 0; i < 3; i++) {
        const code = randomCode(PROFILE_CODE_LENGTH);
        const res = await env.PROFILES.get(env.PROFILES.idFromName(code)).fetch('https://profil/create', { method: 'POST' });
        if (res.ok) return Response.json({ code, ...((await res.json()) as object) });
      }
      return new Response('Kein Profil-Code frei', { status: 503 });
    }
    const pm = url.pathname.match(/^\/api\/profile\/([a-z-]+)$/);
    if (pm && req.method === 'POST') {
      const code = req.headers.get('X-Profil');
      // Belohnungen vergibt nur der Server selbst (Raum → Profil), nie ein Gerät.
      if (!isProfileCode(code) || pm[1] === 'duel-result' || pm[1] === 'owns') return new Response('Ungültig', { status: 400 });
      return env.PROFILES.get(env.PROFILES.idFromName(code)).fetch(`https://profil/api/${pm[1]}`, { method: 'POST', body: await req.text() });
    }
    if (url.pathname === '/api/adventure/ws') {
      const code = url.searchParams.get('p');
      if (!isProfileCode(code)) return new Response('Ungültig', { status: 400 });
      return env.PROFILES.get(env.PROFILES.idFromName(code)).fetch(req);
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
