// v1.10 (F37, F40) : fiche de mission (FDM) PDF : reconnaissance, lecture, et valeurs reportées sur les fiches du
// même jour (numéro de FDM, numéro d'étape, copilote du Carnet de vol, indicatif MILAN). PAX et FRET : jamais.
// Lecture par libellés et sections (comme le log), pas par positions fixes : 1 à n étapes, pages de manifestes
// ignorées. Entrée : éléments { str, x, y, page } (pdf.js, y vers le haut).

import { lignes } from './analyse.js';
import { numeroFdm } from './fiche.js';

const RE_TITRE = /FICHE\s+DE\s+MISSION\s+PR[EÉ]VISIONNELLE\s+N\s*[°º]\s*(\d{1,8})\s*\/\s*(\d{4})/i;
const RE_DATE = /Date\s+du\s+Vol\s*:\s*(\d{2})\/(\d{2})\/(\d{4})/i;
const RE_ETAPE = /^Etape\s*(\d{1,3})$/i;
const ROLES = ['CDB', 'PIL', 'PNC']; // v1.43 : ordre de l'équipage gardé dans la fiche
const RE_MILAN = /\bMILAN\s*([A-Z0-9]{1,4})\b/i;

// Type d'un PDF d'après son texte ('fdm', 'flyops', 'fuel', 'log' ou null) : voir documents.js.
export { typePdf } from './documents.js';

// Identifiant de l'enregistrement d'une FDM (une par journée) : « fdm-AAAAMMJJ ».
export const idFdm = (date) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(date || ''); return m ? `fdm-${m[3]}${m[2]}${m[1]}` : ''; };

