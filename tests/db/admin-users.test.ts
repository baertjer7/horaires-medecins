import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { asService, asUser, closeDb, createDoctor, resetDb } from './helpers'

// L'Edge Function admin-users écrit dans doctors avec le JWT de l'admin appelant
// (et non la clé service) : le journal doit donc nommer cet admin.

let admin: { doctorId: string; userId: string }
let user: { doctorId: string; userId: string }

beforeAll(resetDb)
afterAll(closeDb)

beforeEach(async () => {
  await resetDb()
  const a = await createDoctor({ name: 'Admin', role: 'admin2' })
  const u = await createDoctor({ name: 'Dupont' })
  admin = { doctorId: a.doctorId, userId: a.userId! }
  user = { doctorId: u.doctorId, userId: u.userId! }
})

function auditFor(rowId: string) {
  return asService((c) =>
    c.query(
      `select action, actor from audit_log where table_name = 'doctors' and row_id = $1 order by id`,
      [rowId],
    ),
  ).then((r) => r.rows as { action: string; actor: string | null }[])
}

test('création et départ par un admin : le journal enregistre cet admin', async () => {
  const inserted = await asUser(admin.userId, (c) =>
    c.query(
      `insert into doctors (display_name, short_name, color, is_external, must_change_password, start_date)
       values ('Paul Durand', 'Durand', '5', true, false, '2027-01-01') returning id`,
    ),
  )
  const id = inserted.rows[0].id as string
  await asUser(admin.userId, (c) => c.query(`update doctors set end_date = '2027-06-30' where id = $1`, [id]))

  expect(await auditFor(id)).toEqual([
    { action: 'INSERT', actor: admin.userId },
    { action: 'UPDATE', actor: admin.userId },
  ])
})

test('réinitialisation (must_change_password) par un admin : acteur tracé', async () => {
  await asUser(admin.userId, (c) =>
    c.query(`update doctors set must_change_password = true where id = $1`, [user.doctorId]),
  )
  const log = await auditFor(user.doctorId)
  expect(log.at(-1)).toEqual({ action: 'UPDATE', actor: admin.userId })
})

test('un utilisateur ne peut pas créer de médecin', async () => {
  await expect(
    asUser(user.userId, (c) =>
      c.query(`insert into doctors (display_name, short_name, color) values ('X Y', 'Y', '1')`),
    ),
  ).rejects.toThrow(/row-level security/)
})
