// Test ciblé et COURT de la v1.22 : F96 (fiche entière par défaut, bascule unique depuis « Pleine largeur » ; zone des
// NOTES en pleine largeur sur iPad paysage 1080 / 1024 et PC : modèle à sa taille d'avant, nouvelle note à gauche,
// note déplacée tout à droite puis tout en bas avec défilement automatique, zoom ; téléphone 360 / 412 et iPad portrait :
// notes toutes visibles et atteignables ; synchro iPad → téléphone d'une note à droite (faux NAS) ; archive puis
// réouverture ; PDF : note hors de la largeur du modèle non imprimée).
// Tout est FICTIF (logs, terrains, faux NAS local). Captures : tests/sorties/v122-*.png.
// Lancement : outils/nodew.sh tests/v122.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, RACINE, FAUX_NAS, FAUX_SYNC } = require('./commun.cjs');

const SORTIES = path.join(RACINE, 'tests', 'sorties');
fs.mkdirSync(SORTIES, { recursive: true });
let ko = 0;
const verif = (nom, obtenu, attendu) => {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (!ok) ko++;
  console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`);
};
const vrai = (nom, cond, detail = '') => verif(nom + (detail ? ` [${detail}]` : ''), !!cond, true);
async function fauxLog({ dep, arr, etd, eta }) {
  const d = await PDFLib.PDFDocument.create();
  const p = d.addPage([612, 792]);
  const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const t = (s, x, y) => p.drawText(s, { x, y, size: 9, font: f });
  t(`${dep} — ${arr} (Mar 11, 2030) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
  t('ETE', 18, 724); t('0h50m', 18, 712); t('Distance', 65, 724); t('260NM', 65, 712);
  t('ETD', 246, 724); t(`${etd}Z`, 246, 712); t('ETA', 300, 724); t(`${eta}Z`, 300, 712);
  return { name: `log-fictif-${etd}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) };
}
const ETAPES = [{ dep: 'PPPP', arr: 'QQQQ', etd: '0830', eta: '0930' }, { dep: 'QQQQ', arr: 'RRRR', etd: '1030', eta: '1130' }];
const capture = (pg, nom) => pg.screenshot({ path: path.join(SORTIES, `v122-${nom}.png`) });
const menu = async (pg, id) => { if (await pg.isHidden('#menu')) await pg.click('#btn-menu'); await pg.click(id); };
async function toast(pg, motif, delai = 20000) {
  await pg.waitForFunction((m) => { const t = document.getElementById('toast'); return t && !t.hidden && new RegExp(m).test(t.textContent); }, motif.source, { timeout: delai });
  await pg.click('#toast').catch(() => {});
}
const notesDb = (pg) => pg.evaluate(async () => {
  const base = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
  const tout = await new Promise((ok) => { const q = base.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); });
  base.close();
  return tout.filter((f) => !f.type).sort((a, b) => a.etd.localeCompare(b.etd)).map((f) => ({ id: f.id, notes: (f.notes || []).map((n) => ({ id: n.id, x: n.x, y: n.y, l: n.l, t: n.runs.map((r) => r.t).join('') })) }));
});
// Géométrie : modèle (image de fond), page, étendue (viewBox), taille « fiche entière » attendue (formule d'avant)
const geo = (pg) => pg.evaluate(() => {
  const im = document.querySelector('#fiche > image').getBoundingClientRect();
  const p = document.getElementById('page').getBoundingClientRect();
  const sc = document.getElementById('scene'); const cs = getComputedStyle(sc);
  const h = sc.clientHeight - parseFloat(cs.paddingTop), w = sc.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const vb = document.getElementById('fiche').getAttribute('viewBox').split(' ').map(Number);
  return { modele: Math.round(im.width), modeleG: Math.round(im.left), modeleD: Math.round(innerWidth - im.right), attendu: Math.floor(Math.max(240, Math.min(w, (h * 827) / 631.5, 1400))),
    page: Math.round(p.width), gauche: Math.round(p.left), droite: Math.round(innerWidth - p.right), e: -vb[0], etendue: document.body.classList.contains('notes-etendues') };
});
// Rectangles écran des notes de la fiche affichée
const rectsNotes = (pg) => pg.evaluate(() => [...document.querySelectorAll('#calque-notes rect.note-fond')].map((r) => { const b = r.getBoundingClientRect(); return { id: r.dataset.id, g: Math.round(b.left), d: Math.round(b.right), w: innerWidth }; }));

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch();
  const ctxA = await nav.newContext({ viewport: { width: 1080, height: 810 }, deviceScaleFactor: 2, hasTouch: true, serviceWorkers: 'block', colorScheme: 'light', acceptDownloads: true });
  const A = await ctxA.newPage();
  A.on('pageerror', (e) => { if (/faux-nas\/.*access control/.test(e.message)) return; ko++; console.log('KO  erreur JS (A) :', e.message); });

  // ---------- Bascule unique « Pleine largeur » (v1.21) → « Fiche entière » ----------
  await A.goto(BASE);
  await A.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  verif('Version affichée', await A.textContent('#version'), 'v1.22');
  await A.evaluate(() => { localStorage.setItem('fsv-affichage-fiche', 'largeur'); localStorage.removeItem('fsv-affichage-v122'); });
  await A.reload(); await A.waitForSelector('body[data-pret="1"]');
  verif('F96 : réglé « Pleine largeur » par la v1.21 → repasse une fois à « Fiche entière »', await A.evaluate(() => [localStorage.getItem('fsv-affichage-fiche'), localStorage.getItem('fsv-affichage-v122')]), ['entiere', '1']);
  await A.evaluate(() => localStorage.setItem('fsv-affichage-fiche', 'largeur'));
  await A.reload(); await A.waitForSelector('body[data-pret="1"]');
  verif('F96 : ensuite le réglage choisi est respecté', await A.evaluate(() => localStorage.getItem('fsv-affichage-fiche')), 'largeur');
  await A.evaluate(() => localStorage.removeItem('fsv-affichage-fiche'));
  await A.reload(); await A.waitForSelector('body[data-pret="1"]');
  await menu(A, '#btn-reglages'); await A.waitForSelector('#dlg-reglages:not([hidden])');
  verif('F96 : réglage par défaut « Fiche entière »', await A.inputValue('#reglage-affichage'), 'entiere');
  await A.click('#reglages-fermer');

  // ---------- iPad paysage 1080 × 810 ----------
  await A.setInputFiles('#choix-fichiers', await Promise.all(ETAPES.map(fauxLog)));
  await A.waitForFunction(() => /\/ 2$/.test(document.getElementById('indication').textContent), null, { timeout: 30000 });
  await A.waitForTimeout(600);
  if (await A.isVisible('#bulle-message')) await A.click('#bulle-message');
  while (!(await A.textContent('#indication')).startsWith('Étape 1')) { await A.click('#btn-prec'); await A.waitForTimeout(200); }
  let g = await geo(A);
  console.log('    1080 × 810 :', JSON.stringify(g));
  vrai('F96 : 1080 : modèle à sa taille d’avant (fiche entière), centré', g.modele === g.attendu && Math.abs(g.modeleG - g.modeleD) <= 1, JSON.stringify(g));
  vrai('F96 : 1080 : zone des notes pleine largeur, bandes ~12 px', g.etendue && g.gauche >= 10 && g.gauche <= 14 && g.droite >= 10 && g.droite <= 14 && g.e > 20);
  // Nouvelle note (appui long sur le blanc de la zone des notes) → bord GAUCHE de la zone élargie
  await A.evaluate(() => { document.getElementById('scene').scrollTop = 300; });
  await A.waitForTimeout(200);
  const pt = await A.evaluate(() => { const f = document.getElementById('fiche').getBoundingClientRect(); const vb = document.getElementById('fiche').getAttribute('viewBox').split(' ').map(Number); const k = f.width / vb[2]; return { x: f.left + (500 - vb[0]) * k, y: f.top + 760 * k, k, e: -vb[0] }; });
  await A.mouse.move(pt.x, pt.y); await A.mouse.down(); await A.waitForTimeout(900); await A.mouse.up();
  await A.waitForSelector('.editeur-note', { timeout: 5000 });
  await A.keyboard.type('Note gauche');
  await A.waitForTimeout(500);
  await A.click('#note-termine'); await A.waitForTimeout(500);
  let db = await notesDb(A);
  const n1 = db[0].notes[0];
  verif('F96 : nouvelle note au bord gauche de la zone élargie, en haut', n1 && [Math.round(n1.x * 10) / 10, n1.y, n1.t], [Math.round((10 - g.e) * 10) / 10, 632, 'Note gauche']);
  let r = await rectsNotes(A);
  vrai('F96 : … à ~12 px du bord gauche de l’écran (hors de la largeur du modèle)', r[0] && r[0].g < g.modeleG && r[0].g >= 12, JSON.stringify(r));
  await capture(A, 'ipad-1080-nouvelle-note');
  // 2e note, déplacée tout à droite puis tout en bas (défilement automatique F65)
  await A.mouse.move(pt.x, pt.y); await A.mouse.down(); await A.waitForTimeout(900); await A.mouse.up();
  await A.waitForSelector('.editeur-note', { timeout: 5000 });
  await A.keyboard.type('Note droite');
  await A.waitForTimeout(500);
  const poignee = await A.evaluate(() => { const p = document.querySelector('.poignee-note.deplacer'); const r = p.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await A.mouse.move(poignee.x, poignee.y); await A.mouse.down();
  for (let k = 1; k <= 12; k++) await A.mouse.move(poignee.x + k * 90, poignee.y + k * 4);
  await A.waitForTimeout(200);
  const avantBas = await A.evaluate(() => document.getElementById('scene').scrollTop);
  await A.mouse.move(1070, 795); // tout en bas à droite : la fiche défile
  for (let k = 0; k < 12; k++) { await A.waitForTimeout(150); await A.mouse.move(1070, 795 - (k % 2)); }
  await A.mouse.up(); await A.waitForTimeout(400);
  const apresBas = await A.evaluate(() => document.getElementById('scene').scrollTop);
  await A.click('#note-termine').catch(() => {}); await A.waitForTimeout(500);
  db = await notesDb(A);
  const n2 = db[0].notes.find((n) => n.t === 'Note droite');
  console.log('    note droite :', JSON.stringify(n2), 'défilement', avantBas, '→', apresBas);
  vrai('F96 : note déplacée tout à droite (bord droit de la zone élargie)', n2 && Math.abs(n2.x + n2.l - (817 + g.e)) < 1.5, JSON.stringify(n2));
  vrai('F96 : … puis tout en bas : la fiche a défilé toute seule (F65)', apresBas > avantBas + 100 && n2.y > 900, `${avantBas} → ${apresBas}`);
  r = await rectsNotes(A);
  vrai('F96 : les notes restent dans l’écran', r.every((x) => x.g >= 0 && x.d <= x.w), JSON.stringify(r));
  await capture(A, 'ipad-1080-note-droite-en-bas');
  // retour en haut (F86), zoom aux doigts, changement d'étape
  await A.evaluate(() => { document.getElementById('scene').scrollTop = 0; });
  await A.mouse.move(500, 400);
  await A.keyboard.down('Control'); await A.mouse.wheel(0, -80); await A.keyboard.up('Control');
  await A.waitForTimeout(400);
  const z = await A.evaluate(() => +document.getElementById('page').dataset.zoom);
  vrai('F96 : zoom aux doigts', z > 150, String(z));
  await capture(A, 'ipad-1080-zoom');
  await A.click('#btn-suiv'); await A.waitForTimeout(400);
  verif('F96 : changer d’étape → 100 % et en haut', await A.evaluate(() => [document.getElementById('page').dataset.zoom, document.getElementById('scene').scrollTop]), ['100', 0]);
  await A.click('#btn-prec'); await A.waitForTimeout(400);
  // ---------- 1024 × 768 et PC ----------
  for (const [nom, vue] of [['ipad-1024', { width: 1024, height: 768 }], ['pc-1440', { width: 1440, height: 900 }]]) {
    await A.setViewportSize(vue); await A.waitForTimeout(600);
    g = await geo(A);
    console.log(`    ${nom} :`, JSON.stringify(g));
    vrai(`F96 : ${nom} : modèle à sa taille d’avant, zone des notes pleine largeur`, g.modele === g.attendu && Math.abs(g.modeleG - g.modeleD) <= 1 && g.gauche >= 10 && g.gauche <= 14 && g.droite >= 10 && g.droite <= 14, JSON.stringify(g));
    await A.evaluate(() => { document.getElementById('scene').scrollTop = 250; }); await A.waitForTimeout(200);
    await capture(A, `${nom}-notes`);
    await A.evaluate(() => { document.getElementById('scene').scrollTop = 0; });
  }
  // sombre
  await A.setViewportSize({ width: 1080, height: 810 });
  await A.emulateMedia({ colorScheme: 'dark' }); await A.waitForFunction(() => document.body.classList.contains('sombre'));
  await A.waitForTimeout(500);
  await A.evaluate(() => { document.getElementById('scene').scrollTop = 250; }); await A.waitForTimeout(200);
  verif('F96 : mode sombre : fond de la zone des notes assombri comme la fiche', await A.evaluate(() => [document.getElementById('fond-notes').getAttribute('fill'), document.getElementById('fond-page').getAttribute('fill')]), ['#1f1f1f', '#1f1f1f']);
  await capture(A, 'ipad-1080-sombre');
  await A.emulateMedia({ colorScheme: 'light' }); await A.waitForFunction(() => !document.body.classList.contains('sombre'));
  await A.evaluate(() => { document.getElementById('scene').scrollTop = 0; });

  // ---------- PDF : notes hors de la largeur du modèle non imprimées ----------
  await menu(A, '#btn-pdf');
  await A.waitForSelector('#dlg-pdf:not([hidden])', { timeout: 30000 });
  const [tele] = await Promise.all([A.waitForEvent('download'), A.click('#pdf-telecharger')]);
  const octets = fs.readFileSync(await tele.path());
  await A.evaluate(() => { document.getElementById('dlg-pdf').hidden = true; });
  const txt = await A.evaluate(async (b64) => {
    const pdfjs = await import('./vendor/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.mjs';
    const d = await pdfjs.getDocument({ data: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) }).promise;
    return (await (await d.getPage(1)).getTextContent()).items.map((i) => i.str).join(' ');
  }, octets.toString('base64'));
  verif('F96 : PDF : notes hors de la largeur du modèle pas imprimées', [/Note gauche/.test(txt), /Note droite/.test(txt)], [false, false]);

  // ---------- Synchro iPad → téléphone (faux NAS) ----------
  FAUX_SYNC.remettre();
  const regler = async (pg) => {
    await menu(pg, '#btn-reglages'); await pg.waitForSelector('#dlg-reglages:not([hidden])');
    await pg.evaluate((a) => { window.__adresseNasTest = a; }, BASE + 'faux-nas'); /* v1.37 : adresse du NAS intégrée (faux NAS) */ await pg.fill('#reglage-cle', FAUX_NAS.cle);
    await pg.click('#reglages-tester');
    await pg.waitForFunction(() => { const p = document.querySelector('#reglages-test'); return p.textContent && p.dataset.etat !== 'en-cours'; }, null, { timeout: 40000 });
    if (await pg.isVisible('#dlg-reglages')) await pg.click('#reglages-fermer');
  };
  await regler(A);
  const idF = db[0].id;
  for (let k = 0; k < 40 && !((FAUX_SYNC.registre().elements[idF] || {}).donnees || {}).notes?.length; k++) await A.waitForTimeout(500);
  const recue = FAUX_SYNC.registre().elements[idF];
  vrai('Synchro : fiche et notes parties au faux NAS', recue && recue.donnees.notes.length === 2);
  const ctxB = await nav.newContext({ viewport: { width: 412, height: 900 }, deviceScaleFactor: 2, hasTouch: true, serviceWorkers: 'block', colorScheme: 'light' });
  const B = await ctxB.newPage();
  B.on('pageerror', (e) => { if (/faux-nas\/.*access control/.test(e.message)) return; ko++; console.log('KO  erreur JS (B) :', e.message); });
  await B.goto(BASE); await B.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  await regler(B);
  await B.waitForFunction(() => /\/ 2$/.test(document.getElementById('indication').textContent), null, { timeout: 40000 });
  await B.waitForTimeout(800);
  if (await B.isVisible('#bulle-message')) await B.click('#bulle-message');
  while (!(await B.textContent('#indication')).startsWith('Étape 1')) { await B.click('#btn-prec'); await B.waitForTimeout(200); }
  const nB = (await notesDb(B))[0].notes;
  verif('Synchro : téléphone : mêmes positions (unités) que sur l’iPad', nB.map((n) => [n.t, n.x, n.y]), db[0].notes.map((n) => [n.t, n.x, n.y]));
  for (const [nom, vue] of [['tel-412', { width: 412, height: 900 }], ['tel-360', { width: 360, height: 800 }], ['ipad-portrait', { width: 820, height: 1180 }]]) {
    await B.setViewportSize(vue); await B.waitForTimeout(600);
    const rb = await rectsNotes(B);
    vrai(`F96 : ${nom} : notes créées sur iPad paysage toutes visibles (rien hors de l’écran)`, rb.length === 2 && rb.every((x) => x.g >= 0 && x.d <= x.w), JSON.stringify(rb));
    await B.evaluate(() => { const s = document.getElementById('scene'); s.scrollTop = s.scrollHeight; }); await B.waitForTimeout(250);
    await capture(B, `${nom}-notes-ipad`);
    await B.evaluate(() => { document.getElementById('scene').scrollTop = 0; });
  }
  // fiche sans note hors du modèle : téléphone inchangé (fiche en pleine largeur, pas d'élargissement)
  await B.setViewportSize({ width: 412, height: 900 }); await B.waitForTimeout(400);
  await B.click('#btn-suiv'); await B.waitForTimeout(500);
  g = await geo(B);
  vrai('F96 : téléphone, fiche sans note hors du modèle : rien ne change', !g.etendue && g.e === 0 && g.modele === g.page, JSON.stringify(g));
  await B.click('#btn-prec'); await B.waitForTimeout(500);
  // la note de droite reste atteignable : un toucher long l'ouvre
  const rd = (await rectsNotes(B)).find((x) => x.id === n2.id);
  const yd = await B.evaluate((id) => { const r = document.querySelector(`#calque-notes rect[data-id="${id}"]`); r.scrollIntoView({ block: 'center' }); const b = r.getBoundingClientRect(); return b.top + b.height / 2; }, n2.id);
  await B.waitForTimeout(300);
  await B.mouse.move(rd.g + 15, yd); await B.mouse.down(); await B.waitForTimeout(900); await B.mouse.up();
  await B.waitForTimeout(400);
  verif('F96 : téléphone : la note de droite s’ouvre (atteignable)', await B.evaluate(() => { const e = document.querySelector('.editeur-note'); return e ? e.textContent : null; }), 'Note droite');
  await B.click('#note-termine').catch(() => {}); await B.waitForTimeout(400);
  verif('F96 : … sans être déplacée', (await notesDb(B))[0].notes.map((n) => [n.x, n.y]), nB.map((n) => [n.x, n.y]));

  // ---------- Archive puis réouverture (iPad) ----------
  await menu(A, '#btn-archiver');
  await toast(A, /Mission archivée sur cet appareil/);
  await menu(A, '#btn-archives'); await A.waitForSelector('#dlg-archives:not([hidden])'); await A.waitForTimeout(600);
  await A.locator('#archives-liste li .archive-ouvrir').first().click();
  await A.waitForSelector('#bandeau-consultation:not([hidden])', { timeout: 20000 });
  while (!(await A.textContent('#indication')).startsWith('Étape 1')) { await A.click('#btn-prec'); await A.waitForTimeout(200); }
  const ra = await rectsNotes(A);
  const ga = await geo(A);
  vrai('F96 : mission archivée rouverte : les 2 notes à leur place, dans l’écran', ra.length === 2 && ra.every((x) => x.g >= 0 && x.d <= x.w) && ga.etendue, JSON.stringify(ra));
  await A.evaluate(() => { document.getElementById('scene').scrollTop = 250; }); await A.waitForTimeout(200);
  await capture(A, 'archive-rouverte');
  await A.click('#consultation-fermer'); await A.waitForTimeout(400);

  await nav.close();
  srv.close();
  console.log(ko ? `\n${ko} KO` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
