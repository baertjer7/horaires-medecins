import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ORDRE, restaurer } from './restaurer.mjs'

test('restaurer : vide réglages, vacances scolaires et journal (créés par les migrations) avant de les réinsérer', async () => {
  const dossier = await mkdtemp(join(tmpdir(), 'rest-'))
  for (const t of ORDRE) {
    const lignes = t === 'school_holidays' ? [{ id: 'h1', label: 'Pâques', start_date: '2027-03-29', end_date: '2027-04-11' }] : []
    await writeFile(join(dossier, `${t}.json`), JSON.stringify(lignes))
  }
  const requetes = []
  const client = { query: async (sql) => { requetes.push(sql); return { rows: [] } } }
  const log = console.log
  console.log = () => {}
  try {
    await restaurer(client, dossier)
  } finally {
    console.log = log
  }
  const vidages = requetes.filter((q) => q.startsWith('delete from'))
  assert.deepEqual(vidages.sort(), ['delete from public.audit_log', 'delete from public.school_holidays', 'delete from public.settings'])
  const vide = requetes.indexOf('delete from public.school_holidays')
  const insere = requetes.findIndex((q) => q.startsWith('insert into public.school_holidays'))
  assert.ok(vide >= 0 && insere > vide)
  assert.equal(requetes.at(-1), 'commit')
})
