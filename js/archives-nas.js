// v1.19 (F87) : missions archivées sur le NAS (fiche-archives.php, à côté de carnet.php et fiche-sync.php).
// Même adresse et même clé que le Carnet de vol ; AUCUN appel tant que les réglages ne sont pas validés par « Tester »
// (règle F29). Indépendant de la synchro des fiches et de l'envoi au Carnet : une erreur ici ne bloque jamais les
// autres (clé refusée ici = arrêt des appels d'archives seulement, jusqu'au prochain changement de réglages / test).
// - Une archive part dès que possible (après l'archivage, à l'ouverture, au retour du réseau, au premier plan, et
//   toutes les minutes tant qu'il en reste) ; hors ligne elle attend (file = archives locales pas encore « envoyée »).
// - Envoi en morceaux de 256 Ko, reprise après coupure (le NAS dit les morceaux déjà reçus), SHA-256 vérifié par le
//   NAS sur l'archive complète. Téléchargement en morceaux, SHA-256 vérifié par l'appli.
// - fiche-archives.php pas installé : tout reste sur l'appareil, état « non-installe » (« Archives NAS non installées »).
// - Suppression « partout » : sur l'appareil et sur le NAS (gardée en file si le NAS est injoignable) ; le NAS garde
//   une marque « supprimée » : les autres appareils effacent alors leur copie déjà envoyée au lieu de la renvoyer.
import * as stock from './stockage.js';
import * as archives from './archives.js';
import { lireReglages, DELAI_MS, etatAcces, signatureReglages, surChangementAcces } from './carnet.js';

const CLE_ETAT = 'fsv-archives-nas';
const MORCEAU = 256 * 1024;
const REESSAI_MS = 60000;
const etatVide = () => ({ liste: [], supprimees: {}, listeLe: 0, etat: '', aSupprimer: {}, refus: '' });
function lireEtat() { try { return { ...etatVide(), ...JSON.parse(localStorage.getItem(CLE_ETAT) || '{}') }; } catch (_) { return etatVide(); } }
function modifierEtat(fn) { const e = lireEtat(); fn(e); try { localStorage.setItem(CLE_ETAT, JSON.stringify(e)); } catch (_) {} return e; }

let ctx = null; // { message(texte, genre, duree), surChangement() }
let enCours = null;
let relancer = false;
let minuterie = 0;
const signales = new Set(); // archives dont l'échec a déjà été annoncé (un seul message par archive)

const url = (script, action, extra = '') => `${lireReglages().adresse}/${script}?action=${action}${extra}&v=2`;
async function appeler(action, { corps, entetes = {}, extra = '', script = 'fiche-archives.php', cle = true, methode = 'POST' } = {}) {
  const controle = new AbortController();
  const minut = setTimeout(() => controle.abort(), DELAI_MS * 2);
  try {
    const r = await fetch(url(script, action, extra), {
      method: methode, body: corps, headers: cle ? { 'X-Carnet-Cle': lireReglages().cle, ...entetes } : entetes,
      credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: controle.signal,
    });
    if (/application\/octet-stream/.test(r.headers.get('content-type') || '')) return { octets: new Uint8Array(await r.arrayBuffer()) };
    let d = null;
    try { d = await r.json(); } catch (_) { d = null; }
    if (!d) return { injoignable: true, statut: r.status };
    if (d.erreur) return { erreur: String(d.erreur), code: Number(d.code) || r.status };
    return { d };
  } catch (_) {
    return { injoignable: true };
  } finally {
    clearTimeout(minut);
  }
}
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha256 = async (o) => hex(await crypto.subtle.digest('SHA-256', o));
function appareil() {
  const u = navigator.userAgent || '';
  if (/iPad|Macintosh/.test(u) && navigator.maxTouchPoints > 1) return 'iPad';
  if (/iPhone/.test(u)) return 'iPhone';
  if (/Android/.test(u)) return 'Android';
  return 'PC';
}

