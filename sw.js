// Service worker : met toute l'application en cache pour un fonctionnement hors ligne.
// Changer VERSION à chaque livraison (même valeur que js/version.js).
const VERSION = '1.24';
const CACHE = 'fiche-suivi-vol-v' + VERSION;
const FICHIERS = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/analyse.js', 'js/fiche.js', 'js/impression.js', 'js/stockage.js', 'js/version.js',
  'js/polices.js', 'js/notes.js', 'js/notes-ui.js', 'js/carnet.js', 'js/clavier.js', 'js/visionneuse.js', 'js/reimport.js', 'js/synchro.js', 'js/fdm.js', 'js/documents.js', 'js/retour.js', 'js/test-gestes.js', 'js/zoom-fiche.js', 'js/nuit.js', 'js/sombre.js', 'js/archives.js', 'js/archives-nas.js',
  'vendor/pdf.min.mjs', 'vendor/pdf.worker.min.mjs', 'vendor/pdf-lib.min.js', 'vendor/fontkit.umd.min.js',
  'polices/BlackOpsOne-Regular.ttf', 'polices/PatrickHand-Regular.ttf',
  'modele/modele.pdf', 'img/fond-fiche.png', 'ressources/terrains.txt',
  'icones/app-32.png', 'icones/app-180.png', 'icones/app-192.png', 'icones/app-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((cles) => Promise.all(cles.filter((k) => k.startsWith('fiche-suivi-vol-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  // Le NAS du Carnet de vol (autre origine, ou carnet.php) : jamais mis en cache.
  if (url.origin !== self.location.origin || /(carnet|fiche-sync)\.php$/.test(url.pathname)) return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const r = await c.match(e.request, { ignoreSearch: true });
    if (r) return r;
    try { return await fetch(e.request); }
    catch (err) {
      if (e.request.mode === 'navigate') return c.match('index.html');
      throw err;
    }
  }));
});
