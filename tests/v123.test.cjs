// Test ciblé et ULTRA COURT de la v1.23 : F97 (écran seulement) : plus aucun pointillé d'impression ; trait noir du bas
// du modèle descendu au haut de la zone des notes, sur toute sa largeur ; trait d'origine masqué. Captures iPad paysage
// 1080 × 810 clair et sombre, téléphone 412 ; une note créée puis déplacée une fois.
// Tout est FICTIF. Captures : tests/sorties/v123-*.png. Lancement : outils/nodew.sh tests/v123.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const PDFLib = require('pdf-lib');
const { webkit, demarrerServeur, RACINE } = require('./commun.cjs');

const SORTIES = path.join(RACINE, 'tests', 'sorties');
fs.mkdirSync(SORTIES, { recursive: true });
let ko = 0;
const vrai = (nom, cond, detail = '') => { if (!cond) ko++; console.log(`${cond ? 'OK' : 'KO'}  ${nom}${detail ? ' [' + detail + ']' : ''}`); };
async function fauxLog({ dep, arr, etd, eta }) {
  const d = await PDFLib.PDFDocument.create();
  const p = d.addPage([612, 792]);
  const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const t = (s, x, y) => p.drawText(s, { x, y, size: 9, font: f });
  t(`${dep} — ${arr} (Mar 11, 2030) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR`, 18, 758);
  t('ETE', 18, 724); t('0h50m', 18, 712); t('Distance', 65, 724); t('260NM', 65, 712);
  t('ETD', 246, 724); t(`${etd}Z`, 246, 712); t('ETA', 300, 724); t(`${eta}Z`, 300, 712);
  return { name: `log-fictif-${etd}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) };
}
const capture = (pg, nom) => pg.screenshot({ path: path.join(SORTIES, `v123-${nom}.png`) });
// Trait : position et largeur à l'écran, comparées au modèle et au fond de la zone des notes
const trait = (pg) => pg.evaluate(() => {
  const b = (id) => document.getElementById(id).getBoundingClientRect();
  const t = b('trait-bas'), fn = b('fond-notes'), im = document.querySelector('#fiche > image').getBoundingClientRect(), p = b('page');
  return { pointilles: document.querySelectorAll('#fiche line').length, tG: Math.round(t.left), tD: Math.round(t.right), pG: Math.round(p.left), pD: Math.round(p.right),
    tHaut: Math.round(t.top), fnHaut: Math.round(fn.top), imBas: Math.round(im.bottom), tH: +t.height.toFixed(2), fill: document.getElementById('trait-bas').getAttribute('fill') };
});

(async () => {
  const srv = await demarrerServeur();
  const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch();
  const ctx = await nav.newContext({ viewport: { width: 1080, height: 810 }, deviceScaleFactor: 2, hasTouch: true, serviceWorkers: 'block', colorScheme: 'light' });
  const A = await ctx.newPage();
  A.on('pageerror', (e) => { ko++; console.log('KO  erreur JS :', e.message); });
  await A.goto(BASE);
  await A.waitForSelector('body[data-pret="1"]', { timeout: 20000 });
  vrai('Version affichée v1.23', (await A.textContent('#version')) === 'v1.23');
  await A.setInputFiles('#choix-fichiers', [await fauxLog({ dep: 'PPPP', arr: 'QQQQ', etd: '0830', eta: '0930' })]);
  await A.waitForFunction(() => /\/ 1$/.test(document.getElementById('indication').textContent), null, { timeout: 30000 });
  await A.waitForTimeout(600);
  if (await A.isVisible('#bulle-message')) await A.click('#bulle-message');
  // une note, déplacée une fois
  await A.evaluate(() => { document.getElementById('scene').scrollTop = 200; }); await A.waitForTimeout(200);
  const pt = await A.evaluate(() => { const f = document.getElementById('fiche').getBoundingClientRect(); const vb = document.getElementById('fiche').getAttribute('viewBox').split(' ').map(Number); const k = f.width / vb[2]; return { x: f.left + (400 - vb[0]) * k, y: f.top + 700 * k }; });
  await A.mouse.move(pt.x, pt.y); await A.mouse.down(); await A.waitForTimeout(900); await A.mouse.up();
  await A.waitForSelector('.editeur-note', { timeout: 5000 });
  await A.keyboard.type('Note fictive');
  await A.waitForTimeout(400);
  const po = await A.evaluate(() => { const r = document.querySelector('.poignee-note.deplacer').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await A.mouse.move(po.x, po.y); await A.mouse.down();
  for (let k = 1; k <= 6; k++) await A.mouse.move(po.x + k * 20, po.y + k * 8);
  await A.mouse.up(); await A.waitForTimeout(300);
  await A.click('#note-termine'); await A.waitForTimeout(400);
  const n = await A.evaluate(async () => {
    const base = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => ok(r.result); });
    const t = await new Promise((ok) => { const q = base.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); });
    base.close(); const f = t.find((x) => !x.type); return f.notes.map((x) => ({ x: x.x, y: x.y, t: x.runs.map((r) => r.t).join('') }));
  });
  vrai('Note créée puis déplacée', n.length === 1 && n[0].t === 'Note fictive' && n[0].x > 40 && n[0].y > 640, JSON.stringify(n));
  await A.evaluate(() => { document.getElementById('scene').scrollTop = 120; }); await A.waitForTimeout(200);
  let t = await trait(A);
  console.log('    1080 clair :', JSON.stringify(t));
  vrai('F97 : aucun pointillé', t.pointilles === 0);
  vrai('F97 : trait pleine largeur de la zone des notes', Math.abs(t.tG - t.pG) <= 1 && Math.abs(t.tD - t.pD) <= 1);
  vrai('F97 : trait au haut de la zone élargie (bas du modèle)', t.tHaut === t.fnHaut && Math.abs(t.imBas - t.tHaut) <= 1);
  vrai('F97 : trait noir', t.fill === '#000000');
  await capture(A, 'ipad-1080-clair');
  await A.emulateMedia({ colorScheme: 'dark' }); await A.waitForFunction(() => document.body.classList.contains('sombre'));
  await A.waitForTimeout(600);
  t = await trait(A);
  vrai('F97 : sombre : trait éclairci, masque assombri', t.fill !== '#000000' && await A.evaluate(() => document.getElementById('masque-trait').getAttribute('fill') === document.getElementById('fond-notes').getAttribute('fill')), t.fill);
  await capture(A, 'ipad-1080-sombre');
  await A.emulateMedia({ colorScheme: 'light' }); await A.waitForTimeout(400);
  await A.setViewportSize({ width: 412, height: 915 }); await A.waitForTimeout(700);
  await A.evaluate(() => { document.getElementById('scene').scrollTop = 0; }); await A.waitForTimeout(200);
  t = await trait(A);
  console.log('    412 :', JSON.stringify(t));
  vrai('F97 : téléphone : trait pleine largeur, au haut de la zone des notes', t.pointilles === 0 && Math.abs(t.tG - t.pG) <= 1 && Math.abs(t.tD - t.pD) <= 1 && t.tHaut === t.fnHaut);
  await capture(A, 'telephone-412');
  await nav.close(); srv.close();
  console.log(ko ? `${ko} KO` : 'Tout est OK');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
