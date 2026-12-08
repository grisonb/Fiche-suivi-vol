// Tests WebKit de la synchro entre appareils (F23), de l'écran de téléphone et des couleurs de la barre (F25).
// Faux NAS local seulement (tests/commun.cjs) ; avec VRAI_SYNC=http://127.0.0.1:port, les demandes de synchro sont
// relayées au vrai fiche-sync.php lancé en local (données temporaires). Logs FICTIFS, dates en 2030.
// Lancement : outils/nodew.sh tests/synchro.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const { webkit, demarrerServeur, RACINE, FAUX_NAS, FAUX_SYNC } = require('./commun.cjs');

const SORTIES = path.join(RACINE, 'tests', 'sorties');
fs.mkdirSync(SORTIES, { recursive: true });
let ko = 0;
const verif = (nom, obtenu, attendu) => {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (!ok) ko++;
  console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`);
};
const vrai = (nom, cond, detail = '') => verif(nom + (detail ? ` [${detail}]` : ''), !!cond, true);
const UA_IPAD = 'Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1';
const UA_ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36';
const IPAD = { viewport: { width: 1080, height: 810 }, deviceScaleFactor: 2, hasTouch: true, userAgent: UA_IPAD };
const TEL = { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: UA_ANDROID };

const textes = (pg) => pg.evaluate(() => {
  const r = {};
  for (const t of document.querySelectorAll('#calque-textes text')) { const k = t.dataset.cle; r[k] = r[k] ? r[k] + '|' + t.textContent : t.textContent; }
  return r;
});
const indication = (pg) => pg.textContent('#indication');
async function saisir(pg, cle, valeur) {
  await pg.$eval(`#calque-zones rect[data-cle="${cle}"]`, (r) => r.scrollIntoView({ block: 'center' }));
  await pg.tap(`#calque-zones rect[data-cle="${cle}"]`);
  await pg.waitForSelector('#dlg-saisie:not([hidden])');
  await pg.fill('#saisie-valeur', valeur);
  await pg.tap('#saisie-valider');
  await pg.waitForSelector('#dlg-saisie', { state: 'hidden', timeout: 3000 });
}
async function fauxLog(pg, { dep, arr, date, etd, pages = 1 }) {
  const b64 = await pg.evaluate(async ({ dep, arr, date, etd, pages }) => {
    const { PDFDocument, StandardFonts } = window.PDFLib;
    const d = await PDFDocument.create();
    const p = d.addPage([612, 792]);
    const f = await d.embedFont(StandardFonts.Helvetica);
    const t = (s, x, y) => p.drawText(s, { x, y, size: 9, font: f });
    t(`${dep} — ${arr} (${date}) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
    t('ETE', 18, 724); t('0h50m', 18, 712);
    t('Distance', 65, 724); t('260NM', 65, 712);
    t('ETD', 246, 724); t(`${etd}Z`, 246, 712);
    t('Altitude', 544, 724); t('FL170', 544, 712);
    for (let k = 2; k <= pages; k++) d.addPage([612, 792]).drawText(`Log fictif - page ${k}`, { x: 60, y: 700, size: 28, font: f });
    return btoa(String.fromCharCode(...await d.save()));
  }, { dep, arr, date, etd, pages });
  return { name: `log-fictif-${dep}-${arr}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(b64, 'base64') };
}
// Note : appui long sur la zone des notes (unités 827), puis texte tapé.
async function note(pg, x, y, texte) {
  const p = await pg.evaluate(([x, y]) => {
    const svg = document.getElementById('fiche');
    const scene = document.getElementById('scene');
    let q = svg.createSVGPoint(); q.x = x; q.y = y; q = q.matrixTransform(svg.getScreenCTM());
    const r = scene.getBoundingClientRect();
    if (q.y < r.top + 40 || q.y > r.bottom - 40) { scene.scrollTop += q.y - (r.top + r.height / 2); q = svg.createSVGPoint(); q.x = x; q.y = y; q = q.matrixTransform(svg.getScreenCTM()); }
    return { x: q.x, y: q.y };
  }, [x, y]);
  await pg.mouse.move(p.x, p.y); await pg.mouse.down(); await pg.waitForTimeout(650); await pg.mouse.up();
  await pg.waitForSelector('.editeur-note');
  await pg.keyboard.type(texte);
  await pg.click('#note-termine');
  await pg.waitForTimeout(300);
}
const notes = (pg) => pg.$$eval('#calque-notes text', (ts) => ts.map((t) => t.textContent).join(' '));
const base = (pg) => pg.evaluate(() => new Promise((ok) => {
  const r = indexedDB.open('fiche-suivi-vol');
  r.onsuccess = () => {
    const db = r.result; const tx = db.transaction(['fiches', 'logs']);
    const qf = tx.objectStore('fiches').getAll(); const ql = tx.objectStore('logs').getAllKeys();
    tx.oncomplete = () => { ok({ fiches: qf.result, logs: ql.result }); db.close(); };
  };
}));
const etatSync = (pg) => pg.evaluate(() => JSON.parse(localStorage.getItem('fsv-synchro') || '{}'));
// Une synchro complète, lancée après ce moment (événement « online » : synchro 0,3 s après).
async function synchroniser(pg) {
  const d0 = await pg.evaluate(() => +(document.documentElement.dataset.synchroDebuts || 0));
  await pg.evaluate(() => window.dispatchEvent(new Event('online')));
  const fini = await pg.waitForFunction((d0) => { const d = document.documentElement.dataset; return +(d.synchroDebuts || 0) > d0 && d.synchroFins === d.synchroDebuts; }, d0, { timeout: 30000 }).then(() => true).catch(() => false);
  if (!fini) { ko++; console.log('KO  synchro non terminée en 30 s', JSON.stringify(await pg.evaluate(() => ({ ...document.documentElement.dataset, etat: localStorage.getItem('fsv-synchro') })))); }
  await pg.waitForTimeout(150);
}
const voyant = (pg) => pg.$eval('#voyant-synchro', (v) => (v.hidden ? 'caché' : v.dataset.etat));
const requetes = (action) => FAUX_SYNC.requetes.filter((q) => q.action === action);

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch();
  console.log('WebKit', nav.version(), process.env.VRAI_SYNC ? '— synchro relayée au VRAI fiche-sync.php (local)' : '— faux NAS de synchro (JavaScript)');
  const exterieures = [];
  const images = [];
  FAUX_SYNC.remettre();
  const appareil = async (nom, options) => {
    const ctx = await nav.newContext({ ...options, serviceWorkers: 'block' });
    await ctx.route('**/*', (route) => {
      const u = route.request().url();
      if (u.startsWith(BASE) || u.startsWith('blob:') || u.startsWith('data:')) return route.continue();
      exterieures.push(u);
      return route.abort();
    });
    const pg = await ctx.newPage();
    pg.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`console (${nom}) :`, m.text()); });
    pg.on('pageerror', (e) => { ko++; console.log(`KO  erreur JavaScript (${nom}) :`, e.message); });
    pg.on('dialog', (d) => { ko++; console.log(`KO  fenêtre du navigateur (${nom}) :`, d.type()); d.dismiss(); });
    await pg.goto(BASE);
    await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
    return { ctx, pg };
  };
  const regler = async (pg, cle = FAUX_NAS.cle) => {
    // Réglages + connexion marquée « testée » (v1.9 : la synchro ne part qu'après un « Tester » réussi sur l'appareil)
    await pg.evaluate(async ([a, c]) => {
      localStorage.setItem('fsv-carnet-reglages', JSON.stringify({ adresse: a, cle: c }));
      // écrit sans prévenir la page (pas de synchro lancée avant le rechargement)
      localStorage.setItem('fsv-nas-acces', JSON.stringify({ teste: (await import('./js/carnet.js')).signatureReglages(a, c), refus: '' }));
    }, [BASE + 'faux-nas', cle]);
    await pg.reload();
    await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  };

  // ===== 1. Sans réglages : rien n'est envoyé =====
  const A = await appareil('iPad A', IPAD);
  const pA = A.pg;
  const log1 = await fauxLog(pA, { dep: 'TTTT', arr: 'UUUU', date: 'Mar 4, 2030', etd: '0710', pages: 2 });
  await pA.setInputFiles('#choix-fichiers', log1);
  await pA.waitForFunction(() => document.querySelector('#indication').textContent === 'Étape 1 / 1');
  await saisir(pA, 'pax', '5');
  await pA.waitForTimeout(5000); // au-delà du délai de synchro après une modification
  verif('Sans adresse du NAS ni clé : aucune demande de synchro, pas de voyant', [FAUX_SYNC.requetes.length, await voyant(pA)], [0, 'caché']);

  // ===== 2. Fiche créée sur A → apparaît sur B (saisies, notes, PDF) =====
  await regler(pA);
  await note(pA, 60, 700, 'Note fictive A');
  await synchroniser(pA);
  verif('A : synchronisée (voyant vert, file vide)', [await voyant(pA), Object.keys((await etatSync(pA)).attente || {}).length], ['ok', 0]);
  verif('A : PDF du log envoyé une fois', requetes('pdf-envoyer').length, 1);
  const B = await appareil('iPad B', IPAD);
  const pB = B.pg;
  await regler(pB);
  await synchroniser(pB);
  let tB = await textes(pB);
  verif('B : la fiche de A apparaît avec ses saisies et sa note', [await indication(pB), tB.dep, tB.arr, tB.pax, await notes(pB)], ['Étape 1 / 1', 'TTTT', 'UUUU', '5', 'Note fictive A']);
  let bB = await base(pB);
  verif('B : PDF du log reçu (même empreinte)', bB.logs, [bB.fiches[0].log]);
  await pB.tap('#btn-log');
  await pB.waitForSelector('#visionneuse-defile[data-pret="1"]', { timeout: 15000 });
  verif('B : LOG affiche le PDF reçu (2 pages)', await pB.$$eval('.vis-page', (x) => x.length), 2);
  await pB.tap('#vis-fermer');

  // ===== 3. Modification sur B → revient sur A =====
  await saisir(pB, 'fret', '60');
  await pB.tap('#btn-menu'); // v1.13 : Carnet de vol dans le menu ☰
  await pB.tap('#btn-carnet');
  await pB.waitForSelector('#dlg-carnet:not([hidden])');
  await pB.fill('#carnet-avion', '999');
  await pB.tap('#carnet-fermer');
  await synchroniser(pB);
  await synchroniser(pA);
  const tA = await textes(pA);
  const fA = (await base(pA)).fiches[0];
  verif('A : modification de B reçue (FRET, Carnet de vol)', [tA.fret, fA.carnet && fA.carnet.avion, tA.pax], ['60 kg', '999', '5']);
  vrai('A : message « remplacée par une version plus récente » dans la barre', /remplacée par une version plus récente venue d’un autre appareil/.test(await pA.textContent('#message')), await pA.textContent('#message'));
  verif('PDF toujours envoyé une seule fois (B ne le renvoie pas)', requetes('pdf-envoyer').length, 1);

  // ===== 4. Suppression pendant que B est hors ligne : la fiche ne revient pas =====
  await pA.setInputFiles('#choix-fichiers', await fauxLog(pA, { dep: 'VVVV', arr: 'WWWW', date: 'Mar 4, 2030', etd: '0930' }));
  await pA.waitForFunction(() => / 2$/.test(document.querySelector('#indication').textContent));
  await synchroniser(pA);
  await synchroniser(pB);
  verif('B : 2 fiches', await indication(pB), 'Étape 1 / 2');
  await B.ctx.setOffline(true);
  await pA.evaluate(() => { while (!document.querySelector('#btn-suiv').disabled) document.querySelector('#btn-suiv').click(); });
  await pA.tap('#btn-supprimer');
  await pA.tap('#corbeille-fiche'); // v1.10 : corbeille à trois choix
  await pA.tap('#confirmer-oui');
  await pA.waitForFunction(() => document.querySelector('#indication').textContent === 'Étape 1 / 1');
  await synchroniser(pA);
  await pB.evaluate(() => { while (!document.querySelector('#btn-prec').disabled) document.querySelector('#btn-prec').click(); });
  await saisir(pB, 'pax', '6'); // modifiée hors ligne
  await synchroniser(pB);
  verif('B hors ligne : saisie normale, voyant rouge, modification en file d’attente', [(await textes(pB)).pax, await voyant(pB), Object.keys((await etatSync(pB)).attente).length], ['6', 'injoignable', 1]);
  await B.ctx.setOffline(false);
  await synchroniser(pB);
  bB = await base(pB);
  verif('B de retour : fiche supprimée sur A effacée ici, modification hors ligne envoyée', [bB.fiches.map((f) => f.dep), bB.fiches[0].pax, await voyant(pB)], [['TTTT'], '6', 'ok']);
  await synchroniser(pA);
  const bA = await base(pA);
  verif('A : la fiche supprimée ne revient pas, la saisie de B arrive', [bA.fiches.map((f) => f.dep), bA.fiches[0].pax], [['TTTT'], '6']);
  verif('PDF du 2e log : effacé avec sa fiche sur les deux appareils', [bA.logs.length, bB.logs.length], [1, 1]);

  // ===== 5. NAS éteint : file d'attente, envoi au retour =====
  FAUX_SYNC.mode = 'eteint';
  const t0 = Date.now();
  await saisir(pA, 'pax', '7');
  const dureeSaisie = Date.now() - t0;
  await synchroniser(pA);
  verif('NAS éteint : saisie normale, voyant rouge, en file d’attente', [(await textes(pA)).pax, await voyant(pA), Object.keys((await etatSync(pA)).attente).length], ['7', 'injoignable', 1]);
  vrai('NAS éteint : la saisie n’attend pas le NAS', dureeSaisie < 3000, `${dureeSaisie} ms`);
  await pA.screenshot({ path: path.join(SORTIES, 'synchro-nas-eteint.png'), clip: { x: 0, y: 0, width: 1080, height: 70 } }); images.push('synchro-nas-eteint.png');
  FAUX_SYNC.mode = 'ok';
  await synchroniser(pA);
  await synchroniser(pB);
  verif('NAS de retour : envoi de la file, B reçoit', [await voyant(pA), (await textes(pB)).pax], ['ok', '7']);
  await pA.screenshot({ path: path.join(SORTIES, 'synchro-ok.png'), clip: { x: 0, y: 0, width: 1080, height: 70 } }); images.push('synchro-ok.png');

  // ===== 6. Clé fausse : message clair, rien de perdu =====
  await regler(pB, 'cle-fausse-fictive');
  await synchroniser(pB);
  const msgB = await pB.textContent('#message');
  await pB.screenshot({ path: path.join(SORTIES, 'synchro-cle-fausse.png'), clip: { x: 0, y: 0, width: 1080, height: 70 } }); images.push('synchro-cle-fausse.png');
  await saisir(pB, 'fret', '80');
  await synchroniser(pB);
  verif('Clé fausse : voyant rouge, message clair, saisie gardée en local', [await voyant(pB), /^Clé refusée : corrige-la dans ☰ Réglages puis touche Tester/.test(msgB), (await textes(pB)).fret, Object.keys((await etatSync(pB)).attente).length], ['refusee', true, '80 kg', 1]);
  await pB.tap('#voyant-synchro');
  vrai('Clé fausse : toucher le voyant redonne l’explication', /Clé refusée : corrige-la/.test(await pB.textContent('#message')), await pB.textContent('#message'));
  await regler(pB); // bonne clé remise : la saisie part
  await synchroniser(pB);
  await synchroniser(pA);
  verif('Bonne clé remise : la saisie gardée part et arrive sur A', [await voyant(pB), (await textes(pA)).fret], ['ok', '80 kg']);

  // ===== 7. Téléphone (412 × 915 puis paysage) : même fiche, utilisable =====
  const T = await appareil('téléphone', TEL);
  const pT = T.pg;
  await regler(pT);
  await synchroniser(pT);
  const geom = () => pT.evaluate(() => {
    const n = document.getElementById('navigation');
    const dans = [...n.children].filter((x) => !x.hidden && getComputedStyle(x).display !== 'none').every((x) => { const r = x.getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1; });
    const f = document.getElementById('fiche').getBoundingClientRect();
    return { debord: n.scrollWidth > n.clientWidth + 1, dans, page: document.documentElement.scrollWidth <= innerWidth + 1, ficheL: Math.round(f.width), l: innerWidth, barreH: Math.round(n.getBoundingClientRect().height) };
  });
  let g = await geom();
  verif('Téléphone portrait : fiche reçue du NAS', [await indication(pT), (await textes(pT)).fret], ['Étape 1 / 1', '80 kg']);
  vrai('Téléphone portrait : barre sans débordement, tous les boutons visibles, fiche à la largeur de l’écran', !g.debord && g.dans && g.page && g.ficheL <= g.l && g.ficheL >= g.l - 40, JSON.stringify(g));
  const tailles = await pT.$$eval('#navigation .bouton:not([hidden]), #navigation label.bouton', (bs) => bs.filter((b) => b.offsetParent).map((b) => Math.round(b.getBoundingClientRect().height)));
  vrai('Téléphone : boutons assez grands pour le doigt (≥ 40 px)', tailles.every((h) => h >= 40), JSON.stringify(tailles));
  await pT.screenshot({ path: path.join(SORTIES, 'telephone-portrait.png') }); images.push('telephone-portrait.png');
  await saisir(pT, 'pax', '8');
  const dlg = await pT.evaluate(() => { const r = document.querySelector('#dlg-saisie .dialogue, #dlg-saisie').getBoundingClientRect(); return r.right <= innerWidth + 1 && r.left >= -1; });
  verif('Téléphone : saisie d’une case (PAX) possible', [(await textes(pT)).pax, dlg], ['8', true]);
  await synchroniser(pT);
  await T.ctx.close();
  const T2 = await appareil('téléphone paysage', { ...TEL, viewport: { width: 915, height: 412 } });
  await regler(T2.pg);
  await synchroniser(T2.pg);
  const g2 = await T2.pg.evaluate(() => { const n = document.getElementById('navigation'); return { debord: n.scrollWidth > n.clientWidth + 1, page: document.documentElement.scrollWidth <= innerWidth + 1, pax: [...document.querySelectorAll('#calque-textes text[data-cle="pax"]')].map((t) => t.textContent).join('') }; });
  verif('Téléphone paysage : barre sans débordement, page sans défilement horizontal, saisie du téléphone reçue', [g2.debord, g2.page, g2.pax], [false, true, '8']);
  await T2.pg.screenshot({ path: path.join(SORTIES, 'telephone-paysage.png') }); images.push('telephone-paysage.png');
  await T2.ctx.close();

  // ===== 8. F25 : couleurs de la barre (iPad paysage, portrait) =====
  await synchroniser(pA);
  const couleurs = await pA.evaluate(() => {
    const c = (s) => { const k = getComputedStyle(document.querySelector(s)); return [k.color, k.borderTopColor, k.backgroundColor]; };
    // v1.13 : Import. PDF et Carnet de vol dans le menu ☰ : couleurs portées par leur icône.
    const i = (s) => { const k = getComputedStyle(document.querySelector(s)); return [k.color, k.color, k.backgroundColor]; };
    return { importer: i('.menu-icone-import'), log: c('#btn-log'), carnet: i('.menu-icone-carnet'), corbeille: c('#btn-supprimer'), fleche: c('#btn-prec'), menu: c('#btn-menu') };
  });
  verif('F25 : « Import. LOG » vert (texte et bord #16803d, fond #dcf5e4)', couleurs.importer, ['rgb(22, 128, 61)', 'rgb(22, 128, 61)', 'rgb(220, 245, 228)']);
  verif('F25 : « LOG » bleu (#0b2a8a, fond #dee8ff)', couleurs.log, ['rgb(11, 42, 138)', 'rgb(11, 42, 138)', 'rgb(222, 232, 255)']);
  verif('F25 : « Carnet de vol » violet (#5b0a91, fond #f0e4fa)', couleurs.carnet, ['rgb(91, 10, 145)', 'rgb(91, 10, 145)', 'rgb(240, 228, 250)']);
  verif('F25 : corbeille rouge (#e00000, fond #ffe8e8)', couleurs.corbeille, ['rgb(224, 0, 0)', 'rgb(224, 0, 0)', 'rgb(255, 232, 232)']);
  verif('F25 : flèches et menu neutres (inchangés)', [couleurs.fleche[2], couleurs.menu[2]], ['rgb(255, 255, 255)', 'rgb(255, 255, 255)']);
  await pA.screenshot({ path: path.join(SORTIES, 'barre-ipad-paysage.png'), clip: { x: 0, y: 0, width: 1080, height: 70 } }); images.push('barre-ipad-paysage.png');
  // Désactivés : LOG sans PDF (fiche sans log gardé), Carnet sans fiche
  await pA.evaluate(() => { const b = document.getElementById('btn-log'); b.classList.add('grise'); });
  const grise = await pA.evaluate(() => { const k = getComputedStyle(document.getElementById('btn-log')); return [k.opacity, k.filter, k.color]; });
  verif('F25 : LOG désactivé : même bouton, visiblement grisé', grise, ['0.45', 'grayscale(0.8)', 'rgb(11, 42, 138)']);
  await pA.screenshot({ path: path.join(SORTIES, 'barre-ipad-log-grise.png'), clip: { x: 0, y: 0, width: 1080, height: 70 } }); images.push('barre-ipad-log-grise.png');
  await pA.evaluate(() => document.getElementById('btn-log').classList.remove('grise'));
  await pA.setViewportSize({ width: 810, height: 1080 });
  await pA.waitForTimeout(300);
  verif('iPad portrait : barre sans débordement', await pA.$eval('#navigation', (n) => n.scrollWidth <= n.clientWidth + 1), true);
  await pA.screenshot({ path: path.join(SORTIES, 'barre-ipad-portrait.png'), clip: { x: 0, y: 0, width: 810, height: 70 } }); images.push('barre-ipad-portrait.png');
  await pA.setViewportSize({ width: 1080, height: 810 });

  // ===== 9. Nouvelle journée propagée (B hors ligne pendant ce temps) =====
  await B.ctx.setOffline(true);
  await pA.tap('#btn-menu');
  await pA.tap('#btn-nouvelle');
  await pA.tap('#confirmer-oui');
  await synchroniser(pA);
  verif('A : nouvelle journée → aucune fiche', await indication(pA), 'Aucune fiche');
  await B.ctx.setOffline(false);
  await synchroniser(pB);
  verif('B (hors ligne pendant la nouvelle journée) : fiches effacées à son retour', [await indication(pB), (await base(pB)).logs.length], ['Aucune fiche', 0]);
  await synchroniser(pA);
  verif('A : rien n’est revenu', await indication(pA), 'Aucune fiche');
  // Nouvelle fiche après la nouvelle journée : synchronisée normalement
  await pB.setInputFiles('#choix-fichiers', await fauxLog(pB, { dep: 'XXXX', arr: 'YYYY', date: 'Mar 5, 2030', etd: '0800' }));
  await pB.waitForFunction(() => document.querySelector('#indication').textContent === 'Étape 1 / 1');
  await synchroniser(pB);
  await synchroniser(pA);
  verif('Après la nouvelle journée : nouvelle fiche de B reçue sur A', [(await textes(pA)).dep, await indication(pA)], ['XXXX', 'Étape 1 / 1']);
  verif('Chaque PDF envoyé une seule fois au NAS (3 logs, 3 envois)', requetes('pdf-envoyer').length, 3);
  verif('Toutes les demandes de synchro avec « &v=2 » et la clé', FAUX_SYNC.requetes.every((q) => /[?&]v=2(&|$)/.test(q.url) && q.cle), true);

  await A.ctx.close(); await B.ctx.close();
  verif('Aucun appel réseau extérieur', exterieures, []);
  await nav.close(); srv.close();
  console.log('\nImages à vérifier :');
  for (const i of images) console.log('  ' + path.join(SORTIES, i));
  console.log(ko ? `\n${ko} échec(s)` : '\nTous les tests de synchro sont OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
