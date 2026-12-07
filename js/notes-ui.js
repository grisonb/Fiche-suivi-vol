// Interface des notes : tracé au doigt, sélection, déplacement / redimensionnement avec aimantation,
// éditeur de texte riche (styles mot par mot), copier / coller.
import { S, ZONE_NOTES } from './fiche.js';
import {
  COULEURS_NOTE, TAILLES_NOTE, STYLE_DEFAUT, MARGE, INTERLIGNE, TAILLE_MIN,
  normaliserRuns, appliquerStyle, stylesPlage, lignesVisibles, ajusterHauteur, contraindre, aimanter, guides, soulignement, texteNote,
} from './notes.js';
import { POLICES } from './polices.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const $ = (id) => document.getElementById(id);
const CLE_PRESSE_PAPIERS = 'fsv-presse-papiers-note';
const SEUIL_PX = 8; // aimantation : quelques pixels d'écran

let ctx = null; // { fiche(), toutesLesFiches(), enregistrer(f), enregistrerToutes(), confirmer(), message() }
let mode = 'normal'; // 'normal' | 'dessin' | 'edition'
let choisie = null; // id de la note sélectionnée
let geste = null; // geste en cours
let editeur = null; // { el, note }
let selectionSauvee = null; // { a, b }

const svg = () => $('fiche');
const el = (nom, attrs, parent) => {
  const e = document.createElementNS(SVGNS, nom);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
};
const nouvelId = () => (crypto.randomUUID && crypto.randomUUID()) || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const echelle = () => svg().getBoundingClientRect().width / 827; // pixels écran par unité 827

function versUnites(e) {
  const p = svg().createSVGPoint();
  p.x = e.clientX; p.y = e.clientY;
  return p.matrixTransform(svg().getScreenCTM().inverse());
}

const notesFiche = () => { const f = ctx.fiche(); if (!f) return []; if (!f.notes) f.notes = []; return f.notes; };
const noteParId = (id) => notesFiche().find((n) => n.id === id);

export const notesOccupees = () => mode !== 'normal' || !!geste;
export const enEdition = () => mode === 'edition';

// ---------- Rendu SVG des notes (identique au PDF) ----------
export function rendreNotes() {
  const g = $('calque-notes');
  g.replaceChildren();
  const outils = $('calque-outils');
  outils.replaceChildren();
  for (const n of notesFiche()) {
    const gn = el('g', { class: 'note' + (n.id === choisie ? ' choisie' : ''), 'data-id': n.id }, g);
    el('rect', { class: 'note-fond', x: n.x, y: n.y, width: n.l, height: n.h, 'data-id': n.id }, gn);
    if (editeur && editeur.note.id === n.id) continue; // texte affiché par l'éditeur
    for (const li of lignesVisibles(n)) {
      for (const s of li.segs) {
        if (s.t.trim()) {
          const t = el('text', {
            x: s.x, y: li.base, 'font-size': (s.taille / S).toFixed(3), fill: s.couleur, 'pointer-events': 'none',
            'font-family': POLICES[s.gras ? 'hb' : 'h'].css, 'font-weight': s.gras ? 700 : 400, class: 'texte-note',
          }, gn);
          t.setAttribute('xml:space', 'preserve');
          t.textContent = s.t;
        }
        if (s.souligne) {
          const u = soulignement(s, li.base);
          el('rect', { x: u.x, y: u.y, width: u.l, height: u.h, fill: s.couleur, 'pointer-events': 'none' }, gn);
        }
      }
    }
    if (n.id === choisie && mode !== 'edition') {
      const r = 9 / Math.max(0.2, echelle());
      for (const [c, x, y] of [['nw', n.x, n.y], ['ne', n.x + n.l, n.y], ['sw', n.x, n.y + n.h], ['se', n.x + n.l, n.y + n.h]]) {
        el('rect', { class: 'poignee', x: x - r, y: y - r, width: 2 * r, height: 2 * r, 'data-coin': c, 'data-id': n.id }, outils);
      }
    }
  }
  majBarre();
}

