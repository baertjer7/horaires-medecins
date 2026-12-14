import test from 'node:test'
import { mkdtemp, readFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { toRows, monthGrid, fetchAll, run, TABLES } from './export.mjs'

test('toRows : BOM, séparateur ; et échappement', () => {
  const csv = toRows('doctors', [
    { id: 'a', note: 'a;b', cite: 'il dit "oui"', multi: 'l1\nl2', vide: null, ok: true },
  ])
  assert.equal(csv.charCodeAt(0), 0xfeff)
  const [header, ...rest] = csv.slice(1).split('\r\n')
  assert.equal(header, 'id;note;cite;multi;vide;ok')
  assert.equal(rest.join('\r\n'), 'a;"a;b";"il dit ""oui""";"l1\nl2";;true\r\n')
})

test('toRows : valeurs JSON sérialisées, colonnes en union', () => {
  const csv = toRows('audit_log', [{ id: 1, before: null }, { id: 2, before: { a: 1 }, after: [1, 2] }])
  const lines = csv.slice(1).split('\r\n')
  assert.equal(lines[0], 'id;before;after')
  assert.equal(lines[1], '1;;')
  assert.equal(lines[2], '2;"{""a"":1}";[1,2]')
})

test('toRows : table vide = BOM seul', () => {
  assert.equal(toRows('notifications', []), '﻿')
})

test('monthGrid : une ligne par date, 5 colonnes de postes', () => {
  const doctors = [
    { id: 'd1', short_name: 'Dupont' },
    { id: 'd2', short_name: 'Externe; Jean' },
  ]
  const assignments = [
    { date: '2028-02-01', post: 'J1', doctor_id: 'd1' },
    { date: '2028-02-01', post: 'N1', doctor_id: 'd2' },
    { date: '2028-02-29', post: 'N2', doctor_id: 'd1' },
    { date: '2028-03-01', post: 'J1', doctor_id: 'd1' }, // hors mois
    { date: '2028-02-02', post: 'J2', doctor_id: null },
  ]
  const csv = monthGrid(2028, 2, assignments, doctors)
  const lines = csv.slice(1).trimEnd().split('\r\n')
  assert.equal(lines.length, 1 + 29) // 2028 bissextile
  assert.equal(lines[0], 'Date;J1;J2;J3;N1;N2')
  assert.equal(lines[1], '2028-02-01;Dupont;;;"Externe; Jean";')
  assert.equal(lines[2], '2028-02-02;;;;;')
  assert.equal(lines[29], '2028-02-29;;;;;Dupont')
  for (const l of lines) assert.equal(l.replace(/"[^"]*"/g, 'x').split(';').length, 6)
})

test('fetchAll : pagine par 1000 jusqu’à une page courte', async () => {
  const calls = []
  const fakeFetch = async (url) => {
    calls.push(url)
    const offset = Number(new URL(url).searchParams.get('offset'))
    const n = offset === 0 ? 1000 : 3
    return { ok: true, json: async () => Array.from({ length: n }, (_, i) => ({ id: offset + i })) }
  }
  const rows = await fetchAll('https://x.supabase.co', 'k', 'assignments', fakeFetch)
  assert.equal(rows.length, 1003)
  assert.equal(calls.length, 2)
  assert.match(calls[0], /order=id/)
})

test('fetchAll : une erreur HTTP fait échouer', async () => {
  const fakeFetch = async () => ({ ok: false, status: 500, text: async () => 'boom' })
  await assert.rejects(fetchAll('https://x.supabase.co', 'k', 'doctors', fakeFetch), /500/)
})

test('TABLES : les 13 tables attendues', () => {
  assert.equal(TABLES.length, 13)
  assert.ok(TABLES.every((t) => t.name && t.order.length))
})

const noWait = async () => {}

test('fetchAll : 2 nouvelles tentatives sur 5xx puis succès', async () => {
  let n = 0
  const fakeFetch = async () => (++n < 3
    ? { ok: false, status: 503, text: async () => 'indispo' }
    : { ok: true, json: async () => [{ id: 1 }] })
  assert.deepEqual(await fetchAll('http://x', 'k', 'doctors', fakeFetch, noWait), [{ id: 1 }])
  assert.equal(n, 3)
})

test('fetchAll : erreur réseau répétée = échec après 3 essais ; 4xx = aucun nouvel essai', async () => {
  let n = 0
  await assert.rejects(fetchAll('http://x', 'k', 'doctors', async () => { n++; throw new Error('coupé') }, noWait), /réseau/)
  assert.equal(n, 3)
  n = 0
  await assert.rejects(
    fetchAll('http://x', 'k', 'doctors', async () => { n++; return { ok: false, status: 401, text: async () => '' } }, noWait),
    /401/,
  )
  assert.equal(n, 1)
})

const DATA = {
  months: [{ year: 2026, month: 11, status: 'cloture' }],
  doctors: [{ id: 'd1', user_id: null, display_name: 'A Dupont', short_name: 'Dupont', email: null, role: 'utilisateur', is_external: false, fixed_days: false, start_date: '2020-01-01', end_date: null }],
  assignments: [{ id: 'a1', date: '2026-11-03', post: 'J1', doctor_id: 'd1' }],
}
const fakeFetch = async (u) => ({ ok: true, json: async () => DATA[new URL(u).pathname.split('/').pop()] ?? [] })
const opts = (root, extra = {}) => ({ url: 'http://x', key: 'k', root, fetchFn: fakeFetch, log: () => {}, sleep: noWait, build: async () => new Uint8Array([1, 2, 3]).buffer, ...extra })

test('run : deuxième passage sans changement = seul le témoin est réécrit', async () => {
  const root = await mkdtemp(join(tmpdir(), 'sauv-'))
  const first = await run(opts(root, { now: () => new Date('2026-12-14T02:17:00Z') }))
  assert.ok(first.includes('donnees/json/doctors.json') && first.includes('mois-clotures/2026-11.csv') && first.includes('donnees/horaires.xlsx'))
  const second = await run(opts(root, { now: () => new Date('2026-12-15T02:17:00Z') }))
  assert.deepEqual(second, ['donnees/derniere-sauvegarde.txt'])
  const temoin = await readFile(join(root, 'donnees/derniere-sauvegarde.txt'), 'utf8')
  assert.match(temoin, /2026-12-15T02:17:00.000Z/)
  assert.match(temoin, /doctors : 1 lignes/)
})

test('run : échec du classeur = données et témoin écrits, puis erreur', async () => {
  const root = await mkdtemp(join(tmpdir(), 'sauv-'))
  await assert.rejects(run(opts(root, { build: async () => { throw new Error('exceljs HS') } })), /Classeur Excel : exceljs HS/)
  assert.equal((await readdir(join(root, 'donnees/json'))).length, 13)
  assert.match(await readFile(join(root, 'donnees/derniere-sauvegarde.txt'), 'utf8'), /ATTENTION/)
  assert.ok((await readdir(join(root, 'mois-clotures'))).includes('2026-11.csv'))
})

test('run : échec de lecture = rien n’est écrit', async () => {
  const root = await mkdtemp(join(tmpdir(), 'sauv-'))
  await assert.rejects(run(opts(root, { fetchFn: async () => ({ ok: false, status: 400, text: async () => 'x' }) })), /400/)
  assert.deepEqual(await readdir(root), [])
})

test('run : le classeur reçoit toutes les tables, y compris campagnes, offres, réglages, vacances et alertes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'sauv-'))
  let recu = null
  await run(opts(root, { build: async (d) => { recu = d; return new Uint8Array([1]).buffer } }))
  assert.deepEqual(Object.keys(recu).sort(), [
    'alertDismissals', 'assignments', 'auditLog', 'campaigns', 'desiderata', 'doctors', 'exchangeOffers',
    'exchangeRequests', 'leaveRequests', 'months', 'schoolHolidays', 'settings',
  ])
  assert.ok(Object.values(recu).every(Array.isArray))
  assert.equal(recu.doctors.length, 1)
})
