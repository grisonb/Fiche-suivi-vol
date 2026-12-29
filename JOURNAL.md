# Journal

## v1.0 — 6 décembre 2026
Première version.
- Import d'un ou plusieurs logs de nav PDF (une fiche par log), lecture par libellés : date du vol, départ/arrivée,
  indicatif MILAN, dégagement (code, distance REM, carburant), FL, distance, temps de vol en dixièmes (arrondi
  supérieur), ETD/ETA UTC, consommation d'étape, carburant au décollage (Total − Taxi), à l'atterrissage.
- Champs non trouvés : case entourée en orange et message listant les champs à taper.
- Fiche affichée identique au carton (fond = moitié haute du modèle), saisie par tap (clavier numérique ou majuscules).
- Saisie du numéro d'étape et du mini décollage (kg + OACI).
- Navigation flèches et balayage, « Étape x / N », tri par date puis heure de départ, suppression d'une fiche.
- Conservation dans IndexedDB, « Nouvelle journée » avec confirmation dans l'appli.
- PDF à imprimer A4 paysage, 2 fiches par feuille (70,71 %), partage iPad ou téléchargement.
- Hors ligne (service worker), icône dessinée, aucun appel réseau.

## v1.1 — 7 décembre 2026
- Retouches de mise en page : date, départ/arrivée, carburants prévus en violet (Black Ops One).
- PAX (total 2 + n dans la case bleue), POB en rouge dans le rond, FRET (« 40 + 250 = 290 kg », taille réduite si trop long), SLOT.
- Cases jaunes (heures bloc réelles et temps bloc en dixièmes, arrondi supérieur, passage de minuit) et
  cases vertes (carburant réel départ/arrivée, conso calculée ; case entourée en orange si incohérent),
  écriture « à la main » (Patrick Hand) identique à l'écran et dans le PDF.
- Fenêtre de saisie du carburant G / D / Total reprise de NPF-Q400 ; bouton Effacer dans les saisies.
- Page complète à l'écran (défilement) et zone de notes : rectangles déplaçables et redimensionnables, texte enrichi
  (taille, couleur, gras, souligné), guides d'alignement, copier / coller / coller sur toutes les fiches, impression.
- Volet « Carnet de vol » : envoi du vol au NAS (format carnet-vol-npf v2), remplacement si renvoi, liste des missions
  hors ligne. Seul envoi réseau de l'application.
- Polices incluses (OFL), nouveau cache hors ligne.

## v1.2 — 7 décembre 2026
- Centrage vertical, mesuré sur le PDF, de SLOT (deux cases), heures bloc départ et arrivée, temps bloc, ETD, ETA,
  consommation, carburant au décollage et à l'atterrissage prévus, mini décollage (kg et OACI) et FRET
  (qui reste centré quand sa taille diminue).
- Test des positions lançable seul : `outils/nodew.sh tests/positions.test.cjs`.

## v1.3 — 7 décembre 2026
Remarques constatées sur iPad 9e génération (paysage, appli sur l'écran d'accueil).
- Ovales carburant de droite inversés : en haut le carburant à l'atterrissage, en bas au décollage (positions centrées gardées).
- Carnet de vol : appels avec « &v=2 » vérifiés ; erreurs du NAS v6 (401, 403, 405, 429, 500) traduites en messages clairs.
- Fenêtre carburant : curseur dans TOTAL et fenêtre remontée au-dessus du clavier (visualViewport) ; idem pour les autres fenêtres.
- Plus de bandeau bleu : une seule barre (version à gauche, menu ☰ à droite avec Importer des logs, PDF à imprimer,
  Nouvelle journée, Réglages) ; la fiche entière tient à l'écran en paysage ; les messages s'affichent dans la barre.
- Plus de lignes d'aide pour les notes.
- Barre de mise en forme des notes toujours visible, collée au-dessus du clavier ; la note en cours d'écriture défile pour rester visible.
- Création d'une note par appui long (relâcher = taille standard ; glisser = tracer) ; plus de bouton « Note ».
- Notes déplaçables (poignée ✥) et redimensionnables (4 coins) à tout moment, même pendant l'écriture ; poignées de 44 px.
- Numéro d'étape automatique (ordre chronologique de la journée), modifiable à la main ; les fiches suivantes continuent.

## v1.4 — 7 décembre 2026
- FRET : le toucher ouvre la saisie avec le clavier chiffres ; gros bouton « + » à côté de la case, qui ajoute « + »
  à l'endroit du curseur sans fermer le clavier (« 40 + 250 » → « 40 + 250 = 290 kg », le reste inchangé).
- Notes : sans sélection, A− / A+, couleurs, G et S choisissent le style du texte qui va être tapé ; il reste en
  tapant et sur les nouvelles lignes. Avec une sélection, rien ne change. La barre montre toujours le style au curseur ;
  les boutons ne ferment pas le clavier et ne déplacent pas le curseur. PDF identique à l'écran.
- Rang du jour « J.1 », « J.2 »… en petit au-dessus de la case d'étape (Helvetica-Bold 11 pt bleu, centré) :
  rang de la date de la fiche parmi les dates présentes (la plus ancienne = J.1), recalculé à l'import, à la
  suppression et à la nouvelle journée ; rien quand une seule date est présente. Le numéro d'étape repart
  toujours de 1 à chaque date.
- Nouveau cache hors ligne.

## v1.5 — 7 décembre 2026
- Nouvelle icône (fond bleu nuit, Dash vu de dessus, profil de vol, chrono / distance / goutte) en 180 (iPad),
  192 et 512 (manifest) et 32 (favicon), coins carrés, réencodée sans métadonnées ; ancienne icône retirée.
- Corbeille rouge dessinée (même bouton que ☰) à la place du texte « Supprimer la fiche », confirmation gardée.
- Bouton « LOG » : le PDF d'origine du log est gardé dans l'iPad avec sa fiche (IndexedDB, jamais envoyé) et
  s'affiche en plein écran dans l'appli (toutes les pages, défilement, zoom au pincement ou − / +, Fermer), même
  hors ligne. Supprimé avec sa fiche et à la nouvelle journée ; un même log n'est gardé qu'une fois. Fiches
  d'avant la v1.5 : bouton grisé (« Log non conservé : réimporte-le ») ; réimporter le log le rattache à la fiche
  existante sans toucher aux saisies.
- Barre : ne déborde plus en portrait (corbeille et menu toujours visibles).
- Nouveau cache hors ligne.

## v1.6 — 7 décembre 2026
- Réimport d'un log modifié du même vol (même date, départ, arrivée) : même PDF → « Log déjà importé » ; PDF
  différent → fenêtre « Mettre à jour la fiche ? » avec la liste des changements (« FL 180 → 230 »), boutons
  Mettre à jour / Créer une nouvelle fiche / Annuler ; plusieurs fiches du même trajet ce jour-là → l'appli demande
  laquelle. La mise à jour remplace les valeurs du log (et le PDF du bouton LOG) et garde tout ce qui a été tapé
  (étape, PAX, SLOT, cases jaunes et vertes, FRET, mini décollage tapé, notes, Carnet de vol et sa marque « envoyé ») ;
  si le vol a déjà été envoyé au Carnet, un avertissement dit qu'un nouvel envoi remplacera l'ancien.
  (v1.5 : un log du même vol avec la même ETD était ignoré même modifié ; avec une autre ETD, nouvelle fiche.)
- Notes : tous les espaces tapés sont gardés (écran, rechargement, copier / coller, PDF à la même largeur) ; dans les
  notes, le raccourci iOS « deux espaces → . » est annulé (deux espaces restent deux espaces).
- Écart carburant « Δ » au-dessus de l'ovale du délestage (redessiné, « Kg » fixe) : consommé réel − délestage,
  rouge si négatif, bleu sinon, signe toujours affiché ; rien si la case verte ou le délestage manque.
- Mini décollage rempli par défaut depuis le log (« Min required » du tableau FUEL, OACI = destination), en rouge ;
  toujours modifiable, une valeur tapée n'est jamais écrasée (même par un réimport).
- SLOT en rouge manuscrit (Patrick Hand, faux gras), centré.
- Carnet de vol par étape : chaque fiche garde ses valeurs ; à la première ouverture, celles de l'étape précédente ;
  un champ changé est recopié sur les étapes suivantes (jamais les précédentes, jamais une étape déjà envoyée).
- Nouveau cache hors ligne.

## v1.7 — 7 décembre 2026
- F22 : l'application s'appelle « Fiche Suivi Vol » partout (titre de la page, manifeste, écran d'accueil, PDF,
  messages, README). Adresse de l'appli et identifiant du manifeste inchangés. Une icône déjà installée garde
  probablement son ancien nom tant qu'elle n'est pas réinstallée (Chrome PC : mise à jour du nom proposée, à accepter).
- F23 : synchro des fiches entre iPad, téléphone et PC par le NAS (même adresse et même clé que le Carnet de vol) :
  fiches, saisies, notes, valeurs du Carnet, marque « envoyé » et PDF des logs (chacun envoyé et reçu une seule fois,
  repéré par son empreinte, en morceaux de 256 Ko). Nouveau script `fiche-sync.php` à côté de `carnet.php` (qui n'est
  pas modifié), protocole « &v=2 ». La modification la plus récente l'emporte, fiche par fiche ; message dans la barre
  quand une fiche est remplacée par celle d'un autre appareil. Suppression et « Nouvelle journée » suivies sur les
  autres appareils (marques gardées 30 jours, une fiche supprimée ne revient pas). Synchro à l'ouverture, au retour
  dans l'appli et quelques secondes après chaque changement ; hors ligne ou NAS éteint, tout reste sur l'appareil en
  file d'attente, la saisie n'est jamais bloquée. Voyant à côté de la version : vert (à jour), orange (en attente),
  rouge (NAS injoignable ou refus ; toucher le voyant explique). Sans réglages, aucun appel.
- Téléphone : barre sur deux lignes en portrait, fiche utilisable en portrait et en paysage. iPad portrait : la barre
  passe sur deux lignes quand les boutons Coller s'affichent (corbeille et ☰ toujours visibles).
- F25 : boutons de la barre en couleurs douces : « Import. LOG » vert, « LOG » bleu, « Carnet de vol » violet,
  corbeille rouge ; flèches et ☰ neutres ; un bouton désactivé reste reconnaissable mais grisé.
- Nouveau bouton « Import. LOG » dans la barre (le choix « Importer des logs » du menu ☰ reste).
- Nouveau cache hors ligne.

## v1.8 — 7 décembre 2026
- F26 : toute l'appli descend sous la barre d'état (heure, batterie) et sa bande floue d'iPadOS 26 : marge du haut =
  zone de la barre d'état (au moins 24 px sur l'écran d'accueil d'un iPad, qui peut annoncer 0) + 4 px ; rien de
  changé sur PC. La zone de la barre d'état a le gris de la barre (theme-color et manifeste en gris). La fiche garde
  sa taille (barre grise un peu resserrée) et son trait noir du bas arrive au ras du bas de l'écran en paysage ;
  les notes se voient en faisant défiler. La visionneuse du LOG descend aussi.
- F27 : fenêtre Carnet de vol fermée toute seule quand le NAS confirme l'envoi ; « Vol envoyé au Carnet de vol » ou
  « Vol remplacé dans le Carnet de vol » dans la barre grise. En cas d'erreur, la fenêtre reste ouverte avec le
  message.
- F28 : boutons qui ferment une fenêtre en rouge doux (texte et bord #e00000, fond #ffe8e8) : Fermer (Carnet de vol,
  réglages, PDF à imprimer, visionneuse LOG), × de la fenêtre carburant, Annuler des saisies et du réimport.
- L'envoi au Carnet de vol n'a pas changé.
- Nouveau cache hors ligne.