function majBarre() {
  const barre = $('barre-note');
  const pp = lirePressePapiers();
  $('btn-coller').hidden = !pp || !ctx.fiche();
  $('btn-coller-toutes').hidden = !pp || !ctx.fiche();
  $('btn-note').setAttribute('aria-pressed', mode === 'dessin' ? 'true' : 'false');
  $('btn-note').classList.toggle('principal', mode === 'dessin');
  svg().classList.toggle('dessin', mode === 'dessin');
  if (mode === 'dessin') {
    barre.hidden = false;
    $('barre-note-selection').hidden = true;
    $('barre-note-edition').hidden = true;
    $('barre-note-aide').textContent = 'Tracez un rectangle au doigt dans la partie blanche (sous la fiche) pour créer une note.';
  } else if (mode === 'edition') {
    barre.hidden = false;
    $('barre-note-selection').hidden = true;
    $('barre-note-edition').hidden = false;
    $('barre-note-aide').textContent = 'Sélectionnez un ou plusieurs mots, puis choisissez taille, couleur, gras ou souligné.';
    majBoutonsStyle();
  } else if (choisie && noteParId(choisie)) {
    barre.hidden = false;
    $('barre-note-selection').hidden = false;
    $('barre-note-edition').hidden = true;
    $('barre-note-aide').textContent = 'Déplacez la note au doigt, agrandissez-la par un coin, ou touchez-la à nouveau pour écrire.';
  } else {
    barre.hidden = true;
  }
}

// ---------- Mode tracé ----------
export function basculerDessin() {
  if (!ctx.fiche()) return;
  if (mode === 'edition') fermerEditeur();
  mode = mode === 'dessin' ? 'normal' : 'dessin';
  choisie = null;
  rendreNotes();
}

function choisir(id) {
  choisie = id;
  rendreNotes();
}

export function deselectionner() {
  if (mode === 'edition') fermerEditeur();
  if (mode === 'dessin') mode = 'normal';
  choisie = null;
  rendreNotes();
}

// ---------- Gestes (pointer) ----------
function boite(n) { return { x: n.x, y: n.y, l: n.l, h: n.h }; }

function dessinerGuides(lst) {
  const outils = $('calque-outils');
  outils.querySelectorAll('.guide').forEach((e) => e.remove());
  for (const g of lst) {
    if (g.axe === 'v') el('line', { class: 'guide', x1: g.pos, x2: g.pos, y1: ZONE_NOTES.haut, y2: ZONE_NOTES.bas }, outils);
    else el('line', { class: 'guide', x1: 0, x2: 827, y1: g.pos, y2: g.pos }, outils);
  }
}

function surPointerDown(e) {
  if (!ctx.fiche() || !e.isPrimary) return;
  const p = versUnites(e);
  if (mode === 'dessin') {
    const x = Math.max(ZONE_NOTES.gauche, Math.min(ZONE_NOTES.droite, p.x));
    const y = Math.max(ZONE_NOTES.haut, Math.min(ZONE_NOTES.bas, p.y));
    geste = { type: 'trace', x0: x, y0: y, x, y, id: e.pointerId };
    el('rect', { class: 'trace', x, y, width: 0, height: 0, id: 'trace' }, $('calque-outils'));
    e.preventDefault();
    return;
  }
  if (mode === 'edition') {
    // Toucher hors de l'éditeur : fin de la saisie.
    if (!e.target.closest('.editeur-note')) fermerEditeur();
    return;
  }
  const coin = e.target.getAttribute && e.target.getAttribute('data-coin');
  const id = e.target.getAttribute && e.target.getAttribute('data-id');
  if (coin && id) {
    const n = noteParId(id);
    geste = { type: 'taille', coin, id, p0: p, b0: boite(n), pointer: e.pointerId, bouge: false };
    e.preventDefault();
    return;
  }
  if (id && noteParId(id)) {
    geste = { type: 'deplace', id, p0: p, b0: boite(noteParId(id)), pointer: e.pointerId, bouge: false, dejaChoisie: choisie === id };
    e.preventDefault();
    return;
  }
  if (choisie) { choisie = null; rendreNotes(); }
}

