// Test court de la v1.11 (F43) : barre grise du téléphone en portrait sur 2 lignes (360 et 412 px), chaque bouton
// ouvre sa fenêtre ; iPad portrait et paysage : barre identique à la v1.10 (positions des boutons comparées à la
// v1.10 servie depuis un autre dossier, passé en argument). Faux PDF seulement (2030, OACI inventés).
// Lancement : outils/nodew.sh tests/v111.test.cjs [dossier de la v1.10]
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
const UA_TEL = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1';
const UA_IPAD = 'Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1';
const TEL = (l, h) => ({ viewport: { width: l, height: h }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, userAgent: UA_TEL });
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

// Géométrie de la barre : boutons visibles (id, gauche, droite, haut, bas), largeur de la barre.
const barre = (pg) => pg.evaluate(() => {
  const n = document.getElementById('navigation');
  const R = n.getBoundingClientRect();
  const els = [...n.querySelectorAll(':scope > .version, :scope > .voyant-synchro, :scope > .bouton, :scope > label.bouton, :scope > .indication, :scope > .menu-conteneur')]
    .filter((e) => !e.hidden && e.offsetParent !== null);
  return { l: R.width, d: R.right, els: els.map((e) => { const r = e.getBoundingClientRect(); return { id: e.id || e.className, g: +r.left.toFixed(1), d: +r.right.toFixed(1), h: +r.top.toFixed(1), b: +r.bottom.toFixed(1) }; }) };
});

