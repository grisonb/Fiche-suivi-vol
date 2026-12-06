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

function demarrerServeur(racine = RACINE, port = 0) {
  return new Promise((ok) => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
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

module.exports = { webkit, demarrerServeur, rendrePdf, RACINE };

// Utilisation directe : node.exe tests/commun.cjs rendre fichier.pdf sortie.png [page] [echelle]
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