## v1.9 — 7 décembre 2026
- F31 : bouton « Tester » dans ⚙ Réglages du Carnet de vol : UN appel au NAS (`carnet.php`, action `test`) avec
  l'adresse et la clé tapées ; réponses « Connexion OK » (vert), « Clé refusée », « NAS injoignable (il est éteint de
  23 h 59 à 6 h) » ou « Adresse incorrecte ». Réussi, il enregistre les réglages. L'envoi au Carnet, la liste des
  missions et la synchro ne partent qu'après un test réussi sur l'appareil ; changer l'adresse ou la clé demande un
  nouveau test. Les appareils dont la dernière synchro v1.8 avait réussi sont considérés comme déjà testés.
- F29 : une clé refusée (synchro, envoi au Carnet ou liste des missions) arrête TOUS les appels automatiques au NAS
  sur cet appareil : voyant rouge et message « Clé refusée : corrige-la dans ⚙ Réglages du Carnet de vol puis touche
  Tester » ; tout reprend après un « Tester » réussi. Au démarrage, la liste des missions attend la fin du premier
  tour de synchro (un seul appel refusé). Rien n'est perdu : les saisies restent sur l'appareil.
- F30 : la marque « envoyé au Carnet » et sa date ne sont jamais perdues lors d'une fusion : si une fiche modifiée
  ailleurs (appareil resté hors ligne) arrive sans la marque, l'appareil qui connaît l'envoi le plus récent la garde
  et renvoie la fiche fusionnée aux autres.
