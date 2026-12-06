// PDF à imprimer : A4 PAYSAGE, 2 fiches côte à côte par feuille, comme l'impression « 2 pages par feuille ».
// Chaque fiche = page 1 du modèle A4 portrait, remplie, réduite à 70,71 % (420.96 × 595.32 pt),
// placée à gauche (x = 0) puis à droite (x = 420.96).

import { PAGE_L, PAGE_H, S, COULEUR_RGB, textesFiche } from './fiche.js';

export const FEUILLE_L = 841.92;
export const FEUILLE_H = 595.32;
export const K = (FEUILLE_L / 2) / PAGE_L; // 420.96 / 595.32 = 0,70711

// PDFLib : module pdf-lib (window.PDFLib dans le navigateur).
export async function genererPdf(PDFLib, modeleOctets, fiches) {
  const { PDFDocument, StandardFonts, rgb } = PDFLib;
  const doc = await PDFDocument.create();
  doc.setTitle('Fiches de suivi de vol');
  doc.setProducer('Fiche de suivi de vol');
  doc.setCreator('Fiche de suivi de vol');
  const modele = await PDFDocument.load(modeleOctets);
  const [fond] = await doc.embedPdf(modele, [0]);
  const police = await doc.embedFont(StandardFonts.HelveticaBold);
  const couleur = rgb(...COULEUR_RGB);

  let feuille = null;
  fiches.forEach((f, i) => {
    if (i % 2 === 0) feuille = doc.addPage([FEUILLE_L, FEUILLE_H]);
    const x0 = (i % 2) * (FEUILLE_L / 2);
    feuille.drawPage(fond, { x: x0, y: 0, width: PAGE_L * K, height: PAGE_H * K });
    for (const t of textesFiche(f)) {
      const taille = t.taille * K;
      const larg = police.widthOfTextAtSize(t.t, taille);
      let x = x0 + t.x * S * K;
      if (t.align === 'd') x -= larg;
      else if (t.align === 'c') x -= larg / 2;
      const y = (PAGE_H - t.y * S) * K;
      feuille.drawText(t.t, { x, y, size: taille, font: police, color: couleur });
    }
  });
  return doc.save();
}
