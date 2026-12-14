import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest'
import type pg from 'pg'
import { asService, asUser, closeDb, createDoctor, resetDb } from './helpers'

let admin: { doctorId: string; userId: string }
let user: { doctorId: string; userId: string }
let target: { doctorId: string; userId: string | null }
let other: { doctorId: string; userId: string | null }

beforeAll(resetDb)
afterAll(closeDb)

beforeEach(async () => {
  await resetDb()
  const a = await createDoctor({ name: 'Admin', role: 'admin1' })
  const u = await createDoctor({ name: 'Dupont' })
  admin = { doctorId: a.doctorId, userId: a.userId! }
  user = { doctorId: u.doctorId, userId: u.userId! }
  target = await createDoctor({ name: 'Martin' })
  other = await createDoctor({ name: 'Leroy' })
})

const del = (userId: string, doctorId: string) =>
  asUser(userId, (c) => c.query('select public.delete_doctor($1) as user_id', [doctorId]))

const count = (table: string, where: string, params: unknown[]) =>
  asService((c) => c.query(`select count(*)::int as n from ${table} where ${where}`, params)).then(
    (r) => r.rows[0].n as number,
  )

async function addCampaign(c: pg.ClientBase): Promise<string> {
  const r = await c.query(
    `insert into campaigns (kind, first_month, last_month) values ('desiderata', '2027-02-01', '2027-02-01') returning id`,
  )
  return r.rows[0].id as string
}

async function addAssignment(c: pg.ClientBase, doctorId: string | null, post = 'J1', date = '2027-02-02') {
  const r = await c.query(
    `insert into assignments (date, post, doctor_id) values ($1, $2, $3) returning id`,
    [date, post, doctorId],
  )
  return r.rows[0].id as string
}

async function addRequest(c: pg.ClientBase, requester: string, extra = '', extraVal: unknown = null) {
  const a = await addAssignment(c, requester, 'J2', '2027-02-03')
  const r = await c.query(
    `insert into exchange_requests (kind, mode, requester_id, assignment_id ${extra ? ', ' + extra : ''})
     values ('cession', 'cantonade', $1, $2 ${extra ? ', $3' : ''}) returning id`,
    extra ? [requester, a, extraVal] : [requester, a],
  )
  return { requestId: r.rows[0].id as string, assignmentId: a }
}

test('un admin supprime un médecin sans historique : ligne, desiderata et notifications supprimés', async () => {
  await asService(async (c) => {
    const camp = await addCampaign(c)
    await c.query(`insert into desiderata (doctor_id, campaign_id, date, part) values ($1, $2, '2027-02-10', 'jour')`, [
      target.doctorId,
      camp,
    ])
    await c.query(`insert into notifications (doctor_id, kind, message) values ($1, 'x', 'x')`, [target.doctorId])
  })
  const r = await del(admin.userId, target.doctorId)
  expect(r.rows[0].user_id).toBe(target.userId)
  expect(await count('doctors', 'id = $1', [target.doctorId])).toBe(0)
  expect(await count('desiderata', 'doctor_id = $1', [target.doctorId])).toBe(0)
  expect(await count('notifications', 'doctor_id = $1', [target.doctorId])).toBe(0)
})

test('un médecin extérieur (sans login) renvoie null', async () => {
  const ext = await createDoctor({ name: 'Externe', external: true })
  const r = await del(admin.userId, ext.doctorId)
  expect(r.rows[0].user_id).toBeNull()
  expect(await count('doctors', 'id = $1', [ext.doctorId])).toBe(0)
})

test("le journal est conservé : actor_doctor_id passe à null, la suppression est tracée au nom de l'admin", async () => {
  // Le médecin (ex-admin) a laissé une trace dans le journal.
  await asService((c) => c.query(`update doctors set role = 'admin2' where id = $1`, [target.doctorId]))
  await asUser(target.userId!, (c) => c.query(`update doctors set short_name = 'Martin2' where id = $1`, [other.doctorId]))
  const before = await count('audit_log', 'actor_doctor_id = $1', [target.doctorId])
  expect(before).toBeGreaterThan(0)
  const total = await count('audit_log', 'true', [])

  await del(admin.userId, target.doctorId)

  expect(await count('audit_log', 'actor_doctor_id = $1', [target.doctorId])).toBe(0)
  expect(await count('audit_log', 'actor_doctor_id is null and actor is not null', [])).toBeGreaterThanOrEqual(before)
  expect(await count('audit_log', 'true', [])).toBeGreaterThan(total)
  expect(
    await count(
      'audit_log',
      `table_name = 'doctors' and action = 'DELETE' and row_id = $1 and actor = $2 and actor_doctor_id = $3`,
      [target.doctorId, admin.userId, admin.doctorId],
    ),
  ).toBe(1)
})

