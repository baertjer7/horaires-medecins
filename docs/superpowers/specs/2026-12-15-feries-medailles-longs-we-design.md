# Fériés en médailles, carte « Mes fériés », longs week-ends libres — design

**Pourquoi :**
- Chacun doit voir que les fériés et les longs week-ends sont répartis équitablement entre médecins du staff, sans se sentir grugé.
- L'admin doit avoir des repères pour décider : qui fait Noël, quel congé de long week-end accepter, quand privilégier les médecins hors statistiques.

Approuvé par l'utilisateur le 2026-12-15. « Staff » = médecins comptés (`countsInStats`), c'est-à-dire ni extérieurs ni occasionnels.

## Livraison 1 — Médailles des fériés

### Classement
| Médaille | Fériés | Points par shift |
|---|---|---|
| 🥇 Or | réveillon du 24/12, 25/12, réveillon du 31/12, 01/01 | 3 |
| 🥈 Argent | lundi de Pâques, 01/05, Ascension, lundi de Pentecôte, 21/07, 15/08 | 2 |
| 🥉 Bronze | 01/11, 11/11 | 1 |

- Un férié ajouté à la main (`holidayOverrides.added`) vaut Bronze.
- Les points sont gagnés par **chaque shift** tenu un jour férié : jour, nuit et X.

### Part et période
- **Part :** égale pour tous les médecins du staff actifs dans le mois affiché (ou aujourd'hui côté médecin).
  - Part = Σ points des médecins du staff ÷ leur nombre, sur les **12 derniers mois glissants** (fenêtre `balancePeriod`, statsStart compris).
  - **Pas de prorata** de l'activité ni de la présence. Un nouveau arrive à 0 et rattrape : c'est voulu, les nouveaux peuvent en faire un peu plus.
- **Écart :**
  - points − part ;
  - « ✓ juste » si |écart| ≤ 2 points (moins d'un Or) ;
  - au-delà, « N points de trop » ou « il en manque N ».
- **Médecins hors statistiques :** jamais classés, et leurs points n'entrent pas dans la part.

### Rotation Or (sur plusieurs années)
- Pour chaque férié Or (identifié par sa date jour-mois), on calcule l'**année du dernier shift** tenu ce jour-là par chaque médecin.
- L'historique complet du planning est utilisé, y compris avant statsStart : seules quelques dates par an sont chargées.
- **Ordre de suggestion** pour un férié Or :
  1. jamais fait ;
  2. puis le plus ancien ;
  3. à égalité, le moins de points sur 12 mois.

### Carte « Mes fériés {année} » (chaque médecin du staff, pour lui seul, en haut de « Mes congés »)
- **Liste des fériés de l'année civile**, chacun avec :
  - sa médaille, son nom et sa date ;
  - son statut, avec jour, nuit ou X : « ✓ fait » (date passée, shift à moi), « prévu » (date future, shift à moi dans un mois visible), ou « — ».
- **En-tête :** compte de médailles 🥇 / 🥈 / 🥉 de l'année et points de l'année.
- **« Ma part dans l'équipe (12 derniers mois) » :**
  - mes points, la part et le mot (juste / de trop / il en manque) ;
  - une bande avec la position **anonyme** de chaque médecin du staff : points sans nom, la moyenne marquée, moi mis en évidence ;
  - un petit mot sympa quand je suis au-dessus de la part, par exemple « Merci pour ces N points en plus ».
- **« Dernier Noël travaillé : AAAA » et « Dernier Nouvel An travaillé : AAAA »**, ou « jamais » ; les réveillons sont inclus dans Noël et Nouvel An.
- **« Prochain férié prévu »**, s'il y en a un.
- **Ligne ⚖️ Pénibilité** sur 12 mois, normalisée :
  - la valeur et un mot (« ✓ dans la moyenne » / « un peu plus lourd » / « plus lourd » / « un peu plus léger » / « plus léger ») ;
  - les seuils sont `pen_orange` et `pen_rouge`.
- **Médecins hors statistiques :** pas de carte.
- **Accessibilité :** la couleur ne porte jamais seule le sens, et les émojis sont `aria-hidden` avec un texte équivalent.

### Admin
- **« Vers où on va » :** une ligne « 🎉 Fériés » en points, avec les mêmes mots. Elle compte dans le regroupement « dans la cible ».
- **« Fériés à venir » :** la médaille de chaque férié ; pour l'Or, l'ordre de suggestion suit la rotation ci-dessus.
- **Statistiques, nouvel onglet « Médailles » :**
  - une matrice médecins × fériés de l'année civile choisie, avec 🥇 / 🥈 / 🥉 et J / N / X dans la case ;
  - par médecin : points de l'année, points sur 12 mois, part et écart, dernier Noël et dernier Nouvel An ;
  - une section à part **« Hors statistiques »** (occasionnels et extérieurs) avec les mêmes cases et points, sans part ;
  - en bas, la ligne « Fériés pris par les médecins hors statistiques : n shifts sur N (x %) ».

### FAQ (FR et NL)
- **Pour tous :**
  - « Comment l'app équilibre-t-elle les shifts entre nous ? » : texte simple avec exemple, et un paragraphe sur les médailles et la carte « Mes fériés » ;
  - « Qu'est-ce que la pénibilité ? » : version courte.
  - Ces deux entrées remplacent `equite-penibilite`.
- **Admin :**
  - « Comment équilibrer un mois, pas à pas ? » ;
  - « Fériés en médailles et rotation de Noël » ;
  - correction de « D'où viennent les cibles ? » : la pénibilité divisée par la moyenne des médecins comptés, plus une « répartition parfaitement égale ».

## Livraison 2 — Longs week-ends libres

- **Long week-end** (règle existante) : un week-end collé à un férié qui tombe un vendredi ou un lundi. Le bloc comprend :
  - férié lundi : de la nuit du vendredi au lundi, jour et nuit compris ;
  - férié vendredi : du vendredi au dimanche, toutes les nuits comprises.
- **Long week-end libre :** le médecin n'a **aucun shift** dans le bloc, quelle qu'en soit la raison.
- **Comparaison :** nombre de longs week-ends libres de chaque médecin du staff sur 12 mois glissants, comparé à la moyenne du staff.
  - « ✓ juste » si |écart| < 1 ;
  - sinon « N libres de trop → à faire travailler » ou « il lui en manque N → à laisser libre ».
- **Où l'admin le voit :**
  - à l'approbation d'un congé et sur un desiderata qui touche un long week-end : « 🏖 Long week-end — X en a déjà eu N libres sur 12 mois (moyenne M) » ;
  - dans la bulle de remplissage, sur une case de long week-end :
    - le groupe **hors statistiques passe en tête** (l'exception 24 h reste la toute première) ;
    - une étiquette « 🏖 N libres » s'affiche pour chaque médecin du staff ;
  - dans « Vers où on va » : une ligne « 🏖 Longs week-ends » ;
  - dans l'onglet « Médailles » : une colonne « Longs week-ends libres », et pour les hors statistiques, le nombre de shifts de long week-end pris.
- **Côté médecin :** dans la carte « Mes fériés », la ligne « 🏖 Longs week-ends libres : N · moyenne de l'équipe M ».
- **Inchangé :**
  - le coefficient 1,75 reste ;
  - rien n'est bloquant.
- **FAQ FR/NL :** mise à jour.

## Non-objectifs
- Pas de préférence Noël / Nouvel An dans les desiderata (à voir plus tard).
- Pas de changement de base de données attendu ; tout se calcule à partir des shifts.
