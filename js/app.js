// Fiche Suivi Vol — application principale. Tout se passe dans le navigateur.
// Seul envoi réseau : le vol envoyé au Carnet de vol (bouton) et la lecture de la liste des missions.
import { VERSION } from './version.js';
import { CHAMPS, CHAMPS_LOG, ZONES_CALCULEES, champ, textesFiche, formesFiche, calculs, normaliser, valeurPourSaisie, cleTri, numeroterEtapes, S } from './fiche.js';
import { analyserLog, lireElementsPdf } from './analyse.js';
import { genererPdf } from './impression.js';
import { POLICES, preparerPolices } from './polices.js';
import * as stock from './stockage.js';
import * as notesUI from './notes-ui.js';
import * as carnet from './carnet.js';
import * as synchro from './synchro.js';
import * as clavier from './clavier.js';
import { memeVol, changementsLog, texteChangement, appliquerLog, defautsMini } from './reimport.js';
import { ouvrirVisionneuse, installerVisionneuse, estOuverte as visionneuseOuverte } from './visionneuse.js';

const $ = (id) => document.getElementById(id);
const SVG = 'http://www.w3.org/2000/svg';

let fiches = [];
let index = 0;
let pdfPret = null; // { octets, nom }

// ---------- Utilitaires ----------
function nouvelId() {
  return (crypto.randomUUID && crypto.randomUUID()) || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function trier() {
  fiches.sort((a, b) => cleTri(a).localeCompare(cleTri(b)) || (a.cree || 0) - (b.cree || 0));
}

// Tri + numéros d'étape automatiques ; les fiches renumérotées sont enregistrées.
async function trierEtNumeroter() {
  trier();
  for (const f of numeroterEtapes(fiches)) await enregistrer(f);
}

const manquants = (f) => CHAMPS_LOG.filter((k) => !f[k]);
const etiquette = (f) => `${f.dep || '????'} – ${f.arr || '????'}`;
const ficheCourante = () => fiches[index] || null;
// Volet Carnet de vol d'une fiche (à la première ouverture : valeurs de l'étape précédente).
const carnetDe = (f) => carnet.carnetDeFiche(f, carnet.etapePrecedente(fiches, fiches.indexOf(f)));
const lireOctets = async (chemin) => new Uint8Array(await (await fetch(chemin)).arrayBuffer());

let minuterieMessage = null;
function message(texte, genre = 'info', duree = 0) {
  const m = $('message');
  clearTimeout(minuterieMessage);
  m.textContent = texte;
  m.title = texte;
  m.className = 'message' + (genre !== 'info' ? ' ' + genre : '');
  m.hidden = !texte;
  if (duree) minuterieMessage = setTimeout(afficherMessageFiche, duree);
}

// Message permanent : champs manquants de la fiche affichée.
function afficherMessageFiche() {
  const f = ficheCourante();
  if (!f) { message(''); return; }
  const m = manquants(f);
  const parties = [];
  if (m.length) parties.push(`Champs non trouvés dans le log, à taper (cases orange) : ${m.map((k) => champ(k).libelle).join(', ')}.`);
  if (calculs(f).consoReelleInvalide) parties.push('Carburant réel : l’arrivée est plus grande que le départ (case orange).');
  if (parties.length) message(parties.join(' '), 'alerte');
  else message('');
}

// Toute modification d'une fiche passe ici : date de modification + file d'attente de la synchro (synchro.js).
async function enregistrer(f) {
  if (!f) return;
  synchro.noterModif(f);
  await stock.enregistrerFiche(f);
}

// Changements venus d'un autre appareil (synchro) : fiches relues, la fiche affichée reste la même.
let rechargementEnAttente = null;
async function apresDistant(bilan) {
  // Pendant l'écriture d'une note, on attend la fin (l'éditeur tient la note en mémoire).
  if (notesUI.enEdition()) { rechargementEnAttente = bilan; return; }
  rechargementEnAttente = null;
  const idCourante = ficheCourante() && ficheCourante().id;
  let nouvelles;
  try { nouvelles = await stock.toutesLesFiches(); } catch (_) { return; }
  for (const f of nouvelles) if (!f.notes) f.notes = [];
  fiches = nouvelles;
  trier();
  const i = fiches.findIndex((f) => f.id === idCourante);
  index = i >= 0 ? i : Math.min(index, Math.max(0, fiches.length - 1));
  for (const f of numeroterEtapes(fiches)) await enregistrer(f);
  notesUI.changementDeFiche();
  afficher();
  const visible = bilan.remplacees.find((x) => x.id === idCourante || x.conflit);
  if (visible) message(`Fiche ${etiquette(visible.fiche)} remplacée par une version plus récente venue d’un autre appareil.`, 'info', 6000);
  else if (bilan.supprimees) message(`${bilan.supprimees} fiche(s) supprimée(s) sur un autre appareil.`, 'info', 5000);
}
setInterval(() => { if (rechargementEnAttente && !notesUI.enEdition()) apresDistant(rechargementEnAttente); }, 1000);

// Voyant discret de la synchro dans la barre (rien tant que l'adresse du NAS et la clé ne sont pas réglées).
function voyantSynchro(etat, texte) {
  const v = $('voyant-synchro');
  v.hidden = !etat;
  v.className = `voyant-synchro ${etat}`;
  v.dataset.etat = etat;
  v.title = texte;
  v.setAttribute('aria-label', texte);
}

// ---------- Affichage de la fiche ----------
function el(nom, attrs, parent) {
  const e = document.createElementNS(SVG, nom);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

function construireZones() {
  const g = $('calque-zones');
  for (const c of CHAMPS) {
    const [x, y, l, h] = c.zone;
    const r = el('rect', { x, y, width: l, height: h, rx: 10, class: 'zone', 'data-cle': c.cle }, g);
    r.addEventListener('click', () => { if (!notesUI.enEdition() && !notesUI.clicAbsorbe()) ouvrirSaisie(c.cle); });
  }
}

function afficher() {
  const n = fiches.length;
  if (index >= n) index = Math.max(0, n - 1);
  const f = ficheCourante();
  $('vide').hidden = n > 0;
  $('page').hidden = n === 0;
  $('indication').textContent = n ? `Étape ${index + 1} / ${n}` : 'Aucune fiche';
  $('btn-prec').disabled = index <= 0;
  $('btn-suiv').disabled = index >= n - 1;
  $('btn-supprimer').disabled = !n;
  // LOG : grisé si la fiche n'a pas de PDF gardé (importée avant la v1.5) ; touchable quand même (message).
  $('btn-log').disabled = !n;
  $('btn-log').classList.toggle('grise', !!f && !f.log);
  $('btn-log').setAttribute('aria-disabled', String(!f || !f.log));
  $('btn-pdf').disabled = !n;
  $('btn-carnet').disabled = !n;

  const gt = $('calque-textes');
  const gm = $('calque-manquants');
  gt.replaceChildren();
  gm.replaceChildren();
  majMarqueCarnet();
  notesUI.rendreNotes();
  if (!f) return;
  // Formes dessinées par l'appli (ovale du délestage redessiné, triangle Δ) : mêmes tracés que dans le PDF.
  const gf = $('calque-formes');
  gf.replaceChildren();
  for (const o of formesFiche(f)) {
    if (o.type === 'rect') el('rect', { x: o.x, y: o.y, width: o.l, height: o.h, fill: o.remplissage }, gf);
    else if (o.type === 'ellipse') el('ellipse', { cx: o.cx, cy: o.cy, rx: o.rx, ry: o.ry, fill: 'none', stroke: o.trait, 'stroke-width': (o.epaisseur / S).toFixed(3) }, gf);
    else if (o.type === 'chemin') el('path', { d: o.d, fill: o.remplissage, 'fill-rule': 'nonzero', 'data-cle': o.cle || '' }, gf);
  }
  for (const t of textesFiche(f)) {
    const attrs = {
      x: t.x.toFixed(3), y: t.y, 'font-size': (t.taille / S).toFixed(3), class: 'texte', 'data-cle': t.cle,
      'font-family': POLICES[t.police].css, 'font-weight': POLICES[t.police].poids, fill: t.couleur,
    };
    if (t.contour) Object.assign(attrs, { stroke: t.couleur, 'stroke-width': (t.contour / S).toFixed(3), 'stroke-linejoin': 'miter' });
    const e = el('text', attrs, gt);
    e.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
    e.textContent = t.t;
  }
  const orange = manquants(f).map((k) => [k, champ(k).zone]);
  if (calculs(f).consoReelleInvalide) orange.push(['consoReelle', ZONES_CALCULEES.consoReelle]);
  for (const [k, [x, y, l, h]] of orange) el('rect', { x, y, width: l, height: h, rx: 10, class: 'manquant', 'data-cle': k }, gm);
  afficherMessageFiche();
}

// F26 (v1.8) : toute l'appli sous la barre d'état (heure, batterie) et sa bande floue d'iPadOS 26.
// Marge du haut = zone de la barre d'état (env(safe-area-inset-top), mesurée par une sonde) + petite marge.
// Écran d'accueil iPad / iPhone : iPadOS 26 peut annoncer 0 alors que la barre est là → au moins 24 px.
// Ailleurs (PC, navigateur, Android sans encoche) : aucune marge ajoutée.
const BARRE_ETAT_MIN = 24;
const MARGE_SOUS_BARRE = 4;
function majMargeHaut() {
  let s = document.querySelector('.sonde-encoche');
  if (!s) { s = document.createElement('div'); s.className = 'sonde-encoche'; s.setAttribute('aria-hidden', 'true'); document.body.appendChild(s); }
  const encoche = s.getBoundingClientRect().height;
  const ecranAccueilApple = navigator.standalone === true;
  const barre = ecranAccueilApple ? Math.max(encoche, BARRE_ETAT_MIN) : encoche;
  const marge = barre > 0 ? Math.round(barre + MARGE_SOUS_BARRE) : 0;
  document.documentElement.style.setProperty('--marge-haut', `${marge}px`);
  document.documentElement.dataset.margeHaut = String(marge);
  // Avec une barre d'état, la barre grise et le haut de la fiche se resserrent (la marge du haut fait déjà l'espace) :
  // la fiche garde la taille de la v1.7.
  document.documentElement.classList.toggle('avec-barre-etat', marge > 0);
}

// La fiche entière, jusqu'au trait noir du bas (y = 630 sur 827, trait de 1 unité), remplit la hauteur disponible :
// le trait arrive au ras du bas de l'écran (iPad paysage) ; les notes, dessous, se voient en faisant défiler.
const HAUT_FICHE = 631.5;
function ajusterPage() {
  const sc = $('scene');
  const cs = getComputedStyle(sc);
  const h = sc.clientHeight - parseFloat(cs.paddingTop);
  const w = sc.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const l = Math.floor(Math.max(240, Math.min(w, (h * 827) / HAUT_FICHE, 1400)));
  if ($('page').style.width !== `${l}px`) {
    $('page').style.width = `${l}px`;
    notesUI.apresRedimension();
  }
}

// Clavier ouvert / fermé (visualViewport) : fenêtres et barre des notes dans la partie visible.
function majVue() {
  clavier.majVariables();
  notesUI.surVue();
}

// Menu (☰) : Importer des logs, PDF à imprimer, Nouvelle journée, Réglages. Se ferme après un choix ou à côté.
function ouvrirMenu(ouvert) {
  $('menu').hidden = !ouvert;
  $('btn-menu').setAttribute('aria-expanded', ouvert ? 'true' : 'false');
}
function installerMenu() {
  // Message de la barre : un toucher l'ouvre en entier (sous la barre), un autre le referme.
  $('message').addEventListener('click', () => $('message').classList.toggle('ouvert'));
  $('btn-menu').addEventListener('click', () => ouvrirMenu($('menu').hidden));
  document.addEventListener('pointerdown', (e) => {
    if (!$('menu').hidden && !$('menu-conteneur').contains(e.target)) ouvrirMenu(false);
  }, true);
  // Après un choix : fermeture juste après l'action (le libellé « Importer » doit d'abord ouvrir le choix de fichiers).
  $('menu').addEventListener('click', (e) => { if (e.target.closest('.menu-choix')) setTimeout(() => ouvrirMenu(false), 0); });
}

function aller(delta) {
  const i = index + delta;
  if (i < 0 || i >= fiches.length) return;
  notesUI.changementDeFiche();
  index = i;
  afficher();
  $('scene').scrollTop = 0;
}

// ---------- Saisie d'une case ----------
let saisieCle = null;

function ouvrirSaisie(cle) {
  const f = ficheCourante();
  if (!f) return;
  const c = champ(cle);
  if (c.type === 'carburant') { ouvrirCarburant(cle); return; }
  saisieCle = cle;
  const inp = $('saisie-valeur');
  $('saisie-titre').textContent = c.libelle;
  $('saisie-erreur').hidden = true;
  inp.classList.toggle('majuscules', c.type === 'oaci' || c.type === 'indicatif');
  inp.setAttribute('autocapitalize', c.type === 'oaci' || c.type === 'indicatif' ? 'characters' : 'off');
  const aides = {
    nombre: 'Nombre entier.', oaci: 'Code OACI (4 lettres).', indicatif: 'Lettres et chiffres après MILAN (ex. 4K).',
    date: 'Format JJ/MM/AAAA (ou 8 chiffres JJMMAAAA).', heure: 'Heure UTC : 4 chiffres, ex. 1050.',
    dixieme: 'Heures et dixièmes, ex. 1.3', fret: 'En kg : une valeur (250) ou une somme (40 + 250).',
  };
  if (c.type === 'nombre' || c.type === 'heure') inp.inputMode = 'numeric';
  else if (c.type === 'dixieme') inp.inputMode = 'decimal';
  else if (c.type === 'date' || c.type === 'fret') inp.inputMode = 'numeric';
  else inp.inputMode = 'text';
  // FRET : bouton « + » à côté de la case (le clavier chiffres de l'iPad n'a pas toujours le +).
  $('saisie-plus').hidden = c.type !== 'fret';
  $('saisie-aide').textContent = aides[c.type] || '';
  inp.value = valeurPourSaisie(c.type, f[cle]);
  $('dlg-saisie').hidden = false;
  // focus() dans le même geste pour que le clavier de l'iPad s'ouvre.
  inp.focus();
  inp.select();
}

function fermerSaisie() {
  $('dlg-saisie').hidden = true;
  $('saisie-valeur').blur();
  saisieCle = null;
}

async function poserValeur(cle, valeur) {
  const f = ficheCourante();
  if (!f) return;
  f[cle] = valeur;
  const id = f.id;
  // Mini décollage tapé à la main : jamais remplacé par un log réimporté.
  if (cle === 'miniKg' || cle === 'miniCode') f[`${cle}Auto`] = false;
  // Étape tapée à la main : gardée telle quelle ; effacée : redevient automatique.
  if (cle === 'etape') f.etapeManuelle = valeur !== '';
  let renumerotees = [];
  if (cle === 'date' || cle === 'etd' || cle === 'etape') {
    trier();
    renumerotees = numeroterEtapes(fiches);
    index = fiches.findIndex((x) => x.id === id);
  }
  afficher(); // affichage immédiat, enregistrement ensuite
  await enregistrer(f);
  for (const x of renumerotees) if (x !== f) await enregistrer(x);
}

async function validerSaisie(ev) {
  ev.preventDefault();
  if (!ficheCourante() || !saisieCle) return fermerSaisie();
  const c = champ(saisieCle);
  const r = normaliser(c.type, $('saisie-valeur').value);
  if (!r.ok) {
    $('saisie-erreur').textContent = r.erreur;
    $('saisie-erreur').hidden = false;
    return;
  }
  const cle = saisieCle;
  fermerSaisie();
  await poserValeur(cle, r.valeur);
}

// ---------- Saisie carburant (même fenêtre que NPF-Q400 TEST : G, D, TOTAL) ----------
let carburantCle = null;
const chiffres = (v) => String(v || '').replace(/[^0-9]/g, '');

function majTotalCarburant() {
  const g = $('fuel-split-left'), d = $('fuel-split-right'), t = $('fuel-split-total');
  g.value = chiffres(g.value);
  d.value = chiffres(d.value);
  const vg = g.value ? parseInt(g.value, 10) : 0;
  const vd = d.value ? parseInt(d.value, 10) : 0;
  t.value = (g.value || d.value) ? String(vg + vd) : '';
}

function ouvrirCarburant(cle) {
  const f = ficheCourante();
  carburantCle = cle;
  $('fuel-split-libelle').textContent = champ(cle).libelle;
  $('fuel-split-left').value = '';
  $('fuel-split-right').value = '';
  const t = $('fuel-split-total');
  t.value = chiffres(f[cle]);
  $('fuel-split-modal').hidden = false;
  // focus immédiat : indispensable sur iPad pour ouvrir le clavier
  t.focus({ preventScroll: false });
  t.select();
}

function fermerCarburant() {
  ['fuel-split-left', 'fuel-split-right', 'fuel-split-total'].forEach((id) => $(id).blur());
  $('fuel-split-modal').hidden = true;
  carburantCle = null;
}

async function validerCarburant() {
  if (!carburantCle) return fermerCarburant();
  const cle = carburantCle;
  const total = chiffres($('fuel-split-total').value);
  fermerCarburant();
  await poserValeur(cle, total ? String(parseInt(total, 10)) : '');
}

function installerCarburant() {
  const g = $('fuel-split-left'), d = $('fuel-split-right'), t = $('fuel-split-total');
  [g, d].forEach((inp) => {
    inp.addEventListener('input', majTotalCarburant);
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); (inp === g ? d : t).focus(); }
      if (e.key === 'Escape') { e.preventDefault(); fermerCarburant(); }
    });
  });
  t.addEventListener('input', () => { t.value = chiffres(t.value); });
  t.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); validerCarburant(); }
    if (e.key === 'Escape') { e.preventDefault(); fermerCarburant(); }
  });
  $('fuel-split-validate-btn').addEventListener('click', validerCarburant);
  $('fuel-split-clear-btn').addEventListener('click', () => { g.value = ''; d.value = ''; t.value = ''; t.focus(); });
  $('fuel-split-cancel-btn').addEventListener('click', fermerCarburant);
  $('fuel-split-close-btn').addEventListener('click', fermerCarburant);
  $('fuel-split-modal').addEventListener('click', (e) => { if (e.target === $('fuel-split-modal')) fermerCarburant(); });
}

