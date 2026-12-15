import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { giftErrorKey } from '../../lib/api/gifts'
import type { HourGift } from '../../domain/gifts'
import type { Assignment, Doctor } from '../../domain/types'
import { I18nProvider, translate } from '../../i18n'
import MonthGrid from '../planning/MonthGrid'
import ExchangesPage from './ExchangesPage'
import NewRequestDialog from './NewRequestDialog'
import NewRequestForm from './NewRequestForm'

const rpc = vi.hoisted(() => vi.fn())
const exchangesApi = vi.hoisted(() => ({
  listMyExchanges: vi.fn(),
  listOpenBroadcasts: vi.fn(),
  listConcludedExchanges: vi.fn(),
  listUpcomingPosts: vi.fn(),
}))
const giftsApi = vi.hoisted(() => ({ listGifts: vi.fn() }))
const doctorsApi = vi.hoisted(() => ({ listDoctors: vi.fn() }))
const auth = vi.hoisted(() => ({ value: { doctor: null as unknown, isAdmin: false } }))

vi.mock('../../lib/supabase', () => ({ supabase: { rpc } }))
vi.mock('../../lib/api/exchanges', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api/exchanges')>()),
  ...exchangesApi,
}))
vi.mock('../../lib/api/gifts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api/gifts')>()),
  ...giftsApi,
}))
vi.mock('../../lib/api/doctors', () => doctorsApi)
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => auth.value }))

function doctor(id: string, shortName: string, over: Partial<Doctor> = {}): Doctor {
  return {
    id, displayName: `Dr ${shortName}`, shortName, color: '3', role: 'utilisateur',
    isExternal: false, isOccasional: false, fixedDays: false, startDate: '2020-01-01', endDate: null, ...over,
  }
}

const martin = doctor('d0', 'Martin')
const bernard = doctor('d1', 'Bernard')
const leroy = doctor('d2', 'Leroy')
const aubry = doctor('d3', 'Aubry')
const dupont = doctor('x1', 'Dupont', { isExternal: true })
const doctors = [martin, bernard, leroy, aubry, dupont]

const mine: Assignment = { id: 'a1', date: '2027-01-20', post: 'J1', doctorId: 'd0' }
// Leroy a la nuit N1 de la veille : il passe en tête, avant Aubry et Bernard.
const neighbours: Assignment[] = [mine, { id: 'a0', date: '2027-01-19', post: 'N1', doctorId: 'd2' }]

function gift(over: Partial<HourGift>): HourGift {
  return {
    id: 'g1', assignmentId: 'a1', date: '2027-01-20', post: 'J1', giverId: 'd1', receiverId: 'd0', hours: 2,
    status: 'en_attente', createdAt: '2027-01-10T10:00:00Z', decidedAt: null, ...over,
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
  giftsApi.listGifts.mockResolvedValue([])
})

afterEach(() => vi.useRealTimers())

