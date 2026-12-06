// Fiche de suivi de vol — application principale. Tout se passe dans le navigateur : aucun envoi réseau.
import { VERSION } from './version.js';
import { CHAMPS, CHAMPS_LOG, champ, textesFiche, normaliser, valeurPourSaisie, cleTri, S } from './fiche.js';
import { analyserLog, lireElementsPdf } from './analyse.js';
import { genererPdf } from './impression.js';
import * as stock from './stockage.js';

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

const manquants = (f) => CHAMPS_LOG.filter((k) => !f[k]);
const etiquette = (f) => `${f.dep || '????'} – ${f.arr || '????'}`;

let minuterieMessage = null;
function message(texte, genre = 'info', duree = 0) {
  const m = $('message');
  clearTimeout(minuterieMessage);
  m.textContent = texte;
  m.className = 'message' + (genre !== 'info' ? ' ' + genre : '');
  m.hidden = !texte;
  if (duree) minuterieMessage = setTimeout(afficherMessageFiche, duree);
}

// Message permanent : champs manquants de la fiche affichée.
function afficherMessageFiche() {
  const f = fiches[index];
  if (!f) { message(''); return; }
  const m = manquants(f);
  if (m.length) message(`Champs non trouvés dans le log, à taper (cases orange) : ${m.map((k) => champ(k).libelle).join(', ')}.`, 'alerte');
  else message('');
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
    r.addEventListener('click', () => ouvrirSaisie(c.cle));
  }
}

function afficher() {
  const n = fiches.length;
  if (index >= n) index = Math.max(0, n - 1);
  const f = fiches[index];
  $('vide').hidden = n > 0;
  $('indication').textContent = n ? `Étape ${index + 1} / ${n}` : 'Aucune fiche';
  $('btn-prec').disabled = index <= 0;
  $('btn-suiv').disabled = index >= n - 1;
  $('btn-supprimer').disabled = !n;
  $('btn-pdf').disabled = !n;

  const gt = $('calque-textes');
  const gm = $('calque-manquants');
  gt.replaceChildren();
  gm.replaceChildren();
  if (!f) return;
  for (const t of textesFiche(f)) {
    const e = el('text', {
      x: t.x, y: t.y, 'font-size': (t.taille / S).toFixed(2), class: 'texte', 'data-cle': t.cle,
      'text-anchor': t.align === 'd' ? 'end' : t.align === 'c' ? 'middle' : 'start',
    }, gt);
    e.textContent = t.t;
  }
  for (const k of manquants(f)) {
    const [x, y, l, h] = champ(k).zone;
    el('rect', { x, y, width: l, height: h, rx: 10, class: 'manquant', 'data-cle': k }, gm);
  }
  afficherMessageFiche();
}

function aller(delta) {
  const i = index + delta;
  if (i < 0 || i >= fiches.length) return;
  index = i;
  afficher();
}

// ---------- Saisie d'une case ----------
let saisieCle = null;

