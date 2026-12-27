// Test ciblé et COURT de la v1.17 : F74 (zoom de la FICHE géré par l'appli), F75 (estimation fine en Patrick Hand),
// F76 (petit « H » remonté en exposant) + vérification que le zoom de la visionneuse (v1.16) marche toujours et
// contrôle rapide import / Carnet / PDF.
// Gestes :
//   - Chromium mobile (moteur de Chrome Android) : VRAIS gestes tactiles du navigateur (CDP Input.dispatchTouchEvent) ;
//   - WebKit (moteur de Safari) : deux doigts et défilement par événements pointer « touch » (Playwright ne sait pas y
//     poser deux vrais doigts) ; appui long par la souris.
// Tous les PDF sont FICTIFS. Captures dans tests/sorties/v117-*.png. Faux NAS local seulement.
// Lancement : outils/nodew.sh tests/v117.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, RACINE, FAUX_NAS } = require('./commun.cjs');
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
const LOGS = () => Promise.all([fauxLog({ dep: 'PPPP', arr: 'QQQQ', etd: '0830', eta: '0920' }), fauxLog({ dep: 'QQQQ', arr: 'PPPP', etd: '1000', eta: '1050' })]);

async function ouvrir(pg, BASE) {
  await pg.goto(BASE);
  await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
}
async function importer(pg) {
  await pg.setInputFiles('#choix-fichiers', await LOGS());
  await pg.waitForFunction(() => /\/ 2$/.test(document.getElementById('indication').textContent), null, { timeout: 30000 });
  await pg.evaluate(() => { const p = document.getElementById('btn-prec'); while (!p.disabled) p.click(); });
  await pg.waitForTimeout(300);
}
const zoomFiche = (pg) => pg.evaluate(() => +(document.getElementById('page').dataset.zoom || 100));
// Point de la fiche (unités 827) sous un point de l'écran.
const sous = (pg, x, y) => pg.evaluate(([x, y]) => { const r = document.getElementById('fiche').getBoundingClientRect(); const k = r.width / 827; return { ux: (x - r.left) / k, uy: (y - r.top) / k }; }, [x, y]);
// Point de l'écran d'un point de la fiche, la fiche défilée (dans les deux sens) pour qu'il soit au milieu.
const ecran = (pg, ux, uy) => pg.evaluate(([ux, uy]) => {
  const sc = document.getElementById('scene'); let r = document.getElementById('fiche').getBoundingClientRect(); const k = r.width / 827;
  const s = sc.getBoundingClientRect();
  sc.scrollLeft += r.left + ux * k - (s.left + s.width / 2);
  sc.scrollTop += r.top + uy * k - (s.top + s.height / 2);
  r = document.getElementById('fiche').getBoundingClientRect(); return { x: r.left + ux * k, y: r.top + uy * k };
}, [ux, uy]);
const defil = (pg) => pg.evaluate(() => { const s = document.getElementById('scene'); return { x: s.scrollLeft, y: s.scrollTop }; });
const notesFiche = (pg) => pg.evaluate(() => new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => { const q = r.result.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => { ok(q.result.filter((f) => !f.type).sort((a, b) => a.etd.localeCompare(b.etd))[0].notes.map((n) => ({ t: n.runs.map((x) => x.t).join(''), x: Math.round(n.x), y: Math.round(n.y), l: Math.round(n.l) }))); r.result.close(); }; }; }));
const valeur = (pg, cle) => pg.evaluate((cle) => new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => { const q = r.result.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => { ok(q.result.filter((f) => !f.type).sort((a, b) => a.etd.localeCompare(b.etd))[0][cle]); r.result.close(); }; }; }), cle);

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const NAS = BASE + 'faux-nas';

  // ===== F74 : Chromium mobile (téléphone), vrais gestes tactiles =====
  const nc = await chromium.launch();
  const cc = await nc.newContext({ viewport: { width: 412, height: 860 }, deviceScaleFactor: 2.6, isMobile: true, hasTouch: true, userAgent: UA_ANDROID, serviceWorkers: 'block' });
  const pc = await cc.newPage();
  pc.on('pageerror', (e) => { ko++; console.log('KO  erreur JavaScript (Chromium) :', e.message); });
  await ouvrir(pc, BASE);
  await importer(pc);
  verif('Fiche : aucun geste natif (touch-action: none)', await pc.$eval('#scene', (d) => getComputedStyle(d).touchAction), 'none');
  const cdp = await cc.newCDPSession(pc);
  const touche = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1 })) });
  const glisser = async (x0, y0, x1, y1, n = 12, ms = 30, arret = true) => {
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
    await pc.waitForTimeout(200);
  };
  const tap = async (x, y) => { await touche('touchStart', [[x, y]]); await pc.waitForTimeout(40); await touche('touchEnd', []); };
  const appuiLong = async (p) => { await touche('touchStart', [[p.x, p.y]]); await pc.waitForTimeout(750); await touche('touchEnd', []); await pc.waitForTimeout(300); };

  const largeur100 = await pc.$eval('#fiche', (f) => f.getBoundingClientRect().width);
  // deux doigts sur la case « bloc départ » (1er doigt posé sur une case à taper)
  let c = await ecran(pc, 300, 440);
  let avant = await sous(pc, c.x, c.y);
  await pincer(c.x, c.y, 60, 150);
  let z = await zoomFiche(pc);
  let apres = await sous(pc, c.x, c.y);
  vrai('Deux doigts : zoom 250 %, le point entre les doigts reste entre les doigts', Math.abs(z - 250) <= 3 && Math.abs(apres.ux - avant.ux) < 2 && Math.abs(apres.uy - avant.uy) < 2, `zoom ${z} ; ${avant.ux.toFixed(1)},${avant.uy.toFixed(1)} → ${apres.ux.toFixed(1)},${apres.uy.toFixed(1)}`);
  vrai('La fiche est redessinée à la nouvelle largeur (SVG net, pas une image agrandie)', Math.abs(await pc.$eval('#fiche', (f) => f.getBoundingClientRect().width) - largeur100 * z / 100) < 3 && await pc.$eval('#page', (p) => p.style.transform === ''));
  verif('Pas de zoom natif de la page de l’appli', await pc.evaluate(() => visualViewport.scale), 1);
  verif('Pincement sans rien ouvrir (ni saisie, ni note)', await pc.evaluate(() => [document.getElementById('dlg-saisie').hidden, !document.querySelector('.editeur-note')]), [true, true]);
  // un doigt : déplacement dans les deux sens
  let d0 = await defil(pc);
  await glisser(300, 600, 150, 450);
  await pc.waitForTimeout(200);
  let d1 = await defil(pc);
  vrai('Un doigt à 250 % : la fiche suit le doigt (gauche et haut)', Math.abs(d1.x - d0.x - 150) <= 12 && Math.abs(d1.y - d0.y - 150) <= 12, `${d0.x},${d0.y} → ${d1.x},${d1.y}`);
  verif('Glisser n’ouvre aucune case, ne change pas d’étape', await pc.evaluate(() => [document.getElementById('dlg-saisie').hidden, document.getElementById('indication').textContent]), [true, 'Étape 1 / 2']);
  // balayage horizontal rapide à 250 % : déplace, ne change pas d'étape
  await glisser(350, 500, 100, 500, 5, 10, false);
  await pc.waitForTimeout(900);
  verif('Balayage à 250 % : pas de changement d’étape', (await pc.textContent('#indication')).trim(), 'Étape 1 / 2');
  // double-tap : pas de zoom
  c = await ecran(pc, 600, 700);
  await tap(c.x, c.y); await pc.waitForTimeout(90); await tap(c.x, c.y); await pc.waitForTimeout(500);
  verif('Double-tap : le zoom ne change pas', await zoomFiche(pc), z);
  // toucher une case à 250 % → saisie
  c = await ecran(pc, 244, 455);
  await tap(c.x, c.y);
  await pc.waitForSelector('#dlg-saisie:not([hidden])', { timeout: 3000 }).catch(() => {});
  verif('250 % : toucher la case « bloc départ » ouvre la saisie', await pc.evaluate(() => !document.getElementById('dlg-saisie').hidden), true);
  if (await pc.isVisible('#dlg-saisie')) { await pc.fill('#saisie-valeur', '0834'); await pc.click('#saisie-valider'); await pc.waitForSelector('#dlg-saisie', { state: 'hidden' }); }
  verif('250 % : heure tapée enregistrée', await valeur(pc, 'blocDep'), '0834');
  verif('250 % : le zoom reste après la saisie', await zoomFiche(pc), z);
  // appui long → note, écriture au clavier
  c = await ecran(pc, 400, 800);
  await appuiLong(c);
  vrai('250 % : appui long → nouvelle note ouverte', await pc.evaluate(() => !!document.querySelector('.editeur-note')));
  // (simulation Chromium : après un appui long, CDP envoie un « mousedown » de compatibilité qui retire le curseur de la
  //  note — même chose en v1.16 ; un vrai téléphone ne le fait pas) : un toucher dans la note y remet le curseur.
  if (!(await pc.evaluate(() => document.activeElement?.classList.contains('editeur-note')))) { const e = await pc.$eval('.editeur-note', (n) => { const r = n.getBoundingClientRect(); return { x: r.left + 10, y: r.top + r.height / 2 }; }); await tap(e.x, e.y); await pc.waitForTimeout(200); }
  await pc.keyboard.type('Note zoomee');
  const vis = await pc.evaluate(() => { const e = document.querySelector('.editeur-note').getBoundingClientRect(); const s = document.getElementById('scene').getBoundingClientRect(); return e.left >= s.left - 1 && e.top >= s.top - 1 && e.top < s.bottom && e.left < s.right; });
  vrai('250 % : la note en cours d’écriture est visible', vis);
  await pc.screenshot({ path: path.join(SORTIES, 'v117-android-250-note.png') });
  await pc.click('#note-termine'); await pc.waitForTimeout(300);
  let nn = await notesFiche(pc);
  vrai('250 % : note enregistrée', nn.some((n) => n.t === 'Note zoomee'), JSON.stringify(nn));
  // déplacer la note près du bord droit (défilement automatique F65)
  const n0 = nn.find((n) => n.t === 'Note zoomee');
  c = await ecran(pc, n0.x + 20, n0.y + 10);
  await tap(c.x, c.y); await pc.waitForTimeout(400);
  if (await pc.isVisible('.editeur-note')) { await pc.click('#note-termine'); await pc.waitForTimeout(300); c = await ecran(pc, n0.x + 20, n0.y + 10); await appuiLong(c); }
  const poignee = await pc.evaluate(() => { const p = document.querySelector('.poignee-note.deplacer'); if (!p) return null; const r = p.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  if (!poignee) { ko++; console.log('KO  poignée de déplacement introuvable'); } else {
    const sx0 = (await defil(pc)).x;
    const bordD = await pc.$eval('#scene', (s) => s.getBoundingClientRect().right - 6);
    await touche('touchStart', [[poignee.x, poignee.y]]);
    for (let i = 1; i <= 10; i++) { await touche('touchMove', [[poignee.x + ((bordD - poignee.x) * i) / 10, poignee.y]]); await pc.waitForTimeout(20); }
    await pc.waitForTimeout(900);
    await touche('touchEnd', []); await pc.waitForTimeout(400);
    const sx1 = (await defil(pc)).x;
    nn = await notesFiche(pc);
    const n1 = nn.find((n) => n.t === 'Note zoomee');
    vrai('250 % : note déplacée vers le bord : la fiche défile toute seule (F65) et la note suit', sx1 > sx0 + 20 && n1.x > n0.x + 40, `défilement ${sx0} → ${sx1} ; note x ${n0.x} → ${n1.x}`);
    if (await pc.isVisible('#note-termine')) { await pc.click('#note-termine'); await pc.waitForTimeout(300); }
  }
  // 400 % et fond net
  c = await ecran(pc, 400, 300);
  await pincer(c.x, c.y, 80, 200);
  verif('Deux doigts : plafond 400 %', await zoomFiche(pc), 400);
  await pc.waitForFunction(() => !!document.getElementById('fiche').dataset.net, null, { timeout: 15000 }).catch(() => {});
  const net = await pc.evaluate(() => { const f = document.getElementById('fiche'); const t = f.querySelector('.fond-net'); if (!t) return null; const r = t.getBoundingClientRect(); return { e: +f.dataset.net, pxParPxCss: +(+f.dataset.net * (+t.getAttribute('width')) / r.width).toFixed(2) }; });
  vrai('400 % : fond du modèle redessiné net depuis modele.pdf (≥ 2 px par px affiché)', net && net.pxParPxCss >= 1.9, JSON.stringify(net));
  await ecran(pc, 245, 450);
  await pc.screenshot({ path: path.join(SORTIES, 'v117-android-400.png') });
  await pincer(206, 500, 300, 40);
  verif('Deux doigts : plancher 100 % (fiche entière en largeur)', [await zoomFiche(pc), (await defil(pc)).x], [100, 0]);
  // changer d'étape revient à 100 %
  c = await ecran(pc, 400, 400);
  await pincer(c.x, c.y, 60, 150);
  await pc.click('#btn-suiv'); await pc.waitForTimeout(300);
  verif('Bouton › : étape suivante à 100 %', [(await pc.textContent('#indication')).trim(), await zoomFiche(pc)], ['Étape 2 / 2', 100]);
  // balayage à 100 % : change toujours d'étape
  await glisser(80, 500, 350, 500, 5, 10, false); await pc.waitForTimeout(400);
  verif('Balayage à 100 % : change toujours d’étape', (await pc.textContent('#indication')).trim(), 'Étape 1 / 2');
  // ===== v1.16 : la visionneuse zoome toujours =====
  await pc.evaluate(() => document.getElementById('scene').scrollTo(0, 0));
  if (await pc.isHidden('#menu')) await pc.click('#btn-menu');
  await pc.click('#btn-reglages'); await pc.waitForSelector('#dlg-reglages:not([hidden])');
  await pc.click('#reglages-test-gestes');
  await pc.waitForSelector('#visionneuse-defile[data-pret="1"]', { timeout: 20000 });
  await pc.waitForTimeout(300);
  await pincer(206, 430, 60, 220);
  const zv = await pc.evaluate(() => +document.getElementById('visionneuse').dataset.zoom);
  vrai('Visionneuse (v1.16) : deux doigts zooment toujours (≈ 367 %)', Math.abs(zv - 367) <= 6, `zoom ${zv}`);
  verif('Visionneuse : la fiche dessous n’a pas bougé (100 %)', await zoomFiche(pc), 100);
  await pc.click('#vis-fermer');
  await nc.close();

  // ===== F74 : WebKit (moteur de Safari), iPad paysage =====
  const nav = await webkit.launch();
  const ctxI = await nav.newContext({ viewport: { width: 1080, height: 810 }, deviceScaleFactor: 2, hasTouch: true, userAgent: UA_IPAD, serviceWorkers: 'block' });
  await ctxI.clock.install({ time: new Date() });
  const pI = await ctxI.newPage();
  pI.on('pageerror', (e) => { if (/faux-nas\/.*access control/.test(e.message)) return; ko++; console.log('KO  erreur JavaScript (WebKit) :', e.message); });
  await ouvrir(pI, BASE);
  await importer(pI);
  verif('WebKit : fiche sans geste natif (touch-action: none)', await pI.$eval('#scene', (d) => getComputedStyle(d).touchAction), 'none');
  const pointer = (type, id, x, y) => pI.evaluate(([type, id, x, y]) => {
    const el = document.elementFromPoint(x, y) || document.getElementById('scene');
    el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: x, clientY: y, bubbles: true, cancelable: true }));
  }, [type, id, x, y]);
  const cI = await ecran(pI, 420, 400);
  const aI = await sous(pI, cI.x, cI.y);
  await pointer('pointerdown', 1, cI.x - 40, cI.y); await pointer('pointerdown', 2, cI.x + 40, cI.y);
  for (let i = 1; i <= 10; i++) { await pointer('pointermove', 1, cI.x - 40 - i * 6, cI.y); await pointer('pointermove', 2, cI.x + 40 + i * 6, cI.y); }
  await pointer('pointerup', 1, cI.x - 100, cI.y); await pointer('pointerup', 2, cI.x + 100, cI.y);
  await pI.waitForTimeout(200);
  const bI = await sous(pI, cI.x, cI.y);
  vrai('WebKit : deux doigts → zoom 250 %, centré entre les doigts', (await zoomFiche(pI)) === 250 && Math.abs(bI.ux - aI.ux) < 2 && Math.abs(bI.uy - aI.uy) < 2, `zoom ${await zoomFiche(pI)} ; ${aI.ux.toFixed(1)},${aI.uy.toFixed(1)} → ${bI.ux.toFixed(1)},${bI.uy.toFixed(1)}`);
  let w0 = await defil(pI);
  await pointer('pointerdown', 1, 600, 500);
  for (let i = 1; i <= 8; i++) await pointer('pointermove', 1, 600 - i * 25, 500 - i * 20);
  await pI.waitForTimeout(150);
  await pointer('pointerup', 1, 400, 340);
  await pI.waitForTimeout(150);
  let w1 = await defil(pI);
  vrai('WebKit : un doigt déplace la fiche zoomée', Math.abs(w1.x - w0.x - 200) <= 4 && Math.abs(w1.y - w0.y - 160) <= 4, `${w0.x},${w0.y} → ${w1.x},${w1.y}`);
  verif('WebKit : le glissé n’a ouvert aucune case', await pI.evaluate(() => document.getElementById('dlg-saisie').hidden), true);
  // à 250 % : case, appui long → note, écriture
  let p = await ecran(pI, 560, 455);
  await pI.mouse.click(p.x, p.y);
  await pI.waitForSelector('#dlg-saisie:not([hidden])', { timeout: 3000 }).catch(() => {});
  verif('WebKit 250 % : toucher la case « bloc arrivée » ouvre la saisie', await pI.evaluate(() => !document.getElementById('dlg-saisie').hidden), true);
  if (await pI.isVisible('#dlg-saisie')) { await pI.fill('#saisie-valeur', '0921'); await pI.click('#saisie-valider'); await pI.waitForSelector('#dlg-saisie', { state: 'hidden' }); }
  p = await ecran(pI, 700, 900);
  await pI.mouse.move(p.x, p.y); await pI.mouse.down(); await pI.waitForTimeout(750); await pI.mouse.up(); await pI.waitForTimeout(300);
  vrai('WebKit 250 % : appui long → nouvelle note ouverte', await pI.evaluate(() => !!document.querySelector('.editeur-note')));
  await pI.keyboard.type('Note iPad');
  await pI.screenshot({ path: path.join(SORTIES, 'v117-ipad-250-note.png') });
  await pI.click('#note-termine'); await pI.waitForTimeout(300);
  vrai('WebKit 250 % : note enregistrée', (await notesFiche(pI)).some((n) => n.t === 'Note iPad'));
  await pI.click('#btn-suiv'); await pI.waitForTimeout(300);
  verif('WebKit : étape suivante → 100 %', await zoomFiche(pI), 100);
  w0 = await defil(pI);
  await pointer('pointerdown', 1, 540, 650);
  for (let i = 1; i <= 8; i++) await pointer('pointermove', 1, 540, 650 - i * 40);
  await pI.waitForTimeout(150); await pointer('pointerup', 1, 540, 330); await pI.waitForTimeout(150);
  w1 = await defil(pI);
  vrai('WebKit : un doigt à 100 % : la fiche défile (vertical seulement)', w1.y - w0.y >= 300 && w1.x === 0, `${w0.x},${w0.y} → ${w1.x},${w1.y}`);
  await pI.click('#btn-prec'); await pI.waitForTimeout(300);

  // ===== F75 / F76 : écran et PDF, mesures des H =====
  const z2 = async (cle, v) => { await pI.$eval(`#calque-zones rect[data-cle="${cle}"]`, (r) => r.scrollIntoView({ block: 'center' })); await pI.click(`#calque-zones rect[data-cle="${cle}"]`); await pI.waitForSelector('#dlg-saisie:not([hidden])'); await pI.fill('#saisie-valeur', v); await pI.click('#saisie-valider'); await pI.waitForSelector('#dlg-saisie', { state: 'hidden' }); };
  await z2('slot1', '0815'); await z2('slot2', '0845'); await z2('blocDep', '0834');
  // 2e fiche : estimation (bloc départ seul)
  await pI.click('#btn-suiv'); await pI.waitForTimeout(300);
  await z2('blocDep', '1003');
  // Mesure dans le navigateur (image recollée, e px par unité, zone y 300 → 500) : haut de l'encre du H et des chiffres.
  const MESURE = ({ e, fiche, H }) => {
    const g0 = window.__c; const W = g0.canvas.width; const d = g0.getImageData(0, 0, W, g0.canvas.height).data;
    const DIG = { slot1: [[40, 66], [86, 115], 320, 357], slot2: [[40, 66], [86, 115], 368, 405], etd: [[22, 66], [84, 125], 429, 474], blocDep: [[190, 230], [258, 300], 423, 469], blocArr: [[505, 546], [574, 615], 423, 469], eta: [[675, 713], [731, 770], 425, 470] };
    const oy = 300;
    const encre = ([x0, x1, y0, y1], test) => {
      let haut = Infinity;
      for (let y = Math.floor((y0 - oy) * e); y < Math.ceil((y1 - oy) * e); y++) for (let x = Math.floor(x0 * e); x < Math.ceil(x1 * e); x++) { const i = (y * W + x) * 4; if (test(d[i], d[i + 1], d[i + 2])) { haut = Math.min(haut, y); } }
      return +(oy + haut / e).toFixed(2);
    };
    const rouge = (r, g, b) => r - g > 100 && r - b > 100;
    const noir = (r, g, b) => r + g + b < 300;
    const bleu = (r, g, b) => b - r > 60 && b > 90;
    const out = {};
    for (const [cle, [g, dd, y0, y1]] of Object.entries(DIG)) {
      if (fiche === 2 && cle !== 'blocArr') continue;
      const tH = cle.startsWith('slot') ? rouge : noir;
      const tC = cle.startsWith('slot') ? rouge : (fiche === 2 || cle === 'etd' || cle === 'eta') ? bleu : noir;
      const [hx0, hx1] = H[cle].encre;
      const hautH = encre([hx0 + 0.3, hx1 - 0.3, y0, y1 - 4], tH);
      const hautChiffres = +((encre([g[0], g[1], y0, y1], tC) + encre([dd[0], dd[1], y0, y1], tC)) / 2).toFixed(2);
      out[`${cle}${fiche === 2 ? ' (estimation)' : ''}`] = { hautH, hautChiffres, ecart: +(hautH - hautChiffres).toFixed(2) };
    }
    return out;
  };
  const H = await pI.evaluate(async () => (await import('./js/fiche.js')).H_MODELE);
  const mesures = {};
  const ranger = (nom, r) => { for (const [k, v] of Object.entries(r)) (mesures[k] ||= {})[nom] = v; };
  const E = 8;
  for (const fiche of [1, 2]) {
    if (fiche === 1) { await pI.click('#btn-prec'); await pI.waitForTimeout(300); } else { await pI.click('#btn-suiv'); await pI.waitForTimeout(300); }
    // écran : fiche à 400 %, capturée par carrés de 100 unités, recollée à 8 px par unité
    await pI.evaluate(async () => { const m = await import('./js/zoom-fiche.js'); m.zoomer(4); });
    await pI.waitForFunction(() => !!document.getElementById('fiche').dataset.net, null, { timeout: 15000 }).catch(() => {});
    const k = await pI.$eval('#fiche', (f) => f.getBoundingClientRect().width / 827);
    const morceaux = [];
    for (const uy of [300, 400]) for (let ux = 0; ux < 827; ux += 100) {
      const x0 = Math.min(ux, 727);
      const q = await ecran(pI, x0 + 50, uy + 50);
      await pI.waitForTimeout(350); // fond net redessiné pour la partie visible
      const buf = await pI.screenshot({ clip: { x: q.x - 50 * k, y: q.y - 50 * k, width: 100 * k, height: 100 * k } });
      morceaux.push({ ux: x0, uy, b64: buf.toString('base64') });
    }
    const r = await pI.evaluate(async ({ morceaux, E }) => {
      const W = 827 * E, Hh = 200 * E;
      const c = document.createElement('canvas'); c.width = W; c.height = Hh; const g = c.getContext('2d');
      for (const m of morceaux) { const i = new Image(); i.src = 'data:image/png;base64,' + m.b64; await i.decode(); g.drawImage(i, m.ux * E, (m.uy - 300) * E, 100 * E, 100 * E); }
      window.__c = g;
      return { png: c.toDataURL('image/png') };
    }, { morceaux, E });
    r.m = await pI.evaluate(MESURE, { e: E, fiche, H });
    ranger('écran', r.m);
    fs.writeFileSync(path.join(SORTIES, `v117-ecran-profil-fiche${fiche}.png`), Buffer.from(r.png.split(',')[1], 'base64'));
    await pI.evaluate(async () => { const m = await import('./js/zoom-fiche.js'); m.remettre(); });
  }
  // PDF : rendu par pdf.js, mêmes mesures
  if (await pI.isHidden('#menu')) await pI.click('#btn-menu');
  await pI.click('#btn-pdf');
  await pI.waitForSelector('#dlg-pdf:not([hidden])', { timeout: 30000 });
  verif('PDF à imprimer : prêt (2 fiches, 1 feuille)', /2 fiche\(s\) sur 1 feuille/.test(await pI.textContent('#pdf-texte')), true);
  const [tele] = await Promise.all([pI.waitForEvent('download'), pI.click('#pdf-telecharger')]);
  const octetsPdf = fs.readFileSync(await tele.path());
  fs.writeFileSync(path.join(SORTIES, 'v117-fiches.pdf'), octetsPdf);
  await pI.evaluate(() => { document.getElementById('dlg-pdf').hidden = true; });
  for (const fiche of [1, 2]) {
    const r = await pI.evaluate(async ({ b64, fiche, E }) => {
      const pdfjs = await import('./vendor/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.mjs';
      const d = await pdfjs.getDocument({ data: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) }).promise; const pg = await d.getPage(1);
      const demi = pg.getViewport({ scale: 1 }).width / 2; // 2 fiches côte à côte (A4 paysage)
      const W = 827 * E, Hh = 200 * E, s = W / demi;
      const vp = pg.getViewport({ scale: s, offsetX: -(fiche - 1) * demi * s, offsetY: -300 * E });
      const c = document.createElement('canvas'); c.width = W; c.height = Hh; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, Hh);
      await pg.render({ canvasContext: g, viewport: vp }).promise;
      window.__c = g;
      return { png: c.toDataURL('image/png') };
    }, { b64: octetsPdf.toString('base64'), fiche, E });
    r.m = await pI.evaluate(MESURE, { e: E, fiche, H });
    ranger('PDF', r.m);
    fs.writeFileSync(path.join(SORTIES, `v117-pdf-profil-fiche${fiche}.png`), Buffer.from(r.png.split(',')[1], 'base64'));
  }
  for (const [cle, m] of Object.entries(mesures)) {
    // L'estimation (écriture amincie) a ses chiffres un peu plus bas en haut que l'heure réelle (trait plus fin) : le H
    // est calé sur l'heure réelle ; l'écart de l'estimation est affiché pour information.
    if (/estimation/.test(cle)) { console.log(`    info F76 ${cle} : ${JSON.stringify(m)}`); continue; }
    vrai(`F76 ${cle} : haut du H = haut des chiffres ±0,5 (écran et PDF)`, m['écran'] && m.PDF && Math.abs(m['écran'].ecart) <= 0.5 && Math.abs(m.PDF.ecart) <= 0.5, JSON.stringify(m));
  }
  // F75 : écriture de l'estimation = celle de l'heure réelle (police, taille, places), trait plus fin, bleu foncé
  const est = await pI.evaluate(() => [...document.querySelectorAll('#calque-textes text[data-cle="estimArr"]')].map((t) => ({ t: t.textContent, police: t.getAttribute('font-family'), taille: t.getAttribute('font-size'), x: +(+t.getAttribute('x')).toFixed(1), y: t.getAttribute('y'), fill: t.getAttribute('fill'), stroke: t.getAttribute('stroke'), sw: t.getAttribute('stroke-width') })));
  console.log('    estimation :', JSON.stringify(est));
  vrai('F75 : estimation en Patrick Hand, même taille que l’heure réelle, vert (v1.51), liseré jaune fin', est.length === 2 && /Patrick/.test(est[0].police) && est[0].fill === '#0f6e3c' && est[0].stroke === '#ffff00' && est[0].taille === (30 / (595.32 / 827)).toFixed(3));
  // Carnet (faux NAS) : contrôle rapide
  await pI.click('#btn-prec'); await pI.waitForTimeout(300);
  if (await pI.isHidden('#menu')) await pI.click('#btn-menu');
  await pI.click('#btn-reglages'); await pI.waitForSelector('#dlg-reglages:not([hidden])');
  await pI.evaluate((a) => { window.__adresseNasTest = a; }, NAS); /* v1.37 : adresse du NAS intégrée (faux NAS) */ await pI.fill('#reglage-cle', FAUX_NAS.cle);
  await pI.click('#reglages-tester');
  await pI.waitForFunction(() => { const p = document.querySelector('#reglages-test'); return p.textContent && p.dataset.etat !== 'en-cours'; }, null, { timeout: 40000 });
  if (await pI.isVisible('#dlg-reglages')) await pI.click('#reglages-fermer');
  if (await pI.isHidden('#menu')) await pI.click('#btn-menu');
  await pI.click('#btn-carnet'); await pI.waitForSelector('#dlg-carnet:not([hidden])');
  await pI.fill('#carnet-avion', '999'); await pI.fill('#carnet-copi', 'ABC'); await pI.fill('#carnet-mission', 'Mission fictive');
  await pI.dispatchEvent('#carnet-mission', 'input'); await pI.waitForTimeout(200);
  await pI.click('#carnet-envoyer');
  await pI.waitForFunction(() => { const e = document.querySelector('#carnet-etat').textContent; return /Carnet de vol|impossible|refus/i.test(e) && !/Envoi/.test(e); }, null, { timeout: 30000 });
  vrai('Carnet de vol : vol envoyé au faux NAS', Object.keys(FAUX_NAS.vols).length === 1, await pI.textContent('#message'));

  await nav.close();
  srv.close();
  console.log(ko ? `\n${ko} KO` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
