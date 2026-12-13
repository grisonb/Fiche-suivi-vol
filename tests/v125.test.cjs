// Test ciblé et RAPIDE de la v1.25 : F98 (case MILAN « as M42 » → 42 avec un log FICTIF de même structure de texte
// qu'un log ForeFlight : 1re ligne en un seul morceau à x 18, « Created … » à droite ; import puis « Actualiser
// Fiche » ; « as MILAN7L » → 7L) ; cache hors ligne rempli avec « ?v=VERSION » ; F99 (« Partager » de la visionneuse :
// téléchargement sur PC, feuille de partage sur iPad). Tout est FICTIF. Lancement : outils/nodew.sh tests/v125.test.cjs
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur } = require('./commun.cjs');

let ko = 0;
const verif = (nom, obtenu, attendu) => { const ok = JSON.stringify(obtenu) === JSON.stringify(attendu); if (!ok) ko++; console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`); };
// Même structure qu'un log ForeFlight : 1re ligne d'un seul tenant (tiret long), « Created » sur la même ligne à droite,
// 2e ligne « Type II … » + « Winds » + date, puis les en-têtes ETE / Distance / ETD / ETA.
async function fauxLog(as) {
  const d = await PDFLib.PDFDocument.create();
  const p = d.addPage([612, 792]);
  const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const t = (s, x, y) => p.drawText(s, { x, y, size: 9, font: f });
  t(`PPPP — QQQQ (Mar 11, 2030) in Q400ZZZ as ${as} (DH8D - Q400ZZ or ZZZ) IFR`, 18, 758.4);
  t('Created Mar 10 2030 0915Z', 472.9, 758.4);
  t('Type I 800 RPM - Cruise @ FL200 - Type I 800 RPM', 18, 746.4); t('Winds', 480.3, 746.4); t('Mar 10 2030 0600Z', 509.7, 746.4);
  t('ETE', 18, 724); t('0h50m', 18, 712); t('Distance', 65, 724); t('260NM', 65, 712);
  t('ETD', 246, 724); t('0830Z', 246, 712); t('ETA', 300, 724); t('0930Z', 300, 712);
  return { name: 'log-fictif.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) };
}

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch();
  const ouvrir = async (o = {}) => {
    const ctx = await nav.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block', acceptDownloads: true, ...o });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => { ko++; console.log('KO  erreur JS :', e.message); });
    await pg.goto(BASE); await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
    return pg;
  };
  const etat = (pg) => pg.evaluate(async () => {
    const base = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
    const t = await new Promise((ok) => { const q = base.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); });
    base.close();
    return [t.filter((f) => !f.type).map((f) => f.indicatif || ''), /Indicatif MILAN/.test(document.getElementById('message').textContent + (document.getElementById('bulle-message')?.textContent || ''))];
  });

  // F98 : import, puis Actualiser Fiche ; F99 : Partager sur PC → téléchargement
  let pg = await ouvrir();
  verif('Version affichée', await pg.textContent('#version'), 'v1.25');
  await pg.setInputFiles('#choix-fichiers', [await fauxLog('M42')]); await pg.waitForTimeout(3000);
  verif('F98 : import « as M42 » (structure ForeFlight) → 42, pas de « champs non trouvés » MILAN', await etat(pg), [['42'], false]);
  await pg.click('#btn-log'); await pg.waitForSelector('#vis-actualiser:not([hidden])');
  const [tele] = await Promise.all([pg.waitForEvent('download', { timeout: 5000 }).catch(() => null), pg.click('#vis-partager')]);
  verif('F99 : PC : Partager → téléchargement sous son nom', tele && tele.suggestedFilename(), 'log-fictif.pdf');
  await pg.click('#vis-actualiser'); await pg.waitForTimeout(400);
  if (await pg.isVisible('#dlg-confirmer')) await pg.click('#confirmer-oui');
  await pg.waitForTimeout(2500);
  verif('F98 : Actualiser Fiche → 42', await etat(pg), [['42'], false]);
  await pg.context().close();

  pg = await ouvrir();
  await pg.setInputFiles('#choix-fichiers', [await fauxLog('MILAN7L')]); await pg.waitForTimeout(3000);
  verif('Import « as MILAN7L » → 7L', await etat(pg), [['7L'], false]);
  await pg.context().close();

  // F99 : iPad (se présente comme un Mac tactile) → feuille de partage
  pg = await ouvrir({ hasTouch: true, userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15' });
  await pg.evaluate(() => { Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5 }); navigator.canShare = () => true; navigator.share = async (d) => { window.__partage = d.files[0].name; }; });
  await pg.setInputFiles('#choix-fichiers', [await fauxLog('M42')]); await pg.waitForTimeout(3000);
  await pg.click('#btn-log'); await pg.waitForSelector('#vis-partager:not([hidden])');
  const [t2] = await Promise.all([pg.waitForEvent('download', { timeout: 2000 }).catch(() => null), pg.click('#vis-partager')]);
  verif('F99 : iPad : Partager → feuille de partage (pas de téléchargement)', [await pg.evaluate(() => window.__partage), !!t2], ['log-fictif.pdf', false]);
  await pg.context().close();

  // Cache hors ligne : rempli avec « ?v=1.25 », rangé sous l'adresse normale
  const ctx = await nav.newContext();
  pg = await ctx.newPage();
  await pg.goto(BASE); await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  for (let i = 0; i < 80 && !(await pg.evaluate(async () => (await caches.keys()).includes('fiche-suivi-vol-v1.25') && !!(await (await caches.open('fiche-suivi-vol-v1.25')).match('js/analyse.js')))); i++) await pg.waitForTimeout(250);
  const cle = await pg.evaluate(async () => { const c = await caches.open('fiche-suivi-vol-v1.25'); const r = await c.match('js/analyse.js'); return [new URL(r.url).search, (await c.keys()).map((q) => new URL(q.url).pathname + new URL(q.url).search).filter((u) => /analyse/.test(u))]; });
  verif('Cache : analyse.js demandé avec ?v=1.25, rangé sans « ?… »', cle, ['?v=1.25', ['/js/analyse.js']]);
  await ctx.close();

  await nav.close(); srv.close();
  console.log(ko ? `${ko} KO` : 'Tout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
