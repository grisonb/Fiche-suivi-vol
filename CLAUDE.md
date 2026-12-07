# Fiche de suivi de vol — règles du projet

PWA iPad (Safari, écran d'accueil) qui importe des logs de nav PDF (DH8D) et remplit la fiche de suivi de vol GASC.
Tout se passe dans le navigateur, aucune bibliothèque ni police chargée depuis un CDN.
**Seule exception réseau** : le volet « Carnet de vol » (`js/carnet.js`) — envoi d'un vol au NAS de l'utilisateur
sur appui du bouton, et lecture de la liste des missions. Aucun autre appel réseau ne doit être ajouté.

## Règles
- **Textes en français** : interface, messages, commentaires, documentation, messages de commit.
- **Version incrémentée à chaque modification livrée** : `js/version.js` ET `sw.js` (même valeur), plus une entrée dans `JOURNAL.md`.
- **Aucune donnée de vol ni donnée personnelle dans le dépôt** : les logs de nav et les valeurs attendues vont dans
  `donnees-privees/` (ignoré par git). Les sorties de test (`tests/sorties/`) sont ignorées aussi.
  Les exemples dans le code et les tests sont fictifs. Le modèle `modele/modele.pdf` est sans métadonnées.
- **Jamais dans le dépôt** : adresse du NAS, clé du Carnet, trigrammes réels, missions réelles, liste des avions.
- **Tests : jamais le vrai NAS**, uniquement le faux NAS local de `tests/commun.cjs` (`/faux-nas/carnet.php`).
- Le projet NPF-Q400 TEST se consulte en **lecture seule** ; dire à l'utilisateur ce qui en est repris.
- **Jamais de `--force`** (push, etc.).
- Avant chaque push : vérifier les fichiers suivis (aucun log, nom, clé, adresse du NAS, trigramme ou mission réels,
  métadonnées PDF), montrer ce qui part et attendre le « OK » tapé par l'utilisateur.
- Mise en page de la fiche (coordonnées, polices, couleurs) : validée, **ne pas changer** sans demande (`js/fiche.js`).
- L'écran et le PDF doivent rester strictement identiques : les largeurs de texte sont mesurées avec les mêmes
  polices (`js/polices.js`) pour l'écran et le PDF.

## Organisation
- `index.html`, `css/app.css`, `js/app.js` : interface (fiche en SVG, saisies, fenêtre carburant G/D/Total).
- `js/analyse.js` : lecture du log (par libellés). `js/fiche.js` : champs, mise en page, calculs (PAX, POB, temps bloc, conso réelle,
  écart Δ) ; `formesFiche` = formes dessinées par-dessus le modèle (ovale du délestage redessiné, triangle Δ), écran et PDF.
- `js/polices.js` : polices (Helvetica, Black Ops One, Patrick Hand), mesures et incorporation dans le PDF.
- `js/notes.js` (modèle, mise en page, PDF) et `js/notes-ui.js` (tracé, déplacement, éditeur, guides, copier/coller) : notes.
- `js/carnet.js` : volet Carnet de vol (réglages, valeurs gardées, envoi, missions). Valeurs par étape (`f.carnet`) :
  reprises de l'étape précédente à la première ouverture, un changement est recopié sur les étapes suivantes non envoyées.
- `js/reimport.js` : réimport d'un log du même vol (date + départ + arrivée) : liste des changements, mise à jour
  qui garde les saisies ; mini décollage par défaut (`miniKgAuto` / `miniCodeAuto` = valeur venue du log, non tapée).
- `js/clavier.js` : partie visible de l'écran (visualViewport) quand le clavier est ouvert ; fenêtres et barre des notes
  s'y placent. Les tests simulent le clavier avec `window.__vueTest = { offsetTop, height }` + l'événement `fsv-vue`.
- `js/impression.js` : PDF A4 paysage, 2 fiches par feuille (réduction 70,71 %).
- `js/stockage.js` : IndexedDB, base version 2 : magasins `fiches` et `logs` (PDF d'origine des logs, clé = SHA-256,
  champ `log` de la fiche ; jamais envoyé ; supprimé avec sa fiche et à la nouvelle journée).
  `sw.js` : cache hors ligne (liste des fichiers à tenir à jour).
- `js/visionneuse.js` : bouton LOG, PDF du log en plein écran dans l'appli (pdf.js, zoom pincement / − +, Fermer).
- `vendor/` : pdf.js, pdf-lib, fontkit, copiés depuis `node_modules`. `polices/` : TTF + licences OFL.
- `outils/` : `nettoyer-modele.mjs` (modèle sans métadonnées), `fabriquer-images.cjs` (fond de fiche + icônes
  `icones/app-*.png` à partir de `icones/app-1024.png` ; avec une image en argument, elle est d'abord réencodée sans
  métadonnées dans `app-1024.png`). Icônes à coins carrés, sans « maskable ».

## Tests
- `node tests/analyse.test.mjs` : analyseur, arrondis, calculs (Node sous WSL).
- `outils/nodew.sh tests/app.test.cjs` : bout en bout dans Playwright **WebKit** (Node et Playwright côté Windows),
  avec le faux NAS ; images et mesures de position dans `tests/sorties/`.
- `outils/nodew.sh tests/positions.test.cjs` : seulement la mesure des positions sur le PDF (`tests/positions.cjs`,
  aussi utilisé par la suite complète) → `tests/sorties/mesures-positions.txt`.
- Le faux NAS refuse tout appel sans `&v=2` (vrai 401 en HTML, comme le serveur web du NAS) ; modes `erreur-403`, `erreur-405`, `erreur-500`.
- Tous demandent `donnees-privees/navlog-exemple.pdf` et `donnees-privees/attendu.json`.
