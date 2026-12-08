// Synchronisation des fiches entre les appareils (iPad, téléphone, PC) par le NAS (fiche-sync.php, à côté de carnet.php).
// Même adresse et même clé que l'envoi au Carnet de vol ; RIEN n'est envoyé tant qu'elles ne sont pas réglées.
// - Automatique : à l'ouverture, au retour au premier plan, au retour du réseau, quelques secondes après chaque
//   modification, et toutes les 30 s quand l'appli est affichée. Jamais de blocage de la saisie : tout se passe en
//   arrière-plan ; sans réseau ou NAS éteint, l'appli marche en local et garde une file d'attente.
// - Par fiche, « la dernière modification gagne » (date « maj » de la fiche, en ms).
// - Suppressions et « Nouvelle journée » envoyées aussi ; le NAS garde les marques de suppression 30 jours.
// - PDF des logs : envoyés (en morceaux de 256 Ko) et téléchargés une seule fois (clé = empreinte SHA-256).
// File d'attente et curseur : localStorage (petits) ; fiches et PDF : IndexedDB (stockage.js).
import * as stock from './stockage.js';
import { lireReglages, messageErreur, DELAI_MS, etatAcces, noterCleRefusee, surChangementAcces, MESSAGE_CLE_REFUSEE, MESSAGE_A_TESTER } from './carnet.js';

const CLE_ETAT = 'fsv-synchro';
const APRES_MODIF_MS = 4000;
const PERIODE_MS = 30000;
const REESSAI_MS = 60000;
const MORCEAU = 256 * 1024;
const PAR_ENVOI = 150;
const ENVOI_MAX = 700 * 1024;

const etatVide = () => ({ curseur: 0, attente: {}, supprimes: {}, journee: 0, pdfEnvoyes: {}, init: false, derniere: '' });
function lireEtat() {
  try { return { ...etatVide(), ...JSON.parse(localStorage.getItem(CLE_ETAT) || '{}') }; } catch (_) { return etatVide(); }
}
function ecrireEtat(e) { try { localStorage.setItem(CLE_ETAT, JSON.stringify(e)); } catch (_) { /* plein : rien */ } }
// v1.13 : lecture + modification + écriture d'un seul tenant (sans « await » entre les deux) : une modification ou une
// suppression notée par l'appli pendant qu'un tour de synchro attend le NAS n'est plus écrasée par une copie ancienne.
function modifierEtat(fn) { const e = lireEtat(); fn(e); ecrireEtat(e); return e; }

let ctx = null; // { apresDistant(bilan), message(texte, genre, duree), voyant(etat, texte) }
let minuterie = 0;
let enCours = null;
let relancer = false;
let derniereErreur = '';
let voyantActuel = '';

const url = (action, extra = '') => `${lireReglages().adresse}/fiche-sync.php?action=${action}${extra}&v=2`;

async function appeler(action, { corps, entetes = {}, extra = '', binaire = false } = {}) {
  const controle = new AbortController();
  const minut = setTimeout(() => controle.abort(), DELAI_MS);
  try {
    const r = await fetch(url(action, extra), {
      method: 'POST', body: corps, headers: { 'X-Carnet-Cle': lireReglages().cle, ...entetes },
      credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: controle.signal,
    });
    if (binaire && /application\/pdf/.test(r.headers.get('content-type') || '')) return { octets: new Uint8Array(await r.arrayBuffer()) };
    let d = null;
    try { d = await r.json(); } catch (_) { d = null; }
    if (!d) return { injoignable: true, statut: r.status };
    if (d.erreur) return { erreur: String(d.erreur), code: Number(d.code) || r.status, detail: d.detail, attente: d.attente };
    return { d };
  } catch (_) {
    return { injoignable: true };
  } finally {
    clearTimeout(minut);
  }
}

const enAttente = (e) => Object.keys(e.attente).length + Object.keys(e.supprimes).length + (e.journee ? 1 : 0);

function voyant(etat) {
  const textes = {
    ok: 'Fiches synchronisées avec vos autres appareils.',
    attente: 'Modifications en attente d’envoi au NAS.',
    injoignable: 'NAS injoignable : tout est gardé sur cet appareil, envoi dès son retour.',
    erreur: derniereErreur || 'Synchronisation refusée par le NAS.',
    refusee: MESSAGE_CLE_REFUSEE,
    'a-tester': MESSAGE_A_TESTER,
  };
  voyantActuel = etat;
  if (ctx) ctx.voyant(etat, textes[etat] || '');
}
export const etatVoyant = () => voyantActuel;

