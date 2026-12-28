// Définition des champs de la fiche et mise en page (validée, ne pas changer sans demande).
// Coordonnées en « unités 827 » depuis le coin HAUT-GAUCHE de la page A4 portrait du modèle.
// En points PDF : X = x × S, Y = 841.92 − y × S, avec S = 595.32 / 827 (Y = ligne de base).

import { largeur, encre } from './polices.js';
import { CHIFFRES } from './chiffres-pob.js';
import { GLYPHES, CADRATIN } from './glyphes-alt.js';

export const PAGE_L = 595.32;
export const PAGE_H = 841.92;
export const S = PAGE_L / 827;
export const PAGE_H_U = PAGE_H / S; // hauteur de la page en unités 827 (≈ 1169,6)

// Zone de la fiche (moitié haute) = image de fond ; zone des notes en dessous.
export const ZONE_ECRAN = { l: 827, h: 630 };
// v1.18 (F86) : la zone des notes n'a plus de limite vers le bas (la page s'allonge à l'écran) ; l'impression ne garde
// que ce qui tient au-dessus du bas imprimable.
export const BAS_IMPRIMABLE = 1150;
export const ZONE_NOTES = { gauche: 10, droite: 817, haut: 632, bas: 1e6 };
// v1.22 (F96) : zone des notes élargie des deux côtés du modèle (iPad paysage, PC) : la page à l'écran va de −e à
// 827 + e unités ; le modèle reste à 0 → 827, à sa taille et à sa place. ZONE_NOTES.gauche / droite suivent (bornes du
// déplacement, de la taille, de la place d'une nouvelle note). Les positions restent en unités 827 (synchro, archives).
// Le PDF ne change pas : bords imprimables fixes (BORDS_IMPRIMES) ; une note qui dépasse la largeur du modèle n'est
// pas imprimée.
export const BORDS_IMPRIMES = { gauche: 10, droite: 817 };
export const ETENDUE = { e: 0 };
// v1.31 (F122) : TÉLÉPHONE : la zone des notes peut être plus large que la page (notes écrites sur iPad, zone élargie
// des deux côtés) : elle est alors RÉDUITE pour tenir dans la largeur de la page, alignée à gauche, même facteur pour
// tout son contenu. VUE_NOTES : position à l'écran (unités de la page) = (ox + x·s, oy + y·s), avec la ligne noire du
// haut de la zone (HAUT_ZONE_NOTES) comme point fixe. Les notes gardent leurs vraies coordonnées (synchro, iPad, PDF).
// iPad, PC : zone = page, s = 1 (rien ne change).
export const HAUT_ZONE_NOTES = 629.8;
export const VUE_NOTES = { s: 1, ox: 0, oy: 0 };
export function definirEtendue(e, eZone = e) {
  ETENDUE.e = Math.max(0, +(+e || 0).toFixed(2));
  const z = Math.max(ETENDUE.e, +(+eZone || 0).toFixed(2));
  ZONE_NOTES.gauche = +(BORDS_IMPRIMES.gauche - z).toFixed(2);
  ZONE_NOTES.droite = +(BORDS_IMPRIMES.droite + z).toFixed(2);
  if (z > ETENDUE.e + 0.01) {
    const s = (827 + 2 * ETENDUE.e) / (827 + 2 * z);
    Object.assign(VUE_NOTES, { s, ox: z * s - ETENDUE.e, oy: HAUT_ZONE_NOTES * (1 - s) });
  } else Object.assign(VUE_NOTES, { s: 1, ox: 0, oy: 0 });
}
// Retour à la ligne d'une note : bord droit gardé dans la note (n.droite, posé sur l'appareil où elle a été écrite,
// déplacée ou collée), sinon le bord imprimable (notes d'avant la v1.22) : même mise en page sur tous les appareils.
export const bordDroitNote = (n) => (n && +n.droite > BORDS_IMPRIMES.droite ? +n.droite : BORDS_IMPRIMES.droite);

// Styles de texte.
export const BLEU = '#0b2a8a';
export const VIOLET = '#5b0a91';
export const ROUGE = '#e00000';
export const NOIR = '#000000';
const STYLE = {
  bleu: { police: 'hb', couleur: BLEU },
  prevu: { police: 'bo', couleur: VIOLET },
  rouge: { police: 'hb', couleur: ROUGE },
  main: { police: 'ph', couleur: NOIR, contour: 0.9 }, // Patrick Hand + faux gras (contour 0,9 pt)
  mainRouge: { police: 'ph', couleur: ROUGE, contour: 0.9 }, // v1.6 : SLOT manuscrit rouge
  prevuRouge: { police: 'bo', couleur: ROUGE }, // v1.6 : mini décollage (Black Ops One rouge)
  normal: { police: 'h', couleur: NOIR }, // libellé « Kg » de l'ovale redessiné
  noirGras: { police: 'hb', couleur: NOIR },
  slotTolerance: { police: 'hb', couleur: '#ff0000' }, // v1.42 : même rouge que le mot « SLOT » imprimé
  // v1.17 (F75) : estimation de l'arrivée bloc : même écriture que l'heure réelle (Patrick Hand), sans faux gras, et
  // amincie par un liseré couleur du fond (jaune) de 0,6 pt posé par-dessus le contour des chiffres.
  estimation: { police: 'ph', couleur: BLEU, aminci: 0.6, fond: '#ffff00' },
  estimationVert: { police: 'ph', couleur: BLEU, aminci: 0.6, fond: '#bbe33d' }, // v1.18 (F80) : case verte
};

