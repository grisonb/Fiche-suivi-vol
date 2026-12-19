// Test ciblé et COURT de la v1.16 : F62 bis (gestes de la visionneuse gérés par l'appli), F61 bis (place libre la plus
// haute pour une nouvelle note), F73 (« Coller sur toutes les fiches » retiré) + contrôle rapide import / Carnet / PDF.
// Gestes :
//   - Chromium mobile (moteur de Chrome Android) : VRAIS gestes tactiles du navigateur (CDP Input.dispatchTouchEvent :
//     1 doigt, 2 doigts, double-tap, appui long), avec touch-action et tout le chemin du navigateur ;
//   - WebKit (moteur de Safari) : Playwright n'y sait pas poser deux vrais doigts : la logique est vérifiée par des
//     événements pointer à deux doigts (même suite que sur iPad) ; un doigt et l'appui long par la souris.
// Tous les PDF sont FICTIFS. Captures dans tests/sorties/v116-*.png. Faux NAS local seulement.
// Lancement : outils/nodew.sh tests/v116.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, RACINE, FAUX_NAS } = require('./commun.cjs');
const { fabriquerFdm } = require('./fausse-fdm.cjs');
const PW = process.env.PW_CHEMIN || path.join(process.env.LOCALAPPDATA || '', 'Temp', 'npf-webkit', 'node_modules', 'playwright');
const { chromium } = require(PW);

const SORTIES = path.join(RACINE, 'tests', 'sorties');
fs.mkdirSync(SORTIES, { recursive: true });
let ko = 0;
const verif = (nom, obtenu, attendu) => {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (!ok) ko++;
  console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`);
};
const vrai = (nom, cond, detail = '') => verif(nom + (detail ? ` [${detail}]` : ''), !!cond, true);
const UA_IPAD = 'Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1';
const UA_ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
const fichier = (name, octets) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from(octets) });
async function fauxLog({ dep, arr, etd, eta }) {
  const d = await PDFLib.PDFDocument.create();
  const p = d.addPage([612, 792]);
  const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const t = (s, x, y) => p.drawText(s, { x, y, size: 9, font: f });
  t(`${dep} — ${arr} (Mar 11, 2030) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
  t('ETE', 18, 724); t('0h50m', 18, 712); t('Distance', 65, 724); t('260NM', 65, 712);
  t('ETD', 246, 724); t(`${etd}Z`, 246, 712); t('ETA', 300, 724); t(`${eta}Z`, 300, 712);
  t('Altitude', 544, 724); t('FL170', 544, 712);
  return fichier(`log-fictif-${dep}-${arr}.pdf`, await d.save());
}

