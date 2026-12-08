// Test court de la v1.12 (F44) : touche / geste retour (history.back, comme la touche ◀ d'Android ou la flèche
// Précédent du PC) : chaque fenêtre se ferme, l'appli reste ouverte, la fiche ne change pas ; fenêtres empilées =
// autant de retours ; après « Fermer », aucun appui perdu ; sans fenêtre, le retour quitte la page comme d'habitude.
// iPad : lancement sans erreur, barre identique à la v1.11 (dossier de la v1.11 en argument). Faux PDF seulement.
// Lancement : outils/nodew.sh tests/v112.test.cjs [dossier de la v1.11]
const fs = require('node:fs');
const path = require('node:path');
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, RACINE } = require('./commun.cjs');
const { fabriquerFdm } = require('./fausse-fdm.cjs');
const { fabriquerFlyops, fabriquerFuel } = require('./faux-docs.cjs');

const SORTIES = path.join(RACINE, 'tests', 'sorties');
fs.mkdirSync(SORTIES, { recursive: true });
let ko = 0;
const verif = (nom, obtenu, attendu) => {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (!ok) ko++;
  console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`);
};
const UA_ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
const UA_IPAD = 'Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1';
const TEL = { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.6, hasTouch: true, isMobile: true, userAgent: UA_ANDROID };
const IPAD = (l, h) => ({ viewport: { width: l, height: h }, deviceScaleFactor: 2, hasTouch: true, userAgent: UA_IPAD });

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
const docs = async () => [
  await fauxLog('PPPP', 'QQQQ', '0830', '0915'), await fauxLog('QQQQ', 'RRRR', '1000', '1100'),
  fichier('FDM fictive.pdf', await fabriquerFdm(PDFLib, { numero: '00911/2030', date: '11/03/2030', etapes: [{ dep: 'PPPP', arr: 'QQQQ', pil: 'KLM', obs: 'MILAN 9Q', depart: '08:30', arrivee: '09:15' }] })),
  fichier('FLYOPS fictif.pdf', await fabriquerFlyops(PDFLib, { book: 'Z.30.03.999.0', version: 1, vols: [{ date: '11-03-30', dep: 'PPPP', etd: '08:30', eta: '09:15', arr: 'QQQQ' }] })),
  fichier('FUEL fictif.pdf', await fabriquerFuel(PDFLib, { oaci: 'PPPP', eta: 'March 10, 2030 1630', etd: 'March 11, 2030 0830' })),
];
const barre = (pg) => pg.evaluate(() => [...document.querySelectorAll('#navigation > *')].filter((e) => !e.hidden && e.offsetParent !== null)
  .map((e) => { const r = e.getBoundingClientRect(); return [e.id || e.className, Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; }));

(async () => {
  const V111 = process.argv[2];
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch();
  const ouvrir = async (base, opt, nom) => {
    const ctx = await nav.newContext({ ...opt, serviceWorkers: 'block' });
    await ctx.clock.install({ time: new Date('2030-03-11T07:00:00Z') });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => { ko++; console.log(`KO  erreur JavaScript (${nom}) :`, e.message); });
    pg.on('dialog', (d) => { ko++; console.log(`KO  fenêtre du navigateur (${nom})`); d.dismiss(); });
    await pg.goto(base + 'tests/rendu.html'); // page d'avant : le retour « habituel » y ramène
    await pg.goto(base);
    await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
    await pg.setInputFiles('#choix-fichiers', await docs());
    await pg.waitForFunction(() => document.querySelector('#indication').textContent === 'Étape 1 / 2', null, { timeout: 30000 });
    await pg.waitForTimeout(300);
    return { ctx, pg };
  };

  // ===== Téléphone Android =====
  const { ctx, pg } = await ouvrir(BASE, TEL, 'téléphone');
  const fiche = () => pg.evaluate(() => [document.querySelector('#indication').textContent, [...document.querySelectorAll('#calque-textes text')].map((t) => t.textContent).join('|')]);
  const ouvertes = () => pg.evaluate(() => ['menu', 'visionneuse', 'dlg-saisie', 'fuel-split-modal', 'dlg-carnet', 'dlg-reglages', 'dlg-corbeille', 'dlg-pdf', 'dlg-confirmer', 'dlg-choix'].filter((id) => !document.getElementById(id).hidden));
  const retour = async () => { await pg.evaluate(() => history.back()); await pg.waitForTimeout(350); };
  const surApp = () => pg.evaluate(() => location.pathname.endsWith('/') && document.body.dataset.pret === '1');
  const avant = await fiche();
  const essais = [
    ['menu ☰', async () => { await pg.tap('#btn-menu'); }],
    ['visionneuse LOG', async () => { await pg.tap('#btn-log'); await pg.waitForSelector('#visionneuse-defile[data-pret="1"]'); }],
    ['visionneuse FDM', async () => { await pg.tap('#btn-fdm'); await pg.waitForSelector('#visionneuse:not([hidden])'); }],
    ['visionneuse FLYOPS', async () => { await pg.tap('#btn-flyops'); await pg.waitForSelector('#visionneuse:not([hidden])'); }],
    ['choix FUEL', async () => { await pg.tap('#btn-fuel'); await pg.waitForSelector('#dlg-choix:not([hidden])'); }],
    ['visionneuse FUEL (après le choix)', async () => { await pg.tap('#btn-fuel'); await pg.tap('#choix-boutons button[data-v="depart"]'); await pg.waitForSelector('#visionneuse:not([hidden])'); }],
    ['Carnet de vol', async () => { await pg.tap('#btn-menu'); await pg.tap('#btn-carnet'); await pg.waitForSelector('#dlg-carnet:not([hidden])'); }],
    ['corbeille', async () => { await pg.tap('#btn-supprimer'); await pg.waitForSelector('#dlg-corbeille:not([hidden])'); }],
    ['confirmation de la corbeille', async () => { await pg.tap('#btn-supprimer'); await pg.tap('#corbeille-saisie'); await pg.waitForSelector('#dlg-confirmer:not([hidden])'); }],
    ['saisie (PAX)', async () => { await pg.$eval('#calque-zones rect[data-cle="pax"]', (r) => r.scrollIntoView({ block: 'center' })); await pg.tap('#calque-zones rect[data-cle="pax"]'); await pg.waitForSelector('#dlg-saisie:not([hidden])'); }],
    ['saisie carburant G/D/Total', async () => { await pg.$eval('#calque-zones rect[data-cle="fuelDep"]', (r) => r.scrollIntoView({ block: 'center' })); await pg.tap('#calque-zones rect[data-cle="fuelDep"]'); await pg.waitForSelector('#fuel-split-modal:not([hidden])'); }],
    ['réglages', async () => { await pg.tap('#btn-menu'); await pg.tap('#btn-reglages'); await pg.waitForSelector('#dlg-reglages:not([hidden])'); }],
    ['PDF à imprimer', async () => { await pg.tap('#btn-menu'); await pg.tap('#btn-pdf'); await pg.waitForSelector('#dlg-pdf:not([hidden])', { timeout: 30000 }); }],
  ];
  const resultats = [];
  for (const [nom, ouvre] of essais) {
    await ouvre();
    await pg.waitForTimeout(150);
    const o = await ouvertes();
    await retour();
    resultats.push([nom, o.length === 1, (await ouvertes()).length, await surApp()]);
  }
  verif('Chaque fenêtre : ouverte puis retour → fermée, appli toujours là', resultats.filter((r) => !(r[1] && r[2] === 0 && r[3])), []);
  verif('Fiche inchangée après tous ces retours', await fiche(), avant);
  // Deux fenêtres empilées : visionneuse LOG + confirmation « Actualiser la fiche avec le log ? »
  await pg.tap('#btn-log'); await pg.waitForSelector('#visionneuse:not([hidden])');
  await pg.tap('#vis-actualiser'); await pg.waitForSelector('#dlg-confirmer:not([hidden])');
  const e0 = await ouvertes();
  await retour(); const e1 = await ouvertes();
  await retour(); const e2 = await ouvertes();
  verif('Deux fenêtres empilées → deux retours', [e0, e1, e2, await surApp()], [['visionneuse', 'dlg-confirmer'], ['visionneuse'], [], true]);
  verif('Fiche inchangée (actualisation refusée par le retour)', await fiche(), avant);
  // Fermer avec le bouton, puis retour : rien de perdu (le retour fait son effet habituel : page d'avant)
  await pg.tap('#btn-fdm'); await pg.waitForSelector('#visionneuse:not([hidden])');
  await pg.tap('#vis-fermer'); await pg.waitForSelector('#visionneuse', { state: 'hidden' });
  await pg.waitForTimeout(300);
  verif('« Fermer » : plus d’entrée « garde » dans l’historique', await pg.evaluate(() => [document.documentElement.dataset.retourGarde, history.state]), ['0', null]);
  await retour();
  verif('Retour sans fenêtre ouverte : effet habituel (page d’avant), aucun appui perdu', pg.url().endsWith('/tests/rendu.html'), true);
  await ctx.close();

  // ===== iPad : lancement sans erreur, barre identique à la v1.11 =====
  const srv0 = V111 ? await demarrerServeur(V111) : null;
  for (const [nom, opt] of [['iPad portrait', IPAD(810, 1080)], ['iPad paysage', IPAD(1080, 810)], ['téléphone 360', { ...TEL, viewport: { width: 360, height: 740 } }]]) {
    const a = await ouvrir(BASE, opt, nom);
    const b = await barre(a.pg);
    verif(`${nom} : pas d’entrée d’historique ajoutée sans fenêtre`, await a.pg.evaluate(() => [document.documentElement.dataset.retourGarde, history.state]), ['0', null]);
    await a.ctx.close();
    if (!srv0) continue;
    const z = await ouvrir(`http://127.0.0.1:${srv0.address().port}/`, opt, `${nom} v1.11`);
    const b0 = await barre(z.pg);
    await z.ctx.close();
    const norm = (x) => x.map((e) => (e[0] === 'version' ? [e[0], e[1], e[2]] : e)); // « v1.11 » / « v1.12 » : largeur du texte
    // Le numéro « v1.12 » est 1 px plus large que « v1.11 » : ce qui suit peut glisser d'1 px ; tailles exactes.
    const pareil = (e, o) => o && e[0] === o[0] && Math.abs(e[1] - o[1]) <= 1 && e[2] === o[2] && (e[0] === 'version' || (e[3] === o[3] && e[4] === o[4]));
    const ecarts = norm(b).map((e, i) => (pareil(e, norm(b0)[i]) ? null : [e, norm(b0)[i]])).filter(Boolean).concat(b.length === b0.length ? [] : ['nombre']);
    verif(`${nom} : barre identique à la v1.11`, ecarts, []);
  }
  await nav.close();
  srv.close(); if (srv0) srv0.close();
  console.log(ko ? `\n${ko} échec(s)` : '\nTous les tests de la v1.12 sont OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
