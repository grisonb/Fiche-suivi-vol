// Visionneuse plein écran des PDF d'origine (LOG, FDM, CREW, FLYOPS, FUEL, GENDEC, W&B, DIVERS), dans l'appli :
// toutes les pages, boutons « Partager » (F41), « Actualiser Fiche » (F38) et « Fermer ».
// v1.14 (F54) : calque de texte transparent au-dessus de chaque page (texte du PDF, aux mêmes places), dessiné une
// fois en points PDF et mis à l'échelle en CSS. Un PDF scanné (image seulement) n'a pas de texte.
// v1.15 (F62) : sélection faite par l'appli : appui long (≈ 0,5 s, sans bouger) = mot sélectionné ; en glissant sans
// lever le doigt, la sélection s'étend ; « Copier » en bas. Deux doigts, un toucher ailleurs ou « Annuler » : retirée.
// v1.16 (F62 bis) : ZOOM ET DÉPLACEMENT GÉRÉS PAR L'APPLI, sans rien laisser au navigateur (touch-action: none sur la
// zone des pages ; Safari et Chrome ne font plus ni zoom, ni défilement, ni sélection natifs dessus) :
//   - deux doigts : zoom centré entre les doigts, de 100 % (page entière en largeur) à 500 %, la page suit les doigts ;
//   - un doigt : déplacement de la page zoomée et défilement des pages, avec élan ;
//   - double-tap : 100 % ↔ 250 % à l'endroit touché ;
//   - molette (PC) : défilement ; Ctrl + molette ou pincement du pavé tactile : zoom.
// Pendant le geste, tout le « plan » (pages côte à côte) est seulement transformé (translate + scale : fluide) ; à la
// fin, les pages sont remises à la taille du nouveau zoom et redessinées nettes : la page entière si elle tient dans
// la limite des images de Safari, sinon la seule partie visible (« tuile ») en pleine définition.
const $ = (id) => document.getElementById(id);
const ZOOM_MIN = 1;
const ZOOM_MAX = 5;
const ZOOM_DOUBLE = 2.5;
const MARGE = 12; // px autour et entre les pages, à 100 %
const PIXELS_MAX = 12e6; // pixels d'une image de page (limite des canvas de Safari iPad : 16,7 M)
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_PX = 30;

let doc = null; // document pdf.js ouvert
let pages = []; // [{ boite, img, texte, tuile, l, h (points PDF), haut1 (position à 100 %), rendu (largeur px) }]
let largeurBase = 0; // largeur d'une page à 100 % (px CSS)
let hauteur1 = 0; // hauteur du plan à 100 %
let z = 1; // zoom de la mise en page des pages (après le dernier geste)
let Z = 1; // zoom affiché (pendant un geste, Z ≠ z : le plan est mis à l'échelle Z / z)
let ox = 0, oy = 0; // décalage du plan (px écran) : point écran = point à 100 % × Z − (ox, oy)
let ouverte = false;
let jeton = 0; // pour abandonner un rendu quand la visionneuse est refermée ou rouverte
let affinage = 0;
let minuterieNet = 0;
let actions = {}; // { partager(), actualiser() } fournis par l'appli à l'ouverture

const defile = () => $('visionneuse-defile');
const plan = () => $('visionneuse-plan');
const densite = () => Math.min(window.devicePixelRatio || 1, 2);

export const estOuverte = () => ouverte;
// État de la vue (tests) : zoom affiché, décalages.
export const etatVue = () => ({ zoom: Z, x: ox, y: oy });

function texteInfo() {
  if (!doc) return;
  $('visionneuse-info').textContent = `${doc.numPages} page${doc.numPages > 1 ? 's' : ''}${Z > 1.001 ? ` · ${Math.round(Z * 100)} %` : ''}`;
}

