// v1.14 (F60) : un appareil vide ou nouveau ne peut plus rien effacer par la synchro. Faux NAS local seulement
// (tests/commun.cjs, même règles que fiche-sync.php) : jamais le vrai. Logs FICTIFS (2030, OACI inventés).
// Cas : constat du bug (PC vierge, « Nouvelle journée » touchée avant de le brancher), appareil vierge qui se
// connecte, anciennes suppressions en attente (> 24 h), suppression volontaire, Nouvelle journée (question sur les
// autres appareils : Oui / Non), récupération d'une fiche effacée par la synchro.
// Lancement : outils/nodew.sh tests/v114-synchro.test.cjs [dossier d'une autre version, pour le constat]
const path = require('node:path');
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, FAUX_NAS, FAUX_SYNC } = require('./commun.cjs');

let ko = 0;
const verif = (nom, obtenu, attendu) => {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (!ok) ko++;
  console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`);
};
const UA_IPAD = 'Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1';
const IPAD = { viewport: { width: 1080, height: 810 }, deviceScaleFactor: 1, hasTouch: true, userAgent: UA_IPAD };

const fichier = (name, octets) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from(octets) });
async function fauxLog(dep, arr, etd, eta) {
  const d = await PDFLib.PDFDocument.create();
  const p = d.addPage([612, 792]);
  const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const t = (s, x, y) => p.drawText(s, { x, y, size: 9, font: f });
  t(`${dep} — ${arr} (Mar 11, 2030) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
  t('ETE', 18, 724); t('0h50m', 18, 712); t('ETD', 246, 724); t(`${etd}Z`, 246, 712); t('ETA', 300, 724); t(`${eta}Z`, 300, 712);
  t('Altitude', 544, 724); t('FL170', 544, 712);
  return fichier(`log-fictif-${dep}-${arr}.pdf`, await d.save());
}
const base = (pg) => pg.evaluate(() => new Promise((ok) => {
  const r = indexedDB.open('fiche-suivi-vol');
  r.onsuccess = () => {
    const db = r.result; const tx = db.transaction(['fiches', 'logs']);
    const qf = tx.objectStore('fiches').getAll(); const ql = tx.objectStore('logs').getAllKeys();
    tx.oncomplete = () => { ok({ fiches: qf.result.filter((x) => !x.type).map((x) => `${x.dep}-${x.arr}`).sort(), logs: ql.result.length }); db.close(); };
  };
}));
const question = (pg) => pg.evaluate(() => (document.getElementById('dlg-confirmer').hidden ? null
  : [document.getElementById('confirmer-titre').textContent, document.getElementById('confirmer-oui').textContent, document.getElementById('confirmer-non').textContent]));
// Un tour de synchro ; s'il pose la question « Effacer N fiches… », elle est renvoyée (réponse avec repondre()).
async function synchroniser(pg) {
  const d0 = await pg.evaluate(() => +(document.documentElement.dataset.synchroDebuts || 0));
  await pg.evaluate(() => window.dispatchEvent(new Event('online')));
  const r = await pg.waitForFunction((d0) => {
    const d = document.documentElement.dataset;
    if (!document.getElementById('dlg-confirmer').hidden) return 'question';
    return +(d.synchroDebuts || 0) > d0 && d.synchroFins === d.synchroDebuts ? 'fin' : false;
  }, d0, { timeout: 30000 }).then((h) => h.jsonValue()).catch(() => 'delai');
  if (r === 'delai') { ko++; console.log('KO  synchro non terminée en 30 s'); }
  await pg.waitForTimeout(250);
  return r === 'question' ? question(pg) : null;
}
async function repondre(pg, oui) {
  await pg.tap(oui ? '#confirmer-oui' : '#confirmer-non');
  await pg.waitForFunction(() => document.documentElement.dataset.synchroFins === document.documentElement.dataset.synchroDebuts, null, { timeout: 30000 });
  await pg.waitForTimeout(400);
}
async function brancher(pg, nas) {
  if (await pg.isHidden('#menu')) await pg.tap('#btn-menu');
  await pg.tap('#btn-reglages');
  await pg.evaluate((a) => { window.__adresseNasTest = a; }, nas); /* v1.37 : adresse du NAS intégrée (faux NAS) */
  await pg.fill('#reglage-cle', FAUX_NAS.cle);
  await pg.tap('#reglages-tester');
  await pg.waitForFunction(() => document.querySelector('#reglages-test').textContent === 'Connexion OK', null, { timeout: 30000 });
  await pg.tap('#reglages-fermer');
}
async function importer(pg, fichiers) {
  await pg.setInputFiles('#choix-fichiers', fichiers);
  await pg.waitForFunction(() => !/^Lecture de/.test(document.getElementById('message').textContent || 'x'), null, { timeout: 30000 });
  await pg.waitForTimeout(300);
}
async function nouvelleJournee(pg) {
  if (await pg.isHidden('#menu')) await pg.tap('#btn-menu');
  await pg.tap('#btn-nouvelle');
  // v1.18 (F85) : « Archiver la mission ? » d'abord (s'il y a des fiches) → Non
  await pg.waitForSelector('#dlg-choix:not([hidden]), #dlg-confirmer:not([hidden])');
  if (await pg.isVisible('#dlg-choix')) await pg.tap('#choix-boutons button[data-v="non"]');
  await pg.tap('#confirmer-oui');
  await pg.waitForTimeout(400);
}
const nasFiches = () => Object.values(FAUX_SYNC.registre().elements).filter((e) => !e.supprime && !e.donnees.type).map((e) => `${e.donnees.dep}-${e.donnees.arr}`).sort();

