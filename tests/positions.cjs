// Mesure des positions sur le PDF : pour chaque champ, écart entre le texte et le bord de sa case
// (rendu de la fiche remplie comparé au modèle vide). Utilisé par app.test.cjs et positions.test.cjs.
// La page doit contenir dans IndexedDB une fiche complète (avec fuelDep).
const fs = require('node:fs');
const path = require('node:path');

async function mesurerPositions(pg, { vrai, echec, fichier }) {
  const ECH = 3;
  let ko = 0;
  const mesures = await pg.evaluate(async ([ECH]) => {
    const fiche = await import('./js/fiche.js');
    const imp = await import('./js/impression.js');
    const pol = await import('./js/polices.js');
    const lire = async (c) => new Uint8Array(await (await fetch(c)).arrayBuffer());
    const tous = await new Promise((ok) => { const r = indexedDB.open('fiche-suivi-vol'); r.onsuccess = () => { const q = r.result.transaction('fiches').objectStore('fiches').getAll(); q.onsuccess = () => ok(q.result); }; });
    const pleine = tous.find((f) => f.fuelDep);
    const vide = { id: 'vide' };
    const modele = await lire('modele/modele.pdf');
    const rendre = async (f) => {
      const oct = await imp.genererPdf({ PDFLib: window.PDFLib, fontkit: window.fontkit, modele, fiches: [{ ...f, notes: [] }], lireOctets: lire });
      const pdfjs = await import('./vendor/pdf.min.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.mjs';
      const d = await pdfjs.getDocument({ data: oct }).promise;
      const p = await d.getPage(1);
      const vp = p.getViewport({ scale: ECH });
      const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      await p.render({ canvasContext: x, viewport: vp }).promise;
      return x.getImageData(0, 0, c.width, c.height);
    };
    const A = await rendre(pleine), B = await rendre(vide);
    const W = A.width;
    const pxU = ECH * imp.K * fiche.S; // pixels par unité 827
    const px = (img, x, y) => { const i = (y * W + x) * 4; return [img.data[i], img.data[i + 1], img.data[i + 2]]; };
    const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
    const groupes = {};
    for (const t of fiche.textesFiche(pleine)) if (!t.fixe) (groupes[t.cle] = groupes[t.cle] || []).push(t);
    const sansCase = ['altCode', 'altDist', 'altFuel', 'pax'];
    const res = [];
    for (const [cle, ts] of Object.entries(groupes)) {
      let x0 = Math.floor(Math.min(...ts.map((t) => t.x)) * pxU) - 4, x1 = Math.ceil(Math.max(...ts.map((t) => t.x + t.largeur)) * pxU) + 4;
      if (cle === 'delta') { x0 = Math.floor(320 * pxU); x1 = Math.ceil(480 * pxU); } // triangle Δ compris
      const y0 = Math.floor(Math.min(...ts.map((t) => t.y - t.taille * 1.05 / fiche.S)) * pxU), y1 = Math.ceil(Math.max(...ts.map((t) => t.y + t.taille * 0.3 / fiche.S)) * pxU);
      let it = 1e9, ib = -1, il = 1e9, ir = -1;
      for (let y = Math.max(0, y0); y <= y1; y++) for (let x = Math.max(0, x0); x <= x1; x++) {
        if (dist(px(A, x, y), px(B, x, y)) > 90) { it = Math.min(it, y); ib = Math.max(ib, y); il = Math.min(il, x); ir = Math.max(ir, x); }
      }
      if (ib < 0) { res.push({ cle, erreur: 'texte introuvable' }); continue; }
      // Bord de la case sur le modèle vide : trait (≥ 12 px de long) de couleur nettement différente du fond de la case.
      const cy = Math.round((it + ib) / 2), cx = Math.round((il + ir) / 2);
      // Colonnes de mesure : sous le texte lui-même. Pour un champ en deux morceaux (heures | minutes), pas au milieu,
      // où le modèle imprime un petit « H » ou un point qui serait pris pour le bord de la case.
      const colonnes = ts.length > 1
        ? ts.map((t) => Math.round((t.x + t.largeur / 2) * pxU))
        : [il + Math.round((ir - il) * 0.25), cx, il + Math.round((ir - il) * 0.75)];
      const fondCase = px(B, Math.max(0, il - 2), cy);
      // trait = au moins 10 pixels sombres sur 17 le long du trait (bande de 3 pixels : bords courbes des ovales)
      const sombre = (x, y) => x >= 0 && y >= 0 && x < W && y < A.height && dist(px(B, x, y), fondCase) >= 150;
      const estBord = (x, y, horiz) => {
        if (!sombre(x, y)) return false;
        let n = 0;
        for (let k = -8; k <= 8; k++) {
          const ok = horiz ? (sombre(x + k, y - 1) || sombre(x + k, y) || sombre(x + k, y + 1)) : (sombre(x - 1, y + k) || sombre(x, y + k) || sombre(x + 1, y + k));
          if (ok) n++;
        }
        return n >= 10;
      };
      let hautBord = -1, basBord = -1;
      const hauts = [], bas = [];
      for (const x of colonnes) {
        let h = -1, b = -1;
        for (let y = it - 1; y > it - 200 && y > 0; y--) if (estBord(x, y, true)) { h = y; break; }
        for (let y = ib + 1; y < ib + 200 && y < A.height - 1; y++) if (estBord(x, y, true)) { b = y; break; }
        if (h >= 0) hauts.push(h); if (b >= 0) bas.push(b);
      }
      hautBord = hauts.length ? Math.max(...hauts) : -1;
      basBord = bas.length ? Math.min(...bas) : -1;
      let gaucheBord = -1, droiteBord = -1;
      for (let x = il - 1; x > il - 400 && x > 0; x--) if (estBord(x, cy, false)) { gaucheBord = x; break; }
      for (let x = ir + 1; x < ir + 400 && x < W - 1; x++) if (estBord(x, cy, false)) { droiteBord = x; break; }
      const u = (v) => +(v / pxU).toFixed(1);
      res.push({
        cle, sansCase: sansCase.includes(cle),
        encre: [u(il), u(it), u(ir), u(ib)], centreX: u((il + ir + 1) / 2),
        ecartHaut: hautBord >= 0 ? u(it - hautBord - 1) : null, ecartBas: basBord >= 0 ? u(basBord - ib - 1) : null,
        ecartGauche: gaucheBord >= 0 ? u(il - gaucheBord - 1) : null, ecartDroite: droiteBord >= 0 ? u(droiteBord - ir - 1) : null,
      });
    }
    return res;
  }, [ECH]);
  const lignesRapport = ['Mesure des positions sur le PDF (unités 827) : écart entre le texte et le bord de sa case', 'champ ; haut ; bas ; différence haut-bas ; gauche ; droite ; verdict ; y qui centrerait'];
  const decentres = [];
  for (const m of mesures) {
    if (m.erreur) { ko++; console.log(`KO  Position ${m.cle} : ${m.erreur}`); continue; }
    if (m.cle === 'delta') {
      // « Δ -99 kg » entre la case verte du milieu et l'ovale du délestage : centré sur x = 400, sans rien toucher.
      const ok = Math.abs(m.centreX - 400) <= 1.5 && m.ecartHaut !== null && m.ecartHaut >= 2 && m.ecartBas !== null && m.ecartBas >= 2;
      lignesRapport.push(`delta ; ${m.ecartHaut} ; ${m.ecartBas} ; ${m.ecartHaut !== null && m.ecartBas !== null ? +(m.ecartHaut - m.ecartBas).toFixed(1) : '-'} ; - ; - ; ${ok ? 'centré entre la case verte et l’ovale' : 'MAL PLACÉ'} ; centre x ${m.centreX} (visé 400), encre x ${m.encre[0]} à ${m.encre[2]}`);
      vrai('Position delta (Δ) : centré sur 400, entre la case verte et l’ovale', ok, `centre x ${m.centreX}, haut ${m.ecartHaut}, bas ${m.ecartBas}`);
      continue;
    }
    if (m.cle === 'jour') {
      // « J.2 » au-dessus de la case d'étape : centré sur x = 402, sans toucher la case.
      const ok = Math.abs(m.centreX - 402) <= 1 && m.ecartBas !== null && m.ecartBas >= 2;
      lignesRapport.push(`jour ; ${m.ecartHaut} ; ${m.ecartBas} ; - ; - ; - ; ${ok ? 'centré au-dessus de la case d’étape' : 'MAL PLACÉ'} ; centre x ${m.centreX} (visé 402), encre y ${m.encre[1]} à ${m.encre[3]}`);
      vrai('Position jour (J.2) : centré sur 402, au-dessus de la case d’étape', ok, `centre x ${m.centreX}, écart à la case ${m.ecartBas}`);
      continue;
    }
    if (m.sansCase) {
      const ok = m.ecartBas !== null && m.ecartBas >= 0;
      lignesRapport.push(`${m.cle} ; ${m.ecartHaut} ; ${m.ecartBas} ; - ; ${m.ecartGauche} ; ${m.ecartDroite} ; sur la ligne (pas de case)`);
      vrai(`Position ${m.cle} : au-dessus de sa ligne`, ok, `écart bas ${m.ecartBas}`);
      continue;
    }
    const dedans = [m.ecartHaut, m.ecartBas, m.ecartGauche, m.ecartDroite].every((v) => v !== null && v >= 0);
    const diff = dedans ? +(m.ecartHaut - m.ecartBas).toFixed(1) : null;
    const hauteurCase = dedans ? m.ecartHaut + m.ecartBas + (m.encre[3] - m.encre[1]) : 0;
    const centre = dedans && Math.abs(diff) <= Math.max(4, 0.2 * hauteurCase);
    const decalage = dedans ? +((m.ecartBas - m.ecartHaut) / 2).toFixed(1) : 0;
    lignesRapport.push(`${m.cle} ; ${m.ecartHaut} ; ${m.ecartBas} ; ${diff} ; ${m.ecartGauche} ; ${m.ecartDroite} ; ${!dedans ? 'DÉBORDE' : centre ? 'centré' : 'décentré'} ; ${centre ? '' : `y ${decalage > 0 ? '+' : ''}${decalage}`}`);
    vrai(`Position ${m.cle} : ne déborde pas de sa case`, dedans, `haut ${m.ecartHaut}, bas ${m.ecartBas}, gauche ${m.ecartGauche}, droite ${m.ecartDroite}`);
    if (centre) console.log(`OK  Position ${m.cle} : centré verticalement [haut ${m.ecartHaut} / bas ${m.ecartBas}]`);
    else { decentres.push(m.cle); console.log(`--  Position ${m.cle} : DÉCENTRÉ avec les coordonnées imposées [haut ${m.ecartHaut} / bas ${m.ecartBas}] → à vérifier (centrage : y ${decalage > 0 ? '+' : ''}${decalage})`); }
  }
  fs.writeFileSync(fichier, lignesRapport.join('\n') + '\n');
  for (let i = 0; i < ko; i++) echec();
  return { decentres, lignesRapport };
}

module.exports = { mesurerPositions };