// pdfjs : module pdf.js déjà chargé par l'appli ; octets : Uint8Array du PDF ;
// options : { partager, actualiser } (fonctions appelées par les boutons du même nom).
export async function ouvrirVisionneuse(pdfjs, octets, titre, options = {}) {
  await fermerVisionneuse();
  actions = options;
  $('vis-partager').hidden = !options.partager;
  $('vis-actualiser').hidden = !options.actualiser;
  const j = ++jeton;
  ouverte = true;
  z = Z = 1; ox = oy = 0;
  $('visionneuse-titre').textContent = titre || 'Log de nav';
  $('visionneuse-info').textContent = 'Ouverture…';
  const pl = document.createElement('div');
  pl.id = 'visionneuse-plan';
  pl.className = 'visionneuse-plan';
  defile().replaceChildren(pl);
  $('visionneuse').hidden = false;
  document.body.classList.add('visionneuse-ouverte');
  $('vis-fermer').focus();
  majVue();
  doc = await pdfjs.getDocument({ data: octets.slice(), isEvalSupported: false }).promise;
  if (j !== jeton) return;
  largeurBase = Math.max(200, defile().clientWidth - 2 * MARGE);
  pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const p = await doc.getPage(i);
    if (j !== jeton) return;
    const vp = p.getViewport({ scale: 1 });
    const boite = document.createElement('div');
    boite.className = 'vis-page';
    boite.dataset.page = String(i);
    const img = document.createElement('img');
    img.alt = `Page ${i}`;
    img.draggable = false;
    boite.appendChild(img);
    const texte = document.createElement('div');
    texte.className = 'vis-texte';
    texte.style.width = `${vp.width}px`;
    texte.style.height = `${vp.height}px`;
    boite.appendChild(texte);
    pl.appendChild(boite);
    pages.push({ boite, img, texte, tuile: null, l: vp.width, h: vp.height, rendu: 0, num: i, haut1: 0 });
    calqueTexte(p, vp, texte).catch(() => {});
  }
  mettreEnPage();
  texteInfo();
  for (const pg of pages) {
    await rendre(pg, largeurBase * densite(), j);
    if (j !== jeton) return;
  }
  defile().dataset.pret = '1';
}

// Positions des pages à 100 % (les unes sous les autres), puis tailles au zoom z.
function mettreEnPage() {
  let y = MARGE;
  for (const pg of pages) { pg.haut1 = y; y += (largeurBase * pg.h) / pg.l + MARGE; }
  hauteur1 = y;
  disposer();
}
function disposer() {
  const pl = plan();
  if (!pl) return;
  pl.style.width = `${(largeurBase + 2 * MARGE) * z}px`;
  pl.style.height = `${hauteur1 * z}px`;
  for (const pg of pages) {
    const l = largeurBase * z;
    pg.boite.style.left = `${MARGE * z}px`;
    pg.boite.style.top = `${pg.haut1 * z}px`;
    pg.boite.style.width = `${l}px`;
    pg.boite.style.height = `${(l * pg.h) / pg.l}px`;
    pg.texte.style.transform = `scale(${l / pg.l})`;
    if (pg.tuile) placerTuile(pg);
  }
}

// Décalages gardés dans les limites : plan plus étroit que l'écran = centré ; sinon jamais de vide sur les bords.
function borner() {
  const d = defile();
  const vw = d.clientWidth, vh = d.clientHeight;
  const W = (largeurBase + 2 * MARGE) * Z, H = hauteur1 * Z;
  ox = W <= vw ? (W - vw) / 2 : Math.min(Math.max(ox, 0), W - vw);
  oy = H <= vh ? 0 : Math.min(Math.max(oy, 0), H - vh);
}
function majVue() {
  const pl = plan();
  if (pl) pl.style.transform = `translate(${-ox}px, ${-oy}px) scale(${Z / z})`;
  const v = $('visionneuse');
  v.dataset.zoom = String(Math.round(Z * 100));
  v.dataset.x = String(Math.round(ox));
  v.dataset.y = String(Math.round(oy));
}
// Fin d'un geste de zoom : mise en page au nouveau zoom (le plan n'est plus mis à l'échelle), puis rendu net.
function engager() {
  if (Math.abs(z - Z) > 1e-6) { z = Z; disposer(); }
  majVue();
  texteInfo();
  planifierAffinage();
}
function planifierAffinage(ms = 250) {
  clearTimeout(minuterieNet);
  minuterieNet = setTimeout(affiner, ms);
}

// Zoom autour d'un point de l'écran (cx, cy) : ce point reste sous les doigts. Sans point : centre de l'écran.
export function zoomer(nouveau, cx, cy, fin = true) {
  const r = defile().getBoundingClientRect();
  if (cx == null) { cx = r.left + r.width / 2; cy = r.top + r.height / 2; }
  const px = cx - r.left, py = cy - r.top;
  const ux = (px + ox) / Z, uy = (py + oy) / Z;
  Z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, nouveau));
  ox = ux * Z - px; oy = uy * Z - py;
  borner();
  majVue();
  if (fin) engager();
}

