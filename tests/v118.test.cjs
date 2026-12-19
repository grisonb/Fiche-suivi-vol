// Test ciblé et COURT de la v1.18 : F77 (doigt fantôme : plus de blocage à 100 %), F78 (Annuler / Rétablir dans
// une note, bandeau « Note supprimée · Annuler »), F79 (ouverture sur l'étape en cours / Récapitulatif), F80 (prévision
// du carburant restant), F81 (couleur du Δ), F82 (nuit au Récapitulatif), F83 (heures du Récapitulatif), F84 (mode
// sombre automatique, PDF inchangé), F85 (missions archivées : archiver, effacer, rouvrir, reprendre, exporter,
// réimporter), F86 (zone des notes sans limite basse, flèche « retour en haut ») + contrôle rapide import / Carnet / PDF.
// Tout est FICTIF : logs, terrains (codes PPPP / QQQQ avec coordonnées choisies, table servie à la place de
// ressources/terrains.txt). Captures dans tests/sorties/v118-*.png. Faux NAS local seulement.
// Lancement : outils/nodew.sh tests/v118.test.cjs   (règle de nuit comparée au Carnet : tests/v118-nuit.test.mjs)
const fs = require('node:fs');
const path = require('node:path');
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, RACINE, FAUX_NAS } = require('./commun.cjs');

const SORTIES = path.join(RACINE, 'tests', 'sorties');
fs.mkdirSync(SORTIES, { recursive: true });
let ko = 0;
const verif = (nom, obtenu, attendu) => {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (!ok) ko++;
  console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`);
};
const vrai = (nom, cond, detail = '') => verif(nom + (detail ? ` [${detail}]` : ''), !!cond, true);
const TERRAINS = 'PPPP 45000 3000\nQQQQ 44000 -1000\n';
const fichier = (name, octets, mimeType = 'application/pdf') => ({ name, mimeType, buffer: Buffer.from(octets) });
async function fauxLog({ dep, arr, etd, eta }) {
  const d = await PDFLib.PDFDocument.create();
  const p = d.addPage([612, 792]);
  const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const t = (s, x, y) => p.drawText(s, { x, y, size: 9, font: f });
  t(`${dep} — ${arr} (Mar 11, 2030) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
  t('ETE', 18, 724); t('0h50m', 18, 712); t('Distance', 65, 724); t('260NM', 65, 712);
  t('ETD', 246, 724); t(`${etd}Z`, 246, 712); t('ETA', 300, 724); t(`${eta}Z`, 300, 712);
  return fichier(`log-fictif-${dep}-${arr}.pdf`, await d.save());
}
const LOGS = () => Promise.all([fauxLog({ dep: 'PPPP', arr: 'QQQQ', etd: '0830', eta: '0920' }), fauxLog({ dep: 'QQQQ', arr: 'PPPP', etd: '1000', eta: '1050' })]);