// ---------- v1.10 ----------
// F33 : blocs PAX / FRET et POB remontés. Mesures du modèle (unités 827, cadres sans leur trait de 0,67) :
// cadre jaune du numéro d'étape y 43,5 → 98,2 ; cadre bleu du total PAX y 69,7 → 141,4. Décalage = écart des centres :
// le centre du cadre PAX arrive exactement au centre du cadre jaune.
export const CADRE_ETAPE = { x0: 372.6, x1: 432.6, y0: 43.5, y1: 98.2 };
export const CADRE_PAX = { x0: 657.5, x1: 755.8, y0: 69.7, y1: 141.4 };
export const DY_PAX = +(((CADRE_ETAPE.y0 + CADRE_ETAPE.y1) - (CADRE_PAX.y0 + CADRE_PAX.y1)) / 2).toFixed(2); // −34,7
// Zones du modèle effacées en blanc puis redessinées DY_PAX plus haut (écran : même image de fond découpée ;
// PDF : page du modèle incorporée et découpée, en vectoriel). Rien d'autre dedans (profil, « Kg » pointillé, ovale
// de l'ETA restent à leur place) : PAX + FRET (x ≥ 474, le pointillé de l'ALT s'arrête à 467) et POB (x ≥ 651).
// v1.17 (F76) : petit « H » imprimé des 6 cases d'heure, remonté : le haut de son encre au haut de l'encre des chiffres
// de la case (comme un exposant), à la même place horizontale. Encre des H mesurée sur modele.pdf (unités 827) ;
// haut des chiffres calculé avec les mesures des polices (chiffres 0 à 9 : haut moyen ; faux gras : + 0,45 pt).
const HAUT_PH = (taille, base, contour) => +(base - (663 * taille) / 1000 / S - contour / 2 / S).toFixed(2);
const HAUT_HB = (cy) => +(cy - (729 * 24) / 1000 / S / 2).toFixed(2); // Helvetica-Bold 24 pt centré sur l'encre (F67)
export const H_MODELE = {
  slot1: { encre: [70.92, 78.5, 344, 353.58], haut: HAUT_PH(28, 352, 0.9), fond: '#ffffff' },
  etd: { encre: [71.08, 78.67, 456.83, 467.5], haut: HAUT_HB(451.6), fond: '#ffffff' },
  blocDep: { encre: [239.75, 247.42, 455.7, 465.28], haut: HAUT_PH(30, 459.7, 0.9), fond: '#ffff00' },
  blocArr: { encre: [555.5, 563.08, 455, 465.67], haut: HAUT_PH(30, 459.7, 0.9), fond: '#ffff00' },
  eta: { encre: [719.17, 726.83, 452.5, 463.17], haut: HAUT_HB(447.2), fond: '#ffffff' },
};
const H_DECALES = Object.entries(H_MODELE).map(([cle, { encre: [x0, x1, y0, y1], haut, fond }]) => {
  const m = 0.7; // marge autour de l'encre (lissage de l'image de fond)
  return { x: +(x0 - m).toFixed(2), y: +(y0 - m).toFixed(2), l: +(x1 - x0 + 2 * m).toFixed(2), h: +(y1 - y0 + 2 * m).toFixed(2), dy: +(haut - y0).toFixed(2), fond, cle };
});
export const ZONES_DECALEES = [
  { x: 474, y: 66, l: 332, h: 144 }, // PAX (libellé, ligne, cadre bleu du total) et FRET (libellé et cadre)
  { x: 651, y: 231, l: 155, h: 171 }, // POB (libellé rouge et ovale rouge)
];
const dy = (y) => +(y + DY_PAX).toFixed(2);
// F32 : numéro de FDM au-dessus du cadre DATE, Helvetica-Bold 20 pt noir, aligné à gauche sur le bord du cadre
// (bord extérieur x 9,9 ; le « F » commence 2,1 unités après son point d'origine). Ligne de base 40 (et non 36) :
// le haut du texte reste à 3,6 mm du bord du papier en A4 paysage 2 par feuille (2,9 mm à 36 : trop près des marges
// non imprimables courantes).
// v1.14 (F58) : centré horizontalement sur le cadre DATE (bords extérieurs mesurés sur le modèle : x 9,9 et 237,7 ;
// milieu 123,8), même ligne de base.
export const FDM = { x: 123.8, base: 40, taille: 20 };
// v1.15 (F67) : centres des cases où un nombre est centré, mesurés sur le modèle (bords intérieurs, unités 827 ;
// ovales mesurés hors de leur point / « H » imprimés). Le texte est placé pour que le centre de son ENCRE (contour
// réel des chiffres) tombe sur ce centre. cx null : seule la hauteur est centrée (chiffres de part et d'autre d'un
// point ou d'un « H » imprimés, alignement horizontal inchangé).
export const CENTRES_ENCRE = {
  etape: { cx: 402.6, cy: 70.85 },
  pob: { cx: 726.48, cy: 337.32 }, // + DY_PAX (bloc remonté) ; v1.57 : centre exact du tracé dans modele.pdf
  fl: { cx: null, cy: 285.25 },
  nm: { cx: null, cy: 345.3 },
  tempsVol: { cx: null, cy: 395.5 },
  etd: { cx: null, cy: 451.6 },
  eta: { cx: null, cy: 447.2 },
};
// v1.58 (F168 bis) : POB dessiné avec des contours EMBARQUÉS (js/chiffres-pob.js), plus avec la police de l'appareil : même
// dessin et même place sur iPad, téléphone, PC et dans le PDF. Boîte de l'encre du nombre centrée sur le rond ; OPTIQUE :
// petite correction à l'œil [vers la droite, vers le bas] en unités.
const OPTIQUE = { 1: [-2, 0], 4: [-1, 0], 11: [-1.5, 0] }; // leur barre verticale, à droite, les fait paraître décalés
export function cheminPob(t, cx, cy, taille) {
  const k = taille / S / 1000, c = [...t].map((x) => CHIFFRES[x]), [ox, oy] = OPTIQUE[t] || [0, 0];
  let a = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const debuts = c.map((g) => { const x = a; a += g.a; x0 = Math.min(x0, x + g.b[0]); x1 = Math.max(x1, x + g.b[2]); y0 = Math.min(y0, g.b[1]); y1 = Math.max(y1, g.b[3]); return x; });
  const X = (v) => +(cx + ox + (v - (x0 + x1) / 2) * k).toFixed(3), Y = (v) => +(cy + oy - (v - (y0 + y1) / 2) * k).toFixed(3);
  const d = c.map((g, i) => g.d.replace(/([MLQC])([^MLQCZ]*)/g, (m, l, n) => l + n.trim().split(/\s+/).map((v, j) => (j % 2 ? Y(+v) : X(debuts[i] + +v))).join(' '))).join('');
  return { d, x: X(0), y: Y(0), largeur: a * k };
}
// Ligne de base pour centrer verticalement l'encre de « texte » sur cy.
export const baseEncre = (texte, police, taille, cy) => { const e = encre(texte, police, taille); return +(cy + (e.y0 + e.y1) / 2 / S).toFixed(2); };
// Début du texte pour centrer horizontalement son encre sur cx.
export const debutEncre = (texte, police, taille, cx) => { const e = encre(texte, police, taille); return +(cx - (e.x0 + e.x1) / 2 / S).toFixed(2); };

// F34 : total PAX en Helvetica-Bold 36 pt, centré dans le cadre bleu (réduit s'il ne tient pas).
export const PAX_TOTAL = { taille: 36, largeurMax: 86, hauteurChiffres: 0.71 };

// ---------- v1.21 (F92) : le « 2 » imprimé de « PAX : 2 + … = » vaut 2, 1 ou 0 ----------
// Encre du « 2 » du modèle (unités 827, avant la remontée DY_PAX), mesurée sur l'image de fond : x 547,33 → 557,33,
// y 112,33 → 128,33 (même hauteur que les capitales « PAX »). Si 1 ou 0 : ce « 2 » est masqué en blanc et le nouveau
// chiffre est posé à sa place, centré sur la même encre, en noir, Helvetica normal (comme le « Kg » redessiné de
// l'ovale), à la taille qui donne la même hauteur de chiffre.
export const PAX_BASE = { x0: 547.33, x1: 557.33, y0: 112.33, y1: 128.33, marge: 1.2, hauteurChiffre: 0.703 };
export const PAX_BASE_DEFAUT = 2;
export const paxBase = (f) => (f && /^[012]$/.test(String(f.paxBase ?? '')) ? +f.paxBase : PAX_BASE_DEFAUT);
// Zone de tap : libellé « PAX : » et le chiffre, à gauche du « + » (le « + » commence à x 565,3) ; même hauteur que la
// zone du nombre de passagers (à droite du « + », inchangée).
export const ZONE_PAX_BASE = [484, +(96 + DY_PAX).toFixed(2), 80, 40];
export const taillePaxBase = () => +(((PAX_BASE.y1 - PAX_BASE.y0) * S) / PAX_BASE.hauteurChiffre).toFixed(2);

// Champs remplissables.
//  source : 'log' (lu dans le log de nav) ou 'saisie' (tapé dans l'appli).
//  type   : 'nombre', 'carburant', 'oaci', 'indicatif', 'date', 'heure', 'dixieme', 'fret'.
//  zone   : rectangle de tap [x, y, largeur, hauteur] en unités 827.
export const CHAMPS = [
  { cle: 'fdm', libelle: 'Numéro de FDM', source: 'saisie', type: 'fdm', zone: [6, 16, 232, 31] }, // v1.10 (F32)
  { cle: 'date', libelle: 'Date du vol', source: 'log', type: 'date', zone: [60, 50, 176, 40] },
  { cle: 'dep', libelle: 'Départ (OACI)', source: 'log', type: 'oaci', zone: [14, 105, 112, 42] },
  { cle: 'arr', libelle: 'Arrivée (OACI)', source: 'log', type: 'oaci', zone: [134, 105, 114, 42] },
  { cle: 'etape', libelle: 'Numéro d’étape', source: 'saisie', type: 'nombre', zone: [372, 44, 60, 54] },
  { cle: 'indicatif', libelle: 'Indicatif MILAN', source: 'log', type: 'indicatif', zone: [372, 113, 82, 50] },
  { cle: 'altCode', libelle: 'Dégagement (OACI)', source: 'log', type: 'oaci', zone: [76, 190, 110, 38] },
  { cle: 'altDist', libelle: 'Distance dégagement (Nm)', source: 'log', type: 'nombre', zone: [198, 190, 72, 38] },
  { cle: 'altFuel', libelle: 'Carburant dégagement (kg)', source: 'log', type: 'carburant', zone: [326, 190, 112, 38] },
  // v1.27 (F104) : 2e ligne de dégagement, au-dessus de « ALT: » (1er des 2 dégagements du log ; facultative : jamais en orange)
  { cle: 'altHautCode', libelle: 'Dégagement du dessus (OACI)', source: 'log', type: 'oaci', zone: [76, 164, 110, 26], facultatif: true },
  { cle: 'altHautDist', libelle: 'Distance dégagement du dessus (Nm)', source: 'log', type: 'nombre', zone: [198, 164, 72, 26], facultatif: true },
  { cle: 'altHautFuel', libelle: 'Carburant dégagement du dessus (kg)', source: 'log', type: 'carburant', zone: [326, 164, 112, 26], facultatif: true },
  { cle: 'fl', libelle: 'Niveau de vol (FL)', source: 'log', type: 'nombre', zone: [332, 258, 136, 56] },
  { cle: 'nm', libelle: 'Distance totale (Nm)', source: 'log', type: 'nombre', zone: [333, 325, 135, 43] },
  { cle: 'tempsVol', libelle: 'Temps de vol (h, dixièmes)', source: 'log', type: 'dixieme', zone: [332, 374, 135, 46] },
  { cle: 'etd', libelle: 'Heure de départ UTC', source: 'log', type: 'heure', zone: [7, 427, 136, 49] },
  { cle: 'eta', libelle: 'Heure d’arrivée UTC', source: 'log', type: 'heure', zone: [656, 424, 134, 46] },
  { cle: 'conso', libelle: 'Délestage prévu (kg)', source: 'log', type: 'carburant', zone: [327.5, 555, 145, 52.5] }, // ovale redessiné (v1.6)
  // Ovales de droite : en HAUT le carburant à l'atterrissage, en BAS le carburant au décollage
  // (« il reste X kg à l'atterrissage si Y kg au décollage »).
  { cle: 'fuelLdg', libelle: 'Carburant à l’atterrissage (kg)', source: 'log', type: 'carburant', zone: [658, 478, 136, 46] },
  { cle: 'fuelTO', libelle: 'Carburant au décollage (kg)', source: 'log', type: 'carburant', zone: [656, 559, 134, 47] },
  { cle: 'miniKg', libelle: 'Mini décollage (kg)', source: 'saisie', type: 'carburant', zone: [5, 482, 145, 52] },
  { cle: 'miniCode', libelle: 'Mini décollage pour (OACI)', source: 'saisie', type: 'oaci', zone: [5, 561, 145, 51] },
  // v1.1
  { cle: 'pax', libelle: 'PAX (nombre de passagers)', source: 'saisie', type: 'nombre', zone: [580, dy(96), 58, 40] },
  { cle: 'fret', libelle: 'FRET (kg, ex. 40 + 250)', source: 'saisie', type: 'fret', zone: [555, dy(149), 242, 58] },
  { cle: 'slot1', libelle: 'SLOT', source: 'saisie', type: 'heure', zone: [12, 337, 124, 41] },
  { cle: 'blocDep', libelle: 'Heure bloc départ UTC', source: 'saisie', type: 'heure', zone: [175, 421, 137, 49] },
  { cle: 'blocArr', libelle: 'Heure bloc arrivée UTC', source: 'saisie', type: 'heure', zone: [493, 421, 134, 49] },
  { cle: 'fuelDep', libelle: 'Carburant réel au départ (kg)', source: 'saisie', type: 'carburant', zone: [175, 478, 137, 47] },
  { cle: 'fuelArr', libelle: 'Carburant réel à l’arrivée (kg)', source: 'saisie', type: 'carburant', zone: [493, 478, 134, 47] },
];