// Rend une page entière en image (canvas → PNG → <img>) ; le canvas est libéré aussitôt.
async function rendre(pg, largeurPx, j) {
  let w = Math.round(largeurPx);
  const h0 = (w * pg.h) / pg.l;
  if (w * h0 > PIXELS_MAX) w = Math.floor(Math.sqrt((PIXELS_MAX * pg.l) / pg.h));
  if (Math.abs(w - pg.rendu) < 8) return;
  const p = await doc.getPage(pg.num);
  const vp = p.getViewport({ scale: w / pg.l });
  const c = document.createElement('canvas');
  c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  await p.render({ canvasContext: x, viewport: vp }).promise;
  if (j !== jeton) { c.width = c.height = 0; return; }
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
  c.width = c.height = 0;
  if (j !== jeton || !blob) return;
  const ancien = pg.img.src;
  pg.img.src = URL.createObjectURL(blob);
  pg.rendu = w;
  if (ancien && ancien.startsWith('blob:')) URL.revokeObjectURL(ancien);
}

// Tuile : partie visible d'une page, rendue en pleine définition (zoom fort), gardée en coordonnées à 100 %.
function placerTuile(pg) {
  const t = pg.tuile;
  t.el.style.left = `${t.x * z}px`; t.el.style.top = `${t.y * z}px`;
  t.el.style.width = `${t.l * z}px`; t.el.style.height = `${t.h * z}px`;
}
function retirerTuile(pg) {
  if (!pg.tuile) return;
  pg.tuile.el.width = pg.tuile.el.height = 0;
  pg.tuile.el.remove();
  pg.tuile = null;
}
async function rendreTuile(pg, j, a) {
  const d = defile().getBoundingClientRect();
  const b = pg.boite.getBoundingClientRect();
  const k = b.width / largeurBase; // px écran par px « à 100 % » (= z après un geste)
  const marge = 0.15;
  // partie visible (élargie), en px à 100 % dans la page
  const x0 = Math.max(0, (d.left - b.left) / k - (d.width * marge) / k);
  const y0 = Math.max(0, (d.top - b.top) / k - (d.height * marge) / k);
  const x1 = Math.min(largeurBase, (d.right - b.left) / k + (d.width * marge) / k);
  const y1 = Math.min((largeurBase * pg.h) / pg.l, (d.bottom - b.top) / k + (d.height * marge) / k);
  if (x1 <= x0 || y1 <= y0) return;
  let e = k * densite(); // px de la tuile par px à 100 %
  if ((x1 - x0) * (y1 - y0) * e * e > PIXELS_MAX) e = Math.sqrt(PIXELS_MAX / ((x1 - x0) * (y1 - y0)));
  const p = await doc.getPage(pg.num);
  if (j !== jeton || a !== affinage) return;
  const echelle = (largeurBase * e) / pg.l; // px de la tuile par point PDF
  const vp = p.getViewport({ scale: echelle, offsetX: -x0 * e, offsetY: -y0 * e });
  const c = document.createElement('canvas');
  c.className = 'vis-tuile';
  c.width = Math.max(1, Math.round((x1 - x0) * e)); c.height = Math.max(1, Math.round((y1 - y0) * e));
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  await p.render({ canvasContext: ctx, viewport: vp }).promise;
  if (j !== jeton || a !== affinage) { c.width = c.height = 0; return; }
  retirerTuile(pg);
  pg.tuile = { el: c, x: x0, y: y0, l: x1 - x0, h: y1 - y0 };
  placerTuile(pg);
  pg.boite.insertBefore(c, pg.texte);
}

// Après un geste : pages visibles redessinées nettes (page entière si elle tient, sinon la partie visible).
async function affiner() {
  const j = jeton;
  const a = ++affinage;
  const d = defile().getBoundingClientRect();
  for (const pg of pages) {
    const r = pg.boite.getBoundingClientRect();
    const visible = !(r.bottom < d.top || r.top > d.bottom || r.right < d.left || r.left > d.right);
    if (!visible) { retirerTuile(pg); continue; }
    const voulu = largeurBase * z * densite();
    const plein = voulu * ((voulu * pg.h) / pg.l) <= PIXELS_MAX;
    try {
      if (plein || voulu <= pg.rendu + 8) {
        retirerTuile(pg);
        await rendre(pg, voulu, j);
      } else {
        await rendreTuile(pg, j, a);
      }
    } catch (_) { return; } // v1.17 : visionneuse fermée pendant le dessin (rendu annulé) : rien à faire
    if (j !== jeton || a !== affinage) return;
  }
  if (j === jeton && a === affinage) defile().dataset.net = String(Math.round(z * 100));
}

