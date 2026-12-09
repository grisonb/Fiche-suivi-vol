// Polices de la fiche : mêmes fichiers et mêmes mesures à l'écran et dans le PDF.
//  'hb' = Helvetica-Bold, 'h' = Helvetica (polices standard PDF),
//  'bo' = Black Ops One, 'ph' = Patrick Hand (Google Fonts, licence OFL, fichiers dans polices/).

export const POLICES = {
  hb: { css: 'Helvetica, "Helvetica Neue", Arial, sans-serif', poids: 700 },
  h: { css: 'Helvetica, "Helvetica Neue", Arial, sans-serif', poids: 400 },
  bo: { css: '"Black Ops One"', poids: 400, fichier: 'polices/BlackOpsOne-Regular.ttf' },
  ph: { css: '"Patrick Hand"', poids: 400, fichier: 'polices/PatrickHand-Regular.ttf' },
};

let fontesMesure = null;

// Prépare la mesure des textes (pdf-lib + fontkit). lireOctets(chemin) → Uint8Array.
export async function preparerPolices(PDFLib, fontkit, lireOctets) {
  const doc = await PDFLib.PDFDocument.create();
  doc.registerFontkit(fontkit);
  const f = {};
  f.hb = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
  f.h = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
  f.bo = await doc.embedFont(await lireOctets(POLICES.bo.fichier));
  f.ph = await doc.embedFont(await lireOctets(POLICES.ph.fichier));
  fontesMesure = f;
}

export const policesPretes = () => !!fontesMesure;

// Largeur d'un texte en points PDF pour une taille en points.
export function largeur(texte, police, taille) {
  if (!fontesMesure) throw new Error('Polices non préparées');
  return fontesMesure[police].widthOfTextAtSize(String(texte), taille);
}

// v1.15 (F67) : ENCRE d'un texte (contour réel des glyphes, pas la boîte de la police), en points pour une taille
// donnée : { x0, x1 } depuis le point d'origine, { y0, y1 } au-dessus de la ligne de base (y vers le haut).
// Helvetica / Helvetica-Bold : contours des chiffres, du point et des deux-points des métriques Adobe (AFM) des
// polices standard (celles de l'écran de l'iPad et de l'impression). Black Ops One / Patrick Hand : contours lus dans
// le fichier de la police (fontkit). Autre caractère : boîte approximative (avance × hauteur des capitales).
const ENCRE_AFM = {
  hb: { 0: [32, -19, 524, 710], 1: [69, 0, 378, 710], 2: [26, 0, 511, 710], 3: [27, -19, 516, 710], 4: [27, 0, 526, 710], 5: [27, -19, 516, 698], 6: [31, -19, 520, 710], 7: [25, 0, 528, 698], 8: [32, -19, 524, 710], 9: [30, -19, 522, 710], '.': [64, 0, 214, 146], ':': [92, 0, 242, 512], cap: 718 },
  h: { 0: [37, -19, 519, 703], 1: [101, 0, 359, 703], 2: [26, 0, 507, 703], 3: [34, -19, 522, 703], 4: [25, 0, 523, 703], 5: [32, -19, 514, 688], 6: [38, -19, 518, 703], 7: [37, 0, 523, 688], 8: [38, -19, 517, 703], 9: [42, -19, 514, 703], '.': [87, 0, 191, 106], ':': [87, 0, 191, 516], cap: 718 },
};
export function encre(texte, police, taille) {
  if (!fontesMesure) throw new Error('Polices non préparées');
  const t = String(texte);
  const k = taille / 1000;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, avance = 0;
  const ajoute = (b, dx) => {
    if (!b || b[2] <= b[0]) return;
    x0 = Math.min(x0, dx + b[0] * k); x1 = Math.max(x1, dx + b[2] * k);
    y0 = Math.min(y0, b[1] * k); y1 = Math.max(y1, b[3] * k);
  };
  const f = fontesMesure[police];
  if (ENCRE_AFM[police]) {
    const table = ENCRE_AFM[police];
    for (const ch of t) {
      const w = f.widthOfTextAtSize(ch, taille);
      ajoute(table[ch] || (ch.trim() ? [0, 0, w / k, table.cap] : null), avance);
      avance += w;
    }
  } else {
    const fk = f.embedder && f.embedder.font;
    const echelle = fk ? taille / fk.unitsPerEm : 0;
    const run = fk ? fk.layout(t) : null;
    if (run) {
      run.glyphs.forEach((g, i) => {
        const b = g.bbox;
        if (b && b.maxX > b.minX) ajoute([b.minX * echelle / k, b.minY * echelle / k, b.maxX * echelle / k, b.maxY * echelle / k], avance);
        avance += run.positions[i].xAdvance * echelle;
      });
    }
  }
  if (x0 === Infinity) return { x0: 0, x1: largeur(t, police, taille), y0: 0, y1: 0.7 * taille };
  return { x0, x1, y0, y1 };
}

// Intègre les polices dans un document PDF (pour l'impression).
export async function embarquerPolices(PDFLib, fontkit, doc, lireOctets) {
  doc.registerFontkit(fontkit);
  return {
    hb: await doc.embedFont(PDFLib.StandardFonts.HelveticaBold),
    h: await doc.embedFont(PDFLib.StandardFonts.Helvetica),
    bo: await doc.embedFont(await lireOctets(POLICES.bo.fichier), { subset: false }),
    ph: await doc.embedFont(await lireOctets(POLICES.ph.fichier), { subset: false }),
  };
}
