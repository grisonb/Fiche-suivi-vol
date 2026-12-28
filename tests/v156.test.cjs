// Test ciblé et COURT de la v1.56 : F162 (nouvelle version prise sans fermer l'appli, vrai service worker), F163 à F165 (ovales colorés, FL à
// côté de la distance, écran seulement). Tout est INVENTÉ. ANCIEN_V155 = dossier de la v1.55.
// Lancement : outils/nodew.sh tests/v156.test.cjs [ipad,portrait,telephone,maj,saisie,touche,ancien,pdf]
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const { webkit, demarrerServeur, rendrePdf, RACINE } = require('./commun.cjs');
const { fauxLog } = require('./faux-log.cjs');
let ko = 0, vraiNas = 0;
const verif = (nom, o, a) => { const ok = JSON.stringify(o) === JSON.stringify(a); if (!ok) ko++; console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(o)}${ok ? '' : '  (attendu ' + JSON.stringify(a) + ')'}`); };
const SORTIES = path.join(RACINE, 'tests', 'sorties'), cap = (n) => path.join(SORTIES, `v156-${n}.png`);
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
  const TEMP = path.join(SORTIES, `v156-versions-${process.pid}`), FICHIERS = [...fs.readFileSync(path.join(RACINE, 'sw.js'), 'utf8').match(/const FICHIERS = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((f) => f !== './');
  const VERSION = /'([\d.]+)'/.exec(fs.readFileSync(path.join(RACINE, 'js/version.js'), 'utf8'))[1];
  const publier = (v, manque = '') => { const d = path.join(TEMP, `${v}${manque && '-incomplet'}`); for (const f of [...FICHIERS, 'sw.js']) { if (f === manque) continue; const c = path.join(d, f); fs.mkdirSync(path.dirname(c), { recursive: true }); let b = fs.readFileSync(path.join(RACINE, f)); if (f === 'sw.js' || f === 'js/version.js') b = b.toString().replaceAll(`'${VERSION}'`, `'${v}'`); fs.writeFileSync(c, b); } return d; };
  const vu = (p) => p.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return { version: document.getElementById('version').textContent, temoin: window.temoin || 0, attend: !!r.waiting, bouton: !document.getElementById('maj-prete').hidden, ou: document.getElementById('indication').textContent }; });
  const attendre = async (f, max = 12000) => { for (const fin = Date.now() + max; Date.now() < fin;) { try { if (await f()) return true; } catch (_) { /* page en rechargement */ } await pause(150); } return false; };
  const prepare = async (e, n = 3) => { const c = await contexte({ serviceWorkers: 'allow' }), p = await ouvrir(c, e.url); await attendre(() => p.evaluate(() => !!navigator.serviceWorker.controller)); await garnir(p, n); await p.evaluate(() => { window.temoin = 1; }); return p; };
  const charge = (p, v) => attendre(async () => { const x = await vu(p); return x.version === `v${v}` && !x.temoin && await p.evaluate(() => document.body.dataset.pret === '1'); });

  const ecran = async (nom, o) => {
      const e = await monter();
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
      const couleurs = (p) => p.evaluate(() => { const o = {}; for (const x of document.querySelectorAll('#calque-ovales .ovale')) o[x.dataset.cle] = [x.getAttribute('stroke')]; for (const x of document.querySelectorAll('.mot-ovale')) o[x.dataset.cle].push(x.getAttribute('fill')); for (const x of document.querySelectorAll('#calque-textes text')) { const k = x.dataset.cle === 'consoKg' ? 'conso' : x.dataset.cle; if (o[k]) o[k].push(x.getAttribute('fill')); } return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, [...new Set(v)].join()])); });
      const V = '#0f6e3c', P = '#5b0a91', B = '#0b2a8a';
      {
        const c = await contexte(o), p = await ouvrir(c, e.url); await garnir(p, 1); await garnirOvales(p, { fl: '230', nm: '307' }); await p.screenshot({ path: cap(nom) });
        const cl = await couleurs(p); verif(`${nom} : heures vertes, carburant violet, FL et distance bleus`, cl, { etd: V, eta: V, tempsVol: V, conso: P, fuelLdg: P, fuelTO: P, fl: B, nm: B });
        verif(`${nom} : rien ne se chevauche (FL 230, 307 Nm)`, await chocs(p), [true, []]);
        // toucher : au centre de l'ovale, la bonne case s'ouvre ; l'ancienne place de FL n'ouvre plus rien
        const la = async (x, y) => { const q = await p.evaluate(([a, b]) => { const r = new DOMPoint(a, b).matrixTransform(document.getElementById('fiche').getScreenCTM()); return [r.x, r.y]; }, [x, y]); return p.evaluate(([a, b]) => (document.elementFromPoint(a, b).dataset.cle || ''), q); };
        verif(`${nom} : zones de toucher sur les ovales`, [await la(325, 313), await la(262, 313), await la(473, 313), await la(535, 313), await la(399, 384), await la(401, 285)], ['fl', 'fl', 'nm', 'nm', 'tempsVol', '']);
        await garnirOvales(p, { ...deux, fl: '250', nm: '1234', refuelling: true }); await p.screenshot({ path: cap(`${nom}-refuelling`) });
        verif(`${nom} : ALT 1 et ALT 2, distance à 4 chiffres : rien ne se chevauche`, await chocs(p), [true, []]);
        const r = await p.evaluate(() => [[...document.querySelectorAll('#calque-ovales [data-cle="fuelTO"]')].length, document.querySelector('#calque-formes [data-cle="refuelling"]').getAttribute('stroke')]); verif(`${nom} : Refuelling laissé tel quel`, r, [0, '#1e9be0']);
        await p.evaluate(() => { document.getElementById('maj-prete').hidden = false; }); await p.screenshot({ path: cap(`bouton-${nom}`) });
        verif(`${nom} : bouton « Nouvelle version prête » sur aucune case ni valeur`, await p.evaluate(() => { const b = document.getElementById('maj-prete').getBoundingClientRect(); return [...document.querySelectorAll('#calque-zones rect, #calque-textes text, #navigation button, #etapes-bas button')].filter((x) => { const r = x.getBoundingClientRect(); return r.width && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top; }).map((x) => x.dataset.cle || x.id || x.textContent); }), []);
        await p.evaluate(() => { document.getElementById('maj-prete').hidden = true; });
        if (nom === 'ipad') {
          await garnirOvales(p, { fl: '', nm: '' }); verif('FL et distance vides : orange sur les nouveaux ovales', await p.$$eval('.manquant', (l) => l.filter((x) => /^(fl|nm)$/.test(x.dataset.cle)).map((x) => [x.dataset.cle, +x.getAttribute('y')])), [['fl', 289], ['nm', 289]]); await p.screenshot({ path: cap('vides') });
          await garnirOvales(p, { fl: '230', nm: '307', refuelling: false }); await p.evaluate(async () => (await import('./js/zoom-fiche.js')).zoomer(2.2, 480, 420)); await pause(1500); await p.screenshot({ path: cap('zoom') });
          await p.reload(); await p.waitForSelector('body[data-pret="1"]'); await p.emulateMedia({ colorScheme: 'dark' }); await pause(1500); await p.screenshot({ path: cap('sombre') });
        }
        await c.close();
      } e.fin();
  };
  const PARTIES = {
    async ipad() { await ecran('ipad', {}); }, async portrait() { await ecran('portrait', { viewport: { width: 810, height: 1056 } }); }, async telephone() { await ecran('telephone', TEL); },
    // vrai service worker, fausse version suivante
    async maj() {
      const e = await monter(); let p = await prepare(e); await etape(p, 2); const suite = [];
      e.fiche = publier('1.90', 'js/profil.js'); await revenir(p); await pause(2500); await revenir(p); await pause(1500); verif('Version incomplète : rien, l’ancienne continue', await vu(p), { version: `v${VERSION}`, temoin: 1, attend: false, bouton: false, ou: '2 / 3' });
      e.fiche = publier('1.91'); await revenir(p); verif('Téléchargée en fond', await attendre(async () => (await vu(p)).attend), true); await pause(1500); verif('… appli affichée : pas de rechargement, pas de bouton', await vu(p), { version: `v${VERSION}`, temoin: 1, attend: true, bouton: false, ou: '2 / 3' });
      await p.evaluate(() => { document.getElementById('scene').scrollTop = 120; }); await pause(200); await revenir(p); verif('Retour suivant, rien en cours : rechargée', await charge(p, '1.91'), true); await pause(500); const a = await vu(p); verif('… même étape, même défilement, ancien cache retiré', [a.ou, await p.evaluate(() => document.getElementById('scene').scrollTop), await p.evaluate(async () => (await caches.keys()).filter((k) => /fiche/.test(k)))], ['2 / 3', 120, ['fiche-suivi-vol-v1.91']]);
      // note en écriture : bouton ; puis rechargement au retour suivant, note gardée
      await p.evaluate(() => { window.temoin = 1; }); e.fiche = publier('1.92'); await revenir(p); await attendre(async () => (await vu(p)).attend); await note(p); await p.keyboard.type('essai de note'); await revenir(p); await pause(900); const n = await vu(p); verif('Note en écriture : bouton, pas de rechargement', [n.version, n.temoin, n.bouton], ['v1.91', 1, true]); await p.screenshot({ path: cap('bouton-note') });
      await p.click('#note-termine'); await pause(300); await p.evaluate(() => { document.getElementById('scene').scrollTop = 0; }); await p.mouse.click(5, 300); await pause(300); await p.screenshot({ path: cap('bouton') }); suite.push((await vu(p)).temoin);
      await revenir(p); verif('Note finie, retour suivant : rechargée', [suite[0], await charge(p, '1.92')], [1, true]); await pause(500); const lire = () => p.evaluate(async () => (await (await import('./js/stockage.js')).toutesLesFiches()).flatMap((f) => f.notes || []).map((x) => JSON.stringify(x).includes('essai de note'))); verif('… même étape, note gardée', [(await vu(p)).ou, await lire()], ['2 / 3', [true]]);
      e.fin();
    },
    async saisie() {
      const e = await monter(); let p = await prepare(e); await etape(p, 2);
      // fenêtre de saisie ouverte : bouton touché ensuite, au Récapitulatif
      await p.evaluate(() => { window.temoin = 1; }); e.fiche = publier('1.93'); await revenir(p); await attendre(async () => (await vu(p)).attend); await p.click('#calque-zones [data-cle="pax"]'); await p.fill('#saisie-valeur', '17'); await revenir(p); await pause(700); const s = await vu(p); verif('Fenêtre de saisie : bouton, valeur tapée gardée', [s.temoin, s.bouton, await p.inputValue('#saisie-valeur')], [1, true, '17']); await p.click('#saisie-valider'); await pause(300);
      await versRecap(p); await p.click('#maj-prete'); verif('Bouton touché : rechargée, Récapitulatif retrouvé, saisie gardée', [await charge(p, '1.93'), await ind(p), await p.evaluate(async () => (await (await import('./js/stockage.js')).toutesLesFiches()).filter((f) => f.pax === '17').length)], [true, 'Récapitulatif', 1]);
      // mission archivée ouverte
      await p.evaluate(() => { window.temoin = 1; }); await p.evaluate(async () => { const a = await import('./js/archives.js'), s = await import('./js/stockage.js'); const l = await s.toutesLesFiches(); await a.archiver(l, l.filter((f) => !f.type), null); }); await p.click('#btn-menu'); await p.click('#btn-archives'); await p.click('#dlg-archives li button >> nth=0'); await p.waitForSelector('body.consultation'); await etape(p, 3); e.fiche = publier('1.94'); await revenir(p); await attendre(async () => (await vu(p)).attend); await revenir(p); verif('Mission archivée : rechargée sur la même mission, même étape', [await charge(p, '1.94'), await attendre(() => p.evaluate(() => document.body.classList.contains('consultation'))), await ind(p)], [true, true, '3 / 3']);
      e.fin();
    },
    async touche() {
      const e = await monter(); let p = await prepare(e); await etape(p, 2);
      // écran touché juste après le retour : jamais rechargé ; version prête à l'ouverture : prise tout de suite ; hors ligne
      await p.evaluate(() => { window.temoin = 1; }); e.fiche = publier('1.95'); await revenir(p); await attendre(async () => (await vu(p)).attend); await p.evaluate(() => { document.getElementById('maj-prete').hidden = true; }); await cacher(p, true); await pause(100); await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); document.dispatchEvent(new PointerEvent('pointerdown')); }); await pause(2500); const t = await vu(p); verif('Écran touché aussitôt : pas de rechargement, bouton', [t.temoin, t.bouton], [1, true]);
      const c = p.context(), q = await ouvrir(c, e.url); await p.close(); verif('Version prête à l’ouverture de l’appli : prise tout de suite', await charge(q, '1.95'), true); p = q; await pause(500);
      await p.evaluate(() => { window.temoin = 1; }); const dits = () => p.evaluate(() => [...document.querySelectorAll('.bulle-message, .toast')].filter((b) => !b.hidden).map((b) => b.textContent)); e.coupe = true; const av = await dits(); await revenir(p); await pause(1500); await revenir(p); await pause(800); const h = await vu(p); verif('Hors ligne : rien, sans message', [h.version, h.temoin, h.bouton, JSON.stringify(await dits()) === JSON.stringify(av)], ['v1.95', 1, false, true]);
      await p.reload(); await p.waitForSelector('body[data-pret="1"]'); verif('Hors ligne : la nouvelle version s’ouvre, fiche complète', [(await vu(p)).version, await p.locator('#calque-ovales .ovale').count()], ['v1.95', 8]); e.fin();
    },
    // depuis la v1.55 (qui ne sait pas demander la nouvelle version) : comme avant, prise à la réouverture
    async ancien() {
      const e = await monter({ fiche: path.normalize(process.env.ANCIEN_V155) }), c = await contexte({ serviceWorkers: 'allow' }); let p = await ouvrir(c, e.url); await attendre(() => p.evaluate(() => !!navigator.serviceWorker.controller)); await garnir(p, 2);
      const cles = (q) => q.evaluate(async () => { const l = (await caches.keys()).filter((x) => /fiche/.test(x)); return l; }); e.fiche = RACINE; await p.close(); p = await ouvrir(c, e.url); verif('v1.55 → v1.56 : installée et active', await attendre(async () => (await cles(p)).join() === `fiche-suivi-vol-v${VERSION}`), true); await p.close();
      e.coupe = true; p = await ouvrir(c, e.url); verif('SANS RÉSEAU : nouvelle version, cache complet, fiches gardées', [await p.textContent('#version'), await p.evaluate(async (n) => (await (await caches.open(n)).keys()).length, `fiche-suivi-vol-v${VERSION}`), (await ind(p)).slice(-3)], [`v${VERSION}`, FICHIERS.length + 1, '/ 2']); e.fin();
    },
    async pdf() {
      const s = await demarrerServeur(), im = await Promise.all([['neuf', RACINE], ['v155', path.normalize(process.env.ANCIEN_V155)]].map(async ([n, d]) => { const e = await monter({ fiche: d }), p = await pret(e.url); await p.click('#btn-menu'); await p.click('#btn-pdf'); await p.waitForSelector('#dlg-pdf:not([hidden])'); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#pdf-telecharger')]); const f = path.join(SORTIES, `v156-${n}.pdf`); await dl.saveAs(f); const o = fs.readFileSync(f); await rendrePdf(nav, `http://127.0.0.1:${s.address().port}/`, o, cap(`pdf-${n}`), 1, 3); e.fin(); return [o.length, fs.readFileSync(cap(`pdf-${n}`))]; }));
      verif('PDF identique à la v1.55 (pixels, taille)', [im[0][1].equals(im[1][1]), Math.abs(im[0][0] - im[1][0]) < 8], [true, true]);
    },
  };
  for (const n of (process.argv[2] || 'ipad,portrait,telephone,maj,saisie,touche,ancien,pdf').split(',')) { try { await PARTIES[n](); } catch (x) { ko++; console.log(`KO  ${n} :`, x.message.slice(0, 500)); } }
  verif('Aucun appel extérieur (vrai NAS compris)', vraiNas, 0); console.log(ko ? `${ko} KO` : 'TOUT OK'); fs.rmSync(TEMP, { recursive: true, force: true }); await nav.close(); process.exit(ko ? 1 : 0);
})();