export async function fermerVisionneuse() {
  finSelection();
  arreterElan();
  if (!ouverte && !doc) return;
  jeton++;
  ouverte = false;
  clearTimeout(minuterieNet);
  $('visionneuse').hidden = true;
  document.body.classList.remove('visionneuse-ouverte');
  for (const pg of pages) { if (pg.img.src.startsWith('blob:')) URL.revokeObjectURL(pg.img.src); retirerTuile(pg); }
  pages = [];
  defile().replaceChildren();
  delete defile().dataset.pret;
  delete defile().dataset.net;
  const d = doc;
  doc = null;
  if (d) { try { await d.destroy(); } catch (_) { /* déjà fermé */ } }
}

// F54 : texte de la page, en morceaux transparents placés et étirés comme dans le PDF (en points, échelle 1).
let mesure = null;
async function calqueTexte(p, vp, div) {
  const tc = await p.getTextContent();
  if (!mesure) mesure = document.createElement('canvas').getContext('2d');
  const frag = document.createDocumentFragment();
  for (const it of tc.items) {
    if (!it.str || !it.str.trim()) { if (it.hasEOL && frag.lastChild) frag.lastChild.textContent += '\n'; continue; }
    const [a, b, c, d, e, f] = it.transform;
    const m = vp.transform; // [sx, 0, 0, -sy, tx, ty] pour une page non tournée
    const tx = [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d, m[0] * e + m[2] * f + m[4], m[1] * e + m[3] * f + m[5]];
    const haut = Math.hypot(tx[2], tx[3]);
    if (!haut) continue;
    const angle = Math.atan2(tx[1], tx[0]);
    const famille = (tc.styles[it.fontName] && tc.styles[it.fontName].fontFamily) || 'sans-serif';
    const sp = document.createElement('span');
    sp.textContent = it.str + (it.hasEOL ? '\n' : '');
    sp.style.left = `${tx[4]}px`;
    sp.style.top = `${tx[5] - haut}px`;
    sp.style.fontSize = `${haut}px`;
    sp.style.fontFamily = famille;
    mesure.font = `${haut}px ${famille}`;
    const larg = mesure.measureText(it.str).width;
    const voulu = (it.width || 0) * vp.scale;
    let tr = '';
    if (angle) tr += `rotate(${angle}rad) `;
    if (larg > 0 && voulu > 0) tr += `scaleX(${voulu / larg})`;
    if (tr) sp.style.transform = tr;
    frag.appendChild(sp);
  }
  div.replaceChildren(frag);
}

// ---------- F62 : sélection de texte par appui long ----------
const APPUI_LONG_MS = 500;
const BOUGE_PX = 10;
let appuiSel = null; // { id, x, y, minuterie } : appui long en cours (sélection)
let selection = null; // { noeud, decalage (ancre), pointeur (doigt encore posé) }

// Point du texte sous (x, y) : le calque est rendu touchable le temps de la mesure.
function caretA(x, y) {
  const calques = [...defile().querySelectorAll('.vis-texte')];
  calques.forEach((c) => { c.style.pointerEvents = 'auto'; });
  let r = null;
  try {
    if (document.caretRangeFromPoint) r = document.caretRangeFromPoint(x, y);
    else if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(x, y); if (p) { r = document.createRange(); r.setStart(p.offsetNode, p.offset); } }
  } finally { calques.forEach((c) => { c.style.pointerEvents = ''; }); }
  if (!r || !r.startContainer || r.startContainer.nodeType !== 3 || !r.startContainer.parentElement.closest('.vis-texte')) return null;
  return { noeud: r.startContainer, decalage: r.startOffset };
}

function motA(x, y) {
  const c = caretA(x, y);
  if (!c) return null;
  const t = c.noeud.data;
  let a = Math.min(c.decalage, t.length), b = a;
  const lettre = (ch) => ch && !/\s/.test(ch);
  if (!lettre(t[a]) && lettre(t[a - 1])) a--;
  if (!lettre(t[a])) return null;
  while (a > 0 && lettre(t[a - 1])) a--;
  b = Math.max(b, a);
  while (b < t.length && lettre(t[b])) b++;
  return { noeud: c.noeud, a, b };
}

