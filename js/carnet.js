// Envoi d'un vol au Carnet de vol (copie NAS), comme NPF-Q400 : format « carnet-vol-npf » version 2.
// SEUL envoi réseau de l'application, et uniquement sur appui du bouton « Envoyer au Carnet de vol »
// (plus la lecture de la liste des missions). Adresse du NAS et clé : réglages gardés sur l'iPad seulement.

const CLE_REGLAGES = 'fsv-carnet-reglages';
const CLE_DEFAUTS = 'fsv-carnet-defauts';
const CLE_MISSIONS = 'fsv-carnet-missions';
export const DELAI_MS = 15000;

const lireJson = (k, def) => { try { return JSON.parse(localStorage.getItem(k) || '') || def; } catch (_) { return def; } };
const ecrireJson = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };

// ---------- Réglages (clé ; v1.37 (F135) : adresse du NAS écrite dans l'appli) ----------
// Adresse du NAS commune à toutes les PWA qui lui parlent : dossier des services de la Fiche (carnet.php : dépôt au
// Carnet et liste des missions ; fiche-sync.php : synchro des fiches ; fiche-archives.php : archives). Plus rien à
// taper : seule la clé est demandée (une fois par appareil, gardée sur l'appareil). Tests : serveur simulé
// (faux NAS du serveur local, ou window.__adresseNasTest), jamais le vrai NAS.
export const ADRESSE_NAS = 'https://grisonb.synology.me/carnet-api';
// Sécurité des tests : appli servie en local (127.0.0.1 / localhost : serveur de test) → faux NAS du serveur local,
// jamais le vrai NAS.
const enLocal = () => typeof location !== 'undefined' && /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
export const adresseNas = () => (typeof window !== 'undefined' && window.__adresseNasTest) || (enLocal() ? `${location.origin}/faux-nas` : ADRESSE_NAS);
export const lireReglages = () => ({ adresse: adresseNas(), cle: String(lireJson(CLE_REGLAGES, {}).cle || '') });
export function ecrireReglages(cle) {
  ecrireJson(CLE_REGLAGES, { cle: String(cle || '') });
}
export const oublierReglages = () => { try { localStorage.removeItem(CLE_REGLAGES); } catch (_) {} oublierAcces(); };
export const reglagesComplets = () => !!lireReglages().cle;
// Empreinte courte d'une adresse (synchro : un autre NAS = nouvelle première synchro).
export function empreinteAdresse(a) {
  a = String(a || '');
  let h = 5381;
  for (let i = 0; i < a.length; i++) h = (Math.imul(h, 33) ^ a.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
// v1.37 (F135) : appareil réglé avant (adresse tapée + clé) : passage à l'adresse intégrée SANS rien demander. La clé
// est gardée ; l'ancienne adresse est effacée ; les états liés à l'adresse (connexion testée ou clé refusée, synchro
// déjà faite, archives) sont reportés sur l'adresse intégrée : ni nouveau test, ni nouvelle première synchro.
export function migrerAdresseNas() {
  const r = lireJson(CLE_REGLAGES, null);
  if (!r || !('adresse' in r)) return false;
  const cle = String(r.cle || ''), ancienne = normaliserAdresse(r.adresse), neuve = adresseNas();
  const sigA = signatureReglages(ancienne, cle), sigN = signatureReglages(neuve, cle);
  const a = lireJson(CLE_ACCES, null);
  if (a) ecrireJson(CLE_ACCES, { ...a, teste: a.teste && a.teste === sigA ? sigN : a.teste, refus: a.refus && a.refus === sigA ? sigN : a.refus });
  const s = lireJson('fsv-synchro', null);
  if (s && s.nas && s.nas === empreinteAdresse(ancienne)) ecrireJson('fsv-synchro', { ...s, nas: empreinteAdresse(neuve) });
  const ar = lireJson('fsv-archives-nas', null);
  if (ar && ar.refus && ar.refus === sigA) ecrireJson('fsv-archives-nas', { ...ar, refus: sigN });
  if (cle) ecrireJson(CLE_REGLAGES, { cle }); else { try { localStorage.removeItem(CLE_REGLAGES); } catch (_) {} }
  return true;
}
export function normaliserAdresse(a) {
  let v = String(a || '').trim().replace(/\/+$/, '').replace(/\/carnet\.php$/i, '');
  if (v && !/^https?:\/\//i.test(v)) v = 'https://' + v;
  return v;
}
const urlCarnet = (action) => `${lireReglages().adresse}/carnet.php?action=${action}&v=2`;

// ---------- Accès au NAS : testé / refusé (v1.9, F29 et F31) ----------
// Une clé refusée ne doit JAMAIS bloquer le NAS (chaque essai raté compte sur le NAS ; trop d'essais bloquent aussi
// l'app Carnet de vol). Règle : AUCUN appel au NAS (synchro, liste des missions, envoi au Carnet) tant que les
// réglages de cet appareil n'ont pas été validés par « Tester » ; dès qu'une clé est refusée, tout s'arrête jusqu'au
// prochain test réussi. Changer l'adresse ou la clé oblige à retester. État gardé sur l'appareil :
// localStorage « fsv-nas-acces » = { teste: signature des réglages testés avec succès, refus: signature refusée }.
const CLE_ACCES = 'fsv-nas-acces';
const EVENEMENT_ACCES = 'fsv-nas-acces';
// Résumé des réglages (adresse + clé), jamais la clé en clair.
export function signatureReglages(adresse = lireReglages().adresse, cle = lireReglages().cle) {
  let h = 5381;
  for (const c of `${normaliserAdresse(adresse)}\n${String(cle || '')}`) h = (Math.imul(h, 33) ^ c.codePointAt(0)) >>> 0;
  return h.toString(36);
}
const lireAcces = () => lireJson(CLE_ACCES, null);
function ecrireAcces(a) {
  ecrireJson(CLE_ACCES, a);
  try { window.dispatchEvent(new Event(EVENEMENT_ACCES)); } catch (_) { /* hors navigateur */ }
}
export const surChangementAcces = (f) => window.addEventListener(EVENEMENT_ACCES, f);
// 'sans-reglages' | 'a-tester' | 'refusee' | 'ok'
export function etatAcces() {
  if (!reglagesComplets()) return 'sans-reglages';
  const a = lireAcces() || {};
  const sig = signatureReglages();
  if (a.refus === sig) return 'refusee';
  return a.teste === sig ? 'ok' : 'a-tester';
}
export const accesAutorise = () => etatAcces() === 'ok';
export const MESSAGE_CLE_REFUSEE = 'Mot de passe NAS refusé : retape-le dans ☰ Réglages puis touche Connexion.';
export const MESSAGE_A_TESTER = 'Pas connecté au NAS : ☰ Réglages, puis Connexion.';
// Clé refusée par le NAS (synchro, missions ou envoi) : plus aucun appel automatique jusqu'au prochain test réussi.
export function noterCleRefusee() {
  if (!reglagesComplets()) return;
  ecrireAcces({ ...(lireAcces() || {}), teste: '', refus: signatureReglages() });
}
export const noterTestReussi = (adresse, cle) => ecrireAcces({ teste: signatureReglages(adresse, cle), refus: '' });
export const oublierAcces = () => ecrireAcces({ teste: '', refus: '' });
// Passage à la v1.9 : un appareil déjà réglé dont la dernière synchro a réussi (voyant vert en v1.8) est considéré
// comme déjà testé ; les autres devront toucher « Tester » une fois.
export function migrerAcces() {
  if (lireAcces() !== null || !reglagesComplets()) return;
  const s = lireJson('fsv-synchro', {});
  ecrireAcces({ teste: s && s.derniere ? signatureReglages() : '', refus: '' });
}

// Bouton « Tester » (F31) : UN appel à carnet.php (action « test », POST, adresse intégrée et clé tapée). Si la demande
// n'aboutit pas du tout, une seconde demande SANS clé (rien n'est compté sur le NAS) distingue « le serveur répond
// mais l'adresse est fausse » de « NAS injoignable ».
// Renvoie { etat: 'ok' | 'cle' | 'injoignable' | 'adresse' | 'attente' | 'erreur', message }.
export async function testerConnexion(cleTapee, adresseTapee = adresseNas()) {
  const adresse = normaliserAdresse(adresseTapee);
  const cle = String(cleTapee || '');
  let u = null;
  try { u = new URL(adresse); } catch (_) { u = null; }
  if (!u || !/^https?:$/.test(u.protocol) || !u.hostname || !cle) {
    return { etat: 'adresse', message: !cle ? 'Mot de passe NAS absent : tape-le puis touche Connexion.' : 'Le NAS ne répond pas comme prévu : réessaie plus tard.' };
  }
  if (navigator.onLine === false) return { etat: 'injoignable', message: 'Pas de réseau sur cet appareil : réessaie quand il revient.' };
  const r = await appeler(`${adresse}/carnet.php?action=test&v=2`, { method: 'POST', headers: { 'X-Carnet-Cle': cle } });
  const d = r.donnees;
  if (d && d.ok === true) { noterTestReussi(adresse, cle); return { etat: 'ok', message: 'Connexion OK' }; }
  if (d && d.erreur) {
    const code = Number(d.code) || r.statut;
    if (code === 401 || d.erreur === 'mot-de-passe') return { etat: 'cle', message: 'Mot de passe NAS refusé : vérifie-le puis touche Connexion.' };
    if (code === 429 || d.erreur === 'trop-d-essais') {
      const min = Math.max(1, Math.ceil((Number(d.attente) || 60) / 60));
      return { etat: 'attente', message: `Trop d’essais de mot de passe : le NAS attend environ ${min} min avant d’accepter un nouvel essai.` };
    }
    if (code === 403 || d.erreur === 'origine' || d.erreur === 'action' || code === 404) return { etat: 'adresse', message: 'Le NAS ne répond pas comme prévu : réessaie plus tard.' };
    return { etat: 'erreur', message: messageErreur(d.erreur, code, d.detail) };
  }
  if (!r.injoignable) return { etat: 'adresse', message: 'Le NAS ne répond pas comme prévu : réessaie plus tard.' }; // réponse sans JSON (page d'erreur)
  // Rien de lisible : le serveur répond-il (adresse fausse, page sans autorisation) ou rien du tout (NAS éteint) ?
  const repond = await sonder(`${adresse}/carnet.php?action=etat`);
  return repond
    ? { etat: 'adresse', message: 'Le NAS ne répond pas comme prévu : réessaie plus tard.' }
    : { etat: 'injoignable', message: 'NAS injoignable (il est éteint de 23 h 59 à 6 h).' };
}
async function sonder(url) {
  const controle = new AbortController();
  const minuterie = setTimeout(() => controle.abort(), DELAI_MS);
  try {
    await fetch(url, { mode: 'no-cors', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: controle.signal });
    return true;
  } catch (_) { return false; } finally { clearTimeout(minuterie); }
}

// ---------- Valeurs gardées pour la fiche suivante ----------
export const lireDefauts = () => lireJson(CLE_DEFAUTS, { avion: '', copi: '', mission: '' });
export function memoriserDefauts(c) {
  const d = lireDefauts();
  ecrireJson(CLE_DEFAUTS, { avion: c.avion || d.avion || '', copi: c.copi ?? d.copi ?? '', mission: c.mission || d.mission || '' });
}

// Champs du volet propres à chaque étape (v1.6).
export const CHAMPS_CARNET = ['avion', 'copi', 'fonction', 'regles', 'approches', 'atterrissages', 'mission', 'heures']; // v1.28 : + heures (UTC / LOC)

// Volet « Carnet de vol » d'une fiche. À la première ouverture, il reprend les valeurs de l'étape précédente
// (ordre chronologique) ; sans étape précédente : avion, copi et mission gardés de la dernière saisie, CDB, IFR, 1, 1.
export function carnetDeFiche(f, precedente = null) {
  if (!f.carnet) {
    const d = lireDefauts();
    f.carnet = { avion: d.avion, copi: d.copi, fonction: 'CDB', regles: 'IFR', approches: '1', atterrissages: '1', mission: d.mission, heures: 'UTC', envoyeLe: '', remplace: false };
    const p = precedente && precedente.carnet;
    if (p) for (const k of CHAMPS_CARNET) if (p[k] != null) f.carnet[k] = p[k];
    f.carnet.avionChoisi = false; // v1.47 : seulement proposé (l'appli pose le bon numéro : avionPropose)
  }
  return f.carnet;
}

// Étape précédente la plus proche dont le volet a déjà été ouvert (fiches triées par ordre chronologique).
export function etapePrecedente(fiches, i) {
  for (let j = i - 1; j >= 0; j--) if (fiches[j].carnet) return fiches[j];
  return null;
}

// Un champ changé à l'étape i est recopié sur les étapes SUIVANTES déjà ouvertes et pas encore envoyées
// (jamais sur les précédentes). valeurs = { cle: valeur } (seul le champ modifié, plus « approches » quand
// les règles le recalculent). Renvoie les fiches modifiées (à enregistrer).
export function propagerCarnet(fiches, i, valeurs) {
  const out = [];
  for (let j = i + 1; j < fiches.length; j++) {
    const c = fiches[j].carnet;
    if (!c || c.envoyeLe) continue;
    let change = false;
    for (const [k, v] of Object.entries(valeurs)) if (c[k] !== v) { c[k] = v; change = true; }
    if (change) out.push(fiches[j]);
  }
  return out;
}

// v1.47 (F145) : configuration de l'avion (f.config, lue par Weight & Balance : textes définitifs). Ni envoyée, ni imprimée.
export const CONFIGS = ['Pax', 'Pax + Tank', 'Fret', 'Combi', 'Combi + Tank', 'ECA', 'ABE'];
export const configsPour = (avion) => (['73', '74'].includes(normaliserAvion(avion)) ? CONFIGS.filter((c) => c !== 'ECA' && c !== 'Pax + Tank') : CONFIGS);
// v1.47 (F146) : PSC : « ABCDEF » ou « ABC DEF » → « ABC / DEF », 2 trigrammes au plus (la suite est refusée). Le séparateur
// n'apparaît qu'avec un espace (ou « / ») ou la lettre suivante ; effacement : un séparateur resté au bout disparaît.
const groupesPsc = (t) => t.split(/[ /]+/).filter(Boolean).flatMap((g) => g.match(/.{1,3}/g));
const lettresPsc = (texte) => String(texte || '').normalize('NFD').toUpperCase().replace(/\s/g, ' ').replace(/[^A-Z /]/g, '');
export const pscPlein = (texte) => groupesPsc(lettresPsc(texte)).length > 2;
export function formaterPsc(texte, effacement = false) {
  const t = lettresPsc(texte), g = groupesPsc(t);
  const v = g.slice(0, 2).join(' / ');
  return g.length === 1 && !effacement && /[ /]$/.test(t) ? `${v} / ` : v;
}
// « config » ou « psc » changé à la main à l'étape i : recopié sur les étapes SUIVANTES du MÊME JOUR, pas encore envoyées, volet
// ouvert ou non (Weight & Balance les lit sans lui). Jamais par-dessus une valeur changée à la main sur l'étape (configManuel,
// pscManuel = true) ; PSC recopié : pscManuel = 'recopie' (remplaçable par une autre recopie, pas par une FDM). Une
// configuration interdite sur l'avion de l'étape n'est pas posée. Renvoie les fiches modifiées.
export function propagerFiche(fiches, i, cle, valeur) {
  return fiches.slice(i + 1).filter((g) => {
    if (g.date !== fiches[i].date || (g.carnet && g.carnet.envoyeLe) || g[`${cle}Manuel`] === true) return false;
    if (cle === 'config' && !configsPour(avionDe(fiches, g)).includes(valeur)) return false;
    if (g[cle] === valeur && (cle !== 'psc' || g.pscManuel)) return false;
    g[cle] = valeur;
    if (cle === 'psc') g.pscManuel = 'recopie';
    return true;
  });
}

// v1.47 : appareil de l'étape pour Weight & Balance (f.avion) : « M73 » à « M80 ». Jamais l'indicatif MILAN ni la coque F98.
export const AVION_DEFAUT = '75';
export function texteAvion(v) {
  const n = +normaliserAvion(v);
  return n >= 73 && n <= 80 ? `M${n}` : '';
}
// Numéro proposé dans le volet : celui TAPÉ (avionChoisi) sur l'étape précédente la plus proche du même jour, sinon l'en-tête du
// log (f.avionLog), sinon 75. Jamais l'avion de la dernière mission.
export function avionPropose(fiches, f) {
  for (let k = fiches.indexOf(f) - 1; k >= 0 && fiches[k].date === f.date; k--) {
    const c = fiches[k].carnet;
    if (c && c.avionChoisi === true && normaliserAvion(c.avion)) return normaliserAvion(c.avion);
  }
  return normaliserAvion(texteAvion(f.avionLog)) || AVION_DEFAUT;
}
// Numéro AFFICHÉ dans le volet (ou qu'il afficherait) → « M78 ». Numéro tapé hors de M73–M80 (ou pas fini) : log, sinon M75.
export const avionDe = (fiches, f) => texteAvion(f.carnet ? f.carnet.avion : avionPropose(fiches, f)) || texteAvion(f.avionLog) || `M${AVION_DEFAUT}`;
// Numéro proposé remis à jour dans le volet de l'étape : seulement s'il n'a pas été tapé et si le vol n'est pas envoyé. Volet d'avant
// la v1.47 (avionChoisi absent) : le numéro affiché est gardé.
export function rafraichirAvion(fiches, f) {
  const c = f.carnet;
  if (!c || c.envoyeLe || c.avionChoisi === true || (c.avionChoisi === undefined && normaliserAvion(c.avion))) return;
  c.avion = avionPropose(fiches, f);
  c.avionChoisi = false;
}
// Tout ce qui dépend de l'avion de l'étape : numéro proposé, f.avion (s'il existe déjà), configuration absente de cet avion → « Pax ».
// Renvoie true si quelque chose a changé.
export function majAvion(fiches, f) {
  const etat = () => JSON.stringify([f.carnet && f.carnet.avion, f.avion, f.config]);
  const avant = etat();
  rafraichirAvion(fiches, f);
  const a = avionDe(fiches, f);
  if (f.avion !== undefined) f.avion = a;
  if (f.config && !configsPour(a).includes(f.config)) { f.config = 'Pax'; f.configManuel = false; }
  return etat() !== avant;
}

// v1.26 (F100) : frais d'escale de l'étape (panneau Carnet) : c.frais = 'journee' | 'j1' | 'j2' | '' (une seule case),
// c.fraisAuto (J.2 proposé tout seul le lendemain d'un J.1), c.fraisDecoche (case retirée à la main : plus proposée).
// Pas de « Détachement » (période gérée dans le Carnet). Envoyé au Carnet : { type } seulement, si une case est cochée.
export const FRAIS = ['journee', 'j1', 'j2'];
export const LIBELLES_FRAIS = { journee: 'VOL JOURNÉE', j1: 'J.1', j2: 'J.2' };
const jourSuivant = (d) => { // « JJ/MM/AAAA » → lendemain, même format
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d || '');
  if (!m) return '';
  const x = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1] + 1));
  return `${String(x.getUTCDate()).padStart(2, '0')}/${String(x.getUTCMonth() + 1).padStart(2, '0')}/${x.getUTCFullYear()}`;
};
const libre = (g) => !!g.carnet && !g.carnet.envoyeLe; // étape modifiable par recopie (volet créé, pas encore envoyée)
// Case t touchée à l'étape i (fiches triées ; init(g) crée le volet d'une étape qui n'en a pas encore). Renvoie les AUTRES fiches
// modifiées (à enregistrer). Cocher : cette étape + les autres étapes du même jour pas encore envoyées ; J.1 : J.2 proposé aux
// étapes du lendemain sans choix (ni retirées à la main). Retoucher la case cochée : aucune case, sur cette étape seulement ;
// plus de J.1 ce jour-là : les J.2 proposés tout seuls le lendemain sont retirés.
export function choisirFrais(fiches, i, t, init = (g) => g.carnet) {
  const f = fiches[i], c = f.carnet;
  if (!c || !FRAIS.includes(t)) return [];
  const avant = c.frais || '', nouveau = avant === t ? '' : t;
  c.frais = nouveau; c.fraisAuto = false; c.fraisDecoche = nouveau === '';
  const out = new Set();
  const lendemain = jourSuivant(f.date);
  if (nouveau) {
    for (const g of fiches) {
      if (g === f || g.date !== f.date) continue;
      if (!g.carnet && init) init(g);
      if (!libre(g) || (g.carnet.frais === nouveau && !g.carnet.fraisAuto)) continue;
      g.carnet.frais = nouveau; g.carnet.fraisAuto = false; g.carnet.fraisDecoche = false; out.add(g);
    }
  }
  if (nouveau === 'j1') {
    for (const g of fiches) {
      if (!lendemain || g.date !== lendemain) continue;
      if (!g.carnet && init) init(g);
      if (!libre(g) || g.carnet.frais || g.carnet.fraisDecoche) continue;
      g.carnet.frais = 'j2'; g.carnet.fraisAuto = true; out.add(g);
    }
  }
  if (avant === 'j1' && !fiches.some((g) => g.date === f.date && g.carnet && g.carnet.frais === 'j1')) {
    for (const g of fiches) if (g.date === lendemain && libre(g) && g.carnet.frais === 'j2' && g.carnet.fraisAuto) { g.carnet.frais = ''; g.carnet.fraisAuto = false; out.add(g); }
  }
  return [...out];
}
// Étape du lendemain d'un jour en J.1, sans choix (ni retiré à la main), pas encore envoyée : J.2 proposé. true si posé.
export function proposerJ2(fiches, f) {
  const c = f.carnet;
  if (!c || c.envoyeLe || c.frais || c.fraisDecoche) return false;
  if (!fiches.some((g) => g.carnet && g.carnet.frais === 'j1' && jourSuivant(g.date) === f.date)) return false;
  c.frais = 'j2'; c.fraisAuto = true;
  return true;
}

