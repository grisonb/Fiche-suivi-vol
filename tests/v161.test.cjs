// Test ciblé et COURT de la v1.61 (F179) : adresse et clé Drive partagées entre les appareils par la synchro. Deux ou trois appareils, faux NAS,
// fausse réponse du script Drive : ni vrai NAS, ni vrai Google. Tout est INVENTÉ. ANCIEN_V160 = dossier de la v1.60 (WSLENV=ANCIEN_V160/p).
// Lancement : outils/nodew.sh tests/v161.test.cjs [partage,journee,concurrence,ancien,auto,tardif,isole]   (VRAI_SYNC : voir CLAUDE.md)
const fs = require('node:fs'), path = require('node:path');
const { webkit, demarrerServeur, FAUX_NAS, FAUX_SYNC, RACINE } = require('./commun.cjs');
const { fauxLog } = require('./faux-log.cjs');
let ko = 0, dehors = 0;
const COURANTE = `v${/'([\d.]+)'/.exec(fs.readFileSync(path.join(RACINE, 'js/version.js'), 'utf8'))[1]}`;
const verif = (nom, o, a) => { const ok = JSON.stringify(o) === JSON.stringify(a); if (!ok) ko++; console.log(`${ok ? 'OK' : 'KO'}  ${nom}${ok ? '' : ` : ${JSON.stringify(o)}  (attendu ${JSON.stringify(a)})`}`); };
const pause = (ms) => new Promise((r) => setTimeout(r, ms)), cap = (n) => path.join(RACINE, 'tests', 'sorties', `v161-${n}.png`);
const URL1 = 'https://script.google.com/macros/s/SCRIPT-FICTIF-DE-TEST-1/exec', URL2 = URL1.replace('-1/', '-2/'), CLE1 = 'cle-drive-de-test-fictive-1', CLE2 = 'cle-drive-de-test-fictive-2';
const NOM = { [`${URL1} ${CLE1}`]: 1, [`${URL2} ${CLE2}`]: 2 }, ID = 'reglage-drive';

