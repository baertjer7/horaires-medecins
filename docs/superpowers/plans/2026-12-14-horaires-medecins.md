# Horaires médecins — plan de construction

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** construire la webapp de planning de l'équipe médicale décrite dans le document de conception : planning à 5 postes, remplissage assisté, échanges, congés/desiderata, statistiques d'équité réservées aux admins, clôture, impression, journal et sauvegarde quotidienne.

**Architecture :** application monopage React (TypeScript) servie en statique par GitHub Pages, données et comptes dans Supabase (Postgres + Auth + une Edge Function). Toute la logique métier de calcul (fériés, pénibilité, statistiques, alertes, suggestions) vit dans `src/domain/`, en fonctions pures testées. Les droits sont appliqués côté base (Row Level Security) ; les opérations à plusieurs étapes (échanges) passent par des fonctions SQL atomiques. Le journal est alimenté par des triggers Postgres.

**Tech Stack :** Vite 6, React 19, TypeScript strict, React Router (HashRouter, pour GitHub Pages), Tailwind CSS 4, vite-plugin-pwa, @supabase/supabase-js 2, Vitest + Testing Library, `pg` (tests de base contre Postgres 16 local), ExcelJS (exports), GitHub Actions.

**Spec :** `docs/superpowers/specs/2026-12-14-horaires-medecins-design.md`

## Global Constraints

- Interface entièrement en **français**. Rôles affichés : « utilisateur », « admin 1 », « admin 2 ». Valeurs en base : `utilisateur`, `admin1`, `admin2`.
- **Aucun lien**, nom, code ou ressource partagé avec l'app de protocoles MUG/SMUR.
- Postes : `J1` jour 12 h, `J2` jour 12 h, `J3` jour 9 h, `N1` nuit 12 h, `N2` nuit 12 h. La nuit d'une date D commence le soir de D. Durées modifiables dans les réglages.
- Week-end = N du vendredi, J et N du samedi, J et N du dimanche.
- Fériés = 1/1, lundi de Pâques, 1/5, Ascension, lundi de Pentecôte, 21/7, 15/8, 1/11, 11/11, 25/12, **24/12, 31/12** ; jour et nuit de la date. Ajouts/retraits par réglage.
- Coefficients de pénibilité par défaut (on prend le plus élevé applicable) : férié 2,0 ; week-end 1,5 ; lundi jour 1,3 ; vendredi jour 1,2 ; nuit lun→jeu 1,2 ; mercredi jour 1,1 ; mardi/jeudi jour 1,0.
- Toutes les statistiques en **heures prestées**, au prorata des heures du médecin lui-même ; pourcentages en grand, absolu en petit ; la ligne groupe n'affiche que les %.
- **L'app ne refuse jamais** une attribution ni un échange pour conflit : elle pose une alerte.
- Statistiques, mois `preparation`, desiderata des autres, demandes de congé en attente/refusées des autres : **jamais lisibles** par un `utilisateur` (RLS).
- Médecins extérieurs (`is_external = true`) : pas de login, pas d'échanges, **exclus des statistiques et des moyennes**.
- Rien n'est supprimé physiquement (sauf desiderata retirés pendant une campagne ouverte, tracés au journal) ; un départ coupe le login, garde l'historique.
- Mobile d'abord ; la grille de remplissage est conçue pour grand écran (≥ 1024 px).
- **Style** : minimaliste, esprit Apple — police système (`-apple-system, BlinkMacSystemFont, "SF Pro", system-ui`), fonds blancs / gris très clair (mode sombre suivi automatiquement), coins arrondis, ombres légères, aucune bordure lourde, navigation : onglets en bas (barre latérale ≥ 1024 px) — Planning, Échanges, Mes congés pour tous, + Gestion pour les admins. **Pas de cloche** : les notifications sont des pastilles rouges chiffrées sur l'onglet concerné (Échanges : demandes reçues/conclues ; Mes congés : décisions, campagnes ouvertes ; Gestion : alertes à traiter). Gestion = une liste simple façon Réglages iOS : Statistiques, Congés et campagnes, Alertes (pastille), Médecins, Réglages, Journal et export. Le remplissage se fait **dans l'écran Planning** via un bouton « Modifier » (admins) en haut à droite ; l'impression via une icône de partage en haut à droite. Aucun sous-menu au-delà de la liste Gestion.
- **Grille du mois** : 3 colonnes « Poste 1 » (jour J1 · nuit N1), « Poste 2 » (jour J2 · nuit N2), « 9 h » (J3), une ligne par jour, défilement vertical uniquement, même disposition sur téléphone et Mac. Nom de famille en entier (`short_name`, unique), police réduite automatiquement pour tenir dans la case. Toucher une case ajoute ce médecin à la mise en couleur (0 à tous simultanément) ; re-toucher le retire ; par défaut, le médecin connecté est coloré.
- **Thème dans le code** : toutes les valeurs visuelles (palette des médecins, polices, espacements, rayons) dans `src/theme.css` (variables CSS) ; aucune préférence d'affichage dans l'app. La couleur d'un médecin est attribuée automatiquement à la création (première teinte libre de la palette de 16), modifiable par un admin.
- Pas d'e-mail de notification ; notifications dans l'app uniquement.

## Review Focus

1. **Deux médecins acceptent en même temps la même cession à la cantonade** → un seul l'obtient, l'autre reçoit « Ce poste a déjà été repris ». Test : Task 14, `take_cession concurrente`.
2. **Un échange accepté alors que le poste a changé de titulaire entre-temps** (admin ou autre échange) → l'échange n'est pas appliqué, la demande passe `caduque`. Test : Task 14, `demande caduque`.
3. **Médecin parti en cours d'année** → il reste dans les statistiques des mois où il était actif, sa moyenne par mois divise par ses mois actifs, il n'apparaît plus dans les candidats après sa date de départ. Tests : Task 6 `mois actifs`, Task 8 `exclut les médecins partis`.
4. **Frontières d'année et de mois** → la nuit du 31/12 est fériée et compte en décembre ; un congé du 28/12 au 3/1 compte 4 jours sur l'année N et 3 sur N+1 ; la nuit du vendredi 31 janvier compte en janvier. Tests : Task 4 `frontières`, Task 9 `congé à cheval sur deux années`.
5. **Médecin sans aucune heure sur la période** (nouvel arrivant, long congé) → ses % affichent « — », pas `NaN`, et il est exclu de la moyenne du groupe. Test : Task 6 `zéro heure`.

---

## Structure des fichiers

```
horaires-medecins/
  index.html, vite.config.ts, tsconfig.json, package.json
  .github/workflows/ci.yml            # tests à chaque push
  .github/workflows/deploy.yml        # build + GitHub Pages
  docs/MISE-EN-LIGNE.md               # guide pas à pas pour l'utilisateur
  supabase/
    migrations/0001_socle.sql         # doctors, months, assignments, settings, audit, RLS
    migrations/0002_echanges.sql      # exchange_requests, exchange_offers, notifications, RPC
    migrations/0003_conges.sql        # campaigns, leave_requests, desiderata, school_holidays
    migrations/0004_alertes.sql       # alert_dismissals
    seed/vacances_scolaires.sql       # Flandre 2025-2026 → 2027-2028
    functions/admin-users/index.ts    # création / suppression login / reset mot de passe
    tests/shim.sql                    # schéma auth minimal pour Postgres local
  scripts/db-test.sh                  # démarre un Postgres local jetable + applique shim + migrations
  src/
    main.tsx, App.tsx, routes.tsx
    lib/supabase.ts
    lib/api/{doctors,planning,months,exchanges,leave,alerts,settings,notifications,journal}.ts
    domain/{types,calendar,penibilite,stats,alerts,suggest,leaveStats,format}.ts
    auth/{AuthProvider,LoginPage,ChangePasswordPage,RequireRole}.tsx
    features/planning/{PlanningPage,MonthGrid,PrintPage}.tsx
    features/fill/{FillMode,CandidatePanel}.tsx   # mode « Modifier » de l'écran Planning
    features/exchanges/{ExchangesPage,NewRequestDialog}.tsx
    features/leave/{MyCalendarPage,CampaignsPage,LeaveValidationPage}.tsx
    features/stats/{StatsPage,EquityTable,LeaveStatsTable,DoctorSheet,UpcomingHolidays}.tsx
    features/admin/{ManagePage,DoctorsPage,SettingsPage,AlertsPage,JournalPage,ExportButton}.tsx
    features/notifications/useBadges.ts
  tests/db/*.test.ts                  # tests SQL/RLS via pg
  src/**/*.test.ts(x)                 # tests domaine et composants
```

