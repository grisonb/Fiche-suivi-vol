// Test ciblé et COURT de la v1.51 : F152 (trait du profil arrondi, trois avions) et F153 (couleur des valeurs par type), à
// l'écran seulement : PDF comparé à la v1.50 pixel par pixel. Valeurs INVENTÉES.
// Lancement : outils/nodew.sh tests/v151.test.cjs [ecran,alt,pdf,fluide]   avec ANCIEN_V150 = dossier de la v1.50 (WSLENV=ANCIEN_V150/p)
const fs = require('node:fs');
const path = require('node:path');
const { webkit, demarrerServeur, rendrePdf, RACINE } = require('./commun.cjs');
const { fauxLog } = require('./faux-log.cjs');
let ko = 0;
const verif = (nom, o, a) => { const ok = JSON.stringify(o) === JSON.stringify(a); if (!ok) ko++; console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(o)}${ok ? '' : '  (attendu ' + JSON.stringify(a) + ')'}`); };
const SORTIES = path.join(RACINE, 'tests', 'sorties'), cap = (n) => path.join(SORTIES, `v151-${n}.png`);
const L = { format: 'fr', fl: 250, nm: 327, ete: '1h01m', etape: 1046, deg: 370, min: 1975, total: 2024, att: 878, alts: [{ code: 'RRRR', dist: 41, used: 205 }] };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(SORTIES, { recursive: true });
  const nav = await webkit.launch(); let vraiNas = 0;
  const neuf = await demarrerServeur(), vieux = await demarrerServeur(path.normalize(process.env.ANCIEN_V150));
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
  const image = async (p) => (await p.screenshot()).toString('base64');

  const ATTENDU = {
    '#0b2a8a': ['date', 'dep', 'arr', 'etape', 'indicatif', 'fl', 'nm', 'jour'], '#0f6e3c': ['etd', 'eta', 'tempsVol', 'blocDep', 'tempsBloc', 'blocArr', 'estimArr'],
    '#5b0a91': ['conso', 'fuelLdg', 'fuelTO', 'fuelDep', 'consoReelle', 'fuelArr', 'fuelArrPrev', 'consoKg'], '#3e5570': ['altCode', 'altDist', 'altFuel', 'altHautCode', 'altHautDist', 'altHautFuel'],
    '#9a3412': ['pax', 'paxTotal', 'fret'], '#e00000': ['slot1', 'miniKg', 'miniCode', 'pob'], '#ff0000': ['slotTolerance'], '#000000': ['fdm', 'paxBase'], '#1e9be0': ['refuelling'],
  };
  const couleurs = (p) => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#calque-textes .texte')].map((t) => [t.dataset.cle, t.getAttribute('fill')])));
  const ecarts = (c) => Object.entries(c).filter(([k, v]) => k !== 'delta' && !(ATTENDU[v] || []).includes(k));
  // valeurs, zones : mêmes places et polices qu'en v1.50 (couleur à part ; FL, distance, temps de vol, date et POB déplacés en v1.56 et v1.57)
  const places = async (p) => JSON.stringify((await textes(p)).filter((s) => !/^(fl|nm|tempsVol|date|pob|consoKg)[|]/.test(s)).map((s) => s.replace(/[|][^|]*$/, '')));
  // le nouveau trait et les avions ne touchent ni valeur, ni ovale, ni case : boîtes (unités) + tracé des ovales
  const touche = (p) => p.evaluate(async () => {
    const { CASES } = await import('./js/fiche.js'), svg = document.getElementById('fiche'), m = svg.getScreenCTM().inverse(), out = [];
    const pts = []; // points du trait (épaisseur comprise) et des avions
    const tr = document.querySelector('.profil-trait'), L = tr.getTotalLength(); for (let i = 0; i <= L; i += 1) { const q = tr.getPointAtLength(i); for (let a = 0; a < 6.28; a += 0.8) pts.push([q.x + 1.5 * Math.cos(a), q.y + 1.5 * Math.sin(a)]); }
    for (const c of document.querySelectorAll('#calque-profil circle')) for (let a = 0; a < 6.28; a += 0.2) pts.push([+c.getAttribute('cx') + 4.1 * Math.cos(a), +c.getAttribute('cy') + 4.1 * Math.sin(a)]);
    for (const g of document.querySelectorAll('.profil-avion')) for (const e of g.children) { if (!e.getTotalLength) continue; const M = m.multiply(e.getScreenCTM()), l = e.getTotalLength(); for (let i = 0; i <= l; i += 1) { const q = e.getPointAtLength(i).matrixTransform(M); pts.push([q.x, q.y]); } }
    const boites = [...document.querySelectorAll('#calque-textes text')].map((t) => { const b = t.getBBox(); return [t.dataset.cle, b.x, b.y, b.x + b.width, b.y + b.height]; }).concat(Object.entries(CASES).map(([k, { cadre }]) => [k, ...cadre]));
    const ovales = { fl: [325.5, 313, 69.5, 23.2], nm: [472.5, 313, 69.5, 23.2], pob: [725.5, 302.5, 71.5, 62], etd: [75.2, 451, 69.8, 25.4], eta: [722.5, 447, 68.8, 25.4] }; // mesurés à l'écran
    for (const [x, y] of pts) { for (const [k, x0, y0, x1, y1] of boites) if (x > x0 && x < x1 && y > y0 && y < y1) out.push(k); for (const [k, [cx, cy, rx, ry]] of Object.entries(ovales)) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1) out.push('ovale ' + k); }
    return [pts.length > 1000, [...new Set(out)]];
  });
  const PARTIES = {
    async ecran() {
      for (const [nom, o] of [['ipad', {}], ['telephone', { viewport: { width: 390, height: 780 }, deviceScaleFactor: 3 }]]) {
        const [N, V] = await Promise.all([appareil(neuf, o), appareil(vieux, o)]);
        await N.screenshot({ path: cap(`${nom}-previsions`) });
        if (nom === 'ipad') { await saisir(N, 'blocDep', '0805'); await N.click('#calque-zones [data-cle="fuelDep"]'); await N.fill('#fuel-split-total', '2050'); await N.click('#fuel-split-validate-btn'); await pause(200); const c = await couleurs(N); verif('Prévisions (écriture fine) : vert et violet', [c.estimArr, c.fuelArrPrev], ['#0f6e3c', '#5b0a91']); }
        await remplir(N); await remplir(V); await pause(400);
        verif(`${nom} : valeurs et zones à la même place, mêmes polices`, await places(N) === await places(V), true);
        const c = await couleurs(N), av = await couleurs(V); verif(`${nom} : couleurs conformes`, ecarts(c), []); verif(`${nom} : Δ inchangé`, c.delta, av.delta);
        if (nom === 'ipad') console.log('     avant → après :', Object.keys(c).map((k) => `${k} ${av[k]}→${c[k]}`).join(', '));
        verif(`${nom} : trait arrondi, 2 points, 3 avions`, await N.evaluate(() => [document.querySelector('.profil-trait').getAttribute('d').split('Q').length - 1, document.querySelectorAll('#calque-profil circle').length, document.querySelectorAll('.profil-avion').length]), [2, 2, 3]);
        verif(`${nom} : trait et avions ne touchent aucune valeur, case ni ovale`, await touche(N), [true, []]);
        await N.screenshot({ path: cap(nom) });
        if (nom === 'ipad') { await N.evaluate(async () => (await import('./js/zoom-fiche.js')).zoomer(2.2, 480, 420)); await pause(1500); await N.screenshot({ path: cap('zoom') }); }
        await N.context().close(); await V.context().close();
      }
    },
    async alt() {
      const seul = logs[0]; logs[0] = await fauxLog('c.pdf', { ...L, dep: 'PPPP', arr: 'QQQQ', etd: '0800', etaZ: '0901', alts: [{ code: 'RRRR', dist: 41, used: 205 }, { code: 'SSSS', dist: 88, used: 390 }] });
      const [A, S] = await Promise.all([appareil(neuf), appareil(neuf, { colorScheme: 'dark' })]);
      await A.screenshot({ path: cap('alt2') }); const c = await couleurs(A);
      verif('Deux dégagements : ALT 1 et ALT 2 en bleu-gris', ['altHautCode', 'altHautDist', 'altHautFuel', 'altCode', 'altDist', 'altFuel'].map((k) => c[k]), Array(6).fill('#3e5570'));
      verif('Avec 2 dégagements : trait et avions libres', await touche(A), [true, []]);
      await remplir(S); await pause(800); await S.screenshot({ path: cap('sombre') });
      verif('Thème sombre : contraste des valeurs d’au moins 3 sur leur fond', await S.evaluate(async () => {
        const { ecran } = await import('./js/sombre.js'), { couleurJour } = await import('./js/fiche.js'); const lum = (h) => { const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
        const FOND = { blocDep: '#ffff00', blocArr: '#ffff00', tempsBloc: '#ffff00', fuelDep: '#bbe33d', fuelArr: '#bbe33d', consoReelle: '#bbe33d', paxTotal: '#dee6ef', fret: '#dee6ef', indicatif: '#eeeeee' };
        return [...document.querySelectorAll('#calque-textes text')].filter((t) => { const a = lum(t.getAttribute('fill')), b = lum(ecran(FOND[t.dataset.cle] || '#ffffff')); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) < 3; }).map((t) => t.dataset.cle);
      }), []);
      logs[0] = seul;
    },
    // temps des images pendant zoom, glissement entre étapes et défilement, v1.50 et v1.51 en alternance (à lancer SEUL)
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
      ['zoom', 'défilement', 'étape suivante'].forEach((nom, i) => { const a = med(v, i), b = med(n, i); console.log(`     ${nom} : ${a} ms par image en v1.50, ${b} ms en v1.51`); verif(`${nom} pas plus lent (10 % + 1 ms de marge)`, b <= a * 1.1 + 1, true); });
    },
    async pdf() {
      const faire = async (srv, nom) => { const p = await appareil(srv); await remplir(p); await p.click('#btn-menu'); await p.click('#btn-pdf'); await p.waitForSelector('#dlg-pdf:not([hidden])', { timeout: 20000 }); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#pdf-telecharger')]); const f = path.join(SORTIES, `v151-${nom}.pdf`); await dl.saveAs(f); const o = fs.readFileSync(f); await rendrePdf(nav, `http://127.0.0.1:${neuf.address().port}/`, o, cap(nom), 1, 3); return [fs.readFileSync(cap(nom)), o.length]; };
      const [a, b] = await Promise.all([faire(neuf, 'pdf-neuf'), faire(vieux, 'pdf-v150')]);
      verif('PDF identique à la v1.50 (tous les pixels, même taille)', [a[0].equals(b[0]), a[1] === b[1]], [true, true]);
    },
  };
  for (const p of (process.argv[2] || 'ecran,alt,pdf,fluide').split(',')) { console.log(`--- ${p}`); try { await PARTIES[p](); } catch (e) { ko++; console.log(`KO  ${p} : ${e.stack.slice(0, 900)}`); } }
  verif('Aucun appel au vrai NAS', vraiNas, 0); console.log(ko ? `${ko} KO` : 'TOUT OK'); await nav.close(); process.exit(ko ? 1 : 0);
})();
