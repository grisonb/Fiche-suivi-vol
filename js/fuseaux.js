// v1.28 (F103) : heure locale (LOC) d'un terrain → UTC : MÊME règle que l'appli Carnet de vol (js/fuseaux.js et
// instants() de js/ui/saisie.js du Carnet) : fuseau horaire du terrain (heure d'été comprise, Intl), départ avec le
// fuseau du terrain de départ, arrivée avec celui du terrain d'arrivée, arrivée le lendemain si besoin.
const formats = new Map();
function format(tz) {
  if (!formats.has(tz)) {
    formats.set(tz, new Intl.DateTimeFormat('en-GB', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }));
  }
  return formats.get(tz);
}
// Écart (minutes) entre l'heure locale du fuseau et UTC à un instant donné
export function decalage(ms, tz) {
  if (!tz || tz === 'UTC') return 0;
  const p = Object.fromEntries(format(tz).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const local = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return Math.round((local - Math.floor(ms / 60000) * 60000) / 60000);
}
// Local (jour J à minuit UTC en ms + minutes du jour) → instant UTC (ms) ; seconde passe : changement d'heure
export function versUTC(jourMs, minutes, tz) {
  const naif = jourMs + minutes * 60000;
  const ms = naif - decalage(naif, tz) * 60000;
  return naif - decalage(ms, tz) * 60000;
}
const deux = (n) => String(n).padStart(2, '0');
// v1.59 (F177) : heure d'un instant (ms) dans le fuseau tz (UTC par défaut), au multiple de 6 min : reste de 0 à 3 min -> en
// dessous, 4 et 5 -> au-dessus (12h03 -> 1200, 12h04 -> 1206, 23h58 -> 0000). → « HHMM »
export function heureArrondie(ms, tz = 'UTC') {
  const m = Math.floor(ms / 60000) + decalage(ms, tz), j = ((m % 1440) + 1440) % 1440, r = j % 6;
  const a = (j - r + (r > 3 ? 6 : 0)) % 1440;
  return deux(Math.floor(a / 60)) + deux(a % 60);
}
// Étape (date « JJ/MM/AAAA », heures « HHMM » tapées en LOC) → instants UTC { ma, mb } et { date, dep, arr } en UTC
// (date « JJ/MM/AAAA » du départ UTC, heures « HHMM »). null si la date ou une heure manque.
export function instantsUtc(date, hDep, hArr, tzDep, tzArr) {
  const d = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(date || '');
  const h = (v) => (/^\d{4}$/.test(v || '') && +v.slice(0, 2) < 24 && +v.slice(2) < 60 ? +v.slice(0, 2) * 60 + +v.slice(2) : null);
  const a = h(hDep), b = h(hArr);
  if (!d || a === null || b === null) return null;
  const jour = Date.UTC(+d[3], +d[2] - 1, +d[1]);
  const ma = versUTC(jour, a, tzDep);
  let mb = versUTC(jour, b, tzArr);
  while (mb <= ma) mb += 864e5; // arrivée le lendemain
  if (mb - ma > 864e5) mb -= 864e5;
  const x = new Date(ma), y = new Date(mb);
  return {
    ma, mb,
    date: `${deux(x.getUTCDate())}/${deux(x.getUTCMonth() + 1)}/${x.getUTCFullYear()}`,
    dep: deux(x.getUTCHours()) + deux(x.getUTCMinutes()),
    arr: deux(y.getUTCHours()) + deux(y.getUTCMinutes()),
  };
}