- NAS : `fiche-sync.php` version 2 (paquet privé, non installé) : son propre compteur d'essais de clé, séparé de
  celui de `carnet.php` (qui n'est pas modifié). L'appli v1.9 marche avec la version 1 et la version 2.
- Nouveau cache hors ligne.

## v1.10 — 8 décembre 2026
- F32 : case « FDM 034/2026 » (Helvetica-Bold 20 pt, noir) au-dessus du cadre DATE, alignée sur son bord gauche ;
  saisie au clavier numérique (7 chiffres : 0342026) ; vide = rien d'imprimé ; imprimée et synchronisée. Une
  modification à l'étape N est recopiée sur les étapes suivantes du même jour, jamais avant. Ligne de base à
  y = 40 (3,6 mm du bord du carton) pour ne pas être coupée à l'impression.
- F33 : blocs PAX (libellé, trait, cadre bleu du total), FRET et POB remontés de 34,7 : le centre du cadre bleu du
  PAX est à la hauteur du centre du cadre jaune de l'étape (mesuré à 0,13 près dans le PDF). Méthode : cache blanc
  puis la même partie du modèle redessinée plus haut (vectoriel dans le PDF, sans copie du modèle ; image haute
  définition à l'écran). La ligne du profil et le « Kg » pointillé ne bougent pas. Valeurs et zones de saisie suivent.
- F34 : total PAX en Helvetica-Bold 36 pt bleu, centré dans son cadre ; réduit tout seul s'il ne tient pas.
- F35, F39 : corbeille à trois choix (sans texte) : « Supprimer la saisie » (orange), « Effacer notes »,
  « Supprimer la fiche » (rouge doux), et « Fermer » rouge ; chacun demande « … de l'étape N ? » (Oui / Fermer).
  « Supprimer la saisie » efface PAX, FRET, les 2 SLOT, les cases jaunes et vertes (total PAX, POB, temps bloc,
  conso réelle et Δ disparaissent) ; le reste est gardé. Synchronisé.
- F36 : « Carnet : envoyé le … » n'est plus sur la fiche : en haut de la fenêtre Carnet de vol, si l'étape a été
  envoyée. Jamais imprimé.
- F37 : « Import. LOG » devient « Import. PDF » : logs de nav, fiches de mission (FDM), FLYOPS et FUEL, reconnus par
  leur texte, plusieurs à la fois, dans n'importe quel ordre ; un PDF inconnu donne un message clair et rien n'est
  importé. Bouton « FDM » (bleu canard) : fiche de mission du jour dans la visionneuse, grisé s'il n'y en a pas.
  Une FDM par jour (« Date du Vol »), remplacée après confirmation ; gardée hors ligne, synchronisée, effacée par
  Nouvelle journée. Reportés sur les fiches du jour (modifiables) : numéro de FDM (00912/2030 → 912/2030), numéro
  d'étape (ligne « EtapeN » de même départ ET même arrivée, dans l'ordre), copilote du Carnet (colonne PIL). PAX et
  FRET jamais. Une valeur tapée à la main n'est remplacée qu'après confirmation. Un log importé après la FDM reçoit
  ses valeurs. 1 à n étapes, pages de manifestes ignorées.
- F40 : indicatif lu dans les Observations (« MILAN 9Q » → 9Q) ; une étape sans MILAN reprend le précédent ;
  « Indicatif : » de l'en-tête prioritaire ; la FDM gagne sur le log.
- F38 : visionneuse sans « − », « 100 % », « + » : pincement seulement (net), défilement à un doigt. Bouton
  « Actualiser Fiche » : avec le LOG, la fiche reprend toutes les valeurs du log (date, OACI, indicatif sauf s'il vient
  de la FDM, ALT, FL, Nm, temps, heures, carburants prévus, mini décollage par défaut) sans toucher PAX, FRET, SLOT,
  cases jaunes et vertes, FDM, étape, notes, Carnet ; avec la FDM, ses valeurs sont reposées sur les fiches du jour.
- F41 : bouton « Partager » dans la visionneuse : le PDF d'origine (même nom de fichier) dans la feuille de partage ;
  téléchargement si l'appareil ne sait pas partager un fichier ; partage annulé sans message.
- F42 : boutons « FLYOPS » (framboise) et « FUEL » (moutarde), même visionneuse (pincement, Partager, Fermer), sans
  Actualiser. FLYOPS rattaché à toutes les dates de son SCHEDULE ; une nouvelle version du même Book number remplace
  l'ancienne ; un autre Book number sur une même date : on demande lequel garder. FUEL : escale (code de LOCATION),
  ETA et ETD lus dans le PDF (le nom du fichier ne compte pas) ; il sert l'arrivée de l'étape qui arrive à cette escale
  (ETA à moins de 3 h) et le départ de celle qui en part (ETD à moins de 3 h) ; un seul fichier pour les deux. Le
  bouton FUEL ouvre « Départ XXXX » / « Arrivée YYYY » (grisé s'il n'y a pas de document) + « Fermer ». Deux FUEL pour
  un même côté, ou aucune étape à moins de 3 h : message clair et confirmation, pas de choix au hasard. Même escale et
  mêmes heures : remplacement après confirmation. FUEL importé avant le log : gardé, rattaché quand la fiche arrive.
  Rien n'est reporté sur la fiche depuis FLYOPS ou FUEL. Hors ligne, synchronisés, effacés par Nouvelle journée.
- Téléphone en portrait : « Import. » et « Carnet » (libellés courts) pour que la barre garde 2 lignes de boutons
  avec FDM, FLYOPS et FUEL ; iPad et PC inchangés.
- NAS : aucun changement (`fiche-sync.php` v1 ou v2 transporte déjà ces documents).
- Nouveau cache hors ligne.

## v1.11 — 8 décembre 2026
- F43 : téléphone en portrait seulement : barre grise sur 2 lignes. Ligne 1 : version et voyant, ‹ Étape N / M ›,
  puis la corbeille et ☰ tout à droite. Ligne 2 : Import., LOG, FDM, FLYOPS, FUEL, Carnet sur une seule ligne
  (marges intérieures réduites, boutons de 42 px de haut). Vérifié à 360 et 412 px de large. Mêmes couleurs, mêmes
  fonctions, même état grisé ; le message reste dessous. iPad (portrait et paysage) et PC inchangés.
- Nouveau cache hors ligne.

## v1.12 — 8 décembre 2026
- F44 : touche retour ◀ du téléphone Android (et geste retour, flèche Précédent du navigateur) : elle ferme la fenêtre
  ouverte du dessus, comme son bouton Fermer / Annuler, sans quitter l'appli : visionneuse (LOG, FDM, FLYOPS, FUEL),
  Carnet de vol, corbeille et ses confirmations, choix FUEL, saisies (dont carburant G/D/Total), réglages, PDF à
  imprimer, menu ☰. Une fenêtre par appui (deux fenêtres empilées : deux appuis). Sans fenêtre ouverte, le retour garde
  son effet habituel ; une fenêtre fermée par son bouton ne laisse aucun appui « perdu ». Une seule entrée d'historique
  ajoutée tant qu'une fenêtre est ouverte (`js/retour.js`). Rien ne change à l'écran sur iPad et PC.
- Nouveau cache hors ligne.

## v1.13 — 8 décembre 2026
- F45, F46 : « Import. PDF » et « Carnet de vol » ne sont plus dans la barre (tous appareils) : seulement dans le
  menu ☰, sans texte entre parenthèses. Carnet de vol reste grisé tant qu'il n'y a pas de fiche.
- F47 : menu ☰ en liste, une ligne par choix, dans l'ordre Import. PDF, Carnet de vol, PDF à imprimer, Réglages :
  icône dessinée par l'appli dans un petit carré de couleur douce (vert, violet, bleu, gris), libellé en gras, « › » à
  droite, trait fin entre les lignes, lignes de 56 px faciles à toucher. « Réglages du Carnet de vol » devient
  « Réglages » (titre et messages). « Nouvelle journée » à part en bas : bouton rouge doux avec son icône.
- F48 : fichiers « Order-XXXX.pdf » lus comme les FUEL ; dates et heures lues seulement sur la ligne SCHEDULE (mois
  en toutes lettres), jamais dans l'en-tête (date américaine mois/jour).
- F49 : GENERAL DECLARATION (GENDEC) : 1 page = 1 étape (date, départ, arrivée lus sur la page, rien d'autre). Chaque
  page va sur la fiche de même date, même départ, même arrivée ; deux fois la même étape ce jour-là : dans l'ordre des
  fiches ; pas encore de fiche : la page est gardée et rattachée quand le log arrive. Bouton « GENDEC » (orange) : la
  page de l'étape dans la visionneuse (pincement, Partager, Fermer). Partager envoie cette page seule, nommée
  « GENDEC XXXX-YYYY JJ-MM-AAAA.pdf ». Nouvelle GENDEC pour la même étape : remplace l'ancienne après une confirmation
  simple ; la même déjà importée : « Déjà importé ». Rien n'est reporté sur la fiche.
- F51 : CREW MANIFEST (CREW) : même principe que la GENDEC, bouton « CREW » (vert), fichier « CREW XXXX-YYYY
  JJ-MM-AAAA.pdf ». Le type est reconnu par le TITRE de la page (« CREW MANIFEST » / « GENERAL DECLARATION »), jamais
  par le pied de page. Aucun nom, numéro de passeport ou date de naissance n'est lu ni gardé hors du PDF.
- F50 : DIVERS : tout autre PDF est accepté (un fichier qui n'est pas un PDF reste refusé) et visible sur toutes les
  étapes, y compris les fiches importées plus tard. Bouton « DIVERS » (gris) : liste par nom d'origine ; toucher un nom
  l'ouvre dans la visionneuse (Partager, Fermer). Petite corbeille par ligne : « Pour cette étape seulement » (masqué
  sur cette fiche) / « Pour toutes les étapes » (supprimé partout, autres appareils compris) / « Fermer » ; masqué sur
  toutes les étapes = supprimé. Bouton grisé si la liste est vide pour l'étape.
- Barre (maquette v3) : version, voyant, ‹ Étape N / M ›, LOG, FDM, CREW, FLYOPS, FUEL, GENDEC, DIVERS, corbeille, ☰.
  iPad paysage : 1 ligne. iPad portrait et téléphone : 2 lignes (ligne 1 : version, voyant, ‹ Étape › à gauche,
  corbeille et ☰ à droite ; ligne 2 : les 7 documents qui se partagent la largeur, plus étroits mais lisibles à
  360 px). Chaque document est grisé s'il n'y a rien pour l'étape affichée. Sur le téléphone, un message éventuel
  s'affiche sous la barre, comme avant.
- Touche retour (F44) : ferme aussi la liste DIVERS, la question de suppression et la visionneuse GENDEC / CREW.
- GENDEC, CREW et DIVERS : gardés hors ligne, synchronisés par le NAS (sans rien changer sur le NAS), effacés par
  Nouvelle journée.
- Synchro : l'état de la file d'attente est relu et écrit d'un seul tenant ; une modification ou une suppression faite
  pendant qu'un tour de synchro attend le NAS n'est plus perdue (vue en test : suppression DIVERS « toutes les étapes »).
- Nouveau cache hors ligne.

## v1.14 — 9 décembre 2026
- F60 (grave) : un appareil vide branché sur le NAS a effacé les fiches des autres. Cause : sa « Nouvelle journée »
  (faite avant sa toute première synchro) partait au NAS au branchement et marquait effacées toutes les fiches plus
  anciennes. Corrigé sans rien changer au NAS ni à fiche-sync.php :
  - première synchro d'un appareil (ou après changement d'adresse de NAS) : il reçoit seulement, n'envoie aucune
    suppression ni Nouvelle journée, n'efface rien ; ses propres fiches sont envoyées ensuite comme nouvelles ;
  - une fiche n'est effacée ailleurs que si elle a été supprimée (corbeille) ou effacée par Nouvelle journée ; une
    fiche absente du NAS n'est jamais effacée, elle est renvoyée ;
  - suppressions et Nouvelle journée en attente depuis plus de 24 h : abandonnées ;
  - plus d'une fiche à effacer d'un coup : question « Effacer N fiches venant d'un autre appareil ? » Oui / Non ;
    « Non » les garde et les renvoie au NAS ;
  - filet : copie 7 jours (avec PDF et notes) de chaque fiche effacée par la synchro ; ☰ Réglages → « Fiches effacées
    par la synchro » pour les récupérer (magasin IndexedDB `sauvegardes`, base version 3).
- F52 : notes sans contour (écran et PDF), taille automatique (largeur = ligne la plus longue, hauteur = lignes), retour
  à la ligne au bord droit imprimable, Entrée = nouvelle ligne, une petite poignée de déplacement seulement pendant
  l'écriture ou un déplacement, plus de poignées de taille ; guides d'alignement pendant le déplacement. Toucher une
  note = écrire dedans. Les notes d'avant (avec cadre) s'affichent entières, styles gardés.
- F53 : boutons « Coller » du haut retirés. Appui long sur une note : Copier, Coller, Coller sur toutes les fiches,
  Supprimer la note, Fermer. Appui long sur le blanc : Nouvelle note, Coller ici, Coller sur toutes les fiches,
  Fermer. Touche retour d'Android : ferme ces menus.
- F54 : texte des PDF sélectionnable et copiable dans la visionneuse (LOG, FDM, CREW, FLYOPS, FUEL, GENDEC, DIVERS) ;
  pincement et défilement inchangés ; un PDF scanné n'a pas de texte.
- F55 : presse-papiers du système : Coller (natif pendant l'écriture, ou « Coller » des menus) prend le texte copié
  dans une autre appli ; « Copier » une note met aussi son texte brut dans le presse-papiers ; la copie avec styles
  reste pour « Coller sur toutes les fiches ».
- F56 : soulignement limité aux caractères visibles (écran et PDF) : les espaces au début et à la fin d'une partie
  soulignée ne le sont plus (cause : une sélection au doigt sur iPad / téléphone prend les espaces qui suivent le mot ;
  ils recevaient le soulignement et le trait était tracé sous toute la largeur, espaces compris). Espaces multiples
  gardés (F17).
- F57 : page « Récapitulatif » (« › » après la dernière étape, appui long sur « › » ; appui long sur « ‹ » = étape 1) :
  jours en toutes lettres avec leur total, une carte par étape (n°, route, heures bloc, dixièmes), « heures non
  saisies », TOTAL. Toucher une carte ouvre l'étape. Écran seulement (jamais dans le PDF).
- F58 : « FDM nnn/aaaa » centré sur le cadre DATE (milieu mesuré sur le modèle : 123,8), même hauteur, écran = PDF.
- F59 : téléphone seulement : rangée de boutons d'étapes en bas (groupés J.1, J.2… de couleurs différentes, étape
  affichée pleine, « R » orange = Récapitulatif), qui défile et garde l'étape affichée visible. iPad et PC inchangés.
- Nouveau cache hors ligne.

## v1.15 — 9 décembre 2026
- F62 : pincement retrouvé dans la visionneuse (iPad et téléphone, tous les documents). Cause : le calque de texte
  sélectionnable posé sur toute la page en v1.14 recevait les doigts ; Safari / Chrome les donnent alors à leurs gestes
  de sélection de texte, ce qui avale le pincement. Le calque ne reçoit plus aucun toucher ; la sélection est faite par
  l'appli : appui long sur un mot = mot sélectionné (glisser sans lever le doigt pour étendre), barre « Copier /
  Annuler » ; un 2e doigt ou la touche retour retire la sélection.
- F61 : nouvelle note au bord gauche de la zone blanche, sous la note la plus basse (écart d'une ligne) ; sans note :
  en haut à gauche ; jamais sous le bas imprimable.
- F63 : plus de fenêtre « Notes » ni de menu sur une note : appui long sur le blanc = nouvelle note en écriture ; sur
  une note = elle s'ouvre en écriture. Barre : + « Coller » et « Coller sur toutes les fiches » (placés selon F61 ;
  « Rien à coller » si vide). Note nouvelle laissée vide : disparaît à « Terminé ». Touche retour = Terminé.
- F64 : pendant l'écriture d'une note, barre grise du haut (et sur téléphone les 2 rangées et les boutons d'étapes du
  bas) cachées ; tout revient à « Terminé » ; la fiche ne bouge pas.
- F65 : déplacement d'une note près d'un bord de l'écran (≈ 1 cm ; en haut sous la barre de la note) : la fiche
  défile, plus vite près du bord ; arrêt loin du bord ou en bout de fiche ; la note reste sous le doigt.
- F66 : nouveau type « W&B » (feuille de chargement / centrage DASH 8 Q400) et bouton après GENDEC ; rattachée à la
  fiche de même date et même trajet (plusieurs le même jour : « Vol » = numéro d'étape du jour) ; une révision remplace
  l'ancienne ; visionneuse avec Partager (rien n'est reporté sur la fiche). Téléphone : 8 boutons sur la 2e rangée à
  360 px.
- F67 : chiffres centrés sur leur encre réelle (contour du dessin) : POB, total PAX, n° d'étape, dixièmes, FL, Nm,
  temps, ETD, ETA ; écran = PDF. POB « 4 » : 1,85 unité trop haut avant.
- F68 : cases jaune pâle du modèle (cadres DATE, OACI, n° d'étape) teintées selon le jour : J.1 #DAF1CE, J.2 #CEEEEB,
  J.3 #FCDECE, puis d'autres teintes pâles ; écran et PDF (sans perte de netteté). Téléphone : bouton J.1 vert.
- F69 : arrivée prévue = départ prévu + temps prévu (dixièmes × 6 min, minuit compris), à l'import, à « Actualiser
  Fiche » et quand le départ ou le temps prévu sont corrigés ; une arrivée tapée à la main est gardée jusqu'au prochain
  changement du départ ou du temps.
- F70 : temps prévu = temps du log arrondi au dixième supérieur + roulage (Réglages « Roulage ajouté », 0 à 0,5,
  0,2 par défaut) ; nouvelles fiches et « Actualiser Fiche ». Heures bloc réelles et Carnet inchangés.
- F71 : départ bloc tapé : estimation de l'arrivée bloc (départ bloc + temps prévu) dans la case jaune d'arrivée,
  Helvetica fin bleu foncé ; jamais comptée (ni dixièmes, ni Δ, ni récapitulatif, ni Carnet, ni synchro) ; la saisie
  s'ouvre vide ; imprimée comme à l'écran.
- F72 : réimport d'un document déjà importé (nom quelconque, contenu un peu changé) : le nouveau remplace l'ancien de la
  même journée / étape, sans doublon ni question, et un message dit ce qui a été remplacé. LOG : F16 inchangé. FDM :
  valeurs automatiques mises à jour seulement là où rien n'a été corrigé à la main. FLYOPS : une version plus ancienne
  est ignorée. FUEL : même escale et même ETA ou même ETD = remplacé. GENDEC, CREW, W&B : remplacés. DIVERS : même nom =
  remplacé. Avant : questions de confirmation (FDM, FUEL, GENDEC, CREW), FDM qui pouvait écraser des valeurs tapées,
  FLYOPS ancienne acceptée sur « Oui », FUEL à l'heure changée en double, DIVERS du même nom en double.
- Nouveau cache hors ligne.

## v1.16 — 9 décembre 2026
- F62 bis : zoom et déplacement de la visionneuse gérés par l'appli (plus rien de natif sur les pages, touch-action:
  none ; le navigateur ne fait plus ni zoom, ni défilement, ni sélection dessus) : deux doigts = zoom centré entre les
  doigts de 100 % (page entière en largeur) à 500 % ; un doigt = déplacement et défilement des pages, avec élan ;
  double-tap = 100 % ↔ 250 % à l'endroit touché ; PC : molette et Ctrl + molette. Pendant le geste le plan des pages
  est seulement transformé (fluide) ; à la fin, les pages sont redessinées nettes (page entière, ou partie visible en
  pleine définition au-delà de la limite des images de Safari). Zoom affiché dans la barre (« 3 pages · 250 % »).
  Sélection de la v1.15 (appui long, glisser, Copier) gardée, à tout zoom. Tous les documents.
  Recherche (git depuis la v1.13) : balise viewport inchangée (user-scalable=no) ; le zoom dépendait déjà de deux
  mécanismes du navigateur (événements « gesture » de Safari, événements touch sur Chrome) et le défilement était
  natif ; v1.14 / v1.15 avaient ajouté sur la zone des pages des écouteurs pointer et un touchmove non passif
  (sélection) ; les notes ont des écouteurs pointer sur window (sans blocage). Aucune cause certaine trouvée : d'où le
  zoom entièrement fait par l'appli.
- Réglages : ligne discrète « Test gestes » (PDF fictif de 3 pages : quadrillage, petit texte, mots à sélectionner).
- F61 bis : nouvelle note (et « Coller ») à la place libre la plus HAUTE au bord gauche : première position, en partant
  du haut de la zone des notes, où elle ne chevauche aucune note (écart 8) ; un trou entre deux notes ou le côté
  gauche d'une note placée à droite compte. Page pleine : au plus bas imprimable.
- F73 : bouton « Coller sur toutes les fiches » retiré (Copier et Coller restent).
- Nouveau cache hors ligne.

## v1.17 — 9 décembre 2026
- F74 : le zoom à deux doigts de la FICHE revient, géré par l'appli (comme la visionneuse) sur iPad et téléphone.
  Cause : la page interdit le zoom du navigateur depuis la v1.0 (« user-scalable=no », respecté par Chrome Android) ;
  Safari passait outre, mais ce zoom de toute la page était contré par la logique du clavier des notes (page remise en
  place et fiche défilée à chaque mouvement de la partie visible), devenue quasi permanente avec « toucher une note =
  écrire dedans » (v1.14) et les notes ouvertes directement (v1.15).
  Deux doigts : zoom fluide centré entre les doigts, 100 % → 400 % ; un doigt : défilement / déplacement avec élan ;
  la fiche est redessinée nette (SVG) et le fond du modèle redessiné depuis modele.pdf au-delà de la finesse de
  l'image ; pas de double-tap ; changer d'étape revient à 100 % ; balayage d'étape seulement à 100 % ; un glissé
  n'ouvre jamais une case. Cases, appui long, notes (déplacement + défilement automatique, écriture) inchangés à tout
  zoom. PC : Ctrl + molette.
- F75 : l'estimation de l'arrivée bloc est écrite comme l'heure réelle (Patrick Hand, même taille, mêmes places),
  sans faux gras et amincie par un liseré jaune de 0,6 pt, bleu foncé ; écran = PDF.
- F76 : le petit « H » des 6 cases d'heure (2 SLOT, ovales ETD / ETA, cases jaunes bloc départ / arrivée) est remonté
  en exposant : haut du H = haut des chiffres (mesuré : écart ≤ 0,4 unité, écran et PDF), même place horizontale,
  ancien H effacé (blanc ou jaune) ; chiffres inchangés.
- Visionneuse : plus d'erreur si on la ferme pendant qu'elle redessine une page nette.
- Nouveau cache hors ligne.


## v1.18 — 13 décembre 2026
- F77 : fin du blocage « 100 % » après un copier-coller dans une note sur iPad. Cause : un doigt dont iOS n'envoie
  jamais la fin (pris par la sélection / le menu Copier-Coller, ou posé sur un élément redessiné par le collage) restait
  compté par le zoom ; le doigt suivant devenait un « 2e doigt » (pincement fantôme : badge 100 %, fiche décalée qui suit
  un seul doigt). Doigts oubliés à chaque nouveau toucher principal, fin de tous les touchers, collage, appli en
  arrière-plan ; garde-fou : zoom ≤ 100 % → état normal, quelle qu'en soit la raison.
- F78 : Annuler / Rétablir (flèches dessinées) dans la barre des notes : texte, taille, couleur, gras, souligné,
  déplacement, 50 pas ; bandeau « Note supprimée · Annuler » 10 s.
- F79 : à l'ouverture (et au retour après plus de 30 min en arrière-plan) : 1re étape sans heure réelle d'arrivée
  bloc, ou Récapitulatif si tout est saisi.
- F80 : prévision du carburant restant (carburant départ − délestage prévu) dans la case verte de droite, écriture
  fine Patrick Hand bleu foncé ; ne compte nulle part (conso, Δ, Carnet, synchro).
- F81 : Δ ≤ 0 en bleu, Δ > 0 en rouge (écran et PDF).
- F82 : temps de nuit et atterrissages de nuit au Récapitulatif, calculés comme le Carnet de vol (règle R207 : nuit de
  30 min après le coucher à 30 min avant le lever du soleil, centre du soleil à −0,833°, minute par minute sur la route
  orthodromique, arrondi au dixième du Carnet ; atterrissage de nuit = heure bloc d'arrivée de nuit à l'arrivée).
  Table des terrains embarquée hors ligne (OurAirports, domaine public, 19 316 terrains, 345 Ko) ; terrain inconnu :
  « ? ». Rien de plus envoyé au Carnet.
- F83 : heures du Récapitulatif plus grandes, tiret serré, réduites juste ce qu'il faut à 360 px (route aussi).
- F84 : mode sombre automatique (réglage de l'appareil, suivi en direct) : interface, fiche (fond du modèle converti
  pixel par pixel, net, zoom compris), notes, Récapitulatif, visionneuse (pages inchangées). Le PDF ne change jamais.
- F85 : ☰ « Archiver la mission » / « Missions archivées » : tout est gardé (fiches, saisies, notes, volet Carnet,
  tous les documents et leurs PDF) ; ouverture en lecture seule, « Reprendre », suppression, « Exporter » en un fichier
  .json réimportable (Import. PDF ou « Importer une mission ») sans doublon ; « Nouvelle journée » propose d'archiver.
  Archives sur l'appareil seulement (la synchro du NAS ne peut pas les garder : voir le rapport de la v1.18).
- F86 : zone des notes sans limite basse (toujours ½ écran vide sous la note la plus basse), flèche « retour en haut ».
- Base locale version 4 (magasins « archives » et « archives-pdf »), nouveau cache hors ligne.

## v1.19 — 13 décembre 2026
- F87 : missions archivées sur le NAS (nouveau script séparé `fiche-archives.php`, paquet préparé à part, pas dans
  le dépôt) : une archive part dès que la connexion le permet (file d'attente hors ligne, nouvel essai automatique),
  envoi et téléchargement en morceaux de 256 Ko avec reprise, SHA-256 vérifié. « Missions archivées » montre les
  archives de l'appareil ET du NAS (tous les appareils) ; une archive seulement sur le NAS se télécharge (barre de
  progression) puis s'ouvre en lecture seule. « Supprimer partout ? » efface sur l'appareil et sur le NAS (les autres
  appareils effacent alors leur copie). Les archives de la v1.18 partent aussi. Sans `fiche-archives.php` : tout
  reste sur l'appareil, ligne « Archives NAS non installées », synchro et Carnet non touchés ; une clé refusée par les
  archives n'arrête que les archives.
- F88 : messages de confirmation : « Mission archivée sur cet appareil : N fiches, N documents, X Mo » après relecture
  et vérification de l'archive enregistrée (sinon message rouge « Archive INCOMPLÈTE … ») ; « Mission sauvegardée sur
  le NAS » / « Sauvegarde NAS en attente, nouvel essai automatique » ; « Fichier exporté » / « Export annulé » /
  message d'erreur ; état de chaque mission dans la liste (« sur cet appareil », « sur le NAS », « envoi en attente »).
  Messages au centre de l'écran, quelques secondes, fermés au toucher.
- Nouveau cache hors ligne.

## v1.20 — 13 décembre 2026
- F89 : Récapitulatif plus lisible, en « bulles » de même hauteur alignées en colonnes : route (bleu pâle), heures bloc
  « 08h06 – 08h48 » (gris clair), UNE bulle nuit lavande « lune 1.3 / 1 att. » (« lune 0.3 » sans atterrissage de
  nuit, rien sans nuit), dixièmes (jaune) ; étape sans heures : « heures non saisies » et « — ». iPad en paysage :
  toute la largeur, une ligne par étape, en-têtes de jour et TOTAL sur une ligne. Téléphone et iPad portrait : deux
  colonnes (route / heures, dixièmes / nuit). Mode sombre assorti. Valeurs et calculs inchangés.
- F90 : flèche Annuler / Rétablir : UN historique par fiche pour toutes ses notes (50 pas, ordre réel) : frappe,
  styles, déplacement, COLLER une note, SUPPRIMER une note. Avant, l'historique était celui d'UNE note : une note
  collée repartait d'un historique neuf, une note supprimée n'avait plus d'historique. Petite flèche ↶ dans la barre
  grise quand aucune note n'est ouverte et qu'il y a quelque chose à annuler. Le bandeau « Note supprimée · Annuler »
  fait la même chose (jamais deux fois). Historique gardé tant que l'app reste ouverte, vidé quand la synchro apporte
  une version de la fiche venue d'un autre appareil.
- F91 : menu ☰ : « Archiver la mission » bleu canard (icône boîte + flèche), « Missions archivées » ambre (icône pile de
  dossiers) ; ordre inchangé ; en sombre, « Nouvelle journée » redevient lisible.
- Nouveau cache hors ligne.

## v1.21 — 13 décembre 2026
- F92 : toucher « PAX : 2 + » (libellé et chiffre, à gauche du « + ») ouvre une petite fenêtre à trois gros boutons
  0, 1, 2 (pas de clavier) ; un toucher choisit et ferme. À 1 ou 0, le « 2 » imprimé est masqué en blanc et le nouveau
  chiffre est posé à sa place, en noir, à la même hauteur que le texte imprimé (Helvetica, comme le « Kg » redessiné),
  à l'écran, dans le PDF et en mode sombre. Total PAX = ce chiffre + passagers tapés ; POB = total + 2. Sans passager
  tapé : total et POB vides comme avant. Valeur par étape, recopiée sur les étapes suivantes (jamais les précédentes),
  synchronisée, archivée ; « Supprimer la saisie » la remet à 2. La case du nombre de passagers ne change pas.
- F93 : téléphone et iPad portrait : texte de la bulle nuit du Récapitulatif en gras, le plus grand possible jusqu'à la
  taille des heures bloc (15 px au moins), « att. » un peu plus petit si la place manque, lune plus petite collée à
  gauche. iPad paysage inchangé.
- F94 : plus aucun message dans la barre grise : tous les messages (import, réimport, synchro, Carnet…) s'affichent dans
  une bulle foncée, texte blanc gras, pastille verte / orange / rouge, centrée sur la case du n° d'étape ; si la case
  n'est pas visible (fiche défilée ou zoomée, Récapitulatif) : en haut au centre, sous la barre. ~5 s (plus si long ou
  erreur), fermée au toucher, ne bloque pas la fiche. « Champs à taper » : dit une fois par fiche (les cases orange
  restent). Messages au centre de l'écran (F88) inchangés.
