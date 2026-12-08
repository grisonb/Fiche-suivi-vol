// Visionneuse plein écran du PDF d'origine d'un log (bouton « LOG ») ou d'une fiche de mission (« FDM »), dans
// l'appli : toutes les pages, défilement à un doigt, zoom au pincement seulement (v1.10, F38), boutons « Partager »
// (F41), « Actualiser Fiche » (F38) et « Fermer ».
// Mémoire : chaque page est rendue une fois en image à la largeur de l'écran (× densité de l'écran) ; après un zoom,
// seules les pages visibles sont rendues plus finement (taille plafonnée) : quelques dizaines de Mo au plus.
const $ = (id) => document.getElementById(id);
const ZOOM_MIN = 1;
const ZOOM_MAX = 5;
const PIXELS_MAX = 12e6; // pixels par page rendue (limite des canvas de Safari iPad : 16,7 M)

let doc = null; // document pdf.js ouvert
let pages = []; // [{ boite (div), img, l, h (taille PDF en points), rendu (largeur rendue en px) }]
let zoom = 1;
let largeurBase = 0; // largeur d'une page à zoom 1 (px CSS)
let ouverte = false;
let jeton = 0; // pour abandonner un rendu quand la visionneuse est refermée ou rouverte
let minuterieNet = 0;
let pinceDebut = null;
let actions = {}; // { partager(), actualiser() } fournis par l'appli à l'ouverture

const defile = () => $('visionneuse-defile');
const densite = () => Math.min(window.devicePixelRatio || 1, 2);

export const estOuverte = () => ouverte;

// pdfjs : module pdf.js déjà chargé par l'appli ; octets : Uint8Array du PDF ;
// options : { partager, actualiser } (fonctions appelées par les boutons du même nom).
export async function ouvrirVisionneuse(pdfjs, octets, titre, options = {}) {
  await fermerVisionneuse();
  actions = options;
  $('vis-partager').hidden = !options.partager;
  $('vis-actualiser').hidden = !options.actualiser;
  const j = ++jeton;
  ouverte = true;
  zoom = 1;
  $('visionneuse-titre').textContent = titre || 'Log de nav';
  $('visionneuse-info').textContent = 'Ouverture…';
  majZoom();
  defile().replaceChildren();
  $('visionneuse').hidden = false;
  document.body.classList.add('visionneuse-ouverte');
  $('vis-fermer').focus();
  doc = await pdfjs.getDocument({ data: octets.slice(), isEvalSupported: false }).promise;
  if (j !== jeton) return;
  $('visionneuse-info').textContent = `${doc.numPages} page${doc.numPages > 1 ? 's' : ''}`;
  largeurBase = Math.max(200, defile().clientWidth - 24);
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
    defile().appendChild(boite);
    pages.push({ boite, img, l: vp.width, h: vp.height, rendu: 0, num: i });
  }
  disposer();
  for (const pg of pages) {
    await rendre(pg, largeurBase * densite(), j);
    if (j !== jeton) return;
  }
  defile().dataset.pret = '1';
}

// Rend une page en image (canvas → PNG → <img>) ; le canvas est libéré aussitôt.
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

// Taille des pages à l'écran selon le zoom.
function disposer() {
  for (const pg of pages) {
    pg.boite.style.width = `${Math.round(largeurBase * zoom)}px`;
    pg.boite.style.height = `${Math.round((largeurBase * zoom * pg.h) / pg.l)}px`;
  }
}

// Zoom courant, lu par les tests (plus de bouton de zoom).
function majZoom() {
  $('visionneuse').dataset.zoom = String(Math.round(zoom * 100));
}

// Zoom autour d'un point de l'écran (cx, cy) : ce point reste sous les doigts.
export function zoomer(nouveau, cx, cy) {
  const d = defile();
  const r = d.getBoundingClientRect();
  if (cx == null) { cx = r.left + r.width / 2; cy = r.top + r.height / 2; }
  const z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, nouveau));
  const ax = (d.scrollLeft + cx - r.left) / zoom;
  const ay = (d.scrollTop + cy - r.top) / zoom;
  zoom = z;
  disposer();
  d.scrollLeft = ax * zoom - (cx - r.left);
  d.scrollTop = ay * zoom - (cy - r.top);
  majZoom();
  clearTimeout(minuterieNet);
  minuterieNet = setTimeout(affiner, 350);
}

// Après un zoom : pages visibles rendues plus finement (les autres gardent leur image).
async function affiner() {
  const j = jeton;
  const d = defile().getBoundingClientRect();
  for (const pg of pages) {
    const r = pg.boite.getBoundingClientRect();
    if (r.bottom < d.top || r.top > d.bottom) continue;
    await rendre(pg, largeurBase * zoom * densite(), j);
    if (j !== jeton) return;
  }
}

export async function fermerVisionneuse() {
  if (!ouverte && !doc) return;
  jeton++;
  ouverte = false;
  clearTimeout(minuterieNet);
  $('visionneuse').hidden = true;
  document.body.classList.remove('visionneuse-ouverte');
  for (const pg of pages) if (pg.img.src.startsWith('blob:')) URL.revokeObjectURL(pg.img.src);
  pages = [];
  defile().replaceChildren();
  delete defile().dataset.pret;
  const d = doc;
  doc = null;
  if (d) { try { await d.destroy(); } catch (_) { /* déjà fermé */ } }
}

export function installerVisionneuse({ apresFermeture } = {}) {
  $('vis-fermer').addEventListener('click', async () => { await fermerVisionneuse(); if (apresFermeture) apresFermeture(); });
  $('vis-partager').addEventListener('click', () => { if (actions.partager) actions.partager(); });
  $('vis-actualiser').addEventListener('click', () => { if (actions.actualiser) actions.actualiser(); });
  const v = $('visionneuse');
  // Pincement à deux doigts : événements « gesture » de Safari (iPad). La page de l'appli, elle, ne zoome pas.
  v.addEventListener('gesturestart', (e) => { e.preventDefault(); pinceDebut = zoom; });
  v.addEventListener('gesturechange', (e) => { e.preventDefault(); if (pinceDebut != null) zoomer(pinceDebut * e.scale, e.clientX, e.clientY); });
  v.addEventListener('gestureend', (e) => { e.preventDefault(); pinceDebut = null; });
  // Autres navigateurs tactiles : deux doigts (événements touch avec distance entre les doigts).
  let deux = null;
  const ecart = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  v.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2 && !('ongesturestart' in window)) deux = { d: ecart(e.touches), z: zoom };
  }, { passive: true });
  v.addEventListener('touchmove', (e) => {
    if (!deux || e.touches.length !== 2) return;
    e.preventDefault();
    const cx = (e.touches[0].clientX + e.touches[1].clientX) / 2, cy = (e.touches[0].clientY + e.touches[1].clientY) / 2;
    zoomer(deux.z * (ecart(e.touches) / deux.d), cx, cy);
  }, { passive: false });
  v.addEventListener('touchend', (e) => { if (e.touches.length < 2) deux = null; });
  document.addEventListener('keydown', (e) => {
    if (!ouverte) return;
    if (e.key === 'Escape') { e.preventDefault(); $('vis-fermer').click(); }
  });
  // Rotation de l'iPad : pages remises à la largeur de l'écran.
  window.addEventListener('resize', () => {
    if (!ouverte || !pages.length) return;
    largeurBase = Math.max(200, defile().clientWidth - 24);
    disposer();
    clearTimeout(minuterieNet);
    minuterieNet = setTimeout(affiner, 350);
  });
}
