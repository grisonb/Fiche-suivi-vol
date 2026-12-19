// Test ciblé de la v1.13 : F45/F46 (Import. PDF et Carnet de vol seulement dans le menu ☰), F47 (menu en liste),
// F48 (Order : date américaine de l'en-tête jamais lue), F49 (GENDEC), F50 (DIVERS), F51 (CREW), barre (maquette v3),
// touche retour sur les nouvelles fenêtres, synchro vers un 2e appareil (une GENDEC, un DIVERS), non-régression rapide.
// Faux NAS local seulement (tests/commun.cjs) : jamais le vrai. Tous les PDF sont FICTIFS (2030, OACI inventés, noms,
// passeports et dates de naissance inventés).
// Lancement : outils/nodew.sh tests/v113.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, RACINE, FAUX_NAS, FAUX_SYNC } = require('./commun.cjs');
const { fabriquerFdm } = require('./fausse-fdm.cjs');
const { fabriquerFlyops, fabriquerFuel } = require('./faux-docs.cjs');
const { fabriquerGendec, fabriquerCrew } = require('./faux-vol.cjs');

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
const UA_ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
const IPAD = (l, h) => ({ viewport: { width: l, height: h }, deviceScaleFactor: 2, hasTouch: true, userAgent: UA_IPAD });
const TEL = (l, h) => ({ viewport: { width: l, height: h }, deviceScaleFactor: 2.6, hasTouch: true, isMobile: true, userAgent: UA_ANDROID });

