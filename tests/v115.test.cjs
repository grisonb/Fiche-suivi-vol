// Test ciblé et COURT de la v1.15 (F61 à F71) + contrôle rapide import / Carnet / PDF. Faux NAS local seulement.
// Tous les PDF sont FICTIFS (2030, OACI inventés). Captures dans tests/sorties/v115-*.png.
// F62 (pincement) : WebKit (Playwright) ne sait pas faire de vrais gestes à deux doigts ; le pincement réel est testé
// dans Chromium mobile (événements tactiles du navigateur), le pincement Safari par ses événements « gesture ».
// Lancement : outils/nodew.sh tests/v115.test.cjs [dossier de la v1.14, pour la mesure du centrage « avant »]
const fs = require('node:fs');
const path = require('node:path');
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, rendrePdf, RACINE, FAUX_NAS, FAUX_SYNC } = require('./commun.cjs');
const { fabriquerFdm } = require('./fausse-fdm.cjs');
const { fabriquerWb } = require('./faux-wb.cjs');
const PW = process.env.PW_CHEMIN || path.join(process.env.LOCALAPPDATA || '', 'Temp', 'npf-webkit', 'node_modules', 'playwright');
const { chromium } = require(PW);
const AVANT = process.argv[2] || '';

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
const IPAD = { viewport: { width: 1080, height: 810 }, deviceScaleFactor: 2, hasTouch: true, userAgent: UA_IPAD };
const TEL = { viewport: { width: 360, height: 780 }, deviceScaleFactor: 2.6, hasTouch: true, isMobile: true, userAgent: UA_ANDROID };

const fichier = (name, octets) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from(octets) });
async function fauxLog({ dep, arr, date, etd, eta, ete = '0h50m' }) {
  const d = await PDFLib.PDFDocument.create();
  const p = d.addPage([612, 792]);
  const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const t = (s, x, y) => p.drawText(s, { x, y, size: 9, font: f });
  t(`${dep} — ${arr} (${date}) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
  t('ETE', 18, 724); t(ete, 18, 712); t('Distance', 65, 724); t('260NM', 65, 712);
  t('ETD', 246, 724); t(`${etd}Z`, 246, 712); t('ETA', 300, 724); t(`${eta}Z`, 300, 712);
  t('Altitude', 544, 724); t('FL170', 544, 712);
  return fichier(`log-fictif-${dep}-${arr}-${etd}.pdf`, await d.save());
}
const LOGS = [
  { dep: 'TTTT', arr: 'PPPP', date: 'Mar 10, 2030', etd: '2330', eta: '0010' },
  { dep: 'PPPP', arr: 'QQQQ', date: 'Mar 11, 2030', etd: '0830', eta: '0855', ete: '0h25m' },
  { dep: 'QQQQ', arr: 'PPPP', date: 'Mar 11, 2030', etd: '1000', eta: '1100' },
  { dep: 'PPPP', arr: 'QQQQ', date: 'Mar 11, 2030', etd: '1400', eta: '1445' },
];

async function attendre(pg) {
  await pg.waitForFunction(() => {
    const m = document.getElementById('message');
    const q = !document.getElementById('dlg-confirmer').hidden || !document.getElementById('dlg-choix').hidden;
    return q || (m && !/^Lecture de/.test(m.textContent));
  }, null, { timeout: 30000 });
  await pg.waitForTimeout(150);
}
async function importer(pg, fichiers, choix = null) {
  await pg.evaluate(() => { document.getElementById('message').textContent = 'Lecture de …'; });
  await pg.setInputFiles('#choix-fichiers', fichiers);
  await attendre(pg);
  while (await pg.isVisible('#dlg-choix') || await pg.isVisible('#dlg-confirmer')) {
    if (await pg.isVisible('#dlg-confirmer')) await pg.tap('#confirmer-oui');
    else await pg.tap(choix || '#choix-boutons .bouton:not(.bouton-fermer)');
    await pg.waitForTimeout(300);
  }
}
const msg = (pg) => pg.textContent('#message');
async function menu(pg, id) {
  if (await pg.isHidden('#menu')) await pg.tap('#btn-menu');
  await pg.waitForSelector('#menu:not([hidden])');
  await pg.tap(id);
}
async function saisir(pg, cle, valeur) {
  await pg.$eval(`#calque-zones rect[data-cle="${cle}"]`, (r) => r.scrollIntoView({ block: 'center' }));
  await pg.tap(`#calque-zones rect[data-cle="${cle}"]`);
  await pg.waitForSelector('#dlg-saisie:not([hidden])');
  const avant = await pg.inputValue('#saisie-valeur');
  await pg.fill('#saisie-valeur', valeur);
  await pg.tap('#saisie-valider');
  await pg.waitForSelector('#dlg-saisie', { state: 'hidden', timeout: 3000 });
  return avant;
}
async function aller(pg, n) {
  await pg.evaluate((n) => {
    const p = document.getElementById('btn-prec'), s = document.getElementById('btn-suiv');
    while (!p.disabled) p.click();
    for (let i = 1; i < n; i++) s.click();
  }, n);
  await pg.waitForTimeout(80);
}
const ecran = (pg, x, y) => pg.evaluate(([x, y]) => {
  const s = document.getElementById('fiche'); const sc = document.getElementById('scene');
  let r = s.getBoundingClientRect(); const k = r.width / 827;
  const sr = sc.getBoundingClientRect(); const ye = r.top + y * k;
  if (ye < sr.top + 60 || ye > sr.bottom - 60) sc.scrollTop += ye - (sr.top + sr.height / 2);
  r = s.getBoundingClientRect();
  return { x: r.left + x * k, y: r.top + y * k };
}, [x, y]);
async function appuiLong(pg, p, ms = 750) { await pg.mouse.move(p.x, p.y); await pg.mouse.down(); await pg.waitForTimeout(ms); await pg.mouse.up(); await pg.waitForTimeout(300); }
const fichesBase = (pg) => pg.evaluate(() => new Promise((ok) => {
  const r = indexedDB.open('fiche-suivi-vol');
  r.onsuccess = () => { const q = r.result.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => { ok(q.result); r.result.close(); }; };
}));
const texte = (pg, cle) => pg.$$eval(`#calque-textes text[data-cle="${cle}"]`, (t) => t.map((x) => x.textContent).join(' '));
const retour = async (pg) => { await pg.waitForTimeout(100); await pg.evaluate(() => history.back()); await pg.waitForTimeout(400); };

// Pixels d'une capture (décodée par le navigateur) : fonction (x, y) → [r, g, b] en pixels de la capture.
async function pixels(pg, png) {
  const b64 = png.toString('base64');
  return pg.evaluate(async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    window.__px = { w: c.width, h: c.height, d: Array.from(x.getImageData(0, 0, c.width, c.height).data) };
    return [c.width, c.height];
  }, b64);
}
// Centre de l'encre (pixels de couleur proche de « coul ») dans un rectangle (unités 827) de la fiche, comparé au
// centre attendu : écart en unités 827 { dx, dy }.
async function centrage(pg, rect, centre, test) {
  const dpr = await pg.evaluate(() => devicePixelRatio);
  const g = await pg.evaluate(() => { const r = document.getElementById('fiche').getBoundingClientRect(); return { l: r.left, t: r.top, k: r.width / 827 }; });
  const png = await pg.screenshot();
  await pixels(pg, png);
  return pg.evaluate(({ rect, centre, g, dpr, test }) => {
    const { w, d } = window.__px; const ok = new Function('r', 'v', 'b', `return ${test};`);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const X0 = Math.round((g.l + rect[0] * g.k) * dpr), X1 = Math.round((g.l + (rect[0] + rect[2]) * g.k) * dpr);
    const Y0 = Math.round((g.t + rect[1] * g.k) * dpr), Y1 = Math.round((g.t + (rect[1] + rect[3]) * g.k) * dpr);
    for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) { const i = (y * w + x) * 4; if (ok(d[i], d[i + 1], d[i + 2])) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }
    if (x0 === Infinity) return null;
    const u = (p, o) => (p / dpr - o) / g.k;
    return { dx: +(u((x0 + x1 + 1) / 2, g.l) - centre[0]).toFixed(2), dy: +(u((y0 + y1 + 1) / 2, g.t) - centre[1]).toFixed(2), hautPx: y1 - y0 + 1 };
  }, { rect, centre, g, dpr, test });
}
const ROUGE = 'r > 150 && v < 90 && b < 90';
const BLEU = 'b > 90 && r < 70 && v < 90';

