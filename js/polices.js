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
