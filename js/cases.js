// v1.50 (F151) : cases rectangulaires du modèle arrondies, À L'ÉCRAN SEULEMENT (calque « calque-cases », jamais imprimé).
// Le fond, les textes imprimés et la teinte du jour restent ceux du modèle : seuls le trait et les quatre coins sont
// recouverts (coins couleur de la page, contour arrondi d'une teinte plus foncée que la case, ombre légère dessous).
// Tout est en unités de la fiche : le zoom agrandit l'ensemble. Ombre = un seul croissant plein, sans flou ni filtre
// (un flou ralentit chaque dessin, v1.48 ; un 2e croissant se mesurait déjà).
import { CASES, couleurJour } from './fiche.js';

export const RAYON = 9.5; // environ 11 px sur iPad paysage
const n = (v) => +v.toFixed(2);

// Contour arrondi ; coins : [haut gauche, haut droit, bas droit, bas gauche] à arrondir.
export function cheminArrondi([x0, y0, x1, y1], r = RAYON, coins = [1, 1, 1, 1]) {
  const [a, b, c, d] = coins.map((k) => (k ? r : 0));
  const arc = (q, x, y) => (q ? `A${q} ${q} 0 0 1 ${n(x)} ${n(y)}` : '');
  return `M${n(x0 + a)} ${n(y0)}H${n(x1 - b)}${arc(b, x1, y0 + b)}V${n(y1 - c)}${arc(c, x1 - c, y1)}H${n(x0 + d)}${arc(d, x0, y1 - d)}V${n(y0 + a)}${arc(a, x0 + a, y0)}Z`;
}
// Les quatre coins, du bord extérieur du trait (e) jusqu'à l'arrondi.
function coinsExterieurs([x0, y0, x1, y1], r, e) {
  const coin = (x, y, sx, sy) => `M${n(x - sx * e)} ${n(y + sy * r)}V${n(y - sy * e)}H${n(x + sx * r)}V${n(y)}A${r} ${r} 0 0 ${sx * sy > 0 ? 0 : 1} ${n(x)} ${n(y + sy * r)}Z`;
  return coin(x0, y0, 1, 1) + coin(x1, y0, -1, 1) + coin(x1, y1, -1, -1) + coin(x0, y1, 1, -1);
}
// Croissant sous la case : entre son bord bas et le même bord descendu de s.
function croissant([x0, , x1, y1], r, s) {
  return `M${n(x0)} ${n(y1 - r)}V${n(y1 - r + s)}A${r} ${r} 0 0 0 ${n(x0 + r)} ${n(y1 + s)}H${n(x1 - r)}A${r} ${r} 0 0 0 ${n(x1)} ${n(y1 - r + s)}V${n(y1 - r)}A${r} ${r} 0 0 1 ${n(x1 - r)} ${n(y1)}H${n(x0 + r)}A${r} ${r} 0 0 1 ${n(x0)} ${n(y1 - r)}Z`;
}
// Même teinte, plus foncée.
export function plusFonce(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, ec = mx - mn;
  const sat = ec ? ec / (1 - Math.abs(2 * l - 1)) : 0;
  const l2 = l * 0.67, ec2 = sat * 0.85 * (1 - Math.abs(2 * l2 - 1));
  return '#' + [r, g, b].map((c) => Math.round((l2 + (ec ? ((c - l) / ec) * ec2 : 0)) * 255).toString(16).padStart(2, '0')).join('');
}

// g : calque ; el : fabrique d'éléments SVG ; ecran : couleur claire → couleur d'écran (mode sombre).
export function rendreCases(g, f, el, ecran) {
  const cases = Object.values(CASES), page = ecran('#ffffff');
  const cle = page + couleurJour(f);
  if (g.dataset.cle === cle) return; // rien de changé : rien à redessiner
  g.dataset.cle = cle;
  g.replaceChildren();
  // trait épais (SLOT) recouvert avant le contour fin
  for (const c of cases) if (c.epais) el('path', { d: cheminArrondi(c.cadre, 0, [0, 0, 0, 0]), fill: 'none', stroke: page, 'stroke-width': c.epais + 1 }, g);
  el('path', { d: cases.map((c) => coinsExterieurs(c.cadre, RAYON, (c.epais || 1) / 2 + 0.5)).join(''), fill: page, class: 'case-coins' }, g);
  el('path', { d: cases.map((c) => croissant(c.cadre, RAYON, 1.8)).join(''), class: 'case-ombre' }, g);
  const parCouleur = new Map();
  for (const c of cases) { const t = ecran(c.trait || plusFonce(c.fond || couleurJour(f))); parCouleur.set(t, (parCouleur.get(t) || '') + cheminArrondi(c.cadre)); }
  for (const [t, d] of parCouleur) el('path', { d, stroke: t, class: 'case-contour' }, g);
}

// Forme d'une case à toucher (éclairage) : la case entière ; la route est partagée en deux au tiret. null : pas une case.
const MILIEU_ROUTE = 130.4;
export function formeCase(cle) {
  const [x0, y0, x1, y1] = CASES.route.cadre;
  if (cle === 'dep') return cheminArrondi([x0, y0, MILIEU_ROUTE, y1], RAYON, [1, 0, 0, 1]);
  if (cle === 'arr') return cheminArrondi([MILIEU_ROUTE, y0, x1, y1], RAYON, [0, 1, 1, 0]);
  const c = CASES[{ indicatif: 'milan', slot1: 'slot' }[cle] || cle];
  return c ? cheminArrondi(c.cadre) : null;
}
