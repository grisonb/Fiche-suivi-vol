// Test ciblé et COURT de la v1.65 (F182) : question posée quand des fiches ont été supprimées sur un autre appareil. Faux NAS, tout est INVENTÉ.
// Lancement : outils/nodew.sh tests/v165.test.cjs [ipad,telephone,pc,partiel]
const path = require('node:path');
const { webkit, demarrerServeur, FAUX_NAS, FAUX_SYNC, RACINE } = require('./commun.cjs');
let ko = 0, dehors = 0;
const verif = (nom, o, a) => { const ok = JSON.stringify(o) === JSON.stringify(a); if (!ok) ko++; console.log(`${ok ? 'OK' : 'KO'}  ${nom}${ok ? '' : ` : ${JSON.stringify(o)}\n    attendu ${JSON.stringify(a)}`}`); };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = { ipad: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15', telephone: 'Mozilla/5.0 (Linux; Android 16; Appareil) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36', pc: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36' };
const VUE = { ipad: { viewport: { width: 1080, height: 786 }, hasTouch: true }, telephone: { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true }, pc: { viewport: { width: 1280, height: 800 } } };
const PETIT = 'Une copie de ce qui est supprimé est gardée 7 jours (☰ Réglages).', J0 = Date.now() - 86400000;
const f = (id, fdm, date, dep, arr, maj = J0) => ({ id, fdm, date, dep, arr, etape: '', notes: [], cree: maj, maj, indicatif: '01', altCode: 'RRRR', altDist: '41', altFuel: '205', fl: '250', nm: '327', tempsVol: '1.0', etd: '0800', eta: '0901', conso: '1046', fuelLdg: '978', fuelTO: '2024' });
const M259 = (p, maj) => [['PPPP', 'QQQQ'], ['QQQQ', 'RRRR'], ['RRRR', 'SSSS'], ['SSSS', 'PPPP']].map(([d, a], i) => f(`${p}${i}`, '0259/2030', '04/01/2030', d, a, maj));
const paris = (t) => { const x = new Date(t).toLocaleString('sv-SE', { timeZone: 'Europe/Paris' }); return ` le ${x.slice(8, 10)}/${x.slice(5, 7)} à ${x.slice(11, 13)}h${x.slice(14, 16)}`; };

