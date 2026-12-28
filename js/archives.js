// v1.18 (F85) : missions archivées. Une archive = TOUT ce que l'appli garde pour la mission (fiches avec saisies,
// notes et volet Carnet de chaque étape ; FDM, FLYOPS, FUEL, GENDEC, CREW, W&B, DIVERS) + les PDF d'origine.
// Gardée sur l'appareil seulement (IndexedDB, jamais synchronisée) ; « Exporter » en fait UN fichier .json
// (PDF en base64) qu'on peut réimporter sans doublon (même mission = même identifiant).
import { ID_NAS } from './drive.js';
import * as stock from './stockage.js';
import { ordonnerEtapes } from './fiche.js';

export const FORMAT = 'fiche-suivi-vol-mission';
const TYPES_DOCS = ['fdm', 'flyops', 'fuel', 'gendec', 'crew', 'wb', 'divers'];
export const estDoc = (x) => TYPES_DOCS.includes(x && x.type);

// Clé « AAAAMMJJ » d'une date « JJ/MM/AAAA ».
const cleDate = (d) => { const m = /^(\d\d)\/(\d\d)\/(\d{4})$/.exec(d || ''); return m ? `${m[3]}${m[2]}${m[1]}` : ''; };

// Nom automatique : dates + numéro(s) de FDM + routes, ex. « 05/03–06/03/2030 · FDM 912/2030 · AAAA–BBBB–CCCC ».
// etapes : fiches d'étape déjà triées (ordre de l'appli).
export function nomMission(etapes, docs) {
  const dates = [...new Set(etapes.map((f) => f.date).filter((d) => cleDate(d)))].sort((a, b) => cleDate(a).localeCompare(cleDate(b)));
  let tDates = '';
  if (dates.length === 1) tDates = dates[0];
  else if (dates.length > 1) {
    const a = dates[0], b = dates[dates.length - 1];
    tDates = a.slice(6) === b.slice(6) ? `${a.slice(0, 5)}–${b}` : `${a}–${b}`;
  }
  const fdms = [...new Set(docs.filter((d) => d.type === 'fdm' && d.fdm).map((d) => d.fdm))];
  const tFdm = fdms.length ? `FDM ${fdms.join(' + ')}` : '';
  // Routes : départ–arrivée enchaînés ; une étape qui ne part pas de l'arrivée précédente ouvre une nouvelle route.
  const routes = [];
  for (const f of etapes) {
    const dep = f.dep || '????', arr = f.arr || '????';
    const r = routes[routes.length - 1];
    if (r && r[r.length - 1] === dep) r.push(arr); else routes.push([dep, arr]);
  }
  const tRoutes = routes.map((r) => r.join('–')).join(' / ');
  return [tDates, tFdm, tRoutes].filter(Boolean).join(' · ') || 'Mission sans étape';
}

// Identifiant : empreinte des identifiants des étapes (la même mission archivée deux fois, ou réimportée, garde
// le même identifiant : elle remplace l'ancienne au lieu de faire un doublon).
export async function idMission(enregs) {
  const ids = enregs.filter((x) => !estDoc(x)).map((x) => x.id).sort();
  const base = ids.length ? ids : enregs.map((x) => x.id).sort();
  return `arch-${(await stock.empreinte(new TextEncoder().encode(base.join('|')))).slice(0, 24)}`;
}

const copie = (x) => JSON.parse(JSON.stringify(x));

// Construit l'archive de la mission en cours : enregs = tout le magasin « fiches » ; etapes = fiches triées.
export async function construire(enregs, etapes) {
  const docs = enregs.filter(estDoc);
  const cles = [...new Set(enregs.map((x) => x.log).filter(Boolean))];
  const pdfs = [];
  for (const cle of cles) {
    const l = await stock.lireLog(cle).catch(() => null);
    if (l && l.octets) pdfs.push({ cle, octets: l.octets, nom: l.nom || '' });
  }
  const json = copie(enregs);
  const taille = JSON.stringify(json).length + pdfs.reduce((n, p) => n + p.octets.byteLength, 0);
  const a = {
    id: await idMission(json), nom: nomMission(etapes, docs), creeLe: Date.now(), taille,
    etapes: etapes.length, enregs: json, pdfs: pdfs.map((p) => p.cle),
    manquants: cles.filter((c) => !pdfs.some((p) => p.cle === c)),
  };
  return { archive: a, pdfs };
}

// Archive la mission : remplace une archive de même identifiant (et celle d'où la mission a été reprise).
export async function archiver(enregs, etapes, idReprise = '') {
  const { archive, pdfs } = await construire(enregs, etapes);
  await stock.enregistrerArchive(archive, pdfs);
  if (idReprise && idReprise !== archive.id && await stock.lireArchive(idReprise)) await stock.supprimerArchive(idReprise);
  return archive;
}

// ---------- Fichier d'export ----------
function enBase64(buf) {
  const o = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < o.length; i += 0x8000) s += String.fromCharCode.apply(null, o.subarray(i, i + 0x8000));
  return btoa(s);
}
function depuisBase64(t) {
  const s = atob(t);
  const o = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i);
  return o;
}