// « M » + numéro : « 073 » → « 73 » (le « M » est fixe).
export const normaliserAvion = (v) => String(v || '').toUpperCase().replace(/^M/, '').replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 4);
export const normaliserCopi = (v) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);

const iso = (d) => d.toISOString().replace(/\.\d{3}Z$/, 'Z');
const hhmm = (v) => (/^\d{4}$/.test(v || '') ? `${v.slice(0, 2)}:${v.slice(2)}` : '');

// Ce qui manque pour envoyer (le bouton reste grisé tant que la liste n'est pas vide).
export function manquesCarnet(f) {
  const c = carnetDeFiche(f);
  const m = [];
  if (!f.blocDep) m.push('heure bloc départ (case jaune gauche)');
  if (!f.blocArr) m.push('heure bloc arrivée (case jaune droite)');
  if (!normaliserAvion(c.avion)) m.push('avion (numéro après le « M »)');
  if (!f.dep) m.push('départ');
  if (!f.arr) m.push('arrivée');
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(f.date || '')) m.push('date du vol');
  const copi = normaliserCopi(c.copi);
  if (copi && copi.length !== 3) m.push('trigramme du copi complet (3 lettres, ou vide)');
  return m;
}

// Identifiant stable : fiche-AAAAMMJJ-DEP-ARR-HHMM (heure ETD prévue ; à défaut, heure bloc départ).
export function idVol(f) {
  const [j, mo, a] = String(f.date || '').split('/');
  return `fiche-${a}${mo}${j}-${f.dep}-${f.arr}-${f.etd || f.blocDep}`;
}

