// Fiche Suivi Vol — application principale. Tout se passe dans le navigateur.
// Seul envoi réseau : le vol envoyé au Carnet de vol (bouton) et la lecture de la liste des missions.
import { VERSION } from './version.js';
import { ZONE_NOTES } from './fiche.js';
import { rendreProfil } from './profil.js';
import { rendreOvales, texteEcran, zoneEcran, formesEcran } from './ovales.js';
import { installerMaj, placeARetrouver } from './maj.js';
import { couleurValeur } from './couleurs.js';
import { rendreCases, formeCase, cheminArrondi, RAYON } from './cases.js';
import { CASES, CHAMPS, CHAMPS_LOG, CHAMPS_FACULTATIFS, CHAMPS_DEGAGEMENTS, CHAMPS_VALEUR_LOG, carburantChange, valeurAffichee, poserAffiches, poserDefauts, DEFAUTS_FICHE, zoneChamp, definirBlocUtc, ZONES_CALCULEES, ZONE_PAX_BASE, paxBase, champ, textesFiche, formesFiche, calculs, normaliser, valeurPourSaisie, cleTri, ordonnerEtapes, conflitsHoraires, numeroterEtapes, S, lireRoulage, ecrireRoulage, plusRoulage, arriveePrevue, PAGE_H_U, ETENDUE, BORDS_IMPRIMES, definirEtendue, SLOT_CNL, migrerSlot, historiqueSlot } from './fiche.js';
import { analyserLog, lireElementsPdf } from './analyse.js';
import { genererPdf } from './impression.js';
import { POLICES, preparerPolices } from './polices.js';
import * as stock from './stockage.js';
import * as notesUI from './notes-ui.js';
import * as carnet from './carnet.js';
import * as synchro from './synchro.js';
import * as clavier from './clavier.js';
import { memeVol, changementsLog, texteChangement, appliquerLog, defautsMini, valeursDuLog, preparerCarburants } from './reimport.js';
import { ouvrirVisionneuse, installerVisionneuse, fermerVisionneuse, estOuverte as visionneuseOuverte } from './visionneuse.js';
import { typePdf, lireFdm, idFdm, valeursFdm, conflitsFdm, appliquerFdm, equipageLu, completerEquipage, poserEquipages } from './fdm.js';
import { installerRetour } from './retour.js';
import * as wb from './wb.js';
import * as zoomFiche from './zoom-fiche.js';
import * as sombre from './sombre.js';
import * as archives from './archives.js';
import * as archivesNas from './archives-nas.js';
import { chargerTerrains, terrainsPrets, terrain, nuitEtape, texteNuit, heuresUtc } from './nuit.js';
import { heureArrondie } from './fuseaux.js';
import * as drive from './drive.js';
import { lireFlyops, idFlyops, lireFuel, idFuel, fuelsPour, usagesFuel, etapesProches, texteHeure, lirePagesVol, idPageVol, lireWb, idWb } from './documents.js';

const $ = (id) => document.getElementById(id);
const SVG = 'http://www.w3.org/2000/svg';

let fiches = [];
let fdms = []; // v1.10 : fiches de mission (une par journée), gardées dans le même magasin (type « fdm »)
let flyops = []; // v1.10 (F42) : confirmations FLYOPS (type « flyops »), une par Book number
let fuels = []; // v1.10 (F42) : ordres de carburant FUEL (type « fuel »), un par escale + ETA/ETD
let pagesVol = []; // v1.13 (F49, F51) : pages de GENDEC (type « gendec ») et de CREW MANIFEST (type « crew »), une par étape
let wbs = []; // v1.15 (F66) : feuilles W&B (type « wb »), une par étape
let divers = []; // v1.13 (F50) : autres PDF (type « divers »), visibles sur toutes les étapes sauf celles masquées
let index = 0;
let recap = false;
let consultation = null; // v1.18 (F85) : mission archivée ouverte en lecture seule ({ id, nom }) // v1.14 (F57) : page « Récapitulatif » affichée (après la dernière étape)
const fdmDuJour = (date) => fdms.find((x) => x.date === date) || null;
const flyopsDuJour = (date) => flyops.find((x) => (x.dates || []).includes(date)) || null;
// F42 : FUEL du départ et de l'arrivée d'une fiche (le plus proche à moins de 3 h ; un seul en principe).
const fuelDe = (f, cote) => (f ? (fuelsPour(f, cote, fuels)[0] || {}).fuel || null : null);
// F49, F51 : page GENDEC / CREW de la fiche : même date, même départ, même arrivée ; deux fois la même étape ce
// jour-là → dans l'ordre des fiches (rang).
function pageVolDe(type, f) {
  if (!f) return null;
  const memes = fiches.filter((x) => x.date === f.date && x.dep === f.dep && x.arr === f.arr);
  const rang = memes.indexOf(f) + 1;
  return pagesVol.find((x) => x.type === type && x.date === f.date && x.dep === f.dep && x.arr === f.arr && x.rang === rang) || null;
}
// F66 : W&B de la fiche : même date, même départ-arrivée ; plusieurs fiches sur ce trajet ce jour-là → celle dont
// le numéro d'étape du jour = le « Vol » de la feuille. Plusieurs révisions : la plus récente.
function wbDe(f) {
  if (!f) return null;
  const memes = wbs.filter((x) => x.date === f.date && x.dep === f.dep && x.arr === f.arr).sort((a, b) => (b.cree || 0) - (a.cree || 0));
  if (!memes.length) return null;
  const trajet = fiches.filter((x) => x.date === f.date && x.dep === f.dep && x.arr === f.arr);
  if (trajet.length <= 1) return memes[0];
  return memes.find((x) => x.vol && x.vol === String(f.etape || '')) || null;
}
// F50 : DIVERS visibles sur la fiche (toutes, sauf ceux masqués « pour cette étape seulement »).
const diversDe = (f) => (f ? divers.filter((d) => !(d.masques || []).includes(f.id)) : []);
const TYPES_DOCS = ['fdm', 'flyops', 'fuel', 'gendec', 'crew', 'wb', 'divers'];
const estDoc = (x) => TYPES_DOCS.includes(x && x.type);
// Magasin « fiches » : fiches, FDM, FLYOPS et FUEL ; l'appli les tient dans des listes séparées.
function separer(tout) {
  fiches = tout.filter((x) => !estDoc(x));
  fdms = tout.filter((x) => x.type === 'fdm');
  flyops = tout.filter((x) => x.type === 'flyops');
  fuels = tout.filter((x) => x.type === 'fuel');
  pagesVol = tout.filter((x) => x.type === 'gendec' || x.type === 'crew');
  wbs = tout.filter((x) => x.type === 'wb');
  divers = tout.filter((x) => x.type === 'divers').sort((a, b) => (a.cree || 0) - (b.cree || 0));
  for (const f of fiches) { if (!f.notes) f.notes = []; migrerSlot(f); } // v1.41 : anciennes fiches à 2 cases SLOT
}
let pdfPret = null; // { octets, nom }

// ---------- Utilitaires ----------
function nouvelId() {
  return (crypto.randomUUID && crypto.randomUUID()) || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

// v1.35 (F132) : ordre du log (jamais l'heure tapée à la main) : voir ordonnerEtapes.
function trier() {
  const o = ordonnerEtapes(fiches);
  fiches.splice(0, fiches.length, ...o);
}

// ---------- v1.34 (F128) : chevauchement des horaires prévus ----------
// Fiches triées (date puis ETD) : chaque paire d'étapes consécutives d'un même jour est contrôlée.
const conflitsActuels = () => conflitsHoraires(fiches.filter((x) => !x.type));
function ovalesEnConflit(f) {
  const out = new Set();
  for (const c of conflitsActuels()) { if (c.a === f) out.add('eta'); if (c.b === f) out.add('etd'); }
  return out;
}
const hhmm = (v) => `${String(v).slice(0, 2)}h${String(v).slice(2)}`;
const texteConflit = (c) => `Arrivée prévue ${hhmm(c.eta)} après le départ prévu de l’étape ${c.b.etape || '?'} (${hhmm(c.etd)})`;
// Bulle (style F94) quand une saisie crée ou révèle un conflit (avant = conflits déjà là : null = tout dire).
// Plusieurs conflits : un seul message qui les liste.
const cleConflit = (c) => `${c.a.id}>${c.b.id}>${c.eta}>${c.etd}`;
function signalerConflits(avant = null) {
  const tous = conflitsActuels();
  if (!tous.length) return false;
  if (avant && tous.every((c) => avant.has(cleConflit(c)))) return false;
  const textes = tous.map(texteConflit);
  message(textes.length === 1 ? `${textes[0]}.` : `Horaires prévus qui se chevauchent : ${textes.join(' ; ')}.`, 'alerte', 10000);
  return true;
}
const clesConflits = () => new Set(conflitsActuels().map(cleConflit));

// Tri + numéros d'étape automatiques ; les fiches renumérotées sont enregistrées.
// (calculés, donc sans « rajeunir » la fiche : v1.46).
async function trierEtNumeroter() {
  trier();
  for (const f of numeroterEtapes(fiches)) await enregistrerAuto(f);
}

const manquants = (f) => CHAMPS_LOG.filter((k) => !f[k] && !CHAMPS_FACULTATIFS.includes(k)); // v1.27 : 2e ligne de dégagement facultative
// F35 : ce que « Supprimer la saisie » efface (PAX → total et POB vides ; F92 : chiffre imprimé du PAX remis à 2 ; cases jaunes et vertes → Δ disparaît).
const SAISIE_EFFACABLE = ['pax', 'paxBase', 'fret', 'slot1', 'blocDep', 'blocArr', 'fuelDep', 'fuelArr'];
const etiquette = (f) => `${f.dep || '????'} – ${f.arr || '????'}`;
const ficheCourante = () => fiches[index] || null;
// Volet Carnet de vol d'une fiche (à la première ouverture : valeurs de l'étape précédente).
function carnetDe(f) {
  const connue = fiches.includes(f);
  if (f.carnet) { if (connue && !consultation) carnet.rafraichirAvion(fiches, f); return f.carnet; }
  const p = carnet.etapePrecedente(fiches, fiches.indexOf(f));
  const c = carnet.carnetDeFiche(f, p);
  // v1.47 (F145, F146) : configuration et PSC repris aussi de l'étape précédente du même jour ; le PSC de la FDM de l'étape est gardé
  const jour = p && p.date === f.date;
  if (jour && p.config && f.configManuel !== true) f.config = p.config;
  if (jour && p.psc && !f.psc && (p.pscManuel || !f.equipage)) { f.psc = p.psc; f.pscManuel = p.pscManuel ? 'recopie' : false; }
  if (connue) carnet.majAvion(fiches, f); // numéro d'avion proposé, configuration possible sur cet avion
  return c;
}
// F85 : PDF d'origine : ceux de l'archive quand une mission archivée est ouverte.
const lirePdf = (cle) => (consultation ? stock.lirePdfArchive(cle) : stock.lireLog(cle));
const lireOctets = async (chemin) => new Uint8Array(await (await fetch(chemin)).arrayBuffer());

// ---------- v1.21 (F94) : messages dans une bulle flottante, par-dessus la fiche ----------
// Plus aucun message dans la barre grise : TOUS les messages (import, réimport, synchro, Carnet…) s'affichent dans une
// bulle centrée sur la case du n° d'étape (en haut de la fiche) ; si cette case n'est pas visible (fiche défilée ou
// zoomée, Récapitulatif) : en haut au centre de la partie visible, sous la barre. Fond foncé, texte blanc gras, pastille
// verte (fait), orange (à voir) ou rouge (erreur) ; ~5 s (plus si le texte est long ou si c'est une erreur) ; un toucher
// la ferme ; les touchers à côté passent (elle ne couvre rien d'autre). Les messages F88 (toast) ne changent pas.
// Le texte est aussi gardé dans l'élément #message (masqué, jamais affiché) pour les anciens tests.
let minuterieMessage = null;
const CASE_ETAPE = { cx: 402.6, cy: 70.85, x0: 372.6, x1: 432.6, y0: 43.5, y1: 98.2 }; // unités 827 (fiche.js)
function bulleMessage() {
  let b = $('bulle-message');
  if (!b) {
    b = document.createElement('div');
    b.id = 'bulle-message'; b.className = 'bulle-message'; b.hidden = true;
    b.setAttribute('role', 'status'); b.setAttribute('aria-live', 'polite');
    b.addEventListener('click', (e) => { e.stopPropagation(); fermerBulle(); });
    document.body.appendChild(b);
  }
  return b;
}
function fermerBulle() { clearTimeout(minuterieMessage); const b = $('bulle-message'); if (b) b.hidden = true; }
function placerBulle() {
  const b = $('bulle-message');
  if (!b || b.hidden) return;
  const sc = $('scene').getBoundingClientRect();
  const fi = $('fiche');
  const r = !recap && fi && !$('page').hidden ? fi.getBoundingClientRect() : null;
  const bw = b.offsetWidth, bh = b.offsetHeight;
  const vw = document.documentElement.clientWidth;
  let cx, top, place = 'haut';
  if (r && r.width > 0) {
    const k = r.width / (827 + 2 * ETENDUE.e); // F96 : page élargie
    const g = r.left + ETENDUE.e * k; // bord gauche du modèle
    const x0 = g + CASE_ETAPE.x0 * k, x1 = g + CASE_ETAPE.x1 * k;
    const y0 = r.top + CASE_ETAPE.y0 * k, y1 = r.top + CASE_ETAPE.y1 * k;
    // case visible en entier dans la zone de la fiche (sous la barre)
    if (x0 >= sc.left && x1 <= sc.right && y0 >= sc.top && y1 <= sc.bottom) {
      cx = g + CASE_ETAPE.cx * k;
      top = r.top + CASE_ETAPE.cy * k - bh / 2;
      place = 'case';
    }
  }
  if (cx === undefined) { cx = sc.left + sc.width / 2; top = sc.top + 8; }
  top = Math.max(sc.top + 4, top);
  const left = Math.max(8, Math.min(vw - bw - 8, cx - bw / 2));
  b.style.left = `${Math.round(left)}px`;
  b.style.top = `${Math.round(top)}px`;
  b.dataset.place = place;
}
function message(texte, genre = 'info', duree = 0) {
  const m = $('message');
  m.textContent = texte;
  m.hidden = true; // F94 : jamais dans la barre grise
  if (!texte) return; // (rien à effacer : la bulle se ferme seule ou au toucher)
  const b = bulleMessage();
  clearTimeout(minuterieMessage);
  b.textContent = texte;
  delete b.dataset.fiche;
  b.className = `bulle-message ${genre === 'erreur' ? 'erreur' : genre === 'alerte' ? 'alerte' : 'ok'}`;
  b.hidden = false;
  placerBulle();
  // ~5 s ; un texte long ou une erreur restent plus longtemps (jusqu'à 15 s) ; un toucher ferme avant.
  const lecture = Math.min(15000, Math.max(duree || 0, genre === 'erreur' || genre === 'alerte' ? 8000 : 5000, 2500 + texte.length * 45));
  minuterieMessage = setTimeout(fermerBulle, lecture);
}

// Champs manquants de la fiche affichée : dits UNE fois par fiche (et par liste de champs) tant que l'appli est ouverte ;
// les cases orange restent. Un autre message déjà affiché (import…) n'est pas recouvert ; la bulle se ferme quand on
// quitte la fiche.
const manquantsDits = new Set();
function afficherMessageFiche() {
  const f = ficheCourante();
  const b0 = $('bulle-message');
  if (b0 && !b0.hidden && b0.dataset.fiche && (!f || recap || b0.dataset.fiche !== f.id)) fermerBulle();
  if (!f || recap) return;
  const m = manquants(f);
  const parties = [];
  if (m.length) parties.push(`Champs non trouvés dans le log, à taper (cases orange) : ${m.map((k) => champ(k).libelle).join(', ')}.`);
  if (calculs(f).consoReelleInvalide) parties.push('Carburant réel : l’arrivée est plus grande que le départ (case orange).');
  if (!parties.length) return;
  const cle = `${f.id}|${parties.join(' ')}`;
  if (manquantsDits.has(cle)) return;
  manquantsDits.add(cle);
  const b = $('bulle-message');
  if (b && !b.hidden) return;
  message(parties.join(' '), 'alerte');
  $('bulle-message').dataset.fiche = f.id;
}

// Toute modification d'une fiche passe ici : date de modification + file d'attente de la synchro (synchro.js).
async function enregistrer(f) {
  if (!f || consultation) return; // F85 : mission archivée ouverte en lecture seule : rien n'est écrit
  if (!estDoc(f)) poserAffiches(f); // v1.45 : carburants affichés (Weight & Balance), à chaque enregistrement
  poserAvion(f);
  synchro.noterModif(f);
  await stock.enregistrerFiche(f);
}

// v1.47 : appareil de l'étape (Weight & Balance), tenu à jour à chaque enregistrement ; ancienne fiche sans ce champ : posé
// seulement après une synchro (completerAffiches). Fiche hors de la mission affichée (reprise d'archive) : gardé tel quel.
function poserAvion(f) {
  if (!estDoc(f) && fiches.includes(f)) carnet.majAvion(fiches, f);
}

// v1.46 : ajout fait par l'appli toute seule (équipage, carburants affichés, valeurs du log, numéros) : jamais plus fort
// qu'un effacement ou une vraie modification (synchro.noterAuto) ; rien n'est écrit si la fiche vient d'être effacée.
async function enregistrerAuto(f) {
  if (!f || consultation) return;
  if (!estDoc(f)) poserAffiches(f);
  poserAvion(f);
  if (synchro.noterAuto(f)) await stock.enregistrerFiche(f);
}

// v1.46 : effacement fait ici il y a plus de 24 h, jamais arrivé au NAS : on demande avant de l'envoyer.
async function demanderAncien({ n, le, journee }) {
  while (!$('dlg-confirmer').hidden || !$('dlg-choix').hidden) await new Promise((r) => setTimeout(r, 300));
  const d = new Date(le), x = (v) => String(v).padStart(2, '0');
  const quand = `le ${x(d.getDate())}/${x(d.getMonth() + 1)} à ${x(d.getHours())}h${x(d.getMinutes())}`;
  return confirmer(journee ? 'Effacer partout la mission effacée ici ?' : `Effacer partout ${n} fiche${n > 1 ? 's' : ''} effacée${n > 1 ? 's' : ''} ici ?`,
    `${journee ? '« Nouvelle journée »' : 'Effacement'} ${quand}, jamais arrivé${journee ? 'e' : ''} au NAS. « Oui » : effacé aussi sur les autres appareils, sauf ce qui a été modifié depuis. « Non » : les fiches reviennent sur cet appareil.`, 'Oui', 'Non');
}

// ---------- v1.14 (F60) : effacements venus d'un autre appareil ----------
// Question posée par la synchro avant d'effacer plus d'une fiche ; attend qu'aucune autre question ne soit ouverte.
// v1.65 (F182) : quelle mission, supprimée quand, et ce que fait chaque bouton. liste : [{ maj : date de la suppression, local : fiche d'ici }].
async function demanderEffacement(liste) {
  while (!$('dlg-confirmer').hidden || !$('dlg-choix').hidden) await new Promise((r) => setTimeout(r, 300));
  const partent = new Set(liste.map((x) => x.local.id));
  const restent = (await stock.toutesLesFiches().catch(() => [])).filter((f) => !estDoc(f) && !partent.has(f.id));
  const t = texteEffacement(liste.filter((x) => !estDoc(x.local)), restent);
  return confirmer(t.titre, t.texte, 'Supprimer aussi ici', t.garder, { lignes: t.lignes, question: t.question, petit: 'Une copie de ce qui est supprimé est gardée 7 jours (☰ Réglages).' });
}
const numeroFdm = (f) => String(f.fdm || '').trim().replace(/^0+(?=\d)/, ''); // « 0259/2030 » → « 259/2030 »
const jourCourt = (d) => (/^\d{2}\/\d{2}\/\d{4}$/.test(d || '') ? d.slice(0, 5) : '');
const parDate = (d) => String(d || '').split('/').reverse().join('');
function cetAppareil() {
  const u = navigator.userAgent || '';
  if (/iPad/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1)) return 'cet iPad';
  if (/iPhone/.test(u) || (/Android/.test(u) && /Mobile/.test(u))) return 'ce téléphone';
  return /Windows|Macintosh|X11|CrOS/.test(u) ? 'ce PC' : 'cet appareil';
}
// Heure de Paris de la suppression : celle de l'appareil qui a supprimé. '' si elle n'est pas sûre : horloges décalées (la synchro a alors
// pris la date d'une fiche + 1 ms, voir noterSuppression et noterJournee), ou date à venir.
function quandSupprimee(l, tous) {
  const t = Math.max(...l.map((x) => x.maj || 0));
  if (!t || t > Date.now() + 120000 || tous.some((x) => x.local.maj + 1 === t)) return '';
  const p = Object.fromEntries(new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(t).map((x) => [x.type, x.value]));
  return ` le ${p.day}/${p.month} à ${p.hour}h${p.minute}`;
}
function texteEffacement(liste, restent) {
  const groupes = new Map(); // une mission = une FDM ; sans FDM : chaque étape à part
  for (const x of liste) { const k = numeroFdm(x.local) || `sans ${x.local.id}`; groupes.set(k, [...(groupes.get(k) || []), x]); }
  const meme = (a, b) => numeroFdm(a) === numeroFdm(b) && a.date === b.date && a.dep === b.dep && a.arr === b.arr;
  const l = [...groupes.values()].map((g) => {
    const f = g.map((x) => x.local).sort((a, b) => parDate(a.date).localeCompare(parDate(b.date))), fdm = numeroFdm(f[0]).replace(/\/\d{4}$/, ''), jour = jourCourt(f[0].date);
    const nom = fdm ? `FDM ${fdm}${jour && ` du ${jour}`}` : `Étape${jour && ` du ${jour}`} ${f[0].dep || '????'}-${f[0].arr || '????'}`;
    // Recréée : la même étape (FDM, date, trajet) est encore ici sous une autre fiche. Sinon, étapes de la mission qui restent (suppression partielle).
    const double = f.some((a) => restent.some((b) => meme(a, b))), autres = fdm && !double ? restent.filter((b) => numeroFdm(b) === numeroFdm(f[0])).length : 0;
    return { cle: parDate(f[0].date), fdm: !!fdm, nom, double, le: quandSupprimee(g, liste), texte: fdm ? `Mission ${nom} (${f.length} étape${f.length > 1 ? 's' : ''}${autres ? ` sur ${f.length + autres}` : ''})` : nom };
  }).sort((a, b) => a.cle.localeCompare(b.cle));
  const doubles = l.filter((x) => x.double);
  if (l.length === 1) {
    return { titre: `${l[0].texte} supprimée sur un autre appareil${l[0].le}.`, lignes: [], question: `La supprimer aussi sur ${cetAppareil()} ?`, garder: doubles.length ? 'La garder (doublon)' : 'La garder',
      texte: doubles.length ? 'Si tu la gardes, elle revient sur tous tes appareils et tu l’auras en double, car elle a déjà été recréée.' : 'Si tu la gardes, elle revient sur tous tes appareils.' };
  }
  const n = l.filter((x) => x.fdm).length, e = l.length - n, compte = [n && `${n} mission${n > 1 ? 's' : ''}`, e && `${e} étape${e > 1 ? 's' : ''}`].filter(Boolean).join(' et ');
  const ensemble = l.every((x) => x.le === l[0].le); // même moment : dit une fois ; sinon sur chaque ligne
  return { titre: `${compte} supprimées sur un autre appareil${ensemble ? l[0].le : ''} :`, lignes: l.map((x) => x.texte + (ensemble ? '' : x.le && `, supprimée${x.le}`)), question: `Les supprimer aussi sur ${cetAppareil()} ?`, garder: doubles.length ? 'Les garder (doublon)' : 'Les garder',
    texte: !doubles.length ? 'Si tu les gardes, elles reviennent sur tous tes appareils.' : doubles.length === l.length ? 'Si tu les gardes, elles reviennent sur tous tes appareils et tu les auras en double, car elles ont déjà été recréées.'
      : `Si tu les gardes, elles reviennent sur tous tes appareils. Déjà recréée${doubles.length > 1 ? 's' : ''}, donc en double : ${doubles.map((x) => x.nom).join(', ')}.` };
}
const texteSauvegarde = (x) => {
  const f = x.fiche || {};
  const quand = new Date(x.effaceLe);
  const le = `effacée le ${String(quand.getDate()).padStart(2, '0')}/${String(quand.getMonth() + 1).padStart(2, '0')} à ${String(quand.getHours()).padStart(2, '0')}h${String(quand.getMinutes()).padStart(2, '0')}`;
  const quoi = f.type ? `${f.type.toUpperCase()} ${f.nom || f.date || ''}`.trim() : `${etiquette(f)}${f.date ? ` du ${f.date}` : ''}${f.etd ? ` (ETD ${f.etd.slice(0, 2)}:${f.etd.slice(2)})` : ''}`;
  return [quoi, le];
};
async function rendreRecuperer() {
  let liste = [];
  try { liste = (await stock.sauvegardes()).sort((a, b) => (a.fiche.type ? 1 : 0) - (b.fiche.type ? 1 : 0) || cleTri(a.fiche).localeCompare(cleTri(b.fiche))); } catch (_) { liste = []; }
  const ul = $('recuperer-liste');
  ul.replaceChildren();
  for (const x of liste) {
    const [quoi, le] = texteSauvegarde(x);
    const li = document.createElement('li');
    const t = document.createElement('div');
    t.className = 'recuperer-texte';
    t.innerHTML = '<span class="recuperer-titre"></span><span class="recuperer-date"></span>';
    t.firstChild.textContent = quoi; t.lastChild.textContent = le;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'bouton principal recuperer-bouton'; b.textContent = 'Récupérer';
    b.addEventListener('click', () => recuperer(x.id));
    li.append(t, b);
    ul.appendChild(li);
  }
  $('recuperer-vide').hidden = liste.length > 0;
}
async function ouvrirRecuperer() {
  await rendreRecuperer();
  $('dlg-recuperer').hidden = false;
}
// La copie revient comme une modification de cet appareil : elle repart vers le NAS et les autres appareils.
async function recuperer(id) {
  const x = await stock.lireSauvegarde(id).catch(() => null);
  if (!x) return;
  const f = { ...x.fiche };
  await enregistrer(f);
  await stock.retirerSauvegarde(id);
  separer(await stock.toutesLesFiches());
  await trierEtNumeroter();
  notesUI.changementDeFiche();
  if (!f.type) index = Math.max(0, fiches.findIndex((y) => y.id === f.id));
  afficher();
  await rendreRecuperer();
  message(`Récupérée : ${texteSauvegarde(x)[0]}.`, 'info', 5000);
}

