#!/usr/bin/env python3
# v1.18 (F82) : table des terrains embarquée, tirée de la MÊME table que le Carnet de vol
# (ressources/terrains.json du Carnet, données OurAirports, domaine public) : mêmes coordonnées, mêmes calculs de nuit.
# v1.28 (F103) : + fuseau horaire de chaque terrain (même table que le Carnet) pour les heures bloc tapées en LOC.
# Usage : python3 outils/generer-terrains.py <chemin de terrains.json du Carnet> > ressources/terrains.txt
# Format : 1re ligne « #Z fuseau0 fuseau1 … » ; puis une ligne par terrain « CODE latitude longitude n°fuseau »
# (millièmes de degré, entiers), triée. Les anciennes versions lisent toujours les trois premières colonnes.
import json, re, sys
d = json.load(open(sys.argv[1], encoding='utf-8'))
t = d['t'] if 't' in d else d
z = d.get('z')
if z:
    sys.stdout.write('#Z ' + ' '.join(z) + '\n')
for code in sorted(t):
    if not re.fullmatch(r'[A-Z0-9]{4}', code):
        continue
    v = t[code]
    if v[0] is None or v[1] is None:
        continue
    tz = v[4] if len(v) > 4 and v[4] is not None else ''
    sys.stdout.write(f"{code} {round(v[0] * 1000)} {round(v[1] * 1000)} {tz}".rstrip() + "\n")
