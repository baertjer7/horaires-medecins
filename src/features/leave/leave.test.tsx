import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Doctor } from '../../domain/types'
import { DEFAULT_SETTINGS } from '../../domain/types'
import { I18nProvider, LocalizedError } from '../../i18n'
import type { Campaign, LeaveRequestDetail } from '../../lib/api/leave'
import PlanningPage from '../planning/PlanningPage'
import CampaignsPage from './CampaignsPage'
import LeaveValidationPage from './LeaveValidationPage'
import MyCalendarPage from './MyCalendarPage'

const leaveApi = vi.hoisted(() => ({
  getValidatedLeaves: vi.fn(),
  getMyLeaves: vi.fn(),
  getAllLeaves: vi.fn(),
  requestLeave: vi.fn(),
  cancelLeaveRequest: vi.fn(),
  decideLeave: vi.fn(),
  adminCancelLeave: vi.fn(),
  adminSetLeave: vi.fn(),
  getMyDesiderata: vi.fn(),
  getAllDesiderata: vi.fn(),
  toggleDesideratum: vi.fn(),
  listCampaigns: vi.fn(),
  createCampaign: vi.fn(),
  setCampaignStatus: vi.fn(),
  getSchoolHolidays: vi.fn(),
}))
const doctorsApi = vi.hoisted(() => ({ listDoctors: vi.fn() }))
const planningApi = vi.hoisted(() => ({ getAssignments: vi.fn(), setAssignment: vi.fn(), getAssignmentsOnDates: vi.fn(async (): Promise<unknown[]> => []) }))
const monthsApi = vi.hoisted(() => ({ getMonth: vi.fn(), setMonthStatus: vi.fn(), getPublishedMonths: vi.fn() }))
const settingsApi = vi.hoisted(() => ({ getSettings: vi.fn(), saveSettings: vi.fn() }))
const auth = vi.hoisted(() => ({ value: { doctor: null as unknown, isAdmin: false } }))

// Lectures et écritures simulées ; `campaignCovers` reste le vrai.
vi.mock('../../lib/api/leave', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api/leave')>()),
  ...leaveApi,
}))
vi.mock('../../lib/api/alerts', () => ({ listDismissedSignatures: vi.fn(async () => new Set<string>()) }))
vi.mock('../../lib/api/doctors', () => doctorsApi)
vi.mock('../../lib/api/planning', () => planningApi)
vi.mock('../../lib/api/months', () => monthsApi)
vi.mock('../../lib/api/settings', () => settingsApi)
// Dons d'heures : aucun dans ces scénarios.
vi.mock('../../lib/api/gifts', () => ({ listAcceptedGifts: vi.fn(async () => []), createHourGift: vi.fn() }))
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => auth.value }))

function doctor(id: string, shortName: string): Doctor {
  return {
    id, displayName: `Dr ${shortName}`, shortName, color: '3', role: 'utilisateur',
    isExternal: false, isOccasional: false, fixedDays: false, startDate: '2020-01-01', endDate: null,
  }
}

const martin = doctor('d0', 'Martin')
const bernard = doctor('d1', 'Bernard')
const leroy = doctor('d2', 'Leroy')

function campaign(over: Partial<Campaign>): Campaign {
  return {
    id: 'c1', kind: 'conges', firstMonth: '2027-01-01', lastMonth: '2027-03-01',
    deadline: '2027-01-15', status: 'ouverte', ...over,
  }
}

let n = 0
function leave(over: Partial<LeaveRequestDetail>): LeaveRequestDetail {
  return {
    id: `l${++n}`, doctorId: 'd0', startDate: '2027-01-10', endDate: '2027-01-12',
    status: 'en_attente', adminComment: null, lastMinute: false, ...over,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2027, 0, 5, 10, 0))
  auth.value = { doctor: martin, isAdmin: false }
  doctorsApi.listDoctors.mockResolvedValue([martin, bernard, leroy])
  leaveApi.listCampaigns.mockResolvedValue([])
  leaveApi.getMyLeaves.mockResolvedValue([])
  leaveApi.getMyDesiderata.mockResolvedValue([])
  leaveApi.getAllDesiderata.mockResolvedValue([])
  leaveApi.getValidatedLeaves.mockResolvedValue([])
  leaveApi.getAllLeaves.mockResolvedValue([])
  leaveApi.getSchoolHolidays.mockResolvedValue([])
  leaveApi.requestLeave.mockResolvedValue(undefined)
  leaveApi.toggleDesideratum.mockResolvedValue(true)
  leaveApi.decideLeave.mockResolvedValue(undefined)
  leaveApi.createCampaign.mockResolvedValue(undefined)
  leaveApi.setCampaignStatus.mockResolvedValue(undefined)
  leaveApi.adminSetLeave.mockResolvedValue(undefined)
  leaveApi.adminCancelLeave.mockResolvedValue(undefined)
  monthsApi.getMonth.mockResolvedValue({ status: 'publie', correctedAfterClose: false, closedAt: null })
  monthsApi.getPublishedMonths.mockResolvedValue(new Set<string>())
  planningApi.getAssignments.mockResolvedValue([])
  settingsApi.getSettings.mockResolvedValue(DEFAULT_SETTINGS)
})

afterEach(() => vi.useRealTimers())

const renderIn = (ui: React.ReactNode) => render(<MemoryRouter>{ui}</MemoryRouter>)

const day = (label: RegExp) => screen.findByRole('button', { name: label })

