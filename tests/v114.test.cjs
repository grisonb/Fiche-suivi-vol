// Test ciblé et COURT de la v1.14 (F52 à F59) + contrôle rapide import / Carnet / PDF. La synchro (F60) est testée
// à part : tests/v114-synchro.test.cjs. Faux NAS local seulement (tests/commun.cjs). Tous les PDF sont FICTIFS (2030,
// OACI inventés). Captures : téléphone 360 px et iPad paysage, dans tests/sorties/v114-*.png.
// Lancement : outils/nodew.sh tests/v114.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, rendrePdf, RACINE, FAUX_NAS, FAUX_SYNC } = require('./commun.cjs');
const { fabriquerFdm } = require('./fausse-fdm.cjs');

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
const IPAD = { viewport: { width: 1080, height: 810 }, deviceScaleFactor: 2, hasTouch: true, userAgent: UA_IPAD };
const TEL = { viewport: { width: 360, height: 780 }, deviceScaleFactor: 2.6, hasTouch: true, isMobile: true, userAgent: UA_ANDROID };

const fichier = (name, octets) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from(octets) });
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
async function pdfScanne() { // image seulement (aucun texte)
  const d = await PDFLib.PDFDocument.create();
  d.addPage([595, 842]).drawRectangle({ x: 60, y: 500, width: 300, height: 120, color: PDFLib.rgb(0.3, 0.3, 0.3) });
  return d.save();
}
const LOGS = [
  { dep: 'TTTT', arr: 'PPPP', date: 'Mar 10, 2030', etd: '2330', eta: '0010' },
  { dep: 'PPPP', arr: 'QQQQ', date: 'Mar 11, 2030', etd: '0830', eta: '0915' },
  { dep: 'QQQQ', arr: 'RRRR', date: 'Mar 11, 2030', etd: '1000', eta: '1100' },
  { dep: 'RRRR', arr: 'PPPP', date: 'Mar 11, 2030', etd: '1400', eta: '1445' },
];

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
  while (await pg.isVisible('#dlg-choix') || await pg.isVisible('#dlg-confirmer')) {
    if (await pg.isVisible('#dlg-confirmer')) await pg.tap('#confirmer-oui'); else await pg.tap('#choix-boutons .bouton:not(.bouton-fermer)');
    await pg.waitForTimeout(300);
  }
}
const msg = (pg) => pg.textContent('#message');
async function menu(pg, id) {
  if (await pg.isHidden('#menu')) await pg.tap('#btn-menu');
  await pg.waitForSelector('#menu:not([hidden])');
  await pg.tap(id);
}
async function saisir(pg, cle, valeur) {
  await pg.$eval(`#calque-zones rect[data-cle="${cle}"]`, (r) => r.scrollIntoView({ block: 'center' }));
  await pg.tap(`#calque-zones rect[data-cle="${cle}"]`);
  await pg.waitForSelector('#dlg-saisie:not([hidden])');
  await pg.fill('#saisie-valeur', valeur);
  await pg.tap('#saisie-valider');
  await pg.waitForSelector('#dlg-saisie', { state: 'hidden', timeout: 3000 });
}
// Point de l'écran d'un point de la fiche (unités 827), après défilement pour le rendre visible.
const ecran = (pg, x, y) => pg.evaluate(([x, y]) => {
  const s = document.getElementById('fiche');
  const k = s.getBoundingClientRect().width / 827;
  const sc = document.getElementById('scene');
  const r0 = s.getBoundingClientRect();
  const yEcran = r0.top + y * k;
  const sr = sc.getBoundingClientRect();
  if (yEcran < sr.top + 60 || yEcran > sr.bottom - 60) sc.scrollTop += yEcran - (sr.top + sr.height / 2);
  const r = s.getBoundingClientRect();
  return { x: r.left + x * k, y: r.top + y * k };
}, [x, y]);
async function appuiLong(pg, p) {
  await pg.mouse.move(p.x, p.y); await pg.mouse.down(); await pg.waitForTimeout(750); await pg.mouse.up(); await pg.waitForTimeout(250);
}
async function appuiLongSur(pg, sel) {
  const b = await pg.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await appuiLong(pg, b);
}
const boutonsChoix = (pg) => pg.$$eval('#choix-boutons .bouton', (x) => x.map((b) => [b.textContent, b.disabled, b.classList.contains('bouton-fermer')]));
const retour = async (pg) => { await pg.waitForTimeout(100); await pg.evaluate(() => history.back()); await pg.waitForTimeout(350); };
const notesBase = (pg) => pg.evaluate(() => new Promise((ok) => {
  const r = indexedDB.open('fiche-suivi-vol');
  r.onsuccess = () => { const q = r.result.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => { ok(q.result.filter((f) => !f.type).map((f) => ({ id: f.id, arr: f.arr, notes: f.notes || [] }))); r.result.close(); }; };
}));

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const NAS = BASE + 'faux-nas';
  const nav = await webkit.launch();
  FAUX_SYNC.remettre();
  const appareil = async (nom, options) => {
    const ctx = await nav.newContext({ ...options, serviceWorkers: 'block', acceptDownloads: true });
    await ctx.clock.install({ time: new Date() });
    await ctx.route('**/*', (route) => { const u = route.request().url(); if (u.startsWith(BASE) || u.startsWith('blob:') || u.startsWith('data:')) return route.continue(); return route.abort(); });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => { if (/faux-nas\/.*access control/.test(e.message)) return; ko++; console.log(`KO  erreur JavaScript (${nom}) :`, e.message); });
    pg.on('dialog', (d) => { ko++; console.log(`KO  fenêtre du navigateur (${nom})`); d.dismiss(); });
    await pg.goto(BASE);
    await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
    // presse-papiers du système simulé (lecture / écriture)
    await pg.evaluate(() => {
      window.__pp = '';
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__pp = t; }, readText: async () => window.__pp } });
    });
    return { ctx, pg };
  };
  const fichiers = [];
  for (const l of LOGS) fichiers.push(await fauxLog(l));
  fichiers.push(fichier('FDM fictive.pdf', await fabriquerFdm(PDFLib, { numero: '00246/2030', date: '11/03/2030', etapes: [{ dep: 'PPPP', arr: 'QQQQ', pil: 'KLM', obs: '', depart: '08:30', arrivee: '09:15' }] })));

  // ===== Téléphone 360 px =====
  const T = await appareil('téléphone', TEL);
  const pT = T.pg;
  verif('Version affichée', await pT.textContent('#version'), 'v1.14');
  verif('F53 : plus de boutons « Coller » en haut', await pT.evaluate(() => [!!document.getElementById('btn-coller'), !!document.getElementById('btn-coller-toutes')]), [false, false]);
  await importer(pT, fichiers);
  verif('Import : 4 fiches', await pT.textContent('#indication'), 'Étape 1 / 4');

  // F59 : boutons du bas
  const bas = () => pT.evaluate(() => {
    const b = document.getElementById('etapes-bas');
    const groupes = [...document.querySelectorAll('.etapes-jour')].map((g) => [g.querySelector('.etapes-jour-titre').textContent, [...g.querySelectorAll('.etape-bas')].map((x) => x.textContent + (x.classList.contains('courante') ? '*' : ''))]);
    const rb = b.getBoundingClientRect(), rs = document.getElementById('scene').getBoundingClientRect();
    const c = (sel) => getComputedStyle(document.querySelector(sel)).borderTopColor;
    return { visible: getComputedStyle(b).display !== 'none', groupes, sousLaScene: rs.bottom <= rb.top + 0.5, enBas: Math.round(innerHeight - rb.bottom), couleurs: [c('.jour-1 .etape-bas'), c('.jour-2 .etape-bas'), c('#etape-bas-recap')] };
  });
  const b1 = await bas();
  verif('F59 : rangée visible, groupée J.1 / J.2, étape courante pleine, « R » à la fin', [b1.visible, b1.groupes], [true, [['J.1', ['1*']], ['J.2', ['1', '2', '3']], ['Récap.', ['R']]]]);
  verif('F59 : couleurs J.1 bleu, J.2 sarcelle, R orange', b1.couleurs, ['rgb(29, 63, 174)', 'rgb(15, 118, 110)', 'rgb(194, 65, 12)']);
  vrai('F59 : la fiche (zone qui défile) s’arrête au-dessus de la rangée, collée en bas', b1.sousLaScene && b1.enBas <= 1, JSON.stringify(b1));
  await pT.tap('.jour-2 .etape-bas >> nth=1');
  verif('F59 : toucher « 2 » de J.2 → étape 3 / 4', [await pT.textContent('#indication'), (await bas()).groupes[1][1]], ['Étape 3 / 4', ['1', '2*', '3']]);

  // Heures bloc : étape 1 de nuit (minuit), étape 2 ; les autres non saisies
  await pT.tap('.jour-1 .etape-bas');
  await saisir(pT, 'blocDep', '2350');
  await saisir(pT, 'blocArr', '0012');
  await pT.tap('.jour-2 .etape-bas >> nth=0');
  await saisir(pT, 'blocDep', '0834');
  await saisir(pT, 'blocArr', '0921');

  // F58 : FDM centré sur le cadre DATE (écran)
  const fdm = await pT.evaluate(() => { const t = document.querySelector('#calque-textes text[data-cle="fdm"]'); if (!t) return null; const b = t.getBBox(); return { t: t.textContent, milieu: +(b.x + b.width / 2).toFixed(1), base: t.getAttribute('y') }; });
  vrai('F58 : « FDM 246/2030 » centré sur le cadre DATE (milieu 123,8 ±0,6), même ligne de base 40', fdm && fdm.t === 'FDM 246/2030' && Math.abs(fdm.milieu - 123.8) <= 0.6 && fdm.base === '40', JSON.stringify(fdm));

  // F57 : Récapitulatif
  await appuiLongSur(pT, '#btn-suiv');
  const recap = () => pT.evaluate(() => ({
    titre: document.getElementById('indication').textContent,
    pageCachee: document.getElementById('page').hidden,
    jours: [...document.querySelectorAll('.recap-jour')].map((j) => [j.querySelector('.recap-jour-nom').textContent, j.querySelector('.recap-jour-total').textContent]),
    cartes: [...document.querySelectorAll('.recap-carte')].map((c) => [c.querySelector('.recap-num').textContent, c.querySelector('.recap-route').textContent, c.querySelector('.recap-heures').textContent, c.querySelector('.recap-dixiemes').textContent]),
    total: document.querySelector('.recap-total-valeur') && document.querySelector('.recap-total-valeur').textContent,
    docs: ['log', 'fdm', 'crew', 'flyops', 'fuel', 'gendec', 'divers'].map((k) => document.getElementById(`btn-${k}`).disabled),
    suiv: document.getElementById('btn-suiv').disabled,
  }));
  const r1 = await recap();
  verif('F57 : appui long sur « › » → Récapitulatif, fiche cachée, boutons de documents grisés', [r1.titre, r1.pageCachee, r1.docs.every(Boolean), r1.suiv], ['Récapitulatif', true, true, true]);
  verif('F57 : jours en toutes lettres + total du jour', r1.jours, [['Dimanche 10/03', '0.4'], ['Lundi 11/03', '0.8']]);
  verif('F57 : cartes (minuit compris, arrondi supérieur ; « heures non saisies » et « — »)', r1.cartes, [
    ['1', 'TTTT → PPPP', '23h50  –  00h12', '0.4'], ['1', 'PPPP → QQQQ', '08h34  –  09h21', '0.8'],
    ['2', 'QQQQ → RRRR', 'heures non saisies', '—'], ['3', 'RRRR → PPPP', 'heures non saisies', '—']]);
  verif('F57 : TOTAL', r1.total, '1.2');
  verif('F59 : « R » plein sur le Récapitulatif', (await bas()).groupes[2][1], ['R*']);
  await pT.screenshot({ path: path.join(SORTIES, 'v114-telephone-recapitulatif.png') });
  await pT.tap('.recap-carte >> nth=2');
  verif('F57 : toucher une carte ouvre l’étape', await pT.textContent('#indication'), 'Étape 3 / 4');
  await appuiLongSur(pT, '#btn-prec');
  verif('F57 : appui long sur « ‹ » → étape 1', await pT.textContent('#indication'), 'Étape 1 / 4');
  await pT.tap('#etape-bas-recap');
  await pT.tap('#btn-prec');
  verif('F57 : « ‹ » depuis le Récapitulatif → dernière étape', await pT.textContent('#indication'), 'Étape 4 / 4');
  await pT.tap('#btn-suiv');
  verif('F57 : « › » après la dernière étape → Récapitulatif', await pT.textContent('#indication'), 'Récapitulatif');
  await pT.tap('.recap-carte >> nth=1');
  await saisir(pT, 'blocArr', '0927'); // 53 min → 0.9
  await pT.tap('#etape-bas-recap');
  verif('F57 : mise à jour en direct (0.8 → 0.9)', [(await recap()).cartes[1][3], (await recap()).total], ['0.9', '1.3']);
  await pT.tap('.recap-carte >> nth=1');

  // F52 / F53 : notes
  await appuiLong(pT, await ecran(pT, 60, 700));
  verif('F53 : appui long sur le blanc → menu Nouvelle note / Coller ici / Coller sur toutes / Fermer (rouge)',
    await boutonsChoix(pT), [['Nouvelle note', false, false], ['Coller ici', false, false], ['Coller sur toutes les fiches', false, false], ['Fermer', false, true]]);
  await retour(pT);
  verif('F53 : touche retour d’Android ferme le menu', await pT.isHidden('#dlg-choix'), true);
  // sans presse-papiers lisible et sans copie : « Coller » grisé
  await pT.evaluate(() => { window.__clip = navigator.clipboard; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }); });
  await appuiLong(pT, await ecran(pT, 60, 700));
  verif('F53 : rien à coller → « Coller ici » et « Coller sur toutes » grisés', (await boutonsChoix(pT)).map((b) => b[1]), [false, true, true, false]);
  await pT.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: window.__clip }); });
  await pT.tap('#choix-boutons .bouton >> text=Nouvelle note');
  await pT.waitForSelector('.editeur-note');
  await pT.keyboard.type('OPS ADVANCED:   131.955');
  await pT.keyboard.press('Enter');
  await pT.keyboard.type('Ligne 2');
  const ed = await pT.evaluate(() => {
    const e = document.querySelector('.editeur-note'); const cs = getComputedStyle(e);
    return { poignees: [...document.querySelectorAll('.poignee-note')].map((p) => p.dataset.coin), contour: cs.outlineStyle, fond: cs.backgroundColor };
  });
  verif('F52 : pendant la saisie : une seule petite poignée (déplacer), pas de cadre', [ed.poignees, ed.contour, ed.fond], [['deplacer'], 'none', 'rgba(0, 0, 0, 0)']);
  // F56 : souligner « OPS ADVANCED:   » (avec les espaces de la fin, comme une sélection au doigt sur iPad)
  await pT.evaluate(() => {
    const e = document.querySelector('.editeur-note');
    const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); const t = w.nextNode();
    const r = document.createRange(); r.setStart(t, 0); r.setEnd(t, 16);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    document.dispatchEvent(new Event('selectionchange'));
  });
  await pT.waitForTimeout(80);
  await pT.click('#style-souligne');
  await pT.waitForTimeout(100);
  // fin de saisie : toucher ailleurs (blanc)
  await pT.click('#note-termine');
  await pT.waitForTimeout(400);
  const n1 = await pT.evaluate(() => {
    const g = document.querySelector('#calque-notes .note');
    const fond = g.querySelector('.note-fond');
    const textes = [...g.querySelectorAll('text')].map((t) => ({ t: t.textContent, x: t.getBBox().x, d: t.getBBox().x + t.getBBox().width, y: +t.getAttribute('y') }));
    const rects = [...g.querySelectorAll('rect:not(.note-fond)')].map((r) => ({ x: +r.getAttribute('x'), d: +r.getAttribute('x') + +r.getAttribute('width'), y: +r.getAttribute('y') }));
    return { contour: getComputedStyle(fond).stroke, l: +fond.getAttribute('width'), h: +fond.getAttribute('height'), textes, rects, poignees: document.querySelectorAll('.poignee-note').length };
  });
  verif('F52 : note sans contour, sans poignée hors saisie', [n1.contour, n1.poignees], ['none', 0]);
  vrai('F52 : Entrée = nouvelle ligne dans la même note (2 lignes)', n1.textes.length === 3 && n1.textes[2].t === 'Ligne 2' && n1.textes[2].y > n1.textes[0].y, JSON.stringify(n1.textes.map((t) => t.t)));
  const finMot = n1.textes.find((t) => t.t.startsWith('OPS ADVANCED:'));
  vrai('F56 : soulignement arrêté au dernier caractère visible (« : »), pas sous les espaces', n1.rects.length === 1 && Math.abs(n1.rects[0].d - finMot.d) < 1.5 && n1.rects[0].x <= finMot.x + 0.5, JSON.stringify({ rects: n1.rects, texte: finMot }));
  const largeurLigne = Math.max(...n1.textes.map((t) => t.d)) - 60;
  vrai('F52 : taille automatique (largeur = ligne la plus longue, hauteur = 2 lignes)', Math.abs(n1.l - (largeurLigne + 12)) < 5 && n1.h > 55 && n1.h < 66, `l ${n1.l} / ligne ${largeurLigne.toFixed(1)} ; h ${n1.h}`);
  const multi = await pT.evaluate(() => [...document.querySelectorAll('#calque-notes text')].some((t) => /131\.955/.test(t.textContent) && /ADVANCED: {3}131/.test(t.textContent) || /^ {3}131\.955$/.test(t.textContent)));
  vrai('F17 : les 3 espaces sont gardés', multi);
  const nb = (await notesBase(pT)).find((f) => f.notes.length);
  verif('F56 : données : espaces de la fin plus soulignés', nb.notes[0].runs.map((r) => [r.t, r.souligne]), [['OPS ADVANCED:', true], ['   131.955\nLigne 2', false]]);

  // F52 : ligne longue → passe à la ligne au bord droit imprimable
  await appuiLong(pT, await ecran(pT, 500, 900));
  await pT.tap('#choix-boutons .bouton >> text=Nouvelle note');
  await pT.waitForSelector('.editeur-note');
  await pT.keyboard.type('Une ligne tres longue qui va forcement depasser le bord droit imprimable de la fiche');
  await pT.click('#note-termine');
  await pT.waitForTimeout(300);
  const longue = await pT.evaluate(() => { const g = [...document.querySelectorAll('#calque-notes .note')].pop(); const t = [...g.querySelectorAll('text')]; return { lignes: t.length, droite: Math.max(...t.map((x) => x.getBBox().x + x.getBBox().width)) }; });
  vrai('F52 : ligne longue coupée avant le bord droit imprimable (817)', longue.lignes >= 2 && longue.droite <= 817, JSON.stringify(longue));

  // F53 : appui long sur une note → menu ; Copier → aussi le presse-papiers du système (texte brut)
  const pNote = await ecran(pT, 80, 700 + 8);
  await appuiLong(pT, pNote);
  verif('F53 : appui long sur une note → Copier / Coller / Coller sur toutes / Supprimer la note / Fermer (rouge)', (await boutonsChoix(pT)).map((b) => [b[0], b[2]]),
    [['Copier', false], ['Coller', false], ['Coller sur toutes les fiches', false], ['Supprimer la note', false], ['Fermer', true]]);
  await pT.tap('#choix-boutons .bouton >> text=Copier');
  await pT.waitForTimeout(150);
  verif('F55 : Copier → texte brut dans le presse-papiers du système', await pT.evaluate(() => window.__pp), 'OPS ADVANCED:   131.955\nLigne 2');
  // Coller sur toutes les fiches (copie interne avec les styles)
  await appuiLong(pT, await ecran(pT, 400, 1000));
  await pT.tap('#choix-boutons .bouton >> text=Coller sur toutes les fiches');
  await pT.waitForTimeout(600);
  const apres = await notesBase(pT);
  vrai('F53 : « Coller sur toutes les fiches » : la note (styles compris) sur les 4 fiches', apres.every((f) => f.notes.some((n) => n.runs[0] && n.runs[0].t === 'OPS ADVANCED:' && n.runs[0].souligne)), JSON.stringify(apres.map((f) => f.notes.length)));
  // F55 : texte copié dans une autre appli → « Coller ici »
  await pT.evaluate(() => { window.__pp = 'Texte venu d’une autre appli'; });
  await appuiLong(pT, await ecran(pT, 40, 1080));
  await pT.tap('#choix-boutons .bouton >> text=Coller ici');
  await pT.waitForTimeout(500);
  vrai('F55 : « Coller ici » colle le texte d’une autre appli', await pT.evaluate(() => [...document.querySelectorAll('#calque-notes text')].some((t) => t.textContent === 'Texte venu d’une autre appli')));
  // F55 : collage natif pendant la saisie (événement « paste » du système)
  await pT.tap('body', { position: await ecran(pT, 80, 700 + 8) });
  await pT.waitForSelector('.editeur-note');
  const colle = await pT.evaluate(() => {
    const e = document.querySelector('.editeur-note');
    const dt = new DataTransfer(); dt.setData('text/plain', ' COLLÉ');
    const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    e.dispatchEvent(ev);
    return e.textContent;
  }).catch((err) => 'erreur : ' + err.message);
  vrai('F55 : Coller natif pendant la saisie (texte brut au curseur)', /COLLÉ/.test(colle), colle);
  await pT.click('#note-termine');
  await pT.waitForTimeout(300);
  // Supprimer la note (menu)
  const avantSup = (await notesBase(pT)).find((f) => f.arr === 'QQQQ').notes.length;
  await appuiLong(pT, await ecran(pT, 80, 700 + 8));
  await pT.tap('#choix-boutons .bouton >> text=Supprimer la note');
  await pT.waitForSelector('#dlg-confirmer:not([hidden])');
  await pT.tap('#confirmer-oui');
  await pT.waitForTimeout(300);
  verif('F53 : « Supprimer la note »', (await notesBase(pT)).find((f) => f.arr === 'QQQQ').notes.length, avantSup - 1);
  await pT.$eval('#scene', (s) => { s.scrollTop = s.scrollHeight; });
  await pT.screenshot({ path: path.join(SORTIES, 'v114-telephone-notes-boutons-bas.png') });
  await pT.$eval('#scene', (s) => { s.scrollTop = 0; });
  await pT.screenshot({ path: path.join(SORTIES, 'v114-telephone-fiche.png') });

  // F52 : ancienne note (cadre trop petit, styles) : tout s'affiche, rien n'est perdu
  await pT.evaluate(() => new Promise((ok) => {
    const r = indexedDB.open('fiche-suivi-vol');
    r.onsuccess = () => {
      const st = r.result.transaction('fiches', 'readwrite').objectStore('fiches');
      const q = st.getAll();
      q.onsuccess = () => {
        const f = q.result.find((x) => !x.type && x.arr === 'PPPP' && x.dep === 'TTTT');
        f.notes = [{ id: 'ancienne', x: 300, y: 1000, l: 80, h: 24, runs: [{ t: 'Ancienne ', taille: 14, couleur: '#d00000', gras: true, souligne: false }, { t: 'note\nligne 2\nligne 3', taille: 18, couleur: '#000000', gras: false, souligne: true }] }];
        st.put(f).onsuccess = () => ok();
      };
    };
  }));
  await pT.reload();
  await pT.waitForSelector('body[data-pret="1"]');
  const anc = await pT.evaluate(() => [...document.querySelectorAll('#calque-notes .note[data-id="ancienne"] text')].map((t) => [t.textContent.trim(), t.getAttribute('fill'), t.getAttribute('font-weight')]));
  verif('F52 : ancienne note encadrée : tout le texte et les styles affichés', anc, [['Ancienne', '#d00000', '700'], ['note', '#000000', '400'], ['ligne 2', '#000000', '400'], ['ligne 3', '#000000', '400']]);

  // F54 : texte sélectionnable dans la visionneuse (LOG), PDF scanné sans texte
  await pT.tap('#btn-log');
  await pT.waitForSelector('#visionneuse-defile[data-pret="1"]', { timeout: 20000 });
  await pT.waitForTimeout(300);
  const tv = await pT.evaluate(() => {
    const d = document.querySelector('.vis-texte');
    const r = document.createRange(); r.selectNodeContents(d);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    const sp = [...d.querySelectorAll('span')].find((x) => x.textContent.startsWith('ETD'));
    const img = document.querySelector('.vis-page img').getBoundingClientRect(), b = sp.getBoundingClientRect();
    return { selection: s.toString(), selectionnable: getComputedStyle(d).webkitUserSelect || getComputedStyle(d).userSelect, dansLaPage: b.left >= img.left && b.right <= img.right, xRel: +((b.left - img.left) / img.width).toFixed(3) };
  });
  vrai('F54 : LOG : texte du PDF sélectionnable (« ETD 2330Z… » copiable), aux bonnes places', /ETD/.test(tv.selection) && /TTTT/.test(tv.selection) && tv.selectionnable === 'text' && tv.dansLaPage && Math.abs(tv.xRel - 246 / 612) < 0.02, JSON.stringify(tv).slice(0, 200));
  await pT.click('#vis-fermer');
  await pT.waitForTimeout(200);
  await importer(pT, [fichier('scan fictif.pdf', await pdfScanne())]);
  if (await pT.isVisible('#dlg-choix')) await pT.tap('#choix-boutons .bouton-fermer');
  vrai('F54 : document importé en DIVERS', !(await pT.$eval('#btn-divers', (b) => b.disabled)), await msg(pT));

  // Carnet de vol (faux NAS) + PDF à imprimer : contrôle rapide
  await menu(pT, '#btn-reglages');
  await pT.waitForSelector('#dlg-reglages:not([hidden])');
  await pT.evaluate((a) => { window.__adresseNasTest = a; }, NAS); /* v1.37 : adresse du NAS intégrée (faux NAS) */
  await pT.fill('#reglage-cle', FAUX_NAS.cle);
  await pT.tap('#reglages-tester');
  await pT.waitForFunction(() => { const p = document.querySelector('#reglages-test'); return p.textContent && p.dataset.etat !== 'en-cours'; }, null, { timeout: 40000 });
  if (await pT.isVisible('#dlg-reglages')) await pT.tap('#reglages-fermer');
  await pT.tap('.jour-2 .etape-bas >> nth=0');
  await menu(pT, '#btn-carnet');
  await pT.waitForSelector('#dlg-carnet:not([hidden])');
  await pT.fill('#carnet-avion', '999');
  await pT.fill('#carnet-copi', 'ABC');
  await pT.fill('#carnet-mission', 'Mission fictive');
  await pT.dispatchEvent('#carnet-mission', 'input');
  await pT.waitForTimeout(200);
  await pT.tap('#carnet-envoyer');
  await pT.waitForFunction(() => { const e = document.querySelector('#carnet-etat').textContent; return /Carnet de vol|impossible|refus/i.test(e) && !/Envoi/.test(e); }, null, { timeout: 30000 });
  vrai('Carnet de vol : vol envoyé au faux NAS', /Vol envoyé au Carnet de vol/.test(await msg(pT)) && Object.keys(FAUX_NAS.vols).length === 1, await msg(pT));
  if (await pT.isVisible('#dlg-carnet')) await pT.tap('#carnet-fermer');
  await menu(pT, '#btn-pdf');
  await pT.waitForSelector('#dlg-pdf:not([hidden])', { timeout: 30000 });
  const [dl] = await Promise.all([pT.waitForEvent('download', { timeout: 60000 }), pT.tap('#pdf-telecharger')]);
  const pdfOctets = fs.readFileSync(await dl.path());
  const doc = await PDFLib.PDFDocument.load(pdfOctets);
  verif('PDF à imprimer : 2 feuilles A4 paysage (4 fiches)', doc.getPageCount(), 2);
  await rendrePdf(nav, BASE, pdfOctets, path.join(SORTIES, 'v114-pdf-feuille1.png'), 1, 2);
  await rendrePdf(nav, BASE, pdfOctets, path.join(SORTIES, 'v114-pdf-feuille2.png'), 2, 2);
  await T.ctx.close();

  // ===== iPad paysage : rien en bas, captures =====
  const I = await appareil('iPad', IPAD);
  const pI = I.pg;
  await importer(pI, fichiers);
  verif('F59 : iPad : pas de boutons en bas', await pI.$eval('#etapes-bas', (b) => getComputedStyle(b).display), 'none');
  await pI.tap('#btn-suiv'); await pI.waitForTimeout(100);
  await appuiLong(pI, await ecran(pI, 60, 680));
  await pI.tap('#choix-boutons .bouton >> text=Nouvelle note');
  await pI.waitForSelector('.editeur-note');
  await pI.keyboard.type('OPS ADVANCED:   131.955');
  await pI.screenshot({ path: path.join(SORTIES, 'v114-ipad-note-en-saisie.png') });
  await pI.click('#note-termine');
  await pI.waitForTimeout(300);
  await pI.$eval('#scene', (s) => { s.scrollTop = 0; });
  await pI.screenshot({ path: path.join(SORTIES, 'v114-ipad-fiche.png') });
  await appuiLongSur(pI, '#btn-suiv');
  await pI.screenshot({ path: path.join(SORTIES, 'v114-ipad-recapitulatif.png') });
  await I.ctx.close();

  await nav.close();
  srv.close();
  console.log(ko ? `\n${ko} KO` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
