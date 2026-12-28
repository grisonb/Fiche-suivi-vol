// v1.58 (F168 bis) : contours des chiffres 0 à 9 du POB, lus dans TeX Gyre Heros Bold (équivalent libre d'Helvetica Bold,
// licence GUST, https://www.gust.org.pl/projects/e-foundry/tex-gyre/heros ; la police elle-même n'est pas dans le dépôt).
// Usage : node outils/generer-chiffres-pob.cjs texgyreheros-bold.otf > js/chiffres-pob.js
const fs = require('node:fs'), fontkit = require('@pdf-lib/fontkit');
const f = fontkit.create(fs.readFileSync(process.argv[2])), lettre = { moveTo: 'M', lineTo: 'L', quadraticCurveTo: 'Q', bezierCurveTo: 'C', closePath: 'Z' };
// Aire et centre de masse horizontal d'un contour (courbes découpées en 200 segments ; le creux tourne dans l'autre sens : retiré).
function masse(cmds) {
  let a = 0, m = 0, p = [0, 0], d = [0, 0];
  const seg = (q) => { const c = p[0] * q[1] - q[0] * p[1]; a += c / 2; m += ((p[0] + q[0]) * c) / 6; p = q; };
  for (const { command: k, args: v } of cmds) {
    if (k === 'moveTo') { p = d = v; } else if (k === 'lineTo') seg(v); else if (k === 'closePath') seg(d);
    else { const o = p, P = k === 'bezierCurveTo' ? [o, v.slice(0, 2), v.slice(2, 4), v.slice(4)] : [o, [0, 1].map((i) => (o[i] + 2 * v[i]) / 3), [0, 1].map((i) => (v[i + 2] + 2 * v[i]) / 3), v.slice(2)];
      for (let i = 1; i <= 200; i++) { const t = i / 200, u = 1 - t; seg([0, 1].map((j) => u ** 3 * P[0][j] + 3 * u * u * t * P[1][j] + 3 * u * t * t * P[2][j] + t ** 3 * P[3][j])); } }
  }
  return [Math.abs(a), m / a];
}
const out = [...'0123456789'].map((c) => { const g = f.glyphForCodePoint(c.charCodeAt(0)), b = g.path.bbox, [aire, cx] = masse(g.path.commands);
  return `  ${c}: { a: ${g.advanceWidth}, b: [${[b.minX, b.minY, b.maxX, b.maxY].map((v) => +v.toFixed(1)).join(', ')}], s: ${Math.round(aire)}, m: ${cx.toFixed(2)}, d: '${g.path.commands.map((k) => lettre[k.command] + k.args.join(' ')).join('')}' },`; });
process.stdout.write(`// Généré par outils/generer-chiffres-pob.cjs (ne pas modifier à la main) : contours des chiffres du POB, tirés de
// TeX Gyre Heros Bold (GUST e-foundry, équivalent libre d'Helvetica Bold ; licence GUST Font License, fondée sur la LPPL 1.3c :
// https://www.gust.org.pl/fonts/licenses/GUST-FONT-LICENSE.txt). ${f.unitsPerEm} unités par cadratin, y vers le haut.
// a = avance ; b = boîte de l'encre [x0, y0, x1, y1] ; s = aire ; m = centre de masse horizontal ; d = contour.
export const CHIFFRES = {
${out.join('\n')}
};
`);