// ---------- Appels depuis l'appli ----------
// À chaque modification d'une fiche (avant de l'enregistrer) : date de modification + file d'attente.
export function noterModif(f) {
  f.maj = Math.max(Date.now(), (f.maj || 0) + 1);
  const e = lireEtat();
  e.attente[f.id] = f.maj;
  delete e.supprimes[f.id];
  ecrireEtat(e);
  planifier(APRES_MODIF_MS);
}
export function noterSuppression(id) {
  const e = lireEtat();
  delete e.attente[id];
  e.supprimes[id] = Date.now();
  ecrireEtat(e);
  planifier(APRES_MODIF_MS);
}
// Nouvelle journée : tout ce qui a été modifié avant est effacé partout.
export function noterJournee() {
  const e = lireEtat();
  e.attente = {}; e.supprimes = {};
  e.journee = Date.now();
  ecrireEtat(e);
  planifier(500);
}

// Prochaine synchro : l'échéance la plus proche l'emporte (une demande rapprochée n'est jamais repoussée).
let echeance = Infinity;
export function planifier(ms) {
  const t = Date.now() + ms;
  if (t >= echeance) return;
  clearTimeout(minuterie);
  echeance = t;
  minuterie = setTimeout(() => { echeance = Infinity; synchroniser(); }, ms);
}

// ---------- PDF ----------
async function envoyerPdf(cle) {
  const enreg = await stock.lireLog(cle).catch(() => null);
  if (!enreg) return { absent: true };
  const octets = new Uint8Array(enreg.octets);
  const total = Math.max(1, Math.ceil(octets.length / MORCEAU));
  for (let i = 0; i < total; i++) {
    const part = octets.slice(i * MORCEAU, (i + 1) * MORCEAU);
    const emp = await stock.empreinte(part);
    const r = await appeler('pdf-envoyer', { corps: part, extra: `&cle=${cle}&morceau=${i}&total=${total}`, entetes: { 'Content-Type': 'application/octet-stream', 'X-Carnet-Empreinte': emp } });
    if (!r.d) return r;
    if (r.d.complet) break; // déjà sur le NAS
  }
  return { ok: true };
}

async function telechargerPdf(cle) {
  const r = await appeler('pdf-lire', { extra: `&cle=${cle}`, binaire: true });
  if (!r.octets) return r;
  if ((await stock.empreinte(r.octets)) !== cle) return { erreur: 'pdf-abime' };
  await stock.enregistrerLog(cle, r.octets);
  return { ok: true };
}

// ---------- Synchro ----------
// Fin du tour de synchro en cours (s'il y en a un) : au démarrage, la liste des missions attend ce tour pour qu'une
// clé refusée ne donne qu'UN appel refusé (F29).
export const attendreTour = () => (enCours || Promise.resolve()).catch(() => {});
export function synchroniser() {
  if (enCours) { relancer = true; return enCours; }
  const racine = document.documentElement.dataset;
  racine.synchroDebuts = String(+(racine.synchroDebuts || 0) + 1);
  enCours = (async () => {
    try { await unTour(); } catch (_) { voyant('injoignable'); planifier(REESSAI_MS); } finally {
      racine.synchroFins = String(+(racine.synchroFins || 0) + 1); // tours terminés (lu par les tests)
      enCours = null;
      if (relancer) { relancer = false; planifier(200); }
    }
  })();
  return enCours;
}

// v1.9 (F29) : clé refusée → plus AUCUN appel automatique (synchro, missions, envoi) jusqu'au prochain « Tester » réussi.
const cleRefusee = (r) => r.code === 401 || r.erreur === 'mot-de-passe';

function echec(r) {
  if (cleRefusee(r)) {
    noterCleRefusee();
    derniereErreur = MESSAGE_CLE_REFUSEE;
    if (ctx) ctx.message(MESSAGE_CLE_REFUSEE, 'erreur', 10000);
    voyant('refusee');
    return; // aucun nouvel essai programmé
  }
  if (r.injoignable || r.code === 429 || (r.code >= 500 && r.erreur !== 'action')) {
    voyant('injoignable');
    planifier(r.code === 429 && r.attente ? Math.min(600, r.attente + 1) * 1000 : REESSAI_MS);
    return;
  }
  const texte = `Synchronisation : ${messageErreur(r.erreur, r.code, r.detail)}`;
  if (texte !== derniereErreur && ctx) ctx.message(texte, 'erreur', 8000);
  derniereErreur = texte;
  voyant('erreur');
  planifier(5 * REESSAI_MS);
}

