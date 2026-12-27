// Test de bout en bout dans WebKit (moteur de Safari), profil iPad, sans aucun accès réseau extérieur.
// Le Carnet de vol est testé avec un FAUX NAS local (jamais le vrai).
// Lancer : outils/nodew.sh tests/app.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const { webkit, demarrerServeur, rendrePdf, decouperPng, RACINE, FAUX_NAS, FAUX_SYNC } = require('./commun.cjs');
const { mesurerPositions } = require('./positions.cjs');

const SORTIES = path.join(RACINE, 'tests', 'sorties');
const LOG = path.join(RACINE, 'donnees-privees', 'navlog-exemple.pdf');
// Valeurs attendues pour le log d'exemple : fichier privé (aucune donnée de vol dans le dépôt).
const ATTENDU = JSON.parse(fs.readFileSync(path.join(RACINE, 'donnees-privees', 'attendu.json'), 'utf8'));
const VERSION = /VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(RACINE, 'js', 'version.js'), 'utf8'))[1];
const deux = (h) => `${h.slice(0, 2)}|${h.slice(2)}`;
fs.mkdirSync(SORTIES, { recursive: true });

let ko = 0;
const verif = (nom, obtenu, attendu) => {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (!ok) ko++;
  console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`);
};
const vrai = (nom, cond, detail = '') => verif(nom + (detail ? ` [${detail}]` : ''), !!cond, true);

const IPAD = {
  viewport: { width: 1080, height: 810 }, deviceScaleFactor: 2, hasTouch: true, acceptDownloads: true,
  userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1',
};

// Textes affichés sur la fiche, regroupés par champ.
const textes = (pg) => pg.evaluate(() => {
  const r = {};
  for (const t of document.querySelectorAll('#calque-textes text')) {
    const k = t.dataset.cle; r[k] = r[k] ? r[k] + '|' + t.textContent : t.textContent;
  }
  return r;
});
const oranges = (pg) => pg.$$eval('#calque-manquants rect', (rs) => rs.map((r) => r.dataset.cle));
const indication = (pg) => pg.textContent('#indication');
const attendre = (pg, fn, arg) => pg.waitForFunction(fn, arg, { timeout: 8000 }).catch(() => {});

async function ouvrirCase(pg, cle) {
  await pg.$eval(`#calque-zones rect[data-cle="${cle}"]`, (r) => r.scrollIntoView({ block: 'center' }));
  await pg.tap(`#calque-zones rect[data-cle="${cle}"]`);
}

async function saisir(pg, cle, valeur) {
  await ouvrirCase(pg, cle);
  await pg.waitForSelector('#dlg-saisie:not([hidden])');
  const focus = await pg.evaluate(() => document.activeElement && document.activeElement.id);
  const mode = await pg.$eval('#saisie-valeur', (i) => i.inputMode);
  await pg.fill('#saisie-valeur', valeur);
  await pg.tap('#saisie-valider');
  const ferme = await pg.waitForSelector('#dlg-saisie', { state: 'hidden', timeout: 1500 }).then(() => true).catch(() => false);
  return { focus, mode, ferme };
}

async function carburant(pg, cle, { g, d, total }) {
  await ouvrirCase(pg, cle);
  await pg.waitForSelector('#fuel-split-modal:not([hidden])');
  const focus = await pg.evaluate(() => document.activeElement && document.activeElement.id);
  if (g !== undefined) await pg.fill('#fuel-split-left', g), await pg.dispatchEvent('#fuel-split-left', 'input');
  if (d !== undefined) await pg.fill('#fuel-split-right', d), await pg.dispatchEvent('#fuel-split-right', 'input');
  const totalAffiche = await pg.inputValue('#fuel-split-total');
  if (total !== undefined) await pg.fill('#fuel-split-total', total);
  await pg.tap('#fuel-split-validate-btn');
  await pg.waitForSelector('#fuel-split-modal', { state: 'hidden' });
  return { focus, totalAffiche };
}

