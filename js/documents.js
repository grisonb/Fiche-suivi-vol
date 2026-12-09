// v1.10 (F37, F42) : PDF importés par « Import. PDF » : reconnaissance par le texte (log de nav, FDM, FLYOPS, FUEL),
// lecture des confirmations FLYOPS et des ordres de carburant FUEL, et rattachement des FUEL aux étapes.
// Rien de ces deux documents n'est reporté sur la fiche : ils sont seulement gardés, synchronisés et affichés.
// Entrée : éléments { str, x, y, page } (pdf.js, y vers le haut).

import { lignes } from './analyse.js';

const RE_FDM_TITRE = /FICHE\s+DE\s+MISSION\s+PR[EÉ]VISIONNELLE\s+N\s*[°º]\s*\d/i;
const RE_FDM_DATE = /Date\s+du\s+Vol\s*:\s*\d{2}\/\d{2}\/\d{4}/i;
const RE_LOG = /\b[A-Z]{4}\s*[—–-]+\s*[A-Z]{4}\s*\([^)]*\d{4}\)\s*in\b/;
const texteDe = (elements) => lignes(elements.map((e) => ({ ...e, str: String(e.str) }))).map((l) => l.texte).join('\n');

// 'fdm' | 'wb' | 'crew' | 'gendec' | 'flyops' | 'fuel' | 'log' | null (null = DIVERS depuis la v1.13)
export function typePdf(elements) {
  const t = texteDe(elements);
  if (RE_FDM_TITRE.test(t) && RE_FDM_DATE.test(t)) return 'fdm';
  if (estWb(t)) return 'wb';
  const pv = lirePagesVol(elements);
  if (pv.length) return pv[0].type;
  if (/FLIGHT\s+CONFIRMATION/i.test(t) && /Book\s+number\s*:/i.test(t) && /SCHEDULE/i.test(t)) return 'flyops';
  const f = lireFuel(elements);
  if (f) return 'fuel';
  if (RE_LOG.test(t)) return 'log';
  return null;
}

const deux = (n) => String(n).padStart(2, '0');
const MOIS = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
  janv: 1, fev: 2, fevr: 2, mars: 3, avr: 4, mai: 5, juin: 6, juil: 7, aout: 8, sept: 9, octo: 10, dece: 12,
};
const sansAccent = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
// « 04-03-30 » → « 04/03/2030 »
const dateCourte = (s) => { const m = /^(\d{2})-(\d{2})-(\d{2})$/.exec(s); return m ? `${m[1]}/${m[2]}/20${m[3]}` : ''; };

// ---------- FLYOPS ----------
// { book, version (nombre), vols: [{ date, dep, etd, eta, arr, dateArr }], dates: ['04/03/2030', …] } ou null.
export function lireFlyops(elements) {
  const ls = lignes(elements.map((e) => ({ ...e, str: String(e.str) })).filter((e) => e.str.trim()));
  const t = ls.map((l) => l.texte).join('\n');
  if (!/FLIGHT\s+CONFIRMATION/i.test(t)) return null;
  const b = /Book\s+number\s*:\s*([A-Za-z0-9][A-Za-z0-9.\-_/]*)/i.exec(t);
  if (!b) return null;
  const v = /Version\s*:\s*V?\s*(\d{1,3})/i.exec(t);
  const debut = ls.findIndex((l) => /^SCHEDULE\b/i.test(l.texte));
  if (debut < 0) return null;
  const vols = [];
  for (const l of ls.slice(debut + 1)) {
    if (/^(REQUESTED SERVICES|CATERING|HANDLING)\b/i.test(l.texte)) break;
    const mots = l.els.map((e) => e.str.trim());
    if (!/^\d{2}-\d{2}-\d{2}$/.test(mots[0] || '')) continue;
    const oaci = mots.filter((s) => /^[A-Z]{4}$/.test(s));
    const heures = mots.filter((s) => /^\d{2}:\d{2}$/.test(s));
    const dates = mots.filter((s) => /^\d{2}-\d{2}-\d{2}$/.test(s));
    if (oaci.length < 2 || heures.length < 2) continue;
    vols.push({ date: dateCourte(dates[0]), dep: oaci[0], etd: heures[0].replace(':', ''), eta: heures[1].replace(':', ''), arr: oaci[1], dateArr: dateCourte(dates[1] || dates[0]) });
  }
  if (!vols.length) return null;
  const dates = [...new Set(vols.flatMap((x) => [x.date, x.dateArr]).filter(Boolean))];
  return { book: b[1], version: v ? +v[1] : 1, vols, dates };
}
export const idFlyops = (book) => `flyops-${String(book).replace(/[^A-Za-z0-9_-]/g, '_')}`.slice(0, 64);

