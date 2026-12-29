// Test ciblé et COURT de la v1.66 : avions du profil plus gros (F184), message quand le mot de passe NAS diffère (F183). Faux NAS, tout est INVENTÉ.
// Lancement : outils/nodew.sh tests/v166.test.cjs [profil,telephone,pdf,motdepasse]   ANCIEN_V165 = dossier de la v1.65 (WSLENV=ANCIEN_V165/p)
const fs = require('node:fs'), path = require('node:path');
const { webkit, chromium, demarrerServeur, rendrePdf, FAUX_NAS, FAUX_SYNC, RACINE } = require('./commun.cjs');
let ko = 0, dehors = 0;
const verif = (nom, o, a) => { const ok = JSON.stringify(o) === JSON.stringify(a); if (!ok) ko++; console.log(`${ok ? 'OK' : 'KO'}  ${nom}${ok ? '' : ` : ${JSON.stringify(o)}\n    attendu ${JSON.stringify(a)}`}`); };
const pause = (ms) => new Promise((r) => setTimeout(r, ms)), cap = (n) => path.join(RACINE, 'tests', 'sorties', `v166-${n}.png`), ANCIEN = process.env.ANCIEN_V165 || '';
const IPAD = { viewport: { width: 1080, height: 786 }, deviceScaleFactor: 3, hasTouch: true }, TEL = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true }, PC = { viewport: { width: 1280, height: 800 } };
const PLEINE = { id: 'f0', fdm: '0259/2030', date: '04/01/2030', dep: 'PPPP', arr: 'QQQQ', etape: '1', notes: [], cree: 1, maj: 1, indicatif: '01', altCode: 'RRRR', altDist: '41', altFuel: '205', fl: '250', nm: '1327', tempsVol: '1.0', etd: '0800', eta: '0901', conso: '1046', fuelLdg: '978', fuelTO: '2024', blocDep: '0803', blocArr: '0904', fuelDep: '2100', fuelArr: '1010', pax: '12' };
const VIDE = { ...PLEINE, fl: '', nm: '', tempsVol: '', etd: '', eta: '', altDist: '', altFuel: '', blocDep: '', blocArr: '', fuelDep: '', fuelArr: '', pax: '' };
const URL1 = 'https://script.google.com/macros/s/SCRIPT-FICTIF-DE-TEST-1/exec', CLE1 = 'cle-drive-de-test-fictive-1', AUTRE = 'autre-mot-de-passe-fictif';