describe('historique : refus', () => {
  const blockers: [string, (c: pg.ClientBase) => Promise<unknown>][] = [
    ['un shift', (c) => addAssignment(c, target.doctorId)],
    [
      'une demande de congé',
      (c) =>
        c.query(`insert into leave_requests (doctor_id, start_date, end_date) values ($1, '2027-03-01', '2027-03-02')`, [
          target.doctorId,
        ]),
    ],
    [
      'un congé décidé par lui',
      async (c) => {
        // Le trigger pose decided_by à l'insertion ; on le fixe ensuite (update hors « status »).
        await c.query(
          `insert into leave_requests (doctor_id, start_date, end_date, status)
           values ($1, '2027-03-01', '2027-03-02', 'valide')`,
          [other.doctorId],
        )
        await c.query(`update leave_requests set decided_by = $1 where doctor_id = $2`, [target.doctorId, other.doctorId])
      },
    ],
    ['un échange comme demandeur', (c) => addRequest(c, target.doctorId)],
    ['un échange comme cible', async (c) => {
      const a = await addAssignment(c, other.doctorId, 'N1', '2027-02-04')
      const t = await addAssignment(c, null, 'N2', '2027-02-04')
      await c.query(
        `insert into exchange_requests (kind, mode, requester_id, assignment_id, target_doctor_id)
         values ('cession', 'cible', $1, $2, $3)`,
        [other.doctorId, a, target.doctorId],
      )
      return t
    }],
    ['un échange comme repreneur', async (c) => {
      const { requestId } = await addRequest(c, other.doctorId)
      await c.query(`update exchange_requests set taker_id = $2 where id = $1`, [requestId, target.doctorId])
    }],
    ['une offre', async (c) => {
      const { requestId } = await addRequest(c, other.doctorId)
      const a = await addAssignment(c, null, 'J1', '2027-02-05')
      await c.query(
        `insert into exchange_offers (request_id, offerer_id, offered_assignment_id) values ($1, $2, $3)`,
        [requestId, target.doctorId, a],
      )
    }],
    [
      'une alerte retirée le concernant',
      (c) =>
        c.query(
          `insert into alert_dismissals (signature, rule, doctor_id, date, dismissed_by)
           values ('s1', 'double_jour', $1, '2027-01-04', $2)`,
          [target.doctorId, admin.doctorId],
        ),
    ],
    [
      'une alerte retirée par lui',
      (c) =>
        c.query(
          `insert into alert_dismissals (signature, rule, doctor_id, date, dismissed_by)
           values ('s2', 'double_jour', $1, '2027-01-04', $2)`,
          [other.doctorId, target.doctorId],
        ),
    ],
  ]

  test.each(blockers)('%s bloque la suppression (rien n’est supprimé)', async (_label, setup) => {
    await asService(async (c) => {
      await c.query(`insert into notifications (doctor_id, kind, message) values ($1, 'x', 'x')`, [target.doctorId])
      await setup(c)
    })
    await expect(del(admin.userId, target.doctorId)).rejects.toThrow(/historique/)
    expect(await count('doctors', 'id = $1', [target.doctorId])).toBe(1)
    expect(await count('notifications', 'doctor_id = $1', [target.doctorId])).toBe(1)
  })
})

test('un utilisateur ne peut pas supprimer un médecin', async () => {
  await expect(del(user.userId, target.doctorId)).rejects.toThrow(/Réservé aux admins/)
  expect(await count('doctors', 'id = $1', [target.doctorId])).toBe(1)
})

test('anon ne peut pas appeler la fonction', async () => {
  await expect(
    asUser(null, (c) => c.query('select public.delete_doctor($1)', [target.doctorId])),
  ).rejects.toThrow(/permission denied/)
})

test('un utilisateur n’a aucun DELETE direct sur doctors', async () => {
  await expect(asUser(user.userId, (c) => c.query('delete from doctors where id = $1', [target.doctorId]))).rejects.toThrow(
    /permission denied/,
  )
})

test('un admin ne peut pas se supprimer lui-même', async () => {
  await expect(del(admin.userId, admin.doctorId)).rejects.toThrow(/soi_meme/)
  expect(await count('doctors', 'id = $1', [admin.doctorId])).toBe(1)
})

test('médecin inconnu', async () => {
  await expect(del(admin.userId, '00000000-0000-0000-0000-000000000000')).rejects.toThrow(/inconnu/)
})
