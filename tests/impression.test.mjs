// Génère des PDF de test (1, 2, 3 fiches) avec des valeurs FICTIVES, pour contrôle visuel.
import fs from 'node:fs';
import * as PDFLib from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { genererPdf } from '../js/impression.js';
import { preparerPolices } from '../js/polices.js';

const lireOctets = async (p) => new Uint8Array(fs.readFileSync(p));
await preparerPolices(PDFLib, fontkit, lireOctets);

const fiche = (n, dep, arr, etd) => ({
  date: '01/01/2030', dep, arr, etape: String(n), indicatif: '9Z', altCode: 'ZZZZ', altDist: '88', altFuel: '444',
  fl: '230', nm: '345', tempsVol: '1.1', etd, eta: '0959', conso: '1234', fuelTO: '2345', fuelLdg: '1111',
  miniKg: '1500', miniCode: 'ZZZY', pax: '3', fret: '40+250', slot1: '1050', slot2: '1105',
  blocDep: '2350', blocArr: '0108', fuelDep: '2400', fuelArr: '1150',
  notes: [{ id: 'n1', x: 40, y: 660, l: 300, h: 80, runs: [
    { t: 'Note ', taille: 14, couleur: '#0b2a8a', gras: false, souligne: false },
    { t: 'importante', taille: 18, couleur: '#e00000', gras: true, souligne: true },
    { t: ' : texte fictif assez long pour passer à la ligne automatiquement.', taille: 14, couleur: '#0a6b2b', gras: false, souligne: false },
  ] }],
});
const dossier = process.argv[2] || 'tests/sorties';
fs.mkdirSync(dossier, { recursive: true });
const toutes = [fiche(1, 'AAAA', 'BBBB', '0800'), fiche(2, 'BBBB', 'CCCC', '1000'), fiche(3, 'CCCC', 'AAAA', '1200')];
for (const n of [1, 2, 3]) {
  const octets = await genererPdf({ PDFLib, fontkit, modele: fs.readFileSync('modele/modele.pdf'), fiches: toutes.slice(0, n), lireOctets });
  fs.writeFileSync(`${dossier}/fiches-${n}.pdf`, octets);
  const d = await PDFLib.PDFDocument.load(octets);
  console.log(`fiches-${n}.pdf : ${d.getPageCount()} feuille(s), ${octets.length} octets`);
}