function ouvrirSaisie(cle) {
  const f = fiches[index];
  if (!f) return;
  const c = champ(cle);
  saisieCle = cle;
  const inp = $('saisie-valeur');
  $('saisie-titre').textContent = c.libelle;
  $('saisie-erreur').hidden = true;
  inp.classList.toggle('majuscules', c.type === 'oaci' || c.type === 'indicatif');
  inp.setAttribute('autocapitalize', c.type === 'oaci' || c.type === 'indicatif' ? 'characters' : 'off');
  const aides = {
    nombre: 'Nombre entier.', oaci: 'Code OACI (4 lettres).', indicatif: 'Lettres et chiffres après MILAN (ex. 4K).',
    date: 'Format JJ/MM/AAAA (ou 8 chiffres JJMMAAAA).', heure: 'Heure UTC : 4 chiffres, ex. 1145.',
    dixieme: 'Heures et dixièmes, ex. 1.3',
  };
  if (c.type === 'nombre' || c.type === 'heure') inp.inputMode = 'numeric';
  else if (c.type === 'dixieme') inp.inputMode = 'decimal';
  else if (c.type === 'date') inp.inputMode = 'numeric';
  else inp.inputMode = 'text';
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

async function validerSaisie(ev) {
  ev.preventDefault();
  const f = fiches[index];
  if (!f || !saisieCle) return fermerSaisie();
  const c = champ(saisieCle);
  const r = normaliser(c.type, $('saisie-valeur').value);
  if (!r.ok) {
    $('saisie-erreur').textContent = r.erreur;
    $('saisie-erreur').hidden = false;
    return;
  }
  f[saisieCle] = r.valeur;
  fermerSaisie();
  const id = f.id;
  if (c.cle === 'date' || c.cle === 'etd') { trier(); index = fiches.findIndex((x) => x.id === id); }
  afficher();
  await stock.enregistrerFiche(f);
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

async function importer(fichiers) {
  if (!fichiers.length) return;
  message(`Lecture de ${fichiers.length} log(s)…`);
  const lib = await pdfjs();
  const ajoutees = [];
  const erreurs = [];
  const doublons = [];
  for (const fic of fichiers) {
    try {
      const octets = new Uint8Array(await fic.arrayBuffer());
      const els = await lireElementsPdf(lib, octets);
      const { champs, manquants: m } = analyserLog(els);
      if (m.length === CHAMPS_LOG.length) { erreurs.push(`${fic.name} : ce n’est pas un log de nav reconnu`); continue; }
      const dup = fiches.find((x) => champs.dep && x.dep === champs.dep && x.arr === champs.arr && x.date === champs.date && x.etd === champs.etd);
      if (dup) { doublons.push(etiquette(champs)); continue; }
      const f = { id: nouvelId(), cree: Date.now() + ajoutees.length, ...champs, etape: '', miniKg: '', miniCode: '' };
      fiches.push(f);
      ajoutees.push(f);
      await stock.enregistrerFiche(f);
    } catch (e) {
      erreurs.push(`${fic.name} : lecture impossible (${e && e.message ? e.message : e})`);
    }
  }
  trier();
  if (ajoutees.length) index = fiches.indexOf(ajoutees[0]);
  afficher();
  const parties = [];
  if (ajoutees.length) parties.push(`${ajoutees.length} log(s) importé(s).`);
  const incompletes = ajoutees.filter((f) => manquants(f).length);
  if (incompletes.length) parties.push(`Champs à taper : ${incompletes.map((f) => `${etiquette(f)} (${manquants(f).map((k) => champ(k).libelle).join(', ')})`).join(' ; ')}.`);
  if (doublons.length) parties.push(`Déjà importé(s), ignoré(s) : ${doublons.join(', ')}.`);
  if (erreurs.length) parties.push(erreurs.join(' ; ') + '.');
  message(parties.join(' '), erreurs.length ? 'erreur' : incompletes.length ? 'alerte' : 'info', erreurs.length || incompletes.length ? 0 : 6000);
}

// ---------- PDF à imprimer ----------
async function creerPdf() {
  if (!fiches.length) return;
  message('Création du PDF…');
  try {
    const modele = new Uint8Array(await (await fetch('modele/modele.pdf')).arrayBuffer());
    const octets = await genererPdf(window.PDFLib, modele, fiches);
    const d = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(fiches[0].date || '');
    const nom = `fiches-suivi-vol${d ? `-${d[3]}-${d[2]}-${d[1]}` : ''}.pdf`;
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
    await navigator.share({ files: [fichier], title: 'Fiches de suivi de vol' });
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

// ---------- Balayage ----------
function installerBalayage() {
  // Événements « pointer » (doigt, stylet ou souris) ; touch-action: pan-y laisse le geste horizontal à l'appli.
  let x0 = null, y0 = null, t0 = 0, id = null;
  const scene = $('scene');
  scene.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary) { x0 = null; return; }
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
  construireZones();
  installerBalayage();

  $('choix-fichiers').addEventListener('change', async (e) => {
    const liste = [...e.target.files];
    e.target.value = '';
    await importer(liste);
  });
  $('btn-prec').addEventListener('click', () => aller(-1));
  $('btn-suiv').addEventListener('click', () => aller(1));
  $('form-saisie').addEventListener('submit', validerSaisie);
  $('saisie-annuler').addEventListener('click', fermerSaisie);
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
    const f = fiches[index];
    if (!f) return;
    if (!await confirmer('Supprimer la fiche', `Supprimer la fiche ${etiquette(f)} (étape ${index + 1} / ${fiches.length}) ?`, 'Supprimer')) return;
    fiches.splice(index, 1);
    await stock.supprimerFiche(f.id);
    afficher();
  });
  $('btn-nouvelle').addEventListener('click', async () => {
    if (!await confirmer('Nouvelle journée', fiches.length ? `Effacer les ${fiches.length} fiche(s) en cours ?` : 'Aucune fiche à effacer. Repartir de zéro ?', 'Tout effacer')) return;
    await stock.toutEffacer();
    fiches = []; index = 0;
    afficher();
    message('Toutes les fiches ont été effacées.', 'info', 4000);
  });
  document.addEventListener('keydown', (e) => {
    if (!$('dlg-saisie').hidden || !$('dlg-confirmer').hidden || !$('dlg-pdf').hidden) {
      if (e.key === 'Escape') { fermerSaisie(); $('dlg-pdf').hidden = true; }
      return;
    }
    if (e.key === 'ArrowLeft') aller(-1);
    if (e.key === 'ArrowRight') aller(1);
  });

  try { fiches = await stock.toutesLesFiches(); } catch (e) { fiches = []; message('Stockage local indisponible : les fiches ne seront pas conservées.', 'erreur'); }
  trier();
  index = 0;
  afficher();

  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  document.body.dataset.pret = '1';
}

demarrer();
