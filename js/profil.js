// v1.51 (F152) : trait du profil (décollage, montée, croisière, descente, atterrissage) et trois petits avions,
// À L'ÉCRAN SEULEMENT (calque « calque-profil », jamais imprimé, absent de formesFiche).
// Mêmes points de départ et d'arrivée que le trait du modèle, 3 unités d'épaisseur.
// v1.57 (F166) : palier remonté de MONTE unités (la moitié du vide sous la ligne « ALT 2 », dont le pointillé finit à y 246,3) ;
// départ et arrivée inchangés. Le trait du modèle, qui n'est plus dessous, est recouvert en entier par js/ovales.js.
// Mesures du modèle (unités 827), sur img/fond-fiche.png.
export const PROFIL_MODELE = [[152, 416], [263.3, 319.17], [532.55, 319.17], [649.1, 412.5]];
export const MONTE = 35;
const PALIER = 319.17 - MONTE;
export const PROFIL = { depart: [152, 416], montee: [263.3, PALIER], descente: [532.55, PALIER], arrivee: [649.1, 412.5], epais: 3, virage: 14, point: 4.1 };
const TRAIT = '#1e293b', AVION = '#0b2a8a';
// Avion de profil : dessin repris tel quel de la maquette (107 unités de long, centré sur la ligne) ; échelle : 60,4 unités (v1.66, F184 ; 40,3 avant).
export const ECHELLE_AVION = 0.57;
const CORPS = '<path d="M50 1.5 C50 -3 44 -6.5 36 -6.5 L-28 -6.5 C-36 -6.5 -44 -9 -50 -12.5 L-51 -9.5 C-45 -4 -37 4.5 -28 5 L36 5 C44 5 50 4.5 50 1.5 Z"/><path d="M-33 -7 L-43 -29 L-50.5 -29 L-48.5 -10 Z"/><path d="M-56 -31.5 L-37 -31 L-37.5 -28.5 L-55 -28.5 Z"/><path d="M-6 -9.5 L20 -9.5 L20 -6 L-6 -6 Z"/><path d="M1 -8.5 L25 -8.5 C29.5 -8.5 31 -6.5 31 -4.5 L28 -2.5 L3 -2.5 Z"/><rect x="31.5" y="-17" width="1.6" height="23" opacity=".5"/>';
const HUBLOTS = '<rect x="-24" y="-3.2" width="2.4" height="2.6" rx="1"/><rect x="-18" y="-3.2" width="2.4" height="2.6" rx="1"/><rect x="-12" y="-3.2" width="2.4" height="2.6" rx="1"/><rect x="-6" y="-3.2" width="2.4" height="2.6" rx="1"/><rect x="0" y="-3.2" width="2.4" height="2.6" rx="1"/><rect x="6" y="-3.2" width="2.4" height="2.6" rx="1"/><rect x="12" y="-3.2" width="2.4" height="2.6" rx="1"/><rect x="18" y="-3.2" width="2.4" height="2.6" rx="1"/><rect x="24" y="-3.2" width="2.4" height="2.6" rx="1"/><rect x="30" y="-3.2" width="2.4" height="2.6" rx="1"/><path d="M39 -4.6 L45.5 -4.6 L43.5 -2 L38.5 -2 Z"/>';

const n = (v) => +v.toFixed(2);
const vers = ([x, y], [u, v], d) => { const l = Math.hypot(u - x, v - y); return [x + ((u - x) * d) / l, y + ((v - y) * d) / l]; };
const milieu = ([x, y], [u, v]) => [(x + u) / 2, (y + v) / 2];
const pente = ([x, y], [u, v]) => (Math.atan2(v - y, u - x) * 180) / Math.PI;
const pt = (p) => p.map(n).join(' ');

// Place et inclinaison des trois avions : milieu de la montée, du palier (v1.58, F170) et de la descente.
export function placesAvions() {
  const { depart: a, montee: b, descente: c, arrivee: d } = PROFIL;
  return [[milieu(a, b), pente(a, b)], [milieu(b, c), 0], [milieu(c, d), pente(c, d)]];
}
// ecran : couleur claire → couleur d'écran (mode sombre). Redessiné seulement si le thème change.
export function rendreProfil(g, ecran) {
  const page = ecran('#ffffff');
  if (g.dataset.cle === page) return;
  g.dataset.cle = page;
  const { depart: a, montee: b, descente: c, arrivee: d, epais, virage: v, point } = PROFIL;
  const b1 = vers(b, a, v), b2 = vers(b, c, v), c1 = vers(c, b, v), c2 = vers(c, d, v), trait = ecran(TRAIT);
  g.innerHTML = `<path class="profil-trait" d="M${pt(a)}L${pt(b1)}Q${pt(b)} ${pt(b2)}L${pt(c1)}Q${pt(c)} ${pt(c2)}L${pt(d)}" fill="none" stroke="${trait}" stroke-width="${epais}" stroke-linecap="round" stroke-linejoin="round"/>`
    + [a, d].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${point}" fill="${trait}"/>`).join('')
    + placesAvions().map(([[x, y], r]) => `<g class="profil-avion" transform="translate(${n(x)} ${n(y)}) rotate(${n(r)}) scale(${ECHELLE_AVION})" fill="${ecran(AVION)}">${CORPS}<g fill="${page}">${HUBLOTS}</g></g>`).join('');
}
