// v1.60 (F178) : fenêtre « Import. mission » : import manuel de PDF, et missions du Drive de la compagnie.
// Un petit script Google (hors de ce dépôt, lecture seule) donne la liste des missions et leurs PDF. Son adresse et sa clé sont tapées
// dans les Réglages d'UN appareil ; v1.61 (F179) : les autres les reçoivent par la synchro du NAS (v1.63 : chiffrées). Jamais dans une archive, un message ni le
// dépôt. Aucune autre adresse n'est jamais appelée. Les PDF reçus passent par l'import habituel (app.js, importer) : mêmes règles que le choix de fichiers.
const CLE_REGLAGES = 'fsv-drive';
const CLE_VUS = 'fsv-drive-vus'; // { idMission: { idFichier: { m: date de modification, c: empreinte du PDF } } }
const RE_ADRESSE = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{10,200}\/exec$/;
const DELAI_LISTE = 45000, DELAI_PDF = 90000, ENSEMBLE = 3;

const $ = (id) => document.getElementById(id);
const lireJson = (k) => { try { return JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch (_) { return {}; } };
const ecrireJson = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* plein : rien */ } };

// ---------- Réglages ----------
export const adresseValide = (u) => RE_ADRESSE.test(u);
export const lireReglages = () => { const r = lireJson(CLE_REGLAGES); return r.url && r.cle && adresseValide(r.url) ? { url: r.url, cle: r.cle } : null; };
const dateSaisie = () => Math.max(Date.now(), (lireJson(CLE_REGLAGES).saisiLe || 0) + 1);
const garder = (o) => { ecrireJson(CLE_REGLAGES, { ...o, saisiLe: dateSaisie() }); ecrireJson(CLE_DIAG, {}); montrerDiag(); ctx.partager(); };
const ecrireReglages = (url, cle) => garder({ url, cle });
const oublierReglages = () => garder({ efface: true });

