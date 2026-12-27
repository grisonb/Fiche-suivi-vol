// v1.17 (F74) : zoom de la FICHE géré par l'appli (plus par le navigateur), iPad (Safari, écran d'accueil) et
// téléphone (Chrome, appli installée).
// Pourquoi pas le zoom du navigateur : la balise viewport a « user-scalable=no » depuis la v1.0 (Chrome Android le
// respecte : jamais de pincement) et Safari ne zoomait la fiche qu'en ignorant cette balise ; ce zoom de TOUTE la page
// (barres, fenêtres, barre des notes collée au clavier) est contré par la logique du clavier des notes
// (notesUI.surVue : remise en place de la page et défilement de la fiche à chaque mouvement de la partie visible).
// Ici : la zone de la fiche ne laisse aucun geste au navigateur (touch-action: none) ;
//   - deux doigts : zoom centré entre les doigts, de 100 % (fiche entière en largeur) à 400 % ; pendant le geste la
//     page est seulement transformée (fluide) ; à la fin elle est remise à la nouvelle largeur (le SVG de la fiche est
//     redessiné net) et le fond du modèle, au-delà de la finesse de son image, est redessiné net depuis modele.pdf
//     pour la partie visible ;
//   - un doigt : défilement de la fiche (et déplacement quand elle est zoomée), avec élan ;
//   - pas de double-tap (la saisie n'est pas gênée) ; changer d'étape revient à 100 %.
// Les touchers courts (case à taper, note), l'appui long des notes, le déplacement d'une note et son défilement
// automatique (F65) restent ceux de l'appli : un glissé n'ouvre jamais une case.
import { ETENDUE } from './fiche.js';
const $ = (id) => document.getElementById(id);
const etendue = () => ETENDUE.e;
export const ZOOM_MAX = 4;
const BOUGE_PX = 10;
const PIXELS_MAX = 12e6;

let Z = 1; // zoom de la fiche
let base = 0; // largeur de la fiche à 100 % (px CSS), réglée par l'appli (ajusterPage)
let ctx = { occupe: () => false, annulerAppui: () => {}, apresRedimension: () => {}, rendreFond: null };
const doigts = new Map(); // pointerId → { x, y }
let geste = null; // { type: 'un', id, x, y, x0, y0, t, vx, vy, bouge } | { type: 'deux', ... }
let elan = 0;
let absorbe = 0; // le « click » de CE geste (glissé, pincement) est absorbé jusqu'à cette heure ; un nouveau toucher l'annule
let pinceDepuis = 0; // dernier pincement (le balayage d'étape l'ignore)
let minuterieNet = 0;
let minuterieInfo = 0;
let tuile = null; // { url, x0, y0, x1, y1 } : fond net de la partie visible
let jetonTuile = 0;

const scene = () => $('scene');
const page = () => $('page');
export const zoom = () => Z;
export const pinceRecente = () => Date.now() - pinceDepuis < 600;

// Largeur à 100 % (appelée par l'appli quand l'écran change) : la fiche garde son zoom.
export function definirBase(l) {
  if (l === base) return;
  base = l;
  appliquerLargeur();
}
function appliquerLargeur() {
  const p = page();
  const l = `${Math.round(base * Z)}px`;
  p.style.maxWidth = Z > 1 ? 'none' : '';
  if (p.style.width !== l) { p.style.width = l; ctx.apresRedimension(); }
  document.body.classList.toggle('fiche-zoomee', Z > 1.001);
  p.dataset.zoom = String(Math.round(Z * 100));
  if (Z <= 1.001) etatNormal();
  planifierNet(); // v1.48 (P1) : fond net aussi à 100 %
}

// v1.18 (F77) : garde-fou : dès que le zoom est à 100 % ou moins (quelle qu'en soit la cause), la fiche revient à son
// état normal : à sa place (ni transformation, ni décalage horizontal), sans badge, un doigt = défilement habituel.
function etatNormal() {
  Z = 1;
  const p = page();
  if (!geste || geste.type !== 'deux') p.style.transform = '';
  p.style.maxWidth = '';
  scene().scrollLeft = 0;
  document.body.classList.remove('fiche-zoomee');
  afficherInfo(false);
}

