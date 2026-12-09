// Test court F72 (v1.15) : réimport d'un PDF déjà importé, contenu un peu changé, nom de fichier quelconque.
// Un cas par type : LOG, FDM, CREW, FLYOPS, FUEL, GENDEC, W&B, DIVERS. Tous les PDF sont FICTIFS (2030, OACI inventés).
// Lancement : outils/nodew.sh tests/v115-reimport.test.cjs
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur } = require('./commun.cjs');
const { fabriquerFdm } = require('./fausse-fdm.cjs');
const { fabriquerFlyops, fabriquerFuel } = require('./faux-docs.cjs');
const { fabriquerGendec, fabriquerCrew } = require('./faux-vol.cjs');
const { fabriquerWb } = require('./faux-wb.cjs');

let ko = 0;
const verif = (nom, obtenu, attendu) => {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (!ok) ko++;
  console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`);
};
const fichier = (name, octets) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from(octets) });
async function fauxLog({ dep, arr, etd, eta, ete = '0h50m', dist = '260' }) {
  const d = await PDFLib.PDFDocument.create();
  const p = d.addPage([612, 792]);
  const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const t = (s, x, y) => p.drawText(s, { x, y, size: 9, font: f });
  t(`${dep} — ${arr} (Mar 11, 2030) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
  t('ETE', 18, 724); t(ete, 18, 712); t('Distance', 65, 724); t(`${dist}NM`, 65, 712);
  t('ETD', 246, 724); t(`${etd}Z`, 246, 712); t('ETA', 300, 724); t(`${eta}Z`, 300, 712);
  t('Altitude', 544, 724); t('FL170', 544, 712);
  return d.save();
}
async function fauxDivers(texte) {
  const d = await PDFLib.PDFDocument.create();
  const p = d.addPage([595, 842]);
  p.drawText(texte, { x: 60, y: 760, size: 12, font: await d.embedFont(PDFLib.StandardFonts.Helvetica) });
  return d.save();
}
const P = (date, dep, arr, villeDep) => ({ date, dep, arr, villeDep });
const fdm = (pil, obs) => fabriquerFdm(PDFLib, { numero: '00246/2030', date: '11/03/2030', etapes: [
  { dep: 'PPPP', arr: 'QQQQ', pil, obs, depart: '08:30', arrivee: '09:20' },
  { dep: 'QQQQ', arr: 'PPPP', pil, obs, depart: '10:00', arrivee: '10:50' }] });
