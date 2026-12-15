import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { asService, asUser, closeDb, createDoctor, resetDb } from './helpers'

interface Doc {
  doctorId: string
  userId: string | null
}

let admin: Doc
let user: Doc
let ext: Doc

beforeAll(resetDb)
afterAll(closeDb)

beforeEach(async () => {
  await resetDb()
  admin = await createDoctor({ name: 'Admin', role: 'admin1' })
  user = await createDoctor({ name: 'Dupont' })
  ext = await createDoctor({ name: 'Exterieur', external: true })
})

const addRate = (who: Doc, doctorId: string, rate: number, from: string) =>
  asUser(who.userId, (c) =>
    c.query('insert into doctor_rates (doctor_id, rate, valid_from) values ($1, $2, $3) returning id', [doctorId, rate, from]),
  )

const seedRate = (doctorId: string, rate: number, from: string) =>
  asService((c) =>
    c.query('insert into doctor_rates (doctor_id, rate, valid_from) values ($1, $2, $3) returning id', [doctorId, rate, from]),
  ).then((r) => r.rows[0].id as string)

describe('doctor_rates : droits des administrateurs', () => {
  test('un admin ajoute, lit, modifie et supprime un tarif (extérieur compris)', async () => {
    const r = await addRate(admin, ext.doctorId, 90, '2027-01-01')
    const id = r.rows[0].id as string
    const sel = await asUser(admin.userId, (c) => c.query('select rate::float as rate, created_by from doctor_rates where id = $1', [id]))
    expect(sel.rows).toEqual([{ rate: 90, created_by: admin.doctorId }])
    await asUser(admin.userId, (c) => c.query('update doctor_rates set rate = 95.5 where id = $1', [id]))
    const upd = await asUser(admin.userId, (c) => c.query('select rate::float as rate from doctor_rates where id = $1', [id]))
    expect(upd.rows[0].rate).toBe(95.5)
    await asUser(admin.userId, (c) => c.query('delete from doctor_rates where id = $1', [id]))
    const gone = await asUser(admin.userId, (c) => c.query('select 1 from doctor_rates where id = $1', [id]))
    expect(gone.rows).toHaveLength(0)
  })
})

describe('doctor_rates : un médecin ordinaire n’y a aucun accès', () => {
  test('ne voit rien, pas même son propre tarif', async () => {
    await seedRate(user.doctorId, 90, '2027-01-01')
    const r = await asUser(user.userId, (c) => c.query('select * from doctor_rates'))
    expect(r.rows).toHaveLength(0)
  })

  test('ne peut ni insérer, ni modifier, ni supprimer', async () => {
    const id = await seedRate(user.doctorId, 90, '2027-01-01')
    await expect(addRate(user, user.doctorId, 100, '2027-02-01')).rejects.toThrow(/row-level security/)
    const upd = await asUser(user.userId, (c) => c.query('update doctor_rates set rate = 200 where id = $1', [id]))
    expect(upd.rowCount).toBe(0)
    const del = await asUser(user.userId, (c) => c.query('delete from doctor_rates where id = $1', [id]))
    expect(del.rowCount).toBe(0)
    const r = await asService((c) => c.query('select rate::float as rate from doctor_rates where id = $1', [id]))
    expect(r.rows[0].rate).toBe(90)
  })

  test('anon : refusé', async () => {
    await expect(asUser(null, (c) => c.query('select * from doctor_rates'))).rejects.toThrow(/permission denied/)
  })
})

describe('doctor_rates : contraintes', () => {
  test('un seul tarif par médecin et par date de début', async () => {
    await seedRate(ext.doctorId, 90, '2027-01-01')
    await expect(addRate(admin, ext.doctorId, 95, '2027-01-01')).rejects.toThrow(/unique|duplicate/)
    await addRate(admin, ext.doctorId, 95, '2027-02-01')
    await addRate(admin, user.doctorId, 95, '2027-01-01')
  })

  test('le tarif doit être strictement positif', async () => {
    await expect(addRate(admin, ext.doctorId, 0, '2027-01-01')).rejects.toThrow(/check/)
    await expect(addRate(admin, ext.doctorId, -5, '2027-01-01')).rejects.toThrow(/check/)
  })

  test('numeric(8,2) : deux décimales', async () => {
    await addRate(admin, ext.doctorId, 90.126, '2027-01-01')
    const r = await asService((c) => c.query('select rate::text as rate from doctor_rates'))
    expect(r.rows[0].rate).toBe('90.13')
  })

  test('supprimer un médecin sans historique emporte ses tarifs', async () => {
    await seedRate(ext.doctorId, 90, '2027-01-01')
    await asUser(admin.userId, (c) => c.query('select public.delete_doctor($1)', [ext.doctorId]))
    const r = await asService((c) => c.query('select 1 from doctor_rates'))
    expect(r.rows).toHaveLength(0)
  })
})

describe('doctor_rates : journal', () => {
  test('ajout et suppression sont inscrits dans audit_log', async () => {
    const r = await addRate(admin, ext.doctorId, 90, '2027-01-01')
    const id = r.rows[0].id as string
    await asUser(admin.userId, (c) => c.query('delete from doctor_rates where id = $1', [id]))
    const log = await asService((c) =>
      c.query(`select action, row_id from audit_log where table_name = 'doctor_rates' order by id`),
    )
    expect(log.rows).toEqual([
      { action: 'INSERT', row_id: id },
      { action: 'DELETE', row_id: id },
    ])
  })
})