describe('« Donner des heures » dans la bulle', () => {
  function renderDialog(onCreated = vi.fn()) {
    return render(
      <I18nProvider>
        <NewRequestDialog assignment={mine} doctors={doctors} meId="d0" onClose={vi.fn()} onCreated={onCreated} />
      </I18nProvider>,
    )
  }

  it('le choix cache le destinataire et le shift en retour ; collègues avec login, voisins d’abord', async () => {
    renderDialog()
    await userEvent.click(screen.getByRole('radio', { name: 'Donner des heures' }))
    expect(screen.queryByRole('radio', { name: 'À tous' })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Son shift en retour' })).not.toBeInTheDocument()
    const colleague = screen.getByRole('combobox', { name: 'Collègue' })
    expect(within(colleague).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Choisir…', 'Aubry', 'Bernard', 'Leroy', // sans voisins fournis : ordre alphabétique
    ])
  })

  it('avec le planning : les titulaires des shifts voisins en tête, puis les autres par ordre alphabétique', async () => {
    render(
      <I18nProvider>
        <NewRequestForm
          assignment={mine}
          doctors={doctors}
          meId="d0"
          neighbours={neighbours}
          titleId="t"
          onClose={vi.fn()}
          onCreated={vi.fn()}
        />
      </I18nProvider>,
    )
    await userEvent.click(screen.getByRole('radio', { name: 'Donner des heures' }))
    const colleague = screen.getByRole('combobox', { name: 'Collègue' })
    const groups = within(colleague).getAllByRole('group')
    expect(groups.map((g) => g.getAttribute('label'))).toEqual(['Shifts voisins', 'Autres collègues'])
    expect(within(groups[0]).getAllByRole('option').map((o) => o.textContent)).toEqual(['Leroy'])
    expect(within(groups[1]).getAllByRole('option').map((o) => o.textContent)).toEqual(['Aubry', 'Bernard'])
  })

  it('stepper : pas de 0,5 h, minimum 0,5 h, maximum la durée du shift ; envoi', async () => {
    rpc.mockResolvedValue({ data: 'g9', error: null })
    const onCreated = vi.fn()
    renderDialog(onCreated)
    await userEvent.click(screen.getByRole('radio', { name: 'Donner des heures' }))
    const less = screen.getByRole('button', { name: 'Retirer une demi-heure' })
    const more = screen.getByRole('button', { name: 'Ajouter une demi-heure' })
    expect(screen.getByRole('status')).toHaveTextContent('1 h')
    await userEvent.click(less)
    expect(screen.getByRole('status')).toHaveTextContent('0,5 h')
    expect(less).toBeDisabled()
    for (let i = 0; i < 30; i++) await userEvent.click(more)
    expect(screen.getByRole('status')).toHaveTextContent('12 h') // J1 : 12 h
    expect(more).toBeDisabled()
    await userEvent.click(less)
    expect(screen.getByRole('status')).toHaveTextContent('11,5 h')

    const send = screen.getByRole('button', { name: 'Envoyer le don' })
    expect(send).toBeDisabled()
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Collègue' }), 'd1')
    await userEvent.click(send)
    expect(rpc).toHaveBeenCalledWith('create_hour_gift', { p_assignment_id: 'a1', p_receiver_id: 'd1', p_hours: 11.5 })
    expect(onCreated).toHaveBeenCalled()
  })

  it('une erreur de la base s’affiche traduite', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'Plus que la durée du shift' } })
    renderDialog()
    await userEvent.click(screen.getByRole('radio', { name: 'Donner des heures' }))
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Collègue' }), 'd1')
    await userEvent.click(screen.getByRole('button', { name: 'Envoyer le don' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Plus que la durée du shift')
  })
})

describe('traduction des erreurs', () => {
  it('messages propres aux dons, puis ceux des échanges, puis le générique', () => {
    expect(giftErrorKey('Seul le receveur peut répondre')).toBe('gifts.error.onlyReceiver')
    expect(giftErrorKey('Ce poste est déjà passé')).toBe('exchanges.error.past')
    expect(giftErrorKey('autre chose')).toBe('exchanges.error.generic')
    expect(translate('nl', giftErrorKey('Nombre d’heures invalide'))).toMatch(/Ongeldig/)
  })
})

