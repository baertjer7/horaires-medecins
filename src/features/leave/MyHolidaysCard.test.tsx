import { render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '../../domain/types'
import type { Assignment, Doctor, PostCode } from '../../domain/types'
import { I18nProvider } from '../../i18n'
import MyHolidaysCard, { RangeAdvice, useMyHolidays } from './MyHolidaysCard'

function Card() {
  return <MyHolidaysCard state={useMyHolidays()} />
}

const doctorsApi = vi.hoisted(() => ({ listDoctors: vi.fn() }))
const settingsApi = vi.hoisted(() => ({ getSettings: vi.fn() }))
const monthsApi = vi.hoisted(() => ({ getPublishedMonths: vi.fn() }))
const planningApi = vi.hoisted(() => ({ getAssignments: vi.fn(), getAssignmentsOnDates: vi.fn() }))
const auth = vi.hoisted(() => ({ value: { doctor: null as unknown } }))
vi.mock('../../lib/api/doctors', () => doctorsApi)
vi.mock('../../lib/api/settings', () => settingsApi)
vi.mock('../../lib/api/months', () => monthsApi)
vi.mock('../../lib/api/planning', () => planningApi)
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => auth.value }))

const doc = (id: string, name: string, over: Partial<Doctor> = {}): Doctor => ({
  id, displayName: name, shortName: name, color: '1', role: 'utilisateur',
  isExternal: false, isOccasional: false, fixedDays: false, startDate: '2020-01-01', endDate: null, ...over,
})
const me = doc('me', 'Lambert')
const doctors = [me, doc('b', 'Bernard'), doc('c', 'Dubois'), doc('z', 'Zoé', { isOccasional: true })]
let n = 0
const asg = (date: string, post: PostCode, doctorId: string): Assignment => ({ id: `a${n++}`, date, post, doctorId })

const list = [
  asg('2027-01-01', 'J1', 'me'), asg('2027-01-01', 'N1', 'me'), // Or, fait : 1,5 + 1,5 points (12 h chacun)
  asg('2027-05-06', 'N2', 'me'), // Ascension (Argent), prévu : nuit = 1
  asg('2026-12-25', 'J1', 'me'), // Noël dernier (12 mois : 1,5 point)
  asg('2026-07-21', 'J1', 'b') /* Argent 12 h : 1 point */, asg('2027-02-14', 'J1', 'c'),
  asg('2027-11-11', 'J1', 'z'), // hors stats
]

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-03-15T10:00:00') })
  auth.value = { doctor: me }
  doctorsApi.listDoctors.mockResolvedValue(doctors)
  settingsApi.getSettings.mockResolvedValue({ ...DEFAULT_SETTINGS, statsStart: '2020-01-01' })
  monthsApi.getPublishedMonths.mockResolvedValue(new Set(['2026-07', '2026-12', '2027-01', '2027-02', '2027-03', '2027-05']))
  planningApi.getAssignments.mockResolvedValue(list)
  planningApi.getAssignmentsOnDates.mockResolvedValue([asg('2024-12-24', 'N1', 'me')])
})
afterEach(() => {
  vi.useRealTimers()
  localStorage.clear()
})

const renderCard = (lang: 'fr' | 'nl' = 'fr') => {
  localStorage.setItem('langue', lang)
  return render(<I18nProvider><Card /></I18nProvider>)
}

const heading = () => screen.findByRole('heading', { name: 'Avant de poser vos congés' })
const rowOf = (card: HTMLElement, name: RegExp) => within(card).getAllByRole('listitem').find((li) => name.test(li.textContent ?? ''))!

