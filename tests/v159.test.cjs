// Test ciblé et COURT de la v1.59 : mise à jour refaite sur la méthode de Weight & Balance (F162), pannes « façon iPad » jouées sur la v1.58
// et sur la version courante ; diagnostic du menu ; F176 (cases vides), écran ; F168 ter (POB au centre de masse), écran et PDF ;
// F177 (double toucher sur une heure bloc = heure actuelle).
// Tout est INVENTÉ. ANCIEN_V158 = dossier de la v1.58. sw.js est servi avec 10 min de cache, comme en ligne.
// Lancement : outils/nodew.sh tests/v159.test.cjs [pannes1,pannes2,pannes3,regles,bouton,reel,ecran,pob,pdf,double]
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const { webkit, demarrerServeur, rendrePdf, RACINE } = require('./commun.cjs');
const { fauxLog } = require('./faux-log.cjs');
let ko = 0, vraiNas = 0;
const verif = (nom, o, a) => { const ok = JSON.stringify(o) === JSON.stringify(a); if (!ok) ko++; console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(o)}${ok ? '' : '  (attendu ' + JSON.stringify(a) + ')'}`); };
const SORTIES = path.join(RACINE, 'tests', 'sorties'), cap = (n) => path.join(SORTIES, `v159-${n}.png`);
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
  const ouvrir = async (c, url, max = 20000) => { const p = await c.newPage(); p.setDefaultTimeout(9000); p.on('pageerror', (e) => { if (/access control checks|Load failed|sw\.js\?t=|^ResizeObserver loop/.test(e.message)) return; /* lecture coupée par le rechargement (WebKit) */ ko++; console.log('KO  erreur JS :', e.message); }); await p.goto(url, { timeout: max }); await p.waitForSelector('body[data-pret="1"]', { timeout: max }); return p; };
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
  const TEMP = path.join(SORTIES, `v159-versions-${process.pid}`), FICHIERS = [...fs.readFileSync(path.join(RACINE, 'sw.js'), 'utf8').match(/const FICHIERS = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((f) => f !== './');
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
    const dans = (x, y) => ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 < 0.8, [, ny] = boite(dans); let m = 0, sx = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (dans(x, y)) { const v = rouge(x, y); m += v; sx += v * (x + 0.5); }
    return [sx / m - cx, (ny[0] + ny[1]) / 2 - cy].map((v) => +v.toFixed(2)); // [centre de masse, milieu de la hauteur]
  }, [png.toString('base64'), zone]);
  const etapeN = async (p, n) => { for (let k = 0; k < 20; k++) { const i = parseInt(await p.textContent('#indication'), 10); if (i === n) return; await p.click(i < n ? '#btn-suiv' : '#btn-prec'); await pause(60); } };
  const NOMBRES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 22, 47];

  const VALEURS = { altHautCode: 'RRRR', altHautDist: '41', altHautFuel: '205', altCode: 'SSSS', altDist: '88', altFuel: '390', fl: '230', nm: '1234', blocDep: '0854', blocArr: '1036', fuelDep: '4800', fuelArr: '3720', pax: '0' };
  const poser = (p, o) => p.evaluate(async (x) => { const s = await import('./js/stockage.js'); for (const f of await s.toutesLesFiches()) if (!f.type) { Object.assign(f, x); await s.enregistrerFiche(f); } }, o).then(() => p.reload()).then(() => p.waitForSelector('body[data-pret="1"]')).then(async () => { await pause(300); if (!/^1 /.test(await ind(p))) await p.click('#btn-prec'); /* étape finie : ouverte au Récapitulatif */ await p.waitForSelector('#fiche[data-net]'); await p.addStyleTag({ content: '.bulle-message, .toast { display: none !important; }' }); await pause(700); });
  const fiche = (p, f) => p.locator('#fiche').boundingBox().then((b) => p.screenshot({ path: f, clip: { ...b, height: Math.min(b.width * 630 / 827, p.viewportSize().height - b.y) } }));
  const ecran = async (nom, o) => {
    const e = await monter(), p = await ouvrir(await contexte(o), e.url); await garnir(p, 1); await poser(p, {}); await fiche(p, cap(`${nom}-vides`));
    const lettres = () => p.evaluate(() => [...document.querySelectorAll('.mot-case')].map((x) => ['data-cle', 'x', 'y', 'font-size', 'fill'].map((a) => x.getAttribute(a)).join(' ')).sort());
    const vides = await lettres(); await poser(p, VALEURS); await fiche(p, cap(nom)); const pleines = await lettres();
    verif(`${nom} : F176 : cases vides : H, « . » verts et Kg violets, exactement comme remplies`, [vides.length, vides.filter((x) => /#0f6e3c$/.test(x)).length, JSON.stringify(vides) === JSON.stringify(pleines)], [6, 3, true]);
    await poser(p, { blocArr: '', fuelArr: '' }); await fiche(p, cap(`${nom}-prevision`)); verif(`${nom} : prévisions en écriture fine : lettres du modèle gardées`, await p.$$eval('.mot-case', (l) => l.map((x) => x.dataset.cle)), ['blocDep', 'tempsBloc', 'fuelDep', 'consoReelle']);
    if (nom === 'ipad') { await poser(p, { blocDep: '', fuelDep: '' }); await p.emulateMedia({ colorScheme: 'dark' }); await pause(900); await fiche(p, cap('sombre-vides')); }
    e.fin();
  };
  const saisirPax = async (p, v) => { await p.click('#calque-zones [data-cle="pax"]'); await p.fill('#saisie-valeur', v); await p.click('#saisie-valider'); await pause(300); };
  const ANCIEN = path.normalize(process.env.ANCIEN_V158 || '.');
  const avancer = (p, ms) => p.evaluate((d) => { const r = Date.now; Date.now = () => r.call(Date) + d; }, ms);
  // Pannes « façon iPad », posées après l'ouverture. Même suite pour l'ancienne et la nouvelle version : nouvelle version publiée, puis 4 retours.
  const PANNES = {
    aucune: ['aucune panne', () => {}],
    reseau: ['navigator.onLine resté à « faux » après la pause', () => Object.defineProperty(navigator, 'onLine', { get: () => false })],
    muette: ['une recherche en cours pendant la pause ne répond jamais', () => { const u = ServiceWorkerRegistration.prototype.update; let k = 0; ServiceWorkerRegistration.prototype.update = function () { return k++ ? u.call(this) : new Promise(() => {}); }; }],
    visible: ['l’événement « cachée » n’arrive pas, seulement « visible »', () => { window.sansCachee = true; }],
    perime: ['l’enregistrement lu à l’ouverture est périmé', async () => { const r = await navigator.serviceWorker.getRegistration(), neuf = new Proxy({}, { get: (_, k) => { const v = Reflect.get(ServiceWorkerRegistration.prototype, k, r); return typeof v === 'function' ? v.bind(r) : v; } }); const u = r.update.bind(r); Object.defineProperty(neuf, 'reel', { value: u }); r.update = async () => r; Object.defineProperty(r, 'waiting', { get: () => null }); ServiceWorkerContainer.prototype.getRegistration = async () => new Proxy({}, { get: (_, k) => (k === 'update' ? () => u() : k === 'waiting' || k === 'installing' || k === 'active' ? Object.getOwnPropertyDescriptor(ServiceWorkerRegistration.prototype, k).get.call(r) : r[k]) }); }],
    sommeil: ['aucun événement au réveil', () => { window.sommeil = true; }],
  };
  const panne = async (nom) => {
    const [quoi, fn] = PANNES[nom], jouer = async (dossier) => {
      const e = await monter({ fiche: dossier }), p = await prepare(e); await etape(p, 2); await pause(1500); await p.evaluate(fn); e.fiche = publier(`1.9${dossier === ANCIEN ? 5 : 6}`); let ok = false;
      for (let k = 0; k < 4 && !ok; k++) {
        if (nom === 'sommeil') await avancer(p, 60000).catch(() => {}); else if (nom === 'visible') await cacher(p, false).catch(() => {}); else await revenir(p).catch(() => {});
        ok = await attendre(async () => (await vu(p)).version.startsWith('v1.9') && await p.evaluate(() => document.body.dataset.pret === '1'), nom === 'sommeil' ? 7000 : 3500); if (!ok) await avancer(p, nom === 'muette' ? 50000 : 0).catch(() => {});
      }
      const r = [ok, ok ? await ind(p) : '', (await vu(p)).bouton]; e.fin(); return r;
    };
    const [a, n] = await Promise.all([jouer(ANCIEN), jouer(RACINE)]);
    console.log(`     v1.58 : ${a[0] ? 'mise à jour' : a[2] ? 'bouton' : 'RESTE BLOQUÉE, sans bouton'}`); verif(`${quoi} : version courante mise à jour, même étape`, n, [true, '2 / 3', false]);
  };
  const PARTIES = {
    async ecran() { await Promise.all([ecran('ipad', {}), ecran('telephone', TEL), ecran('portrait', { viewport: { width: 810, height: 1056 } })]); },
    async pannes1() { await panne('reseau'); await panne('muette'); }, async pannes2() { await panne('visible'); await panne('perime'); }, async pannes3() { await panne('sommeil'); await panne('aucune'); },
    async regles() {
      const e = await monter(), p = await prepare(e); await etape(p, 2); const ligne = () => p.evaluate(() => document.getElementById('etat-maj').innerText);
      await p.click('#btn-menu'); await attendre(async () => /à jour/.test(await ligne())); verif('Diagnostic : à jour', /^Mise à jour : à jour\nrecherche \d\d:\d\d:\d\d · en ligne v1\.\d+ · retour /.test(await ligne()), true); await p.screenshot({ path: cap('menu') }); await p.click('#btn-menu');
      e.fiche = publier('1.90', 'js/profil.js'); await revenir(p); await attendre(async () => /incomplet|refus/.test(await ligne())); verif('Version incomplète : l’ancienne continue, sans bouton', [(await vu(p)).version, (await vu(p)).temoin, (await vu(p)).bouton], [`v${VERSION}`, 1, false]); console.log('     ', JSON.stringify(await ligne()));
      // v1.62 : écran touché pendant le téléchargement : attend le calme, puis rechargée toute seule, jamais de bouton
      e.fiche = publier('1.91'); await revenir(p); for (let k = 0; k < 8; k++) { await p.mouse.click(5, 300); await pause(900); } const m = await vu(p); verif('Écran touché : attend, sans bouton', [m.temoin, m.bouton, /v1\.91 prête, bloquée par : écran touché/.test(await ligne())], [1, false, true]);
      verif('Écran laissé tranquille : rechargée toute seule, même étape', [await charge(p, '1.91'), await ind(p)], [true, '2 / 3']);
      await p.evaluate(() => { window.temoin = 1; }); await note(p); await p.keyboard.type('essai de note'); e.fiche = publier('1.92'); await revenir(p); const pas = async (n) => { for (let k = 0; k < n; k++) { await avancer(p, 12000).catch(() => {}); await pause(5200); } };
      await pas(2); const x = await vu(p); verif('Note en écriture : jamais rechargée, sans bouton', [x.temoin, x.bouton, /note en écriture/.test(await ligne())], [1, false, true]);
      await p.click('#note-termine'); await pas(1); const y = await vu(p); verif('Note finie, ↶ encore utile : attend 1 min', [y.temoin, y.bouton], [1, false]); await pas(4);
      verif('Puis rechargée toute seule, même étape, note gardée', [await charge(p, '1.92'), await ind(p), await p.evaluate(async () => (await (await import('./js/stockage.js')).toutesLesFiches()).some((f) => JSON.stringify(f.notes || []).includes('essai de note')))], [true, '2 / 3', true]);
      await pause(500); e.coupe = true; await p.evaluate(() => { window.temoin = 1; }); await revenir(p); await attendre(async () => /pas de réseau|refus/.test(await ligne())); verif('Sans réseau : rien ne bouge', [(await vu(p)).temoin, (await vu(p)).bouton], [1, false]); console.log('     ', JSON.stringify(await ligne())); e.fin();
    },
    async bouton() { // v1.62 : toujours toute seule ; bouton de secours seulement
      const e = await monter(), p = await prepare(e), pas = async (n) => { for (let k = 0; k < n; k++) { await avancer(p, 12000).catch(() => {}); await pause(5200); } }; await etape(p, 2); await versRecap(p); await pas(3); // ouverte depuis longtemps, touchée, sans pause
      e.fiche = publier('1.92'); await p.evaluate(() => document.getElementById('etat-maj').click()); verif('Appli laissée affichée : rechargée toute seule, même page', [await charge(p, '1.92'), await ind(p)], [true, 'Récapitulatif']);
      // version abîmée : le numéro ne change pas après le rechargement → un seul rechargement, puis bouton de secours
      let n = 0; p.on('load', () => n++); const d = publier('1.93'); fs.copyFileSync(path.join(publier('1.92'), 'js/version.js'), path.join(d, 'js/version.js')); e.fiche = d; await revenir(p); await attendre(async () => n === 1); await p.waitForSelector('body[data-pret="1"]'); await pas(1); const x = await vu(p); await pas(5);
      verif('Rechargée pour rien : une seule fois, puis bouton après 1 min', [n, x.bouton, (await vu(p)).bouton], [1, false, true]); for (const [n, w, h] of [['', 1080, 786], ['-portrait', 810, 1056], ['-telephone', 412, 860]]) { await p.setViewportSize({ width: w, height: h }); await pause(300); const b = await p.locator('#maj-prete').boundingBox(); verif(`Bouton au milieu${n}`, [Math.abs(b.x + b.width / 2 - w / 2) < 2, Math.abs(b.y + b.height / 2 - h / 2) < 2, b.height >= 118], [true, true, true]); await p.screenshot({ path: cap(`bouton${n}`) }); } await p.click('#maj-prete'); verif('Bouton de secours : recharge', await attendre(async () => n === 2), true); e.fin();
    },
    // la vraie v1.58 ouverte reçoit la version courante, puis hors ligne
    async reel() {
      const e = await monter({ fiche: ANCIEN }), p = await prepare(e); await etape(p, 2); e.fiche = RACINE; await revenir(p); await attendre(() => p.evaluate(async (v) => (await caches.keys()).filter((x) => /fiche/.test(x)).join() === `fiche-suivi-vol-v${v}`, VERSION)); await pause(500); await revenir(p);
      verif('v1.58 → version courante, même étape', [await charge(p, VERSION), await ind(p)], [true, '2 / 3']); await pause(500); verif('Cache complet', await p.evaluate(async () => { const l = (await caches.keys()).filter((x) => /fiche/.test(x)); return [l, (await (await caches.open(l[0])).keys()).length]; }), [[`fiche-suivi-vol-v${VERSION}`], FICHIERS.length + 1]);
      e.coupe = true; await p.reload(); await p.waitForSelector('body[data-pret="1"]'); await etape(p, 2); await saisirPax(p, '2'); verif('SANS RÉSEAU : version courante, fiches gardées, POB affiché', [(await vu(p)).version, await ind(p), await p.getAttribute('#calque-textes [data-cle="pob"]', 'aria-label')], [`v${VERSION}`, '2 / 3', '6']); e.fin();
    },
    // les 14 nombres dans 14 étapes d'une même mission ; écart centre de l'encre / centre du rond, en px (écran) et en px à 100 % (PDF)
    async pob() {
      const e = await monter({ fiche: path.normalize(process.env.POB_DE || RACINE), change: (u, b) => (u.endsWith('js/fiche.js') ? b.toString().replace('String(b + n + 2)', 'String(b + n)') : b) }), m = await (await nav.newContext()).newPage(), r = Object.fromEntries(NOMBRES.map((n) => [n, {}]));
      const images = { ipad: [], telephone: [], pdf: [] }, zone = (n) => { const x = 649, y = 233, l = 154, h = 139; return [x, y, l, h].map((v) => v * n); };
      await Promise.all([['ipad', { deviceScaleFactor: 3 }], ['telephone', TEL]].map(async ([nom, o]) => {
        const p = await ouvrir(await contexte(o), e.url); await garnir(p, 1);
        await p.evaluate(async (l) => { const s = await import('./js/stockage.js'), f = (await s.toutesLesFiches()).find((x) => !x.type); for (const [i, v] of l.entries()) await s.enregistrerFiche({ ...f, id: i ? `essai-${i}` : f.id, etd: `${String(6 + i).padStart(2, '0')}00`, valeursLog: { ...f.valeursLog, etd: `${String(6 + i).padStart(2, '0')}00` }, etape: String(i + 1), etapeManuelle: false, paxBase: 0, pax: String(v) }); }, NOMBRES);
        await p.reload(); await p.waitForSelector('body[data-pret="1"]'); await p.waitForSelector('#fiche[data-net]'); await pause(300); await p.addStyleTag({ content: '.bulle-message, .toast { display: none !important; }' }); await etapeN(p, 1);
        for (const [i, n] of NOMBRES.entries()) {
          if (i) await p.click('#btn-suiv'); await p.waitForFunction((k) => document.getElementById('indication').textContent.startsWith(`${k} /`), i + 1); await p.waitForFunction(() => { const r = document.getElementById('fiche').getBoundingClientRect(), v = `${r.x} ${r.y}`, ok = r.x >= 0 && r.x < innerWidth / 3 && window.vue === v && !document.querySelector('.page-sortante'); window.vue = v; return ok; }, null, { polling: 120 }); await pause(60);
          const z = await p.evaluate(([x, y, l, h]) => { const M = document.getElementById('fiche').getScreenCTM(), a = new DOMPoint(x, y).matrixTransform(M), b = new DOMPoint(x + l, y + h).matrixTransform(M); return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y }; }, zone(1));
          r[n].lu = await p.getAttribute('#calque-textes [data-cle="pob"]', 'aria-label'); const png = await p.screenshot({ clip: z }); images[nom].push(png); r[n][nom] = (await mesurerPob(m, png)).map((v) => +(v / 3).toFixed(2));
        }
        if (nom !== 'ipad') return;
        const octets = Buffer.from(await p.evaluate(async () => { const { genererPdf } = await import('./js/impression.js'), s = await import('./js/stockage.js'), lire = async (u) => new Uint8Array(await (await fetch(u)).arrayBuffer()); const f = (await s.toutesLesFiches()).filter((x) => !x.type).sort((a, b) => +a.pax - +b.pax); const o = await genererPdf({ PDFLib: window.PDFLib, fontkit: window.fontkit, modele: await lire('modele/modele.pdf'), fiches: f, lireOctets: lire }); let t = ''; for (const c of o) t += String.fromCharCode(c); return btoa(t); }), 'base64');
        const s = await demarrerServeur(), ECH = 6; for (let k = 0; k < NOMBRES.length; k += 2) { const f = cap(`pob-page-${process.pid}`); await rendrePdf(nav, `http://127.0.0.1:${s.address().port}/`, octets, f, k / 2 + 1, ECH); const png = fs.readFileSync(f), L2 = png.readUInt32BE(16), u = L2 / 2 / 827; for (const q of [0, 1]) { const [x, y, l, h] = zone(u); images.pdf.push([png, [x + q * (L2 / 2), y, l, h]]); r[NOMBRES[k + q]].pdf = (await mesurerPob(m, png, [x + q * (L2 / 2), y, l, h])).map((v) => +(v / ECH).toFixed(2)); } }
      }));
      for (const nom of ['ipad', 'telephone', 'pdf']) fs.writeFileSync(cap(`pob-${process.env.POB_DE ? 'avant' : 'apres'}-${nom}`), Buffer.from(await m.evaluate(async (l) => { const c = document.createElement('canvas'), W = 230, H = 208; c.width = 7 * W; c.height = 2 * H; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); for (const [i, [s, z]] of l.entries()) { const im = new Image(); im.src = `data:image/png;base64,${s}`; await im.decode(); const [x, y, w, h] = z || [0, 0, im.width, im.height]; g.drawImage(im, x, y, w, h, (i % 7) * W, Math.floor(i / 7) * H, W - 6, H - 6); } return c.toDataURL('image/png').split(',')[1]; }, images[nom].map((x) => (Array.isArray(x) ? [x[0].toString('base64'), x[1]] : [x.toString('base64'), null]))), 'base64'));
      for (const n of NOMBRES) console.log(`     POB ${String(n).padStart(2)} : écran iPad ${JSON.stringify(r[n].ipad)}, téléphone ${JSON.stringify(r[n].telephone)}, PDF ${JSON.stringify(r[n].pdf)} px`);
      const max = (k) => Math.max(...NOMBRES.flatMap((n) => r[n][k].map(Math.abs)));
      if (!process.env.POB_DE) verif('POB centré à 0,1 px près (masse et hauteur) : iPad, téléphone, PDF', ['ipad', 'telephone', 'pdf'].map((k) => max(k) <= 0.1), [true, true, true]); e.fin();
    },
    // F177 : horloge fictive ; #Z Europe/Paris l'été : UTC + 2
    async double() {
      const e = await monter(), p = await pret(e.url, TEL); await etapeN(p, 3);
      verif('Arrondis', await p.evaluate(async () => { const { heureArrondie: h } = await import('./js/fuseaux.js'); return ['12:02', '12:03', '12:04', '12:05', '12:06', '12:58', '23:58', '23:57'].map((x) => h(Date.parse(`2030-07-10T${x}:59Z`))); }), ['1200', '1200', '1206', '1206', '1206', '1300', '0000', '2354']);
      const horloge = (h) => p.evaluate((x) => { const ms = Date.parse(`2030-07-10T${x}:30Z`); Date.now = () => ms; }, h);
      const place = (cle) => p.evaluate((k) => { if (k === 'tempsBloc') { const q = new DOMPoint(400, 445).matrixTransform(document.getElementById('fiche').getScreenCTM()); return [q.x, q.y]; } const r = document.querySelector(`#calque-zones [data-cle="${k}"]`).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, cle);
      const f = () => p.evaluate(async () => { const s = await import('./js/stockage.js'); const x = (await s.toutesLesFiches()).find((y) => y.dep === 'RRRR'); return [x.blocDep || '', x.blocArr || '']; });
      const ouverte = () => p.evaluate(() => !document.getElementById('dlg-saisie').hidden), milieu = () => p.$$eval('#calque-textes [data-cle="tempsBloc"]', (l) => l.map((x) => x.textContent).join('.'));
      const tape = async (cle, n, attente = 0) => { const [x, y] = await place(cle); for (let k = 0; k < n; k++) { if (k && attente) await pause(attente); await p.touchscreen.tap(x, y); } await pause(450); };
      await p.evaluate(() => { window.temps = []; document.addEventListener('touchend', (ev) => { window.temps.push(performance.now()); }, true); new MutationObserver(() => window.temps.push(performance.now())).observe(document.getElementById('dlg-saisie'), { attributes: true, attributeFilter: ['hidden'] }); });
      await horloge('12:04'); await tape('blocDep', 1); const ms = await p.evaluate(() => window.temps[1] - window.temps[0]); verif('1er toucher : fenêtre ouverte tout de suite (moins de 20 ms), rien de rempli', [await ouverte(), ms < 20, await f()], [true, true, ['', '']]); console.log(`      ouverture en ${ms.toFixed(1)} ms`); await p.click('#saisie-annuler'); await pause(400);
      await tape('blocDep', 2); verif('Double toucher départ : 12h04 → 1206, fenêtre refermée', [await f(), await ouverte()], [['1206', ''], false]);
      await horloge('13:21'); await tape('blocArr', 2); verif('Double toucher arrivée : 13h21 → 1318, temps de vol recalculé', [await f(), await milieu()], [['1206', '1318'], '1.2']); await p.screenshot({ path: cap('double') });
      await horloge('13:28'); await tape('blocArr', 2); verif('Heure déjà là : remplacée', await f(), ['1206', '1330']);
      await p.click('#btn-annuler-fiche'); await pause(300); const a1 = await f(); await p.click('#btn-annuler-fiche'); await pause(300); const a2 = await f(); await p.click('#btn-annuler-fiche'); await pause(300); verif('↶ trois fois', [a1, a2, await f(), await p.locator('#btn-annuler-fiche').isVisible()], [['1206', '1318'], ['1206', ''], ['', ''], false]);
      await tape('blocDep', 2, 600); verif('Deux touchers espacés (0,6 s) : fenêtre ouverte, rien de rempli', [await ouverte(), await f()], [true, ['', '']]); await p.click('#saisie-annuler'); await pause(400);
      await tape('tempsBloc', 2); await tape('etd', 2); verif('Case du milieu et heure prévue : pas concernées', [await f(), await ouverte()], [['', ''], true]); await p.click('#saisie-annuler'); await pause(400);
      // puis retapée à la main : ↶ ne l'efface pas
      await tape('blocDep', 2); await tape('blocDep', 1); await p.fill('#saisie-valeur', '0815'); await p.click('#saisie-valider'); await pause(300); await p.click('#btn-annuler-fiche'); await pause(300); verif('Heure retapée à la main ensuite : ↶ la laisse', await f(), ['0815', '']);
      await p.evaluate(async () => { const s = await import('./js/stockage.js'); for (const x of await s.toutesLesFiches()) if (x.dep === 'RRRR') { x.carnet = { ...(x.carnet || {}), heures: 'LOC' }; x.blocDep = ''; await s.enregistrerFiche(x); } }); await p.reload(); await p.waitForSelector('body[data-pret="1"]'); await etapeN(p, 3); await pause(700); await horloge('21:58');
      await tape('blocDep', 2); verif('Étape en LOC : 21h58 UTC → 0000 (heure de Paris, l’été)', await f(), ['0000', '']);
      // synchro : modification notée comme une saisie ; archive : rien
      verif('Notée comme une saisie (à synchroniser)', await p.evaluate(async () => { const s = await import('./js/stockage.js'); return (await s.toutesLesFiches()).find((y) => y.dep === 'RRRR').maj === Date.now(); }), true);
      await p.evaluate(async () => { const a = await import('./js/archives.js'), s = await import('./js/stockage.js'), l = await s.toutesLesFiches(); await a.archiver(l, l.filter((x) => !x.type), null); }); await p.click('#btn-menu'); await p.click('#btn-archives'); await p.click('#dlg-archives li button >> nth=0'); await p.waitForSelector('body.consultation'); await etapeN(p, 3); await pause(500); const v = () => p.$$eval('#calque-textes [data-cle^="bloc"]', (l) => l.map((x) => x.textContent).join('')); const av = await v(); await horloge('05:00'); await tape('blocArr', 2); verif('Mission archivée : rien ne change', [await v() === av, await ouverte()], [true, false]); e.fin();
      // souris (PC)
      const e2 = await monter(), q = await pret(e2.url); await etapeN(q, 3); await q.evaluate(() => { const ms = Date.parse('2030-07-10T12:58:00Z'); Date.now = () => ms; }); const r = await q.locator('#calque-zones [data-cle="blocDep"]').boundingBox(); await q.mouse.dblclick(r.x + r.width / 2, r.y + r.height / 2); await pause(400); verif('Souris : double clic, 12h58 → 1300', await q.evaluate(async () => { const s = await import('./js/stockage.js'); return (await s.toutesLesFiches()).find((y) => y.dep === 'RRRR').blocDep; }), '1300'); e2.fin();
    },
    // sans PAX : PDF identique à la v1.58 au pixel près ; avec PAX : seul l'intérieur du rond POB change
    async pdf() {
      const s = await demarrerServeur(), im = await Promise.all([['neuf', RACINE], ['v158', path.normalize(process.env.ANCIEN_V158)]].map(async ([n, d]) => { const e = await monter({ fiche: d }), p = await pret(e.url), r = []; for (const pax of ['', '2']) { if (pax) { await etape(p, 1); await saisirPax(p, pax); } await p.click('#btn-menu'); await p.click('#btn-pdf'); await p.waitForSelector('#dlg-pdf:not([hidden])'); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#pdf-telecharger')]); const f = path.join(SORTIES, `v159-${n}${pax}.pdf`); await dl.saveAs(f); await rendrePdf(nav, `http://127.0.0.1:${s.address().port}/`, fs.readFileSync(f), cap(`pdf-${n}${pax}`), 1, 3); r.push(fs.readFileSync(cap(`pdf-${n}${pax}`))); await p.evaluate(() => { document.getElementById('dlg-pdf').hidden = true; }); } e.fin(); return r; }));
      verif('PDF sans PAX identique à la v1.58 (tous les pixels)', im[0][0].equals(im[1][0]), true);
      const [n, , z] = await ecart(im[0][1], im[1][1]), u = im[0][1].readUInt32BE(16) / 2 / 827; verif('PDF avec POB 6 : seuls des points dans le rond POB changent', [n > 0, z[0] > 657 * u && z[2] < 796 * u && z[1] > 243 * u && z[3] < 363 * u], [true, true]);
    },
  };
  for (const n of (process.argv[2] || 'pannes1,pannes2,pannes3,regles,bouton,reel,ecran,pob,pdf,double').split(',')) { try { await PARTIES[n](); } catch (x) { ko++; console.log(`KO  ${n} :`, x.message.slice(0, 500)); } }
  verif('Aucun appel extérieur (vrai NAS compris)', vraiNas, 0); console.log(ko ? `${ko} KO` : 'TOUT OK'); fs.rmSync(TEMP, { recursive: true, force: true }); await nav.close(); process.exit(ko ? 1 : 0);
})();
