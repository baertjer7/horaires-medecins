import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { asService, asUser, closeDb, createDoctor, resetDb } from './helpers'

interface Doc {
  doctorId: string
  userId: string
}

let admin: Doc
let A: Doc
let B: Doc

beforeAll(resetDb)
afterAll(closeDb)

async function doc(name: string, role?: 'admin1'): Promise<Doc> {
  const d = await createDoctor({ name, role })
  return { doctorId: d.doctorId, userId: d.userId! }
}

beforeEach(async () => {
  await resetDb()
  admin = await doc('Admin', 'admin1')
  A = await doc('Aubry')
  B = await doc('Bernard')
})

async function campaign(
  kind: 'conges' | 'desiderata',
  firstMonth: string,
  lastMonth: string,
): Promise<string> {
  const r = await asUser(admin.userId, (c) =>
    c.query(
      `insert into campaigns (kind, first_month, last_month, deadline)
       values ($1, $2, $3, '2096-12-31') returning id`,
      [kind, firstMonth, lastMonth],
    ),
  )
  return r.rows[0].id as string
}

async function lock(id: string): Promise<void> {
  await asUser(admin.userId, (c) =>
    c.query(`update campaigns set status = 'verrouillee' where id = $1`, [id]),
  )
}

function requestLeave(who: Doc, start: string, end: string): Promise<string> {
  return asUser(who.userId, (c) =>
    c.query(
      'insert into leave_requests (doctor_id, start_date, end_date) values ($1, $2, $3) returning id',
      [who.doctorId, start, end],
    ),
  ).then((r) => r.rows[0].id as string)
}

async function setStatus(id: string, status: string): Promise<void> {
  await asUser(admin.userId, (c) =>
    c.query('update leave_requests set status = $1 where id = $2', [status, id]),
  )
}

function addDesideratum(who: Doc, campaignId: string, date: string, part: string) {
  return asUser(who.userId, (c) =>
    c.query(
      `insert into desiderata (doctor_id, campaign_id, date, part)
       values ($1, $2, $3, $4) returning id`,
      [who.doctorId, campaignId, date, part],
    ),
  )
}

async function notifications(who: Doc): Promise<{ kind: string; message: string; link: string }[]> {
  const r = await asUser(who.userId, (c) =>
    c.query('select kind, message, link from notifications order by created_at'),
  )
  return r.rows
}

test('encodage hors campagne : refusé pour le passé, « dernière minute » pour l’avenir', async () => {
  // Hors campagne, seule une date de début déjà passée est refusée (0008).
  await expect(requestLeave(A, '2020-02-10', '2020-02-12')).rejects.toThrow(/row-level security/)

  // Une campagne de desiderata ne permet pas d'encoder un congé de campagne.
  await campaign('desiderata', '2097-02-01', '2097-02-01')
  await expect(requestLeave(A, '2020-02-10', '2020-02-12')).rejects.toThrow(/row-level security/)

  const id = await campaign('conges', '2097-02-01', '2097-03-01')
  const lastMinute = async (rid: string) =>
    (await asService((c) => c.query('select last_minute from leave_requests where id = $1', [rid])))
      .rows[0].last_minute as boolean
  expect(await lastMinute(await requestLeave(A, '2097-02-10', '2097-02-12'))).toBe(false)

  // Avril n'a pas encore de campagne : demandé à l'avance (0013), pas de dernière minute.
  expect(await lastMinute(await requestLeave(A, '2097-03-28', '2097-04-02'))).toBe(false)
  await campaign('conges', '2097-04-01', '2097-04-01')
  expect(await lastMinute(await requestLeave(A, '2097-03-28', '2097-04-02'))).toBe(false)

  await lock(id)
  expect(await lastMinute(await requestLeave(A, '2097-02-20', '2097-02-21'))).toBe(true)
})

