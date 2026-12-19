// Test ciblé et RAPIDE de la v1.28 : F105 (deux dégagements : lignes « ALT 1 » / « ALT 2 » plus basses et plus aérées,
// rien ne touche MILAN ni l'ovale FL ; un dégagement : comme la v1.27), F106 à F117 (nouveau Récapitulatif : couleurs,
// nuit seulement s'il y en a, dixièmes noirs si tout de nuit, colonnes alignées, totaux ; iPad paysage, téléphone 360 et
// 412, clair et sombre), F103 (heures bloc LOC → UTC à l'envoi, fuseaux différents, choix recopié), contrôle express
// (import + envoi au Carnet, faux NAS). Tout est FICTIF (logs, terrains PPPP / QQQQ / RRRR / SSSS / TTTT, faux NAS).
// Captures : tests/sorties/v128-*.png. Lancement : outils/nodew.sh tests/v128.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, rendrePdf, RACINE, FAUX_NAS } = require('./commun.cjs');

const SORTIES = path.join(RACINE, 'tests', 'sorties');
fs.mkdirSync(SORTIES, { recursive: true });
let ko = 0;
const verif = (nom, obtenu, attendu) => { const ok = JSON.stringify(obtenu) === JSON.stringify(attendu); if (!ok) ko++; console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`); };
const vrai = (nom, cond, detail = '') => verif(nom + (detail ? ` [${detail}]` : ''), !!cond, true);
// terrains fictifs : PPPP… en France (Europe/Paris), TTTT au Royaume-Uni (Europe/London) ; ZZZZ absent de la table
const TERRAINS = '#Z Europe/Paris Europe/London\nPPPP 45000 3000 0\nQQQQ 44000 -1000 0\nRRRR 44500 1000 0\nSSSS 45500 2000 0\nTTTT 51500 -100 1\n';

async function fauxLog({ dep, arr, mois = 'Mar', jour, etd, eta, alts = [{ code: 'RRRR', dist: '141', fuel: 583 }] }) {
  const d = await PDFLib.PDFDocument.create();
  const p = d.addPage([612, 792]);
  const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const t = (s, x, y) => p.drawText(String(s), { x, y, size: 8, font: f });
  t(`${dep} — ${arr} (${mois} ${jour}, 2030) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
  t('ETE', 18, 724); t('0h50m', 18, 712); t('Distance', 65, 724); t('260NM', 65, 712);
  t('Altitude', 140, 724); t('FL160', 140, 712);
  t('ETD', 246, 724); t(`${etd}Z`, 246, 712); t('ETA', 300, 724); t(`${eta}Z`, 300, 712);
  t('FUEL', 18, 680);
  const dernier = alts[alts.length - 1];
  if (dernier) { t('Alternate Fuel', 18, 668); t(dernier.code, 100, 668); t(dernier.fuel, 150, 668); t('0:45', 200, 668); }
  t('DIST', 316, 640);
  for (const [s, x] of [['WAYPOINT', 18], ['ALT', 188], ['LEG', 315], ['REM', 341], ['USED', 368], ['FLOW', 396]]) t(s, x, 630);
  let y = 600;
  alts.forEach((a, k) => {
    t(`ALTERNATE #${k + 1} ${a.code} / ROUTE: DCT`, 18, y);
    t(arr, 18, y - 10); t('2900', 339, y - 10);
    t('N4500.0/E00300.0', 18, y - 20); t(a.dist, 316, y - 20); t('0:30', 427, y - 20);
    for (const [s, x] of [[a.code, 18], ['DCT', 174], ['T3', 236], ['215', 267], ['208', 292], ['13', 318], [2900 - a.fuel, 339], [a.fuel, 370], ['958', 400], ['0:03', 427], ['0:30', 453]]) t(s, x, y - 30);
    y -= 60;
  });
  return { name: `log-fictif-${mois}-${jour}-${etd}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) };
}
const menu = async (pg, id) => { if (await pg.isHidden('#menu')) await pg.click('#btn-menu'); await pg.click(id); };
const fichesDb = (pg) => pg.evaluate(async () => {
  const b = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
  const t = await new Promise((ok) => { const q = b.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); }); b.close();
  return t.filter((f) => !f.type).sort((a, c) => (a.date.split('/').reverse().join('') + a.etd).localeCompare(c.date.split('/').reverse().join('') + c.etd));
});
const poser = async (pg, BASE, parCle) => {
  await pg.evaluate(async (parCle) => {
    const b = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
    const t = await new Promise((ok) => { const q = b.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); });
    const tx = b.transaction('fiches', 'readwrite');
    for (const f of t) if (!f.type && parCle[f.date.slice(0, 5) + ' ' + f.etd]) tx.objectStore('fiches').put({ ...f, ...parCle[f.date.slice(0, 5) + ' ' + f.etd] });
    await new Promise((ok) => { tx.oncomplete = ok; }); b.close();
  }, parCle);
  await pg.goto(BASE); await pg.waitForSelector('body[data-pret="1"]'); await pg.waitForTimeout(500);
};
const aller = async (pg, n) => {
  if (await pg.isVisible('#recap')) await pg.click(`.recap-carte[data-index="${n - 1}"]`);
  for (let k = 0; k < 15; k++) {
    const m = /Étape (\d+)/.exec(await pg.textContent('#indication'));
    if (m && +m[1] === n) return;
    await pg.click(m && +m[1] > n ? '#btn-prec' : '#btn-suiv'); await pg.waitForTimeout(150);
  }
};
const clipFiche = (pg, y0, h) => pg.evaluate(([y0, h]) => { const r = document.getElementById('fiche').getBoundingClientRect(); const vb = document.getElementById('fiche').getAttribute('viewBox').split(' ').map(Number); const k = r.width / vb[2]; return { x: r.left + (0 - vb[0]) * k, y: r.top + y0 * k, width: 480 * k, height: h * k }; }, [y0, h]);

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch();
  const ctx = await nav.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true, serviceWorkers: 'block', timezoneId: 'Europe/Paris' });
  await ctx.route('**/ressources/terrains.txt', (r) => r.fulfill({ status: 200, contentType: 'text/plain', body: TERRAINS }));
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { if (/faux-nas\/.*access control/.test(e.message)) return; ko++; console.log('KO  erreur JS :', e.message); });
  await pg.goto(BASE); await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  verif('Version affichée', await pg.textContent('#version'), 'v1.28');
  await menu(pg, '#btn-reglages'); await pg.waitForSelector('#dlg-reglages:not([hidden])');
  await pg.evaluate((a) => { window.__adresseNasTest = a; }, BASE + 'faux-nas'); /* v1.37 : adresse du NAS intégrée (faux NAS) */ await pg.fill('#reglage-cle', FAUX_NAS.cle);
  await pg.click('#reglages-tester');
  await pg.waitForFunction(() => { const p = document.querySelector('#reglages-test'); return p.textContent && p.dataset.etat !== 'en-cours'; }, null, { timeout: 40000 });
  if (await pg.isVisible('#dlg-reglages')) await pg.click('#reglages-fermer');

  // Étapes : 11/01 (hiver, LOC) et 11/03 (Récapitulatif : 5 étapes)
  const DEUX = [{ code: 'RRRR', dist: '141', fuel: 583 }, { code: 'SSSS', dist: '323', fuel: 1059 }];
  const ETAPES = [
    { mois: 'Jan', jour: 11, dep: 'PPPP', arr: 'QQQQ', etd: '1100', eta: '1400' }, // LOC 12h00 – 15h00
    { mois: 'Jan', jour: 11, dep: 'QQQQ', arr: 'TTTT', etd: '1500', eta: '1700' }, // fuseaux différents
    { mois: 'Jan', jour: 11, dep: 'TTTT', arr: 'ZZZZ', etd: '1800', eta: '1900' }, // terrain inconnu
    { jour: 11, dep: 'RRRR', arr: 'QQQQ', etd: '0500', eta: '0620' }, // jour + nuit, att de jour
    { jour: 11, dep: 'PPPP', arr: 'QQQQ', etd: '0800', eta: '0900', alts: DEUX }, // jour ; 2 dégagements
    { jour: 11, dep: 'QQQQ', arr: 'RRRR', etd: '1000', eta: '1100' }, // jour ; 1 dégagement
    { jour: 11, dep: 'RRRR', arr: 'SSSS', etd: '1730', eta: '1900' }, // att de nuit
    { jour: 11, dep: 'SSSS', arr: 'PPPP', etd: '2000', eta: '2100' }, // tout de nuit
  ];
  const logs = []; for (const e of ETAPES) logs.push(await fauxLog(e));
  await pg.setInputFiles('#choix-fichiers', logs);
  await pg.waitForFunction(() => /\/ 8$/.test(document.getElementById('indication').textContent), null, { timeout: 30000 });
  let db = await fichesDb(pg);
  verif('Express : import normal de 8 logs', db.map((f) => `${f.date.slice(0, 5)} ${f.dep}-${f.arr} ${f.etd}`), ETAPES.map((e) => `11/${e.mois === 'Jan' ? '01' : '03'} ${e.dep}-${e.arr} ${e.etd}`));

  // ================= F105 : deux dégagements =================
  const geo = () => pg.evaluate(async () => {
    const { formesFiche, textesFiche } = await import('./js/fiche.js');
    const b = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
    const t = await new Promise((ok) => { const q = b.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); }); b.close();
    const dep = document.querySelector('#calque-textes text[data-cle="dep"]').textContent, etd = document.querySelector('#calque-textes text[data-cle="etd"]');
    const f = t.filter((x) => !x.type && x.dep === dep && x.date.startsWith('11/03')).find((x) => document.getElementById('indication').textContent && (!etd || true) && x.altCode);
    const cur = t.filter((x) => !x.type && x.dep === dep && x.date.startsWith('11/03') && document.querySelector('#calque-textes text[data-cle="arr"]').textContent === x.arr)[0] || f;
    const cles = ['altHautCode', 'altHautDist', 'altHautFuel', 'altCode', 'altDist', 'altFuel'];
    const tx = textesFiche(cur).filter((x) => cles.includes(x.cle)).map((x) => ({ cle: x.cle, t: x.t, g: +x.x.toFixed(1), d: +(x.x + x.largeur).toFixed(1), y: x.y, haut: +(x.y - 0.72 * x.taille / (595.32 / 827)).toFixed(1) }));
    const fo = formesFiche(cur).filter((o) => /^alt/.test(o.cle || '')).map((o) => ({ cle: o.cle, type: o.type, y: o.y, h: o.h, dy: o.dy }));
    // encre réelle des lettres dessinées (chemins) à l'écran
    const bb = [...document.querySelectorAll('#calque-formes path[data-cle^="altLigne"]')].map((p) => { const r = p.getBBox(); return { cle: p.dataset.cle, haut: +r.y.toFixed(1), bas: +(r.y + r.height).toFixed(1), g: +r.x.toFixed(1) }; });
    return { tx, fo, bb };
  });
  await aller(pg, 5);
  let g = await geo();
  const par = Object.fromEntries(g.tx.map((x) => [x.cle, x]));
  verif('F105 : 2 dégagements : valeurs à y 202 (ligne 1) et 240 (ligne 2)', ['altHautCode', 'altHautDist', 'altHautFuel', 'altCode', 'altDist', 'altFuel'].map((k) => par[k] && par[k].y), [202, 202, 202, 240, 240, 240]);
  verif('F105 : colonnes alignées (même bord droit)', ['Code', 'Dist', 'Fuel'].map((k) => +(par[`altHaut${k}`].d - par[`alt${k}`].d).toFixed(2)), [0, 0, 0]);
  verif('F105 : formes : « ALT: » masqué, lignes « ALT 1 » / « ALT 2 » dessinées, pointillé descendu de 20', g.fo.map((o) => [o.cle, o.type, o.dy ?? null]), [['altMasque', 'rect', null], ['altLigne1', 'chemin', null], ['altLigne2', 'chemin', null], ['altPointille', 'decalage', 20]]);
  const l1 = g.bb.find((b) => b.cle === 'altLigne1'), l2 = g.bb.find((b) => b.cle === 'altLigne2');
  const haut1 = Math.min(l1.haut, ...['altHautCode', 'altHautDist', 'altHautFuel'].map((k) => par[k].haut));
  const bas1 = Math.max(202, l1.bas), haut2 = Math.min(l2.haut, ...['altCode', 'altDist', 'altFuel'].map((k) => par[k].haut));
  const basPointille = 223.8 + 2.8 + 20, basKg2 = 240;
  const ecarts = { MILAN_ALT1: +(haut1 - 164.7).toFixed(1), ALT1_ALT2: +(haut2 - bas1).toFixed(1), pointille_FL: +(255.3 - basPointille).toFixed(1), kg2_FL: +(255.3 - basKg2).toFixed(1) };
  console.log('    écarts (unités) :', JSON.stringify(ecarts));
  vrai('F105 : rien ne se touche (MILAN / ALT 1 / ALT 2 / ovale FL : écarts ≥ 8)', Object.values(ecarts).every((v) => v >= 8), JSON.stringify(ecarts));
  vrai('F105 : « ALT 1 » / « ALT 2 » au x de « ALT: » du modèle', Math.abs(l1.g - l2.g) < 0.5 && l1.g > 14 && l1.g < 17, JSON.stringify([l1.g, l2.g]));
  await pg.screenshot({ path: path.join(SORTIES, 'v128-2-degagements-ecran.png'), clip: await clipFiche(pg, 95, 200) });
  // impression : même dessin (PDF rendu en image)
  const octets = await pg.evaluate(async () => {
    const { genererPdf } = await import('./js/impression.js');
    const b = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
    const t = await new Promise((ok) => { const q = b.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); }); b.close();
    const f = t.find((x) => !x.type && x.altHautCode);
    const lire = async (u) => new Uint8Array(await (await fetch(u)).arrayBuffer());
    return [...await genererPdf({ PDFLib: window.PDFLib, fontkit: window.fontkit, modele: await lire('modele/modele.pdf'), fiches: [f], lireOctets: lire })];
  });
  const pdfPng = path.join(SORTIES, 'v128-2-degagements-pdf-page.png');
  await rendrePdf(nav, BASE, Uint8Array.from(octets), pdfPng, 1, 3);
  vrai('F105 : PDF généré et rendu (capture)', fs.existsSync(pdfPng));
  await aller(pg, 6);
  g = await geo();
  const centre = (x) => +((x.g + x.d) / 2).toFixed(0);
  verif('F105 : 1 dégagement : identique à la v1.27 (centré 133 / 231 / 386, ligne 220, rien de masqué)', [g.tx.map((x) => [x.cle, centre(x), x.y]), g.fo.length], [[['altCode', 133, 220], ['altDist', 231, 220], ['altFuel', 386, 220]], 0]);
  await pg.screenshot({ path: path.join(SORTIES, 'v128-1-degagement-ecran.png'), clip: await clipFiche(pg, 95, 200) });

  // ================= F103 : heures LOC =================
  await poser(pg, BASE, {
    '11/01 1100': { blocDep: '1200', blocArr: '1500' }, '11/01 1500': { blocDep: '1600', blocArr: '1700' }, '11/01 1800': { blocDep: '1900', blocArr: '2000' },
    '11/03 0500': { blocDep: '0500', blocArr: '0620' }, '11/03 0800': { blocDep: '0800', blocArr: '0900' }, '11/03 1000': { blocDep: '1000', blocArr: '1100' },
    '11/03 1730': { blocDep: '1730', blocArr: '1900' }, '11/03 2000': { blocDep: '2000', blocArr: '2100' },
  });
  if (await pg.isVisible('#recap')) await pg.click('.recap-carte');
  // étape 2 ouverte d'abord (UTC), puis LOC choisi à l'étape 1 → recopié sur l'étape 2
  await aller(pg, 2); await menu(pg, '#btn-carnet'); await pg.waitForSelector('#dlg-carnet:not([hidden])');
  await pg.fill('#carnet-avion', '99'); await pg.dispatchEvent('#carnet-avion', 'input');
  verif('F103 : défaut « UTC »', await pg.$$eval('#carnet-heures button.actif', (l) => l.map((b) => b.dataset.v)), ['UTC']);
  await pg.click('#carnet-fermer');
  await aller(pg, 1); await menu(pg, '#btn-carnet'); await pg.waitForSelector('#dlg-carnet:not([hidden])');
  await pg.fill('#carnet-avion', '99'); await pg.dispatchEvent('#carnet-avion', 'input');
  await pg.click('#carnet-heures button[data-v="LOC"]'); await pg.waitForTimeout(300);
  verif('F103 : « LOC » choisi', await pg.$$eval('#carnet-heures button.actif', (l) => l.map((b) => b.dataset.v)), ['LOC']);
  const nVols = Object.keys(FAUX_NAS.vols).length;
  await pg.click('#carnet-envoyer');
  await pg.waitForFunction(() => document.getElementById('dlg-carnet').hidden || /Envoyé|impossible|refus/i.test(document.getElementById('carnet-etat').textContent), null, { timeout: 30000 });
  const volDe = (dep, arr) => Object.values(FAUX_NAS.vols).filter((v) => v.depart === dep && v.arrivee === arr).pop();
  let v = volDe('PPPP', 'QQQQ');
  verif('F103 : 12h00 – 15h00 LOC en hiver (Paris) → envoyé 11:00 – 14:00 UTC, même date', v && [v.date, v.blocDepart, v.blocArrivee, v.blocArriveeJ1], ['2030-01-11', '11:00', '14:00', false]);
  vrai('Express : envoi au Carnet reçu par le faux NAS', Object.keys(FAUX_NAS.vols).length > nVols);
  if (await pg.isVisible('#dlg-carnet')) await pg.click('#carnet-fermer');
  db = await fichesDb(pg);
  verif('F103 : choix recopié sur l’étape suivante (déjà ouverte), fiche inchangée (heures telles que tapées)', [db[1].carnet.heures, db[0].blocDep, db[0].blocArr], ['LOC', '1200', '1500']);
  // fuseaux différents : QQQQ (Paris) 16h00 LOC → TTTT (Londres) 17h00 LOC = 15:00 → 17:00 UTC : 2.0 (et non 1.0)
  await aller(pg, 2);
  verif('F103 : fuseaux différents : temps bloc calculé en UTC sur la fiche (2.0, et non 1.0)', await pg.$$eval('#calque-textes text[data-cle="tempsBloc"]', (l) => l.map((t) => t.textContent)), ['2', '0']);
  await menu(pg, '#btn-carnet'); await pg.waitForSelector('#dlg-carnet:not([hidden])');
  await pg.click('#carnet-envoyer');
  await pg.waitForFunction(() => document.getElementById('dlg-carnet').hidden || /Envoyé|impossible|refus/i.test(document.getElementById('carnet-etat').textContent), null, { timeout: 30000 });
  v = volDe('QQQQ', 'TTTT');
  verif('F103 : fuseaux différents : envoyé 15:00 – 17:00 UTC', v && [v.blocDepart, v.blocArrivee], ['15:00', '17:00']);
  if (await pg.isVisible('#dlg-carnet')) await pg.click('#carnet-fermer');
  // terrain inconnu en LOC : message clair, pas d'envoi
  await aller(pg, 3); await menu(pg, '#btn-carnet'); await pg.waitForSelector('#dlg-carnet:not([hidden])');
  verif('F103 : étape suivante jamais ouverte : reprend « LOC »', await pg.$$eval('#carnet-heures button.actif', (l) => l.map((b) => b.dataset.v)), ['LOC']);
  const etat = await pg.textContent('#carnet-etat');
  vrai('F103 : terrain inconnu : envoi bloqué, message clair', await pg.isDisabled('#carnet-envoyer') && /fuseau horaire/.test(etat) && /ZZZZ/.test(etat), etat);
  verif('F103 : rien envoyé pour le terrain inconnu', volDe('TTTT', 'ZZZZ'), undefined);
  await pg.click('#carnet-fermer');

  // ================= F106 à F117 : Récapitulatif =================
  const carnetDe = (n) => ({ avion: '99', copi: '', fonction: 'CDB', regles: 'IFR', approches: String(n), atterrissages: '1', mission: 'ESSAI', heures: 'UTC', envoyeLe: '', remplace: false });
  await poser(pg, BASE, { '11/03 0500': { carnet: carnetDe(2) }, '11/03 0800': { carnet: carnetDe(1) }, '11/03 1000': { carnet: carnetDe(1) }, '11/03 1730': { carnet: carnetDe(1) }, '11/03 2000': { carnet: carnetDe(1) } });
  for (let k = 0; k < 12 && (await pg.textContent('#indication')) !== 'Récapitulatif'; k++) await pg.click('#btn-suiv');
  await pg.waitForSelector('#recap:not([hidden]) .recap-carte');
  const recapInfos = () => pg.evaluate(() => {
    const cartes = [...document.querySelectorAll('.recap-carte')].filter((c) => c.dataset.jour === '2');
    const coul = (e) => (e ? getComputedStyle(e).backgroundColor : null);
    const r = (e) => e && e.getBoundingClientRect();
    const cats = ['recap-route', 'recap-heures', 'recap-appr', 'recap-att', 'recap-nuit', 'recap-dixiemes'];
    const colonnes = Object.fromEntries(cats.map((cat) => {
      const l = cartes.map((c) => c.querySelector(`.${cat}`)).filter(Boolean).map(r);
      return [cat, { g: new Set(l.map((x) => Math.round(x.left))).size, l: new Set(l.map((x) => Math.round(x.width))).size }];
    }));
    // place vide de la nuit (étapes de jour) : même colonne que les bulles nuit
    const vide = cartes.map((c) => c.querySelector('.recap-nuit-vide')).filter(Boolean).map(r);
    const nuitB = cartes.map((c) => c.querySelector('.recap-nuit')).filter(Boolean).map(r);
    const coupe = [...document.querySelectorAll('#recap-liste .recap-bulle, #recap-liste .recap-bas')].filter((e) => e.scrollWidth > e.clientWidth + 0.5).map((e) => e.className + ' ' + e.textContent);
    const deborde = [...document.querySelectorAll('#recap-liste .recap-carte')].filter((c) => c.scrollWidth > c.clientWidth + 0.5).length;
    const jl = [...document.querySelectorAll('.recap-jour-nuit')][1];
    return {
      cartes: cartes.map((c) => ({
        route: coul(c.querySelector('.recap-route')), appr: c.querySelector('.recap-appr').textContent,
        att: c.querySelector('.recap-att') ? `${c.querySelector('.recap-att').textContent} ${c.querySelector('.recap-att').classList.contains('nuit') ? 'lune' : 'soleil'} ${coul(c.querySelector('.recap-att'))}` : null,
        nuit: c.querySelector('.recap-nuit') ? `${c.querySelector('.recap-nuit').textContent} ${coul(c.querySelector('.recap-nuit'))}` : null,
        dix: `${c.querySelector('.recap-dixiemes').textContent} ${coul(c.querySelector('.recap-dixiemes'))}`,
        soleil: !!c.querySelector('.recap-att .soleil svg'), avion: !!c.querySelector('.recap-att svg path[d^="M4 6"]'),
      })),
      colonnes, videAligne: vide.every((v) => nuitB.every((n) => Math.abs(v.left - n.left) < 1 && Math.abs(v.width - n.width) < 1)),
      coupe, deborde,
      jour: jl && [...jl.children].map((e) => e.textContent.replace(/\s+/g, ' ').trim()),
      total: [...document.querySelectorAll('.recap-total-nuit > *')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()),
      totalDix: document.querySelector('.recap-total-valeur').textContent,
    };
  });
  const VUES = [['ipad-paysage', { width: 1180, height: 820 }], ['telephone-360', { width: 360, height: 780 }], ['telephone-412', { width: 412, height: 860 }]];
  for (const sombre of [false, true]) {
    await pg.emulateMedia({ colorScheme: sombre ? 'dark' : 'light' });
    await pg.waitForFunction((s) => document.body.classList.contains('sombre') === s, sombre);
    for (const [nom, vp] of VUES) {
      await pg.setViewportSize(vp); await pg.waitForTimeout(600);
      const r = await recapInfos();
      const n = `${nom}${sombre ? ' sombre' : ''}`;
      if (!sombre && nom === 'ipad-paysage') {
        console.log('    cartes :', JSON.stringify(r.cartes));
        verif('Récap : trajets en vert des cases carburant', [...new Set(r.cartes.map((c) => c.route))], ['rgb(187, 227, 61)']);
        verif('Récap : approches sans point ni symbole', r.cartes.map((c) => c.appr), ['2 appr', '1 appr', '1 appr', '1 appr', '1 appr']);
        verif('Récap : att jour (soleil, bleu clair) / nuit (lune, noir)', r.cartes.map((c) => c.att && c.att.split(' rgb')[0]), ['1 att soleil', '1 att soleil', '1 att soleil', '1 att lune', '1 att lune']);
        verif('Récap : bulle nuit seulement s’il y a de la nuit', r.cartes.map((c) => !!c.nuit), [true, false, false, true, true]);
        verif('Récap : dixièmes noirs seulement pour l’étape tout de nuit', r.cartes.map((c) => /rgb\(17, 19, 24\)/.test(c.dix)), [false, false, false, false, true]);
        vrai('Récap : plus de symbole « avion qui descend » dans la bulle', r.cartes.every((c) => !c.avion));
        // totaux : somme des cartes
        const nuitCartes = r.cartes.reduce((s, c) => s + (c.nuit ? parseFloat(c.nuit) : 0), 0);
        verif('Récap : ligne du jour (6 appr · 3 att ☀ · 2 att ☾ · nuit = somme des cartes)', r.jour, ['6 appr', '3 att·2 att', `nuit ${nuitCartes.toFixed(1)}`]);
        // janvier : 3 appr de plus ; att : PPPP de jour, TTTT à 17:00 UTC de nuit, terrain inconnu compté de jour
        verif('Récap : TOTAL (mêmes mots ; + janvier : 3 appr, 2 att de jour, 1 de nuit)', [r.total[0], r.total[1]], ['9 appr', '5 att·3 att']);
      }
      vrai(`Récap ${n} : colonnes alignées (même x, même largeur par catégorie)`, Object.values(r.colonnes).every((c) => c.g <= 1 && c.l <= 1) && r.videAligne, JSON.stringify(r.colonnes));
      verif(`Récap ${n} : aucun texte coupé, rien ne déborde`, [r.coupe, r.deborde], [[], 0]);
      await pg.screenshot({ path: path.join(SORTIES, `v128-recap-${nom}${sombre ? '-sombre' : ''}.png`), fullPage: true });
    }
  }
  // F103 : petit « LOC » dans la bulle heures des étapes en LOC
  verif('F103 : « LOC » dans la bulle heures (étapes 1 à 3 en LOC seulement)', await pg.$$eval('.recap-carte', (l) => l.map((c) => !!c.querySelector('.recap-loc'))), [true, true, true, false, false, false, false, false]);

  await nav.close(); srv.close();
  console.log(ko ? `\n${ko} échec(s)` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
