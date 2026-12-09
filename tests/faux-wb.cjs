// Fabrique une FAUSSE feuille W&B (chargement / centrage DASH 8 Q400 exportée en PDF), de même structure que les
// vraies : 4 pages (1 « Feuille de chargement », 2 à 4 « Feuille de centrage »), en-tête Trajet / Vol / Immatriculation /
// Indicatif / Version / Equipage / Date sur chaque page, valeurs sur la ligne dessous. Tout est INVENTÉ : OACI fictifs,
// immatriculation « F-XXXX », trigrammes « AAA/BBB », dates 2030, masses quelconques. Aucune donnée réelle.
// o = { dep, arr, vol, date: 'JJ/MM/AAAA', revision }
async function fabriquerWb(PDFLib, o) {
  const { PDFDocument, StandardFonts } = PDFLib;
  const d = await PDFDocument.create();
  const f = await d.embedFont(StandardFonts.Helvetica);
  const g = await d.embedFont(StandardFonts.HelveticaBold);
  for (let p = 1; p <= 4; p++) {
    const page = d.addPage([595, 842]);
    const t = (s, x, y, taille = 6, gras = false) => page.drawText(s, { x, y, size: taille, font: gras ? g : f });
    const yt = 796 - (p > 1 ? 12 : 0);
    t('DASH 8 Q400 MR / MRE', 43, yt, 17, true);
    t(p === 1 ? 'Feuille de chargement' : 'Feuille de centrage', p === 1 ? 246 : 331, yt, 17, true);
    const yl = yt - 15, yv = yl - 11;
    const x0 = p === 1 ? 100 : 28;
    t('Trajet', x0, yl); t(p === 1 ? 'VOL' : 'Vol', 212, yl); t('Immatriculation', 251, yl); t('Indicatif', 325, yl);
    t('Version', 374, yl); t('Equipage', 427, yl); t('Date', 518, yl);
    t(`${o.dep}-${o.arr}`, p === 1 ? 90 : 28, yv); t(String(o.vol), 215, yv); t('F-XXXX', 262, yv); t('ESSAI 00', 321, yv);
    t('Pax', 379, yv); t('AAA/BBB', 410, yv); t(o.date, 509, yv);
    for (let i = 0; i < 20; i++) t(`Ligne fictive ${i} masse ${1000 + i * 37 + (o.revision || 0)}`, 60, 700 - i * 14, 7);
  }
  return d.save();
}
module.exports = { fabriquerWb };