test('un utilisateur n’encode pas pour un autre ni un congé déjà validé', async () => {
  await campaign('conges', '2097-02-01', '2097-02-01')
  await expect(
    requestLeave({ ...B, userId: A.userId }, '2097-02-10', '2097-02-12'),
  ).rejects.toThrow(/row-level security/)
  await expect(
    asUser(A.userId, (c) =>
      c.query(
        `insert into leave_requests (doctor_id, start_date, end_date, status)
         values ($1, '2097-02-10', '2097-02-12', 'valide')`,
        [A.doctorId],
      ),
    ),
  ).rejects.toThrow(/row-level security/)
})

test('confidentialité', async () => {
  const c = await campaign('conges', '2097-02-01', '2097-02-01')
  const pending = await requestLeave(A, '2097-02-01', '2097-02-02')
  const refused = await requestLeave(A, '2097-02-03', '2097-02-04')
  const valid = await requestLeave(A, '2097-02-05', '2097-02-06')
  await lock(c)
  await setStatus(refused, 'refuse')
  await setStatus(valid, 'valide')

  const seenByB = await asUser(B.userId, (c) => c.query('select id, status from leave_requests'))
  expect(seenByB.rows).toEqual([{ id: valid, status: 'valide' }])

  const seenByA = await asUser(A.userId, (c) => c.query('select id from leave_requests'))
  expect(seenByA.rows.map((r) => r.id).sort()).toEqual([pending, refused, valid].sort())

  const d = await campaign('desiderata', '2097-03-01', '2097-03-01')
  await addDesideratum(A, d, '2097-03-10', 'jour')
  const desB = await asUser(B.userId, (c) => c.query('select * from desiderata'))
  expect(desB.rows).toHaveLength(0)
  const desAdmin = await asUser(admin.userId, (c) => c.query('select * from desiderata'))
  expect(desAdmin.rows).toHaveLength(1)
})

test('l’utilisateur ne s’auto-valide pas', async () => {
  await campaign('conges', '2097-02-01', '2097-02-01')
  const id = await requestLeave(A, '2097-02-10', '2097-02-12')
  const r = await asUser(A.userId, (c) =>
    c.query(`update leave_requests set status = 'valide' where id = $1`, [id]),
  )
  expect(r.rowCount).toBe(0)
  const status = await asService((c) =>
    c.query('select status from leave_requests where id = $1', [id]),
  )
  expect(status.rows[0].status).toBe('en_attente')
})

test('notification de décision', async () => {
  const c = await campaign('conges', '2097-02-01', '2097-02-01')
  const refused = await requestLeave(A, '2097-02-10', '2097-02-12')
  const valid = await requestLeave(A, '2097-02-20', '2097-02-21')
  const before = (await notifications(A)).filter((n) => n.kind.startsWith('conge_'))
  expect(before).toHaveLength(0)

  await lock(c)
  await asUser(admin.userId, (c) =>
    c.query(
      `update leave_requests set status = 'refuse', admin_comment = 'Trop d’absents' where id = $1`,
      [refused],
    ),
  )
  await setStatus(valid, 'valide')

  const after = (await notifications(A)).filter((n) => n.kind.startsWith('conge_'))
  expect(after.map((n) => n.kind)).toEqual(['conge_refuse', 'conge_valide'])
  expect(after[0].message).toContain('10/02/2097')
  expect(after[0].message).toContain('Trop d’absents')
  expect(after[0].link).toBe('/mes-conges')
  expect((await notifications(B)).filter((n) => n.kind.startsWith('conge_'))).toHaveLength(0)

  const decided = await asService((c) =>
    c.query('select decided_by, decided_at from leave_requests where id = $1', [refused]),
  )
  expect(decided.rows[0].decided_by).toBe(admin.doctorId)
  expect(decided.rows[0].decided_at).not.toBeNull()
})

