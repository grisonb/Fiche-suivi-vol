// Test ciblé et RAPIDE de la v1.29 : F119 (Récapitulatif : envoi de toutes les étapes pas encore envoyées au Carnet d'un
// coup : compteur, question, étapes sautées, déjà envoyée jamais renvoyée, fenêtre de résultat, « Tout est envoyé ✓ »,
// hors ligne, clé refusée = arrêt après le 1er refus), F118 (« saisie: loc » dans le vol déposé d'une étape LOC, absent
// en UTC), contrôle express (envoi à l'unité classique). Tout est FICTIF (logs, terrains PPPP / QQQQ / RRRR / SSSS,
// faux NAS). Captures : tests/sorties/v129-*.png. Lancement : outils/nodew.sh tests/v129.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, RACINE, FAUX_NAS } = require('./commun.cjs');

const SORTIES = path.join(RACINE, 'tests', 'sorties');
fs.mkdirSync(SORTIES, { recursive: true });
let ko = 0;
const verif = (nom, obtenu, attendu) => { const ok = JSON.stringify(obtenu) === JSON.stringify(attendu); if (!ok) ko++; console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`); };
const vrai = (nom, cond, detail = '') => verif(nom + (detail ? ` [${detail}]` : ''), !!cond, true);
const TERRAINS = '#Z Europe/Paris\nPPPP 45000 3000 0\nQQQQ 44000 -1000 0\nRRRR 44500 1000 0\nSSSS 45500 2000 0\n';

async function fauxLog({ dep, arr, jour = 11, etd, eta }) {
  const d = await PDFLib.PDFDocument.create();
  const p = d.addPage([612, 792]);
  const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const t = (s, x, y) => p.drawText(String(s), { x, y, size: 8, font: f });
  t(`${dep} — ${arr} (Mar ${jour}, 2030) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
  t('ETE', 18, 724); t('0h50m', 18, 712); t('Distance', 65, 724); t('260NM', 65, 712);
  t('Altitude', 140, 724); t('FL160', 140, 712);
  t('ETD', 246, 724); t(`${etd}Z`, 246, 712); t('ETA', 300, 724); t(`${eta}Z`, 300, 712);
  t('FUEL', 18, 680); t('Alternate Fuel', 18, 668); t('RRRR', 100, 668); t('583', 150, 668); t('0:45', 200, 668);
  return { name: `log-fictif-${jour}-${etd}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) };
}
const menu = async (pg, id) => { if (await pg.isHidden('#menu')) await pg.click('#btn-menu'); await pg.click(id); };
const fichesDb = (pg) => pg.evaluate(async () => {
  const b = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
  const t = await new Promise((ok) => { const q = b.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); }); b.close();
  return t.filter((f) => !f.type).sort((a, c) => a.etd.localeCompare(c.etd));
});
const poser = async (pg, BASE, parEtd) => {
  await pg.evaluate(async (parEtd) => {
    const b = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
    const t = await new Promise((ok) => { const q = b.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); });
    const tx = b.transaction('fiches', 'readwrite');
    for (const f of t) if (!f.type && parEtd[f.etd]) tx.objectStore('fiches').put({ ...f, ...parEtd[f.etd] });
    await new Promise((ok) => { tx.oncomplete = ok; }); b.close();
  }, parEtd);
  await pg.goto(BASE); await pg.waitForSelector('body[data-pret="1"]'); await pg.waitForTimeout(500);
};
const versRecap = async (pg) => {
  for (let k = 0; k < 12 && (await pg.textContent('#indication')) !== 'Récapitulatif'; k++) await pg.click('#btn-suiv');
  await pg.waitForSelector('#recap:not([hidden]) #recap-envoyer');
};
const aller = async (pg, n) => {
  if (await pg.isVisible('#recap')) await pg.click(`.recap-carte[data-index="${n - 1}"]`);
  for (let k = 0; k < 15; k++) {
    const m = /Étape (\d+)/.exec(await pg.textContent('#indication'));
    if (m && +m[1] === n) return;
    await pg.click(m && +m[1] > n ? '#btn-prec' : '#btn-suiv'); await pg.waitForTimeout(150);
  }
};
const bouton = (pg) => pg.evaluate(() => { const b = document.getElementById('recap-envoyer'), n = document.getElementById('recap-envoi-note'); return { texte: b.textContent, actif: !b.disabled, note: n.hidden ? '' : n.textContent }; });
const depots = () => FAUX_NAS.requetes.filter((r) => r.action === 'vol-depot').map((r) => JSON.parse(r.corps));
const resultat = (pg) => pg.$$eval('#envoi-carnet-liste li', (l) => l.map((li) => [...li.children].map((s) => s.textContent).join(' ')));
const VUES = [['ipad-paysage', { width: 1180, height: 820 }], ['telephone-360', { width: 360, height: 780 }]];
const theme = async (pg, sombre) => { await pg.emulateMedia({ colorScheme: sombre ? 'dark' : 'light' }); await pg.waitForFunction((s) => document.body.classList.contains('sombre') === s, sombre); };

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch();
  const ctx = await nav.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true, serviceWorkers: 'block', timezoneId: 'Europe/Paris' });
  await ctx.route('**/ressources/terrains.txt', (r) => r.fulfill({ status: 200, contentType: 'text/plain', body: TERRAINS }));
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { if (/faux-nas\/.*access control/.test(e.message)) return; ko++; console.log('KO  erreur JS :', e.message); });
  await pg.goto(BASE); await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  verif('Version affichée', await pg.textContent('#version'), 'v1.29');
  await menu(pg, '#btn-reglages'); await pg.waitForSelector('#dlg-reglages:not([hidden])');
  await pg.evaluate((a) => { window.__adresseNasTest = a; }, BASE + 'faux-nas'); /* v1.37 : adresse du NAS intégrée (faux NAS) */ await pg.fill('#reglage-cle', FAUX_NAS.cle);
  await pg.click('#reglages-tester');
  await pg.waitForFunction(() => { const p = document.querySelector('#reglages-test'); return p.textContent && p.dataset.etat !== 'en-cours'; }, null, { timeout: 40000 });
  if (await pg.isVisible('#dlg-reglages')) await pg.click('#reglages-fermer');

  // 5 étapes fictives le 11/03 : 1 déjà envoyée, 2 en LOC, 3 sans heures bloc, 4 et 5 en UTC
  const ETAPES = [
    { dep: 'RRRR', arr: 'QQQQ', etd: '0500', eta: '0620' }, { dep: 'PPPP', arr: 'QQQQ', etd: '0800', eta: '0900' },
    { dep: 'QQQQ', arr: 'RRRR', etd: '1000', eta: '1100' }, { dep: 'RRRR', arr: 'SSSS', etd: '1730', eta: '1900' },
    { dep: 'SSSS', arr: 'PPPP', etd: '2000', eta: '2100' },
  ];
  const logs = []; for (const e of ETAPES) logs.push(await fauxLog(e));
  await pg.setInputFiles('#choix-fichiers', logs);
  await pg.waitForFunction(() => /\/ 5$/.test(document.getElementById('indication').textContent), null, { timeout: 30000 });
  const cn = (o = {}) => ({ avion: '99', copi: '', fonction: 'CDB', regles: 'IFR', approches: '1', atterrissages: '1', mission: 'ESSAI', heures: 'UTC', envoyeLe: '', remplace: false, ...o });
  const DEJA = '2030-03-11T07:00:00.000Z';
  await poser(pg, BASE, {
    '0500': { blocDep: '0500', blocArr: '0620', carnet: cn({ envoyeLe: DEJA }) },
    '0800': { blocDep: '0900', blocArr: '1000', carnet: cn({ heures: 'LOC', approches: '2' }) }, // 09h00 – 10h00 LOC = 08:00 – 09:00 UTC
    '1000': {}, // sans heures bloc (pas de panneau ouvert : reprend celui de l'étape 2)
    '1730': { blocDep: '1730', blocArr: '1900', carnet: cn({ fonction: 'TRI', regles: 'VFR', approches: '0' }) },
    '2000': { blocDep: '2000', blocArr: '2100' }, // pas de panneau ouvert : reprend celui de l'étape 4
  });
  await versRecap(pg);
  verif('F119 : bouton sous le TOTAL, compteur = étapes pas encore envoyées', await bouton(pg), { texte: 'Envoyer au Carnet de vol (4 étapes)', actif: true, note: '' });
  vrai('F119 : bouton sous le TOTAL', await pg.evaluate(() => document.querySelector('.recap-total').getBoundingClientRect().bottom <= document.getElementById('recap-envoyer').getBoundingClientRect().top));
  vrai('F119 : violet du bouton Carnet', (await pg.$eval('#recap-envoyer', (b) => getComputedStyle(b).backgroundColor)) === 'rgb(91, 10, 145)');
  // captures du bouton (iPad paysage, téléphone 360 ; clair, sombre)
  for (const sombre of [false, true]) {
    await theme(pg, sombre);
    for (const [nom, vp] of VUES) {
      await pg.setViewportSize(vp); await pg.waitForTimeout(500);
      const deb = await pg.evaluate(() => { const b = document.getElementById('recap-envoyer'); return b.scrollWidth > b.clientWidth + 0.5 || b.getBoundingClientRect().right > innerWidth; });
      verif(`F119 : bouton entier (${nom}${sombre ? ' sombre' : ''})`, deb, false);
      await pg.$eval('#recap-envoyer', (b) => b.scrollIntoView({ block: 'end' }));
      await pg.screenshot({ path: path.join(SORTIES, `v129-bouton-${nom}${sombre ? '-sombre' : ''}.png`) });
    }
  }
  await theme(pg, false); await pg.setViewportSize(VUES[0][1]); await pg.waitForTimeout(400);

  // question simple
  const avant = depots().length;
  await pg.click('#recap-envoyer');
  await pg.waitForSelector('#dlg-confirmer:not([hidden])');
  verif('F119 : question simple, sans liste ni explication', await pg.evaluate(() => [document.getElementById('confirmer-titre').textContent, document.getElementById('confirmer-texte').hidden, document.getElementById('confirmer-non').textContent, document.getElementById('confirmer-oui').textContent]), ['Envoyer 4 étapes au Carnet ?', true, 'Annuler', 'Envoyer']);
  await pg.screenshot({ path: path.join(SORTIES, 'v129-question-ipad-paysage.png') });
  await pg.click('#confirmer-non'); await pg.waitForTimeout(300);
  verif('F119 : Annuler : rien n’est envoyé', depots().length, avant);
  await pg.click('#recap-envoyer'); await pg.waitForSelector('#dlg-confirmer:not([hidden])');
  await pg.click('#confirmer-oui');
  await pg.waitForSelector('#dlg-envoi-carnet:not([hidden])', { timeout: 60000 });
  const d1 = depots().slice(avant);
  verif('F119 : 3 dépôts (étapes 2, 4, 5), déjà envoyée et sans heures non déposées', d1.map((v) => `${v.depart}-${v.arrivee}`), ['PPPP-QQQQ', 'RRRR-SSSS', 'SSSS-PPPP']);
  verif('F119 : fenêtre de fin : une ligne par étape', await resultat(pg), ['2 PPPP → QQQQ envoyée', '3 QQQQ → RRRR sautée : heures bloc manquantes', '4 RRRR → SSSS envoyée', '5 SSSS → PPPP envoyée']);
  verif('F119 : couleurs vert / orange', await pg.$$eval('#envoi-carnet-liste .envoi-etat', (l) => l.map((e) => getComputedStyle(e).color)), ['rgb(10, 107, 43)', 'rgb(179, 92, 0)', 'rgb(10, 107, 43)', 'rgb(10, 107, 43)']);
  const [v2, v4, v5] = d1;
  verif('F119 : valeurs exactes du panneau (étape 2 : LOC converti, 2 appr)', [v2.blocDepart, v2.blocArrivee, v2.nomAvion, v2.approches, v2.fonction, v2.regles, v2.mission], ['08:00', '09:00', 'M99', 2, 'CDB', 'IFR', 'ESSAI']);
  verif('F119 : valeurs exactes du panneau (étape 4 : TRI, VFR, 0 appr) et étape 5 qui reprend l’étape 4', [v4.fonction, v4.regles, v4.approches, v5.fonction, v5.regles, v5.approches, v5.blocDepart], ['INST', 'VFR', 0, 'INST', 'VFR', 0, '20:00']);
  verif('F118 : étape LOC : « saisie: loc » ; étapes UTC : pas de champ', [v2.saisie, 'saisie' in v4, 'saisie' in v5], ['loc', false, false]);
  for (const sombre of [false, true]) {
    await theme(pg, sombre);
    for (const [nom, vp] of VUES) { await pg.setViewportSize(vp); await pg.waitForTimeout(400); await pg.screenshot({ path: path.join(SORTIES, `v129-resultat-${nom}${sombre ? '-sombre' : ''}.png`) }); }
  }
  await theme(pg, false); await pg.setViewportSize(VUES[0][1]); await pg.waitForTimeout(300);
  await pg.click('#envoi-carnet-fermer');
  verif('F119 : après l’envoi : compteur à jour', await bouton(pg), { texte: 'Envoyer au Carnet de vol (1 étape)', actif: true, note: '' });
  let db = await fichesDb(pg);
  verif('F119 : marque « envoyé » posée (étapes 2, 4, 5), l’étape déjà envoyée garde sa date', [db[0].carnet.envoyeLe === DEJA, !!db[1].carnet.envoyeLe, !!(db[2].carnet && db[2].carnet.envoyeLe), !!db[3].carnet.envoyeLe, !!db[4].carnet.envoyeLe], [true, true, false, true, true]);
  await aller(pg, 4); await menu(pg, '#btn-carnet'); await pg.waitForSelector('#dlg-carnet:not([hidden])');
  vrai('F119 : marque « envoyé » visible dans la fenêtre Carnet de l’étape', /envoyé le/.test(await pg.textContent('#marque-carnet')) && await pg.isVisible('#marque-carnet'));
  await pg.click('#carnet-fermer');

  // Express : envoi à l'unité classique (étape 3, heures ajoutées) → puis « Tout est envoyé ✓ »
  await poser(pg, BASE, { '1000': { blocDep: '1000', blocArr: '1100' } });
  await aller(pg, 3); await menu(pg, '#btn-carnet'); await pg.waitForSelector('#dlg-carnet:not([hidden])');
  const n3 = depots().length;
  await pg.click('#carnet-envoyer');
  await pg.waitForFunction(() => document.getElementById('dlg-carnet').hidden, null, { timeout: 30000 });
  const v3 = depots()[n3];
  verif('Express : envoi à l’unité (étape 3, reprend LOC de l’étape 2 : 10h00 LOC = 09:00 UTC)', v3 && [v3.depart, v3.arrivee, v3.blocDepart, v3.blocArrivee, v3.saisie], ['QQQQ', 'RRRR', '09:00', '10:00', 'loc']);
  await versRecap(pg);
  verif('F119 : tout envoyé : « Tout est envoyé ✓ », grisé', await bouton(pg), { texte: 'Tout est envoyé ✓', actif: false, note: '' });
  await pg.click('#recap-envoyer', { force: true }); await pg.waitForTimeout(300);
  verif('F119 : « Tout est envoyé ✓ » non cliquable', [await pg.isHidden('#dlg-confirmer'), depots().length], [true, n3 + 1]);
  await pg.$eval('#recap-envoyer', (b) => b.scrollIntoView({ block: 'end' }));
  await pg.screenshot({ path: path.join(SORTIES, 'v129-tout-envoye-ipad-paysage.png') });

  // Hors ligne : bouton grisé « hors ligne »
  await poser(pg, BASE, { '0800': { carnet: cn({ heures: 'LOC' }) }, '1730': { carnet: cn() }, '2000': { carnet: cn() } });
  await versRecap(pg);
  await ctx.setOffline(true); await pg.waitForTimeout(400);
  verif('F119 : hors ligne : bouton grisé « hors ligne »', await bouton(pg), { texte: 'Envoyer au Carnet de vol (3 étapes)', actif: false, note: 'hors ligne' });
  await pg.screenshot({ path: path.join(SORTIES, 'v129-hors-ligne-telephone.png'), clip: await pg.$eval('.recap-envoi', (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top + scrollY, width: r.width, height: r.height }; }) }).catch(() => {});
  await ctx.setOffline(false); await pg.waitForTimeout(400);
  verif('F119 : de nouveau en ligne : bouton actif', (await bouton(pg)).actif, true);

  // Clé refusée : arrêt de toute la série après le 1er refus
  const cleBonne = FAUX_NAS.cle; FAUX_NAS.cle = 'autre-cle-fictive';
  const n4 = FAUX_NAS.requetes.filter((r) => r.action === 'vol-depot').length;
  await pg.click('#recap-envoyer'); await pg.waitForSelector('#dlg-confirmer:not([hidden])'); await pg.click('#confirmer-oui');
  await pg.waitForSelector('#dlg-envoi-carnet:not([hidden])', { timeout: 60000 });
  verif('F119 : clé refusée : 1 seule demande au NAS', FAUX_NAS.requetes.filter((r) => r.action === 'vol-depot').length - n4, 1);
  verif('F119 : clé refusée : série arrêtée', await resultat(pg), ['2 PPPP → QQQQ erreur : clé refusée', '4 RRRR → SSSS erreur : non envoyée (clé refusée)', '5 SSSS → PPPP erreur : non envoyée (clé refusée)']);
  await pg.click('#envoi-carnet-fermer');
  const bc = await bouton(pg);
  vrai('F119 : clé refusée : bouton grisé avec le message', !bc.actif && /Clé refusée/.test(bc.note), JSON.stringify(bc));
  FAUX_NAS.cle = cleBonne;

  await nav.close(); srv.close();
  console.log(ko ? `\n${ko} KO` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
