// Test ciblé et COURT de la v1.41 (et v1.42 : ensemble SLOT descendu, tolérance rouge et grasse) : F139 (SLOT : une seule case, tolérance imprimée dessous, historique, CNL, vider,
// effacer l'historique ; ETD / ETA / dixièmes / F128 jamais touchés ; réimport ; fiches à 2 cases reprises ; « Supprimer la
// saisie » ; archive ; écran et PDF ; synchro simulée). Valeurs FICTIVES, faux NAS seulement.
// Lancement : outils/nodew.sh tests/v141.test.cjs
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
async function fauxLog({ dep, arr, etd }) {
  const d = await PDFLib.PDFDocument.create();
  const p = d.addPage([612, 792]);
  const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const t = (s, x, y) => p.drawText(s, { x, y, size: 9, font: f });
  t(`${dep} — ${arr} (Mar 11, 2030) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
  t('ETE', 18, 724); t('0h50m', 18, 712); t('Distance', 65, 724); t('260NM', 65, 712);
  t('ETD', 246, 724); t(`${etd}Z`, 246, 712); t('Altitude', 544, 724); t('FL190', 544, 712);
  return { name: `log-fictif-${dep}-${etd}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) };
}
const fiches = (pg) => pg.evaluate(async () => {
  const b = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
  const t = await new Promise((ok) => { const q = b.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); }); b.close();
  return t.filter((x) => !x.type).sort((x, y) => x.dep.localeCompare(y.dep));
});
const menu = async (pg, id) => { if (await pg.isHidden('#menu')) await pg.click('#btn-menu'); await pg.click(id); };
const caseSlot = (pg) => pg.$$eval('#calque-textes text[data-cle="slot1"]', (l) => l.map((t) => t.textContent).join('|'));
const ouvrir = async (pg) => { await pg.click('#calque-zones [data-cle="slot1"]'); await pg.waitForSelector('#dlg-saisie:not([hidden])'); };
const taper = async (pg, v) => { await ouvrir(pg); await pg.fill('#saisie-valeur', v); await pg.click('#saisie-valider'); await pg.waitForTimeout(150); };
const histo = async (pg) => { await ouvrir(pg); const h = await pg.$$eval('#slot-histo li', (l) => l.map((x) => x.querySelector('strong').textContent + (x.querySelector('.actif') ? '*' : ''))); await pg.click('#saisie-annuler'); return h; };
const horaires = (pg) => pg.evaluate(() => ['etd', 'eta', 'tempsVol'].map((k) => [...document.querySelectorAll(`#calque-textes text[data-cle="${k}"]`)].map((t) => t.textContent).join('|')).concat(document.querySelectorAll('#calque-manquants .chevauchement').length));
// Encre (pixels pas blancs) dans un PNG, zone en fraction de la page 827 : { u: px par unité, x0, y0 } origine
const encre = (pg, png, u, x0, y0, [x, y, l, h]) => pg.evaluate(async ({ b, r }) => {
  const i = new Image(); i.src = `data:image/png;base64,${b}`; await i.decode();
  const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0);
  const d = g.getImageData(...r.map(Math.round)).data; let n = 0;
  for (let k = 0; k < d.length; k += 4) if (Math.min(d[k], d[k + 1], d[k + 2]) < 200) n++;
  return n;
}, { b: png.toString('base64'), r: [x0 + x * u, y0 + y * u, l * u, h * u] });
// v1.42 : ensemble descendu de 20 : place d'avant du mot « SLOT » vide ; reste de l'ancienne case du bas (entre la case
// descendue et l'ovale ETD) vide hors libellé ; libellé ; mot et bord gauche de la case à leur nouvelle place
const ZONES = { basCadre: [10, 400, 129, 24], basGauche: [10, 382.5, 5, 40], basDroite: [134, 382.5, 5, 40], motAvant: [40, 286, 70, 22], libelle: [15, 384, 118, 14], hautCadre: [11, 350, 3, 20], mot: [49, 309, 53, 18] };

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch();
  FAUX_SYNC.remettre();
  let vraiNas = 0;
  const contexte = async (viewport, isMobile, colorScheme = 'light') => {
    const ctx = await nav.newContext({ viewport, isMobile, hasTouch: true, deviceScaleFactor: 2, colorScheme, serviceWorkers: 'block', acceptDownloads: true });
    await ctx.route('https://grisonb.synology.me/**', (r) => { vraiNas++; r.abort(); });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => { ko++; console.log('KO  erreur JS :', e.message); });
    await pg.goto(BASE); await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
    return pg;
  };
  const connecter = async (pg) => {
    await menu(pg, '#btn-reglages'); await pg.fill('#reglage-cle', FAUX_NAS.cle); await pg.click('#reglages-tester');
    await pg.waitForFunction(() => !document.getElementById('reglages-connecte').hidden, null, { timeout: 20000 }); await pg.click('#reglages-fermer');
  };
  const controleZones = async (pg, nom, png, u, x0, y0) => {
    const n = {}; for (const [k, z] of Object.entries(ZONES)) n[k] = await encre(pg, png, u, x0, y0, z);
    verif(`${nom} : case du bas effacée, libellé sous la case, case du haut intacte`, [n.basCadre, n.basGauche, n.basDroite, n.motAvant, n.libelle > 50, n.hautCadre > 20, n.mot > 50], [0, 0, 0, 0, true, true, true]);
  };
  const controleEcran = async (pg, nom, fichier) => {
    await pg.waitForFunction(() => !document.querySelector('#calque-eclat *')); // halo de la case touchée éteint (v1.50 : il suit le bord de la case)
    await pg.screenshot({ path: path.join(SORTIES, fichier) });
    const r = await pg.evaluate(() => { const m = document.querySelector('#calque-zones').getScreenCTM(); return [m.a, m.e, m.f]; });
    if (nom) await controleZones(pg, nom, fs.readFileSync(path.join(SORTIES, fichier)), r[0] * 2, r[1] * 2, r[2] * 2);
    const b = await pg.evaluate(() => { const f = (k) => document.querySelector(`#calque-textes text[data-cle="${k}"]`).getBBox(); const t = f('slotTolerance'), e = document.querySelector('#calque-textes text[data-cle="slotTolerance"]'); return [t.x >= 9.9, t.x + t.width <= 138.5, Math.abs(t.x + t.width / 2 - 74.17) < 1.5, t.y + t.height < 426, e.getAttribute('font-weight')]; });
    verif(`${nom || fichier} : libellé gras, centré, ne déborde pas, au-dessus de l’ovale ETD`, b, [true, true, true, true, '700']);
  };

  // ---------- iPad ----------
  const A = await contexte({ width: 820, height: 1180 }, false);
  verif('Version affichée', await A.textContent('#version'), `v${/VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(RACINE, 'js', 'version.js'), 'utf8'))[1]}`);
  await connecter(A);
  await A.setInputFiles('#choix-fichiers', [await fauxLog({ dep: 'PPPP', arr: 'QQQQ', etd: '0800' }), await fauxLog({ dep: 'QQQQ', arr: 'PPPP', etd: '1000' })]);
  await A.waitForFunction(() => /\/ 2$/.test(document.getElementById('indication').textContent), null, { timeout: 30000 });
  await A.waitForTimeout(500);
  verif('Import normal : 2 étapes', (await fiches(A)).length, 2);
  verif('Case SLOT unique', await A.$$eval('#calque-zones [data-cle^="slot"]', (l) => l.map((x) => x.dataset.cle)), ['slot1']);
  const h0 = await horaires(A);
  await taper(A, '1130'); // après l'ETD de l'étape suivante : ne doit créer aucun chevauchement F128
  verif('Slot tapé', await caseSlot(A), '11|30');
  await taper(A, '1145');
  verif('2 slots : le plus récent en haut, actif', await histo(A), ['11h45*', '11h30']);
  await controleEcran(A, 'iPad', 'v142-ipad.png');
  await ouvrir(A);
  verif('Fenêtre : heure de saisie de l’appareil', (await A.$$eval('#slot-histo span', (l) => l.map((x) => /^tapé à \d\d:\d\d( · actif)?$/.test(x.textContent)))), [true, true]);
  verif('Fenêtre : « Effacer » seul (v1.49 : plus de « Vider la case »)', [await A.isVisible('#saisie-effacer'), await A.locator('#slot-vider').count()], [true, 0]);
  await A.screenshot({ path: path.join(SORTIES, 'v142-ipad-fenetre.png') });
  await A.click('#slot-histo li:nth-child(2) button'); await A.waitForTimeout(150);
  verif('Ancien slot réactivé, sans doublon', [await caseSlot(A), await histo(A)], ['11|30', ['11h45', '11h30*']]);
  await ouvrir(A); await A.click('#slot-cnl'); await A.waitForTimeout(150);
  verif('CNL : affiché et noté', [await caseSlot(A), await histo(A)], ['CNL', ['CNL*', '11h45', '11h30']]);
  await ouvrir(A); await A.click('#saisie-valider'); await A.waitForTimeout(150);
  verif('CNL : Valider sans rien taper ne change rien', await caseSlot(A), 'CNL');
  await A.screenshot({ path: path.join(SORTIES, 'v142-ipad-cnl.png') });
  verif('ETD / ETA / dixièmes / F128 inchangés', await horaires(A), h0);

  // Réimport du log modifié : slot et historique gardés, ETD du nouveau log
  await A.setInputFiles('#choix-fichiers', await fauxLog({ dep: 'PPPP', arr: 'QQQQ', etd: '0830' }));
  await A.waitForSelector('#dlg-choix:not([hidden])', { timeout: 20000 });
  await A.click('#dlg-choix button:has-text("Mettre à jour")'); await A.waitForTimeout(600);
  let f = (await fiches(A))[0];
  verif('Réimport : ETD du log, slot + historique gardés', [f.etd, f.slot1, f.slotHisto.map((x) => x.v)], ['0830', 'CNL', ['CNL', '1145', '1130']]);

  // PDF imprimé (CNL) : rendu par pdf.js
  const pdf = async (nom) => {
    await menu(A, '#btn-pdf'); await A.waitForSelector('#dlg-pdf:not([hidden])', { timeout: 20000 });
    const [dl] = await Promise.all([A.waitForEvent('download'), A.click('#pdf-telecharger')]);
    const p = path.join(SORTIES, `${nom}.pdf`); await dl.saveAs(p);
    const r = await A.evaluate(async (b) => {
      const pj = await import('./vendor/pdf.min.mjs'); pj.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.mjs';
      const page = await (await pj.getDocument({ data: Uint8Array.from(atob(b), (c) => c.charCodeAt(0)) }).promise).getPage(1);
      const v = page.getViewport({ scale: 2.5 }), c = document.createElement('canvas'); c.width = v.width; c.height = v.height;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); await page.render({ canvasContext: g, viewport: v }).promise;
      return { png: c.toDataURL('image/png').split(',')[1], textes: (await page.getTextContent()).items.map((i) => i.str) };
    }, fs.readFileSync(p).toString('base64'));
    const png = Buffer.from(r.png, 'base64'); fs.writeFileSync(path.join(SORTIES, `${nom}.png`), png);
    return { png, textes: r.textes };
  };
  const P = await pdf('v142-pdf');
  await controleZones(A, 'PDF', P.png, (841.92 / 2 / 827) * 2.5, 0, 0);
  verif('PDF : « CNL » et tolérance imprimés, pas l’historique', [P.textes.filter((t) => t === 'CNL').length, P.textes.filter((t) => t === '(-5 min / +10 min)').length, P.textes.some((t) => /1145|11h45/.test(t))], [1, 2, false]);

  // Effacer l'historique (Annuler puis Oui), vider
  await ouvrir(A); await A.click('#slot-effacer-histo'); await A.waitForSelector('#dlg-confirmer:not([hidden])');
  verif('Effacer l’historique : question simple', [await A.textContent('#confirmer-titre'), await A.isHidden('#confirmer-texte'), await A.textContent('#confirmer-oui'), await A.textContent('#confirmer-non')], ['Effacer l’historique des slots ?', true, 'Oui', 'Annuler']);
  await A.click('#confirmer-non'); await A.waitForTimeout(100);
  verif('… Annuler : liste gardée', await A.$$eval('#slot-histo li', (l) => l.length), 3);
  await A.click('#slot-effacer-histo'); await A.click('#confirmer-oui'); await A.waitForTimeout(200);
  verif('… Oui : liste vide, case gardée', [await A.$$eval('#slot-histo li', (l) => l.length), await caseSlot(A), await A.isVisible('#slot-histo-vide')], [0, 'CNL', true]);
  await A.click('#saisie-annuler');
  await taper(A, '1200'); await ouvrir(A); await A.click('#saisie-effacer'); await A.click('#saisie-valider'); await A.waitForTimeout(150);
  verif('Vider : case vide, historique gardé', [await caseSlot(A), await histo(A)], ['', ['12h00']]);
  await taper(A, '1215');

  // ---------- Téléphone : reçoit la synchro ; ancienne fiche à 2 slots ----------
  const B = await contexte({ width: 390, height: 844 }, true);
  const surNas = () => Object.values(FAUX_SYNC.registre().elements).some((e) => e.donnees && e.donnees.slot1 === '1215');
  for (let k = 0; k < 40 && !surNas(); k++) await A.waitForTimeout(300);
  await connecter(B);
  for (let k = 0; k < 40 && (await fiches(B)).length < 2; k++) await B.waitForTimeout(300);
  await B.waitForTimeout(500);
  f = (await fiches(B))[0];
  verif('Synchro simulée : slot et historique sur le téléphone', [f.slot1, f.slotHisto.map((x) => x.v), f.slotHisto.every((x) => x.t > 0)], ['1215', ['1215', '1200'], true]);
  const poserAncien = (o) => B.evaluate(async (v) => {
    const b = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
    const m = b.transaction('fiches', 'readwrite'), s = m.objectStore('fiches');
    const t = await new Promise((ok) => { const q = s.getAll(); q.onsuccess = () => ok(q.result); });
    for (const x of t.filter((y) => !y.type)) { delete x.slotHisto; Object.assign(x, x.dep === 'PPPP' ? v[0] : v[1]); s.put(x); }
    await new Promise((ok) => { m.oncomplete = ok; }); b.close();
  }, o);
  await poserAncien([{ slot1: '0815', slot2: '0845' }, { slot1: '1010', slot2: '' }]);
  await B.reload(); await B.waitForSelector('body[data-pret="1"]'); await B.waitForTimeout(500);
  while (!(await B.textContent('#indication')).startsWith('Étape 1')) { await B.click('#btn-prec'); await B.waitForTimeout(200); }
  verif('Ancienne fiche à 2 slots : bas actif, haut dans l’historique', [await caseSlot(B), await histo(B)], ['08|45', ['08h45*', '08h15']]);
  await controleEcran(B, 'Téléphone', 'v142-telephone.png');
  await ouvrir(B);
  await B.evaluate(() => { window.__vueTest = { offsetTop: 0, height: 480 }; window.dispatchEvent(new Event('fsv-vue')); }); await B.waitForTimeout(150);
  const g = await B.evaluate(() => { const d = document.querySelector('#dlg-saisie .dialogue').getBoundingClientRect(), v = document.getElementById('saisie-valider').getBoundingClientRect(), c = document.getElementById('slot-cnl').getBoundingClientRect(); return [d.left >= 0 && d.right <= innerWidth, v.bottom <= 480, c.bottom <= 480]; });
  verif('Téléphone, clavier ouvert : fenêtre dans l’écran, Valider et CNL visibles', g, [true, true, true]);
  await B.evaluate(() => { delete window.__vueTest; window.dispatchEvent(new Event('fsv-vue')); }); await B.waitForTimeout(150);
  await B.screenshot({ path: path.join(SORTIES, 'v142-telephone-fenetre.png') });
  await B.click('#saisie-annuler');
  await B.click('#btn-suiv'); await B.waitForTimeout(300);
  verif('Ancienne fiche à 1 slot : actif', [await caseSlot(B), await histo(B)], ['10|10', ['10h10*']]);
  // Mode sombre
  await B.emulateMedia({ colorScheme: 'dark' }); await B.waitForTimeout(900); await controleEcran(B, '', 'v142-telephone-sombre.png');
  await ouvrir(B); await B.screenshot({ path: path.join(SORTIES, 'v142-telephone-fenetre-sombre.png') }); await B.click('#saisie-annuler');

  // Archive, puis « Supprimer la saisie »
  await menu(A, '#btn-archiver'); await A.waitForFunction(() => /Mission archivée/.test(document.getElementById('toast')?.textContent || ''), null, { timeout: 15000 });
  const arch = await A.evaluate(async () => { const s = await import('./js/stockage.js'); const b = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); }); const id = (await new Promise((ok) => { const q = b.transaction('archives').objectStore('archives').getAll(); q.onsuccess = () => ok(q.result); }))[0].id; b.close(); const e = (await s.lireArchive(id)).enregs.find((x) => x.dep === 'PPPP'); return [e.slot1, e.slotHisto.map((x) => x.v)]; });
  verif('Archive : slot et historique gardés', arch, ['1215', ['1215', '1200']]);
  await A.click('#btn-supprimer'); await A.click('#corbeille-saisie'); await A.click('#confirmer-oui'); await A.waitForTimeout(300);
  verif('« Supprimer la saisie » : slot et historique effacés', [await caseSlot(A), await histo(A)], ['', []]);
  verif('Jamais le vrai NAS', vraiNas, 0);
  await nav.close(); srv.close();
  console.log(ko ? `\n${ko} KO` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
