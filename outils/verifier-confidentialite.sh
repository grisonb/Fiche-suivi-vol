#!/usr/bin/env bash
# Vérification de confidentialité avant chaque push (v1.37, F135).
# - AUTORISÉE : l'adresse du NAS écrite dans l'appli (https://grisonb.synology.me/...).
# - BLOQUÉS : clés / mots de passe (valeurs qui ne sont pas clairement fictives), nom du NAS, chemins et noms
#   personnels, e-mail, codes OACI réels dans les tests et la documentation, dossiers privés suivis par git.
# Regarde les fichiers suivis ET ceux prêts à partir (index), plus les fichiers donnés en argument.
# Ne lit jamais donnees-privees/ (ignoré par git). Code de sortie 1 si quelque chose est bloqué.
set -u
cd "$(dirname "$0")/.." || exit 2
ko=0
signaler() { echo "BLOQUÉ  $1"; ko=1; }

mapfile -t fichiers < <( { git ls-files; git diff --cached --name-only --diff-filter=AM; printf '%s\n' "$@"; } \
  | sort -u | grep -v -E '^(donnees-privees/|tests/sorties/|ressources/|modele/|polices/|icones/|vendor/)' \
  | grep -v -E '\.(png|jpg|jpeg|pdf|ttf|otf|woff2?|ico|webp)$' | while read -r f; do [ -f "$f" ] && echo "$f"; done )

# Dossiers privés jamais suivis
suivis=$(git ls-files donnees-privees tests/sorties)
[ -n "$suivis" ] && signaler "fichiers privés suivis par git : $suivis"

for f in "${fichiers[@]}"; do
  [ "$f" = "outils/verifier-confidentialite.sh" ] && continue
  # Noms et chemins personnels, nom du NAS, e-mail
  grep -n -I -E 'GSN1|/home/gsn|GRISON|scratchpad|grisonb@|@gmail\.' "$f" | while IFS= read -r l; do echo "BLOQUÉ  $f:$l"; done | grep . && ko=1
  # « synology » seulement dans l'adresse autorisée
  grep -n -I -i 'synology' "$f" | grep -v -i 'grisonb\.synology\.me' | while IFS= read -r l; do echo "BLOQUÉ  $f:$l (synology hors de l'adresse autorisée)"; done | grep . && ko=1
  # Clés / mots de passe : valeur littérale qui n'est pas clairement fictive.
  #  - noms forts (mot de passe, secret, token, en-tête X-Carnet-Cle, cleNas…) : toute valeur de 6 caractères ou plus ;
  #  - « cle » / « key » (aussi utilisés pour les noms de champs) : valeur qui ressemble à une clé (lettres ET chiffres, 8+).
  perl -ne '
    my $l = $_; my $fic = qr/fictiv|fictif|test|exemple|faux|fausse|placeholder|cle-de-/i;
    while ($l =~ /(password|passwd|mot[-_ ]?de[-_ ]?passe|motDePasse|secret|token|x-carnet-cle|cle[-_]?nas|api[-_]?key)["\x27]?\s*[:=]\s*(["\x27])([^"\x27\$]{6,})\2/gi) {
      print "BLOQUÉ  $ARGV:$.: " . substr($3, 0, 2) . "… (mot de passe ou clé ?, valeur masquée)\n" unless $3 =~ $fic; }
    while ($l =~ /(?<![a-z-])(cle|clé|key)["\x27]?\s*[:=]\s*(["\x27])([^"\x27\s\$]{8,})\2/gi) {
      my $v = $3; print "BLOQUÉ  $ARGV:$.: " . substr($v, 0, 2) . "… (clé ?, valeur masquée)\n" if $v =~ /[0-9]/ && $v =~ /[A-Za-z]/ && $v !~ $fic; }
  ' "$f" | grep . && ko=1
  # Codes OACI réels dans les tests et la documentation (les tests utilisent PPPP, QQQQ…)
  case "$f" in tests/*|*.md) grep -n -I -E '\bLF[A-Z]{2}\b' "$f" | while IFS= read -r l; do echo "BLOQUÉ  $f:$l (code OACI réel ?)"; done | grep . && ko=1 ;; esac
done
if [ "$ko" = 0 ]; then echo "Confidentialité : rien de bloqué (${#fichiers[@]} fichiers ; adresse du NAS autorisée)."; fi
exit "$ko"