async function ouvrir(pg, BASE) {
  await pg.goto(BASE);
  await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
}
async function testGestes(pg) {
  if (await pg.isHidden('#menu')) await pg.click('#btn-menu');
  await pg.click('#btn-reglages');
  await pg.waitForSelector('#dlg-reglages:not([hidden])');
  await pg.click('#reglages-test-gestes');
  await pg.waitForSelector('#visionneuse-defile[data-pret="1"]', { timeout: 20000 });
  await pg.waitForTimeout(300);
}
const vue = (pg) => pg.evaluate(() => { const v = document.getElementById('visionneuse').dataset; return { zoom: +v.zoom, x: +v.x, y: +v.y }; });
const mot = (pg, debut) => pg.evaluate((debut) => {
  const sp = [...document.querySelectorAll('.vis-texte span')].find((s) => s.textContent.startsWith(debut));
  const r = sp.getBoundingClientRect(); return { x: Math.round(r.left + 8), y: Math.round(r.top + r.height / 2), l: r.width };
}, debut);
// Point du plan (à 100 %) sous un point de l'écran.
const sous = (pg, x, y) => pg.evaluate(([x, y]) => {
  const r = document.getElementById('visionneuse-defile').getBoundingClientRect(); const v = document.getElementById('visionneuse').dataset;
  const z = +v.zoom / 100; return { ux: (x - r.left + +v.x) / z, uy: (y - r.top + +v.y) / z };
}, [x, y]);
// Netteté : pixels de l'image (tuile ou page) par pixel CSS affiché, pour la page 1.
const nettete = (pg) => pg.evaluate(() => {
  const b = document.querySelector('.vis-page[data-page="1"]');
  const t = b.querySelector('.vis-tuile');
  if (t) return { tuile: true, ratio: +(t.width / t.getBoundingClientRect().width).toFixed(2) };
  const i = b.querySelector('img'); return { tuile: false, ratio: +(i.naturalWidth / i.getBoundingClientRect().width).toFixed(2) };
});

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const NAS = BASE + 'faux-nas';

  // ===== F62 bis : Chromium mobile, vrais gestes tactiles =====
  const nc = await chromium.launch();
  const cc = await nc.newContext({ viewport: { width: 412, height: 860 }, deviceScaleFactor: 2.6, isMobile: true, hasTouch: true, userAgent: UA_ANDROID, serviceWorkers: 'block' });
  const pc = await cc.newPage();
  pc.on('pageerror', (e) => { ko++; console.log('KO  erreur JavaScript (Chromium) :', e.message); });
  await ouvrir(pc, BASE);
  await testGestes(pc);
  verif('Réglages → « Test gestes » : PDF fictif de 3 pages ouvert', [await pc.textContent('#visionneuse-titre'), (await pc.textContent('#visionneuse-info')).trim()], ['Test gestes (PDF fictif)', '3 pages']);
  verif('Zone des pages : aucun geste natif (touch-action: none)', await pc.$eval('#visionneuse-defile', (d) => getComputedStyle(d).touchAction), 'none');
  const cdp = await cc.newCDPSession(pc);
  const touche = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1 })) });
  // arret : le doigt s'arrête avant d'être levé (pas d'élan)
  const glisser = async (x0, y0, x1, y1, n = 12, ms = 16, arret = false) => {
    await touche('touchStart', [[x0, y0]]);
    for (let i = 1; i <= n; i++) { await touche('touchMove', [[x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]]); await pc.waitForTimeout(ms); }
    if (arret) await pc.waitForTimeout(150);
    await touche('touchEnd', []);
  };
  const pincer = async (cx, cy, d0, d1, n = 16) => {
    await touche('touchStart', [[cx - d0 / 2, cy]]); await pc.waitForTimeout(30);
    await touche('touchStart', [[cx - d0 / 2, cy], [cx + d0 / 2, cy]]);
    for (let i = 1; i <= n; i++) { const d = d0 + ((d1 - d0) * i) / n; await touche('touchMove', [[cx - d / 2, cy], [cx + d / 2, cy]]); await pc.waitForTimeout(16); }
    await touche('touchEnd', []);
  };
  const tap = async (x, y) => { await touche('touchStart', [[x, y]]); await pc.waitForTimeout(40); await touche('touchEnd', []); };

  // un doigt : défilement des pages (lent, puis rapide = élan)
  let v0 = await vue(pc);
  await glisser(200, 700, 200, 400, 12, 40, true);
  await pc.waitForTimeout(300);
  let v1 = await vue(pc);
  vrai('Un doigt : la page défile sous le doigt (≈ 300 px)', Math.abs(v1.y - v0.y - 300) <= 12 && v1.zoom === 100, `y ${v0.y} → ${v1.y}`);
  await glisser(200, 700, 200, 500, 5, 10);
  const juste = (await vue(pc)).y;
  await pc.waitForTimeout(900);
  const apresElan = (await vue(pc)).y;
  vrai('Un doigt rapide : la page continue sur son élan puis s’arrête', apresElan > juste + 40, `y ${juste} → ${apresElan}`);
  // retour en haut
  await glisser(200, 200, 200, 800, 6, 16); await glisser(200, 200, 200, 800, 6, 16); await pc.waitForTimeout(1200);

  // deux doigts, dont le 1er posé sur du texte
  const alpha = await mot(pc, 'MOTS A SELECTIONNER');
  const cx = 206, cy = alpha.y;
  const avant = await sous(pc, cx, cy);
  await pincer(cx, cy, 60, 220);
  await pc.waitForTimeout(150);
  const vz = await vue(pc);
  const apres = await sous(pc, cx, cy);
  vrai('Deux doigts (le 1er sur du texte) : zoom ≈ 367 %, le point entre les doigts reste entre les doigts', Math.abs(vz.zoom - 367) <= 6 && Math.abs(apres.ux - avant.ux) < 3 && Math.abs(apres.uy - avant.uy) < 3, `zoom ${vz.zoom} ; point ${avant.ux.toFixed(1)},${avant.uy.toFixed(1)} → ${apres.ux.toFixed(1)},${apres.uy.toFixed(1)}`);
  await pc.waitForFunction(() => document.getElementById('visionneuse-defile').dataset.net === document.getElementById('visionneuse').dataset.zoom, null, { timeout: 15000 });
  const n1 = await nettete(pc);
  vrai('Après le zoom : page redessinée nette (2 px d’image par px affiché)', n1.ratio >= 1.95, JSON.stringify(n1));
  verif('Pas de zoom natif de la page de l’appli', await pc.evaluate(() => visualViewport.scale), 1);
  await pincer(cx, cy, 80, 300);
  await pc.waitForTimeout(150);
  verif('Deux doigts : plafond 500 %', (await vue(pc)).zoom, 500);
  await pc.waitForFunction(() => document.getElementById('visionneuse-defile').dataset.net === '500', null, { timeout: 15000 });
  const n2 = await nettete(pc);
  vrai('500 % : partie visible redessinée nette (tuile en pleine définition)', n2.tuile && n2.ratio >= 1.95, JSON.stringify(n2));
  await pc.screenshot({ path: path.join(SORTIES, 'v116-android-500.png') });
  // un doigt sur la page zoomée : déplacement dans les deux sens
  v0 = await vue(pc);
  await glisser(300, 500, 150, 400, 10, 40, true);
  await pc.waitForTimeout(200);
  v1 = await vue(pc);
  vrai('Un doigt à 500 % : la page zoomée suit le doigt (gauche et haut)', Math.abs(v1.x - v0.x - 150) <= 10 && Math.abs(v1.y - v0.y - 100) <= 10, `${v0.x},${v0.y} → ${v1.x},${v1.y}`);
  await pincer(206, 430, 300, 40);
  await pc.waitForTimeout(150);
  verif('Deux doigts : plancher 100 % (page entière en largeur)', [(await vue(pc)).zoom, (await vue(pc)).x], [100, 0]);
  // double-tap
  const p2 = await mot(pc, 'MOTS A SELECTIONNER');
  const s0 = await sous(pc, p2.x + 60, p2.y);
  await tap(p2.x + 60, p2.y); await pc.waitForTimeout(90); await tap(p2.x + 60, p2.y);
  await pc.waitForTimeout(500);
  const s1 = await sous(pc, p2.x + 60, p2.y);
  vrai('Double-tap : 250 % à l’endroit touché', (await vue(pc)).zoom === 250 && Math.abs(s1.ux - s0.ux) < 3 && Math.abs(s1.uy - s0.uy) < 3, `zoom ${(await vue(pc)).zoom}`);
  await tap(p2.x + 60, p2.y); await pc.waitForTimeout(90); await tap(p2.x + 60, p2.y);
  await pc.waitForTimeout(500);
  verif('Double-tap de nouveau : retour à 100 %', (await vue(pc)).zoom, 100);
  // appui long = sélection (à 100 % puis à 250 %)
  for (const niveau of [100, 250]) {
    if (niveau === 250) { await pincer(206, 430, 300, 40); await pc.waitForTimeout(200); const q = await mot(pc, 'MOTS A SELECTIONNER'); await tap(q.x, q.y); await pc.waitForTimeout(90); await tap(q.x, q.y); await pc.waitForTimeout(600); }
    const m = await mot(pc, 'MOTS A SELECTIONNER');
    const vy = (await vue(pc)).y;
    await touche('touchStart', [[m.x, m.y]]); await pc.waitForTimeout(750);
    for (let i = 1; i <= 6; i++) { await touche('touchMove', [[m.x + i * 25 * niveau / 100, m.y]]); await pc.waitForTimeout(16); }
    await touche('touchEnd', []); await pc.waitForTimeout(200);
    const sel = await pc.evaluate(() => [String(getSelection()), !document.getElementById('vis-selection').hidden]);
    vrai(`Appui long à ${niveau} % : mot sélectionné, glisser étend la sélection (la page ne bouge pas), « Copier » proposé`, /^MOTS A/.test(sel[0]) && sel[1] && (await vue(pc)).y === vy, JSON.stringify(sel));
    if (niveau === 100) await pc.screenshot({ path: path.join(SORTIES, 'v116-android-selection.png') });
    await pincer(206, 430, 60, 90);
    verif(`Pincement à ${niveau} % : retire la sélection`, await pc.evaluate(() => document.getElementById('vis-selection').hidden), true);
  }
  await nc.close();

  // ===== F62 bis : WebKit (moteur de Safari), iPad paysage =====
  const nav = await webkit.launch();
  const ctxI = await nav.newContext({ viewport: { width: 1080, height: 810 }, deviceScaleFactor: 2, hasTouch: true, userAgent: UA_IPAD, serviceWorkers: 'block' });
  await ctxI.clock.install({ time: new Date() });
  const pI = await ctxI.newPage();
  pI.on('pageerror', (e) => { if (/faux-nas\/.*access control/.test(e.message)) return; ko++; console.log('KO  erreur JavaScript (WebKit) :', e.message); });
  await ouvrir(pI, BASE);
  await pI.evaluate(() => { window.__pp = ''; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__pp = t; }, readText: async () => window.__pp } }); });
  await testGestes(pI);
  verif('WebKit : zone des pages sans geste natif (touch-action: none)', await pI.$eval('#visionneuse-defile', (d) => getComputedStyle(d).touchAction), 'none');
  // deux doigts par événements pointer (touch), 1er doigt sur du texte
  const pointer = (type, id, x, y) => pI.evaluate(([type, id, x, y]) => {
    const d = document.getElementById('visionneuse-defile');
    d.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: x, clientY: y, bubbles: true, cancelable: true }));
  }, [type, id, x, y]);
  const mI = await mot(pI, 'MOTS A SELECTIONNER');
  const aI = await sous(pI, 540, mI.y);
  await pointer('pointerdown', 1, 500, mI.y); await pointer('pointerdown', 2, 580, mI.y);
  for (let i = 1; i <= 10; i++) { await pointer('pointermove', 1, 500 - i * 10, mI.y); await pointer('pointermove', 2, 580 + i * 10, mI.y); }
  await pointer('pointerup', 1, 400, mI.y); await pointer('pointerup', 2, 680, mI.y);
  const bI = await sous(pI, 540, mI.y);
  vrai('WebKit : deux doigts → zoom 350 %, centré entre les doigts', (await vue(pI)).zoom === 350 && Math.abs(bI.ux - aI.ux) < 2 && Math.abs(bI.uy - aI.uy) < 2, JSON.stringify(await vue(pI)));
  await pI.waitForFunction(() => document.getElementById('visionneuse-defile').dataset.net === '350', null, { timeout: 15000 });
  const nI = await nettete(pI);
  vrai('WebKit : après le zoom, page nette (2 px d’image par px affiché)', nI.ratio >= 1.95, JSON.stringify(nI));
  await pI.screenshot({ path: path.join(SORTIES, 'v116-ipad-350.png') });
  // un doigt (souris = même chemin pointer) : déplacement
  let w0 = await vue(pI);
  await pI.mouse.move(600, 500); await pI.mouse.down(); await pI.mouse.move(400, 300, { steps: 8 }); await pI.waitForTimeout(150); await pI.mouse.up();
  await pI.waitForTimeout(100);
  let w1 = await vue(pI);
  vrai('WebKit : un doigt déplace la page zoomée', Math.abs(w1.x - w0.x - 200) <= 4 && Math.abs(w1.y - w0.y - 200) <= 4, `${w0.x},${w0.y} → ${w1.x},${w1.y}`);
  // double-tap (deux touchers rapides)
  await pI.mouse.click(540, 400); await pI.waitForTimeout(80); await pI.mouse.click(540, 400);
  await pI.waitForTimeout(500);
  verif('WebKit : double-tap à 350 % → 100 %', (await vue(pI)).zoom, 100);
  await pI.mouse.click(540, 400); await pI.waitForTimeout(80); await pI.mouse.click(540, 400);
  await pI.waitForTimeout(500);
  verif('WebKit : double-tap → 250 %', (await vue(pI)).zoom, 250);
  await pI.mouse.click(540, 400); await pI.waitForTimeout(80); await pI.mouse.click(540, 400); await pI.waitForTimeout(500);
  // appui long + glisser + Copier
  const mL = await mot(pI, 'MOTS A SELECTIONNER');
  await pI.mouse.move(mL.x, mL.y); await pI.mouse.down(); await pI.waitForTimeout(750);
  await pI.mouse.move(mL.x + 120, mL.y, { steps: 6 }); await pI.mouse.up(); await pI.waitForTimeout(200);
  const selI = await pI.evaluate(() => String(getSelection()));
  await pI.tap('#vis-copier');
  vrai('WebKit : appui long, glisser, « Copier » → presse-papiers', /^MOTS A S/.test(selI) && /^MOTS A S/.test(await pI.evaluate(() => window.__pp)), selI);
  // Ctrl + molette (PC)
  await pI.mouse.move(540, 400);
  await pI.keyboard.down('Control'); await pI.mouse.wheel(0, -100); await pI.keyboard.up('Control');
  await pI.waitForTimeout(400);
  vrai('PC : Ctrl + molette zoome', (await vue(pI)).zoom > 150, JSON.stringify(await vue(pI)));
  await pI.click('#vis-fermer');

  // ===== F73, F61 bis =====
  verif('F73 : plus de bouton « Coller sur toutes les fiches »', await pI.evaluate(() => [!!document.getElementById('note-coller-toutes'), /Coller sur toutes/.test(document.body.innerHTML), !!document.getElementById('note-coller')]), [false, false, true]);
  const place = (notes) => pI.evaluate(async (notes) => { const m = await import('./js/notes-ui.js'); const p = m.placeNouvelle(notes); return [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]; }, notes);
  const N = (x, y, l, h) => ({ id: `n${x}-${y}`, x, y, l, h, runs: [] });
  verif('F61 bis : aucune note → en haut à gauche', await place([]), [10, 632]);
  verif('F61 bis : une note en haut à DROITE → en haut à gauche, à côté', await place([N(500, 632, 300, 40)]), [10, 632]);
  verif('F61 bis : trou entre deux notes à gauche → dans le trou (sous la 1re + 8)', await place([N(10, 632, 200, 30), N(10, 760, 200, 30)]), [10, 670]);
  verif('F61 bis : trou trop petit → sous la note suivante', await place([N(10, 632, 200, 30), N(10, 680, 200, 30)]), [10, 718]);
  verif('F61 bis : note à gauche + note plus bas à droite → juste sous celle de gauche', await place([N(10, 632, 200, 30), N(400, 640, 300, 200)]), [10, 670]);
  const pleine = await place([N(10, 632, 807, 518)]);
  verif('F61 bis : page pleine → au plus bas imprimable, jamais dessous', [pleine[0], pleine[1] <= 1150 - 24 && pleine[1] >= 1100], [10, true]);

  // ===== Contrôle rapide : import, notes dans l'appli, Carnet, PDF =====
  await pI.setInputFiles('#choix-fichiers', [
    await fauxLog({ dep: 'PPPP', arr: 'QQQQ', etd: '0830', eta: '0920' }),
    await fauxLog({ dep: 'QQQQ', arr: 'PPPP', etd: '1000', eta: '1050' }),
    fichier('FDM fictive.pdf', await fabriquerFdm(PDFLib, { numero: '00246/2030', date: '11/03/2030', etapes: [{ dep: 'PPPP', arr: 'QQQQ', pil: 'KLM', obs: '', depart: '08:30', arrivee: '09:20' }] })),
  ]);
  await pI.waitForFunction(() => /\/ 2$/.test(document.getElementById('indication').textContent), null, { timeout: 30000 });
  verif('Import : 2 fiches', (await pI.textContent('#indication')).trim().slice(-5), '1 / 2'.replace('1', (await pI.textContent('#indication')).trim().slice(-5, -4)));
  await pI.evaluate(() => { const p = document.getElementById('btn-prec'); while (!p.disabled) p.click(); });
  const ecran = (x, y) => pI.evaluate(([x, y]) => {
    const sc = document.getElementById('scene'); let r = document.getElementById('fiche').getBoundingClientRect(); const k = r.width / 827;
    const sr = sc.getBoundingClientRect(); const ye = r.top + y * k;
    if (ye < sr.top + 60 || ye > sr.bottom - 60) sc.scrollTop += ye - (sr.top + sr.height / 2);
    r = document.getElementById('fiche').getBoundingClientRect(); return { x: r.left + x * k, y: r.top + y * k };
  }, [x, y]);
  const appuiLong = async (p) => { await pI.mouse.move(p.x, p.y); await pI.mouse.down(); await pI.waitForTimeout(750); await pI.mouse.up(); await pI.waitForTimeout(300); };
  const notes = () => pI.evaluate(() => new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => { const q = r.result.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => { ok(q.result.filter((f) => !f.type).sort((a, b) => a.etd.localeCompare(b.etd))[0].notes.map((n) => [n.runs.map((x) => x.t).join(''), Math.round(n.x), Math.round(n.y)])); r.result.close(); }; }; }));
  for (const t of ['Note A', 'Note B']) { await appuiLong(await ecran(500, 900)); await pI.keyboard.type(t); await pI.click('#note-termine'); await pI.waitForTimeout(300); }
  // Note A supprimée : la place du haut se libère → la nouvelle note y va (et pas sous Note B)
  await appuiLong(await ecran(30, 640));
  await pI.click('#note-supprimer'); await pI.waitForSelector('#dlg-confirmer:not([hidden])'); await pI.click('#confirmer-oui'); await pI.waitForTimeout(300);
  await appuiLong(await ecran(600, 1000)); await pI.keyboard.type('Note C'); await pI.click('#note-termine'); await pI.waitForTimeout(300);
  const nn = await notes();
  verif('F61 bis dans l’appli : place du haut libérée → la nouvelle note y va', nn.map((n) => [n[0], n[1], n[2]]).sort((a, b) => a[2] - b[2]).map((n) => [n[0], n[1], n[2]])[0], ['Note C', 10, 632]);
  // Coller : copie de Note C → première place libre (ni sur C, ni sur B)
  await appuiLong(await ecran(30, 640));
  await pI.click('#note-copier'); await pI.click('#note-coller'); await pI.waitForTimeout(500);
  const nc2 = await notes();
  const colle = nc2.filter((n) => n[0] === 'Note C').sort((a, b) => a[2] - b[2])[1];
  const b = nc2.find((n) => n[0] === 'Note B');
  vrai('F61 bis « Coller » : copie à gauche, à la première place libre (ici sous Note B, pas de chevauchement)', colle && colle[1] === 10 && colle[2] > b[2], JSON.stringify(nc2));
  await pI.screenshot({ path: path.join(SORTIES, 'v116-ipad-notes.png') });
  // Carnet (faux NAS)
  if (await pI.isHidden('#menu')) await pI.click('#btn-menu');
  await pI.click('#btn-reglages'); await pI.waitForSelector('#dlg-reglages:not([hidden])');
  await pI.screenshot({ path: path.join(SORTIES, 'v116-ipad-reglages.png') });
  await pI.evaluate((a) => { window.__adresseNasTest = a; }, NAS); /* v1.37 : adresse du NAS intégrée (faux NAS) */ await pI.fill('#reglage-cle', FAUX_NAS.cle);
  await pI.click('#reglages-tester');
  await pI.waitForFunction(() => { const p = document.querySelector('#reglages-test'); return p.textContent && p.dataset.etat !== 'en-cours'; }, null, { timeout: 40000 });
  if (await pI.isVisible('#dlg-reglages')) await pI.click('#reglages-fermer');
  const z = async (cle, v) => { await pI.$eval(`#calque-zones rect[data-cle="${cle}"]`, (r) => r.scrollIntoView({ block: 'center' })); await pI.click(`#calque-zones rect[data-cle="${cle}"]`); await pI.waitForSelector('#dlg-saisie:not([hidden])'); await pI.fill('#saisie-valeur', v); await pI.click('#saisie-valider'); await pI.waitForSelector('#dlg-saisie', { state: 'hidden' }); };
  await z('blocDep', '0834'); await z('blocArr', '0921');
  if (await pI.isHidden('#menu')) await pI.click('#btn-menu');
  await pI.click('#btn-carnet'); await pI.waitForSelector('#dlg-carnet:not([hidden])');
  await pI.fill('#carnet-avion', '999'); await pI.fill('#carnet-copi', 'ABC'); await pI.fill('#carnet-mission', 'Mission fictive');
  await pI.dispatchEvent('#carnet-mission', 'input'); await pI.waitForTimeout(200);
  await pI.click('#carnet-envoyer');
  await pI.waitForFunction(() => { const e = document.querySelector('#carnet-etat').textContent; return /Carnet de vol|impossible|refus/i.test(e) && !/Envoi/.test(e); }, null, { timeout: 30000 });
  vrai('Carnet de vol : vol envoyé au faux NAS', Object.keys(FAUX_NAS.vols).length === 1, await pI.textContent('#message'));
  if (await pI.isVisible('#dlg-carnet')) await pI.click('#carnet-fermer');
  // PDF
  if (await pI.isHidden('#menu')) await pI.click('#btn-menu');
  await pI.click('#btn-pdf');
  await pI.waitForSelector('#dlg-pdf:not([hidden])', { timeout: 30000 });
  verif('PDF à imprimer : prêt (2 fiches, 1 feuille)', /2 fiche\(s\) sur 1 feuille/.test(await pI.textContent('#pdf-texte')), true);
  // le LOG s'ouvre dans la nouvelle visionneuse
  await pI.click('#pdf-fermer').catch(() => {});
  if (await pI.isVisible('#dlg-pdf')) await pI.evaluate(() => { document.getElementById('dlg-pdf').hidden = true; });
  await pI.click('#btn-log');
  await pI.waitForSelector('#visionneuse-defile[data-pret="1"]', { timeout: 20000 });
  verif('LOG : ouvert dans la visionneuse (zoom 100 %)', (await vue(pI)).zoom, 100);

  await nav.close();
  srv.close();
  console.log(ko ? `\n${ko} KO` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
