// v1.60 (F178) : FAUX script Google des missions du Drive (jamais le vrai) : mêmes réponses, même chemin que Google : POST → 302 vers une
// AUTRE adresse → GET de la réponse ; demande préalable (OPTIONS) refusée. Tout est INVENTÉ : missions, fichiers, identifiants, clé.
// SCRIPT_DRIVE = chemin du vrai Code.gs (hors dépôt) : il est alors exécuté ici, avec de faux services Google sur les mêmes données.
const http = require('node:http'), fs = require('node:fs'), vm = require('node:vm'), crypto = require('node:crypto');
const DOSSIER = 'application/vnd.google-apps.folder', PDF = 'application/pdf', MAX = 15 * 1024 * 1024;
const RACINE_ID = 'dossier-fictif-racine', CLE = 'cle-drive-de-test-fictive';

async function demarrerDrive(elements) { // elements : [{ id, name, mimeType, parents, modifiedTime, octets, taille }]
  const d = { cle: CLE, elements, mode: 'ok', essais: 0, demandes: [], preflights: 0, attente: 0 };
  const trouver = (id) => d.elements.find((x) => x.id === id);
  const taille = (x) => x.taille || (x.octets ? x.octets.length : 0);
  const imite = (b) => { // imitation simple, sans le vrai script
    if (d.essais >= 5) return { ok: false, erreur: 'attente' };
    if (!b || b.cle !== d.cle) { d.essais++; return { ok: false, erreur: 'refus' }; }
    d.essais = 0;
    const dans = (id) => d.elements.filter((x) => (x.parents || []).includes(id)), pdfs = (id) => dans(id).filter((x) => x.mimeType === PDF);
    const mission = (id) => { const x = trouver(id); return x && x.mimeType === DOSSIER && (x.parents || []).includes(RACINE_ID); };
    if (b.action === 'missions') return { ok: true, missions: dans(RACINE_ID).filter((x) => x.mimeType === DOSSIER).map((x) => ({ id: x.id, nom: x.name, modifie: x.modifiedTime, pdf: pdfs(x.id).length })) };
    if (b.action === 'fichiers') return !mission(b.dossier) ? { ok: false, erreur: 'interdit' } : { ok: true, max: MAX, autres: dans(b.dossier).length - pdfs(b.dossier).length, fichiers: pdfs(b.dossier).map((x) => ({ id: x.id, nom: x.name, taille: taille(x), modifie: x.modifiedTime })) };
    if (b.action === 'pdf') { const x = trouver(b.fichier); return !x || !(x.parents || []).some(mission) ? { ok: false, erreur: 'interdit' } : { ok: true, taille: x.octets.length, contenu: Buffer.from(x.octets).toString('base64') }; }
    return { ok: false, erreur: 'demande' };
  };
  let vrai = null;
  if (process.env.SCRIPT_DRIVE) {
    const cache = new Map(), signes = (b) => [...b].map((v) => (v > 127 ? v - 256 : v));
    const sel = 'sel-fictif-de-test', props = { SEL: sel, EMPREINTE: crypto.createHash('sha256').update(`${sel}:${d.cle}`, 'utf8').digest('base64') }; d.props = props; d.cache = cache; d.journal = [];
    const vue = (x) => ({ id: x.id, name: x.name, mimeType: x.mimeType, parents: x.parents, modifiedTime: x.modifiedTime, size: String(taille(x)), trashed: false });
    const g = {
      console: { log: (t) => d.journal.push(t) },
      PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] || null, setProperties: (o) => { Object.assign(props, o); }, deleteProperty: (k) => { delete props[k]; } }) },
      CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) || null, put: (k, v) => cache.set(k, v), remove: (k) => cache.delete(k) }) },
      LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
      ContentService: { MimeType: { JSON: 1 }, createTextOutput: (t) => ({ t, setMimeType() { return this; } }) },
      Utilities: { DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' }, getUuid: () => crypto.randomUUID(), computeDigest: (a, t) => signes(crypto.createHash(a).update(t, 'utf8').digest()), base64Encode: (b) => Buffer.from(b).toString('base64') },
      Drive: { Files: {
        get: (id) => { const x = trouver(id); if (!x) throw new Error('404'); return vue(x); },
        list: ({ q }) => { // les seules formes de requête du script
          const nom = /name = '([^']+)'/.exec(q), parents = [...q.matchAll(/'([^']+)' in parents/g)].map((m) => m[1]);
          if (!/trashed = false/.test(q)) throw new Error('requête sans trashed');
          return { files: d.elements.filter((x) => (nom ? x.id === RACINE_ID && x.name === nom[1] : (x.parents || []).some((p) => parents.includes(p))) && (/mimeType != /.test(q) ? x.mimeType !== DOSSIER : x.mimeType === DOSSIER)).map(vue) };
        },
      } },
      DriveApp: { getFileById: (id) => ({ getBlob: () => ({ getBytes: () => signes(trouver(id).octets) }) }) },
    };
    vm.createContext(g); vm.runInContext(fs.readFileSync(process.env.SCRIPT_DRIVE, 'utf8'), g);
    const nom = vm.runInContext('NOM_DOSSIER', g); trouver(RACINE_ID).name = nom;
    vrai = (corps) => JSON.parse(g.doPost({ postData: { contents: corps } }).t); d.g = g;
  }
  const reponses = new Map(), cors = { 'access-control-allow-origin': '*' };
  const echo = http.createServer((q, r) => { const t = reponses.get(q.url); reponses.delete(q.url); r.writeHead(t && q.method === 'GET' ? 200 : 405, { 'content-type': 'application/json', ...cors }); r.end(t || ''); });
  await new Promise((k) => echo.listen(0, '127.0.0.1', k));
  const srv = http.createServer((q, r) => {
    if (q.method === 'OPTIONS') { d.preflights++; r.writeHead(405); r.end(); return; }
    let corps = '';
    q.on('data', (c) => { corps += c; });
    q.on('end', () => setTimeout(() => {
      let b = null; try { b = JSON.parse(corps); } catch (_) { /* rien */ }
      d.demandes.push({ action: b && b.action, id: b && (b.dossier || b.fichier), type: q.headers['content-type'], url: q.url, cookie: q.headers.cookie || '' });
      if (d.mode === 'coupe' || (d.mode === 'coupe-pdf' && b.action === 'pdf')) { q.socket.destroy(); return; }
      if (d.mode === 'html') { r.writeHead(200, { 'content-type': 'text/html', ...cors }); r.end('<html>erreur</html>'); return; }
      const u = `/echo/${crypto.randomUUID()}`; reponses.set(u, JSON.stringify(vrai ? vrai(corps) : imite(b)));
      r.writeHead(302, { location: `http://127.0.0.1:${echo.address().port}${u}`, ...cors }); r.end();
    }, d.attente));
  });
  await new Promise((k) => srv.listen(0, '127.0.0.1', k));
  d.origine = `http://127.0.0.1:${srv.address().port}`; d.url = `${d.origine}/macros/s/script-fictif-de-test/exec`;
  d.fin = () => { for (const s of [srv, echo]) { s.closeAllConnections(); s.close(); } };
  return d;
}
module.exports = { demarrerDrive, RACINE_ID, DOSSIER, PDF, CLE };
