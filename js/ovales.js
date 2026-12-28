// v1.56 (F163, F164, F165) : ovales colorés et FL à côté de la distance, À L'ÉCRAN SEULEMENT (calque « calque-ovales »,
// jamais imprimé, absent de formesFiche et de textesFiche : le PDF garde les ovales du modèle).
// Le contour et les lettres du modèle sont recouverts de la couleur de la page, puis redessinés en couleur : ovales des
// heures en vert, ovales de carburant en violet (sauf Refuelling, laissé tel quel), FL et distance en bleu marine.
// Mesures (unités 827) : img/fond-fiche.png et textes de modele/modele.pdf.
import { S, OVALE_DELESTAGE, CENTRES_ENCRE, H_MODELE, ALT_MODELE, ALT_BASES, cheminTexte, deuxDegagements, estimationArrivee, previsionFuelArr, champ, zoneChamp } from './fiche.js';
import { PROFIL_MODELE, MONTE } from './profil.js';
import { GLYPHES, CADRATIN } from './glyphes-alt.js';
import { largeur, encre, POLICES } from './polices.js';
import { HEURE, HEURE_JAUNE, CARBURANT, DEGAGEMENT } from './couleurs.js';

const BLEU = '#0b2a8a', EPAIS = 1.6;
const n = (v) => +v.toFixed(2);
// FL et distance côte à côte sous le trait du profil, centrés sur l'ovale du temps de vol.
// v1.57 (F166) : ils montent avec le palier (même écart sous le trait) ; le temps de vol, d'un tiers de cette montée.
const MONTE_TEMPS = 12, RANG = 348 - MONTE, ECART = 8, RX = 68.7, RY = 22.4, AXE = 399;
const D = (ECART + EPAIS) / 2 + RX;
export const OVALES = {
  etd: { cx: 75.17, cy: 451.83, rx: 69.2, ry: 24.85 },
  eta: { cx: 723.45, cy: 447.5, rx: 67.8, ry: 24.85 },
  tempsVol: { cx: 399, cy: 395.67 - MONTE_TEMPS, rx: 67.65, ry: 24 },
  conso: OVALE_DELESTAGE,
  fuelLdg: { cx: 726.33, cy: 501, rx: 68, ry: 24 },
  fuelTO: { cx: 722.83, cy: 582, rx: 68.15, ry: 24 },
  fl: { cx: AXE - D, cy: RANG, rx: RX, ry: RY },
  nm: { cx: AXE + D, cy: RANG, rx: RX, ry: RY },
};
// Places du modèle : ovale FL (au-dessus du trait), ovale de la distance (dessous), ovale du temps de vol, effacées.
const EFFACER = [[330.5, 253.8, 141.8, 63.4], [330.5, 321.3, 141.8, 48.5], [329, 369.7, 140, 51.2]];
const TAILLE_LETTRES = 25; // v1.58 (F174) : 20 % de plus que « Nm » du modèle (20,84) ; « FL » à la même taille
const GRAS = 0.045; // v1.58 (F169, F171, F174) : lettres en gras : contour de la même couleur, en part de la taille
const LETTRES = { // [texte, x, ligne de base, taille, zone du modèle à recouvrir]
  fuelLdg: ['Kg', 765.6, 508.77, 16.67, [766, 496.5, 16.6, 16.4]],
  fuelTO: ['Kg', 761.93, 589.62, 16.67, [762.3, 577.5, 16.9, 16.4]],
};
const chasse = (t, taille) => [...t].reduce((x, c) => x + (GLYPHES[c].a * taille) / CADRATIN, 0);
function ecrire(t, x, base, taille) {
  let r = '', k = taille / CADRATIN;
  for (const c of t) { r += `<path transform="translate(${n(x)} ${n(base)}) scale(${k.toFixed(6)} ${(-k).toFixed(6)})" d="${GLYPHES[c].d}"/>`; x += GLYPHES[c].a * k; }
  return r;
}
// « FL 230 » et « 307 Nm » : lettres et valeur centrées ensemble dans l'ovale (ovale vide : place de 3 chiffres).
function groupe(cle, f) {
  const o = OVALES[cle], v = String(f[cle] || '') || '000', lv = largeur(v, 'hb', 24) / S, mot = cle === 'fl' ? 'FL' : 'Nm', lm = chasse(mot, TAILLE_LETTRES), e = 4.5;
  // 4 chiffres : décalé vers les lettres, moins hautes, pour garder la même marge des deux côtés de l'ovale
  const x0 = o.cx - (lv + e + lm) / 2 + (v.length > 3 ? (cle === 'fl' ? -2.5 : 2.5) : 0);
  return cle === 'fl' ? { mot, xMot: x0, xValeur: x0 + lm + e } : { mot, xMot: x0 + lv + e, xValeur: x0 };
}
// v1.57 (F167) : date : un quart de chiffre de chaque côté des « / » (attribut dx : un écart par caractère). Le début ne bouge
// pas (« DATE: » est juste à gauche) ; réduite seulement si la fin sortait de la case.
const FIN_DATE = 232;
function dateAeree(t) {
  const e = largeur('0', t.police, t.taille) / S / 4;
  const dx = [...t.t].map((c, i, l) => (c === '/' || l[i - 1] === '/' ? n(e) : 0)), l = t.largeur + dx.reduce((a, b) => a + b, 0);
  const k = Math.min(1, (FIN_DATE - t.x) / l);
  return { ...t, taille: t.taille * k, largeur: l * k, dx: dx.map((v) => n(v * k)).join(' ') };
}
/** Texte de textesFiche → le même, à sa place de l'écran. */
export function texteEcran(t, f) {
  if (t.cle === 'date') return dateAeree(t);
  if (t.cle === 'consoKg') return { ...t, police: 'hb' }; // v1.58 (F171)
  if (t.cle === 'tempsVol') return { ...t, y: t.y - MONTE_TEMPS };
  if (t.cle !== 'fl' && t.cle !== 'nm') return t;
  return { ...t, x: groupe(t.cle, f).xValeur, y: t.y + OVALES[t.cle].cy - CENTRES_ENCRE[t.cle].cy };
}
/** Zone de tap à l'écran : celle du modèle, sauf FL et distance, qui suivent leur ovale. */
export function zoneEcran(cle, f) {
  if (cle === 'fl' || cle === 'nm') { const o = OVALES[cle]; return [n(o.cx - o.rx - 1), RANG - 24, n(2 * o.rx + 2), 47]; }
  if (cle === 'tempsVol') { const [x, y, l, h] = champ(cle).zone; return [x, y - MONTE_TEMPS, l, h]; }
  return f ? zoneChamp(cle, f) : (champ(cle) || {}).zone;
}