// v1.18 (F77) : geste abandonné (doigt « fantôme », appli en arrière-plan, collage…) : un pincement en cours est
// terminé proprement, la liste des doigts est vidée.
function oublierDoigts() {
  if (geste && geste.type === 'deux') {
    const g = geste;
    geste = null;
    page().style.transform = '';
    appliquerLargeur();
    if (Z > 1.001) recaler(g.ux, g.uy, g.mx, g.my);
  }
  geste = null;
  doigts.clear();
  if (Z <= 1.001) etatNormal();
}

// Retour à 100 % (changement d'étape, Récapitulatif).
export function remettre() {
  arreterElan();
  geste = null;
  doigts.clear();
  page().style.transform = '';
  if (Z !== 1) { Z = 1; appliquerLargeur(); }
  scene().scrollLeft = 0;
  afficherInfo(false);
}

// Zoom autour d'un point de l'écran (tests, Ctrl + molette) : ce point reste en place.
export function zoomer(nouveau, cx, cy) {
  const sc = scene().getBoundingClientRect();
  if (cx == null) { cx = sc.left + sc.width / 2; cy = sc.top + sc.height / 2; }
  const r0 = page().getBoundingClientRect();
  const k0 = r0.width / 827;
  const ux = (cx - r0.left) / k0, uy = (cy - r0.top) / k0;
  Z = Math.min(ZOOM_MAX, Math.max(1, nouveau));
  appliquerLargeur();
  recaler(ux, uy, cx, cy);
  afficherInfo(true);
}
// Le point (ux, uy) de la fiche (unités 827) revient sous (cx, cy).
function recaler(ux, uy, cx, cy) {
  const r1 = page().getBoundingClientRect();
  const k1 = r1.width / 827;
  const s = scene();
  s.scrollLeft += r1.left + ux * k1 - cx;
  s.scrollTop += r1.top + uy * k1 - cy;
}

function afficherInfo(montrer) {
  let b = $('zoom-fiche-info');
  if (!b) { b = document.createElement('div'); b.id = 'zoom-fiche-info'; b.className = 'zoom-fiche-info'; b.setAttribute('aria-hidden', 'true'); document.body.appendChild(b); }
  clearTimeout(minuterieInfo);
  if (!montrer) { b.hidden = true; return; }
  const sc = scene().getBoundingClientRect();
  b.style.top = `${Math.round(sc.top + 8)}px`;
  b.textContent = `${Math.round(Z * 100)} %`;
  b.hidden = false;
  minuterieInfo = setTimeout(() => { b.hidden = true; }, 1500);
}

function arreterElan() { if (elan) cancelAnimationFrame(elan); elan = 0; }

// ---------- Gestes ----------
function surDown(e) {
  if (!doigts.size) absorbe = 0; // nouveau geste : son toucher court ouvrira bien la case
  if (e.pointerType === 'mouse') return; // souris : défilement et clics habituels
  if (e.target.closest && e.target.closest('.poignee-note')) return; // déplacement d'une note : géré par les notes
  arreterElan();
  // F77 : un doigt « principal » ouvre un NOUVEAU toucher : aucun autre doigt n'est posé. Un doigt resté dans la liste
  // est un fantôme (sa fin n'est jamais arrivée : note redessinée par un collage, menu Copier / Coller d'iOS…).
  if (e.isPrimary && doigts.size) oublierDoigts();
  doigts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (doigts.size === 2) {
    if (ctx.occupe()) return; // une note est en train de bouger : pas de zoom
    ctx.annulerAppui();
    const [a, b] = [...doigts.values()];
    const r0 = page().getBoundingClientRect();
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    geste = { type: 'deux', d0: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), Z0: Z, r0, k0: r0.width / 827, ux: (mx - r0.left) / (r0.width / 827), uy: (my - r0.top) / (r0.width / 827), mx, my, s: 1 };
    pinceDepuis = Date.now();
    absorbe = Date.now() + 400;
    return;
  }
  if (doigts.size === 1) geste = { type: 'un', id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), vx: 0, vy: 0, bouge: false };
}

