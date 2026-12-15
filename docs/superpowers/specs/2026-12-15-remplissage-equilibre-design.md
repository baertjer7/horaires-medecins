# Remplissage du planning et équilibre — design (v1.2)

## Intention

Le chef remplit le planning d'un mois sur téléphone ou sur Mac (Planning › Modifier). Aujourd'hui :
- le menu de choix du médecin est en bas de page, loin de la case touchée ;
- l'équilibre est exprimé en codes peu parlants (« −8 pts nuits », « +0,12 pénibilité ») ;
- sur téléphone, plusieurs écrans obligent à glisser à gauche et à droite.

Il faut qu'un humain puisse remplir le mois vite et voir sans décoder si ses choix rétablissent l'équilibre de chacun. La logique de l'utilisateur est la suivante : il encode d'abord tout le mois, puis regarde « vers où on va » pour chaque médecin. Il corrige ensuite par des échanges de cases.

## Objectifs

1. **Pleine largeur sur téléphone.** Aucun écran de l'app ne demande de glisser horizontalement, de 320 à 430 px de large.
2. **Menu collé à la case.** Toucher une case en mode Modifier ouvre une bulle de choix collée à cette case, placée à droite ou à gauche selon la place, toujours entièrement visible.
3. **Cibles théoriques.** L'app calcule pour chaque indicateur la valeur qu'aurait un médecin parfaitement équilibré, puis compare chacun à cette cible plutôt qu'à la moyenne du groupe.
4. **Tableau « Vers où on va ».** Sous la grille en mode Modifier, il montre pour chaque médecin le cumul de l'année avant ce mois et avec ce mois, comparé à la cible, avec une flèche « se rapproche » ou « s'éloigne ». Il se met à jour à chaque case remplie.
5. **Interrupteur « Excès ».** Quand le mois est complet, un interrupteur à trois positions (Week-ends, Nuits, Pénibilité) colore en dégradé les cases des médecins au-dessus de la cible. Elles sont rouges pour les week-ends, mauves pour les nuits et violettes pour la pénibilité, pour repérer les cases à échanger.
6. **Suggestions expliquées en mots.** Les 3 suggestions du menu disent pourquoi, en mots, par exemple « 4 % de week-ends sous la cible ».

## Non-objectifs

- Pas de remplissage automatique du mois.
- Pas de fonction d'échange dans le mode Modifier. On échange en réattribuant les cases, comme aujourd'hui.
- Pas de part de travail (temps partiel) par médecin. Les indicateurs sont des parts des heures de chacun, donc indépendants du volume.
- Les cibles ne sont pas un réglage saisi à la main.

## Anti-objectifs (ce qui serait un échec même si ça marche)

- Des chiffres sans explication (« +0,12 ») encore visibles comme information principale.
- Une bulle de choix qui sort de l'écran ou masque la case touchée.
- Trois couleurs d'excès affichées en même temps et confondues entre elles ou avec les couleurs des médecins.
- Un tableau qui oblige à glisser horizontalement sur téléphone.

## Décisions de l'utilisateur

- **Remplissage :** on encode tout le mois, puis on regarde l'équilibre. Le tableau « Vers où on va » se met aussi à jour pendant le remplissage (proposition acceptée).
- **Comparaison :** on compare le cumul de l'année, avant le mois et avec le mois. La pénibilité porte sur la moyenne annuelle.
- **Cible des nuits :** **42 %**, c'est-à-dire la part réelle de nuit du planning, pas 50 %.
- **Cibles théoriques :** les week-ends et la pénibilité sont calculés à partir de la structure du planning et des coefficients.
- **Excès :** un dégradé selon l'importance du dépassement. Rouge pour les week-ends, mauve pour les nuits, violet pour la pénibilité. Une seule dimension à la fois, par un interrupteur (proposition acceptée). Il n'est disponible que quand le mois est complet.
- **Suggestions :** elles restent au nombre de 3 en tête du menu (décision v1.1), avec leur raison en mots.

## Définitions