function surPointerMove(e) {
  if (!geste) return;
  const p = versUnites(e);
  if (geste.type === 'trace') {
    geste.x = Math.max(ZONE_NOTES.gauche, Math.min(ZONE_NOTES.droite, p.x));
    geste.y = Math.max(ZONE_NOTES.haut, Math.min(ZONE_NOTES.bas, p.y));
    const r = $('trace');
    if (r) {
      r.setAttribute('x', Math.min(geste.x0, geste.x)); r.setAttribute('y', Math.min(geste.y0, geste.y));
      r.setAttribute('width', Math.abs(geste.x - geste.x0)); r.setAttribute('height', Math.abs(geste.y - geste.y0));
    }
    return;
  }
  const n = noteParId(geste.id);
  if (!n) return;
  const dx = p.x - geste.p0.x, dy = p.y - geste.p0.y;
  if (!geste.bouge && Math.hypot(dx, dy) * echelle() < 5) return;
  geste.bouge = true;
  const autres = notesFiche().filter((o) => o.id !== n.id);
  const seuil = SEUIL_PX / echelle();
  const b = { ...geste.b0 };
  if (geste.type === 'deplace') {
    b.x += dx; b.y += dy;
    contraindre(b);
    const a = aimanter(b, autres, seuil);
    b.x += a.dx; b.y += a.dy;
    contraindre(b);
  } else {
    const c = geste.coin;
    let gauche = b.x, droite = b.x + b.l, haut = b.y, bas = b.y + b.h;
    if (c.includes('w')) gauche = Math.min(droite - TAILLE_MIN.l, Math.max(ZONE_NOTES.gauche, gauche + dx));
    if (c.includes('e')) droite = Math.max(gauche + TAILLE_MIN.l, Math.min(ZONE_NOTES.droite, droite + dx));
    if (c.includes('n')) haut = Math.min(bas - TAILLE_MIN.h, Math.max(ZONE_NOTES.haut, haut + dy));
    if (c.includes('s')) bas = Math.max(haut + TAILLE_MIN.h, Math.min(ZONE_NOTES.bas, bas + dy));
    const prov = { x: gauche, y: haut, l: droite - gauche, h: bas - haut };
    const a = aimanter(prov, autres, seuil, { x: [c.includes('w') ? 0 : 2], y: [c.includes('n') ? 0 : 2] });
    if (a.dx) { if (c.includes('w')) gauche += a.dx; else droite += a.dx; }
    if (a.dy) { if (c.includes('n')) haut += a.dy; else bas += a.dy; }
    gauche = Math.max(ZONE_NOTES.gauche, gauche); droite = Math.min(ZONE_NOTES.droite, droite);
    haut = Math.max(ZONE_NOTES.haut, haut); bas = Math.min(ZONE_NOTES.bas, bas);
    Object.assign(b, { x: gauche, y: haut, l: Math.max(TAILLE_MIN.l, droite - gauche), h: Math.max(TAILLE_MIN.h, bas - haut) });
  }
  Object.assign(n, b);
  rendreNotes();
  dessinerGuides(guides(b, autres));
}

async function surPointerUp(e) {
  if (!geste) return;
  const g = geste;
  geste = null;
  if (g.type === 'trace') {
    $('trace')?.remove();
    let x = Math.min(g.x0, g.x), y = Math.min(g.y0, g.y), l = Math.abs(g.x - g.x0), h = Math.abs(g.y - g.y0);
    if (l < 20 || h < 12) { l = 260; h = 50; } // simple toucher : note de taille par défaut
    const n = contraindre({ id: nouvelId(), x, y, l, h, runs: [] });
    notesFiche().push(n);
    mode = 'normal';
    choisie = n.id;
    await ctx.enregistrer(ctx.fiche());
    rendreNotes();
    ouvrirEditeur(n); // le clavier s'ouvre (même geste)
    return;
  }
  dessinerGuides([]);
  const n = noteParId(g.id);
  if (!n) return;
  if (!g.bouge) {
    if (g.type === 'deplace') {
      if (g.dejaChoisie) ouvrirEditeur(n);
      else choisir(n.id);
    }
    return;
  }
  choisie = n.id;
  rendreNotes();
  await ctx.enregistrer(ctx.fiche());
}

