// Test ciblé et COURT de la v1.48 (aspect à l'écran) : F148 / F150 fenêtres de saisie, F149 Refuelling bleu clair, P1 netteté,
// P2 feuille posée, P3 barre du haut, P4 retour au toucher et liserés, P6 glissement. Valeurs INVENTÉES.
// Lancement : outils/nodew.sh tests/v148.test.cjs [fenetres,pdf,ecran,glisse] (parties indépendantes, à lancer en parallèle)
// Partie « pdf » : ANCIEN_V147 = dossier de la v1.47 (WSLENV=ANCIEN_V147/p) pour comparer les PDF pixel par pixel.
const fs = require('node:fs');
const path = require('node:path');
const { webkit, demarrerServeur, rendrePdf, decouperPng, RACINE } = require('./commun.cjs');
const { fauxLog } = require('./faux-log.cjs');

let ko = 0;
const verif = (nom, obtenu, attendu) => {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (!ok) ko++;
  console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`);
};
const SORTIES = path.join(RACINE, 'tests', 'sorties');
const cap = (n) => path.join(SORTIES, `v148-${n}.png`);
const L = { format: 'fr', fl: 250, nm: 327, ete: '1h01m', etape: 1046, deg: 370, min: 1975, total: 2024, att: 878, alts: [{ code: 'RRRR', dist: 41, used: 205 }] };
const ET = [['PPPP', 'QQQQ', '0800'], ['QQQQ', 'RRRR', '1000'], ['RRRR', 'PPPP', '1200']];
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const VERT = 'rgb(40, 167, 69)', BLANC = 'rgb(255, 255, 255)';
const ROUGE = ['rgb(163, 21, 21)', 'rgb(253, 234, 234)', 'rgb(217, 45, 45)'], ORANGE = ['rgb(154, 74, 0)', 'rgb(255, 241, 222)', 'rgb(240, 138, 0)'];

(async () => {
  fs.mkdirSync(SORTIES, { recursive: true });
  const srv = await demarrerServeur(); const base = (s) => `http://127.0.0.1:${s.address().port}/`;
  const nav = await webkit.launch(); let vraiNas = 0;
  const logs = await Promise.all(ET.map(([dep, arr, etd], i) => fauxLog(`l${i}.pdf`, { ...L, dep, arr, etd, etaZ: '1501' })));
  const appareil = async (o = {}, adresse = base(srv)) => {
    const viewport = o.viewport || { width: 1080, height: 810 };
    const c = await nav.newContext({ viewport, screen: viewport, deviceScaleFactor: 2, serviceWorkers: 'block', acceptDownloads: true, ...o });
    await c.route('https://grisonb.synology.me/**', (r) => { vraiNas++; r.abort(); });
    const pg = await c.newPage(); pg.setDefaultTimeout(10000);
    pg.on('pageerror', (e) => { ko++; console.log('KO  erreur JS :', e.message); });
    await pg.goto(adresse); await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
    await pg.setInputFiles('#choix-fichiers', logs);
    await pg.waitForFunction(() => document.getElementById('indication').textContent.endsWith('/ 3')); await pause(600);
    await pg.evaluate(() => { document.getElementById('bulle-message').hidden = true; });
    while (await pg.isEnabled('#btn-prec')) await pg.click('#btn-prec');
    return pg;
  };
  const case_ = (cle) => `#calque-zones [data-cle="${cle}"]`;
  const saisir = async (pg, cle, v) => { await pg.click(case_(cle)); await pg.fill('#saisie-valeur', v); await pg.click('#saisie-valider'); await pause(200); };
  const boutons = (pg, boite) => pg.evaluate((b) => [...document.querySelectorAll(`${b} .boutons-saisie button`)].map((x) => { const c = getComputedStyle(x), r = x.getBoundingClientRect(); return [x.textContent, c.color, c.backgroundColor, c.borderTopColor, c.borderTopWidth, r.height, c.fontSize]; }), boite);
  const TROIS = [['Effacer', ...ROUGE, '2px', 48, '16px'], ['Annuler', ...ORANGE, '2px', 48, '16px'], ['Valider', BLANC, VERT, VERT, '2px', 48, '16px']];
  const pdf = async (pg, nom, adresse) => {
    await pg.click('#btn-menu'); await pg.click('#btn-pdf'); await pg.waitForSelector('#dlg-pdf:not([hidden])', { timeout: 20000 });
    const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('#pdf-telecharger')]);
    const p = path.join(SORTIES, `v148-${nom}.pdf`); await dl.saveAs(p); if (await pg.isVisible('#pdf-fermer')) await pg.click('#pdf-fermer');
    await rendrePdf(nav, adresse, fs.readFileSync(p), cap(nom), 1, 3);
    return cap(nom);
  };
  const liseres = (pg) => pg.evaluate(() => [...document.querySelectorAll('#calque-manquants .a-taper')].map((x) => x.dataset.cle));

  const PARTIES = {
    async fenetres() { // F148, F150
      const A = await appareil();
      for (const [cle, titre, largeur, nom] of [['etd', 'Heure de départ UTC', 150, 'heure'], ['pax', 'PAX (nombre de passagers)', 116, 'pax'], ['fret', 'FRET (kg, ex. 40 + 250)', 250, 'fret'], ['dep', 'Départ (OACI)', 150, 'oaci'], ['miniCode', 'Mini décollage pour (OACI)', 150, 'mini'], ['fdm', 'Numéro de FDM', 180, 'fdm'], ['date', 'Date du vol', 210, 'date'], ['slot1', 'SLOT', 150, 'slot']]) {
        await A.click(case_(cle)); await pause(350);
        const m = await A.evaluate(() => { const i = document.getElementById('saisie-valeur'), d = document.getElementById('form-saisie').getBoundingClientRect(), r = i.getBoundingClientRect(), p = document.getElementById('saisie-plus'), h = document.querySelector('#form-saisie h2'), c = getComputedStyle(h); const droite = p.hidden ? r.right : p.getBoundingClientRect().right; return { titre: [h.textContent, c.textAlign, c.color, +c.fontWeight >= 700], largeur: r.width, centre: Math.abs((r.left + droite) / 2 - (d.left + d.right) / 2) < 1, tient: i.scrollWidth <= i.clientWidth, focus: document.activeElement === i }; });
        verif(`${nom} : titre, largeur, centrée, texte entier, clavier prêt`, m, { titre: [titre, 'center', 'rgb(11, 42, 138)', true], largeur, centre: true, tient: true, focus: true });
        verif(`${nom} : 3 boutons`, await boutons(A, '#form-saisie'), TROIS);
        if (['etd', 'pax', 'fret', 'slot1'].includes(cle)) await A.screenshot({ path: cap(`fenetre-${nom}`) });
        await A.click('#saisie-annuler');
      }
      await A.click(case_('fuelTO')); await pause(350);
      verif('carburant : 3 boutons', await boutons(A, '#fuel-split-modal'), TROIS);
      verif('carburant : titre, G, D, TOTAL', await A.evaluate(() => { const c = document.querySelector('.fuel-split-modal-content'), d = c.getBoundingClientRect(), l = (i) => document.getElementById(i).getBoundingClientRect(); const t = l('fuel-split-total'); return [document.getElementById('fuel-split-libelle').textContent, l('fuel-split-left').width, l('fuel-split-right').width, t.width, Math.abs(t.left + t.right - d.left - d.right) < 2, c.scrollHeight <= c.clientHeight]; }), ['Carburant au décollage (kg)', 116, 116, 130, true, true]);
      await A.screenshot({ path: cap('fenetre-carburant') }); await A.fill('#fuel-split-left', '900'); await A.fill('#fuel-split-right', '950'); verif('G + D', await A.inputValue('#fuel-split-total'), '1850');
      await A.click('#fuel-split-clear-btn'); verif('Effacer', await A.inputValue('#fuel-split-total'), ''); await A.click('#fuel-split-cancel-btn');
      await saisir(A, 'slot1', '0815'); await A.click(case_('slot1')); await A.click('#saisie-effacer'); await A.click('#saisie-valider'); await pause(200);
      verif('SLOT : Effacer puis Valider vide la case', await A.locator('#calque-textes [data-cle="slot1"]').count(), 0);
      const T = await appareil({ viewport: { width: 360, height: 740 } }); await T.click(case_('fret'), { force: true }); await pause(300);
      verif('Téléphone 360 : rien ne dépasse', await T.evaluate(() => { const d = document.getElementById('form-saisie'); return d.scrollWidth <= d.clientWidth; }), true); await T.screenshot({ path: cap('fenetre-telephone') });
    },
    async pdf() { // F149, PDF identique à la v1.47
      const A = await appareil(); const remplir = async (pg) => { await saisir(pg, 'pax', '12'); await saisir(pg, 'blocDep', '0805'); };
      await remplir(A); const sans = await pdf(A, 'pdf-sans', base(srv));
      const plein = async (pg) => { await pg.click(case_('fuelTO')); await pg.check('#fuel-refuelling'); await pg.click('#fuel-split-validate-btn'); await pause(300); };
      await plein(A); const avec = await pdf(A, 'pdf-avec', base(srv));
      verif('Écran : ovale et texte bleu clair, épaisseur et taille inchangées', await A.evaluate(() => { const e = document.querySelector('#calque-formes [data-cle="refuelling"]'), t = document.querySelector('#calque-textes [data-cle="refuelling"]'); return [e.getAttribute('stroke'), t.getAttribute('fill'), t.textContent, e.getAttribute('rx')]; }), ['#1e9be0', '#1e9be0', 'REFUELLING', '67.9']);
      const compte = async (f) => { const c = await nav.newPage(); const n = await c.evaluate(async (b) => { const i = new Image(); i.src = `data:image/png;base64,${b}`; await i.decode(); const k = document.createElement('canvas'); k.width = i.width; k.height = i.height; const g = k.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, k.width, k.height).data; let v = 0; for (let j = 0; j < d.length; j += 4) if (Math.abs(d[j] - 30) < 6 && Math.abs(d[j + 1] - 155) < 6 && Math.abs(d[j + 2] - 224) < 6) v++; return v; }, fs.readFileSync(f).toString('base64')); await c.close(); return n; };
      verif('PDF : pixels bleu clair (avec, sans)', [await compte(avec) > 500, await compte(sans)], [true, 0]);
      await decouperPng(nav, avec, cap('pdf-refuelling'), 0.36, 0.36, 0.14, 0.24);
      await A.locator('#scene').screenshot({ path: cap('refuelling-ecran') });
      if (!process.env.ANCIEN_V147) { ko++; console.log('KO  ANCIEN_V147 manquant'); return; }
      const vieux = await demarrerServeur(path.normalize(process.env.ANCIEN_V147)); const B = await appareil({}, base(vieux));
      verif('Ancienne version servie', await B.textContent('#version'), 'v1.47');
      await remplir(B); const ref = await pdf(B, 'pdf-v147', base(srv));
      verif('PDF sans refuelling identique à la v1.47 (tous les pixels)', fs.readFileSync(sans).equals(fs.readFileSync(ref)), true);
      const flux = (f) => fs.readFileSync(f.replace('.png', '.pdf')).length; verif('… même taille de fichier', flux(sans) === flux(ref), true);
      vieux.close();
    },
    async ecran() { // P1, P2, P3, P4
      const A = await appareil(); await A.waitForSelector('#fiche[data-net]'); await pause(200);
      verif('P1 : fond redessiné, 1 pixel du dessin = 1 pixel de l’écran', await A.evaluate(async () => { const i = document.querySelector('#fiche > .fond-net'), r = i.getBoundingClientRect(); const im = new Image(); im.src = i.getAttribute('href'); await im.decode(); const p = (v) => Math.abs(v * 2 - Math.round(v * 2)) < 0.03; return [Math.abs(im.width - r.width * 2) < 0.1, Math.abs(im.height - r.height * 2) < 0.1, p(r.x), p(r.y), document.querySelectorAll('.decalage .fond-net').length === document.querySelectorAll('.decalage').length]; }), [true, true, true, true, true]);
      const place = (pg) => pg.evaluate(() => ['#page', '#fond-notes', '#trait-bas', '#navigation'].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); }));
      verif('P2 : page, notes, trait, barre : mêmes places que la v1.47 ; fiche entière visible', [await place(A), await A.evaluate(() => document.getElementById('trait-bas').getBoundingClientRect().bottom <= innerHeight)], [[[13, 63, 1055, 1383], [13, 808, 1055, 638], [13, 808, 1055, 2], [0, 0, 1080, 57]], true]);
      const feuille = (pg) => pg.evaluate(() => [document.querySelector('#fiche > image').getAttribute('clip-path'), getComputedStyle(document.getElementById('ombre-fiche')).display, getComputedStyle(document.getElementById('scene')).backgroundColor, getComputedStyle(document.getElementById('page')).boxShadow !== 'none']);
      verif('P2 : coins, ombre, fond gris', await feuille(A), ['url(#coins-fiche)', 'block', 'rgb(223, 229, 236)', false]);
      const st = (id) => A.evaluate((i) => { const b = document.getElementById(i), c = getComputedStyle(b); return [c.color, c.backgroundColor, c.borderTopStyle, c.fontSize, c.fontWeight, b.offsetHeight]; }, id);
      verif('P3 : présent', await st('btn-log'), ['rgb(11, 42, 138)', BLANC, 'solid', '16px', '700', 48]);
      verif('P3 : absent', await st('btn-fdm'), ['rgb(125, 133, 150)', 'rgb(236, 238, 242)', 'dashed', '16px', '700', 48]);
      verif('P3 : flèches, corbeille et menu carrés', await A.evaluate(() => ['btn-prec', 'btn-suiv', 'btn-supprimer', 'btn-menu'].every((i) => document.getElementById(i).offsetWidth === 48 && document.getElementById(i).offsetHeight === 48)), true);
      await A.click('#btn-log'); await A.waitForSelector('#visionneuse:not([hidden])'); verif('P3 : ouvert', (await st('btn-log')).slice(0, 2), [BLANC, 'rgb(11, 42, 138)']);
      await pause(1700); verif('… tant que le document est ouvert', (await st('btn-log'))[1], 'rgb(11, 42, 138)'); await A.click('#vis-fermer'); await pause(400); verif('… puis redevient blanc', (await st('btn-log'))[1], BLANC);
      verif('P4 : liseré des cases vides (étape et mini remplis)', await liseres(A), ['pax', 'fret']);
      await saisir(A, 'miniCode', ''); await A.click(case_('miniKg')); await A.click('#fuel-split-clear-btn'); await A.click('#fuel-split-validate-btn'); await pause(200);
      verif('P4 : mini décollage vidé', await liseres(A), ['pax', 'fret', 'miniKg', 'miniCode']); await A.screenshot({ path: cap('ecran-paysage') });
      await saisir(A, 'pax', '0'); await saisir(A, 'fret', '250'); verif('P4 : disparaît une fois rempli', await liseres(A), ['miniKg', 'miniCode']);
      const r = await A.locator(case_('eta')).boundingBox(); await A.mouse.move(r.x + 30, r.y + 20); await A.mouse.down();
      const eclat = () => A.evaluate(() => document.querySelectorAll('#calque-eclat .eclat').length); verif('P4 : éclairée au contact, fenêtre pas encore ouverte', [await eclat(), await A.isVisible('#dlg-saisie')], [2, false]);
      await A.evaluate(() => { const g = document.getElementById('calque-eclat'); window.__eclat = g.innerHTML; }); await pause(400); verif('… éteinte ensuite', await eclat(), 0);
      await A.evaluate(() => { document.getElementById('calque-eclat').innerHTML = window.__eclat; }); await A.screenshot({ path: cap('toucher') }); await A.evaluate(() => document.getElementById('calque-eclat').replaceChildren()); await A.mouse.up(); await A.click('#saisie-annuler');
      await A.mouse.move(r.x + 30, r.y + 20); await A.mouse.down(); await A.mouse.move(r.x + 30, r.y - 20); verif('P4 : le doigt glisse : éteinte', await eclat(), 0); await A.mouse.up();
      await A.evaluate(async () => (await import('./js/zoom-fiche.js')).zoomer(3)); await A.waitForFunction(() => +document.getElementById('fiche').dataset.net > 6).catch(() => {}); verif('P1 : zoom 300 % toujours net', await A.evaluate(() => +document.getElementById('fiche').dataset.net > 6), true);
      const T = await appareil({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 3 });
      verif('Téléphone : page, notes, trait, barre comme la v1.47', (await place(T)).slice(0, 2).concat([(await place(T))[3]]), [[8, 105, 374, 529], [8, 390, 374, 244], [0, 0, 390, 99]].map((x) => x));
      verif('Téléphone : ni coins, ni ombre ajoutée, fond inchangé', await feuille(T), [null, 'none', 'rgba(0, 0, 0, 0)', true]); await T.screenshot({ path: cap('telephone') });
      const S = await appareil({ colorScheme: 'dark' }); await pause(800); await S.screenshot({ path: cap('sombre') });
      const P = await appareil({ viewport: { width: 810, height: 1080 } }); await pause(600); await P.screenshot({ path: cap('ecran-portrait') }); verif('iPad portrait : la page garde sa largeur', (await place(P))[0].filter((_, i) => i !== 1), [8, 794, 1123]);
    },
    async glisse() { // P6
      const A = await appareil(); await pause(700);
      const etat = () => A.evaluate(() => { const p = document.getElementById('page').getAnimations(), c = document.querySelectorAll('.page-sortante'); return [document.getElementById('indication').textContent, p.length ? p[0].effect.getTiming().duration : 0, c.length]; });
      const clic = (id) => A.evaluate((i) => document.getElementById(i).click(), id);
      await clic('btn-suiv'); verif('Flèche : étape changée, glissement de 0,25 s', await etat(), ['Étape 2 / 3', 250, 1]);
      await pause(1200); verif('… terminé, copie retirée', await etat(), ['Étape 2 / 3', 0, 0]);
      await clic('btn-suiv');
      verif('Sens : la nouvelle arrive de droite, l’ancienne part à gauche ; pas d’identifiant en double', await A.evaluate(async () => { const p = document.getElementById('page'), c = document.querySelector('.page-sortante'), a = [p.getAnimations()[0], c.getAnimations()[0]]; for (const x of a) { x.pause(); x.currentTime = 80; } for (const x of a) x.effect.updateTiming({ duration: 1e5 }); await new Promise((ok) => setTimeout(ok, 500)); for (const x of a) { x.pause(); x.currentTime = 32000; } const X = (e) => e.getBoundingClientRect().x; const ids = [...document.querySelectorAll('[id]')].map((e) => e.id); return [X(p) > 100, X(c) < -100, ids.length === new Set(ids).size, document.getElementById('scene').scrollLeft]; }), [true, true, true, 0]);
      await A.screenshot({ path: cap('glissement') });
      await clic('btn-prec'); await clic('btn-prec'); verif('Appuis rapides : dernière étape demandée, une seule copie', await etat(), ['Étape 1 / 3', 250, 1]); await pause(1200);
      const balayer = async (dx) => { await A.mouse.move(540, 500); await A.mouse.down(); await A.mouse.move(540 + dx / 2, 503, { steps: 3 }); await A.mouse.move(540 + dx, 505, { steps: 3 }); await A.mouse.up(); };
      await balayer(-200); verif('Balayage à gauche', (await etat())[0], 'Étape 2 / 3'); await pause(1200); verif('… rien n’est resté, aucune fenêtre', [await etat(), await A.isVisible('#dlg-saisie')], [['Étape 2 / 3', 0, 0], false]);
      await balayer(200); await pause(1200); verif('Balayage à droite', await etat(), ['Étape 1 / 3', 0, 0]);
      await A.click(case_('pax')); verif('Case touchée après le glissement', await A.isVisible('#dlg-saisie'), true); await A.click('#saisie-annuler');
      const t = await A.evaluate(() => new Promise((ok) => { document.getElementById('btn-suiv').click(); const d = []; let av = performance.now(); const pas = (x) => { d.push(x - av); av = x; if (document.querySelector('.page-sortante')) requestAnimationFrame(pas); else ok(d.map(Math.round).join(' ')); }; requestAnimationFrame(pas); })); console.log(`     (PC) durée des images pendant le glissement (ms) : ${t}`);
      for (let i = 0; i < 2; i++) { await clic('btn-suiv'); await pause(350); } verif('Dernière étape puis Récapitulatif', await A.textContent('#indication'), 'Récapitulatif');
      const R = await appareil({ reducedMotion: 'reduce' }); await R.evaluate(() => document.getElementById('btn-suiv').click());
      verif('« Réduire les animations » : aucun glissement', await R.evaluate(() => [document.getElementById('indication').textContent, document.getElementById('page').getAnimations().length, document.querySelectorAll('.page-sortante').length]), ['Étape 2 / 3', 0, 0]);
    },
  };
  for (const p of (process.argv[2] || Object.keys(PARTIES).join(',')).split(',')) { console.log(`--- ${p}`); try { await PARTIES[p](); } catch (e) { ko++; console.log(`KO  ${p} : ${e.stack.slice(0, 900)}`); } }
  verif('Aucun appel au vrai NAS', vraiNas, 0);
  console.log(ko ? `${ko} KO` : 'TOUT OK');
  await nav.close(); srv.close(); process.exit(ko ? 1 : 0);
})();
