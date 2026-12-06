# Fiche de suivi de vol

Application web (PWA) pour iPad : importe des logs de nav PDF et remplit la fiche de suivi de vol,
puis produit un PDF A4 paysage à imprimer (2 fiches par feuille).

Tout se passe sur l'appareil : aucune donnée n'est envoyée sur le réseau. Fonctionne hors ligne une fois
ajoutée à l'écran d'accueil (Safari → Partager → « Sur l'écran d'accueil »).

Bibliothèques incluses : [pdf.js](https://github.com/mozilla/pdf.js) (Apache 2.0) et
[pdf-lib](https://github.com/Hopding/pdf-lib) (MIT), dans `vendor/`.
