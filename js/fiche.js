// Définition des champs de la fiche et mise en page (validée, ne pas changer sans demande).
// Coordonnées en « unités 827 » depuis le coin HAUT-GAUCHE de la page A4 portrait du modèle.
// En points PDF : X = x × S, Y = 841.92 − y × S, avec S = 595.32 / 827 (Y = ligne de base).

import { largeur } from './polices.js';

export const PAGE_L = 595.32;
export const PAGE_H = 841.92;
export const S = PAGE_L / 827;
export const PAGE_H_U = PAGE_H / S; // hauteur de la page en unités 827 (≈ 1169,6)

// Zone de la fiche (moitié haute) = image de fond ; zone des notes en dessous.
export const ZONE_ECRAN = { l: 827, h: 630 };
export const ZONE_NOTES = { gauche: 10, droite: 817, haut: 632, bas: 1150 };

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
};

// Champs remplissables.
//  source : 'log' (lu dans le log de nav) ou 'saisie' (tapé dans l'appli).
//  type   : 'nombre', 'carburant', 'oaci', 'indicatif', 'date', 'heure', 'dixieme', 'fret'.
//  zone   : rectangle de tap [x, y, largeur, hauteur] en unités 827.
export const CHAMPS = [
  { cle: 'date', libelle: 'Date du vol', source: 'log', type: 'date', zone: [60, 50, 176, 40] },
  { cle: 'dep', libelle: 'Départ (OACI)', source: 'log', type: 'oaci', zone: [14, 105, 112, 42] },
  { cle: 'arr', libelle: 'Arrivée (OACI)', source: 'log', type: 'oaci', zone: [134, 105, 114, 42] },
  { cle: 'etape', libelle: 'Numéro d’étape', source: 'saisie', type: 'nombre', zone: [372, 44, 60, 54] },
  { cle: 'indicatif', libelle: 'Indicatif MILAN', source: 'log', type: 'indicatif', zone: [372, 113, 82, 50] },
  { cle: 'altCode', libelle: 'Dégagement (OACI)', source: 'log', type: 'oaci', zone: [76, 190, 110, 38] },
  { cle: 'altDist', libelle: 'Distance dégagement (Nm)', source: 'log', type: 'nombre', zone: [198, 190, 72, 38] },
  { cle: 'altFuel', libelle: 'Carburant dégagement (kg)', source: 'log', type: 'carburant', zone: [326, 190, 112, 38] },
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
  { cle: 'pax', libelle: 'PAX (nombre de passagers)', source: 'saisie', type: 'nombre', zone: [580, 96, 58, 40] },
  { cle: 'fret', libelle: 'FRET (kg, ex. 40 + 250)', source: 'saisie', type: 'fret', zone: [555, 149, 242, 58] },
  { cle: 'slot1', libelle: 'SLOT (case du haut)', source: 'saisie', type: 'heure', zone: [12, 317, 124, 41] },
  { cle: 'slot2', libelle: 'SLOT (case du bas)', source: 'saisie', type: 'heure', zone: [12, 365, 124, 42] },
  { cle: 'blocDep', libelle: 'Heure bloc départ UTC', source: 'saisie', type: 'heure', zone: [175, 421, 137, 49] },
  { cle: 'blocArr', libelle: 'Heure bloc arrivée UTC', source: 'saisie', type: 'heure', zone: [493, 421, 134, 49] },
  { cle: 'fuelDep', libelle: 'Carburant réel au départ (kg)', source: 'saisie', type: 'carburant', zone: [175, 478, 137, 47] },
  { cle: 'fuelArr', libelle: 'Carburant réel à l’arrivée (kg)', source: 'saisie', type: 'carburant', zone: [493, 478, 134, 47] },
];

// Cases calculées (non tapables) : zone utilisée pour l'entourage orange et les tests.
export const ZONES_CALCULEES = {
  paxTotal: [657, 70, 98, 70],
  pob: [656, 280, 140, 125],
  tempsBloc: [331, 421, 138, 49],
  consoReelle: [331, 478, 138, 47],
};

