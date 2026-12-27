// Test ciblé et COURT de la v1.52 : F154 (barre juste sous la barre d'état), F156 (« 1 / 4 »), copie hors ligne reconstruite.
// Écran et PDF comparés à la v1.51. Valeurs INVENTÉES.
// Lancement : outils/nodew.sh tests/v152.test.cjs [ecran,pdf,horsligne]   avec ANCIEN_V151 = dossier de la v1.51 (WSLENV=ANCIEN_V151/p)
const fs = require('node:fs');
const path = require('node:path');
const { webkit, demarrerServeur, rendrePdf, RACINE } = require('./commun.cjs');
const { fauxLog } = require('./faux-log.cjs');
let ko = 0;
const verif = (nom, o, a) => { const ok = JSON.stringify(o) === JSON.stringify(a); if (!ok) ko++; console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(o)}${ok ? '' : '  (attendu ' + JSON.stringify(a) + ')'}`); };
const SORTIES = path.join(RACINE, 'tests', 'sorties'), cap = (n) => path.join(SORTIES, `v152-${n}.png`);
const L = { format: 'fr', fl: 250, nm: 327, ete: '1h01m', etape: 1046, deg: 370, min: 1975, total: 2024, att: 878, alts: [{ code: 'RRRR', dist: 41, used: 205 }] };
const http = require('node:http');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(SORTIES, { recursive: true });
  const nav = await webkit.launch(); let vraiNas = 0;
  const neuf = await demarrerServeur(), vieux = await demarrerServeur(path.normalize(process.env.ANCIEN_V151));
  const logs = [await fauxLog('a.pdf', { ...L, dep: 'PPPP', arr: 'QQQQ', etd: '0800', etaZ: '0901' })];
  // sim : { standalone, encoche } = appli de l'écran d'accueil et zone de barre d'état annoncée (px)
  const appareil = async (srv, o = {}, sim = null) => {
    const viewport = o.viewport || { width: 1080, height: 810 };
    const c = await nav.newContext({ viewport, screen: viewport, deviceScaleFactor: 2, serviceWorkers: 'block', acceptDownloads: true, ...o });
    await c.route('https://grisonb.synology.me/**', (r) => { vraiNas++; r.abort(); });
    if (sim) await c.addInitScript((enc) => { Object.defineProperty(navigator, 'standalone', { get: () => true }); document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = `.sonde-encoche { height: ${enc}px !important; }`; document.head.appendChild(s); window.dispatchEvent(new Event('resize')); }); }, sim.encoche);
    const p = await c.newPage(); p.setDefaultTimeout(10000); p.on('pageerror', (e) => { ko++; console.log('KO  erreur JS :', e.message); });
    await p.goto(`http://127.0.0.1:${srv.address().port}/`); await p.waitForSelector('body[data-pret="1"]', { timeout: 20000 }); await p.setInputFiles('#choix-fichiers', logs);
    await p.waitForFunction(() => document.getElementById('indication').textContent.endsWith('/ 1')); await p.waitForSelector('#fiche[data-net]'); await pause(500);
    await p.evaluate(() => { document.getElementById('bulle-message').hidden = true; }); return p;
  };
  const saisir = async (p, cle, v) => { await p.click(`#calque-zones [data-cle="${cle}"]`); await p.fill('#saisie-valeur', v); await p.click('#saisie-valider'); await pause(120); };
  const remplir = async (p) => { for (const [k, v] of [['pax', '12'], ['fret', '40 + 250'], ['slot1', '0815'], ['blocDep', '0805'], ['blocArr', '0912']]) await saisir(p, k, v); for (const [k, v] of [['fuelDep', '2050'], ['fuelArr', '910']]) { await p.click(`#calque-zones [data-cle="${k}"]`); await p.fill('#fuel-split-total', v); await p.click('#fuel-split-validate-btn'); await pause(120); } await p.evaluate(() => document.activeElement.blur()); };
  const textes = (p) => p.evaluate(() => [...document.querySelectorAll('#calque-textes text, #calque-zones rect')].map((t) => { const r = t.getBoundingClientRect(); return [t.dataset.cle, t.textContent, ...[r.x, r.y, r.width, r.height].map((v) => +v.toFixed(2)), getComputedStyle(t).fontFamily, t.getAttribute('fill')].join('|'); }));
  const image = async (p) => (await p.screenshot()).toString('base64');

  const mesure = (p) => p.evaluate(() => { const b = (i) => document.getElementById(i).getBoundingClientRect(), n = b('navigation'), g = b('page'), s = b('scene');
    return { contenu: Math.round(Math.min(...[...document.querySelectorAll('#navigation .bouton')].filter((x) => x.offsetParent).map((x) => x.getBoundingClientRect().top))), barreBas: Math.round(n.bottom), fiche: Math.round((827 * document.getElementById('fiche').getScreenCTM().a) * 10) / 10, scene: Math.round(s.height),
      dehors: [...document.querySelectorAll('#navigation > *')].filter((x) => x.offsetParent && (x.getBoundingClientRect().right > innerWidth + 0.5 || x.getBoundingClientRect().left < -0.5)).length, coupe: g.right > innerWidth + 0.5 || document.getElementById('indication').scrollWidth > document.getElementById('indication').clientWidth + 1,
      fleches: ['btn-prec', 'btn-suiv', 'btn-log', 'btn-menu'].map((i) => [Math.round(b(i).left), Math.round(b(i).width), Math.round(b(i).height)]), texte: document.getElementById('indication').textContent }; });
  const PARTIES = {
    async ecran() {
      const tel = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 3 };
      for (const [nom, o, enc, attendu] of [['ipad annonce 0', { viewport: { width: 1080, height: 786 } }, 0, 6], ['ipad annonce 24', {}, 24, 24], ['telephone annonce 0', tel, 0, 6], ['telephone annonce 47', tel, 47, 47]]) {
        const [N, V] = await Promise.all([appareil(neuf, o, { encoche: enc }), appareil(vieux, o, { encoche: enc })]); await pause(300);
        const n = await mesure(N), v = await mesure(V); console.log(`     ${nom} : haut des boutons ${v.contenu} → ${n.contenu} px ; largeur du modèle ${v.fiche} → ${n.fiche} px ; hauteur pour la fiche ${v.scene} → ${n.scene} px`);
        verif(`${nom} : boutons juste sous la zone annoncée`, n.contenu, attendu); verif(`${nom} : hauteur gagnée par la fiche`, n.scene - v.scene, v.contenu - n.contenu);
        verif(`${nom} : fiche au moins aussi grande, rien de coupé ni hors de l’écran`, [n.fiche >= v.fiche, n.dehors, n.coupe], [true, 0, false]);
        verif(`${nom} : « 1 / 1 », boutons et flèches à la même place`, [n.texte, n.fleches], ['1 / 1', v.fleches]);
        await N.screenshot({ path: cap(nom.replace(/ annonce /, '-')) }); if (enc === 0) await V.screenshot({ path: cap(nom.replace(/ annonce /, '-') + '-v151') });
        await N.context().close(); await V.context().close();
      }
      const [N, V] = await Promise.all([appareil(neuf), appareil(vieux)]); verif('PC : barre inchangée', (({ texte, ...r }) => r)(await mesure(N)), (({ texte, ...r }) => r)(await mesure(V)));
    },
    // appareil en v1.51 dont TOUS les caches ont été effacés, puis v1.52 publiée à la même adresse
    async horsligne() {
      const types = { html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', png: 'image/png', webmanifest: 'application/manifest+json', pdf: 'application/pdf', ttf: 'font/ttf', txt: 'text/plain' };
      let racine = path.normalize(process.env.ANCIEN_V151), coupe = false;
      const s = http.createServer((q, r) => { if (coupe) { q.socket.destroy(); return; } let u = decodeURIComponent(q.url.split('?')[0]); if (u.endsWith('/')) u += 'index.html'; fs.readFile(path.join(racine, u), (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': types[u.split('.').pop()] || 'application/octet-stream', 'cache-control': 'max-age=600' }); r.end(b); }); });
      await new Promise((k) => s.listen(0, '127.0.0.1', k)); const url = `http://127.0.0.1:${s.address().port}/`;
      const c = await nav.newContext({ viewport: { width: 1080, height: 810 }, acceptDownloads: true }); await c.route('https://**', (r) => { vraiNas++; r.abort(); });
      const ouvrir = async () => { const p = await c.newPage(); p.setDefaultTimeout(15000); try { await p.goto(url, { timeout: 10000 }); await p.waitForSelector('body[data-pret="1"]', { timeout: 10000 }); } catch (_) { await p.close(); return null; } return p; };
      const contenu = (p) => p.evaluate(async () => { const o = {}; for (const k of await caches.keys()) o[k] = (await (await caches.open(k)).keys()).length; return o; });
      let p = await ouvrir(); await p.evaluate(() => navigator.serviceWorker.ready); await pause(500); verif('Départ : v1.51 en cache', Object.keys(await contenu(p)), ['fiche-suivi-vol-v1.51']);
      await p.evaluate(async () => { for (const k of await caches.keys()) await caches.delete(k); }); await p.close();
      coupe = true; verif('Caches effacés, sans réseau : la v1.51 ne s’ouvre plus (défaut reproduit)', await ouvrir(), null);
      coupe = false; racine = RACINE; p = await ouvrir();
      const attendus = [...fs.readFileSync(path.join(RACINE, 'sw.js'), 'utf8').match(/const FICHIERS = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
      await p.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update().catch(() => {}); }); const { VERSION } = await import(require('node:url').pathToFileURL(path.join(RACINE, 'js', 'version.js')).href); const nomCache = `fiche-suivi-vol-v${VERSION}`;
      await p.waitForFunction(async ([k, n]) => (await caches.has(k)) && (await (await caches.open(k)).keys()).length >= n, [nomCache, attendus.length]); await pause(500);
      verif('Après mise à jour : un seul cache, tous les fichiers', await contenu(p), { [nomCache]: attendus.length });
      const tailles = await p.evaluate(async ([k, l]) => { const ca = await caches.open(k); return Promise.all(l.map(async (f) => [f, (await (await ca.match(f)).arrayBuffer()).byteLength])); }, [nomCache, attendus]);
      verif('Chaque fichier gardé en entier (taille du dépôt)', tailles.filter(([f, n]) => n !== fs.statSync(path.join(RACINE, f === './' ? 'index.html' : f)).size), []);
      await p.close(); coupe = true; p = await ouvrir(); verif('SANS RÉSEAU : la Fiche s’ouvre', !!p, true); if (!p) return;
      verif('… en version', await p.textContent('#version'), `v${VERSION}`);
      await p.setInputFiles('#choix-fichiers', logs); await p.waitForFunction(() => document.getElementById('indication').textContent === '1 / 1'); verif('… lit un log', await p.locator('#calque-textes [data-cle="dep"]').textContent(), 'PPPP');
      verif('… polices chargées', await p.evaluate(async () => { const l = await Promise.all(['Black Ops One', 'Patrick Hand'].map((n) => document.fonts.load(`20px "${n}"`))); return l.map((x) => x.length); }), [1, 1]);
      await p.click('#btn-menu'); await p.click('#btn-pdf'); await p.waitForSelector('#dlg-pdf:not([hidden])'); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#pdf-telecharger')]); const f = path.join(SORTIES, 'v152-horsligne.pdf'); await dl.saveAs(f); verif('… crée le PDF (modèle, polices, bibliothèques)', fs.statSync(f).size > 20000, true);
      s.close();
    },
    async pdf() {
      const faire = async (srv, nom) => { const p = await appareil(srv); await remplir(p); await p.click('#btn-menu'); await p.click('#btn-pdf'); await p.waitForSelector('#dlg-pdf:not([hidden])', { timeout: 20000 }); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#pdf-telecharger')]); const f = path.join(SORTIES, `v152-${nom}.pdf`); await dl.saveAs(f); const o = fs.readFileSync(f); await rendrePdf(nav, `http://127.0.0.1:${neuf.address().port}/`, o, cap(nom), 1, 3); return [fs.readFileSync(cap(nom)), o.length]; };
      const [a, b] = await Promise.all([faire(neuf, 'pdf-neuf'), faire(vieux, 'pdf-v151')]);
      verif('PDF identique à la v1.51 (tous les pixels, même taille)', [a[0].equals(b[0]), a[1] === b[1]], [true, true]);
    },
  };
  for (const p of (process.argv[2] || 'ecran,pdf,horsligne').split(',')) { console.log(`--- ${p}`); try { await PARTIES[p](); } catch (e) { ko++; console.log(`KO  ${p} : ${e.stack.slice(0, 900)}`); } }
  verif('Aucun appel au vrai NAS', vraiNas, 0); console.log(ko ? `${ko} KO` : 'TOUT OK'); await nav.close(); process.exit(ko ? 1 : 0);
})();
