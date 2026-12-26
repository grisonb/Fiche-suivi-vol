// Tests de l'analyseur (Node, sans navigateur) : log d'exemple + règle d'arrondi + normalisation.
import fs from 'node:fs';
import path from 'node:path';
import * as pdfjs from '../node_modules/pdfjs-dist/legacy/build/pdf.mjs';
import { analyserLog, lireElementsPdf, dixiemesDHeure } from '../js/analyse.js';
import { normaliser, calculs, texteFret, minutesEnDixiemes, numeroterEtapes } from '../js/fiche.js';
import { messageErreur, carnetDeFiche, etapePrecedente, propagerCarnet } from '../js/carnet.js';
import { changementsLog, appliquerLog, texteChangement, memeVol, defautsMini } from '../js/reimport.js';
import { texteDelta } from '../js/fiche.js';

let ko = 0;
const verif = (nom, obtenu, attendu) => {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (!ok) ko++;
  console.log(`${ok ? 'OK' : 'KO'}  ${nom} : ${JSON.stringify(obtenu)}${ok ? '' : ' (attendu ' + JSON.stringify(attendu) + ')'}`);
};

// Règle d'arrondi
for (const [h, m, att] of [[1, 15, '1.3'], [1, 13, '1.3'], [1, 12, '1.2'], [0, 50, '0.9'], [2, 0, '2.0'], [0, 6, '0.1'], [0, 1, '0.1']]) {
  verif(`Arrondi ${h}h${String(m).padStart(2, '0')}`, dixiemesDHeure(h * 60 + m), att);
}

// Normalisation des saisies
verif('Saisie heure 1145', normaliser('heure', '1145').valeur, '1145');
verif('Saisie heure 9:05', normaliser('heure', '9:05').valeur, '0905');
verif('Saisie OACI minuscules', normaliser('oaci', 'zzzy').valeur, 'ZZZY');
verif('Saisie dixième 1,3', normaliser('dixieme', '1,3').valeur, '1.3');
verif('Saisie date 01022030', normaliser('date', '01022030').valeur, '01/02/2030');
verif('Saisie nombre invalide', normaliser('nombre', '12a').ok, false);

// v1.1 : PAX / POB
verif('PAX vide : cadre vide', calculs({ pax: '' }).paxTotal, '');
verif('PAX vide : POB vide', calculs({ pax: '' }).pob, '');
verif('PAX 0 : cadre 2', calculs({ pax: '0' }).paxTotal, '2');
verif('PAX 0 : POB 4', calculs({ pax: '0' }).pob, '4');
verif('PAX 3 : cadre 5', calculs({ pax: '3' }).paxTotal, '5');
verif('PAX 3 : POB 7', calculs({ pax: '3' }).pob, '7');
// Heures bloc (arrondi supérieur, minuit)
verif('Bloc 10h00 → 11h18 = 1.3', calculs({ blocDep: '1000', blocArr: '1118' }).tempsBloc, '1.3');
verif('Bloc 10h00 → 11h12 = 1.2', calculs({ blocDep: '1000', blocArr: '1112' }).tempsBloc, '1.2');
verif('Bloc 23h50 → 01h08 (minuit) = 1.3', calculs({ blocDep: '2350', blocArr: '0108' }).tempsBloc, '1.3');
verif('Bloc incomplet : vide', calculs({ blocDep: '1000', blocArr: '' }).tempsBloc, '');
verif('minutesEnDixiemes(78)', minutesEnDixiemes(78), '1.3');
// Carburant réel
verif('Conso réelle 2400 − 1150', calculs({ fuelDep: '2400', fuelArr: '1150' }).consoReelle, '1250');
verif('Arrivée > départ : case vide', calculs({ fuelDep: '1000', fuelArr: '1200' }).consoReelle, '');
verif('Arrivée > départ : signalé', calculs({ fuelDep: '1000', fuelArr: '1200' }).consoReelleInvalide, true);
// FRET
verif('FRET « 250 »', texteFret(normaliser('fret', '250').valeur), '250 kg');
verif('FRET « 40 + 250 »', texteFret(normaliser('fret', '40 + 250').valeur), '40 + 250 = 290 kg');
verif('FRET « 10+20+30 »', texteFret(normaliser('fret', '10+20+30').valeur), '10 + 20 + 30 = 60 kg');
verif('FRET invalide refusé', normaliser('fret', '40 + abc').ok, false);
verif('FRET « 40 + » refusé', normaliser('fret', '40 +').ok, false);