- **Période de l'année :** du `max(1er janvier, stats_start)` à la fin du mois en cours de remplissage. Elle est nulle si le mois est antérieur à `stats_start`, auquel cas les tableaux affichent « — ».
- **Avant :** cumul de la période jusqu'à la fin du mois précédent. Il est vide en début de période et s'affiche alors « — ».
- **Avec ce mois :** cumul de la période jusqu'à la fin du mois en cours, avec les cases déjà remplies. Les cases vides ne comptent pas.
- **Cible structurelle :** la part de l'indicateur dans **toutes** les heures du planning de la période, c'est-à-dire tous les shifts de tous les jours, remplis ou non, avec les heures et les coefficients des Réglages.
  - **Nuits :** heures de nuit sur heures totales. Aujourd'hui 24/57 h, soit 42,1 %.
  - **Week-ends :** heures de week-end sur heures totales, selon `isWeekendPost`. Aujourd'hui environ 34,6 %.
  - **Pénibilité :** somme de (heures × coefficient) sur heures totales, selon `coefficientFor`. Aujourd'hui environ 1,29.

  Elle se recalcule seule si les heures, les coefficients ou les fériés changent. Les fériés sont inclus dans la pénibilité ; ce n'est pas une cible affichée à part.
- **Écart :** valeur avec ce mois moins cible.
- **Seuils :** ceux des Réglages, `pct_orange` (3 points) pour les nuits et les week-ends, `pen_orange` (0,05) pour la pénibilité. Un écart sous le seuil est « dans la cible ».

## Design

### 1. Pleine largeur sur téléphone

- **Tableaux.** Les tableaux de Statistiques (équité, congés) et la fiche d'un médecin deviennent, sous 640 px, des cartes empilées : une carte par médecin, une ligne par indicateur. Au-delà de 640 px, le tableau actuel reste.
- **Sous-onglets d'Échanges.** Ils tiennent dans la largeur : texte réduit si besoin, ou deux lignes.
- **Rangée des mois du Planning.** Elle défile horizontalement aujourd'hui. Elle est remplacée sous 640 px par un sélecteur « ‹ Décembre 2026 › » (choix du constructeur, validé par l'objectif « rien à glisser »).
- **Vérification.** Une vérification automatique dans un vrai navigateur (Playwright, 320 et 390 px, FR et NL) parcourt chaque écran et échoue si `scrollWidth > clientWidth` sur la page.

### 2. Bulle de choix collée à la case

- **Ouverture.** Toucher une case ouvre une bulle ancrée à la case : à droite de la case s'il y a la place, sinon à gauche.
  - Verticalement, elle est alignée sur la case, puis décalée pour rester entièrement dans l'écran visible.
  - Sa hauteur maximale tient dans l'écran ; la liste défile à l'intérieur.
  - Une petite flèche pointe vers la case. La case touchée reste visible et marquée.
- **Contenu, dans cet ordre :**
  1. le titre (« samedi 9 janvier — Shift 2 jour ») ;
  2. « Laisser vide » ;
  3. les 3 suggestions avec leur raison ;
  4. les autres médecins actifs par ordre alphabétique ;
  5. les médecins extérieurs.

  Le titulaire actuel est marqué. Les étiquettes existantes restent : congé, desiderata, déjà ce jour-là, même férié l'an dernier, hors période.
- **Choix.** C'est une liste à toucher (boutons), pas un `<select>` natif, qui sur iPhone ouvre une roue en bas de l'écran. Un toucher attribue le shift et ferme la bulle.
- **Fermeture.** Toucher à côté, appuyer sur Échap, ou faire défiler la page ferme la bulle.
- **Clavier sur Mac.** Flèches haut/bas dans la liste, Entrée pour choisir, Échap pour fermer.
- **Panneau du bas.** L'ancien panneau (`CandidatePanel` sous la grille) disparaît. La projection et le nombre de fériés qu'il affichait passent dans la raison des suggestions et dans le tableau « Vers où on va ».