(async () => {
  const srv = await demarrerServeur(), BASE = `http://127.0.0.1:${srv.address().port}/`, nav = await webkit.launch();
  const envoyer = (modifs) => fetch(`${BASE}faux-nas/fiche-sync.php?action=synchro&v=2`, { method: 'POST', headers: { 'X-Carnet-Cle': FAUX_NAS.cle }, body: JSON.stringify({ depuis: 0, modifs }) });
  const mettre = (l) => envoyer(l.map((x) => ({ id: x.id, maj: x.maj, donnees: x }))), supprimer = (l, t) => envoyer(l.map((x) => ({ id: x.id, maj: t, supprime: true })));
  const jouer = async (sorte, nom, { avant, efface, ensuite = [], attendu, oui = true, reste }) => {
    FAUX_SYNC.remettre(); await mettre(avant);
    const c = await nav.newContext({ ...VUE[sorte], userAgent: UA[sorte], serviceWorkers: 'block' }); await c.route(/^https:/, (r) => { dehors++; r.abort(); });
    if (sorte === 'ipad') await c.addInitScript(() => Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5 }));
    const p = await c.newPage(); p.setDefaultTimeout(9000); p.on('pageerror', (e) => { if (!/ResizeObserver|Load failed|access control/.test(e.message)) { ko++; console.log('KO  erreur JS :', e.message); } });
    await p.goto(BASE); await p.waitForSelector('body[data-pret="1"]'); await p.click('#btn-menu'); await p.click('#btn-reglages'); await p.fill('#reglage-cle', FAUX_NAS.cle); await p.click('#reglages-tester'); await p.waitForFunction(() => !document.getElementById('reglages-connecte').hidden); await p.click('#reglages-fermer');
    const tour = () => p.evaluate(async () => { const s = await import('./js/synchro.js'); await s.attendreTour(); s.synchroniser(); }), nb = () => p.evaluate(async () => (await (await import('./js/stockage.js')).toutesLesFiches()).map((x) => x.id).sort());
    await tour(); await p.waitForFunction(async (n) => (await (await import('./js/stockage.js')).toutesLesFiches()).length === n, avant.length);
    await p.evaluate(async () => (await import('./js/synchro.js')).attendreTour()); // aucun tour en cours : la question bloquerait l'attente
    await mettre(ensuite); for (const [l, t] of efface) await supprimer(l, t || Math.max(...Object.values(FAUX_SYNC.registre().elements).map((x) => x.maj)) + 1); // 0 : date d'une fiche + 1 ms
    await p.evaluate(() => { import('./js/synchro.js').then((x) => x.synchroniser()); }); await p.waitForSelector('#dlg-confirmer:not([hidden])');
    const vu = await p.evaluate(() => { const t = (id) => { const e = document.getElementById(id); return e.hidden ? '' : e.textContent; }, b = document.getElementById('confirmer-oui'), d = document.querySelector('#dlg-confirmer .dialogue'), r = d.getBoundingClientRect();
      return { texte: [t('confirmer-titre'), [...document.querySelectorAll('#confirmer-lignes li')].map((x) => x.textContent), t('confirmer-question'), t('confirmer-texte'), t('confirmer-petit'), b.textContent, t('confirmer-non')], couleurs: [b, document.getElementById('confirmer-non')].map((x) => getComputedStyle(x).backgroundColor), aDroite: b.getBoundingClientRect().right >= document.getElementById('confirmer-non').getBoundingClientRect().right - 1,
        tient: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && d.scrollWidth <= d.clientWidth && d.scrollHeight <= d.clientHeight + 1 && [...d.querySelectorAll('button')].every((x) => x.scrollWidth <= x.clientWidth + 1) }; });
    verif(`${sorte}, ${nom} : texte`, vu.texte, attendu); verif('… suppression en rouge plein à droite, « garder » blanc, rien ne déborde', [/^rgb\((2[0-4]\d|19\d), (\d|[1-4]\d), (\d|[1-4]\d)\)$/.test(vu.couleurs[0]) || vu.couleurs[0], vu.couleurs[1], vu.aDroite, vu.tient], [true, 'rgb(255, 255, 255)', true, true]); await p.screenshot({ path: path.join(RACINE, 'tests', 'sorties', `v165-${sorte}-${nom.replace(/\W+/g, '-')}.png`) });
    await p.click(oui ? '#confirmer-oui' : '#confirmer-non'); await pause(500); await tour(); await pause(500); const nas = Object.entries(FAUX_SYNC.registre().elements).filter(([, x]) => !x.supprime).map(([id]) => id).sort(); verif(`… « ${vu.texte[oui ? 5 : 6]} » : même effet qu’avant [ici, NAS]`, [await nb(), nas], [reste, reste]);
    await c.close();
  };
  const T = Date.now() - 3600000 * 5, le = paris(T), ids = (l) => l.map((x) => x.id).sort(), A = M259('a'), R = M259('r', T + 60000);
  const N = [f('n0', '', '05/01/2030', 'PPPP', 'RRRR'), f('n1', '0260/2030', '06/01/2030', 'QQQQ', 'SSSS'), f('n2', '0260/2030', '06/01/2030', 'SSSS', 'QQQQ')];
  const trois = async (s, ici) => {
    await jouer(s, 'doublon', { avant: A, ensuite: R, efface: [[A, T]], reste: ids(R), attendu: [`Mission FDM 259 du 04/01 (4 étapes) supprimée sur un autre appareil${le}.`, [], `La supprimer aussi sur ${ici} ?`, 'Si tu la gardes, elle revient sur tous tes appareils et tu l’auras en double, car elle a déjà été recréée.', PETIT, 'Supprimer aussi ici', 'La garder (doublon)'] });
    await jouer(s, 'sans doublon', { avant: A, efface: [[A, T]], oui: false, reste: ids(A), attendu: [`Mission FDM 259 du 04/01 (4 étapes) supprimée sur un autre appareil${le}.`, [], `La supprimer aussi sur ${ici} ?`, 'Si tu la gardes, elle revient sur tous tes appareils.', PETIT, 'Supprimer aussi ici', 'La garder'] });
    await jouer(s, 'plusieurs', { avant: [...A, ...N], ensuite: R, efface: [[[...A, ...N], T]], reste: ids(R), attendu: [`2 missions et 1 étape supprimées sur un autre appareil${le} :`, ['Mission FDM 259 du 04/01 (4 étapes)', 'Étape du 05/01 PPPP-RRRR', 'Mission FDM 260 du 06/01 (2 étapes)'], `Les supprimer aussi sur ${ici} ?`, 'Si tu les gardes, elles reviennent sur tous tes appareils. Déjà recréée, donc en double : FDM 259 du 04/01.', PETIT, 'Supprimer aussi ici', 'Les garder (doublon)'] });
  };
  const P = {
    ipad: () => trois('ipad', 'cet iPad'), telephone: () => trois('telephone', 'ce téléphone'),
    async pc() { // dates différentes : sur chaque ligne ; date pas sûre (horloge décalée : fiche + 1 ms) : pas de date
      const T2 = T - 7200000; await jouer('pc', 'deux dates', { avant: [...A, N[1], N[2]], efface: [[A, T], [[N[1], N[2]], T2]], reste: [], attendu: ['2 missions supprimées sur un autre appareil :', [`Mission FDM 259 du 04/01 (4 étapes), supprimée${le}`, `Mission FDM 260 du 06/01 (2 étapes), supprimée${paris(T2)}`], 'Les supprimer aussi sur ce PC ?', 'Si tu les gardes, elles reviennent sur tous tes appareils.', PETIT, 'Supprimer aussi ici', 'Les garder'] });
      await jouer('pc', 'date inconnue', { avant: A, efface: [[A, 0]], reste: [], attendu: ['Mission FDM 259 du 04/01 (4 étapes) supprimée sur un autre appareil.', [], 'La supprimer aussi sur ce PC ?', 'Si tu la gardes, elle revient sur tous tes appareils.', PETIT, 'Supprimer aussi ici', 'La garder'] });
    },
    // 2 étapes supprimées sur 4 : pas annoncé comme un doublon
    partiel: () => jouer('ipad', 'partiel', { avant: A, efface: [[A.slice(0, 2), T]], reste: ids(A.slice(2)), attendu: [`Mission FDM 259 du 04/01 (2 étapes sur 4) supprimée sur un autre appareil${le}.`, [], 'La supprimer aussi sur cet iPad ?', 'Si tu la gardes, elle revient sur tous tes appareils.', PETIT, 'Supprimer aussi ici', 'La garder'] }),
  };
  for (const x of (process.argv[2] || 'ipad,telephone,pc,partiel').split(',')) { try { await P[x](); } catch (er) { ko++; console.log(`KO  ${x} : ${String(er.message).split('\n')[0]}`); } }
  verif('Aucun appel au vrai NAS', dehors, 0);
  await nav.close(); console.log(ko ? `${ko} KO` : 'TOUT OK'); process.exit(ko ? 1 : 0);
})();
