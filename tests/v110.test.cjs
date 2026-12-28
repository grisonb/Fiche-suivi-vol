// Tests WebKit de la v1.10 : F32 (case FDM), F33/F34 (blocs PAX/FRET/POB remontés, total PAX), F35/F39 (corbeille),
// F36 (marque Carnet dans la fenêtre Carnet), F37/F40 (Import. PDF, FDM), F38 (visionneuse, Actualiser Fiche),
// F41 (Partager), F42 (FLYOPS, FUEL), synchro vers un 2e appareil, Nouvelle journée, barre en portrait.
// Faux NAS local seulement (tests/commun.cjs) : jamais le vrai. Logs, FDM, FLYOPS et FUEL FICTIFS (2030, OACI inventés).
// Lancement : outils/nodew.sh tests/v110.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, RACINE, FAUX_NAS, FAUX_SYNC } = require('./commun.cjs');
const { fabriquerFdm } = require('./fausse-fdm.cjs');
const { fabriquerFlyops, fabriquerFuel } = require('./faux-docs.cjs');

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
const UA_TEL = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1';
const IPAD = { viewport: { width: 1080, height: 810 }, deviceScaleFactor: 2, hasTouch: true, userAgent: UA_IPAD };
const IPAD_PORTRAIT = { ...IPAD, viewport: { width: 810, height: 1080 } };
const TEL = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, userAgent: UA_TEL };
const TEL_ANDROID = { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.6, hasTouch: true, isMobile: true, userAgent: UA_TEL };

// ---------- Faux PDF (Node) ----------
const fichier = (name, octets) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from(octets) });
async function fauxLog({ dep, arr, date, etd, eta }) {
  const d = await PDFLib.PDFDocument.create();
  const p = d.addPage([612, 792]);
  const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const t = (s, x, y) => p.drawText(s, { x, y, size: 9, font: f });
  t(`${dep} — ${arr} (${date}) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
  t('ETE', 18, 724); t('0h50m', 18, 712);
  t('Distance', 65, 724); t('260NM', 65, 712);
  t('ETD', 246, 724); t(`${etd}Z`, 246, 712);
  if (eta) { t('ETA', 300, 724); t(`${eta}Z`, 300, 712); }
  t('Altitude', 544, 724); t('FL170', 544, 712);
  return fichier(`log-fictif-${dep}-${arr}-${etd}.pdf`, await d.save());
}
const etapeFdm = (dep, arr, pil, obs = '') => ({ dep, arr, pil, obs, depart: '08:00', arrivee: '09:00' });
const fdm = async (nom, o) => fichier(nom, await fabriquerFdm(PDFLib, o));
const fuel = async (nom, o) => fichier(nom, await fabriquerFuel(PDFLib, o));

// ---------- Aides page ----------
const textes = (pg) => pg.evaluate(() => {
  const r = {};
  for (const t of document.querySelectorAll('#calque-textes .texte')) { const k = t.dataset.cle, v = t.getAttribute('aria-label') || t.textContent; r[k] = r[k] ? r[k] + '|' + v : v; }
  return r;
});
const indication = (pg) => pg.textContent('#indication');
async function ouvrirSaisie(pg, cle) {
  await pg.$eval(`#calque-zones rect[data-cle="${cle}"]`, (r) => r.scrollIntoView({ block: 'center' }));
  await pg.tap(`#calque-zones rect[data-cle="${cle}"]`);
  await pg.waitForSelector('#dlg-saisie:not([hidden])');
}
async function saisir(pg, cle, valeur) {
  await ouvrirSaisie(pg, cle);
  await pg.fill('#saisie-valeur', valeur);
  await pg.tap('#saisie-valider');
  await pg.waitForSelector('#dlg-saisie', { state: 'hidden', timeout: 3000 });
}
async function menu(pg, id) {
  if (await pg.isHidden('#menu')) await pg.tap('#btn-menu');
  await pg.waitForSelector('#menu:not([hidden])');
  await pg.tap(id);
}
// Fiche n (1 = première) affichée.
async function aller(pg, n) {
  await pg.evaluate((n) => {
    const p = document.getElementById('btn-prec'), s = document.getElementById('btn-suiv');
    while (!p.disabled) p.click();
    for (let i = 1; i < n; i++) s.click();
  }, n);
  await pg.waitForTimeout(80);
}
const base = (pg) => pg.evaluate(() => new Promise((ok) => {
  const r = indexedDB.open('fiche-suivi-vol');
  r.onsuccess = () => {
    const db = r.result; const tx = db.transaction(['fiches', 'logs']);
    const qf = tx.objectStore('fiches').getAll(); const ql = tx.objectStore('logs').getAll();
    tx.oncomplete = () => { ok({ tout: qf.result, logs: ql.result.map((l) => ({ cle: l.cle || l.id, nom: l.nom, taille: (l.octets && (l.octets.byteLength || l.octets.length)) || 0 })) }); db.close(); };
  };
}));
const docs = async (pg) => {
  const { tout } = await base(pg);
  const parType = (t) => tout.filter((x) => x.type === t);
  return { fiches: tout.filter((x) => !x.type), fdm: parType('fdm'), flyops: parType('flyops'), fuel: parType('fuel') };
};
const ficheDe = async (pg, dep, arr, date) => (await docs(pg)).fiches.find((f) => f.dep === dep && f.arr === arr && (!date || f.date === date));
// Écrit des champs dans l'enregistrement d'une fiche (IndexedDB), puis recharge l'appli.
async function ecrireFiche(pg, id, champs) {
  await pg.evaluate(([id, champs]) => new Promise((ok) => {
    const r = indexedDB.open('fiche-suivi-vol');
    r.onsuccess = () => {
      const db = r.result; const tx = db.transaction('fiches', 'readwrite'); const st = tx.objectStore('fiches');
      const q = st.get(id); q.onsuccess = () => { st.put(Object.assign(q.result, champs)); };
      tx.oncomplete = () => { db.close(); ok(); };
    };
  }), [id, champs]);
  await pg.reload();
  await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
}
// Import : attend la fin de la lecture, ou une question (confirmation, choix).
async function attendre(pg) {
  await pg.waitForFunction(() => {
    const m = document.getElementById('message');
    const q = !document.getElementById('dlg-confirmer').hidden || !document.getElementById('dlg-choix').hidden;
    return q || (m && !/^Lecture de/.test(m.textContent));
  }, null, { timeout: 30000 });
  await pg.waitForTimeout(150);
}
async function importer(pg, fichiers) {
  await pg.setInputFiles('#choix-fichiers', fichiers);
  await attendre(pg);
}
const question = (pg) => pg.evaluate(() => {
  if (!document.getElementById('dlg-confirmer').hidden) return { type: 'confirmer', titre: document.getElementById('confirmer-titre').textContent, texte: document.getElementById('confirmer-texte').textContent, oui: document.getElementById('confirmer-oui').textContent, non: document.getElementById('confirmer-non').textContent };
  if (!document.getElementById('dlg-choix').hidden) return { type: 'choix', titre: document.getElementById('choix-titre').textContent, texte: document.getElementById('choix-texte').textContent, boutons: [...document.querySelectorAll('#choix-boutons button')].map((b) => ({ v: b.dataset.v, libelle: b.textContent, actif: !b.disabled })) };
  return null;
});
async function repondre(pg, oui) { await pg.tap(oui ? '#confirmer-oui' : '#confirmer-non'); await attendre(pg); }
async function choisirBouton(pg, v) { await pg.tap(`#choix-boutons button[data-v="${v}"]`); await attendre(pg); }
const msg = (pg) => pg.textContent('#message');
const desactive = (pg, id) => pg.$eval(id, (b) => b.disabled);
async function fermerVisionneuse(pg) { await pg.tap('#vis-fermer'); await pg.waitForSelector('#visionneuse', { state: 'hidden' }); }
const boutonsVisionneuse = (pg) => pg.evaluate(() => ['vis-moins', 'vis-zoom', 'vis-plus', 'vis-partager', 'vis-actualiser', 'vis-fermer']
  .filter((id) => { const e = document.getElementById(id); return e && !e.hidden && e.offsetParent !== null; }));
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
async function synchroniser(pg) {
  const d0 = await pg.evaluate(() => +(document.documentElement.dataset.synchroDebuts || 0));
  await pg.evaluate(() => window.dispatchEvent(new Event('online')));
  const fini = await pg.waitForFunction((d0) => { const d = document.documentElement.dataset; return +(d.synchroDebuts || 0) > d0 && d.synchroFins === d.synchroDebuts; }, d0, { timeout: 30000 }).then(() => true).catch(() => false);
  if (!fini) { ko++; console.log('KO  synchro non terminée en 30 s'); }
  await pg.waitForTimeout(200);
}
async function brancherNas(pg, adresse, cle) {
  await menu(pg, '#btn-reglages');
  await pg.waitForSelector('#dlg-reglages:not([hidden])');
  await pg.evaluate((a) => { window.__adresseNasTest = a; }, adresse); /* v1.37 : adresse du NAS intégrée (faux NAS) */
  await pg.fill('#reglage-cle', cle);
  await pg.tap('#reglages-tester');
  await pg.waitForFunction(() => { const p = document.querySelector('#reglages-test'); return p.textContent && p.dataset.etat !== 'en-cours'; }, null, { timeout: 40000 });
  const r = await pg.textContent('#reglages-test');
  await pg.tap('#reglages-fermer');
  return r;
}
// Boutons visibles d'une barre : tous dans l'écran, aucun chevauchement.
const controleBarre = (pg, sel) => pg.evaluate((sel) => {
  const W = document.documentElement.clientWidth;
  const bs = [...document.querySelectorAll(`${sel} > button, ${sel} > label, ${sel} > div > button`)]
    .filter((b) => !b.hidden && b.offsetParent !== null && getComputedStyle(b).display !== 'none')
    .map((b) => { const r = b.getBoundingClientRect(); return { id: b.id || b.textContent.trim(), g: r.left, d: r.right, h: r.top, b: r.bottom }; });
  const hors = bs.filter((r) => r.g < -0.5 || r.d > W + 0.5).map((r) => r.id);
  const chevauchent = [];
  for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
    const a = bs[i], c = bs[j];
    if (Math.min(a.d, c.d) - Math.max(a.g, c.g) > 0.5 && Math.min(a.b, c.b) - Math.max(a.h, c.h) > 0.5) chevauchent.push(`${a.id}/${c.id}`);
  }
  return { n: bs.length, hors, chevauchent, ids: bs.map((r) => r.id) };
}, sel);

