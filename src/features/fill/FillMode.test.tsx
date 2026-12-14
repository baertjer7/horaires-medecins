import { useState } from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Assignment, Doctor, LeaveRequest } from '../../domain/types'
import { DEFAULT_SETTINGS } from '../../domain/types'
import PlanningPage from '../planning/PlanningPage'
import FillMode from './FillMode'

const planningApi = vi.hoisted(() => ({ getAssignments: vi.fn(), setAssignment: vi.fn() }))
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
vi.mock('../../lib/api/doctors', () => doctorsApi)
vi.mock('../../lib/api/exchanges', () => exchangesApi)
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => auth.value }))

function doctor(id: string, shortName: string, color: string, isExternal = false): Doctor {
  return {
    id, displayName: shortName, shortName, color, role: 'utilisateur',
    isExternal, fixedDays: false, startDate: '2020-01-01', endDate: null,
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

afterEach(() => vi.useRealTimers())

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
    await userEvent.click(post('dimanche 3 janvier', 'Poste 1 jour : Bernard'))
    expect(post('dimanche 3 janvier', 'Poste 1 jour : Bernard')).toHaveAttribute('data-highlighted', 'true')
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

  it('toucher un samedi vide → candidats classés par % week-end avec la projection', async () => {
    renderPage()
    await enterEditMode()
    await userEvent.click(post('samedi 9 janvier', 'Poste 2 jour : vide'))
    const panel = await screen.findByRole('dialog', { name: /samedi 9 janvier/ })
    const list = within(panel).getByRole('list', { name: 'Candidats' })
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(3))
    const items = within(list).getAllByRole('listitem').map((li) => li.textContent?.replace(/\u00a0/g, ' '))
    expect(items[0]).toContain('Bernard — week-end 25 % → 40 % (groupe 58 %)')
    expect(items[1]).toContain('Martin — week-end 50 % → 67 % (groupe 58 %)')
    expect(items[2]).toContain('Leroy — week-end 100 % → 100 % (groupe 58 %)')

    const externals = within(panel).getByRole('region', { name: 'Médecins extérieurs' })
    expect(within(externals).getByRole('button', { name: /Dupont/ })).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Laisser vide' })).toBeInTheDocument()
  })

  it('pénibilité : scores à deux décimales, virgule décimale', async () => {
    renderPage()
    await enterEditMode()
    // Mardi 12 janvier, jour : pas férié, pas week-end, pas nuit → pénibilité.
    await userEvent.click(post('mardi 12 janvier', 'Poste 1 jour : vide'))
    const panel = await screen.findByRole('dialog', { name: /mardi 12 janvier/ })
    // Bernard : (1,5×12 + 1,0×12 + 1,1×12 + 1,0×12) / 48 = 1,15 → + mardi 1,0 → 1,12
    expect(await within(panel).findByText(/Bernard — pénibilité 1,15 → 1,12/)).toBeInTheDocument()
  })

  it('choisir un candidat attribue le poste, recalcule et signale « Déjà de garde ce jour » + alerte', async () => {
    renderPage()
    await enterEditMode()
    await userEvent.click(post('samedi 9 janvier', 'Poste 2 jour : vide'))
    let panel = await screen.findByRole('dialog')
    await userEvent.click(await within(panel).findByRole('button', { name: /^Bernard/ }))
    expect(planningApi.setAssignment).toHaveBeenCalledWith('2027-01-09', 'J2', 'd1')
    expect(post('samedi 9 janvier', 'Poste 2 jour : Bernard')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    // Recalcul en mémoire : Bernard est maintenant à 40 % et déjà de garde ce jour.
    await userEvent.click(post('samedi 9 janvier', 'Poste 1 jour : vide'))
    panel = await screen.findByRole('dialog')
    const bernardItem = (await within(panel).findByText(/Bernard — week-end 40 %/)).closest('li')!
    expect(within(bernardItem).getByText('Déjà de garde ce jour')).toBeInTheDocument()
    await userEvent.click(within(bernardItem).getByRole('button', { name: /^Bernard/ }))
    expect(within(post('samedi 9 janvier', 'Poste 1 jour : Bernard')).getByLabelText('Alerte à contrôler')).toBeInTheDocument()
    expect(planningApi.getAssignments).toHaveBeenCalledTimes(3) // mois + année + an dernier, aucun rechargement
  })

  it('« Laisser vide » vide le poste', async () => {
    renderPage()
    await enterEditMode()
    await userEvent.click(post('lundi 4 janvier', 'Poste 1 jour : Martin'))
    const panel = await screen.findByRole('dialog')
    await userEvent.click(within(panel).getByRole('button', { name: 'Laisser vide' }))
    expect(planningApi.setAssignment).toHaveBeenCalledWith('2027-01-04', 'J1', null)
    expect(post('lundi 4 janvier', 'Poste 1 jour : vide')).toBeInTheDocument()
  })

  it('erreur à l’enregistrement → la case revient à son état et un message s’affiche', async () => {
    planningApi.setAssignment.mockRejectedValue(new Error('boom'))
    renderPage()
    await enterEditMode()
    await userEvent.click(post('samedi 9 janvier', 'Poste 2 jour : vide'))
    const panel = await screen.findByRole('dialog')
    await userEvent.click(await within(panel).findByRole('button', { name: /^Leroy/ }))
    expect(await screen.findByText('L’attribution n’a pas pu être enregistrée. Réessayez.')).toBeInTheDocument()
    expect(post('samedi 9 janvier', 'Poste 2 jour : vide')).toBeInTheDocument()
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
    const leave: LeaveRequest = { id: 'l1', doctorId: 'd1', startDate: '2027-01-08', endDate: '2027-01-10', status: 'valide' }
    render(<Harness leaves={[leave]} />)
    await userEvent.click(post('samedi 9 janvier', 'Poste 2 jour : vide'))
    const panel = await screen.findByRole('dialog')
    const bernardItem = (await within(panel).findByText(/Bernard — week-end/)).closest('li')!
    expect(within(bernardItem).getByText('En congé')).toBeInTheDocument()
    // Un médecin en congé passe en fin de liste, sans être exclu.
    const items = within(within(panel).getByRole('list', { name: 'Candidats' })).getAllByRole('listitem')
    expect(items[items.length - 1]).toBe(bernardItem)
    await userEvent.click(within(bernardItem).getByRole('button', { name: /^Bernard/ }))
    expect(planningApi.setAssignment).toHaveBeenCalledWith('2027-01-09', 'J2', 'd1')
    expect(within(post('samedi 9 janvier', 'Poste 2 jour : Bernard')).getByLabelText('Alerte à contrôler')).toBeInTheDocument()
  })
})

describe('Planning : corrections de la vue', () => {
  it('une nuit le 31 suivie d’un jour le 1er déclenche l’alerte (marge d’un jour)', async () => {
    store = [...base, a('2026-12-31', 'N1', 'd2'), a('2027-01-01', 'J1', 'd2')]
    auth.value = { doctor: martin, isAdmin: false }
    renderPage()
    await screen.findByRole('table')
    expect(planningApi.getAssignments).toHaveBeenCalledWith('2026-12-31', '2027-02-01')
    expect(within(post('vendredi 1 janvier', 'Poste 1 jour : Leroy')).getByLabelText('Alerte à contrôler')).toBeInTheDocument()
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
    expect(post('lundi 4 janvier', 'Poste 1 jour : Martin')).toHaveAttribute('data-highlighted', 'false')
    auth.value = { doctor: martin, isAdmin: false }
    view.rerender(
      <MemoryRouter>
        <PlanningPage />
      </MemoryRouter>,
    )
    expect(post('lundi 4 janvier', 'Poste 1 jour : Martin')).toHaveAttribute('data-highlighted', 'true')
  })
})