// v1.28 (F103) : heures bloc tapées en heure locale (choix « Heures saisies : LOC » du panneau). La conversion en UTC
// (fuseau de chaque terrain, même règle que le Carnet) est fournie par l'appli : convertir(f) → { date, dep, arr } en UTC,
// ou null si un terrain (ou son fuseau) est inconnu.
let convertirLoc = () => null;
export function definirConversionLoc(fn) { convertirLoc = fn; }
export const heuresLoc = (f) => !!f.carnet && f.carnet.heures === 'LOC';
// Message si les heures LOC ne peuvent pas être converties (rien n'est envoyé) ; '' sinon.
export function problemeLoc(f) {
  if (!heuresLoc(f) || !f.blocDep || !f.blocArr) return '';
  if (convertirLoc(f)) return '';
  return `Heures saisies en LOC, mais le fuseau horaire de ${[f.dep, f.arr].filter(Boolean).join(' ou ') || 'ces terrains'} est inconnu (terrain absent de la table) : impossible de convertir en UTC, rien n’est envoyé. Tape les heures en UTC et choisis « UTC ».`;
}

export function construireVol(f, maintenant = new Date()) {
  const manque = manquesCarnet(f);
  if (manque.length) return { manque };
  const loc = problemeLoc(f);
  if (loc) return { manque: [], erreur: loc };
  const c = carnetDeFiche(f);
  // F103 : heures envoyées TOUJOURS en UTC (LOC converties ; la date suit le départ UTC)
  const u = heuresLoc(f) ? convertirLoc(f) : { date: f.date, dep: f.blocDep, arr: f.blocArr };
  const [j, mo, a] = u.date.split('/');
  const vol = {
    format: 'carnet-vol-npf',
    version: 2,
    id: idVol(f),
    exporteLe: iso(maintenant),
    date: `${a}-${mo}-${j}`,
    blocDepart: hhmm(u.dep),
    blocArrivee: hhmm(u.arr),
    blocArriveeJ1: u.arr < u.dep,
    nomAvion: `M${normaliserAvion(c.avion)}`,
    depart: f.dep,
    arrivee: f.arr,
  };
  const copi = normaliserCopi(c.copi);
  if (copi) vol.copilote = copi;
  vol.atterrissages = Math.max(0, parseInt(c.atterrissages, 10) || 0);
  vol.source = 'fiche-suivi-vol';
  vol.regles = c.regles === 'VFR' ? 'VFR' : 'IFR';
  vol.fonction = c.fonction === 'TRI' ? 'INST' : 'CDB';
  vol.approches = Math.max(0, parseInt(c.approches, 10) || 0);
  vol.mission = String(c.mission || '').trim();
  if (FRAIS.includes(c.frais)) vol.frais = { type: c.frais }; // F100 : seulement si une case est cochée (jamais pays, le, auto…)
  if (heuresLoc(f)) vol.saisie = 'loc'; // v1.29 (F118) : heures tapées en LOC (envoyées en UTC) ; en UTC : pas de champ
  return { vol };
}

