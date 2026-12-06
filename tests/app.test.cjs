// Test de bout en bout dans WebKit (moteur de Safari), profil iPad, sans aucun accès réseau extérieur.
// Lancer : outils/nodew.sh tests/app.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const { webkit, demarrerServeur, rendrePdf, RACINE } = require('./commun.cjs');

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
const manquantsAffiches = (pg) => pg.$$eval('#calque-manquants rect', (rs) => rs.map((r) => r.dataset.cle));
const indication = (pg) => pg.textContent('#indication');

async function saisir(pg, cle, valeur) {
  await pg.tap(`#calque-zones rect[data-cle="${cle}"]`);
  await pg.waitForSelector('#dlg-saisie:not([hidden])');
  const focus = await pg.evaluate(() => document.activeElement && document.activeElement.id);
  const mode = await pg.$eval('#saisie-valeur', (i) => i.inputMode);
  await pg.fill('#saisie-valeur', valeur);
  await pg.tap('#saisie-valider');
  await pg.waitForSelector('#dlg-saisie', { state: 'hidden' });
  return { focus, mode };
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
  await pg.waitForSelector('#dlg-pdf:not([hidden])');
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

  // ===== 1. Import, saisie, conservation, PDF =====
  const ctx = await nav.newContext({ ...IPAD, serviceWorkers: 'block' });
  await surveiller(ctx);
  const pg = await ctx.newPage();
  const fenetres = [];
  pg.on('dialog', (d) => { fenetres.push(d.type()); d.dismiss(); });
  pg.on('pageerror', (e) => { ko++; console.log('KO  erreur JavaScript :', e.message); });
  await pg.goto(BASE);
  await pg.waitForSelector('body[data-pret="1"]');
  verif('Version affichée', await pg.textContent('#version'), 'v' + VERSION);
  verif('Aucune fiche au départ', await indication(pg), 'Aucune fiche');

  if (!fs.existsSync(LOG)) { console.log('KO  log d’exemple absent (donnees-privees/navlog-exemple.pdf)'); process.exit(1); }
  await pg.setInputFiles('#choix-fichiers', LOG);
  await pg.waitForFunction(() => document.querySelector('#indication').textContent.startsWith('Étape'));
  const t = await textes(pg);
  const attendu = { ...ATTENDU, tempsVol: ATTENDU.tempsVol.replace('.', '|'), etd: deux(ATTENDU.etd), eta: deux(ATTENDU.eta) };
  for (const k of Object.keys(attendu)) verif(`Import : ${k}`, t[k], attendu[k]);
  verif('Import : aucune case orange', await manquantsAffiches(pg), []);
  verif('Indication', await indication(pg), 'Étape 1 / 1');

  // Saisie par tap
  let r = await saisir(pg, 'etape', '1');
  verif('Tap étape : focus dans la case', r.focus, 'saisie-valeur');
  verif('Tap étape : clavier numérique', r.mode, 'numeric');
  r = await saisir(pg, 'miniKg', '1500');
  verif('Tap mini kg : clavier numérique', r.mode, 'numeric');
  r = await saisir(pg, 'miniCode', 'zzzy');
  verif('Tap mini OACI : clavier texte', r.mode, 'text');
  verif('Tap mini OACI : majuscules auto', await pg.$eval('#saisie-valeur', (i) => i.getAttribute('autocapitalize')), 'characters');
  let t2 = await textes(pg);
  verif('Saisie étape affichée', t2.etape, '1');
  verif('Saisie mini kg affichée', t2.miniKg, '1500');
  verif('Saisie mini OACI en majuscules', t2.miniCode, 'ZZZY');
  // Saisie refusée (valeur invalide)
  await pg.tap('#calque-zones rect[data-cle="fl"]');
  await pg.fill('#saisie-valeur', 'abc');
  await pg.tap('#saisie-valider');
  verif('Saisie invalide refusée avec message', await pg.isVisible('#saisie-erreur'), true);
  await pg.tap('#saisie-annuler');
  verif('Saisie annulée : FL inchangé', (await textes(pg)).fl, ATTENDU.fl);

  // Conservation après rechargement
  await pg.reload();
  await pg.waitForSelector('body[data-pret="1"]');
  t2 = await textes(pg);
  verif('Après rechargement : étape', t2.etape, '1');
  verif('Après rechargement : mini kg', t2.miniKg, '1500');
  verif('Après rechargement : mini OACI', t2.miniCode, 'ZZZY');
  verif('Après rechargement : FL', t2.fl, ATTENDU.fl);

  // Capture d'écran de l'appli (paysage puis portrait)
  await pg.screenshot({ path: path.join(SORTIES, 'ecran-paysage.png') }); images.push('ecran-paysage.png');

  // PDF 1 fiche
  let p = await telechargerPdf(pg, 'test-1-fiche.pdf');
  verif('PDF 1 fiche : 1 feuille A4 paysage', p.info, { pages: 1, tailles: [[841.92, 595.32]] });
  await rendrePdf(nav, BASE, p.octets, path.join(SORTIES, 'pdf-1-fiche-p1.png'), 1, 2); images.push('pdf-1-fiche-p1.png');

  // Champs manquants : faux log fictif (incomplet), daté du 01/01/2000 → doit passer en premier
  await pg.setInputFiles('#choix-fichiers', await fauxLog(pg, { dep: 'AAAA', arr: 'BBBB', date: 'Jan 1, 2000', etd: '0830' }));
  await pg.waitForFunction(() => document.querySelector('#indication').textContent === 'Étape 1 / 2');
  const tf = await textes(pg);
  verif('Tri par date : fiche du 01/01/2000 en premier', tf.date, '01/01/2000');
  verif('Faux log : temps 0h50 → 0.9', tf.tempsVol, '0|9');
  const mq = await manquantsAffiches(pg);
  verif('Cases orange pour les champs manquants', mq, ['altCode', 'altDist', 'altFuel', 'eta', 'conso', 'fuelTO', 'fuelLdg']);
  const msg = await pg.textContent('#message');
  verif('Message listant les champs manquants', /Dégagement \(OACI\).*Carburant à l’atterrissage/.test(msg), true);
  await saisir(pg, 'altCode', 'cccc');
  verif('Case orange disparaît après saisie', (await manquantsAffiches(pg)).includes('altCode'), false);
  // Ré-import du même log : ignoré
  await pg.setInputFiles('#choix-fichiers', LOG);
  await pg.waitForFunction(() => /Déjà importé/.test(document.querySelector('#message').textContent));
  verif('Doublon ignoré', await indication(pg), 'Étape 1 / 2');

  // Navigation : flèches et balayage
  await pg.tap('#btn-suiv');
  verif('Flèche suivante', await indication(pg), 'Étape 2 / 2');
  await pg.tap('#btn-prec');
  verif('Flèche précédente', await indication(pg), 'Étape 1 / 2');
  const balayer = (dx) => pg.evaluate((dx) => {
    const s = document.querySelector('#scene');
    const ev = (type, x) => new PointerEvent(type, { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: 400, bubbles: true });
    s.dispatchEvent(ev('pointerdown', 500));
    s.dispatchEvent(ev('pointermove', 500 + dx / 2));
    s.dispatchEvent(ev('pointerup', 500 + dx));
  }, dx);
  try {
    await balayer(-200);
    verif('Balayage vers la gauche → fiche suivante', await indication(pg), 'Étape 2 / 2');
    await balayer(200);
    verif('Balayage vers la droite → fiche précédente', await indication(pg), 'Étape 1 / 2');
  } catch (e) { console.log('--  Balayage non simulable dans ce WebKit :', e.message.split('\n')[0]); }

  // PDF 2 fiches
  p = await telechargerPdf(pg, 'test-2-fiches.pdf');
  verif('PDF 2 fiches : 1 feuille A4 paysage', p.info, { pages: 1, tailles: [[841.92, 595.32]] });
  await rendrePdf(nav, BASE, p.octets, path.join(SORTIES, 'pdf-2-fiches-p1.png'), 1, 2); images.push('pdf-2-fiches-p1.png');

  // PDF 3 fiches
  await pg.setInputFiles('#choix-fichiers', await fauxLog(pg, { dep: 'DDDD', arr: 'EEEE', date: 'Dec 31, 2099', etd: '1430' }));
  await pg.waitForFunction(() => document.querySelector('#indication').textContent.endsWith('/ 3'));
  verif('3e fiche (31/12/2099) placée en 3e position', await indication(pg), 'Étape 3 / 3');
  p = await telechargerPdf(pg, 'test-3-fiches.pdf');
  verif('PDF 3 fiches : 2 feuilles A4 paysage', p.info, { pages: 2, tailles: [[841.92, 595.32], [841.92, 595.32]] });
  await rendrePdf(nav, BASE, p.octets, path.join(SORTIES, 'pdf-3-fiches-p1.png'), 1, 2); images.push('pdf-3-fiches-p1.png');
  await rendrePdf(nav, BASE, p.octets, path.join(SORTIES, 'pdf-3-fiches-p2.png'), 2, 2); images.push('pdf-3-fiches-p2.png');
  // Moitié droite de la dernière feuille blanche ?
  const blanc = await pg.evaluate(async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const d = x.getImageData(Math.ceil(img.width / 2) + 2, 0, Math.floor(img.width / 2) - 2, img.height).data;
    for (let i = 0; i < d.length; i += 4) if (d[i] < 250 || d[i + 1] < 250 || d[i + 2] < 250) return false;
    return true;
  }, fs.readFileSync(path.join(SORTIES, 'pdf-3-fiches-p2.png')).toString('base64'));
  verif('PDF 3 fiches : moitié droite de la feuille 2 blanche', blanc, true);

  // Suppression d'une fiche (confirmation dans l'appli)
  await pg.tap('#btn-supprimer');
  await pg.waitForSelector('#dlg-confirmer:not([hidden])');
  await pg.tap('#confirmer-non');
  verif('Suppression annulée', await indication(pg), 'Étape 3 / 3');
  await pg.tap('#btn-supprimer');
  await pg.tap('#confirmer-oui');
  await pg.waitForFunction(() => document.querySelector('#indication').textContent === 'Étape 2 / 2', null, { timeout: 5000 }).catch(() => {});
  verif('Fiche supprimée', await indication(pg), 'Étape 2 / 2');

  // Portrait
  await pg.setViewportSize({ width: 810, height: 1080 });
  await pg.tap('#btn-prec').catch(() => {});
  await pg.screenshot({ path: path.join(SORTIES, 'ecran-portrait.png') }); images.push('ecran-portrait.png');
  const boite = await pg.$eval('#fiche', (s) => { const r = s.getBoundingClientRect(); return r.width > 700 && r.height > 500; });
  verif('Portrait : fiche affichée en grand', boite, true);

  // Nouvelle journée
  await pg.tap('#btn-nouvelle');
  await pg.waitForSelector('#dlg-confirmer:not([hidden])');
  await pg.tap('#confirmer-oui');
  await pg.waitForFunction(() => document.querySelector('#indication').textContent === 'Aucune fiche', null, { timeout: 5000 }).catch(() => {});
  verif('Nouvelle journée : tout effacé', await indication(pg), 'Aucune fiche');
  await pg.reload();
  await pg.waitForSelector('body[data-pret="1"]');
  verif('Nouvelle journée : toujours vide après rechargement', await indication(pg), 'Aucune fiche');
  verif('Aucune fenêtre alert/confirm du navigateur', fenetres, []);
  await ctx.close();

  // ===== 2. Hors ligne (service worker) =====
  const ctx2 = await nav.newContext({ ...IPAD, serviceWorkers: 'allow' });
  await surveiller(ctx2);
  const pg2 = await ctx2.newPage();
  await pg2.goto(BASE);
  await pg2.waitForSelector('body[data-pret="1"]');
  const sw = await pg2.evaluate(async () => {
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(null), 15000))]);
    if (!reg) return 'pas de service worker';
    const cles = await caches.keys();
    const c = await caches.open(cles.find((k) => k.startsWith('fiche-suivi-vol-')));
    return (await c.keys()).length;
  });
  verif('Service worker actif, fichiers en cache', typeof sw === 'number' && sw >= 18, true);
  await ctx2.setOffline(true);
  await pg2.reload();
  await pg2.waitForSelector('body[data-pret="1"]', { timeout: 15000 });
  verif('Hors ligne : l’appli démarre', await pg2.textContent('#version'), 'v' + VERSION);
  const fondOk = await pg2.evaluate(async () => {
    const img = new Image(); img.src = 'img/fond-fiche.png';
    try { await img.decode(); return img.naturalWidth; } catch (e) { return 0; }
  });
  verif('Hors ligne : image de la fiche disponible', fondOk, 2481);
  await pg2.setInputFiles('#choix-fichiers', LOG);
  await pg2.waitForFunction(() => document.querySelector('#indication').textContent.startsWith('Étape'), null, { timeout: 15000 });
  verif('Hors ligne : import d’un log (pdf.js en cache)', (await textes(pg2)).nm, ATTENDU.nm);
  const p2 = await telechargerPdf(pg2, 'test-hors-ligne.pdf');
  verif('Hors ligne : création du PDF', p2.info.pages, 1);
  await ctx2.close();

  verif('Aucun appel réseau extérieur', exterieures, []);
  await nav.close(); srv.close();
  console.log('\nImages à vérifier :');
  for (const i of images) console.log('  ' + path.join(SORTIES, i));
  console.log(ko ? `\n${ko} échec(s)` : '\nTous les tests WebKit sont OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
