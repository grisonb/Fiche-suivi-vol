// v1.53 (F155) : Weight & Balance affiché dans un panneau plein écran de la Fiche (iframe de la même adresse de site).
// Messages, format version 1, fixé avec Weight & Balance : { app: 'fiche' | 'wb', v: 1, type, … }
// - Reçus : pret (version), recu (fdm, nb), erreur (message), fermer (bouton « < Fiche », déjà enregistré ; id facultatif), ferme-ok,
//   etape (v1.55, facultatif : id de la fiche dont l'étape vient d'être choisie dans Weight & Balance).
// - Envoyés : ouvrir (à chaque affichage), etapes (après « pret » : fdm, ouvrirId, fiches), demande-fermeture.
// - Un message n'est lu que s'il vient de l'adresse du site ET de l'iframe ; jamais envoyé ailleurs ; aucun mot de passe.
// L'iframe est créée au premier toucher, puis seulement masquée (Weight & Balance enregistre chaque modification).
const SITE = 'https://grisonb.github.io';
const DOSSIER = `${SITE}/Centrage-Dash8/`;
const FORMAT = 1;
const TYPES = new Set(['pret', 'recu', 'erreur', 'fermer', 'ferme-ok', 'etape']);
const ATTENTE_PRET = 10000;
const ATTENTE_FERMETURE = 3000;
const GROS_PDF = 8 * 1024 * 1024;

const $ = (id) => document.getElementById(id);
let cadre = null; // iframe
let ouvert = false;
let etapes = null; // { fdm, ouvrirId, fiches } de cet affichage
let envoye = false; // étapes déjà envoyées pour cet affichage
let pret = false;
let tropRecent = false; // format plus récent que celui de la Fiche : plus rien n'est envoyé
let chargements = 0;
let enregistre = true; // Weight & Balance a confirmé son enregistrement avant d'être masqué
let minutPret = 0, minutFermeture = 0, minutErreur = 0;
let erreurFermeture = '';
let etapeVue = ''; // v1.55 (F159) : dernière étape annoncée par Weight & Balance pendant cet affichage ('' : aucune)
let apresFermeture = () => {};

const envoyer = (type, plus = {}) => { if (cadre && !tropRecent) cadre.contentWindow.postMessage({ app: 'fiche', v: FORMAT, type, ...plus }, SITE); };

function detruire() {
  if (cadre) cadre.remove();
  cadre = null; pret = false; tropRecent = false; chargements = 0;
}
// Voile du panneau : texte et bouton Fermer ; '' = retiré.
function voile(texte) { $('wb-voile').hidden = !texte; $('wb-voile-texte').textContent = texte; }
function montrerErreur(texte) {
  clearTimeout(minutErreur);
  $('wb-erreur').textContent = texte; $('wb-erreur').hidden = !texte;
  if (texte) minutErreur = setTimeout(() => montrerErreur(''), 8000);
}

function masquer() {
  if (!ouvert) return;
  ouvert = false;
  clearTimeout(minutPret); clearTimeout(minutFermeture); minutFermeture = 0;
  montrerErreur('');
  if (cadre) cadre.blur();
  $('panneau-wb').hidden = true;
  if (!pret || tropRecent) detruire(); // rien à garder : nouvel essai propre au prochain toucher
  apresFermeture(erreurFermeture, etapeVue);
}
// Fermeture demandée par la Fiche (touche retour, bouton Fermer) : Weight & Balance enregistre d'abord ; 3 s au plus.
export function fermerPanneau() {
  if (!ouvert || minutFermeture) return;
  if (!pret || tropRecent) { masquer(); return; }
  minutFermeture = setTimeout(masquer, ATTENTE_FERMETURE);
  envoyer('demande-fermeture');
}

function recevoir(ev) {
  if (!cadre || ev.origin !== SITE || ev.source !== cadre.contentWindow) return;
  const m = ev.data;
  if (!m || typeof m !== 'object' || m.app !== 'wb' || !Number.isInteger(m.v) || typeof m.type !== 'string') return;
  if (m.v > FORMAT) { tropRecent = true; clearTimeout(minutPret); if (ouvert) voile('Mettez à jour la Fiche'); return; }
  if (tropRecent || m.v !== FORMAT || !TYPES.has(m.type) || !ouvert) return;
  if ((m.type === 'etape' || m.type === 'fermer') && typeof m.id === 'string' && m.id) etapeVue = m.id; // suivie seulement à la fermeture
  if (m.type === 'etape') return;
  if (m.type === 'pret') {
    pret = true;
    clearTimeout(minutPret);
    voile('');
    if (!envoye) { envoye = true; envoyer('etapes', etapes); }
  } else if (m.type === 'recu') $('panneau-wb').dataset.recu = `${m.fdm} : ${m.nb}`;
  else if (m.type === 'erreur') {
    const texte = String(m.message || 'Erreur de Weight & Balance.').slice(0, 300);
    if (minutFermeture) erreurFermeture = texte;
    montrerErreur(texte);
  } else if (m.type === 'fermer' || minutFermeture) { enregistre = true; masquer(); } // « ferme-ok » en retard : ignoré
}