// ---------- FUEL ----------
// Ordre de carburant : escale (code OACI de « LOCATION »), ETA et ETD (« March 4, 2030 1630 - GMT »).
// Reconnu par ces trois repères (n'importe quel fournisseur) : LOCATION avec un code OACI, au moins une heure ETA ou
// ETD datée, et le mot FUEL. { oaci, oacis, eta: 'AAAA-MM-JJTHH:MM' | '', etd: … } ou null.
function dateHeure(texteComplet, lib) {
  // v1.13 (F48) : heures lues dans la partie SCHEDULE (mois en toutes lettres), jamais dans l'en-tête (« ETA 3/11/2030 »,
  // date à l'américaine).
  const i = texteComplet.search(/\bSCHEDULE\b/i);
  const texte = i >= 0 ? texteComplet.slice(i) : texteComplet;
  const re = new RegExp(`\\b${lib}\\s*:\\s*([^\\n]*)`, 'i');
  const m = re.exec(texte);
  if (!m) return '';
  const s = sansAccent(m[1]).toLowerCase();
  let d = /([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})\s+(\d{1,2}):?(\d{2})\b/.exec(s); // March 4, 2030 1630
  if (d) { const mo = MOIS[d[1].slice(0, 3)] || MOIS[d[1].slice(0, 4)]; if (mo) return `${d[3]}-${deux(mo)}-${deux(+d[2])}T${deux(+d[4])}:${d[5]}`; }
  d = /(\d{1,2})\s+([a-z]{3,9})\.?\s+(\d{4})\s+(\d{1,2}):?(\d{2})\b/.exec(s); // 4 March 2030 1630
  if (d) { const mo = MOIS[d[2].slice(0, 3)] || MOIS[d[2].slice(0, 4)]; if (mo) return `${d[3]}-${deux(mo)}-${deux(+d[1])}T${deux(+d[4])}:${d[5]}`; }
  d = /(\d{4})-(\d{2})-(\d{2})[ t](\d{2}):?(\d{2})/.exec(s); // 2030-03-04 1630
  if (d) return `${d[1]}-${d[2]}-${d[3]}T${d[4]}:${d[5]}`;
  return '';
}
export function lireFuel(elements) {
  const t = texteDe(elements);
  if (!/\bFUEL\b/i.test(t)) return null;
  const loc = /\bLOCATION\s*:\s*([^\n]*)/i.exec(t);
  if (!loc) return null;
  // Code OACI de l'escale : en fin de ligne (« Ville - VILLE - XXXX »), sinon en début (« XXXX / Ville »), sinon entre
  // parenthèses, sinon le dernier mot de 4 majuscules (un nom de ville comme « NICE » ne doit pas passer devant).
  const l = loc[1].trim();
  const m = /(?:^|[\s\-–/(])([A-Z]{4})\s*\)?\s*$/.exec(l) || /^([A-Z]{4})\b/.exec(l) || /\(([A-Z]{4})\)/.exec(l);
  // Tous les mots de 4 majuscules de la ligne restent candidats (oacis) : c'est le départ ou l'arrivée d'une étape
  // qui tranche au rattachement.
  const codes = l.match(/\b[A-Z]{4}\b/g) || [];
  const oaci = m ? m[1] : codes.length ? codes[codes.length - 1] : '';
  if (!oaci) return null;
  const eta = dateHeure(t, 'ETA');
  const etd = dateHeure(t, 'ETD');
  if (!eta && !etd) return null;
  return { oaci, oacis: [...new Set([oaci, ...codes])], eta, etd };
}
export const idFuel = (u) => `fuel-${u.oaci}-${(u.eta || 'x').replace(/\D/g, '')}-${(u.etd || 'x').replace(/\D/g, '')}`;

