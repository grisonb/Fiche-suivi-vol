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
