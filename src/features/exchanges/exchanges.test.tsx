import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Assignment, Doctor } from '../../domain/types'
import { DEFAULT_SETTINGS } from '../../domain/types'
import { AppLayout } from '../../components/Layout'
import { I18nProvider, translate } from '../../i18n'
import { exchangeErrorKey, onlyPublished } from '../../lib/api/exchanges'
import type { ExchangeRequest } from '../../lib/api/exchanges'
import PlanningPage from '../planning/PlanningPage'
import ExchangesPage from './ExchangesPage'
import NewRequestDialog from './NewRequestDialog'

const rpc = vi.hoisted(() => vi.fn())
const exchangesApi = vi.hoisted(() => ({
  listMyExchanges: vi.fn(),
  listOpenBroadcasts: vi.fn(),
  listConcludedExchanges: vi.fn(),
  listUpcomingPosts: vi.fn(),
}))
const notificationsApi = vi.hoisted(() => ({ listNotifications: vi.fn(), markRead: vi.fn() }))
const planningApi = vi.hoisted(() => ({ getAssignments: vi.fn(), setAssignment: vi.fn(), getAssignmentsOnDates: vi.fn(async (): Promise<unknown[]> => []) }))
const monthsApi = vi.hoisted(() => ({ getMonth: vi.fn(), setMonthStatus: vi.fn() }))
const settingsApi = vi.hoisted(() => ({ getSettings: vi.fn(), saveSettings: vi.fn() }))
const doctorsApi = vi.hoisted(() => ({ listDoctors: vi.fn() }))
const auth = vi.hoisted(() => ({ value: { doctor: null as unknown, isAdmin: false } }))

vi.mock('../../lib/supabase', () => ({ supabase: { rpc } }))
// Les lectures sont simulées ; les RPC (et leur traduction d'erreurs) restent les vraies.
vi.mock('../../lib/api/exchanges', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api/exchanges')>()),
  ...exchangesApi,
}))
vi.mock('../../lib/api/notifications', () => notificationsApi)
vi.mock('../../lib/api/planning', () => planningApi)
vi.mock('../../lib/api/months', () => monthsApi)
// Pas de congés ni de desiderata dans ces scénarios.
const leaveApi = vi.hoisted(() => ({
  getValidatedLeaves: vi.fn(async () => []),
  getAllDesiderata: vi.fn(async () => []),
  getMyDesiderata: vi.fn(async () => []),
}))
vi.mock('../../lib/api/leave', () => leaveApi)
vi.mock('../../lib/api/settings', () => settingsApi)
vi.mock('../../lib/api/doctors', () => doctorsApi)
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => auth.value }))

function doctor(id: string, shortName: string, isExternal = false): Doctor {
  return {
    id, displayName: `Dr ${shortName}`, shortName, color: '3', role: 'utilisateur',
    isExternal, isOccasional: false, fixedDays: false, startDate: '2020-01-01', endDate: null,
  }
}

const martin = doctor('d0', 'Martin')
const bernard = doctor('d1', 'Bernard')
const leroy = doctor('d2', 'Leroy')
const dupont = doctor('x1', 'Dupont', true)
const doctors = [martin, bernard, leroy, dupont]

const mine: Assignment = { id: 'a1', date: '2027-01-20', post: 'J1', doctorId: 'd0' }

function request(over: Partial<ExchangeRequest>): ExchangeRequest {
  return {
    id: 'r1', kind: 'cession', mode: 'cantonade', status: 'ouverte',
    requesterId: 'd1', targetDoctorId: null, takerId: null,
    post: { id: 'a9', date: '2027-01-22', post: 'N1' }, targetPost: null, takenPost: null,
    createdAt: '2027-01-10T10:00:00Z', concludedAt: null, offers: [],
    ...over,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2027, 0, 15, 10, 0))
  auth.value = { doctor: martin, isAdmin: false }
  doctorsApi.listDoctors.mockResolvedValue(doctors)
  exchangesApi.listMyExchanges.mockResolvedValue([])
  exchangesApi.listOpenBroadcasts.mockResolvedValue([])
  exchangesApi.listConcludedExchanges.mockResolvedValue([])
  exchangesApi.listUpcomingPosts.mockResolvedValue([])
  notificationsApi.listNotifications.mockResolvedValue([])
  notificationsApi.markRead.mockResolvedValue(undefined)
  monthsApi.getMonth.mockResolvedValue({ status: 'publie', correctedAfterClose: false, closedAt: null })
  settingsApi.getSettings.mockResolvedValue(DEFAULT_SETTINGS)
})

