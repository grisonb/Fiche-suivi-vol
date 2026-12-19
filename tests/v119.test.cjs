// Test ciblé et COURT de la v1.19 : F87 (missions archivées sur le NAS : file d'envoi hors ligne, NAS sans
// fiche-archives.php, liste mélangée appareil / NAS, ouverture depuis le NAS, suppression partout, archive supprimée
// ailleurs) et F88 (messages : archive vérifiée / incomplète, sauvegarde NAS faite / en attente, export fait / annulé /
// impossible, état de chaque mission) + contrôle rapide synchro et Carnet.
// Deux appareils (A puis B) sur le même faux NAS. Tout est FICTIF. Captures : tests/sorties/v119-*.png.
// Lancement : outils/nodew.sh tests/v119.test.cjs
// (avec le VRAI fiche-archives.php en local : VRAI_ARCHIVES=http://127.0.0.1:port, voir le paquet NAS privé)
const fs = require('node:fs');
const path = require('node:path');
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, RACINE, FAUX_NAS, FAUX_ARCHIVES } = require('./commun.cjs');

const RELAIS = !!process.env.VRAI_ARCHIVES; // données dans le vrai PHP : contrôles du faux NAS sautés
const SORTIES = path.join(RACINE, 'tests', 'sorties');
fs.mkdirSync(SORTIES, { recursive: true });
let ko = 0;
const verif = (nom, obtenu, attendu) => {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (!ok) ko++;
  console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`);
};
const vrai = (nom, cond, detail = '') => verif(nom + (detail ? ` [${detail}]` : ''), !!cond, true);
async function fauxLog({ dep, arr, etd, eta }) {
  const d = await PDFLib.PDFDocument.create();
  const p = d.addPage([612, 792]);
  const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const t = (s, x, y) => p.drawText(s, { x, y, size: 9, font: f });
  t(`${dep} — ${arr} (Mar 11, 2030) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
  t('ETE', 18, 724); t('0h50m', 18, 712); t('ETD', 246, 724); t(`${etd}Z`, 246, 712); t('ETA', 300, 724); t(`${eta}Z`, 300, 712);
  return { name: `log-fictif-${dep}-${arr}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) };
}
const capture = (pg, nom) => pg.screenshot({ path: path.join(SORTIES, `v119-${nom}.png`) });
const menu = async (pg, id) => { if (await pg.isHidden('#menu')) await pg.click('#btn-menu'); await pg.click(id); };
// Attend un message F88 (toast) qui correspond, renvoie son texte et son genre ; le ferme (toucher).
async function toast(pg, motif, delai = 20000) {
  await pg.waitForFunction((m) => { const t = document.getElementById('toast'); return t && !t.hidden && new RegExp(m).test(t.textContent); }, motif.source, { timeout: delai });
  const r = await pg.evaluate(() => { const t = document.getElementById('toast'); return { texte: t.textContent, genre: t.className.replace('toast', '').trim() }; });
  await pg.click('#toast').catch(() => {});
  return r;
}
async function appareil(nav, BASE, nom) {
  const ctx = await nav.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, serviceWorkers: 'block', acceptDownloads: true });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { ko++; console.log(`KO  erreur JS (${nom}) :`, e.message); });
  await pg.goto(BASE);
  await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  // Réglages du NAS (faux) + Tester : la synchro et les archives sont permises
  await menu(pg, '#btn-reglages'); await pg.waitForSelector('#dlg-reglages:not([hidden])');
  await pg.evaluate((a) => { window.__adresseNasTest = a; }, BASE + 'faux-nas'); /* v1.37 : adresse du NAS intégrée (faux NAS) */ await pg.fill('#reglage-cle', FAUX_NAS.cle);
  await pg.click('#reglages-tester');
  await pg.waitForFunction(() => { const p = document.querySelector('#reglages-test'); return p.textContent && p.dataset.etat !== 'en-cours'; }, null, { timeout: 40000 });
  if (await pg.isVisible('#dlg-reglages')) await pg.click('#reglages-fermer');
  return pg;
}
async function importer(pg, logs) {
  await pg.setInputFiles('#choix-fichiers', logs);
  await pg.waitForFunction((n) => new RegExp(`/ ${n}$`).test(document.getElementById('indication').textContent), logs.length, { timeout: 30000 });
}
const ouvrirListe = async (pg) => { await menu(pg, '#btn-archives'); await pg.waitForSelector('#dlg-archives:not([hidden])'); await pg.waitForTimeout(600); };
const liste = (pg) => pg.evaluate(() => [...document.querySelectorAll('#archives-liste li')].map((li) => ({
  nom: li.querySelector('.archive-nom').textContent, etats: [...li.querySelectorAll('.archive-etat')].map((e) => e.textContent) })));
const etatNas = (pg) => pg.evaluate(() => ({ etat: document.getElementById('archives-nas-etat').dataset.etat, texte: document.getElementById('archives-nas-etat').textContent }));

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch();
  FAUX_ARCHIVES.remettre();

  // ================= Appareil A =================
  const A = await appareil(nav, BASE, 'A');
  await importer(A, [await fauxLog({ dep: 'PPPP', arr: 'QQQQ', etd: '0830', eta: '0920' }), await fauxLog({ dep: 'QQQQ', arr: 'PPPP', etd: '1000', eta: '1050' })]);

  // 1. NAS SANS fiche-archives.php : tout marche sur l'appareil, message clair, synchro intacte
  FAUX_ARCHIVES.mode = 'absent';
  await menu(A, '#btn-archiver');
  let t = await toast(A, /Mission archivée sur cet appareil/);
  verif('F88 : archive vérifiée → message (fiches, documents, Mo)', [t.texte, t.genre], ['Mission archivée sur cet appareil : 2 fiches, 0 document, 0,1 Mo', 'ok']);
  await capture(A, 'message-archivee');
  t = await toast(A, /Archives NAS non installées/);
  vrai('F87 : NAS sans fiche-archives.php → « Archives NAS non installées », sans erreur', /reste sur cet appareil/.test(t.texte), t.texte);
  await ouvrirListe(A);
  verif('F87 : état affiché dans la liste', (await etatNas(A)).etat, 'non-installe');
  verif('F88 : état de la mission : sur cet appareil seulement', (await liste(A)).map((x) => x.etats), [['sur cet appareil']]);
  await capture(A, 'liste-nas-non-installe');
  await A.click('#archives-fermer');
  verif('Synchro des fiches non perturbée (voyant vert)', await A.evaluate(() => document.getElementById('voyant-synchro').dataset.etat), 'ok');

  // 2. Hors ligne : archivée, l'envoi attend ; message « en attente »
  FAUX_ARCHIVES.mode = 'ok';
  await A.context().setOffline(true);
  await menu(A, '#btn-archiver');
  await toast(A, /Mission archivée sur cet appareil/);
  t = await toast(A, /Sauvegarde NAS en attente/);
  verif('F88 : NAS injoignable → « Sauvegarde NAS en attente, nouvel essai automatique »', [t.texte, t.genre], ['Sauvegarde NAS en attente, nouvel essai automatique.', 'alerte']);
  await ouvrirListe(A);
  verif('F88 : état : sur cet appareil + envoi en attente', (await liste(A)).map((x) => x.etats), [['sur cet appareil', 'envoi en attente']]);
  await A.click('#archives-fermer');
  if (!RELAIS) verif('… rien n’est arrivé sur le NAS', Object.keys(FAUX_ARCHIVES.donnees().archives).length, 0);

  // 3. Retour du réseau : part toute seule ; vérifiée par le NAS (SHA-256) → message
  await A.context().setOffline(false);
  await A.evaluate(() => window.dispatchEvent(new Event('online')));
  t = await toast(A, /Mission sauvegardée sur le NAS/, 30000);
  vrai('F88 : arrivée sur le NAS → « Mission sauvegardée sur le NAS »', t.genre === 'ok', t.texte);
  const surNas = Object.values(FAUX_ARCHIVES.donnees().archives);
  if (!RELAIS) vrai('F87 : archive complète sur le NAS (nom, dates, trajets, appareil)', surNas.length === 1 && surNas[0].meta.trajets === 'PPPP–QQQQ–PPPP' && surNas[0].meta.dates[0] === '11/03/2030' && surNas[0].meta.appareil, JSON.stringify(surNas[0] && surNas[0].meta));
  await ouvrirListe(A);
  verif('F88 : état : sur cet appareil + sur le NAS', (await liste(A)).map((x) => x.etats), [['sur cet appareil', 'sur le NAS']]);
  await capture(A, 'liste-sur-le-nas');
  await A.click('#archives-fermer');
  // Nouvelle journée sur A (la mission est archivée)
  await menu(A, '#btn-nouvelle');
  await A.waitForSelector('#dlg-choix:not([hidden])');
  await A.click('#choix-boutons button[data-v="non"]');
  await A.click('#confirmer-oui'); await A.waitForTimeout(800);

  // ================= Appareil B =================
  const B = await appareil(nav, BASE, 'B');
  await B.waitForTimeout(1500);
  await importer(B, [await fauxLog({ dep: 'RRRR', arr: 'SSSS', etd: '0700', eta: '0750' })]);
  // 4. B archive sa mission HORS LIGNE : liste mélangée (la sienne en attente + celle de A sur le NAS)
  await ouvrirListe(B); await B.click('#archives-fermer'); // liste du NAS gardée pour le hors ligne
  await B.context().setOffline(true);
  await menu(B, '#btn-archiver');
  await toast(B, /Mission archivée sur cet appareil : 1 fiche, 0 document/);
  await toast(B, /Sauvegarde NAS en attente/);
  await ouvrirListe(B);
  const mel = await liste(B);
  console.log('    liste B :', JSON.stringify(mel));
  verif('F87 : liste mélangée : mission de B (appareil, attente) + mission de A (NAS seulement)', mel.map((x) => [x.nom.split(' · ').pop(), x.etats]).sort(),
    [['PPPP–QQQQ–PPPP', ['sur le NAS']], ['RRRR–SSSS', ['sur cet appareil', 'envoi en attente']]]);
  await capture(B, 'liste-melangee');
  await B.click('#archives-fermer');
  await B.context().setOffline(false);
  await B.evaluate(() => window.dispatchEvent(new Event('online')));
  await toast(B, /Mission sauvegardée sur le NAS : .*RRRR/, 30000);
  if (!RELAIS) verif('… la mission de B est partie au retour du réseau', Object.keys(FAUX_ARCHIVES.donnees().archives).length, 2);

  // 5. Ouvrir depuis le NAS (absente de B) : téléchargée (progression), ouverte en lecture seule
  await ouvrirListe(B);
  const idxA = (await liste(B)).findIndex((x) => /PPPP–QQQQ–PPPP/.test(x.nom));
  await B.locator('#archives-liste li .archive-ouvrir').nth(idxA).click();
  await B.waitForSelector('#bandeau-consultation:not([hidden])', { timeout: 20000 });
  vrai('F87 : archive du NAS téléchargée puis ouverte (lecture seule, comme dans l’app)', await B.isVisible('#bandeau-consultation') && /PPPP–QQQQ–PPPP/.test(await B.textContent('#consultation-nom')));
  await B.click('.recap-carte').catch(() => {}); await B.waitForTimeout(300);
  verif('… ses fiches sont là', await B.textContent('#indication'), 'Étape 1 / 2');
  await capture(B, 'ouverte-depuis-nas');
  await B.click('#consultation-fermer'); await B.waitForTimeout(400);
  await ouvrirListe(B);
  verif('… elle est maintenant aussi sur B', (await liste(B)).find((x) => /PPPP–QQQQ–PPPP/.test(x.nom)).etats, ['sur cet appareil', 'sur le NAS']);

  // 6. F88 Export : fait / annulé / impossible (feuille de partage simulée)
  const exporter = async (mode) => {
    await B.evaluate((mode) => {
      navigator.canShare = () => true;
      navigator.share = () => (mode === 'ok' ? Promise.resolve() : Promise.reject(new DOMException('x', mode === 'annule' ? 'AbortError' : 'NotAllowedError')));
      if (mode === 'erreur') URL.createObjectURL = () => { throw new Error('stockage plein'); };
    }, mode);
    await B.locator('#archives-liste li .archive-exporter').first().click();
    return toast(B, /Fichier exporté|Export annulé|Export impossible/);
  };
  t = await exporter('ok'); verif('F88 : export terminé → « Fichier exporté »', [t.texte, t.genre], ['Fichier exporté.', 'ok']);
  t = await exporter('annule'); verif('F88 : feuille de partage fermée → « Export annulé »', [t.texte, t.genre], ['Export annulé.', 'info']);
  t = await exporter('erreur'); vrai('F88 : échec → message d’erreur rouge', t.genre === 'erreur' && /Export impossible/.test(t.texte), t.texte);

  // 7. Supprimer partout (depuis B la mission de A)
  await B.locator('#archives-liste li .archive-supprimer').nth((await liste(B)).findIndex((x) => /PPPP–QQQQ–PPPP/.test(x.nom))).click();
  verif('F87 : confirmation', await B.textContent('#confirmer-titre'), 'Supprimer partout ?');
  await B.click('#confirmer-oui');
  await toast(B, /Mission supprimée/);
  if (!RELAIS) verif('… effacée sur le NAS (marque gardée)', [Object.values(FAUX_ARCHIVES.donnees().archives).map((a) => a.meta.trajets), Object.keys(FAUX_ARCHIVES.donnees().supprimees).length], [['RRRR–SSSS'], 1]);
  verif('… et sur B', (await liste(B)).map((x) => x.nom.split(' · ').pop()), ['RRRR–SSSS']);
  await B.click('#archives-fermer');
  // … et sur A au passage suivant (A l'avait envoyée avant la suppression)
  await ouvrirListe(A);
  await A.waitForFunction(() => document.querySelectorAll('#archives-liste li').length && ![...document.querySelectorAll('#archives-liste .archive-nom')].some((e) => /PPPP–QQQQ–PPPP/.test(e.textContent)), null, { timeout: 15000 }).catch(() => {});
  const surA = (await liste(A)).map((x) => x.nom.split(' · ').pop());
  verif('F87 : supprimée partout : A l’a effacée aussi (pas renvoyée)', surA, ['RRRR–SSSS']);
  await A.click('#archives-fermer');

  // 8. Carnet (faux NAS) : contrôle rapide, toujours possible
  await B.evaluate(async () => {
    const db = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
    const tout = await new Promise((ok) => { const q = db.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); });
    const tx = db.transaction('fiches', 'readwrite');
    for (const f of tout) if (!f.type) tx.objectStore('fiches').put({ ...f, blocDep: '0700', blocArr: '0750' });
    await new Promise((ok) => { tx.oncomplete = ok; });
    db.close();
  });
  await B.goto(BASE); await B.waitForSelector('body[data-pret="1"]'); await B.waitForTimeout(500);
  if (await B.isVisible('#recap')) await B.click('.recap-carte');
  await menu(B, '#btn-carnet'); await B.waitForSelector('#dlg-carnet:not([hidden])');
  await B.fill('#carnet-avion', '999'); await B.fill('#carnet-copi', 'ABC'); await B.fill('#carnet-mission', 'Mission fictive');
  await B.dispatchEvent('#carnet-mission', 'input'); await B.waitForTimeout(200);
  await B.click('#carnet-envoyer');
  await B.waitForFunction(() => { const e = document.querySelector('#carnet-etat').textContent; return /Carnet de vol|impossible|refus/i.test(e) && !/Envoi/.test(e); }, null, { timeout: 30000 });
  vrai('Carnet : vol envoyé au faux NAS', Object.keys(FAUX_NAS.vols).length >= 1, await B.textContent('#message'));
  if (!(await B.isHidden('#dlg-carnet'))) await B.evaluate(() => { document.getElementById('dlg-carnet').hidden = true; });

  // 9. F88 : archive INCOMPLÈTE (PDF du log disparu de l'appareil) → message rouge, rien d'annoncé comme fait
  await B.evaluate(async () => {
    const db = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
    await new Promise((ok) => { const tx = db.transaction('logs', 'readwrite'); tx.objectStore('logs').clear(); tx.oncomplete = ok; });
    db.close();
  });
  await menu(B, '#btn-archiver');
  t = await toast(B, /Archive INCOMPLÈTE|Mission archivée/);
  vrai('F88 : archive incomplète → message d’erreur rouge clair', t.genre === 'erreur' && /INCOMPLÈTE/.test(t.texte) && /PDF/.test(t.texte), t.texte);
  await capture(B, 'message-incomplete');

  await nav.close();
  srv.close();
  console.log(ko ? `\n${ko} KO` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
