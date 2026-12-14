# Horaires médecins — document de conception

Date : 2026-12-14
Statut : soumis à l'approbation de l'utilisateur

## 1. Intention

Une webapp pour l'équipe de médecins d'un service, qui remplace la gestion actuelle des horaires. Elle sert à :

1. **Consulter le planning** de l'équipe, principalement sur smartphone.
2. **Échanger des postes entre médecins de manière autonome** : un échange se fait dès que les deux médecins concernés l'ont accepté, sans passer par le chef.
3. **Aider le médecin-chef à construire le planning de façon équitable** : pendant qu'il remplit le mois, l'app lui montre où en est chaque médecin (nuits, week-ends, fériés, pénibilité, congés) pour qu'il répartisse au mieux.
4. **Gérer les demandes de congé et les desiderata** par campagnes avec date limite.
5. **Garder une trace fiable** de chaque mois presté (clôture, impression, sauvegardes).

Le fil rouge : **l'équité de la charge de travail**, objectivée par quelques statistiques utiles — pas un tableau de bord surchargé.

Cette app est **totalement indépendante** de l'app de protocoles MUG/SMUR : aucun lien, aucun code ni nom partagé.

## 2. Objectifs, non-objectifs, anti-objectifs

**Objectifs**
- Planning mensuel de 5 postes par 24 h, 7 j/7.
- Échanges et cessions entre médecins, ciblés ou « à la cantonade ».
- Remplissage assisté du planning par les admins.
- Campagnes de congés (validation demande par demande) et de desiderata.
- Statistiques d'équité au prorata, visibles uniquement par les admins.
- Clôture mensuelle, version imprimable, journal des modifications, sauvegarde quotidienne externe.