function debutSelection(x, y, pointeur) {
  const m = motA(x, y);
  if (!m) return false;
  const s = window.getSelection();
  s.removeAllRanges();
  s.setBaseAndExtent(m.noeud, m.a, m.noeud, m.b);
  selection = { noeud: m.noeud, a: m.a, b: m.b, pointeur, texte: s.toString() };
  $('vis-selection').hidden = false;
  $('visionneuse').classList.add('selection-texte');
  if (navigator.vibrate) { try { navigator.vibrate(15); } catch (_) { /* rien */ } }
  return true;
}

function etendreSelection(x, y) {
  const c = caretA(x, y);
  if (!c || !selection) return;
  const s = window.getSelection();
  // ancre : début ou fin du premier mot selon le sens
  const avant = c.noeud === selection.noeud ? c.decalage < selection.a
    : !!(selection.noeud.compareDocumentPosition(c.noeud) & Node.DOCUMENT_POSITION_PRECEDING);
  if (avant) s.setBaseAndExtent(selection.noeud, selection.b, c.noeud, c.decalage);
  else s.setBaseAndExtent(selection.noeud, selection.a, c.noeud, c.decalage);
  selection.texte = s.toString();
}

export function finSelection() {
  if (appuiSel) clearTimeout(appuiSel.minuterie);
  appuiSel = null;
  if (selection || !$('vis-selection').hidden) {
    selection = null;
    const s = window.getSelection();
    if (s && s.rangeCount && defile().contains(s.anchorNode)) s.removeAllRanges();
  }
  $('vis-selection').hidden = true;
  $('visionneuse').classList.remove('selection-texte');
}

// Texte choisi : sélection affichée, ou à défaut le dernier texte choisi (un toucher sur « Copier » peut l'effacer).
export const texteSelectionne = () => { const s = window.getSelection(); const t = s && defile().contains(s.anchorNode) ? s.toString() : ''; return t || (selection && selection.texte) || ''; };

async function copierSelection() {
  const t = texteSelectionne();
  if (t) {
    let ok = false;
    if (navigator.clipboard && navigator.clipboard.writeText) { try { await navigator.clipboard.writeText(t); ok = true; } catch (_) { ok = false; } }
    if (!ok) { try { ok = document.execCommand('copy'); } catch (_) { ok = false; } }
    $('visionneuse-info').textContent = ok ? 'Texte copié' : 'Copie impossible';
    setTimeout(() => { if (ouverte) texteInfo(); }, 2000);
  }
  finSelection();
}

// ---------- v1.16 (F62 bis) : gestes gérés par l'appli ----------
const doigts = new Map(); // pointerId → { x, y } (doigts posés sur la zone des pages)
let geste = null; // { type: 'un', id, x, y, x0, y0, t, vx, vy, bouge } | { type: 'deux', d0, Z0, ux, uy }
let elan = 0; // animation de l'élan après un glissé
let anim = 0; // animation du double-tap
let dernierTap = null; // { t, x, y }
let minuterieEngager = 0;

function arreterElan() {
  if (elan) cancelAnimationFrame(elan);
  if (anim) { cancelAnimationFrame(anim); anim = 0; engager(); }
  elan = 0;
}
function annulerAppuiSel() {
  if (appuiSel) clearTimeout(appuiSel.minuterie);
  appuiSel = null;
}
const pointPlan = (cx, cy) => {
  const r = defile().getBoundingClientRect();
  const px = cx - r.left, py = cy - r.top;
  return { px, py, ux: (px + ox) / Z, uy: (py + oy) / Z };
};

function debutUnDoigt(id, x, y) {
  geste = { type: 'un', id, x, y, x0: x, y0: y, t: performance.now(), vx: 0, vy: 0, bouge: false };
}
function debutDeuxDoigts() {
  const [a, b] = [...doigts.values()];
  const m = pointPlan((a.x + b.x) / 2, (a.y + b.y) / 2);
  geste = { type: 'deux', d0: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), Z0: Z, ux: m.ux, uy: m.uy };
}