// Boîte (unités 827) de l'aplat d'un cadre dans une fenêtre d'une image (data URL) : px = (u − u0) × k.
async function boiteCouleur(pg, dataUrl, k, ox, oy, fenetre, genre) {
  return pg.evaluate(async ([dataUrl, k, ox, oy, f, genre]) => {
    const img = new Image(); img.src = dataUrl; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
    const x0 = Math.max(0, Math.floor(ox + f[0] * k)), y0 = Math.max(0, Math.floor(oy + f[1] * k));
    const x1 = Math.min(c.width, Math.ceil(ox + f[2] * k)), y1 = Math.min(c.height, Math.ceil(oy + f[3] * k));
    const d = ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data;
    // Aplats pâles des cadres : jaune pâle (étape), bleu-gris pâle (total PAX) ; les chiffres foncés n'en font pas partie.
    const ok = genre === 'jaune' ? (r, g, b) => r > 225 && g > 225 && r - b > 20 : (r, g, b) => r > 185 && b > 215 && b - r > 8;
    let gx = Infinity, gy = Infinity, dx = -Infinity, dy = -Infinity;
    for (let y = 0; y < y1 - y0; y++) for (let x = 0; x < x1 - x0; x++) {
      const i = (y * (x1 - x0) + x) * 4;
      if (ok(d[i], d[i + 1], d[i + 2])) { gx = Math.min(gx, x); dx = Math.max(dx, x); gy = Math.min(gy, y); dy = Math.max(dy, y); }
    }
    if (gx === Infinity) return null;
    const u = (px, o) => (px - o) / k;
    return { x0: u(x0 + gx, ox), x1: u(x0 + dx + 1, ox), y0: u(y0 + gy, oy), y1: u(y0 + dy + 1, oy) };
  }, [dataUrl, k, ox, oy, fenetre, genre]);
}

