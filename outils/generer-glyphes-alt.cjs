// v1.28 (F105) : contours des lettres de la ligne « ALT » (« A », « L », « T », « / », « N », « m », « K », « g », « 2 »),
// lus dans la police INTÉGRÉE au modèle (modele/modele.pdf, police F1 : celle de « ALT: » et « / Nm / Kg ») : mêmes
// formes et mêmes largeurs que le modèle. Le « 1 » n'est pas dans cette police (sous-ensemble) : dessiné à la main aux
// mêmes proportions (hauteur, épaisseur du trait, pied).
// Usage : node outils/generer-glyphes-alt.cjs > js/glyphes-alt.js
const fs = require('node:fs');
const path = require('node:path');
const PDFLib = require('pdf-lib');
const fontkit = require('@pdf-lib/fontkit');
(async () => {
  const d = await PDFLib.PDFDocument.load(fs.readFileSync(path.join(__dirname, '..', 'modele', 'modele.pdf')));
  const c = d.context;
  let ttf = null;
  for (const [, o] of c.enumerateIndirectObjects()) {
    if (!(o instanceof PDFLib.PDFDict) || String(o.get(PDFLib.PDFName.of('BaseFont'))) !== '/CIDFont+F1' || !o.get(PDFLib.PDFName.of('DescendantFonts'))) continue;
    const df = c.lookup(c.lookup(o.get(PDFLib.PDFName.of('DescendantFonts'))).get(0));
    const fd = c.lookup(df.get(PDFLib.PDFName.of('FontDescriptor')));
    ttf = PDFLib.decodePDFRawStream(c.lookup(fd.get(PDFLib.PDFName.of('FontFile2')))).decode();
  }
  const f = fontkit.create(Buffer.from(ttf));
  const out = {};
  for (const ch of 'ALT/NmKg 2:FH.') {
    const g = f.glyphForCodePoint(ch.charCodeAt(0));
    out[ch] = { a: g.advanceWidth, d: g.path.commands.map((k) => ({ moveTo: 'M', lineTo: 'L', quadraticCurveTo: 'Q', bezierCurveTo: 'C', closePath: 'Z' })[k.command] + k.args.map((v) => Math.round(v)).join(' ')).join('') };
  }
  // « 1 » : trait vertical, drapeau en haut à gauche, pied horizontal (unités de la police : 2048 par cadratin)
  out['1'] = { a: out['2'].a, d: 'M179 0L927 0L927 138L657 138L657 1303L545 1303L178 1070L178 912L485 1105L485 138L179 138Z' };
  process.stdout.write(`// Généré par outils/generer-glyphes-alt.cjs (ne pas modifier à la main) : contours des lettres de la ligne « ALT »
// du modèle (police intégrée à modele/modele.pdf, 2048 unités par cadratin, y vers le haut ; « 1 » dessiné aux mêmes
// proportions). a = avance.
export const CADRATIN = ${f.unitsPerEm};
export const GLYPHES = ${JSON.stringify(out, null, 0).replace(/\},"/g, '},\n  "').replace(/^\{/, '{\n  ').replace(/\}$/, ',\n}')};
`);
})();
