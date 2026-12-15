# Remplissage et équilibre (v1.2) — plan de construction

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** rendre le remplissage du planning lisible et rapide.
- Bulle de choix collée à la case.
- Suggestions expliquées en mots.
- Tableau « Vers où on va » comparé à des cibles théoriques.
- Interrupteur « Excès » en dégradé.
- Aucun écran à faire glisser horizontalement sur téléphone.

**Architecture :**
- Tout est calculé côté client, sans changement de base.
- Un nouveau module pur `src/domain/balance.ts` fournit la période cumulée, les cibles structurelles, l'état de chaque médecin et les niveaux d'excès. Les suggestions (`suggest.ts`), le tableau et la grille le réutilisent.
- La bulle remplace `CandidatePanel`.

**Tech Stack :** React 19, TypeScript strict, Tailwind 4, Vitest + Testing Library, Playwright (Chromium préinstallé) pour la vérification de largeur.

**Spec :** `docs/superpowers/specs/2026-12-15-remplissage-equilibre-design.md` (à lire en entier).

## Global Constraints

- Bilingue FR/NL. Tout nouveau texte passe par `t()`, avec des clés dans `src/i18n/fr.ts` et `nl.ts` (la parité des clés est testée).
- Glossaire (`docs/glossaire.md`).
  - Cible = « cible » / « doel ».
  - Excès = « Excès » / « Teveel ».
  - « se rapproche » / « komt dichterbij », « s'éloigne » / « gaat verder weg », « dans la cible » / « binnen het doel ».
  - Week-ends / Weekends, Nuits / Nachten, Pénibilité / Zwaarte.
- Aucune modification de la fonction `admin-users`. Une seule modification de base : `supabase/migrations/0008_derniere_minute.sql` (Task 7), ajoutée aussi à la fin de `supabase/installation.sql`. Les migrations 0001–0007 ne sont jamais modifiées.
- Les 5 shifts (J1, J2, J3 « X », N1, N2) existent tous les jours de l'année, week-ends et fériés compris.
- Période cumulée : de `max(1er janvier de l'année, settings.statsStart)` à la fin du mois rempli. Elle vaut `null` si cette fin précède `statsStart`.
- Cible structurelle : part de l'indicateur dans **toutes** les heures théoriques de la période (5 shifts × chaque jour), avec `settings.postHours`, `isWeekendPost`, `isHolidayPost` et `coefficientFor`. Avec les réglages actuels sur 2027 : nuits 42,1 %, week-ends ≈ 34,6 %, pénibilité ≈ 1,29.
- Seuils : `settings.thresholds.pct_orange` / `pct_rouge` (3 / 6 points) pour les nuits et les week-ends, `pen_orange` / `pen_rouge` (0,05 / 0,1) pour la pénibilité. Un écart égal au seuil est « au-dessus ».
- La page Statistiques garde la comparaison au groupe : seule sa mise en page sur téléphone change.
- Design sobre type Apple, défini dans le code (`theme.css`, `index.css`). Lisible en clair et en sombre.
- Pas de donnée personnelle dans le dépôt public. Pas de lien avec l'app MUG.

## Review Focus

- **Bulle aux bords de l'écran.** Pour la dernière colonne (X), la première colonne, la première et la dernière ligne, à 320 px et sur Mac, la bulle reste entièrement visible et ne cache pas la case. Tests : `placePopover` (Task 3).
- **Premier mois de la période.** En décembre 2026, ou en janvier quand `statsStart` est antérieur, « avant » est vide. Le tableau affiche « — » et le statut « — », sans flèche ni crash (Task 1, Task 4).
- **Médecin sans aucune heure** (arrivé ce mois-ci, ou absent). Ses valeurs sont `null` et il n'est jamais classé « s'éloigne » (Task 1).
- **Mois antérieur à `statsStart`** (par exemple novembre 2026). Pas de cibles, tableau « — », interrupteur Excès absent, suggestions sans raison chiffrée (Task 1, Task 2, Task 5).
- **Mode sombre et néerlandais.** Les paliers d'excès restent lisibles. Les libellés NL longs tiennent dans la bulle et les cartes à 320 px (Task 5, Task 6).

---

### Task 1 : Module d'équilibre (`src/domain/balance.ts`)

**Files :**
- Create : `src/domain/balance.ts`
- Test : `src/domain/balance.test.ts`