// ---------- Confirmation dans l'appli ----------
function confirmer(titre, texte, libelleOui) {
  return new Promise((ok) => {
    $('confirmer-titre').textContent = titre;
    $('confirmer-texte').textContent = texte;
    $('confirmer-oui').textContent = libelleOui;
    $('dlg-confirmer').hidden = false;
    const fin = (v) => { $('dlg-confirmer').hidden = true; $('confirmer-oui').onclick = $('confirmer-non').onclick = null; ok(v); };
    $('confirmer-oui').onclick = () => fin(true);
    $('confirmer-non').onclick = () => fin(false);
  });
}

// ---------- Import des logs ----------
let pdfjsModule = null;
async function pdfjs() {
  if (!pdfjsModule) {
    pdfjsModule = await import('../vendor/pdf.min.mjs');
    pdfjsModule.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
  }
  return pdfjsModule;
}

// Fenêtre de choix dans l'appli (pas de confirm() du navigateur) : renvoie la valeur du bouton touché.
// boutons : [{ v, libelle, classe }] ; liste : lignes affichées sous le texte ; avis : avertissement en dessous.
function choisir(titre, texte, { liste = [], avis = '', boutons }) {
  return new Promise((ok) => {
    $('choix-titre').textContent = titre;
    $('choix-texte').textContent = texte;
    const ul = $('choix-liste');
    ul.replaceChildren(...liste.map((l) => { const li = document.createElement('li'); li.textContent = l; return li; }));
    ul.hidden = !liste.length;
    $('choix-avis').textContent = avis;
    $('choix-avis').hidden = !avis;
    const zone = $('choix-boutons');
    zone.replaceChildren();
    const fin = (v) => { $('dlg-choix').hidden = true; zone.replaceChildren(); ok(v); };
    for (const b of boutons) {
      const e = document.createElement('button');
      e.type = 'button';
      e.className = `bouton ${b.classe || ''}`.trim();
      e.textContent = b.libelle;
      e.dataset.v = b.v;
      e.addEventListener('click', () => fin(b.v));
      zone.appendChild(e);
    }
    $('dlg-choix').hidden = false;
  });
}

