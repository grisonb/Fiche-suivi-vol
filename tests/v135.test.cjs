// Test ciblé et COURT de la v1.35 : F132 (une heure modifiée à la main ne change jamais l'ordre des étapes ; fiches
// déjà mélangées remises en ordre à l'ouverture ; alerte F128 seule). Téléphone 412 × 860 (boutons du bas).
// Import normal de 4 logs fictifs + « Envoyer au Carnet » groupé (faux NAS) dans le bon ordre. Tout est FICTIF.
// Lancement : outils/nodew.sh tests/v135.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, RACINE, FAUX_NAS } = require('./commun.cjs');

const SORTIES = path.join(RACINE, 'tests', 'sorties');
fs.mkdirSync(SORTIES, { recursive: true });
let ko = 0;
const verif = (nom, obtenu, attendu) => {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (!ok) ko++;
  console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`);
};
const TERRAINS = '#Z Europe/Paris\nPPPP 45000 3000 0\nQQQQ 44000 -1000 0\nRRRR 44500 1000 0\nSSSS 45500 2000 0\n';
async function fauxLog({ dep, arr, etd }) {
  const d = await PDFLib.PDFDocument.create();
  const p = d.addPage([612, 792]);
  const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const t = (s, x, y) => p.drawText(s, { x, y, size: 9, font: f });
  t(`${dep} — ${arr} (Mar 11, 2030) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
  t('ETE', 18, 724); t('0h50m', 18, 712); t('Distance', 65, 724); t('260NM', 65, 712);
  t('ETD', 246, 724); t(`${etd}Z`, 246, 712); t('Altitude', 544, 724); t('FL190', 544, 712);
  return { name: `log-fictif-${etd}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) };
}
const ETAPES = [{ dep: 'PPPP', arr: 'QQQQ', etd: '1115' }, { dep: 'QQQQ', arr: 'RRRR', etd: '1230' }, { dep: 'RRRR', arr: 'SSSS', etd: '1400' }, { dep: 'SSSS', arr: 'PPPP', etd: '1630' }];
const ROUTES = ['PPPP-QQQQ', 'QQQQ-RRRR', 'RRRR-SSSS', 'SSSS-PPPP'];
const menu = async (pg, id) => { if (await pg.isHidden('#menu')) await pg.click('#btn-menu'); await pg.click(id); };
const fermerBulle = async (pg) => { if (await pg.isVisible('#bulle-message').catch(() => false)) await pg.click('#bulle-message'); await pg.waitForTimeout(150); };
const bulle = async (pg) => ((await pg.isVisible('#bulle-message').catch(() => false)) ? (await pg.textContent('#bulle-message')).trim() : '');
const texteCase = (pg, cle) => pg.$$eval(`#calque-textes text[data-cle="${cle}"]`, (t) => t.map((x) => x.textContent).join(''));
// Ordre vu partout : flèches (« Étape N / M » + trajet affiché), boutons du bas, Récapitulatif
async function ordre(pg) {
  await pg.click('.etapes-bas-liste button >> nth=0'); await pg.waitForTimeout(200);
  const fleches = [];
  for (let i = 0; i < 4; i++) {
    fleches.push(`${await pg.textContent('#indication')} ${await texteCase(pg, 'dep')}-${await texteCase(pg, 'arr')}`);
    await pg.click('#btn-suiv'); await pg.waitForTimeout(150);
  }
  const recap = (await pg.textContent('#indication')) === 'Récapitulatif'
    ? await pg.$$eval('#recap-liste .recap-route', (r) => r.map((x) => x.textContent.replace(/\s*→\s*/, '-').trim())) : ['(pas de Récapitulatif)'];
  const boutons = await pg.$$eval('.etapes-bas-liste .etapes-jour-boutons button', (b) => b.map((x) => x.textContent.trim()).filter((t) => t !== 'R'));
  await pg.click('.etapes-bas-liste button >> nth=0'); await pg.waitForTimeout(200);
  return { fleches, boutons, recap };
}
const ATTENDU = { fleches: ROUTES.map((r, i) => `Étape ${i + 1} / 4 ${r}`), boutons: ['1', '2', '3', '4'], recap: ROUTES };
async function saisir(pg, cle, v) {
  await pg.$eval(`#calque-zones rect[data-cle="${cle}"]`, (r) => r.scrollIntoView({ block: 'center' }));
  await pg.tap(`#calque-zones rect[data-cle="${cle}"]`);
  await pg.waitForSelector('#dlg-saisie:not([hidden])');
  await pg.fill('#saisie-valeur', v); await pg.tap('#saisie-valider');
  await pg.waitForSelector('#dlg-saisie', { state: 'hidden' }); await pg.waitForTimeout(300);
}
// Fiches enregistrées modifiées directement (simule l'état laissé par la v1.34)
const modifierDb = (pg, fn) => pg.evaluate(async (src) => {
  const modif = new Function('f', src); // eslint-disable-line no-new-func
  const b = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
  const t = await new Promise((ok) => { const q = b.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); });
  const tx = b.transaction('fiches', 'readwrite');
  for (const f of t) if (!f.type) { modif(f); tx.objectStore('fiches').put(f); }
  await new Promise((ok) => { tx.oncomplete = ok; }); b.close();
}, fn);
const fichesDb = (pg) => pg.evaluate(async () => {
  const b = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
  const t = await new Promise((ok) => { const q = b.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); });
  b.close(); return t.filter((f) => !f.type);
});
const recharger = async (pg) => { await pg.reload(); await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 }); await pg.waitForTimeout(1500); await fermerBulle(pg); };

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch();
  const ctx = await nav.newContext({ viewport: { width: 412, height: 860 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block', timezoneId: 'Europe/Paris' });
  await ctx.route('**/ressources/terrains.txt', (r) => r.fulfill({ status: 200, contentType: 'text/plain', body: TERRAINS }));
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { if (/faux-nas\/.*access control/.test(e.message)) return; ko++; console.log('KO  erreur JS :', e.message); });
  await pg.goto(BASE); await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  verif('Version affichée', await pg.textContent('#version'), 'v1.35');

  // Import normal
  await pg.setInputFiles('#choix-fichiers', await Promise.all(ETAPES.map(fauxLog)));
  await pg.waitForFunction(() => /\/ 4$/.test(document.getElementById('indication').textContent), null, { timeout: 30000 });
  await pg.waitForTimeout(800); await fermerBulle(pg);
  verif('Import normal : ordre 1 2 3 4 partout', await ordre(pg), ATTENDU);

  // ETD de l'étape 1 passée à 15h00
  await saisir(pg, 'etd', '1500');
  const m = await bulle(pg);
  verif('F132 : ETD étape 1 → 15h00 : alerte F128 sur 1→2', m, 'Arrivée prévue 16h06 après le départ prévu de l’étape 2 (12h30).');
  verif('F132 : … la fiche affichée reste l’étape 1', [await pg.textContent('#indication'), await texteCase(pg, 'dep')], ['Étape 1 / 4', 'PPPP']);
  await pg.screenshot({ path: path.join(SORTIES, 'v135-etd-1500-telephone.png') });
  await fermerBulle(pg);
  verif('F132 : … ordre inchangé partout (flèches, boutons, Récapitulatif)', await ordre(pg), ATTENDU);
  verif('F132 : … contours orange : ETA de l’étape 1', await pg.$$eval('#calque-manquants .chevauchement', (e) => e.map((x) => x.dataset.cle)), ['eta']);

  // Heure bloc jaune modifiée (étape 3 : départ bloc 17h00)
  await pg.click('.etapes-bas-liste button >> nth=2'); await pg.waitForTimeout(200);
  await saisir(pg, 'blocDep', '1700'); await fermerBulle(pg);
  verif('F132 : heure bloc de l’étape 3 → 17h00 : ordre inchangé', await ordre(pg), ATTENDU);

  // Fiches déjà mélangées par la v1.34 (numéros automatiques recalculés dans le mauvais ordre, valeurs du log absentes)
  await modifierDb(pg, `delete f.valeursLog;
    const n = { PPPP: '3', QQQQ: '1', RRRR: '2', SSSS: '4' }[f.dep]; f.etape = n; f.etapeManuelle = false;
    if (f.dep === 'PPPP') { f.fuelDep = '4700'; f.pax = '12'; f.notes = [{ id: 'n1', x: 40, y: 660, l: 120, h: 37, runs: [{ t: 'Note fictive', taille: 14, couleur: '#1f3fbf', gras: false, souligne: false }] }]; }`);
  await recharger(pg);
  verif('F132 : fiches déjà mélangées (numéros auto) : remises en ordre à l’ouverture', await ordre(pg), ATTENDU);
  let db = (await fichesDb(pg)).find((f) => f.dep === 'PPPP');
  verif('F132 : … saisies et notes intactes', [db.etd, db.blocDep || '', db.fuelDep, db.pax, db.notes.map((n) => n.runs[0].t), db.etape, db.valeursLog && db.valeursLog.etd], ['1500', '', '4700', '12', ['Note fictive'], '1', '1115']);
  await pg.screenshot({ path: path.join(SORTIES, 'v135-remis-en-ordre-telephone.png') });

  // Numéros de la FDM (le cas constaté) + plus de PDF de log : l'ordre suit les numéros d'étape
  await modifierDb(pg, `delete f.valeursLog; f.log = 'absent-' + f.dep; f.etapeManuelle = true; f.etapeSource = 'fdm';
    f.etape = { PPPP: '1', QQQQ: '2', RRRR: '3', SSSS: '4' }[f.dep];`);
  await recharger(pg);
  verif('F132 : numéros FDM, sans PDF de log, ETD 15h00 tapée : ordre des numéros', await ordre(pg), ATTENDU);

  // « Envoyer au Carnet » groupé (faux NAS) : dépôts dans l'ordre
  await menu(pg, '#btn-reglages'); await pg.waitForSelector('#dlg-reglages:not([hidden])');
  await pg.evaluate((a) => { window.__adresseNasTest = a; }, BASE + 'faux-nas'); /* v1.37 : adresse du NAS intégrée (faux NAS) */ await pg.fill('#reglage-cle', FAUX_NAS.cle);
  await pg.click('#reglages-tester');
  await pg.waitForFunction(() => { const p = document.querySelector('#reglages-test'); return p.textContent && p.dataset.etat !== 'en-cours'; }, null, { timeout: 40000 });
  if (await pg.isVisible('#dlg-reglages')) await pg.click('#reglages-fermer');
  await modifierDb(pg, `const h = { PPPP: ['1115', '1230'], QQQQ: ['1300', '1400'], RRRR: ['1700', '1800'], SSSS: ['1830', '1930'] }[f.dep];
    f.blocDep = h[0]; f.blocArr = h[1];
    f.carnet = { avion: '99', copi: '', fonction: 'CDB', regles: 'IFR', approches: '1', atterrissages: '1', mission: 'ESSAI', heures: 'UTC', envoyeLe: '', remplace: false };`);
  await recharger(pg);
  for (let k = 0; k < 8 && (await pg.textContent('#indication')) !== 'Récapitulatif'; k++) await pg.click('#btn-suiv');
  await pg.waitForSelector('#recap:not([hidden]) #recap-envoyer');
  const avant = FAUX_NAS.requetes.length;
  await pg.click('#recap-envoyer'); await pg.waitForSelector('#dlg-confirmer:not([hidden])');
  await pg.click('#confirmer-oui');
  await pg.waitForSelector('#dlg-envoi-carnet:not([hidden])', { timeout: 60000 });
  const depots = FAUX_NAS.requetes.slice(avant).filter((r) => r.action === 'vol-depot').map((r) => JSON.parse(r.corps));
  verif('« Envoyer au Carnet » groupé : 4 dépôts dans l’ordre des étapes', depots.map((v) => `${v.depart}-${v.arrivee}`), ROUTES);
  await pg.click('#envoi-carnet-fermer');

  await nav.close(); srv.close();
  console.log(ko ? `\n${ko} KO` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
