import { readFileSync } from 'node:fs'
import { afterAll, beforeEach, expect, test } from 'vitest'
import { asService, asUser, closeDb, createDoctor, resetDb } from './helpers'

afterAll(closeDb)
beforeEach(resetDb)

const wish = (d: { doctorId: string; userId?: string | null }, day: number, part = 'jour', month = '2097-05') =>
  asUser(d.userId!, (c) =>
    c.query('insert into desiderata (doctor_id, date, part) values ($1, $2, $3)', [d.doctorId, `${month}-${String(day).padStart(2, '0')}`, part]))

test('10 desiderata par mois : jour et nuit comptent chacun pour 1, le 11e est refusé, un retrait libère une place', async () => {
  const a = await createDoctor({ name: 'Aubry' })
  for (let d = 1; d <= 5; d++) {
    await wish(a, d)
    await wish(a, d, 'nuit')
  }
  await expect(wish(a, 20)).rejects.toThrow(/Maximum 10 desiderata/)
  await wish(a, 20, 'jour', '2097-06')
  await asUser(a.userId!, (c) => c.query(`delete from desiderata where date = '2097-05-01' and part = 'jour'`))
  await wish(a, 20)
  await expect(wish(a, 21)).rejects.toThrow(/Maximum 10 desiderata/)
})

test('admin et médecin occasionnel : 12 desiderata acceptés', async () => {
  const admin = await createDoctor({ name: 'Admin', role: 'admin1' })
  const occ = await createDoctor({ name: 'Occ' })
  await asService((c) => c.query('update doctors set is_occasional = true where id = $1', [occ.doctorId]))
  for (const who of [admin, occ]) for (let d = 1; d <= 12; d++) await wish(who, d)
  const n = await asService((c) => c.query('select count(*)::int n from desiderata'))
  expect(n.rows[0].n).toBe(24)
})

test('0014 se rejoue sans rien supprimer ; gardes par mois : valeur positive', async () => {
  const a = await createDoctor({ name: 'Aubry' })
  await asService((c) =>
    c.query(`insert into desiderata (doctor_id, date, part) select $1, date '2097-05-01' + g, 'jour' from generate_series(0, 11) g`, [a.doctorId]))
  await asService((c) => c.query('update doctors set monthly_shifts = 7'))
  await asService((c) => c.query(readFileSync('supabase/migrations/0014_limite_desiderata.sql', 'utf8')))
  const r = await asService((c) => c.query('select (select count(*) from desiderata)::int n, monthly_shifts::float s from doctors'))
  expect(r.rows[0]).toEqual({ n: 12, s: 7 })
  await expect(asService((c) => c.query('update doctors set monthly_shifts = 0'))).rejects.toThrow(/check/)
})
