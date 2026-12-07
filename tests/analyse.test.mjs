// Tests de l'analyseur (Node, sans navigateur) : log d'exemple + règle d'arrondi + normalisation.
import fs from 'node:fs';
import path from 'node:path';
import * as pdfjs from '../node_modules/pdfjs-dist/legacy/build/pdf.mjs';
import { analyserLog, lireElementsPdf, dixiemesDHeure } from '../js/analyse.js';
import { normaliser, calculs, texteFret, minutesEnDixiemes } from '../js/fiche.js';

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

// Log d'exemple (fichier privé, non versionné)
const LOG = path.resolve('donnees-privees/navlog-exemple.pdf');
if (!fs.existsSync(LOG) || !fs.existsSync(path.resolve('donnees-privees/attendu.json'))) {
  console.log('(log d’exemple absent : test du log ignoré)');
} else {
  const els = await lireElementsPdf(pdfjs, new Uint8Array(fs.readFileSync(LOG)));
  const { champs, manquants } = analyserLog(els);
  // Valeurs attendues : fichier privé lui aussi (aucune donnée de vol dans le dépôt).
  const attendu = JSON.parse(fs.readFileSync(path.resolve('donnees-privees/attendu.json'), 'utf8'));
  for (const k of Object.keys(attendu)) verif(`Log : ${k}`, champs[k], attendu[k]);
  verif('Log : champs manquants', manquants, []);
}
console.log(ko ? `\n${ko} échec(s)` : '\nTous les tests de l’analyseur sont OK');
process.exit(ko ? 1 : 0);
