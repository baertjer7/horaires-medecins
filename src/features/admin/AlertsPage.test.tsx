import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Assignment, Doctor } from '../../domain/types'
import { I18nProvider } from '../../i18n'
import AlertsPage from './AlertsPage'

const planningApi = vi.hoisted(() => ({ getAssignments: vi.fn(), getAssignmentsOnDates: vi.fn(async (): Promise<unknown[]> => []) }))
const leaveApi = vi.hoisted(() => ({ getValidatedLeaves: vi.fn(), getAllDesiderata: vi.fn() }))
const alertsApi = vi.hoisted(() => ({ listDismissedSignatures: vi.fn(), dismissAlert: vi.fn() }))
const doctorsApi = vi.hoisted(() => ({ listDoctors: vi.fn() }))

vi.mock('../../lib/api/planning', () => planningApi)
vi.mock('../../lib/api/leave', () => leaveApi)
vi.mock('../../lib/api/alerts', () => alertsApi)
vi.mock('../../lib/api/doctors', () => doctorsApi)

const martin: Doctor = {
  id: 'd0', displayName: 'Martin', shortName: 'Martin', color: '4', role: 'utilisateur',
  isExternal: false, isOccasional: false, fixedDays: false, startDate: '2020-01-01', endDate: null,
}

let n = 0
const a = (date: string, post: Assignment['post'], doctorId = 'd0'): Assignment => ({
  id: `a${++n}`, date, post, doctorId,
})

// Deux alertes en novembre 2026, une en janvier 2027.
const base: Assignment[] = [
  { id: 'x1', date: '2026-11-10', post: 'J1', doctorId: 'd0' },
  { id: 'x2', date: '2026-11-10', post: 'J2', doctorId: 'd0' },
  { id: 'x3', date: '2027-01-05', post: 'N1', doctorId: 'd0' },
  { id: 'x4', date: '2027-01-05', post: 'N2', doctorId: 'd0' },
]

function renderPage() {
  return render(
    <MemoryRouter>
      <AlertsPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-14T12:00:00') })
  planningApi.getAssignments.mockResolvedValue(base)
  leaveApi.getValidatedLeaves.mockResolvedValue([])
  leaveApi.getAllDesiderata.mockResolvedValue([])
  alertsApi.listDismissedSignatures.mockResolvedValue(new Set())
  alertsApi.dismissAlert.mockResolvedValue(undefined)
  doctorsApi.listDoctors.mockResolvedValue([martin])
})

afterEach(() => {
  vi.useRealTimers()
})

describe('AlertsPage', () => {
  it('groupe les alertes par mois, le plus récent d’abord, avec un lien vers le planning', async () => {
    renderPage()
    const headings = await screen.findAllByRole('heading', { level: 2 })
    expect(headings.map((h) => h.textContent)).toEqual(['Janvier 2027', 'Novembre 2026'])
    expect(planningApi.getAssignments).toHaveBeenCalledWith('2025-11-30', '2027-04-01')
    expect(leaveApi.getValidatedLeaves).toHaveBeenCalledWith('2025-12-01', '2027-03-31')
    const section = screen.getByRole('region', { name: 'Novembre 2026' })
    expect(within(section).getByText('Martin')).toBeTruthy()
    expect(within(section).getByText('Deux shifts de jour le même jour')).toBeTruthy()
    expect(within(section).getByRole('link', { name: /voir/i }).getAttribute('href')).toBe(
      '/planning?mois=2026-11',
    )
  })

  it('n’affiche pas une alerte déjà retirée', async () => {
    alertsApi.listDismissedSignatures.mockResolvedValue(
      new Set(['double_jour|d0|2026-11-10|x1,x2']),
    )
    renderPage()
    await screen.findByRole('region', { name: 'Janvier 2027' })
    expect(screen.queryByRole('region', { name: 'Novembre 2026' })).toBeNull()
  })

  it('retire une alerte avec son commentaire, la fait disparaître et prévient les pastilles', async () => {
    const changed = vi.fn()
    window.addEventListener('alerts-changed', changed)
    renderPage()
    const section = await screen.findByRole('region', { name: 'Novembre 2026' })
    await userEvent.type(within(section).getByLabelText('Commentaire (facultatif)'), 'Voulu')
    await userEvent.click(within(section).getByRole('button', { name: 'Retirer' }))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Novembre 2026' })).toBeNull())
    expect(alertsApi.dismissAlert).toHaveBeenCalledWith(
      expect.objectContaining({ rule: 'double_jour', date: '2026-11-10' }),
      'Voulu',
    )
    expect(changed).toHaveBeenCalled()
    expect(screen.getByRole('region', { name: 'Janvier 2027' })).toBeTruthy()
    window.removeEventListener('alerts-changed', changed)
  })

  it('une nouvelle attribution sur la même date fait réapparaître l’alerte', async () => {
    alertsApi.listDismissedSignatures.mockResolvedValue(
      new Set(['double_jour|d0|2026-11-10|x1,x2']),
    )
    planningApi.getAssignments.mockResolvedValue([...base, a('2026-11-10', 'J3')])
    renderPage()
    const section = await screen.findByRole('region', { name: 'Novembre 2026' })
    expect(within(section).getByText('Deux shifts de jour le même jour')).toBeTruthy()
  })

  it('affiche un message quand il n’y a aucune alerte', async () => {
    planningApi.getAssignments.mockResolvedValue([])
    renderPage()
    expect(await screen.findByText('Aucune alerte à traiter')).toBeTruthy()
  })
})

describe('AlertsPage (néerlandais)', () => {
  it('toont de meldingen in het Nederlands, per maand', async () => {
    localStorage.setItem('langue', 'nl')
    const user = userEvent.setup({ advanceTimers: () => undefined })
    render(<I18nProvider><MemoryRouter><AlertsPage /></MemoryRouter></I18nProvider>)
    expect(await screen.findByRole('heading', { name: 'Meldingen' })).toBeTruthy()
    const section = await screen.findByRole('region', { name: 'November 2026' })
    expect(within(section).getByText('Twee dagshifts op dezelfde dag')).toBeTruthy()
    expect(within(section).getByText('10 november')).toBeTruthy()
    expect(within(section).getByRole('link', { name: 'Bekijken in de planning' })).toBeTruthy()
    await user.type(within(section).getByLabelText('Opmerking (optioneel)'), 'ok')
    alertsApi.dismissAlert.mockRejectedValueOnce(new Error('x'))
    await user.click(within(section).getByRole('button', { name: 'Melding wegnemen' }))
    expect(await within(section).findByRole('alert')).toHaveTextContent('Deze melding kon niet worden weggenomen')
    localStorage.removeItem('langue')
  })
})