- F95 : iPad paysage et PC : fiche en PLEINE LARGEUR par défaut (bande fine de 12 px de chaque côté) ; le bas de la fiche
  puis les notes se voient en faisant défiler. Réglages : « Affichage de la fiche : Pleine largeur / Fiche entière »
  (gardé sur l'appareil). Ce 100 % est la base du zoom aux doigts ; changer d'étape revient à 100 % et en haut. Taps,
  notes, positions et PDF inchangés. Téléphone et iPad portrait : rien ne change.
- Nouveau cache hors ligne.

## v1.22 — 13 décembre 2026
- F96 : retour à la « Fiche entière » par défaut (essai réel : en pleine largeur, le bas de la fiche était perdu). Un
  appareil réglé sur « Pleine largeur » par la v1.21 repasse une fois à « Fiche entière » ; ensuite le réglage de
  Réglages est respecté. Le modèle garde exactement sa taille et sa place d'avant (centré, bandes sur les côtés).
- F96 : la zone des NOTES (sous le modèle) prend toute la largeur de l'écran, bande fine de ~12 px de chaque côté (iPad
  paysage, PC) : créer, coller, déplacer (défilement automatique), sur toute cette largeur. Nouvelle note : bord gauche
  de la zone élargie, place libre la plus haute. Pointillés discrets aux bords du modèle : ce qui dépasse n'est pas
  imprimé. Positions toujours en unités de la fiche (synchro, archives) ; chaque note garde le bord où son texte
  revient à la ligne (même mise en page sur tous les appareils).
- F96 : écrans étroits (téléphone, iPad portrait) : rien ne change, sauf pour une fiche dont des notes dépassent la
  largeur du modèle : la page s'élargit juste assez pour toutes les montrer et s'affiche réduite pour tenir dans
  l'écran (zoom aux doigts possible). Aucune note n'est jamais hors d'atteinte.
- PDF inchangé : une note hors de la largeur du modèle n'est pas imprimée. Zoom, retour en haut, changement d'étape,
  bulles des messages et mode sombre suivent la zone élargie.
- Nouveau cache hors ligne.

## v1.23 — 13 décembre 2026
- F97 (écran seulement) : plus aucune démarcation d'impression dans la zone des notes (ni les pointillés verticaux
  des bords du modèle, ni le pointillé horizontal du bas d'impression).
- Le trait noir du bas du modèle descend au haut de la zone des notes élargie et en fait toute la largeur (même
  épaisseur, même noir ; éclairci en mode sombre). Le trait d'origine est masqué en blanc : le blanc du modèle
  rejoint celui de la zone des notes, sans bande grise.
