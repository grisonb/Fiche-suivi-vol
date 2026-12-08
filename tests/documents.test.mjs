// F42 : reconnaissance des PDF (log, FDM, FLYOPS, FUEL, autre) et lecture des FAUX FLYOPS / FUEL (tests/faux-docs.cjs),
// rattachement des FUEL aux étapes (départ par l'ETD, arrivée par l'ETA, à moins de 3 h).
// Lancement : node tests/documents.test.mjs
import { createRequire } from 'node:module';
import * as PDFLib from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { lireElementsPdf } from '../js/analyse.js';
import { typePdf, lireFlyops, idFlyops, lireFuel, idFuel, fuelsPour, usagesFuel, horairesFiche, lirePagesVol, idPageVol } from '../js/documents.js';

const req = createRequire(import.meta.url);
const { fabriquerFlyops, fabriquerFuel } = req('./faux-docs.cjs');
const { fabriquerFdm } = req('./fausse-fdm.cjs');
let ko = 0;
const verif = (nom, obtenu, attendu) => {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (!ok) ko++;
  console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : '  (attendu ' + JSON.stringify(attendu) + ')'}`);
};
const lire = async (octets) => lireElementsPdf(pdfjs, new Uint8Array(octets));

// Faux log (même en-tête que les tests WebKit)
async function fauxLog() {
  const d = await PDFLib.PDFDocument.create();
  const p = d.addPage([612, 792]);
  const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const t = (s, x, y) => p.drawText(s, { x, y, size: 9, font: f });
  t('PPPP — QQQQ (Mar 11, 2030) in MILAN00 as MILAN7M (DH8D - DHC-8-400) IFR', 18, 758);
  t('ETD', 246, 724); t('0830Z', 246, 712); t('FUEL', 300, 724); t('ETA', 350, 724);
  return d.save();
}
const autre = await PDFLib.PDFDocument.create();
autre.addPage([595, 842]).drawText('Document fictif : LOCATION inconnue, rien a lire', { x: 50, y: 700, size: 14, font: await autre.embedFont(PDFLib.StandardFonts.Helvetica) });

const VOLS = [
  { date: '10-03-30', dep: 'TTTT', etd: '15:00', eta: '16:30', arr: 'PPPP' },
  { date: '11-03-30', dep: 'PPPP', etd: '08:30', eta: '09:15', arr: 'QQQQ' },
  { date: '11-03-30', dep: 'QQQQ', etd: '10:00', eta: '11:00', arr: 'RRRR' },
  { date: '11-03-30', dep: 'RRRR', etd: '11:45', eta: '13:00', arr: 'SSSS' },
  { date: '11-03-30', dep: 'SSSS', etd: '14:00', eta: '15:20', arr: 'PPPP' },
  { date: '11-03-30', dep: 'PPPP', etd: '16:00', eta: '17:30', arr: 'TTTT' },
];
const flyV1 = await fabriquerFlyops(PDFLib, { book: 'Z.30.03.999.0', version: 1, vols: VOLS });
const fuelPP = await fabriquerFuel(PDFLib, { oaci: 'PPPP', nom: 'Ville Fictive', eta: 'March 10, 2030 1630', etd: 'March 11, 2030 0830', suivante: 'QQQQ' });
const fdm = await fabriquerFdm(PDFLib, { numero: '00911/2030', date: '11/03/2030', etapes: [{ dep: 'PPPP', arr: 'QQQQ', pil: 'KLM', obs: 'MILAN 9Q', depart: '08:30', arrivee: '09:15' }] });

// 1. Reconnaissance des 4 types + PDF inconnu
const types = [];
for (const o of [await fauxLog(), fdm, flyV1, fuelPP, await autre.save()]) types.push(typePdf(await lire(o)));
verif('Types : log, FDM, FLYOPS, FUEL, inconnu', types, ['log', 'fdm', 'flyops', 'fuel', null]);

// 2. FLYOPS : Book number, version, vols, dates
const fly = lireFlyops(await lire(flyV1));
verif('FLYOPS : book, version, 6 vols, 2 dates', [fly.book, fly.version, fly.vols.length, fly.dates], ['Z.30.03.999.0', 1, 6, ['10/03/2030', '11/03/2030']]);
verif('FLYOPS : premier vol', fly.vols[0], { date: '10/03/2030', dep: 'TTTT', etd: '1500', eta: '1630', arr: 'PPPP', dateArr: '10/03/2030' });
const fly2 = lireFlyops(await lire(await fabriquerFlyops(PDFLib, { book: 'Z.30.03.999.0', version: 2, vols: VOLS.slice(1) })));
verif('FLYOPS V2 : même identifiant, version 2, une seule date', [idFlyops(fly2.book) === idFlyops(fly.book), fly2.version, fly2.dates], [true, 2, ['11/03/2030']]);

// 3. FUEL : escale, ETA, ETD (deux mises en page de fournisseurs différents ; FUEL sans ETD)
const u1 = lireFuel(await lire(fuelPP));
verif('FUEL modèle 1 : OACI de LOCATION, ETA et ETD (ETD sur la ligne suivante)', u1, { oaci: 'PPPP', oacis: ['PPPP'], eta: '2030-03-10T16:30', etd: '2030-03-11T08:30' });
const u2 = lireFuel(await lire(await fabriquerFuel(PDFLib, { modele: 2, oaci: 'QQQQ', nom: 'NICE', eta: '11 March 2030 09:15', etd: '11 March 2030 10:00' })));
verif('FUEL autre fournisseur (« QQQQ / NICE ») : reconnu, heures lues', [typePdf(await lire(await fabriquerFuel(PDFLib, { modele: 2, oaci: 'QQQQ', eta: '11 March 2030 09:15' }))), u2.eta, u2.etd], ['fuel', '2030-03-11T09:15', '2030-03-11T10:00']);
verif('… le nom de ville « NICE » ne gêne pas : rattaché au départ de QQQQ', fuelsPour({ date: '11/03/2030', dep: 'QQQQ', arr: 'RRRR', etd: '1000', eta: '1100' }, 'depart', [u2]).length, 1);
const u3 = lireFuel(await lire(await fabriquerFuel(PDFLib, { oaci: 'TTTT', etd: 'March 10, 2030 1500' })));
verif('FUEL sans ETA : seulement l’ETD', [u3.eta, u3.etd], ['', '2030-03-10T15:00']);
verif('Identifiant FUEL', idFuel(u1), 'fuel-PPPP-203003101630-203003110830');

// 4. Rattachement : les 5 FUEL de la tournée (dont deux départs de PPPP le même jour)
const F = (id, date, dep, arr, etd, eta) => ({ id, date, dep, arr, etd, eta });
const fiches = [
  F('a', '10/03/2030', 'TTTT', 'PPPP', '1500', '1630'), F('b', '11/03/2030', 'PPPP', 'QQQQ', '0830', '0915'),
  F('c', '11/03/2030', 'QQQQ', 'RRRR', '1000', '1100'), F('d', '11/03/2030', 'RRRR', 'SSSS', '1145', '1300'),
  F('e', '11/03/2030', 'SSSS', 'PPPP', '1400', '1520'), F('f', '11/03/2030', 'PPPP', 'TTTT', '1600', '1730'),
];
const fu = (oaci, eta, etd) => ({ id: idFuel({ oaci, eta, etd }), oaci, eta, etd });
const cinq = [
  fu('PPPP', '2030-03-10T16:30', '2030-03-11T08:30'), fu('QQQQ', '2030-03-11T09:15', '2030-03-11T10:00'),
  fu('RRRR', '2030-03-11T11:00', '2030-03-11T11:45'), fu('SSSS', '2030-03-11T13:00', '2030-03-11T14:00'),
  fu('PPPP', '2030-03-11T15:20', '2030-03-11T16:00'),
];
const nom = (x) => (x[0] ? `${x[0].fuel.oaci}@${(x[0].fuel.eta || x[0].fuel.etd).slice(8, 10)}${x.length > 1 ? '+' : ''}` : '-');
verif('Départ / arrivée de chaque étape',
  fiches.map((f) => `${f.id}:${nom(fuelsPour(f, 'depart', cinq))}/${nom(fuelsPour(f, 'arrivee', cinq))}`),
  ['a:-/PPPP@10', 'b:PPPP@10/QQQQ@11', 'c:QQQQ@11/RRRR@11', 'd:RRRR@11/SSSS@11', 'e:SSSS@11/PPPP@11', 'f:PPPP@11/-']);
verif('Un FUEL sert deux étapes (arrivée de a, départ de b)', usagesFuel(cinq[0], fiches).map((x) => `${x.fiche.id}:${x.cote}`), ['a:arrivee', 'b:depart']);
verif('Arrivée le lendemain (ETA avant l’ETD)', horairesFiche(F('z', '11/03/2030', 'X', 'Y', '2300', '0030')).arrivee - horairesFiche(F('z', '11/03/2030', 'X', 'Y', '2300', '0030')).depart, 90);
verif('Sans ETA : ETD + temps de vol', horairesFiche({ date: '11/03/2030', etd: '0830', tempsVol: '0.8' }).arrivee - horairesFiche({ date: '11/03/2030', etd: '0830' }).depart, 48);
verif('Plus de 3 h d’écart : rien', fuelsPour(F('g', '11/03/2030', 'PPPP', 'QQQQ', '1200', '1300'), 'depart', cinq).length, 0);

// 5. v1.13 (F48) : « Order-XXXX.pdf » : même format que FUEL ; la date américaine de l'en-tête n'est jamais lue.
const order = await lire(await fabriquerFuel(PDFLib, { oaci: 'QQQQ', enteteUs: '3/11/2030', eta: 'March 11, 2030 0915', etd: 'March 11, 2030 1000' }));
const uo = lireFuel(order);
verif('Order (en-tête « ETA 3/11/2030 ») : FUEL, dates du SCHEDULE', [typePdf(order), uo.oaci, uo.eta, uo.etd], ['fuel', 'QQQQ', '2030-03-11T09:15', '2030-03-11T10:00']);
const order2 = lireFuel(await lire(await fabriquerFuel(PDFLib, { oaci: 'QQQQ', enteteUs: '12/3/2030', eta: 'March 11, 2030 0915' })));
verif('Order (en-tête « ETA 12/3/2030 ») : rien pris dans l’en-tête', [order2.eta, order2.etd], ['2030-03-11T09:15', '']);

// 6. v1.13 (F49, F51) : GENDEC et CREW MANIFEST : une page = une étape ; le titre décide (le pied « GenDec » jamais).
const { fabriquerGendec, fabriquerCrew } = req('./faux-vol.cjs');
const g1 = await lire(await fabriquerGendec(PDFLib, [{ date: '11/03/2030', dep: 'PPPP', arr: 'QQQQ' }]));
verif('GENDEC 1 page : type et étape', [typePdf(g1), lirePagesVol(g1)], ['gendec', [{ page: 1, type: 'gendec', date: '11/03/2030', dep: 'PPPP', arr: 'QQQQ' }]]);
const g2 = await lire(await fabriquerGendec(PDFLib, [{ date: '11/03/2030', dep: 'PPPP', arr: 'QQQQ' }, { date: '11/03/2030', dep: 'QQQQ', arr: 'PPPP' }]));
verif('GENDEC 2 pages : deux étapes', lirePagesVol(g2).map((x) => `${x.page}:${x.type}:${x.dep}-${x.arr}`), ['1:gendec:PPPP-QQQQ', '2:gendec:QQQQ-PPPP']);
const c2 = await lire(await fabriquerCrew(PDFLib, [{ date: '10/03/2030', dep: 'TTTT', arr: 'PPPP' }, { date: '11/03/2030', dep: 'PPPP', arr: 'QQQQ' }]));
verif('CREW 2 pages : type CREW (pas GENDEC malgré « GenDec » en pied), deux étapes', [typePdf(c2), lirePagesVol(c2).map((x) => `${x.page}:${x.type}:${x.date}:${x.dep}-${x.arr}`)],
  ['crew', ['1:crew:10/03/2030:TTTT-PPPP', '2:crew:11/03/2030:PPPP-QQQQ']]);
verif('Rien d’autre n’est lu sur la page (ni nom, ni passeport, ni naissance)', Object.keys(lirePagesVol(c2)[0]).sort(), ['arr', 'date', 'dep', 'page', 'type']);
verif('Identifiant de page', idPageVol('crew', lirePagesVol(c2)[1], 1), 'crew-20300311-PPPP-QQQQ-1');
verif('PDF quelconque : DIVERS (null)', typePdf(await lire(await autre.save())), null);

console.log(ko ? `\n${ko} échec(s)` : '\nTous les tests FLYOPS / FUEL / Order / GENDEC / CREW sont OK');
process.exit(ko ? 1 : 0);