// ---------- v1.61 (F179) : partagés entre les appareils par la synchro du NAS (synchro.js) ----------
// Un seul élément, hors du magasin des fiches. La saisie la plus récente gagne (saisiLe). Il porte type « gendec » sans date ni trajet : la
// v1.60 et Weight & Balance, qui lisent aussi la synchro, ne le montrent pas.
// v1.63 (F180) : le NAS ne reçoit plus que { saisiLe, efface: true, bloc } : adresse et clé chiffrées (AES-GCM) par une clé dérivée du mot de
// passe NAS de l'appareil (PBKDF2, sel aléatoire). « efface » est là pour les v1.61 et v1.62, qui renverraient sinon leurs réglages en clair
// par-dessus : elles voient un réglage effacé, n'envoient rien, et retrouvent tout une fois en v1.63. Vraiment effacé : pas de bloc.
// v1.64 (F181) : le NAS peut accepter des mots de passe différents d'un appareil à l'autre : espace en trop au début ou à la fin (retiré par
// le navigateur à l'envoi, pas ici) : retiré avant le calcul ; ou l'un de ses deux mots de passe valables : bloc illisible, dit à l'écran.
// Jamais de réponse automatique à un appareil qui « demanderait » la clé par la synchro : sans secret commun, rien ne prouve qui demande.
// Sur l'appareil (fsv-drive) : { saisiLe, url, cle }, { saisiLe, efface: true } ou { saisiLe, bloc } (illisible ici) ;
// fsv-drive-diag : ligne « Clé Drive » du menu ☰.
export const ID_NAS = 'reglage-drive';
const CLE_DIAG = 'fsv-drive-diag';
const ITERATIONS = 600000;
const enB64 = (o) => btoa(String.fromCharCode(...new Uint8Array(o))), deB64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
const octets = (t) => new TextEncoder().encode(t), hasard = (n) => crypto.getRandomValues(new Uint8Array(n));
const secretNas = () => ctx.motDePasseNas().replace(/^[\t\n\r ]+|[\t\n\r ]+$/g, ''); // comme le navigateur à l'envoi (en-tête HTTP)
async function cleAes(secret, sel, it) {
  const base = await crypto.subtle.importKey('raw', octets(secret), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sel, iterations: it }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const aesGcm = (iv, date) => ({ name: 'AES-GCM', iv, additionalData: octets(`${ID_NAS}|${date}`) }); // date liée au bloc
async function chiffrer(r) {
  const sel = hasard(16), iv = hasard(12);
  return { v: 1, it: ITERATIONS, sel: enB64(sel), iv: enB64(iv), c: enB64(await crypto.subtle.encrypt(aesGcm(iv, r.saisiLe), await cleAes(secretNas(), sel, ITERATIONS), octets(JSON.stringify({ url: r.url, cle: r.cle })))) };
}
const lisible = (d) => typeof d.url === 'string' && adresseValide(d.url) && typeof d.cle === 'string' && !!d.cle && d.cle.length <= 200;
const textes = (...l) => l.every((x) => typeof x === 'string' && x && x.length < 4000);
const blocBon = (b) => !!b && b.v === 1 && b.it >= 200000 && b.it <= 5000000 && textes(b.sel, b.iv, b.c);
const relire = (o) => { const d = JSON.parse(new TextDecoder().decode(o)); if (!lisible(d)) throw new Error('contenu'); return { url: d.url, cle: d.cle }; };

// → { url, cle, par } ; ou { refus : raison } sans jamais dire de valeur
async function dechiffrer(d) {
  if (!globalThis.crypto || !crypto.subtle) return { refus: 'chiffrement absent sur cet appareil' };
  if (!ctx.motDePasseNas()) return { refus: 'aucun mot de passe NAS gardé' };
  let refus = `${REFUS_MDP} (mot de passe NAS différent de celui de l’appareil où elle a été tapée)`;
  for (const [par, secret] of [['mdp', secretNas()], ...(secretNas() !== ctx.motDePasseNas() ? [['brut', ctx.motDePasseNas()]] : [])]) { // brut : bloc fait par une v1.63
    try { return { ...relire(await crypto.subtle.decrypt(aesGcm(deB64(d.bloc.iv), d.saisiLe), await cleAes(secret, deB64(d.bloc.sel), d.bloc.it), deB64(d.bloc.c))), par }; } catch (x) { if (x.name !== 'OperationError') refus = `erreur de calcul (${x.name})`; }
  }
  return { refus };
}

// ---------- Ligne « Clé Drive » du menu ☰ : jamais l'adresse, la clé ni le mot de passe ----------
const quand = (t) => new Date(t).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '');
const noter = (o) => { ecrireJson(CLE_DIAG, { ...o, le: Date.now() }); montrerDiag(); };
export function montrerDiag() {
  const r = lireJson(CLE_REGLAGES), g = lireJson(CLE_DIAG), p = $('etat-drive');
  let t = 'pas configurée';
  if (r.bloc) t = `bloc reçu le ${quand(g.le || r.saisiLe)}, ${g.refus || 'pas encore lu'}`;
  else if (r.url) t = `OK, ${g.par ? `lue avec le mot de passe NAS le ${quand(g.le)}` : 'gardée ici'}`;
  else if (r.efface) t = `effacée le ${quand(r.saisiLe)}`;
  if (r.saisiLe && secretNas() !== ctx.motDePasseNas()) t += ' ; espace en trop dans le mot de passe NAS : ignoré';
  p.textContent = `Clé Drive : ${t}`;
}

