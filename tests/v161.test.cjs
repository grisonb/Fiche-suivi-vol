// Test ciblé et COURT de la v1.61 (F179) : adresse et clé Drive partagées entre les appareils par la synchro. Deux ou trois appareils, faux NAS,
// fausse réponse du script Drive : ni vrai NAS, ni vrai Google. Tout est INVENTÉ. ANCIEN_V160, ANCIEN_V162 = dossiers de ces versions (WSLENV=ANCIEN_V160/p:ANCIEN_V162/p).
// v1.63 (F180) : chiffrés sur le NAS ; le test les relit avec son propre déchiffrement (Node).
// Lancement : outils/nodew.sh tests/v161.test.cjs [partage,journee,concurrence,ancien,auto,tardif,isole,motdepasse,migration]   (VRAI_SYNC : voir CLAUDE.md)
const fs = require('node:fs'), path = require('node:path');
const { webkit, chromium, demarrerServeur, FAUX_NAS, FAUX_SYNC, RACINE } = require('./commun.cjs');
const { fauxLog } = require('./faux-log.cjs');
let ko = 0, dehors = 0;
const COURANTE = `v${/'([\d.]+)'/.exec(fs.readFileSync(path.join(RACINE, 'js/version.js'), 'utf8'))[1]}`;
const verif = (nom, o, a) => { const ok = JSON.stringify(o) === JSON.stringify(a); if (!ok) ko++; console.log(`${ok ? 'OK' : 'KO'}  ${nom}${ok ? '' : ` : ${JSON.stringify(o)}  (attendu ${JSON.stringify(a)})`}`); };
const pause = (ms) => new Promise((r) => setTimeout(r, ms)), cap = (n) => path.join(RACINE, 'tests', 'sorties', `v161-${n}.png`);
const URL1 = 'https://script.google.com/macros/s/SCRIPT-FICTIF-DE-TEST-1/exec', URL2 = URL1.replace('-1/', '-2/'), CLE1 = 'cle-drive-de-test-fictive-1', CLE2 = 'cle-drive-de-test-fictive-2';
const NOM = { [`${URL1} ${CLE1}`]: 1, [`${URL2} ${CLE2}`]: 2 }, ID = 'reglage-drive';