// ---------- Éditeur de texte riche ----------
const pxDeTaille = (taille) => (taille / S) * echelle();

function hexCouleur(rgb) {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(rgb || '');
  if (!m) return STYLE_DEFAUT.couleur;
  const hex = '#' + [m[1], m[2], m[3]].map((v) => (+v).toString(16).padStart(2, '0')).join('');
  // couleur la plus proche de la palette
  let best = COULEURS_NOTE[0].valeur, dmin = Infinity;
  for (const c of COULEURS_NOTE) {
    const a = [1, 3, 5].map((i) => parseInt(c.valeur.slice(i, i + 2), 16));
    const d = (a[0] - +m[1]) ** 2 + (a[1] - +m[2]) ** 2 + (a[2] - +m[3]) ** 2;
    if (d < dmin) { dmin = d; best = c.valeur; }
  }
  return dmin < 3000 ? best : hex;
}

function styleDeNoeud(noeud, racine) {
  const e = noeud.nodeType === 1 ? noeud : noeud.parentElement;
  const cs = getComputedStyle(e);
  const taillePx = parseFloat(cs.fontSize);
  let taille = Math.round(taillePx / echelle() * S);
  taille = TAILLES_NOTE.reduce((a, b) => (Math.abs(b - taille) < Math.abs(a - taille) ? b : a));
  let souligne = false;
  for (let x = e; x && x !== racine.parentElement; x = x.parentElement) {
    const d = getComputedStyle(x).textDecorationLine || getComputedStyle(x).webkitTextDecorationsInEffect || '';
    if (/underline/.test(d) || x.tagName === 'U') { souligne = true; break; }
    if (x === racine) break;
  }
  return { taille, couleur: hexCouleur(cs.color), gras: (parseInt(cs.fontWeight, 10) || 400) >= 600, souligne };
}

// Atomes du contenu : texte et retours à la ligne, avec leur position en caractères.
function atomes(racine) {
  const out = [];
  let total = 0;
  const finitParNl = () => out.length && out[out.length - 1].nl;
  const dernierEnfantUtile = (n) => {
    let x = n.parentNode.lastChild;
    while (x && x.nodeType === 3 && !x.data) x = x.previousSibling;
    return x === n;
  };
  const parcourir = (n) => {
    for (const c of [...n.childNodes]) {
      if (c.nodeType === 3) {
        if (c.data) { out.push({ node: c, debut: total, long: c.data.length, texte: c.data, nl: c.data.endsWith('\n') }); total += c.data.length; }
      } else if (c.nodeName === 'BR') {
        // Retour « fantôme » (dernier enfant d'un bloc) : ignoré.
        const bloc = c.parentNode === racine || /^(DIV|P)$/.test(c.parentNode.nodeName);
        if (bloc && dernierEnfantUtile(c)) continue;
        out.push({ node: c, debut: total, long: 1, texte: '\n', nl: true, br: true }); total += 1;
      } else if (c.nodeType === 1) {
        if (/^(DIV|P)$/.test(c.nodeName) && total > 0 && !finitParNl()) { out.push({ node: c, debut: total, long: 1, texte: '\n', nl: true, bloc: true }); total += 1; }
        parcourir(c);
      }
    }
  };
  parcourir(racine);
  return { liste: out, total };
}

function lireEditeur(racine) {
  const { liste } = atomes(racine);
  const runs = liste.map((a) => ({ t: a.texte, ...styleDeNoeud(a.br || a.bloc ? (a.node.previousSibling || a.node.parentNode) : a.node, racine) }));
  return normaliserRuns(runs);
}

