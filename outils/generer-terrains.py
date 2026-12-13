#!/usr/bin/env python3
# v1.18 (F82) : table des terrains embarquée (coordonnées seulement), tirée de la MÊME table que le Carnet de vol
# (ressources/terrains.json du Carnet, données OurAirports, domaine public) : mêmes coordonnées, mêmes calculs de nuit.
# Usage : python3 outils/generer-terrains.py <chemin de terrains.json du Carnet> > ressources/terrains.txt
# Format : une ligne par terrain « CODE latitude longitude » en millièmes de degré (entiers), triée.
import json, re, sys
d = json.load(open(sys.argv[1], encoding='utf-8'))
t = d['t'] if 't' in d else d
for code in sorted(t):
    if not re.fullmatch(r'[A-Z0-9]{4}', code):
        continue
    v = t[code]
    if v[0] is None or v[1] is None:
        continue
    sys.stdout.write(f"{code} {round(v[0] * 1000)} {round(v[1] * 1000)}\n")
