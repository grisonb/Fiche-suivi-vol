// Test ciblé et COURT de la v1.37 : F135 (adresse du NAS écrite dans l'appli ; Réglages : la clé seule ; appareil
// déjà réglé : passage à l'adresse intégrée sans rien demander, clé et états gardés, ancienne adresse effacée ;
// synchro, archives et envoi au Carnet simulés). JAMAIS le vrai NAS : tout appel vers lui est intercepté et compté
// (il doit y en avoir zéro) ; l'appli servie en local vise le faux NAS du serveur de test. Valeurs FICTIVES.
// Lancement : outils/nodew.sh tests/v137.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, RACINE, FAUX_NAS, FAUX_SYNC, FAUX_ARCHIVES } = require('./commun.cjs');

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
// Mêmes calculs que js/carnet.js (empreintes, jamais la clé en clair)
const normaliser = (a) => { let v = String(a || '').trim().replace(/\/+$/, '').replace(/\/carnet\.php$/i, ''); if (v && !/^https?:\/\//i.test(v)) v = 'https://' + v; return v; };
const signature = (a, c) => { let h = 5381; for (const x of `${normaliser(a)}\n${c}`) h = (Math.imul(h, 33) ^ x.codePointAt(0)) >>> 0; return h.toString(36); };
const empreinte = (a) => { let h = 5381; for (let i = 0; i < a.length; i++) h = (Math.imul(h, 33) ^ a.charCodeAt(i)) >>> 0; return h.toString(36); };
const ANCIENNE = 'https://ancien-nas.exemple/dossier'; // adresse tapée avant la v1.37 (fictive)
const menu = async (pg, id) => { if (await pg.isHidden('#menu')) await pg.click('#btn-menu'); await pg.click(id); };
const fermerBulle = async (pg) => { if (await pg.isVisible('#bulle-message').catch(() => false)) await pg.click('#bulle-message'); await pg.waitForTimeout(150); };
const stockage = (pg) => pg.evaluate(() => Object.fromEntries(['fsv-carnet-reglages', 'fsv-nas-acces', 'fsv-synchro', 'fsv-archives-nas'].map((k) => [k, JSON.parse(localStorage.getItem(k) || 'null')])));

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const FAUX = `${BASE}faux-nas`;
  const nav = await webkit.launch();
  let vraiNas = 0;
  const contexte = async (vue, mobile, init) => {
    const ctx = await nav.newContext({ viewport: vue, deviceScaleFactor: 2, hasTouch: true, isMobile: mobile, serviceWorkers: 'block' });
    await ctx.route('https://grisonb.synology.me/**', (r) => { vraiNas++; r.abort(); }); // le vrai NAS n'est jamais joint
    if (init) await ctx.addInitScript(init.f, init.arg);
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => { ko++; console.log('KO  erreur JS :', e.message); });
    await pg.goto(BASE); await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
    return { ctx, pg };
  };

  // ---------- Appareil neuf (iPad) ----------
  FAUX_SYNC.remettre();
  const A = await contexte({ width: 1180, height: 820 }, false);
  const pa = A.pg;
  verif('Version affichée', await pa.textContent('#version'), 'v1.37');
  verif('F135 : adresse intégrée dans l’appli', await pa.evaluate(async () => (await import('./js/carnet.js')).ADRESSE_NAS), 'https://grisonb.synology.me/carnet-api');
  verif('F135 : en local (serveur de test) : faux NAS', await pa.evaluate(async () => (await import('./js/carnet.js')).adresseNas()), FAUX);
  // Import normal
  await pa.setInputFiles('#choix-fichiers', [await fauxLog({ dep: 'PPPP', arr: 'QQQQ', etd: '0800' }), await fauxLog({ dep: 'QQQQ', arr: 'PPPP', etd: '1000' })]);
  await pa.waitForFunction(() => /\/ 2$/.test(document.getElementById('indication').textContent), null, { timeout: 30000 });
  await pa.waitForTimeout(600); await fermerBulle(pa);
  verif('Import normal : 2 étapes', await pa.textContent('#indication'), 'Étape 1 / 2');
  await menu(pa, '#btn-reglages'); await pa.waitForSelector('#dlg-reglages:not([hidden])');
  verif('F135 : Réglages : plus de case d’adresse, la clé seule', [await pa.$$eval('#dlg-reglages input[type="password"], #dlg-reglages input[type="text"]', (x) => x.map((i) => i.id)), await pa.$('#reglage-adresse') === null, /adresse du nas/i.test(await pa.textContent('#dlg-reglages'))], [['reglage-cle'], true, false]);
  await pa.screenshot({ path: path.join(SORTIES, 'v137-reglages-ipad.png') });
  const n0 = FAUX_SYNC.requetes.length;
  await pa.fill('#reglage-cle', FAUX_NAS.cle);
  await pa.click('#reglages-tester');
  await pa.waitForFunction(() => { const p = document.querySelector('#reglages-test'); return p.textContent && p.dataset.etat !== 'en-cours'; }, null, { timeout: 40000 });
  verif('F135 : Tester (adresse intégrée + clé tapée) : Connexion OK', (await pa.textContent('#reglages-test')).trim(), 'Connexion OK');
  await pa.click('#reglages-fermer');
  await pa.waitForFunction((n) => true, n0); await pa.waitForTimeout(3000);
  vrai('F135 : synchro simulée vers l’adresse intégrée (faux NAS) avec la clé', FAUX_SYNC.requetes.slice(n0).some((r) => r.cle === FAUX_NAS.cle), `${FAUX_SYNC.requetes.length - n0} requêtes`);
  verif('F135 : réglages gardés : la clé seule (pas d’adresse)', Object.keys((await stockage(pa))['fsv-carnet-reglages']), ['cle']);
  await A.ctx.close();

  // ---------- Appareil déjà réglé avant la v1.37 (téléphone) : ancienne adresse + clé + états ----------
  FAUX_SYNC.remettre(); FAUX_ARCHIVES.remettre();
  const ancien = {
    'fsv-carnet-reglages': { adresse: ANCIENNE, cle: FAUX_NAS.cle },
    'fsv-nas-acces': { teste: signature(ANCIENNE, FAUX_NAS.cle), refus: '' },
    'fsv-synchro': { curseur: 0, attente: {}, supprimes: {}, journee: 0, pdfEnvoyes: {}, init: true, derniere: '2030-03-11T07:00:00.000Z', nas: empreinte(ANCIENNE) },
  };
  const B = await contexte({ width: 412, height: 860 }, true, {
    f: (v) => { if (!sessionStorage.getItem('pose')) { for (const [k, x] of Object.entries(v)) localStorage.setItem(k, JSON.stringify(x)); sessionStorage.setItem('pose', '1'); } },
    arg: ancien,
  });
  const pb = B.pg;
  await pb.waitForTimeout(3000);
  const st = await stockage(pb);
  verif('F135 : ancienne adresse supprimée, clé gardée', st['fsv-carnet-reglages'], { cle: FAUX_NAS.cle });
  verif('F135 : connexion toujours « testée » (pas de nouveau Tester)', st['fsv-nas-acces'].teste, signature(FAUX, FAUX_NAS.cle));
  verif('F135 : synchro : pas de nouvelle « première synchro » (état gardé, reporté sur l’adresse intégrée)', [st['fsv-synchro'].init, st['fsv-synchro'].nas], [true, empreinte(FAUX)]);
  vrai('F135 : synchro simulée OK sans nouvelle saisie', FAUX_SYNC.requetes.some((r) => r.cle === FAUX_NAS.cle) && (await pb.getAttribute('#voyant-synchro', 'data-etat')) !== 'a-tester', `${FAUX_SYNC.requetes.length} requêtes, voyant ${await pb.getAttribute('#voyant-synchro', 'data-etat')}`);
  await menu(pb, '#btn-reglages'); await pb.waitForSelector('#dlg-reglages:not([hidden])');
  verif('F135 : Réglages : clé déjà là, état « testés »', [await pb.inputValue('#reglage-cle') === FAUX_NAS.cle, (await pb.textContent('#reglages-etat')).trim()], [true, 'Réglages enregistrés et testés sur cet appareil.']);
  await pb.screenshot({ path: path.join(SORTIES, 'v137-reglages-telephone.png') });
  await pb.click('#reglages-fermer');
  // Import + envoi au Carnet (fenêtre Carnet : plus de case d'adresse)
  await pb.setInputFiles('#choix-fichiers', [await fauxLog({ dep: 'PPPP', arr: 'QQQQ', etd: '0800' })]);
  await pb.waitForFunction(() => /\/ 1$/.test(document.getElementById('indication').textContent), null, { timeout: 30000 });
  await pb.waitForTimeout(600); await fermerBulle(pb);
  await pb.evaluate(async () => {
    const b = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
    const t = await new Promise((ok) => { const q = b.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); });
    const tx = b.transaction('fiches', 'readwrite');
    for (const f of t) if (!f.type) tx.objectStore('fiches').put({ ...f, blocDep: '0800', blocArr: '0900' });
    await new Promise((ok) => { tx.oncomplete = ok; }); b.close();
  });
  await pb.reload(); await pb.waitForSelector('body[data-pret="1"]'); await pb.waitForTimeout(800); await fermerBulle(pb);
  if ((await pb.textContent('#indication')) === 'Récapitulatif') { await pb.click('#btn-prec'); await pb.waitForTimeout(300); } // étape finie : l'appli s'ouvre sur le Récapitulatif
  await menu(pb, '#btn-carnet'); await pb.waitForSelector('#dlg-carnet:not([hidden])');
  verif('F135 : fenêtre Carnet : aucune case d’adresse', await pb.$$eval('#dlg-carnet input', (x) => x.filter((i) => /adresse|nas|url/i.test(i.id + (i.placeholder || ''))).length), 0);
  await pb.fill('#carnet-avion', '999'); await pb.fill('#carnet-copi', 'ABC'); await pb.fill('#carnet-mission', 'Mission fictive');
  await pb.dispatchEvent('#carnet-mission', 'input'); await pb.waitForTimeout(200);
  const v0 = Object.keys(FAUX_NAS.vols).length;
  await pb.click('#carnet-envoyer');
  await pb.waitForFunction(() => { const e = document.querySelector('#carnet-etat').textContent; return /Carnet de vol|impossible|refus/i.test(e) && !/Envoi/.test(e); }, null, { timeout: 30000 });
  verif('F135 : envoi au Carnet simulé OK sans nouvelle saisie', Object.keys(FAUX_NAS.vols).length, v0 + 1);
  await pb.screenshot({ path: path.join(SORTIES, 'v137-carnet-telephone.png') });
  if (!(await pb.isHidden('#dlg-carnet'))) await pb.evaluate(() => { document.getElementById('dlg-carnet').hidden = true; });
  // Archives : mission archivée → envoyée au faux NAS (archives)
  await menu(pb, '#btn-archiver');
  await pb.waitForFunction(() => { const t = document.getElementById('toast'); return t && /Mission archivée/.test(t.textContent); }, null, { timeout: 15000 });
  for (let k = 0; k < 30 && !Object.keys(FAUX_ARCHIVES.donnees().archives).length; k++) await pb.waitForTimeout(500); // envoi au NAS ~6,5 s après
  vrai('F135 : archives simulées OK (mission envoyée au faux NAS)', Object.keys(FAUX_ARCHIVES.donnees().archives).length === 1, JSON.stringify(FAUX_ARCHIVES.requetes.map((r) => r.action)));
  await B.ctx.close();

  verif('Jamais le vrai NAS (appels interceptés)', vraiNas, 0);
  await nav.close(); srv.close();
  console.log(ko ? `\n${ko} KO` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