afterEach(() => vi.useRealTimers())

describe('NewRequestDialog', () => {
  function renderDialog(list: Doctor[] = doctors) {
    return render(
      <NewRequestDialog assignment={mine} doctors={list} meId="d0" onClose={vi.fn()} onCreated={vi.fn()} />,
    )
  }

  it('collègues : un médecin occasionnel (avec login) y est, pas un médecin extérieur sans login', () => {
    const withLogin = (d: Doctor, over: Partial<Doctor>): Doctor => ({ ...d, ...over })
    renderDialog([
      ...doctors, // Dupont : extérieur, hasLogin non renseigné → exclu
      withLogin(doctor('o1', 'Occasionnel'), { isOccasional: true, hasLogin: true }),
      withLogin(doctor('x3', 'SansLogin', true), { hasLogin: false }),
    ])
    const colleague = screen.getByRole('combobox', { name: 'Collègue' })
    const options = within(colleague).getAllByRole('option').map((o) => o.textContent)
    expect(options).toEqual(['Choisir…', 'Bernard', 'Leroy', 'Occasionnel'])
  })

  it('n’affiche le choix du shift en retour que pour « Échanger » + « À un collègue »', async () => {
    exchangesApi.listUpcomingPosts.mockResolvedValue([{ id: 'b1', date: '2027-01-25', post: 'N2' }])
    renderDialog()
    const dialog = screen.getByRole('dialog', { name: 'Échanger ou céder' })
    expect(within(dialog).getByText(/Shift 1 jour, mercredi 20 janvier/)).toBeInTheDocument()

    // Collègues : ni soi-même, ni les extérieurs.
    const colleague = within(dialog).getByRole('combobox', { name: 'Collègue' })
    const options = within(colleague).getAllByRole('option').map((o) => o.textContent)
    expect(options).toEqual(['Choisir…', 'Bernard', 'Leroy'])

    await userEvent.selectOptions(colleague, 'd1')
    expect(exchangesApi.listUpcomingPosts).toHaveBeenCalledWith('d1')
    const back = await within(dialog).findByRole('combobox', { name: 'Son shift en retour' })
    expect(within(back).getByRole('option', { name: 'Shift 2 nuit, lundi 25 janvier' })).toBeInTheDocument()

    await userEvent.click(within(dialog).getByRole('radio', { name: 'Céder' }))
    expect(within(dialog).queryByRole('combobox', { name: 'Son shift en retour' })).not.toBeInTheDocument()

    await userEvent.click(within(dialog).getByRole('radio', { name: 'Échanger' }))
    expect(within(dialog).getByRole('combobox', { name: 'Son shift en retour' })).toBeInTheDocument()

    await userEvent.click(within(dialog).getByRole('radio', { name: 'À tous' }))
    expect(within(dialog).queryByRole('combobox', { name: 'Son shift en retour' })).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('combobox', { name: 'Collègue' })).not.toBeInTheDocument()
  })

  it('envoie un échange ciblé avec le shift demandé en retour', async () => {
    exchangesApi.listUpcomingPosts.mockResolvedValue([{ id: 'b1', date: '2027-01-25', post: 'N2' }])
    rpc.mockResolvedValue({ data: 'r9', error: null })
    renderDialog()
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Collègue' }), 'd1')
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Son shift en retour' }), 'b1')
    await userEvent.click(screen.getByRole('button', { name: 'Envoyer la demande' }))
    expect(rpc).toHaveBeenCalledWith('create_exchange_request', {
      p_assignment_id: 'a1',
      p_kind: 'echange',
      p_mode: 'cible',
      p_target_doctor_id: 'd1',
      p_target_assignment_id: 'b1',
    })
  })

  it('une cession à tous n’envoie ni collègue ni shift en retour', async () => {
    rpc.mockResolvedValue({ data: 'r9', error: null })
    renderDialog()
    await userEvent.click(screen.getByRole('radio', { name: 'Céder' }))
    await userEvent.click(screen.getByRole('radio', { name: 'À tous' }))
    await userEvent.click(screen.getByRole('button', { name: 'Envoyer la demande' }))
    expect(rpc).toHaveBeenCalledWith('create_exchange_request', {
      p_assignment_id: 'a1',
      p_kind: 'cession',
      p_mode: 'cantonade',
      p_target_doctor_id: null,
      p_target_assignment_id: null,
    })
  })
})