const etiquetteEtape = (f) => `Étape ${f.etape || '?'} — ETD ${f.etd ? `${f.etd.slice(0, 2)}:${f.etd.slice(2)}` : '?'}`;

async function importer(fichiers) {
  if (!fichiers.length) return;
  message(`Lecture de ${fichiers.length} log(s)…`);
  const lib = await pdfjs();
  const ajoutees = [];
  const erreurs = [];
  const dejaImportes = [];
  const misesAJour = [];
  const nouvelleFiche = async (champs, defauts, cleLog, pdfGarde) => {
    await stock.enregistrerLog(cleLog, pdfGarde);
    const f = { id: nouvelId(), cree: Date.now() + ajoutees.length, ...champs, etape: '', ...defautsMini(defauts), notes: [], log: cleLog };
    fiches.push(f);
    ajoutees.push(f);
    await enregistrer(f);
  };
  for (const fic of fichiers) {
    try {
      const octets = new Uint8Array(await fic.arrayBuffer());
      const pdfGarde = octets.slice(); // copie : pdf.js « consomme » les octets qu'on lui donne
      const els = await lireElementsPdf(lib, octets);
      const { champs, manquants: m, defauts } = analyserLog(els);
      if (m.length === CHAMPS_LOG.length) { erreurs.push(`${fic.name} : ce n’est pas un log de nav reconnu`); continue; }
      // PDF d'origine gardé dans l'iPad (IndexedDB), sous son empreinte : un même log n'est gardé qu'une fois.
      const cleLog = await stock.empreinte(pdfGarde);
      // Log strictement identique (même empreinte) déjà importé : rien ne change.
      if (fiches.some((x) => x.log === cleLog)) { dejaImportes.push(etiquette(champs)); continue; }
      // Même vol = même date + même départ + même arrivée.
      const memes = fiches.filter((x) => memeVol(x, champs));
      if (!memes.length) { await nouvelleFiche(champs, defauts, cleLog, pdfGarde); continue; }
      let cible = memes[0];
      if (memes.length > 1) {
        const v = await choisir('Quelle fiche mettre à jour ?', `Plusieurs fiches pour ${etiquette(champs)} le ${champs.date}. Le log ${fic.name} concerne laquelle ?`, {
          boutons: [...memes.map((x) => ({ v: x.id, libelle: etiquetteEtape(x) })), { v: 'nouvelle', libelle: 'Créer une nouvelle fiche' }, { v: 'annuler', libelle: 'Annuler', classe: 'bouton-fermer' }],
        });
        if (v === 'annuler') continue;
        if (v === 'nouvelle') { await nouvelleFiche(champs, defauts, cleLog, pdfGarde); continue; }
        cible = memes.find((x) => x.id === v);
      }
      const ch = changementsLog(cible, champs, defauts);
      const envoye = cible.carnet && cible.carnet.envoyeLe;
      const v = await choisir('Mettre à jour la fiche ?', `${etiquette(cible)} du ${cible.date} (${etiquetteEtape(cible)}) : ${ch.length ? 'le nouveau log change :' : 'aucune valeur ne change, seul le PDF du log est différent.'}`, {
        liste: ch.map(texteChangement),
        avis: [
          'Vos saisies (étape, PAX, SLOT, cases jaunes et vertes, FRET, mini décollage tapé, notes, Carnet de vol) sont gardées.',
          envoye ? 'Ce vol a déjà été envoyé au Carnet de vol : un nouvel envoi remplacera l’ancien.' : '',
        ].filter(Boolean).join(' '),
        boutons: [{ v: 'maj', libelle: 'Mettre à jour', classe: 'principal' }, { v: 'nouvelle', libelle: 'Créer une nouvelle fiche' }, { v: 'annuler', libelle: 'Annuler', classe: 'bouton-fermer' }],
      });
      if (v === 'annuler') continue;
      if (v === 'nouvelle') { await nouvelleFiche(champs, defauts, cleLog, pdfGarde); continue; }
      await stock.enregistrerLog(cleLog, pdfGarde);
      appliquerLog(cible, champs, defauts, cleLog);
      await enregistrer(cible);
      misesAJour.push(cible);
    } catch (e) {
      erreurs.push(`${fic.name} : lecture impossible (${e && e.message ? e.message : e})`);
    }
  }
  await trierEtNumeroter();
  // L'ancien PDF d'une fiche mise à jour n'est plus utilisé : retiré.
  if (misesAJour.length) { try { await stock.nettoyerLogs(fiches); } catch (_) { /* rien à nettoyer */ } }
  notesUI.changementDeFiche();
  const montree = ajoutees[0] || misesAJour[0];
  if (montree) index = fiches.indexOf(montree);
  afficher();
  const parties = [];
  if (ajoutees.length) parties.push(`${ajoutees.length} log(s) importé(s).`);
  if (misesAJour.length) parties.push(`Fiche mise à jour : ${misesAJour.map((f) => etiquette(f)).join(', ')}.`);
  const incompletes = ajoutees.filter((f) => manquants(f).length);
  if (incompletes.length) parties.push(`Champs à taper : ${incompletes.map((f) => `${etiquette(f)} (${manquants(f).map((k) => champ(k).libelle).join(', ')})`).join(' ; ')}.`);
  if (dejaImportes.length) parties.push(`Log déjà importé : ${dejaImportes.join(', ')}.`);
  if (erreurs.length) parties.push(erreurs.join(' ; ') + '.');
  if (!parties.length) { afficherMessageFiche(); return; }
  message(parties.join(' '), erreurs.length ? 'erreur' : incompletes.length ? 'alerte' : 'info', erreurs.length || incompletes.length ? 0 : 6000);
}

