import { readFileSync } from 'node:fs'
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
  // Depuis 0013, un mois à venir sans campagne n'est plus « dernière minute ». Ici, les mois proches ont une campagne
  // déjà verrouillée : hors campagne ouverte, tout est « dernière minute », quel que soit le jour où tournent les tests.
  await asService((c) =>
    c.query(`insert into campaigns (kind, first_month, last_month, status)
      select k, date_trunc('month', public.today_local())::date,
        (date_trunc('month', public.today_local()) + interval '1 month')::date, 'verrouillee'
      from unnest(array['conges', 'desiderata']) as k`),
  )
})

// Dates relatives à aujourd'hui (heure de Bruxelles), pour rester vrai quel que soit le jour.
async function day(offset: number): Promise<string> {
  const r = await asService((c) =>
    c.query(`select (public.today_local() + $1::int)::text as d`, [offset]),
  )
  return r.rows[0].d as string
}

async function openCampaign(kind: 'conges' | 'desiderata', first: string, last: string) {
  const r = await asUser(admin.userId, (c) =>
    c.query(
      `insert into campaigns (kind, first_month, last_month, deadline)
       values ($1, $2, $3, '2099-12-31') returning id`,
      [kind, first, last],
    ),
  )
  return r.rows[0].id as string
}

function insertLeave(who: Doc, start: string, end: string, extra = '', params: unknown[] = []) {
  return asUser(who.userId, (c) =>
    c.query(
      `insert into leave_requests (doctor_id, start_date, end_date${extra ? ', ' + extra.split('=')[0] : ''})
       values ($1, $2, $3${extra ? ', ' + extra.split('=')[1] : ''}) returning id, status, last_minute`,
      [who.doctorId, start, end, ...params],
    ),
  )
}

function insertDesideratum(who: Doc, date: string, part = 'jour', campaignId: string | null = null) {
  return asUser(who.userId, (c) =>
    c.query(
      `insert into desiderata (doctor_id, campaign_id, date, part)
       values ($1, $2, $3, $4) returning id, last_minute`,
      [who.doctorId, campaignId, date, part],
    ),
  )
}

const withdraw = (who: Doc, id: string) =>
  asUser(who.userId, (c) => c.query('select withdraw_leave_request($1)', [id]))

const statusOf = async (id: string) =>
  (await asService((c) => c.query('select status from leave_requests where id = $1', [id]))).rows[0]
    .status as string

// ─────────────────────────────────────────────────────────────── Congés

test('congé à venir sans campagne : en attente et « dernière minute »', async () => {
  const r = await insertLeave(A, await day(5), await day(7))
  expect(r.rows[0]).toMatchObject({ status: 'en_attente', last_minute: true })
})

test('congé sans campagne dont le début est passé : refusé', async () => {
  await expect(insertLeave(A, await day(-3), await day(2))).rejects.toThrow(/row-level security/)
})

test('congé pendant une campagne ouverte qui couvre les dates : pas « dernière minute »', async () => {
  const start = await day(5)
  const first = start.slice(0, 7) + '-01'
  await openCampaign('conges', first, first)
  const r = await insertLeave(A, start, start)
  expect(r.rows[0].last_minute).toBe(false)
})

test('un utilisateur ne s’auto-valide pas, même hors campagne', async () => {
  await expect(
    insertLeave(A, await day(5), await day(6), 'status=$4', ['valide']),
  ).rejects.toThrow(/row-level security/)
})

test('le client ne peut pas imposer last_minute = false hors campagne', async () => {
  const r = await insertLeave(A, await day(5), await day(6), 'last_minute=$4', [false])
  expect(r.rows[0].last_minute).toBe(true)
})

test('retrait d’une demande de dernière minute en attente et à venir', async () => {
  const id = (await insertLeave(A, await day(5), await day(6))).rows[0].id as string
  await expect(withdraw(B, id)).rejects.toThrow(/ne peut pas être retirée/)
  await withdraw(A, id)
  expect(await statusOf(id)).toBe('annule')
})

test('retrait refusé quand le congé a déjà commencé', async () => {
  const id = (await insertLeave(A, await day(5), await day(6))).rows[0].id as string
  // Le congé commence : on recule les dates (opération de service, hors RLS).
  await asService((c) =>
    c.query(
      `update leave_requests set start_date = public.today_local() - 1,
         end_date = public.today_local() + 2 where id = $1`,
      [id],
    ),
  )
  await expect(withdraw(A, id)).rejects.toThrow(/ne peut pas être retirée/)
  expect(await statusOf(id)).toBe('en_attente')
})

