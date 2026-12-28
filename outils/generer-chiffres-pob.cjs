// v1.58 (F168 bis) : contours des chiffres 0 à 9 du POB, lus dans TeX Gyre Heros Bold (équivalent libre d'Helvetica Bold,
// licence GUST, https://www.gust.org.pl/projects/e-foundry/tex-gyre/heros ; la police elle-même n'est pas dans le dépôt).
// Usage : node outils/generer-chiffres-pob.cjs texgyreheros-bold.otf > js/chiffres-pob.js
const fs = require('node:fs'), fontkit = require('@pdf-lib/fontkit');
const f = fontkit.create(fs.readFileSync(process.argv[2])), lettre = { moveTo: 'M', lineTo: 'L', quadraticCurveTo: 'Q', bezierCurveTo: 'C', closePath: 'Z' };
const out = [...'0123456789'].map((c) => { const g = f.glyphForCodePoint(c.charCodeAt(0)), b = g.path.bbox;
  return `  ${c}: { a: ${g.advanceWidth}, b: [${[b.minX, b.minY, b.maxX, b.maxY].map((v) => +v.toFixed(1)).join(', ')}], d: '${g.path.commands.map((k) => lettre[k.command] + k.args.join(' ')).join('')}' },`; });
process.stdout.write(`// Généré par outils/generer-chiffres-pob.cjs (ne pas modifier à la main) : contours des chiffres du POB, tirés de
// TeX Gyre Heros Bold (GUST e-foundry, équivalent libre d'Helvetica Bold ; licence GUST Font License, fondée sur la LPPL 1.3c :
// https://www.gust.org.pl/fonts/licenses/GUST-FONT-LICENSE.txt). ${f.unitsPerEm} unités par cadratin, y vers le haut.
// a = avance ; b = boîte de l'encre [x0, y0, x1, y1] ; d = contour.
export const CHIFFRES = {
${out.join('\n')}
};
`);