// Erreurs du NAS (carnet.php v6, protocole « &v=2 ») : réponse HTTP 200 avec { erreur, code }.
// Le code (401, 403, 405, 429, 500…) prime ; le nom de l'erreur sert de secours.
export function messageErreur(erreur, code, detail) {
  const e = String(erreur || '');
  const c = Number(code) || 0;
  if (c === 401 || e === 'mot-de-passe') return 'Mot de passe NAS refusé (absent ou faux) : retape-le dans ☰ Réglages puis touche Connexion.';
  if (c === 403 || e === 'origine') return 'Le NAS refuse cette appli (origine non autorisée).';
  if (c === 405 || e === 'methode') return 'Le NAS refuse ce type de demande (méthode) : carnet.php est peut-être à mettre à jour.';
  if (c === 429 || e === 'trop-d-essais') return 'Trop d’essais de mot de passe : le NAS attend un peu, réessaie plus tard.';
  if (c === 413 || e === 'trop-gros') return 'Vol trop gros pour le NAS.';
  if (c >= 500 || e === 'stockage') return 'Le NAS ne peut pas enregistrer pour l’instant (stockage), réessaie plus tard. Rien n’est perdu.';
  if (e === 'action') return 'Le NAS ne connaît pas cette action : carnet.php est à mettre à jour.';
  return `Le NAS refuse le vol : ${e || 'erreur inconnue'}${detail ? ` (${String(detail).slice(0, 120)})` : ''}`;
}

