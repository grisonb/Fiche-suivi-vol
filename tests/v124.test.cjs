// Test ciblé et RAPIDE de la v1.24 : F98 (case MILAN : numéro de coque « as M75 » → « 75 » quand le log n'a pas
// d'indicatif ; priorité main > FDM > « as MILANxx » > « as Mnn »). Tout est FICTIF (logs, terrains, FDM).
// Lancement : outils/nodew.sh tests/v124.test.cjs
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur } = require('./commun.cjs');
const { fabriquerFdm } = require('./fausse-fdm.cjs');

let ko = 0;
const verif = (nom, obtenu, attendu) => { const ok = JSON.stringify(obtenu) === JSON.stringify(attendu); if (!ok) ko++; console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`); };
async function fauxLog(as, ete = '0h50m', nom = 'log-fictif.pdf') {
  const d = await PDFLib.PDFDocument.create();
  const p = d.addPage([612, 792]);
  const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const t = (s, x, y) => p.drawText(s, { x, y, size: 9, font: f });
  t(`PPPP — QQQQ (Mar 11, 2030) in ${as ? `Q400ZZZ as ${as}` : 'Q400ZZZ'} (DH8D - DHC-8-400) IFR`, 18, 758);
  t('ETE', 18, 724); t(ete, 18, 712); t('Distance', 65, 724); t('260NM', 65, 712);
  t('ETD', 246, 724); t('0830Z', 246, 712); t('ETA', 300, 724); t('0930Z', 300, 712);
  return { name: nom, mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) };
}
const fdm = async () => ({ name: 'FDM fictive.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await fabriquerFdm(PDFLib, { numero: '00911/2030', date: '11/03/2030', etapes: [{ dep: 'PPPP', arr: 'QQQQ', pil: 'KLM', obs: 'MILAN 3X', depart: '08:30', arrivee: '09:15' }] })) });

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch();
  const ouvrir = async () => {
    const ctx = await nav.newContext({ viewport: { width: 1080, height: 810 }, serviceWorkers: 'block' });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => { ko++; console.log('KO  erreur JS :', e.message); });
    await pg.goto(BASE); await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
    return pg;
  };
  // importe et répond « oui » aux questions éventuelles (réimport)
  const importer = async (pg, fichiers) => {
    await pg.setInputFiles('#choix-fichiers', fichiers);
    for (let i = 0; i < 6; i++) {
      await pg.waitForTimeout(700);
      if (await pg.isVisible('#dlg-confirmer')) await pg.click('#confirmer-oui');
      else if (await pg.isVisible('#dlg-choix')) await pg.click('#choix-boutons .bouton:not(.bouton-fermer)');
    }
  };
  const indicatif = (pg) => pg.evaluate(async () => {
    const base = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
    const t = await new Promise((ok) => { const q = base.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); });
    base.close(); return t.filter((f) => !f.type).map((f) => f.indicatif || '');
  });

  let pg = await ouvrir();
  verif('Version affichée', await pg.textContent('#version'), 'v1.24');
  await importer(pg, [await fauxLog('MILAN7L')]);
  verif('Import normal « as MILAN7L » → 7L (affiché)', [await indicatif(pg), await pg.evaluate(() => [...document.querySelectorAll('#calque-textes [data-cle="indicatif"]')].map((t) => t.textContent).join(''))], [['7L'], '7L']);
  await pg.context().close();

  pg = await ouvrir();
  await importer(pg, [await fauxLog('M75')]);
  verif('F98 : « as M75 » → 75', await indicatif(pg), ['75']);
  // tapé à la main, puis réimport d'une nouvelle version du log (temps de vol et coque changés) : la valeur tapée reste
  await pg.click('#calque-zones [data-cle="indicatif"]');
  await pg.waitForSelector('#dlg-saisie:not([hidden])');
  await pg.fill('#saisie-valeur', '9Z'); await pg.click('#saisie-valider'); await pg.waitForTimeout(400);
  await importer(pg, [await fauxLog('M80', '1h10m', 'log-fictif-v2.pdf')]);
  const eta = await pg.evaluate(async () => {
    const base = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
    const t = await new Promise((ok) => { const q = base.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); });
    base.close(); return t.filter((f) => !f.type).map((f) => f.tempsVol);
  });
  verif('F98 : réimport (temps de vol changé, coque M80) : valeur tapée gardée', [await indicatif(pg), eta], [['9Z'], ['1.4']]);
  await pg.context().close();

  pg = await ouvrir();
  await importer(pg, [await fdm(), await fauxLog('M75')]);
  verif('F98 : FDM « MILAN 3X » + log « as M75 » → 3X', await indicatif(pg), ['3X']);
  await pg.context().close();

  pg = await ouvrir();
  await importer(pg, [await fauxLog('')]);
  verif('F98 : ni indicatif ni coque → vide', await indicatif(pg), ['']);
  await pg.context().close();

  await nav.close(); srv.close();
  console.log(ko ? `${ko} KO` : 'Tout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
