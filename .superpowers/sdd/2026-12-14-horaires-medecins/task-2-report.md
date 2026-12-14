# Task 2 report
Implemented: scripts/db-test.sh (finds PG bin, uses `runuser -u postgres` when root, port 54329, trust auth, idempotent),
supabase/tests/shim.sql, vitest.db.config.ts, tests/db/helpers.ts (resetDb tolerant of missing migrations/seed dir, asUser, asService, createDoctor, closeDb),
tests/db/smoke.test.ts, `test:db` script, CI job `test-db`, pg + @types/pg, .gitignore typo fixed.
Tests: `npm run test:db` 2/2 pass (run twice, idempotent); `npm test` 1/1; typecheck clean.
Notes: DATABASE_URL defaults in helpers (script's export can't reach vitest via `&&`). createDoctor assumes doctors columns user_id,name,short_name,role,is_external,start_date,end_date (untested until Task 3 migrations).

## Fix round 1
createDoctor now inserts display_name, short_name, color ('#888888'), email (null for externals), role, is_external, start_date (coalesce to current_date), end_date. Added comment that default DATABASE_URL must match scripts/db-test.sh.
Ran `npm run typecheck` (clean) and `npm run test:db` (2/2 pass). createDoctor itself untestable until Task 3.
