// Conservation des fiches sur l'appareil (IndexedDB) : fermer l'appli ne les perd pas.
// Version 2 de la base (v1.5) : magasin « logs » = PDF d'origine des logs importés, gardés seulement sur l'iPad
// (jamais envoyés nulle part). Clé = empreinte SHA-256 du PDF : un même log importé deux fois n'est gardé qu'une fois.
// Le passage de la version 1 à 2 garde les fiches existantes (on ajoute seulement le magasin « logs »).
const BASE = 'fiche-suivi-vol';
const MAGASIN = 'fiches';
const LOGS = 'logs';

function ouvrir() {
  return new Promise((ok, ko) => {
    const r = indexedDB.open(BASE, 2);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains(MAGASIN)) db.createObjectStore(MAGASIN, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(LOGS)) db.createObjectStore(LOGS, { keyPath: 'cle' });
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
// Nouvelle journée : fiches, FDM (même magasin, type « fdm ») ET PDF gardés effacés.
export const toutEffacer = () => transaction('readwrite', ([f, l]) => { f.clear(); l.clear(); }, [MAGASIN, LOGS]);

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
  const utiles = new Set((await toutesLesFiches()).map((f) => f.log).filter(Boolean));
  for (const c of await clesLogs()) if (!utiles.has(c)) await supprimerLog(c);
}