// 'sans-reglages' | 'a-tester' | 'refusee' | 'non-installe' | 'injoignable' | 'ok' | '' (pas encore essayé)
export function etat() {
  const a = etatAcces();
  if (a !== 'ok') return a;
  const e = lireEtat();
  if (e.refus && e.refus === signatureReglages()) return 'refusee';
  return e.etat;
}
export const TEXTES_ETAT = {
  'sans-reglages': 'Archives NAS : pas connecté au NAS (☰ Réglages) : archives gardées sur cet appareil.',
  'a-tester': 'Archives NAS : pas connecté au NAS (☰ Réglages, Connexion) : archives gardées sur cet appareil.',
  refusee: 'Archives NAS : mot de passe NAS refusé : archives gardées sur cet appareil.',
  'non-installe': 'Archives NAS non installées : les archives restent sur cet appareil.',
  injoignable: 'NAS injoignable : les archives en attente partiront dès son retour.',
  ok: 'Archives NAS : à jour.',
  '': '',
};

// Le script d'archives ne répond pas : NAS joignable (fiche-sync répond) → « non installé », sinon « injoignable ».
async function diagnostic(r) {
  if (r.statut === 404) return 'non-installe';
  const s = await appeler('etat', { script: 'fiche-sync.php', cle: false, methode: 'GET' });
  if (s.d || s.erreur) return 'non-installe';
  const c = await appeler('etat', { script: 'carnet.php', cle: false, methode: 'GET' });
  return c.d || c.erreur ? 'non-installe' : 'injoignable';
}
async function echec(r) {
  if (r.erreur === 'mot-de-passe' || r.code === 401) { modifierEtat((e) => { e.refus = signatureReglages(); e.etat = 'refusee'; }); return 'refusee'; }
  if (r.injoignable) { const d = await diagnostic(r); modifierEtat((e) => { e.etat = d; }); return d; }
  modifierEtat((e) => { e.etat = 'injoignable'; }); // 429, stockage… : nouvel essai plus tard
  return 'injoignable';
}

// ---------- Envoi d'une archive ----------
async function envoyer(a) {
  const { texte } = await archives.fichierExport(a.id);
  const octets = new TextEncoder().encode(texte);
  const sha = await sha256(octets);
  const meta = { ...archives.metaArchive(a), appareil: appareil() };
  for (let essai = 0; essai < 2; essai++) {
    const r = await appeler('envoi-debut', { corps: JSON.stringify({ id: a.id, sha, taille: octets.length, meta }), entetes: { 'Content-Type': 'application/json' } });
    if (!r.d) return { echec: r };
    if (!r.d.deja) {
      const recus = new Set(r.d.recus || []);
      let fin = null;
      for (let n = 0; n < r.d.total; n++) {
        if (recus.has(n)) continue;
        const p = octets.subarray(n * MORCEAU, (n + 1) * MORCEAU);
        const m = await appeler('envoi-morceau', { corps: p, extra: `&id=${a.id}&sha=${sha}&morceau=${n}`, entetes: { 'X-Carnet-Empreinte': await sha256(p), 'Content-Type': 'application/octet-stream' } });
        if (!m.d) { fin = m; break; }
        if (m.d.complet) { fin = m; break; }
      }
      if (fin && fin.erreur === 'envoi-inconnu') continue; // le NAS a perdu le début : on recommence
      if (!fin || !fin.d || !fin.d.complet) return { echec: fin || { injoignable: true } };
    }
    await stock.majArchive(a.id, { nas: { etat: 'envoyee', sha, envoyeLe: Date.now() } });
    return { ok: true };
  }
  return { echec: { erreur: 'envoi-inconnu' } };
}

