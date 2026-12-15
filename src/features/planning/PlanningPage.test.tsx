import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Assignment, Doctor } from '../../domain/types'
import { DEFAULT_SETTINGS } from '../../domain/types'
import { I18nProvider } from '../../i18n'
import PlanningPage from './PlanningPage'

const planningApi = vi.hoisted(() => ({ getAssignments: vi.fn(), setAssignment: vi.fn(), getAssignmentsOnDates: vi.fn(async (): Promise<unknown[]> => []) }))
const monthsApi = vi.hoisted(() => ({ getMonth: vi.fn(), setMonthStatus: vi.fn() }))
const settingsApi = vi.hoisted(() => ({ getSettings: vi.fn(), saveSettings: vi.fn() }))
const doctorsApi = vi.hoisted(() => ({ listDoctors: vi.fn() }))
const auth = vi.hoisted(() => ({ value: { doctor: null as unknown, isAdmin: false } }))

vi.mock('../../lib/api/planning', () => planningApi)
vi.mock('../../lib/api/months', () => monthsApi)
// Pas de congés ni de desiderata dans ces scénarios.
const leaveApi = vi.hoisted(() => ({
  getValidatedLeaves: vi.fn(async () => []),
  getAllDesiderata: vi.fn(async () => []),
  getMyDesiderata: vi.fn(async () => []),
}))
vi.mock('../../lib/api/leave', () => leaveApi)
const alertsApi = vi.hoisted(() => ({ listDismissedSignatures: vi.fn(async () => new Set<string>()) }))
vi.mock('../../lib/api/alerts', () => alertsApi)
vi.mock('../../lib/api/settings', () => settingsApi)
// Dons d'heures : aucun dans ces scénarios.
vi.mock('../../lib/api/gifts', () => ({ listAcceptedGifts: vi.fn(async () => []), createHourGift: vi.fn() }))
vi.mock('../../lib/api/doctors', () => doctorsApi)
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => auth.value }))
const ratesApi = vi.hoisted(() => ({ listRates: vi.fn() }))
vi.mock('../../lib/api/rates', () => ratesApi)
const shareLib = vi.hoisted(() => ({ sharePdf: vi.fn() }))
vi.mock('../../lib/sharePdf', () => shareLib)
const pdfLib = vi.hoisted(() => ({
  buildPlanningPdf: vi.fn(),
  planningPdfFilename: (y: number, m: number) => `Planning-${y}-${String(m).padStart(2, '0')}.pdf`,
  planningPdfTitle: () => 'Planning janvier 2027 — Publié, non clôturé',
}))
vi.mock('./planningPdf', () => pdfLib)

function doctor(id: string, shortName: string, color: string): Doctor {
  return {
    id, displayName: shortName, shortName, color, role: 'utilisateur',
    isExternal: false, isOccasional: false, fixedDays: false, startDate: '2020-01-01', endDate: null,
  }
}

const martin = doctor('d0', 'Martin', '4')
const bernard = doctor('d1', 'Bernard', '2')
const leroy = doctor('d2', 'Leroy', '6')

let n = 0
const a = (date: string, post: Assignment['post'], doctorId: string): Assignment => ({
  id: `a${++n}`, date, post, doctorId,
})

const assignments: Assignment[] = [
  a('2027-01-04', 'J1', 'd0'),
  a('2027-01-04', 'N1', 'd1'),
  a('2027-01-04', 'J2', 'd2'),
  a('2027-01-05', 'J1', 'd1'),
  a('2027-01-05', 'J3', 'd0'),
  a('2027-01-06', 'N2', 'd0'),
]

function renderPage(url = '/planning') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <PlanningPage />
    </MemoryRouter>,
  )
}

function row(label: string) {
  return screen.getByRole('row', { name: label })
}

function post(rowLabel: string, name: string) {
  return within(row(rowLabel)).getByRole('button', { name })
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2027, 0, 15, 10, 0))
  auth.value = { doctor: martin, isAdmin: false }
  doctorsApi.listDoctors.mockResolvedValue([martin, bernard, leroy])
  monthsApi.getMonth.mockResolvedValue({ status: 'publie', correctedAfterClose: false, closedAt: null })
  planningApi.getAssignments.mockResolvedValue(assignments)
  settingsApi.getSettings.mockResolvedValue(DEFAULT_SETTINGS)
  ratesApi.listRates.mockResolvedValue([{ id: 'r1', doctorId: 'd0', rate: 90, validFrom: '2027-01-01' }])
  pdfLib.buildPlanningPdf.mockResolvedValue(new Blob(['%PDF']))
  shareLib.sharePdf.mockResolvedValue(undefined)
})