(async () => {
  const srv = await demarrerServeur(), BASE = `http://127.0.0.1:${srv.address().port}/`, nav = await webkit.launch(); let chrome = null;
  const appareil = async (o, { ancien = false, pc = false } = {}) => {
    if (pc && !chrome) chrome = await chromium.launch();
    const c = await (pc ? chrome : nav).newContext({ ...o, serviceWorkers: 'block' }); await c.route(/^https:/, (r) => { dehors++; r.abort(); });
    if (ancien) await c.route(`${BASE}**`, (r) => { const u = new URL(r.request().url()).pathname, f = path.join(ANCIEN, u === '/' ? 'index.html' : u); return fs.existsSync(f) ? r.fulfill({ path: f, contentType: /js$/.test(f) ? 'text/javascript' : /css$/.test(f) ? 'text/css' : /html$/.test(f) ? 'text/html' : undefined }) : r.continue(); });
    const p = await c.newPage(); p.setDefaultTimeout(9000); p.on('pageerror', (e) => { if (!/ResizeObserver|Load failed|access control/.test(e.message)) { ko++; console.log('KO  erreur JS :', e.message); } }); await p.goto(BASE); await p.waitForSelector('body[data-pret="1"]'); return p;
  };
  const poser = async (p, f) => { await p.evaluate(async (x) => (await import('./js/stockage.js')).enregistrerFiche(x), f); await p.reload(); await p.waitForSelector('body[data-pret="1"]'); if (/Récap/.test(await p.textContent('#indication'))) await p.click('#btn-prec'); await p.waitForSelector('.profil-avion', { state: 'attached' }); await pause(900); await p.addStyleTag({ content: '.bulle-message, .toast { display: none !important; }' }); };
  const zone = (p) => p.evaluate(() => { const M = document.getElementById('fiche').getScreenCTM(), a = new DOMPoint(130, 225).matrixTransform(M), b = new DOMPoint(672, 470).matrixTransform(M); return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y }; });
  // plus petite distance (unités de la fiche) entre l'encre de chaque avion et le reste du dessin, trait du profil mis à part
  const distances = async (p) => {
    const z = await zone(p), voir = (a, t) => p.evaluate(([x, y]) => { document.querySelectorAll('.profil-avion').forEach((e) => { e.style.visibility = x ? '' : 'hidden'; }); document.querySelectorAll('.profil-trait, #calque-profil circle').forEach((e) => { e.style.visibility = y ? '' : 'hidden'; }); }, [a, t]);
    await voir(false, false); const sans = await p.screenshot({ clip: z }); await voir(true, false); const avec = await p.screenshot({ clip: z }); await voir(true, true);
    return p.evaluate(async ([a, b]) => {
      const [X, Y] = await Promise.all([a, b].map(async (s) => { const i = new Image(); i.src = `data:image/png;base64,${s}`; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); }));
      const W = X.width, H = X.height, u = W / 542, avion = [[], [], []], reste = [];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = (y * W + x) * 4, d = Math.abs(X.data[k] - Y.data[k]) + Math.abs(X.data[k + 1] - Y.data[k + 1]) + Math.abs(X.data[k + 2] - Y.data[k + 2]); if (d > 120) avion[x < W / 3 ? 0 : x < W * 2 / 3 ? 1 : 2].push([x, y]); if (X.data[k] + X.data[k + 1] + X.data[k + 2] < 660) reste.push([x, y]); }
      return avion.map((l) => { const xs = l.map((q) => q[0]), ys = l.map((q) => q[1]), M = 60 * u, x0 = Math.min(...xs.slice(0, 1), xs.reduce((m, v) => Math.min(m, v))), x1 = xs.reduce((m, v) => Math.max(m, v)), y0 = ys.reduce((m, v) => Math.min(m, v)), y1 = ys.reduce((m, v) => Math.max(m, v));
        const pres = reste.filter(([x, y]) => x > x0 - M && x < x1 + M && y > y0 - M && y < y1 + M).filter((_, i) => i % 2 === 0), bord = l.filter((_, i) => i % 3 === 0); let m = 1e9; for (const [x, y] of bord) for (const [s, t] of pres) { const d = (x - s) ** 2 + (y - t) ** 2; if (d < m) m = d; } return +(Math.sqrt(m) / u).toFixed(1); });
    }, [sans.toString('base64'), avec.toString('base64')]);
  };
  const places = (p) => p.evaluate(() => [...document.querySelectorAll('.profil-avion')].map((g) => { const m = g.transform.baseVal.consolidate().matrix, r = g.firstElementChild.ownerSVGElement && g.getBBox(); return { x: +m.e.toFixed(1), y: +m.f.toFixed(1), angle: +(Math.atan2(m.b, m.a) * 180 / Math.PI).toFixed(1), long: +(r.width * Math.hypot(m.a, m.b)).toFixed(1), haut: +(r.height * Math.hypot(m.a, m.b)).toFixed(1) }; }));
  const profil = async (nom, o) => {
    const v = {}; await Promise.all([['avant', true], ['apres', false]].map(async ([quand, ancien]) => {
      if (ancien && !ANCIEN) return; const p = await appareil(o, { ancien }); v[quand] = {};
      for (const [etat, f] of [['pleine', PLEINE], ['vide', VIDE]]) { await poser(p, f); await p.screenshot({ path: cap(`${nom}-${quand}-${etat}`), clip: await zone(p) }); v[quand][etat] = await distances(p); }
      v[quand].places = await places(p); await p.context().close();
    }));
    for (const q of Object.keys(v)) console.log(`      ${nom} ${q} : ${JSON.stringify(v[q])}`);
    const sans = (l) => l.map(({ x, y, angle }) => [x, y, angle]); if (v.avant) verif(`${nom} : mêmes centres et mêmes angles`, sans(v.apres.places), sans(v.avant.places));
    verif(`${nom} : +50 %`, v.apres.places.map((q) => q.long), [60.4, 60.4, 60.4]); verif(`${nom} : rien de touché, cases remplies ou vides (cadres orange)`, [v.apres.pleine, v.apres.vide].flat().every((d) => d >= 1), true);
  };
  const reglages = async (p) => { if (await p.isHidden('#dlg-reglages')) { await p.click('#btn-menu'); await p.click('#btn-reglages'); } }, tour = async (p) => { for (let i = 0; i < 2; i++) await p.evaluate(async () => { const s = await import('./js/synchro.js'); await s.attendreTour(); await s.synchroniser(); }); await pause(60); };
  const connecter = async (p, mdp) => { await reglages(p); await p.fill('#reglage-cle', mdp); await p.click('#reglages-tester'); await p.waitForFunction(() => !document.getElementById('reglages-connecte').hidden); await tour(p); };
  const vu = (p) => p.evaluate(() => { const v = (id) => { const e = document.getElementById(id); return !!e && e.getClientRects().length > 0; }; return [v('drive-mot-de-passe') && [...document.querySelectorAll('#drive-mot-de-passe p')].map((x) => x.textContent), v('drive-retaper'), v('reglage-drive-cle'), v('drive-tester'), v('drive-a-retaper')]; });
  const T1 = 'Cet appareil est connecté au NAS avec un autre mot de passe que tes autres appareils.', T2 = 'Réglages > Déconnexion, puis reconnecte-toi avec le même mot de passe NAS que sur tes autres appareils. La clé Drive arrivera toute seule.';
  const P = {
    profil: () => profil('ipad', IPAD), telephone: () => profil('telephone', TEL),
    async pdf() { // écran seulement : PDF identique
      const r = await Promise.all([true, false].map(async (ancien) => { const p = await appareil(PC, { ancien }), o = await p.evaluate(async (f) => { const { genererPdf } = await import('./js/impression.js'), lire = async (u) => new Uint8Array(await (await fetch(u)).arrayBuffer()); return [...await genererPdf({ PDFLib: window.PDFLib, fontkit: window.fontkit, modele: await lire('modele/modele.pdf'), fiches: [f], lireOctets: lire })]; }, PLEINE).catch((e) => String(e.message)); return o; }));
      if (typeof r[1] === 'string') throw new Error(r[1]); const im = []; for (const [i, o] of r.entries()) { const f = cap(`pdf-${i ? 'apres' : 'avant'}`); await rendrePdf(nav, BASE, Buffer.from(o), f, 1, 2); im.push(fs.readFileSync(f)); } verif('PDF identique à la v1.65 (tous les pixels)', im[0].equals(im[1]), true);
    },
    async motdepasse() {
      FAUX_SYNC.remettre(); FAUX_NAS.cle2 = AUTRE; const A = await appareil(PC, { pc: true }); await connecter(A, FAUX_NAS.cle); await A.fill('#reglage-drive-url', URL1); await A.fill('#reglage-drive-cle', CLE1); await A.click('#reglages-enregistrer'); await tour(A);
      for (const [nom, o, pc] of [['pc', PC, true], ['ipad', IPAD, false], ['telephone', TEL, false]]) {
        const B = await appareil(o, { pc }); await connecter(B, AUTRE); await reglages(B);
        verif(`${nom} : Réglages : message, lien discret, champs cachés`, await vu(B), [[T1, T2], true, false, false, false]); await B.locator('.reglages-drive').scrollIntoViewIfNeeded(); await B.screenshot({ path: cap(`mdp-reglages-${nom}`) });
        await B.click('#drive-retaper'); verif('… lien touché : adresse et clé à taper, dessous', await vu(B), [[T1, T2], false, true, true, false]); await B.click('#reglages-fermer');
        await B.click('#btn-menu'); const diag = await B.textContent('#etat-drive'); await B.click('#menu-importer'); const im = await B.evaluate(() => [[...document.querySelectorAll('#drive-etat span')].map((x) => x.textContent), document.querySelector('#drive-etat button').textContent, document.querySelector('#dlg-import .dialogue').scrollWidth <= document.querySelector('#dlg-import .dialogue').clientWidth]);
        verif('… Import. mission : même message et bouton', [/refusé \(mot de passe NAS différent/.test(diag), im], [true, [[T1, T2], 'Ouvrir les Réglages', true]]); await B.screenshot({ path: cap(`mdp-import-${nom}`) });
        await B.click('#drive-etat button'); verif('… bouton : Réglages ouverts, champs de nouveau cachés', [await B.isVisible('#dlg-reglages'), await B.isHidden('#dlg-import'), (await vu(B))[2]], [true, true, false]);
        await B.click('#reglages-deconnexion'); await B.click('#confirmer-oui'); await pause(150); verif('… déconnecté : ne se dit plus connecté', (await vu(B))[0], ['Clé Drive pas encore lisible sur cet appareil.', 'Connecte-toi au NAS avec le même mot de passe NAS que sur tes autres appareils. La clé Drive arrivera toute seule.']);
        await connecter(B, FAUX_NAS.cle); verif('… même mot de passe NAS : clé arrivée seule, message parti', [await vu(B), await B.isVisible('#drive-connecte')], [[false, false, false, true, false], true]);
        const fuite = await B.evaluate((l) => l.some((x) => document.documentElement.outerHTML.includes(x)), [URL1, CLE1, AUTRE]); verif('… ni adresse, ni clé, ni mot de passe à l’écran', fuite, false); await B.context().close();
      }
      FAUX_NAS.cle2 = '';
    },
  };
  for (const x of (process.argv[2] || 'profil,telephone,pdf,motdepasse').split(',')) { try { await P[x](); } catch (er) { ko++; console.log(`KO  ${x} : ${String(er.message).slice(0, 400)}`); } }
  verif('Aucun appel au vrai NAS ni à Google', dehors, 0);
  await nav.close(); if (chrome) await chrome.close(); console.log(ko ? `${ko} KO` : 'TOUT OK'); process.exit(ko ? 1 : 0);
})();