### 3. Raison des suggestions en mots

- **Classement.** Il garde la logique actuelle de `rankCandidates` (indicateur pertinent selon le shift : férié, puis week-end, puis nuit, puis pénibilité), mais l'écart est mesuré par rapport à la **cible**, plus par rapport au groupe.
- **Raison affichée** sous le nom, en petit :
  - « 4 % de week-ends sous la cible » ;
  - « 6 % de nuits sous la cible » ;
  - « pénibilité sous la cible (1,22 pour 1,29) » ;
  - pour un férié : « 0 férié cette année » ou « n'a pas fait Noël l'an dernier ».
  - Si l'écart n'est pas connu (pas d'historique) : « pas encore d'historique ».
- **Signes.** Pas de « pts » ni de signe ±. On écrit « sous la cible » ou « au-dessus de la cible ».

### 4. Tableau « Vers où on va »

Il se place sous la grille en mode Modifier. Il est visible dès le mode Modifier et se met à jour à chaque attribution.

```
Vers où on va · cible : nuits 42 % · week-ends 35 % · pénibilité 1,29

Martin                       avant  →  avec ce mois
  Week-ends                   38 %  →  41 %     ↘ s'éloigne
  Nuits                       40 %  →  42 %     ✓ dans la cible
  Pénibilité                  1,31  →  1,36     ↘ s'éloigne
Dupont
  Week-ends                   29 %  →  33 %     ↗ se rapproche
  ...
```

- **Lignes.** Une carte par médecin interne actif dans le mois. Les médecins extérieurs ne sont pas listés.
- **Statut de chaque indicateur :**
  - « ✓ dans la cible » si l'écart avec ce mois est sous le seuil ;
  - sinon « ↗ se rapproche », en vert, si |écart avec ce mois| < |écart avant| ;
  - sinon « ↘ s'éloigne », en rouge ;
  - « — » si l'une des deux valeurs est inconnue.
- **Ordre.** Les médecins qui ont le plus d'indicateurs hors cible, avec le plus grand écart, viennent en premier. Ceux entièrement dans la cible sont repliés sous « n médecins dans la cible ».
- **Affichage.** En cartes, même sur Mac, pour la lisibilité. Sur Mac, deux colonnes de cartes si la place le permet.

### 5. Interrupteur « Excès » et dégradé

- **Apparition.** Il apparaît au-dessus de la grille en mode Modifier **quand toutes les cases du mois sont remplies**. Avant, un texte discret indique « Disponible quand le mois est complet ».
- **Positions.** Aucun (par défaut), Week-ends, Nuits, Pénibilité.
- **Cases colorées selon la position choisie :**
  - **Week-ends :** les shifts de week-end du mois tenus par un médecin dont l'écart week-end est au-dessus du seuil.
  - **Nuits :** les nuits du mois tenues par un médecin au-dessus du seuil nuits.
  - **Pénibilité :** les shifts du mois dont le coefficient est supérieur à la cible de pénibilité, tenus par un médecin au-dessus du seuil pénibilité.
- **Dégradé.** Une seule teinte par position : rouge pour les week-ends, mauve pour les nuits, violet pour la pénibilité. L'intensité est proportionnelle à l'écart du médecin, avec trois paliers :
  - au-dessus du seuil orange ;
  - au-dessus du seuil rouge ;
  - au-delà de deux fois le seuil rouge.

  Les autres cases sont estompées : couleur du médecin atténuée, nom lisible. Le texte reste lisible sur chaque palier.
- **Légende.** Une légende courte sous l'interrupteur : « Rouge foncé = beaucoup de week-ends en trop ».
- **Mise à jour.** Toucher une case colorée ouvre la bulle de choix normalement. Après une réattribution, les couleurs et le tableau se recalculent.

### 6. Langues

Tous les nouveaux textes sont en FR et en NL, via les dictionnaires. Glossaire : Nachten, Weekends, Zwaarte, Doel (cible), « komt dichter », « gaat verder weg », « binnen het doel », Teveel (Excès).

## Contraintes

- Les contraintes du plan initial et de la v1.1 restent valables : pas de lien avec l'app MUG, design sobre type Apple dans le code, bilingue, pas de donnée personnelle dans le dépôt public.
- **Aucune modification de la base de données.** Tout se calcule côté client à partir des shifts et des Réglages.
- **Le module de calcul.** Les cibles, les cumuls et les statuts sont des fonctions pures dans `src/domain`, testées unitairement, réutilisées par les statistiques, les suggestions et le tableau.
- **Statistiques admin.** La page Statistiques peut afficher la cible à la place de la moyenne du groupe, ou en plus. Choix du constructeur ; rester cohérent avec le tableau.

## Approches considérées

1. **Conseils avant le remplissage** (« Dupont devrait faire 2 week-ends ce mois-ci »), proposée d'abord. Écartée par l'utilisateur, qui préfère encoder puis vérifier.
2. **Encoder, puis tableau de comparaison et dégradé d'excès.** Retenue, proposée par l'utilisateur et enrichie :
   - cumul plutôt que mois isolé ;
   - cible plutôt que moyenne du groupe ;
   - mise à jour en direct ;
   - une dimension d'excès à la fois.
3. **Dégradé des trois dimensions affiché en même temps dans la grille.** Écartée : rouge, mauve et violet se confondent entre eux et avec les 20 couleurs des médecins.

Pour la bulle :
- **Popover maison ancré à la case** (retenu).
- `<select>` natif : sur iPhone, il ouvre une roue en bas de l'écran, ce qui recrée le problème de distance.
- Feuille plein écran : elle masque la case.

## Précisions (relecture du constructeur)

- **Sauvegarde.** Chaque choix est enregistré immédiatement (comportement actuel de `FillMode.choose`, mise à jour optimiste). Le tableau et l'interrupteur se calculent à partir des shifts en mémoire. *(déjà en place)*
- **Période des suggestions et de la cible.** La période va de `max(1er janvier, stats_start)` à la fin du mois en cours de remplissage. *(choix du constructeur)*
  - La raison d'une suggestion utilise le cumul « avec ce mois » dans l'état actuel, cases déjà remplies comprises.
  - La cible est calculée sur cette même période. Elle varie donc légèrement d'un mois à l'autre, et l'en-tête du tableau affiche celle du mois.
- **Fériés.** *(choix du constructeur)*
  - La cible structurelle de part fériée (heures fériées sur heures totales de la période) sert au classement des suggestions d'un shift férié.
  - La raison affichée reste en nombres : « 0 férié cette année (moyenne 1,4) », « n'a pas fait Noël l'an dernier ».
  - Pas de ligne fériés dans le tableau.
- **Portée de la cible.** *(choix du constructeur)*
  - Elle s'ajoute au mode Modifier : suggestions, tableau, Excès.
  - La page Statistiques garde la comparaison au groupe. Elle change seulement de mise en page sur téléphone (cartes).
  - Les alertes ne changent pas.
- **Ordre du tableau.** Les écarts sont normalisés par leur seuil (écart ÷ seuil orange), puis triés. Un écart égal au seuil est « au-dessus ». *(choix du constructeur)*
- **Vérification de largeur.** *(choix du constructeur)*
  - C'est un script Playwright `npm run test:largeur`. Les appels réseau vers Supabase sont interceptés et renvoient des données fictives : session admin, médecins, un mois rempli, des échanges, des congés.
  - Il parcourt chaque écran à 320 et 390 px, en FR et en NL.
  - Il est ajouté à la CI comme job séparé, avec le Chromium de Playwright installé par la CI.
- **Mois complet.** Les 5 shifts (J1, J2, X, N1, N2) sont occupés tous les jours de l'année, week-ends et fériés compris (réponse de l'utilisateur). Le mois est complet quand chaque shift de chaque jour du mois a un titulaire, interne ou extérieur. La cible structurelle compte aussi les 5 shifts chaque jour.

