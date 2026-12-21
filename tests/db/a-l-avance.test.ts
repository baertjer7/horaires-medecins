import { readFileSync } from 'node:fs'
import { afterAll, beforeEach, expect, test } from 'vitest'
import { asService, asUser, closeDb, createDoctor, resetDb } from './helpers'

interface Doc { doctorId: string; userId: string }
let admin: Doc
let A: Doc

afterAll(closeDb)

async function doc(name: string, role?: 'admin1'): Promise<Doc> {
  const d = await createDoctor({ name, role })
  return { doctorId: d.doctorId, userId: d.userId! }
}

beforeEach(async () => {
  await resetDb()
  admin = await doc('Admin', 'admin1')
  A = await doc('Aubry')
})

/** Le `d` du mois en cours + `offset` mois. */
async function at(offset: number, d = 1): Promise<string> {
  const r = await asService((c) =>
    c.query(`select ((date_trunc('month', public.today_local()) + make_interval(months => $1::int))::date + $2::int)::text as d`, [offset, d - 1]))
  return r.rows[0].d as string
}
const today = async (offset = 0) =>
  (await asService((c) => c.query('select (public.today_local() + $1::int)::text as d', [offset]))).rows[0].d as string

const open = async (kind: string, first: string, last: string, deadline: string | null = null) =>
  (await asUser(admin.userId, (c) =>
    c.query('insert into campaigns (kind, first_month, last_month, deadline) values ($1, $2, $3, $4) returning id', [kind, first, last, deadline]),
  )).rows[0].id as string
const setStatus = (id: string, status: string) =>
  asUser(admin.userId, (c) => c.query('update campaigns set status = $1 where id = $2', [status, id]))
const wish = async (who: Doc, date: string, campaignId: string | null = null) =>
  (await asUser(who.userId, (c) =>
    c.query(`insert into desiderata (doctor_id, campaign_id, date, part) values ($1, $2, $3, 'jour') returning id, last_minute`, [who.doctorId, campaignId, date]),
  )).rows[0] as { id: string; last_minute: boolean }
const ask = async (who: Doc, start: string, end: string) =>
  (await asUser(who.userId, (c) =>
    c.query('insert into leave_requests (doctor_id, start_date, end_date) values ($1, $2, $3) returning id, last_minute', [who.doctorId, start, end]),
  )).rows[0] as { id: string; last_minute: boolean }
const row = async (table: string, id: string) =>
  (await asService((c) => c.query(`select * from ${table} where id = $1`, [id]))).rows[0]

test('mois à venir sans campagne : ni le desiderata ni le congé ne sont de dernière minute, admin compris', async () => {
  const d = await at(4, 10)
  for (const who of [A, admin]) {
    expect((await wish(who, d)).last_minute).toBe(false)
    expect((await ask(who, d, await at(5, 2))).last_minute).toBe(false)
  }
})

test('mois en cours sans campagne : dernière minute', async () => {
  expect((await wish(A, await today())).last_minute).toBe(true)
  expect((await ask(A, await today(), await today())).last_minute).toBe(true)
})

test('campagne verrouillée ou date limite passée : dernière minute ; date limite aujourd’hui : non', async () => {
  const locked = await open('desiderata', await at(2), await at(2))
  await setStatus(locked, 'verrouillee')
  expect((await wish(A, await at(2, 10))).last_minute).toBe(true)
  const late = await open('desiderata', await at(3), await at(3), await today(-1))
  expect((await wish(A, await at(3, 10), late)).last_minute).toBe(true)
  const now = await open('desiderata', await at(4), await at(4), await today())
  expect((await wish(A, await at(4, 10), now)).last_minute).toBe(false)
})

test('un congé demandé à l’avance se retire tant qu’il est en attente', async () => {
  const { id } = await ask(A, await at(3, 5), await at(3, 6))
  await asUser(A.userId, (c) => c.query('select withdraw_leave_request($1)', [id]))
  expect((await row('leave_requests', id)).status).toBe('annule')
})