// Changements venus d'un autre appareil (synchro) : fiches relues, la fiche affichée reste la même.
let rechargementEnAttente = null;
async function apresDistant(bilan) {
  // Pendant l'écriture d'une note, on attend la fin (l'éditeur tient la note en mémoire).
  if (notesUI.enEdition() || consultation) { rechargementEnAttente = bilan; return; }
  rechargementEnAttente = null;
  const idCourante = ficheCourante() && ficheCourante().id;
  let nouvelles;
  try { nouvelles = await stock.toutesLesFiches(); } catch (_) { return; }
  separer(nouvelles);
  trier();
  const i = fiches.findIndex((f) => f.id === idCourante);
  index = i >= 0 ? i : Math.min(index, Math.max(0, fiches.length - 1));
  for (const f of numeroterEtapes(fiches)) await enregistrerAuto(f);
  // F90 : une version reçue d'un autre appareil vide l'historique Annuler de cette fiche (jamais défaire son travail)
  for (const x of bilan.remplacees) if (!x.discret) notesUI.oublierHistorique(x.id);
  notesUI.changementDeFiche();
  afficher();
  const visible = bilan.remplacees.find((x) => x.fiche && !x.discret && !estDoc(x.fiche) && (x.id === idCourante || x.conflit));
  if (visible) message(`Fiche ${etiquette(visible.fiche)} remplacée par une version plus récente venue d’un autre appareil.`, 'info', 6000);
  else if (bilan.supprimees) message(`${bilan.supprimees} fiche(s) supprimée(s) sur un autre appareil.`, 'info', 5000);
}
setInterval(() => { if (rechargementEnAttente && !notesUI.enEdition() && !consultation) apresDistant(rechargementEnAttente); }, 1000);

// Voyant discret de la synchro dans la barre (rien tant que la clé du NAS n'est pas réglée).
function voyantSynchro(etat, texte) {
  const v = $('voyant-synchro');
  v.hidden = !etat;
  v.className = `voyant-synchro ${etat}`;
  v.dataset.etat = etat;
  v.title = texte;
  v.setAttribute('aria-label', texte);
}

// ---------- Affichage de la fiche ----------
function el(nom, attrs, parent) {
  const e = document.createElementNS(SVG, nom);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

function construireZones() {
  const g = $('calque-zones');
  for (const c of CHAMPS) {
    const [x, y, l, h] = zoneEcran(c.cle); // v1.56 (F165) : FL et distance à leur place de l'écran
    const r = el('rect', { x, y, width: l, height: h, rx: 10, class: 'zone', 'data-cle': c.cle }, g);
    r.addEventListener('pointerdown', () => eclairer(r));
    r.addEventListener('click', () => ouvrirCase(c.cle)); // souris (au doigt : installerToucher)
  }
  // F92 : « PAX : 2 + » (à gauche du « + ») : choix 0, 1 ou 2
  const [x, y, l, h] = ZONE_PAX_BASE;
  const r = el('rect', { x, y, width: l, height: h, rx: 10, class: 'zone', 'data-cle': 'paxBase' }, g);
  r.addEventListener('pointerdown', () => eclairer(r));
  r.addEventListener('click', () => ouvrirCase('paxBase'));
}
function ouvrirCase(cle) {
  if (notesUI.enEdition() || notesUI.clicAbsorbe()) return;
  if (cle === 'paxBase') ouvrirPaxBase(); else ouvrirSaisie(cle);
}

// ---------- v1.59 (F177) : double toucher sur une heure bloc réelle = heure actuelle ----------
// Le 1er toucher ouvre la fenêtre tout de suite, comme avant. Un 2e toucher au même endroit dans les 350 ms (il tombe alors sur
// la fenêtre ou sur la page) la referme et remplit l'heure. Écouté sur la page entière, sans rien retarder.
const DOUBLE_MS = 350, DOUBLE_PX = 30;
function installerDoubleToucher() {
  let premier = null, second = null; // { cle, x, y, quand }
  const proche = (p, x, y) => Math.hypot(x - p.x, y - p.y) <= DOUBLE_PX;
  // après l'action du 1er toucher : seulement si sa fenêtre s'est ouverte (pas en archive, ni avec une note ouverte)
  const noter = (cle, x, y, quand) => { premier = ['blocDep', 'blocArr'].includes(cle) && saisieCle === cle && !$('dlg-saisie').hidden ? { cle, x, y, quand } : null; };
  const caseDe = (e) => { const r = e.target.closest && e.target.closest('#calque-zones .zone'); return r ? r.dataset.cle : ''; };
  const valable = () => second && !$('dlg-saisie').hidden && saisieCle === second.cle;
  document.addEventListener('touchstart', (e) => {
    const p = e.touches[0];
    second = premier && e.touches.length === 1 && e.timeStamp - premier.quand <= DOUBLE_MS && proche(premier, p.clientX, p.clientY) ? premier : null;
    premier = null;
  }, { capture: true, passive: true });
  document.addEventListener('touchend', (e) => {
    const p = e.changedTouches[0];
    if (valable() && !e.touches.length && proche(second, p.clientX, p.clientY)) {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation(); // ne rouvre pas la case
      poserHeureActuelle(second.cle);
    }
    second = null;
  }, { capture: true, passive: false });
  document.addEventListener('touchend', (e) => { const p = e.changedTouches[0]; noter(caseDe(e), p.clientX, p.clientY, e.timeStamp); }); // après installerToucher
  // souris
  document.addEventListener('click', (e) => {
    if (!premier || !e.detail || e.timeStamp - premier.quand > DOUBLE_MS || !proche(premier, e.clientX, e.clientY)) { premier = null; return; }
    second = premier; premier = null;
    if (valable()) { e.preventDefault(); e.stopPropagation(); poserHeureActuelle(second.cle); }
    second = null;
  }, true);
  document.addEventListener('click', (e) => { if (e.detail) noter(caseDe(e), e.clientX, e.clientY, e.timeStamp); });
}
// Heure UTC, ou heure locale du terrain (départ ou arrivée) si l'étape est réglée en LOC (F103). Comme une saisie à la main.
function poserHeureActuelle(cle) {
  const f = ficheCourante();
  if (!f || consultation) return;
  let tz = 'UTC';
  if (heuresEnLoc(f)) {
    const code = cle === 'blocDep' ? f.dep : f.arr, t = terrain(code);
    if (!t || !t.tz) { $('saisie-erreur').textContent = `Heure locale de ${code || 'ce terrain'} inconnue : tape l’heure.`; $('saisie-erreur').hidden = false; return; }
    tz = t.tz;
  }
  const avant = f[cle] || '', v = heureArrondie(Date.now(), tz);
  fermerSaisie();
  if (v === avant) return;
  poserValeur(cle, v);
  notesUI.noterHeure(cle, avant, v);
}

// ---------- v1.49 : case ouverte AU LEVER du doigt ----------
// Avant : sur « click », que Safari fabrique lui-même après le lever du doigt, quand il a fini ses propres vérifications
// (double-tap…). Maintenant : sur « touchend », tout de suite ; le « click » qui suivrait est annulé. Pas au contact : à ce
// moment on ne sait pas encore si le doigt va glisser, et Safari n'ouvre pas le clavier.
// Pas d'ouverture si le doigt a bougé (balayage, défilement), si un 2e doigt s'est posé (zoom), ou si le toucher vise une
// note (elle est au-dessus des cases). Appui de plus de 0,75 s : laissé à Safari, comme avant.
const TOUCHER_MAX_MS = 750;
const TOUCHER_BOUGE_PX = 10; // comme zoom-fiche.js
function installerToucher() {
  const s = $('scene');
  let t = null; // { cle, x, y, quand }
  s.addEventListener('touchstart', (e) => {
    t = null;
    const r = e.touches.length === 1 && e.target.closest && e.target.closest('#calque-zones .zone');
    if (r) t = { cle: r.dataset.cle, x: e.touches[0].clientX, y: e.touches[0].clientY, quand: e.timeStamp };
  }, { passive: true });
  s.addEventListener('touchmove', (e) => { if (t && (e.touches.length > 1 || Math.hypot(e.touches[0].clientX - t.x, e.touches[0].clientY - t.y) > TOUCHER_BOUGE_PX)) t = null; }, { passive: true });
  s.addEventListener('touchcancel', () => { t = null; });
  s.addEventListener('touchend', (e) => {
    const c = t;
    t = null;
    if (!c || e.touches.length || e.timeStamp - c.quand > TOUCHER_MAX_MS || zoomFiche.pinceRecente()) return;
    const p = e.changedTouches[0];
    if (Math.hypot(p.clientX - c.x, p.clientY - c.y) > TOUCHER_BOUGE_PX) return;
    if (e.cancelable) e.preventDefault(); // pas de « click » ensuite : il tomberait sur la fenêtre qui vient de s'ouvrir
    ouvrirCase(c.cle);
  }, { passive: false });
}

// ---------- v1.48 (P4) : retour au toucher (écran seulement, jamais imprimé) ----------
// Case touchée : éclairée en bleu dès le contact, 0,3 s ; éteinte si le doigt glisse (défilement, balayage).
let minuterieEclat = 0;
function eteindre() { clearTimeout(minuterieEclat); $('calque-eclat').replaceChildren(); }
function eclairer(r) {
  eteindre();
  if (notesUI.enEdition()) return;
  const g = $('calque-eclat');
  const d = formeCase(r.dataset.cle); // v1.50 (F151) : case arrondie
  const place = d ? { d } : Object.fromEntries(['x', 'y', 'width', 'height', 'rx'].map((a) => [a, r.getAttribute(a)]));
  for (const c of ['halo', 'contour']) el(d ? 'path' : 'rect', { ...place, class: `eclat ${c}` }, g);
  minuterieEclat = setTimeout(eteindre, 300);
}
function installerEclat() {
  let x = 0, y = 0;
  $('scene').addEventListener('pointerdown', (e) => { x = e.clientX; y = e.clientY; }, true);
  $('scene').addEventListener('pointermove', (e) => { if ($('calque-eclat').firstChild && Math.hypot(e.clientX - x, e.clientY - y) > 10) eteindre(); });
}
// Cases à taper AVANT le vol, encore vides : liseré bleu pointillé discret (dans la case ; ovales du mini décollage).
const AVANT_VOL = ['etape', 'pax', 'fret', 'miniKg', 'miniCode'];
function rendreLiseres(f, g, oranges) {
  if (consultation) return;
  for (const cle of AVANT_VOL) {
    if (String(f[cle] ?? '').trim() !== '' || oranges.includes(cle)) continue;
    const [x, y, l, h] = champ(cle).zone, a = { class: 'a-taper', 'data-cle': cle };
    if (cle.startsWith('mini')) el('ellipse', { cx: x + l / 2, cy: y + h / 2, rx: l / 2 - 4, ry: h / 2 - 4, ...a }, g);
    else if (cle === 'pax') el('rect', { x: x + 1, y, width: 50, height: 33, rx: 5, ...a }, g); // entre le « + » et le « = », au-dessus du trait
    else el('path', { d: cheminArrondi(CASES[cle].cadre.map((v, i) => v + (i < 2 ? 4 : -4)), RAYON - 3.5), ...a }, g); // suit l'arrondi de la case (F151)
  }
}

// ---------- v1.21 (F92) : chiffre imprimé de « PAX : 2 + » (2, 1 ou 0) ----------
function ouvrirPaxBase() {
  if (consultation) { message('Mission archivée : lecture seule (touche « Reprendre » pour la modifier).', 'info', 3500); return; }
  const f = ficheCourante();
  if (!f) return;
  const v = String(paxBase(f));
  for (const b of document.querySelectorAll('#pax-base-choix button')) b.classList.toggle('actif', b.dataset.v === v);
  $('dlg-pax-base').hidden = false;
}
// Choisi sur une étape : recopié sur les étapes suivantes (jamais sur les précédentes), comme les infos Carnet (F21).
async function choisirPaxBase(v) {
  $('dlg-pax-base').hidden = true;
  const f = ficheCourante();
  if (!f || consultation) return;
  const val = v === '2' ? '' : v; // 2 = valeur par défaut (rien de gardé)
  const changees = [];
  const i = fiches.indexOf(f);
  for (const g of [f, ...fiches.slice(i + 1)]) if ((g.paxBase || '') !== val) { g.paxBase = val; changees.push(g); }
  afficher();
  for (const g of changees) await enregistrer(g);
}
function installerPaxBase() {
  for (const b of document.querySelectorAll('#pax-base-choix button')) b.addEventListener('click', () => choisirPaxBase(b.dataset.v));
  $('pax-base-fermer').addEventListener('click', () => { $('dlg-pax-base').hidden = true; });
  $('dlg-pax-base').addEventListener('click', (e) => { if (e.target === $('dlg-pax-base')) $('dlg-pax-base').hidden = true; });
}

const ec = (c) => sombre.ecran(c); // F84 : couleur à l'écran (identique en clair)
let vueAffichee = null; // F74 : fiche affichée (son changement remet le zoom à 100 %)
function afficher() {
  const n = fiches.length;
  if (index >= n) index = Math.max(0, n - 1);
  if (!n) recap = false;
  const f = ficheCourante();
  $('vide').hidden = n > 0;
  $('page').hidden = n === 0 || recap;
  $('recap').hidden = !recap;
  document.body.classList.toggle('en-recap', recap);
  $('indication').textContent = recap ? 'Récapitulatif' : n ? `${index + 1} / ${n}` : 'Aucune fiche'; // v1.52 (F156) : sans « Étape »
  $('btn-prec').disabled = !recap && index <= 0;
  $('btn-suiv').disabled = recap || !n; // F57 : « › » après la dernière étape = Récapitulatif
  rendreBoutonsBas();
  // F74 : autre étape (ou Récapitulatif) affichée : retour à 100 %.
  const vue = recap ? 'recap' : f ? f.id : '';
  if (vue !== vueAffichee) { vueAffichee = vue; zoomFiche.remettre(); }
  ajusterPage(); // F96 : étendue de la zone des notes selon l'écran et les notes de la fiche affichée
  if (recap) { rendreRecap(); griserDocuments(); afficherMessageFiche(); return; }
  $('btn-supprimer').disabled = !n;
  // LOG : grisé si la fiche n'a pas de PDF gardé (importée avant la v1.5) ; touchable quand même (message).
  $('btn-log').disabled = !n;
  $('btn-log').classList.toggle('grise', !!f && !f.log);
  $('btn-log').setAttribute('aria-disabled', String(!f || !f.log));
  $('btn-pdf').disabled = !n;
  $('btn-carnet').disabled = !n;
  // FDM : grisé s'il n'y a pas de fiche de mission pour la date de la fiche affichée.
  $('btn-fdm').disabled = !f || !fdmDuJour(f.date);
  // F42 : FLYOPS grisé si aucune confirmation ne couvre la date ; FUEL grisé seulement s'il n'y a ni départ ni arrivée.
  $('btn-flyops').disabled = !f || !flyopsDuJour(f.date);
  $('btn-fuel').disabled = !f || (!fuelDe(f, 'depart') && !fuelDe(f, 'arrivee'));
  // v1.13 : CREW, GENDEC et DIVERS grisés s'il n'y a rien pour l'étape affichée.
  $('btn-crew').disabled = !pageVolDe('crew', f);
  $('btn-gendec').disabled = !pageVolDe('gendec', f);
  $('btn-wb').disabled = !wbDe(f);
  $('btn-centrage').disabled = !f;
  $('btn-divers').disabled = !diversDe(f).length;

  const gt = $('calque-textes');
  const gm = $('calque-manquants');
  gt.replaceChildren();
  gm.replaceChildren();
  majMarqueCarnet();
  notesUI.rendreNotes();
  if (!f) return;
  // Formes dessinées par l'appli (ovale du délestage redessiné, triangle Δ) : mêmes tracés que dans le PDF.
  const gf = $('calque-formes');
  gf.replaceChildren();
  for (const o of formesEcran(formesFiche(f), f, sombre.estSombre())) {
    if (o.type === 'decalage') {
      // F33 : zone du modèle effacée, puis le même morceau de l'image de fond posé dy plus haut (découpé).
      // v1.27 (F104) : « copie » : rien d'effacé (le morceau reste aussi à sa place)
      if (!o.copie) el('rect', { x: o.x, y: o.y, width: o.l, height: o.h, fill: ec(o.fond || '#ffffff') }, gf);
      const v = el('svg', { x: o.x, y: o.y + o.dy, width: o.l, height: o.h, viewBox: `${o.x} ${o.y} ${o.l} ${o.h}`, overflow: 'hidden', class: 'decalage' }, gf);
      el('image', { href: sombre.fondFiche(), x: 0, y: 0, width: 827, height: 630 }, v);
    } else if (o.type === 'rect') el('rect', { x: o.x, y: o.y, width: o.l, height: o.h, fill: ec(o.remplissage) }, gf);
    else if (o.type === 'teinte' && sombre.estSombre()) {
      // F84 : en sombre, la teinte du jour est posée en « écran » (traits clairs gardés)
      el('rect', { x: o.x, y: o.y, width: o.l, height: o.h, fill: sombre.teinteSombre(o.multiplier), class: 'teinte-jour', style: 'mix-blend-mode: screen' }, gf);
    } else if (o.type === 'teinte') {
      el('rect', { x: o.x, y: o.y, width: o.l, height: o.h, fill: o.multiplier, class: 'teinte-jour', style: 'mix-blend-mode: multiply' }, gf);
      if (o.eclaircir) el('rect', { x: o.x, y: o.y, width: o.l, height: o.h, fill: o.eclaircir, class: 'teinte-jour', style: 'mix-blend-mode: color-dodge' }, gf);
    }
    else if (o.type === 'ellipse') el('ellipse', { cx: o.cx, cy: o.cy, rx: o.rx, ry: o.ry, fill: 'none', stroke: ec(o.trait), 'stroke-width': (o.epaisseur / S).toFixed(3), 'data-cle': o.cle || '' }, gf);
    else if (o.type === 'chemin') el('path', { d: o.d, fill: o.ecran || ec(o.remplissage), 'fill-rule': 'nonzero', 'data-cle': o.cle || '' }, gf);
  }
  rendreOvales($('calque-ovales'), f, ec, sombre.estSombre()); // v1.56 (F163 à F165) : écran seulement
  rendreCases($('calque-cases'), f, el, ec); // v1.50 (F151) : écran seulement
  rendreProfil($('calque-profil'), ec); // v1.51 (F152) : écran seulement
  zoomFiche.apresDessin(); // F74 : fond net (fiche zoomée) remis dans les morceaux recopiés du modèle
  for (const brut of textesFiche(f)) {
    const t = texteEcran(brut, f); // v1.56 (F165)
    const couleur = couleurValeur(t, sombre.estSombre(), ec); // v1.51 (F153) : écran seulement
    if (t.chemin) { el('path', { d: t.chemin, fill: couleur, class: 'texte', 'data-cle': t.cle, 'aria-label': t.t }, gt); continue; } // v1.58 (F168 bis) : POB
    const attrs = {
      x: t.x.toFixed(3), y: t.y, 'font-size': (t.taille / S).toFixed(3), class: 'texte', 'data-cle': t.cle,
      'font-family': POLICES[t.police].css, 'font-weight': POLICES[t.police].poids, fill: couleur,
    };
    if (t.dx) attrs.dx = t.dx; // v1.57 (F167)
    if (t.contour) Object.assign(attrs, { stroke: couleur, 'stroke-width': (t.contour / S).toFixed(3), 'stroke-linejoin': 'miter' });
    // F75 : écriture amincie : liseré couleur du fond posé sur le contour (dessiné après le remplissage)
    if (t.aminci) Object.assign(attrs, { stroke: ec(t.fond), 'stroke-width': (t.aminci / S).toFixed(3), 'stroke-linejoin': 'round', 'paint-order': 'normal' });
    const e = el('text', attrs, gt);
    e.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
    e.textContent = t.t;
  }
  // v1.28 (F105) : zones de tap des dégagements sur une ou deux lignes
  for (const k of CHAMPS_DEGAGEMENTS) {
    const r = document.querySelector(`#calque-zones [data-cle="${k}"]`), [x, y, l, h] = zoneChamp(k, f);
    if (r) { r.setAttribute('x', x); r.setAttribute('y', y); r.setAttribute('width', l); r.setAttribute('height', h); }
  }
  const orange = manquants(f).map((k) => [k, zoneEcran(k, f)]).map(([k, [x, y, l, h]]) => [k, k === 'fl' || k === 'nm' ? [x, y + 2, l, h - 2] : [x, y, l, h]]); // v1.66 (F184) : sans toucher l'avion de croisière
  if (calculs(f).consoReelleInvalide) orange.push(['consoReelle', ZONES_CALCULEES.consoReelle]);
  for (const [k, [x, y, l, h]] of orange) el('rect', { x, y, width: l, height: h, rx: 10, class: 'manquant', 'data-cle': k }, gm);
  rendreLiseres(f, gm, orange.map(([k]) => k)); // v1.48 (P4)
  // v1.34 (F128) : horaires prévus qui se chevauchent : ovale ETA de l'étape N et ovale ETD de l'étape N+1 cerclés
  // d'orange (écran seulement : ce calque n'est jamais imprimé), tant que le conflit existe.
  for (const k of ovalesEnConflit(f)) {
    const [x, y, l, h] = champ(k).zone;
    el('ellipse', { cx: x + l / 2, cy: y + h / 2, rx: l / 2 + 4, ry: h / 2 + 4, class: 'chevauchement', 'data-cle': k }, gm);
  }
  afficherMessageFiche();
}

// F26 (v1.8) : toute l'appli sous la barre d'état (heure, batterie) et sa bande floue d'iPadOS 26.
// Marge du haut = zone de la barre d'état (env(safe-area-inset-top), mesurée par une sonde), rien de plus.
// Ailleurs (PC, navigateur, Android sans encoche) : aucune marge ajoutée.
// v1.53 (F157) : cette marge est DANS la barre, opaque et collée en haut (comme Weight & Balance) : sans barre pleine tout en
// haut, iPadOS 26 pose sa bande floue sur ce qui touche la barre d'état.
// v1.52 (F154) : même règle que Weight & Balance (max(6 px, zone annoncée)) : la barre est juste sous la barre d'état. Le
// plancher de 24 px et les 4 px ajoutés laissaient un vide quand iPadOS place déjà l'appli sous sa barre d'état (il annonce 0).
const MARGE_MIN = 6;
function majMargeHaut() {
  let s = document.querySelector('.sonde-encoche');
  if (!s) { s = document.createElement('div'); s.className = 'sonde-encoche'; s.setAttribute('aria-hidden', 'true'); document.body.appendChild(s); }
  const encoche = s.getBoundingClientRect().height;
  const ecranAccueilApple = navigator.standalone === true;
  const marge = Math.round(ecranAccueilApple ? Math.max(encoche, MARGE_MIN) : encoche);
  document.documentElement.style.setProperty('--marge-haut', `${marge}px`);
  document.documentElement.dataset.margeHaut = String(marge);
  // Avec une barre d'état, la barre grise et le haut de la fiche se resserrent (la marge du haut fait déjà l'espace) :
  // la fiche garde la taille de la v1.7.
  document.documentElement.classList.toggle('avec-barre-etat', marge > 0);
}

// La fiche entière, jusqu'au trait noir du bas (y = 630 sur 827, trait de 1 unité), remplit la hauteur disponible :
// le trait arrive au ras du bas de l'écran (iPad paysage) ; les notes, dessous, se voient en faisant défiler.
const HAUT_FICHE = 631.5;
function ajusterPage() {
  // F64 : pendant l'écriture d'une note, les barres cachées agrandissent la zone : la fiche garde sa taille.
  if (document.body.classList.contains('ecriture-note')) return;
  const sc = $('scene');
  const cs = getComputedStyle(sc);
  const h = sc.clientHeight - parseFloat(cs.paddingTop);
  const w = sc.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const entiere = Math.floor(Math.max(240, Math.min(w, (h * 827) / HAUT_FICHE, 1400)));
  // v1.21 (F95) : « Pleine largeur » (par défaut) : la fiche prend toute la largeur, avec une bande fine d'environ 12 px
  // de chaque côté (8 px de marge de la zone + 4) ; le bas de la fiche puis les notes se voient en faisant défiler.
  // Téléphone, iPad portrait : la fiche entière tient déjà en largeur → rien ne change.
  // v1.22 (F96) : « Fiche entière » redevient le réglage par défaut.
  const pleine = affichageFiche() === 'largeur' && entiere < w - 8;
  const l = pleine ? Math.floor(Math.max(entiere, Math.min(w - 8, 2400))) : entiere; // largeur du MODÈLE (px)
  document.body.classList.toggle('fiche-pleine-largeur', pleine);
  // v1.22 (F96) : zone des NOTES en pleine largeur : la page s'étend de e unités de chaque côté du modèle (bande fine
  // de ~12 px au bord de l'écran) ; le modèle garde sa taille et sa place (bandes sur ses côtés, comme avant).
  // Écran étroit (téléphone, iPad portrait) : pas d'élargissement… sauf si des notes de la fiche affichée dépassent la
  // largeur du modèle (écrites sur un écran plus large) : la page s'élargit juste assez pour toutes les montrer et est
  // réduite pour tenir dans l'écran (zoom aux doigts possible) ; aucune note n'est jamais hors d'atteinte.
  const k0 = l / 827;
  const eEcran = Math.max(0, ((w - 8) / k0 - 827) / 2);
  const tel = estTelephone();
  document.body.classList.toggle('telephone', tel); // v1.30 (F120) : réglages propres au téléphone (Récapitulatif)
  // v1.31 (F122) : TÉLÉPHONE : la page n'est plus élargie par les notes (le modèle reste bord à bord, plus de glissement
  // sur le côté) ; c'est la zone des notes, plus large, qui est réduite pour tenir dans l'écran (definirEtendue).
  const eNotes = etendueNotes(tel);
  const e = tel ? eEcran : Math.max(eEcran, eNotes);
  const pxMax = Math.max(l, w - 8);
  const pxVoulu = (l * (827 + 2 * e)) / 827;
  // v1.27 (F101) : TÉLÉPHONE : la page n'est jamais réduite : le modèle garde sa largeur (celle de l'écran) à toutes les
  // étapes. iPad, ordinateur : inchangé (page réduite pour tout montrer).
  const px = Math.floor(tel ? pxVoulu : Math.min(pxMax, pxVoulu));
  // pas réduite : étendue recalculée sur la largeur entière en px (le modèle garde exactement sa largeur l)
  const eFinal = px >= pxVoulu - 1 ? Math.max(0, (px / k0 - 827) / 2) : e;
  const eAvant = ETENDUE.e, zAvant = ZONE_NOTES.droite;
  definirEtendue(eFinal, tel ? Math.max(eFinal, eNotes) : eFinal);
  const zChange = Math.abs(ZONE_NOTES.droite - zAvant) > 0.01;
  notesUI.majHauteurPage();
  // F74 : largeur à 100 % ; la fiche zoomée (zoom-fiche.js) en garde le multiple.
  zoomFiche.definirBase(px);
  if (Math.abs(ETENDUE.e - eAvant) > 0.01 || zChange) { notesUI.apresRedimension(); placerBulle(); } // F122 : zone réduite autrement
}
// v1.31 (F122) : le recadrage « 1 seconde » de la v1.30 (F121) est retiré : sur le téléphone la page ne dépasse plus
// jamais de l'écran à 100 % (plus de défilement sur le côté), il n'y a plus rien à recadrer.
// v1.27 (F101) : téléphone = petit côté de l'écran de moins de 600 px CSS (iPad, ordinateur : au moins 744 px).
function estTelephone() {
  const s = window.screen || {};
  const c = Math.min(s.width || 1e4, s.height || 1e4);
  return c < 600;
}
// F96 : place que demandent les notes de la fiche affichée hors de la largeur imprimable (unités) ; ne diminue pas
// tant qu'on reste sur la même fiche (la page ne change pas d'échelle sous le doigt).
let etendueFiche = { id: null, e: 0 };
// v1.31 (F122) : téléphone : aussi le bord droit de la zone de l'appareil où la note a été écrite (n.droite = 817 + e de
// l'iPad) : la zone réduite reprend TOUTE la largeur de la zone des notes de l'iPad.
function etendueNotes(tel = false) {
  const f = !recap ? ficheCourante() : null;
  if (!f) { etendueFiche = { id: null, e: 0 }; return 0; }
  const e = Math.max(0, ...(f.notes || []).map((n) => Math.max(BORDS_IMPRIMES.gauche - n.x, n.x + n.l - BORDS_IMPRIMES.droite, tel && +n.droite > BORDS_IMPRIMES.droite ? +n.droite - BORDS_IMPRIMES.droite : 0)));
  if (etendueFiche.id !== f.id) etendueFiche = { id: f.id, e: 0 };
  etendueFiche.e = Math.max(etendueFiche.e, Math.ceil(e));
  return etendueFiche.e;
}
// F95 : « Affichage de la fiche » (Réglages) : 'entiere' (fiche entière en hauteur, par défaut depuis la v1.22) ou
// 'largeur' (pleine largeur). Gardé sur cet appareil. v1.22 (F96) : un appareil réglé sur « Pleine largeur » par la
// v1.21 repasse UNE fois à « Fiche entière » ; ensuite, le réglage choisi est respecté.
const CLE_AFFICHAGE = 'fsv-affichage-fiche';
const CLE_AFFICHAGE_V122 = 'fsv-affichage-v122';
function migrerAffichage() {
  try {
    if (localStorage.getItem(CLE_AFFICHAGE_V122)) return;
    if (localStorage.getItem(CLE_AFFICHAGE) === 'largeur') localStorage.setItem(CLE_AFFICHAGE, 'entiere');
    localStorage.setItem(CLE_AFFICHAGE_V122, '1');
  } catch (_) { /* rien */ }
}
function affichageFiche() { try { return localStorage.getItem(CLE_AFFICHAGE) === 'largeur' ? 'largeur' : 'entiere'; } catch (_) { return 'entiere'; } }
function choisirAffichageFiche(v) {
  try { localStorage.setItem(CLE_AFFICHAGE, v === 'entiere' ? 'entiere' : 'largeur'); } catch (_) { /* rien */ }
  zoomFiche.remettre();
  ajusterPage();
  $('scene').scrollTop = 0;
}

// Clavier ouvert / fermé (visualViewport) : fenêtres et barre des notes dans la partie visible.
function majVue() {
  clavier.majVariables();
  notesUI.surVue();
}

// Menu (☰) : Importer des logs, PDF à imprimer, Nouvelle journée, Réglages. Se ferme après un choix ou à côté.
function ouvrirMenu(ouvert) {
  $('menu').hidden = !ouvert;
  if (ouvert) wb.versionHorsLigne().then((v) => { $('etat-centrage').textContent = wb.texteHorsLigne(v); $('etat-centrage').classList.toggle('pret', !!v); });
  $('btn-menu').setAttribute('aria-expanded', ouvert ? 'true' : 'false');
}
function installerMenu() {
  // F94 : bulle des messages gardée sur la case du n° d'étape (défilement, zoom, rotation)
  $('scene').addEventListener('scroll', placerBulle, { passive: true });
  window.addEventListener('resize', () => requestAnimationFrame(placerBulle));
  $('btn-menu').addEventListener('click', () => ouvrirMenu($('menu').hidden));
  document.addEventListener('pointerdown', (e) => {
    if (!$('menu').hidden && !$('menu-conteneur').contains(e.target)) ouvrirMenu(false);
  }, true);
  // Après un choix : fermeture juste après l'action (le libellé « Importer » doit d'abord ouvrir le choix de fichiers).
  $('menu').addEventListener('click', (e) => { if (e.target.closest('.menu-choix')) setTimeout(() => ouvrirMenu(false), 0); });
}

function aller(delta) {
  if (recap) { if (delta < 0) allerA(fiches.length - 1); return; }
  if (delta > 0 && index === fiches.length - 1 && fiches.length) { ouvrirRecap(); return; }
  const i = index + delta;
  if (i < 0 || i >= fiches.length) return;
  glisser(delta, () => allerA(i));
}

// ---------- v1.48 (P6) : la fiche glisse d'une étape à l'autre (flèches, balayage) ----------
// L'ancienne fiche est copiée une fois, puis les deux pages sont seulement déplacées (transform : rien n'est redessiné
// pendant le mouvement). Rien si « Réduire les animations » est activé ou si la fiche est zoomée ; un toucher ou un
// autre changement d'étape termine le mouvement tout de suite.
const DUREE_GLISSE = 250;
let glisse = null; // { copie, anims, minuterie }
function finirGlisse() {
  if (!glisse) return;
  const g = glisse;
  glisse = null;
  clearTimeout(g.minuterie);
  for (const a of g.anims) a.cancel();
  g.copie.remove();
}
function glisser(sens, changer) {
  finirGlisse();
  const p = $('page'), sc = $('scene');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !p.animate || p.hidden || zoomFiche.zoom() > 1.001) { changer(); return; }
  notesUI.changementDeFiche(); // note en cours d'écriture : fermée avant la copie
  const r = p.getBoundingClientRect(), s = sc.getBoundingClientRect();
  const copie = p.cloneNode(true);
  copie.removeAttribute('id');
  copie.setAttribute('aria-hidden', 'true');
  copie.classList.add('page-sortante');
  for (const x of copie.querySelectorAll('[id]')) x.removeAttribute('id');
  for (const x of copie.querySelectorAll('defs')) x.remove(); // les coins arrondis restent ceux de la vraie fiche
  Object.assign(copie.style, { left: `${r.left - s.left}px`, top: `${r.top - s.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  changer();
  sc.append(copie);
  const d = sens > 0 ? s.width : -s.width, o = { duration: DUREE_GLISSE, easing: 'cubic-bezier(.25,.6,.3,1)', fill: 'both' };
  const anims = [
    p.animate([{ transform: `translateX(${d}px)` }, { transform: 'translateX(0)' }], o),
    copie.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-d}px)` }], o),
  ];
  const g = glisse = { copie, anims, minuterie: 0 };
  const fin = () => { if (glisse === g) finirGlisse(); };
  // Les deux pages sont d'abord dessinées à leur place de départ ; le mouvement ne commence qu'ensuite (sinon le temps
  // du dessin serait pris sur le mouvement : saccade).
  for (const a of anims) a.pause();
  requestAnimationFrame(() => requestAnimationFrame(() => { if (glisse === g) for (const a of anims) a.play(); }));
  anims[0].onfinish = fin;
  g.minuterie = setTimeout(fin, 6 * DUREE_GLISSE); // secours (appli mise en arrière-plan)
}

