// Conservation des fiches sur l'appareil (IndexedDB) : fermer l'appli ne les perd pas.
const BASE = 'fiche-suivi-vol';
const MAGASIN = 'fiches';

function ouvrir() {
  return new Promise((ok, ko) => {
    const r = indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(MAGASIN, { keyPath: 'id' });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
}

async function transaction(mode, action) {
  const db = await ouvrir();
  return new Promise((ok, ko) => {
    const tx = db.transaction(MAGASIN, mode);
    const res = action(tx.objectStore(MAGASIN));
    tx.oncomplete = () => { db.close(); ok(res && 'result' in res ? res.result : undefined); };
    tx.onerror = () => { db.close(); ko(tx.error); };
  });
}

export const toutesLesFiches = () => transaction('readonly', (s) => s.getAll());
export const enregistrerFiche = (f) => transaction('readwrite', (s) => s.put(f));
export const supprimerFiche = (id) => transaction('readwrite', (s) => s.delete(id));
export const toutEffacer = () => transaction('readwrite', (s) => s.clear());
