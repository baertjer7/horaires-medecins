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

const SIGNATURE = 'double_jour|d1|2027-01-04|a1,a2'

function dismiss(userId: string, signature = SIGNATURE) {
  return asUser(userId, (c) =>
    c.query(
      `insert into alert_dismissals (signature, rule, doctor_id, date, comment, dismissed_by)
       values ($1, 'double_jour', $2, '2027-01-04', 'ok', $3)`,
      [signature, user.doctorId, admin.doctorId],
    ),
  )
}

test('un utilisateur ne peut pas retirer une alerte', async () => {
  await expect(dismiss(user.userId)).rejects.toThrow(/row-level security|permission denied/)
})

test('un admin retire une alerte, tout le monde la lit, et le retrait est journalisé', async () => {
  await dismiss(admin.userId)
  const read = await asUser(user.userId, (c) => c.query('select signature from alert_dismissals'))
  expect(read.rows.map((r) => r.signature)).toEqual([SIGNATURE])
  const log = await asService((c) =>
    c.query(`select row_id, action from audit_log where table_name = 'alert_dismissals'`),
  )
  expect(log.rows).toEqual([{ row_id: SIGNATURE, action: 'INSERT' }])
})

test('un utilisateur ne peut ni modifier ni supprimer un retrait', async () => {
  await dismiss(admin.userId)
  const upd = await asUser(user.userId, (c) => c.query(`update alert_dismissals set comment = 'x'`))
  expect(upd.rowCount).toBe(0)
  await expect(asUser(user.userId, (c) => c.query('delete from alert_dismissals'))).rejects.toThrow(
    /permission denied/,
  )
  const left = await asService((c) => c.query('select comment from alert_dismissals'))
  expect(left.rows).toEqual([{ comment: 'ok' }])
})

test('un admin ne peut pas supprimer un retrait', async () => {
  await dismiss(admin.userId)
  await expect(
    asUser(admin.userId, (c) => c.query('delete from alert_dismissals where signature = $1', [SIGNATURE])),
  ).rejects.toThrow(/permission denied/)
  const left = await asService((c) => c.query('select 1 from alert_dismissals'))
  expect(left.rowCount).toBe(1)
})

test("un admin ne peut pas attribuer un retrait à quelqu'un d'autre", async () => {
  await expect(
    asUser(admin.userId, (c) =>
      c.query(
        `insert into alert_dismissals (signature, rule, doctor_id, date, dismissed_by)
         values ('s', 'double_jour', $1, '2027-01-04', $1)`,
        [user.doctorId],
      ),
    ),
  ).rejects.toThrow(/row-level security/)
})

test('anon ne lit rien', async () => {
  await expect(asUser(null, (c) => c.query('select 1 from alert_dismissals'))).rejects.toThrow(
    /permission denied/,
  )
})
