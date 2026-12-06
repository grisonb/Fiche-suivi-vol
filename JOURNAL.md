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