- Notes, positions, zoom, synchro inchangés. PDF inchangé (trait d'origine à sa place).
- Nouveau cache hors ligne.

## v1.24 — 13 décembre 2026
- F98 : case MILAN : quand le log n'a pas d'indicatif mais un numéro de coque (« … in Q400… as M75 (…) »), la case
  prend les chiffres après « M » (« 75 »). Priorité : valeur tapée à la main, puis indicatif des Observations de la
  FDM, puis « as MILANxx » du log, puis numéro de coque « as Mnn ». Rien trouvé : case vide.
- Même règle à l'import, au réimport d'un log et avec « Actualiser Fiche » (LOG) : un indicatif tapé à la main
  n'est plus jamais remplacé par celui du log.
- Nouveau cache hors ligne.

## v1.25 — 13 décembre 2026
- Correction F98 (case MILAN vide avec un log « as Mnn ») : la lecture du log était bonne ; l'appli installée gardait
  une ancienne copie de js/analyse.js. Le relais de cache du site garde chaque fichier jusqu'à 10 minutes : juste après
  la livraison, le nouveau service worker a pu ranger l'ancien fichier dans son nouveau cache, et l'y garder. Désormais
  chaque fichier est demandé avec « ?v=VERSION » (adresse neuve, jamais servie périmée) à l'installation.
- Lecture du numéro de coque plus tolérante (majuscules, espace ou caractère invisible entre « M » et les chiffres).
- F99 : « Partager » de la visionneuse : sur PC (Windows, Mac, Linux) ou si le partage échoue, le PDF est téléchargé
  directement sous son nom ; iPad et téléphone : feuille de partage comme avant.
- Nouveau cache hors ligne.

## v1.26 — 13 décembre 2026
- F100 : bloc « FRAIS D'ESCALE » dans la fenêtre « Carnet de vol » : trois cases carrées « VOL JOURNÉE », « J.1 », « J.2 »
  (pas de Détachement), une seule cochée à la fois ; retoucher la case cochée = aucune.
- Cocher sur une étape recopie le choix sur les autres étapes du même jour pas encore envoyées au Carnet. Le lendemain d'un
  jour en J.1, les étapes sans choix reçoivent « J.2 » proposé (coché, modifiable, décochable ; retiré si plus aucun J.1).
- Valeur par étape, synchronisée et archivée avec le reste du panneau ; « Supprimer la saisie » ne l'efface pas.
- Envoi au Carnet : `"frais": { "type": … }` ajouté au vol seulement si une case est cochée (jamais de pays ni d'autre
  champ). Étape déjà envoyée : pas de renvoi automatique, comme pour les autres champs du panneau. Mode sombre.
- Nouveau cache hors ligne.

## v1.27 — 15 décembre 2026
- F101 : téléphone : le modèle de la fiche garde toute la largeur de l'écran à toutes les étapes, avec ou sans notes. Une
  note plus large (écrite sur un écran plus grand) garde sa vraie place et sa taille : on la voit en glissant sur le côté
  ou au zoom aux doigts (plus de page réduite à ~93 %). iPad et ordinateur : inchangés.
- F102 : Récapitulatif (téléphone et iPad) : case bleu canard « N appr. » (petit symbole d'approche dessiné par l'appli)
  sous les dixièmes ; avec de la nuit, la case nuit (« 0.6 / 1 ») et une petite case « N » se partagent la place. Ligne du
  jour et TOTAL « N appr. ». Nombre = valeur « Approches » du volet Carnet (1 par défaut en IFR, 0 en VFR ; volet jamais
  ouvert : la valeur qu'il prendrait). Envoi au Carnet inchangé, rien d'imprimé, mode sombre.
- F104 : deux dégagements dans le log : le 1er sur une ligne ajoutée au-dessus de « ALT: », le 2e sur la ligne imprimée ;
  « / Nm / Kg » recopiés du modèle à l'identique ; colonnes alignées (unités sous unités). Un seul dégagement : comme
  avant. Carburant de chaque dégagement lu dans son propre bloc « ALTERNATE #n » (le tableau FUEL ne donne que celui du
  dégagement le plus lointain : avant, ce carburant était mis avec le 1er dégagement). Cases tapables, imprimées,
  synchronisées ; une valeur tapée n'est jamais remplacée par un réimport ou « Actualiser ».
- Nouveau cache hors ligne.

## v1.28 — 15 décembre 2026
- F105 : deux dégagements : la ligne « ALT: » du modèle est remplacée par deux lignes « ALT 1 » / « ALT 2 » plus basses
  et plus aérées (place mesurée sur le modèle : 17 sous la case MILAN, 12 entre les lignes, pointillé à 9 au-dessus de
  l'ovale FL). Lettres de « ALT », « / Nm / Kg » et « 2 » tirées de la police intégrée au modèle (mêmes formes, même
  taille, noir) ; « 1 » absent de cette police : dessiné aux mêmes proportions. Pointillé du modèle sous la ligne du bas.
  Colonnes alignées, cases tapables sur les deux lignes. Un seul dégagement : strictement comme avant. Écran = PDF.
- F106 à F117 : Récapitulatif refait : n° · trajet (vert des cases carburant) · heures (gris) · grand espace ·
  « 2 appr » (teal, sans point ni symbole) · « 1 att » + soleil (bleu clair) ou + lune (blanc sur noir) · « lune 0.6 »
  (blanc sur noir, seulement s'il y a de la nuit ; place vide sinon) · dixièmes (bleu clair ; blanc sur noir si tout le
  vol est de nuit). Dans un jour, même largeur par catégorie (colonnes alignées) ; réduction automatique si la place
  manque (rien de coupé à 360 px). Ligne du jour et TOTAL : « 6 appr », « 3 att ☀ · 2 att ☾ », « nuit 2.1 ». Téléphone :
  deux lignes (trajet + dixièmes, puis heures + autres bulles). Mode sombre : bulles noires avec un léger contour clair.
- F103 : « Heures saisies : UTC / LOC » dans la fenêtre Carnet de vol (UTC par défaut ; par étape, recopié sur les
  étapes suivantes, synchronisé, archivé). LOC : heures converties en UTC avant l'envoi au Carnet (fuseau et heure
  d'été du terrain de départ pour le départ, de l'arrivée pour l'arrivée, changement de date compris : même règle que
  le Carnet). Terrain inconnu : message clair, rien n'est envoyé. Le Carnet ne lit pas d'indicateur LOC sur un vol
  déposé : seules les heures UTC sont envoyées. Nuit du Récapitulatif calculée en UTC ; heures affichées telles que
  tapées, petit « LOC » dans le Récapitulatif ; temps bloc calculé en UTC (différent seulement si les fuseaux diffèrent).
  Table des terrains : fuseau horaire ajouté (même table que le Carnet).
- Nouveau cache hors ligne (js/fuseaux.js et js/glyphes-alt.js ajoutés).

## v1.29 — 15 décembre 2026
- F119 : Récapitulatif : sous le TOTAL, bouton violet (violet du Carnet) « Envoyer au Carnet de vol (N étapes) », N = étapes
  pas encore envoyées ; « Tout est envoyé ✓ » grisé quand il n'en reste plus ; grisé avec « hors ligne » sans réseau (ou le
  message d'accès au NAS : réglages, Tester, clé refusée). Appui : « Envoyer N étapes au Carnet ? » (Annuler / Envoyer).
  Chaque étape pas encore envoyée part une par une, dans l'ordre, avec les valeurs de SON panneau Carnet (comme à son
  ouverture : reprise de l'étape d'avant, J.2 proposé), conversion LOC comprise, par la MÊME fonction que l'envoi à l'unité
  (deposerEtape) ; une étape déjà envoyée n'est jamais renvoyée. Sans heures bloc, terrain inconnu (LOC) ou champ manquant :
  sautée sans bloquer les autres. Clé refusée : arrêt immédiat de la série (aucun autre essai). À la fin : fenêtre « Carnet
  de vol », une ligne par étape (envoyée en vert, sautée : raison en orange, erreur : raison en rouge), bouton Fermer ;
  marque « envoyé » posée comme à l'unité (visible dans la fenêtre Carnet de l'étape).
- F118 : vol déposé d'une étape en « Heures saisies : LOC » : champ `"saisie": "loc"` en plus (heures toujours en UTC) ;
  en UTC : pas de champ. Lu par le Carnet de vol v1.08 ; un Carnet plus ancien l'ignore.
- Nouveau cache hors ligne.