describe('MyCalendarPage', () => {
  it('sans campagne ouverte, une date passée n’ouvre rien', async () => {
    leaveApi.listCampaigns.mockResolvedValue([campaign({ status: 'verrouillee' })])
    renderIn(<MyCalendarPage />)
    await userEvent.click(await day(/^samedi 2 janvier/))
    expect(screen.getByRole('alert')).toHaveTextContent('Cette date est passée')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Demander ce congé/ })).not.toBeInTheDocument()
    expect(leaveApi.requestLeave).not.toHaveBeenCalled()
  })

  it('sans campagne ouverte, un mois entièrement passé affiche le message', async () => {
    leaveApi.listCampaigns.mockResolvedValue([])
    renderIn(<MyCalendarPage />)
    await userEvent.click(await screen.findByRole('button', { name: /précédent/i }))
    expect(screen.getByText('Aucune campagne ouverte pour ce mois')).toBeInTheDocument()
  })

  it('sans campagne ouverte, demande de congé de dernière minute pour des dates à venir', async () => {
    renderIn(<MyCalendarPage />)
    expect(await screen.findByText(/Dernière minute : touchez la date de début/)).toBeInTheDocument()
    await userEvent.click(await day(/^vendredi 22 janvier/))
    await userEvent.click(await day(/^lundi 18 janvier/))
    expect(screen.getByText('Demande de dernière minute')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Demander ce congé du 18 janvier au 22 janvier' }))
    expect(leaveApi.requestLeave).toHaveBeenCalledWith('2027-01-18', '2027-01-22')
  })

  it('sans campagne ouverte, toucher un jour ou une nuit à venir pose un desiderata de dernière minute', async () => {
    renderIn(<MyCalendarPage />)
    await userEvent.click(await screen.findByRole('radio', { name: 'Desiderata' }))
    await userEvent.click(await day(/^mercredi 20 janvier/))
    const dialog = screen.getByRole('dialog', { name: /mercredi 20 janvier/ })
    expect(within(dialog).getByText('Desiderata de dernière minute')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Pas de nuit' }))
    expect(leaveApi.toggleDesideratum).toHaveBeenCalledWith('2027-01-20', 'nuit')
  })

  it('une demande de dernière minute porte l’étiquette dans « Mes demandes »', async () => {
    leaveApi.getMyLeaves.mockResolvedValue([leave({ lastMinute: true, startDate: '2027-01-18', endDate: '2027-01-19' })])
    renderIn(<MyCalendarPage />)
    expect(await screen.findByText('Dernière minute')).toBeInTheDocument()
  })

  it('un congé validé apparaît en vert dans le calendrier des desiderata', async () => {
    leaveApi.listCampaigns.mockResolvedValue([campaign({ kind: 'desiderata' })])
    leaveApi.getMyLeaves.mockResolvedValue([leave({ status: 'valide' })])
    leaveApi.getMyDesiderata.mockResolvedValue([{ doctorId: 'd0', date: '2027-01-20', part: 'nuit', lastMinute: false }])
    renderIn(<MyCalendarPage />)
    const cell = await day(/^lundi 11 janvier/)
    expect(cell).toHaveAccessibleName(/congé validé/)
    expect(cell).toHaveAttribute('data-leave', 'valide')
    expect(await day(/^mercredi 20 janvier, ne veut pas travailler la nuit/)).toBeInTheDocument()
    // Bandeau de la campagne ouverte, avec sa date limite.
    expect(screen.getByText(/Desiderata : janvier à mars 2027/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Desiderata : janvier à mars 2027.*jusqu’au 15\/01\/2027/ })).toBeInTheDocument()
  })

  it('campagne de congés ouverte : début, fin, puis « Demander ce congé du … au … »', async () => {
    leaveApi.listCampaigns.mockResolvedValue([campaign({})])
    renderIn(<MyCalendarPage />)
    await userEvent.click(await day(/^vendredi 22 janvier/))
    await userEvent.click(await day(/^lundi 18 janvier/))
    const ask = screen.getByRole('button', { name: 'Demander ce congé du 18 janvier au 22 janvier' })
    await userEvent.click(ask)
    expect(leaveApi.requestLeave).toHaveBeenCalledWith('2027-01-18', '2027-01-22')
    expect(leaveApi.getMyLeaves).toHaveBeenCalledTimes(2)
  })

  it('retirer une demande en attente : elle passe à « annulé » et n’apparaît plus comme en attente', async () => {
    leaveApi.listCampaigns.mockResolvedValue([campaign({})])
    const pending = leave({ startDate: '2027-01-18', endDate: '2027-01-19' })
    leaveApi.getMyLeaves.mockResolvedValueOnce([pending]).mockResolvedValue([{ ...pending, status: 'annule' }])
    leaveApi.cancelLeaveRequest.mockResolvedValue(undefined)
    renderIn(<MyCalendarPage />)
    await userEvent.click(await day(/^lundi 18 janvier, demande en attente/))
    await userEvent.click(screen.getByRole('button', { name: 'Retirer la demande' }))
    expect(leaveApi.cancelLeaveRequest).toHaveBeenCalledWith(pending.id)
    const cell = await day(/^lundi 18 janvier$/)
    expect(cell).not.toHaveAttribute('data-leave')
    // Toucher la date commence une nouvelle demande au lieu de proposer un retrait.
    await userEvent.click(cell)
    expect(screen.queryByRole('button', { name: 'Retirer la demande' })).not.toBeInTheDocument()
  })

  it('campagne de desiderata ouverte : Jour / Nuit / Les deux / Retirer', async () => {
    leaveApi.listCampaigns.mockResolvedValue([campaign({ kind: 'desiderata' })])
    leaveApi.getMyDesiderata.mockResolvedValue([{ doctorId: 'd0', date: '2027-01-20', part: 'nuit', lastMinute: false }])
    renderIn(<MyCalendarPage />)
    await userEvent.click(await day(/^mercredi 20 janvier, ne veut pas travailler la nuit/))
    const dialog = screen.getByRole('dialog', { name: /mercredi 20 janvier/ })
    expect(within(dialog).getByRole('button', { name: 'Retirer' })).toBeInTheDocument()
    // Nuit déjà posée : « Les deux » n'ajoute que le jour.
    await userEvent.click(within(dialog).getByRole('button', { name: 'Ni jour ni nuit' }))
    expect(leaveApi.toggleDesideratum).toHaveBeenCalledTimes(1)
    expect(leaveApi.toggleDesideratum).toHaveBeenCalledWith('2027-01-20', 'jour')
  })
})

