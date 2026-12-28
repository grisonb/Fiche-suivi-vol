// Synchronisation des fiches entre les appareils (iPad, téléphone, PC) par le NAS (fiche-sync.php, à côté de carnet.php).
// Même adresse et même clé que l'envoi au Carnet de vol ; RIEN n'est envoyé tant qu'elles ne sont pas réglées.
// - Automatique : à l'ouverture, au retour au premier plan, au retour du réseau, quelques secondes après chaque
//   modification, et toutes les 30 s quand l'appli est affichée. Jamais de blocage de la saisie : tout se passe en
//   arrière-plan ; sans réseau ou NAS éteint, l'appli marche en local et garde une file d'attente.
// - Par fiche, « la dernière modification gagne » (date « maj » de la fiche, en ms).
// - Suppressions et « Nouvelle journée » envoyées aussi ; le NAS garde les marques de suppression 30 jours.
// - PDF des logs : envoyés (en morceaux de 256 Ko) et téléchargés une seule fois (clé = empreinte SHA-256).
// File d'attente et curseur : localStorage (petits) ; fiches et PDF : IndexedDB (stockage.js).
// v1.14 (F60) — règles de sécurité (le 09/12, un PC vide sur lequel « Nouvelle journée » avait été touchée AVANT de le
// brancher a effacé toutes les fiches des autres appareils à sa première synchro) :
// - Première synchro d'un appareil (ou après un changement d'adresse du NAS) : il REÇOIT seulement ; il n'envoie ni
//   fiche, ni suppression, ni Nouvelle journée. Ses propres fiches partent au tour suivant.
// - Suppressions et Nouvelle journée ne sont notées que sur un appareil déjà synchronisé (geste volontaire) ;
//   restées en attente plus de 24 h, elles ne partent qu'après une question (v1.46 ; avant : abandonnées en silence, la
//   fiche restait vivante sur le NAS et pouvait revenir).
// v1.46 — une fiche effacée ne revient plus toute seule :
// - Ajouts automatiques (équipage, carburants affichés, valeurs du log relues, numéros recalculés) : noterAuto, « maj »
//   + 1 ms seulement ; un effacement ou une vraie modification faits après la dernière vraie modification gagnent.
// - « effaces » : ce qui a été effacé ici (id → date), 60 jours. Une version pas plus récente n'est jamais reprise du NAS
//   (l'effacement repart) et est retirée de l'appareil si une écriture en cours l'y a remise.
// - L'absence d'une fiche sur le NAS ne veut jamais dire « à effacer » : elle est renvoyée.
// - Plus d'une fiche à effacer d'un coup : question « Effacer N fiches venant d'un autre appareil ? » ; « Non » =
//   gardées et renvoyées au NAS. Tout ce que la synchro efface est copié 7 jours (stockage.js, Réglages).
// v1.61 (F179) — réglages Drive (adresse du script, clé) : un élément « reglage-drive » du même registre, hors des fiches (jamais dans la
// base, les archives ni les questions d'effacement). La saisie la plus récente gagne (saisiLe). « Effacer » = l'élément remplacé par une
// marque { efface } ; la suppression ordinaire du NAS veut dire « Nouvelle journée » : les réglages sont alors remis. L'envoi porte la date
// de saisie, ou celle de la version vue sur le NAS + 1 ms : jamais par-dessus une version qu'on n'a pas vue.
// v1.63 (F180) : chiffrés avant l'envoi (drive.js). sigDrive : mot de passe NAS avec lequel les réglages ont été comparés à ceux du NAS. S'il est
// absent (première synchro en v1.63) ou s'il a changé, envoi daté de 1 ms : le NAS le refuse et répond avec sa version, que l'on compare.
import { migrerSlot } from './fiche.js';
import * as stock from './stockage.js';
import * as drive from './drive.js';
import { lireReglages, signatureReglages, empreinteAdresse, messageErreur, DELAI_MS, etatAcces, noterCleRefusee, surChangementAcces, MESSAGE_CLE_REFUSEE, MESSAGE_A_TESTER } from './carnet.js';

const CLE_ETAT = 'fsv-synchro';
const APRES_MODIF_MS = 4000;
const PERIODE_MS = 30000;
const REESSAI_MS = 60000;
const MORCEAU = 256 * 1024;
const PAR_ENVOI = 150;
const ENVOI_MAX = 700 * 1024;
const SUPPRESSION_MAX_MS = 24 * 3600 * 1000; // suppressions / Nouvelle journée plus vieilles : question avant l'envoi
const EFFACES_MS = 60 * 86400000;

