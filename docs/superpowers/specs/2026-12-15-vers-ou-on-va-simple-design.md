# « Vers où on va » en shifts — design court

## Intention
Le médecin qui remplit l'horaire doit comprendre en un coup d'œil, comme un enfant de 12 ans, quoi faire pour chaque médecin : donner plus ou moins de nuits, de week-ends, de shifts lourds. On parle en **nombre de shifts**, pas en pourcentages (ceux-ci restent, en petit, avec la cible).

## Approches considérées
1. **Shifts + mots (retenue)** : nuits et week-ends traduits en shifts en trop / en moins ; pénibilité en mots seulement (« un peu trop », « beaucoup trop », « pas assez », « juste »). Le plus simple, choisi par l'utilisateur.
2. Pénibilité traduite en shifts (« ≈ 1 shift lourd de trop ») : plus homogène mais approximatif et plus dur à expliquer.
3. Pénibilité retirée du tableau : plus court, mais on perd l'information au moment de remplir.

## Règles
- Période : cumul depuis max(1er janvier, début des statistiques) jusqu'à la fin du mois affiché, **mois en cours compris** (inchangé).
- Nuits : écart = nuits faites − arrondi(cible % × nombre de shifts faits). Week-ends : idem avec les shifts de week-end (même définition que les statistiques actuelles).
- |écart| ≤ 1 → « ✓ juste ». Sinon « N de trop → lui en donner moins » ou « il en manque N → lui en donner plus » (« 1 de plus » au singulier).
- Pénibilité : mots seulement, d'après l'écart à la cible et les seuils existants (`pen_orange`, `pen_rouge`) : en dessous du seuil orange « ✓ juste » ; au-dessus : « un peu trop de shifts lourds » (orange) / « beaucoup trop » (≥ rouge) → « lui en donner des plus légers » ; en dessous : « pas assez de shifts lourds » → « il peut en prendre des plus lourds ».
- À droite de chaque ligne, en petit : « 21 % · cible 42 % » (pénibilité : « 1,40 · cible 1,29 »). Sous la ligne sur écran étroit.
- Une ligne par médecin « Ce mois-ci : … » : vert si le mois rapproche l'ensemble de la cible, rouge s'il l'en éloigne, rien si inchangé (dérivée des statuts existants closer / further).
- Médecins « tout juste » regroupés : « ✓ n médecins sont dans la cible ».
- Médecins occasionnels et extérieurs : absents (inchangé).
- FR / NL, glossaire ; FAQ mise à jour (entrée « Vers où on va »).

## Non-objectifs
Pas de changement des cibles, du calcul de pénibilité, de l'interrupteur « Excès » ni des statistiques.