**Interfaces :**
- Consumes : `computeEquity`, `Period`, `DoctorMetrics` (`stats.ts`), `belgianHolidays`, `datesOfMonth`, `isWeekendPost`, `isHolidayPost`, `partOf`, `postHours` (`calendar.ts`), `coefficientFor` (`penibilite.ts`), `Settings` (`types.ts`).
- Produces :
  ```ts
  export type BalanceIndicator = 'pctNight' | 'pctWeekend' | 'penibilite'
  export const BALANCE_INDICATORS: BalanceIndicator[] // ['pctWeekend', 'pctNight', 'penibilite']
  export interface Targets { pctNight: number; pctWeekend: number; pctHoliday: number; penibilite: number }
  export function cumulativePeriod(year: number, month: number, statsStart: IsoDate): Period | null
  export function previousCumulativePeriod(year: number, month: number, statsStart: IsoDate): Period | null // jusqu'à la fin du mois précédent, null si vide
  export function structuralTargets(period: Period, settings: Settings): Targets
  export type BalanceStatus = 'ok' | 'closer' | 'further' | 'unknown'
  export interface IndicatorBalance { before: number | null; after: number | null; target: number; gap: number | null; status: BalanceStatus; level: 0 | 1 | 2 | 3 }
  export interface DoctorBalance { doctorId: string; indicators: Record<BalanceIndicator, IndicatorBalance>; score: number }
  export function excessLevel(gap: number | null, indicator: BalanceIndicator, t: Thresholds): 0 | 1 | 2 | 3
  export function doctorBalances(input: { assignments: Assignment[]; doctors: Doctor[]; settings: Settings; year: number; month: number }): { targets: Targets | null; rows: DoctorBalance[] }
  export function isMonthComplete(assignments: Assignment[], year: number, month: number): boolean
  ```
- Règles :
  - **`status`.** `'unknown'` si `before` ou `after` est `null`. Sinon `'ok'` si |gap| < seuil orange. Sinon `'closer'` si |after − target| < |before − target|, et `'further'` dans le cas contraire.
  - **`level`.** Il ne regarde que les écarts **au-dessus** de la cible : 0 si gap < orange ; 1 si gap ≥ orange ; 2 si gap ≥ rouge ; 3 si gap ≥ 2 × rouge.
  - **`score`.** Somme, sur les indicateurs hors cible, de |gap| ÷ seuil orange. `rows` est trié par score décroissant, puis par nom (`displayName`, `localeCompare` en `fr`).
  - **Lignes.** Seuls les médecins internes actifs au moins un jour du mois ont une ligne.

- [ ] **Step 1 : tests qui échouent** (`balance.test.ts`), avec les `DEFAULT_SETTINGS` sauf mention contraire.
  - `cumulativePeriod(2027, 3, '2026-12-01')` → `{ from: '2027-01-01', to: '2027-03-31' }`.
  - `cumulativePeriod(2026, 12, '2026-12-01')` → `{ from: '2026-12-01', to: '2026-12-31' }`.
  - `cumulativePeriod(2026, 11, '2026-12-01')` → `null`.
  - `previousCumulativePeriod(2026, 12, '2026-12-01')` → `null`.
  - `previousCumulativePeriod(2027, 3, '2026-12-01')` → `{ from: '2027-01-01', to: '2027-02-28' }`.
  - `structuralTargets({from:'2027-01-01', to:'2027-12-31'}, DEFAULT_SETTINGS)` :
    - `pctNight` ≈ 42.105 (à 0,01 près) ;
    - `pctWeekend` ≈ 34.6 (à 0,1 près) ;
    - `penibilite` ≈ 1.294 (à 0,005 près) ;
    - `pctHoliday` ≈ 3.3 (à 0,1 près).
  - `excessLevel(2.9, 'pctWeekend', T)` = 0 ; `excessLevel(3, …)` = 1 ; `excessLevel(6, …)` = 2 ; `excessLevel(12, …)` = 3 ; `excessLevel(-8, …)` = 0. Pour `'penibilite'` : `excessLevel(0.05, …)` = 1 ; `excessLevel(0.2, …)` = 3.
  - Statut `'closer'` : un médecin avec 50 % de week-ends avant (février rempli de week-ends) et moins de week-ends en mars.
  - Statut `'further'` : un cas symétrique.
  - Statut `'ok'` : un écart de 2 points.
  - Statut `'unknown'` : en décembre 2026, où `before` est `null`.
  - Un médecin sans aucune heure : `after` est `null`, le statut est `'unknown'` et le `score` vaut 0.
  - Mois antérieur à `statsStart` : `doctorBalances(...)` renvoie `{ targets: null }` et toutes les lignes en `'unknown'`.
  - Les lignes sont triées par score décroissant.
  - Un médecin extérieur n'a pas de ligne.
  - `isMonthComplete` est `true` quand les 5 shifts × 28 jours de février 2027 ont un `doctorId`, interne ou externe. Il est `false` dès qu'une case manque ou a `doctorId: null`.