function ecrireEditeur(racine, runs) {
  racine.replaceChildren();
  const tout = runs.map((r) => r.t).join('');
  for (const r of runs) {
    const sp = document.createElement('span');
    sp.style.fontSize = `${pxDeTaille(r.taille)}px`;
    sp.style.color = r.couleur;
    sp.style.fontWeight = r.gras ? '700' : '400';
    sp.style.textDecoration = r.souligne ? 'underline' : 'none';
    const morceaux = r.t.split('\n');
    morceaux.forEach((m, i) => {
      if (i > 0) sp.appendChild(document.createElement('br'));
      if (m) sp.appendChild(document.createTextNode(m));
    });
    racine.appendChild(sp);
  }
  if (!tout || tout.endsWith('\n')) racine.appendChild(document.createElement('br'));
}

function positionDepuisDom(racine, noeud, decalage) {
  const { liste, total } = atomes(racine);
  const r = document.createRange();
  try { r.setStart(noeud, decalage); } catch (_) { return total; }
  for (const a of liste) {
    if (a.node === noeud && a.node.nodeType === 3) return a.debut + Math.min(decalage, a.long);
    const ref = a.node.nodeType === 3 ? [a.node, 0] : [a.node.parentNode, [...a.node.parentNode.childNodes].indexOf(a.node)];
    if (a.bloc) { ref[0] = a.node; ref[1] = 0; }
    if (r.comparePoint(ref[0], ref[1]) > 0) return a.debut;
  }
  return total;
}

function pointDepuisPosition(racine, pos) {
  const { liste } = atomes(racine);
  for (const a of liste) {
    if (a.node.nodeType === 3 && pos >= a.debut && pos <= a.debut + a.long) return [a.node, pos - a.debut];
    if (a.br && pos === a.debut) return [a.node.parentNode, [...a.node.parentNode.childNodes].indexOf(a.node)];
  }
  const der = [...liste].reverse().find((a) => a.node.nodeType === 3);
  return der ? [der.node, der.long] : [racine, 0];
}

function lireSelection() {
  if (!editeur) return null;
  const s = window.getSelection();
  if (!s || !s.rangeCount) return null;
  const r = s.getRangeAt(0);
  if (!editeur.el.contains(r.startContainer) || !editeur.el.contains(r.endContainer)) return null;
  const a = positionDepuisDom(editeur.el, r.startContainer, r.startOffset);
  const b = positionDepuisDom(editeur.el, r.endContainer, r.endOffset);
  return { a: Math.min(a, b), b: Math.max(a, b) };
}

function poserSelection(a, b) {
  const s = window.getSelection();
  const r = document.createRange();
  const [n1, o1] = pointDepuisPosition(editeur.el, a);
  const [n2, o2] = pointDepuisPosition(editeur.el, b);
  r.setStart(n1, o1); r.setEnd(n2, o2);
  s.removeAllRanges(); s.addRange(r);
}

function placerEditeur() {
  if (!editeur) return;
  const n = editeur.note;
  const k = echelle();
  Object.assign(editeur.el.style, {
    left: `${n.x * k}px`, top: `${n.y * k}px`, width: `${n.l * k}px`, minHeight: `${n.h * k}px`,
    maxHeight: `${(ZONE_NOTES.bas - n.y) * k}px`, padding: `${MARGE * k}px`, lineHeight: String(INTERLIGNE),
    fontSize: `${pxDeTaille(STYLE_DEFAUT.taille)}px`, color: STYLE_DEFAUT.couleur,
  });
}

export function ouvrirEditeur(n) {
  if (editeur) fermerEditeur();
  mode = 'edition';
  choisie = n.id;
  const div = document.createElement('div');
  div.className = 'editeur-note';
  div.contentEditable = 'true';
  div.setAttribute('autocorrect', 'off');
  div.spellcheck = false;
  div.dataset.id = n.id;
  editeur = { el: div, note: n };
  $('calque-editeur').appendChild(div);
  placerEditeur();
  ecrireEditeur(div, normaliserRuns(n.runs).length ? normaliserRuns(n.runs) : []);
  div.addEventListener('input', surSaisie);
  div.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); fermerEditeur(); } });
  rendreNotes();
  // focus dans le même geste (clavier de l'iPad)
  div.focus();
  const fin = atomes(div).total;
  try { poserSelection(fin, fin); } catch (_) {}
  selectionSauvee = { a: fin, b: fin };
}