// v1.18 (F79) : étape en cours = la première (ordre date / heure) dont l'heure d'arrivée bloc RÉELLE n'est pas tapée
// (l'estimation ne compte pas) ; toutes complètes : Récapitulatif.
// v1.18 (F84) : thème clair / sombre (celui de l'appareil) appliqué partout : interface (CSS, classe « sombre »),
// fiche (fond du modèle converti, couleurs des textes et des formes), notes ; le PDF imprimé ne change jamais.
async function appliquerTheme() {
  const s = sombre.estSombre();
  document.body.classList.toggle('sombre', s);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', s ? '#14161c' : '#e9ecf3');
  if (s) { try { await sombre.preparerFondSombre(); } catch (_) { /* image indisponible : fond clair */ } }
  if (sombre.estSombre() !== s) return; // changé pendant la préparation : l'autre appel s'en charge
  $('fiche').querySelector(':scope > image').setAttribute('href', sombre.fondFiche());
  $('fond-page').setAttribute('fill', ec('#ffffff'));
  $('fond-notes').setAttribute('fill', ec('#ffffff'));
  $('masque-trait').setAttribute('fill', ec('#ffffff')); // F97
  $('trait-bas').setAttribute('fill', ec('#000000'));
  notesUI.apresTheme();
  zoomFiche.rafraichirNet();
  afficher();
}

// ---------- v1.18 (F85) : missions archivées ----------
const CLE_REPRISE = 'fsv-archive-reprise'; // archive d'où vient la mission en cours (« Reprendre »)
const lireReprise = () => { try { return localStorage.getItem(CLE_REPRISE) || ''; } catch (_) { return ''; } };
const oublierReprise = () => { try { localStorage.removeItem(CLE_REPRISE); } catch (_) {} };

// Archive la mission en cours (tout le magasin « fiches » + PDF). Renvoie l'archive, ou null si impossible.
async function archiverMission() {
  await notesUI.fermerEditeur();
  let enregs;
  try { enregs = await stock.toutesLesFiches(); } catch (_) { enregs = null; }
  if (!enregs || !enregs.length) { toast('Aucune mission en cours à archiver.', 'info', 3500); return null; }
  const etapes = enregs.filter((x) => !estDoc(x));
  const ordre = new Map(fiches.map((f, i) => [f.id, i]));
  const parOrdre = ordonnerEtapes(etapes); // v1.35 (F132)
  etapes.sort((a, b) => (ordre.get(a.id) ?? 1e9) - (ordre.get(b.id) ?? 1e9) || parOrdre.indexOf(a) - parOrdre.indexOf(b));
  let a;
  try {
    a = await archives.archiver(enregs, etapes, lireReprise());
  } catch (e) {
    toast(`Archivage impossible : ${e && e.message ? e.message : e}. La mission en cours n’a pas été touchée.`, 'erreur', 12000);
    return null;
  }
  // F88 : l'archive ENREGISTRÉE est relue et vérifiée avant d'annoncer quoi que ce soit
  const v = await archives.verifier(a.id, enregs.length);
  if (!v.ok || a.manquants.length) {
    const raisons = [...v.manque, ...(a.manquants.length && !v.manque.some((x) => /PDF/.test(x)) ? [`${a.manquants.length} PDF pas encore sur cet appareil`] : [])];
    toast(`Archive INCOMPLÈTE : ${raisons.join(', ')}. La mission en cours n’a pas été touchée.`, 'erreur', 12000);
    return null;
  }
  try { localStorage.setItem(CLE_REPRISE, a.id); } catch (_) {}
  toast(`Mission archivée sur cet appareil : ${v.fiches} fiche${v.fiches > 1 ? 's' : ''}, ${v.documents} document${v.documents > 1 ? 's' : ''}, ${archives.texteMo(v.taille)}`, 'ok', 6000);
  setTimeout(() => archivesNas.synchroniser(true), 6500); // envoi au NAS (message à l'arrivée, après celui-ci)
  return a;
}

// v1.19 (F88) : message clair au milieu de l'écran, qui reste quelques secondes et se ferme au toucher.
let minuterieToast = 0;
function toast(texte, genre = 'info', duree = 6000) {
  let t = $('toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'toast'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite');
    t.addEventListener('click', () => { t.hidden = true; });
    document.body.appendChild(t);
  }
  clearTimeout(minuterieToast);
  t.textContent = texte;
  t.className = `toast ${genre}`;
  t.hidden = false;
  minuterieToast = setTimeout(() => { t.hidden = true; }, duree);
}

const TEXTE_ETATS_ARCHIVE = { appareil: 'sur cet appareil', nas: 'sur le NAS', attente: 'envoi en attente' };
async function majListeArchives() {
  const liste = await archivesNas.listeComplete();
  const ul = $('archives-liste');
  ul.replaceChildren();
  for (const a of liste) {
    const li = document.createElement('li');
    li.dataset.id = a.id;
    const ouvrir = document.createElement('button');
    ouvrir.type = 'button'; ouvrir.className = 'archive-ouvrir'; ouvrir.dataset.id = a.id;
    const t = document.createElement('span'); t.className = 'archive-nom'; t.textContent = a.nom;
    const d = document.createElement('span'); d.className = 'archive-info';
    d.textContent = `${a.etapes || 0} étape(s) · ${archives.texteTaille(a.taille || 0)} · archivée le ${a.creeLe ? dateCourte(new Date(a.creeLe).toISOString()) : '?'}${a.appareil && !a.local ? ` (${a.appareil})` : ''}`;
    // F88 : état de chaque mission
    const etats = document.createElement('span'); etats.className = 'archive-etats';
    for (const [cle, vrai] of [['appareil', a.local], ['nas', a.surNas], ['attente', a.enAttente]]) {
      if (!vrai) continue;
      const e = document.createElement('span'); e.className = `archive-etat ${cle}`; e.textContent = TEXTE_ETATS_ARCHIVE[cle];
      etats.appendChild(e);
    }
    ouvrir.append(t, d, etats);
    ouvrir.addEventListener('click', () => (a.local ? ouvrirArchive(a.id) : telechargerPuisOuvrir(a, li)));
    const exp = document.createElement('button');
    exp.type = 'button'; exp.className = 'bouton archive-exporter'; exp.textContent = 'Exporter';
    exp.disabled = !a.local;
    exp.addEventListener('click', () => exporterArchive(a.id));
    const sup = document.createElement('button');
    sup.type = 'button'; sup.className = 'archive-supprimer'; sup.setAttribute('aria-label', 'Supprimer'); sup.textContent = '✕';
    sup.addEventListener('click', async () => {
      if (!await confirmer('Supprimer partout ?', `« ${a.nom} » sera effacée sur cet appareil ET sur le NAS (tous tes appareils).`, 'Supprimer partout')) return;
      const r = await archivesNas.supprimerPartout(a.id);
      if (lireReprise() === a.id) oublierReprise();
      toast(r.nas === 'plus-tard' ? 'Mission supprimée sur cet appareil ; sur le NAS dès son retour.' : 'Mission supprimée.', 'info', 4000);
      majListeArchives();
    });
    li.append(ouvrir, exp, sup);
    ul.appendChild(li);
  }
  $('archives-vide').hidden = !!liste.length;
  const e = archivesNas.etat();
  $('archives-nas-etat').textContent = archivesNas.TEXTES_ETAT[e] || '';
  $('archives-nas-etat').dataset.etat = e;
  // Place utilisée / disponible sur l'appareil (estimation du navigateur)
  let esp = '';
  try {
    const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null;
    const total = liste.filter((a) => a.local).reduce((n, a) => n + (a.taille || 0), 0);
    esp = `Archives sur cet appareil : ${archives.texteTaille(total)}`;
    if (est && est.quota) esp += ` · appli : ${archives.texteTaille(est.usage || 0)} utilisés, environ ${archives.texteTaille(Math.max(0, est.quota - (est.usage || 0)))} disponibles`;
  } catch (_) { /* inconnu */ }
  $('archives-espace').textContent = esp;
}

// Archive seulement sur le NAS : téléchargée (barre de progression), puis ouverte comme les autres.
let telechargementEnCours = false;
async function telechargerPuisOuvrir(a, li) {
  if (telechargementEnCours) return;
  telechargementEnCours = true;
  const barre = document.createElement('div'); barre.className = 'archive-progression';
  const rempli = document.createElement('div'); barre.appendChild(rempli);
  const texte = document.createElement('span'); texte.className = 'archive-progression-texte'; texte.textContent = 'Téléchargement… 0 %';
  li.after(barre, texte);
  try {
    const arch = await archivesNas.telecharger(a.meta, (p) => { rempli.style.width = `${Math.round(p * 100)}%`; texte.textContent = `Téléchargement… ${Math.round(p * 100)} %`; });
    barre.remove(); texte.remove();
    await ouvrirArchive(arch.id);
  } catch (e) {
    barre.remove(); texte.remove();
    toast(`Téléchargement impossible : ${e && e.message ? e.message : e}`, 'erreur', 8000);
    majListeArchives();
  } finally {
    telechargementEnCours = false;
  }
}

// F88 : « Fichier exporté » quand le partage / téléchargement est fait ; « Export annulé » si la feuille est fermée.
async function exporterArchive(id) {
  let fichier, nomFichier;
  try {
    const r = await archives.fichierExport(id);
    nomFichier = r.nomFichier;
    fichier = new File([r.texte], nomFichier, { type: 'application/json' });
  } catch (e) {
    toast(`Export impossible : ${e && e.message ? e.message : e}`, 'erreur', 8000);
    return 'erreur';
  }
  if (navigator.share && navigator.canShare && navigator.canShare({ files: [fichier] })) {
    try {
      await navigator.share({ files: [fichier] });
      toast('Fichier exporté.', 'ok', 4000);
      return 'ok';
    } catch (e) {
      if (e && e.name === 'AbortError') { toast('Export annulé.', 'info', 4000); return 'annule'; }
      // partage refusé : téléchargement à la place
    }
  }
  try {
    const url = URL.createObjectURL(fichier);
    const a = document.createElement('a');
    a.href = url; a.download = nomFichier;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    toast('Fichier exporté (téléchargé).', 'ok', 4000);
    return 'ok';
  } catch (e) {
    toast(`Export impossible : ${e && e.message ? e.message : e}`, 'erreur', 8000);
    return 'erreur';
  }
}

async function importerMission(texte, dire = true) {
  try {
    const r = await archives.importer(texte);
    r.texte = r.etat === 'deja' ? `Mission déjà dans les missions archivées : ${r.archive.nom}.`
      : `Mission ${r.etat === 'remplacee' ? 'mise à jour' : 'ajoutée'} dans ☰ « Missions archivées » : ${r.archive.nom}.`;
    if (dire) message(r.etat === 'deja' ? `Mission déjà dans les missions archivées : ${r.archive.nom}`
      : `Mission ${r.etat === 'remplacee' ? 'mise à jour' : 'ajoutée'} dans ☰ « Missions archivées » : ${r.archive.nom}`, 'info', 6000);
    if (!$('dlg-archives').hidden) majListeArchives();
    if (r.etat !== 'deja') archivesNas.synchroniser(); // F87 : part aussi sur le NAS
    return r;
  } catch (e) {
    if (dire) message(`Import de la mission impossible : ${e && e.message ? e.message : e}`, 'erreur', 8000);
    return { erreur: `Import de la mission impossible : ${e && e.message ? e.message : e}` };
  }
}

// Ouvre une archive comme dans l'appli, en lecture seule : les listes de l'appli sont remplacées EN MÉMOIRE
// seulement (rien n'est écrit ; la synchro continue sur les vraies fiches, son rechargement attend la fermeture).
async function ouvrirArchive(id) {
  const a = await stock.lireArchive(id).catch(() => null);
  if (!a) { message('Archive introuvable.', 'erreur', 4000); return; }
  await notesUI.fermerEditeur();
  notesUI.changementDeFiche();
  consultation = { id: a.id, nom: a.nom };
  separer(JSON.parse(JSON.stringify(a.enregs)));
  trier();
  numeroterEtapes(fiches); // numéros recalculés en mémoire (rien n'est enregistré)
  allerEtapeEnCours();
  $('dlg-archives').hidden = true;
  document.body.classList.add('consultation');
  $('consultation-nom').textContent = a.nom;
  $('bandeau-consultation').hidden = false;
  afficher();
  $('scene').scrollTop = 0;
}

async function quitterConsultation() {
  if (!consultation) return;
  notesUI.changementDeFiche();
  const vraies = await stock.toutesLesFiches().catch(() => null); // lues AVANT de quitter : l'archive ne peut pas être enregistrée (v1.46)
  consultation = null;
  document.body.classList.remove('consultation');
  $('bandeau-consultation').hidden = true;
  if (vraies) separer(vraies);
  await trierEtNumeroter();
  allerEtapeEnCours();
  rechargementEnAttente = null;
  afficher();
  $('scene').scrollTop = 0;
}

// « Reprendre » : la mission archivée redevient la mission en cours (celle en cours, s'il y en a une, est
// d'abord archivée sur demande). Même effet qu'une Nouvelle journée suivie d'un import : la synchro (v1.14)
// efface l'ancienne mission partout et envoie celle-ci.
async function reprendreArchive() {
  if (!consultation) return;
  const id = consultation.id;
  const a = await stock.lireArchive(id).catch(() => null);
  if (!a) return;
  const actives = await stock.toutesLesFiches().catch(() => []);
  if (actives.length) {
    const v = await choisir('Une mission est en cours', `Elle sera remplacée par « ${a.nom} ».`, {
      boutons: [
        { v: 'archiver', libelle: 'L’archiver d’abord', classe: 'principal' },
        { v: 'remplacer', libelle: 'Remplacer sans archiver', classe: 'danger' },
        { v: 'non', libelle: 'Annuler' },
      ],
    });
    if (v === 'non' || !v) return;
    if (v === 'remplacer' && !await confirmer('Remplacer la mission en cours ?', `Ses ${actives.filter((x) => !estDoc(x)).length} fiche(s) seront effacées sans être archivées.`, 'Remplacer')) return;
    if (v === 'archiver') {
      consultation = null; // archiver lit les vraies fiches (ordre : magasin)
      const ok = await archiverMission();
      consultation = { id: a.id, nom: a.nom };
      if (!ok) return;
    }
  }
  synchro.noterJournee(actives); // avant d'effacer (v1.46)
  await stock.toutEffacer();
  // PDF de l'archive remis dans les PDF de l'appli (APRÈS l'effacement, qui retire les PDF inutilisés ;
  // envoyés au NAS par la synchro comme après un import)
  for (const cle of a.pdfs || []) {
    const p = await stock.lirePdfArchive(cle).catch(() => null);
    if (p) await stock.enregistrerLog(cle, new Uint8Array(p.octets), p.nom || '');
  }
  await new Promise((r) => setTimeout(r, 5)); // dates de modification après celle de la Nouvelle journée
  consultation = null;
  for (const x of JSON.parse(JSON.stringify(a.enregs))) { if (x.id === drive.ID_NAS) continue; delete x.maj; await enregistrer(x); }
  try { localStorage.setItem(CLE_REPRISE, id); } catch (_) {}
  document.body.classList.remove('consultation');
  $('bandeau-consultation').hidden = true;
  notesUI.changementDeFiche();
  separer(await stock.toutesLesFiches());
  await trierEtNumeroter();
  await stock.nettoyerLogs().catch(() => {});
  allerEtapeEnCours();
  rechargementEnAttente = null;
  afficher();
  $('scene').scrollTop = 0;
  message(`Mission reprise : ${a.nom}`, 'info', 5000);
  if (carnet.etatAcces() !== 'ok') relireEquipages(false).catch(() => {}); // v1.43 (sinon : après la synchro)
}

function installerArchives() {
  $('btn-archiver').addEventListener('click', async () => {
    if (consultation) { message('Cette mission est déjà archivée.', 'info', 3000); return; }
    await suivi(archiverMission)();
  });
  $('btn-archives').addEventListener('click', async () => { await majListeArchives(); $('dlg-archives').hidden = false; archivesNas.synchroniser(); });
  // F87 : archives sur le NAS (file d'envoi, liste de tous les appareils)
  archivesNas.installerArchivesNas({ message: toast, surChangement: () => { if (!$('dlg-archives').hidden) majListeArchives(); } });
  $('archives-fermer').addEventListener('click', () => { $('dlg-archives').hidden = true; });
  $('choix-mission').addEventListener('change', async (e) => {
    const fic = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!fic) return;
    const t = await fic.text();
    if (!archives.estFichierMission(t.slice(0, 200))) { message(`${fic.name} : ce n’est pas une mission exportée.`, 'erreur', 6000); return; }
    await suivi(importerMission)(t);
  });
  $('consultation-fermer').addEventListener('click', quitterConsultation);
  $('consultation-reprendre').addEventListener('click', suivi(reprendreArchive));
}

function allerEtapeEnCours() {
  recap = false;
  if (!fiches.length) { index = 0; return; }
  const i = fiches.findIndex((f) => !f.blocArr);
  if (i >= 0) index = i;
  else { index = fiches.length - 1; recap = true; }
}
// v1.56 (F162) : rechargement d'une nouvelle version : ce qui l'empêche, et la page à retrouver ensuite.
// Travaux longs (import, PDF, archives) : comptés le temps de leur exécution.
let travaux = 0;
const suivi = (fn) => async (...a) => { travaux++; try { return await fn(...a); } finally { travaux--; } };
let choixFichier = 0; // choix d'un fichier ouvert (Android cache l'appli pendant ce temps) : heure
document.addEventListener('click', (e) => { if (e.target.type === 'file') choixFichier = Date.now(); }, true);
for (const t of ['change', 'cancel']) document.addEventListener(t, (e) => { if (e.target.type === 'file') choixFichier = 0; }, true);
// [« saisie » (à l'écran) ou « fond » (se termine seul), nom montré dans la ligne de diagnostic du menu (v1.59)] ; null : libre
function empecheMaj() {
  const a = document.activeElement, oui = (sorte, l) => { const x = l.find(([, v]) => v); return x ? [sorte, x[0]] : null; };
  return oui('saisie', [['fenêtre ouverte', fenetreOuverte()], ['document ouvert', visionneuseOuverte()], ['menu ouvert', !$('menu').hidden || !$('dlg-pax-base').hidden],
    ['note en écriture', !$('barre-note').hidden || notesUI.notesOccupees()], ['saisie en cours', a && a.offsetParent && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)],
    ['W&B pas enregistré', wb.nonEnregistre()], ['choix d’un fichier', Date.now() - choixFichier < 10 * 60000]])
    || oui('fond', [['travail en cours', travaux || relectureEnCours], ['envoi en cours', envoiEnCours || envoiGroupe], ['téléchargement d’archive', telechargementEnCours], ['synchro en cours', synchro.enTour() || archivesNas.enTour()]]);
}
const placeMaj = () => ({ id: (fiches[index] || {}).id, recap, archive: consultation && consultation.id, defil: $('scene').scrollTop });
async function reprendrePlace(p) {
  if (!p) return;
  if (p.archive) await ouvrirArchive(p.archive);
  const i = fiches.findIndex((f) => f.id === p.id);
  if (i < 0) return;
  index = i;
  recap = !!p.recap;
  afficher();
  requestAnimationFrame(() => { $('scene').scrollTop = p.defil || 0; });
}
const fenetreOuverte = () => ['panneau-wb', 'dlg-archives', 'dlg-saisie', 'dlg-confirmer', 'dlg-choix', 'dlg-pdf', 'dlg-carnet', 'dlg-envoi-carnet', 'dlg-reglages', 'dlg-corbeille', 'dlg-divers', 'dlg-recuperer', 'dlg-import', 'fuel-split-modal'].some((id) => $(id) && !$(id).hidden);

function allerA(i) {
  if (i < 0 || i >= fiches.length) return;
  notesUI.changementDeFiche();
  index = i;
  recap = false;
  afficher();
  $('scene').scrollTop = 0;
}

// ---------- v1.14 (F57) : page « Récapitulatif » (écran seulement, jamais dans le PDF) ----------
const JOURS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
function jourEnLettres(date) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(date || '');
  if (!m) return date || 'Date inconnue';
  return `${JOURS[new Date(+m[3], +m[2] - 1, +m[1]).getDay()]} ${m[1]}/${m[2]}`;
}
const heureRecap = (v) => (/^\d{4}$/.test(v || '') ? `${v.slice(0, 2)}h${v.slice(2)}` : '');
// Dixièmes → nombre entier de dixièmes (somme exacte).
const enDixiemes = (t) => { const m = /^(\d+)\.(\d)$/.exec(t || ''); return m ? +m[1] * 10 + +m[2] : null; };
const texteDixiemes = (d) => `${Math.floor(d / 10)}.${d % 10}`;

function ouvrirRecap() {
  if (!fiches.length) return;
  notesUI.changementDeFiche();
  recap = true;
  afficher();
  $('scene').scrollTop = 0;
}

