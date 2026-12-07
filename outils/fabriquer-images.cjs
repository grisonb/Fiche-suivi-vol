// Fabrique img/fond-fiche.png (moitié haute de la page 1 du modèle, zone de la fiche)
// et les icônes PNG (coins carrés : l'iPad arrondit lui-même) à partir de icones/app-1024.png.
// Lancer avec : outils/nodew.sh outils/fabriquer-images.cjs [image-source-1024.png]
// Avec une image source : elle est réencodée dans icones/app-1024.png (sans métadonnées) avant de fabriquer les tailles.
const fs = require('node:fs');
const path = require('node:path');
const { webkit, demarrerServeur, RACINE } = require('../tests/commun.cjs');

const ECHELLE = 3; // 827 unités → 2481 px
(async () => {
  const srv = await demarrerServeur();
  const base = `http://127.0.0.1:${srv.address().port}/`;
  const nav = await webkit.launch();
  const pg = await nav.newPage();
  await pg.goto(base + 'tests/rendu.html');
  await pg.waitForFunction(() => window.rendre);
  const b64 = fs.readFileSync(path.join(RACINE, 'modele/modele.pdf')).toString('base64');
  const url = await pg.evaluate(async ([b, e]) => {
    const pleine = await window.rendre(b, 1, e);
    const img = new Image(); img.src = pleine; await img.decode();
    const c = document.createElement('canvas');
    c.width = 827 * (e / (827 / 595.32)) | 0; c.height = Math.round(630 * c.width / 827);
    c.getContext('2d').drawImage(img, 0, 0);
    return c.toDataURL('image/png');
  }, [b64, ECHELLE * 827 / 595.32]);
  fs.writeFileSync(path.join(RACINE, 'img/fond-fiche.png'), Buffer.from(url.split(',')[1], 'base64'));
  console.log('img/fond-fiche.png');

  const SOURCE = path.join(RACINE, 'icones/app-1024.png');
  const entree = process.argv[2] ? fs.readFileSync(process.argv[2]) : fs.readFileSync(SOURCE);
  // Réduction par moitiés successives (lissage « high ») : l'image reste nette en petit.
  const tailles = await pg.evaluate(async ([b64, liste]) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const reduire = (t) => {
      let src = img, w = img.width;
      while (w / 2 >= t) {
        const c = document.createElement('canvas'); c.width = c.height = Math.round(w / 2);
        const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height);
        src = c; w = c.width;
      }
      const c = document.createElement('canvas'); c.width = c.height = t;
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, t, t);
      return c.toDataURL('image/png');
    };
    const out = {};
    for (const t of liste) out[t] = reduire(t);
    return out;
  }, [entree.toString('base64'), [1024, 512, 192, 180, 32]]);
  for (const [t, url] of Object.entries(tailles)) {
    if (+t === 1024 && !process.argv[2]) continue;
    fs.writeFileSync(path.join(RACINE, `icones/app-${t}.png`), Buffer.from(url.split(',')[1], 'base64'));
    console.log(`icones/app-${t}.png`);
  }
  await nav.close(); srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
