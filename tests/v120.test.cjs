// Test ciblé et COURT de la v1.20 : F89 (Récapitulatif en bulles : iPad paysage, iPad portrait, téléphone 360 / 412,
// clair et sombre ; étapes de nuit, sans nuit, sans heures ; rien ne chevauche ni n'est coupé), F90 (un seul historique
// Annuler / Rétablir par fiche : coller, supprimer, mélange, bandeau + flèche sans double annulation, synchro reçue qui
// vide l'historique), F91 (menu ☰ clair et sombre).
// Tout est FICTIF (logs, terrains PPPP / QQQQ / RRRR / SSSS, faux NAS local). Captures : tests/sorties/v120-*.png.
// Lancement : outils/nodew.sh tests/v120.test.cjs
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
const TERRAINS = 'PPPP 45000 3000\nQQQQ 44000 -1000\nRRRR 44500 1000\nSSSS 45500 2000\n';
async function fauxLog({ dep, arr, etd, eta, jour }) {
  const d = await PDFLib.PDFDocument.create();
  const p = d.addPage([612, 792]);
  const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const t = (s, x, y) => p.drawText(s, { x, y, size: 9, font: f });
  t(`${dep} — ${arr} (Mar ${jour}, 2030) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
  t('ETE', 18, 724); t('0h50m', 18, 712); t('Distance', 65, 724); t('260NM', 65, 712);
  t('ETD', 246, 724); t(`${etd}Z`, 246, 712); t('ETA', 300, 724); t(`${eta}Z`, 300, 712);
  return { name: `log-fictif-${jour}-${etd}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) };
}
// 1 étape le 10, 6 le 11 : nuit sans atterrissage de nuit, jour, jour, nuit + att., toute de nuit + att., sans heures
const ETAPES = [
  { jour: 10, dep: 'PPPP', arr: 'QQQQ', etd: '1418', eta: '1554', bloc: ['1418', '1554'] },
  { jour: 11, dep: 'PPPP', arr: 'QQQQ', etd: '0430', eta: '0640', bloc: ['0430', '0640'] },
  { jour: 11, dep: 'QQQQ', arr: 'RRRR', etd: '0806', eta: '0848', bloc: ['0806', '0848'] },
  { jour: 11, dep: 'RRRR', arr: 'SSSS', etd: '1112', eta: '1230', bloc: ['1112', '1230'] },
  { jour: 11, dep: 'SSSS', arr: 'QQQQ', etd: '1712', eta: '1906', bloc: ['1712', '1906'] },
  { jour: 11, dep: 'QQQQ', arr: 'PPPP', etd: '1930', eta: '2048', bloc: ['1930', '2048'] },
  { jour: 11, dep: 'PPPP', arr: 'RRRR', etd: '2130', eta: '2220', bloc: null },
];
const capture = (pg, nom) => pg.screenshot({ path: path.join(SORTIES, `v120-${nom}.png`) });
const menu = async (pg, id) => { if (await pg.isHidden('#menu')) await pg.click('#btn-menu'); await pg.click(id); };
// Fiches enregistrées (lecture seule, sans eval : CSP de la page) : départ, ETD, notes
const fichesDb = (pg) => pg.evaluate(async () => {
  const base = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
  const tout = await new Promise((ok) => { const q = base.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); });
  base.close();
  return tout.filter((f) => !f.type).map((f) => ({ id: f.id, date: f.date, etd: f.etd, notes: f.notes || [], maj: f.maj }));
});
async function poser(pg, BASE, parEtd) {
  await pg.evaluate(async (parEtd) => {
    const base = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
    const tout = await new Promise((ok) => { const q = base.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); });
    const tx = base.transaction('fiches', 'readwrite');
    for (const f of tout) if (!f.type && parEtd[f.etd]) tx.objectStore('fiches').put({ ...f, ...parEtd[f.etd] });
    await new Promise((ok) => { tx.oncomplete = ok; });
    base.close();
  }, parEtd);
  await pg.goto(BASE);
  await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  await pg.waitForTimeout(300);
}
async function versRecap(pg) {
  for (let k = 0; k < 12 && (await pg.textContent('#indication')) !== 'Récapitulatif'; k++) await pg.click('#btn-suiv');
  await pg.waitForSelector('#recap:not([hidden]) .recap-carte');
  await pg.waitForTimeout(400);
}
// Chevauchements, débordements et textes coupés dans le Récapitulatif
const controleRecap = (pg) => pg.evaluate(() => {
  const pb = [];
  const coupe = (r, s) => r.left < s.right - 0.5 && s.left < r.right - 0.5 && r.top < s.bottom - 0.5 && s.top < r.bottom - 0.5;
  const verifier = (boite, sel) => {
    const rb = boite.getBoundingClientRect();
    const els = [...boite.querySelectorAll(sel)].filter((e) => e.getBoundingClientRect().width > 0);
    const rs = els.map((e) => e.getBoundingClientRect());
    rs.forEach((r, i) => {
      const nom = `${els[i].className} « ${els[i].textContent.trim()} »`;
      if (r.left < rb.left - 0.5 || r.right > rb.right + 0.5 || r.top < rb.top - 0.5 || r.bottom > rb.bottom + 0.5) pb.push(`hors cadre : ${nom}`);
      if (els[i].scrollWidth > els[i].clientWidth + 1) pb.push(`coupé : ${nom}`);
      for (let j = i + 1; j < rs.length; j++) if (coupe(r, rs[j])) pb.push(`chevauche : ${nom} / ${els[j].className}`);
    });
  };
  for (const c of document.querySelectorAll('.recap-carte')) verifier(c, '.recap-num, .recap-bulle');
  for (const b of document.querySelectorAll('.recap-jour-bloc')) verifier(b, '.recap-jour-nom, .recap-jour-total, .recap-att, .recap-nuit-jour');
  for (const b of document.querySelectorAll('.recap-total')) verifier(b, '.recap-total-ligne > span, .recap-att, .recap-nuit-jour');
  if (document.documentElement.scrollWidth > innerWidth + 1) pb.push(`page plus large que l'écran (${document.documentElement.scrollWidth} > ${innerWidth})`);
  return pb;
});
const contenuRecap = (pg) => pg.evaluate(() => [...document.querySelectorAll('.recap-carte')].map((c) => [
  c.querySelector('.recap-route').textContent, c.querySelector('.recap-heures').textContent,
  (c.querySelector('.recap-nuit') || { textContent: '' }).textContent, c.querySelector('.recap-dixiemes').textContent]));
