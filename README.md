# Fiche Suivi Vol

Application web (PWA) « Fiche Suivi Vol » pour iPad (et téléphone, PC) : importe des logs de nav PDF et remplit la fiche de suivi de vol,
puis produit un PDF A4 paysage à imprimer (2 fiches par feuille).

Tout se passe sur l'appareil. Fonctionne hors ligne une fois ajoutée à l'écran d'accueil
(Safari → Partager → « Sur l'écran d'accueil »).

## Documents importés (v1.10)
« Import. PDF » accepte, ensemble et dans n'importe quel ordre : logs de nav, fiches de mission (FDM), confirmations
FLYOPS et ordres de carburant FUEL (reconnus par leur texte). Boutons LOG, FDM, FLYOPS et FUEL : le PDF d'origine
dans l'appli (pincement pour zoomer, « Partager » pour l'envoyer ailleurs). La FDM remplit le numéro de FDM,
le numéro d'étape, l'indicatif et le copilote du Carnet ; FLYOPS et FUEL ne remplissent rien. Ces PDF restent sur
l'appareil et ne partent que vers **votre** NAS par la synchro.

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
- L'adresse du NAS et la clé se saisissent dans les réglages (menu ☰ → ⚙) et restent sur l'appareil (jamais dans le dépôt).
- Bouton « Tester » des réglages : un seul appel au NAS pour vérifier l'adresse et la clé. Envoi, liste des missions et
  synchro ne partent qu'après un test réussi sur l'appareil (à refaire si l'adresse ou la clé change). Si le NAS refuse
  la clé, l'appareil arrête tout appel automatique (voyant rouge) jusqu'au prochain « Tester » réussi.
- Tous les appels portent « &v=2 » et la clé : le NAS renvoie alors ses erreurs lisibles par l'appli.
Sans réglages, aucun appel n'est fait.

## Bibliothèques et polices incluses
- [pdf.js](https://github.com/mozilla/pdf.js) (Apache 2.0), [pdf-lib](https://github.com/Hopding/pdf-lib) (MIT)
  et [@pdf-lib/fontkit](https://github.com/Hopding/fontkit) (MIT), dans `vendor/`.
- Polices [Black Ops One](https://fonts.google.com/specimen/Black+Ops+One) et
  [Patrick Hand](https://fonts.google.com/specimen/Patrick+Hand) (licence SIL OFL 1.1, textes dans `polices/`).
