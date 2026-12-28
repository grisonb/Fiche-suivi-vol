// Outils communs aux tests : serveur statique local + Playwright WebKit (Node Windows sous WSL).
// Aucun accès réseau extérieur : toutes les requêtes non locales sont bloquées et comptées.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const PW = process.env.PW_CHEMIN || path.join(process.env.LOCALAPPDATA || '', 'Temp', 'npf-webkit', 'node_modules', 'playwright');
const { webkit, chromium } = require(PW);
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
    if (![FAUX_NAS.cle, FAUX_NAS.cle2 || FAUX_NAS.cle].includes(req.headers['x-carnet-cle'] || '')) return rep({ erreur: 'mot-de-passe', code: 401 });
    if (action === 'test' && req.method === 'POST') return rep({ ok: true, copies: 0, cle: 'npf', version: 6 }); // bouton Tester (v1.9)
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

// Faux NAS de la synchro (jamais le vrai) : /faux-nas/fiche-sync.php, même protocole que fiche-sync.php v1
// (réponses HTTP 200 + JSON avec « &v=2 », clé X-Carnet-Cle = celle du faux Carnet, « la dernière modification gagne »,
// marques de suppression, nouvelle journée, PDF en morceaux vérifiés par SHA-256).
// Avec la variable VRAI_SYNC=http://127.0.0.1:port, les demandes sont RELAYÉES au vrai fiche-sync.php lancé en local
// (serveur PHP de test, données temporaires) : les mêmes tests vérifient alors le vrai script.
// Modes : 'ok' | 'eteint' (connexion coupée, NAS éteint).
const FAUX_SYNC = { mode: 'ok', requetes: [] };
function videSync() { return { rev: 0, videLe: 0, purgeRev: 0, elements: {}, pdf: {}, morceaux: {} }; }
let REG = videSync();
FAUX_SYNC.remettre = () => { REG = videSync(); FAUX_SYNC.requetes = []; FAUX_SYNC.mode = 'ok'; };
FAUX_SYNC.registre = () => REG;
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
function fauxSync(req, res, url) {
  const morceaux = [];
  req.on('data', (c) => morceaux.push(c));
  req.on('end', () => {
    const corps = Buffer.concat(morceaux);
    const action = url.searchParams.get('action');
    FAUX_SYNC.requetes.push({ methode: req.method, action, cle: req.headers['x-carnet-cle'] || '', taille: corps.length, url: url.search });
    if (FAUX_SYNC.mode === 'eteint') { req.socket.destroy(); return; }
    if (process.env.VRAI_SYNC) {
      const h = { Origin: 'https://grisonb.github.io' };
      for (const k of ['x-carnet-cle', 'x-carnet-empreinte', 'content-type']) if (req.headers[k]) h[k] = req.headers[k];
      const p = http.request(process.env.VRAI_SYNC + '/carnet-api/fiche-sync.php' + url.search, { method: req.method, headers: { ...h, 'Content-Length': corps.length } }, (r) => {
        res.writeHead(r.statusCode, { 'Content-Type': r.headers['content-type'] || 'application/octet-stream' });
        r.pipe(res);
      });
      p.on('error', () => req.socket.destroy());
      p.end(corps);
      return;
    }
    const rep = (o) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (url.searchParams.get('v') !== '2') { res.writeHead(401, { 'Content-Type': 'text/html' }); res.end('<html>401</html>'); return; }
    if (action === 'etat') return rep({ pret: true, version: 1 });
    if (req.method !== 'POST') return rep({ erreur: 'methode', code: 405 });
    if (![FAUX_NAS.cle, FAUX_NAS.cle2 || FAUX_NAS.cle].includes(req.headers['x-carnet-cle'] || '')) return rep({ erreur: 'mot-de-passe', code: 401 });
    const json = () => { try { return JSON.parse(corps.toString('utf8')); } catch (_) { return null; } };
    const sortie = (id, e) => ({ id, rev: e.rev, maj: e.maj, supprime: !!e.supprime, ...(e.supprime ? {} : { donnees: e.donnees }) });
    if (action === 'synchro') {
      const b = json();
      if (!b || !Array.isArray(b.modifs || [])) return rep({ erreur: 'json', code: 400 });
      let depuis = b.depuis || 0;
      const plafond = Date.now() + 120000;
      const journee = Math.min(b.journee || 0, plafond);
      if (journee) {
        if (journee > REG.videLe) REG.videLe = journee;
        for (const [id, e] of Object.entries(REG.elements)) if (!e.supprime && e.maj <= journee) REG.elements[id] = { rev: ++REG.rev, maj: journee, supprime: true, donnees: null };
      }
      const remplacees = new Set(); const acceptees = [];
      for (const m of b.modifs || []) {
        if (!/^[A-Za-z0-9_-]{1,64}$/.test(m.id || '') || !(m.maj > 0)) return rep({ erreur: 'modif-invalide', code: 400 });
        const maj = Math.min(m.maj, plafond);
        const e = REG.elements[m.id];
        if (e && e.maj >= maj) { remplacees.add(m.id); continue; }
        if (m.supprime) REG.elements[m.id] = { rev: ++REG.rev, maj, supprime: true, donnees: null };
        else if (maj <= REG.videLe) {
          if (!e) REG.elements[m.id] = { rev: ++REG.rev, maj: REG.videLe, supprime: true, donnees: null };
          remplacees.add(m.id); continue;
        } else REG.elements[m.id] = { rev: ++REG.rev, maj, supprime: false, donnees: m.donnees };
        acceptees.push(m.id);
      }
      const complet = depuis < REG.purgeRev || depuis > REG.rev;
      if (complet) depuis = 0;
      const liste = Object.entries(REG.elements).filter(([, e]) => e.rev > depuis).sort((a, c) => a[1].rev - c[1].rev);
      const page = liste.slice(0, 300);
      const o = { ok: true, curseur: liste.length > 300 ? page[page.length - 1][1].rev : REG.rev, suite: liste.length > 300, complet, videLe: REG.videLe,
        acceptees, elements: page.map(([id, e]) => sortie(id, e)), remplacees: [...remplacees].filter((id) => REG.elements[id]).map((id) => sortie(id, REG.elements[id])) };
      if (complet) o.ids = Object.entries(REG.elements).filter(([, e]) => !e.supprime).map(([id]) => id);
      return rep(o);
    }
    if (action === 'pdf-presents') {
      const b = json();
      return rep({ ok: true, presents: ((b && b.cles) || []).filter((c) => REG.pdf[c]) });
    }
    const cle = url.searchParams.get('cle') || '';
    if (!/^[0-9a-f]{64}$/.test(cle)) return rep({ erreur: 'cle-pdf', code: 400 });
    if (action === 'pdf-envoyer') {
      if (REG.pdf[cle]) return rep({ ok: true, complet: true, deja: true });
      const n = +url.searchParams.get('morceau'); const total = +url.searchParams.get('total');
      if (!corps.length || corps.length > 262144) return rep({ erreur: 'trop-gros', code: 413 });
      if ((req.headers['x-carnet-empreinte'] || '') !== sha(corps)) return rep({ erreur: 'morceau-abime', code: 400 });
      const m = (REG.morceaux[cle] = REG.morceaux[cle] || {});
      m[n] = corps;
      if (Object.keys(m).length < total) return rep({ ok: true, complet: false, recus: Object.keys(m).length });
      const tout = Buffer.concat([...Array(total).keys()].map((i) => m[i]));
      delete REG.morceaux[cle];
      if (sha(tout) !== cle || tout.slice(0, 5).toString() !== '%PDF-') return rep({ erreur: 'pdf-abime', code: 400 });
      REG.pdf[cle] = tout;
      return rep({ ok: true, complet: true });
    }
    if (action === 'pdf-lire') {
      if (!REG.pdf[cle]) return rep({ erreur: 'introuvable', code: 404 });
      res.writeHead(200, { 'Content-Type': 'application/pdf' }); res.end(REG.pdf[cle]); return;
    }
    return rep({ erreur: 'action', code: 400 });
  });
}