// Fabrique (dans la page, avec pdf-lib) un faux log de nav minimal et FICTIF.
async function fauxLog(pg, { dep, arr, date, etd, pages = 1, fl = '190', nm = '250', fuel = null }) {
  const b64 = await pg.evaluate(async ({ dep, arr, date, etd, pages, fl, nm, fuel }) => {
    const { PDFDocument, StandardFonts } = window.PDFLib;
    const d = await PDFDocument.create();
    const p = d.addPage([612, 792]);
    const f = await d.embedFont(StandardFonts.Helvetica);
    const t = (s, x, y) => p.drawText(s, { x, y, size: 9, font: f });
    t(`${dep} — ${arr} (${date}) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
    t('ETE', 18, 724); t('0h50m', 18, 712);
    t('Distance', 65, 724); t(`${nm}NM`, 65, 712);
    t('ETD', 246, 724); t(`${etd}Z`, 246, 712);
    t('Altitude', 544, 724); t(`FL${fl}`, 544, 712);
    // Tableau FUEL fictif (facultatif) : délestage = Destination, mini décollage = Min required.
    if (fuel) {
      t('FUEL', 18, 600); t('Kg', 150, 600);
      [['Destination', fuel.dest], ['Min required', fuel.min], ['Taxi', fuel.taxi], ['Total', fuel.total], ['Landing', fuel.ldg]]
        .forEach(([l, v], i) => { t(l, 18, 586 - i * 12); t(String(v), 150, 586 - i * 12); });
    }
    for (let k = 2; k <= pages; k++) d.addPage([612, 792]).drawText(`Log fictif - page ${k}`, { x: 60, y: 700, size: 28, font: f });
    return btoa(String.fromCharCode(...await d.save()));
  }, { dep, arr, date, etd, pages, fl, nm, fuel });
  return { name: `log-fictif-${dep}-${arr}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(b64, 'base64') };
}

// Menu ☰ (à droite de la barre) puis un choix.
async function menu(pg, id) {
  if (await pg.isHidden('#menu')) await pg.tap('#btn-menu');
  await pg.waitForSelector('#menu:not([hidden])');
  await pg.tap(id);
}

// Clavier simulé : partie visible réduite (visualViewport) + bandeau gris à la place du clavier sur les captures.
async function clavierSimule(pg, hauteurVisible) {
  await pg.evaluate((h) => {
    document.getElementById('faux-clavier')?.remove();
    if (h) {
      window.__vueTest = { offsetTop: 0, height: h };
      const d = document.createElement('div');
      d.id = 'faux-clavier';
      Object.assign(d.style, { position: 'fixed', left: '0', right: '0', top: `${h}px`, bottom: '0', background: '#c9ccd3', zIndex: '99999', pointerEvents: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', font: '22px sans-serif', color: '#555' });
      d.textContent = 'clavier simulé';
      document.body.appendChild(d);
    } else delete window.__vueTest;
    window.dispatchEvent(new Event('fsv-vue'));
  }, hauteurVisible);
}

async function telechargerPdf(pg, nom) {
  await menu(pg, '#btn-pdf');
  await pg.waitForSelector('#dlg-pdf:not([hidden])', { timeout: 20000 });
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.tap('#pdf-telecharger')]);
  const f = path.join(SORTIES, nom);
  await dl.saveAs(f);
  const octets = fs.readFileSync(f);
  const info = await pg.evaluate(async (b64) => {
    const d = await window.PDFLib.PDFDocument.load(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    return { pages: d.getPageCount(), tailles: d.getPages().map((p) => [+p.getWidth().toFixed(2), +p.getHeight().toFixed(2)]) };
  }, octets.toString('base64'));
  return { f, octets, info };
}

// ---------- Notes : outils ----------
const geomNotes = (pg) => pg.$$eval('#calque-notes .note-fond', (rs) => rs.map((r) => ({
  id: r.dataset.id, x: +(+r.getAttribute('x')).toFixed(2), y: +(+r.getAttribute('y')).toFixed(2), l: +(+r.getAttribute('width')).toFixed(2), h: +(+r.getAttribute('height')).toFixed(2),
})));
// Point écran (client) d'un point en unités 827, après avoir fait défiler pour qu'il soit visible.
async function versEcran(pg, x, y) {
  return pg.evaluate(([x, y]) => {
    const svg = document.getElementById('fiche');
    const scene = document.getElementById('scene');
    const m = svg.getScreenCTM();
    let p = svg.createSVGPoint(); p.x = x; p.y = y; p = p.matrixTransform(m);
    const r = scene.getBoundingClientRect();
    if (p.y < r.top + 40 || p.y > r.bottom - 40) {
      scene.scrollTop += p.y - (r.top + r.height / 2);
      const m2 = svg.getScreenCTM();
      p = svg.createSVGPoint(); p.x = x; p.y = y; p = p.matrixTransform(m2);
    }
    return { x: p.x, y: p.y };
  }, [x, y]);
}
// Point écran d'un point en unités 827, sans faire défiler.
const pointEcran = (pg, x, y) => pg.evaluate(([x, y]) => {
  const svg = document.getElementById('fiche');
  let p = svg.createSVGPoint(); p.x = x; p.y = y; p = p.matrixTransform(svg.getScreenCTM());
  return { x: p.x, y: p.y };
}, [x, y]);
// Appui long (doigt immobile ≈ 0,65 s), puis éventuellement glisser jusqu'à « a ».
async function appuiLong(pg, de, a, { duree = 650 } = {}) {
  const p0 = await versEcran(pg, de.x, de.y);
  await pg.mouse.move(p0.x, p0.y);
  await pg.mouse.down();
  await pg.waitForTimeout(duree);
  if (a) {
    const p1 = await pointEcran(pg, a.x, a.y);
    for (let i = 1; i <= 8; i++) await pg.mouse.move(p0.x + (p1.x - p0.x) * i / 8, p0.y + (p1.y - p0.y) * i / 8);
  }
  await pg.mouse.up();
}
// Poignée de la note sélectionnée (centre et taille, en pixels écran).
const poignee = (pg, coin) => pg.$eval(`#calque-poignees [data-coin="${coin}"]`, (d) => { const r = d.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, l: r.width, h: r.height }; });
// Glisser une poignée de dx, dy (unités 827).
async function glisserPoignee(pg, coin, dx, dy, { pendant } = {}) {
  await pg.$eval(`#calque-poignees [data-coin="${coin}"]`, (d) => {
    const r = d.getBoundingClientRect(); const sc = document.getElementById('scene').getBoundingClientRect();
    if (r.top < sc.top + 20 || r.bottom > sc.bottom - 80) document.getElementById('scene').scrollTop += r.top - (sc.top + sc.height / 2);
  });
  const p = await poignee(pg, coin);
  const k = await pg.evaluate(() => document.getElementById('fiche').getBoundingClientRect().width / 827);
  await pg.mouse.move(p.x, p.y);
  await pg.mouse.down();
  for (let i = 1; i <= 8; i++) await pg.mouse.move(p.x + dx * k * i / 8, p.y + dy * k * i / 8);
  let res = null;
  if (pendant) res = await pendant();
  await pg.mouse.up();
  return res;
}
// Toucher court sur une note (près de son coin haut gauche).
async function toucherNote(pg, n) {
  const p = await versEcran(pg, n.x + n.l / 2, n.y + n.h / 2 + 8);
  await pg.mouse.click(p.x, p.y);
}
const editeurActif = (pg) => pg.evaluate(() => !!(document.activeElement && document.activeElement.classList.contains('editeur-note')));
const texteEditeur = (pg) => pg.$eval('.editeur-note', (e) => e.innerText.replace(/\n$/, ''));
// Position du curseur (en caractères) dans l'éditeur.
const curseurEditeur = (pg) => pg.evaluate(() => {
  const ed = document.querySelector('.editeur-note'); const s = window.getSelection();
  if (!ed || !s.rangeCount) return -1;
  const r = document.createRange(); r.setStart(ed, 0); r.setEnd(s.focusNode, s.focusOffset);
  return r.toString().length;
});
const guidesAffiches = (pg) => pg.$$eval('#calque-outils .guide', (ls) => ls.map((l) => (l.getAttribute('x1') === l.getAttribute('x2') ? 'v' : 'h')));

async function selectionnerTexte(pg, debut, fin) {
  await pg.evaluate(([a, b]) => {
    const ed = document.querySelector('.editeur-note');
    const noeuds = [];
    const w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) noeuds.push(w.currentNode);
    let pos = 0; const r = document.createRange(); let ok1 = false;
    for (const n of noeuds) {
      const l = n.data.length;
      if (!ok1 && a <= pos + l) { r.setStart(n, a - pos); ok1 = true; }
      if (ok1 && b <= pos + l) { r.setEnd(n, b - pos); break; }
      pos += l;
    }
    const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
    document.dispatchEvent(new Event('selectionchange'));
  }, [debut, fin]);
}
const segmentsNote = (pg, id) => pg.$$eval(`#calque-notes .note[data-id="${id}"] text`, (ts) => ts.map((t) => ({
  t: t.textContent, x: +t.getAttribute('x'), y: +t.getAttribute('y'), taille: +t.getAttribute('font-size'), gras: t.getAttribute('font-weight') === '700', couleur: t.getAttribute('fill'),
})));

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch();
  console.log('WebKit', nav.version());
  const exterieures = [];
  const images = [];

  const surveiller = async (ctx) => {
    await ctx.route('**/*', (route) => {
      const u = route.request().url();
      if (u.startsWith(BASE) || u.startsWith('blob:') || u.startsWith('data:')) return route.continue();
      exterieures.push(u);
      return route.abort();
    });
  };

  // ===== 1. Import, saisies, cases calculées =====
  const ctx = await nav.newContext({ ...IPAD, serviceWorkers: 'block' });
  await surveiller(ctx);
  const pg = await ctx.newPage();
  const fenetres = [];
  pg.on('dialog', (d) => { fenetres.push(d.type()); d.dismiss(); });
  pg.on('pageerror', (e) => { ko++; console.log('KO  erreur JavaScript :', e.message); });
  pg.on('console', (m) => { if (m.type() === 'error' && /REJET/.test(m.text())) { ko++; console.log('KO  erreur JavaScript (promesse) :', m.text()); } });
  await ctx.addInitScript(() => window.addEventListener('unhandledrejection', (e) => console.error('REJET', (e.reason && (e.reason.stack || e.reason.message)) || e.reason)));
  await pg.goto(BASE);
  await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  verif('Version affichée', await pg.textContent('#version'), 'v' + VERSION);
  verif('Aucune fiche au départ', await indication(pg), 'Aucune fiche');
  verif('Aucune requête au NAS au démarrage sans réglages', FAUX_NAS.requetes.length, 0);

  await pg.setInputFiles('#choix-fichiers', LOG);
  await pg.waitForFunction(() => document.querySelector('#indication').textContent.startsWith('Étape'));
  const t = await textes(pg);
  const attendu = { ...ATTENDU, tempsVol: ATTENDU.tempsVol.replace('.', '|'), etd: deux(ATTENDU.etd), eta: deux(ATTENDU.eta) };
  for (const k of Object.keys(attendu)) verif(`Import : ${k}`, t[k], attendu[k]);
  verif('Import : aucune case orange', await oranges(pg), []);
  verif('Indication', await indication(pg), 'Étape 1 / 1');

  // F1 : ovales carburant de droite (haut = atterrissage, bas = décollage)
  const ovales = await pg.$$eval('#calque-textes text[data-cle="fuelLdg"], #calque-textes text[data-cle="fuelTO"]', (ts) => Object.fromEntries(ts.map((t) => [t.dataset.cle, [t.textContent, +t.getAttribute('y')]])));
  verif('Ovale du HAUT = carburant à l\u2019atterrissage, ovale du BAS = au décollage', [ovales.fuelLdg, ovales.fuelTO], [[ATTENDU.fuelLdg, 510.7], [ATTENDU.fuelTO, 592]]);
  verif('Toucher l\u2019ovale du haut → carburant à l\u2019atterrissage ; du bas → au décollage', await pg.$$eval('#calque-zones rect[data-cle="fuelLdg"], #calque-zones rect[data-cle="fuelTO"]', (rs) => rs.map((r) => [r.dataset.cle, +r.getAttribute('y')])), [['fuelLdg', 478], ['fuelTO', 559]]);

  // F4 : plus de bandeau ; version à gauche, menu à droite ; fiche entière visible à 1080 × 810
  verif('Plus de bandeau bleu', await pg.$$eval('header, .barre, .titre', (x) => x.length), 0);
  const barreNav = await pg.evaluate(() => {
    const r = (id) => document.getElementById(id).getBoundingClientRect();
    return { h: r('navigation').height, version: document.getElementById('version').textContent, vGauche: r('version').left, mGauche: r('btn-menu').left, mDroite: r('btn-menu').right, sDroite: r('btn-supprimer').right, largeur: innerWidth };
  });
  vrai('Version tout à gauche de la barre', barreNav.vGauche < 30 && barreNav.version === 'v' + VERSION, JSON.stringify(barreNav));
  vrai('Bouton menu tout à droite, après « Supprimer la fiche »', barreNav.mGauche >= barreNav.sDroite && barreNav.mDroite > barreNav.largeur - 30, JSON.stringify(barreNav));
  vrai('Barre sur une seule ligne', barreNav.h < 64, `${barreNav.h} px`);
  const vis = await pg.evaluate(() => {
    const svg = document.getElementById('fiche'); const p = svg.createSVGPoint(); p.x = 0; p.y = 630;
    return { trait: p.matrixTransform(svg.getScreenCTM()).y, hauteur: innerHeight, haut: document.getElementById('page').getBoundingClientRect().top, nav: document.getElementById('navigation').getBoundingClientRect().bottom, defile: document.getElementById('scene').scrollTop };
  });
  vrai('Fiche entière visible à 1080 × 810 sans défiler (jusqu\u2019au trait noir du bas)', vis.trait <= vis.hauteur && vis.haut >= vis.nav && vis.defile === 0, JSON.stringify(vis));
  await pg.screenshot({ path: path.join(SORTIES, 'ecran-fiche-entiere.png') }); images.push('ecran-fiche-entiere.png');
  // Menu : 4 choix, fermé après un choix ou un appui à côté
  await pg.tap('#btn-menu');
  verif('Menu : 4 choix', await pg.$$eval('#menu .menu-choix', (x) => x.map((e) => e.textContent.trim())), ['Import. PDF (log, FDM, FLYOPS, FUEL)', 'PDF à imprimer', 'Nouvelle journée', '\u2699 Réglages du Carnet de vol']);
  await pg.screenshot({ path: path.join(SORTIES, 'ecran-menu.png') }); images.push('ecran-menu.png');
  await pg.mouse.click(15, 500);
  verif('Menu : fermé par un appui à côté', await pg.isHidden('#menu'), true);
  verif('Appui à côté du menu : aucune case ouverte', [await pg.isHidden('#dlg-saisie'), await pg.isHidden('#fuel-split-modal')], [true, true]);
  await pg.tap('#btn-menu');
  const [choix] = await Promise.all([pg.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null), pg.tap('#menu-importer')]);
  vrai('Menu → Importer des logs : choix de fichiers PDF (plusieurs)', choix && choix.isMultiple());
  await pg.waitForTimeout(100);
  verif('Menu : fermé après un choix', await pg.isHidden('#menu'), true);
  await menu(pg, '#btn-nouvelle');
  verif('Menu → Nouvelle journée : confirmation dans l\u2019appli', await pg.isVisible('#dlg-confirmer'), true);
  await pg.tap('#confirmer-non');
  verif('Nouvelle journée annulée : fiche gardée', await indication(pg), 'Étape 1 / 1');
  // Styles (police, couleur)
  const style = (cle) => pg.$eval(`#calque-textes text[data-cle="${cle}"]`, (e) => [e.getAttribute('font-family'), e.getAttribute('fill'), e.getAttribute('stroke') || '']);
  verif('Carburant prévu : Black Ops One violet', (await style('conso')).slice(0, 2), ['"Black Ops One"', '#5b0a91']);
  verif('Date : Helvetica-Bold bleu', (await style('date'))[1], '#0b2a8a');

  // F9 : numéro d'étape automatique, modifiable à la main
  verif('Étape automatique à l\u2019import : 1', (await textes(pg)).etape, '1');
  let r = await saisir(pg, 'etape', '5');
  verif('Tap étape : focus dans la case', r.focus, 'saisie-valeur');
  verif('Tap étape : clavier numérique', r.mode, 'numeric');
  verif('Étape tapée à la main : gardée telle quelle', (await textes(pg)).etape, '5');
  await saisir(pg, 'etape', '');
  verif('Étape effacée : redevient automatique', (await textes(pg)).etape, '1');
  r = await saisir(pg, 'miniCode', 'zzzy');
  verif('Tap mini OACI : clavier texte', r.mode, 'text');

  // Fenêtre carburant (G / D / TOTAL)
  let c = await carburant(pg, 'miniKg', { total: '1500' });
  verif('Mini kg : fenêtre carburant, focus sur TOTAL', c.focus, 'fuel-split-total');
  // F3 : clavier ouvert (partie visible réduite) → la fenêtre remonte au-dessus du clavier
  await clavierSimule(pg, 400);
  await ouvrirCase(pg, 'fuelTO');
  await pg.waitForSelector('#fuel-split-modal:not([hidden])');
  const fen = await pg.evaluate(() => { const r = document.querySelector('.fuel-split-modal-content').getBoundingClientRect(); return { focus: document.activeElement.id, haut: r.top, bas: r.bottom }; });
  verif('Clavier ouvert : curseur dans TOTAL', fen.focus, 'fuel-split-total');
  vrai('Clavier ouvert : fenêtre carburant entière au-dessus du clavier', fen.haut >= 0 && fen.bas <= 400, `haut ${fen.haut.toFixed(0)}, bas ${fen.bas.toFixed(0)} (clavier à 400)`);
  await pg.screenshot({ path: path.join(SORTIES, 'ecran-carburant-clavier.png') }); images.push('ecran-carburant-clavier.png');
  await pg.tap('#fuel-split-cancel-btn');
  await clavierSimule(pg, 0);
  c = await carburant(pg, 'fuelDep', { g: '1200', d: '1180' });
  verif('Carburant G 1200 + D 1180 → TOTAL calculé', c.totalAffiche, '2380');
  await carburant(pg, 'fuelArr', { total: '1500' });
  let tt = await textes(pg);
  verif('Carburant réel départ', tt.fuelDep, '2380');
  verif('Carburant réel arrivée (total direct)', tt.fuelArr, '1500');
  verif('Consommation réelle calculée', tt.consoReelle, '880');
  verif('Cases vertes : Patrick Hand violet (v1.51) + contour 0,9 pt', await style('fuelDep'), ['"Patrick Hand"', '#5b0a91', '#5b0a91']);
  await carburant(pg, 'fuelArr', { total: '2500' });
  tt = await textes(pg);
  verif('Arrivée > départ : case du milieu vide', tt.consoReelle, undefined);
  verif('Arrivée > départ : case entourée en orange', (await oranges(pg)).includes('consoReelle'), true);
  await carburant(pg, 'fuelArr', { total: '1150' });
  verif('Retour à la normale : orange retiré', (await oranges(pg)).includes('consoReelle'), false);
  // Effacer dans la fenêtre carburant
  await ouvrirCase(pg, 'altFuel');
  await pg.waitForSelector('#fuel-split-modal:not([hidden])');
  await pg.tap('#fuel-split-clear-btn');
  await pg.tap('#fuel-split-validate-btn');
  verif('Effacer le carburant dégagement → case vide et orange', (await oranges(pg)).includes('altFuel'), true);
  await carburant(pg, 'altFuel', { total: ATTENDU.altFuel });

  // PAX / POB
  tt = await textes(pg);
  verif('PAX vide : cadre et POB vides', [tt.paxTotal, tt.pob], [undefined, undefined]);
  await saisir(pg, 'pax', '0');
  tt = await textes(pg);
  verif('PAX 0 → cadre 2, POB 4', [tt.pax, tt.paxTotal, tt.pob], ['0', '2', '4']);
  await saisir(pg, 'pax', '3');
  tt = await textes(pg);
  verif('PAX 3 → cadre 5, POB 7', [tt.pax, tt.paxTotal, tt.pob], ['3', '5', '7']);
  verif('POB en rouge 48 pt', await pg.$eval('#calque-textes text[data-cle="pob"]', (e) => [e.getAttribute('fill'), (+e.getAttribute('font-size') * 595.32 / 827).toFixed(1)]), ['#e00000', '48.0']);

  // FRET
  await saisir(pg, 'fret', '250');
  verif('FRET simple', (await textes(pg)).fret, '250 kg');
  await saisir(pg, 'fret', '40 + 250');
  verif('FRET somme de 2', (await textes(pg)).fret, '40 + 250 = 290 kg');
  await saisir(pg, 'fret', '10+20+30');
  verif('FRET somme de 3', (await textes(pg)).fret, '10 + 20 + 30 = 60 kg');
  r = await saisir(pg, 'fret', '40 + abc');
  verif('FRET invalide refusé avec message', [r.ferme, await pg.isVisible('#saisie-erreur')], [false, true]);
  await pg.tap('#saisie-annuler');
  await saisir(pg, 'fret', '1200 + 3400 + 560');
  const fretL = await pg.$eval('#calque-textes text[data-cle="fret"]', (e) => ({ l: e.getBBox().width, pt: +e.getAttribute('font-size') * 595.32 / 827 }));
  vrai('FRET long rapetissé et tient dans 226 unités', fretL.pt < 24 && fretL.pt >= 10 && fretL.l <= 226.5, `${fretL.pt.toFixed(1)} pt, ${fretL.l.toFixed(1)} unités`);
  await saisir(pg, 'fret', '40 + 250');
  // F10 : clavier chiffres + bouton « + » inséré au curseur, sans fermer le clavier
  await ouvrirCase(pg, 'pax');
  await pg.waitForSelector('#dlg-saisie:not([hidden])');
  verif('F10 : pas de bouton « + » hors FRET', await pg.isVisible('#saisie-plus'), false);
  await pg.tap('#saisie-annuler');
  await ouvrirCase(pg, 'fret');
  await pg.waitForSelector('#dlg-saisie:not([hidden])');
  verif('F10 : FRET ouvre le clavier chiffres (inputmode numeric) et montre le bouton « + »', [await pg.$eval('#saisie-valeur', (i) => i.inputMode), await pg.isVisible('#saisie-plus')], ['numeric', true]);
  const etatSaisie = () => pg.evaluate(() => { const i = document.querySelector('#saisie-valeur'); return [i.value, i.selectionStart, i.selectionEnd, document.activeElement === i]; });
  await pg.fill('#saisie-valeur', '');
  await pg.keyboard.type('40');
  await pg.tap('#saisie-plus');
  verif('F10 : « + » ajouté au curseur, focus (clavier) gardé', await etatSaisie(), ['40 + ', 5, 5, true]);
  await pg.keyboard.type('250');
  verif('F10 : la frappe continue après le « + »', await etatSaisie(), ['40 + 250', 8, 8, true]);
  await clavierSimule(pg, 430);
  await pg.screenshot({ path: path.join(SORTIES, 'ecran-fret-plus.png') }); images.push('ecran-fret-plus.png');
  await clavierSimule(pg, 0);
  await pg.evaluate(() => { const i = document.querySelector('#saisie-valeur'); i.value = '40250'; i.setSelectionRange(2, 2); });
  await pg.waitForTimeout(800); // un clic souris juste après un toucher est ignoré (pas de double « + »)
  await pg.click('#saisie-plus');
  verif('F10 : « + » inséré au milieu (40|250), curseur juste après', await etatSaisie(), ['40 + 250', 5, 5, true]);
  await pg.tap('#saisie-valider');
  await pg.waitForSelector('#dlg-saisie', { state: 'hidden' });
  verif('F10 : 40 + 250 → « 40 + 250 = 290 kg »', (await textes(pg)).fret, '40 + 250 = 290 kg');

  // SLOT
  await saisir(pg, 'slot1', '1050');
  await saisir(pg, 'slot2', '1105');
  tt = await textes(pg);
  verif('SLOT haut / bas', [tt.slot1, tt.slot2], ['10|50', '11|05']);
  verif('SLOT en rouge', (await style('slot1'))[1], '#e00000');

  // Heures bloc (cases jaunes)
  await saisir(pg, 'blocDep', '1000');
  await saisir(pg, 'blocArr', '1112');
  verif('Bloc 10:00 → 11:12 = 1.2', (await textes(pg)).tempsBloc, '1|2');
  await saisir(pg, 'blocArr', '1118');
  verif('Bloc 10:00 → 11:18 = 1.3 (arrondi supérieur)', (await textes(pg)).tempsBloc, '1|3');
  await saisir(pg, 'blocDep', '2350');
  await saisir(pg, 'blocArr', '0108');
  verif('Bloc 23:50 → 01:08 (minuit) = 1.3', (await textes(pg)).tempsBloc, '1|3');
  await saisir(pg, 'blocArr', '');
  verif('Heure bloc effaçable : temps vide', (await textes(pg)).tempsBloc, undefined);
  await saisir(pg, 'blocDep', '1140');
  await saisir(pg, 'blocArr', '1258');
  verif('Valeur calculée non tapable (pas de case)', await pg.$$eval('#calque-zones rect[data-cle="tempsBloc"], #calque-zones rect[data-cle="pob"], #calque-zones rect[data-cle="consoReelle"]', (x) => x.length), 0);

  // Conservation après rechargement
  await pg.reload();
  await pg.waitForSelector('body[data-pret="1"]');
  tt = await textes(pg);
  verif('Après rechargement : étape, PAX, FRET, SLOT, bloc, carburant', [tt.etape, tt.pob, tt.fret, tt.slot1, tt.tempsBloc, tt.consoReelle], ['1', '7', '40 + 250 = 290 kg', '10|50', '1|3', '1230']);

  // ===== 2. Notes =====
  verif('Plus de bouton « Note »', await pg.$$eval('#btn-note', (x) => x.length), 0);
  const nbNotes = async () => (await geomNotes(pg)).length;
  // F7 : appui court ou défilement dans la zone blanche → rien
  let pz = await versEcran(pg, 300, 1000);
  await pg.mouse.click(pz.x, pz.y);
  await pg.waitForTimeout(700);
  verif('Appui court dans la zone blanche : aucune note', [await nbNotes(), await pg.$$eval('.editeur-note', (x) => x.length)], [0, 0]);
  await pg.mouse.move(pz.x, pz.y);
  await pg.mouse.down();
  for (let i = 1; i <= 4; i++) await pg.mouse.move(pz.x, pz.y - 25 * i);
  await pg.waitForTimeout(700);
  await pg.mouse.up();
  verif('Défilement (doigt qui bouge tout de suite) : aucune note', await nbNotes(), 0);
  await pg.mouse.wheel(0, 300);
  await pg.waitForTimeout(300);
  verif('Défilement à la molette : aucune note', await nbNotes(), 0);
  // F7 : appui long puis glisser → rectangle tracé, écriture ouverte
  await appuiLong(pg, { x: 60, y: 690 }, { x: 420, y: 760 });
  await pg.waitForSelector('.editeur-note');
  let notes = await geomNotes(pg);
  vrai('Appui long + glisser : rectangle tracé', notes.length === 1 && Math.abs(notes[0].x - 60) <= 2 && Math.abs(notes[0].y - 690) <= 2 && Math.abs(notes[0].l - 360) <= 2 && Math.abs(notes[0].h - 70) <= 2, JSON.stringify(notes));
  verif('Appui long + glisser : zone de texte ouverte avec le focus', await editeurActif(pg), true);
  verif('F5 : plus de lignes d’aide', await pg.evaluate(() => /Tracez un rectangle|Sélectionnez un ou plusieurs mots/.test(document.body.innerText)), false);
  await pg.keyboard.type('Bonjour le monde entier, voici une note fictive assez longue pour tester le retour automatique.');
  // styles mot par mot : « le monde » en gras rouge, « Bonjour » en 20 pt, « entier » souligné
  await selectionnerTexte(pg, 8, 16);
  await pg.click('#style-gras');
  await selectionnerTexte(pg, 8, 16);
  await pg.click('#style-couleurs .pastille[data-couleur="#e00000"]');
  await selectionnerTexte(pg, 0, 7);
  for (let i = 0; i < 3; i++) { await selectionnerTexte(pg, 0, 7); await pg.click('#style-plus'); }
  await selectionnerTexte(pg, 17, 23);
  await pg.click('#style-souligne');
  await pg.click('#note-termine');
  verif('Terminé : écriture fermée, note désélectionnée', [await pg.$$eval('.editeur-note', (x) => x.length), await pg.isHidden('#barre-note'), await pg.$$eval('.poignee-note', (x) => x.length)], [0, true, 0]);
  notes = await geomNotes(pg);
  verif('Note créée', notes.length, 1);
  const n1 = notes[0];
  let segs = await segmentsNote(pg, n1.id);
  const pt = (u) => +(u * 595.32 / 827).toFixed(1);
  const seg = (txt) => segs.find((s) => s.t.includes(txt));
  verif('Style : « Bonjour » en 20 pt', pt(seg('Bonjour').taille), 20);
  verif('Style : « le monde » gras rouge', [seg('le monde').gras, seg('le monde').couleur], [true, '#e00000']);
  verif('Style : le reste garde son style (bleu, 14 pt, normal)', [seg('voici').gras, seg('voici').couleur, pt(seg('voici').taille)], [false, '#0b2a8a', 14]);
  verif('Style : « entier » souligné', await pg.$$eval(`#calque-notes .note[data-id="${n1.id}"] rect:not(.note-fond)`, (x) => x.length) >= 1, true);
  const lignesY = [...new Set(segs.map((s) => s.y.toFixed(1)))];
  vrai('Retours à la ligne automatiques', lignesY.length >= 3, `${lignesY.length} lignes`);
  const deborde = await pg.$$eval(`#calque-notes .note[data-id="${n1.id}"] text`, (ts, n) => ts.some((t) => t.getBBox().x + t.getBBox().width > n.x + n.l + 1), n1);
  verif('Texte dans la largeur de la zone', deborde, false);
  vrai('Zone sous la fiche', n1.y >= 632 && n1.y + n1.h <= 1150, JSON.stringify(n1));

  // F7 : appui long sans bouger → note de taille standard à cet endroit, en écriture
  await appuiLong(pg, { x: 500, y: 900 });
  await pg.waitForSelector('.editeur-note');
  notes = await geomNotes(pg);
  const n2 = notes.find((n) => n.id !== n1.id);
  vrai('Appui long sans bouger : note standard 300 × 80 à l’endroit touché', n2 && Math.abs(n2.x - 500) <= 1.5 && Math.abs(n2.y - 900) <= 1.5 && n2.l === 300 && n2.h === 80, JSON.stringify(n2));
  verif('Appui long sans bouger : écriture ouverte (clavier)', await editeurActif(pg), true);
  // F8 : poignées (cadre bleu, 4 coins + « ✥ »), au moins 44 px
  const tailles = await pg.$$eval('#calque-poignees .poignee-note', (ds) => ds.map((d) => [d.dataset.coin, Math.round(d.getBoundingClientRect().width), Math.round(d.getBoundingClientRect().height)]));
  verif('Poignées : 4 coins + déplacement', tailles.map((t) => t[0]).sort(), ['deplacer', 'ne', 'nw', 'se', 'sw']);
  vrai('Poignées d’au moins 44 px', tailles.every((t) => t[1] >= 44 && t[2] >= 44), JSON.stringify(tailles));
  verif('Poignée ✥ au milieu du bord du haut', await pg.evaluate(() => { const d = document.querySelector('[data-coin="deplacer"]').getBoundingClientRect(); const e = document.querySelector('.editeur-note').getBoundingClientRect(); return [Math.round(d.left + d.width / 2 - (e.left + e.width / 2)), Math.round(d.top + d.height / 2 - e.top)]; }), [0, 0]);
  // F8 : note VIDE déplacée pendant l'écriture
  await glisserPoignee(pg, 'deplacer', -40, 30);
  notes = await geomNotes(pg);
  let n2b = notes.find((n) => n.id === n2.id);
  vrai('Note vide déplacée de −40 × +30 (écriture ouverte)', Math.abs(n2b.x - n2.x + 40) <= 1.5 && Math.abs(n2b.y - n2.y - 30) <= 1.5, JSON.stringify([n2, n2b]));
  verif('Note vide déplacée : écriture toujours ouverte', await editeurActif(pg), true);
  // F8 : pendant la saisie, texte et curseur conservés
  await pg.keyboard.type('Seconde note');
  await selectionnerTexte(pg, 3, 3);
  await glisserPoignee(pg, 'se', 40, 20);
  notes = await geomNotes(pg);
  n2b = notes.find((n) => n.id === n2.id);
  vrai('Pendant la saisie : redimensionnée par un coin (+40 × +20)', Math.abs(n2b.l - 340) <= 1.5 && Math.abs(n2b.h - 100) <= 1.5, `${n2b.l} × ${n2b.h}`);
  verif('Pendant la saisie : texte, focus et curseur conservés', [await texteEditeur(pg), await editeurActif(pg), await curseurEditeur(pg)], ['Seconde note', true, 3]);
  await glisserPoignee(pg, 'deplacer', 10, 0);
  await pg.keyboard.type('X');
  verif('Pendant la saisie : après un déplacement, la frappe continue au curseur', await texteEditeur(pg), 'SecXonde note');
  await pg.keyboard.press('Backspace');
  await pg.click('#note-termine');
  notes = await geomNotes(pg);
  n2b = notes.find((n) => n.id === n2.id);
  // F8 : toucher une note = sélection (poignées, sans clavier) ; toucher son texte = écrire ; ailleurs = désélectionner
  await toucherNote(pg, n2b);
  verif('Toucher une note : sélectionnée (poignées), sans écriture', [await pg.$$eval('.poignee-note', (x) => x.length), await pg.$$eval('.editeur-note', (x) => x.length), await pg.isVisible('#note-copier'), await pg.isVisible('#note-supprimer')], [5, 0, true, true]);
  await toucherNote(pg, n2b);
  verif('Toucher le texte d’une note sélectionnée : écriture', await editeurActif(pg), true);
  pz = await versEcran(pg, 700, 700);
  await pg.mouse.click(pz.x, pz.y);
  verif('Toucher ailleurs : désélection, sans nouvelle note', [await pg.$$eval('.editeur-note', (x) => x.length), await pg.$$eval('.poignee-note', (x) => x.length), await nbNotes()], [0, 0, 2]);
  // F8 : note REMPLIE déplacée (alignement sur la 1re note : traits verticaux et horizontaux, aimantation)
  await toucherNote(pg, n2b);
  const g1 = await glisserPoignee(pg, 'deplacer', n1.x + 3 - n2b.x, 0, { pendant: () => guidesAffiches(pg) });
  verif('Alignement vertical : trait en pointillés pendant le déplacement', g1.includes('v'), true);
  notes = await geomNotes(pg);
  n2b = notes.find((n) => n.id === n2.id);
  verif('Aimantation : bords gauches alignés', n2b.x, n1.x);
  const g2 = await glisserPoignee(pg, 'deplacer', 100, n1.y + 2 - n2b.y, { pendant: () => guidesAffiches(pg) });
  verif('Alignement horizontal : trait en pointillés', g2.includes('h'), true);
  notes = await geomNotes(pg);
  n2b = notes.find((n) => n.id === n2.id);
  verif('Aimantation : hauts alignés', n2b.y, n1.y);
  verif('Traits d’alignement effacés après le geste', (await guidesAffiches(pg)).length, 0);
  // Limites haute et basse
  await glisserPoignee(pg, 'deplacer', 0, -800);
  notes = await geomNotes(pg);
  n2b = notes.find((n) => n.id === n2.id);
  vrai('Limite haute : la note ne monte jamais sur la fiche (632, ou calée à côté par l’aimantation)', n2b.y >= 632 && n2b.y <= 632 + 8, `y = ${n2b.y}`);
  await glisserPoignee(pg, 'deplacer', 0, 800);
  notes = await geomNotes(pg);
  n2b = notes.find((n) => n.id === n2.id);
  verif('Limite basse : bas de la note à 1150', +(n2b.y + n2b.h).toFixed(1), 1150);
  // Redimensionnement d'une note remplie par un coin
  await glisserPoignee(pg, 'deplacer', 0, 1000 - n2b.y);
  notes = await geomNotes(pg);
  n2b = notes.find((n) => n.id === n2.id);
  await glisserPoignee(pg, 'se', 60, 40);
  notes = await geomNotes(pg);
  const n2c = notes.find((n) => n.id === n2.id);
  vrai('Redimensionnement par le coin : +60 × +40 (à 1 unité près)', Math.abs(n2c.l - n2b.l - 60) <= 1 && Math.abs(n2c.h - n2b.h - 40) <= 1, `${(n2c.l - n2b.l).toFixed(1)} × ${(n2c.h - n2b.h).toFixed(1)}`);
  await glisserPoignee(pg, 'se', 0, 500);
  notes = await geomNotes(pg);
  verif('Redimensionnement : jamais sous la limite basse', +(notes.find((n) => n.id === n2.id).y + notes.find((n) => n.id === n2.id).h).toFixed(1), 1150);

  // F6 : clavier ouvert → barre de mise en forme collée au-dessus du clavier, note visible ; aussi après défilement
  await clavierSimule(pg, 400);
  await toucherNote(pg, notes.find((n) => n.id === n2.id));
  if (!(await editeurActif(pg))) await toucherNote(pg, notes.find((n) => n.id === n2.id));
  await pg.waitForTimeout(150);
  const zoneVisible = () => pg.evaluate(() => {
    const b = document.getElementById('barre-note').getBoundingClientRect();
    const nav = document.getElementById('navigation').getBoundingClientRect();
    const e = document.querySelector('.editeur-note').getBoundingClientRect();
    return { barreHaut: b.top, barreBas: b.bottom, cache: document.getElementById('barre-note').hidden, navBas: nav.bottom, noteHaut: e.top, noteBas: Math.min(e.bottom, e.top + 40), styles: !document.getElementById('barre-note-edition').hidden };
  });
  let zv = await zoneVisible();
  vrai('Clavier ouvert : barre de mise en forme visible, collée au-dessus du clavier', !zv.cache && zv.styles && Math.abs(zv.barreBas - 400) <= 1, JSON.stringify(zv));
  vrai('Clavier ouvert : note en écriture visible entre la barre de navigation et la barre de mise en forme', zv.noteHaut >= zv.navBas && zv.noteBas <= zv.barreHaut, JSON.stringify(zv));
  await pg.screenshot({ path: path.join(SORTIES, 'ecran-note-clavier.png') }); images.push('ecran-note-clavier.png');
  await pg.evaluate(() => { document.getElementById('scene').scrollTop -= 250; });
  await pg.waitForTimeout(100);
  zv = await zoneVisible();
  vrai('Après défilement : barre de mise en forme toujours visible au-dessus du clavier', !zv.cache && Math.abs(zv.barreBas - 400) <= 1 && zv.barreHaut > zv.navBas, JSON.stringify(zv));
  await pg.keyboard.type(' ');
  await pg.waitForTimeout(100);
  zv = await zoneVisible();
  vrai('En écrivant : la note revient d’elle-même entre les deux barres', zv.noteHaut >= zv.navBas && zv.noteBas <= zv.barreHaut, JSON.stringify(zv));
  await pg.keyboard.press('Backspace');
  await pg.click('#note-termine');
  await clavierSimule(pg, 0);

  // Capture écran de la page complète (fiche + notes) avant d'aller plus loin
  await pg.click('#note-termine').catch(() => {});
  await pg.evaluate(() => { document.getElementById('scene').scrollTop = 0; });
  const page = await pg.$('#page');
  await page.screenshot({ path: path.join(SORTIES, 'ecran-page-complete.png') }); images.push('ecran-page-complete.png');

  // Copier / coller sur une autre fiche, puis sur toutes
  await pg.setInputFiles('#choix-fichiers', await fauxLog(pg, { dep: 'AAAA', arr: 'BBBB', date: 'Dec 31, 2099', etd: '0830' }));
  await pg.waitForFunction(() => document.querySelector('#indication').textContent === 'Étape 2 / 2');
  await pg.setInputFiles('#choix-fichiers', await fauxLog(pg, { dep: 'CCCC', arr: 'DDDD', date: 'Jan 1, 2000', etd: '0700' }));
  await pg.waitForFunction(() => document.querySelector('#indication').textContent === 'Étape 1 / 3');
  await pg.tap('#btn-suiv'); // retour sur la fiche du log d'exemple (2 / 3)
  verif('Fiche du log d\u2019exemple en 2e position (tri par date)', await indication(pg), 'Étape 2 / 3');
  const avant = await geomNotes(pg);
  const src = avant.find((n) => n.id === n1.id);
  const p = await versEcran(pg, src.x + 20, src.y + 8);
  await pg.mouse.click(p.x, p.y);
  await pg.waitForSelector('#barre-note:not([hidden])');
  await pg.click('#note-copier');
  await pg.tap('#btn-suiv');
  verif('Bouton Coller visible', await pg.isVisible('#btn-coller'), true);
  await pg.click('#btn-coller');
  let collees = await geomNotes(pg);
  verif('Coller : même endroit, même taille', collees.map((n) => [n.x, n.y, n.l, n.h]), [[src.x, src.y, src.l, src.h]]);
  const segsCol = await segmentsNote(pg, collees[0].id);
  verif('Coller : même texte et mêmes styles', segsCol.map((s) => [s.t, s.gras, s.couleur, s.taille.toFixed(2)]), segs.map((s) => [s.t, s.gras, s.couleur, s.taille.toFixed(2)]));
  await pg.click('#btn-coller-toutes');
  const nb = [];
  for (let i = 0; i < 3; i++) {
    await pg.evaluate((i) => { while (document.querySelector('#btn-prec') && !document.querySelector('#btn-prec').disabled) document.querySelector('#btn-prec').click(); for (let k = 0; k < i; k++) document.querySelector('#btn-suiv').click(); }, i);
    nb.push((await geomNotes(pg)).length);
  }
  verif('Coller sur toutes les fiches (notes par fiche)', nb, [1, 3, 2]);
  // Suppression (confirmation dans l'appli)
  await pg.evaluate(() => { document.querySelector('#btn-prec').click(); });
  verif('Fiche 2 / 3', await indication(pg), 'Étape 2 / 3');
  let liste = await geomNotes(pg);
  const aSuppr = liste[liste.length - 1];
  const ps = await versEcran(pg, aSuppr.x + aSuppr.l - 10, aSuppr.y + aSuppr.h - 6);
  await pg.mouse.click(ps.x, ps.y);
  await pg.click('#note-supprimer');
  await pg.waitForSelector('#dlg-confirmer:not([hidden])');
  await pg.tap('#confirmer-oui');
  await attendre(pg, (n) => document.querySelectorAll('#calque-notes .note').length === n, liste.length - 1);
  verif('Suppression d\u2019une note', (await geomNotes(pg)).length, liste.length - 1);
  await pg.waitForTimeout(800); // fin de l'enregistrement sur l'iPad
  // Conservation après rechargement
  const avantReload = await geomNotes(pg);
  await pg.reload();
  await pg.waitForSelector('body[data-pret="1"]');
  await pg.tap('#btn-suiv');
  verif('Notes conservées après rechargement', (await geomNotes(pg)).map((n) => [n.x, n.y, n.l, n.h]), avantReload.map((n) => [n.x, n.y, n.l, n.h]));

  // ===== 3. PDF : positions mesurées, notes identiques à l'écran =====
  let pdf = await telechargerPdf(pg, 'test-3-fiches.pdf');
  verif('PDF 3 fiches : 2 feuilles A4 paysage', pdf.info, { pages: 2, tailles: [[841.92, 595.32], [841.92, 595.32]] });
  await rendrePdf(nav, BASE, pdf.octets, path.join(SORTIES, 'pdf-3-fiches-p1.png'), 1, 2); images.push('pdf-3-fiches-p1.png');
  await rendrePdf(nav, BASE, pdf.octets, path.join(SORTIES, 'pdf-3-fiches-p2.png'), 2, 2); images.push('pdf-3-fiches-p2.png');
  // Mesure : la fiche n° 2 (log d'exemple, toutes cases remplies) est à droite de la feuille 1.
  const ECH = 3;
  await mesurerPositions(pg, { vrai, echec: () => { ko++; }, fichier: path.join(SORTIES, 'mesures-positions.txt') });

  // Notes : même position à l'écran et dans le PDF (boîte de l'encre, en unités 827)
  await pg.evaluate(() => { const b = document.querySelector('#btn-suiv'); if (!b.disabled) b.click(); });
  await pg.evaluate(() => { document.querySelector('#btn-prec').click(); });
  verif('Fiche 2 / 3 pour la comparaison écran / PDF', await indication(pg), 'Étape 2 / 3');
  const comp = await pg.evaluate(async ([b64, ECH]) => {
    const fiche = await import('./js/fiche.js');
    const imp = await import('./js/impression.js');
    const notesMod = await import('./js/notes.js');
    const tous = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => { const q = r.result.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); }; });
    const f = tous.find((x) => x.fuelDep);
    const note = f.notes.reduce((a, b) => (a.y <= b.y ? a : b));
    // PDF (fiche 2 = moitié droite de la feuille 1)
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const pxU = ECH * imp.K * fiche.S;
    const off = img.width / 2;
    const encre = (lire, X0, Y0, X1, Y1) => {
      let t = 1e9, b = -1, l = 1e9, r = -1;
      for (let yy = Y0; yy <= Y1; yy++) for (let xx = X0; xx <= X1; xx++) {
        const [R, G, B] = lire(xx, yy);
        if (R + G + B < 600 && !(Math.abs(R - 154) < 30 && Math.abs(G - 166) < 30 && Math.abs(B - 194) < 30)) { t = Math.min(t, yy); b = Math.max(b, yy); l = Math.min(l, xx); r = Math.max(r, xx); }
      }
      return [l, t, r, b];
    };
    const d = x.getImageData(0, 0, c.width, c.height).data;
    const lirePdf = (xx, yy) => { const i = (yy * c.width + xx) * 4; return [d[i], d[i + 1], d[i + 2]]; };
    const ePdf = encre(lirePdf, Math.floor(off + note.x * pxU) + 2, Math.floor(note.y * pxU) + 2, Math.ceil(off + (note.x + note.l) * pxU) - 2, Math.ceil((note.y + note.h) * pxU) - 2)
      .map((v, i) => +(((i % 2 === 0 ? v - off : v)) / pxU).toFixed(1));
    return { note: { x: note.x, y: note.y, l: note.l, h: note.h }, ePdf };
  }, [fs.readFileSync(path.join(SORTIES, 'pdf-3-fiches-p1.png')).toString('base64'), 2]);
  // Écran : capture de la zone de la note, même méthode
  const clip = await pg.evaluate((n) => {
    const svg = document.getElementById('fiche');
    document.getElementById('scene').scrollTop = 0;
    const el = document.querySelector('#calque-notes .note'); el.scrollIntoView({ block: 'center' });
    const m = svg.getScreenCTM();
    const a = svg.createSVGPoint(); a.x = n.x; a.y = n.y;
    const b = svg.createSVGPoint(); b.x = n.x + n.l; b.y = n.y + n.h;
    const pa = a.matrixTransform(m), pb = b.matrixTransform(m);
    return { x: pa.x, y: pa.y, width: pb.x - pa.x, height: pb.y - pa.y, k: (pb.x - pa.x) / n.l };
  }, comp.note);
  const cap = await pg.screenshot({ clip: { x: clip.x, y: clip.y, width: clip.width, height: clip.height } });
  fs.writeFileSync(path.join(SORTIES, 'ecran-note.png'), cap); images.push('ecran-note.png');
  const eEcran = await pg.evaluate(async ([b64, n, k]) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    const kk = img.width / n.l; // pixels par unité dans la capture
    let t = 1e9, b = -1, l = 1e9, r = -1;
    for (let yy = 3; yy < c.height - 3; yy++) for (let xx = 3; xx < c.width - 3; xx++) {
      const i = (yy * c.width + xx) * 4; const R = d[i], G = d[i + 1], B = d[i + 2];
      if (R + G + B < 600 && !(Math.abs(R - 154) < 30 && Math.abs(G - 166) < 30 && Math.abs(B - 194) < 30)) { t = Math.min(t, yy); b = Math.max(b, yy); l = Math.min(l, xx); r = Math.max(r, xx); }
    }
    return [l, t, r, b].map((v, i) => +((v / kk) + (i % 2 === 0 ? n.x : n.y)).toFixed(1));
  }, [cap.toString('base64'), comp.note, clip.k]);
  const ecartMax = Math.max(...comp.ePdf.map((v, i) => Math.abs(v - eEcran[i])));
  vrai('Note : même position à l\u2019écran et dans le PDF (écart ≤ 2 unités)', ecartMax <= 2, `PDF ${JSON.stringify(comp.ePdf)} / écran ${JSON.stringify(eEcran)}`);
  // Image PDF de la page complète de la fiche n° 2 (avec notes)
  await decouperPng(nav, path.join(SORTIES, 'pdf-3-fiches-p1.png'), path.join(SORTIES, 'pdf-page-complete.png'), 0.5, 0, 0.5, 1); images.push('pdf-page-complete.png');

  // ===== 4. Carnet de vol (faux NAS local) =====
  await pg.tap('#btn-carnet');
  await pg.waitForSelector('#dlg-carnet:not([hidden])');
  verif('Sans réglages : bouton Envoyer grisé', await pg.isDisabled('#carnet-envoyer'), true);
  vrai('Sans réglages : message', /Réglez/.test(await pg.textContent('#carnet-etat')));
  await pg.tap('#carnet-fermer');
  verif('Aucune requête au NAS sans réglages', FAUX_NAS.requetes.length, 0);
  await menu(pg, '#btn-reglages');
  await pg.evaluate((a) => { window.__adresseNasTest = a; }, BASE + 'faux-nas'); /* v1.37 : adresse du NAS intégrée (faux NAS) */
  await pg.fill('#reglage-cle', FAUX_NAS.cle);
  verif('Réglages : saisie masquée (v1.37 : clé seule)', await pg.$$eval('#reglage-cle', (x) => x.map((i) => i.type)), ['password']);
  await pg.tap('#reglages-enregistrer');
  await pg.waitForTimeout(800);
  verif('v1.9 : réglages enregistrés sans Tester → aucun appel au NAS', FAUX_NAS.requetes.length, 0);
  vrai('v1.9 : « touche Tester » demandé', /Touche Tester/.test(await pg.textContent('#message')), await pg.textContent('#message'));
  await menu(pg, '#btn-reglages');
  vrai('v1.9 : réglages « pas encore testée »', /pas encore testée/.test(await pg.textContent('#reglages-etat')), await pg.textContent('#reglages-etat'));
  await pg.tap('#reglages-tester');
  await attendre(pg, () => document.querySelector('#reglages-test').textContent === 'Connexion OK');
  await attendre(pg, () => (JSON.parse(localStorage.getItem('fsv-carnet-missions') || '{}').missions || []).length > 0);
  verif('Tester (un POST « test ») puis liste des missions lue (GET, sans données de vol)', FAUX_NAS.requetes.map((q) => [q.methode, q.action, q.corps]), [['POST', 'test', ''], ['GET', 'missions-liste', '']]);
  if (await pg.isVisible('#dlg-reglages')) await pg.tap('#reglages-fermer');
  // Fiche sans heures bloc → bouton grisé
  await pg.tap('#btn-suiv');
  await pg.tap('#btn-carnet');
  await pg.waitForSelector('#dlg-carnet:not([hidden])');
  verif('Champs manquants : bouton grisé', await pg.isDisabled('#carnet-envoyer'), true);
  const msgManque = await pg.textContent('#carnet-etat');
  vrai('Champs manquants : listés', /heure bloc départ/.test(msgManque) && /avion/.test(msgManque), msgManque);
  await pg.tap('#carnet-fermer');
  // Fiche complète (log d'exemple)
  await pg.tap('#btn-prec');
  await pg.tap('#btn-carnet');
  await pg.waitForSelector('#dlg-carnet:not([hidden])');
  verif('Défauts : CdB, IFR, 1 approche, 1 atterrissage', [
    await pg.$eval('#carnet-fonction .actif', (b) => b.dataset.v), await pg.$eval('#carnet-regles .actif', (b) => b.dataset.v),
    await pg.inputValue('#carnet-approches'), await pg.inputValue('#carnet-atterrissages')], ['CDB', 'IFR', '1', '1']);
  verif('Sans avion : bouton grisé', await pg.isDisabled('#carnet-envoyer'), true);
  await pg.fill('#carnet-avion', 'M999');
  verif('Avion : « M » fixe + numéro', await pg.inputValue('#carnet-avion'), '999');
  await pg.fill('#carnet-copi', 'abé');
  verif('Copi : trigramme en majuscules', await pg.inputValue('#carnet-copi'), 'ABE');
  await pg.tap('#carnet-regles button[data-v="VFR"]');
  verif('VFR → 0 approche', await pg.inputValue('#carnet-approches'), '0');
  await pg.tap('#carnet-regles button[data-v="IFR"]');
  verif('IFR → 1 approche', await pg.inputValue('#carnet-approches'), '1');
  await pg.tap('#carnet-fonction button[data-v="TRI"]');
  await pg.tap('#carnet-mission');
  await pg.fill('#carnet-mission', 'fictive b');
  await pg.dispatchEvent('#carnet-mission', 'input');
  verif('Mission : recherche dans la liste', await pg.$$eval('#carnet-missions-liste button', (b) => b.map((x) => x.textContent)), ['Mission fictive B']);
  await pg.click('#carnet-missions-liste button');
  verif('Mission choisie', await pg.inputValue('#carnet-mission'), 'Mission fictive B');
  vrai('Date de mise à jour de la liste affichée', /3 mission\(s\), liste du/.test(await pg.textContent('#carnet-missions-etat')));
  verif('Aucun envoi de vol avant l\u2019appui sur le bouton', FAUX_NAS.requetes.filter((q) => q.methode === 'POST' && q.action !== 'test').length, 0);
  verif('Bouton Envoyer actif', await pg.isDisabled('#carnet-envoyer'), false);
  await pg.tap('#carnet-envoyer');
  await attendre(pg, () => /Carnet de vol/.test(document.querySelector('#carnet-etat').textContent) && !/Envoi/.test(document.querySelector('#carnet-etat').textContent));
  verif('Envoi OK : message', await pg.textContent('#carnet-etat'), 'Vol envoyé au Carnet de vol');
  verif('F27 : envoi confirmé → fenêtre fermée, message dans la barre grise', [await pg.isHidden('#dlg-carnet'), await pg.textContent('#message')], [true, 'Vol envoyé au Carnet de vol']);
  const idAttendu = `fiche-${ATTENDU.date.split('/').reverse().join('')}-${ATTENDU.dep}-${ATTENDU.arr}-${ATTENDU.etd}`;
  const vol = FAUX_NAS.vols[idAttendu];
  vrai('Envoi OK : id stable fiche-AAAAMMJJ-DEP-ARR-HHMM', !!vol, Object.keys(FAUX_NAS.vols).join(','));
  if (vol) {
    const { exporteLe, ...reste } = vol;
    vrai('exporteLe au format ISO UTC', /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(exporteLe), exporteLe);
    verif('Contenu du vol envoyé', reste, {
      format: 'carnet-vol-npf', version: 2, id: idAttendu, date: ATTENDU.date.split('/').reverse().join('-'),
      blocDepart: '11:40', blocArrivee: '12:58', blocArriveeJ1: false, nomAvion: 'M999', depart: ATTENDU.dep, arrivee: ATTENDU.arr,
      copilote: 'ABE', atterrissages: 1, source: 'fiche-suivi-vol', regles: 'IFR', fonction: 'INST', approches: 1, mission: 'Mission fictive B',
    });
  }
  const post = FAUX_NAS.requetes.filter((q) => q.methode === 'POST' && q.action !== 'test');
  verif('En-têtes : clé X-Carnet-Cle, action vol-depot', [post.length, post[0] && post[0].action, post[0] && post[0].cle === FAUX_NAS.cle], [1, 'vol-depot', true]);
  vrai('Marque « envoyé le … » sur la fiche', /envoyé le/.test(await pg.textContent('#marque-carnet')));
  await pg.tap('#btn-carnet');
  await pg.waitForSelector('#dlg-carnet:not([hidden])');
  await pg.tap('#carnet-envoyer');
  await attendre(pg, () => /remplacé/.test(document.querySelector('#carnet-etat').textContent));
  verif('2e envoi du même vol : remplacé', await pg.textContent('#carnet-etat'), 'Vol remplacé dans le Carnet de vol');
  verif('2e envoi : même id, un seul vol au Carnet', Object.keys(FAUX_NAS.vols).length, 1);
  verif('F27 : 2e envoi → fenêtre fermée, « Vol remplacé » dans la barre', [await pg.isHidden('#dlg-carnet'), await pg.textContent('#message')], [true, 'Vol remplacé dans le Carnet de vol']);
  // NAS éteint
  await pg.tap('#btn-carnet');
  await pg.waitForSelector('#dlg-carnet:not([hidden])');
  FAUX_NAS.mode = 'eteint';
  await pg.tap('#carnet-envoyer');
  await attendre(pg, () => /ne répond pas/.test(document.querySelector('#carnet-etat').textContent));
  vrai('NAS éteint : « Le NAS ne répond pas, réessaie plus tard »', /Le NAS ne répond pas, réessaie plus tard/.test(await pg.textContent('#carnet-etat')));
  verif('NAS éteint : bouton Réessayer', await pg.isVisible('#carnet-reessayer'), true);
  verif('F27 : NAS éteint → la fenêtre reste ouverte', await pg.isVisible('#dlg-carnet'), true);
  FAUX_NAS.mode = 'ok';
  await pg.tap('#carnet-reessayer');
  await attendre(pg, () => /remplacé/.test(document.querySelector('#carnet-etat').textContent));
  verif('Réessayer après retour du NAS', await pg.textContent('#carnet-etat'), 'Vol remplacé dans le Carnet de vol');
  verif('F27 : Réessayer réussi → fenêtre fermée', await pg.isHidden('#dlg-carnet'), true);
  // Clé refusée
  const bonneCle = FAUX_NAS.cle;
  FAUX_NAS.cle = 'autre-cle-fictive'; // la clé testée n'est plus acceptée par le NAS
  await pg.tap('#btn-carnet');
  // (la synchro ou la liste des missions peut voir le refus la première : Envoyer est alors déjà grisé, F29)
  await pg.evaluate(() => { const b = document.querySelector('#carnet-envoyer'); if (!b.disabled) b.click(); });
  await attendre(pg, () => /Clé refusée/.test(document.querySelector('#carnet-etat').textContent));
  vrai('Clé refusée : message', /Clé refusée : corrige-la/.test(await pg.textContent('#carnet-etat')), await pg.textContent('#carnet-etat'));
  verif('F27 : clé refusée → la fenêtre reste ouverte', await pg.isVisible('#dlg-carnet'), true);
  await pg.tap('#carnet-fermer');
  FAUX_NAS.cle = bonneCle;
  vrai('v1.9 : clé refusée → Envoyer grisé tant que Tester n’a pas réussi', await (async () => { await pg.tap('#btn-carnet'); const g = await pg.isDisabled('#carnet-envoyer'); await pg.tap('#carnet-fermer'); return g; })());
  await menu(pg, '#btn-reglages');
  await pg.tap('#reglages-tester');
  await attendre(pg, () => document.querySelector('#reglages-test').textContent === 'Connexion OK');
  if (await pg.isVisible('#dlg-reglages')) await pg.tap('#reglages-fermer');
  // Avion, copi et mission gardés pour la fiche suivante
  await pg.tap('#btn-suiv');
  await pg.tap('#btn-carnet');
  verif('Fiche suivante : avion, copi et mission repris', [await pg.inputValue('#carnet-avion'), await pg.inputValue('#carnet-copi'), await pg.inputValue('#carnet-mission')], ['999', 'ABE', 'Mission fictive B']);
  await pg.tap('#carnet-fermer');
  // Ancienne version du NAS (action inconnue)
  FAUX_NAS.mode = 'ancien';
  await pg.tap('#btn-carnet');
  await attendre(pg, () => /indisponible/.test(document.querySelector('#carnet-missions-etat').textContent));
  vrai('Ancien NAS : « Liste des missions indisponible », saisie libre', /indisponible/.test(await pg.textContent('#carnet-missions-etat')));
  await pg.fill('#carnet-mission', 'Libellé nouveau fictif');
  await pg.dispatchEvent('#carnet-mission', 'input');
  verif('Saisie libre d\u2019une mission', await pg.inputValue('#carnet-mission'), 'Libellé nouveau fictif');
  await pg.tap('#carnet-fermer');
  FAUX_NAS.mode = 'ok';
  // F2 : erreurs du NAS v6 (HTTP 200 + code) traduites en messages clairs
  await pg.tap('#btn-prec');
  for (const [mode, motif, nom] of [['erreur-403', /origine non autorisée/, '403 origine'], ['erreur-405', /méthode/, '405 méthode'], ['erreur-500', /stockage/, '500 stockage']]) {
    FAUX_NAS.mode = mode;
    await pg.tap('#btn-carnet');
    await pg.waitForSelector('#dlg-carnet:not([hidden])');
    await pg.tap('#carnet-envoyer');
    await attendre(pg, () => !/Envoi au Carnet/.test(document.querySelector('#carnet-etat').textContent) && /NAS/.test(document.querySelector('#carnet-etat').textContent));
    const m = await pg.textContent('#carnet-etat');
    vrai(`Erreur ${nom} : message clair`, motif.test(m), m);
    await pg.tap('#carnet-fermer');
  }
  FAUX_NAS.mode = 'ok';
  verif('Envois de vol = appuis sur le bouton (2 + 1 réessai + 1 clé refusée + 1 éteint + 3 erreurs)', FAUX_NAS.requetes.filter((q) => q.methode === 'POST' && q.action === 'vol-depot').length, 8);
  verif('Tester = 2 POST « test » (réglages, puis après la clé refusée)', FAUX_NAS.requetes.filter((q) => q.methode === 'POST' && q.action === 'test').length, 2);
  verif('Tous les appels au NAS avec « &v=2 » (test, missions-liste et vol-depot)', [...new Set(FAUX_NAS.requetes.map((q) => `${q.action}:${q.v2}`))].sort(), ['missions-liste:true', 'test:true', 'vol-depot:true']);
  const sansV2 = await pg.evaluate(async ([u, c]) => { const r = await fetch(u, { headers: { 'X-Carnet-Cle': c } }); return [r.status, (r.headers.get('content-type') || '').split(';')[0]]; }, [BASE + 'faux-nas/carnet.php?action=missions-liste', FAUX_NAS.cle]);
  verif('Faux NAS : appel sans « v=2 » refusé (vrai 401 en HTML, comme le serveur web du NAS)', sansV2, [401, 'text/html']);
  FAUX_NAS.requetes.pop();
  await pg.tap('#btn-suiv');
  vrai('Requêtes GET sans donnée de vol', FAUX_NAS.requetes.filter((q) => q.methode === 'GET').every((q) => q.corps === '' && q.action === 'missions-liste'));
  verif('Carnet jamais imprimé : rien du volet dans le SVG de la fiche', await pg.$$eval('#fiche text', (ts) => ts.some((t) => /M999|ABE|Mission fictive/.test(t.textContent))), false);

  // ===== 5. PDF 1 et 2 fiches, suppression, portrait, nouvelle journée =====
  await pg.tap('#btn-supprimer');
  await pg.tap('#corbeille-fiche'); // v1.10 : corbeille à trois choix
  await pg.waitForSelector('#dlg-confirmer:not([hidden])');
  await pg.tap('#confirmer-non');
  verif('Suppression annulée', await indication(pg), 'Étape 3 / 3');
  await pg.tap('#btn-supprimer');
  await pg.tap('#corbeille-fiche'); // v1.10 : corbeille à trois choix
  await pg.tap('#confirmer-oui');
  await attendre(pg, () => document.querySelector('#indication').textContent === 'Étape 2 / 2');
  verif('Fiche supprimée', await indication(pg), 'Étape 2 / 2');
  pdf = await telechargerPdf(pg, 'test-2-fiches.pdf');
  verif('PDF 2 fiches : 1 feuille A4 paysage', pdf.info, { pages: 1, tailles: [[841.92, 595.32]] });
  await rendrePdf(nav, BASE, pdf.octets, path.join(SORTIES, 'pdf-2-fiches-p1.png'), 1, 2); images.push('pdf-2-fiches-p1.png');
  await pg.tap('#btn-prec');
  await pg.tap('#btn-supprimer');
  await pg.tap('#corbeille-fiche'); // v1.10 : corbeille à trois choix
  await pg.tap('#confirmer-oui');
  await attendre(pg, () => document.querySelector('#indication').textContent === 'Étape 1 / 1');
  pdf = await telechargerPdf(pg, 'test-1-fiche.pdf');
  verif('PDF 1 fiche : 1 feuille A4 paysage', pdf.info, { pages: 1, tailles: [[841.92, 595.32]] });
  await rendrePdf(nav, BASE, pdf.octets, path.join(SORTIES, 'pdf-1-fiche-p1.png'), 1, 2); images.push('pdf-1-fiche-p1.png');
  const blanc = await pg.evaluate(async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const d = x.getImageData(Math.ceil(img.width / 2) + 2, 0, Math.floor(img.width / 2) - 2, img.height).data;
    for (let i = 0; i < d.length; i += 4) if (d[i] < 250 || d[i + 1] < 250 || d[i + 2] < 250) return false;
    return true;
  }, fs.readFileSync(path.join(SORTIES, 'pdf-1-fiche-p1.png')).toString('base64'));
  verif('Nombre impair : moitié droite de la dernière feuille blanche', blanc, true);
  await pg.screenshot({ path: path.join(SORTIES, 'ecran-paysage.png') }); images.push('ecran-paysage.png');
  await pg.setViewportSize({ width: 810, height: 1080 });
  await pg.waitForTimeout(500); // la page se recalcule après la rotation
  await pg.screenshot({ path: path.join(SORTIES, 'ecran-portrait.png') }); images.push('ecran-portrait.png');
  vrai('Portrait : fiche entière dans la largeur de l\u2019écran', await pg.$eval('#fiche', (s) => s.getBoundingClientRect().right <= innerWidth + 0.5), await pg.$eval('#fiche', (s) => `${Math.round(s.getBoundingClientRect().right)} / ${innerWidth}`));
  vrai('Portrait : fiche affichée sur toute la largeur', await pg.$eval('#fiche', (s) => s.getBoundingClientRect().width > 760));
  const barreP = await pg.evaluate(() => {
    const d = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return r.right <= innerWidth + 0.5 && r.left >= 0 && r.width > 0; };
    return { corbeille: d('#btn-supprimer'), menu: d('#btn-menu'), log: d('#btn-log'), pageLarge: document.documentElement.scrollWidth <= innerWidth + 1,
      visibles: [...document.querySelectorAll('#navigation > *')].filter((e) => !e.hidden && e.offsetWidth).map((e) => e.id) };
  });
  vrai('Portrait (Coller affichés) : la barre ne déborde pas, corbeille et ☰ visibles', barreP.corbeille && barreP.menu && barreP.log && barreP.pageLarge, JSON.stringify(barreP));

  await menu(pg, '#btn-nouvelle');
  await pg.waitForSelector('#dlg-confirmer:not([hidden])');
  await pg.tap('#confirmer-oui');
  await attendre(pg, () => document.querySelector('#indication').textContent === 'Aucune fiche');
  verif('Nouvelle journée : tout effacé', await indication(pg), 'Aucune fiche');
  verif('Aucune fenêtre alert/confirm du navigateur', fenetres, []);
  await ctx.close();

  // ===== 6. Hors ligne (service worker) =====
  FAUX_NAS.requetes.length = 0;
  FAUX_SYNC.remettre();

  const ctx2 = await nav.newContext({ ...IPAD, serviceWorkers: 'allow' });
  await surveiller(ctx2);
  const pg2 = await ctx2.newPage();
  pg2.on('pageerror', (e) => {
    // Demande au faux NAS coupée par le passage hors ligne / le rechargement : WebKit la signale comme erreur de page
    // (« due to access control checks ») alors que l'appli l'attrape (NAS injoignable). Notée, pas comptée.
    if (/faux-nas\/.*due to access control checks/.test(e.message)) { console.log('note : demande au faux NAS coupée par le rechargement hors ligne :', e.message); return; }
    ko++; console.log('KO  erreur JavaScript (hors ligne) :', e.message);
  });
  await pg2.goto(BASE);
  await pg2.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  // réglages + liste des missions lue une fois en ligne
  await pg2.evaluate(async ([a, c]) => { localStorage.setItem('fsv-carnet-reglages', JSON.stringify({ adresse: a, cle: c })); (await import('./js/carnet.js')).noterTestReussi(a, c); }, [BASE + 'faux-nas', FAUX_NAS.cle]);
  const sw = await pg2.evaluate(async () => {
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(null), 15000))]);
    if (!reg) return 'pas de service worker';
    const cles = await caches.keys();
    const c = await caches.open(cles.find((k) => k.startsWith('fiche-suivi-vol-')));
    return { cache: cles.find((k) => k.startsWith('fiche-suivi-vol-')), n: (await c.keys()).length };
  });
  verif('Service worker : nouveau cache v' + VERSION, sw.cache, 'fiche-suivi-vol-v' + VERSION);
  const nbSw = (/const FICHIERS = \[([\s\S]*?)\];/.exec(fs.readFileSync(path.join(RACINE, 'sw.js'), 'utf8'))[1].match(/'[^']+'/g) || []).length;
  verif('Service worker : tous les fichiers en cache', sw.n, nbSw);
  await pg2.reload();
  await pg2.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  await attendre(pg2, () => (JSON.parse(localStorage.getItem('fsv-carnet-missions') || '{}').missions || []).length === 3);
  await ctx2.setOffline(true);
  await pg2.reload();
  await pg2.waitForSelector('body[data-pret="1"]', { timeout: 15000 });
  verif('Hors ligne : l\u2019appli démarre', await pg2.textContent('#version'), 'v' + VERSION);
  await pg2.setInputFiles('#choix-fichiers', LOG);
  await pg2.waitForFunction(() => document.querySelector('#indication').textContent.startsWith('Étape'), null, { timeout: 15000 });
  verif('Hors ligne : import d\u2019un log', (await textes(pg2)).nm, ATTENDU.nm);
  verif('Hors ligne : polices chargées', await pg2.evaluate(() => document.fonts.check('30px "Patrick Hand"') && document.fonts.check('22px "Black Ops One"')), true);
  await pg2.tap('#btn-carnet');
  await attendre(pg2, () => /3 mission/.test(document.querySelector('#carnet-missions-etat').textContent));
  vrai('Hors ligne : liste des missions gardée sur l\u2019iPad', /3 mission\(s\)/.test(await pg2.textContent('#carnet-missions-etat')));
  await pg2.tap('#carnet-fermer');
  const p2 = await telechargerPdf(pg2, 'test-hors-ligne.pdf');
  verif('Hors ligne : création du PDF', p2.info.pages, 1);
  await ctx2.close();

  // ===== 7. Numéro d'étape automatique (F9) =====
  FAUX_SYNC.remettre();

  const ctx3 = await nav.newContext({ ...IPAD, serviceWorkers: 'block' });
  await surveiller(ctx3);
  const pg3 = await ctx3.newPage();
  pg3.on('pageerror', (e) => { ko++; console.log('KO  erreur JavaScript (étapes) :', e.message); });
  await pg3.goto(BASE);
  await pg3.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  const [jj, mm, aaaa] = ATTENDU.date.split('/');
  const dateLog = `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+mm - 1]} ${+jj}, ${aaaa}`;
  // Liste [départ, étape] de toutes les fiches, dans l'ordre affiché.
  const etapes = async () => {
    await pg3.evaluate(() => { while (!document.querySelector('#btn-prec').disabled) document.querySelector('#btn-prec').click(); });
    const out = [];
    for (;;) {
      const t = await textes(pg3);
      out.push([t.dep, t.etape]);
      if (await pg3.isDisabled('#btn-suiv')) break;
      await pg3.evaluate(() => document.querySelector('#btn-suiv').click());
    }
    return out;
  };
  const importer3 = async (fichier, n) => {
    await pg3.setInputFiles('#choix-fichiers', fichier);
    await pg3.waitForFunction((n) => new RegExp(`/ ${n}$`).test(document.querySelector('#indication').textContent), n);
  };
  // Import dans le désordre : vol du soir, log d'exemple, vol du matin (même jour)
  await importer3(await fauxLog(pg3, { dep: 'BBBB', arr: 'CCCC', date: dateLog, etd: '2330' }), 1);
  await importer3(LOG, 2);
  await importer3(await fauxLog(pg3, { dep: 'AAAA', arr: 'BBBB', date: dateLog, etd: '0500' }), 3);
  verif('Étapes 1 / 2 / 3 dans l\u2019ordre chronologique (import dans le désordre)', await etapes(), [['AAAA', '1'], [ATTENDU.dep, '2'], ['BBBB', '3']]);
  // F12 : rang du jour « J.1 », « J.2 »… au-dessus du numéro d'étape
  const jours = async () => {
    await pg3.evaluate(() => { while (!document.querySelector('#btn-prec').disabled) document.querySelector('#btn-prec').click(); });
    const out = [];
    for (;;) {
      const t = await textes(pg3);
      out.push([t.dep, t.etape, t.jour || '']);
      if (await pg3.isDisabled('#btn-suiv')) break;
      await pg3.evaluate(() => document.querySelector('#btn-suiv').click());
    }
    return out;
  };
  verif('F12 : une seule date → aucun « J. »', (await jours()).map((j) => j[2]), ['', '', '']);
  const veille = new Date(+aaaa, +mm - 1, +jj - 1);
  const dateVeille = `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][veille.getMonth()]} ${veille.getDate()}, ${veille.getFullYear()}`;
  // Import dans le désordre : la veille arrive après les fiches du jour
  await importer3(await fauxLog(pg3, { dep: 'DDDD', arr: 'EEEE', date: dateVeille, etd: '1000' }), 4);
  verif('F12 : la veille = J.1 (étape 1), le jour suivant = J.2 (étapes 1, 2, 3)', await jours(), [['DDDD', '1', 'J.1'], ['AAAA', '1', 'J.2'], [ATTENDU.dep, '2', 'J.2'], ['BBBB', '3', 'J.2']]);
  await pg3.evaluate(() => { document.querySelector('#btn-suiv').click(); });
  const tj = await pg3.$eval('#calque-textes text[data-cle="jour"]', (e) => {
    const b = e.getBBox();
    return { t: e.textContent, fill: e.getAttribute('fill'), pt: +(+e.getAttribute('font-size') * 595.32 / 827).toFixed(1), police: getComputedStyle(e).fontFamily + ' ' + (e.getAttribute('font-weight') || getComputedStyle(e).fontWeight), centre: +(b.x + b.width / 2).toFixed(1), base: +e.getAttribute('y') };
  });
  vrai('F12 : « J.2 » Helvetica-Bold 11 pt bleu, centré sur 402, ligne de base 38', tj.t === 'J.2' && tj.fill === '#0b2a8a' && tj.pt === 11 && /helvetica/i.test(tj.police) && /bold|700/i.test(tj.police) && Math.abs(tj.centre - 402) <= 1 && tj.base === 38, JSON.stringify(tj));
  verif('F12 : « J. » non modifiable (pas de case à toucher)', await pg3.$$eval('#calque-zones rect[data-cle="jour"]', (x) => x.length), 0);
  await pg3.screenshot({ path: path.join(SORTIES, 'ecran-jour-J2.png'), clip: { x: 0, y: 0, width: 1080, height: 300 } }); images.push('ecran-jour-J2.png');
  const pdfJ = await telechargerPdf(pg3, 'test-jours.pdf');
  await rendrePdf(nav, BASE, pdfJ.octets, path.join(SORTIES, 'pdf-jours-p1.png'), 1, 2); images.push('pdf-jours-p1.png');
  const jPdf = await pg3.evaluate(async (b64) => {
    const pdfjs = await import('./vendor/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.mjs';
    const fiche = await import('./js/fiche.js');
    const imp = await import('./js/impression.js');
    const d = await pdfjs.getDocument({ data: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) }).promise;
    const out = [];
    for (let p = 1; p <= d.numPages; p++) {
      const page = await d.getPage(p);
      await page.getOperatorList();
      const tc = await page.getTextContent();
      for (const it of tc.items) {
        if (!/^J\.\d$/.test(it.str)) continue;
        const gauche = it.transform[4] < imp.FEUILLE_L / 2;
        const x0 = gauche ? 0 : imp.FEUILLE_L / 2;
        const u = (v) => +(v / (fiche.S * imp.K)).toFixed(1);
        out.push({ p, t: it.str, police: page.commonObjs.get(it.fontName).name, pt: +(it.transform[0] / imp.K).toFixed(1), centre: u(it.transform[4] - x0 + it.width / 2), base: u(imp.FEUILLE_H - it.transform[5]) });
      }
    }
    return out;
  }, pdfJ.octets.toString('base64'));
  vrai('F12 : PDF = écran (J.1 puis J.2 ×3, Helvetica-Bold 11 pt, centré 402, ligne de base 38)',
    jPdf.map((j) => j.t).join(',') === 'J.1,J.2,J.2,J.2' && jPdf.every((j) => /Helvetica-Bold/.test(j.police) && j.pt === 11 && Math.abs(j.centre - 402) <= 1 && Math.abs(j.base - 38) <= 0.5), JSON.stringify(jPdf));
  // Suppression de toutes les fiches de la veille → plus qu'une date → plus de « J. »
  await pg3.evaluate(() => { while (!document.querySelector('#btn-prec').disabled) document.querySelector('#btn-prec').click(); });
  await pg3.tap('#btn-supprimer');
  await pg3.tap('#corbeille-fiche'); // v1.10 : corbeille à trois choix
  await pg3.tap('#confirmer-oui');
  await pg3.waitForFunction(() => / 3$/.test(document.querySelector('#indication').textContent));
  verif('F12 : fiches de la veille supprimées → plus aucun « J. », étapes inchangées', await jours(), [['AAAA', '1', ''], [ATTENDU.dep, '2', ''], ['BBBB', '3', '']]);
  await pg3.reload();
  await pg3.waitForSelector('body[data-pret="1"]');
  verif('F12 : après rechargement, toujours aucun « J. »', (await jours()).map((j) => j[2]), ['', '', '']);
  // Suppression de la 1re fiche → renumérotation
  await pg3.evaluate(() => { while (!document.querySelector('#btn-prec').disabled) document.querySelector('#btn-prec').click(); });
  await pg3.tap('#btn-supprimer');
  await pg3.tap('#corbeille-fiche'); // v1.10 : corbeille à trois choix
  await pg3.tap('#confirmer-oui');
  await pg3.waitForFunction(() => / 2$/.test(document.querySelector('#indication').textContent));
  verif('Suppression d\u2019une fiche : renumérotation', await etapes(), [[ATTENDU.dep, '1'], ['BBBB', '2']]);
  // Valeur tapée à la main sur la 1re fiche → les suivantes continuent
  await pg3.evaluate(() => { while (!document.querySelector('#btn-prec').disabled) document.querySelector('#btn-prec').click(); });
  await saisir(pg3, 'etape', '3');
  verif('Étape tapée à la main (3) : la suivante continue (4)', await etapes(), [[ATTENDU.dep, '3'], ['BBBB', '4']]);
  await importer3(await fauxLog(pg3, { dep: 'AAAA', arr: 'BBBB', date: dateLog, etd: '0500' }), 3);
  verif('Nouvel import avant : la valeur tapée à la main est gardée', await etapes(), [['AAAA', '1'], [ATTENDU.dep, '3'], ['BBBB', '4']]);
  await pg3.reload();
  await pg3.waitForSelector('body[data-pret="1"]');
  verif('Étapes conservées après rechargement', await etapes(), [['AAAA', '1'], [ATTENDU.dep, '3'], ['BBBB', '4']]);
  await importer3(await fauxLog(pg3, { dep: 'DDDD', arr: 'EEEE', date: dateVeille, etd: '1000' }), 4);
  verif('F12 : veille réimportée → J.1 / J.2', (await jours()).map((j) => j[2]), ['J.1', 'J.2', 'J.2', 'J.2']);
  await menu(pg3, '#btn-nouvelle');
  await pg3.tap('#confirmer-oui');
  await pg3.waitForFunction(() => document.querySelector('#indication').textContent === 'Aucune fiche');
  await importer3(LOG, 1);
  verif('Nouvelle journée puis import : étape 1', await etapes(), [[ATTENDU.dep, '1']]);
  verif('F12 : Nouvelle journée puis import : aucun « J. »', (await jours()).map((j) => j[2]), ['']);
  await ctx3.close();

  // ===== 8. Notes : style choisi AVANT d'écrire (F11) =====
  FAUX_SYNC.remettre();

  const ctx4 = await nav.newContext({ ...IPAD, serviceWorkers: 'block' });
  await surveiller(ctx4);
  const pg4 = await ctx4.newPage();
  pg4.on('pageerror', (e) => { ko++; console.log('KO  erreur JavaScript (style avant d’écrire) :', e.message); });
  await pg4.goto(BASE);
  await pg4.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  await pg4.setInputFiles('#choix-fichiers', LOG);
  await pg4.waitForFunction(() => document.querySelector('#indication').textContent.startsWith('Étape'));
  const ROUGE_N = '#e00000';
  const etatBarre = () => pg4.evaluate(() => ({
    taille: document.querySelector('#style-taille').textContent,
    gras: document.querySelector('#style-gras').classList.contains('actif'),
    souligne: document.querySelector('#style-souligne').classList.contains('actif'),
    couleur: [...document.querySelectorAll('#style-couleurs .pastille.actif')].map((p) => p.dataset.couleur),
  }));
  const pt4 = (u) => +(u * 595.32 / 827).toFixed(1);
  const runsNote = () => pg4.evaluate(async () => {
    const tous = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => { const q = r.result.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); }; });
    return tous[0].notes[0].runs.map((r) => [r.t, r.taille, r.couleur, r.gras, r.souligne]);
  });
  // Styles affichés dans la zone d'écriture (ce que voit l'utilisateur pendant la frappe)
  const stylesEditeur4 = () => pg4.evaluate(() => {
    const ed = document.querySelector('.editeur-note');
    const k = document.querySelector('#fiche').getBoundingClientRect().width / 827 / (595.32 / 827);
    const out = [];
    const w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const e = w.currentNode.parentElement; const cs = getComputedStyle(e);
      out.push([w.currentNode.data, Math.round(parseFloat(cs.fontSize) / k), cs.color, cs.fontWeight, /underline/.test(cs.textDecorationLine || e.style.textDecoration)]);
    }
    return out;
  });
  const ROUGE_CSS = 'rgb(224, 0, 0)';
  await appuiLong(pg4, { x: 60, y: 700 }, { x: 460, y: 800 });
  await pg4.waitForSelector('.editeur-note');
  verif('F11 : note vide ouverte, barre au style standard (14 pt, bleu, ni G ni S)', await etatBarre(), { taille: '14 pt', gras: false, souligne: false, couleur: ['#0b2a8a'] });
  // Sans sélection : 10 pt + gras + souligné + rouge, choisis AVANT d'écrire
  for (let i = 0; i < 3; i++) await pg4.click('#style-moins');
  await pg4.click('#style-gras');
  await pg4.click('#style-souligne');
  await pg4.click(`#style-couleurs .pastille[data-couleur="${ROUGE_N}"]`);
  verif('F11 : sans sélection, pas de message « Sélectionnez… »', await pg4.evaluate(() => /Sélectionnez/.test(document.querySelector('#message').textContent)), false);
  verif('F11 : la barre montre le style choisi (10 pt, rouge entouré, G et S enfoncés)', await etatBarre(), { taille: '10 pt', gras: true, souligne: true, couleur: [ROUGE_N] });
  verif('F11 : boutons de style → clavier gardé (focus) et curseur à sa place', [await editeurActif(pg4), await curseurEditeur(pg4)], [true, 0]);
  await pg4.keyboard.type('Alerte givrage');
  verif('F11 : texte tapé affiché en 10 pt gras rouge souligné (zone d\u2019écriture)', await stylesEditeur4(), [['Alerte givrage', 10, ROUGE_CSS, '700', true]]);
  verif('F11 : en continuant de taper, la barre garde le style', await etatBarre(), { taille: '10 pt', gras: true, souligne: true, couleur: [ROUGE_N] });
  await pg4.keyboard.press('Enter');
  await pg4.keyboard.type('Suite FL120');
  verif('F11 : nouvelle ligne → même style (zone d\u2019écriture)', await stylesEditeur4(), [['Alerte givrage', 10, ROUGE_CSS, '700', true], ['Suite FL120', 10, ROUGE_CSS, '700', true]]);
  await pg4.waitForTimeout(700); // enregistrement (400 ms après la frappe)
  verif('F11 : nouvelle ligne → même style (note enregistrée)', await runsNote(), [['Alerte givrage\nSuite FL120', 10, ROUGE_N, true, true]]);
  verif('F11 : texte et focus après la nouvelle ligne', [await texteEditeur(pg4), await editeurActif(pg4)], ['Alerte givrage\nSuite FL120', true]);
  verif('F11 : barre toujours au style du curseur', await etatBarre(), { taille: '10 pt', gras: true, souligne: true, couleur: [ROUGE_N] });
  await clavierSimule(pg4, 430);
  await pg4.screenshot({ path: path.join(SORTIES, 'ecran-note-style-avant.png') }); images.push('ecran-note-style-avant.png');
  await clavierSimule(pg4, 0);
  // Changement en cours de ligne : bleu non gras, puis on tape → seul le nouveau texte change
  await pg4.click('#style-couleurs .pastille[data-couleur="#0b2a8a"]');
  await pg4.click('#style-gras');
  await pg4.keyboard.type(' ok');
  await pg4.waitForTimeout(700);
  verif('F11 : style changé en cours de ligne → seul le texte suivant change', await runsNote(), [['Alerte givrage\nSuite FL120', 10, ROUGE_N, true, true], [' ok', 10, '#0b2a8a', false, true]]);
  // Le curseur déplacé ailleurs : le style suit le texte à cet endroit
  await selectionnerTexte(pg4, 6, 6);
  verif('F11 : curseur dans « Alerte » → la barre montre son style', await etatBarre(), { taille: '10 pt', gras: true, souligne: true, couleur: [ROUGE_N] });
  // Avec une sélection : comportement inchangé (seuls les mots sélectionnés changent)
  await selectionnerTexte(pg4, 0, 6);
  await pg4.click('#style-plus');
  await pg4.waitForTimeout(100);
  verif('F11 : avec sélection, seul « Alerte » passe en 11 pt (le reste inchangé)', await runsNote(), [['Alerte', 11, ROUGE_N, true, true], [' givrage\nSuite FL120', 10, ROUGE_N, true, true], [' ok', 10, '#0b2a8a', false, true]]);
  verif('F11 : avec sélection, sélection et clavier gardés', [await pg4.evaluate(() => window.getSelection().toString()), await editeurActif(pg4)], ['Alerte', true]);
  await pg4.click('#note-termine');
  const segs4 = await segmentsNote(pg4, (await geomNotes(pg4))[0].id);
  const segMot = (m) => segs4.find((x) => x.t.includes(m)) || {};
  verif('F11 : note dessinée : « Alerte » 11 pt, « Suite » 10 pt gras rouge, « ok » 10 pt bleu', [pt4(segMot('Alerte').taille), pt4(segMot('Suite').taille), segMot('Suite').gras, segMot('Suite').couleur, pt4(segMot('ok').taille), segMot('ok').gras, segMot('ok').couleur], [11, 10, true, ROUGE_N, 10, false, '#0b2a8a']);
  verif('F11 : note dessinée sur 2 lignes, soulignée', [[...new Set(segs4.map((x) => x.y.toFixed(1)))].length, await pg4.$$eval('#calque-notes .note rect:not(.note-fond)', (rs) => rs.length >= 2)], [2, true]);
  // PDF identique à l'écran
  const pdf4 = await telechargerPdf(pg4, 'test-note-style.pdf');
  await rendrePdf(nav, BASE, pdf4.octets, path.join(SORTIES, 'pdf-note-style.png'), 1, 3); images.push('pdf-note-style.png');
  const notePdf = await pg4.evaluate(async (b64) => {
    const pdfjs = await import('./vendor/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.mjs';
    const fiche = await import('./js/fiche.js');
    const imp = await import('./js/impression.js');
    const d = await pdfjs.getDocument({ data: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) }).promise;
    const page = await d.getPage(1);
    const ops = await page.getOperatorList();
    const tc = await page.getTextContent();
    const ECH = 3;
    const vp = page.getViewport({ scale: ECH });
    const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: x, viewport: vp }).promise;
    const img = x.getImageData(0, 0, c.width, c.height);
    const rouge = (X, Y) => { const i = (Y * c.width + X) * 4; return img.data[i] > 170 && img.data[i + 1] < 90 && img.data[i + 2] < 90; };
    const bleu = (X, Y) => { const i = (Y * c.width + X) * 4; return img.data[i] < 80 && img.data[i + 1] < 90 && img.data[i + 2] > 100; };
    const u = (v) => +(v / (fiche.S * imp.K)).toFixed(1);
    const out = [];
    for (const it of tc.items) {
      if (!it.str.trim() || it.transform[5] > imp.FEUILLE_H * 0.47) continue; // moitié basse = notes
      const taille = it.transform[0];
      const X0 = Math.round(it.transform[4] * ECH), X1 = Math.round((it.transform[4] + it.width) * ECH);
      const B = Math.round((imp.FEUILLE_H - it.transform[5]) * ECH);
      const H = Math.round(taille * 0.75 * ECH);
      let nr = 0, nb = 0;
      for (let Y = B - H; Y <= B; Y++) for (let X = X0; X <= X1; X++) { if (rouge(X, Y)) nr++; if (bleu(X, Y)) nb++; }
      // soulignement : une ligne juste sous la ligne de base, colorée sur ≥ 90 % de la largeur
      let souligne = false;
      for (let Y = B + 1; Y <= B + Math.round(taille * 0.3 * ECH); Y++) {
        let n = 0; for (let X = X0; X <= X1; X++) if (rouge(X, Y) || bleu(X, Y)) n++;
        if (n >= 0.9 * (X1 - X0 + 1)) { souligne = true; break; }
      }
      out.push({ t: it.str, police: page.commonObjs.get(it.fontName).name, pt: +(taille / imp.K).toFixed(1), couleur: nr > nb ? 'rouge' : nb > nr ? 'bleu' : '?', souligne, x: u(it.transform[4]), base: u(imp.FEUILLE_H - it.transform[5]) });
    }
    return out;
  }, pdf4.octets.toString('base64'));
  const ecran4 = await segmentsNote(pg4, (await geomNotes(pg4))[0].id);
  const resume = (l) => l.filter((x) => x.t.trim()).map((x) => x.t.trim()).join(' ');
  verif('F11 : PDF, mêmes textes que l\u2019écran', resume(notePdf), resume(ecran4));
  const motPdf = (m) => notePdf.find((x) => x.t.includes(m)) || {};
  verif('F11 : PDF « Alerte » Helvetica-Bold 11 pt rouge souligné', [motPdf('Alerte').police, motPdf('Alerte').pt, motPdf('Alerte').couleur, motPdf('Alerte').souligne], ['Helvetica-Bold', 11, 'rouge', true]);
  verif('F11 : PDF « Suite FL120 » (nouvelle ligne) Helvetica-Bold 10 pt rouge souligné', [motPdf('Suite').police, motPdf('Suite').pt, motPdf('Suite').couleur, motPdf('Suite').souligne], ['Helvetica-Bold', 10, 'rouge', true]);
  verif('F11 : PDF « ok » Helvetica 10 pt bleu souligné', [motPdf('ok').police, motPdf('ok').pt, motPdf('ok').couleur, motPdf('ok').souligne], ['Helvetica', 10, 'bleu', true]);
  // (pdf.js retire l'espace de tête d'un morceau : on compare les morceaux qui commencent par une lettre)
  const posEcran = ecran4.filter((x) => x.t.trim() && !/^\s/.test(x.t)).map((x) => [+x.x.toFixed(1), +x.y.toFixed(1)]);
  const posPdf = notePdf.filter((x) => posEcran.some((p) => Math.abs(p[1] - x.base) <= 0.5 && Math.abs(p[0] - x.x) <= 2)).map((x) => [x.x, x.base]);
  vrai('F11 : PDF, mots aux mêmes positions qu\u2019à l\u2019écran (±0,5 unité)', posEcran.length === posPdf.length && posEcran.every((p, i) => Math.abs(p[0] - posPdf[i][0]) <= 0.5 && Math.abs(p[1] - posPdf[i][1]) <= 0.5), JSON.stringify({ posEcran, posPdf }));
  await ctx4.close();

  // ===== 9. Icône (F13), corbeille (F14), bouton LOG et PDF gardé (F15) — logs fictifs =====
  FAUX_SYNC.remettre();

  const ctx5 = await nav.newContext({ ...IPAD, serviceWorkers: 'allow' });
  await surveiller(ctx5);
  const pg5 = await ctx5.newPage();
  pg5.on('pageerror', (e) => { ko++; console.log('KO  erreur JavaScript (LOG) :', e.message); });
  // Fiche créée AVANT la v1.5 : base IndexedDB version 1, sans PDF gardé (données fictives).
  await pg5.goto(BASE + 'tests/rendu.html');
  await pg5.evaluate(() => new Promise((ok, ko) => {
    const r = indexedDB.open('fiche-suivi-vol', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('fiches', { keyPath: 'id' });
    r.onsuccess = () => {
      const tx = r.result.transaction('fiches', 'readwrite');
      tx.objectStore('fiches').put({ id: 'ancienne', cree: 1, date: '01/03/2030', dep: 'GGGG', arr: 'HHHH', etd: '0900', indicatif: '7M', etape: '1', miniKg: '', miniCode: '', pax: '2', notes: [] });
      tx.oncomplete = () => { r.result.close(); ok(); };
    };
    r.onerror = () => ko(r.error);
  }));
  await pg5.goto(BASE);
  await pg5.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  const base5 = () => pg5.evaluate(() => new Promise((ok) => {
    const r = indexedDB.open('fiche-suivi-vol');
    r.onsuccess = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('logs')) { ok({ version: db.version, fiches: -1, logs: -1 }); db.close(); return; }
      const tx = db.transaction(['fiches', 'logs']);
      const qf = tx.objectStore('fiches').getAll(); const ql = tx.objectStore('logs').getAll();
      tx.oncomplete = () => { ok({ version: db.version, fiches: qf.result.map((f) => [f.dep, f.log ? 'pdf' : '-']), logs: ql.result.map((l) => l.taille), cles: ql.result.map((l) => l.cle) }); db.close(); };
    };
  }));
  let b5 = await base5();
  verif('F15 : base passée en version 2, fiche d’avant la v1.5 gardée', [b5.version, b5.fiches, b5.logs], [2, [['GGGG', '-']], []]);
  verif('F15 : fiche sans PDF gardé → bouton LOG grisé', await pg5.$eval('#btn-log', (b) => [b.classList.contains('grise'), b.getAttribute('aria-disabled'), getComputedStyle(b).opacity, getComputedStyle(b).filter]), [true, 'true', '0.45', 'grayscale(0.8)']);
  await pg5.tap('#btn-log', { force: true }); // grisé (aria-disabled) mais touchable : il explique pourquoi
  await pg5.waitForTimeout(300);
  verif('F15 : appui sur LOG grisé → « Log non conservé : réimporte-le » dans la barre, pas de visionneuse', [await pg5.textContent('#message'), await pg5.isHidden('#visionneuse'), await pg5.evaluate(() => !!document.querySelector('#navigation #message'))], ['Log non conservé : réimporte-le', true, true]);

  // F13 : icône
  const ic = await pg5.evaluate(async () => {
    const taille = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok([i.naturalWidth, i.naturalHeight]); i.onerror = () => ok(null); i.src = src; });
    const man = await (await fetch(document.querySelector('link[rel="manifest"]').href)).json();
    const out = { manifest: [], apple: null, favicon: [] };
    for (const i of man.icons) out.manifest.push([i.src, i.sizes, i.purpose, await taille(new URL(i.src, location.href).href)]);
    const a = document.querySelector('link[rel="apple-touch-icon"]');
    out.apple = [a.getAttribute('href'), a.getAttribute('sizes'), await taille(a.href)];
    for (const l of document.querySelectorAll('link[rel="icon"]')) out.favicon.push([l.getAttribute('href'), l.getAttribute('sizes'), await taille(l.href)]);
    return out;
  });
  verif('F13 : manifest → nouvelles icônes 192 et 512 (sans « maskable » : rien n’est rogné)', ic.manifest, [['icones/app-192.png', '192x192', 'any', [192, 192]], ['icones/app-512.png', '512x512', 'any', [512, 512]]]);
  verif('F13 : apple-touch-icon → nouvelle icône 180 × 180', ic.apple, ['icones/app-180.png', '180x180', [180, 180]]);
  verif('F13 : favicon 32 × 32 (et 192)', ic.favicon, [['icones/app-32.png', '32x32', [32, 32]], ['icones/app-192.png', '192x192', [192, 192]]]);
  const opaque = await pg5.evaluate(async () => {
    const i = new Image(); i.src = 'icones/app-180.png'; await i.decode();
    const c = document.createElement('canvas'); c.width = c.height = 180; const x = c.getContext('2d'); x.drawImage(i, 0, 0);
    const d = x.getImageData(0, 0, 180, 180).data; let min = 255; for (let k = 3; k < d.length; k += 4) min = Math.min(min, d[k]);
    const coin = [...x.getImageData(0, 0, 1, 1).data];
    return { min, coin };
  });
  vrai('F13 : coins carrés, icône entièrement opaque (l’iPad arrondit lui-même)', opaque.min === 255 && opaque.coin[2] > opaque.coin[0], JSON.stringify(opaque));
  const pIcone = await nav.newPage({ viewport: { width: 420, height: 130 }, deviceScaleFactor: 2 });
  await pIcone.goto(BASE + 'tests/rendu.html');
  await pIcone.setContent(`<base href="${BASE}"><body style="margin:0;background:#c8d3e6;font:12px sans-serif;display:flex;gap:22px;align-items:flex-end;padding:14px">
    ${[[60, 13.4], [76, 17], [40, 9], [29, 6.5], [32, 0]].map(([t, r]) => `<div style="text-align:center"><img src="icones/app-180.png" style="width:${t}px;height:${t}px;border-radius:${r}px;display:block"><div>${t} px</div></div>`).join('')}
    <div style="text-align:center"><img src="icones/app-32.png" style="width:32px;height:32px;display:block;image-rendering:auto"><div>favicon</div></div></body>`);
  await pIcone.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth));
  await pIcone.screenshot({ path: path.join(SORTIES, 'icone-60px.png') }); images.push('icone-60px.png');
  await pIcone.close();

  // F14 : corbeille
  const geo = (sel) => pg5.$eval(sel, (b) => { const r = b.getBoundingClientRect(); return { l: Math.round(r.width), h: Math.round(r.height), haut: Math.round(r.top) }; });
  const gCorb = await geo('#btn-supprimer'), gMenu = await geo('#btn-menu');
  verif('F14 : corbeille de même taille que ☰ (et alignée)', gCorb, gMenu);
  verif('F14/F25 : corbeille dessinée (SVG, pas d’emoji ni de texte), rouge #e00000, libellé « Supprimer ou effacer » (v1.10)', await pg5.$eval('#btn-supprimer', (b) => [!!b.querySelector('svg path'), b.textContent.trim(), getComputedStyle(b).color, b.getAttribute('aria-label')]), [true, '', 'rgb(224, 0, 0)', 'Supprimer ou effacer']);
  verif('F25 : corbeille fond rouge clair, bord rouge, même arrondi que ☰ ; ☰ reste neutre', await pg5.evaluate(() => ['#btn-supprimer', '#btn-menu'].map((s) => { const c = getComputedStyle(document.querySelector(s)); return [c.backgroundColor, c.borderTopColor, c.borderRadius]; })).then(([a, b]) => [a[0], a[1], a[2] === b[2], b[0] !== a[0]]), ['rgb(255, 232, 232)', 'rgb(224, 0, 0)', true, true]);
  verif('F14 : plus de texte « Supprimer la fiche » visible dans la barre', await pg5.evaluate(() => document.querySelector('#navigation').innerText.includes('Supprimer la fiche')), false);

  // F15 : import d'un log fictif de 3 pages → PDF gardé
  const log3 = await fauxLog(pg5, { dep: 'KKKK', arr: 'LLLL', date: 'Mar 2, 2030', etd: '0800', pages: 3 });
  await pg5.setInputFiles('#choix-fichiers', log3);
  await pg5.waitForFunction(() => / 2$/.test(document.querySelector('#indication').textContent));
  b5 = await base5();
  verif('F15 : import → PDF gardé avec sa fiche (IndexedDB)', [b5.fiches.find((f) => f[0] === 'KKKK'), b5.logs], [['KKKK', 'pdf'], [log3.buffer.length]]);
  verif('F15/F25 : bouton LOG entre › et « Carnet de vol », même forme que Carnet, bleu (Carnet violet)', await pg5.evaluate(() => {
    const x = (s) => document.querySelector(s).getBoundingClientRect().left;
    const c = (s) => { const k = getComputedStyle(document.querySelector(s)); return [k.borderRadius, k.fontSize, k.fontWeight]; };
    const coul = (s) => { const k = getComputedStyle(document.querySelector(s)); return [k.color, k.backgroundColor]; };
    return [x('#btn-suiv') < x('#btn-log') && x('#btn-log') < x('#btn-carnet'), JSON.stringify(c('#btn-log')) === JSON.stringify(c('#btn-carnet')), document.querySelector('#btn-log').textContent, document.querySelector('#btn-log').classList.contains('grise'), coul('#btn-log'), coul('#btn-carnet')];
  }), [true, true, 'LOG', false, ['rgb(11, 42, 138)', 'rgb(222, 232, 255)'], ['rgb(91, 10, 145)', 'rgb(240, 228, 250)']]);
  verif('F15 : la barre tient sur une ligne (paysage)', await pg5.$eval('#navigation', (n) => n.scrollWidth <= n.clientWidth + 1), true);
  await saisir(pg5, 'pax', '4');
  await saisir(pg5, 'fret', '120');
  const avantLog = await textes(pg5);
  await pg5.tap('#btn-log');
  await pg5.waitForSelector('#visionneuse-defile[data-pret="1"]', { timeout: 15000 });
  const visL = await pg5.evaluate(() => {
    const f = document.querySelector('#vis-fermer').getBoundingClientRect();
    const v = document.querySelector('#visionneuse').getBoundingClientRect();
    return { pages: document.querySelectorAll('#visionneuse-defile .vis-page').length, images: [...document.querySelectorAll('#visionneuse-defile img')].filter((i) => i.naturalWidth > 500).length, info: document.querySelector('#visionneuse-info').textContent,
      plein: [Math.round(v.left), Math.round(v.top), Math.round(v.width), Math.round(v.height)], fermer: [Math.round(f.width), Math.round(f.height), f.top >= 0 && f.bottom <= innerHeight && f.right <= innerWidth], titre: document.querySelector('#visionneuse-titre').textContent };
  });
  verif('F15 : LOG → visionneuse plein écran dans l’appli, 3 pages rendues', [visL.pages, visL.images, visL.info, visL.plein], [3, 3, '3 pages', [0, 0, 1080, 810]]);
  vrai('F15 : bouton « Fermer » visible et assez grand pour le doigt (≥ 44 px)', visL.fermer[0] >= 100 && visL.fermer[1] >= 48 && visL.fermer[2], JSON.stringify(visL.fermer));
  verif('F15 : titre de la visionneuse = la fiche affichée', visL.titre, 'Log KKKK – LLLL — 02/03/2030');
  verif('F15 : aucun onglet ouvert', ctx5.pages().length, 1);
  await pg5.screenshot({ path: path.join(SORTIES, 'ecran-visionneuse-log.png') }); images.push('ecran-visionneuse-log.png');
  // défilement jusqu'à la page 3
  await pg5.$eval('#visionneuse-defile', (d) => { d.scrollTop = d.scrollHeight; });
  vrai('F15 : défilement jusqu’à la dernière page', await pg5.$eval('#visionneuse-defile', (d) => { const r = d.querySelector('[data-page="3"]').getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }));
  await pg5.$eval('#visionneuse-defile', (d) => { d.scrollTop = 0; });
  // zoom : bouton + puis pincement (événements « gesture » de Safari, simulés)
  const largeurPage = () => pg5.$eval('.vis-page', (p) => Math.round(p.getBoundingClientRect().width));
  const l0 = await largeurPage();
  verif('F38 : plus de boutons −, 100 %, + (zoom au pincement seulement)', await pg5.evaluate(() => ['vis-moins', 'vis-zoom', 'vis-plus'].filter((id) => document.getElementById(id))), []);
  await pg5.evaluate(() => {
    const v = document.querySelector('#visionneuse');
    const ev = (type, scale) => { const e = new Event(type, { bubbles: true, cancelable: true }); Object.assign(e, {}); Object.defineProperties(e, { scale: { value: scale }, clientX: { value: 540 }, clientY: { value: 400 } }); v.dispatchEvent(e); return e.defaultPrevented; };
    window.__pince = [ev('gesturestart', 1), ev('gesturechange', 1.5), ev('gesturechange', 2), ev('gestureend', 2)];
  });
  verif('F15 : pincement à deux doigts → zoom 200 % (la page de l’appli ne zoome pas)', [await pg5.$eval('#visionneuse', (v) => v.dataset.zoom), Math.round((await largeurPage()) / l0 * 100), await pg5.evaluate(() => window.__pince.slice(0, 3).every(Boolean))], ['200', 200, true]);
  await pg5.waitForTimeout(1500);
  vrai('F15 : après le zoom, page visible rendue plus finement', await pg5.$eval('.vis-page img', (i) => i.naturalWidth >= 3000), await pg5.$eval('.vis-page img', (i) => `${i.naturalWidth} px`));
  await pg5.screenshot({ path: path.join(SORTIES, 'ecran-visionneuse-zoom.png') }); images.push('ecran-visionneuse-zoom.png');
  await pg5.tap('#vis-fermer');
  verif('F15 : Fermer → retour à la fiche, saisies intactes', [await pg5.isHidden('#visionneuse'), await textes(pg5)], [true, avantLog]);
  // Même log importé une 2e fois → un seul PDF
  await pg5.setInputFiles('#choix-fichiers', log3);
  await attendre(pg5, () => /Log déjà importé/.test(document.querySelector('#message').textContent));
  b5 = await base5();
  verif('F15 : même log importé 2 fois → une seule fiche, un seul PDF', [b5.fiches.filter((f) => f[0] === 'KKKK').length, b5.logs.length], [1, 1]);
  // Fiche d'avant la v1.5 : son log réimporté est gardé avec elle
  const logG = await fauxLog(pg5, { dep: 'GGGG', arr: 'HHHH', date: 'Mar 1, 2030', etd: '0900', pages: 2 });
  await pg5.setInputFiles('#choix-fichiers', logG);
  // v1.6 : même vol (date, départ, arrivée), log différent → « Mettre à jour la fiche ? »
  await pg5.waitForSelector('#dlg-choix:not([hidden])');
  await pg5.tap('#choix-boutons [data-v="maj"]');
  await attendre(pg5, () => /Fiche mise à jour/.test(document.querySelector('#message').textContent));
  b5 = await base5();
  verif('F15 : fiche d’avant la v1.5 + log réimporté → PDF gardé, pas de nouvelle fiche', [b5.fiches.length, b5.fiches.find((f) => f[0] === 'GGGG'), b5.logs.length], [2, ['GGGG', 'pdf'], 2]);
  // Hors ligne, appli rechargée → LOG marche encore
  await pg5.evaluate(() => Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(r, 15000))]));
  await pg5.reload();
  await pg5.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  await ctx5.setOffline(true);
  await pg5.reload();
  await pg5.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  await pg5.evaluate(() => { while (!document.querySelector('#btn-suiv').disabled) document.querySelector('#btn-suiv').click(); });
  verif('F15 : hors ligne, fiche KKKK affichée avec ses saisies', [(await textes(pg5)).dep, (await textes(pg5)).pax], ['KKKK', '4']);
  await pg5.tap('#btn-log');
  const okHors = await pg5.waitForSelector('#visionneuse-defile[data-pret="1"]', { timeout: 15000 }).then(() => true).catch(() => false);
  verif('F15 : hors ligne après rechargement → LOG affiche encore les 3 pages', [okHors, await pg5.$$eval('.vis-page', (x) => x.length)], [true, 3]);
  await pg5.tap('#vis-fermer');
  // F14 : corbeille → Annuler ne supprime rien ; Supprimer → fiche ET son PDF supprimés
  await pg5.tap('#btn-supprimer');
  await pg5.tap('#corbeille-fiche'); // v1.10 : corbeille à trois choix
  await pg5.waitForSelector('#dlg-confirmer:not([hidden])');
  verif('F14 : corbeille → demande de confirmation dans l’appli', await pg5.textContent('#confirmer-titre'), 'Supprimer la fiche ?');
  await pg5.tap('#confirmer-non');
  b5 = await base5();
  verif('F14 : Annuler → rien supprimé (fiches et PDF)', [b5.fiches.length, b5.logs.length, await indication(pg5)], [2, 2, 'Étape 2 / 2']);
  await pg5.tap('#btn-supprimer');
  await pg5.tap('#corbeille-fiche'); // v1.10 : corbeille à trois choix
  await pg5.tap('#confirmer-oui');
  await pg5.waitForFunction(() => / 1$/.test(document.querySelector('#indication').textContent));
  await pg5.waitForTimeout(300);
  b5 = await base5();
  verif('F14/F15 : fiche supprimée → son PDF supprimé de IndexedDB', [b5.fiches, b5.logs.length], [[['GGGG', 'pdf']], 1]);
  await menu(pg5, '#btn-nouvelle');
  await pg5.tap('#confirmer-oui');
  await pg5.waitForFunction(() => document.querySelector('#indication').textContent === 'Aucune fiche');
  b5 = await base5();
  verif('F15 : Nouvelle journée → plus aucun PDF gardé', [b5.fiches.length, b5.logs.length], [0, 0]);
  await ctx5.close();

  // ===== 10. v1.6 : réimport (F16), espaces des notes (F17), écart Δ (F18), mini décollage (F19), SLOT (F20),
  //            Carnet de vol par étape (F21) — logs fictifs, dates en 2030 =====
  FAUX_SYNC.remettre();

  const ctx6 = await nav.newContext({ ...IPAD, serviceWorkers: 'block' });
  await surveiller(ctx6);
  const pg6 = await ctx6.newPage();
  pg6.on('pageerror', (e) => { ko++; console.log('KO  erreur JavaScript (v1.6) :', e.message); });
  await pg6.goto(BASE);
  await pg6.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  const msg6 = () => pg6.textContent('#message');
  const base6 = () => pg6.evaluate(() => new Promise((ok) => {
    const r = indexedDB.open('fiche-suivi-vol');
    r.onsuccess = () => {
      const db = r.result; const tx = db.transaction(['fiches', 'logs']);
      const qf = tx.objectStore('fiches').getAll(); const ql = tx.objectStore('logs').getAll();
      tx.oncomplete = () => { ok({ fiches: qf.result, logs: ql.result.map((l) => ({ cle: l.cle, taille: l.taille })) }); db.close(); };
    };
  }));
  // Modifie le volet Carnet des fiches dans IndexedDB (la page a une CSP sans « eval » : opérations fixes).
  // op = { id, carnet } (remplace), { id, envoyeLe } ou { sansCarnet: true } (toutes les fiches).
  const majBase6 = (op) => pg6.evaluate((op) => new Promise((ok) => {
    const r = indexedDB.open('fiche-suivi-vol');
    r.onsuccess = () => {
      const db = r.result; const tx = db.transaction('fiches', 'readwrite'); const s = tx.objectStore('fiches');
      const q = s.getAll();
      q.onsuccess = () => {
        for (const f of q.result) {
          if (op.sansCarnet) { if (f.carnet) { delete f.carnet; s.put(f); } continue; }
          if (f.id !== op.id) continue;
          if (op.carnet) f.carnet = op.carnet;
          if (op.envoyeLe) f.carnet.envoyeLe = op.envoyeLe;
          s.put(f);
        }
      };
      tx.oncomplete = () => { db.close(); ok(); };
    };
  }), op);
  const recharger6 = async () => { await pg6.reload(); await pg6.waitForSelector('body[data-pret="1"]', { timeout: 20000 }); };
  const allerA6 = (i) => pg6.evaluate((i) => { while (!document.querySelector('#btn-prec').disabled) document.querySelector('#btn-prec').click(); for (let k = 0; k < i; k++) document.querySelector('#btn-suiv').click(); }, i);
  const style6 = (cle) => pg6.$eval(`#calque-textes text[data-cle="${cle}"]`, (e) => [e.getAttribute('font-family'), e.getAttribute('fill'), e.getAttribute('stroke') || '', +(+e.getAttribute('font-size')).toFixed(2)]);
  const FUEL_A = { dest: 1349, min: 2100, taxi: 100, total: 3100, ldg: 1600 };
  const logA = await fauxLog(pg6, { dep: 'PPPP', arr: 'QQQQ', date: 'Mar 3, 2030', etd: '0700', fl: '180', nm: '300', fuel: FUEL_A });
  await pg6.setInputFiles('#choix-fichiers', logA);
  await pg6.waitForFunction(() => document.querySelector('#indication').textContent === 'Étape 1 / 1');
  let t6 = await textes(pg6);

  // F19 : mini décollage rempli par défaut depuis le log (Min required + destination), rouge Black Ops One 22 pt
  verif('F19 : import → mini décollage = « Min required » du log, OACI = destination', [t6.miniKg, t6.miniCode, t6.conso], ['2100', 'QQQQ', '1349']);
  const pt22 = +(22 / (595.32 / 827)).toFixed(2);
  verif('F19 : mini décollage en rouge #e00000, Black Ops One 22 pt', [(await style6('miniKg')).slice(1), (await style6('miniCode')).slice(1), (await style6('miniKg'))[0].includes('Black Ops One')], [['#e00000', '', pt22], ['#e00000', '', pt22], true]);
  vrai('F19 : mini décollage toujours modifiable (case à toucher)', await pg6.$$eval('#calque-zones rect[data-cle="miniKg"], #calque-zones rect[data-cle="miniCode"]', (x) => x.length === 2));

  // F18 : écart carburant Δ = consommé réel − délestage
  const delta6 = () => pg6.evaluate(() => {
    const t = document.querySelector('#calque-textes text[data-cle="delta"]');
    const p = document.querySelector('#calque-formes path[data-cle="delta"]');
    return t ? { texte: t.textContent, couleur: t.getAttribute('fill'), gras: t.getAttribute('font-weight'), triangle: p ? p.getAttribute('fill') : null } : (p ? { triangle: 'seul' } : null);
  });
  verif('F18 : ovale du délestage redessiné (ellipse), « Kg » fixe', await pg6.evaluate(() => {
    const e = document.querySelector('#calque-formes ellipse');
    const k = document.querySelector('#calque-textes text[data-cle="consoKg"]');
    return [e && [+e.getAttribute('cx'), +e.getAttribute('cy'), +e.getAttribute('rx'), +e.getAttribute('ry')], k && [k.textContent, +k.getAttribute('x'), +k.getAttribute('y'), k.getAttribute('fill')]];
  }), [[400, 581.25, 72.5, 26.25], ['Kg', 436, 592, '#000000']]);
  verif('F18 : case verte vide → pas de Δ', await delta6(), null);
  await carburant(pg6, 'fuelDep', { total: '3000' });
  await carburant(pg6, 'fuelArr', { total: '1750' });
  t6 = await textes(pg6);
  verif('F18 : 1250 consommés / 1349 prévus → « Δ -99 kg » rouge, gras', [t6.consoReelle, await delta6()], ['1250', { texte: '-99 kg', couleur: '#e00000', gras: '700', triangle: '#e00000' }]);
  vrai('F18 : Δ non tapable (pas de case)', (await pg6.$$eval('#calque-zones rect[data-cle="delta"]', (x) => x.length)) === 0);
  const zoneOvale = async () => { const a = await versEcran(pg6, 300, 470); const b = await pointEcran(pg6, 500, 625); return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y }; };
  await pg6.screenshot({ path: path.join(SORTIES, 'ecran-delta-moins99.png'), clip: await zoneOvale() }); images.push('ecran-delta-moins99.png');
  // PDF : même dessin
  const pdf6 = await telechargerPdf(pg6, 'test-delta.pdf');
  await rendrePdf(nav, BASE, pdf6.octets, path.join(SORTIES, 'pdf-delta-p1.png'), 1, 6);
  await decouperPng(nav, path.join(SORTIES, 'pdf-delta-p1.png'), path.join(SORTIES, 'pdf-delta-moins99.png'), 300 / 827 / 2, 470 / 1169.6, 200 / 827 / 2, 155 / 1169.6); images.push('pdf-delta-moins99.png');
  fs.rmSync(path.join(SORTIES, 'pdf-delta-p1.png'));
  const pdfTxt6 = await pg6.evaluate(async (b64) => {
    const pdfjs = await import('./vendor/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.mjs';
    const d = await pdfjs.getDocument({ data: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) }).promise;
    const p = await d.getPage(1);
    const tc = await p.getTextContent();
    const vp = p.getViewport({ scale: 4 });
    const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    await p.render({ canvasContext: x, viewport: vp }).promise;
    // pixels rouges dans le triangle Δ (à gauche du texte, au-dessus de l'ovale)
    const U = (u) => u * (595.32 / 827) * 0.70711 * 4; // unités 827 → pixels (fiche 1 en haut à gauche)
    const img = x.getImageData(Math.round(U(340)), Math.round(U(530)), Math.round(U(60)), Math.round(U(20))).data;
    let rouges = 0; for (let i = 0; i < img.length; i += 4) if (img[i] > 180 && img[i + 1] < 80 && img[i + 2] < 80) rouges++;
    return { textes: tc.items.map((i) => i.str).filter((s) => /kg|Kg/.test(s)), rouges };
  }, pdf6.octets.toString('base64'));
  vrai('F18 : PDF → « -99 kg » et « Kg » écrits, Δ rouge dessiné', pdfTxt6.textes.includes('-99 kg') && pdfTxt6.textes.includes('Kg') && pdfTxt6.rouges > 50, JSON.stringify(pdfTxt6));
  await carburant(pg6, 'fuelArr', { total: '1600' });
  verif('F18 : 1400 / 1349 → « Δ +51 kg » bleu', await delta6(), { texte: '+51 kg', couleur: '#0b2a8a', gras: '700', triangle: '#0b2a8a' });
  await pg6.screenshot({ path: path.join(SORTIES, 'ecran-delta-plus51.png'), clip: await zoneOvale() }); images.push('ecran-delta-plus51.png');
  await carburant(pg6, 'fuelArr', { total: '1651' });
  verif('F18 : 1349 / 1349 → « Δ 0 kg » bleu', await delta6(), { texte: '0 kg', couleur: '#0b2a8a', gras: '700', triangle: '#0b2a8a' });
  await carburant(pg6, 'fuelArr', { total: '3500' });
  verif('F18 : case verte vide (arrivée > départ) → rien', await delta6(), null);
  await carburant(pg6, 'fuelArr', { total: '1750' });

  // F20 : SLOT manuscrit rouge (Patrick Hand faux gras), 28 pt
  await saisir(pg6, 'slot1', '0930');
  verif('F20 : SLOT en Patrick Hand faux gras rouge 28 pt', await style6('slot1').then((s) => [s[0].includes('Patrick Hand'), s[1], s[2], s[3]]), [true, '#e00000', '#e00000', +(28 / (595.32 / 827)).toFixed(2)]);
  verif('F20 : heures alignées à droite à x 64, minutes à gauche à x 87', await pg6.$$eval('#calque-textes text[data-cle="slot1"]', (ts) => ts.map((t) => t.textContent)), ['09', '30']);

  // F17 : notes — tous les espaces gardés
  const NEUF = 'FREQU:         133.55';
  await appuiLong(pg6, { x: 60, y: 700 });
  await pg6.waitForSelector('.editeur-note');
  await pg6.keyboard.type(NEUF);
  await pg6.click('#note-termine');
  await pg6.waitForTimeout(500);
  const espaces6 = () => pg6.evaluate(async () => {
    const t = [...document.querySelectorAll('#calque-notes text')].find((x) => x.textContent.includes('FREQU'));
    const nm = await import('./js/notes.js');
    const st = await import('./js/stockage.js');
    const f = (await st.toutesLesFiches()).find((x) => x.notes && x.notes.some((n) => nm.texteNote(n).includes('FREQU')));
    const n = f.notes.find((x) => nm.texteNote(x).includes('FREQU'));
    const seg = nm.miseEnPage(n).lignes[0].segs.find((s) => s.t.includes('FREQU'));
    return { ecran: t ? t.textContent : null, largeurEcran: t ? +t.getComputedTextLength().toFixed(1) : 0, modele: nm.texteNote(n), largeurPdf: +seg.l.toFixed(1) };
  });
  let e6 = await espaces6();
  vrai('F17 : 9 espaces gardés (modèle et écran), largeur écran = largeur PDF (±2 unités)', e6.ecran === NEUF && e6.modele === NEUF && Math.abs(e6.largeurEcran - e6.largeurPdf) <= 2, JSON.stringify(e6));
  await pg6.screenshot({ path: path.join(SORTIES, 'ecran-note-espaces.png'), clip: await (async () => { const a = await versEcran(pg6, 40, 680); const b = await pointEcran(pg6, 420, 740); return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y }; })() }); images.push('ecran-note-espaces.png');
  await recharger6();
  e6 = await espaces6();
  vrai('F17 : après rechargement, 9 espaces gardés, même largeur', e6.ecran === NEUF && e6.modele === NEUF && Math.abs(e6.largeurEcran - e6.largeurPdf) <= 2, JSON.stringify(e6));
  const pdf6b = await telechargerPdf(pg6, 'test-espaces.pdf');
  const pdfEsp = await pg6.evaluate(async (b64) => {
    const pdfjs = await import('./vendor/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.mjs';
    const d = await pdfjs.getDocument({ data: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) }).promise;
    const tc = await (await d.getPage(1)).getTextContent();
    // pdf.js peut couper la ligne en plusieurs morceaux : on recolle ceux de la même ligne, en mesurant les trous.
    const it = tc.items.find((i) => i.str.includes('FREQU'));
    if (!it) return null;
    const ligne = tc.items.filter((i) => Math.abs(i.transform[5] - it.transform[5]) < 0.5 && i.transform[4] >= it.transform[4] - 0.1 && i.transform[4] < it.transform[4] + 200).sort((a, b) => a.transform[4] - b.transform[4]);
    const der = ligne.filter((i) => i.str.trim()).pop();
    const k = (595.32 / 827) * 0.70711;
    return { morceaux: ligne.map((i) => i.str), largeur: +((der.transform[4] + der.width - it.transform[4]) / k).toFixed(1), debut133: +((ligne.find((i) => i.str.includes('133')).transform[4] - it.transform[4]) / k).toFixed(1) };
  }, pdf6b.octets.toString('base64'));
  const debut133 = await pg6.evaluate(() => { const t = [...document.querySelectorAll('#calque-notes text')].find((x) => x.textContent.includes('FREQU')); return +(t.getStartPositionOfChar(t.textContent.indexOf('133')).x - t.getStartPositionOfChar(0).x).toFixed(1); });
  vrai('F17 : PDF → « 133.55 » au même endroit qu’à l’écran (9 espaces), même largeur (±2 unités)', pdfEsp && Math.abs(pdfEsp.largeur - e6.largeurEcran) <= 2 && Math.abs(pdfEsp.debut133 - debut133) <= 2, JSON.stringify({ pdfEsp, ecran: e6.largeurEcran, debut133 }));
  // Raccourci iOS « deux espaces → . » simulé (3 façons dont Safari peut l'annoncer)
  const noteIOS = async (y, simuler) => {
    await appuiLong(pg6, { x: 450, y });
    await pg6.waitForSelector('.editeur-note');
    await pg6.keyboard.type('ATIS');
    await pg6.keyboard.type(' ');
    await pg6.evaluate(simuler);
    await pg6.waitForTimeout(100);
    await pg6.keyboard.type('OK');
    const t = await texteEditeur(pg6);
    await pg6.click('#note-termine');
    await pg6.waitForTimeout(300);
    return t;
  };
  const r1 = await noteIOS(700, () => {
    const e = document.querySelector('.editeur-note');
    e.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: '. ', bubbles: true, cancelable: true }));
  });
  const r2 = await noteIOS(800, () => {
    // annonce non annulable : « . » glissé devant l'espace, puis « input »
    const e = document.querySelector('.editeur-note');
    const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let n, der = null; while ((n = w.nextNode())) der = n;
    der.data = der.data.replace(/ $/, '. ');
    const r = document.createRange(); r.setStart(der, der.data.length); r.collapse(true);
    getSelection().removeAllRanges(); getSelection().addRange(r);
    e.dispatchEvent(new InputEvent('input', { inputType: 'insertReplacementText', data: '. ', bubbles: true }));
  });
  const r3 = await noteIOS(900, () => {
    // iOS efface l'espace, puis insère « .␠ »
    const e = document.querySelector('.editeur-note');
    e.dispatchEvent(new InputEvent('beforeinput', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true }));
    const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let n, der = null; while ((n = w.nextNode())) der = n;
    der.data = der.data.replace(/ $/, '');
    const r = document.createRange(); r.setStart(der, der.data.length); r.collapse(true);
    getSelection().removeAllRanges(); getSelection().addRange(r);
    e.dispatchEvent(new InputEvent('input', { inputType: 'deleteContentBackward', bubbles: true }));
    e.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: '. ', bubbles: true, cancelable: true }));
  });
  verif('F17 : double espace façon iOS → deux espaces, pas de « . » (3 variantes)', [r1, r2, r3], ['ATIS  OK', 'ATIS  OK', 'ATIS  OK']);
  const r4 = await noteIOS(1000, () => {});
  await pg6.evaluate(() => {});
  verif('F17 : un « . » tapé normalement reste un « . »', await (async () => {
    await appuiLong(pg6, { x: 450, y: 1090 }); // sous la note 1000–1080 (pas sur son bord)
    await pg6.waitForSelector('.editeur-note');
    await pg6.keyboard.type('FL 120. OK');
    const t = await texteEditeur(pg6);
    await pg6.click('#note-termine');
    return [r4, t];
  })(), ['ATIS OK', 'FL 120. OK']);

  // F16 : réimport
  await saisir(pg6, 'pax', '3');
  await carburant(pg6, 'miniKg', { total: '2500' }); // mini décollage tapé à la main
  await pg6.setInputFiles('#choix-fichiers', logA);
  await attendre(pg6, () => /Log déjà importé/.test(document.querySelector('#message').textContent));
  verif('F16 : même log → « Log déjà importé », rien ne change', [/Log déjà importé/.test(await msg6()), await indication(pg6), await pg6.isHidden('#dlg-choix')], [true, 'Étape 1 / 1', true]);
  const logB = await fauxLog(pg6, { dep: 'PPPP', arr: 'QQQQ', date: 'Mar 3, 2030', etd: '0700', fl: '230', nm: '320', fuel: { ...FUEL_A, dest: 1600, min: 2200 }, pages: 2 });
  await pg6.setInputFiles('#choix-fichiers', logB);
  await pg6.waitForSelector('#dlg-choix:not([hidden])');
  const dlg6 = () => pg6.evaluate(() => ({ titre: document.querySelector('#choix-titre').textContent, liste: [...document.querySelectorAll('#choix-liste li')].map((l) => l.textContent), avis: document.querySelector('#choix-avis').hidden ? '' : document.querySelector('#choix-avis').textContent, boutons: [...document.querySelectorAll('#choix-boutons button')].map((b) => b.textContent) }));
  let d6 = await dlg6();
  verif('F16 : log modifié → « Mettre à jour la fiche ? » avec la liste des changements (mini tapé non proposé)', [d6.titre, d6.liste, d6.boutons], ['Mettre à jour la fiche ?', ['FL 180 → 230', 'Nm 300 → 320', 'Délestage 1349 → 1600'], ['Mettre à jour', 'Créer une nouvelle fiche', 'Annuler']]);
  vrai('F16 : avis « vos saisies sont gardées », pas d’avis « déjà envoyé » (pas envoyé)', /sont gardées/.test(d6.avis) && !/envoyé/.test(d6.avis), d6.avis);
  await pg6.screenshot({ path: path.join(SORTIES, 'ecran-reimport.png') }); images.push('ecran-reimport.png');
  await pg6.tap('#choix-boutons [data-v="annuler"]');
  await pg6.waitForTimeout(300);
  t6 = await textes(pg6);
  let b6 = await base6();
  verif('F16 : Annuler → rien ne change (fiche, PDF gardé)', [t6.fl, b6.fiches.length, b6.logs.length], ['180', 1, 1]);
  await pg6.setInputFiles('#choix-fichiers', logB);
  await pg6.waitForSelector('#dlg-choix:not([hidden])');
  await pg6.tap('#choix-boutons [data-v="nouvelle"]');
  await pg6.waitForFunction(() => / 2$/.test(document.querySelector('#indication').textContent));
  b6 = await base6();
  verif('F16 : Créer une nouvelle fiche → 2 fiches, 2 PDF', [b6.fiches.length, b6.logs.length, b6.fiches.map((f) => f.fl).sort()], [2, 2, ['180', '230']]);
  // Deux fiches du même trajet ce jour-là → l'appli demande laquelle
  const logC = await fauxLog(pg6, { dep: 'PPPP', arr: 'QQQQ', date: 'Mar 3, 2030', etd: '0700', fl: '250', nm: '300', fuel: { ...FUEL_A, min: 2300 }, pages: 3 });
  await pg6.setInputFiles('#choix-fichiers', logC);
  await pg6.waitForSelector('#dlg-choix:not([hidden])');
  d6 = await dlg6();
  verif('F16 : deux fiches du même trajet → choix demandé', [d6.titre, d6.boutons], ['Quelle fiche mettre à jour ?', ['Étape 1 — ETD 07:00', 'Étape 2 — ETD 07:00', 'Créer une nouvelle fiche', 'Annuler']]);
  const idF1 = b6.fiches.find((f) => f.fl === '180').id;
  await pg6.tap(`#choix-boutons [data-v="${idF1}"]`);
  await pg6.waitForFunction(() => document.querySelector('#choix-titre').textContent === 'Mettre à jour la fiche ?');
  d6 = await dlg6();
  verif('F16 : puis liste des changements de la fiche choisie', d6.liste, ['FL 180 → 250']);
  await pg6.tap('#choix-boutons [data-v="maj"]');
  await attendre(pg6, () => /Fiche mise à jour/.test(document.querySelector('#message').textContent));
  b6 = await base6();
  const f1 = b6.fiches.find((f) => f.id === idF1);
  const nm6 = await pg6.evaluate(async (ns) => { const nm = await import('./js/notes.js'); return ns.map((n) => nm.texteNote(n)); }, f1.notes);
  verif('F16 : Mettre à jour → valeurs du log remplacées, saisies gardées (PAX, carburants, SLOT, mini tapé, notes)', [f1.fl, f1.pax, f1.fuelDep, f1.slot1, f1.miniKg, f1.miniCode, nm6.includes(NEUF), b6.fiches.length], ['250', '3', '3000', '0930', '2500', 'QQQQ', true, 2]);
  verif('F16 : le PDF du bouton LOG devient le nouveau (l’ancien est retiré)', [b6.logs.find((l) => l.cle === f1.log).taille, b6.logs.length], [logC.buffer.length, 2]);
  // F19 : un mini décollage NON tapé suit le nouveau log
  verif('F19 : mini décollage non tapé (2e fiche) = valeur du log', b6.fiches.find((f) => f.id !== idF1).miniKg, '2200');
  // Vol déjà envoyé au Carnet → avertissement
  await majBase6({ id: idF1, carnet: { avion: '999', copi: 'ZZZ', fonction: 'CDB', regles: 'IFR', approches: '1', atterrissages: '1', mission: 'ESSAI', envoyeLe: '2030-03-03T12:00:00.000Z', remplace: false } });
  await recharger6();
  const logD = await fauxLog(pg6, { dep: 'PPPP', arr: 'QQQQ', date: 'Mar 3, 2030', etd: '0700', fl: '270', nm: '300', fuel: FUEL_A });
  await pg6.setInputFiles('#choix-fichiers', logD);
  await pg6.waitForSelector('#dlg-choix:not([hidden])');
  await pg6.tap(`#choix-boutons [data-v="${idF1}"]`);
  await pg6.waitForFunction(() => document.querySelector('#choix-titre').textContent === 'Mettre à jour la fiche ?');
  d6 = await dlg6();
  vrai('F16 : vol déjà envoyé → « un nouvel envoi remplacera l’ancien »', /déjà été envoyé au Carnet de vol : un nouvel envoi remplacera l’ancien/.test(d6.avis), d6.avis);
  await pg6.tap('#choix-boutons [data-v="maj"]');
  await attendre(pg6, () => /Fiche mise à jour/.test(document.querySelector('#message').textContent));
  b6 = await base6();
  verif('F16 : marque « envoyé » et Carnet gardés après mise à jour', [b6.fiches.find((f) => f.id === idF1).carnet.envoyeLe, b6.fiches.find((f) => f.id === idF1).fl], ['2030-03-03T12:00:00.000Z', '270']);

  // F17 : copier / coller de la note → 9 espaces gardés, même largeur
  await allerA6(0);
  const nFreq = await pg6.evaluate(() => { const t = [...document.querySelectorAll('#calque-notes text')].find((x) => x.textContent.includes('FREQU')); const g = t.closest('.note').querySelector('.note-fond'); return { x: +g.getAttribute('x'), y: +g.getAttribute('y') }; });
  const pF = await versEcran(pg6, nFreq.x + 20, nFreq.y + 8);
  await pg6.mouse.click(pF.x, pF.y);
  await pg6.waitForSelector('#barre-note:not([hidden])');
  await pg6.click('#note-copier');
  await pg6.tap('#btn-suiv');
  await pg6.click('#btn-coller');
  await pg6.waitForTimeout(300);
  const colle6 = await pg6.evaluate(() => { const t = [...document.querySelectorAll('#calque-notes text')].find((x) => x.textContent.includes('FREQU')); return t ? [t.textContent, +t.getComputedTextLength().toFixed(1)] : null; });
  verif('F17 : copier / coller sur une autre fiche → 9 espaces, même largeur', colle6, [NEUF, e6.largeurEcran]);

  // F21 : Carnet de vol par étape (3 étapes)
  await majBase6({ sansCarnet: true });
  const logE = await fauxLog(pg6, { dep: 'RRRR', arr: 'SSSS', date: 'Mar 3, 2030', etd: '0900', fuel: FUEL_A });
  await recharger6();
  await pg6.setInputFiles('#choix-fichiers', logE);
  await pg6.waitForFunction(() => / 3$/.test(document.querySelector('#indication').textContent));
  const ouvrirCarnet6 = async (i) => { await allerA6(i); await pg6.tap('#btn-carnet'); await pg6.waitForSelector('#dlg-carnet:not([hidden])'); };
  const fermerCarnet6 = async () => { await pg6.tap('#carnet-fermer'); await pg6.waitForSelector('#dlg-carnet', { state: 'hidden' }); };
  const volet6 = () => pg6.evaluate(() => [document.querySelector('#carnet-avion').value, document.querySelector('#carnet-copi').value, document.querySelector('#carnet-mission').value]);
  await ouvrirCarnet6(0);
  await pg6.fill('#carnet-avion', '999'); await pg6.fill('#carnet-copi', 'ZZZ'); await pg6.fill('#carnet-mission', 'ESSAI');
  await fermerCarnet6();
  await ouvrirCarnet6(1);
  const v2 = await volet6();
  await fermerCarnet6();
  await ouvrirCarnet6(2);
  const v3 = await volet6();
  await pg6.fill('#carnet-copi', 'YYY');
  await fermerCarnet6();
  verif('F21 : première ouverture d’une étape → valeurs de l’étape précédente', [v2, v3], [['999', 'ZZZ', 'ESSAI'], ['999', 'ZZZ', 'ESSAI']]);
  await ouvrirCarnet6(1);
  await pg6.fill('#carnet-avion', '998');
  await fermerCarnet6();
  const carnets6 = async () => { const b = await base6(); return b.fiches.sort((a, c) => (a.etape || '').localeCompare(c.etape || '')).map((f) => f.carnet ? [f.carnet.avion, f.carnet.copi] : null); };
  verif('F21 : avion changé à l’étape 2 → étape 1 inchangée, étape 3 mise à jour, seul l’avion recopié', await carnets6(), [['999', 'ZZZ'], ['998', 'ZZZ'], ['998', 'YYY']]);
  const id3 = (await base6()).fiches.find((f) => f.etape === '3').id;
  await majBase6({ id: id3, envoyeLe: '2030-03-03T15:00:00.000Z' });
  await recharger6();
  await ouvrirCarnet6(1);
  await pg6.fill('#carnet-avion', '997');
  await pg6.tap('#carnet-regles [data-v="VFR"]');
  await fermerCarnet6();
  const b6f = await base6();
  verif('F21 : étape 3 déjà envoyée → inchangée', b6f.fiches.find((f) => f.id === id3).carnet.avion, '998');
  await recharger6();
  await ouvrirCarnet6(1);
  verif('F21 : valeurs enregistrées dès la saisie (après rechargement)', await volet6(), ['997', 'ZZZ', 'ESSAI']);
  await fermerCarnet6();
  await ctx6.close();

  verif('Aucun appel réseau extérieur', exterieures, []);
  await nav.close(); srv.close();
  console.log('\nImages à vérifier :');
  for (const i of images) console.log('  ' + path.join(SORTIES, i));
  console.log('  ' + path.join(SORTIES, 'mesures-positions.txt'));
  console.log(ko ? `\n${ko} échec(s)` : '\nTous les tests WebKit sont OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