async function nouvelAppareil(nav, BASE, nom, options) {
  const ctx = await nav.newContext({ ...options, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.clock.install({ time: new Date() });
  await ctx.route('**/*', (route) => { const u = route.request().url(); if (u.startsWith(BASE) || u.startsWith('blob:') || u.startsWith('data:')) return route.continue(); return route.abort(); });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { if (/faux-nas\/.*access control/.test(e.message)) return; ko++; console.log(`KO  erreur JavaScript (${nom}) :`, e.message); });
  pg.on('dialog', (d) => { ko++; console.log(`KO  fenêtre du navigateur (${nom})`); d.dismiss(); });
  await pg.goto(BASE);
  await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  await pg.evaluate(() => {
    window.__pp = '';
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__pp = t; }, readText: async () => window.__pp } });
  });
  return { ctx, pg };
}

// Mesure du centrage (POB « 4 », étape « 1 », total PAX « 2 ») sur une version donnée.
async function mesurerCentrage(nav, racine, nom, logs) {
  const srv = await demarrerServeur(racine);
  const B = `http://127.0.0.1:${srv.address().port}/`;
  const { ctx, pg } = await nouvelAppareil(nav, B, nom, IPAD);
  await importer(pg, [logs[1]]);
  await pg.waitForFunction(() => /\/ 1$/.test(document.getElementById('indication').textContent), null, { timeout: 30000 });
  await saisir(pg, 'pax', '0');
  await pg.$eval('#scene', (s) => { s.scrollTop = 0; });
  await pg.waitForTimeout(200);
  const out = {
    pob: await centrage(pg, [686, 272, 80, 61], [726.33, 337.2 - 34.7], ROUGE),
    etape: await centrage(pg, [376, 47, 52, 48], [402.6, 70.85], BLEU),
    paxTotal: await centrage(pg, [661, 37, 92, 68], [706.65, 105.55 - 34.7], BLEU),
  };
  await ctx.close(); srv.close();
  return out;
}

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const NAS = BASE + 'faux-nas';
  const nav = await webkit.launch();
  FAUX_SYNC.remettre();
  const logs = [];
  for (const l of LOGS) logs.push(await fauxLog(l));
  const fdm = fichier('FDM fictive.pdf', await fabriquerFdm(PDFLib, { numero: '00246/2030', date: '11/03/2030', etapes: [{ dep: 'PPPP', arr: 'QQQQ', pil: 'KLM', obs: '', depart: '08:30', arrivee: '08:55' }] }));

  // ===== F67 : centrage mesuré avant (v1.14) / après (v1.15) =====
  const apres = await mesurerCentrage(nav, RACINE, 'mesure v1.15', logs);
  if (AVANT) console.log('    avant (v1.14) :', JSON.stringify(await mesurerCentrage(nav, AVANT, 'mesure v1.14', logs)));
  console.log('    après (v1.15) :', JSON.stringify(apres));
  // Tolérance 0,8 unité : le WebKit de test (Windows) n'a pas Helvetica et dessine en Arial, dont les chiffres diffèrent
  // un peu des cotes Adobe d'Helvetica utilisées pour le calcul (exactes sur iPad / iPhone et dans le PDF).
  vrai('F67 : POB « 4 », n° d’étape « 1 », total PAX « 2 » : centre de l’encre à moins de 0,8 unité du centre de la case (écran)',
    ['pob', 'etape', 'paxTotal'].every((k) => apres[k] && Math.abs(apres[k].dx) <= 0.8 && Math.abs(apres[k].dy) <= 0.8), JSON.stringify(apres));

  // ===== Téléphone 360 px =====
  const T = await nouvelAppareil(nav, BASE, 'téléphone', TEL);
  const pT = T.pg;
  verif('Version affichée', await pT.textContent('#version'), 'v1.15');
  await importer(pT, [...logs.slice(0, 3), fdm]);
  await importer(pT, [logs[3]], '#choix-boutons .bouton:has-text("Créer une nouvelle fiche")');
  await pT.waitForFunction(() => /\/ 4$/.test(document.getElementById('indication').textContent), null, { timeout: 30000 }).catch(() => {});
  vrai('Import : 4 fiches', /\/ 4$/.test(await pT.textContent('#indication')), await pT.textContent('#indication'));

  // F70 / F69
  await aller(pT, 2);
  verif('F70 / F69 : log 0 h 25 → 0.5 + 0.2 = 0.7 ; départ 08 H 30 → arrivée prévue 09 H 12', [await texte(pT, 'tempsVol'), await texte(pT, 'eta')], ['0 7', '09 12']);
  await saisir(pT, 'etd', '0900');
  verif('F69 : départ corrigé → arrivée recalculée (09 H 42)', await texte(pT, 'eta'), '09 42');
  await saisir(pT, 'eta', '1000');
  await saisir(pT, 'fl', '180');
  verif('F69 : arrivée tapée à la main : gardée', await texte(pT, 'eta'), '10 00');
  await saisir(pT, 'tempsVol', '0.9');
  verif('F69 : temps corrigé → arrivée recalculée (09 H 54)', await texte(pT, 'eta'), '09 54');
  // Réglage du roulage puis « Actualiser Fiche »
  await menu(pT, '#btn-reglages');
  await pT.waitForSelector('#dlg-reglages:not([hidden])');
  verif('F70 : réglage « Roulage ajouté » : 0.2 par défaut', await pT.inputValue('#reglage-roulage'), '0.2');
  await pT.selectOption('#reglage-roulage', '0.4');
  await pT.tap('#reglages-fermer');
  await pT.tap('#btn-log');
  await pT.waitForSelector('#visionneuse-defile[data-pret="1"]', { timeout: 20000 });
  await pT.tap('#vis-actualiser');
  await pT.waitForSelector('#dlg-confirmer:not([hidden])');
  await pT.tap('#confirmer-oui');
  await pT.waitForFunction(() => /Fiche actualisée/.test(document.getElementById('message').textContent), null, { timeout: 20000 });
  verif('F70 / F69 : « Actualiser Fiche » avec roulage 0.4 : 0.9, départ 08 H 30 → 09 H 24', [await texte(pT, 'tempsVol'), await texte(pT, 'etd'), await texte(pT, 'eta')], ['0 9', '08 30', '09 24']);
  await menu(pT, '#btn-reglages'); await pT.waitForSelector('#dlg-reglages:not([hidden])');
  await pT.selectOption('#reglage-roulage', '0.2'); await pT.tap('#reglages-fermer');

  // F71 : estimation de l'arrivée bloc
  await saisir(pT, 'blocDep', '0834');
  const est = await pT.$$eval('#calque-textes text[data-cle="estimArr"]', (t) => t.map((x) => [x.textContent, x.getAttribute('font-weight'), x.getAttribute('fill'), /Helvetica/.test(x.getAttribute('font-family'))]));
  verif('F71 : estimation 08 H 34 + 0.9 = 09 H 28, Helvetica trait fin, vert (v1.51)', est, [['09', '400', '#0f6e3c', true], ['28', '400', '#0f6e3c', true]]);
  verif('F71 : l’estimation ne compte pas : pas de dixièmes réels, pas de Δ', [await texte(pT, 'tempsBloc'), await texte(pT, 'blocArr')], ['', '']);
  const fb = (await fichesBase(pT)).find((f) => f.etd === '0830');
  verif('F71 : rien de gardé dans la fiche (ni synchro, ni Carnet)', [fb.blocArr || '', Object.keys(fb).filter((k) => /estim/i.test(k))], ['', []]);
  await pT.tap('#etape-bas-recap');
  verif('F71 : récapitulatif : « heures non saisies »', await pT.$$eval('.recap-carte', (c) => c[1].querySelector('.recap-heures').textContent), 'heures non saisies');
  await pT.tap('.recap-carte >> nth=1');
  const ouverte = await saisir(pT, 'blocArr', '0921');
  verif('F71 : toucher la case : saisie VIDE ; l’heure réelle remplace l’estimation', [ouverte, await texte(pT, 'estimArr'), await texte(pT, 'blocArr'), await texte(pT, 'tempsBloc')], ['', '', '09 21', '0 8']);
  await saisir(pT, 'blocArr', '');
  await saisir(pT, 'blocDep', '');
  verif('F71 : départ bloc effacé → estimation effacée', await texte(pT, 'estimArr'), '');

  // F66 : W&B
  const wb = (vol, rev) => fabriquerWb(PDFLib, { dep: 'PPPP', arr: 'QQQQ', vol, date: '11/03/2030', revision: rev });
  await importer(pT, [fichier('PPPP-QQQQ rev 1.pdf', await wb(3, 1))]);
  vrai('F66 : W&B reconnue à l’import', /W&B PPPP-QQQQ du 11\/03\/2030/.test(await msg(pT)), await msg(pT));
  const wbEtat = async () => { const r = []; for (const n of [1, 2, 3, 4]) { await aller(pT, n); r.push(!(await pT.$eval('#btn-wb', (b) => b.disabled))); } return r; };
  verif('F66 : 2 fiches PPPP-QQQQ ce jour-là : la W&B « Vol 3 » va sur l’étape 3 du jour seulement', await wbEtat(), [false, false, false, true]);
  await importer(pT, [fichier('PPPP-QQQQ rev 2.pdf', await wb(3, 2))]);
  verif('F66 : nouvelle révision : remplace l’ancienne', [(await fichesBase(pT)).filter((x) => x.type === 'wb').map((x) => x.nom)], [['PPPP-QQQQ rev 2.pdf']]);
  await aller(pT, 4);
  await pT.tap('#btn-wb');
  await pT.waitForSelector('#visionneuse-defile[data-pret="1"]', { timeout: 20000 });
  verif('F66 : visionneuse : 4 pages, Partager', [await pT.textContent('#visionneuse-info'), await pT.isVisible('#vis-partager')], ['4 pages', true]);

  // F62 : sélection par appui long (WebKit), calque de texte qui ne prend pas les doigts, pincement Safari
  verif('F62 : calque de texte sans toucher (les doigts vont à l’image : pincement / défilement comme en v1.13)', await pT.$eval('.vis-texte', (d) => getComputedStyle(d).pointerEvents), 'none');
  const mot = await pT.evaluate(() => { const sp = [...document.querySelectorAll('.vis-texte span')].find((s) => s.textContent.startsWith('Feuille')); const r = sp.getBoundingClientRect(); return { x: r.left + 6, y: r.top + r.height / 2 }; });
  await appuiLong(pT, mot);
  verif('F62 : appui long → mot sélectionné, « Copier » proposé', [await pT.evaluate(() => String(getSelection())), await pT.isVisible('#vis-copier')], ['Feuille', true]);
  await pT.mouse.move(mot.x, mot.y); await pT.mouse.down(); await pT.waitForTimeout(700);
  await pT.mouse.move(mot.x + 120, mot.y, { steps: 6 }); await pT.mouse.up(); await pT.waitForTimeout(200);
  vrai('F62 : glisser après l’appui long étend la sélection', /^Feuille de/.test(await pT.evaluate(() => String(getSelection()))), await pT.evaluate(() => String(getSelection())));
  await pT.screenshot({ path: path.join(SORTIES, 'v115-telephone-selection-pdf.png') });
  await pT.tap('#vis-copier');
  await pT.waitForTimeout(200);
  vrai('F62 : « Copier » → presse-papiers', /^Feuille de/.test(await pT.evaluate(() => window.__pp)), await pT.evaluate(() => window.__pp));
  await appuiLong(pT, mot);
  await retour(pT);
  verif('F62 : touche retour : retire d’abord la sélection, la visionneuse reste ouverte', [await pT.isHidden('#vis-selection'), await pT.isVisible('#visionneuse')], [true, true]);
  const zoom = await pT.evaluate(() => {
    const v = document.querySelector('#visionneuse');
    const ev = (type, scale) => { const e = new Event(type, { bubbles: true, cancelable: true }); Object.defineProperties(e, { scale: { value: scale }, clientX: { value: 180 }, clientY: { value: 400 } }); document.querySelector('.vis-texte span').dispatchEvent(e); };
    ev('gesturestart', 1); ev('gesturechange', 2); ev('gestureend', 2);
    return v.dataset.zoom;
  });
  verif('F62 : pincement Safari (événements « gesture » partis du texte) → zoom 200 %', zoom, '200');
  await pT.tap('#vis-fermer');

  // Barre à 8 boutons à 360 px
  const barre = await pT.evaluate(() => {
    const ids = ['btn-log', 'btn-fdm', 'btn-crew', 'btn-flyops', 'btn-fuel', 'btn-gendec', 'btn-wb', 'btn-divers'];
    const r = ids.map((id) => document.getElementById(id).getBoundingClientRect());
    return { ordre: ids.slice().sort((a, b) => document.getElementById(a).getBoundingClientRect().left - document.getElementById(b).getBoundingClientRect().left),
      uneLigne: r.every((x) => Math.abs(x.top - r[0].top) < 1), dedans: r.every((x) => x.left >= 0 && x.right <= innerWidth),
      coupes: ids.filter((id) => { const b = document.getElementById(id); return b.scrollWidth > b.clientWidth + 1; }), largeurMin: Math.round(Math.min(...r.map((x) => x.width))) };
  });
  verif('F66 : téléphone 360 px : 8 boutons sur une rangée, dans l’ordre, rien de coupé', [barre.ordre, barre.uneLigne, barre.dedans, barre.coupes], [['btn-log', 'btn-fdm', 'btn-crew', 'btn-flyops', 'btn-fuel', 'btn-gendec', 'btn-wb', 'btn-divers'], true, true, []]);

  // F68 : couleurs par jour (écran) + boutons du bas
  const couleurCase = async () => {
    await pT.$eval('#scene', (s) => { s.scrollTop = 0; }); await pT.waitForTimeout(150);
    const g = await pT.evaluate(() => { const r = document.getElementById('fiche').getBoundingClientRect(); return { l: r.left, t: r.top, k: r.width / 827, dpr: devicePixelRatio }; });
    await pixels(pT, await pT.screenshot());
    return pT.evaluate(({ g, pts }) => pts.map(([x, y]) => { const X = Math.round((g.l + x * g.k) * g.dpr), Y = Math.round((g.t + y * g.k) * g.dpr); const i = (Y * window.__px.w + X) * 4; return '#' + [0, 1, 2].map((c) => window.__px.d[i + c].toString(16).padStart(2, '0')).join(''); }), { g, pts: [[200, 52], [240, 107], [380, 48]] });
  };
  await aller(pT, 1);
  const j1 = await couleurCase();
  await aller(pT, 2);
  const j2 = await couleurCase();
  const proche = (a, b) => [1, 3, 5].every((i) => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) <= 3);
  vrai('F68 : écran : J.1 vert pâle #DAF1CE (DATE, OACI, étape)', j1.every((c) => proche(c, '#daf1ce')), j1.join(' '));
  vrai('F68 : écran : J.2 bleu canard pâle #CEEEEB', j2.every((c) => proche(c, '#ceeeeb')), j2.join(' '));
  verif('F68 : boutons du bas : J.1 vert, J.2 bleu canard', await pT.evaluate(() => [getComputedStyle(document.querySelector('.jour-1 .etape-bas')).borderTopColor, getComputedStyle(document.querySelector('.jour-2 .etape-bas')).borderTopColor]), ['rgb(46, 125, 50)', 'rgb(15, 118, 110)']);
  await saisir(pT, 'pax', '0');
  await pT.$eval('#scene', (s) => { s.scrollTop = 0; });
  await pT.screenshot({ path: path.join(SORTIES, 'v115-telephone-fiche-j2-barre-8.png') });

  // F61 / F63 / F64 : notes
  await aller(pT, 1);
  const posFiche = () => pT.evaluate(() => Math.round(document.getElementById('fiche').getBoundingClientRect().top * 10) / 10);
  await appuiLong(pT, await ecran(pT, 500, 900));
  const avantEcriture = await posFiche();
  const e1 = await pT.evaluate(() => ({ editeur: !!document.querySelector('.editeur-note'), menu: !document.getElementById('dlg-choix').hidden, nav: getComputedStyle(document.getElementById('navigation')).display, bas: getComputedStyle(document.getElementById('etapes-bas')).display, barre: !document.getElementById('barre-note').hidden, coller: ['note-coller', 'note-coller-toutes'].map((id) => !!document.getElementById(id) && document.getElementById(id).offsetParent !== null) }));
  verif('F63 / F64 : appui long sur le blanc → note directement en écriture, sans fenêtre ; barres du haut et du bas cachées ; Coller dans la barre', e1, { editeur: true, menu: false, nav: 'none', bas: 'none', barre: true, coller: [true, true] });
  await pT.keyboard.type('Note A');
  await pT.screenshot({ path: path.join(SORTIES, 'v115-telephone-note-en-ecriture.png') });
  await pT.click('#note-termine');
  await pT.waitForTimeout(300);
  const apresEcriture = await posFiche();
  verif('F64 : tout revient à « Terminé »', await pT.evaluate(() => [getComputedStyle(document.getElementById('navigation')).display !== 'none', getComputedStyle(document.getElementById('etapes-bas')).display !== 'none']), [true, true]);
  const notes1 = (await fichesBase(pT)).find((f) => f.etd === '2330').notes;
  verif('F61 : aucune note avant → en haut à gauche de la zone blanche (10, 632)', notes1.map((n) => [n.x, n.y]), [[10, 632]]);
  await appuiLong(pT, await ecran(pT, 700, 1100));
  await pT.keyboard.type('Note B');
  await pT.click('#note-termine'); await pT.waitForTimeout(300);
  const notes2 = (await fichesBase(pT)).find((f) => f.etd === '2330').notes;
  const ligne = 14 / (842 / 827 === 1 ? 1 : 1) ; void ligne;
  vrai('F61 : 2e note : bord gauche, juste sous la note la plus basse (écart d’une ligne)', notes2.length === 2 && notes2[1].x === 10 && notes2[1].y > notes2[0].y + notes2[0].h && notes2[1].y - (notes2[0].y + notes2[0].h) < 30, JSON.stringify(notes2.map((n) => [n.x, n.y, n.h])));
  // F64 : la fiche ne saute pas
  await pT.$eval('#scene', (s) => { s.scrollTop = 300; });
  await pT.waitForTimeout(100);
  const y0 = await posFiche();
  const pA = await ecran(pT, 30, 640);
  await appuiLong(pT, pA);
  const y1 = await posFiche();
  await pT.click('#note-termine'); await pT.waitForTimeout(300);
  const y2 = await posFiche();
  verif('F64 : la fiche ne saute pas quand les barres disparaissent puis reviennent', [Math.abs(y1 - y0) < 1.5, Math.abs(y2 - y0) < 1.5], [true, true]);
  void avantEcriture; void apresEcriture;
  // F63 : appui long sur une note → écriture de CETTE note ; touche retour = Terminé
  await appuiLong(pT, await ecran(pT, 30, 640));
  verif('F63 : appui long sur une note → elle s’ouvre en écriture', await pT.evaluate(() => document.querySelector('.editeur-note') && document.querySelector('.editeur-note').textContent), 'Note A');
  await pT.keyboard.type(' bis');
  await retour(pT);
  verif('F63 : touche retour = Terminé (note gardée)', [await pT.evaluate(() => !!document.querySelector('.editeur-note')), (await fichesBase(pT)).find((f) => f.etd === '2330').notes.map((n) => n.runs.map((r) => r.t).join(''))], [false, ['Note A bis', 'Note B']]);
  // Nouvelle note laissée vide : disparaît
  await appuiLong(pT, await ecran(pT, 600, 1000));
  await pT.click('#note-termine'); await pT.waitForTimeout(300);
  verif('F63 : note laissée vide : disparaît à « Terminé »', (await fichesBase(pT)).find((f) => f.etd === '2330').notes.length, 2);
  // Coller (presse-papiers vide → « Rien à coller »), Copier puis Coller, Coller sur toutes les fiches
  await appuiLong(pT, await ecran(pT, 30, 640));
  await pT.evaluate(() => { window.__pp = ''; localStorage.removeItem('fsv-presse-papiers-note'); });
  await pT.click('#note-coller'); await pT.waitForTimeout(300);
  verif('F63 : presse-papiers vide → « Rien à coller »', await msg(pT), 'Rien à coller.');
  await pT.click('#note-copier');
  await pT.click('#note-coller'); await pT.waitForTimeout(500);
  const n3 = (await fichesBase(pT)).find((f) => f.etd === '2330').notes;
  vrai('F63 : « Coller » : copie placée selon F61 (bord gauche, sous la plus basse)', n3.length === 3 && n3[2].x === 10 && n3[2].y > n3[1].y + n3[1].h && n3[2].runs.map((r) => r.t).join('') === 'Note A bis', JSON.stringify(n3.map((n) => [n.x, n.y, n.h])));
  await appuiLong(pT, await ecran(pT, 30, 640));
  await pT.evaluate(() => { window.__pp = 'Texte d’une autre appli'; });
  await pT.click('#note-coller-toutes'); await pT.waitForTimeout(800);
  const toutes = (await fichesBase(pT)).filter((f) => !f.type);
  vrai('F63 : « Coller sur toutes les fiches » : sur chaque fiche, à sa propre place F61', toutes.every((f) => { const n = f.notes.find((x) => x.runs.map((r) => r.t).join('') === 'Texte d’une autre appli'); const autres = f.notes.filter((x) => x !== n); return n && n.x === 10 && (autres.length ? n.y > Math.max(...autres.map((a) => a.y + a.h)) : n.y === 632); }), JSON.stringify(toutes.map((f) => f.notes.map((n) => [n.x, n.y]))));

  // F65 : défilement automatique pendant un déplacement
  await appuiLong(pT, await ecran(pT, 30, 640));
  await pT.$eval('#scene', (s) => { s.scrollTop = 0; });
  await pT.waitForTimeout(100);
  const poignee = await pT.$eval('.poignee-note', (p) => { const r = p.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const bord = await pT.evaluate(() => { const b = document.getElementById('barre-note').getBoundingClientRect(); return b.top; });
  const s0 = await pT.$eval('#scene', (s) => s.scrollTop);
  const yNote0 = (await fichesBase(pT)).find((f) => f.etd === '2330').notes[0].y;
  await pT.mouse.move(poignee.x, poignee.y); await pT.mouse.down();
  await pT.mouse.move(poignee.x + 20, bord - 8, { steps: 8 });
  await pT.waitForTimeout(900);
  const s1 = await pT.$eval('#scene', (s) => s.scrollTop);
  await pT.mouse.move(poignee.x + 20, bord - 200, { steps: 4 });
  await pT.waitForTimeout(300);
  const s2 = await pT.$eval('#scene', (s) => s.scrollTop);
  await pT.waitForTimeout(300);
  const s3 = await pT.$eval('#scene', (s) => s.scrollTop);
  await pT.mouse.up(); await pT.waitForTimeout(300);
  const nDep = (await fichesBase(pT)).find((f) => f.etd === '2330').notes[0];
  vrai('F65 : doigt près du bord bas → la fiche défile ; doigt éloigné → arrêt ; la note suit, jamais sous le bas imprimable', s1 > s0 + 40 && s3 === s2 && nDep.y > yNote0 && nDep.y + nDep.h <= 1150, `défilement ${s0} → ${s1}, puis ${s2} = ${s3} ; note y ${yNote0} → ${nDep.y}`);
  await pT.click('#note-termine'); await pT.waitForTimeout(200);

  // Carnet (faux NAS) + PDF
  await menu(pT, '#btn-reglages');
  await pT.waitForSelector('#dlg-reglages:not([hidden])');
  await pT.evaluate((a) => { window.__adresseNasTest = a; }, NAS); /* v1.37 : adresse du NAS intégrée (faux NAS) */
  await pT.fill('#reglage-cle', FAUX_NAS.cle);
  await pT.tap('#reglages-tester');
  await pT.waitForFunction(() => { const p = document.querySelector('#reglages-test'); return p.textContent && p.dataset.etat !== 'en-cours'; }, null, { timeout: 40000 });
  if (await pT.isVisible('#dlg-reglages')) await pT.tap('#reglages-fermer');
  await aller(pT, 2);
  await saisir(pT, 'blocDep', '0834'); await saisir(pT, 'blocArr', '0921');
  await menu(pT, '#btn-carnet');
  await pT.waitForSelector('#dlg-carnet:not([hidden])');
  await pT.fill('#carnet-avion', '999'); await pT.fill('#carnet-copi', 'ABC'); await pT.fill('#carnet-mission', 'Mission fictive');
  await pT.dispatchEvent('#carnet-mission', 'input'); await pT.waitForTimeout(200);
  await pT.tap('#carnet-envoyer');
  await pT.waitForFunction(() => { const e = document.querySelector('#carnet-etat').textContent; return /Carnet de vol|impossible|refus/i.test(e) && !/Envoi/.test(e); }, null, { timeout: 30000 });
  vrai('Carnet de vol : vol envoyé au faux NAS', /Vol envoyé au Carnet de vol/.test(await msg(pT)) && Object.keys(FAUX_NAS.vols).length === 1, await msg(pT));
  if (await pT.isVisible('#dlg-carnet')) await pT.tap('#carnet-fermer');
  // estimation sur la 3e fiche pour la voir dans le PDF
  await aller(pT, 3); await saisir(pT, 'blocDep', '1003');
  await menu(pT, '#btn-pdf');
  await pT.waitForSelector('#dlg-pdf:not([hidden])', { timeout: 30000 });
  const [dl] = await Promise.all([pT.waitForEvent('download', { timeout: 60000 }), pT.tap('#pdf-telecharger')]);
  const pdfOctets = fs.readFileSync(await dl.path());
  verif('PDF à imprimer : 2 feuilles', (await PDFLib.PDFDocument.load(pdfOctets)).getPageCount(), 2);
  const p1 = path.join(SORTIES, 'v115-pdf-feuille1.png'), p2 = path.join(SORTIES, 'v115-pdf-feuille2.png');
  await rendrePdf(nav, BASE, pdfOctets, p1, 1, 2);
  await rendrePdf(nav, BASE, pdfOctets, p2, 2, 2);
  // Couleurs dans le PDF rendu : J.1 (feuille 1, fiche 1) vert, J.2 bleu canard ; plus de jaune pâle
  const comptePdf = async (fic) => {
    const P = await nav.newPage(); await P.goto(BASE + 'tests/rendu.html');
    await pixels(P, fs.readFileSync(fic));
    const r = await P.evaluate(() => { const c = {}; const d = window.__px.d; for (let i = 0; i < d.length; i += 4) { const h = '#' + [0, 1, 2].map((k) => d[i + k].toString(16).padStart(2, '0')).join(''); c[h] = (c[h] || 0) + 1; }
      const n = (h) => Object.entries(c).filter(([k]) => [1, 3, 5].every((j) => Math.abs(parseInt(k.slice(j, j + 2), 16) - parseInt(h.slice(j, j + 2), 16)) <= 3)).reduce((a, [, v]) => a + v, 0);
      return { vert: n('#daf1ce'), canard: n('#ceeeeb'), jaune: n('#f6f9d4') }; });
    await P.close(); return r;
  };
  const c1 = await comptePdf(p1), c2 = await comptePdf(p2);
  vrai('F68 : PDF : cases du jour en vert (J.1) et bleu canard (J.2), plus de jaune pâle', c1.vert > 5000 && c1.canard > 5000 && c2.canard > 10000 && c1.jaune + c2.jaune < 200, JSON.stringify({ feuille1: c1, feuille2: c2 }));
  await T.ctx.close();

  // ===== F62 : vrai pincement / défilement / appui long dans Chromium mobile (Android) =====
  const nc = await chromium.launch();
  const cc = await nc.newContext({ viewport: { width: 412, height: 860 }, deviceScaleFactor: 2.6, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const pc = await cc.newPage();
  pc.on('pageerror', (e) => { ko++; console.log('KO  erreur JavaScript (Chromium) :', e.message); });
  await pc.goto(BASE); await pc.waitForSelector('body[data-pret="1"]');
  await pc.setInputFiles('#choix-fichiers', [fichier('W&B.pdf', await wb(1, 9))]);
  await pc.waitForTimeout(2500);
  await pc.setInputFiles('#choix-fichiers', [logs[1]]);
  await pc.waitForTimeout(2500);
  await pc.tap('#btn-wb');
  await pc.waitForSelector('#visionneuse-defile[data-pret="1"]');
  await pc.waitForTimeout(400);
  const cdp = await cc.newCDPSession(pc);
  const touche = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const surTexte = await pc.evaluate(() => { const sp = [...document.querySelectorAll('.vis-texte span')].find((s) => s.textContent.startsWith('Ligne fictive 3')); const r = sp.getBoundingClientRect(); return { x: Math.round(r.left + 10), y: Math.round(r.top + r.height / 2) }; });
  // défilement à un doigt
  const sAvant = await pc.$eval('#visionneuse-defile', (d) => d.scrollTop);
  await touche('touchStart', [{ x: 200, y: 600, id: 1 }]);
  for (let i = 1; i <= 12; i++) { await touche('touchMove', [{ x: 200, y: 600 - i * 25, id: 1 }]); await pc.waitForTimeout(16); }
  await touche('touchEnd', []); await pc.waitForTimeout(500);
  const sApres = await pc.$eval('#visionneuse-defile', (d) => d.scrollTop);
  // pincement, 1er doigt posé sur du texte
  await pc.$eval('#visionneuse-defile', (d) => { d.scrollTop = 0; });
  const sT = await pc.evaluate(() => { const sp = [...document.querySelectorAll('.vis-texte span')].find((s) => s.textContent.startsWith('Ligne fictive 3')); const r = sp.getBoundingClientRect(); return { x: Math.round(r.left + 10), y: Math.round(r.top + r.height / 2) }; });
  await touche('touchStart', [{ x: sT.x, y: sT.y, id: 1 }]); await pc.waitForTimeout(120);
  await touche('touchStart', [{ x: sT.x, y: sT.y, id: 1 }, { x: sT.x + 60, y: sT.y, id: 2 }]);
  for (let e = 0; e <= 100; e += 5) { await touche('touchMove', [{ x: sT.x - e, y: sT.y, id: 1 }, { x: sT.x + 60 + e, y: sT.y, id: 2 }]); await pc.waitForTimeout(16); }
  await touche('touchEnd', []); await pc.waitForTimeout(500);
  const zoomC = await pc.$eval('#visionneuse', (v) => +v.dataset.zoom);
  // appui long sur du texte
  await pc.evaluate(async () => { (await import('./js/visionneuse.js')).zoomer(1); });
  await pc.waitForTimeout(500);
  const sL = await pc.evaluate(() => { const sp = [...document.querySelectorAll('.vis-texte span')].find((s) => s.textContent.startsWith('Ligne fictive 3')); const r = sp.getBoundingClientRect(); return { x: Math.round(r.left + 10), y: Math.round(r.top + r.height / 2) }; });
  await touche('touchStart', [{ x: sL.x, y: sL.y, id: 1 }]); await pc.waitForTimeout(800); await touche('touchEnd', []); await pc.waitForTimeout(300);
  const selC = await pc.evaluate(() => [String(getSelection()), !document.getElementById('vis-selection').hidden]);
  verif('F62 (Chromium, vrais gestes) : défilement à un doigt, pincement commencé sur du texte, appui long = sélection', [sApres > sAvant + 100, zoomC > 150, selC[0], selC[1]], [true, true, 'Ligne', true]);
  void surTexte;
  await nc.close();

  // ===== iPad paysage : captures =====
  const I = await nouvelAppareil(nav, BASE, 'iPad', IPAD);
  const pI = I.pg;
  await importer(pI, [...logs.slice(0, 3), fdm]);
  await importer(pI, [logs[3]], '#choix-boutons .bouton:has-text("Créer une nouvelle fiche")');
  await pI.waitForFunction(() => /\/ 4$/.test(document.getElementById('indication').textContent), null, { timeout: 30000 }).catch(() => {});
  await importer(pI, [fichier('PPPP-QQQQ rev 2.pdf', await wb(3, 2))]);
  await aller(pI, 2);
  await saisir(pI, 'pax', '2');
  await saisir(pI, 'blocDep', '0834');
  await pI.$eval('#scene', (s) => { s.scrollTop = 0; });
  verif('F66 : iPad paysage : barre sur une ligne avec W&B', await pI.evaluate(() => { const r = ['btn-prec', 'btn-gendec', 'btn-wb', 'btn-divers', 'btn-menu'].map((id) => document.getElementById(id).getBoundingClientRect().top); return r.every((t) => Math.abs(t - r[0]) < 6); }), true);
  await pI.screenshot({ path: path.join(SORTIES, 'v115-ipad-fiche-j2.png') });
  await aller(pI, 1);
  await pI.screenshot({ path: path.join(SORTIES, 'v115-ipad-fiche-j1.png') });
  await appuiLong(pI, await ecran(pI, 400, 900));
  await pI.keyboard.type('Note en écriture : plus de barre grise');
  await pI.screenshot({ path: path.join(SORTIES, 'v115-ipad-note-en-ecriture.png') });
  await pI.click('#note-termine');
  await I.ctx.close();

  await nav.close();
  srv.close();
  console.log(ko ? `\n${ko} KO` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
