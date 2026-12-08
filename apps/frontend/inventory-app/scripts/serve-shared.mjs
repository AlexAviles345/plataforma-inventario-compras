import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Serves the three production builds under one origin for browser contract tests.
const frontends = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..',
);
const mime = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};
createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(
      new URL(request.url, 'http://localhost').pathname,
    );
    const project = {
      '/front-1/': 'admin-console',
      '/front-2/': 'inventory-app',
      '/front-3/': 'purchases-app',
    }[pathname.slice(0, 9)];
    if (!project) {
      response.writeHead(404).end();
      return;
    }
    const relative = pathname.slice(9);
    const root = path.join(frontends, project, 'dist');
    let file = path.resolve(root, relative || 'index.html');
    if (!file.startsWith(root + path.sep)) {
      response.writeHead(403).end();
      return;
    }
    let body;
    try {
      body = await readFile(file);
    } catch {
      if (path.extname(relative)) {
        response.writeHead(404).end();
        return;
      }
      file = path.join(root, 'index.html');
      body = await readFile(file);
    }
    response.writeHead(200, {
      'Content-Type': mime[path.extname(file)] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    response.end(body);
  } catch {
    response.writeHead(500).end('No se pudieron servir los builds');
  }
}).listen(4176, '127.0.0.1');