(async () => {
  const srv = await demarrerServeur(), BASE = `http://127.0.0.1:${srv.address().port}/`, nav = await webkit.launch();
  const ouvrir = async (p) => { await p.goto(BASE); await p.waitForSelector('body[data-pret="1"]'); };
  const appareil = async ({ ancien = false, avant = null } = {}) => {
    const c = await nav.newContext({ viewport: { width: 1080, height: 786 }, serviceWorkers: 'block' }), d = { ancien, drive: [] };
    await c.route(/^https:/, (r) => {
      if (!r.request().url().startsWith('https://script.google.com/macros/s/SCRIPT-FICTIF-DE-TEST-')) { dehors++; return r.abort(); }
      const b = JSON.parse(r.request().postData()); d.drive.push(NOM[`${r.request().url()} ${b.cle}`] || 0);
      return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify({ ok: true, missions: [{ id: 'mission-fictive', nom: '01-04 ESSAI', pdf: 0 }] }) });
    });
    await c.route(`${BASE}**`, (r) => { const u = new URL(r.request().url()).pathname, f = path.join(process.env.ANCIEN_V160 || '', u === '/' ? 'index.html' : u); return d.ancien && !u.startsWith('/faux-nas') && fs.existsSync(f) ? r.fulfill({ path: f, contentType: /js$/.test(f) ? 'text/javascript' : /css$/.test(f) ? 'text/css' : /html$/.test(f) ? 'text/html' : undefined }) : r.continue(); });
    if (avant) await c.addInitScript((v) => { if (!localStorage.getItem('fsv-drive') && !sessionStorage.getItem('pose')) { localStorage.setItem('fsv-drive', v); sessionStorage.setItem('pose', '1'); } }, JSON.stringify(avant));
    const p = await c.newPage(); p.setDefaultTimeout(9000); p.d = d; p.on('pageerror', (e) => { if (!/Load failed|access control|sw\.js/.test(e.message)) { ko++; console.log('KO  erreur JS :', e.message); } }); p.on('console', (m) => { if (m.text().includes('fictive-')) { ko++; console.log('KO  clé dans la console'); } }); await ouvrir(p); return p;
  };
  const reglages = async (p) => { if (await p.isHidden('#dlg-reglages')) { await p.click('#btn-menu'); await p.click('#btn-reglages'); } }, fermer = (p) => p.click('#reglages-fermer');
  const nas = async (p) => { await reglages(p); await p.fill('#reglage-cle', FAUX_NAS.cle); await p.click('#reglages-tester'); await p.waitForFunction(() => !document.getElementById('reglages-connecte').hidden); await fermer(p); await tour(p); };
  const taper = async (p, u, k) => { await reglages(p); await p.fill('#reglage-drive-url', u); await p.fill('#reglage-drive-cle', k); await p.click('#reglages-enregistrer'); await tour(p); };
  const effacer = async (p) => { await reglages(p); await p.click('#drive-effacer'); const t = await p.textContent('#confirmer-texte'); await p.click('#confirmer-oui'); await fermer(p); await tour(p); return t; };
  // un tour de synchro complet, tout de suite
  const tour = async (p) => { for (let i = 0; i < 2; i++) await p.evaluate(async () => { const s = await import('./js/synchro.js'); await s.attendreTour(); await s.synchroniser(); }); await pause(60); };
  const a = async (p) => NOM[await p.evaluate(() => { const r = JSON.parse(localStorage.getItem('fsv-drive') || '{}'); return `${r.url} ${r.cle}`; })] || 0;
  // copie du NAS : lue comme un appareil (marche aussi avec le vrai PHP)
  const surNas = async () => { const r = await fetch(`${BASE}faux-nas/fiche-sync.php?action=synchro&v=2`, { method: 'POST', headers: { 'X-Carnet-Cle': FAUX_NAS.cle }, body: JSON.stringify({ depuis: 0, modifs: [] }) }); return (await r.json()).elements.find((x) => x.id === ID) || null; };
  const fiches = (p) => p.evaluate(async () => (await (await import('./js/stockage.js')).toutesLesFiches()).length), missions = async (p) => { await p.click('#btn-menu'); await p.click('#menu-importer'); await p.waitForSelector('.drive-mission'); const n = p.d.drive.at(-1); await p.click('#import-fermer'); return n; };

  const P = {
    async partage() {
      const A = await appareil(), B = await appareil(); await nas(A); await nas(B); await taper(A, URL1, CLE1);
      await reglages(B); await tour(B); verif('Tapés sur A : reçus sur B, Réglages ouverts mis à jour', [await a(B), await B.isVisible('#drive-connecte'), await B.isHidden('#reglage-drive-cle')], [1, true, true]); await B.locator('.reglages-drive').scrollIntoViewIfNeeded(); await B.screenshot({ path: cap('recu') }); await fermer(B);
      verif('B : « Import. mission » marche sans rien taper, avec la bonne clé', await missions(B), 1);
      verif('Jamais à l’écran ni dans la base des fiches', await B.evaluate(async (l) => { const t = document.documentElement.outerHTML + JSON.stringify(await (await import('./js/stockage.js')).toutesLesFiches()); return l.some((x) => t.includes(x)); }, [URL1, CLE1]), false);
      const x = await surNas(); verif('Sur le NAS : un seul élément', [Object.keys(x.donnees).sort(), x.supprime], [['arr', 'cle', 'date', 'dep', 'id', 'rang', 'saisiLe', 'type', 'url'], false]);
      const t = await effacer(B); await tour(A); verif('Effacés sur B : effacés sur A et sur le NAS (marque sans adresse ni clé)', [t, await a(A), await a(B), (await surNas()).donnees.efface, 'cle' in (await surNas()).donnees, 'url' in (await surNas()).donnees], ['Elles seront effacées sur tous tes appareils.', 0, 0, true, false, false]);
      const C = await appareil(); await nas(C); verif('Nouvel appareil ensuite : rien', await a(C), 0);
      await taper(C, URL2, CLE2); await tour(A); await tour(B); verif('Retapés sur C : reçus sur A et B', [await a(A), await a(B)], [2, 2]);
    },
    async journee() {
      const A = await appareil(), B = await appareil(); await nas(A); await taper(A, URL1, CLE1); await nas(B); verif('Appareil neuf connecté au NAS : reçus au premier tour', await a(B), 1);
      await A.setInputFiles('#choix-fichiers', await fauxLog('l.pdf', { format: 'fr', fl: 250, nm: 327, ete: '1h01m', etape: 1046, deg: 370, min: 1975, total: 2024, att: 878, alts: [{ code: 'RRRR', dist: 41, used: 205 }], dep: 'PPPP', arr: 'QQQQ', etd: '0800', etaZ: '0901' })); await A.waitForFunction(() => document.getElementById('indication').textContent.endsWith('/ 1')); await pause(300); await tour(A); await tour(B);
      const arch = await A.evaluate(async () => { const s = await import('./js/stockage.js'), r = await import('./js/archives.js'), l = await s.toutesLesFiches(), x = await r.archiver(l, l.filter((y) => !y.type)); return (await r.fichierExport(x.id)).texte; }); verif('Archive et mission exportée : ni adresse ni clé', [arch.includes(CLE1), arch.includes(URL1), arch.includes(ID)], [false, false, false]);
      await A.click('#btn-menu'); await A.click('#btn-nouvelle'); await A.click('#dlg-choix [data-v="non"]'); await A.click('#confirmer-oui'); await pause(300); await tour(A); await tour(B); await tour(A);
      const x = await surNas(); verif('Nouvelle journée : fiches effacées, réglages gardés partout, sans question', [await fiches(A), await fiches(B), await a(A), await a(B), x.supprime, await B.isHidden('#dlg-confirmer')], [0, 0, 1, 1, false, true]);
      const r0 = (await surNas()).rev; for (let i = 0; i < 3; i++) { await tour(A); await tour(B); } verif('Ensuite plus aucun aller-retour', (await surNas()).rev - r0, 0);
      const D = await appareil(); await nas(D); verif('Nouvel appareil après la Nouvelle journée : reçus', await a(D), 1);
    },
    async concurrence() {
      const A = await appareil(), B = await appareil(); await nas(A); await nas(B);
      await A.context().setOffline(true); await reglages(A); await A.fill('#reglage-drive-url', URL1); await A.fill('#reglage-drive-cle', CLE1); await A.click('#reglages-enregistrer'); await pause(50); await taper(B, URL2, CLE2);
      await A.context().setOffline(false); await tour(A); await tour(B); verif('Tapés sur les deux (A hors ligne, plus ancien) : le dernier gagne partout', [await a(A), await a(B)], [2, 2]);
      // Nouvelle journée, puis un appareil en retard remet une vieille saisie sur le NAS : la plus récente revient
      await A.context().setOffline(true); await pause(20); await effacer(B); await taper(B, URL1, CLE1); const e = await surNas();
      await fetch(`${BASE}faux-nas/fiche-sync.php?action=synchro&v=2`, { method: 'POST', headers: { 'X-Carnet-Cle': FAUX_NAS.cle }, body: JSON.stringify({ depuis: 0, modifs: [{ id: ID, maj: e.maj + 5, donnees: { ...e.donnees, saisiLe: 5, url: URL2, cle: CLE2 } }] }) });
      await tour(B); await A.context().setOffline(false); await tour(A); verif('Vieille saisie remise sur le NAS : la plus récente revient', [NOM[`${(await surNas()).donnees.url} ${(await surNas()).donnees.cle}`], await a(A), await a(B)], [1, 1, 1]);
      await fetch(`${BASE}faux-nas/fiche-sync.php?action=synchro&v=2`, { method: 'POST', headers: { 'X-Carnet-Cle': FAUX_NAS.cle }, body: JSON.stringify({ depuis: 0, modifs: [{ id: ID, maj: Date.now() + 60000, donnees: { id: ID, type: 'gendec', saisiLe: Date.now() + 60000, url: 'https://exemple.invalid/exec', cle: CLE2 } }] }) });
      await tour(A); verif('Adresse qui n’est pas un script Google : jamais prise, la nôtre est remise', [await a(A), NOM[`${(await surNas()).donnees.url} ${(await surNas()).donnees.cle}`]], [1, 1]);
    },
    async ancien() {
      if (!process.env.ANCIEN_V160) { console.log('--  ANCIEN_V160 non donné'); return; }
      const A = await appareil({ ancien: true, avant: { url: URL1, cle: CLE1 } }), B = await appareil({ ancien: true }); verif('Deux appareils en v1.60', [await A.textContent('#version'), await B.textContent('#version')], ['v1.60', 'v1.60']); await nas(A); await nas(B);
      A.d.ancien = false; await ouvrir(A); await tour(A); await tour(B); verif('A passe en v1.61 : réglages tapés en v1.60 partagés sans rien retaper', [await a(A), !!(await surNas())], [1, true]);
      await tour(B); verif('B encore en v1.60 : aucune étape ni document en plus', [await B.textContent('#indication'), await B.evaluate(() => [...document.querySelectorAll('#btn-gendec, #btn-divers')].every((x) => x.disabled))], ['Aucune fiche', true]);
      B.d.ancien = false; await ouvrir(B); await tour(B); verif('B passe en v1.61 : réglages repris, base nettoyée', [await B.textContent('#version'), await a(B), await fiches(B), await missions(B)], [COURANTE, 1, 0, 1]);
    },
    async auto() { // réglages tapés en v1.60, puis mise à jour : envoyés tout seuls (aucun geste, aucun tour demandé par le test)
      if (!process.env.ANCIEN_V160) { console.log('--  ANCIEN_V160 non donné'); return; }
      const seul = async () => { for (let i = 0; i < 40; i++) { const x = await surNas(); if (x && !x.supprime && NOM[`${x.donnees.url} ${x.donnees.cle}`] === 1) return true; await pause(250); } return false; };
      const envoi = (modifs, journee) => fetch(`${BASE}faux-nas/fiche-sync.php?action=synchro&v=2`, { method: 'POST', headers: { 'X-Carnet-Cle': FAUX_NAS.cle }, body: JSON.stringify({ depuis: 0, modifs, journee }) });
      const A = await appareil({ ancien: true, avant: { url: URL1, cle: CLE1 } }); await nas(A); await envoi([], Date.now()); await tour(A);
      A.d.ancien = false; await ouvrir(A); verif('Déjà connecté au NAS (Nouvelle journée déjà faite) : envoyés à l’ouverture de la v1.61, sans rien toucher', await seul(), true);
      const B = await appareil(); await nas(B); verif('… et un autre appareil les reçoit', [await a(B), await missions(B)], [1, 1]);
      // autre appareil, réglages différents tapés en v1.60 : ceux déjà partagés gagnent
      const C = await appareil({ ancien: true, avant: { url: URL2, cle: CLE2 } }); await nas(C); C.d.ancien = false; await ouvrir(C); await tour(C); await tour(A); verif('Autres réglages de v1.60 ailleurs : ceux déjà partagés gagnent partout', [await a(C), await a(A)], [1, 1]);
    },
    async tardif() { // tapés en v1.60, NAS connecté seulement ensuite
      const A = await appareil({ avant: { url: URL1, cle: CLE1 } }); await reglages(A); await A.fill('#reglage-cle', FAUX_NAS.cle); await A.click('#reglages-tester'); await A.waitForFunction(() => !document.getElementById('reglages-connecte').hidden); await fermer(A);
      let ok = false; for (let i = 0; i < 40 && !ok; i++) { ok = !!(await surNas()); await pause(250); } verif('NAS connecté après coup : envoyés tout seuls', ok, true);
    },
    async isole() {
      const A = await appareil(); await nas(A); await taper(A, URL1, CLE1); const B = await appareil(); await taper(B, URL2, CLE2); verif('Sans NAS : utilisables sur l’appareil, rien n’est envoyé', [await missions(B), await a(A)], [2, 1]);
      verif('Sans NAS : « Effacer » ne parle pas des autres appareils', await effacer(B), ''); await nas(B); await tour(A); verif('Effacés avant la première connexion : rien d’effacé ailleurs, B reçoit', [await a(A), await a(B)], [1, 1]);
      await reglages(B); await B.click('#reglages-deconnexion'); await B.click('#confirmer-oui'); await pause(300); await tour(A); verif('Déconnexion du NAS sur B : A inchangé', await a(A), 1);
    },
  };
  for (const x of (process.argv[2] || 'partage,journee,concurrence,ancien,auto,tardif,isole').split(',')) { FAUX_SYNC.remettre(); try { await P[x](); } catch (er) { ko++; console.log(`KO  ${x} : ${String(er.message).split('\n')[0]}`); } for (const c of nav.contexts()) await c.close(); }
  verif('Aucun appel au vrai NAS ni au vrai Google', dehors, 0);
  await nav.close(); console.log(ko ? `${ko} KO` : 'TOUT OK'); process.exit(ko ? 1 : 0);
})();
