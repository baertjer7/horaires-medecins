import { render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '../../domain/types'
import type { Assignment, Doctor, PostCode } from '../../domain/types'
import { I18nProvider } from '../../i18n'
import MyHolidaysCard from './MyHolidaysCard'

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
  asg('2027-05-06', 'N2', 'me'), // Ascension (Argent), prévu : 2 × 11 h / 24 ≈ 0,9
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
  return render(<I18nProvider><MyHolidaysCard /></I18nProvider>)
}

describe('carte « Mes fériés »', () => {
  it('liste de l’année : médaille, statut fait / prévu / —, jour-nuit-X', async () => {
    renderCard()
    const card = (await screen.findByRole('heading', { name: 'Mes fériés 2027' })).closest('section')!
    const row = (name: RegExp) => within(card).getAllByRole('listitem').find((li) => name.test(li.textContent ?? ''))!
    expect(row(/Jour de l.An/)).toHaveTextContent('✓ fait · jour, nuit')
    expect(row(/Jour de l.An/)).toHaveTextContent('Or')
    expect(row(/Ascension/)).toHaveTextContent('prévu · nuit')
    expect(row(/Ascension/)).toHaveTextContent('Argent')
    expect(row(/Toussaint/)).toHaveTextContent('—')
    expect(within(card).getByText('3,9 points cette année, shifts prévus compris')).toBeInTheDocument()
  })

  it('réveillon : Argent le jour, Or la nuit ; points au prorata des heures (X de 9 h inclus)', async () => {
    planningApi.getAssignments.mockResolvedValue([
      asg('2027-12-24', 'J1', 'me'), asg('2027-12-24', 'N1', 'me'), asg('2027-12-31', 'J3', 'me'),
    ])
    monthsApi.getPublishedMonths.mockResolvedValue(new Set(['2027-12']))
    renderCard()
    const card = (await screen.findByRole('heading', { name: 'Mes fériés 2027' })).closest('section')!
    const row = within(card).getAllByRole('listitem').find((li) => /Réveillon de Noël/.test(li.textContent ?? ''))!
    expect(row).toHaveTextContent('Argent le jour, Or la nuit')
    // 24/12 : 12 h Argent = 1 ; nuit de 13 h Or = 1,625 ; 31/12 X 9 h Argent = 0,75 → 3,375
    expect(within(card).getByText('3,4 points cette année, shifts prévus compris')).toBeInTheDocument()
    // un shift par médaille : 2 Argent (jour, X), 1 Or (nuit)
    expect(card).toHaveTextContent(/Or\s*1.*Argent\s*2/)
  })

  it('part sur 12 mois, mot, remerciement, dernier Noël / Nouvel An, prochain férié', async () => {
    renderCard()
    const card = (await screen.findByRole('heading', { name: 'Mes fériés 2027' })).closest('section')!
    // Fenêtre mars 2026 – mars 2027 : moi 3 + 1,5 = 4,5, Bernard 1, Dubois 0 → part 5,5/3 ≈ 1,8 ; écart ≈ 2,7
    expect(card).toHaveTextContent('Mes points : 4,5 · part : 1,8')
    expect(card).toHaveTextContent('3 points de trop')
    expect(card).toHaveTextContent('Merci pour ces 3 points en plus !')
    expect(card).toHaveTextContent('Dernier Noël travaillé : 2026')
    expect(card).toHaveTextContent('Dernier Nouvel An travaillé : 2027')
    expect(card).toHaveTextContent('Prochain férié prévu : Ascension, jeudi 6 mai 2027')
    expect(card).toHaveTextContent('Pénibilité (12 mois) :')
  })

  it('la bande est anonyme : points seulement, texte de remplacement, aucun nom des collègues', async () => {
    renderCard()
    const card = (await screen.findByRole('heading', { name: 'Mes fériés 2027' })).closest('section')!
    const strip = within(card).getByRole('img')
    expect(strip).toHaveAccessibleName('Points de chaque médecin du staff, sans les noms : de 0 à 4,5, moyenne 1,8, vous 4,5.')
    expect(strip.querySelectorAll('[data-dot="colleague"]')).toHaveLength(3) // 3 médecins du staff, hors occasionnel
    expect(strip.querySelector('[data-dot="me"]')).not.toBeNull()
    expect(strip.querySelector('[data-dot="mean"]')).not.toBeNull()
    for (const name of ['Bernard', 'Dubois', 'Zoé']) expect(card).not.toHaveTextContent(name)
  })

  it('ligne « Longs week-ends libres » : mes libres sur 12 mois et la moyenne de l’équipe', async () => {
    // Lundi de Pâques 2027 : nuits du vendredi, samedi, dimanche, lundi, tout pris par Dubois sauf une case de Bernard.
    const block: Assignment[] = []
    for (const [d, posts] of [
      ['2027-03-26', ['N1', 'N2']], ['2027-03-27', ['J1', 'J2', 'J3', 'N1', 'N2']],
      ['2027-03-28', ['J1', 'J2', 'J3', 'N1', 'N2']], ['2027-03-29', ['J1', 'J2', 'J3', 'N1', 'N2']],
    ] as [string, PostCode[]][]) for (const p of posts) block.push(asg(d, p, d === '2027-03-27' && p === 'J1' ? 'b' : 'c'))
    planningApi.getAssignments.mockResolvedValue([...list, ...block])
    renderCard()
    const card = (await screen.findByRole('heading', { name: 'Mes fériés 2027' })).closest('section')!
    expect(await within(card).findByText(/Longs week-ends libres : 1/)).toHaveTextContent('Longs week-ends libres : 1 · moyenne de l’équipe 0,3')
  })

  it('pas de ligne « Longs week-ends » sans bloc entièrement planifié', async () => {
    renderCard()
    const card = (await screen.findByRole('heading', { name: 'Mes fériés 2027' })).closest('section')!
    await within(card).findByText(/Mes points : 4,5/)
    expect(card).not.toHaveTextContent('Longs week-ends')
  })

  it('jamais : sans shift de Noël ni de Nouvel An', async () => {
    planningApi.getAssignments.mockResolvedValue([asg('2027-02-14', 'J1', 'c')])
    planningApi.getAssignmentsOnDates.mockResolvedValue([])
    renderCard()
    const card = (await screen.findByRole('heading', { name: 'Mes fériés 2027' })).closest('section')!
    expect(await within(card).findByText(/Dernier Noël travaillé : jamais/)).toBeInTheDocument()
    expect(card).toHaveTextContent('Dernier Nouvel An travaillé : jamais')
    expect(card).not.toHaveTextContent('Prochain férié prévu')
  })

  it('un mois non publié n’est pas montré (même si la base le renvoyait)', async () => {
    monthsApi.getPublishedMonths.mockResolvedValue(new Set(['2027-01']))
    renderCard()
    const card = (await screen.findByRole('heading', { name: 'Mes fériés 2027' })).closest('section')!
    expect(await within(card).findByText(/Jour de l.An/)).toBeInTheDocument()
    expect(within(card).getAllByRole('listitem').find((li) => /Ascension/.test(li.textContent ?? ''))).toHaveTextContent('—')
  })

  it('pas de carte pour un médecin occasionnel ou extérieur, ni sans médecin', () => {
    auth.value = { doctor: doc('z', 'Zoé', { isOccasional: true }) }
    const { container } = renderCard()
    expect(container).toBeEmptyDOMElement()
    expect(doctorsApi.listDoctors).not.toHaveBeenCalled()
  })

  it('en néerlandais', async () => {
    renderCard('nl')
    const card = (await screen.findByRole('heading', { name: 'Mijn feestdagen 2027' })).closest('section')!
    expect(card).toHaveTextContent('Mijn aandeel in het team (laatste 12 maanden)')
    expect(card).toHaveTextContent('Laatste Kerstmis gewerkt: 2026')
    expect(card).toHaveTextContent('✓ gedaan · dag, nacht')
  })

  it('une erreur de chargement ne casse pas la page', async () => {
    planningApi.getAssignments.mockRejectedValue(new Error('x'))
    renderCard()
    expect(await screen.findByText('Impossible de charger vos fériés. Réessayez.')).toBeInTheDocument()
  })
})
