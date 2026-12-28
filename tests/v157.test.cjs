// Test ciblé et COURT de la v1.57 : F166 (profil aéré) et F167 (date aérée), écran seulement ; F168 (POB centré sur l'encre, écran et PDF).
// Tout est INVENTÉ. ANCIEN_V156 = dossier de la v1.56 ; POB_DE : dossier à mesurer pour « pob » (la version courante par défaut).
// Lancement : outils/nodew.sh tests/v157.test.cjs [ipad,portrait,telephone,maj,pdf] (« pob » : remplacé par celui de v158)
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const { webkit, demarrerServeur, rendrePdf, RACINE } = require('./commun.cjs');
const { fauxLog } = require('./faux-log.cjs');
let ko = 0, vraiNas = 0;
const verif = (nom, o, a) => { const ok = JSON.stringify(o) === JSON.stringify(a); if (!ok) ko++; console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(o)}${ok ? '' : '  (attendu ' + JSON.stringify(a) + ')'}`); };
const SORTIES = path.join(RACINE, 'tests', 'sorties'), cap = (n) => path.join(SORTIES, `v157-${n}.png`);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const L = { format: 'fr', fl: 250, nm: 327, ete: '1h01m', etape: 1046, deg: 370, min: 1975, total: 2024, att: 878, alts: [{ code: 'RRRR', dist: 41, used: 205 }] };
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', png: 'image/png', jpg: 'image/jpeg', webmanifest: 'application/manifest+json', pdf: 'application/pdf', ttf: 'font/ttf', txt: 'text/plain' };
const SITE = 'https://grisonb.github.io', IPAD = { width: 1080, height: 786 }, TEL = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
// Fausse page Weight & Balance : mode 'ok' | 'muet' | 'sans-ferme-ok' | 'v2'
const fausse = (mode) => `<!doctype html><meta charset=utf-8><body style="margin:0;background:#cfe3cf;font:20px sans-serif"><button id=f>&lt; Fiche</button> FAUX W&B<script>
window.recus=[];const M='${mode}',dire=(type,p={},v=1)=>parent.postMessage({app:'wb',v,type,...p},location.origin);window.dire=dire;
addEventListener('message',e=>{const m=e.data;recus.push(m);if(M==='muet')return;if(M==='v2'){dire('nouveau',{},2);return}
if(m.type==='ouvrir')dire('pret',{version:'9.9'});if(m.type==='etapes')dire('recu',{fdm:m.fdm,nb:m.fiches.length});if(m.type==='demande-fermeture'&&M==='ok')dire('ferme-ok')});
document.getElementById('f').onclick=()=>dire('fermer');if(M==='ok'||M==='sans-ferme-ok')dire('pret',{version:'9.9'});</script>`;

(async () => {
  fs.mkdirSync(SORTIES, { recursive: true });
  const nav = await webkit.launch();
  const monter = async (etat = {}) => {
    const e = { fiche: RACINE, mode: 'ok', wb: null, coupe: false, demandes: [], ...etat };
    const s = http.createServer((q, r) => {
      if (e.coupe) { q.socket.destroy(); return; }
      let u = decodeURIComponent(q.url.split('?')[0]); if (u.endsWith('/')) u += 'index.html'; e.demandes.push(u);
      const wb = u.startsWith('/Centrage-Dash8/'), ext = u.split('.').pop(), rac = wb ? e.wb : e.fiche;
      const tete = { 'content-type': TYPES[ext] || 'application/octet-stream', 'cache-control': 'max-age=600' };
      if (wb && !e.wb) { r.writeHead(u.endsWith('.html') ? 200 : 404, tete); r.end(u.endsWith('.html') ? fausse(e.mode) : ''); return; }
      fs.readFile(path.join(rac, u.replace(/^\/[^/]+\//, '')), (er, b) => {
        if (er) { r.writeHead(404); r.end(); return; }
        if (e.change) b = Buffer.from(e.change(u, b)); r.writeHead(200, tete); r.end(/\/(wb|integre)\.js$/.test(u) ? b.toString().replaceAll(SITE, e.origine) : b);
      });
    });
    await new Promise((k) => s.listen(0, '127.0.0.1', k)); e.origine = `http://127.0.0.1:${s.address().port}`; e.url = `${e.origine}/Fiche-suivi-vol/`; e.fin = () => { s.closeAllConnections(); s.close(); }; return e;
  };
  const contexte = async (o = {}) => { const c = await nav.newContext({ viewport: IPAD, deviceScaleFactor: 2, acceptDownloads: true, serviceWorkers: 'block', ...o }); await c.route('https://**', (r) => { vraiNas++; r.abort(); }); return c; };
  const ouvrir = async (c, url, max = 20000) => { const p = await c.newPage(); p.setDefaultTimeout(9000); p.on('pageerror', (e) => { if (/access control checks/.test(e.message)) return; /* lecture coupée par le rechargement (WebKit) */ ko++; console.log('KO  erreur JS :', e.message); }); await p.goto(url, { timeout: max }); await p.waitForSelector('body[data-pret="1"]', { timeout: max }); return p; };
  // 5 fiches : trois de la FDM 012/2030, une de la 013/2030, une sans FDM
  const VOLS = [['PPPP', 'QQQQ', '0800', '0901', '012/2030'], ['QQQQ', 'RRRR', '1000', '1101', '012/2030'], ['RRRR', 'SSSS', '1200', '1301', '012/2030'], ['SSSS', 'PPPP', '1400', '1501', '013/2030'], ['PPPP', 'SSSS', '1600', '1701', '']];
  const garnir = async (p, n = 5) => {
    const logs = []; for (const [dep, arr, etd, etaZ] of VOLS.slice(0, n)) logs.push(await fauxLog(`${dep}${arr}.pdf`, { ...L, dep, arr, etd, etaZ }));
    await p.setInputFiles('#choix-fichiers', logs); await p.waitForFunction((k) => document.getElementById('indication').textContent.endsWith(`/ ${k}`), n);
    await p.evaluate(async (v) => { const s = await import('./js/stockage.js'); for (const f of await s.toutesLesFiches()) { const x = v.find((y) => y[0] === f.dep && y[1] === f.arr); if (x && x[4]) { f.fdm = x[4]; await s.enregistrerFiche(f); } } }, VOLS);
    await p.reload(); await p.waitForSelector('body[data-pret="1"]'); await pause(400); await p.evaluate(() => { const b = document.getElementById('bulle-message'); if (b) b.hidden = true; });
  };
  const etape = async (p, n) => { for (let k = 0; k < 9; k++) { const i = parseInt(await p.textContent('#indication'), 10); if (i === n) return; await p.click(i < n ? '#btn-suiv' : '#btn-prec'); await pause(80); } };

  const ind = (p) => p.textContent('#indication'), versRecap = async (p) => { for (let k = 0; k < 9 && await ind(p) !== 'Récapitulatif'; k++) await p.click('#btn-suiv'); await p.waitForSelector('#recap:not([hidden]) .recap-carte'); await pause(400); };
  // heures bloc fictives : étape 1 de jour, 2 de nuit, 3 sans heures
  const TERRAINS = '#Z Europe/Paris\nPPPP 45000 3000 0\nQQQQ 44000 -1000 0\nRRRR 44500 1000 0\nSSSS 45500 2000 0\n';
  const heures = async (p) => { await p.evaluate(async () => { const s = await import('./js/stockage.js'); for (const f of await s.toutesLesFiches()) { if (f.dep === 'PPPP') { f.blocDep = '0800'; f.blocArr = '0900'; } if (f.dep === 'QQQQ') { f.blocDep = '2100'; f.blocArr = '2200'; } await s.enregistrerFiche(f); } }); await p.reload(); await p.waitForSelector('body[data-pret="1"]'); await pause(400); };
  const pret = async (url, o = {}) => { const c = await contexte(o); await c.route('**/ressources/terrains.txt', (r) => r.fulfill({ status: 200, contentType: 'text/plain', body: TERRAINS })); const p = await ouvrir(c, url); p.tactile = !!o.hasTouch; await garnir(p, 3); await heures(p); return p; };

  // écart entre deux captures : [points différents, plus grand écart de couleur sur 255, zone]
  const ecart = async (a, b) => { const c = await nav.newContext(), p = await c.newPage(); const r = await p.evaluate(async (l) => { const [x, y] = await Promise.all(l.map(async (s) => { const i = new Image(); i.src = `data:image/png;base64,${s}`; await i.decode(); const k = document.createElement('canvas'); k.width = i.width; k.height = i.height; const g = k.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); }));
    if (x.width !== y.width || x.height !== y.height) return ['tailles', x.width, x.height, y.width, y.height]; let n = 0, m = 0, z = [1e9, 1e9, 0, 0]; for (let i = 0; i < x.data.length; i += 4) { const d = Math.max(...[0, 1, 2].map((k) => Math.abs(x.data[i + k] - y.data[i + k]))); if (d) { n++; m = Math.max(m, d); const X = (i / 4) % x.width, Y = Math.floor(i / 4 / x.width); z = [Math.min(z[0], X), Math.min(z[1], Y), Math.max(z[2], X), Math.max(z[3], Y)]; } } return [n, m, z]; }, [a, b].map((x) => x.toString('base64'))); await c.close(); return r; };

  const cacher = (p, v) => p.evaluate((h) => { Object.defineProperty(document, 'visibilityState', { value: h ? 'hidden' : 'visible', configurable: true }); Object.defineProperty(document, 'hidden', { value: h, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, v);
  const revenir = async (p) => { await cacher(p, true); await pause(150); await cacher(p, false); };
  const note = async (p) => { await p.evaluate(() => { document.getElementById('scene').scrollTop = 400; }); await pause(300); await p.mouse.move(400, 620); await p.mouse.down(); await pause(900); await p.mouse.up(); await p.waitForSelector('body.ecriture-note'); await pause(200); };
  // fausse nouvelle version : copie du dossier servi, seul le numéro change ; manque : fichier absent
  const TEMP = path.join(SORTIES, `v157-versions-${process.pid}`), FICHIERS = [...fs.readFileSync(path.join(RACINE, 'sw.js'), 'utf8').match(/const FICHIERS = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((f) => f !== './');
  const VERSION = /'([\d.]+)'/.exec(fs.readFileSync(path.join(RACINE, 'js/version.js'), 'utf8'))[1];
  const publier = (v, manque = '') => { const d = path.join(TEMP, `${v}${manque && '-incomplet'}`); for (const f of [...FICHIERS, 'sw.js']) { if (f === manque) continue; const c = path.join(d, f); fs.mkdirSync(path.dirname(c), { recursive: true }); let b = fs.readFileSync(path.join(RACINE, f)); if (f === 'sw.js' || f === 'js/version.js') b = b.toString().replaceAll(`'${VERSION}'`, `'${v}'`); fs.writeFileSync(c, b); } return d; };
  const vu = (p) => p.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return { version: document.getElementById('version').textContent, temoin: window.temoin || 0, attend: !!r.waiting, bouton: !document.getElementById('maj-prete').hidden, ou: document.getElementById('indication').textContent }; });
  const attendre = async (f, max = 12000) => { for (const fin = Date.now() + max; Date.now() < fin;) { try { if (await f()) return true; } catch (_) { /* page en rechargement */ } await pause(150); } return false; };
  const prepare = async (e, n = 3) => { const c = await contexte({ serviceWorkers: 'allow' }), p = await ouvrir(c, e.url); await attendre(() => p.evaluate(() => !!navigator.serviceWorker.controller)); await garnir(p, n); await p.evaluate(() => { window.temoin = 1; }); return p; };
  const charge = (p, v) => attendre(async () => { const x = await vu(p); return x.version === `v${v}` && !x.temoin && await p.evaluate(() => document.body.dataset.pret === '1'); });

  // écart (px de l'image) entre le centre de l'encre du nombre et celui de l'ovale rouge, dans une image : [dx, dy]
  const mesurerPob = async (q, png, zone) => q.evaluate(async ([src, z]) => {
    const i = new Image(); i.src = `data:image/png;base64,${src}`; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0);
    const [X, Y, W, H] = z ? z.map(Math.round) : [0, 0, i.width, i.height], d = g.getImageData(X, Y, W, H).data, rouge = (x, y) => { const k = (y * W + x) * 4; return d[k] > 150 ? Math.max(0, 1 - d[k + 1] / 255) : 0; };
    // bords à moins d'un pixel près : la couverture de la dernière rangée compte
    const boite = (dans) => { const col = new Float64Array(W), lig = new Float64Array(H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (dans(x, y)) { const v = rouge(x, y); if (v > 0.06) { col[x] = Math.max(col[x], v); lig[y] = Math.max(lig[y], v); } } const b = (t) => { let a = 0; while (a < t.length && !t[a]) a++; let z = t.length - 1; while (z > 0 && !t[z]) z--; return [a + 1 - Math.min(1, t[a]), z + Math.min(1, t[z])]; }; return [b(col), b(lig)]; };
    const [ox, oy] = boite(() => true), cx = (ox[0] + ox[1]) / 2, cy = (oy[0] + oy[1]) / 2, rx = (ox[1] - ox[0]) / 2, ry = (oy[1] - oy[0]) / 2;
    const [nx, ny] = boite((x, y) => ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 < 0.8); return [(nx[0] + nx[1]) / 2 - cx, (ny[0] + ny[1]) / 2 - cy].map((v) => +v.toFixed(2));
  }, [png.toString('base64'), zone]);
  const etapeN = async (p, n) => { for (let k = 0; k < 20; k++) { const i = parseInt(await p.textContent('#indication'), 10); if (i === n) return; await p.click(i < n ? '#btn-suiv' : '#btn-prec'); await pause(60); } };
  const NOMBRES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 22, 47];

  const ecran = async (nom, o) => {
      const e = await monter(), va = await monter({ fiche: path.normalize(process.env.ANCIEN_V156) });
      const garnirOvales = (p, o) => p.evaluate(async (x) => { const s = await import('./js/stockage.js'); for (const f of await s.toutesLesFiches()) if (!f.type) { Object.assign(f, x); await s.enregistrerFiche(f); } }, o).then(() => p.reload()).then(() => p.waitForSelector('body[data-pret="1"]')).then(() => p.waitForSelector('#fiche[data-net]')).then(() => pause(500));
      const deux = { altHautCode: 'RRRR', altHautDist: '41', altHautFuel: '205', altCode: 'SSSS', altDist: '88', altFuel: '390' };
      // contours : points des ovales, du trait, des avions et boîtes des textes : rien ne se touche
      const chocs = (p) => p.evaluate(async () => {
        const { CASES } = await import('./js/fiche.js'), svg = document.getElementById('fiche'), inv = svg.getScreenCTM().inverse(), pts = [], out = new Set();
        const suivre = (e, nom, marge) => { const M = inv.multiply(e.getScreenCTM()), l = e.getTotalLength(), pas = nom === 'avion' ? l / 60 : 1; for (let i = 0; i <= l; i += pas) { const q = e.getPointAtLength(i).matrixTransform(M); pts.push([nom, q.x, q.y, marge]); } };
        suivre(document.querySelector('.profil-trait'), 'trait', 1.5); document.querySelectorAll('.profil-avion').forEach((g) => [...g.children].forEach((x) => x.getTotalLength && suivre(x, 'avion', 0)));
        const ov = [...document.querySelectorAll('#calque-ovales .ovale')]; ov.forEach((o) => suivre(o, o.dataset.cle, 0.8));
        const forme = (o) => ['cx', 'cy', 'rx', 'ry'].map((a) => +o.getAttribute(a));
        for (const [nom, x, y, m] of pts) for (const o of ov) { const k = o.dataset.cle, [cx, cy, rx, ry] = forme(o); if (k !== nom && ((x - cx) / (rx + m + 0.8)) ** 2 + ((y - cy) / (ry + m + 0.8)) ** 2 < 1) out.add(`${nom}/${k}`); }
        const pob = [726.48, 302.62, 71.2, 62]; for (const [nom, x, y] of pts) { if (((x - pob[0]) / pob[2]) ** 2 + ((y - pob[1]) / pob[3]) ** 2 < 1) out.add(`${nom}/POB`); if (/trait|avion/.test(nom)) { for (const t of document.querySelectorAll('#calque-textes text')) { const b = t.getBBox(); if (x > b.x && x < b.x + b.width && y > b.y && y < b.y + b.height) out.add(`${nom}/${t.dataset.cle}`); } for (const [k, { cadre: [a, b, c, d] }] of Object.entries(CASES)) if (x > a && x < c && y > b && y < d) out.add(`${nom}/${k}`); if (y < 252) out.add(`${nom}/ligne ALT`); } }
        // textes et lettres : dans leur ovale, sans se toucher ni toucher ALT, cases…
        const boite = (t) => { const b = t.getBoundingClientRect(), a = new DOMPoint(b.x, b.y).matrixTransform(inv), z = new DOMPoint(b.right, b.bottom).matrixTransform(inv); return [a.x, a.y, z.x, z.y]; };
        const { encre } = await import('./js/polices.js'), S = 595.32 / 827;
        const B = [...document.querySelectorAll('#calque-textes text')].map((t) => { const pol = /Black/.test(t.getAttribute('font-family')) ? null : 'hb', b = boite(t); if (pol && /^(fl|nm)$/.test(t.dataset.cle)) { const i = encre(t.textContent, 'hb', 24), x = +t.getAttribute('x'), y = +t.getAttribute('y'); return [t.dataset.cle, x + i.x0 / S, y - i.y1 / S, x + i.x1 / S, y - i.y0 / S]; } return [t.dataset.cle, ...b]; });
        const M = [...document.querySelectorAll('.mot-ovale')].map((g) => [`mot-${g.dataset.cle}`, ...boite(g)]);
        for (const k of ['fl', 'nm']) { const [cx, cy, rx, ry] = forme(ov.find((o) => o.dataset.cle === k)), a = B.find((b) => b[0] === k), m = M.find((b) => b[0] === `mot-${k}`); for (const b of [a, m]) if (b) for (const [x, y] of [[b[1], b[2]], [b[3], b[2]], [b[1], b[4]], [b[3], b[4]]]) if (((x - cx) / (rx - 1)) ** 2 + ((y - cy) / (ry - 1)) ** 2 > 1) out.add(`${b[0]} sort de l’ovale`); if (a && a[1] < m[3] && a[3] > m[1]) out.add(`${k} sur ses lettres`); }
        for (const b of B) if (/^alt/.test(b[0])) for (const o of ov) { const [, cy, , ry] = forme(o); if (o.dataset.cle !== b[0] && b[4] > cy - ry && b[2] < cy + ry) out.add(`${b[0]}/${o.dataset.cle}`); }
        for (const [k, c] of Object.entries(CASES)) for (const n of ['fl', 'nm']) { const [cx, cy, rx, ry] = forme(ov.find((o) => o.dataset.cle === n)); if (c.cadre[0] < cx + rx && c.cadre[2] > cx - rx && c.cadre[1] < cy + ry && c.cadre[3] > cy - ry) out.add(`${k}/${n}`); }
        return [pts.length > 1000, [...out]];
      });
      {
        const c = await contexte(o), p = await ouvrir(c, e.url); await garnir(p, 1); await garnirOvales(p, { ...deux, fl: '230', nm: '307' }); await p.screenshot({ path: cap(nom) });
        // avant / après, même fiche
        const q = await ouvrir(await contexte(o), va.url); await garnir(q, 1); await garnirOvales(q, { ...deux, fl: '230', nm: '307' }); await q.screenshot({ path: cap(`avant-${nom}`) }); await q.context().close();
        const date = await p.evaluate(async () => { const { CASES, textesFiche } = await import('./js/fiche.js'), t = document.querySelector('#calque-textes [data-cle="date"]'), c = CASES.date.cadre, p = (i) => t.getStartPositionOfChar(i).x, f = (i) => t.getEndPositionOfChar(i).x; const chiffre = f(0) - p(0); return { texte: t.textContent, ecarts: [2, 3, 5, 6].map((i) => +((p(i) - f(i - 1)) / chiffre).toFixed(2)), taille: +t.getAttribute('font-size') > 27.7, dedans: p(0) > c[0] + 45 && f(9) < c[2] - 8 }; });
        verif(`${nom} : date : un quart de chiffre autour des « / », même taille, dans sa case`, date, { texte: '11/03/2030', ecarts: [0.25, 0.25, 0.25, 0.25], taille: true, dedans: true });
        verif(`${nom} : trait : départ et arrivée inchangés, palier remonté ; 3 avions posés dessus`, await p.evaluate(() => { const t = document.querySelector('.profil-trait'), L3 = t.getTotalLength(), a = t.getPointAtLength(0), z = t.getPointAtLength(L3), m = t.getPointAtLength(L3 / 2); let ok = true; for (const g of document.querySelectorAll('.profil-avion')) { const v = g.transform.baseVal.consolidate().matrix; let d = 1e9; for (let i = 0; i < L3; i += 0.5) { const q2 = t.getPointAtLength(i); d = Math.min(d, Math.hypot(q2.x - v.e, q2.y - v.f)); } ok = ok && d < 0.6; } return [a.x, a.y, z.x, z.y].map((v) => +v.toFixed(1)).concat(+m.y.toFixed(1), ok); }), [152, 416, 649.1, 412.5, 284.2, true]);
        verif(`${nom} : rien ne se chevauche (FL 230, 307 Nm)`, await chocs(p), [true, []]);
        // toucher : au centre de l'ovale, la bonne case s'ouvre ; l'ancienne place de FL n'ouvre plus rien
        const la = async (x, y) => { const q = await p.evaluate(([a, b]) => { const r = new DOMPoint(a, b).matrixTransform(document.getElementById('fiche').getScreenCTM()); return [r.x, r.y]; }, [x, y]); return p.evaluate(([a, b]) => (document.elementFromPoint(a, b).dataset.cle || ''), q); };
        verif(`${nom} : zones de toucher sur les ovales`, [await la(325, 313), await la(262, 313), await la(473, 313), await la(535, 313), await la(399, 384), await la(325, 350)], ['fl', 'fl', 'nm', 'nm', 'tempsVol', '']);
        await garnirOvales(p, { ...deux, fl: '250', nm: '1234', refuelling: true }); await p.screenshot({ path: cap(`${nom}-4chiffres`) });
        verif(`${nom} : ALT 1 et ALT 2, distance à 4 chiffres : rien ne se chevauche`, await chocs(p), [true, []]);
        if (nom === 'ipad') {
          await garnirOvales(p, { fl: '', nm: '' }); verif('FL et distance vides : orange sur les nouveaux ovales', await p.$$eval('.manquant', (l) => l.filter((x) => /^(fl|nm)$/.test(x.dataset.cle)).map((x) => [x.dataset.cle, +x.getAttribute('y')])), [['fl', 289], ['nm', 289]]); await p.screenshot({ path: cap('vides') });
          await garnirOvales(p, { fl: '230', nm: '307', refuelling: false }); await p.evaluate(async () => (await import('./js/zoom-fiche.js')).zoomer(2.2, 480, 420)); await pause(1500); await p.screenshot({ path: cap('zoom') });
          await p.reload(); await p.waitForSelector('body[data-pret="1"]'); await p.emulateMedia({ colorScheme: 'dark' }); await pause(1500); await p.screenshot({ path: cap('sombre') });
        }
        await c.close();
      } e.fin(); va.fin();
  };
  const saisirPax = async (p, v) => { await p.click('#calque-zones [data-cle="pax"]'); await p.fill('#saisie-valeur', v); await p.click('#saisie-valider'); await pause(300); };
  const PARTIES = {
    async ipad() { await ecran('ipad', {}); }, async portrait() { await ecran('portrait', { viewport: { width: 810, height: 1056 } }); }, async telephone() { await ecran('telephone', TEL); },
    // les 14 nombres dans 14 étapes d'une même mission ; écart centre de l'encre / centre du rond, en px (écran) et en px à 100 % (PDF)
    async pob() {
      const e = await monter({ fiche: path.normalize(process.env.POB_DE || RACINE), change: (u, b) => (u.endsWith('js/fiche.js') ? b.toString().replace('String(b + n + 2)', 'String(b + n)') : b) }), m = await (await nav.newContext()).newPage(), r = Object.fromEntries(NOMBRES.map((n) => [n, {}]));
      const zone = (n) => { const x = 649, y = 233, l = 154, h = 139; return [x, y, l, h].map((v) => v * n); };
      await Promise.all([['ipad', { deviceScaleFactor: 3 }], ['telephone', TEL]].map(async ([nom, o]) => {
        const p = await ouvrir(await contexte(o), e.url); await garnir(p, 1);
        await p.evaluate(async (l) => { const s = await import('./js/stockage.js'), f = (await s.toutesLesFiches()).find((x) => !x.type); for (const [i, v] of l.entries()) await s.enregistrerFiche({ ...f, id: i ? `essai-${i}` : f.id, etd: `${String(6 + i).padStart(2, '0')}00`, valeursLog: { ...f.valeursLog, etd: `${String(6 + i).padStart(2, '0')}00` }, etape: String(i + 1), etapeManuelle: false, paxBase: 0, pax: String(v) }); }, NOMBRES);
        await p.reload(); await p.waitForSelector('body[data-pret="1"]'); await p.waitForSelector('#fiche[data-net]'); await pause(300); await p.addStyleTag({ content: '.bulle-message, .toast { display: none !important; }' }); await etapeN(p, 1);
        for (const [i, n] of NOMBRES.entries()) {
          if (i) await p.click('#btn-suiv'); await p.waitForFunction((k) => document.getElementById('indication').textContent.startsWith(`${k} /`), i + 1); await p.waitForFunction(() => { const r = document.getElementById('fiche').getBoundingClientRect(), v = `${r.x} ${r.y}`, ok = r.x >= 0 && r.x < innerWidth / 3 && window.vue === v && !document.querySelector('.page-sortante'); window.vue = v; return ok; }, null, { polling: 120 }); await pause(60);
          const z = await p.evaluate(([x, y, l, h]) => { const M = document.getElementById('fiche').getScreenCTM(), a = new DOMPoint(x, y).matrixTransform(M), b = new DOMPoint(x + l, y + h).matrixTransform(M); return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y }; }, zone(1));
          r[n].lu = await p.getAttribute('#calque-textes [data-cle="pob"]', 'aria-label'); const png = await p.screenshot({ clip: z }); if (/^[147]$|47/.test(n)) fs.writeFileSync(cap(`pob-${process.env.POB_DE ? 'avant' : 'apres'}-${nom}-${n}`), png); r[n][nom] = (await mesurerPob(m, png)).map((v) => +(v / 3).toFixed(2));
        }
        if (nom !== 'ipad') return;
        const octets = Buffer.from(await p.evaluate(async () => { const { genererPdf } = await import('./js/impression.js'), s = await import('./js/stockage.js'), lire = async (u) => new Uint8Array(await (await fetch(u)).arrayBuffer()); const f = (await s.toutesLesFiches()).filter((x) => !x.type).sort((a, b) => +a.pax - +b.pax); const o = await genererPdf({ PDFLib: window.PDFLib, fontkit: window.fontkit, modele: await lire('modele/modele.pdf'), fiches: f, lireOctets: lire }); let t = ''; for (const c of o) t += String.fromCharCode(c); return btoa(t); }), 'base64');
        const s = await demarrerServeur(), ECH = 6; for (let k = 0; k < NOMBRES.length; k += 2) { const f = cap('pob-pdf'); await rendrePdf(nav, `http://127.0.0.1:${s.address().port}/`, octets, f, k / 2 + 1, ECH); const png = fs.readFileSync(f), L2 = png.readUInt32BE(16), u = L2 / 2 / 827; for (const q of [0, 1]) { const [x, y, l, h] = zone(u); r[NOMBRES[k + q]].pdf = (await mesurerPob(m, png, [x + q * (L2 / 2), y, l, h])).map((v) => +(v / ECH).toFixed(2)); } }
      }));
      for (const n of NOMBRES) console.log(`     POB ${String(n).padStart(2)} : écran iPad ${JSON.stringify(r[n].ipad)}, téléphone ${JSON.stringify(r[n].telephone)}, PDF ${JSON.stringify(r[n].pdf)} px`);
      const max = (k) => Math.max(...NOMBRES.flatMap((n) => r[n][k].map(Math.abs))); verif('Nombres lus', NOMBRES.map((n) => +r[n].lu), NOMBRES); verif('POB centré à 0,5 px près : iPad, téléphone, PDF', ['ipad', 'telephone', 'pdf'].map((k) => max(k) <= 0.5), [true, true, true]); e.fin();
    },
    // F162 pour de vrai : l'appli ouverte en v1.56 passe en v1.57 sans être fermée, puis sans réseau
    async maj() {
      const e = await monter({ fiche: path.normalize(process.env.ANCIEN_V156) }), p = await prepare(e); await etape(p, 2); const avant = await vu(p); e.fiche = RACINE;
      await revenir(p); verif('v1.56 ouverte : v1.57 téléchargée en fond, page non rechargée', [avant.version, await attendre(async () => (await vu(p)).attend), (await vu(p)).temoin], ['v1.56', true, 1]);
      await pause(500); await revenir(p); verif('Retour suivant : v1.57, même étape', [await charge(p, VERSION), await ind(p)], [true, '2 / 3']); await pause(500);
      verif('Cache complet, ancien retiré', await p.evaluate(async () => { const l = (await caches.keys()).filter((x) => /fiche/.test(x)); return [l, (await (await caches.open(l[0])).keys()).length]; }), [[`fiche-suivi-vol-v${VERSION}`], FICHIERS.length + 1]);
      e.coupe = true; await p.reload(); await p.waitForSelector('body[data-pret="1"]'); await etape(p, 2); await saisirPax(p, '2'); verif('SANS RÉSEAU : v1.57, fiches gardées, POB affiché', [(await vu(p)).version, await ind(p), await p.getAttribute('#calque-textes [data-cle="pob"]', 'aria-label')], [`v${VERSION}`, '2 / 3', '6']); e.fin();
    },
    // sans PAX : PDF identique à la v1.56 au pixel près ; avec PAX : seul l'intérieur du rond POB change
    async pdf() {
      const s = await demarrerServeur(), im = await Promise.all([['neuf', RACINE], ['v156', path.normalize(process.env.ANCIEN_V156)]].map(async ([n, d]) => { const e = await monter({ fiche: d }), p = await pret(e.url), r = []; for (const pax of ['', '2']) { if (pax) { await etape(p, 1); await saisirPax(p, pax); } await p.click('#btn-menu'); await p.click('#btn-pdf'); await p.waitForSelector('#dlg-pdf:not([hidden])'); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#pdf-telecharger')]); const f = path.join(SORTIES, `v157-${n}${pax}.pdf`); await dl.saveAs(f); await rendrePdf(nav, `http://127.0.0.1:${s.address().port}/`, fs.readFileSync(f), cap(`pdf-${n}${pax}`), 1, 3); r.push(fs.readFileSync(cap(`pdf-${n}${pax}`))); await p.evaluate(() => { document.getElementById('dlg-pdf').hidden = true; }); } e.fin(); return r; }));
      verif('PDF sans PAX identique à la v1.56 (tous les pixels)', im[0][0].equals(im[1][0]), true);
      const [n, , z] = await ecart(im[0][1], im[1][1]), u = im[0][1].readUInt32BE(16) / 2 / 827; verif('PDF avec POB 6 : seuls des points dans le rond POB changent', [n > 0, z[0] > 657 * u && z[2] < 796 * u && z[1] > 243 * u && z[3] < 363 * u], [true, true]);
    },
  };
  for (const n of (process.argv[2] || 'ipad,portrait,telephone,maj,pdf').split(',')) { try { await PARTIES[n](); } catch (x) { ko++; console.log(`KO  ${n} :`, x.message.slice(0, 500)); } }
  verif('Aucun appel extérieur (vrai NAS compris)', vraiNas, 0); console.log(ko ? `${ko} KO` : 'TOUT OK'); fs.rmSync(TEMP, { recursive: true, force: true }); await nav.close(); process.exit(ko ? 1 : 0);
})();
