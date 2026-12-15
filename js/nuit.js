// v1.18 (F82) : temps de nuit et atterrissages de nuit, calculés EXACTEMENT comme l'appli Carnet de vol (règle R207) :
// il fait nuit de 30 min après le coucher du Soleil jusqu'à 30 min avant son lever (coucher / lever : centre du
// Soleil à −0,833°). Un instant est de nuit si le Soleil est sous −0,833° à la fois 30 min avant et 30 min après, au
// même lieu. Temps de nuit : minute par minute (milieu de chaque minute) entre les heures bloc RÉELLES, à la position
// interpolée sur le grand cercle départ → arrivée ; arrondi au dixième comme le carnet papier (reste de 0 à 2 min
// en dessous, de 3 à 5 au-dessus), plafonné au temps bloc. Atterrissage de nuit : heure bloc arrivée, au terrain
// d'arrivée. Fonctions recopiées du Carnet (js/nuit.js, js/temps.js) : ne pas les modifier sans lui.
import { instantsUtc } from './fuseaux.js';

const RAD = Math.PI / 180;

// Hauteur du Soleil (degrés) à un instant (ms UTC) et un lieu. Précision ~0,01°.
export function hauteurSoleil(ms, lat, lon) {
  const n = ms / 86400000 + 2440587.5 - 2451545.0; // jours depuis J2000
  const L = (280.460 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * RAD;
  const lambda = (L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD;
  const eps = (23.439 - 0.0000004 * n) * RAD;
  const ad = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const tsmg = ((280.46061837 + 360.98564736629 * n) % 360) * RAD;
  const ah = tsmg + lon * RAD - ad;
  const phi = lat * RAD;
  const s = Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ah);
  return Math.asin(Math.max(-1, Math.min(1, s))) / RAD;
}

export const HAUTEUR_COUCHER = -0.833, DECALAGE_NUIT_MIN = 30;
export const estNuit = (ms, lat, lon) => hauteurSoleil(ms - DECALAGE_NUIT_MIN * 60000, lat, lon) < HAUTEUR_COUCHER
  && hauteurSoleil(ms + DECALAGE_NUIT_MIN * 60000, lat, lon) < HAUTEUR_COUCHER;

// Point à la fraction f (0..1) de l'arc de grand cercle entre a et b ({lat, lon})
export function interpoler(a, b, f) {
  const p1 = a.lat * RAD, l1 = a.lon * RAD, p2 = b.lat * RAD, l2 = b.lon * RAD;
  const d = 2 * Math.asin(Math.sqrt(Math.sin((p2 - p1) / 2) ** 2
    + Math.cos(p1) * Math.cos(p2) * Math.sin((l2 - l1) / 2) ** 2));
  if (d < 1e-9) return { lat: a.lat, lon: a.lon };
  const A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
  const x = A * Math.cos(p1) * Math.cos(l1) + B * Math.cos(p2) * Math.cos(l2);
  const y = A * Math.cos(p1) * Math.sin(l1) + B * Math.cos(p2) * Math.sin(l2);
  const z = A * Math.sin(p1) + B * Math.sin(p2);
  return { lat: Math.atan2(z, Math.hypot(x, y)) / RAD, lon: Math.atan2(y, x) / RAD };
}

// Minutes de nuit d'un vol : départ à debutMs, durée en minutes, points = terrains dans l'ordre
// (départ, escales, arrivée). Le temps est réparti sur les tronçons selon leur longueur.
export function minutesDeNuit(debutMs, duree, points) {
  if (!duree || !points.length) return 0;
  const legs = [];
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    const d = Math.hypot(b.lat - a.lat, (b.lon - a.lon) * Math.cos(((a.lat + b.lat) / 2) * RAD));
    legs.push({ a, b, d });
    total += d;
  }
  const position = (f) => {
    if (!legs.length || total === 0) return points[0];
    let reste = f * total;
    for (const l of legs) {
      if (reste <= l.d || l === legs[legs.length - 1]) return interpoler(l.a, l.b, l.d ? Math.min(1, reste / l.d) : 0);
      reste -= l.d;
    }
    return points[points.length - 1];
  };
  let nuit = 0;
  for (let i = 0; i < duree; i++) {
    const p = position((i + 0.5) / duree);
    if (estNuit(debutMs + (i + 0.5) * 60000, p.lat, p.lon)) nuit++;
  }
  return nuit;
}

