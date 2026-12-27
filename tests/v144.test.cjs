// Test ciblé et COURT de la v1.44 : F141 (atterrissage = Fuel TO affiché − carburant d'étape, atterrissage tapé à la main
// gardé), F142 (« Valeur LOG » dans toutes les cases du log, « Valeur FDM »), import normal, réimport, PDF et synchro
// simulée. Tout est FICTIF, faux NAS seulement. Captures v144-*.
// Lancement : outils/nodew.sh tests/v144.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, FAUX_NAS, FAUX_SYNC, RACINE } = require('./commun.cjs');
const { fauxLog } = require('./faux-log.cjs');
const { fabriquerFdm } = require('./fausse-fdm.cjs');

const SORTIES = path.join(RACINE, 'tests', 'sorties');
fs.mkdirSync(SORTIES, { recursive: true });
let ko = 0;
const verif = (nom, obtenu, attendu) => {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (!ok) ko++;
  console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`);
};
// Fuel TO 1924 (2024 − 100 de roulage), étape 1046, atterrissage 878 ; deux dégagements
const LOG1 = { format: 'fr', dep: 'PPPP', arr: 'QQQQ', etd: '0800', etaZ: '0901', fl: 250, nm: 327, ete: '1h01m', etape: 1046, deg: 370, min: 1975, total: 2024, att: 878, alts: [{ code: 'RRRR', dist: 41, used: 205 }, { code: 'SSSS', dist: 77, used: 370 }] };
const LOG2 = { ...LOG1, dep: 'QQQQ', arr: 'PPPP', etd: '1100', etaZ: '1201' };
const attendre = async (fn, ms = 15000) => { const fin = Date.now() + ms; while (Date.now() < fin) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch();
  FAUX_SYNC.remettre();
  let vraiNas = 0;
  const contexte = async (viewport, colorScheme = 'light') => {
    const ctx = await nav.newContext({ viewport, hasTouch: true, serviceWorkers: 'block', acceptDownloads: true, colorScheme });
    await ctx.route('https://grisonb.synology.me/**', (r) => { vraiNas++; r.abort(); });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => { ko++; console.log('KO  erreur JS :', e.message); });
    await pg.goto(BASE); await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
    return pg;
  };
  const menu = async (pg, id) => { if (await pg.isHidden('#menu')) await pg.click('#btn-menu'); await pg.click(id); };
  const connecter = async (pg) => {
    await menu(pg, '#btn-reglages'); await pg.fill('#reglage-cle', FAUX_NAS.cle); await pg.click('#reglages-tester');
    await pg.waitForFunction(() => !document.getElementById('reglages-connecte').hidden, null, { timeout: 20000 }); await pg.click('#reglages-fermer');
  };
  const base = (pg, dep = 'PPPP') => pg.evaluate(async (dep) => { const s = await import('./js/stockage.js'); return (await s.toutesLesFiches()).find((f) => !f.type && f.dep === dep); }, dep);
  const ovales = (pg) => pg.evaluate(() => ['fuelTO', 'fuelLdg'].map((k) => document.querySelector(`#calque-textes text[data-cle="${k}"]`)?.textContent || ''));
  const styles = (pg) => pg.$$eval('#calque-textes text[data-cle="fuelTO"], #calque-textes text[data-cle="fuelLdg"]', (l) => l.map((t) => [t.getAttribute('font-family'), t.getAttribute('fill'), t.getAttribute('font-size')]));
  const CARB = ['altFuel', 'altHautFuel', 'conso', 'fuelLdg', 'fuelTO', 'miniKg', 'fuelDep', 'fuelArr'];
  const F = (cle) => (CARB.includes(cle)
    ? { dlg: '#fuel-split-modal', champ: '#fuel-split-total', ok: '#fuel-split-validate-btn', non: '#fuel-split-cancel-btn', log: '#fuel-split-log' }
    : { dlg: '#dlg-saisie', champ: '#saisie-valeur', ok: '#saisie-valider', non: '#saisie-annuler', log: '#saisie-log' });
  const ouvrir = async (pg, cle) => { await pg.$eval(`#calque-zones [data-cle="${cle}"]`, (r) => { r.scrollIntoView({ block: 'center' }); r.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); await pg.waitForSelector(`${F(cle).dlg}:not([hidden])`, { timeout: 5000 }); await pg.waitForTimeout(60); };
  const fermer = (pg, cle) => pg.click(F(cle).non);
  const taper = async (pg, cle, v) => { await ouvrir(pg, cle); await pg.fill(F(cle).champ, v); await pg.click(F(cle).ok); await pg.waitForTimeout(80); };
  // [bouton visible, libellé, touchable, ligne visible]
  const etat = (pg, boite) => pg.evaluate((s) => { const p = document.querySelector(s), b = p.querySelector('button'), t = p.querySelector('.rappel-texte'); return [!!b.offsetHeight, b.textContent, !b.disabled, t.offsetHeight ? t.textContent : '']; }, boite);
  const valeurLog = async (pg, cle) => { await ouvrir(pg, cle); await pg.click(`${F(cle).log} button`); await pg.waitForTimeout(80); return pg.isHidden(F(cle).dlg); };

  const A = await contexte({ width: 1080, height: 810 });
  verif('Version affichée', await A.textContent('#version'), `v${/VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(RACINE, 'js/version.js'), 'utf8'))[1]}`);
  await connecter(A);
  await A.setInputFiles('#choix-fichiers', [await fauxLog('log1.pdf', LOG1), await fauxLog('log2.pdf', LOG2)]);
  await attendre(() => base(A, 'QQQQ')); await A.waitForTimeout(500);

  // ---------- F141 ----------
  verif('F141 : import normal : valeurs du log', await ovales(A), ['1924', '878']);
  const style = await styles(A);
  await taper(A, 'fuelTO', '5000');
  verif('F141 : Fuel TO 5000 à la main → 3954', await ovales(A), ['5000', '3954']);
  verif('F141 : … même police, couleur et taille', await styles(A), style);
  await A.screenshot({ path: path.join(SORTIES, 'v144-ovales-5000.png') });
  await ouvrir(A, 'fuelLdg');
  verif('F141 : fenêtre de l’atterrissage : 3954 affiché, log 878', [await A.inputValue('#fuel-split-total'), await etat(A, '#fuel-split-log')], ['3954', [true, 'Valeur LOG', true, 'Valeur du log : 878']]);
  await A.click('#fuel-split-validate-btn');
  await taper(A, 'conso', '1000');
  verif('F141 : validé sans changer : reste automatique ; étape 1000 → 4000', await ovales(A), ['5000', '4000']);
  await valeurLog(A, 'conso');
  verif('F141 : fermée + étape remise au log → 3954', await ovales(A), ['5000', '3954']);
  verif('F141 : Valeur LOG sur Fuel TO → valeurs du log', [await valeurLog(A, 'fuelTO'), await ovales(A)], [true, ['1924', '878']]);
  await taper(A, 'conso', '1100');
  verif('F141 : étape seule modifiée (1100) → 824', await ovales(A), ['1924', '824']);
  await valeurLog(A, 'conso');
  // case verte (F126)
  await taper(A, 'fuelDep', '4700');
  verif('F126 : case verte 4700 → 4700 / 3654', await ovales(A), ['4700', '3654']);
  await taper(A, 'fuelTO', '5000');
  verif('F141 : Fuel TO tapé après la case verte → 5000 / 3954', await ovales(A), ['5000', '3954']);
  await valeurLog(A, 'fuelTO');
  verif('F141 : Valeur LOG alors que la case verte est tapée → 1924 / 878', await ovales(A), ['1924', '878']);
  await taper(A, 'fuelDep', '4600');
  verif('F126 : case verte retapée → 4600 / 3554 ; Fuel TO gardé dans la fiche = log', [await ovales(A), (await base(A)).fuelTO], [['4600', '3554'], '1924']);
  // atterrissage tapé à la main
  await taper(A, 'fuelLdg', '2000');
  await taper(A, 'fuelTO', '5000'); await taper(A, 'conso', '1100');
  verif('F141 : atterrissage tapé (2000) jamais écrasé (Fuel TO, étape)', await ovales(A), ['5000', '2000']);
  await taper(A, 'fuelDep', '4500');
  verif('F141 : … ni par la case verte', await ovales(A), ['4500', '2000']);
  await A.setInputFiles('#choix-fichiers', await fauxLog('log1b.pdf', { ...LOG1, total: 2124, att: 978 }));
  await A.waitForSelector('#dlg-choix:not([hidden])'); await A.click('#dlg-choix [data-v="maj"]'); await A.waitForTimeout(700);
  verif('F141 : … ni par un log réimporté', [await ovales(A), (await base(A)).valeursLog.fuelLdg], [['4500', '2000'], '978']);
  verif('F141 : Valeur LOG sur l’atterrissage → 978', [await valeurLog(A, 'fuelLdg'), await ovales(A)], [true, ['4500', '978']]);
  await taper(A, 'fuelDep', '4600');
  verif('F141 : … puis le calcul reprend au prochain changement (4600 − 1046)', await ovales(A), ['4600', '3554']);
  await taper(A, 'fuelDep', '');
  verif('F126 : case verte vidée → log', await ovales(A), ['2024', '978']);

  // « Actualiser Fiche » : Fuel TO tapé → log ; atterrissage : du log s'il n'est pas tapé, gardé s'il est tapé
  const actualiser = async () => { await A.waitForTimeout(300); await A.click('#btn-log'); await A.waitForSelector('#vis-actualiser:not([hidden])', { timeout: 20000 }); await A.click('#vis-actualiser'); await A.click('#confirmer-oui'); await A.waitForSelector('#visionneuse', { state: 'hidden' }); await A.waitForTimeout(400); return ovales(A); };
  await taper(A, 'fuelTO', '5000');
  const act1 = await actualiser();
  await taper(A, 'fuelLdg', '2000');
  const act2 = await actualiser();
  await valeurLog(A, 'fuelLdg');
  verif('F141 : « Actualiser Fiche » : log remis ; atterrissage tapé gardé', [act1, act2, await ovales(A)], [['2024', '978'], ['2024', '2000'], ['2024', '978']]);
  await A.setInputFiles('#choix-fichiers', await fauxLog('log1c.pdf', { ...LOG1, total: 2224, att: 1078 }));
  await A.waitForSelector('#dlg-choix:not([hidden])'); await A.click('#dlg-choix [data-v="maj"]'); await A.waitForTimeout(700);
  verif('F141 : log réimporté, rien de tapé → nouveau log', await ovales(A), ['2124', '1078']);

  // ---------- F142 : toutes les cases du log ----------
  const AUTRE = { date: '12/03/2030', dep: 'SSSS', arr: 'SSSS', indicatif: '9Z', altCode: 'PPPP', altDist: '99', altFuel: '999', altHautCode: 'PPPP', altHautDist: '98', altHautFuel: '998', fl: '100', nm: '111', tempsVol: '2.5', etd: '0930', eta: '1111', conso: '700', fuelLdg: '1234', fuelTO: '3000', miniKg: '1500', miniCode: 'SSSS' };
  const cases = await A.evaluate(async () => (await import('./js/fiche.js')).CHAMPS_VALEUR_LOG);
  verif('F142 : cases du log = cases contrôlées', cases.slice().sort(), Object.keys(AUTRE).sort());
  const ref = await base(A);
  const courante = () => A.evaluate(async (id) => { const s = await import('./js/stockage.js'); return (await s.toutesLesFiches()).find((f) => f.id === id); }, ref.id);
  const bilan = { grise: [], actif: [], remis: [] };
  for (const cle of cases) {
    await ouvrir(A, cle);
    let e = await etat(A, F(cle).log); if (e[0] && e[1] === 'Valeur LOG' && !e[2] && !e[3]) bilan.grise.push(cle); else console.log('   ', cle, e);
    if (cle === 'fl') await A.screenshot({ path: path.join(SORTIES, 'v144-grise.png') });
    await fermer(A, cle);
    await taper(A, cle, AUTRE[cle]);
    await ouvrir(A, cle);
    e = await etat(A, F(cle).log); if (e[0] && e[2] && /^Valeur du log : ./.test(e[3])) bilan.actif.push(cle); else console.log('   ', cle, e);
    if (cle === 'etd') await A.screenshot({ path: path.join(SORTIES, 'v144-actif.png') });
    if (cle === 'conso') await A.screenshot({ path: path.join(SORTIES, 'v144-carburant.png') });
    await A.click(`${F(cle).log} button`); await A.waitForTimeout(120);
    const f = await courante();
    const diff = Object.keys({ ...ref, ...f }).filter((k) => !['maj', 'fuelLdgMode', 'indicatifSource'].includes(k) && JSON.stringify(f[k] || '') !== JSON.stringify(ref[k] || '') && !(k === 'altManuel' && !Object.keys(f[k] || {}).length));
    if (await A.isHidden(F(cle).dlg) && !diff.length) bilan.remis.push(cle); else console.log('   ', cle, diff.map((k) => [k, ref[k], f[k]]));
  }
  verif('F142 : bouton présent et grisé, case non modifiée', bilan.grise.length, 20);
  verif('F142 : actif après modification, avec « Valeur du log : … »', bilan.actif.length, 20);
  verif('F142 : remet la valeur, ferme, le reste de la fiche redevient identique', bilan.remis.length, 20);
  const sansBouton = [];
  for (const cle of ['pax', 'fret', 'slot1', 'blocDep', 'blocArr', 'fuelDep', 'fuelArr', 'fdm', 'etape']) { await ouvrir(A, cle); if (await A.isHidden(F(cle).log) && await A.isHidden('#saisie-fdm')) sansBouton.push(cle); await fermer(A, cle); }
  verif('F142 : pas de bouton sur les cases sans log (sans FDM)', sansBouton.length, 9);
  // recalculs liés : ETA (F69) et alerte (F128)
  await taper(A, 'etd', '1030');
  const cercles = () => A.$$eval('#calque-manquants .chevauchement', (l) => l.map((r) => r.dataset.cle));
  const avant = [(await courante()).eta, await cercles()];
  await valeurLog(A, 'etd');
  verif('F142 : ETD : conflit puis Valeur LOG → ETA recalculée, alerte retirée', [avant, (await courante()).eta, await cercles()], [['1148', ['eta']], ref.eta, []]);
  // fiche d'avant la v1.44 : mini décollage relu dans le PDF
  await A.evaluate(async (id) => { const s = await import('./js/stockage.js'); const f = (await s.toutesLesFiches()).find((x) => x.id === id); delete f.valeursLog.miniKg; delete f.valeursLog.miniCode; f.miniKg = '1500'; f.miniKgAuto = false; await s.enregistrerFiche(f); }, ref.id);
  await A.reload(); await A.waitForSelector('body[data-pret="1"]'); await A.waitForTimeout(400);
  await A.evaluate(() => { const b = [...document.querySelectorAll('.etape-bas')][0]; b.click(); }); await A.waitForTimeout(200);
  await ouvrir(A, 'miniKg'); await attendre(async () => (await etat(A, '#fuel-split-log'))[2], 5000);
  verif('F142 : ancienne fiche : mini décollage relu dans le log', await etat(A, '#fuel-split-log'), [true, 'Valeur LOG', true, 'Valeur du log : 1975']);
  await A.click('#fuel-split-log button'); await A.waitForTimeout(100);

  // ---------- Valeur FDM ----------
  await A.setInputFiles('#choix-fichiers', { name: 'fdm.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await fabriquerFdm(PDFLib, { numero: '00912/2030', date: '11/03/2030', etapes: [
    { dep: 'PPPP', arr: 'QQQQ', depart: '08:00', arrivee: '09:00', pil: 'DEF', equipage: ['ABC', 'DEF', 'GHI', ''], obs: 'MILAN 4K' }, { dep: 'QQQQ', arr: 'PPPP', depart: '11:00', arrivee: '12:00', pil: 'DEF', equipage: ['ABC', 'DEF', 'GHI', ''] }] })) });
  await attendre(async () => (await courante()).fdm); await A.waitForTimeout(400);
  await A.evaluate(() => { document.querySelectorAll('.etape-bas')[0].click(); }); await A.waitForTimeout(200);
  const fdmRef = await courante(); const r = [];
  for (const [cle, v] of [['fdm', '0012030'], ['etape', '7'], ['indicatif', '9Z']]) {
    await ouvrir(A, cle); const g = await etat(A, '#saisie-fdm'); await fermer(A, cle);
    await taper(A, cle, v); await ouvrir(A, cle); const a = await etat(A, '#saisie-fdm');
    if (cle === 'indicatif') await A.screenshot({ path: path.join(SORTIES, 'v144-milan.png') });
    await A.click('#saisie-fdm button'); await A.waitForTimeout(120);
    const f = await courante(); r.push([cle, g[0] && !g[2], a[1], a[2], a[3], f[cle] === fdmRef[cle]]);
  }
  verif('F142 : Valeur FDM (n° de FDM, étape, MILAN)', r, [['fdm', true, 'Valeur FDM', true, 'Valeur de la FDM : 912/2030', true], ['etape', true, 'Valeur FDM', true, 'Valeur de la FDM : 1', true], ['indicatif', true, 'Valeur FDM', true, 'Valeur de la FDM : 4K', true]]);
  const f2 = await courante();
  verif('F142 : … de nouveau « venues de la FDM »', [f2.fdmManuel, f2.etapeSource, f2.indicatifSource, f2.equipage], [false, 'fdm', 'fdm', 'ABC/DEF/GHI']);

  // ---------- PDF, synchro ----------
  await taper(A, 'fuelTO', '5000');
  await menu(A, '#btn-pdf'); await A.waitForSelector('#dlg-pdf:not([hidden])', { timeout: 20000 });
  const [dl] = await Promise.all([A.waitForEvent('download'), A.click('#pdf-telecharger')]);
  const b64 = fs.readFileSync(await dl.path()).toString('base64');
  const textes = await A.evaluate(async (b) => { const pj = await import('./vendor/pdf.min.mjs'); pj.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.mjs'; const d = await pj.getDocument({ data: Uint8Array.from(atob(b), (c) => c.charCodeAt(0)) }).promise; return (await (await d.getPage(1)).getTextContent()).items.map((i) => i.str); }, b64);
  verif('PDF imprimé : 5000 et 3954', [textes.includes('5000'), textes.includes('3954')], [true, true]);
  await attendre(() => Object.values(FAUX_SYNC.registre().elements).some((e) => e.donnees && e.donnees.fuelTO === '5000'));
  const B = await contexte({ width: 390, height: 844 }, 'dark');
  await connecter(B);
  await attendre(async () => (await base(B)) && (await base(B, 'QQQQ')));
  await B.waitForTimeout(800); await B.evaluate(() => { document.querySelectorAll('.etape-bas')[0].click(); }); await B.waitForTimeout(300);
  verif('Synchro (faux NAS) : téléphone', await ovales(B), ['5000', '3954']);
  await ouvrir(B, 'fuelTO'); await B.screenshot({ path: path.join(SORTIES, 'v144-telephone.png') }); await fermer(B, 'fuelTO');
  verif('Jamais le vrai NAS', vraiNas, 0);
  await nav.close(); srv.close();
  console.log(ko ? `\n${ko} KO` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
