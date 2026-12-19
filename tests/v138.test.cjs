// Test ciblé et COURT de la v1.38 : F136 (Réglages : « Mot de passe NAS » + Connexion ; connecté : « Connecté au NAS »
// + Déconnexion ; appareil déjà réglé en v1.37 : directement connecté ; déconnexion sans rien effacer ; refus plus tard :
// retour à la case avec le message). NAS SIMULÉ uniquement (tout appel au vrai NAS est intercepté et compté : zéro).
// Mot de passe et valeurs FICTIFS. Lancement : outils/nodew.sh tests/v138.test.cjs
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
// Même calcul que js/carnet.js (empreinte des réglages testés, jamais le mot de passe en clair)
const signature = (a, c) => { let h = 5381; for (const x of `${a}\n${c}`) h = (Math.imul(h, 33) ^ x.codePointAt(0)) >>> 0; return h.toString(36); };
const menu = async (pg, id) => { if (await pg.isHidden('#menu')) await pg.click('#btn-menu'); await pg.click(id); };
const fermerBulle = async (pg) => { if (await pg.isVisible('#bulle-message').catch(() => false)) await pg.click('#bulle-message'); await pg.waitForTimeout(150); };
const ouvrirReglages = async (pg) => { await menu(pg, '#btn-reglages'); await pg.waitForSelector('#dlg-reglages:not([hidden])'); };
const vue = (pg) => pg.evaluate(() => ({
  connecte: !document.getElementById('reglages-connecte').hidden,
  ligne: document.querySelector('#reglages-connecte:not([hidden]) .connecte-nas')?.textContent || '',
  case: !document.getElementById('reglages-deconnecte').hidden && !!document.querySelector('#reglage-cle').offsetParent,
  bouton: !document.getElementById('reglages-deconnecte').hidden ? document.getElementById('reglages-tester').textContent : document.getElementById('reglages-deconnexion').textContent,
}));
const reglagesStockes = (pg) => pg.evaluate(() => JSON.parse(localStorage.getItem('fsv-carnet-reglages') || 'null'));
const fichesLocales = (pg) => pg.evaluate(async () => {
  const b = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
  const t = await new Promise((ok) => { const q = b.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); }); b.close();
  return t.length;
});
const fichesNas = () => Object.values(FAUX_SYNC.registre().elements).filter((e) => !e.supprime).length;
const supprimeesNas = () => Object.values(FAUX_SYNC.registre().elements).filter((e) => e.supprime).length;

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const FAUX = `${BASE}faux-nas`;
  const nav = await webkit.launch();
  let vraiNas = 0;
  // Appareil déjà réglé et testé en v1.37 (mot de passe FICTIF)
  const dejaRegle = { 'fsv-carnet-reglages': { cle: FAUX_NAS.cle }, 'fsv-nas-acces': { teste: signature(FAUX, FAUX_NAS.cle), refus: '' } };
  const contexte = async (taille, mobile) => {
    const ctx = await nav.newContext({ viewport: taille, deviceScaleFactor: 2, hasTouch: true, isMobile: mobile, serviceWorkers: 'block' });
    await ctx.route('https://grisonb.synology.me/**', (r) => { vraiNas++; r.abort(); });
    await ctx.addInitScript((v) => { if (!sessionStorage.getItem('pose')) { for (const [k, x] of Object.entries(v)) localStorage.setItem(k, JSON.stringify(x)); sessionStorage.setItem('pose', '1'); } }, dejaRegle);
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => { ko++; console.log('KO  erreur JS :', e.message); });
    await pg.goto(BASE); await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
    return { ctx, pg };
  };

  // ---------- iPad déjà réglé en v1.37 ----------
  FAUX_SYNC.remettre();
  const A = await contexte({ width: 1180, height: 820 }, false);
  const pa = A.pg;
  verif('Version affichée', await pa.textContent('#version'), 'v1.38');
  await pa.setInputFiles('#choix-fichiers', [await fauxLog({ dep: 'PPPP', arr: 'QQQQ', etd: '0800' }), await fauxLog({ dep: 'QQQQ', arr: 'PPPP', etd: '1000' })]);
  await pa.waitForFunction(() => /\/ 2$/.test(document.getElementById('indication').textContent), null, { timeout: 30000 });
  await pa.waitForTimeout(600); await fermerBulle(pa);
  verif('Import normal : 2 étapes', await pa.textContent('#indication'), 'Étape 1 / 2');
  for (let k = 0; k < 30 && fichesNas() < 2; k++) await pa.waitForTimeout(500);
  vrai('Synchro simulée OK (appareil déjà réglé, rien retapé)', fichesNas() >= 2 && (await pa.getAttribute('#voyant-synchro', 'data-etat')) === 'ok', `${fichesNas()} fiches sur le NAS simulé, voyant ${await pa.getAttribute('#voyant-synchro', 'data-etat')}`);
  await ouvrirReglages(pa);
  verif('F136 : à l’ouverture : « Connecté au NAS » + Déconnexion, pas de case', await vue(pa), { connecte: true, ligne: 'Connecté au NAS', case: false, bouton: 'Déconnexion' });
  verif('F136 : plus de texte d’explication ni de « Clé » / « Tester »', /Gardée sur cet appareil|Tester|Clé/.test(await pa.textContent('#dlg-reglages')), false);
  await pa.screenshot({ path: path.join(SORTIES, 'v138-reglages-ipad-connecte.png') });

  // Déconnexion
  const locales0 = await fichesLocales(pa), nas0 = fichesNas(), supp0 = supprimeesNas();
  await pa.click('#reglages-deconnexion'); await pa.waitForSelector('#dlg-confirmer:not([hidden])');
  verif('F136 : confirmation simple', [await pa.textContent('#confirmer-titre'), await pa.isHidden('#confirmer-texte'), await pa.textContent('#confirmer-oui'), await pa.textContent('#confirmer-non')], ['Se déconnecter du NAS sur cet appareil ?', true, 'Oui', 'Annuler']);
  await pa.click('#confirmer-non'); await pa.waitForTimeout(200);
  verif('F136 : Annuler : toujours connecté', [(await vue(pa)).connecte, !!(await reglagesStockes(pa))], [true, true]);
  await pa.click('#reglages-deconnexion'); await pa.waitForSelector('#dlg-confirmer:not([hidden])');
  await pa.click('#confirmer-oui'); await pa.waitForTimeout(400);
  verif('F136 : Déconnexion : mot de passe effacé, case + Connexion', [await reglagesStockes(pa), await vue(pa)], [null, { connecte: false, ligne: '', case: true, bouton: 'Connexion' }]);
  await pa.screenshot({ path: path.join(SORTIES, 'v138-reglages-ipad-non-connecte.png') });
  await pa.click('#reglages-fermer');
  await pa.waitForTimeout(1500);
  verif('F136 : aucune fiche effacée (appareil, NAS simulé), aucune suppression notée', [await fichesLocales(pa), fichesNas(), supprimeesNas()], [locales0, nas0, supp0]);
  // Fiche modifiée hors connexion : rien ne part
  const r0 = FAUX_SYNC.requetes.length;
  await pa.click('#calque-zones rect[data-cle="fret"]'); await pa.fill('#saisie-valeur', '777'); await pa.click('#saisie-valider');
  await pa.waitForTimeout(3000);
  verif('F136 : hors connexion : aucun appel automatique au NAS', FAUX_SYNC.requetes.length - r0, 0);
  verif('F136 : voyant de synchro inchangé (comme un appareil jamais réglé : éteint)', await pa.getAttribute('#voyant-synchro', 'data-etat'), '');
  // Mauvais mot de passe → refusé, reste non connecté
  await ouvrirReglages(pa);
  await pa.fill('#reglage-cle', 'mauvais-mot-de-passe-fictif'); await pa.click('#reglages-tester');
  await pa.waitForFunction(() => { const p = document.querySelector('#reglages-test'); return p.textContent && p.dataset.etat !== 'en-cours'; }, null, { timeout: 40000 });
  verif('F136 : mauvais mot de passe : refusé, reste non connecté', [(await pa.textContent('#reglages-test')).trim(), (await vue(pa)).connecte], ['Mot de passe NAS refusé : vérifie-le puis touche Connexion.', false]);
  // Bon mot de passe → connecté, la fiche modifiée part
  await pa.fill('#reglage-cle', FAUX_NAS.cle); await pa.click('#reglages-tester');
  await pa.waitForFunction(() => !document.getElementById('reglages-connecte').hidden, null, { timeout: 40000 });
  verif('F136 : Connexion réussie : « Connecté au NAS » + Déconnexion', await vue(pa), { connecte: true, ligne: 'Connecté au NAS', case: false, bouton: 'Déconnexion' });
  await pa.click('#reglages-fermer');
  const parti = () => Object.values(FAUX_SYNC.registre().elements).some((e) => !e.supprime && JSON.stringify(e.donnees || {}).includes('"777"'));
  for (let k = 0; k < 30 && !parti(); k++) await pa.waitForTimeout(500);
  vrai('F136 : la fiche modifiée hors connexion part après Connexion', parti());
  // Mot de passe changé ailleurs : refus plus tard → retour à la case avec le message
  const vraiMdp = FAUX_NAS.cle;
  FAUX_NAS.cle = 'mot-de-passe-change-fictif';
  await pa.click('#calque-zones rect[data-cle="fret"]'); await pa.fill('#saisie-valeur', '778'); await pa.click('#saisie-valider');
  for (let k = 0; k < 30 && (await pa.getAttribute('#voyant-synchro', 'data-etat')) !== 'refusee'; k++) await pa.waitForTimeout(500);
  await fermerBulle(pa);
  await ouvrirReglages(pa);
  verif('F136 : refus plus tard : retour à la case + Connexion, avec le message', [await vue(pa), (await pa.textContent('#reglages-etat')).trim(), await pa.inputValue('#reglage-cle')], [{ connecte: false, ligne: '', case: true, bouton: 'Connexion' }, 'Mot de passe NAS refusé : retape-le dans ☰ Réglages puis touche Connexion.', '']);
  FAUX_NAS.cle = vraiMdp;
  await A.ctx.close();

  // ---------- Téléphone déjà réglé : captures connecté / non connecté ----------
  const B = await contexte({ width: 412, height: 860 }, true);
  const pb = B.pg;
  await pb.waitForTimeout(1500);
  await ouvrirReglages(pb);
  verif('F136 (téléphone) : à l’ouverture : connecté', await vue(pb), { connecte: true, ligne: 'Connecté au NAS', case: false, bouton: 'Déconnexion' });
  await pb.screenshot({ path: path.join(SORTIES, 'v138-reglages-telephone-connecte.png') });
  await pb.click('#reglages-deconnexion'); await pb.waitForSelector('#dlg-confirmer:not([hidden])');
  await pb.screenshot({ path: path.join(SORTIES, 'v138-deconnexion-telephone.png') });
  await pb.click('#confirmer-oui'); await pb.waitForTimeout(400);
  await pb.fill('#reglage-cle', FAUX_NAS.cle); // masqué (type password)
  verif('F136 (téléphone) : non connecté, mot de passe masqué', [(await vue(pb)).case, await pb.getAttribute('#reglage-cle', 'type')], [true, 'password']);
  await pb.screenshot({ path: path.join(SORTIES, 'v138-reglages-telephone-non-connecte.png') });
  await B.ctx.close();

  verif('Jamais le vrai NAS (appels interceptés)', vraiNas, 0);
  await nav.close(); srv.close();
  console.log(ko ? `\n${ko} KO` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
