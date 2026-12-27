// Test ciblé de la v1.46 : une fiche effacée ne revient plus toute seule (ajouts automatiques sans « rajeunir » la fiche,
// effacement jamais abandonné en silence, effacement pendant un calcul ou une synchro). Deux appareils A et B, faux NAS
// seulement, tout est FICTIF. Lancement : outils/nodew.sh tests/v146.test.cjs [cas,cas…] (sans argument : tous ; à lancer
// en plusieurs parties en parallèle pour aller vite : voir CAS à la fin).
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, FAUX_NAS, FAUX_SYNC } = require('./commun.cjs');
const { fauxLog } = require('./faux-log.cjs');
const { fabriquerFdm } = require('./fausse-fdm.cjs');

let ko = 0;
const verif = (nom, obtenu, attendu) => {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (!ok) ko++;
  console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`);
};
const L = { format: 'fr', fl: 250, nm: 327, ete: '1h01m', etape: 1046, deg: 370, min: 1975, total: 2024, att: 878, alts: [{ code: 'RRRR', dist: 41, used: 205 }] };
const ET = [['PPPP', 'QQQQ', '0800'], ['QQQQ', 'RRRR', '1000'], ['RRRR', 'SSSS', '1200'], ['SSSS', 'PPPP', '1400']];
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const attendre = async (fn, ms = 15000) => { const fin = Date.now() + ms; while (Date.now() < fin) { try { if (await fn()) return true; } catch (_) {} await pause(120); } return false; };
(async () => {
  const srv = await demarrerServeur(); const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch(); let vraiNas = 0;
  const pdfs = [...await Promise.all(ET.map(([dep, arr, etd], i) => fauxLog(`l${i}.pdf`, { ...L, dep, arr, etd, etaZ: '1501' }))),
    { name: 'fdm.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await fabriquerFdm(PDFLib, { numero: '00912/2030', date: '11/03/2030', etapes: ET.map(([dep, arr]) => ({ dep, arr, depart: '08:00', arrivee: '09:00', pil: 'DEF', equipage: ['ABC', 'DEF', 'GHI', ''] })) })) }];
  const ouvrir = async (pg) => { await pg.goto(BASE); await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 }); };
  const fermer = (pg) => pg.goto('about:blank');
  const appareil = async () => { const c = await nav.newContext({ viewport: { width: 1080, height: 810 }, serviceWorkers: 'block' }); await c.route('https://grisonb.synology.me/**', (r) => { vraiNas++; r.abort(); }); const pg = await c.newPage(); pg.setDefaultTimeout(10000); await ouvrir(pg); return pg; };
  const menu = async (pg, id) => { if (await pg.isHidden('#menu')) await pg.click('#btn-menu'); await pg.click(id); };
  const connecter = async (pg) => { await menu(pg, '#btn-reglages'); await pg.fill('#reglage-cle', FAUX_NAS.cle); await pg.click('#reglages-tester'); await pg.waitForFunction(() => !document.getElementById('reglages-connecte').hidden); await pg.click('#reglages-fermer'); };
  const n = (pg) => pg.evaluate(async () => (await (await import('./js/stockage.js')).toutesLesFiches()).filter((f) => !f.type).length);
  const nas = () => { const e = Object.values(FAUX_SYNC.registre().elements).filter((x) => x.supprime || !x.donnees.type); return { vivantes: e.filter((x) => !x.supprime).length, effacees: e.filter((x) => x.supprime).length }; };
  const calme = async (pg) => { await pause(1500); await attendre(() => pg.evaluate(() => { const v = document.getElementById('voyant-synchro'); return v.dataset.etat === 'ok' && document.getElementById('dlg-confirmer').hidden; }), 14000); await pause(500); };
  const supprimer4 = async (pg) => { for (let i = 0; i < 4; i++) { await pg.click('#btn-supprimer'); await pg.click('#corbeille-fiche'); await pg.click('#confirmer-oui'); await attendre(async () => (await n(pg)) === 3 - i); await pause(80); } };
  const journee = async (pg) => { await menu(pg, '#btn-nouvelle'); await pg.click('#dlg-choix [data-v="non"]'); await pg.click('#confirmer-oui'); await attendre(async () => (await n(pg)) === 0); await pause(100); };
  // Page de la même origine SANS l'appli : pour vieillir la file d'attente (appli fermée depuis 25 h)
  const vieillir25h = async (pg) => { await pg.goto(BASE + 'sw.js'); await pg.evaluate(() => { const e = JSON.parse(localStorage.getItem('fsv-synchro')); const h = 25 * 3600000; for (const k in e.supprimes) e.supprimes[k] -= h; if (e.journee) e.journee -= h; localStorage.setItem('fsv-synchro', JSON.stringify(e)); }); await fermer(pg); };
  // Fiches comme avant la v1.43 (appli fermée) : l'appli les complétera toute seule ; sansLog : comme avant la v1.34
  const vieillir = async (pg, sansLog = false) => {
    await pg.goto(BASE + 'sw.js');
    await pg.evaluate((sansLog) => new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => {
      const t = r.result.transaction('fiches', 'readwrite'), s = t.objectStore('fiches');
      s.getAll().onsuccess = (e) => { for (const f of e.target.result) { for (const k of ['equipage', 'fuelTOAffiche', 'etapeFuelAffiche', 'fuelLdgAffiche', ...(sansLog ? ['valeursLog'] : [])]) delete f[k]; s.put(f); } };
      t.oncomplete = () => { r.result.close(); ok(); }; }; }), sansLog);
    await fermer(pg);
  };
  // Mémoire de l'appareil lente (120 ms par ouverture de la base) : un calcul et un effacement se croisent
  const ralentir = (pg) => pg.context().addInitScript(() => { const o = IDBFactory.prototype.open; IDBFactory.prototype.open = function (...a) { const r = o.apply(this, a); return { set onsuccess(f) { r.onsuccess = (e) => setTimeout(() => f(e), 120); }, set onerror(f) { r.onerror = f; }, set onblocked(f) { r.onblocked = f; }, set onupgradeneeded(f) { r.onupgradeneeded = f; }, get result() { return r.result; }, get error() { return r.error; }, get transaction() { return r.transaction; } }; }; });
  const question = (pg, ms) => attendre(() => pg.isVisible('#dlg-confirmer'), ms);
  const nonEnvoyee = async (A, B, geste, nom) => { // effacées sans réseau ; B, à compléter, ouvert avant le retour de l'iPad
    await vieillir(B); await A.context().setOffline(true); await geste(A); await fermer(A); await A.context().setOffline(false);
    await ouvrir(B); await calme(B); verif(`${nom} : B a complété ses fiches`, Object.values(FAUX_SYNC.registre().elements).filter((e) => e.donnees && e.donnees.fuelTOAffiche && e.donnees.equipage).length, 4);
    await ouvrir(A); await calme(A); verif(`${nom} : A ouvert ensuite : l'effacement gagne [A, vivantes sur le NAS]`, [await n(A), nas().vivantes], [0, 0]);
    if (await question(B, 32000)) await B.click('#confirmer-oui'); verif(`${nom} : B, « Oui » : effacées aussi`, await attendre(async () => (await n(B)) === 0, 5000), true);
  };
  const ancien = async (A, B, rep) => { // effacées sans réseau, iPad rouvert 25 h après
    await A.context().setOffline(true); await supprimer4(A); await fermer(A); await A.context().setOffline(false);
    await A.goto(BASE + 'sw.js'); await A.evaluate(() => { const e = JSON.parse(localStorage.getItem('fsv-synchro')); for (const k in e.supprimes) { e.supprimes[k] -= 90000000; e.effaces[k] -= 90000000; } localStorage.setItem('fsv-synchro', JSON.stringify(e)); }); await fermer(A);
    for (const x of Object.values(FAUX_SYNC.registre().elements)) { x.maj -= 93600000; if (x.donnees) x.donnees.maj = x.maj; }
    await ouvrir(A); const q = await question(A, 9000); verif('Plus de 24 h : question, rien d’abandonné', [q, await A.textContent('#confirmer-titre'), nas().vivantes], [true, 'Effacer partout 4 fiches effacées ici ?', 4]);
    await A.click(`#confirmer-${rep}`); await calme(A); await ouvrir(A); await calme(A);
    verif(`… « ${rep} » : [A, vivantes sur le NAS]`, [await n(A), nas().vivantes], rep === 'oui' ? [0, 0] : [4, 4]);
  };
  const CAS = {
    supprimer: (A, B) => nonEnvoyee(A, B, supprimer4, 'Supprimer la fiche, pas encore envoyé'),
    journee: (A, B) => nonEnvoyee(A, B, journee, 'Nouvelle journée, pas encore envoyée'),
    oui: (A, B) => ancien(A, B, 'oui'),
    non: (A, B) => ancien(A, B, 'non'),
    async vieux(A, B) { // B garde des fiches d'avant la v1.34 (relues avant la synchro)
      await vieillir(B, true); await supprimer4(A); await attendre(() => nas().effacees >= 4); await ouvrir(B);
      const q = await question(B, 9000); if (q) await B.click('#confirmer-oui'); await calme(B); verif('Très vieil appareil : ne ressuscite rien [question, A, B, NAS]', [q, await n(A), await n(B), nas().vivantes], [true, 0, 0, 0]);
    },
    async calcul(A) { // iPad seul : Nouvelle journée pendant le calcul automatique, puis appli rouverte (mise à jour)
      await fermer(A); await vieillir(A); await ralentir(A);
      const file = []; await A.context().route('**/fiche-sync.php?action=synchro*', async (r) => { if (!file.ok) await new Promise((x) => file.push(x)); await r.continue(); });
      await ouvrir(A); await menu(A, '#btn-nouvelle'); await A.click('#dlg-choix [data-v="non"]');
      const p = A.evaluate(async () => { for (let i = 0; i < 4000; i++) { if (Object.keys(JSON.parse(localStorage.getItem('fsv-synchro')).attente).length) { document.getElementById('confirmer-oui').click(); return true; } await new Promise((r) => setTimeout(r, 2)); } return false; });
      file.ok = true; file.forEach((x) => x()); const pris = await p; await pause(3500); await fermer(A); await ouvrir(A); await pause(800);
      verif('iPad seul, effacé pendant le calcul, rouvert : [calcul en cours, écran, NAS]', [pris, await A.textContent('#indication'), nas().vivantes], [true, 'Aucune fiche', 0]);
    },
    async synchro(A) { // Nouvelle journée pendant qu'une synchro attend le NAS
      let tenir = false; await A.context().route('**/fiche-sync.php?action=synchro*', async (r) => { const rep = await r.fetch(); while (tenir) await pause(50); await r.fulfill({ response: rep }).catch(() => {}); });
      tenir = true; await A.click('#calque-zones [data-cle="fret"]'); await A.fill('#saisie-valeur', '250'); await A.click('#saisie-valider');
      const vues = FAUX_SYNC.requetes.length; await attendre(() => FAUX_SYNC.requetes.length > vues, 8000); await pause(300); await journee(A); tenir = false;
      let max = 0; for (let i = 0; i < 25; i++) { max = Math.max(max, await n(A)); await pause(60); } await calme(A);
      verif('Effacé pendant une synchro : [jamais remise, NAS]', [max, nas().vivantes], [0, 0]);
    },
    async jumelles(A) { // même fiche complétée seule par deux appareils à la même date : celle du NAS, sans message
      const R = FAUX_SYNC.registre(); const e = Object.values(R.elements).find((x) => x.donnees && x.donnees.dep === 'PPPP'); Object.assign(e, { rev: ++R.rev, donnees: { ...e.donnees, equipage: 'XYZ' } });
      await A.evaluate(() => window.dispatchEvent(new Event('focus')));
      const lire = () => A.evaluate(async () => (await (await import('./js/stockage.js')).toutesLesFiches()).find((f) => f.dep === 'PPPP' && !f.type).equipage);
      verif('Même date, contenu différent : version du NAS, sans message', [await attendre(async () => (await lire()) === 'XYZ'), await A.evaluate(() => /remplacée par/.test(document.getElementById('message').textContent))], [true, false]);
    },
  };
  for (const c of (process.argv[2] || Object.keys(CAS).join()).split(',')) {
    FAUX_SYNC.remettre();
    const A = await appareil(); await connecter(A); await A.setInputFiles('#choix-fichiers', pdfs);
    await attendre(async () => (await n(A)) === 4 && nas().vivantes === 4); await calme(A);
    let B = null; if (!['calcul', 'synchro', 'jumelles'].includes(c)) { B = await appareil(); await connecter(B); await attendre(async () => (await n(B)) === 4); await calme(B); await fermer(B); }
    await CAS[c](A, B); await A.context().close(); if (B) await B.context().close();
  }
  verif('Jamais le vrai NAS', vraiNas, 0);
  await nav.close(); srv.close();
  console.log(ko ? `\n${ko} KO` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