// Numéro d'étape automatique (fiches déjà triées par date puis heure)
const jour = (etapes) => etapes.map((e, i) => ({ date: '01/01/2030', etd: String(800 + i * 100).padStart(4, '0'), ...e }));
let fs3 = jour([{}, {}, {}]);
numeroterEtapes(fs3);
verif('Étapes automatiques 1/2/3', fs3.map((f) => f.etape), ['1', '2', '3']);
fs3 = jour([{ etape: '3', etapeManuelle: true }, {}, {}]);
numeroterEtapes(fs3);
verif('Étape tapée 3 sur la 1re : 3/4/5', fs3.map((f) => f.etape), ['3', '4', '5']);
fs3 = jour([{}, { etape: '7', etapeManuelle: true }, {}]);
numeroterEtapes(fs3);
verif('Étape tapée 7 sur la 2e : 1/7/8', fs3.map((f) => f.etape), ['1', '7', '8']);
fs3 = [...jour([{}, {}]), { date: '02/01/2030', etd: '0700' }];
numeroterEtapes(fs3);
verif('Nouvelle date : on repart de 1', fs3.map((f) => f.etape), ['1', '2', '1']);
const ch = numeroterEtapes(fs3);
verif('Rien à renuméroter : aucune fiche à enregistrer', ch.length, 0);
verif('Deux dates : J.1 / J.1 / J.2', fs3.map((f) => f.jour), ['J.1', 'J.1', 'J.2']);
fs3 = jour([{}, {}]);
numeroterEtapes(fs3);
verif('Une seule date : pas de rang du jour', fs3.map((f) => f.jour || ''), ['', '']);
fs3 = [{ date: '10/03/2030', etd: '0900' }, { date: '11/03/2030', etd: '0800' }, { date: '12/03/2030', etd: '0700' }];
numeroterEtapes(fs3);
verif('Trois dates : J.1 / J.2 / J.3', fs3.map((f) => f.jour), ['J.1', 'J.2', 'J.3']);
fs3 = fs3.slice(1);
verif('Date retirée : les 2 fiches changent', numeroterEtapes(fs3).length, 2);
verif('Date retirée : J.1 / J.2', fs3.map((f) => f.jour), ['J.1', 'J.2']);
fs3 = fs3.slice(1);
numeroterEtapes(fs3);
verif('Plus qu’une date : rang effacé', fs3.map((f) => f.jour), ['']);

// Messages d'erreur du NAS (protocole &v=2 : code dans le JSON)
verif('NAS 401', /Mot de passe NAS refusé/.test(messageErreur('mot-de-passe', 401)), true);
verif('NAS 403', /origine non autorisée/.test(messageErreur('origine', 403)), true);
verif('NAS 405', /méthode/.test(messageErreur('methode', 405)), true);
verif('NAS 500', /stockage/.test(messageErreur('stockage', 500)), true);
verif('NAS 429', /Trop d’essais/.test(messageErreur('trop-d-essais', 429)), true);

// v1.6 F18 : écart carburant Δ = consommé réel − délestage
verif('Δ 1250 / 1349', [calculs({ fuelDep: '3000', fuelArr: '1750', conso: '1349' }).delta, texteDelta(-99)], [-99, '-99 kg']);
verif('Δ 1400 / 1349', [calculs({ fuelDep: '3000', fuelArr: '1600', conso: '1349' }).delta, texteDelta(51)], [51, '+51 kg']);
verif('Δ égal', [calculs({ fuelDep: '3000', fuelArr: '1651', conso: '1349' }).delta, texteDelta(0)], [0, '0 kg']);
verif('Δ case verte vide / délestage absent', [calculs({ fuelDep: '3000', conso: '1349' }).delta, calculs({ fuelDep: '3000', fuelArr: '1750' }).delta, texteDelta(null)], [null, null, '']);