async function nouvellePage(nav, BASE, vue, sombre = false) {
  const ctx = await nav.newContext({ viewport: vue, deviceScaleFactor: 2, hasTouch: true, serviceWorkers: 'block', colorScheme: sombre ? 'dark' : 'light', acceptDownloads: true });
  await ctx.route('**/ressources/terrains.txt', (r) => r.fulfill({ status: 200, contentType: 'text/plain', body: TERRAINS }));
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { ko++; console.log('KO  erreur JS :', e.message); });
  await pg.goto(BASE);
  await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  return pg;
}
async function importer(pg) {
  await pg.setInputFiles('#choix-fichiers', await LOGS());
  await pg.waitForFunction(() => /\/ 2$/.test(document.getElementById('indication').textContent), null, { timeout: 30000 });
}
// Écrit des champs dans les fiches enregistrées (par départ), puis recharge l'appli (= ouverture de l'appli).
async function poser(pg, BASE, champs) {
  await pg.evaluate(async (champs) => {
    const db = await new Promise((ok, ko) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
    const tout = await new Promise((ok) => { const q = db.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); });
    const tx = db.transaction('fiches', 'readwrite');
    for (const f of tout) if (!f.type && champs[f.dep]) tx.objectStore('fiches').put({ ...f, ...champs[f.dep] });
    await new Promise((ok) => { tx.oncomplete = ok; });
    db.close();
  }, champs);
  await pg.goto(BASE);
  await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  await pg.waitForTimeout(300);
}
const texte = (pg, cle) => pg.evaluate((cle) => [...document.querySelectorAll(`#calque-textes text[data-cle="${cle}"]`)].map((t) => ({ t: t.textContent, fill: t.getAttribute('fill') })), cle);
const capture = (pg, nom) => pg.screenshot({ path: path.join(SORTIES, `v118-${nom}.png`) });
const menu = async (pg, id) => { if (await pg.isHidden('#menu')) await pg.click('#btn-menu'); await pg.click(id); };
const enrDb = (pg) => pg.evaluate(async () => {
  const db = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
  const t = await new Promise((ok) => { const q = db.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); });
  db.close();
  return t.map((f) => ({ id: f.id, type: f.type || '', dep: f.dep, notes: (f.notes || []).length, blocArr: f.blocArr || '' }));
});

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const NAS = BASE + 'faux-nas';
  const nav = await webkit.launch();
  const TEL = { width: 360, height: 760 };
  const pg = await nouvellePage(nav, BASE, TEL);
  await importer(pg);

  // ---------- F79 + F80 + F81 ----------
  const NOTE_BAS = { id: 'note-bas', x: 40, y: 1000, l: 300, h: 40, runs: [{ t: 'Note fictive tout en bas', taille: 14, couleur: '#0a6b2b' }] };
  await poser(pg, BASE, {
    PPPP: { conso: '700', fuelDep: '3000', fuelArr: '2400', blocDep: '1000', blocArr: '1050' },
    QQQQ: { conso: '700', fuelDep: '2400', fuelArr: '', blocDep: '1830', blocArr: '', notes: [NOTE_BAS] },
  });
  verif('F79 : ouverture sur la 1re étape sans heure d’arrivée réelle', await pg.textContent('#indication'), 'Étape 2 / 2');
  verif('F80 : prévision = carburant départ − délestage prévu (2400 − 700)', (await texte(pg, 'fuelArrPrev')).map((x) => x.t), ['1700']);
  verif('F80 : la prévision ne compte pas (pas de Δ, case vide)', (await texte(pg, 'delta')).length, 0);
  await capture(pg, 'tel-clair-fiche-prevision');
  await pg.emulateMedia({ colorScheme: 'dark' });
  await pg.waitForFunction(() => document.body.classList.contains('sombre') && /^blob:/.test(document.querySelector('#fiche > image').getAttribute('href')), null, { timeout: 15000 });
  await pg.waitForTimeout(400);
  await capture(pg, 'tel-sombre-fiche-prevision');
  vrai('F84 : sombre suivi en direct (fond du modèle redessiné, fond de page presque noir)', await pg.evaluate(() => document.getElementById('fond-page').getAttribute('fill') === '#1f1f1f'));
  const prevSombre = await texte(pg, 'fuelArrPrev');
  vrai('F84 : prévision éclaircie en sombre', prevSombre.length === 1 && prevSombre[0].fill !== '#0b2a8a', JSON.stringify(prevSombre));
  await pg.emulateMedia({ colorScheme: 'light' });
  await pg.waitForFunction(() => !document.body.classList.contains('sombre'));
  await pg.click('#btn-prec'); await pg.waitForTimeout(300);
  verif('F81 : Δ négatif (600 − 700) en BLEU', (await texte(pg, 'delta')).map((x) => x.fill), ['#0b2a8a']);

  // ---------- F86 : zone des notes sans limite basse + flèche retour en haut ----------
  await pg.click('#btn-suiv'); await pg.waitForTimeout(300);
  const haut = await pg.evaluate(() => { const v = document.getElementById('fiche').viewBox.baseVal; const sc = document.getElementById('scene'); const k = document.getElementById('fiche').getBoundingClientRect().width / 827; const bas = Math.max(...[...document.querySelectorAll('#calque-notes [data-id]')].map((n) => { const b = n.getBBox(); return b.y + b.height; })); return { h: v.height, bas, besoin: bas + sc.clientHeight / 2 / k }; });
  vrai('F86 : page agrandie : ≥ ½ écran vide sous la note la plus basse', haut.h >= haut.besoin - 1, JSON.stringify(haut));
  await pg.evaluate(() => { const sc = document.getElementById('scene'); sc.scrollTop = sc.scrollHeight; });
  await pg.waitForTimeout(400);
  vrai('F86 : flèche « retour en haut » visible sous la fiche', await pg.isVisible('#retour-haut'));
  await capture(pg, 'tel-clair-retour-haut');
  await pg.click('#retour-haut');
  await pg.waitForFunction(() => document.getElementById('scene').scrollTop < 2, null, { timeout: 5000 }).catch(() => {});
  verif('F86 : retour en haut (défilement doux)', await pg.evaluate(() => Math.round(document.getElementById('scene').scrollTop)), 0);
  await pg.waitForTimeout(300);
  vrai('F86 : flèche cachée en haut de la fiche', await pg.isHidden('#retour-haut'));

  // ---------- F77 : doigt fantôme (fin jamais reçue) puis un seul doigt ----------
  const doigt = (type, id, x, y) => pg.evaluate(([type, id, x, y]) => document.getElementById('scene').dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true, cancelable: true })), [type, id, x, y]);
  for (const avecCollage of [true, false]) {
    await doigt('pointerdown', 41, 150, 300); // fin jamais reçue (menu Copier / Coller d'iOS)
    if (avecCollage) await pg.evaluate(() => document.dispatchEvent(new Event('paste', { bubbles: true })));
    await doigt('pointerdown', 42, 200, 420);
    const pendant = [];
    for (let i = 1; i <= 5; i++) { await doigt('pointermove', 42, 200 - i * 10, 420 - i * 20); pendant.push(await pg.evaluate(() => ({ badge: !document.getElementById('zoom-fiche-info').hidden, tr: document.getElementById('page').style.transform }))); }
    await doigt('pointerup', 42, 150, 320);
    vrai(`F77 : un doigt après un doigt fantôme${avecCollage ? ' + Coller' : ''} : ni badge, ni fiche déplacée`, pendant.every((p) => !p.badge && !p.tr), JSON.stringify(pendant[4]));
  }

  // ---------- F78 : Annuler / Rétablir + bandeau « Note supprimée » ----------
  await pg.evaluate(() => document.getElementById('scene').scrollTo(0, 300));
  const pt = await pg.evaluate(() => { const r = document.getElementById('fiche').getBoundingClientRect(); const k = r.width / 827; return { x: r.left + 420 * k, y: r.top + 760 * k }; });
  await pg.mouse.move(pt.x, pt.y); await pg.mouse.down(); await pg.waitForTimeout(750); await pg.mouse.up(); await pg.waitForTimeout(300);
  await pg.keyboard.type('Bonjour');
  await pg.waitForTimeout(1200);
  await pg.keyboard.type(' le monde');
  await pg.waitForTimeout(200);
  const lire = () => pg.evaluate(() => document.querySelector('.editeur-note').innerText.trim());
  vrai('F78 : « Annuler » actif après la frappe', await pg.isEnabled('#note-annuler'));
  await pg.click('#note-annuler'); await pg.waitForTimeout(150);
  verif('F78 : Annuler (dernier mot)', await lire(), 'Bonjour');
  await pg.click('#note-retablir'); await pg.waitForTimeout(150);
  verif('F78 : Rétablir', await lire(), 'Bonjour le monde');
  await pg.click('#note-supprimer'); await pg.click('#confirmer-oui'); await pg.waitForTimeout(300);
  vrai('F78 : bandeau « Note supprimée · Annuler »', await pg.isVisible('#bandeau-note-supprimee'));
  await capture(pg, 'tel-clair-note-supprimee');
  await pg.click('#bandeau-note-supprimee button'); await pg.waitForTimeout(400);
  const notes2 = (await enrDb(pg)).find((x) => x.dep === 'QQQQ').notes;
  verif('F78 : note remise (2 notes sur l’étape)', notes2, 2);

  // ---------- F79 (tout complet → Récapitulatif) + F82 + F83 ----------
  await poser(pg, BASE, { QQQQ: { blocArr: '1930', fuelArr: '1600' } });
  vrai('F79 : toutes les arrivées saisies → Récapitulatif à l’ouverture', await pg.isVisible('#recap'));
  await pg.waitForSelector('.recap-pastille.lune', { timeout: 10000 });
  const r = await pg.evaluate(() => ({
    lune: [...document.querySelectorAll('.recap-carte')].map((c) => !!c.querySelector('.recap-pastille.lune')),
    att: [...document.querySelectorAll('.recap-carte')].map((c) => !!c.querySelector('.recap-pastille.att-nuit')),
    jour: [...document.querySelectorAll('.recap-jour-nuit')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()),
    total: (document.querySelector('.recap-total-nuit') || {}).textContent,
    heures: [...document.querySelectorAll('.recap-heures')].map((e) => e.textContent),
  }));
  console.log('    récap :', JSON.stringify(r));
  verif('F82 : pastille lune sur l’étape de nuit seulement', r.lune, [false, true]);
  verif('F82 : pastille atterrissage de nuit', r.att, [false, true]);
  vrai('F82 : ligne du jour (atterrissages, nuit)', r.jour.length === 1 && /1 jour/.test(r.jour[0]) && /1 nuit/.test(r.jour[0]) && /nuit\s*\d\.\d/i.test(r.jour[0]), r.jour[0]);
  vrai('F82 : 2e ligne du TOTAL', /Att\. 1 jour · 1 nuit/.test(r.total || '') && /Nuit \d\.\d/.test(r.total || ''), r.total);
  verif('F83 : heures avec tiret serré', r.heures, ['10h00–10h50', '18h30–19h30']);
  const chev = await pg.evaluate(() => [...document.querySelectorAll('.recap-carte')].map((c) => {
    const h = c.querySelector('.recap-heures').getBoundingClientRect(); const p = c.querySelector('.recap-pastilles');
    const q = p ? p.getBoundingClientRect() : null; const o = c.querySelector('.recap-route').getBoundingClientRect();
    return { taille: parseFloat(getComputedStyle(c.querySelector('.recap-heures')).fontSize), oaci: parseFloat(getComputedStyle(c.querySelector('.recap-route')).fontSize), chevauche: !!q && h.right > q.left && h.left < q.right && h.bottom > q.top && h.top < q.bottom, dansCarte: h.right <= c.getBoundingClientRect().right + 0.5, oh: o.height };
  }));
  vrai('F83 : à 360 px, heures sans chevauchement des pastilles', chev.every((c) => !c.chevauche && c.dansCarte), JSON.stringify(chev));
  vrai('F83 : heures ≥ 14 px', chev.every((c) => c.taille >= 14), JSON.stringify(chev.map((c) => c.taille)));
  vrai('F83 : routes OACI entières (pas coupées)', await pg.evaluate(() => [...document.querySelectorAll('.recap-route')].every((e) => e.scrollWidth <= e.clientWidth + 0.5)));
  await capture(pg, 'tel-clair-recap-nuit');
  await pg.emulateMedia({ colorScheme: 'dark' });
  await pg.waitForFunction(() => document.body.classList.contains('sombre')); await pg.waitForTimeout(300);
  await capture(pg, 'tel-sombre-recap-nuit');
  await pg.click('.recap-carte'); await pg.waitForTimeout(500);
  verif('F81 : Δ en sombre = bleu éclairci', (await texte(pg, 'delta')).map((x) => x.fill), ['#a0b8ff']);
  await capture(pg, 'tel-sombre-fiche');
  await pg.emulateMedia({ colorScheme: 'light' });
  await pg.waitForFunction(() => !document.body.classList.contains('sombre'));
  await pg.click('#btn-suiv'); await pg.waitForTimeout(300);
  verif('F81 : Δ positif (800 − 700) en ROUGE', (await texte(pg, 'delta')).map((x) => x.fill), ['#e00000']);

  // ---------- F84 : PDF inchangé en sombre ----------
  await pg.emulateMedia({ colorScheme: 'dark' });
  await pg.waitForFunction(() => document.body.classList.contains('sombre'));
  await menu(pg, '#btn-pdf');
  await pg.waitForSelector('#dlg-pdf:not([hidden])', { timeout: 30000 });
  const [tele] = await Promise.all([pg.waitForEvent('download'), pg.click('#pdf-telecharger')]);
  const octetsPdf = fs.readFileSync(await tele.path());
  fs.writeFileSync(path.join(SORTIES, 'v118-fiches-sombre.pdf'), octetsPdf);
  await pg.evaluate(() => { document.getElementById('dlg-pdf').hidden = true; });
  const px = await pg.evaluate(async (b64) => {
    const pdfjs = await import('./vendor/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.mjs';
    const d = await pdfjs.getDocument({ data: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) }).promise; const p = await d.getPage(1);
    const vp = p.getViewport({ scale: 1 }); const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    const g = c.getContext('2d'); await p.render({ canvasContext: g, viewport: vp }).promise;
    const coul = new Set(); const data = g.getImageData(0, 0, c.width, c.height).data;
    let clairs = 0; for (let i = 0; i < data.length; i += 4) { if (data[i] > 230 && data[i + 1] > 230 && data[i + 2] > 230) clairs++; }
    return { pages: d.numPages, partClaire: clairs / (data.length / 4) };
  }, octetsPdf.toString('base64'));
  vrai('F84 : PDF imprimé clair même en mode sombre (papier blanc)', px.partClaire > 0.6, JSON.stringify(px));
  await pg.emulateMedia({ colorScheme: 'light' });
  await pg.waitForFunction(() => !document.body.classList.contains('sombre'));

  // ---------- Carnet (faux NAS) : contrôle rapide, rien de plus envoyé ----------
  await menu(pg, '#btn-reglages'); await pg.waitForSelector('#dlg-reglages:not([hidden])');
  await pg.evaluate((a) => { window.__adresseNasTest = a; }, NAS); /* v1.37 : adresse du NAS intégrée (faux NAS) */ await pg.fill('#reglage-cle', FAUX_NAS.cle);
  await pg.click('#reglages-tester');
  await pg.waitForFunction(() => { const p = document.querySelector('#reglages-test'); return p.textContent && p.dataset.etat !== 'en-cours'; }, null, { timeout: 40000 });
  if (await pg.isVisible('#dlg-reglages')) await pg.click('#reglages-fermer');
  await menu(pg, '#btn-carnet'); await pg.waitForSelector('#dlg-carnet:not([hidden])');
  await pg.fill('#carnet-avion', '999'); await pg.fill('#carnet-copi', 'ABC'); await pg.fill('#carnet-mission', 'Mission fictive');
  await pg.dispatchEvent('#carnet-mission', 'input'); await pg.waitForTimeout(200);
  await pg.click('#carnet-envoyer');
  await pg.waitForFunction(() => { const e = document.querySelector('#carnet-etat').textContent; return /Carnet de vol|impossible|refus/i.test(e) && !/Envoi/.test(e); }, null, { timeout: 30000 });
  const vols = Object.values(FAUX_NAS.vols);
  vrai('Carnet : vol envoyé au faux NAS', vols.length === 1, await pg.textContent('#message'));
  vrai('Carnet : ni prévision ni nuit de la Fiche envoyées', vols.length === 1 && !/Prev|1700|attNuit/.test(JSON.stringify(vols[0])));
  if (!(await pg.isHidden('#dlg-carnet'))) await pg.evaluate(() => { document.getElementById('dlg-carnet').hidden = true; });

  // ---------- F85 : archiver, effacer, rouvrir, reprendre, exporter, réimporter ----------
  await menu(pg, '#btn-archiver');
  await pg.waitForFunction(() => /Mission archivée/.test(document.getElementById('message').textContent), null, { timeout: 15000 });
  console.log('    ', await pg.textContent('#message'));
  await menu(pg, '#btn-archives'); await pg.waitForSelector('#dlg-archives:not([hidden])');
  const noms = await pg.$$eval('.archive-nom', (e) => e.map((x) => x.textContent));
  verif('F85 : nom automatique (dates · routes)', noms, ['11/03/2030 · PPPP–QQQQ–PPPP']);
  console.log('    espace :', await pg.textContent('#archives-espace'));
  await capture(pg, 'tel-clair-archives');
  await pg.emulateMedia({ colorScheme: 'dark' }); await pg.waitForTimeout(400);
  await capture(pg, 'tel-sombre-archives');
  await pg.emulateMedia({ colorScheme: 'light' }); await pg.waitForTimeout(200);
  await pg.click('#archives-fermer');
  // Nouvelle journée : « Archiver la mission ? » → Non, puis tout effacer
  await menu(pg, '#btn-nouvelle');
  await pg.waitForSelector('#dlg-choix:not([hidden])');
  verif('F85 : Nouvelle journée demande d’abord', await pg.textContent('#choix-titre'), 'Archiver la mission ?');
  await pg.click('#choix-boutons button[data-v="non"]');
  await pg.click('#confirmer-oui'); await pg.waitForTimeout(400);
  verif('F85 : mission effacée', (await enrDb(pg)).length, 0);
  // Rouvrir en lecture seule
  await menu(pg, '#btn-archives'); await pg.waitForSelector('#dlg-archives:not([hidden])');
  await pg.click('.archive-ouvrir'); await pg.waitForTimeout(600);
  vrai('F85 : archive ouverte en lecture seule (bandeau, Récapitulatif)', await pg.isVisible('#bandeau-consultation') && await pg.isVisible('#recap'));
  await capture(pg, 'tel-clair-archive-ouverte');
  await pg.click('.recap-carte'); await pg.waitForTimeout(400);
  verif('F85 : fiches de l’archive affichées', await pg.textContent('#indication'), 'Étape 1 / 2');
  vrai('F85 : zones non touchables (lecture seule)', await pg.evaluate(() => getComputedStyle(document.getElementById('calque-zones')).pointerEvents === 'none'));
  verif('F85 : rien écrit sur l’appareil pendant la consultation', (await enrDb(pg)).length, 0);
  await pg.click('#consultation-fermer'); await pg.waitForTimeout(400);
  vrai('F85 : Fermer → retour à la mission en cours (vide)', await pg.isHidden('#bandeau-consultation') && (await enrDb(pg)).length === 0);
  // Reprendre
  await menu(pg, '#btn-archives'); await pg.waitForSelector('#dlg-archives:not([hidden])');
  await pg.click('.archive-ouvrir'); await pg.waitForTimeout(500);
  await pg.click('#consultation-reprendre'); await pg.waitForTimeout(1200);
  const repris = await enrDb(pg);
  verif('F85 : Reprendre : 2 fiches, notes gardées, arrivées gardées', repris.filter((x) => !x.type).map((x) => [x.dep, x.notes, x.blocArr]).sort(), [['PPPP', 0, '1050'], ['QQQQ', 2, '1930']]);
  vrai('F85 : PDF du log remis (bouton LOG ouvre le PDF)', await pg.evaluate(async () => { const m = await import('./js/stockage.js'); return (await m.clesLogs()).length === 2; }));
  // Exporter (téléchargement sur PC), supprimer, réimporter par « Import. PDF », puis encore (sans doublon)
  await menu(pg, '#btn-archives'); await pg.waitForSelector('#dlg-archives:not([hidden])');
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('.archive-exporter')]);
  const json = fs.readFileSync(await dl.path());
  console.log('    fichier exporté :', dl.suggestedFilename(), `${Math.round(json.length / 1024)} Ko`);
  vrai('F85 : export en UN fichier .json', /\.json$/.test(dl.suggestedFilename()) && /"format":"fiche-suivi-vol-mission"/.test(json.slice(0, 100).toString()));
  await pg.click('.archive-supprimer'); await pg.click('#confirmer-oui'); await pg.waitForTimeout(400);
  verif('F85 : archive supprimée', await pg.$$eval('.archive-nom', (e) => e.length), 0);
  await pg.click('#archives-fermer');
  for (const fois of [1, 2]) {
    await pg.setInputFiles('#choix-fichiers', [fichier(dl.suggestedFilename(), json, 'application/json')]);
    await pg.waitForFunction(() => /Mission (ajoutée|déjà|mise à jour)/.test(document.getElementById('message').textContent), null, { timeout: 15000 });
    console.log(`    import ${fois} :`, await pg.textContent('#message'));
  }
  await menu(pg, '#btn-archives'); await pg.waitForSelector('#dlg-archives:not([hidden])');
  verif('F85 : réimportée deux fois → une seule archive', await pg.$$eval('.archive-nom', (e) => e.length), 1);
  await pg.click('.archive-ouvrir'); await pg.waitForTimeout(500);
  await pg.click('.recap-carte'); await pg.waitForTimeout(300);
  vrai('F85 : archive réimportée : PDF du log lisible', await pg.evaluate(async () => { const m = await import('./js/stockage.js'); const a = (await m.archives())[0]; const p = await m.lirePdfArchive(a.pdfs[0]); return !!p && p.octets.byteLength > 500; }));
  await pg.click('#consultation-fermer');
  await pg.context().close();

  // ---------- iPad paysage : captures clair / sombre ----------
  for (const sombre of [false, true]) {
    const pi = await nouvellePage(nav, BASE, { width: 1180, height: 820 }, sombre);
    await importer(pi);
    await poser(pi, BASE, {
      PPPP: { conso: '700', fuelDep: '3000', fuelArr: '2400', blocDep: '1000', blocArr: '1050' },
      QQQQ: { conso: '700', fuelDep: '2400', fuelArr: '', blocDep: '1830', blocArr: '', notes: [NOTE_BAS] },
    });
    await capture(pi, `ipad-${sombre ? 'sombre' : 'clair'}-fiche-prevision`);
    await poser(pi, BASE, { QQQQ: { blocArr: '1930', fuelArr: '1600' } });
    await pi.waitForSelector('.recap-pastille.lune', { timeout: 10000 });
    await capture(pi, `ipad-${sombre ? 'sombre' : 'clair'}-recap-nuit`);
    await pi.context().close();
  }

  await nav.close();
  srv.close();
  console.log(ko ? `\n${ko} KO` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
