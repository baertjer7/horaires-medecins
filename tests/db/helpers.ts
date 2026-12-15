import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import pg from 'pg'

const ROOT = resolve(import.meta.dirname, '../..')
// Le défaut de DATABASE_URL doit rester synchronisé avec scripts/db-test.sh (port 54329).
const ADMIN_URL = process.env.DATABASE_URL ?? 'postgres://postgres@127.0.0.1:54329/postgres'
const DB_NAME = 'horaires_test'

function urlFor(db: string): string {
  const u = new URL(ADMIN_URL)
  u.pathname = `/${db}`
  return u.toString()
}

let pool: pg.Pool | null = null

function getPool(): pg.Pool {
  pool ??= new pg.Pool({ connectionString: urlFor(DB_NAME), max: 5 })
  return pool
}

function sqlFiles(dir: string): string[] {
  const full = join(ROOT, dir)
  if (!existsSync(full)) return []
  return readdirSync(full)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((f) => join(full, f))
}

/** Recrée la base de test, applique le shim, les migrations puis les seeds. */
export async function resetDb(): Promise<void> {
  if (pool) {
    await pool.end()
    pool = null
  }
  const admin = new pg.Client({ connectionString: ADMIN_URL })
  await admin.connect()
  try {
    await admin.query(`drop database if exists ${DB_NAME} with (force)`)
    await admin.query(`create database ${DB_NAME}`)
  } finally {
    await admin.end()
  }
  const files = [
    join(ROOT, 'supabase/tests/shim.sql'),
    ...sqlFiles('supabase/migrations'),
    ...sqlFiles('supabase/seed'),
  ]
  const c = new pg.Client({ connectionString: urlFor(DB_NAME) })
  await c.connect()
  try {
    for (const f of files) await c.query(readFileSync(f, 'utf8'))
  } finally {
    await c.end()
  }
}

export async function closeDb(): Promise<void> {
  if (pool) {
    await pool.end()
    pool = null
  }
}

async function inTransaction<T>(
  setup: (c: pg.PoolClient) => Promise<void>,
  fn: (c: pg.ClientBase) => Promise<T>,
): Promise<T> {
  const c = await getPool().connect()
  try {
    await c.query('begin')
    await setup(c)
    const result = await fn(c)
    await c.query('commit')
    return result
  } catch (e) {
    await c.query('rollback').catch(() => {})
    throw e
  } finally {
    c.release()
  }
}

/** Exécute fn comme l'utilisateur donné (null = anon), RLS appliquée. */
export function asUser<T>(userId: string | null, fn: (c: pg.ClientBase) => Promise<T>): Promise<T> {
  return inTransaction(async (c) => {
    if (userId === null) {
      await c.query('set local role anon')
      await c.query(`select set_config('request.jwt.claims', '{"role":"anon"}', true)`)
    } else {
      await c.query('set local role authenticated')
      const claims = JSON.stringify({ sub: userId, role: 'authenticated' })
      await c.query(`select set_config('request.jwt.claims', $1, true)`, [claims])
    }
  }, fn)
}

/** Exécute fn avec le rôle propriétaire (contourne RLS). */
export function asService<T>(fn: (c: pg.ClientBase) => Promise<T>): Promise<T> {
  return inTransaction(async () => {}, fn)
}

export interface CreateDoctorOpts {
  name: string
  role?: 'utilisateur' | 'admin1' | 'admin2'
  /** Médecin extérieur sans login. */
  external?: boolean
  /** Médecin autorisé : is_external = true, mais avec login. */
  authorized?: boolean
  /** Médecin occasionnel : is_occasional = true, avec login. */
  occasional?: boolean
  startDate?: string
  endDate?: string
}

/** Insère auth.users (sauf externe) et public.doctors. */
export async function createDoctor(
  opts: CreateDoctorOpts,
): Promise<{ doctorId: string; userId: string | null }> {
  return asService(async (c) => {
    let userId: string | null = null
    let email: string | null = null
    if (!opts.external) {
      email = `${opts.name.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@test.local`
      const r = await c.query('insert into auth.users (email) values ($1) returning id', [email])
      userId = r.rows[0].id as string
    }
    const d = await c.query(
      `insert into public.doctors
         (user_id, display_name, short_name, color, email, role, is_external, is_occasional, start_date, end_date)
       values ($1, $2, $2, '#888888', $3, $4, $5, $8, coalesce($6::date, current_date), $7)
       returning id`,
      [
        userId,
        opts.name,
        email,
        opts.role ?? 'utilisateur',
        (opts.external ?? false) || (opts.authorized ?? false),
        opts.startDate ?? null,
        opts.endDate ?? null,
        opts.occasional ?? false,
      ],
    )
    return { doctorId: d.rows[0].id as string, userId }
  })
}
