# Décisions prises pendant la construction

Ce document garde la trace des choix faits à la place de l'utilisateur pendant la construction (avec ce qu'ils coûtent s'ils sont faux) et des petits défauts connus laissés pour plus tard. Rédigé en anglais technique, tel que tenu pendant la construction.

## Rulings

- Ruling: Task 1 CI runs typecheck+test+build only; Task 2 adds the test:db job — test:db does not exist before Task 2 — cost if wrong: none.
- Ruling: Task 11 excludes supabase/functions/**/index.ts from tsconfig; only logic.ts is tested by vitest — Deno runtime imports — cost if wrong: edge fn type errors caught only at deploy.
- Ruling: Task 18 desiderata alerts visible to admins + concerned doctor only — spec §5.0/§9 desiderata confidentiality outranks §7 "visible de tous" — cost if wrong: small UI change.
- Ruling: Task 3 — no DELETE policy/grant on doctors and assignments — spec 'rien n'est supprimé physiquement'; empty post = doctor_id null — cost if wrong: re-add policy.
- Ruling: Task 6 deviationLevel uses >= at thresholds — natural reading of 'seuil' — cost if wrong: trivial.
- Ruling: Task 8 interpretations accepted (desiderata matches part; label match; added holidays share label — deferred minor: added holidays match each other by label).
- Ruling: doctors.color stores a palette key '1'..'16'; UI renders var(--doctor-<key>) from src/theme.css — keeps all visual values in the theme file (user wants design edits in code) — cost if wrong: migrate column values.
- Ruling: Task 11 — admin cannot remove own login / change own role (avoid lock-out) — cost if wrong: small UI change.
- Ruling: Task 11 — externals can get a departure date ("Marquer comme parti") — spec "départs" applies to all doctors — cost if wrong: trivial.
- Ruling: Task 11 self-role-change guard UI-only (admins trusted; DB-level guard not worth a trigger now) — cost if wrong: an admin could demote self via API.
- Ruling: Task 14 caducity set by assignments trigger (raise rolls back) — accepted, behaviourally equivalent — cost if wrong: none.
- Ruling: Task 14 admin_cancel_exchange has no month/date checks — admin correction, app never refuses, closed-month guard flags it — cost if wrong: small.
- Ruling: Task 14 no offer-withdraw RPC — not in spec — deferred minor.
- Ruling: Task 16 — no admin DELETE on leave_requests/desiderata/campaigns (cancel = status 'annule') — spec no physical delete — cost if wrong: small.
- Ruling: Task 16 — no re-notify on campaign reopen / month re-publish; deadline nullable — acceptable.
- Ruling: Task 19 Total column = doctor's hours as % of group mean (group=100 %), hours small — spec lists 'total' without formula — cost if wrong: small display change.
- Ruling: Task 20 threshold bounds pct 0–100, pen 0–1, rouge ≥ orange — brief silent — cost if wrong: trivial.
- Ruling: final review #6 self-service password reset by e-mail not built (admin reset only; HashRouter clashes with recovery tokens) — surfaced to user — cost if wrong: add a reset flow later.
- Ruling: final review #10 exchange of a day post already in progress today allowed — trivial — cost if wrong: one-line date check.
- Ruling: final review #9 backup exportWorkbook.mjs is a bundled copy; regeneration documented in backup README — cost if wrong: drift until regenerated.
- User decision: password reset stays admin-only (« fais au plus simple »); add login hint « Mot de passe oublié ? Demandez à un admin. » after fix wave.

## Deferred minors

