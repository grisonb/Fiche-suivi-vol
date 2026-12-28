// Test ciblé et COURT de la v1.55 : F158 (nom « W&B … .pdf » gardé tel quel partout), F159 (étape choisie dans Weight & Balance affichée au
// retour), F160 (Récapitulatif : numéro et trajet ouvrent l'étape), F161 (carte grise : saisie dans le logiciel compagnie). Tout est INVENTÉ,
// faux NAS seulement. ANCIEN_V154 = dossier de la v1.54. Lancement : outils/nodew.sh tests/v155.test.cjs [wb,recap,pdf,nas,horsligne,vrai]
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const { webkit, demarrerServeur, rendrePdf, RACINE, FAUX_NAS, FAUX_SYNC } = require('./commun.cjs');
const PDFLib = require('pdf-lib'), { fabriquerWb } = require('./faux-wb.cjs');
const { fauxLog } = require('./faux-log.cjs');
let ko = 0, vraiNas = 0;
const verif = (nom, o, a) => { const ok = JSON.stringify(o) === JSON.stringify(a); if (!ok) ko++; console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(o)}${ok ? '' : '  (attendu ' + JSON.stringify(a) + ')'}`); };
const SORTIES = path.join(RACINE, 'tests', 'sorties'), cap = (n) => path.join(SORTIES, `v155-${n}.png`);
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
        r.writeHead(200, tete); r.end(/\/(wb|integre)\.js$/.test(u) ? b.toString().replaceAll(SITE, e.origine) : b);
      });
    });
    await new Promise((k) => s.listen(0, '127.0.0.1', k)); e.origine = `http://127.0.0.1:${s.address().port}`; e.url = `${e.origine}/Fiche-suivi-vol/`; e.fin = () => { s.closeAllConnections(); s.close(); }; return e;
  };
  const contexte = async (o = {}) => { const c = await nav.newContext({ viewport: IPAD, deviceScaleFactor: 2, acceptDownloads: true, serviceWorkers: 'block', ...o }); await c.route('https://**', (r) => { vraiNas++; r.abort(); }); return c; };
  const ouvrir = async (c, url, max = 20000) => { const p = await c.newPage(); p.setDefaultTimeout(9000); p.on('pageerror', (e) => { ko++; console.log('KO  erreur JS :', e.message); }); await p.goto(url, { timeout: max }); await p.waitForSelector('body[data-pret="1"]', { timeout: max }); return p; };
  // 5 fiches : trois de la FDM 012/2030, une de la 013/2030, une sans FDM
  const VOLS = [['PPPP', 'QQQQ', '0800', '0901', '012/2030'], ['QQQQ', 'RRRR', '1000', '1101', '012/2030'], ['RRRR', 'SSSS', '1200', '1301', '012/2030'], ['SSSS', 'PPPP', '1400', '1501', '013/2030'], ['PPPP', 'SSSS', '1600', '1701', '']];
  const garnir = async (p, n = 5) => {
    const logs = []; for (const [dep, arr, etd, etaZ] of VOLS.slice(0, n)) logs.push(await fauxLog(`${dep}${arr}.pdf`, { ...L, dep, arr, etd, etaZ }));
    await p.setInputFiles('#choix-fichiers', logs); await p.waitForFunction((k) => document.getElementById('indication').textContent.endsWith(`/ ${k}`), n);
    await p.evaluate(async (v) => { const s = await import('./js/stockage.js'); for (const f of await s.toutesLesFiches()) { const x = v.find((y) => y[0] === f.dep && y[1] === f.arr); if (x && x[4]) { f.fdm = x[4]; await s.enregistrerFiche(f); } } }, VOLS);
    await p.reload(); await p.waitForSelector('body[data-pret="1"]'); await pause(400); await p.evaluate(() => { const b = document.getElementById('bulle-message'); if (b) b.hidden = true; });
  };
  const etape = async (p, n) => { for (let k = 0; k < 9; k++) { const i = parseInt(await p.textContent('#indication'), 10); if (i === n) return; await p.click(i < n ? '#btn-suiv' : '#btn-prec'); await pause(80); } };
  const cadre = async (p) => (await p.waitForSelector('#cadre-wb', { state: 'attached' })).contentFrame();
  const recu = (p) => p.waitForFunction(() => document.getElementById('panneau-wb').dataset.recu);
  const cache = (p) => p.locator('#panneau-wb').isHidden(), voile = (p) => p.evaluate(() => (document.getElementById('wb-voile').hidden ? '' : document.getElementById('wb-voile-texte').textContent));
  const garde = (p) => p.waitForSelector('html[data-retour-garde="1"]', { state: 'attached' }); // touche retour prise par la Fiche (30 ms)
  const ferme = (p) => p.waitForSelector('#panneau-wb', { state: 'hidden' });

  const ind = (p) => p.textContent('#indication'), versRecap = async (p) => { for (let k = 0; k < 9 && await ind(p) !== 'Récapitulatif'; k++) await p.click('#btn-suiv'); await p.waitForSelector('#recap:not([hidden]) .recap-carte'); await pause(400); };
  const marques = (p) => p.$$eval('.recap-carte', (c) => c.map((x) => +x.classList.contains('saisie-compagnie')));
  const enBase = (p) => p.evaluate(async () => (await (await import('./js/stockage.js')).toutesLesFiches()).filter((f) => !f.type).sort((a, b) => a.etd < b.etd ? -1 : 1).map((f) => f.saisieCompagnie));
  // toucher le blanc de la carte : premier point qui n'est ni numéro ni bulle, cherché depuis la droite
  const blanc = async (p, i) => { const c = p.locator('.recap-carte').nth(i); await c.scrollIntoViewIfNeeded(); const q = await c.evaluate((x) => { const r = x.getBoundingClientRect(); for (let X = r.right - 70; X > r.left; X -= 5) for (let Y = r.bottom - 14; Y > r.top + 8; Y -= 6) if (document.elementFromPoint(X, Y) === x || (document.elementFromPoint(X, Y) || {}).parentElement === x && !document.elementFromPoint(X, Y).closest('.recap-num, .recap-bulle')) return [X, Y]; return null; }); await (p.tactile ? p.touchscreen.tap(...q) : p.mouse.click(...q)); await pause(250); };
  // heures bloc fictives : étape 1 de jour, 2 de nuit, 3 sans heures
  const TERRAINS = '#Z Europe/Paris\nPPPP 45000 3000 0\nQQQQ 44000 -1000 0\nRRRR 44500 1000 0\nSSSS 45500 2000 0\n';
  const heures = async (p) => { await p.evaluate(async () => { const s = await import('./js/stockage.js'); for (const f of await s.toutesLesFiches()) { if (f.dep === 'PPPP') { f.blocDep = '0800'; f.blocArr = '0900'; } if (f.dep === 'QQQQ') { f.blocDep = '2100'; f.blocArr = '2200'; } await s.enregistrerFiche(f); } }); await p.reload(); await p.waitForSelector('body[data-pret="1"]'); await pause(400); };
  const pret = async (url, o = {}) => { const c = await contexte(o); await c.route('**/ressources/terrains.txt', (r) => r.fulfill({ status: 200, contentType: 'text/plain', body: TERRAINS })); const p = await ouvrir(c, url); p.tactile = !!o.hasTouch; await garnir(p, 3); await heures(p); return p; };

  // écart entre deux captures : [points différents, plus grand écart de couleur sur 255, zone]
  const ecart = async (a, b) => { const c = await nav.newContext(), p = await c.newPage(); const r = await p.evaluate(async (l) => { const [x, y] = await Promise.all(l.map(async (s) => { const i = new Image(); i.src = `data:image/png;base64,${s}`; await i.decode(); const k = document.createElement('canvas'); k.width = i.width; k.height = i.height; const g = k.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); }));
    if (x.width !== y.width || x.height !== y.height) return ['tailles', x.width, x.height, y.width, y.height]; let n = 0, m = 0, z = [1e9, 1e9, 0, 0]; for (let i = 0; i < x.data.length; i += 4) { const d = Math.max(...[0, 1, 2].map((k) => Math.abs(x.data[i + k] - y.data[i + k]))); if (d) { n++; m = Math.max(m, d); const X = (i / 4) % x.width, Y = Math.floor(i / 4 / x.width); z = [Math.min(z[0], X), Math.min(z[1], Y), Math.max(z[2], X), Math.max(z[3], Y)]; } } return [n, m, z]; }, [a, b].map((x) => x.toString('base64'))); await c.close(); return r; };

  const PARTIES = {
    async wb() {
      const e = await monter(), p = await ouvrir(await contexte(), e.url); await garnir(p); await etape(p, 1); await p.click('#btn-centrage'); await recu(p); const w = await cadre(p);
      const ids = await w.evaluate(() => window.recus.find((x) => x.type === 'etapes').fiches.map((f) => f.id)), dire = (t, x) => w.evaluate(([a, b]) => window.dire(a, b), [t, x]);
      const rouvrir = async () => { const n = await w.evaluate(() => window.recus.length); await p.click('#btn-centrage'); await w.waitForFunction((k) => window.recus.length >= k + 2, n); await pause(100); };
      await dire('etape', { id: ids[1] }); await dire('etape', { id: ids[2] }); await pause(200); const pendant = await ind(p); await dire('fermer', { id: ids[2] }); await ferme(p); verif('etape puis fermer : rien ne bouge pendant, étape 3 au retour', [pendant, await ind(p), await p.locator('#page').isVisible()], ['1 / 5', '3 / 5', true]);
      await rouvrir(); verif('Réouverture : Weight & Balance reçoit l’étape affichée', await w.evaluate(() => window.recus.filter((x) => x.type === 'etapes').at(-1).ouvrirId) === ids[2], true);
      await dire('fermer', {}); await ferme(p); verif('W&B ancien (rien d’envoyé) : même étape', await ind(p), '3 / 5');
      await rouvrir(); await dire('etape', { id: 'inconnu' }); await dire('fermer', { id: 'inconnu' }); await ferme(p); verif('id inconnu : même étape', await ind(p), '3 / 5');
      await rouvrir(); for (const x of [{}, { id: 7 }, { id: null }, { id: '' }]) await dire('etape', x); await p.evaluate((id) => { const c = document.getElementById('cadre-wb').contentWindow, d = { app: 'wb', v: 1, type: 'etape', id }; window.dispatchEvent(new MessageEvent('message', { origin: 'https://autre.example', source: c, data: d })); window.postMessage(d, location.origin); }, ids[0]); await pause(200); await dire('fermer', {}); await ferme(p); verif('id mal formé, autre origine, autre fenêtre : ignorés', await ind(p), '3 / 5');
      await rouvrir(); await dire('etape', { id: ids[1] }); await garde(p); await p.evaluate(() => history.back()); await ferme(p); verif('etape puis touche retour de la Fiche : étape 2', await ind(p), '2 / 5');
      // depuis le Récapitulatif (dernière étape avec FDM) : reste au Récapitulatif si aucune autre étape n'est choisie
      await p.evaluate(async () => { const s = await import('./js/stockage.js'); for (const f of await s.toutesLesFiches()) { f.fdm = '012/2030'; await s.enregistrerFiche(f); } }); await p.reload(); await p.waitForSelector('body[data-pret="1"]'); await pause(400); await versRecap(p); await p.click('#btn-centrage'); await recu(p); const w2 = await cadre(p); await w2.evaluate((id) => { window.dire('etape', { id }); window.dire('fermer', { id }); }, ids[0]); await ferme(p); const r = await ind(p);
      await p.click('#btn-centrage'); await pause(400); await w2.evaluate((id) => window.dire('fermer', { id }), ids[1]); await ferme(p); verif('Depuis le Récapitulatif : sans choix il reste ; étape 2 choisie : elle s’affiche', [r, await ind(p)], ['Récapitulatif', '2 / 5']); e.fin();
    },
    async recap() {
      const e = await monter(), a = await monter({ fiche: path.normalize(process.env.ANCIEN_V154) });
      await Promise.all([['ipad', {}], ['portrait', { viewport: { width: 810, height: 1056 } }], ['telephone', TEL], ['telephone-360', { ...TEL, viewport: { width: 360, height: 740 } }]].map(async ([nom, o]) => {
        const [p, q] = await Promise.all([pret(e.url, o), pret(a.url, o)]); await versRecap(p); await versRecap(q); for (const x of [p, q]) await x.evaluate(() => { document.getElementById('version').textContent = 'v'; }); await pause(500);
const zone = (x) => x.locator('#recap').screenshot(), e1 = await ecart(await zone(p), await zone(q)); if (process.env.TEMOIN) { const q2 = await pret(a.url, o); await versRecap(q2); await pause(500); console.log(nom, 'v1.55/v1.54', JSON.stringify(e1), 'v1.54/v1.54', JSON.stringify(await ecart(await zone(q), await zone(q2)))); return; }
        verif(`${nom} : Récapitulatif sans marque identique à la v1.54`, e1.slice(0, 1), [0]);
        const toucher = (s) => (p.tactile ? p.tap(s) : p.click(s)), r = [];
        for (const s of ['.recap-num', '.recap-route', '.recap-heures', '.recap-dixiemes']) { await toucher(`.recap-carte >> nth=1 >> ${s}`); await pause(150); r.push(await ind(p)); await versRecap(p); }
        verif(`${nom} : numéro, trajet (et bulles, comme avant) ouvrent l’étape 2, sans marque`, [r, await marques(p)], [['2 / 3', '2 / 3', '2 / 3', '2 / 3'], [0, 0, 0]]);
        const vus = []; for (const i of [0, 1, 2]) { await blanc(p, i); vus.push(await ind(p)); } const m = await marques(p), base = await enBase(p); await p.screenshot({ path: cap(`gris-${nom}`) });
        await blanc(p, 2); verif(`${nom} : blanc touché : gris, enregistré ; 2e toucher : blanc`, [vus.every((x) => x === 'Récapitulatif'), m, base, await marques(p), (await enBase(p)).map((x) => x === true)], [true, [1, 1, 1], [true, true, true], [1, 1, 0], [true, true, false]]);
        await p.reload(); await p.waitForSelector('body[data-pret="1"]'); await pause(300); await versRecap(p); verif(`${nom} : marque gardée après rechargement`, await marques(p), [1, 1, 0]);
        if (nom !== 'portrait') { await p.emulateMedia({ colorScheme: 'dark' }); await pause(400); await p.screenshot({ path: cap(`gris-${nom}-sombre`) }); }
      })); e.fin(); a.fin();
    },
    async pdf() {
      const e = await monter(), s = await demarrerServeur(), p = await pret(e.url), im = []; const faire = async (n) => { await p.click('#btn-menu'); await p.click('#btn-pdf'); await p.waitForSelector('#dlg-pdf:not([hidden])'); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#pdf-telecharger')]); const f = path.join(SORTIES, `v155-${n}.pdf`); await dl.saveAs(f); const o = fs.readFileSync(f); await rendrePdf(nav, `http://127.0.0.1:${s.address().port}/`, o, cap(`pdf-${n}`), 1, 3); im.push([o.length, fs.readFileSync(cap(`pdf-${n}`)), dl.suggestedFilename()]); await p.keyboard.press('Escape'); await p.evaluate(() => { document.getElementById('dlg-pdf').hidden = true; }); };
      await faire('avant'); await versRecap(p); await blanc(p, 0); await blanc(p, 1); verif('Deux étapes marquées', await marques(p), [1, 1, 0]); await faire('apres');
      verif('Fiche PDF identique avec et sans marque (pixels, taille, nom)', [Math.abs(im[0][0] - im[1][0]) < 8, im[0][1].equals(im[1][1]), im[0][2] === im[1][2]], [true, true, true]);
verif('Vol envoyé au Carnet identique avec et sans marque', await p.evaluate(async () => { const c = await import('./js/carnet.js'), f = (await (await import('./js/stockage.js')).toutesLesFiches()).find((x) => x.saisieCompagnie), d = new Date(0); f.fdm = '012/2030'; f.carnet = { avion: '75', copi: 'ABC', fonction: 'CDB', regles: 'IFR', approches: '1', atterrissages: '1', mission: 'ESSAI', heures: 'UTC', envoyeLe: '', remplace: false }; const a = JSON.stringify(c.construireVol(f, d)); delete f.saisieCompagnie; return [/carnet-vol-npf/.test(a), a === JSON.stringify(c.construireVol(f, d))]; }), [true, true]); e.fin();
    },
    // deux appareils, faux NAS : marque synchronisée ; PDF « W&B … » : téléchargé (PC) et partagé (iPad) avec son nom exact
    async nas() {
      const NOM = 'W&B FDM 012-2030 toutes étapes rév. 34.pdf', s = await demarrerServeur(), url = `http://127.0.0.1:${s.address().port}/`;
      const app = async (ipad) => { const c = await contexte(); if (ipad) await c.addInitScript(() => { Object.defineProperty(navigator, 'userAgent', { get: () => 'iPad' }); navigator.canShare = () => true; navigator.share = async (d) => { window.partages = d.files.map((f) => [f.name, f.size, f.type]); }; }); const p = await ouvrir(c, url); await p.click('#btn-menu'); await p.click('#btn-reglages'); await p.fill('#reglage-cle', FAUX_NAS.cle); await p.click('#reglages-tester'); await p.waitForFunction(() => !document.getElementById('reglages-connecte').hidden); await p.click('#reglages-fermer'); return p; };
      const jusqua = async (f, v) => { for (let k = 0; k < 60; k++) { try { if (JSON.stringify(await f()) === JSON.stringify(v)) return true; } catch (_) { /* pas encore */ } await pause(200); } return false; };
      const A = await app(false), pdf = Buffer.from(await fabriquerWb(PDFLib, { dep: 'PPPP', arr: 'QQQQ', vol: 1, date: '11/03/2030', revision: 1 })), logs = []; for (const [dep, arr, etd, etaZ] of VOLS.slice(0, 2)) logs.push(await fauxLog(`${dep}${arr}.pdf`, { ...L, dep, arr, etd, etaZ }));
      await A.setInputFiles('#choix-fichiers', [...logs, { name: NOM, mimeType: 'application/pdf', buffer: pdf }]); await A.waitForFunction(() => document.getElementById('indication').textContent.endsWith('/ 2') && !document.getElementById('btn-wb').disabled); await etape(A, 1);
      const B = await app(true); verif('Appareil B : fiches et W&B PDF reçus', await jusqua(async () => [(await ind(B)).slice(-3), await B.isDisabled('#btn-wb')], ['/ 2', false]), true); await etape(B, 1);
      const lire = async (p) => { await jusqua(async () => { await p.click('#btn-wb'); await pause(300); return p.locator('#visionneuse').isVisible(); }, true); await p.waitForSelector('#vis-partager', { state: 'visible' }); };
      await lire(A); const [dl] = await Promise.all([A.waitForEvent('download'), A.click('#vis-partager')]); const f = path.join(SORTIES, 'v155-wb.pdf'); await dl.saveAs(f); verif('PC : téléchargé avec son nom exact', [dl.suggestedFilename(), fs.readFileSync(f).equals(pdf)], [NOM, true]); await A.click('#vis-fermer');
      await lire(B); await B.click('#vis-partager'); await pause(300); verif('iPad, reçu par le NAS : partagé avec son nom exact', await B.evaluate(() => window.partages), [[NOM, pdf.length, 'application/pdf']]); await B.click('#vis-fermer');
      // le tour normal est toutes les 30 s : ici, avancé par le retour au premier plan
      const tour = (p) => async () => { await p.evaluate(() => window.dispatchEvent(new Event('focus'))); await pause(500); return marques(p); };
      await versRecap(A); await versRecap(B); await B.evaluate(() => { window.dits = []; new MutationObserver(() => { const b = document.getElementById('bulle-message'), t = b && !b.hidden && b.textContent; if (t && window.dits.at(-1) !== t) window.dits.push(t); }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true }); });
      await blanc(A, 0); verif('Marque arrivée sur B, Récapitulatif redessiné', await jusqua(tour(B), [1, 0]), true); verif('… sans message « remplacée »', (await B.evaluate(() => window.dits)).filter((x) => /remplacée/.test(x)), []);
      await pause(1200); await blanc(B, 0); verif('Retirée sur B : retirée sur A', await jusqua(tour(A), [0, 0]), true); verif('NAS : champ absent', Object.values(FAUX_SYNC.registre().elements).some((x) => x.donnees && 'saisieCompagnie' in x.donnees), false);
    },
    // vrai Weight & Balance qui annonce l'étape (WB_C = dossier d'une version avec le message « etape »)
    async vrai() {
      const e = await monter({ wb: path.normalize(process.env.WB_C) });
      for (const [nom, o] of [['ipad', {}], ['telephone', TEL]]) {
        const p = await ouvrir(await contexte(o), e.url); await garnir(p, 3); await etape(p, 1); await p.click('#btn-centrage'); await recu(p); const w = await cadre(p); await pause(500); if (await w.locator('#sv-oui').count()) await w.click('#sv-oui'); await pause(500);
        const suivante = () => w.evaluate(() => { const b = [...document.querySelectorAll('.bar button')].find((x) => x.textContent.trim() === '›'); b.click(); }), trajet = () => w.evaluate(() => window.__app.etat().trajet);
        await suivante(); await pause(300); await suivante(); await pause(300); const t3 = await trajet(); await w.click('#btn-fiche'); await ferme(p); verif(`${nom} : vrai W&B, étape 3 choisie, « Fiche » : étape 3`, [t3, await ind(p)], ['RRRR-SSSS', '3 / 3']);
        await etape(p, 2); await p.click('#btn-centrage'); await pause(900); const t2 = await trajet(); await garde(p); await p.evaluate(() => history.back()); await ferme(p); verif(`${nom} : réouverture sur l’étape 2, rien choisi : étape 2`, [t2, await ind(p)], ['QQQQ-RRRR', '2 / 3']);
      } e.fin();
    },
    // vrai service worker : la v1.54 installée passe en v1.55, puis sans réseau
    async horsligne() {
      const e = await monter({ fiche: path.normalize(process.env.ANCIEN_V154) }), c = await contexte({ serviceWorkers: 'allow' }); let p = await ouvrir(c, e.url); await garnir(p, 3);
      // seul le cache attendu est ouvert : ouvrir l'ancien pendant son effacement le recréerait, vide
      const caches1 = (q, v) => q.evaluate(async (n) => { const l = (await caches.keys()).filter((x) => /fiche/.test(x)); return [l, l.includes(n) ? (await (await caches.open(n)).keys()).length : 0]; }, v), jusqua = async (q, k) => { for (let i = 0; i < 60; i++) { const [l, n] = await caches1(q, k); if (l.join() === k && n > 40) break; await pause(300); } return caches1(q, k); };
      await jusqua(p, 'fiche-suivi-vol-v1.54'); e.fiche = RACINE; await p.close(); p = await ouvrir(c, e.url); const n = [...fs.readFileSync(path.join(RACINE, 'sw.js'), 'utf8').match(/const FICHIERS = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].length;
      verif('v1.54 → v1.55 : cache complet, ancien retiré', await jusqua(p, 'fiche-suivi-vol-v1.55'), [['fiche-suivi-vol-v1.55'], n]); await p.close();
      e.coupe = true; p = await ouvrir(c, e.url); await versRecap(p); await blanc(p, 0); verif('SANS RÉSEAU : v1.55, marque posée', [await p.textContent('#version'), await marques(p)], ['v1.55', [1, 0, 0]]); await p.reload(); await p.waitForSelector('body[data-pret="1"]'); await versRecap(p); verif('… et gardée', await marques(p), [1, 0, 0]); e.fin();
    },
  };
  for (const n of (process.argv[2] || 'wb,recap,pdf,nas,horsligne').split(',')) { try { await PARTIES[n](); } catch (x) { ko++; console.log(`KO  ${n} :`, x.message.slice(0, 500)); } }
  verif('Aucun appel extérieur (vrai NAS compris)', vraiNas, 0); console.log(ko ? `${ko} KO` : 'TOUT OK'); await nav.close(); process.exit(ko ? 1 : 0);
})();
