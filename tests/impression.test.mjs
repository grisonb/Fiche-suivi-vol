// Génère des PDF de test (1, 2, 3 fiches) avec des valeurs fictives, pour contrôle visuel.
import fs from 'node:fs';
import * as PDFLib from 'pdf-lib';
import { genererPdf } from '../js/impression.js';

// Valeurs FICTIVES.
const fiche = (n, dep, arr, etd) => ({
  date: '01/01/2030', dep, arr, etape: String(n), indicatif: '9Z', altCode: 'ZZZZ', altDist: '88', altFuel: '444',
  fl: '230', nm: '345', tempsVol: '1.1', etd, eta: '0959', conso: '1234', fuelTO: '2345', fuelLdg: '1111',
  miniKg: '1500', miniCode: 'ZZZY',
});
const modele = fs.readFileSync('modele/modele.pdf');
const dossier = process.argv[2] || 'tests/sorties';
fs.mkdirSync(dossier, { recursive: true });
const toutes = [fiche(1, 'AAAA', 'BBBB', '0800'), fiche(2, 'BBBB', 'CCCC', '1000'), fiche(3, 'CCCC', 'AAAA', '1200')];
for (const n of [1, 2, 3]) {
  const octets = await genererPdf(PDFLib, modele, toutes.slice(0, n));
  fs.writeFileSync(`${dossier}/fiches-${n}.pdf`, octets);
  const d = await PDFLib.PDFDocument.load(octets);
  console.log(`fiches-${n}.pdf : ${d.getPageCount()} feuille(s), ${d.getPage(0).getSize().width} × ${d.getPage(0).getSize().height}`);
}
