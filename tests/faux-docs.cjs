// Fabrique de FAUX PDF FLYOPS (confirmation de vol) et FUEL (ordre de carburant), de même structure que les vrais.
// Tout est inventé : fournisseur, numéros, immatriculation, dates (2030), OACI. Aucune donnée réelle.
// Les fonctions ne dépendent que de PDFLib (passé en argument) : utilisables dans Node et, via toString(), dans une page.

// o = { book: 'Z.30.03.999.0', version: 1, vols: [{ date: '10-03-30', dep, etd: '15:00', eta: '16:30', arr, dateArr }] }
async function fabriquerFlyops(PDFLib, o) {
  const { PDFDocument, StandardFonts } = PDFLib;
  const d = await PDFDocument.create();
  const f = await d.embedFont(StandardFonts.Helvetica);
  const g = await d.embedFont(StandardFonts.HelveticaBold);
  const t = (p, s, x, y, gras = false, taille = 9) => p.drawText(s, { x, y, size: taille, font: gras ? g : f });
  const p = d.addPage([595.92, 841.92]);
  t(p, '01-03-30 09:00 UTC', 476.4, 793.9);
  t(p, 'FLIGHT CONFIRMATION', 42, 715.9, true, 14);
  t(p, 'Book number:', 42, 694.2); t(p, o.book, 116, 694.2);
  t(p, 'Operator:', 42, 680); t(p, 'EXPLOITANT FICTIF', 116, 680);
  t(p, 'Version:', 42, 665.7); t(p, `V${o.version}`, 86.5, 665.7);
  t(p, 'SCHEDULE (all times in UTC)', 42, 631.2, true, 11);
  [['DOF', 60], ['DEP', 109.2], ['ETD', 151.4], ['ETA', 193], ['ARR', 233.9], ['DOF', 282.5], ['EET', 330], ['CREW', 379.5], ['PAX', 423.9], ['CARGO (KG)', 459.2], ['FREIGHT', 532.6]]
    .forEach(([s, x]) => t(p, s, x, 601.9, true));
  let y = 572.7;
  for (const v of o.vols) {
    t(p, v.date, 51, y); t(p, v.dep, 106, y); t(p, v.etd, 148.6, y); t(p, v.eta, 189.6, y); t(p, v.arr, 231.8, y);
    t(p, v.dateArr || v.date, 273.5, y); t(p, '01:00', 333.3, y); t(p, '4', 390.4, y); t(p, 'NIL', 426.3, y); t(p, 'NIL', 480.6, y); t(p, 'NIL', 546, y);
    y -= 22.3;
  }
  t(p, 'REQUESTED SERVICES', 42, y - 20, true, 11);
  t(p, 'Arrival', 42, y - 60); t(p, `: ${o.vols[0].date} ${o.vols[0].eta} UTC`, 73.1, y - 60);
  // Page suivante : services d'escale (dates et heures répétées, à ignorer)
  const p2 = d.addPage([595.92, 841.92]);
  t(p2, '01-03-30 09:00 UTC', 476.4, 793.9);
  t(p2, 'HANDLING', 42, 700, true, 11);
  t(p2, `${o.vols[0].date}`, 51, 680); t(p2, 'COLD MEAL', 120, 680);
  return d.save();
}

// Ordre de carburant. o = { oaci, nom: 'VILLE FICTIVE', eta: 'March 10, 2030 1630' | '', etd: '…' | '', suivante: 'QQQQ',
//   enteteUs: '3/11/2030' (date américaine dans l'en-tête, comme les « Order »),
//   modele: 1 (« Please release JET FUEL », ETD sur la ligne sous ETA) | 2 (autre fournisseur, autre mise en page) }
async function fabriquerFuel(PDFLib, o) {
  const { PDFDocument, StandardFonts } = PDFLib;
  const d = await PDFDocument.create();
  const f = await d.embedFont(StandardFonts.Helvetica);
  const t = (p, s, x, y, taille = 10) => p.drawText(s, { x, y, size: taille, font: f });
  const p = d.addPage([612, 792]);
  if ((o.modele || 1) === 1) {
    t(p, 'Order 000001', 454.8, 738);
    // v1.13 (F48) : fichier « Order-XXXX.pdf » : date américaine dans l'en-tête (mois/jour), jamais lue.
    t(p, `ESSAI - New FO000001 for ${o.oaci}${o.enteteUs ? ` - ETA ${o.enteteUs}` : ''} - A/C #FAKE1`, 99.3, 680.9);
    t(p, 'FUELER:', 65, 642.9); t(p, 'FOURNISSEUR FICTIF', 119, 642.9); t(p, 'FROM:', 308, 642.9); t(p, 'FUEL OPS', 389, 642.9);
    t(p, 'Please release JET FUEL for the following customer on the:', 65, 484.9);
    t(p, 'CUSTOMER:', 65, 432.9); t(p, 'CLIENT FICTIF 00000', 173, 432.9);
    t(p, 'LOCATION:', 65, 416.9); t(p, `${o.nom || 'Ville Fictive'} - ${(o.nom || 'Ville Fictive').toUpperCase()} - ${o.oaci}`, 173, 416.9);
    t(p, 'A/C REGISTRY:', 65, 402.9); t(p, 'FAKE1', 173, 402.9);
    t(p, 'NEXT DESTINATION:', 65, 360.9); t(p, `AUTRE VILLE - AUTRE VILLE - ${o.suivante || 'ZZZZ'}`, 173, 360.9);
    t(p, 'QUANTITY:', 65, 332.9); t(p, 'As Requested.', 173, 332.9);
    t(p, 'SCHEDULE:', 65, 318.9);
    let y = 318.9;
    if (o.eta) { t(p, `ETA: ${o.eta} - GMT`, 173, y); y -= 14; }
    if (o.etd) { t(p, `ETD: ${o.etd} - GMT`, 173, y); y -= 14; }
    t(p, 'FLIGHT NUMBER:', 65, y); t(p, 'ESSAI 00', 173, y);
    t(p, 'Regards, FUEL OPS', 36, 121.9);
  } else {
    t(p, 'AUTRE FOURNISSEUR FICTIF - FUEL RELEASE', 60, 730, 14);
    t(p, 'Please release Jet A-1 fuel to the aircraft below.', 60, 690);
    t(p, 'Location : ', 60, 650); t(p, `${o.oaci} / ${o.nom || 'Ville Fictive'}`, 140, 650);
    t(p, 'Schedule', 60, 620);
    if (o.eta) t(p, `ETA : ${o.eta} UTC`, 140, 620);
    if (o.etd) t(p, `ETD : ${o.etd} UTC`, 140, 606);
  }
  return d.save();
}

module.exports = { fabriquerFlyops, fabriquerFuel };