// v1.58 (F172, F173) : « H », « . » et « Kg » imprimés des cases jaunes et vertes, remplies ou vides (v1.59, F176), recouverts
// de la couleur de la case et réécrits comme les chiffres (Patrick Hand, faux gras), à la même place et presque à la même taille.
// Simple prévision (écriture fine) : lettres noires du modèle.
// [cle, lettres, encre du modèle x0, x1, y0, y1 (y1 : pied des capitales), couleur de la case, couleurs]
const JAUNE = '#ffff00', VERT = '#bbe33d';
const hCase = (cle) => { const { encre: [x0, x1, y0, y1], haut } = H_MODELE[cle]; return [x0, x1, haut, haut + y1 - y0]; };
const DANS_CASES = [
  ['blocDep', 'H', ...hCase('blocDep'), JAUNE, HEURE_JAUNE], ['blocArr', 'H', ...hCase('blocArr'), JAUNE, HEURE_JAUNE],
  ['tempsBloc', '.', 398.67, 402.67, 459.67, 464.33, JAUNE, HEURE_JAUNE],
  ['fuelDep', 'Kg', 285, 302, 501.33, 514, VERT, CARBURANT], ['consoReelle', 'Kg', 441.67, 458.67, 500.67, 513.33, VERT, CARBURANT],
  ['fuelArr', 'Kg', 599.67, 616.67, 500.67, 513.33, VERT, CARBURANT],
];
const fine = (cle, f) => (cle === 'blocArr' ? !!estimationArrivee(f) : cle === 'fuelArr' && !!previsionFuelArr(f));
function lettresCases(f, k, ecran) {
  return DANS_CASES.filter(([cle]) => !fine(cle, f)).map(([cle, t, x0, x1, y0, y1, fond, coul]) => {
    const bas = t === 'Kg' ? 4 : 0, g = t === '.' ? 0.9 : 0.75, c = encre(t[0], 'ph', 100); // haut et pied de la capitale (ou du point)
    const taille = t === '.' ? 30 : ((y1 - y0 + 0.8) * S * 100) / (c.y1 - c.y0), e = encre(t, 'ph', taille), i = encre(t[0], 'ph', taille);
    const x = (x0 + x1) / 2 - (e.x0 + e.x1) / 2 / S, y = (y0 + y1) / 2 + (i.y0 + i.y1) / 2 / S;
    return `<rect x="${n(x0 - 1)}" y="${n(y0 - 1)}" width="${n(x1 - x0 + 2)}" height="${n(y1 - y0 + 2 + bas)}" fill="${ecran(fond)}"/>`
      + `<text class="texte mot-case" data-cle="${cle}" x="${n(x)}" y="${n(y)}" font-family='${POLICES.ph.css}' font-size="${n(taille / S)}" fill="${coul[k]}" stroke="${coul[k]}" stroke-width="${n(g / S)}">${t}</text>`;
  }).join('');
}

