// Serves the site. Only index.html, /assets and /content ever leave the disk,
// and paid missions leave it only for people who have them.

import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';

const squeeze = promisify(gzip);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8' };

export function files(root) {
  const kept = new Map();
  return async function serve(req, res, path, gate) {
    const clean = normalize(decodeURIComponent(path)).replace(/^[/\\]+/, '') || 'index.html';
    const allowed = clean === 'index.html' || clean.startsWith(`assets${sep}`) || clean.startsWith(`content${sep}`);
    const type = TYPES[extname(clean)];
    if (!allowed || !type || clean.includes('..') || clean.startsWith(join('assets', 'audio', 'marks'))) return false;
    const full = join(root, clean);
    const info = await stat(full).catch(() => null);
    if (!info?.isFile()) return false;

    const change = await gate(clean.split(sep).join('/')); // throws when it's locked, or returns a way to alter the file
    const tag = `${info.mtimeMs}-${info.size}`;
    let entry = !change && kept.get(clean);
    if (!entry || entry.tag !== tag) {
      let body = await readFile(full);
      if (change) body = Buffer.from(JSON.stringify(change(JSON.parse(body.toString('utf8')))));
      entry = { tag, body, etag: `"${createHash('sha1').update(body).digest('base64url').slice(0, 20)}"`, zip: type.startsWith('audio') || type.startsWith('image/png') ? null : await squeeze(body) };
      if (!change && info.size < 4e6) kept.set(clean, entry);
    }
    const head = { 'content-type': type, etag: entry.etag, 'cache-control': type.startsWith('audio') ? 'private, max-age=86400' : 'private, no-cache', vary: 'accept-encoding, cookie' };
    if (req.headers['if-none-match'] === entry.etag) { res.writeHead(304, head).end(); return true; }
    const zip = entry.zip && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    if (zip) head['content-encoding'] = 'gzip';
    const body = zip ? entry.zip : entry.body;
    res.writeHead(200, { ...head, 'content-length': body.length });
    res.end(req.method === 'HEAD' ? undefined : body);
    return true;
  };
}
