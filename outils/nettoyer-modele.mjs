// Crée modele/modele.pdf : uniquement la page 1 du modèle vierge, SANS métadonnées.
// Usage : node outils/nettoyer-modele.mjs donnees-privees/modele-original.pdf modele/modele.pdf
import fs from 'node:fs';
import { PDFDocument, PDFName } from 'pdf-lib';

const [, , entree, sortie] = process.argv;
const src = await PDFDocument.load(fs.readFileSync(entree), { updateMetadata: false });
const doc = await PDFDocument.create({ updateMetadata: false });
const [p1] = await doc.copyPages(src, [0]);
doc.addPage(p1);
// Aucune entrée Info, aucun flux XMP.
doc.context.trailerInfo.Info = undefined;
doc.catalog.delete(PDFName.of('Metadata'));
const octets = await doc.save({ useObjectStreams: false });
fs.writeFileSync(sortie, octets);
console.log('Modèle nettoyé :', sortie, octets.length, 'octets');