export const saisiLe = () => lireJson(CLE_REGLAGES).saisiLe || 0;
const REFUS_MDP = 'déchiffrement refusé';
export const aRetaper = () => !!lireJson(CLE_REGLAGES).bloc;
// Ce qui part au NAS : jamais d'adresse ni de clé en clair (chiffrement impossible : null, rien ne part).
export async function pourNas() {
  const r = lireJson(CLE_REGLAGES);
  if (!r.saisiLe) return null;
  let { bloc } = r;
  if (!r.efface && !bloc) { try { bloc = await chiffrer(r); } catch (_) { return null; } }
  return { id: ID_NAS, type: 'gendec', date: '', dep: '', arr: '', rang: 0, saisiLe: r.saisiLe, efface: true, ...(bloc ? { bloc } : {}) };
}
// Élément du NAS → { pris : les réglages d'ici ont changé, renvoyer : le NAS doit recevoir les nôtres (plus récents, ou à chiffrer) }.
// verifier (nouvelle version, ou mot de passe NAS changé) : même saisie qu'ici, mais bloc illisible avec notre mot de passe : le nôtre repart.
export async function recevoir(d, verifier = false) {
  const clair = !!d && lisible(d), bloc = d && !clair && blocBon(d.bloc) ? d.bloc : null, efface = !!d && !clair && !bloc && !d.bloc && d.efface === true;
  const avant = localStorage.getItem(CLE_REGLAGES), r = lireJson(CLE_REGLAGES), ici = r.saisiLe || 0;
  if (!(d && d.saisiLe > 0) || !(clair || bloc || efface) || d.saisiLe < ici) return { pris: false, renvoyer: !!ici };
  const meme = d.saisiLe === ici;
  if (efface && meme) return { pris: false, renvoyer: !r.efface }; // marque renvoyée par une v1.62 : pas un vrai « Effacer »
  if (bloc && meme && r.url && !verifier) return { pris: false, renvoyer: false };
  let neuf = efface ? { efface: true } : clair ? { url: d.url, cle: d.cle } : null, renvoyer = clair; // en clair (v1.61, v1.62) : à chiffrer
  if (bloc) {
    const x = await dechiffrer(d);
    if (localStorage.getItem(CLE_REGLAGES) !== avant) return recevoir(d, verifier); // retapé ou effacé pendant le calcul
    if (x.refus && meme && r.url) return { pris: false, renvoyer: true };
    noter(x.refus ? { refus: x.refus } : { par: x.par });
    neuf = x.refus ? { bloc } : { url: x.url, cle: x.cle };
    renvoyer = x.par === 'brut'; // fait par une v1.63 avec l'espace en trop : refait sans
  } else ecrireJson(CLE_DIAG, {});
  neuf.saisiLe = d.saisiLe;
  const pris = ['saisiLe', 'efface', 'url', 'cle'].some((k) => r[k] !== neuf[k]) || JSON.stringify(r.bloc) !== JSON.stringify(neuf.bloc);
  ecrireJson(CLE_REGLAGES, neuf);
  montrerDiag();
  return { pris, renvoyer };
}
// Tapés en v1.60, sans date : la plus ancienne possible (une saisie déjà partagée gagne). → vrai s'ils sont à envoyer
export function daterAnciens() {
  const r = lireJson(CLE_REGLAGES);
  if (r.saisiLe || !r.url) return false;
  ecrireJson(CLE_REGLAGES, { url: r.url, cle: r.cle, saisiLe: 1 });
  return true;
}
// « Effacer » touché sur un appareil jamais synchronisé : n'efface rien ailleurs (même règle que les fiches, F60)
export function oublierEffacement() { if (lireJson(CLE_REGLAGES).efface) { try { localStorage.removeItem(CLE_REGLAGES); } catch (_) { /* rien */ } } }
// Reçus d'un autre appareil : fenêtres ouvertes mises à jour
export function reglagesRecus() {
  if (!$('dlg-reglages').hidden) montrerReglages();
  if (!$('dlg-import').hidden && !document.querySelector('.drive-mission')) chargerListe();
}

