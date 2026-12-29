# Fiche Suivi Vol — règles du projet

PWA iPad (Safari, écran d'accueil) qui importe des logs de nav PDF (DH8D) et remplit la fiche de suivi de vol GASC.
Tout se passe dans le navigateur, aucune bibliothèque ni police chargée depuis un CDN.
**Seules exceptions réseau**, toujours vers le NAS de l'utilisateur (adresse intégrée) et seulement si la clé est réglée :
le volet « Carnet de vol » (`js/carnet.js`) — envoi d'un vol sur appui du bouton, lecture de la liste des missions —
et la synchro des fiches entre appareils (`js/synchro.js` → `fiche-sync.php`). Aucun autre appel réseau ne doit être ajouté.

## Règles
- **Textes en français** : interface, messages, commentaires, documentation, messages de commit.
- **Version incrémentée à chaque modification livrée** : `js/version.js` ET `sw.js` (même valeur), plus une entrée dans `JOURNAL.md`.
- **Aucune donnée de vol ni donnée personnelle dans le dépôt** : les logs de nav et les valeurs attendues vont dans
  `donnees-privees/` (ignoré par git). Les sorties de test (`tests/sorties/`) sont ignorées aussi.
  Les exemples dans le code et les tests sont fictifs. Le modèle `modele/modele.pdf` est sans métadonnées.
- **Jamais dans le dépôt** : clé du Carnet / du NAS et tout mot de passe (ni dans les tests, le journal, les captures),
  trigrammes réels, missions réelles, liste des avions.
- **Adresse du NAS AUTORISÉE** (v1.37, F135, décidé le 19/12) : `https://grisonb.synology.me/carnet-api` est écrite dans
  l'appli (`ADRESSE_NAS`, `js/carnet.js` ; services `carnet.php`, `fiche-sync.php`, `fiche-archives.php`). Le mot
  nom de la marque du NAS n'est permis que dans cette adresse. Les tests posent `window.__adresseNasTest` (faux NAS local).
- **Tests : jamais le vrai NAS**, uniquement le faux NAS local de `tests/commun.cjs` (`/faux-nas/carnet.php`, `/faux-nas/fiche-sync.php`,
  `/faux-nas/fiche-archives.php`) : appli servie en local → adresse du faux NAS automatiquement (`js/carnet.js`).
- Le projet NPF-Q400 TEST se consulte en **lecture seule** ; dire à l'utilisateur ce qui en est repris.
- **Jamais de `--force`** (push, etc.).
- Avant chaque push : lancer `outils/verifier-confidentialite.sh` (adresse du NAS acceptée ; clés, mots de passe,
  nom du NAS, chemins et noms personnels, e-mail, OACI réels dans tests / doc bloqués) et vérifier qu'aucun log ni
  métadonnée PDF ne part ; montrer ce qui part et attendre le « OK » tapé par l'utilisateur.
- Mise en page de la fiche (coordonnées, polices, couleurs) : validée, **ne pas changer** sans demande (`js/fiche.js`).
- L'écran et le PDF doivent rester strictement identiques : les largeurs de texte sont mesurées avec les mêmes
  polices (`js/polices.js`) pour l'écran et le PDF.

## Champs lus par l'appli Weight & Balance (contrat, sens unique Suivi → Weight & Balance, clé = n° de FDM)
Dans chaque fiche (étape) : `id`, `fdm`, `date`, `dep`, `arr`, `etape`, `fuelTO`, `conso`, `pax`, `paxBase`, `fret`, `maj`, et
`equipage` (v1.43), `fuelTOAffiche`, `etapeFuelAffiche`, `fuelLdgAffiche` (v1.45), `config`, `psc`, `refuelling`, `avion` (v1.47). **Ne jamais changer leur nom ni leur forme**
sans accord de l'utilisateur.
**Carburants à lire par Weight & Balance** (v1.45) : exactement ce que montre la fiche, en kg, nombres ENTIERS ; `null` = rien
d'affiché ; absents = fiche pas encore complétée (même sens que `null` pour le lecteur : inconnu, ne rien recalculer) :
- `fuelTOAffiche` : ovale Fuel TO (dernière valeur tapée entre la case verte et l'ovale, sinon le log) ;
- `etapeFuelAffiche` : carburant d'étape, ovale central (tapé, sinon le log) ;
- `fuelLdgAffiche` : ovale atterrissage (tapé, sinon celui du log, ou Fuel TO affiché − étape dès qu'un des deux a changé).
`fuelTO` et `conso` (textes) gardent leur sens : `fuelTO` ne contient PAS la case verte. Posés par `poserAffiches` (`js/fiche.js`,
même fonction `valeurAffichee` que l'écran et le PDF) dans `enregistrer` ; anciennes fiches : `completerAffiches` (`js/app.js`),
seulement APRÈS un tour de synchro réussi, « maj » n'avance que si une des 3 valeurs change. Jamais saisis ni envoyés au Carnet.
`equipage` : trigrammes « CDB/PIL/PNC/PNC » lus dans la FDM, cases vides sautées ; vide = rien trouvé, absent = pas de FDM (ou
pas encore relue). Jamais affiché, imprimé ni envoyé au Carnet ; `fiche-sync.php` garde la fiche telle quelle.
Anciennes FDM : `relireEquipages` (`js/app.js`), seulement APRÈS un tour de synchro réussi (sinon une vieille copie
écraserait la version récente du NAS) ; sans NAS : gardé sans changer `maj`, envoyé plus tard (`fsv-equipages-a-envoyer`).
**v1.47** (`fiche-sync.php` garde la fiche telle quelle) ; jamais envoyés au Carnet ; absents = fiche pas encore complétée :
- `config` : texte exact « Pax », « Pax + Tank », « Fret », « Combi », « Combi + Tank », « ECA » ou « ABE » ; défaut « Pax » (M73, M74 :
  ni « ECA » ni « Pax + Tank », `configsPour` dans `js/carnet.js`). Volet Carnet, pas imprimé ;
- `psc` : « ABC / DEF » (espace-barre-espace, 2 trigrammes au plus), "" si aucun : PNC de la FDM (`pnc` de l'étape de la FDM), ou tapé (`pscManuel` : jamais
  écrasé par une FDM). Volet Carnet, pas imprimé ;
- `refuelling` : true / false (défaut false) : ovale Fuel TO en bleu + « REFUELLING », écran et PDF, cette étape seulement, aucun calcul.
- `avion` : appareil de l'étape, texte « M73 » à « M80 », JAMAIS vide (absent = fiche pas encore complétée). C'est le numéro AFFICHÉ
  dans le volet Carnet, même seulement proposé. Numéro proposé (`avionPropose`, `js/carnet.js`) : celui tapé sur l'étape précédente
  la plus proche du MÊME JOUR (`carnet.avionChoisi`), sinon l'en-tête du log « in MILAN78 » (`avionLog`), sinon « M75 » ; plus jamais
  l'avion de la dernière mission. Numéro tapé hors de M73–M80 : log, sinon « M75 ». JAMAIS la case MILAN (`indicatif` = indicatif
  radio) ni la coque F98. Pas imprimé ; tenu à jour par `majAvion` dans `enregistrer`. L'envoi au Carnet envoie le numéro affiché.
**Hors contrat** (v1.55) : `saisieCompagnie` : true = étape marquée « saisie dans le logiciel compagnie » (carte grise du Récapitulatif), absent
sinon. Synchronisé ; jamais imprimé, ni envoyé au Carnet, ni lu par Weight & Balance.
`config` et `psc` : recopiés sur les étapes suivantes du MÊME JOUR pas encore envoyées (`propagerFiche`), volet ouvert ou non, jamais
par-dessus une valeur changée à la main sur l'étape (`configManuel`, `pscManuel` = true ; `'recopie'` = PSC recopié). Anciennes
fiches : `poserDefauts` dans `completerAffiches`, seulement APRÈS un tour de synchro réussi, par `enregistrerAuto` (« maj » + 1 ms).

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
- `js/stockage.js` : IndexedDB, base version 3 (v1.14) : magasins `fiches`, `logs` et `sauvegardes` (copie 7 jours des
  fiches effacées par la synchro, F60) (PDF d'origine des logs, clé = SHA-256,
  champ `log` de la fiche ; jamais envoyé ; supprimé avec sa fiche et à la nouvelle journée).
  `sw.js` : cache hors ligne (liste des fichiers à tenir à jour).
- `js/synchro.js` : synchro des fiches par le NAS (`fiche-sync.php` v1, à côté de `carnet.php` qui n'est **jamais**
  modifié ; même adresse et même clé). Actions `etat`, `synchro` (modifs, suppressions, « journée », curseur `rev`),
  `pdf-presents`, `pdf-envoyer` (morceaux de 256 Ko), `pdf-lire`. Plus récent `maj` gagne, marques de suppression
  30 jours. File d'attente dans localStorage `fsv-synchro`. Paquet d'installation NAS (script, installateur, retour
  arrière, guide) : `donnees-privees/nas-fiche-sync/` (ignoré par git).
  `fiche-sync.php` v2 (v1.9) : compteur d'essais de clé à lui (`fiche-sync/essais.json`), séparé de `carnet.php`.
- **Règle v1.46 : ce que l'appli complète toute seule ne « rajeunit » jamais une fiche** : `enregistrerAuto` (`js/app.js`) →
  `synchro.noterAuto` (« maj » + 1 ms, refusé si la fiche a été effacée ici) ; `enregistrer` seulement pour un geste de
  l'utilisateur. Effacer : `noterSuppression(x)` / `noterJournee(enregs)` AVANT d'effacer le magasin. `effaces` (60 jours,
  `fsv-synchro`) : une version pas plus récente n'est jamais reprise du NAS ; `retirerRevenantes` nettoie l'appareil (copie
  7 jours). Effacement non envoyé depuis plus de 24 h : question (`demanderAnciens`), plus d'abandon en silence.
- Accès au NAS (v1.9, `js/carnet.js`) : localStorage `fsv-nas-acces` = `{teste, refus}` (empreinte adresse intégrée + clé ; réglages `fsv-carnet-reglages` = `{cle}` seulement depuis la v1.37).
  `etatAcces()` → `sans-reglages` | `a-tester` | `refusee` | `ok` ; envoi, missions et synchro seulement si `ok`.
  « Tester » (`testerConnexion`, POST `carnet.php?action=test&v=2`) → `ok` ; un 401 n'importe où → `refusee` (plus
  aucun appel). Migration : réglages présents + `fsv-synchro.derniere` → déjà testé.
- `js/visionneuse.js` : PDF d'origine en plein écran dans l'appli (pdf.js, zoom au pincement seulement depuis la v1.10,
  boutons Partager / Actualiser Fiche optionnels, Fermer). `visionneuse.dataset.zoom` = zoom en % (tests).
- v1.10 : `js/documents.js` : type d'un PDF importé (`typePdf` : log, fdm, flyops, fuel ou null), lecture FLYOPS
  (`lireFlyops`) et FUEL (`lireFuel`), rattachement des FUEL aux étapes (`fuelsPour`, ±3 h). `js/fdm.js` : lecture
  de la FDM et valeurs reportées (numéro, étape, copilote, indicatif ; drapeaux `fdmManuel`, `etapeSource`,
  `indicatifSource`, `carnet.copiManuel`). FDM, FLYOPS et FUEL sont des enregistrements du magasin `fiches` avec
  `type` ('fdm', 'flyops', 'fuel' ; v1.13 : 'gendec', 'crew', 'divers'), PDF dans `logs` (champ `log`) : la synchro et
  Nouvelle journée les traitent comme des fiches ; `separer()` (app.js) les range dans des listes à part. GENDEC /
  CREW : un enregistrement par page (`lirePagesVol`, `idPageVol` dans `documents.js`) = PDF d'une seule page, rattaché
  par date + départ + arrivée + rang (`pageVolDe`). DIVERS : `masques` = fiches où il est caché (`diversDe`). Aucune
  vraie FDM / FLYOPS / FUEL / Order / GENDEC / crew manifest dans le dépôt : faux PDF fabriqués par
  `tests/fausse-fdm.cjs`, `tests/faux-docs.cjs` et `tests/faux-vol.cjs`.
- `js/retour.js` (v1.12) : touche / geste retour = Fermer de la fenêtre du dessus (une entrée d'historique « garde »
  tant qu'une fenêtre est ouverte, suivie par l'attribut `hidden` ; `dataset.retourGarde` pour les tests). Toute
  nouvelle fenêtre doit être ajoutée à la liste d'`installerRetour` dans `app.js`.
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
- `outils/nodew.sh tests/synchro.test.cjs` : synchro entre deux appareils, NAS éteint, clé fausse, téléphone
  412×915 et paysage, couleurs de la barre (faux `fiche-sync.php` en JS dans `tests/commun.cjs` ; avec
  `VRAI_SYNC=<url>` et `WSLENV=VRAI_SYNC`, relais vers le vrai PHP lancé en local, voir
  `donnees-privees/nas-fiche-sync/tests/avec-vrai-php.sh`).
- `outils/nodew.sh tests/v18.test.cjs` : barre d'état simulée (iPad écran d'accueil, téléphone à encoche, PC),
  fenêtre Carnet fermée après envoi, boutons Fermer rouges ; captures `f26-*`, `f27-*`, `f28-*`.
- `outils/nodew.sh tests/v19.test.cjs` : bouton Tester (4 messages), clé refusée puis 31 min simulées sans aucun appel
  (horloge Playwright), retest obligatoire, migration v1.8, marque « envoyé » gardée (F30) ; captures `v19-*`.
- `node tests/fdm.test.mjs` et `node tests/documents.test.mjs` : lecteurs FDM, FLYOPS, FUEL, Order, GENDEC, CREW sur de faux PDF.
- `outils/nodew.sh tests/v110.test.cjs` : F32 à F42 (case FDM, centres PAX/étape mesurés à l'écran et dans le PDF,
  corbeille, FDM, Actualiser, Partager, FLYOPS, FUEL, synchro vers un 2e appareil, Nouvelle journée, barre en
  portrait iPad et téléphones) ; captures `v110-*`.
- `outils/nodew.sh tests/v112.test.cjs [dossier de la v1.11]` : test court de la touche retour (chaque fenêtre,
  fenêtres empilées, aucun appui perdu) ; barre comparée à la v1.11 si son dossier est donné.
- `outils/nodew.sh tests/v113.test.cjs` : test ciblé de la v1.13 (menu, Order, GENDEC, CREW, DIVERS, remplacement,
  barre iPad paysage / portrait / téléphone 360 et 412, touche retour, synchro vers un 2e appareil, non-régression
  rapide) ; captures `v113-*`.
- `outils/nodew.sh tests/v114-synchro.test.cjs [dossier d'une autre version]` : F60 (appareil vide, suppressions de
  plus de 24 h, suppression volontaire, Nouvelle journée avec question Oui / Non, récupération).
- `outils/nodew.sh tests/v114.test.cjs` : F52 à F59 + import, Carnet, PDF ; captures `v114-*` (téléphone 360, iPad).
- `outils/nodew.sh tests/v115.test.cjs [dossier de la v1.14]` : F61 à F71 + import, Carnet, PDF ; mesure du centrage avant / après ;
  vrai pincement dans Chromium ; captures `v115-*` (téléphone 360, iPad paysage).
- `outils/nodew.sh tests/v115-reimport.test.cjs` : F72 (réimport par type : LOG, FDM, CREW, FLYOPS, FUEL, GENDEC, W&B, DIVERS).
- `outils/nodew.sh tests/v116.test.cjs` : F62 bis (gestes de la visionneuse : vrais gestes tactiles dans Chromium mobile,
  événements pointer à deux doigts dans WebKit), F61 bis, F73 + import, Carnet, PDF ; captures `v116-*`.
- `outils/nodew.sh tests/v117.test.cjs` : F74 (zoom de la fiche : vrais gestes tactiles Chromium mobile, pointer à
  deux doigts WebKit ; case, note, déplacement de note à 250 %), F75, F76 (mesure des H écran et PDF), visionneuse,
  Carnet, PDF ; captures `v117-*`.
- `outils/nodew.sh tests/v118.test.cjs` : F77 (doigt fantôme), F78, F79, F80, F81, F82 (Récapitulatif de nuit), F83,
  F84 (sombre en direct, PDF clair), F85 (archiver, effacer, rouvrir, reprendre, exporter, réimporter), F86 + Carnet,
  PDF ; captures `v118-*` (téléphone 360 px et iPad paysage, clair et sombre). Terrains fictifs servis par le test.
- `CARNET_DIR="<dossier du Carnet>" node tests/v118-nuit.test.mjs` : règle de nuit comparée au code du Carnet (LU seulement).
- `outils/nodew.sh tests/v119.test.cjs` : F87 (archives sur le NAS : faux `fiche-archives.php` du serveur de test, modes
  ok / absent / hors ligne ; deux appareils : file d'envoi, liste mélangée, ouverture depuis le NAS, supprimer partout),
  F88 (chaque message : succès, échec, annulation), Carnet ; captures `v119-*`. Avec le vrai script en local :
  paquet NAS privé, `tests/avec-vrai-php.sh` (relais `VRAI_ARCHIVES`).
- `outils/nodew.sh tests/v120.test.cjs` : F89 (Récapitulatif en bulles : iPad paysage / portrait, téléphone 360 / 412,
  clair / sombre, contrôle des chevauchements et des colonnes), F90 (historique Annuler par fiche : coller, supprimer,
  mélange, bandeau + flèche, synchro reçue), F91 (menu) ; captures `v120-*`.
- `outils/nodew.sh tests/v121.test.cjs` : F92 (PAX 2 → 1 → 0 → 2, total / POB, écran, sombre, PDF, recopie, synchro,
  Supprimer la saisie), F93 (bulle nuit 360 / 412 clair / sombre), F94 (bulle des messages : import, fiche défilée,
  synchro, toucher), F95 (pleine largeur 1080 / 1024 / PC, Fiche entière, zoom, étape, taps, notes) ; captures `v121-*`.
- `outils/nodew.sh tests/v122.test.cjs` : F96 (bascule unique vers Fiche entière, modèle à sa taille d'avant, zone des
  notes pleine largeur 1080 / 1024 / PC, nouvelle note à gauche, déplacement à droite puis en bas, zoom, sombre, PDF,
  synchro iPad → téléphone 412 / 360 / iPad portrait, note atteignable, archive rouverte) ; captures `v122-*`.
- `outils/nodew.sh tests/v123.test.cjs` : F97 (aucun pointillé, trait noir au haut de la zone des notes et pleine
  largeur, 1080 clair / sombre, téléphone 412, une note créée puis déplacée) ; captures `v123-*`.
- `outils/nodew.sh tests/v124.test.cjs` : F98 (case MILAN : « as MILAN7L » → 7L, « as M75 » → 75, FDM « MILAN 3X »
  gagne, valeur tapée gardée au réimport, rien → vide).
- `outils/nodew.sh tests/v125.test.cjs` : F98 avec un log fictif de structure ForeFlight (import et Actualiser Fiche,
  « as MILAN7L » → 7L), cache hors ligne rempli avec « ?v=VERSION », F99 (Partager : téléchargement sur PC, partage sur iPad).
- `outils/nodew.sh tests/v126.test.cjs` : F100 (frais d'escale du panneau Carnet : J.1 recopié au même jour, J.2 proposé le
  lendemain, une seule case, faux NAS : `frais: { type }` seulement si cochée, envoi normal) ; captures `v126-*`.
- `outils/nodew.sh tests/v127.test.cjs` : F101 (téléphone : même largeur du modèle avec / sans note large, note atteinte en
  glissant), F102 (approches 3 + 1 + 2 + 1 de nuit, jour 7, TOTAL 8, case nuit + petite case), F104 (2 dégagements alignés,
  1 dégagement comme avant, PDF, valeur tapée gardée), import + envoi au Carnet ; captures `v127-*`.
- `outils/nodew.sh tests/v128.test.cjs` : F105 (2 dégagements : écarts MILAN / ALT 1 / ALT 2 / ovale FL, 1 dégagement
  comme la v1.27, PDF), Récapitulatif F106-F117 (couleurs, nuit, dixièmes noirs, colonnes, totaux ; iPad, 360, 412, clair
  et sombre), F103 (LOC → UTC à l'envoi, fuseaux différents, recopie, terrain inconnu), import + envoi ; captures `v128-*`.
- `outils/nodew.sh tests/v129.test.cjs` : F119 (envoi groupé au Carnet depuis le Récapitulatif : compteur, question, déjà
  envoyée jamais renvoyée, étape sans heures sautée, fenêtre de fin, « Tout est envoyé ✓ », hors ligne, clé refusée = arrêt),
  F118 (« saisie: loc »), envoi à l'unité express ; captures `v129-*`.
- `outils/nodew.sh tests/v130.test.cjs` (avec `ANCIEN_V129` = dossier de la v1.29 tiré par `git archive`, passé par
  `WSLENV=ANCIEN_V129/p`) : F121 (téléphone : fiche bord à bord avec une note plus large des deux côtés, recadrage si le
  défilement est perdu, note atteignable), F120 (Récapitulatif téléphone 360 / 412, clair et sombre), iPad et PC = v1.29 ;
  captures `v130-*`.
- `outils/nodew.sh tests/v131.test.cjs` (avec `ANCIEN_V130` = dossier de la v1.30 tiré par `git archive`, passé par
  `WSLENV=ANCIEN_V130/p`) : F122 (téléphone 360 / 412 : note « iPad » entière à l'ouverture, zone réduite d'un seul
  facteur, aucun glissement ; note créée puis déplacée : vraies coordonnées, même place sur iPad), iPad et PC = v1.30 ;
  captures `v131-*`. (Les contrôles F121 du test v130 ne s'appliquent plus.)
- `outils/nodew.sh tests/v132.test.cjs` (avec `ANCIEN_V131` = dossier de la v1.31, `WSLENV=ANCIEN_V131/p`) : F123 (heures du
  Récapitulatif téléphone agrandies dans leur bulle, 360 / 412, clair et sombre, avec et sans LOC) ; captures `v132-*`.
- `outils/nodew.sh tests/v133.test.cjs` (avec `ANCIEN_V132` = dossier de la v1.32, `WSLENV=ANCIEN_V132/p`) : F124 (heures
  compactes à la taille du trajet sur téléphone, « L » sous le tiret ; iPad et PC sans LOC inchangés) ; captures `v133-*`.
- `outils/nodew.sh tests/v134.test.cjs` (avec `ANCIEN_V133` = dossier de la v1.33, `WSLENV=ANCIEN_V133/p`) : F126 à F131
  (ovales carburant recalculés, valeur du log, chevauchement des horaires, notes : butée, poussée, vitesse) ; captures `v134-*`.
- `outils/nodew.sh tests/v135.test.cjs` : F132 (heure tapée sans effet sur l'ordre des étapes, fiches mélangées remises en
  ordre, import normal, envoi groupé au Carnet dans l'ordre) ; captures `v135-*`.
- `outils/nodew.sh tests/v136.test.cjs` (avec `ANCIEN_V135` = dossier de la v1.35, `WSLENV=ANCIEN_V135/p`) : F133 (IFR / VFR
  sous la durée du Récapitulatif, iPad paysage et portrait, téléphone 360 / 412) ; captures `v136-*`.
- `outils/nodew.sh tests/v137.test.cjs` : F135 (adresse du NAS intégrée, Réglages : la clé seule, appareil déjà réglé
  migré sans nouvelle saisie : synchro, archives et Carnet sur le faux NAS ; zéro appel au vrai NAS) ; captures `v137-*`.
  Les anciens tests posent `window.__adresseNasTest` à la place de la case d'adresse.
- `outils/nodew.sh tests/v138.test.cjs` : F136 (Réglages : Connexion / Déconnexion, appareil déjà testé directement
  connecté, déconnexion sans rien effacer, refus plus tard → case + message ; faux NAS) ; captures `v138-*`.
  Les anciens tests qui cliquent `#reglages-oublier` ou attendent les anciens textes « Clé / Tester » sont périmés.
- `outils/nodew.sh tests/v139.test.cjs` : F138 (logs ForeFlight ancien anglais / nouveau anglais / nouveau français, PDF fictifs :
  tableau FUEL, 2 dégagements, réimport anglais → français, FDM, synchro sur le faux NAS) et F139 (v1.40 : un seul dégagement :
  carburant = USED de son tableau ALTERNATE, tableau FUEL en secours).
- `outils/nodew.sh tests/v141.test.cjs` : F139 SLOT (une case, CNL, historique, vider, réimport, reprise des fiches à 2 slots,
  archive, synchro sur le faux NAS, pixels écran et PDF) ; captures `v142-*`. `f.slot1` = slot actif (« HHMM », « CNL » ou
  vide), `f.slotHisto` = [{ v, t }] ; `slot2` n'existe plus (repris par `migrerSlot`, appelé dans `separer`). Les parties
  `slot2` de app.test, v110 et v117 sont périmées.
- `outils/nodew.sh tests/v143.test.cjs` : équipage de la FDM dans chaque étape (import, FDM remplacée, « Actualiser Fiche »,
  ancienne FDM relue une fois, vieille copie jamais par-dessus une récente, archive, export, reprise, synchro, Carnet identique).
- `outils/nodew.sh tests/v144.test.cjs` : F141 (atterrissage = Fuel TO affiché − étape, calculé par `ovalesCarburant`, jamais écrit
  dans la fiche ; repères `fuelLdgMode` 'main' / 'log' et `fuelTOForce` tenus par `carburantChange`), F142 (« Valeur LOG » dans les
  20 cases de `CHAMPS_VALEUR_LOG`, « Valeur FDM » : n° FDM, étape, MILAN), PDF, synchro ; captures `v144-*`. Faux logs :
  `tests/faux-log.cjs` (partagé avec v139). Le contrôle « ni ligne ni bouton » et l'ancien libellé du test v134 sont périmés.
- `outils/nodew.sh tests/v145.test.cjs` : carburants affichés (`fuelTOAffiche`, `etapeFuelAffiche`, `fuelLdgAffiche`) = écran dans chaque cas
  de saisie, anciennes fiches complétées après la synchro seulement, appareil hors ligne, archive, export, reprise, Carnet.
- `outils/nodew.sh tests/v146.test.cjs [cas,cas…]` : une fiche effacée ne revient plus seule (supprimer, journee, oui, non, vieux,
  calcul, synchro, jumelles) ; long d'un seul tenant : lancer les cas en parallèle.
- `outils/nodew.sh tests/v147.test.cjs [ovale,carnet,avion,champs]` : Refuelling, Configuration, PSC, avion et leurs champs (parties à lancer en parallèle).
- `outils/nodew.sh tests/v148.test.cjs [fenetres,pdf,ecran,glisse]` (`pdf` : `ANCIEN_V147` = dossier de la v1.47) : boutons et fenêtres de
  saisie, Refuelling bleu clair, PDF comparé pixel par pixel, netteté, feuille, barre, toucher, liserés, glissement ; captures `v148-*`.
  Aspect : pas d'ombre floutée ni de filtre sur la fiche (chaque dessin ralenti) ; rien de l'écran seul dans `formesFiche` / `textesFiche`.
  Un test qui mesure la fiche juste après un changement d'étape doit attendre 0,5 s. Les anciennes couleurs des boutons de documents
  attendues par app, synchro et v18 sont périmées.
- `outils/nodew.sh tests/v149.test.cjs` (`ANCIEN_V148` = dossier de la v1.48 pour la mesure « avant ») : case ouverte au lever du doigt
  (vrais gestes tactiles Chromium, « click » retenu 350 ms pour imiter Safari), gestes qui n'ouvrent rien, SLOT. Le vrai délai de Safari se
  mesure seulement sur l'iPad (fait le 27/12/2026 : 247 ms avant, 5 ms après ; outil retiré en v1.50).
- `outils/nodew.sh tests/v150.test.cjs [ecran,pdf,fluide]` (`ANCIEN_V149` = dossier de la v1.49) : F151, cases arrondies à l'écran
  seulement (écran et PDF comparés à la v1.49 pixel par pixel ; `fluide` : temps par image, à lancer seul). Cadres : `CASES` dans
  js/fiche.js, dessin dans js/cases.js ; ne jamais les ajouter à `formesFiche` (PDF).
- `outils/nodew.sh tests/v151.test.cjs [ecran,alt,pdf,fluide]` (`ANCIEN_V150` = dossier de la v1.50) : F152 (trait du profil et avions,
  js/profil.js) et F153 (couleur des valeurs par type, js/couleurs.js), à l'écran seulement ; `fluide` à lancer seul. Les couleurs du PDF
  restent celles de `textesFiche` (js/fiche.js) : ne jamais y mettre celles de l'écran.
- `outils/nodew.sh tests/v152.test.cjs [ecran,pdf,horsligne]` (`ANCIEN_V151` = dossier de la v1.51) : F154 (barre juste sous la barre
  d'état), F156 (« 1 / 4 »), et copie hors ligne reconstruite en entier après effacement de tous les caches (service worker réel, WebKit).
- `outils/nodew.sh tests/v153.test.cjs [messages,lent,horsligne,ecran,pdf,vrai]` (`ANCIEN_V152` = dossier de la v1.52, `WB_A` et `WB_B` =
  copies de Weight & Balance 1.44 et de sa version intégrée) : F155 (panneau, messages, hors ligne avec vrais service workers), F156, F157.
- `outils/nodew.sh tests/v154.test.cjs [avant,bande,panneau,recharge,ecran]` (`ANCIEN_V153`, et deux versions de Weight & Balance `WB_A` <
  `WB_B`) : F158 (bande floue d'iPadOS 26 : règle de WebKit appliquée aux vraies pages), panneau ouvert 8 fois, iframe jamais rechargée.
  **Ne jamais cacher ni retirer `#fond-haut`, ni mettre `#navigation` en `display: none`.**
- `outils/nodew.sh tests/v155.test.cjs [wb,recap,pdf,nas,horsligne,vrai]` (`ANCIEN_V154` ; `vrai` : `WB_C`) : F158 (nom « W&B … .pdf » gardé : partage, téléchargement,
  NAS), F159 (message `etape` de Weight & Balance), F160 et F161 (Récapitulatif : aller à l'étape, carte grise `saisieCompagnie`).
- `outils/nodew.sh tests/v156.test.cjs [ipad,portrait,telephone,maj,saisie,touche,ancien,pdf]` (`ANCIEN_V155`) : F162 (js/maj.js : nouvelle version prise au retour au
  premier plan, vrai service worker et fausses versions), F163 à F165 (js/ovales.js : ovales colorés, FL à côté de la distance ; écran seulement).
  **Jamais de rechargement pendant une recherche de version (`update()`)** : WebKit bloque alors les suivantes jusqu'à la fermeture de l'appli.
- `outils/nodew.sh tests/v157.test.cjs [ipad,portrait,telephone,pob,maj,pdf]` (`ANCIEN_V156` ; `POB_DE` = dossier à mesurer) : F166 (palier du profil
  remonté, js/profil.js `MONTE`) et F167 (date aérée), écran seulement ; F168 (POB centré sur l'encre mesurée de la police, écran et PDF).
- `outils/nodew.sh tests/v158.test.cjs [ipad,portrait,telephone,pob,maj,pdf]` (`ANCIEN_V157`) : F168 bis (POB en contours embarqués,
  js/chiffres-pob.js, généré par outils/generer-chiffres-pob.cjs ; `cheminPob`, écran et PDF) ; F169 à F175 (lettres et couleurs, avion), écran seulement.
- `outils/nodew.sh tests/v159.test.cjs [pannes1,pannes2,pannes3,regles,bouton,reel,ecran,pob,pdf,double]` (`ANCIEN_V158` ; `POB_DE` = dossier à mesurer) :
  mise à jour (js/maj.js : aucune attente sans limite, jamais navigator.onLine, « prête » lu dans les caches ; le service worker prend la main
  seul), pannes « façon iPad », F176, F168 ter, F177. La partie `maj` des tests v156 à v158 décrit l'ancienne mise à jour : périmée.
  v1.62 : rechargement toujours tout seul dès que l'écran est au calme (5 s ; 1 min si zoom ou ↶) ; bouton = secours, au milieu (parties `regles`, `bouton`).
- `outils/nodew.sh tests/v160.test.cjs [tri,import,pannes,reglages,vues,horsligne,script]` : fenêtre « Import. mission » et missions du Drive
  (js/drive.js) avec un faux script Google (tests/faux-drive.cjs). `SCRIPT_DRIVE` (WSLENV=SCRIPT_DRIVE/p) = le vrai script, gardé HORS du
  dépôt : il est alors exécuté sur les mêmes données inventées. Jamais dans le dépôt : adresse du script, clé, identifiant ou nom du
  dossier, compte Google.
- `outils/nodew.sh tests/v161.test.cjs [partage,journee,concurrence,ancien,auto,tardif,isole,motdepasse,migration,reel,reprise,fausse]` : réglages Drive partagés par la synchro (élément
  `reglage-drive`, hors du magasin des fiches). `ANCIEN_V160` (WSLENV=ANCIEN_V160/p) = dossier de la v1.60 ; `VRAI_SYNC` : un PHP local neuf par partie.
  v1.63 (F180) : élément chiffré `{ saisiLe, efface: true, bloc }` ; `efface` protège des v1.61 et v1.62 (ne pas le retirer). `ANCIEN_V162` = dossier de la v1.62.
  v1.64 (F181) : mot de passe NAS sans espaces autour avant tout calcul ; **jamais de réponse automatique à une demande de clé** (partie `fausse`). `ANCIEN_V163` ; `VERSION_TEST` = ancien dossier
  pour la partie `reel` (panne de la v1.63) ; `FAUX_NAS.cle2` = second mot de passe accepté.
- `outils/nodew.sh tests/v165.test.cjs [ipad,telephone,pc,partiel]` : question « supprimée sur un autre appareil » (F182 ; `texteEffacement`, js/app.js).
- `outils/nodew.sh tests/v166.test.cjs [profil,telephone,pdf,motdepasse]` : avions du profil (F184, distances au pixel), mot de passe NAS différent (F183). ANCIEN_V165 = dossier de la v1.65.
- Le faux NAS refuse tout appel sans `&v=2` (vrai 401 en HTML, comme le serveur web du NAS) ; modes `erreur-403`, `erreur-405`, `erreur-500`.
- Tous demandent `donnees-privees/navlog-exemple.pdf` et `donnees-privees/attendu.json`.