function surDown(e) {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  arreterElan();
  try { defile().setPointerCapture(e.pointerId); } catch (_) { /* déjà relâché */ }
  doigts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (doigts.size >= 2) { // deux doigts : pincement (la sélection et l'appui long sont abandonnés)
    annulerAppuiSel();
    finSelection();
    dernierTap = null;
    debutDeuxDoigts();
    return;
  }
  if (selection) finSelection(); // un toucher ailleurs retire la sélection
  debutUnDoigt(e.pointerId, e.clientX, e.clientY);
  const a = { id: e.pointerId, x: e.clientX, y: e.clientY, minuterie: 0 };
  a.minuterie = setTimeout(() => {
    if (appuiSel !== a) return;
    appuiSel = null;
    if (doigts.size === 1 && geste && geste.type === 'un' && !geste.bouge && debutSelection(a.x, a.y, a.id)) geste = null;
  }, APPUI_LONG_MS);
  appuiSel = a;
}

function surMove(e) {
  const p = doigts.get(e.pointerId);
  if (!p) return;
  p.x = e.clientX; p.y = e.clientY;
  if (selection && selection.pointeur === e.pointerId) { etendreSelection(e.clientX, e.clientY); return; }
  if (!geste) return;
  if (geste.type === 'deux') {
    if (doigts.size < 2) return;
    const [a, b] = [...doigts.values()];
    const r = defile().getBoundingClientRect();
    const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
    Z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, (geste.Z0 * Math.hypot(a.x - b.x, a.y - b.y)) / geste.d0));
    ox = geste.ux * Z - mx; oy = geste.uy * Z - my; // le point pris entre les doigts reste entre les doigts
    borner();
    majVue();
    return;
  }
  if (e.pointerId !== geste.id) return;
  if (!geste.bouge) {
    if (Math.hypot(e.clientX - geste.x0, e.clientY - geste.y0) <= BOUGE_PX) return;
    geste.bouge = true;
    annulerAppuiSel();
    dernierTap = null;
  }
  const t = performance.now(), dt = Math.max(1, t - geste.t);
  const dx = e.clientX - geste.x, dy = e.clientY - geste.y;
  geste.vx = 0.6 * (-dx / dt) + 0.4 * geste.vx;
  geste.vy = 0.6 * (-dy / dt) + 0.4 * geste.vy;
  geste.x = e.clientX; geste.y = e.clientY; geste.t = t;
  ox -= dx; oy -= dy;
  borner();
  majVue();
}

function surUp(e) {
  if (!doigts.has(e.pointerId)) return;
  doigts.delete(e.pointerId);
  if (appuiSel && appuiSel.id === e.pointerId) annulerAppuiSel();
  if (selection && selection.pointeur === e.pointerId) selection.pointeur = null;
  if (!geste) return;
  if (geste.type === 'deux') {
    if (doigts.size === 1) { // un doigt reste : il continue à déplacer la page
      const [[id, p]] = [...doigts];
      engager();
      debutUnDoigt(id, p.x, p.y);
      geste.bouge = true;
      geste.apresPince = true;
    } else if (!doigts.size) { geste = null; engager(); }
    return;
  }
  if (e.pointerId !== geste.id) return;
  const g = geste;
  geste = null;
  if (e.type === 'pointercancel') { planifierAffinage(); return; }
  if (g.bouge) {
    if (!g.apresPince && performance.now() - g.t < 80) lancerElan(g.vx, g.vy);
    else planifierAffinage();
    return;
  }
  // Toucher simple : un 2e toucher rapide au même endroit = double-tap.
  const t = performance.now();
  if (dernierTap && t - dernierTap.t < DOUBLE_TAP_MS && Math.hypot(e.clientX - dernierTap.x, e.clientY - dernierTap.y) < DOUBLE_TAP_PX) {
    dernierTap = null;
    basculerZoom(e.clientX, e.clientY);
  } else dernierTap = { t, x: e.clientX, y: e.clientY };
}

