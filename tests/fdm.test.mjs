// Lecteur de fiches de mission (F37, F40) sur de FAUSSES FDM (tests/fausse-fdm.cjs) : 1, 5 et 7 étapes, pages de
// manifestes, étape sans « MILAN », observation sur deux lignes, « Indicatif : » d'en-tête, PDF qui n'est pas une FDM.
// Lancement : node tests/fdm.test.mjs
import { createRequire } from 'node:module';
import * as PDFLib from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { lireElementsPdf } from '../js/analyse.js';
import { typePdf, lireFdm, idFdm, valeursFdm, conflitsFdm, appliquerFdm, equipageLu } from '../js/fdm.js';
import { normaliser, valeurPourSaisie, numeroFdm } from '../js/fiche.js';

const { fabriquerFdm } = createRequire(import.meta.url)('./fausse-fdm.cjs');
let ko = 0;
const verif = (nom, obtenu, attendu) => {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (!ok) ko++;
  console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`);
};
const lire = async (octets) => lireElementsPdf(pdfjs, new Uint8Array(octets));
const etape = (dep, arr, pil, obs = '', depart = '07:00', arrivee = '08:00') => ({ dep, arr, pil, obs, depart, arrivee });

// 1 étape
let els = await lire(await fabriquerFdm(PDFLib, { numero: '00911/2030', date: '04/03/2030', etapes: [etape('SSSS', 'PPPP', 'KLM', 'MILAN 9Q')] }));
verif('Reconnue comme FDM', typePdf(els), 'fdm');
let lu = lireFdm(els);
verif('1 étape : numéro, date, étape, copilote, indicatif', [lu.numero, lu.fdm, lu.date, lu.indicatif, lu.etapes], ['00911/2030', '911/2030', '04/03/2030', '', [{ n: 1, dep: 'SSSS', arr: 'PPPP', pil: 'KLM', equipage: 'QQQ/KLM/RRR/SSS', indicatif: '9Q' }]]);
verif('Identifiant de la journée', idFdm(lu.date), 'fdm-20300304');

// 5 étapes : une étape sans MILAN reprend le précédent ; manifestes ignorés
els = await lire(await fabriquerFdm(PDFLib, { numero: '00912/2030', date: '05/03/2030', etapes: [
  etape('PPPP', 'QQQQ', 'ABE', 'MILAN 4K'), etape('QQQQ', 'RRRR', 'ABE', 'AUTORISATION FICTIVE XX-123'),
  etape('RRRR', 'PPPP', 'XYZ', ['TEXTE FICTIF', 'MILAN 2B suite']), etape('PPPP', 'QQQQ', 'XYZ'), etape('QQQQ', 'TTTT', 'ABE', 'MILAN 6C'),
] }));
lu = lireFdm(els);
verif('5 étapes : départ, arrivée, copilote, indicatif (MILAN repris, observation sur 2 lignes)', lu.etapes.map((e) => `${e.n}:${e.dep}-${e.arr}:${e.pil}:${e.indicatif}`),
  ['1:PPPP-QQQQ:ABE:4K', '2:QQQQ-RRRR:ABE:4K', '3:RRRR-PPPP:XYZ:2B', '4:PPPP-QQQQ:XYZ:2B', '5:QQQQ-TTTT:ABE:6C']);

// 7 étapes + « Indicatif : » d'en-tête rempli (prioritaire)
const sept = Array.from({ length: 7 }, (_, i) => etape(`A${'BCDEFGH'[i]}AA`, `A${'CDEFGHI'[i]}AA`, 'MNO', i === 0 ? 'MILAN 1A' : ''));
els = await lire(await fabriquerFdm(PDFLib, { numero: '01234/2030', date: '06/03/2030', indicatif: 'MILAN 5H', etapes: sept }));
lu = lireFdm(els);
verif('7 étapes lues, numéro à 4 chiffres gardé tel quel, indicatif d’en-tête', [lu.etapes.length, lu.fdm, lu.indicatif, lu.etapes[6].dep], [7, '1234/2030', '5H', 'AHAA']);

// Valeurs pour les fiches du jour : départ ET arrivée ; deux lignes identiques → dans l'ordre ; en-tête prioritaire
const fiches = [
  { id: 'a', date: '05/03/2030', dep: 'PPPP', arr: 'QQQQ', etd: '0700' },
  { id: 'b', date: '05/03/2030', dep: 'QQQQ', arr: 'RRRR', etd: '0900' },
  { id: 'c', date: '05/03/2030', dep: 'PPPP', arr: 'QQQQ', etd: '1500' },
  { id: 'd', date: '05/03/2030', dep: 'ZZZZ', arr: 'YYYY', etd: '1700' },
];
const fdm5 = lireFdm(await lire(await fabriquerFdm(PDFLib, { numero: '00912/2030', date: '05/03/2030', etapes: [
  etape('PPPP', 'QQQQ', 'ABE', 'MILAN 4K'), etape('QQQQ', 'RRRR', 'ABE'), etape('RRRR', 'PPPP', 'XYZ', 'MILAN 2B'), etape('PPPP', 'QQQQ', 'XYZ'),
] })));
const v = valeursFdm(fdm5, fiches);
verif('Étapes par départ + arrivée (deux PPPP-QQQQ : 1 puis 4), sans ligne : rien', v.map((x) => `${x.fiche.id}:${x.etape}:${x.copi}:${x.indicatif}`), ['a:1:ABE:4K', 'b:2:ABE:4K', 'c:4:XYZ:2B', 'd:::']);
// Valeurs tapées à la main : conflit détecté, gardées si demandé
fiches[0].indicatif = '8X'; fiches[0].indicatifSource = 'main';
fiches[1].carnet = { copi: 'DEF', copiManuel: true };
fiches[2].fdm = '034/2030'; fiches[2].fdmManuel = true;
verif('Conflits : indicatif, copilote et FDM tapés à la main', conflitsFdm(v).map((c) => `${c.fiche.id}:${c.cle}:${c.avant}>${c.apres}`), ['a:indicatif:8X>4K', 'b:copi:DEF>ABE', 'c:fdm:034/2030>912/2030']);
appliquerFdm(v, { garderMain: true, initCarnet: (f) => (f.carnet = f.carnet || { copi: '' }) });
verif('Garder mes saisies : valeurs tapées gardées, le reste posé', [fiches[0].indicatif, fiches[1].carnet.copi, fiches[2].fdm, fiches[0].fdm, fiches[1].etape, fiches[0].carnet.copi], ['8X', 'DEF', '034/2030', '912/2030', '2', 'ABE']);
appliquerFdm(v, { initCarnet: (f) => f.carnet });
verif('Remplacer : valeurs de la FDM partout', [fiches[0].indicatif, fiches[0].indicatifSource, fiches[1].carnet.copi, fiches[2].fdm, fiches[2].fdmManuel], ['4K', 'fdm', 'ABE', '912/2030', false]);

// v1.43 : équipage complet CDB/PIL/PNC/PNC
const eq = async (o) => lireFdm(await lire(await fabriquerFdm(PDFLib, { numero: '00915/2030', date: '07/03/2030', ...o })));
const eqEtape = (dep, arr, equipage) => ({ ...etape(dep, arr, ''), equipage });
const equipages = (x) => x.etapes.map((e) => e.equipage);
verif('Équipage, 1 étape', equipages(await eq({ etapes: [eqEtape('PPPP', 'QQQQ', ['ABC', 'DEF', 'GHI', 'JKL'])] })), ['ABC/DEF/GHI/JKL']);
const varie = await eq({ etapes: [eqEtape('PPPP', 'QQQQ', ['ABC', 'DEF', 'GHI', 'JKL']), eqEtape('QQQQ', 'RRRR', ['ABC', 'DEF', '', 'JKL']),
  eqEtape('RRRR', 'SSSS', ['ABC', 'DEF', 'GHI', '']), eqEtape('SSSS', 'PPPP', ['MNO', 'ABC', 'JKL', 'GHI']), eqEtape('PPPP', 'RRRR', ['ABC', '', '', '']), eqEtape('RRRR', 'QQQQ', [])] });
verif('Équipage : change entre les étapes, cases vides sautées, rien trouvé = vide', equipages(varie), ['ABC/DEF/GHI/JKL', 'ABC/DEF/JKL', 'ABC/DEF/GHI', 'MNO/ABC/JKL/GHI', 'ABC', '']);
verif('Copilote (PIL) lu comme avant', varie.etapes.map((e) => e.pil), ['DEF', 'DEF', 'DEF', 'ABC', '', '']);
verif('Une seule colonne PNC', equipages(await eq({ colonnes: ['CDB', 'PIL', 'PNC'], etapes: [eqEtape('PPPP', 'QQQQ', ['ABC', 'DEF', 'GHI'])] })), ['ABC/DEF/GHI']);
verif('Trois PNC ; colonne inconnue ignorée ; ordre CDB/PIL/PNC', [
  equipages(await eq({ colonnes: ['CDB', 'PIL', 'PNC', 'PNC', 'PNC'], etapes: [eqEtape('PPPP', 'QQQQ', ['ABC', 'DEF', 'GHI', 'JKL', 'MNO'])] })),
  equipages(await eq({ colonnes: ['PIL', 'CDB', 'MEC', 'PNC'], etapes: [eqEtape('PPPP', 'QQQQ', ['DEF', 'ABC', 'XYZ', 'GHI'])] })),
], [['ABC/DEF/GHI/JKL/MNO'], ['ABC/DEF/GHI']]);
{
  const jour = [{ id: 'e1', dep: 'QQQQ', arr: 'RRRR' }, { id: 'e2', dep: 'TTTT', arr: 'PPPP', equipage: 'ABC/DEF' }];
  appliquerFdm(valeursFdm(varie, jour), { garderMain: true, initCarnet: (f) => (f.carnet = f.carnet || { copi: '' }) });
  verif('Fiches : équipage de leur étape ; étape absente de la FDM = vide', jour.map((f) => f.equipage), ['ABC/DEF/JKL', '']);
  const vieille = JSON.parse(JSON.stringify(varie)); vieille.etapes.forEach((e) => delete e.equipage);
  const garde = [{ id: 'e3', dep: 'QQQQ', arr: 'RRRR', equipage: 'ABC/DEF/JKL' }];
  appliquerFdm(valeursFdm(vieille, garde), {});
  verif('FDM pas encore relue : équipage de la fiche laissé tel quel', [equipageLu(vieille), garde[0].equipage], [false, 'ABC/DEF/JKL']);
}

// Pas une FDM
const autre = await PDFLib.PDFDocument.create();
autre.addPage([595, 842]).drawText('Document fictif sans rapport', { x: 50, y: 700, size: 14, font: await autre.embedFont(PDFLib.StandardFonts.Helvetica) });
els = await lire(await autre.save());
verif('Autre PDF : ni FDM ni log', [typePdf(els), lireFdm(els)], [null, null]);

// F32 : saisie du numéro
verif('F32 : « 0342026 » → « 034/2026 »', normaliser('fdm', '0342026'), { ok: true, valeur: '034/2026' });
verif('F32 : « 34/2026 » → « 034/2026 »', normaliser('fdm', '34/2026').valeur, '034/2026');
verif('F32 : 6 chiffres refusés', normaliser('fdm', '034202').ok, false);
verif('F32 : valeur reproposée en 7 chiffres', valeurPourSaisie('fdm', '034/2026'), '0342026');
verif('Numéro FDM : 00912 → 912, 00034 → 034, 01234 → 1234', [numeroFdm('00912'), numeroFdm('00034'), numeroFdm('01234')], ['912', '034', '1234']);

console.log(ko ? `\n${ko} échec(s)` : '\nTous les tests du lecteur de FDM sont OK');
process.exit(ko ? 1 : 0);