Dépôt séparé `horaires-medecins-sauvegardes` : `.github/workflows/sauvegarde.yml`, `scripts/export.mjs`, `package.json`.

---

## Phase A — Fondations

### Task 1 : Squelette de l'app et CI

**Files :**
- Create : `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/main.tsx`, `src/App.tsx`, `src/routes.tsx`, `src/index.css`, `.github/workflows/ci.yml`, `.gitignore`, `README.md`
- Test : `src/App.test.tsx`

**Interfaces :**
- Produces : scripts npm `dev`, `build`, `test` (vitest run, hors `tests/db`), `test:db` (vitest run `tests/db`, voir Task 2), `typecheck` ; `HashRouter` dans `App.tsx` ; `base: './'` dans Vite.

- [ ] **Step 1 :** `npm create vite@latest . -- --template react-ts`, puis ajouter `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`, `react-router-dom`, `tailwindcss`, `@tailwindcss/vite`, `vite-plugin-pwa`. Manifest PWA : nom « Horaires médecins », langue `fr`, `display: standalone`, icônes neutres générées (pas celles du dépôt MUG).
- [ ] **Step 2 : test qui échoue** — `App.test.tsx` : `render(<App/>)` sans session affiche le texte « Connexion ».
- [ ] **Step 3 :** lancer `npm test` → FAIL.
- [ ] **Step 4 :** `App` rend un `HashRouter` avec une route `/connexion` affichant un titre « Connexion » (placeholder remplacé en Task 10) et redirige `/` vers `/connexion`.
- [ ] **Step 5 :** `npm test && npm run typecheck && npm run build` → tout passe.
- [ ] **Step 6 :** `ci.yml` : sur push, `npm ci`, `npm run typecheck`, `npm test`, `npm run test:db` (le job installe `postgresql-16` via apt ; ajouté au Step de la Task 2 si le script n'existe pas encore).
- [ ] **Step 7 :** commit `Squelette de l'app`.

### Task 2 : Banc de test de la base locale

**Files :**
- Create : `scripts/db-test.sh`, `supabase/tests/shim.sql`, `tests/db/helpers.ts`, `tests/db/smoke.test.ts`, `vitest.db.config.ts`

**Interfaces :**
- Produces (dans `tests/db/helpers.ts`) :
  - `resetDb(): Promise<void>` — recrée la base `horaires_test`, applique `shim.sql` puis toutes les `supabase/migrations/*.sql` dans l'ordre, puis `supabase/seed/*.sql`.
  - `createDoctor(opts: { name: string; role?: 'utilisateur'|'admin1'|'admin2'; external?: boolean; startDate?: string; endDate?: string }): Promise<{ doctorId: string; userId: string | null }>` — insère `auth.users` (sauf externe) et `public.doctors`.
  - `asUser<T>(userId: string | null, fn: (c: pg.ClientBase) => Promise<T>): Promise<T>` — dans une transaction : `set local role authenticated` et `set local request.jwt.claims = '{"sub":"<userId>","role":"authenticated"}'` ; `null` = `anon`.
  - `asService<T>(fn)` — rôle propriétaire, contourne RLS.
- `shim.sql` crée : schéma `auth`, table `auth.users(id uuid pk, email text)`, fonction `auth.uid()` qui lit `current_setting('request.jwt.claims', true)::jsonb->>'sub'`, rôles `anon`, `authenticated`, `service_role` s'ils n'existent pas. Ces objets existent déjà dans Supabase : le shim ne sert qu'aux tests.

- [ ] **Step 1 :** `scripts/db-test.sh` démarre un cluster Postgres 16 jetable (`initdb` dans `$TMPDIR/pg-horaires`, `pg_ctl -o "-p 54329 -k $TMPDIR" start`) s'il ne tourne pas ; exporte `DATABASE_URL`. `npm run test:db` = `bash scripts/db-test.sh && vitest run -c vitest.db.config.ts` (tests séquentiels : `fileParallelism: false`).
- [ ] **Step 2 : test** `smoke.test.ts` : après `resetDb()`, `asUser(u, c => c.query('select auth.uid()'))` renvoie `u`.
- [ ] **Step 3 :** `npm run test:db` → PASS.
- [ ] **Step 4 :** commit `Banc de test Postgres local`.

### Task 3 : Migration socle (médecins, mois, postes, réglages, journal, RLS)

**Files :**
- Create : `supabase/migrations/0001_socle.sql`
- Test : `tests/db/socle.test.ts`

**Interfaces :**
- Produces (tables, schéma `public`) :
  - `doctors(id uuid pk default gen_random_uuid(), user_id uuid unique null references auth.users on delete set null, display_name text not null, short_name text not null unique check (char_length(short_name) between 1 and 30), color text not null, email text null, role text not null default 'utilisateur' check (role in ('utilisateur','admin1','admin2')), is_external bool not null default false, fixed_days bool not null default false, start_date date not null default current_date, end_date date null, must_change_password bool not null default true, created_at timestamptz default now())`
  - `months(year int, month int check 1..12, status text not null default 'preparation' check (status in ('preparation','publie','cloture')), closed_at timestamptz, corrected_after_close bool not null default false, primary key(year, month))`
  - `assignments(id uuid pk, date date not null, post text not null check (post in ('J1','J2','J3','N1','N2')), doctor_id uuid null references doctors, updated_at timestamptz default now(), unique(date, post))`
  - `settings(key text pk, value jsonb not null)` — clés initiales : `post_hours` `{"J1":12,"J2":12,"J3":9,"N1":12,"N2":12}`, `coefficients` `{"ferie":2.0,"weekend":1.5,"lundi":1.3,"vendredi":1.2,"nuit_semaine":1.2,"mercredi":1.1,"mardi":1.0,"jeudi":1.0}`, `holiday_overrides` `{"added":[],"removed":[]}` (dates ISO), `thresholds` `{"pct_orange":3,"pct_rouge":6,"pen_orange":0.05,"pen_rouge":0.10}`.
  - `audit_log(id bigserial pk, at timestamptz default now(), actor uuid null, table_name text, row_id text, action text check in ('INSERT','UPDATE','DELETE'), before jsonb, after jsonb)`
  - `mark_password_changed() returns void` `security definer` : met `must_change_password = false` sur la ligne de l'appelant uniquement (test : un utilisateur ne peut modifier aucune autre colonne de `doctors`).
  - Fonctions : `current_doctor_id() returns uuid` (doctor dont `user_id = auth.uid()`), `is_admin() returns bool` (role in admin1/admin2), toutes deux `security definer stable`.
  - Trigger générique `audit_row()` attaché à toutes les tables métier (ici et dans les migrations suivantes) ; `actor = auth.uid()`.
  - Trigger `assignments_month_guard` : si le mois de `date` est `cloture` → mettre `months.corrected_after_close = true` (ne bloque pas) ; si la ligne `months` n'existe pas, la créer en `preparation`.
- RLS :
  - `doctors` : lecture pour tout `authenticated` ; écriture admin.
  - `months` : lecture tous ; écriture admin.
  - `assignments` : lecture admin, ou utilisateur si le mois est `publie` ou `cloture` ; écriture admin (les utilisateurs passent par les RPC de la Task 14).
  - `settings` : lecture tous ; écriture admin.
  - `audit_log` : lecture admin ; aucune écriture directe (triggers `security definer`).

- [ ] **Step 1 : tests qui échouent** (`socle.test.ts`) :
  - `un utilisateur ne voit pas les postes d'un mois en préparation` : admin insère un poste en janvier 2027 (`preparation`) ; `asUser(user)` → `select count(*) from assignments` = 0 ; après `update months set status='publie'`, = 1.
  - `un utilisateur ne peut pas écrire un poste` : insert via `asUser(user)` lève une erreur RLS.
  - `chaque modification est journalisée` : admin change `doctor_id` d'un poste → une ligne `audit_log` `UPDATE` avec `before->>'doctor_id'` et `after->>'doctor_id'` corrects et `actor` = user id de l'admin.
  - `correction après clôture` : mois `cloture`, admin modifie un poste → la modification passe et `months.corrected_after_close = true`.
  - `un utilisateur ne lit pas le journal` : `select count(*) from audit_log` via utilisateur = 0.
- [ ] **Step 2 :** `npm run test:db` → FAIL (tables absentes).
- [ ] **Step 3 :** écrire `0001_socle.sql`.
- [ ] **Step 4 :** `npm run test:db` → PASS.
- [ ] **Step 5 :** commit `Schéma socle, RLS et journal`.

---

## Phase B — Logique métier (fonctions pures, `src/domain/`)

### Task 4 : Types, calendrier, fériés, classification des postes

**Files :**
- Create : `src/domain/types.ts`, `src/domain/calendar.ts`
- Test : `src/domain/calendar.test.ts`

**Interfaces :**
- Produces (`types.ts`) :
  - `type PostCode = 'J1'|'J2'|'J3'|'N1'|'N2'`, `type Part = 'jour'|'nuit'`, `type IsoDate = string` (`YYYY-MM-DD`)
  - `interface Doctor { id: string; displayName: string; shortName: string; color: string; role: 'utilisateur'|'admin1'|'admin2'; isExternal: boolean; fixedDays: boolean; startDate: IsoDate; endDate: IsoDate | null }`
  - `interface Assignment { id: string; date: IsoDate; post: PostCode; doctorId: string | null }`
  - `interface Settings { postHours: Record<PostCode, number>; coefficients: Coefficients; holidayOverrides: { added: IsoDate[]; removed: IsoDate[] }; thresholds: Thresholds }` (+ `Coefficients`, `Thresholds` reprenant les clés de la Task 3) ; `DEFAULT_SETTINGS` avec les valeurs de la Task 3.
  - `interface LeaveRequest { id: string; doctorId: string; startDate: IsoDate; endDate: IsoDate; status: 'en_attente'|'valide'|'refuse'|'annule' }`
  - `interface Desideratum { doctorId: string; date: IsoDate; part: Part }`
  - `interface SchoolHoliday { label: string; startDate: IsoDate; endDate: IsoDate }`
- Produces (`calendar.ts`) :
  - `easterSunday(year: number): IsoDate` (algorithme grégorien anonyme / Meeus)
  - `belgianHolidays(year: number, overrides: Settings['holidayOverrides']): Map<IsoDate, string>` — libellés français (« Noël », « Réveillon de Noël », « Lundi de Pâques »…)
  - `partOf(post: PostCode): Part`
  - `weekday(date: IsoDate): 1..7` (1 = lundi), calculé en UTC pour éviter les décalages de fuseau
  - `isWeekendPost(date, post): boolean`
  - `isHolidayPost(date, post, holidays: Map<IsoDate,string>): boolean`
  - `postHours(post, settings): number`
  - `datesOfMonth(year, month): IsoDate[]`, `addDays(date, n): IsoDate`

- [ ] **Step 1 : tests qui échouent** :
  - `easterSunday` : 2026 → `2026-04-05`, 2027 → `2027-03-28`, 2028 → `2028-04-16`.
  - `belgianHolidays(2027)` contient exactement 12 dates dont `2027-03-29` (lundi de Pâques), `2027-05-06` (Ascension), `2027-05-17` (Pentecôte), `2027-12-24`, `2027-12-31` ; avec `removed: ['2027-12-24']` → 11 ; avec `added: ['2027-07-11']` → contient `2027-07-11`.
  - `isWeekendPost` : vendredi `2027-01-08` N1 → true, J1 → false ; samedi J3 → true ; dimanche `2027-01-10` N2 → true ; lundi `2027-01-11` J1 → false.
  - `frontières` : `isHolidayPost('2027-12-31','N1')` → true ; `isWeekendPost('2027-01-29','N2')` (vendredi) → true et la date reste en janvier.
- [ ] **Step 2 :** `npm test` → FAIL.
- [ ] **Step 3 :** implémenter `types.ts` et `calendar.ts`.
- [ ] **Step 4 :** `npm test` → PASS.
- [ ] **Step 5 :** commit `Calendrier, fériés belges, classification des postes`.

### Task 5 : Pénibilité

**Files :** Create `src/domain/penibilite.ts` ; Test `src/domain/penibilite.test.ts`

**Interfaces :**
- Consumes : Task 4.
- Produces : `coefficientFor(date: IsoDate, post: PostCode, holidays: Map<IsoDate,string>, coeffs: Coefficients): number` — maximum des coefficients applicables (férié, week-end, puis nuit lun→jeu ou jour selon le jour).

- [ ] **Step 1 : tests** : mardi J1 → 1.0 ; mercredi J3 → 1.1 ; lundi J2 → 1.3 ; vendredi J1 → 1.2 ; vendredi N1 → 1.5 ; mardi N1 → 1.2 ; samedi J1 → 1.5 ; lundi de Pâques J1 → 2.0 ; `2027-12-24` N2 (vendredi) → 2.0 ; coefficient `lundi` modifié à 1.4 → lundi J1 → 1.4.
- [ ] **Step 2 :** FAIL. **Step 3 :** implémenter. **Step 4 :** PASS. **Step 5 :** commit `Score de pénibilité`.

### Task 6 : Statistiques d'équité

**Files :** Create `src/domain/stats.ts` ; Test `src/domain/stats.test.ts`

**Interfaces :**
- Consumes : Tasks 4, 5.
- Produces :
  - `interface Period { from: IsoDate; to: IsoDate }` (inclusif)
  - `interface DoctorMetrics { doctorId: string; totalHours: number; posts: number; nightHours: number; nightPosts: number; weekendHours: number; weekendPosts: number; holidayHours: number; holidayCount: number; penibilite: number | null; pctNight: number | null; pctWeekend: number | null; pctHoliday: number | null; activeMonths: number; monthlyAvgHours: number | null; monthlyAvgPosts: number | null; weekdayHours: Record<1|2|3|4|5|6|7, { jour: number; nuit: number }>; j3Hours: number }` — `holidayCount` = nombre de dates fériées distinctes prestées ; `pct*` en points de % (0–100) ; `null` si `totalHours = 0`.
  - `interface GroupMetrics { pctNight: number|null; pctWeekend: number|null; pctHoliday: number|null; penibilite: number|null; monthlyAvgHours: number|null }` — moyenne **non pondérée** des médecins ayant `totalHours > 0`, hors externes.
  - `computeEquity(input: { assignments: Assignment[]; doctors: Doctor[]; settings: Settings; period: Period }): { rows: DoctorMetrics[]; group: GroupMetrics }` — n'inclut que les médecins non externes actifs au moins un jour dans la période ; les postes hors période ou sans médecin sont ignorés.
  - `activeMonthsIn(doctor: Doctor, period: Period): number` — nombre de mois calendaires de la période qui chevauchent [startDate, endDate ?? ∞].
  - `samePeriodLastYear(p: Period): Period` (29/02 → 28/02).
  - `deviationLevel(diff: number, kind: 'pct'|'pen', t: Thresholds): 'neutre'|'orange'|'rouge'` sur `|diff|`.

- [ ] **Step 1 : tests** :
  - `pourcentages au prorata` : médecin A fait 10 gardes de 24 h (J1+N1) en semaine de mardi à jeudi → `pctNight = 50`, `totalHours = 240`, `posts = 20`.
  - `J3 pèse 9 h` : B fait 2 samedis en J3 et 2 mardis en J1 → `weekendHours = 18`, `pctWeekend = 18/42*100`.
  - `externes exclus` : un externe avec des postes n'apparaît pas dans `rows` et ne modifie pas `group`.
  - `zéro heure` : C actif sans poste → `pctNight === null`, présent dans `rows`, exclu de `group`.
  - `mois actifs` : période 2027-01-01→2027-06-30, D parti le 2027-03-15 → `activeMonths = 3`, `monthlyAvgHours = totalHours/3`.
  - `samePeriodLastYear({from:'2028-01-01',to:'2028-02-29'})` → `{from:'2027-01-01',to:'2027-02-28'}`.
  - `deviationLevel(4,'pct',t)` → `orange` ; `(-7,'pct')` → `rouge` ; `(0.02,'pen')` → `neutre`.
- [ ] **Step 2 :** FAIL. **Step 3 :** implémenter. **Step 4 :** PASS. **Step 5 :** commit `Statistiques d'équité`.

### Task 7 : Détection des alertes

**Files :** Create `src/domain/alerts.ts` ; Test `src/domain/alerts.test.ts`

**Interfaces :**
- Consumes : Task 4.
- Produces :
  - `type AlertRule = 'double_jour'|'double_nuit'|'nuit_puis_jour'|'pendant_conge'|'desiderata'`
  - `interface Alert { rule: AlertRule; doctorId: string; date: IsoDate; assignmentIds: string[]; signature: string; message: string }` — `signature` = `${rule}|${doctorId}|${date}|${assignmentIds triés joints par ','}` ; `message` en français (« Nuit suivie d'un poste de jour le lendemain »…).
  - `detectAlerts(input: { assignments: Assignment[]; validatedLeaves: LeaveRequest[]; desiderata: Desideratum[] }): Alert[]`
  - `withoutDismissed(alerts: Alert[], dismissedSignatures: Set<string>): Alert[]`
- Règles : `double_jour` = ≥ 2 postes J* même médecin même date ; `double_nuit` = N1+N2 ; `nuit_puis_jour` = N* en D et J* en D+1 (date de l'alerte = D+1) ; `pendant_conge` = poste (J ou N) sur une date d'un congé `valide` ; `desiderata` = poste dont la partie correspond à un desiderata. J* + N* même date → aucune alerte.

- [ ] **Step 1 : tests** : J1+J3 même jour → une `double_jour` ; J1+N1 même jour → aucune ; N2 le 10 + J2 le 11 → `nuit_puis_jour` datée du 11 ; congé 5→7, N1 le 7 → `pendant_conge` ; desiderata `nuit` le 12 et J1 le 12 → aucune, N1 le 12 → `desiderata` ; signature stable quand on ré-exécute ; `withoutDismissed` retire l'alerte dont la signature est dans l'ensemble, mais une nouvelle attribution (autre `assignmentId`) produit une signature différente et réapparaît.
- [ ] **Step 2 :** FAIL. **Step 3 :** implémenter. **Step 4 :** PASS. **Step 5 :** commit `Détection des alertes`.

### Task 8 : Suggestions de remplissage et fériés à venir

**Files :** Create `src/domain/suggest.ts` ; Test `src/domain/suggest.test.ts`

**Interfaces :**
- Consumes : Tasks 4–7.
- Produces :
  - `type Indicator = 'pctWeekend'|'pctHoliday'|'pctNight'|'penibilite'`
  - `indicatorFor(date, post, holidays): Indicator` — férié > week-end > nuit > pénibilité.
  - `interface Candidate { doctorId: string; indicator: Indicator; before: number|null; after: number|null; group: number|null; onLeave: boolean; hasDesiderata: boolean; alreadyThatDay: boolean; lastYearSameHoliday: boolean; holidaysThisYear: number }`
  - `rankCandidates(input: { date: IsoDate; post: PostCode; assignments: Assignment[]; lastYearAssignments: Assignment[]; doctors: Doctor[]; validatedLeaves: LeaveRequest[]; desiderata: Desideratum[]; settings: Settings; yearPeriod: Period }): Candidate[]` — candidats = médecins non externes actifs à `date` (start ≤ date ≤ end) ; tri par `before - group` croissant (le plus « en retard » d'abord ; `null` en premier) ; les médecins en congé ou desiderata restent dans la liste, triés après les autres. Les externes sont proposés dans une liste séparée par l'UI, pas ici.
  - `upcomingHolidays(input: { from: IsoDate; months: number; assignments: Assignment[]; lastYearAssignments: Assignment[]; doctors: Doctor[]; settings: Settings; yearPeriod: Period }): Array<{ date: IsoDate; label: string; lastYearDoctorIds: string[]; holidaysThisYear: Record<string, number>; suggestedDoctorId: string | null }>`

- [ ] **Step 1 : tests** : un samedi → `indicator = 'pctWeekend'` et le médecin au plus faible % week-end est premier ; `after` > `before` pour un poste de week-end ; un médecin en congé validé ce jour est listé avec `onLeave = true` après les autres ; `exclut les médecins partis` (endDate antérieure) ; pour le 25/12 : `lastYearSameHoliday = true` pour celui qui l'a presté l'an dernier ; `upcomingHolidays` depuis le 2027-12-01 sur 1 mois liste 24/12, 25/12, 31/12 avec une suggestion.
- [ ] **Step 2 :** FAIL. **Step 3 :** implémenter. **Step 4 :** PASS. **Step 5 :** commit `Suggestions de remplissage`.

### Task 9 : Statistiques de congés

**Files :** Create `src/domain/leaveStats.ts` ; Test `src/domain/leaveStats.test.ts`

**Interfaces :**
- Produces :
  - `interface LeaveMetrics { doctorId: string; validatedDays: number; schoolHolidayDays: number; pctSchoolHoliday: number|null; refusedRequests: number; refusedInSchoolHoliday: number; ratioToGroup: number|null }`
  - `computeLeaveStats(input: { year: number; leaves: LeaveRequest[]; doctors: Doctor[]; schoolHolidays: SchoolHoliday[] }): { rows: LeaveMetrics[]; group: { validatedDays: number|null; pctSchoolHoliday: number|null; refusedRequests: number|null } }` — jours = jours calendaires des congés `valide` intersectés avec l'année ; une demande refusée compte dans l'année de sa `startDate` ; `refusedInSchoolHoliday` si elle chevauche des vacances scolaires ; externes exclus.

- [ ] **Step 1 : tests** : congé validé 2027-04-02→2027-04-10 avec Pâques 2027-03-29→2027-04-11 → `validatedDays = 9`, `schoolHolidayDays = 9` ; `congé à cheval sur deux années` 2027-12-28→2028-01-03 → 4 jours en 2027, 3 en 2028 ; 2 refus dont 1 en vacances → `refusedRequests = 2`, `refusedInSchoolHoliday = 1` ; `ratioToGroup` = jours / moyenne du groupe.
- [ ] **Step 2 :** FAIL. **Step 3 :** implémenter. **Step 4 :** PASS. **Step 5 :** commit `Statistiques de congés`.

---

## Phase C — Application

Convention pour toute la phase C : chaque `src/lib/api/*.ts` expose des fonctions `async` qui appellent `supabase` et convertissent snake_case → les types de `domain/types.ts`. Les composants n'appellent jamais `supabase` directement : les tests de composants mockent le module `lib/api/*` avec `vi.mock`.

### Task 10 : Connexion, rôles, changement de mot de passe

**Files :**
- Create : `src/lib/supabase.ts`, `src/lib/api/doctors.ts`, `src/auth/AuthProvider.tsx`, `src/auth/LoginPage.tsx`, `src/auth/ChangePasswordPage.tsx`, `src/auth/RequireRole.tsx`, `src/components/Layout.tsx`
- Modify : `src/App.tsx`, `src/routes.tsx`
- Test : `src/auth/auth.test.tsx`

**Interfaces :**
- Produces :
  - `supabase` client créé depuis `import.meta.env.VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`.
  - `getMyDoctor(): Promise<Doctor & { mustChangePassword: boolean } | null>`, `listDoctors(): Promise<Doctor[]>`.
  - `useAuth(): { doctor: Doctor | null; isAdmin: boolean; loading: boolean; signIn(email, password): Promise<string | null /* message d'erreur fr */>; signOut(): Promise<void> }`
  - `<RequireRole admin>` redirige un utilisateur vers `/planning`.
  - Routes : `/connexion`, `/mot-de-passe`, `/planning`, `/echanges`, `/mes-conges`, `/imprimer/:year/:month`, et admin : `/gestion` (liste) puis `/gestion/statistiques`, `/gestion/conges` (campagnes + validation), `/gestion/alertes`, `/gestion/medecins`, `/gestion/reglages`, `/gestion/journal`.
  - `Layout` : onglets en bas sur mobile, barre latérale ≥ 1024 px ; onglet « Gestion » seulement pour les admins ; chaque onglet accepte une pastille chiffrée (`badge?: number`).
- [ ] **Step 1 : tests** : mauvais identifiants → « E-mail ou mot de passe incorrect » ; `mustChangePassword = true` → redirection `/mot-de-passe` ; un utilisateur qui ouvre `/statistiques` est redirigé vers `/planning` ; un admin voit l'onglet « Gestion », un utilisateur non.
- [ ] **Step 2 :** FAIL. **Step 3 :** implémenter (changement de mot de passe : `supabase.auth.updateUser({ password })` puis `rpc('mark_password_changed')`).
- [ ] **Step 4 :** PASS. **Step 5 :** commit `Connexion et rôles`.

### Task 11 : Gestion des médecins et des logins

**Files :**
- Create : `supabase/functions/admin-users/index.ts`, `src/features/admin/DoctorsPage.tsx`
- Modify : `src/lib/api/doctors.ts`
- Test : `src/features/admin/DoctorsPage.test.tsx`, `supabase/functions/admin-users/logic.test.ts` (logique extraite dans `supabase/functions/admin-users/logic.ts`)

**Interfaces :**
- Edge Function `admin-users` (POST JSON), vérifie que l'appelant (JWT) est un admin via `doctors`, utilise la clé service :
  - `{ action: 'create', displayName, shortName, color, email, role, startDate, tempPassword }` → `auth.admin.createUser({ email, password, email_confirm: true })` + insert `doctors` (`must_change_password = true`) → `{ doctorId }`
  - `{ action: 'create_external', displayName, shortName, color, startDate }` → insert `doctors` avec `is_external = true`, sans user
  - `{ action: 'remove_login', doctorId, endDate }` → `auth.admin.deleteUser(userId)` (le FK passe `user_id` à null), `end_date = endDate`
  - `{ action: 'reset_password', doctorId, tempPassword }` → `updateUserById` + `must_change_password = true`
  - Toute autre action ou appelant non admin → 403 `{ error: 'Accès réservé aux admins' }`.
- `logic.ts` : `validateRequest(body: unknown): { ok: true; req: AdminRequest } | { ok: false; error: string }` (mot de passe provisoire ≥ 8 caractères, e-mail valide, rôle autorisé).
- Client : `createDoctor`, `createExternal`, `removeLogin`, `resetPassword`, `updateDoctor(id, { displayName, shortName, color, role, fixedDays })` (ce dernier en update direct, RLS admin).
- `DoctorsPage` : liste (actifs, extérieurs, partis), bouton « Nouveau médecin » (formulaire prénom et nom, nom d'affichage pré-rempli avec le nom de famille et refusé s'il existe déjà — « Ce nom est déjà utilisé, ajoutez une initiale » —, couleur attribuée automatiquement, e-mail, rôle, date d'arrivée, mot de passe provisoire généré et affiché une fois à copier), « Supprimer le login » (confirmation, date de départ), « Réinitialiser le mot de passe », case « jours fixes ».
- [ ] **Step 1 : tests** : `validateRequest` refuse un mot de passe de 6 caractères et un rôle `superadmin` ; `DoctorsPage` affiche le mot de passe provisoire après création ; « Supprimer le login » demande une confirmation et appelle `removeLogin` avec la date choisie.
- [ ] **Step 2 :** FAIL. **Step 3 :** implémenter. **Step 4 :** PASS. **Step 5 :** commit `Gestion des médecins et logins`.

### Task 12 : Vue planning

**Files :**
- Create : `src/lib/api/planning.ts`, `src/lib/api/months.ts`, `src/lib/api/settings.ts`, `src/features/planning/PlanningPage.tsx`, `src/features/planning/MonthGrid.tsx`
- Test : `src/features/planning/PlanningPage.test.tsx`

**Interfaces :**
- Produces :
  - `getAssignments(from: IsoDate, to: IsoDate): Promise<Assignment[]>`, `setAssignment(date, post, doctorId | null): Promise<void>` (upsert, admin)
  - `getMonth(year, month): Promise<{ status: 'preparation'|'publie'|'cloture'; correctedAfterClose: boolean; closedAt: string|null }>` (renvoie `preparation` si absent), `setMonthStatus(year, month, status)`
  - `getSettings(): Promise<Settings>` (fusion avec `DEFAULT_SETTINGS`), `saveSettings(partial)`
  - Les congés validés ne sont pas encore disponibles (table créée en Task 16) : `MonthGrid` les reçoit en prop `leaves`, `[]` par défaut ; la Task 17 branche les vraies données.
  - `MonthGrid` props : `{ year; month; assignments; doctors; leaves?: LeaveRequest[]; alerts?: Alert[]; highlighted?: Set<string>; onPostClick?(a: Assignment | {date; post}): void; dense?: boolean }`
- Comportement : navigation mois précédent/suivant (glisser ou flèches discrètes dans l'en-tête) ; statut du mois en petit sous le titre (« En préparation », « Publié », « Clôturé », « Corrigé après clôture ») ; grille à 3 colonnes (Poste 1 jour·nuit, Poste 2 jour·nuit, 9 h) avec en-tête collant au défilement ; noms de famille, police auto-réduite (`font-size` calculé pour tenir dans la case, minimum 9 px) ; week-ends et fériés légèrement teintés ; ligne fine « En congé : … » sous la date quand il y en a ; point d'exclamation coloré (`aria-label="Alerte à contrôler"`) dans la case concernée. Mise en couleur : état `highlighted: Set<doctorId>` (défaut = { médecin connecté }) ; toucher une case bascule ce médecin dans l'ensemble ; une petite barre en bas liste les médecins colorés (pastille de couleur + nom) avec « Tout effacer ». Sur ses propres postes, un second toucher (ou appui long) ouvre l'action « Échanger / Céder » (Task 15).
- [ ] **Step 1 : tests** (api mockée) : une ligne par jour avec 3 colonnes et les sous-cases jour/nuit dans les deux premières, noms de famille affichés ; à l'ouverture, les cases du médecin connecté portent sa couleur ; toucher une case de Bernard ajoute toutes ses cases dans sa couleur sans effacer celles du médecin connecté ; re-toucher Bernard retire uniquement les siennes ; un poste avec alerte affiche le point d'exclamation ; un utilisateur sur un mois `preparation` voit « Ce mois n'est pas encore publié ».
- [ ] **Step 2 :** FAIL. **Step 3 :** implémenter. **Step 4 :** PASS. **Step 5 :** commit `Vue planning`.

### Task 13 : Remplissage assisté (mode « Modifier » du Planning) et cycle de vie du mois

**Files :**
- Create : `src/features/fill/FillMode.tsx`, `src/features/fill/CandidatePanel.tsx`
- Modify : `src/features/planning/PlanningPage.tsx` (bouton « Modifier » / « Terminé » en haut à droite, admins uniquement)
- Test : `src/features/fill/FillMode.test.tsx`

**Interfaces :**
- Consumes : `rankCandidates`, `upcomingHolidays` (Task 8), `computeEquity` (Task 6), `detectAlerts` (Task 7), api Task 12.
- Comportement :
  - En mode « Modifier », la même grille que le Planning ; toucher une case (vide ou non) → `CandidatePanel` à droite (≥ 1024 px) ou en feuille basse (mobile).
  - `CandidatePanel` : par candidat, « Dr B — week-end 17 % → 19 % (groupe 20 %) » ; badges « En congé », « Desiderata », « Déjà de garde ce jour », « A fait ce férié l'an dernier », « N fériés cette année » ; section « Médecins extérieurs » ; bouton « Laisser vide ». Choisir un médecin en congé ou desiderata est permis.
  - Les statistiques sont recalculées en mémoire après chaque attribution (pas de rechargement).
  - En mode « Modifier », en haut du mois : « Publier le mois » (`preparation`→`publie`), « Clôturer le mois » (`publie`→`cloture`, confirmation « Le mois sera figé… »), « Repasser en préparation » (`publie`→`preparation`, seulement si aucun échange conclu sur ce mois).
  - Encadré repliable « Fériés à venir » (`upcomingHolidays` sur 3 mois), visible en mode « Modifier » uniquement.
  - Hors mode « Modifier », toucher une case garde son rôle de mise en couleur (Task 12).
- [ ] **Step 1 : tests** : un utilisateur ne voit pas le bouton « Modifier » ; en mode « Modifier », toucher un samedi vide → panel classé par % week-end avec le texte de projection ; choisir un médecin en congé crée l'attribution (`setAssignment` appelé) et l'alerte apparaît ; « Clôturer le mois » demande confirmation puis appelle `setMonthStatus(...,'cloture')`.
- [ ] **Step 2 :** FAIL. **Step 3 :** implémenter. **Step 4 :** PASS. **Step 5 :** commit `Remplissage assisté`.

### Task 14 : Échanges et notifications — base de données

**Files :**
- Create : `supabase/migrations/0002_echanges.sql`
- Test : `tests/db/echanges.test.ts`

**Interfaces :**
- Tables :
  - `exchange_requests(id uuid pk, kind text check in ('echange','cession'), mode text check in ('cible','cantonade'), requester_id uuid references doctors, assignment_id uuid references assignments, target_doctor_id uuid null, target_assignment_id uuid null, status text check in ('ouverte','conclue','refusee','retiree','caduque','annulee') default 'ouverte', created_at, concluded_at, taker_id uuid null, taken_assignment_id uuid null)`
  - `exchange_offers(id uuid pk, request_id uuid, offerer_id uuid, offered_assignment_id uuid, status text check in ('proposee','retenue','ecartee','retiree') default 'proposee', created_at)`
  - `notifications(id uuid pk, doctor_id uuid, kind text, message text, link text null, created_at, read_at timestamptz null)` ; RLS : chacun lit/maj (`read_at`) ses notifications ; insert uniquement par fonctions `security definer`.
  - RLS `exchange_requests`/`exchange_offers` : lecture par tout `authenticated` pour les demandes `ouverte` en `cantonade`, sinon par le demandeur, la cible, l'offrant et les admins ; aucune écriture directe hors RPC.
- RPC (`security definer`, chacune vérifie `current_doctor_id()`, verrouille les lignes `assignments` concernées `for update`, vérifie que le mois est `publie`, que la date du poste est ≥ aujourd'hui, et que le titulaire n'a pas changé — sinon passe la demande en `caduque` et lève `'caduque'`) :
  - `create_exchange_request(p_assignment_id uuid, p_kind text, p_mode text, p_target_doctor_id uuid default null, p_target_assignment_id uuid default null) returns uuid` — le poste doit appartenir à l'appelant ; notifie la cible (ou tous les médecins actifs non externes si cantonade).
  - `respond_exchange_request(p_request_id uuid, p_accept bool) returns void` — par la cible d'une demande `cible` ; si accept : échange (`echange`) ou transfert (`cession`) des `doctor_id`, statut `conclue`.
  - `offer_on_request(p_request_id uuid, p_offered_assignment_id uuid) returns uuid` — échange à la cantonade.
  - `choose_offer(p_offer_id uuid) returns void` — par le demandeur ; applique l'échange, offre `retenue`, autres `ecartee`.
  - `take_cession(p_request_id uuid) returns void` — cession à la cantonade ; le premier gagne ; sinon lève `'deja_reprise'`.
  - `withdraw_exchange_request(p_request_id uuid) returns void`.
  - `admin_cancel_exchange(p_request_id uuid) returns void` — admin ; remet les `doctor_id` d'avant si les postes portent toujours ceux posés par l'échange, sinon lève `'modifie_depuis'` ; statut `annulee`.
  - Après chaque conclusion : notification aux deux médecins et à chaque admin (« Échange conclu : … »). Les échanges vers un médecin externe sont refusés par la RPC (les externes n'ont pas de login) — c'est un contrôle d'intégrité, pas un garde-fou métier.
  - Une demande devient aussi `caduque` quand un admin modifie l'un des postes concernés : trigger sur `assignments` qui passe en `caduque` les demandes `ouverte` liées dont le titulaire a changé.
- [ ] **Step 1 : tests** :
  - `échange ciblé` : A propose son samedi contre le mardi de B, B accepte → les `doctor_id` sont inversés, statut `conclue`, A et B ont une notification.
  - `cession ciblée refusée` : statut `refusee`, planning inchangé.
  - `échange à la cantonade` : C et D font une offre, A choisit celle de D → échange A↔D, offre de C `ecartee`.
  - `take_cession concurrente` : deux connexions `asUser(B)` et `asUser(C)` appellent `take_cession` en parallèle → une réussit, l'autre lève `deja_reprise`, le poste appartient à un seul.
  - `demande caduque` : A crée une demande, l'admin réattribue le poste à E, B accepte → erreur `caduque`, planning inchangé.
  - `aucun blocage pour conflit` : B accepte un poste qui lui fait deux jours le même jour → l'échange passe.
  - `mois clôturé` : `create_exchange_request` sur un mois `cloture` lève une erreur.
  - `annulation admin` : rétablit les titulaires d'avant.
  - `journal` : la conclusion produit des lignes `audit_log` sur `assignments`.
- [ ] **Step 2 :** FAIL. **Step 3 :** écrire la migration. **Step 4 :** PASS. **Step 5 :** commit `Échanges : base et RPC`.

### Task 15 : Échanges et notifications — interface

**Files :**
- Create : `src/lib/api/exchanges.ts`, `src/lib/api/notifications.ts`, `src/features/exchanges/ExchangesPage.tsx`, `src/features/exchanges/NewRequestDialog.tsx`, `src/features/notifications/useBadges.ts`
- Modify : `src/features/planning/PlanningPage.tsx` (second toucher / appui long sur un de ses postes → `NewRequestDialog`), `src/components/Layout.tsx` (pastilles)
- Test : `src/features/exchanges/exchanges.test.tsx`

**Interfaces :**
- api : une fonction par RPC de la Task 14 (`createExchangeRequest`, `respondExchangeRequest`, `offerOnRequest`, `chooseOffer`, `takeCession`, `withdrawExchangeRequest`, `adminCancelExchange`), `listMyExchanges()`, `listOpenBroadcasts()` ; erreurs `caduque` → « Ce poste a changé entre-temps, la demande n'est plus valable » ; `deja_reprise` → « Ce poste a déjà été repris ».
- `listNotifications()`, `markRead(kinds: string[])` ; `useBadges(): { echanges: number; conges: number; gestion: number }` — non-lues regroupées par onglet selon `kind` (`echange_*` → Échanges ; `conge_*`, `campagne_*` → Mes congés ; `gestion` = nombre d'alertes non retirées, admins) ; ouvrir un onglet marque ses notifications comme lues ; abonnement Supabase Realtime facultatif — sinon rafraîchissement toutes les 60 s et au retour au premier plan.
- `NewRequestDialog` : 2 choix (Échanger / Céder) × 2 choix (À un collègue / À tous) ; pour un échange ciblé, choisir le collègue puis l'un de ses postes futurs.
- `ExchangesPage` : onglets « Reçues », « Envoyées », « Ouvertes à tous » ; boutons Accepter / Refuser / Proposer un de mes postes / Reprendre / Retirer ; pour les admins, onglet « Historique » avec « Annuler ».
- [ ] **Step 1 : tests** : le dialogue n'affiche le choix du poste en retour que pour « Échanger » + « À un collègue » ; « Reprendre » sur une cession déjà reprise affiche « Ce poste a déjà été repris » ; l'onglet Échanges affiche une pastille « 2 » pour deux demandes reçues non lues, qui disparaît à l'ouverture de l'onglet.
- [ ] **Step 2 :** FAIL. **Step 3 :** implémenter. **Step 4 :** PASS. **Step 5 :** commit `Échanges : interface et notifications`.

### Task 16 : Congés, desiderata et campagnes — base de données

**Files :**
- Create : `supabase/migrations/0003_conges.sql`, `supabase/seed/vacances_scolaires.sql`
- Test : `tests/db/conges.test.ts`

**Interfaces :**
- Tables :
  - `campaigns(id uuid pk, kind text check in ('conges','desiderata'), first_month date, last_month date, deadline date, status text check in ('ouverte','verrouillee') default 'ouverte', created_at)` — `first_month`/`last_month` au 1er du mois.
  - `leave_requests(id uuid pk, doctor_id uuid, campaign_id uuid null, start_date date, end_date date check (end_date >= start_date), status text check in ('en_attente','valide','refuse','annule') default 'en_attente', admin_comment text null, decided_by uuid null, decided_at timestamptz null, created_at)`
  - `desiderata(id uuid pk, doctor_id uuid, campaign_id uuid, date date, part text check in ('jour','nuit'), unique(doctor_id, date, part))`
  - `school_holidays(id uuid pk, label text, start_date date, end_date date)`
- RLS :
  - `leave_requests` : un utilisateur lit les siennes (tous statuts) **et** celles des autres au statut `valide` uniquement ; il insère/supprime une demande `en_attente` pour lui-même seulement si une campagne `conges` `ouverte` couvre **toutes** les dates ; il ne peut pas changer `status`. Admin : tout.
  - `desiderata` : un utilisateur lit/écrit les siens, écriture seulement si une campagne `desiderata` `ouverte` couvre la date ; admin : tout ; un utilisateur ne lit jamais ceux des autres.
  - `campaigns`, `school_holidays` : lecture tous, écriture admin.
  - Notifications : trigger sur `leave_requests` (statut → `valide`/`refuse`) notifie le médecin ; trigger sur `campaigns` (insert) notifie tous les médecins actifs non externes ; trigger sur `months` (→ `publie`) notifie tous.
- Seed vacances scolaires flamandes (à vérifier sur onderwijs.vlaanderen.be avant mise en ligne ; modifiables dans les réglages) :
  - 2025-2026 : Noël 2025-12-22→2026-01-04 ; Carnaval 2026-02-16→2026-02-22 ; Pâques 2026-04-06→2026-04-19 ; Été 2026-07-01→2026-08-31
  - 2026-2027 : Toussaint 2026-11-02→2026-11-08 ; Noël 2026-12-21→2027-01-03 ; Carnaval 2027-02-08→2027-02-14 ; Pâques 2027-03-29→2027-04-11 ; Été 2027-07-01→2027-08-31
  - 2027-2028 : Toussaint 2027-11-01→2027-11-07 ; Noël 2027-12-27→2028-01-09 ; Carnaval 2028-02-28→2028-03-05 ; Pâques 2028-04-03→2028-04-16 ; Été 2028-07-01→2028-08-31
  - Toussaint 2025 (2025-10-27→2025-11-02) pour compléter 2025.
- [ ] **Step 1 : tests** :
  - `encodage hors campagne refusé` : insert de congé par un utilisateur sans campagne ouverte → erreur RLS ; après création d'une campagne ouverte couvrant le mois → OK ; après verrouillage → erreur.
  - `confidentialité` : B ne voit pas la demande `en_attente` ni `refuse` de A, voit son congé `valide` ; B ne voit aucun desiderata de A.
  - `l'utilisateur ne s'auto-valide pas` : `update leave_requests set status='valide'` par A → 0 ligne / erreur.
  - `notification de décision` : l'admin refuse → A a une notification.
  - `desiderata jour/nuit` : A peut encoder `jour` et `nuit` séparément sur la même date.
- [ ] **Step 2 :** FAIL. **Step 3 :** écrire la migration et le seed. **Step 4 :** PASS. **Step 5 :** commit `Congés, desiderata, campagnes : base`.

### Task 17 : Congés, desiderata et campagnes — interface

**Files :**
- Create : `src/lib/api/leave.ts`, `src/features/leave/MyCalendarPage.tsx`, `src/features/leave/CampaignsPage.tsx`, `src/features/leave/LeaveValidationPage.tsx`
- Modify : `PlanningPage`, `FillMode` (passent maintenant `leaves` et `desiderata` réels)
- Test : `src/features/leave/leave.test.tsx`

**Interfaces :**
- api : `getValidatedLeaves(from, to)`, `getMyLeaves()`, `getAllLeaves(from, to)` (admin), `requestLeave(start, end)`, `cancelLeaveRequest(id)`, `decideLeave(id, 'valide'|'refuse', comment?)`, `adminSetLeave(doctorId, start, end)`, `getMyDesiderata(from, to)`, `getAllDesiderata(from, to)` (admin), `toggleDesideratum(date, part)`, `listCampaigns()`, `createCampaign({ kind, firstMonth, lastMonth, deadline })`, `setCampaignStatus(id, status)`, `getSchoolHolidays()`.
- `MyCalendarPage` : calendrier mensuel ; couleurs : bleu = demande en attente, vert = congé validé, rouge barré = refusé, orange = desiderata (demi-case haute = jour, basse = nuit). Bandeau des campagnes ouvertes avec leur date limite. Toucher une date : si campagne congés ouverte → sélection d'une plage (début puis fin) et « Demander ce congé » ; si campagne desiderata ouverte → choix Jour / Nuit / Les deux / Retirer. Hors campagne : lecture seule avec message « Aucune campagne ouverte pour ce mois ».
- `CampaignsPage` (admin) : créer (type, mois de début et de fin, date limite), verrouiller, rouvrir.
- `LeaveValidationPage` (admin) : par mois, histogramme « absents par jour » (congés validés + demandes) ; liste des demandes avec, à côté du nom, `validatedDays`, `schoolHolidayDays`, `refusedRequests` (Task 9) ; boutons Valider / Refuser + commentaire.
- [ ] **Step 1 : tests** : sans campagne ouverte, toucher une date n'ouvre rien et affiche le message ; un congé validé apparaît en vert dans le calendrier des desiderata ; la page de validation affiche « 3 refus » à côté d'un médecin qui a 3 refus.
- [ ] **Step 2 :** FAIL. **Step 3 :** implémenter. **Step 4 :** PASS. **Step 5 :** commit `Congés et desiderata : interface`.

### Task 18 : Alertes à traiter

**Files :**
- Create : `supabase/migrations/0004_alertes.sql`, `src/lib/api/alerts.ts`, `src/features/admin/AlertsPage.tsx`
- Modify : `PlanningPage`, `FillMode` (filtrent les alertes retirées)
- Test : `tests/db/alertes.test.ts`, `src/features/admin/AlertsPage.test.tsx`

**Interfaces :**
- Table `alert_dismissals(signature text pk, rule text, doctor_id uuid, date date, comment text null, dismissed_by uuid, dismissed_at timestamptz default now())` ; RLS : lecture tous, écriture admin ; journalisée.
- `listDismissedSignatures(from, to): Promise<Set<string>>`, `dismissAlert(alert: Alert, comment?: string)`.
- Visibilité : chaque client calcule les alertes avec les données qu'il a le droit de lire. Un utilisateur voit donc les alertes de conflit et de congé validé de tous, et les alertes « desiderata » seulement pour lui-même (il ne lit pas les desiderata des autres). Les admins voient tout. *(Choix de construction cohérent avec la confidentialité des desiderata.)*
- `AlertsPage` : liste des alertes non retirées des mois `publie`/`preparation`/`cloture` des 12 derniers mois et à venir, groupées par mois ; bouton « Retirer » + commentaire facultatif ; lien vers la date dans le planning.
- [ ] **Step 1 : tests** : un utilisateur ne peut pas insérer dans `alert_dismissals` ; une alerte retirée disparaît de la page ; une nouvelle attribution sur la même date crée une alerte qui réapparaît.
- [ ] **Step 2 :** FAIL. **Step 3 :** implémenter. **Step 4 :** PASS. **Step 5 :** commit `Alertes à traiter`.

### Task 19 : Écrans de statistiques

**Files :**
- Create : `src/features/stats/StatsPage.tsx`, `EquityTable.tsx`, `LeaveStatsTable.tsx`, `DoctorSheet.tsx`, `UpcomingHolidays.tsx`, `src/domain/format.ts`
- Test : `src/features/stats/stats.test.tsx`, `src/domain/format.test.ts`

**Interfaces :**
- `format.ts` : `fmtPct(v: number|null): string` (`null` → « — », sinon arrondi entier + « % »), `fmtScore(v)` (2 décimales, virgule), `fmtHours(h)` (« 62 h »).
- `StatsPage` (admin) : onglets « Équité », « Congés », « Fériés à venir » ; sélecteur d'année et de vue : « Année en cours », « Moyenne par mois », « Comparaison année précédente ». Période « année en cours » = 1er janvier → min(aujourd'hui, 31/12), postes des mois `publie` et `cloture` uniquement.
- `EquityTable` : colonnes Nuits, Week-ends, Fériés, Pénibilité, Total ; % en grand, absolu en petit ; ligne Groupe en % ; cellule colorée par `deviationLevel` ; en vue comparaison, chaque cellule montre « cette année / l'an dernier (±x) » ; clic sur un nom → `DoctorSheet`.
- `DoctorSheet` : répartition lundi→dimanche jour/nuit (% et h), part de J3, évolution mensuelle (tableau mois × indicateurs, cette année et l'an dernier), fériés prestés cette année et l'an dernier, mention « Jours fixes ».
- `LeaveStatsTable` : Congés validés, dont vacances scolaires (j et %), Demandes refusées (dont en vacances), Ratio au groupe.
- `UpcomingHolidays` : sortie de `upcomingHolidays` sur 6 mois.
- Pas de graphiques en v1 (tableaux uniquement, conformément à « pas trop de statistiques »).
- [ ] **Step 1 : tests** : `fmtPct(null)` = « — » ; le tableau affiche « 50 % » en grand et « 120 h » en petit pour le cas de la Task 6 ; la ligne Groupe n'affiche aucune valeur en heures ; un externe n'apparaît pas.
- [ ] **Step 2 :** FAIL. **Step 3 :** implémenter. **Step 4 :** PASS. **Step 5 :** commit `Écrans de statistiques`.

### Task 20 : Réglages

**Files :** Create `src/features/admin/SettingsPage.tsx` ; Test `src/features/admin/SettingsPage.test.tsx`

**Interfaces :**
- Sections : Durées des postes ; Coefficients de pénibilité ; Jours fériés de l'année choisie (liste calculée + ajouter une date / retirer une date → `holidayOverrides`) ; Vacances scolaires (CRUD `school_holidays`) ; Seuils de couleur.
- Validation : durées entre 1 et 24 ; coefficients entre 0,5 et 5.
- [ ] **Step 1 : tests** : modifier le coefficient du lundi appelle `saveSettings` avec la nouvelle valeur ; une durée de 30 affiche « Entre 1 et 24 heures » et n'enregistre pas ; retirer le 24/12 l'ajoute à `removed`.
- [ ] **Step 2 :** FAIL. **Step 3 :** implémenter. **Step 4 :** PASS. **Step 5 :** commit `Réglages`.

### Task 21 : Version imprimable

**Files :** Create `src/features/planning/PrintPage.tsx`, styles `@media print` dans `src/index.css` ; Test `src/features/planning/PrintPage.test.tsx`

**Interfaces :**
- Route `/imprimer/:year/:month` (tous les médecins connectés, mois `publie` ou `cloture`). Grille A4 portrait : une ligne par date (« lu 01/02 »), colonnes J1, J2, J3, N1, N2 ; week-ends et fériés grisés ; en-tête « Planning février 2027 — Clôturé le 01/03/2027 » (ou « Publié, non clôturé ») ; mention « Corrigé après clôture » si applicable ; pied « Imprimé le … ». Navigation et boutons masqués à l'impression. Bouton « Imprimer / PDF » → `window.print()`. Accès depuis l'icône de partage en haut à droite de l'écran Planning.
- [ ] **Step 1 : tests** : l'en-tête contient le mois et le statut ; 28 lignes pour février 2027 ; les noms externes apparaissent.
- [ ] **Step 2 :** FAIL. **Step 3 :** implémenter. **Step 4 :** PASS. **Step 5 :** commit `Version imprimable`.

### Task 22 : Journal et export complet

**Files :**
- Create : `src/features/admin/ManagePage.tsx` (liste Gestion : Statistiques, Congés et campagnes, Alertes + pastille, Médecins, Réglages, Journal et export), `src/lib/api/journal.ts`, `src/features/admin/JournalPage.tsx`, `src/features/admin/ExportButton.tsx`, `src/lib/exportWorkbook.ts`
- Test : `src/lib/exportWorkbook.test.ts`, `src/features/admin/JournalPage.test.tsx`

**Interfaces :**
- `listAudit({ from, to, doctorId?, table? , page }): Promise<AuditEntry[]>` ; `JournalPage` affiche « 12/03 14:05 — Dr A (admin 1) — Poste 14/03 N1 : Dr B → Dr C ». Libellés lisibles pour chaque table.
- `buildWorkbook(data: ExportData): Promise<ArrayBuffer>` (ExcelJS) avec les feuilles : « Planning » (date, poste, médecin, statut du mois), « Congés », « Desiderata », « Échanges », « Médecins », « Journal ». `ExportData` = toutes les lignes brutes des tables lues par l'admin. **Ce module est réutilisé par le script de sauvegarde (Task 23)** : il ne dépend que d'`exceljs` et des types, pas du DOM.
- `ExportButton` (admin) : « Tout exporter » → télécharge `horaires-export-AAAA-MM-JJ.xlsx`.
- [ ] **Step 1 : tests** : `buildWorkbook` produit 6 feuilles nommées comme ci-dessus et la feuille Planning a une ligne par poste attribué ; le journal affiche le libellé lisible d'un changement de poste.
- [ ] **Step 2 :** FAIL. **Step 3 :** implémenter. **Step 4 :** PASS. **Step 5 :** commit `Journal et export`.

### Task 23 : Sauvegarde quotidienne (dépôt `horaires-medecins-sauvegardes`)

**Files (dans le dépôt de sauvegarde) :**
- Create : `package.json`, `scripts/export.mjs`, `scripts/export.test.mjs`, `.github/workflows/sauvegarde.yml`, `README.md`

**Interfaces :**
- `export.mjs` : lit `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` (secrets du dépôt), télécharge toutes les tables (`doctors`, `months`, `assignments`, `leave_requests`, `desiderata`, `campaigns`, `exchange_requests`, `exchange_offers`, `alert_dismissals`, `school_holidays`, `settings`, `audit_log`, `notifications`) par pages de 1000, écrit :
  - `donnees/json/<table>.json` (export complet pour restauration),
  - `donnees/csv/<table>.csv` (UTF-8 avec BOM, séparateur `;` pour Excel FR),
  - `donnees/horaires.xlsx` (même classeur que `buildWorkbook` : copier `exportWorkbook.ts` compilé en `scripts/exportWorkbook.mjs` lors de la mise en place — documenté dans le README),
  - `mois-clotures/AAAA-MM.csv` pour chaque mois `cloture` (grille date × postes, noms), réécrit seulement s'il a changé.
- Exporte aussi `toRows(table, records): string` (CSV) pour le test.
- Workflow : `schedule: cron '17 2 * * *'` (02:17 UTC) + `workflow_dispatch` ; `npm ci`, `node scripts/export.mjs`, commit « Sauvegarde AAAA-MM-JJ » seulement s'il y a des changements, push. Un échec fait échouer le job (GitHub prévient le propriétaire par e-mail).
- Restauration documentée dans `README.md` : commandes pour réinjecter `donnees/json/*.json` dans un projet Supabase vierge après application des migrations.
- [ ] **Step 1 : test** `export.test.mjs` (node:test) : `toRows` échappe les `;` et guillemets et commence par le BOM ; la grille d'un mois clôturé a une ligne par date et 5 colonnes de postes.
- [ ] **Step 2 :** `node --test scripts` → FAIL. **Step 3 :** implémenter. **Step 4 :** PASS.
- [ ] **Step 5 :** commit et push dans le dépôt de sauvegarde `Sauvegarde quotidienne`.

### Task 24 : Déploiement et guide de mise en ligne

**Files :**
- Create : `.github/workflows/deploy.yml`, `docs/MISE-EN-LIGNE.md`, `scripts/premier-admin.sql`

**Interfaces :**
- `deploy.yml` : sur push `main`, build avec `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` (variables du dépôt), publie sur GitHub Pages (`actions/deploy-pages`).
- `MISE-EN-LIGNE.md`, en français, pas à pas pour un non-informaticien :
  1. Créer le compte Supabase gratuit, projet en région « Central EU (Frankfurt) ».
  2. Appliquer les migrations et le seed (copier-coller dans l'éditeur SQL, dans l'ordre).
  3. Déployer la fonction `admin-users` (`npx supabase functions deploy admin-users`) et y mettre la clé service.
  4. Créer le premier admin : créer l'utilisateur dans Authentication > Users, puis exécuter `scripts/premier-admin.sql` avec son e-mail (insère la ligne `doctors` en `admin2`).
  5. Dans GitHub : variables du dépôt, activer Pages (source « GitHub Actions »), passer le dépôt `horaires-medecins` en public.
  6. Secrets du dépôt de sauvegarde, lancer la sauvegarde une première fois à la main et vérifier les fichiers.
  7. Installer l'app sur l'écran d'accueil (iPhone et Android).
- [ ] **Step 1 :** `npm run build` réussit avec des variables factices ; le workflow passe `actionlint` (si disponible) ou une relecture.
- [ ] **Step 2 :** relecture du guide en suivant chaque étape sur un projet Supabase de test, si l'utilisateur en fournit un ; sinon, signaler ce qui n'a pas pu être vérifié.
- [ ] **Step 3 :** commit `Déploiement et guide de mise en ligne`.

---

## Hors de ce plan (suivra plus tard)

- Import des horaires 2026 : format à définir quand le fichier sera fourni (plan séparé).
- Bouton « remplir automatiquement les cases vides ».
