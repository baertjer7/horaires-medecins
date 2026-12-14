# Horaires médecins — sauvegardes

Ce dépôt (privé) contient une copie quotidienne de toutes les données de l'application « Horaires médecins ».
Il ne contient aucune application : seulement un robot GitHub qui, chaque nuit vers 02 h 17 (UTC), télécharge
les données depuis Supabase et les enregistre ici. L'historique des modifications de GitHub permet de revenir
à n'importe quel jour.

Contenu :

- `donnees/json/` : une copie complète de chaque table (sert à la restauration) ;
- `donnees/csv/` : les mêmes tables en CSV, à ouvrir directement dans Excel (séparateur `;`) ;
- `donnees/horaires.xlsx` : le classeur Excel complet (identique à « Tout exporter » dans l'application) ;
- `mois-clotures/AAAA-MM.csv` : la grille de chaque mois clôturé (une ligne par date, colonnes J1, J2, J3, N1, N2).

Le fichier `donnees/derniere-sauvegarde.txt` (date et nombre de lignes par table) est mis à jour à chaque
sauvegarde réussie : il y a donc un commit par jour, ce qui empêche GitHub de désactiver le robot après
60 jours sans activité. Pas de commit pendant plus d'un jour = la sauvegarde ne tourne plus.

Si une sauvegarde échoue, GitHub envoie un e-mail au propriétaire du dépôt.

## Mise en place (une seule fois)

1. Sur GitHub, ouvrir ce dépôt, puis **Settings > Secrets and variables > Actions > New repository secret**.
2. Créer le secret `SUPABASE_URL` : l'adresse du projet Supabase (Supabase > Project Settings > API > Project URL).
3. Créer le secret `SUPABASE_SERVICE_ROLE_KEY` : la clé `service_role` (même page, section « Project API keys »).
   Cette clé donne un accès total aux données : ne la copiez nulle part ailleurs que dans ce secret GitHub.
4. Vérifier que le dépôt est bien **privé** (Settings > General).

## Lancer une sauvegarde à la main

Onglet **Actions** > « Sauvegarde quotidienne » > **Run workflow**. Au bout d'une minute environ, un commit
« Sauvegarde AAAA-MM-JJ » apparaît s'il y a eu des changements.

## Restaurer dans un projet Supabase vierge

À faire avec l'aide de la personne qui a installé l'application.

1. Créer le nouveau projet Supabase et appliquer les migrations du dépôt de l'application
   (`supabase/migrations/0001` à `0006`, dans l'ordre), par exemple avec `supabase db push`. Le fichier de
   départ `supabase/seed/vacances_scolaires.sql` peut être sauté : la restauration remplace de toute façon les
   vacances scolaires par celles de la sauvegarde.
2. Récupérer la chaîne de connexion Postgres du nouveau projet (Supabase > Project Settings > Database > Connection string).
3. Dans une copie de ce dépôt :

   ```
   npm ci
   npm install --no-save pg
   DATABASE_URL="postgresql://postgres:MOT_DE_PASSE@HOTE:5432/postgres" node scripts/restaurer.mjs
   ```

Le script réinjecte `donnees/json/*.json` en une seule transaction (tout ou rien), dans l'ordre qui respecte
les liens entre tables : `doctors`, `months`, `settings`, `campaigns`, `school_holidays`, `assignments`,
`leave_requests`, `desiderata`, `exchange_requests`, `exchange_offers`, `alert_dismissals`, `notifications`,
puis `audit_log`.

À savoir :

- Les triggers sont désactivés pendant la restauration : le journal (`audit_log`) est restauré tel quel, sans
  nouvelles lignes parasites ni notifications en double.
- Les comptes de connexion (`auth.users`) ne font pas partie de la sauvegarde. Les médecins sont restaurés
  sans compte lié (`user_id` vide) : il faut recréer chaque compte depuis l'application (Gestion > Médecins).
- Les réglages (`settings`) et les vacances scolaires (`school_holidays`) du nouveau projet sont vidés puis
  remplacés par ceux de la sauvegarde (pas de doublons, même si le seed des vacances a été exécuté).

## Mettre à jour le classeur Excel (`scripts/exportWorkbook.mjs`)

Ce fichier est généré à partir de `src/lib/exportWorkbook.ts` de l'application. À refaire chaque fois que
cette partie de l'application change, depuis le dossier de l'application :

```
npx esbuild src/lib/exportWorkbook.ts --bundle --format=esm --platform=node --external:exceljs --outfile=../horaires-medecins-sauvegardes/scripts/exportWorkbook.mjs
```

Puis valider le fichier généré dans ce dépôt.

## Pour les développeurs

`npm ci` puis `npm test` (tests sans réseau). Pour exporter en local : définir `SUPABASE_URL` et
`SUPABASE_SERVICE_ROLE_KEY`, puis `node scripts/export.mjs`.