// ---------- Rattachement des FUEL aux étapes ----------
export const ECART_MAX_MIN = 180; // 3 h
const minutes = (iso) => { const t = Date.parse(`${iso}:00Z`); return Number.isFinite(t) ? t / 60000 : null; };
// Départ et arrivée de la fiche (UTC, minutes) : date + ETD ; ETA (lendemain si elle est avant l'ETD ; sans ETA :
// ETD + temps de vol).
export function horairesFiche(f) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(f.date || '');
  const h = (v) => { const x = /^(\d{2})(\d{2})$/.exec(v || ''); return x ? +x[1] * 60 + +x[2] : null; };
  if (!m) return { depart: null, arrivee: null };
  const jour = Date.UTC(+m[3], +m[2] - 1, +m[1]) / 60000;
  const d = h(f.etd);
  // Sans ETA : ETD + temps de vol (heures, dixièmes).
  const tv = parseFloat(String(f.tempsVol || '').replace(',', '.'));
  const a = h(f.eta) ?? (d !== null && Number.isFinite(tv) ? (d + Math.round(tv * 60)) % 1440 : null);
  return { depart: d === null ? null : jour + d, arrivee: a === null ? null : jour + a + (d !== null && a < d ? 1440 : 0) };
}
const escaleDe = (u, oaci) => (u.oacis && u.oacis.length ? u.oacis : [u.oaci]).includes(oaci);
// FUEL possibles pour un côté d'une fiche ('depart' : escale = départ de la fiche, ETD du FUEL ; 'arrivee' : escale =
// arrivée, ETA du FUEL), à moins de 3 h, du plus proche au plus lointain : [{ fuel, ecart }].
export function fuelsPour(f, cote, fuels) {
  const ref = horairesFiche(f)[cote];
  const oaci = cote === 'depart' ? f.dep : f.arr;
  if (ref === null || !oaci) return [];
  return fuels
    .filter((u) => escaleDe(u, oaci))
    .map((u) => ({ fuel: u, ecart: (() => { const t = minutes(cote === 'depart' ? u.etd : u.eta); return t === null ? null : Math.abs(t - ref); })() }))
    .filter((x) => x.ecart !== null && x.ecart <= ECART_MAX_MIN)
    .sort((a, b) => a.ecart - b.ecart);
}
// Côtés de fiches qu'un FUEL désigne : [{ fiche, cote }].
export function usagesFuel(u, fiches) {
  const out = [];
  for (const f of fiches) for (const cote of ['depart', 'arrivee']) if (fuelsPour(f, cote, [u]).length) out.push({ fiche: f, cote });
  return out;
}
// Étapes à cette escale proches (± 1 jour) de l'ETA ou de l'ETD du FUEL, même à plus de 3 h : sert à prévenir
// quand un FUEL ne correspond à aucun départ ni aucune arrivée alors que des étapes existent ce jour-là.
export function etapesProches(u, fiches) {
  const refs = [u.eta, u.etd].map(minutes).filter((x) => x !== null);
  return fiches.filter((f) => {
    const h = horairesFiche(f);
    return (escaleDe(u, f.dep) && h.depart !== null && refs.some((r) => Math.abs(r - h.depart) <= 1440))
      || (escaleDe(u, f.arr) && h.arrivee !== null && refs.some((r) => Math.abs(r - h.arrivee) <= 1440));
  });
}
// « 10/12 16:30 »
export const texteHeure = (iso) => { const m = /^\d{4}-(\d{2})-(\d{2})T(\d{2}:\d{2})$/.exec(iso || ''); return m ? `${m[2]}/${m[1]} ${m[3]}` : ''; };

