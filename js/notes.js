// Notes de la moitié basse de la fiche : modèle, coupure des lignes, rendu écran (SVG) et PDF.
// La coupure des lignes est calculée ici avec les mesures des polices PDF (Helvetica / Helvetica-Bold) :
// l'écran et le PDF posent exactement les mêmes mots aux mêmes endroits.
//
// Note : { id, x, y, l, h, runs: [{ t, taille (pt), couleur, gras, souligne }] }  (x, y, l, h en unités 827)
// v1.14 (F52) : plus de cadre ; la taille est automatique (largeur = ligne la plus longue, hauteur = lignes) : l et h
// sont recalculés (tailleAuto) et ne servent qu'à toucher / déplacer la note. Les lignes passent à la ligne au bord
// droit imprimable de la fiche (ZONE_NOTES.droite). Les notes d'avant (taille choisie à la main) suivent ces règles :
// tout leur texte est affiché (plus de lignes cachées sous un cadre trop petit), styles inchangés.

import { S, ZONE_NOTES, BLEU, BAS_IMPRIMABLE, bordDroitNote } from './fiche.js';
import { largeur } from './polices.js';

export const COULEURS_NOTE = [
  { nom: 'Bleu foncé', valeur: '#0b2a8a' },
  { nom: 'Rouge', valeur: '#e00000' },
  { nom: 'Noir', valeur: '#000000' },
  { nom: 'Vert foncé', valeur: '#0a6b2b' },
  { nom: 'Violet', valeur: '#5b0a91' },
];
export const TAILLES_NOTE = [10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30];
export const STYLE_DEFAUT = { taille: 14, couleur: BLEU, gras: false, souligne: false };
export const MARGE = 6; // marge intérieure (unités 827)
export const INTERLIGNE = 1.25; // hauteur de ligne = 1,25 × la plus grande taille de la ligne
export const ASCENDANTE = 1.0; // ligne de base à 1,0 × taille sous le haut de la ligne (dans 1,25)
export const TAILLE_MIN = { l: 40, h: 24 };

const memeStyle = (a, b) => a.taille === b.taille && a.couleur === b.couleur && !!a.gras === !!b.gras && !!a.souligne === !!b.souligne;
const style = (r) => ({ taille: r.taille, couleur: r.couleur, gras: !!r.gras, souligne: !!r.souligne });

// Fusionne les morceaux voisins de même style et retire les vides.
export function normaliserRuns(runs) {
  const out = [];
  for (const r of runs || []) {
    if (!r || !r.t) continue;
    const last = out[out.length - 1];
    if (last && memeStyle(last, r)) last.t += r.t;
    else out.push({ t: r.t, ...style(r) });
  }
  return out;
}

export const texteNote = (n) => (n.runs || []).map((r) => r.t).join('');

// v1.14 (F56) : espaces au bord d'une partie soulignée (avant le 1er / après le dernier caractère visible) : plus
// soulignés dans les données (l'éditeur les montre alors justes aussi). Les espaces eux-mêmes sont gardés (F17).
export function nettoyerSoulignement(runs) {
  const ch = [];
  for (const r of normaliserRuns(runs)) for (const c of r.t) ch.push({ c, st: style(r) });
  for (let i = 0; i < ch.length; i++) {
    if (ch[i].c !== ' ' || !ch[i].st.souligne) continue;
    let g = i - 1; while (g >= 0 && ch[g].c === ' ' && ch[g].st.souligne) g--;
    let d = i + 1; while (d < ch.length && ch[d].c === ' ' && ch[d].st.souligne) d++;
    const avant = g >= 0 && ch[g].st.souligne && ch[g].c !== '\n';
    const apres = d < ch.length && ch[d].st.souligne && ch[d].c !== '\n';
    if (!(avant && apres)) ch[i] = { c: ' ', st: { ...ch[i].st, souligne: false } };
  }
  return normaliserRuns(ch.map((x) => ({ t: x.c, ...x.st })));
}