const A_RETAPER = 'Clé Drive à retaper sur cet appareil'; // illisible pour une autre raison que le mot de passe NAS
// v1.66 (F183) : bloc refusé : la solution est le même mot de passe NAS que les autres appareils, pas de retaper la clé. → [titre, suite] ou null
const LIEN_REGLAGES = () => ['Ouvrir les Réglages', () => { fermer(); ctx.ouvrirReglages(); }];
function autreMotDePasse() {
  if (!aRetaper() || !String(lireJson(CLE_DIAG).refus || '').startsWith(REFUS_MDP)) return null;
  const fin = 'avec le même mot de passe NAS que sur tes autres appareils. La clé Drive arrivera toute seule.';
  return ctx.nasConnecte() ? ['Cet appareil est connecté au NAS avec un autre mot de passe que tes autres appareils.', `Réglages > Déconnexion, puis reconnecte-toi ${fin}`]
    : ['Clé Drive pas encore lisible sur cet appareil.', `Connecte-toi au NAS ${fin}`]; // déconnecté : première étape faite
}

// ---------- Demandes au script ----------
// POST en texte simple : pas de demande préalable (OPTIONS), que Google n'accepte pas ; la redirection vers la réponse est suivie.
// Erreur : { code } parmi 'reseau', 'annule', 'reponse' ou ceux du script.
const erreur = (code) => Object.assign(new Error(code), { code });
async function demander(reglages, demande, { signal, delai = DELAI_LISTE } = {}) {
  const c = new AbortController(), stop = () => c.abort();
  if (signal) { if (signal.aborted) throw erreur('annule'); signal.addEventListener('abort', stop); }
  const minuterie = setTimeout(stop, delai);
  try {
    let texte;
    try {
      const r = await fetch(reglages.url, {
        method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ cle: reglages.cle, ...demande }),
        redirect: 'follow', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: c.signal,
      });
      texte = await r.text();
    } catch (_) { throw erreur(signal && signal.aborted ? 'annule' : 'reseau'); }
    let d = null;
    try { d = JSON.parse(texte); } catch (_) { /* page d'erreur de Google */ }
    if (!d || typeof d !== 'object') throw erreur('reponse');
    if (d.ok !== true) throw erreur(String(d.erreur || 'reponse'));
    return d;
  } finally { clearTimeout(minuterie); if (signal) signal.removeEventListener('abort', stop); }
}
const TEXTES = {
  reseau: 'Drive injoignable : vérifie le réseau, puis l’adresse du script.',
  refus: 'Clé Drive refusée : vérifie-la dans ☰ Réglages.',
  attente: 'Trop d’essais de clé : le script attend 15 min avant d’en accepter un nouveau.',
  'dossier-introuvable': 'Le script ne trouve pas le dossier des missions (voir la notice).',
  'dossier-ambigu': 'Plusieurs dossiers des missions portent ce nom (voir la notice : DOSSIER_ID).',
  interdit: 'Cette mission n’est plus dans le Drive.',
  'trop-gros': 'fichier trop gros', 'pas-pdf': 'pas un PDF', abime: 'mal reçu, à reprendre',
};
export const texteErreur = (code) => TEXTES[code] || 'Le script Drive ne répond pas comme prévu : réessaie plus tard.';