test('retrait refusé pour une demande de dernière minute déjà validée', async () => {
  const id = (await insertLeave(A, await day(5), await day(6))).rows[0].id as string
  await asUser(admin.userId, (c) =>
    c.query(`update leave_requests set status = 'valide' where id = $1`, [id]),
  )
  await expect(withdraw(A, id)).rejects.toThrow(/ne peut pas être retirée/)
})

test('l’admin encode un congé validé : last_minute = false', async () => {
  const [start, end] = [await day(5), await day(6)]
  const r = await asUser(admin.userId, (c) =>
    c.query(
      `insert into leave_requests (doctor_id, start_date, end_date, status)
       values ($1, $2, $3, 'valide') returning status, last_minute`,
      [A.doctorId, start, end],
    ),
  )
  expect(r.rows[0]).toMatchObject({ status: 'valide', last_minute: false })
})

// ─────────────────────────────────────────────────────────────── Desiderata

test('desiderata à venir sans campagne : accepté, « dernière minute »', async () => {
  const r = await insertDesideratum(A, await day(4), 'nuit')
  expect(r.rows[0].last_minute).toBe(true)
})

test('desiderata pendant une campagne : pas « dernière minute »', async () => {
  const date = await day(4)
  const first = date.slice(0, 7) + '-01'
  const id = await openCampaign('desiderata', first, first)
  const r = await insertDesideratum(A, date, 'jour', id)
  expect(r.rows[0].last_minute).toBe(false)
})

test('desiderata dont la date est passée : refusé', async () => {
  await expect(insertDesideratum(A, await day(-1))).rejects.toThrow(/row-level security/)
})

test('suppression de son desiderata de dernière minute à venir', async () => {
  const id = (await insertDesideratum(A, await day(4))).rows[0].id as string
  const r = await asUser(A.userId, (c) => c.query('delete from desiderata where id = $1', [id]))
  expect(r.rowCount).toBe(1)
})

test('pas de suppression du desiderata d’un autre médecin', async () => {
  const id = (await insertDesideratum(A, await day(4))).rows[0].id as string
  const r = await asUser(B.userId, (c) => c.query('delete from desiderata where id = $1', [id]))
  expect(r.rowCount).toBe(0)
  const left = await asService((c) => c.query('select 1 from desiderata where id = $1', [id]))
  expect(left.rowCount).toBe(1)
})

test('pas de suppression d’un desiderata de dernière minute dont la date est passée', async () => {
  const id = (await insertDesideratum(A, await day(4))).rows[0].id as string
  await asService((c) =>
    c.query(`update desiderata set date = public.today_local() - 1 where id = $1`, [id]),
  )
  const r = await asUser(A.userId, (c) => c.query('delete from desiderata where id = $1', [id]))
  expect(r.rowCount).toBe(0)
})

// ─────────────────────────────────────────────────────────────── Régressions

test('un médecin ne s’attribue pas last_minute par UPDATE pour supprimer après verrouillage', async () => {
  const date = await day(4)
  const first = date.slice(0, 7) + '-01'
  const campaignId = await openCampaign('desiderata', first, first)
  const id = (await insertDesideratum(A, date, 'jour', campaignId)).rows[0].id as string
  await asUser(A.userId, (c) => c.query('update desiderata set last_minute = true where id = $1', [id]))
  const flag = await asService((c) => c.query('select last_minute from desiderata where id = $1', [id]))
  expect(flag.rows[0].last_minute).toBe(false)

  await asUser(admin.userId, (c) =>
    c.query(`update campaigns set status = 'verrouillee' where id = $1`, [campaignId]),
  )
  const r = await asUser(A.userId, (c) => c.query('delete from desiderata where id = $1', [id]))
  expect(r.rowCount).toBe(0)
})

test('une suppression de dernière minute exige campaign_id vide', async () => {
  const date = await day(4)
  const first = date.slice(0, 7) + '-01'
  const campaignId = await openCampaign('desiderata', first, first)
  const id = (await insertDesideratum(A, date, 'jour', campaignId)).rows[0].id as string
  // Même forcé par le service, un desiderata de campagne verrouillée ne se supprime pas.
  await asService((c) => c.query('update desiderata set last_minute = true where id = $1', [id]))
  await asUser(admin.userId, (c) =>
    c.query(`update campaigns set status = 'verrouillee' where id = $1`, [campaignId]),
  )
  const r = await asUser(A.userId, (c) => c.query('delete from desiderata where id = $1', [id]))
  expect(r.rowCount).toBe(0)
})

