// Tests WebKit de la v1.8 : F26 (barre d'état iPadOS 26), F27 (fenêtre Carnet fermée après envoi), F28 (Fermer rouges).
// Faux NAS local seulement (tests/commun.cjs). Logs FICTIFS, dates en 2030.
// La zone de la barre d'état est SIMULÉE : Playwright ne sait pas régler env(safe-area-inset-top) ; on remplace la
// hauteur de la sonde (.sonde-encoche) et navigator.standalone (appli lancée depuis l'écran d'accueil d'un iPad).
// Lancement : outils/nodew.sh tests/v18.test.cjs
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
const IPAD_P = { viewport: { width: 1080, height: 810 }, deviceScaleFactor: 2, hasTouch: true, userAgent: UA_IPAD };
const IPAD_V = { ...IPAD_P, viewport: { width: 810, height: 1080 } };
const TEL = { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: UA_ANDROID };
const TEL_P = { ...TEL, viewport: { width: 915, height: 412 } };
const GRIS = 'rgb(233, 236, 243)';
const ROUGE_DOUX = ['rgb(224, 0, 0)', 'rgb(224, 0, 0)', 'rgb(255, 232, 232)'];

async function saisir(pg, cle, valeur) {
  await pg.$eval(`#calque-zones rect[data-cle="${cle}"]`, (r) => r.scrollIntoView({ block: 'center' }));
  await pg.tap(`#calque-zones rect[data-cle="${cle}"]`);
  await pg.waitForSelector('#dlg-saisie:not([hidden])');
  await pg.fill('#saisie-valeur', valeur);
  await pg.tap('#saisie-valider');
  await pg.waitForSelector('#dlg-saisie', { state: 'hidden', timeout: 3000 });
}
async function fauxLog(pg, { dep, arr, date, etd, fl = 'FL170' }) {
  const b64 = await pg.evaluate(async ({ dep, arr, date, etd, fl }) => {
    const { PDFDocument, StandardFonts } = window.PDFLib;
    const d = await PDFDocument.create();
    const p = d.addPage([612, 792]);
    const f = await d.embedFont(StandardFonts.Helvetica);
    const t = (s, x, y) => p.drawText(s, { x, y, size: 9, font: f });
    t(`${dep} — ${arr} (${date}) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
    t('ETE', 18, 724); t('0h50m', 18, 712);
    t('Distance', 65, 724); t('260NM', 65, 712);
    t('ETD', 246, 724); t(`${etd}Z`, 246, 712);
    t('Altitude', 544, 724); t(fl, 544, 712);
    return btoa(String.fromCharCode(...await d.save()));
  }, { dep, arr, date, etd, fl });
  return { name: `log-fictif-${dep}-${arr}-${fl}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(b64, 'base64') };
}
async function menu(pg, id) {
  if (await pg.isHidden('#menu')) await pg.tap('#btn-menu');
  await pg.waitForSelector('#menu:not([hidden])');
  await pg.tap(id);
}
const couleurs = (pg, sel) => pg.$eval(sel, (b) => { const c = getComputedStyle(b); return [c.color, c.borderTopColor, c.backgroundColor]; });
const attendre = (pg, f, arg) => pg.waitForFunction(f, arg, { timeout: 15000 });

// Mesures de mise en page : marge du haut, barre grise, fiche (largeur, position écran du trait noir y = 630).
const mesures = (pg) => pg.evaluate(() => {
  const nav = document.querySelector('#navigation').getBoundingClientRect();
  const svg = document.getElementById('fiche');
  let q = svg.createSVGPoint(); q.x = 400; q.y = 630.5; q = q.matrixTransform(svg.getScreenCTM());
  const sc = document.getElementById('scene');
  return {
    marge: +document.documentElement.dataset.margeHaut, navHaut: Math.round(nav.top + (+document.documentElement.dataset.margeHaut || 0)), /* v1.53 : marge comprise dans la barre */ navBas: Math.round(nav.bottom),
    largeurFiche: Math.round(document.getElementById('page').getBoundingClientRect().width), trait: Math.round(q.y * 10) / 10,
    ecran: innerHeight, sceneH: sc.clientHeight, defile: sc.scrollHeight > sc.clientHeight + 20,
    fondPage: getComputedStyle(document.body).backgroundColor, fondHtml: getComputedStyle(document.documentElement).backgroundColor,
    fondBarre: getComputedStyle(document.querySelector('#navigation')).backgroundColor,
  };
});
// Largeur qu'avait la fiche en v1.7 pour la même hauteur d'écran (sans marge) : floor((scène − 6 − 8) × 827 / 636).
const largeurV17 = (sceneSansMarge, largeurDispo) => Math.floor(Math.max(240, Math.min(largeurDispo, ((sceneSansMarge - 14) * 827) / 636, 1400)));

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch();
  console.log('WebKit', nav.version());
  const images = [];
  const exterieures = [];
  FAUX_SYNC.remettre();

  // standalone : appli lancée depuis l'écran d'accueil (iPad) ; encoche : hauteur simulée de env(safe-area-inset-top).
  const appareil = async (nom, options, { standalone = false, encoche = null } = {}) => {
    const ctx = await nav.newContext({ ...options, serviceWorkers: 'block' });
    await ctx.route('**/*', (route) => {
      const u = route.request().url();
      if (u.startsWith(BASE) || u.startsWith('blob:') || u.startsWith('data:')) return route.continue();
      exterieures.push(u);
      return route.abort();
    });
    await ctx.addInitScript(([st, enc]) => {
      if (st) Object.defineProperty(navigator, 'standalone', { get: () => true });
      if (enc !== null) document.addEventListener('DOMContentLoaded', () => {
        const s = document.createElement('style');
        s.textContent = `.sonde-encoche { height: ${enc}px !important; }`;
        document.head.appendChild(s);
        window.dispatchEvent(new Event('resize')); // l'appli relit la sonde (comme après une rotation)
      });
    }, [standalone, encoche]);
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => { ko++; console.log(`KO  erreur JavaScript (${nom}) :`, e.message); });
    pg.on('dialog', (d) => { ko++; console.log(`KO  fenêtre du navigateur (${nom}) :`, d.type()); d.dismiss(); });
    await pg.goto(BASE);
    await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
    const log = await fauxLog(pg, { dep: 'TTTT', arr: 'UUUU', date: 'Mar 4, 2030', etd: '0710' });
    await pg.setInputFiles('#choix-fichiers', log);
    await pg.waitForFunction(() => document.querySelector('#indication').textContent === '1 / 1');
    await pg.waitForTimeout(400);
    return { ctx, pg };
  };
  // Capture avec une fausse barre d'état floue (heure, batterie) par-dessus, à la hauteur simulée.
  const capture = async (pg, nom, hauteurBarre) => {
    await pg.evaluate((h) => {
      const b = document.createElement('div');
      b.id = 'fausse-barre-etat';
      b.style.cssText = `position:fixed;left:0;right:0;top:0;height:${h}px;z-index:9999;display:flex;justify-content:space-between;align-items:center;padding:0 14px;font:600 13px -apple-system,Helvetica;color:#000;background:rgba(255,255,255,.35);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);pointer-events:none`;
      b.innerHTML = '<span>9:41</span><span>100 %</span>';
      document.body.appendChild(b);
    }, hauteurBarre);
    await pg.screenshot({ path: path.join(SORTIES, nom) }); images.push(nom);
    await pg.evaluate(() => document.getElementById('fausse-barre-etat').remove());
  };

  // ===== F26 : PC / navigateur (aucune barre d'état) : rien ne change =====
  const pc = await appareil('PC', IPAD_P);
  const mPc = await mesures(pc.pg);
  verif('F26 PC / navigateur : aucune marge ajoutée, barre grise tout en haut', [mPc.marge, mPc.navHaut], [0, 0]);
  const v17 = largeurV17(mPc.sceneH, 1080 - 16);
  console.log(`    fiche 1080 × 810 : v1.7 ${v17} px de large, v1.8 sans barre d'état ${mPc.largeurFiche} px ; trait noir à ${mPc.trait} / ${mPc.ecran}`);
  vrai('F26 PC : fiche au moins aussi grande qu’en v1.7, trait noir au ras du bas', mPc.largeurFiche >= v17 && mPc.trait <= mPc.ecran + 0.5 && mPc.trait >= mPc.ecran - 2.5, JSON.stringify(mPc));
  await pc.ctx.close();

  // ===== F26 : iPad 9e génération, écran d'accueil, paysage =====
  for (const [cas, enc] of [['iPadOS 26 annonce 0', 0], ['barre de 24 px annoncée', 24]]) {
    const ip = await appareil(`iPad paysage (${cas})`, IPAD_P, { standalone: true, encoche: enc });
    const m = await mesures(ip.pg);
    verif(`F26 iPad paysage (${cas}) : marge du haut = zone annoncée, 6 px au moins (v1.52), barre grise juste dessous`, [m.marge, m.navHaut], [Math.max(enc, 6), Math.max(enc, 6)]);
    console.log(`    iPad paysage (${cas}) : fiche ${m.largeurFiche} px (v1.7 : ${v17} px, ${(((m.largeurFiche - v17) / v17) * 100).toFixed(1)} %), trait noir à ${m.trait} / ${m.ecran}`);
    vrai(`F26 iPad paysage (${cas}) : trait noir au ras du bas de l'écran`, m.trait <= m.ecran + 0.5 && m.trait >= m.ecran - 2.5, `${m.trait} / ${m.ecran}`);
    vrai(`F26 iPad paysage (${cas}) : les notes (partie blanche) se voient en faisant défiler`, m.defile);
    verif(`F26 iPad paysage (${cas}) : zone de la barre d'état du même gris que la barre`, [m.fondHtml, m.fondPage, m.fondBarre], [GRIS, GRIS, GRIS]);
    if (enc === 0) {
      await capture(ip.pg, 'f26-ipad-paysage.png', 24);
      await ip.pg.setViewportSize({ width: 810, height: 1080 });
      await ip.pg.waitForTimeout(600);
      const mp = await mesures(ip.pg);
      verif('F26 iPad portrait : barre grise sous la barre d’état, fiche sur toute la largeur', [mp.marge, mp.navHaut, mp.largeurFiche >= 790], [Math.max(enc, 6), Math.max(enc, 6), true]);
      await capture(ip.pg, 'f26-ipad-portrait.png', 24);
    }
    await ip.ctx.close();
  }

  // ===== F26 : téléphone Android (encoche simulée de 47 px), portrait puis paysage =====
  const tel = await appareil('téléphone', TEL, { encoche: 47 });
  const mT = await mesures(tel.pg);
  verif('F26 téléphone portrait (encoche 47 px) : marge 47 px (v1.52 : rien de plus), barre grise dessous', [mT.marge, mT.navHaut], [47, 47]);
  await capture(tel.pg, 'f26-telephone-portrait.png', 47);
  await tel.ctx.close();
  const telP = await appareil('téléphone paysage', TEL_P, { encoche: 0 });
  const mTP = await mesures(telP.pg);
  verif('F26 téléphone paysage (pas de barre en haut) : pas de marge', [mTP.marge, mTP.navHaut], [0, 0]);
  await telP.pg.screenshot({ path: path.join(SORTIES, 'f26-telephone-paysage.png') }); images.push('f26-telephone-paysage.png');
  await telP.ctx.close();

  // Couleurs annoncées au système (barre d'état Android, fond au lancement)
  const ip2 = await appareil('iPad (Carnet)', IPAD_P, { standalone: true, encoche: 0 });
  const pg = ip2.pg;
  verif('F26 : theme-color = gris de la barre, style de barre d’état « default », viewport-fit=cover', await pg.evaluate(() => [
    document.querySelector('meta[name="theme-color"]').content, document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]').content,
    /viewport-fit=cover/.test(document.querySelector('meta[name="viewport"]').content)]), ['#e9ecf3', 'default', true]);
  const manifeste = JSON.parse(fs.readFileSync(path.join(RACINE, 'manifest.webmanifest'), 'utf8'));
  verif('F26 : manifeste theme_color et background_color = gris de la barre', [manifeste.theme_color, manifeste.background_color], ['#e9ecf3', '#e9ecf3']);

  // ===== F27 : fenêtre Carnet de vol fermée seule après la confirmation du NAS =====
  await pg.evaluate(async ([a, c]) => { localStorage.setItem('fsv-carnet-reglages', JSON.stringify({ adresse: a, cle: c })); (await import('./js/carnet.js')).noterTestReussi(a, c); }, [BASE + 'faux-nas', FAUX_NAS.cle]);
  await pg.reload();
  await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  await saisir(pg, 'blocDep', '0710');
  await saisir(pg, 'blocArr', '0805');
  await pg.tap('#btn-carnet');
  await pg.waitForSelector('#dlg-carnet:not([hidden])');
  await pg.fill('#carnet-avion', '999');
  await pg.screenshot({ path: path.join(SORTIES, 'f28-fenetre-carnet.png') }); images.push('f28-fenetre-carnet.png');
  verif('F28 : Fermer (Carnet de vol) rouge doux', await couleurs(pg, '#carnet-fermer'), ROUGE_DOUX);
  await pg.tap('#carnet-envoyer');
  await attendre(pg, () => document.querySelector('#dlg-carnet').hidden);
  verif('F27 : envoi confirmé → fenêtre fermée seule, « Vol envoyé au Carnet de vol » dans la barre grise', [await pg.isHidden('#dlg-carnet'), await pg.textContent('#message'), Object.keys(FAUX_NAS.vols).length], [true, 'Vol envoyé au Carnet de vol', 1]);
  await pg.screenshot({ path: path.join(SORTIES, 'f27-envoye.png'), clip: { x: 0, y: 0, width: 1080, height: 110 } }); images.push('f27-envoye.png');
  await pg.tap('#btn-carnet');
  await pg.waitForSelector('#dlg-carnet:not([hidden])');
  await pg.tap('#carnet-envoyer');
  await attendre(pg, () => document.querySelector('#dlg-carnet').hidden);
  verif('F27 : nouvel envoi → fenêtre fermée, « Vol remplacé dans le Carnet de vol »', [await pg.isHidden('#dlg-carnet'), await pg.textContent('#message')], [true, 'Vol remplacé dans le Carnet de vol']);
  // Erreur : NAS éteint
  FAUX_NAS.mode = 'eteint';
  await pg.tap('#btn-carnet');
  await pg.waitForSelector('#dlg-carnet:not([hidden])');
  await pg.tap('#carnet-envoyer');
  await attendre(pg, () => /ne répond pas/.test(document.querySelector('#carnet-etat').textContent));
  verif('F27 : NAS éteint → la fenêtre reste ouverte avec le message', [await pg.isVisible('#dlg-carnet'), /Le NAS ne répond pas/.test(await pg.textContent('#carnet-etat'))], [true, true]);
  await pg.screenshot({ path: path.join(SORTIES, 'f27-nas-eteint.png') }); images.push('f27-nas-eteint.png');
  FAUX_NAS.mode = 'ok';
  // Erreur : clé fausse
  await pg.tap('#carnet-fermer');
  const bonneCle = FAUX_NAS.cle;
  FAUX_NAS.cle = 'autre-cle-fictive'; // la clé testée de l'appareil n'est plus acceptée par le NAS
  await pg.tap('#btn-carnet');
  await pg.waitForSelector('#dlg-carnet:not([hidden])');
  // (la synchro ou la liste des missions peut voir le refus la première : Envoyer est alors déjà grisé, F29)
  await pg.evaluate(() => { const b = document.querySelector('#carnet-envoyer'); if (!b.disabled) b.click(); });
  await attendre(pg, () => /Clé refusée/.test(document.querySelector('#carnet-etat').textContent));
  verif('F27 : clé fausse → la fenêtre reste ouverte avec le message', [await pg.isVisible('#dlg-carnet'), /Clé refusée : corrige-la/.test(await pg.textContent('#carnet-etat'))], [true, true]);
  await pg.screenshot({ path: path.join(SORTIES, 'f27-cle-fausse.png') }); images.push('f27-cle-fausse.png');
  await pg.tap('#carnet-fermer');
  FAUX_NAS.cle = bonneCle;
  await pg.evaluate(async ([a, c]) => (await import('./js/carnet.js')).noterTestReussi(a, c), [BASE + 'faux-nas', FAUX_NAS.cle]);

  // ===== F28 : tous les boutons qui ferment une fenêtre, en rouge doux =====
  await menu(pg, '#btn-reglages');
  await pg.waitForSelector('#dlg-reglages:not([hidden])');
  verif('F28 : Fermer (réglages) rouge doux', await couleurs(pg, '#reglages-fermer'), ROUGE_DOUX);
  await pg.screenshot({ path: path.join(SORTIES, 'f28-reglages.png') }); images.push('f28-reglages.png');
  await pg.tap('#reglages-fermer');
  await pg.tap('#calque-zones rect[data-cle="pax"]');
  await pg.waitForSelector('#dlg-saisie:not([hidden])');
  verif('F28 : Annuler (fenêtre de saisie) rouge doux', await couleurs(pg, '#saisie-annuler'), ROUGE_DOUX);
  await pg.screenshot({ path: path.join(SORTIES, 'f28-saisie.png') }); images.push('f28-saisie.png');
  await pg.tap('#saisie-annuler');
  await pg.$eval('#calque-zones rect[data-cle="fuelLdg"]', (r) => r.scrollIntoView({ block: 'center' }));
  await pg.tap('#calque-zones rect[data-cle="fuelLdg"]');
  await pg.waitForSelector('#fuel-split-modal:not([hidden])');
  verif('F28 : × (fenêtre carburant) rouge doux', await couleurs(pg, '#fuel-split-close-btn'), ROUGE_DOUX);
  await pg.screenshot({ path: path.join(SORTIES, 'f28-carburant.png') }); images.push('f28-carburant.png');
  await pg.tap('#fuel-split-close-btn');
  await pg.$eval('#scene', (s) => { s.scrollTop = 0; });
  await pg.tap('#btn-log');
  await pg.waitForSelector('#visionneuse-defile[data-pret="1"]', { timeout: 15000 });
  verif('F28 : Fermer (visionneuse LOG) rouge doux', await couleurs(pg, '#vis-fermer'), ROUGE_DOUX);
  verif('F26 : visionneuse LOG : sa barre (même gris) commence en haut et ses boutons sont sous la barre d\u2019état', await pg.evaluate(() => {
    const b = document.querySelector('.visionneuse-barre'); const f = document.querySelector('#vis-fermer').getBoundingClientRect();
    return [Math.round(b.getBoundingClientRect().top), getComputedStyle(b).backgroundColor, f.top >= 6];
  }), [0, GRIS, true]);
  await capture(pg, 'f28-visionneuse.png', 24);
  await pg.tap('#vis-fermer');
  await menu(pg, '#btn-pdf');
  await pg.waitForSelector('#dlg-pdf:not([hidden])', { timeout: 20000 });
  verif('F28 : Fermer (PDF à imprimer) rouge doux', await couleurs(pg, '#pdf-fermer'), ROUGE_DOUX);
  await pg.screenshot({ path: path.join(SORTIES, 'f28-pdf.png') }); images.push('f28-pdf.png');
  await pg.tap('#pdf-fermer');
  // Réimport d'un log modifié du même vol → fenêtre « Mettre à jour la fiche ? »
  await pg.setInputFiles('#choix-fichiers', await fauxLog(pg, { dep: 'TTTT', arr: 'UUUU', date: 'Mar 4, 2030', etd: '0710', fl: 'FL190' }));
  await pg.waitForSelector('#dlg-choix:not([hidden])', { timeout: 15000 });
  const annuler = '#dlg-choix button[data-v="annuler"], #dlg-choix .bouton-fermer';
  verif('F28 : Annuler (réimport) rouge doux', await couleurs(pg, annuler), ROUGE_DOUX);
  await pg.screenshot({ path: path.join(SORTIES, 'f28-reimport.png') }); images.push('f28-reimport.png');
  await pg.tap(annuler);
  // Inventaire : tout bouton libellé « Fermer » (ou titre « Fermer ») de la page est rouge doux
  const fermer = await pg.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /^(Fermer|×)$/.test(b.textContent.trim()) || b.title === 'Fermer')
    .map((b) => { const c = getComputedStyle(b); return [b.id, c.color, c.borderTopColor, c.backgroundColor].join(' '); }));
  vrai('F28 : TOUS les boutons « Fermer » de l’appli en rouge doux', fermer.length >= 5 && fermer.every((x) => / rgb\(224, 0, 0\) rgb\(224, 0, 0\) rgb\(255, 232, 232\)$/.test(x)), fermer.join(' | '));
  await ip2.ctx.close();

  verif('Aucun appel hors de l’appli et du faux NAS', exterieures, []);
  await nav.close();
  srv.close();
  console.log('\nImages à vérifier :');
  for (const i of images) console.log('  ' + path.join(SORTIES, i));
  console.log(ko ? `\n${ko} échec(s)` : '\nTous les tests de la v1.8 sont OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
