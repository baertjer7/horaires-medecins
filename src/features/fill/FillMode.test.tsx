import { useState } from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Assignment, Doctor, LeaveRequest } from '../../domain/types'
import { DEFAULT_SETTINGS } from '../../domain/types'
import { I18nProvider } from '../../i18n'
import PlanningPage from '../planning/PlanningPage'
import FillMode from './FillMode'

const planningApi = vi.hoisted(() => ({ getAssignments: vi.fn(), setAssignment: vi.fn(), getAssignmentsOnDates: vi.fn(async (): Promise<unknown[]> => []) }))
const monthsApi = vi.hoisted(() => ({ getMonth: vi.fn(), setMonthStatus: vi.fn() }))
const settingsApi = vi.hoisted(() => ({ getSettings: vi.fn(), saveSettings: vi.fn() }))
const doctorsApi = vi.hoisted(() => ({ listDoctors: vi.fn() }))
const exchangesApi = vi.hoisted(() => ({ monthHasConcludedExchanges: vi.fn() }))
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
vi.mock('../../lib/api/exchanges', () => exchangesApi)
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => auth.value }))

function doctor(id: string, shortName: string, color: string, isExternal = false, isOccasional = false): Doctor {
  return {
    id, displayName: shortName, shortName, color, role: 'utilisateur',
    isExternal, isOccasional, fixedDays: false, startDate: '2020-01-01', endDate: null,
  }
}

const martin = doctor('d0', 'Martin', '4')
const bernard = doctor('d1', 'Bernard', '2')
const leroy = doctor('d2', 'Leroy', '6')
const dupont = doctor('x1', 'Dupont', '9', true)
const doctors = [martin, bernard, leroy, dupont]

let n = 0
const a = (date: string, post: Assignment['post'], doctorId: string): Assignment => ({
  id: `a${++n}`, date, post, doctorId,
})

/*
 * Week-end 2027 (en heures) :
 *   Martin  : sam 2 (J1) + lun 4 (J1)          → 50 %
 *   Bernard : dim 3 (J1) + mar 5, mer 6, jeu 7 → 25 %
 *   Leroy   : sam 2 (N1)                       → 100 %
 * Groupe : (50 + 25 + 100) / 3 ≈ 58 %.
 */
const base: Assignment[] = [
  a('2027-01-02', 'J1', 'd0'),
  a('2027-01-04', 'J1', 'd0'),
  a('2027-01-03', 'J1', 'd1'),
  a('2027-01-05', 'J1', 'd1'),
  a('2027-01-06', 'J1', 'd1'),
  a('2027-01-07', 'J1', 'd1'),
  a('2027-01-02', 'N1', 'd2'),
]

let store: Assignment[] = base

function serveFrom(list: () => Assignment[]) {
  planningApi.getAssignments.mockImplementation(async (from: string, to: string) =>
    list().filter((x) => x.date >= from && x.date <= to),
  )
}

function renderPage() {
  return render(
    <MemoryRouter>
      <PlanningPage />
    </MemoryRouter>,
  )
}

const row = (label: string) => screen.getByRole('row', { name: label })
const post = (rowLabel: string, name: string) => within(row(rowLabel)).getByRole('button', { name })

async function enterEditMode() {
  await screen.findByRole('heading', { name: 'Janvier 2027' })
  await userEvent.click(await screen.findByRole('button', { name: 'Modifier' }))
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2027, 0, 15, 10, 0))
  auth.value = { doctor: martin, isAdmin: true }
  store = base
  serveFrom(() => store)
  doctorsApi.listDoctors.mockResolvedValue(doctors)
  monthsApi.getMonth.mockResolvedValue({ status: 'publie', correctedAfterClose: false, closedAt: null })
  monthsApi.setMonthStatus.mockResolvedValue(undefined)
  planningApi.setAssignment.mockResolvedValue(undefined)
  settingsApi.getSettings.mockResolvedValue(DEFAULT_SETTINGS)
  exchangesApi.monthHasConcludedExchanges.mockResolvedValue(false)
})

afterEach(() => {
  vi.useRealTimers()
  localStorage.clear()
})