- Task 1 —: .gitignore `dev-dev-dist` typo (fix in Task 2), ci on pull_request, favicon dup in make-icons.
- Task 2 —: createDoctor color hardcoded '#888888' (Task 3: color NOT unique, ok); default URL duplicated in helpers/db-test.sh (commented); TMPDIR traversal edge case.
- Task 3 —: guard creates month row before RLS check (rolled back); admin1/admin2 identical rights (per spec).
- Task 4 —: vacuous addDays assertion calendar.test.ts:65.
- Task 5 —: add vendredi J3 / lundi N1 test cases.
- Task 6 —: no test at exact threshold (>=); externes test only checks pctNight; TDD RED not recorded.
- Task 7 —: key.split('|') assumption; no year-boundary nuit_puis_jour test; multi-rule-on-one-post test.
- Task 8 —: shared counts object in upcomingHolidays; addMonthsFirst invalid day (2027-02-31); N+1 computeEquity per candidate (memoise in UI); holidaysOfYear wrapper; test gaps (year-crossing upcoming, on-leave ordering).
- Task 9 —: mid-year departure test in leaveStats; pctSchoolHoliday scale 0–100 (display); implicit falsy check l.207.
- Task 10 —: ChangePassword RPC-fail retry stuck; getMyDoctor failure swallowed; onAuthStateChange only SIGNED_OUT; prod build silently uses placeholder supabase URL (warn/deploy check in Task 24); fieldClass/buttonClass exported from LoginPage; /statistiques test name.
- Task 11 —: edge fn never executed (no Deno) → verify at deploy (Task 24); FK set-null logged with NULL actor; remove_login partial state if deleteUser fails (retry idempotent); message strings duplicated Deno/src; role self-change UI-only.
- Task 12 — → carried to Task 13: swipe bubbling from HighlightBar; alerts miss month-edge (fetch ±1 day margin); highlight Set not resynced if me loads late. Others: useFitText untested; setMonthStatus resets closed_at; long names ellipsis on Linux fonts.
- Task 13 —: year-load failure → panel stuck "Chargement…" + error hidden; overlay swipe changes month; dialog a11y (aria-modal/Escape); badge tests; isActiveOn duplicated.
- Task 14 —: echanges.test.ts formatting (double quotes/semicolons); untested offre_indisponible / ecartee-on-change / non-concurrent deja_reprise; echange_annule not sent to admins.
- Task 15 —: reload race; months queried 3×; closed requests accumulate; dialog a11y/busy backdrop; test gaps (Refuser, guard failure, badge refresh).
- Task 16 —: leave campaign_id not checked open/covering; decided_by/at not cleared on back-transition; unpublish→republish re-notifies mois_publie; fragile n[0] test; missing desiderata update/foreign insert tests.
- Task 17 —: RLS-filtered DELETE silent no-op (add .select + throw); LeaveValidation double-click (await reload); tests for adminCancelLeave/adminSetLeave/withdraw; shared.tsx duplicates PlanningPage helpers; no notification on admin cancel of leave.
- Task 18 —: badge heavy reload; badge count test gaps; FillMode dismissed test; admin UPDATE on alert_dismissals can rewrite dismissed_by/signature (out-of-scope, final review).
- Task 19 —: no test for today cutoff; Total % not asserted; DoctorSheet '0 h' for unpublished months vs '—'; departed/moyenne UI untested; DoctorSheet Escape/focus trap; UpcomingHolidays same array for lastYear (comment).
- Task 20 —: add() clears field after failed save; stale removed label; Number() accepts 1e1/0x10; school holiday delete without confirm; tests missing Rétablir/re-add/remove-added/holiday save failure.
- Task 21 —: férié shading untested; closedAt TZ fixture; footer + share-icon tests; no RED run.
- Task 22 —: journal tests assert mocks only; describeAudit mostly untested; chunked fetch truncates if max-rows < 1000; no snapshot across tables; exportWorkbook imports ../domain/audit (Task 23 must bundle).
- Task 23 —: max-rows<1000 truncation; restore FKs to auth.users unvalidated; CSV formula injection; literal BOM char.
- Task 24 —: guide UI labels unverified on real Supabase; edge fn create/reset/remove paths unexercised; duplicate short_name note.
- Final fix wave — mois_publie badge cleared on landing /planning.

## À vérifier à la mise en ligne

- Fonction admin-users : créer, réinitialiser et retirer un compte de test (jamais exécuté sur un vrai Supabase).
- Écran Échanges avec une demande réelle (liens PostgREST entre tables).
- Libellés des menus Supabase/GitHub du guide.
- Dates des vacances scolaires flamandes contre la source officielle.
- Réglage max-rows de Supabase ≥ 1000 (lectures par paquets de 1000).