// v1.6 F16 / F19 : réimport (données fictives)
{
  const f = { date: '03/03/2030', dep: 'PPPP', arr: 'QQQQ', etd: '0700', fl: '180', nm: '300', conso: '1349', pax: '3', slot1: '0930', fret: '40', notes: [{ runs: [{ t: 'a   b' }] }],
    carnet: { avion: '999', envoyeLe: '2030-03-03T12:00:00.000Z' }, ...defautsMini({ miniKg: '2100', miniCode: 'QQQQ' }) };
  f.miniKg = '2500'; f.miniKgAuto = false; // tapé à la main
  const champs = { date: '03/03/2030', dep: 'PPPP', arr: 'QQQQ', etd: '0700', fl: '230', nm: '', conso: '1600' };
  verif('Réimport : même vol', [memeVol(f, champs), memeVol(f, { ...champs, arr: 'RRRR' })], [true, false]);
  const ch = changementsLog(f, champs, { miniKg: '2200', miniCode: 'TTTT' });
  verif('Réimport : changements (valeur absente ignorée, mini tapé gardé)', ch.map(texteChangement), ['FL 180 → 230', 'Délestage 1349 → 1600', 'Mini décollage pour QQQQ → TTTT']);
  appliquerLog(f, champs, { miniKg: '2200', miniCode: 'TTTT' }, 'cle-nouvelle');
  verif('Réimport : valeurs du log remplacées, saisies gardées', [f.fl, f.nm, f.conso, f.miniKg, f.miniCode, f.pax, f.slot1, f.fret, f.notes[0].runs[0].t, f.carnet.envoyeLe, f.log],
    ['230', '300', '1600', '2500', 'TTTT', '3', '0930', '40', 'a   b', '2030-03-03T12:00:00.000Z', 'cle-nouvelle']);
}

// v1.6 F21 : Carnet de vol par étape
{
  const e = [{ id: 1 }, { id: 2 }, { id: 3 }];
  carnetDeFiche(e[0]); Object.assign(e[0].carnet, { avion: '999', copi: 'ZZZ' });
  carnetDeFiche(e[1], etapePrecedente(e, 1));
  carnetDeFiche(e[2], etapePrecedente(e, 2));
  e[2].carnet.copi = 'YYY';
  verif('Carnet : reprise de l’étape précédente', [e[1].carnet.avion, e[2].carnet.avion], ['999', '999']);
  e[1].carnet.avion = '998';
  verif('Carnet : recopie vers l’avant (seul le champ modifié)', [propagerCarnet(e, 1, { avion: '998' }).length, e.map((x) => [x.carnet.avion, x.carnet.copi])], [1, [['999', 'ZZZ'], ['998', 'ZZZ'], ['998', 'YYY']]]);
  e[2].carnet.envoyeLe = '2030-03-03T15:00:00.000Z';
  verif('Carnet : étape envoyée jamais modifiée', [propagerCarnet(e, 1, { avion: '997' }).length, e[2].carnet.avion], [0, '998']);
}

// Log d'exemple (fichier privé, non versionné)
const LOG = path.resolve('donnees-privees/navlog-exemple.pdf');
if (!fs.existsSync(LOG) || !fs.existsSync(path.resolve('donnees-privees/attendu.json'))) {
  console.log('(log d’exemple absent : test du log ignoré)');
} else {
  const els = await lireElementsPdf(pdfjs, new Uint8Array(fs.readFileSync(LOG)));
  const { champs, manquants, defauts } = analyserLog(els);
  // Valeurs attendues : fichier privé lui aussi (aucune donnée de vol dans le dépôt).
  const attendu = JSON.parse(fs.readFileSync(path.resolve('donnees-privees/attendu.json'), 'utf8'));
  for (const k of Object.keys(attendu)) verif(`Log : ${k}`, champs[k], attendu[k]);
  verif('Log : champs manquants', manquants, []);
  verif('Log : mini décollage par défaut (OACI = destination, kg lu)', [defauts.miniCode === attendu.arr, /^\d+$/.test(defauts.miniKg || '')], [true, true]);
}
console.log(ko ? `\n${ko} échec(s)` : '\nTous les tests de l’analyseur sont OK');
process.exit(ko ? 1 : 0);