// v1.18 (F82) : pictogrammes dessinés (pas d'emoji) : lune (temps de nuit) et atterrissage
const SVG_LUNE = '<svg class="picto" viewBox="0 0 24 24" aria-hidden="true"><path d="M15.5 3.2a8.6 8.6 0 1 0 5.3 15.1A7.2 7.2 0 0 1 15.5 3.2z" fill="currentColor"/></svg>';
// v1.28 (F106) : soleil dessiné (atterrissage de jour)
const SVG_SOLEIL = '<svg class="picto picto-soleil" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.6" fill="currentColor"/><g stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M12 1.8v2.6M12 19.6v2.6M1.8 12h2.6M19.6 12h2.6M4.8 4.8l1.8 1.8M17.4 17.4l1.8 1.8M4.8 19.2l1.8-1.8M17.4 6.6l1.8-1.8"/></g></svg>';
// F102 : nombre d'approches d'une étape = valeur du volet Carnet ; volet jamais ouvert : celle qu'il prendrait à
// l'ouverture (étape précédente déjà ouverte, sinon 1 : IFR par défaut).
// F103 : heures bloc de l'étape tapées en heure locale (choix du panneau Carnet ; panneau jamais ouvert : celui qu'il
// prendrait à l'ouverture)
function heuresEnLoc(f) {
  const i = fiches.indexOf(f);
  const c = f.carnet || (i >= 0 ? (carnet.etapePrecedente(fiches, i) || {}).carnet : null);
  return !!c && c.heures === 'LOC';
}
function approchesEtape(i) {
  const f = fiches[i];
  const c = f.carnet || (carnet.etapePrecedente(fiches, i) || {}).carnet;
  if (!c) return 1;
  return Math.max(0, parseInt(c.approches, 10) || 0);
}
let terrainsDemandes = false;
// v1.28 (F106 à F117) : Récapitulatif : par étape, de gauche à droite : n° · trajet (vert des cases carburant) · heures
// bloc (gris) · grand espace · approches (« 2 appr », teal) · atterrissage (« 1 att » + soleil sur bleu clair, ou + lune
// blanc sur noir) · nuit (« lune 0.6 » blanc sur noir, seulement s'il y a de la nuit ; sinon place vide) · dixièmes à
// droite (bleu clair ; blanc sur noir si tout le vol est de nuit). Téléphone et iPad portrait : deux lignes (trajet +
// dixièmes en haut, heures + autres bulles en bas). Dans un même jour, les bulles d'une même catégorie ont la même
// largeur (la plus longue) : colonnes alignées. Ligne du jour et TOTAL : « 6 appr », « 3 att ☀ · 2 att ☾ », « nuit 2.1 ».
// v1.36 (F133) : règles de vol qui seront envoyées au Carnet pour la fiche i : choix de sa fenêtre Carnet ; jamais
// ouverte : même règle que l'envoi (carnetDeFiche : reprise de l'étape précédente déjà remplie, sinon IFR), sans rien
// enregistrer. L'envoi groupé remplit les étapes dans l'ordre : une étape non ouverte reprend la même valeur.
function reglesEnvoyees(f, i) {
  const c = f.carnet || (carnet.etapePrecedente(fiches, i) || {}).carnet;
  return c && c.regles === 'VFR' ? 'VFR' : 'IFR';
}
// v1.55 (F161) : marque « saisie dans le logiciel compagnie » (carte grise) : dans la fiche (`saisieCompagnie`), donc synchronisée ;
// jamais imprimée, ni envoyée au Carnet, ni lue par Weight & Balance.
async function basculerSaisieCompagnie(id, carte) {
  const f = fiches.find((x) => x.id === id);
  if (!f) return;
  if (consultation) { message('Mission archivée : lecture seule (touche « Reprendre » pour la modifier).', 'info', 3500); return; }
  if (f.saisieCompagnie) delete f.saisieCompagnie; else f.saisieCompagnie = true;
  carte.classList.toggle('saisie-compagnie', !!f.saisieCompagnie);
  await enregistrer(f);
}
function rendreRecap() {
  const zone = $('recap-liste');
  zone.replaceChildren();
  // F82 : table des terrains chargée à la première ouverture (hors ligne : service worker), puis le Récapitulatif redessiné
  if (!terrainsDemandes) { terrainsDemandes = true; chargerTerrains().then(() => { if (recap) rendreRecap(); }).catch(() => { terrainsDemandes = false; }); }
  const mk = (tag, cls, txt, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; if (parent) parent.appendChild(e); return e; };
  const picto = (svg, parent) => { const s = mk('span', 'recap-picto', null, parent); s.innerHTML = svg; return s; };
  // Ligne du jour / du TOTAL : approches, atterrissages (jour ☀ · nuit ☾), nuit
  const ligneResume = (cls, appr, attJ, attN, nuit, parent, avecNuit) => {
    const l = mk('div', cls, null, parent);
    mk('span', 'recap-r-appr', `${appr} appr`, l);
    if (avecNuit) {
      const a = mk('span', 'recap-r-att', null, l);
      mk('span', '', `${attJ} att`, a); picto(SVG_SOLEIL, a).classList.add('soleil');
      mk('span', 'recap-r-sep', '·', a);
      mk('span', '', `${attN} att`, a); picto(SVG_LUNE, a).classList.add('lune');
      const n = mk('span', 'recap-r-nuit', null, l); picto(SVG_LUNE, n).classList.add('lune');
      mk('span', '', `nuit ${texteNuit(nuit)}`, n);
    }
    return l;
  };
  const pret = terrainsPrets(); // table des terrains chargée
  let total = 0, totAttJ = 0, totAttN = 0, totNuit = 0, totAppr = 0;
  let jour = null, pastilleJour = null, totalJour = 0, saisiJour = false, attJ = 0, attN = 0, nuitJour = 0, blocJour = null, apprJour = 0;
  const finirJour = () => {
    if (pastilleJour) pastilleJour.textContent = saisiJour ? texteDixiemes(totalJour) : '—';
    if (blocJour) ligneResume('recap-jour-nuit', apprJour, attJ, attN, nuitJour, blocJour, pret && saisiJour);
  };
  let numJour = 0;
  fiches.forEach((f, i) => {
    if (f.date !== jour) {
      finirJour();
      numJour++;
      jour = f.date; totalJour = 0; saisiJour = false; attJ = 0; attN = 0; nuitJour = 0; apprJour = 0;
      blocJour = mk('div', 'recap-jour-bloc', null, zone);
      const t = mk('div', 'recap-jour', null, blocJour);
      mk('span', 'recap-jour-nom', jourEnLettres(f.date), t);
      pastilleJour = mk('span', 'recap-jour-total', '', t);
    }
    const c = calculs(f).tempsBloc; // dixièmes, arrondi supérieur, minuit compris (comme sur la fiche)
    const d = enDixiemes(c);
    if (d !== null) { total += d; totalJour += d; saisiJour = true; }
    const carte = mk('div', `recap-carte${f.saisieCompagnie ? ' saisie-compagnie' : ''}`, null, zone);
    carte.dataset.index = String(i);
    carte.dataset.jour = String(numJour);
    // v1.55 (F160) : numéro et trajet = boutons « aller à l'étape »
    const num = mk('button', 'recap-num', f.etape || String(i + 1), carte), route = mk('button', 'recap-bulle recap-route', `${f.dep || '????'} → ${f.arr || '????'}`, carte);
    num.type = 'button'; route.type = 'button'; num.setAttribute('aria-label', `Ouvrir l’étape ${num.textContent}`);
    const bas = mk('span', 'recap-bas', null, carte);
    const hd = heureRecap(f.blocDep), ha = heureRecap(f.blocArr);
    // F71 : tant que l'arrivée réelle manque, « heures non saisies » (l'estimation ne compte jamais)
    if (hd && ha) {
      const h = mk('span', 'recap-bulle recap-heures', null, bas);
      // v1.33 (F124) : un seul texte ; téléphone : horaire compact « 11h18–12h06 » ; iPad, PC : « 11h18 – 12h06 » (comme avant).
      // Heures tapées en LOC (F103) : petit « L » SOUS le tiret, centré, sans largeur (à la place du mot « LOC »).
      const t = mk('span', 'recap-h', null, h);
      t.append(hd);
      const tiret = mk('span', 'recap-tiret', document.body.classList.contains('telephone') ? '–' : '\u00a0–\u00a0', t);
      if (heuresEnLoc(f)) mk('span', 'recap-l', 'L', tiret).title = 'Heures saisies en LOC';
      t.append(ha);
    } else mk('span', 'recap-bulle recap-heures non-saisi', 'heures non saisies', bas);
    // F102 : approches
    const appr = approchesEtape(i);
    apprJour += appr; totAppr += appr;
    mk('span', 'recap-bulle recap-appr', `${appr} appr`, bas).title = `${appr} approche${appr > 1 ? 's' : ''}`;
    // F82 : nuit de l'étape (heures bloc réelles seulement, en UTC : F103)
    const n = pret ? nuitEtape(f, heuresEnLoc(f)) : null;
    let toutNuit = false;
    if (n && !n.inconnu) {
      if (n.attNuit) { attN++; totAttN++; } else { attJ++; totAttJ++; }
      nuitJour += n.nuit; totNuit += n.nuit;
      const a = mk('span', `recap-bulle recap-att ${n.attNuit ? 'nuit' : 'jour'}`, null, bas);
      mk('span', '', '1 att', a); picto(n.attNuit ? SVG_LUNE : SVG_SOLEIL, a).classList.add(n.attNuit ? 'lune' : 'soleil');
      if (n.nuit > 0) {
        const b = mk('span', 'recap-bulle recap-nuit', null, bas);
        picto(SVG_LUNE, b).classList.add('lune'); mk('span', '', texteNuit(n.nuit), b);
        toutNuit = d !== null && n.nuit >= d * 6;
      } else mk('span', 'recap-nuit-vide', null, bas);
    } else if (n && n.inconnu) {
      attJ++; totAttJ++;
      mk('span', 'recap-att-vide', null, bas);
      const v = mk('span', 'recap-nuit-vide', null, bas); mk('span', 'recap-inconnu', '?', v).title = 'Terrain inconnu : nuit non calculée';
    } else { mk('span', 'recap-att-vide', null, bas); mk('span', 'recap-nuit-vide', null, bas); }
    const bd = mk('span', 'recap-bulle recap-dixiemes' + (d === null ? ' non-saisi' : '') + (toutNuit ? ' tout-nuit' : ''), d === null ? '—' : null, carte);
    if (d !== null) {
      // v1.36 (F133) : règles de vol de l'étape en petit sous la durée : exactement la valeur envoyée au Carnet.
      bd.classList.add('avec-regles');
      mk('span', 'recap-duree', c, bd);
      mk('span', 'recap-regles', reglesEnvoyees(f, i), bd);
    }
    // Numéro, trajet et bulles ouvrent l'étape ; le reste de la carte met ou retire la marque (F161).
    carte.addEventListener('click', (e) => { if (e.target.closest('.recap-num, .recap-bulle')) allerA(i); else basculerSaisieCompagnie(f.id, carte); });
  });
  finirJour();
  const tot = mk('div', 'recap-total', null, zone);
  const l1 = mk('div', 'recap-total-ligne', null, tot);
  mk('span', '', 'TOTAL', l1);
  mk('span', 'recap-total-valeur', texteDixiemes(total), l1);
  ligneResume('recap-total-nuit', totAppr, totAttJ, totAttN, totNuit, tot, pret && !!(totAttJ || totAttN));
  // F119 : envoi de toutes les étapes pas encore envoyées au Carnet
  if (fiches.length) {
    const envoi = mk('div', 'recap-envoi', null, zone);
    const b = mk('button', 'recap-envoyer', null, envoi);
    b.type = 'button'; b.id = 'recap-envoyer';
    b.addEventListener('click', envoyerTout);
    mk('p', 'recap-envoi-note', null, envoi).id = 'recap-envoi-note';
    majEnvoiGroupe();
  }
  requestAnimationFrame(ajusterRecap);
}
// F106 : dans chaque jour, même largeur pour toutes les bulles d'une catégorie (la plus longue) ; si une carte ne tient
// pas (téléphone 360 px), tout le jour est réduit d'un cran jusqu'à ce que tout tienne (aucun texte coupé).
const CATEGORIES_RECAP = ['recap-route', 'recap-heures', 'recap-appr', 'recap-att', 'recap-att-vide', 'recap-nuit', 'recap-nuit-vide', 'recap-dixiemes'];
function ajusterRecap() {
  const cartes = [...document.querySelectorAll('#recap-liste .recap-carte')];
  const jours = new Map();
  for (const c of cartes) { if (!jours.has(c.dataset.jour)) jours.set(c.dataset.jour, []); jours.get(c.dataset.jour).push(c); }
  for (const liste of jours.values()) {
    for (let k = 1; k >= 0.6; k -= 0.04) {
      for (const c of liste) c.style.setProperty('--k', k.toFixed(2));
      egaliser(liste);
      const deborde = liste.some((c) => [c, ...c.querySelectorAll('.recap-bas, .recap-bulle')].some((e) => e.scrollWidth > e.clientWidth + 0.5));
      if (!deborde) break;
    }
    if (document.body.classList.contains('telephone')) agrandirHeures(liste); // F123
  }
  hauteurDixiemes(cartes);
}
// v1.36 (F133) : bulle des dixièmes (durée + IFR / VFR dessous) : un peu plus haute seulement si nécessaire, la même
// hauteur pour toutes les cartes ; la durée garde sa taille.
function hauteurDixiemes(cartes) {
  const bulles = cartes.flatMap((c) => [...c.querySelectorAll('.recap-dixiemes')]);
  for (const b of bulles) b.style.height = '';
  const besoin = Math.max(0, ...bulles.filter((b) => b.classList.contains('avec-regles')).map((b) => {
    const cs = getComputedStyle(b);
    const h = [...b.children].reduce((t, e) => t + e.getBoundingClientRect().height, 0) + (parseFloat(cs.rowGap) || 0) * (b.children.length - 1);
    return Math.ceil(h + parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth) + 4); // 2 px de marge en haut et en bas
  }));
  const actuelle = Math.max(0, ...bulles.map((b) => b.getBoundingClientRect().height));
  if (besoin > actuelle + 0.5) for (const b of bulles) b.style.height = `${besoin}px`;
}
// v1.32 (F123) : TÉLÉPHONE : texte des heures bloc agrandi au maximum qui tient dans la bulle ACTUELLE (largeur et
// hauteur inchangées), petite marge intérieure ; même taille pour toutes les cartes du jour (celle de l'horaire le plus
// long, « LOC » compris).
const MARGE_HEURES = 1; // px de chaque côté, en plus du rembourrage de la bulle (v1.33, F124 : réduit au minimum)
function agrandirHeures(liste) {
  const bulles = liste.flatMap((c) => [...c.querySelectorAll('.recap-heures:not(.non-saisi)')]);
  if (!bulles.length) return;
  const f0 = parseFloat(getComputedStyle(bulles[0]).fontSize);
  let r = Infinity;
  for (const b of bulles) {
    const cs = getComputedStyle(b);
    const enfants = [...b.children];
    const gap = (parseFloat(cs.columnGap) || 0) * Math.max(0, enfants.length - 1);
    const texte = enfants.reduce((t, e) => t + e.getBoundingClientRect().width, 0);
    const place = b.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 2 * MARGE_HEURES - gap;
    if (texte > 0) r = Math.min(r, place / texte);
    r = Math.min(r, (b.clientHeight - 2 * MARGE_HEURES) / (f0 * 1.2)); // hauteur de la bulle
  }
  // F124 : cible : la taille du texte du trajet (jamais plus grand)
  const route = liste[0].querySelector('.recap-route');
  const fTrajet = route ? parseFloat(getComputedStyle(route).fontSize) : Infinity;
  if (!Number.isFinite(r) || r <= 1) return;
  const f = Math.min(Math.floor(f0 * r * 4) / 4, fTrajet);
  if (f <= f0) return;
  for (const b of bulles) b.style.fontSize = `${f}px`;
}
function egaliser(liste) {
  const groupes = (cat) => liste.flatMap((c) => [...c.querySelectorAll(`.${cat}`)]);
  for (const e of groupes('recap-heures')) e.style.fontSize = ''; // F123 : taille de départ (avant l'agrandissement)
  for (const cat of CATEGORIES_RECAP) for (const e of groupes(cat)) e.style.width = '';
  // emplacements vides (att / nuit) : largeur des bulles de la même colonne
  const larg = (cat) => Math.max(0, ...groupes(cat).map((e) => Math.ceil(e.getBoundingClientRect().width)));
  const w = Object.fromEntries(CATEGORIES_RECAP.map((cat) => [cat, larg(cat)]));
  const poser = (cat, v) => { for (const e of groupes(cat)) e.style.width = `${v}px`; };
  if (document.body.classList.contains('telephone')) { const r = Math.max(w['recap-route'], w['recap-heures']); w['recap-route'] = w['recap-heures'] = r; } // F120 : même colonne
  for (const cat of ['recap-route', 'recap-heures', 'recap-appr', 'recap-dixiemes']) poser(cat, w[cat]);
  const att = Math.max(w['recap-att'], w['recap-att-vide']); poser('recap-att', att); poser('recap-att-vide', att);
  const nuit = Math.max(w['recap-nuit'], w['recap-nuit-vide']); poser('recap-nuit', nuit); poser('recap-nuit-vide', nuit);
}
window.addEventListener('resize', () => { if (recap) ajusterRecap(); });

function griserDocuments() {
  for (const id of ['btn-log', 'btn-fdm', 'btn-crew', 'btn-flyops', 'btn-fuel', 'btn-gendec', 'btn-wb', 'btn-divers']) {
    $(id).disabled = true;
    $(id).classList.remove('grise');
  }
  $('btn-supprimer').disabled = true;
  $('btn-carnet').disabled = true;
  $('btn-pdf').disabled = !fiches.length;
  $('marque-carnet').hidden = true;
}

// ---------- v1.14 (F59) : boutons d'étapes en bas (téléphone seulement, masqués ailleurs par le CSS) ----------
function rendreBoutonsBas() {
  const zone = $('etapes-bas-liste');
  if (!zone) return;
  zone.replaceChildren();
  const avant = $('etapes-bas').hidden;
  $('etapes-bas').hidden = !fiches.length;
  if (avant !== $('etapes-bas').hidden) requestAnimationFrame(ajusterPage); // la fiche garde toute sa place
  if (!fiches.length) return;
  const dates = [...new Set(fiches.map((f) => f.date))];
  let groupe = null, jour = null, actif = null;
  fiches.forEach((f, i) => {
    if (f.date !== jour) {
      jour = f.date;
      const rang = dates.indexOf(f.date);
      groupe = document.createElement('div');
      groupe.className = `etapes-jour jour-${(rang % 6) + 1}`;
      const t = document.createElement('div');
      t.className = 'etapes-jour-titre';
      t.textContent = `J.${rang + 1}`;
      groupe.appendChild(t);
      const b = document.createElement('div');
      b.className = 'etapes-jour-boutons';
      groupe.appendChild(b);
      zone.appendChild(groupe);
    }
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'etape-bas' + (!recap && i === index ? ' courante' : '');
    b.textContent = f.etape || String(i + 1);
    b.setAttribute('aria-label', `Étape ${f.etape || i + 1} du ${f.date || '?'}`);
    b.addEventListener('click', () => allerA(i));
    groupe.lastChild.appendChild(b);
    if (!recap && i === index) actif = b;
  });
  const g = document.createElement('div');
  g.className = 'etapes-jour jour-recap';
  const t = document.createElement('div');
  t.className = 'etapes-jour-titre';
  t.textContent = 'Récap.';
  g.appendChild(t);
  const r = document.createElement('button');
  r.type = 'button';
  r.id = 'etape-bas-recap';
  r.className = 'etape-bas recap' + (recap ? ' courante' : '');
  r.textContent = 'R';
  r.setAttribute('aria-label', 'Récapitulatif');
  r.addEventListener('click', ouvrirRecap);
  const bb = document.createElement('div');
  bb.className = 'etapes-jour-boutons';
  bb.appendChild(r);
  g.appendChild(bb);
  zone.appendChild(g);
  if (recap) actif = r;
  // l'étape affichée reste visible dans la rangée
  if (actif) {
    const z = zone.getBoundingClientRect(), a = actif.getBoundingClientRect();
    if (a.left < z.left || a.right > z.right) zone.scrollLeft += a.left - z.left - (z.width - a.width) / 2;
  }
}

