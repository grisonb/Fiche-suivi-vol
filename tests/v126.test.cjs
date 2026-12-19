// Test ciblé et RAPIDE de la v1.26 : F100 (frais d'escale dans le panneau Carnet de vol) : J.1 coché à l'étape 1 d'un jour →
// recopié sur l'autre étape du jour, J.2 proposé le lendemain ; une seule case à la fois ; envoi au faux NAS : « frais »:{ type }
// seulement si une case est cochée ; étape déjà envoyée jamais changée par recopie. Tout est FICTIF (logs, terrains, faux NAS).
// Lancement : outils/nodew.sh tests/v126.test.cjs
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, FAUX_NAS } = require('./commun.cjs');

let ko = 0;
const verif = (nom, obtenu, attendu) => { const ok = JSON.stringify(obtenu) === JSON.stringify(attendu); if (!ok) ko++; console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`); };
async function fauxLog(dep, arr, jour, etd, eta) {
  const d = await PDFLib.PDFDocument.create();
  const p = d.addPage([612, 792]);
  const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const t = (s, x, y) => p.drawText(s, { x, y, size: 9, font: f });
  t(`${dep} — ${arr} (Mar ${jour}, 2030) in Q400ZZZ as MILAN7L (DH8D - DHC-8-400) IFR`, 18, 758.4);
  t('ETE', 18, 724); t('0h50m', 18, 712); t('Distance', 65, 724); t('260NM', 65, 712);
  t('ETD', 246, 724); t(`${etd}Z`, 246, 712); t('ETA', 300, 724); t(`${eta}Z`, 300, 712);
  return { name: `log-${jour}-${etd}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) };
}
const menu = async (pg, id) => { if (await pg.isHidden('#menu')) await pg.click('#btn-menu'); await pg.click(id); };

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch();
  const pg = await (await nav.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, serviceWorkers: 'block' })).newPage();
  pg.on('pageerror', (e) => { if (/faux-nas\/.*access control/.test(e.message)) return; ko++; console.log('KO  erreur JS :', e.message); });
  await pg.goto(BASE); await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  verif('Version affichée', await pg.textContent('#version'), 'v1.26');
  await menu(pg, '#btn-reglages'); await pg.waitForSelector('#dlg-reglages:not([hidden])');
  await pg.evaluate((a) => { window.__adresseNasTest = a; }, BASE + 'faux-nas'); /* v1.37 : adresse du NAS intégrée (faux NAS) */ await pg.fill('#reglage-cle', FAUX_NAS.cle);
  await pg.click('#reglages-tester');
  await pg.waitForFunction(() => { const p = document.querySelector('#reglages-test'); return p.textContent && p.dataset.etat !== 'en-cours'; }, null, { timeout: 40000 });
  if (await pg.isVisible('#dlg-reglages')) await pg.click('#reglages-fermer');
  // jour 1 : deux étapes ; jour 2 (lendemain) : une étape
  await pg.setInputFiles('#choix-fichiers', [await fauxLog('PPPP', 'QQQQ', 11, '0830', '0930'), await fauxLog('QQQQ', 'RRRR', 11, '1030', '1130'), await fauxLog('RRRR', 'PPPP', 12, '0830', '0930')]);
  await pg.waitForFunction(() => /\/ 3$/.test(document.getElementById('indication').textContent), null, { timeout: 30000 });
  await pg.evaluate(async () => {
    const db = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
    const tout = await new Promise((ok) => { const q = db.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); });
    const tx = db.transaction('fiches', 'readwrite');
    for (const f of tout) if (!f.type) tx.objectStore('fiches').put({ ...f, blocDep: f.etd, blocArr: f.eta });
    await new Promise((ok) => { tx.oncomplete = ok; }); db.close();
  });
  await pg.goto(BASE); await pg.waitForSelector('body[data-pret="1"]'); await pg.waitForTimeout(500);
  if (await pg.isVisible('#recap')) await pg.click('.recap-carte');
  const aller = async (n) => { while (!(await pg.textContent('#indication')).startsWith(`Étape ${n}`)) { await pg.click((await pg.textContent('#indication')).match(/Étape (\d+)/)?.[1] > n ? '#btn-prec' : '#btn-suiv'); await pg.waitForTimeout(250); } };
  const frais = () => pg.evaluate(async () => {
    const db = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
    const t = await new Promise((ok) => { const q = db.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); }); db.close();
    return t.filter((f) => !f.type).sort((a, b) => (a.date.split('/').reverse().join('') + a.etd).localeCompare(b.date.split('/').reverse().join('') + b.etd))
      .map((f) => (f.carnet && f.carnet.frais ? f.carnet.frais + (f.carnet.fraisAuto ? ' (proposé)' : '') : ''));
  });
  const coches = () => pg.$$eval('#carnet-frais button[aria-checked="true"]', (l) => l.map((b) => b.dataset.v));
  const envoyer = async () => {
    const avant = Object.keys(FAUX_NAS.vols).length;
    await pg.click('#carnet-envoyer');
    await pg.waitForFunction(() => document.getElementById('dlg-carnet').hidden || /impossible|refus/i.test(document.getElementById('carnet-etat').textContent), null, { timeout: 30000 });
    return Object.keys(FAUX_NAS.vols).length > avant || true;
  };
  const vol = (date, dep) => Object.values(FAUX_NAS.vols).find((v) => v.date === date && v.depart === dep);

  // Étape 1 (jour 1) : J.1
  await aller(1);
  await menu(pg, '#btn-carnet'); await pg.waitForSelector('#dlg-carnet:not([hidden])');
  verif('Bloc FRAIS D’ESCALE : 3 cases, pas de Détachement', await pg.$$eval('#carnet-frais button', (l) => l.map((b) => b.textContent)), ['VOL JOURNÉE', 'J.1', 'J.2']);
  await pg.fill('#carnet-avion', '999'); await pg.fill('#carnet-copi', 'ABC'); await pg.fill('#carnet-mission', 'Mission fictive'); await pg.waitForTimeout(200);
  await pg.click('#carnet-frais [data-v="j1"]'); await pg.waitForTimeout(300);
  verif('J.1 à l’étape 1 : recopié sur l’étape 2 (même jour), J.2 proposé le lendemain', await frais(), ['j1', 'j1', 'j2 (proposé)']);
  verif('… une seule case cochée', await coches(), ['j1']);
  await pg.screenshot({ path: require('node:path').join(__dirname, 'sorties', 'v126-carnet-clair.png') });
  await pg.emulateMedia({ colorScheme: 'dark' }); await pg.waitForFunction(() => document.body.classList.contains('sombre')); await pg.waitForTimeout(300);
  await pg.screenshot({ path: require('node:path').join(__dirname, 'sorties', 'v126-carnet-sombre.png') });
  await pg.emulateMedia({ colorScheme: 'light' }); await pg.waitForTimeout(300);
  await envoyer();
  verif('Faux NAS : dépôt avec « frais »:{ type: j1 } (rien d’autre)', vol('2030-03-11', 'PPPP') && vol('2030-03-11', 'PPPP').frais, { type: 'j1' });

  // Étape 2 : une seule case à la fois ; l'étape 1 déjà envoyée ne change pas
  await aller(2);
  await menu(pg, '#btn-carnet'); await pg.waitForSelector('#dlg-carnet:not([hidden])');
  await pg.click('#carnet-frais [data-v="journee"]'); await pg.waitForTimeout(200);
  const c1 = await coches();
  await pg.click('#carnet-frais [data-v="j2"]'); await pg.waitForTimeout(200);
  const c2 = await coches();
  await pg.click('#carnet-frais [data-v="j2"]'); await pg.waitForTimeout(200);
  verif('Étape 2 : VOL JOURNÉE puis J.2 (une seule case), retoucher J.2 → aucune', [c1, c2, await coches()], [['journee'], ['j2'], []]);
  verif('… l’étape 1 déjà envoyée garde J.1', (await frais())[0], 'j1');
  await pg.click('#carnet-fermer');

  // Étape 3 (lendemain) : J.2 proposé, décoché → envoi sans champ « frais »
  await pg.click('#carnet-frais [data-v="j1"]').catch(() => {});
  await aller(3);
  await menu(pg, '#btn-carnet'); await pg.waitForSelector('#dlg-carnet:not([hidden])');
  const c3 = await coches();
  await pg.click('#carnet-frais [data-v="j2"]'); await pg.waitForTimeout(200);
  verif('Étape 3 : J.2 proposé coché, puis décoché', [c3, await coches()], [['j2'], []]);
  await envoyer();
  const v3 = vol('2030-03-12', 'RRRR');
  verif('Faux NAS : sans case → pas de champ « frais » ; envoi normal (avion, mission, source)', v3 && ['frais' in v3, v3.nomAvion, v3.mission, v3.source], [false, 'M999', 'Mission fictive', 'fiche-suivi-vol']);

  await nav.close(); srv.close();
  console.log(ko ? `${ko} KO` : 'Tout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