const flyops = (version) => fabriquerFlyops(PDFLib, { book: 'Z.30.03.999.0', version, vols: [{ date: '11-03-30', dep: 'PPPP', etd: '08:30', eta: '09:20', arr: 'QQQQ' }] });
const fuel = (nom, eta = 'March 11, 2030 0920') => fabriquerFuel(PDFLib, { oaci: 'QQQQ', nom, eta, etd: 'March 11, 2030 1000' });

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch();
  const ctx = await nav.newContext({ viewport: { width: 1080, height: 810 }, hasTouch: true, serviceWorkers: 'block' });
  await ctx.clock.install({ time: new Date() });
  await ctx.route('**/*', (r) => (r.request().url().startsWith(BASE) ? r.continue() : r.abort()));
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { ko++; console.log('KO  erreur JavaScript :', e.message); });
  await pg.goto(BASE);
  await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });

  const pasLecture = () => pg.waitForFunction(() => !/^Lecture de/.test(document.getElementById('message').textContent), null, { timeout: 30000 });
  // Importe ; répond « Oui » / 1er bouton aux questions ; renvoie { questions, message }.
  async function importer(fichiers) {
    await pg.evaluate(() => { document.getElementById('message').textContent = 'Lecture de …'; });
    await pg.setInputFiles('#choix-fichiers', fichiers);
    let questions = 0;
    for (;;) {
      await pg.waitForFunction(() => !document.getElementById('dlg-confirmer').hidden || !document.getElementById('dlg-choix').hidden || !/^Lecture de/.test(document.getElementById('message').textContent), null, { timeout: 30000 });
      await pg.waitForTimeout(200);
      if (await pg.isVisible('#dlg-confirmer')) { questions++; await pg.tap('#confirmer-oui'); } else if (await pg.isVisible('#dlg-choix')) { questions++; await pg.tap('#choix-boutons .bouton:not(.bouton-fermer)'); } else break;
      await pg.waitForTimeout(300);
    }
    await pasLecture();
    return { questions, message: await pg.textContent('#message') };
  }
  const base = () => pg.evaluate(() => new Promise((ok) => {
    const r = indexedDB.open('fiche-suivi-vol');
    r.onsuccess = () => { const q = r.result.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => { ok(q.result); r.result.close(); }; };
  }));
  const deType = async (t) => (await base()).filter((x) => x.type === t);

  // Situation de départ
  await importer([
    fichier('log aller.pdf', await fauxLog({ dep: 'PPPP', arr: 'QQQQ', etd: '0830', eta: '0920' })),
    fichier('log retour.pdf', await fauxLog({ dep: 'QQQQ', arr: 'PPPP', etd: '1000', eta: '1050' })),
    fichier('FDM.pdf', await fdm('KLM', 'MILAN 9Q')),
    fichier('GENDEC.pdf', await fabriquerGendec(PDFLib, [P('11/03/2030', 'PPPP', 'QQQQ', 'VILLE UN'), P('11/03/2030', 'QQQQ', 'PPPP', 'VILLE DEUX')])),
    fichier('CREW.pdf', await fabriquerCrew(PDFLib, [P('11/03/2030', 'PPPP', 'QQQQ', 'VILLE UN')])),
    fichier('Order.pdf', await fuel('Ville A')),
    fichier('FLYOPS.pdf', await flyops(2)),
    fichier('W&B.pdf', await fabriquerWb(PDFLib, { dep: 'PPPP', arr: 'QQQQ', vol: 1, date: '11/03/2030', revision: 1 })),
    fichier('notes equipe.pdf', await fauxDivers('Version 1')),
  ]);
  const fiches = async () => (await base()).filter((x) => !x.type).sort((a, b) => a.etd.localeCompare(b.etd));
  verif('Départ : 2 fiches, 1 FDM, 2 GENDEC, 1 CREW, 1 FUEL, 1 FLYOPS, 1 W&B, 1 DIVERS',
    [(await fiches()).length, ...await Promise.all(['fdm', 'gendec', 'crew', 'fuel', 'flyops', 'wb', 'divers'].map(async (t) => (await deType(t)).length))], [2, 1, 2, 1, 1, 1, 1, 1]);

  // LOG : F16 gardé (liste des changements + confirmation) ; ce qui est tapé reste
  const f0 = (await fiches())[0];
  await pg.evaluate(() => { const p = document.getElementById('btn-prec'); while (!p.disabled) p.click(); });
  await pg.tap('#calque-zones rect[data-cle="pax"]'); await pg.fill('#saisie-valeur', '23'); await pg.tap('#saisie-valider');
  await pg.waitForTimeout(300);
  let r = await importer([fichier('autre nom.pdf', await fauxLog({ dep: 'PPPP', arr: 'QQQQ', etd: '0830', eta: '0920', dist: '275' }))]);
  const f1 = (await fiches())[0];
  verif('LOG : une question (liste des changements), fiche mise à jour, PAX tapé gardé, pas de doublon', [r.questions, f1.id === f0.id, f1.nm, f1.pax, (await fiches()).length], [1, true, '275', '23', 2]);

  // FDM : remplacée sans question ; valeurs auto mises à jour, indicatif corrigé à la main gardé
  await pg.evaluate(() => { document.getElementById('btn-suiv').click(); });
  await pg.tap('#calque-zones rect[data-cle="indicatif"]'); await pg.fill('#saisie-valeur', '5X'); await pg.tap('#saisie-valider');
  await pg.waitForTimeout(300);
  r = await importer([fichier('FDM corrigée.pdf', await fdm('NOP', 'MILAN 7K'))]);
  const [a, b] = await fiches();
  verif('FDM : remplacée sans question, une seule, message', [r.questions, (await deType('fdm')).length, /FDM du 11\/03 remplacée/.test(r.message)], [0, 1, true]);
  verif('FDM : copilote et MILAN mis à jour ; indicatif tapé à la main gardé', [a.carnet && a.carnet.copi, b.carnet && b.carnet.copi, a.indicatif, b.indicatif], ['NOP', 'NOP', '7K', '5X']);

  // GENDEC et CREW : remplacés sans question
  r = await importer([fichier('GENDEC v2.pdf', await fabriquerGendec(PDFLib, [P('11/03/2030', 'PPPP', 'QQQQ', 'VILLE UN BIS'), P('11/03/2030', 'QQQQ', 'PPPP', 'VILLE DEUX')]))]);
  verif('GENDEC : remplacée sans question, pas de doublon, message', [r.questions, (await deType('gendec')).length, /GENDEC PPPP-QQQQ du 11\/03 remplacée/.test(r.message), (await deType('gendec')).find((x) => x.dep === 'PPPP').nom], [0, 2, true, 'GENDEC PPPP-QQQQ 11-03-2030.pdf']);
  r = await importer([fichier('crew modifié.pdf', await fabriquerCrew(PDFLib, [P('11/03/2030', 'PPPP', 'QQQQ', 'VILLE UN TER')]))]);
  verif('CREW : remplacé sans question, pas de doublon, message', [r.questions, (await deType('crew')).length, /CREW PPPP-QQQQ du 11\/03 remplacé/.test(r.message)], [0, 1, true]);

  // FUEL : même escale, mêmes heures (contenu changé) puis ETA changée (même ETD) : remplacé
  r = await importer([fichier('Order (1).pdf', await fuel('Ville B'))]);
  verif('FUEL : contenu changé : remplacé sans question', [r.questions, (await deType('fuel')).length, (await deType('fuel'))[0].nom, /FUEL QQQQ .* remplacé/.test(r.message)], [0, 1, 'Order (1).pdf', true]);
  r = await importer([fichier('Order (2).pdf', await fuel('Ville B', 'March 11, 2030 0925'))]);
  verif('FUEL : ETA changée, même ETD : remplace (pas de deuxième FUEL)', [r.questions, (await deType('fuel')).length, (await deType('fuel'))[0].eta], [0, 1, '2030-03-11T09:25']);

  // FLYOPS : plus récente remplace ; plus ancienne ignorée
  r = await importer([fichier('FLYOPS v3.pdf', await flyops(3))]);
  verif('FLYOPS : V3 remplace la V2', [r.questions, (await deType('flyops')).length, (await deType('flyops'))[0].version, /remplace la V2/.test(r.message)], [0, 1, 3, true]);
  r = await importer([fichier('FLYOPS vieux.pdf', await flyops(1))]);
  verif('FLYOPS : V1 plus ancienne : ne remplace pas la V3, message', [r.questions, (await deType('flyops'))[0].version, /V1 ignorée : la V3, plus récente, est gardée/.test(r.message)], [0, 3, true]);

  // W&B : révision remplace
  r = await importer([fichier('wb rev 2.pdf', await fabriquerWb(PDFLib, { dep: 'PPPP', arr: 'QQQQ', vol: 1, date: '11/03/2030', revision: 2 }))]);
  verif('W&B : révision remplace, message', [r.questions, (await deType('wb')).length, (await deType('wb'))[0].nom, /W&B PPPP-QQQQ du 11\/03 remplacée/.test(r.message)], [0, 1, 'wb rev 2.pdf', true]);

  // DIVERS : même nom (contenu changé) : remplacé ; contenu identique sous un autre nom : déjà importé
  const v2 = await fauxDivers('Version 2');
  r = await importer([fichier('notes equipe.pdf', v2)]);
  verif('DIVERS : même nom, contenu changé : remplacé, un seul', [(await deType('divers')).length, /DIVERS notes equipe.pdf remplacé/.test(r.message)], [1, true]);
  r = await importer([fichier('copie renommée.pdf', v2)]);
  verif('DIVERS : même contenu, autre nom : pas de deuxième exemplaire', [(await deType('divers')).length, /Déjà importé : DIVERS/.test(r.message)], [1, true]);

  await nav.close();
  srv.close();
  console.log(ko ? `\n${ko} KO` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