// F57 : appui long sur « › » = Récapitulatif ; sur « ‹ » = étape 1.
function appuiLong(id, action) {
  const b = $(id);
  let minuterie = 0, fait = false;
  const annuler = () => clearTimeout(minuterie);
  b.addEventListener('pointerdown', () => { fait = false; annuler(); minuterie = setTimeout(() => { fait = true; action(); }, 550); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((t) => b.addEventListener(t, annuler));
  b.addEventListener('contextmenu', (e) => e.preventDefault());
  // le clic qui suit un appui long ne compte pas
  b.addEventListener('click', (e) => { if (fait) { fait = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
}

// ---------- Saisie d'une case ----------
let saisieCle = null;
let slotEfface = false; // v1.49 : « Effacer » touché dans la fenêtre SLOT

function ouvrirSaisie(cle) {
  if (consultation) { message('Mission archivée : lecture seule (touche « Reprendre » pour la modifier).', 'info', 3500); return; }
  const f = ficheCourante();
  if (!f) return;
  const c = champ(cle);
  if (c.type === 'carburant') { ouvrirCarburant(cle); return; }
  saisieCle = cle;
  slotEfface = false;
  const inp = $('saisie-valeur');
  $('saisie-titre').textContent = c.libelle;
  $('saisie-erreur').hidden = true;
  inp.classList.toggle('majuscules', c.type === 'oaci' || c.type === 'indicatif');
  inp.setAttribute('autocapitalize', c.type === 'oaci' || c.type === 'indicatif' ? 'characters' : 'off');
  const aides = {
    nombre: 'Nombre entier.', oaci: 'Code OACI (4 lettres).', indicatif: 'Lettres et chiffres après MILAN (ex. 4K).',
    date: 'Format JJ/MM/AAAA (ou 8 chiffres JJMMAAAA).', heure: 'Heure UTC : 4 chiffres, ex. 1050.',
    dixieme: 'Heures et dixièmes, ex. 1.3', fret: 'En kg : une valeur (250) ou une somme (40 + 250).',
    fdm: '7 chiffres : numéro (3) puis année (4), ex. 0342026 → FDM 034/2026.',
  };
  if (c.type === 'nombre' || c.type === 'heure' || c.type === 'fdm') inp.inputMode = 'numeric';
  else if (c.type === 'dixieme') inp.inputMode = 'decimal';
  else if (c.type === 'date' || c.type === 'fret') inp.inputMode = 'numeric';
  else inp.inputMode = 'text';
  // FRET : bouton « + » à côté de la case (le clavier chiffres de l'iPad n'a pas toujours le +).
  $('saisie-plus').hidden = c.type !== 'fret';
  $('saisie-aide').textContent = aides[c.type] || '';
  inp.value = valeurPourSaisie(c.type, f[cle]);
  $('saisie-slot').hidden = cle !== 'slot1';
  // v1.48 (F150) : la case a la largeur de ce qu'on y tape
  for (const t of [...inp.classList]) if (t.startsWith('t-')) inp.classList.remove(t);
  inp.classList.add(`t-${c.type}`);
  if (cle === 'slot1') majFenetreSlot();
  $('dlg-saisie').hidden = false;
  rappelLog('saisie-log', cle, () => saisieCle, (v) => { fermerSaisie(); poserValeur(cle, v, 'log'); });
  rappelFdm(cle);
  // focus() dans le même geste pour que le clavier de l'iPad s'ouvre.
  inp.focus();
  inp.select();
}

function fermerSaisie() {
  $('dlg-saisie').hidden = true;
  $('saisie-valeur').blur();
  saisieCle = null;
}

// ---------- v1.41 (F139) : SLOT : slot actif, CNL, historique ----------
// Rien d'autre que f.slot1 et f.slotHisto n'est modifié (ni ETD, ni ETA, ni dixièmes, ni contrôle des horaires).
async function poserSlot(valeur, histo = null) {
  const f = ficheCourante();
  if (!f || consultation) return;
  f.slot1 = valeur;
  if (histo) f.slotHisto = histo;
  afficher();
  await enregistrer(f);
}
async function saisirSlot(v) {
  const f = ficheCourante();
  fermerSaisie();
  if (!f || v === (f.slot1 || '')) return;
  await poserSlot(v, v ? historiqueSlot(f, v, Date.now()) : null);
}
const texteSlot = (v) => (v === SLOT_CNL ? SLOT_CNL : hhmm(v));
function texteQuandSlot(t) {
  if (!t) return 'heure inconnue';
  const d = new Date(t), n = (x) => String(x).padStart(2, '0');
  const jour = d.toDateString() === new Date().toDateString() ? '' : `le ${n(d.getDate())}/${n(d.getMonth() + 1)} `;
  return `tapé ${jour}à ${n(d.getHours())}:${n(d.getMinutes())}`;
}
function majFenetreSlot() {
  const f = ficheCourante();
  const h = (f && f.slotHisto) || [];
  $('slot-cnl').disabled = !f || f.slot1 === SLOT_CNL;
  $('slot-effacer-histo').hidden = !h.length;
  $('slot-histo-vide').hidden = !!h.length;
  $('slot-histo').replaceChildren(...h.map((x) => {
    const li = document.createElement('li'), b = document.createElement('button');
    const v = document.createElement('strong'), q = document.createElement('span');
    const actif = x.v === f.slot1;
    b.type = 'button';
    b.classList.toggle('actif', actif);
    v.textContent = texteSlot(x.v);
    q.textContent = texteQuandSlot(x.t) + (actif ? ' · actif' : '');
    b.append(v, q);
    // Ancien slot touché : redevient actif, la liste ne change pas (pas de doublon).
    b.addEventListener('click', () => { fermerSaisie(); if (!actif) poserSlot(x.v); });
    li.append(b);
    return li;
  }));
}
async function effacerHistoriqueSlot() {
  const f = ficheCourante();
  $('saisie-valeur').blur();
  if (!f || !await confirmer('Effacer l’historique des slots ?', '', 'Oui')) return;
  if (ficheCourante() !== f) return;
  await poserSlot(f.slot1 || '', []);
  majFenetreSlot();
}

// source : 'main' (tapé), 'log' (« Valeur LOG ») ou 'fdm' (« Valeur FDM »)
async function poserValeur(cle, valeur, source = 'main') {
  const f = ficheCourante();
  if (!f) return;
  const conflitsAvant = clesConflits(); // F128
  f[cle] = valeur;
  carburantChange(f, cle, source === 'log'); // F141
  const id = f.id;
  // Mini décollage tapé à la main : jamais remplacé par un log réimporté.
  if (cle === 'miniKg' || cle === 'miniCode') f[`${cle}Auto`] = false;
  // Étape tapée à la main : gardée telle quelle ; effacée : redevient automatique.
  if (cle === 'etape') { f.etapeManuelle = valeur !== ''; f.etapeSource = valeur !== '' ? source : ''; }
  // Indicatif tapé à la main : protégé contre la FDM (confirmation avant de le remplacer).
  // « Valeur LOG » alors que la FDM du jour dit autre chose : choix volontaire, protégé aussi.
  if (cle === 'indicatif') f.indicatifSource = valeur === '' ? '' : source === 'log' && ['', valeur].includes(valeurFdmDe(f, cle)) ? 'log' : source === 'fdm' ? 'fdm' : 'main';
  // v1.27 (F104) : case de dégagement tapée à la main : jamais remplacée par un log (réimport, Actualiser) ; effacée : revient au log.
  if (CHAMPS_DEGAGEMENTS.includes(cle)) { f.altManuel = { ...(f.altManuel || {}) }; if (valeur !== '') f.altManuel[cle] = true; else delete f.altManuel[cle]; }
  // F69 : départ ou temps prévu corrigé → arrivée prévue recalculée ; arrivée tapée à la main → gardée.
  if (cle === 'etd' || cle === 'tempsVol') { const a = arriveePrevue(f.etd, f.tempsVol); if (a) { f.eta = a; f.etaManuelle = false; } }
  if (cle === 'eta') f.etaManuelle = valeur !== '';
  // F32 : numéro de FDM recopié sur les étapes SUIVANTES de la même date (jamais sur les précédentes).
  const recopiees = [];
  if (cle === 'fdm') {
    f.fdmManuel = valeur !== '' && source !== 'fdm';
    const i = fiches.indexOf(f);
    for (const g of fiches.slice(i + 1)) {
      if (g.date !== f.date) continue;
      if (g.fdm !== valeur || g.fdmManuel !== f.fdmManuel) { g.fdm = valeur; g.fdmManuel = f.fdmManuel; recopiees.push(g); }
    }
  }
  let renumerotees = [];
  if (cle === 'date' || cle === 'etd' || cle === 'etape') {
    trier();
    renumerotees = numeroterEtapes(fiches);
    index = fiches.findIndex((x) => x.id === id);
  }
  // v1.34 (F127) : valeur remise égale à celle du log : la case redevient « du log » (dégagement, arrivée prévue)
  const vLog = f.valeursLog && f.valeursLog[cle];
  if (vLog && valeur === vLog) {
    if (cle === 'eta') f.etaManuelle = false;
    if (cle === 'miniKg' || cle === 'miniCode') f[`${cle}Auto`] = true;
    if (f.altManuel && f.altManuel[cle]) { f.altManuel = { ...f.altManuel }; delete f.altManuel[cle]; }
  }
  afficher(); // affichage immédiat, enregistrement ensuite
  signalerConflits(conflitsAvant); // F128
  await enregistrer(f);
  for (const x of new Set([...renumerotees, ...recopiees])) if (x !== f) await enregistrer(x);
}

// ---------- v1.34 (F127), v1.44 (F142) : « Valeur LOG » et « Valeur FDM » dans les fenêtres de saisie ----------
// Valeurs du log gardées à part (f.valeursLog). Fiche plus ancienne sans elles : relues une fois dans son PDF.
async function valeursLogDe(f) {
  if (f.valeursLog) return f.valeursLog;
  if (!f.log) return null;
  try {
    const enreg = await lirePdf(f.log);
    if (!enreg) return null;
    const { champs, defauts } = analyserLog(await lireElementsPdf(await pdfjs(), new Uint8Array(enreg.octets)));
    f.valeursLog = valeursDuLog(preparerLog(champs), defauts);
    await enregistrerAuto(f);
    return f.valeursLog;
  } catch (_) { return null; }
}
const texteLog = (type, v) => (type === 'heure' ? hhmm(v) : String(v));
// Mini décollage : valeurs gardées à part depuis la v1.44 ; fiche plus ancienne : relues dans son PDF (sans rien
// enregistrer tant que rien n'est changé).
async function valeurLogDe(f, cle) {
  const vl = await valeursLogDe(f);
  if (!vl) return '';
  if ((cle === 'miniKg' || cle === 'miniCode') && vl[cle] === undefined) {
    if (f[`${cle}Auto`] && f[cle]) return f[cle]; // jamais touchée : c'est la valeur du log
    try {
      const enreg = f.log && await lirePdf(f.log);
      if (!enreg) return '';
      const { defauts } = analyserLog(await lireElementsPdf(await pdfjs(), new Uint8Array(enreg.octets)));
      Object.assign(vl, { miniKg: defauts.miniKg || '', miniCode: defauts.miniCode || '' });
    } catch (_) { return ''; }
  }
  return vl[cle] || '';
}
// F142 : bouton toujours visible pour une case remplie par le log ; grisé quand la case a déjà cette valeur (ou que le
// log ne l'a pas) ; « Valeur du log : … » seulement si elle est différente.
function montrerRappel(p, texte, v, actuelle, type, remettre) {
  const ligne = p.querySelector('.rappel-texte'), b = p.querySelector('button');
  ligne.textContent = !v ? `${texte} : non trouvée` : v !== actuelle ? `${texte} : ${texteLog(type, v)}` : '';
  ligne.hidden = !ligne.textContent;
  b.disabled = !v || v === actuelle;
  b.onclick = () => remettre(v);
}
async function rappelLog(boite, cle, lireActuelle, remettre) {
  const p = $(boite);
  const f = ficheCourante();
  p.hidden = !f || !CHAMPS_VALEUR_LOG.includes(cle);
  if (p.hidden) return;
  p.querySelector('.rappel-texte').hidden = true;
  p.querySelector('button').disabled = true;
  const v = await valeurLogDe(f, cle);
  if (ficheCourante() !== f || lireActuelle() !== cle) return;
  montrerRappel(p, 'Valeur du log', v, valeurAffichee(f, cle), champ(cle).type, remettre);
}
// Même principe pour les cases remplies par la FDM du jour (n° de FDM, n° d'étape, MILAN) ; rien sans FDM.
function valeurFdmDe(f, cle) {
  const fdm = ['fdm', 'etape', 'indicatif'].includes(cle) && fdmDuJour(f.date);
  if (!fdm) return '';
  const v = valeursFdm(fdm, fiches.filter((x) => x.date === f.date)).find((x) => x.fiche === f);
  return (v && v[cle]) || '';
}
function rappelFdm(cle) {
  const p = $('saisie-fdm'), f = ficheCourante(), v = f ? valeurFdmDe(f, cle) : '';
  p.hidden = !v;
  if (v) montrerRappel(p, 'Valeur de la FDM', v, f[cle] ?? '', champ(cle).type, (x) => { fermerSaisie(); poserValeur(cle, x, 'fdm'); });
}

async function validerSaisie(ev) {
  ev.preventDefault();
  if (!ficheCourante() || !saisieCle) return fermerSaisie();
  const c = champ(saisieCle);
  const r = normaliser(c.type, $('saisie-valeur').value);
  if (!r.ok) {
    $('saisie-erreur').textContent = r.erreur;
    $('saisie-erreur').hidden = false;
    return;
  }
  const cle = saisieCle;
  if (cle === 'slot1') {
    // « CNL » affiché : la fenêtre s'ouvre vide ; valider sans rien taper ne change rien, sauf après « Effacer » (v1.49)
    if (!r.valeur && !slotEfface && ficheCourante().slot1 === SLOT_CNL) return fermerSaisie();
    return saisirSlot(r.valeur);
  }
  fermerSaisie();
  await poserValeur(cle, r.valeur);
}

// ---------- Saisie carburant (même fenêtre que NPF-Q400 TEST : G, D, TOTAL) ----------
let carburantCle = null;
const chiffres = (v) => String(v || '').replace(/[^0-9]/g, '');

function majTotalCarburant() {
  const g = $('fuel-split-left'), d = $('fuel-split-right'), t = $('fuel-split-total');
  g.value = chiffres(g.value);
  d.value = chiffres(d.value);
  const vg = g.value ? parseInt(g.value, 10) : 0;
  const vd = d.value ? parseInt(d.value, 10) : 0;
  t.value = (g.value || d.value) ? String(vg + vd) : '';
}

function ouvrirCarburant(cle) {
  const f = ficheCourante();
  carburantCle = cle;
  $('fuel-split-libelle').textContent = champ(cle).libelle;
  $('fuel-split-left').value = '';
  $('fuel-split-right').value = '';
  const t = $('fuel-split-total');
  t.value = chiffres(valeurAffichee(f, cle)); // F141 : ce que montre l'ovale
  $('fuel-split-refuelling').hidden = cle !== 'fuelTO'; // v1.47 (F144)
  $('fuel-refuelling').checked = f.refuelling === true;
  $('fuel-split-modal').hidden = false;
  rappelLog('fuel-split-log', cle, () => carburantCle, (v) => { noterRefuelling(cle); fermerCarburant(); poserValeur(cle, v, 'log'); });
  // focus immédiat : indispensable sur iPad pour ouvrir le clavier
  t.focus({ preventScroll: false });
  t.select();
}

function fermerCarburant() {
  ['fuel-split-left', 'fuel-split-right', 'fuel-split-total'].forEach((id) => $(id).blur());
  $('fuel-split-modal').hidden = true;
  carburantCle = null;
}

// v1.47 (F144) : case « Refuelling » de l'ovale du bas à droite : cette étape seulement, aucun calcul. → vrai si changée.
function noterRefuelling(cle) {
  const f = ficheCourante(), v = $('fuel-refuelling').checked;
  if (!f || cle !== 'fuelTO' || (f.refuelling === true) === v) return false;
  f.refuelling = v;
  return true;
}

async function validerCarburant() {
  if (!carburantCle) return fermerCarburant();
  const cle = carburantCle;
  const total = chiffres($('fuel-split-total').value);
  const valeur = total ? String(parseInt(total, 10)) : '';
  const plein = noterRefuelling(cle);
  fermerCarburant();
  // F141 : ovale de droite validé sans rien changer : il reste automatique (pas « tapé à la main »)
  const f = ficheCourante();
  if (f && (cle === 'fuelTO' || cle === 'fuelLdg') && valeur === valeurAffichee(f, cle)) {
    if (plein) { afficher(); await enregistrer(f); }
    return;
  }
  await poserValeur(cle, valeur);
}

function installerCarburant() {
  const g = $('fuel-split-left'), d = $('fuel-split-right'), t = $('fuel-split-total');
  [g, d].forEach((inp) => {
    inp.addEventListener('input', majTotalCarburant);
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); (inp === g ? d : t).focus(); }
      if (e.key === 'Escape') { e.preventDefault(); fermerCarburant(); }
    });
  });
  t.addEventListener('input', () => { t.value = chiffres(t.value); });
  t.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); validerCarburant(); }
    if (e.key === 'Escape') { e.preventDefault(); fermerCarburant(); }
  });
  $('fuel-split-validate-btn').addEventListener('click', validerCarburant);
  $('fuel-split-clear-btn').addEventListener('click', () => { g.value = ''; d.value = ''; t.value = ''; t.focus(); });
  $('fuel-split-cancel-btn').addEventListener('click', fermerCarburant);
  $('fuel-split-close-btn').addEventListener('click', fermerCarburant);
  $('fuel-split-modal').addEventListener('click', (e) => { if (e.target === $('fuel-split-modal')) fermerCarburant(); });
}

// ---------- Confirmation dans l'appli ----------
// libelleNon = « Fermer » : bouton rouge doux (confirmations simples de la v1.10 : « Oui » / « Fermer »).
function confirmer(titre, texte, libelleOui, libelleNon = 'Annuler', { lignes = [], question = '', petit = '' } = {}) {
  return new Promise((ok) => {
    $('confirmer-titre').textContent = titre;
    $('confirmer-lignes').replaceChildren(...lignes.map((t) => Object.assign(document.createElement('li'), { textContent: t }))); // v1.65 (F182)
    for (const [id, t] of [['confirmer-lignes', lignes.length], ['confirmer-question', question], ['confirmer-petit', petit]]) $(id).hidden = !t;
    $('confirmer-question').textContent = question;
    $('confirmer-petit').textContent = petit;
    $('confirmer-texte').textContent = texte;
    $('confirmer-oui').textContent = libelleOui;
    $('confirmer-non').textContent = libelleNon;
    $('confirmer-non').classList.toggle('bouton-fermer', libelleNon === 'Fermer');
    $('confirmer-texte').hidden = !texte; // F119 : question simple, sans explication
    $('confirmer-oui').classList.toggle('violet', libelleOui === 'Envoyer'); // F119 : envoi au Carnet (violet du Carnet)
    $('confirmer-oui').classList.toggle('danger', libelleOui !== 'Oui' && libelleOui !== 'Envoyer');
    $('confirmer-oui').classList.toggle('principal', libelleOui === 'Oui');
    $('dlg-confirmer').hidden = false;
    const fin = (v) => { $('dlg-confirmer').hidden = true; $('confirmer-oui').onclick = $('confirmer-non').onclick = null; ok(v); };
    $('confirmer-oui').onclick = () => fin(true);
    $('confirmer-non').onclick = () => fin(false);
  });
}

// ---------- Import des logs ----------
// F74 : partie (x0, y0) → (x1, y1) du modèle (unités 827) redessinée depuis modele.pdf à e px par unité :
// le fond reste net quand la fiche est zoomée au-delà de la finesse de img/fond-fiche.png.
let pageModele = null;
async function rendreFondNet(x0, y0, x1, y1, e) {
  const pj = await pdfjs();
  if (!pageModele) pageModele = await (await pj.getDocument({ data: await lireOctets('modele/modele.pdf'), isEvalSupported: false }).promise).getPage(1);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round((x1 - x0) * e));
  c.height = Math.max(1, Math.round((y1 - y0) * e));
  const vp = pageModele.getViewport({ scale: e / S, offsetX: -x0 * e, offsetY: -y0 * e });
  await pageModele.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  if (sombre.estSombre()) sombre.convertirCanvas(c); // F84 : partie nette redessinée en sombre (pixels convertis)
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
  c.width = c.height = 0;
  return blob ? URL.createObjectURL(blob) : null;
}

let pdfjsModule = null;
async function pdfjs() {
  if (!pdfjsModule) {
    pdfjsModule = await import('../vendor/pdf.min.mjs');
    pdfjsModule.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
  }
  return pdfjsModule;
}

// Fenêtre de choix dans l'appli (pas de confirm() du navigateur) : renvoie la valeur du bouton touché.
// boutons : [{ v, libelle, classe }] ; liste : lignes affichées sous le texte ; avis : avertissement en dessous.
function choisir(titre, texte, { liste = [], avis = '', boutons }) {
  return new Promise((ok) => {
    $('choix-titre').textContent = titre;
    $('choix-texte').textContent = texte;
    const ul = $('choix-liste');
    ul.replaceChildren(...liste.map((l) => { const li = document.createElement('li'); li.textContent = l; return li; }));
    ul.hidden = !liste.length;
    $('choix-avis').textContent = avis;
    $('choix-avis').hidden = !avis;
    const zone = $('choix-boutons');
    zone.replaceChildren();
    const fin = (v) => { $('dlg-choix').hidden = true; zone.replaceChildren(); ok(v); };
    for (const b of boutons) {
      const e = document.createElement('button');
      e.type = 'button';
      e.className = `bouton ${b.classe || ''}`.trim();
      e.textContent = b.libelle;
      e.dataset.v = b.v;
      if (b.desactive) e.disabled = true;
      // action : exécutée PENDANT le toucher (ouvrir le clavier, lire le presse-papiers demandent un geste)
      e.addEventListener('click', () => { if (b.action) { try { b.action(); } catch (_) { /* rien */ } } fin(b.v); });
      zone.appendChild(e);
    }
    $('dlg-choix').hidden = false;
  });
}

// v1.15 : valeurs du log préparées pour la fiche : F70 roulage ajouté au temps prévu ; F69 arrivée prévue = départ
// prévu + temps prévu (l'ETA du log n'est plus utilisée, sauf si le calcul est impossible). Fiche existante dont
// l'arrivée prévue a été tapée à la main : gardée tant que départ et temps ne changent pas.
function preparerLog(champs, f = null) {
  if (champs.tempsVol) champs.tempsVol = plusRoulage(champs.tempsVol, lireRoulage());
  const a = arriveePrevue(champs.etd, champs.tempsVol);
  if (a) champs.eta = a;
  if (f && f.etaManuelle && (champs.etd || f.etd) === f.etd && (champs.tempsVol || f.tempsVol) === f.tempsVol) delete champs.eta;
  return champs;
}

const jourMois = (d) => String(d || '').slice(0, 5); // « 11/03/2030 » → « 11/03 »
const etiquetteEtape = (f) => `Étape ${f.etape || '?'} — ETD ${f.etd ? `${f.etd.slice(0, 2)}:${f.etd.slice(2)}` : '?'}`;

// F37 : « Importer un PDF » : logs de nav ET fiches de mission (FDM), reconnus par leur texte, plusieurs à la fois,
// dans n'importe quel ordre. Une FDM est rattachée à sa journée par la date du vol écrite dedans.
// v1.60 (F178) : resume({ erreurs, ignores }) → { parties, alerte } : mission du Drive : début du message (nombre et genres).
async function importer(fichiers, resume = null) {
  if (!fichiers.length) return;
  const conflitsAvant = clesConflits(); // F128
  message(`Lecture de ${fichiers.length} PDF…`);
  const lib = await pdfjs();
  const ajoutees = [];
  const erreurs = [];
  const dejaImportes = [];
  const misesAJour = [];
  const fdmsImportees = [];
  const docsImportes = [];
  const fuelsEnAttente = [];
  const diversImportes = [];
  const missionsImportees = []; // F85
  // F72 : documents remplacés par leur nouvelle version (le nom du fichier ne compte pas) et versions ignorées.
  const remplaces = [];
  const ignores = [];
  const fdmsRemplacees = new Set();
  const nouvelleFiche = async (champs, defauts, cleLog, pdfGarde, nom) => {
    await stock.enregistrerLog(cleLog, pdfGarde, nom);
    const f = { id: nouvelId(), cree: Date.now() + ajoutees.length, ...champs, etape: '', ...defautsMini(defauts), ...DEFAUTS_FICHE, avion: '', avionLog: carnet.texteAvion(defauts.avion), notes: [], log: cleLog, logNom: nom, valeursLog: valeursDuLog(champs, defauts) };
    fiches.push(f);
    ajoutees.push(f);
    await enregistrer(f);
  };
  for (const fic of fichiers) {
    try {
      // v1.18 (F85) : fichier d'une mission exportée : rangé dans les missions archivées (sans doublon).
      if (/\.json$/i.test(fic.name || '') || fic.type === 'application/json') {
        const t = await fic.text();
        if (archives.estFichierMission(t.slice(0, 200))) {
          const r = await importerMission(t, false);
          if (r.erreur) erreurs.push(`${fic.name} : ${r.erreur}`); else missionsImportees.push(r.texte);
          continue;
        }
        erreurs.push(`${fic.name} : fichier non reconnu, refusé`); continue;
      }
      const octets = new Uint8Array(await fic.arrayBuffer());
      // v1.13 (F50) : un fichier qui n'est pas un PDF reste refusé.
      if (!estPdf(octets)) { erreurs.push(`${fic.name} : ce n’est pas un PDF, refusé`); continue; }
      const pdfGarde = octets.slice(); // copie : pdf.js « consomme » les octets qu'on lui donne
      const els = await lireElementsPdf(lib, octets);
      const genre = typePdf(els);
      // F49, F51 : GENDEC et CREW MANIFEST : chaque page = une étape (date, départ, arrivée lus sur la page).
      if (genre === 'gendec' || genre === 'crew') {
        const cle = await stock.empreinte(pdfGarde);
        for (const t of await rangerPagesVol(genre, lirePagesVol(els), pdfGarde, cle, fic.name)) (t.deja ? dejaImportes : t.remplace ? remplaces : docsImportes).push(t.texte);
        continue;
      }
      // F66 : W&B : tout le PDF sur une étape ; une nouvelle révision de la même étape remplace l'ancienne.
      if (genre === 'wb') {
        const lu = lireWb(els);
        if (!lu) { erreurs.push(`${fic.name} : feuille W&B illisible (trajet ou date introuvable)`); continue; }
        const cle = await stock.empreinte(pdfGarde);
        const texte = `W&B ${lu.dep}-${lu.arr} du ${lu.date}${lu.vol ? ` (vol ${lu.vol})` : ''}`;
        if (wbs.some((x) => x.log === cle)) { dejaImportes.push(texte); continue; }
        const trajet = fiches.filter((x) => x.date === lu.date && x.dep === lu.dep && x.arr === lu.arr);
        const anciennes = wbs.filter((x) => x.date === lu.date && x.dep === lu.dep && x.arr === lu.arr && (trajet.length <= 1 || x.vol === lu.vol));
        for (const a of anciennes) await supprimerDoc(a);
        await stock.enregistrerLog(cle, pdfGarde, fic.name);
        const rec = { id: idWb(lu), type: 'wb', cree: Date.now() + docsImportes.length, ...lu, log: cle, nom: fic.name };
        wbs = [...wbs.filter((x) => x.id !== rec.id), rec];
        await enregistrer(rec);
        if (anciennes.length) remplaces.push(`W&B ${lu.dep}-${lu.arr} du ${jourMois(lu.date)} remplacée`); else docsImportes.push(texte);
        continue;
      }
      // F42 : confirmation FLYOPS : rattachée à toutes les dates de son SCHEDULE.
      if (genre === 'flyops') {
        const lu = lireFlyops(els);
        if (!lu) { erreurs.push(`${fic.name} : confirmation FLYOPS illisible`); continue; }
        const cle = await stock.empreinte(pdfGarde);
        if (flyops.some((x) => x.log === cle)) { dejaImportes.push(`FLYOPS ${lu.book} V${lu.version}`); continue; }
        const id = idFlyops(lu.book);
        const meme = flyops.find((x) => x.id === id);
        // F72 : une version plus ANCIENNE que celle déjà gardée ne la remplace jamais.
        if (meme && lu.version < meme.version) { ignores.push(`FLYOPS ${lu.book} V${lu.version} ignorée : la V${meme.version}, plus récente, est gardée`); continue; }
        // Un autre Book number qui couvre une même date : lequel garder ?
        const autres = flyops.filter((x) => x.id !== id && (x.dates || []).some((d) => lu.dates.includes(d)));
        let garderNouveau = true;
        for (const a of autres) {
          const commune = a.dates.find((d) => lu.dates.includes(d));
          const v = await choisir('Deux FLYOPS pour la même date', `Le ${commune} est couvert par ${a.book} (V${a.version}) et par ${lu.book} (V${lu.version}). Lequel garder ?`, {
            boutons: [{ v: 'nouveau', libelle: `Garder ${lu.book}`, classe: 'principal' }, { v: 'ancien', libelle: `Garder ${a.book}` }],
          });
          if (v === 'ancien') { garderNouveau = false; break; }
        }
        if (!garderNouveau) continue;
        for (const a of autres) await supprimerDoc(a);
        await stock.enregistrerLog(cle, pdfGarde, fic.name);
        const rec = { id, type: 'flyops', cree: meme ? meme.cree : Date.now(), ...lu, log: cle, nom: fic.name };
        flyops = [...flyops.filter((x) => x.id !== id), rec];
        await enregistrer(rec);
        if (meme) remplaces.push(meme.version === lu.version ? `FLYOPS ${lu.book} V${lu.version} remplacée` : `FLYOPS ${lu.book} V${lu.version} remplace la V${meme.version}`);
        else docsImportes.push(`FLYOPS ${lu.book} V${lu.version} (${lu.dates.join(', ')})`);
        continue;
      }
      // F42 : FUEL : gardé tout de suite ; contrôles (doublons, aucun vol à moins de 3 h) après le lot, quand
      // les logs importés en même temps sont devenus des fiches.
      if (genre === 'fuel') {
        const u = lireFuel(els);
        const cle = await stock.empreinte(pdfGarde);
        if (fuels.some((x) => x.log === cle) || fuelsEnAttente.some((x) => x.log === cle)) { dejaImportes.push(`FUEL ${u.oaci}`); continue; }
        fuelsEnAttente.push({ id: idFuel(u), type: 'fuel', cree: Date.now() + fuelsEnAttente.length, ...u, log: cle, nom: fic.name, octets: pdfGarde });
        continue;
      }
      // FDM : une par journée ; une nouvelle FDM du même jour remplace l'ancienne après confirmation.
      if (genre === 'fdm') {
        const lu = lireFdm(els);
        const id = lu && idFdm(lu.date);
        if (!id) { erreurs.push(`${fic.name} : fiche de mission illisible`); continue; }
        const cle = await stock.empreinte(pdfGarde);
        const ancienne = fdms.find((x) => x.id === id);
        if (ancienne && ancienne.log === cle) { dejaImportes.push(`FDM ${lu.fdm}`); continue; }
        // F72 : la nouvelle FDM du même jour remplace l'ancienne (sans question).
        await stock.enregistrerLog(cle, pdfGarde, fic.name);
        const rec = { id, type: 'fdm', cree: ancienne ? ancienne.cree : Date.now(), ...lu, log: cle, nom: fic.name };
        fdms = [...fdms.filter((x) => x.id !== id), rec];
        await enregistrer(rec);
        if (ancienne) { fdmsRemplacees.add(rec); remplaces.push(`FDM du ${jourMois(lu.date)} remplacée`); } else fdmsImportees.push(rec);
        continue;
      }
      const { champs, manquants: m, defauts } = analyserLog(els);
      preparerLog(champs);
      // v1.60 : les cases facultatives (v1.27) ne sont jamais « manquantes » : comptées à part, sinon tout PDF inconnu devenait une étape
      // vide. PDF qui n'est pas reconnu comme un log et sans date, départ ni arrivée : DIVERS aussi.
      if (m.length === CHAMPS_LOG.filter((k) => !CHAMPS_FACULTATIFS.includes(k)).length || (genre !== 'log' && !champs.date && !champs.dep && !champs.arr)) {
        // F50 : tout autre PDF va dans DIVERS (un log de nav illisible reste signalé).
        if (genre === 'log') { erreurs.push(`${fic.name} : log de nav illisible, rien n’est importé`); continue; }
        const cle = await stock.empreinte(pdfGarde);
        if (divers.some((x) => x.log === cle)) { dejaImportes.push(`DIVERS ${fic.name}`); continue; }
        // F72 : même nom de fichier déjà dans DIVERS (contenu changé) : remplacé, pas de deuxième exemplaire.
        const memeNom = divers.find((x) => x.nom === fic.name);
        if (memeNom) await supprimerDoc(memeNom);
        await stock.enregistrerLog(cle, pdfGarde, fic.name);
        const rec = { id: `divers-${cle.slice(0, 16)}`, type: 'divers', cree: memeNom ? memeNom.cree : Date.now() + divers.length, nom: fic.name, log: cle, masques: memeNom ? [...(memeNom.masques || [])] : [] };
        divers = [...divers.filter((x) => x.id !== rec.id), rec];
        await enregistrer(rec);
        if (memeNom) remplaces.push(`DIVERS ${fic.name} remplacé`); else diversImportes.push(fic.name);
        continue;
      }
      // PDF d'origine gardé dans l'iPad (IndexedDB), sous son empreinte : un même log n'est gardé qu'une fois.
      const cleLog = await stock.empreinte(pdfGarde);
      // Log strictement identique (même empreinte) déjà importé : rien ne change.
      if (fiches.some((x) => x.log === cleLog)) { dejaImportes.push(etiquette(champs)); continue; }
      // Même vol = même date + même départ + même arrivée.
      const memes = fiches.filter((x) => memeVol(x, champs));
      if (!memes.length) { await nouvelleFiche(champs, defauts, cleLog, pdfGarde, fic.name); continue; }
      let cible = memes[0];
      if (memes.length > 1) {
        const v = await choisir('Quelle fiche mettre à jour ?', `Plusieurs fiches pour ${etiquette(champs)} le ${champs.date}. Le log ${fic.name} concerne laquelle ?`, {
          boutons: [...memes.map((x) => ({ v: x.id, libelle: etiquetteEtape(x) })), { v: 'nouvelle', libelle: 'Créer une nouvelle fiche' }, { v: 'annuler', libelle: 'Annuler', classe: 'bouton-fermer' }],
        });
        if (v === 'annuler') continue;
        if (v === 'nouvelle') { await nouvelleFiche(champs, defauts, cleLog, pdfGarde, fic.name); continue; }
        cible = memes.find((x) => x.id === v);
      }
      const purs = { ...champs }; // F127 : valeurs du log telles quelles (gardées à part)
      if (cible.etaManuelle) { const rel = analyserLog(els).champs; preparerLog(rel, cible); if (!('eta' in rel)) delete champs.eta; }
      const ch = changementsLog(cible, champs, defauts);
      const envoye = cible.carnet && cible.carnet.envoyeLe;
      const v = await choisir('Mettre à jour la fiche ?', `${etiquette(cible)} du ${cible.date} (${etiquetteEtape(cible)}) : ${ch.length ? 'le nouveau log change :' : 'aucune valeur ne change, seul le PDF du log est différent.'}`, {
        liste: ch.map(texteChangement),
        avis: [
          'Vos saisies (étape, PAX, SLOT, cases jaunes et vertes, FRET, mini décollage et atterrissage tapés, notes, Carnet de vol) sont gardées.',
          envoye ? 'Ce vol a déjà été envoyé au Carnet de vol : un nouvel envoi remplacera l’ancien.' : '',
        ].filter(Boolean).join(' '),
        boutons: [{ v: 'maj', libelle: 'Mettre à jour', classe: 'principal' }, { v: 'nouvelle', libelle: 'Créer une nouvelle fiche' }, { v: 'annuler', libelle: 'Annuler', classe: 'bouton-fermer' }],
      });
      if (v === 'annuler') continue;
      if (v === 'nouvelle') { await nouvelleFiche(champs, defauts, cleLog, pdfGarde, fic.name); continue; }
      await stock.enregistrerLog(cleLog, pdfGarde, fic.name);
      appliquerLog(cible, champs, defauts, cleLog, purs);
      cible.logNom = fic.name;
      cible.avionLog = carnet.texteAvion(defauts.avion); // v1.47
      await enregistrer(cible);
      misesAJour.push(cible);
    } catch (e) {
      erreurs.push(`${fic.name} : lecture impossible (${e && e.message ? e.message : e})`);
    }
  }
  await trierEtNumeroter();
  // Valeurs des FDM sur les fiches du jour : toutes les fiches de la date pour une FDM importée maintenant,
  // seulement les nouvelles fiches pour une FDM déjà là (log importé après la FDM).
  // F72 : FDM remplacée : valeurs remises seulement là où rien n'a été corrigé à la main (sans question).
  const dates = new Set([...fdmsImportees.map((x) => x.date), ...[...fdmsRemplacees].map((x) => x.date), ...ajoutees.map((f) => f.date)]);
  for (const date of dates) {
    const fdm = fdmDuJour(date);
    if (!fdm) continue;
    const cibles = fdmsImportees.includes(fdm) || fdmsRemplacees.has(fdm) ? null : new Set(ajoutees);
    await reporterFdm(fdm, cibles, false, fdmsRemplacees.has(fdm));
  }
  for (const u of fuelsEnAttente) {
    const r = await rangerFuel(u);
    if (r === 'remplace') remplaces.push(`${texteFuel(u)} remplacé`); else if (r) docsImportes.push(texteFuel(u));
  }
  // Log importé après les FUEL : deux FUEL possibles pour un même côté d'une nouvelle fiche → on demande.
  for (const f of ajoutees) for (const cote of ['depart', 'arrivee']) await departagerFuels(f, cote);
  // L'ancien PDF d'une fiche mise à jour (ou d'une FDM, FLYOPS, FUEL remplacé) n'est plus utilisé : retiré.
  if (misesAJour.length || fdmsImportees.length || docsImportes.length || diversImportes.length || remplaces.length) { try { await stock.nettoyerLogs(); } catch (_) { /* rien à nettoyer */ } }
  notesUI.changementDeFiche();
  const montree = ajoutees[0] || misesAJour[0];
  if (montree) { index = fiches.indexOf(montree); recap = false; }
  afficher();
  const parties = [];
  if (ajoutees.length) parties.push(`${ajoutees.length} log(s) importé(s).`);
  for (const x of fdmsImportees) {
    const n = fiches.filter((f) => f.date === x.date).length;
    parties.push(`FDM ${x.fdm} du ${x.date} importée${n ? '' : ' (aucune fiche de ce jour pour l’instant)'}.`);
  }
  if (docsImportes.length) parties.push(`Importé : ${docsImportes.join(' ; ')}.`);
  if (diversImportes.length) parties.push(`DIVERS : ${diversImportes.join(', ')}.`);
  if (resume) parties.length = 0;
  if (remplaces.length) parties.push(`${remplaces.join(' ; ')}.`.replace(/^./, (c) => c.toUpperCase()));
  if (ignores.length) parties.push(`${ignores.join(' ; ')}.`);
  parties.push(...missionsImportees);
  if (missionsImportees.length && !$('dlg-archives').hidden) majListeArchives();
  if (misesAJour.length) parties.push(`Fiche mise à jour : ${misesAJour.map((f) => etiquette(f)).join(', ')}.`);
  const incompletes = ajoutees.filter((f) => manquants(f).length);
  if (incompletes.length) parties.push(`Champs à taper : ${incompletes.map((f) => `${etiquette(f)} (${manquants(f).map((k) => champ(k).libelle).join(', ')})`).join(' ; ')}.`);
  const docsDeja = dejaImportes.filter((x) => /^(FDM|FLYOPS|FUEL|GENDEC|CREW|DIVERS|W&B) /.test(x));
  const logsDeja = dejaImportes.filter((x) => !docsDeja.includes(x));
  if (logsDeja.length) parties.push(`Log déjà importé : ${logsDeja.join(', ')}.`);
  if (docsDeja.length && !resume) parties.push(`Déjà importé : ${docsDeja.join(', ')}.`);
  if (erreurs.length) parties.push(erreurs.join(' ; ') + '.');
  // F128 : conflits d'horaires prévus créés ou révélés par l'import (dans le même message)
  const conflits = conflitsActuels();
  const nouveauConflit = conflits.some((c) => !conflitsAvant.has(cleConflit(c)));
  if (nouveauConflit) parties.push(`${conflits.length === 1 ? '' : 'Horaires prévus qui se chevauchent : '}${conflits.map(texteConflit).join(' ; ')}.`);
  const r = resume && resume({ erreurs, ignores });
  if (r) { parties.unshift(...r.parties); if (r.alerte && !erreurs.length) { message(parties.join(' '), 'alerte'); return; } }
  if (!parties.length) { afficherMessageFiche(); return; }
  message(parties.join(' '), erreurs.length ? 'erreur' : incompletes.length || nouveauConflit ? 'alerte' : 'info', erreurs.length || incompletes.length || nouveauConflit ? 0 : 6000);
}