// ---------- LOG : PDF d'origine de la fiche affichée ----------
async function ouvrirLog() {
  const f = ficheCourante();
  if (!f) return;
  if (!f.log) { message('Log non conservé : réimporte-le', 'alerte', 6000); return; }
  await notesUI.fermerEditeur();
  let enreg = null;
  try { enreg = await stock.lireLog(f.log); } catch (_) { enreg = null; }
  if (!enreg) { message('Log non conservé : réimporte-le', 'alerte', 6000); return; }
  try {
    await ouvrirVisionneuse(await pdfjs(), new Uint8Array(enreg.octets), `Log ${etiquette(f)}${f.date ? ` — ${f.date}` : ''}`);
  } catch (e) {
    message(`Affichage du log impossible : ${e && e.message ? e.message : e}`, 'erreur');
  }
}

// ---------- PDF à imprimer ----------
async function creerPdf() {
  if (!fiches.length) return;
  await notesUI.fermerEditeur();
  message('Création du PDF…');
  try {
    const modele = await lireOctets('modele/modele.pdf');
    const octets = await genererPdf({ PDFLib: window.PDFLib, fontkit: window.fontkit, modele, fiches, lireOctets });
    const d = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(fiches[0].date || '');
    const nom = `fiche-suivi-vol${d ? `-${d[3]}-${d[2]}-${d[1]}` : ''}.pdf`;
    pdfPret = { octets, nom };
    const feuilles = Math.ceil(fiches.length / 2);
    $('pdf-texte').textContent = `${fiches.length} fiche(s) sur ${feuilles} feuille(s) A4 paysage. Choisissez « Partager / Imprimer » (Imprimer, Enregistrer dans Fichiers…) ou « Télécharger ».`;
    const fichier = new File([octets], nom, { type: 'application/pdf' });
    $('pdf-partager').hidden = !(navigator.canShare && navigator.canShare({ files: [fichier] }));
    $('dlg-pdf').hidden = false;
    afficherMessageFiche();
  } catch (e) {
    message(`Création du PDF impossible : ${e && e.message ? e.message : e}`, 'erreur');
  }
}