function surMove(e) {
  const p = doigts.get(e.pointerId);
  if (!p) return;
  p.x = e.clientX; p.y = e.clientY;
  if (!geste) return;
  if (geste.type === 'deux') {
    if (doigts.size < 2) return;
    const [a, b] = [...doigts.values()];
    const Zn = Math.min(ZOOM_MAX, Math.max(1, (geste.Z0 * Math.hypot(a.x - b.x, a.y - b.y)) / geste.d0));
    const s = Zn / geste.Z0;
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    // le point pris entre les doigts reste entre les doigts (la page n'est que transformée pendant le geste)
    const tx = mx - geste.r0.left - geste.ux * geste.k0 * s;
    const ty = my - geste.r0.top - geste.uy * geste.k0 * s;
    page().style.transformOrigin = '0 0';
    page().style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
    geste.s = s; geste.mx = mx; geste.my = my;
    Z = Zn;
    if (Zn > 1.001 || geste.Z0 > 1.001) afficherInfo(true); // F77 : jamais de badge « 100 % » sans zoom
    pinceDepuis = Date.now();
    return;
  }
  if (e.pointerId !== geste.id) return;
  if (ctx.occupe() || selectionEnCours()) { geste = null; return; } // note déplacée / appui long / sélection de texte
  if (!geste.bouge) {
    if (Math.hypot(e.clientX - geste.x0, e.clientY - geste.y0) <= BOUGE_PX) return;
    geste.bouge = true;
  }
  const t = performance.now(), dt = Math.max(1, t - geste.t);
  const dx = e.clientX - geste.x, dy = e.clientY - geste.y;
  geste.vx = 0.6 * (-dx / dt) + 0.4 * geste.vx;
  geste.vy = 0.6 * (-dy / dt) + 0.4 * geste.vy;
  geste.x = e.clientX; geste.y = e.clientY; geste.t = t;
  const s = scene();
  s.scrollLeft -= dx; s.scrollTop -= dy;
  absorbe = Date.now() + 400;
}

function surUp(e) {
  if (!doigts.has(e.pointerId)) return;
  doigts.delete(e.pointerId);
  if (!geste) return;
  if (geste.type === 'deux') {
    if (doigts.size >= 2) return;
    const g = geste;
    // fin du pincement : largeur au nouveau zoom, transformation retirée, même point sous les doigts
    geste = null;
    page().style.transform = '';
    appliquerLargeur();
    if (Z > 1.001) recaler(g.ux, g.uy, g.mx, g.my); // à 100 % : état normal (garde-fou), pas de recalage
    absorbe = Date.now() + 400;
    if (doigts.size === 1) { // un doigt reste : il continue à déplacer la fiche
      const [[id, p]] = [...doigts];
      geste = { type: 'un', id, x: p.x, y: p.y, x0: p.x, y0: p.y, t: performance.now(), vx: 0, vy: 0, bouge: true, apresPince: true };
    } else geste = null;
    return;
  }
  if (e.pointerId !== geste.id) return;
  const g = geste;
  geste = null;
  if (g.bouge && e.type !== 'pointercancel' && !g.apresPince && performance.now() - g.t < 80) lancerElan(g.vx, g.vy);
  else planifierNet();
}

// Une sélection de texte est en cours dans la note (poignées de sélection du système) : le doigt ne défile pas.
function selectionEnCours() {
  const s = window.getSelection();
  return !!(s && !s.isCollapsed && s.anchorNode && s.anchorNode.parentElement && s.anchorNode.parentElement.closest('.editeur-note'));
}

