/** Variante des Workers, die die App-Dateien selbst ausliefert (siehe wrangler.embedded.jsonc). */
import worker from './index';
import { STATIC } from './static.gen';
export { Room } from './room';
export { Profile } from './profile';

function serve(req: Request): Response {
  const path = new URL(req.url).pathname;
  const file = STATIC[path] ?? STATIC['/index.html']; // Einzelseiten-App: unbekannte Pfade → index.html
  const body = file.b64 ? Uint8Array.from(atob(file.body), (c) => c.charCodeAt(0)) : file.body;
  const immutable = path.startsWith('/assets/');
  return new Response(body, {
    headers: { 'Content-Type': file.type, 'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache' },
  });
}

export default {
  fetch(req: Request, env: { ROOMS: DurableObjectNamespace; PROFILES: DurableObjectNamespace }): Promise<Response> {
    return worker.fetch(req, { ...env, ASSETS: { fetch: async (r: Request) => serve(r) } as unknown as Fetcher });
  },
};
