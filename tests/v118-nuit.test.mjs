// v1.18 (F82) : temps de nuit et atterrissage de nuit de la Fiche comparés au code du Carnet de vol (LU seulement).
// Terrains et dates FICTIFS (codes XAAA / XBBB, coordonnées choisies). Le dossier du Carnet est donné par la variable
// d'environnement CARNET_DIR (dossier contenant js/nuit.js et js/temps.js) ; sans elle, seule la Fiche est vérifiée
// contre les valeurs attendues ci-dessous (obtenues avec le code du Carnet).
// Lancement (node de Linux) : CARNET_DIR="<dossier du Carnet>" node tests/v118-nuit.test.mjs
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TERRAINS = 'XAAA 45000 3000\nXBBB 44000 -1000\n';
globalThis.fetch = async () => ({ ok: true, text: async () => TERRAINS });
const f = await import(pathToFileURL(path.join(RACINE, 'js', 'nuit.js')));
await f.chargerTerrains();
const T = { XAAA: { lat: 45, lon: 3 }, XBBB: { lat: 44, lon: -1 } };

const CAS = [
  // nom, date, départ, arrivée, bloc départ, bloc arrivée, attendu { nuit (min), att. de nuit }
  ['jour', '28/11/2030', 'XAAA', 'XBBB', '1000', '1050', { nuit: 0, att: false }],
  ['coucher', '28/11/2030', 'XAAA', 'XBBB', '1630', '1730', { nuit: 48, att: true }],
  ['nuit', '28/11/2030', 'XBBB', 'XAAA', '1900', '1950', { nuit: 48, att: true }],
  ['minuit', '28/11/2030', 'XBBB', 'XAAA', '2340', '0030', { nuit: 48, att: true }],
];
let ko = 0;
let carnet = null;
if (process.env.CARNET_DIR) {
  const C = process.env.CARNET_DIR;
  carnet = { n: await import(pathToFileURL(path.join(C, 'js', 'nuit.js'))), t: await import(pathToFileURL(path.join(C, 'js', 'temps.js'))) };
} else console.log('(CARNET_DIR absent : comparaison au code du Carnet sautée)');

for (const [nom, date, dep, arr, hd, ha, attendu] of CAS) {
  const fi = f.nuitEtape({ date, dep, arr, blocDep: hd, blocArr: ha });
  let ref = attendu || null;
  if (carnet) {
    const [j, m, a] = date.split('/');
    const iso = `${a}-${m}-${j}`;
    const ma = carnet.t.instantUTC(iso, `${hd.slice(0, 2)}:${hd.slice(2)}`);
    let mb = carnet.t.instantUTC(iso, `${ha.slice(0, 2)}:${ha.slice(2)}`);
    while (mb <= ma) mb += 864e5;
    const bloc = Math.round((mb - ma) / 60000);
    const nuit = Math.min(carnet.t.arrondiDixieme(carnet.n.minutesDeNuit(ma, bloc, [T[dep], T[arr]])), bloc);
    const r = carnet.n.repartitionAtterrissages(1, carnet.n.estNuit(ma, T[dep].lat, T[dep].lon), carnet.n.estNuit(mb, T[arr].lat, T[arr].lon));
    ref = { nuit, att: r.nuit === 1 };
  }
  const ok = !ref || (fi.nuit === ref.nuit && !!fi.attNuit === ref.att);
  if (!ok) ko++;
  console.log(`${ok ? 'OK' : 'KO'}  ${nom} ${dep}→${arr} ${hd}-${ha} : Fiche nuit ${fi.nuit} min (${f.texteNuit(fi.nuit)}), att. nuit ${!!fi.attNuit}`
    + (ref ? ` | Carnet nuit ${ref.nuit} min, att. nuit ${ref.att}` : ''));
}
// Terrain inconnu : pas de calcul
const inc = f.nuitEtape({ date: '28/11/2030', dep: 'XAAA', arr: 'XZZZ', blocDep: '1000', blocArr: '1050' });
const okInc = inc && inc.inconnu === true;
if (!okInc) ko++;
console.log(`${okInc ? 'OK' : 'KO'}  terrain inconnu → « ? » : ${JSON.stringify(inc)}`);
console.log(ko ? `${ko} ÉCHEC(S)` : 'TOUT OK');
process.exit(ko ? 1 : 0);
