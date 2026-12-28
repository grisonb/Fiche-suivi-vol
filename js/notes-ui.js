// Interface des notes (v1.3) :
// - création par APPUI LONG (≈ 0,5 s) dans la zone blanche : relâcher sans bouger = note de taille standard,
//   glisser après l'appui long = tracer le rectangle ; un appui court ou un défilement ne crée rien ;
// - toucher une note = la sélectionner (cadre bleu, 4 poignées rondes aux coins pour la taille, « ✥ » au milieu
//   du bord du haut pour la déplacer) ; toucher le texte d'une note sélectionnée = écrire ; toucher ailleurs = désélectionner ;
// - poignées utilisables à tout moment, même pendant l'écriture (clavier ouvert, texte et curseur conservés) ;
// - aimantation et traits d'alignement, limites haute et basse ;
// - éditeur de texte riche (styles mot par mot), copier / coller ;
// - barre de mise en forme toujours visible, collée au-dessus du clavier (visualViewport).
// v1.14 : F52 notes sans cadre, taille automatique, une seule petite poignée (déplacer) pendant la saisie ou un
// déplacement ; toucher une note = écrire dedans ; Entrée = nouvelle ligne. F53 : appui long = menu (sur une note :
// Copier, Coller, Coller sur toutes les fiches, Supprimer la note ; sur le blanc : Nouvelle note, Coller ici, Coller
// sur toutes les fiches ; retirés en v1.15 / v1.16). F55 : presse-papiers du système (collage natif pendant la saisie, Copier → texte brut).
import { S, ZONE_NOTES, PAGE_H_U, ETENDUE, BORDS_IMPRIMES, bordDroitNote, VUE_NOTES, HAUT_ZONE_NOTES } from './fiche.js';
import { ecran } from './sombre.js';
import {
  COULEURS_NOTE, TAILLES_NOTE, STYLE_DEFAUT, MARGE, INTERLIGNE, TAILLE_MIN,
  normaliserRuns, appliquerStyle, stylesPlage, lignesVisibles, ajusterHauteur, contraindre, aimanter, guides, texteNote,
  styleA, insererTexte, tailleAuto, soulignements, nettoyerSoulignement,
} from './notes.js';
import { POLICES } from './polices.js';
import { vue, hauteurClavier } from './clavier.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';
const $ = (id) => document.getElementById(id);
const CLE_PRESSE_PAPIERS = 'fsv-presse-papiers-note';
const SEUIL_PX = 8; // aimantation : quelques pixels d'écran
const APPUI_LONG_MS = 500; // appui long pour créer une note
const BOUGE_PX = 10; // au-delà, le doigt bouge : défilement, pas un appui
const NOTE_STANDARD = { l: 300, h: 80 }; // unités 827
const DEMI_POIGNEE = 22; // poignées de 44 px

let ctx = null; // { fiche(), toutesLesFiches(), enregistrer(f), confirmer(), message() }
let mode = 'normal'; // 'normal' | 'edition'
let choisie = null; // id de la note sélectionnée
let geste = null; // geste en cours : 'trace' | 'deplace' | 'taille'
let appui = null; // doigt posé, pas encore décidé : { id, cx, cy, p, pointer, long, minuterie }
let editeur = null; // { el, note }
let selectionSauvee = null; // { a, b }
// Style choisi AVANT d'écrire (sans sélection) : s'applique au texte tapé à cette position du curseur.
let frappe = null; // { pos, style }
let absorbeJusqua = 0; // un toucher qui a désélectionné une note n'ouvre pas la case de la fiche dessous

const svg = () => $('fiche');
const el = (nom, attrs, parent) => {
  const e = document.createElementNS(SVGNS, nom);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
};
const nouvelId = () => (crypto.randomUUID && crypto.randomUUID()) || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
// v1.22 (F96) : la page va de −e à 827 + e unités (zone des notes élargie) ; positions HTML décalées de e.
const largeurPageU = () => 827 + 2 * ETENDUE.e;
const echelle = () => svg().getBoundingClientRect().width / largeurPageU(); // pixels écran par unité 827
// v1.31 (F122) : zone des notes réduite sur téléphone (VUE_NOTES ; s = 1 ailleurs) : vraie abscisse / ordonnée d'une
// note (unités) → px depuis le bord gauche / haut de la page ; kN() = px écran par unité DANS la zone des notes.
const xPx = (x, k) => (VUE_NOTES.ox + x * VUE_NOTES.s + ETENDUE.e) * k;
const yPx = (y, k) => (VUE_NOTES.oy + y * VUE_NOTES.s) * k;
const kN = () => echelle() * VUE_NOTES.s;
const transformNotes = () => (VUE_NOTES.s === 1 ? null : `matrix(${VUE_NOTES.s} 0 0 ${VUE_NOTES.s} ${VUE_NOTES.ox} ${VUE_NOTES.oy})`);
// Bord droit du retour à la ligne gardé dans la note : celui de la zone des notes de cet appareil quand elle est élargie
// (note écrite, déplacée ou collée ici) ; sinon le bord imprimable (rien de gardé).
function marquerBord(n) {
  if (!n) return;
  if (ZONE_NOTES.droite > BORDS_IMPRIMES.droite + 0.5) n.droite = +ZONE_NOTES.droite.toFixed(1);
  else delete n.droite;
}
const borner = (v, a, b) => Math.max(a, Math.min(b, v));

function versUnites(e) {
  const p = svg().createSVGPoint();
  p.x = e.clientX; p.y = e.clientY;
  const q = p.matrixTransform(svg().getScreenCTM().inverse());
  // F122 : point de la page → vraies coordonnées de la zone des notes (inverse de la réduction du téléphone)
  return { x: (q.x - VUE_NOTES.ox) / VUE_NOTES.s, y: (q.y - VUE_NOTES.oy) / VUE_NOTES.s };
}

const notesFiche = () => { const f = ctx.fiche(); if (!f) return []; if (!f.notes) f.notes = []; return f.notes; };
const noteParId = (id) => notesFiche().find((n) => n.id === id);

export const notesOccupees = () => mode !== 'normal' || !!geste || !!(appui && appui.long);
export const enEdition = () => mode === 'edition';
// F74 : une note est déplacée / redimensionnée / tracée, ou un appui long est en cours : la fiche ne défile pas.
export const noteEnMouvement = () => !!geste || !!(appui && appui.long);
// F74 : un deuxième doigt (zoom) annule l'appui long en cours (rien n'est créé).
export function annulerAppuiLong() { if (appui) { annulerAppui(); $('trace')?.remove(); } }
export const clicAbsorbe = () => Date.now() < absorbeJusqua;

// ---------- Rendu SVG des notes (identique au PDF) ----------
export function rendreNotes() {
  histoire(); // F90 : point de départ de l'historique de la fiche affichée
  const g = $('calque-notes');
  g.replaceChildren();
  for (const n of notesFiche()) {
    tailleAuto(n); // F52 : notes d'avant comprises (taille recalculée, rien n'est perdu)
    const gn = el('g', { class: 'note' + (n.id === choisie ? ' choisie' : ''), 'data-id': n.id }, g);
    el('rect', { class: 'note-fond', x: n.x, y: n.y, width: n.l, height: n.h, 'data-id': n.id }, gn);
    if (editeur && editeur.note.id === n.id) continue; // texte affiché par l'éditeur
    for (const li of lignesVisibles(n)) {
      for (const u of soulignements(li)) el('rect', { x: u.x, y: u.y, width: u.l, height: u.h, fill: ecran(u.couleur), 'pointer-events': 'none' }, gn);
      for (const s of li.segs) {
        if (s.t.trim()) {
          const t = el('text', {
            x: s.x, y: li.base, 'font-size': (s.taille / S).toFixed(3), fill: ecran(s.couleur), 'pointer-events': 'none',
            'font-family': POLICES[s.gras ? 'hb' : 'h'].css, 'font-weight': s.gras ? 700 : 400, class: 'texte-note',
          }, gn);
          t.setAttributeNS(XML_NS, 'xml:space', 'preserve');
          t.textContent = s.t;
        }
      }
    }
  }
  rendrePoignees();
  majBarre();
  majHauteurPage();
}

// v1.18 (F86) : la page s'allonge sous la fiche : toujours au moins une demi-hauteur d'écran vide sous la note la plus
// basse (jamais plus courte que la fiche).
// F84 : thème changé : pastilles de couleur, note en cours d'écriture et notes redessinées dans les nouvelles couleurs.
export function apresTheme() {
  document.querySelectorAll('#style-couleurs .pastille').forEach((p) => { p.style.background = ecran(p.dataset.couleur); });
  if (editeur) {
    const sel = lireSelection();
    // (contenu pris dans la note, tenue à jour à chaque frappe : les couleurs affichées sont celles de l'ancien thème)
    ecrireEditeur(editeur.el, normaliserRuns(editeur.note.runs || []));
    if (sel) { try { poserSelection(sel.a, sel.b); } catch (_) {} }
  }
  if (ctx) rendreNotes();
}

