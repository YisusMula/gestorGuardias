// Service worker: guarda la "carcasa" de la aplicación para abrirla sin conexión.
// Nunca guarda respuestas de la API (datos personales): esas se gestionan en js/api.js.
const VERSION = 'gg-v1.2.0';
const ARCHIVOS = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './js/app.js', './js/api.js', './js/ui.js', './js/crypto.js', './js/config.js',
  './js/vistas/login.js', './js/vistas/calendario.js', './js/vistas/cambios.js',
  './js/vistas/personal.js', './js/vistas/ajustes.js', './js/vistas/perfil.js',
  './js/vistas/computo.js', './js/vistas/planificacion.js', './js/vistas/importar.js',
  './js/importacion.js', './js/lector-pdf.js',
  './vendor/fullcalendar/fullcalendar.min.js', './vendor/fullcalendar/es.min.js',
  './icons/icono.svg', './icons/icono-192.png', './icons/apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((claves) => Promise.all(claves.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Red primero (para recibir actualizaciones), caché si no hay conexión. Solo GET del mismo origen.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request).then((r) => {
      if (r.ok && r.type === 'basic') {
        const copia = r.clone();
        caches.open(VERSION).then((c) => c.put(e.request, copia));
      }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true })
      .then((r) => r || (e.request.mode === 'navigate' ? caches.match('./index.html') : Response.error())))
  );
});
