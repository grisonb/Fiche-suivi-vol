// Test ciblé et RAPIDE de la v1.27 : F101 (téléphone : modèle toujours en pleine largeur, même avec une note plus large),
// F102 (approches au Récapitulatif : cartes, jour, TOTAL, case nuit + petite case), F104 (deux dégagements : deux lignes
// alignées ; un seul dégagement : comme avant ; valeur tapée gardée à l'« Actualiser »), contrôle express : import
// normal + envoi au Carnet (faux NAS). Tout est FICTIF (logs, terrains PPPP / QQQQ / RRRR / SSSS, faux NAS local).
// Captures : tests/sorties/v127-*.png. Lancement : outils/nodew.sh tests/v127.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, RACINE, FAUX_NAS } = require('./commun.cjs');

const SORTIES = path.join(RACINE, 'tests', 'sorties');
fs.mkdirSync(SORTIES, { recursive: true });
let ko = 0;
const verif = (nom, obtenu, attendu) => { const ok = JSON.stringify(obtenu) === JSON.stringify(attendu); if (!ok) ko++; console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`); };
const vrai = (nom, cond, detail = '') => verif(nom + (detail ? ` [${detail}]` : ''), !!cond, true);
const TERRAINS = 'PPPP 45000 3000\nQQQQ 44000 -1000\nRRRR 44500 1000\nSSSS 45500 2000\n';
const UA_ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';

// Faux log : en-tête, tableau FUEL, puis un bloc « ALTERNATE #n » par dégagement (même disposition que les vrais logs :
// colonnes DIST / REM / USED, ligne des coordonnées, dernière ligne au nom du terrain de dégagement).
async function fauxLog({ dep, arr, jour, etd, eta, alts = [] }) {
  const d = await PDFLib.PDFDocument.create();
  const p = d.addPage([612, 792]);
  const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const t = (s, x, y) => p.drawText(String(s), { x, y, size: 8, font: f });
  t(`${dep} — ${arr} (Mar ${jour}, 2030) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
  t('ETE', 18, 724); t('0h50m', 18, 712); t('Distance', 65, 724); t('260NM', 65, 712);
  t('ETD', 246, 724); t(`${etd}Z`, 246, 712); t('ETA', 300, 724); t(`${eta}Z`, 300, 712);
  t('FUEL', 18, 680);
  const dernier = alts[alts.length - 1];
  if (dernier) { t('Alternate Fuel', 18, 668); t(dernier.code, 100, 668); t(dernier.fuel, 150, 668); t('0:45', 200, 668); }
  t('DIST', 316, 640);
  for (const [s, x] of [['WAYPOINT', 18], ['ALT', 188], ['LEG', 315], ['REM', 341], ['USED', 368], ['FLOW', 396]]) t(s, x, 630);
  let y = 600;
  alts.forEach((a, k) => {
    t(`ALTERNATE #${k + 1} ${a.code} / ROUTE: DCT`, 18, y);
    t(arr, 18, y - 10); t('2900', 339, y - 10);
    t('N4500.0/E00300.0', 18, y - 20); t(a.dist, 316, y - 20); t('0:30', 427, y - 20);
    for (const [s, x] of [[a.code, 18], ['DCT', 174], ['T3', 236], ['215', 267], ['208', 292], ['13', 318], [2900 - a.fuel, 339], [a.fuel, 370], ['958', 400], ['0:03', 427], ['0:30', 453]]) t(s, x, y - 30);
    y -= 60;
  });
  return { name: `log-fictif-${jour}-${etd}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) };
}
const menu = async (pg, id) => { if (await pg.isHidden('#menu')) await pg.click('#btn-menu'); await pg.click(id); };
const fichesDb = (pg) => pg.evaluate(async () => {
  const b = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
  const t = await new Promise((ok) => { const q = b.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); }); b.close();
  return t.filter((f) => !f.type).sort((a, c) => (a.date.split('/').reverse().join('') + a.etd).localeCompare(c.date.split('/').reverse().join('') + c.etd));
});
const poser = async (pg, BASE, parEtd) => {
  await pg.evaluate(async (parEtd) => {
    const b = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
    const t = await new Promise((ok) => { const q = b.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); });
    const tx = b.transaction('fiches', 'readwrite');
    for (const f of t) if (!f.type && parEtd[f.date.slice(0, 2) + f.etd]) tx.objectStore('fiches').put({ ...f, ...parEtd[f.date.slice(0, 2) + f.etd] });
    await new Promise((ok) => { tx.oncomplete = ok; }); b.close();
  }, parEtd);
  await pg.goto(BASE); await pg.waitForSelector('body[data-pret="1"]'); await pg.waitForTimeout(400);
};
const aller = async (pg, n) => {
  if (await pg.isVisible('#recap')) await pg.click(`.recap-carte[data-index="${n - 1}"]`);
  for (let k = 0; k < 12; k++) {
    const m = /Étape (\d+)/.exec(await pg.textContent('#indication'));
    if (m && +m[1] === n) return;
    await pg.click(m && +m[1] > n ? '#btn-prec' : '#btn-suiv'); await pg.waitForTimeout(200);
  }
};
// Textes posés pour les cases de dégagement (mêmes données pour l'écran et le PDF)
const textesAlt = (pg) => pg.evaluate(async () => {
  const { textesFiche } = await import('./js/fiche.js');
  const b = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
  const t = await new Promise((ok) => { const q = b.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); }); b.close();
  const i = document.getElementById('indication').textContent;
  const cles = ['altHautCode', 'altHautDist', 'altHautFuel', 'altCode', 'altDist', 'altFuel'];
  const f = t.filter((x) => !x.type).find((x) => document.querySelector(`#calque-textes text[data-cle="dep"]`).textContent === x.dep && document.querySelector(`#calque-textes text[data-cle="arr"]`).textContent === x.arr);
  return { i, l: textesFiche(f).filter((x) => cles.includes(x.cle)).map((x) => ({ cle: x.cle, t: x.t, g: +x.x.toFixed(1), d: +(x.x + x.largeur).toFixed(1), y: x.y })) };
});

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch();

  // ================= iPad : F104 + F102 + contrôle express =================
  const ctx = await nav.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true, serviceWorkers: 'block' });
  await ctx.route('**/ressources/terrains.txt', (r) => r.fulfill({ status: 200, contentType: 'text/plain', body: TERRAINS }));
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { if (/faux-nas\/.*access control/.test(e.message)) return; ko++; console.log('KO  erreur JS :', e.message); });
  await pg.goto(BASE); await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  verif('Version affichée', await pg.textContent('#version'), 'v1.27');
  await menu(pg, '#btn-reglages'); await pg.waitForSelector('#dlg-reglages:not([hidden])');
  await pg.evaluate((a) => { window.__adresseNasTest = a; }, BASE + 'faux-nas'); /* v1.37 : adresse du NAS intégrée (faux NAS) */ await pg.fill('#reglage-cle', FAUX_NAS.cle);
  await pg.click('#reglages-tester');
  await pg.waitForFunction(() => { const p = document.querySelector('#reglages-test'); return p.textContent && p.dataset.etat !== 'en-cours'; }, null, { timeout: 40000 });
  if (await pg.isVisible('#dlg-reglages')) await pg.click('#reglages-fermer');

  const UN = [{ code: 'RRRR', dist: '141', fuel: 583 }];
  const DEUX = [{ code: 'RRRR', dist: '141', fuel: 583 }, { code: 'SSSS', dist: '323', fuel: 1059 }];
  const ETAPES = [
    { jour: 11, dep: 'PPPP', arr: 'QQQQ', etd: '0730', eta: '0830', alts: UN },
    { jour: 11, dep: 'QQQQ', arr: 'RRRR', etd: '0900', eta: '0940', alts: DEUX },
    { jour: 11, dep: 'RRRR', arr: 'QQQQ', etd: '1000', eta: '1100', alts: UN },
    { jour: 11, dep: 'QQQQ', arr: 'PPPP', etd: '1930', eta: '2048', alts: UN },
    { jour: 12, dep: 'PPPP', arr: 'SSSS', etd: '0900', eta: '1000', alts: UN },
  ];
  const logs = []; for (const e of ETAPES) logs.push(await fauxLog(e));
  await pg.setInputFiles('#choix-fichiers', logs);
  await pg.waitForFunction(() => /\/ 5$/.test(document.getElementById('indication').textContent), null, { timeout: 30000 });
  let db = await fichesDb(pg);
  verif('Import normal : 5 étapes, dates et routes', db.map((f) => `${f.date} ${f.dep}-${f.arr}`), ['11/03/2030 PPPP-QQQQ', '11/03/2030 QQQQ-RRRR', '11/03/2030 RRRR-QQQQ', '11/03/2030 QQQQ-PPPP', '12/03/2030 PPPP-SSSS']);
  const alt = (f) => [f.altHautCode || '', f.altHautDist || '', f.altHautFuel || '', f.altCode, f.altDist, f.altFuel];
  verif('F104 : 1 dégagement lu comme avant (ligne du dessus vide)', alt(db[0]), ['', '', '', 'RRRR', '141', '583']);
  verif('F104 : 2 dégagements : 1er au-dessus (carburant de SON bloc), 2e sur la ligne ALT (carburant du tableau FUEL)', alt(db[1]), ['RRRR', '141', '583', 'SSSS', '323', '1059']);

  // --- un dégagement : textes exactement aux positions d'avant (133 / 231 / 386, centrés, y 220), rien recopié ---
  await aller(pg, 1);
  let ta = await textesAlt(pg);
  const centre = (x) => +((x.g + x.d) / 2).toFixed(0);
  verif('F104 : 1 dégagement : 3 textes centrés sur 133 / 231 / 386, ligne 220', ta.l.map((x) => [x.cle, x.t, centre(x), x.y]), [['altCode', 'RRRR', 133, 220], ['altDist', '141', 231, 220], ['altFuel', '583', 386, 220]]);
  verif('F104 : 1 dégagement : pas de « / Nm / Kg » recopiés', await pg.$$eval('#calque-formes svg.decalage', (l) => l.length) - (await pg.evaluate(async () => (await import('./js/fiche.js')).formesFiche(null).filter((o) => o.type === 'decalage').length)), 0);
  await pg.screenshot({ path: path.join(SORTIES, 'v127-1-degagement.png'), clip: await pg.evaluate(() => { const r = document.getElementById('fiche').getBoundingClientRect(); const k = r.width / 827; return { x: r.left, y: r.top + 95 * k, width: 480 * k, height: 140 * k }; }) });

  // --- deux dégagements : deux lignes, colonnes alignées (bords droits égaux), rien ne touche la case OACI ---
  await aller(pg, 2);
  ta = await textesAlt(pg);
  const par = Object.fromEntries(ta.l.map((x) => [x.cle, x]));
  verif('F104 : 2 dégagements : ligne du dessus y 190, ligne ALT y 220', ['altHautCode', 'altHautDist', 'altHautFuel', 'altCode', 'altDist', 'altFuel'].map((k) => par[k] && par[k].y), [190, 190, 190, 220, 220, 220]);
  verif('F104 : colonnes alignées (même bord droit sur les deux lignes)', [['Code'], ['Dist'], ['Fuel']].map(([k]) => +(par[`altHaut${k}`].d - par[`alt${k}`].d).toFixed(2)), [0, 0, 0]);
  const S = 595.32 / 827;
  vrai('F104 : haut des chiffres du dessus sous la case OACI (bas à 164,7)', Math.min(...['altHautCode', 'altHautDist', 'altHautFuel'].map((k) => par[k].y - (0.73 * 20) / S)) > 166);
  const cop = await pg.evaluate(() => [...document.querySelectorAll('#calque-formes svg.decalage')].map((v) => [+v.getAttribute('x'), +v.getAttribute('y')]).filter(([, y]) => y > 160 && y < 175));
  verif('F104 : « / », « Nm / », « Kg » du modèle recopiés 30 unités plus haut (même x)', cop.map(([x]) => x), [185, 277, 436]);
  await pg.screenshot({ path: path.join(SORTIES, 'v127-2-degagements.png'), clip: await pg.evaluate(() => { const r = document.getElementById('fiche').getBoundingClientRect(); const k = r.width / 827; return { x: r.left, y: r.top + 95 * k, width: 480 * k, height: 140 * k }; }) });
  // --- valeur tapée à la main : gardée à l'« Actualiser » ---
  await pg.click('#calque-zones [data-cle="altHautFuel"]');
  await pg.waitForSelector('#fuel-split-modal:not([hidden])');
  await pg.fill('#fuel-split-total', '600'); await pg.click('#fuel-split-validate-btn');
  await pg.waitForSelector('#fuel-split-modal', { state: 'hidden' }); await pg.waitForTimeout(300);
  verif('F104 : carburant du dessus tapé (600) affiché', (await textesAlt(pg)).l.filter((x) => x.cle === 'altHautFuel').map((x) => x.t), ['600']);
  // PDF à imprimer : les deux lignes de dégagement sont imprimées (texte relu dans le PDF)
  const pdfTexte = await pg.evaluate(async () => {
    const { genererPdf } = await import('./js/impression.js');
    const b = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
    const t = await new Promise((ok) => { const q = b.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); }); b.close();
    const f = t.find((x) => !x.type && x.dep === 'QQQQ' && x.arr === 'RRRR');
    const lire = async (u) => new Uint8Array(await (await fetch(u)).arrayBuffer());
    const octets = await genererPdf({ PDFLib: window.PDFLib, fontkit: window.fontkit, modele: await lire('modele/modele.pdf'), fiches: [f], lireOctets: lire });
    const pdfjs = await import('./vendor/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.mjs';
    const d = await pdfjs.getDocument({ data: octets }).promise;
    const tc = await (await d.getPage(1)).getTextContent();
    return [...new Set(tc.items.map((i) => i.str.trim()).filter((x) => /^(RRRR|SSSS|141|323|600|1059)$/.test(x)))].sort();
  });
  verif('F104 : PDF imprimé : les deux lignes (RRRR 141 600 / SSSS 323 1059)', pdfTexte, ['1059', '141', '323', '600', 'RRRR', 'SSSS']);
  await pg.click('#btn-log'); await pg.waitForSelector('#vis-actualiser:not([hidden])', { timeout: 20000 });
  await pg.click('#vis-actualiser'); await pg.waitForSelector('#dlg-confirmer:not([hidden])'); await pg.click('#confirmer-oui');
  await pg.waitForTimeout(800);
  db = await fichesDb(pg);
  verif('F104 : « Actualiser » : la valeur tapée reste, les autres reviennent du log', alt(db[1]), ['RRRR', '141', '600', 'SSSS', '323', '1059']);
  // réimport du même log : la valeur tapée reste aussi
  await pg.setInputFiles('#choix-fichiers', [logs[1]]);
  for (let k = 0; k < 8; k++) { await pg.waitForTimeout(500); if (await pg.isVisible('#dlg-confirmer')) await pg.click('#confirmer-oui'); else if (await pg.isVisible('#dlg-choix')) await pg.click('#choix-boutons .bouton:not(.bouton-fermer)'); }
  db = await fichesDb(pg);
  verif('F104 : réimport du log : la valeur tapée reste', alt(db[1]), ['RRRR', '141', '600', 'SSSS', '323', '1059']);

  // ================= F102 : approches (3 + 1 + 2 + 1 de nuit le 11 ; 1 par défaut le 12) =================
  const carnetDe = (n) => ({ avion: '99', copi: 'AAA', fonction: 'CDB', regles: 'IFR', approches: String(n), atterrissages: '1', mission: 'ESSAI', envoyeLe: '', remplace: false });
  const blocs = {};
  ETAPES.forEach((e) => { blocs[`${e.jour}${e.etd}`] = { blocDep: e.etd, blocArr: e.eta }; });
  Object.assign(blocs['110730'], { carnet: carnetDe(3) }); Object.assign(blocs['110900'], { carnet: carnetDe(1) });
  Object.assign(blocs['111000'], { carnet: carnetDe(2) }); Object.assign(blocs['111930'], { carnet: carnetDe(1) });
  await poser(pg, BASE, blocs);
  // volet Carnet : approches modifiables au clavier (2 chiffres)
  await aller(pg, 5);
  await menu(pg, '#btn-carnet'); await pg.waitForSelector('#dlg-carnet:not([hidden])');
  verif('F102 : volet Carnet : approches = 1 (repris de l’étape précédente)', await pg.inputValue('#carnet-approches'), '1');
  await pg.fill('#carnet-approches', '12'); verif('F102 : volet Carnet : 12 accepté', await pg.inputValue('#carnet-approches'), '12');
  await pg.fill('#carnet-approches', '1');
  // contrôle express : envoi au Carnet (faux NAS)
  const avant = JSON.stringify(FAUX_NAS.vols);
  await pg.click('#carnet-envoyer');
  await pg.waitForFunction(() => document.getElementById('dlg-carnet').hidden || /impossible|refus/i.test(document.getElementById('carnet-etat').textContent), null, { timeout: 30000 });
  const vols = Object.values(FAUX_NAS.vols);
  const envoye = vols.find((v) => v.depart === 'PPPP' && v.arrivee === 'SSSS') || vols[vols.length - 1];
  vrai('Express : envoi au Carnet reçu par le faux NAS (approches 1)', JSON.stringify(FAUX_NAS.vols) !== avant && envoye && envoye.approches === 1, envoye && JSON.stringify({ approches: envoye.approches }));
  if (await pg.isVisible('#dlg-carnet')) await pg.click('#carnet-fermer');

  for (let k = 0; k < 8 && (await pg.textContent('#indication')) !== 'Récapitulatif'; k++) await pg.click('#btn-suiv');
  await pg.waitForSelector('#recap:not([hidden]) .recap-appr');
  const recap = () => pg.evaluate(() => ({
    cartes: [...document.querySelectorAll('.recap-carte')].map((c) => c.querySelector('.recap-appr').textContent + (c.querySelector('.recap-nuit') ? ' +nuit' : '')),
    jours: [...document.querySelectorAll('.recap-jour-nuit .recap-appr-ligne')].map((e) => e.textContent),
    total: [...document.querySelectorAll('.recap-total-nuit .recap-appr-ligne')].map((e) => e.textContent),
    // nuit + petite case : côte à côte, même hauteur, sans se chevaucher, dans la colonne des dixièmes
    cote: [...document.querySelectorAll('.recap-coin')].filter((c) => c.querySelector('.recap-nuit')).map((c) => {
      const n = c.querySelector('.recap-nuit').getBoundingClientRect(), a = c.querySelector('.recap-appr').getBoundingClientRect();
      const d = c.getBoundingClientRect(), x = c.closest('.recap-carte').querySelector('.recap-dixiemes').getBoundingClientRect();
      const libre = a.right <= x.left + 0.5 || n.left >= x.right - 0.5 || n.top >= x.bottom - 0.5; // sans toucher les dixièmes
      return { cote: a.left >= n.right - 0.5, memeHaut: Math.abs(a.top - n.top) < 1 && Math.abs(a.height - n.height) < 1, dansColonne: n.left >= d.left - 1 && a.right <= d.right + 1 && libre };
    }),
    // rien ne déborde des bulles
    deborde: [...document.querySelectorAll('.recap-appr, .recap-nuit')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.className + ' ' + e.textContent),
  }));
  const attendu = { cartes: ['3 appr.', '1 appr.', '2 appr.', '1 +nuit', '1 appr.'], jours: ['7 appr.', '1 appr.'], total: ['8 appr.'] };
  for (const [nom, vp, sombre] of [['ipad-paysage', { width: 1180, height: 820 }, false], ['telephone-360', { width: 360, height: 780 }, false], ['telephone-412-sombre', { width: 412, height: 860 }, true]]) {
    await pg.emulateMedia({ colorScheme: sombre ? 'dark' : 'light' });
    await pg.setViewportSize(vp); await pg.waitForTimeout(500);
    const r = await recap();
    verif(`F102 ${nom} : cartes 3 / 1 / 2 / 1 (nuit) / 1, jours 7 et 1, TOTAL 8`, { cartes: r.cartes, jours: r.jours, total: r.total }, attendu);
    verif(`F102 ${nom} : étape de nuit : case nuit et petite case côte à côte, rien ne déborde`, [r.cote, r.deborde], [[{ cote: true, memeHaut: true, dansColonne: true }], []]);
    await pg.screenshot({ path: path.join(SORTIES, `v127-recap-${nom}.png`), fullPage: true });
  }
  verif('F102 : rien d’imprimé (pas de case approches dans la fiche)', await pg.evaluate(async () => (await import('./js/fiche.js')).textesFiche({ carnet: { approches: '3' } }).filter((t) => /appr/i.test(t.t)).length), 0);
  await ctx.close();

  // ================= F101 : téléphone : modèle toujours en pleine largeur =================
  const tc = await nav.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: UA_ANDROID, serviceWorkers: 'block' });
  const tp = await tc.newPage();
  tp.on('pageerror', (e) => { if (/faux-nas\/.*access control/.test(e.message)) return; ko++; console.log('KO  erreur JS :', e.message); });
  await tp.goto(BASE); await tp.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  await tp.setInputFiles('#choix-fichiers', [logs[0], logs[2]]);
  await tp.waitForFunction(() => /\/ 2$/.test(document.getElementById('indication').textContent), null, { timeout: 30000 });
  // étape 1 : une note large (écrite sur un écran plus grand) qui dépasse à droite du modèle ; étape 2 : sans note
  await poser(tp, BASE, { '110730': { notes: [{ id: 'n1', x: 520, y: 660, l: 520, h: 60, droite: 1040, runs: [{ t: 'NOTE LARGE FICTIVE QUI DEPASSE A DROITE', taille: 14, couleur: 'noir', gras: false, souligne: false }] }] } });
  if (await tp.isVisible('#recap')) await tp.click('.recap-carte');
  const mesure = () => tp.evaluate(() => {
    const im = document.querySelector('#fiche > image').getBoundingClientRect();
    const sc = document.getElementById('scene');
    const note = document.querySelector('#calque-notes rect.note-fond');
    const nr = note && note.getBoundingClientRect();
    return { modele: Math.round(im.width), gauche: Math.round(im.left), ecran: innerWidth, defile: sc.scrollWidth > sc.clientWidth + 1, noteDroite: nr ? Math.round(nr.right) : null, scrollMax: sc.scrollWidth - sc.clientWidth };
  });
  await aller(tp, 1);
  const m1 = await mesure();
  await tp.screenshot({ path: path.join(SORTIES, 'v127-telephone-etape1-note.png') });
  await aller(tp, 2);
  const m2 = await mesure();
  await tp.screenshot({ path: path.join(SORTIES, 'v127-telephone-etape2.png') });
  verif('F101 : même largeur du modèle avec et sans note (mesurée)', m1.modele, m2.modele);
  vrai('F101 : modèle en pleine largeur d’écran (bandes ≤ 12 px)', m2.modele >= 390 - 24 && m1.gauche >= 0 && m1.gauche <= 12, JSON.stringify({ m1, m2 }));
  vrai('F101 : étape avec note : la page dépasse l’écran, la note est atteignable en glissant', m1.defile && m1.noteDroite > 390 && m1.noteDroite - m1.scrollMax <= 390 + 1, JSON.stringify(m1));
  await aller(tp, 1);
  // glisser vers la gauche d'un doigt : la fiche défile sur le côté et la note entre dans l'écran
  await tp.evaluate(() => { document.getElementById('scene').scrollLeft = 1e5; });
  await tp.waitForTimeout(200);
  const m3 = await mesure();
  vrai('F101 : défilement sur le côté : bout de la note visible', m3.noteDroite <= 390 + 1, JSON.stringify(m3));
  await tp.screenshot({ path: path.join(SORTIES, 'v127-telephone-etape1-glisse.png') });
  await tc.close();

  await nav.close(); srv.close();
  console.log(ko ? `\n${ko} échec(s)` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