function lancerElan(vx, vy) {
  const n = Math.hypot(vx, vy);
  if (n < 0.05) { planifierNet(); return; }
  if (n > 4) { vx *= 4 / n; vy *= 4 / n; }
  let avant = performance.now();
  const s = scene();
  const pas = (t) => {
    const dt = Math.min(50, Math.max(1, t - avant));
    avant = t;
    const f = Math.pow(0.996, dt);
    vx *= f; vy *= f;
    const ax = s.scrollLeft, ay = s.scrollTop;
    s.scrollLeft += vx * dt; s.scrollTop += vy * dt;
    if (s.scrollLeft === ax) vx = 0;
    if (s.scrollTop === ay) vy = 0;
    if (Math.hypot(vx, vy) < 0.02) { elan = 0; planifierNet(); return; }
    elan = requestAnimationFrame(pas);
  };
  elan = requestAnimationFrame(pas);
}

// ---------- Fond net (modèle redessiné depuis modele.pdf aux pixels réels de l'écran) ----------
// v1.48 (P1) : à TOUS les zooms, 100 % compris (avant : l'image img/fond-fiche.png, 2481 px, réduite par le navigateur,
// donc un peu floue). À 100 % : le modèle entier, dessiné une fois et gardé d'une étape à l'autre ; zoomé : la partie
// visible. 1 pixel du dessin = 1 pixel de l'écran, posé juste sur la grille de l'écran. L'image reste dessous en secours.
function planifierNet(ms = 300) {
  clearTimeout(minuterieNet);
  minuterieNet = setTimeout(rendreNet, ms);
}
function retirerTuile() {
  jetonTuile++;
  document.querySelectorAll('.fond-net').forEach((x) => x.remove());
  if (tuile) URL.revokeObjectURL(tuile.url);
  tuile = null;
  const f = $('fiche');
  if (f) { delete f.dataset.net; f.classList.remove('net-entier'); }
}
const NS = 'http://www.w3.org/2000/svg';
// dy : morceau du modèle recopié plus haut ou plus bas (F33) ; la tuile est posée juste sur la grille des pixels de
// l'écran (décalage de moins d'un demi-pixel).
function poserTuile(t, dy = 0) {
  const calage = (p) => (Math.round(p * t.dpr) / t.dpr - p) / t.k;
  const cx = calage(t.gauche + t.x0 * t.k), cy = calage(t.haut + (t.y0 + dy) * t.k);
  const im = document.createElementNS(NS, 'image');
  im.setAttribute('class', 'fond-net');
  im.setAttribute('href', t.url);
  im.setAttribute('x', t.x0 + cx); im.setAttribute('y', t.y0 + cy);
  im.setAttribute('width', t.x1 - t.x0); im.setAttribute('height', t.y1 - t.y0);
  im.setAttribute('preserveAspectRatio', 'none');
  return im;
}
// F84 : thème changé : la partie nette est redessinée dans les nouvelles couleurs.
export function rafraichirNet() { retirerTuile(); planifierNet(50); }
// Après chaque nouveau dessin de la fiche : la tuile est remise dans les morceaux du modèle recopiés (F33, F76).
export function apresDessin() {
  if (!tuile) { planifierNet(); return; }
  document.querySelectorAll('#calque-formes svg.decalage').forEach((v) => { if (!v.querySelector('.fond-net')) v.appendChild(poserTuile(tuile, v.y.baseVal.value - v.viewBox.baseVal.y)); });
}
async function rendreNet() {
  if (!ctx.rendreFond || geste || elan) return;
  const f = $('fiche');
  const r = f.getBoundingClientRect();
  if (!r.width) return; // fiche cachée (Récapitulatif, aucune fiche)
  const g = etendue(); // le modèle commence g unités après le bord gauche de la page (v1.22, F96 : page élargie)
  const k = r.width / (827 + 2 * g); // px CSS par unité
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const e = k * dpr; // px de la tuile par unité = px réels de l'écran
  let x0 = 0, y0 = 0, x1 = 827, y1 = 630;
  if (Z > 1.001) {
    const sc = scene().getBoundingClientRect();
    const marge = 0.15;
    x0 = Math.max(0, (sc.left - r.left) / k - g - (sc.width * marge) / k);
    y0 = Math.max(0, (sc.top - r.top) / k - (sc.height * marge) / k);
    x1 = Math.min(827, (sc.right - r.left) / k - g + (sc.width * marge) / k);
    y1 = Math.min(630, (sc.bottom - r.top) / k + (sc.height * marge) / k);
  }
  if (x1 <= x0 || y1 <= y0) return;
  let ee = e;
  if ((x1 - x0) * (y1 - y0) * ee * ee > PIXELS_MAX) ee = Math.sqrt(PIXELS_MAX / ((x1 - x0) * (y1 - y0)));
  // nombre entier de pixels, sans déformer
  x0 = Math.floor(x0 * ee) / ee; y0 = Math.floor(y0 * ee) / ee;
  x1 = x0 + Math.round((x1 - x0) * ee) / ee; y1 = y0 + Math.round((y1 - y0) * ee) / ee;
  const cle = [x0, y0, x1, y1, ee].map((v) => v.toFixed(3)).join(' ');
  if (tuile && tuile.cle === cle) return; // déjà dessiné
  const j = ++jetonTuile;
  let url = null;
  try { url = await ctx.rendreFond(x0, y0, x1, y1, ee); } catch (_) { url = null; }
  if (!url) return;
  const image = new Image(); // décodée avant d'être posée, et gardée : jamais d'éclair blanc en changeant d'étape
  image.src = url;
  try { await image.decode(); } catch (_) { /* posée quand même */ }
  if (j !== jetonTuile) { URL.revokeObjectURL(url); return; }
  document.querySelectorAll('.fond-net').forEach((x) => x.remove());
  if (tuile) URL.revokeObjectURL(tuile.url);
  tuile = { url, image, cle, x0, y0, x1, y1, k, dpr, gauche: r.left + g * k, haut: r.top };
  const t = poserTuile(tuile);
  const coins = f.querySelector(':scope > image').getAttribute('clip-path');
  if (coins) t.setAttribute('clip-path', coins); // v1.48 (P2) : coins arrondis
  f.querySelector(':scope > image').after(t);
  apresDessin();
  f.classList.toggle('net-entier', x0 === 0 && y0 === 0 && x1 > 826.4 && y1 > 629.4);
  f.dataset.net = String(Math.round(ee * 100) / 100);
}

