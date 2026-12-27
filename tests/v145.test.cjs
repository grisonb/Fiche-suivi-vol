// Test ciblé et COURT de la v1.45 : « fuelTOAffiche », « etapeFuelAffiche », « fuelLdgAffiche » gardés dans chaque fiche =
// exactement ce qui est affiché (saisies, effacements, « Valeur LOG », réimport, Actualiser, Supprimer la saisie), anciennes
// fiches complétées seulement après une synchro réussie, synchro entre deux appareils, archive, export. Tout est FICTIF,
// faux NAS seulement. Lancement : outils/nodew.sh tests/v145.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const { webkit, demarrerServeur, FAUX_NAS, FAUX_SYNC, FAUX_ARCHIVES, RACINE } = require('./commun.cjs');
const { fauxLog } = require('./faux-log.cjs');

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
  FAUX_SYNC.remettre(); FAUX_ARCHIVES.remettre();
  let vraiNas = 0;
  const contexte = async (viewport, colorScheme = 'light') => {
    const ctx = await nav.newContext({ viewport, hasTouch: true, serviceWorkers: 'block', acceptDownloads: true, colorScheme });
    await ctx.route('https://grisonb.synology.me/**', (r) => { vraiNas++; r.abort(); });
    const pg = await ctx.newPage(); pg.setDefaultTimeout(8000);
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
  const CARB = ['altFuel', 'altHautFuel', 'conso', 'fuelLdg', 'fuelTO', 'miniKg', 'fuelDep', 'fuelArr'];
  const F = (cle) => (CARB.includes(cle)
    ? { dlg: '#fuel-split-modal', champ: '#fuel-split-total', ok: '#fuel-split-validate-btn', non: '#fuel-split-cancel-btn', log: '#fuel-split-log' }
    : { dlg: '#dlg-saisie', champ: '#saisie-valeur', ok: '#saisie-valider', non: '#saisie-annuler', log: '#saisie-log' });
  const ouvrir = async (pg, cle) => { await pg.$eval(`#calque-zones [data-cle="${cle}"]`, (r) => { r.scrollIntoView({ block: 'center' }); r.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); await pg.waitForSelector(`${F(cle).dlg}:not([hidden])`, { timeout: 5000 }); await pg.waitForTimeout(60); };
  const fermer = (pg, cle) => pg.click(F(cle).non);
  const taper = async (pg, cle, v) => { await ouvrir(pg, cle); await pg.fill(F(cle).champ, v); await pg.click(F(cle).ok); await pg.waitForTimeout(80); };
  const valeurLog = async (pg, cle) => { await ouvrir(pg, cle); await pg.click(`${F(cle).log} button`); await pg.waitForTimeout(80); return pg.isHidden(F(cle).dlg); };

  const AFF = ['fuelTOAffiche', 'etapeFuelAffiche', 'fuelLdgAffiche'];
  const tri = (f) => AFF.map((k) => (f ? f[k] : undefined));
  // Textes affichés à l'écran (null = rien) dans le même ordre
  const affiche = (pg) => pg.evaluate(() => ['fuelTO', 'conso', 'fuelLdg'].map((k) => { const t = document.querySelector(`#calque-textes text[data-cle="${k}"]`)?.textContent || ''; return t === '' ? null : +t; }));
  const cas = async (pg, nom, attendu) => { await attendre(async () => JSON.stringify(tri(await base(pg))) === JSON.stringify(attendu), 2000); verif(`${nom} : champs, puis écran`, [tri(await base(pg)), await affiche(pg)], [attendu, attendu]); };
  const importerMaj = async (pg, log) => { await pg.setInputFiles('#choix-fichiers', log); await pg.waitForSelector('#dlg-choix:not([hidden])'); await pg.click('#dlg-choix [data-v="maj"]'); await pg.waitForTimeout(600); };
  const nas = (dep = 'PPPP') => Object.values(FAUX_SYNC.registre().elements).map((e) => e.donnees).find((d) => d && !d.type && d.dep === dep);

  // ---------- Appareil A, sans NAS : chaque cas ----------
  const A = await contexte({ width: 1080, height: 810 });
  verif('Version affichée', await A.textContent('#version'), `v${/VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(RACINE, 'js/version.js'), 'utf8'))[1]}`);
  await A.setInputFiles('#choix-fichiers', [await fauxLog('log1.pdf', LOG1), await fauxLog('log2.pdf', LOG2)]);
  await attendre(() => base(A, 'QQQQ')); await A.waitForTimeout(500);
  await cas(A, 'Rien tapé', [1924, 1046, 878]);
  await taper(A, 'fuelTO', '5000'); await cas(A, 'Ovale Fuel TO tapé', [5000, 1046, 3954]);
  await taper(A, 'fuelDep', '4700'); await cas(A, 'Ovale puis case verte', [4700, 1046, 3654]);
  await taper(A, 'fuelTO', '4000'); await cas(A, 'Case verte puis ovale', [4000, 1046, 2954]);
  await taper(A, 'fuelDep', ''); await cas(A, 'Case verte effacée', [4000, 1046, 2954]);
  await valeurLog(A, 'fuelTO'); await cas(A, '« Valeur LOG » sur Fuel TO', [1924, 1046, 878]);
  await taper(A, 'fuelDep', '4700'); await cas(A, 'Case verte seule', [4700, 1046, 3654]);
  await taper(A, 'conso', '1100'); await cas(A, 'Étape tapée', [4700, 1100, 3600]);
  await taper(A, 'fuelLdg', '2000'); await cas(A, 'Atterrissage tapé', [4700, 1100, 2000]);
  verif('… champs existants : même sens qu’avant', (({ fuelTO, conso, fuelLdg, fuelDep }) => [fuelTO, conso, fuelLdg, fuelDep])(await base(A)), ['1924', '1100', '2000', '4700']);
  await taper(A, 'fuelLdg', ''); await cas(A, 'Atterrissage effacé → calculé', [4700, 1100, 3600]);
  await taper(A, 'conso', ''); await cas(A, 'Étape effacée → vide (null)', [4700, null, null]);
  await valeurLog(A, 'conso'); await cas(A, '« Valeur LOG » sur l’étape', [4700, 1046, 3654]);
  await A.click('#btn-supprimer'); await A.click('#corbeille-saisie'); await A.click('#confirmer-oui'); await cas(A, 'Supprimer la saisie', [1924, 1046, 878]);
  await taper(A, 'fuelTO', '');  await cas(A, 'Fuel TO effacé → vide (null)', [null, 1046, null]);
  await importerMaj(A, await fauxLog('log1b.pdf', { ...LOG1, total: 2124, att: 978 })); await cas(A, 'Log réimporté', [2024, 1046, 978]);
  await taper(A, 'fuelTO', '5000');
  await A.click('#btn-log'); await A.waitForSelector('#vis-actualiser:not([hidden])', { timeout: 20000 }); await A.click('#vis-actualiser'); await A.click('#confirmer-oui'); await A.waitForSelector('#visionneuse', { state: 'hidden' });
  await cas(A, 'Actualiser Fiche', [2024, 1046, 978]);
  await taper(A, 'fuelDep', '4700');
  verif('Envoi au Carnet identique avec ou sans les 3 champs', await A.evaluate(async (f) => {
    const c = await import('./js/carnet.js'); const d = new Date(0); const { fuelTOAffiche, etapeFuelAffiche, fuelLdgAffiche, ...ancien } = f;
    const x = (y) => JSON.stringify(c.construireVol({ ...y, blocDep: '0801', blocArr: '0902', carnet: { avion: '999', copi: 'DEF' } }, d)); return x(f) === x(ancien) && !/Affiche/.test(x(f));
  }, await base(A)), true);

  // ---------- Fiches d'avant la v1.45 : seulement après une synchro réussie ----------
  const vieillir = (pg) => pg.evaluate(async (AFF) => { const s = await import('./js/stockage.js'); for (const f of await s.toutesLesFiches()) if (!f.type) { for (const k of AFF) delete f[k]; await s.enregistrerFiche(f); } }, AFF);
  const rouvrir = async (pg) => { await pg.reload(); await pg.waitForSelector('body[data-pret="1"]'); };
  await vieillir(A); const vieille = [await base(A), await base(A, 'QQQQ')];
  await rouvrir(A); await A.waitForTimeout(1200);
  verif('Ancienne fiche, pas de NAS : rien calculé, rien changé', JSON.stringify([await base(A), await base(A, 'QQQQ')]) === JSON.stringify(vieille), true);
  await connecter(A);
  await attendre(async () => nas() && nas().fuelTOAffiche && nas('QQQQ').fuelTOAffiche);
  const neuve = [await base(A), await base(A, 'QQQQ')];
  verif('… après la synchro : calculées et envoyées', [neuve.map(tri), tri(nas()), tri(nas('QQQQ'))], [[[4700, 1046, 3654], [1924, 1046, 878]], [4700, 1046, 3654], [1924, 1046, 878]]);
  // slotHisto absent → [] : historique vide ajouté à tout enregistrement depuis la v1.41
  const diffs = neuve.flatMap((n, i) => Object.keys({ ...vieille[i], ...n }).filter((k) => ![...AFF, 'maj'].includes(k) && JSON.stringify(n[k]) !== JSON.stringify(vieille[i][k])).map((k) => `${k} : ${JSON.stringify(vieille[i][k])} → ${JSON.stringify(n[k])}`)).filter((x) => x !== 'slotHisto : undefined → []');
  verif('… aucune autre valeur touchée, aucune question', [diffs, await A.$$eval('.fond-dialogue', (l) => l.filter((x) => !x.hidden).length)], [[], 0]);
  await A.waitForTimeout(2500); const majs = [nas().maj, nas('QQQQ').maj]; await rouvrir(A); await A.waitForTimeout(2500);
  verif('… une seule fois (« maj » n’avance plus)', [nas().maj, nas('QQQQ').maj], majs);

  // ---------- Deuxième appareil ----------
  const B = await contexte({ width: 390, height: 844 });
  await connecter(B); await attendre(async () => (await base(B)) && (await base(B, 'QQQQ'))); await B.waitForTimeout(800);
  await B.evaluate(() => { document.querySelectorAll('.etape-bas')[0].click(); }); await cas(B, 'Synchro : téléphone', [4700, 1046, 3654]);
  // B hors ligne avec une vieille copie ; A modifie ; B revient : la récente gagne
  await vieillir(B); await B.context().setOffline(true); 
  const majB = (await base(B)).maj;
  await taper(A, 'fuelTO', '5000'); await attendre(() => nas().fuelTOAffiche === 5000);
  await B.waitForTimeout(800);
  verif('Hors ligne : vieille copie intacte', [(await base(B)).maj === majB, tri(await base(B))], [true, [undefined, undefined, undefined]]);
  await B.context().setOffline(false); await rouvrir(B);
  await attendre(async () => (await base(B)).fuelTOAffiche === 5000 && (await base(B, 'QQQQ')).fuelTOAffiche === 1924);
  await B.waitForTimeout(1500);
  verif('De retour : la fiche récente gagne partout', [tri(await base(B)), tri(nas()), nas().fuelTO, tri(nas('QQQQ'))], [[5000, 1046, 3954], [5000, 1046, 3954], '5000', [1924, 1046, 878]]);
  // Fiche modifiée par un appareil resté en v1.44 : champs périmés corrigés après la synchro
  { const R = FAUX_SYNC.registre(); const e = Object.values(R.elements).find((x) => x.donnees && x.donnees.dep === 'PPPP'); Object.assign(e, { rev: ++R.rev, maj: Date.now(), donnees: { ...e.donnees, fuelTO: '3000' } }); }
  await rouvrir(B); await attendre(() => nas().fuelTOAffiche === 3000);
  verif('Modifiée par une ancienne version : corrigée', [tri(nas()), tri(await base(B))], [[3000, 1046, 1954], [3000, 1046, 1954]]);
  await rouvrir(A); await attendre(async () => (await base(A)).fuelTOAffiche === 3000); await A.waitForTimeout(500);
  // Seuls ces champs changent ailleurs : pris (et corrigés) sans message
  await A.evaluate(() => { document.querySelectorAll('.etape-bas')[0].click(); const b = document.getElementById('bulle-message'); if (b) b.click(); document.getElementById('message').textContent = ''; });
  { const R = FAUX_SYNC.registre(); const e = Object.values(R.elements).find((x) => x.donnees && x.donnees.dep === 'PPPP'); Object.assign(e, { rev: ++R.rev, maj: Date.now(), donnees: { ...e.donnees, fuelTOAffiche: 1 } }); }
  await A.evaluate(() => window.dispatchEvent(new Event('focus')));
  verif('Seuls ces champs reçus : corrigés, sans message', [await attendre(() => nas().fuelTOAffiche === 3000), await A.evaluate(() => /remplacée/.test(document.getElementById('message').textContent))], [true, false]);

  // ---------- Archive, export, import, reprise ----------
  await menu(A, '#btn-archiver'); await A.waitForFunction(() => /Mission archivée/.test(document.getElementById('toast')?.textContent || ''), null, { timeout: 15000 });
  await menu(A, '#btn-archives'); await A.waitForSelector('.archive-exporter');
  const [dl] = await Promise.all([A.waitForEvent('download'), A.click('.archive-exporter')]);
  const texte = fs.readFileSync(await dl.path(), 'utf8');
  verif('Archive et export', tri(JSON.parse(texte).enregs.find((x) => !x.type && x.dep === 'PPPP')), [3000, 1046, 1954]);
  const C = await contexte({ width: 820, height: 1180 });
  await C.setInputFiles('#choix-fichiers', { name: 'Mission fictive.json', mimeType: 'application/json', buffer: Buffer.from(texte) });
  await C.waitForFunction(() => /Mission ajoutée/.test(document.getElementById('message').textContent), null, { timeout: 15000 });
  await C.waitForFunction(() => { const b = document.getElementById('bulle-message'); return !b || b.hidden || !b.offsetHeight || getComputedStyle(b).visibility === 'hidden' || getComputedStyle(b).opacity === '0'; }, null, { timeout: 15000 });
  await menu(C, '#btn-archives'); await C.waitForSelector('#archives-liste li'); await C.click('.archive-ouvrir');
  await C.waitForSelector('#bandeau-consultation:not([hidden])'); await C.click('#consultation-reprendre');
  if (await C.locator('#dlg-confirmer:not([hidden])').count()) await C.click('#confirmer-oui');
  await attendre(() => base(C)); await cas(C, 'Import puis reprise', [3000, 1046, 1954]);
  verif('Jamais le vrai NAS', vraiNas, 0);
  await nav.close(); srv.close();
  console.log(ko ? `\n${ko} KO` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
