// Service worker : met toute l'application en cache pour un fonctionnement hors ligne.
// Changer VERSION à chaque livraison (même valeur que js/version.js).
const VERSION = '1.66';
const CACHE = 'fiche-suivi-vol-v' + VERSION;
const FICHIERS = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/analyse.js', 'js/fiche.js', 'js/cases.js', 'js/chiffres-pob.js', 'js/profil.js', 'js/ovales.js', 'js/couleurs.js', 'js/wb.js', 'js/maj.js', 'js/drive.js', 'js/impression.js', 'js/stockage.js', 'js/version.js',
  'js/polices.js', 'js/notes.js', 'js/notes-ui.js', 'js/carnet.js', 'js/clavier.js', 'js/visionneuse.js', 'js/reimport.js', 'js/synchro.js', 'js/fdm.js', 'js/documents.js', 'js/retour.js', 'js/test-gestes.js', 'js/zoom-fiche.js', 'js/nuit.js', 'js/fuseaux.js', 'js/glyphes-alt.js', 'js/sombre.js', 'js/archives.js', 'js/archives-nas.js',
  'vendor/pdf.min.mjs', 'vendor/pdf.worker.min.mjs', 'vendor/pdf-lib.min.js', 'vendor/fontkit.umd.min.js',
  'polices/BlackOpsOne-Regular.ttf', 'polices/PatrickHand-Regular.ttf',
  'modele/modele.pdf', 'img/fond-fiche.png', 'ressources/terrains.txt',
  'icones/app-32.png', 'icones/app-180.png', 'icones/app-192.png', 'icones/app-512.png',
];

// v1.25 : chaque fichier est demandé avec « ?v=VERSION » : le relais de cache du site (10 min par fichier) ne peut pas
// servir une ancienne copie (en v1.24, un ancien js/analyse.js a pu entrer dans le nouveau cache). Rangé sous son
// adresse normale (la recherche ignore « ?… »). Un fichier manquant fait échouer l'installation : l'ancienne version reste.
// v1.59 : téléchargement interrompu (appli quittée) : repris où il s'était arrêté ; complète, la version prend la main d'elle-même
// (comme Weight & Balance) et js/maj.js recharge la page au bon moment.
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(FICHIERS.map(async (f) => {
    if (await c.match(f)) return;
    const r = await fetch(new Request(`${f}${f.includes('?') ? '&' : '?'}v=${VERSION}`, { cache: 'reload' }));
    if (!r.ok) throw new Error(`${f} : ${r.status}`);
    await c.put(f, r);
  }))).then(() => self.skipWaiting()));
});
self.addEventListener('message', (e) => { if (e.data && e.data.type === 'activer') self.skipWaiting(); });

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
