// Tests WebKit de la v1.9 : F29 (clé refusée → plus aucun appel automatique au NAS jusqu'à un « Tester » réussi),
// F30 (la marque « envoyé au Carnet » n'est jamais perdue lors d'une fusion), F31 (bouton « Tester » des réglages).
// Faux NAS local seulement (tests/commun.cjs) : jamais le vrai. Logs FICTIFS, dates en 2030.
// Lancement : outils/nodew.sh tests/v19.test.cjs
const fs = require('node:fs');
const path = require('node:path');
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
const UA_IPAD = 'Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1';
const IPAD = { viewport: { width: 1080, height: 810 }, deviceScaleFactor: 2, hasTouch: true, userAgent: UA_IPAD };
const MSG_REFUS = 'Clé refusée : corrige-la dans ☰ Réglages puis touche Tester.';

const textes = (pg) => pg.evaluate(() => {
  const r = {};
  for (const t of document.querySelectorAll('#calque-textes text')) { const k = t.dataset.cle; r[k] = r[k] ? r[k] + '|' + t.textContent : t.textContent; }
  return r;
});
async function saisir(pg, cle, valeur) {
  await pg.$eval(`#calque-zones rect[data-cle="${cle}"]`, (r) => r.scrollIntoView({ block: 'center' }));
  await pg.tap(`#calque-zones rect[data-cle="${cle}"]`);
  await pg.waitForSelector('#dlg-saisie:not([hidden])');
  await pg.fill('#saisie-valeur', valeur);
  await pg.tap('#saisie-valider');
  await pg.waitForSelector('#dlg-saisie', { state: 'hidden', timeout: 3000 });
}
async function fauxLog(pg, { dep, arr, date, etd }) {
  const b64 = await pg.evaluate(async ({ dep, arr, date, etd }) => {
    const { PDFDocument, StandardFonts } = window.PDFLib;
    const d = await PDFDocument.create();
    const p = d.addPage([612, 792]);
    const f = await d.embedFont(StandardFonts.Helvetica);
    const t = (s, x, y) => p.drawText(s, { x, y, size: 9, font: f });
    t(`${dep} — ${arr} (${date}) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
    t('ETE', 18, 724); t('0h50m', 18, 712);
    t('Distance', 65, 724); t('260NM', 65, 712);
    t('ETD', 246, 724); t(`${etd}Z`, 246, 712);
    t('Altitude', 544, 724); t('FL170', 544, 712);
    return btoa(String.fromCharCode(...await d.save()));
  }, { dep, arr, date, etd });
  return { name: `log-fictif-${dep}-${arr}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(b64, 'base64') };
}
const etatSync = (pg) => pg.evaluate(() => JSON.parse(localStorage.getItem('fsv-synchro') || '{}'));
const fiches = (pg) => pg.evaluate(() => new Promise((ok) => {
  const r = indexedDB.open('fiche-suivi-vol');
  r.onsuccess = () => {
    const db = r.result; const q = db.transaction('fiches').objectStore('fiches').getAll();
    q.onsuccess = () => { ok(q.result); db.close(); };
  };
}));
// Une synchro (événement « online ») terminée, ou un tour bloqué (compté lui aussi).
async function synchroniser(pg) {
  const d0 = await pg.evaluate(() => +(document.documentElement.dataset.synchroDebuts || 0));
  await pg.evaluate(() => window.dispatchEvent(new Event('online')));
  const fini = await pg.waitForFunction((d0) => { const d = document.documentElement.dataset; return +(d.synchroDebuts || 0) > d0 && d.synchroFins === d.synchroDebuts; }, d0, { timeout: 30000 }).then(() => true).catch(() => false);
  if (!fini) { ko++; console.log('KO  synchro non terminée en 30 s'); }
  await pg.waitForTimeout(150);
}
const voyant = (pg) => pg.$eval('#voyant-synchro', (v) => (v.hidden ? 'caché' : v.dataset.etat));
async function menu(pg, id) {
  if (await pg.isHidden('#menu')) await pg.tap('#btn-menu');
  await pg.waitForSelector('#menu:not([hidden])');
  await pg.tap(id);
}
// Réglages ouverts, adresse et clé tapées, « Tester » touché : renvoie le texte et la couleur du résultat.
async function tester(pg, adresse, cle) {
  if (await pg.isHidden('#dlg-reglages')) await menu(pg, '#btn-reglages');
  await pg.waitForSelector('#dlg-reglages:not([hidden])');
  await pg.evaluate((a) => { window.__adresseNasTest = a; }, adresse); /* v1.37 : adresse du NAS intégrée (faux NAS) */
  await pg.fill('#reglage-cle', cle);
  await pg.tap('#reglages-tester');
  await pg.waitForFunction(() => { const p = document.querySelector('#reglages-test'); return p.textContent && p.dataset.etat !== 'en-cours'; }, null, { timeout: 40000 });
  return pg.$eval('#reglages-test', (p) => [p.textContent, p.dataset.etat, getComputedStyle(p).color]);
}
const appels = () => FAUX_NAS.requetes.length + FAUX_SYNC.requetes.length;

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const NAS = BASE + 'faux-nas';
  const nav = await webkit.launch();
  console.log('WebKit', nav.version());
  const images = [];
  const exterieures = [];
  FAUX_SYNC.remettre();
  const CLE0 = FAUX_NAS.cle;

  const appareil = async (nom, horloge = false) => {
    const ctx = await nav.newContext({ ...IPAD, serviceWorkers: 'block' });
    if (horloge) await ctx.clock.install({ time: new Date('2030-03-04T08:00:00Z') });
    await ctx.route('**/*', (route) => {
      const u = route.request().url();
      if (u.startsWith(BASE) || u.startsWith('blob:') || u.startsWith('data:')) return route.continue();
      exterieures.push(u);
      return route.abort();
    });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => {
      if (/faux-nas\/.*due to access control checks/.test(e.message)) { console.log(`note (${nom}) : demande au faux NAS coupée :`, e.message); return; }
      ko++; console.log(`KO  erreur JavaScript (${nom}) :`, e.message);
    });
    pg.on('dialog', (d) => { ko++; console.log(`KO  fenêtre du navigateur (${nom}) :`, d.type()); d.dismiss(); });
    await pg.goto(BASE);
    await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
    return { ctx, pg };
  };

  // ===== F31 : bouton « Tester », les 4 messages =====
  const A = await appareil('iPad A', true);
  const pA = A.pg;
  await pA.setInputFiles('#choix-fichiers', await fauxLog(pA, { dep: 'TTTT', arr: 'UUUU', date: 'Mar 4, 2030', etd: '0710' }));
  await pA.waitForFunction(() => document.querySelector('#indication').textContent === 'Étape 1 / 1');
  const VERT = 'rgb(22, 128, 61)', ROUGE = 'rgb(224, 0, 0)', ORANGE = 'rgb(161, 92, 0)';

  let r = await tester(pA, BASE + 'mauvais-chemin', CLE0);
  verif('Tester, adresse fausse : « Adresse incorrecte », en rouge', [r[0], r[2]], ['Adresse incorrecte : vérifie l’adresse du NAS.', ROUGE]);
  await pA.screenshot({ path: path.join(SORTIES, 'v19-tester-adresse.png') }); images.push('v19-tester-adresse.png');

  FAUX_NAS.mode = 'eteint';
  // Appels faits par l'appli (fetch) : le faux NAS « éteint » coupe la connexion, et WebKit renvoie alors seul la même
  // demande plusieurs fois au niveau réseau ; on compte donc côté page.
  await pA.evaluate(() => {
    window.__appels = [];
    const f = window.fetch;
    window.fetch = (u, o = {}) => { window.__appels.push([o.method || 'GET', String(u).replace(/^.*action=([a-z-]+).*$/, '$1'), !!(o.headers && o.headers['X-Carnet-Cle'])]); return f(u, o); };
  });
  r = await tester(pA, NAS, CLE0);
  verif('Tester, NAS éteint : « NAS injoignable (il est éteint de 23 h 59 à 6 h) », en orange', [r[0], r[2]], ['NAS injoignable (il est éteint de 23 h 59 à 6 h).', ORANGE]);
  verif('Tester, NAS éteint : un POST « test » avec la clé, puis une sonde SANS clé', await pA.evaluate(() => window.__appels), [['POST', 'test', true], ['GET', 'etat', false]]);
  await pA.screenshot({ path: path.join(SORTIES, 'v19-tester-eteint.png') }); images.push('v19-tester-eteint.png');
  FAUX_NAS.mode = 'ok';

  const n1 = FAUX_NAS.requetes.length;
  r = await tester(pA, NAS, 'cle-fausse-fictive');
  verif('Tester, clé fausse : « Clé refusée », en rouge, UN seul appel', [r[0], r[2], FAUX_NAS.requetes.length - n1], ['Clé refusée : vérifie la clé du Carnet.', ROUGE, 1]);
  await pA.screenshot({ path: path.join(SORTIES, 'v19-tester-cle.png') }); images.push('v19-tester-cle.png');
  verif('Tests ratés : rien d’enregistré, aucune synchro', [await pA.evaluate(() => localStorage.getItem('fsv-carnet-reglages')), FAUX_SYNC.requetes.length], [null, 0]);

  r = await tester(pA, NAS, CLE0);
  verif('Tester, bonne clé : « Connexion OK », en vert', [r[0], r[2]], ['Connexion OK', VERT]);
  vrai('Tester OK : réglages enregistrés', /testés/.test(await pA.textContent('#reglages-etat')), await pA.textContent('#reglages-etat'));
  await pA.screenshot({ path: path.join(SORTIES, 'v19-tester-ok.png') }); images.push('v19-tester-ok.png');
  await pA.tap('#reglages-fermer');
  await synchroniser(pA);
  verif('Après Tester OK : la synchro part (voyant vert)', [await voyant(pA), FAUX_SYNC.requetes.some((q) => q.action === 'synchro')], ['ok', true]);

  // ===== F31 : réglage modifié → nouveau test obligatoire, aucun appel avant =====
  await menu(pA, '#btn-reglages');
  await pA.fill('#reglage-cle', 'cle-modifiee-fictive');
  await pA.tap('#reglages-enregistrer');
  let avant = appels();
  await saisir(pA, 'pax', '6');
  await synchroniser(pA);
  await pA.clock.runFor(5 * 60 * 1000);
  await synchroniser(pA);
  verif('Clé modifiée sans Tester : voyant « à tester », aucun appel au NAS', [await voyant(pA), appels() - avant], ['a-tester', 0]);
  await pA.tap('#btn-carnet');
  await pA.waitForSelector('#dlg-carnet:not([hidden])');
  verif('Clé modifiée sans Tester : Envoyer au Carnet grisé, message « à tester »', [await pA.isDisabled('#carnet-envoyer'), await pA.textContent('#carnet-etat')], [true, 'Connexion au NAS à tester : ☰ Réglages, puis Tester.']);
  await pA.tap('#carnet-fermer');
  verif('Clé modifiée sans Tester : toujours aucun appel (volet Carnet ouvert)', appels() - avant, 0);
  r = await tester(pA, NAS, CLE0);
  await pA.tap('#reglages-fermer');
  await synchroniser(pA);
  verif('Retest OK : la saisie gardée part (voyant vert)', [r[0], await voyant(pA), Object.keys((await etatSync(pA)).attente || {}).length], ['Connexion OK', 'ok', 0]);

  // ===== F29 : la clé est refusée → UN appel refusé, puis plus rien pendant 30 min simulées =====
  FAUX_NAS.cle = 'nouvelle-cle-fictive-du-nas'; // la clé a changé sur le NAS : celle de l'appareil ne passe plus
  FAUX_NAS.requetes = []; FAUX_SYNC.requetes = [];
  await saisir(pA, 'pax', '7');
  await synchroniser(pA);
  await pA.waitForFunction(() => document.querySelector('#voyant-synchro').dataset.etat === 'refusee', null, { timeout: 15000 }).catch(() => {});
  const refuses = [...FAUX_SYNC.requetes, ...FAUX_NAS.requetes].length;
  verif('Clé refusée : un seul appel refusé', refuses, 1);
  verif('Clé refusée : voyant rouge + message clair', [await voyant(pA), await pA.textContent('#message')], ['refusee', MSG_REFUS]);
  await pA.screenshot({ path: path.join(SORTIES, 'v19-cle-refusee.png'), clip: { x: 0, y: 0, width: 1080, height: 110 } }); images.push('v19-cle-refusee.png');
  // 31 minutes simulées, avec tout ce qui relance d'habitude un appel : retour du réseau, retour au premier plan,
  // modification, ouverture du volet Carnet, rechargement de l'appli.
  for (let m = 0; m < 31; m++) {
    await pA.clock.runFor(60 * 1000);
    await pA.evaluate(() => { window.dispatchEvent(new Event('online')); window.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange')); });
    if (m === 10) await saisir(pA, 'fret', '80');
    if (m === 15) { await pA.tap('#btn-carnet'); await pA.waitForSelector('#dlg-carnet:not([hidden])'); await pA.waitForTimeout(500); }
    if (m === 16) {
      verif('Clé refusée : volet Carnet → Envoyer grisé, même message', [await pA.isDisabled('#carnet-envoyer'), await pA.textContent('#carnet-etat')], [true, MSG_REFUS]);
      await pA.tap('#carnet-fermer');
    }
    if (m === 20) { await pA.reload(); await pA.waitForSelector('body[data-pret="1"]', { timeout: 20000 }); }
  }
  await pA.waitForTimeout(1500);
  verif('Clé refusée : AUCUN autre appel automatique pendant 31 minutes simulées (synchro, missions, envoi)', [...FAUX_SYNC.requetes, ...FAUX_NAS.requetes].length - refuses, 0);
  verif('Clé refusée : voyant toujours rouge, saisies gardées sur l’appareil', [await voyant(pA), (await textes(pA)).fret, Object.keys((await etatSync(pA)).attente).length], ['refusee', '80 kg', 1]);
  await pA.tap('#voyant-synchro');
  verif('Clé refusée : toucher le voyant redonne le message', await pA.textContent('#message'), MSG_REFUS);
  await menu(pA, '#btn-reglages');
  verif('Clé refusée : les réglages le disent aussi', await pA.textContent('#reglages-etat'), MSG_REFUS);
  await pA.screenshot({ path: path.join(SORTIES, 'v19-reglages-refusee.png') }); images.push('v19-reglages-refusee.png');
  // Correction de la clé + Tester OK → la synchro reprend
  r = await tester(pA, NAS, FAUX_NAS.cle);
  await pA.tap('#reglages-fermer');
  await synchroniser(pA);
  await synchroniser(pA);
  verif('Clé corrigée + Tester OK : la synchro reprend, voyant vert, file vide', [r[0], await voyant(pA), Object.keys((await etatSync(pA)).attente).length], ['Connexion OK', 'ok', 0]);
  await A.ctx.close();

  // ===== F31 : appareil déjà synchronisé en v1.8 → continue sans retest ; jamais synchronisé → à tester =====
  const ancien = async (nom, avecDerniere) => {
    const X = await appareil(nom);
    await X.pg.evaluate(([a, c, d]) => {
      localStorage.setItem('fsv-carnet-reglages', JSON.stringify({ adresse: a, cle: c }));
      localStorage.removeItem('fsv-nas-acces');
      if (d) localStorage.setItem('fsv-synchro', JSON.stringify({ curseur: 0, attente: {}, supprimes: {}, journee: 0, pdfEnvoyes: {}, init: true, derniere: '2030-03-03T18:00:00.000Z' }));
    }, [NAS, FAUX_NAS.cle, avecDerniere]);
    return X;
  };
  const M = await ancien('iPad v1.8 synchronisé', true);
  avant = appels();
  await M.pg.reload(); await M.pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  await synchroniser(M.pg);
  verif('Migration v1.8 (dernière synchro réussie) : synchro sans Tester, voyant vert', [await voyant(M.pg), appels() > avant], ['ok', true]);
  await M.ctx.close();
  const N = await ancien('iPad v1.8 jamais synchronisé', false);
  avant = appels();
  await N.pg.reload(); await N.pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  await synchroniser(N.pg);
  await N.pg.waitForTimeout(1000);
  verif('Migration v1.8 sans synchro réussie : « à tester », aucun appel', [await voyant(N.pg), appels() - avant], ['a-tester', 0]);
  await N.ctx.close();

  // ===== F30 : la marque « envoyé au Carnet » n'est jamais perdue lors d'une fusion =====
  FAUX_SYNC.remettre();
  FAUX_NAS.vols = {};
  const regler = async (pg) => {
    await pg.evaluate(async ([a, c]) => {
      localStorage.setItem('fsv-carnet-reglages', JSON.stringify({ adresse: a, cle: c }));
      localStorage.setItem('fsv-nas-acces', JSON.stringify({ teste: (await import('./js/carnet.js')).signatureReglages(a, c), refus: '' }));
    }, [NAS, FAUX_NAS.cle]);
    await pg.reload(); await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  };
  const P = await appareil('iPad P');
  const Q = await appareil('Téléphone Q');
  await regler(P.pg); await regler(Q.pg);
  await P.pg.setInputFiles('#choix-fichiers', await fauxLog(P.pg, { dep: 'VVVV', arr: 'WWWW', date: 'Mar 5, 2030', etd: '0900' }));
  await P.pg.waitForFunction(() => document.querySelector('#indication').textContent === 'Étape 1 / 1');
  await saisir(P.pg, 'blocDep', '0905');
  await saisir(P.pg, 'blocArr', '1001');
  await synchroniser(P.pg);
  await synchroniser(Q.pg);
  verif('F30 : la fiche est sur les deux appareils', [(await fiches(P.pg)).length, (await fiches(Q.pg)).length], [1, 1]);
  // Q passe hors ligne (garde l'ancienne version) ; P envoie au Carnet ; Q modifie ensuite son ancienne version.
  await Q.ctx.setOffline(true);
  await P.pg.tap('#btn-carnet');
  await P.pg.waitForSelector('#dlg-carnet:not([hidden])');
  await P.pg.fill('#carnet-avion', '999');
  await P.pg.dispatchEvent('#carnet-avion', 'input');
  await P.pg.tap('#carnet-envoyer');
  await P.pg.waitForFunction(() => document.querySelector('#dlg-carnet').hidden, null, { timeout: 20000 });
  await synchroniser(P.pg);
  const marqueP = (await fiches(P.pg))[0].carnet || {};
  vrai('F30 : envoi fait sur P (marque et date)', !!marqueP.envoyeLe, JSON.stringify(marqueP.envoyeLe));
  await Q.pg.waitForTimeout(300);
  await saisir(Q.pg, 'pax', '9');
  verif('F30 : Q (hors ligne) n’a pas la marque', !!((await fiches(Q.pg))[0].carnet || {}).envoyeLe, false);
  await Q.ctx.setOffline(false);
  await synchroniser(Q.pg); // la version de Q (plus récente) gagne sur le NAS
  await synchroniser(P.pg); // P reçoit la version de Q, garde la marque et renvoie la fiche fusionnée
  await synchroniser(P.pg);
  await synchroniser(Q.pg);
  const fp = (await fiches(P.pg))[0], fq = (await fiches(Q.pg))[0];
  verif('F30 : marque et date d’envoi gardées sur P et sur Q', [(fp.carnet || {}).envoyeLe, (fq.carnet || {}).envoyeLe], [marqueP.envoyeLe, marqueP.envoyeLe]);
  verif('F30 : la modification de Q est gardée sur P et sur Q', [(await textes(P.pg)).pax, (await textes(Q.pg)).pax], ['9', '9']);
  verif('F30 : les deux appareils à jour (voyants verts, files vides)', [await voyant(P.pg), await voyant(Q.pg), Object.keys((await etatSync(P.pg)).attente).length, Object.keys((await etatSync(Q.pg)).attente).length], ['ok', 'ok', 0, 0]);
  await Q.pg.tap('#btn-carnet');
  await Q.pg.waitForSelector('#dlg-carnet:not([hidden])');
  vrai('F30 : le volet Carnet de Q affiche « Envoyé au Carnet le … »', /^Envoyé au Carnet le /.test(await Q.pg.textContent('#carnet-etat')), await Q.pg.textContent('#carnet-etat'));
  await Q.pg.screenshot({ path: path.join(SORTIES, 'v19-f30-marque-gardee.png') }); images.push('v19-f30-marque-gardee.png');
  await P.ctx.close(); await Q.ctx.close();

  FAUX_NAS.cle = CLE0;
  verif('Aucune requête vers l’extérieur', exterieures, []);
  await nav.close();
  srv.close();
  console.log('\nCaptures :');
  for (const i of images) console.log(' ', path.join(SORTIES, i));
  console.log(ko ? `\n${ko} échec(s)` : '\nTous les tests de la v1.9 sont OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
