// Test ciblé et COURT de la v1.39 : F138 (logs ForeFlight : ancien format anglais, nouveau anglais, nouveau français :
// libellés du tableau FUEL traduits ou coupés sur 2 lignes, tableau des niveaux AVANT les points, 3e ligne « balise »,
// ETA « 11:25 CET / 1025Z », Holding / Discretionary, nombres collés, 2 dégagements, réimport anglais → français, FDM,
// synchro simulée) et de la v1.40 : F139 (un seul dégagement : USED de son tableau ALTERNATE, pas le tableau FUEL). PDF, routes, balises, dates et valeurs FICTIFS. Faux NAS seulement.
// Lancement : outils/nodew.sh tests/v139.test.cjs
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

const ANCIEN = { format: 'ancien', dep: 'PPPP', arr: 'QQQQ', etd: '0600', etaZ: '0715', fl: 210, nm: 426, ete: '1h15m', etape: 1499, deg: 372, min: 2496, total: 2496, att: 897, alts: [{ code: 'RRRR', dist: 77, used: 372 }] };
const EN = { format: 'en', dep: 'QQQQ', arr: 'RRRR', etd: '0900', etaZ: '1025', fl: 240, nm: 438, ete: '1h25m', etape: 1485, deg: 500, min: 2809, total: 2809, att: 1224, alts: [{ code: 'SSSS', dist: 73, used: 346 }], holding: true, colles: true };
const EN_FR = { ...EN, format: 'fr', etape: 1519, deg: 357, min: 2502, total: 5000, att: 3381, alts: [{ code: 'SSSS', dist: 73, used: 357 }], holding: false, colles: false };
const FR2 = { format: 'fr', dep: 'RRRR', arr: 'PPPP', etd: '1345', etaZ: '1446', fl: 250, nm: 327, ete: '1h01m', etape: 1005, deg: 370, min: 1975, total: 1975, att: 870, alts: [{ code: 'QQQQ', dist: 41, used: 205 }, { code: 'SSSS', dist: 77, used: 370 }] };
const CLES = ['date', 'dep', 'arr', 'indicatif', 'fl', 'nm', 'etd', 'conso', 'fuelTO', 'fuelLdg', 'miniKg', 'altCode', 'altDist', 'altFuel', 'altHautCode', 'altHautDist', 'altHautFuel'];
const ATT_ANCIEN = ['11/03/2030', 'PPPP', 'QQQQ', '7M', '210', '426', '0600', '1499', '2396', '897', '2496', 'RRRR', '77', '372', '', '', ''];
const ATT_EN = ['11/03/2030', 'QQQQ', 'RRRR', '7M', '240', '438', '0900', '1485', '2709', '1224', '2809', 'SSSS', '73', '346', '', '', ''];
const ATT_EN_FR = ['11/03/2030', 'QQQQ', 'RRRR', '7M', '240', '438', '0900', '1519', '4900', '3381', '2502', 'SSSS', '73', '357', '', '', ''];
const ATT_FR2 = ['11/03/2030', 'RRRR', 'PPPP', '7M', '250', '327', '1345', '1005', '1875', '870', '1975', 'SSSS', '77', '370', 'QQQQ', '41', '205'];

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch();
  FAUX_SYNC.remettre();
  const ctx = await nav.newContext({ viewport: { width: 1180, height: 820 }, serviceWorkers: 'block' });
  let vraiNas = 0;
  await ctx.route('https://grisonb.synology.me/**', (r) => { vraiNas++; r.abort(); });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { ko++; console.log('KO  erreur JS :', e.message); });
  await pg.goto(BASE); await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  verif('Version affichée', await pg.textContent('#version'), `v${/VERSION = '([^']+)'/.exec(require('node:fs').readFileSync(require('node:path').join(__dirname, '../js/version.js'), 'utf8'))[1]}`);
  // Connexion au faux NAS
  await pg.click('#btn-menu'); await pg.click('#btn-reglages'); await pg.fill('#reglage-cle', FAUX_NAS.cle); await pg.click('#reglages-tester');
  await pg.waitForFunction(() => !document.getElementById('reglages-connecte').hidden, null, { timeout: 20000 });
  await pg.click('#reglages-fermer');

  const fiches = () => pg.evaluate(async () => {
    const b = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
    const t = await new Promise((ok) => { const q = b.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); }); b.close();
    return t.filter((x) => !x.type);
  });
  const valeurs = async (dep) => { const f = (await fiches()).find((x) => x.dep === dep); return CLES.map((k) => (f ? f[k] ?? '' : '?')); };
  await pg.setInputFiles('#choix-fichiers', [await fauxLog('ancien.pdf', ANCIEN), await fauxLog('anglais.pdf', EN), await fauxLog('francais.pdf', FR2)]);
  await pg.waitForFunction(() => /\/ 3$/.test(document.getElementById('indication').textContent), null, { timeout: 30000 });
  await pg.waitForTimeout(500);
  verif('F138 : aucun champ à taper', /Champs à taper/.test(await pg.textContent('#message')), false);
  verif('Ancien format anglais : inchangé', await valeurs('PPPP'), ATT_ANCIEN);
  verif('F138 : nouveau format anglais (Holding, libellés coupés, nombres collés)', await valeurs('QQQQ'), ATT_EN);
  verif('F138 : nouveau format français, 2 dégagements', await valeurs('RRRR'), ATT_FR2);

  // Réimport du même vol : anglais → français (F16)
  await pg.setInputFiles('#choix-fichiers', await fauxLog('francais-maj.pdf', EN_FR));
  await pg.waitForSelector('#dlg-choix:not([hidden])', { timeout: 20000 });
  verif('F138 : réimport : changements listés', await pg.$$eval('#dlg-choix li', (l) => l.map((x) => x.textContent)),
    ['Carburant dégagement 346 → 357', 'Délestage 1485 → 1519', 'Carburant à l’atterrissage 1224 → 3381', 'Carburant au décollage 2709 → 4900', 'Mini décollage 2809 → 2502']);
  await pg.click('#dlg-choix button:has-text("Mettre à jour")'); await pg.waitForTimeout(1000);
  verif('F138 : fiche mise à jour, pas de doublon', [await valeurs('QQQQ'), (await fiches()).length], [ATT_EN_FR, 3]);

  // FDM du même jour : son indicatif gagne toujours
  const fdm = await fabriquerFdm(PDFLib, { numero: '00911/2030', date: '11/03/2030', etapes: [{ dep: 'PPPP', arr: 'QQQQ', pil: 'KLM', obs: 'MILAN 9Q', depart: '06:00', arrivee: '07:15' }] });
  await pg.setInputFiles('#choix-fichiers', { name: 'fdm.pdf', mimeType: 'application/pdf', buffer: Buffer.from(fdm) });
  await pg.waitForTimeout(2000);
  verif('FDM : MILAN 9Q sur l’étape', (await valeurs('PPPP'))[3], '9Q');

  // Synchro simulée
  const surNas = () => Object.values(FAUX_SYNC.registre().elements).some((e) => !e.supprime && e.donnees && e.donnees.dep === 'QQQQ' && e.donnees.fuelTO === '4900');
  for (let k = 0; k < 30 && !surNas(); k++) await pg.waitForTimeout(500);
  verif('Synchro simulée : fiche à jour sur le faux NAS', surNas(), true);
  verif('Jamais le vrai NAS', vraiNas, 0);
  await nav.close(); srv.close();
  console.log(ko ? `\n${ko} KO` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