// v1.48 (P2) : iPad et PC : fiche posée sur le fond gris : coins arrondis (14 px) et ombre légère. Le modèle et la zone
// des notes gardent leur taille et leur place ; téléphone : rien (fiche bord à bord).
const RAYON_FEUILLE = 14;
let feuilleFaite = '';
function majFeuille(f, k, e, h) {
  const tel = document.body.classList.contains('telephone');
  const cle = [tel, k.toFixed(3), e, h].join(' ');
  if (cle === feuilleFaite) return;
  feuilleFaite = cle;
  const fiche = [$('fond-page'), ...f.querySelectorAll(':scope > image')], notes = $('fond-notes');
  if (tel) { for (const x of [...fiche, notes]) x.removeAttribute('clip-path'); return; }
  const r = +(RAYON_FEUILLE / k).toFixed(2), L = 827 + e;
  $('coins-fiche-d').setAttribute('d', `M0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0H${827 - r}A${r} ${r} 0 0 1 827 ${r}V${h - r}Z`);
  $('coins-notes-d').setAttribute('d', `M${-e} 600H${L}V${h - r}A${r} ${r} 0 0 1 ${L - r} ${h}H${r - e}A${r} ${r} 0 0 1 ${-e} ${h - r}Z`);
  for (const x of fiche) x.setAttribute('clip-path', 'url(#coins-fiche)');
  notes.setAttribute('clip-path', 'url(#coins-notes)');
  const l = 827 + 2 * e, pc = (v, t) => `${((100 * v) / t).toFixed(4)}%`;
  Object.assign($('ombre-fiche').style, { left: pc(e, l), width: pc(827, l), top: '0', height: pc(629.8, h) });
  Object.assign($('ombre-notes').style, { left: '0', width: '100%', top: pc(629.8, h), height: pc(h - 629.8, h) });
}

export function majHauteurPage() {
  const f = svg();
  if (!f) return;
  const k = echelle();
  if (!k) return;
  const sc = $('scene');
  const demi = (sc ? sc.clientHeight / 2 : 400) / k;
  const bas = ctx ? Math.max(0, ...notesFiche().map((n) => VUE_NOTES.oy + (n.y + n.h) * VUE_NOTES.s)) : 0; // (appelée aussi avant l'installation) ; F122 : bas affiché
  // F122 : notes et outils (tracé, guides) dessinés dans la zone réduite du téléphone
  const tr = transformNotes();
  for (const id of ['calque-notes', 'calque-outils']) { const g = $(id); if (g) { if (tr) g.setAttribute('transform', tr); else g.removeAttribute('transform'); } }
  const h = +Math.max(PAGE_H_U, bas + demi).toFixed(1);
  const e = ETENDUE.e;
  const vb = `${-e} 0 ${827 + 2 * e} ${h}`;
  if (f.getAttribute('viewBox') !== vb) {
    f.setAttribute('viewBox', vb);
    const fond = $('fond-page');
    if (fond) fond.setAttribute('height', h);
    // F96 : fond blanc de la zone des notes élargie (sous le modèle, sur toute la largeur)
    const fn = $('fond-notes');
    if (fn) { fn.setAttribute('x', -e); fn.setAttribute('width', 827 + 2 * e); fn.setAttribute('height', Math.max(0, h - 629.8)); }
    // v1.23 (F97) : trait noir du bas du modèle, au haut de la zone des notes, sur toute sa largeur
    const tb = $('trait-bas');
    if (tb) { tb.setAttribute('x', -e); tb.setAttribute('width', 827 + 2 * e); }
    document.body.classList.toggle('notes-etendues', e > 0);
  }
  majFeuille(f, k, e, h);
}

// Poignée (HTML, au-dessus de l'éditeur) : réutilisée pendant un geste (le doigt garde sa cible). F52 : une seule,
// pour déplacer, seulement pendant l'écriture ou un déplacement ; plus de poignées de taille (taille automatique).
function rendrePoignees() {
  const c = $('calque-poignees');
  const n = choisie && noteParId(choisie);
  const active = n && (mode === 'edition' || (geste && geste.type === 'deplace' && geste.id === n.id));
  if (!active) { c.replaceChildren(); return; }
  const k = echelle();
  const places = [['deplacer', n.x, n.y, 'Déplacer la note']];
  for (const [coin, x, y, titre] of places) {
    let d = c.querySelector(`[data-coin="${coin}"]`);
    if (!d) {
      d = document.createElement('div');
      d.className = 'poignee-note' + (coin === 'deplacer' ? ' deplacer' : '');
      d.dataset.coin = coin;
      d.title = titre;
      d.setAttribute('aria-label', titre);
      c.appendChild(d);
    }
    d.dataset.id = n.id;
    // à gauche, juste au-dessus de la 1re ligne (ne cache pas le texte)
    d.style.left = `${Math.max(0, xPx(x, k) - DEMI_POIGNEE - 6)}px`;
    d.style.top = `${yPx(y, k) - DEMI_POIGNEE - 10}px`;
  }
}

// F64 : pendant l'écriture d'une note, les barres de l'appli (haut ; boutons d'étapes du bas sur le téléphone) sont
// cachées. La place libérée en haut est ajoutée au-dessus de la fiche (marge de la zone qui défile) : la fiche ne
// bouge pas sous le doigt, ni quand les barres disparaissent, ni quand elles reviennent.
function majEcriture() {
  const ecrit = mode === 'edition';
  const b = document.body;
  if (ecrit === b.classList.contains('ecriture-note')) return;
  const sc = $('scene');
  if (ecrit) {
    // v1.53 : la marge de la barre d'état, comprise dans la barre, passe à la page pendant l'écriture
    const h = $('navigation').getBoundingClientRect().height - Number(document.documentElement.dataset.margeHaut || 0);
    b.classList.add('ecriture-note');
    sc.style.paddingTop = `${parseFloat(getComputedStyle(sc).paddingTop) + h}px`;
  } else {
    b.classList.remove('ecriture-note');
    sc.style.paddingTop = '';
  }
}

function majBarre() {
  majEcriture();
  const visible = mode === 'edition' || !!(choisie && noteParId(choisie));
  $('barre-note').hidden = !visible;
  $('barre-note-edition').hidden = mode !== 'edition';
  if (mode === 'edition') majBoutonsStyle();
  majAnnuler(); // F78
  placerBarre();
}

// Barre collée en bas de la partie visible de l'écran (au-dessus du clavier) ; un espace sous la page permet de
// faire défiler les notes du bas au-dessus de la barre et du clavier.
function placerBarre() {
  const b = $('barre-note');
  let espace = hauteurClavier();
  if (!b.hidden) {
    const v = vue();
    const h = b.offsetHeight;
    b.style.top = `${Math.round(v.haut + v.hauteur - h)}px`;
    espace += h;
  }
  $('espace-clavier').style.height = `${espace}px`;
}

// Point du texte où se trouve le curseur (sinon le haut de l'éditeur).
function rectCurseur() {
  const s = window.getSelection();
  if (s && s.rangeCount && editeur.el.contains(s.focusNode)) {
    let rect = null;
    try {
      const r = document.createRange();
      r.setStart(s.focusNode, s.focusOffset);
      r.collapse(true);
      rect = r.getBoundingClientRect();
      if (!rect.height) { const rs = r.getClientRects(); if (rs.length) rect = rs[0]; }
      if ((!rect || !rect.height) && s.focusNode.nodeType === 1) {
        const voisin = s.focusNode.childNodes[s.focusOffset] || s.focusNode.childNodes[s.focusOffset - 1];
        if (voisin && voisin.getBoundingClientRect) rect = voisin.getBoundingClientRect();
      }
    } catch (_) { rect = null; }
    if (rect && rect.height) return rect;
  }
  const e = editeur.el.getBoundingClientRect();
  return { top: e.top, bottom: Math.min(e.bottom, e.top + 40), left: e.left, right: Math.min(e.right, e.left + 40) };
}

// La note en cours d'écriture reste visible entre la barre de navigation et la barre de mise en forme.
function garderVisible() {
  if (!editeur) return;
  const v = vue();
  const haut = Math.max($('navigation').getBoundingClientRect().bottom, v.haut) + 8;
  const b = $('barre-note');
  const bas = (b.hidden ? v.haut + v.hauteur : b.getBoundingClientRect().top) - 8;
  const sc = $('scene');
  // Note entière si elle tient entre les deux barres, sinon au moins la ligne du curseur.
  const e = editeur.el.getBoundingClientRect();
  const r = e.height <= bas - haut ? e : rectCurseur();
  if (r.bottom > bas) sc.scrollTop += r.bottom - bas;
  else if (r.top < haut) sc.scrollTop -= haut - r.top;
  // F74 : fiche zoomée : la note (ou au moins le curseur) reste aussi visible en largeur.
  const s = sc.getBoundingClientRect();
  const g = s.left + 8, d = s.right - 8;
  const rh = e.width <= d - g ? e : rectCurseur();
  if (rh.right > d) sc.scrollLeft += rh.right - d;
  else if (rh.left < g) sc.scrollLeft -= g - rh.left;
}