test('retrait d’une demande en attente pendant la campagne : statut « annule », rien de supprimé', async () => {
  const id = await campaign('conges', '2097-02-01', '2097-02-01')
  const pending = await requestLeave(A, '2097-02-10', '2097-02-12')
  const valid = await requestLeave(A, '2097-02-20', '2097-02-21')
  const other = await requestLeave(A, '2097-02-24', '2097-02-25')
  // Déjà validé (posé par le service : un admin ne décide pas pendant la campagne).
  await asService((c) => c.query(`update leave_requests set status = 'valide' where id = $1`, [valid]))

  const withdraw = (who: Doc, rid: string) =>
    asUser(who.userId, (c) => c.query('select withdraw_leave_request($1)', [rid]))
  const status = async (rid: string) =>
    (await asService((c) => c.query('select status from leave_requests where id = $1', [rid]))).rows[0]
      ?.status as string | undefined

  await expect(withdraw(B, pending)).rejects.toThrow(/ne peut pas être retirée/)
  await expect(withdraw(A, valid)).rejects.toThrow(/ne peut pas être retirée/)
  await withdraw(A, pending)
  expect(await status(pending)).toBe('annule')
  expect(await status(valid)).toBe('valide')
  await expect(withdraw(A, pending)).rejects.toThrow(/ne peut pas être retirée/)

  await lock(id)
  await expect(withdraw(A, other)).rejects.toThrow(/ne peut pas être retirée/)
  expect(await status(other)).toBe('en_attente')

  // Plus de suppression physique, ni d'annulation directe (qui permettrait d'autres changements).
  await expect(
    asUser(A.userId, (c) => c.query('delete from leave_requests where id = $1', [other])),
  ).rejects.toThrow(/permission denied/)
  const direct = await asUser(A.userId, (c) =>
    c.query(`update leave_requests set status = 'annule' where id = $1`, [other]),
  )
  expect(direct.rowCount).toBe(0)

  const log = await asService((c) =>
    c.query(
      `select action, actor_doctor_id, after ->> 'status' as status from audit_log
       where table_name = 'leave_requests' and row_id = $1 and action <> 'INSERT'`,
      [pending],
    ),
  )
  expect(log.rows).toEqual([{ action: 'UPDATE', actor_doctor_id: A.doctorId, status: 'annule' }])
})

test('desiderata jour/nuit', async () => {
  const id = await campaign('desiderata', '2097-03-01', '2097-03-01')
  await addDesideratum(A, id, '2097-03-10', 'jour')
  await addDesideratum(A, id, '2097-03-10', 'nuit')
  await expect(addDesideratum(A, id, '2097-03-10', 'jour')).rejects.toThrow(/unique/)
  const mine = await asUser(A.userId, (c) =>
    c.query('select part from desiderata where date = $1 order by part', ['2097-03-10']),
  )
  expect(mine.rows.map((r) => r.part)).toEqual(['jour', 'nuit'])
})

test('desiderata hors campagne refusés, retrait journalisé', async () => {
  const id = await campaign('desiderata', '2097-03-01', '2097-03-01')
  const conges = await campaign('conges', '2097-04-01', '2097-04-01')
  await expect(addDesideratum(A, id, '2097-04-10', 'jour')).rejects.toThrow(/row-level security/)
  await expect(addDesideratum(A, conges, '2097-04-10', 'jour')).rejects.toThrow(
    /row-level security/,
  )
  await expect(
    addDesideratum({ ...B, userId: A.userId }, id, '2097-03-10', 'jour'),
  ).rejects.toThrow(/row-level security/)

  const r = await addDesideratum(A, id, '2097-03-10', 'jour')
  const kept = await addDesideratum(A, id, '2097-03-11', 'nuit')
  const desId = r.rows[0].id as string
  const del = await asUser(A.userId, (c) =>
    c.query('delete from desiderata where id = $1', [desId]),
  )
  expect(del.rowCount).toBe(1)
  const log = await asService((c) =>
    c.query(
      `select actor from audit_log where table_name = 'desiderata' and action = 'DELETE' and row_id = $1`,
      [desId],
    ),
  )
  expect(log.rows).toEqual([{ actor: A.userId }])

  await lock(id)
  await expect(addDesideratum(A, id, '2097-03-12', 'jour')).rejects.toThrow(/row-level security/)
  const late = await asUser(A.userId, (c) =>
    c.query('delete from desiderata where id = $1', [kept.rows[0].id]),
  )
  expect(late.rowCount).toBe(0)
})