// Cases calculées (non tapables) : zone utilisée pour l'entourage orange et les tests.
export const ZONES_CALCULEES = {
  paxTotal: [657, dy(70), 98, 70],
  pob: [656, dy(280), 140, 125],
  tempsBloc: [331, 421, 138, 49],
  consoReelle: [331, 478, 138, 47],
};

export const CHAMPS_LOG = CHAMPS.filter((c) => c.source === 'log').map((c) => c.cle);
// v1.44 (F142) : cases qui ont le bouton « Valeur LOG » (celles du log + mini décollage, rempli par le log)
export const CHAMPS_VALEUR_LOG = [...CHAMPS_LOG, 'miniKg', 'miniCode'];
export const CHAMPS_FACULTATIFS = CHAMPS.filter((c) => c.facultatif).map((c) => c.cle); // v1.27 : jamais « non trouvés »
// v1.27 (F104) : les 6 cases des dégagements (une valeur tapée à la main n'est jamais remplacée par un log)
export const CHAMPS_DEGAGEMENTS = ['altHautCode', 'altHautDist', 'altHautFuel', 'altCode', 'altDist', 'altFuel'];
// v1.28 (F105) : deux dégagements : la ligne « ALT: » du modèle est masquée et redessinée en DEUX lignes « ALT 1 » / « ALT 2 »
// (mêmes lettres que le modèle : contours de sa police intégrée, mêmes x, même taille 21 pt, noir), « / Nm / Kg » sur les
// deux lignes, pointillé du modèle recopié sous la ligne du bas. Place mesurée sur le modèle : bas de la case MILAN 164,7 ;
// haut de l'ovale FL 255,3 (colonne des kg) ; la ligne d'origine (valeurs à 220, pointillé 223,8 à 226,3).
// Ligne 1 : valeurs à 202 (haut des chiffres ≈ 182 : 17 sous MILAN) ; ligne 2 : valeurs à 240 (pointillé 243,8 à 246,3 :
// 9 au-dessus de l'ovale FL ; bas des kg à 15). Écart entre les lignes : 38 (18 entre l'encre des deux lignes).
export const ALT_BASES = [202, 240];
export const ALT_MODELE = { base: 220, basePolice: (PAGE_H - 682.92) / S, taille: 21, x: [10.92, 135.98, 202.04, 316.48] }; // points PDF
const ALT_MASQUE = [9, 195.5, 466, 33]; // ligne « ALT: » d'origine (lettres, valeurs, pointillé) ; rien d'autre dedans
const ALT_POINTILLE = [14, 223.8, 455, 2.8];
export const deuxDegagements = (f) => !!(f && (f.altHautCode || f.altHautDist || f.altHautFuel));
// Contour d'un texte (lettres du modèle) : chemin SVG en unités 827, début x (points PDF), ligne de base y (unités).
export function cheminTexte(t, xPt, yBase, taille) {
  const k = taille / S / CADRATIN;
  let x = xPt / S, d = '';
  for (const ch of t) {
    const g = GLYPHES[ch];
    if (!g) continue;
    const x0 = x;
    d += g.d.replace(/([MLQCZ])([^MLQCZ]*)/g, (m, c, a) => {
      const v = a.trim() ? a.trim().split(/\s+/).map(Number) : [];
      const p = [];
      for (let i = 0; i < v.length; i += 2) p.push(`${+(x0 + v[i] * k).toFixed(2)} ${+(yBase - v[i + 1] * k).toFixed(2)}`);
      return c + p.join(' ');
    });
    x += g.a * k;
  }
  return d;
}
function formesDeuxDegagements() {
  const [mx, my, ml, mh] = ALT_MASQUE, [px, py, pl, ph] = ALT_POINTILLE, m = ALT_MODELE;
  const out = [{ type: 'rect', x: mx, y: my, l: ml, h: mh, remplissage: '#ffffff', cle: 'altMasque' }];
  ALT_BASES.forEach((b, i) => {
    const y = m.basePolice + (b - m.base);
    const d = [[`ALT ${i + 1}`, m.x[0]], ['/', m.x[1]], ['Nm /', m.x[2]], ['Kg', m.x[3]]].map(([t, x]) => cheminTexte(t, x, y, m.taille)).join('');
    out.push({ type: 'chemin', d, remplissage: NOIR, cle: `altLigne${i + 1}` });
  });
  // pointillé du modèle sous la ligne du bas
  out.push({ type: 'decalage', copie: true, x: px, y: py, l: pl, h: ph, dy: ALT_BASES[1] - m.base, cle: 'altPointille' });
  return out;
}
// Zones de tap des cases de dégagement : deux lignes quand il y a deux dégagements.
export function zoneChamp(cle, f) {
  const c = champ(cle);
  if (!c || !deuxDegagements(f) || !CHAMPS_DEGAGEMENTS.includes(cle)) return c && c.zone;
  const [x, , l] = c.zone;
  return cle.startsWith('altHaut') ? [x, 180, l, 27] : [x, 209, l, 37];
}
export const champ = (cle) => CHAMPS.find((c) => c.cle === cle);

const deux = (n) => String(n).padStart(2, '0');

// Découpe une heure « HHMM » en [heures, minutes] (sur 2 chiffres).
export function decouperHeure(v) {
  const m = /^(\d{1,2})(\d{2})$/.exec(String(v || ''));
  if (!m) return ['', ''];
  return [deux(+m[1]), deux(+m[2])];
}

// Découpe « 1.3 » en ['1', '3'].
export function decouperDixieme(v) {
  const m = /^(\d+)\.(\d)$/.exec(String(v || ''));
  return m ? [m[1], m[2]] : ['', ''];
}