// Clavier ouvert / fermé, défilement de la partie visible.
export function surVue() {
  if (!ctx) return;
  // iPadOS peut décaler toute la page vers le haut pour montrer le texte : on la remet en place et on fait
  // défiler la fiche à la place, pour garder la barre de navigation visible.
  if (mode === 'edition' && !window.__vueTest && window.visualViewport && window.visualViewport.offsetTop > 0) window.scrollTo(0, 0);
  placerBarre();
  garderVisible();
}

// Taille de la page changée : éditeur et poignées replacés.
export function apresRedimension() {
  if (!ctx) return;
  placerEditeur();
  rendreNotes();
}

function choisir(id) {
  choisie = id;
  rendreNotes();
}

export function deselectionner() {
  if (mode === 'edition') fermerEditeur();
  choisie = null;
  rendreNotes();
}

// ---------- Gestes ----------
function boite(n) { return { x: n.x, y: n.y, l: n.l, h: n.h }; }

function dessinerGuides(lst) {
  const outils = $('calque-outils');
  outils.querySelectorAll('.guide').forEach((e) => e.remove());
  for (const g of lst) {
    if (g.axe === 'v') el('line', { class: 'guide', x1: g.pos, x2: g.pos, y1: ZONE_NOTES.haut, y2: ZONE_NOTES.bas }, outils);
    else el('line', { class: 'guide', x1: ZONE_NOTES.gauche - BORDS_IMPRIMES.gauche, x2: ZONE_NOTES.droite + BORDS_IMPRIMES.gauche, y1: g.pos, y2: g.pos }, outils);
  }
}

function annulerAppui() {
  if (appui) clearTimeout(appui.minuterie);
  appui = null;
}

// Rectangle de la future note : tracé, ou taille standard à l'endroit de l'appui.
function boiteTrace(g) {
  const l = Math.abs(g.x - g.x0), h = Math.abs(g.y - g.y0);
  if (l < 20 || h < 12) return contraindre({ x: g.x0, y: g.y0, l: NOTE_STANDARD.l, h: NOTE_STANDARD.h });
  return contraindre({ x: Math.min(g.x0, g.x), y: Math.min(g.y0, g.y), l, h });
}

function apercuTrace() {
  const b = boiteTrace(geste);
  let r = $('trace');
  if (!r) r = el('rect', { id: 'trace', class: 'appui-long' }, $('calque-outils'));
  r.setAttribute('x', b.x); r.setAttribute('y', b.y); r.setAttribute('width', b.l); r.setAttribute('height', b.h);
}

// v1.15 (F63) : appui long = directement une note en écriture (plus de menu) : sur le blanc, une NOUVELLE note
// (placée selon F61, quel que soit l'endroit de l'appui) ; sur une note, cette note. L'ouverture se fait quand le
// doigt se lève (même geste : le clavier de l'iPad peut s'ouvrir). Pendant l'appui, la place de la future note
// est montrée en pointillés.
function debutAppuiLong() {
  if (!appui) return;
  appui.long = true;
  absorbeJusqua = Date.now() + 1500; // le doigt levé n'ouvre pas la case de la fiche dessous
  if (!(appui.id && noteParId(appui.id))) {
    const b = placeNouvelle(notesFiche().filter((n) => !editeur || n.id !== editeur.note.id || texteNote(n).trim()));
    let r = $('trace');
    if (!r) r = el('rect', { id: 'trace', class: 'appui-long' }, $('calque-outils'));
    r.setAttribute('x', b.x); r.setAttribute('y', b.y); r.setAttribute('width', NOTE_STANDARD.l); r.setAttribute('height', TAILLE_MIN.h);
  }
  if (navigator.vibrate) { try { navigator.vibrate(15); } catch (_) { /* rien */ } }
}

// F61 : place d'une nouvelle note : bord gauche de la zone des notes, juste sous la note la plus basse (écart d'une
// ligne) ; aucune note : en haut à gauche. Jamais sous le bas imprimable.
// v1.16 (F61 bis) : place libre la plus HAUTE au bord gauche : en partant du haut de la zone des notes, première
// position où la note (l × h ; par défaut une ligne à la taille par défaut, largeur d'une note standard) ne chevauche
// aucune note, à ECART_NOTES près. Un trou entre deux notes, ou le côté gauche d'une note placée à droite, compte.
// Page pleine : au plus bas imprimable (jamais dessous).
const ECART_NOTES = 8; // unités 827
export function placeNouvelle(notes, l = NOTE_STANDARD.l, h = Math.max(TAILLE_MIN.h, (STYLE_DEFAUT.taille / S) * INTERLIGNE)) {
  const x = ZONE_NOTES.gauche;
  l = Math.min(l, ZONE_NOTES.droite - x);
  const limite = ZONE_NOTES.bas - h;
  const genantes = (notes || []).filter((n) => n.x < x + l + ECART_NOTES && n.x + n.l + ECART_NOTES > x);
  const libre = (y) => genantes.every((n) => y + h + ECART_NOTES <= n.y || y >= n.y + n.h + ECART_NOTES);
  const essais = [ZONE_NOTES.haut, ...genantes.map((n) => n.y + n.h + ECART_NOTES)]
    .filter((y) => y >= ZONE_NOTES.haut && y <= limite).sort((a, b) => a - b);
  const y = essais.find(libre);
  return { x, y: y === undefined ? Math.max(ZONE_NOTES.haut, limite) : y };
}

// Fin de l'appui long (doigt levé) : ouvre la note touchée ou crée la nouvelle note.
function finAppuiLong(a, e) {
  $('trace')?.remove();
  const n = a.id && noteParId(a.id);
  if (n) {
    if (editeur && editeur.note.id !== n.id) fermerEditeur(); // sans attendre : le clavier s'ouvre dans ce geste
    ouvrirEditeur(n, { x: e.clientX, y: e.clientY });
    return;
  }
  if (editeur) fermerEditeur();
  const b = placeNouvelle(notesFiche());
  const nv = { id: nouvelId(), x: b.x, y: b.y, l: TAILLE_MIN.l, h: TAILLE_MIN.h, runs: [] };
  marquerBord(nv); // F96
  notesFiche().push(nv);
  choisie = nv.id;
  ouvrirEditeur(nv); // dans le même geste
}

function surPointerDown(e) {
  histoire(); // F90
  if (!ctx.fiche() || !e.isPrimary || (ctx.lectureSeule && ctx.lectureSeule())) return; // F85 : archive ouverte
  if (e.target.closest && e.target.closest('.editeur-note, .poignee-note')) return;
  annulerAppui();
  const p = versUnites(e);
  const cible = e.target.closest && e.target.closest('[data-id]');
  const id = cible && noteParId(cible.getAttribute('data-id')) ? cible.getAttribute('data-id') : null;
  appui = { id, cx: e.clientX, cy: e.clientY, p, pointer: e.pointerId, long: false, minuterie: null };
  if (id || (p.y >= ZONE_NOTES.haut && p.y <= ZONE_NOTES.bas)) appui.minuterie = setTimeout(debutAppuiLong, APPUI_LONG_MS);
}

// Poignées : pointerdown sans action par défaut (le texte en cours d'écriture garde le focus et le curseur).
function surPoigneeDown(e) {
  histoire(); // F90
  const p0 = e.target.closest && e.target.closest('.poignee-note');
  if (!p0 || !e.isPrimary) return;
  e.preventDefault();
  e.stopPropagation();
  const n = noteParId(choisie);
  if (!n) return;
  annulerAppui();
  if (editeur) { const s = lireSelection(); if (s) selectionSauvee = s; }
  const coin = p0.dataset.coin;
  geste = { type: coin === 'deplacer' ? 'deplace' : 'taille', coin, id: n.id, p0: versUnites(e), b0: boite(n), pointer: e.pointerId, bouge: false };
}

function surPointerMove(e) {
  if (appui && !appui.long && e.pointerId === appui.pointer) {
    // Le doigt bouge avant l'appui long : c'est un défilement ou un balayage, rien n'est créé.
    if (Math.hypot(e.clientX - appui.cx, e.clientY - appui.cy) > BOUGE_PX) annulerAppui();
    return;
  }
  if (appui && appui.long && e.pointerId === appui.pointer && Math.hypot(e.clientX - appui.cx, e.clientY - appui.cy) > 3 * BOUGE_PX) {
    annulerAppui(); $('trace')?.remove(); // le doigt part après l'appui long : rien n'est créé
    return;
  }
  if (!geste || e.pointerId !== geste.pointer) return;
  if (geste.type === 'deplace') { geste.dernier = { x: e.clientX, y: e.clientY }; majDefilementAuto(); }
  deplacerVers(e);
}

