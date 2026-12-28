// v1.56 (F162), refait en v1.59 sur la méthode de Weight & Balance, qui marche sur iPad : nouvelle version prise sans fermer l'appli.
// - À chaque retour au premier plan (le seul « visible » suffit) : recherche. Le service worker télécharge TOUS les fichiers
//   (« ?v=VERSION », sinon rien), puis prend la main de lui-même ; la page ouverte reste comme elle est.
// - v1.62 : version prête : rechargement TOUJOURS tout seul, dès que rien n'est en cours et que l'écran n'est plus touché (tout de suite au
//   retour ; sinon CALME_MS sans toucher, ou plus si la fiche est zoomée ou si ↶ peut servir : le rechargement les perd). Le bouton
//   n'est plus qu'un secours : panne qui dure (SECOURS_MS), ou rechargée sans que la version change (jamais de boucle).
// - iPad : l'appli mise en pause peut laisser une réponse sans suite, un état du réseau faux ou un enregistrement périmé. Donc :
//   aucune attente sans limite, jamais navigator.onLine, enregistrement redemandé à chaque fois, et « prête » lu dans les caches.
import { VERSION } from './version.js';

const CALME_MS = 5000, CALME_LONG_MS = 60000; // sans toucher l'écran, avant de recharger
const SECOURS_MS = 60000, RATE_MS = 10 * 60000; // panne qui dure : bouton ; rechargée pour rien : nouvel essai
const RECHERCHE_MS = 15 * 60000, RAPPEL_MS = 60000; // appli laissée ouverte ; version vue en ligne mais pas encore prête
const TIC_MS = 5000, SOMMEIL_MS = 20000; // horloge arrêtée plus de 20 s : l'appli dormait (retour sans événement)
const VERROU_MS = 45000; // une recherche ou un essai plus vieux est considéré perdu
const PREFIXE = 'fiche-suivi-vol-v';
const PLACE = 'fiche-place-maj', RECHARGEE = 'fiche-maj-rechargee', DIAG = 'fiche-diag-maj';
const PLACE_MAX_MS = 60000;

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const TROP_LONG = Symbol('trop long');
// Réponse d'une promesse, ou TROP_LONG après ms (jamais d'attente sans fin).
const borne = (p, ms) => Promise.race([p, pause(ms).then(() => TROP_LONG)]);
const plusRecente = (a, b) => { const [x, y] = [a, b].map((v) => String(v).split('.').map(Number)); return x[0] - y[0] || x[1] - y[1]; };

let ctx = null; // { occupe() → '' | 'saisie' | 'fond', raison(), aGarder() → vrai si zoom ou ↶, place(), enregistrer(), finirSaisie(), message(), bouton, ligne }
let ouverture = 0; // dernier retour au premier plan (ou ouverture)
let geste = 0; // dernier toucher depuis le retour (0 : aucun)
let doigts = 0; // doigts posés
let panneDepuis = 0; // version prête, mais l'iPad ne répond pas
let rechercheDepuis = 0, essaiDepuis = 0; // verrous datés
let telecharge = false;
let forcer = false; // bouton touché une 2e fois alors que l'enregistrement ne répond pas
const diag = { recherche: 0, enLigne: '', retour: 0, souci: '', blocage: '' };

const chercheEncore = () => rechercheDepuis && Date.now() - rechercheDepuis < VERROU_MS;
const inscription = async () => { const r = await borne(navigator.serviceWorker.getRegistration(), 4000); return r === TROP_LONG ? null : r || null; };

/** Nouvelle version complète : 'active' (sert déjà les fichiers), 'attente', ou ''. */
async function etatPrete() {
  // Un cache plus récent seul = en service (l'ancien n'est effacé qu'à ce moment-là) ; avec le nôtre = en téléchargement.
  const cles = await borne(caches.keys(), 4000);
  if (cles !== TROP_LONG) {
    const v = cles.filter((k) => k.startsWith(PREFIXE)).map((k) => k.slice(PREFIXE.length));
    if (!v.includes(VERSION) && v.some((x) => plusRecente(x, VERSION) > 0)) return 'active';
  }
  const r = await inscription();
  return r && r.waiting ? 'attente' : '';
}

