# « Vers où on va » en shifts — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Le tableau « Vers où on va » dit, par médecin, combien de nuits / week-ends en trop ou en moins (en shifts), la pénibilité en mots, la cible en petit, et une ligne « Ce mois-ci ».

**Architecture:** Le domaine (`balance.ts`) gagne un écart en shifts calculé à partir des heures déjà agrégées (`DoctorMetrics`) ; la présentation (`BalancePanel.tsx`) est réécrite autour de phrases courtes. Aucune nouvelle requête, aucune migration.

**Tech Stack:** React 19, TypeScript strict, Vitest, Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-15-vers-ou-on-va-simple-design.md`

## Global Constraints
- Période inchangée : `cumulativePeriod` (mois affiché compris) ; « avant » = `previousCumulativePeriod`.
- Seuil « juste » : |écart| ≤ 1 shift pour nuits et week-ends.
- Un shift compte pour 12 h dans la conversion heures → shifts (les % sont en heures).
- Pénibilité : mots seulement, seuils `pen_orange` / `pen_rouge` existants.
- FR et NL à parité, glossaire `docs/glossaire.md` ; FAQ (test des citations) verte.
- Occasionnels et extérieurs absents (via `countsInStats`, inchangé).

## Review Focus
- Médecin sans aucun shift dans la période (totalHours 0) : aucune phrase d'écart, « pas encore d'historique ».
- Mois antérieur au début des statistiques (`targets === null`) : le panneau garde son message actuel.
- Singulier / pluriel : « il en manque 1 », « 1 de trop », « 2 de trop ».
- Écart exactement ±1 → « ✓ juste » ; ±2 → phrase.
- Écran 320 px : pourcentage et cible passent sous la ligne, sans débordement (`npm run test:largeur`).

---

### Task 1: Écarts en shifts et nouveau panneau

**Files:**
- Modify: `src/domain/balance.ts`, `src/domain/balance.test.ts`
- Modify: `src/features/fill/BalancePanel.tsx`, `src/features/fill/BalancePanel.test.tsx`
- Modify: `src/i18n/fr.ts`, `src/i18n/nl.ts`, `docs/glossaire.md`
- Modify: `src/features/help/faq.fr.ts`, `src/features/help/faq.nl.ts` (entrée « Vers où on va »)

**Interfaces:**
- Produces: dans `IndicatorBalance`, nouveau champ `shiftGap: number | null` — pour `pctNight` et `pctWeekend` : `round((heuresIndicateur_after − target/100 × totalHours_after) / 12)` sur la période « avec ce mois » ; `null` pour `penibilite`, si `target` ou les métriques sont absents, ou si totalHours = 0.
- Produces: `export function penibiliteWord(ib: IndicatorBalance, thresholds): 'ok' | 'aLittleTooHeavy' | 'muchTooHeavy' | 'tooLight' | 'unknown'` dans `balance.ts` (écart `after − target` : < orange en valeur absolue → ok ; ≥ rouge → muchTooHeavy ; ≥ orange → aLittleTooHeavy ; ≤ −orange → tooLight).
- `DoctorBalance` « dans la cible » = shiftGap nuits et week-ends dans [−1, 1] et pénibilité `ok` (remplace `isInTarget` du panneau).

- [ ] **Step 1: Tests domaine (échouent)** — dans `balance.test.ts` : `shiftGap` = +2 pour 10 shifts de 12 h dont 6 nuits avec cible 42 % (6 − 4,2 = 1,8 → 2) ; = −4 pour 19 shifts dont 4 nuits (4 − 7,98 → −4) ; `null` pour pénibilité et pour un médecin sans shift ; `penibiliteWord` avec `pen_orange` 0.05 / `pen_rouge` 0.1 : écart 0.03 → ok, 0.06 → aLittleTooHeavy, 0.12 → muchTooHeavy, −0.07 → tooLight.
- [ ] **Step 2:** `npx vitest run src/domain/balance.test.ts` → FAIL (champ/fonction absents).
- [ ] **Step 3:** Implémenter `shiftGap` et `penibiliteWord` dans `balance.ts` (les heures viennent de `DoctorMetrics.nightHours` / `weekendHours` / `totalHours` de la période « after »).
- [ ] **Step 4:** `npx vitest run src/domain/balance.test.ts` → PASS.
- [ ] **Step 5: Tests panneau (échouent)** — dans `BalancePanel.test.tsx`, FR : une carte affiche « Nuits » + « 2 de trop » + « lui en donner moins » ; une autre « il en manque 4 » + « lui en donner plus » ; « il en manque 1 » n'apparaît jamais (±1 → « ✓ juste ») ; petit texte « 52 % · cible 42 % » ; pénibilité « un peu trop de shifts lourds » ; ligne « Ce mois-ci » en `--color-danger` quand un indicateur est `further`, `--color-success` quand seulement `closer` ; regroupement « ✓ 3 médecins sont dans la cible » ; un test NL équivalent.
- [ ] **Step 6:** Réécrire `DoctorCard` dans `BalancePanel.tsx` selon le croquis du spec (icônes 🌙 📅 ⚖️ décoratives `aria-hidden`, texte toujours présent : la couleur ne porte jamais seule le sens). Libellés FR exacts : « ✓ juste », « {n} de trop », « il en manque {n} », « lui en donner moins », « lui en donner plus », « lui en donner 1 de plus » (n = 1 n'arrive pas puisque ±1 = juste — garder la forme plurielle simple), « un peu trop de shifts lourds », « beaucoup trop de shifts lourds », « lui en donner des plus légers », « pas assez de shifts lourds », « il peut en prendre des plus lourds », « cible {v} », « Ce mois-ci : », « {indicateur} se rapproche(nt) de la cible » / « s'éloigne(nt) de la cible », « ✓ {n} médecins sont dans la cible ». NL : traductions naturelles flamandes cohérentes avec `nl.ts` et le glossaire.
- [ ] **Step 7:** Mettre à jour l'entrée FAQ « Vers où on va » FR/NL (en shifts, pénibilité en mots, cible en petit) ; citations « … » valides.
- [ ] **Step 8:** `npx vitest run && npx tsc -b && npm run build && npm run test:largeur` → tout vert, « Aucun débordement ».
- [ ] **Step 9: Commit** (trailers du projet).
