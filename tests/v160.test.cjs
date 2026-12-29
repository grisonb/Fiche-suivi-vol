// Test ciblé et COURT de la v1.60 (F178) : fenêtre « Import. mission » (import manuel, missions du Drive), Réglages Drive.
// Tout est INVENTÉ ; faux script (tests/faux-drive.cjs) ; ni vrai Google, ni vrai NAS. Lancement :
// outils/nodew.sh tests/v160.test.cjs [tri,import,pannes,reglages,vues,horsligne]   (SCRIPT_DRIVE = vrai Code.gs, WSLENV=SCRIPT_DRIVE/p ; partie « script »)
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const { webkit, RACINE } = require('./commun.cjs');
const { demarrerDrive, RACINE_ID, DOSSIER, PDF, CLE } = require('./faux-drive.cjs');
const { fauxLog } = require('./faux-log.cjs'), { fabriquerFdm } = require('./fausse-fdm.cjs'), { fabriquerFlyops, fabriquerFuel } = require('./faux-docs.cjs'), { fabriquerWb } = require('./faux-wb.cjs');
const { fabriquerGendec, fabriquerCrew } = require('./faux-vol.cjs');
const PDFLib = {}; new Function('exports', 'module', fs.readFileSync(path.join(RACINE, 'vendor', 'pdf-lib.min.js'), 'utf8'))(PDFLib, {}); // comme dans la page
let ko = 0, dehors = 0;
const verif = (nom, o, a) => { const ok = JSON.stringify(o) === JSON.stringify(a); if (!ok) ko++; console.log(`${ok ? 'OK' : 'KO'}  ${nom}${ok ? '' : ` : ${JSON.stringify(o)}  (attendu ${JSON.stringify(a)})`}`); };
const pause = (ms) => new Promise((r) => setTimeout(r, ms)), SORTIES = path.join(RACINE, 'tests', 'sorties'), cap = (n) => path.join(SORTIES, `v160-${n}.png`);
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', png: 'image/png', webmanifest: 'application/manifest+json', pdf: 'application/pdf', ttf: 'font/ttf', txt: 'text/plain' };
const IPAD = { viewport: { width: 1080, height: 786 }, deviceScaleFactor: 2 }, PORTRAIT = { viewport: { width: 820, height: 1100 }, deviceScaleFactor: 2 }, TEL = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
// PDF libre (demande d'assistance, de survol) : texte courant, avec dates, codes et heures inventés
async function libre(lignes) { const d = await PDFLib.PDFDocument.create(), f = await d.embedFont(PDFLib.StandardFonts.Helvetica), p = d.addPage([595, 842]); lignes.forEach((t, i) => p.drawText(t, { x: 50, y: 780 - i * 18, size: 10, font: f })); return d.save(); }