// ---------- Faux fichiers ----------
const fichier = (name, octets, mimeType = 'application/pdf') => ({ name, mimeType, buffer: Buffer.from(octets) });
async function fauxLog({ dep, arr, date, etd, eta }) {
  const d = await PDFLib.PDFDocument.create();
  const p = d.addPage([612, 792]);
  const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const t = (s, x, y) => p.drawText(s, { x, y, size: 9, font: f });
  t(`${dep} — ${arr} (${date}) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
  t('ETE', 18, 724); t('0h50m', 18, 712); t('Distance', 65, 724); t('260NM', 65, 712);
  t('ETD', 246, 724); t(`${etd}Z`, 246, 712); t('ETA', 300, 724); t(`${eta}Z`, 300, 712);
  t('Altitude', 544, 724); t('FL170', 544, 712);
  return fichier(`log-fictif-${dep}-${arr}-${etd}.pdf`, await d.save());
}
async function pdfQuelconque(texte) {
  const d = await PDFLib.PDFDocument.create();
  d.addPage([595, 842]).drawText(texte, { x: 50, y: 700, size: 14, font: await d.embedFont(PDFLib.StandardFonts.Helvetica) });
  return d.save();
}
const LOGS = {
  a: { dep: 'TTTT', arr: 'PPPP', date: 'Mar 10, 2030', etd: '1500', eta: '1630' },
  b: { dep: 'PPPP', arr: 'QQQQ', date: 'Mar 11, 2030', etd: '0830', eta: '0915' },
  c: { dep: 'QQQQ', arr: 'RRRR', date: 'Mar 11, 2030', etd: '1000', eta: '1100' },
  x: { dep: 'PPPP', arr: 'QQQQ', date: 'Mar 11, 2030', etd: '1400', eta: '1445' },
  g: { dep: 'PPPP', arr: 'TTTT', date: 'Mar 12, 2030', etd: '0900', eta: '1030' },
};
const P = (date, dep, arr, villeDep) => ({ date, dep, arr, villeDep });

// ---------- Aides page ----------
const base = (pg) => pg.evaluate(() => new Promise((ok) => {
  const r = indexedDB.open('fiche-suivi-vol');
  r.onsuccess = () => {
    const db = r.result; const tx = db.transaction(['fiches', 'logs']);
    const qf = tx.objectStore('fiches').getAll(); const ql = tx.objectStore('logs').getAll();
    tx.oncomplete = () => { ok({ tout: qf.result, logs: ql.result.map((l) => ({ cle: l.cle || l.id, nom: l.nom })) }); db.close(); };
  };
}));
async function attendre(pg) {
  await pg.waitForFunction(() => {
    const m = document.getElementById('message');
    const q = !document.getElementById('dlg-confirmer').hidden || !document.getElementById('dlg-choix').hidden;
    return q || (m && !/^Lecture de/.test(m.textContent));
  }, null, { timeout: 30000 });
  await pg.waitForTimeout(150);
}
async function importer(pg, fichiers) {
  await pg.evaluate(() => { document.getElementById('message').textContent = 'Lecture de …'; });
  await pg.setInputFiles('#choix-fichiers', fichiers);
  await attendre(pg);
}
const msg = (pg) => pg.textContent('#message');
async function menu(pg, id) {
  if (await pg.isHidden('#menu')) await pg.tap('#btn-menu');
  await pg.waitForSelector('#menu:not([hidden])');
  await pg.tap(id);
}
async function aller(pg, n) {
  await pg.evaluate((n) => {
    const p = document.getElementById('btn-prec'), s = document.getElementById('btn-suiv');
    while (!p.disabled) p.click();
    for (let i = 1; i < n; i++) s.click();
  }, n);
  await pg.waitForTimeout(80);
}
const desactives = (pg) => pg.evaluate(() => Object.fromEntries(['log', 'fdm', 'crew', 'flyops', 'fuel', 'gendec', 'divers'].map((k) => [k, document.getElementById(`btn-${k}`).disabled])));
async function saisir(pg, cle, valeur) {
  await pg.$eval(`#calque-zones rect[data-cle="${cle}"]`, (r) => r.scrollIntoView({ block: 'center' }));
  await pg.tap(`#calque-zones rect[data-cle="${cle}"]`);
  await pg.waitForSelector('#dlg-saisie:not([hidden])');
  await pg.fill('#saisie-valeur', valeur);
  await pg.tap('#saisie-valider');
  await pg.waitForSelector('#dlg-saisie', { state: 'hidden', timeout: 3000 });
}
async function synchroniser(pg) {
  const d0 = await pg.evaluate(() => +(document.documentElement.dataset.synchroDebuts || 0));
  await pg.evaluate(() => window.dispatchEvent(new Event('online')));
  const fini = await pg.waitForFunction((d0) => { const d = document.documentElement.dataset; return +(d.synchroDebuts || 0) > d0 && d.synchroFins === d.synchroDebuts; }, d0, { timeout: 30000 }).then(() => true).catch(() => false);
  if (!fini) { ko++; console.log('KO  synchro non terminée en 30 s'); }
  await pg.waitForTimeout(200);
}
async function brancherNas(pg, adresse, cle) {
  await menu(pg, '#btn-reglages');
  await pg.waitForSelector('#dlg-reglages:not([hidden])');
  await pg.evaluate((a) => { window.__adresseNasTest = a; }, adresse); /* v1.37 : adresse du NAS intégrée (faux NAS) */
  await pg.fill('#reglage-cle', cle);
  await pg.tap('#reglages-tester');
  await pg.waitForFunction(() => { const p = document.querySelector('#reglages-test'); return p.textContent && p.dataset.etat !== 'en-cours'; }, null, { timeout: 40000 });
  const r = await pg.textContent('#reglages-test');
  if (await pg.isVisible('#dlg-reglages')) await pg.tap('#reglages-fermer');
  return r;
}
// Partager : la feuille de partage est remplacée par une capture du fichier (nom + octets).
const espionPartage = (pg) => pg.evaluate(() => {
  window.__partage = null;
  Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
  Object.defineProperty(navigator, 'share', { configurable: true, value: async (d) => {
    const f = d.files[0]; const o = new Uint8Array(await f.arrayBuffer());
    let s = ''; for (const x of o) s += String.fromCharCode(x);
    window.__partage = { nom: f.name, b64: btoa(s) };
  } });
});
const boutonsVisionneuse = (pg) => pg.evaluate(() => ['vis-partager', 'vis-actualiser', 'vis-fermer'].filter((id) => { const b = document.getElementById(id); return b && !b.hidden && b.offsetParent !== null; }));
let lirePdf = null; // (octets) → { pages, texte }
// Ouvre GENDEC / CREW de la fiche affichée, vérifie la visionneuse, partage, et renvoie { titre, nom, pages, texte }.
async function voirPage(pg, type) {
  await pg.tap(`#btn-${type}`);
  await pg.waitForSelector('#visionneuse:not([hidden])');
  await pg.waitForSelector('#visionneuse-defile canvas, #visionneuse-defile img', { timeout: 15000 });
  const titre = await pg.textContent('#visionneuse-titre');
  const boutons = await boutonsVisionneuse(pg);
  await pg.evaluate(() => { window.__partage = null; });
  await pg.tap('#vis-partager');
  await pg.waitForFunction(() => window.__partage);
  const p = await pg.evaluate(() => window.__partage);
  await pg.tap('#vis-fermer');
  await pg.waitForSelector('#visionneuse', { state: 'hidden' });
  return { titre, boutons, nom: p.nom, ...(await lirePdf(Buffer.from(p.b64, 'base64'))) };
}
const marque = (r) => [r.pages, /CREW MANIFEST/.test(r.texte) ? 'CREW' : /GENERAL DECLARATION/.test(r.texte) ? 'GENDEC' : '?', (/Page marquee (\d)/.exec(r.texte) || [])[1], r.nom];
async function listeDivers(pg) {
  await pg.tap('#btn-divers');
  await pg.waitForSelector('#dlg-divers:not([hidden])');
  const l = await pg.$$eval('#divers-liste .divers-ouvrir', (b) => b.map((x) => x.textContent));
  return l;
}
async function fermerDivers(pg) { await pg.tap('#divers-fermer'); await pg.waitForSelector('#dlg-divers', { state: 'hidden' }); }
async function supprimerDivers(pg, nom, v) {
  await listeDivers(pg);
  const i = (await pg.$$eval('#divers-liste .divers-ouvrir', (b) => b.map((x) => x.textContent))).indexOf(nom);
  await pg.tap(`#divers-liste li:nth-child(${i + 1}) .divers-supprimer`);
  await pg.waitForSelector('#dlg-choix:not([hidden])');
  const q = await pg.evaluate(() => [document.getElementById('choix-titre').textContent, [...document.querySelectorAll('#choix-boutons button')].map((b) => b.textContent)]);
  await pg.tap(`#choix-boutons button[data-v="${v}"]`);
  await pg.waitForTimeout(300);
  if (await pg.isVisible('#dlg-divers')) await fermerDivers(pg);
  return q;
}
const ouvertes = (pg) => pg.evaluate(() => ['menu', 'visionneuse', 'dlg-divers', 'dlg-choix', 'dlg-confirmer'].filter((id) => !document.getElementById(id).hidden));
// (100 ms d'abord : l'appli pose son entrée « garde » 30 ms après l'ouverture ; un doigt n'est jamais plus rapide)
const retour = async (pg) => { await pg.waitForTimeout(100); await pg.evaluate(() => history.back()); await pg.waitForTimeout(350); };
// Barre : éléments visibles rangés par ligne (centre vertical), de gauche à droite ; dans l'écran ; sans chevauchement.
const barre = (pg) => pg.evaluate(() => {
  const W = document.documentElement.clientWidth;
  const els = [...document.querySelectorAll('#navigation > *, #navigation .menu-conteneur > button')]
    .filter((e) => !e.hidden && e.offsetParent !== null && !e.classList.contains('menu-conteneur') && e.id !== 'message' && e.tagName !== 'INPUT')
    .map((e) => { const r = e.getBoundingClientRect(); return { id: e.id || e.className, g: r.left, d: r.right, h: r.top, b: r.bottom, c: (r.top + r.bottom) / 2, w: r.width }; });
  const lignes = [];
  for (const e of els.sort((a, b) => a.c - b.c)) {
    const l = lignes.find((x) => Math.abs(x.c - e.c) < 12);
    if (l) l.els.push(e); else lignes.push({ c: e.c, els: [e] });
  }
  const chev = [];
  for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
    const a = els[i], c = els[j];
    if (Math.min(a.d, c.d) - Math.max(a.g, c.g) > 0.5 && Math.min(a.b, c.b) - Math.max(a.h, c.h) > 0.5) chev.push(`${a.id}/${c.id}`);
  }
  const texte = (id) => { const b = document.getElementById(id); return b ? b.scrollWidth <= b.clientWidth + 1 : true; };
  return {
    lignes: lignes.map((l) => l.els.sort((a, b) => a.g - b.g).map((e) => e.id)),
    hors: els.filter((e) => e.g < -0.5 || e.d > W + 0.5).map((e) => e.id), chev,
    coupes: ['btn-log', 'btn-fdm', 'btn-crew', 'btn-flyops', 'btn-fuel', 'btn-gendec', 'btn-divers'].filter((id) => !texte(id)),
    largeurMin: Math.round(Math.min(...els.filter((e) => /^btn-(log|fdm|crew|flyops|fuel|gendec|divers)$/.test(e.id)).map((e) => e.w))),
    taille: getComputedStyle(document.getElementById('btn-gendec')).fontSize,
    hauteur: Math.round(document.getElementById('navigation').getBoundingClientRect().height),
  };
});
const DOCS = ['btn-log', 'btn-fdm', 'btn-crew', 'btn-flyops', 'btn-fuel', 'btn-gendec', 'btn-divers'];
const DEBUT = ['version', 'voyant-synchro', 'btn-prec', 'indication', 'btn-suiv'];
const FIN = ['btn-supprimer', 'btn-menu'];

