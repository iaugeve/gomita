// Primero la red; si no hay señal o tarda, la última copia. Así el panel y la pizarra abren aunque se caiga el internet.
const COPIA = 'gomita-3';
const ARCHIVOS = ['./', 'index.html', 'admin.html', 'css/estilos.css', 'js/admin.js', 'js/animacion.js', 'js/canal.js', 'js/config.js', 'js/moneda.js',
  'js/publico.js', 'js/torneo.js', 'js/ui.js', 'js/vendor/qrcode.mjs', 'fuentes/anton.woff2', 'fuentes/dm-sans.woff2', 'icono.svg', 'manifest.webmanifest'];
const ESPERA = 4000;

self.addEventListener('install', (ev) => { self.skipWaiting(); ev.waitUntil(caches.open(COPIA).then((c) => c.addAll(ARCHIVOS))); });
self.addEventListener('activate', (ev) => ev.waitUntil(caches.keys()
  .then((n) => Promise.all(n.filter((x) => x.startsWith('gomita-') && x !== COPIA).map((x) => caches.delete(x))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', (ev) => {
  const { request } = ev;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  const copia = () => caches.match(request, { ignoreSearch: true });
  const red = fetch(request).then((res) => {
    if (res.ok) { const c = res.clone(); ev.waitUntil(caches.open(COPIA).then((x) => x.put(request, c))); }
    return res;
  });
  const lenta = new Promise((r) => setTimeout(r, ESPERA)).then(copia).then((c) => c || red);
  ev.respondWith(Promise.race([red, lenta]).catch(async () => (await copia()) || Response.error()));
});