let minuterieEnregistrement = null;
function surSaisie() {
  if (!editeur) return;
  const n = editeur.note;
  n.runs = lireEditeur(editeur.el);
  if (!texteNote(n)) n.runs = [];
  ajusterHauteur(n);
  placerEditeur();
  rendreNotes();
  clearTimeout(minuterieEnregistrement);
  minuterieEnregistrement = setTimeout(() => ctx.enregistrer(ctx.fiche()), 400);
}

export async function fermerEditeur() {
  if (!editeur) return;
  const { el: div, note: n } = editeur;
  n.runs = lireEditeur(div);
  // lignes vides finales retirées
  while (n.runs.length && /\n$/.test(n.runs[n.runs.length - 1].t)) {
    const r = n.runs[n.runs.length - 1];
    r.t = r.t.replace(/\n+$/, '');
    if (!r.t) n.runs.pop(); else break;
  }
  editeur = null;
  div.remove();
  mode = 'normal';
  clearTimeout(minuterieEnregistrement);
  const f = ctx.fiche();
  if (!texteNote(n).trim()) {
    // note vide : retirée
    f.notes = f.notes.filter((x) => x.id !== n.id);
    choisie = null;
  } else {
    ajusterHauteur(n);
    choisie = n.id;
  }
  rendreNotes();
  await ctx.enregistrer(f);
}

function appliquer(changement) {
  if (!editeur) return;
  const sel = lireSelection() || selectionSauvee;
  if (!sel || sel.b <= sel.a) {
    ctx.message('Sélectionnez d’abord un ou plusieurs mots au doigt.', 'alerte', 3000);
    return;
  }
  const n = editeur.note;
  n.runs = appliquerStyle(lireEditeur(editeur.el), sel.a, sel.b, changement);
  ecrireEditeur(editeur.el, n.runs);
  ajusterHauteur(n);
  placerEditeur();
  editeur.el.focus();
  poserSelection(sel.a, sel.b);
  selectionSauvee = sel;
  rendreNotes();
  ctx.enregistrer(ctx.fiche());
}

function stylesSelection() {
  if (!editeur) return [];
  const sel = lireSelection() || selectionSauvee;
  if (!sel || sel.b <= sel.a) return [];
  return stylesPlage(lireEditeur(editeur.el), sel.a, sel.b);
}

function majBoutonsStyle() {
  const st = stylesSelection();
  const tailles = [...new Set(st.map((s) => s.taille))];
  $('style-taille').textContent = tailles.length === 1 ? `${tailles[0]} pt` : tailles.length ? '— pt' : `${STYLE_DEFAUT.taille} pt`;
  $('style-gras').classList.toggle('actif', st.length > 0 && st.every((s) => s.gras));
  $('style-souligne').classList.toggle('actif', st.length > 0 && st.every((s) => s.souligne));
  const coul = [...new Set(st.map((s) => s.couleur))];
  document.querySelectorAll('#style-couleurs .pastille').forEach((p) => p.classList.toggle('actif', coul.length === 1 && coul[0] === p.dataset.couleur));
}

function changerTaille(sens) {
  appliquer((s) => {
    const i = TAILLES_NOTE.indexOf(s.taille);
    const j = Math.max(0, Math.min(TAILLES_NOTE.length - 1, (i < 0 ? TAILLES_NOTE.indexOf(STYLE_DEFAUT.taille) : i) + sens));
    return { taille: TAILLES_NOTE[j] };
  });
}

// ---------- Presse-papiers ----------
function lirePressePapiers() { try { return JSON.parse(localStorage.getItem(CLE_PRESSE_PAPIERS) || 'null'); } catch (_) { return null; } }

function copier() {
  const n = noteParId(choisie);
  if (!n) return;
  const { x, y, l, h, runs } = n;
  try { localStorage.setItem(CLE_PRESSE_PAPIERS, JSON.stringify({ x, y, l, h, runs })); } catch (_) {}
  ctx.message('Note copiée. Allez sur une autre fiche et touchez « Coller ».', 'info', 3000);
  majBarre();
}

