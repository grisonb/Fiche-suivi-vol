// PDF à imprimer : A4 PAYSAGE, 2 fiches côte à côte par feuille, comme l'impression « 2 pages par feuille ».
// Chaque fiche = page 1 du modèle A4 portrait, remplie (fiche + notes), réduite à 70,71 % (420.96 × 595.32 pt),
// placée à gauche (x = 0) puis à droite (x = 420.96).

import { PAGE_L, PAGE_H, S, textesFiche } from './fiche.js';
import { embarquerPolices } from './polices.js';
import { dessinerNotesPdf, couleurRgb } from './notes.js';

export const FEUILLE_L = 841.92;
export const FEUILLE_H = 595.32;
export const K = (FEUILLE_L / 2) / PAGE_L; // 420.96 / 595.32 = 0,70711

// o : { PDFLib, fontkit, modele (octets du modèle), fiches, lireOctets(chemin) → Uint8Array }
export async function genererPdf({ PDFLib, fontkit, modele, fiches, lireOctets }) {
  const { PDFDocument, rgb, pushGraphicsState, popGraphicsState, setTextRenderingMode, TextRenderingMode, setLineWidth, setStrokingRgbColor } = PDFLib;
  const doc = await PDFDocument.create();
  doc.setTitle('Fiches de suivi de vol');
  doc.setProducer('Fiche de suivi de vol');
  doc.setCreator('Fiche de suivi de vol');
  const modeleDoc = await PDFDocument.load(modele);
  const [fond] = await doc.embedPdf(modeleDoc, [0]);
  const polices = await embarquerPolices(PDFLib, fontkit, doc, lireOctets);
  const couleur = (hex) => rgb(...couleurRgb(hex));

  let feuille = null;
  fiches.forEach((f, i) => {
    if (i % 2 === 0) feuille = doc.addPage([FEUILLE_L, FEUILLE_H]);
    const x0 = (i % 2) * (FEUILLE_L / 2);
    const X = (xu) => x0 + xu * S * K;
    const Y = (yu) => (PAGE_H - yu * S) * K;
    feuille.drawPage(fond, { x: x0, y: 0, width: PAGE_L * K, height: PAGE_H * K });
    for (const t of textesFiche(f)) {
      const opts = { x: X(t.x), y: Y(t.y), size: t.taille * K, font: polices[t.police], color: couleur(t.couleur) };
      if (t.contour) {
        // Faux gras : texte rempli ET contouré (0,9 pt), même couleur.
        const [r, g, b] = couleurRgb(t.couleur);
        feuille.pushOperators(pushGraphicsState(), setTextRenderingMode(TextRenderingMode.FillAndOutline), setLineWidth(t.contour * K), setStrokingRgbColor(r, g, b));
        feuille.drawText(t.t, opts);
        feuille.pushOperators(popGraphicsState());
      } else {
        feuille.drawText(t.t, opts);
      }
    }
    dessinerNotesPdf(f.notes, { page: feuille, polices, x: X, y: Y, k: K, rgb: couleur });
  });
  return doc.save();
}
