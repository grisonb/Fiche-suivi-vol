// v1.13 : FAUX PDF « GENERAL DECLARATION » (GENDEC) et « CREW MANIFEST » (CREW), de même structure que les vrais :
// une page par étape. Tout est inventé : noms, numéros de passeport, dates de naissance, villes, OACI (PPPP, QQQQ…),
// dates (2030). Aucune donnée réelle. Le pied de page dit « GenDec » sur les DEUX types (il ne doit jamais servir).
// Les fonctions ne dépendent que de PDFLib (passé en argument) : utilisables dans Node et, via toString(), dans une page.

// pages : [{ date: '11/03/2030', dep: 'PPPP', villeDep: 'VILLE UN', arr: 'QQQQ', villeArr: 'VILLE DEUX' }]
async function fabriquerGendec(PDFLib, pages) {
  const { PDFDocument, StandardFonts } = PDFLib;
  const d = await PDFDocument.create();
  const f = await d.embedFont(StandardFonts.Helvetica);
  const g = await d.embedFont(StandardFonts.HelveticaBold);
  const t = (p, s, x, y, gras = false, taille = 10) => p.drawText(s, { x, y, size: taille, font: gras ? g : f });
  pages.forEach((v, i) => {
    const p = d.addPage([595.92, 841.92]);
    t(p, 'GENERAL DECLARATION - ICAO Annex 9', 150, 790, true, 14);
    t(p, '(Outward/Inward)', 240, 772);
    t(p, 'Operator ......EXPLOITANT FICTIF', 50, 740);
    t(p, 'Marks of Nationality and Registration ......F-ZZZZ', 50, 722);
    t(p, 'Flight No. ......ESSAI 0' + (i + 1), 330, 722);
    t(p, `Date (DD/MM/YYYY)...${v.date}`, 50, 704);
    t(p, `Departure from .....${v.villeDep || 'VILLE FICTIVE'}(${v.dep})`, 50, 686);
    t(p, `Arrival at .......${v.villeArr || 'AUTRE VILLE'}(${v.arr})`, 330, 686);
    t(p, 'Total number of crew', 50, 650, true);
    t(p, 'DUPONT Fictif (Captain)', 50, 632);
    t(p, 'DURAND Imaginaire (Cabin Crew)', 50, 616);
    t(p, `Page marquee ${i + 1}`, 50, 580);
    t(p, 'GenDec', 270, 30, false, 8);
  });
  return d.save();
}

// pages : [{ date, dep, villeDep, arr, villeArr, reference: '00999/2030' }]
async function fabriquerCrew(PDFLib, pages) {
  const { PDFDocument, StandardFonts } = PDFLib;
  const d = await PDFDocument.create();
  const f = await d.embedFont(StandardFonts.Helvetica);
  const g = await d.embedFont(StandardFonts.HelveticaBold);
  const t = (p, s, x, y, gras = false, taille = 10) => p.drawText(s, { x, y, size: taille, font: gras ? g : f });
  pages.forEach((v, i) => {
    const p = d.addPage([841.92, 595.92]);
    t(p, 'CREW MANIFEST', 340, 560, true, 16);
    t(p, `Date of flight (Day/Month/Year) ${v.date}`, 40, 530);
    t(p, `Departure from ${v.villeDep || 'VILLE FICTIVE'}(${v.dep})`, 40, 512);
    t(p, `Arrival at ${v.villeArr || 'AUTRE VILLE'}(${v.arr})`, 420, 512);
    t(p, `Reference ${v.reference || '00999/2030'}`, 620, 530);
    [['Surname', 40], ['Given names', 160], ['Date of birth', 300], ['Passport', 420], ['Function', 560]].forEach(([s, x]) => t(p, s, x, 480, true));
    t(p, 'DUPONT', 40, 462); t(p, 'Fictif', 160, 462); t(p, '01/01/1990', 300, 462); t(p, 'XX0000001', 420, 462); t(p, 'Captain', 560, 462);
    t(p, 'DURAND', 40, 446); t(p, 'Imaginaire', 160, 446); t(p, '02/02/1991', 300, 446); t(p, 'XX0000002', 420, 446); t(p, 'Cabin Crew', 560, 446);
    t(p, `Page marquee ${i + 1}`, 40, 400);
    t(p, 'GenDec', 400, 20, false, 8);
  });
  return d.save();
}

module.exports = { fabriquerGendec, fabriquerCrew };
