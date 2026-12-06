// Fabrique img/fond-fiche.png (moitié haute de la page 1 du modèle, zone de la fiche)
// et les icônes PNG à partir de icones/icone.svg. Lancer avec : outils/nodew.sh outils/fabriquer-images.cjs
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

  const svg = fs.readFileSync(path.join(RACINE, 'icones/icone.svg'), 'utf8');
  for (const t of [180, 192, 512]) {
    const p = await nav.newPage({ viewport: { width: t, height: t } });
    await p.setContent(`<style>html,body{margin:0}svg{display:block;width:${t}px;height:${t}px}</style>${svg}`);
    await p.screenshot({ path: path.join(RACINE, `icones/icone-${t}.png`) });
    await p.close();
    console.log(`icones/icone-${t}.png`);
  }
  await nav.close(); srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