// Élan après un glissé rapide : la page continue puis ralentit (arrêt net au bord).
function lancerElan(vx, vy) {
  const n = Math.hypot(vx, vy);
  if (n < 0.05) { planifierAffinage(); return; }
  if (n > 4) { vx *= 4 / n; vy *= 4 / n; }
  let avant = performance.now();
  const pas = (t) => {
    const dt = Math.min(50, Math.max(1, t - avant));
    avant = t;
    const f = Math.pow(0.996, dt);
    vx *= f; vy *= f;
    const ax = ox, ay = oy;
    ox += vx * dt; oy += vy * dt;
    borner();
    majVue();
    if (ox === ax) vx = 0;
    if (oy === ay) vy = 0;
    if (Math.hypot(vx, vy) < 0.02) { elan = 0; planifierAffinage(); return; }
    elan = requestAnimationFrame(pas);
  };
  elan = requestAnimationFrame(pas);
}

// Double-tap : 100 % ↔ 250 %, le point touché reste sous le doigt (animation courte).
function basculerZoom(cx, cy) {
  const cible = Z < (1 + ZOOM_DOUBLE) / 2 ? ZOOM_DOUBLE : 1;
  const { px, py, ux, uy } = pointPlan(cx, cy);
  const Z0 = Z, t0 = performance.now();
  const pas = (t) => {
    const k = Math.min(1, (t - t0) / 220);
    Z = Z0 + (cible - Z0) * (1 - Math.pow(1 - k, 3));
    ox = ux * Z - px; oy = uy * Z - py;
    borner();
    majVue();
    if (k < 1) anim = requestAnimationFrame(pas);
    else { anim = 0; engager(); }
  };
  anim = requestAnimationFrame(pas);
}

function installerGestes() {
  const d = defile();
  d.addEventListener('pointerdown', surDown);
  d.addEventListener('pointermove', surMove);
  d.addEventListener('pointerup', surUp);
  d.addEventListener('pointercancel', surUp);
  d.addEventListener('lostpointercapture', (e) => { if (doigts.has(e.pointerId)) surUp(e); });
  // Rien de natif sur les pages : ni défilement, ni zoom, ni loupe / menu de sélection du système.
  const bloquer = (e) => { if (e.cancelable) e.preventDefault(); };
  d.addEventListener('touchstart', bloquer, { passive: false });
  d.addEventListener('touchmove', bloquer, { passive: false });
  d.addEventListener('contextmenu', (e) => e.preventDefault());
  d.addEventListener('dblclick', (e) => e.preventDefault());
  // Safari : son propre pincement (zoom de toute la page) est bloqué ; le zoom vient des doigts ci-dessus.
  const v = $('visionneuse');
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) v.addEventListener(type, (e) => e.preventDefault());
  // PC : molette = défilement ; Ctrl + molette (ou pincement du pavé tactile) = zoom.
  d.addEventListener('wheel', (e) => {
    e.preventDefault();
    arreterElan();
    if (e.ctrlKey) {
      zoomer(Z * Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY, false);
      clearTimeout(minuterieEngager);
      minuterieEngager = setTimeout(engager, 200);
    } else {
      const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? d.clientHeight : 1;
      ox += (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * k;
      oy += (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * k;
      borner();
      majVue();
      planifierAffinage();
    }
  }, { passive: false });
}

export function installerVisionneuse({ apresFermeture } = {}) {
  installerGestes();
  $('vis-copier').addEventListener('click', copierSelection);
  $('vis-deselect').addEventListener('click', finSelection);
  $('vis-fermer').addEventListener('click', async () => { await fermerVisionneuse(); if (apresFermeture) apresFermeture(); });
  $('vis-partager').addEventListener('click', () => { if (actions.partager) actions.partager(); });
  $('vis-actualiser').addEventListener('click', () => { if (actions.actualiser) actions.actualiser(); });
  document.addEventListener('keydown', (e) => {
    if (!ouverte) return;
    if (e.key === 'Escape') { e.preventDefault(); if (selection) finSelection(); else $('vis-fermer').click(); }
  });
  // Rotation de l'appareil : pages remises à la largeur de l'écran, même endroit au centre.
  window.addEventListener('resize', () => {
    if (!ouverte || !pages.length) return;
    const d = defile();
    const fx = (ox + d.clientWidth / 2) / ((largeurBase + 2 * MARGE) * Z);
    const fy = (oy + d.clientHeight / 2) / (hauteur1 * Z);
    largeurBase = Math.max(200, d.clientWidth - 2 * MARGE);
    mettreEnPage();
    ox = fx * (largeurBase + 2 * MARGE) * Z - d.clientWidth / 2;
    oy = fy * hauteur1 * Z - d.clientHeight / 2;
    borner();
    majVue();
    planifierAffinage(350);
  });
}
