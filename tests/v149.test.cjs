// Test ciblé et COURT de la v1.49 : case ouverte au lever du doigt (« touchend », sans attendre le « click » du navigateur),
// SLOT sans « Vider la case ». Vrais gestes tactiles dans Chromium (CDP). Le délai propre à Safari n'existe pas ici : il est
// imité en retenant le « click » 350 ms ; le vrai se mesure sur l'iPad (Réglages → « Test toucher »). Valeurs INVENTÉES.
// Lancement : outils/nodew.sh tests/v149.test.cjs   (ANCIEN_V148 = dossier de la v1.48, WSLENV=ANCIEN_V148/p : mesure « avant »)
const path = require('node:path');
const { demarrerServeur, RACINE } = require('./commun.cjs');
const { fauxLog } = require('./faux-log.cjs');
const PW = process.env.PW_CHEMIN || path.join(process.env.LOCALAPPDATA || '', 'Temp', 'npf-webkit', 'node_modules', 'playwright');
const { chromium } = require(PW);
let ko = 0;
const verif = (nom, o, a) => { const ok = JSON.stringify(o) === JSON.stringify(a); if (!ok) ko++; console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(o)}${ok ? '' : '  (attendu ' + JSON.stringify(a) + ')'}`); };
const L = { format: 'fr', fl: 250, nm: 327, ete: '1h01m', etape: 1046, deg: 370, min: 1975, total: 2024, att: 878, alts: [{ code: 'RRRR', dist: 41, used: 205 }] };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const nav = await chromium.launch(); let vraiNas = 0;
  const logs = [await fauxLog('a.pdf', { ...L, dep: 'PPPP', arr: 'QQQQ', etd: '0800', etaZ: '0901' }), await fauxLog('b.pdf', { ...L, dep: 'QQQQ', arr: 'RRRR', etd: '1000', etaZ: '1101' })];
  const appareil = async (racine) => {
    const srv = await demarrerServeur(racine);
    const c = await nav.newContext({ viewport: { width: 1080, height: 810 }, screen: { width: 1080, height: 810 }, hasTouch: true, serviceWorkers: 'block' });
    await c.route('https://grisonb.synology.me/**', (r) => { vraiNas++; r.abort(); });
    const p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', (e) => { ko++; console.log('KO  erreur JS :', e.message); });
    await p.goto(`http://127.0.0.1:${srv.address().port}/`); await p.waitForSelector('body[data-pret="1"]'); await p.setInputFiles('#choix-fichiers', logs);
    await p.waitForFunction(() => document.getElementById('indication').textContent.endsWith('/ 2')); await pause(900);
    while (await p.isEnabled('#btn-prec')) await p.click('#btn-prec'); await pause(500);
    await p.evaluate(() => { document.getElementById('bulle-message').hidden = true; });
    const cdp = await c.newCDPSession(p);
    p.doigts = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1 })) });
    p.centre = async (cle) => { const b = await p.locator(`#calque-zones [data-cle="${cle}"]`).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    p.toucher = async (x, y, ms = 60) => { await p.doigts('touchStart', [[x, y]]); await pause(ms); await p.doigts('touchEnd', []); };
    p.srv = srv; return p;
  };
  const ouverte = (p) => p.evaluate(() => ['dlg-saisie', 'fuel-split-modal', 'dlg-pax-base'].find((i) => !document.getElementById(i).hidden) || '');
  // « click » du navigateur retenu 350 ms, comme Safari quand il attend un double-tap ; temps lever → fenêtre affichée
  const chrono = async (p, cle, champ) => {
    await p.evaluate(() => { if (window.__c) return; window.__c = 1;
      window.addEventListener('touchend', () => { window.__leve = performance.now(); window.__ouvert = 0; }, true);
      window.addEventListener('click', (e) => { if (!e.isTrusted || !e.target.closest('.zone')) return; e.stopImmediatePropagation(); const t = e.target; setTimeout(() => t.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })), 350); }, true);
      for (const i of ['dlg-saisie', 'fuel-split-modal']) new MutationObserver(() => { if (!document.getElementById(i).hidden) window.__ouvert = performance.now(); }).observe(document.getElementById(i), { attributes: true }); });
    const [x, y] = await p.centre(cle); await p.toucher(x, y); await pause(600);
    const r = await p.evaluate((i) => [Math.round(window.__ouvert - window.__leve), document.activeElement.id === i], champ);
    await p.click(champ === 'saisie-valeur' ? '#saisie-annuler' : '#fuel-split-cancel-btn'); await pause(100); return r;
  };
  const A = await appareil(RACINE);
  if (process.env.ANCIEN_V148) { const B = await appareil(path.normalize(process.env.ANCIEN_V148)); console.log('     v1.48, « click » retenu 350 ms : lever → fenêtre', JSON.stringify([await chrono(B, 'etd', 'saisie-valeur'), await chrono(B, 'fuelTO', 'fuel-split-total')])); await B.context().close(); B.srv.close(); }
  const n = [await chrono(A, 'etd', 'saisie-valeur'), await chrono(A, 'fuelTO', 'fuel-split-total')]; console.log('     v1.49, même navigateur                :', JSON.stringify(n));
  verif('Fenêtre ouverte moins de 50 ms après le lever, curseur déjà dans la case', n.map(([ms, f]) => [ms >= 0 && ms < 50, f]), [[true, true], [true, true]]);
  const [x, y] = await A.centre('etd');
  await A.doigts('touchStart', [[x, y]]); await pause(150); verif('Doigt encore posé : pas ouverte', await ouverte(A), ''); await A.doigts('touchEnd', []); await pause(500); verif('Levé : ouverte, et elle le reste', await ouverte(A), 'dlg-saisie'); await A.click('#saisie-annuler');
  const pb = await A.centre('paxBase'); await A.toucher(...pb); await pause(400); verif('Chiffre « 2 + »', await ouverte(A), 'dlg-pax-base'); await A.click('#pax-base-fermer');
  // gestes qui ne doivent rien ouvrir
  const etape = () => A.textContent('#indication');
  await A.doigts('touchStart', [[600, y]]); for (let i = 1; i <= 6; i++) await A.doigts('touchMove', [[600 - i * 35, y]]); await A.doigts('touchEnd', []); await pause(700); verif('Balayage : étape 2, aucune fenêtre', [await etape(), await ouverte(A)], ['Étape 2 / 2', '']);
  await A.doigts('touchStart', [[400, y]]); for (let i = 1; i <= 6; i++) await A.doigts('touchMove', [[400 + i * 35, y]]); await A.doigts('touchEnd', []); await pause(700); verif('Balayage retour', [await etape(), await ouverte(A)], ['Étape 1 / 2', '']);
  await A.doigts('touchStart', [[x, y]]); await A.doigts('touchMove', [[x, y - 40]]); await A.doigts('touchMove', [[x, y]]); await A.doigts('touchEnd', []); await pause(400); verif('Doigt qui glisse puis revient : rien', await ouverte(A), '');
  await A.doigts('touchStart', [[x, y]]); await A.doigts('touchStart', [[x, y], [x + 100, y]]); for (let i = 1; i <= 5; i++) await A.doigts('touchMove', [[x, y], [x + 100 + i * 30, y]]); await A.doigts('touchEnd', [[x, y]]); await A.doigts('touchEnd', []); await pause(500);
  verif('Zoom à deux doigts : zoomé, aucune fenêtre', [await A.evaluate(async () => (await import('./js/zoom-fiche.js')).zoom() > 1.2), await ouverte(A)], [true, '']);
  await pause(300); const z = await A.centre('etd'); await A.toucher(...z); await pause(300); verif('Fiche zoomée : la case s’ouvre', await ouverte(A), 'dlg-saisie'); await A.click('#saisie-annuler');
  await A.evaluate(async () => (await import('./js/zoom-fiche.js')).remettre()); await pause(300);
  // note posée par-dessus une case, puis déplacée
  await A.evaluate(async () => { const s = await import('./js/stockage.js'); const f = (await s.toutesLesFiches()).find((v) => v.dep === 'PPPP'); f.notes = [{ id: 'n1', x: 200, y: 660, l: 120, h: 30, runs: [{ t: 'essai', taille: 14, couleur: '#000000' }] }]; await s.enregistrerFiche(f); });
  await A.reload(); await A.waitForSelector('body[data-pret="1"]'); await pause(900); while (await A.isEnabled('#btn-prec')) await A.click('#btn-prec'); await pause(500); await A.evaluate(() => { document.getElementById('scene').scrollTop = 300; const m = document.getElementById('bulle-message'); if (m) m.hidden = true; }); await pause(200);
  const posNote = () => A.evaluate(() => { const r = document.querySelector('#calque-notes .note-fond').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  const a = await posNote(); await A.toucher(...a); await pause(400); // écrire dans la note : la poignée apparaît
  const q = await A.evaluate(() => { const r = document.querySelector('.poignee-note.deplacer').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  await A.doigts('touchStart', [q]); for (let i = 1; i <= 8; i++) { await A.doigts('touchMove', [[q[0] + i * 8, q[1] + i * 4]]); await pause(20); } await A.doigts('touchEnd', []); await pause(500);
  const b = await posNote(); verif('Note déplacée : elle a bougé, aucune fenêtre', [b[0] - a[0] > 20, await ouverte(A)], [true, '']);
  await A.evaluate(() => { document.getElementById('note-termine').click(); document.getElementById('scene').scrollTop = 0; }); await pause(800);
  // SLOT
  const slot = async (fn) => { await A.toucher(...await A.centre('slot1')); await pause(150); await fn(); await pause(250); }; const val = () => A.evaluate(async () => (await (await import('./js/stockage.js')).toutesLesFiches()).find((v) => v.dep === 'PPPP').slot1 || '');
  await slot(() => A.click('#slot-cnl')); verif('SLOT CNL', await val(), 'CNL');
  await slot(() => A.click('#saisie-valider')); verif('Valider sans rien toucher : CNL gardé', await val(), 'CNL');
  await slot(async () => { verif('Plus de « Vider la case »', await A.locator('#slot-vider').count(), 0); await A.click('#saisie-effacer'); await A.click('#saisie-valider'); }); verif('Effacer puis Valider : CNL retiré', await val(), '');
  // mesure sur l'appareil
  await A.click('#btn-menu'); await A.click('#btn-reglages'); await A.click('#reglages-test-toucher');
  for (let i = 0; i < 5; i++) { await A.toucher(...await A.centre('etd')); await pause(550); }
  verif('Réglages → Test toucher : résultat, rien ouvert', [/^Test toucher : avant \d+ ms, maintenant \d+ ms/.test(await A.textContent('#bulle-message')), await ouverte(A)], [true, '']); console.log('    ', await A.textContent('#bulle-message'));
  await A.toucher(...await A.centre('etd')); await pause(200); verif('… puis les cases s’ouvrent de nouveau', await ouverte(A), 'dlg-saisie');
  verif('Aucun appel au vrai NAS', vraiNas, 0); console.log(ko ? `${ko} KO` : 'TOUT OK'); await nav.close(); process.exit(ko ? 1 : 0);
})().catch((e) => { console.log('KO ', e.stack.slice(0, 800)); process.exit(1); });
