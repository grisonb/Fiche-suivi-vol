// Test ULTRA RAPIDE de la v1.33 : F124 : heures bloc du Récapitulatif encore plus grandes sur téléphone (horaire compact,
// marge minimale, même taille sur le jour, au plus la taille du trajet) ; « L » sous le tiret (à la place de « LOC ») sur
// téléphone, iPad et PC, sans largeur. Comparaison avec la v1.32 si ANCIEN_V132 = dossier de la v1.32 (git archive).
// Tout est FICTIF. Captures : tests/sorties/v133-*.png. Lancement : outils/nodew.sh tests/v133.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, RACINE } = require('./commun.cjs');

const SORTIES = path.join(RACINE, 'tests', 'sorties');
fs.mkdirSync(SORTIES, { recursive: true });
let ko = 0;
const verif = (nom, obtenu, attendu) => { const ok = JSON.stringify(obtenu) === JSON.stringify(attendu); if (!ok) ko++; console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`); };
const vrai = (nom, cond, detail = '') => verif(nom + (detail ? ` [${detail}]` : ''), !!cond, true);
const TERRAINS = '#Z Europe/Paris\nPPPP 45000 3000 0\nQQQQ 44000 -1000 0\nRRRR 44500 1000 0\n';
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
async function fauxLog({ dep, arr, etd, eta }) {
  const d = await PDFLib.PDFDocument.create(); const p = d.addPage([612, 792]); const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const t = (s, x, y) => p.drawText(String(s), { x, y, size: 8, font: f });
  t(`${dep} — ${arr} (Mar 11, 2030) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
  t('ETD', 246, 724); t(`${etd}Z`, 246, 712); t('ETA', 300, 724); t(`${eta}Z`, 300, 712);
  return { name: `log-fictif-${etd}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) };
}
const ETAPES = [
  { dep: 'PPPP', arr: 'QQQQ', etd: '0800', eta: '0900', bloc: ['0954', '1118'] },
  { dep: 'QQQQ', arr: 'RRRR', etd: '1100', eta: '1200', bloc: ['1118', '1206'], loc: true }, // heures LOC
  { dep: 'RRRR', arr: 'PPPP', etd: '1700', eta: '1900', bloc: ['1740', '2018'] },
];
async function recap(nav, base, lv, hv, sombre, avecLoc, tel = true) {
  const ctx = await nav.newContext({ viewport: { width: lv, height: hv }, screen: { width: lv, height: hv }, ...(tel ? { isMobile: true, userAgent: UA } : {}), deviceScaleFactor: 2, hasTouch: true, serviceWorkers: 'block', timezoneId: 'Europe/Paris', colorScheme: sombre ? 'dark' : 'light' });
  await ctx.route('**/ressources/terrains.txt', (r) => r.fulfill({ status: 200, contentType: 'text/plain', body: TERRAINS }));
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { ko++; console.log('KO  erreur JS :', e.message); });
  await pg.goto(base); await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  const logs = []; for (const e of ETAPES) logs.push(await fauxLog(e));
  await pg.setInputFiles('#choix-fichiers', logs);
  await pg.waitForFunction(() => /\/ 3$/.test(document.getElementById('indication').textContent), null, { timeout: 30000 });
  await pg.evaluate(async (etapes) => {
    const b = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
    const t = await new Promise((ok) => { const q = b.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); });
    const tx = b.transaction('fiches', 'readwrite');
    for (const f of t) { const e = !f.type && etapes.find((x) => x.etd === f.etd); if (e) tx.objectStore('fiches').put({ ...f, blocDep: e.bloc[0], blocArr: e.bloc[1], carnet: { avion: '99', copi: '', fonction: 'CDB', regles: 'IFR', approches: '1', atterrissages: '1', mission: '', heures: e.loc ? 'LOC' : 'UTC', envoyeLe: '', remplace: false } }); }
    await new Promise((ok) => { tx.oncomplete = ok; }); b.close();
  }, ETAPES.map((e) => ({ ...e, loc: avecLoc && e.loc })));
  await pg.goto(base); await pg.waitForSelector('body[data-pret="1"]'); await pg.waitForTimeout(400);
  for (let k = 0; k < 6 && (await pg.textContent('#indication')) !== 'Récapitulatif'; k++) await pg.click('#btn-suiv');
  await pg.waitForSelector('#recap:not([hidden]) .recap-carte'); await pg.waitForTimeout(500);
  const m = await pg.evaluate(() => {
    const r = (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
    const h = [...document.querySelectorAll('#recap-liste .recap-heures')];
    return {
      tailles: h.map((e) => parseFloat(getComputedStyle(e).fontSize)),
      trajet: parseFloat(getComputedStyle(document.querySelector('.recap-route')).fontSize),
      textes: h.map((e) => e.textContent),
      // « L » : dans la bulle (au moins 1 px des bords), centré sous le tiret, sans largeur
      l: [...document.querySelectorAll('#recap-liste .recap-l')].map((l) => { const b = l.getBoundingClientRect(), bu = l.closest('.recap-heures').getBoundingClientRect(), ti = l.parentElement; const rg = document.createRange(); rg.selectNodeContents(ti.firstChild); const tr = rg.getBoundingClientRect();
        return { dedans: b.left >= bu.left + 1 && b.right <= bu.right - 1 && b.top >= bu.top + 1 && b.bottom <= bu.bottom - 1, centre: Math.abs((b.left + b.right) / 2 - (tr.left + tr.right) / 2) < 1, dessous: b.top >= (tr.top + tr.bottom) / 2, sansLargeur: getComputedStyle(l).position === 'absolute', taille: parseFloat(getComputedStyle(l).fontSize) }; }),
      graisse: [getComputedStyle(h[0]).fontWeight, getComputedStyle(document.querySelector('.recap-route')).fontWeight],
      bulles: h.map(r),
      autres: [...document.querySelectorAll('#recap-liste .recap-carte > *:not(.recap-bas), #recap-liste .recap-bas > *:not(.recap-heures)')].map(r),
      loc: h.map((e) => !!e.querySelector('.recap-l')),
      // texte dans la bulle, avec la marge : enfants à l'intérieur du rembourrage
      dedans: h.map((e) => { const b = e.getBoundingClientRect(), cs = getComputedStyle(e); const g = Math.min(...[...e.children].map((c) => c.getBoundingClientRect().left)), d = Math.max(...[...e.children].map((c) => c.getBoundingClientRect().right)); return g >= b.left + parseFloat(cs.paddingLeft) - 0.5 && d <= b.right - parseFloat(cs.paddingRight) + 0.5 && e.scrollWidth <= e.clientWidth; }),
      coupe: [...document.querySelectorAll('#recap-liste .recap-bulle, #recap-liste .recap-carte')].filter((e) => e.scrollWidth > e.clientWidth + 0.5).length,
    };
  });
  return { ctx, pg, m };
}

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const ancien = process.env.ANCIEN_V132;
  const srv2 = ancien ? await demarrerServeur(ancien) : null;
  if (!srv2) { ko++; console.log('KO  ANCIEN_V132 absent'); }
  const nav = await webkit.launch();
  for (const [lv, hv] of [[360, 780], [412, 860]]) {
    for (const [sombre, avecLoc] of [[false, false], [true, false], [false, true]]) {
      const n = `${lv}${sombre ? ' sombre' : ''}${avecLoc ? ' avec LOC' : ''}`;
      const apres = await recap(nav, BASE, lv, hv, sombre, avecLoc);
      const a = apres.m;
      if (lv === 360 && !sombre) verif('Version affichée', await apres.pg.textContent('#version'), 'v1.33');
      await apres.pg.screenshot({ path: path.join(SORTIES, `v133-recap-telephone-${lv}${sombre ? '-sombre' : ''}${avecLoc ? '-loc' : ''}.png`), fullPage: true });
      await apres.ctx.close();
      verif(`F124 (${n}) : horaire compact, même taille sur toutes les cartes du jour${avecLoc ? ', « L » sur la 2e' : ''}`, [a.textes[0], new Set(a.tailles).size, a.loc], ['09h54–11h18', 1, [false, avecLoc, false]]);
      vrai(`F124 (${n}) : au plus la taille du trajet`, a.tailles[0] <= a.trajet + 0.01, `${a.tailles[0]} / trajet ${a.trajet}`);
      verif(`F124 (${n}) : texte dans la bulle, rien de coupé`, [a.dedans, a.coupe], [[true, true, true], 0]);
      if (avecLoc) verif(`F124 (${n}) : « L » sous le tiret, centré, sans largeur, dans la bulle, lisible`, a.l.map((x) => [x.dedans, x.centre, x.dessous, x.sansLargeur, x.taille >= 7]), [[true, true, true, true, true]]);
      if (srv2) {
        const avant = await recap(nav, `http://127.0.0.1:${srv2.address().port}/`, lv, hv, sombre, avecLoc);
        await avant.ctx.close();
        console.log(`    ${n} : taille des heures v1.32 ${avant.m.tailles[0]} px → v1.33 ${a.tailles[0]} px (trajet ${a.trajet} px)`);
        vrai(`F124 (${n}) : texte plus grand qu'en v1.32`, a.tailles[0] > avant.m.tailles[0], `${avant.m.tailles[0]} → ${a.tailles[0]}`);
        if (!avecLoc) {
          verif(`F124 (${n}) : bulles des heures inchangées (place et taille)`, a.bulles, avant.m.bulles);
          verif(`F124 (${n}) : rien d'autre ne bouge`, a.autres, avant.m.autres);
        } else verif(`F124 (${n}) : avec « L » : bulles des heures pas plus grandes`, a.bulles.every((b, i) => b[2] <= avant.m.bulles[i][2] && b[3] === avant.m.bulles[i][3]), true);
      }
    }
  }
  // iPad paysage et PC : sans LOC, rien ne change ; avec LOC, « L » à la place de « LOC »
  for (const [nom, vp] of [['iPad paysage', [1180, 820]], ['PC', [1440, 900]]]) {
    for (const avecLoc of [false, true]) {
      const apres = await recap(nav, BASE, vp[0], vp[1], false, avecLoc, false);
      if (avecLoc && nom === 'iPad paysage') await apres.pg.screenshot({ path: path.join(SORTIES, 'v133-recap-ipad-paysage-loc.png'), fullPage: true });
      await apres.ctx.close();
      const a = apres.m;
      if (!avecLoc && srv2) {
        const avant = await recap(nav, `http://127.0.0.1:${srv2.address().port}/`, vp[0], vp[1], false, false, false);
        await avant.ctx.close();
        verif(`F124 (${nom}) : sans LOC : rien ne change (taille, texte, bulles, autres)`, [a.tailles, a.textes.map((t) => t.replace(/ /g, ' ')), a.bulles, a.autres], [avant.m.tailles, avant.m.textes, avant.m.bulles, avant.m.autres]);
      }
      if (avecLoc) verif(`F124 (${nom}) : « L » sous le tiret, centré, sans largeur, dans la bulle`, a.l.map((x) => [x.dedans, x.centre, x.dessous, x.sansLargeur]), [[true, true, true, true]]);
    }
  }
  await nav.close(); srv.close(); if (srv2) srv2.close();
  console.log(ko ? `\n${ko} KO` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
