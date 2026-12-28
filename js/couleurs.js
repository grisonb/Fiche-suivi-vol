// v1.51 (F153) : couleur des valeurs selon leur type, À L'ÉCRAN SEULEMENT (le PDF garde les couleurs de textesFiche).
// Ce qui n'est pas listé garde sa couleur : bleu marine (date, route, étape, MILAN, FL, distance), rouge (SLOT, mini
// décollage, POB, Δ), noir (n° FDM, « 2 » de PAX), Refuelling.
// [thème clair, thème sombre]. Sur les cases jaunes, vert plus clair en sombre (l'autre y serait illisible).
export const HEURE = ['#0f6e3c', '#6fd39b'], HEURE_JAUNE = ['#0f6e3c', '#bdf5d3'];
export const CARBURANT = ['#5b0a91', '#ddaaff'];
export const DEGAGEMENT = ['#3e5570', '#9fb4c6']; // v1.58 (F175) : un peu plus foncé ; aussi « ALT », « / », « Nm », « Kg »
const CHARGE = ['#9a3412', '#f59e7c'];
export const COULEURS_VALEURS = {
  etd: HEURE, eta: HEURE, tempsVol: HEURE,
  blocDep: HEURE_JAUNE, tempsBloc: HEURE_JAUNE, blocArr: HEURE_JAUNE, estimArr: HEURE_JAUNE,
  conso: CARBURANT, fuelLdg: CARBURANT, fuelTO: CARBURANT, fuelDep: CARBURANT, consoReelle: CARBURANT, fuelArr: CARBURANT, fuelArrPrev: CARBURANT, consoKg: CARBURANT, // consoKg : v1.56 (F164)
  altCode: DEGAGEMENT, altDist: DEGAGEMENT, altFuel: DEGAGEMENT, altHautCode: DEGAGEMENT, altHautDist: DEGAGEMENT, altHautFuel: DEGAGEMENT,
  pax: CHARGE, paxTotal: CHARGE, fret: CHARGE,
};
// ecran : couleur claire → couleur d'écran, pour les valeurs qui gardent leur couleur.
export function couleurValeur(t, sombre, ecran) {
  const c = COULEURS_VALEURS[t.cle];
  return c ? c[sombre ? 1 : 0] : ecran(t.couleur);
}