describe('ExchangesPage : dons d’heures', () => {
  function renderPage() {
    return render(
      <I18nProvider>
        <MemoryRouter>
          <ExchangesPage />
        </MemoryRouter>
      </I18nProvider>,
    )
  }

  it('« Reçues » : le receveur accepte ou refuse un don en attente', async () => {
    giftsApi.listGifts.mockResolvedValue([gift({})])
    rpc.mockResolvedValue({ data: null, error: null })
    renderPage()
    expect(await screen.findByText(/Bernard vous donne 2 h pour son Shift 1 jour, mercredi 20 janvier/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Accepter' }))
    expect(rpc).toHaveBeenCalledWith('respond_hour_gift', { p_gift_id: 'g1', p_accept: true })
    await userEvent.click(screen.getByRole('button', { name: 'Refuser' }))
    expect(rpc).toHaveBeenCalledWith('respond_hour_gift', { p_gift_id: 'g1', p_accept: false })
  })

  it('« Envoyées » : le donneur retire un don en attente, pas un don accepté', async () => {
    giftsApi.listGifts.mockResolvedValue([
      gift({ id: 'g1', giverId: 'd0', receiverId: 'd1', hours: 1.5 }),
      gift({ id: 'g2', giverId: 'd0', receiverId: 'd2', status: 'acceptee' }),
    ])
    rpc.mockResolvedValue({ data: null, error: null })
    renderPage()
    await userEvent.click(await screen.findByRole('tab', { name: 'Envoyées' }))
    expect(await screen.findByText(/Vous donnez 1,5 h à Bernard pour votre Shift 1 jour/)).toBeInTheDocument()
    expect(screen.getByText('Acceptée')).toBeInTheDocument()
    const withdraw = screen.getAllByRole('button', { name: 'Retirer' })
    expect(withdraw).toHaveLength(1)
    await userEvent.click(withdraw[0])
    expect(rpc).toHaveBeenCalledWith('cancel_hour_gift', { p_gift_id: 'g1' })
  })

  it('un médecin sans don ni demande voit l’état vide', async () => {
    renderPage()
    expect(await screen.findByText('Aucune demande reçue.')).toBeInTheDocument()
  })

  it('admin : « Historique » liste tous les dons et annule un don accepté après confirmation', async () => {
    auth.value = { doctor: { ...martin, role: 'admin1' }, isAdmin: true }
    giftsApi.listGifts.mockResolvedValue([
      gift({ id: 'g1', giverId: 'd1', receiverId: 'd2', status: 'acceptee' }),
      gift({ id: 'g2', giverId: 'd2', receiverId: 'd3', status: 'refusee' }),
    ])
    rpc.mockResolvedValue({ data: null, error: null })
    renderPage()
    await userEvent.click(await screen.findByRole('tab', { name: 'Historique' }))
    expect(await screen.findByText(/Bernard → Leroy : 2 h/)).toBeInTheDocument()
    expect(screen.getByText(/Leroy → Aubry : 2 h/)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Annuler' })).toHaveLength(1) // pas pour le don refusé
    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    const confirm = screen.getByRole('alertdialog', { name: 'Annuler ce don d’heures' })
    await userEvent.click(within(confirm).getByRole('button', { name: 'Annuler le don' }))
    expect(rpc).toHaveBeenCalledWith('cancel_hour_gift', { p_gift_id: 'g1' })
  })
})

describe('mention sur la case du planning', () => {
  const planning: Assignment[] = [
    { id: 'a1', date: '2027-01-20', post: 'J1', doctorId: 'd0' },
    { id: 'a2', date: '2027-01-21', post: 'J1', doctorId: 'd1' },
    { id: 'a3', date: '2027-01-22', post: 'J1', doctorId: 'd1' },
  ]
  const gifts: HourGift[] = [
    gift({ id: 'g1', status: 'acceptee', giverId: 'd0', receiverId: 'd1', date: '2027-01-20', post: 'J1', hours: 2 }),
    gift({ id: 'g2', status: 'acceptee', giverId: 'd1', receiverId: 'd0', date: '2027-01-21', post: 'J1', hours: 1.5 }),
    gift({ id: 'g3', status: 'en_attente', giverId: 'd1', receiverId: 'd0', date: '2027-01-22', post: 'J1', hours: 1 }),
    gift({ id: 'g4', status: 'acceptee', giverId: 'd1', receiverId: 'd2', date: '2027-01-21', post: 'J1', hours: 3 }),
  ]

  function renderGrid(meId: string | null) {
    return render(
      <I18nProvider>
        <MonthGrid year={2027} month={1} assignments={planning} doctors={doctors} gifts={gifts} meId={meId} />
      </I18nProvider>,
    )
  }

  it('donneur : « −2 h » ; receveur : « +1,5 h » ; les dons en attente et ceux des autres ne s’affichent pas', () => {
    const { container } = renderGrid('d0')
    const marks = [...container.querySelectorAll('[data-gift]')]
    expect(marks.map((m) => [m.getAttribute('data-gift'), m.textContent])).toEqual([
      ['given', '−2\u00a0h'],
      ['received', '+1,5\u00a0h'],
    ])
    expect(screen.getByRole('button', { name: /Shift 1 jour : Martin · vous avez donné 2\sh/ })).toBeInTheDocument()
  })

  it('un tiers ne voit rien', () => {
    const { container } = renderGrid('d3')
    expect(container.querySelectorAll('[data-gift]')).toHaveLength(0)
  })
})