// ---------- Tri des missions ----------
// Nom « MM-JJ … », parfois plusieurs jours (« MM-JJ et JJ », « MM-JJ au MM-JJ »). Pas d'année : le dossier ne contient que des missions à
// venir (les passées sont archivées ailleurs) : prochaine occurrence à partir d'aujourd'hui, avec 7 jours de tolérance en arrière (mission
// finie, pas encore archivée ; comptés depuis son dernier jour). → { debut, fin } (jours, ms UTC) ou null.
const JOUR = 864e5, TOLERANCE_JOURS = 7;
export function datesMission(nom, maintenant = Date.now()) {
  const m = /^\s*(\d{1,2})[-_.](\d{1,2})(?![\d])/.exec(nom || '');
  if (!m || +m[1] < 1 || +m[1] > 12 || +m[2] < 1 || +m[2] > 31) return null;
  const j = new Date(maintenant), limite = Date.UTC(j.getFullYear(), j.getMonth(), j.getDate()) - TOLERANCE_JOURS * JOUR;
  for (let an = j.getFullYear() - 1; ; an++) { const d = joursMission(nom.slice(m[0].length), Date.UTC(an, +m[1] - 1, +m[2])); if (d.fin >= limite) return d; }
}
function joursMission(reste, debut) {
  let fin = debut;
  for (;;) { // jours suivants
    const s = /^\s*(?:et|au|&|\+|,|\/|-)\s*(?:(\d{1,2})[-_.])?(\d{1,2})(?![\dA-Za-z])/i.exec(reste);
    if (!s || +s[2] < 1 || +s[2] > 31 || (s[1] && (+s[1] < 1 || +s[1] > 12))) break;
    const d = new Date(fin);
    let x = Date.UTC(d.getUTCFullYear(), s[1] ? +s[1] - 1 : d.getUTCMonth(), +s[2]);
    if (x < fin) x = s[1] ? Date.UTC(d.getUTCFullYear() + 1, +s[1] - 1, +s[2]) : Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, +s[2]);
    if (x - debut > 31 * JOUR) break;
    fin = x;
    reste = reste.slice(s[0].length);
  }
  return { debut, fin };
}
// À venir : la plus proche en haut ; puis dossiers sans date.
export function classerMissions(missions, maintenant = Date.now()) {
  const l = missions.map((x) => ({ ...x, dates: datesMission(x.nom, maintenant) }));
  return {
    aVenir: l.filter((x) => x.dates).sort((a, b) => a.dates.debut - b.dates.debut || a.nom.localeCompare(b.nom)),
    autres: l.filter((x) => !x.dates).sort((a, b) => a.nom.localeCompare(b.nom)),
  };
}

// ---------- Fichiers déjà pris ----------
// Pris = même date de modification, tant qu'au moins un PDF de cette mission est encore sur l'appareil. (Un PDF remplacé depuis par une
// version plus récente n'est donc jamais remis ; mission archivée ou effacée : tout est repris.)
export function aPrendre(fichiers, vus, presentes) {
  const encore = Object.values(vus).some((v) => presentes.has(v.c));
  return fichiers.filter((f) => !(encore && vus[f.id] && vus[f.id].m === f.modifie));
}