function creer() {
  cadre = document.createElement('iframe');
  cadre.id = 'cadre-wb';
  cadre.title = 'Weight & Balance';
  // Rechargé pendant l'affichage (« Nouvelle version prête ») : les étapes sont redonnées.
  cadre.addEventListener('load', () => { if (++chargements > 1) envoye = false; if (ouvert) envoyer('ouvrir'); });
  cadre.src = `${DOSSIER}?integre=fiche`;
  $('panneau-wb').appendChild(cadre);
}

/** donnees : { fdm, ouvrirId, fiches } (fiches telles qu'envoyées à la synchro). */
export function ouvrirPanneau(donnees) {
  if (ouvert) return;
  ouvert = true; envoye = false; enregistre = false; erreurFermeture = ''; etapeVue = '';
  etapes = JSON.parse(JSON.stringify(donnees));
  delete $('panneau-wb').dataset.recu;
  voile('Ouverture de Weight & Balance…');
  $('panneau-wb').hidden = false;
  minutPret = setTimeout(() => voile('Weight & Balance ne répond pas (mettre à jour W&B avec du réseau)'), ATTENTE_PRET);
  // v1.54 : jamais rechargé ici, même mis à jour entre-temps : Weight & Balance propose lui-même « Nouvelle version prête ».
  if (cadre) envoyer('ouvrir'); else creer();
}

// Avant un gros PDF : la mémoire du panneau masqué est rendue, seulement si tout y est enregistré.
export function libererMemoire(octets) { if (cadre && !ouvert && enregistre && octets > GROS_PDF) detruire(); }

/** v1.56 (F162) : panneau ouvert, ou refermé sans que Weight & Balance ait confirmé son enregistrement. */
export const nonEnregistre = () => ouvert || (!!cadre && !enregistre);

export function installerPanneau(options) {
  apresFermeture = options.apresFermeture;
  window.addEventListener('message', recevoir);
  $('wb-voile-fermer').addEventListener('click', fermerPanneau);
}

// ---------- Hors ligne ----------
// La Fiche installe et met à jour le service worker de Weight & Balance, comme s'il avait été ouvert : ses fichiers sont
// gardés sur l'appareil dans SON cache, sans charger sa page.
const enregistrement = async () => {
  if (!('serviceWorker' in navigator) || location.origin !== SITE) return null;
  const r = await navigator.serviceWorker.getRegistration(DOSSIER);
  return r && r.scope === DOSSIER ? r : null;
};
/** Version de Weight & Balance prête sans réseau, '' sinon. Pendant une mise à jour, le premier cache est le complet. */
export async function versionHorsLigne() {
  try {
    const r = await enregistrement();
    if (!r || !r.active) return '';
    const cle = (await caches.keys()).find((k) => /^centrage-dash8-v?[\d.]+$/.test(k));
    if (!cle) return '';
    const c = await caches.open(cle);
    for (const f of ['index.html', 'js/app.js']) if (!await c.match(DOSSIER + f)) return '';
    return cle.replace(/^centrage-dash8-v?/, '');
  } catch (_) { return ''; }
}
export const texteHorsLigne = (v) => (v ? `Centrage : prêt hors ligne (v${v})` : 'Centrage : pas prêt, ouvrir une fois avec du réseau');

let dernierEssai = 0;
async function preparer() {
  if (navigator.onLine === false || document.hidden || !('serviceWorker' in navigator) || location.origin !== SITE) return;
  if (Date.now() - dernierEssai < 60000) return;
  dernierEssai = Date.now();
  try {
    let r = await enregistrement();
    // Installé mais ses fichiers ont disparu : seule une nouvelle installation les reprend.
    if (r && r.active && !r.installing && !r.waiting && !ouvert && !await versionHorsLigne()) { await r.unregister(); r = null; }
    if (r) await r.update(); else await navigator.serviceWorker.register(`${DOSSIER}sw.js`, { scope: DOSSIER });
  } catch (_) { /* sans réseau : au prochain retour */ }
}
/** Lancé quelques secondes après l'ouverture de la Fiche, puis au retour du réseau et au premier plan. */
export function installerHorsLigne(delai = 5000) {
  setTimeout(preparer, delai);
  window.addEventListener('online', () => setTimeout(preparer, delai));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(preparer, delai); });
}