// Applique la position du doigt (coordonnées écran) au geste en cours.
function deplacerVers(e) {
  if (!geste) return;
  const p = versUnites(e);
  if (geste.type === 'trace') {
    geste.x = borner(p.x, ZONE_NOTES.gauche, ZONE_NOTES.droite);
    geste.y = borner(p.y, ZONE_NOTES.haut, ZONE_NOTES.bas);
    apercuTrace();
    return;
  }
  const n = noteParId(geste.id);
  if (!n) return;
  const dx = p.x - geste.p0.x, dy = p.y - geste.p0.y;
  if (!geste.bouge && Math.hypot(dx, dy) * kN() < 3) return;
  geste.bouge = true;
  const autres = notesFiche().filter((o) => o.id !== n.id);
  const seuil = SEUIL_PX / kN();
  const b = { ...geste.b0 };
  if (geste.type === 'deplace') {
    marquerBord(n); // F96 : la note déplacée garde le bord de la zone de cet appareil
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
  if (geste.type === 'deplace') suivreChevauchement(n);
  placerEditeur();
  rendreNotes();
  dessinerGuides(guides(b, autres));
}

// ---------- v1.34 (F130) : plus de notes qui se chevauchent ----------
// Note tenue sur une autre ~2 s : l'autre glisse (animation douce) juste en dessous, à une ligne d'écart ; les notes
// plus bas qu'elle chevaucherait descendent aussi (en cascade). Lâchée avant 2 s sur une autre : la note lâchée se
// place juste sous l'autre (cascade aussi). Un seul pas d'annulation (↶) : la mémoire est prise au lâcher.
const ATTENTE_POUSSEE = 2000; // ms
const LIGNE_NOTE = (STYLE_DEFAUT.taille / S) * INTERLIGNE; // une ligne de texte standard (unités 827)
const seCroisent = (a, b) => a.x < b.x + b.l && b.x < a.x + a.l && a.y < b.y + b.h && b.y < a.y + a.h;
let animPoussee = 0;
const ciblesPoussee = new Map(); // id → y visé (animation)
function suivreChevauchement(n) {
  const sous = notesFiche().find((o) => o.id !== n.id && seCroisent(n, o));
  if (!sous) { clearTimeout(geste.minuteriePoussee); geste.sousId = null; return; }
  if (geste.sousId === sous.id) return;
  clearTimeout(geste.minuteriePoussee);
  geste.sousId = sous.id;
  const g = geste;
  g.minuteriePoussee = setTimeout(() => {
    if (geste !== g || g.sousId !== sous.id) return;
    const tenue = noteParId(g.id);
    if (!tenue || !seCroisent(tenue, sous)) return;
    g.sousId = null;
    animerVers(cascade(tenue, notesFiche()));
  }, ATTENTE_POUSSEE);
}
// Positions finales sans chevauchement : la note « fixe » ne bouge pas ; toute note qui en croise une déjà placée
// descend juste sous elle (une ligne d'écart), de haut en bas. Renvoie Map id → nouvel y (notes qui bougent).
export function cascade(fixe, notes) {
  const places = [{ ...fixe }];
  const nouv = new Map();
  const reste = notes.filter((o) => o.id !== fixe.id).map((o) => ({ ...o, y: ciblesPoussee.get(o.id) ?? o.y }))
    .sort((a, b) => a.y - b.y || a.x - b.x);
  for (const o of reste) {
    let y = o.y;
    for (let tour = 0; tour < 200; tour++) {
      const gene = places.filter((p) => seCroisent({ ...o, y }, p));
      if (!gene.length) break;
      y = Math.max(...gene.map((p) => p.y + p.h)) + LIGNE_NOTE;
    }
    places.push({ ...o, y });
    if (Math.abs(y - o.y) > 1e-6 || ciblesPoussee.has(o.id)) nouv.set(o.id, y);
  }
  return nouv;
}
function animerVers(cibles) {
  if (!cibles.size) return;
  for (const [id, y] of cibles) ciblesPoussee.set(id, y);
  cancelAnimationFrame(animPoussee);
  const departs = new Map([...ciblesPoussee.keys()].map((id) => [id, noteParId(id)?.y]));
  const t0 = performance.now(), DUREE = 280;
  const pas = (t) => {
    const u = Math.min(1, (t - t0) / DUREE), e = 1 - (1 - u) ** 3;
    for (const [id, y] of ciblesPoussee) { const o = noteParId(id); const y0 = departs.get(id); if (o && y0 !== undefined) { o.y = y0 + (y - y0) * e; marquerBord(o); } }
    rendreNotes();
    if (u < 1) animPoussee = requestAnimationFrame(pas);
    else { animPoussee = 0; ciblesPoussee.clear(); }
  };
  animPoussee = requestAnimationFrame(pas);
}
// Fin d'animation tout de suite (lâcher, annulation) : positions finales posées.
function finirPoussee() {
  if (animPoussee) cancelAnimationFrame(animPoussee);
  animPoussee = 0;
  for (const [id, y] of ciblesPoussee) { const o = noteParId(id); if (o) { o.y = y; marquerBord(o); } }
  ciblesPoussee.clear();
}
// Lâcher : la note lâchée qui en chevauche une autre se place juste dessous ; puis cascade vers le bas.
function placerAuLacher(n) {
  finirPoussee();
  const notes = notesFiche();
  const gene = notes.filter((o) => o.id !== n.id && seCroisent(n, o));
  if (gene.length) n.y = Math.max(...gene.map((o) => o.y + o.h)) + LIGNE_NOTE; // les notes plus bas descendent (cascade)
  for (const [id, y] of cascade(n, notes)) { const o = noteParId(id); if (o) { o.y = y; marquerBord(o); } }
  return true;
}

// ---------- F65 : défilement automatique pendant le déplacement d'une note ----------
// Doigt à moins de ~1 cm d'un bord de la partie visible (en bas : au-dessus de la barre de la note) : la fiche
// défile dans ce sens, plus vite près du bord ; la note reste sous le doigt. Arrêt quand le doigt s'éloigne du bord,
// au bout de la fiche, ou quand le doigt se lève.
const BORD_PX = 38; // ≈ 1 cm
// v1.34 (F131) : vitesse maximale réduite de moitié (18 → 9 px par image) et démarrage progressif (~0,6 s) ; même bord.
const VITESSE_MAX = 9; // px par image
const MONTEE_MS = 600;
let defilAuto = 0;
function vitesseBord(d) { return d >= BORD_PX ? 0 : VITESSE_MAX * (1 - Math.max(0, d) / BORD_PX); }
const rampe = () => 0.15 + 0.85 * (geste && geste.defilDebut ? Math.min(1, (performance.now() - geste.defilDebut) / MONTEE_MS) : 0);
// v1.34 (F129) : haut de la zone des notes (ligne noire) à l'écran : la page ne remonte jamais au-dessus pendant un
// déplacement de note (la note bute sur ce haut : contraindre).
function hautZoneEcran() {
  const p = svg().createSVGPoint();
  p.x = 0; p.y = VUE_NOTES.oy + HAUT_ZONE_NOTES * VUE_NOTES.s;
  return p.matrixTransform(svg().getScreenCTM()).y;
}
function bordsVisibles() {
  const v = vue();
  const vv = window.visualViewport;
  const gauche = vv && !window.__vueTest ? vv.offsetLeft : 0;
  const largeur = vv && !window.__vueTest ? vv.width : window.innerWidth;
  const sc = $('scene').getBoundingClientRect();
  const b = $('barre-note');
  const bas = b && !b.hidden ? Math.min(v.haut + v.hauteur, b.getBoundingClientRect().top) : v.haut + v.hauteur;
  return { haut: Math.max(sc.top, v.haut), bas: Math.min(sc.bottom, bas), gauche, droite: gauche + largeur };
}
function pasDefilement() {
  if (!geste || geste.type !== 'deplace' || !geste.dernier) return { dx: 0, dy: 0 };
  const { x, y } = geste.dernier;
  const r = bordsVisibles();
  let dy = 0, dx = 0;
  dy -= vitesseBord(y - r.haut); dy += vitesseBord(r.bas - y);
  dx -= vitesseBord(x - r.gauche); dx += vitesseBord(r.droite - x);
  // F129 : jamais vers la partie haute : vers le haut, au plus jusqu'à ce que la ligne noire arrive en haut de l'écran
  if (dy < 0) dy = Math.max(dy, Math.min(0, hautZoneEcran() - r.haut));
  if (!dx && !dy) return { dx: 0, dy: 0 };
  const k = rampe();
  const arrondi = (v) => Math.sign(v) * Math.ceil(Math.abs(v) * k);
  // vers le haut : jamais plus que la place qui reste jusqu'à la ligne noire
  return { dx: arrondi(dx), dy: dy < 0 ? -Math.min(Math.ceil(-dy * k), Math.floor(-dy)) : arrondi(dy) };
}
function majDefilementAuto() {
  if (defilAuto) return;
  if (geste && !geste.defilDebut) geste.defilDebut = performance.now(); // F131 : départ de la montée en vitesse
  const { dx, dy } = pasDefilement();
  if (!dx && !dy) { if (geste) geste.defilDebut = 0; return; }
  const tour = () => {
    defilAuto = 0;
    const { dx: ddx, dy: ddy } = pasDefilement();
    if (!ddx && !ddy) { if (geste) geste.defilDebut = 0; return; }
    const sc = $('scene');
    const avant = [sc.scrollTop, sc.scrollLeft, window.scrollX, window.scrollY];
    if (ddy) sc.scrollTop += ddy;
    if (ddx) sc.scrollLeft += ddx;
    // fiche agrandie (zoom de la page) : la page elle-même défile
    if (ddy && sc.scrollTop === avant[0]) window.scrollBy(0, ddy);
    if (ddx && sc.scrollLeft === avant[1]) window.scrollBy(ddx, 0);
    const bouge = sc.scrollTop !== avant[0] || sc.scrollLeft !== avant[1] || window.scrollX !== avant[2] || window.scrollY !== avant[3];
    if (!bouge) return; // bout de la fiche
    deplacerVers({ clientX: geste.dernier.x, clientY: geste.dernier.y });
    defilAuto = requestAnimationFrame(tour);
  };
  defilAuto = requestAnimationFrame(tour);
}
function arreterDefilementAuto() { if (defilAuto) cancelAnimationFrame(defilAuto); defilAuto = 0; }

// Toucher court (sans bouger) : sur une note = sélectionner, puis écrire ; ailleurs = désélectionner.
function toucherCourt(a, e) {
  if (a.id) {
    // F52 : plus de cadre ni de sélection visible : toucher une note = écrire dedans, à l'endroit touché.
    if (editeur && editeur.note.id !== a.id) fermerEditeur();
    ouvrirEditeur(noteParId(a.id), { x: e.clientX, y: e.clientY });
    return;
  }
  if (mode === 'edition' || choisie) {
    deselectionner();
    absorbeJusqua = Date.now() + 600;
  }
}

async function surPointerUp(e) {
  if (appui && e.pointerId === appui.pointer && !appui.long) {
    const a = appui;
    annulerAppui();
    toucherCourt(a, e);
    return;
  }
  if (appui && appui.long && e.pointerId === appui.pointer) {
    const a = appui;
    annulerAppui();
    finAppuiLong(a, e);
    return;
  }
  if (!geste || e.pointerId !== geste.pointer) return;
  arreterDefilementAuto();
  const g = geste;
  geste = null;
  if (g.type === 'trace') {
    $('trace')?.remove();
    const n = { id: nouvelId(), ...boiteTrace(g), runs: [] };
    notesFiche().push(n);
    choisie = n.id;
    ouvrirEditeur(n); // dans le même geste : le clavier de l'iPad s'ouvre
    await ctx.enregistrer(ctx.fiche());
    return;
  }
  dessinerGuides([]);
  const n = noteParId(g.id);
  if (!n) return;
  choisie = n.id;
  placerEditeur();
  rendreNotes();
  if (editeur && document.activeElement !== editeur.el) {
    editeur.el.focus();
    if (selectionSauvee) { try { poserSelection(selectionSauvee.a, selectionSauvee.b); } catch (_) {} }
  }
  clearTimeout(g.minuteriePoussee);
  if (g.bouge) { // F78 : déplacement / taille = un pas (F130 : notes poussées comprises)
    if (g.type === 'deplace') { placerAuLacher(n); placerEditeur(); rendreNotes(); }
    else finirPoussee();
    memoriser(n);
    await ctx.enregistrer(ctx.fiche());
  }
}

function surPointerCancel(e) {
  if (appui && e.pointerId === appui.pointer) { annulerAppui(); $('trace')?.remove(); }
  arreterDefilementAuto();
  if (geste && e.pointerId === geste.pointer) {
    if (geste.type === 'trace') $('trace')?.remove();
    clearTimeout(geste.minuteriePoussee);
    if (geste.type === 'deplace' && geste.bouge) { const n = noteParId(geste.id); if (n) placerAuLacher(n); }
    geste = null;
    dessinerGuides([]);
    rendreNotes();
  }
}

// ---------- Éditeur de texte riche ----------
const pxDeTaille = (taille) => (taille / S) * kN();

function hexCouleur(rgb) {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(rgb || '');
  if (!m) return STYLE_DEFAUT.couleur;
  const hex = '#' + [m[1], m[2], m[3]].map((v) => (+v).toString(16).padStart(2, '0')).join('');
  // couleur la plus proche de la palette
  let best = COULEURS_NOTE[0].valeur, dmin = Infinity;
  for (const c of COULEURS_NOTE) {
    const v = ecran(c.valeur); // F84 : en sombre, comparée à la couleur éclaircie affichée
    const a = [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16));
    const d = (a[0] - +m[1]) ** 2 + (a[1] - +m[2]) ** 2 + (a[2] - +m[3]) ** 2;
    if (d < dmin) { dmin = d; best = c.valeur; }
  }
  return dmin < 3000 ? best : hex;
}