// ---------- F42 : FLYOPS et FUEL ----------
async function supprimerDoc(d) {
  flyops = flyops.filter((x) => x.id !== d.id);
  fuels = fuels.filter((x) => x.id !== d.id);
  pagesVol = pagesVol.filter((x) => x.id !== d.id);
  wbs = wbs.filter((x) => x.id !== d.id);
  divers = divers.filter((x) => x.id !== d.id);
  synchro.noterSuppression(d); // avant d'effacer (v1.46)
  await stock.supprimerFiche(d.id);
}
const nomCote = (cote) => (cote === 'depart' ? 'départ' : 'arrivée');
const leCote = (cote) => (cote === 'depart' ? 'le départ' : 'l’arrivée');
const texteFuel = (u) => `FUEL ${u.oaci} (${[u.eta && `ETA ${texteHeure(u.eta)}`, u.etd && `ETD ${texteHeure(u.etd)}`].filter(Boolean).join(', ')})`;
// Range un FUEL lu : même escale et mêmes ETA/ETD → remplacement après confirmation ; un autre FUEL déjà rattaché
// au même côté d'une même fiche → on demande ; aucun départ ni arrivée à moins de 3 h alors que des étapes de
// cette escale existent autour de ces jours → on demande s'il faut le garder. Aucune fiche encore : gardé, rattaché quand la fiche arrivera.
async function rangerFuel(u) {
  const { octets, ...rec } = u;
  // F72 : même escale et même ETA ou même ETD = même FUEL (contenu changé) : remplacé sans question.
  const meme = fuels.find((x) => x.id === rec.id)
    || fuels.find((x) => x.oaci === rec.oaci && ((rec.eta && x.eta === rec.eta) || (rec.etd && x.etd === rec.etd)));
  if (meme && meme.id !== rec.id) await supprimerDoc(meme);
  const autres = fuels.filter((x) => x.id !== rec.id);
  const usages = usagesFuel(rec, fiches);
  for (const { fiche, cote } of usages) {
    const deja = fuelsPour(fiche, cote, autres).map((x) => x.fuel);
    for (const a of deja) {
      if (!fuels.includes(a)) continue; // déjà retiré
      const ok = await confirmer(`Deux FUEL pour ${leCote(cote)} de ${etiquette(fiche)} du ${fiche.date}`,
        `Déjà : ${texteFuel(a)}. Nouveau : ${texteFuel(rec)}. Remplacer l’ancien par le nouveau ?`, 'Oui', 'Fermer');
      if (!ok) return false;
      await supprimerDoc(a);
    }
  }
  // Des étapes partent de / arrivent à cette escale autour de ces jours, mais aucune à moins de 3 h.
  if (!usages.length) {
    if (etapesProches(rec, fiches).length && !await confirmer(`${texteFuel(rec)} : aucun vol ne correspond`, `Aucun départ ni arrivée à ${rec.oaci} à moins de 3 h de ces heures. Le garder quand même ?`, 'Oui', 'Fermer')) return false;
  }
  await stock.enregistrerLog(rec.log, octets, rec.nom);
  if (meme) rec.cree = meme.cree;
  fuels = [...fuels.filter((x) => x.id !== rec.id), rec];
  await enregistrer(rec);
  return meme ? 'remplace' : true;
}
// Plusieurs FUEL possibles pour un même côté d'une fiche (log importé après eux) : on demande lequel garder.
async function departagerFuels(f, cote) {
  const cands = fuelsPour(f, cote, fuels).map((x) => x.fuel);
  if (cands.length < 2) return;
  const v = await choisir(`Deux FUEL pour ${leCote(cote)} de ${etiquette(f)} du ${f.date}`, 'Lequel garder ? L’autre sera retiré.', {
    boutons: cands.map((u, i) => ({ v: u.id, libelle: texteFuel(u), classe: i ? '' : 'principal' })),
  });
  for (const u of cands) if (u.id !== v) await supprimerDoc(u);
}
// Visionneuse sans « Actualiser Fiche » (rien n'est reporté de ces documents).
async function voirPdf(octets, titre, options) {
  wb.libererMemoire(octets.length); // v1.53 (F155)
  return ouvrirVisionneuse(await pdfjs(), octets, titre, options);
}
// v1.53 (F155) : Weight & Balance avec toutes les étapes de la même FDM, dans l'ordre, telles qu'envoyées à la synchro.
async function ouvrirCentrage() {
  await notesUI.fermerEditeur();
  const f = ficheCourante(), numero = (x) => String((x && x.fdm) || '').trim();
  if (!numero(f)) { message('Pas de FDM pour cette étape', 'alerte', 5000); return; }
  etapeCentrage = f.id;
  // Relues dans le magasin : exactement ce que la synchro envoie
  const envoi = await Promise.all(fiches.filter((x) => numero(x) === numero(f)).map(async (x) => (await stock.lireFiche(x.id).catch(() => null)) || x));
  departWb = recap ? (envoi[0] || f).id : f.id; // depuis le Récapitulatif, Weight & Balance ouvre la première étape
  await wb.ouvrirPanneau({ fdm: numero(f), ouvrirId: recap ? null : f.id, fiches: envoi });
}
let etapeCentrage = '', departWb = '';
// Au retour : même étape, même si la synchro a ajouté ou retiré des fiches pendant ce temps.
// v1.55 (F159) : autre étape choisie dans Weight & Balance (idWb) : c'est elle qui s'affiche, si elle est dans la mission.
function retourCentrage(erreur, idWb) {
  const choisie = idWb && idWb !== departWb ? fiches.findIndex((x) => x.id === idWb) : -1;
  const i = fiches.findIndex((x) => x.id === etapeCentrage);
  if (choisie >= 0) allerA(choisie);
  else if (i >= 0 && i !== index) { index = i; afficher(); }
  window.scrollTo(0, 0);
  if (erreur) message(`Weight & Balance : ${erreur}`, 'erreur', 10000);
}
async function ouvrirDocument(d, titre) {
  await notesUI.fermerEditeur();
  let enreg = null;
  try { enreg = await lirePdf(d.log); } catch (_) { enreg = null; }
  if (!enreg) { message('PDF pas encore sur cet appareil : il arrive avec la synchro.', 'alerte', 6000); return; }
  const octets = new Uint8Array(enreg.octets);
  const nom = nomPdf(enreg, d.nom || `${titre}.pdf`);
  try {
    await voirPdf(octets, titre, { partager: () => partagerOrigine(octets, nom) });
  } catch (e) {
    message(`Affichage impossible : ${e && e.message ? e.message : e}`, 'erreur');
  }
}
// ---------- v1.13 (F49, F51) : GENDEC et CREW MANIFEST, une page par étape ----------
const estPdf = (o) => { const t = new TextDecoder('latin1').decode(o.subarray(0, 1024)); return t.includes('%PDF-'); };
const LIB_PAGE = { gendec: 'GENDEC', crew: 'CREW' };
const texteDate = (d) => d.replace(/\//g, '-');
const textePageVol = (x) => `${LIB_PAGE[x.type]} ${x.dep}-${x.arr} du ${x.date}`;
// Une page seule dans un nouveau PDF (Partager n'envoie que cette page).
async function extrairePage(octets, page) {
  const { PDFDocument } = window.PDFLib;
  const src = await PDFDocument.load(octets, { updateMetadata: false });
  const doc = await PDFDocument.create({ updateMetadata: false });
  const [p] = await doc.copyPages(src, [page - 1]);
  doc.addPage(p);
  return doc.save();
}
// Range les pages lues : n = rang de l'étape (même jour, même départ, même arrivée) dans le fichier. Même étape déjà
// là avec une autre page → remplacement après une confirmation simple. Rien n'est reporté sur la fiche, rien n'est lu
// d'autre que date, départ, arrivée (pas de nom d'équipage).
async function rangerPagesVol(type, pages, octets, cleOrig, source) {
  const out = [];
  const vus = {};
  for (const x of pages) {
    const k = `${x.date}|${x.dep}|${x.arr}`;
    const rang = vus[k] = (vus[k] || 0) + 1;
    const id = idPageVol(type, x, rang);
    const rec = { id, type, date: x.date, dep: x.dep, arr: x.arr, rang, orig: cleOrig, page: x.page, source, nom: `${LIB_PAGE[type]} ${x.dep}-${x.arr} ${texteDate(x.date)}.pdf` };
    const ancien = pagesVol.find((y) => y.id === id);
    if (ancien && ancien.orig === cleOrig && ancien.page === x.page) { out.push({ deja: true, texte: textePageVol(rec) }); continue; }
    // F72 : nouvelle version de la page de cette étape : remplace l'ancienne (sans question).
    const une = new Uint8Array(await extrairePage(octets.slice(), x.page));
    rec.log = await stock.empreinte(une);
    rec.cree = ancien ? ancien.cree : Date.now() + out.length;
    await stock.enregistrerLog(rec.log, une, rec.nom);
    pagesVol = [...pagesVol.filter((y) => y.id !== id), rec];
    await enregistrer(rec);
    out.push(ancien ? { remplace: true, texte: `${LIB_PAGE[type]} ${x.dep}-${x.arr} du ${jourMois(x.date)} ${type === 'crew' ? 'remplacé' : 'remplacée'}` } : { texte: textePageVol(rec) });
  }
  return out;
}
async function ouvrirPageVol(type) {
  const d = pageVolDe(type, ficheCourante());
  if (d) await ouvrirDocument(d, `${LIB_PAGE[type]} ${d.dep}-${d.arr} — ${d.date}`);
}

// ---------- v1.13 (F50) : DIVERS ----------
function rendreDivers() {
  const f = ficheCourante();
  const ul = $('divers-liste');
  ul.replaceChildren();
  for (const d of diversDe(f)) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'divers-ouvrir'; b.textContent = d.nom;
    b.addEventListener('click', async () => { $('dlg-divers').hidden = true; await ouvrirDocument(d, d.nom); });
    const s = document.createElement('button');
    s.type = 'button'; s.className = 'divers-supprimer'; s.title = `Supprimer ${d.nom}`; s.setAttribute('aria-label', `Supprimer ${d.nom}`);
    s.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    s.addEventListener('click', () => supprimerDivers(d));
    li.append(b, s);
    ul.appendChild(li);
  }
  return ul.children.length;
}
async function ouvrirDivers() {
  if (!ficheCourante()) return;
  await notesUI.fermerEditeur();
  if (rendreDivers()) $('dlg-divers').hidden = false;
}
// « Pour cette étape seulement » : masqué sur cette fiche ; masqué partout → supprimé. « Pour toutes les étapes » :
// supprimé partout (aussi sur les autres appareils, par la synchro).
async function supprimerDivers(d) {
  const f = ficheCourante();
  const v = await choisir(`Supprimer « ${d.nom} »`, '', {
    boutons: [
      { v: 'etape', libelle: 'Pour cette étape seulement' },
      { v: 'toutes', libelle: 'Pour toutes les étapes', classe: 'danger' },
      { v: 'fermer', libelle: 'Fermer', classe: 'bouton-fermer' },
    ],
  });
  if (v === 'fermer' || !f) return;
  if (v === 'etape') d.masques = [...new Set([...(d.masques || []), f.id])];
  if (v === 'toutes' || fiches.every((x) => d.masques.includes(x.id))) {
    await supprimerDoc(d);
    try { await stock.nettoyerLogs(); } catch (_) { /* rien à nettoyer */ }
  } else await enregistrer(d);
  afficher();
  if (!rendreDivers()) $('dlg-divers').hidden = true;
}

async function ouvrirFlyops() {
  const f = ficheCourante();
  const d = f && flyopsDuJour(f.date);
  if (d) await ouvrirDocument(d, `FLYOPS ${d.book} V${d.version}`);
}
// Bouton FUEL : petit choix « Départ XXXX » / « Arrivée YYYY » (grisé s'il n'y a pas de document) + « Fermer ».
async function choisirFuel() {
  const f = ficheCourante();
  if (!f) return;
  const dep = fuelDe(f, 'depart');
  const arr = fuelDe(f, 'arrivee');
  if (!dep && !arr) return;
  const v = await choisir('FUEL', '', {
    boutons: [
      { v: 'depart', libelle: `Départ ${f.dep || ''}`.trim(), classe: 'bouton-fuel', desactive: !dep },
      { v: 'arrivee', libelle: `Arrivée ${f.arr || ''}`.trim(), classe: 'bouton-fuel', desactive: !arr },
      { v: 'fermer', libelle: 'Fermer', classe: 'bouton-fermer' },
    ],
  });
  const u = v === 'depart' ? dep : v === 'arrivee' ? arr : null;
  if (u) await ouvrirDocument(u, `${texteFuel(u)} — ${nomCote(v)} ${etiquette(f)}`);
}

// F37, F40 : numéro de FDM, numéro d'étape, copilote et indicatif reportés sur les fiches du jour de la FDM.
// cibles : fiches à remplir (null = toutes celles du jour). forcer : « Actualiser Fiche » de la visionneuse FDM
// (les valeurs tapées à la main sont remplacées sans autre question) ; sinon une valeur tapée à la main et
// différente n'est remplacée qu'après une confirmation simple.
const LIBELLES_FDM = { fdm: 'FDM', etape: 'étape', indicatif: 'indicatif', copi: 'copilote' };
async function reporterFdm(fdm, cibles = null, forcer = false, garderMainAuto = false) {
  const duJour = fiches.filter((f) => f.date === fdm.date);
  const valeurs = valeursFdm(fdm, duJour).filter((v) => !cibles || cibles.has(v.fiche));
  if (!valeurs.length) return 0;
  let garderMain = garderMainAuto;
  if (!forcer && !garderMainAuto) {
    const conflits = conflitsFdm(valeurs);
    if (conflits.length) {
      const detail = conflits.map((c) => `${etiquette(c.fiche)} : ${LIBELLES_FDM[c.cle]} ${c.avant} → ${c.apres}`).join(' ; ');
      garderMain = !await confirmer('Remplacer les valeurs tapées à la main par celles de la FDM ?', detail, 'Oui', 'Fermer');
    }
  }
  const changees = appliquerFdm(valeurs, { garderMain, initCarnet: (f) => carnetDe(f) });
  trier();
  const renumerotees = numeroterEtapes(fiches);
  for (const f of new Set([...changees, ...renumerotees])) await enregistrer(f);
  return changees.length;
}

// ---------- v1.43 : équipage des FDM importées avant cette version ----------
// La FDM est relue une fois dans son PDF gardé ; seul « equipage » est rempli (FDM et fiches du jour), sans question.
// apresTour : appelé juste après un tour de synchro réussi : les fiches sont à jour, une vieille copie ne peut donc pas
// écraser une version plus récente du NAS. Sans NAS connecté : gardé ici SANS nouvelle date de modification, et la
// liste (CLE_EQUIPAGES) part après la première synchro réussie.
const CLE_EQUIPAGES = 'fsv-equipages-a-envoyer';
const fdmsIllisibles = new Set(); // pas de nouvel essai avant le prochain démarrage
let relectureEnCours = false;
async function relireEquipages(apresTour) {
  const pasMaintenant = () => consultation || rechargementEnAttente || notesUI.enEdition();
  if (relectureEnCours || pasMaintenant()) return;
  relectureEnCours = true;
  try {
    let attente = [];
    try { attente = JSON.parse(localStorage.getItem(CLE_EQUIPAGES) || '[]'); } catch (_) { attente = []; }
    const garder = async (x) => {
      if (consultation || !(fiches.includes(x) || fdms.includes(x))) return; // supprimée ou remplacée entre-temps
      if (apresTour) { await enregistrerAuto(x); return; }
      attente = [...new Set([...attente, x.id])];
      try { localStorage.setItem(CLE_EQUIPAGES, JSON.stringify(attente)); } catch (_) { /* plein */ }
      await stock.enregistrerFiche(x);
    };
    for (const fdm of [...fdms]) {
      const aLire = !equipageLu(fdm);
      if (aLire) {
        if (fdmsIllisibles.has(fdm.log)) continue;
        const enreg = await stock.lireLog(fdm.log).catch(() => null);
        if (!enreg) continue; // PDF pas encore arrivé : prochain tour
        let relue = null;
        try { relue = lireFdm(await lireElementsPdf(await pdfjs(), new Uint8Array(enreg.octets.slice(0)))); } catch (_) { relue = null; }
        if (!relue) { fdmsIllisibles.add(fdm.log); continue; }
        if (pasMaintenant() || !fdms.includes(fdm)) return;
        completerEquipage(fdm, relue);
      }
      const changees = poserEquipages(fdm, fiches.filter((f) => f.date === fdm.date), aLire);
      for (const x of aLire ? [fdm, ...changees] : changees) await garder(x);
    }
    if (apresTour && attente.length) {
      for (const x of [...fdms, ...fiches].filter((y) => attente.includes(y.id))) await garder(x);
      localStorage.removeItem(CLE_EQUIPAGES);
    }
  } finally { relectureEnCours = false; }
}

// ---------- v1.45 : carburants affichés des fiches existantes ----------
// Appelé SEULEMENT après un tour de synchro réussi (même raison que l'équipage) : une vieille copie n'écrase jamais une
// fiche plus récente. Fiches d'avant la v1.45, ou modifiées ailleurs par une version plus ancienne. Rien n'est enregistré
// (ni « maj » avancé) si les trois valeurs sont déjà bonnes.
// v1.47 : au même moment, valeurs par défaut de config, psc (PNC de la FDM du jour s'il y en a une) et refuelling.
function pscFdmDe(f) {
  const fdm = fdmDuJour(f.date);
  const v = fdm && valeursFdm(fdm, fiches.filter((x) => x.date === f.date)).find((x) => x.fiche === f);
  if (!fdm) return (f.equipage || '').split('/').slice(2, 4).join(' / '); // FDM retirée depuis : ce qui suit CDB et PIL
  return (v && v.psc) || '';
}
// Appareil de l'en-tête du log, relu une fois dans le PDF gardé (fiches d'avant la v1.47). → undefined : PDF pas encore arrivé.
const avionsLus = new Map(); // log → « M78 » ou ''
async function avionDuLog(f) {
  if (!f.log) return '';
  if (!avionsLus.has(f.log)) {
    const enreg = await stock.lireLog(f.log).catch(() => null);
    if (!enreg) return undefined;
    let a = '';
    try { a = carnet.texteAvion(analyserLog(await lireElementsPdf(await pdfjs(), new Uint8Array(enreg.octets.slice(0)))).defauts.avion); } catch (_) { a = ''; }
    avionsLus.set(f.log, a);
  }
  return avionsLus.get(f.log);
}
// Ancienne fiche dont on ouvre le volet (ou qu'on envoie) avant d'être complétée : en-tête du log lu tout de suite.
async function lireAvionLog(f) {
  if (f.avionLog !== undefined || consultation) return;
  const a = await avionDuLog(f);
  if (a !== undefined) f.avionLog = a;
}
async function completerAffiches() {
  for (const f of [...fiches]) {
    const avionLog = f.avionLog === undefined ? await avionDuLog(f) : f.avionLog;
    if (consultation || rechargementEnAttente || notesUI.enEdition()) return; // au prochain tour
    if (!fiches.includes(f)) continue;
    let avion = false;
    if (f.avionLog === undefined && avionLog !== undefined) { f.avionLog = avionLog; avion = true; }
    if (f.avion === undefined) f.avion = ''; // calculé juste après (PDF introuvable même après la synchro : comme sans log)
    if (carnet.majAvion(fiches, f)) avion = true;
    const affiches = poserAffiches(f);
    const defauts = poserDefauts(f, f.psc === undefined ? pscFdmDe(f) : ''); // v1.47
    if (affiches || defauts || avion) await enregistrerAuto(f);
  }
}