(async () => {
  const srv = await demarrerServeur(), BASE = `http://127.0.0.1:${srv.address().port}/`, nav = await webkit.launch(); let chrome = null;
  const ouvrir = async (p) => { await p.goto(BASE); await p.waitForSelector('body[data-pret="1"]'); };
  const appareil = async ({ ancien = false, avant = null, pc = false } = {}) => {
    if (pc && !chrome) chrome = await chromium.launch();
    const c = await (pc ? chrome : nav).newContext({ viewport: { width: 1080, height: 786 }, serviceWorkers: 'block' }), d = { ancien, drive: [] };
    await c.route(/^https:/, (r) => {
      if (!r.request().url().startsWith('https://script.google.com/macros/s/SCRIPT-FICTIF-DE-TEST-')) { dehors++; return r.abort(); }
      const b = JSON.parse(r.request().postData()); d.drive.push(NOM[`${r.request().url()} ${b.cle}`] || 0);
      return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify({ ok: true, missions: [{ id: 'mission-fictive', nom: '01-04 ESSAI', pdf: 0 }] }) });
    });
    await c.route(`${BASE}**`, (r) => { const u = new URL(r.request().url()).pathname, f = path.join(process.env[d.ancien === true ? 'ANCIEN_V160' : d.ancien] || '', u === '/' ? 'index.html' : u); return d.ancien && !u.startsWith('/faux-nas') && fs.existsSync(f) ? r.fulfill({ path: f, contentType: /js$/.test(f) ? 'text/javascript' : /css$/.test(f) ? 'text/css' : /html$/.test(f) ? 'text/html' : undefined }) : r.continue(); });
    if (avant) await c.addInitScript((v) => { if (!localStorage.getItem('fsv-drive') && !sessionStorage.getItem('pose')) { localStorage.setItem('fsv-drive', v); sessionStorage.setItem('pose', '1'); } }, JSON.stringify(avant));
    const p = await c.newPage(); p.setDefaultTimeout(9000); p.d = d; p.on('pageerror', (e) => { if (!/Load failed|access control|sw\.js/.test(e.message)) { ko++; console.log('KO  erreur JS :', e.message); } }); p.on('console', (m) => { if (m.text().includes('fictive-')) { ko++; console.log('KO  clé dans la console'); } }); await ouvrir(p); return p;
  };
  const reglages = async (p) => { if (await p.isHidden('#dlg-reglages')) { await p.click('#btn-menu'); await p.click('#btn-reglages'); } }, fermer = (p) => p.click('#reglages-fermer');
  const nas = async (p, mdp = FAUX_NAS.cle) => { await reglages(p); await p.fill('#reglage-cle', mdp); await p.click('#reglages-tester'); await p.waitForFunction(() => !document.getElementById('reglages-connecte').hidden); await fermer(p); await tour(p); };
  const taper = async (p, u, k) => { await reglages(p); if (await p.isVisible('#drive-retaper')) await p.click('#drive-retaper'); await p.fill('#reglage-drive-url', u); await p.fill('#reglage-drive-cle', k); await p.click('#reglages-enregistrer'); await tour(p); };
  const effacer = async (p) => { await reglages(p); await p.click('#drive-effacer'); const t = await p.textContent('#confirmer-texte'); await p.click('#confirmer-oui'); await fermer(p); await tour(p); return t; };
  // un tour de synchro complet, tout de suite
  const tour = async (p) => { for (let i = 0; i < 2; i++) await p.evaluate(async () => { const s = await import('./js/synchro.js'); await s.attendreTour(); await s.synchroniser(); }); await pause(60); };
  const a = async (p) => NOM[await p.evaluate(() => { const r = JSON.parse(localStorage.getItem('fsv-drive') || '{}'); return `${r.url} ${r.cle}`; })] || 0;
  // copie du NAS : lue comme un appareil (marche aussi avec le vrai PHP)
  const surNas = async () => { const r = await fetch(`${BASE}faux-nas/fiche-sync.php?action=synchro&v=2`, { method: 'POST', headers: { 'X-Carnet-Cle': FAUX_NAS.cle }, body: JSON.stringify({ depuis: 0, modifs: [] }) }); return (await r.json()).elements.find((x) => x.id === ID) || null; };
  const { subtle } = require('node:crypto').webcrypto, enOctets = (t) => Buffer.from(t, 'base64');
  const lireBloc = async (x, mdp = FAUX_NAS.cle) => { // → 1, 2 (réglages fictifs), 0 (rien ou illisible)
    const b = x && x.donnees && x.donnees.bloc; if (!b || b.it < 200000) return 0;
    const base = await subtle.importKey('raw', Buffer.from(mdp), 'PBKDF2', false, ['deriveKey']), k = await subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: enOctets(b.sel), iterations: b.it }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    try { const o = JSON.parse(Buffer.from(await subtle.decrypt({ name: 'AES-GCM', iv: enOctets(b.iv), additionalData: Buffer.from(`${ID}|${x.donnees.saisiLe}`) }, k, enOctets(b.c))).toString()); return NOM[`${o.url} ${o.cle}`] || 0; } catch (_) { return 0; }
  };
  const enClair = (x) => ['script.google.com', URL1, URL2, CLE1, CLE2].some((t) => JSON.stringify(x).includes(t));
  const diag = (p) => p.evaluate(() => { document.getElementById('btn-menu').click(); const t = document.getElementById('etat-drive').textContent; document.getElementById('btn-menu').click(); return t; });
  const fiches = (p) => p.evaluate(async () => (await (await import('./js/stockage.js')).toutesLesFiches()).length), missions = async (p) => { await p.click('#btn-menu'); await p.click('#menu-importer'); await p.waitForSelector('.drive-mission'); const n = p.d.drive.at(-1); await p.click('#import-fermer'); return n; };

  const P = {
    async partage() {
      const A = await appareil(), B = await appareil(); await nas(A); await nas(B); await taper(A, URL1, CLE1);
      await reglages(B); await tour(B); verif('Tapés sur A : reçus sur B, Réglages ouverts mis à jour', [await a(B), await B.isVisible('#drive-connecte'), await B.isHidden('#reglage-drive-cle')], [1, true, true]); await B.locator('.reglages-drive').scrollIntoViewIfNeeded(); await B.screenshot({ path: cap('recu') }); await fermer(B);
      verif('B : « Import. mission » marche sans rien taper, avec la bonne clé', await missions(B), 1);
      verif('Jamais à l’écran ni dans la base des fiches', await B.evaluate(async (l) => { const t = document.documentElement.outerHTML + JSON.stringify(await (await import('./js/stockage.js')).toutesLesFiches()); return l.some((x) => t.includes(x)); }, [URL1, CLE1]), false);
      const x = await surNas(); verif('Sur le NAS : un seul élément, chiffré', [Object.keys(x.donnees).sort(), Object.keys(x.donnees.bloc).sort(), enClair(x), await lireBloc(x), await lireBloc(x, 'autre-mot-de-passe')], [['arr', 'bloc', 'date', 'dep', 'efface', 'id', 'rang', 'saisiLe', 'type'], ['c', 'it', 'iv', 'sel', 'v'], false, 1, 0]);
      const t = await effacer(B); await tour(A); verif('Effacés sur B : effacés sur A et sur le NAS (marque sans adresse ni clé)', [t, await a(A), await a(B), (await surNas()).donnees.efface, 'bloc' in (await surNas()).donnees, enClair(await surNas())], ['Elles seront effacées sur tous tes appareils.', 0, 0, true, false, false]);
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
      await fetch(`${BASE}faux-nas/fiche-sync.php?action=synchro&v=2`, { method: 'POST', headers: { 'X-Carnet-Cle': FAUX_NAS.cle }, body: JSON.stringify({ depuis: 0, modifs: [{ id: ID, maj: e.maj + 5, donnees: { id: ID, type: 'gendec', saisiLe: 5, url: URL2, cle: CLE2 } }] }) });
      await tour(B); await A.context().setOffline(false); await tour(A); verif('Vieille saisie remise sur le NAS : la plus récente revient', [await lireBloc(await surNas()), await a(A), await a(B)], [1, 1, 1]);
      await fetch(`${BASE}faux-nas/fiche-sync.php?action=synchro&v=2`, { method: 'POST', headers: { 'X-Carnet-Cle': FAUX_NAS.cle }, body: JSON.stringify({ depuis: 0, modifs: [{ id: ID, maj: Date.now() + 60000, donnees: { id: ID, type: 'gendec', saisiLe: Date.now() + 60000, url: 'https://exemple.invalid/exec', cle: CLE2 } }] }) });
      await tour(A); verif('Adresse qui n’est pas un script Google : jamais prise, la nôtre est remise', [await a(A), await lireBloc(await surNas())], [1, 1]);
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
      const seul = async () => { for (let i = 0; i < 40; i++) { const x = await surNas(); if (await lireBloc(x) === 1) return true; await pause(250); } return false; };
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
    async motdepasse() { // le NAS (faux) change de mot de passe ; B arrive avec le nouveau
      const vieux = FAUX_NAS.cle, neuf = 'autre-mot-de-passe-fictif', etat = (p) => p.evaluate(() => [!document.getElementById('drive-connecte').hidden, !document.getElementById('drive-a-retaper').hidden && document.getElementById('drive-a-retaper').textContent, !document.getElementById('drive-deconnecte').hidden]);
      try {
        const A = await appareil(); await nas(A); await taper(A, URL1, CLE1); FAUX_NAS.cle = neuf; const B = await appareil(); await nas(B); await reglages(B); verif('Autre mot de passe NAS sur B : dit (v1.66), champs cachés', [await a(B), await etat(B), await B.isVisible('#drive-mot-de-passe')], [0, [false, false, false], true]); await B.locator('.reglages-drive').scrollIntoViewIfNeeded(); await B.screenshot({ path: cap('retaper') }); await fermer(B);
        await B.click('#btn-menu'); await B.click('#menu-importer'); verif('Import. mission : même message, aucun appel', [/^Cet appareil est connecté au NAS avec un autre mot de passe/.test(await B.textContent('#drive-etat')), B.d.drive.length], [true, 0]); await B.click('#import-fermer');
        const r0 = (await surNas()).rev; await tour(B); verif('B n’écrit rien par-dessus', [(await surNas()).rev - r0, await lireBloc(await surNas(), vieux)], [0, 1]);
        // A reçoit le nouveau mot de passe : son réglage repart chiffré avec, et B le lit sans rien retaper
        await A.evaluate(async () => { const c = await import('./js/carnet.js'); c.oublierReglages(); }); await nas(A); await tour(B); verif('A passe au nouveau mot de passe : B retrouve tout seul', [await a(A), await a(B), await lireBloc(await surNas(), neuf), await lireBloc(await surNas(), vieux)], [1, 1, 1, 0]);
        FAUX_SYNC.remettre(); const C = await appareil(), D = await appareil(); FAUX_NAS.cle = vieux; await nas(C); await taper(C, URL1, CLE1); FAUX_NAS.cle = neuf; await nas(D); await taper(D, URL2, CLE2); verif('Nouvelle saisie : chiffrée avec le mot de passe actuel', [await a(D), await lireBloc(await surNas(), neuf), await D.isHidden('#drive-a-retaper')], [2, 2, true]);
      } finally { FAUX_NAS.cle = vieux; }
    },
    async migration() { // v1.62 en clair → v1.63
      if (!process.env.ANCIEN_V162) { console.log('--  ANCIEN_V162 non donné'); return; }
      const A = await appareil({ ancien: 'ANCIEN_V162' }), B = await appareil({ ancien: 'ANCIEN_V162' }), C = await appareil({ ancien: 'ANCIEN_V162' }); for (const p of [A, B, C]) await nas(p); await taper(A, URL1, CLE1); await tour(B); await tour(C); verif('v1.62 : en clair sur le NAS', [await A.textContent('#version'), enClair(await surNas()), await a(B)], ['v1.62', true, 1]);
      A.d.ancien = false; await ouvrir(A); let x; for (let i = 0; i < 40; i++) { x = await surNas(); if (!enClair(x)) break; await pause(200); } verif('A en v1.63, sans rien toucher : chiffré sur le NAS', [enClair(x), await lireBloc(x), await a(A)], [false, 1, 1]);
      await tour(B); await tour(B); await B.click('#btn-menu'); await B.click('#menu-importer'); await pause(200); verif('B encore en v1.62 : « Drive non configuré », rien d’écrit par-dessus', [/^Drive non configuré/.test(await B.textContent('#drive-etat')), (await surNas()).rev === x.rev, await fiches(B)], [true, true, 0]); await B.click('#import-fermer');
      await B.click('#btn-menu'); await B.click('#btn-nouvelle'); if (await B.isVisible('#dlg-choix')) await B.click('#dlg-choix [data-v="non"]'); if (await B.isVisible('#confirmer-oui')) await B.click('#confirmer-oui'); await pause(200); await tour(B); await tour(A); await tour(B); verif('Nouvelle journée faite en v1.62 : toujours chiffré, rien de perdu', [await a(A), await lireBloc(await surNas())], [1, 1]);
      B.d.ancien = false; await ouvrir(B); await tour(B); verif('B passe en v1.63 : retrouve tout, Import. mission marche', [await a(B), await missions(B)], [1, 1]);
      C.d.ancien = false; await ouvrir(C); await tour(C); const r0 = (await surNas()).rev; for (let i = 0; i < 2; i++) for (const p of [A, B, C]) await tour(p); verif('Les trois en v1.63 : plus aucun aller-retour, jamais en clair', [await a(C), (await surNas()).rev - r0, enClair(FAUX_SYNC.registre())], [1, 0, false]);
      // saisie faite en v1.62 par un appareil en retard : prise, puis chiffrée
      const D = await appareil({ ancien: 'ANCIEN_V162' }); await nas(D); await taper(D, URL2, CLE2); await tour(A); await tour(D); verif('Saisie plus récente faite en v1.62 : prise et aussitôt chiffrée', [await a(A), enClair(await surNas()), await lireBloc(await surNas())], [2, false, 2]);
    },
    // v1.64 (F181) : deux appareils bloqués en v1.63, mis à jour sans rien toucher (B d'abord), puis panne passagère du calcul
    async reprise() {
      if (!process.env.ANCIEN_V163) { console.log('--  ANCIEN_V163 non donné'); return; }
      for (const [quoi, mdpA, mdpB, attendu, fin = 1] of [['deux mots de passe', FAUX_NAS.cle, 'cle-de-depot-fictive', 0, 0], ['espace en trop sur B', FAUX_NAS.cle, `${FAUX_NAS.cle} `, 1], ['espace en trop sur A', `${FAUX_NAS.cle} `, FAUX_NAS.cle, 0]]) {
        FAUX_SYNC.remettre(); FAUX_NAS.cle2 = 'cle-de-depot-fictive'; const v = { ancien: 'ANCIEN_V163' };
        const A = await appareil({ pc: true, ...v }), B = await appareil(v); await nas(A, mdpA); await nas(B, mdpB); await taper(A, URL1, CLE1); await tour(B); const bloque = await B.evaluate(() => !!JSON.parse(localStorage.getItem('fsv-drive')).bloc);
        B.d.ancien = false; await ouvrir(B); await tour(B); const seul = await a(B), l = await diag(B); if (!attendu) { await B.click('#btn-menu'); await B.screenshot({ path: cap('diag') }); await B.click('#btn-menu'); }
        A.d.ancien = false; await ouvrir(A); await tour(A); await tour(B); verif(`${quoi} : bloqué en v1.63, B seul en v1.64, puis A aussi`, [bloque, seul, await a(B), await a(A)], [true, attendu, fin, 1]); console.log('      avant :', l, '| après :', await diag(B)); await A.context().close(); await B.context().close();
      }
      FAUX_SYNC.remettre(); FAUX_NAS.cle2 = ''; const A = await appareil(), B = await appareil(); await nas(A); await taper(A, URL1, CLE1); await B.evaluate(() => { SubtleCrypto.prototype.vrai = SubtleCrypto.prototype.decrypt; SubtleCrypto.prototype.decrypt = async () => { throw new TypeError('panne'); }; }); await nas(B); const l = await diag(B); await ouvrir(B); await tour(B); verif('Panne passagère du calcul : relu à l’ouverture suivante', [/erreur de calcul \(TypeError\)/.test(l), await a(B)], [true, 1]);
    },
    async fausse() { // quelqu'un écrit dans le fichier du NAS, sans aucun mot de passe : fausse demande avec sa clé publique → aucune réponse
      const A = await appareil(); await nas(A); await taper(A, URL1, CLE1); const x = await surNas(), k = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']), p = Buffer.from(await subtle.exportKey('raw', k.publicKey)).toString('base64');
      await fetch(`${BASE}faux-nas/fiche-sync.php?action=synchro&v=2`, { method: 'POST', headers: { 'X-Carnet-Cle': FAUX_NAS.cle }, body: JSON.stringify({ depuis: 0, modifs: [{ id: ID, maj: x.maj + 1, donnees: { ...x.donnees, demandes: { '0123456789abcdef': { p, le: Date.now() } } } }] }) });
      await tour(A); await ouvrir(A); await tour(A); await effacer(A); await taper(A, URL2, CLE2); const y = await surNas(); verif('Fausse demande déposée dans le fichier : ignorée, aucune réponse, disparaît à la saisie suivante', [(await a(A)), 'env' in y.donnees, 'demandes' in y.donnees, enClair(y), await lireBloc(y)], [2, false, false, false, 2]); verif('Rien d’autre que le bloc du mot de passe', Object.keys(y.donnees).sort(), Object.keys(x.donnees).sort());
    },
    // v1.64 (F181) : séquence réelle : A (PC, Chromium) et B (iPad, WebKit) déjà réglés ; sur A : Effacer, puis nouvelle clé. VERSION_TEST = ancien dossier
    async reel() {
      for (const [quoi, mdpA, mdpB, deux = false] of [['même mot de passe', FAUX_NAS.cle, FAUX_NAS.cle], ['espace en trop sur B', FAUX_NAS.cle, `${FAUX_NAS.cle} `], ['espace en trop sur A', ` ${FAUX_NAS.cle}`, FAUX_NAS.cle], ['deux mots de passe acceptés par le NAS', FAUX_NAS.cle, 'cle-de-depot-fictive', true]].filter((_, i) => !process.env.CAS || +process.env.CAS === i)) { // CAS : un seul (vrai PHP : pas remis à zéro entre deux)
        FAUX_SYNC.remettre(); FAUX_NAS.cle2 = 'cle-de-depot-fictive'; const v = process.env.VERSION_TEST ? { ancien: 'VERSION_TEST' } : {};
        const A = await appareil({ pc: true, ...v }), B = await appareil(v); await nas(A, mdpA); await taper(A, URL1, CLE1); await nas(B, mdpB); await tour(A); await tour(B); const avant = await a(B); await effacer(A); await tour(B); await taper(A, URL2, CLE2); await tour(B); await tour(A); await tour(B);
        verif(`${quoi} : point vert sur B, nouvelle clé ${deux ? 'illisible' : 'reçue'}`, [await B.evaluate(() => document.getElementById('voyant-synchro').dataset.etat), avant, await a(B)], ['ok', deux ? 0 : 1, deux ? 0 : 2]);
        if (deux && !process.env.VERSION_TEST) { console.log('     ', await diag(B)); await reglages(B); await B.click('#reglages-deconnexion'); await B.click('#confirmer-oui'); await pause(200); await nas(B, mdpA); verif('… même mot de passe NAS que A mis sur B : clé lue, sans la retaper', await a(B), 2); }
        if (!process.env.VERSION_TEST) { const r0 = (await surNas()).rev; for (let i = 0; i < 2; i++) for (const p of [A, B]) await tour(p); const l = await diag(B), n = JSON.stringify(await surNas()); verif('… jamais en clair, aucun aller-retour, Import. mission', [enClair(n), (await surNas()).rev - r0, await missions(B)], [false, 0, 2]); console.log('     ', l, '|', (await diag(A)).slice(0, 110)); }
        await A.context().close(); await B.context().close();
      }
      FAUX_NAS.cle2 = '';
    },
    async isole() {
      const A = await appareil(); await nas(A); await taper(A, URL1, CLE1); const B = await appareil(); await taper(B, URL2, CLE2); verif('Sans NAS : utilisables sur l’appareil, rien n’est envoyé', [await missions(B), await a(A)], [2, 1]);
      verif('Sans NAS : « Effacer » ne parle pas des autres appareils', await effacer(B), ''); await nas(B); await tour(A); verif('Effacés avant la première connexion : rien d’effacé ailleurs, B reçoit', [await a(A), await a(B)], [1, 1]);
      await reglages(B); await B.click('#reglages-deconnexion'); await B.click('#confirmer-oui'); await pause(300); await tour(A); verif('Déconnexion du NAS sur B : A inchangé', await a(A), 1);
    },
  };
  for (const x of (process.argv[2] || 'partage,journee,concurrence,ancien,auto,tardif,isole,motdepasse,migration,reel,reprise,fausse').split(',')) { FAUX_SYNC.remettre(); try { await P[x](); } catch (er) { ko++; console.log(`KO  ${x} : ${String(er.message).split('\n')[0]}`); } for (const c of nav.contexts()) await c.close(); }
  verif('Aucun appel au vrai NAS ni au vrai Google', dehors, 0);
  if (chrome) await chrome.close(); await nav.close(); console.log(ko ? `${ko} KO` : 'TOUT OK'); process.exit(ko ? 1 : 0);
})();