// ---------- Fenêtre ----------
// ctx : { importer(fichiers, resume), cles() → Map empreinte → type, empreinte(octets), message, ouvrirReglages, sansEtape() }
let ctx = null, tour = 0, arret = null;
const nombre = (n, un, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`;
function etat(texte, genre = '', bouton = null) {
  const p = $('drive-etat');
  p.replaceChildren();
  p.dataset.genre = genre;
  p.hidden = !texte;
  if (texte) p.append(Object.assign(document.createElement('span'), { textContent: texte }));
  if (bouton) { const b = Object.assign(document.createElement('button'), { type: 'button', className: 'lien-discret', textContent: bouton[0] }); b.addEventListener('click', bouton[1]); p.append(b); }
}
export function fermer() {
  tour++;
  if (arret) arret.abort();
  arret = null;
  $('dlg-import').hidden = true;
}
export function ouvrir() {
  $('drive-liste').replaceChildren();
  $('dlg-import').hidden = false;
  chargerListe();
}
async function chargerListe() {
  const r = lireReglages(), n = ++tour;
  if (arret) arret.abort();
  arret = null;
  $('drive-liste').replaceChildren();
  const mdp = !r && autreMotDePasse();
  if (mdp) { etat(mdp[0], 'mot-de-passe', LIEN_REGLAGES()); $('drive-etat').firstChild.after(Object.assign(document.createElement('span'), { textContent: mdp[1] })); $('drive-etat').lastChild.className = 'bouton principal'; return; }
  if (!r) { etat(aRetaper() ? A_RETAPER : 'Drive non configuré.', 'vide', LIEN_REGLAGES()); return; }
  arret = new AbortController();
  etat('Lecture des missions…', 'charge');
  try {
    const d = await demander(r, { action: 'missions' }, { signal: arret.signal });
    if (n !== tour) return;
    const l = classerMissions(d.missions || []), ul = $('drive-liste');
    for (const [titre, groupe] of [['À venir', l.aVenir], ['Autres dossiers', l.autres]]) {
      if (!groupe.length) continue;
      ul.append(Object.assign(document.createElement('li'), { className: 'drive-titre', textContent: titre }));
      for (const m of groupe) ul.append(ligne(m));
    }
    etat(ul.children.length ? '' : 'Aucune mission dans le Drive.', 'vide');
  } catch (e) {
    if (n !== tour || e.code === 'annule') return;
    const reessayer = ['Réessayer', chargerListe];
    if (e.code === 'reseau') etat(`Pas de réseau : liste des missions indisponible.${navigator.onLine ? ' (Si le réseau marche, vérifie l’adresse du script dans les Réglages.)' : ''}`, 'alerte', reessayer);
    else etat(texteErreur(e.code), 'alerte', reessayer);
  }
}
function ligne(m) {
  const li = document.createElement('li'), b = Object.assign(document.createElement('button'), { type: 'button', className: 'archive-ouvrir drive-mission' });
  b.append(Object.assign(document.createElement('span'), { className: 'archive-nom', textContent: m.nom }),
    Object.assign(document.createElement('span'), { className: 'archive-info', textContent: m.pdf ? `${m.pdf} PDF` : 'aucun PDF' }));
  b.addEventListener('click', () => ctx.suivi(prendre)(m));
  li.append(b);
  return li;
}
const octetsDe = (b64) => { const s = atob(b64), o = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o; };

// Une mission touchée : fichiers nouveaux ou modifiés téléchargés, TOUS, avant de rien importer (réseau perdu : rien ne change).
async function prendre(m) {
  const r = lireReglages();
  if (!r) return;
  const n = ++tour;
  if (arret) arret.abort();
  arret = new AbortController();
  const signal = arret.signal, boutons = [...document.querySelectorAll('.drive-mission')];
  for (const b of boutons) b.disabled = true;
  etat(`${m.nom} : lecture…`, 'charge');
  try {
    const liste = await demander(r, { action: 'fichiers', dossier: m.id }, { signal });
    const vus = lireJson(CLE_VUS)[m.id] || {}, avant = ctx.cles();
    const fichiers = [...(liste.fichiers || [])].sort((a, b) => String(a.modifie).localeCompare(String(b.modifie)) || a.nom.localeCompare(b.nom)); // la plus récente en dernier
    const prendreListe = aPrendre(fichiers, vus, avant);
    const ecartes = [], recus = new Array(prendreListe.length).fill(null);
    let faits = 0, suivant = 0;
    const avance = () => etat(`Téléchargement ${Math.min(faits + 1, prendreListe.length)} / ${prendreListe.length}…`, 'charge');
    if (prendreListe.length) avance();
    const travail = async () => {
      while (suivant < prendreListe.length) {
        const i = suivant++, f = prendreListe[i];
        try {
          if (liste.max && f.taille > liste.max) throw erreur('trop-gros');
          const d = await demander(r, { action: 'pdf', fichier: f.id }, { signal, delai: DELAI_PDF });
          let o = null;
          try { o = octetsDe(d.contenu); } catch (_) { /* abîmé */ }
          if (!o || o.length !== d.taille) throw erreur('abime');
          recus[i] = { f, c: await ctx.empreinte(o), fichier: new File([o], f.nom, { type: 'application/pdf' }) };
        } catch (e) {
          if (!['trop-gros', 'pas-pdf', 'interdit', 'abime'].includes(e.code)) throw e;
          ecartes.push(`${f.nom} : ${e.code === 'interdit' ? 'plus dans le Drive' : e.code === 'trop-gros' ? `trop gros (${Math.round(f.taille / 1048576)} Mo)` : texteErreur(e.code)}`);
        }
        faits++;
        if (n === tour && faits < prendreListe.length) avance();
      }
    };
    try { await Promise.all(Array.from({ length: ENSEMBLE }, travail)); } catch (e) { suivant = Infinity; throw e; }
    if (n !== tour) return;
    fermer();
    const pris = recus.filter(Boolean);
    const inchanges = fichiers.length - prendreListe.length;
    const fin = [];
    if (ecartes.length) fin.push(`Ignoré : ${ecartes.join(' ; ')}.`);
    if (liste.autres) fin.push(`${nombre(liste.autres, 'fichier ignoré', 'fichiers ignorés')} (pas des PDF).`);
    if (!pris.length) {
      const debut = !fichiers.length ? 'Aucun PDF dans cette mission.' : inchanges === fichiers.length ? `Rien de nouveau : ${nombre(inchanges, 'PDF déjà pris', 'PDF déjà pris')}.` : 'Aucun PDF importé.';
      ctx.message([debut, ...fin].join(' '), ecartes.length ? 'alerte' : 'info', ecartes.length ? 0 : 6000);
      return;
    }
    // Résumé fait à la fin de l'import, d'après ce qui est vraiment rangé sur l'appareil.
    const resume = ({ erreurs, ignores }) => {
      const apres = ctx.cles(), tout = lireJson(CLE_VUS), genres = new Map();
      let importes = 0, deja = 0;
      const nonGardes = [];
      const v = { ...vus };
      for (const x of pris) {
        const enErreur = erreurs.some((t) => t.startsWith(`${x.f.nom} : `));
        if (!enErreur) v[x.f.id] = { m: x.f.modifie, c: x.c };
        if (avant.has(x.c)) deja++;
        else if (apres.has(x.c)) { importes++; const g = apres.get(x.c); genres.set(g, (genres.get(g) || 0) + 1); } else if (!enErreur) nonGardes.push(x.f.nom);
      }
      for (const id of Object.keys(v)) if (!fichiers.some((f) => f.id === id)) delete v[id];
      tout[m.id] = v;
      ecrireJson(CLE_VUS, tout);
      const p = [importes ? `${nombre(importes, 'PDF importé', 'PDF importés')} : ${[...genres].map(([g, k]) => (k > 1 ? `${k} ${g}` : g)).join(', ')}.` : 'Aucun nouveau PDF importé.'];
      if (deja + inchanges) p.push(`${nombre(deja + inchanges, 'PDF déjà là', 'PDF déjà là')}.`);
      if (nonGardes.length > ignores.length) p.push(`Non gardé (autre version gardée, ou refusé) : ${nonGardes.join(', ')}.`);
      if (importes && ctx.sansEtape()) p.push('Ils se rangeront sur les étapes à l’import des logs.');
      return { parties: [...p, ...fin], alerte: ecartes.length > 0 };
    };
    await ctx.importer(pris.map((x) => x.fichier), resume);
  } catch (e) {
    if (n !== tour || e.code === 'annule') return;
    etat(e.code === 'reseau' ? 'Pas de réseau : mission non importée, rien n’a changé.' : `${texteErreur(e.code)} Rien n’a changé.`, 'alerte');
    for (const b of boutons) b.disabled = false;
  }
}

// ---------- Réglages : adresse et clé masquées, « Tester » ----------
const resultat = (texte, genre = '') => { const p = $('drive-test'); p.textContent = texte; p.className = `resultat-test ${genre}`.trim(); };
let retape = false; // v1.66 (F183) : « ou retape l'adresse et la clé ici » touché
export function montrerReglages() {
  retape = false;
  const ok = !!lireReglages();
  $('drive-connecte').hidden = !ok;
  $('drive-deconnecte').hidden = ok;
  $('drive-a-retaper').textContent = A_RETAPER;
  montrerMotDePasse();
  $('drive-partage').textContent = ctx.nasConnecte() ? 'Partagés avec tes autres appareils par le NAS.' : 'Partagés avec tes autres appareils quand le NAS est connecté.';
  $('reglage-drive-url').value = $('reglage-drive-cle').value = '';
  resultat('');
}
// Aussi à la connexion et à la déconnexion du NAS, Réglages ouverts (app.js, etatReglages)
export function montrerMotDePasse() {
  const mdp = autreMotDePasse(), cache = !!mdp && !retape;
  $('drive-mot-de-passe').hidden = !mdp;
  if (mdp) for (const [i, p] of [...$('drive-mot-de-passe').querySelectorAll('p')].entries()) p.textContent = mdp[i];
  $('drive-retaper').hidden = !cache;
  $('drive-a-retaper').hidden = !aRetaper() || !!mdp;
  $('drive-deconnecte').hidden = !!lireReglages() || cache;
  $('drive-tester').hidden = $('drive-partage').hidden = cache;
}
const tapes = () => ({ url: $('reglage-drive-url').value.trim(), cle: $('reglage-drive-cle').value.trim() });
const REFUS_ADRESSE = 'Adresse incorrecte : elle commence par https://script.google.com/macros/s/ et finit par /exec.';
// « Enregistrer » des Réglages : → true si la fenêtre peut se fermer
export function enregistrerReglages() {
  const t = tapes();
  if (lireReglages() || (!t.url && !t.cle)) return true;
  if (!adresseValide(t.url)) { resultat(REFUS_ADRESSE, 'erreur'); return false; }
  if (!t.cle) { resultat('Clé Drive absente.', 'erreur'); return false; }
  ecrireReglages(t.url, t.cle);
  return true;
}
async function tester() {
  const garde = lireReglages(), t = garde || tapes(), b = $('drive-tester');
  if (b.disabled) return;
  if (!adresseValide(t.url)) { resultat(REFUS_ADRESSE, 'erreur'); return; }
  if (!t.cle) { resultat('Clé Drive absente.', 'erreur'); return; }
  b.disabled = true;
  resultat('Test en cours…', 'en-cours');
  try {
    const d = await demander(t, { action: 'missions' });
    if (!garde) { ecrireReglages(t.url, t.cle); montrerReglages(); }
    resultat(`Connexion OK : ${nombre((d.missions || []).length, 'mission')}`, 'ok');
  } catch (e) { resultat(e.code === 'refus' ? 'Clé Drive refusée : vérifie-la.' : texteErreur(e.code), e.code === 'reseau' || e.code === 'attente' ? 'alerte' : 'erreur'); } finally { b.disabled = false; }
}
export function installer(contexte) {
  ctx = contexte;
  $('menu-importer').addEventListener('click', ouvrir);
  $('import-fermer').addEventListener('click', fermer);
  $('dlg-import').addEventListener('click', (e) => { if (e.target === $('dlg-import')) fermer(); });
  montrerDiag();
  $('btn-menu').addEventListener('click', montrerDiag);
  $('drive-tester').addEventListener('click', tester);
  $('drive-retaper').addEventListener('click', () => { retape = true; montrerMotDePasse(); $('reglage-drive-url').focus(); });
  $('drive-effacer').addEventListener('click', async () => {
    if (!await ctx.confirmer('Effacer l’adresse et la clé Drive ?', ctx.nasConnecte() ? 'Elles seront effacées sur tous tes appareils.' : '', 'Oui')) return;
    oublierReglages();
    montrerReglages();
  });
}
