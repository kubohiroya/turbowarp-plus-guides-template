// SPDX-License-Identifier: MPL-2.0
import {createServer} from 'node:http';
import {readFile, stat} from 'node:fs/promises';
import path from 'node:path';

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.md': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.sb3': 'application/octet-stream',
  '.sprite3': 'application/octet-stream',
  '.gif': 'image/gif',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.zip': 'application/zip'
};

/** Serve docs/ of a course on this computer only. Resolves to the listening server. */
export async function preview(courseRoot, port = 8799) {
  const root = path.join(courseRoot, 'docs') + path.sep;
  const server = createServer(async (request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, {Allow: 'GET, HEAD'}).end();
      return;
    }
    try {
      const url = new URL(request.url, 'http://localhost');
      const pathname = decodeURIComponent(url.pathname);
      if (pathname.startsWith('/talk-lessons/')) response.setHeader('Access-Control-Allow-Origin', '*');
      const local = path.resolve(root, '.' + pathname);
      const relative = path.relative(root, local);
      if (relative.startsWith('..') || path.isAbsolute(relative)) {
        response.writeHead(404).end();
        return;
      }
      const info = await stat(local);
      if (info.isDirectory() && !url.pathname.endsWith('/')) {
        response.writeHead(302, {Location: url.pathname + '/' + url.search}).end();
        return;
      }
      const filename = info.isDirectory() ? path.join(local, 'index.html') : local;
      const contentType = mime[path.extname(filename)];
      if (!contentType) {
        response.writeHead(404).end();
        return;
      }
      // A local editor on another port fetches the exercise and the player project separately.
      const origin = request.headers.origin;
      if (filename.endsWith('.sb3') && !response.hasHeader('Access-Control-Allow-Origin') && origin &&
        /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(origin)) {
        response.setHeader('Access-Control-Allow-Origin', origin);
        response.setHeader('Vary', 'Origin');
      }
      const bytes = await readFile(filename);
      response.writeHead(200, {'Content-Type': contentType, 'Content-Length': bytes.length});
      response.end(request.method === 'HEAD' ? undefined : bytes);
    } catch (error) {
      response.writeHead(error.code === 'ENOENT' || error.code === 'ENOTDIR' ? 404 : 400).end();
    }
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(port, '127.0.0.1', resolve));
  return server;
}