test('l’ouverture d’une campagne rattache ce qui est déjà posé pour ses mois, et rien d’autre', async () => {
  const inside = await wish(A, await at(3, 10))
  const outside = await wish(A, await at(5, 10))
  const leaveIn = await ask(A, await at(3, 5), await at(3, 6))
  const leaveAcross = await ask(A, await at(4, 20), await at(5, 2))
  const cd = await open('desiderata', await at(3), await at(4))
  const cc = await open('conges', await at(3), await at(4))
  expect((await row('desiderata', inside.id)).campaign_id).toBe(cd)
  expect((await row('desiderata', outside.id)).campaign_id).toBeNull()
  expect((await row('leave_requests', leaveIn.id)).campaign_id).toBe(cc)
  expect((await row('leave_requests', leaveAcross.id)).campaign_id).toBeNull()
})

test('un admin n’ouvre pas de campagne dans un mois passé ; le mois en cours est permis', async () => {
  await expect(open('conges', await at(-1), await at(2))).rejects.toThrow(/mois passé/)
  await expect(open('conges', await at(0), await at(0))).resolves.toBeTruthy()
})

test('une campagne dont tous les mois sont passés se verrouille mais ne se rouvre pas', async () => {
  const [m] = [await at(-2)]
  const id = (await asService((c) =>
    c.query(`insert into campaigns (kind, first_month, last_month) values ('conges', $1, $1) returning id`, [m]))).rows[0].id as string
  await setStatus(id, 'verrouillee')
  await expect(setStatus(id, 'ouverte')).rejects.toThrow(/sont passés/)
})

test('la migration 0013 se rejoue et corrige les étiquettes déjà enregistrées', async () => {
  const future = await wish(A, await at(4, 10))
  const current = await wish(A, await today())
  await asService((c) => c.query('update desiderata set last_minute = true'))
  await asService((c) => c.query(readFileSync('supabase/migrations/0013_desiderata_a_l_avance.sql', 'utf8')))
  expect((await row('desiderata', future.id)).last_minute).toBe(false)
  expect((await row('desiderata', current.id)).last_minute).toBe(true)
})

test('ouvrir, verrouiller et rouvrir une campagne ne supprime ni desiderata ni congé déjà encodés', async () => {
  const kept = [await wish(A, await at(3, 10)), await wish(admin, await at(3, 11)), await wish(A, await at(5, 10))]
  const leaves = [await ask(A, await at(3, 5), await at(3, 6)), await ask(admin, await at(3, 20), await at(4, 2))]
  for (const kind of ['desiderata', 'conges']) {
    const id = await open(kind, await at(3), await at(3))
    await setStatus(id, 'verrouillee')
    await setStatus(id, 'ouverte')
  }
  for (const w of kept) expect(await row('desiderata', w.id)).toMatchObject({ part: 'jour', last_minute: false })
  for (const l of leaves) expect(await row('leave_requests', l.id)).toMatchObject({ status: 'en_attente', last_minute: false })
  const n = await asService((c) => c.query('select (select count(*) from desiderata)::int d, (select count(*) from leave_requests)::int l'))
  expect(n.rows[0]).toEqual({ d: 3, l: 2 })
})

const decide = (id: string, status: string) =>
  asUser(admin.userId, (c) => c.query('update leave_requests set status = $1 where id = $2', [status, id]))

test('un congé ne se décide pas avant la fin de sa campagne', async () => {
  const { id } = await ask(A, await at(3, 5), await at(3, 6))
  // Pas encore de campagne, puis campagne en cours.
  await expect(decide(id, 'valide')).rejects.toThrow(/avant la fin de sa campagne/)
  const c = await open('conges', await at(3), await at(3), await today())
  await expect(decide(id, 'valide')).rejects.toThrow(/avant la fin de sa campagne/)
  await expect(decide(id, 'refuse')).rejects.toThrow(/avant la fin de sa campagne/)
  // Date limite passée : la campagne est finie, même sans verrouillage.
  await asUser(admin.userId, async (q) => q.query('update campaigns set deadline = $1 where id = $2', [await today(-1), c]))
  await decide(id, 'valide')
  expect((await row('leave_requests', id)).status).toBe('valide')
})

test('campagne verrouillée ou mois en cours : la décision est possible ; l’encodage direct aussi', async () => {
  const a = await ask(A, await at(3, 5), await at(3, 6))
  await setStatus(await open('conges', await at(3), await at(3)), 'verrouillee')
  await decide(a.id, 'refuse')
  await decide((await ask(A, await today(), await today())).id, 'valide')
  await asUser(admin.userId, async (c) =>
    c.query(`insert into leave_requests (doctor_id, start_date, end_date, status) values ($1, $2, $2, 'valide')`, [A.doctorId, await at(6, 3)]))
})
