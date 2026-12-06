# Fiche de suivi de vol — règles du projet

PWA iPad (Safari, écran d'accueil) qui importe des logs de nav PDF (DH8D) et remplit la fiche de suivi de vol GASC.
Tout se passe dans le navigateur : aucun appel réseau, aucune bibliothèque chargée depuis un CDN.

## Règles
- **Textes en français** : interface, messages, commentaires, documentation, messages de commit.
- **Version incrémentée à chaque modification livrée** : `js/version.js` ET `sw.js` (même valeur), plus une entrée dans `JOURNAL.md`.
- **Aucune donnée de vol ni donnée personnelle dans le dépôt** : les logs de nav et les valeurs attendues vont dans
  `donnees-privees/` (ignoré par git). Les sorties de test (`tests/sorties/`) sont ignorées aussi.
  Les exemples dans le code et les tests sont fictifs. Le modèle `modele/modele.pdf` est sans métadonnées.
- **Jamais de `--force`** (push, etc.).
- Avant chaque push : vérifier les fichiers suivis (aucun log, aucun nom, métadonnées PDF), montrer ce qui part
  et attendre le « OK » tapé par l'utilisateur.
- Mise en page de la fiche (coordonnées, police Helvetica-Bold, couleur #0b2a8a) : validée, **ne pas changer** (`js/fiche.js`).

## Organisation
- `index.html`, `css/app.css`, `js/app.js` : interface.
- `js/analyse.js` : lecture du log (par libellés). `js/fiche.js` : champs, mise en page, saisies.
- `js/impression.js` : PDF A4 paysage, 2 fiches par feuille (réduction 70,71 %).
- `js/stockage.js` : IndexedDB. `sw.js` : cache hors ligne (liste des fichiers à tenir à jour).
- `vendor/` : pdf.js (lecture) et pdf-lib (écriture), copiés depuis `node_modules`.
- `outils/` : `nettoyer-modele.mjs` (modèle sans métadonnées), `fabriquer-images.cjs` (fond de fiche + icônes).

## Tests
- `node tests/analyse.test.mjs` : analyseur et arrondi (Node sous WSL).
- `outils/nodew.sh tests/app.test.cjs` : bout en bout dans Playwright **WebKit** (Node et Playwright côté Windows),
  sans réseau ; images dans `tests/sorties/`.
- Les deux demandent `donnees-privees/navlog-exemple.pdf` et `donnees-privees/attendu.json`.