export async function fichierExport(id) {
  const a = await stock.lireArchive(id);
  if (!a) throw new Error('archive introuvable');
  const pdfs = [];
  for (const cle of a.pdfs || []) {
    const p = await stock.lirePdfArchive(cle).catch(() => null);
    if (p) pdfs.push({ cle, nom: p.nom || '', b64: enBase64(p.octets) });
  }
  const contenu = { format: FORMAT, version: 1, id: a.id, nom: a.nom, creeLe: a.creeLe, etapes: a.etapes, enregs: a.enregs.filter((x) => x.id !== ID_NAS), pdfs };
  const nomFichier = `Mission ${a.nom}`.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').slice(0, 120) + '.json';
  return { texte: JSON.stringify(contenu), nomFichier };
}

// Fichier .json d'une mission exportée ? (lecture du début seulement)
export const estFichierMission = (texteDebut) => /^\s*\{\s*"format"\s*:\s*"fiche-suivi-vol-mission"/.test(texteDebut);

// Importe un fichier exporté : { etat: 'ajoutee' | 'deja' | 'remplacee', archive }. PDF vérifiés (empreinte).
export async function importer(texte) {
  let c;
  try { c = JSON.parse(texte); } catch (_) { throw new Error('fichier illisible'); }
  if (!c || c.format !== FORMAT || !Array.isArray(c.enregs)) throw new Error('ce n’est pas une mission exportée');
  const enregs = c.enregs.filter((x) => x && typeof x.id === 'string' && x.id !== ID_NAS); // v1.61 : jamais les réglages Drive
  const id = await idMission(enregs);
  const pdfs = [];
  for (const p of c.pdfs || []) {
    if (!p || typeof p.b64 !== 'string') continue;
    const o = depuisBase64(p.b64);
    if (await stock.empreinte(o) !== p.cle) continue; // abîmé : ignoré
    pdfs.push({ cle: p.cle, octets: o.buffer, nom: p.nom || '' });
  }
  const avant = await stock.lireArchive(id);
  if (avant && JSON.stringify(avant.enregs) === JSON.stringify(enregs)) return { etat: 'deja', archive: avant };
  const archive = {
    id, nom: String(c.nom || 'Mission importée').slice(0, 200), creeLe: +c.creeLe || Date.now(),
    taille: JSON.stringify(enregs).length + pdfs.reduce((n, p) => n + p.octets.byteLength, 0),
    etapes: enregs.filter((x) => !estDoc(x)).length, enregs, pdfs: pdfs.map((p) => p.cle),
    manquants: [...new Set(enregs.map((x) => x.log).filter(Boolean))].filter((k) => !pdfs.some((p) => p.cle === k)),
  };
  await stock.enregistrerArchive(archive, pdfs);
  return { etat: avant ? 'remplacee' : 'ajoutee', archive };
}

// Mo lisibles.
export const texteTaille = (o) => (o >= 1048576 ? `${(o / 1048576).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(o / 1024))} Ko`);

// v1.19 (F87) : fiche descriptive envoyée au NAS avec l'archive (liste de tous les appareils).
export function metaArchive(a) {
  const etapes = ordonnerEtapes((a.enregs || []).filter((x) => !estDoc(x))); // v1.35 (F132) : ordre du log
  const docs = (a.enregs || []).filter(estDoc);
  const dates = [...new Set(etapes.map((f) => f.date).filter((d) => cleDate(d)))].sort((x, y) => cleDate(x).localeCompare(cleDate(y)));
  const fdm = [...new Set(docs.filter((d) => d.type === 'fdm' && d.fdm).map((d) => d.fdm))];
  const routes = [];
  for (const f of etapes) {
    const dep = f.dep || '????', arr = f.arr || '????';
    const r = routes[routes.length - 1];
    if (r && r[r.length - 1] === dep) r.push(arr); else routes.push([dep, arr]);
  }
  return { nom: a.nom, dates, fdm, trajets: routes.map((r) => r.join('–')).join(' / '), etapes: etapes.length, archiveLe: a.creeLe || 0 };
}

// v1.19 (F88) : relit une archive ENREGISTRÉE et vérifie qu'elle est complète (fiches, documents, tous les PDF).
// → { ok, fiches, documents, taille, manque: [raisons] }
export async function verifier(id, attendus = null) {
  const a = await stock.lireArchive(id).catch(() => null);
  if (!a || !Array.isArray(a.enregs)) return { ok: false, manque: ['archive introuvable après l’enregistrement'] };
  const fiches = a.enregs.filter((x) => !estDoc(x)).length;
  const documents = a.enregs.filter(estDoc).length;
  const manque = [];
  if (attendus && a.enregs.length !== attendus) manque.push(`${attendus - a.enregs.length} élément(s) manquant(s)`);
  const cles = [...new Set(a.enregs.map((x) => x.log).filter(Boolean))];
  let absents = 0;
  for (const c of cles) {
    const p = await stock.lirePdfArchive(c).catch(() => null);
    if (!p || !p.octets || !p.octets.byteLength) absents++;
  }
  if (absents) manque.push(`${absents} PDF manquant(s)`);
  return { ok: !manque.length, fiches, documents, taille: a.taille || 0, manque };
}
// « 3,4 Mo » (au moins 0,1 Mo)
export const texteMo = (o) => `${Math.max(0.1, Math.round(o / 104857.6) / 10).toFixed(1).replace('.', ',')} Mo`;