async function unTour() {
  clearTimeout(minuterie);
  echeance = Infinity;
  const acces = etatAcces();
  if (acces === 'sans-reglages') { voyant(''); return; }
  if (acces !== 'ok') { voyant(acces); return; } // à tester, ou clé refusée : aucun appel
  let e = lireEtat();
  if (document.visibilityState === 'hidden' && !enAttente(e)) { planifier(PERIODE_MS); return; }
  if (navigator.onLine === false) { voyant('injoignable'); planifier(REESSAI_MS); return; }
  // Première synchro de cet appareil : toutes ses fiches sont à envoyer (le NAS garde la plus récente).
  if (!e.init) {
    const toutes = await stock.toutesLesFiches();
    for (const f of toutes) if (!f.maj) { f.maj = f.cree || 1; await stock.enregistrerFiche(f); }
    e = modifierEtat((x) => { for (const f of toutes) if (!x.attente[f.id]) x.attente[f.id] = f.maj; x.init = true; });
  }
  voyant(enAttente(e) ? 'attente' : voyantActuel || 'attente');
  const bilan = { remplacees: [], supprimees: 0, recues: 0 };
  for (let tour = 0; tour < 20; tour++) {
    e = lireEtat();
    // 1. PDF des fiches à envoyer : une seule fois chacun
    const fiches = [];
    const absentes = [];
    for (const id of Object.keys(e.attente).slice(0, PAR_ENVOI)) {
      const f = await stock.lireFiche(id).catch(() => null);
      if (f) fiches.push(f); else absentes.push([id, e.attente[id]]);
    }
    modifierEtat((x) => { for (const [id, m] of absentes) if (x.attente[id] === m) delete x.attente[id]; });
    const cles = [...new Set(fiches.map((f) => f.log).filter((c) => c && !e.pdfEnvoyes[c]))];
    if (cles.length) {
      const p = await appeler('pdf-presents', { corps: JSON.stringify({ cles }), entetes: { 'Content-Type': 'application/json' } });
      if (!p.d) return echec(p);
      const presents = new Set(p.d.presents || []);
      for (const c of cles) {
        if (!presents.has(c)) {
          const r = await envoyerPdf(c);
          if (r.absent) continue;
          if (!r.ok) return echec(r);
        }
        modifierEtat((x) => { x.pdfEnvoyes[c] = true; });
      }
    }
    // 2. Fiches modifiées, suppressions, nouvelle journée
    e = lireEtat();
    // Envoi limité à ~700 Ko (sous la limite par défaut de 1 Mo du serveur web) : le reste part au tour suivant.
    const modifs = [];
    let taille = 0;
    for (const f of fiches.filter((x) => e.attente[x.id])) {
      const m = { id: f.id, maj: f.maj || e.attente[f.id], donnees: f };
      const t = JSON.stringify(m).length;
      if (modifs.length && taille + t > ENVOI_MAX) break;
      modifs.push(m); taille += t;
    }
    for (const [id, maj] of Object.entries(e.supprimes).slice(0, PAR_ENVOI)) modifs.push({ id, maj, supprime: true });
    const journee = e.journee || 0;
    const r = await appeler('synchro', { corps: JSON.stringify({ depuis: e.curseur, modifs, journee }), entetes: { 'Content-Type': 'application/json' } });
    if (!r.d) return echec(r);
    derniereErreur = '';
    // 3. Ce qui est parti sort de la file (sauf si la fiche a encore changé entre-temps)
    modifierEtat((x) => {
      for (const m of modifs) {
        if (m.supprime) { if (x.supprimes[m.id] === m.maj) delete x.supprimes[m.id]; } else if (x.attente[m.id] === m.maj) delete x.attente[m.id];
      }
      if (journee && x.journee === journee) x.journee = 0;
    });
    // 4. Changements venus des autres appareils
    await appliquer([...r.d.elements, ...(r.d.remplacees || [])], r.d, bilan);
    e = modifierEtat((x) => { x.curseur = r.d.curseur; x.derniere = new Date().toISOString(); });
    if (!r.d.suite && !enAttente(e)) break;
  }
  // 5. PDF des fiches reçues, pas encore sur cet appareil
  const manque = new Set();
  const garde = new Set(await stock.clesLogs().catch(() => []));
  for (const f of await stock.toutesLesFiches()) if (f.log && !garde.has(f.log)) manque.add(f.log);
  for (const c of manque) {
    const t = await telechargerPdf(c);
    if (t.ok) { modifierEtat((x) => { x.pdfEnvoyes[c] = true; }); bilan.recues++; }
    else if (t.injoignable) return echec(t);
  }
  if (bilan.recues || bilan.supprimees || bilan.remplacees.length) {
    if (bilan.supprimees) await stock.nettoyerLogs(await stock.toutesLesFiches()).catch(() => {});
    if (ctx) await ctx.apresDistant(bilan);
  }
  const fin = lireEtat();
  voyant(enAttente(fin) ? 'attente' : 'ok');
  planifier(enAttente(fin) ? APRES_MODIF_MS : PERIODE_MS);
}