// Lecture : { numero ('00912/2030'), fdm ('912/2030'), date ('05/03/2030'), indicatif (en-tête, '' si vide),
//             etapes: [{ n, dep, arr, pil, equipage, indicatif }] } ou null si ce n'est pas une FDM.
export function lireFdm(elements) {
  const els = elements.map((e) => ({ ...e, str: String(e.str) })).filter((e) => e.str.trim());
  const ls = lignes(els);
  const texte = ls.map((l) => l.texte).join('\n');
  const t = RE_TITRE.exec(texte);
  const d = RE_DATE.exec(texte);
  if (!t || !d) return null;
  const date = `${d[1]}/${d[2]}/${d[3]}`;
  // Sections de la fiche (dans l'ordre du document) ; tout s'arrête au premier « Manifeste ».
  const fin = ls.findIndex((l) => /^Manifeste\b/i.test(l.texte));
  const corps = fin >= 0 ? ls.slice(0, fin) : ls;
  const section = (re) => corps.findIndex((l) => re.test(l.texte));
  const titres = [/^D[ée]roulement de la Mission/i, /^Equipage/i, /^Service d.appartenance/i, /^Observations/i, /^Traitement de l.op[ée]ration/i]
    .map(section);
  const bornes = (i) => {
    const debut = titres[i];
    if (debut < 0) return [];
    const suivants = titres.filter((x) => x > debut);
    return corps.slice(debut + 1, suivants.length ? Math.min(...suivants) : corps.length);
  };
  const debutLigne = (l) => RE_ETAPE.exec(l.els[0].str.trim());

  // Déroulement : « EtapeN  DEP  date  heure  DEST  heure … »
  const etapes = [];
  for (const l of bornes(0)) {
    const m = debutLigne(l);
    if (!m) continue;
    const oaci = l.els.slice(1).map((e) => e.str.trim()).filter((s) => /^[A-Z]{4}$/.test(s));
    if (oaci.length < 2) continue;
    etapes.push({ n: +m[1], dep: oaci[0], arr: oaci[1], pil: '', equipage: '', indicatif: '' });
  }
  const parN = (n) => etapes.find((e) => e.n === n);

  // Équipage : colonne « PIL » (copilote), par la position de l'en-tête.
  const lignesEq = bornes(1);
  const entete = lignesEq.find((l) => l.els.some((e) => e.str.trim() === 'PIL'));
  const xPil = entete ? entete.els.find((e) => e.str.trim() === 'PIL').x : null;
  if (xPil !== null) {
    for (const l of lignesEq) {
      const m = debutLigne(l);
      const e = m && parN(+m[1]);
      if (!e) continue;
      const c = l.els.slice(1).filter((x) => Math.abs(x.x - xPil) < 25).sort((a, b) => Math.abs(a.x - xPil) - Math.abs(b.x - xPil))[0];
      if (c && /^[A-Za-z]{2,3}$/.test(c.str.trim())) e.pil = c.str.trim().toUpperCase();
    }
  }

  // v1.43 : équipage complet « CDB/PIL/PNC/PNC » : chaque case va à l'en-tête le plus proche (« PNC » peut revenir
  // plusieurs fois) ; les autres colonnes et les cases vides sont sautées. Tableau sur deux pages : en-tête relu.
  let colonnes = [];
  for (const l of lignesEq) {
    const m = debutLigne(l);
    if (!m) {
      const c = l.els.map((x) => ({ x: x.x, role: x.str.trim().toUpperCase() })).filter((x) => /^(?=.*[A-Z])[A-Z0-9]{2,}$/.test(x.role));
      if (c.some((x) => ROLES.includes(x.role))) colonnes = c;
      continue;
    }
    const e = parN(+m[1]);
    if (!e) continue;
    const lus = [];
    for (const x of l.els.slice(1)) {
      const t = x.str.trim();
      const c = colonnes.map((k) => ({ ...k, ecart: Math.abs(k.x - x.x) })).sort((a, b) => a.ecart - b.ecart)[0];
      if (c && c.ecart < 25 && ROLES.includes(c.role) && /^[A-Za-z]{2,3}$/.test(t)) lus.push({ rang: ROLES.indexOf(c.role), x: x.x, t: t.toUpperCase() });
    }
    e.equipage = lus.sort((a, b) => a.rang - b.rang || a.x - b.x).map((x) => x.t).join('/');
    e.pnc = lus.filter((x) => ROLES[x.rang] === 'PNC').map((x) => x.t).join(' / '); // v1.47 (F146)
  }

  // Observations : texte de la ligne de chaque étape (avec ses lignes suivantes s'il passe à la ligne).
  const obs = bornes(3);
  const reperes = obs.filter((l) => debutLigne(l)).map((l) => ({ n: +debutLigne(l)[1], page: l.page, y: l.y }));
  const textes = new Map();
  for (const l of obs) {
    for (const e of l.els) {
      if (RE_ETAPE.test(e.str.trim())) continue;
      // Étape dont le repère est juste au-dessus (ou à la même hauteur) sur la même page.
      const r = reperes.filter((x) => x.page === l.page && x.y >= e.y - 4).sort((a, b) => a.y - b.y)[0];
      if (r) textes.set(r.n, `${textes.get(r.n) || ''} ${e.str}`.trim());
    }
  }
  // F40 : « MILAN 9Q » → « 9Q » ; une étape sans MILAN reprend celui de l'étape précédente.
  let dernier = '';
  for (const e of etapes.slice().sort((a, b) => a.n - b.n)) {
    const m = RE_MILAN.exec(textes.get(e.n) || '');
    if (m) dernier = m[1].toUpperCase();
    e.indicatif = dernier;
  }

  // En-tête « Indicatif : … » (prioritaire s'il est rempli).
  let indicatif = '';
  const li = corps.find((l) => /Indicatif\s*:/i.test(l.texte));
  if (li) {
    const apres = li.texte.slice(li.texte.search(/Indicatif\s*:/i)).replace(/^Indicatif\s*:\s*/i, '').trim();
    const m = RE_MILAN.exec(apres) || /^([A-Z0-9]{1,4})\b/i.exec(apres);
    if (m) indicatif = m[1].toUpperCase();
  }
  return { numero: `${t[1]}/${t[2]}`, fdm: `${numeroFdm(t[1])}/${t[2]}`, date, indicatif, etapes };
}

// v1.47 (F146) : PNC d'une étape, au format « ABC / DEF ». FDM lue avant la v1.47 (colonnes pas gardées) : ce qui suit le
// copilote dans « equipage » ; copilote absent : ce qui suit le commandant.
const deux = (t) => t.slice(0, 2).join(' / '); // PSC : 2 trigrammes au plus
function pncEtape(e) {
  if (typeof e.pnc === 'string') return deux(e.pnc.split(' / '));
  const t = (e.equipage || '').split('/').filter(Boolean);
  const i = e.pil ? t.indexOf(e.pil) : -1;
  return deux(t.slice(i >= 0 ? i + 1 : 1));
}
// v1.43 : FDM lue avec l'équipage complet ? (non : importée avant la v1.43, à relire dans son PDF)
export const equipageLu = (fdm) => fdm.etapes.every((e) => typeof e.equipage === 'string');
// Équipage repris d'une nouvelle lecture du même PDF : seules les cases « equipage » des étapes sont remplies.
export function completerEquipage(fdm, relue) {
  for (const e of fdm.etapes) {
    const r = relue.etapes.find((x) => x.n === e.n && x.dep === e.dep && x.arr === e.arr) || {};
    e.equipage = r.equipage || ''; e.pnc = r.pnc || '';
  }
}
// Équipage seul posé sur les fiches du jour (toutes = false : seulement celles qui ne l'ont pas encore). → fiches changées.
export function poserEquipages(fdm, fichesDuJour, toutes) {
  return valeursFdm(fdm, fichesDuJour).filter((v) => {
    if (v.equipage === undefined || v.fiche.equipage === v.equipage || (!toutes && v.fiche.equipage !== undefined)) return false;
    v.fiche.equipage = v.equipage;
    if (!v.fiche.pscManuel) v.fiche.psc = v.psc; // v1.47 (F146)
    return true;
  }).map((v) => v.fiche);
}

