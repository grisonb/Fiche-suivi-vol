// Test des positions seul (sans toute la suite) : importe le log d'exemple, complète la fiche avec les mêmes
// saisies que app.test.cjs, puis mesure sur le PDF l'écart entre chaque texte et le bord de sa case.
// Lancer : outils/nodew.sh tests/positions.test.cjs   → tests/sorties/mesures-positions.txt
const fs = require('node:fs');
const path = require('node:path');
const { webkit, demarrerServeur, RACINE } = require('./commun.cjs');
const { mesurerPositions } = require('./positions.cjs');

const SORTIES = path.join(RACINE, 'tests', 'sorties');
const LOG = path.join(RACINE, 'donnees-privees', 'navlog-exemple.pdf');
const ATTENDU = JSON.parse(fs.readFileSync(path.join(RACINE, 'donnees-privees', 'attendu.json'), 'utf8'));
fs.mkdirSync(SORTIES, { recursive: true });

let ko = 0;
const vrai = (nom, cond, detail = '') => {
  if (!cond) ko++;
  console.log(`${cond ? 'OK' : 'KO'}  ${nom}${detail ? ` [${detail}]` : ''}`);
};

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch();
  const ctx = await nav.newContext({ viewport: { width: 1080, height: 810 }, serviceWorkers: 'block' });
  await ctx.route('**/*', (r) => (r.request().url().startsWith(BASE) ? r.continue() : r.abort()));
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { ko++; console.log('KO  erreur JavaScript :', e.message); });
  await pg.goto(BASE);
  await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  await pg.setInputFiles('#choix-fichiers', LOG);
  await pg.waitForFunction(() => document.querySelector('#indication').textContent.startsWith('Étape'));
  // Mêmes valeurs finales que app.test.cjs (fictives), écrites directement dans la fiche enregistrée.
  const saisies = {
    etape: '1', jour: 'J.2', miniCode: 'ZZZY', miniKg: '1500', fuelDep: '2380', fuelArr: '1150', altFuel: ATTENDU.altFuel,
    pax: '3', fret: '40+250', slot1: '1050', slot2: '1105', blocDep: '1140', blocArr: '1258',
  };
  await pg.evaluate(async (s) => {
    const st = await import('./js/stockage.js');
    const [f] = await st.toutesLesFiches();
    await st.enregistrerFiche({ ...f, ...s });
  }, saisies);
  const { decentres } = await mesurerPositions(pg, { vrai, echec: () => { ko++; }, fichier: path.join(SORTIES, 'mesures-positions.txt') });
  await nav.close();
  srv.close();
  console.log(`\nCases décentrées : ${decentres.length ? decentres.join(', ') : 'aucune'}`);
  console.log(ko ? `${ko} échec(s)` : 'Test des positions OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