// v1.19 (F87) : faux espace ARCHIVES (jamais le vrai) : /faux-nas/fiche-archives.php, même protocole que
// fiche-archives.php v1 (morceaux de 256 Ko, reprise, SHA-256 de l'archive complète, marques « supprimée »).
// Modes : 'ok' | 'absent' (script pas installé : 404 comme le serveur web) | 'eteint' (connexion coupée).
// Avec VRAI_ARCHIVES=http://127.0.0.1:port, les demandes sont RELAYÉES au vrai fiche-archives.php lancé en local.
const FAUX_ARCHIVES = { mode: 'ok', requetes: [] };
let ARC = { archives: {}, supprimees: {}, envois: {} };
FAUX_ARCHIVES.remettre = () => { ARC = { archives: {}, supprimees: {}, envois: {} }; FAUX_ARCHIVES.requetes = []; FAUX_ARCHIVES.mode = 'ok'; };
FAUX_ARCHIVES.donnees = () => ARC;
function fauxArchives(req, res, url) {
  const morceaux = [];
  req.on('data', (c) => morceaux.push(c));
  req.on('end', () => {
    const corps = Buffer.concat(morceaux);
    const action = url.searchParams.get('action');
    FAUX_ARCHIVES.requetes.push({ action, taille: corps.length, url: url.search });
    if (FAUX_ARCHIVES.mode === 'eteint') { req.socket.destroy(); return; }
    if (FAUX_ARCHIVES.mode === 'absent') { res.writeHead(404, { 'Content-Type': 'text/html' }); res.end('<html>404 Not Found</html>'); return; }
    if (process.env.VRAI_ARCHIVES) {
      const h = { Origin: 'https://grisonb.github.io' };
      for (const k of ['x-carnet-cle', 'x-carnet-empreinte', 'content-type']) if (req.headers[k]) h[k] = req.headers[k];
      const p = http.request(process.env.VRAI_ARCHIVES + '/carnet-api/fiche-archives.php' + url.search, { method: req.method, headers: { ...h, 'Content-Length': corps.length } }, (r) => {
        res.writeHead(r.statusCode, { 'Content-Type': r.headers['content-type'] || 'application/octet-stream' });
        r.pipe(res);
      });
      p.on('error', () => req.socket.destroy());
      p.end(corps);
      return;
    }
    const rep = (o) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (url.searchParams.get('v') !== '2') { res.writeHead(401, { 'Content-Type': 'text/html' }); res.end('<html>401</html>'); return; }
    if (action === 'etat') return rep({ pret: true, version: 1, service: 'fiche-archives' });
    if (req.method !== 'POST') return rep({ erreur: 'methode', code: 405 });
    if (![FAUX_NAS.cle, FAUX_NAS.cle2 || FAUX_NAS.cle].includes(req.headers['x-carnet-cle'] || '')) return rep({ erreur: 'mot-de-passe', code: 401 });
    const json = () => { try { return JSON.parse(corps.toString('utf8')); } catch (_) { return null; } };
    const M = 262144;
    if (action === 'lister') return rep({ ok: true, version: 1, archives: Object.values(ARC.archives).map((a) => a.meta), supprimees: ARC.supprimees });
    if (action === 'envoi-debut') {
      const b = json();
      if (!b || !/^arch-[0-9a-f]{8,56}$/.test(b.id || '') || !/^[0-9a-f]{64}$/.test(b.sha || '') || !(b.taille > 0)) return rep({ erreur: 'envoi-invalide', code: 400 });
      const deja = ARC.archives[b.id];
      if (deja && deja.meta.sha === b.sha) return rep({ ok: true, deja: true, complet: true });
      if (deja && deja.meta.archiveLe > (b.meta.archiveLe || 0)) return rep({ ok: true, deja: true, complet: true, plusRecente: true });
      const cle = `${b.id}-${b.sha}`;
      const total = Math.ceil(b.taille / M);
      ARC.envois[cle] = ARC.envois[cle] || { meta: { ...b.meta, id: b.id, sha: b.sha, taille: b.taille, recuLe: 0 }, morceaux: {} };
      return rep({ ok: true, total, morceau: M, recus: Object.keys(ARC.envois[cle].morceaux).map(Number) });
    }
    if (action === 'envoi-morceau') {
      const id = url.searchParams.get('id'); const s = url.searchParams.get('sha'); const n = +url.searchParams.get('morceau');
      const e = ARC.envois[`${id}-${s}`];
      if (!e) return rep({ erreur: 'envoi-inconnu', code: 409 });
      if ((req.headers['x-carnet-empreinte'] || '') !== sha(corps)) return rep({ erreur: 'morceau-abime', code: 400 });
      e.morceaux[n] = corps;
      const total = Math.ceil(e.meta.taille / M);
      if (FAUX_ARCHIVES.couperApres && Object.keys(e.morceaux).length >= FAUX_ARCHIVES.couperApres) { FAUX_ARCHIVES.couperApres = 0; req.socket.destroy(); return; }
      if (Object.keys(e.morceaux).length < total) return rep({ ok: true, complet: false, recus: Object.keys(e.morceaux).length });
      const tout = Buffer.concat([...Array(total).keys()].map((i) => e.morceaux[i]));
      delete ARC.envois[`${id}-${s}`];
      if (sha(tout) !== s || !/^\{"format":"fiche-suivi-vol-mission"/.test(tout.slice(0, 40).toString())) return rep({ erreur: 'archive-abimee', code: 400 });
      ARC.archives[id] = { meta: { ...e.meta, recuLe: Date.now() }, octets: tout };
      delete ARC.supprimees[id];
      return rep({ ok: true, complet: true });
    }
    if (action === 'telecharger') {
      const a = ARC.archives[url.searchParams.get('id')];
      if (!a) return rep({ erreur: 'introuvable', code: 404 });
      const n = +url.searchParams.get('morceau');
      res.writeHead(200, { 'Content-Type': 'application/octet-stream' }); res.end(a.octets.slice(n * M, (n + 1) * M)); return;
    }
    if (action === 'supprimer') {
      const b = json();
      if (!b || !b.id) return rep({ erreur: 'id', code: 400 });
      const etait = !!ARC.archives[b.id];
      delete ARC.archives[b.id];
      ARC.supprimees[b.id] = Date.now();
      return rep({ ok: true, etait });
    }
    return rep({ erreur: 'action', code: 400 });
  });
}

function demarrerServeur(racine = RACINE, port = 0) {
  return new Promise((ok) => {
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://x');
      if (u.pathname === '/faux-nas/carnet.php') return fauxNas(req, res, u);
      if (u.pathname === '/faux-nas/fiche-sync.php') return fauxSync(req, res, u);
      if (u.pathname === '/faux-nas/fiche-archives.php') return fauxArchives(req, res, u);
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

module.exports = { webkit, chromium, demarrerServeur, rendrePdf, decouperPng, RACINE, FAUX_NAS, FAUX_SYNC, FAUX_ARCHIVES };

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
