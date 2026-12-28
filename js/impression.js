// PDF à imprimer : A4 PAYSAGE, 2 fiches côte à côte par feuille, comme l'impression « 2 pages par feuille ».
// Chaque fiche = page 1 du modèle A4 portrait, remplie (fiche + notes), réduite à 70,71 % (420.96 × 595.32 pt),
// placée à gauche (x = 0) puis à droite (x = 420.96).

import { PAGE_L, PAGE_H, S, textesFiche, formesFiche } from './fiche.js';
import { embarquerPolices } from './polices.js';
import { dessinerNotesPdf, couleurRgb } from './notes.js';

export const FEUILLE_L = 841.92;
export const FEUILLE_H = 595.32;
export const K = (FEUILLE_L / 2) / PAGE_L; // 420.96 / 595.32 = 0,70711

// o : { PDFLib, fontkit, modele (octets du modèle), fiches, lireOctets(chemin) → Uint8Array }
export async function genererPdf({ PDFLib, fontkit, modele, fiches, lireOctets }) {
  const { PDFDocument, rgb, pushGraphicsState, popGraphicsState, setTextRenderingMode, TextRenderingMode, setLineWidth, setStrokingRgbColor, rectangle, clip, endPath } = PDFLib;
  const doc = await PDFDocument.create();
  doc.setTitle('Fiche Suivi Vol');
  doc.setProducer('Fiche Suivi Vol');
  doc.setCreator('Fiche Suivi Vol');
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
    // Formes dessinées par l'appli (mêmes tracés qu'à l'écran) : ovale du délestage redessiné, triangle Δ.
    for (const o of formesFiche(f)) {
      if (o.type === 'decalage') {
        // Zone d'origine effacée en blanc, puis le même morceau du modèle posé dy plus haut.
        if (!o.copie) feuille.drawRectangle({ x: X(o.x), y: Y(o.y + o.h), width: o.l * S * K, height: o.h * S * K, color: couleur(o.fond || '#ffffff') }); // v1.27 : copie = rien d'effacé
        // Même page du modèle (déjà incorporée : vectoriel, pas de copie), découpée à la zone d'arrivée.
        feuille.pushOperators(pushGraphicsState(), rectangle(X(o.x), Y(o.y + o.dy + o.h), o.l * S * K, o.h * S * K), clip(), endPath());
        feuille.drawPage(fond, { x: x0, y: -o.dy * S * K, width: PAGE_L * K, height: PAGE_H * K });
        feuille.pushOperators(popGraphicsState());
      } else if (o.type === 'rect') feuille.drawRectangle({ x: X(o.x), y: Y(o.y + o.h), width: o.l * S * K, height: o.h * S * K, color: couleur(o.remplissage) });
      // F68 : teinte du jour (mélange « produit » : les traits noirs du modèle restent nets)
      else if (o.type === 'teinte') {
        const r = { x: X(o.x), y: Y(o.y + o.h), width: o.l * S * K, height: o.h * S * K };
        feuille.drawRectangle({ ...r, color: couleur(o.multiplier), blendMode: PDFLib.BlendMode.Multiply });
        if (o.eclaircir) feuille.drawRectangle({ ...r, color: couleur(o.eclaircir), blendMode: PDFLib.BlendMode.ColorDodge });
      }
      else if (o.type === 'ellipse') feuille.drawEllipse({ x: X(o.cx), y: Y(o.cy), xScale: o.rx * S * K, yScale: o.ry * S * K, borderColor: couleur(o.trait), borderWidth: o.epaisseur * K });
      else if (o.type === 'chemin') feuille.drawSvgPath(o.d, { x: X(0), y: Y(0), scale: S * K, color: couleur(o.remplissage) });
    }
    for (const t of textesFiche(f)) {
      if (t.chemin) { feuille.drawSvgPath(t.chemin, { x: X(0), y: Y(0), scale: S * K, color: couleur(t.couleur) }); continue; } // v1.58 (F168 bis) : POB
      const opts = { x: X(t.x), y: Y(t.y), size: t.taille * K, font: polices[t.police], color: couleur(t.couleur) };
      if (t.contour) {
        // Faux gras : texte rempli ET contouré (0,9 pt), même couleur.
        const [r, g, b] = couleurRgb(t.couleur);
        feuille.pushOperators(pushGraphicsState(), setTextRenderingMode(TextRenderingMode.FillAndOutline), setLineWidth(t.contour * K), setStrokingRgbColor(r, g, b));
        feuille.drawText(t.t, opts);
        feuille.pushOperators(popGraphicsState());
      } else if (t.aminci) {
        // F75 : écriture amincie : remplie, puis contour couleur du fond (0,6 pt) qui mange le bord des traits.
        const [r, g, b] = couleurRgb(t.fond);
        feuille.pushOperators(pushGraphicsState(), setTextRenderingMode(TextRenderingMode.FillAndOutline), setLineWidth(t.aminci * K), setStrokingRgbColor(r, g, b), PDFLib.setLineJoin(PDFLib.LineJoinStyle.Round));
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