const colonnes = (pg) => pg.evaluate(() => {
  const cartes = [...document.querySelectorAll('.recap-carte')];
  const x = (sel) => [...new Set(cartes.map((c) => Math.round(c.querySelector(sel).getBoundingClientRect().left)))];
  const hauteurs = [...new Set(cartes.flatMap((c) => [...c.querySelectorAll('.recap-bulle')].map((b) => Math.round(b.getBoundingClientRect().height))))];
  const uneLigne = cartes.every((c) => { const t = [...c.querySelectorAll('.recap-bulle')].map((b) => Math.round(b.getBoundingClientRect().top)); return new Set(t).size === 1; });
  return { route: x('.recap-route'), heures: x('.recap-heures'), dix: x('.recap-dixiemes'), nuit: x('.recap-nuit-vide, .recap-nuit'), hauteurs, uneLigne };
});

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch();
  const ctx = await nav.newContext({ viewport: { width: 1080, height: 810 }, deviceScaleFactor: 2, hasTouch: true, serviceWorkers: 'block', colorScheme: 'light' });
  await ctx.route('**/ressources/terrains.txt', (r) => r.fulfill({ status: 200, contentType: 'text/plain', body: TERRAINS }));
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { ko++; console.log('KO  erreur JS :', e.message); });
  await pg.goto(BASE);
  await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  await pg.setInputFiles('#choix-fichiers', await Promise.all(ETAPES.map(fauxLog)));
  await pg.waitForFunction((n) => new RegExp(`/ ${n}$`).test(document.getElementById("indication").textContent), ETAPES.length, { timeout: 30000 }).catch(async () => console.log("    indication :", await pg.textContent("#indication"), await pg.textContent("#message")));
  const champs = {};
  for (const e of ETAPES) if (e.bloc) champs[e.etd] = { blocDep: e.bloc[0], blocArr: e.bloc[1] };
  await poser(pg, BASE, champs);

  // ================= F89 =================
  await versRecap(pg);
  const contenu = await contenuRecap(pg);
  console.log('    cartes :', JSON.stringify(contenu));
  verif('F89 : bulle nuit = « 0.9 » seul / « 0.3 / 1 att. » / rien sans nuit', contenu.map((c) => c[2].replace(/[\d.]+/, 'N')),
    ['', 'N', '', '', 'N / 1 att.', 'N / 1 att.', '']);
  verif('F89 : heures « 08h06 – 08h48 », sans heures : « heures non saisies » et « — »', [contenu[2][1], contenu[6][1], contenu[6][3]], ['08h06 – 08h48', 'heures non saisies', '—']);
  verif('F89 : route « QQQQ → RRRR »', contenu[2][0], 'QQQQ → RRRR');
  const vues = [
    ['ipad-paysage', { width: 1080, height: 810 }], ['ipad-portrait', { width: 820, height: 1180 }],
    ['tel-360', { width: 360, height: 800 }], ['tel-412', { width: 412, height: 900 }],
  ];
  for (const sombre of [false, true]) {
    await pg.emulateMedia({ colorScheme: sombre ? 'dark' : 'light' });
    await pg.waitForFunction((s) => document.body.classList.contains('sombre') === s, sombre, { timeout: 10000 });
    for (const [nom, vue] of vues) {
      await pg.setViewportSize(vue);
      await pg.waitForTimeout(500);
      const pb = await controleRecap(pg);
      verif(`F89 : ${nom} ${sombre ? 'sombre' : 'clair'} : rien ne chevauche ni n'est coupé`, pb, []);
      await capture(pg, `recap-${nom}-${sombre ? 'sombre' : 'clair'}`);
      if (nom === 'ipad-paysage') {
        const col = await colonnes(pg);
        vrai(`F89 : iPad paysage : une ligne par étape, bulles alignées en colonnes, même hauteur`,
          col.uneLigne && col.route.length === 1 && col.heures.length === 1 && col.dix.length === 1 && col.nuit.length === 1 && col.hauteurs.length === 1, JSON.stringify(col));
        const large = await pg.evaluate(() => { const c = document.querySelector('.recap-carte').getBoundingClientRect(); return c.width / innerWidth; });
        vrai('F89 : iPad paysage : toute la largeur', large > 0.9, large.toFixed(2));
      }
      if (nom === 'tel-360') {
        const deux = await pg.evaluate(() => [...document.querySelectorAll('.recap-carte')].every((c) => {
          const r = (s) => c.querySelector(s).getBoundingClientRect();
          return Math.abs(r('.recap-route').left - r('.recap-heures').left) < 1 && r('.recap-heures').top > r('.recap-route').top && r('.recap-dixiemes').left > r('.recap-route').right;
        }));
        vrai('F89 : téléphone : deux colonnes (route au-dessus des heures, dixièmes à droite)', deux);
      }
      if (!sombre && nom === 'tel-412') {
        const coul = await pg.evaluate(() => { const c = getComputedStyle(document.querySelector('.recap-nuit')); return [c.backgroundColor, c.borderTopColor, c.color]; });
        verif('F89 : bulle nuit lavande (#E8E5FA, bord #786EBE, texte #28245A)', coul, ['rgb(232, 229, 250)', 'rgb(120, 110, 190)', 'rgb(40, 36, 90)']);
      }
    }
  }
  // toucher une carte = aller à l'étape
  await pg.emulateMedia({ colorScheme: 'light' });
  await pg.setViewportSize({ width: 1080, height: 810 });
  await pg.waitForTimeout(300);
  await pg.locator('.recap-carte').nth(2).click();
  verif('F89 : toucher une carte = aller à l’étape', await pg.textContent('#indication'), 'Étape 3 / 7');

  // ================= F91 =================
  for (const sombre of [false, true]) {
    await pg.emulateMedia({ colorScheme: sombre ? 'dark' : 'light' });
    await pg.waitForTimeout(300);
    await pg.click('#btn-menu'); await pg.waitForSelector('#menu:not([hidden])');
    await capture(pg, `menu-${sombre ? 'sombre' : 'clair'}`);
    if (!sombre) {
      const c = await pg.evaluate(() => ['#btn-archiver', '#btn-archives'].map((s) => [getComputedStyle(document.querySelector(`${s} .menu-libelle`)).color, getComputedStyle(document.querySelector(`${s} .menu-icone`)).backgroundColor]));
      verif('F91 : Archiver bleu canard (#00767A / #D6F2F2), Missions ambre (#B06800 / #FDEDD0)', c, [['rgb(0, 118, 122)', 'rgb(214, 242, 242)'], ['rgb(176, 104, 0)', 'rgb(253, 237, 208)']]);
      verif('F91 : ordre des lignes inchangé', await pg.evaluate(() => [...document.querySelectorAll('#menu .menu-libelle')].map((e) => e.textContent)),
        ['Import. PDF', 'Carnet de vol', 'PDF à imprimer', 'Archiver la mission', 'Missions archivées', 'Réglages', 'Nouvelle journée']);
    }
    await pg.click('#btn-menu'); await pg.waitForTimeout(200);
  }
  await pg.emulateMedia({ colorScheme: 'light' });

  // ================= F90 =================
  // Étape 3 : une note fictive « Alpha » ; rechargement = historique vide au départ
  const fiche3 = (await fichesDb(pg)).find((f) => f.etd === '1112');
  const ALPHA = { id: 'note-alpha', x: 60, y: 720, l: 300, h: 40, runs: [{ t: 'Alpha', taille: 16, couleur: '#0a6b2b', gras: true }] };
  await poser(pg, BASE, { 1112: { notes: [ALPHA] } });
  await versRecap(pg);
  await pg.locator('.recap-carte').nth(3).click(); // RRRR → SSSS
  await pg.waitForTimeout(400);
  verif('F90 : sur l’étape de la note', await pg.textContent('#indication'), 'Étape 4 / 7');
  const notes = async () => (await fichesDb(pg)).find((f) => f.id === fiche3.id).notes;
  const pointNote = (id) => pg.evaluate((id) => { const r = document.querySelector(`#calque-notes rect[data-id="${id}"]`).getBoundingClientRect(); return { x: r.left + 20, y: r.top + r.height / 2 }; }, id);
  const toucherNote = async (id) => {
    const p = await pointNote(id);
    await pg.mouse.click(p.x, p.y); await pg.waitForTimeout(300);
  };
  const terminer = async () => { if (await pg.isVisible('#note-termine')) await pg.click('#note-termine'); await pg.waitForTimeout(250); };
  const fleche = async () => { // la flèche visible : celle de la barre de la note, sinon celle de la barre grise
    if (await pg.isVisible('#barre-note') && await pg.isEnabled('#note-annuler')) await pg.click('#note-annuler');
    else await pg.click('#btn-annuler-fiche');
    await pg.waitForTimeout(350);
  };
  await pg.evaluate(() => document.getElementById('scene').scrollTo(0, 400));
  await pg.waitForTimeout(200);
  verif('F90 : au départ, pas de flèche dans la barre grise (rien à annuler)', await pg.isVisible('#btn-annuler-fiche'), false);

  // a. Coller une note puis Annuler (la note collée disparaît), Rétablir (elle revient)
  await toucherNote('note-alpha');
  await pg.click('#note-copier'); await pg.waitForTimeout(200);
  await pg.click('#note-coller'); await pg.waitForTimeout(600);
  verif('F90 : Coller : 2 notes', (await notes()).length, 2);
  await fleche();
  verif('F90 : Annuler après Coller : la note collée disparaît', (await notes()).map((n) => n.id), ['note-alpha']);
  await terminer();
  await toucherNote('note-alpha');
  vrai('F90 : Rétablir actif (historique de la fiche, pas de la note)', await pg.isEnabled('#note-retablir'));
  await pg.click('#note-retablir'); await pg.waitForTimeout(350);
  verif('F90 : Rétablir : la note collée revient', (await notes()).length, 2);
  await fleche();
  verif('F90 : … et Annuler la retire de nouveau', (await notes()).length, 1);
  await terminer();

  // b. Supprimer puis Annuler par la flèche de la barre grise, puis Rétablir
  await toucherNote('note-alpha');
  await pg.click('#note-supprimer'); await pg.click('#confirmer-oui'); await pg.waitForTimeout(400);
  verif('F90 : note supprimée', (await notes()).length, 0);
  vrai('F90 : aucune note ouverte → flèche ↶ dans la barre grise, à gauche de la corbeille', await pg.isVisible('#btn-annuler-fiche') && await pg.evaluate(() => {
    const a = document.getElementById('btn-annuler-fiche').getBoundingClientRect(), c = document.getElementById('btn-supprimer').getBoundingClientRect();
    return a.right <= c.left + 1 && Math.abs(a.top - c.top) < 6;
  }));
  await capture(pg, 'fleche-barre-grise');
  vrai('F90 : avec la flèche, la barre tient sur l’écran (☰ visible)', await pg.evaluate(() => document.getElementById('btn-menu').getBoundingClientRect().right <= innerWidth && document.getElementById('navigation').scrollWidth <= document.getElementById('navigation').clientWidth));
  await pg.click('#btn-annuler-fiche'); await pg.waitForTimeout(400);
  const revenue = (await notes())[0];
  verif('F90 : Annuler (barre grise) : la note revient identique (texte, styles, place)', revenue && [revenue.runs, revenue.x, revenue.y], [ALPHA.runs, ALPHA.x, ALPHA.y]);
  verif('F90 : … et le bandeau « Note supprimée » s’efface (pas de double annulation)', await pg.isVisible('#bandeau-note-supprimee'), false);
  await toucherNote('note-alpha');
  await pg.click('#note-retablir'); await pg.waitForTimeout(400);
  verif('F90 : Rétablir : supprimée de nouveau', (await notes()).length, 0);
  await pg.click('#btn-annuler-fiche'); await pg.waitForTimeout(400);
  verif('F90 : Annuler : revenue', (await notes()).length, 1);

  // c. Mélange : texte + déplacement + suppression, défait dans le bon ordre
  await toucherNote('note-alpha');
  await pg.keyboard.press('End'); await pg.keyboard.type(' Bravo'); await pg.waitForTimeout(1200);
  await terminer();
  await toucherNote('note-alpha'); // sélection : la poignée de déplacement apparaît
  const poignee = await pg.evaluate(() => { const p = document.querySelector('.poignee-note.deplacer'); if (!p) return null; const r = p.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  vrai('F90 : poignée de déplacement trouvée', poignee);
  await pg.mouse.move(poignee.x, poignee.y); await pg.mouse.down();
  for (let k = 1; k <= 8; k++) await pg.mouse.move(poignee.x + k * 20, poignee.y + k * 10);
  await pg.mouse.up(); await pg.waitForTimeout(400);
  await terminer();
  const deplacee = (await notes())[0];
  vrai('F90 : note déplacée', deplacee.x > ALPHA.x + 50, `x ${deplacee.x}`);
  await toucherNote('note-alpha');
  await pg.click('#note-supprimer'); await pg.click('#confirmer-oui'); await pg.waitForTimeout(400);
  await pg.click('#btn-annuler-fiche'); await pg.waitForTimeout(400);
  let n = (await notes())[0];
  verif('F90 : 1er Annuler : la note revient, déplacée, avec « Bravo »', n && [n.x === deplacee.x, n.runs.map((r) => r.t).join('')], [true, 'Alpha Bravo']);
  await pg.click('#btn-annuler-fiche'); await pg.waitForTimeout(400);
  n = (await notes())[0];
  verif('F90 : 2e Annuler : remise à sa place, texte gardé', [n.x, n.y, n.runs.map((r) => r.t).join('')], [ALPHA.x, ALPHA.y, 'Alpha Bravo']);
  await pg.click('#btn-annuler-fiche'); await pg.waitForTimeout(400);
  n = (await notes())[0];
  verif('F90 : 3e Annuler : texte d’origine', n.runs.map((r) => r.t).join(''), 'Alpha');

  // d. Bandeau puis flèche : jamais de double annulation
  await toucherNote('note-alpha');
  await pg.click('#note-supprimer'); await pg.click('#confirmer-oui'); await pg.waitForTimeout(400);
  await pg.click('#bandeau-note-supprimee button'); await pg.waitForTimeout(400);
  verif('F90 : bandeau « Annuler » : la note revient (une seule)', (await notes()).map((x) => x.id), ['note-alpha']);
  if (await pg.isVisible('#btn-annuler-fiche')) { await pg.click('#btn-annuler-fiche'); await pg.waitForTimeout(400); }
  verif('F90 : la flèche ensuite ne remet pas une 2e fois la note', (await notes()).map((x) => x.id), ['note-alpha']);

  // e. Synchro reçue pour cette fiche : historique vidé
  await toucherNote('note-alpha');
  await pg.keyboard.press('End'); await pg.keyboard.type(' Charlie'); await pg.waitForTimeout(400);
  await terminer();
  vrai('F90 : quelque chose à annuler (flèche visible)', await pg.isVisible('#btn-annuler-fiche'));
  FAUX_SYNC.remettre();
  await menu(pg, '#btn-reglages'); await pg.waitForSelector('#dlg-reglages:not([hidden])');
  await pg.evaluate((a) => { window.__adresseNasTest = a; }, BASE + 'faux-nas'); /* v1.37 : adresse du NAS intégrée (faux NAS) */ await pg.fill('#reglage-cle', FAUX_NAS.cle);
  await pg.click('#reglages-tester');
  await pg.waitForFunction(() => { const p = document.querySelector('#reglages-test'); return p.textContent && p.dataset.etat !== 'en-cours'; }, null, { timeout: 40000 });
  if (await pg.isVisible('#dlg-reglages')) await pg.click('#reglages-fermer');
  for (let k = 0; k < 40 && !(FAUX_SYNC.registre().elements[fiche3.id]); k++) await pg.waitForTimeout(500);
  vrai('… la fiche est partie au faux NAS', FAUX_SYNC.registre().elements[fiche3.id]);
  await pg.waitForTimeout(1500);
  verif('F90 : la synchro de MES changements ne vide pas l’historique', await pg.isVisible('#btn-annuler-fiche'), true);
  const REG = FAUX_SYNC.registre();
  const e = REG.elements[fiche3.id];
  const AUTRE = { id: 'note-autre-appareil', x: 60, y: 820, l: 300, h: 40, runs: [{ t: 'Delta (autre appareil)', taille: 16, couleur: '#1d4ed8' }] };
  REG.elements[fiche3.id] = { rev: ++REG.rev, maj: Date.now() + 5000, supprime: false, donnees: { ...e.donnees, notes: [...(e.donnees.notes || []), AUTRE], maj: Date.now() + 5000 } };
  await pg.evaluate(() => window.dispatchEvent(new Event('online')));
  for (let k = 0; k < 30 && (await notes()).length < 2; k++) await pg.waitForTimeout(500);
  await pg.waitForTimeout(800);
  verif('F90 : version reçue d’un autre appareil appliquée', (await notes()).map((x) => x.id), ['note-alpha', 'note-autre-appareil']);
  verif('F90 : synchro reçue → historique vidé (plus de flèche)', await pg.isVisible('#btn-annuler-fiche'), false);
  await toucherNote('note-alpha');
  verif('F90 : … et Annuler grisé dans la barre de la note', await pg.isEnabled('#note-annuler'), false);
  await terminer();

  await nav.close();
  srv.close();
  console.log(ko ? `\n${ko} KO` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