function styleDeNoeud(noeud, racine) {
  const e = noeud.nodeType === 1 ? noeud : noeud.parentElement;
  const cs = getComputedStyle(e);
  const taillePx = parseFloat(cs.fontSize);
  let taille = Math.round(taillePx / kN() * S);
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
  const runs = liste.map((a) => ({ t: a.texte.replace(/\u00a0/g, ' '), ...styleDeNoeud(a.br || a.bloc ? (a.node.previousSibling || a.node.parentNode) : a.node, racine) }));
  return normaliserRuns(runs);
}

function ecrireEditeur(racine, runs) {
  racine.replaceChildren();
  const tout = runs.map((r) => r.t).join('');
  for (const r of runs) {
    const sp = document.createElement('span');
    sp.style.fontSize = `${pxDeTaille(r.taille)}px`;
    sp.style.color = ecran(r.couleur); // F84 : éclaircie en sombre (relue ci-dessous vers la vraie couleur)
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
    if (a.br && pos === a.debut + 1) return [a.node.parentNode, [...a.node.parentNode.childNodes].indexOf(a.node) + 1];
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
  const k0 = echelle(), k = kN(); // F122 : tailles réduites comme la zone des notes sur le téléphone
  // F52 : largeur = ligne la plus longue, retour à la ligne au bord droit imprimable de la fiche.
  Object.assign(editeur.el.style, {
    left: `${xPx(n.x, k0)}px`, top: `${yPx(n.y, k0)}px`, width: 'max-content', maxWidth: `${(bordDroitNote(n) - n.x) * k}px`,
    minWidth: `${TAILLE_MIN.l * k}px`, minHeight: '0px',
    maxHeight: `${(ZONE_NOTES.bas - n.y) * k}px`, padding: `${MARGE * k}px`, lineHeight: String(INTERLIGNE),
    fontSize: `${pxDeTaille(STYLE_DEFAUT.taille)}px`, color: STYLE_DEFAUT.couleur,
  });
}

// Ouvre l'écriture dans une note ; « point » (coordonnées écran) place le curseur à l'endroit touché.
export function ouvrirEditeur(n, point) {
  if (!n) return;
  if (editeur && editeur.note.id === n.id) return;
  if (editeur) fermerEditeur();
  mode = 'edition';
  choisie = n.id;
  marquerBord(n); // F96 : écrite ici : retour à la ligne au bord de la zone de cet appareil
  const div = document.createElement('div');
  div.className = 'editeur-note';
  div.contentEditable = 'true';
  div.setAttribute('autocorrect', 'off');
  div.setAttribute('enterkeyhint', 'enter'); // F52 : la touche Entrée du clavier = nouvelle ligne
  div.spellcheck = false;
  div.dataset.id = n.id;
  editeur = { el: div, note: n };
  $('calque-editeur').appendChild(div);
  placerEditeur();
  ecrireEditeur(div, normaliserRuns(n.runs).length ? normaliserRuns(n.runs) : []);
  frappe = null;
  histoire(); // F90 : historique de la fiche (point de départ avant toute modification)
  div.addEventListener('beforeinput', surAvantSaisie);
  div.addEventListener('input', surSaisie);
  div.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); deselectionner(); return; }
    // F52 : Entrée = nouvelle ligne dans la même note (même si le clavier n'annonce pas « insertParagraph »)
    if (e.key === 'Enter' && !e.isComposing && !e.altKey && !e.metaKey && !e.ctrlKey) { e.preventDefault(); insererIci('\n'); }
  });
  // F55 : collage natif (Coller de l'iPad / du téléphone / Ctrl+V) : texte brut seulement, au style du curseur.
  div.addEventListener('paste', (e) => {
    const t = e.clipboardData && e.clipboardData.getData('text/plain');
    e.preventDefault();
    if (t) { collageEnCours = true; try { insererIci(t.replace(/\r\n?/g, '\n')); } finally { collageEnCours = false; } }
  });
  rendreNotes();
  // focus dans le même geste (clavier de l'iPad)
  div.focus();
  let pos = atomes(div).total;
  if (point && document.caretRangeFromPoint) {
    const r = document.caretRangeFromPoint(point.x, point.y);
    if (r && div.contains(r.startContainer)) pos = positionDepuisDom(div, r.startContainer, r.startOffset);
  }
  try { poserSelection(pos, pos); } catch (_) {}
  selectionSauvee = { a: pos, b: pos };
  garderVisible();
  requestAnimationFrame(garderVisible);
}