const etatVide = () => ({ curseur: 0, attente: {}, supprimes: {}, journee: 0, pdfEnvoyes: {}, init: false, derniere: '', nas: '', effaces: {}, docs: {}, confirmes: {}, journeeOk: 0, reglage: 0, sigDrive: '', verifDrive: false });
// Empreinte courte de l'adresse du NAS (pas l'adresse elle-même) : un autre NAS = nouvelle première synchro.
const empreinteNas = () => empreinteAdresse(lireReglages().adresse);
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
let driveRelu = false;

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

const enAttente = (e) => Object.keys(e.attente).length + Object.keys(e.supprimes).length + (e.journee ? 1 : 0) + (e.reglage ? 1 : 0);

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
  const e = lireEtat();
  f.maj = Math.max(Date.now(), (f.maj || 0) + 1, (e.effaces[f.id] || 0) + 1, (e.journee || 0) + 1);
  e.attente[f.id] = f.maj;
  delete e.supprimes[f.id];
  delete e.effaces[f.id]; // remise volontaire (Reprendre, Récupérer…)
  ecrireEtat(e);
  planifier(APRES_MODIF_MS);
}
// v1.46 : ajout fait par l'appli toute seule : la date n'avance que d'1 ms (assez pour partir au NAS, jamais assez pour
// gagner contre un effacement ou une vraie modification). Faux si la fiche a été effacée ici : ne rien enregistrer.
export function noterAuto(f) {
  const e = lireEtat();
  const maj = (f.maj || f.cree || 0) + 1;
  if (e.supprimes[f.id] || e.effaces[f.id] >= maj || e.journee >= maj) return false;
  f.maj = maj;
  e.attente[f.id] = maj;
  ecrireEtat(e);
  planifier(APRES_MODIF_MS);
  return true;
}
// v1.61 (F179) : réglages Drive tapés ou effacés sur cet appareil
export function noterReglageDrive() { modifierEtat((e) => { e.reglage = drive.saisiLe(); }); planifier(500); }
// À l'ouverture, avant de lire les fiches : réglages tapés en v1.60 (à partager), ou reçus par la v1.60, qui les rangeait avec les documents.
export async function reprendreReglageDrive() {
  if (drive.daterAnciens()) modifierEtat((e) => { e.reglage = drive.saisiLe(); });
  const x = await stock.lireFiche(drive.ID_NAS);
  if (x) {
    const r = await drive.recevoir(x);
    modifierEtat((e) => { delete e.attente[x.id]; delete e.supprimes[x.id]; e.reglage = r.renvoyer ? (x.maj || 0) + 1 : 0; });
    await stock.supprimerFiche(x.id);
  }
  if (await stock.lireSauvegarde(drive.ID_NAS)) await stock.retirerSauvegarde(drive.ID_NAS);
}
async function appliquerReglage(el, rep, bilan) {
  bilan.reglageVu = true;
  const r = el.supprime ? { pris: false, renvoyer: !!drive.saisiLe() } : await drive.recevoir(el.donnees, lireEtat().verifDrive); // supprime : Nouvelle journée
  if (r.pris) bilan.reglage = true;
  modifierEtat((e) => { e.verifDrive = false; e.reglage = r.renvoyer ? Math.max(el.maj, rep.videLe || 0) + 1 : 0; });
}
// Suppression volontaire (corbeille « Supprimer la fiche », DIVERS…) : envoyée seulement si cet appareil est déjà
// synchronisé avec ce NAS ; sinon elle reste locale (un appareil jamais branché n'efface rien ailleurs).
// x : fiche ou document effacé ; à appeler AVANT de l'effacer du magasin.
export function noterSuppression(x) {
  const e = lireEtat();
  const t = Math.max(Date.now(), (x.maj || 0) + 1); // jamais plus vieille que la fiche (horloges décalées)
  delete e.attente[x.id];
  e.effaces[x.id] = t;
  if (x.type) e.docs[x.id] = 1;
  if (e.init && e.nas === empreinteNas()) e.supprimes[x.id] = t;
  ecrireEtat(e);
  planifier(500);
}
// Nouvelle journée : tout ce qui a été modifié avant est effacé partout — seulement depuis un appareil déjà
// synchronisé avec ce NAS (sur un appareil pas encore branché, elle ne vide que lui-même).
// enregs : tout ce qui est effacé ; à appeler AVANT d'effacer le magasin.
export function noterJournee(enregs = []) {
  const e = lireEtat();
  e.attente = {}; e.supprimes = {}; e.confirmes = {};
  const t = enregs.reduce((m, x) => Math.max(m, (x.maj || 0) + 1), Date.now());
  for (const x of enregs) { e.effaces[x.id] = t; if (x.type) e.docs[x.id] = 1; }
  e.journee = e.init && e.nas === empreinteNas() ? t : 0;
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

// v1.46 : effacé ici, mais encore (ou de nouveau) dans le magasin : une écriture commencée avant l'effacement s'est terminée
// après. Retiré (copie gardée 7 jours). Appelé à l'ouverture et à chaque tour. → nombre retiré.
export async function retirerRevenantes() {
  const { effaces } = lireEtat();
  let n = 0;
  if (!Object.keys(effaces).length) return n;
  for (const x of await stock.toutesLesFiches()) {
    if (!(effaces[x.id] >= (x.maj || 0))) continue;
    await stock.sauvegarder(x);
    await stock.supprimerFiche(x.id);
    modifierEtat((e) => { if (e.attente[x.id] <= effaces[x.id]) delete e.attente[x.id]; });
    n++;
  }
  return n;
}

// v1.46 : effacements notés ici depuis plus de 24 h et jamais envoyés : question (documents seuls : envoyés sans question).
// Oui : ils partent, à leur date d'origine (une fiche modifiée depuis ailleurs est gardée). Non : oubliés, tout est
// redemandé au NAS et les fiches reviennent sur cet appareil.
async function demanderAnciens() {
  const e = lireEtat(), limite = Date.now() - SUPPRESSION_MAX_MS;
  const ids = Object.keys(e.supprimes).filter((id) => e.supprimes[id] <= limite && !e.docs[id] && !e.confirmes[id]);
  const journee = e.journee && e.journee <= limite && e.journeeOk !== e.journee ? e.journee : 0;
  if (!ids.length && !journee) return;
  const oui = ctx && ctx.demanderAncien ? await ctx.demanderAncien({ n: ids.length, le: journee || Math.max(...ids.map((id) => e.supprimes[id])), journee: !!journee }) : false;
  modifierEtat((x) => {
    if (oui) { for (const id of ids) x.confirmes[id] = 1; if (journee && x.journee === journee) x.journeeOk = journee; return; }
    for (const id of ids) { delete x.supprimes[id]; delete x.effaces[id]; }
    if (journee) { if (x.journee === journee) x.journee = 0; for (const id of Object.keys(x.effaces)) if (x.effaces[id] <= journee) delete x.effaces[id]; }
    x.curseur = 0;
  });
}

// ---------- Synchro ----------
// Fin du tour de synchro en cours (s'il y en a un) : au démarrage, la liste des missions attend ce tour pour qu'une
// clé refusée ne donne qu'UN appel refusé (F29).
export const attendreTour = () => (enCours || Promise.resolve()).catch(() => {});
export const enTour = () => !!enCours; // v1.56 (F162)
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
  // F60 : première synchro avec ce NAS (appareil neuf, vide, ou autre adresse) : on repart d'un état propre ; les
  // suppressions et Nouvelle journée notées avant sont oubliées (elles ne concernaient que cet appareil).
  // Appareil déjà synchronisé avant la v1.14 (sans empreinte) : il garde son état et sa file d'attente.
  if (e.init && !e.nas) e = modifierEtat((x) => { x.nas = empreinteNas(); });
  if (!e.init || e.nas !== empreinteNas()) {
    e = { ...etatVide(), pdfEnvoyes: {}, nas: empreinteNas() };
    ecrireEtat(e);
  }
  const premiere = !e.init; // ce tour-ci : réception seulement
  if (premiere) drive.oublierEffacement();
  const sig = `2:${signatureReglages()}`, relire = drive.aRetaper() && !driveRelu; // v1.64 : illisible : relu une fois à chaque ouverture
  driveRelu = true;
  if (e.sigDrive !== sig || relire) e = modifierEtat((x) => { x.sigDrive = sig; if (drive.saisiLe()) { x.reglage = x.reglage || 1; x.verifDrive = true; } });
  // Mémoire des effacements : 60 jours (le NAS garde ses marques 30 jours)
  e = modifierEtat((x) => {
    for (const [id, t] of Object.entries(x.effaces)) if (Date.now() - t > EFFACES_MS && !x.supprimes[id]) { delete x.effaces[id]; delete x.docs[id]; }
    for (const id of Object.keys(x.confirmes)) if (!x.supprimes[id]) delete x.confirmes[id];
  });
  voyant(enAttente(e) ? 'attente' : voyantActuel || 'attente');
  const bilan = { remplacees: [], supprimees: 0, recues: 0, aEffacer: [] };
  const recus = new Map(); // première synchro : id → date de la version du NAS
  for (let tour = 0; tour < 20; tour++) {
    e = lireEtat();
    if (premiere) { // F60 : rien n'est envoyé pendant la première synchro
      const r = await appeler('synchro', { corps: JSON.stringify({ depuis: e.curseur, modifs: [], journee: 0 }), entetes: { 'Content-Type': 'application/json' } });
      if (!r.d) return echec(r);
      derniereErreur = '';
      await appliquer(r.d.elements, r.d, bilan);
      for (const x of r.d.elements) recus.set(x.id, x.maj);
      e = modifierEtat((x) => { x.curseur = r.d.curseur; x.derniere = new Date().toISOString(); });
      if (r.d.suite) continue;
      // Tout est reçu : les fiches propres à cet appareil partiront au tour suivant (le NAS garde la plus récente).
      const toutes = await stock.toutesLesFiches();
      for (const f of toutes) if (!f.maj) { f.maj = f.cree || 1; await stock.enregistrerFiche(f); }
      // (une fiche locale plus récente que celle du NAS part aussi ; une identique ou plus ancienne, non)
      e = modifierEtat((x) => { for (const f of toutes) if (!x.attente[f.id] && !(recus.get(f.id) >= f.maj)) x.attente[f.id] = f.maj; x.init = true; if (!bilan.reglageVu) x.reglage = drive.saisiLe(); });
      break;
    }
    await demanderAnciens();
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
    const bloc = lireEtat().reglage ? await drive.pourNas() : null; // chiffré AVANT de relire l'état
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
    const reglage = e.reglage && bloc && bloc.saisiLe === drive.saisiLe() ? bloc : null; // retapé entre-temps : tour suivant
    if (reglage) modifs.push({ id: drive.ID_NAS, maj: e.reglage, donnees: reglage });
    const journee = e.journee || 0;
    const r = await appeler('synchro', { corps: JSON.stringify({ depuis: e.curseur, modifs, journee }), entetes: { 'Content-Type': 'application/json' } });
    if (!r.d) return echec(r);
    derniereErreur = '';
    // 3. Ce qui est parti sort de la file (sauf si la fiche a encore changé entre-temps)
    modifierEtat((x) => {
      if (x.reglage === e.reglage && (reglage || !bloc)) x.reglage = 0;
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
  // F60 : effacements demandés par les autres appareils (question au-delà d'une fiche, copie de sécurité)
  await effacerVenusDAilleurs(bilan);
  await retirerRevenantes();
  // 5. PDF des fiches reçues, pas encore sur cet appareil
  const manque = new Set();
  const garde = new Set(await stock.clesLogs().catch(() => []));
  for (const f of await stock.toutesLesFiches()) if (f.log && !garde.has(f.log)) manque.add(f.log);
  for (const c of manque) {
    const t = await telechargerPdf(c);
    if (t.ok) { modifierEtat((x) => { x.pdfEnvoyes[c] = true; }); bilan.recues++; }
    else if (t.injoignable) return echec(t);
  }
  if (bilan.reglage && ctx && ctx.reglageDrive) ctx.reglageDrive();
  if (bilan.recues || bilan.supprimees || bilan.remplacees.length) {
    if (bilan.supprimees) await stock.nettoyerLogs(await stock.toutesLesFiches()).catch(() => {});
    if (ctx) await ctx.apresDistant(bilan);
  }
  if (ctx && ctx.apresTour) await ctx.apresTour().catch(() => {}); // v1.43 : fiches à jour : équipages des anciennes FDM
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

// v1.43, v1.45 : seuls l'équipage ou les carburants recopiés de l'affichage (jamais montrés eux-mêmes) ont changé : pas de message « remplacée », historique Annuler gardé.
function memeSaufDiscrets(a, b) {
  // v1.55 : saisieCompagnie : marque du Récapitulatif seulement
  // v1.47 : psc et avion jamais montrés sur la fiche ; config et refuelling : absent = valeur par défaut
  const nu = ({ maj, equipage, fuelTOAffiche, etapeFuelAffiche, fuelLdgAffiche, psc, pscManuel, avion, avionLog, configManuel, saisieCompagnie, config = 'Pax', refuelling = false, ...x }) => JSON.stringify([x.type ? x : migrerSlot(x), config, refuelling]); // slots mis à la forme v1.41 des deux côtés
  return nu(a) === nu(b);
}

async function appliquer(elements, rep, bilan) {
  const vus = new Set();
  for (const el of elements) {
    if (vus.has(el.id + ':' + el.rev)) continue;
    vus.add(el.id + ':' + el.rev);
    if (el.id === drive.ID_NAS) { await appliquerReglage(el, rep, bilan); continue; }
    const local = await stock.lireFiche(el.id).catch(() => null);
    let e = lireEtat(); // relu à chaque élément (v1.13) : ce que l'appli a noté entre-temps compte
    // v1.46 : effacée ici, et pas modifiée depuis : jamais reprise ; l'effacement que le NAS n'a pas repart
    const efface = e.effaces[el.id] || 0;
    if (!el.supprime && efface >= el.maj) {
      if (!(e.journee >= efface)) modifierEtat((x) => { x.supprimes[el.id] = efface; });
      continue;
    }
    const pendant = e.attente[el.id] || e.supprimes[el.id] || 0;
    if (pendant && pendant > el.maj) continue; // modification locale plus récente : c'est elle qui part
    if (el.supprime) {
      modifierEtat((x) => { delete x.supprimes[el.id]; });
      if (local && !bilan.aEffacer.some((y) => y.id === el.id)) bilan.aEffacer.push({ id: el.id, maj: el.maj, local });
      continue;
    }
    // version plus récente venue d'ailleurs : la suppression locale, plus ancienne, est abandonnée
    e = modifierEtat((x) => { if (x.supprimes[el.id] === e.supprimes[el.id]) delete x.supprimes[el.id]; });
    // v1.46 : même date mais contenu différent : deux appareils ont complété la même fiche seuls (+ 1 ms) : celle du NAS
    // est prise, l'appli la complétera de nouveau.
    const jumelles = local && local.maj === el.maj && JSON.stringify({ ...local, maj: 0 }) !== JSON.stringify({ ...el.donnees, maj: 0 });
    if (local && (local.maj || 0) >= el.maj && !jumelles) { if (e.attente[el.id] === local.maj && local.maj === el.maj) modifierEtat((x) => { if (x.attente[el.id] === local.maj) delete x.attente[el.id]; }); continue; }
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
    if (local) bilan.remplacees.push({ id: el.id, conflit: !!avant, fiche: f, discret: jumelles || memeSaufDiscrets(local, f) });
  }
  // Curseur trop ancien (ou NAS remis à zéro) : liste complète. F60 : une fiche que le NAS n'a pas n'est JAMAIS
  // effacée ici (l'absence ne veut pas dire « supprimée ») : elle est renvoyée au NAS.
  if (rep.complet && Array.isArray(rep.ids)) {
    const vivants = new Set(rep.ids);
    if (!vivants.has(drive.ID_NAS) && drive.saisiLe()) modifierEtat((x) => { x.reglage = x.reglage || drive.saisiLe(); });
    const aRenvoyer = (await stock.toutesLesFiches()).filter((f) => !vivants.has(f.id) && !bilan.aEffacer.some((y) => y.id === f.id));
    if (aRenvoyer.length) modifierEtat((x) => { for (const f of aRenvoyer) if (!x.attente[f.id]) x.attente[f.id] = f.maj || f.cree || 1; });
  }
}

// F60 : applique les effacements reçus. Plus d'UNE fiche d'un coup : on demande d'abord (« Non » : gardées, renvoyées
// au NAS avec une date plus récente, donc elles reviennent aussi sur les autres appareils). Chaque enregistrement
// effacé est copié 7 jours (récupérable dans Réglages).
async function effacerVenusDAilleurs(bilan) {
  const liste = bilan.aEffacer.splice(0);
  if (!liste.length) return;
  const nFiches = liste.filter((x) => !x.local.type).length;
  let oui = true;
  if (nFiches > 1) oui = ctx && ctx.demanderEffacement ? await ctx.demanderEffacement(nFiches) : false;
  for (const x of liste) {
    const local = await stock.lireFiche(x.id).catch(() => null);
    if (!local) continue;
    if (oui) {
      modifierEtat((e) => { delete e.attente[x.id]; e.effaces[x.id] = Math.max(x.maj || 0, local.maj || 0); if (local.type) e.docs[x.id] = 1; });
      await stock.sauvegarder(local);
      await stock.supprimerFiche(x.id);
      bilan.supprimees++;
    } else {
      local.maj = Math.max(Date.now(), (x.maj || 0) + 1, (local.maj || 0) + 1);
      await stock.enregistrerFiche(local);
      modifierEtat((e) => { e.attente[x.id] = local.maj; delete e.supprimes[x.id]; });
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
