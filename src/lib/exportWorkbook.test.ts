// @vitest-environment node
import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'
import { buildWorkbook, SHEET_NAMES } from './exportWorkbook'
import type { ExportData } from './exportWorkbook'

const doctor = (id: string, short: string, extra: Partial<ExportData['doctors'][number]> = {}) => ({
  id, user_id: `u-${id}`, display_name: `Dr ${short}`, short_name: short, email: null, role: 'utilisateur',
  is_external: false, is_occasional: false, fixed_days: false, start_date: '2020-01-01', end_date: null, ...extra,
})

const data: ExportData = {
  doctors: [doctor('a', 'Alpha', { role: 'admin1' }), doctor('b', 'Bravo'), doctor('c', 'Externe', { user_id: null, is_external: true })],
  months: [{ year: 2027, month: 3, status: 'publie' }],
  assignments: [
    { id: 'p1', date: '2027-03-14', post: 'N1', doctor_id: 'c' },
    { id: 'p2', date: '2027-03-14', post: 'J1', doctor_id: 'b' },
    { id: 'p3', date: '2027-03-15', post: 'J1', doctor_id: null },
  ],
  leaveRequests: [{ doctor_id: 'b', start_date: '2027-03-20', end_date: '2027-03-25', status: 'valide', admin_comment: null, campaign_id: 'k1', last_minute: false }, { doctor_id: 'b', start_date: '2027-04-02', end_date: '2027-04-03', status: 'en_attente', admin_comment: null, campaign_id: null, last_minute: true }],
  desiderata: [{ doctor_id: 'b', date: '2027-03-12', part: 'nuit', campaign_id: null, last_minute: true }],
  exchangeRequests: [{
    id: 'x1', kind: 'cession', mode: 'cantonade', requester_id: 'b', assignment_id: 'p2', target_doctor_id: null,
    target_assignment_id: null, taker_id: 'c', taken_assignment_id: null, status: 'conclue',
    created_at: '2027-03-01T10:00:00Z', concluded_at: '2027-03-02T10:00:00Z',
  }],
  campaigns: [{
    id: 'k1', kind: 'conges', first_month: '2027-01-01', last_month: '2027-03-01', deadline: '2026-12-31',
    status: 'verrouillee', created_at: '2026-11-01T09:00:00Z',
  }],
  exchangeOffers: [{
    id: 'o1', request_id: 'x1', offerer_id: 'a', offered_assignment_id: 'p3', status: 'ecartee', created_at: '2027-03-01T11:00:00Z',
  }],
  settings: [{ key: 'thresholds', value: { min: 2 } }],
  schoolHolidays: [{ id: 'h1', label: 'Pâques', start_date: '2027-03-29', end_date: '2027-04-11' }],
  alertDismissals: [{
    signature: 's1', rule: 'double_jour', doctor_id: 'b', date: '2027-03-14', comment: 'accord',
    dismissed_by: 'a', dismissed_at: '2027-03-10T08:00:00Z',
  }],
  auditLog: [{
    id: 1, at: '2027-03-12T14:05:00Z', actor: null, actor_doctor_id: 'a', table_name: 'assignments', row_id: 'p1', action: 'UPDATE',
    before: { date: '2027-03-14', post: 'N1', doctor_id: 'b' }, after: { date: '2027-03-14', post: 'N1', doctor_id: 'c' },
  }],
}

async function load(): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await buildWorkbook(data))
  return wb
}

describe('buildWorkbook', () => {
  it('produit les feuilles nommées : les six d’origine, puis les tables restantes', async () => {
    const wb = await load()
    expect(wb.worksheets.map((w) => w.name)).toEqual([...SHEET_NAMES])
    expect(SHEET_NAMES).toEqual([
      'Planning', 'Congés', 'Desiderata', 'Échanges', 'Médecins', 'Journal',
      'Campagnes', 'Offres d’échange', 'Réglages', 'Vacances scolaires', 'Alertes retirées',
    ])
  })

  it('les feuilles ajoutées portent campagnes, offres, réglages, vacances et alertes retirées', async () => {
    const wb = await load()
    const values = (sheet: string) => (wb.getWorksheet(sheet)!.getRow(2).values as unknown[]).slice(1)
    expect(values('Campagnes')).toEqual(['congés', '2027-01', '2027-03', '2026-12-31', 'verrouillée', '2026-11-01 09:00:00'])
    expect(values('Offres d’échange')).toEqual(['Bravo', '2027-03-14 J1', 'Alpha', '2027-03-15 J1', 'écartée', '2027-03-01 11:00:00'])
    expect(values('Réglages')).toEqual(['thresholds', '{"min":2}'])
    expect(values('Vacances scolaires')).toEqual(['Pâques', '2027-03-29', '2027-04-11'])
    expect(values('Alertes retirées')).toEqual(['2027-03-14', 'Deux postes de jour le même jour', 'Bravo', 'accord', 'Alpha', '2027-03-10 08:00:00'])
  })

  it('la feuille Planning a une ligne par poste attribué, avec le statut du mois', async () => {
    const ws = (await load()).getWorksheet('Planning')!
    const rows = ws.getRows(2, ws.rowCount - 1)!.map((r) => (r.values as unknown[]).slice(1))
    expect(rows).toEqual([
      ['2027-03-14', 'J1', 'Bravo', 'publié'],
      ['2027-03-14', 'N1', 'Externe', 'publié'],
    ])
  })

  it('les autres feuilles portent les lignes lisibles', async () => {
    const wb = await load()
    expect(wb.getWorksheet('Congés')!.getRow(2).getCell(1).value).toBe('Bravo')
    expect(wb.getWorksheet('Desiderata')!.rowCount).toBe(2)
    const leaves = wb.getWorksheet('Congés')!
    expect([6, 7].map((c) => leaves.getRow(2).getCell(c).value)).toEqual(['congés 2027-01 à 2027-03', 'non'])
    expect([6, 7].map((c) => leaves.getRow(3).getCell(c).value)).toEqual(['', 'oui'])
    const des = wb.getWorksheet('Desiderata')!
    expect([4, 5].map((c) => des.getRow(2).getCell(c).value)).toEqual(['', 'oui'])
    expect(wb.getWorksheet('Échanges')!.getRow(2).getCell(7).value).toBe('Externe')
    expect(wb.getWorksheet('Médecins')!.rowCount).toBe(4)
    const journal = wb.getWorksheet('Journal')!.getRow(2)
    expect(journal.getCell(2).value).toBe('Alpha')
    expect(journal.getCell(3).value).toBe('admin 1')
    expect(journal.getCell(6).value).toBe('Shift 14/03 N1 : Bravo → Externe')
  })
})
