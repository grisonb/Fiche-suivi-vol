// Envoi d'un vol au Carnet de vol (copie NAS), comme NPF-Q400 : format « carnet-vol-npf » version 2.
// SEUL envoi réseau de l'application, et uniquement sur appui du bouton « Envoyer au Carnet de vol »
// (plus la lecture de la liste des missions). Adresse du NAS et clé : réglages gardés sur l'iPad seulement.

const CLE_REGLAGES = 'fsv-carnet-reglages';
const CLE_DEFAUTS = 'fsv-carnet-defauts';
const CLE_MISSIONS = 'fsv-carnet-missions';
export const DELAI_MS = 15000;

const lireJson = (k, def) => { try { return JSON.parse(localStorage.getItem(k) || '') || def; } catch (_) { return def; } };
const ecrireJson = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };

// ---------- Réglages (adresse du NAS + clé) ----------
export const lireReglages = () => lireJson(CLE_REGLAGES, { adresse: '', cle: '' });
export function ecrireReglages(adresse, cle) {
  ecrireJson(CLE_REGLAGES, { adresse: normaliserAdresse(adresse), cle: String(cle || '') });
}
export const oublierReglages = () => { try { localStorage.removeItem(CLE_REGLAGES); } catch (_) {} };
export const reglagesComplets = () => { const r = lireReglages(); return !!(r.adresse && r.cle); };
export function normaliserAdresse(a) {
  let v = String(a || '').trim().replace(/\/+$/, '').replace(/\/carnet\.php$/i, '');
  if (v && !/^https?:\/\//i.test(v)) v = 'https://' + v;
  return v;
}
const urlCarnet = (action) => `${lireReglages().adresse}/carnet.php?action=${action}&v=2`;

// ---------- Valeurs gardées pour la fiche suivante ----------
export const lireDefauts = () => lireJson(CLE_DEFAUTS, { avion: '', copi: '', mission: '' });
export function memoriserDefauts(c) {
  const d = lireDefauts();
  ecrireJson(CLE_DEFAUTS, { avion: c.avion || d.avion || '', copi: c.copi ?? d.copi ?? '', mission: c.mission || d.mission || '' });
}

// Champs du volet propres à chaque étape (v1.6).
export const CHAMPS_CARNET = ['avion', 'copi', 'fonction', 'regles', 'approches', 'atterrissages', 'mission'];

// Volet « Carnet de vol » d'une fiche. À la première ouverture, il reprend les valeurs de l'étape précédente
// (ordre chronologique) ; sans étape précédente : avion, copi et mission gardés de la dernière saisie, CDB, IFR, 1, 1.
export function carnetDeFiche(f, precedente = null) {
  if (!f.carnet) {
    const d = lireDefauts();
    f.carnet = { avion: d.avion, copi: d.copi, fonction: 'CDB', regles: 'IFR', approches: '1', atterrissages: '1', mission: d.mission, envoyeLe: '', remplace: false };
    const p = precedente && precedente.carnet;
    if (p) for (const k of CHAMPS_CARNET) if (p[k] != null) f.carnet[k] = p[k];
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

export function construireVol(f, maintenant = new Date()) {
  const manque = manquesCarnet(f);
  if (manque.length) return { manque };
  const c = carnetDeFiche(f);
  const [j, mo, a] = f.date.split('/');
  const vol = {
    format: 'carnet-vol-npf',
    version: 2,
    id: idVol(f),
    exporteLe: iso(maintenant),
    date: `${a}-${mo}-${j}`,
    blocDepart: hhmm(f.blocDep),
    blocArrivee: hhmm(f.blocArr),
    blocArriveeJ1: f.blocArr < f.blocDep,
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
  return { vol };
}

// Erreurs du NAS (carnet.php v6, protocole « &v=2 ») : réponse HTTP 200 avec { erreur, code }.
// Le code (401, 403, 405, 429, 500…) prime ; le nom de l'erreur sert de secours.
export function messageErreur(erreur, code, detail) {
  const e = String(erreur || '');
  const c = Number(code) || 0;
  if (c === 401 || e === 'mot-de-passe') return 'Clé du Carnet refusée par le NAS (absente ou fausse) : corrige-la dans les réglages (⚙).';
  if (c === 403 || e === 'origine') return 'Le NAS refuse cette appli (origine non autorisée) : vérifie l’adresse du NAS.';
  if (c === 405 || e === 'methode') return 'Le NAS refuse ce type de demande (méthode) : carnet.php est peut-être à mettre à jour.';
  if (c === 429 || e === 'trop-d-essais') return 'Trop d’essais de clé : le NAS attend un peu, réessaie plus tard.';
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
    const message = messageErreur(d.erreur, code, d.detail);
    // Stockage ou attente : passager, on peut réessayer.
    if ((code >= 500 && d.erreur !== 'action') || code === 429) return { etat: 'injoignable', message, code };
    return { etat: 'erreur', message, erreur: String(d.erreur), code };
  }
  // Pas de JSON : page d'erreur du serveur web (souvent un appel sans « &v=2 » ou une mauvaise adresse).
  return { etat: 'injoignable', message: `Réponse illisible du NAS (HTTP ${r.statut}) : vérifie l’adresse dans les réglages, ou réessaie plus tard.` };
}

// ---------- Liste des missions ----------
export const lireMissions = () => lireJson(CLE_MISSIONS, { missions: [], majLe: '', lueLe: '', indisponible: false });

// Lit la liste sur le NAS (si réseau et réglages) ; garde la dernière liste pour le hors ligne.
// Renvoie { etat: 'ok' | 'hors-ligne' | 'indisponible' | 'sans-reglages', liste }.
export async function actualiserMissions() {
  const garde = lireMissions();
  if (!reglagesComplets()) return { etat: 'sans-reglages', liste: garde };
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
