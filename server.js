/* Minimaler lokaler Server für das Overlay – keine externen Pakete nötig.
   Start:  npm start   (oder: node server.js)
   Port ändern:  set PORT=3000 && node server.js                         */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 8080;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.js':   'text/javascript; charset=utf-8',
  '.png':  'image/png',
  '.webp': 'image/webp',
  '.jpg':  'image/jpeg',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon'
};

http.createServer((req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    res.writeHead(400).end('Bad request');
    return;
  }
  if (urlPath.endsWith('/')) urlPath += 'index.html';

  const file = path.normalize(path.join(ROOT, urlPath));
  if (!file.startsWith(ROOT + path.sep)) {          // kein Zugriff außerhalb des Projekts
    res.writeHead(403).end('Forbidden');
    return;
  }

  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Nicht gefunden');
      return;
    }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store'   // Änderungen sofort sichtbar (kein veralteter Cache)
    });
    res.end(data);
  });
}).listen(PORT, () => {
  console.log(`\n  THE VIPERTV Overlay läuft:  http://localhost:${PORT}\n`);
  console.log('  Optionen:  ?debug=1   ?cutout=1   ?bg=black');
  console.log('  Beenden mit Strg + C\n');
});
