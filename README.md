# Fiche Suivi Vol

Application web (PWA) « Fiche Suivi Vol » pour iPad (et téléphone, PC) : importe des logs de nav PDF et remplit la fiche de suivi de vol,
puis produit un PDF A4 paysage à imprimer (2 fiches par feuille).

Tout se passe sur l'appareil. Fonctionne hors ligne une fois ajoutée à l'écran d'accueil
(Safari → Partager → « Sur l'écran d'accueil »).

## Documents importés (v1.13)
Menu ☰ → « Import. PDF » accepte, ensemble et dans n'importe quel ordre : logs de nav, fiches de mission (FDM),
confirmations FLYOPS, ordres de carburant FUEL (et « Order »), General Declarations (GENDEC), crew manifests (CREW)
et tout autre PDF (DIVERS) ; un fichier qui n'est pas un PDF est refusé. Boutons LOG, FDM, CREW, FLYOPS, FUEL,
GENDEC et DIVERS : le PDF dans l'appli (pincement pour zoomer, « Partager » pour l'envoyer ailleurs), grisés s'il n'y
a rien pour l'étape. GENDEC et CREW : une page par étape (même date, même départ, même arrivée), partagée seule.
DIVERS : visibles sur toutes les étapes, supprimables pour une étape ou pour toutes. La FDM remplit le numéro de FDM,
le numéro d'étape, l'indicatif et le copilote du Carnet ; les autres documents ne remplissent rien. Ces PDF restent
sur l'appareil et ne partent que vers **votre** NAS par la synchro.

## Envois réseau : le Carnet de vol et la synchro des fiches
L'application n'envoie **rien** sur le réseau, sauf vers **votre** NAS, dans deux cas : le volet « Carnet de vol »
et la synchro des fiches entre vos appareils.
- Sur appui du bouton « Envoyer au Carnet de vol », le vol (date, heures bloc, avion, départ, arrivée, copi,
  fonction, règles, approches, atterrissages, mission) est envoyé à **votre** NAS
  (`POST <adresse>/carnet.php?action=vol-depot&v=2`, format `carnet-vol-npf` version 2).
- La liste des missions est lue sur ce même NAS (`missions-liste`) au démarrage et à l'ouverture du volet,
  puis gardée pour le hors ligne.
- Synchro des fiches (iPad, téléphone, PC) : les fiches (saisies, notes, valeurs du Carnet, marque « envoyé ») et
  les PDF des logs sont envoyés au même NAS (`<adresse>/fiche-sync.php`, à côté de `carnet.php`) et rapatriés sur
  les autres appareils. La modification la plus récente l'emporte, fiche par fiche ; suppressions et « Nouvelle
  journée » suivies. Hors ligne ou NAS éteint, tout reste sur l'appareil et part plus tard. Voyant à côté de la
  version : vert (à jour), orange (en attente), rouge (NAS injoignable ou refus).
- L'adresse du NAS et la clé se saisissent dans les réglages (menu ☰ → Réglages) et restent sur l'appareil (jamais dans le dépôt).
- Bouton « Tester » des réglages : un seul appel au NAS pour vérifier l'adresse et la clé. Envoi, liste des missions et
  synchro ne partent qu'après un test réussi sur l'appareil (à refaire si l'adresse ou la clé change). Si le NAS refuse
  la clé, l'appareil arrête tout appel automatique (voyant rouge) jusqu'au prochain « Tester » réussi.
- Tous les appels portent « &v=2 » et la clé : le NAS renvoie alors ses erreurs lisibles par l'appli.
Sans réglages, aucun appel n'est fait.

## Bibliothèques et polices incluses
- [pdf.js](https://github.com/mozilla/pdf.js) (Apache 2.0), [pdf-lib](https://github.com/Hopding/pdf-lib) (MIT)
  et [@pdf-lib/fontkit](https://github.com/Hopding/fontkit) (MIT), dans `vendor/`.
- Polices [Black Ops One](https://fonts.google.com/specimen/Black+Ops+One) et
  [Patrick Hand](https://fonts.google.com/specimen/Patrick+Hand) (licence SIL OFL 1.1, textes dans `polices/`) ; chiffres du POB : contours de TeX Gyre Heros Bold (GUST Font License).