describe('mode « Modifier » du Planning', () => {
  it('un utilisateur ne voit pas le bouton « Modifier »', async () => {
    auth.value = { doctor: martin, isAdmin: false }
    renderPage()
    await screen.findByRole('table')
    expect(screen.queryByRole('button', { name: 'Modifier' })).not.toBeInTheDocument()
  })

  it('hors mode « Modifier », toucher une case colore le médecin sans ouvrir de panneau', async () => {
    renderPage()
    await screen.findByRole('table')
    await userEvent.click(post('dimanche 3 janvier', 'Shift 1 jour : Bernard'))
    expect(post('dimanche 3 janvier', 'Shift 1 jour : Bernard')).toHaveAttribute('data-highlighted', 'true')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByText('Fériés à venir')).not.toBeInTheDocument()
  })

  it('charge l’année affichée et la précédente en entrant en mode « Modifier »', async () => {
    renderPage()
    await enterEditMode()
    expect(planningApi.getAssignments).toHaveBeenCalledWith('2027-01-01', '2027-12-31')
    expect(planningApi.getAssignments).toHaveBeenCalledWith('2026-01-01', '2026-12-31')
    expect(screen.getByRole('button', { name: 'Terminé' })).toBeInTheDocument()
    expect(screen.getByText('Fériés à venir')).toBeInTheDocument()
  })

  it('« Fériés à venir » : médaille de chaque férié, rotation pour l’Or (jamais fait d’abord)', async () => {
    // Le 1er janvier : Bernard l'a fait en 2025, Martin en 2023, Leroy jamais → Leroy est suggéré.
    planningApi.getAssignmentsOnDates.mockResolvedValue([
      a('2025-01-01', 'J1', 'd1'), a('2023-01-01', 'J1', 'd0'),
    ])
    renderPage()
    await enterEditMode()
    expect(planningApi.getAssignmentsOnDates).toHaveBeenCalledWith(expect.arrayContaining(['2025-01-01', '2026-12-25']))
    const upcoming = (await screen.findByText('Fériés à venir')).closest('details')!
    const newYear = within(upcoming).getByText(/Jour de l.An/).closest('li')!
    expect(within(newYear).getByText('Or')).toBeInTheDocument()
    expect(newYear).toHaveTextContent('Suggestion : Leroy (jamais ce férié)')
    const easter = within(upcoming).getByText('Lundi de Pâques').closest('li')!
    expect(within(easter).getByText('Argent')).toBeInTheDocument()
    expect(easter).not.toHaveTextContent('jamais ce férié')
  })

  it('« Fériés à venir » : « idéalement en 24 h » pour le Nouvel An, pas pour Pâques', async () => {
    renderPage()
    await enterEditMode()
    const upcoming = (await screen.findByText('Fériés à venir')).closest('details')!
    expect(within(upcoming).getByText(/Jour de l.An/).closest('li')).toHaveTextContent('idéalement en 24 h')
    expect(within(upcoming).getByText('Lundi de Pâques').closest('li')).not.toHaveTextContent('idéalement en 24 h')
  })

  it('toucher un samedi vide → bulle : médecins par ordre alphabétique, extérieurs à part', async () => {
    renderPage()
    await enterEditMode()
    await userEvent.click(post('samedi 9 janvier', 'Shift 2 jour : vide'))
    const panel = await screen.findByRole('dialog', { name: /samedi 9 janvier/ })
    expect(panel.querySelector('select')).toBeNull()
    const labels = (group: string) =>
      within(within(panel).getByRole('group', { name: group }))
        .getAllByRole('button')
        .map((o) => o.textContent)
    await waitFor(() => expect(labels('Médecins')).toEqual(['Bernard', 'Leroy', 'Martin']))
    expect(within(panel).queryByRole('group', { name: 'Suggestions' })).not.toBeInTheDocument()
    expect(labels('Hors statistiques')).toEqual(['Dupont'])
    expect(within(panel).getByRole('button', { name: 'Laisser vide' })).toBeInTheDocument()
    // La case touchée est marquée tant que la bulle est ouverte.
    expect(post('samedi 9 janvier', 'Shift 2 jour : vide')).toHaveAttribute('data-selected', 'true')
  })

  it('en néerlandais : Bewerken, D1/X, menu des artsen', async () => {
    localStorage.setItem('langue', 'nl')
    render(
      <I18nProvider>
        <MemoryRouter>
          <PlanningPage />
        </MemoryRouter>
      </I18nProvider>,
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Bewerken' }))
    expect(screen.getByRole('button', { name: 'Klaar' })).toBeInTheDocument()
    expect(screen.getByText('Komende feestdagen')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Maand afsluiten' })).toBeInTheDocument()
    await userEvent.click(post('zaterdag 9 januari', 'Dagshift 2: leeg'))
    const panel = await screen.findByRole('dialog', { name: 'zaterdag 9 januari — Dagshift 2' })
    const labels = (group: string) =>
      within(within(panel).getByRole('group', { name: group }))
        .getAllByRole('button')
        .map((o) => o.textContent)
    await waitFor(() => expect(labels('Artsen')).toEqual(['Bernard', 'Leroy', 'Martin']))
    expect(labels('Buiten de statistieken')).toEqual(['Dupont'])
    expect(within(panel).getByRole('button', { name: 'Leeg laten' })).toBeInTheDocument()
  })

  it('choisir un candidat attribue le poste, recalcule et signale « déjà ce jour » + alerte', async () => {
    renderPage()
    await enterEditMode()
    await userEvent.click(post('samedi 9 janvier', 'Shift 2 jour : vide'))
    let panel = await screen.findByRole('dialog')
    await userEvent.click(await within(panel).findByRole('button', { name: /^Bernard/ }))
    expect(planningApi.setAssignment).toHaveBeenCalledWith('2027-01-09', 'J2', 'd1')
    expect(post('samedi 9 janvier', 'Shift 2 jour : Bernard')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    // Recalcul en mémoire : Bernard est maintenant à 40 % et déjà de garde ce jour.
    await userEvent.click(post('samedi 9 janvier', 'Shift 1 jour : vide'))
    panel = await screen.findByRole('dialog')
    const option = await within(panel).findByRole('button', { name: /^Bernard/ })
    expect(option.textContent).toMatch(/^Bernard · déjà ce jour/)
    await userEvent.click(option)
    expect(within(post('samedi 9 janvier', 'Shift 1 jour : Bernard')).getByLabelText('Alerte à contrôler')).toBeInTheDocument()
    expect(planningApi.getAssignments).toHaveBeenCalledTimes(3) // mois + année + an dernier, aucun rechargement
  })

  it('le tableau « Vers où on va » est sous la grille et se met à jour à chaque attribution', async () => {
    renderPage()
    expect(screen.queryByRole('heading', { name: /^Vers où on va/ })).not.toBeInTheDocument()
    await enterEditMode()
    await screen.findByRole('heading', { name: /^Vers où on va/ })
    const bernard = () => screen.getByRole('heading', { name: 'Bernard' }).closest('li')!
    expect(within(bernard()).getByText('Week-ends').closest('li')).toHaveTextContent('12 h · cible 21 h')

    await userEvent.click(post('samedi 9 janvier', 'Shift 2 jour : vide'))
    const panel = await screen.findByRole('dialog')
    await userEvent.click(await within(panel).findByRole('button', { name: /^Bernard/ }))
    expect(within(bernard()).getByText('Week-ends').closest('li')).toHaveTextContent('24 h · cible 30 h')
  })

  it('un médecin occasionnel est dans « Hors statistiques » et attribuable', async () => {
    doctorsApi.listDoctors.mockResolvedValue([...doctors, doctor('o1', 'Aubry', '10', false, true)])
    renderPage()
    await enterEditMode()
    await userEvent.click(post('samedi 9 janvier', 'Shift 2 jour : vide'))
    const panel = await screen.findByRole('dialog')
    const group = within(await within(panel).findByRole('group', { name: 'Hors statistiques' }))
    expect(group.getAllByRole('button').map((b) => b.textContent)).toEqual(['Aubry', 'Dupont'])
    await userEvent.click(group.getByRole('button', { name: 'Aubry' }))
    expect(planningApi.setAssignment).toHaveBeenCalledWith('2027-01-09', 'J2', 'o1')
  })

  it('un médecin extérieur peut être attribué depuis le menu', async () => {
    renderPage()
    await enterEditMode()
    await userEvent.click(post('samedi 9 janvier', 'Shift 2 jour : vide'))
    const panel = await screen.findByRole('dialog')
    await userEvent.click(await within(panel).findByRole('button', { name: 'Dupont' }))
    expect(planningApi.setAssignment).toHaveBeenCalledWith('2027-01-09', 'J2', 'x1')
  })

  it('le titulaire actuel est marqué', async () => {
    renderPage()
    await enterEditMode()
    await userEvent.click(post('lundi 4 janvier', 'Shift 1 jour : Martin'))
    const panel = await screen.findByRole('dialog')
    await waitFor(() => expect(within(panel).getByRole('button', { name: /^Martin/ })).toHaveAttribute('aria-current', 'true'))
  })

  it('« Laisser vide » vide le poste', async () => {
    renderPage()
    await enterEditMode()
    await userEvent.click(post('lundi 4 janvier', 'Shift 1 jour : Martin'))
    const panel = await screen.findByRole('dialog')
    await userEvent.click(await within(panel).findByRole('button', { name: 'Laisser vide' }))
    expect(planningApi.setAssignment).toHaveBeenCalledWith('2027-01-04', 'J1', null)
    expect(post('lundi 4 janvier', 'Shift 1 jour : vide')).toBeInTheDocument()
  })

  it('erreur à l’enregistrement → la case revient à son état et un message s’affiche', async () => {
    planningApi.setAssignment.mockRejectedValue(new Error('boom'))
    renderPage()
    await enterEditMode()
    await userEvent.click(post('samedi 9 janvier', 'Shift 2 jour : vide'))
    const panel = await screen.findByRole('dialog')
    await userEvent.click(await within(panel).findByRole('button', { name: /^Leroy/ }))
    expect(await screen.findByText('L’attribution n’a pas pu être enregistrée. Réessayez.')).toBeInTheDocument()
    expect(post('samedi 9 janvier', 'Shift 2 jour : vide')).toBeInTheDocument()
  })

  it('« Clôturer le mois » demande confirmation puis appelle setMonthStatus(…, \'cloture\')', async () => {
    renderPage()
    await enterEditMode()
    expect(screen.queryByRole('button', { name: 'Publier le mois' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Clôturer le mois' }))
    const dialog = screen.getByRole('alertdialog')
    expect(dialog).toHaveTextContent(/Le mois sera figé/)
    expect(monthsApi.setMonthStatus).not.toHaveBeenCalled()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Clôturer' }))
    expect(monthsApi.setMonthStatus).toHaveBeenCalledWith(2027, 1, 'cloture')
    expect(await screen.findByText('Clôturé')).toBeInTheDocument()
  })

  it('« Annuler » la clôture ne change rien', async () => {
    renderPage()
    await enterEditMode()
    await userEvent.click(screen.getByRole('button', { name: 'Clôturer le mois' }))
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Annuler' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(monthsApi.setMonthStatus).not.toHaveBeenCalled()
  })

  it('« Publier le mois » et « Repasser en préparation »', async () => {
    monthsApi.getMonth.mockResolvedValue({ status: 'preparation', correctedAfterClose: false, closedAt: null })
    renderPage()
    await enterEditMode()
    expect(screen.queryByRole('button', { name: 'Clôturer le mois' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Publier le mois' }))
    expect(monthsApi.setMonthStatus).toHaveBeenCalledWith(2027, 1, 'publie')
    expect(await screen.findByText('Publié')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Repasser en préparation' }))
    expect(monthsApi.setMonthStatus).toHaveBeenLastCalledWith(2027, 1, 'preparation')
    expect(await screen.findByText('En préparation')).toBeInTheDocument()
  })

  it('« Repasser en préparation » désactivé, avec explication, si un échange a été conclu sur le mois', async () => {
    exchangesApi.monthHasConcludedExchanges.mockResolvedValue(true)
    renderPage()
    await enterEditMode()
    expect(exchangesApi.monthHasConcludedExchanges).toHaveBeenCalledWith(2027, 1)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Repasser en préparation' })).toBeDisabled())
    expect(
      screen.getByText('Des échanges ont été conclus sur ce mois : annulez-les d’abord (Échanges › Historique).'),
    ).toBeInTheDocument()
  })

  it('« Terminé » quitte le mode « Modifier »', async () => {
    renderPage()
    await enterEditMode()
    await userEvent.click(screen.getByRole('button', { name: 'Terminé' }))
    expect(screen.getByRole('button', { name: 'Modifier' })).toBeInTheDocument()
    expect(screen.queryByText('Fériés à venir')).not.toBeInTheDocument()
  })
})

describe('FillMode (congés et desiderata)', () => {
  function Harness({ leaves }: { leaves: LeaveRequest[] }) {
    const [list, setList] = useState<Assignment[]>(base)
    const [info, setInfo] = useState({ status: 'publie' as const, correctedAfterClose: false, closedAt: null })
    return (
      <FillMode
        year={2027}
        month={1}
        info={info}
        assignments={list}
        doctors={doctors}
        settings={DEFAULT_SETTINGS}
        highlighted={new Set()}
        leaves={leaves}
        desiderata={[]}
        onAssignmentsChange={setList}
        onStatusChange={(i) => setInfo(i as typeof info)}
      />
    )
  }

  it('choisir un médecin en congé est permis : attribution créée et alerte affichée', async () => {
    const leave: LeaveRequest = { id: 'l1', doctorId: 'd1', startDate: '2027-01-08', endDate: '2027-01-10', status: 'valide', lastMinute: false }
    render(<Harness leaves={[leave]} />)
    await userEvent.click(post('samedi 9 janvier', 'Shift 2 jour : vide'))
    const panel = await screen.findByRole('dialog')
    // Un médecin en congé reste proposé à sa place alphabétique, avec son marqueur.
    const options = await waitFor(() => {
      const list = within(within(panel).getByRole('group', { name: 'Médecins' })).getAllByRole('button')
      expect(list).toHaveLength(3)
      return list
    })
    expect(options[0].textContent).toMatch(/^Bernard · congé/)
    await userEvent.click(options[0])
    expect(planningApi.setAssignment).toHaveBeenCalledWith('2027-01-09', 'J2', 'd1')
    expect(within(post('samedi 9 janvier', 'Shift 2 jour : Bernard')).getByLabelText('Alerte à contrôler')).toBeInTheDocument()
  })
})

describe('FillMode (menu complet)', () => {
  const extra = [doctor('d3', 'Zoé', '1'), doctor('d4', 'Alice', '3')]
  // Un shift de jour chacun : leur % nuits est calculable (0 %).
  const withExtra = [...base, a('2027-01-13', 'J1', 'd3'), a('2027-01-14', 'J1', 'd4')]

  function Harness() {
    const [list, setList] = useState<Assignment[]>(withExtra)
    const [info, setInfo] = useState({ status: 'publie' as const, correctedAfterClose: false, closedAt: null })
    return (
      <FillMode
        year={2027}
        month={1}
        info={info}
        assignments={list}
        doctors={[...doctors, ...extra]}
        settings={DEFAULT_SETTINGS}
        highlighted={new Set()}
        onAssignmentsChange={setList}
        onStatusChange={(i) => setInfo(i as typeof info)}
      />
    )
  }

  it('tous les médecins par ordre alphabétique, sans raison ; un médecin s’attribue', async () => {
    render(<Harness />)
    await userEvent.click(post('mardi 12 janvier', 'Shift 1 nuit : vide'))
    const panel = await screen.findByRole('dialog')
    const group = (name: string) =>
      within(within(panel).getByRole('group', { name })).getAllByRole('button').map((o) => o.textContent)
    await waitFor(() => expect(group('Médecins')).toHaveLength(5))
    const names = group('Médecins').map((t) => t?.split(' ')[0])
    expect(names).toEqual([...names].sort((x, y) => x!.localeCompare(y!, 'fr')))
    expect(group('Médecins').some((t) => /(cible|historique)/.test(t ?? ''))).toBe(false)
    expect(group('Hors statistiques')).toEqual(['Dupont'])
    await userEvent.click(within(within(panel).getByRole('group', { name: 'Médecins' })).getAllByRole('button')[0])
    expect(planningApi.setAssignment).toHaveBeenCalledWith('2027-01-12', 'N1', 'd4')
  })

  it('24 h : en N1, le médecin du J1 du même jour est en tête ; en N2, celui du J2', async () => {
    function Day() {
      const [list, setList] = useState<Assignment[]>([...withExtra, a('2027-01-20', 'J1', 'd3'), a('2027-01-20', 'J2', 'd4')])
      const [info, setInfo] = useState({ status: 'publie' as const, correctedAfterClose: false, closedAt: null })
      return (
        <FillMode year={2027} month={1} info={info} assignments={list} doctors={[...doctors, ...extra]} settings={DEFAULT_SETTINGS}
          highlighted={new Set()} onAssignmentsChange={setList} onStatusChange={(i) => setInfo(i as typeof info)} />
      )
    }
    render(<Day />)
    const head = async (label: string, expected: string) => {
      await userEvent.click(post('mercredi 20 janvier', label))
      const panel = await screen.findByRole('dialog')
      await waitFor(() => expect(within(panel).getAllByRole('button')[1].textContent).toBe(expected))
      expect(within(panel).getByRole('group', { name: /^Même médecin que le/ })).toBeInTheDocument()
      await userEvent.keyboard('{Escape}')
    }
    await head('Shift 1 nuit : vide', 'Zoé')
    await head('Shift 2 nuit : vide', 'Alice')
  })
})

describe('« Souhaite éviter » (desiderata visibles des admins)', () => {
  const wish = (doctorId: string, date: string, part: 'jour' | 'nuit', lastMinute = false) => ({
    doctorId, date, part, campaignId: lastMinute ? null : 'c1', lastMinute,
  })
  beforeEach(() => {
    leaveApi.getAllDesiderata.mockResolvedValue([
      wish('d1', '2027-01-12', 'nuit'),
      wish('d0', '2027-01-12', 'jour'),
      wish('d0', '2027-01-12', 'nuit', true), // dernière minute : jour + nuit → sans précision
      wish('d2', '2027-01-13', 'jour', true),
    ] as never)
    leaveApi.getMyDesiderata.mockResolvedValue([wish('d0', '2027-01-12', 'jour')] as never)
  })

  it('mode « Modifier » : sous chaque jour, noms triés, (jour) / (nuit) ou rien si les deux ; campagne et dernière minute', async () => {
    renderPage()
    await enterEditMode()
    expect(within(row('mardi 12 janvier')).getByText('Souhaite éviter : Bernard (nuit), Martin')).toBeInTheDocument()
    expect(within(row('mercredi 13 janvier')).getByText('Souhaite éviter : Leroy (jour)')).toBeInTheDocument()
    expect(within(row('jeudi 14 janvier')).queryByText(/Souhaite éviter/)).toBeNull()
  })

  it('hors mode « Modifier » (admin) : rien ; utilisateur : jamais', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Janvier 2027' })
    await screen.findByRole('button', { name: 'Modifier' })
    expect(screen.queryByText(/Souhaite éviter/)).toBeNull()
  })

  it('un utilisateur ne voit jamais cette ligne', async () => {
    auth.value = { doctor: martin, isAdmin: false }
    renderPage()
    await screen.findByRole('table')
    expect(screen.queryByText(/Souhaite éviter/)).toBeNull()
  })

  it('en néerlandais', async () => {
    localStorage.setItem('langue', 'nl')
    render(<I18nProvider><MemoryRouter><PlanningPage /></MemoryRouter></I18nProvider>)
    await userEvent.click(await screen.findByRole('button', { name: 'Bewerken' }))
    expect(await screen.findByText('Wil vermijden: Bernard (nacht), Martin')).toBeInTheDocument()
  })

  it('le texte passe à la ligne : jamais tronqué ni plus large que l’écran', async () => {
    renderPage()
    await enterEditMode()
    const line = within(row('mardi 12 janvier')).getByText(/Souhaite éviter/)
    expect(line.className).not.toContain('truncate')
    expect(line.className).toContain('break-words')
  })
})

describe('FillMode (long week-end)', () => {
  // Noël 2026 (vendredi) : vendredi 25, samedi 26, dimanche 27, tout à Dupont sauf une case de Martin.
  const noel: Assignment[] = []
  for (const d of ['2026-12-25', '2026-12-26', '2026-12-27']) {
    for (const p of ['J1', 'J2', 'J3', 'N1', 'N2'] as Assignment['post'][]) noel.push(a(d, p, d === '2026-12-26' && p === 'J1' ? 'd0' : 'x1'))
  }

  function Harness({ list0 = base }: { list0?: Assignment[] }) {
    const [list, setList] = useState<Assignment[]>(list0)
    const [info, setInfo] = useState({ status: 'publie' as const, correctedAfterClose: false, closedAt: null })
    return (
      <FillMode year={2027} month={1} info={info} assignments={list} doctors={doctors} settings={DEFAULT_SETTINGS}
        highlighted={new Set()} onAssignmentsChange={setList} onStatusChange={(i) => setInfo(i as typeof info)} />
    )
  }

  it('sur une case du long week-end du Nouvel An : « Hors statistiques », puis ceux déjà présents dans le bloc, puis les autres avec « N libres »', async () => {
    store = [...base, ...noel]
    // Leroy (nuit du samedi 2) et Martin (samedi 2), Bernard (dimanche 3) sont tous dans le bloc du 1er au 3 janvier :
    // on retire la nuit de Leroy pour qu'il reste « libre ».
    const list0 = base.filter((x) => !(x.date === '2027-01-02' && x.post === 'N1'))
    render(<Harness list0={list0} />)
    // Les données de l'année précédente (Noël) arrivent après le premier rendu.
    await screen.findByText('Fériés à venir')
    await userEvent.click(post('dimanche 3 janvier', 'Shift 2 jour : vide'))
    const panel = await screen.findByRole('dialog')
    await waitFor(() =>
      expect(within(within(panel).getByRole('group', { name: 'Médecins' })).getAllByRole('button').map((o) => o.textContent)).toEqual([
        'Leroy · 🏖 1 libre',
      ]),
    )
    expect(within(panel).getAllByRole('group').map((g) => g.getAttribute('aria-label'))).toEqual([
      'Hors statistiques', 'Déjà ce long week-end', 'Médecins',
    ])
    expect(
      within(within(panel).getByRole('group', { name: 'Déjà ce long week-end' })).getAllByRole('button').map((o) => o.textContent),
    ).toEqual(['Bernard · déjà ce jour · 🏖 déjà ce long week-end', 'Martin · 🏖 déjà ce long week-end'])
  })

  it('un seul shift dans le bloc suffit, et il compte pour le bloc même s’il est d’un autre jour que la case touchée', async () => {
    store = [...base, ...noel]
    render(<Harness />) // base : Martin (sam. 2), Leroy (sam. 2, nuit), Bernard (dim. 3)
    await screen.findByText('Fériés à venir')
    await userEvent.click(post('vendredi 1 janvier', 'Shift 1 jour : vide'))
    const panel = await screen.findByRole('dialog')
    await waitFor(() => expect(within(panel).getByRole('group', { name: 'Déjà ce long week-end' })).toBeInTheDocument())
    expect(
      within(within(panel).getByRole('group', { name: 'Déjà ce long week-end' })).getAllByRole('button').map((o) => o.textContent),
    ).toEqual(['Bernard · 🏖 déjà ce long week-end', 'Leroy · 🏖 déjà ce long week-end', 'Martin · 🏖 déjà ce long week-end'])
    expect(within(panel).queryByRole('group', { name: 'Médecins' })).toBeNull()
  })

  it('une case hors long week-end garde l’ordre habituel et n’a pas d’étiquette', async () => {
    store = [...base, ...noel]
    render(<Harness />)
    await userEvent.click(post('samedi 9 janvier', 'Shift 2 jour : vide'))
    const panel = await screen.findByRole('dialog')
    await waitFor(() => expect(within(panel).getByRole('group', { name: 'Médecins' })).toBeInTheDocument())
    expect(within(panel).getAllByRole('group').map((g) => g.getAttribute('aria-label'))).toEqual(['Médecins', 'Hors statistiques'])
    expect(within(panel).queryByText(/libre/)).toBeNull()
  })
})

describe('FillMode (période et projection)', () => {
  const late = { ...doctor('d5', 'Arrivé', '5'), startDate: '2027-06-01' }
  const gone = { ...doctor('d6', 'Parti', '7'), endDate: '2026-12-31' }
  const guest = { ...doctor('x2', 'Invité', '8', true), endDate: '2026-12-31' }

  function Harness({ list0 }: { list0: Assignment[] }) {
    const [list, setList] = useState<Assignment[]>(list0)
    const [info, setInfo] = useState({ status: 'publie' as const, correctedAfterClose: false, closedAt: null })
    return (
      <FillMode
        year={2027}
        month={1}
        info={info}
        assignments={list}
        doctors={[...doctors, late, gone, guest]}
        settings={DEFAULT_SETTINGS}
        highlighted={new Set()}
        onAssignmentsChange={setList}
        onStatusChange={(i) => setInfo(i as typeof info)}
      />
    )
  }

  it('médecins hors période listés avec suffixe, attribuables ; titulaire hors période présélectionné', async () => {
    render(<Harness list0={[...base, a('2027-01-12', 'J1', 'd5')]} />)
    await userEvent.click(post('samedi 9 janvier', 'Shift 2 jour : vide'))
    let panel = await screen.findByRole('dialog')
    await waitFor(() => expect(within(panel).getByRole('button', { name: 'Arrivé · pas encore arrivé' })).toBeInTheDocument())
    await userEvent.click(within(panel).getByRole('button', { name: 'Parti · parti' }))
    expect(planningApi.setAssignment).toHaveBeenCalledWith('2027-01-09', 'J2', 'd6')

    // Titulaire hors période (interne) : présélectionné ; externe hors période : « (hors période) ».
    await userEvent.click(post('mardi 12 janvier', 'Shift 1 jour : Arrivé'))
    panel = await screen.findByRole('dialog')
    await waitFor(() => expect(within(panel).getByRole('button', { name: /^Arrivé/ })).toHaveAttribute('aria-current', 'true'))
  })

  it('externe titulaire hors période : proposé et présélectionné', async () => {
    render(<Harness list0={[...base, a('2027-01-12', 'J1', 'x2')]} />)
    await userEvent.click(post('mardi 12 janvier', 'Shift 1 jour : Invité'))
    const panel = await screen.findByRole('dialog')
    const guestButton = await within(panel).findByRole('button', { name: 'Invité (hors période)' })
    expect(guestButton).toHaveAttribute('aria-current', 'true')
  })

  it('toucher la même case, ou à côté, ou Échap ferme la bulle ; une autre case la déplace', async () => {
    render(<Harness list0={base} />)
    await userEvent.click(post('lundi 4 janvier', 'Shift 1 jour : Martin'))
    expect(await screen.findByRole('dialog', { name: /lundi 4 janvier/ })).toBeInTheDocument()
    await userEvent.click(post('lundi 4 janvier', 'Shift 1 jour : Martin'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await userEvent.click(post('lundi 4 janvier', 'Shift 1 jour : Martin'))
    await userEvent.click(post('samedi 9 janvier', 'Shift 2 jour : vide'))
    expect(await screen.findByRole('dialog', { name: /samedi 9 janvier/ })).toBeInTheDocument()
    expect(screen.getAllByRole('dialog')).toHaveLength(1)

    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await userEvent.click(post('samedi 9 janvier', 'Shift 2 jour : vide'))
    await userEvent.click(document.body)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('Planning : corrections de la vue', () => {
  it('une nuit le 31 suivie d’un jour le 1er déclenche l’alerte (marge d’un jour)', async () => {
    store = [...base, a('2026-12-31', 'N1', 'd2'), a('2027-01-01', 'J1', 'd2')]
    auth.value = { doctor: martin, isAdmin: false }
    renderPage()
    await screen.findByRole('table')
    expect(planningApi.getAssignments).toHaveBeenCalledWith('2026-12-31', '2027-02-01')
    expect(within(post('vendredi 1 janvier', 'Shift 1 jour : Leroy')).getByLabelText('Alerte à contrôler')).toBeInTheDocument()
  })

  it('glisser sur la barre des médecins colorés ne change pas de mois ; glisser sur la grille, oui', async () => {
    renderPage()
    await screen.findByRole('table')
    const bar = screen.getByRole('region', { name: 'Médecins colorés' })
    fireEvent.touchStart(bar, { touches: [{ clientX: 300, clientY: 10 }] })
    fireEvent.touchEnd(bar, { changedTouches: [{ clientX: 100, clientY: 10 }] })
    expect(screen.getByRole('heading', { name: 'Janvier 2027' })).toBeInTheDocument()

    const grid = screen.getByRole('table')
    fireEvent.touchStart(grid, { touches: [{ clientX: 300, clientY: 10 }] })
    fireEvent.touchEnd(grid, { changedTouches: [{ clientX: 100, clientY: 10 }] })
    expect(await screen.findByRole('heading', { name: 'Février 2027' })).toBeInTheDocument()
  })

  it('le médecin connecté chargé après l’ouverture est coloré par défaut', async () => {
    auth.value = { doctor: null, isAdmin: false }
    const view = renderPage()
    await screen.findByRole('table')
    expect(post('lundi 4 janvier', 'Shift 1 jour : Martin')).toHaveAttribute('data-highlighted', 'false')
    auth.value = { doctor: martin, isAdmin: false }
    view.rerender(
      <MemoryRouter>
        <PlanningPage />
      </MemoryRouter>,
    )
    expect(post('lundi 4 janvier', 'Shift 1 jour : Martin')).toHaveAttribute('data-highlighted', 'true')
  })
})

describe('interrupteur « Excès »', () => {
  const POSTS: Assignment['post'][] = ['J1', 'J2', 'J3', 'N1', 'N2']
  /** Mois complet : Martin tient tous les shifts de week-end, Bernard et Leroy se partagent le reste. */
  const completeMonth = (y = 2027, m = 1): Assignment[] => {
    const days = new Date(y, m, 0).getDate()
    const mm = String(m).padStart(2, '0')
    return Array.from({ length: days }, (_, i) => `${y}-${mm}-${String(i + 1).padStart(2, '0')}`).flatMap((date) =>
      POSTS.map((p, k) => {
        const wd = new Date(`${date}T12:00:00`).getDay()
        const weekend = wd === 6 || wd === 0 || (wd === 5 && p.startsWith('N'))
        return a(date, p, weekend ? 'd0' : k % 2 === 0 ? 'd1' : 'd2')
      }),
    )
  }
  /** Les cases colorées portent un suffixe dans leur nom accessible. */
  const postStartingWith = (rowLabel: string, prefix: string) =>
    within(row(rowLabel)).getByRole('button', { name: (n) => n.startsWith(prefix) })

  it('mois incomplet : grisé avec le texte d’attente', async () => {
    renderPage()
    await enterEditMode()
    expect(screen.getByText('Disponible quand le mois est complet')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Nuits' })).toBeDisabled()
  })

  it('mois complet : « Week-ends » colore les cases du médecin en excès et estompe les autres', async () => {
    store = completeMonth()
    renderPage()
    await enterEditMode()
    await userEvent.click(await screen.findByRole('radio', { name: 'Week-ends' }))
    const sat = post('samedi 9 janvier', 'Shift 1 jour : Martin · trop, niveau 3')
    expect(sat).toHaveAttribute('data-excess', 'over')
    expect(sat).toHaveAttribute('data-level', '3')
    expect(screen.getByText('Mauve foncé = beaucoup de week-ends en trop · Bleu foncé = il en manque beaucoup')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('radio', { name: 'Nuits' }))
    expect(postStartingWith('samedi 9 janvier', 'Shift 1 nuit : Martin')).toHaveAttribute('data-excess', 'over')
    expect(post('samedi 9 janvier', 'Shift 1 jour : Martin')).toHaveAttribute('data-dimmed', 'true')
  })

  it('« pas assez » : les shifts de semaine d’un médecin à qui il manque des week-ends sont bleus, avec le niveau dans le nom', async () => {
    store = completeMonth()
    renderPage()
    await enterEditMode()
    await userEvent.click(await screen.findByRole('radio', { name: 'Week-ends' }))
    const monday = postStartingWith('lundi 11 janvier', 'Shift 1 jour : Bernard')
    expect(monday).toHaveAttribute('data-excess', 'under')
    expect(monday.getAttribute('aria-label')).toMatch(/ · pas assez, niveau [123]$/)
    expect(monday).not.toHaveAttribute('data-dimmed')
  })

  it('le nom accessible d’une case colorée porte le niveau en néerlandais', async () => {
    localStorage.setItem('langue', 'nl')
    store = completeMonth()
    render(
      <I18nProvider>
        <MemoryRouter>
          <PlanningPage />
        </MemoryRouter>
      </I18nProvider>,
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Bewerken' }))
    await userEvent.click(await screen.findByRole('radio', { name: 'Weekends' }))
    expect(screen.getAllByRole('button', { name: /· te veel, niveau 3$/ }).length).toBeGreaterThan(0)
    localStorage.clear()
  })

  it('la mise en avant d’un médecin est suspendue pendant l’excès', async () => {
    store = completeMonth()
    renderPage()
    await enterEditMode()
    expect(post('samedi 9 janvier', 'Shift 1 jour : Martin')).toHaveAttribute('data-highlighted', 'true')
    await userEvent.click(await screen.findByRole('radio', { name: 'Week-ends' }))
    expect(postStartingWith('samedi 9 janvier', 'Shift 1 jour : Martin')).toHaveAttribute('data-highlighted', 'false')
    await userEvent.click(screen.getByRole('radio', { name: 'Aucun' }))
    expect(post('samedi 9 janvier', 'Shift 1 jour : Martin')).toHaveAttribute('data-highlighted', 'true')
  })

  it('une réattribution dans un mois complet recalcule les couleurs', async () => {
    store = completeMonth()
    renderPage()
    await enterEditMode()
    await userEvent.click(await screen.findByRole('radio', { name: 'Week-ends' }))
    const before = document.querySelectorAll('[data-excess]').length
    expect(before).toBeGreaterThan(0)
    // Martin cède son samedi 9 (J1) à Bernard : la case n'est plus à lui, donc plus colorée.
    await userEvent.click(postStartingWith('samedi 9 janvier', 'Shift 1 jour : Martin'))
    const panel = await screen.findByRole('dialog')
    await userEvent.click(await within(panel).findByRole('button', { name: /^Bernard/ }))
    expect(planningApi.setAssignment).toHaveBeenCalledWith('2027-01-09', 'J1', 'd1')
    const moved = post('samedi 9 janvier', 'Shift 1 jour : Bernard')
    expect(moved).not.toHaveAttribute('data-excess')
    expect(moved).toHaveAttribute('data-dimmed', 'true')
    expect(document.querySelectorAll('[data-excess]').length).toBe(before - 1)
    // Les niveaux des autres cases de Martin sont recalculés avec la nouvelle période.
    expect(screen.getByRole('radio', { name: 'Week-ends' })).toHaveAttribute('aria-checked', 'true')
  })

  it('revient à « Aucun » quand le mois redevient incomplet', async () => {
    store = completeMonth()
    renderPage()
    await enterEditMode()
    await userEvent.click(await screen.findByRole('radio', { name: 'Week-ends' }))
    await userEvent.click(postStartingWith('lundi 11 janvier', 'Shift 1 jour : Bernard'))
    await userEvent.click(await within(await screen.findByRole('dialog')).findByRole('button', { name: 'Laisser vide' }))
    expect(screen.getByText('Disponible quand le mois est complet')).toBeInTheDocument()
    expect(document.querySelector('[data-excess]')).toBeNull()
  })

  it('un changement de mois remet « Aucun »', async () => {
    store = [...completeMonth(2027, 1), ...completeMonth(2027, 2)]
    renderPage()
    await enterEditMode()
    await userEvent.click(await screen.findByRole('radio', { name: 'Week-ends' }))
    await userEvent.click(screen.getByRole('button', { name: 'Mois suivant' }))
    await screen.findByRole('heading', { name: 'Février 2027' })
    expect(await screen.findByRole('radio', { name: 'Aucun' })).toHaveAttribute('aria-checked', 'true')
    expect(document.querySelector('[data-excess]')).toBeNull()
    expect(document.querySelector('[data-dimmed]')).toBeNull()
  })

  it('absent pour un mois antérieur à statsStart', async () => {
    store = completeMonth()
    settingsApi.getSettings.mockResolvedValue({ ...DEFAULT_SETTINGS, statsStart: '2027-02-01' })
    renderPage()
    await enterEditMode()
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument()
    expect(screen.queryByText('Disponible quand le mois est complet')).not.toBeInTheDocument()
  })
})
