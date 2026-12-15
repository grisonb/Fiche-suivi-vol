// Test ciblé et RAPIDE de la v1.31 (TÉLÉPHONE seulement) : F122 : zone des notes réduite pour tenir dans l'écran (note
// « écrite sur iPad » qui commence à gauche du modèle et finit à droite : visible en entier à l'ouverture, modèle bord à
// bord, aucun glissement sur le côté) ; création et déplacement d'une note sur le téléphone : vraies coordonnées gardées
// (vérifié en ré-affichant sur un iPad simulé) ; iPad et PC : mesures identiques à la v1.30 si ANCIEN_V130 = dossier de
// la v1.30 (git archive). Tout est FICTIF. Captures : tests/sorties/v131-*.png. Lancement : outils/nodew.sh tests/v131.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, RACINE } = require('./commun.cjs');

const SORTIES = path.join(RACINE, 'tests', 'sorties');
fs.mkdirSync(SORTIES, { recursive: true });
let ko = 0;
const verif = (nom, obtenu, attendu) => { const ok = JSON.stringify(obtenu) === JSON.stringify(attendu); if (!ok) ko++; console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`); };
const vrai = (nom, cond, detail = '') => verif(nom + (detail ? ` [${detail}]` : ''), !!cond, true);
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
// note fictive « écrite sur iPad paysage » (zone des notes de l'iPad : e = 131, de −131 à 958) : commence à gauche du
// modèle, finit à droite
const E_IPAD = 131;
const NOTE = { id: 'n-ipad', x: 10 - E_IPAD, y: 660, l: 1060, h: 60, droite: 817 + E_IPAD, runs: [{ t: 'DEBUT NOTE FICTIVE IPAD A GAUCHE DU MODELE ............................................ FIN A DROITE', taille: 14, couleur: 'noir', gras: false, souligne: false }] };

async function fauxLog({ dep, arr, etd, eta }) {
  const d = await PDFLib.PDFDocument.create(); const p = d.addPage([612, 792]); const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const t = (s, x, y) => p.drawText(String(s), { x, y, size: 8, font: f });
  t(`${dep} — ${arr} (Mar 11, 2030) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
  t('ETE', 18, 724); t('0h50m', 18, 712); t('Distance', 65, 724); t('260NM', 65, 712); t('Altitude', 140, 724); t('FL160', 140, 712);
  t('ETD', 246, 724); t(`${etd}Z`, 246, 712); t('ETA', 300, 724); t(`${eta}Z`, 300, 712);
  return { name: `log-fictif-${etd}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) };
}
async function preparer(nav, base, ctxOpts, notes) {
  const ctx = await nav.newContext({ deviceScaleFactor: 2, hasTouch: true, serviceWorkers: 'block', timezoneId: 'Europe/Paris', ...ctxOpts });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { ko++; console.log('KO  erreur JS :', e.message); });
  await pg.goto(base); await pg.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  await pg.setInputFiles('#choix-fichiers', [await fauxLog({ dep: 'PPPP', arr: 'QQQQ', etd: '0800', eta: '0900' }), await fauxLog({ dep: 'QQQQ', arr: 'RRRR', etd: '1000', eta: '1100' })]);
  await pg.waitForFunction(() => /\/ 2$/.test(document.getElementById('indication').textContent), null, { timeout: 30000 });
  await poserNotes(pg, notes);
  await pg.goto(base); await pg.waitForSelector('body[data-pret="1"]'); await pg.waitForTimeout(500);
  return { ctx, pg };
}
const poserNotes = (pg, notes) => pg.evaluate(async (notes) => {
  const b = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
  const t = await new Promise((ok) => { const q = b.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); });
  const tx = b.transaction('fiches', 'readwrite');
  for (const f of t) if (!f.type && f.etd === '0800') tx.objectStore('fiches').put({ ...f, notes });
  await new Promise((ok) => { tx.oncomplete = ok; }); b.close();
}, notes);
const notesDb = (pg) => pg.evaluate(async () => {
  const b = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
  const t = await new Promise((ok) => { const q = b.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); }); b.close();
  return t.find((f) => !f.type && f.etd === '0800').notes;
});
const aller = async (pg, n) => {
  if (await pg.isVisible('#recap')) await pg.click(`.recap-carte[data-index="${n - 1}"]`);
  for (let k = 0; k < 10; k++) {
    const m = /Étape (\d+)/.exec(await pg.textContent('#indication'));
    if (m && +m[1] === n) break;
    await pg.click(m && +m[1] > n ? '#btn-prec' : '#btn-suiv'); await pg.waitForTimeout(150);
  }
  await pg.waitForTimeout(300);
  if (await pg.isVisible('#bulle-message')) await pg.click('#bulle-message').catch(() => {});
};
// mesures à l'écran : modèle, page, notes (px), et échelle k (px par unité de page)
const mesure = (pg) => pg.evaluate(() => {
  const r = (e) => { const b = e.getBoundingClientRect(); return { g: +b.left.toFixed(1), d: +b.right.toFixed(1), h: +b.top.toFixed(1), l: +b.width.toFixed(1) }; };
  const svg = document.getElementById('fiche'), vb = svg.getAttribute('viewBox').split(' ').map(Number);
  const sc = document.getElementById('scene');
  const notes = Object.fromEntries([...document.querySelectorAll('#calque-notes rect.note-fond')].map((n) => [n.dataset.id, r(n)]));
  const textes = [...document.querySelectorAll('#calque-notes text')].map((t) => r(t));
  return { ecran: innerWidth, modele: r(document.querySelector('#fiche > image')), page: r(svg), vb0: vb[0], k: svg.getBoundingClientRect().width / vb[2], notes, textes, defile: sc.scrollWidth > sc.clientWidth + 0.5, scrollLeft: sc.scrollLeft };
});

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch();
  let notesTel = null, vueTel = null;

  for (const [lv, hv] of [[360, 780], [412, 860]]) {
    const { ctx, pg } = await preparer(nav, BASE, { viewport: { width: lv, height: hv }, screen: { width: lv, height: hv }, isMobile: true, userAgent: UA }, [NOTE]);
    if (lv === 360) verif('Version affichée', await pg.textContent('#version'), 'v1.31');
    await aller(pg, 2);
    const sans = await mesure(pg);
    await aller(pg, 1);
    const m = await mesure(pg);
    const n = m.notes['n-ipad'];
    verif(`F122 (${lv}) : modèle bord à bord, comme sur une étape sans note`, [m.modele.g, m.modele.l], [sans.modele.g, sans.modele.l]);
    vrai(`F122 (${lv}) : note iPad entière à l'ouverture (bords dans l'écran)`, n.g >= 0 && n.d <= lv && m.textes.every((t) => t.g >= 0 && t.d <= lv), JSON.stringify({ note: n, textes: m.textes }));
    // zone des notes de l'iPad (−131 → 958) réduite à la largeur de la page, alignée à gauche, un seul facteur
    const s = m.page.l / ((827 + 2 * E_IPAD) * m.k);
    const lReel = +(await pg.getAttribute('#calque-notes rect.note-fond[data-id="n-ipad"]', 'width')); // largeur recalculée à l'affichage (taille automatique), vraies unités
    const attenduG = m.page.g + (NOTE.x + E_IPAD) * s * m.k, attenduL = lReel * s * m.k;
    vrai(`F122 (${lv}) : zone de l'iPad réduite d'un seul facteur (${s.toFixed(3)}), alignée à gauche`, Math.abs(n.g - attenduG) < 1 && Math.abs(n.l - attenduL) < 1, JSON.stringify({ g: n.g, attenduG, l: n.l, attenduL }));
    await pg.evaluate(() => { document.getElementById('scene').scrollLeft = 1e5; }); await pg.waitForTimeout(150);
    verif(`F122 (${lv}) : aucun glissement sur le côté possible`, [m.defile, (await mesure(pg)).scrollLeft], [false, 0]);
    await pg.screenshot({ path: path.join(SORTIES, `v131-telephone-${lv}-note-ipad.png`) });

    if (lv === 360) {
      // création d'une note sur le téléphone (appui long dans la zone des notes), puis déplacement
      await pg.evaluate(() => { document.getElementById('scene').scrollTop = 200; }); await pg.waitForTimeout(200);
      const m0 = await mesure(pg);
      const pt = { x: m0.page.g + 0.5 * m0.page.l, y: m0.notes['n-ipad'].h + 120 };
      await pg.mouse.move(pt.x, pt.y); await pg.mouse.down(); await pg.waitForTimeout(900); await pg.mouse.up();
      await pg.waitForSelector('.editeur-note', { timeout: 5000 });
      await pg.keyboard.type('Note fictive tel');
      await pg.waitForTimeout(300);
      const cree = (await pg.evaluate(() => { const r = document.querySelector('.editeur-note').getBoundingClientRect(); return { g: r.left, h: r.top }; }));
      const po = await pg.evaluate(() => { const r = document.querySelector('.poignee-note.deplacer').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      const avant = await pg.evaluate(() => { const r = [...document.querySelectorAll('#calque-notes rect.note-fond')].find((e) => e.dataset.id !== 'n-ipad'); return { x: +r.getAttribute('x'), y: +r.getAttribute('y') }; }); // place de création (vraies coordonnées)
      const DX = 60, DY = 48; // (loin des lignes d'aimantation des autres notes)
      await pg.mouse.move(po.x, po.y); await pg.mouse.down();
      for (let k = 1; k <= 6; k++) await pg.mouse.move(po.x + (k * DX) / 6, po.y + (k * DY) / 6);
      await pg.mouse.up(); await pg.waitForTimeout(300);
      await pg.click('#note-termine'); await pg.waitForTimeout(500);
      notesTel = await notesDb(pg);
      const nt = notesTel.find((x) => x.id !== 'n-ipad');
      const kN = m0.k * s;
      // position visée : point de départ de la note (créée au bord gauche de la zone des notes) + déplacement du doigt
      const vise = { x: avant.x + DX / kN, y: avant.y + DY / kN };
      console.log('    note créée :', JSON.stringify({ x: avant.x, y: avant.y }), 'déplacée (stockée) :', JSON.stringify({ x: nt.x, y: nt.y, l: nt.l, droite: nt.droite }), 'visée :', JSON.stringify(vise));
      verif('F122 : note créée sur le téléphone au bord gauche de la zone des notes de l’iPad (vraie abscisse)', avant.x, NOTE.x);
      vrai('F122 : note déplacée : vraies coordonnées = celles visées (déplacement du doigt ÷ facteur)', Math.abs(nt.x - vise.x) < 1 && Math.abs(nt.y - vise.y) < 1, JSON.stringify({ x: nt.x, y: nt.y, vise }));
      verif('F122 : retour à la ligne de la note créée : bord de la zone (comme la v1.30)', nt.droite, 817 + E_IPAD);
      const m1 = await mesure(pg);
      vueTel = { dx: (m1.notes[nt.id].g - m1.notes['n-ipad'].g) / kN, dy: (m1.notes[nt.id].h - m1.notes['n-ipad'].h) / kN };
      vrai('F122 : à l’écran du téléphone, la note est là où le doigt l’a lâchée', Math.abs(m1.notes[nt.id].g - (cree.g + DX)) < 3, JSON.stringify({ g: m1.notes[nt.id].g, attendu: cree.g + DX }));
      await pg.screenshot({ path: path.join(SORTIES, 'v131-telephone-360-note-creee.png') });
    }
    await ctx.close();
  }

  // même note ré-affichée sur un iPad simulé : même place relative (unités réelles)
  {
    const { ctx, pg } = await preparer(nav, BASE, { viewport: { width: 1180, height: 820 }, screen: { width: 1180, height: 820 } }, notesTel);
    await aller(pg, 1);
    const m = await mesure(pg);
    const nt = notesTel.find((x) => x.id !== 'n-ipad');
    const dx = (m.notes[nt.id].g - m.notes['n-ipad'].g) / m.k, dy = (m.notes[nt.id].h - m.notes['n-ipad'].h) / m.k;
    vrai('F122 : ré-affichée sur iPad : la note du téléphone tombe au même endroit (écart réel identique)', Math.abs(dx - vueTel.dx) < 1 && Math.abs(dy - vueTel.dy) < 1 && Math.abs(dx - (nt.x - NOTE.x)) < 1, JSON.stringify({ iPad: [dx, dy], tel: vueTel }));
    await pg.screenshot({ path: path.join(SORTIES, 'v131-ipad-note-du-telephone.png') });
    await ctx.close();
  }

  // ================= iPad / PC inchangés (mesures comparées à la v1.30) =================
  const ancien = process.env.ANCIEN_V130;
  if (!ancien) { ko++; console.log('KO  ANCIEN_V130 absent : comparaison iPad impossible'); }
  else {
    const srv2 = await demarrerServeur(ancien);
    const BASE2 = `http://127.0.0.1:${srv2.address().port}/`;
    for (const [nom, vp] of [['iPad paysage', { width: 1180, height: 820 }], ['iPad portrait', { width: 820, height: 1180 }], ['PC', { width: 1440, height: 900 }]]) {
      const res = [];
      for (const b of [BASE2, BASE]) {
        const { ctx, pg } = await preparer(nav, b, { viewport: vp, screen: vp }, [NOTE, { ...NOTE, id: 'n2', x: 200, y: 760, l: 300, droite: undefined }]);
        await aller(pg, 2); const m2 = await mesure(pg);
        await aller(pg, 1); const m1 = await mesure(pg);
        res.push({ m1, m2 });
        await ctx.close();
      }
      verif(`iPad/PC inchangés (${nom}) : fiche avec et sans notes (mesures v1.30 = v1.31)`, [res[1].m1, res[1].m2], [res[0].m1, res[0].m2]);
    }
    srv2.close();
  }

  await nav.close(); srv.close();
  console.log(ko ? `\n${ko} KO` : '\nTout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