// ---------- v1.20 (F90) : UN SEUL historique par fiche pour toutes ses notes ----------
// v1.18 (F78) gardait un historique PAR NOTE (celle qu'on touchait) : une note COLLÉE était une nouvelle note, donc un
// historique neuf qui commençait APRÈS le collage (rien à annuler) ; une note SUPPRIMÉE n'existait plus, donc plus
// rien à quoi appliquer son historique (et la barre de la note disparaissait avec elle).
// Désormais : par fiche, états successifs de TOUTES ses notes (texte, styles, place, taille, ordre), 50 pas, dans
// l'ordre réel des actions : frappe, collage de texte, styles, déplacement, taille, COLLER une note, SUPPRIMER une
// note. La frappe continue (un caractère de plus ou de moins sur la même note, moins d'une seconde après) ne fait
// qu'un pas. Gardé par fiche tant que l'app reste ouverte (pas synchronisé) ; une version de la fiche reçue par la
// synchro le vide (on ne défait jamais le travail d'un autre appareil).
const PAS_MAX = 50;
const historiques = new Map(); // id de fiche -> { pile: [{ notes, sel, noteId, genre }], i, t, saisie, noteSaisie }
const copieNotes = (f) => JSON.parse(JSON.stringify((f && f.notes) || []));
const cleNotes = (notes) => JSON.stringify(notes.map((n) => [n.id, n.runs || [], n.x, n.y, n.l, n.h]));
const longueurNote = (notes, id) => { const n = notes.find((x) => x.id === id); return n ? texteNote(n).length : -1; };
// Historique de la fiche (créé avec l'état actuel comme point de départ). Appelé AVANT toute modification.
function histoire(f = ctx && ctx.fiche()) {
  if (!f || !f.id) return null;
  let h = historiques.get(f.id);
  if (!h) {
    h = { pile: [{ notes: copieNotes(f), sel: null, noteId: null, genre: 'depart' }], i: 0, t: 0, saisie: false, noteSaisie: null };
    historiques.set(f.id, h);
  }
  return h;
}
// Synchro : une version de cette fiche est arrivée d'un autre appareil.
export function oublierHistorique(ficheId) {
  historiques.delete(ficheId);
  if (ctx) majAnnuler();
}
// Un pas de plus (après la modification). genre : 'modif' | 'collage' | 'suppression' | 'remise'.
function memoriser(n, saisie = false, genre = 'modif') {
  const f = ctx.fiche();
  if (!f) return;
  const h = histoire(f);
  const sel = n && editeur && editeur.note.id === n.id ? lireSelection() : null;
  const e = { notes: copieNotes(f), sel, noteId: n ? n.id : null, genre };
  const haut = h.pile[h.i];
  if (cleNotes(e.notes) === cleNotes(haut.notes)) { if (e.sel && haut.noteId === e.noteId) haut.sel = e.sel; return; }
  h.pile.length = h.i + 1; // ce qui avait été annulé ne peut plus être rétabli
  const dl = Math.abs(longueurNote(e.notes, e.noteId) - longueurNote(haut.notes, e.noteId));
  if (saisie && h.saisie && h.noteSaisie === e.noteId && h.i > 0 && Date.now() - h.t < 1000 && dl <= 1) h.pile[h.i] = e; // même pas
  else { h.pile.push(e); h.i++; }
  while (h.pile.length > PAS_MAX + 1) { h.pile.shift(); h.i--; }
  h.t = Date.now();
  h.saisie = saisie;
  h.noteSaisie = e.noteId;
  majAnnuler();
}
// v1.59 (F177) : heure posée par double toucher : un pas du même historique (↶ dans l'ordre réel des actions).
export function noterHeure(cle, avant, apres) {
  const f = ctx.fiche(), h = histoire(f);
  if (!h) return;
  h.pile.length = h.i + 1;
  h.pile.push({ notes: copieNotes(f), sel: null, noteId: null, genre: 'heure', heure: { cle, avant, apres } });
  h.i++;
  while (h.pile.length > PAS_MAX + 1) { h.pile.shift(); h.i--; }
  h.saisie = false;
  majAnnuler();
}
const consultationOuverte = () => { const b = $('bandeau-consultation'); return !!(b && !b.hidden); };
export function peutAnnuler() { const f = ctx && ctx.fiche(), h = f && historiques.get(f.id); return !!(h && h.i > 0); } // v1.62 : la mise à jour attend plus longtemps
function majAnnuler() {
  const f = ctx && ctx.fiche();
  const h = f && historiques.get(f.id);
  const annulable = !!(h && h.i > 0) && !consultationOuverte();
  const peutRetablir = !!(h && h.i < h.pile.length - 1) && !consultationOuverte();
  $('note-annuler').disabled = !annulable;
  $('note-retablir').disabled = !peutRetablir;
  // Flèche de la barre grise : seulement quand AUCUNE note n'est ouverte et qu'il y a quelque chose à annuler.
  const b = $('btn-annuler-fiche');
  if (b) b.hidden = !(annulable && $('barre-note').hidden && mode === 'normal' && !choisie);
}
// Remet les notes de la fiche dans l'état donné, en gardant les mêmes objets pour les notes qui restent (l'éditeur
// ouvert continue de tenir la bonne note).
function appliquerNotes(f, notes) {
  const avant = new Map((f.notes || []).map((n) => [n.id, n]));
  f.notes = notes.map((s) => {
    const c = JSON.parse(JSON.stringify(s));
    const n = avant.get(s.id);
    if (!n) return c;
    for (const k of Object.keys(n)) delete n[k];
    return Object.assign(n, c);
  }).filter((n) => texteNote(n).trim() || (editeur && editeur.note === n)); // jamais de note vide fantôme
}
function revenirA(j) {
  const f = ctx.fiche();
  const h = f && historiques.get(f.id);
  if (!h || j < 0 || j >= h.pile.length || consultationOuverte()) return;
  // heure : remise seulement si elle n'a pas été changée à la main depuis
  const pas = (h.pile[Math.max(h.i, j)] || {}).heure, [de, a] = pas ? (j < h.i ? [pas.apres, pas.avant] : [pas.avant, pas.apres]) : [];
  h.i = j;
  h.saisie = false;
  if (pas && (f[pas.cle] || '') === de) ctx.poserHeure(pas.cle, a);
  const e = h.pile[j];
  appliquerNotes(f, e.notes);
  if (editeur && !f.notes.includes(editeur.note)) { editeur.el.remove(); editeur = null; frappe = null; mode = 'normal'; }
  if (choisie && !f.notes.some((n) => n.id === choisie)) choisie = null;
  if (editeur) {
    const n = editeur.note;
    ecrireEditeur(editeur.el, normaliserRuns(n.runs || []));
    placerEditeur();
    const fin = atomes(editeur.el).total;
    const s = e.sel && e.noteId === n.id ? e.sel : null;
    const a = s ? Math.min(s.a, fin) : fin, b = s ? Math.min(s.b, fin) : fin;
    frappe = null;
    if (document.activeElement !== editeur.el) editeur.el.focus();
    try { poserSelection(a, b); } catch (_) {}
    selectionSauvee = { a, b };
    majBoutonsStyle();
    garderVisible();
  }
  // Bandeau « Note supprimée · Annuler » : la note est revenue par la flèche, le bandeau n'a plus rien à faire.
  if (bandeauNote && bandeauNote.ficheId === f.id && f.notes.some((n) => n.id === bandeauNote.id)) cacherBandeau();
  rendreNotes();
  majAnnuler();
  clearTimeout(minuterieEnregistrement);
  ctx.enregistrer(f);
}
const annuler = () => {
  const h = histoire(), f = ctx.fiche();
  if (!h) return;
  // heure retapée à la main depuis : ce pas n'a plus rien à annuler
  while (h.i > 0 && h.pile[h.i].heure && (f[h.pile[h.i].heure.cle] || '') !== h.pile[h.i].heure.apres) h.i--;
  if (h.i > 0) revenirA(h.i - 1); else majAnnuler();
};
const retablir = () => { const h = histoire(); if (h) revenirA(h.i + 1); };

// F78 : après « Supprimer » une note entière : bandeau « Note supprimée · Annuler » (10 s). v1.20 (F90) : il fait la
// même chose que la flèche (il annule ce pas de l'historique) ; jamais deux fois.
let minuterieBandeau = 0;
let bandeauNote = null; // { id, ficheId } de la note que le bandeau propose de remettre
function cacherBandeau() {
  clearTimeout(minuterieBandeau);
  const b = $('bandeau-note-supprimee');
  if (b) b.hidden = true;
  bandeauNote = null;
}
function bandeauSupprimee(note, ficheId, index) {
  let b = $('bandeau-note-supprimee');
  if (!b) {
    b = document.createElement('div');
    b.id = 'bandeau-note-supprimee'; b.className = 'bandeau-annuler'; b.setAttribute('role', 'status');
    b.innerHTML = '<span>Note supprimée</span><span class="point">·</span><button type="button" class="bandeau-bouton">Annuler</button>';
    document.body.appendChild(b);
  }
  clearTimeout(minuterieBandeau);
  b.hidden = false;
  bandeauNote = { id: note.id, ficheId };
  b.querySelector('button').onclick = async () => {
    cacherBandeau();
    const f = ctx.toutesLesFiches().find((x) => x.id === ficheId);
    if (!f) return;
    if (!f.notes) f.notes = [];
    if (f.notes.some((x) => x.id === note.id)) return; // déjà revenue (flèche) : rien de plus
    const h = historiques.get(ficheId);
    const haut = h && h.pile[h.i];
    if (ctx.fiche() === f && haut && haut.genre === 'suppression' && haut.noteId === note.id && h.i > 0) {
      revenirA(h.i - 1); // exactement comme la flèche
    } else {
      // d'autres changements ont suivi (ou autre fiche) : la note revient à sa place, et c'est un pas de plus
      f.notes.splice(Math.min(index, f.notes.length), 0, note);
      if (ctx.fiche() === f) { rendreNotes(); memoriser(note, false, 'remise'); }
      await ctx.enregistrer(f);
    }
    ctx.message('Note remise.', 'info', 2500);
  };
  minuterieBandeau = setTimeout(cacherBandeau, 10000);
}