async function partagerPdf() {
  if (!pdfPret) return;
  const fichier = new File([pdfPret.octets], pdfPret.nom, { type: 'application/pdf' });
  try {
    await navigator.share({ files: [fichier], title: 'Fiche Suivi Vol' });
    $('dlg-pdf').hidden = true;
  } catch (e) {
    if (e && e.name === 'AbortError') return; // partage annulé par l'utilisateur
    telechargerPdf();
  }
}

function telechargerPdf() {
  if (!pdfPret) return;
  const url = URL.createObjectURL(new Blob([pdfPret.octets], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url; a.download = pdfPret.nom;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  $('dlg-pdf').hidden = true;
}

// ---------- Carnet de vol ----------
const dateCourte = (iso) => {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} à ${p(d.getHours())}:${p(d.getMinutes())}`;
};

function majMarqueCarnet() {
  const f = ficheCourante();
  const m = $('marque-carnet');
  if (f && f.carnet && f.carnet.envoyeLe) {
    m.textContent = `Carnet : ${f.carnet.remplace ? 'remplacé' : 'envoyé'} le ${dateCourte(f.carnet.envoyeLe)}`;
    m.hidden = false;
  } else m.hidden = true;
}

let envoiEnCours = false;
let missionChoisieIndex = -1;

function majChoix(id, valeur) {
  $(id).querySelectorAll('button').forEach((b) => b.classList.toggle('actif', b.dataset.v === valeur));
}

function etatCarnet(texte, genre = '') {
  const e = $('carnet-etat');
  e.textContent = texte;
  e.className = 'carnet-etat' + (genre ? ' ' + genre : '');
}

function majVoletCarnet() {
  const f = ficheCourante();
  if (!f) return;
  const c = carnetDe(f);
  $('carnet-vol-titre').textContent = `${etiquette(f)}${f.date ? ' du ' + f.date : ''}`;
  if (document.activeElement !== $('carnet-avion')) $('carnet-avion').value = carnet.normaliserAvion(c.avion);
  if (document.activeElement !== $('carnet-copi')) $('carnet-copi').value = c.copi || '';
  majChoix('carnet-fonction', c.fonction);
  majChoix('carnet-regles', c.regles);
  if (document.activeElement !== $('carnet-approches')) $('carnet-approches').value = c.approches;
  if (document.activeElement !== $('carnet-atterrissages')) $('carnet-atterrissages').value = c.atterrissages;
  if (document.activeElement !== $('carnet-mission')) $('carnet-mission').value = c.mission || '';
  const manque = carnet.manquesCarnet(f);
  const acces = carnet.etatAcces();
  const sansReglages = acces !== 'ok';
  $('carnet-envoyer').disabled = envoiEnCours || manque.length > 0 || sansReglages;
  if (!envoiEnCours && !$('carnet-etat').dataset.garde) {
    if (acces === 'sans-reglages') etatCarnet('Réglez d’abord l’adresse du NAS et la clé (menu ☰ → ⚙ Réglages du Carnet de vol).', 'alerte');
    else if (acces === 'refusee') etatCarnet(carnet.MESSAGE_CLE_REFUSEE, 'erreur');
    else if (acces === 'a-tester') etatCarnet(carnet.MESSAGE_A_TESTER, 'alerte');
    else if (manque.length) etatCarnet(`Il manque : ${manque.join(' ; ')}.`, 'alerte');
    else if (c.envoyeLe) etatCarnet(`${c.remplace ? 'Remplacé' : 'Envoyé'} au Carnet le ${dateCourte(c.envoyeLe)}. Un nouvel envoi remplace le vol.`, 'ok');
    else etatCarnet('Prêt à envoyer.');
  }
}

function majListeMissions() {
  const f = ficheCourante();
  const liste = carnet.lireMissions();
  const recherche = $('carnet-mission').value;
  const actuelle = f ? carnetDe(f).mission : '';
  const trouvees = carnet.filtrerMissions(liste.missions || [], recherche === actuelle && document.activeElement !== $('carnet-mission') ? '' : recherche);
  const boite = $('carnet-missions-liste');
  boite.replaceChildren();
  if (document.activeElement === $('carnet-mission') || recherche !== actuelle) {
    for (const m of trouvees.slice(0, 100)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = m;
      b.setAttribute('role', 'option');
      if (m === actuelle) b.classList.add('actif');
      b.addEventListener('pointerdown', (e) => e.preventDefault());
      b.addEventListener('click', () => choisirMission(m));
      boite.appendChild(b);
    }
  }
  const etat = $('carnet-missions-etat');
  if (liste.indisponible) etat.textContent = 'Liste des missions indisponible : tapez le libellé.';
  else if (liste.missions && liste.missions.length) etat.textContent = `${liste.missions.length} mission(s)${liste.majLe ? `, liste du ${dateCourte(liste.majLe) || liste.majLe}` : ''}.`;
  else etat.textContent = carnet.reglagesComplets() ? 'Aucune liste de missions pour l’instant : tapez le libellé.' : '';
}

async function choisirMission(m) {
  const f = ficheCourante();
  const c = carnetDe(f);
  c.mission = m;
  $('carnet-mission').value = m;
  $('carnet-mission').blur();
  carnet.memoriserDefauts(c);
  $('carnet-missions-liste').replaceChildren();
  majVoletCarnet();
  majListeMissions();
  await enregistrer(f);
  for (const g of carnet.propagerCarnet(fiches, fiches.indexOf(f), { mission: m })) await enregistrer(g);
}

async function ouvrirCarnet() {
  const f = ficheCourante();
  if (!f) return;
  await notesUI.fermerEditeur();
  carnetDe(f);
  delete $('carnet-etat').dataset.garde;
  $('carnet-reessayer').hidden = true;
  $('dlg-carnet').hidden = false;
  majVoletCarnet();
  majListeMissions();
  await enregistrer(f);
  // Lecture de la liste des missions (si réseau)
  const r = await carnet.actualiserMissions();
  if (!$('dlg-carnet').hidden) majListeMissions();
  if (r.etat === 'refusee') message(carnet.MESSAGE_CLE_REFUSEE, 'erreur', 10000);
  else if (r.etat === 'indisponible') message(`Liste des missions indisponible.${r.message ? ' ' + r.message : ''}`, 'info', 5000);
}

async function champCarnetModifie(cle, valeur) {
  const f = ficheCourante();
  if (!f) return;
  const c = carnetDe(f);
  c[cle] = valeur;
  const recopie = { [cle]: valeur };
  if (cle === 'regles') recopie.approches = c.approches = valeur === 'VFR' ? '0' : '1';
  if (['avion', 'copi', 'mission'].includes(cle)) carnet.memoriserDefauts(c);
  delete $('carnet-etat').dataset.garde;
  majVoletCarnet();
  await enregistrer(f);
  // Recopié sur les étapes suivantes (déjà ouvertes, pas encore envoyées) ; jamais sur les précédentes.
  for (const g of carnet.propagerCarnet(fiches, fiches.indexOf(f), recopie)) await enregistrer(g);
}

function fermerCarnet() {
  $('dlg-carnet').hidden = true;
  $('carnet-missions-liste').replaceChildren();
}

async function envoyerCarnet() {
  const f = ficheCourante();
  if (!f || envoiEnCours) return;
  const { vol, manque } = carnet.construireVol(f);
  if (!vol) { etatCarnet(`Il manque : ${manque.join(' ; ')}.`, 'alerte'); return; }
  envoiEnCours = true;
  $('carnet-envoyer').disabled = true;
  $('carnet-reessayer').hidden = true;
  etatCarnet('Envoi au Carnet de vol…');
  const r = await carnet.envoyerVol(vol);
  envoiEnCours = false;
  const c = carnetDe(f);
  $('carnet-etat').dataset.garde = '1';
  if (r.etat === 'envoye') {
    c.envoyeLe = new Date().toISOString();
    c.remplace = r.remplace;
    carnet.memoriserDefauts(c);
    await enregistrer(f);
    etatCarnet(r.message, 'ok');
    majMarqueCarnet();
    // F27 : le NAS a confirmé → la fenêtre se ferme seule, le message passe dans la barre grise.
    fermerCarnet();
    message(r.message, 'info', 6000);
  } else {
    etatCarnet(r.message, r.etat === 'injoignable' ? 'alerte' : 'erreur');
    $('carnet-reessayer').hidden = false;
  }
  $('carnet-envoyer').disabled = carnet.manquesCarnet(f).length > 0 || !carnet.accesAutorise();
}

function installerCarnet() {
  $('btn-carnet').addEventListener('click', ouvrirCarnet);
  $('carnet-fermer').addEventListener('click', fermerCarnet);
  $('carnet-envoyer').addEventListener('click', envoyerCarnet);
  $('carnet-reessayer').addEventListener('click', envoyerCarnet);
  $('carnet-avion').addEventListener('input', (e) => { e.target.value = carnet.normaliserAvion(e.target.value); champCarnetModifie('avion', e.target.value); });
  $('carnet-copi').addEventListener('input', (e) => { e.target.value = carnet.normaliserCopi(e.target.value); champCarnetModifie('copi', e.target.value); });
  $('carnet-approches').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, ''); champCarnetModifie('approches', e.target.value); });
  $('carnet-atterrissages').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, ''); champCarnetModifie('atterrissages', e.target.value); });
  $('carnet-mission').addEventListener('input', (e) => { champCarnetModifie('mission', e.target.value); majListeMissions(); });
  $('carnet-mission').addEventListener('focus', majListeMissions);
  $('carnet-mission').addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== $('carnet-mission')) $('carnet-missions-liste').replaceChildren(); }, 200));
  $('carnet-fonction').addEventListener('click', (e) => { const v = e.target.dataset && e.target.dataset.v; if (v) champCarnetModifie('fonction', v); });
  $('carnet-regles').addEventListener('click', (e) => { const v = e.target.dataset && e.target.dataset.v; if (v) champCarnetModifie('regles', v); });

  // Réglages
  const resultatTest = (texte, genre = '') => { const p = $('reglages-test'); p.textContent = texte; p.className = `resultat-test ${genre}`.trim(); p.dataset.etat = genre; };
  const etatReglages = () => {
    const a = carnet.etatAcces();
    $('reglages-etat').textContent = {
      'sans-reglages': 'Aucun réglage enregistré.',
      'a-tester': 'Réglages enregistrés sur cet appareil, connexion pas encore testée : touche Tester (rien n’est envoyé au NAS avant).',
      refusee: carnet.MESSAGE_CLE_REFUSEE,
      ok: 'Réglages enregistrés et testés sur cet appareil.',
    }[a];
  };
  // Clé refusée (envoi, missions, synchro) ou test réussi : volet Carnet et réglages à jour.
  carnet.surChangementAcces(() => { if (!$('dlg-carnet').hidden) majVoletCarnet(); if (!$('dlg-reglages').hidden) etatReglages(); });
  $('btn-reglages').addEventListener('click', () => {
    const r = carnet.lireReglages();
    $('reglage-adresse').value = r.adresse || '';
    $('reglage-cle').value = r.cle || '';
    resultatTest('');
    etatReglages();
    $('dlg-reglages').hidden = false;
  });
  // F31 : « Tester » : UN appel au NAS avec l'adresse et la clé tapées ; réussi → réglages enregistrés, envoi et
  // synchro permis sur cet appareil.
  $('reglages-tester').addEventListener('click', async () => {
    const b = $('reglages-tester');
    if (b.disabled) return;
    b.disabled = true;
    resultatTest('Test en cours…', 'en-cours');
    const adresse = $('reglage-adresse').value, cle = $('reglage-cle').value;
    const r = await carnet.testerConnexion(adresse, cle);
    b.disabled = false;
    if (r.etat === 'ok') {
      carnet.ecrireReglages(adresse, cle);
      $('reglage-adresse').value = carnet.lireReglages().adresse;
      resultatTest('Connexion OK', 'ok');
      etatReglages();
      synchro.reglagesChanges();
      carnet.actualiserMissions().catch(() => {});
    } else {
      resultatTest(r.message, r.etat === 'injoignable' || r.etat === 'attente' ? 'alerte' : 'erreur');
    }
  });
  $('form-reglages').addEventListener('submit', async (e) => {
    e.preventDefault();
    carnet.ecrireReglages($('reglage-adresse').value, $('reglage-cle').value);
    $('dlg-reglages').hidden = true;
    const a = carnet.etatAcces();
    if (a === 'ok') message('Réglages du NAS enregistrés sur cet appareil.', 'info', 3000);
    else if (a !== 'sans-reglages') message('Réglages enregistrés. Touche Tester (⚙ Réglages du Carnet de vol) pour activer l’envoi et la synchro.', 'alerte', 8000);
    synchro.reglagesChanges();
    await carnet.actualiserMissions();
  });
  $('reglages-fermer').addEventListener('click', () => { $('dlg-reglages').hidden = true; });
  $('reglages-oublier').addEventListener('click', async () => {
    if (!await confirmer('Oublier les réglages', 'Effacer l’adresse du NAS et la clé de cet appareil ?', 'Oublier')) return;
    carnet.oublierReglages();
    $('reglage-adresse').value = '';
    $('reglage-cle').value = '';
    $('reglages-etat').textContent = 'Aucun réglage enregistré.';
    synchro.reglagesChanges();
  });
}

// ---------- Balayage ----------
function installerBalayage() {
  // Événements « pointer » (doigt, stylet ou souris) ; touch-action: pan-y laisse le geste horizontal à l'appli.
  let x0 = null, y0 = null, t0 = 0, id = null;
  const scene = $('scene');
  scene.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || notesUI.notesOccupees() || (e.target.closest && e.target.closest('.note, .poignee-note, .editeur-note'))) { x0 = null; return; }
    x0 = e.clientX; y0 = e.clientY; t0 = Date.now(); id = e.pointerId;
  });
  scene.addEventListener('pointercancel', () => { x0 = null; });
  scene.addEventListener('pointerup', (e) => {
    if (x0 === null || e.pointerId !== id) return;
    const dx = e.clientX - x0, dy = e.clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy) && Date.now() - t0 < 800) aller(dx < 0 ? 1 : -1);
  });
}

// ---------- Démarrage ----------
async function demarrer() {
  $('version').textContent = 'v' + VERSION;
  majMargeHaut();
  window.addEventListener('resize', majMargeHaut);
  window.addEventListener('orientationchange', () => setTimeout(majMargeHaut, 300));
  construireZones();
  installerMenu();
  clavier.surChangement(majVue);
  majVue();
  new ResizeObserver(ajusterPage).observe($('scene'));
  ajusterPage();
  installerBalayage();
  installerCarburant();
  installerCarnet();
  notesUI.installerNotes({
    fiche: ficheCourante,
    toutesLesFiches: () => fiches,
    enregistrer,
    confirmer,
    message,
  });

  $('choix-fichiers').addEventListener('change', async (e) => {
    const liste = [...e.target.files];
    e.target.value = '';
    await importer(liste);
  });
  $('btn-prec').addEventListener('click', () => aller(-1));
  $('btn-suiv').addEventListener('click', () => aller(1));
  $('form-saisie').addEventListener('submit', validerSaisie);
  $('saisie-annuler').addEventListener('click', fermerSaisie);
  $('saisie-effacer').addEventListener('click', () => { $('saisie-valeur').value = ''; $('saisie-valeur').focus(); });
  // « + » de FRET : inséré au curseur ; le bouton ne prend pas le focus (le clavier reste ouvert, le curseur ne saute pas).
  const plus = $('saisie-plus');
  for (const ev of ['pointerdown', 'mousedown', 'touchstart']) plus.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
  const insererPlus = () => {
    const inp = $('saisie-valeur');
    const v = inp.value;
    const a = inp.selectionStart ?? v.length;
    const b = inp.selectionEnd ?? v.length;
    const avant = v.slice(0, a).trimEnd();
    const apres = v.slice(b).trimStart();
    inp.value = `${avant}${avant ? ' ' : ''}+ ${apres}`;
    const p = inp.value.length - apres.length;
    if (document.activeElement !== inp) inp.focus();
    inp.setSelectionRange(p, p);
  };
  // Un toucher iPad (touchstart annulé) ne produit pas toujours de « click » : on insère au relâcher,
  // et le « click » éventuel qui suit ce toucher est ignoré (pas de double « + »).
  let dernierToucher = 0;
  plus.addEventListener('touchend', (e) => { e.preventDefault(); dernierToucher = Date.now(); insererPlus(); }, { passive: false });
  plus.addEventListener('click', () => { if (Date.now() - dernierToucher > 700) insererPlus(); });
  $('saisie-valeur').addEventListener('input', (e) => {
    if (e.target.classList.contains('majuscules')) {
      const p = e.target.selectionStart;
      e.target.value = e.target.value.toUpperCase();
      e.target.setSelectionRange(p, p);
    }
  });
  $('btn-pdf').addEventListener('click', creerPdf);
  $('pdf-partager').addEventListener('click', partagerPdf);
  $('pdf-telecharger').addEventListener('click', telechargerPdf);
  $('pdf-fermer').addEventListener('click', () => { $('dlg-pdf').hidden = true; });
  $('btn-supprimer').addEventListener('click', async () => {
    const f = ficheCourante();
    if (!f) return;
    if (!await confirmer('Supprimer la fiche', `Supprimer la fiche ${etiquette(f)} (étape ${index + 1} / ${fiches.length}) ?`, 'Supprimer')) return;
    notesUI.changementDeFiche();
    fiches.splice(index, 1);
    await stock.supprimerFiche(f.id);
    synchro.noterSuppression(f.id);
    await trierEtNumeroter();
    afficher();
    // Son PDF d'origine est supprimé aussi (sauf s'il sert encore à une autre fiche).
    try { await stock.nettoyerLogs(fiches); } catch (_) { /* rien à nettoyer */ }
  });
  $('btn-log').addEventListener('click', ouvrirLog);
  $('btn-nouvelle').addEventListener('click', async () => {
    if (!await confirmer('Nouvelle journée', fiches.length ? `Effacer les ${fiches.length} fiche(s) en cours ?` : 'Aucune fiche à effacer. Repartir de zéro ?', 'Tout effacer')) return;
    notesUI.changementDeFiche();
    await stock.toutEffacer();
    synchro.noterJournee();
    fiches = []; index = 0;
    afficher();
    message('Toutes les fiches ont été effacées.', 'info', 4000);
  });
  document.addEventListener('keydown', (e) => {
    const ouverts = ['dlg-saisie', 'dlg-confirmer', 'dlg-choix', 'dlg-pdf', 'dlg-carnet', 'dlg-reglages', 'fuel-split-modal'].some((id) => !$(id).hidden);
    if (ouverts || notesUI.enEdition()) {
      if (e.key === 'Escape') { fermerSaisie(); $('dlg-pdf').hidden = true; }
      return;
    }
    if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    if (visionneuseOuverte()) return;
    if (e.key === 'ArrowLeft') aller(-1);
    if (e.key === 'ArrowRight') aller(1);
  });

  // Polices : mêmes mesures à l'écran et dans le PDF.
  try {
    await preparerPolices(window.PDFLib, window.fontkit, lireOctets);
    await Promise.race([
      Promise.all([document.fonts.load('30px "Patrick Hand"'), document.fonts.load('22px "Black Ops One"')]),
      new Promise((r) => setTimeout(r, 4000)),
    ]);
  } catch (e) {
    message(`Polices indisponibles : ${e && e.message ? e.message : e}`, 'erreur');
  }

  try { fiches = await stock.toutesLesFiches(); } catch (e) { fiches = []; message('Stockage local indisponible : les fiches ne seront pas conservées.', 'erreur'); }
  // PDF gardés qu'aucune fiche n'utilise plus (par exemple appli fermée pendant une suppression) : retirés.
  stock.nettoyerLogs(fiches).catch(() => {});
  installerVisionneuse({ apresFermeture: () => { $('btn-log').focus(); } });
  for (const f of fiches) if (!f.notes) f.notes = [];
  await trierEtNumeroter();
  index = 0;
  afficher();

  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  document.body.dataset.pret = '1';
  // Synchro entre les appareils par le NAS (seulement si l'adresse du NAS et la clé sont réglées).
  $('voyant-synchro').addEventListener('click', () => { const v = $('voyant-synchro'); if (v.title) message(v.title, ['erreur', 'refusee'].includes(v.dataset.etat) ? 'erreur' : v.dataset.etat === 'a-tester' ? 'alerte' : 'info', 6000); });
  carnet.migrerAcces(); // v1.9 : appareils déjà synchronisés = déjà testés
  synchro.installerSynchro({ apresDistant, message, voyant: voyantSynchro });
  // Liste des missions (si réseau et réglages) : gardée pour le hors ligne. Lue APRÈS le premier tour de synchro :
  // une clé refusée par la synchro coupe aussi cette lecture (un seul appel refusé, F29).
  setTimeout(() => synchro.attendreTour().then(() => carnet.actualiserMissions()).then((r) => {
    if (r.etat === 'refusee') message(carnet.MESSAGE_CLE_REFUSEE, 'erreur', 10000);
    else if (r.etat === 'indisponible') message('Liste des missions indisponible.', 'info', 4000);
  }).catch(() => {}), 200);
}

demarrer();
