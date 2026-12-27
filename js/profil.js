// v1.51 (F152) : trait du profil (décollage, montée, croisière, descente, atterrissage) et trois petits avions,
// À L'ÉCRAN SEULEMENT (calque « calque-profil », jamais imprimé, absent de formesFiche).
// Le trait du modèle (2 unités, sommets vifs) reste dans l'image de fond : ses deux sommets sont recouverts de la couleur
// de la page, puis le nouveau trait (3 unités) passe dessus, aux mêmes points de départ, de sommets et d'arrivée.
// Horizontale : 2 unités libres sous l'ovale FL, 1,6 au-dessus de l'ovale de la distance : ne pas épaissir davantage.
// Mesures du modèle (unités 827), sur img/fond-fiche.png.
export const PROFIL = { depart: [152, 416], montee: [263.3, 319.17], descente: [532.55, 319.17], arrivee: [649.1, 412.5], epais: 3, virage: 14, point: 4.1 };
const TRAIT = '#1e293b', AVION = '#0b2a8a';
// Avion de profil : dessin repris tel quel de la maquette (107 unités de long, centré sur la ligne) ; échelle : 40,7 unités.
export const ECHELLE_AVION = 0.38;
const CORPS = '<path d="M50 1.5 C50 -3 44 -6.5 36 -6.5 L-28 -6.5 C-36 -6.5 -44 -9 -50 -12.5 L-51 -9.5 C-45 -4 -37 4.5 -28 5 L36 5 C44 5 50 4.5 50 1.5 Z"/><path d="M-33 -7 L-43 -29 L-50.5 -29 L-48.5 -10 Z"/><path d="M-56 -31.5 L-37 -31 L-37.5 -28.5 L-55 -28.5 Z"/><path d="M-6 -9.5 L20 -9.5 L20 -6 L-6 -6 Z"/><path d="M1 -8.5 L25 -8.5 C29.5 -8.5 31 -6.5 31 -4.5 L28 -2.5 L3 -2.5 Z"/><rect x="31.5" y="-17" width="1.6" height="23" opacity=".5"/>';
const HUBLOTS = '<rect x="-24" y="-3.2" width="2.4" height="2.6" rx="1"/><rect x="-18" y="-3.2" width="2.4" height="2.6" rx="1"/><rect x="-12" y="-3.2" width="2.4" height="2.6" rx="1"/><rect x="-6" y="-3.2" width="2.4" height="2.6" rx="1"/><rect x="0" y="-3.2" width="2.4" height="2.6" rx="1"/><rect x="6" y="-3.2" width="2.4" height="2.6" rx="1"/><rect x="12" y="-3.2" width="2.4" height="2.6" rx="1"/><rect x="18" y="-3.2" width="2.4" height="2.6" rx="1"/><rect x="24" y="-3.2" width="2.4" height="2.6" rx="1"/><rect x="30" y="-3.2" width="2.4" height="2.6" rx="1"/><path d="M39 -4.6 L45.5 -4.6 L43.5 -2 L38.5 -2 Z"/>';

const n = (v) => +v.toFixed(2);
const vers = ([x, y], [u, v], d) => { const l = Math.hypot(u - x, v - y); return [x + ((u - x) * d) / l, y + ((v - y) * d) / l]; };
const milieu = ([x, y], [u, v]) => [(x + u) / 2, (y + v) / 2];
const pente = ([x, y], [u, v]) => (Math.atan2(v - y, u - x) * 180) / Math.PI;
const pt = (p) => p.map(n).join(' ');

// Place et inclinaison des trois avions : milieu de la montée ; début du palier (entre le virage et l'ovale FL, dont le
// bord gauche est à x 333) ; milieu de la descente.
export function placesAvions() {
  const { depart: a, montee: b, descente: c, arrivee: d } = PROFIL;
  return [[milieu(a, b), pente(a, b)], [[306, b[1]], 0], [milieu(c, d), pente(c, d)]];
}
// ecran : couleur claire → couleur d'écran (mode sombre). Redessiné seulement si le thème change.
export function rendreProfil(g, ecran) {
  const page = ecran('#ffffff');
  if (g.dataset.cle === page) return;
  g.dataset.cle = page;
  const { depart: a, montee: b, descente: c, arrivee: d, epais, virage: v, point } = PROFIL;
  const b1 = vers(b, a, v), b2 = vers(b, c, v), c1 = vers(c, b, v), c2 = vers(c, d, v), trait = ecran(TRAIT);
  g.innerHTML = `<path d="M${pt(b1)}L${pt(b)}L${pt(b2)}M${pt(c1)}L${pt(c)}L${pt(c2)}" fill="none" stroke="${page}" stroke-width="3.2"/>`
    + `<path class="profil-trait" d="M${pt(a)}L${pt(b1)}Q${pt(b)} ${pt(b2)}L${pt(c1)}Q${pt(c)} ${pt(c2)}L${pt(d)}" fill="none" stroke="${trait}" stroke-width="${epais}" stroke-linecap="round" stroke-linejoin="round"/>`
    + [a, d].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${point}" fill="${trait}"/>`).join('')
    + placesAvions().map(([[x, y], r]) => `<g class="profil-avion" transform="translate(${n(x)} ${n(y)}) rotate(${n(r)}) scale(${ECHELLE_AVION})" fill="${ecran(AVION)}">${CORPS}<g fill="${page}">${HUBLOTS}</g></g>`).join('');
}
