// Primero la red; si no hay señal o tarda, la última copia. Así el panel y la pizarra abren aunque se caiga el internet.
const COPIA = 'gomita-4';
const ARCHIVOS = ['./', 'index.html', 'admin.html', 'css/estilos.css', 'js/admin.js', 'js/animacion.js', 'js/callejeros.js', 'js/canal.js', 'js/config.js', 'js/moneda.js',
  'js/publico.js', 'js/torneo.js', 'js/ui.js', 'js/vendor/qrcode.mjs', 'fuentes/anton.woff2', 'fuentes/dm-sans.woff2', 'icono.svg', 'manifest.webmanifest'];
const ESPERA = 4000;

self.addEventListener('install', (ev) => { self.skipWaiting(); ev.waitUntil(caches.open(COPIA).then((c) => c.addAll(ARCHIVOS.map((a) => new Request(a, { cache: 'reload' }))))); });
self.addEventListener('activate', (ev) => ev.waitUntil((async () => {
  const viejas = (await caches.keys()).filter((x) => x.startsWith('gomita-') && x !== COPIA);
  await Promise.all(viejas.map((x) => caches.delete(x)));
  await self.clients.claim();
  if (!viejas.length) return;
  // Con señal lenta, la versión anterior pudo mezclar sus archivos con los nuevos y dejar la página en blanco: se recarga una vez, ya completa.
  // Sin await: la recarga espera a que termine este evento.
  for (const v of await self.clients.matchAll({ type: 'window' })) v.navigate(v.url).catch(() => {});
})()));
self.addEventListener('fetch', (ev) => {
  const { request } = ev;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  const copia = () => caches.match(request, { ignoreSearch: true });
  // no-cache: pregunta siempre si cambió. GitHub Pages deja guardar 10 minutos y se mezclarían archivos de dos versiones.
  const red = fetch(request, { cache: 'no-cache' }).then((res) => {
    if (res.ok) { const c = res.clone(); ev.waitUntil(caches.open(COPIA).then((x) => x.put(request, c))); }
    return res;
  });
  const lenta = new Promise((r) => setTimeout(r, ESPERA)).then(copia).then((c) => c || red);
  ev.respondWith(Promise.race([red, lenta]).catch(async () => (await copia()) || Response.error()));
});
