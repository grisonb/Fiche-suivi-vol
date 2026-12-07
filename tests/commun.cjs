// Outils communs aux tests : serveur statique local + Playwright WebKit (Node Windows sous WSL).
// Aucun accès réseau extérieur : toutes les requêtes non locales sont bloquées et comptées.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PW = process.env.PW_CHEMIN || path.join(process.env.LOCALAPPDATA || '', 'Temp', 'npf-webkit', 'node_modules', 'playwright');
const { webkit } = require(PW);
const RACINE = path.resolve(__dirname, '..');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.pdf': 'application/pdf',
};

// Faux NAS du Carnet de vol (jamais le vrai) : /faux-nas/carnet.php, même comportement que carnet.php v6 :
// avec « &v=2 », erreurs en HTTP 200 + { erreur, code } ; SANS « &v=2 », vrai code HTTP et page HTML (comme le
// serveur web du NAS), donc refus pour l'appli. État modifiable par les tests.
const FAUX_NAS = {
  cle: 'cle-de-test-fictive', mode: 'ok', // 'ok' | 'eteint' | 'ancien' | 'erreur-403' | 'erreur-405' | 'erreur-500'
  vols: {}, requetes: [], missions: ['Mission fictive A', 'Mission fictive B', 'Entraînement fictif'], majLe: '2030-01-01T08:00:00Z',
};
function fauxNas(req, res, url) {
  let corps = '';
  req.on('data', (c) => { corps += c; });
  req.on('end', () => {
    const action = url.searchParams.get('action');
    const v2 = url.searchParams.get('v') === '2';
    FAUX_NAS.requetes.push({ methode: req.method, action, cle: req.headers['x-carnet-cle'] || '', corps, v2 });
    if (FAUX_NAS.mode === 'eteint') { req.socket.destroy(); return; }
    if (!v2) { res.writeHead(401, { 'Content-Type': 'text/html' }); res.end('<html><body>401 Unauthorized</body></html>'); return; }
    const rep = (o) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    const err = /^erreur-(\d{3})$/.exec(FAUX_NAS.mode);
    if (err) return rep({ erreur: { 403: 'origine', 405: 'methode', 500: 'stockage' }[err[1]] || 'inconnue', code: +err[1] });
    if ((req.headers['x-carnet-cle'] || '') !== FAUX_NAS.cle) return rep({ erreur: 'mot-de-passe', code: 401 });
    if (action === 'missions-liste' && req.method === 'GET') {
      if (FAUX_NAS.mode === 'ancien') return rep({ erreur: 'action', code: 400 });
      return rep({ ok: true, missions: FAUX_NAS.missions, majLe: FAUX_NAS.majLe });
    }
    if (action === 'vol-depot' && req.method === 'POST') {
      let v = null;
      try { v = JSON.parse(corps); } catch (_) { return rep({ erreur: 'vol-invalide', code: 400, detail: 'json' }); }
      if (v.format !== 'carnet-vol-npf' || v.version !== 2) return rep({ erreur: 'vol-invalide', code: 400, detail: 'format' });
      if (!/^M\d{1,6}$/.test(v.nomAvion || '')) return rep({ erreur: 'vol-invalide', code: 400, detail: 'nomAvion' });
      if (!/^\d{2}:\d{2}$/.test(v.blocDepart || '') || !/^\d{2}:\d{2}$/.test(v.blocArrivee || '')) return rep({ erreur: 'vol-invalide', code: 400, detail: 'bloc' });
      const remplace = !!FAUX_NAS.vols[v.id];
      FAUX_NAS.vols[v.id] = v;
      return rep({ ok: true, id: v.id, remplace });
    }
    return rep({ erreur: 'action', code: 400 });
  });
}

function demarrerServeur(racine = RACINE, port = 0) {
  return new Promise((ok) => {
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://x');
      if (u.pathname === '/faux-nas/carnet.php') return fauxNas(req, res, u);
      let p = decodeURIComponent(u.pathname);
      if (p.endsWith('/')) p += 'index.html';
      const f = path.join(racine, p);
      if (!f.startsWith(racine) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) {
        res.writeHead(404); res.end('404'); return;
      }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      fs.createReadStream(f).pipe(res);
    });
    srv.listen(port, '127.0.0.1', () => ok(srv));
  });
}

// Rend une page d'un PDF (octets) en PNG via pdf.js dans WebKit.
async function rendrePdf(navigateur, baseUrl, octets, sortie, numPage = 1, echelle = 2) {
  const pg = await navigateur.newPage();
  await pg.goto(baseUrl + 'tests/rendu.html');
  await pg.waitForFunction(() => window.rendre);
  const b64 = Buffer.from(octets).toString('base64');
  const dataUrl = await pg.evaluate(([b, n, e]) => window.rendre(b, n, e), [b64, numPage, echelle]);
  fs.writeFileSync(sortie, Buffer.from(dataUrl.split(',')[1], 'base64'));
  await pg.close();
}

// Découpe un rectangle d'une image PNG (fractions 0..1 de la largeur / hauteur).
async function decouperPng(navigateur, entree, sortie, fx, fy, fl, fh) {
  const pg = await navigateur.newPage();
  const b64 = fs.readFileSync(entree).toString('base64');
  const url = await pg.evaluate(async ([b, fx, fy, fl, fh]) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b; await img.decode();
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * fl); c.height = Math.round(img.height * fh);
    c.getContext('2d').drawImage(img, -Math.round(img.width * fx), -Math.round(img.height * fy));
    return c.toDataURL('image/png');
  }, [b64, fx, fy, fl, fh]);
  fs.writeFileSync(sortie, Buffer.from(url.split(',')[1], 'base64'));
  await pg.close();
}

module.exports = { webkit, demarrerServeur, rendrePdf, decouperPng, RACINE, FAUX_NAS };

// Utilisation directe : node.exe tests/commun.cjs rendre fichier.pdf sortie.png [page] [echelle]
if (require.main === module && process.argv[2] === 'decouper') {
  (async () => {
    const [, , , e, s, fx, fy, fl, fh] = process.argv;
    const nav = await webkit.launch();
    await decouperPng(nav, e, s, +fx, +fy, +fl, +fh);
    await nav.close();
  })().catch((e) => { console.error(e); process.exit(1); });
}
if (require.main === module && process.argv[2] === 'rendre') {
  (async () => {
    const [, , , f, s, n = '1', e = '2'] = process.argv;
    const srv = await demarrerServeur();
    const nav = await webkit.launch();
    await rendrePdf(nav, `http://127.0.0.1:${srv.address().port}/`, fs.readFileSync(f), s, +n, +e);
    await nav.close(); srv.close();
    console.log('Image :', s);
  })().catch((e) => { console.error(e); process.exit(1); });
}