async function appeler(url, options) {
  const controle = new AbortController();
  const minuterie = setTimeout(() => controle.abort(), DELAI_MS);
  try {
    const r = await fetch(url, { ...options, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: controle.signal });
    let donnees = null;
    try { donnees = await r.json(); } catch (_) { donnees = null; }
    return { statut: r.status, donnees };
  } catch (_) {
    return { injoignable: true };
  } finally {
    clearTimeout(minuterie);
  }
}

// Envoi : { etat: 'envoye' | 'injoignable' | 'erreur', message, remplace }.
export async function envoyerVol(vol) {
  const { cle } = lireReglages();
  if (!accesAutorise()) return { etat: 'erreur', message: etatAcces() === 'refusee' ? MESSAGE_CLE_REFUSEE : MESSAGE_A_TESTER };
  if (navigator.onLine === false) return { etat: 'injoignable', message: 'Pas de réseau : le NAS ne répond pas, réessaie plus tard. Rien n’est perdu.' };
  const r = await appeler(urlCarnet('vol-depot'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Carnet-Cle': cle },
    body: JSON.stringify(vol),
  });
  if (r.injoignable) return { etat: 'injoignable', message: 'Le NAS ne répond pas, réessaie plus tard. Rien n’est perdu.' };
  const d = r.donnees;
  if (d && d.ok === true) {
    return { etat: 'envoye', remplace: !!d.remplace, message: d.remplace ? 'Vol remplacé dans le Carnet de vol' : 'Vol envoyé au Carnet de vol' };
  }
  if (d && d.erreur) {
    const code = Number(d.code) || r.statut;
    if (code === 401 || d.erreur === 'mot-de-passe') { noterCleRefusee(); return { etat: 'erreur', message: MESSAGE_CLE_REFUSEE, erreur: String(d.erreur), code }; }
    const message = messageErreur(d.erreur, code, d.detail);
    // Stockage ou attente : passager, on peut réessayer.
    if ((code >= 500 && d.erreur !== 'action') || code === 429) return { etat: 'injoignable', message, code };
    return { etat: 'erreur', message, erreur: String(d.erreur), code };
  }
  // Pas de JSON : page d'erreur du serveur web (souvent un appel sans « &v=2 » ou une mauvaise adresse).
  return { etat: 'injoignable', message: `Réponse illisible du NAS (HTTP ${r.statut}) : réessaie plus tard.` };
}