test('un UPDATE par un non-admin ne change pas last_minute d’un congé', async () => {
  const id = (await insertLeave(A, await day(5), await day(6))).rows[0].id as string
  await asUser(A.userId, (c) => c.query('update leave_requests set last_minute = false where id = $1', [id]))
  const flag = await asService((c) => c.query('select last_minute from leave_requests where id = $1', [id]))
  expect(flag.rows[0].last_minute).toBe(true)
})

test('pas de congé ni de desiderata hors campagne pour un autre médecin', async () => {
  await expect(
    asUser(A.userId, async (c) =>
      c.query(
        `insert into leave_requests (doctor_id, start_date, end_date) values ($1, $2, $3)`,
        [B.doctorId, await day(5), await day(6)],
      ),
    ),
  ).rejects.toThrow(/row-level security/)
  await expect(
    asUser(A.userId, async (c) =>
      c.query(`insert into desiderata (doctor_id, campaign_id, date, part) values ($1, null, $2, 'jour')`, [
        B.doctorId,
        await day(4),
      ]),
    ),
  ).rejects.toThrow(/row-level security/)
})

test('la migration 0008 peut être rejouée sans erreur', async () => {
  const sql = readFileSync(new URL('../../supabase/migrations/0008_derniere_minute.sql', import.meta.url), 'utf8')
  await asService((c) => c.query(sql))
  const r = await insertLeave(A, await day(5), await day(6))
  expect(r.rows[0].last_minute).toBe(true)
})

// ─────────────────────────────────────────── 0009 : un desiderata hors campagne se retire toujours

test('un admin pose puis retire son propre desiderata hors campagne (marqué dernière minute)', async () => {
  const d = await day(10)
  const ins = await asUser(admin.userId, (c) =>
    c.query("insert into desiderata (doctor_id, campaign_id, date, part) values ($1, null, $2, 'nuit') returning last_minute", [admin.doctorId, d]),
  )
  expect(ins.rows[0].last_minute).toBe(true)
  const del = await asUser(admin.userId, (c) =>
    c.query("delete from desiderata where doctor_id = $1 and date = $2 returning id", [admin.doctorId, d]),
  )
  expect(del.rowCount).toBe(1)
})

test('un médecin retire toujours son desiderata hors campagne, même non marqué', async () => {
  const d = await day(5)
  await asService((c) =>
    c.query("insert into desiderata (doctor_id, campaign_id, date, part, last_minute) values ($1, null, $2, 'jour', false)", [A.doctorId, d]),
  )
  const del = await asUser(A.userId, (c) => c.query('delete from desiderata where doctor_id = $1 and date = $2 returning id', [A.doctorId, d]))
  expect(del.rowCount).toBe(1)
})

test('ni retrait d’un desiderata hors campagne d’un autre médecin, ni d’une date passée', async () => {
  const futur = await day(5)
  const passe = await day(-1)
  await asService((c) =>
    c.query(
      "insert into desiderata (doctor_id, campaign_id, date, part, last_minute) values ($1, null, $2, 'jour', true), ($1, null, $3, 'jour', true)",
      [A.doctorId, futur, passe],
    ),
  )
  const autre = await asUser(B.userId, (c) => c.query('delete from desiderata where doctor_id = $1 returning id', [A.doctorId]))
  expect(autre.rowCount).toBe(0)
  const vieux = await asUser(A.userId, (c) => c.query('delete from desiderata where date = $1 returning id', [passe]))
  expect(vieux.rowCount).toBe(0)
})

test('0009 marque « dernière minute » les desiderata hors campagne déjà enregistrés', async () => {
  const d = await day(7)
  await asService((c) =>
    c.query("insert into desiderata (doctor_id, campaign_id, date, part, last_minute) values ($1, null, $2, 'jour', false)", [admin.doctorId, d]),
  )
  await asService((c) => c.query(readFileSync('supabase/migrations/0009_desiderata_retrait.sql', 'utf8')))
  const r = await asService((c) => c.query('select last_minute from desiderata where doctor_id = $1', [admin.doctorId]))
  expect(r.rows[0].last_minute).toBe(true)
})