async function coller(surToutes) {
  const pp = lirePressePapiers();
  if (!pp) return;
  const cibles = surToutes ? ctx.toutesLesFiches() : [ctx.fiche()].filter(Boolean);
  let derniere = null;
  for (const f of cibles) {
    if (!f.notes) f.notes = [];
    const n = contraindre({ id: nouvelId(), x: pp.x, y: pp.y, l: pp.l, h: pp.h, runs: JSON.parse(JSON.stringify(pp.runs)) });
    f.notes.push(n);
    if (f === ctx.fiche()) derniere = n;
  }
  if (derniere) choisie = derniere.id;
  rendreNotes();
  ctx.message(surToutes ? `Note collée sur les ${cibles.length} fiches.` : 'Note collée.', 'info', 3000);
  for (const f of cibles) await ctx.enregistrer(f);
}

async function supprimer() {
  const n = noteParId(choisie);
  if (!n) return;
  if (!await ctx.confirmer('Supprimer la note', 'Supprimer cette note ?', 'Supprimer')) return;
  const f = ctx.fiche();
  f.notes = f.notes.filter((x) => x.id !== n.id);
  choisie = null;
  rendreNotes();
  await ctx.enregistrer(f);
}

// Changement de fiche : on ferme tout.
export function changementDeFiche() {
  if (editeur) { editeur.el.remove(); editeur = null; }
  mode = 'normal';
  choisie = null;
  geste = null;
}

export function installerNotes(contexte) {
  ctx = contexte;
  const s = svg();
  s.addEventListener('pointerdown', surPointerDown);
  window.addEventListener('pointermove', surPointerMove);
  window.addEventListener('pointerup', surPointerUp);
  window.addEventListener('pointercancel', () => { if (geste) { geste = null; dessinerGuides([]); rendreNotes(); } });
  // Pendant un geste sur une note, la page ne défile pas.
  $('scene').addEventListener('touchmove', (e) => { if (geste) e.preventDefault(); }, { passive: false });
  window.addEventListener('resize', () => { placerEditeur(); rendreNotes(); });

  $('btn-note').addEventListener('click', basculerDessin);
  $('note-modifier').addEventListener('click', () => { const n = noteParId(choisie); if (n) ouvrirEditeur(n); });
  $('note-copier').addEventListener('click', copier);
  $('note-supprimer').addEventListener('click', supprimer);
  $('note-fermer').addEventListener('click', deselectionner);
  $('btn-coller').addEventListener('click', () => coller(false));
  $('btn-coller-toutes').addEventListener('click', () => coller(true));

  // Boutons de style : ne prennent pas le focus (la sélection reste dans le texte).
  const garderSelection = (b) => {
    b.addEventListener('pointerdown', (e) => e.preventDefault());
    b.addEventListener('mousedown', (e) => e.preventDefault());
  };
  const pal = $('style-couleurs');
  for (const c of COULEURS_NOTE) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'pastille'; b.style.background = c.valeur; b.dataset.couleur = c.valeur;
    b.title = c.nom; b.setAttribute('aria-label', c.nom);
    b.addEventListener('click', () => appliquer(() => ({ couleur: c.valeur })));
    pal.appendChild(b);
  }
  [...pal.children, $('style-moins'), $('style-plus'), $('style-gras'), $('style-souligne')].forEach(garderSelection);
  $('style-moins').addEventListener('click', () => changerTaille(-1));
  $('style-plus').addEventListener('click', () => changerTaille(1));
  $('style-gras').addEventListener('click', () => { const st = stylesSelection(); const tous = st.length && st.every((x) => x.gras); appliquer(() => ({ gras: !tous })); });
  $('style-souligne').addEventListener('click', () => { const st = stylesSelection(); const tous = st.length && st.every((x) => x.souligne); appliquer(() => ({ souligne: !tous })); });
  $('note-termine').addEventListener('click', () => fermerEditeur());
  document.addEventListener('selectionchange', () => {
    if (!editeur) return;
    const sel = lireSelection();
    if (sel) { selectionSauvee = sel; majBoutonsStyle(); }
  });
}
