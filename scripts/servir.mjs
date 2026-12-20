// Servidor local para desarrollar: node scripts/servir.mjs  ->  http://localhost:3700
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const puerto = Number(process.env.PORT) || 3700;
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };

createServer(async (req, res) => {
  const ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const archivo = normalize(join(raiz, ruta.endsWith('/') ? `${ruta}index.html` : ruta));
  const tipo = TIPOS[extname(archivo)];
  if (!archivo.startsWith(raiz) || !tipo || archivo.split(sep).some((p) => p.startsWith('.'))) { res.writeHead(404).end(); return; }
  try { const datos = await readFile(archivo); res.writeHead(200, { 'content-type': `${tipo}; charset=utf-8`, 'cache-control': 'no-store' }).end(datos); } catch { res.writeHead(404).end('No existe'); }
}).listen(puerto, '127.0.0.1', () => console.log(`http://localhost:${puerto}`));