afterEach(() => vi.useRealTimers())

describe('PlanningPage', () => {
  it('masque les alertes retirées et ouvre le mois demandé par ?mois=', async () => {
    const double = [
      { id: 'p1', date: '2027-03-02', post: 'J1', doctorId: 'd0' },
      { id: 'p2', date: '2027-03-02', post: 'J2', doctorId: 'd0' },
    ] as Assignment[]
    planningApi.getAssignments.mockResolvedValue(double)
    const { unmount } = renderPage('/planning?mois=2027-03')
    expect(await screen.findByRole('heading', { name: 'Mars 2027' })).toBeInTheDocument()
    expect(await screen.findAllByLabelText('Alerte à contrôler')).toHaveLength(2)
    unmount()

    alertsApi.listDismissedSignatures.mockResolvedValue(new Set(['double_jour|d0|2027-03-02|p1,p2']))
    renderPage('/planning?mois=2027-03')
    expect(await screen.findByRole('heading', { name: 'Mars 2027' })).toBeInTheDocument()
    await screen.findByRole('button', { name: 'Shift 2 jour : Martin' })
    expect(screen.queryByLabelText('Alerte à contrôler')).toBeNull()
  })

  it('en néerlandais : maand, status, kolommen, dagen en shiften', async () => {
    localStorage.setItem('langue', 'nl')
    auth.value = { doctor: martin, isAdmin: true }
    render(
      <I18nProvider>
        <MemoryRouter initialEntries={['/planning']}>
          <PlanningPage />
        </MemoryRouter>
      </I18nProvider>,
    )
    expect(await screen.findByRole('heading', { name: 'Januari 2027' })).toBeInTheDocument()
    expect(screen.getByText('Gepubliceerd')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Bewerken' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Vorige maand' })).toBeInTheDocument()
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent)
    expect(headers).toEqual(['Datum', 'Shift 1dag · nacht', 'Shift 2dag · nacht', 'X-shiftdag'])
    expect(post('maandag 4 januari', 'Dagshift 1: Martin')).toBeInTheDocument()
    expect(post('maandag 4 januari', 'Nachtshift 1: Bernard')).toBeInTheDocument()
    expect(post('dinsdag 5 januari', 'X-shift: Martin')).toBeInTheDocument()
    expect(post('woensdag 6 januari', 'Dagshift 2: leeg')).toBeInTheDocument()
    expect(within(row('maandag 4 januari')).getByText('ma')).toBeInTheDocument()
    expect(within(row('vrijdag 1 januari')).getByText('Nieuwjaar')).toBeInTheDocument()
  })

  it('une ligne par jour, 3 colonnes, sous-cases jour/nuit, noms de famille', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Janvier 2027' })).toBeInTheDocument()
    expect(screen.getByText('Publié')).toBeInTheDocument()
    expect(planningApi.getAssignments).toHaveBeenCalledWith('2026-12-31', '2027-02-01')

    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent)
    expect(headers.slice(1)).toEqual([
      expect.stringContaining('Shift 1'),
      expect.stringContaining('Shift 2'),
      expect.stringContaining('X-shift'),
    ])
    // 31 jours + la ligne d'en-tête
    expect(screen.getAllByRole('row')).toHaveLength(32)

    const cells = within(row('lundi 4 janvier')).getAllByRole('cell')
    expect(cells).toHaveLength(3)
    expect(within(cells[0]).getAllByRole('button')).toHaveLength(2)
    expect(within(cells[1]).getAllByRole('button')).toHaveLength(2)
    expect(within(cells[2]).getAllByRole('button')).toHaveLength(1)

    expect(within(cells[0]).getByRole('button', { name: 'Shift 1 jour : Martin' })).toHaveTextContent('Martin')
    expect(within(cells[0]).getByRole('button', { name: 'Shift 1 nuit : Bernard' })).toHaveTextContent('Bernard')
    expect(within(cells[1]).getByRole('button', { name: 'Shift 2 jour : Leroy' })).toBeInTheDocument()
    expect(within(cells[1]).getByRole('button', { name: 'Shift 2 nuit : vide' })).toBeInTheDocument()
    expect(within(cells[2]).getByRole('button', { name: 'X-shift : vide' })).toBeInTheDocument()
  })

  it('à l’ouverture, les cases du médecin connecté portent sa couleur', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Janvier 2027' })
    const mine = post('lundi 4 janvier', 'Shift 1 jour : Martin')
    expect(mine).toHaveAttribute('data-highlighted', 'true')
    expect(mine.style.getPropertyValue('--cell-color')).toBe('var(--doctor-4)')
    expect(post('mardi 5 janvier', 'X-shift : Martin')).toHaveAttribute('data-highlighted', 'true')
    expect(post('lundi 4 janvier', 'Shift 1 nuit : Bernard')).toHaveAttribute('data-highlighted', 'false')
    expect(post('lundi 4 janvier', 'Shift 2 jour : Leroy')).toHaveAttribute('data-highlighted', 'false')

    const bar = screen.getByRole('region', { name: 'Médecins colorés' })
    expect(within(bar).getByText('Martin')).toBeInTheDocument()
  })

  it('toucher Bernard l’ajoute sans effacer le médecin connecté ; re-toucher ne retire que lui', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Janvier 2027' })

    await userEvent.click(post('lundi 4 janvier', 'Shift 1 nuit : Bernard'))
    for (const b of [post('lundi 4 janvier', 'Shift 1 nuit : Bernard'), post('mardi 5 janvier', 'Shift 1 jour : Bernard')]) {
      expect(b).toHaveAttribute('data-highlighted', 'true')
      expect(b.style.getPropertyValue('--cell-color')).toBe('var(--doctor-2)')
    }
    expect(post('lundi 4 janvier', 'Shift 1 jour : Martin')).toHaveAttribute('data-highlighted', 'true')
    expect(post('lundi 4 janvier', 'Shift 2 jour : Leroy')).toHaveAttribute('data-highlighted', 'false')
    const bar = screen.getByRole('region', { name: 'Médecins colorés' })
    expect(within(bar).getByText('Bernard')).toBeInTheDocument()

    await userEvent.click(post('mardi 5 janvier', 'Shift 1 jour : Bernard'))
    expect(post('lundi 4 janvier', 'Shift 1 nuit : Bernard')).toHaveAttribute('data-highlighted', 'false')
    expect(post('mardi 5 janvier', 'Shift 1 jour : Bernard')).toHaveAttribute('data-highlighted', 'false')
    expect(post('lundi 4 janvier', 'Shift 1 jour : Martin')).toHaveAttribute('data-highlighted', 'true')
    expect(within(bar).queryByText('Bernard')).not.toBeInTheDocument()
  })

  it('« Tout effacer » retire toutes les couleurs', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Janvier 2027' })
    await userEvent.click(post('lundi 4 janvier', 'Shift 2 jour : Leroy'))
    await userEvent.click(screen.getByRole('button', { name: 'Tout effacer' }))
    expect(post('lundi 4 janvier', 'Shift 1 jour : Martin')).toHaveAttribute('data-highlighted', 'false')
    expect(post('lundi 4 janvier', 'Shift 2 jour : Leroy')).toHaveAttribute('data-highlighted', 'false')
    expect(screen.queryByRole('region', { name: 'Médecins colorés' })).not.toBeInTheDocument()
  })

  it('publie la hauteur réelle de la barre pour le bouton flottant, et la retire avec elle', async () => {
    const callbacks: (() => void)[] = []
    vi.stubGlobal('ResizeObserver', class {
      constructor(cb: () => void) { callbacks.push(cb) }
      observe() {}
      disconnect() {}
    })
    let height = 40
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return { height: this.tagName === 'SECTION' ? height : 0 } as DOMRect
    })
    try {
      renderPage()
      await screen.findByRole('heading', { name: 'Janvier 2027' })
      const root = document.documentElement
      expect(root.style.getPropertyValue('--floating-stack-offset')).toBe('52px')
      height = 96 // la barre passe sur trois lignes
      callbacks.forEach((cb) => cb())
      expect(root.style.getPropertyValue('--floating-stack-offset')).toBe('108px')
      await userEvent.click(screen.getByRole('button', { name: 'Tout effacer' }))
      expect(root.style.getPropertyValue('--floating-stack-offset')).toBe('')
    } finally {
      spy.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('un poste avec alerte affiche le point d’exclamation', async () => {
    // Bernard : deux postes de jour le 7 janvier → alerte « double_jour »
    planningApi.getAssignments.mockResolvedValue([
      ...assignments,
      a('2027-01-07', 'J1', 'd1'),
      a('2027-01-07', 'J2', 'd1'),
    ])
    renderPage()
    await screen.findByRole('heading', { name: 'Janvier 2027' })
    expect(within(post('jeudi 7 janvier', 'Shift 1 jour : Bernard')).getByLabelText('Alerte à contrôler')).toBeInTheDocument()
    expect(within(post('jeudi 7 janvier', 'Shift 2 jour : Bernard')).getByLabelText('Alerte à contrôler')).toBeInTheDocument()
    expect(within(post('lundi 4 janvier', 'Shift 2 jour : Leroy')).queryByLabelText('Alerte à contrôler')).toBeNull()
    expect(within(post('lundi 4 janvier', 'Shift 1 jour : Martin')).queryByLabelText('Alerte à contrôler')).toBeNull()
  })

  it('un utilisateur sur un mois en préparation voit « Ce mois n’est pas encore publié »', async () => {
    monthsApi.getMonth.mockResolvedValue({ status: 'preparation', correctedAfterClose: false, closedAt: null })
    renderPage()
    expect(await screen.findByText('Ce mois n’est pas encore publié')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(planningApi.getAssignments).not.toHaveBeenCalled()
  })

  it('un admin voit la grille d’un mois en préparation', async () => {
    auth.value = { doctor: martin, isAdmin: true }
    monthsApi.getMonth.mockResolvedValue({ status: 'preparation', correctedAfterClose: false, closedAt: null })
    renderPage()
    expect(await screen.findByText('En préparation')).toBeInTheDocument()
    expect(await screen.findByRole('table')).toBeInTheDocument()
  })

  it('navigue vers le mois suivant et précédent', async () => {
    monthsApi.getMonth.mockResolvedValue({ status: 'cloture', correctedAfterClose: true, closedAt: '2027-02-05T10:00:00Z' })
    renderPage()
    expect(await screen.findByText('Corrigé après clôture')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Mois suivant' }))
    expect(await screen.findByRole('heading', { name: 'Février 2027' })).toBeInTheDocument()
    expect(monthsApi.getMonth).toHaveBeenLastCalledWith(2027, 2)
    expect(planningApi.getAssignments).toHaveBeenLastCalledWith('2027-01-31', '2027-03-01')
    await userEvent.click(screen.getByRole('button', { name: 'Mois précédent' }))
    await userEvent.click(screen.getByRole('button', { name: 'Mois précédent' }))
    expect(await screen.findByRole('heading', { name: 'Décembre 2026' })).toBeInTheDocument()
  })
})

describe('MonthGrid', () => {
  it('ligne « En congé : … » sous la date, week-ends et fériés marqués', async () => {
    const { default: MonthGrid } = await import('./MonthGrid')
    render(
      <MonthGrid
        year={2027}
        month={1}
        assignments={assignments}
        doctors={[martin, bernard, leroy]}
        leaves={[
          { id: 'l1', doctorId: 'd1', startDate: '2026-12-28', endDate: '2027-01-05', status: 'valide', lastMinute: false },
          { id: 'l2', doctorId: 'd2', startDate: '2027-01-05', endDate: '2027-01-05', status: 'valide', lastMinute: false },
          { id: 'l3', doctorId: 'd0', startDate: '2027-01-05', endDate: '2027-01-05', status: 'en_attente', lastMinute: false },
        ]}
      />,
    )
    expect(within(row('mardi 5 janvier')).getByText('En congé : Bernard, Leroy')).toBeInTheDocument()
    expect(within(row('mercredi 6 janvier')).queryByText(/En congé/)).not.toBeInTheDocument()
    expect(row('samedi 2 janvier')).toHaveAttribute('data-kind', 'weekend')
    expect(row('vendredi 1 janvier')).toHaveAttribute('data-kind', 'ferie')
    expect(row('lundi 4 janvier')).toHaveAttribute('data-kind', 'semaine')
    expect(row('vendredi 15 janvier')).toHaveAttribute('aria-current', 'date')
  })

  it('transmet le poste touché, vide compris', async () => {
    const { default: MonthGrid } = await import('./MonthGrid')
    const onPostClick = vi.fn()
    render(
      <MonthGrid year={2027} month={1} assignments={assignments} doctors={[martin, bernard, leroy]} onPostClick={onPostClick} />,
    )
    await userEvent.click(post('lundi 4 janvier', 'Shift 1 jour : Martin'))
    expect(onPostClick).toHaveBeenLastCalledWith(assignments[0], expect.any(HTMLButtonElement))
    await userEvent.click(post('lundi 4 janvier', 'X-shift : vide'))
    expect(onPostClick).toHaveBeenLastCalledWith({ date: '2027-01-04', post: 'J3' }, expect.any(HTMLButtonElement))
    // L'élément transmis est la case touchée elle-même.
    expect(onPostClick.mock.lastCall?.[1]).toBe(post('lundi 4 janvier', 'X-shift : vide'))
  })

  it('marque la case ouverte dans la bulle', async () => {
    const { default: MonthGrid } = await import('./MonthGrid')
    render(
      <MonthGrid year={2027} month={1} assignments={assignments} doctors={[martin, bernard, leroy]} selected={{ date: '2027-01-04', post: 'J3' }} />,
    )
    expect(post('lundi 4 janvier', 'X-shift : vide')).toHaveAttribute('data-selected', 'true')
    expect(post('lundi 4 janvier', 'Shift 1 jour : Martin')).not.toHaveAttribute('data-selected')
  })

  describe('export PDF', () => {
    const exportButton = () => screen.findByRole('button', { name: 'Exporter en PDF' })

    it('un utilisateur : PDF d’une page, sans tarifs, partagé sous le nom Planning-AAAA-MM.pdf', async () => {
      renderPage()
      await userEvent.click(await exportButton())
      await vi.waitFor(() => expect(shareLib.sharePdf).toHaveBeenCalled())
      expect(ratesApi.listRates).not.toHaveBeenCalled()
      const input = pdfLib.buildPlanningPdf.mock.calls[0][0]
      expect(input).toMatchObject({ year: 2027, month: 1, rates: null, lang: 'fr' })
      expect(input.assignments).toEqual(assignments)
      expect(shareLib.sharePdf).toHaveBeenCalledWith(expect.any(Blob), 'Planning-2027-01.pdf', 'Planning janvier 2027 — Publié, non clôturé')
    })

    it('un admin : les tarifs sont chargés pour la page 2', async () => {
      auth.value = { doctor: martin, isAdmin: true }
      renderPage()
      await userEvent.click(await exportButton())
      await vi.waitFor(() => expect(shareLib.sharePdf).toHaveBeenCalled())
      expect(ratesApi.listRates).toHaveBeenCalledOnce()
      expect(pdfLib.buildPlanningPdf.mock.calls[0][0].rates).toEqual([
        { id: 'r1', doctorId: 'd0', rate: 90, validFrom: '2027-01-01' },
      ])
    })

    it('pendant la préparation : bouton occupé et désactivé', async () => {
      let finish: (b: Blob) => void = () => undefined
      pdfLib.buildPlanningPdf.mockReturnValue(new Promise<Blob>((resolve) => (finish = resolve)))
      renderPage()
      await userEvent.click(await exportButton())
      const busy = await screen.findByRole('button', { name: 'Préparation du PDF…' })
      expect(busy).toBeDisabled()
      expect(busy).toHaveAttribute('aria-busy', 'true')
      finish(new Blob(['%PDF']))
      expect(await exportButton()).toBeEnabled()
    })

    it('un échec affiche un message et rend la main', async () => {
      pdfLib.buildPlanningPdf.mockRejectedValue(new Error('boom'))
      renderPage()
      await userEvent.click(await exportButton())
      expect(await screen.findByRole('alert')).toHaveTextContent('Le PDF n’a pas pu être créé. Réessayez.')
      expect(shareLib.sharePdf).not.toHaveBeenCalled()
      expect(await exportButton()).toBeEnabled()
    })

    it('tarifs illisibles pour un admin : erreur, pas de PDF sans la page 2', async () => {
      auth.value = { doctor: martin, isAdmin: true }
      ratesApi.listRates.mockRejectedValue(new Error('rls'))
      renderPage()
      await userEvent.click(await exportButton())
      expect(await screen.findByRole('alert')).toBeInTheDocument()
      expect(pdfLib.buildPlanningPdf).not.toHaveBeenCalled()
    })

    it('mois en préparation (admin) : pas de bouton d’export', async () => {
      auth.value = { doctor: martin, isAdmin: true }
      monthsApi.getMonth.mockResolvedValue({ status: 'preparation', correctedAfterClose: false, closedAt: null })
      renderPage()
      await screen.findByText('En préparation')
      expect(screen.queryByRole('button', { name: 'Exporter en PDF' })).not.toBeInTheDocument()
    })
  })
})
