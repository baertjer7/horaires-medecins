import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuditEntry } from '../../domain/audit'
import type { Doctor } from '../../domain/types'
import { I18nProvider } from '../../i18n'
import JournalPage from './JournalPage'

const journalApi = vi.hoisted(() => ({ listAudit: vi.fn(), AUDIT_PAGE_SIZE: 2 }))
const doctorsApi = vi.hoisted(() => ({ listDoctorsWithAccount: vi.fn() }))
const exportApi = vi.hoisted(() => ({ fetchExportData: vi.fn() }))
vi.mock('../../lib/api/journal', () => journalApi)
vi.mock('../../lib/api/doctors', () => doctorsApi)
vi.mock('../../lib/api/exportData', () => exportApi)

const doc = (id: string, shortName: string, role: Doctor['role'] = 'utilisateur') => ({
  id, userId: `u-${id}`, displayName: shortName, shortName, color: '1', role, isExternal: false, isOccasional: false,
  fixedDays: false, startDate: '2020-01-01', endDate: null,
})

const change: AuditEntry = {
  id: 2, at: '2027-03-12T14:05:00', actor: 'u-a', actorDoctorId: 'a', tableName: 'assignments', rowId: 'p1', action: 'UPDATE',
  before: { date: '2027-03-14', post: 'N1', doctor_id: 'b' },
  after: { date: '2027-03-14', post: 'N1', doctor_id: 'c' },
}
const other: AuditEntry = { ...change, id: 1, at: '2027-03-11T09:00:00', action: 'INSERT', before: null }

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-03-20T12:00:00') })
  doctorsApi.listDoctorsWithAccount.mockResolvedValue([doc('a', 'Alpha', 'admin1'), doc('b', 'Bravo'), doc('c', 'Charlie')])
  journalApi.listAudit.mockResolvedValue([change])
})

describe('JournalPage', () => {
  it('affiche le libellé lisible d’un changement de shift', async () => {
    render(<JournalPage />)
    expect(await screen.findByText('12/03 14:05 — Alpha (admin 1) — Shift 14/03 N1 : Bravo → Charlie')).toBeTruthy()
    const q = journalApi.listAudit.mock.calls[0][0]
    expect(q).toMatchObject({ from: '2027-03-01', to: '2027-03-31', page: 0 })
  })

  it('affiche le nom d’un auteur parti (login supprimé)', async () => {
    doctorsApi.listDoctorsWithAccount.mockResolvedValue([
      { ...doc('a', 'Alpha', 'admin1'), userId: null }, doc('b', 'Bravo'), doc('c', 'Charlie'),
    ])
    journalApi.listAudit.mockResolvedValue([{ ...change, actor: null }])
    render(<JournalPage />)
    expect(await screen.findByText('12/03 14:05 — Alpha (admin 1) — Shift 14/03 N1 : Bravo → Charlie')).toBeTruthy()
    expect(journalApi.listAudit).toHaveBeenCalledTimes(1)
  })

  it('filtre par médecin et pagine', async () => {
    journalApi.listAudit.mockResolvedValue([change, other])
    const user = userEvent.setup({ advanceTimers: () => undefined })
    render(<JournalPage />)
    await screen.findByText(/Bravo → Charlie/)
    await user.selectOptions(screen.getByLabelText('Médecin'), 'b')
    await waitFor(() =>
      expect(journalApi.listAudit).toHaveBeenLastCalledWith(
        expect.objectContaining({ doctorId: 'b', doctorUserId: 'u-b', page: 0 }),
      ),
    )
    await screen.findByText(/Bravo → Charlie/)
    await user.click(screen.getByRole('button', { name: 'Plus ancien' }))
    await waitFor(() => expect(journalApi.listAudit).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 })))
  })
})

describe('JournalPage (néerlandais)', () => {
  it('toont een logboekregel en de filters in het Nederlands', async () => {
    localStorage.setItem('langue', 'nl')
    render(<I18nProvider><JournalPage /></I18nProvider>)
    expect(await screen.findByText('12/03 14:05 — Alpha (Admin 1) — Shift 14/03 N1: Bravo → Charlie')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Logboek en export' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Alles exporteren' })).toBeTruthy()
    expect(screen.getByRole('option', { name: 'Alle artsen' })).toBeTruthy()
    expect(screen.getByRole('option', { name: 'Schoolvakanties' })).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/\b(Médecin|Médecins|Chargement|Retirer|Statistiques|Alertes?|Journal|Réglages|Enregistrer|Annuler|Fermer|Supprimer|Modifier|Groupe|Poste|Gestion)\b/)
    localStorage.removeItem('langue')
  })
})