(async () => {
  const pdfjs = await import(pathToFileURL(path.join(RACINE, 'node_modules', 'pdfjs-dist', 'legacy', 'build', 'pdf.mjs')).href);
  const { lireElementsPdf } = await import(pathToFileURL(path.join(RACINE, 'js', 'analyse.js')).href);
  lirePdf = async (o) => { const els = await lireElementsPdf(pdfjs, new Uint8Array(o)); return { pages: new Set(els.map((e) => e.page)).size, texte: els.map((e) => e.str).join(' ') }; };
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const NAS = BASE + 'faux-nas';
  const nav = await webkit.launch();
  const images = [];
  const exterieures = [];
  FAUX_SYNC.remettre();
  const appareil = async (nom, options) => {
    const ctx = await nav.newContext({ ...options, serviceWorkers: 'block', acceptDownloads: true });
    // Horloge réelle (pas 2030) : le faux NAS plafonne les dates de modification à « maintenant » ; avec une horloge
    // en 2030, toutes les modifications auraient la même date et une suppression ne passerait pas après un masquage.
    await ctx.clock.install({ time: new Date() });
    await ctx.route('**/*', (route) => {
      const u = route.request().url();
      if (u.startsWith(BASE) || u.startsWith('blob:') || u.startsWith('data:')) return route.continue();
      exterieures.push(u); return route.abort();
    });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => { if (/faux-nas\/.*due to access control checks/.test(e.message)) return; ko++; console.log(`KO  erreur JavaScript (${nom}) :`, e.message); });
    pg.on('dialog', (d) => { ko++; console.log(`KO  fenêtre du navigateur (${nom})`); d.dismiss(); });
    await pg.goto(BASE);
    await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
    await espionPartage(pg);
    return { ctx, pg };
  };

  // ===== iPad A : menu =====
  const A = await appareil('iPad A', IPAD(1080, 810));
  const pA = A.pg;
  verif('Démarrage : version affichée', await pA.textContent('#version'), 'v1.13');
  verif('F45/F46 : « Import. PDF » et « Carnet de vol » plus dans la barre', await pA.evaluate(() => [!!document.querySelector('#navigation > #btn-importer, #navigation > label'), !!document.querySelector('#navigation > #btn-carnet')]), [false, false]);
  await pA.tap('#btn-menu');
  const lignesMenu = await pA.$$eval('#menu .menu-choix', (x) => x.map((e) => [e.id, e.textContent.trim(), !!e.querySelector('.menu-icone svg')]));
  verif('F47 : menu dans l’ordre, libellés exacts, icône dessinée', lignesMenu, [
    ['menu-importer', 'Import. PDF', true], ['btn-carnet', 'Carnet de vol', true], ['btn-pdf', 'PDF à imprimer', true], ['btn-reglages', 'Réglages', true], ['btn-nouvelle', 'Nouvelle journée', true]]);
  verif('F47 : « › » à droite sauf Nouvelle journée ; lignes faciles à toucher (≥ 48 px)', await pA.$$eval('#menu .menu-choix', (x) => x.map((e) => [getComputedStyle(e, '::after').content, e.getBoundingClientRect().height >= 48])),
    [['"›"', true], ['"›"', true], ['"›"', true], ['"›"', true], ['none', true]]);
  verif('F46 : Carnet de vol grisé sans fiche', await pA.$eval('#btn-carnet', (b) => b.disabled), true);
  await pA.tap('#btn-menu');

  // ===== Import : tous les genres d'un coup =====
  const gendec = await fabriquerGendec(PDFLib, [P('11/03/2030', 'PPPP', 'QQQQ'), P('11/03/2030', 'QQQQ', 'RRRR'), P('11/03/2030', 'PPPP', 'QQQQ')]);
  const crew = await fabriquerCrew(PDFLib, [P('10/03/2030', 'TTTT', 'PPPP'), P('11/03/2030', 'PPPP', 'QQQQ')]);
  await importer(pA, [
    await fauxLog(LOGS.a), await fauxLog(LOGS.b), await fauxLog(LOGS.c), await fauxLog(LOGS.x),
    fichier('FDM fictive.pdf', await fabriquerFdm(PDFLib, { numero: '00911/2030', date: '11/03/2030', etapes: [{ dep: 'PPPP', arr: 'QQQQ', pil: 'KLM', obs: 'MILAN 9Q', depart: '08:30', arrivee: '09:15' }] })),
    fichier('FLYOPS fictif.pdf', await fabriquerFlyops(PDFLib, { book: 'Z.30.03.999.0', version: 1, vols: [{ date: '11-03-30', dep: 'PPPP', etd: '08:30', eta: '09:15', arr: 'QQQQ' }] })),
    fichier('FUEL fictif.pdf', await fabriquerFuel(PDFLib, { oaci: 'PPPP', eta: 'March 10, 2030 1630', etd: 'March 11, 2030 0830' })),
    fichier('Order-QQQQ.pdf', await fabriquerFuel(PDFLib, { oaci: 'QQQQ', enteteUs: '3/11/2030', eta: 'March 11, 2030 0915', etd: 'March 11, 2030 1000' })),
    fichier('GENDEC fictive.pdf', gendec),
    fichier('GENDEC 12.pdf', await fabriquerGendec(PDFLib, [P('12/03/2030', 'PPPP', 'TTTT')])),
    fichier('CREW fictif.pdf', crew),
    fichier('HOTEL fictif 11 03 2030.pdf', await pdfQuelconque('Reservation fictive')),
    fichier('notes.txt', Buffer.from('pas un pdf'), 'text/plain'),
  ]);
  // Le 2e PPPP-QQQQ du 11/03 (14:00) : même vol qu'à 08:30 pour l'appli → « Créer une nouvelle fiche ».
  verif('2e PPPP-QQQQ du jour : question habituelle', await pA.isVisible('#choix-boutons button[data-v="nouvelle"]'), true);
  await pA.tap('#choix-boutons button[data-v="nouvelle"]');
  await attendre(pA);
  const m1 = await msg(pA);
  vrai('Import : 4 logs', /4 log\(s\) importé\(s\)/.test(m1), m1);
  vrai('Import : GENDEC et CREW annoncés', /GENDEC PPPP-QQQQ du 11\/03\/2030/.test(m1) && /CREW TTTT-PPPP du 10\/03\/2030/.test(m1), m1);
  vrai('F50 : PDF quelconque → DIVERS', /DIVERS : HOTEL fictif 11 03 2030\.pdf/.test(m1), m1);
  vrai('F50 : fichier non PDF refusé', /notes\.txt : ce n’est pas un PDF, refusé/.test(m1), m1);
  const t1 = (await base(pA)).tout;
  verif('Enregistrés : 4 fiches, GENDEC 4 pages, CREW 2 pages, 1 DIVERS, 2 FUEL', [t1.filter((x) => !x.type).length, t1.filter((x) => x.type === 'gendec').length, t1.filter((x) => x.type === 'crew').length, t1.filter((x) => x.type === 'divers').length, t1.filter((x) => x.type === 'fuel').length], [4, 4, 2, 1, 2]);
  verif('F51 : rien d’autre que date, départ, arrivée lu (aucun nom d’équipage stocké hors PDF)', JSON.stringify(t1.filter((x) => x.type === 'crew' || x.type === 'gendec')).match(/DUPONT|DURAND|XX000|1990|1991/g), null);
  verif('F48 : Order QQQQ : ETA / ETD du SCHEDULE (en-tête américain ignoré)', (({ eta, etd }) => [eta, etd])(t1.find((x) => x.type === 'fuel' && x.oaci === 'QQQQ')), ['2030-03-11T09:15', '2030-03-11T10:00']);

  // ===== F49 / F51 : chaque page sur la bonne fiche =====
  // Fiches : 1 = 10/03 TTTT-PPPP, 2 = 11/03 PPPP-QQQQ 08:30, 3 = 11/03 QQQQ-RRRR, 4 = 11/03 PPPP-QQQQ 14:00
  const etat = [];
  for (let n = 1; n <= 4; n++) { await aller(pA, n); const d = await desactives(pA); etat.push([n, !d.gendec, !d.crew, !d.divers]); }
  verif('Boutons GENDEC / CREW / DIVERS actifs selon l’étape', etat, [[1, false, true, true], [2, true, true, true], [3, true, false, true], [4, true, false, true]]);
  await aller(pA, 2);
  const g2 = await voirPage(pA, 'gendec');
  verif('Étape 2 : GENDEC, page 1 seule, nom « GENDEC PPPP-QQQQ 11-03-2030.pdf »', marque(g2), [1, 'GENDEC', '1', 'GENDEC PPPP-QQQQ 11-03-2030.pdf']);
  verif('Visionneuse GENDEC : Partager et Fermer, pas d’Actualiser', [g2.boutons, g2.titre], [['vis-partager', 'vis-fermer'], 'GENDEC PPPP-QQQQ — 11/03/2030']);
  const c2 = await voirPage(pA, 'crew');
  verif('Étape 2 : CREW (pas la GENDEC), page 2 du manifest, nom « CREW PPPP-QQQQ 11-03-2030.pdf »', [...marque(c2), c2.boutons], [1, 'CREW', '2', 'CREW PPPP-QQQQ 11-03-2030.pdf', ['vis-partager', 'vis-fermer']]);
  await aller(pA, 3);
  verif('Étape 3 : GENDEC page 2', marque(await voirPage(pA, 'gendec')), [1, 'GENDEC', '2', 'GENDEC QQQQ-RRRR 11-03-2030.pdf']);
  await aller(pA, 4);
  verif('Étape 4 (même étape PPPP-QQQQ, 2e fois ce jour) : GENDEC page 3', marque(await voirPage(pA, 'gendec')), [1, 'GENDEC', '3', 'GENDEC PPPP-QQQQ 11-03-2030.pdf']);
  await aller(pA, 1);
  verif('Étape 1 : CREW page 1 du manifest', marque(await voirPage(pA, 'crew')), [1, 'CREW', '1', 'CREW TTTT-PPPP 10-03-2030.pdf']);
  // Fiche importée après la GENDEC
  await importer(pA, [await fauxLog(LOGS.g)]);
  await aller(pA, 5);
  verif('GENDEC du 12/03 gardée puis rattachée au log importé ensuite', [!(await desactives(pA)).gendec, marque(await voirPage(pA, 'gendec'))[3]], [true, 'GENDEC PPPP-TTTT 12-03-2030.pdf']);
  verif('DIVERS visible aussi sur la fiche importée plus tard', await listeDivers(pA), ['HOTEL fictif 11 03 2030.pdf']);
  await fermerDivers(pA);

  // ===== Remplacement =====
  await importer(pA, [fichier('GENDEC fictive.pdf', gendec)]);
  vrai('Même GENDEC réimportée : « déjà importé », aucune question', /Déjà importé : GENDEC/.test(await msg(pA)) && await pA.isHidden('#dlg-confirmer'), await msg(pA));
  await importer(pA, [fichier('GENDEC nouvelle.pdf', await fabriquerGendec(PDFLib, [P('11/03/2030', 'QQQQ', 'RRRR', 'VILLE NOUVELLE')]))]);
  verif('Nouvelle GENDEC pour la même étape : confirmation simple', await pA.evaluate(() => [document.getElementById('confirmer-titre').textContent, document.getElementById('confirmer-oui').textContent, document.getElementById('confirmer-non').textContent]), ['Remplacer la GENDEC QQQQ-RRRR du 11/03/2030 ?', 'Oui', 'Fermer']);
  await pA.tap('#confirmer-oui'); await attendre(pA);
  await aller(pA, 3);
  const g3 = await voirPage(pA, 'gendec');
  vrai('« Oui » : la nouvelle remplace l’ancienne', /VILLE NOUVELLE/.test(g3.texte) && g3.pages === 1, g3.nom);
  await importer(pA, [fichier('CREW nouveau.pdf', await fabriquerCrew(PDFLib, [P('11/03/2030', 'PPPP', 'QQQQ', 'VILLE NOUVELLE')]))]);
  verif('Nouveau CREW pour la même étape : confirmation', await pA.textContent('#confirmer-titre'), 'Remplacer le CREW PPPP-QQQQ du 11/03/2030 ?');
  await pA.tap('#confirmer-non'); await attendre(pA);
  await aller(pA, 2);
  vrai('« Fermer » : l’ancien CREW est gardé', !/VILLE NOUVELLE/.test((await voirPage(pA, 'crew')).texte));
  verif('Un seul enregistrement par étape et par type (GENDEC 4 + CREW 2)', (await base(pA)).tout.filter((x) => x.type === 'gendec' || x.type === 'crew').length, 6);

  // ===== F50 : DIVERS =====
  await importer(pA, [fichier('PLAN fictif.pdf', await pdfQuelconque('Plan fictif'))]);
  await aller(pA, 2);
  verif('Liste DIVERS par nom d’origine', await listeDivers(pA), ['HOTEL fictif 11 03 2030.pdf', 'PLAN fictif.pdf']);
  await pA.tap('#divers-liste li:nth-child(1) .divers-ouvrir');
  await pA.waitForSelector('#visionneuse:not([hidden])');
  await pA.evaluate(() => { window.__partage = null; });
  verif('Toucher un fichier : visionneuse (Partager, Fermer), liste fermée', [await boutonsVisionneuse(pA), await pA.isHidden('#dlg-divers'), await pA.textContent('#visionneuse-titre')], [['vis-partager', 'vis-fermer'], true, 'HOTEL fictif 11 03 2030.pdf']);
  await pA.tap('#vis-partager'); await pA.waitForFunction(() => window.__partage);
  verif('Partager DIVERS : nom d’origine', (await pA.evaluate(() => window.__partage)).nom, 'HOTEL fictif 11 03 2030.pdf');
  await pA.tap('#vis-fermer');
  const q1 = await supprimerDivers(pA, 'HOTEL fictif 11 03 2030.pdf', 'etape');
  verif('Question de suppression', q1, ['Supprimer « HOTEL fictif 11 03 2030.pdf »', ['Pour cette étape seulement', 'Pour toutes les étapes', 'Fermer']]);
  const vus = [];
  for (let n = 1; n <= 5; n++) { await aller(pA, n); vus.push((await listeDivers(pA)).length); await fermerDivers(pA); }
  verif('« Cette étape seulement » : masqué sur l’étape 2, visible ailleurs', vus, [2, 1, 2, 2, 2]);
  await aller(pA, 3);
  await supprimerDivers(pA, 'PLAN fictif.pdf', 'toutes');
  const vus2 = [];
  for (let n = 1; n <= 5; n++) { await aller(pA, n); const d = await desactives(pA); if (d.divers) vus2.push(0); else { vus2.push((await listeDivers(pA)).length); await fermerDivers(pA); } }
  verif('« Toutes les étapes » : PLAN supprimé partout', vus2, [1, 0, 1, 1, 1]);
  await aller(pA, 2);
  verif('Étape 2 : DIVERS grisé (liste vide pour cette étape)', (await desactives(pA)).divers, true);
  verif('PDF du PLAN retiré de l’appareil', (await base(pA)).logs.some((l) => l.nom === 'PLAN fictif.pdf'), false);

  // Masqué sur toutes les étapes → supprimé
  await importer(pA, [fichier('NOTE fictive.pdf', await pdfQuelconque('Note fictive'))]);
  const n = (await base(pA)).tout.filter((x) => !x.type).length;
  for (let i = 1; i <= n; i++) { await aller(pA, i); await supprimerDivers(pA, 'NOTE fictive.pdf', 'etape'); }
  verif('Masqué sur toutes les étapes → supprimé (et son PDF)', [(await base(pA)).tout.some((x) => x.nom === 'NOTE fictive.pdf'), (await base(pA)).logs.some((l) => l.nom === 'NOTE fictive.pdf')], [false, false]);

  // ===== Touche retour sur les nouvelles fenêtres =====
  await aller(pA, 3);
  const r = [];
  await listeDivers(pA); r.push(await ouvertes(pA)); await pA.waitForTimeout(100);
  await retour(pA); r.push(await ouvertes(pA));
  await listeDivers(pA); await pA.tap('#divers-liste li:nth-child(1) .divers-supprimer'); await pA.waitForSelector('#dlg-choix:not([hidden])');
  r.push(await ouvertes(pA)); await retour(pA); r.push(await ouvertes(pA)); await retour(pA); r.push(await ouvertes(pA));
  await pA.tap('#btn-gendec'); await pA.waitForSelector('#visionneuse:not([hidden])'); r.push(await ouvertes(pA)); await retour(pA); r.push(await ouvertes(pA));
  await aller(pA, 2);
  await pA.tap('#btn-crew'); await pA.waitForSelector('#visionneuse:not([hidden])'); await retour(pA); r.push(await ouvertes(pA));
  verif('Retour : liste DIVERS, question de suppression (empilée), visionneuses GENDEC et CREW',
    r, [['dlg-divers'], [], ['dlg-divers', 'dlg-choix'], ['dlg-divers'], [], ['visionneuse'], [], []]);
  verif('Retour sur la question : rien supprimé', (await base(pA)).tout.filter((x) => x.type === 'divers').length, 1);

  // ===== Non-régression rapide =====
  await aller(pA, 2);
  await pA.tap('#btn-log'); await pA.waitForSelector('#visionneuse-defile[data-pret="1"]', { timeout: 15000 });
  verif('LOG s’ouvre (Partager, Actualiser, Fermer)', await boutonsVisionneuse(pA), ['vis-partager', 'vis-actualiser', 'vis-fermer']);
  await pA.tap('#vis-fermer');
  await pA.tap('#btn-fdm'); await pA.waitForSelector('#visionneuse:not([hidden])');
  vrai('FDM s’ouvre', /^FDM 911\/2030/.test(await pA.textContent('#visionneuse-titre')), await pA.textContent('#visionneuse-titre'));
  await pA.tap('#vis-fermer');
  await pA.tap('#btn-fuel'); await pA.waitForSelector('#dlg-choix:not([hidden])');
  verif('FUEL : départ PPPP et arrivée QQQQ (Order) disponibles', await pA.$$eval('#choix-boutons button', (b) => b.map((x) => [x.textContent, !x.disabled])), [['Départ PPPP', true], ['Arrivée QQQQ', true], ['Fermer', true]]);
  await pA.tap('#choix-boutons button[data-v="arrivee"]'); await pA.waitForSelector('#visionneuse:not([hidden])');
  vrai('FUEL arrivée = Order QQQQ', /^FUEL QQQQ/.test(await pA.textContent('#visionneuse-titre')), await pA.textContent('#visionneuse-titre'));
  await pA.tap('#vis-fermer');
  await pA.tap('#btn-fuel'); await pA.tap('#choix-boutons button[data-v="depart"]'); await pA.waitForSelector('#visionneuse:not([hidden])');
  vrai('FUEL départ = PPPP', /^FUEL PPPP/.test(await pA.textContent('#visionneuse-titre')), await pA.textContent('#visionneuse-titre'));
  await pA.tap('#vis-fermer');
  await menu(pA, '#btn-pdf');
  await pA.waitForSelector('#dlg-pdf:not([hidden])', { timeout: 30000 });
  const [dlPdf] = await Promise.all([pA.waitForEvent('download', { timeout: 60000 }), pA.tap('#pdf-telecharger')]);
  vrai('PDF à imprimer : généré et téléchargé', /\.pdf$/.test(dlPdf.suggestedFilename()), dlPdf.suggestedFilename());
  if (await pA.isVisible('#dlg-pdf')) await pA.tap('#pdf-fermer');

  // ===== Synchro + Carnet de vol (faux NAS) =====
  const rA = await brancherNas(pA, NAS, FAUX_NAS.cle);
  vrai('A branché sur le faux NAS', /OK|réussi|fonctionne/i.test(rA), rA);
  await aller(pA, 2);
  await saisir(pA, 'blocDep', '0835');
  await saisir(pA, 'blocArr', '0920');
  await menu(pA, '#btn-carnet');
  await pA.waitForSelector('#dlg-carnet:not([hidden])');
  await pA.fill('#carnet-avion', '999');
  await pA.fill('#carnet-copi', 'ABC');
  await pA.fill('#carnet-mission', 'Mission fictive A');
  await pA.dispatchEvent('#carnet-mission', 'input');
  await pA.waitForTimeout(200);
  await pA.tap('#carnet-envoyer');
  await pA.waitForFunction(() => { const e = document.querySelector('#carnet-etat').textContent; return /Carnet de vol|impossible|refus/i.test(e) && !/Envoi/.test(e); }, null, { timeout: 30000 });
  vrai('Carnet de vol (menu) : vol envoyé au faux NAS', /Vol envoyé au Carnet de vol/.test(await msg(pA)) && Object.keys(FAUX_NAS.vols).length === 1, await msg(pA));
  if (await pA.isVisible('#dlg-carnet')) await pA.tap('#carnet-fermer');
  await synchroniser(pA); await synchroniser(pA);

  // ===== Barre et menu : captures (iPad paysage d'abord, voyant visible) =====
  const controle = async (pg, nom, opt) => {
    const b = await barre(pg);
    const doc = DOCS.filter((id) => b.lignes.flat().includes(id));
    if (nom === 'ipad-paysage') verif(`Barre ${nom} : 1 ligne, ordre de la maquette`, b.lignes, [[...DEBUT, ...DOCS, ...FIN]]);
    else verif(`Barre ${nom} : 2 lignes (‹ Étape › à gauche, corbeille et ☰ à droite / 7 documents)`, b.lignes, [[...DEBUT, ...FIN], DOCS]);
    verif(`Barre ${nom} : dans l’écran, aucun chevauchement, aucun libellé coupé`, [b.hors, b.chev, b.coupes, doc.length], [[], [], [], 7]);
    console.log(`     ${nom} : hauteur ${b.hauteur} px, bouton le plus étroit ${b.largeurMin} px, texte ${b.taille}`);
    await pg.locator('#navigation').screenshot({ path: path.join(SORTIES, `v113-barre-${nom}.png`) }); images.push(`v113-barre-${nom}.png`);
    await pg.tap('#btn-menu'); await pg.waitForSelector('#menu:not([hidden])');
    const mb = await pg.$eval('#menu', (m) => { const r = m.getBoundingClientRect(); return { x: r.left, y: 0, width: r.width, height: r.bottom + 8 }; });
    const W = opt.viewport.width;
    const x = Math.max(0, mb.x - 12);
    await pg.screenshot({ path: path.join(SORTIES, `v113-menu-${nom}.png`), clip: { x, y: 0, width: Math.min(W - x, mb.width + 24), height: mb.height } }); images.push(`v113-menu-${nom}.png`);
    await pg.tap('#btn-menu');
  };
  await aller(pA, 2);
  await controle(pA, 'ipad-paysage', IPAD(1080, 810));
  for (const [nom, opt] of [['ipad-portrait', IPAD(810, 1080)], ['telephone-360', TEL(360, 780)], ['telephone-412', TEL(412, 915)]]) {
    const D = await appareil(nom, opt);
    await brancherNas(D.pg, NAS, FAUX_NAS.cle);
    await synchroniser(D.pg); await synchroniser(D.pg);
    await aller(D.pg, 2);
    if (nom === 'telephone-412') {
      // 2e appareil : une GENDEC et un DIVERS (et son masquage) arrivés par la synchro
      const d = await desactives(D.pg);
      verif('2e appareil : GENDEC et CREW de l’étape 2 actifs, DIVERS grisé (masqué sur cette étape)', [d.gendec, d.crew, d.divers], [false, false, true]);
      verif('2e appareil : GENDEC de l’étape 2 (bonne page, bon nom)', marque(await voirPage(D.pg, 'gendec')), [1, 'GENDEC', '1', 'GENDEC PPPP-QQQQ 11-03-2030.pdf']);
      await aller(D.pg, 3);
      verif('2e appareil : DIVERS sur l’étape 3', await listeDivers(D.pg), ['HOTEL fictif 11 03 2030.pdf']);
      await D.pg.tap('#divers-liste li:nth-child(1) .divers-ouvrir');
      await D.pg.waitForSelector('#visionneuse-defile canvas, #visionneuse-defile img', { timeout: 15000 });
      vrai('2e appareil : le PDF DIVERS est arrivé et s’affiche', await D.pg.isVisible('#visionneuse'));
      await D.pg.tap('#vis-fermer');
      await aller(D.pg, 2);
    }
    await controle(D.pg, nom, opt);
    if (nom === 'telephone-412') {
      // « Toutes les étapes » sur A → effacé aussi sur le 2e appareil
      await aller(pA, 3);
      await supprimerDivers(pA, 'HOTEL fictif 11 03 2030.pdf', 'toutes');
      await synchroniser(pA); await synchroniser(D.pg); await synchroniser(D.pg);
      verif('Suppression « toutes les étapes » sur A : effacé aussi sur le 2e appareil', (await base(D.pg)).tout.filter((x) => x.type === 'divers').length, 0);
      // Nouvelle journée : tout effacé (GENDEC, CREW, DIVERS compris)
      await menu(D.pg, '#btn-nouvelle'); await D.pg.waitForSelector('#dlg-confirmer:not([hidden])'); await D.pg.tap('#confirmer-oui'); await D.pg.waitForTimeout(400);
      const v = await base(D.pg);
      verif('Nouvelle journée : GENDEC, CREW, DIVERS et PDF effacés', [v.tout.length, v.logs.length], [0, 0]);
      verif('Nouvelle journée : boutons grisés', Object.values(await desactives(D.pg)), [true, true, true, true, true, true, true]);
    }
    await D.ctx.close();
  }
  verif('Aucune requête hors du serveur local', exterieures, []);
  await A.ctx.close();
  await nav.close();
  srv.close();
  console.log('Images :', images.join(', '));
  console.log(ko ? `\n${ko} échec(s)` : '\nTous les tests de la v1.13 sont OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