// Applique un changement de style aux caractères [a, b[ (les autres gardent leur style).
export function appliquerStyle(runs, a, b, changement) {
  if (b <= a) return normaliserRuns(runs);
  const out = [];
  let pos = 0;
  for (const r of runs) {
    const fin = pos + r.t.length;
    const coupe = [[pos, Math.max(pos, Math.min(a, fin))], [Math.max(pos, a), Math.min(fin, b)], [Math.max(pos, Math.min(b, fin)), fin]];
    coupe.forEach(([d, f], i) => {
      if (f <= d) return;
      const t = r.t.slice(d - pos, f - pos);
      out.push(i === 1 ? { ...style(r), ...changement(style(r)), t } : { ...style(r), t });
    });
    pos = fin;
  }
  return normaliserRuns(out);
}

// Styles des caractères [a, b[ (pour savoir si tout est déjà en gras, etc.).
export function stylesPlage(runs, a, b) {
  const res = [];
  let pos = 0;
  for (const r of runs) {
    const fin = pos + r.t.length;
    if (fin > a && pos < b && r.t.slice(Math.max(0, a - pos), Math.min(r.t.length, b - pos)).trim()) res.push(style(r));
    pos = fin;
  }
  return res;
}

// Style à une position (pour le texte tapé ensuite).
export function styleA(runs, pos) {
  let p = 0;
  let dernier = null;
  for (const r of runs) {
    if (pos <= p + r.t.length && pos > p) return style(r);
    p += r.t.length;
    dernier = r;
  }
  return dernier ? style(dernier) : { ...STYLE_DEFAUT };
}

// Remplace les caractères [a, b[ par « texte » écrit dans le style donné.
export function insererTexte(runs, a, b, texte, st) {
  const avant = [];
  const apres = [];
  let pos = 0;
  for (const r of runs) {
    const fin = pos + r.t.length;
    if (pos < a) avant.push({ ...style(r), t: r.t.slice(0, Math.min(a, fin) - pos) });
    if (fin > b) apres.push({ ...style(r), t: r.t.slice(Math.max(b, pos) - pos) });
    pos = fin;
  }
  return normaliserRuns([...avant, { ...style(st), t: texte }, ...apres]);
}

const largeurU = (t, st) => largeur(t, st.gras ? 'hb' : 'h', st.taille) / S;

// Coupe le texte en lignes dans la largeur de la note.
// Renvoie { lignes: [{ haut, base, hauteur, segs: [{ t, x, l, ...style }] }], hauteur }.
export function miseEnPage(note) {
  const dispo = Math.max(10, bordDroitNote(note) - note.x - 2 * MARGE); // v1.22 (F96) : bord gardé dans la note
  const runs = normaliserRuns(note.runs);
  // Jetons : retour à la ligne, espaces, morceaux de mot (un mot peut avoir plusieurs styles).
  const elts = [];
  for (const r of runs) {
    for (const t of r.t.match(/\n| +|[^ \n]+/g) || []) {
      const st = style(r);
      if (t === '\n') elts.push({ k: 'nl', st });
      else if (t[0] === ' ') elts.push({ k: 'esp', parts: [{ t, st, l: largeurU(t, st) }] });
      else {
        const last = elts[elts.length - 1];
        const part = { t, st, l: largeurU(t, st) };
        if (last && last.k === 'mot') last.parts.push(part);
        else elts.push({ k: 'mot', parts: [part] });
      }
    }
  }
  const lignes = [];
  let cur = { parts: [], l: 0, st: runs[0] ? style(runs[0]) : { ...STYLE_DEFAUT } };
  let attente = [];
  const finir = (st) => { lignes.push(cur); cur = { parts: [], l: 0, st: st || cur.st }; attente = []; };
  const ajouter = (parts) => { for (const p of parts) { cur.parts.push(p); cur.l += p.l; cur.st = p.st; } };
  const couperMot = (parts) => {
    for (const p of parts) {
      for (const ch of p.t) {
        const l = largeurU(ch, p.st);
        if (cur.parts.length && cur.l + l > dispo) finir();
        ajouter([{ t: ch, st: p.st, l }]);
      }
    }
  };
  for (const e of elts) {
    if (e.k === 'nl') { finir(e.st); continue; }
    if (e.k === 'esp') { attente.push(...e.parts); continue; }
    const lm = e.parts.reduce((s, p) => s + p.l, 0);
    const le = attente.reduce((s, p) => s + p.l, 0);
    if (cur.l + le + lm <= dispo) { ajouter(attente); attente = []; ajouter(e.parts); continue; }
    if (cur.parts.length) finir();
    attente = [];
    if (lm <= dispo) ajouter(e.parts);
    else couperMot(e.parts);
  }
  if (attente.length && cur.l + attente.reduce((s, p) => s + p.l, 0) <= dispo) ajouter(attente);
  lignes.push(cur);

  let y = note.y + MARGE;
  const res = [];
  for (const li of lignes) {
    const tmax = li.parts.length ? Math.max(...li.parts.map((p) => p.st.taille)) : li.st.taille;
    const hauteur = (tmax * INTERLIGNE) / S;
    const base = y + (tmax * ASCENDANTE) / S;
    const segs = [];
    let x = note.x + MARGE;
    for (const p of li.parts) {
      const last = segs[segs.length - 1];
      if (last && memeStyle(last, p.st)) { last.t += p.t; last.l += p.l; }
      else segs.push({ t: p.t, x, l: p.l, ...p.st });
      x += p.l;
    }
    res.push({ haut: y, base, hauteur, segs });
    y += hauteur;
  }
  return { lignes: res, hauteur: y - note.y + MARGE };
}

