// Partie visible de l'écran (visualViewport d'iPadOS) : quand le clavier est ouvert, elle est plus petite que la
// fenêtre. Les fenêtres de saisie et la barre de mise en forme des notes se placent dans cette partie visible.
// Les tests simulent le clavier en posant window.__vueTest = { offsetTop, height } puis l'événement « fsv-vue ».

export function vue() {
  const t = window.__vueTest;
  if (t) return { haut: t.offsetTop || 0, hauteur: t.height };
  const v = window.visualViewport;
  if (v) return { haut: v.offsetTop, hauteur: v.height };
  return { haut: 0, hauteur: window.innerHeight };
}

// Hauteur de la fenêtre (sans le clavier) ; le clavier occupe la différence.
export const hauteurFenetre = () => document.documentElement.clientHeight || window.innerHeight;
export function hauteurClavier() {
  const v = vue();
  const h = hauteurFenetre() - v.haut - v.hauteur;
  return h > 80 ? Math.round(h) : 0;
}

export function surChangement(fn) {
  const v = window.visualViewport;
  if (v) { v.addEventListener('resize', fn); v.addEventListener('scroll', fn); }
  window.addEventListener('resize', fn);
  window.addEventListener('fsv-vue', fn);
}

// Variables CSS : --vv-haut, --vv-hauteur (partie visible), --clavier (hauteur du clavier).
export function majVariables() {
  const v = vue();
  const s = document.documentElement.style;
  s.setProperty('--vv-haut', `${Math.round(v.haut)}px`);
  s.setProperty('--vv-hauteur', `${Math.round(v.hauteur)}px`);
  s.setProperty('--clavier', `${hauteurClavier()}px`);
}
