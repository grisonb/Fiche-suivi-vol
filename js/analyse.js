// Lecture d'un log de nav (texte extrait par pdf.js) : s'appuie sur les libellés, pas sur des positions fixes.
// Entrée : liste d'éléments { str, x, y, page } (x, y = position PDF, y vers le haut).
// Sortie : { champs: {...}, manquants: [cles] }.

import { CHAMPS_LOG, CHAMPS_FACULTATIFS } from './fiche.js';

const MOIS = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
  janv: 1, fev: 2, fevr: 2, mars: 3, avr: 4, mai: 5, juin: 6, juil: 7, aout: 8, sept: 9, octo: 10, dece: 12,
};

const sansAccent = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const deux = (n) => String(n).padStart(2, '0');
const entier = (s) => { const m = /^\s*(\d{1,6})\s*$/.exec(s || ''); return m ? +m[1] : null; };

// Temps de vol en dixièmes d'heure, arrondi SUPÉRIEUR au dixième (1h15 → 1.3, 1h12 → 1.2).
export function dixiemesDHeure(minutes) {
  const d = Math.ceil(minutes / 6 - 1e-9);
  return `${Math.floor(d / 10)}.${d % 10}`;
}

// Regroupe les éléments en lignes (même page, même hauteur à ±2 pt), triées de haut en bas.
export function lignes(elements) {
  const els = elements.filter((e) => e.str && e.str.trim()).slice()
    .sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x);
  const out = [];
  for (const e of els) {
    const l = out[out.length - 1];
    if (l && l.page === e.page && Math.abs(l.y - e.y) <= 2) l.els.push(e);
    else out.push({ page: e.page, y: e.y, els: [e] });
  }
  for (const l of out) {
    l.els.sort((a, b) => a.x - b.x);
    l.texte = l.els.map((e) => e.str.trim()).join(' ');
  }
  return out;
}

// Valeur placée juste sous un libellé d'en-tête (ex. « ETE » puis « 1h15m »).
function valeurSous(elements, libelle) {
  const lib = elements.find((e) => e.str.trim().toLowerCase() === libelle.toLowerCase());
  if (!lib) return null;
  const sous = elements
    .filter((e) => e.page === lib.page && e.y < lib.y - 2 && e.y > lib.y - 30 && Math.abs(e.x - lib.x) < 20 && e.str.trim())
    .sort((a, b) => b.y - a.y);
  return sous.length ? sous[0].str.trim() : null;
}