// Lignes visibles (celles qui tiennent au-dessus du bas de la zone des notes) : mêmes à l'écran et au PDF.
// F86 : à l'écran tout est visible ; au PDF, seulement ce qui tient au-dessus du bas imprimable.
export function lignesVisibles(note, bas = ZONE_NOTES.bas) {
  const { lignes } = miseEnPage(note);
  return lignes.filter((li, i) => i === 0 || li.haut + li.hauteur <= bas + 0.5);
}

// Largeur d'une ligne sans les espaces de la fin.
function largeurVisible(li) {
  const segs = li.segs;
  for (let i = segs.length - 1; i >= 0; i--) {
    const t = segs[i].t.replace(/ +$/, '');
    if (t) return segs[i].x + largeurU(t, segs[i]) - segs[0].x;
  }
  return 0;
}

// F52 : taille automatique : largeur = ligne la plus longue, hauteur = toutes les lignes (+ marges) ; la note reste
// dans la zone des notes (remontée si besoin). Renvoie la note.
export function tailleAuto(note) {
  const { lignes, hauteur } = miseEnPage(note);
  const l = Math.max(0, ...lignes.map(largeurVisible));
  note.l = Math.max(TAILLE_MIN.l, Math.ceil(l + 2 * MARGE));
  note.h = Math.max(TAILLE_MIN.h, Math.ceil(hauteur));
  if (note.y + note.h > ZONE_NOTES.bas) note.y = Math.max(ZONE_NOTES.haut, ZONE_NOTES.bas - note.h);
  return note;
}
export const ajusterHauteur = tailleAuto;

// Garde la note dans la zone des notes (jamais sur la fiche, jamais sous la limite basse).
export function contraindre(note) {
  const Z = ZONE_NOTES;
  note.l = Math.max(TAILLE_MIN.l, Math.min(note.l, Z.droite - Z.gauche));
  note.h = Math.max(TAILLE_MIN.h, Math.min(note.h, Z.bas - Z.haut));
  note.x = Math.max(Z.gauche, Math.min(note.x, Z.droite - note.l));
  note.y = Math.max(Z.haut, Math.min(note.y, Z.bas - note.h));
  return note;
}

// Soulignement : rectangle sous la ligne de base (mêmes valeurs à l'écran et au PDF).
export const soulignement = (seg, base) => ({ x: seg.x, y: base + (seg.taille * 0.11) / S, l: seg.l, h: (seg.taille * 0.065) / S });

// v1.14 (F56) : soulignements d'une ligne : seuls les caractères visibles sont soulignés. Pour chaque suite de
// morceaux soulignés qui se touchent, le trait va du premier au dernier caractère visible : les espaces du début et
// de la fin (souvent pris dans la sélection au doigt, ou tapés juste après) ne le sont jamais ; ceux entre deux mots
// soulignés le restent. Renvoie [{ x, y, l, h, couleur }] (écran et PDF).
export function soulignements(li) {
  const out = [];
  const segs = li.segs;
  for (let i = 0; i < segs.length;) {
    if (!segs[i].souligne) { i++; continue; }
    let j = i;
    while (j + 1 < segs.length && segs[j + 1].souligne) j++;
    const groupe = segs.slice(i, j + 1);
    // bornes visibles du groupe
    let x0 = null, x1 = null;
    for (const g of groupe) {
      const m = /^( *)(.*?)( *)$/s.exec(g.t);
      if (!m[2]) continue;
      const debut = g.x + largeurU(m[1], g);
      if (x0 === null) x0 = debut;
      x1 = debut + largeurU(m[2], g);
    }
    if (x0 !== null) {
      for (const g of groupe) {
        const a = Math.max(g.x, x0), b = Math.min(g.x + g.l, x1);
        if (b - a <= 0.01) continue;
        const u = soulignement(g, li.base);
        out.push({ x: a, y: u.y, l: b - a, h: u.h, couleur: g.couleur });
      }
    }
    i = j + 1;
  }
  return out;
}