// Vrai si la fiche locale a été envoyée au Carnet PLUS récemment que la version reçue (ou si celle-ci n'a pas la marque).
export function envoiPlusRecent(local, recue) {
  const l = local && local.carnet && local.carnet.envoyeLe;
  if (!l) return false;
  const r = recue && recue.carnet && recue.carnet.envoyeLe;
  return !r || r < l;
}

async function appliquer(elements, rep, bilan) {
  const vus = new Set();
  for (const el of elements) {
    if (vus.has(el.id + ':' + el.rev)) continue;
    vus.add(el.id + ':' + el.rev);
    const local = await stock.lireFiche(el.id).catch(() => null);
    let e = lireEtat(); // relu à chaque élément (v1.13) : ce que l'appli a noté entre-temps compte
    const pendant = e.attente[el.id] || e.supprimes[el.id] || 0;
    if (pendant && pendant > el.maj) continue; // modification locale plus récente : c'est elle qui part
    if (el.supprime) {
      modifierEtat((x) => { delete x.supprimes[el.id]; if (local) delete x.attente[el.id]; });
      if (local) { await stock.supprimerFiche(el.id); bilan.supprimees++; }
      continue;
    }
    // version plus récente venue d'ailleurs : la suppression locale, plus ancienne, est abandonnée
    e = modifierEtat((x) => { if (x.supprimes[el.id] === e.supprimes[el.id]) delete x.supprimes[el.id]; });
    if (local && (local.maj || 0) >= el.maj) { if (e.attente[el.id] === local.maj && local.maj === el.maj) modifierEtat((x) => { if (x.attente[el.id] === local.maj) delete x.attente[el.id]; }); continue; }
    const f = { ...el.donnees, maj: el.maj };
    // v1.9 (F30) : la marque « envoyé au Carnet » (et sa date) n'est jamais perdue : la version reçue gagne pour le
    // reste, mais si cet appareil connaît un envoi plus récent (fiche modifiée ailleurs par un appareil resté hors
    // ligne), il le garde et renvoie la fiche fusionnée au NAS pour les autres appareils.
    const garderMarque = envoiPlusRecent(local, f);
    if (garderMarque) {
      f.carnet = { ...(f.carnet || local.carnet), envoyeLe: local.carnet.envoyeLe, remplace: !!local.carnet.remplace };
      f.maj = Math.max(Date.now(), el.maj + 1);
    }
    await stock.enregistrerFiche(f);
    const avant = e.attente[el.id];
    modifierEtat((x) => {
      if (x.attente[el.id] === avant) delete x.attente[el.id];
      if (garderMarque) x.attente[el.id] = f.maj;
    });
    bilan.recues++;
    if (local) bilan.remplacees.push({ id: el.id, conflit: !!avant, fiche: f });
  }
  // Curseur trop ancien (ou NAS remis à zéro) : liste complète ; les fiches que le NAS n'a plus sont effacées ici,
  // sauf celles qui attendent d'être envoyées (plus récentes que la dernière nouvelle journée).
  if (rep.complet && Array.isArray(rep.ids)) {
    const vivants = new Set(rep.ids);
    for (const f of await stock.toutesLesFiches()) {
      if (vivants.has(f.id)) continue;
      const e = lireEtat();
      if (e.attente[f.id] && e.attente[f.id] > (rep.videLe || 0)) continue;
      modifierEtat((x) => { delete x.attente[f.id]; });
      await stock.supprimerFiche(f.id);
      bilan.supprimees++;
    }
  }
}

// ---------- Installation ----------
export function installerSynchro(c) {
  ctx = c;
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') planifier(300); });
  window.addEventListener('online', () => planifier(300));
  window.addEventListener('focus', () => planifier(300));
  // Test réussi, clé refusée ailleurs (envoi, missions), réglages oubliés : voyant à jour, synchro relancée si permise.
  surChangementAcces(() => { derniereErreur = ''; planifier(100); });
  planifier(50);
}

// Réglages changés (adresse, clé) : nouvel essai tout de suite.
export function reglagesChanges() {
  derniereErreur = '';
  planifier(100);
}
