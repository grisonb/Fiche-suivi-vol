// Test ciblé et COURT de la v1.43 : équipage complet de la FDM gardé dans chaque étape (« equipage » : CDB/PIL/PNC/PNC) :
// import, équipage qui change, FDM remplacée, « Actualiser Fiche », ancienne FDM relue une fois (rien d'autre ne change,
// jamais par-dessus une version plus récente du NAS), sans NAS puis connexion, archive, export / import, reprise, synchro
// entre deux appareils, envoi au Carnet et affichage identiques. Trigrammes INVENTÉS, faux NAS seulement.
// Lancement : outils/nodew.sh tests/v143.test.cjs
const fs = require('node:fs');
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, FAUX_NAS, FAUX_SYNC, FAUX_ARCHIVES } = require('./commun.cjs');
const { fabriquerFdm } = require('./fausse-fdm.cjs');

let ko = 0;
const verif = (nom, obtenu, attendu) => {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (!ok) ko++;
  console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`);
};
async function fauxLog({ dep, arr, etd }) {
  const d = await PDFLib.PDFDocument.create();
  const p = d.addPage([612, 792]);
  const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const t = (s, x, y) => p.drawText(s, { x, y, size: 9, font: f });
  t(`${dep} — ${arr} (Mar 11, 2030) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
  t('ETE', 18, 724); t('0h50m', 18, 712); t('Distance', 65, 724); t('260NM', 65, 712);
  t('ETD', 246, 724); t(`${etd}Z`, 246, 712); t('Altitude', 544, 724); t('FL190', 544, 712);
  return { name: `log-fictif-${dep}-${etd}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) };
}
const DATE = '11/03/2030';
const fausseFdm = async (nom, e1, e2, numero = '00912/2030') => ({ name: nom, mimeType: 'application/pdf', buffer: Buffer.from(await fabriquerFdm(PDFLib, { numero, date: DATE, etapes: [
  { dep: 'PPPP', arr: 'QQQQ', depart: '08:00', arrivee: '09:00', pil: e1[1], equipage: e1, obs: 'MILAN 4K' },
  { dep: 'QQQQ', arr: 'PPPP', depart: '10:00', arrivee: '11:00', pil: e2[1], equipage: e2 },
] })) });
// Tout le magasin de la page (fiches triées par départ, FDM)
const magasin = (pg) => pg.evaluate(async () => {
  const b = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
  const t = await new Promise((ok) => { const q = b.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); }); b.close();
  return { fiches: t.filter((x) => !x.type).sort((x, y) => x.dep.localeCompare(y.dep)), fdm: t.find((x) => x.type === 'fdm') };
});
const equipages = async (pg) => (await magasin(pg)).fiches.map((f) => f.equipage);
// Comme si la FDM avait été importée avant la v1.43 : équipage retiré partout (rien d'autre), puis appli rouverte.
const vieillir = (pg) => pg.evaluate(async () => {
  const b = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
  const m = b.transaction('fiches', 'readwrite'), s = m.objectStore('fiches');
  const t = await new Promise((ok) => { const q = s.getAll(); q.onsuccess = () => ok(q.result); });
  for (const x of t) { delete x.equipage; if (x.type === 'fdm') x.etapes.forEach((e) => delete e.equipage); s.put(x); }
  await new Promise((ok) => { m.oncomplete = ok; }); b.close();
});
const vieillirNas = () => { for (const e of Object.values(FAUX_SYNC.registre().elements)) if (e.donnees) { delete e.donnees.equipage; if (e.donnees.type === 'fdm') e.donnees.etapes.forEach((x) => delete x.equipage); } };
const nas = () => Object.values(FAUX_SYNC.registre().elements).map((e) => e.donnees).filter((d) => d && !d.type).sort((x, y) => x.dep.localeCompare(y.dep));
const attendre = async (fn, ms = 15000) => { const fin = Date.now() + ms; while (Date.now() < fin) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 150)); } return false; };
const sans = (x) => { const { equipage, maj, ...reste } = x; return reste; };
// Champs différents entre deux versions des fiches (equipage et maj à part)
const differences = (a, b) => [...new Set(a.flatMap((x, i) => { const [p, q] = [sans(x), sans(b[i])]; return Object.keys({ ...p, ...q }).filter((k) => JSON.stringify(p[k]) !== JSON.stringify(q[k])).map((k) => `${k} : ${JSON.stringify(p[k])} → ${JSON.stringify(q[k])}`); }))];
const menu = async (pg, id) => { if (await pg.isHidden('#menu')) await pg.click('#btn-menu'); await pg.click(id); };
const pretes = (pg) => pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch();
  FAUX_SYNC.remettre(); FAUX_ARCHIVES.remettre();
  let vraiNas = 0;
  const contexte = async (viewport) => {
    const ctx = await nav.newContext({ viewport, hasTouch: true, serviceWorkers: 'block', acceptDownloads: true });
    await ctx.route('https://grisonb.synology.me/**', (r) => { vraiNas++; r.abort(); });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => { ko++; console.log('KO  erreur JS :', e.message); });
    await pg.goto(BASE); await pretes(pg);
    return pg;
  };
  const connecter = async (pg) => {
    await menu(pg, '#btn-reglages'); await pg.fill('#reglage-cle', FAUX_NAS.cle); await pg.click('#reglages-tester');
    await pg.waitForFunction(() => !document.getElementById('reglages-connecte').hidden, null, { timeout: 20000 }); await pg.click('#reglages-fermer');
  };
  const E1 = ['ABC', 'DEF', 'GHI', 'JKL'], E2 = ['ABC', 'MNO', '', 'JKL'];
  const [T1, T2] = ['ABC/DEF/GHI/JKL', 'ABC/MNO/JKL'];

  // ---------- Appareil A, sans NAS : import, relecture d'une ancienne FDM, puis connexion ----------
  const A = await contexte({ width: 820, height: 1180 });
  verif('Version affichée', await A.textContent('#version'), `v${/VERSION = '([^']+)'/.exec(fs.readFileSync(require('node:path').join(__dirname, '../js/version.js'), 'utf8'))[1]}`);
  await A.setInputFiles('#choix-fichiers', [await fauxLog({ dep: 'PPPP', arr: 'QQQQ', etd: '0800' }), await fauxLog({ dep: 'QQQQ', arr: 'PPPP', etd: '1000' }), await fausseFdm('fdm1.pdf', E1, E2)]);
  verif('Import : équipage de chaque étape (change entre les deux, case PNC vide sautée)', [await attendre(async () => (await equipages(A)).filter(Boolean).length === 2), await equipages(A)], [true, [T1, T2]]);
  let m = await magasin(A);
  verif('Copilote du Carnet, FDM, étape, indicatif : comme avant', m.fiches.map((f) => [f.carnet.copi, f.fdm, f.etape, f.indicatif]), [['DEF', '912/2030', '1', '4K'], ['MNO', '912/2030', '2', '4K']]);
  const visibles = await A.evaluate(() => document.body.innerText + [...document.querySelectorAll('#fiche text')].map((t) => t.textContent).join(' '));
  verif('Rien à l’écran', /GHI|JKL|ABC/.test(visibles), false);
  const vol = await A.evaluate(async (f) => {
    const c = await import('./js/carnet.js'); const d = new Date(0);
    const { equipage, ...ancien } = f; const x = (y) => JSON.stringify(c.construireVol({ ...y, blocDep: '0801', blocArr: '0902', carnet: { ...y.carnet, avion: '999' } }, d));
    return [x(f) === x(ancien), JSON.parse(x(f)).vol.copilote, /equipage|GHI/.test(x(f))];
  }, m.fiches[0]);
  verif('Envoi au Carnet identique, copilote = PIL, pas d’équipage', vol, [true, 'DEF', false]);

  await vieillir(A); const avant = await magasin(A);
  for (const f of avant.fiches) f.slotHisto = f.slotHisto || []; // historique vide : ajouté à tout enregistrement depuis la v1.41
 
  await A.reload(); await pretes(A);
  verif('Ancienne FDM relue à l’ouverture', [await attendre(async () => (await equipages(A)).filter(Boolean).length === 2), await equipages(A)], [true, [T1, T2]]);
  m = await magasin(A);
  verif('… aucune autre valeur changée, aucune question', [differences(avant.fiches, m.fiches), await A.$$eval('.fond-dialogue', (l) => l.filter((x) => !x.hidden).length)], [[], 0]);
  verif('… sans NAS : date de modification inchangée', m.fiches.map((f) => f.maj), avant.fiches.map((f) => f.maj));
  // Le NAS connaît déjà ces fiches (même date, sans équipage) : l'équipage doit quand même partir à la connexion.
  for (const x of [...avant.fiches, avant.fdm]) { const R = FAUX_SYNC.registre(); R.elements[x.id] = { rev: ++R.rev, maj: x.maj, supprime: false, donnees: JSON.parse(JSON.stringify(x)) }; }
  await connecter(A);
  verif('Connexion au NAS : équipages envoyés', [await attendre(() => nas().filter((f) => f.equipage).length === 2), nas().map((f) => f.equipage)], [true, [T1, T2]]);

  // ---------- Appareil B : synchro ----------
  const B = await contexte({ width: 390, height: 844 });
  await connecter(B);
  verif('Synchro : équipages sur le deuxième appareil', [await attendre(async () => (await equipages(B)).filter(Boolean).length === 2 && (await magasin(B)).fdm), await equipages(B)].map((x) => (x && x.id ? true : x)), [true, [T1, T2]]);
  await attendre(() => B.evaluate(async (c) => { const s = await import('./js/stockage.js'); return !!(await s.lireLog(c)); }, m.fdm.log));

  // B reste avec une vieille copie ; A change le FRET ; B rouvre : jamais la vieille copie par-dessus la récente
  await vieillir(B); await B.goto('about:blank');
  await A.click('#calque-zones [data-cle="fret"]'); await A.fill('#saisie-valeur', '250'); await A.click('#saisie-valider');
  await attendre(() => nas()[0].fret === '250');
  vieillirNas();
  { const R = FAUX_SYNC.registre(); for (const e of Object.values(R.elements)) e.rev = ++R.rev; }
  await B.goto(BASE); await pretes(B);
  verif('Vieille copie relue après la synchro : FRET récent gardé + équipages', [await attendre(async () => (await equipages(B)).filter(Boolean).length === 2 && nas().every((f) => f.equipage)), (await magasin(B)).fiches[0].fret, nas()[0].fret, nas().map((f) => f.equipage)], [true, '250', '250', [T1, T2]]);
  await B.waitForTimeout(2500); // tours suivants : plus rien à relire ni à envoyer
  const majs = nas().map((f) => f.maj); await B.reload(); await pretes(B); await B.waitForTimeout(2500);
  verif('Relue une seule fois', nas().map((f) => f.maj), majs);
  // Équipage seul reçu d'un autre appareil : pris sans message ; une vraie valeur changée : message comme avant
  const recevoir = async (o) => { const R = FAUX_SYNC.registre(); const e = Object.values(R.elements).find((x) => x.donnees && x.donnees.dep === 'PPPP'); Object.assign(e, { rev: ++R.rev, maj: Date.now(), donnees: { ...e.donnees, ...o } });
    await B.evaluate(() => window.dispatchEvent(new Event('focus'))); const [k, v] = Object.entries(o)[0]; await attendre(async () => (await magasin(B)).fiches[0][k] === v); await B.waitForTimeout(400);
    return B.evaluate(() => /remplacée par une version/.test(document.body.innerText)); };
  await B.evaluate(() => { document.querySelector('#btn-prec').click(); }); await B.waitForTimeout(300);
  verif('Équipage seul reçu : aucun message ; PAX reçu : message comme avant', [await recevoir({ equipage: 'ABC/DEF' }), await recevoir({ pax: '4' })], [false, true]);
  await recevoir({ equipage: T1 });
  await B.goto('about:blank');

  // ---------- FDM remplacée ; « Actualiser Fiche » ----------
  await A.waitForTimeout(1500);
  await A.setInputFiles('#choix-fichiers', await fausseFdm('fdm2.pdf', ['ABC', 'DEF', 'GHI', ''], ['PQR', 'DEF', 'STU', 'JKL']));
  verif('FDM réimportée : équipages mis à jour', [await attendre(async () => (await equipages(A))[1] === 'PQR/DEF/STU/JKL'), await equipages(A)], [true, ['ABC/DEF/GHI', 'PQR/DEF/STU/JKL']]);
  await A.evaluate(async () => { const s = await import('./js/stockage.js'); for (const f of await s.toutesLesFiches()) if (!f.type) await s.enregistrerFiche({ ...f, equipage: 'XXX' }); });
  await A.reload(); await pretes(A); await A.waitForTimeout(600);
  await A.click('#btn-fdm'); await A.waitForSelector('#visionneuse:not([hidden])'); await A.click('#vis-actualiser'); await A.click('#confirmer-oui');
  verif('« Actualiser Fiche » : équipages remis d’après la FDM', [await attendre(async () => (await equipages(A))[0] === 'ABC/DEF/GHI'), await equipages(A)], [true, ['ABC/DEF/GHI', 'PQR/DEF/STU/JKL']]);

  // ---------- Archive, export, import, reprise ----------
  await A.waitForTimeout(500);
  await menu(A, '#btn-archiver'); await A.waitForFunction(() => /Mission archivée/.test(document.getElementById('toast')?.textContent || ''), null, { timeout: 15000 });
  await menu(A, '#btn-archives'); await A.waitForSelector('.archive-exporter');
  const [dl] = await Promise.all([A.waitForEvent('download'), A.click('.archive-exporter')]);
  const texte = fs.readFileSync(await dl.path(), 'utf8');
  const lus = (l) => l.filter((x) => !x.type).sort((x, y) => x.dep.localeCompare(y.dep)).map((x) => x.equipage);
  verif('Export : équipages dans le fichier', lus(JSON.parse(texte).enregs), ['ABC/DEF/GHI', 'PQR/DEF/STU/JKL']);
  await A.click('#archives-fermer');
  FAUX_SYNC.remettre(); FAUX_ARCHIVES.remettre();
  const C = await contexte({ width: 820, height: 1180 }); // autre appareil, sans NAS
  await C.setInputFiles('#choix-fichiers', { name: 'Mission fictive.json', mimeType: 'application/json', buffer: Buffer.from(texte) });
  await C.waitForFunction(() => /Mission ajoutée/.test(document.getElementById('message').textContent), null, { timeout: 15000 });
  await C.waitForFunction(() => { const b = document.getElementById('bulle-message'); return !b || b.hidden || !b.offsetHeight || getComputedStyle(b).visibility === 'hidden' || getComputedStyle(b).opacity === '0'; }, null, { timeout: 15000 }); // la bulle recouvre la liste
  await menu(C, '#btn-archives'); await C.waitForSelector('#archives-liste li');
  await C.click('.archive-ouvrir');
  await C.waitForSelector('#bandeau-consultation:not([hidden])'); await C.click('#consultation-reprendre');
  if (await C.locator('#dlg-confirmer:not([hidden])').count()) await C.click('#confirmer-oui');
  verif('Import puis reprise de la mission : équipages gardés', [await attendre(async () => (await magasin(C)).fiches.length === 2), await equipages(C)], [true, ['ABC/DEF/GHI', 'PQR/DEF/STU/JKL']]);
  verif('Jamais le vrai NAS', vraiNas, 0);
  await nav.close(); srv.close();
  console.log(ko ? `\n${ko} KO` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
