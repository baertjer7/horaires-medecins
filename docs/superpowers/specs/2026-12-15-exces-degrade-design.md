# Excès en dégradé (trop / pas assez) — design court

**Pourquoi :** voir d'un coup d'œil, dans le planning, quels shifts on pourrait échanger entre médecins trop chargés et pas assez chargés, pour l'indicateur choisi (Week-ends, Nuits, Pénibilité).

**Approuvé par l'utilisateur (2026-12-15) :**
- Mêmes couleurs dans les trois onglets « Excès ».
  - Trop : dégradé bordeaux/mauve, du plus foncé (beaucoup trop) au plus clair (un peu trop).
  - Pas assez : dégradé bleu, du plus foncé (il en manque beaucoup) au plus clair (il en manque un peu).
  - Juste : pas de couleur.
- Niveaux pour Nuits et Week-ends, sur `shiftGap` (écart en shifts, le même que « Vers où on va ») :
  - |écart| ≤ 1 : juste ;
  - 2 : niveau 1 (pâle) ;
  - 3–4 : niveau 2 (moyen) ;
  - ≥ 5 : niveau 3 (foncé).
- Niveaux pour la pénibilité, sur l'écart after − target, avec les seuils existants :
  - ≥ pen_orange : niveau 1 ;
  - ≥ pen_rouge : niveau 2 ;
  - ≥ 2 × pen_rouge : niveau 3 ;
  - symétrique en négatif pour « pas assez ».
- Cases colorées, c'est-à-dire les cases échangeables :
  - Trop : les shifts du mois concernés par l'indicateur, tenus par un médecin en trop (week-end / nuit / coefficient > cible).
  - Pas assez : les shifts du mois **non** concernés, tenus par un médecin à qui il en manque (semaine / jour / coefficient ≤ cible).
- Liste « Vers où on va » :
  - quand un onglet Excès est choisi, les 3 médecins les plus en trop pour cet indicateur passent en tête, du plus en trop au moins en trop, puis le reste dans l'ordre actuel ;
  - avec « Aucun », l'ordre est inchangé.
- Un petit rond de la couleur du médecin (pour l'onglet choisi) à côté du nom dans « Vers où on va ».
- Occasionnels et extérieurs : jamais colorés.

**Non-objectifs :** pas de changement des cibles, du calcul de pénibilité, ni du texte de « Vers où on va ».

**Contraintes :**
- Le contraste du texte des cases colorées doit rester lisible (le test de thème existant vérifie les paires fond / encre).
- La légende de l'interrupteur Excès doit être mise à jour en FR et NL (trop = mauve foncé, pas assez = bleu).
- L'entrée FAQ « Excès » doit être mise à jour en FR et NL.
- L'impression ne change pas.