// ---------- v1.13 (F49, F51) : GENDEC et CREW MANIFEST, une page = une étape ----------
// Type reconnu au TITRE de chaque page : « CREW MANIFEST » → crew, « GENERAL DECLARATION » → gendec (le pied de page
// « GenDec » des deux types n'est jamais utilisé). Seuls la date, le départ et l'arrivée sont lus ; rien d'autre (aucun
// nom, aucun passeport) : le PDF reste tel quel. [{ page (1…n), type, date 'JJ/MM/AAAA', dep, arr }] ou [].
export function lirePagesVol(elements) {
  const pages = [...new Set(elements.map((e) => e.page))].sort((a, b) => a - b);
  const out = [];
  for (const p of pages) {
    const ls = lignes(elements.filter((e) => e.page === p).map((e) => ({ ...e, str: String(e.str) })).filter((e) => e.str.trim()));
    const titres = ls.map((l) => l.texte.trim());
    const type = titres.some((t) => /^CREW\s+MANIFEST\b/i.test(t)) ? 'crew'
      : titres.some((t) => /^GENERAL\s+DECLARATION\b/i.test(t)) ? 'gendec' : null;
    if (!type) continue;
    const t = titres.join('\n');
    const d = /Date(?:\s+of\s+flight)?\s*\((?:DD\/MM\/YYYY|Day\/Month\/Year)\)[\s.:]*(\d{2})\/(\d{2})\/(\d{4})/i.exec(t);
    const dep = /Departure\s+from[\s.:]*[^()\n]*\(([A-Z]{4})\)/i.exec(t);
    const arr = /Arrival\s+at[\s.:]*[^()\n]*\(([A-Z]{4})\)/i.exec(t);
    if (!d || !dep || !arr) continue;
    out.push({ page: p, type, date: `${d[1]}/${d[2]}/${d[3]}`, dep: dep[1], arr: arr[1] });
  }
  // Un seul type par fichier (le premier trouvé) : un PDF mélangé n'est pas « deviné ».
  return out.filter((x) => x.type === (out[0] && out[0].type));
}
// ---------- v1.15 (F66) : W&B (feuille de chargement / centrage DASH 8 Q400, exportée en PDF) ----------
// Reconnue au contenu : « DASH 8 Q400 » + « Feuille de chargement » ou « Feuille de centrage ». Tout le PDF va sur
// UNE étape. Seuls sont lus, dans l'en-tête de la 1re page qui en a un : Trajet (« XXXX-YYYY »), Vol (numéro) et
// Date (JJ/MM/AAAA). Rien d'autre (ni immatriculation, ni équipage) ; rien n'est reporté sur la fiche.
const estWb = (t) => /DASH\s*8\s*Q\s*400/i.test(t) && /Feuille\s+de\s+(chargement|centrage)/i.test(t);
export function lireWb(elements) {
  const pages = [...new Set(elements.map((e) => e.page))].sort((a, b) => a - b);
  for (const p of pages) {
    const els = elements.filter((e) => e.page === p && String(e.str).trim());
    const lib = els.find((e) => /^Trajet$/i.test(String(e.str).trim()));
    if (!lib) continue;
    const rangee = els.filter((e) => e.y < lib.y - 2 && e.y > lib.y - 20);
    const trajet = rangee.map((e) => /^([A-Z]{4})\s*-\s*([A-Z]{4})$/.exec(String(e.str).trim())).find(Boolean);
    const date = rangee.map((e) => /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(e.str).trim())).find(Boolean);
    const libVol = els.find((e) => Math.abs(e.y - lib.y) < 2 && /^vol$/i.test(String(e.str).trim()));
    let vol = '';
    if (libVol) {
      const nums = rangee.filter((e) => /^\d{1,2}$/.test(String(e.str).trim())).sort((a, b) => Math.abs(a.x - libVol.x) - Math.abs(b.x - libVol.x));
      if (nums.length && Math.abs(nums[0].x - libVol.x) < 30) vol = String(+String(nums[0].str).trim());
    }
    if (!trajet || !date) continue;
    return { dep: trajet[1], arr: trajet[2], date: `${date[1]}/${date[2]}/${date[3]}`, vol };
  }
  return null;
}
export const idWb = (x) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(x.date); return `wb-${m[3]}${m[2]}${m[1]}-${x.dep}-${x.arr}-${x.vol || 'x'}`; };

// Identifiant d'une page rangée : « gendec-AAAAMMJJ-DEP-ARR-n » (n = 1re, 2e… même étape le même jour).
export const idPageVol = (type, x, n) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(x.date); return `${type}-${m[3]}${m[2]}${m[1]}-${x.dep}-${x.arr}-${n}`; };