describe('carte « Avant de poser vos congés »', () => {
  it('quatre lignes, deux verdicts seulement : possible ou plutôt votre tour', async () => {
    renderCard()
    const card = (await heading()).closest('section')!
    // A a fait Noël 2026 et le Nouvel An 2027 (les collègues jamais), et plus de fériés que la moyenne.
    expect(rowOf(card, /^Noël \(24-25\/12\)/)).toHaveTextContent('✓ possible')
    expect(rowOf(card, /^Nouvel An/)).toHaveTextContent('✓ possible')
    expect(rowOf(card, /^Autres fériés/)).toHaveTextContent('✓ possible')
  })

  it('« Pourquoi ? » : une phrase par ligne, sans point ni médaille', async () => {
    renderCard()
    const card = (await heading()).closest('section')!
    expect(within(card).getByText('Pourquoi ?')).toBeInTheDocument()
    expect(card).toHaveTextContent('Noël : vous l’avez fait la dernière fois (2026).')
    expect(card).toHaveTextContent('Nouvel An : vous l’avez fait la dernière fois (2027).')
    expect(card).toHaveTextContent('Autres fériés : vous en avez fait autant ou plus que la moyenne.')
    expect(card).toHaveTextContent(/Vos shifts sont/)
    expect(card).not.toHaveTextContent(/points|Or|Argent|Bronze/)
    for (const name of ['Bernard', 'Dubois', 'Zoé']) expect(card).not.toHaveTextContent(name)
  })

  it('longs week-ends : une ligne et sa phrase', async () => {
    // Lundi de Pâques 2027 : nuits du vendredi, samedi, dimanche, lundi, tout pris par Dubois sauf une case de Bernard.
    const block: Assignment[] = []
    for (const [d, posts] of [
      ['2027-03-26', ['N1', 'N2']], ['2027-03-27', ['J1', 'J2', 'J3', 'N1', 'N2']],
      ['2027-03-28', ['J1', 'J2', 'J3', 'N1', 'N2']], ['2027-03-29', ['J1', 'J2', 'J3', 'N1', 'N2']],
    ] as [string, PostCode[]][]) for (const p of posts) block.push(asg(d, p, d === '2027-03-27' && p === 'J1' ? 'b' : 'c'))
    planningApi.getAssignments.mockResolvedValue([...list, ...block])
    renderCard()
    const card = (await heading()).closest('section')!
    // Moi 1 libre, moyenne 1/3 : écart < 1 → possible.
    expect(rowOf(card, /^Longs week-ends/)).toHaveTextContent('✓ possible')
    expect(card).toHaveTextContent('Longs week-ends libres sur 12 mois : 1 (moyenne : 0,3).')
  })

  it('pas de ligne « Longs week-ends » sans bloc entièrement planifié', async () => {
    renderCard()
    const card = (await heading()).closest('section')!
    expect(card).not.toHaveTextContent('Longs week-ends')
  })

  it('jamais fait Noël ni Nouvel An : plutôt votre tour', async () => {
    planningApi.getAssignments.mockResolvedValue([asg('2027-02-14', 'J1', 'c')])
    planningApi.getAssignmentsOnDates.mockResolvedValue([])
    renderCard()
    const card = (await heading()).closest('section')!
    expect(rowOf(card, /^Noël/)).toHaveTextContent('! plutôt votre tour')
    expect(card).toHaveTextContent('Noël : vous ne l’avez jamais fait, c’est votre tour.')
  })

  it('déjà planifié pour la saison à venir : « déjà prévu »', async () => {
    planningApi.getAssignments.mockResolvedValue([...list, asg('2027-12-25', 'J1', 'me')])
    monthsApi.getPublishedMonths.mockResolvedValue(new Set(['2026-07', '2026-12', '2027-01', '2027-12']))
    renderCard()
    const card = (await heading()).closest('section')!
    expect(rowOf(card, /^Noël/)).toHaveTextContent('déjà prévu')
    expect(card).toHaveTextContent('Noël : vous y travaillez déjà cette année.')
  })

  it('pas de carte pour un médecin occasionnel ou extérieur, ni sans médecin', () => {
    auth.value = { doctor: doc('z', 'Zoé', { isOccasional: true }) }
    const { container } = renderCard()
    expect(container).toBeEmptyDOMElement()
    expect(doctorsApi.listDoctors).not.toHaveBeenCalled()
  })

  it('en néerlandais', async () => {
    renderCard('nl')
    const card = (await screen.findByRole('heading', { name: 'Voordat u verlof aanvraagt' })).closest('section')!
    expect(card).toHaveTextContent('✓ mogelijk')
    expect(card).toHaveTextContent('Waarom?')
    expect(card).toHaveTextContent('Kerstmis: u deed het de vorige keer (2026).')
  })

  it('une erreur de chargement ne casse pas la page', async () => {
    planningApi.getAssignments.mockRejectedValue(new Error('x'))
    renderCard()
    expect(await screen.findByText('Impossible de charger vos fériés. Réessayez.')).toBeInTheDocument()
  })
})

describe('aide au moment de poser un congé', () => {
  function Range({ start, end }: { start: string; end: string }) {
    return <RangeAdvice state={useMyHolidays()} start={start} end={end} />
  }
  it('des dates qui touchent Noël : la ligne de verdict de Noël', async () => {
    localStorage.setItem('langue', 'fr')
    render(<I18nProvider><Range start="2027-12-23" end="2027-12-26" /></I18nProvider>)
    const item = await screen.findByText(/Noël \(24-25\/12\)/)
    expect(item.closest('li')).toHaveTextContent('Noël (24-25/12) · ✓ possible')
    expect(screen.getByText('Ces dates touchent :')).toBeInTheDocument()
  })
  it('des dates qui ne touchent rien : rien', async () => {
    localStorage.setItem('langue', 'fr')
    const { container } = render(<I18nProvider><Range start="2027-06-07" end="2027-06-11" /></I18nProvider>)
    await new Promise((r) => setTimeout(r, 50))
    expect(container).toBeEmptyDOMElement()
  })
})