// ---------- Alignement (aimantation) ----------
// Renvoie { dx, dy, guides: [{ axe: 'v'|'h', pos }] } pour coller la boîte aux bords / milieux des autres.
export function aimanter(boite, autres, seuil, bordsMobiles = null) {
  const lignesX = (b) => [b.x, b.x + b.l / 2, b.x + b.l];
  const lignesY = (b) => [b.y, b.y + b.h / 2, b.y + b.h];
  const mobX = bordsMobiles ? bordsMobiles.x : [0, 1, 2];
  const mobY = bordsMobiles ? bordsMobiles.y : [0, 1, 2];
  let meilleurX = null, meilleurY = null;
  for (const o of autres) {
    const bx = lignesX(boite), by = lignesY(boite);
    for (const i of mobX) for (const cible of lignesX(o)) {
      const d = cible - bx[i];
      if (Math.abs(d) <= seuil && (!meilleurX || Math.abs(d) < Math.abs(meilleurX.d))) meilleurX = { d, i };
    }
    for (const i of mobY) for (const cible of lignesY(o)) {
      const d = cible - by[i];
      if (Math.abs(d) <= seuil && (!meilleurY || Math.abs(d) < Math.abs(meilleurY.d))) meilleurY = { d, i };
    }
  }
  return { dx: meilleurX ? meilleurX.d : 0, dy: meilleurY ? meilleurY.d : 0, ix: meilleurX && meilleurX.i, iy: meilleurY && meilleurY.i };
}

// Traits d'alignement (après aimantation) : toutes les lignes qui coïncident (à 0,5 unité près).
export function guides(boite, autres) {
  const g = [];
  const lx = (b) => [b.x, b.x + b.l / 2, b.x + b.l];
  const ly = (b) => [b.y, b.y + b.h / 2, b.y + b.h];
  for (const o of autres) {
    for (const a of lx(boite)) for (const c of lx(o)) if (Math.abs(a - c) < 0.5) g.push({ axe: 'v', pos: c, de: Math.min(boite.y, o.y), a: Math.max(boite.y + boite.h, o.y + o.h) });
    for (const a of ly(boite)) for (const c of ly(o)) if (Math.abs(a - c) < 0.5) g.push({ axe: 'h', pos: c, de: Math.min(boite.x, o.x), a: Math.max(boite.x + boite.l, o.x + o.l) });
  }
  return g;
}

// ---------- PDF ----------
// dessin : { page, polices: { h, hb }, x(xu), y(yu), k (réduction), rgb }
export function dessinerNotesPdf(notes, d) {
  for (const n of notes || []) {
    if (n.y >= BAS_IMPRIMABLE) continue; // F86 : note entièrement sous le bas imprimable : pas imprimée
    if (n.x < 0 || n.x + n.l > 827) continue; // v1.22 (F96) : note qui dépasse la largeur du modèle : pas imprimée
    for (const li of lignesVisibles(n, BAS_IMPRIMABLE)) {
      for (const s of li.segs) {
        if (s.t.trim()) d.page.drawText(s.t, { x: d.x(s.x), y: d.y(li.base), size: s.taille * d.k, font: s.gras ? d.polices.hb : d.polices.h, color: d.rgb(s.couleur) });
      }
      for (const u of soulignements(li)) {
        d.page.drawRectangle({ x: d.x(u.x), y: d.y(u.y + u.h), width: u.l * S * d.k, height: u.h * S * d.k, color: d.rgb(u.couleur) });
      }
    }
  }
}

export const couleurRgb = (hex) => {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '');
  return m ? [parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255] : [0, 0, 0];
};
