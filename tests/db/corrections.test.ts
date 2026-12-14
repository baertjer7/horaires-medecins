import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { asService, asUser, closeDb, createDoctor, resetDb } from './helpers'

interface Doc {
  doctorId: string
  userId: string
}

let admin: Doc
let admin2: Doc
let A: Doc
let B: Doc
let C: Doc

beforeAll(resetDb)
afterAll(closeDb)

async function doc(name: string, role?: 'admin1' | 'admin2'): Promise<Doc> {
  const d = await createDoctor({ name, role })
  return { doctorId: d.doctorId, userId: d.userId! }
}

beforeEach(async () => {
  await resetDb()
  admin = await doc('Admin', 'admin1')
  admin2 = await doc('Adjoint', 'admin2')
  A = await doc('Aubry')
  B = await doc('Bernard')
  C = await doc('Claes')
})

/** Pose un poste (service) dans un mois publié. */
function post(date: string, p: string, doctorId: string): Promise<string> {
  return asService(async (c) => {
    const r = await c.query('insert into assignments (date, post, doctor_id) values ($1, $2, $3) returning id', [
      date,
      p,
      doctorId,
    ])
    await c.query(
      `update months set status = 'publie'
       where year = extract(year from $1::date) and month = extract(month from $1::date)`,
      [date],
    )
    return r.rows[0].id as string
  })
}

async function auditOf(table: string, rowId: string) {
  const r = await asService((c) =>
    c.query(
      `select action, actor_doctor_id, after ->> 'status' as status from audit_log
       where table_name = $1 and row_id = $2 order by id`,
      [table, rowId],
    ),
  )
  return r.rows as { action: string; actor_doctor_id: string | null; status: string | null }[]
}

describe('journal des échanges', () => {
  test('création et réponse d’une demande ciblée sont journalisées avec leur auteur', async () => {
    const sat = await post('2027-01-16', 'J1', A.doctorId)
    const id = (
      await asUser(A.userId, (c) =>
        c.query(`select create_exchange_request($1, 'cession', 'cible', $2, null) as id`, [sat, B.doctorId]),
      )
    ).rows[0].id as string
    await asUser(B.userId, (c) => c.query('select respond_exchange_request($1, true)', [id]))

    expect(await auditOf('exchange_requests', id)).toEqual([
      { action: 'INSERT', actor_doctor_id: A.doctorId, status: 'ouverte' },
      { action: 'UPDATE', actor_doctor_id: B.doctorId, status: 'conclue' },
    ])
  })

  test('une offre à la cantonade est journalisée avec son auteur', async () => {
    const sat = await post('2027-01-16', 'J1', A.doctorId)
    const cPost = await post('2027-01-20', 'N1', C.doctorId)
    const id = (
      await asUser(A.userId, (c) =>
        c.query(`select create_exchange_request($1, 'echange', 'cantonade', null, null) as id`, [sat]),
      )
    ).rows[0].id as string
    const offer = (await asUser(C.userId, (c) => c.query('select offer_on_request($1, $2) as id', [id, cPost])))
      .rows[0].id as string

    expect(await auditOf('exchange_offers', offer)).toEqual([
      { action: 'INSERT', actor_doctor_id: C.doctorId, status: 'proposee' },
    ])
  })
})

describe('alertes retirées : desiderata confidentiels', () => {
  function dismiss(who: Doc, signature: string, rule: string, doctorId: string) {
    return asUser(who.userId, (c) =>
      c.query(
        `insert into alert_dismissals (signature, rule, doctor_id, date, dismissed_by)
         values ($1, $2, $3, '2027-01-04', $4)`,
        [signature, rule, doctorId, who.doctorId],
      ),
    )
  }
  const read = async (who: Doc) =>
    (await asUser(who.userId, (c) => c.query('select signature from alert_dismissals order by signature'))).rows.map(
      (r) => r.signature as string,
    )

  beforeEach(async () => {
    await dismiss(admin, 'des-A', 'desiderata', A.doctorId)
    await dismiss(admin, 'dbl-A', 'double_jour', A.doctorId)
  })

  test('un utilisateur ne lit pas le retrait d’une alerte de desiderata d’un autre', async () => {
    expect(await read(B)).toEqual(['dbl-A'])
  })

  test('un utilisateur lit ses propres retraits de desiderata ; les admins lisent tout', async () => {
    expect(await read(A)).toEqual(['dbl-A', 'des-A'])
    expect(await read(admin2)).toEqual(['dbl-A', 'des-A'])
  })

  test('un admin ne peut pas attribuer un retrait à un autre en le modifiant', async () => {
    await expect(
      asUser(admin.userId, (c) =>
        c.query(`update alert_dismissals set dismissed_by = $1 where signature = 'dbl-A'`, [admin2.doctorId]),
      ),
    ).rejects.toThrow(/row-level security/)
    await asUser(admin.userId, (c) => c.query(`update alert_dismissals set comment = 'vu' where signature = 'dbl-A'`))
    const r = await asService((c) => c.query(`select comment, dismissed_by from alert_dismissals where signature = 'dbl-A'`))
    expect(r.rows[0]).toEqual({ comment: 'vu', dismissed_by: admin.doctorId })
  })
})

test('ni mois ni réglage n’est supprimé physiquement, même par un admin', async () => {
  await post('2027-01-16', 'J1', A.doctorId)
  await expect(asUser(admin.userId, (c) => c.query('delete from months'))).rejects.toThrow(/permission denied/)
  await expect(asUser(admin.userId, (c) => c.query('delete from settings'))).rejects.toThrow(/permission denied/)
  const r = await asService((c) =>
    c.query('select (select count(*) from months)::int as m, (select count(*) > 0 from settings) as s'),
  )
  expect(r.rows[0]).toEqual({ m: 1, s: true })
})
