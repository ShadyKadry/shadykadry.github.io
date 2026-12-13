// Local copy of the live site's layout, for development: `npm start`.
// "/" serves this repo; "/<app>/" serves the sibling folder ../<app> when it
// exists (shift-rhythm, cloud-study, reading-log), just like shadykadry.github.io.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const siblings = resolve(root, '..');
const port = Number(process.env.PORT) || 5180;
const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.md': 'text/plain; charset=utf-8',
};

createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const app = path.split('/')[1];
  const base = app && existsSync(join(siblings, app, 'index.html')) && app !== 'home' ? join(siblings, app) : root;
  const rel = base === root ? path : path.slice(app.length + 1);
  const file = normalize(join(base, rel.endsWith('/') ? `${rel}index.html` : rel));
  if (!file.startsWith(base)) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(port, () => console.log(`Home (with sibling apps) on http://localhost:${port}`));