// v1.58 (F175) : ligne(s) de dégagement d'une seule couleur (« ALT », « / », « Nm », « Kg » comme les valeurs), pointillé noir gardé.
// Formes de formesFiche → formes de l'écran. Le « g » et les « / » descendent dans le pointillé : points refaits à ces trois places.
const BANDE = 223.7, POINTS = [[185.5, 193.7, [186.67, 190.67]], [327.5, 332.5, [329]], [455.6, 468, [457, 461, 465]]];
export function formesEcran(formes, f, sombre) {
  const coul = DEGAGEMENT[sombre ? 1 : 0], m = ALT_MODELE, deux = deuxDegagements(f), dy = deux ? ALT_BASES[1] - m.base : 0;
  const lignes = deux ? formes.filter((o) => /^altLigne/.test(o.cle || ''))
    : [{ type: 'chemin', d: [['ALT:', 0], ['/', 1], ['Nm /', 2], ['Kg', 3]].map(([t, i]) => cheminTexte(t, m.x[i], m.basePolice, m.taille)).join(''), cle: 'altLigne' }];
  const out = formes.filter((o) => !lignes.includes(o)), r = (x, y, l, h, remplissage) => out.push({ type: 'rect', x, y, l, h, remplissage });
  if (!deux) r(9, 195.5, 465, BANDE - 195.5, '#ffffff');
  for (const [a, b, points] of POINTS) { r(a, BANDE - 0.1 + dy, b - a, 3.2, '#ffffff'); for (const x of points) r(x, 224.25 + dy, 2, 2, '#000000'); }
  return [...out, ...lignes.map((o) => ({ ...o, ecran: coul }))];
}

// g : calque ; ecran : couleur claire → couleur d'écran ; sombre : thème sombre.
export function rendreOvales(g, f, ecran, sombre) {
  const refuel = f.refuelling === true, cle = [sombre, refuel, f.fl, f.nm, fine('blocArr', f), fine('fuelArr', f)].join('|');
  if (g.dataset.cle === cle) return; // rien de changé
  g.dataset.cle = cle;
  const page = ecran('#ffffff'), k = sombre ? 1 : 0, vert = HEURE[k], violet = CARBURANT[k], bleu = ecran(BLEU);
  const rect = ([x, y, l, h]) => `<rect x="${n(x)}" y="${n(y)}" width="${n(l)}" height="${n(h)}" fill="${page}"/>`;
  const tour = (c, coul, neuf) => {
    const o = OVALES[c], e = (s, w, plus) => `<ellipse cx="${n(o.cx)}" cy="${n(o.cy)}" rx="${n(o.rx)}" ry="${n(o.ry)}" fill="none" stroke="${s}" stroke-width="${w}"${plus}/>`;
    return (neuf ? '' : e(page, 2.9, '')) + e(coul, EPAIS, ` class="ovale" data-cle="${c}"`);
  };
  const mot = (c, coul, d, gras) => `<g class="mot-ovale" data-cle="${c}" fill="${coul}"${gras ? ` stroke="${coul}" stroke-width="${GRAS * CADRATIN}" stroke-linejoin="round"` : ''}>${d}</g>`;
  let r = `<path d="M${PROFIL_MODELE.map((p) => p.join(' ')).join('L')}" fill="none" stroke="${page}" stroke-width="4.6" stroke-linejoin="round"/>` + EFFACER.map(rect).join('');
  for (const c of ['etd', 'eta', 'tempsVol']) r += tour(c, vert, c === 'tempsVol');
  for (const c of ['etd', 'eta']) { // « H » du modèle, déjà remonté en exposant (F76)
    const { encre: [x0, x1, y0, y1], haut } = H_MODELE[c], h = y1 - y0, m = 1;
    r += rect([x0 - m, haut - m, x1 - x0 + 2 * m, h + 2 * m]) + mot(c, vert, ecrire('H', c === 'etd' ? 69.68 : 717.81, (c === 'etd' ? 467.43 : 463.09) + haut - y0, 16.67), true);
  }
  r += mot('tempsVol', vert, ecrire('.', 394.41, 409.42 - MONTE_TEMPS, 33.34));
  for (const c of refuel ? ['conso', 'fuelLdg'] : ['conso', 'fuelLdg', 'fuelTO']) {
    r += tour(c, violet);
    if (LETTRES[c]) { const [t, x, y, taille, z] = LETTRES[c]; r += rect(z) + mot(c, violet, ecrire(t, x, y, taille), true); }
  }
  for (const c of ['fl', 'nm']) { const p = groupe(c, f); r += tour(c, bleu, true) + mot(c, bleu, ecrire(p.mot, p.xMot, RANG + 7.9, TAILLE_LETTRES), true); }
  r += lettresCases(f, k, ecran);
  g.innerHTML = r;
}
