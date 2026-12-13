// v1.18 (F84) : mode sombre automatique (suit en direct le réglage clair / sombre de l'iPad ou du téléphone).
// L'écran seulement : le PDF imprimé garde toujours ses vraies couleurs (fond blanc).
// Couleurs de la fiche en sombre : la clarté est inversée en gardant la teinte (blanc → presque noir, noir → gris
// clair, bleu / rouge / violet → éclaircis), et les fonds clairs colorés (cases jaunes, vertes) sont seulement assombris
// pour rester reconnaissables. Même calcul pour les textes (SVG), les notes et chaque pixel du fond du modèle (image
// ou partie redessinée nette depuis modele.pdf) : rien n'est flou, rien n'est une image inversée.
const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
let force = null; // tests : true / false pour forcer
export const estSombre = () => (force !== null ? force : !!(mq && mq.matches));
export function forcerSombre(v) { force = v; for (const f of abonnes) f(); }
const abonnes = [];
export function surChangement(f) {
  abonnes.push(f);
  if (mq) {
    if (mq.addEventListener) mq.addEventListener('change', () => { if (force === null) f(); });
    else if (mq.addListener) mq.addListener(() => { if (force === null) f(); });
  }
}

const lisse = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// r, g, b de 0 à 1 → [r, g, b] de 0 à 1
export function convertir(r, g, b) {
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx - mn;
  const w = sat * lisse(0.45, 0.75, L); // fond clair coloré : assombri
  // clarté inversée (teinte gardée, couleur ramenée dans les limites)
  const Lt = 0.9 - 0.78 * L - 0.1 * sat * (1 - w);
  let k = 1;
  for (const c of [r, g, b]) {
    const d = c - L;
    if (d > 0) k = Math.min(k, (1 - Lt) / d);
    else if (d < 0) k = Math.min(k, Lt / -d);
  }
  k = Math.max(0, k);
  const inv = [Lt + (r - L) * k, Lt + (g - L) * k, Lt + (b - L) * k];
  const fonce = [r * 0.5, g * 0.5, b * 0.5];
  return inv.map((v, i) => Math.max(0, Math.min(1, v * (1 - w) + fonce[i] * w)));
}
const cache = new Map();
// Couleur d'écran d'une couleur de la fiche (« #rrggbb ») : identique en clair.
export function ecran(hex) {
  if (!estSombre() || typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  let v = cache.get(hex);
  if (!v) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    v = '#' + convertir(r, g, b).map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
    cache.set(hex, v);
  }
  return v;
}
// F68 en sombre : teinte du jour posée en « écran » (le contraire du « produit » du mode clair) : la case prend la
// couleur sombre de la teinte, les traits clairs du modèle restent clairs.
export function teinteSombre(hexProduit) {
  const fond = convertir(1, 1, 1);
  const voulu = [1, 3, 5].map((i) => parseInt(ecran(hexProduit).slice(i, i + 2), 16) / 255);
  return '#' + voulu.map((e, i) => Math.round(Math.max(0, Math.min(1, 1 - (1 - e) / (1 - fond[i]))) * 255).toString(16).padStart(2, '0')).join('');
}

// Table (6 bits par couleur) pour convertir vite les pixels d'une image.
let table = null;
function tablePixels() {
  if (table) return table;
  table = new Uint8ClampedArray(64 * 64 * 64 * 3);
  for (let r = 0; r < 64; r++) for (let g = 0; g < 64; g++) for (let b = 0; b < 64; b++) {
    const o = convertir(r / 63, g / 63, b / 63);
    const i = ((r << 12) | (g << 6) | b) * 3;
    table[i] = o[0] * 255; table[i + 1] = o[1] * 255; table[i + 2] = o[2] * 255;
  }
  return table;
}
// Convertit les pixels d'un canvas (sur place).
export function convertirCanvas(c) {
  const g = c.getContext('2d');
  const im = g.getImageData(0, 0, c.width, c.height);
  const d = im.data, t = tablePixels();
  for (let i = 0; i < d.length; i += 4) {
    const j = (((d[i] >> 2) << 12) | ((d[i + 1] >> 2) << 6) | (d[i + 2] >> 2)) * 3;
    d[i] = t[j]; d[i + 1] = t[j + 1]; d[i + 2] = t[j + 2];
  }
  g.putImageData(im, 0, 0);
}

// Fond du modèle de l'écran (img/fond-fiche.png) : en sombre, la même image convertie pixel par pixel (même finesse).
let urlSombre = null;
let promesse = null;
export function fondFiche() { return estSombre() && urlSombre ? urlSombre : 'img/fond-fiche.png'; }
export function preparerFondSombre() {
  if (urlSombre) return Promise.resolve(urlSombre);
  if (!promesse) {
    promesse = (async () => {
      const img = new Image();
      img.src = 'img/fond-fiche.png';
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      c.getContext('2d').drawImage(img, 0, 0);
      convertirCanvas(c);
      const blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
      c.width = c.height = 0;
      urlSombre = URL.createObjectURL(blob);
      return urlSombre;
    })().catch((e) => { promesse = null; throw e; });
  }
  return promesse;
}
