// Test ciblé et COURT de la v1.54 (F158) : bande floue d'iPadOS 26 en haut de l'écran, panneau Weight & Balance compris ; rechargements de
// l'iframe. La bande elle-même n'existe pas dans WebKit sur PC : le test applique ici la règle de son code (Page::updateFixedContainerEdges,
// LocalFrameView::fixedContainerEdges) aux vraies pages. Valeurs INVENTÉES. ANCIEN_V153 = Fiche 1.53 ; WB_A, WB_B = deux versions de Weight & Balance.
// Lancement : outils/nodew.sh tests/v154.test.cjs [avant,bande,panneau,recharge,ecran]   (chemins : WSLENV …/p)
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const { webkit, demarrerServeur, rendrePdf, RACINE } = require('./commun.cjs');
const { fauxLog } = require('./faux-log.cjs');
let ko = 0, vraiNas = 0;
const verif = (nom, o, a) => { const ok = JSON.stringify(o) === JSON.stringify(a); if (!ok) ko++; console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(o)}${ok ? '' : '  (attendu ' + JSON.stringify(a) + ')'}`); };
const SORTIES = path.join(RACINE, 'tests', 'sorties'), cap = (n) => path.join(SORTIES, `v154-${n}.png`);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const L = { format: 'fr', fl: 250, nm: 327, ete: '1h01m', etape: 1046, deg: 370, min: 1975, total: 2024, att: 878, alts: [{ code: 'RRRR', dist: 41, used: 205 }] };
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', png: 'image/png', jpg: 'image/jpeg', webmanifest: 'application/manifest+json', pdf: 'application/pdf', ttf: 'font/ttf', txt: 'text/plain' };
const SITE = 'https://grisonb.github.io', IPAD = { width: 1080, height: 786 }, TEL = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
(async () => {
  fs.mkdirSync(SORTIES, { recursive: true });
  const nav = await webkit.launch();
  const monter = async (etat = {}) => {
    const e = { fiche: RACINE, wb: null, coupe: false, demandes: [], ...etat };
    const s = http.createServer((q, r) => {
      if (e.coupe) { q.socket.destroy(); return; }
      let u = decodeURIComponent(q.url.split('?')[0]); if (u.endsWith('/')) u += 'index.html'; e.demandes.push(u);
      const wb = u.startsWith('/Centrage-Dash8/'), ext = u.split('.').pop(), rac = wb ? e.wb : e.fiche;
      const tete = { 'content-type': TYPES[ext] || 'application/octet-stream', 'cache-control': 'max-age=600' };
      fs.readFile(path.join(rac, u.replace(/^\/[^/]+\//, '')), (er, b) => {
        if (er) { r.writeHead(404); r.end(); return; }
        r.writeHead(200, tete); r.end(/\/(wb|integre)\.js$/.test(u) ? b.toString().replaceAll(SITE, e.origine) : b);
      });
    });
    await new Promise((k) => s.listen(0, '127.0.0.1', k)); e.origine = `http://127.0.0.1:${s.address().port}`; e.url = `${e.origine}/Fiche-suivi-vol/`; e.fin = () => { s.closeAllConnections(); s.close(); }; return e;
  };
  const contexte = async (o = {}) => { const c = await nav.newContext({ viewport: IPAD, deviceScaleFactor: 2, acceptDownloads: true, serviceWorkers: 'block', ...o }); await c.route('https://**', (r) => { vraiNas++; r.abort(); }); return c; };
  const ouvrir = async (c, url, max = 20000) => { const p = await c.newPage(); p.setDefaultTimeout(9000); p.on('pageerror', (e) => { ko++; console.log('KO  erreur JS :', e.message); }); await p.goto(url, { timeout: max }); await p.waitForSelector('body[data-pret="1"]', { timeout: max }); return p; };
  // 5 fiches : trois de la FDM 012/2030, une de la 013/2030, une sans FDM
  const VOLS = [['PPPP', 'QQQQ', '0800', '0901', '012/2030'], ['QQQQ', 'RRRR', '1000', '1101', '012/2030'], ['RRRR', 'SSSS', '1200', '1301', '012/2030'], ['SSSS', 'PPPP', '1400', '1501', '013/2030'], ['PPPP', 'SSSS', '1600', '1701', '']];
  const garnir = async (p, n = 5) => {
    const logs = []; for (const [dep, arr, etd, etaZ] of VOLS.slice(0, n)) logs.push(await fauxLog(`${dep}${arr}.pdf`, { ...L, dep, arr, etd, etaZ }));
    await p.setInputFiles('#choix-fichiers', logs); await p.waitForFunction((k) => document.getElementById('indication').textContent.endsWith(`/ ${k}`), n);
    await p.evaluate(async (v) => { const s = await import('./js/stockage.js'); for (const f of await s.toutesLesFiches()) { const x = v.find((y) => y[0] === f.dep && y[1] === f.arr); if (x && x[4]) { f.fdm = x[4]; await s.enregistrerFiche(f); } } }, VOLS);
    await p.reload(); await p.waitForSelector('body[data-pret="1"]'); await pause(400); await p.evaluate(() => { const b = document.getElementById('bulle-message'); if (b) b.hidden = true; });
  };
  const etape = async (p, n) => { for (let k = 0; k < 9; k++) { const i = parseInt(await p.textContent('#indication'), 10); if (i === n) return; await p.click(i < n ? '#btn-suiv' : '#btn-prec'); await pause(80); } };
  const cadre = async (p) => (await p.waitForSelector('#cadre-wb', { state: 'attached' })).contentFrame();
  const garde = (p) => p.waitForSelector('html[data-retour-garde="1"]', { state: 'attached' });
  const ferme = (p) => p.waitForSelector('#panneau-wb', { state: 'hidden' }), recu = (p) => p.waitForFunction(() => document.getElementById('panneau-wb').dataset.recu);
  // Règle d'iPadOS 26 : avant le premier toucher, l'élément fixe ou collant, opaque et large de 90 % au moins, à 4 px du haut, est retenu ;
  // ensuite plus rien n'est cherché, et il est oublié s'il n'est plus affiché.
  const regle = () => { if (window !== top) return; Object.defineProperty(navigator, 'standalone', { get: () => true }); let touche = false, el = null; window.bande = { etat: 'floue', perdu: '' };
    for (const t of ['pointerdown', 'keydown']) addEventListener(t, () => { touche = true; }, true);
    const affiche = (e) => e.isConnected && e.getClientRects().length > 0 && getComputedStyle(e).visibility === 'visible';
    const cherche = () => { for (let e = document.elementsFromPoint(innerWidth / 2, 4)[0]; e && e !== document.body; e = e.parentElement) { const c = getComputedStyle(e); if (/fixed|sticky/.test(c.position) && e.getBoundingClientRect().width >= innerWidth * 0.9 && +c.opacity > 0.95) return e; } return null; };
    const tour = () => { if (document.body) { const n = touche ? null : cherche(); if (n) el = n; else if (el && !affiche(el)) { window.bande.perdu = el.id || el.className; el = null; } window.bande.etat = el ? 'pleine' : 'floue'; window.bande.element = el ? el.id : ''; } requestAnimationFrame(tour); }; requestAnimationFrame(tour); };
  const encoche = (px) => { if (window !== top) return; document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = `.sonde-encoche { height: ${px}px !important; }`; document.head.appendChild(s); window.dispatchEvent(new Event('resize')); }); };
  const ipad = async (e, px = 24, o = {}) => { const c = await contexte(o); await c.addInitScript(encoche, px); await c.addInitScript(regle); return ouvrir(c, e.url); };
  const etat = (p) => p.evaluate(() => window.bande.etat);
  // ce qui est affiché tout en haut : opaque, sans flou ni élément de la Fiche par-dessus l'iframe
  const dessus = (p) => p.evaluate(() => { const w = document.getElementById('cadre-wb'), r = w.getBoundingClientRect(), autres = new Set(); for (let y = r.top + 1; y < Math.min(r.bottom, 200); y += 7) for (let x = 5; x < innerWidth; x += 25) { const e = document.elementFromPoint(x, y); if (e !== w) autres.add(e.id || e.className); }
    const h = document.elementFromPoint(innerWidth / 2, 2); return { surIframe: [...autres], fondHaut: getComputedStyle(h).backgroundColor, voile: [...document.querySelectorAll('*')].filter((x) => x.getClientRects().length && getComputedStyle(x).webkitBackdropFilter !== undefined && !['none', ''].includes(getComputedStyle(x).webkitBackdropFilter)).length, jusquEnHaut: r.top <= Number(document.documentElement.dataset.margeHaut) }; });
  const note = async (p) => { await pause(500); await p.evaluate(() => { document.getElementById('scene').scrollTop = 400; }); await pause(300); await p.mouse.move(400, 620); await p.mouse.down(); await pause(900); await p.mouse.up(); await p.waitForSelector('body.ecriture-note'); await pause(200); };
  const finNote = async (p) => { await p.click('#note-termine'); await pause(300); await p.evaluate(() => { document.getElementById('scene').scrollTop = 0; }); };
  const version = (d) => /VERSION = '([\d.]+)'/.exec(fs.readFileSync(path.join(d, 'sw.js'), 'utf8'))[1];
  const cacherPuisRevenir = async (p) => { await p.evaluate(async () => { for (const v of ['hidden', 'visible']) { Object.defineProperty(document, 'visibilityState', { value: v, configurable: true }); Object.defineProperty(document, 'hidden', { value: v === 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); await new Promise((k) => setTimeout(k, 150)); } window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); }); await pause(200); };

  const PARTIES = {
    // le défaut, avec la v1.53
    async avant() {
      const e = await monter({ fiche: path.normalize(process.env.ANCIEN_V153), wb: path.normalize(process.env.WB_B) }), p = await ipad(e); await garnir(p, 2); await p.click('#btn-suiv'); const a = await etat(p); await note(p); await finNote(p); const b = await etat(p);
      await p.click('#btn-centrage'); await recu(p); verif('v1.53 : barre pleine, puis une note écrite : bande floue, encore floue dans W&B', [a, b, await etat(p), await p.evaluate(() => window.bande.perdu)], ['pleine', 'floue', 'floue', 'navigation']);
      await p.reload(); await p.waitForSelector('body[data-pret="1"]'); await pause(300); verif('… et de nouveau pleine après redémarrage', await etat(p), 'pleine'); e.fin();
    },
    async bande() {
      const e = await monter({ wb: path.normalize(process.env.WB_B) });
      for (const px of [0, 24]) {
        const p = await ipad(e, px); await garnir(p, 2); const r = {}; r.ouverture = await etat(p);
        // une question affichée dès l'ouverture, avant le premier toucher, puis fermée
        await p.evaluate(() => { document.getElementById('dlg-choix').hidden = false; }); await pause(150); await p.evaluate(() => { document.getElementById('dlg-choix').hidden = true; }); await pause(150); r.question = await etat(p);
        await p.click('#btn-suiv'); await note(p); r.note = await etat(p); if (px) await p.screenshot({ path: cap('note') }); await finNote(p); r.apresNote = await etat(p);
        await cacherPuisRevenir(p); r.veille = await etat(p); for (const v of [{ width: 810, height: 1056 }, IPAD]) { await p.setViewportSize(v); await pause(300); } r.rotation = await etat(p);
        await p.click('#btn-log'); await p.waitForSelector('#visionneuse:not([hidden])'); await pause(300); r.pdf = await etat(p); await p.click('#vis-fermer'); await p.click('#btn-menu'); await p.click('#btn-menu'); await pause(200); r.fin = await etat(p);
        verif(`iPad annonce ${px} : bande toujours pleine`, r, Object.fromEntries(Object.keys(r).map((k) => [k, 'pleine']))); verif('… élément retenu', await p.evaluate(() => window.bande.element), 'fond-haut'); await p.context().close();
      } e.fin();
    },
    // vraie Fiche, vrai W&B : 8 ouvertures et fermetures de suite, saisies, veille, rotation
    async panneau() {
      const e = await monter({ wb: path.normalize(process.env.WB_B) });
      for (const [nom, px, o] of [['ipad', 24, {}], ['telephone', 47, TEL]]) {
        const p = await ipad(e, px, o); await garnir(p, 3); await p.click('#btn-suiv'); if (nom === 'ipad') { await note(p); await finNote(p); } let w; const vus = new Set(), hauts = new Set(); let image = null, memes = true;
        for (let k = 0; k < 8; k++) {
          await p.click('#btn-centrage'); await recu(p); w = await cadre(p); if (!k) { await w.evaluate(() => { window.temoin = 1; }); const oui = w.locator('#sv-oui'); await pause(300); if (await oui.count()) await oui.click(); await pause(5500); }
          if (k === 3) await cacherPuisRevenir(p); if (k === 5 && nom === 'ipad') { await p.setViewportSize({ width: 810, height: 1056 }); await pause(300); await p.setViewportSize(IPAD); await pause(300); }
          await pause(150); vus.add(await etat(p)); hauts.add(JSON.stringify(await dessus(p))); const i = await p.screenshot({ clip: { x: 0, y: 0, width: 300, height: 60 } }); if (!image) image = i; else if (!image.equals(i)) memes = false; if (k === 7) await p.screenshot({ path: cap(`wb-${nom}`) });
          if (k % 2) { await garde(p); await p.evaluate(() => history.back()); } else await w.click('#btn-fiche'); await ferme(p); vus.add(await etat(p));
        }
        verif(`${nom} : 8 ouvertures : bande toujours pleine`, [...vus], ['pleine']); verif(`${nom} : haut du panneau opaque, rien de la Fiche sur l’iframe, aucun flou`, [...hauts].map((x) => JSON.parse(x)), [{ surIframe: [], fondHaut: 'rgb(233, 236, 243)', voile: 0, jusquEnHaut: true }]);
        verif(`${nom} : barre du W&B identique au pixel près à chaque fois`, memes, true); verif(`${nom} : W&B jamais rechargé, une seule demande de sa page`, [await w.evaluate(() => window.temoin), e.demandes.filter((u) => u === '/Centrage-Dash8/index.html').length], [1, 1]); verif(`${nom} : même étape`, await p.textContent('#indication'), '2 / 3'); e.demandes.length = 0; await p.context().close();
      } e.fin();
    },
    // vrais service workers : W&B mis à jour pendant qu'il est masqué ; puis appli tuée par l'iPad panneau ouvert
    async recharge() {
      const e = await monter({ wb: path.normalize(process.env.WB_A) }), c = await contexte({ serviceWorkers: 'allow' }); await c.addInitScript(() => { if (window === top) return; window.dits = []; new MutationObserver(() => { const x = document.querySelector('#toast, .toast'); if (x && window.dits.at(-1) !== x.textContent) window.dits.push(x.textContent); }).observe(document, { subtree: true, childList: true, characterData: true }); });
      const p = await ouvrir(c, e.url), vB = version(process.env.WB_B); await garnir(p, 3);
      const jusqua = async (f, v) => { for (let k = 0; k < 60; k++) { if (await p.evaluate(f) === v) return true; await pause(300); } return false; }, cles = async () => (await caches.keys()).filter((k) => /centrage/.test(k)).join();
      await jusqua(cles, `centrage-dash8-${version(process.env.WB_A)}`); await p.click('#btn-centrage'); await recu(p); let w = await cadre(p); await w.evaluate(() => { window.temoin = 1; }); await pause(300); if (await w.locator('#sv-oui').count()) await w.click('#sv-oui'); await pause(400); await w.click('#btn-fiche'); await ferme(p);
      e.wb = path.normalize(process.env.WB_B); await p.evaluate(async (s) => { await (await navigator.serviceWorker.getRegistration(s)).update(); }, `${e.origine}/Centrage-Dash8/`); const maj = await jusqua(cles, `centrage-dash8-${vB}`);
      await p.click('#btn-centrage'); await recu(p); await pause(400); verif('W&B mis à jour pendant qu’il est masqué : pas rechargé, il propose son bouton', [maj, await w.evaluate(() => window.temoin), await w.locator('#maj-prete').count()], [true, 1, 1]);
      const reprises = async () => { w = await cadre(p); await w.waitForFunction(() => window.__app); await pause(600); return [await w.evaluate(() => window.dits.some((x) => /Modifications non sauvegardées reprises/.test(x))), await w.evaluate(() => document.querySelector('#equipage').value.slice(0, 7))]; };
      const saisir = (v) => w.evaluate((x) => { const i = document.querySelector('#equipage'); i.focus(); i.value = x; for (const n of ['input', 'change']) i.dispatchEvent(new Event(n, { bubbles: true })); i.blur(); }, v);
      await saisir('ABC/DEF'); await pause(400); await Promise.all([p.waitForResponse((r) => r.url().includes('Centrage-Dash8') && r.request().isNavigationRequest()), w.click('#maj-prete')]).catch(() => {}); await pause(800);
      verif('Bouton « Nouvelle version prête » touché après une saisie : message « reprises », saisie gardée', await reprises(), [true, 'ABC/DEF']);
      await (await cadre(p)).evaluate(() => document.getElementById('btn-fiche').click()); await ferme(p); await p.reload(); await p.waitForSelector('body[data-pret="1"]'); await pause(300); await p.click('#btn-centrage'); verif('Appli tuée après « Fiche » (tout enregistré) : aucun message', await reprises(), [false, 'ABC/DEF']);
      await saisir('GHI/JKL'); await pause(400); await p.reload(); await p.waitForSelector('body[data-pret="1"]'); await pause(300); await p.click('#btn-centrage'); verif('Appli tuée par l’iPad, panneau ouvert, après une saisie : message « reprises », saisie gardée', await reprises(), [true, 'GHI/JKL']); e.fin();
    },
    async ecran() {
      const e = await monter({ wb: path.normalize(process.env.WB_B) }), a = await monter({ fiche: path.normalize(process.env.ANCIEN_V153), wb: e.wb });
      for (const [nom, px, o] of [['ipad 0', 0, {}], ['ipad 24', 24, {}], ['telephone', 47, TEL]]) {
        const r = []; for (const x of [e, a]) { const p = await ipad(x, px, o); await garnir(p, 2); await p.evaluate(() => { document.getElementById('version').textContent = 'v'; }); r.push(await p.screenshot()); if (nom === 'telephone' && x === e) { const y = () => p.evaluate(() => Math.round(document.getElementById('page').getBoundingClientRect().top)), t = await y(); await p.mouse.move(200, 560); await p.mouse.down(); await pause(700); await p.mouse.up(); await p.waitForSelector('body.ecriture-note'); await pause(200); verif('Écriture d’une note : la fiche ne bouge pas, boutons cachés', [await y() - t, await p.isVisible('#btn-menu')], [0, false]); } await p.context().close(); }
        verif(`${nom} : écran identique à la v1.53 au pixel près`, r[0].equals(r[1]), true);
      } e.fin(); a.fin();
    },
  };
  for (const n of (process.argv[2] || 'avant,bande,panneau,recharge,ecran').split(',')) { try { await PARTIES[n](); } catch (x) { ko++; console.log(`KO  ${n} :`, x.message.slice(0, 500)); } }
  verif('Aucun appel extérieur (vrai NAS compris)', vraiNas, 0); console.log(ko ? `${ko} KO` : 'TOUT OK'); await nav.close(); process.exit(ko ? 1 : 0);
})();
