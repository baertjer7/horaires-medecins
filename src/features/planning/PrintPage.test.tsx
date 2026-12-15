import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Assignment, Doctor } from '../../domain/types'
import { DEFAULT_SETTINGS } from '../../domain/types'
import { I18nProvider } from '../../i18n'
import PrintPage from './PrintPage'

const planningApi = vi.hoisted(() => ({ getAssignments: vi.fn() }))
const monthsApi = vi.hoisted(() => ({ getMonth: vi.fn() }))
const settingsApi = vi.hoisted(() => ({ getSettings: vi.fn() }))
const doctorsApi = vi.hoisted(() => ({ listDoctors: vi.fn() }))
vi.mock('../../lib/api/planning', () => planningApi)
vi.mock('../../lib/api/months', () => monthsApi)
vi.mock('../../lib/api/settings', () => settingsApi)
vi.mock('../../lib/api/doctors', () => doctorsApi)

function doctor(id: string, shortName: string, isExternal = false): Doctor {
  return {
    id, displayName: shortName, shortName, color: '1', role: 'utilisateur',
    isExternal, isOccasional: false, fixedDays: false, startDate: '2020-01-01', endDate: null,
  }
}

const assignments: Assignment[] = [
  { id: 'a1', date: '2027-02-01', post: 'J1', doctorId: 'd0' },
  { id: 'a2', date: '2027-02-01', post: 'N2', doctorId: 'd1' },
]

function renderPage(url = '/imprimer/2027/2') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/imprimer/:year/:month" element={<PrintPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  doctorsApi.listDoctors.mockResolvedValue([doctor('d0', 'Martin'), doctor('d1', 'Dupont (ext.)', true)])
  planningApi.getAssignments.mockResolvedValue(assignments)
  settingsApi.getSettings.mockResolvedValue(DEFAULT_SETTINGS)
  monthsApi.getMonth.mockResolvedValue({
    status: 'cloture', correctedAfterClose: false, closedAt: '2027-03-01T10:00:00Z',
  })
})

describe('PrintPage', () => {
  it('affiche le mois et le statut clôturé en en-tête', async () => {
    renderPage()
    expect(
      await screen.findByRole('heading', { name: 'Planning février 2027 — Clôturé le 01/03/2027' }),
    ).toBeInTheDocument()
    expect(screen.queryByText('Corrigé après clôture')).not.toBeInTheDocument()
  })

  it('indique « Publié, non clôturé »', async () => {
    monthsApi.getMonth.mockResolvedValue({ status: 'publie', correctedAfterClose: false, closedAt: null })
    renderPage()
    expect(
      await screen.findByRole('heading', { name: 'Planning février 2027 — Publié, non clôturé' }),
    ).toBeInTheDocument()
  })

  it('mentionne la correction après clôture', async () => {
    monthsApi.getMonth.mockResolvedValue({
      status: 'cloture', correctedAfterClose: true, closedAt: '2027-03-01T10:00:00Z',
    })
    renderPage()
    expect(await screen.findByText('Corrigé après clôture')).toBeInTheDocument()
  })

  it('a 28 lignes pour février 2027 et 5 colonnes de postes', async () => {
    renderPage()
    await screen.findByRole('heading', { level: 1 })
    const rows = screen.getAllByRole('row')
    expect(rows).toHaveLength(29) // en-tête + 28 jours
    expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Date', 'J1', 'J2', 'X', 'N1', 'N2'])
    expect(within(rows[1]).getByRole('rowheader')).toHaveTextContent('lu 01/02')
    expect(rows[6]).toHaveAttribute('data-kind', 'weekend') // sa 06/02
  })

  it('en néerlandais : codes D1 D2 X N1 N2, dagen en status', async () => {
    localStorage.setItem('langue', 'nl')
    render(
      <I18nProvider>
        <MemoryRouter initialEntries={['/imprimer/2027/2']}>
          <Routes>
            <Route path="/imprimer/:year/:month" element={<PrintPage />} />
          </Routes>
        </MemoryRouter>
      </I18nProvider>,
    )
    expect(
      await screen.findByRole('heading', { name: 'Planning februari 2027 — Afgesloten op 01/03/2027' }),
    ).toBeInTheDocument()
    expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Datum', 'D1', 'D2', 'X', 'N1', 'N2'])
    expect(within(screen.getAllByRole('row')[1]).getByRole('rowheader')).toHaveTextContent('ma 01/02')
    expect(screen.getByRole('button', { name: 'Afdrukken / PDF' })).toBeInTheDocument()
    expect(screen.getByText(/^Afgedrukt op /)).toBeInTheDocument()
  })

  it('affiche les noms, externes compris', async () => {
    renderPage()
    await screen.findByRole('heading', { level: 1 })
    const first = screen.getAllByRole('row')[1]
    expect(within(first).getByText('Martin')).toBeInTheDocument()
    expect(within(first).getByText('Dupont (ext.)')).toBeInTheDocument()
  })

  it('imprime au clic sur « Imprimer / PDF »', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined)
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Imprimer / PDF' }))
    expect(print).toHaveBeenCalledOnce()
  })

  it('refuse d’imprimer un mois en préparation', async () => {
    monthsApi.getMonth.mockResolvedValue({ status: 'preparation', correctedAfterClose: false, closedAt: null })
    renderPage()
    expect(await screen.findByText(/pas encore publié/)).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(planningApi.getAssignments).not.toHaveBeenCalled()
  })
})
