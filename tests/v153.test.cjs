// Test ciblé et COURT de la v1.53 : F155 (Weight & Balance dans la Fiche), F156 (boutons), F157 (barre pleine). Valeurs INVENTÉES.
// Un seul serveur local sert la Fiche et Weight & Balance comme sur le site ; l'adresse du site y est remplacée par la sienne :
// rien ne part sur Internet. ANCIEN_V152 = dossier de la v1.52 ; WB_A = Weight & Balance 1.44 ; WB_B = version intégrée (chemins : WSLENV …/p).
// Lancement : outils/nodew.sh tests/v153.test.cjs [messages,lent,horsligne,ecran,pdf,vrai]
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const { webkit, demarrerServeur, rendrePdf, RACINE } = require('./commun.cjs');
const { fauxLog } = require('./faux-log.cjs');
let ko = 0, vraiNas = 0;
const verif = (nom, o, a) => { const ok = JSON.stringify(o) === JSON.stringify(a); if (!ok) ko++; console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(o)}${ok ? '' : '  (attendu ' + JSON.stringify(a) + ')'}`); };
const SORTIES = path.join(RACINE, 'tests', 'sorties'), cap = (n) => path.join(SORTIES, `v153-${n}.png`);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const L = { format: 'fr', fl: 250, nm: 327, ete: '1h01m', etape: 1046, deg: 370, min: 1975, total: 2024, att: 878, alts: [{ code: 'RRRR', dist: 41, used: 205 }] };
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', png: 'image/png', jpg: 'image/jpeg', webmanifest: 'application/manifest+json', pdf: 'application/pdf', ttf: 'font/ttf', txt: 'text/plain' };
const SITE = 'https://grisonb.github.io', IPAD = { width: 1080, height: 786 }, TEL = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
// Fausse page Weight & Balance : mode 'ok' | 'muet' | 'sans-ferme-ok' | 'v2'
const fausse = (mode) => `<!doctype html><meta charset=utf-8><body style="margin:0;background:#cfe3cf;font:20px sans-serif"><button id=f>&lt; Fiche</button> FAUX W&B<script>
window.recus=[];const M='${mode}',dire=(type,p={},v=1)=>parent.postMessage({app:'wb',v,type,...p},location.origin);window.dire=dire;
addEventListener('message',e=>{const m=e.data;recus.push(m);if(M==='muet')return;if(M==='v2'){dire('nouveau',{},2);return}
if(m.type==='ouvrir')dire('pret',{version:'9.9'});if(m.type==='etapes')dire('recu',{fdm:m.fdm,nb:m.fiches.length});if(m.type==='demande-fermeture'&&M==='ok')dire('ferme-ok')});
document.getElementById('f').onclick=()=>dire('fermer');if(M==='ok'||M==='sans-ferme-ok')dire('pret',{version:'9.9'});</script>`;

(async () => {
  fs.mkdirSync(SORTIES, { recursive: true });
  const nav = await webkit.launch();
  const monter = async (etat = {}) => {
    const e = { mode: 'ok', wb: null, coupe: false, demandes: [], ...etat };
    const s = http.createServer((q, r) => {
      if (e.coupe) { q.socket.destroy(); return; }
      let u = decodeURIComponent(q.url.split('?')[0]); if (u.endsWith('/')) u += 'index.html'; e.demandes.push(u);
      const wb = u.startsWith('/Centrage-Dash8/'), ext = u.split('.').pop(), rac = wb ? e.wb : RACINE;
      const tete = { 'content-type': TYPES[ext] || 'application/octet-stream', 'cache-control': 'max-age=600' };
      if (wb && !e.wb) { r.writeHead(u.endsWith('.html') ? 200 : 404, tete); r.end(u.endsWith('.html') ? fausse(e.mode) : ''); return; }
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
  const recu = (p) => p.waitForFunction(() => document.getElementById('panneau-wb').dataset.recu);
  const cache = (p) => p.locator('#panneau-wb').isHidden(), voile = (p) => p.evaluate(() => (document.getElementById('wb-voile').hidden ? '' : document.getElementById('wb-voile-texte').textContent));
  const garde = (p) => p.waitForSelector('html[data-retour-garde="1"]', { state: 'attached' }); // touche retour prise par la Fiche (30 ms)
  const ferme = (p) => p.waitForSelector('#panneau-wb', { state: 'hidden' });

  const PARTIES = {
    async messages() {
      const e = await monter(), p = await ouvrir(await contexte(), e.url); await garnir(p);
      verif('Au démarrage : aucune iframe, page W&B jamais demandée', [await p.locator('iframe').count(), e.demandes.filter((u) => u.startsWith('/Centrage')).length], [0, 0]);
      await etape(p, 2); await p.click('#btn-centrage'); await recu(p); const w = await cadre(p), r = await w.evaluate(() => window.recus), m = r.filter((x) => x.type === 'etapes');
      verif('pret → etapes, une seule fois, bon format', [m.length, Object.keys(m[0]), m[0].app, m[0].v, m[0].fdm], [1, ['app', 'v', 'type', 'fdm', 'ouvrirId', 'fiches'], 'fiche', 1, '012/2030']);
      const base = await p.evaluate(async () => (await (await import('./js/stockage.js')).toutesLesFiches()).filter((f) => f.fdm === '012/2030'));
      verif('Bonnes fiches dans l’ordre, étape affichée demandée', [m[0].fiches.map((f) => f.dep + f.arr), m[0].fiches.findIndex((f) => f.id === m[0].ouvrirId)], [['PPPPQQQQ', 'QQQQRRRR', 'RRRRSSSS'], 1]);
      verif('Fiches identiques à celles de la synchro', m[0].fiches.flatMap((f) => { const b = base.find((x) => x.id === f.id); return [...new Set([...Object.keys(f), ...Object.keys(b)])].filter((k) => JSON.stringify(f[k]) !== JSON.stringify(b[k])); }), []);
      const attendus = ['id', 'fdm', 'date', 'dep', 'arr', 'etape', 'fuelTOAffiche', 'etapeFuelAffiche', 'fuelLdgAffiche', 'conso', 'pax', 'paxBase', 'fret', 'maj', 'config', 'psc', 'refuelling']; console.log('     champs absents tant que rien n’est saisi :', attendus.filter((k) => !(k in m[0].fiches[0])).join(', ') || 'aucun');
      verif('recu noté, voile retiré', [await p.getAttribute('#panneau-wb', 'data-recu'), await voile(p)], ['012/2030 : 3', '']);
      // messages à ignorer
      await p.evaluate(() => { const c = document.getElementById('cadre-wb').contentWindow, d = { app: 'wb', v: 1, type: 'fermer' }; window.dispatchEvent(new MessageEvent('message', { origin: 'https://autre.example', source: c, data: d })); window.postMessage(d, location.origin); });
      await w.evaluate(() => { for (const x of [null, 'fermer', {}, { app: 'fiche', v: 1, type: 'fermer' }, { app: 'wb', type: 'fermer' }, { app: 'wb', v: 1, type: 'inconnu' }, { app: 'wb', v: 1, type: 'ferme-ok' }]) parent.postMessage(x, location.origin); }); await pause(300);
      verif('Autre origine, autre fenêtre, forme inconnue : ignorés', await cache(p), false);
      await w.evaluate(() => window.dire('erreur', { message: 'Essai <b>fictif</b>' })); await p.waitForSelector('#wb-erreur:not([hidden])'); verif('erreur : texte montré tel quel', await p.textContent('#wb-erreur'), 'Essai <b>fictif</b>');
      await w.click('#f'); await ferme(p); verif('« < Fiche » : panneau masqué, iframe gardée, même étape', [await p.locator('iframe').count(), await p.textContent('#indication')], [1, '2 / 5']);
      await etape(p, 3); await p.click('#btn-centrage'); await recu(p); const r2 = await w.evaluate(() => window.recus.map((x) => x.type)); verif('Deuxième toucher : même page, ouvrir puis etapes', r2.slice(-2), ['ouvrir', 'etapes']);
      await garde(p); const t = Date.now(); await p.evaluate(() => history.back()); await ferme(p); verif('Fermeture par la Fiche : demande-fermeture → ferme-ok, sans attendre 3 s', [(await w.evaluate(() => window.recus.at(-1))).type, Date.now() - t < 2000, await p.textContent('#indication')], ['demande-fermeture', true, '3 / 5']);
      await etape(p, 5); await p.click('#btn-centrage'); await pause(200); verif('Sans FDM : pas ouvert, message', [await cache(p), (await p.textContent('#bulle-message')).includes('Pas de FDM pour cette étape')], [true, true]);
      e.mode = 'sans-ferme-ok'; const q = await ouvrir(p.context(), e.url); await etape(q, 1); await q.click('#btn-centrage'); await recu(q); await garde(q); const t2 = Date.now(); await q.evaluate(() => history.back()); await ferme(q); const d = Date.now() - t2; verif(`Sans réponse : fermé quand même après 3 s (${d} ms)`, d > 2700 && d < 4200, true);
      e.mode = 'v2'; const z = await ouvrir(p.context(), e.url); await etape(z, 1); await z.click('#btn-centrage'); await z.waitForFunction(() => /Mettez/.test(document.getElementById('wb-voile-texte').textContent)); const wz = await cadre(z), nb = await wz.evaluate(() => window.recus.length); await pause(300);
      verif('v:2 : message de mise à jour, rien d’autre envoyé', [await voile(z), nb, await wz.evaluate(() => window.recus.length)], ['Mettez à jour la Fiche', 1, 1]); await z.click('#wb-voile-fermer'); await ferme(z); verif('… Fermer : retour à la Fiche', await z.locator('iframe').count(), 0); e.fin();
    },
    async lent() {
      const e = await monter({ mode: 'muet' }), p = await ouvrir(await contexte(), e.url); await garnir(p, 1); await p.click('#btn-centrage'); const t = Date.now(); await pause(8500); verif('Avant 10 s : ouverture en cours', await voile(p), 'Ouverture de Weight & Balance…');
      await p.waitForFunction(() => /répond/.test(document.getElementById('wb-voile-texte').textContent)); const d = Date.now() - t; verif(`Pas de « pret » : message à 10 s (${d} ms)`, [await voile(p), d > 9500 && d < 11500], ['Weight & Balance ne répond pas (mettre à jour W&B avec du réseau)', true]);
      await p.screenshot({ path: cap('ne-repond-pas') }); await p.click('#wb-voile-fermer'); await ferme(p); verif('Fermer : retour', await p.textContent('#indication'), '1 / 1'); e.fin();
    },
    // vrais service workers ; W&B 1.44 préparé par la Fiche, puis mis à jour en version intégrée, puis sans réseau
    async horsligne() {
      const e = await monter({ wb: path.normalize(process.env.WB_A) }), c = await contexte({ serviceWorkers: 'allow' }); let p = await ouvrir(c, e.url);
      const etat = async (q) => { await q.click('#btn-menu'); await pause(300); const t = await q.textContent('#etat-centrage'); await q.click('#btn-menu'); return t; };
      const contenu = (q) => q.evaluate(async () => { const o = {}; for (const k of (await caches.keys()).sort()) o[k] = (await (await caches.open(k)).keys()).length; return o; });
      const liste = (d) => [...fs.readFileSync(path.join(d, 'sw.js'), 'utf8').match(/const FICHIERS = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].length, V = /VERSION = '([\d.]+)'/.exec(fs.readFileSync(path.join(RACINE, 'sw.js'), 'utf8'))[1], nF = `fiche-suivi-vol-v${V}`, vB = /VERSION = '([\d.]+)'/.exec(fs.readFileSync(path.join(process.env.WB_B, 'sw.js'), 'utf8'))[1];
      verif('Repère avant préparation', await etat(p), 'Centrage : pas prêt, ouvrir une fois avec du réseau'); await garnir(p, 3);
      const jusqua = async (q, f, v) => { for (let k = 0; k < 60; k++) { if (await q.evaluate(f) === v) return; await pause(300); } }, attend = (q, v) => jusqua(q, async () => (await import('./js/wb.js')).versionHorsLigne(), v);
      await attend(p, '1.44'); verif('Préparé tout seul, sans ouvrir W&B', [await etat(p), await contenu(p), await p.locator('iframe').count()], ['Centrage : prêt hors ligne (v1.44)', { 'centrage-dash8-1.44': liste(process.env.WB_A), [nF]: liste(RACINE) }, 0]);
      await p.close(); e.wb = path.normalize(process.env.WB_B); p = await ouvrir(c, e.url); await attend(p, vB); await jusqua(p, async () => (await caches.keys()).length, 2); verif(`W&B mis à jour en ${vB} depuis la Fiche : cache de la Fiche intact`, await contenu(p), { [`centrage-dash8-${vB}`]: liste(process.env.WB_B), [nF]: liste(RACINE) });
      // fichiers de W&B disparus : réinstallés
      await p.evaluate((k) => caches.delete(k), `centrage-dash8-${vB}`); await p.close(); p = await ouvrir(c, e.url); await attend(p, vB); verif('Fichiers de W&B effacés : repris tout seuls', (await contenu(p))[`centrage-dash8-${vB}`], liste(process.env.WB_B)); await p.close();
      e.coupe = true; p = await ouvrir(c, e.url); verif('SANS RÉSEAU : la Fiche s’ouvre', [await p.textContent('#indication'), await etat(p)], ['1 / 3', `Centrage : prêt hors ligne (v${vB})`]);
      await p.click('#btn-centrage'); await recu(p); verif('SANS RÉSEAU : W&B intégré s’ouvre et reçoit les étapes', await p.getAttribute('#panneau-wb', 'data-recu'), '012/2030 : 3'); await pause(500); await p.screenshot({ path: cap('sans-reseau') });
      await (await cadre(p)).evaluate(() => document.getElementById('btn-fiche').click()); await ferme(p); verif('… et retour à la Fiche', await p.textContent('#indication'), '1 / 3'); e.fin();
    },
    // la version intégrée de Weight & Balance
    async vrai() {
      const e = await monter({ wb: path.normalize(process.env.WB_B) });
      for (const [nom, o] of [['ipad', {}], ['telephone', TEL]]) {
        const c = await contexte(o); await c.addInitScript(() => { if (window === top) { Object.defineProperty(navigator, 'standalone', { get: () => true }); document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '.sonde-encoche { height: 24px !important; }'; document.head.appendChild(s); window.dispatchEvent(new Event('resize')); }); } });
        const p = await ouvrir(c, e.url); await garnir(p, 3); await etape(p, 2); await p.click('#btn-centrage'); await recu(p); const w = await cadre(p); await pause(600); await p.screenshot({ path: cap(`wb-${nom}-1`) });
        const oui = w.locator('#sv-oui'); if (await oui.count()) { await oui.click(); await pause(600); } await p.screenshot({ path: cap(`wb-${nom}-2`) });
        verif(`${nom} : vrai W&B : étape 2 ouverte, page dans le panneau`, await w.evaluate(() => { const x = window.__app.etat(); return [x.trajet, x.fdm, document.documentElement.scrollWidth <= innerWidth]; }), ['QQQQ-RRRR', '012/2030', true]);
        await w.click('#btn-fiche'); await ferme(p); verif(`${nom} : « < Fiche » : même étape`, await p.textContent('#indication'), '2 / 3');
        await p.click('#btn-centrage'); await recu(p); await garde(p); await p.evaluate(() => history.back()); await ferme(p); verif(`${nom} : réouverture puis touche retour`, await p.textContent('#indication'), '2 / 3'); await c.close();
      } e.fin();
    },
    async ecran() {
      const e = await monter(), vieux = await demarrerServeur(path.normalize(process.env.ANCIEN_V152)), uV = `http://127.0.0.1:${vieux.address().port}/`;
      const simuler = (c, enc) => c.addInitScript((x) => { Object.defineProperty(navigator, 'standalone', { get: () => true }); document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = `.sonde-encoche { height: ${x}px !important; }`; document.head.appendChild(s); window.dispatchEvent(new Event('resize')); }); }, enc);
      // cas le plus serré : voyant de synchro et flèche Annuler visibles
      const mesure = (p) => p.evaluate(() => { const vus = [...document.querySelectorAll('#navigation > *')].filter((x) => x.offsetParent && x.id !== 'message'), b = (i) => document.getElementById(i).getBoundingClientRect(), n = b('navigation'), cs = getComputedStyle(document.getElementById('navigation'));
        const chev = vus.some((x, i) => vus.slice(i + 1).some((y) => { const r = x.getBoundingClientRect(), s = y.getBoundingClientRect(); return r.left < s.right - 0.5 && s.left < r.right - 0.5 && r.top < s.bottom - 0.5 && s.top < r.bottom - 0.5; }));
        return { bas: Math.round(n.bottom), haut: Math.round(n.top), boutons: Math.round(b('btn-prec').top), fiche: Math.round(b('page').width), dehors: vus.filter((x) => x.getBoundingClientRect().right > innerWidth + 0.5).map((x) => x.id), chev, coupe: vus.filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.id), fond: cs.backgroundColor, position: cs.position }; });
      for (const [nom, o, enc] of [['ipad', {}, 24], ['ipad-0', {}, 0], ['ipad-portrait', { viewport: { width: 810, height: 1056 } }, 24], ['telephone', TEL, 47], ['telephone-360', { ...TEL, viewport: { width: 360, height: 700 } }, 0]]) {
        const cN = await contexte(o), cV = await contexte(o); await simuler(cN, enc); await simuler(cV, enc); const [N, V] = await Promise.all([ouvrir(cN, e.url), ouvrir(cV, uV)]); await garnir(N, 3); await garnir(V, 3);
        await N.screenshot({ path: cap(nom) });
        const n = await mesure(N), v = await mesure(V); verif(`${nom} : barre pleine, collée en haut`, [n.haut, n.fond, n.position], [0, 'rgb(233, 236, 243)', 'sticky']); verif(`${nom} : même hauteur de barre, boutons et fiche à la même place`, [n.bas, n.boutons, n.fiche], [v.bas, v.boutons, v.fiche]);
        verif(`${nom} : rien hors de l’écran, ni superposé, ni coupé`, [n.dehors, n.chev, n.coupe], [[], false, []]);
        for (const p of [N, V]) await p.evaluate(() => { const x = document.getElementById('voyant-synchro'); x.hidden = false; x.classList.add('ok'); document.getElementById('btn-annuler-fiche').hidden = false; });
        const n2 = await mesure(N), v2 = await mesure(V); verif(`${nom} : avec voyant et Annuler, rien de coupé, même hauteur`, [n2.dehors, n2.chev, n2.coupe, n2.bas], [[], false, [], v2.bas]); if (v2.dehors.length) console.log('     (v1.52 débordait déjà :', v2.dehors.join(', '), ')'); if (process.argv[3]) console.log(await N.evaluate(() => [...document.querySelectorAll('#navigation > *')].filter((x) => x.offsetParent).map((x) => { const r = x.getBoundingClientRect(); return `${x.id || x.className} ${Math.round(r.left)}+${Math.round(r.width)}`; }).join(' | '))); await N.screenshot({ path: cap(`${nom}-serre`) });
        if (nom === 'ipad') {
          const st = await N.evaluate(() => { const g = (i) => document.getElementById(i), c = getComputedStyle(g('btn-centrage')); return [c.color, c.backgroundColor, +c.fontWeight >= 700, g('btn-centrage').offsetHeight === g('btn-menu').offsetHeight, g('btn-centrage').getBoundingClientRect().left > g('btn-supprimer').getBoundingClientRect().right, g('btn-wb').textContent]; });
          verif('Bouton W&B : jaune gras sur bleu, même hauteur, à droite de la corbeille ; « W&B PDF »', st, ['rgb(242, 201, 76)', 'rgb(11, 42, 138)', true, true, true, 'W&B PDF']);
          await N.click('#btn-menu'); await pause(300); await N.screenshot({ path: cap('menu') }); await N.click('#btn-menu');
          for (let k = 0; k < 3; k++) await N.click('#btn-suiv'); await pause(200); const rc = await mesure(N); verif('Récapitulatif : barre entière', [rc.dehors, rc.chev, rc.coupe], [[], false, []]);
        }
        if (nom === 'telephone') { // la marge change de place pendant l'écriture d'une note : la fiche ne doit pas bouger
          const haut = () => N.evaluate(() => Math.round(document.getElementById('page').getBoundingClientRect().top)), avant = await haut(); await N.mouse.move(200, 560); await N.mouse.down(); await pause(750); await N.mouse.up(); await pause(300); await N.waitForSelector('body.ecriture-note'); await pause(200); const pendant = await haut(); await N.click('#note-termine'); await pause(300);
          verif('Écriture d’une note : la fiche ne bouge pas', [pendant - avant, (await haut()) - avant], [0, 0]);
        }
        if (nom === 'ipad-0') { await N.emulateMedia({ colorScheme: 'dark' }); await pause(500); await N.screenshot({ path: cap('sombre') }); }
        await cN.close(); await cV.close();
      } e.fin();
    },
    async pdf() {
      const e = await monter(), vieux = await demarrerServeur(path.normalize(process.env.ANCIEN_V152)), pages = [];
      for (const [nom, url] of [['v153', e.url], ['v152', `http://127.0.0.1:${vieux.address().port}/`]]) {
        const p = await ouvrir(await contexte(), url); await garnir(p, 2); await p.click('#btn-menu'); await p.click('#btn-pdf'); await p.waitForSelector('#dlg-pdf:not([hidden])'); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#pdf-telecharger')]); const f = path.join(SORTIES, `v153-pdf-${nom}.pdf`); await dl.saveAs(f);
        const o = fs.readFileSync(f); await rendrePdf(nav, `http://127.0.0.1:${vieux.address().port}/`, o, cap(`pdf-${nom}`), 1, 3); pages.push([o.length, fs.readFileSync(cap(`pdf-${nom}`))]);
      }
      verif('PDF identique à la v1.52 (mêmes pixels ; taille à l’heure de création près)', [Math.abs(pages[0][0] - pages[1][0]) < 8, pages[0][1].equals(pages[1][1])], [true, true]); e.fin();
    },
  };
  for (const n of (process.argv[2] || 'messages,lent,horsligne,ecran,pdf,vrai').split(',')) { try { await PARTIES[n](); } catch (x) { ko++; console.log(`KO  ${n} :`, x.message.slice(0, 500)); } }
  verif('Aucun appel extérieur (vrai NAS compris)', vraiNas, 0); console.log(ko ? `${ko} KO` : 'TOUT OK'); await nav.close(); process.exit(ko ? 1 : 0);
})();
