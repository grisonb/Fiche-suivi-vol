// v1.16 (F62 bis) : PDF de test FICTIF pour vérifier vite les gestes de la visionneuse sur l'appareil (Réglages →
// « Test gestes »). Fabriqué à la volée (rien de réel dedans) : quadrillage repéré, petit texte pour juger la netteté
// à 500 %, mots à sélectionner, 3 pages (la dernière en paysage) pour le défilement.
export async function pdfTestGestes(PDFLib) {
  const { PDFDocument, StandardFonts, rgb } = PDFLib;
  const d = await PDFDocument.create();
  const f = await d.embedFont(StandardFonts.Helvetica);
  const g = await d.embedFont(StandardFonts.HelveticaBold);
  const bleu = rgb(0.04, 0.16, 0.54), gris = rgb(0.75, 0.78, 0.85), noir = rgb(0, 0, 0);
  const quadrillage = (p, l, h) => {
    for (let x = 0; x <= l; x += 28.35) {
      p.drawLine({ start: { x, y: 0 }, end: { x, y: h }, thickness: 0.3, color: gris });
      p.drawText(String(Math.round(x / 28.35)), { x: x + 1, y: 3, size: 5, font: f, color: gris });
    }
    for (let y = 0; y <= h; y += 28.35) {
      p.drawLine({ start: { x: 0, y }, end: { x: l, y }, thickness: 0.3, color: gris });
      p.drawText(String(Math.round(y / 28.35)), { x: 2, y: y + 1, size: 5, font: f, color: gris });
    }
  };
  const tailles = [[595, 842], [595, 842], [842, 595]];
  tailles.forEach(([l, h], i) => {
    const p = d.addPage([l, h]);
    quadrillage(p, l, h);
    p.drawText(`PDF DE TEST FICTIF - GESTES - PAGE ${i + 1} / 3`, { x: 40, y: h - 60, size: 18, font: g, color: bleu });
    if (i === 0) {
      const lignes = [
        'Deux doigts : zoom de 100 % a 500 %, centre entre les doigts.',
        'Un doigt : deplacer la page zoomee, faire defiler les pages.',
        'Double-tap : 100 % <-> 250 % a l\'endroit touche.',
        'Appui long sur un mot : selection ; glisser pour etendre ; Copier.',
        'Apres un zoom, la page doit redevenir nette (petit texte ci-dessous).',
      ];
      lignes.forEach((t, k) => p.drawText(t, { x: 40, y: h - 110 - k * 22, size: 13, font: f, color: noir }));
      p.drawText('MOTS A SELECTIONNER : ALPHA BRAVO CHARLIE DELTA ECHO', { x: 40, y: h - 250, size: 14, font: g, color: noir });
      for (let k = 0; k < 12; k++) {
        p.drawText(`Petit texte de 4 points, ligne ${k + 1} : lisible net seulement en zoomant fort (500 %). 0123456789`, { x: 40, y: h - 300 - k * 6, size: 4, font: f, color: noir });
      }
    }
    p.drawText(String(i + 1), { x: l / 2 - 40, y: h / 2 - 60, size: 160, font: g, color: rgb(0.86, 0.9, 0.97) });
    p.drawCircle({ x: l / 2, y: h / 2, size: 3, color: rgb(0.8, 0, 0) });
    p.drawText('centre', { x: l / 2 + 6, y: h / 2 - 2, size: 6, font: f, color: rgb(0.8, 0, 0) });
  });
  return d.save();
}