let minuterieEnregistrement = null;
function surSaisie() {
  if (!editeur) return;
  corrigerPointIOS();
  const n = editeur.note;
  n.runs = lireEditeur(editeur.el);
  if (!texteNote(n)) n.runs = [];
  const sel = lireSelection();
  etatAvant = { texte: texteNote(n), caret: sel && sel.a === sel.b ? sel.a : -1 };
  marquerBord(n); // F96
  ajusterHauteur(n);
  placerEditeur();
  rendreNotes();
  garderVisible();
  memoriser(n, !collageEnCours); // F78
  clearTimeout(minuterieEnregistrement);
  minuterieEnregistrement = setTimeout(() => ctx.enregistrer(ctx.fiche()), 400);
}
let collageEnCours = false; // F78 : un collage est toujours un pas à lui seul

// Style au curseur (sans sélection) : celui choisi avant d'écrire, sinon celui du caractère précédent,
// sinon celui du premier caractère, sinon le style standard.
function styleCurseur(pos, runs = lireEditeur(editeur.el)) {
  if (frappe && frappe.pos === pos) return { ...frappe.style };
  if (pos > 0 && runs.length) return styleA(runs, pos);
  return runs.length ? styleA(runs, 1) : { ...STYLE_DEFAUT };
}

// Frappe interceptée : le texte est écrit dans le modèle (style exact), puis l'éditeur est redessiné.
// - texte tapé alors qu'un style a été choisi avant d'écrire ;
// - retour à la ligne (toujours) : la nouvelle ligne garde le style du curseur.
// Raccourci iOS « deux espaces → . » (réglage « Raccourci “.” » du clavier) : dans les notes, deux espaces restent
// deux espaces. Safari annonce ce remplacement par un événement « beforeinput » (texte « . » ou « .␠ ») :
// on l'annule et on met un espace à la place. Filet de sécurité dans surSaisie si l'annonce n'a pas pu être annulée.
const DELAI_RACCOURCI = 1500; // ms : le remplacement suit immédiatement le 2e espace
let dernierEspace = null; // { pos (après l'espace), t }
let espaceSupprime = null; // { pos, t } : espace effacé par iOS juste avant d'insérer « .␠ »
let etatAvant = null; // { texte, caret } après la dernière saisie
const recent = (o) => o && Date.now() - o.t < DELAI_RACCOURCI;

function plageCible(e, sel) {
  const tr = e.getTargetRanges ? e.getTargetRanges()[0] : null;
  if (!tr) return sel;
  const a = positionDepuisDom(editeur.el, tr.startContainer, tr.startOffset);
  const b = positionDepuisDom(editeur.el, tr.endContainer, tr.endOffset);
  return { a: Math.min(a, b), b: Math.max(a, b) };
}

// Renvoie { a, b, texte } à insérer à la place du « . » d'iOS, ou null si ce n'est pas le raccourci.
function raccourciPoint(e, sel, texte) {
  if (e.inputType !== 'insertText' && e.inputType !== 'insertReplacementText') return null;
  const d = e.data ?? (e.dataTransfer ? e.dataTransfer.getData('text/plain') : '');
  if (d !== '. ' && d !== '.') return null;
  if (!recent(dernierEspace) && !recent(espaceSupprime)) return null;
  const c = plageCible(e, sel);
  if (d === '. ') {
    // « ␠ » remplacé par « .␠ », ou « .␠ » inséré après qu'iOS a effacé l'espace : deux espaces.
    if (c.b === c.a + 1 && texte[c.a] === ' ') return { a: c.a, b: c.b, texte: '  ' };
    if (c.a === c.b && recent(espaceSupprime) && espaceSupprime.pos === c.a) return { a: c.a, b: c.a, texte: '  ' };
    if (c.a === c.b && texte[c.a - 1] === ' ') return { a: c.a, b: c.a, texte: ' ' };
    return null;
  }
  // « . » glissé devant l'espace qui vient d'être tapé (le curseur est après cet espace) : le 2e espace à la place.
  if (c.a === c.b && texte[c.a] === ' ' && sel.a === sel.b && sel.a === c.a + 1) return { a: sel.a, b: sel.a, texte: ' ' };
  return null;
}

function remplacerSaisie(a, b, texte, st) {
  const runs = lireEditeur(editeur.el);
  ecrireEditeur(editeur.el, insererTexte(runs, a, b, texte, st));
  const p = a + texte.length;
  poserSelection(p, p);
  selectionSauvee = { a: p, b: p };
  return p;
}

// Insère du texte au curseur (ou à la place de la sélection), au style du curseur.
function insererIci(texte) {
  if (!editeur) return;
  const sel = lireSelection() || selectionSauvee;
  if (!sel) return;
  const runs = lireEditeur(editeur.el);
  const st = sel.b > sel.a ? styleA(runs, sel.a + 1) : styleCurseur(sel.a, runs);
  const p = remplacerSaisie(sel.a, sel.b, texte, st);
  frappe = { pos: p, style: st };
  surSaisie();
  majBoutonsStyle();
}

