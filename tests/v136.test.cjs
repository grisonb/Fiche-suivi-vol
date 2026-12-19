// Test ciblé et COURT de la v1.36 : F133 (Récapitulatif : « IFR » / « VFR » en petit sous la durée, choix de la fenêtre
// Carnet de vol, IFR sans choix ; rien pour une étape sans heures ; blanc sur une étape de nuit ; durée pas réduite ;
// rien ne déborde). iPad paysage et portrait, téléphone 360 et 412. Comparaison avec la v1.35 si ANCIEN_V135 = dossier de
// la v1.35 (git archive). Import normal de 5 logs fictifs. Tout est FICTIF.
// Lancement : outils/nodew.sh tests/v136.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, RACINE, FAUX_NAS } = require('./commun.cjs');

const SORTIES = path.join(RACINE, 'tests', 'sorties');
fs.mkdirSync(SORTIES, { recursive: true });
let ko = 0;
const verif = (nom, obtenu, attendu) => {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (!ok) ko++;
  console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`);
};
const vrai = (nom, cond, detail = '') => verif(nom + (detail ? ` [${detail}]` : ''), !!cond, true);
const TERRAINS = '#Z Europe/Paris\nPPPP 45000 3000 0\nQQQQ 44000 -1000 0\nRRRR 44500 1000 0\nSSSS 45500 2000 0\n';
async function fauxLog({ dep, arr, etd }) {
  const d = await PDFLib.PDFDocument.create();
  const p = d.addPage([612, 792]);
  const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const t = (s, x, y) => p.drawText(String(s), { x, y, size: 8, font: f });
  t(`${dep} — ${arr} (Mar 11, 2030) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
  t('ETE', 18, 724); t('0h50m', 18, 712); t('Distance', 65, 724); t('260NM', 65, 712);
  t('Altitude', 140, 724); t('FL160', 140, 712); t('ETD', 246, 724); t(`${etd}Z`, 246, 712);
  return { name: `log-fictif-${etd}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) };
}
const ETAPES = [
  { dep: 'PPPP', arr: 'QQQQ', etd: '0800' }, { dep: 'QQQQ', arr: 'RRRR', etd: '1000' }, { dep: 'RRRR', arr: 'SSSS', etd: '1200' },
  { dep: 'SSSS', arr: 'PPPP', etd: '1400' }, { dep: 'PPPP', arr: 'RRRR', etd: '2000' },
];
const cn = (regles) => ({ avion: '99', copi: '', fonction: 'CDB', regles, approches: regles === 'VFR' ? '0' : '1', atterrissages: '1', mission: 'ESSAI', heures: 'UTC', envoyeLe: '', remplace: false });
const SAISIES = {
  '0800': { blocDep: '0800', blocArr: '0900' }, // fenêtre Carnet jamais ouverte, pas d'étape précédente → IFR
  '1000': { blocDep: '1000', blocArr: '1100', carnet: cn('VFR') }, // VFR choisi
  '1200': { blocDep: '1200', blocArr: '1300' }, // jamais ouverte → reprend l'étape précédente remplie : VFR
  '1400': {}, // sans heures → rien
  '2000': { blocDep: '2000', blocArr: '2100', carnet: cn('IFR') }, // IFR choisi, tout de nuit
};
const ATTENDU = ['IFR', 'VFR', 'VFR', '', 'IFR'];
const menu = async (pg, id) => { if (await pg.isHidden('#menu')) await pg.click('#btn-menu'); await pg.click(id); };
const fermerBulle = async (pg) => { if (await pg.isVisible('#bulle-message').catch(() => false)) await pg.click('#bulle-message'); await pg.waitForTimeout(150); };
const versRecap = async (pg) => {
  for (let k = 0; k < 12 && (await pg.textContent('#indication')) !== 'Récapitulatif'; k++) await pg.click('#btn-suiv');
  await pg.waitForSelector('#recap:not([hidden]) #recap-liste .recap-carte'); await pg.waitForTimeout(400);
};
const mesures = (pg) => pg.evaluate(() => {
  const bs = [...document.querySelectorAll('#recap-liste .recap-dixiemes')];
  return {
    textes: bs.map((b) => { const r = b.querySelector('.recap-regles'); return r ? r.textContent : ''; }),
    durees: bs.map((b) => (b.querySelector('.recap-duree') || b).textContent),
    taille: bs.map((b) => +parseFloat(getComputedStyle(b.querySelector('.recap-duree') || b).fontSize).toFixed(2)),
    rapport: bs.map((b) => { const r = b.querySelector('.recap-regles'), d = b.querySelector('.recap-duree'); return r && d ? +(parseFloat(getComputedStyle(r).fontSize) / parseFloat(getComputedStyle(d).fontSize)).toFixed(2) : null; }),
    petit: bs.map((b) => { const r = b.querySelector('.recap-regles'); return r ? +parseFloat(getComputedStyle(r).fontSize).toFixed(2) : null; }),
    memeCouleur: bs.map((b) => { const r = b.querySelector('.recap-regles'), d = b.querySelector('.recap-duree'); return !r || (getComputedStyle(r).color === getComputedStyle(d).color && getComputedStyle(r).fontFamily === getComputedStyle(d).fontFamily); }),
    centre: bs.map((b) => { const r = b.querySelector('.recap-regles'), d = b.querySelector('.recap-duree'); if (!r) return true; const a = r.getBoundingClientRect(), c = d.getBoundingClientRect(); return Math.abs((a.left + a.right) / 2 - (c.left + c.right) / 2) < 1 && a.top >= c.bottom - 0.5; }),
    nuit: bs.map((b) => b.classList.contains('tout-nuit') && b.querySelector('.recap-regles') ? getComputedStyle(b.querySelector('.recap-regles')).color : ''),
    hauteurs: [...new Set(bs.map((b) => Math.round(b.getBoundingClientRect().height)))],
    dedans: bs.every((b) => { const o = b.getBoundingClientRect(); return [...b.children].every((e) => { const r = e.getBoundingClientRect(); return r.top >= o.top && r.bottom <= o.bottom && r.left >= o.left - 0.5 && r.right <= o.right + 0.5; }) && b.scrollWidth <= b.clientWidth && b.scrollHeight <= b.clientHeight; }),
    coupe: [...document.querySelectorAll('#recap-liste .recap-bulle, #recap-liste .recap-carte')].filter((e) => e.scrollWidth > e.clientWidth + 0.5).length,
    resume: [...document.querySelectorAll('#recap-liste .recap-jour, .recap-total')].map((e) => /IFR|VFR/.test(e.textContent)),
  };
});
async function preparer(nav, base, vue, mobile) {
  const ctx = await nav.newContext({ viewport: vue, deviceScaleFactor: 2, hasTouch: true, isMobile: mobile, serviceWorkers: 'block', timezoneId: 'Europe/Paris', colorScheme: 'light' });
  await ctx.route('**/ressources/terrains.txt', (r) => r.fulfill({ status: 200, contentType: 'text/plain', body: TERRAINS }));
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { ko++; console.log('KO  erreur JS :', e.message); });
  await pg.goto(base); await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  await pg.setInputFiles('#choix-fichiers', await Promise.all(ETAPES.map(fauxLog)));
  await pg.waitForFunction(() => /\/ 5$/.test(document.getElementById('indication').textContent), null, { timeout: 30000 });
  const db = await pg.evaluate(async () => {
    const b = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
    const t = await new Promise((ok) => { const q = b.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); }); b.close();
    return t.filter((f) => !f.type).map((f) => f.etd).sort();
  });
  await pg.evaluate(async (parEtd) => {
    const b = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
    const t = await new Promise((ok) => { const q = b.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); });
    const tx = b.transaction('fiches', 'readwrite');
    for (const f of t) if (!f.type && parEtd[f.etd]) tx.objectStore('fiches').put({ ...f, ...parEtd[f.etd] });
    await new Promise((ok) => { tx.oncomplete = ok; }); b.close();
  }, SAISIES);
  await pg.goto(base); await pg.waitForSelector('body[data-pret="1"]'); await pg.waitForTimeout(500); await fermerBulle(pg);
  await versRecap(pg);
  return { ctx, pg, db };
}

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const ancien = process.env.ANCIEN_V135;
  const srv2 = ancien ? await demarrerServeur(ancien) : null;
  if (!srv2) { ko++; console.log('KO  ANCIEN_V135 absent'); }
  const nav = await webkit.launch();
  const VUES = [['ipad-paysage', { width: 1180, height: 820 }, false], ['ipad-portrait', { width: 820, height: 1180 }, false], ['telephone-360', { width: 360, height: 780 }, true], ['telephone-412', { width: 412, height: 860 }, true]];
  let premier = true;
  for (const [nom, vue, mobile] of VUES) {
    const { ctx, pg, db } = await preparer(nav, BASE, vue, mobile);
    if (premier) {
      verif('Version affichée', await pg.textContent('#version'), 'v1.36');
      verif('Import normal : 5 fiches', db, ['0800', '1000', '1200', '1400', '2000']);
    }
    const m = await mesures(pg);
    console.log(`    ${nom} :`, JSON.stringify({ taille: m.taille, petit: m.petit, rapport: m.rapport, hauteurs: m.hauteurs }));
    verif(`F133 (${nom}) : jamais ouverte sans précédente → IFR, VFR choisi, reprise → VFR, sans heures, IFR choisi (nuit)`, [m.textes, m.durees], [ATTENDU, ['1.0', '1.0', '1.0', '—', '1.0']]);
    vrai(`F133 (${nom}) : ~40 % de la durée, au moins 8 px, même police et couleur, centré dessous`, m.petit.every((t, k) => t === null || (t >= 8 && (t === 8 || (m.rapport[k] >= 0.38 && m.rapport[k] <= 0.42)))) && m.memeCouleur.every(Boolean) && m.centre.every(Boolean), JSON.stringify([m.petit, m.rapport, m.memeCouleur, m.centre]));
    verif(`F133 (${nom}) : étape tout de nuit : texte blanc`, m.nuit, ['', '', '', '', 'rgb(255, 255, 255)']);
    verif(`F133 (${nom}) : même hauteur pour toutes les cartes, rien ne déborde`, [m.hauteurs.length, m.dedans, m.coupe], [1, true, 0]);
    verif(`F133 (${nom}) : ligne du jour et TOTAL sans IFR / VFR`, m.resume.every((x) => !x), true);
    if (srv2) {
      const avant = await preparer(nav, `http://127.0.0.1:${srv2.address().port}/`, vue, mobile);
      const a = await mesures(avant.pg);
      await avant.ctx.close();
      console.log(`    ${nom} v1.35 :`, JSON.stringify({ taille: a.taille, hauteurs: a.hauteurs }));
      verif(`F133 (${nom}) : durée pas réduite (même taille qu'en v1.35)`, m.taille, a.taille);
      vrai(`F133 (${nom}) : bulle pas plus basse qu'en v1.35`, m.hauteurs[0] >= a.hauteurs[0], `${a.hauteurs} → ${m.hauteurs}`);
    }
    if (nom !== 'ipad-portrait') await pg.screenshot({ path: path.join(SORTIES, `v136-recap-${nom}.png`), fullPage: true });
    if (premier) {
      // Changement VFR → IFR dans la fenêtre Carnet de l'étape 2 : le Récapitulatif suit
      await pg.click('.recap-carte[data-index="1"]'); await pg.waitForTimeout(300);
      await menu(pg, '#btn-carnet'); await pg.waitForSelector('#dlg-carnet:not([hidden])');
      await pg.click('#carnet-regles button[data-v="IFR"]'); await pg.waitForTimeout(200);
      await pg.click('#carnet-fermer'); await pg.waitForTimeout(200);
      await versRecap(pg);
      verif('F133 : étape 2 passée de VFR à IFR dans la fenêtre Carnet → Récapitulatif mis à jour (étape 3 qui la reprend aussi)', (await mesures(pg)).textes, ['IFR', 'IFR', 'IFR', '', 'IFR']);
      await pg.click('.recap-carte[data-index="1"]'); await pg.waitForTimeout(300);
      await menu(pg, '#btn-carnet'); await pg.waitForSelector('#dlg-carnet:not([hidden])');
      await pg.click('#carnet-regles button[data-v="VFR"]'); await pg.waitForTimeout(200);
      await pg.click('#carnet-fermer'); await pg.waitForTimeout(200);
      await versRecap(pg);
      // (règle du Carnet : un choix changé est recopié sur les étapes SUIVANTES déjà ouvertes et pas encore envoyées : l'étape 5 suit)
      const APRES = ['IFR', 'VFR', 'VFR', '', 'VFR'];
      verif('F133 : … et de nouveau VFR (l’étape 5 ouverte suit, règle du Carnet)', (await mesures(pg)).textes, APRES);
      // Rien n'est enregistré par le Récapitulatif : les étapes jamais ouvertes n'ont toujours pas de volet Carnet
      const volets = () => pg.evaluate(async () => {
        const b = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
        const t = await new Promise((ok) => { const q = b.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); }); b.close();
        return t.filter((f) => !f.type).sort((a, c) => a.etd.localeCompare(c.etd)).map((f) => (f.carnet ? f.carnet.regles : null));
      });
      verif('F133 : rien enregistré par le Récapitulatif (étapes 1, 3, 4 sans volet)', await volets(), [null, 'VFR', null, null, 'VFR']);
      // Envoi groupé (faux NAS) : règles déposées = celles affichées ; le Récapitulatif ne change pas
      await menu(pg, '#btn-reglages'); await pg.waitForSelector('#dlg-reglages:not([hidden])');
      await pg.evaluate((a) => { window.__adresseNasTest = a; }, BASE + 'faux-nas'); /* v1.37 : adresse du NAS intégrée (faux NAS) */ await pg.fill('#reglage-cle', FAUX_NAS.cle);
      await pg.click('#reglages-tester');
      await pg.waitForFunction(() => { const p = document.querySelector('#reglages-test'); return p.textContent && p.dataset.etat !== 'en-cours'; }, null, { timeout: 40000 });
      if (await pg.isVisible('#dlg-reglages')) await pg.click('#reglages-fermer');
      await pg.click('#btn-prec'); await pg.waitForTimeout(200);
      await versRecap(pg);
      await pg.waitForSelector('#recap-envoyer:not([disabled])', { timeout: 10000 });
      const n0 = FAUX_NAS.requetes.length;
      await pg.click('#recap-envoyer'); await pg.waitForSelector('#dlg-confirmer:not([hidden])');
      await pg.click('#confirmer-oui'); await pg.waitForSelector('#dlg-envoi-carnet:not([hidden])', { timeout: 60000 });
      const dep = FAUX_NAS.requetes.slice(n0).filter((r) => r.action === 'vol-depot').map((r) => JSON.parse(r.corps));
      console.log('    résultat de l’envoi :', JSON.stringify(await pg.$$eval('#envoi-carnet-liste li', (l) => l.map((li) => li.textContent))));
      await pg.click('#envoi-carnet-fermer'); await pg.waitForTimeout(300);
      const affiche = Object.fromEntries((await pg.$$eval('#recap-liste .recap-carte', (cs) => cs.map((c) => [c.querySelector('.recap-route').textContent.replace(/\s*→\s*/, '-').trim(), (c.querySelector('.recap-regles') || {}).textContent || '']))));
      verif('F133 : envoi groupé : règles déposées = celles affichées par le Récapitulatif', dep.map((v) => `${v.depart}-${v.arrivee} ${v.regles}`), dep.map((v) => `${v.depart}-${v.arrivee} ${affiche[`${v.depart}-${v.arrivee}`]}`));
      verif('F133 : … dont l’étape 3 jamais ouverte, déposée en VFR comme affiché', dep.filter((v) => v.depart === 'RRRR').map((v) => v.regles), ['VFR']);
      verif('F133 : … le Récapitulatif n’a pas changé après l’envoi', (await mesures(pg)).textes, APRES);
      premier = false;
    }
    await ctx.close();
  }
  await nav.close(); srv.close(); if (srv2) srv2.close();
  console.log(ko ? `\n${ko} KO` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
