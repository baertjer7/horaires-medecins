# Mise en ligne de « Horaires médecins »

Ce guide vous accompagne pas à pas, sans connaissance informatique. Comptez 1 heure environ.
Tout est gratuit. Vous aurez besoin d'un ordinateur (Mac) pour la plupart des étapes ; l'étape 8 se fait sur téléphone.

Vous allez utiliser deux services :

- **Supabase** : la base de données et les comptes de connexion (les données des médecins y sont stockées) ;
- **GitHub** : l'hébergement du site (GitHub Pages) et la sauvegarde quotidienne.

À savoir : l'application est totalement indépendante de toute autre application. Elle ne partage ni lien ni réglage avec elle.

---

## 1. Créer le projet Supabase

1. Allez sur <https://supabase.com> et cliquez sur **Start your project** ; créez un compte (gratuit).
2. Cliquez sur **New project**. Choisissez :
   - **Name** : `horaires-medecins` ;
   - **Database Password** : cliquez sur *Generate a password* et **conservez-le** dans un gestionnaire de mots de passe ;
   - **Region** : **Central EU (Frankfurt)** ;
   - formule **Free**.
3. Attendez 1 à 2 minutes que le projet soit prêt.
4. Notez deux informations, dans **Project Settings > API** (ou **Connect**) :
   - **Project URL** (de la forme `https://xxxxxxxx.supabase.co`) ;
   - **anon public key** (une longue suite de caractères). Cette clé est publique par conception : ce sont les règles de sécurité de la base qui protègent les données.
   - L'identifiant du projet (« Project ID », les `xxxxxxxx` de l'adresse) servira à l'étape 3.

## 2. Régler les connexions (Authentication)

Les comptes sont créés uniquement par les admins : personne ne doit pouvoir s'inscrire seul.

1. Dans Supabase, menu **Authentication > Sign In / Providers** (ou *Providers*), section **User Signups** :
   désactivez **Allow new users to sign up**. Enregistrez (*Save*).
   Le fournisseur **Email** reste activé.
2. Menu **Authentication > URL Configuration** :
   - **Site URL** : `https://VOTRE-NOM-GITHUB.github.io/horaires-medecins/`
     (remplacez `VOTRE-NOM-GITHUB` par votre identifiant GitHub, en minuscules ; gardez la barre `/` finale) ;
   - enregistrez.

## 3. Créer les tables (migrations et données de départ)

