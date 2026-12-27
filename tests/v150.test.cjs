// Test ciblé et COURT de la v1.50 : F151 (cases rectangulaires arrondies à l'écran seulement), « Test toucher » retiré.
// Écran comparé pixel par pixel à la v1.49 : seuls les bords et les coins des cases ont le droit de changer. Valeurs INVENTÉES.
// Lancement : outils/nodew.sh tests/v150.test.cjs [ecran,pdf,fluide]   avec ANCIEN_V149 = dossier de la v1.49 (WSLENV=ANCIEN_V149/p)
const fs = require('node:fs');
const path = require('node:path');
const { webkit, demarrerServeur, rendrePdf, RACINE } = require('./commun.cjs');
const { fauxLog } = require('./faux-log.cjs');
let ko = 0;
const verif = (nom, o, a) => { const ok = JSON.stringify(o) === JSON.stringify(a); if (!ok) ko++; console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(o)}${ok ? '' : '  (attendu ' + JSON.stringify(a) + ')'}`); };
const SORTIES = path.join(RACINE, 'tests', 'sorties'), cap = (n) => path.join(SORTIES, `v150-${n}.png`);
const L = { format: 'fr', fl: 250, nm: 327, ete: '1h01m', etape: 1046, deg: 370, min: 1975, total: 2024, att: 878, alts: [{ code: 'RRRR', dist: 41, used: 205 }] };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(SORTIES, { recursive: true });
  const nav = await webkit.launch(); let vraiNas = 0;
  const neuf = await demarrerServeur(), vieux = await demarrerServeur(path.normalize(process.env.ANCIEN_V149));
  const logs = [await fauxLog('a.pdf', { ...L, dep: 'PPPP', arr: 'QQQQ', etd: '0800', etaZ: '0901' })];
  const appareil = async (srv, o = {}) => {
    const viewport = o.viewport || { width: 1080, height: 810 };
    const c = await nav.newContext({ viewport, screen: viewport, deviceScaleFactor: 2, serviceWorkers: 'block', acceptDownloads: true, ...o });
    await c.route('https://grisonb.synology.me/**', (r) => { vraiNas++; r.abort(); });
    const p = await c.newPage(); p.setDefaultTimeout(10000); p.on('pageerror', (e) => { ko++; console.log('KO  erreur JS :', e.message); });
    await p.goto(`http://127.0.0.1:${srv.address().port}/`); await p.waitForSelector('body[data-pret="1"]', { timeout: 20000 }); await p.setInputFiles('#choix-fichiers', logs);
    await p.waitForFunction(() => document.getElementById('indication').textContent.endsWith('/ 1')); await p.waitForSelector('#fiche[data-net]'); await pause(500);
    await p.evaluate(() => { document.getElementById('bulle-message').hidden = true; }); return p;
  };
  const saisir = async (p, cle, v) => { await p.click(`#calque-zones [data-cle="${cle}"]`); await p.fill('#saisie-valeur', v); await p.click('#saisie-valider'); await pause(120); };
  const remplir = async (p) => { for (const [k, v] of [['pax', '12'], ['fret', '40 + 250'], ['slot1', '0815'], ['blocDep', '0805'], ['blocArr', '0912']]) await saisir(p, k, v); for (const [k, v] of [['fuelDep', '2050'], ['fuelArr', '910']]) { await p.click(`#calque-zones [data-cle="${k}"]`); await p.fill('#fuel-split-total', v); await p.click('#fuel-split-validate-btn'); await pause(120); } await p.evaluate(() => document.activeElement.blur()); };
  const textes = (p) => p.evaluate(() => [...document.querySelectorAll('#calque-textes text, #calque-zones rect')].map((t) => { const r = t.getBoundingClientRect(); return [t.dataset.cle, t.textContent, ...[r.x, r.y, r.width, r.height].map((v) => +v.toFixed(2)), getComputedStyle(t).fontFamily, t.getAttribute('fill')].join('|'); }));
  // pixels différents : à plus de 3,2 unités du bord d'une case (hors coins de 10 unités) = interdit
  const comparer = async (N, a, b) => N.evaluate(async ([a, b]) => {
    const { CASES } = await import('./js/fiche.js'); const e = -document.getElementById('fiche').viewBox.baseVal.x, r = document.getElementById('fiche').getBoundingClientRect(), k = (r.width / (827 + 2 * e)) * devicePixelRatio, X = r.left * devicePixelRatio + e * k, Y = r.top * devicePixelRatio;
    const lire = async (s) => { const i = new Image(); i.src = `data:image/png;base64,${s}`; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, c.width, c.height); };
    const A = await lire(a), B = await lire(b), cadres = Object.values(CASES).map((c) => c.cadre); let hors = 0, dans = 0, exemple = null; const debut = Math.round(Y);
    for (let y = debut; y < A.height; y++) for (let x = 0; x < A.width; x++) {
      const j = (y * A.width + x) * 4; if (Math.abs(A.data[j] - B.data[j]) + Math.abs(A.data[j + 1] - B.data[j + 1]) + Math.abs(A.data[j + 2] - B.data[j + 2]) < 24) continue;
      const u = (x - X) / k, v = (y - Y) / k;
      const ok = cadres.some(([x0, y0, x1, y1]) => { if (u < x0 - 3.2 || u > x1 + 3.2 || v < y0 - 3.2 || v > y1 + 3.2) return false; const dx = Math.min(Math.abs(u - x0), Math.abs(u - x1)), dy = Math.min(Math.abs(v - y0), Math.abs(v - y1)); return Math.min(dx, dy) <= 3.2 || (dx < 9.5 && dy < 9.5 && Math.hypot(9.5 - dx, 9.5 - dy) > 9.5 - 2); }); // coin : jusqu'au bord intérieur du trait arrondi
      if (ok) dans++; else { hors++; exemple = exemple || [Math.round(u), Math.round(v)]; }
    }
    return { hors, dans: dans > 500, exemple };
  }, [a, b]);
  // reste du trait noir du modèle : pixel nettement plus sombre que le contour, à moins de 1,4 unité d'un bord de case
  const restes = async (N, a) => N.evaluate(async (a) => {
    const { CASES } = await import('./js/fiche.js'); const e = -document.getElementById('fiche').viewBox.baseVal.x, r = document.getElementById('fiche').getBoundingClientRect(), k = (r.width / (827 + 2 * e)) * devicePixelRatio, X = r.left * devicePixelRatio + e * k, Y = r.top * devicePixelRatio;
    const i = new Image(); i.src = `data:image/png;base64,${a}`; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const D = g.getImageData(0, 0, c.width, c.height).data; const out = {};
    for (const [cle, { cadre: [x0, y0, x1, y1] }] of Object.entries(CASES)) for (let v = y0 - 1.4; v <= y1 + 1.4; v += 0.2) for (let u = x0 - 1.4; u <= x1 + 1.4; u += 0.2) {
      if (Math.min(Math.abs(u - x0), Math.abs(u - x1), Math.abs(v - y0), Math.abs(v - y1)) > 1.4) continue;
      if (cle === 'tempsBloc' && v < y0) continue; // l'ovale du temps de vol touche presque le haut de cette case
      const j = (Math.round(Y + v * k) * c.width + Math.round(X + u * k)) * 4; if (Math.max(D[j], D[j + 1], D[j + 2]) < 110) out[cle] = (out[cle] || 0) + 1;
    }
    return out;
  }, a);
  const image = async (p) => (await p.screenshot()).toString('base64');

  const PARTIES = {
    async ecran() {
      for (const [nom, o] of [['ipad', {}], ['telephone', { viewport: { width: 390, height: 780 }, deviceScaleFactor: 3 }]]) {
        const [N, V] = await Promise.all([appareil(neuf, o), appareil(vieux, o)]);
        await N.screenshot({ path: cap(`${nom}-vide`) });
        await remplir(N); await remplir(V); await pause(300);
        verif(`${nom} : valeurs et zones à toucher à la même place, mêmes polices et couleurs`, JSON.stringify(await textes(N)) === JSON.stringify(await textes(V)), true);
        verif(`${nom} : rien d’autre que les bords et coins des cases n’a changé`, await comparer(N, await image(V), await image(N)), { hors: 0, dans: true, exemple: null });
        verif(`${nom} : aucun reste du trait noir`, await restes(N, await image(N)), {});
        verif(`${nom} : 13 cases arrondies`, await N.evaluate(() => [...document.querySelectorAll('.case-contour')].reduce((s, e) => s + (e.getAttribute('d').match(/Z/g) || []).length, 0)), 13);
        await N.screenshot({ path: cap(nom) });
        if (nom === 'ipad') {
          verif('Teintes des contours', await N.evaluate(() => [...document.querySelectorAll('.case-contour')].map((e) => e.getAttribute('stroke')).length), 6);
          verif('Ni flou ni filtre', await N.evaluate(() => [...document.querySelectorAll('#calque-cases *')].every((e) => getComputedStyle(e).filter === 'none')), true);
          await saisir(N, 'fret', ''); await saisir(N, 'pax', '');
          verif('Liseré de FRET arrondi, dans la case', await N.evaluate(() => { const e = document.querySelector('.a-taper[data-cle="fret"]'); return [e.tagName, (e.getAttribute('d').match(/A6 6/g) || []).length]; }), ['path', 4]);
          for (const [cle, arcs] of [['date', 4], ['dep', 2], ['arr', 2], ['indicatif', 4], ['fret', 4], ['slot1', 4], ['fuelArr', 4]]) { const m = await N.evaluate((c) => { document.querySelector(`#calque-zones [data-cle="${c}"]`).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); const d = [...document.querySelectorAll('#calque-eclat .eclat')].map((e) => (e.getAttribute('d') || '').match(/A9.5/g)?.length); return d; }, cle); verif(`Case touchée arrondie : ${cle}`, m, [arcs, arcs]); }
          await N.evaluate(() => { const g = document.getElementById('calque-eclat'); window.__e = g.innerHTML; }); await pause(400); await N.evaluate(() => { document.querySelector('#calque-zones [data-cle="date"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); const g = document.getElementById('calque-eclat'); window.__e = g.innerHTML; }); await pause(400); await N.evaluate(() => { document.getElementById('calque-eclat').innerHTML = window.__e; }); await N.screenshot({ path: cap('toucher') }); await N.evaluate(() => document.getElementById('calque-eclat').replaceChildren());
          await N.evaluate(async () => (await import('./js/zoom-fiche.js')).zoomer(3, 200, 200)); await pause(1500); await N.screenshot({ path: cap('zoom') }); await N.evaluate(async () => (await import('./js/zoom-fiche.js')).remettre());
          await N.click('#btn-menu'); await N.click('#btn-reglages'); verif('« Test toucher » absent des Réglages', [await N.locator('#reglages-test-toucher').count(), (await N.textContent('#dlg-reglages')).includes('Test toucher'), (await N.textContent('#dlg-reglages')).includes('Test gestes')], [0, false, true]);
        }
        await N.context().close(); await V.context().close();
      }
      const S = await appareil(neuf, { colorScheme: 'dark' }); await remplir(S); await pause(800); await S.screenshot({ path: cap('sombre') });
    },
    // temps des images pendant zoom, glissement entre étapes et défilement, v1.49 et v1.50 en alternance (à lancer SEUL)
    async fluide() {
      logs.push(await fauxLog('b.pdf', { ...L, dep: 'QQQQ', arr: 'RRRR', etd: '1000', etaZ: '1101' }));
      const ouvrir = async (srv) => { const c = await nav.newContext({ viewport: { width: 1080, height: 810 }, deviceScaleFactor: 2, serviceWorkers: 'block' }); await c.route('https://grisonb.synology.me/**', (r) => { vraiNas++; r.abort(); }); const p = await c.newPage(); await p.goto(`http://127.0.0.1:${srv.address().port}/`); await p.waitForSelector('body[data-pret="1"]'); await p.setInputFiles('#choix-fichiers', logs); await p.waitForFunction(() => document.getElementById('indication').textContent.endsWith('/ 2')); await pause(1200); return p; };
      const mesurer = (p) => p.evaluate(async () => {
        const z = await import('./js/zoom-fiche.js'), s = document.getElementById('scene'), img = () => new Promise((r) => requestAnimationFrame(r));
        const duree = async (n, fn) => { await img(); const t = performance.now(); for (let i = 0; i < n; i++) { fn(i); await img(); } return (performance.now() - t) / n; };
        const zoom = await duree(30, (i) => z.zoomer(1 + (i % 15) * 0.1, 400, 300)); z.remettre(); await img();
        const defile = await duree(40, (i) => { s.scrollTop = (i % 20) * 15; }); s.scrollTop = 0; await img();
        const etape = await duree(12, (i) => document.getElementById(i % 2 ? 'btn-suiv' : 'btn-prec').click()); await new Promise((r) => setTimeout(r, 400));
        return [zoom, defile, etape];
      });
      const V = await ouvrir(vieux), N = await ouvrir(neuf), v = [], n = []; await mesurer(V); await mesurer(N);
      for (let i = 0; i < 6; i++) { v.push(await mesurer(V)); n.push(await mesurer(N)); }
      const med = (t, i) => +t.map((x) => x[i]).sort((a, b) => a - b)[3].toFixed(1);
      ['zoom', 'défilement', 'étape suivante'].forEach((nom, i) => { const a = med(v, i), b = med(n, i); console.log(`     ${nom} : ${a} ms par image en v1.49, ${b} ms en v1.50`); verif(`${nom} pas plus lent (10 % + 1 ms de marge)`, b <= a * 1.1 + 1, true); });
    },
    async pdf() {
      const faire = async (srv, nom) => { const p = await appareil(srv); await remplir(p); await p.click('#btn-menu'); await p.click('#btn-pdf'); await p.waitForSelector('#dlg-pdf:not([hidden])', { timeout: 20000 }); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#pdf-telecharger')]); const f = path.join(SORTIES, `v150-${nom}.pdf`); await dl.saveAs(f); const o = fs.readFileSync(f); await rendrePdf(nav, `http://127.0.0.1:${neuf.address().port}/`, o, cap(nom), 1, 3); return [fs.readFileSync(cap(nom)), o.length]; };
      const [a, b] = await Promise.all([faire(neuf, 'pdf-neuf'), faire(vieux, 'pdf-v149')]);
      verif('PDF identique à la v1.49 (tous les pixels, même taille)', [a[0].equals(b[0]), a[1] === b[1]], [true, true]);
    },
  };
  for (const p of (process.argv[2] || 'ecran,pdf,fluide').split(',')) { console.log(`--- ${p}`); try { await PARTIES[p](); } catch (e) { ko++; console.log(`KO  ${p} : ${e.stack.slice(0, 900)}`); } }
  verif('Aucun appel au vrai NAS', vraiNas, 0); console.log(ko ? `${ko} KO` : 'TOUT OK'); await nav.close(); process.exit(ko ? 1 : 0);
})();
