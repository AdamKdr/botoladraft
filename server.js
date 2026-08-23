const http = require('http');
const fs   = require('fs');
const path = require('path');

const PORT    = 3000;
const WEBROOT = path.join(__dirname, 'frontend');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css':  'text/css',
  '.js':   'application/javascript',
  '.json': 'application/json',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon',
};

http.createServer((req, res) => {
  // Normalize URL: convert backslashes, strip query string
  let urlPath = req.url.split('?')[0];
  urlPath = urlPath.replace(/\\/g, '/');

  // Default to index.html
  if (urlPath === '/' || urlPath === '') urlPath = '/index.html';

  // Prevent directory traversal
  const filePath = path.normalize(path.join(WEBROOT, urlPath));
  if (!filePath.startsWith(WEBROOT)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }

  const ext  = path.extname(filePath).toLowerCase();
  const mime = MIME[ext] || 'text/plain';

  fs.readFile(filePath, (err, data) => {
    if (err) {
      // Try serving index.html for any unknown path
      fs.readFile(path.join(WEBROOT, 'index.html'), (e2, d2) => {
        if (e2) { res.writeHead(404); res.end('404'); return; }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(d2);
      });
      return;
    }
    res.writeHead(200, { 'Content-Type': mime });
    res.end(data);
  });

}).listen(PORT, '127.0.0.1', () => {
  console.log('\n  ✓ 30-0-0 is running!');
  console.log(`  Open this in your browser: http://localhost:${PORT}\n`);
});