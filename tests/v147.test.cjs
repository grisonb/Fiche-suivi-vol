// Test ciblé et COURT de la v1.47 : F144 Refuelling (ovale du bas à droite), F145 Configuration, F146 PSC (volet Carnet de vol),
// champs « config », « psc », « refuelling » (Weight & Balance) : synchro, archive, export / import, anciennes fiches complétées
// seulement après une synchro. Faux NAS, trigrammes et valeurs INVENTÉS.
// + « avion » (numéro affiché dans le volet : tapé le même jour, sinon en-tête du log, sinon 75 ; jamais l'indicatif), recopie du même jour sans écraser une saisie à la main.
// Lancement : outils/nodew.sh tests/v147.test.cjs [ovale,carnet,avion,champs] (parties indépendantes, à lancer en parallèle)
const fs = require('node:fs');
const path = require('node:path');
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, rendrePdf, decouperPng, RACINE, FAUX_NAS, FAUX_SYNC, FAUX_ARCHIVES } = require('./commun.cjs');
const { fauxLog } = require('./faux-log.cjs');
const { fabriquerFdm } = require('./fausse-fdm.cjs');

let ko = 0;
const verif = (nom, obtenu, attendu) => {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (!ok) ko++;
  console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`);
};
const SORTIES = path.join(RACINE, 'tests', 'sorties');
const L = { format: 'fr', fl: 250, nm: 327, ete: '1h01m', etape: 1046, deg: 370, min: 1975, total: 2024, att: 878, alts: [{ code: 'RRRR', dist: 41, used: 205 }] };
const ET = [['PPPP', 'QQQQ', '0800'], ['QQQQ', 'RRRR', '1000'], ['RRRR', 'PPPP', '1200']];
const EQUIPAGES = [['ABC', 'DEF', 'GHI', 'JKL'], ['ABC', '', 'GHI', ''], ['ABC', 'DEF', '', '']];
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const attendre = async (fn, ms = 15000) => { const fin = Date.now() + ms; while (Date.now() < fin) { try { if (await fn()) return true; } catch (_) { /* encore */ } await pause(120); } return false; };

(async () => {
  fs.mkdirSync(SORTIES, { recursive: true });
  const srv = await demarrerServeur(); const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch(); let vraiNas = 0;
  const logs = await Promise.all(ET.map(([dep, arr, etd], i) => fauxLog(`l${i}.pdf`, { ...L, dep, arr, etd, etaZ: '1501', entete: 'MILAN78 as MILAN7D' })));
  const fdm = async (nom, equipages, numero = '00912/2030') => ({ name: nom, mimeType: 'application/pdf', buffer: Buffer.from(await fabriquerFdm(PDFLib, { numero, date: '11/03/2030', etapes: ET.map(([dep, arr], i) => ({ dep, arr, depart: '08:00', arrivee: '09:00', pil: equipages[i][1], equipage: equipages[i] })) })) });
  const ouvrir = async (pg) => { await pg.goto(BASE); await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 }); };
  const appareil = async (viewport = { width: 1080, height: 810 }) => {
    const c = await nav.newContext({ viewport, serviceWorkers: 'block', acceptDownloads: true });
    await c.route('https://grisonb.synology.me/**', (r) => { vraiNas++; r.abort(); });
    const pg = await c.newPage(); pg.setDefaultTimeout(10000);
    pg.on('pageerror', (e) => { ko++; console.log('KO  erreur JS :', e.message); });
    await ouvrir(pg); return pg;
  };
  const menu = async (pg, id) => { if (await pg.isHidden('#menu')) await pg.click('#btn-menu'); await pg.click(id); };
  const connecter = async (pg) => { await menu(pg, '#btn-reglages'); await pg.fill('#reglage-cle', FAUX_NAS.cle); await pg.click('#reglages-tester'); await pg.waitForFunction(() => !document.getElementById('reglages-connecte').hidden); await pg.click('#reglages-fermer'); };
  const lire = (pg) => pg.evaluate(async () => (await (await import('./js/stockage.js')).toutesLesFiches()).filter((f) => !f.type).sort((a, b) => a.etd.localeCompare(b.etd)));
  const trois = (l) => l.map((f) => [f.config, f.psc, f.refuelling]);
  const importer = async (pg, f, n = 3) => { await pg.setInputFiles('#choix-fichiers', f); await attendre(async () => (await lire(pg)).length === n && !/^Lecture/.test(await pg.textContent('#bulle-message'))); await pause(500); };
  const aller = async (pg, i) => { while (await pg.isEnabled('#btn-prec')) await pg.click('#btn-prec'); for (let k = 0; k < i; k++) await pg.click('#btn-suiv'); };
  const ovale = (pg) => pg.evaluate(() => { const e = document.querySelector('#calque-formes [data-cle="refuelling"]'), t = document.querySelector('#calque-textes [data-cle="refuelling"]'); return e && t ? [e.getAttribute('stroke'), +e.getAttribute('stroke-width') > 2.5, t.textContent, t.getAttribute('font-weight')] : null; });
  const saisirTO = async (pg, fn) => { await pg.click('#calque-zones [data-cle="fuelTO"]'); await fn(); await pg.click('#fuel-split-validate-btn'); await pause(200); };
  const pdf = async (pg, nom) => {
    await menu(pg, '#btn-pdf'); await pg.waitForSelector('#dlg-pdf:not([hidden])', { timeout: 20000 });
    const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('#pdf-telecharger')]);
    const p = path.join(SORTIES, `${nom}.pdf`); await dl.saveAs(p);
    const octets = fs.readFileSync(p); await rendrePdf(nav, BASE, octets, path.join(SORTIES, `${nom}.png`), 1, 3);
    return pg.evaluate(async (b) => { const pj = await import('./vendor/pdf.min.mjs'); pj.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.mjs'; const d = await pj.getDocument({ data: Uint8Array.from(atob(b), (c) => c.charCodeAt(0)) }).promise; const r = []; for (let i = 1; i <= d.numPages; i++) r.push(...(await (await d.getPage(i)).getTextContent()).items.map((x) => x.str).filter((s) => s.trim())); return r; }, octets.toString('base64'));
  };
  const CARBURANTS = ['fuelTO', 'conso', 'fuelLdg', 'fuelDep', 'fuelTOAffiche', 'etapeFuelAffiche', 'fuelLdgAffiche', 'fuelTOForce', 'fuelLdgMode'];
  const carburants = (f) => CARBURANTS.map((k) => f[k] ?? null);
  // PSC tapé touche par touche : ce que montre la case après chaque touche
  const taper = async (pg, touches) => { const r = []; for (const t of touches) { await pg.keyboard.press(t); r.push(await pg.inputValue('#carnet-psc')); } return r; };
  const vider = async (pg) => { await pg.fill('#carnet-psc', ''); await pg.focus('#carnet-psc'); };

  const PARTIES = {
    async ovale() { // F144
      const A = await appareil(); await importer(A, logs);
      verif('Import normal : 3 étapes, valeurs par défaut', trois(await lire(A)), [['Pax', '', false], ['Pax', '', false], ['Pax', '', false]]);
      await aller(A, 0);
      const avant = carburants((await lire(A))[0]), textesAvant = await pdf(A, 'v147-sans');
      await A.click('#calque-zones [data-cle="fuelLdg"]'); verif('Case absente de l’autre ovale', await A.isVisible('#fuel-split-refuelling'), false); await A.click('#fuel-split-cancel-btn');
      await A.click('#calque-zones [data-cle="fuelTO"]'); await A.check('#fuel-refuelling'); await A.screenshot({ path: path.join(SORTIES, 'v147-fenetre.png') }); await A.click('#fuel-split-cancel-btn');
      verif('Coché puis Annuler : rien', [await ovale(A), (await lire(A))[0].refuelling], [null, false]);
      await saisirTO(A, () => A.check('#fuel-refuelling'));
      verif('Coché : ovale bleu clair épais + texte', await ovale(A), ['#1e9be0', true, 'REFUELLING', '700']);
      verif('Carburants inchangés', carburants((await lire(A))[0]), avant);
      verif('Cette étape seulement', (await lire(A)).map((f) => f.refuelling), [true, false, false]);
      const place = await A.evaluate(() => { const t = document.querySelector('#calque-textes [data-cle="refuelling"]').getBBox(), y = +document.querySelector('#calque-textes [data-cle="refuelling"]').getAttribute('y'); return { centre: Math.round(t.x + t.width / 2), base: y }; });
      verif('Texte centré, entre l’ovale (607,4) et la ligne du bas (616,7)', [place.centre, place.base < 616.6 && place.base - 7.1 > 607.4], [723, true]);
      await A.locator('#scene').screenshot({ path: path.join(SORTIES, 'v147-ecran.png') });
      const textes = await pdf(A, 'v147-avec');
      verif('PDF : « REFUELLING » une fois, rien d’autre ne change', [textes.filter((t) => t === 'REFUELLING').length, JSON.stringify(textes.filter((t) => t !== 'REFUELLING')) === JSON.stringify(textesAvant)], [1, true]);
      await decouperPng(nav, path.join(SORTIES, 'v147-avec.png'), path.join(SORTIES, 'v147-pdf-ovale.png'), 0.36, 0.36, 0.14, 0.24);
      await saisirTO(A, () => A.fill('#fuel-split-total', '2200'));
      verif('Valeur changée, case gardée : calcul habituel (2200 − 1046)', [await ovale(A) !== null, (await lire(A))[0].fuelLdgAffiche], [true, 1154]);
      await A.click('#btn-supprimer'); await A.click('#corbeille-saisie'); await A.click('#confirmer-oui'); await pause(300);
      verif('« Supprimer la saisie » décoche', [await ovale(A), (await lire(A))[0].refuelling], [null, false]);
      await saisirTO(A, () => A.check('#fuel-refuelling')); await saisirTO(A, () => A.uncheck('#fuel-refuelling'));
      verif('Décoché : ovale d’origine', [await ovale(A), (await lire(A))[0].refuelling], [null, false]);
    },
    async carnet() { // F145, F146
      const T = await appareil({ width: 390, height: 780 }); await importer(T, logs); await T.click('#btn-menu'); await T.click('#btn-carnet'); await T.waitForSelector('#dlg-carnet:not([hidden])');
      verif('Téléphone : rien ne dépasse de la fenêtre', await T.evaluate(() => { const d = document.querySelector('.dialogue.carnet'), r = d.getBoundingClientRect(); return ['carnet-config', 'carnet-psc'].every((id) => document.getElementById(id).getBoundingClientRect().right <= r.right) && d.scrollWidth <= d.clientWidth; }), true);
      verif('Téléphone : case PSC de 126 aussi', await T.evaluate(() => document.getElementById('carnet-psc').offsetWidth), 126);
      await T.screenshot({ path: path.join(SORTIES, 'v147-telephone.png') }); await T.context().close();
      const A = await appareil(); await importer(A, [...logs, await fdm('fdm.pdf', EQUIPAGES)]); await aller(A, 0);
      verif('PSC pré-rempli avec les PNC de la FDM (copilote absent : pas décalé)', (await lire(A)).map((f) => f.psc), ['GHI / JKL', 'GHI', '']);
      const carnetOuvert = async (i) => { await aller(A, i); await menu(A, '#btn-carnet'); await A.waitForSelector('#dlg-carnet:not([hidden])'); await pause(200); };
      const vol = () => A.evaluate(async () => { const c = await import('./js/carnet.js'); const f = (await (await import('./js/stockage.js')).toutesLesFiches()).find((x) => x.dep === 'PPPP' && !x.type); return c.construireVol({ ...f, blocDep: '0800', blocArr: '0900' }, new Date(0)).vol; });
      const options = () => A.evaluate(() => [...document.getElementById('carnet-config').options].map((o) => o.value));
      await carnetOuvert(0);
      const TOUT = ['Pax', 'Pax + Tank', 'Fret', 'Combi', 'Combi + Tank', 'ECA', 'ABE'];
      verif('Configuration : liste et défaut', [await options(), await A.inputValue('#carnet-config')], [TOUT, 'Pax']);
      verif('iPad : Configuration à côté de l’avion, PSC à côté du copi', await A.evaluate(() => { const y = (i) => { const r = document.getElementById(i).getBoundingClientRect(); return r.y + r.height / 2; }; return Math.abs(y('carnet-config') - y('carnet-avion')) < 4 && Math.abs(y('carnet-psc') - y('carnet-copi')) < 4; }), true);
      await A.fill('#carnet-avion', '75'); await pause(200); const vol1 = await vol();
      await A.selectOption('#carnet-config', 'Combi + Tank'); await A.evaluate(() => { document.getElementById('bulle-message').hidden = true; }); await A.screenshot({ path: path.join(SORTIES, 'v147-volet.png') }); await A.selectOption('#carnet-config', 'ECA'); await pause(300);
      verif('ECA recopié sur les étapes suivantes', (await lire(A)).map((f) => f.config), ['ECA', 'ECA', 'ECA']);
      verif('Vol envoyé au Carnet identique', await vol(), vol1);
      await A.fill('#carnet-avion', '74'); await pause(300);
      verif('M74 : liste réduite, retour à Pax', [await options(), await A.inputValue('#carnet-config')], [['Pax', 'Fret', 'Combi', 'Combi + Tank', 'ABE'], 'Pax']);
      verif('… message, étapes suivantes aussi', [await A.textContent('#bulle-message'), await A.evaluate(() => { const b = document.getElementById('bulle-message'), r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), (await lire(A)).map((f) => f.config)], ['« ECA » n’existe pas sur M74 : configuration remise à « Pax ».', true, ['Pax', 'Pax', 'Pax']]);
      await A.screenshot({ path: path.join(SORTIES, 'v147-m74.png') });
      await A.fill('#carnet-avion', '073'); verif('M73 : même liste', (await options()).includes('ECA') || (await options()).includes('Pax + Tank'), false);
      await A.fill('#carnet-avion', '75');
      // PSC
      await vider(A); verif('« ABCDEF »', await taper(A, 'abcdef'), ['A', 'AB', 'ABC', 'ABC / D', 'ABC / DE', 'ABC / DEF']);
      verif('Effacement', await taper(A, Array(6).fill('Backspace')), ['ABC / DE', 'ABC / D', 'ABC', 'AB', 'A', '']);
      verif('« ABC DEF »', await taper(A, ['A', 'B', 'C', 'Space', 'D', 'E', 'F']), ['A', 'AB', 'ABC', 'ABC / ', 'ABC / D', 'ABC / DE', 'ABC / DEF']);
      verif('Chiffre, 7e lettre, espace refusés', await taper(A, ['1', 'G', 'Space', 'H']), Array(4).fill('ABC / DEF'));
      for (let i = 0; i < 7; i++) await A.keyboard.press('ArrowLeft'); verif('7e lettre au milieu : refusée, rien ne bouge', await taper(A, ['Z']), ['ABC / DEF']);
      await A.fill('#carnet-psc', 'ABC DEF GHI'); verif('3 trigrammes collés : 2 gardés', await A.inputValue('#carnet-psc'), 'ABC / DEF');
      const large = () => { const i = document.getElementById('carnet-psc'), avant = i.value; i.value = 'MMM / OOO'; const r = [i.scrollWidth <= i.clientWidth, i.offsetWidth]; i.value = avant; return r; };
      verif('Case : 2 trigrammes entiers, 126 de large', await A.evaluate(large), [true, 126]);
      await pause(300); verif('Recopié sur les étapes suivantes', (await lire(A)).map((f) => f.psc), Array(3).fill('ABC / DEF'));
      await vider(A); await taper(A, ['A', 'B', 'C', 'Space']); verif('Espace puis effacement : le séparateur part d’un coup', await taper(A, ['Backspace']), ['ABC']);
      await taper(A, ['Space']); await A.focus('#carnet-mission'); await pause(200); verif('« ABC » seul : pas de « / » gardé', [await A.inputValue('#carnet-psc'), (await lire(A))[0].psc], ['ABC', 'ABC']);
      await A.fill('#carnet-psc', 'ABC DEF'); await pause(200); verif('Collé d’un coup', await A.inputValue('#carnet-psc'), 'ABC / DEF');
      // Téléphone Android : la touche arrive en « composition » (la case entière est remplacée, sans touche espace séparée)
      verif('Clavier Android (texte composé)', await A.evaluate(() => { const i = document.getElementById('carnet-psc'); i.focus(); const r = []; for (const v of ['', 'xyz', 'XYZ ', 'XYZ / abc', 'XYZ / AB', 'XYZ / A', 'XYZ / ']) { i.value = v; i.setSelectionRange(v.length, v.length); i.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertCompositionText' })); r.push(i.value); } return r; }), ['', 'XYZ', 'XYZ / ', 'XYZ / ABC', 'XYZ / AB', 'XYZ / A', 'XYZ']);
      await A.fill('#carnet-psc', 'MNO'); await pause(300);
      verif('Envoi au Carnet : ni PSC ni configuration', JSON.stringify(await vol()) === JSON.stringify(vol1), true);
      await A.click('#carnet-fermer');
      // étape 2 déjà envoyée : jamais modifiée par la recopie
      await A.evaluate(async () => { const s = await import('./js/stockage.js'); const f = (await s.toutesLesFiches()).find((x) => x.dep === 'QQQQ' && !x.type); f.carnet = { avion: '75', copi: '', fonction: 'CDB', regles: 'IFR', approches: '1', atterrissages: '1', mission: '', heures: 'UTC', envoyeLe: '2030-03-11T10:00:00Z' }; await s.enregistrerFiche(f); });
      await ouvrir(A); await carnetOuvert(0); await A.selectOption('#carnet-config', 'Fret'); await A.fill('#carnet-psc', 'PQR'); await pause(400);
      verif('Étape déjà envoyée : pas touchée', trois(await lire(A)).map((x) => x.slice(0, 2)), [['Fret', 'PQR'], ['Pax', 'MNO'], ['Fret', 'PQR']]);
      await A.click('#carnet-fermer');
      const textes = await pdf(A, 'v147-carnet'); verif('Ni configuration ni PSC imprimés', textes.some((t) => /PQR|MNO|^Fret$/.test(t)), false);
      await importer(A, await fdm('fdm2.pdf', [['ABC', 'DEF', 'STU', ''], ['ABC', 'DEF', 'STU', ''], ['ABC', 'DEF', 'STU', '']], '00912/2030'));
      for (let i = 0; i < 2 && await A.isVisible('#dlg-confirmer'); i++) { await A.click('#confirmer-oui'); await pause(400); }
      verif('FDM réimportée : équipage changé, PSC tapé gardé', (await lire(A)).map((f) => [f.equipage, f.psc]), [['ABC/DEF/STU', 'PQR'], ['ABC/DEF/STU', 'MNO'], ['ABC/DEF/STU', 'PQR']]);
    },
    async avion() { // « avion » (Weight & Balance) ; recopie de Configuration et PSC
      const D = [['PPPP', 'QQQQ', '0800', 'Mar 11, 2030', 'MILAN78 as MILAN7D'], ['QQQQ', 'RRRR', '1000', 'Mar 11, 2030', 'MILAN00 as MILAN7D'], ['RRRR', 'SSSS', '1200', 'Mar 11, 2030', 'MILAN78 as M75'], ['SSSS', 'PPPP', '1400', 'Mar 12, 2030', 'MILAN76 as MILAN7D']];
      const log = (i, plus = {}) => fauxLog(`j${i}.pdf`, { ...L, dep: D[i][0], arr: D[i][1], etd: D[i][2], date: D[i][3], entete: D[i][4], etaZ: '1501', ...plus });
      const A = await appareil(); const avions = async () => (await lire(A)).map((f) => f.avion);
      const volet = async (i) => { if (await A.isVisible('#dlg-carnet')) await A.click('#carnet-fermer'); await aller(A, i); await menu(A, '#btn-carnet'); await A.waitForSelector('#dlg-carnet:not([hidden])'); await pause(250); };
      verif('Ancienne fiche : numéro affiché gardé ; volet jamais ouvert : log, sinon M75', await A.evaluate(async () => { const c = await import('./js/carnet.js'); return [{ carnet: { avion: '76' }, avionLog: 'M78' }, { avionLog: 'M78' }, { avionLog: '' }, { carnet: { avion: '' }, avionLog: 'M78' }].map((x) => { const f = { date: '11/03/2030', avion: '', ...x }; c.majAvion([f], f); return f.avion; }); }), ['M76', 'M78', 'M75', 'M78']);
      await A.evaluate(async () => (await import('./js/carnet.js')).memoriserDefauts({ avion: '80' })); // dernière mission : plus jamais proposée
      await importer(A, await Promise.all(D.map((_, i) => log(i))), 4);
      verif('Rien de tapé : log M78, sinon M75 ; indicatif 7D et coque jamais pris', [await avions(), (await lire(A))[0].indicatif], [['M78', 'M75', 'M78', 'M76'], '7D']);
      const affiches = async () => { const r = []; for (let i = 0; i < 4; i++) { await volet(i); r.push(await A.inputValue('#carnet-avion')); } return r; };
      verif('Numéro proposé dans le volet = « avion »', [await affiches(), await avions()], [['78', '75', '78', '76'], ['M78', 'M75', 'M78', 'M76']]);
      verif('Vol envoyé : numéro affiché, sans rien taper', await A.evaluate(async () => { const c = await import('./js/carnet.js'); return (await (await import('./js/stockage.js')).toutesLesFiches()).filter((x) => !x.type).sort((a, b) => a.etd.localeCompare(b.etd)).map((f) => c.construireVol({ ...f, blocDep: '0800', blocArr: '0900' }).vol.nomAvion); }), ['M78', 'M75', 'M78', 'M76']);
      await volet(0); await A.fill('#carnet-avion', '80'); await pause(400); verif('80 tapé étape 1 : étapes du jour, pas le lendemain', [await avions(), await affiches()], [['M80', 'M80', 'M80', 'M76'], ['80', '80', '80', '76']]);
      await volet(1); await A.fill('#carnet-avion', '79'); await pause(300); await volet(0); await A.fill('#carnet-avion', '77'); await pause(300);
      verif('Numéro tapé étape 2 : gardé, et repris étape 3', await avions(), ['M77', 'M79', 'M79', 'M76']); await volet(1); await A.fill('#carnet-avion', ''); await pause(300);
      await volet(1); await A.selectOption('#carnet-config', 'Fret'); await A.fill('#carnet-psc', 'XYZ'); await pause(300);
      await volet(0); await A.selectOption('#carnet-config', 'ABE'); await A.fill('#carnet-psc', 'ABCDEF'); await pause(400);
      verif('Recopie : même jour, saisie à la main de l’étape 2 gardée', (await lire(A)).map((f) => [f.config, f.psc]), [['ABE', 'ABC / DEF'], ['Fret', 'XYZ'], ['Fret', 'XYZ'], ['Pax', '']].map((x, i) => (i === 2 ? ['ABE', 'ABC / DEF'] : x)));
      await volet(3); verif('Lendemain ouvert : rien de repris', [(await lire(A))[3].config, (await lire(A))[3].psc, (await avions())[3]], ['Pax', '', 'M76']);
      await volet(0); await A.fill('#carnet-avion', '82'); await pause(300); verif('Hors M73–M80 : jamais vide (log, sinon M75)', await avions(), ['M78', 'M75', 'M78', 'M76']);
      await A.fill('#carnet-avion', ''); await pause(400); await A.focus('#carnet-mission'); verif('Numéro effacé : le numéro proposé revient', [await A.inputValue('#carnet-avion'), await avions()], ['78', ['M78', 'M75', 'M78', 'M76']]);
      await A.click('#carnet-fermer');
      await A.setInputFiles('#choix-fichiers', await log(0, { entete: 'MILAN79 as MILAN7D', total: 2124 })); await A.click('#dlg-choix [data-v="maj"]'); await pause(600);
      verif('Log réimporté : M79', await avions(), ['M79', 'M75', 'M78', 'M76']);
      const textes = await pdf(A, 'v147-avion'); verif('Avion jamais affiché ni imprimé', [textes.some((t) => /M7[69]/.test(t)), await A.evaluate(() => /M7[69]/.test(document.getElementById('calque-textes').textContent))], [false, false]);
    },
    async champs() { // synchro, archive, reprise, export / import, anciennes fiches
      FAUX_SYNC.remettre(); FAUX_ARCHIVES.remettre();
      const nas = () => Object.values(FAUX_SYNC.registre().elements).map((e) => e.donnees).filter((d) => d && !d.type).sort((a, b) => a.etd.localeCompare(b.etd));
      const A = await appareil(), B = await appareil(); await connecter(A);
      await importer(A, [...logs, await fdm('fdm.pdf', EQUIPAGES)]); await aller(A, 0);
      await saisirTO(A, () => A.check('#fuel-refuelling'));
      await menu(A, '#btn-carnet'); await A.waitForSelector('#dlg-carnet:not([hidden])'); await A.fill('#carnet-avion', '75'); await A.selectOption('#carnet-config', 'Combi + Tank'); await A.fill('#carnet-psc', 'ABCDEF'); await pause(300); await A.click('#carnet-fermer');
      const ATTENDU = [['Combi + Tank', 'ABC / DEF', true], ['Combi + Tank', 'ABC / DEF', false], ['Combi + Tank', 'ABC / DEF', false]];
      const egal = (l) => JSON.stringify(trois(l)) === JSON.stringify(ATTENDU);
      const AVIONS = ['M75', 'M75', 'M75'], avions = (l) => l.map((f) => f.avion);
      await attendre(() => egal(nas())); verif('NAS : champs tels quels', [trois(nas()), avions(nas())], [ATTENDU, AVIONS]);
      await connecter(B); await attendre(async () => egal(await lire(B))); verif('2e appareil', [trois(await lire(B)), avions(await lire(B))], [ATTENDU, AVIONS]);
      // anciennes fiches (avant la v1.47) sur B, NAS compris : complétées seulement après la synchro, « maj » + 1 ms
      await B.goto('about:blank'); await A.context().setOffline(true);
      for (const e of Object.values(FAUX_SYNC.registre().elements)) if (e.donnees) { for (const k of ['config', 'configManuel', 'psc', 'pscManuel', 'refuelling', 'avion', 'avionLog', 'carnet']) delete e.donnees[k]; if (e.donnees.type === 'fdm') e.donnees.etapes.forEach((x) => delete x.pnc); }
      await B.goto(BASE + 'sw.js');
      await B.evaluate(() => new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => { const t = r.result.transaction('fiches', 'readwrite'), s = t.objectStore('fiches'); s.getAll().onsuccess = (e) => { for (const f of e.target.result) { for (const k of ['config', 'configManuel', 'psc', 'pscManuel', 'refuelling', 'avion', 'avionLog', 'carnet']) delete f[k]; if (f.type === 'fdm') f.etapes.forEach((x) => delete x.pnc); s.put(f); } }; t.oncomplete = () => { r.result.close(); ok(); }; }; }));
      const majs = nas().map((f) => f.maj);
      let bloque = true; await B.context().route('**/fiche-sync.php*', (r) => (bloque ? r.abort() : r.continue()));
      await ouvrir(B); await pause(1500); verif('Ancienne fiche, NAS injoignable : rien n’est posé', [trois(await lire(B)), avions(await lire(B))], [Array(3).fill([null, null, null]), [null, null, null]]);
      bloque = false; await B.evaluate(() => window.dispatchEvent(new Event('focus')));
      const DEFAUT = [['Pax', 'GHI / JKL', false], ['Pax', 'GHI', false], ['Pax', '', false]];
      await attendre(() => nas().every((f) => f.config)); verif('Après la synchro : défauts, PSC de la FDM, avion du log relu', [trois(nas()), avions(nas())], [DEFAUT, ['M78', 'M78', 'M78']]);
      verif('« maj » : + 1 ms seulement', nas().map((f, i) => f.maj - majs[i]), [1, 1, 1]);
      await B.context().close(); await A.context().setOffline(false);
      // archive, export, import et reprise sur un appareil neuf
      const D = await appareil(); await importer(D, logs); await aller(D, 0); await saisirTO(D, () => D.check('#fuel-refuelling'));
      await menu(D, '#btn-carnet'); await D.waitForSelector('#dlg-carnet:not([hidden])'); await D.fill('#carnet-avion', '75'); await D.selectOption('#carnet-config', 'Combi + Tank'); await D.fill('#carnet-psc', 'ABCDEF'); await pause(300); await D.click('#carnet-fermer');
      await menu(D, '#btn-archiver'); await D.waitForFunction(() => /Mission archivée/.test(document.getElementById('toast')?.textContent || ''), null, { timeout: 15000 });
      await menu(D, '#btn-archives'); await D.waitForSelector('.archive-exporter');
      const [dl] = await Promise.all([D.waitForEvent('download'), D.click('.archive-exporter')]);
      const E = await appareil(); await E.setInputFiles('#choix-fichiers', { name: 'mission.json', mimeType: 'application/json', buffer: fs.readFileSync(await dl.path()) });
      await pause(800); await menu(E, '#btn-archives'); await E.waitForSelector('#archives-liste li'); await E.click('.archive-ouvrir');
      await E.waitForSelector('#bandeau-consultation:not([hidden])'); await E.click('#consultation-reprendre');
      await attendre(async () => (await lire(E)).length === 3); await pause(500); verif('Archive, export, import, reprise', [trois(await lire(E)), avions(await lire(E))], [ATTENDU, AVIONS]);
    },
  };
  for (const p of (process.argv[2] || Object.keys(PARTIES).join()).split(',')) await PARTIES[p]();
  verif('Jamais le vrai NAS', vraiNas, 0);
  await nav.close(); srv.close();
  console.log(ko ? `\n${ko} KO` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
