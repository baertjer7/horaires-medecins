import { afterAll, beforeAll, expect, test } from 'vitest'
import { asService, asUser, closeDb, resetDb } from './helpers'

beforeAll(resetDb)
afterAll(closeDb)

test('auth.uid() renvoie l’utilisateur courant', async () => {
  const u = await asService((c) =>
    c.query('insert into auth.users (email) values ($1) returning id', ['a@test.local']),
  ).then((r) => r.rows[0].id as string)
  const res = await asUser(u, (c) => c.query('select auth.uid() as uid'))
  expect(res.rows[0].uid).toBe(u)
})

test('anon n’a pas d’identité', async () => {
  const res = await asUser(null, (c) => c.query('select auth.uid() as uid, current_user as r'))
  expect(res.rows[0]).toEqual({ uid: null, r: 'anon' })
})
