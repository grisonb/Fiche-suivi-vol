// Test ciblé et RAPIDE de la v1.30 (TÉLÉPHONE seulement) : F121 (fiche toujours bord à bord à l'ouverture, même avec des
// notes plus larges que le modèle des deux côtés, comme écrites sur iPad ; recadrage repris si le défilement est perdu ;
// le doigt garde la main ; note atteignable) et F120 (Récapitulatif téléphone : rangée des documents masquée, carte sur
// deux lignes, dixièmes seuls à droite, centrés ; 360 / 412, clair et sombre). iPad : mesures identiques à la v1.29 si
// ANCIEN_V129 = dossier de la v1.29 (git archive). Tout est FICTIF. Captures : tests/sorties/v130-*.png.
// Lancement : outils/nodew.sh tests/v130.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, RACINE } = require('./commun.cjs');

const SORTIES = path.join(RACINE, 'tests', 'sorties');
fs.mkdirSync(SORTIES, { recursive: true });
let ko = 0;
const verif = (nom, obtenu, attendu) => { const ok = JSON.stringify(obtenu) === JSON.stringify(attendu); if (!ok) ko++; console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`); };
const vrai = (nom, cond, detail = '') => verif(nom + (detail ? ` [${detail}]` : ''), !!cond, true);
const TERRAINS = '#Z Europe/Paris\nPPPP 45000 3000 0\nQQQQ 44000 -1000 0\nRRRR 44500 1000 0\nSSSS 45500 2000 0\n';
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
// note fictive « écrite sur iPad » : dépasse le modèle de 120 unités à gauche et à droite
const NOTE = { id: 'n1', x: -120, y: 660, l: 1067, h: 60, droite: 947, runs: [{ t: 'NOTE FICTIVE LARGE ECRITE SUR IPAD, QUI DEPASSE DES DEUX COTES DU MODELE', taille: 14, couleur: 'noir', gras: false, souligne: false }] };

async function fauxLog({ dep, arr, etd, eta }) {
  const d = await PDFLib.PDFDocument.create(); const p = d.addPage([612, 792]); const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const t = (s, x, y) => p.drawText(String(s), { x, y, size: 8, font: f });
  t(`${dep} — ${arr} (Mar 11, 2030) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
  t('ETE', 18, 724); t('0h50m', 18, 712); t('Distance', 65, 724); t('260NM', 65, 712); t('Altitude', 140, 724); t('FL160', 140, 712);
  t('ETD', 246, 724); t(`${etd}Z`, 246, 712); t('ETA', 300, 724); t(`${eta}Z`, 300, 712);
  return { name: `log-fictif-${etd}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) };
}
const ETAPES = [
  { dep: 'RRRR', arr: 'QQQQ', etd: '0500', eta: '0620', bloc: ['0500', '0620'] }, // jour + nuit
  { dep: 'PPPP', arr: 'QQQQ', etd: '0800', eta: '0900', bloc: ['0800', '0900'] }, // jour, note large (iPad)
  { dep: 'SSSS', arr: 'PPPP', etd: '2000', eta: '2100', bloc: ['2000', '2100'] }, // tout de nuit
];
async function preparer(nav, base, ctxOpts) {
  const ctx = await nav.newContext({ deviceScaleFactor: 2, hasTouch: true, serviceWorkers: 'block', timezoneId: 'Europe/Paris', ...ctxOpts });
  await ctx.route('**/ressources/terrains.txt', (r) => r.fulfill({ status: 200, contentType: 'text/plain', body: TERRAINS }));
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { ko++; console.log('KO  erreur JS :', e.message); });
  await pg.goto(base); await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  const logs = []; for (const e of ETAPES) logs.push(await fauxLog(e));
  await pg.setInputFiles('#choix-fichiers', logs);
  await pg.waitForFunction(() => /\/ 3$/.test(document.getElementById('indication').textContent), null, { timeout: 30000 });
  await pg.evaluate(async ([etapes, note]) => {
    const b = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
    const t = await new Promise((ok) => { const q = b.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); });
    const tx = b.transaction('fiches', 'readwrite');
    for (const f of t) { const e = !f.type && etapes.find((x) => x.etd === f.etd); if (e) tx.objectStore('fiches').put({ ...f, blocDep: e.bloc[0], blocArr: e.bloc[1], notes: f.etd === '0800' ? [note] : [] }); }
    await new Promise((ok) => { tx.oncomplete = ok; }); b.close();
  }, [ETAPES, NOTE]);
  await pg.goto(base); await pg.waitForSelector('body[data-pret="1"]'); await pg.waitForTimeout(500);
  return { ctx, pg };
}
const aller = async (pg, n) => {
  if (await pg.isVisible('#recap')) await pg.click(`.recap-carte[data-index="${n - 1}"]`);
  for (let k = 0; k < 10; k++) {
    const m = /Étape (\d+)/.exec(await pg.textContent('#indication'));
    if (m && +m[1] === n) break;
    await pg.click(m && +m[1] > n ? '#btn-prec' : '#btn-suiv'); await pg.waitForTimeout(150);
  }
  await pg.waitForTimeout(300);
};
const versRecap = async (pg) => { for (let k = 0; k < 6 && (await pg.textContent('#indication')) !== 'Récapitulatif'; k++) await pg.click('#btn-suiv'); await pg.waitForSelector('#recap:not([hidden]) .recap-carte'); await pg.waitForTimeout(400); };
const mesure = (pg) => pg.evaluate(() => {
  const im = document.querySelector('#fiche > image').getBoundingClientRect();
  const sc = document.getElementById('scene'), pr = document.querySelector('.page').getBoundingClientRect();
  const n = document.querySelector('#calque-notes rect.note-fond'); const nr = n && n.getBoundingClientRect();
  return { modeleG: Math.round(im.left), modeleL: Math.round(im.width), pageG: Math.round(pr.left), pageL: Math.round(pr.width), scrollLeft: Math.round(sc.scrollLeft), scrollMax: sc.scrollWidth - sc.clientWidth, noteG: nr ? Math.round(nr.left) : null, noteD: nr ? Math.round(nr.right) : null };
});
const recapGeo = (pg) => pg.evaluate(() => [...document.querySelectorAll('#recap-liste .recap-carte, #recap-liste .recap-total, #recap-envoyer, .recap-jour')].map((e) => { const r = e.getBoundingClientRect(); return [e.className, Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; }));

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch();

  // ================= F121 : téléphone, note « iPad » plus large des deux côtés =================
  for (const [lv, hv] of [[390, 844], [360, 780]]) {
    const { ctx, pg } = await preparer(nav, BASE, { viewport: { width: lv, height: hv }, screen: { width: lv, height: hv }, isMobile: true, userAgent: UA });
    if (lv === 390) verif('Version affichée', await pg.textContent('#version'), 'v1.30');
    await aller(pg, 1);
    const sans = await mesure(pg);
    await aller(pg, 2);
    const avec = await mesure(pg);
    verif(`F121 (${lv}) : étape avec note iPad : modèle bord à bord, comme sans note (bord gauche, largeur)`, [avec.modeleG, avec.modeleL], [sans.modeleG, sans.modeleL]);
    vrai(`F121 (${lv}) : la zone des notes dépasse à gauche (hors écran) et à droite`, avec.pageG < 0 && avec.pageL > lv, JSON.stringify(avec));
    // défilement perdu juste après l'ouverture (comme sur le téléphone) : la fiche est recadrée toute seule
    await aller(pg, 3);
    await pg.evaluate(() => { document.getElementById('btn-prec').click(); document.getElementById('scene').scrollLeft = 0; requestAnimationFrame(() => { document.getElementById('scene').scrollLeft = 0; }); });
    await pg.waitForTimeout(500);
    verif(`F121 (${lv}) : décalage perdu à l'ouverture : recadré bord à bord`, (await mesure(pg)).modeleG, sans.modeleG);
    // note atteignable en glissant : bout gauche et bout droit
    await pg.evaluate(() => { document.getElementById('scene').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); document.getElementById('scene').scrollLeft = 0; });
    await pg.waitForTimeout(400);
    const g = await mesure(pg);
    vrai(`F121 (${lv}) : glissé à gauche : le début de la note est visible, la fiche reste où le doigt l'a mise`, g.noteG >= 0 && g.scrollLeft === 0, JSON.stringify(g));
    await pg.evaluate(() => { document.getElementById('scene').scrollLeft = 1e5; });
    await pg.waitForTimeout(200);
    const d = await mesure(pg);
    vrai(`F121 (${lv}) : glissé à droite : la fin de la note est visible (ni coupée, ni déplacée)`, d.noteD <= lv && d.noteD - d.noteG === avec.noteD - avec.noteG, JSON.stringify(d));
    if (lv === 390) await pg.screenshot({ path: path.join(SORTIES, 'v130-telephone-glisse-droite.png') });
    // changer d'étape remet bord à bord
    await aller(pg, 3); await aller(pg, 2);
    verif(`F121 (${lv}) : changer d'étape remet la fiche bord à bord`, (await mesure(pg)).modeleG, sans.modeleG);
    if (lv === 390) await pg.screenshot({ path: path.join(SORTIES, 'v130-telephone-note-ipad.png') });

    // ================= F120 : Récapitulatif téléphone =================
    vrai(`F120 (${lv}) : rangée des documents visible sur une étape`, await pg.isVisible('#btn-log') && await pg.isVisible('#btn-divers'));
    for (const [lr, hr] of lv === 390 ? [[360, 780], [412, 860]] : []) {
      for (const sombre of [false, true]) {
        await pg.emulateMedia({ colorScheme: sombre ? 'dark' : 'light' });
        await pg.waitForFunction((s) => document.body.classList.contains('sombre') === s, sombre);
        await pg.setViewportSize({ width: lr, height: hr });
        await versRecap(pg);
        const n = `${lr}${sombre ? ' sombre' : ''}`;
        verif(`F120 (${n}) : rangée des documents masquée`, await pg.$$eval('.navigation :is(#btn-log,#btn-fdm,#btn-crew,#btn-flyops,#btn-fuel,#btn-gendec,#btn-wb,#btn-divers)', (l) => l.filter((b) => b.offsetParent !== null).length), 0);
        vrai(`F120 (${n}) : ligne du haut gardée (version, ‹ Récapitulatif ›, corbeille, ☰)`, await pg.isVisible('#version') && await pg.isVisible('#btn-prec') && await pg.isVisible('#btn-supprimer') && await pg.isVisible('#btn-menu'));
        const geo = await pg.evaluate(() => [...document.querySelectorAll('#recap-liste .recap-carte')].map((c) => {
          const r = (s) => { const e = c.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { g: b.left, d: b.right, h: b.top, b: b.bottom, cy: (b.top + b.bottom) / 2, l: b.width }; };
          const cr = c.getBoundingClientRect();
          return { carte: { h: cr.top, b: cr.bottom, cy: (cr.top + cr.bottom) / 2, d: cr.right }, route: r('.recap-route'), appr: r('.recap-appr'), att: r('.recap-att'), heures: r('.recap-heures'), nuit: r('.recap-nuit'), dix: r('.recap-dixiemes'), toutNuit: !!c.querySelector('.recap-dixiemes.tout-nuit') };
        }));
        const pres = (a, b) => Math.abs(a - b) <= 1.5;
        vrai(`F120 (${n}) : ligne du haut = trajet + appr + att`, geo.every((x) => pres(x.route.cy, x.appr.cy) && pres(x.route.cy, x.att.cy) && x.appr.g > x.route.d && x.att.g > x.appr.d));
        vrai(`F120 (${n}) : ligne du bas = heures, sous le trajet, même largeur`, geo.every((x) => x.heures.h > x.route.b && pres(x.heures.g, x.route.g) && pres(x.heures.l, x.route.l)));
        verif(`F120 (${n}) : nuit sur la ligne du bas, à droite des heures (étapes avec nuit)`, geo.map((x) => (x.nuit ? pres(x.nuit.cy, x.heures.cy) && x.nuit.g > x.heures.d : null)), [true, null, true]);
        vrai(`F120 (${n}) : dixièmes seuls à droite, à la taille du chiffre, centrés verticalement`, geo.every((x) => x.dix.g > x.att.d && x.dix.g > (x.nuit ? x.nuit.d : 0) && pres(x.dix.cy, x.carte.cy) && x.dix.b - x.dix.h < (x.carte.b - x.carte.h) * 0.6), JSON.stringify(geo.map((x) => x.dix)));
        verif(`F120 (${n}) : dixièmes noirs seulement pour le vol tout de nuit`, geo.map((x) => x.toutNuit), [false, false, true]);
        const coupe = await pg.evaluate(() => [...document.querySelectorAll('#recap-liste .recap-bulle, #recap-liste .recap-carte, .recap-total, #recap-envoyer')].filter((e) => e.scrollWidth > e.clientWidth + 0.5 || e.getBoundingClientRect().right > innerWidth + 0.5).map((e) => e.className + ' ' + e.textContent));
        verif(`F120 (${n}) : rien de coupé`, coupe, []);
        await pg.evaluate(() => scrollTo(0, 0));
        await pg.screenshot({ path: path.join(SORTIES, `v130-recap-telephone-${lr}${sombre ? '-sombre' : ''}.png`), fullPage: true });
      }
    }
    if (lv === 390) {
      await aller(pg, 1);
      vrai('F120 : rangée des documents de retour sur une étape', await pg.isVisible('#btn-log') && await pg.isVisible('#btn-divers'));
    }
    await ctx.close();
  }

  // ================= iPad / PC inchangés (mesures comparées à la v1.29) =================
  const ancien = process.env.ANCIEN_V129;
  if (!ancien) { ko++; console.log('KO  ANCIEN_V129 absent : comparaison iPad impossible'); }
  else {
    const srv2 = await demarrerServeur(ancien);
    const BASE2 = `http://127.0.0.1:${srv2.address().port}/`;
    for (const [nom, vp] of [['iPad paysage', { width: 1180, height: 820 }], ['iPad portrait', { width: 820, height: 1180 }], ['PC', { width: 1440, height: 900 }]]) {
      const res = [];
      for (const b of [BASE2, BASE]) {
        const { ctx, pg } = await preparer(nav, b, { viewport: vp, screen: vp });
        await aller(pg, 2); const m2 = await mesure(pg);
        await aller(pg, 1); const m1 = await mesure(pg);
        await versRecap(pg);
        res.push({ m1, m2, recap: await recapGeo(pg), docs: await pg.isVisible('#btn-log') });
        await ctx.close();
      }
      verif(`iPad/PC inchangés (${nom}) : fiche avec et sans note (mesures v1.29 = v1.30)`, [res[1].m1, res[1].m2], [res[0].m1, res[0].m2]);
      verif(`iPad/PC inchangés (${nom}) : Récapitulatif (positions v1.29 = v1.30), documents visibles`, [res[1].recap, res[1].docs], [res[0].recap, true]);
    }
    srv2.close();
  }

  await nav.close(); srv.close();
  console.log(ko ? `\n${ko} KO` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