// ---------- Tour : liste, suppressions en attente, marques « supprimée », envois ----------
export const enTour = () => !!enCours; // v1.56 (F162)
export function synchroniser(dire = false) {
  if (enCours) { relancer = true; return enCours; }
  enCours = (async () => {
    try { await unTour(dire); } catch (_) { /* nouvel essai plus tard */ } finally {
      enCours = null;
      if (relancer) { relancer = false; planifier(300); }
    }
  })();
  return enCours;
}
function planifier(ms) { clearTimeout(minuterie); minuterie = setTimeout(() => synchroniser(), ms); }

async function unTour(dire) {
  if (etat() === 'refusee' || etatAcces() !== 'ok') { if (ctx) ctx.surChangement(); return; }
  const r = await appeler('lister');
  if (!r.d) { await echec(r); annoncerAttente(dire); if (ctx) ctx.surChangement(); if (etat() === 'injoignable') planifier(REESSAI_MS); return; }
  modifierEtat((e) => { e.etat = 'ok'; e.liste = r.d.archives || []; e.supprimees = r.d.supprimees || {}; e.listeLe = Date.now(); });
  // Suppressions demandées hors ligne
  for (const id of Object.keys(lireEtat().aSupprimer)) {
    const s = await appeler('supprimer', { corps: JSON.stringify({ id }), entetes: { 'Content-Type': 'application/json' } });
    if (s.d) modifierEtat((e) => { delete e.aSupprimer[id]; e.liste = e.liste.filter((x) => x.id !== id); e.supprimees[id] = Date.now(); });
    else { await echec(s); break; }
  }
  const nas = lireEtat();
  const surNas = new Map(nas.liste.map((m) => [m.id, m]));
  let locales = [];
  try { locales = await stock.archives(); } catch (_) { locales = []; }
  // Archive supprimée sur un autre appareil APRÈS notre envoi : effacée ici aussi (pas renvoyée)
  for (const a of locales) {
    const t = nas.supprimees[a.id];
    if (t && a.nas && a.nas.etat === 'envoyee' && !surNas.has(a.id) && t >= (a.nas.envoyeLe || 0)) {
      await stock.supprimerArchive(a.id);
      a.efface = true;
    }
  }
  // Envois : jamais envoyée, ou envoyée mais absente du NAS (sans marque de suppression)
  for (const a of locales) {
    if (a.efface) continue;
    const m = surNas.get(a.id);
    if (a.nas && a.nas.etat === 'envoyee' && (m || nas.supprimees[a.id])) continue;
    if (m && a.nas && m.sha === a.nas.sha) continue;
    const res = await envoyer(a).catch((e) => ({ echec: { injoignable: true, detail: String(e) } }));
    if (res.ok) {
      signales.delete(a.id);
      if (ctx) ctx.message(`Mission sauvegardée sur le NAS : ${a.nom}`, 'ok', 5000);
    } else {
      await echec(res.echec);
      annoncerAttente(true, a.id);
      if (etat() !== 'non-installe' && etat() !== 'refusee') planifier(REESSAI_MS);
      break;
    }
  }
  if (lireEtat().etat === 'ok') {
    const r2 = await appeler('lister');
    if (r2.d) modifierEtat((e) => { e.liste = r2.d.archives || []; e.supprimees = r2.d.supprimees || {}; e.listeLe = Date.now(); });
  }
  if (ctx) ctx.surChangement();
}
// F88 : un seul message par archive tant qu'elle attend
function annoncerAttente(dire, id = '') {
  if (!ctx || !dire) return;
  const e = etat();
  if (id && signales.has(id)) return;
  if (id) signales.add(id);
  if (e === 'non-installe') ctx.message('Archives NAS non installées : la mission reste sur cet appareil.', 'info', 6000);
  else if (e === 'refusee') ctx.message('Sauvegarde NAS impossible : mot de passe NAS refusé. La mission reste sur cet appareil.', 'erreur', 8000);
  else ctx.message('Sauvegarde NAS en attente, nouvel essai automatique.', 'alerte', 6000);
}

