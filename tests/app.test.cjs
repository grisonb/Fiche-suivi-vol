// Test de bout en bout dans WebKit (moteur de Safari), profil iPad, sans aucun accès réseau extérieur.
// Le Carnet de vol est testé avec un FAUX NAS local (jamais le vrai).
// Lancer : outils/nodew.sh tests/app.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const { webkit, demarrerServeur, rendrePdf, decouperPng, RACINE, FAUX_NAS } = require('./commun.cjs');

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
async function fauxLog(pg, { dep, arr, date, etd }) {
  const b64 = await pg.evaluate(async ({ dep, arr, date, etd }) => {
    const { PDFDocument, StandardFonts } = window.PDFLib;
    const d = await PDFDocument.create();
    const p = d.addPage([612, 792]);
    const f = await d.embedFont(StandardFonts.Helvetica);
    const t = (s, x, y) => p.drawText(s, { x, y, size: 9, font: f });
    t(`${dep} — ${arr} (${date}) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
    t('ETE', 18, 724); t('0h50m', 18, 712);
    t('Distance', 65, 724); t('250NM', 65, 712);
    t('ETD', 246, 724); t(`${etd}Z`, 246, 712);
    t('Altitude', 544, 724); t('FL190', 544, 712);
    return btoa(String.fromCharCode(...await d.save()));
  }, { dep, arr, date, etd });
  return { name: `log-fictif-${dep}-${arr}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(b64, 'base64') };
}

async function telechargerPdf(pg, nom) {
  await pg.tap('#btn-pdf');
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
async function glisser(pg, de, a, { pendant } = {}) {
  const p0 = await versEcran(pg, de.x, de.y);
  await pg.mouse.move(p0.x, p0.y);
  await pg.mouse.down();
  // le point d'arrivée est calculé sans refaire défiler la page
  const p1 = await pg.evaluate(([x, y, x0, y0, cx, cy]) => {
    const svg = document.getElementById('fiche');
    const m = svg.getScreenCTM();
    let p = svg.createSVGPoint(); p.x = x; p.y = y; p = p.matrixTransform(m);
    return { x: p.x, y: p.y };
  }, [a.x, a.y]);
  const etapes = 8;
  for (let i = 1; i <= etapes; i++) await pg.mouse.move(p0.x + (p1.x - p0.x) * i / etapes, p0.y + (p1.y - p0.y) * i / etapes);
  let res = null;
  if (pendant) res = await pendant();
  await pg.mouse.up();
  return res;
}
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
  // Styles (police, couleur)
  const style = (cle) => pg.$eval(`#calque-textes text[data-cle="${cle}"]`, (e) => [e.getAttribute('font-family'), e.getAttribute('fill'), e.getAttribute('stroke') || '']);
  verif('Carburant prévu : Black Ops One violet', (await style('conso')).slice(0, 2), ['"Black Ops One"', '#5b0a91']);
  verif('Date : Helvetica-Bold bleu', (await style('date'))[1], '#0b2a8a');

  let r = await saisir(pg, 'etape', '1');
  verif('Tap étape : focus dans la case', r.focus, 'saisie-valeur');
  verif('Tap étape : clavier numérique', r.mode, 'numeric');
  r = await saisir(pg, 'miniCode', 'zzzy');
  verif('Tap mini OACI : clavier texte', r.mode, 'text');

  // Fenêtre carburant (G / D / TOTAL)
  let c = await carburant(pg, 'miniKg', { total: '1500' });
  verif('Mini kg : fenêtre carburant, focus sur TOTAL', c.focus, 'fuel-split-total');
  c = await carburant(pg, 'fuelDep', { g: '1200', d: '1180' });
  verif('Carburant G 1200 + D 1180 → TOTAL calculé', c.totalAffiche, '2380');
  await carburant(pg, 'fuelArr', { total: '1500' });
  let tt = await textes(pg);
  verif('Carburant réel départ', tt.fuelDep, '2380');
  verif('Carburant réel arrivée (total direct)', tt.fuelArr, '1500');
  verif('Consommation réelle calculée', tt.consoReelle, '880');
  verif('Cases vertes : Patrick Hand noir + contour 0,9 pt', await style('fuelDep'), ['"Patrick Hand"', '#000000', '#000000']);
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
  await pg.tap('#btn-note');
  verif('Bouton Note : mode tracé', await pg.getAttribute('#btn-note', 'aria-pressed'), 'true');
  await glisser(pg, { x: 60, y: 690 }, { x: 420, y: 760 });
  await pg.waitForSelector('.editeur-note');
  verif('Tracé : zone de texte ouverte avec le focus', await pg.evaluate(() => document.activeElement && document.activeElement.classList.contains('editeur-note')), true);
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
  let notes = await geomNotes(pg);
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

  // 2e note, déplacée pour s'aligner (bord gauche → trait vertical ; haut → trait horizontal)
  await pg.tap('#btn-note');
  await glisser(pg, { x: 500, y: 900 }, { x: 700, y: 950 });
  await pg.waitForSelector('.editeur-note');
  await pg.keyboard.type('Seconde note');
  await pg.click('#note-termine');
  notes = await geomNotes(pg);
  const n2 = notes.find((n) => n.id !== n1.id);
  const g1 = await glisser(pg, { x: n2.x + 20, y: n2.y + 10 }, { x: n1.x + 3 + 20, y: n2.y + 10 }, { pendant: () => guidesAffiches(pg) });
  verif('Alignement vertical : trait en pointillés pendant le déplacement', g1.includes('v'), true);
  notes = await geomNotes(pg);
  let n2b = notes.find((n) => n.id === n2.id);
  verif('Aimantation : bords gauches alignés', n2b.x, n1.x);
  const g2 = await glisser(pg, { x: n2b.x + 20, y: n2b.y + 10 }, { x: n2b.x + 120, y: n1.y + 2 + 10 }, { pendant: () => guidesAffiches(pg) });
  verif('Alignement horizontal : trait en pointillés', g2.includes('h'), true);
  notes = await geomNotes(pg);
  n2b = notes.find((n) => n.id === n2.id);
  verif('Aimantation : hauts alignés', n2b.y, n1.y);
  verif('Traits d\u2019alignement effacés après le geste', (await guidesAffiches(pg)).length, 0);
  // Limites haute et basse
  await glisser(pg, { x: n2b.x + 20, y: n2b.y + 10 }, { x: n2b.x + 20, y: 300 });
  notes = await geomNotes(pg);
  n2b = notes.find((n) => n.id === n2.id);
  verif('Limite haute : la note ne monte pas sur la fiche', n2b.y, 632);
  await glisser(pg, { x: n2b.x + 20, y: n2b.y + 10 }, { x: n2b.x + 20, y: 1169 });
  notes = await geomNotes(pg);
  n2b = notes.find((n) => n.id === n2.id);
  verif('Limite basse : bas de la note à 1150', +(n2b.y + n2b.h).toFixed(1), 1150);
  // Redimensionnement par un coin (sélection puis coin haut-gauche, puis coin bas-droit)
  await glisser(pg, { x: n2b.x + 20, y: n2b.y + 10 }, { x: n2b.x + 20, y: 1000 });
  notes = await geomNotes(pg);
  n2b = notes.find((n) => n.id === n2.id);
  await glisser(pg, { x: n2b.x + n2b.l, y: n2b.y + n2b.h }, { x: n2b.x + n2b.l + 60, y: n2b.y + n2b.h + 40 });
  notes = await geomNotes(pg);
  const n2c = notes.find((n) => n.id === n2.id);
  vrai('Redimensionnement par le coin : +60 × +40 (à 1 unité près)', Math.abs(n2c.l - n2b.l - 60) <= 1 && Math.abs(n2c.h - n2b.h - 40) <= 1, `${(n2c.l - n2b.l).toFixed(1)} × ${(n2c.h - n2b.h).toFixed(1)}`);
  await glisser(pg, { x: n2c.x + n2c.l, y: n2c.y + n2c.h }, { x: n2c.x + n2c.l, y: 1169 });
  notes = await geomNotes(pg);
  verif('Redimensionnement : jamais sous la limite basse', +(notes.find((n) => n.id === n2.id).y + notes.find((n) => n.id === n2.id).h).toFixed(1), 1150);

  // Capture écran de la page complète (fiche + notes) avant d'aller plus loin
  await pg.tap('#note-fermer').catch(() => {});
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
  await pg.waitForSelector('#barre-note-selection:not([hidden])');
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
  const mesures = await pg.evaluate(async ([ECH]) => {
    const fiche = await import('./js/fiche.js');
    const imp = await import('./js/impression.js');
    const pol = await import('./js/polices.js');
    const lire = async (c) => new Uint8Array(await (await fetch(c)).arrayBuffer());
    const tous = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol', 1); r.onsuccess = () => { const q = r.result.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); }; });
    const pleine = tous.find((f) => f.fuelDep);
    const vide = { id: 'vide' };
    const modele = await lire('modele/modele.pdf');
    const rendre = async (f) => {
      const oct = await imp.genererPdf({ PDFLib: window.PDFLib, fontkit: window.fontkit, modele, fiches: [{ ...f, notes: [] }], lireOctets: lire });
      const pdfjs = await import('./vendor/pdf.min.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.mjs';
      const d = await pdfjs.getDocument({ data: oct }).promise;
      const p = await d.getPage(1);
      const vp = p.getViewport({ scale: ECH });
      const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      await p.render({ canvasContext: x, viewport: vp }).promise;
      return x.getImageData(0, 0, c.width, c.height);
    };
    const A = await rendre(pleine), B = await rendre(vide);
    const W = A.width;
    const pxU = ECH * imp.K * fiche.S; // pixels par unité 827
    const px = (img, x, y) => { const i = (y * W + x) * 4; return [img.data[i], img.data[i + 1], img.data[i + 2]]; };
    const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
    const groupes = {};
    for (const t of fiche.textesFiche(pleine)) (groupes[t.cle] = groupes[t.cle] || []).push(t);
    const sansCase = ['altCode', 'altDist', 'altFuel', 'pax'];
    const res = [];
    for (const [cle, ts] of Object.entries(groupes)) {
      const x0 = Math.floor(Math.min(...ts.map((t) => t.x)) * pxU) - 4, x1 = Math.ceil(Math.max(...ts.map((t) => t.x + t.largeur)) * pxU) + 4;
      const y0 = Math.floor(Math.min(...ts.map((t) => t.y - t.taille * 1.05 / fiche.S)) * pxU), y1 = Math.ceil(Math.max(...ts.map((t) => t.y + t.taille * 0.3 / fiche.S)) * pxU);
      let it = 1e9, ib = -1, il = 1e9, ir = -1;
      for (let y = Math.max(0, y0); y <= y1; y++) for (let x = Math.max(0, x0); x <= x1; x++) {
        if (dist(px(A, x, y), px(B, x, y)) > 90) { it = Math.min(it, y); ib = Math.max(ib, y); il = Math.min(il, x); ir = Math.max(ir, x); }
      }
      if (ib < 0) { res.push({ cle, erreur: 'texte introuvable' }); continue; }
      // Bord de la case sur le modèle vide : trait (≥ 12 px de long) de couleur nettement différente du fond de la case.
      const cy = Math.round((it + ib) / 2), cx = Math.round((il + ir) / 2);
      const colonnes = [il + Math.round((ir - il) * 0.25), cx, il + Math.round((ir - il) * 0.75)];
      const fondCase = px(B, Math.max(0, il - 2), cy);
      // trait = au moins 10 pixels sombres sur 17 le long du trait (bande de 3 pixels : bords courbes des ovales)
      const sombre = (x, y) => x >= 0 && y >= 0 && x < W && y < A.height && dist(px(B, x, y), fondCase) >= 150;
      const estBord = (x, y, horiz) => {
        if (!sombre(x, y)) return false;
        let n = 0;
        for (let k = -8; k <= 8; k++) {
          const ok = horiz ? (sombre(x + k, y - 1) || sombre(x + k, y) || sombre(x + k, y + 1)) : (sombre(x - 1, y + k) || sombre(x, y + k) || sombre(x + 1, y + k));
          if (ok) n++;
        }
        return n >= 10;
      };
      let hautBord = -1, basBord = -1;
      const hauts = [], bas = [];
      for (const x of colonnes) {
        let h = -1, b = -1;
        for (let y = it - 1; y > it - 200 && y > 0; y--) if (estBord(x, y, true)) { h = y; break; }
        for (let y = ib + 1; y < ib + 200 && y < A.height - 1; y++) if (estBord(x, y, true)) { b = y; break; }
        if (h >= 0) hauts.push(h); if (b >= 0) bas.push(b);
      }
      hautBord = hauts.length ? Math.max(...hauts) : -1;
      basBord = bas.length ? Math.min(...bas) : -1;
      let gaucheBord = -1, droiteBord = -1;
      for (let x = il - 1; x > il - 400 && x > 0; x--) if (estBord(x, cy, false)) { gaucheBord = x; break; }
      for (let x = ir + 1; x < ir + 400 && x < W - 1; x++) if (estBord(x, cy, false)) { droiteBord = x; break; }
      const u = (v) => +(v / pxU).toFixed(1);
      res.push({
        cle, sansCase: sansCase.includes(cle),
        encre: [u(il), u(it), u(ir), u(ib)],
        ecartHaut: hautBord >= 0 ? u(it - hautBord - 1) : null, ecartBas: basBord >= 0 ? u(basBord - ib - 1) : null,
        ecartGauche: gaucheBord >= 0 ? u(il - gaucheBord - 1) : null, ecartDroite: droiteBord >= 0 ? u(droiteBord - ir - 1) : null,
      });
    }
    return res;
  }, [ECH]);
  const lignesRapport = ['Mesure des positions sur le PDF (unités 827) : écart entre le texte et le bord de sa case', 'champ ; haut ; bas ; différence haut-bas ; gauche ; droite ; verdict ; y qui centrerait'];
  const decentres = [];
  for (const m of mesures) {
    if (m.erreur) { ko++; console.log(`KO  Position ${m.cle} : ${m.erreur}`); continue; }
    if (m.sansCase) {
      const ok = m.ecartBas !== null && m.ecartBas >= 0;
      lignesRapport.push(`${m.cle} ; ${m.ecartHaut} ; ${m.ecartBas} ; - ; ${m.ecartGauche} ; ${m.ecartDroite} ; sur la ligne (pas de case)`);
      vrai(`Position ${m.cle} : au-dessus de sa ligne`, ok, `écart bas ${m.ecartBas}`);
      continue;
    }
    const dedans = [m.ecartHaut, m.ecartBas, m.ecartGauche, m.ecartDroite].every((v) => v !== null && v >= 0);
    const diff = dedans ? +(m.ecartHaut - m.ecartBas).toFixed(1) : null;
    const hauteurCase = dedans ? m.ecartHaut + m.ecartBas + (m.encre[3] - m.encre[1]) : 0;
    const centre = dedans && Math.abs(diff) <= Math.max(4, 0.2 * hauteurCase);
    const decalage = dedans ? +((m.ecartBas - m.ecartHaut) / 2).toFixed(1) : 0;
    lignesRapport.push(`${m.cle} ; ${m.ecartHaut} ; ${m.ecartBas} ; ${diff} ; ${m.ecartGauche} ; ${m.ecartDroite} ; ${!dedans ? 'DÉBORDE' : centre ? 'centré' : 'décentré'} ; ${centre ? '' : `y ${decalage > 0 ? '+' : ''}${decalage}`}`);
    vrai(`Position ${m.cle} : ne déborde pas de sa case`, dedans, `haut ${m.ecartHaut}, bas ${m.ecartBas}, gauche ${m.ecartGauche}, droite ${m.ecartDroite}`);
    if (centre) console.log(`OK  Position ${m.cle} : centré verticalement [haut ${m.ecartHaut} / bas ${m.ecartBas}]`);
    else { decentres.push(m.cle); console.log(`--  Position ${m.cle} : DÉCENTRÉ avec les coordonnées imposées [haut ${m.ecartHaut} / bas ${m.ecartBas}] → à vérifier (centrage : y ${decalage > 0 ? '+' : ''}${decalage})`); }
  }
  fs.writeFileSync(path.join(SORTIES, 'mesures-positions.txt'), lignesRapport.join('\n') + '\n');

  // Notes : même position à l'écran et dans le PDF (boîte de l'encre, en unités 827)
  await pg.evaluate(() => { const b = document.querySelector('#btn-suiv'); if (!b.disabled) b.click(); });
  await pg.evaluate(() => { document.querySelector('#btn-prec').click(); });
  verif('Fiche 2 / 3 pour la comparaison écran / PDF', await indication(pg), 'Étape 2 / 3');
  const comp = await pg.evaluate(async ([b64, ECH]) => {
    const fiche = await import('./js/fiche.js');
    const imp = await import('./js/impression.js');
    const notesMod = await import('./js/notes.js');
    const tous = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol', 1); r.onsuccess = () => { const q = r.result.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); }; });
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
  await pg.tap('#btn-reglages');
  await pg.fill('#reglage-adresse', BASE + 'faux-nas');
  await pg.fill('#reglage-cle', FAUX_NAS.cle);
  verif('Réglages : saisie masquée', await pg.$$eval('#reglage-adresse, #reglage-cle', (x) => x.map((i) => i.type)), ['password', 'password']);
  await pg.tap('#reglages-enregistrer');
  await attendre(pg, () => (JSON.parse(localStorage.getItem('fsv-carnet-missions') || '{}').missions || []).length > 0);
  verif('Liste des missions lue (GET, sans données de vol)', FAUX_NAS.requetes.map((q) => [q.methode, q.action, q.corps]), [['GET', 'missions-liste', '']]);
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
  verif('Aucun envoi de vol avant l\u2019appui sur le bouton', FAUX_NAS.requetes.filter((q) => q.methode === 'POST').length, 0);
  verif('Bouton Envoyer actif', await pg.isDisabled('#carnet-envoyer'), false);
  await pg.tap('#carnet-envoyer');
  await attendre(pg, () => /Carnet de vol/.test(document.querySelector('#carnet-etat').textContent) && !/Envoi/.test(document.querySelector('#carnet-etat').textContent));
  verif('Envoi OK : message', await pg.textContent('#carnet-etat'), 'Vol envoyé au Carnet de vol');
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
  const post = FAUX_NAS.requetes.filter((q) => q.methode === 'POST');
  verif('En-têtes : clé X-Carnet-Cle, action vol-depot', [post.length, post[0] && post[0].action, post[0] && post[0].cle === FAUX_NAS.cle], [1, 'vol-depot', true]);
  vrai('Marque « envoyé le … » sur la fiche', /envoyé le/.test(await pg.textContent('#marque-carnet')));
  await pg.tap('#carnet-envoyer');
  await attendre(pg, () => /remplacé/.test(document.querySelector('#carnet-etat').textContent));
  verif('2e envoi du même vol : remplacé', await pg.textContent('#carnet-etat'), 'Vol remplacé dans le Carnet de vol');
  verif('2e envoi : même id, un seul vol au Carnet', Object.keys(FAUX_NAS.vols).length, 1);
  // NAS éteint
  FAUX_NAS.mode = 'eteint';
  await pg.tap('#carnet-envoyer');
  await attendre(pg, () => /ne répond pas/.test(document.querySelector('#carnet-etat').textContent));
  vrai('NAS éteint : « Le NAS ne répond pas, réessaie plus tard »', /Le NAS ne répond pas, réessaie plus tard/.test(await pg.textContent('#carnet-etat')));
  verif('NAS éteint : bouton Réessayer', await pg.isVisible('#carnet-reessayer'), true);
  FAUX_NAS.mode = 'ok';
  await pg.tap('#carnet-reessayer');
  await attendre(pg, () => /remplacé/.test(document.querySelector('#carnet-etat').textContent));
  verif('Réessayer après retour du NAS', await pg.textContent('#carnet-etat'), 'Vol remplacé dans le Carnet de vol');
  // Clé refusée
  await pg.tap('#carnet-fermer');
  await pg.evaluate(() => { const r = JSON.parse(localStorage.getItem('fsv-carnet-reglages')); r.cle = 'mauvaise-cle'; localStorage.setItem('fsv-carnet-reglages', JSON.stringify(r)); });
  await pg.tap('#btn-carnet');
  await pg.tap('#carnet-envoyer');
  await attendre(pg, () => /Clé/.test(document.querySelector('#carnet-etat').textContent));
  vrai('Clé refusée : message', /Clé du Carnet refusée/.test(await pg.textContent('#carnet-etat')), await pg.textContent('#carnet-etat'));
  await pg.tap('#carnet-fermer');
  await pg.evaluate((c) => { const r = JSON.parse(localStorage.getItem('fsv-carnet-reglages')); r.cle = c; localStorage.setItem('fsv-carnet-reglages', JSON.stringify(r)); }, FAUX_NAS.cle);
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
  verif('Envois de vol = appuis sur le bouton (2 + 1 réessai + 1 clé refusée + 1 éteint)', FAUX_NAS.requetes.filter((q) => q.methode === 'POST').length, 5);
  vrai('Requêtes GET sans donnée de vol', FAUX_NAS.requetes.filter((q) => q.methode === 'GET').every((q) => q.corps === '' && q.action === 'missions-liste'));
  verif('Carnet jamais imprimé : rien du volet dans le SVG de la fiche', await pg.$$eval('#fiche text', (ts) => ts.some((t) => /M999|ABE|Mission fictive/.test(t.textContent))), false);

  // ===== 5. PDF 1 et 2 fiches, suppression, portrait, nouvelle journée =====
  await pg.tap('#btn-supprimer');
  await pg.waitForSelector('#dlg-confirmer:not([hidden])');
  await pg.tap('#confirmer-non');
  verif('Suppression annulée', await indication(pg), 'Étape 3 / 3');
  await pg.tap('#btn-supprimer');
  await pg.tap('#confirmer-oui');
  await attendre(pg, () => document.querySelector('#indication').textContent === 'Étape 2 / 2');
  verif('Fiche supprimée', await indication(pg), 'Étape 2 / 2');
  pdf = await telechargerPdf(pg, 'test-2-fiches.pdf');
  verif('PDF 2 fiches : 1 feuille A4 paysage', pdf.info, { pages: 1, tailles: [[841.92, 595.32]] });
  await rendrePdf(nav, BASE, pdf.octets, path.join(SORTIES, 'pdf-2-fiches-p1.png'), 1, 2); images.push('pdf-2-fiches-p1.png');
  await pg.tap('#btn-prec');
  await pg.tap('#btn-supprimer');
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
  await pg.screenshot({ path: path.join(SORTIES, 'ecran-portrait.png') }); images.push('ecran-portrait.png');
  vrai('Portrait : fiche affichée sur toute la largeur', await pg.$eval('#fiche', (s) => s.getBoundingClientRect().width > 760));

  await pg.tap('#btn-nouvelle');
  await pg.waitForSelector('#dlg-confirmer:not([hidden])');
  await pg.tap('#confirmer-oui');
  await attendre(pg, () => document.querySelector('#indication').textContent === 'Aucune fiche');
  verif('Nouvelle journée : tout effacé', await indication(pg), 'Aucune fiche');
  verif('Aucune fenêtre alert/confirm du navigateur', fenetres, []);
  await ctx.close();

  // ===== 6. Hors ligne (service worker) =====
  FAUX_NAS.requetes.length = 0;
  const ctx2 = await nav.newContext({ ...IPAD, serviceWorkers: 'allow' });
  await surveiller(ctx2);
  const pg2 = await ctx2.newPage();
  pg2.on('pageerror', (e) => { ko++; console.log('KO  erreur JavaScript (hors ligne) :', e.message); });
  await pg2.goto(BASE);
  await pg2.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  // réglages + liste des missions lue une fois en ligne
  await pg2.evaluate(([a, c]) => localStorage.setItem('fsv-carnet-reglages', JSON.stringify({ adresse: a, cle: c })), [BASE + 'faux-nas', FAUX_NAS.cle]);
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

  verif('Aucun appel réseau extérieur', exterieures, []);
  await nav.close(); srv.close();
  console.log('\nImages à vérifier :');
  for (const i of images) console.log('  ' + path.join(SORTIES, i));
  console.log('  ' + path.join(SORTIES, 'mesures-positions.txt'));
  console.log(ko ? `\n${ko} échec(s)` : '\nTous les tests WebKit sont OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