1. Dans Supabase, ouvrez **SQL Editor** (icône `>_` à gauche) puis **New query**.
2. Vous allez exécuter **treize fichiers, l'un après l'autre, dans cet ordre exact**. Ils se trouvent dans le dossier `supabase` du projet (sur GitHub : ouvrez le fichier, puis le bouton « Copy raw file »).
   Pour chacun : ouvrez le fichier, copiez tout son contenu, collez-le dans une nouvelle requête de l'éditeur SQL, cliquez sur **Run**. Attendez « Success. No rows returned » avant de passer au suivant.

   1. `supabase/migrations/0001_socle.sql`
   2. `supabase/migrations/0002_echanges.sql`
   3. `supabase/migrations/0003_conges.sql`
   4. `supabase/migrations/0004_alertes.sql`
   5. `supabase/migrations/0005_journal_acteur.sql`
   6. `supabase/migrations/0006_corrections.sql`
   7. `supabase/seed/vacances_scolaires.sql` (vacances scolaires de départ)
   8. `supabase/migrations/0007_evolutions.sql`
   9. `supabase/migrations/0008_derniere_minute.sql`
   10. `supabase/migrations/0009_desiderata_retrait.sql`
   11. `supabase/migrations/0010_medecin_occasionnel.sql`
   12. `supabase/migrations/0011_tarifs.sql`
   13. `supabase/migrations/0012_dons_heures.sql`
   14. `supabase/migrations/0013_desiderata_a_l_avance.sql`
   15. `supabase/migrations/0014_limite_desiderata.sql`

   Plus simple : le fichier unique `supabase/installation.sql` contient tout cela, dans le bon ordre (les vacances scolaires se placent entre 0006 et 0007).

   **Mise à jour d'une base existante (v1.1)** : exécutez seulement `supabase/migrations/0007_evolutions.sql` (une seule fois), puis recollez `supabase/admin-users-un-fichier.ts` dans la fonction `admin-users` (étape 4).

   **Mise à jour d'une base existante (v1.1 → v1.2)** : exécutez seulement `supabase/migrations/0008_derniere_minute.sql`, une seule fois, dans le **SQL Editor**, **avant** de publier la nouvelle version sur `main` (la nouvelle application lit la colonne `last_minute`, qui doit déjà exister). Ne rejouez pas `installation.sql`. La fonction `admin-users` ne change pas : il n'y a rien à recoller.

   **Correctif v1.2.1** : exécutez seulement `supabase/migrations/0009_desiderata_retrait.sql`, une seule fois (elle peut être rejouée sans dommage). Elle permet de toujours retirer un desiderata hors campagne. Rien d'autre à faire.

   **Correctif v1.3** (médecins occasionnels) : exécutez seulement `supabase/migrations/0010_medecin_occasionnel.sql`, dans le **SQL Editor**, **avant** de publier la nouvelle version sur `main` (la nouvelle application lit la colonne `is_occasional`, qui doit déjà exister). Elle peut être rejouée sans dommage. Ne rejouez pas `installation.sql`. La fonction `admin-users` ne change pas : il n'y a rien à recoller.

   **Évolution v1.4** (export PDF et tarifs horaires) : exécutez seulement `supabase/migrations/0011_tarifs.sql`, dans le **SQL Editor**, **avant** de publier la nouvelle version sur `main` (la nouvelle application lit la table `doctor_rates`, qui doit déjà exister). Elle crée la table des tarifs horaires, réservée aux administrateurs (un médecin ordinaire ne peut pas la lire). Elle peut être rejouée sans dommage. Ne rejouez pas `installation.sql`. La fonction `admin-users` ne change pas : il n'y a rien à recoller.

   **Évolution v1.5** (dons d'heures) : exécutez seulement `supabase/migrations/0012_dons_heures.sql`, dans le **SQL Editor**, **avant** de publier la nouvelle version sur `main` (la nouvelle application lit la table `hour_gifts`, qui doit déjà exister). Elle crée la table des dons d'heures entre collègues (lisible par le donneur, le receveur et les administrateurs) et les trois fonctions qui l'utilisent (elle met aussi à jour `delete_doctor`). Elle peut être rejouée sans dommage. Ne rejouez pas `installation.sql`. La fonction `admin-users` ne change pas : il n'y a rien à recoller.

   **Évolution v1.6** (desiderata et congés à l'avance) : exécutez seulement `supabase/migrations/0013_desiderata_a_l_avance.sql`, dans le **SQL Editor**, au moment de publier la nouvelle version. Une demande pour un mois à venir sans campagne n'est plus « dernière minute », une campagne reprend les desiderata déjà posés pour ses mois, et une campagne ne peut plus commencer dans un mois passé. Elle peut être rejouée sans dommage. Ne rejouez pas `installation.sql`. La fonction `admin-users` ne change pas.

   **Évolution v1.7** (limite de desiderata, jours de congé de l'année) : exécutez seulement `supabase/migrations/0014_limite_desiderata.sql`, dans le **SQL Editor**, **avant** de publier la nouvelle version sur `main` (la nouvelle application lit la colonne `monthly_shifts`, qui doit déjà exister). Elle peut être rejouée sans dommage. Ne rejouez pas `installation.sql`. La fonction `admin-users` ne change pas.

   Ne les exécutez **qu'une fois chacun**. Si un message d'erreur rouge apparaît, arrêtez-vous et envoyez-le à la personne qui vous aide.

## 4. Déployer la fonction `admin-users`

Cette petite fonction permet aux admins de créer un login, de le supprimer ou de réinitialiser un mot de passe depuis l'application.

Sur votre Mac, ouvrez l'application **Terminal** (Cmd + Espace, tapez « Terminal »). Il faut que Node.js soit installé (<https://nodejs.org>, version « LTS »).

1. Placez-vous dans le dossier du projet (téléchargé depuis GitHub, bouton **Code > Download ZIP**, puis décompressé) :
   `cd ~/Downloads/horaires-medecins-main` (adaptez le nom du dossier).
2. Connectez-vous à Supabase : `npx supabase login` (une page web s'ouvre, validez).
3. Déployez (remplacez `VOTRE-ID-PROJET` par le Project ID de l'étape 1) :

   ```
   npx supabase functions deploy admin-users --project-ref VOTRE-ID-PROJET --use-api
   ```

**Vous n'avez aucune clé à saisir** : Supabase fournit automatiquement à la fonction son adresse (`SUPABASE_URL`), sa clé publique (`SUPABASE_ANON_KEY`) et sa clé de service (`SUPABASE_SERVICE_ROLE_KEY`). Ne copiez jamais la clé de service ailleurs que dans le secret de sauvegarde de l'étape 7.

Vérification : dans Supabase, menu **Edge Functions**, la fonction `admin-users` doit apparaître comme **Active**.

## 5. Créer le premier administrateur

1. Dans Supabase : **Authentication > Users > Add user > Create new user**.
   Saisissez votre e-mail et un mot de passe, **cochez « Auto Confirm User »**, puis **Create user**.
2. Ouvrez le fichier `scripts/premier-admin.sql`, copiez son contenu dans une nouvelle requête de **SQL Editor**.
3. Remplacez, tout en haut, les trois valeurs entre guillemets :
   - `REMPLACER@exemple.fr` par l'e-mail du login que vous venez de créer ;
   - `Prénom Nom` par votre nom complet ;
   - `Nom` par votre nom de famille, tel qu'il sera affiché dans la grille.
4. Cliquez sur **Run**. Le message « Administrateur … prêt (admin 2) » confirme la création.
   Si le message dit qu'aucun utilisateur n'a été trouvé, vérifiez l'e-mail et l'étape 1.

Vous serez ensuite admin 2 dans l'application et créerez les autres médecins depuis **Gestion > Médecins**.

## 6. Publier le site sur GitHub

L'application est un site statique hébergé gratuitement par **GitHub Pages**. Avec un compte gratuit, Pages exige que le dépôt soit **public**. Cela ne pose pas de problème de confidentialité : le dépôt ne contient aucun secret (la clé « anon » est publique par conception) et les données des médecins restent dans Supabase, protégées par les règles de sécurité de la base (RLS) ; sans compte, on ne voit rien.

Dans le dépôt GitHub `horaires-medecins` :

1. **Passer le dépôt en public** : **Settings > General**, tout en bas **Danger Zone > Change repository visibility > Make public**, confirmez.
2. **Variables du dépôt** : **Settings > Secrets and variables > Actions**, onglet **Variables**, bouton **New repository variable**. Créez deux variables (pas des *secrets* : l'onglet *Variables*) :
   - `VITE_SUPABASE_URL` = le *Project URL* de l'étape 1 ;
   - `VITE_SUPABASE_ANON_KEY` = la clé *anon public* de l'étape 1.
3. **Activer Pages** : **Settings > Pages**, rubrique **Build and deployment**, **Source : GitHub Actions**.
4. La publication se lance toute seule à chaque mise à jour de la branche `main` (onglet **Actions**, workflow « Déploiement »). Elle est refusée avec un message explicite si les deux variables sont absentes ou vides. Quand la pastille est verte, le site est en ligne à :
   `https://VOTRE-NOM-GITHUB.github.io/horaires-medecins/`
5. Ouvrez cette adresse et connectez-vous avec le login de l'étape 5.

## 7. La sauvegarde quotidienne

Le dépôt privé `horaires-medecins-sauvegardes` contient un robot qui copie chaque nuit toutes les données (Excel, CSV, JSON). Vérifiez d'abord que la branche `main` de ce dépôt contient bien le dossier `scripts` et le fichier `.github/workflows/sauvegarde.yml` (ils y sont placés lors de la mise en ligne). Vous n'avez rien à copier vous-même.

Il reste à donner au robot ses deux secrets, dans le dépôt **horaires-medecins-sauvegardes** :

1. **Settings > Secrets and variables > Actions > New repository secret** (cette fois des **secrets**) :
   - `SUPABASE_URL` = le *Project URL* ;
   - `SUPABASE_SERVICE_ROLE_KEY` = la clé **service_role** (Supabase > Project Settings > API > *Project API keys* > *service_role* > Reveal). Cette clé donne un accès total : elle ne doit être collée nulle part ailleurs.
2. Vérifiez que ce dépôt est bien **privé** (Settings > General).
3. **Premier lancement à la main** : onglet **Actions > Sauvegarde quotidienne > Run workflow**. Après environ une minute, un commit « Sauvegarde AAAA-MM-JJ » apparaît.
4. Vérifiez les fichiers : dossier `donnees/` (`horaires.xlsx`, `csv/`, `json/`) et `donnees/derniere-sauvegarde.txt`. Ouvrez `horaires.xlsx` pour vous assurer qu'il contient bien vos médecins.
5. Ensuite, la sauvegarde tourne seule chaque nuit. Si un jour passe sans nouveau commit, la sauvegarde ne fonctionne plus : ouvrez l'onglet *Actions* pour voir l'erreur.

## 8. Installer l'application sur le téléphone

Ouvrez `https://VOTRE-NOM-GITHUB.github.io/horaires-medecins/` :

- **iPhone / iPad** (obligatoirement dans **Safari**) : touchez l'icône **Partager** (carré avec une flèche), puis **Sur l'écran d'accueil**, puis **Ajouter**.
- **Android** (Chrome) : touchez le menu **⋮**, puis **Installer l'application** (ou **Ajouter à l'écran d'accueil**), puis confirmez.
- **Mac** (Safari) : menu **Fichier > Ajouter au Dock**. Dans Chrome : icône d'installation à droite de la barre d'adresse.

L'icône « Horaires » s'ouvre ensuite comme une vraie application, en plein écran.

## Vérifications après mise en ligne

À faire une fois, connecté en admin, juste après la mise en ligne :

- [ ] **Comptes (fonction `admin-users`)** : dans **Gestion > Médecins**, créez un médecin de test avec un login, utilisez **Réinitialiser le mot de passe** (un mot de passe temporaire s'affiche), puis **Supprimer le login**. Les trois actions doivent réussir sans message d'erreur ; sinon, revoyez l'étape 4.
- [ ] **Échanges** : avec un mois publié, créez une vraie demande d'échange (ou de cession) depuis le Planning, puis ouvrez l'onglet **Échanges** : la demande doit y apparaître. Retirez-la ensuite.
- [ ] **Vacances scolaires** : dans **Gestion > Réglages**, comparez les dates des vacances scolaires avec le calendrier officiel de l'enseignement flamand (Vlaanderen, « schoolvakanties ») et corrigez-les si besoin.

---

## En cas de problème

- **Message « Application mal configurée »** à l'ouverture du site : les variables de l'étape 6.2 étaient absentes lors de la publication. Renseignez-les, puis relancez le workflow (onglet **Actions > Déploiement > Run workflow**).
- **La page de connexion refuse un login correct** : vérifiez que l'utilisateur existe et est confirmé (Authentication > Users), et que la fiche médecin a été créée (étape 5).
- **« Accès réservé aux admins » en créant un médecin** : votre fiche n'est pas en admin 1 ou admin 2 ; relancez `premier-admin.sql`.
- **Le site affiche une page blanche ou 404** : attendez 2 minutes après la publication, vérifiez l'adresse (avec `/horaires-medecins/` à la fin) et que Pages est sur la source « GitHub Actions ».
- **Mot de passe oublié d'un médecin** : Gestion > Médecins > réinitialiser le mot de passe (un mot de passe temporaire est affiché).