// ---------- v1.15 : F70 roulage, F69 arrivée prévue, F71 estimation de l'arrivée bloc ----------
// F70 : roulage ajouté au temps de vol prévu du log (réglable : 0 à 0,5 ; 0,2 par défaut ; gardé sur l'appareil).
export const ROULAGE_DEFAUT = 0.2;
const CLE_ROULAGE = 'fsv-roulage';
export function lireRoulage() {
  try { const v = localStorage.getItem(CLE_ROULAGE); if (v !== null && /^0(\.[0-5])?$/.test(v)) return +v; } catch (_) { /* défaut */ }
  return ROULAGE_DEFAUT;
}
export function ecrireRoulage(v) { try { localStorage.setItem(CLE_ROULAGE, String(Math.max(0, Math.min(0.5, Math.round(+v * 10) / 10)))); } catch (_) { /* rien */ } }
// « 0.5 » + 0,2 → « 0.7 » (en dixièmes entiers, sans erreur d'arrondi).
export function plusRoulage(t, r) {
  const m = /^(\d+)\.(\d)$/.exec(String(t || ''));
  if (!m) return t;
  const d = +m[1] * 10 + +m[2] + Math.round((+r || 0) * 10);
  return `${Math.floor(d / 10)}.${d % 10}`;
}
// F69 : heure + temps en dixièmes (1 dixième = 6 min), passage de minuit compris : « 0830 » + « 0.7 » → « 0912 ».
export function arriveePrevue(heure, t) {
  const h = /^(\d{2})(\d{2})$/.exec(String(heure || ''));
  const d = /^(\d+)\.(\d)$/.exec(String(t || ''));
  if (!h || !d) return '';
  const min = (+h[1] * 60 + +h[2] + (+d[1] * 10 + +d[2]) * 6) % 1440;
  return deux(Math.floor(min / 60)) + deux(min % 60);
}
// F71 : estimation de l'arrivée bloc (case jaune de droite) : départ bloc + temps prévu, tant que l'arrivée réelle
// n'est pas tapée. Jamais gardée dans la fiche : calculée pour l'affichage et l'impression seulement.
// v1.18 (F80) : prévision du carburant à l'arrivée (case verte de droite) : carburant départ tapé − carburant d'étape
// prévu (ovale violet), roulage non retiré ; tant que le vrai carburant d'arrivée n'est pas tapé. Ne compte jamais
// (ni conso, ni Δ, ni Carnet, ni synchro) : seulement dessinée.
export const previsionFuelArr = (f) => {
  if (!f || f.fuelArr || !/^\d+$/.test(f.fuelDep || '') || !/^\d+$/.test(f.conso || '')) return '';
  const r = +f.fuelDep - +f.conso;
  return r >= 0 ? String(r) : '';
};
// v1.34 (F126), v1.44 (F141) : ovales de droite.
// « Fuel TO » affiché = case verte de départ si elle est tapée, sinon f.fuelTO (log ou tapé à la main) ; f.fuelTOForce :
// f.fuelTO tapé dans l'ovale (ou remis au log) APRÈS la case verte : la dernière saisie gagne.
// « Qté Atterrissage si Fuel TO » = Fuel TO affiché − carburant d'étape (sans roulage). Valeur du log tant que ni l'un ni
// l'autre n'a changé. f.fuelLdgMode : 'main' = tapé à la main, jamais recalculé ; 'log' = « Valeur LOG » touché, gardé
// jusqu'au prochain changement d'un carburant. Rien n'est écrit dans la fiche : calculé pour l'écran et l'impression.
const entierKg = (v) => (/^\d+$/.test(v || '') ? String(+v) : '');
export function atterrissageManuel(f) {
  if (!f || !f.fuelLdg) return false;
  if (f.fuelLdgMode) return f.fuelLdgMode === 'main';
  const v = f.valeursLog && f.valeursLog.fuelLdg; // tapé avant la v1.44 : différent du log
  return !!v && v !== f.fuelLdg;
}
export function ovalesCarburant(f) {
  if (!f) return { fuelTO: '', fuelLdg: '' };
  const vert = entierKg(f.fuelDep) !== '' && !(f.fuelTOForce && f.fuelTO);
  const fuelTO = vert ? entierKg(f.fuelDep) : f.fuelTO;
  if (f.fuelLdgMode === 'log' || atterrissageManuel(f)) return { fuelTO, fuelLdg: f.fuelLdg };
  const vl = f.valeursLog;
  const change = vl ? entierKg(fuelTO) !== entierKg(vl.fuelTO) || entierKg(f.conso) !== entierKg(vl.conso) : vert || !!f.carburantModifie;
  if (!change && (f.fuelLdg || !vert)) return { fuelTO, fuelLdg: f.fuelLdg };
  const r = entierKg(fuelTO) !== '' && entierKg(f.conso) !== '' ? +fuelTO - +f.conso : -1;
  return { fuelTO, fuelLdg: r >= 0 ? String(r) : '' };
}
// Un carburant de la fiche vient de changer (case verte, Fuel TO, étape, atterrissage) : repères ci-dessus tenus à jour.
export function carburantChange(f, cle, duLog = false) {
  if (cle === 'fuelLdg') {
    if (f.fuelLdg) f.fuelLdgMode = duLog ? 'log' : 'main'; else delete f.fuelLdgMode;
    return;
  }
  if (!['fuelDep', 'fuelTO', 'conso'].includes(cle)) return;
  if (cle === 'fuelDep') delete f.fuelTOForce;
  if (cle === 'fuelTO') { if (f.fuelTO && f.fuelDep) f.fuelTOForce = true; else delete f.fuelTOForce; }
  if (cle !== 'fuelDep' && !f.valeursLog) f.carburantModifie = true; // log introuvable : pas de comparaison possible
  if (f.fuelLdgMode === 'log') delete f.fuelLdgMode;
  if (!f.fuelLdg && f.valeursLog && f.valeursLog.fuelLdg) f.fuelLdg = f.valeursLog.fuelLdg;
}
// Valeur montrée dans une case (les deux ovales de droite peuvent être calculés).
export const valeurAffichee = (f, cle) => (cle === 'fuelTO' || cle === 'fuelLdg' ? ovalesCarburant(f)[cle] : f[cle]) ?? '';
// v1.45 : les trois carburants violets TELS QU'AFFICHÉS, gardés dans la fiche pour Weight & Balance (kg entiers ; null =
// rien d'affiché). Même fonction que l'écran et le PDF (textesFiche) : jamais une deuxième règle. → vrai si l'un a changé.
export const CHAMPS_AFFICHES = { fuelTOAffiche: 'fuelTO', etapeFuelAffiche: 'conso', fuelLdgAffiche: 'fuelLdg' };
export function poserAffiches(f) {
  let change = false;
  for (const [champAffiche, cle] of Object.entries(CHAMPS_AFFICHES)) {
    const v = entierKg(valeurAffichee(f, cle));
    const n = v === '' ? null : +v;
    if (f[champAffiche] !== n) { f[champAffiche] = n; change = true; }
  }
  return change;
}
// v1.47 (F144, F145, F146) : valeurs par défaut des fiches d'avant la v1.47 (appelé seulement après une synchro réussie).
// psc : PNC de la FDM du jour, sinon ''. → vrai si quelque chose a été posé.
export const DEFAUTS_FICHE = { config: 'Pax', psc: '', refuelling: false };
export function poserDefauts(f, psc = '') {
  let change = false;
  for (const [k, v] of Object.entries({ ...DEFAUTS_FICHE, psc: psc || '' })) if (f[k] === undefined) { f[k] = v; change = true; }
  return change;
}
// v1.34 (F128) : chevauchement des horaires prévus : pour chaque paire d'étapes consécutives d'une même journée
// (fiches triées), arrivée prévue de N (ETA) après le départ prévu de N+1 (ETD). Passage de minuit compris.
const minutesHHMM = (v) => { const m = /^(\d{2})(\d{2})$/.exec(String(v || '')); return m ? +m[1] * 60 + +m[2] : null; };
export function conflitsHoraires(fiches) {
  const out = [];
  for (let i = 0; i + 1 < fiches.length; i++) {
    const a = fiches[i], b = fiches[i + 1];
    if (!a || !b || a.type || b.type || a.date !== b.date) continue;
    const dA = minutesHHMM(a.etd), eA = minutesHHMM(a.eta), dB = minutesHHMM(b.etd);
    if (eA === null || dB === null) continue;
    const base = dA === null ? eA : dA;
    const fin = eA < base ? eA + 1440 : eA; // arrivée après minuit
    const debut = dB < base - 720 ? dB + 1440 : dB; // v1.35 : lendemain seulement si plus de 12 h avant
    if (fin > debut) out.push({ a, b, eta: a.eta, etd: b.etd });
  }
  return out;
}
export const estimationArrivee = (f) => (f && f.blocDep && !f.blocArr ? arriveePrevue(f.blocDep, f.tempsVol) : '');

// Minutes → dixièmes d'heure, arrondi SUPÉRIEUR (1h18 → 1.3 ; 1h12 → 1.2).
export function minutesEnDixiemes(minutes) {
  const d = Math.ceil(minutes / 6 - 1e-9);
  return `${Math.floor(d / 10)}.${d % 10}`;
}

const minutesHeure = (v) => { const m = /^(\d{2})(\d{2})$/.exec(String(v || '')); return m ? +m[1] * 60 + +m[2] : null; };