## v1.30 — 15 décembre 2026
TÉLÉPHONE seulement (iPad et PC inchangés : mêmes mesures que la v1.29).
- F121 : fiche décalée vers la droite (bande vide à gauche) sur une étape dont les notes, écrites sur iPad, dépassent le
  modèle des deux côtés. Cause : la page commence au bord gauche de la zone des notes élargie ; le modèle n'était cadré à
  l'écran que par un décalage horizontal posé UNE fois à l'ouverture de l'étape ; sur le téléphone ce décalage pouvait être
  perdu (page qui vient juste de s'élargir, redessin) et rien ne le reposait. Il est maintenant reposé à chaque image
  pendant 1 s après chaque ouverture d'étape, tant que le doigt n'a pas touché la fiche : la fiche s'ouvre toujours bord à
  bord, comme sans note ; les notes restent à leur vraie place et s'atteignent en glissant ou en zoomant.
- F120 : Récapitulatif sur téléphone : rangée des documents (LOG … DIVERS) masquée (revient sur une étape) ; carte : en
  haut trajet + « N appr » + « 1 att ☀/☾ », en bas les heures bloc (+ bulle nuit à leur droite s'il y a de la nuit) ;
  dixièmes seuls à droite, bulle à la taille du chiffre, centrée verticalement. Trajet et heures de même largeur. Règles
  de la v1.28 et bouton d'envoi de la v1.29 inchangés.
- Nouveau cache hors ligne.

## v1.31 — 15 décembre 2026
TÉLÉPHONE seulement (iPad et PC inchangés : mêmes mesures que la v1.30 ; impression inchangée).
- F122 : notes affichées en entier sans rien toucher. Le téléphone gère à part la partie haute (modèle, bord à bord,
  comme avant) et la zone des notes : quand la zone des notes est plus large que la page (notes écrites sur iPad, zone
  élargie des deux côtés, y compris le bord de retour à la ligne gardé dans la note), TOUTE sa largeur est réduite pour
  tenir exactement dans la largeur de l'écran, alignée à gauche, un seul facteur pour tout (texte, positions, tracé,
  guides), avec la ligne noire du haut de la zone comme point fixe. Les données ne bougent pas : les notes gardent leurs
  vraies coordonnées (synchro, iPad, PC, PDF). Saisie, sélection, création, déplacement : coordonnées converties dans les
  deux sens (une note créée ou déplacée sur le téléphone tombe au même endroit sur l'iPad) ; retour à la ligne d'une note
  créée sur le téléphone inchangé. Plus de glissement de la page sur le côté à 100 % ; défilement vertical et zoom à deux
  doigts gardés ; changer d'étape remet à 100 %.
- Le recadrage « 1 seconde » de la v1.30 (F121) est retiré : la page ne dépasse plus de l'écran, il n'y a plus rien à
  recadrer (le décalage venait du glissement sur le côté, désormais impossible).
- Nouveau cache hors ligne.

## v1.32 — 15 décembre 2026
TÉLÉPHONE seulement (iPad et PC inchangés).
- F123 : Récapitulatif : texte des heures bloc agrandi au maximum qui tient dans sa bulle actuelle (bulle inchangée,
  rien d'autre ne bouge), petite marge intérieure ; même taille sur toutes les cartes du jour (celle de l'horaire le plus
  long, « LOC » compris) ; même graisse que le trajet. Avec un « LOC » qui fait déjà la largeur de la bulle : taille
  inchangée (rien ne dépasse).
- Nouveau cache hors ligne.

## v1.33 — 15 décembre 2026
- F124 : Récapitulatif : heures bloc encore plus grandes sur TÉLÉPHONE, sans agrandir la bulle ni rien déplacer : horaire
  compact « 11h18–12h06 », marge intérieure réduite au minimum, taille = la plus grande qui tient, même taille sur la
  journée, au plus celle du texte du trajet (atteinte à 360 et 412 px). Heures tapées en LOC (F103) : le mot « LOC » est
  remplacé par un tout petit « L » SOUS le tiret, centré, sans largeur (il ne réduit plus la taille des heures) ; même
  repère sur iPad et PC (rien d'autre n'y change ; une bulle d'heures qui était élargie par « LOC » ne l'est plus).
- Nouveau cache hors ligne.

## v1.34 — 17 décembre 2026
- F126 : carburant de départ tapé (case verte de gauche) → ovales de droite recalculés : « Fuel TO » = valeur tapée ;
  « Qté Atterrissage si Fuel TO » = valeur tapée − carburant d'étape (même calcul que F80, sans roulage). Même écriture
  (Black Ops One violet), recalcul immédiat, imprimé. Les valeurs du log restent gardées dans la fiche : case verte vidée
  → elles reviennent ; « Actualiser Fiche » et le réimport ne changent pas les ovales tant que la case verte est remplie.
- F127 : case venant du log modifiée à la main : la fenêtre de saisie (et celle du carburant) affiche sous le champ
  « Valeur du log : 11h15 » + bouton « Remettre la valeur du log » (absents si rien n'a changé ou sans log). Valeurs du
  log gardées à part dans la fiche (valeursLog, synchronisées) ; anciennes fiches : relues une fois dans leur PDF.
- F128 : chevauchement des horaires prévus (arrivée prévue de l'étape N après le départ prévu de N+1, même jour) :
  bulle de message à la saisie qui crée ou révèle le conflit (plusieurs : un seul message qui les liste), à l'ouverture
  de l'appli, après import / Actualiser ; ovales ETA de N et ETD de N+1 cerclés d'orange tant que le conflit existe
  (écran seulement). Rien n'est décalé.
- F129 : note déplacée vers le haut : elle bute sur le haut de la zone des notes ; le défilement automatique ne remonte
  jamais au-dessus de la ligne noire.
- F130 : note tenue ~2 s sur une autre : l'autre glisse (animation douce) juste en dessous, à une ligne d'écart, les
  suivantes en cascade ; lâchée avant 2 s : la note lâchée se place juste sous l'autre (cascade aussi). Un seul ↶ annule
  tout ; positions enregistrées et synchronisées (téléphone : réduction F122 prise en compte).
- F131 : défilement automatique pendant le déplacement d'une note : vitesse maximale divisée par 2, démarrage
  progressif (~0,6 s) ; zone du bord inchangée.
- Nouveau cache hors ligne.

## v1.35 — 18 décembre 2026
- F132 (bogue v1.34) : une heure modifiée à la main changeait l'ordre des étapes. Cause : les étapes étaient triées par
  date puis par heure de départ prévue, celle de la fiche, donc la valeur tapée. Désormais, ordre unique partout (flèches,
  « Étape N / M », boutons du bas, Récapitulatif, Carnet, F128, J.1 / J.2, synchro, archives, impression) : par
  journée, numéro d'étape quand toutes les étapes du jour ont un numéro de la FDM ou tapé, sinon heure de départ
  ORIGINALE du log (valeurs du log gardées à part). Une heure tapée (ETD, ETA, bloc…) ne déplace plus rien ; seule
  l'alerte F128 la signale. Fiches déjà mélangées : remises en ordre à l'ouverture (valeurs du log relues une fois dans
  le PDF), sans perte de saisie ni de notes ; la synchro suit le même ordre.
- F128 : départ prévu de l'étape suivante plus tôt que celui de l'étape tapée : signalé (n'est plus pris pour le
  lendemain, sauf écart de plus de 12 h).
- Nouveau cache hors ligne.

## v1.36 — 19 décembre 2026
- F133 : Récapitulatif : dans la bulle des dixièmes de chaque étape, « IFR » ou « VFR » en petit SOUS la durée :
  exactement la valeur envoyée au Carnet (choix de la fenêtre Carnet de vol de l'étape, f.carnet.regles ; fenêtre jamais
  ouverte : même règle que l'envoi, reprise de l'étape précédente déjà remplie, sinon IFR ; rien n'est enregistré). Même
  police et couleur que la durée, 40 % de sa taille, au moins 8 px, centré (blanc sur l'étape tout de nuit). La durée garde sa taille ; la bulle grandit un peu en
  hauteur seulement si nécessaire, même hauteur pour toutes les cartes. Rien pour une étape sans heures ; ligne du
  jour et TOTAL inchangés. iPad et téléphone ; écran seulement.
- Nouveau cache hors ligne.

## v1.37 — 19 décembre 2026
- F135 : adresse du NAS écrite dans l'appli (règle commune aux PWA qui parlent au NAS) :
  https://grisonb.synology.me/carnet-api, services `carnet.php` (dépôt au Carnet, liste des missions, bouton Tester),
  `fiche-sync.php` (synchro des fiches) et `fiche-archives.php` (archives). Réglages : la case « Adresse du NAS »
  disparaît, il ne reste que la clé (tapée une fois par appareil, gardée sur l'appareil) ; « Tester » essaie
  l'adresse intégrée avec la clé. Appareil déjà réglé : passage à l'adresse intégrée sans rien demander, clé gardée,
  ancienne adresse effacée, connexion « testée », synchro et archives reportées (ni nouveau Tester, ni nouvelle
  première synchro). Messages « réglez l'adresse du NAS et la clé » → « tapez la clé du NAS ».
- Appli servie en local (serveur de test) : faux NAS du serveur, jamais le vrai.
- Confidentialité : l'adresse du NAS est désormais permise dans le dépôt ; les clés et mots de passe restent
  interdits. Nouveau script `outils/verifier-confidentialite.sh` (adresse acceptée, clés bloquées).
- Nouveau cache hors ligne.

## v1.38 — 19 décembre 2026
- F136 : Réglages : connexion / déconnexion au NAS. « Clé » devient « Mot de passe NAS » (mot de passe du Carnet,
  envoyé et vérifié comme avant) ; « Tester » devient « Connexion » ; texte d'explication sous la case supprimé.
  Non connecté : case + « Connexion ». Connecté (ou appareil déjà testé en v1.37, sans rien retaper) : « Connecté au
  NAS » + « Déconnexion ». Déconnexion (« Se déconnecter du NAS sur cet appareil ? » Oui / Annuler) : mot de passe
  effacé sur cet appareil seulement, plus aucun appel automatique (synchro, archives, Carnet) ; fiches, notes,
  documents et files d'attente gardés (rien d'effacé ni noté comme supprimé), envoyés après la prochaine connexion.
  Mot de passe refusé plus tard : retour à la case avec « Mot de passe NAS refusé : retape-le dans ☰ Réglages puis
  touche Connexion. ». Bouton « Oublier » remplacé par « Déconnexion » ; « Enregistrer » n'efface jamais le mot de
  passe. Messages « clé » → « mot de passe NAS », « Tester » → « Connexion ». Voyant de synchro inchangé.
- Nouveau cache hors ligne.

## v1.39 — 26 décembre 2026
- F138 : nouveau format des logs ForeFlight. Trois variantes lues : ancien format anglais, nouveau anglais, nouveau
  français. En français, le délestage, le carburant au décollage, à l'atterrissage et le mini décollage restaient vides
  (libellés Etape, Roulage, Total, Atterrissage, Min Bloc, Dégagement) ; au réimport d'un log français sur une fiche
  existante, les anciens carburants restaient en place. Tableau FUEL lu seulement dans ses propres colonnes et jusqu'au
  tableau suivant (poids, niveaux et points jamais pris pour un carburant) ; libellés coupés sur 2 lignes, OACI du
  dégagement sur une ligne plus bas, nombres collés, lignes Holding et Discretionary acceptés.
- Carburant du dégagement : règle inchangée. Un dégagement : ligne « Alternate Fuel » / « Dégagement » du tableau FUEL
  (sinon USED du dernier point de son tableau ALTERNATE). Deux dégagements : USED pour le 1er, tableau FUEL pour le 2e.
- Nouveau cache hors ligne.

## v1.40 — 26 décembre 2026
- F139 : un seul dégagement : son carburant est maintenant la valeur USED du dernier point de son tableau ALTERNATE (la
  ligne « Alternate Fuel » / « Dégagement » du tableau FUEL peut être plus grande) ; tableau FUEL seulement si USED est
  illisible. Deux dégagements : inchangé. Une valeur tapée à la main n'est jamais remplacée.
- Nouveau cache hors ligne.

## v1.41 — 26 décembre 2026
- F139 SLOT : une seule case SLOT (celle du haut) ; la case du bas du modèle est masquée en blanc (écran, impression), avec
  à sa place « (-5 min / +10 min) » (Helvetica 10 pt, noir, centré sous la case). Toucher la case : nouveau slot au clavier,
  « CNL », « Vider la case », historique (le plus récent en haut, avec l'heure de saisie ; toucher un ancien slot le réactive,
  sans doublon) et « Effacer l'historique » (Oui / Annuler ; la case garde sa valeur). Le slot ne change jamais ETD, ETA,
  dixièmes ni contrôle des horaires (F128). Slot et historique gardés au réimport et par « Actualiser Fiche »,
  synchronisés, archivés ; effacés par « Supprimer la saisie ». Seul le slot actif ou « CNL » est imprimé.
- Anciennes fiches à 2 slots : celui du bas devient le slot actif, celui du haut passe dans l'historique (heure inconnue).
- (Le numéro F139 a aussi servi pour le carburant du dégagement en v1.40.)
- Nouveau cache hors ligne.

## v1.42 — 26 décembre 2026
- SLOT : le mot « SLOT » imprimé, la case et la tolérance sont descendus ensemble de 20 unités (écran et impression),
  sans toucher l'ovale ETD (28 unités libres).
- « (-5 min / +10 min) » en rouge (même rouge que le mot « SLOT » imprimé) et gras, taille inchangée.
- Nouveau cache hors ligne.

## v1.43 — 26 décembre 2026
- FDM : l'équipage complet de chaque étape (CDB, PIL et toutes les colonnes PNC) est lu et gardé dans la fiche, champ
  « equipage » (ex. ABC/DEF/GHI/JKL ; case vide sautée ; rien trouvé = vide). Il suit la fiche : synchro, archives, export,
  import. Mis à jour par une FDM réimportée ou « Actualiser Fiche ». Préparation pour l'appli Weight & Balance.
- FDM importées avant : relues une fois dans leur PDF gardé, sans question, après une synchro réussie ; seuls l'équipage et la
  date de modification de la fiche (nécessaire à l'envoi) changent. Équipage seul reçu d'un autre appareil : pas de message.
- Rien ne change à l'écran, à l'impression ni dans l'envoi au Carnet de vol (copilote compris). Rien à changer sur le NAS.
- Nouveau cache hors ligne.

## v1.44 — 27 décembre 2026
- F141 : « Qté Atterrissage si Fuel TO » = Fuel TO affiché − carburant d'étape, que le Fuel TO vienne du log, de la case verte
  de départ ou d'une saisie dans l'ovale ; pareil si le carburant d'étape est modifié. Tout est revenu aux valeurs du log →
  atterrissage du log. Entre la case verte et l'ovale Fuel TO, la dernière saisie gagne. Un atterrissage tapé à la main n'est
  jamais écrasé (ni recalcul, ni réimport, ni « Actualiser Fiche »), jusqu'à « Valeur LOG ». Écran, PDF, synchro, archive.
- F142 : bouton « Valeur LOG » toujours visible dans la fenêtre des 20 cases remplies par le log (mini décollage compris), grisé
  si la case a déjà la valeur du log ; il remet la valeur, ferme la fenêtre et refait les calculs liés (ETA, atterrissage,
  alertes d'horaires). « Valeur FDM » : même principe pour le n° de FDM, le n° d'étape et le MILAN.
- Champs lus par Weight & Balance : noms et formes inchangés. Nouveau cache hors ligne.

## v1.45 — 27 décembre 2026
- Chaque fiche garde les trois carburants violets tels qu'affichés : `fuelTOAffiche`, `etapeFuelAffiche`, `fuelLdgAffiche`
  (kg entiers, `null` si rien d'affiché), par la même fonction que l'écran et le PDF. Pour l'appli Weight & Balance.
- Mis à jour à chaque enregistrement de la fiche ; présents dans la synchro, les archives et l'export.
- Fiches existantes : complétées sans question après une synchro réussie seulement ; date de modification changée seulement si
  une des trois valeurs change. Une fiche modifiée par un appareil resté en version plus ancienne est corrigée de même.
- Champs existants, écran, impression, envoi au Carnet et NAS : rien ne change. Nouveau cache hors ligne.

## v1.46 — 27 décembre 2026
Des fiches effacées réapparaissaient après une mise à jour. Causes reproduites sur le faux NAS :
- effacement fait pendant un calcul automatique (équipage v1.43, carburants v1.45) : les fiches étaient réécrites derrière, cachées
  dans l'appareil, et revenaient à l'ouverture suivante ; puis elles repartaient vers le NAS ;
- effacement pas encore arrivé au NAS (sans réseau, appli fermée aussitôt) : un autre appareil qui complétait ces fiches les
  « rajeunissait », et elles gagnaient contre l'effacement ; après 24 h, l'effacement était abandonné sans le dire ;
- appareil pas ouvert depuis la v1.33 : relecture des logs avant la synchro.
Corrections :
- Ce que l'appli complète seule (équipage, carburants affichés, valeurs du log, numéros) n'avance la date que d'1 ms.
- L'effacement est noté avant d'effacer, part au bout d'une demi-seconde (4 s avant), et reste en mémoire 60 jours : une version
  pas plus récente ne revient jamais ; une fiche remise par une écriture en cours est retirée (copie gardée 7 jours).
- Effacement jamais envoyé depuis plus de 24 h : question « Effacer partout … effacées ici ? » (Oui / Non).
- Même date et contenu différent sur deux appareils : la version du NAS est prise. Rien à changer sur le NAS.

## v1.47 — 27 décembre 2026
- F144 : case « Refuelling » dans la fenêtre de l'ovale du bas à droite (Fuel TO) : contour bleu deux fois plus épais et « REFUELLING »
  dessous (Helvetica gras 7 pt, la place entre l'ovale et la ligne du bas), écran et PDF. Prise en compte avec « Valider » ; cette étape
  seulement ; aucun calcul changé ; « Supprimer la saisie » décoche.
- F145 : « Configuration » à côté de l'avion (volet Carnet) ; M73 et M74 sans « ECA » ni « Pax + Tank » (retour à « Pax » + message).
- F146 : « PSC » à droite du copilote : « ABCDEF » ou « ABC DEF » → « ABC / DEF », 2 trigrammes au plus ; pré-rempli avec les PNC de la FDM ; tapé à la main : gardé.
- Configuration et PSC recopiés sur les étapes suivantes du même jour pas encore envoyées, sauf celles changées à la main ; ni envoyés au Carnet, ni imprimés.
- Avion proposé dans le volet Carnet : celui tapé avant le même jour, sinon l'en-tête du log, sinon M75 ; plus l'avion de la dernière
  mission. Un numéro tapé n'est plus recopié sur les jours suivants, ni par-dessus celui tapé sur une autre étape.
- Champ `avion` (« M73 » à « M80 », jamais vide) : numéro affiché dans ce volet ; jamais l'indicatif.
- Champs `config`, `psc`, `refuelling`, `avion` pour Weight & Balance ; anciennes fiches complétées après une synchro réussie, « maj » + 1 ms.

## v1.48 — 27 décembre 2026
Aspect à l'écran seulement : aucune case ne bouge ; PDF identique à la v1.47, sauf la couleur du Refuelling.
- F148 : mêmes boutons dans toutes les fenêtres de saisie, même ordre, 48 px : Effacer (rouge clair), Annuler (orange clair), Valider (vert
  plein). SLOT a maintenant « Effacer » comme les autres ; « Vider la case » et « CNL » restent.
- F149 : Refuelling (ovale et texte) en bleu clair #1E9BE0, écran et PDF.
- F150 : case à la largeur de ce qu'on y tape, centrée ; titre centré ; aide et « Valeur LOG » centrés dessous.
- P1 : le modèle était affiché en image de 2481 px réduite par l'appareil, donc un peu floue à 100 %. Il est maintenant redessiné depuis
  le modèle PDF aux pixels réels de l'écran, à tous les zooms ; l'image reste en secours le temps du dessin.
- P2 : iPad et PC : fond gris doux, coins arrondis, ombre légère (sans flou : une ombre floutée ralentissait le défilement) ; fiche et
  zone de notes à la même taille et à la même place. Téléphone : rien.
- P3 : barre du haut : documents tous pareils (présent blanc, absent gris pointillé, ouvert bleu marine), 48 px, 16 px gras (15 avant) ;
  flèches et menu carrés gris. Téléphone : mêmes tailles qu'avant. iPad portrait (deux rangées) : barre plus haute de 4 px.
- P4 : case touchée éclairée 0,3 s dès le contact ; liseré bleu pointillé des cases vides à taper avant le vol (étape, PAX, FRET, mini
  décollage) ; jamais imprimés.
- P6 : la fiche glisse d'une étape à l'autre en 0,25 s (flèches, balayage) ; rien si « Réduire les animations » ou fiche zoomée.
- Nouveau cache hors ligne.

## v1.49 — 27 décembre 2026
- Case touchée : la fenêtre s'ouvre au lever du doigt (« touchend »), sans attendre le « click » que Safari envoie plus tard ; ce clic
  est annulé. Pas au contact du doigt : on ne sait pas encore s'il va glisser, et Safari n'ouvre pas le clavier à ce moment. Balayage,
  défilement, zoom à deux doigts et déplacement d'une note n'ouvrent rien. Aucun geste existant changé. Souris : comme avant.
- Réglages : « Test toucher » : mesure sur l'appareil le temps entre le lever du doigt et l'ouverture, avant et maintenant.
- Fenêtre du carburant : même voile que les autres fenêtres (plus de flou derrière, long à dessiner).
- SLOT : « Vider la case » supprimé : « Effacer » puis « Valider » fait la même chose, y compris pour retirer « CNL ».
- Nouveau cache hors ligne.
- Validé sur iPad le 27 décembre 2026 : v1.48 (netteté, zoom, glissement) ; v1.49 : « Test toucher » 247 ms avant, 5 ms maintenant ;
  fenêtre et clavier ouverts tout de suite (heure, carburant, PAX).

## v1.50 — 27 décembre 2026
- F151 : à l'écran seulement, les 13 cases rectangulaires (DATE, route, n° d'étape, MILAN, total PAX, FRET, SLOT, cases jaunes et vertes)
  ont des coins arrondis, un contour fin plus foncé que leur fond (rouge gardé pour SLOT) et une ombre légère sans flou. Places, tailles,
  fonds, textes et valeurs inchangés. Impression et PDF identiques à la v1.49. Liseré « à remplir » et case touchée arrondis aussi.
- « Test toucher » retiré des Réglages, mesure faite sur iPad : 247 ms avant, 5 ms depuis la v1.49.
- Nouveau cache hors ligne.

## v1.51 — 27 décembre 2026
- À l'écran seulement ; impression et PDF identiques à la v1.50. Aucune case ne bouge.
- F152 : trait du profil bleu-noir, 1,5 fois plus épais, sommets et bouts arrondis, un point au décollage et à l'atterrissage, trois petits
  avions vus de profil posés dessus (montée, début de croisière, descente).
- F153 : couleur des valeurs selon leur type : identification en bleu marine, heures et temps en vert, carburants en violet, dégagements en
  bleu-gris, PAX et FRET en brun-rouille. Rouges, noir du modèle et Refuelling inchangés. Prévisions en écriture fine : même couleur que
  la valeur réelle (vert, violet). Thème sombre : mêmes familles, plus claires.
- Nouveau cache hors ligne.

## v1.52 — 27 décembre 2026
- Copie hors ligne reconstruite en entier : Weight & Balance, jusqu'à sa v1.43, effaçait aussi celle de la Fiche (même adresse de site ;
  corrigé dans sa v1.44). Ouvrir cette version une fois avec du réseau suffit.
- F154 : appli de l'écran d'accueil : barre du haut juste sous la barre d'état, même règle que Weight & Balance (zone annoncée par
  l'appareil, 6 px au moins ; avant : 24 px au moins, plus 4 px). La fiche gagne cette hauteur. Navigateur sur PC : inchangé.
- F156 : barre du haut : « 1 / 4 » au lieu de « Étape 1 / 4 » ; flèches et boutons à la même place.
- PDF identique à la v1.51. Nouveau cache hors ligne.

## v1.53 — 27 décembre 2026
- F155 : Weight & Balance dans la Fiche (js/wb.js) : bouton « W&B » jaune sur bleu, à droite de la corbeille ; panneau plein écran qui reçoit
  toutes les étapes de la même FDM (messages, format version 1) et s'ouvre sur l'étape affichée ; « < Fiche » ramène à la même étape.
  Créé au premier toucher, masqué ensuite ; retiré de la mémoire avant un PDF de plus de 8 Mo. Il faut Weight & Balance 1.45 ou plus.
  Mission archivée ouverte en lecture seule : bouton absent.
- Hors ligne : avec du réseau, la Fiche installe et met à jour elle-même la copie hors ligne de Weight & Balance, sans l'ouvrir. État dans le
  menu ☰ : « Centrage : prêt hors ligne (v…) » ou « Centrage : pas prêt, ouvrir une fois avec du réseau ».
- F156 : le bouton du PDF devient « W&B PDF ». iPad paysage : les boutons de documents se partagent la largeur (☰ toujours à l'écran).
- F157 : barre du haut pleine et collée en haut de l'écran, comme Weight & Balance. Elle n'avait pas de fond à elle : iPadOS 26 pose alors sa
  bande floue près de la barre d'état, et la v1.52 y avait remonté les boutons. Même hauteur. À vérifier sur iPad.
- PDF identique à la v1.52. Nouveau cache hors ligne.

## v1.54 — 27 décembre 2026
- F158 : flou du haut de l'écran sur iPad (iPadOS 26), Fiche et panneau Weight & Balance. Lu dans le code de WebKit (branche safari-7622) : la
  bande sous l'heure est pleine si un élément fixe et opaque a été repéré tout en haut de la page principale, floue sinon ; sur iPad il n'est
  cherché qu'avant le premier toucher, et oublié s'il est caché ensuite, jusqu'à la fermeture de l'appli. Or la Fiche cachait sa barre pendant
  l'écriture d'une note. Correction : bandeau plein permanent (`#fond-haut`), jamais caché, et barre réduite au lieu d'être cachée.
  La bande n'existe pas dans WebKit sur PC : résultat à confirmer sur iPad.
- Panneau Weight & Balance : l'iframe n'est plus recréée quand Weight & Balance a été mis à jour entre deux ouvertures (il propose lui-même
  « Nouvelle version prête ») ; avant un gros PDF, elle n'est retirée que si Weight & Balance a confirmé son enregistrement.
- Écran et PDF inchangés. Nouveau cache hors ligne.

## v1.55 — 28 décembre 2026
- F158 : nom du PDF de masse et centrage (« W&B FDM … rév. ….pdf ») : fabriqué par Weight & Balance, la Fiche ne le renomme nulle part
  (partage, téléchargement, copie reçue par le NAS) ; « & » vérifié partout. Rien à changer dans la Fiche.
- F159 : étape choisie dans le panneau Weight & Balance affichée au retour dans la Fiche. Ajout facultatif au format de messages v1 : `etape`
  { id } et `id` dans `fermer` (id de la fiche). Suivi seulement à la fermeture ; id absent ou inconnu : même étape qu'avant.
- F160 : Récapitulatif : le numéro et le trajet de la carte sont des boutons qui ouvrent l'étape ; les autres bulles l'ouvrent toujours.
- F161 : Récapitulatif : toucher le blanc de la carte la passe en gris (« saisie dans le logiciel compagnie »), un 2e toucher la remet en
  blanc. Champ `saisieCompagnie`, synchronisé ; ni imprimé, ni envoyé au Carnet, ni lu par Weight & Balance. Mission archivée : lecture seule.

## v1.56 — 28 décembre 2026
- F162 : nouvelle version prise sans fermer l'appli (js/maj.js). Recherchée à chaque retour au premier plan et toutes les 15 min, téléchargée en
  entier en fond, puis en attente : la page ouverte garde ses fichiers. Au retour suivant, si rien n'est en cours et que l'écran n'a pas été
  touché, rechargement sur la même mission, la même étape et la même page ; sinon bouton « Nouvelle version prête ». Prête à l'ouverture de
  l'appli : prise tout de suite. Hors ligne : rien. Le passage de la v1.55 à la v1.56 se fait encore à l'ancienne (fermer, rouvrir).
  Trouvé en test : recharger pendant une recherche de version bloque les suivantes dans WebKit ; les deux ne se croisent donc jamais.
- F163 : ovales des heures (départ, temps de vol, arrivée) : contour, « H » et point en vert. Le SLOT reste rouge.
- F164 : ovales de carburant : contour et « Kg » en violet ; l'ovale en Refuelling ne change pas.
- F165 (essai) : l'ovale FL passe sous le trait du profil, à gauche de la distance ; lettres et contours en bleu marine ; zones de toucher
  déplacées avec les ovales.
- F163 à F165 : écran seulement (js/ovales.js). PDF identique à la v1.55. Nouveau cache hors ligne.

## v1.57 — 28 décembre 2026
- F166 : profil aéré : palier du trait remonté de 35 unités (la moitié du vide sous « ALT 2 »), départ et arrivée inchangés ; les trois avions
  suivent. Ovales FL et distance montés d'autant (même écart sous le trait), temps de vol de 12 unités. Zones de toucher déplacées.
- F167 : date : un quart de chiffre d'espace de chaque côté des « / », même taille. Le début ne bouge pas.
- F168 : POB centré sur l'encre réelle des chiffres, mesurée sur la police de l'appareil (avant : table fixe d'Helvetica), et sur le centre
  exact du rond du modèle. Écart mesuré en test : 0,2 px au plus (environ 1 px avant), écran et PDF.
- F166 et F167 : écran seulement. PDF : seul le POB change. Nouveau cache hors ligne.

## v1.58 — 28 décembre 2026
- F168 bis : POB dessiné avec des contours embarqués (js/chiffres-pob.js : TeX Gyre Heros Bold, équivalent libre d'Helvetica Bold), plus avec
  la police de l'appareil : même dessin et même place sur iPad, téléphone, PC et PDF. Boîte de l'encre centrée sur le rond (0,1 px).
  Correction à l'œil, vers la gauche : « 1 » (2 unités), « 11 » (1,5), « 4 » (1). La mesure de police de la v1.57 est retirée.
- F169, F171 : « H » des ovales d'heures et « Kg » des ovales violets en gras. F174 : « FL » et « Nm » en gras, 20 % plus gros.
- F170 : avion de croisière au milieu du palier.
- F172, F173 : cases jaunes et vertes : « H », « . » et « Kg » dans la couleur et l'écriture des chiffres dès qu'une valeur est montrée ; case vide
  ou simple prévision (écriture fine) : lettres noires du modèle.
- F175 : ligne(s) de dégagement d'une seule couleur (#3e5570), pointillé noir gardé.
- F169 à F175 : écran seulement. PDF : seul le POB change. Nouveau cache hors ligne.

## v1.59 — 28 décembre 2026
- F162 refait (la mise à jour automatique ne se faisait pas sur iPad), sur la méthode de Weight & Balance : le service worker prend la main dès
  que tous ses fichiers sont là ; le seul retour au premier plan suffit à chercher ; enregistrement redemandé à chaque fois. Rechargement tout
  seul dans les 30 s après un retour, écran pas touché et rien en cours ; sinon bouton. Aucune attente sans limite (la v1.58 restait bloquée si
  une recherche ne répondait jamais), jamais navigator.onLine, version publiée lue sans cache, réveil sans événement reconnu, téléchargement
  interrompu repris. Cause exacte sur l'iPad non prouvée : chacune de ces pannes, imitée en test, bloque la v1.58 et plus la v1.59.
- Menu ☰ : ligne de diagnostic de la mise à jour (état, dernière recherche, version en ligne, dernier retour) ; un toucher : recherche.
- F176 : cases jaunes et vertes vides : « H », « . » et « Kg » dans leur aspect final (écran seulement) ; prévisions inchangées.
- F168 ter : POB : centre de masse de l'encre sur le centre du rond, horizontalement (écran et PDF) ; corrections à l'œil retirées.
- F177 : double toucher sur l'heure bloc de départ ou d'arrivée : heure actuelle au multiple de 6 min (reste 0 à 3 : en dessous ; 4 et 5 :
  au-dessus), UTC, ou heure du terrain si l'étape est en LOC. La fenêtre s'ouvre toujours au 1er toucher. ↶ l'annule (même pile que les notes).
- PDF : seul le POB change. Nouveau cache hors ligne.

## v1.60 — 28 décembre 2026
- F178 : ☰ « Import. PDF » devient « Import. mission » : fenêtre avec « Importer un PDF » (import manuel inchangé, même hors ligne) et la liste
  des missions du Drive de la compagnie (à venir, la plus proche en haut ; puis dossiers sans date). Toucher une mission :
  ses PDF sont tous téléchargés, puis passent par l'import habituel. 2e toucher : seulement les fichiers nouveaux ou modifiés. Réseau
  perdu en route : rien ne change. Résumé : nombre et genres, fichiers ignorés et pourquoi.
- Réglages : adresse du script et clé Drive masquées, gardées sur l'appareil seulement (ni synchro, ni archive), « Tester », « Effacer ». Une
  seule adresse possible : celle d'un script Google. Le script (lecture seule) et sa notice sont hors du dépôt.
- Année d'une mission (absente du nom) : prochaine occurrence à partir d'aujourd'hui, avec 7 jours de tolérance en arrière (les missions passées
  sont archivées ailleurs).
- Corrigé (défaut depuis la v1.27) : un PDF inconnu créait une étape vide au lieu d'aller dans DIVERS (cases facultatives comptées à tort).
- Impression et PDF inchangés. Nouveau cache hors ligne (js/drive.js ajouté).

## v1.61 — 28 décembre 2026
- F179 : l'adresse du script et la clé Drive, tapées sur un seul appareil, arrivent sur les autres par la synchro du NAS (fiche-sync.php inchangé).
  La saisie la plus récente gagne ; « Effacer » efface sur tous les appareils. Réglages tapés en v1.60 : envoyés tout seuls. Nouvelle journée :
  gardés. Jamais dans la base des fiches, les archives, les missions exportées, les messages ni à l'écran.
- Sur le NAS : élément « reglage-drive » du registre de la synchro, EN CLAIR (dossier privé hors du web, lu avec le mot de passe seulement) ;
  effacé = marque sans adresse ni clé, mais les copies quotidiennes du registre (14) gardent l'ancienne valeur un temps.
- Une version plus ancienne de l'appli range cet élément sans l'afficher ; la v1.61 le reprend à la mise à jour.
- Impression et PDF inchangés. Nouveau cache hors ligne.

## v1.62 — 28 décembre 2026
- Mise à jour toujours toute seule. En v1.61, un écran touché avant la fin du téléchargement (ou l'appli ouverte depuis plus de 30 s) donnait
  un bouton. Maintenant : tout de suite au retour dans l'appli ; sinon après 5 s sans toucher l'écran (1 min si la fiche est zoomée ou si ↶ peut
  encore servir, car le rechargement les perd). Jamais pendant une saisie, une note, une fenêtre ouverte, un envoi ou une synchro. Même page après.
- Bouton « Nouvelle version prête » : secours seulement (l'iPad ne répond pas depuis 1 min, ou rechargée sans changer de version : un seul
  essai, jamais de boucle) ; en gros, au milieu de l'écran.
- Impression et PDF inchangés. Nouveau cache hors ligne.

## v1.63 — 28 décembre 2026
- F180 : adresse et clé Drive chiffrées avant l'envoi au NAS (AES-GCM ; clé dérivée du mot de passe NAS de l'appareil par PBKDF2, 600 000
  tours, sel aléatoire). fiche-sync.php inchangé. La version en clair de la v1.61 est remplacée dès la première synchro ; plus rien en clair.
- Autre mot de passe NAS : « Clé Drive à retaper sur cet appareil » ; rien n'est écrit par-dessus. Un appareil qui change de mot de passe NAS
  renvoie ses réglages chiffrés avec le nouveau.
- v1.61 et v1.62 : voient un réglage effacé (« Drive non configuré »), n'écrivent rien par-dessus, retrouvent tout en v1.63. Une saisie faite
  avec elles part encore en clair, jusqu'à la synchro d'un appareil en v1.63.
- Copies quotidiennes du registre sur le NAS (14) : gardent l'ancienne version en clair un temps ; sans valeur une fois la clé changée.
- Script Google (hors dépôt) : ne garde plus que l'empreinte salée de la clé.
- Impression et PDF inchangés. Nouveau cache hors ligne.

## v1.64 — 28 décembre 2026
- F181 : « Clé Drive à retaper » alors que la synchro est au vert (v1.63). Cause reproduite : le secret servant au chiffrement était le mot de
  passe NAS tel que tapé, or le NAS peut en accepter de différents : espace en trop au début ou à la fin (retiré par le navigateur à l'envoi, gardé sur
  l'appareil), ou l'un de ses deux mots de passe valables. Même mot de passe, Chromium vers WebKit : pas de panne.
- Espace en trop ignoré ; bloc fait avec l'espace par une v1.63 : refait sans, dès que cet appareil est en v1.64. fiche-sync.php inchangé.
- Mots de passe vraiment différents : « Clé Drive à retaper sur cet appareil » ; mettre le même mot de passe NAS partout suffit, la clé revient
  seule. Pas d'échange automatique entre appareils : quelqu'un qui écrit dans le fichier du NAS pourrait déposer une fausse demande.
- Calcul raté une fois : relu à chaque ouverture de l'appli (la v1.63 ne réessayait jamais).
- Menu ☰ : ligne « Clé Drive : … » (état et raison d'un échec ; jamais l'adresse, la clé ni le mot de passe).
- Impression et PDF inchangés. Nouveau cache hors ligne.

## v1.65 — 29 décembre 2026
- F182 : question posée quand des fiches ont été supprimées sur un autre appareil : dit quelle mission (FDM, date, nombre d'étapes), quand elle a été
  supprimée, sur quel appareil on répond, et ce qui arrive si on la garde (retour partout ; doublon si elle a déjà été recréée). Boutons
  « Supprimer aussi ici » (rouge) et « La garder ». Plusieurs missions : une ligne chacune. Même moment, même effet qu'avant.
- Date : celle de l'appareil qui a supprimé, en heure de Paris ; absente si elle n'est pas sûre (horloges décalées).
- Impression et PDF inchangés. Nouveau cache hors ligne.

## v1.66 — 29 décembre 2026
- F184 : les trois avions du profil sont 50 % plus gros (40,3 → 60,4 unités de long), mêmes centres, mêmes angles, même dessin vectoriel. Écran
  seulement, comme F170 : PDF et impression inchangés. Cadre orange « à taper » de FL et Nm : haut abaissé de 2 unités, pour ne pas toucher l'avion.
- F183 : clé Drive illisible parce que le mot de passe NAS diffère : Import. mission et Réglages disent de se reconnecter avec le même mot de passe que
  les autres appareils, au lieu de retaper la clé (toujours possible, lien discret dans Réglages). Autre raison : ancien message. NAS inchangé.