// ---------- LOG et FDM : PDF d'origine dans la visionneuse ----------
// F41 : « Partager » = feuille de partage du système avec le PDF d'origine (son nom de fichier d'origine) ;
// sans partage de fichiers, sur PC (F99) ou partage en échec : téléchargement. Partage annulé : aucun message.
function telechargerOctets(octets, nom) {
  const url = URL.createObjectURL(new Blob([octets], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url; a.download = nom;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
// v1.25 (F99) : la feuille de partage seulement sur iPad, iPhone et téléphone (Android) ; sur PC (Windows, Mac, Linux)
// elle peut s'ouvrir vide (« Essayez à nouveau ») : téléchargement direct. (iPadOS se présente comme un Mac : écran tactile.)
function partageMobile(nav = navigator) {
  if (nav.userAgentData && typeof nav.userAgentData.mobile === 'boolean' && nav.userAgentData.mobile) return true;
  const ua = nav.userAgent || '';
  return /iPhone|iPad|iPod|Android/i.test(ua) || (/Macintosh/.test(ua) && (nav.maxTouchPoints || 0) > 1);
}
async function partagerOrigine(octets, nom) {
  const fichier = new File([octets], nom, { type: 'application/pdf' });
  if (partageMobile() && navigator.share && navigator.canShare && navigator.canShare({ files: [fichier] })) {
    try { await navigator.share({ files: [fichier] }); return; } catch (e) {
      if (e && e.name === 'AbortError') return; // partage annulé : rien à dire
    }
  }
  telechargerOctets(octets, nom);
}
const nomPdf = (enreg, repli) => (enreg && enreg.nom) || repli;

async function ouvrirLog() {
  const f = ficheCourante();
  if (!f) return;
  if (!f.log) { message('Log non conservé : réimporte-le', 'alerte', 6000); return; }
  await notesUI.fermerEditeur();
  let enreg = null;
  try { enreg = await lirePdf(f.log); } catch (_) { enreg = null; }
  if (!enreg) { message('Log non conservé : réimporte-le', 'alerte', 6000); return; }
  const octets = new Uint8Array(enreg.octets);
  const nom = nomPdf(enreg, f.logNom || `log-${f.dep || 'depart'}-${f.arr || 'arrivee'}.pdf`);
  try {
    await voirPdf(octets, `Log ${etiquette(f)}${f.date ? ` — ${f.date}` : ''}`, {
      partager: () => partagerOrigine(octets, nom),
      actualiser: () => actualiserAvecLog(f, octets),
    });
  } catch (e) {
    message(`Affichage du log impossible : ${e && e.message ? e.message : e}`, 'erreur');
  }
}

// F38 : « Actualiser Fiche » (visionneuse LOG) : la fiche reprend TOUTES les valeurs lues dans le log (mes
// corrections de ces valeurs sont annulées) : date, OACI, indicatif (sauf s'il vient de la FDM), ALT, FL, Nm, temps,
// heures, carburants prévus, mini décollage par défaut ; le Δ suit. PAX, FRET, SLOT, cases jaunes et vertes, FDM,
// numéro d'étape, notes et Carnet de vol ne changent pas.
async function actualiserAvecLog(f, octets) {
  if (!await confirmer('Actualiser la fiche avec le log ?', '', 'Oui', 'Fermer')) return;
  const { champs, defauts } = analyserLog(await lireElementsPdf(await pdfjs(), octets.slice()));
  preparerCarburants(f); // F141
  f.valeursLog = valeursDuLog(preparerLog({ ...champs }), defauts); // F127
  f.avionLog = carnet.texteAvion(defauts.avion); // v1.47
  const conflitsAvant = clesConflits(); // F128
  preparerLog(champs, f);
  if (champs.eta) f.etaManuelle = false;
  for (const k of CHAMPS_LOG) {
    if (CHAMPS_DEGAGEMENTS.includes(k) && f.altManuel && f.altManuel[k]) continue; // v1.27 (F104) : tapé à la main : gardé
    if (k === 'fuelLdg' && f.fuelLdgMode === 'main') continue; // v1.44 (F141) : tapé à la main : gardé
    if (!champs[k] && !CHAMPS_FACULTATIFS.includes(k)) continue; // v1.27 : 2e ligne de dégagement absente du log : effacée
    // F98 : l'indicatif de la FDM ou tapé à la main reste (priorité : main, FDM, log « as MILANxx », coque « as Mnn »)
    if (k === 'indicatif') { if (f.indicatifSource === 'fdm' || (f.indicatifSource === 'main' && f.indicatif)) continue; f.indicatifSource = 'log'; }
    f[k] = champs[k] ?? '';
  }
  for (const k of ['miniKg', 'miniCode']) if (defauts[k]) { f[k] = defauts[k]; f[`${k}Auto`] = true; }
  await enregistrer(f);
  await trierEtNumeroter();
  index = Math.max(0, fiches.indexOf(f));
  await fermerVisionneuse();
  afficher();
  message('Fiche actualisée avec le log.', 'info', 5000);
  signalerConflits(conflitsAvant); // F128
}

async function ouvrirFdm() {
  const f = ficheCourante();
  const fdm = f && fdmDuJour(f.date);
  if (!fdm) return;
  await notesUI.fermerEditeur();
  let enreg = null;
  try { enreg = await lirePdf(fdm.log); } catch (_) { enreg = null; }
  if (!enreg) { message('PDF de la FDM pas encore sur cet appareil : il arrive avec la synchro.', 'alerte', 6000); return; }
  const octets = new Uint8Array(enreg.octets);
  const nom = nomPdf(enreg, fdm.nom || `FDM-${fdm.fdm.replace('/', '-')}.pdf`);
  try {
    await voirPdf(octets, `FDM ${fdm.fdm} — ${fdm.date}`, {
      partager: () => partagerOrigine(octets, nom),
      actualiser: () => actualiserAvecFdm(fdm, octets),
    });
  } catch (e) {
    message(`Affichage de la FDM impossible : ${e && e.message ? e.message : e}`, 'erreur');
  }
}

// F38 : « Actualiser Fiche » (visionneuse FDM) : numéro FDM, n° d'étape, copilote et indicatif remis d'après la FDM
// sur toutes les fiches de ce jour.
async function actualiserAvecFdm(fdm, octets) {
  if (!await confirmer('Actualiser les fiches avec la FDM ?', '', 'Oui', 'Fermer')) return;
  const id = ficheCourante() && ficheCourante().id;
  if (!equipageLu(fdm)) { // v1.43 : FDM importée avant : équipage relu dans le PDF ouvert
    const relue = lireFdm(await lireElementsPdf(await pdfjs(), octets.slice()));
    if (relue) { completerEquipage(fdm, relue); await enregistrer(fdm); }
  }
  await reporterFdm(fdm, null, true);
  index = Math.max(0, fiches.findIndex((x) => x.id === id));
  await fermerVisionneuse();
  afficher();
  message(`Fiches du ${fdm.date} actualisées avec la FDM ${fdm.fdm}.`, 'info', 5000);
}

// ---------- PDF à imprimer ----------
async function creerPdf() {
  if (!fiches.length) return;
  await notesUI.fermerEditeur();
  message('Création du PDF…');
  try {
    const modele = await lireOctets('modele/modele.pdf');
    const octets = await genererPdf({ PDFLib: window.PDFLib, fontkit: window.fontkit, modele, fiches, lireOctets });
    const d = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(fiches[0].date || '');
    const nom = `fiche-suivi-vol${d ? `-${d[3]}-${d[2]}-${d[1]}` : ''}.pdf`;
    pdfPret = { octets, nom };
    const feuilles = Math.ceil(fiches.length / 2);
    $('pdf-texte').textContent = `${fiches.length} fiche(s) sur ${feuilles} feuille(s) A4 paysage. Choisissez « Partager / Imprimer » (Imprimer, Enregistrer dans Fichiers…) ou « Télécharger ».`;
    const fichier = new File([octets], nom, { type: 'application/pdf' });
    $('pdf-partager').hidden = !(navigator.canShare && navigator.canShare({ files: [fichier] }));
    $('dlg-pdf').hidden = false;
    afficherMessageFiche();
  } catch (e) {
    message(`Création du PDF impossible : ${e && e.message ? e.message : e}`, 'erreur');
  }
}

async function partagerPdf() {
  if (!pdfPret) return;
  const fichier = new File([pdfPret.octets], pdfPret.nom, { type: 'application/pdf' });
  try {
    await navigator.share({ files: [fichier], title: 'Fiche Suivi Vol' });
    $('dlg-pdf').hidden = true;
  } catch (e) {
    if (e && e.name === 'AbortError') return; // partage annulé par l'utilisateur
    telechargerPdf();
  }
}

function telechargerPdf() {
  if (!pdfPret) return;
  const url = URL.createObjectURL(new Blob([pdfPret.octets], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url; a.download = pdfPret.nom;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  $('dlg-pdf').hidden = true;
}

// ---------- Carnet de vol ----------
const dateCourte = (iso) => {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} à ${p(d.getHours())}:${p(d.getMinutes())}`;
};

function majMarqueCarnet() {
  const f = ficheCourante();
  const m = $('marque-carnet');
  if (f && f.carnet && f.carnet.envoyeLe) {
    m.textContent = `Carnet : ${f.carnet.remplace ? 'remplacé' : 'envoyé'} le ${dateCourte(f.carnet.envoyeLe)}`;
    m.hidden = false;
  } else m.hidden = true;
}

let envoiEnCours = false;
let missionChoisieIndex = -1;

function majChoix(id, valeur) {
  $(id).querySelectorAll('button').forEach((b) => b.classList.toggle('actif', b.dataset.v === valeur));
}

function etatCarnet(texte, genre = '') {
  const e = $('carnet-etat');
  e.textContent = texte;
  e.className = 'carnet-etat' + (genre ? ' ' + genre : '');
}

function majVoletCarnet() {
  const f = ficheCourante();
  if (!f) return;
  const c = carnetDe(f);
  $('carnet-vol-titre').textContent = `${etiquette(f)}${f.date ? ' du ' + f.date : ''}`;
  if (document.activeElement !== $('carnet-avion')) $('carnet-avion').value = carnet.normaliserAvion(c.avion);
  if (document.activeElement !== $('carnet-copi')) $('carnet-copi').value = c.copi || '';
  // v1.47 (F145, F146)
  const configs = carnet.configsPour(c.avion), sel = $('carnet-config');
  if ([...sel.options].map((o) => o.value).join('|') !== configs.join('|')) sel.replaceChildren(...configs.map((v) => new Option(v, v)));
  sel.value = configs.includes(f.config) ? f.config : 'Pax';
  if (document.activeElement !== $('carnet-psc')) $('carnet-psc').value = f.psc || '';
  majChoix('carnet-fonction', c.fonction);
  majChoix('carnet-regles', c.regles);
  majChoix('carnet-heures', c.heures === 'LOC' ? 'LOC' : 'UTC'); // F103
  if (document.activeElement !== $('carnet-approches')) $('carnet-approches').value = c.approches;
  if (document.activeElement !== $('carnet-atterrissages')) $('carnet-atterrissages').value = c.atterrissages;
  if (document.activeElement !== $('carnet-mission')) $('carnet-mission').value = c.mission || '';
  document.querySelectorAll('#carnet-frais button').forEach((b) => b.setAttribute('aria-checked', String(c.frais === b.dataset.v))); // F100
  const manque = carnet.manquesCarnet(f);
  const loc = carnet.problemeLoc(f); // F103 : heures LOC impossibles à convertir : pas d'envoi
  const acces = carnet.etatAcces();
  const sansReglages = acces !== 'ok';
  $('carnet-envoyer').disabled = envoiEnCours || manque.length > 0 || !!loc || sansReglages;
  if (!envoiEnCours && !$('carnet-etat').dataset.garde) {
    if (acces === 'sans-reglages') etatCarnet('Connectez-vous d’abord au NAS (menu ☰ → Réglages → Connexion).', 'alerte');
    else if (acces === 'refusee') etatCarnet(carnet.MESSAGE_CLE_REFUSEE, 'erreur');
    else if (acces === 'a-tester') etatCarnet(carnet.MESSAGE_A_TESTER, 'alerte');
    else if (manque.length) etatCarnet(`Il manque : ${manque.join(' ; ')}.`, 'alerte');
    else if (loc) etatCarnet(loc, 'alerte');
    else if (c.envoyeLe) etatCarnet(`${c.remplace ? 'Remplacé' : 'Envoyé'} au Carnet le ${dateCourte(c.envoyeLe)}. Un nouvel envoi remplace le vol.`, 'ok');
    else etatCarnet('Prêt à envoyer.');
  }
}

function majListeMissions() {
  const f = ficheCourante();
  const liste = carnet.lireMissions();
  const recherche = $('carnet-mission').value;
  const actuelle = f ? carnetDe(f).mission : '';
  const trouvees = carnet.filtrerMissions(liste.missions || [], recherche === actuelle && document.activeElement !== $('carnet-mission') ? '' : recherche);
  const boite = $('carnet-missions-liste');
  boite.replaceChildren();
  if (document.activeElement === $('carnet-mission') || recherche !== actuelle) {
    for (const m of trouvees.slice(0, 100)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = m;
      b.setAttribute('role', 'option');
      if (m === actuelle) b.classList.add('actif');
      b.addEventListener('pointerdown', (e) => e.preventDefault());
      b.addEventListener('click', () => choisirMission(m));
      boite.appendChild(b);
    }
  }
  const etat = $('carnet-missions-etat');
  if (liste.indisponible) etat.textContent = 'Liste des missions indisponible : tapez le libellé.';
  else if (liste.missions && liste.missions.length) etat.textContent = `${liste.missions.length} mission(s)${liste.majLe ? `, liste du ${dateCourte(liste.majLe) || liste.majLe}` : ''}.`;
  else etat.textContent = carnet.reglagesComplets() ? 'Aucune liste de missions pour l’instant : tapez le libellé.' : '';
}

async function choisirMission(m) {
  const f = ficheCourante();
  const c = carnetDe(f);
  c.mission = m;
  $('carnet-mission').value = m;
  $('carnet-mission').blur();
  carnet.memoriserDefauts(c);
  $('carnet-missions-liste').replaceChildren();
  majVoletCarnet();
  majListeMissions();
  await enregistrer(f);
  for (const g of carnet.propagerCarnet(fiches, fiches.indexOf(f), { mission: m })) await enregistrer(g);
}

async function ouvrirCarnet() {
  const f = ficheCourante();
  if (!f) return;
  await notesUI.fermerEditeur();
  await chargerTerrains().catch(() => {}); // F103 : fuseaux des terrains (heures LOC → UTC)
  await lireAvionLog(f); // v1.47
  carnetDe(f);
  carnet.proposerJ2(fiches, f); // F100 : lendemain d'un J.1 : J.2 proposé (modifiable)
  delete $('carnet-etat').dataset.garde;
  $('carnet-reessayer').hidden = true;
  $('dlg-carnet').hidden = false;
  majVoletCarnet();
  majListeMissions();
  await enregistrer(f);
  // Lecture de la liste des missions (si réseau)
  const r = await carnet.actualiserMissions();
  if (!$('dlg-carnet').hidden) majListeMissions();
  if (r.etat === 'refusee') message(carnet.MESSAGE_CLE_REFUSEE, 'erreur', 10000);
  else if (r.etat === 'indisponible') message(`Liste des missions indisponible.${r.message ? ' ' + r.message : ''}`, 'info', 5000);
}

async function champCarnetModifie(cle, valeur) {
  const f = ficheCourante();
  if (!f) return;
  const c = carnetDe(f);
  c[cle] = valeur;
  const recopie = cle === 'avion' ? {} : { [cle]: valeur }; // avion : même jour seulement, voir plus bas
  if (cle === 'regles') recopie.approches = c.approches = valeur === 'VFR' ? '0' : '1';
  if (['copi', 'mission'].includes(cle)) carnet.memoriserDefauts(c);
  if (cle === 'copi') c.copiManuel = valeur !== ''; // protégé contre la FDM (confirmation avant de le remplacer)
  const i = fiches.indexOf(f);
  const suivantes = new Set(carnet.propagerCarnet(fiches, i, recopie));
  if (cle === 'avion') {
    // v1.47 : numéro tapé : compte ici, et proposé aux étapes suivantes du même jour qui n'ont pas le leur ; effacé : le numéro
    // proposé revient (visible en quittant la case).
    c.avionChoisi = valeur !== '';
    if (!valeur) c.avion = carnet.avionPropose(fiches, f);
    const avant = f.config;
    carnet.majAvion(fiches, f);
    if (f.config !== avant) message(`« ${avant} » n’existe pas sur M${c.avion} : configuration remise à « Pax ».`, 'info', 5000);
    for (const g of fiches.slice(i + 1)) {
      if (g.date !== f.date) continue;
      if (valeur && g.carnet && !g.carnet.envoyeLe && g.carnet.avionChoisi === undefined) g.carnet.avionChoisi = false; // volet d'avant la v1.47
      if (carnet.majAvion(fiches, g)) suivantes.add(g);
    }
  }
  delete $('carnet-etat').dataset.garde;
  majVoletCarnet();
  await enregistrer(f);
  // Recopié sur les étapes suivantes (déjà ouvertes, pas encore envoyées) ; jamais sur les précédentes.
  for (const g of suivantes) await enregistrer(g);
}

// v1.47 (F145, F146) : configuration, PSC : dans la fiche (lus par Weight & Balance), jamais dans le vol envoyé au Carnet.
async function champFicheModifie(cle, valeur) {
  const f = ficheCourante();
  if (!f || consultation) return;
  f[cle] = valeur; f[`${cle}Manuel`] = true;
  const suivantes = carnet.propagerFiche(fiches, fiches.indexOf(f), cle, valeur);
  await enregistrer(f);
  for (const g of suivantes) await enregistrer(g);
}
let pscAvant = '';
function pscTape(e) {
  const inp = e.target;
  // 7e lettre tapée au milieu : refusée (rien d'autre ne bouge) ; au bout ou texte collé : la suite est laissée de côté
  if (inp.selectionStart < inp.value.length && carnet.pscPlein(inp.value)) {
    const p = Math.max(0, inp.selectionStart - (inp.value.length - pscAvant.length));
    inp.value = pscAvant; inp.setSelectionRange(p, p);
    return;
  }
  const brut = inp.value;
  const efface = brut.length < pscAvant.length;
  const v = carnet.formaterPsc(brut, efface);
  if (v !== brut) { // curseur : après le même nombre de lettres (et après le séparateur qui vient d'apparaître)
    const lettres = (t) => t.replace(/[^A-Za-zÀ-ÿ]/g, '').length;
    const tete = brut.slice(0, inp.selectionStart ?? brut.length), n = lettres(tete);
    let p = 0;
    for (let vus = 0; p < v.length && vus < n; p++) if (/[A-Z]/.test(v[p])) vus++;
    if (!efface && /[\s/]$/.test(tete) && v.startsWith(' / ', p)) p += 3;
    inp.value = v;
    inp.setSelectionRange(p, p);
  }
  pscAvant = v;
  const psc = v.replace(/ \/ $/, '');
  const f = ficheCourante();
  if (f && psc !== (f.psc || '')) champFicheModifie('psc', psc);
}

// F100 : case de frais d'escale touchée : une seule case ; recopiée aux étapes du même jour pas encore envoyées ; J.2 proposé le lendemain.
async function fraisCarnetModifie(t) {
  const f = ficheCourante();
  if (!f) return;
  carnetDe(f);
  const autres = carnet.choisirFrais(fiches, fiches.indexOf(f), t, carnetDe);
  delete $('carnet-etat').dataset.garde;
  majVoletCarnet();
  await enregistrer(f);
  for (const g of autres) await enregistrer(g);
}

function fermerCarnet() {
  $('dlg-carnet').hidden = true;
  $('carnet-missions-liste').replaceChildren();
}

// v1.29 (F119) : dépôt d'UNE étape au Carnet, commun à l'envoi à l'unité (panneau) et à l'envoi groupé (Récapitulatif) :
// vol construit avec les valeurs du panneau de l'étape (conversion LOC comprise), même dépôt, même marque « envoyé ».
// Renvoie le résultat de carnet.envoyerVol, ou { etat: 'saute', manque, erreur, message } si le vol ne peut pas être construit.
async function deposerEtape(f) {
  const { vol, manque, erreur } = carnet.construireVol(f);
  if (!vol) return { etat: 'saute', manque: manque || [], erreur, message: erreur || `Il manque : ${(manque || []).join(' ; ')}.` };
  const r = await carnet.envoyerVol(vol);
  if (r.etat === 'envoye') {
    const c = carnetDe(f);
    c.envoyeLe = new Date().toISOString();
    c.remplace = r.remplace;
    carnet.memoriserDefauts(c);
    await enregistrer(f);
  }
  return r;
}

async function envoyerCarnet() {
  const f = ficheCourante();
  if (!f || envoiEnCours || envoiGroupe) return;
  const { vol, manque, erreur } = carnet.construireVol(f);
  if (!vol) { etatCarnet(erreur || `Il manque : ${manque.join(' ; ')}.`, 'alerte'); return; }
  envoiEnCours = true;
  $('carnet-envoyer').disabled = true;
  $('carnet-reessayer').hidden = true;
  etatCarnet('Envoi au Carnet de vol…');
  const r = await deposerEtape(f);
  envoiEnCours = false;
  $('carnet-etat').dataset.garde = '1';
  if (r.etat === 'envoye') {
    etatCarnet(r.message, 'ok');
    majMarqueCarnet();
    // F27 : le NAS a confirmé → la fenêtre se ferme seule, le message passe dans la barre grise.
    fermerCarnet();
    message(r.message, 'info', 6000);
  } else {
    etatCarnet(r.message, r.etat === 'injoignable' ? 'alerte' : 'erreur');
    $('carnet-reessayer').hidden = false;
  }
  $('carnet-envoyer').disabled = carnet.manquesCarnet(f).length > 0 || !carnet.accesAutorise();
}

// ---------- v1.29 (F119) : Récapitulatif : envoyer toutes les étapes pas encore envoyées au Carnet d'un coup ----------
const etapesAEnvoyer = () => fiches.filter((f) => !(f.carnet && f.carnet.envoyeLe));
const nEtapes = (n) => `${n} étape${n > 1 ? 's' : ''}`;
let envoiGroupe = null; // { k, n } pendant l'envoi
function majEnvoiGroupe() {
  const b = $('recap-envoyer');
  if (!b) return;
  const note = $('recap-envoi-note');
  const n = etapesAEnvoyer().length;
  const acces = carnet.etatAcces();
  let texte = `Envoyer au Carnet de vol (${nEtapes(n)})`, remarque = '', actif = true;
  b.classList.toggle('fini', n === 0 && !envoiGroupe);
  if (envoiGroupe) { texte = `Envoi au Carnet… ${envoiGroupe.k}/${envoiGroupe.n}`; actif = false; }
  else if (n === 0) { texte = 'Tout est envoyé ✓'; actif = false; }
  else if (navigator.onLine === false) { remarque = 'hors ligne'; actif = false; }
  else if (acces === 'sans-reglages') { remarque = 'connectez-vous d’abord au NAS (☰ Réglages)'; actif = false; }
  else if (acces === 'refusee') { remarque = carnet.MESSAGE_CLE_REFUSEE; actif = false; }
  else if (acces === 'a-tester') { remarque = carnet.MESSAGE_A_TESTER; actif = false; }
  b.textContent = texte;
  b.disabled = !actif || envoiEnCours;
  note.textContent = remarque;
  note.hidden = !remarque;
}
// Raison courte d'une étape sautée ou en erreur (fenêtre de fin).
function raisonSautee(f, r) {
  if (!f.blocDep || !f.blocArr) return 'heures bloc manquantes';
  if (r.erreur) return 'heures LOC : fuseau horaire du terrain inconnu';
  return `il manque ${r.manque.join(', ')}`;
}
function raisonErreur(r) {
  if (r.code === 401 || r.message === carnet.MESSAGE_CLE_REFUSEE) return 'mot de passe NAS refusé';
  if (r.etat === 'injoignable' && !r.code) return navigator.onLine === false ? 'hors ligne' : 'NAS injoignable';
  return r.message;
}
async function envoyerTout() {
  if (envoiGroupe || envoiEnCours) return;
  const liste = etapesAEnvoyer();
  if (!liste.length || navigator.onLine === false || !carnet.accesAutorise()) { majEnvoiGroupe(); return; }
  if (!(await confirmer(`Envoyer ${nEtapes(liste.length)} au Carnet ?`, '', 'Envoyer'))) return;
  await chargerTerrains().catch(() => {}); // F103 : fuseaux des terrains (heures LOC → UTC)
  const lignes = [];
  let arret = false;
  envoiGroupe = { k: 0, n: liste.length };
  try {
    for (const f of liste) { // ordre chronologique : chaque panneau reprend celui de l'étape d'avant (comme à l'ouverture)
      envoiGroupe.k++;
      majEnvoiGroupe();
      const ligne = { num: f.etape || String(fiches.indexOf(f) + 1), route: `${f.dep || '????'} → ${f.arr || '????'}` };
      lignes.push(ligne);
      if (arret) { Object.assign(ligne, { genre: 'erreur', texte: 'erreur : non envoyée (mot de passe NAS refusé)' }); continue; }
      const neuf = !f.carnet;
      await lireAvionLog(f); // v1.47
      carnetDe(f); // valeurs du panneau de l'étape (comme à son ouverture)
      const j2 = carnet.proposerJ2(fiches, f); // F100 : J.2 proposé le lendemain d'un J.1 (comme à l'ouverture)
      const r = await deposerEtape(f);
      if (r.etat === 'envoye') Object.assign(ligne, { genre: 'ok', texte: 'envoyée' });
      else {
        if (neuf || j2) await enregistrer(f);
        if (r.etat === 'saute') Object.assign(ligne, { genre: 'saute', texte: `sautée : ${raisonSautee(f, r)}` });
        else {
          Object.assign(ligne, { genre: 'erreur', texte: `erreur : ${raisonErreur(r)}` });
          // Clé refusée : arrêt immédiat de toute la série (pas d'autres essais)
          if (r.code === 401 || carnet.etatAcces() === 'refusee') arret = true;
        }
      }
    }
  } finally {
    envoiGroupe = null;
  }
  majMarqueCarnet();
  if (recap) rendreRecap(); else majEnvoiGroupe();
  const ul = $('envoi-carnet-liste');
  ul.replaceChildren();
  for (const l of lignes) {
    const li = document.createElement('li');
    const a = document.createElement('span'); a.className = 'envoi-num'; a.textContent = l.num;
    const b = document.createElement('span'); b.className = 'envoi-route'; b.textContent = l.route;
    const c = document.createElement('span'); c.className = `envoi-etat ${l.genre}`; c.textContent = l.texte;
    li.append(a, b, c);
    ul.appendChild(li);
  }
  $('dlg-envoi-carnet').hidden = false;
}

function installerCarnet() {
  $('envoi-carnet-fermer').addEventListener('click', () => { $('dlg-envoi-carnet').hidden = true; });
  window.addEventListener('online', majEnvoiGroupe);
  window.addEventListener('offline', majEnvoiGroupe);
  $('btn-carnet').addEventListener('click', ouvrirCarnet);
  $('carnet-fermer').addEventListener('click', fermerCarnet);
  $('carnet-envoyer').addEventListener('click', envoyerCarnet);
  $('carnet-reessayer').addEventListener('click', envoyerCarnet);
  $('carnet-avion').addEventListener('input', (e) => { e.target.value = carnet.normaliserAvion(e.target.value); champCarnetModifie('avion', e.target.value); });
  $('carnet-copi').addEventListener('input', (e) => { e.target.value = carnet.normaliserCopi(e.target.value); champCarnetModifie('copi', e.target.value); });
  $('carnet-avion').addEventListener('blur', () => { if (!$('dlg-carnet').hidden) majVoletCarnet(); });
  $('carnet-config').addEventListener('change', (e) => champFicheModifie('config', e.target.value));
  $('carnet-psc').addEventListener('focus', (e) => { pscAvant = e.target.value; });
  $('carnet-psc').addEventListener('input', pscTape);
  $('carnet-psc').addEventListener('blur', (e) => { e.target.value = e.target.value.replace(/ \/ $/, ''); });
  $('carnet-approches').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, ''); champCarnetModifie('approches', e.target.value); });
  $('carnet-atterrissages').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, ''); champCarnetModifie('atterrissages', e.target.value); });
  $('carnet-mission').addEventListener('input', (e) => { champCarnetModifie('mission', e.target.value); majListeMissions(); });
  $('carnet-mission').addEventListener('focus', majListeMissions);
  $('carnet-mission').addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== $('carnet-mission')) $('carnet-missions-liste').replaceChildren(); }, 200));
  $('carnet-fonction').addEventListener('click', (e) => { const v = e.target.dataset && e.target.dataset.v; if (v) champCarnetModifie('fonction', v); });
  $('carnet-regles').addEventListener('click', (e) => { const v = e.target.dataset && e.target.dataset.v; if (v) champCarnetModifie('regles', v); });
  $('carnet-heures').addEventListener('click', (e) => { const v = e.target.dataset && e.target.dataset.v; if (v) champCarnetModifie('heures', v); }); // F103
  $('carnet-frais').addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('button[data-v]'); if (b) fraisCarnetModifie(b.dataset.v); });

  // Réglages
  const resultatTest = (texte, genre = '') => { const p = $('reglages-test'); p.textContent = texte; p.className = `resultat-test ${genre}`.trim(); p.dataset.etat = genre; };
  // F136 : connecté (accès « ok ») : « Connecté au NAS » + Déconnexion ; sinon case du mot de passe + Connexion
  // (mot de passe refusé plus tard : retour ici, case vide, avec le message de refus).
  let etatAffiche = '';
  const etatReglages = () => {
    const a = carnet.etatAcces();
    const connecte = a === 'ok';
    $('reglages-connecte').hidden = !connecte;
    $('reglages-deconnecte').hidden = connecte;
    if (a !== etatAffiche && a === 'refusee') { $('reglage-cle').value = ''; resultatTest(''); }
    etatAffiche = a;
    $('reglages-etat').textContent = {
      'sans-reglages': '',
      'a-tester': 'Pas encore connecté sur cet appareil : touche Connexion (rien n’est envoyé au NAS avant).',
      refusee: carnet.MESSAGE_CLE_REFUSEE,
      ok: '',
    }[a] || '';
    drive.montrerMotDePasse(); // v1.66 (F183)
  };
  // Clé refusée (envoi, missions, synchro) ou test réussi : volet Carnet et réglages à jour.
  carnet.surChangementAcces(() => { majEnvoiGroupe(); if (!$('dlg-carnet').hidden) majVoletCarnet(); if (!$('dlg-reglages').hidden) etatReglages(); });
  $('btn-reglages').addEventListener('click', () => {
    const r = carnet.lireReglages();
    etatAffiche = '';
    $('reglage-cle').value = carnet.etatAcces() === 'a-tester' ? r.cle || '' : '';
    $('reglage-roulage').value = lireRoulage().toFixed(1);
    $('reglage-affichage').value = affichageFiche();
    resultatTest('');
    etatReglages();
    drive.montrerReglages();
    $('dlg-reglages').hidden = false;
  });
  // F31 : « Connexion » (ex-« Tester », F136) : UN appel au NAS (adresse intégrée, F135) avec le mot de passe tapé ;
  // réussi → mot de passe enregistré, envoi et synchro permis sur cet appareil (affichage « Connecté au NAS »).
  $('reglages-tester').addEventListener('click', async () => {
    const b = $('reglages-tester');
    if (b.disabled) return;
    b.disabled = true;
    resultatTest('Test en cours…', 'en-cours');
    const cle = $('reglage-cle').value;
    const r = await carnet.testerConnexion(cle);
    b.disabled = false;
    if (r.etat === 'ok') {
      carnet.ecrireReglages(cle);
      resultatTest('Connexion OK', 'ok');
      etatReglages();
      synchro.reglagesChanges();
      carnet.actualiserMissions().catch(() => {});
    } else {
      resultatTest(r.message, r.etat === 'injoignable' || r.etat === 'attente' ? 'alerte' : 'erreur');
    }
  });
  $('form-reglages').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!drive.enregistrerReglages()) return; // v1.60 : adresse du script mal tapée : la fenêtre reste
    $('dlg-reglages').hidden = true;
    // F136 : connecté, la case est cachée : rien à enregistrer pour le NAS (jamais effacé par « Enregistrer »).
    const tape = $('reglage-cle').value;
    if (carnet.etatAcces() === 'ok' || !tape) return;
    carnet.ecrireReglages(tape);
    message('Mot de passe NAS enregistré. Touche Connexion (☰ Réglages) pour activer l’envoi et la synchro.', 'alerte', 8000);
    synchro.reglagesChanges();
    await carnet.actualiserMissions();
  });
  $('reglages-fermer').addEventListener('click', () => { $('dlg-reglages').hidden = true; });
  $('reglage-affichage').addEventListener('change', (e) => choisirAffichageFiche(e.target.value));
  $('reglage-roulage').addEventListener('change', (e) => { ecrireRoulage(e.target.value); message(`Roulage ajouté : ${lireRoulage().toFixed(1)} (nouvelles fiches et « Actualiser Fiche »).`, 'info', 4000); });
  $('reglages-recuperer').addEventListener('click', ouvrirRecuperer);
  // v1.16 (F62 bis) : PDF de test fictif dans la visionneuse (gestes à vérifier sur l'appareil).
  $('reglages-test-gestes').addEventListener('click', async () => {
    $('dlg-reglages').hidden = true;
    try {
      const { pdfTestGestes } = await import('./test-gestes.js');
      await ouvrirVisionneuse(await pdfjs(), new Uint8Array(await pdfTestGestes(window.PDFLib)), 'Test gestes (PDF fictif)', {});
    } catch (e) {
      message(`Test gestes impossible : ${e && e.message ? e.message : e}`, 'erreur');
    }
  });
  $('recuperer-fermer').addEventListener('click', () => { $('dlg-recuperer').hidden = true; });
  // F136 : « Déconnexion » : mot de passe effacé sur CET appareil seulement ; plus aucun appel automatique au NAS
  // (synchro, archives, Carnet). Fiches, notes, documents et files d'attente restent sur l'appareil (rien n'est
  // effacé ni noté comme supprimé) et partent après la prochaine connexion.
  $('reglages-deconnexion').addEventListener('click', async () => {
    if (!await confirmer('Se déconnecter du NAS sur cet appareil ?', '', 'Oui')) return;
    carnet.oublierReglages();
    $('reglage-cle').value = '';
    resultatTest('');
    etatReglages();
    synchro.reglagesChanges();
  });
}

// ---------- Balayage ----------
function installerBalayage() {
  // Événements « pointer » (doigt, stylet ou souris) ; touch-action: pan-y laisse le geste horizontal à l'appli.
  let x0 = null, y0 = null, t0 = 0, id = null;
  const scene = $('scene');
  scene.addEventListener('pointerdown', (e) => {
    // F74 : fiche zoomée : un doigt la déplace, il ne change pas d'étape.
    if (!e.isPrimary || zoomFiche.zoom() > 1.001 || notesUI.notesOccupees() || (e.target.closest && e.target.closest('.note, .poignee-note, .editeur-note'))) { x0 = null; return; }
    x0 = e.clientX; y0 = e.clientY; t0 = Date.now(); id = e.pointerId;
  });
  scene.addEventListener('pointercancel', () => { x0 = null; });
  scene.addEventListener('pointerup', (e) => {
    if (x0 === null || e.pointerId !== id) return;
    const dx = e.clientX - x0, dy = e.clientY - y0;
    x0 = null;
    if (zoomFiche.zoom() > 1.001 || zoomFiche.pinceRecente()) return;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy) && Date.now() - t0 < 800) aller(dx < 0 ? 1 : -1);
  });
}

// v1.48 (P3) : bouton du document ouvert en bleu marine (tant que sa fenêtre ou la visionneuse est ouverte)
function installerDocOuvert() {
  let courant = null, minuterie = 0;
  const ouvert = () => visionneuseOuverte() || ['dlg-choix', 'dlg-divers'].some((id) => !$(id).hidden);
  const verifier = () => { if (courant && !ouvert()) { courant.classList.remove('ouvert'); courant = null; } };
  const dans = (ms) => { clearTimeout(minuterie); minuterie = setTimeout(verifier, ms); };
  for (const b of document.querySelectorAll('.navigation .bouton[id]')) {
    if (!/^btn-(log|fdm|crew|flyops|fuel|gendec|wb|divers)$/.test(b.id)) continue;
    b.classList.add('doc');
    b.addEventListener('click', () => {
      if (courant) courant.classList.remove('ouvert');
      courant = null;
      if (b.classList.contains('grise')) return;
      courant = b; b.classList.add('ouvert'); dans(1500);
    });
  }
  const o = new MutationObserver(() => { if (courant && !ouvert()) dans(200); });
  o.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  for (const id of ['dlg-choix', 'dlg-divers']) o.observe($(id), { attributes: true, attributeFilter: ['hidden'] });
}

// ---------- Démarrage ----------
async function demarrer() {
  carnet.migrerAdresseNas(); // v1.37 (F135) : adresse intégrée ; ancienne adresse effacée, clé et états gardés (avant tout)
  // v1.28 (F103) : heures bloc tapées en LOC → UTC (fuseau de chaque terrain, table chargée en arrière-plan)
  const utcEtape = (f) => (heuresEnLoc(f) && terrainsPrets() ? heuresUtc(f) : null);
  definirBlocUtc(utcEtape);
  carnet.definirConversionLoc(utcEtape);
  chargerTerrains().then(() => { if (document.body.dataset.pret === '1' && fiches.length) afficher(); }).catch(() => {});
  $('version').textContent = 'v' + VERSION;
  majMargeHaut();
  window.addEventListener('resize', majMargeHaut);
  window.addEventListener('orientationchange', () => setTimeout(majMargeHaut, 300));
  migrerAffichage(); // F96
  construireZones();
  installerPaxBase();
  installerMenu();
  clavier.surChangement(majVue);
  majVue();
  // F86 : flèche « retour en haut » : visible quand on est descendu sous la fiche ; remonte en douceur.
  const majRetourHaut = () => {
    const b = $('retour-haut');
    const sc = $('scene').getBoundingClientRect();
    const r = $('fiche').getBoundingClientRect();
    const basFiche = r.top + PAGE_H_U * (r.width / (827 + 2 * ETENDUE.e)); // F96
    const montrer = !recap && fiches.length > 0 && basFiche < sc.bottom - sc.height * 0.25; // ≥ ¼ d'écran vide sous la fiche
    if (b.hidden === montrer) b.hidden = !montrer;
    if (montrer) { const eb = $('etapes-bas'); const h = eb && !eb.hidden && eb.offsetHeight ? window.innerHeight - eb.getBoundingClientRect().top : 0; b.style.bottom = `${Math.round(h + 16)}px`; }
  };
  $('scene').addEventListener('scroll', majRetourHaut, { passive: true });
  window.addEventListener('resize', majRetourHaut);
  $('retour-haut').addEventListener('click', () => { $('scene').scrollTo({ top: 0, behavior: 'smooth' }); });
  zoomFiche.installerZoomFiche({
    occupe: notesUI.noteEnMouvement,
    annulerAppui: notesUI.annulerAppuiLong,
    apresRedimension: () => { notesUI.apresRedimension(); placerBulle(); },
    rendreFond: rendreFondNet,
  });
  new ResizeObserver(ajusterPage).observe($('scene'));
  ajusterPage();
  $('scene').addEventListener('pointerdown', finirGlisse, true); // P6
  installerBalayage();
  installerEclat();
  installerToucher();
  installerDoubleToucher();
  installerCarburant();
  installerCarnet();
  notesUI.installerNotes({
    poserHeure: (cle, v) => poserValeur(cle, v), // v1.59 (F177) : ↶ d'une heure posée par double toucher
    fiche: ficheCourante,
    lectureSeule: () => !!consultation,
    toutesLesFiches: () => fiches,
    enregistrer,
    confirmer,
    choisir,
    message,
  });

  installerArchives();
  // v1.60 (F178) : fenêtre « Import. mission » ; clés des PDF gardés → leur genre (résumé de l'import, fichiers déjà pris)
  const clesPdf = () => {
    const m = new Map();
    for (const f of fiches) if (f.log) m.set(f.log, 'log');
    for (const [l, nom] of [[fdms, 'FDM'], [flyops, 'FLYOPS'], [fuels, 'FUEL'], [wbs, 'W&B'], [divers, 'DIVERS']]) for (const x of l) m.set(x.log, nom);
    for (const x of pagesVol) m.set(x.orig, LIB_PAGE[x.type]);
    return m;
  };
  drive.installer({ motDePasseNas: () => carnet.lireReglages().cle, partager: synchro.noterReglageDrive, nasConnecte: () => carnet.etatAcces() === 'ok', importer, suivi, message, confirmer, cles: clesPdf, empreinte: stock.empreinte, sansEtape: () => !fiches.length, ouvrirReglages: () => $('btn-reglages').click() });
  $('choix-fichiers').addEventListener('change', async (e) => {
    const liste = [...e.target.files];
    e.target.value = '';
    if (liste.length) drive.fermer(); // v1.60 : fenêtre « Import. mission »
    await suivi(importer)(liste);
  });
  $('btn-prec').addEventListener('click', () => aller(-1));
  $('btn-suiv').addEventListener('click', () => aller(1));
  appuiLong('btn-suiv', ouvrirRecap);
  appuiLong('btn-prec', () => allerA(0));
  $('form-saisie').addEventListener('submit', validerSaisie);
  $('saisie-annuler').addEventListener('click', fermerSaisie);
  $('slot-cnl').addEventListener('click', () => saisirSlot(SLOT_CNL));
  $('slot-effacer-histo').addEventListener('click', effacerHistoriqueSlot);
  $('saisie-effacer').addEventListener('click', () => { slotEfface = true; $('saisie-valeur').value = ''; $('saisie-valeur').focus(); });
  // « + » de FRET : inséré au curseur ; le bouton ne prend pas le focus (le clavier reste ouvert, le curseur ne saute pas).
  const plus = $('saisie-plus');
  for (const ev of ['pointerdown', 'mousedown', 'touchstart']) plus.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
  const insererPlus = () => {
    const inp = $('saisie-valeur');
    const v = inp.value;
    const a = inp.selectionStart ?? v.length;
    const b = inp.selectionEnd ?? v.length;
    const avant = v.slice(0, a).trimEnd();
    const apres = v.slice(b).trimStart();
    inp.value = `${avant}${avant ? ' ' : ''}+ ${apres}`;
    const p = inp.value.length - apres.length;
    if (document.activeElement !== inp) inp.focus();
    inp.setSelectionRange(p, p);
  };
  // Un toucher iPad (touchstart annulé) ne produit pas toujours de « click » : on insère au relâcher,
  // et le « click » éventuel qui suit ce toucher est ignoré (pas de double « + »).
  let dernierToucher = 0;
  plus.addEventListener('touchend', (e) => { e.preventDefault(); dernierToucher = Date.now(); insererPlus(); }, { passive: false });
  plus.addEventListener('click', () => { if (Date.now() - dernierToucher > 700) insererPlus(); });
  $('saisie-valeur').addEventListener('input', (e) => {
    if (e.target.classList.contains('majuscules')) {
      const p = e.target.selectionStart;
      e.target.value = e.target.value.toUpperCase();
      e.target.setSelectionRange(p, p);
    }
  });
  $('btn-pdf').addEventListener('click', suivi(creerPdf));
  $('pdf-partager').addEventListener('click', suivi(partagerPdf));
  $('pdf-telecharger').addEventListener('click', telechargerPdf);
  $('pdf-fermer').addEventListener('click', () => { $('dlg-pdf').hidden = true; });
  // F35, F39 : corbeille à trois choix ; chacun demande une confirmation simple (Oui / Fermer).
  $('btn-supprimer').addEventListener('click', async () => {
    if (!ficheCourante()) return;
    await notesUI.fermerEditeur();
    $('dlg-corbeille').hidden = false;
  });
  const fermerCorbeille = () => { $('dlg-corbeille').hidden = true; };
  $('corbeille-fermer').addEventListener('click', fermerCorbeille);
  const etapeAffichee = (f) => f.etape || String(index + 1);
  // « Supprimer la saisie » : SEULEMENT PAX (total et POB suivent), FRET, le SLOT et son historique, les cases jaunes et vertes (Δ), Refuelling.
  $('corbeille-saisie').addEventListener('click', async () => {
    const f = ficheCourante();
    fermerCorbeille();
    if (!f || !await confirmer(`Supprimer la saisie de l’étape ${etapeAffichee(f)} ?`, '', 'Oui', 'Fermer')) return;
    for (const k of SAISIE_EFFACABLE) f[k] = '';
    carburantChange(f, 'fuelDep'); // F141
    f.slotHisto = []; // v1.41 : slot et historique
    f.refuelling = false; // v1.47 (F144)
    afficher();
    await enregistrer(f);
  });
  // « Effacer notes » : toutes les zones de notes de la fiche affichée.
  $('corbeille-notes').addEventListener('click', async () => {
    const f = ficheCourante();
    fermerCorbeille();
    if (!f || !await confirmer(`Effacer les notes de l’étape ${etapeAffichee(f)} ?`, '', 'Oui', 'Fermer')) return;
    notesUI.changementDeFiche();
    f.notes = [];
    afficher();
    await enregistrer(f);
  });
  $('corbeille-fiche').addEventListener('click', async () => {
    const f = ficheCourante();
    fermerCorbeille();
    if (!f || !await confirmer('Supprimer la fiche ?', '', 'Oui', 'Fermer')) return;
    notesUI.changementDeFiche();
    fiches.splice(fiches.indexOf(f), 1);
    synchro.noterSuppression(f); // avant d'effacer (v1.46)
    await stock.supprimerFiche(f.id);
    await trierEtNumeroter();
    afficher();
    // Son PDF d'origine est supprimé aussi (sauf s'il sert encore à une autre fiche).
    try { await stock.nettoyerLogs(); } catch (_) { /* rien à nettoyer */ }
  });
  installerDocOuvert();
  $('btn-log').addEventListener('click', ouvrirLog);
  $('btn-fdm').addEventListener('click', ouvrirFdm);
  $('btn-flyops').addEventListener('click', ouvrirFlyops);
  $('btn-fuel').addEventListener('click', choisirFuel);
  $('btn-crew').addEventListener('click', () => ouvrirPageVol('crew'));
  $('btn-wb').addEventListener('click', () => { const d = wbDe(ficheCourante()); if (d) ouvrirDocument(d, `W&B ${d.dep}-${d.arr} — ${d.date}`); });
  $('btn-gendec').addEventListener('click', () => ouvrirPageVol('gendec'));
  $('btn-centrage').addEventListener('click', ouvrirCentrage);
  wb.installerPanneau({ apresFermeture: retourCentrage });
  $('btn-divers').addEventListener('click', ouvrirDivers);
  $('divers-fermer').addEventListener('click', () => { $('dlg-divers').hidden = true; });
  $('btn-nouvelle').addEventListener('click', async () => {
    if (consultation) await quitterConsultation();
    // v1.18 (F85) : d'abord « Archiver la mission ? »
    if (fiches.length) {
      const v = await choisir('Archiver la mission ?', 'Elle restera consultable dans ☰ « Missions archivées ».', {
        boutons: [{ v: 'oui', libelle: 'Oui', classe: 'principal' }, { v: 'non', libelle: 'Non' }],
      });
      if (v === 'oui' && !await archiverMission()) return;
    }
    if (!await confirmer('Nouvelle journée', fiches.length ? `Effacer les ${fiches.length} fiche(s) en cours ?` : 'Aucune fiche à effacer. Repartir de zéro ?', 'Tout effacer')) return;
    notesUI.changementDeFiche();
    // v1.46 : noté et retiré de la mémoire AVANT d'effacer : un calcul ou une synchro en cours ne peut plus rien remettre
    const enregs = await stock.toutesLesFiches().catch(() => [...fiches, ...fdms]);
    synchro.noterJournee(enregs);
    fiches = []; fdms = []; flyops = []; fuels = []; pagesVol = []; wbs = []; divers = []; index = 0;
    await stock.toutEffacer();
    oublierReprise();
    afficher();
    message('Toutes les fiches ont été effacées.', 'info', 4000);
  });
  document.addEventListener('keydown', (e) => {
    if (!$('panneau-wb').hidden) { if (e.key === 'Escape') wb.fermerPanneau(); return; }
    const ouverts = ['dlg-saisie', 'dlg-confirmer', 'dlg-choix', 'dlg-pdf', 'dlg-carnet', 'dlg-envoi-carnet', 'dlg-reglages', 'dlg-corbeille', 'dlg-divers', 'dlg-recuperer', 'dlg-import', 'fuel-split-modal'].some((id) => !$(id).hidden);
    if (ouverts || notesUI.enEdition()) {
      if (e.key === 'Escape') { fermerSaisie(); $('dlg-pdf').hidden = true; $('dlg-corbeille').hidden = true; $('dlg-divers').hidden = true; if (!$('dlg-import').hidden) drive.fermer(); }
      return;
    }
    if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    if (visionneuseOuverte()) return;
    if (e.key === 'ArrowLeft') aller(-1);
    if (e.key === 'ArrowRight') aller(1);
  });

  // Polices : mêmes mesures à l'écran et dans le PDF.
  try {
    await preparerPolices(window.PDFLib, window.fontkit, lireOctets);
    await Promise.race([
      Promise.all([document.fonts.load('30px "Patrick Hand"'), document.fonts.load('22px "Black Ops One"')]),
      new Promise((r) => setTimeout(r, 4000)),
    ]);
  } catch (e) {
    message(`Polices indisponibles : ${e && e.message ? e.message : e}`, 'erreur');
  }

  await synchro.reprendreReglageDrive().catch(() => {}); // v1.61 (F179)
  await synchro.retirerRevenantes().catch(() => {}); // v1.46
  try { separer(await stock.toutesLesFiches()); } catch (e) { fiches = []; fdms = []; flyops = []; fuels = []; pagesVol = []; wbs = []; divers = []; message('Stockage local indisponible : les fiches ne seront pas conservées.', 'erreur'); }
  // PDF gardés qu'aucune fiche ni FDM n'utilise plus (par exemple appli fermée pendant une suppression) : retirés.
  stock.nettoyerLogs().catch(() => {});
  stock.purgerSauvegardes().catch(() => {}); // F60 : copies de plus de 7 jours
  installerVisionneuse({ apresFermeture: () => { $('btn-log').focus(); } });
  // F44 : touche / geste retour = « Fermer » de la fenêtre du dessus (une fenêtre par appui).
  const toucher = (id) => () => { const b = $(id); if (b && !b.disabled) b.click(); };
  installerRetour([
    { id: 'menu', fermer: () => ouvrirMenu(false) },
    { id: 'visionneuse', fermer: toucher('vis-fermer') },
    { id: 'panneau-wb', fermer: wb.fermerPanneau },
    { id: 'vis-selection', fermer: toucher('vis-deselect') }, // F62 : retour = retirer la sélection de texte
    { id: 'barre-note', fermer: toucher('note-termine') }, // F63 : retour = fermer la note (comme « Terminé »)
    { id: 'dlg-saisie', fermer: toucher('saisie-annuler') },
    { id: 'fuel-split-modal', fermer: toucher('fuel-split-close-btn') },
    { id: 'dlg-carnet', fermer: toucher('carnet-fermer') },
    { id: 'dlg-envoi-carnet', fermer: toucher('envoi-carnet-fermer') },
    { id: 'dlg-reglages', fermer: toucher('reglages-fermer') },
    { id: 'dlg-corbeille', fermer: toucher('corbeille-fermer') },
    { id: 'dlg-divers', fermer: toucher('divers-fermer') },
    { id: 'dlg-import', fermer: toucher('import-fermer') },
    { id: 'dlg-recuperer', fermer: toucher('recuperer-fermer') },
    { id: 'dlg-pdf', fermer: toucher('pdf-fermer') },
    { id: 'dlg-confirmer', fermer: toucher('confirmer-non') },
    // Choix : son bouton rouge (Fermer / Annuler) ; un choix sans bouton Fermer reste ouvert (il attend une réponse).
    { id: 'dlg-choix', fermer: () => { const b = document.querySelector('#choix-boutons .bouton-fermer'); if (b) b.click(); } },
  ]);
  // F84 : mode sombre automatique, suivi en direct
  sombre.surChangement(appliquerTheme);
  await appliquerTheme();
  // v1.35 (F132) : fiches d'avant la v1.34 sans valeurs du log gardées : relues une fois dans leur PDF, pour que l'ordre
  // suive l'heure de départ ORIGINALE (fiches déjà mélangées par une heure tapée : remises en ordre ici).
  for (const f of fiches) if (!f.valeursLog && f.log) await valeursLogDe(f);
  await trierEtNumeroter();
  allerEtapeEnCours();
  afficher();
  await reprendrePlace(placeARetrouver()); // v1.56 (F162)
  signalerConflits(); // F128 : contrôle à l'ouverture de l'appli
  // F79 : retour dans l'appli après plus de 30 min en arrière-plan : étape en cours (rien après un retour rapide).
  let cacheeDepuis = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { cacheeDepuis = Date.now(); return; }
    const absent = cacheeDepuis && Date.now() - cacheeDepuis > 30 * 60000;
    cacheeDepuis = 0;
    if (!absent || !fiches.length || notesUI.enEdition() || visionneuseOuverte() || fenetreOuverte()) return;
    notesUI.changementDeFiche();
    allerEtapeEnCours();
    afficher();
    $('scene').scrollTop = 0;
  });

  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  installerMaj({ occupe: () => (empecheMaj() || [''])[0], raison: () => (empecheMaj() || ['', ''])[1], aGarder: () => document.body.classList.contains('fiche-zoomee') || notesUI.peutAnnuler(), ligne: $('etat-maj'), place: placeMaj, enregistrer: () => stock.toutesLesFiches(), finirSaisie: async () => { await notesUI.fermerEditeur(); notesUI.changementDeFiche(); }, message, bouton: $('maj-prete') }); // v1.56 (F162)
  wb.installerHorsLigne(); // v1.53 (F155)
  document.body.dataset.pret = '1';
  // Synchro entre les appareils par le NAS (seulement si la clé du NAS est réglée).
  $('voyant-synchro').addEventListener('click', () => { const v = $('voyant-synchro'); if (v.title) message(v.title, ['erreur', 'refusee'].includes(v.dataset.etat) ? 'erreur' : v.dataset.etat === 'a-tester' ? 'alerte' : 'info', 6000); });
  carnet.migrerAcces(); // v1.9 : appareils déjà synchronisés = déjà testés
  synchro.installerSynchro({ reglageDrive: drive.reglagesRecus, apresDistant, message, voyant: voyantSynchro, demanderEffacement, demanderAncien, apresTour: async () => { await relireEquipages(true).catch(() => {}); await completerAffiches(); } });
  if (carnet.etatAcces() !== 'ok') relireEquipages(false).catch(() => {});
  // Liste des missions (si réseau et réglages) : gardée pour le hors ligne. Lue APRÈS le premier tour de synchro :
  // une clé refusée par la synchro coupe aussi cette lecture (un seul appel refusé, F29).
  // F87 : archives en attente envoyées au NAS après le premier tour de synchro (jamais avant : F29)
  setTimeout(() => synchro.attendreTour().then(() => archivesNas.synchroniser()).catch(() => {}), 1500);
  setTimeout(() => synchro.attendreTour().then(() => carnet.actualiserMissions()).then((r) => {
    if (r.etat === 'refusee') message(carnet.MESSAGE_CLE_REFUSEE, 'erreur', 10000);
    else if (r.etat === 'indisponible') message('Liste des missions indisponible.', 'info', 4000);
  }).catch(() => {}), 200);
}

demarrer();