// o : { occupe() (note en mouvement / appui long), annulerAppui(), apresRedimension(), rendreFond(x0, y0, x1, y1, e) → URL }
export function installerZoomFiche(o) {
  ctx = { ...ctx, ...o };
  const s = scene();
  s.addEventListener('pointerdown', surDown);
  s.addEventListener('pointermove', surMove);
  window.addEventListener('pointerup', surUp); // (sur window : un doigt levé n'est jamais oublié)
  window.addEventListener('pointercancel', surUp);
  // F77 : plus aucun doigt sur l'écran (événements touch, fiables même quand iOS garde la fin d'un pointer) ;
  // appli en arrière-plan, collage dans une note : les doigts suivis sont oubliés.
  const finTouchers = (e) => { if (!e.touches || e.touches.length === 0) { if (doigts.size) oublierDoigts(); } };
  document.addEventListener('touchend', finTouchers, true);
  document.addEventListener('touchcancel', finTouchers, true);
  document.addEventListener('paste', () => oublierDoigts(), true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) oublierDoigts(); });
  window.addEventListener('blur', () => oublierDoigts());
  // Le « click » qui suit un glissé ou un pincement n'ouvre rien (case à taper).
  s.addEventListener('click', (e) => { if (Date.now() < absorbe) { absorbe = 0; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  s.addEventListener('scroll', () => { if (Z > 1.001 && !geste) planifierNet(250); }, { passive: true });
  // Safari : son zoom de toute la page est bloqué (le zoom de la fiche est fait ici).
  for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, (e) => e.preventDefault());
  // PC : Ctrl + molette (ou pincement du pavé tactile) = zoom de la fiche.
  s.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    zoomer(Z * Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY);
  }, { passive: false });
}
// Pour les tests : doigts suivis, geste en cours, zoom.
export const _etat = () => ({ doigts: [...doigts.keys()], geste: geste && geste.type, Z });
