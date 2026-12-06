// Définition des champs de la fiche et mise en page (validée, ne pas changer).
// Coordonnées en « unités 827 » depuis le coin HAUT-GAUCHE de la page A4 portrait du modèle.
// En points PDF : X = x × S, Y = 841.92 − y × S, avec S = 595.32 / 827 (Y = ligne de base).

export const PAGE_L = 595.32;
export const PAGE_H = 841.92;
export const S = PAGE_L / 827;
export const COULEUR = '#0b2a8a';
export const COULEUR_RGB = [11 / 255, 42 / 255, 138 / 255];

// Zone de la fiche (moitié haute de la page) affichée à l'écran, en unités 827.
export const ZONE_ECRAN = { l: 827, h: 630 };

// Champs remplissables.
//  source : 'log' (lu dans le log de nav) ou 'saisie' (tapé dans l'appli).
//  type   : 'nombre', 'oaci', 'indicatif', 'date', 'heure', 'dixieme'.
//  zone   : rectangle de tap [x, y, largeur, hauteur] en unités 827.
export const CHAMPS = [
  { cle: 'date', libelle: 'Date du vol', source: 'log', type: 'date', zone: [60, 50, 176, 40] },
  { cle: 'dep', libelle: 'Départ (OACI)', source: 'log', type: 'oaci', zone: [14, 105, 112, 42] },
  { cle: 'arr', libelle: 'Arrivée (OACI)', source: 'log', type: 'oaci', zone: [134, 105, 114, 42] },
  { cle: 'etape', libelle: 'Numéro d’étape', source: 'saisie', type: 'nombre', zone: [372, 44, 60, 54] },
  { cle: 'indicatif', libelle: 'Indicatif MILAN', source: 'log', type: 'indicatif', zone: [372, 113, 82, 50] },
  { cle: 'altCode', libelle: 'Dégagement (OACI)', source: 'log', type: 'oaci', zone: [76, 190, 110, 38] },
  { cle: 'altDist', libelle: 'Distance dégagement (Nm)', source: 'log', type: 'nombre', zone: [198, 190, 72, 38] },
  { cle: 'altFuel', libelle: 'Carburant dégagement (kg)', source: 'log', type: 'nombre', zone: [326, 190, 112, 38] },
  { cle: 'fl', libelle: 'Niveau de vol (FL)', source: 'log', type: 'nombre', zone: [332, 258, 136, 56] },
  { cle: 'nm', libelle: 'Distance totale (Nm)', source: 'log', type: 'nombre', zone: [333, 325, 135, 43] },
  { cle: 'tempsVol', libelle: 'Temps de vol (h, dixièmes)', source: 'log', type: 'dixieme', zone: [332, 374, 135, 46] },
  { cle: 'etd', libelle: 'Heure de départ UTC', source: 'log', type: 'heure', zone: [7, 427, 136, 49] },
  { cle: 'eta', libelle: 'Heure d’arrivée UTC', source: 'log', type: 'heure', zone: [656, 424, 134, 46] },
  { cle: 'conso', libelle: 'Consommation d’étape (kg)', source: 'log', type: 'nombre', zone: [329, 542, 142, 50] },
  { cle: 'fuelTO', libelle: 'Carburant au décollage (kg)', source: 'log', type: 'nombre', zone: [658, 478, 136, 46] },
  { cle: 'fuelLdg', libelle: 'Carburant à l’atterrissage (kg)', source: 'log', type: 'nombre', zone: [656, 559, 134, 47] },
  { cle: 'miniKg', libelle: 'Mini décollage (kg)', source: 'saisie', type: 'nombre', zone: [5, 482, 145, 52] },
  { cle: 'miniCode', libelle: 'Mini décollage pour (OACI)', source: 'saisie', type: 'oaci', zone: [5, 561, 145, 51] },
];

export const CHAMPS_LOG = CHAMPS.filter((c) => c.source === 'log').map((c) => c.cle);
export const champ = (cle) => CHAMPS.find((c) => c.cle === cle);

const deux = (n) => String(n).padStart(2, '0');

// Découpe une heure « HHMM » en [heures, minutes] (minutes toujours sur 2 chiffres).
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

// Liste des textes à poser pour une fiche : { cle, t, x, y, taille (pt), align: 'g'|'d'|'c' }.
export function textesFiche(f) {
  const out = [];
  const pose = (cle, t, x, y, taille, align) => { if (t !== '' && t != null) out.push({ cle, t: String(t), x, y, taille, align }); };
  pose('date', f.date, 130, 79, 20, 'c');
  pose('dep', f.dep, 120, 135, 20, 'd');
  pose('arr', f.arr, 142, 135, 20, 'g');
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
  pose('etd', dh, 67, 466, 24, 'd');
  pose('etd', dm, 84, 466, 24, 'g');
  const [ah, am] = decouperHeure(f.eta);
  pose('eta', ah, 714, 463, 24, 'd');
  pose('eta', am, 731, 463, 24, 'g');
  pose('conso', f.conso, 438, 579, 24, 'd');
  pose('fuelTO', f.fuelTO, 759, 514, 24, 'd');
  pose('fuelLdg', f.fuelLdg, 756, 596, 24, 'd');
  pose('miniKg', f.miniKg, 111, 521, 24, 'd');
  pose('miniCode', f.miniCode, 78, 600, 24, 'c');
  return out;
}

// Normalise une valeur saisie selon le type du champ. Renvoie { ok, valeur, erreur }.
export function normaliser(type, brut) {
  const v = String(brut ?? '').trim();
  if (v === '') return { ok: true, valeur: '' };
  switch (type) {
    case 'nombre': {
      const n = v.replace(/\s/g, '');
      return /^\d{1,6}$/.test(n) ? { ok: true, valeur: String(+n) } : { ok: false, erreur: 'Nombre entier attendu.' };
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
      let m = /^(\d{1,2})\D+(\d{1,2})\D+(\d{4})$/.exec(v) || /^(\d{2})(\d{2})(\d{4})$/.exec(v);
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
  return String(v);
}

// Clé de tri : date du vol puis heure de départ.
export function cleTri(f) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(f.date || '');
  const d = m ? `${m[3]}${m[2]}${m[1]}` : '99999999';
  return `${d}-${f.etd || '9999'}`;
}