(async () => {
  const fiche = await import(pathToFileURL(path.join(RACINE, 'js', 'fiche.js')).href);
  const impression = await import(pathToFileURL(path.join(RACINE, 'js', 'impression.js')).href);
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const NAS = BASE + 'faux-nas';
  const nav = await webkit.launch();
  console.log('WebKit', nav.version());
  const images = [];
  const exterieures = [];
  FAUX_SYNC.remettre();
  const CLE0 = FAUX_NAS.cle;

  const appareil = async (nom, options = IPAD) => {
    const ctx = await nav.newContext({ ...options, serviceWorkers: 'block', acceptDownloads: true });
    await ctx.clock.install({ time: new Date('2030-03-11T07:00:00Z') });
    await ctx.route('**/*', (route) => {
      const u = route.request().url();
      if (u.startsWith(BASE) || u.startsWith('blob:') || u.startsWith('data:')) return route.continue();
      exterieures.push(u);
      return route.abort();
    });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => {
      if (/faux-nas\/.*due to access control checks/.test(e.message)) return;
      ko++; console.log(`KO  erreur JavaScript (${nom}) :`, e.message);
    });
    pg.on('dialog', (d) => { ko++; console.log(`KO  fenêtre du navigateur (${nom}) :`, d.type()); d.dismiss(); });
    await pg.goto(BASE);
    await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
    return { ctx, pg };
  };

  // Journée fictive : 10/03/2030 TTTT→PPPP ; 11/03/2030 PPPP→QQQQ→RRRR→SSSS→PPPP→TTTT ; 12/03/2030 PPPP→TTTT.
  const LOGS = {
    a: { dep: 'TTTT', arr: 'PPPP', date: 'Mar 10, 2030', etd: '1500', eta: '1630' },
    b: { dep: 'PPPP', arr: 'QQQQ', date: 'Mar 11, 2030', etd: '0830', eta: '0915' },
    c: { dep: 'QQQQ', arr: 'RRRR', date: 'Mar 11, 2030', etd: '1000', eta: '1100' },
    d: { dep: 'RRRR', arr: 'SSSS', date: 'Mar 11, 2030', etd: '1145', eta: '1300' },
    e: { dep: 'SSSS', arr: 'PPPP', date: 'Mar 11, 2030', etd: '1400', eta: '1520' },
    f: { dep: 'PPPP', arr: 'TTTT', date: 'Mar 11, 2030', etd: '1600', eta: '1730' },
    g: { dep: 'PPPP', arr: 'TTTT', date: 'Mar 12, 2030', etd: '0900', eta: '1030' },
  };
  const A = await appareil('iPad A');
  const pA = A.pg;

  // ===== F37 / F40 : FDM =====
  const FDM11 = { numero: '00911/2030', date: '11/03/2030', etapes: [etapeFdm('PPPP', 'QQQQ', 'KLM', 'MILAN 9Q'), etapeFdm('QQQQ', 'RRRR', 'NOP')] };
  await importer(pA, [await fdm('FDM fictive 911.pdf', FDM11)]);
  vrai('FDM importée seule (pas encore de fiche ce jour)', /FDM 911\/2030 du 11\/03\/2030 importée \(aucune fiche de ce jour/.test(await msg(pA)), await msg(pA));
  // Ordre mélangé : log, FDM d'un autre jour, log, log
  const logB = await fauxLog(LOGS.b);
  await importer(pA, [logB, await fdm('FDM fictive 910.pdf', { numero: '00910/2030', date: '10/03/2030', etapes: [etapeFdm('TTTT', 'PPPP', 'XYZ', 'MILAN 3C')] }), await fauxLog(LOGS.a), await fauxLog(LOGS.c)]);
  verif('3 fiches + 2 FDM', [(await docs(pA)).fiches.length, (await docs(pA)).fdm.length], [3, 2]);
  const vue = async (n) => { await aller(pA, n); const t = await textes(pA); return [t.fdm || '', t.etape || '', t.indicatif || '']; };
  verif('Fiche du 10/03 : FDM, étape, indicatif de la FDM du 10', await vue(1), ['FDM 910/2030', '1', '3C']);
  verif('PPPP→QQQQ : étape 1, MILAN 9Q (la FDM gagne sur le log « 7M »)', await vue(2), ['FDM 911/2030', '1', '9Q']);
  verif('QQQQ→RRRR : étape 2, sans MILAN → reprend 9Q', await vue(3), ['FDM 911/2030', '2', '9Q']);
  verif('Copilote du Carnet (colonne PIL)', [(await ficheDe(pA, 'TTTT', 'PPPP')).carnet.copi, (await ficheDe(pA, 'PPPP', 'QQQQ')).carnet.copi, (await ficheDe(pA, 'QQQQ', 'RRRR')).carnet.copi], ['XYZ', 'KLM', 'NOP']);
  verif('Bouton FDM actif (fiche du 11)', await desactive(pA, '#btn-fdm'), false);
  // Valeur tapée à la main protégée
  await aller(pA, 2);
  await saisir(pA, 'indicatif', '8X');
  await importer(pA, [await fdm('FDM fictive 921.pdf', { ...FDM11, numero: '00921/2030' })]);
  let q = await question(pA);
  verif('Nouvelle FDM du même jour : confirmation simple', q && [q.titre, q.oui, q.non], ['Remplacer la FDM du 11/03/2030 ?', 'Oui', 'Fermer']);
  await repondre(pA, true);
  q = await question(pA);
  verif('Indicatif tapé à la main : on demande avant de remplacer', q && [q.titre, q.oui, q.non], ['Remplacer les valeurs tapées à la main par celles de la FDM ?', 'Oui', 'Fermer']);
  await repondre(pA, false);
  verif('« Fermer » : indicatif tapé gardé, numéro de FDM mis à jour', await vue(2), ['FDM 921/2030', '1', '8X']);
  verif('Une seule FDM pour le 11 (remplacée)', (await docs(pA)).fdm.map((x) => x.fdm).sort(), ['910/2030', '921/2030']);
  // Log importé après : fiche d'un jour sans FDM → bouton FDM grisé
  await importer(pA, [await fauxLog(LOGS.g)]);
  await aller(pA, 4);
  verif('Fiche du 12/03 (pas de FDM) : bouton FDM grisé, pas de numéro', [await desactive(pA, '#btn-fdm'), (await textes(pA)).fdm || ''], [true, '']);

  // ===== F32 : case FDM =====
  await aller(pA, 2);
  await ouvrirSaisie(pA, 'fdm');
  verif('F32 : clavier numérique', await pA.$eval('#saisie-valeur', (i) => i.inputMode), 'numeric');
  await pA.fill('#saisie-valeur', '0342030');
  await pA.tap('#saisie-valider');
  await pA.waitForSelector('#dlg-saisie', { state: 'hidden' });
  verif('F32 : « 0342030 » → « FDM 034/2030 », recopié sur l’étape suivante du jour, pas avant', [(await vue(2))[0], (await vue(3))[0], (await vue(1))[0]], ['FDM 034/2030', 'FDM 034/2030', 'FDM 910/2030']);
  await aller(pA, 3);
  await saisir(pA, 'fdm', '');
  verif('F32 : case vide → rien d’écrit (ni à l’écran ni dans le PDF)', [(await textes(pA)).fdm || '', (await ficheDe(pA, 'QQQQ', 'RRRR')).fdm || ''], ['', '']);
  await pA.screenshot({ path: path.join(SORTIES, 'v110-f32-fdm.png') }); images.push('v110-f32-fdm.png');

  // ===== F38 : visionneuse FDM, Actualiser Fiche =====
  await pA.tap('#btn-fdm');
  await pA.waitForSelector('#visionneuse:not([hidden])');
  verif('F38 : visionneuse FDM : ni −, ni 100 %, ni + ; Partager, Actualiser Fiche, Fermer', await boutonsVisionneuse(pA), ['vis-partager', 'vis-actualiser', 'vis-fermer']);
  await pA.tap('#vis-actualiser');
  q = await question(pA);
  verif('Actualiser (FDM) : confirmation', q && [q.titre, q.oui, q.non], ['Actualiser les fiches avec la FDM ?', 'Oui', 'Fermer']);
  await repondre(pA, true);
  await pA.waitForSelector('#visionneuse', { state: 'hidden' });
  verif('Actualiser (FDM) : numéro, étape, indicatif repris de la FDM (même tapés)', [await vue(2), await vue(3)], [['FDM 921/2030', '1', '9Q'], ['FDM 921/2030', '2', '9Q']]);

  // ===== F38 : visionneuse LOG, Actualiser Fiche =====
  await aller(pA, 2);
  const avantLog = await textes(pA);
  await saisir(pA, 'etd', '0900');
  await saisir(pA, 'pax', '12');
  await saisir(pA, 'fl', '250');
  await pA.tap('#btn-log');
  await pA.waitForSelector('#visionneuse:not([hidden])');
  verif('F38 : visionneuse LOG : Partager, Actualiser Fiche, Fermer', await boutonsVisionneuse(pA), ['vis-partager', 'vis-actualiser', 'vis-fermer']);
  verif('F38 : zoom au pincement seulement (100 % au départ)', await pA.$eval('#visionneuse', (v) => v.dataset.zoom), '100');

  // ===== F41 : Partager =====
  const original = logB.buffer;
  await pA.evaluate(() => {
    window.__partage = null;
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(navigator, 'share', { configurable: true, value: async (d) => {
      const f = d.files[0]; const o = new Uint8Array(await f.arrayBuffer());
      let s = ''; for (const x of o) s += String.fromCharCode(x);
      window.__partage = { nom: f.name, type: f.type, b64: btoa(s) };
    } });
  });
  await pA.tap('#vis-partager');
  await pA.waitForFunction(() => window.__partage);
  const partage = await pA.evaluate(() => window.__partage);
  verif('F41 : partage du PDF d’origine (nom et contenu identiques à l’import)', [partage.nom, partage.type, partage.b64 === original.toString('base64')], ['log-fictif-PPPP-QQQQ-0830.pdf', 'application/pdf', true]);
  await pA.evaluate(() => Object.defineProperty(navigator, 'share', { configurable: true, value: async () => { throw new DOMException('annulé', 'AbortError'); } }));
  let telechargement = false;
  const surDl = () => { telechargement = true; };
  pA.on('download', surDl);
  await pA.tap('#vis-partager');
  await pA.waitForTimeout(800);
  pA.off('download', surDl);
  verif('F41 : partage annulé : aucun message d’erreur, aucun téléchargement', [await pA.$eval('#message', (m) => m.classList.contains('erreur')), telechargement], [false, false]);
  await pA.evaluate(() => { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true }); });
  const [dl] = await Promise.all([pA.waitForEvent('download'), pA.tap('#vis-partager')]);
  const dlOctets = fs.readFileSync(await dl.path());
  verif('F41 : sans partage de fichiers : téléchargement du PDF d’origine', [dl.suggestedFilename(), dlOctets.equals(original)], ['log-fictif-PPPP-QQQQ-0830.pdf', true]);

  await pA.tap('#vis-actualiser');
  q = await question(pA);
  verif('Actualiser (LOG) : confirmation', q && [q.titre, q.oui, q.non], ['Actualiser la fiche avec le log ?', 'Oui', 'Fermer']);
  await repondre(pA, true);
  await pA.waitForSelector('#visionneuse', { state: 'hidden' });
  await aller(pA, 2);
  const t2 = await textes(pA);
  verif('Actualiser (LOG) : ETD et FL du log ; PAX, FDM, étape, indicatif de la FDM gardés', [t2.etd, t2.fl, t2.pax, t2.fdm, t2.etape, t2.indicatif], [avantLog.etd, avantLog.fl, '12', 'FDM 921/2030', '1', '9Q']);

  // ===== F33 / F34 : PAX remonté, total centré =====
  await saisir(pA, 'pax', '88');
  const geo = await pA.evaluate(() => {
    const t = document.querySelector('#calque-textes text[data-cle="paxTotal"]');
    const b = t.getBBox();
    return { x0: b.x, x1: b.x + b.width, y0: b.y, y1: b.y + b.height, taille: parseFloat(t.getAttribute('font-size')) };
  });
  const CP = fiche.CADRE_PAX, CE = fiche.CADRE_ETAPE, DY = fiche.DY_PAX;
  const cadre = { x0: CP.x0, x1: CP.x1, y0: CP.y0 + DY, y1: CP.y1 + DY };
  vrai('F34 : total PAX « 88 » dans le cadre bleu (écran)', geo.x0 >= cadre.x0 && geo.x1 <= cadre.x1 && geo.y0 >= cadre.y0 - 2 && geo.y1 <= cadre.y1 + 2, JSON.stringify(geo));
  vrai('F34 : centré horizontalement (± 1)', Math.abs((geo.x0 + geo.x1) / 2 - (cadre.x0 + cadre.x1) / 2) <= 1, ((geo.x0 + geo.x1) / 2).toFixed(2));
  verif('F33 : centre du cadre PAX = centre du cadre étape (constantes, ± 0,5)', Math.abs((cadre.y0 + cadre.y1) / 2 - (CE.y0 + CE.y1) / 2) <= 0.5, true);
  // Zones décalées : pas de chevauchement avec les autres zones tapables (qui ne bougent pas)
  const dest = fiche.ZONES_DECALEES.map((z) => ({ x: z.x, y: z.y + DY, l: z.l, h: z.h }));
  const bougent = ['pax', 'fret'];
  const inter = (a, b) => Math.max(0, Math.min(a.x + a.l, b[0] + b[2]) - Math.max(a.x, b[0])) * Math.max(0, Math.min(a.y + a.h, b[1] + b[3]) - Math.max(a.y, b[1]));
  const chevauche = [];
  for (const c of fiche.CHAMPS) if (!bougent.includes(c.cle)) for (const z of dest) if (inter(z, c.zone) > 1) chevauche.push(c.cle);
  for (const [k, zc] of Object.entries(fiche.ZONES_CALCULEES)) if (!['paxTotal', 'pob'].includes(k)) for (const z of dest) if (inter(z, zc) > 1) chevauche.push(k);
  verif('F33 : blocs remontés sans chevaucher les autres cases', chevauche, []);
  // Écran : mesure des pixels (cadre jaune de l'étape, cadre bleu du PAX)
  const svgBox = await pA.$eval('#fiche', (s) => { s.scrollIntoView({ block: 'start' }); const r = s.getBoundingClientRect(); return { l: r.width }; });
  const capture = 'data:image/png;base64,' + (await pA.locator('#fiche').screenshot()).toString('base64');
  const kE = (svgBox.l * 2) / 827;
  const rendu = await nav.newPage();
  await rendu.goto(BASE + 'tests/rendu.html');
  await rendu.waitForFunction(() => window.rendre);
  const jE = await boiteCouleur(rendu, capture, kE, 0, 0, [CE.x0 - 8, CE.y0 - 8, CE.x1 + 8, CE.y1 + 8], 'jaune');
  const bE = await boiteCouleur(rendu, capture, kE, 0, 0, [CP.x0 - 3, CP.y0 + DY - 3, CP.x1 + 3, CP.y1 + DY + 3], 'bleu');
  const cy = (b) => b && (b.y0 + b.y1) / 2;
  vrai('F33 : écran : centre du cadre PAX = centre du cadre étape (± 0,5)', jE && bE && Math.abs(cy(jE) - cy(bE)) <= 0.5, `étape ${JSON.stringify(jE)} / PAX ${JSON.stringify(bE)}`);
  // PDF : même mesure sur le rendu de la feuille
  await menu(pA, '#btn-pdf');
  await pA.waitForSelector('#dlg-pdf:not([hidden])');
  const [dlPdf] = await Promise.all([pA.waitForEvent('download'), pA.tap('#pdf-telecharger')]);
  const pdf = fs.readFileSync(await dlPdf.path());
  await pA.tap('#pdf-fermer').catch(() => {});
  if (await pA.isVisible('#dlg-pdf')) await pA.evaluate(() => { document.getElementById('dlg-pdf').hidden = true; });
  const ECH = 8;
  const imgPdf = await rendu.evaluate(([b, e]) => window.rendre(b, 1, e), [pdf.toString('base64'), ECH]);
  const kP = impression.K * fiche.S * ECH; // fiche 1 de la feuille : à gauche, en haut
  const jP = await boiteCouleur(rendu, imgPdf, kP, 0, 0, [CE.x0 - 8, CE.y0 - 8, CE.x1 + 8, CE.y1 + 8], 'jaune');
  const bP = await boiteCouleur(rendu, imgPdf, kP, 0, 0, [CP.x0 - 3, CP.y0 + DY - 3, CP.x1 + 3, CP.y1 + DY + 3], 'bleu');
  vrai('F33 : PDF : centre du cadre PAX = centre du cadre étape (± 0,5)', jP && bP && Math.abs(cy(jP) - cy(bP)) <= 0.5, `étape ${cy(jP)?.toFixed(2)} / PAX ${cy(bP)?.toFixed(2)}`);
  vrai('F33 : écran = PDF (cadre PAX, ± 1)', bE && bP && Math.abs(bE.y0 - bP.y0) <= 1 && Math.abs(bE.x0 - bP.x0) <= 1, `écran ${JSON.stringify(bE)} PDF ${JSON.stringify(bP)}`);
  await rendu.close();

  // ===== F35 / F39 : corbeille =====
  const b0 = await ficheDe(pA, 'PPPP', 'QQQQ');
  await ecrireFiche(pA, b0.id, { fret: '40', slot1: '0800', slot2: '0810', blocDep: '0835', blocArr: '0920', fuelDep: '3000', fuelArr: '2200' });
  await aller(pA, 2);
  await note(pA, 400, 800, 'Note fictive');
  await pA.tap('#btn-supprimer');
  await pA.waitForSelector('#dlg-corbeille:not([hidden])');
  verif('F35 : corbeille : 3 boutons + Fermer, sans texte', await pA.evaluate(() => {
    const d = document.getElementById('dlg-corbeille');
    return [[...d.querySelectorAll('button')].filter((b) => b.offsetParent).map((b) => b.textContent.trim()), [...d.querySelectorAll('p')].filter((p) => p.offsetParent && p.textContent.trim()).length];
  }), [['Supprimer la saisie', 'Effacer notes', 'Supprimer la fiche', 'Fermer'], 0]);
  verif('F35 : couleurs (orange, rouge doux, Fermer rouge)', await pA.evaluate(() => ['corbeille-saisie', 'corbeille-fiche', 'corbeille-fermer'].map((id) => getComputedStyle(document.getElementById(id)).color)), ['rgb(200, 90, 0)', 'rgb(224, 0, 0)', 'rgb(224, 0, 0)']);
  await pA.screenshot({ path: path.join(SORTIES, 'v110-corbeille.png') }); images.push('v110-corbeille.png');
  await pA.tap('#corbeille-saisie');
  q = await question(pA);
  verif('F35 : « Supprimer la saisie » : confirmation', q && [q.titre, q.oui, q.non], ['Supprimer la saisie de l’étape 1 ?', 'Oui', 'Fermer']);
  await repondre(pA, true);
  let b1 = await ficheDe(pA, 'PPPP', 'QQQQ');
  verif('F35 : saisie effacée (PAX, FRET, SLOT, cases jaunes et vertes)', ['pax', 'fret', 'slot1', 'slot2', 'blocDep', 'blocArr', 'fuelDep', 'fuelArr'].map((k) => b1[k] || ''), ['', '', '', '', '', '', '', '']);
  verif('F35 : le reste est gardé (notes, FDM, étape, indicatif, ETD, copilote)', [b1.notes.length, b1.fdm, b1.etape, b1.indicatif, b1.etd, b1.carnet.copi], [1, '921/2030', '1', '9Q', '0830', 'KLM']);
  const tb = await textes(pA);
  verif('F35 : écran : total PAX, POB, temps bloc, conso réelle et Δ disparus', ['paxTotal', 'pob', 'tempsBloc', 'consoReelle', 'delta'].map((k) => tb[k] || ''), ['', '', '', '', '']);
  await pA.tap('#btn-supprimer');
  await pA.tap('#corbeille-notes');
  q = await question(pA);
  verif('F39 : « Effacer notes » : confirmation', q && q.titre, 'Effacer les notes de l’étape 1 ?');
  await repondre(pA, true);
  b1 = await ficheDe(pA, 'PPPP', 'QQQQ');
  verif('F39 : notes effacées, le reste gardé', [b1.notes.length, b1.fdm, b1.etd], [0, '921/2030', '0830']);

  // ===== F36 : marque Carnet =====
  verif('F36 : plus de marque « Carnet : envoyé » sur l’écran de la fiche', await pA.evaluate(() => !!document.querySelector('#navigation #marque-carnet') || !!document.querySelector('#scene #marque-carnet')), false);
  await ecrireFiche(pA, b1.id, { carnet: { ...b1.carnet, envoyeLe: '2030-03-11T10:00:00Z' } });
  await aller(pA, 2);
  await pA.tap('#btn-carnet');
  await pA.waitForSelector('#dlg-carnet:not([hidden])');
  const marque = await pA.$eval('#dlg-carnet #marque-carnet', (m) => [m.hidden, m.textContent]);
  vrai('F36 : « Carnet : envoyé le … » en haut de la fenêtre Carnet', !marque[0] && /^Carnet : envoyé le /.test(marque[1]), marque[1]);
  await pA.tap('#carnet-fermer');
  await aller(pA, 3);
  await pA.tap('#btn-carnet');
  verif('F36 : étape non envoyée : pas de marque', await pA.$eval('#dlg-carnet #marque-carnet', (m) => m.hidden), true);
  await pA.tap('#carnet-fermer');

  // ===== F42 : FLYOPS =====
  const VOLS = [
    { date: '10-03-30', dep: 'TTTT', etd: '15:00', eta: '16:30', arr: 'PPPP' }, { date: '11-03-30', dep: 'PPPP', etd: '08:30', eta: '09:15', arr: 'QQQQ' },
    { date: '11-03-30', dep: 'QQQQ', etd: '10:00', eta: '11:00', arr: 'RRRR' }, { date: '11-03-30', dep: 'RRRR', etd: '11:45', eta: '13:00', arr: 'SSSS' },
    { date: '11-03-30', dep: 'SSSS', etd: '14:00', eta: '15:20', arr: 'PPPP' }, { date: '11-03-30', dep: 'PPPP', etd: '16:00', eta: '17:30', arr: 'TTTT' },
  ];
  await importer(pA, [fichier('FLIGHT CONFIRMATION FICTIVE - V1.pdf', await fabriquerFlyops(PDFLib, { book: 'Z.30.03.999.0', version: 1, vols: VOLS }))]);
  const actifs = async (id) => { const r = []; for (let n = 1; n <= 4; n++) { await aller(pA, n); r.push(!(await desactive(pA, id))); } return r; };
  verif('FLYOPS V1 (10 et 11/03) : bouton actif sur les fiches de ces dates, grisé le 12', await actifs('#btn-flyops'), [true, true, true, false]);
  await aller(pA, 1);
  await pA.tap('#btn-flyops');
  await pA.waitForSelector('#visionneuse:not([hidden])');
  verif('FLYOPS : visionneuse sans Actualiser Fiche', [await boutonsVisionneuse(pA), await pA.textContent('#visionneuse-titre')], [['vis-partager', 'vis-fermer'], 'FLYOPS Z.30.03.999.0 V1']);
  await fermerVisionneuse(pA);
  await importer(pA, [fichier('FLIGHT CONFIRMATION FICTIVE - V2.pdf', await fabriquerFlyops(PDFLib, { book: 'Z.30.03.999.0', version: 2, vols: VOLS.slice(1) }))]);
  verif('FLYOPS V2 (11/03 seulement) remplace la V1', [await actifs('#btn-flyops'), (await docs(pA)).flyops.map((x) => x.version)], [[false, true, true, false], [2]]);
  await importer(pA, [fichier('AUTRE CONFIRMATION FICTIVE.pdf', await fabriquerFlyops(PDFLib, { book: 'Z.30.03.777.0', version: 1, vols: VOLS.slice(2, 3) }))]);
  q = await question(pA);
  verif('Autre Book number pour le 11/03 : on demande lequel garder', q && [q.type, q.boutons.map((b) => b.libelle)], ['choix', ['Garder Z.30.03.777.0', 'Garder Z.30.03.999.0']]);
  await choisirBouton(pA, 'ancien');
  verif('« Garder Z.30.03.999.0 » : l’autre n’est pas importé', (await docs(pA)).flyops.map((x) => x.book), ['Z.30.03.999.0']);

  // ===== F42 : FUEL =====
  const FUELS = {
    PPPP10: { oaci: 'PPPP', nom: 'Ville Fictive', eta: 'March 10, 2030 1630', etd: 'March 11, 2030 0830', suivante: 'QQQQ' },
    QQQQ11: { oaci: 'QQQQ', eta: 'March 11, 2030 0915', etd: 'March 11, 2030 1000', suivante: 'RRRR' },
    RRRR11: { oaci: 'RRRR', eta: 'March 11, 2030 1100', etd: 'March 11, 2030 1145', suivante: 'SSSS' },
    SSSS11: { oaci: 'SSSS', eta: 'March 11, 2030 1300', etd: 'March 11, 2030 1400', suivante: 'PPPP' },
    PPPP11: { oaci: 'PPPP', nom: 'Ville Fictive', eta: 'March 11, 2030 1520', etd: 'March 11, 2030 1600', suivante: 'TTTT' },
  };
  // FUEL avant le log : SSSS (aucune fiche à SSSS pour l'instant) → gardé sans question
  await importer(pA, [await fuel('FUEL SSSS 11 MAR.pdf', FUELS.SSSS11)]);
  verif('FUEL importé avant le log : gardé sans question', [await question(pA), (await docs(pA)).fuel.length], [null, 1]);
  await importer(pA, [await fuel('FUEL PPPP 10 MAR.pdf', FUELS.PPPP10), await fauxLog(LOGS.d), await fuel('FUEL QQQQ 11 MAR.pdf', FUELS.QQQQ11), await fauxLog(LOGS.e),
    await fuel('FUEL RRRR 11 MAR.pdf', FUELS.RRRR11), await fuel('FUEL PPPP 11 MAR.pdf', FUELS.PPPP11), await fauxLog(LOGS.f)]);
  verif('5 FUEL et 3 logs importés ensemble, sans question', [await question(pA), (await docs(pA)).fuel.length, (await docs(pA)).fiches.length], [null, 5, 7]);
  const choixFuel = async (n) => {
    await aller(pA, n);
    if (await desactive(pA, '#btn-fuel')) return 'grisé';
    await pA.tap('#btn-fuel');
    const c = await question(pA);
    await pA.tap('#choix-boutons button[data-v="fermer"]');
    return c.boutons.map((b) => `${b.libelle}${b.actif ? '' : ' (grisé)'}`).join(' / ');
  };
  const vues = [];
  for (let n = 1; n <= 8; n++) vues.push(await choixFuel(n));
  verif('Bouton FUEL de chaque étape (Départ / Arrivée)', vues, [
    'Départ TTTT (grisé) / Arrivée PPPP / Fermer', 'Départ PPPP / Arrivée QQQQ / Fermer', 'Départ QQQQ / Arrivée RRRR / Fermer',
    'Départ RRRR / Arrivée SSSS / Fermer', 'Départ SSSS / Arrivée PPPP / Fermer', 'Départ PPPP / Arrivée TTTT (grisé) / Fermer', 'grisé', 'grisé']);
  await aller(pA, 2);
  await pA.tap('#btn-fuel');
  await pA.screenshot({ path: path.join(SORTIES, 'v110-fuel-choix.png') }); images.push('v110-fuel-choix.png');
  verif('Choix FUEL : « Fermer » rouge', await pA.$eval('#choix-boutons button[data-v="fermer"]', (b) => getComputedStyle(b).color), 'rgb(224, 0, 0)');
  await pA.tap('#choix-boutons button[data-v="depart"]');
  await pA.waitForSelector('#visionneuse:not([hidden])');
  const titreFuel = await pA.textContent('#visionneuse-titre');
  verif('Départ PPPP du 11 : « FUEL PPPP 10 MAR » (ETD 11/03 08:30), sans Actualiser', [/^FUEL PPPP \(ETA 10\/03 16:30, ETD 11\/03 08:30\)/.test(titreFuel), await boutonsVisionneuse(pA)], [true, ['vis-partager', 'vis-fermer']]);
  await fermerVisionneuse(pA);
  await aller(pA, 6);
  await pA.tap('#btn-fuel');
  await pA.tap('#choix-boutons button[data-v="depart"]');
  await pA.waitForSelector('#visionneuse:not([hidden])');
  vrai('Second départ de PPPP le même jour : « FUEL PPPP 11 MAR » (ETD 16:00)', /ETD 11\/03 16:00/.test(await pA.textContent('#visionneuse-titre')), await pA.textContent('#visionneuse-titre'));
  await fermerVisionneuse(pA);
  // Deux FUEL pour le même côté → question, « Fermer » = pas importé
  await importer(pA, [await fuel('FUEL QQQQ bis.pdf', { oaci: 'QQQQ', eta: 'March 11, 2030 0945', etd: 'March 11, 2030 1030' })]);
  q = await question(pA);
  vrai('Deux FUEL pour l’arrivée de PPPP – QQQQ : question claire', q && /^Deux FUEL pour l’arrivée de PPPP – QQQQ du 11\/03\/2030/.test(q.titre) && q.oui === 'Oui' && q.non === 'Fermer', q && q.titre);
  await repondre(pA, false);
  verif('« Fermer » : le nouveau FUEL n’est pas gardé', (await docs(pA)).fuel.length, 5);
  // Même escale, mêmes ETA/ETD → remplacement après confirmation
  await importer(pA, [await fuel('FUEL QQQQ autre fournisseur.pdf', { ...FUELS.QQQQ11, modele: 2, eta: '11 March 2030 09:15', etd: '11 March 2030 10:00' })]);
  q = await question(pA);
  vrai('Même escale et mêmes heures : « Remplacer le FUEL QQQQ … ? »', q && /^Remplacer le FUEL QQQQ/.test(q.titre), q && q.titre);
  await repondre(pA, true);
  verif('Remplacé (toujours 5 FUEL, nouveau fichier)', [(await docs(pA)).fuel.length, (await docs(pA)).fuel.filter((x) => x.oaci === 'QQQQ').map((x) => x.nom)], [5, ['FUEL QQQQ autre fournisseur.pdf']]);
  // Aucun départ / arrivée à moins de 3 h
  await importer(pA, [await fuel('FUEL PPPP tard.pdf', { oaci: 'PPPP', etd: 'March 11, 2030 2000' })]);
  q = await question(pA);
  vrai('Aucun vol à moins de 3 h : question claire', q && /aucun vol ne correspond/.test(q.titre), q && q.titre);
  await repondre(pA, false);
  verif('« Fermer » : pas gardé', (await docs(pA)).fuel.length, 5);
  // PDF inconnu
  const autre = await PDFLib.PDFDocument.create();
  autre.addPage([595, 842]).drawText('Document fictif sans rapport', { x: 50, y: 700, size: 14, font: await autre.embedFont(PDFLib.StandardFonts.Helvetica) });
  await importer(pA, [fichier('autre.pdf', await autre.save())]);
  vrai('PDF inconnu : message clair, rien importé', /autre\.pdf : PDF non reconnu/.test(await msg(pA)) && (await docs(pA)).fiches.length === 7, await msg(pA));

  // ===== Barre : iPad paysage =====
  await aller(pA, 2);
  let barre = await controleBarre(pA, '#navigation');
  verif('Barre iPad paysage : tout dans l’écran, rien ne se chevauche', [barre.hors, barre.chevauchent], [[], []]);
  await pA.locator('#navigation').screenshot({ path: path.join(SORTIES, 'v110-barre-ipad-paysage.png') }); images.push('v110-barre-ipad-paysage.png');

  // ===== Synchro vers un 2e appareil =====
  FAUX_SYNC.remettre();
  const rA = await brancherNas(pA, NAS, CLE0);
  vrai('A branché sur le faux NAS', /OK|réussi|fonctionne/i.test(rA), rA);
  await synchroniser(pA); await synchroniser(pA);
  const B = await appareil('iPad B');
  const pB = B.pg;
  await brancherNas(pB, NAS, CLE0);
  await synchroniser(pB); await synchroniser(pB);
  const dA = await docs(pA), dB = await docs(pB);
  verif('B reçoit fiches, FDM, FLYOPS et FUEL', [dB.fiches.length, dB.fdm.length, dB.flyops.length, dB.fuel.length], [dA.fiches.length, dA.fdm.length, dA.flyops.length, dA.fuel.length]);
  const bB = await ficheDe(pB, 'PPPP', 'QQQQ');
  verif('B : FDM, étape, indicatif, corbeille (saisie et notes vides) comme A', [bB.fdm, bB.etape, bB.indicatif, bB.pax || '', bB.fret || '', bB.notes.length], ['921/2030', '1', '9Q', '', '', 0]);
  await aller(pB, 2);
  verif('B : boutons FDM, FLYOPS, FUEL actifs', [await desactive(pB, '#btn-fdm'), await desactive(pB, '#btn-flyops'), await desactive(pB, '#btn-fuel')], [false, false, false]);
  await pB.tap('#btn-fuel');
  await pB.tap('#choix-boutons button[data-v="arrivee"]');
  await pB.waitForSelector('#visionneuse:not([hidden])');
  await pB.waitForSelector('#visionneuse-defile canvas, #visionneuse-defile img', { timeout: 15000 });
  vrai('B : le PDF du FUEL est arrivé et s’affiche', /FUEL QQQQ/.test(await pB.textContent('#visionneuse-titre')), await pB.textContent('#visionneuse-titre'));
  await fermerVisionneuse(pB);
  await pB.tap('#btn-fdm');
  await pB.waitForSelector('#visionneuse:not([hidden])');
  vrai('B : la FDM s’affiche', /^FDM 921\/2030/.test(await pB.textContent('#visionneuse-titre')));
  await fermerVisionneuse(pB);
  // Corbeille sur A → B
  await aller(pA, 3);
  await saisir(pA, 'pax', '5');
  await synchroniser(pA); await synchroniser(pB);
  verif('B : PAX tapé sur A', (await ficheDe(pB, 'QQQQ', 'RRRR')).pax, '5');
  await pA.tap('#btn-supprimer'); await pA.tap('#corbeille-saisie'); await repondre(pA, true);
  await synchroniser(pA); await synchroniser(pB);
  verif('B : « Supprimer la saisie » faite sur A', (await ficheDe(pB, 'QQQQ', 'RRRR')).pax || '', '');

  // ===== Nouvelle journée =====
  await menu(pA, '#btn-nouvelle');
  await pA.waitForSelector('#dlg-confirmer:not([hidden])');
  await pA.tap('#confirmer-oui');
  await pA.waitForTimeout(400);
  const vide = await base(pA);
  verif('Nouvelle journée : fiches, FDM, FLYOPS, FUEL et PDF effacés sur A', [vide.tout.length, vide.logs.length], [0, 0]);
  await synchroniser(pA); await synchroniser(pB); await synchroniser(pB);
  const videB = await base(pB);
  verif('Nouvelle journée : effacé aussi sur B', [videB.tout.length, videB.logs.length], [0, 0]);
  verif('Boutons FDM, FLYOPS, FUEL grisés', [await desactive(pA, '#btn-fdm'), await desactive(pA, '#btn-flyops'), await desactive(pA, '#btn-fuel')], [true, true, true]);
  await A.ctx.close(); await B.ctx.close();

  // ===== Barre en portrait : iPad et téléphones =====
  for (const [nom, opt] of [['ipad-portrait', IPAD_PORTRAIT], ['telephone-390', TEL], ['telephone-412', TEL_ANDROID]]) {
    const P = await appareil(nom, opt);
    await importer(P.pg, [await fauxLog(LOGS.b), await fdm('FDM fictive.pdf', FDM11), await fuel('FUEL PPPP 10 MAR.pdf', FUELS.PPPP10),
      fichier('FLYOPS.pdf', await fabriquerFlyops(PDFLib, { book: 'Z.30.03.999.0', version: 1, vols: VOLS }))]);
    barre = await controleBarre(P.pg, '#navigation');
    verif(`Barre ${nom} : tous les boutons dans l’écran, aucun chevauchement`, [barre.hors, barre.chevauchent], [[], []]);
    const lib = await P.pg.evaluate(() => [document.getElementById('btn-importer').innerText.replace(/\s+/g, ' ').trim(), document.getElementById('btn-carnet').innerText.replace(/\s+/g, ' ').trim(), Math.round(document.getElementById('navigation').getBoundingClientRect().height)]);
    const tel = nom.startsWith('telephone');
    verif(`Barre ${nom} : libellés ${tel ? 'courts' : 'complets'}`, lib.slice(0, 2), tel ? ['Import.', 'Carnet'] : ['Import. PDF', 'Carnet de vol']);
    if (tel) vrai(`Barre ${nom} : 2 lignes de boutons comme en v1.9 (≤ 100 px sans le message)`, await P.pg.evaluate(() => { const ys = new Set([...document.querySelectorAll('#navigation > .bouton, #navigation > label, #navigation .menu-conteneur')].filter((b) => b.offsetParent).map((b) => Math.round(b.getBoundingClientRect().top))); return ys.size <= 2; }), `hauteur ${lib[2]} px`);
    await P.pg.locator('#navigation').screenshot({ path: path.join(SORTIES, `v110-barre-${nom}.png`) }); images.push(`v110-barre-${nom}.png`);
    await P.pg.screenshot({ path: path.join(SORTIES, `v110-ecran-${nom}.png`) }); images.push(`v110-ecran-${nom}.png`);
    await P.pg.tap('#btn-log');
    await P.pg.waitForSelector('#visionneuse:not([hidden])');
    barre = await controleBarre(P.pg, '.visionneuse-barre');
    verif(`Visionneuse ${nom} : Partager, Actualiser Fiche, Fermer dans l’écran`, [barre.hors, barre.chevauchent, barre.ids.filter((x) => /^vis-/.test(x))], [[], [], ['vis-partager', 'vis-actualiser', 'vis-fermer']]);
    await P.pg.locator('.visionneuse-barre').screenshot({ path: path.join(SORTIES, `v110-visionneuse-${nom}.png`) }); images.push(`v110-visionneuse-${nom}.png`);
    await P.ctx.close();
  }

  FAUX_NAS.cle = CLE0;
  verif('Aucune requête vers l’extérieur', exterieures, []);
  await nav.close();
  srv.close();
  console.log('\nCaptures :');
  for (const i of images) console.log(' ', path.join(SORTIES, i));
  console.log(ko ? `\n${ko} échec(s)` : '\nTous les tests de la v1.10 sont OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