// ---------- Valeurs calculées ----------
// v1.28 (F103) : heures bloc tapées en LOC : temps bloc calculé sur les heures converties en UTC (différent seulement si
// départ et arrivée n'ont pas le même fuseau). blocUtc(f) → { ma, mb } (ms UTC) ou null (heures prises telles quelles).
let blocUtc = () => null;
export function definirBlocUtc(fn) { blocUtc = fn; }
export function calculs(f) {
  const c = {};
  const n = /^\d+$/.test(f.pax || '') ? +f.pax : null;
  // F92 : total PAX = chiffre imprimé (2, 1 ou 0) + passagers tapés ; POB = total + 2 pilotes
  const b = paxBase(f);
  c.paxTotal = n === null ? '' : String(b + n);
  c.pob = n === null ? '' : String(b + n + 2);
  const d = minutesHeure(f.blocDep), a = minutesHeure(f.blocArr);
  c.tempsBloc = d === null || a === null ? '' : minutesEnDixiemes((a - d + 1440) % 1440);
  const u = c.tempsBloc !== '' ? blocUtc(f) : null;
  if (u) c.tempsBloc = minutesEnDixiemes(Math.round((u.mb - u.ma) / 60000));
  const fd = /^\d+$/.test(f.fuelDep || '') ? +f.fuelDep : null;
  const fa = /^\d+$/.test(f.fuelArr || '') ? +f.fuelArr : null;
  c.consoReelleInvalide = fd !== null && fa !== null && fa > fd;
  c.consoReelle = fd !== null && fa !== null && fa <= fd ? String(fd - fa) : '';
  // Δ = consommé réel − délestage prévu (rien si l'un des deux manque).
  c.delta = c.consoReelle !== '' && /^\d+$/.test(f.conso || '') ? +c.consoReelle - +f.conso : null;
  return c;
}

// « Δ -99 kg » : signe toujours affiché.
export const texteDelta = (d) => (d === null ? '' : `${d > 0 ? '+' : ''}${d} kg`);
export const DELTA = { x: 400, base: 546, taille: 15 }; // centré sur x = 400, Helvetica-Bold 15 pt
// Ovale du délestage prévu (v1.6) : l'ovale imprimé du modèle est effacé et redessiné 15 unités plus bas.
// v1.47 (F144) : ovale du bas à droite (mesuré sur le modèle : trait de 1 pt) : plein refait = même ovale repassé en bleu, 2 pt,
// et « REFUELLING » entre l'ovale et la ligne noire du bas de la fiche (y 616,67).
export const OVALE_REFUELLING = { cx: 722.6, cy: 582, rx: 67.9, ry: 24, trait: 2, texte: 'REFUELLING', taille: 7, base: 615.6, couleur: '#1e9be0' }; // v1.48 (F149) : bleu clair
export const OVALE_DELESTAGE = { effacer: [322, 536, 156, 61], cx: 400, cy: 581.25, rx: 72.5, ry: 26.25, trait: 1 };

// Triangle « Δ » dessiné (Helvetica n'a pas ce caractère) : contour épais = triangle extérieur moins triangle
// intérieur (tracé en sens inverse), rempli. Même tracé à l'écran (SVG) et dans le PDF.
function cheminDelta(x0, base, taille) {
  const h = (taille * 0.72) / S; // hauteur des capitales
  const l = (taille * 0.68) / S;
  const e = (taille * 0.13) / S; // épaisseur du trait (gras)
  const A = [x0, base], B = [x0 + l / 2, base - h], C = [x0 + l, base];
  // Triangle intérieur = réduction autour du centre du cercle inscrit : trait d'épaisseur e sur les 3 côtés.
  const cote = Math.hypot(l / 2, h);
  const per = (l + 2 * cote) / 2;
  const r = (l * h) / 2 / per;
  const I = [x0 + l / 2, base - r];
  const k = Math.max(0, (r - e) / r);
  const int = [A, C, B].map(([x, y]) => [I[0] + k * (x - I[0]), I[1] + k * (y - I[1])]); // sens inverse
  const pts = (t) => t.map(([x, y], n) => `${n ? 'L' : 'M'}${x.toFixed(3)} ${y.toFixed(3)}`).join(' ') + ' Z';
  return { d: `${pts([A, B, C])} ${pts(int)}`, largeur: l };
}

// Formes dessinées par l'appli par-dessus le modèle : { type: 'rect' | 'ellipse' | 'chemin', ... } en unités 827.
// v1.15 (F68) : couleur du jour des cases jaune pâle du modèle (#F6F9D4 : cadre DATE, cadre des OACI, cadre du
// n° d'étape). Deux rectangles posés exactement sur l'intérieur de chaque case, en mode de fusion : « produit »
// (multiply) pour les canaux à assombrir, « densité couleur − » (color-dodge) pour ceux à éclaircir. Le fond
// #F6F9D4 devient exactement la couleur du jour ; le noir imprimé (« DATE: », trait) reste noir et net (écran :
// mix-blend-mode ; PDF : BlendMode, en vectoriel). Mesures du modèle (intérieur jaune) :
export const CASES_JOUR = [
  { x: 10.7, y: 47.0, l: 226.0, h: 43.7 }, // cadre DATE
  { x: 10.3, y: 103.0, l: 240.0, h: 44.7 }, // cadre des OACI
  { x: 373.3, y: 44.0, l: 58.0, h: 53.4 }, // cadre du n° d'étape
];
export const FOND_JAUNE = '#f6f9d4';
// J.1 (ou un seul jour), J.2, J.3, puis d'autres couleurs pâles distinctes (en boucle).
export const COULEURS_JOUR = ['#daf1ce', '#ceeeeb', '#fcdece', '#e4dcf6', '#f6dceb', '#dbe6f6'];
export const rangJour = (f) => { const m = /^J\.(\d+)$/.exec((f && f.jour) || ''); return m ? +m[1] : 1; };
export const couleurJour = (f) => COULEURS_JOUR[(rangJour(f) - 1) % COULEURS_JOUR.length];
// Couleurs des deux rectangles pour passer du jaune pâle à la couleur voulue, canal par canal :
// produit m = cible / jaune (si la cible est plus sombre, sinon 1) ; dodge d = 1 − jaune / cible (si plus claire,
// sinon 0). Le noir reste noir (0 × m = 0 ; 0 / (1 − d) = 0).
export function filtreJour(cible) {
  const v = (h, i) => parseInt(h.slice(1 + 2 * i, 3 + 2 * i), 16);
  const hex = (t) => '#' + t.map((x) => Math.max(0, Math.min(255, Math.round(x * 255))).toString(16).padStart(2, '0')).join('');
  const m = [], d = [];
  for (let i = 0; i < 3; i++) {
    const c = v(cible, i), y = v(FOND_JAUNE, i);
    m.push(c <= y ? c / y : 1);
    d.push(c > y ? 1 - y / c : 0);
  }
  return { multiplier: hex(m), eclaircir: d.some((x) => x > 0) ? hex(d) : null };
}
// Couleur obtenue (vérification) : jaune × m, puis / (1 − d).
export function teinteObtenue(cible) {
  const { multiplier, eclaircir } = filtreJour(cible);
  const v = (h, i) => (h ? parseInt(h.slice(1 + 2 * i, 3 + 2 * i), 16) / 255 : 0);
  return '#' + [0, 1, 2].map((i) => { const b = v(FOND_JAUNE, i) * v(multiplier, i); return Math.round(Math.min(1, b / (1 - v(eclaircir, i))) * 255).toString(16).padStart(2, '0'); }).join('');
}

// ---------- v1.50 (F151) : cases rectangulaires arrondies, À L'ÉCRAN SEULEMENT (js/cases.js ; jamais dans formesFiche) ----------
// Milieu du trait de chaque cadre [x0, y0, x1, y1], mesuré à l'écran, blocs remontés / descendus compris (PAX, FRET, SLOT).
// fond : couleur de la case (null : couleur du jour). Les ovales, le cercle POB et les lignes soulignées ne changent pas.
export const CASES = {
  date: { cadre: [9.95, 46.67, 237.5, 91.5], fond: null },
  route: { cadre: [9.77, 102.6, 251.07, 148.38], fond: null },
  etape: { cadre: [372.4, 43.5, 432.45, 98.2], fond: null },
  milan: { cadre: [282.2, 112.65, 455.8, 164.88], fond: '#eeeeee' },
  paxTotal: { cadre: [657.4, 35.05, 755.7, 106.75], fond: '#dee6ef' },
  fret: { cadre: [554.9, 114.1, 797.35, 172.5], fond: '#dee6ef' },
  slot: { cadre: [12.64, 337, 136.32, 379.3], fond: '#ffffff', trait: '#ff0000', epais: 2.4 }, // trait rouge du modèle gardé rouge
  blocDep: { cadre: [174.55, 421.4, 312.3, 470.3], fond: '#ffff00' },
  tempsBloc: { cadre: [331.6, 421.4, 469.35, 470.3], fond: '#ffff00' },
  blocArr: { cadre: [492.35, 420.85, 625.8, 470.95], fond: '#ffff00' },
  fuelDep: { cadre: [174.55, 478.45, 312.3, 525.05], fond: '#bbe33d' },
  consoReelle: { cadre: [330.75, 477.5, 468.75, 523.85], fond: '#bbe33d' },
  fuelArr: { cadre: [493.05, 477.5, 627.05, 524.2], fond: '#bbe33d' },
};