// ---------- Liste des missions ----------
export const lireMissions = () => lireJson(CLE_MISSIONS, { missions: [], majLe: '', lueLe: '', indisponible: false });

// Lit la liste sur le NAS (si réseau et réglages) ; garde la dernière liste pour le hors ligne.
// Renvoie { etat: 'ok' | 'hors-ligne' | 'indisponible' | 'refusee' | 'non-teste' | 'sans-reglages', liste }.
export async function actualiserMissions() {
  const garde = lireMissions();
  if (!reglagesComplets()) return { etat: 'sans-reglages', liste: garde };
  if (!accesAutorise()) return { etat: 'non-teste', liste: garde }; // pas d'appel tant que la connexion n'est pas testée
  if (navigator.onLine === false) return { etat: 'hors-ligne', liste: garde };
  const r = await appeler(urlCarnet('missions-liste'), { method: 'GET', headers: { 'X-Carnet-Cle': lireReglages().cle } });
  if (r.injoignable) return { etat: 'hors-ligne', liste: garde };
  const d = r.donnees;
  if (d && d.ok === true && Array.isArray(d.missions)) {
    const liste = {
      missions: [...new Set(d.missions.map((m) => String(m || '').trim()).filter(Boolean))].slice(0, 2000),
      majLe: String(d.majLe || ''), lueLe: new Date().toISOString(), indisponible: false,
    };
    ecrireJson(CLE_MISSIONS, liste);
    return { etat: 'ok', liste };
  }
  if (d && (Number(d.code) === 401 || d.erreur === 'mot-de-passe')) { // F29 : plus aucun appel jusqu'au prochain Tester
    noterCleRefusee();
    return { etat: 'refusee', liste: garde, message: MESSAGE_CLE_REFUSEE };
  }
  // Ancienne version du NAS (action inconnue) ou refus (clé, origine…) : saisie libre.
  const liste = { ...garde, indisponible: true };
  ecrireJson(CLE_MISSIONS, liste);
  return { etat: 'indisponible', liste, erreur: d && d.erreur, message: d && d.erreur ? messageErreur(d.erreur, d.code, d.detail) : '' };
}

// Filtre de recherche (sans accents ni majuscules).
const plat = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export function filtrerMissions(missions, recherche) {
  const r = plat(recherche).trim();
  if (!r) return missions.slice();
  const mots = r.split(/\s+/);
  return missions.filter((m) => mots.every((w) => plat(m).includes(w)));
}
