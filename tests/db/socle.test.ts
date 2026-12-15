import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { asService, asUser, closeDb, createDoctor, resetDb } from './helpers'

let admin: { doctorId: string; userId: string }
let user: { doctorId: string; userId: string }

beforeAll(resetDb)
afterAll(closeDb)

beforeEach(async () => {
  await resetDb()
  const a = await createDoctor({ name: 'Admin', role: 'admin1' })
  const u = await createDoctor({ name: 'Dupont' })
  admin = { doctorId: a.doctorId, userId: a.userId! }
  user = { doctorId: u.doctorId, userId: u.userId! }
})

async function insertPost(date: string, post: string, doctorId: string): Promise<string> {
  const r = await asUser(admin.userId, (c) =>
    c.query('insert into assignments (date, post, doctor_id) values ($1, $2, $3) returning id', [
      date,
      post,
      doctorId,
    ]),
  )
  return r.rows[0].id as string
}

test('un utilisateur ne voit pas les postes d’un mois en préparation', async () => {
  await insertPost('2027-01-15', 'J1', user.doctorId)
  const status = await asService((c) =>
    c.query('select status from months where year = 2027 and month = 1'),
  )
  expect(status.rows[0].status).toBe('preparation')

  const count = () =>
    asUser(user.userId, (c) => c.query('select count(*)::int as n from assignments')).then(
      (r) => r.rows[0].n as number,
    )
  expect(await count()).toBe(0)

  await asUser(admin.userId, (c) =>
    c.query(`update months set status = 'publie' where year = 2027 and month = 1`),
  )
  expect(await count()).toBe(1)
})

test('historique des fériés Or : un utilisateur ne lit, aux dates demandées, que les mois publiés', async () => {
  // La requête de l'app : « date in (…) » sur plusieurs années (carte « Mes fériés », rotation de Noël).
  await insertPost('2025-12-25', 'J1', user.doctorId)
  await insertPost('2026-12-25', 'J1', user.doctorId)
  await insertPost('2026-12-26', 'J1', user.doctorId) // pas une date demandée
  await asUser(admin.userId, (c) =>
    c.query(`update months set status = 'publie' where year = 2025 and month = 12`),
  )
  const dates = ['2025-12-24', '2025-12-25', '2026-12-24', '2026-12-25']
  const read = (userId: string) =>
    asUser(userId, (c) =>
      c.query('select date::text as date from assignments where date = any($1::date[]) order by date', [dates]),
    ).then((r) => r.rows.map((x) => x.date as string))
  expect(await read(user.userId)).toEqual(['2025-12-25']) // 2026-12 en préparation : masqué par la RLS
  expect(await read(admin.userId)).toEqual(['2025-12-25', '2026-12-25'])
})

test('un utilisateur ne peut pas écrire un poste', async () => {
  await expect(
    asUser(user.userId, (c) =>
      c.query(`insert into assignments (date, post, doctor_id) values ('2027-01-15', 'J1', $1)`, [
        user.doctorId,
      ]),
    ),
  ).rejects.toThrow(/row-level security/)
})

test('chaque modification est journalisée', async () => {
  const other = await createDoctor({ name: 'Martin' })
  const id = await insertPost('2027-01-15', 'J1', user.doctorId)
  await asUser(admin.userId, (c) =>
    c.query('update assignments set doctor_id = $1 where id = $2', [other.doctorId, id]),
  )
  const log = await asService((c) =>
    c.query(
      `select actor, before, after from audit_log
       where table_name = 'assignments' and row_id = $1 and action = 'UPDATE'`,
      [id],
    ),
  )
  expect(log.rows).toHaveLength(1)
  expect(log.rows[0].before.doctor_id).toBe(user.doctorId)
  expect(log.rows[0].after.doctor_id).toBe(other.doctorId)
  expect(log.rows[0].actor).toBe(admin.userId)
})

test('correction après clôture', async () => {
  const id = await insertPost('2027-01-15', 'J1', user.doctorId)
  await asService((c) =>
    c.query(`update months set status = 'cloture', closed_at = now() where year = 2027 and month = 1`),
  )
  await asUser(admin.userId, (c) =>
    c.query('update assignments set doctor_id = null where id = $1', [id]),
  )
  const r = await asService((c) =>
    c.query(
      `select a.doctor_id, m.corrected_after_close from assignments a, months m
       where a.id = $1 and m.year = 2027 and m.month = 1`,
      [id],
    ),
  )
  expect(r.rows[0]).toEqual({ doctor_id: null, corrected_after_close: true })
})

test('un utilisateur ne lit pas le journal', async () => {
  await insertPost('2027-01-15', 'J1', user.doctorId)
  const total = await asService((c) => c.query('select count(*)::int as n from audit_log'))
  expect(total.rows[0].n).toBeGreaterThan(0)
  const r = await asUser(user.userId, (c) => c.query('select count(*)::int as n from audit_log'))
  expect(r.rows[0].n).toBe(0)
})