- [ ] **Step 2 :** `npx vitest run src/domain/balance.test.ts` → échec (module absent).
- [ ] **Step 3 :** implémenter `balance.ts`. `before` et `after` utilisent `computeEquity` sur `previousCumulativePeriod` et `cumulativePeriod`. La cible porte sur la période « après ».
- [ ] **Step 4 :** relancer → tout passe. Puis `npx vitest run` complet.
- [ ] **Step 5 :** commit `Équilibre : cibles structurelles et cumul de l'année`.

### Task 2 : Suggestions comparées à la cible, raisons en mots

**Files :**
- Modify : `src/domain/suggest.ts`, `src/features/fill/CandidatePanel.tsx` (seules les fonctions de libellé : `gapLabel` est remplacé par `reasonLabel` ; le composant disparaît en Task 3), `src/features/fill/FillMode.tsx` (période), dictionnaires
- Test : `src/domain/suggest.test.ts`, `src/features/fill/reason.test.ts`

**Interfaces :**
- Consumes : `cumulativePeriod`, `structuralTargets`, `Targets` (Task 1).
- Produces :
  - `rankCandidates(input)` garde ses entrées. Son `yearPeriod` doit maintenant être `cumulativePeriod(year, month, statsStart)` : FillMode le calcule ainsi.
  - Dans `Candidate`, le champ `group` est **renommé** `target: number | null`. C'est la cible structurelle de l'indicateur sur `yearPeriod` (`null` si la période est `null`).
  - `candidateGap(c)` renvoie `before − target`.
  - `Candidate` gagne `holidayAverage: number | null` : la moyenne de `holidayCount` des médecins internes ayant des heures.
  - `export function reasonLabel(c: Candidate, lang: Lang): string`, dans `src/features/fill/reason.ts`. Il est déplacé hors de `CandidatePanel.tsx` (avec `optionLabel`, `periodSuffix`, `postTitle`).

- [ ] **Step 1 : tests qui échouent.**
  - **suggest :**
    - le médecin le plus **sous la cible** est premier ;
    - `c.target` égale `structuralTargets(period).pctNight` pour une nuit de semaine ;
    - pour un shift férié, le classement utilise `pctHoliday` contre la cible fériée.
  - **reason, FR :**
    - week-end, before 30,6, target 34,6 → « 4 % de week-ends sous la cible » ;
    - nuit, before 47, target 42,1 → « 5 % de nuits au-dessus de la cible » ;
    - pénibilité, before 1,22, target 1,294 → « pénibilité sous la cible (1,22 pour 1,29) » ;
    - férié, holidaysThisYear 0, average 1,4 → « 0 férié cette année (moyenne 1,4) » ;
    - avec `lastYearSameHoliday`, ajouter « · l'a fait l'an dernier » ;
    - before `null` → « pas encore d'historique » ;
    - écart arrondi à 0 → « dans la cible ».
  - **reason, NL :** les mêmes cas, en NL : « 4 % weekends onder het doel », « zwaarte onder het doel (1,22 voor 1,29) », « nog geen historiek ».
  - **Arrondis :** les pourcentages à l'unité. Pas de « pts » ni de signe ±.
- [ ] **Step 2 :** `npx vitest run src/domain/suggest.test.ts src/features/fill` → échec.
- [ ] **Step 3 :** implémenter.
  - Mettre à jour `optionLabel` : nom + étiquettes.
  - La raison n'est plus entre parenthèses dans le libellé. Elle est rendue sur sa propre ligne par la bulle (Task 3).
  - Adapter `FillMode` à `cumulativePeriod`.
  - Adapter les tests existants qui lisaient `group` ou `gapLabel`.
- [ ] **Step 4 :** `npx vitest run` → tout passe ; `npx tsc -b` propre.
- [ ] **Step 5 :** commit `Suggestions : écart à la cible, raison en mots`.

### Task 3 : Bulle de choix collée à la case