// ---------- Ligne de diagnostic (menu ☰) ----------
const heure = (t) => (t ? new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—');
let prete = '';
function etatTexte() {
  if (prete) return diag.blocage ? `v${diag.enLigne || '?'} prête, bloquée par : ${diag.blocage}` : 'prête';
  if (telecharge) return 'téléchargement';
  if (chercheEncore()) return 'recherche…';
  if (diag.souci) return diag.souci;
  if (diag.enLigne && plusRecente(diag.enLigne, VERSION) > 0) return 'vue en ligne, pas encore téléchargée';
  return diag.enLigne ? 'à jour' : 'pas encore vérifiée';
}
function dire(o = {}) {
  Object.assign(diag, o);
  try { localStorage.setItem(DIAG, JSON.stringify(diag)); } catch (_) { /* rien */ }
  ctx.ligne.querySelector('b').textContent = `Mise à jour : ${etatTexte()}`;
  ctx.ligne.querySelector('small').textContent = `recherche ${heure(diag.recherche)} · en ligne ${diag.enLigne ? `v${diag.enLigne}` : '—'} · retour ${heure(diag.retour)}`;
}

// ---------- Recherche ----------
// Version publiée : lue dans sw.js, à une adresse chaque fois nouvelle (ni cache du navigateur, ni relais du site).
async function lireEnLigne() {
  const c = new AbortController();
  const lecture = fetch(`sw.js?t=${Date.now()}`, { cache: 'no-store', signal: c.signal }).then((r) => (r.ok ? r.text() : ''));
  const t = await borne(lecture.catch(() => ''), 10000);
  if (t === TROP_LONG) { c.abort(); return ''; }
  const m = /const VERSION = '([\d.]+)'/.exec(t);
  return m ? m[1] : '';
}
function suivreTelechargement(r) {
  const w = r && r.installing;
  if (!w) return;
  telecharge = true;
  w.addEventListener('statechange', () => {
    if (w.state === 'installing') return;
    telecharge = false;
    dire(w.state === 'redundant' ? { souci: 'téléchargement incomplet' } : { souci: '' });
    decider();
  });
}
async function chercher() {
  if (chercheEncore() || document.hidden) return;
  const debut = Date.now();
  rechercheDepuis = debut;
  telecharge = false;
  dire({ recherche: debut, souci: '' });
  let souci = '';
  try {
    const enLigne = await lireEnLigne();
    if (enLigne) diag.enLigne = enLigne; else souci = 'pas de réseau';
    const r = await inscription() || await borne(navigator.serviceWorker.register('sw.js'), 10000);
    if (r === TROP_LONG) souci = 'enregistrement sans réponse';
    else {
      const u = await borne(r.update(), 20000);
      if (u === TROP_LONG) souci = 'recherche sans réponse';
      suivreTelechargement(await inscription());
    }
  } catch (_) { souci = souci || 'recherche refusée'; }
  if (rechercheDepuis === debut) rechercheDepuis = 0;
  dire({ souci });
  await decider();
}

// ---------- Rechargement ----------
// Rechargée toute seule il y a peu et toujours l'ancienne version : le rechargement n'a servi à rien.
function dejaRechargee() {
  const r = JSON.parse(sessionStorage.getItem(RECHARGEE) || 'null');
  return !!r && r.de === VERSION && Date.now() - r.t < RATE_MS;
}
const calme = () => { const d = Date.now() - geste; return !geste || (d > (ctx.aGarder() ? CALME_LONG_MS : CALME_MS) && (!doigts || d > 30000)); };
function recharger(seul) {
  try {
    if (seul) { // jamais de boucle
      if (dejaRechargee()) return false;
      sessionStorage.setItem(RECHARGEE, JSON.stringify({ t: Date.now(), de: VERSION }));
    }
    sessionStorage.setItem(PLACE, JSON.stringify({ ...ctx.place(), t: Date.now() }));
  } catch (_) { if (seul) return false; }
  location.reload();
  return true;
}
// WebKit : recharger pendant une recherche bloque les suivantes jusqu'à la fermeture de l'appli : elle se termine d'abord.
async function attendreLibre(max, arret = () => false) {
  const fond = () => chercheEncore() || ctx.occupe() === 'fond';
  for (const fin = Date.now() + max; fond() && ctx.occupe() !== 'saisie' && Date.now() < fin && !arret();) await pause(100);
  return !fond() && !ctx.occupe() && !arret();
}
// Version en attente (ne se produit que si l'iPad a tardé à la mettre en service) : demandée.
async function activer() {
  for (let k = 0; k < 16; k++) {
    const e = await etatPrete();
    if (e === 'active') return true;
    if (k % 5 === 0) { const r = await inscription(); if (r && r.waiting) r.waiting.postMessage({ type: 'activer' }); }
    await pause(500);
  }
  return false;
}
const pourquoi = () => ctx.raison() || (chercheEncore() ? 'recherche en cours' : !calme() ? 'écran touché' : document.hidden ? 'appli cachée' : '');
async function decider() {
  if (essaiDepuis && Date.now() - essaiDepuis < VERROU_MS) return;
  const debut = Date.now();
  essaiDepuis = debut;
  let blocage = '', panne = false;
  try {
    prete = await etatPrete();
    if (prete) {
      const arret = () => !calme() || document.hidden;
      if (arret() || ctx.occupe() === 'saisie') blocage = pourquoi();
      else if (dejaRechargee()) { blocage = 'rechargée sans changer de version'; panne = true; }
      else if (!await attendreLibre(3000, arret)) blocage = pourquoi() || 'travail en cours';
      else if (await borne(ctx.enregistrer(), 4000) === TROP_LONG) { blocage = 'enregistrement sans réponse'; panne = true; }
      else if (!await activer()) { blocage = 'mise en service sans réponse'; panne = true; }
      else if (arret() || ctx.occupe()) blocage = pourquoi();
      else if (recharger(true)) return;
      else { blocage = 'rechargement refusé'; panne = true; }
    } else panneDepuis = 0;
  } catch (_) { blocage = 'erreur'; panne = true; }
  essaiDepuis = 0;
  if (panne) panneDepuis = panneDepuis || Date.now();
  ctx.bouton.hidden = !(prete && panneDepuis && Date.now() - panneDepuis > SECOURS_MS);
  dire({ blocage });
}
// Bouton touché : la note en écriture est enregistrée, un envoi ou une synchro en cours se termine d'abord.
async function toucherBouton() {
  ctx.bouton.disabled = true;
  essaiDepuis = Date.now();
  let mot = 'Envoi ou saisie en cours : réessaie dans un instant.';
  try {
    const ok = await borne((async () => { await ctx.finirSaisie(); if (!await attendreLibre(20000)) return false; await borne(ctx.enregistrer(), 4000).then((r) => { if (r === TROP_LONG) throw new Error('muet'); }); return true; })(), 26000);
    if (ok === TROP_LONG) throw new Error('muet');
    if (ok || forcer) { if (await activer()) { recharger(false); return; } mot = 'Ferme complètement l’appli puis rouvre-la.'; }
  } catch (_) {
    if (forcer) { recharger(false); return; }
    forcer = true;
    mot = 'L’enregistrement ne répond pas : touche encore pour recharger quand même.';
  }
  ctx.message(mot, 'info', 6000);
  ctx.bouton.disabled = false;
  essaiDepuis = 0;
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
  if (!('serviceWorker' in navigator)) { ctx.ligne.hidden = true; return; }
  try { const d = JSON.parse(localStorage.getItem(DIAG) || '{}'); Object.assign(diag, { recherche: d.recherche || 0, enLigne: d.enLigne || '', retour: d.retour || 0 }); } catch (_) { /* rien */ }
  ouverture = Date.now();
  dire();
  for (const t of ['pointerdown', 'pointerup', 'touchstart', 'touchmove', 'touchend', 'touchcancel', 'keydown', 'wheel']) {
    document.addEventListener(t, (e) => { geste = Date.now(); if (e.touches) doigts = e.touches.length; }, { capture: true, passive: true });
  }
  ctx.bouton.addEventListener('click', toucherBouton);
  ctx.ligne.addEventListener('click', chercher);
  navigator.serviceWorker.addEventListener('controllerchange', decider);
  let tic = Date.now(), partie = false;
  const partir = () => { if (document.hidden) partie = true; };
  const retour = () => {
    if (document.hidden) return;
    tic = Date.now();
    if (!partie && Date.now() - ouverture < 1000) return; // « visible » et « pageshow » ensemble : un seul retour
    ouverture = Date.now(); geste = 0; doigts = 0; partie = false;
    rechercheDepuis = 0; // commencée avant la mise en pause : sa réponse peut ne jamais venir
    dire({ retour: ouverture });
    decider().then(chercher);
  };
  document.addEventListener('visibilitychange', () => { partir(); retour(); });
  window.addEventListener('pageshow', retour);
  setInterval(() => {
    const dormi = Date.now() - tic > SOMMEIL_MS;
    tic = Date.now();
    if (document.hidden) return;
    if (dormi) { retour(); return; }
    const vue = diag.enLigne && plusRecente(diag.enLigne, VERSION) > 0, age = Date.now() - diag.recherche;
    if (age > (vue && !prete && !telecharge ? RAPPEL_MS : RECHERCHE_MS)) chercher();
    else if (vue || prete) decider(); // prête : dès que l'écran est au calme ; un événement perdu ne bloque rien
  }, TIC_MS);
  try { await borne(navigator.serviceWorker.register('sw.js'), 10000); } catch (_) { /* sans réseau : la version installée continue */ }
  chercher();
}