// Premier entier (quantité) sur la ligne qui commence par le libellé, après la ligne d'en-tête « FUEL ».
function valeurLigneCarburant(ls, libelle, depuis) {
  const re = new RegExp('^' + libelle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i');
  for (let i = depuis; i < ls.length; i++) {
    const l = ls[i];
    if (!re.test(l.texte)) continue;
    for (const e of l.els.slice(1)) {
      const n = entier(e.str);
      if (n !== null) return { valeur: n, ligne: l };
    }
    // Libellé et valeur dans un même élément de texte.
    const m = new RegExp(re.source + '\\D*?(\\d+)\\s', 'i').exec(l.texte + ' ');
    if (m) return { valeur: +m[1], ligne: l };
  }
  return null;
}

export function analyserLog(elements) {
  const els = elements.map((e) => ({ ...e, str: String(e.str) }));
  const ls = lignes(els);
  const tout = ls.map((l) => l.texte).join('\n');
  const c = {};

  // En-tête : « AAAA — BBBB (Mon D, YYYY) in MILANxx as MILANyy (...) »
  let m = /\b([A-Z]{4})\s*[—–-]+\s*([A-Z]{4})\s*\(([^)]*\d{4})\)/.exec(tout);
  if (m) {
    c.dep = m[1]; c.arr = m[2];
    const d = sansAccent(m[3]).toLowerCase();
    let j, mo, a;
    let md = /([a-z]{3,5})\.?\s+(\d{1,2}),?\s+(\d{4})/.exec(d); // Mon D, YYYY
    if (md) { mo = MOIS[md[1].slice(0, 3)] || MOIS[md[1]]; j = +md[2]; a = +md[3]; }
    md = !mo && /(\d{1,2})\s+([a-z]{3,5})\.?\s+(\d{4})/.exec(d); // D mois. YYYY
    if (md) { j = +md[1]; mo = MOIS[md[2]] || MOIS[md[2].slice(0, 3)]; a = +md[3]; }
    md = !mo && /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(d);
    if (md) { j = +md[1]; mo = +md[2]; a = +md[3]; }
    if (mo && j) c.date = `${deux(j)}/${deux(mo)}/${a}`;
  } else {
    m = /\b([A-Z]{4})\s*[—–]\s*([A-Z]{4})\b/.exec(tout);
    if (m) { c.dep = m[1]; c.arr = m[2]; }
  }

  // Indicatif : « as MILANyy » → yy
  m = /\bas\s+MILAN\s*([A-Z0-9]+)/i.exec(tout);
  // v1.24 (F98) : pas d'indicatif MILAN, mais le numéro de coque « as M75 » → « 75 » (dernier recours ; une valeur
  // tapée à la main ou l'indicatif de la FDM restent prioritaires, comme pour l'indicatif du log).
  // v1.25 : tolérant : majuscules ou minuscules, espace ou caractère invisible entre « M » et les chiffres (ligne
  // découpée en plusieurs morceaux par pdf.js, recollés avec une espace).
  if (!m) m = /\bas[\s\u200b-\u200d\u2060\ufeff]+M[\s\u200b-\u200d\u2060\ufeff]*(\d{1,4})(?![0-9A-Z])/i.exec(tout);
  if (m) c.indicatif = m[1].toUpperCase();

  // ETE → dixièmes d'heure
  let ete = valeurSous(els, 'ETE');
  m = ete && /(\d+)\s*h\s*(\d+)/i.exec(ete);
  if (!m) m = /\bETE\b[^\n]*\n[^\n]*?(\d+)h\s*(\d+)m/i.exec(tout);
  if (m) c.tempsVol = dixiemesDHeure(+m[1] * 60 + +m[2]);

  // Distance totale
  const dist = valeurSous(els, 'Distance');
  m = dist && /(\d+)\s*NM/i.exec(dist);
  if (m) c.nm = String(+m[1]);

  // ETD / ETA en UTC (valeur en Z)
  for (const [lib, cle] of [['ETD', 'etd'], ['ETA', 'eta']]) {
    const v = valeurSous(els, lib);
    const mz = v && /(\d{1,2}):?(\d{2})\s*Z\b/i.exec(v);
    if (mz) c[cle] = deux(+mz[1]) + mz[2];
  }

  // Altitude (FL)
  const alt = valeurSous(els, 'Altitude');
  m = alt && /FL\s*(\d{2,3})/i.exec(alt);
  if (m) c.fl = String(+m[1]);

  // Tableau FUEL
  const iFuel = Math.max(0, ls.findIndex((l) => /^FUEL\b/i.test(l.texte)));
  const dest = valeurLigneCarburant(ls, 'Destination', iFuel);
  if (dest) c.conso = String(dest.valeur);
  const taxi = valeurLigneCarburant(ls, 'Taxi', iFuel);
  const total = valeurLigneCarburant(ls, 'Total', iFuel);
  if (taxi && total) c.fuelTO = String(total.valeur - taxi.valeur);
  // Mini décollage par défaut (v1.6) : ligne « Min required » du tableau FUEL, valeur prise telle quelle.
  const minReq = valeurLigneCarburant(ls, 'Min required', iFuel);
  if (minReq) c.miniKg = String(minReq.valeur);
  const atterr = valeurLigneCarburant(ls, 'Landing', iFuel);
  if (atterr) c.fuelLdg = String(atterr.valeur);
  const ligneAltFuel = ls.slice(iFuel).find((l) => /^Alternate Fuel\b/i.test(l.texte));
  if (ligneAltFuel) {
    const n = ligneAltFuel.els.slice(1).map((e) => entier(e.str)).find((v) => v !== null);
    if (n != null) c.altFuel = String(n);
  }

  // Dégagements : un bloc « ALTERNATE #n CCCC / ROUTE: ... » par dégagement (v1.27, F104 : 1 ou 2 dégagements).
  // Distance : valeur REM (colonne DIST) de la ligne des coordonnées du premier point du bloc.
  // Carburant (2 dégagements) : colonne USED de la dernière ligne du bloc (celle du terrain de dégagement) ; le tableau
  // FUEL ne donne que celui du dégagement le plus lointain (« Alternate Fuel CCCC »).
  const enteteDist = els.find((e) => e.str.trim() === 'DIST');
  const xDist = enteteDist ? enteteDist.x : null;
  const enteteUsed = els.find((e) => e.str.trim() === 'USED');
  const xUsed = enteteUsed ? enteteUsed.x : null;
  const reCoord = /^[NS]\d{2,4}(\.\d+)?\/[EW]\d{3,5}(\.\d+)?$/;
  const debuts = [];
  ls.forEach((l, i) => { const a = /\bALTERNATE\s*#?\s*(\d)\s+([A-Z]{4})\b/i.exec(l.texte); if (a) debuts.push({ i, n: +a[1], code: a[2].toUpperCase() }); });
  const degagements = debuts.filter((d, k) => debuts.findIndex((x) => x.n === d.n) === k).sort((a, b) => a.n - b.n).slice(0, 2).map((d) => {
    const fin = (debuts.find((x) => x.i > d.i) || { i: ls.length }).i;
    const g = { code: d.code, dist: '', fuel: '' };
    const lc = ls.slice(d.i + 1, Math.min(fin, d.i + 8)).find((l) => reCoord.test(l.els[0].str.trim()));
    if (lc) {
      const ents = lc.els.slice(1).filter((e) => entier(e.str) !== null);
      let choix = null;
      if (xDist !== null) {
        const proches = ents.filter((e) => Math.abs(e.x - xDist) < 25).sort((a, b) => Math.abs(a.x - xDist) - Math.abs(b.x - xDist));
        choix = proches[0] || null;
      }
      if (!choix) {
        // Repli : dernier entier avant une durée « h:mm ».
        const iDuree = lc.els.findIndex((e) => /^\d+:\d{2}$/.test(e.str.trim()));
        const avant = ents.filter((e) => iDuree < 0 || lc.els.indexOf(e) < iDuree);
        choix = avant[avant.length - 1] || null;
      }
      if (choix) g.dist = String(entier(choix.str));
    }
    const derniere = ls.slice(d.i + 1, fin).filter((l) => l.els[0].str.trim().toUpperCase() === d.code && l.els.length > 4).pop();
    if (derniere && xUsed !== null) {
      const u = derniere.els.slice(1).filter((e) => entier(e.str) !== null && Math.abs(e.x - xUsed) < 15).sort((a, b) => Math.abs(a.x - xUsed) - Math.abs(b.x - xUsed))[0];
      if (u) g.fuel = String(entier(u.str));
    }
    return g;
  });
  const fuelTableau = (code) => { const r = new RegExp('Alternate Fuel\\s+' + code + '\\s+(\\d+)', 'i').exec(tout); return r ? r[1] : ''; };
  if (degagements.length === 2) {
    // 1er dégagement : ligne du dessus ; 2e : ligne imprimée « ALT: »
    const [d1, d2] = degagements;
    c.altHautCode = d1.code; c.altHautDist = d1.dist; c.altHautFuel = d1.fuel || fuelTableau(d1.code);
    c.altCode = d2.code; c.altDist = d2.dist; c.altFuel = fuelTableau(d2.code) || d2.fuel;
  } else if (degagements.length === 1) {
    // Un seul dégagement : comme avant (carburant du tableau FUEL, sinon celui du bloc)
    c.altCode = degagements[0].code; c.altDist = degagements[0].dist;
    if (!c.altFuel) c.altFuel = fuelTableau(c.altCode) || degagements[0].fuel;
  }
  if (degagements.length !== 2) { c.altHautCode = ''; c.altHautDist = ''; c.altHautFuel = ''; }

  const champs = {};
  for (const k of CHAMPS_LOG) champs[k] = c[k] ?? '';
  const manquants = CHAMPS_LOG.filter((k) => !champs[k] && !CHAMPS_FACULTATIFS.includes(k));
  // Valeurs par défaut des cases « Mini Décollage pour » : kg = « Min required », OACI = destination.
  const defauts = { miniKg: c.miniKg || '', miniCode: c.arr || '' };
  return { champs, manquants, defauts };
}

// Extraction du texte d'un PDF avec pdf.js (navigateur ou Node).
export async function lireElementsPdf(pdfjs, octets) {
  const doc = await pdfjs.getDocument({ data: octets, isEvalSupported: false }).promise;
  const els = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    for (const it of tc.items) {
      if (it.str && it.str.trim()) els.push({ str: it.str, x: it.transform[4], y: it.transform[5], page: p });
    }
  }
  await doc.destroy();
  return els;
}