describe('MyCalendarPage : à l’avance, campagne mise en évidence, bulle', () => {
  const next = async (n: number) => {
    for (let i = 0; i < n; i++) await userEvent.click(await screen.findByRole('button', { name: /suivant/i }))
  }

  it('mois à venir sans campagne : à l’avance, sans « dernière minute »', async () => {
    renderIn(<MyCalendarPage />)
    await next(4)
    expect(screen.getByText(/À l’avance : touchez la date de début/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('radio', { name: 'Desiderata' }))
    await userEvent.click(await day(/^jeudi 20 mai/))
    const dialog = screen.getByRole('dialog', { name: /jeudi 20 mai/ })
    expect(within(dialog).queryByText('Desiderata de dernière minute')).toBeNull()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Pas de jour' }))
    expect(leaveApi.toggleDesideratum).toHaveBeenCalledWith('2027-05-20', 'jour')
  })

  it('la page s’ouvre sur le premier mois de la campagne, avec sa date limite ; le bandeau y ramène dans le bon mode', async () => {
    leaveApi.listCampaigns.mockResolvedValue([
      campaign({ id: 'a', firstMonth: '2027-05-01', lastMonth: '2027-05-01' }),
      campaign({ id: 'b', kind: 'desiderata', firstMonth: '2027-06-01', lastMonth: '2027-06-01', deadline: null }),
    ])
    renderIn(<MyCalendarPage />)
    expect(await screen.findByRole('heading', { name: 'Mai 2027' })).toBeInTheDocument()
    expect(screen.getByText('Campagne en cours : à remplir jusqu’au 15/01/2027')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Desiderata : juin 2027/ }))
    expect(screen.getByRole('heading', { name: 'Juin 2027' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Desiderata' })).toBeChecked()
    expect(screen.getByText('Campagne en cours pour ce mois')).toBeInTheDocument()
  })

  it('date limite passée : dernière minute, et l’intervalle n’est plus mis en évidence', async () => {
    leaveApi.listCampaigns.mockResolvedValue([campaign({ deadline: '2027-01-04' })])
    renderIn(<MyCalendarPage />)
    expect(await screen.findByText(/Dernière minute : touchez la date de début/)).toBeInTheDocument()
    expect(screen.queryByText(/Campagne en cours/)).toBeNull()
  })

  it('« Ce jour seulement » demande un congé d’un jour', async () => {
    renderIn(<MyCalendarPage />)
    await userEvent.click(await day(/^vendredi 22 janvier/))
    await userEvent.click(within(screen.getByRole('dialog', { name: /vendredi 22 janvier/ })).getByRole('button', { name: 'Ce jour seulement' }))
    await userEvent.click(screen.getByRole('button', { name: /^Demander ce congé/ }))
    expect(leaveApi.requestLeave).toHaveBeenCalledWith('2027-01-22', '2027-01-22')
  })

  it('un congé à cheval sur deux mois : la date de début reste choisie en changeant de mois', async () => {
    renderIn(<MyCalendarPage />)
    await userEvent.click(await day(/^vendredi 29 janvier/))
    await next(1)
    await userEvent.click(await day(/^mardi 2 février/))
    await userEvent.click(screen.getByRole('button', { name: /^Demander ce congé/ }))
    expect(leaveApi.requestLeave).toHaveBeenCalledWith('2027-01-29', '2027-02-02')
  })

  it('fériés et longs week-ends du mois pour un médecin compté', async () => {
    renderIn(<MyCalendarPage />)
    await next(4)
    const section = await screen.findByRole('region', { name: 'Fériés et longs week-ends du mois' })
    expect(within(section).getByText('Ascension')).toBeInTheDocument()
    expect(within(section).getByText('Du vendredi 14 mai (nuit) au lundi 17 mai')).toBeInTheDocument()
    expect(await day(/^jeudi 6 mai, Ascension$/)).toBeInTheDocument()
    expect(await day(/^samedi 15 mai, long week-end$/)).toBeInTheDocument()
  })

  it('un médecin occasionnel ne voit ni fériés, ni longs week-ends, ni conseil', async () => {
    auth.value = { doctor: { ...martin, isOccasional: true }, isAdmin: false }
    renderIn(<MyCalendarPage />)
    await next(4)
    expect(await day(/^jeudi 6 mai$/)).toBeInTheDocument()
    expect(screen.queryByText('Ascension')).toBeNull()
    expect(screen.queryByText(/longs? week-end/i)).toBeNull()
    expect(screen.queryByText('Avant de poser vos congés')).toBeNull()
  })
})

describe('MyCalendarPage : maximum de desiderata et jours de congé de l’année', () => {
  // Du 6 au 14 janvier (9 jours) et la nuit du 14 : 10 desiderata.
  const wishes = (n: number) => Array.from({ length: n }, (_, i) => ({
    doctorId: 'd0', date: `2027-01-${String(Math.min(6 + i, 14)).padStart(2, '0')}`, part: i < 9 ? 'jour' : 'nuit', lastMinute: false,
  }))
  const openDay = async (label: RegExp) => {
    await userEvent.click(await screen.findByRole('radio', { name: 'Desiderata' }))
    await userEvent.click(await day(label))
    return screen.getByRole('dialog')
  }

  it('à 10 : plus d’ajout, mais on peut retirer ou changer de partie', async () => {
    leaveApi.getMyDesiderata.mockResolvedValue(wishes(10))
    renderIn(<MyCalendarPage />)
    const free = await openDay(/^mercredi 20 janvier/)
    expect(screen.getByRole('img', { name: '10 desiderata sur 10 ce mois-ci' })).toHaveTextContent('10 / 10')
    for (const name of ['Pas de jour', 'Pas de nuit', 'Ni jour ni nuit']) expect(within(free).getByRole('button', { name })).toBeDisabled()
    await userEvent.click(await day(/^vendredi 8 janvier/))
    const taken = screen.getByRole('dialog')
    expect(within(taken).getByRole('button', { name: 'Retirer' })).toBeEnabled()
    expect(within(taken).getByRole('button', { name: 'Ni jour ni nuit' })).toBeDisabled()
    await userEvent.click(within(taken).getByRole('button', { name: 'Pas de nuit' }))
    // Le retrait passe avant l'ajout.
    expect(leaveApi.toggleDesideratum.mock.calls).toEqual([['2027-01-08', 'jour'], ['2027-01-08', 'nuit']])
  })

  it('à 9 : une partie est possible, pas les deux', async () => {
    leaveApi.getMyDesiderata.mockResolvedValue(wishes(9))
    renderIn(<MyCalendarPage />)
    const dialog = await openDay(/^mercredi 20 janvier/)
    expect(within(dialog).getByRole('button', { name: 'Pas de jour' })).toBeEnabled()
    expect(within(dialog).getByRole('button', { name: 'Ni jour ni nuit' })).toBeDisabled()
  })

  it.each([['admin', { role: 'admin2' }], ['occasionnel', { isOccasional: true }]])('%s : ni compteur ni limite', async (_, over) => {
    auth.value = { doctor: { ...martin, ...over }, isAdmin: false }
    leaveApi.getMyDesiderata.mockResolvedValue(wishes(10))
    renderIn(<MyCalendarPage />)
    const dialog = await openDay(/^mercredi 20 janvier/)
    expect(screen.queryByRole('img', { name: /desiderata sur/ })).toBeNull()
    expect(within(dialog).getByRole('button', { name: 'Ni jour ni nuit' })).toBeEnabled()
  })

  it('jours validés de l’année sur le total au prorata, seulement en mode Congés', async () => {
    auth.value = { doctor: { ...martin, monthlyShifts: 7 }, isAdmin: false }
    leaveApi.getMyLeaves.mockResolvedValue([
      leave({ status: 'valide', startDate: '2027-03-01', endDate: '2027-03-07' }), leave({ startDate: '2027-04-01', endDate: '2027-04-03' }),
    ])
    renderIn(<MyCalendarPage />)
    expect(await screen.findByText('Congés validés en 2027')).toBeInTheDocument()
    expect(screen.getByText('7 / 21 jours')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('radio', { name: 'Desiderata' }))
    expect(screen.queryByText('Congés validés en 2027')).toBeNull()
  })

  it('fiche sans nombre de gardes : le nombre de jours seul', async () => {
    leaveApi.getMyLeaves.mockResolvedValue([leave({ status: 'valide', startDate: '2027-03-01', endDate: '2027-03-07' })])
    renderIn(<MyCalendarPage />)
    expect(await screen.findByText('7 jours')).toBeInTheDocument()
  })
})

describe('MyCalendarPage (desiderata de campagne clôturée)', () => {
  it('un desiderata de campagne clôturée est en lecture seule, avec une explication', async () => {
    leaveApi.listCampaigns.mockResolvedValue([campaign({ id: 'c9', kind: 'desiderata', status: 'verrouillee' })])
    leaveApi.getMyDesiderata.mockResolvedValue([
      { doctorId: 'd0', date: '2027-01-20', part: 'nuit', campaignId: 'c9', lastMinute: false },
    ])
    renderIn(<MyCalendarPage />)
    await userEvent.click(await screen.findByRole('radio', { name: 'Desiderata' }))
    await userEvent.click(await day(/^mercredi 20 janvier/))
    expect(screen.getByRole('alert')).toHaveTextContent('Desiderata d’une campagne clôturée : demandez à un admin')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(leaveApi.toggleDesideratum).not.toHaveBeenCalled()
  })

  it('un desiderata de campagne encore ouverte reste modifiable', async () => {
    leaveApi.listCampaigns.mockResolvedValue([campaign({ id: 'c9', kind: 'desiderata' })])
    leaveApi.getMyDesiderata.mockResolvedValue([
      { doctorId: 'd0', date: '2027-01-20', part: 'nuit', campaignId: 'c9', lastMinute: false },
    ])
    renderIn(<MyCalendarPage />)
    await userEvent.click(await day(/^mercredi 20 janvier/))
    expect(screen.getByRole('dialog', { name: /mercredi 20 janvier/ })).toBeInTheDocument()
  })

  it('en néerlandais, l’explication suit le registre', async () => {
    localStorage.setItem('langue', 'nl')
    leaveApi.listCampaigns.mockResolvedValue([campaign({ id: 'c9', kind: 'desiderata', status: 'verrouillee' })])
    leaveApi.getMyDesiderata.mockResolvedValue([
      { doctorId: 'd0', date: '2027-01-20', part: 'nuit', campaignId: 'c9', lastMinute: false },
    ])
    render(
      <I18nProvider>
        <MemoryRouter>
          <MyCalendarPage />
        </MemoryRouter>
      </I18nProvider>,
    )
    await userEvent.click(await screen.findByRole('radio', { name: 'Desiderata' }))
    await userEvent.click(await day(/^woensdag 20 januari/))
    expect(screen.getByRole('alert')).toHaveTextContent('gesloten aanvraagronde')
  })
})

describe('LeaveValidationPage', () => {
  it('affiche « 3 refus » à côté d’un médecin qui a 3 refus, et valide avec commentaire', async () => {
    auth.value = { doctor: martin, isAdmin: true }
    leaveApi.getAllLeaves.mockResolvedValue([
      leave({ doctorId: 'd1', startDate: '2027-03-01', endDate: '2027-03-02', status: 'refuse' }),
      leave({ doctorId: 'd1', startDate: '2027-04-01', endDate: '2027-04-02', status: 'refuse' }),
      leave({ doctorId: 'd1', startDate: '2027-05-01', endDate: '2027-05-02', status: 'refuse' }),
      leave({ id: 'p1', doctorId: 'd1', startDate: '2027-01-18', endDate: '2027-01-20' }),
      leave({ doctorId: 'd2', startDate: '2027-01-19', endDate: '2027-01-19', status: 'valide' }),
    ])
    renderIn(<LeaveValidationPage />)
    const request = await screen.findByRole('listitem', { name: /Bernard/ })
    expect(within(request).getByText(/3 refus/)).toBeInTheDocument()
    expect(within(request).getByText(/0 j validés/)).toBeInTheDocument()

    // Histogramme : le 19, Bernard (demande) et Leroy (validé) sont absents.
    expect(screen.getByRole('img', { name: '19 janvier : 2 absents' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '18 janvier : 1 absent' })).toBeInTheDocument()

    await userEvent.type(within(request).getByRole('textbox', { name: 'Commentaire' }), 'Bon congé')
    await userEvent.click(within(request).getByRole('button', { name: 'Valider' }))
    expect(leaveApi.decideLeave).toHaveBeenCalledWith('p1', 'valide', 'Bon congé')
  })
})

describe('LeaveValidationPage : pas de décision avant la fin de la campagne', () => {
  beforeEach(() => {
    auth.value = { doctor: martin, isAdmin: true }
    leaveApi.getAllLeaves.mockResolvedValue([leave({ doctorId: 'd1', startDate: '2027-01-18', endDate: '2027-01-20' })])
  })

  it('campagne en cours : ni « Valider » ni « Refuser », avec la date', async () => {
    leaveApi.listCampaigns.mockResolvedValue([campaign({})])
    renderIn(<LeaveValidationPage />)
    const item = await screen.findByRole('listitem', { name: /Bernard/ })
    expect(await within(item).findByText(/Décision possible après le 15\/01\/2027/)).toBeInTheDocument()
    expect(within(item).queryByRole('button', { name: 'Valider' })).toBeNull()
    expect(within(item).queryByRole('button', { name: 'Refuser' })).toBeNull()
  })

  it('campagne verrouillée : la décision est possible', async () => {
    leaveApi.listCampaigns.mockResolvedValue([campaign({ status: 'verrouillee' })])
    renderIn(<LeaveValidationPage />)
    const item = await screen.findByRole('listitem', { name: /Bernard/ })
    expect(within(item).getByRole('button', { name: 'Valider' })).toBeInTheDocument()
    expect(within(item).queryByText(/Décision possible/)).toBeNull()
  })
})

describe('LeaveValidationPage (long week-end)', () => {
  // Noël 2026 (vendredi) : vendredi 25 au dimanche 27, tout à Bernard sauf une case de Martin ; Leroy est libre.
  const noel = (['2026-12-25', '2026-12-26', '2026-12-27'] as const).flatMap((date) =>
    (['J1', 'J2', 'J3', 'N1', 'N2'] as const).map((post, i) => ({
      id: `n-${date}-${post}`, date, post, doctorId: date === '2026-12-26' && i === 0 ? 'd0' : 'd1',
    })),
  )

  beforeEach(() => {
    auth.value = { doctor: martin, isAdmin: true }
    planningApi.getAssignments.mockResolvedValue(noel)
  })

  it('une demande qui touche un long week-end dit combien de libres le médecin a déjà eus, et la moyenne', async () => {
    leaveApi.getAllLeaves.mockResolvedValue([leave({ id: 'p1', doctorId: 'd2', startDate: '2027-01-01', endDate: '2027-01-03' })])
    renderIn(<LeaveValidationPage />)
    const request = await screen.findByRole('listitem', { name: /Leroy/ })
    expect(await within(request).findByText(/Long week-end — Leroy en a déjà eu 1 libre sur 12 mois \(moyenne 0,3\)/)).toBeInTheDocument()
    expect(planningApi.getAssignments).toHaveBeenCalledWith('2026-02-01', '2027-01-31')
  })

  it('pas de repère pour une demande qui ne touche aucun long week-end', async () => {
    leaveApi.getAllLeaves.mockResolvedValue([leave({ id: 'p1', doctorId: 'd2', startDate: '2027-01-18', endDate: '2027-01-20' })])
    renderIn(<LeaveValidationPage />)
    const request = await screen.findByRole('listitem', { name: /Leroy/ })
    await Promise.resolve()
    expect(within(request).queryByText(/Long week-end/)).not.toBeInTheDocument()
  })

  it('en néerlandais', async () => {
    localStorage.setItem('langue', 'nl')
    leaveApi.getAllLeaves.mockResolvedValue([leave({ id: 'p1', doctorId: 'd2', startDate: '2027-01-02', endDate: '2027-01-02' })])
    render(<I18nProvider><MemoryRouter><LeaveValidationPage /></MemoryRouter></I18nProvider>)
    const request = await screen.findByRole('listitem', { name: /Leroy/ })
    expect(await within(request).findByText(/Lang weekend — Leroy had er al 1 vrij in 12 maanden \(gemiddelde 0,3\)/)).toBeInTheDocument()
  })
})

describe('LeaveValidationPage (dernière minute)', () => {
  it('une demande de dernière minute affiche l’étiquette', async () => {
    auth.value = { doctor: martin, isAdmin: true }
    leaveApi.getAllLeaves.mockResolvedValue([
      leave({ id: 'p1', doctorId: 'd1', startDate: '2027-01-18', endDate: '2027-01-20', lastMinute: true }),
      leave({ id: 'p2', doctorId: 'd2', startDate: '2027-01-25', endDate: '2027-01-26' }),
    ])
    renderIn(<LeaveValidationPage />)
    const late = await screen.findByRole('listitem', { name: /Bernard/ })
    expect(within(late).getByText('Dernière minute')).toBeInTheDocument()
    const normal = screen.getByRole('listitem', { name: /Leroy/ })
    expect(within(normal).queryByText('Dernière minute')).not.toBeInTheDocument()
  })

  it('en néerlandais : Last-minute', async () => {
    localStorage.setItem('langue', 'nl')
    auth.value = { doctor: martin, isAdmin: true }
    leaveApi.getAllLeaves.mockResolvedValue([
      leave({ id: 'p1', doctorId: 'd1', startDate: '2027-01-18', endDate: '2027-01-20', lastMinute: true }),
    ])
    render(
      <I18nProvider>
        <MemoryRouter>
          <LeaveValidationPage />
        </MemoryRouter>
      </I18nProvider>,
    )
    const item = await screen.findByRole('listitem', { name: /Bernard/ })
    expect(within(item).getByText('Last-minute')).toBeInTheDocument()
  })
})

describe('CampaignsPage', () => {
  it('crée, verrouille et rouvre une campagne', async () => {
    auth.value = { doctor: martin, isAdmin: true }
    leaveApi.listCampaigns.mockResolvedValue([
      campaign({ id: 'c1' }),
      campaign({ id: 'c2', kind: 'desiderata', status: 'verrouillee', deadline: null }),
    ])
    renderIn(<CampaignsPage />)
    const open = await screen.findByRole('listitem', { name: /Congés : janvier à mars 2027/ })
    await userEvent.click(within(open).getByRole('button', { name: 'Verrouiller' }))
    expect(leaveApi.setCampaignStatus).toHaveBeenCalledWith('c1', 'verrouillee')
    const locked = screen.getByRole('listitem', { name: /Desiderata : janvier à mars 2027/ })
    await userEvent.click(within(locked).getByRole('button', { name: 'Rouvrir' }))
    expect(leaveApi.setCampaignStatus).toHaveBeenCalledWith('c2', 'ouverte')

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Type' }), 'desiderata')
    await userEvent.type(screen.getByLabelText('Premier mois'), '2027-04')
    await userEvent.type(screen.getByLabelText('Dernier mois'), '2027-06')
    await userEvent.type(screen.getByLabelText('Date limite'), '2027-02-15')
    await userEvent.click(screen.getByRole('button', { name: 'Ouvrir la campagne' }))
    expect(leaveApi.createCampaign).toHaveBeenCalledWith({
      kind: 'desiderata', firstMonth: '2027-04-01', lastMonth: '2027-06-01', deadline: '2027-02-15',
    })
  })
})

describe('CampaignsPage : pas de campagne dans le passé', () => {
  it('un premier mois passé est refusé ; une campagne passée ne se rouvre pas', async () => {
    auth.value = { doctor: martin, isAdmin: true }
    leaveApi.listCampaigns.mockResolvedValue([campaign({ firstMonth: '2026-05-01', lastMonth: '2026-05-01', status: 'verrouillee' })])
    renderIn(<CampaignsPage />)
    const old = await screen.findByRole('listitem', { name: /mai 2026/ })
    expect(within(old).queryByRole('button')).toBeNull()
    await userEvent.type(screen.getByLabelText('Premier mois'), '2026-12')
    await userEvent.click(screen.getByRole('button', { name: 'Ouvrir la campagne' }))
    expect(screen.getByRole('alert')).toHaveTextContent('déjà passé')
    expect(leaveApi.createCampaign).not.toHaveBeenCalled()
  })
})

describe('MyCalendarPage : desiderata respectés', () => {
  const mine = [
    { doctorId: 'd0', date: '2027-01-12', part: 'jour', campaignId: 'c9', lastMinute: false },
    { doctorId: 'd0', date: '2027-01-13', part: 'nuit', campaignId: 'c9', lastMinute: false },
  ]
  beforeEach(() => {
    leaveApi.getMyDesiderata.mockResolvedValue(mine as never)
    planningApi.getAssignments.mockResolvedValue([{ id: 'x1', date: '2027-01-12', post: 'J1', doctorId: 'd0' }])
  })

  it('mois publié : chaque desiderata dit « ✓ respecté » ou « non respecté »', async () => {
    renderIn(<MyCalendarPage />)
    const section = await screen.findByRole('region', { name: 'Mes desiderata de ce mois' })
    const items = within(section).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent(/^Mardi 12 janvier · jour\s*non respecté$/)
    expect(items[1]).toHaveTextContent(/^Mercredi 13 janvier · nuit\s*✓ respecté$/)
    expect(planningApi.getAssignments).toHaveBeenCalledWith('2027-01-01', '2027-01-31')
  })

  it('mois clôturé aussi ; mois en préparation : rien', async () => {
    monthsApi.getMonth.mockResolvedValue({ status: 'cloture', correctedAfterClose: false, closedAt: null })
    const { unmount } = renderIn(<MyCalendarPage />)
    expect(await screen.findByRole('region', { name: 'Mes desiderata de ce mois' })).toBeInTheDocument()
    unmount()
    monthsApi.getMonth.mockResolvedValue({ status: 'preparation', correctedAfterClose: false, closedAt: null })
    renderIn(<MyCalendarPage />)
    await screen.findByRole('button', { name: /^mardi 12 janvier/ })
    expect(screen.queryByRole('region', { name: 'Mes desiderata de ce mois' })).toBeNull()
    expect(screen.queryByText(/respecté/)).toBeNull()
  })

  it('en cas d’échec de chargement du planning : la page reste, sans mention', async () => {
    planningApi.getAssignments.mockRejectedValue(new Error('x'))
    renderIn(<MyCalendarPage />)
    await screen.findByRole('button', { name: /^mardi 12 janvier/ })
    expect(screen.queryByText(/respecté/)).toBeNull()
  })
})

describe('CampaignsPage : synthèse des desiderata', () => {
  const wish = (doctorId: string, date: string, part: 'jour' | 'nuit', campaignId: string | null = 'cd') => ({
    doctorId, date, part, campaignId, lastMinute: campaignId === null,
  })
  const cd = campaign({ id: 'cd', kind: 'desiderata', firstMonth: '2027-02-01', lastMonth: '2027-03-01', status: 'verrouillee' })
  beforeEach(() => {
    auth.value = { doctor: martin, isAdmin: true }
    leaveApi.listCampaigns.mockResolvedValue([cd])
    leaveApi.getAllDesiderata.mockResolvedValue([
      wish('d0', '2027-02-10', 'jour'), wish('d0', '2027-03-10', 'nuit'), wish('d1', '2027-02-12', 'nuit'),
      wish('d2', '2027-02-15', 'jour', null), // dernière minute : ne vaut pas réponse
    ] as never)
    monthsApi.getPublishedMonths.mockResolvedValue(new Set(['2027-02']))
    planningApi.getAssignments.mockResolvedValue([
      { id: 'x1', date: '2027-02-12', post: 'N1', doctorId: 'd1' }, // non respecté
      { id: 'x2', date: '2027-02-10', post: 'J1', doctorId: 'd2' },
    ])
  })

  it('qui a répondu, qui manque, et le nombre de desiderata respectés (mois publiés seulement)', async () => {
    renderIn(<CampaignsPage />)
    const item = await screen.findByRole('listitem', { name: /Desiderata/ })
    expect(await within(item).findByText('2 médecins sur 3 ont répondu · pas encore : Leroy')).toBeInTheDocument()
    expect(within(item).getByRole('button', { name: 'Desiderata respectés dans le planning : 1 sur 2' })).toBeInTheDocument()
    expect(leaveApi.getAllDesiderata).toHaveBeenCalledWith('2027-02-01', '2027-03-31')
  })

  it('toucher la ligne déplie les non respectés : date, médecin, partie, shift tenu', async () => {
    renderIn(<CampaignsPage />)
    const item = await screen.findByRole('listitem', { name: /Desiderata/ })
    const toggle = await within(item).findByRole('button', { name: /respectés dans le planning/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(within(item).queryByText(/vendredi 12 février/)).toBeNull()
    await userEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(within(item).getByText('vendredi 12 février · Bernard · nuit · Shift 1 nuit')).toBeInTheDocument()
    await userEvent.click(toggle)
    expect(within(item).queryByText(/vendredi 12 février/)).toBeNull()
  })

  it('tous ont répondu et tous respectés : pas de « pas encore », ligne non dépliable ; singulier', async () => {
    leaveApi.getAllDesiderata.mockResolvedValue([wish('d0', '2027-02-10', 'jour')] as never)
    doctorsApi.listDoctors.mockResolvedValue([martin])
    renderIn(<CampaignsPage />)
    const item = await screen.findByRole('listitem', { name: /Desiderata/ })
    expect(await within(item).findByText('1 médecin sur 1 a répondu')).toBeInTheDocument()
    expect(within(item).getByText('Desiderata respectés dans le planning : 1 sur 1')).toBeInTheDocument()
    expect(within(item).queryByRole('button', { name: /respectés/ })).toBeNull()
  })

  it('aucun mois publié ; pas de synthèse pour une campagne de congés', async () => {
    monthsApi.getPublishedMonths.mockResolvedValue(new Set<string>())
    leaveApi.listCampaigns.mockResolvedValue([cd, campaign({ id: 'cc' })])
    renderIn(<CampaignsPage />)
    expect(await screen.findByText('Desiderata respectés dans le planning : aucun mois publié pour l’instant')).toBeInTheDocument()
    expect(screen.getAllByText(/ont répondu/)).toHaveLength(1)
  })

  it('en néerlandais', async () => {
    localStorage.setItem('langue', 'nl')
    renderIn(<I18nProvider><CampaignsPage /></I18nProvider>)
    expect(await screen.findByText('2 van de 3 artsen hebben geantwoord · nog niet: Leroy')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Gerespecteerde desiderata in de planning: 1 op 2' })).toBeInTheDocument()
    localStorage.clear()
  })
})

describe('Mijn verlof (néerlandais)', () => {
  const renderNl = (ui: React.ReactNode) => {
    localStorage.setItem('langue', 'nl')
    return render(
      <I18nProvider>
        <MemoryRouter>{ui}</MemoryRouter>
      </I18nProvider>,
    )
  }

  it('aanvraagronde, kalender en verlofaanvraag', async () => {
    leaveApi.listCampaigns.mockResolvedValue([campaign({})])
    leaveApi.getMyLeaves.mockResolvedValue([leave({ status: 'valide' })])
    renderNl(<MyCalendarPage />)
    expect(screen.getByRole('heading', { name: 'Mijn verlof' })).toBeInTheDocument()
    expect(await screen.findByText('Verlof: januari tot maart 2027')).toBeInTheDocument()
    expect(screen.getByText(/uiterste datum 15\/01\/2027/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Januari 2027' })).toBeInTheDocument()
    expect(await day(/^maandag 11 januari, verlof goedgekeurd/)).toBeInTheDocument()
    expect(screen.getByText('Goedgekeurd', { selector: 'li span' })).toBeInTheDocument()
    await userEvent.click(await day(/^vrijdag 22 januari/))
    expect(screen.getByText('Begin: vrijdag 22 januari. Tik op de einddatum.')).toBeInTheDocument()
    await userEvent.click(await day(/^maandag 18 januari/))
    await userEvent.click(screen.getByRole('button', { name: 'Dit verlof aanvragen van 18 januari tot 22 januari' }))
    expect(leaveApi.requestLeave).toHaveBeenCalledWith('2027-01-18', '2027-01-22')
  })

  it('een geweigerde intrekking toont de vertaalde fout van de database', async () => {
    leaveApi.listCampaigns.mockResolvedValue([campaign({})])
    leaveApi.getMyLeaves.mockResolvedValue([leave({ startDate: '2027-01-18', endDate: '2027-01-19' })])
    leaveApi.cancelLeaveRequest.mockRejectedValue(new LocalizedError('leave.notWithdrawable'))
    renderNl(<MyCalendarPage />)
    await userEvent.click(await day(/^maandag 18 januari, aanvraag in behandeling/))
    await userEvent.click(screen.getByRole('button', { name: 'Aanvraag intrekken' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Deze aanvraag kan niet ingetrokken worden (ze is niet meer in behandeling of de aanvraagronde is gesloten)',
    )
  })

  it('aanvraagrondes en verlof goedkeuren', async () => {
    auth.value = { doctor: martin, isAdmin: true }
    leaveApi.listCampaigns.mockResolvedValue([campaign({ kind: 'desiderata', status: 'verrouillee' })])
    leaveApi.getAllLeaves.mockResolvedValue([leave({ doctorId: 'd1', startDate: '2027-01-18', endDate: '2027-01-20' })])
    renderNl(
      <>
        <CampaignsPage />
        <LeaveValidationPage />
      </>,
    )
    const locked = await screen.findByRole('listitem', { name: 'Desiderata: januari tot maart 2027' })
    expect(within(locked).getByText(/Vergrendeld/)).toBeInTheDocument()
    expect(within(locked).getByRole('button', { name: 'Heropenen' })).toBeInTheDocument()
    expect(screen.getByLabelText('Uiterste datum')).toBeInTheDocument()

    const request = await screen.findByRole('listitem', { name: 'Bernard, van 18 januari tot 20 januari' })
    expect(within(request).getByText(/0 d goedgekeurd · 0 d in schoolvakanties · 0 keer geweigerd/)).toBeInTheDocument()
    expect(within(request).getByRole('button', { name: 'Goedkeuren' })).toBeInTheDocument()
    expect(within(request).getByRole('button', { name: 'Weigeren' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '19 januari: 1 afwezig' })).toBeInTheDocument()
    expect(screen.getByText('Aanvragen in behandeling')).toBeInTheDocument()
  })
})

describe('PlanningPage', () => {
  it('affiche les congés validés et ne lit que ses propres desiderata', async () => {
    leaveApi.getValidatedLeaves.mockResolvedValue([leave({ doctorId: 'd1', status: 'valide' })])
    renderIn(<PlanningPage />)
    const row = await screen.findByRole('row', { name: 'lundi 11 janvier' })
    expect(await within(row).findByText('En congé : Bernard')).toBeInTheDocument()
    expect(leaveApi.getValidatedLeaves).toHaveBeenCalledWith('2026-12-31', '2027-02-01')
    expect(leaveApi.getMyDesiderata).toHaveBeenCalledWith('2026-12-31', '2027-02-01')
    expect(leaveApi.getAllDesiderata).not.toHaveBeenCalled()
  })
})