describe('ExchangesPage', () => {
  function renderPage() {
    return render(
      <MemoryRouter>
        <ExchangesPage />
      </MemoryRouter>,
    )
  }

  it('« Reprendre » une cession déjà reprise affiche « Ce shift a déjà été repris »', async () => {
    exchangesApi.listOpenBroadcasts.mockResolvedValue([request({})])
    rpc.mockResolvedValue({ data: null, error: { message: 'deja_reprise' } })
    renderPage()
    await userEvent.click(await screen.findByRole('tab', { name: 'Ouvertes à tous' }))
    expect(await screen.findByText(/Bernard cède son Shift 1 nuit, vendredi 22 janvier/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Reprendre' }))
    expect(rpc).toHaveBeenCalledWith('take_cession', { p_request_id: 'r1' })
    expect(await screen.findByRole('alert')).toHaveTextContent('Ce shift a déjà été repris')
  })

  it('« Reçues » : Accepter une demande devenue caduque explique pourquoi', async () => {
    exchangesApi.listMyExchanges.mockResolvedValue([
      request({
        kind: 'echange', mode: 'cible', targetDoctorId: 'd0',
        targetPost: { id: 'a1', date: '2027-01-20', post: 'J1' },
      }),
    ])
    rpc.mockResolvedValue({ data: null, error: { message: 'caduque' } })
    renderPage()
    expect(
      await screen.findByText(/Bernard vous propose son Shift 1 nuit, vendredi 22 janvier contre votre Shift 1 jour, mercredi 20 janvier/),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Refuser' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Accepter' }))
    expect(rpc).toHaveBeenCalledWith('respond_exchange_request', { p_request_id: 'r1', p_accept: true })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ce shift a changé entre-temps, la demande n’est plus valable',
    )
  })

  it('« Envoyées » : Retirer une demande ouverte ; Accepter une offre reçue à la cantonade', async () => {
    exchangesApi.listMyExchanges.mockResolvedValue([
      request({
        kind: 'echange', requesterId: 'd0', post: { id: 'a1', date: '2027-01-20', post: 'J1' },
        offers: [{ id: 'o1', offererId: 'd2', offered: { id: 'c1', date: '2027-01-27', post: 'J3' }, status: 'proposee' }],
      }),
    ])
    rpc.mockResolvedValue({ data: null, error: null })
    renderPage()
    await userEvent.click(await screen.findByRole('tab', { name: 'Envoyées' }))
    expect(await screen.findByText(/Leroy propose son X-shift, mercredi 27 janvier/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Accepter' }))
    expect(rpc).toHaveBeenCalledWith('choose_offer', { p_offer_id: 'o1' })
    await userEvent.click(screen.getByRole('button', { name: 'Retirer' }))
    expect(rpc).toHaveBeenCalledWith('withdraw_exchange_request', { p_request_id: 'r1' })
  })

  it('« Proposer un de mes shifts » sur un échange à tous', async () => {
    exchangesApi.listOpenBroadcasts.mockResolvedValue([request({ kind: 'echange' })])
    exchangesApi.listUpcomingPosts.mockResolvedValue([mine])
    rpc.mockResolvedValue({ data: 'o1', error: null })
    renderPage()
    await userEvent.click(await screen.findByRole('tab', { name: 'Ouvertes à tous' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Proposer un de mes shifts' }))
    expect(exchangesApi.listUpcomingPosts).toHaveBeenCalledWith('d0')
    await userEvent.click(await screen.findByRole('button', { name: 'Shift 1 jour, mercredi 20 janvier' }))
    expect(rpc).toHaveBeenCalledWith('offer_on_request', { p_request_id: 'r1', p_offered_assignment_id: 'a1' })
  })

  it('« Historique » n’apparaît pas pour un utilisateur', async () => {
    renderPage()
    await screen.findByRole('tab', { name: 'Reçues' })
    expect(screen.queryByRole('tab', { name: 'Historique' })).not.toBeInTheDocument()
  })

  it('un admin annule un échange conclu après confirmation ; « modifie_depuis » est expliqué', async () => {
    auth.value = { doctor: martin, isAdmin: true }
    exchangesApi.listConcludedExchanges.mockResolvedValue([
      request({ status: 'conclue', takerId: 'd2', concludedAt: '2027-01-12T09:00:00Z' }),
    ])
    rpc.mockResolvedValue({ data: null, error: { message: 'modifie_depuis' } })
    renderPage()
    await userEvent.click(await screen.findByRole('tab', { name: 'Historique' }))
    expect(await screen.findByText(/Bernard → Leroy : Shift 1 nuit, vendredi 22 janvier/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(rpc).not.toHaveBeenCalled()
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Annuler l’échange' }))
    expect(rpc).toHaveBeenCalledWith('admin_cancel_exchange', { p_request_id: 'r1' })
    expect(await screen.findByRole('alert')).toHaveTextContent('Les shifts ont été modifiés depuis, corrigez à la main')
  })
})

describe('Ruilen (néerlandais)', () => {
  function renderNl(ui: React.ReactNode) {
    localStorage.setItem('langue', 'nl')
    return render(
      <I18nProvider>
        <MemoryRouter>{ui}</MemoryRouter>
      </I18nProvider>,
    )
  }

  it('onglets, texte des aanvragen et erreur RPC traduite (« deja_reprise »)', async () => {
    auth.value = { doctor: martin, isAdmin: true }
    exchangesApi.listOpenBroadcasts.mockResolvedValue([request({})])
    rpc.mockResolvedValue({ data: null, error: { message: 'deja_reprise' } })
    renderNl(<ExchangesPage />)
    expect(screen.getByRole('heading', { name: 'Ruilen' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Ontvangen' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Verzonden' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Geschiedenis' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: 'Open aanvragen' }))
    expect(await screen.findByText('Bernard draagt Nachtshift 1, vrijdag 22 januari over')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Overnemen' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Deze shift is al overgenomen')
  })

  it('« Verzonden » : status, ontvangen aanbod, gerichte ruil en Intrekken', async () => {
    exchangesApi.listMyExchanges.mockResolvedValue([
      request({
        requesterId: 'd0', kind: 'echange', post: mine,
        offers: [{ id: 'o1', offererId: 'd2', offered: { id: 'c1', date: '2027-01-27', post: 'J3' }, status: 'proposee' }],
      }),
      request({
        id: 'r2', requesterId: 'd0', kind: 'echange', mode: 'cible', targetDoctorId: 'd1', post: mine,
        targetPost: { id: 'b1', date: '2027-01-25', post: 'N2' },
      }),
    ])
    renderNl(<ExchangesPage />)
    await userEvent.click(screen.getByRole('tab', { name: 'Verzonden' }))
    expect(await screen.findByText('Uw Dagshift 1, woensdag 20 januari, ruil voorgesteld aan iedereen')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Ontvangen aanbod' })).toHaveTextContent('Leroy biedt X-shift, woensdag 27 januari aan')
    expect(
      screen.getByText('Uw Dagshift 1, woensdag 20 januari in ruil voor de Nachtshift 2, maandag 25 januari van Bernard'),
    ).toBeInTheDocument()
    expect(screen.getAllByText('Wacht op antwoord')).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: 'Intrekken' })).toHaveLength(2)
  })

  it('nieuwe aanvraag : Ruil / Overdracht, Gerichte aanvraag / Open aanvraag', async () => {
    renderNl(<NewRequestDialog assignment={mine} doctors={doctors} meId="d0" onClose={vi.fn()} onCreated={vi.fn()} />)
    const dialog = screen.getByRole('dialog', { name: 'Ruilen of overdragen' })
    expect(within(dialog).getByText('Mijn shift: Dagshift 1, woensdag 20 januari')).toBeInTheDocument()
    expect(within(dialog).getByRole('radio', { name: 'Ruil' })).toBeChecked()
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Overdracht' }))
    expect(within(dialog).getByRole('group', { name: 'Ontvanger' })).toBeInTheDocument()
    const colleague = within(dialog).getByRole('combobox', { name: 'Collega' })
    expect(within(colleague).getAllByRole('option')[0]).toHaveTextContent('Kies…')
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Open aanvraag' }))
    expect(within(dialog).getByText(/wie de shift als eerste overneemt/)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Aanvraag verzenden' })).toBeEnabled()
  })
})

describe('api échanges', () => {
  it('traduit les erreurs de la base à partir de leur code, en français et en néerlandais', () => {
    const fr = (m: string) => translate('fr', exchangeErrorKey(m))
    const nl = (m: string) => translate('nl', exchangeErrorKey(m))
    expect(fr('caduque')).toBe('Ce shift a changé entre-temps, la demande n’est plus valable')
    expect(fr('deja_reprise')).toBe('Ce shift a déjà été repris')
    expect(fr('modifie_depuis')).toBe('Les shifts ont été modifiés depuis, corrigez à la main')
    expect(fr('offre_indisponible')).toBe('Cette offre n’est plus disponible')
    expect(fr('Ce poste est déjà passé')).toBe('Ce shift est déjà passé')
    expect(nl('caduque')).toBe('Deze shift is intussen gewijzigd: de aanvraag is vervallen')
    expect(nl('deja_reprise')).toBe('Deze shift is al overgenomen')
    expect(nl('modifie_depuis')).toBe('De shifts zijn sindsdien gewijzigd: corrigeer ze manueel')
    expect(nl('offre_indisponible')).toBe('Dit aanbod is niet meer beschikbaar')
    expect(fr('')).toBe('Opération impossible pour le moment. Réessayez.')
    expect(nl('message inconnu')).toBe('Deze bewerking is momenteel niet mogelijk. Probeer opnieuw.')
    // Une clé héritée de Object.prototype n'est pas un code d'erreur.
    expect(exchangeErrorKey('toString')).toBe('exchanges.error.generic')
    expect(exchangeErrorKey('constructor')).toBe('exchanges.error.generic')
  })

  it('chaque refus des fonctions d’échange (migration 0002) a sa traduction', () => {
    const sql = readFileSync('supabase/migrations/0002_echanges.sql', 'utf8')
    const raised = [...new Set([...sql.matchAll(/raise exception '([^']+)'/g)].map((m) => m[1]))]
    // Contrôles de cohérence que l'interface ne peut pas déclencher : message générique.
    const internal = [
      'Type de demande invalide',
      'Mode de demande invalide',
      'Une demande à la cantonade ne vise personne',
      'Médecin sollicité manquant',
      'Poste demandé en retour manquant',
      'Une cession ne demande pas de poste en retour',
      'Réponse manquante',
    ]
    expect(raised.length).toBeGreaterThan(20)
    for (const message of raised) {
      if (internal.includes(message)) expect(exchangeErrorKey(message), message).toBe('exchanges.error.generic')
      else expect(exchangeErrorKey(message), message).not.toBe('exchanges.error.generic')
    }
  })

  it('ne garde les demandes ouvertes que si le mois de leur poste est publié', () => {
    const published = new Set(['2027-1'])
    const open = request({ id: 'r1' })
    const preparation = request({ id: 'r2', post: { id: 'a8', date: '2027-02-03', post: 'J1' } })
    const hidden = request({ id: 'r3', post: null })
    const closed = request({ id: 'r4', status: 'refusee', post: { id: 'a7', date: '2027-02-03', post: 'J1' } })
    expect(onlyPublished([open, preparation, hidden, closed], published).map((r) => r.id)).toEqual(['r1', 'r4'])
  })
})

describe('pastilles des onglets', () => {
  function renderShell(path = '/planning') {
    return render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/planning" element={<p>Écran planning</p>} />
            <Route path="/echanges" element={<p>Écran échanges</p>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )
  }

  it('deux demandes reçues non lues → pastille « 2 » sur Échanges, qui disparaît à l’ouverture', async () => {
    notificationsApi.listNotifications.mockResolvedValue([
      { id: 'n1', kind: 'echange_demande', message: 'm1', link: '/echanges', createdAt: '2027-01-15T08:00:00Z', readAt: null },
      { id: 'n2', kind: 'echange_demande', message: 'm2', link: '/echanges', createdAt: '2027-01-15T09:00:00Z', readAt: null },
    ])
    renderShell()
    const tab = screen.getByRole('link', { name: /Échanges/ })
    expect(await within(tab).findByText('2 à traiter')).toBeInTheDocument()
    expect(within(tab).getByText('2')).toHaveAttribute('aria-hidden', 'true')
    expect(within(screen.getByRole('link', { name: /Mes congés/ })).queryByText(/à traiter/)).toBeNull()

    notificationsApi.listNotifications.mockResolvedValue([])
    await userEvent.click(tab)
    expect(await screen.findByText('Écran échanges')).toBeInTheDocument()
    await waitFor(() => expect(within(tab).queryByText(/à traiter/)).toBeNull())
    expect(notificationsApi.markRead).toHaveBeenCalledWith(['echange_demande'])
  })

  it('les notifications de congés vont sur « Mes congés »', async () => {
    notificationsApi.listNotifications.mockResolvedValue([
      { id: 'n1', kind: 'conge_decision', message: 'm', link: null, createdAt: '2027-01-15T08:00:00Z', readAt: null },
      { id: 'n2', kind: 'campagne_ouverte', message: 'm', link: null, createdAt: '2027-01-15T08:00:00Z', readAt: null },
    ])
    renderShell()
    const tab = screen.getByRole('link', { name: /Mes congés/ })
    expect(await within(tab).findByText('2 à traiter')).toBeInTheDocument()
  })

  it('un mois publié met une pastille sur Planning, lue à l’ouverture de Planning', async () => {
    notificationsApi.listNotifications.mockResolvedValue([
      { id: 'n1', kind: 'mois_publie', message: 'Le planning de 02/2027 est publié', link: '/planning', createdAt: '2027-01-15T08:00:00Z', readAt: null },
    ])
    renderShell('/echanges')
    const tab = screen.getByRole('link', { name: /Planning/ })
    expect(await within(tab).findByText('1 à traiter')).toBeInTheDocument()
    expect(notificationsApi.markRead).not.toHaveBeenCalled()

    notificationsApi.listNotifications.mockResolvedValue([])
    await userEvent.click(tab)
    expect(await screen.findByText('Écran planning')).toBeInTheDocument()
    await waitFor(() => expect(within(tab).queryByText(/à traiter/)).toBeNull())
    expect(notificationsApi.markRead).toHaveBeenCalledWith(['mois_publie'])
  })
})

describe('Planning → « Échanger / Céder »', () => {
  const assignments: Assignment[] = [
    { id: 'p1', date: '2027-01-05', post: 'J1', doctorId: 'd0' },
    mine,
    { id: 'p3', date: '2027-01-21', post: 'N1', doctorId: 'd1' },
  ]

  function renderPlanning() {
    return render(
      <MemoryRouter>
        <PlanningPage />
      </MemoryRouter>,
    )
  }

  const myCell = async () => {
    await screen.findByRole('heading', { name: 'Janvier 2027' })
    return within(screen.getByRole('row', { name: 'mercredi 20 janvier' })).getByRole('button', { name: 'Shift 1 jour : Martin' })
  }

  it('toucher un de ses postes à venir d’un mois publié ouvre tout de suite la bulle, sans bouton intermédiaire', async () => {
    planningApi.getAssignments.mockResolvedValue(assignments)
    renderPlanning()
    await userEvent.click(await myCell())
    const bubble = screen.getByRole('dialog', { name: 'Échanger ou céder' })
    expect(within(bubble).getByText(/Shift 1 jour, mercredi 20 janvier/)).toBeInTheDocument()
    expect(within(bubble).getByRole('radio', { name: 'Échanger' })).toBeChecked()
    expect(within(bubble).getByRole('button', { name: 'Envoyer la demande' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Échanger / Céder' })).not.toBeInTheDocument()
    expect(bubble).toHaveFocus()
  })

  it('la bulle se ferme par ✕, en touchant à côté ou par Échap, et le focus revient sur la case', async () => {
    planningApi.getAssignments.mockResolvedValue(assignments)
    renderPlanning()
    const cell = await myCell()
    await userEvent.click(cell)
    await userEvent.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(cell).toHaveFocus()

    await userEvent.click(cell)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(cell).toHaveFocus()

    await userEvent.click(cell)
    await userEvent.click(screen.getByRole('heading', { name: 'Janvier 2027' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('l’envoi réussi affiche « Demande envoyée ✓ » dans la bulle, puis la ferme', async () => {
    planningApi.getAssignments.mockResolvedValue(assignments)
    rpc.mockResolvedValue({ data: 'r9', error: null })
    renderPlanning()
    await userEvent.click(await myCell())
    const bubble = screen.getByRole('dialog')
    await userEvent.click(within(bubble).getByRole('radio', { name: 'Céder' }))
    await userEvent.click(within(bubble).getByRole('radio', { name: 'À tous' }))
    await userEvent.click(within(bubble).getByRole('button', { name: 'Envoyer la demande' }))
    expect(rpc).toHaveBeenCalledWith('create_exchange_request', expect.objectContaining({ p_assignment_id: 'a1' }))
    expect(await within(screen.getByRole('dialog')).findByRole('status')).toHaveTextContent('Demande envoyée ✓')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), { timeout: 3500 })
  })

  it('un poste passé d’un mois publié : la bulle ne propose que « Donner des heures » ; pas de bulle chez un autre', async () => {
    planningApi.getAssignments.mockResolvedValue(assignments)
    rpc.mockResolvedValue({ data: 'g1', error: null })
    renderPlanning()
    await screen.findByRole('heading', { name: 'Janvier 2027' })
    await userEvent.click(
      within(screen.getByRole('row', { name: 'mardi 5 janvier' })).getByRole('button', { name: 'Shift 1 jour : Martin' }),
    )
    const bubble = screen.getByRole('dialog', { name: 'Donner des heures' })
    expect(within(bubble).getByText(/Shift 1 jour, mardi 5 janvier/)).toBeInTheDocument()
    expect(within(bubble).queryByRole('radio')).not.toBeInTheDocument()
    expect(within(bubble).queryByText('Échanger')).not.toBeInTheDocument()
    expect(within(bubble).queryByText('Céder')).not.toBeInTheDocument()
    await userEvent.selectOptions(within(bubble).getByRole('combobox', { name: 'Collègue' }), 'd1')
    await userEvent.click(within(bubble).getByRole('button', { name: 'Envoyer le don' }))
    expect(rpc).toHaveBeenCalledWith('create_hour_gift', expect.objectContaining({ p_receiver_id: 'd1' }))
    expect(rpc).not.toHaveBeenCalledWith('create_exchange_request', expect.anything())

    await userEvent.keyboard('{Escape}')
    await userEvent.click(
      within(screen.getByRole('row', { name: 'jeudi 21 janvier' })).getByRole('button', { name: 'Shift 1 nuit : Bernard' }),
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('un poste à venir garde Échanger / Céder / Donner ; un mois clôturé : pas de bulle, même passé', async () => {
    planningApi.getAssignments.mockResolvedValue(assignments)
    const { unmount } = renderPlanning()
    await userEvent.click(await myCell())
    const bubble = screen.getByRole('dialog', { name: 'Échanger ou céder' })
    for (const name of ['Échanger', 'Céder', 'Donner des heures']) {
      expect(within(bubble).getByRole('radio', { name })).toBeInTheDocument()
    }
    unmount()

    monthsApi.getMonth.mockResolvedValue({ status: 'cloture', correctedAfterClose: false, closedAt: null })
    renderPlanning()
    await screen.findByText('Clôturé')
    await userEvent.click(
      within(screen.getByRole('row', { name: 'mercredi 20 janvier' })).getByRole('button', { name: 'Shift 1 jour : Martin' }),
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await userEvent.click(
      within(screen.getByRole('row', { name: 'mardi 5 janvier' })).getByRole('button', { name: 'Shift 1 jour : Martin' }),
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