// Valeurs de la FDM pour les fiches de sa date (triées par ordre chronologique) :
// [{ fiche, fdm, etape, copi, equipage, psc, indicatif }] (etape / copi / equipage / indicatif = '' quand rien ne correspond ;
// equipage non défini tant que la FDM, importée avant la v1.43, n'a pas été relue).
// Étape = ligne dont le départ ET l'arrivée sont ceux de la fiche ; plusieurs lignes identiques : dans l'ordre.
export function valeursFdm(fdm, fichesDuJour) {
  const libres = fdm.etapes.slice().sort((a, b) => a.n - b.n);
  const out = [];
  const lue = equipageLu(fdm);
  for (const f of fichesDuJour) {
    const i = libres.findIndex((e) => e.dep === f.dep && e.arr === f.arr);
    const e = i >= 0 ? libres.splice(i, 1)[0] : null;
    out.push({
      fiche: f, fdm: fdm.fdm, etape: e ? String(e.n) : '', copi: e ? e.pil : '',
      equipage: lue ? (e ? e.equipage : '') : undefined,
      psc: lue ? (e ? pncEtape(e) : '') : undefined,
      indicatif: fdm.indicatif || (e ? e.indicatif : ''),
    });
  }
  return out;
}

// Une valeur tapée à la main qui serait remplacée par une valeur différente de la FDM : [{ fiche, cle, avant, apres }].
export function conflitsFdm(valeurs) {
  const out = [];
  for (const v of valeurs) {
    const f = v.fiche;
    if (v.fdm && f.fdmManuel && f.fdm && f.fdm !== v.fdm) out.push({ fiche: f, cle: 'fdm', avant: f.fdm, apres: v.fdm });
    if (v.etape && f.etapeManuelle && f.etapeSource !== 'fdm' && f.etape && f.etape !== v.etape) out.push({ fiche: f, cle: 'etape', avant: f.etape, apres: v.etape });
    if (v.indicatif && f.indicatifSource === 'main' && f.indicatif && f.indicatif !== v.indicatif) out.push({ fiche: f, cle: 'indicatif', avant: f.indicatif, apres: v.indicatif });
    const c = f.carnet;
    if (v.copi && c && c.copiManuel && c.copi && c.copi !== v.copi) out.push({ fiche: f, cle: 'copi', avant: c.copi, apres: v.copi });
  }
  return out;
}

// Pose les valeurs de la FDM. garderMain : les valeurs tapées à la main (différentes) sont gardées.
// initCarnet(f) : crée le volet Carnet de la fiche s'il n'existe pas encore. Renvoie les fiches modifiées.
export function appliquerFdm(valeurs, { garderMain = false, initCarnet } = {}) {
  const conflit = new Set(garderMain ? conflitsFdm(valeurs).map((c) => `${c.fiche.id}:${c.cle}`) : []);
  const garde = (f, cle) => conflit.has(`${f.id}:${cle}`);
  const changees = new Set();
  const poser = (f, cle, v) => { if (f[cle] !== v) { f[cle] = v; changees.add(f); } };
  for (const v of valeurs) {
    const f = v.fiche;
    if (v.fdm && !garde(f, 'fdm')) { poser(f, 'fdm', v.fdm); poser(f, 'fdmManuel', false); }
    if (v.etape && !garde(f, 'etape')) { poser(f, 'etape', v.etape); poser(f, 'etapeManuelle', true); poser(f, 'etapeSource', 'fdm'); }
    if (v.indicatif && !garde(f, 'indicatif')) { poser(f, 'indicatif', v.indicatif); poser(f, 'indicatifSource', 'fdm'); }
    if (v.equipage !== undefined) poser(f, 'equipage', v.equipage); // v1.43 : jamais tapé à la main : toujours celui de la FDM
    if (v.psc !== undefined && !f.pscManuel) poser(f, 'psc', v.psc); // v1.47 (F146) : tapé à la main : gardé, sans question
    if (v.copi && !garde(f, 'copi')) {
      const c = initCarnet ? initCarnet(f) : f.carnet;
      if (c && (c.copi !== v.copi || c.copiManuel)) { c.copi = v.copi; c.copiManuel = false; changees.add(f); }
    }
  }
  return [...changees];
}
