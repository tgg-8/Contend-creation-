// Packt die gebaute App (dist/) in ein Modul, damit der Worker sie selbst ausliefert.
// Nur für `npm run deploy:embedded` (z. B. aus Umgebungen, in denen der Asset-Upload nicht geht).
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, extname } from 'node:path';

const root = new URL('../dist/', import.meta.url).pathname;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json',
};
const out = {};
(function walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    const type = TYPES[extname(f)] ?? 'application/octet-stream';
    const binary = !type.startsWith('text/') && !type.includes('json') && !type.includes('svg');
    out['/' + relative(root, p)] = { type, b64: binary, body: readFileSync(p, binary ? 'base64' : 'utf8') };
  }
})(root);
writeFileSync(new URL('../server/src/static.gen.ts', import.meta.url),
  '// Automatisch erzeugt von scripts/embed-assets.mjs – nicht von Hand ändern.\n' +
  `export const STATIC: Record<string, { type: string; b64: boolean; body: string }> = ${JSON.stringify(out)};\n`);
console.log('eingebettet:', Object.keys(out).length, 'Dateien');