function surAvantSaisie(e) {
  if (!editeur || e.isComposing) return;
  // F55 : collage annoncé seulement par « beforeinput » (sans événement « paste ») : même traitement.
  if ((e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop') && e.dataTransfer) {
    const t = e.dataTransfer.getData('text/plain');
    e.preventDefault();
    if (t) insererIci(t.replace(/\r\n?/g, '\n'));
    return;
  }
  const sel = lireSelection();
  if (!sel) return;
  const tout = texteNote({ runs: lireEditeur(editeur.el) });
  etatAvant = { texte: tout, caret: sel.a === sel.b ? sel.a : -1 };
  const rp = raccourciPoint(e, sel, tout);
  if (rp) {
    e.preventDefault();
    const st = styleCurseur(rp.a);
    const p = remplacerSaisie(rp.a, rp.b, rp.texte, st);
    frappe = { pos: p, style: st };
    dernierEspace = null; espaceSupprime = null;
    surSaisie();
    majBoutonsStyle();
    return;
  }
  if (e.inputType === 'deleteContentBackward' && sel.a === sel.b && recent(dernierEspace) && dernierEspace.pos === sel.a && tout[sel.a - 1] === ' ') {
    espaceSupprime = { pos: sel.a - 1, t: Date.now() };
  }
  if (e.inputType === 'insertText' && e.data === ' ' && sel.a === sel.b) dernierEspace = { pos: sel.a + 1, t: Date.now() };
  let texte = null;
  if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') texte = '\n';
  else if (e.inputType === 'insertText' && e.data && frappe && frappe.pos === sel.a && sel.a === sel.b) texte = e.data;
  if (texte === null) return;
  e.preventDefault();
  const runs = lireEditeur(editeur.el);
  const st = sel.b > sel.a ? styleA(runs, sel.a + 1) : styleCurseur(sel.a, runs);
  const p = remplacerSaisie(sel.a, sel.b, texte, st);
  frappe = { pos: p, style: st };
  surSaisie();
  majBoutonsStyle();
}

// Filet de sécurité : le « . » du raccourci iOS est arrivé quand même (annonce non annulable) → deux espaces.
function corrigerPointIOS() {
  const av = etatAvant;
  if (!av || av.caret < 0 || (!recent(dernierEspace) && !recent(espaceSupprime))) return false;
  const t = texteNote({ runs: lireEditeur(editeur.el) });
  const c = av.caret;
  let plage = null;
  // « ab␠| » → « ab.␠| »
  if (t.length === av.texte.length + 1 && av.texte[c - 1] === ' ' && t === `${av.texte.slice(0, c - 1)}.${av.texte.slice(c - 1)}`) plage = [c - 1, c + 1];
  // « ab| » (espace effacé par iOS) → « ab.␠| »
  else if (recent(espaceSupprime) && espaceSupprime.pos === c && t === `${av.texte.slice(0, c)}. ${av.texte.slice(c)}`) plage = [c, c + 2];
  if (!plage) return false;
  const st = styleCurseur(plage[0]);
  const p = remplacerSaisie(plage[0], plage[1], '  ', st);
  frappe = { pos: p, style: st };
  dernierEspace = null; espaceSupprime = null;
  return true;
}

export async function fermerEditeur() {
  if (!editeur) return;
  const { el: div, note: n } = editeur;
  n.runs = nettoyerSoulignement(lireEditeur(div)); // F56
  // lignes vides finales retirées
  while (n.runs.length && /\n$/.test(n.runs[n.runs.length - 1].t)) {
    const r = n.runs[n.runs.length - 1];
    r.t = r.t.replace(/\n+$/, '');
    if (!r.t) n.runs.pop(); else break;
  }
  editeur = null;
  frappe = null;
  div.remove();
  mode = 'normal';
  clearTimeout(minuterieEnregistrement);
  const f = ctx.fiche();
  if (!texteNote(n).trim()) {
    // note vide : retirée
    f.notes = f.notes.filter((x) => x.id !== n.id);
    choisie = null;
  } else {
    tailleAuto(n);
  }
  choisie = null; // F52 : rien ne reste affiché autour de la note
  rendreNotes();
  await ctx.enregistrer(f);
}

function appliquer(changement) {
  if (!editeur) return;
  const sel = lireSelection() || selectionSauvee;
  if (!sel) return;
  if (sel.b <= sel.a) {
    // Pas de sélection : le style choisi s'applique au texte qui va être tapé ici.
    const base = styleCurseur(sel.a);
    frappe = { pos: sel.a, style: { ...base, ...changement(base) } };
    if (document.activeElement !== editeur.el) { editeur.el.focus(); poserSelection(sel.a, sel.a); }
    majBoutonsStyle();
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
  memoriser(n); // F78
  ctx.enregistrer(ctx.fiche());
}

function stylesSelection() {
  if (!editeur) return [];
  const sel = lireSelection() || selectionSauvee;
  if (!sel) return [];
  if (sel.b <= sel.a) return [styleCurseur(sel.a)];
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
// Copie interne (avec les styles) + F55 : texte brut dans le presse-papiers
// du système. Au collage : si le presse-papiers du système contient autre chose que la copie interne (texte copié
// dans une autre appli, ou la visionneuse), c'est ce texte qui est collé (style standard).
function lirePressePapiers() { try { return JSON.parse(localStorage.getItem(CLE_PRESSE_PAPIERS) || 'null'); } catch (_) { return null; } }
const lectureSysteme = () => !!(navigator.clipboard && navigator.clipboard.readText);
const aColler = () => !!lirePressePapiers() || lectureSysteme();

function copier(id = choisie) {
  const n = noteParId(id);
  if (!n) return;
  if (editeur && editeur.note.id === n.id) n.runs = lireEditeur(editeur.el);
  const { x, y, l, h, runs } = n;
  try { localStorage.setItem(CLE_PRESSE_PAPIERS, JSON.stringify({ x, y, l, h, runs })); } catch (_) {}
  const texte = texteNote(n);
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texte).catch(() => {});
  ctx.message('Note copiée (aussi pour les autres applis).', 'info', 3000);
  majBarre();
}

// Ce qu'il y a à coller : { runs, x, y } (copie interne) ou { runs } (texte du système), ou null. À appeler pendant
// le toucher (lecture du presse-papiers du système permise seulement sur un geste).
function contenuACollerPromesse() {
  const pp = lirePressePapiers();
  const sys = lectureSysteme() ? navigator.clipboard.readText().catch(() => null) : Promise.resolve(null);
  return sys.then((t) => {
    const interne = pp ? texteNote(pp) : null;
    if (t && t.trim() && t.replace(/\r\n?/g, '\n') !== interne) {
      return { runs: [{ t: t.replace(/\r\n?/g, '\n'), ...STYLE_DEFAUT }] };
    }
    return pp ? { runs: JSON.parse(JSON.stringify(pp.runs)), x: pp.x, y: pp.y } : null;
  });
}

// Coller (F63) : une nouvelle note sur cette fiche, placée (avec sa vraie taille) selon F61 bis.
// v1.16 (F73) : « Coller sur toutes les fiches » retiré.
function coller() {
  const promesse = contenuACollerPromesse(); // pendant le toucher
  return (async () => {
    const c = await promesse;
    if (!c) { ctx.message('Rien à coller.', 'alerte', 3000); if (editeur) editeur.el.focus(); return; }
    if (editeur) await fermerEditeur();
    const f = ctx.fiche();
    if (!f) return;
    if (!f.notes) f.notes = [];
    histoire(f); // F90
    const n0 = { id: nouvelId(), x: ZONE_NOTES.gauche, y: ZONE_NOTES.haut, l: TAILLE_MIN.l, h: TAILLE_MIN.h, runs: JSON.parse(JSON.stringify(c.runs)) };
    marquerBord(n0); // F96
    const n = tailleAuto(n0);
    const pos = placeNouvelle(f.notes, n.l, n.h);
    n.x = pos.x; n.y = pos.y;
    f.notes.push(n);
    rendreNotes();
    memoriser(n, false, 'collage'); // F90 : Annuler = la note collée disparaît
    ctx.message('Note collée.', 'info', 3000);
    await ctx.enregistrer(f);
  })();
}

async function supprimer(id = choisie) {
  const n = noteParId(id);
  if (!n) return;
  if (!await ctx.confirmer('Supprimer la note', 'Supprimer cette note ?', 'Supprimer')) {
    if (editeur) editeur.el.focus();
    return;
  }
  if (editeur && editeur.note.id === n.id) { n.runs = lireEditeur(editeur.el); editeur.el.remove(); editeur = null; mode = 'normal'; }
  const f = ctx.fiche();
  histoire(f); // F90
  const place = f.notes.findIndex((x) => x.id === n.id);
  const copie = JSON.parse(JSON.stringify(n));
  f.notes = f.notes.filter((x) => x.id !== n.id);
  choisie = null;
  memoriser(n, false, 'suppression'); // F90 : Annuler = elle revient identique (texte, styles, place)
  bandeauSupprimee(copie, f.id, place); // F78
  rendreNotes();
  await ctx.enregistrer(f);
}

// Changement de fiche : on ferme tout.
export function changementDeFiche() {
  if (editeur) { editeur.el.remove(); editeur = null; }
  frappe = null;
  mode = 'normal';
  choisie = null;
  geste = null;
  annulerAppui();
  $('calque-poignees').replaceChildren();
}

export function installerNotes(contexte) {
  ctx = contexte;
  const s = svg();
  s.addEventListener('pointerdown', surPointerDown);
  // Pas de menu d'iPadOS (loupe, « Copier », « Enregistrer l'image ») sur l'appui long.
  s.addEventListener('contextmenu', (e) => e.preventDefault());
  const poignees = $('calque-poignees');
  poignees.addEventListener('pointerdown', surPoigneeDown);
  // Sur une poignée, le doigt ne fait pas défiler la page et ne retire pas le clavier.
  poignees.addEventListener('touchstart', (e) => { if (e.target.closest('.poignee-note')) e.preventDefault(); }, { passive: false });
  poignees.addEventListener('mousedown', (e) => e.preventDefault());
  window.addEventListener('pointermove', surPointerMove);
  window.addEventListener('pointerup', surPointerUp);
  window.addEventListener('pointercancel', surPointerCancel);
  // Pendant un geste (tracé après l'appui long, déplacement, taille), la page ne défile pas.
  $('scene').addEventListener('touchmove', (e) => { if (geste) e.preventDefault(); }, { passive: false });

  $('note-copier').addEventListener('click', () => copier());
  $('note-supprimer').addEventListener('click', () => supprimer());
  $('note-termine').addEventListener('click', deselectionner);
  $('note-coller').addEventListener('click', () => coller());
  $('note-annuler').addEventListener('click', annuler); // F78
  $('note-retablir').addEventListener('click', retablir);
  $('btn-annuler-fiche').addEventListener('click', annuler); // F90 : flèche de la barre grise (aucune note ouverte)

  // Boutons de style (et Copier) : ne prennent pas le focus (la sélection reste dans le texte, le clavier reste ouvert).
  const garderSelection = (b) => {
    b.addEventListener('pointerdown', (e) => e.preventDefault());
    b.addEventListener('mousedown', (e) => e.preventDefault());
  };
  const pal = $('style-couleurs');
  for (const c of COULEURS_NOTE) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'pastille'; b.style.background = ecran(c.valeur); b.dataset.couleur = c.valeur;
    b.title = c.nom; b.setAttribute('aria-label', c.nom);
    b.addEventListener('click', () => appliquer(() => ({ couleur: c.valeur })));
    pal.appendChild(b);
  }
  [...pal.children, $('style-moins'), $('style-plus'), $('style-gras'), $('style-souligne'), $('note-copier'), $('note-coller'), $('note-annuler'), $('note-retablir')].forEach(garderSelection);
  $('style-moins').addEventListener('click', () => changerTaille(-1));
  $('style-plus').addEventListener('click', () => changerTaille(1));
  $('style-gras').addEventListener('click', () => { const st = stylesSelection(); const tous = st.length && st.every((x) => x.gras); appliquer(() => ({ gras: !tous })); });
  $('style-souligne').addEventListener('click', () => { const st = stylesSelection(); const tous = st.length && st.every((x) => x.souligne); appliquer(() => ({ souligne: !tous })); });
  let attente = 0;
  document.addEventListener('selectionchange', () => {
    if (!editeur) return;
    const sel = lireSelection();
    // Le curseur a bougé ailleurs : le style choisi avant d'écrire est oublié.
    if (frappe && (!sel || sel.a !== frappe.pos || sel.b !== sel.a)) frappe = null;
    if (sel) { selectionSauvee = sel; majBoutonsStyle(); }
    cancelAnimationFrame(attente);
    attente = requestAnimationFrame(garderVisible);
  });
}