// ---------- Liste mélangée appareil + NAS ----------
// → [{ id, nom, creeLe, taille, etapes, local, surNas, enAttente, appareil, meta }] (récentes d'abord)
export async function listeComplete() {
  let locales = [];
  try { locales = await stock.archives(); } catch (_) { locales = []; }
  const e = lireEtat();
  const nasActif = etat() === 'ok' || etat() === 'injoignable';
  const surNas = new Map((e.etat ? e.liste : []).map((m) => [m.id, m]));
  const out = locales.map((a) => {
    const m = surNas.get(a.id);
    const envoyee = !!(a.nas && a.nas.etat === 'envoyee');
    return { id: a.id, nom: a.nom, creeLe: a.creeLe, taille: a.taille, etapes: a.etapes, local: true,
      surNas: !!m || (envoyee && !e.supprimees[a.id]), enAttente: nasActif && !m && !envoyee, appareil: m ? m.appareil : '' };
  });
  for (const m of surNas.values()) {
    if (out.some((x) => x.id === m.id) || e.aSupprimer[m.id]) continue;
    out.push({ id: m.id, nom: m.nom, creeLe: m.archiveLe || m.recuLe, taille: m.taille, etapes: m.etapes, local: false, surNas: true, enAttente: false, appareil: m.appareil, meta: m });
  }
  return out.sort((x, y) => (y.creeLe || 0) - (x.creeLe || 0));
}

// ---------- Téléchargement (archive absente de l'appareil) ----------
export async function telecharger(meta, progression = () => {}) {
  const total = Math.ceil(meta.taille / MORCEAU);
  const tout = new Uint8Array(meta.taille);
  let pos = 0;
  for (let n = 0; n < total; n++) {
    let r = null;
    for (let essai = 0; essai < 3 && !(r && r.octets); essai++) r = await appeler('telecharger', { extra: `&id=${meta.id}&morceau=${n}` });
    if (!r.octets) { await echec(r); throw new Error(r.erreur === 'introuvable' ? 'archive plus sur le NAS' : 'NAS injoignable'); }
    if (pos + r.octets.length > tout.length) throw new Error('archive abîmée (taille)');
    tout.set(r.octets, pos);
    pos += r.octets.length;
    progression((n + 1) / total);
  }
  if (pos !== meta.taille || await sha256(tout) !== meta.sha) throw new Error('archive abîmée (SHA-256)');
  const res = await archives.importer(new TextDecoder().decode(tout));
  await stock.majArchive(res.archive.id, { nas: { etat: 'envoyee', sha: meta.sha, envoyeLe: Date.now() } });
  return res.archive;
}

// ---------- Suppression partout ----------
export async function supprimerPartout(id) {
  await stock.supprimerArchive(id).catch(() => {});
  const nasPossible = etatAcces() === 'ok' && etat() !== 'refusee' && etat() !== 'non-installe' && etat() !== 'sans-reglages';
  const avaitNas = lireEtat().liste.some((x) => x.id === id);
  modifierEtat((e) => { e.liste = e.liste.filter((x) => x.id !== id); });
  if (!nasPossible) return { nas: avaitNas ? 'plus-tard' : 'sans' };
  const s = await appeler('supprimer', { corps: JSON.stringify({ id }), entetes: { 'Content-Type': 'application/json' } });
  if (s.d) { modifierEtat((e) => { e.supprimees[id] = Date.now(); delete e.aSupprimer[id]; }); return { nas: 'ok' }; }
  const d = await echec(s);
  if (d === 'non-installe') return { nas: 'sans' };
  modifierEtat((e) => { e.aSupprimer[id] = Date.now(); });
  return { nas: 'plus-tard' };
}

export function installerArchivesNas(c) {
  ctx = c;
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') planifier(1500); });
  window.addEventListener('online', () => planifier(1500));
  // Réglages changés ou test réussi : nouvel essai (la marque « clé refusée » propre aux archives est oubliée)
  surChangementAcces(() => { modifierEtat((e) => { e.refus = ''; if (e.etat === 'refusee') e.etat = ''; }); planifier(500); });
}
export const _etat = lireEtat; // tests
