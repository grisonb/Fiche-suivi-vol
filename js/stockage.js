// Conservation des fiches sur l'appareil (IndexedDB) : fermer l'appli ne les perd pas.
// Version 2 de la base (v1.5) : magasin « logs » = PDF d'origine des logs importés, gardés seulement sur l'iPad
// (jamais envoyés nulle part). Clé = empreinte SHA-256 du PDF : un même log importé deux fois n'est gardé qu'une fois.
// Le passage de la version 1 à 2 garde les fiches existantes (on ajoute seulement le magasin « logs »).
const BASE = 'fiche-suivi-vol';
const MAGASIN = 'fiches';
const LOGS = 'logs';
// v1.14 (F60) : version 3 = magasin « sauvegardes » : copie (avec notes ; le PDF reste dans « logs ») de chaque
// enregistrement effacé par la synchro, gardée 7 jours pour pouvoir le récupérer (Réglages).
const SAUVEGARDES = 'sauvegardes';
export const SAUVEGARDE_JOURS = 7;
// v1.18 (F85) : version 4 = magasins « archives » (missions archivées : fiches, FDM, documents… en JSON) et
// « archives-pdf » (leurs PDF, partagés entre archives, clé = empreinte SHA-256). Jamais synchronisés.
const ARCHIVES = 'archives';
const ARCHIVES_PDF = 'archives-pdf';