// arrondi au dixième d'heure (multiple de 6 min), comme le carnet papier : reste de 0 à 2 min -> en dessous,
// de 3 à 5 min -> au-dessus (0h14 -> 0h12, 0h15 -> 0h18, 0h02 -> 0h00)
export function arrondiDixieme(minutes) {
  const m = Math.max(0, Math.round(Number(minutes) || 0)), r = m % 6;
  return m - r + (r >= 3 ? 6 : 0);
}

// ---------- Terrains (ressources/terrains.txt : même table que le Carnet, coordonnées seulement) ----------
let table = null;
let chargement = null;
export function chargerTerrains(url = 'ressources/terrains.txt') {
  if (table) return Promise.resolve(table);
  if (!chargement) {
    chargement = fetch(url).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.text(); }).then((t) => {
      const m = new Map();
      let zones = [];
      for (const l of t.split('\n')) {
        if (l.startsWith('#Z ')) { zones = l.slice(3).trim().split(' '); continue; } // v1.28 (F103) : fuseaux horaires
        const [c, la, lo, z] = l.split(' ');
        if (c && lo !== undefined) m.set(c, { lat: +la / 1000, lon: +lo / 1000, tz: z !== undefined && z !== '' ? zones[+z] || null : null });
      }
      table = m;
      return m;
    }).catch((e) => { chargement = null; throw e; });
  }
  return chargement;
}
export const terrainsPrets = () => !!table;
// v1.28 (F103) : heures bloc tapées en LOC → UTC (même règle que le Carnet) ; null si un terrain (ou son fuseau) est inconnu
export function heuresUtc(f) {
  const a = terrain(f.dep), b = terrain(f.arr);
  if (!a || !b || !a.tz || !b.tz) return null;
  return instantsUtc(f.date, f.blocDep, f.blocArr, a.tz, b.tz);
}
export const terrain = (code) => (table && table.get(String(code || '').trim().toUpperCase())) || null;

// Une étape (date « JJ/MM/AAAA » UTC du départ, heures bloc « HHMM » UTC) : null si les heures RÉELLES manquent ;
// sinon { bloc, nuit (minutes, multiple de 6), attNuit, inconnu } ; terrain inconnu : pas de calcul (comme le Carnet :
// nuit 0, atterrissage compté de jour).
// v1.28 (F103) : loc = heures tapées en heure locale : converties en UTC (fuseau de chaque terrain) avant le calcul ;
// terrain inconnu (ou sans fuseau) : pas de calcul.
export function nuitEtape(f, loc = false) {
  const d = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((f && f.date) || '');
  if (!d || !/^\d{4}$/.test(f.blocDep || '') || !/^\d{4}$/.test(f.blocArr || '')) return null;
  const h = (v) => +v.slice(0, 2) * 60 + +v.slice(2);
  if (h(f.blocDep) > 1439 || h(f.blocArr) > 1439 || +f.blocDep.slice(2) > 59 || +f.blocArr.slice(2) > 59) return null;
  let ma = Date.UTC(+d[3], +d[2] - 1, +d[1]) + h(f.blocDep) * 60000;
  let mb = Date.UTC(+d[3], +d[2] - 1, +d[1]) + h(f.blocArr) * 60000;
  if (loc) {
    const u = heuresUtc(f);
    if (!u) return { bloc: 0, nuit: 0, attNuit: false, inconnu: true };
    ({ ma, mb } = u);
  }
  while (mb <= ma) mb += 864e5; // arrivée le lendemain
  if (mb - ma > 864e5) mb -= 864e5;
  const bloc = Math.round((mb - ma) / 60000);
  const a = terrain(f.dep), b = terrain(f.arr);
  if (!a || !b) return { bloc, nuit: 0, attNuit: false, inconnu: true };
  return { bloc, nuit: Math.min(arrondiDixieme(minutesDeNuit(ma, bloc, [a, b])), bloc), attNuit: estNuit(mb, b.lat, b.lon), inconnu: false };
}
export const texteNuit = (minutes) => (minutes / 60).toFixed(1);