(async () => {
  const V110 = process.argv[2];
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const srv0 = V110 ? await demarrerServeur(V110) : null;
  const BASE0 = srv0 ? `http://127.0.0.1:${srv0.address().port}/` : null;
  const nav = await webkit.launch();
  const images = [];
  const ouvrir = async (base, opt, nom) => {
    const ctx = await nav.newContext({ ...opt, serviceWorkers: 'block' });
    await ctx.clock.install({ time: new Date('2030-03-11T07:00:00Z') });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => { ko++; console.log(`KO  erreur JavaScript (${nom}) :`, e.message); });
    pg.on('dialog', (d) => { ko++; console.log(`KO  fenêtre du navigateur (${nom})`); d.dismiss(); });
    await pg.goto(base);
    await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
    await pg.setInputFiles('#choix-fichiers', await docs());
    await pg.waitForFunction(() => document.querySelector('#indication').textContent === 'Étape 1 / 2', null, { timeout: 30000 });
    await pg.evaluate(() => { document.getElementById('message').hidden = true; });
    return { ctx, pg };
  };

  // ===== Téléphone portrait =====
  for (const [l, h] of [[360, 740], [412, 915]]) {
    const nom = `telephone-${l}`;
    const { ctx, pg } = await ouvrir(BASE, TEL(l, h), nom);
    const b = await barre(pg);
    // Lignes : éléments regroupés par centre vertical (à 12 px près).
    const cy = (e) => (e.h + e.b) / 2;
    const lignes = [];
    for (const e of b.els.slice().sort((a, c) => cy(a) - cy(c))) if (!lignes.length || cy(e) - lignes[lignes.length - 1] > 12) lignes.push(cy(e));
    const num = (e) => lignes.findIndex((y) => Math.abs(cy(e) - y) <= 12);
    verif(`${nom} : 2 lignes de boutons, jamais 3`, lignes.length, 2);
    const ligne = (i) => b.els.filter((e) => num(e) === i).sort((a, c) => a.g - c.g).map((e) => e.id);
    verif(`${nom} : ligne 1 = version, ‹ Étape ›, corbeille, ☰`, ligne(0), ['version', 'btn-prec', 'indication', 'btn-suiv', 'btn-supprimer', 'menu-conteneur']);
    verif(`${nom} : ligne 2 = Import., LOG, FDM, FLYOPS, FUEL, Carnet`, ligne(1), ['btn-importer', 'btn-log', 'btn-fdm', 'btn-flyops', 'btn-fuel', 'btn-carnet']);
    const menu = b.els.find((e) => e.id === 'menu-conteneur');
    verif(`${nom} : ☰ collé au bord droit (≤ 12 px)`, b.d - menu.d <= 12, true);
    verif(`${nom} : tout dans l’écran`, b.els.filter((e) => e.g < 0 || e.d > l + 0.5).map((e) => e.id), []);
    const l2 = b.els.filter((e) => num(e) === 1);
    verif(`${nom} : boutons de la ligne 2 assez grands (≥ 40 px de haut, ≥ 38 px de large)`, l2.every((e) => e.b - e.h >= 40 && e.d - e.g >= 38), true);
    verif(`${nom} : libellés entiers (pas coupés)`, await pg.evaluate(() => ['btn-importer', 'btn-log', 'btn-fdm', 'btn-flyops', 'btn-fuel', 'btn-carnet'].filter((id) => { const e = document.getElementById(id); return e.scrollWidth > e.clientWidth + 1; })), []);
    verif(`${nom} : mêmes couleurs (texte FDM, FLYOPS, FUEL)`, await pg.evaluate(() => ['btn-fdm', 'btn-flyops', 'btn-fuel'].map((id) => getComputedStyle(document.getElementById(id)).color)), ['rgb(0, 112, 122)', 'rgb(163, 33, 107)', 'rgb(122, 95, 0)']);
    await pg.evaluate(() => { document.getElementById('message').hidden = false; });
    await pg.locator('#navigation').screenshot({ path: path.join(SORTIES, `v111-barre-${nom}.png`) }); images.push(`v111-barre-${nom}.png`);
    await pg.screenshot({ path: path.join(SORTIES, `v111-ecran-${nom}.png`) }); images.push(`v111-ecran-${nom}.png`);

    if (l === 360) {
      // Chaque bouton ouvre sa fenêtre
      const ouvre = [];
      await pg.tap('#btn-suiv'); ouvre.push(['›', await pg.textContent('#indication')]);
      await pg.tap('#btn-prec'); ouvre.push(['‹', await pg.textContent('#indication')]);
      const [choix] = await Promise.all([pg.waitForEvent('filechooser'), pg.tap('#btn-importer')]);
      ouvre.push(['Import.', choix.isMultiple()]);
      for (const [id, lib] of [['#btn-log', 'LOG'], ['#btn-fdm', 'FDM'], ['#btn-flyops', 'FLYOPS']]) {
        await pg.tap(id);
        await pg.waitForSelector('#visionneuse:not([hidden])');
        ouvre.push([lib, (await pg.textContent('#visionneuse-titre')).split(' ')[0]]);
        await pg.tap('#vis-fermer');
        await pg.waitForSelector('#visionneuse', { state: 'hidden' });
      }
      await pg.tap('#btn-fuel');
      await pg.waitForSelector('#dlg-choix:not([hidden])');
      ouvre.push(['FUEL', await pg.textContent('#choix-titre')]);
      await pg.tap('#choix-boutons button[data-v="fermer"]');
      await pg.tap('#btn-carnet');
      await pg.waitForSelector('#dlg-carnet:not([hidden])');
      ouvre.push(['Carnet', await pg.isVisible('#dlg-carnet')]);
      await pg.tap('#carnet-fermer');
      await pg.tap('#btn-supprimer');
      await pg.waitForSelector('#dlg-corbeille:not([hidden])');
      ouvre.push(['corbeille', await pg.isVisible('#corbeille-saisie')]);
      await pg.tap('#corbeille-fermer');
      await pg.tap('#btn-menu');
      await pg.waitForSelector('#menu:not([hidden])');
      ouvre.push(['☰', await pg.isVisible('#btn-pdf')]);
      await pg.screenshot({ path: path.join(SORTIES, 'v111-menu-telephone-360.png') }); images.push('v111-menu-telephone-360.png');
      verif('Téléphone 360 : chaque bouton ouvre sa fenêtre', ouvre, [['›', 'Étape 2 / 2'], ['‹', 'Étape 1 / 2'], ['Import.', true], ['LOG', 'Log'], ['FDM', 'FDM'], ['FLYOPS', 'FLYOPS'], ['FUEL', 'FUEL'], ['Carnet', true], ['corbeille', true], ['☰', true]]);
      // État grisé inchangé : fiche du 11 sans FLYOPS pour QQQQ→RRRR ? (FLYOPS couvre la date : actif) ; FUEL : grisé sur la 2e
      await pg.tap('#btn-menu').catch(() => {});
      await pg.tap('#btn-suiv');
      verif('Téléphone 360 : état grisé (2e fiche : FUEL grisé, FDM et FLYOPS actifs)', await pg.evaluate(() => ['btn-fdm', 'btn-flyops', 'btn-fuel'].map((id) => document.getElementById(id).disabled)), [false, false, true]);
    }
    await ctx.close();
  }

  // ===== iPad portrait et paysage : identiques à la v1.10 =====
  for (const [nom, opt] of [['ipad-portrait', IPAD(810, 1080)], ['ipad-paysage', IPAD(1080, 810)]]) {
    const a = await ouvrir(BASE, opt, nom);
    const b = await barre(a.pg);
    await a.pg.evaluate(() => { document.getElementById('message').hidden = false; });
    await a.pg.locator('#navigation').screenshot({ path: path.join(SORTIES, `v111-barre-${nom}.png`) }); images.push(`v111-barre-${nom}.png`);
    await a.ctx.close();
    if (!BASE0) { console.log(`(pas de v1.10 fournie : comparaison ${nom} sautée)`); continue; }
    const z = await ouvrir(BASE0, opt, `${nom} v1.10`);
    const b0 = await barre(z.pg);
    await z.ctx.close();
    // « v1.10 » et « v1.11 » ont la même largeur d'écriture à 0,5 px près : positions comparées au pixel.
    const diff = b.els.map((e, i) => { const o = b0.els[i]; return o && o.id === e.id && ['g', 'd', 'h', 'b'].every((k) => Math.abs(o[k] - e[k]) <= 1) ? null : e.id; }).filter(Boolean);
    verif(`${nom} : barre identique à la v1.10 (mêmes boutons, mêmes positions)`, [b.els.length === b0.els.length, diff], [true, []]);
  }

  await nav.close();
  srv.close(); if (srv0) srv0.close();
  console.log('\nCaptures :');
  for (const i of images) console.log(' ', path.join(SORTIES, i));
  console.log(ko ? `\n${ko} échec(s)` : '\nTous les tests de la v1.11 sont OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