export const CHAMPS_LOG = CHAMPS.filter((c) => c.source === 'log').map((c) => c.cle);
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

// Minutes → dixièmes d'heure, arrondi SUPÉRIEUR (1h18 → 1.3 ; 1h12 → 1.2).
export function minutesEnDixiemes(minutes) {
  const d = Math.ceil(minutes / 6 - 1e-9);
  return `${Math.floor(d / 10)}.${d % 10}`;
}

const minutesHeure = (v) => { const m = /^(\d{2})(\d{2})$/.exec(String(v || '')); return m ? +m[1] * 60 + +m[2] : null; };

// ---------- Valeurs calculées ----------
export function calculs(f) {
  const c = {};
  const n = /^\d+$/.test(f.pax || '') ? +f.pax : null;
  c.paxTotal = n === null ? '' : String(2 + n);
  c.pob = n === null ? '' : String(4 + n);
  const d = minutesHeure(f.blocDep), a = minutesHeure(f.blocArr);
  c.tempsBloc = d === null || a === null ? '' : minutesEnDixiemes((a - d + 1440) % 1440);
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
export function formesFiche(f) {
  const o = OVALE_DELESTAGE;
  const [ex, ey, el, eh] = o.effacer;
  const out = [
    { type: 'rect', x: ex, y: ey, l: el, h: eh, remplissage: '#ffffff' },
    { type: 'ellipse', cx: o.cx, cy: o.cy, rx: o.rx, ry: o.ry, trait: NOIR, epaisseur: o.trait },
  ];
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
  return { t, xTriangle, xTexte: xTriangle + lt + esp, couleur: d < 0 ? ROUGE : BLEU };
}

// « 40+250 » → « 40 + 250 = 290 kg » ; « 250 » → « 250 kg ».
export function texteFret(v) {
  const vals = String(v || '').split('+').filter(Boolean).map(Number);
  if (!vals.length) return '';
  if (vals.length === 1) return `${vals[0]} kg`;
  return `${vals.join(' + ')} = ${vals.reduce((a, b) => a + b, 0)} kg`;
}

export const SLOT_BASE = [352, 400]; // lignes de base des deux cases SLOT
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
    const x0 = align === 'd' ? x - l : align === 'c' ? x - l / 2 : x;
    out.push({ cle, t: texte, x: x0, y, taille, police: style.police, couleur: style.couleur, contour: style.contour || 0, largeur: l });
  };
  const c = calculs(f);
  pose('date', f.date, 130, 82, 20, 'c');
  pose('dep', f.dep, 113, 138, 20, 'd');
  pose('arr', f.arr, 149, 138, 20, 'g');
  pose('jour', f.jour, 402, 38, 11, 'c'); // « J.2 » au-dessus de la case d'étape (non modifiable)
  pose('etape', f.etape, 402, 85, 30, 'c');
  pose('indicatif', f.indicatif, 414, 152, 24, 'c');
  pose('altCode', f.altCode, 133, 220, 20, 'c');
  pose('altDist', f.altDist, 231, 220, 20, 'c');
  pose('altFuel', f.altFuel, 386, 220, 20, 'c');
  pose('fl', f.fl, 402, 297, 24, 'c');
  pose('nm', f.nm, 396, 359, 24, 'c');
  const [ent, dix] = decouperDixieme(f.tempsVol);
  pose('tempsVol', ent, 395, 408, 24, 'd');
  pose('tempsVol', dix, 404, 408, 24, 'g');
  const [dh, dm] = decouperHeure(f.etd);
  pose('etd', dh, 67, 463.7, 24, 'd');
  pose('etd', dm, 84, 463.7, 24, 'g');
  const [ah, am] = decouperHeure(f.eta);
  pose('eta', ah, 714, 459.4, 24, 'd');
  pose('eta', am, 731, 459.4, 24, 'g');
  // Carburant PRÉVU : violet, Black Ops One 22 pt
  pose('conso', f.conso, 431, 591.4, 22, 'd', STYLE.prevu); // ovale redessiné (v1.6), centré par mesure (596 → 591,4)
  out.push({ ...posee('Kg', 436, 592, 13, STYLE.normal), cle: 'consoKg', fixe: true });
  if (c.delta !== null) {
    const g = placementDelta(c.delta);
    pose('delta', g.t, g.xTexte, DELTA.base, DELTA.taille, 'g', { police: 'hb', couleur: g.couleur });
  }
  pose('fuelLdg', f.fuelLdg, 759, 510.7, 22, 'd', STYLE.prevu); // ovale du haut
  pose('fuelTO', f.fuelTO, 756, 592, 22, 'd', STYLE.prevu); // ovale du bas
  // Mini décollage (v1.6 : rouge ; rempli par défaut depuis le log : « Min required » et destination)
  pose('miniKg', f.miniKg, 111, 518, 22, 'd', STYLE.prevuRouge);
  pose('miniCode', f.miniCode, 78, 597.4, 22, 'c', STYLE.prevuRouge);
  // PAX, cadre bleu (2 + n), POB (cadre + 2)
  pose('pax', f.pax, 608, 127, 20, 'c');
  pose('paxTotal', c.paxTotal, 707, 118, 24, 'c');
  pose('pob', c.pob, 727, 359, 48, 'c', STYLE.rouge);
  // FRET : rapetissé pour tenir dans 226 unités (minimum 10 pt)
  const tf = texteFret(f.fret);
  if (tf) {
    const l24 = largeur(tf, 'hb', FRET_TAILLE) / S;
    const taille = l24 <= FRET_LARGEUR_MAX ? FRET_TAILLE : Math.max(FRET_TAILLE_MIN, Math.floor(FRET_TAILLE * FRET_LARGEUR_MAX / l24 * 10) / 10);
    // Centré dans la case : ligne de base 187,1 en 24 pt (mesuré : 185,1 en 19,9 pt) ; elle remonte quand la taille diminue.
    pose('fret', tf, 677, 187.1 - (FRET_TAILLE - taille) * 0.36 / S, taille, 'c');
  }
  // SLOT (v1.6) : écriture manuscrite rouge (Patrick Hand faux gras) 28 pt, le « H » imprimé entre les deux
  const [s1h, s1m] = decouperHeure(f.slot1);
  pose('slot1', s1h, 64, SLOT_BASE[0], 28, 'd', STYLE.mainRouge);
  pose('slot1', s1m, 87, SLOT_BASE[0], 28, 'g', STYLE.mainRouge);
  const [s2h, s2m] = decouperHeure(f.slot2);
  pose('slot2', s2h, 64, SLOT_BASE[1], 28, 'd', STYLE.mainRouge);
  pose('slot2', s2m, 87, SLOT_BASE[1], 28, 'g', STYLE.mainRouge);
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
  // Cases vertes : carburant réel
  pose('fuelDep', f.fuelDep, 276, 514, 30, 'd', STYLE.main);
  pose('consoReelle', c.consoReelle, 432, 514, 30, 'd', STYLE.main);
  pose('fuelArr', f.fuelArr, 591, 514, 30, 'd', STYLE.main);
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

// Valeur présentée dans la boîte de saisie.
export function valeurPourSaisie(type, v) {
  if (!v) return '';
  if (type === 'heure') { const [h, m] = decouperHeure(v); return `${h}${m}`; }
  if (type === 'fret') return String(v).split('+').join(' + ');
  return String(v);
}

// Clé de tri : date du vol puis heure de départ.
export function cleTri(f) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(f.date || '');
  const d = m ? `${m[3]}${m[2]}${m[1]}` : '99999999';
  return `${d}-${f.etd || '9999'}`;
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
