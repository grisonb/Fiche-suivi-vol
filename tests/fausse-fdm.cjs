// Fabrique une FAUSSE fiche de mission (FDM) PDF, de même structure que les vraies (titre « FICHE DE MISSION
// PREVISIONNELLE N° … », « Date du Vol: », « Indicatif : », sections Déroulement / Equipage / Service d'appartenance /
// Observations / Traitement, puis une page « Manifeste de vol étape N » par étape). Tout le contenu est inventé :
// organisme, numéros, dates (2030), OACI, trigrammes. Aucune donnée réelle.
// La fonction ne dépend que de PDFLib (passé en argument) : utilisable dans Node et, via toString(), dans une page.
// o = { numero: '00912/2030', date: '05/03/2030', indicatif: '' | 'MILAN 5H',
//       colonnes: ['CDB', 'PIL', 'PNC', 'PNC'] (défaut),
//       etapes: [{ equipage: ['ABC', 'DEF', '', 'JKL'] (défaut : QQQ, pil, RRR, SSS), dep, arr, depart: '07:00', arrivee: '08:00', pil, obs: '' | ['ligne 1', 'ligne 2'] }] }
async function fabriquerFdm(PDFLib, o) {
  const { PDFDocument, StandardFonts } = PDFLib;
  const d = await PDFDocument.create();
  const f = await d.embedFont(StandardFonts.Helvetica);
  const g = await d.embedFont(StandardFonts.HelveticaBold);
  const page = () => {
    const p = d.addPage([595.28, 841.89]);
    p.drawText('SERVICE FICTIF DES ESSAIS', { x: 230, y: 797, size: 11, font: g });
    p.drawText('Base fictive, adresse inventee', { x: 200, y: 785.6, size: 9, font: f });
    return p;
  };
  const t = (p, s, x, y, gras = false, taille = 9) => p.drawText(s, { x, y, size: taille, font: gras ? g : f });
  const p1 = page();
  t(p1, `FICHE DE MISSION PREVISIONNELLE N° ${o.numero}`, 83, 754.9, true, 14);
  t(p1, 'BASE FICTIVE / PC ESSAIS', 53, 707.1);
  t(p1, `Date du Vol: ${o.date}`, 357, 707.1);
  t(p1, 'TEL : 00 00 00 00 00', 99, 692.9);
  t(p1, 'Indicatif :', 389.6, 692.9);
  if (o.indicatif) t(p1, o.indicatif, 440, 692.9);
  let y = 650.4;
  t(p1, 'Déroulement de la Mission:', 31, y, true);
  y -= 18.7;
  [['N°', 35.6], ['Départ', 62], ['Date', 107], ['Heure', 148], ['Dest', 192], ['Heure', 233], ['Tps', 268], ['Pax', 289], ['Fret', 321], ['Obs', 405]].forEach(([s, x]) => t(p1, s, x, y));
  y -= 14.1;
  [['OACI', 63.5], ['(UTC)', 105], ['(UTC)', 148], ['OACI', 191], ['(UTC)', 233], ['Vol', 268.5], ['(Kg)', 320]].forEach(([s, x]) => t(p1, s, x, y));
  for (const [i, e] of o.etapes.entries()) {
    y -= 14.2;
    t(p1, `Etape${i + 1}`, 29.5, y); t(p1, e.dep, 63, y); t(p1, o.date, 98.4, y); t(p1, `${e.depart}:00`, 144, y);
    t(p1, e.arr, 191, y); t(p1, `${e.arrivee}:00`, 229, y); t(p1, '1.0', 268.7, y); t(p1, '0', 292.4, y); t(p1, '9.9.9 - ESSAI', 476.6, y);
  }
  y -= 29.5;
  t(p1, 'Equipage:', 31, y, true);
  y -= 18.7;
  const colonnes = o.colonnes || ['CDB', 'PIL', 'PNC', 'PNC'];
  const xs = [73, 125.9, 175.1, 226.1, 277];
  t(p1, 'N°', 37.7, y); colonnes.forEach((s, k) => t(p1, s, xs[k], y));
  for (const [i, e] of o.etapes.entries()) {
    y -= 14.2;
    t(p1, `Etape${i + 1}`, 31.6, y); (e.equipage || ['QQQ', e.pil, 'RRR', 'SSS']).forEach((s, k) => { if (s) t(p1, s, xs[k] - 0.5, y); });
  }
  y -= 29.5;
  t(p1, "Service d'appartenance:", 31, y, true);
  y -= 18.6;
  [['N°', 37.7], ['PAX', 175.4], ['FRET', 428.7]].forEach(([s, x]) => t(p1, s, x, y));
  y -= 29.6;
  t(p1, 'Observations:', 31, y, true);
  y -= 18.6;
  t(p1, 'N°', 37.1, y); t(p1, 'Détails', 298.6, y);
  for (const [i, e] of o.etapes.entries()) {
    y -= 14.2;
    t(p1, `Etape${i + 1}`, 31, y);
    const lignes = Array.isArray(e.obs) ? e.obs : e.obs ? [e.obs] : [];
    lignes.forEach((l, k) => t(p1, l, 260, y - k * 11));
    y -= 14.1;
  }
  y -= 29.5;
  t(p1, "Traitement de l'opération:", 31, y, true);
  y -= 18.7;
  t(p1, 'Création / Trig', 73, y); t(p1, 'Le 01/03/2030 à 09:00:00 par ZZZ', 174, y);
  t(p1, 'Page 1', 183, 25.9);
  // Pages de manifestes : rien à lire, mais elles répètent départs, arrivées et heures (le lecteur doit les ignorer).
  for (const [i, e] of o.etapes.entries()) {
    const p = page();
    t(p, `Manifeste de vol étape ${i + 1}`, 185, 754.3, true, 12);
    t(p, 'Provenance', 129, 735.4); t(p, 'Destination', 386, 735.4);
    t(p, `VILLE(${e.dep})`, 125, 721.3); t(p, `VILLE(${e.arr})`, 381, 721.3);
    t(p, `Le ${o.date}`, 124, 707.1);
    t(p, 'Passager:', 31, 650.4, true); t(p, 'Pas de passager', 246, 602.2);
    t(p, 'Fret:', 31, 545.5, true); t(p, 'Pas de fret', 259, 497.3);
    t(p, 'Etape1', 31, 450); // piège : une étiquette « EtapeN » hors des tableaux de la page 1
    t(p, `Page ${i + 2}`, 183, 25.9);
  }
  return d.save();
}

module.exports = { fabriquerFdm };