export function formesFiche(f) {
  const o = OVALE_DELESTAGE;
  const [ex, ey, el, eh] = o.effacer;
  const out = [
    // F33 : zones du modèle remontées (effacées en blanc, puis redessinées plus haut).
    ...ZONES_DECALEES.map((z) => ({ type: 'decalage', x: z.x, y: z.y, l: z.l, h: z.h, dy: DY_PAX })),
    // F76 : « H » du modèle remontés en exposant (effacés dans la couleur de la case, recopiés plus haut).
    ...H_DECALES.filter((z) => z.cle !== 'slot1').map((z) => ({ type: 'decalage', x: z.x, y: z.y, l: z.l, h: z.h, dy: z.dy, fond: z.fond })),
    ...formesSlot(f),
    // v1.27 (F104) : 2e dégagement : « / Nm / Kg » recopiés une ligne plus haut (copie : rien d'effacé)
    ...(deuxDegagements(f) ? formesDeuxDegagements() : []), // v1.28 (F105)
    { type: 'rect', x: ex, y: ey, l: el, h: eh, remplissage: '#ffffff' },
    { type: 'ellipse', cx: o.cx, cy: o.cy, rx: o.rx, ry: o.ry, trait: NOIR, epaisseur: o.trait },
    ...(f ? CASES_JOUR.map((c) => ({ type: 'teinte', x: c.x, y: c.y, l: c.l, h: c.h, ...filtreJour(couleurJour(f)) })) : []),
  ];
  // F92 : « 2 » imprimé masqué en blanc (dans le bloc PAX remonté) quand le chiffre choisi est 1 ou 0
  if (f && paxBase(f) !== PAX_BASE_DEFAUT) {
    const p = PAX_BASE, m = p.marge;
    out.push({ type: 'rect', x: p.x0 - m, y: dy(p.y0 - m), l: p.x1 - p.x0 + 2 * m, h: p.y1 - p.y0 + 2 * m, remplissage: '#ffffff', cle: 'paxBaseMasque' });
  }
  if (f && f.refuelling === true) { const r = OVALE_REFUELLING; out.push({ type: 'ellipse', cx: r.cx, cy: r.cy, rx: r.rx, ry: r.ry, trait: r.couleur, epaisseur: r.trait, cle: 'refuelling' }); } // F144
  const d = f ? calculs(f).delta : null;
  if (d !== null) {
    const g = placementDelta(d);
    out.push({ type: 'chemin', d: cheminDelta(g.xTriangle, DELTA.base, DELTA.taille).d, remplissage: g.couleur, cle: 'delta' });
  }
  return out;
}

// Position du triangle et du texte pour que l'ensemble « Δ -99 kg » soit centré sur x = 400.
function placementDelta(d) {
  const t = texteDelta(d);
  const lt = cheminDelta(0, 0, DELTA.taille).largeur;
  const esp = largeur(' ', 'hb', DELTA.taille) / S;
  const lx = largeur(t, 'hb', DELTA.taille) / S;
  const total = lt + esp + lx;
  const xTriangle = DELTA.x - total / 2;
  // v1.18 (F81) : consommé moins que prévu (Δ négatif) ou autant = bleu ; consommé plus (Δ positif) = rouge
  return { t, xTriangle, xTexte: xTriangle + lt + esp, couleur: d > 0 ? ROUGE : BLEU };
}

// « 40+250 » → « 40 + 250 = 290 kg » ; « 250 » → « 250 kg ».
export function texteFret(v) {
  const vals = String(v || '').split('+').filter(Boolean).map(Number);
  if (!vals.length) return '';
  if (vals.length === 1) return `${vals[0]} kg`;
  return `${vals.join(' + ')} = ${vals.reduce((a, b) => a + b, 0)} kg`;
}

// ---------- v1.41 (F139 SLOT) : une seule case SLOT (celle du haut du modèle) ----------
// Case du haut (bords extérieurs mesurés sur le modèle) : x 11,33 → 137, y 316 → 360,33. Case du bas : y 364,33 → 408,67 :
// masquée en blanc ; à sa place, la tolérance du créneau, centrée sous la case.
// f.slot1 : slot actif (« HHMM »), « CNL » ou vide ; f.slotHisto : [{ v, t }], le plus récent en premier (t : heure de
// l'appareil où il a été tapé, en ms ; 0 : inconnue). Le slot ne change jamais ETD, ETA, dixièmes ni contrôle F128.
// v1.42 : mot « SLOT » imprimé (y 290 → 306,33), case et tolérance descendus ensemble de DY_SLOT, vers le milieu de
// l'ancienne zone des 2 cases ; l'ovale ETD commence à y 426.
const DY_SLOT = 20;
export const SLOT_BASE = 352 + DY_SLOT;
export const SLOT_CNL = 'CNL';
const SLOT_CX = 74.17;
const SLOT_MASQUE = { x: 10, y: 363, l: 128.4, h: 47 }; // case du bas
const SLOT_BLOC = { x: 9, y: 288, l: 131, h: 74 }; // mot « SLOT » et case du haut
function formesSlot(f) {
  const h = H_DECALES.find((z) => z.cle === 'slot1');
  return [
    { type: 'rect', ...SLOT_MASQUE, remplissage: '#ffffff', cle: 'slotMasque' },
    { type: 'decalage', ...SLOT_BLOC, dy: DY_SLOT },
    // « H » imprimé : effacé dans la case descendue, recopié en exposant (rien n'est recopié pour « CNL »)
    { type: 'rect', x: h.x, y: h.y + DY_SLOT, l: h.l, h: h.h, remplissage: h.fond },
    ...(f && f.slot1 === SLOT_CNL ? [] : [{ type: 'decalage', copie: true, x: h.x, y: h.y, l: h.l, h: h.h, dy: +(h.dy + DY_SLOT).toFixed(2) }]),
  ];
}
export const SLOT_TOLERANCE = { t: '(-5 min / +10 min)', base: 375 + DY_SLOT, taille: 10 };
// Fiche d'avant la v1.41 : 2 cases → celle du bas (la plus récente) devient le slot actif, celle du haut passe dans
// l'historique ; une seule → slot actif. Même résultat sur tous les appareils ; sans effet sur une fiche déjà reprise.
export function migrerSlot(f) {
  if (f.slot2) {
    const vus = Array.isArray(f.slotHisto) ? f.slotHisto : [];
    f.slotHisto = [f.slot2, f.slot1, ...vus.map((x) => x.v)].filter((v, i, l) => v && l.indexOf(v) === i)
      .map((v) => vus.find((x) => x.v === v) || { v, t: 0 });
    f.slot1 = f.slot2;
    f.slot2 = '';
  } else if (!Array.isArray(f.slotHisto)) f.slotHisto = f.slot1 ? [{ v: f.slot1, t: 0 }] : [];
  return f;
}
// Slot tapé (ou CNL) : actif et en tête de l'historique, jamais en double.
export function historiqueSlot(f, v, t) {
  return [{ v, t }, ...(f.slotHisto || []).filter((x) => x.v !== v)];
}
export const FRET_LARGEUR_MAX = 226; // unités 827
export const FRET_TAILLE = 24;
export const FRET_TAILLE_MIN = 10;