**Non-objectifs (pour l'instant)**
- Génération automatique complète du planning (un bouton « remplir les cases vides » pourra venir plus tard).
- Notifications par e-mail ou push : les notifications sont **dans l'app uniquement**.
- Limite sur le nombre de desiderata.
- Gestion de la paie ou des heures supplémentaires.

**Anti-objectifs (ce qui ferait échouer l'app même si elle « marche »)**
- **L'app bloque ou refuse une action** : elle ne refuse jamais un échange ni une attribution. Elle signale (point d'exclamation), l'humain décide.
- **Le chef perd la main** : toute suggestion reste une suggestion.
- **Perte de données** : un congé validé, un desiderata ou un mois presté qui disparaît.
- **Trop de statistiques** : chaque chiffre affiché doit répondre à une question concrète d'équité.
- Les médecins (rôle utilisateur) ont accès aux statistiques.

## 3. Utilisateurs et rôles

| Rôle | Qui | Droits |
|---|---|---|
| **utilisateur** | chaque médecin | voir le planning de toute l'équipe ; proposer/accepter des échanges et cessions ; encoder ses demandes de congé et desiderata quand une campagne est ouverte ; voir ses propres demandes (en attente, validées, refusées) ; notifications dans l'app |
| **admin 1** | le médecin-chef | tout ce que fait un utilisateur, plus : remplir et modifier le planning sans validation de quiconque ; statistiques ; campagnes ; valider/refuser les congés ; traiter les alertes ; clôturer les mois ; annuler un échange ; gérer les comptes et les réglages ; export |
| **admin 2** | l'administrateur de l'app | **mêmes droits que admin 1** |

Les admins sont aussi des médecins qui prestent des gardes : ils apparaissent dans le planning et dans les statistiques comme les autres.

Le nombre de médecins n'est pas fixé : la liste est gérée par les admins.

**Arrivées et départs**
- **Nouveau médecin** : un admin le crée en quelques secondes (nom, e-mail, rôle, date d'arrivée, mot de passe provisoire). Il peut se connecter immédiatement.
- **Départ** : un admin **supprime son login** (le compte ne peut plus se connecter). Ses postes passés restent dans le planning, les mois clôturés, le journal et les statistiques des périodes où il était présent ; il n'apparaît plus dans les listes de choix pour les mois suivants. *(Choix du constructeur : supprimer l'accès sans effacer l'historique, pour ne pas fausser les années passées ni la comparaison avec l'année précédente.)*

**Médecins extérieurs (sans compte)**
- Remplaçants, médecins extérieurs, etc. : un admin les ajoute comme « médecin extérieur », sans e-mail ni login.
- Seuls les admins peuvent leur attribuer des postes (encodage manuel). Ils ne participent pas aux échanges (un admin modifie directement le planning si besoin).
- Ils apparaissent dans le planning, la version imprimable et les sauvegardes, mais **n'entrent pas dans les statistiques** ni dans la moyenne du groupe.
- Les alertes s'appliquent aussi à eux (ex. deux postes la même date).

**Connexion** : adresse e-mail + mot de passe. Les comptes sont créés par un admin, qui fixe un mot de passe provisoire à communiquer au médecin ; le médecin le change à sa première connexion. Un admin peut réinitialiser un mot de passe à la main. La réinitialisation par e-mail utilise le service d'e-mail intégré de Supabase (limité en volume mais suffisant pour une équipe) *(choix du constructeur)*.

**Au prorata** signifie : chaque indicateur est rapporté aux **heures prestées par le médecin lui-même** (ex. 10 gardes de 24 h → 50 % de nuits). Il n'y a pas de champ « taux d'occupation » : le volume de travail de chacun ressort directement de ses heures. Un médecin a une date d'arrivée et, le cas échéant, de départ.

## 4. Le modèle du planning

### 4.1 Postes

Par date, 5 postes :

| Poste | Type | Durée |
|---|---|---|
| J1 | jour | 12 h |
| J2 | jour | 12 h |
| J3 | jour | 9 h |
| N1 | nuit | 12 h |
| N2 | nuit | 12 h |

- La **nuit d'une date D** est celle qui commence le soir de D (la nuit du vendredi = N1/N2 de la date du vendredi).
- Une « garde de 24 h » n'est pas un type à part : c'est un poste de jour + un poste de nuit de la même date, attribués au même médecin.
- J1 et J2 sont interchangeables pour l'équité ; N1 et N2 aussi. J3 est affiché séparément dans la fiche médecin.
- Un poste peut être vide (non attribué) pendant la préparation.

### 4.2 Unité de compte : l'heure

Tous les indicateurs se calculent **en heures prestées**. Un J3 pèse donc naturellement 9/12 = 0,75 d'un poste de 12 h, sans coefficient arbitraire. Les durées par poste sont des réglages modifiables par les admins.

### 4.3 Week-ends et fériés

- **Week-end** = nuit du vendredi, jour et nuit du samedi, jour et nuit du dimanche.
- **Fériés** = les 10 jours fériés légaux belges (1/1, lundi de Pâques, 1/5, Ascension, lundi de Pentecôte, 21/7, 15/8, 1/11, 11/11, 25/12) **plus le 24/12 et le 31/12**. Pour un férié, le jour et la nuit de cette date comptent comme fériés.
- Les admins peuvent ajouter ou retirer des dates fériées. Les fériés mobiles sont calculés automatiquement (à partir de Pâques), les années suivantes s'ajoutent sans intervention.
- Un poste peut être à la fois week-end et férié : il compte dans les deux indicateurs.

### 4.4 Score de pénibilité

Chaque poste reçoit un coefficient ; le score d'un médecin est la **moyenne de ses coefficients pondérée par les heures**. Le score ne dépend donc pas du nombre de gardes (1,00 = uniquement des jours de mardi/jeudi).

Coefficients par défaut (modifiables par les admins) — on applique le plus élevé qui s'applique :

| Poste | Coefficient |
|---|---|
| Férié (dont 24/12, 31/12) | 2,0 |
| Week-end | 1,5 |
| Lundi (jour) | 1,3 |
| Vendredi (jour) | 1,2 |
| Nuit de semaine (lun→jeu) | 1,2 |
| Mercredi (jour) | 1,1 |
| Mardi, jeudi (jour) | 1,0 |

Justification de l'ordre (donnée par le service) : le lundi est le plus chargé en patients, puis le vendredi, puis le mercredi ; mardi et jeudi sont les plus favorables.

Les médecins qui ont des **jours fixes** peuvent être marqués comme tels par un admin ; ils restent dans les statistiques mais l'indicateur de répartition lundi→vendredi les signale comme « jours fixes » au lieu d'une alerte.

## 5. Les écrans

Utilisation principale : **smartphone**. L'écran de remplissage du planning est conçu aussi pour **grand écran (Mac)**, car c'est là que le chef construit les mois. L'app est installable sur l'écran d'accueil (PWA). Langue : français.

### 5.0 Style général

Visuellement beau, minimaliste, dans l'esprit Apple : beaucoup d'espace, typographie système (San Francisco sur iPhone/Mac), peu de couleurs hors des couleurs des médecins, coins arrondis, pas de bordures lourdes. Le moins de menus et sous-menus possible : uniquement ce qui est nécessaire, chaque action à un ou deux touchers. L'app doit se comprendre sans explication.

### 5.1 Planning (tous)

**Disposition de la grille du mois** (identique sur téléphone et sur Mac, sans défilement horizontal) : une ligne par jour, défilement vertical sur tout le mois. **Trois colonnes** :

| Poste 1 | Poste 2 | 9 h |
|---|---|---|
| jour (J1) · nuit (N1) | jour (J2) · nuit (N2) | J3 |

```
            Poste 1             Poste 2             9 h
            jour      nuit      jour      nuit
 Lu 01      Albert    Bernard   Corneil   Favre     Demoulin
```

Chaque médecin est affiché par son **nom de famille en entier**, en petite police qui se réduit automatiquement pour que le nom tienne dans la case. Ce « nom d'affichage » est **unique** dans l'équipe (extérieurs compris) : en cas d'homonymie, l'admin le distingue (ex. « Dupont M. »).

**Mise en couleur** : chaque médecin a une couleur propre et fixe. Toucher une case colore **toutes les cases de ce médecin** dans le mois, dans sa couleur. Toucher un autre médecin **ajoute** sa couleur : on peut afficher de 0 à tous les médecins en même temps. Re-toucher un médecin coloré retire sa couleur. Par défaut, à l'ouverture, ce sont les postes du médecin connecté qui sont colorés.

**Personnalisation du design** : la présentation (couleurs, polices, disposition) se modifie dans le code source, regroupée dans un seul fichier de thème ; il n'y a pas de préférences d'affichage dans l'app.


- Les postes portant une alerte affichent un **point d'exclamation coloré**.
- Depuis un de ses postes, un médecin lance un échange ou une cession (§6).
- Statut du mois visible : en préparation / publié / clôturé.
- Les **congés validés** de tous les médecins sont visibles par tous sur le planning (ex. « en congé : Dr B »). Les demandes en attente et refusées ne sont visibles que par le médecin concerné et les admins. Les desiderata ne sont visibles que par le médecin concerné et les admins.

Les mois **en préparation** ne sont visibles que par les admins. Un admin **publie** le mois quand il est prêt ; il devient alors visible par tous et les échanges sont possibles.

### 5.2 Remplissage assisté (admins)

Grille du mois (grand écran : dates en lignes, 5 postes en colonnes). En cliquant une case :

- La liste des médecins **disponibles**, classés du plus « en retard » au plus « en avance » sur l'indicateur pertinent pour cette case : % week-end pour un poste de week-end, % fériés pour un férié, % nuits pour une nuit, pénibilité pour un jour de semaine.
- Pour chaque médecin, l'effet de l'attribution : « Dr B — week-end 17 % → 19 % (groupe 20 %) ».
- Pour un **férié**, en plus : qui a fait ce même férié l'année précédente, et le nombre de fériés de chacun cette année.
- Les médecins en **congé validé** ou ayant un **desiderata** sur ce jour/cette nuit sont affichés avec un marqueur, **pas exclus** : le chef peut quand même les choisir (une alerte est alors posée).
- Rappel visible sur chaque date : qui est en congé, qui a un desiderata.

Aucune attribution n'est jamais refusée.

### 5.3 Mes congés et desiderata (tous)

Calendrier mensuel, une couleur par statut :

| Couleur | Signification |
|---|---|
| bleu | demande de congé en attente |
| vert | congé validé (non modifiable par le médecin) |
| rouge/gris barré | demande de congé refusée |
| orange | desiderata (« je ne peux pas travailler ») |

- Les congés portent sur des **journées entières**.
- Les desiderata portent sur **un jour ou une nuit** (pas un bloc de 24 h) : en touchant une date, le médecin choisit « jour », « nuit » ou les deux.
- On ne peut encoder que pendant une campagne ouverte, et seulement pour les mois de cette campagne. Les congés déjà validés sont toujours affichés, pour aider à encoder les desiderata.

### 5.4 Échanges (tous)

- Mes demandes envoyées, les demandes qui me sont adressées, les offres à la cantonade ouvertes.
- Accepter / refuser / retirer.

### 5.5 Notifications (tous)

Cloche dans l'app avec compteur : demande d'échange reçue, échange accepté/refusé, offre à la cantonade acceptée, congé validé/refusé, campagne ouverte, mois publié. Pas d'e-mail.

### 5.6 Statistiques (admins uniquement)

Voir §8.

### 5.7 Administration (admins)

Médecins et comptes ; campagnes ; validation des congés ; alertes à traiter ; clôture des mois ; réglages (durées des postes, coefficients, fériés, vacances scolaires, règles d'alerte) ; journal ; export.

## 6. Échanges et cessions

Quatre types de demande, toujours initiés par le médecin qui a le poste :

| | À un collègue précis | À la cantonade (tout le monde) |
|---|---|---|
| **Échange** | « Mon samedi 14 contre ton mardi 17. » Le collègue accepte ou refuse. | « Je cherche à échanger mon samedi 14. » Chaque collègue intéressé propose un de ses postes ; le demandeur choisit l'offre qu'il veut. |
| **Cession** | « Je te cède mon samedi 14. » Le collègue accepte ou refuse. | « Je cède mon samedi 14. » Le premier qui accepte le prend. |

Règles :
- Le planning est modifié **immédiatement** dès que les deux médecins ont dit oui. Pas de validation du chef.
- Possible uniquement sur un mois **publié** et **non clôturé**, et pour des postes futurs.
- Le demandeur peut retirer sa demande tant qu'elle n'est pas conclue. Une demande devient caduque si le poste concerné change de titulaire entre-temps (par un autre échange ou par un admin).
- Chaque échange conclu apparaît dans le journal. Un admin peut **annuler** un échange conclu (le planning revient à l'état antérieur, si les postes n'ont pas été modifiés depuis ; sinon l'admin corrige à la main).
- **Aucun échange n'est refusé pour cause de conflit** : les conflits génèrent des alertes (§7).
- Les statistiques suivent le planning réel : c'est celui qui preste le poste qui le compte.

## 7. Alertes (points d'exclamation)

Une alerte est posée automatiquement sur un poste quand une attribution (par un admin ou par un échange) crée une situation à contrôler. Règles par défaut :

- le médecin a deux postes de jour la même date (n'importe quelle combinaison de J1/J2/J3) ou deux postes de nuit la même date *(choix du constructeur : pas besoin des horaires exacts de J3)* ;
- poste de nuit suivi d'un poste de jour le lendemain (pas de repos) ;
- poste pendant un congé validé du médecin (un congé sur la date D couvre le jour **et** la nuit de D) *(choix du constructeur)* ;
- poste sur un jour/une nuit marqué en desiderata par le médecin.

Un poste de jour + un poste de nuit à la même date (garde de 24 h) ne déclenche **aucune** alerte.

Une alerte **ne bloque rien et ne modifie rien**. Elle apparaît sur le planning (visible de tous) et dans la liste « Alertes à traiter » des admins. Un admin l'examine et la **retire** (éventuellement avec un commentaire), ou corrige le planning. Le retrait est tracé dans le journal. Une alerte retirée ne réapparaît pas tant que la situation ne change pas.

## 8. Statistiques (admins uniquement)

### 8.1 Tableau d'équité

Une ligne par médecin, une ligne « groupe » (moyenne). Pour chaque indicateur, **le pourcentage en grand, la valeur absolue en petit** ; la ligne groupe n'affiche que les pourcentages. Couleur selon l'écart à la moyenne du groupe (neutre / orange / rouge, seuils réglables).

| Colonne | Grand | Petit |
|---|---|---|
| Nuits | % des heures prestées en nuit | heures et nombre de postes |
| Week-ends | % des heures prestées en week-end | heures et nombre de postes |
| Fériés | % des heures prestées en férié | nombre de fériés |
| Pénibilité | score moyen (§4.4) | — |
| Total | heures prestées | nombre de postes, moyenne par mois |

Sélecteur de période :
- **année en cours** (cumul au jour de la consultation, mois clôturés + mois publiés passés) ;
- **moyenne par mois** (valeurs absolues divisées par le nombre de mois écoulés **où le médecin était actif**, pour ne pas pénaliser un médecin arrivé en cours d'année ; les % restent des %) *(choix du constructeur)* ;
- **comparaison avec l'année précédente** (même période l'an dernier, côte à côte avec l'écart).

Tout est **indicateur** : aucune cible imposée, aucun blocage.

### 8.2 Volet congés

| Colonne | Contenu |
|---|---|
| Congés validés | jours de congé validés sur l'année |
| dont vacances scolaires | jours validés tombant dans les vacances scolaires flamandes (jours et %) |
| Demandes refusées | nombre de demandes refusées sur l'année, dont en vacances scolaires |
| Ratio | jours de congé validés / moyenne du groupe |

Ces compteurs sont aussi affichés à côté de chaque demande pendant la validation des congés (§9.2), pour que ce ne soient pas toujours les mêmes qui soient refusés ou qui obtiennent les vacances scolaires.

Les **vacances scolaires flamandes** (automne, Noël, carnaval/krokus, Pâques, été) sont pré-encodées pour les années scolaires 2026-2027 et 2027-2028 et modifiables par les admins.

### 8.3 Fiche médecin

- Répartition lundi→dimanche, jour et nuit, en % des heures et en absolu.
- Part de J3 dans ses postes de jour.
- Évolution mois par mois de l'année, avec l'année précédente en comparaison.
- Liste des fériés prestés cette année et l'an dernier.
- Mention « jours fixes » si applicable.

### 8.4 Fériés à venir

Pour chaque férié des prochains mois : qui l'a presté l'an dernier, nombre de fériés de chaque médecin cette année, et suggestion du médecin le plus « en retard ». Utile notamment pour Noël et Nouvel An.

## 9. Campagnes de congés et de desiderata

### 9.1 Campagne

Un admin crée une campagne : type (**congés** ou **desiderata**), mois concernés, date limite indicative (affichée à tous). Le message d'annonce est envoyé par le chef par ses propres canaux ; l'app affiche une notification « campagne ouverte ».

La campagne reste ouverte jusqu'à ce qu'un admin la **verrouille manuellement** (la date limite n'est pas appliquée automatiquement). Après verrouillage, plus aucun encodage ni modification pour ces mois. Un admin peut rouvrir une campagne.

Plusieurs campagnes peuvent être ouvertes en même temps (ex. congés pour avril-mai et desiderata pour février-mars).

### 9.2 Validation des congés

Après verrouillage d'une campagne de congés, un admin voit toutes les demandes, avec :
- par date, le **nombre de médecins absents** (congés validés + demandes) ;
- pour chaque demandeur, ses compteurs (congés validés, dont vacances scolaires, demandes refusées).

Il **valide ou refuse chaque demande**, éventuellement avec un commentaire. Un refus reste visible pour le médecin (« refusé »), qui en discute ensuite avec le chef. Un admin peut aussi encoder ou modifier directement un congé pour un médecin.

### 9.3 Desiderata

Pas de validation : ce sont des informations pour le chef lors du remplissage. Pas de limite de nombre pour l'instant.

## 10. Fiabilité et traçabilité

### 10.1 Cycle de vie d'un mois

`en préparation` → `publié` → `clôturé`

- **En préparation** : visible et modifiable par les admins seulement.
- **Publié** : visible de tous, échanges possibles, admins modifient librement.
- **Clôturé** : figé en fin de mois par un admin. Lecture seule pour tous, plus d'échanges. Un admin peut encore corriger (erreur constatée), chaque correction est tracée et le mois garde la mention « corrigé après clôture ».

### 10.2 Version imprimable

Pour chaque mois, une vue d'impression : grille dates × 5 postes, noms des médecins, statut et date de clôture, date d'impression. Impression ou « enregistrer en PDF » depuis le navigateur (téléphone ou Mac), format A4.

### 10.3 Journal

Chaque modification est enregistrée : qui, quand, quoi, valeur avant/après. Couvre attributions, échanges, congés, desiderata, alertes, campagnes, clôtures, réglages, comptes. Le journal n'est jamais effacé. Consultable par les admins, filtrable par mois et par médecin.

Rien n'est supprimé physiquement : les éléments annulés sont marqués comme tels.

### 10.4 Sauvegarde quotidienne externe

- Chaque nuit, une tâche automatique (GitHub Actions) exporte **toutes les données** dans le dépôt privé `horaires-medecins-sauvegardes` :
  - fichiers lisibles sans l'app : un fichier Excel/CSV par thème (planning par mois, congés, desiderata, échanges, journal) ;
  - un export complet permettant une restauration.
- Chaque sauvegarde est un commit : l'état de n'importe quel jour passé reste récupérable.
- À la clôture d'un mois, la grille finale de ce mois est aussi sauvegardée (CSV + PDF si faisable côté tâche automatique ; sinon le CSV fait foi et le PDF est produit depuis l'app).
- Effet secondaire voulu : cette visite quotidienne empêche la mise en pause de la base gratuite.
- En cas d'échec de la sauvegarde, GitHub envoie un e-mail au propriétaire du dépôt.

### 10.5 Export à la demande

Bouton admin « Tout exporter » : télécharge un fichier Excel complet.

## 11. Import de l'année 2026

Les horaires 2026 seront fournis plus tard par l'utilisateur. Un import (format à définir sur base du fichier réel) chargera 2026 comme mois clôturés, pour permettre la comparaison avec l'année précédente dès 2027. Les congés 2026 seront importés si disponibles. L'app doit fonctionner sans cet import (les comparaisons affichent alors « pas de données »).

## 12. Approches techniques considérées

| Approche | Pour | Contre |
|---|---|---|
| **A. Supabase + site statique (retenue)** | base relationnelle (adaptée aux statistiques), authentification e-mail/mot de passe intégrée, droits vérifiés côté serveur (Row Level Security), gratuit, hébergé en Europe | mise en pause après 7 jours sans activité sur l'offre gratuite (évitée par la sauvegarde quotidienne) |
| B. Firebase | gratuit, répandu | base non relationnelle : statistiques comparatives et règles de droits plus lourdes |
| C. Serveur maison sur hébergeur gratuit | contrôle total | mise en veille, lenteur au réveil, plus de maintenance |

**Retenu : A**, validé par l'utilisateur.

## 13. Décisions techniques prises avec l'utilisateur

- **Données et comptes** : Supabase, région Europe (Francfort), offre gratuite.
- **Hébergement de l'app** : GitHub Pages sur le compte GitHub personnel de l'utilisateur, dépôt `horaires-medecins` (privé pendant le développement, passé en public par l'utilisateur à la mise en ligne — seul le code est public, jamais les données).
- **Sauvegardes** : dépôt privé `horaires-medecins-sauvegardes`.
- Connexion par e-mail + mot de passe ; notifications dans l'app uniquement ; usage principal smartphone, remplissage du planning sur Mac.
- Les données ne sont pas considérées comme secrètes par l'utilisateur, mais restent accessibles uniquement après connexion.

## 14. Laissé au constructeur

- Framework front-end, structure du code, bibliothèque d'interface.
- Schéma de base précis, fonctions serveur, politiques de sécurité (sous réserve : un utilisateur ne peut techniquement lire ni les statistiques, ni les mois en préparation, ni les desiderata des autres, ni les demandes de congé en attente ou refusées des autres — seulement leurs congés validés).
- Seuils de couleur des indicateurs.
- Format exact des fichiers de sauvegarde.
- Dates exactes des vacances scolaires flamandes (à vérifier sur la source officielle).
- Design visuel.
