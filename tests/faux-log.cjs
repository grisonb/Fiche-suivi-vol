// Faux logs ForeFlight (ancien format anglais, nouveau anglais, nouveau français) : tableau FUEL, points, dégagements.
// Tout est FICTIF. Utilisé par v139 et v144.
const PDFLib = require('pdf-lib');

const LIB = {
  ancien: { taxi: 'Taxi', etape: 'Destination', route: ['Contingency, 5 %'], deg: 'Alternate Fuel', finale: 'Final Reserve', supp: 'Additional', min: 'Min required', extra: 'Extra', total: 'Total', att: 'Landing' },
  en: { taxi: 'Taxi', etape: 'Destination', route: ['Contingency, 5', '%'], deg: 'Alternate Fuel', finale: 'Final Reserve', supp: 'Additional', min: 'Min required', extra: 'Extra', total: 'Total', att: 'Landing' },
  fr: { taxi: 'Roulage', etape: 'Etape', route: ['Réserve Route,', '5 %'], deg: 'Dégagement', finale: 'Réserve Finale', supp: 'Réserve Supp.', min: 'Min Bloc', extra: 'Extra Fuel', total: 'Total', att: 'Atterrissage' },
};
// v : { date ('Mar 11, 2030'), entete ('MILAN00 as MILAN7M'), format, dep, arr, etd, etaZ, fl, nm, ete, etape, deg, min, total, att, alts: [{ code, dist, used }], holding, colles }
async function fauxLog(nom, v) {
  const L = LIB[v.format], neuf = v.format !== 'ancien';
  const d = await PDFLib.PDFDocument.create();
  const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  let p = d.addPage([612, 792]);
  const t = (s, x, y) => p.drawText(String(s), { x, y, size: 8, font: f });
  t(`${v.dep} — ${v.arr} (${v.date || 'Mar 11, 2030'}) in ${v.entete || 'MILAN00 as MILAN7M'} (DH8D - DHC-8-400) IFR`, 26, 758);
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

module.exports = { fauxLog };
