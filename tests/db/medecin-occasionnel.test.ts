import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { asService, asUser, closeDb, createDoctor, resetDb } from './helpers'

interface Doc {
  doctorId: string
  userId: string
}

let admin: Doc
let A: Doc
let occ: Doc
let aut: Doc

beforeAll(resetDb)
afterAll(closeDb)

async function doc(name: string, o: Partial<Parameters<typeof createDoctor>[0]> = {}): Promise<Doc> {
  const d = await createDoctor({ name, ...o })
  return { doctorId: d.doctorId, userId: d.userId! }
}

beforeEach(async () => {
  await resetDb()
  admin = await doc('Admin', { role: 'admin1' })
  A = await doc('Aubry')
  occ = await doc('Occasionnel', { occasional: true })
  aut = await doc('Autorise', { authorized: true })
})

async function post(date: string, p: string, doctorId: string): Promise<string> {
  return asService(async (c) => {
    const r = await c.query('insert into assignments (date, post, doctor_id) values ($1, $2, $3) returning id', [date, p, doctorId])
    await c.query(`update months set status = 'publie' where year = extract(year from $1::date) and month = extract(month from $1::date)`, [date])
    return r.rows[0].id as string
  })
}

const create = (who: Doc, ...args: unknown[]) =>
  asUser(who.userId, async (c) => {
    const r = await c.query('select create_exchange_request($1, $2, $3, $4, $5) as id', [args[0], args[1], args[2], args[3] ?? null, args[4] ?? null])
    return r.rows[0].id as string
  })

test('la colonne is_occasional existe, faux par défaut, non nulle', async () => {
  const r = await asService((c) =>
    c.query(`select data_type, is_nullable, column_default from information_schema.columns where table_schema = 'public' and table_name = 'doctors' and column_name = 'is_occasional'`),
  )
  expect(r.rows).toHaveLength(1)
  expect(r.rows[0]).toMatchObject({ data_type: 'boolean', is_nullable: 'NO', column_default: 'false' })
  const d = await asService((c) => c.query('select is_occasional from doctors where id = $1', [A.doctorId]))
  expect(d.rows[0].is_occasional).toBe(false)
})

test('un admin peut cocher occasionnel et autorisé sur un médecin avec login', async () => {
  await asUser(admin.userId, (c) => c.query('update doctors set is_occasional = true where id = $1', [A.doctorId]))
  await asUser(admin.userId, (c) => c.query('update doctors set is_external = true where id = $1', [A.doctorId]))
  const r = await asService((c) => c.query('select is_occasional, is_external, user_id from doctors where id = $1', [A.doctorId]))
  expect(r.rows[0]).toMatchObject({ is_occasional: true, is_external: true })
  expect(r.rows[0].user_id).not.toBeNull()
})

test('un utilisateur ne peut pas modifier is_occasional (ni le sien)', async () => {
  const own = await asUser(A.userId, (c) => c.query('update doctors set is_occasional = true where id = $1', [A.doctorId]))
  expect(own.rowCount).toBe(0)
  const other = await asUser(A.userId, (c) => c.query('update doctors set is_occasional = true where id = $1', [occ.doctorId]))
  expect(other.rowCount).toBe(0)
  const r = await asService((c) => c.query('select is_occasional from doctors where id = $1', [A.doctorId]))
  expect(r.rows[0].is_occasional).toBe(false)
})

test('échanges : les médecins occasionnels et autorisés avec login participent', async () => {
  const mine = await post('2027-01-16', 'J1', A.doctorId)
  const theirs = await post('2027-01-19', 'J2', occ.doctorId)
  await expect(create(A, mine, 'cession', 'cible', occ.doctorId)).resolves.toBeTruthy()
  await expect(create(A, mine, 'cession', 'cible', aut.doctorId)).resolves.toBeTruthy()
  await expect(create(A, mine, 'echange', 'cible', occ.doctorId, theirs)).resolves.toBeTruthy()
  // Ils peuvent aussi être demandeurs, et reçoivent les demandes à la cantonade.
  const own = await post('2027-01-23', 'J1', aut.doctorId)
  await expect(create(aut, own, 'cession', 'cantonade')).resolves.toBeTruthy()
})

test('demande à la cantonade et congés : les médecins avec login non classiques sont notifiés', async () => {
  const mine = await post('2027-01-16', 'J1', A.doctorId)
  await create(A, mine, 'cession', 'cantonade')
  const n = await asService((c) => c.query(`select doctor_id from notifications where kind = 'echange_demande'`))
  const ids = n.rows.map((r) => r.doctor_id)
  expect(ids).toContain(occ.doctorId)
  expect(ids).toContain(aut.doctorId)
  const a = await asService((c) => c.query('select public.active_doctor_ids() as ids'))
  expect(a.rows[0].ids).toEqual(expect.arrayContaining([occ.doctorId, aut.doctorId]))
})

test('un médecin sans login reste exclu des échanges', async () => {
  const ext = await createDoctor({ name: 'SansLogin', external: true })
  const mine = await post('2027-01-16', 'J1', A.doctorId)
  await expect(create(A, mine, 'cession', 'cible', ext.doctorId)).rejects.toThrow(/extérieurs/)
})
