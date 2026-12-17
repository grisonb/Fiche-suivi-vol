// Test ciblé et COURT de la v1.34 : F126 (carburant de départ tapé → ovales de droite recalculés, Actualiser ne les
// écrase pas), F127 (rappel de la valeur du log dans la fenêtre de saisie), F128 (chevauchement des horaires prévus :
// message + cercles orange), F129 (note déplacée vers le haut : bute, pas de défilement), F130 (notes poussées après
// ~2 s, note lâchée placée dessous, ↶ en une fois), F131 (défilement automatique plus lent, mesuré avant / après).
// iPad 1080 × 810 et téléphone 360 × 780 simulés. Un import normal (3 logs). Tout est FICTIF.
// Comparaison de vitesse avec la v1.33 si ANCIEN_V133 = dossier de la v1.33 (git archive).
// Lancement : outils/nodew.sh tests/v134.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, RACINE } = require('./commun.cjs');

const SORTIES = path.join(RACINE, 'tests', 'sorties');
fs.mkdirSync(SORTIES, { recursive: true });
let ko = 0;
const verif = (nom, obtenu, attendu) => {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (!ok) ko++;
  console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`);
};
const vrai = (nom, cond, detail = '') => verif(nom + (detail ? ` [${detail}]` : ''), !!cond, true);

async function fauxLog({ dep, arr, etd, fuel }) {
  const d = await PDFLib.PDFDocument.create();
  const p = d.addPage([612, 792]);
  const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const t = (s, x, y) => p.drawText(s, { x, y, size: 9, font: f });
  t(`${dep} — ${arr} (Mar 11, 2030) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
  t('ETE', 18, 724); t('0h50m', 18, 712); t('Distance', 65, 724); t('260NM', 65, 712);
  t('ETD', 246, 724); t(`${etd}Z`, 246, 712); t('Altitude', 544, 724); t('FL190', 544, 712);
  if (fuel) {
    t('FUEL', 18, 600); t('Kg', 150, 600);
    [['Destination', fuel.dest], ['Min required', fuel.min], ['Taxi', fuel.taxi], ['Total', fuel.total], ['Landing', fuel.ldg]]
      .forEach(([l, v], i) => { t(l, 18, 586 - i * 12); t(String(v), 150, 586 - i * 12); });
  }
  return { name: `log-fictif-${etd}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) };
}
const FUEL = { dest: 463, min: 3000, taxi: 100, total: 5000, ldg: 4437 };
const ETAPES = [{ dep: 'PPPP', arr: 'QQQQ', etd: '1115', fuel: FUEL }, { dep: 'QQQQ', arr: 'RRRR', etd: '1300', fuel: FUEL }, { dep: 'RRRR', arr: 'PPPP', etd: '1500', fuel: FUEL }];
const capture = (pg, nom) => pg.screenshot({ path: path.join(SORTIES, `v134-${nom}.png`) });

const ouvrirCase = async (pg, cle) => {
  await pg.$eval(`#calque-zones rect[data-cle="${cle}"]`, (r) => r.scrollIntoView({ block: 'center' }));
  await pg.tap(`#calque-zones rect[data-cle="${cle}"]`);
};
async function saisir(pg, cle, valeur) {
  await ouvrirCase(pg, cle);
  await pg.waitForSelector('#dlg-saisie:not([hidden])');
  await pg.fill('#saisie-valeur', valeur);
  await pg.tap('#saisie-valider');
  await pg.waitForSelector('#dlg-saisie', { state: 'hidden' });
  await pg.waitForTimeout(250);
}
async function carburant(pg, cle, total) {
  await ouvrirCase(pg, cle);
  await pg.waitForSelector('#fuel-split-modal:not([hidden])');
  await pg.fill('#fuel-split-total', total);
  await pg.tap('#fuel-split-validate-btn');
  await pg.waitForSelector('#fuel-split-modal', { state: 'hidden' });
  await pg.waitForTimeout(250);
}
const ovales = (pg) => pg.$$eval('#calque-textes text[data-cle="fuelLdg"], #calque-textes text[data-cle="fuelTO"]', (ts) => ts.map((t) => [t.dataset.cle, t.textContent, t.getAttribute('font-family'), t.getAttribute('fill')]));
const cercles = (pg) => pg.$$eval('#calque-manquants .chevauchement', (rs) => rs.map((r) => r.dataset.cle).sort());
const allerEtape = async (pg, n) => {
  for (let i = 0; i < 10 && !(await pg.textContent('#indication')).startsWith(`Étape ${n}`); i++) {
    const cur = +(/Étape (\d+)/.exec(await pg.textContent('#indication')) || [0, 0])[1];
    await pg.click(cur > n ? '#btn-prec' : '#btn-suiv'); await pg.waitForTimeout(200);
  }
};
const bulle = async (pg) => { const b = await pg.$('#bulle-message'); return b && await b.isVisible() ? (await b.textContent()).trim() : ''; };
const fermerBulle = async (pg) => { if (await pg.isVisible('#bulle-message').catch(() => false)) await pg.click('#bulle-message'); await pg.waitForTimeout(150); };

// ---------- Notes ----------
const fichesDb = (pg) => pg.evaluate(async () => {
  const base = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
  const tout = await new Promise((ok) => { const q = base.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); });
  base.close();
  return tout.filter((f) => !f.type).sort((a, b) => a.etd.localeCompare(b.etd));
});
// Notes posées dans la fiche de l'étape 1 (IndexedDB), puis rechargement
async function poserNotes(pg, notes) {
  await pg.evaluate(async (notes) => {
    const base = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
    const tout = await new Promise((ok) => { const q = base.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); });
    const f = tout.filter((x) => !x.type).sort((a, b) => a.etd.localeCompare(b.etd))[0];
    f.notes = notes.map((n) => ({ ...n, runs: [{ t: n.t, taille: 14, couleur: '#1f3fbf', gras: false, souligne: false }] }));
    await new Promise((ok) => { const tx = base.transaction('fiches', 'readwrite'); tx.objectStore('fiches').put(f); tx.oncomplete = ok; });
    base.close();
  }, notes);
  await pg.reload(); await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  await pg.waitForTimeout(500); await fermerBulle(pg);
  await allerEtape(pg, 1);
}
const notesDe = async (pg) => Object.fromEntries((await fichesDb(pg))[0].notes.map((n) => [n.runs.map((r) => r.t).join(''), { x: +n.x.toFixed(1), y: +n.y.toFixed(1), l: +n.l.toFixed(1), h: +n.h.toFixed(1) }]));
const croise = (a, b) => a.x < b.x + b.l && b.x < a.x + a.l && a.y < b.y + b.h && b.y < a.y + a.h;
const aucunChevauchement = (ns) => { const v = Object.values(ns); return v.every((a, i) => v.every((b, j) => i === j || !croise(a, b))); };
// Point écran d'un point de la zone des notes (unités 827, réduction du téléphone comprise)
const ecran = (pg, x, y) => pg.evaluate(([x, y]) => {
  const s = document.getElementById('fiche'); const m = s.getScreenCTM();
  const g = document.getElementById('calque-notes'); const t = g.getAttribute('transform');
  let px = x, py = y;
  if (t) { const v = /matrix\(([^)]+)\)/.exec(t)[1].split(/[ ,]+/).map(Number); px = v[0] * x + v[4]; py = v[3] * y + v[5]; }
  const p = s.createSVGPoint(); p.x = px; p.y = py; const q = p.matrixTransform(m); return { x: q.x, y: q.y };
}, [x, y]);
// Toucher une note (éditeur ouvert), puis prendre sa poignée de déplacement
async function prendre(pg, n) {
  const p = await ecran(pg, n.x + 20, n.y + n.h / 2);
  await pg.mouse.click(p.x, p.y); await pg.waitForTimeout(400);
  const q = await pg.evaluate(() => { const p = document.querySelector('.poignee-note.deplacer'); if (!p) return null; const r = p.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  if (!q) throw new Error('poignée de déplacement introuvable');
  await pg.mouse.move(q.x, q.y); await pg.mouse.down();
  return q;
}
async function glisser(pg, q, dyPx, pas = 8) { for (let k = 1; k <= pas; k++) await pg.mouse.move(q.x + k, q.y + (dyPx * k) / pas); return { x: q.x + pas, y: q.y + dyPx }; }
const terminer = async (pg) => { await pg.click('#note-termine').catch(() => {}); await pg.waitForTimeout(400); };
const LIGNE = 14 * 1.25 / (595.32 / 827); // une ligne de texte standard (unités 827)

async function testsNotes(pg, nom) {
  const N = { A: { id: 'na', x: 40, y: 660, l: 72, h: 37, t: 'Note A' }, B: { id: 'nb', x: 40, y: 700, l: 72, h: 37, t: 'Note B' }, C: { id: 'nc', x: 60, y: 745, l: 72, h: 37, t: 'Note C' } };
  await poserNotes(pg, Object.values(N));
  let ns = await notesDe(pg);
  const depart = ns;
  const k = ((await ecran(pg, 0, 100)).y - (await ecran(pg, 0, 0)).y) / 100; // px par unité
  // F130 : A tenue sur B ~2,5 s → B descend sous A (une ligne d'écart), C aussi (cascade)
  await pg.evaluate(() => { document.getElementById('scene').scrollTop = 0; });
  await pg.$eval('#scene', (s) => { s.scrollTop = 0; });
  const a0 = ns['Note A'];
  await pg.evaluate((y) => { const sc = document.getElementById('scene'); sc.scrollTop = Math.max(0, y); }, (await ecran(pg, 0, 600)).y - 120);
  await pg.waitForTimeout(200);
  let q = await prendre(pg, a0);
  q = await glisser(pg, q, 50 * k);
  await pg.waitForTimeout(2600);
  const pendant = await pg.evaluate(() => [...document.querySelectorAll('#calque-notes rect.note-fond')].map((r) => [r.dataset.id, +(+r.getAttribute('y')).toFixed(1)]));
  await pg.mouse.up(); await pg.waitForTimeout(300);
  await terminer(pg);
  ns = await notesDe(pg);
  console.log(`    ${nom} : après 2,5 s tenue :`, JSON.stringify(ns));
  const A = ns['Note A'], B = ns['Note B'], C = ns['Note C'];
  vrai(`F130 (${nom}) : tenue ~2 s : B glisse juste sous A (une ligne d'écart)`, Math.abs(B.y - (A.y + A.h + LIGNE)) < 0.6, `A ${A.y}+${A.h}, B ${B.y}`);
  vrai(`F130 (${nom}) : … C descend aussi (cascade), plus aucun chevauchement`, C.y >= B.y + B.h && aucunChevauchement(ns), JSON.stringify(ns));
  vrai(`F130 (${nom}) : … B poussée PENDANT que A est tenue`, pendant.some(([id, y]) => id === 'nb' && y > 700 + 5), JSON.stringify(pendant));
  await capture(pg, `notes-poussees-${nom}`);
  // ↶ : un seul pas annule le déplacement ET les notes poussées
  await pg.click('#btn-annuler-fiche'); await pg.waitForTimeout(500);
  const xy = (o) => Object.fromEntries(Object.entries(o).map(([t, n]) => [t, [n.x, n.y]]));
  verif(`F130 (${nom}) : ↶ une fois : tout revient`, xy(await notesDe(pg)), xy(depart));
  // Lâchée avant 2 s sur B : A se place juste sous B ; C poussée dessous
  ns = await notesDe(pg);
  q = await prendre(pg, ns['Note A']);
  q = await glisser(pg, q, 45 * k);
  await pg.waitForTimeout(500);
  await pg.mouse.up(); await pg.waitForTimeout(400);
  await terminer(pg);
  ns = await notesDe(pg);
  console.log(`    ${nom} : lâchée avant 2 s :`, JSON.stringify(ns));
  vrai(`F130 (${nom}) : lâchée avant 2 s : A juste sous B (une ligne d'écart), B n'a pas bougé`, Math.abs(ns['Note A'].y - (depart['Note B'].y + depart['Note B'].h + LIGNE)) < 0.6 && ns['Note B'].y === depart['Note B'].y, JSON.stringify(ns));
  vrai(`F130 (${nom}) : … C poussée dessous, aucun chevauchement`, ns['Note C'].y >= ns['Note A'].y + ns['Note A'].h && aucunChevauchement(ns), JSON.stringify(ns));
  await pg.click('#btn-annuler-fiche'); await pg.waitForTimeout(500);
  // F129 : A glissée vers le haut jusqu'au bord de l'écran : bute sur le haut de la zone, la page ne remonte pas
  ns = await notesDe(pg);
  await pg.evaluate((y) => { document.getElementById('scene').scrollTop += y; }, (await ecran(pg, 0, 629.8)).y - 300);
  await pg.waitForTimeout(200);
  q = await prendre(pg, ns['Note A']);
  const avant = await pg.evaluate(() => [document.getElementById('scene').scrollTop, window.scrollY]);
  const haut = await pg.evaluate(() => Math.max(document.getElementById('scene').getBoundingClientRect().top, 0));
  for (let i = 1; i <= 10; i++) await pg.mouse.move(q.x, q.y - ((q.y - haut - 4) * i) / 10);
  await pg.waitForTimeout(1500);
  const apres = await pg.evaluate(() => [document.getElementById('scene').scrollTop, window.scrollY]);
  await pg.mouse.up(); await pg.waitForTimeout(300); await terminer(pg);
  ns = await notesDe(pg);
  verif(`F129 (${nom}) : note tirée vers le haut : bute sur le haut de la zone (y = 632)`, ns['Note A'].y, 632);
  verif(`F129 (${nom}) : … la page n'a pas défilé vers la partie haute`, apres, avant);
}

// F131 : vitesse du défilement automatique (px par seconde de la fiche), note tenue tout en bas de l'écran
async function vitesse(nav, base, nomVersion) {
  const ctx = await nav.newContext({ viewport: { width: 1080, height: 810 }, deviceScaleFactor: 1, hasTouch: true, serviceWorkers: 'block', colorScheme: 'light' });
  const pg = await ctx.newPage();
  await pg.goto(base); await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  await pg.setInputFiles('#choix-fichiers', [await fauxLog(ETAPES[0])]);
  await pg.waitForFunction(() => /Étape 1/.test(document.getElementById('indication').textContent), null, { timeout: 20000 });
  await pg.waitForTimeout(600); await fermerBulle(pg);
  await poserNotes(pg, [{ id: 'nv', x: 40, y: 660, l: 300, h: 50, t: 'Vitesse' }]);
  await pg.evaluate((y) => { document.getElementById('scene').scrollTop += y; }, (await ecran(pg, 0, 600)).y - 100);
  await pg.waitForTimeout(200);
  const q = await prendre(pg, { x: 40, y: 660, l: 300, h: 50 });
  for (let i = 1; i <= 8; i++) await pg.mouse.move(q.x, q.y + ((805 - q.y) * i) / 8);
  const mes = [];
  const t0 = Date.now();
  for (let i = 0; i < 12; i++) { mes.push([Date.now() - t0, await pg.evaluate(() => document.getElementById('scene').scrollTop + window.scrollY)]); await pg.waitForTimeout(100); await pg.mouse.move(q.x, 805 - (i % 2)); }
  await pg.mouse.up();
  await ctx.close();
  const v = (a, b) => ((mes[b][1] - mes[a][1]) / (mes[b][0] - mes[a][0])) * 1000;
  const r = { debut: Math.round(v(0, 3)), regime: Math.round(v(4, 11)) };
  console.log(`    vitesse ${nomVersion} : ${JSON.stringify(r)} px/s ; mesures ${JSON.stringify(mes)}`);
  return r;
}

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch();
  const ctx = await nav.newContext({ viewport: { width: 1080, height: 810 }, deviceScaleFactor: 2, hasTouch: true, serviceWorkers: 'block', colorScheme: 'light' });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { ko++; console.log('KO  erreur JS :', e.message); });
  await pg.goto(BASE); await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  verif('Version affichée', await pg.textContent('#version'), 'v1.34');

  // ---------- Import normal (3 logs fictifs) ----------
  await pg.setInputFiles('#choix-fichiers', await Promise.all(ETAPES.map(fauxLog)));
  await pg.waitForFunction(() => /Étape/.test(document.getElementById('indication').textContent), null, { timeout: 20000 });
  await pg.waitForTimeout(800);
  const msgImport = await bulle(pg);
  let db = await fichesDb(pg);
  verif('Import normal : 3 fiches, ETD / arrivée prévue / carburants du log', db.map((f) => [f.etd, f.eta, f.conso, f.fuelTO, f.fuelLdg]), [['1115', '1221', '463', '4900', '4437'], ['1300', '1406', '463', '4900', '4437'], ['1500', '1606', '463', '4900', '4437']]);
  vrai('Import normal : message d’import, pas d’alerte de chevauchement', !/chevauch|après le départ prévu/.test(msgImport), msgImport);
  verif('F127 : valeurs du log gardées à part dans la fiche', [db[0].valeursLog.etd, db[0].valeursLog.eta, db[0].valeursLog.fuelTO], ['1115', '1221', '4900']);
  await fermerBulle(pg);
  await allerEtape(pg, 1);

  // ---------- F126 ----------
  verif('F126 : sans carburant de départ : ovales du log', (await ovales(pg)).map((o) => o.slice(0, 2)), [['fuelLdg', '4437'], ['fuelTO', '4900']]);
  const styleAvant = (await ovales(pg)).map((o) => o.slice(2));
  await carburant(pg, 'fuelDep', '4700');
  verif('F126 : 4700 tapé → Fuel TO 4700, Qté atterrissage 4237', (await ovales(pg)).map((o) => o.slice(0, 2)), [['fuelLdg', '4237'], ['fuelTO', '4700']]);
  verif('F126 : … même police et couleur (Black Ops One violet)', (await ovales(pg)).map((o) => o.slice(2)), styleAvant);
  await capture(pg, 'ovales-4700');
  await carburant(pg, 'conso', '500');
  verif('F126 : carburant d’étape changé (500) → recalcul immédiat', (await ovales(pg)).map((o) => o[1]), ['4200', '4700']);
  await carburant(pg, 'conso', '463');
  // Actualiser Fiche (visionneuse LOG) : les ovales recalculés restent
  await pg.click('#btn-log'); await pg.waitForSelector('#vis-actualiser:not([hidden])', { timeout: 20000 });
  await pg.click('#vis-actualiser'); await pg.waitForSelector('#dlg-confirmer:not([hidden])');
  await pg.click('#confirmer-oui'); await pg.waitForTimeout(1500); await fermerBulle(pg);
  verif('F126 : « Actualiser Fiche » n’écrase pas : 4700 / 4237', (await ovales(pg)).map((o) => o[1]), ['4237', '4700']);
  db = await fichesDb(pg);
  verif('F126 : … valeurs du log toujours gardées dans la fiche', [db[0].fuelTO, db[0].fuelLdg, db[0].fuelDep], ['4900', '4437', '4700']);
  await carburant(pg, 'fuelDep', '');
  verif('F126 : case verte vidée → 4900 / 4437 (log)', (await ovales(pg)).map((o) => o[1]), ['4437', '4900']);

  // ---------- F127 ----------
  await saisir(pg, 'etd', '1130');
  await ouvrirCase(pg, 'etd'); await pg.waitForSelector('#dlg-saisie:not([hidden])'); await pg.waitForTimeout(300);
  verif('F127 : fenêtre : valeur tapée 1130 + « Valeur du log : 11h15 » + bouton', [await pg.inputValue('#saisie-valeur'), await pg.isVisible('#saisie-log'), (await pg.textContent('#saisie-log .rappel-texte')).trim(), (await pg.textContent('#saisie-log button')).trim()], ['1130', true, 'Valeur du log : 11h15', 'Remettre la valeur du log']);
  await capture(pg, 'rappel-log');
  await pg.click('#saisie-annuler'); await pg.waitForTimeout(200);
  await ouvrirCase(pg, 'fl'); await pg.waitForSelector('#dlg-saisie:not([hidden])'); await pg.waitForTimeout(300);
  verif('F127 : case non modifiée (FL) : ni ligne ni bouton', await pg.isVisible('#saisie-log'), false);
  await pg.click('#saisie-annuler'); await pg.waitForTimeout(200);
  await carburant(pg, 'conso', '480');
  await ouvrirCase(pg, 'conso'); await pg.waitForSelector('#fuel-split-modal:not([hidden])'); await pg.waitForTimeout(300);
  verif('F127 : fenêtre carburant : « Valeur du log : 463 »', [await pg.inputValue('#fuel-split-total'), (await pg.textContent('#fuel-split-log .rappel-texte')).trim()], ['480', 'Valeur du log : 463']);
  await pg.click('#fuel-split-log button'); await pg.waitForTimeout(400);
  db = await fichesDb(pg);
  verif('F127 : bouton (carburant) : 463 remis', db[0].conso, '463');

  // ---------- F128 ----------
  await fermerBulle(pg);
  await allerEtape(pg, 2);
  await saisir(pg, 'etd', '1230');
  const m1 = await bulle(pg);
  verif('F128 : conflit 1→2 : message', m1, 'Arrivée prévue 12h36 après le départ prévu de l’étape 2 (12h30).');
  verif('F128 : … étape 2 : ovale ETD cerclé', await cercles(pg), ['etd']);
  await capture(pg, 'chevauchement-etape2');
  await fermerBulle(pg);
  await allerEtape(pg, 1);
  verif('F128 : … étape 1 : ovale ETA cerclé', await cercles(pg), ['eta']);
  await allerEtape(pg, 3);
  await saisir(pg, 'etd', '1325');
  const m2 = await bulle(pg);
  verif('F128 : conflit 2→3 aussi : un message qui liste les deux', m2, 'Horaires prévus qui se chevauchent : Arrivée prévue 12h36 après le départ prévu de l’étape 2 (12h30) ; Arrivée prévue 13h36 après le départ prévu de l’étape 3 (13h25).');
  verif('F128 : … étape 3 : ETD cerclé', await cercles(pg), ['etd']);
  await fermerBulle(pg);
  await allerEtape(pg, 2);
  verif('F128 : … étape 2 : ETA et ETD cerclés', await cercles(pg), ['eta', 'etd']);
  // Le cercle n'est pas imprimé : calque d'écran seulement (les textes du PDF viennent de textesFiche / formesFiche)
  // Contrôle à l'ouverture de l'appli
  await pg.reload(); await pg.waitForSelector('body[data-pret="1"]'); await pg.waitForTimeout(800);
  vrai('F128 : contrôle aussi à l’ouverture de l’appli', /chevauchent/.test(await bulle(pg)), await bulle(pg));
  await fermerBulle(pg);
  // Résolu : étape 1 remise à la valeur du log (bouton F127), étape 3 à 15h00
  await allerEtape(pg, 1);
  await ouvrirCase(pg, 'etd'); await pg.waitForSelector('#saisie-log:not([hidden])', { timeout: 3000 });
  await pg.click('#saisie-log button'); await pg.waitForTimeout(400);
  db = await fichesDb(pg);
  verif('F127 : bouton « Remettre la valeur du log » : 11h15 (arrivée prévue 12h21)', [db[0].etd, db[0].eta], ['1115', '1221']);
  verif('F128 : conflit 1→2 résolu : plus de cercle sur l’étape 1', await cercles(pg), []);
  await fermerBulle(pg);
  await allerEtape(pg, 3);
  await saisir(pg, 'etd', '1500');
  await fermerBulle(pg);
  const tous = [];
  for (const n of [1, 2, 3]) { await allerEtape(pg, n); tous.push(await cercles(pg)); }
  verif('F128 : tout résolu : aucun cercle orange', tous, [[], [], []]);

  // ---------- F129 / F130 : iPad ----------
  await testsNotes(pg, 'ipad');
  await ctx.close();

  // ---------- F129 / F130 : téléphone 360 × 780 (réduction F122) ----------
  const ctxT = await nav.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block', colorScheme: 'light' });
  const T = await ctxT.newPage();
  T.on('pageerror', (e) => { ko++; console.log('KO  erreur JS (téléphone) :', e.message); });
  await T.goto(BASE); await T.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  await T.setInputFiles('#choix-fichiers', await Promise.all(ETAPES.map(fauxLog)));
  await T.waitForFunction(() => /Étape/.test(document.getElementById('indication').textContent), null, { timeout: 20000 });
  await T.waitForTimeout(800); await fermerBulle(T);
  await testsNotes(T, 'telephone');
  await ctxT.close();

  // ---------- F131 : vitesse avant / après ----------
  const apres = await vitesse(nav, BASE, 'v1.34');
  const ancien = process.env.ANCIEN_V133;
  const srv2 = ancien ? await demarrerServeur(ancien) : null;
  if (!srv2) { ko++; console.log('KO  ANCIEN_V133 absent'); }
  else {
    const avant = await vitesse(nav, `http://127.0.0.1:${srv2.address().port}/`, 'v1.33');
    vrai('F131 : vitesse maximale ≈ moitié de la v1.33', apres.regime > avant.regime * 0.35 && apres.regime < avant.regime * 0.65, `${avant.regime} → ${apres.regime} px/s`);
    vrai('F131 : démarrage progressif (début plus lent que le régime)', apres.debut < apres.regime * 0.85, `début ${apres.debut}, régime ${apres.regime}`);
    srv2.close();
  }
  await nav.close();
  srv.close();
  console.log(ko ? `\n${ko} KO` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
