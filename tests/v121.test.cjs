// Test ciblé et COURT de la v1.21 : F92 (chiffre imprimé de « PAX : 2 + » : 2 → 1 → 0 → 2, total et POB, chiffre
// redessiné à l'écran et dans le PDF, recopie sur les étapes suivantes seulement, synchro, Supprimer la saisie),
// F93 (bulle nuit du Récapitulatif sur téléphone 360 / 412, clair et sombre), F94 (messages en bulle sur la case du
// n° d'étape, en haut si la fiche est défilée, fermée au toucher, rien dans la barre grise), F95 (fiche en pleine
// largeur sur iPad paysage et PC, réglage « Fiche entière », zoom, changement d'étape, taps, notes).
// Tout est FICTIF (logs, terrains PPPP / QQQQ / RRRR / SSSS, faux NAS local). Captures : tests/sorties/v121-*.png.
// Lancement : outils/nodew.sh tests/v121.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, RACINE, FAUX_NAS, FAUX_SYNC } = require('./commun.cjs');

const SORTIES = path.join(RACINE, 'tests', 'sorties');
fs.mkdirSync(SORTIES, { recursive: true });
let ko = 0;
const verif = (nom, obtenu, attendu) => {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (!ok) ko++;
  console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`);
};
const vrai = (nom, cond, detail = '') => verif(nom + (detail ? ` [${detail}]` : ''), !!cond, true);
const TERRAINS = 'PPPP 45000 3000\nQQQQ 44000 -1000\nRRRR 44500 1000\nSSSS 45500 2000\n';
async function fauxLog({ dep, arr, etd, eta, jour }) {
  const d = await PDFLib.PDFDocument.create();
  const p = d.addPage([612, 792]);
  const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const t = (s, x, y) => p.drawText(s, { x, y, size: 9, font: f });
  t(`${dep} — ${arr} (Mar ${jour}, 2030) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
  t('ETE', 18, 724); t('0h50m', 18, 712); t('Distance', 65, 724); t('260NM', 65, 712);
  t('ETD', 246, 724); t(`${etd}Z`, 246, 712); t('ETA', 300, 724); t(`${eta}Z`, 300, 712);
  return { name: `log-fictif-${jour}-${etd}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) };
}
const ETAPES = [
  { jour: 11, dep: 'PPPP', arr: 'QQQQ', etd: '0430', eta: '0640', bloc: ['0430', '0640'] },
  { jour: 11, dep: 'QQQQ', arr: 'RRRR', etd: '0806', eta: '0848', bloc: ['0806', '0848'] },
  { jour: 11, dep: 'SSSS', arr: 'QQQQ', etd: '1712', eta: '1906', bloc: ['1712', '1906'] },
  { jour: 11, dep: 'QQQQ', arr: 'PPPP', etd: '1930', eta: '2048', bloc: ['1930', '2048'] },
];
const capture = (pg, nom, clip) => pg.screenshot({ path: path.join(SORTIES, `v121-${nom}.png`), ...(clip ? { clip } : {}) });
const menu = async (pg, id) => { if (await pg.isHidden('#menu')) await pg.click('#btn-menu'); await pg.click(id); };
const fichesDb = (pg) => pg.evaluate(async () => {
  const base = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
  const tout = await new Promise((ok) => { const q = base.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); });
  base.close();
  return tout.filter((f) => !f.type).sort((a, b) => a.etd.localeCompare(b.etd)).map((f) => ({ id: f.id, etd: f.etd, paxBase: f.paxBase || '', pax: f.pax || '' }));
});
async function poser(pg, BASE, parEtd) {
  await pg.evaluate(async (parEtd) => {
    const base = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
    const tout = await new Promise((ok) => { const q = base.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); });
    const tx = base.transaction('fiches', 'readwrite');
    for (const f of tout) if (!f.type && parEtd[f.etd]) tx.objectStore('fiches').put({ ...f, ...parEtd[f.etd] });
    await new Promise((ok) => { tx.oncomplete = ok; });
    base.close();
  }, parEtd);
  await pg.goto(BASE);
  await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  await pg.waitForTimeout(300);
}
async function etape(pg, n) { // va à l'étape n (1…) par les flèches
  for (let k = 0; k < 12 && !(await pg.textContent('#indication')).startsWith(`${n} /`); k++) {
    const t = await pg.textContent('#indication');
    const cur = /Étape (\d+)/.exec(t);
    await pg.click(!cur || +cur[1] > n ? '#btn-prec' : '#btn-suiv');
    await pg.waitForTimeout(150);
  }
  await pg.waitForTimeout(250);
}
const textes = (pg, cle) => pg.evaluate((cle) => [...document.querySelectorAll(`#calque-textes [data-cle="${cle}"]`)].map((t) => t.getAttribute('aria-label') || t.textContent), cle);
const bulle = (pg) => pg.evaluate(() => {
  const b = document.getElementById('bulle-message');
  if (!b || b.hidden) return null;
  const r = b.getBoundingClientRect(), cs = getComputedStyle(b);
  return { texte: b.textContent, place: b.dataset.place, genre: b.className, r: { l: r.left, t: r.top, w: r.width, h: r.height }, taille: cs.fontSize, poids: cs.fontWeight, couleur: cs.color };
});
const caseEtape = (pg) => pg.evaluate(() => { const r = document.getElementById('fiche').getBoundingClientRect(); const k = r.width / 827; return { cx: r.left + 402.6 * k, cy: r.top + 70.85 * k }; });

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch();
  const ctx = await nav.newContext({ viewport: { width: 1080, height: 810 }, deviceScaleFactor: 2, hasTouch: true, serviceWorkers: 'block', colorScheme: 'light', acceptDownloads: true });
  await ctx.route('**/ressources/terrains.txt', (r) => r.fulfill({ status: 200, contentType: 'text/plain', body: TERRAINS }));
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { if (/faux-nas\/.*access control/.test(e.message)) return; ko++; console.log('KO  erreur JS :', e.message); });
  await pg.goto(BASE);
  await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  verif('Version affichée', await pg.textContent('#version'), 'v1.21');
  const logs = await Promise.all(ETAPES.map(fauxLog));

  // ================= F94 : import → bulle sur la case du n° d'étape =================
  await pg.setInputFiles('#choix-fichiers', logs);
  await pg.waitForFunction((n) => new RegExp(`/ ${n}$`).test(document.getElementById('indication').textContent), ETAPES.length, { timeout: 30000 });
  await pg.waitForFunction(() => { const b = document.getElementById('bulle-message'); return b && !b.hidden && !/^Lecture de/.test(b.textContent); }, null, { timeout: 15000 });
  await etape(pg, 1);
  let b = await bulle(pg);
  console.log('    bulle :', JSON.stringify(b));
  const ce = await caseEtape(pg);
  // centrée sur la case ; un long message (plusieurs lignes) descend depuis le haut de la zone, en couvrant la case
  vrai('F94 : bulle centrée sur la case du n° d’étape', b && b.place === 'case' && Math.abs(b.r.l + b.r.w / 2 - ce.cx) < 2 && (Math.abs(b.r.t + b.r.h / 2 - ce.cy) < 2 || (b.r.t <= ce.cy && b.r.t + b.r.h >= ce.cy)), JSON.stringify(ce));
  verif('F94 : texte blanc gras 18 px', b && [b.couleur, b.poids, b.taille], ['rgb(255, 255, 255)', '700', '18px']);
  verif('F94 : rien dans la barre grise', await pg.isVisible('#message'), false);
  await capture(pg, 'f94-bulle-import');
  // les touchers à côté passent : la bulle ne couvre que sa place
  vrai('F94 : la fiche reste touchable à côté', await pg.evaluate(() => { const e = document.elementFromPoint(60, innerHeight - 60); return e && !e.closest('#bulle-message'); }));
  await pg.click('#bulle-message');
  verif('F94 : toucher la bulle la ferme', await bulle(pg), null);

  // ================= F95 : pleine largeur (iPad 1080 × 810) =================
  const mesure = () => pg.evaluate(() => {
    const p = document.getElementById('page').getBoundingClientRect();
    return { l: Math.round(p.width), gauche: Math.round(p.left), droite: Math.round(innerWidth - p.right), classe: document.body.classList.contains('fiche-pleine-largeur') };
  });
  let m = await mesure();
  console.log('    1080 × 810 :', JSON.stringify(m));
  vrai('F95 : 1080 × 810 : pleine largeur, bandes fines ~12 px', m.classe && m.gauche >= 9 && m.gauche <= 15 && m.droite >= 9 && m.droite <= 15, JSON.stringify(m));
  const larg1080 = m.l;
  await capture(pg, 'f95-ipad-1080-pleine-largeur');
  // Notes et taps à leur place : note fictive à (60, 720) unités sur l'étape 2
  const NOTE = { id: 'note-f95', x: 60, y: 660, l: 300, h: 40, runs: [{ t: 'Note fictive', taille: 16, couleur: '#0a6b2b', gras: true }] };
  await poser(pg, BASE, { '0806': { notes: [NOTE] } });
  await etape(pg, 2);
  const place = () => pg.evaluate(() => {
    const f = document.getElementById('fiche').getBoundingClientRect(); const k = f.width / 827;
    const n = document.querySelector('#calque-notes rect[data-id="note-f95"]').getBoundingClientRect();
    const z = document.querySelector('#calque-zones rect[data-cle="fret"]').getBoundingClientRect();
    return { note: [Math.round((n.left - f.left) / k), Math.round((n.top - f.top) / k)], fret: [Math.round((z.left - f.left) / k), Math.round((z.top - f.top) / k)] };
  });
  const p1 = await place();
  verif('F95 : note et zone FRET à leur place (unités 827)', p1, { note: [60, 660], fret: [555, 114] });
  await pg.click('#calque-zones rect[data-cle="fret"]');
  vrai('F95 : toucher la case FRET ouvre sa saisie', await pg.isVisible('#dlg-saisie'));
  await pg.click('#saisie-annuler');
  // bas de la fiche atteint en défilant
  const bas = await pg.evaluate(() => { const s = document.getElementById('scene'); s.scrollTop = 0; const f = document.getElementById('fiche').getBoundingClientRect(); return { basFiche: Math.round(f.top + 630 * f.width / 827), basEcran: Math.round(s.getBoundingClientRect().bottom) }; });
  vrai('F95 : le bas de la fiche est sous l’écran (petit défilement)', bas.basFiche > bas.basEcran && bas.basFiche - bas.basEcran < 260, JSON.stringify(bas));
  // F94 : fiche défilée → bulle en haut (message de réimport)
  await pg.evaluate(() => { document.getElementById('scene').scrollTop = 320; });
  await pg.waitForTimeout(200);
  await pg.setInputFiles('#choix-fichiers', [logs[1]]);
  await pg.waitForFunction(() => { const b = document.getElementById('bulle-message'); return b && !b.hidden && !/^Lecture de/.test(b.textContent); }, null, { timeout: 15000 });
  b = await bulle(pg);
  const haut = await pg.evaluate(() => document.getElementById('scene').getBoundingClientRect().top);
  console.log('    bulle (défilée) :', JSON.stringify(b));
  vrai('F94 : fiche défilée → bulle en haut au centre, sous la barre', b && b.place === 'haut' && Math.abs(b.r.t - haut - 8) < 2 && Math.abs(b.r.l + b.r.w / 2 - 540) < 2);
  await capture(pg, 'f94-bulle-fiche-defilee');
  await pg.click('#bulle-message');
  // zoom aux doigts (Ctrl + molette) à partir de cette base, puis changement d'étape = 100 % et en haut
  await pg.evaluate(() => { document.getElementById('scene').scrollTop = 0; });
  await pg.mouse.move(500, 400);
  await pg.keyboard.down('Control'); await pg.mouse.wheel(0, -80); await pg.keyboard.up('Control');
  await pg.waitForTimeout(400);
  const z = await pg.evaluate(() => ({ zoom: +document.getElementById('page').dataset.zoom, l: Math.round(document.getElementById('page').getBoundingClientRect().width) }));
  vrai('F95 : zoom aux doigts à partir de la pleine largeur', z.zoom > 150 && Math.abs(z.l - larg1080 * z.zoom / 100) < larg1080 * 0.01, JSON.stringify(z));
  await pg.click('#btn-suiv'); await pg.waitForTimeout(400);
  const apres = await pg.evaluate(() => ({ zoom: document.getElementById('page').dataset.zoom, haut: document.getElementById('scene').scrollTop, l: Math.round(document.getElementById('page').getBoundingClientRect().width) }));
  verif('F95 : changer d’étape → 100 % et en haut', apres, { zoom: '100', haut: 0, l: larg1080 });
  // Réglage « Fiche entière »
  await menu(pg, '#btn-reglages'); await pg.waitForSelector('#dlg-reglages:not([hidden])');
  verif('F95 : réglage par défaut', await pg.inputValue('#reglage-affichage'), 'largeur');
  await pg.selectOption('#reglage-affichage', 'entiere');
  await pg.click('#reglages-fermer'); await pg.waitForTimeout(300);
  m = await mesure();
  vrai('F95 : « Fiche entière » : comme avant (fiche ajustée à la hauteur)', !m.classe && m.l < larg1080 - 40 && Math.abs(m.gauche - m.droite) <= 1, JSON.stringify(m));
  await capture(pg, 'f95-ipad-1080-fiche-entiere');
  await pg.goto(BASE); await pg.waitForSelector('body[data-pret="1"]'); await pg.waitForTimeout(300);
  verif('F95 : réglage gardé sur l’appareil', (await mesure()).classe, false);
  await menu(pg, '#btn-reglages'); await pg.waitForSelector('#dlg-reglages:not([hidden])');
  await pg.selectOption('#reglage-affichage', 'largeur');
  await pg.click('#reglages-fermer'); await pg.waitForTimeout(300);
  for (const [nom, vue] of [['ipad-1024', { width: 1024, height: 768 }], ['pc-1440', { width: 1440, height: 900 }]]) {
    await pg.setViewportSize(vue); await pg.waitForTimeout(500);
    m = await mesure();
    vrai(`F95 : ${nom} : pleine largeur, bandes fines`, m.classe && m.gauche >= 9 && m.gauche <= 15 && m.droite >= 9 && m.droite <= 15, JSON.stringify(m));
    await capture(pg, `f95-${nom}-pleine-largeur`);
  }
  await pg.setViewportSize({ width: 1024, height: 768 });
  await menu(pg, '#btn-reglages'); await pg.waitForSelector('#dlg-reglages:not([hidden])');
  await pg.selectOption('#reglage-affichage', 'entiere'); await pg.click('#reglages-fermer'); await pg.waitForTimeout(400);
  await capture(pg, 'f95-ipad-1024-fiche-entiere');
  await menu(pg, '#btn-reglages'); await pg.waitForSelector('#dlg-reglages:not([hidden])');
  await pg.selectOption('#reglage-affichage', 'largeur'); await pg.click('#reglages-fermer'); await pg.waitForTimeout(300);
  // téléphone : rien ne change (déjà pleine largeur)
  await pg.setViewportSize({ width: 412, height: 900 }); await pg.waitForTimeout(500);
  const tel1 = await mesure();
  await pg.evaluate(() => localStorage.setItem('fsv-affichage-fiche', 'entiere'));
  await pg.setViewportSize({ width: 412, height: 901 }); await pg.waitForTimeout(500);
  const tel2 = await mesure();
  await pg.evaluate(() => localStorage.removeItem('fsv-affichage-fiche'));
  verif('F95 : téléphone 412 : même fiche dans les deux réglages', [tel1.l, tel1.classe], [tel2.l, false]);
  await pg.setViewportSize({ width: 1080, height: 810 }); await pg.waitForTimeout(500);

  // ================= F92 : PAX 2 → 1 → 0 → 2 =================
  await etape(pg, 1);
  const saisir = async (cle, v) => { await pg.click(`#calque-zones rect[data-cle="${cle}"]`); await pg.fill('#saisie-valeur', v); await pg.click('#saisie-valider'); await pg.waitForTimeout(250); };
  const etat = async () => ({ base: await textes(pg, 'paxBase'), total: await textes(pg, 'paxTotal'), pob: await textes(pg, 'pob'), masque: await pg.evaluate(() => document.querySelectorAll('#calque-formes rect').length) });
  verif('F92 : sans passager tapé : total et POB vides (comme avant)', [await textes(pg, 'paxTotal'), await textes(pg, 'pob')], [[], []]);
  await saisir('pax', '0');
  verif('F92 : défaut 2 + 0 passager → total 2, POB 4', [await textes(pg, 'paxTotal'), await textes(pg, 'pob'), await textes(pg, 'paxBase')], [['2'], ['4'], []]);
  const choisir = async (v) => {
    await pg.click('#calque-zones rect[data-cle="paxBase"]');
    await pg.waitForSelector('#dlg-pax-base:not([hidden])');
    await pg.click(`#pax-base-choix button[data-v="${v}"]`);
    await pg.waitForTimeout(300);
  };
  await pg.click('#calque-zones rect[data-cle="paxBase"]');
  await pg.waitForSelector('#dlg-pax-base:not([hidden])');
  verif('F92 : fenêtre : trois boutons 0 1 2 + Fermer, pas de clavier', await pg.evaluate(() => [[...document.querySelectorAll('#pax-base-choix button')].map((x) => x.textContent), !!document.querySelector('#dlg-pax-base input'), document.getElementById('pax-base-fermer').textContent]), [['0', '1', '2'], false, 'Fermer']);
  await capture(pg, 'f92-fenetre');
  await pg.click('#pax-base-choix button[data-v="1"]'); await pg.waitForTimeout(300);
  verif('F92 : un toucher choisit et ferme', await pg.isVisible('#dlg-pax-base'), false);
  verif('F92 : 1 + 0 passager → total 1, POB 3, « 1 » redessiné', [await textes(pg, 'paxTotal'), await textes(pg, 'pob'), await textes(pg, 'paxBase')], [['1'], ['3'], ['1']]);
  const st = await pg.evaluate(() => { const t = document.querySelector('#calque-textes text[data-cle="paxBase"]'); return [t.getAttribute('fill'), t.getAttribute('font-weight')]; });
  verif('F92 : chiffre noir, Helvetica normal (comme le texte imprimé)', st, ['#000000', '400']);
  const clipPax = await pg.evaluate(() => { const f = document.getElementById('fiche').getBoundingClientRect(); const k = f.width / 827; return { x: f.left + 470 * k, y: f.top + 50 * k, width: 300 * k, height: 70 * k }; });
  await capture(pg, 'f92-pax-1-ecran', clipPax);
  let db = await fichesDb(pg);
  verif('F92 : recopié sur les étapes suivantes', db.map((f) => f.paxBase), ['1', '1', '1', '1']);
  await etape(pg, 2);
  await choisir('0');
  db = await fichesDb(pg);
  verif('F92 : changé à l’étape 2 → pas l’étape 1 (précédente)', db.map((f) => f.paxBase), ['1', '0', '0', '0']);
  await saisir('pax', '3');
  verif('F92 : 0 + 3 passagers → total 3, POB 5', [await textes(pg, 'paxTotal'), await textes(pg, 'pob'), await textes(pg, 'paxBase')], [['3'], ['5'], ['0']]);
  await capture(pg, 'f92-pax-0-ecran', clipPax);
  // mode sombre : chiffre éclairci comme le texte du modèle, masque assombri comme le fond
  await pg.emulateMedia({ colorScheme: 'dark' });
  await pg.waitForFunction(() => document.body.classList.contains('sombre'));
  await pg.waitForTimeout(400);
  const sombre = await pg.evaluate(() => [document.querySelector('#calque-textes text[data-cle="paxBase"]').getAttribute('fill'), document.getElementById('fond-page').getAttribute('fill')]);
  vrai('F92 : mode sombre : chiffre clair sur fond sombre', sombre[0] !== '#000000', JSON.stringify(sombre));
  await capture(pg, 'f92-pax-0-sombre', clipPax);
  await pg.emulateMedia({ colorScheme: 'light' });
  await pg.waitForFunction(() => !document.body.classList.contains('sombre'));
  // PDF : chiffre redessiné (texte « 0 » posé à la place du « 2 » de la 2e fiche, à droite sur la feuille 1)
  await menu(pg, '#btn-pdf');
  await pg.waitForSelector('#dlg-pdf:not([hidden])', { timeout: 30000 });
  const [tele] = await Promise.all([pg.waitForEvent('download'), pg.click('#pdf-telecharger')]);
  const octetsPdf = fs.readFileSync(await tele.path());
  fs.writeFileSync(path.join(SORTIES, 'v121-fiches.pdf'), octetsPdf);
  await pg.evaluate(() => { document.getElementById('dlg-pdf').hidden = true; });
  const pdf = await pg.evaluate(async (b64) => {
    const pdfjs = await import('./vendor/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.mjs';
    const d = await pdfjs.getDocument({ data: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) }).promise; const p = await d.getPage(1);
    const tc = await p.getTextContent();
    const S = 595.32 / 827, K = 420.96 / 595.32, Y = (yu) => (841.92 - yu * S) * K;
    // centre attendu du chiffre : x 552,33, y 120,33 − 34,7 (bloc PAX remonté) ; fiche 1 à gauche, fiche 2 à droite
    const pres = (x0, ch) => tc.items.filter((i) => i.str === ch && Math.abs(i.transform[4] - (x0 + 549 * S * K)) < 4 && Math.abs(i.transform[5] - Y(93.6)) < 4).length;
    const vp = p.getViewport({ scale: 4 }); const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    await p.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    const zx = (x0) => Math.round((x0 + 470 * S * K) * 4), zy = Math.round((595.32 - Y(50)) * 4);
    const morceau = document.createElement('canvas'); morceau.width = Math.round(600 * S * K * 4 * 1.4); morceau.height = Math.round(70 * S * K * 4);
    morceau.getContext('2d').drawImage(c, zx(0), zy, morceau.width / 2, morceau.height, 0, 0, morceau.width / 2, morceau.height);
    morceau.getContext('2d').drawImage(c, zx(420.96), zy, morceau.width / 2, morceau.height, morceau.width / 2, 0, morceau.width / 2, morceau.height);
    return { un: pres(0, '1'), zero: pres(420.96, '0'), image: morceau.toDataURL('image/png') };
  }, octetsPdf.toString('base64'));
  verif('F92 : PDF : « 1 » (étape 1) et « 0 » (étape 2) redessinés à la place du « 2 »', [pdf.un, pdf.zero], [1, 1]);
  fs.writeFileSync(path.join(SORTIES, 'v121-f92-pax-pdf.png'), Buffer.from(pdf.image.split(',')[1], 'base64'));
  // synchro : la valeur part au faux NAS
  FAUX_SYNC.remettre();
  await menu(pg, '#btn-reglages'); await pg.waitForSelector('#dlg-reglages:not([hidden])');
  await pg.evaluate((a) => { window.__adresseNasTest = a; }, BASE + 'faux-nas'); /* v1.37 : adresse du NAS intégrée (faux NAS) */ await pg.fill('#reglage-cle', FAUX_NAS.cle);
  await pg.click('#reglages-tester');
  await pg.waitForFunction(() => { const p = document.querySelector('#reglages-test'); return p.textContent && p.dataset.etat !== 'en-cours'; }, null, { timeout: 40000 });
  if (await pg.isVisible('#dlg-reglages')) await pg.click('#reglages-fermer');
  const id2 = db[1].id;
  for (let k = 0; k < 40 && !(FAUX_SYNC.registre().elements[id2]); k++) await pg.waitForTimeout(500);
  const e2 = FAUX_SYNC.registre().elements[id2];
  verif('F92 : synchronisé (valeur au faux NAS)', e2 && e2.donnees.paxBase, '0');
  // F94 : message de synchro reçue (autre appareil) → bulle, rien dans la barre grise
  const REG = FAUX_SYNC.registre();
  REG.elements[id2] = { rev: ++REG.rev, maj: Date.now() + 5000, supprime: false, donnees: { ...e2.donnees, paxBase: '1', maj: Date.now() + 5000 } };
  await pg.evaluate(() => window.dispatchEvent(new Event('online')));
  for (let k = 0; k < 30 && (await textes(pg, 'paxBase'))[0] !== '1'; k++) await pg.waitForTimeout(500);
  verif('F92 : valeur reçue d’un autre appareil appliquée (1 + 3 → 4, POB 6)', [await textes(pg, 'paxBase'), await textes(pg, 'paxTotal'), await textes(pg, 'pob')], [['1'], ['4'], ['6']]);
  b = await bulle(pg);
  vrai('F94 : synchro reçue → message en bulle', b && /autre appareil/.test(b.texte) && !(await pg.isVisible('#message')), b && b.texte);
  // Supprimer la saisie → 2
  await pg.click('#btn-supprimer'); await pg.click('#corbeille-saisie'); await pg.click('#confirmer-oui'); await pg.waitForTimeout(400);
  db = await fichesDb(pg);
  verif('F92 : Supprimer la saisie → chiffre remis à 2 (étape 2 seulement), PAX vide', [db[1].paxBase, db[1].pax, await textes(pg, 'paxBase'), db[0].paxBase], ['', '', [], '1']);

  // ================= F93 : bulle nuit, téléphone =================
  const champs = {};
  for (const e of ETAPES) champs[e.etd] = { blocDep: e.bloc[0], blocArr: e.bloc[1] };
  await poser(pg, BASE, champs);
  for (let k = 0; k < 12 && (await pg.textContent('#indication')) !== 'Récapitulatif'; k++) await pg.click('#btn-suiv');
  await pg.waitForSelector('#recap:not([hidden]) .recap-nuit');
  verif('F94 : bulle « champs à taper » fermée en quittant la fiche (Récapitulatif)', await bulle(pg), null);
  for (const sombreR of [false, true]) {
    await pg.emulateMedia({ colorScheme: sombreR ? 'dark' : 'light' });
    await pg.waitForFunction((s) => document.body.classList.contains('sombre') === s, sombreR);
    for (const w of [360, 412]) {
      await pg.setViewportSize({ width: w, height: 800 }); await pg.waitForTimeout(500);
      const r = await pg.evaluate(() => [...document.querySelectorAll('.recap-nuit')].map((e) => {
        const rb = e.getBoundingClientRect(), lune = e.querySelector('.picto').getBoundingClientRect(), tx = e.querySelector('.recap-nuit-texte');
        const ch = e.querySelector('.recap-nuit-chiffres'), at = e.querySelector('.recap-nuit-att');
        const rt = tx.getBoundingClientRect();
        return { texte: tx.textContent, chiffres: parseFloat(getComputedStyle(ch).fontSize), att: at ? parseFloat(getComputedStyle(at).fontSize) : null, gras: getComputedStyle(ch).fontWeight,
          heures: parseFloat(getComputedStyle(document.querySelector('.recap-heures')).fontSize),
          lune: Math.round(lune.width), luneGauche: Math.round(lune.left - rb.left), dedans: rt.left >= lune.right - 0.5 && rt.right <= rb.right + 0.5 && e.scrollWidth <= e.clientWidth + 0.5 };
      }));
      console.log(`    ${w} ${sombreR ? 'sombre' : 'clair'} :`, JSON.stringify(r));
      vrai(`F93 : ${w} px ${sombreR ? 'sombre' : 'clair'} : gras, 15 px au moins, jusqu'à la taille des heures, sans chevauchement`,
        r.length && r.every((x) => x.gras >= 700 && x.chiffres >= 15 && x.chiffres <= x.heures && x.dedans && x.lune < x.chiffres && x.luneGauche <= 7 && (x.att === null || x.att >= x.chiffres * 0.8 - 0.01)));
      await capture(pg, `f93-recap-${w}-${sombreR ? 'sombre' : 'clair'}`);
    }
  }
  await pg.emulateMedia({ colorScheme: 'light' });
  await pg.setViewportSize({ width: 1080, height: 810 }); await pg.waitForTimeout(400);
  const paysage = await pg.evaluate(() => getComputedStyle(document.querySelector('.recap-nuit')).fontSize);
  verif('F93 : iPad paysage inchangé (25 px)', paysage, '25px');

  await nav.close();
  srv.close();
  console.log(ko ? `\n${ko} KO` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