function ouvrir() {
  return new Promise((ok, ko) => {
    const r = indexedDB.open(BASE, 4);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains(MAGASIN)) db.createObjectStore(MAGASIN, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(LOGS)) db.createObjectStore(LOGS, { keyPath: 'cle' });
      if (!db.objectStoreNames.contains(SAUVEGARDES)) db.createObjectStore(SAUVEGARDES, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(ARCHIVES)) db.createObjectStore(ARCHIVES, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(ARCHIVES_PDF)) db.createObjectStore(ARCHIVES_PDF, { keyPath: 'cle' });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
}

async function transaction(mode, action, magasins = MAGASIN) {
  const db = await ouvrir();
  return new Promise((ok, ko) => {
    const tx = db.transaction(magasins, mode);
    const res = action(Array.isArray(magasins) ? magasins.map((m) => tx.objectStore(m)) : tx.objectStore(magasins));
    tx.oncomplete = () => { db.close(); ok(res && 'result' in res ? res.result : undefined); };
    tx.onerror = () => { db.close(); ko(tx.error); };
  });
}

export const toutesLesFiches = () => transaction('readonly', (s) => s.getAll());
export const lireFiche = (id) => transaction('readonly', (s) => s.get(id));
export const enregistrerFiche = (f) => transaction('readwrite', (s) => s.put(f));
export const supprimerFiche = (id) => transaction('readwrite', (s) => s.delete(id));
// Nouvelle journée : fiches, FDM (même magasin, type « fdm ») ET PDF gardés effacés ; v1.14 : sauf les PDF des
// copies de sécurité (fiches effacées par la synchro, encore récupérables).
export async function toutEffacer() {
  await transaction('readwrite', (f) => { f.clear(); });
  await nettoyerLogs();
}

// ---------- v1.14 (F60) : copies des enregistrements effacés par la synchro ----------
export const sauvegarder = (fiche) => transaction('readwrite', (s) => s.put({ id: fiche.id, fiche, effaceLe: Date.now() }), SAUVEGARDES);
export const sauvegardes = () => transaction('readonly', (s) => s.getAll(), SAUVEGARDES);
export const lireSauvegarde = (id) => transaction('readonly', (s) => s.get(id), SAUVEGARDES);
export const retirerSauvegarde = (id) => transaction('readwrite', (s) => s.delete(id), SAUVEGARDES);
// Copies de plus de 7 jours : retirées (puis leurs PDF, s'ils ne servent plus).
export async function purgerSauvegardes(maintenant = Date.now()) {
  const vieilles = (await sauvegardes()).filter((x) => maintenant - (x.effaceLe || 0) > SAUVEGARDE_JOURS * 86400000);
  for (const x of vieilles) await retirerSauvegarde(x.id);
  if (vieilles.length) await nettoyerLogs();
  return vieilles.length;
}

// ---------- Logs PDF d'origine ----------
// Empreinte du PDF (SHA-256 ; repli simple si crypto.subtle manque).
export async function empreinte(octets) {
  if (globalThis.crypto && crypto.subtle) {
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', octets));
    return [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  let a = 0x811c9dc5, b = 0x12345678;
  for (let i = 0; i < octets.length; i++) { a = Math.imul(a ^ octets[i], 16777619); b = (Math.imul(b ^ octets[i], 2246822519) + i) | 0; }
  return `fnv-${(a >>> 0).toString(16)}-${(b >>> 0).toString(16)}-${octets.length}`;
}

// Garde le PDF (une copie des octets) sous sa clé, avec son nom de fichier d'origine (v1.10, bouton Partager) ;
// déjà là : seul le nom est ajouté s'il manquait.
export const enregistrerLog = (cle, octets, nom = '') => transaction('readwrite', (s) => {
  const q = s.get(cle);
  q.onsuccess = () => {
    if (!q.result) s.put({ cle, octets: octets.slice().buffer, taille: octets.length, garde: Date.now(), nom });
    else if (nom && !q.result.nom) s.put({ ...q.result, nom });
  };
}, LOGS);
export const lireLog = (cle) => transaction('readonly', (s) => s.get(cle), LOGS);
export const clesLogs = () => transaction('readonly', (s) => s.getAllKeys(), LOGS);
export const supprimerLog = (cle) => transaction('readwrite', (s) => s.delete(cle), LOGS);

// Retire les PDF qu'aucun enregistrement n'utilise plus (fiche supprimée, FDM remplacée). v1.10 : la liste est relue
// dans la base (fiches ET FDM, magasin « fiches ») ; l'argument n'est plus utilisé.
export async function nettoyerLogs() {
  const utiles = new Set([...(await toutesLesFiches()), ...(await sauvegardes()).map((x) => x.fiche)].map((f) => f && f.log).filter(Boolean));
  for (const c of await clesLogs()) if (!utiles.has(c)) await supprimerLog(c);
}

// ---------- v1.18 (F85) : missions archivées ----------
// Archive = { id, nom, creeLe, taille, etapes, enregs: [fiches et documents tels quels], pdfs: [clés] }.
export const archives = () => transaction('readonly', (s) => s.getAll(), ARCHIVES);
export const lireArchive = (id) => transaction('readonly', (s) => s.get(id), ARCHIVES);
export const lirePdfArchive = (cle) => transaction('readonly', (s) => s.get(cle), ARCHIVES_PDF);
// Enregistre l'archive et ses PDF (déjà là : gardés tels quels) en une seule transaction.
export const enregistrerArchive = (a, pdfs) => transaction('readwrite', ([sa, sp]) => {
  for (const p of pdfs) {
    const q = sp.get(p.cle);
    q.onsuccess = () => { if (!q.result) sp.put({ cle: p.cle, octets: p.octets, taille: p.octets.byteLength, nom: p.nom || '' }); };
  }
  sa.put(a);
}, [ARCHIVES, ARCHIVES_PDF]);
// Supprime l'archive, puis les PDF qu'aucune autre archive n'utilise.
export async function supprimerArchive(id) {
  await transaction('readwrite', (s) => s.delete(id), ARCHIVES);
  const utiles = new Set((await archives()).flatMap((a) => a.pdfs || []));
  const cles = await transaction('readonly', (s) => s.getAllKeys(), ARCHIVES_PDF);
  for (const c of cles) if (!utiles.has(c)) await transaction('readwrite', (s) => s.delete(c), ARCHIVES_PDF);
}
// v1.19 (F87) : état « sur le NAS » d'une archive ({ etat: 'envoyee', sha, envoyeLe }) : seule la fiche est réécrite.
export const majArchive = (id, champs) => transaction('readwrite', (s) => {
  const q = s.get(id);
  q.onsuccess = () => { if (q.result) s.put({ ...q.result, ...champs }); };
}, ARCHIVES);