test('campagnes : écriture admin, notification des médecins actifs', async () => {
  const external = await createDoctor({ name: 'Extérieur', external: true })
  const gone = await createDoctor({ name: 'Parti', startDate: '2020-01-01', endDate: '2021-01-01' })

  await expect(
    asUser(A.userId, (c) =>
      c.query(
        `insert into campaigns (kind, first_month, last_month) values ('conges', '2097-02-01', '2097-02-01')`,
      ),
    ),
  ).rejects.toThrow(/row-level security/)

  await campaign('conges', '2097-02-01', '2097-03-01')
  const seen = await asUser(A.userId, (c) => c.query('select kind, status from campaigns'))
  expect(seen.rows).toEqual([{ kind: 'conges', status: 'ouverte' }])

  for (const d of [admin, A, B]) {
    const n = await notifications(d)
    expect(n.filter((x) => x.kind === 'campagne_ouverte')).toHaveLength(1)
    expect(n[0].link).toBe('/mes-conges')
  }
  const others = await asService((c) =>
    c.query('select count(*)::int as n from notifications where doctor_id = any($1)', [
      [external.doctorId, gone.doctorId],
    ]),
  )
  expect(others.rows[0].n).toBe(0)
})

test('publication d’un mois notifiée à tous', async () => {
  await asUser(admin.userId, (c) => c.query(`insert into months (year, month) values (2097, 2)`))
  expect(await notifications(A)).toHaveLength(0)
  await asUser(admin.userId, (c) =>
    c.query(`update months set status = 'publie' where year = 2097 and month = 2`),
  )
  const n = await notifications(A)
  expect(n).toEqual([
    { kind: 'mois_publie', message: expect.stringContaining('02/2097'), link: '/planning' },
  ])
  expect(await notifications(B)).toHaveLength(1)

  // Clôture puis réouverture : pas de nouvelle publication.
  await asUser(admin.userId, (c) =>
    c.query(`update months set status = 'cloture' where year = 2097 and month = 2`),
  )
  await asUser(admin.userId, (c) =>
    c.query(`update months set status = 'publie' where year = 2097 and month = 2`),
  )
  expect(await notifications(A)).toHaveLength(1)
})

test('vacances scolaires : seed lisible, écriture admin', async () => {
  const r = await asUser(A.userId, (c) =>
    c.query(
      `select label, start_date::text, end_date::text from school_holidays order by start_date`,
    ),
  )
  expect(r.rows).toHaveLength(15)
  expect(r.rows[0]).toEqual({
    label: 'Toussaint 2025',
    start_date: '2025-10-27',
    end_date: '2025-11-02',
  })
  expect(r.rows[14]).toEqual({
    label: 'Été 2028',
    start_date: '2028-07-01',
    end_date: '2028-08-31',
  })

  await expect(
    asUser(A.userId, (c) =>
      c.query(
        `insert into school_holidays (label, start_date, end_date) values ('x', '2029-01-01', '2029-01-02')`,
      ),
    ),
  ).rejects.toThrow(/row-level security/)
  await asUser(admin.userId, (c) =>
    c.query(
      `insert into school_holidays (label, start_date, end_date) values ('x', '2029-01-01', '2029-01-02')`,
    ),
  )
})

test('today_local suit l’heure de Bruxelles', async () => {
  const r = await asUser(A.userId, (c) =>
    c.query(`select public.today_local() = (now() at time zone 'Europe/Brussels')::date as ok`),
  )
  expect(r.rows[0].ok).toBe(true)
})