**Files :**
- Create : `src/features/fill/placePopover.ts`, `src/features/fill/ShiftPopover.tsx`
- Modify : `src/features/planning/MonthGrid.tsx` (`onPostClick` reçoit aussi l'élément), `src/features/fill/FillMode.tsx`, `src/features/planning/PlanningPage.tsx` (si elle utilise `onPostClick`)
- Delete : le composant `CandidatePanel`. Les fonctions utilitaires restent dans `reason.ts` (Task 2).
- Test : `src/features/fill/placePopover.test.ts`, `src/features/fill/ShiftPopover.test.tsx`, `FillMode.test.tsx` adapté

**Interfaces :**
- Consumes : `Candidate`, `reasonLabel`, `optionLabel`, `periodSuffix`, `postTitle` (Task 2), `SUGGESTION_COUNT = 3`.
- Produces :
  ```ts
  // MonthGrid
  onPostClick?(a: Assignment | EmptyPost, anchor: HTMLElement): void
  // placePopover.ts
  export interface Rect { left: number; top: number; width: number; height: number }
  export function placePopover(cell: Rect, pop: { width: number; height: number }, viewport: { width: number; height: number }, margin?: number /* 8 */):
    { left: number; top: number; side: 'right' | 'left' | 'over'; arrowTop: number }
  // ShiftPopover.tsx
  export default function ShiftPopover(props: {
    anchor: HTMLElement; date: IsoDate; post: PostCode; currentDoctorId: string | null
    candidates: Candidate[]; externals: Doctor[]; outOfPeriod: Doctor[]; doctorsById: Map<string, Doctor>
    onChoose(doctorId: string | null): void; onClose(): void
  }): JSX.Element
  ```
- Règles de `placePopover` :
  - **Côté :** à droite si `cell.left + cell.width + margin + pop.width ≤ viewport.width − margin`. Sinon à gauche si `cell.left − margin − pop.width ≥ margin`. Sinon `'over'` : centré horizontalement dans la vue et placé sous la case s'il y a la place, au-dessus sinon, sans jamais couvrir la case.
  - **Vertical :** top = haut de la case, puis ramené dans `[margin, viewport.height − margin − pop.height]`.
  - **Flèche :** `arrowTop` = centre de la case − `top`.
  - **Taille :** la hauteur de la bulle est limitée à `viewport.height − 2 × margin`.

- [ ] **Step 1 : tests `placePopover` qui échouent.**
  - Vue 1280 × 800, case au milieu → `side: 'right'`.
  - Vue 1280 × 800, case collée au bord droit → `'left'`.
  - Vue 320 × 640, case large au milieu, bulle de 260 px → `'over'`, et la bulle ne couvre pas la case.
  - Case en bas de l'écran → `top + pop.height ≤ 640 − 8`.
  - Case en haut → `top ≥ 8`.
  - `arrowTop` pointe au centre de la case.
- [ ] **Step 2 : tests `ShiftPopover` qui échouent** (Testing Library).
  - Ordre des entrées :
    1. titre ;
    2. « Laisser vide » ;
    3. groupe « Suggestions », 3 boutons avec la raison sous le nom ;
    4. « Autres médecins », alphabétique ;
    5. « Médecins extérieurs ».
  - Le titulaire actuel porte `aria-current="true"`.
  - Un clic sur un médecin appelle `onChoose(id)`.
  - Échap appelle `onClose`.
  - Les flèches bas/haut déplacent le focus, Entrée choisit.
  - Un clic hors de la bulle appelle `onClose`.
  - En NL, les titres de groupe sont traduits.
- [ ] **Step 3 :** `npx vitest run src/features/fill` → échec.
- [ ] **Step 4 :** implémenter.
  - La bulle est en `position: fixed`, rendue dans un portail (`createPortal` vers `document.body`).
  - Mesurer avec `getBoundingClientRect` après rendu (`useLayoutEffect`). Repositionner au redimensionnement. Fermer au défilement de la page.
  - Rôle `dialog` étiqueté par le titre.
  - Largeur `min(20rem, 100vw − 16px)`.
  - Boutons de 44 px de haut minimum.
  - La case sélectionnée reçoit un contour d'accent tant que la bulle est ouverte (prop `selected?: EmptyPost` sur `MonthGrid`).
  - Le choix appelle `choose()` existant.
- [ ] **Step 5 :** adapter `FillMode.test.tsx` (plus de `<select>`) → `npx vitest run` passe ; `npx tsc -b` propre.
- [ ] **Step 6 : contrôle visuel.**
  - Faire une capture Playwright de la page de remplissage avec des données fictives : bulle ouverte sur une case de la colonne X, à 390 px et à 1280 px, deviceScaleFactor 1.
  - L'enregistrer dans `.superpowers/sdd/2026-12-15-remplissage-equilibre/`.
  - Le contrôleur la regarde.
- [ ] **Step 7 :** commit `Remplissage : bulle de choix collée à la case`.

### Task 4 : Tableau « Vers où on va »

**Files :**
- Create : `src/features/fill/BalancePanel.tsx`
- Modify : `src/features/fill/FillMode.tsx` (le rendre sous la grille ; supprimer l'ancien bloc de projection et de fériés à venir s'il fait doublon, en gardant le repli « Fériés à venir » existant), dictionnaires
- Test : `src/features/fill/BalancePanel.test.tsx`

**Interfaces :**
- Consumes : `doctorBalances`, `DoctorBalance`, `BALANCE_INDICATORS`, `Targets` (Task 1).
- Produces : `export default function BalancePanel(props: { year: number; month: number; assignments: Assignment[]; doctors: Doctor[]; settings: Settings }): JSX.Element`. Les assignments couvrent la période cumulée : FillMode charge déjà l'année.

- [ ] **Step 1 : tests qui échouent.**
  - **En-tête :** « Vers où on va · cible : nuits 42 % · week-ends 35 % · pénibilité 1,29 », en NL « Waar gaan we naartoe · doel: nachten 42 % · weekends 35 % · zwaarte 1,29 ».
  - **Une carte par médecin hors cible,** dans l'ordre de `rows`. Chaque ligne d'indicateur montre « 38 % → 41 % » et un statut texte : « ↘ s'éloigne », « ↗ se rapproche », « ✓ dans la cible » ou « — ».
  - **Médecins dans la cible :** repliés sous « 3 médecins dans la cible » (un `<details>`).
  - **Mise à jour :** changer la prop `assignments` met à jour l'affichage.
  - **Mois avant `statsStart` :** le message est « Statistiques à partir du 1 décembre 2026 » (date formatée selon la langue).
- [ ] **Step 2 :** lancer → échec.
- [ ] **Step 3 :** implémenter.
  - Mise en cartes en une colonne, deux colonnes à partir de `lg`.
  - Vert (`--color-success`) pour « se rapproche », rouge (`--color-danger`) pour « s'éloigne ». Le texte reste toujours présent, la couleur n'est pas seule porteuse du sens.
  - `useMemo` sur `doctorBalances`.
- [ ] **Step 4 :** `npx vitest run` passe ; `npx tsc -b` propre.
- [ ] **Step 5 :** commit `Remplissage : tableau Vers où on va`.

### Task 5 : Interrupteur « Excès » et dégradé dans la grille

**Files :**
- Modify : `src/features/planning/MonthGrid.tsx`, `src/features/fill/FillMode.tsx`, `src/theme.css`, `src/index.css`, dictionnaires
- Create : `src/features/fill/ExcessSwitch.tsx`
- Test : `src/features/fill/ExcessSwitch.test.tsx`, ajouts dans `src/domain/balance.test.ts`, `src/theme.test.ts`

**Interfaces :**
- Consumes : `doctorBalances`, `excessLevel`, `isMonthComplete`, `structuralTargets`, `BalanceIndicator` (Task 1), `coefficientFor`.
- Produces :
  ```ts
  // balance.ts (ajout)
  export function excessCells(input: { assignments: Assignment[]; balances: DoctorBalance[]; targets: Targets; settings: Settings; year: number; month: number; indicator: BalanceIndicator }): Map<string /* `${date}|${post}` */, 1 | 2 | 3>
  // MonthGrid (ajout)
  excess?: { indicator: BalanceIndicator; cells: Map<string, 1 | 2 | 3> }
  ```
- Règles de `excessCells` : une case du mois est retenue si son titulaire a `level ≥ 1` pour l'indicateur, et si la case relève de l'indicateur :
  - `pctWeekend` : `isWeekendPost` ;
  - `pctNight` : `partOf === 'nuit'` ;
  - `penibilite` : `coefficientFor(...) > targets.penibilite`.

  La valeur est le `level` du titulaire.

- [ ] **Step 1 : tests qui échouent.**
  - `excessCells` ne retient que les week-ends du médecin en excès de week-ends, avec son niveau.
  - Un médecin dans la cible n'a aucune case.
  - Pénibilité : un mardi de jour (coef 1,0) n'est pas retenu, un lundi (1,3) l'est.
  - `ExcessSwitch` :
    - désactivé, avec le texte « Disponible quand le mois est complet », si `isMonthComplete` est faux ;
    - 4 positions « Aucun · Week-ends · Nuits · Pénibilité » ;
    - choisir « Nuits » donne `data-excess="night"` et `data-level="2"` sur les cases attendues, et `data-dimmed="true"` sur les autres ;
    - la légende s'affiche ;
    - les textes sont en NL.
  - `theme.test.ts` : les variables `--excess-weekend-1..3`, `--excess-night-1..3`, `--excess-penib-1..3` et leurs `-ink` existent. Le contraste encre/fond est ≥ 4.5:1 sur chaque palier, en clair et en sombre.
- [ ] **Step 2 :** lancer → échec.
- [ ] **Step 3 :** implémenter.
  - **Teintes :** rouge (week-ends), mauve (nuits, autour de #b05fb0) et violet (pénibilité, autour de #6a3fb5), en 3 paliers de clair à foncé dans `theme.css`.
  - **Rendu :** les cases retenues prennent la teinte de leur palier (`index.css`, sélecteurs sur `data-excess` et `data-level`). Les autres cases sont estompées (opacité 0,35, nom lisible).
  - **Mise en avant des médecins :** désactivée tant qu'un mode Excès est actif.
  - **Position :** l'interrupteur va au-dessus de la grille. Il revient à « Aucun » si le mois redevient incomplet.
- [ ] **Step 4 :** `npx vitest run` passe ; `npx tsc -b` propre.
- [ ] **Step 5 :** capture Playwright du mois complet fictif, mode Week-ends puis Nuits, en clair et en sombre, à 390 px. Le contrôleur la regarde.
- [ ] **Step 6 :** commit `Remplissage : interrupteur Excès en dégradé`.

### Task 6 : Pleine largeur sur téléphone et vérification automatique

**Files :**
- Modify : `src/features/stats/EquityTable.tsx`, `src/features/stats/LeaveStatsTable.tsx`, `src/features/stats/DoctorSheet.tsx`, `src/features/exchanges/ExchangesPage.tsx` (sous-onglets), `src/features/planning/PlanningPage.tsx` (barre des médecins mis en avant : retour à la ligne au lieu de défiler), tout autre écran que la vérification signale
- Create : `e2e/largeur.mjs` (script Playwright), `e2e/fixtures.mjs` (données fictives et interception réseau)
- Modify : `package.json` (`"test:largeur": "vite build && node e2e/largeur.mjs"`), `.github/workflows/ci.yml` (job `largeur` : `npm ci`, `npx playwright install --with-deps chromium`, `npm run test:largeur`)
- Test : les tests Testing Library existants des stats et des échanges restent verts, plus un test de rendu « cartes » par tableau

**Interfaces :**
- Consumes : rien de nouveau.
- Produces : la commande `npm run test:largeur`, code de sortie 0 si aucun écran ne déborde.

- [ ] **Step 1 : écrire `e2e/largeur.mjs`.**
  - Il sert `dist/` avec `vite preview` sur un port libre.
  - Il intercepte toutes les requêtes vers l'origine Supabase (`page.route`) et renvoie des fixtures : session admin (auth `token` et `user`), `doctors` (20 médecins aux noms fictifs, dont 2 extérieurs et 1 parti), `assignments` d'un mois complet, `months`, `settings`, `leave_requests`, `exchange_requests`, notifications, journal.
  - Pour chaque largeur (320, 390), langue (`localStorage.langue` = `fr`, puis `nl`) et route (`#/planning`, Planning en mode Modifier avec la bulle ouverte, `#/echanges` et ses sous-onglets, `#/conges`, `#/gestion` et chaque sous-page, `#/statistiques` et une fiche médecin), il vérifie deux choses :
    - `document.documentElement.scrollWidth ≤ innerWidth` ;
    - aucun élément visible avec `overflow-x: auto|scroll` n'a `scrollWidth > clientWidth + 1`.
  - Il affiche la route fautive et l'élément, et sort en code 1.
  - Les routes réelles sont à relire dans `src/routes.tsx`.
- [ ] **Step 2 :** `npm run test:largeur` → échec sur les tableaux de statistiques, la fiche médecin, les sous-onglets d'Échanges, et tout autre écran trouvé.
- [ ] **Step 3 : corriger chaque écran.**
  - **Tableaux** (`EquityTable`, `LeaveStatsTable`, `DoctorSheet`) : en cartes sous 640 px, une carte par médecin, une ligne « libellé · valeur » par colonne. Le tableau reste au-delà de 640 px (`hidden sm:table` / `sm:hidden`).
  - **Sous-onglets d'Échanges :** ils passent sur deux lignes ou réduisent leur texte, sans défiler.
  - **Barre des médecins mis en avant :** retour à la ligne.
  - Ajouter un test de rendu (Testing Library) par tableau : la version cartes contient les mêmes valeurs.
- [ ] **Step 4 :** `npm run test:largeur` → 0 débordement. `npx vitest run` et `npx tsc -b` passent.
- [ ] **Step 5 :** commit `Téléphone : tout tient dans la largeur, vérification automatique`.

### Task 7 : Congés et desiderata de dernière minute

**Files :**
- Create : `supabase/migrations/0008_derniere_minute.sql`, `tests/db/derniere-minute.test.ts` (suivre le style de `tests/db/*.test.ts`, banc Postgres local : `npm run test:db`)
- Modify :
  - `supabase/installation.sql` (ajouter 0008 à la fin) ;
  - `src/lib/api/leave.ts` (`requestLeave`, `toggleDesideratum`, lecture du drapeau) ;
  - `src/domain/types.ts` (`LeaveRequest.lastMinute`, `Desideratum.lastMinute`) ;
  - `src/domain/suggest.ts` (`Candidate.lastMinuteDesiderata`) ;
  - `src/features/fill/ShiftPopover.tsx` et `src/features/fill/reason.ts` (étiquette) ;
  - `src/features/leave/MyCalendarPage.tsx` (demande et desiderata hors campagne) ;
  - `src/features/leave/LeaveValidationPage.tsx` (étiquette) ;
  - `src/theme.css` (`--color-late`, `--color-late-ink`) ;
  - dictionnaires.
- Test : tests unitaires des écrans touchés, `suggest.test.ts`, `theme.test.ts`.

**Interfaces :**
- Consumes : `ShiftPopover`, `Candidate` (Tasks 2–3), `withdraw_leave_request` (0006).
- Produces :
  - colonnes `leave_requests.last_minute boolean not null default false` et `desiderata.last_minute boolean not null default false` ;
  - `desiderata.campaign_id` devient nullable ;
  - TS : `lastMinute: boolean` sur `LeaveRequest` et `Desideratum`, `lastMinuteDesiderata: boolean` sur `Candidate`.
- **Règles en base (0008) :**
  - **Trigger `BEFORE INSERT` sur `leave_requests`.** Pour un non-admin, `last_minute := not open_campaign_covers('conges', start_date, end_date)`. Le client ne peut pas imposer la valeur : le trigger l'écrase.
  - **Trigger équivalent sur `desiderata`.** Pour un non-admin, `last_minute := campaign_id is null`.
  - **Remplacer `leave_requests_own_insert`.**
    - Conditions actuelles, **ou** hors campagne : `campaign_id is null and start_date >= public.today_local()`.
    - Dans les deux cas, toujours `status = 'en_attente'` et sans décision.
  - **Remplacer `desiderata_own_insert`** (et `_own_delete` si elle exige la campagne).
    - Autoriser `campaign_id is null and date >= public.today_local()` pour soi.
    - Le retrait d'un desiderata de dernière minute est autorisé tant que `date >= today_local()`.
  - **`withdraw_leave_request` (`create or replace`).**
    - Autoriser aussi le retrait quand `last_minute and status = 'en_attente' and start_date >= today_local()`.
    - Garder le message d'erreur existant à l'identique : il est traduit côté client.
  - **Clause d'en-tête** de la migration : elle s'exécute une seule fois et reste sûre sur la base de production. Les `drop policy` et `create policy` sont explicites, les `alter table` utilisent `add column if not exists`.

- [ ] **Step 1 : tests base qui échouent** (`tests/db/derniere-minute.test.ts`).
  - **Congés :**
    - un utilisateur, sans campagne, insère une demande de congé à venir ; la ligne a `last_minute = true` et `status = 'en_attente'` ;
    - même demande pour une date passée : refusée ;
    - pendant une campagne ouverte qui couvre les dates : `last_minute = false` ;
    - un utilisateur qui tente `status = 'valide'` : refusé ;
    - un utilisateur qui force `last_minute = false` hors campagne : la ligne a quand même `true` ;
    - retrait d'une demande dernière minute en attente à venir : OK, statut `annule` ;
    - retrait de la même demande déjà commencée : refusé.
  - **Desiderata :**
    - sans campagne, à venir : OK, avec `last_minute = true` ;
    - date passée : refusé ;
    - suppression de son desiderata dernière minute à venir : OK ;
    - sur le desiderata d'un autre médecin : refusé.
  - **Admin :** l'admin qui encode un congé validé (le chemin `adminSetLeave` existant) continue de fonctionner, avec `last_minute = false`.
- [ ] **Step 2 :** `npm run test:db` → les nouveaux tests échouent.
- [ ] **Step 3 :** écrire 0008, puis l'ajouter à la fin de `installation.sql`. Vérifier sur une base neuve que `installation.sql` s'exécute en une transaction.
- [ ] **Step 4 :** `npm run test:db` → tout passe.
- [ ] **Step 5 : tests front qui échouent.**
  - **MyCalendarPage, sans campagne ouverte :**
    - le formulaire de demande est disponible pour des dates à venir ;
    - il porte le libellé « Demande de dernière minute » (NL « Last-minute aanvraag ») ;
    - toucher un jour ou une nuit à venir crée un desiderata dernière minute.
  - **LeaveValidationPage :** une demande `lastMinute` affiche l'étiquette « dernière minute » / « last minute ».
  - **`rankCandidates` :**
    - un médecin avec un desiderata `lastMinute` sur la date n'est **pas** repoussé, et `lastMinuteDesiderata` est `true` ;
    - avec un desiderata de campagne, il est repoussé, comme aujourd'hui.
  - **`ShiftPopover`** : l'étiquette « desiderata · dernière minute » utilise la classe ou variable `--color-late`.
  - **`theme.test.ts`** : `--color-late` et `--color-late-ink` existent, avec un contraste ≥ 4.5:1 en clair et en sombre.
- [ ] **Step 6 :** implémenter le front.
  - `requestLeave` n'envoie plus `campaign_id` quand aucune campagne ne couvre les dates.
  - `toggleDesideratum` insère avec `campaign_id: null` quand aucune campagne n'est ouverte et que la date est à venir.
  - Les textes passent par `t()`, en FR et en NL.
- [ ] **Step 7 :** `npx vitest run`, `npx tsc -b` et `npm run test:db` passent.
- [ ] **Step 8 :** commit `Congés et desiderata de dernière minute`.

### Task 8 : FAQ intégrée bilingue

**Files :**
- Create :
  - `src/features/help/HelpPage.tsx` ;
  - `src/features/help/faq.fr.ts` et `faq.nl.ts`. Typés : `export interface FaqEntry { id: string; audience: 'all' | 'admin'; q: string; a: string /* paragraphes séparés par \n\n, listes '- ' */ }` et `export const FAQ: FaqEntry[]`. Les deux fichiers ont les mêmes `id`, dans le même ordre ;
  - `src/features/help/HelpPage.test.tsx`.
- Modify :
  - `src/routes.tsx` (route `/aide`) ;
  - `src/components/Layout.tsx` (« ? » dans la bande mobile à côté de FR | NL, lien « Aide » / « Hulp » dans la colonne lg) ;
  - `e2e/largeur.mjs` (ajouter `#/aide`) ;
  - dictionnaires (titres, recherche, sections).

**Interfaces :**
- Consumes : `useT`, `useLang`, le rôle courant (`useAuth`). Le contenu de la spec, section 8.
- Produces : la route `#/aide`.

- [ ] **Step 1 : tests qui échouent.**
  - Les ids de `faq.fr` et de `faq.nl` sont identiques et dans le même ordre, sans doublon.
  - Un `utilisateur` ne voit aucune entrée `admin` ; un admin voit les deux sections.
  - Taper « échange » filtre les questions qui contiennent le mot dans la question ou la réponse, sans tenir compte des accents ni de la casse. En NL, « ruil » filtre pareillement.
  - Le bouton « ? » mène à `#/aide`.
  - Chaque libellé d'écran entre guillemets « … » dans `faq.fr` (ou "…" dans `faq.nl`) existe parmi les valeurs du dictionnaire de la même langue. Le test extrait les citations et vérifie leur présence. Une liste blanche est permise pour les libellés de l'iPhone (« Sur l'écran d'accueil »…).
- [ ] **Step 2 :** lancer → échec.
- [ ] **Step 3 : écrire le contenu.**
  - Couvrir tous les points de la spec, section 8, en français simple (phrases courtes, étapes numérotées).
  - Le NL est une traduction naturelle, flamande, suivant le glossaire.
  - Relire l'app réelle, écran par écran, pour que chaque étape soit exacte : libellés, emplacements, conditions (par exemple, le bouton « Échanger / Céder » n'apparaît que pour son propre shift, dans un mois publié, à une date à venir).
- [ ] **Step 4 :** implémenter la page.
  - Elle est sobre, avec la recherche en haut et des `<details>` par question.
  - Elle tient à 320 px.
- [ ] **Step 5 :** `npx vitest run`, `npx tsc -b` et `npm run test:largeur` passent.
- [ ] **Step 6 :** commit `Aide : FAQ bilingue intégrée`.