(async () => {
  fs.mkdirSync(SORTIES, { recursive: true });
  const nav = await webkit.launch();
  const jour = (n) => new Date(Date.now() + n * 864e5), mmjj = (d) => `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const V = [{ date: '10-03-30', dep: 'PPPP', etd: '08:00', eta: '09:00', arr: 'QQQQ' }];
  const docs = {
    'FDM 912 ESSAI.pdf': await fabriquerFdm(PDFLib, { numero: '00912/2030', date: '10/03/2030', indicatif: 'MILAN 5H', etapes: [{ dep: 'PPPP', arr: 'QQQQ', depart: '08:00', arrivee: '09:00', pil: 'KLM' }] }),
    'FLIGHT CONFIRMATION ESSAI.pdf': await fabriquerFlyops(PDFLib, { book: 'Z.30.03.999.0', version: 1, vols: V }),
    'FUEL PPPP.pdf': await fabriquerFuel(PDFLib, { oaci: 'PPPP', etd: 'March 10, 2030 0800' }), 'FUEL QQQQ.pdf': await fabriquerFuel(PDFLib, { oaci: 'QQQQ', eta: 'March 10, 2030 0900' }),
    'GENDEC.pdf': await fabriquerGendec(PDFLib, [{ date: '10/03/2030', dep: 'PPPP', villeDep: 'UN', arr: 'QQQQ', villeArr: 'DEUX' }]), 'CREW.pdf': await fabriquerCrew(PDFLib, [{ date: '10/03/2030', dep: 'PPPP', villeDep: 'UN', arr: 'QQQQ', villeArr: 'DEUX' }]),
    'WB.pdf': await fabriquerWb(PDFLib, { dep: 'PPPP', arr: 'QQQQ', vol: '12', date: '10/03/2030' }),
    'DEMANDE AUTOR SURVOL - ESSAI.pdf': await libre(["DEMANDE D'AUTORISATION DE SURVOL ET D'ATTERRISSAGE", 'Date : 10/03/2030', 'Indicatif : MILAN 5H', 'Type : DH8D', 'Itineraire : PPPP - QQQQ', 'ETD 08:00 UTC  ETA 09:00 UTC', 'Equipage : 4']),
    'DDEASSISTANCE-ESSAI-V1.pdf': await libre(["DEMANDE D'ASSISTANCE EN ESCALE", 'Vol MILAN 5H du 10/03/2030', 'Escale : QQQQ', 'Arrivee 09:00 UTC  Depart 11:00 UTC', 'Services : passerelle, GPU, carburant (fuel) JET A1', 'PAX : 12  FRET : 250 kg']),
  };
  const M = `${mmjj(jour(3))} ESSAI 5H`, T0 = '2030-01-01T08:00:00.000Z';
  const donnees = () => {
    const l = [{ id: RACINE_ID, name: 'DOSSIER ESSAI', mimeType: DOSSIER, parents: ['ailleurs'] }, { id: 'hors-mission-01', name: 'PRIVE.pdf', mimeType: PDF, parents: ['ailleurs'], octets: docs['WB.pdf'] }, { id: 'racine-pdf-0001', name: 'RACINE.pdf', mimeType: PDF, parents: [RACINE_ID], octets: docs['WB.pdf'] }];
    const mission = (id, name, j) => l.push({ id, name, mimeType: DOSSIER, parents: [RACINE_ID], modifiedTime: jour(j).toISOString() });
    mission('mission-loin-1', `${mmjj(jour(20))} ESSAI LOIN`, -1); mission('mission-passee-1', `${mmjj(jour(-9))} ESSAI PASSE`, -10); mission('mission-principale', M, -2); mission('mission-sans-date', 'MODELES ESSAI', -3);
    mission('mission-recente', `${mmjj(jour(-4))} ET ${mmjj(jour(-3)).slice(3)} - ESSAI RECENT`, -5);
    Object.entries(docs).forEach(([name, octets], i) => l.push({ id: `fichier-essai-${i}`, name, mimeType: PDF, parents: ['mission-principale'], modifiedTime: T0, octets }));
    l.push({ id: 'tableur-essai-1', name: 'LISTE.xlsx', mimeType: 'application/vnd.openxmlformats', parents: ['mission-principale'], modifiedTime: T0, octets: Buffer.from('x') });
    return l;
  };
  const monter = async () => {
    const d = await demarrerDrive(donnees()), e = { d, coupe: false, bloque: 'block' };
    const s = http.createServer((q, r) => {
      if (e.coupe) { q.socket.destroy(); return; }
      let u = decodeURIComponent(q.url.split('?')[0]); if (u.endsWith('/')) u += 'index.html';
      fs.readFile(path.join(RACINE, u), (er, b) => {
        if (er) { r.writeHead(404); r.end(); return; }
        if (u.endsWith('/drive.js')) b = b.toString().replace('^https:\\/\\/script\\.google\\.com', `^${d.origine.replaceAll('/', '\\/')}`); // faux script à la place de l'adresse de Google
        if (u.endsWith('index.html')) b = b.toString().replace("connect-src 'self'", "connect-src 'self' http://127.0.0.1:*");
        r.writeHead(200, { 'content-type': TYPES[u.split('.').pop()] || 'application/octet-stream' }); r.end(b);
      });
    });
    await new Promise((k) => s.listen(0, '127.0.0.1', k)); e.url = `http://127.0.0.1:${s.address().port}/`; e.fin = () => { s.closeAllConnections(); s.close(); d.fin(); }; return e;
  };
  const ouvrir = async (e, o = IPAD, regle = true) => {
    const c = await nav.newContext({ serviceWorkers: 'block', ...o }); await c.route(/^https:/, (r) => { dehors++; r.abort(); });
    if (regle) await c.addInitScript(([url, cle]) => { if (!localStorage.getItem('fsv-drive')) localStorage.setItem('fsv-drive', JSON.stringify({ url, cle })); }, [e.d.url, e.d.cle]);
    const p = await c.newPage(); p.setDefaultTimeout(9000); p.on('pageerror', (x) => { if (!/Load failed|access control|sw\.js\?t=/.test(x.message)) { ko++; console.log('KO  erreur JS :', x.message); } }); await p.goto(e.url); await p.waitForSelector('body[data-pret="1"]'); return p;
  };
  const fenetre = async (p) => { await p.click('#btn-menu'); await p.click('#menu-importer'); await p.waitForSelector('#dlg-import:not([hidden])'); };
  const prete = (p) => p.waitForSelector('.drive-mission'), mission = (p, nom = M) => p.locator('.drive-mission', { hasText: nom }).click();
  const bulle = async (p) => { await p.waitForFunction(() => { const b = document.getElementById('bulle-message'); return b && !b.hidden && !/^Lecture de/.test(b.textContent); }); return (await p.textContent('#bulle-message')).replace(/\s+/g, ' ').trim(); };
  const cacher = (p) => p.evaluate(() => { const b = document.getElementById('bulle-message'); if (b) b.hidden = true; });
  // tout ce qui est rangé, sans les identifiants et heures propres à chaque appareil
  const rangement = (p) => p.evaluate(async () => { const s = await import('./js/stockage.js'); const l = (await s.toutesLesFiches()).map((x) => { const { cree, maj, id, ...y } = x; return JSON.stringify(Object.fromEntries(Object.entries({ ...y, id: x.type ? id : '' }).sort())); }).sort(); return { l, pdf: (await s.clesLogs()).map(String).sort() }; });
  const genres = async (p) => (await p.evaluate(async () => (await (await import('./js/stockage.js')).toutesLesFiches()).map((x) => `${x.type || 'log'}${x.type === 'divers' ? ` ${x.nom.slice(0, 7)}` : ''}`))).sort();
  let logFait = null; const log = async () => (logFait = logFait || await fauxLog('PPPPQQQQ.pdf', { date: 'Mar 10, 2030', entete: 'MILAN00 as MILAN5H', format: 'fr', fl: 250, nm: 327, ete: '1h00m', etape: 1046, deg: 370, min: 1975, total: 2024, att: 878, alts: [{ code: 'RRRR', dist: 41, used: 205 }], dep: 'PPPP', arr: 'QQQQ', etd: '0800', etaZ: '0900' }));

  const P = {
    async tri() {
      const e = await monter(), p = await ouvrir(e);
      verif('Année : prochaine occurrence, 7 jours de tolérance (au 28/12/2026, puis au 03/01/2027)', await p.evaluate(async () => { const { datesMission: f } = await import('./js/drive.js'); const t = (n, a, m, j) => { const r = f(n, new Date(a, m - 1, j, 23, 30).getTime()); return r && [r.debut, r.fin].map((x) => new Date(x).toISOString().slice(0, 10)).join('/'); };
        return [...['01-04 ESSAI', '01-12 ET 13 - ESSAI', '12-27 ESSAI', '12-15 ESSAI', '12-28 ESSAI', '12-21 ESSAI', '12-20 ESSAI', '12-20 ET 21 ESSAI', '01-31 et 02-01 ESSAI', '12-31 ET 01 ESSAI', '01-06 - 7M ESSAI', 'LISTE'].map((n) => t(n, 2026, 12, 28)), t('12-31 ET 01 ESSAI', 2027, 1, 3), t('12-27 ESSAI', 2027, 1, 3), t('12-26 ESSAI', 2027, 1, 3)]; }),
      ['2027-01-04/2027-01-04', '2027-01-12/2027-01-13', '2026-12-27/2026-12-27', '2027-12-15/2027-12-15', '2026-12-28/2026-12-28', '2026-12-21/2026-12-21', '2027-12-20/2027-12-20', '2026-12-20/2026-12-21', '2027-01-31/2027-02-01', '2026-12-31/2027-01-01', '2027-01-06/2027-01-06', null, '2026-12-31/2027-01-01', '2026-12-27/2026-12-27', '2027-12-26/2027-12-26']);
      e.d.attente = 900; await fenetre(p); await pause(150);
      verif('Pendant le chargement : indicateur, « Importer un PDF » utilisable', [await p.textContent('#drive-etat'), await p.locator('#import-pdf').isVisible(), await p.locator('#import-pdf').getAttribute('for')], ['Lecture des missions…', true, 'choix-fichiers']);
      await prete(p); verif('Ordre : tout à venir, la plus proche en haut ; sans date en bas ; noms tels quels', await p.$$eval('#drive-liste .drive-titre, #drive-liste .archive-nom', (l) => l.map((x) => x.textContent)), ['À venir', `${mmjj(jour(-4))} ET ${mmjj(jour(-3)).slice(3)} - ESSAI RECENT`, M, `${mmjj(jour(20))} ESSAI LOIN`, `${mmjj(jour(-9))} ESSAI PASSE`, 'Autres dossiers', 'MODELES ESSAI']);
      verif('POST texte simple, sans demande préalable, sans cookie, clé jamais dans l’adresse', [e.d.preflights, e.d.demandes[0].type, e.d.demandes[0].cookie, e.d.demandes[0].url.includes('cle')], [0, 'text/plain;charset=utf-8', '', false]);
      e.fin();
    },
    async import() {
      const e = await monter(), a = await ouvrir(e), b = await ouvrir(e);
      const fichiers = Object.entries(docs).sort(([x], [y]) => x.localeCompare(y)).map(([name, o]) => ({ name, mimeType: PDF, buffer: Buffer.from(o) }));
      for (const p of [a, b]) { await fenetre(p); await p.setInputFiles('#choix-fichiers', await log()); await p.waitForFunction(() => document.getElementById('indication').textContent.endsWith('/ 1')); verif('Import manuel par la fenêtre : elle se ferme', await p.isVisible('#dlg-import'), false); await bulle(p); await cacher(p); }
      await a.setInputFiles('#choix-fichiers', fichiers); await bulle(a);
      await fenetre(b); await prete(b); await mission(b); const m1 = await bulle(b); console.log('     ', m1);
      verif('Résumé', m1.startsWith('9 PDF importés : CREW, 2 DIVERS, FDM, FLYOPS, 2 FUEL, GENDEC, W&B.') && m1.includes('1 fichier ignoré (pas des PDF).'), true);
      verif('Survol et assistance : DIVERS', (await genres(b)).filter((x) => x.startsWith('divers')), ['divers DDEASSI', 'divers DEMANDE']);
      const [ra, rb] = [await rangement(a), await rangement(b)]; verif(`Rangement identique à l’import manuel (${ra.l.length} éléments, ${ra.pdf.length} PDF)`, JSON.stringify(ra) === JSON.stringify(rb) && ra.l.length === 10, true); if (JSON.stringify(ra) !== JSON.stringify(rb)) ra.l.forEach((x, i) => x !== rb.l[i] && console.log(x, '\n', rb.l[i]));
      verif('Boutons de documents actifs, comme à la main', await b.evaluate(() => ['fdm', 'crew', 'flyops', 'fuel', 'gendec', 'wb', 'divers'].filter((k) => document.getElementById(`btn-${k}`).disabled)), []);
      // 2e toucher : rien
      const nb = () => e.d.demandes.filter((x) => x.action === 'pdf').length; let n = nb(); await cacher(b); await fenetre(b); await prete(b); await mission(b);
      verif('2e toucher : rien de nouveau, rien téléchargé', [(await bulle(b)).startsWith('Rien de nouveau : 9 PDF déjà pris.'), nb() - n, JSON.stringify(await rangement(b)) === JSON.stringify(rb)], [true, 0, true]);
      // FLYOPS modifiée dans le Drive (V2) et un nouveau FUEL
      const fl = e.d.elements.find((x) => /^FLIGHT/.test(x.name)); fl.octets = await fabriquerFlyops(PDFLib, { book: 'Z.30.03.999.0', version: 2, vols: V }); fl.modifiedTime = '2030-01-02T08:00:00.000Z';
      e.d.elements.push({ id: 'fichier-essai-neuf', name: 'NOTE ESSAI.pdf', mimeType: PDF, parents: ['mission-principale'], modifiedTime: '2030-01-02T09:00:00.000Z', octets: await libre(['Note inventée']) });
      n = nb(); await cacher(b); await fenetre(b); await prete(b); await mission(b); const m2 = await bulle(b); console.log('     ', m2);
      verif('Fichier modifié et fichier nouveau : seulement ces deux-là, V2 à la place de la V1', [m2.startsWith('2 PDF importés : FLYOPS, DIVERS. 8 PDF déjà là.'), m2.includes('V2 remplace la V1'), nb() - n, (await genres(b)).filter((x) => x === 'flyops').length], [true, true, 2, 1]);
      // appareil déjà rempli à la main : pas de doublon
      const avant = (await rangement(a)).l.length; await cacher(a); await fenetre(a); await prete(a); await mission(a); const m3 = await bulle(a); verif('Déjà importés à la main : aucun doublon', [m3.includes('8 PDF déjà là'), (await rangement(a)).l.length - avant], [true, 1]);
      e.fin();
    },
    async pannes() {
      const e = await monter(), p = await ouvrir(e), etat = () => p.textContent('#drive-etat'), attendre = (t) => p.waitForFunction((x) => document.getElementById('drive-etat').textContent.includes(x), t);
      e.d.mode = 'coupe'; await fenetre(p); await attendre('Pas de réseau'); verif('Pas de réseau : message, import manuel toujours là', [(await etat()).startsWith('Pas de réseau : liste des missions indisponible.'), await p.isVisible('#import-pdf')], [true, true]);
      e.d.mode = 'html'; await p.click('#drive-etat button'); await attendre('ne répond pas'); e.d.mode = 'ok'; await p.click('#drive-etat button'); await prete(p); verif('Réessayer : la liste revient', await p.locator('.drive-mission').count(), 5);
      const avant = await rangement(p); e.d.mode = 'coupe-pdf'; await mission(p); await attendre('mission non importée'); verif('Réseau perdu pendant le téléchargement : rien ne change', [await etat(), JSON.stringify(await rangement(p)) === JSON.stringify(avant), await p.evaluate(() => localStorage.getItem('fsv-drive-vus'))], ['Pas de réseau : mission non importée, rien n’a changé.', true, null]);
      e.d.mode = 'ok'; const gros = e.d.elements.find((x) => x.name === 'WB.pdf'); gros.taille = 20 * 1048576; const faux = e.d.elements.find((x) => x.name === 'GENDEC.pdf'); faux.octets = Buffer.from('pas un pdf'); await mission(p); const m = await bulle(p); console.log('     ', m);
      verif('Fichier trop gros ou abîmé : ignoré avec la raison, le reste importé ; sans log, c’est dit', [m.startsWith('7 PDF importés'), m.includes('WB.pdf : trop gros (20 Mo)'), m.includes('GENDEC.pdf : ce n’est pas un PDF, refusé'), m.includes('à l’import des logs')], [true, true, true, true]);
      // deux versions dans le même dossier : la plus récente gagne, et un 2e toucher ne remet pas l'ancienne
      e.d.elements.push({ id: 'fichier-fdm-v2', name: 'FDM 912 ESSAI V2.pdf', mimeType: PDF, parents: ['mission-principale'], modifiedTime: '2030-01-03T08:00:00.000Z', octets: await fabriquerFdm(PDFLib, { numero: '00912/2030', date: '10/03/2030', indicatif: 'MILAN 6H', etapes: [{ dep: 'PPPP', arr: 'QQQQ', depart: '08:00', arrivee: '09:00', pil: 'KLM' }] }) });
      const fdm = () => p.evaluate(async () => (await (await import('./js/stockage.js')).toutesLesFiches()).filter((x) => x.type === 'fdm').map((x) => x.nom)); const deux = []; for (let i = 0; i < 2; i++) { await cacher(p); await fenetre(p); await prete(p); await mission(p); await bulle(p); deux.push(await fdm()); } verif('FDM V2 garde sa place au toucher suivant', deux, [['FDM 912 ESSAI V2.pdf'], ['FDM 912 ESSAI V2.pdf']]);
      // fermée pendant un téléchargement : abandon
      await p.evaluate(() => localStorage.removeItem('fsv-drive-vus')); const r0 = JSON.stringify(await rangement(p)); await cacher(p); await fenetre(p); await prete(p); e.d.attente = 500; await mission(p); await pause(700); await p.click('#import-fermer'); await pause(1300); verif('Fenêtre fermée pendant le téléchargement : abandon, rien ne change', [JSON.stringify(await rangement(p)) === r0, await p.evaluate(() => localStorage.getItem('fsv-drive-vus'))], [true, null]);
      e.fin();
    },
    async reglages() {
      const e = await monter(), p = await ouvrir(e, IPAD, false), res = (t) => p.waitForFunction((x) => document.getElementById('drive-test').textContent.includes(x), t);
      await fenetre(p); verif('Drive non configuré : message, lien, import manuel là, aucun appel', [await p.textContent('#drive-etat span'), await p.isVisible('#import-pdf'), e.d.demandes.length], ['Drive non configuré.', true, 0]); await p.screenshot({ path: cap('non-configure') });
      await p.click('#drive-etat button'); verif('Le lien ouvre les Réglages ; champs masqués', [await p.isVisible('#dlg-reglages'), await p.isVisible('#dlg-import'), await p.getAttribute('#reglage-drive-url', 'type'), await p.getAttribute('#reglage-drive-cle', 'type')], [true, false, 'password', 'password']);
      await p.fill('#reglage-drive-url', 'https://exemple.invalid/exec'); await p.fill('#reglage-drive-cle', CLE); await p.click('#drive-tester'); await res('Adresse incorrecte'); await p.click('#reglages-enregistrer'); verif('Autre adresse : refusée, rien n’est appelé ni enregistré', [e.d.demandes.length, await p.isVisible('#dlg-reglages'), await p.evaluate(() => localStorage.getItem('fsv-drive'))], [0, true, null]);
      await p.fill('#reglage-drive-url', e.d.url); await p.fill('#reglage-drive-cle', 'mauvaise-cle-fictive'); for (let i = 0; i < 5; i++) { await p.click('#drive-tester'); await res('refusée'); await p.waitForFunction(() => !document.getElementById('drive-tester').disabled); } await p.fill('#reglage-drive-cle', CLE); await p.click('#drive-tester'); await res('Trop d’essais'); verif('Mauvaise clé : refus ; après 5 essais : blocage, même avec la bonne ; rien d’enregistré', await p.evaluate(() => localStorage.getItem('fsv-drive')), null);
      e.d.essais = 0; if (e.d.cache) e.d.cache.clear(); await p.click('#drive-tester'); await res('Connexion OK : 5 missions'); await p.locator('.reglages-drive').scrollIntoViewIfNeeded(); await p.screenshot({ path: cap('reglages') });
      verif('Bonne clé : enregistrée, champs vidés et cachés ; ni clé ni adresse dans la page', await p.evaluate(([u, c]) => [document.getElementById('drive-deconnecte').hidden, document.getElementById('reglage-drive-cle').value, document.documentElement.outerHTML.includes(c) || document.documentElement.outerHTML.includes(u)], [e.d.url, CLE]), [true, '', false]);
      verif('Rien de Drive dans la base (donc rien à archiver)', await p.evaluate(async (c) => JSON.stringify(await (await import('./js/stockage.js')).toutesLesFiches()).includes(c), CLE), false);
      await p.click('#drive-effacer'); await p.click('#confirmer-oui'); await pause(100); verif('Effacer : réglages oubliés', [await p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('fsv-drive'))).sort()), await p.isVisible('#reglage-drive-cle')], [['efface', 'saisiLe'], true]); e.fin();
    },
    async vues() {
      const e = await monter(); for (let i = 0; i < 30; i++) e.d.elements.push({ id: `mission-serie-${i}`, name: `${mmjj(jour(5 + i))} ESSAI ${i} UN NOM DE MISSION ASSEZ LONG`, mimeType: DOSSIER, parents: [RACINE_ID], modifiedTime: jour(-1).toISOString() });
      for (const [n, o] of [['ipad', IPAD], ['portrait', PORTRAIT], ['telephone', TEL], ['sombre', { ...TEL, colorScheme: 'dark' }]]) {
        const p = await ouvrir(e, o); await p.click('#btn-menu'); await pause(150);
        const l = await p.evaluate(() => { const m = document.getElementById('menu').getBoundingClientRect(), b = document.getElementById('menu-importer'), t = b.querySelector('.menu-libelle'), r = document.createRange(); r.selectNodeContents(t); const q = document.getElementById('btn-pdf').getBoundingClientRect(), z = b.getBoundingClientRect(); return [t.textContent, r.getClientRects().length, m.left >= 0 && m.right <= innerWidth && m.bottom <= innerHeight, z.width === q.width && Math.abs(z.height - q.height) < 1, getComputedStyle(b).fontSize === getComputedStyle(document.getElementById('btn-pdf')).fontSize && getComputedStyle(t).textAlign === getComputedStyle(document.querySelector('#btn-pdf .menu-libelle')).textAlign]; });
        verif(`${n} : « Import. mission » sur une ligne, menu entier, même style que ses voisins`, l, ['Import. mission', 1, true, true, true]); await p.screenshot({ path: cap(`${n}-menu`) });
        await p.click('#menu-importer'); await prete(p); await pause(200); verif(`${n} : fenêtre dans l’écran, « Fermer » visible`, await p.evaluate(() => { const r = document.querySelector('#dlg-import .dialogue').getBoundingClientRect(), f = document.getElementById('import-fermer').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && f.bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth; }), true); await p.screenshot({ path: cap(n) });
      }
      e.fin();
    },
    async horsligne() {
      const e = await monter(), p = await ouvrir(e, { ...IPAD, serviceWorkers: 'allow' }); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForFunction(async () => (await caches.keys()).length === 1); const cache = await p.evaluate(async () => { const k = (await caches.keys())[0], l = await (await caches.open(k)).keys(); return [k, l.length, l.some((x) => x.url.endsWith('/js/drive.js'))]; }); verif('Cache hors ligne de la version, drive.js compris', cache, ['fiche-suivi-vol-v1.65', 50, true]);
      e.coupe = true; e.d.mode = 'coupe'; await p.reload(); await p.waitForSelector('body[data-pret="1"]'); await fenetre(p); await p.waitForFunction(() => document.getElementById('drive-etat').textContent.startsWith('Pas de réseau')); await p.screenshot({ path: cap('hors-ligne') }); await p.setInputFiles('#choix-fichiers', await log()); await p.waitForFunction(() => document.getElementById('indication').textContent.endsWith('/ 1')); verif('Hors ligne : l’appli s’ouvre, import manuel par la fenêtre OK', await p.isVisible('#dlg-import'), false);
      e.d.mode = 'ok'; verif('Réponses du script jamais gardées en cache', await p.evaluate(async () => { for (const k of await caches.keys()) for (const x of await (await caches.open(k)).keys()) if (/macros|echo/.test(x.url)) return true; return false; }), false); e.fin();
    },
    async script() { // vrai Code.gs, appelé directement
      if (!process.env.SCRIPT_DRIVE) { console.log('--  vrai script : SCRIPT_DRIVE non donné'); return; }
      const e = await monter(), dire = (o) => JSON.parse(e.d.g.doPost({ postData: { contents: typeof o === 'string' ? o : JSON.stringify({ cle: CLE, ...o }) } }).t);
      verif('Refusés : PDF hors du dossier, PDF à la racine, dossier étranger, racine, id bizarre, tableur', [{ action: 'pdf', fichier: 'hors-mission-01' }, { action: 'pdf', fichier: 'racine-pdf-0001' }, { action: 'fichiers', dossier: 'ailleurs' }, { action: 'fichiers', dossier: RACINE_ID }, { action: 'pdf', fichier: "x' or '1" }, { action: 'pdf', fichier: 'tableur-essai-1' }, { action: 'autre' }].map((x) => dire(x).erreur), ['interdit', 'interdit', 'interdit', 'interdit', 'interdit', 'pas-pdf', 'demande']);
      verif('Demande abîmée, vide ou GET : même refus', [dire('{').erreur, dire({ cle: '' }).erreur, dire({ cle: [CLE] }).erreur, JSON.parse(e.d.g.doGet().t).erreur], ['refus', 'refus', 'refus', 'refus']);
      e.d.elements.find((x) => x.name === 'WB.pdf').taille = 16 * 1048576; dire({ action: 'missions' }); verif('Trop gros : refusé', dire({ action: 'pdf', fichier: e.d.elements.find((x) => x.name === 'WB.pdf').id }).erreur, 'trop-gros');
// v1.63 (F180) : empreinte seule dans les propriétés, clé affichée une fois
      const p = e.d.props, J = e.d.journal, liste = (cle) => { const r = dire({ action: 'missions', cle }); return r.ok || r.erreur; }, derniere = () => /: ((?:[a-zA-Z2-9]{4}-){5}[a-zA-Z2-9]{4})\n/.exec(J.at(-1))[1];
      e.d.g.verifier(); verif('verifier : tout est bon', J, ['Tout est bon : dossier trouvé, 5 mission(s).']);
      delete p.SEL; delete p.EMPREINTE; p.CLE = 'ancienne-cle-fictive-en-clair'; e.d.g.verifier(); verif('verifier : ancienne clé en clair signalée ; elle n’ouvre plus rien', [/ancienne clé.*en clair/.test(J.at(-2)), /Il manque la clé/.test(J.at(-1)), liste(p.CLE), liste('')], [true, true, 'refus', 'refus']);
      e.d.g.creerCle(); const k = derniere(); verif('creerCle : CLE effacée, sel et empreinte seulement, clé affichée une fois', [Object.keys(p).sort(), JSON.stringify(p).includes(k), J.filter((x) => x.includes(k)).length], [['EMPREINTE', 'SEL'], false, 1]);
      verif('Bonne clé acceptée ; mauvaise, ancienne et empreinte refusées', [liste(k), liste(`${k}x`), liste('ancienne-cle-fictive-en-clair'), liste(p.EMPREINTE), liste(k)], [true, 'refus', 'refus', 'refus', true]);
      for (let i = 0; i < 5; i++) liste('mauvaise'); verif('5 mauvaises clés : blocage, même avec la bonne', liste(k), 'attente');
      e.d.g.creerCle(); verif('creerCle relancée : nouvelle clé, blocage levé, l’ancienne refusée', [liste(derniere()), derniere() !== k, liste(k)], [true, true, 'refus']); J.length = 0; e.d.g.verifier(); verif('verifier ensuite : rien à signaler, clé jamais montrée', J, ['Tout est bon : dossier trouvé, 5 mission(s).']); e.fin();
    },
  };
  const choix = (process.argv[2] || 'tri,import,pannes,reglages,vues,horsligne,script').split(',');
  for (const x of choix) { try { await P[x](); } catch (er) { ko++; console.log(`KO  ${x} : ${String(er.message).split('\n')[0]}`); } }
  verif('Aucun appel extérieur (vrai Google, vrai NAS)', dehors, 0);
  await nav.close(); console.log(ko ? `${ko} KO` : 'TOUT OK'); process.exit(ko ? 1 : 0);
})();
