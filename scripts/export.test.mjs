import test from 'node:test'
import assert from 'node:assert/strict'
import { toRows, monthGrid, fetchAll, TABLES } from './export.mjs'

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
  for (const l of lines.slice(1)) assert.equal(l.split(';').length >= 6, true)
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