// Liste des textes à poser pour une fiche :
// { cle, t, x (début du texte, unités 827), y, taille (pt), police, couleur, contour (pt) }.
// L'alignement (g / d / c) est calculé ici avec les mesures des polices : écran et PDF identiques.
export function textesFiche(f) {
  const out = [];
  const posee = (t, x, y, taille, style) => ({ t, x, y, taille, police: style.police, couleur: style.couleur, contour: style.contour || 0, largeur: largeur(t, style.police, taille) / S });
  const pose = (cle, t, x, y, taille, align, style = STYLE.bleu) => {
    if (t === '' || t == null) return;
    const texte = String(t);
    const l = largeur(texte, style.police, taille) / S;
    // 'e' (F67) : x est déjà le début du texte calculé sur l'encre
    const x0 = align === 'd' ? x - l : align === 'c' ? x - l / 2 : x;
    out.push({ cle, t: texte, x: x0, y, taille, police: style.police, couleur: style.couleur, contour: style.contour || 0, largeur: l, ...(style.aminci ? { aminci: style.aminci, fond: style.fond } : {}) });
  };
  const c = calculs(f);
  if (f.fdm) pose('fdm', `FDM ${f.fdm}`, FDM.x, FDM.base, FDM.taille, 'c', STYLE.noirGras);
  pose('date', f.date, 130, 82, 20, 'c');
  pose('dep', f.dep, 113, 138, 20, 'd');
  pose('arr', f.arr, 149, 138, 20, 'g');
  pose('jour', f.jour, 402, 38, 11, 'c'); // « J.2 » au-dessus de la case d'étape (non modifiable)
  // F67 : n° d'étape centré sur l'encre dans le cadre jaune
  if (f.etape) { const ce = CENTRES_ENCRE.etape; pose('etape', f.etape, debutEncre(f.etape, 'hb', 30, ce.cx), baseEncre(f.etape, 'hb', 30, ce.cy), 30, 'g'); }
  pose('indicatif', f.indicatif, 414, 152, 24, 'c');
  if (!deuxDegagements(f)) {
    pose('altCode', f.altCode, 133, 220, 20, 'c');
    pose('altDist', f.altDist, 231, 220, 20, 'c');
    pose('altFuel', f.altFuel, 386, 220, 20, 'c');
  } else {
    // v1.27 (F104) : deux lignes ; dans chaque colonne, les deux valeurs alignées à droite sur le même bord (unités sous
    // unités), l'ensemble centré sur la colonne d'origine.
    const [yHaut, yBas] = ALT_BASES; // v1.28 (F105) : ligne 1 (dessus), ligne 2 (« ALT 2 », pointillé)
    for (const [k, cx] of [['Code', 133], ['Dist', 231], ['Fuel', 386]]) {
      const h = f[`altHaut${k}`], b = f[`alt${k}`];
      const lmax = Math.max(...[h, b].filter((v) => v !== '' && v != null).map((v) => largeur(String(v), STYLE.bleu.police, 20) / S), 0);
      const bord = cx + lmax / 2;
      pose(`altHaut${k}`, h, bord, yHaut, 20, 'd');
      pose(`alt${k}`, b, bord, yBas, 20, 'd');
    }
  }
  // F67 : hauteur centrée sur l'encre des chiffres (alignement horizontal inchangé)
  const yE = (cle, t, ancienne) => (t ? baseEncre(t, 'hb', 24, CENTRES_ENCRE[cle].cy) : ancienne);
  pose('fl', f.fl, 402, yE('fl', f.fl, 297), 24, 'c');
  pose('nm', f.nm, 396, yE('nm', f.nm, 359), 24, 'c');
  const [ent, dix] = decouperDixieme(f.tempsVol);
  const yTv = yE('tempsVol', ent + dix, 408);
  pose('tempsVol', ent, 395, yTv, 24, 'd');
  pose('tempsVol', dix, 404, yTv, 24, 'g');
  const [dh, dm] = decouperHeure(f.etd);
  const yEtd = yE('etd', dh + dm, 463.7);
  pose('etd', dh, 67, yEtd, 24, 'd');
  pose('etd', dm, 84, yEtd, 24, 'g');
  const [ah, am] = decouperHeure(f.eta);
  const yEta = yE('eta', ah + am, 459.4);
  pose('eta', ah, 714, yEta, 24, 'd');
  pose('eta', am, 731, yEta, 24, 'g');
  // Carburant PRÉVU : violet, Black Ops One 22 pt
  pose('conso', valeurAffichee(f, 'conso'), 431, 591.4, 22, 'd', STYLE.prevu); // ovale redessiné (v1.6), centré par mesure (596 → 591,4)
  out.push({ ...posee('Kg', 436, 592, 13, STYLE.normal), cle: 'consoKg', fixe: true });
  if (c.delta !== null) {
    const g = placementDelta(c.delta);
    pose('delta', g.t, g.xTexte, DELTA.base, DELTA.taille, 'g', { police: 'hb', couleur: g.couleur });
  }
  // F126, F141 : ovales recalculés (affichage et impression ; les valeurs du log restent gardées dans la fiche)
  pose('fuelLdg', valeurAffichee(f, 'fuelLdg'), 759, 510.7, 22, 'd', STYLE.prevu); // ovale du haut
  pose('fuelTO', valeurAffichee(f, 'fuelTO'), 756, 592, 22, 'd', STYLE.prevu); // ovale du bas
  if (f.refuelling === true) { const r = OVALE_REFUELLING; pose('refuelling', r.texte, r.cx, r.base, r.taille, 'c', { ...STYLE.bleu, couleur: r.couleur }); } // v1.47 (F144)
  // Mini décollage (v1.6 : rouge ; rempli par défaut depuis le log : « Min required » et destination)
  pose('miniKg', f.miniKg, 111, 518, 22, 'd', STYLE.prevuRouge);
  pose('miniCode', f.miniCode, 78, 597.4, 22, 'c', STYLE.prevuRouge);
  // PAX, cadre bleu (2 + n), POB (cadre + 2)
  // F92 : chiffre imprimé remplacé (1 ou 0), noir, centré sur l'encre du « 2 » du modèle
  const pb = paxBase(f);
  if (pb !== PAX_BASE_DEFAUT) {
    const t = String(pb), tl = taillePaxBase(), p = PAX_BASE;
    pose('paxBase', t, debutEncre(t, 'h', tl, (p.x0 + p.x1) / 2), baseEncre(t, 'h', tl, dy((p.y0 + p.y1) / 2)), tl, 'g', STYLE.normal);
  }
  pose('pax', f.pax, 608, dy(127), 20, 'c');
  if (c.paxTotal) {
    // F34 : 36 pt, centré horizontalement et verticalement dans le cadre bleu (remonté).
    const lt = largeur(c.paxTotal, 'hb', PAX_TOTAL.taille) / S;
    const taille = lt <= PAX_TOTAL.largeurMax ? PAX_TOTAL.taille : Math.floor(PAX_TOTAL.taille * PAX_TOTAL.largeurMax / lt * 10) / 10;
    const cx = (CADRE_PAX.x0 + CADRE_PAX.x1) / 2, cy = dy((CADRE_PAX.y0 + CADRE_PAX.y1) / 2);
    // F67 : centré sur l'encre
    pose('paxTotal', c.paxTotal, debutEncre(c.paxTotal, 'hb', taille, cx), baseEncre(c.paxTotal, 'hb', taille, cy), taille, 'g');
  }
  if (c.pob) { // v1.58 (F168 bis) : contour fixe (chemin), le même à l'écran et dans le PDF
    const { d, x, y, largeur: l } = cheminPob(c.pob, CENTRES_ENCRE.pob.cx, dy(CENTRES_ENCRE.pob.cy), 48);
    out.push({ cle: 'pob', t: c.pob, chemin: d, x, y, taille: 48, police: 'hb', couleur: ROUGE, contour: 0, largeur: l });
  }
  // FRET : rapetissé pour tenir dans 226 unités (minimum 10 pt)
  const tf = texteFret(f.fret);
  if (tf) {
    const l24 = largeur(tf, 'hb', FRET_TAILLE) / S;
    const taille = l24 <= FRET_LARGEUR_MAX ? FRET_TAILLE : Math.max(FRET_TAILLE_MIN, Math.floor(FRET_TAILLE * FRET_LARGEUR_MAX / l24 * 10) / 10);
    // Centré dans la case : ligne de base 187,1 en 24 pt (mesuré : 185,1 en 19,9 pt) ; elle remonte quand la taille diminue.
    pose('fret', tf, 677, dy(187.1) - (FRET_TAILLE - taille) * 0.36 / S, taille, 'c');
  }
  // SLOT (v1.6) : écriture manuscrite rouge (Patrick Hand faux gras) 28 pt, le « H » imprimé entre les deux
  if (f.slot1 === SLOT_CNL) pose('slot1', SLOT_CNL, SLOT_CX, SLOT_BASE, 28, 'c', STYLE.mainRouge); // v1.41
  else {
    const [sh, sm] = decouperHeure(f.slot1);
    pose('slot1', sh, 64, SLOT_BASE, 28, 'd', STYLE.mainRouge);
    pose('slot1', sm, 87, SLOT_BASE, 28, 'g', STYLE.mainRouge);
  }
  pose('slotTolerance', SLOT_TOLERANCE.t, SLOT_CX, SLOT_TOLERANCE.base, SLOT_TOLERANCE.taille, 'c', STYLE.slotTolerance);
  // Cases jaunes : heures bloc réelles + temps calculé (Patrick Hand 30 pt, faux gras)
  const [bdh, bdm] = decouperHeure(f.blocDep);
  pose('blocDep', bdh, 231, 459.7, 30, 'd', STYLE.main);
  pose('blocDep', bdm, 258, 459.7, 30, 'g', STYLE.main);
  const [te, td] = decouperDixieme(c.tempsBloc);
  pose('tempsBloc', te, 392, 459.4, 30, 'd', STYLE.main);
  pose('tempsBloc', td, 407, 459.4, 30, 'g', STYLE.main);
  const [bah, bam] = decouperHeure(f.blocArr);
  pose('blocArr', bah, 547, 459.7, 30, 'd', STYLE.main);
  pose('blocArr', bam, 574, 459.7, 30, 'g', STYLE.main);
  // F71 : estimation (Helvetica trait fin, bleu foncé, présentée comme l'arrivée prévue de l'ovale : « 09 H 12 »,
  // de part et d'autre du « H » imprimé de la case)
  // F75 : mêmes taille et places que l'heure réelle, écriture amincie.
  const [eh, em] = decouperHeure(estimationArrivee(f));
  pose('estimArr', eh, 547, 459.7, 30, 'd', STYLE.estimation);
  pose('estimArr', em, 574, 459.7, 30, 'g', STYLE.estimation);
  // Cases vertes : carburant réel
  pose('fuelDep', f.fuelDep, 276, 514, 30, 'd', STYLE.main);
  pose('consoReelle', c.consoReelle, 432, 514, 30, 'd', STYLE.main);
  pose('fuelArr', f.fuelArr, 591, 514, 30, 'd', STYLE.main);
  pose('fuelArrPrev', previsionFuelArr(f), 591, 514, 30, 'd', STYLE.estimationVert); // F80 : même place, écriture fine
  return out;
}