test('personne n’écrit directement dans le journal', async () => {
  await expect(
    asUser(admin.userId, (c) =>
      c.query(`insert into audit_log (table_name, action) values ('x', 'INSERT')`),
    ),
  ).rejects.toThrow(/permission denied/)
})

test('un utilisateur authentifié ne peut pas vider une table', async () => {
  await expect(
    asUser(admin.userId, (c) => c.query('truncate assignments')),
  ).rejects.toThrow(/permission denied/)
})

test('rien n’est supprimé physiquement : ni poste ni médecin', async () => {
  await insertPost('2027-01-15', 'J1', user.doctorId)
  await expect(
    asUser(admin.userId, (c) => c.query('delete from assignments')),
  ).rejects.toThrow(/permission denied/)
  await expect(
    asUser(admin.userId, (c) => c.query('delete from doctors where id = $1', [user.doctorId])),
  ).rejects.toThrow(/permission denied/)
  const r = await asService((c) =>
    c.query('select (select count(*) from assignments)::int as a, (select count(*) from doctors)::int as d'),
  )
  expect(r.rows[0]).toEqual({ a: 1, d: 2 })
})

test('un utilisateur lit les médecins mais ne peut pas les modifier', async () => {
  const r = await asUser(user.userId, (c) => c.query('select count(*)::int as n from doctors'))
  expect(r.rows[0].n).toBe(2)
  await asUser(user.userId, (c) =>
    c.query(`update doctors set role = 'admin2', must_change_password = false`),
  )
  const after = await asService((c) =>
    c.query('select role, must_change_password from doctors where id = $1', [user.doctorId]),
  )
  expect(after.rows[0]).toEqual({ role: 'utilisateur', must_change_password: true })
})

test('mark_password_changed ne touche que la ligne de l’appelant', async () => {
  await asUser(user.userId, (c) => c.query('select mark_password_changed()'))
  const r = await asService((c) =>
    c.query('select id, must_change_password from doctors order by short_name'),
  )
  const byId = Object.fromEntries(r.rows.map((x) => [x.id, x.must_change_password]))
  expect(byId[user.doctorId]).toBe(false)
  expect(byId[admin.doctorId]).toBe(true)
})

test('current_doctor_id et is_admin', async () => {
  const u = await asUser(user.userId, (c) =>
    c.query('select current_doctor_id() as id, is_admin() as adm'),
  )
  expect(u.rows[0]).toEqual({ id: user.doctorId, adm: false })
  const a = await asUser(admin.userId, (c) =>
    c.query('select current_doctor_id() as id, is_admin() as adm'),
  )
  expect(a.rows[0]).toEqual({ id: admin.doctorId, adm: true })
})

test('réglages initiaux lisibles, non modifiables par un utilisateur', async () => {
  const r = await asUser(user.userId, (c) =>
    c.query(`select value from settings where key = 'post_hours'`),
  )
  expect(r.rows[0].value).toEqual({ J1: 12, J2: 12, J3: 9, N1: 12, N2: 12 })
  await asUser(user.userId, (c) =>
    c.query(`update settings set value = '{}' where key = 'post_hours'`),
  )
  const s = await asService((c) => c.query(`select value from settings where key = 'post_hours'`))
  expect(s.rows[0].value.J3).toBe(9)
})

test('un anonyme ne lit rien', async () => {
  await expect(
    asUser(null, (c) => c.query('select count(*) from doctors')),
  ).rejects.toThrow(/permission denied/)
})

test('le journal retient le médecin auteur, même après la suppression de son login', async () => {
  const id = await insertPost('2027-01-15', 'J1', user.doctorId)
  await asService((c) => c.query('update doctors set user_id = null where id = $1', [admin.doctorId]))
  const log = await asService((c) =>
    c.query(`select actor, actor_doctor_id from audit_log where table_name = 'assignments' and row_id = $1`, [id]),
  )
  expect(log.rows[0].actor_doctor_id).toBe(admin.doctorId)
  expect(log.rows[0].actor).toBe(admin.userId)
})

test('un admin renomme un médecin (nom complet et nom dans la grille) ; un utilisateur ne peut pas', async () => {
  const r = await asUser(admin.userId, (c) =>
    c.query("update doctors set display_name = 'Jean de Leu', short_name = 'de Leu' where id = $1 returning id", [user.doctorId]),
  )
  expect(r.rowCount).toBe(1)
  const after = await asService((c) => c.query('select display_name, short_name from doctors where id = $1', [user.doctorId]))
  expect(after.rows[0]).toEqual({ display_name: 'Jean de Leu', short_name: 'de Leu' })

  const refused = await asUser(user.userId, (c) =>
    c.query("update doctors set short_name = 'Pirate' where id = $1 returning id", [user.doctorId]),
  )
  expect(refused.rowCount).toBe(0)
})