(async () => {
  const AUTRE = process.argv[2]; // constat sur une autre version (ex. v1.13) : dossier de cette version
  const srv = await demarrerServeur(AUTRE ? path.resolve(AUTRE) : undefined);
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const NAS = BASE + 'faux-nas';
  const nav = await webkit.launch();
  FAUX_SYNC.remettre();
  const appareil = async (nom) => {
    const ctx = await nav.newContext({ ...IPAD, serviceWorkers: 'block' });
    // Horloge réelle : le faux NAS (comme le vrai) plafonne les dates de modification à « maintenant ».
    await ctx.clock.install({ time: new Date() });
    await ctx.route('**/*', (route) => (route.request().url().startsWith(BASE) ? route.continue() : route.abort()));
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => { if (/faux-nas\/.*access control/.test(e.message)) return; ko++; console.log(`KO  erreur JavaScript (${nom}) :`, e.message); });
    pg.on('dialog', (d) => { ko++; console.log(`KO  fenêtre du navigateur (${nom})`); d.dismiss(); });
    await pg.goto(BASE);
    await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
    return { ctx, pg };
  };
  const TROIS = ['PPPP-QQQQ', 'QQQQ-RRRR', 'RRRR-SSSS'];

  // ===== Mise en place : téléphone A et iPad B remplis et synchronisés =====
  const A = await appareil('A'), B = await appareil('B');
  await importer(A.pg, [await fauxLog('PPPP', 'QQQQ', '0830', '0915'), await fauxLog('QQQQ', 'RRRR', '1000', '1100')]);
  await brancher(A.pg, NAS); await synchroniser(A.pg); await synchroniser(A.pg);
  await importer(B.pg, [await fauxLog('RRRR', 'SSSS', '1200', '1300')]);
  await brancher(B.pg, NAS); await synchroniser(B.pg); await synchroniser(B.pg); await synchroniser(A.pg);
  verif('Départ : A et B ont les 3 fiches, le NAS aussi', [(await base(A.pg)).fiches, (await base(B.pg)).fiches, nasFiches()], [TROIS, TROIS, TROIS]);

  // ===== Constat du 09/12 : PC vierge, « Nouvelle journée » touchée AVANT de le brancher, puis branché =====
  const PC = await appareil('PC vierge');
  await nouvelleJournee(PC.pg); // « Aucune fiche à effacer. Repartir de zéro ? » → Tout effacer
  await brancher(PC.pg, NAS);
  const qPC = await synchroniser(PC.pg); await synchroniser(PC.pg);
  verif('PC vierge (Nouvelle journée avant branchement) : aucune question, il reçoit les 3 fiches et leurs PDF', [qPC, (await base(PC.pg)).fiches, (await base(PC.pg)).logs], [null, TROIS, 3]);
  verif('… le NAS a toujours les 3 fiches', nasFiches(), TROIS);
  const qA = await synchroniser(A.pg); if (qA) await repondre(A.pg, false);
  const qB = await synchroniser(B.pg); if (qB) await repondre(B.pg, false);
  verif('… A et B : rien d’effacé, aucune question', [qA, qB, (await base(A.pg)).fiches, (await base(B.pg)).fiches], [null, null, TROIS, TROIS]);
  if (AUTRE) { await nav.close(); srv.close(); console.log(ko ? `\n${ko} échec(s) (constat)` : '\nConstat : OK'); process.exit(ko ? 1 : 0); }

  // ===== Appareil vierge (rien touché) qui se connecte =====
  const C = await appareil('C vierge');
  await brancher(C.pg, NAS);
  const n0 = FAUX_SYNC.requetes.length;
  const qC = await synchroniser(C.pg);
  const envois = FAUX_SYNC.requetes.slice(n0).filter((q) => q.action === 'synchro');
  verif('Appareil vierge : 1re synchro sans rien envoyer (ni fiche, ni suppression, ni Nouvelle journée)', envois.length > 0 && envois.every((q) => q.taille < 120), true);
  verif('Appareil vierge : aucune question, reçoit les 3 fiches', [qC, (await base(C.pg)).fiches], [null, TROIS]);

  // ===== Anciennes suppressions en attente (> 24 h) : question =====
  const D = await appareil('D');
  const idPQ = Object.entries(FAUX_SYNC.registre().elements).find(([, e]) => !e.supprime && e.donnees.dep === 'PPPP').map((x) => x)[0];
  await brancher(D.pg, NAS); await synchroniser(D.pg);
  const vieux = Date.now() - 25 * 3600e3;
  await D.pg.evaluate(([id, t]) => { const e = JSON.parse(localStorage.getItem('fsv-synchro')); e.supprimes[id] = t; e.journee = t; localStorage.setItem('fsv-synchro', JSON.stringify(e)); }, [idPQ, vieux]);
  // v1.46 : plus abandonnées en silence : question ; « Non » : rien n'est envoyé
  const tourD = synchroniser(D.pg);
  await D.pg.waitForSelector('#dlg-confirmer:not([hidden])', { timeout: 15000 }); await D.pg.click('#confirmer-non'); await tourD;
  const etatD = await D.pg.evaluate(() => JSON.parse(localStorage.getItem('fsv-synchro')));
  verif('Suppression et Nouvelle journée de plus de 24 h : question, « Non » : pas envoyées', [Object.keys(etatD.supprimes).length, etatD.journee, nasFiches()], [0, 0, TROIS]);
  await D.ctx.close();

  // ===== Suppression volontaire sur A : part partout (1 fiche : pas de question) =====
  await importer(A.pg, [await fauxLog('SSSS', 'TTTT', '1400', '1500')]);
  await synchroniser(A.pg); await synchroniser(B.pg); await synchroniser(C.pg);
  verif('Nouvelle fiche de A reçue par B et C', [(await base(B.pg)).fiches.length, (await base(C.pg)).fiches.length], [4, 4]);
  await A.pg.evaluate(() => { const s = document.getElementById('btn-suiv'); const fin = () => /^(?:Étape )?(\d+) \/ \1$/.test(document.getElementById('indication').textContent); while (!fin()) s.click(); });
  await A.pg.tap('#btn-supprimer'); await A.pg.tap('#corbeille-fiche'); await A.pg.tap('#confirmer-oui'); await A.pg.waitForTimeout(300);
  await synchroniser(A.pg);
  const qB2 = await synchroniser(B.pg), qC2 = await synchroniser(C.pg);
  verif('Suppression volontaire d’une fiche : partie partout, sans question', [qB2, qC2, (await base(B.pg)).fiches, (await base(C.pg)).fiches, nasFiches()], [null, null, TROIS, TROIS, TROIS]);

  // ===== Nouvelle journée sur A : la question apparaît sur les autres =====
  await nouvelleJournee(A.pg);
  await synchroniser(A.pg);
  const qC3 = await synchroniser(C.pg);
  verif('Nouvelle journée sur A → C demande (v1.65)', qC3 && [/^3 étapes supprimées sur un autre appareil le \d\d\/\d\d à \d\dh\d\d :$/.test(qC3[0]), qC3[1], qC3[2]], [true, 'Supprimer aussi ici', 'Les garder']);
  await repondre(C.pg, true);
  verif('C « Oui » : fiches effacées', (await base(C.pg)).fiches, []);
  const qB3 = await synchroniser(B.pg);
  verif('Nouvelle journée sur A → B demande aussi', !!qB3 && /^3 étapes supprimées/.test(qB3[0]), true);
  await repondre(B.pg, false);
  await synchroniser(B.pg);
  verif('B « Non » : il garde ses fiches et les renvoie au NAS', [(await base(B.pg)).fiches, nasFiches()], [TROIS, TROIS]);
  await synchroniser(A.pg);
  verif('… A les reçoit à nouveau', (await base(A.pg)).fiches, TROIS);

  // ===== Récupération sur C (copie gardée 7 jours, avec le PDF) =====
  if (await C.pg.isHidden('#menu')) await C.pg.tap('#btn-menu');
  await C.pg.tap('#btn-reglages');
  await C.pg.tap('#reglages-recuperer');
  await C.pg.waitForSelector('#dlg-recuperer:not([hidden])');
  const liste = await C.pg.$$eval('#recuperer-liste li .recuperer-titre', (x) => x.map((e) => e.textContent));
  verif('Réglages → « Fiches effacées par la synchro » : les 3 de la Nouvelle journée + celle supprimée volontairement', liste.length, 4);
  await C.pg.tap('#recuperer-liste li:nth-child(1) .recuperer-bouton');
  await C.pg.waitForTimeout(400);
  verif('Récupérer : la fiche revient, avec son PDF, et sort de la liste', [(await base(C.pg)).fiches.length, (await base(C.pg)).logs >= 1, await C.pg.$$eval('#recuperer-liste li', (x) => x.length)], [1, true, 3]);
  await C.pg.tap('#recuperer-fermer');
  await C.pg.tap('#reglages-fermer');
  await C.pg.tap('#btn-log'); await C.pg.waitForSelector('#visionneuse-defile[data-pret="1"]', { timeout: 15000 });
  verif('Fiche récupérée : son LOG s’ouvre', await C.pg.isVisible('#visionneuse'), true);
  await C.pg.tap('#vis-fermer');
  await synchroniser(C.pg);

  for (const x of [A, B, C, PC]) await x.ctx.close();
  await nav.close();
  srv.close();
  console.log(ko ? `\n${ko} échec(s)` : '\nTous les tests de synchro de la v1.14 (F60) sont OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
