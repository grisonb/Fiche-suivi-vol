// v1.56 (F162) : nouvelle version prise sans fermer l'appli.
// - À chaque retour au premier plan, et toutes les 15 min si l'appli reste ouverte : recherche d'une nouvelle version ; le
//   service worker la télécharge en entier (tous les fichiers avec « ?v=VERSION », sinon rien) puis ATTEND : la page ouverte
//   garde ses anciens fichiers. Sans réseau : rien, aucun message.
// - Au retour au premier plan SUIVANT (ou à l'ouverture de l'appli), si rien n'est en cours : activation puis rechargement.
//   Sinon : bouton « Nouvelle version prête » (un toucher = rechargement), et nouvel essai au retour suivant.
// - Jamais de rechargement de soi-même si l'écran a été touché depuis le retour.
const PERIODE_MS = 15 * 60000;
const ATTENTE_LIBRE_MS = 3000; // synchro ou enregistrement en cours au retour : laissés finir
const ATTENTE_ACTIVATION_MS = 8000;
const PLACE = 'fiche-place-maj'; // sessionStorage : page à retrouver après le rechargement
const PLACE_MAX_MS = 60000;

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let ctx = null; // { occupe() → '' | 'saisie' | 'fond', place(), enregistrer(), finirSaisie(), message(), bouton }
let reg = null;
let dejaActive = false; // une nouvelle version a pris la main sans être demandée ici (autre fenêtre) : page à recharger
let demande = false; // activation demandée par cette page
let enCours = false;
let touche = false; // écran touché depuis le dernier retour

const prete = () => dejaActive || !!(reg && reg.waiting);
const montrer = (oui) => { ctx.bouton.hidden = !oui; };

// Une page rechargée pendant une recherche bloque les recherches suivantes de WebKit jusqu'à la fermeture de l'appli : jamais
// de recherche pendant un rechargement, ni de rechargement pendant une recherche ou un téléchargement.
let recherche = false;
async function chercher() {
  if (!reg || recherche || enCours || document.hidden || navigator.onLine === false) return;
  recherche = true;
  try { await reg.update(); } catch (_) { /* sans réseau : au prochain retour */ }
  recherche = false;
}

// Active la version en attente ; vrai quand c'est elle qui sert les fichiers.
async function activer() {
  if (dejaActive || !reg.waiting) return dejaActive;
  demande = true;
  const fait = new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', () => r(true), { once: true }));
  reg.waiting.postMessage({ type: 'activer' });
  const ok = await Promise.race([fait, pause(ATTENTE_ACTIVATION_MS).then(() => false)]);
  demande = false;
  if (ok) dejaActive = true;
  return ok;
}
function recharger() {
  try { sessionStorage.setItem(PLACE, JSON.stringify({ ...ctx.place(), t: Date.now() })); } catch (_) { /* étape en cours */ }
  location.reload();
}
async function attendreLibre(max, arret = () => false) {
  const fond = () => recherche || (reg && reg.installing) || ctx.occupe() === 'fond';
  for (const fin = Date.now() + max; fond() && ctx.occupe() !== 'saisie' && Date.now() < fin && !arret();) await pause(100);
  return !fond() && !ctx.occupe() && !arret();
}

// Retour au premier plan (ou ouverture) avec une version prête.
async function essayer() {
  if (!prete() || enCours) return;
  enCours = true;
  const arret = () => touche || document.hidden;
  try {
    if (await attendreLibre(ATTENTE_LIBRE_MS, arret)) {
      await ctx.enregistrer(); // écritures sur l'appareil finies
      if (!arret() && !ctx.occupe() && await activer() && await attendreLibre(ATTENTE_LIBRE_MS, arret)) { recharger(); return; }
    }
  } catch (_) { /* bouton, puis retour suivant */ }
  enCours = false;
  montrer(prete());
}
// Bouton touché : la note en écriture est enregistrée, un envoi ou une synchro en cours se termine d'abord.
async function toucherBouton() {
  if (enCours) return;
  enCours = true;
  ctx.bouton.disabled = true;
  try {
    await ctx.finirSaisie();
    if (await attendreLibre(20000)) { await ctx.enregistrer(); if (await activer()) { recharger(); return; } }
    ctx.message('Envoi ou saisie en cours : réessaie dans un instant.', 'info', 4000);
  } catch (_) { /* le bouton reste */ }
  ctx.bouton.disabled = false;
  enCours = false;
}

/** Place notée juste avant le rechargement d'une mise à jour, lue une seule fois ; null sinon. */
export function placeARetrouver() {
  try {
    const p = JSON.parse(sessionStorage.getItem(PLACE) || 'null');
    sessionStorage.removeItem(PLACE);
    return p && Date.now() - p.t < PLACE_MAX_MS ? p : null;
  } catch (_) { return null; }
}

export async function installerMaj(contexte) {
  ctx = contexte;
  if (!('serviceWorker' in navigator)) return;
  let servie = !!navigator.serviceWorker.controller; // faux : toute première installation, rien à recharger
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (servie && !demande) dejaActive = true; servie = true; });
  for (const t of ['pointerdown', 'touchstart', 'keydown']) document.addEventListener(t, () => { touche = true; }, { capture: true, passive: true });
  ctx.bouton.addEventListener('click', toucherBouton);
  let cachee = false;
  const partir = () => { cachee = true; };
  const revenir = () => {
    if (document.hidden || !cachee) return; // « focus » seul : l'appli n'était pas partie
    cachee = false; touche = false;
    essayer().then(chercher); // rechargée seulement si la version était prête AVANT ce retour
  };
  document.addEventListener('visibilitychange', () => (document.hidden ? partir() : revenir()));
  window.addEventListener('pagehide', partir);
  window.addEventListener('pageshow', revenir);
  setInterval(chercher, PERIODE_MS);
  try {
    reg = await navigator.serviceWorker.getRegistration() || null;
    if (reg && reg.waiting) await essayer(); // prête depuis la dernière fois : prise dès l'ouverture
    recherche = true;
    reg = await navigator.serviceWorker.register('sw.js');
  } catch (_) { /* sans réseau : la version installée continue */ }
  recherche = false;
}
