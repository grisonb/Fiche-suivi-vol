# Fiche de suivi de vol

Application web (PWA) pour iPad : importe des logs de nav PDF et remplit la fiche de suivi de vol,
puis produit un PDF A4 paysage à imprimer (2 fiches par feuille).

Tout se passe sur l'appareil. Fonctionne hors ligne une fois ajoutée à l'écran d'accueil
(Safari → Partager → « Sur l'écran d'accueil »).

## Seul envoi réseau : le Carnet de vol
L'application n'envoie **rien** sur le réseau, sauf dans un cas : le volet « Carnet de vol ».
- Sur appui du bouton « Envoyer au Carnet de vol », le vol (date, heures bloc, avion, départ, arrivée, copi,
  fonction, règles, approches, atterrissages, mission) est envoyé à **votre** NAS
  (`POST <adresse>/carnet.php?action=vol-depot&v=2`, format `carnet-vol-npf` version 2).
- La liste des missions est lue sur ce même NAS (`missions-liste`) au démarrage et à l'ouverture du volet,
  puis gardée pour le hors ligne.
- L'adresse du NAS et la clé se saisissent dans les réglages (menu ☰ → ⚙) et restent sur l'iPad (jamais dans le dépôt).
- Tous les appels portent « &v=2 » : le NAS (carnet.php v6) renvoie alors ses erreurs lisibles par l'appli.
Sans réglages, aucun appel n'est fait.

## Bibliothèques et polices incluses
- [pdf.js](https://github.com/mozilla/pdf.js) (Apache 2.0), [pdf-lib](https://github.com/Hopding/pdf-lib) (MIT)
  et [@pdf-lib/fontkit](https://github.com/Hopding/fontkit) (MIT), dans `vendor/`.
- Polices [Black Ops One](https://fonts.google.com/specimen/Black+Ops+One) et
  [Patrick Hand](https://fonts.google.com/specimen/Patrick+Hand) (licence SIL OFL 1.1, textes dans `polices/`).