## Laissé au constructeur

- Le positionnement exact de la bulle. Bibliothèque (par exemple Floating UI) ou calcul maison, au choix, du moment que c'est léger et testé.
- Les valeurs exactes des teintes rouge, mauve et violet et des paliers, dans `theme.css`, lisibles en clair et en sombre.
- La forme du sélecteur de mois sous 640 px et des sous-onglets d'Échanges.
- Le texte exact des raisons et du tableau, dans l'esprit des exemples ci-dessus.

## Ajouts décidés le 15/12 (après approbation du design)

### 7. Congés et desiderata de dernière minute

- **Congés.** Un médecin peut demander un congé pour des dates à venir (début ≥ aujourd'hui, heure de Bruxelles) même sans campagne de congés ouverte.
  - La demande est en attente et marquée « dernière minute ». L'admin la valide ou la refuse dans la liste existante « Demandes en attente », où elle porte l'étiquette « dernière minute ».
  - Le médecin la retire tant qu'elle est en attente et que le congé n'a pas commencé.
  - Pendant une campagne ouverte qui couvre les dates, le comportement actuel ne change pas.
- **Desiderata.** Un médecin peut marquer un desiderata (jour ou nuit) pour une date à venir même sans campagne de desiderata ouverte. Il est marqué « dernière minute », et le médecin le retire tant que la date n'est pas passée.
  - **Juste un signal pour l'admin.** Dans la bulle de choix, l'étiquette est « desiderata · dernière minute » dans la couleur dernière minute, et le médecin **n'est pas repoussé** dans le classement des suggestions.
  - Un desiderata de campagne reste prioritaire : il repousse le médecin, comme aujourd'hui.
- **Couleur commune « dernière minute ».** Ambre (`--color-late`), distincte du rouge des alertes et des congés et des teintes Excès. Lisible en clair et en sombre.
- **Base.** Une migration `0008_derniere_minute.sql`, ajoutée aussi à la fin de `installation.sql`, que l'utilisateur exécute une fois. Les migrations 0001–0007 ne sont jamais modifiées.
- **Ce qui ne change pas.** Un congé validé ne vide pas le planning : l'alerte « ! » signale le conflit à l'admin.

### 8. FAQ intégrée, bilingue

- **Accès.** Une page « Aide » / « Hulp », sur la route `#/aide`.
  - Sur téléphone, un bouton « ? » à côté de FR | NL dans la bande du haut.
  - Sur Mac, un lien en bas de la colonne de gauche.
- **Forme.** Un champ de recherche filtre les questions par texte, dans la langue choisie. Les questions s'ouvrent d'un toucher, avec un `<details>` par question.
- **Contenu en deux sections.**
  - **« Pour tous »**, visible par tout le monde :
    - installer l'app sur iPhone et Android ;
    - la langue ;
    - le mot de passe (oublié : demander à un admin ; changer) ;
    - lire le planning (codes, couleurs, mise en avant, « ! ») ;
    - échanger ou céder un shift, pas à pas, et pourquoi le bouton n'apparaît pas ;
    - accepter, refuser, retirer ; demandes à tous ;
    - congés et desiderata, de campagne et de dernière minute ;
    - statuts ;
    - pastilles ;
    - imprimer.
  - **« Pour les admins »**, visible seulement par les admins :
    - médecins (créer, login, mot de passe, parti, supprimer) ;
    - remplir un mois (bulle, suggestions, « Vers où on va », cibles 42 % / 35 % / 1,29 et leur sens, Excès) ;
    - publier, clôturer, corriger après clôture ;
    - campagnes ;
    - encoder un congé validé (en bas de Congés et campagnes) ;
    - demandes de dernière minute ;
    - alertes ;
    - statistiques et début des statistiques ;
    - réglages ;
    - journal, export Excel, sauvegarde nocturne.
- **Exactitude.** Le texte décrit l'app telle qu'elle est à la fin de la v1.2. Chaque libellé d'écran cité correspond exactement aux libellés de l'app dans la même langue.
