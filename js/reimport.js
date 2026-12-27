// Réimport d'un log (v1.6) : même vol = même date + même départ + même arrivée.
// Seules les valeurs venant du log sont remplacées ; tout ce qui a été tapé est gardé (étape, PAX, SLOT, cases
// jaunes / vertes, FRET, mini décollage tapé à la main, notes, Carnet de vol et sa marque « envoyé »).

import { CHAMPS_LOG, CHAMPS_FACULTATIFS, CHAMPS_DEGAGEMENTS, atterrissageManuel } from './fiche.js';

// Libellés courts pour la liste des changements (« FL 180 → 230 »).
export const LIBELLES_LOG = {
  date: 'Date', dep: 'Départ', arr: 'Arrivée', indicatif: 'Indicatif', altCode: 'Dégagement', altHautCode: 'Dégagement du dessus',
  altHautDist: 'Distance dégagement du dessus', altHautFuel: 'Carburant dégagement du dessus',
  altDist: 'Distance dégagement', altFuel: 'Carburant dégagement', fl: 'FL', nm: 'Nm', tempsVol: 'Temps de vol',
  etd: 'ETD', eta: 'ETA', conso: 'Délestage', fuelLdg: 'Carburant à l’atterrissage', fuelTO: 'Carburant au décollage',
  miniKg: 'Mini décollage', miniCode: 'Mini décollage pour',
};

export const memeVol = (f, champs) => !!champs.dep && f.date === champs.date && f.dep === champs.dep && f.arr === champs.arr;

// Mini décollage : valeur du log tant que la case n'a pas été tapée à la main (ou si elle est vide).
const miniAuto = (f, cle) => !f[cle] || f[`${cle}Auto`] === true;

// Changements que le nouveau log apporterait : [{ cle, libelle, avant, apres }].
// Une valeur absente du nouveau log ne remplace rien (la case gardée a peut-être été tapée).
export function changementsLog(f, champs, defauts = {}) {
  const out = [];
  for (const k of CHAMPS_LOG) {
    // F40 : l'indicatif de la FDM gagne sur le log ; v1.24 (F98) : un indicatif tapé à la main n'est jamais écrasé
    if (k === 'indicatif' && (f.indicatifSource === 'fdm' || (f.indicatifSource === 'main' && f.indicatif))) continue;
    if (CHAMPS_DEGAGEMENTS.includes(k) && f.altManuel && f.altManuel[k]) continue; // v1.27 (F104) : tapé à la main : gardé
    if (k === 'fuelLdg' && atterrissageManuel(f)) continue; // v1.44 (F141) : tapé à la main : gardé
    const v = champs[k] ?? '';
    if (v && v !== (f[k] ?? '')) out.push({ cle: k, libelle: LIBELLES_LOG[k], avant: f[k] || '—', apres: v });
    // v1.27 : 2e ligne de dégagement que le nouveau log n'a plus : effacée (sauf si tapée à la main, voir plus haut)
    else if (!v && CHAMPS_FACULTATIFS.includes(k) && f[k]) out.push({ cle: k, libelle: LIBELLES_LOG[k], avant: f[k], apres: '', apresTexte: '—' });
  }
  for (const k of ['miniKg', 'miniCode']) {
    const v = defauts[k] ?? '';
    if (v && miniAuto(f, k) && v !== (f[k] ?? '')) out.push({ cle: k, libelle: LIBELLES_LOG[k], avant: f[k] || '—', apres: v });
  }
  return out;
}

export const texteChangement = (c) => `${c.libelle} ${c.avant} → ${c.apresTexte || c.apres}`;

// v1.34 (F127) : valeurs lues dans le log (préparées : roulage, arrivée prévue), gardées À PART dans la fiche
// (f.valeursLog) : jamais perdues quand une case est modifiée à la main ; synchronisées avec la fiche.
// v1.44 (F142) : + mini décollage (kg et OACI ; '' = absent du log).
export const valeursDuLog = (champs, defauts = {}) => ({
  ...Object.fromEntries(CHAMPS_LOG.filter((k) => champs[k]).map((k) => [k, champs[k]])),
  miniKg: defauts.miniKg || '', miniCode: defauts.miniCode || '',
});
// v1.44 (F141) : avant de changer les valeurs du log : un atterrissage tapé à la main est noté comme tel ; les autres
// repères des ovales (« Valeur LOG », Fuel TO plus récent que la case verte) ne valent plus.
export function preparerCarburants(f) {
  if (atterrissageManuel(f)) f.fuelLdgMode = 'main'; else delete f.fuelLdgMode;
  delete f.fuelTOForce;
  delete f.carburantModifie;
}

// Met à jour la fiche avec le nouveau log (cleLog = empreinte du nouveau PDF gardé).
export function appliquerLog(f, champs, defauts, cleLog, purs = null) {
  preparerCarburants(f);
  const changements = changementsLog(f, champs, defauts); // avant de remplacer les valeurs du log gardées à part
  if (purs) f.valeursLog = valeursDuLog(purs, defauts);
  for (const c of changements) {
    f[c.cle] = c.apres;
    if (c.cle === 'miniKg' || c.cle === 'miniCode') f[`${c.cle}Auto`] = true;
  }
  if (cleLog) f.log = cleLog;
  return f;
}

// Nouvelle fiche : cases « Mini Décollage pour » remplies par défaut depuis le log (modifiables par tap).
export function defautsMini(defauts = {}) {
  return {
    miniKg: defauts.miniKg || '', miniKgAuto: !!defauts.miniKg,
    miniCode: defauts.miniCode || '', miniCodeAuto: !!defauts.miniCode,
  };
}