// Normalise une valeur saisie selon le type du champ. Renvoie { ok, valeur, erreur }.
export function normaliser(type, brut) {
  const v = String(brut ?? '').trim();
  if (v === '') return { ok: true, valeur: '' };
  switch (type) {
    case 'nombre':
    case 'carburant': {
      const n = v.replace(/\s/g, '');
      return /^\d{1,6}$/.test(n) ? { ok: true, valeur: String(+n) } : { ok: false, erreur: 'Nombre entier attendu.' };
    }
    case 'fret': {
      const n = v.replace(/\s/g, '').replace(/kg$/i, '');
      if (!/^\d{1,6}(\+\d{1,6})*$/.test(n)) return { ok: false, erreur: 'Nombres entiers séparés par « + » attendus, par exemple 40 + 250.' };
      return { ok: true, valeur: n.split('+').map(Number).join('+') };
    }
    case 'fdm': {
      // 7 chiffres tapés : 3 pour le numéro, 4 pour l'année (« 0342026 » → « 034/2026 ») ; « 34/2026 » accepté aussi.
      const n = v.replace(/\s/g, '');
      let m = /^(\d{3})(\d{4})$/.exec(n) || /^(\d{1,5})\/(\d{4})$/.exec(n);
      if (!m) return { ok: false, erreur: '7 chiffres attendus : numéro (3) puis année (4), par exemple 0342026.' };
      return { ok: true, valeur: `${numeroFdm(m[1])}/${m[2]}` };
    }
    case 'oaci': {
      const n = v.toUpperCase().replace(/\s/g, '');
      return /^[A-Z0-9]{3,4}$/.test(n) ? { ok: true, valeur: n } : { ok: false, erreur: 'Code OACI de 4 lettres attendu.' };
    }
    case 'indicatif': {
      const n = v.toUpperCase().replace(/\s/g, '');
      return /^[A-Z0-9]{1,6}$/.test(n) ? { ok: true, valeur: n } : { ok: false, erreur: 'Lettres et chiffres uniquement.' };
    }
    case 'date': {
      const m = /^(\d{1,2})\D+(\d{1,2})\D+(\d{4})$/.exec(v) || /^(\d{2})(\d{2})(\d{4})$/.exec(v);
      if (!m) return { ok: false, erreur: 'Date attendue au format JJ/MM/AAAA.' };
      const [j, mo, a] = [+m[1], +m[2], +m[3]];
      if (j < 1 || j > 31 || mo < 1 || mo > 12) return { ok: false, erreur: 'Date invalide.' };
      return { ok: true, valeur: `${deux(j)}/${deux(mo)}/${a}` };
    }
    case 'heure': {
      const m = /^(\d{1,2})\D*(\d{2})$/.exec(v.replace(/\s*[hH:]\s*/, ':').replace(/[zZ]$/, ''));
      if (!m || +m[1] > 23 || +m[2] > 59) return { ok: false, erreur: 'Heure attendue, par exemple 1145 ou 11:45.' };
      return { ok: true, valeur: deux(+m[1]) + m[2] };
    }
    case 'dixieme': {
      const m = /^(\d{1,2})(?:[.,](\d))?$/.exec(v);
      return m ? { ok: true, valeur: `${+m[1]}.${m[2] || '0'}` } : { ok: false, erreur: 'Durée attendue en heures et dixièmes, par exemple 1.3.' };
    }
    default: return { ok: true, valeur: v };
  }
}

// Numéro de FDM sur 3 chiffres (zéros devant) ; plus de 3 chiffres significatifs : tel quel (« 00912 » → « 912 »).
export function numeroFdm(n) {
  const s = String(n || '').replace(/^0+(?=\d)/, '');
  return s.length >= 3 ? s : s.padStart(3, '0');
}

// Valeur présentée dans la boîte de saisie.
export function valeurPourSaisie(type, v) {
  if (!v) return '';
  if (type === 'fdm') { const m = /^(\d+)\/(\d{4})$/.exec(v); return m && m[1].length === 3 ? m[1] + m[2] : String(v); }
  if (type === 'heure') { const [h, m] = decouperHeure(v); return `${h}${m}`; }
  if (type === 'fret') return String(v).split('+').join(' + ');
  return String(v);
}

// v1.35 (F132) : ordre des étapes = celui du log. Une heure tapée à la main (ETD, ETA, heures bloc…) ne change JAMAIS
// l'ordre : on prend l'heure de départ ORIGINALE du log (valeurs du log gardées à part, F127), pas la valeur tapée.
export const etdOrigine = (f) => (f && f.valeursLog && f.valeursLog.etd) || (f && f.etd) || '9999';
const cleJour = (f) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((f && f.date) || ''); return m ? `${m[3]}${m[2]}${m[1]}` : '99999999'; };
// Clé de tri : date du vol puis heure de départ ORIGINALE du log.
export function cleTri(f) {
  return `${cleJour(f)}-${etdOrigine(f)}`;
}
// Ordre des étapes (le même partout : flèches, « Étape N / M », boutons, Récapitulatif, Carnet, F128, J.1/J.2, archives,
// impression) : par journée ; dans une journée, le numéro d'étape quand TOUTES les étapes du jour ont un numéro venu de
// la FDM ou tapé (tous différents), sinon l'heure de départ originale du log ; enfin l'ordre de création.
// Renvoie une NOUVELLE liste (la liste donnée n'est pas modifiée).
export function ordonnerEtapes(liste) {
  const parJour = new Map();
  for (const f of liste) { const j = cleJour(f); if (!parJour.has(j)) parJour.set(j, []); parJour.get(j).push(f); }
  const out = [];
  for (const j of [...parJour.keys()].sort()) {
    const jour = parJour.get(j);
    const nums = jour.map((f) => (f.etapeManuelle && /^\d+$/.test(f.etape || '') ? +f.etape : null));
    const parNumero = nums.every((n) => n !== null) && new Set(nums).size === nums.length;
    out.push(...jour.slice().sort((a, b) => (parNumero ? +a.etape - +b.etape : 0) || etdOrigine(a).localeCompare(etdOrigine(b)) || (a.cree || 0) - (b.cree || 0)));
  }
  return out;
}

// Numéro d'étape automatique : 1, 2, 3… dans l'ordre des fiches (déjà triées par date puis heure de départ),
// en repartant de 1 à chaque nouvelle date. Une valeur tapée à la main (etapeManuelle) est gardée telle quelle
// et les fiches suivantes continuent à partir d'elle. Renvoie les fiches modifiées (à enregistrer).
// Rang du jour (« J.1 », « J.2 »…) : rang de la date de la fiche parmi les dates présentes (la plus ancienne = J.1).
// Rien quand une seule date est présente. Les fiches arrivent triées (date puis ETD).
export function numeroterEtapes(fiches) {
  const changees = new Set();
  const dates = [...new Set(fiches.map((f) => f.date))];
  let n = 0;
  let jour = null;
  for (const f of fiches) {
    const rang = dates.length > 1 ? `J.${dates.indexOf(f.date) + 1}` : '';
    if ((f.jour || '') !== rang) { f.jour = rang; changees.add(f); }
    if (f.date !== jour) { jour = f.date; n = 0; }
    if (f.etapeManuelle && /^\d+$/.test(f.etape || '')) { n = +f.etape; continue; }
    n += 1;
    if (f.etape !== String(n) || f.etapeManuelle) {
      f.etape = String(n);
      f.etapeManuelle = false;
      changees.add(f);
    }
  }
  return [...changees];
}
