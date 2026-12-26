// Test ciblé et COURT de la v1.39 : F138 (logs ForeFlight : ancien format anglais, nouveau anglais, nouveau français :
// libellés du tableau FUEL traduits ou coupés sur 2 lignes, tableau des niveaux AVANT les points, 3e ligne « balise »,
// ETA « 11:25 CET / 1025Z », Holding / Discretionary, nombres collés, 2 dégagements, réimport anglais → français, FDM,
// synchro simulée) et de la v1.40 : F139 (un seul dégagement : USED de son tableau ALTERNATE, pas le tableau FUEL). PDF, routes, balises, dates et valeurs FICTIFS. Faux NAS seulement.
// Lancement : outils/nodew.sh tests/v139.test.cjs
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, FAUX_NAS, FAUX_SYNC } = require('./commun.cjs');
const { fabriquerFdm } = require('./fausse-fdm.cjs');

let ko = 0;
const verif = (nom, obtenu, attendu) => {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (!ok) ko++;
  console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`);
};

const LIB = {
  ancien: { taxi: 'Taxi', etape: 'Destination', route: ['Contingency, 5 %'], deg: 'Alternate Fuel', finale: 'Final Reserve', supp: 'Additional', min: 'Min required', extra: 'Extra', total: 'Total', att: 'Landing' },
  en: { taxi: 'Taxi', etape: 'Destination', route: ['Contingency, 5', '%'], deg: 'Alternate Fuel', finale: 'Final Reserve', supp: 'Additional', min: 'Min required', extra: 'Extra', total: 'Total', att: 'Landing' },
  fr: { taxi: 'Roulage', etape: 'Etape', route: ['Réserve Route,', '5 %'], deg: 'Dégagement', finale: 'Réserve Finale', supp: 'Réserve Supp.', min: 'Min Bloc', extra: 'Extra Fuel', total: 'Total', att: 'Atterrissage' },
};
// v : { format, dep, arr, etd, etaZ, fl, nm, ete, etape, deg, min, total, att, alts: [{ code, dist, used }], holding, colles }
async function fauxLog(nom, v) {
  const L = LIB[v.format], neuf = v.format !== 'ancien';
  const d = await PDFLib.PDFDocument.create();
  const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  let p = d.addPage([612, 792]);
  const t = (s, x, y) => p.drawText(String(s), { x, y, size: 8, font: f });
  t(`${v.dep} — ${v.arr} (Mar 11, 2030) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 26, 758);
  if (neuf) { t('Winds', 511, 746); t('Historical', 542, 746); }
  [['ETE', 26, v.ete], ['Distance', 71, `${v.nm}NM`], ['Avg Wind', 130, '13kt head'], ['ETD', 255, `10:00 CET / ${v.etd}Z`], ['ETA', 369, `11:25 CET / ${v.etaZ}Z`], ['Avg TAS', 481, '320kt'], ['Altitude', 539, `FL${v.fl}`]]
    .forEach(([l, x, s]) => { t(l, x, 724); t(s, x, 712); });
  t('Route', 26, 689); t(neuf ? 'ESSAI DCT FICTI DCT TOTAL' : 'ESSAI/N0369F190 A6 FICTI/N0368F210', 26, 677);
  const xk = neuf ? 113 : 145, xt = neuf ? 137 : 175, xw = neuf ? 218 : 265;
  t('FUEL', 26, 640); t('(KG)', xk, 640); t('TIME', xt, 640); t('WEIGHTS (KG)', xw, 640); t('LIMITS', 368, 640); t('INFO', 410, 640);
  let y = 622;
  const poids = [['BOW', 17000], ['Payload', 1234], ['ZFW', 18234], ['TOW', 20451], ['ELW', 18966]];
  const ligne = (libs, kg, tps) => {
    t(libs[0], 26, y);
    if (v.colles && kg) t(`${kg} ${tps}`, xk - 5, y); else { t(kg, xk, y); t(tps, xt, y); }
    const w = poids.shift(); if (w) { t(w[0], xw, y); t(w[1], 311, y); t(26308, 367, y); }
    if (libs[1]) { y -= 12; t(libs[1], 26, y); }
    y -= 19;
  };
  const loin = v.alts[v.alts.length - 1].code;
  ligne([L.taxi], 100, ''); ligne([L.etape], v.etape, '1:25'); ligne(L.route, 74, '0:06');
  ligne(neuf ? [L.deg, loin] : [`${L.deg} ${loin}`], v.deg, '0:27');
  ligne(v.format === 'fr' ? [L.finale, 'Min: 450 kg'] : [L.finale], 450, '0:37');
  if (v.holding) ligne(['Holding / 1900ft'], 200, '0:14');
  ligne([L.supp], 0, '-'); ligne([L.min], v.min, '2:51'); ligne([L.extra], 0, '-');
  if (v.holding) ligne(['Discretionary'], 0, '-');
  ligne([L.total], v.total, '2:51'); ligne([L.att], v.att, '1:07');
  const niveaux = () => {
    t('MAX CRUISE RATING (PLAN)', 195, y); t('LONG RANGE CRUISE', 345, y); t('INTERMEDIATE CRUISE', 477, y); y -= 11;
    [['ALTITUDE', 26], ['AVG WIND', 132], ['TIME', 184], ['FUEL', 297], ['TIME', 325], ['FUEL', 432]].forEach(([s, x]) => t(s, x, y)); y -= 17;
    for (const n of [170, 190]) { t(`FL ${n} (ISA: -3°C)`, 26, y); t('H10', 144, y); t('1h21m (-0:04)', 185, y); t('1761 kg', 283, y); t('1376 kg', 418, y); y -= 17; }
  };
  const entetes = () => {
    [['AWY', 161], ['WIND', 203], ['DIST', 291], ['FUEL KG', 342], ['TIMES', 441]].forEach(([s, x]) => t(s, x, y)); y -= 10;
    [['WAYPOINT', 26], ['ALT', 163], ['LEG', 292], ['REM', 320], ['USED', 349], ['FLOW', 379], ['LEG', 412], ['ETE', 441], ['ETA', 474]].forEach(([s, x]) => t(s, x, y)); y -= 10;
    [['COORDINATES', 26], ['MSA', 162], ['REM', 291], ['ACTL', 349], ['ATA', 474]].forEach(([s, x]) => t(s, x, y)); y -= 18;
  };
  const point = (code, rem, used, reste, balise) => {
    t(code, 26, y); t('DCT', 161, y); t('T2', 208, y); t(194, 267, y); t(9, 298, y); t(rem, 318, y); t(used, 352, y); t(1598, 380, y); t('0:03', 411, y); y -= 12;
    t('N4500.0/E00400.0', 26, y); t('FL103', 157, y); t(194, 267, y); t(reste, 292, y); t('0:20', 411, y); y -= 12;
    if (balise) { t(balise[0], 26, y); t(balise[1], 118, y); } t(3500, 160, y); y -= 18;
  };
  if (neuf) niveaux();
  y -= 10; entetes();
  p = d.addPage([612, 792]); y = 760;
  point(v.dep, v.total - 100, 100, v.nm); point('ESSAI', 1500, 181, 200, neuf && ['BALISE FICTIVE', '109.55']); point(v.arr, v.att, v.etape + 100, '-');
  v.alts.forEach((a, k) => {
    t(`ALTERNATE #${k + 1} ${a.code} / ROUTE: DCT`, 26, y); y -= 10; t('CRUISE PROFILE: LONG RANGE CRUISE @ FL130', 26, y); y -= 18;
    point(v.arr, v.att, '-', a.dist); point('APPCH', 900, 177, 43, neuf && ['AUTRE BALISE', '113.65']); point(a.code, 800, a.used, '-');
  });
  if (!neuf) niveaux();
  p = d.addPage([612, 792]);
  t('AIRPORT', 84, 700); t('ETA', 181, 700); t('ELEV', 460, 700);
  t('DEST', 26, 680); t(v.arr, 90, 680); t(neuf ? `11:25 CET / ${v.etaZ}Z` : `${v.etaZ}Z`, 148, 680); t(465, 463, 680);
  t('ICAO FPL', 26, 600); t('(FPL-MILAN7M-IG', 26, 588);
  return { name: nom, mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) };
}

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
  verif('Version affichée', await pg.textContent('#version'), 'v1.40');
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
