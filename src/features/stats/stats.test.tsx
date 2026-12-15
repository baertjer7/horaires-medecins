import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '../../domain/types'
import type { Assignment, Doctor, LeaveRequest, PostCode } from '../../domain/types'
import { I18nProvider } from '../../i18n'
import StatsPage from './StatsPage'

const doctorsApi = vi.hoisted(() => ({ listDoctors: vi.fn() }))
const settingsApi = vi.hoisted(() => ({ getSettings: vi.fn() }))
const monthsApi = vi.hoisted(() => ({ getPublishedMonths: vi.fn() }))
const planningApi = vi.hoisted(() => ({ getAssignments: vi.fn(), getAssignmentsOnDates: vi.fn(async (): Promise<unknown[]> => []) }))
const leaveApi = vi.hoisted(() => ({ getAllLeaves: vi.fn(), getSchoolHolidays: vi.fn() }))

vi.mock('../../lib/api/doctors', () => doctorsApi)
vi.mock('../../lib/api/settings', () => settingsApi)
vi.mock('../../lib/api/months', () => monthsApi)
vi.mock('../../lib/api/planning', () => planningApi)
vi.mock('../../lib/api/leave', () => leaveApi)

const doc = (id: string, over: Partial<Doctor> = {}): Doctor => ({
  id, displayName: id, shortName: id, color: '1', role: 'utilisateur',
  isExternal: false, isOccasional: false, fixedDays: false, startDate: '2020-01-01', endDate: null, ...over,
})
let n = 0
const asg = (date: string, post: PostCode, doctorId: string): Assignment => ({
  id: `a${n++}`, date, post, doctorId,
})

// Dix postes de 12 h pour Alice en 2026 : 5 nuits, 5 jours → 120 h, 50 % de nuits.
// Mois de janvier et février : publiés ; mars : jamais pris en compte (en préparation).
const alicePosts: Assignment[] = [
  ...['2026-01-05', '2026-01-06', '2026-01-07', '2026-01-08', '2026-01-09'].map((d) => asg(d, 'N1', 'alice')),
  ...['2026-02-02', '2026-02-03', '2026-02-04', '2026-02-05', '2026-02-06'].map((d) => asg(d, 'J1', 'alice')),
]
const draft = [asg('2026-03-02', 'N1', 'alice'), asg('2026-03-03', 'N1', 'alice')]
const external = [asg('2026-01-12', 'J1', 'ext')]

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-14T12:00:00') })
  doctorsApi.listDoctors.mockResolvedValue([doc('alice'), doc('ext', { isExternal: true }), doc('bob', { fixedDays: true })])
  // Les tests historiques comptent depuis janvier 2026 ; le défaut (1/12/2026) a ses propres tests plus bas.
  settingsApi.getSettings.mockResolvedValue({ ...DEFAULT_SETTINGS, statsStart: '2026-01-01' })
  monthsApi.getPublishedMonths.mockResolvedValue(new Set(['2026-01', '2026-02']))
  planningApi.getAssignments.mockResolvedValue([...alicePosts, ...draft, ...external])
  leaveApi.getAllLeaves.mockResolvedValue([])
  leaveApi.getSchoolHolidays.mockResolvedValue([])
})

afterEach(() => {
  vi.useRealTimers()
})

const user = () => userEvent.setup({ advanceTimers: () => undefined })

describe('StatsPage › Équité', () => {
  it('affiche le % en grand et les heures en petit, sans les mois non publiés', async () => {
    render(<StatsPage />)
    const aliceRow = (await screen.findByRole('button', { name: 'alice' })).closest('tr')!
    expect(within(aliceRow).getAllByText('50 %').length).toBeGreaterThan(0)
    // 4 nuits de 12 h et la nuit du vendredi de 13 h = 61 h ; 60 h de jour ; mars (préparation) est exclu : 121 h.
    expect(within(aliceRow).getByText('61 h')).toBeInTheDocument()
    expect(within(aliceRow).getByText('121 h')).toBeInTheDocument()
  })

  it('la ligne Groupe n’affiche que des pourcentages, jamais d’heures', async () => {
    render(<StatsPage />)
    await screen.findByRole('button', { name: 'alice' })
    const groupRow = screen.getByRole('rowheader', { name: 'Groupe' }).closest('tr')!
    expect(within(groupRow).getByText('50 %')).toBeInTheDocument()
    expect(groupRow.textContent).not.toMatch(/\d\s*h\b/)
  })

  it('n’affiche jamais un médecin extérieur', async () => {
    render(<StatsPage />)
    await screen.findByRole('button', { name: 'alice' })
    expect(screen.queryByText('ext')).not.toBeInTheDocument()
  })

  it('un médecin sans heure affiche « — » et non NaN', async () => {
    render(<StatsPage />)
    const bobRow = (await screen.findByRole('button', { name: 'bob' })).closest('tr')!
    expect(bobRow.textContent).not.toMatch(/NaN/)
    expect(within(bobRow).getAllByText('—').length).toBeGreaterThanOrEqual(4)
  })

  it('la vue comparaison montre cette année, l’an dernier et l’écart', async () => {
    const u = user()
    planningApi.getAssignments.mockResolvedValue([
      ...alicePosts,
      asg('2025-01-06', 'N1', 'alice'),
      asg('2025-01-07', 'J1', 'alice'),
      asg('2025-01-08', 'J1', 'alice'),
      asg('2025-01-09', 'J1', 'alice'),
    ])
    monthsApi.getPublishedMonths.mockResolvedValue(new Set(['2026-01', '2026-02', '2025-01']))
    settingsApi.getSettings.mockResolvedValue({ ...DEFAULT_SETTINGS, statsStart: '2025-01-01' })
    render(<StatsPage />)
    const aliceRow = (await screen.findByRole('button', { name: 'alice' })).closest('tr')!
    await u.selectOptions(screen.getByLabelText('Vue'), 'comparaison')
    // 50 % cette année, 25 % l'an dernier : écart +25.
    expect(within(aliceRow).getAllByText('l’an dernier : 25 % (+25)').length).toBe(1)
  })

  it('un clic sur un nom ouvre la fiche, avec « Jours fixes »', async () => {
    const u = user()
    render(<StatsPage />)
    await u.click(await screen.findByRole('button', { name: 'bob' }))
    const dialog = await screen.findByRole('dialog', { name: 'Fiche de bob' })
    expect(within(dialog).getByText('Jours fixes')).toBeInTheDocument()
    expect(within(dialog).getByText('Répartition de la semaine')).toBeInTheDocument()
    await u.click(within(dialog).getByRole('button', { name: 'Fermer' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('la fiche détaille les nuits par jour de la semaine', async () => {
    const u = user()
    render(<StatsPage />)
    await u.click(await screen.findByRole('button', { name: 'alice' }))
    const dialog = await screen.findByRole('dialog')
    const monday = within(dialog).getByRole('rowheader', { name: 'Lundi' }).closest('tr')!
    // Lundi 5/1 N1 (12 h) et lundi 2/2 J1 (12 h) sur 120 h : 10 % jour, 10 % nuit.
    expect(within(monday).getAllByText('10 %')).toHaveLength(2)
  })
})

describe('StatsPage › Congés', () => {
  it('liste les congés validés et refusés', async () => {
    const u = user()
    const leaves: LeaveRequest[] = [
      { id: 'l1', doctorId: 'alice', startDate: '2026-02-16', endDate: '2026-02-20', status: 'valide', lastMinute: false },
      { id: 'l2', doctorId: 'alice', startDate: '2026-07-01', endDate: '2026-07-03', status: 'refuse', lastMinute: false },
    ]
    leaveApi.getAllLeaves.mockResolvedValue(leaves)
    leaveApi.getSchoolHolidays.mockResolvedValue([{ label: 'Carnaval', startDate: '2026-02-16', endDate: '2026-02-22' }])
    render(<StatsPage />)
    await u.click(await screen.findByRole('tab', { name: 'Congés' }))
    const row = (await screen.findByRole('rowheader', { name: 'alice' })).closest('tr')!
    expect(within(row).getAllByText('5 j')).toHaveLength(2)
    // Tous ses jours validés tombent en vacances scolaires ; ratio : 5 j contre une moyenne de 2,5 j.
    expect(within(row).getByText('200 %')).toBeInTheDocument()
    expect(within(row).getAllByText('100 %').length).toBeGreaterThan(0)
    expect(within(row).getByText('dont 0 en vacances')).toBeInTheDocument()
    expect(screen.queryByText('ext')).not.toBeInTheDocument()
  })
})

describe('StatsPage › Fériés à venir', () => {
  it('liste les fériés des six prochains mois', async () => {
    const u = user()
    render(<StatsPage />)
    await u.click(await screen.findByRole('tab', { name: 'Fériés à venir' }))
    expect(await screen.findByText('Réveillon de Noël')).toBeInTheDocument()
    expect(screen.getByText('Noël')).toBeInTheDocument()
    expect(screen.getAllByText(/Suggestion/).length).toBeGreaterThan(0)
  })
})

describe('StatsPage › début des statistiques (défaut 1/12/2026)', () => {
  beforeEach(() => {
    settingsApi.getSettings.mockResolvedValue(DEFAULT_SETTINGS)
    monthsApi.getPublishedMonths.mockResolvedValue(new Set(['2025-12', '2026-11', '2026-12']))
  })

  it('un shift du 15/11/2026 n’entre pas dans les stats 2026, celui du 5/12/2026 oui', async () => {
    planningApi.getAssignments.mockResolvedValue([
      asg('2026-11-15', 'N1', 'alice'),
      asg('2026-12-05', 'J1', 'alice'),
    ])
    render(<StatsPage />)
    const aliceRow = (await screen.findByRole('button', { name: 'alice' })).closest('tr')!
    // Seul le shift de jour de décembre compte : 12 h, 0 % de nuits.
    expect(within(aliceRow).getAllByText('12 h').length).toBeGreaterThan(0)
    expect(within(aliceRow).queryByText('24 h')).not.toBeInTheDocument()
    expect(within(aliceRow).getAllByText('0 %').length).toBeGreaterThan(0)
  })

  it('la comparaison avec 2025 affiche « — » : l’an dernier précède stats_start', async () => {
    const u = user()
    planningApi.getAssignments.mockResolvedValue([
      asg('2025-12-05', 'J1', 'alice'),
      asg('2026-12-05', 'J1', 'alice'),
    ])
    render(<StatsPage />)
    const aliceRow = (await screen.findByRole('button', { name: 'alice' })).closest('tr')!
    await u.selectOptions(screen.getByLabelText('Vue'), 'comparaison')
    expect(within(aliceRow).getAllByText('l’an dernier : —').length).toBeGreaterThan(0)
  })

  it('l’année 2025 entière affiche « — » partout', async () => {
    const u = user()
    planningApi.getAssignments.mockResolvedValue([asg('2025-12-05', 'J1', 'alice')])
    render(<StatsPage />)
    await screen.findByRole('button', { name: 'alice' })
    await u.selectOptions(screen.getByLabelText('Année'), '2025')
    const aliceRow = screen.getByRole('button', { name: 'alice' }).closest('tr')!
    expect(aliceRow.textContent).not.toMatch(/\d\s*h\b|%/)
    expect(within(aliceRow).getAllByText('—').length).toBeGreaterThanOrEqual(5)
  })
})

describe('StatsPage › erreur', () => {
  it('affiche un message si le chargement échoue', async () => {
    doctorsApi.listDoctors.mockRejectedValue(new Error('x'))
    render(<StatsPage />)
    expect(await screen.findByText(/Impossible de charger les statistiques/)).toBeInTheDocument()
  })
})

describe('StatsPage (néerlandais)', () => {
  const renderNl = () => {
    localStorage.setItem('langue', 'nl')
    return render(<I18nProvider><StatsPage /></I18nProvider>)
  }
  afterEach(() => localStorage.removeItem('langue'))

  it('toont tabs, kolommen en groeprij in het Nederlands', async () => {
    const u = user()
    renderNl()
    expect(screen.getByRole('heading', { name: 'Statistieken' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Verdeling' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Komende feestdagen' })).toBeTruthy()
    const aliceRow = (await screen.findByRole('button', { name: 'alice' })).closest('tr')!
    for (const col of ['Arts', 'Nachten', 'Weekends', 'Feestdagen', 'Zwaarte', 'Totaal']) {
      expect(screen.getByRole('columnheader', { name: col })).toBeTruthy()
    }
    expect(screen.getByRole('rowheader', { name: 'Groep' })).toBeTruthy()
    await u.selectOptions(screen.getByLabelText('Weergave'), 'comparaison')
    expect(within(aliceRow).getAllByText(/^vorig jaar: /).length).toBeGreaterThan(0)
    await u.click(screen.getByRole('button', { name: 'alice' }))
    const dialog = await screen.findByRole('dialog', { name: 'Overzicht van alice' })
    expect(within(dialog).getByText('Verdeling over de week')).toBeInTheDocument()
    expect(within(dialog).getByRole('rowheader', { name: 'Maandag' })).toBeInTheDocument()
    expect(within(dialog).getByRole('columnheader', { name: 'Dagshift (D)' })).toBeInTheDocument()
    expect(within(dialog).getByRole('columnheader', { name: 'Nachtshift (N)' })).toBeInTheDocument()
    expect(within(dialog).getByText(/\d+\su gepresteerd in 2026/)).toBeInTheDocument()
    expect(within(aliceRow).getAllByText(/^61\su$/).length).toBeGreaterThan(0)
    expect(within(dialog).getByText('Maandelijks verloop 2026')).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/\b(Médecin|Médecins|Chargement|Retirer|Statistiques|Alertes?|Journal|Réglages|Enregistrer|Annuler|Fermer|Supprimer|Modifier|Groupe|Poste|Gestion)\b/)
  })

  it('verlof- en feestdagentab', async () => {
    const u = user()
    renderNl()
    await u.click(await screen.findByRole('tab', { name: 'Verlof' }))
    expect(await screen.findByRole('columnheader', { name: 'Goedgekeurd verlof' })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'waarvan schoolvakanties' })).toBeTruthy()
    await u.click(screen.getByRole('tab', { name: 'Komende feestdagen' }))
    expect(await screen.findByText('Nieuwjaar')).toBeTruthy()
    expect(screen.getAllByText(/^Vorig jaar: /).length).toBeGreaterThan(0)
  })
})

describe('Statistiques › cartes sous 640 px', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined,
    }))
  })
  afterEach(() => vi.unstubAllGlobals())

  it('équité : une carte par médecin, mêmes valeurs que le tableau, groupe en dernier', async () => {
    render(<StatsPage />)
    const card = (await screen.findByRole('button', { name: 'alice' })).closest('li')!
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    for (const label of ['Nuits', 'Week-ends', 'Fériés', 'Pénibilité', 'Total']) {
      expect(within(card).getByText(label)).toBeInTheDocument()
    }
    expect(within(card).getAllByText('50 %').length).toBeGreaterThan(0)
    expect(within(card).getByText('61 h')).toBeInTheDocument()
    expect(within(card).getByText('121 h')).toBeInTheDocument()
    const groupCard = screen.getByText('Groupe').closest('li')!
    expect(within(groupCard).getByText('50 %')).toBeInTheDocument()
    expect(groupCard.textContent).not.toMatch(/\d\s*h\b/)
    expect(screen.queryByText('ext')).not.toBeInTheDocument()
  })

  it('équité : un médecin sans heure affiche « — » et la comparaison montre l’an dernier', async () => {
    const u = user()
    render(<StatsPage />)
    const bobCard = (await screen.findByRole('button', { name: 'bob' })).closest('li')!
    expect(bobCard.textContent).not.toMatch(/NaN/)
    expect(within(bobCard).getAllByText('—').length).toBeGreaterThanOrEqual(4)
    await u.selectOptions(screen.getByLabelText('Vue'), 'comparaison')
    expect(within(bobCard).getAllByText(/l’an dernier/).length).toBeGreaterThan(0)
  })

  it('équité : toucher le nom ouvre la fiche, dont l’évolution est en cartes', async () => {
    const u = user()
    render(<StatsPage />)
    await u.click(await screen.findByRole('button', { name: 'alice' }))
    const dialog = await screen.findByRole('dialog', { name: 'Fiche de alice' })
    const january = within(dialog).getByText('Janvier').closest('li')!
    // 4 nuits de 12 h + nuit du vendredi de 13 h en janvier : 61 h, 100 % de nuits.
    expect(within(january).getByText('61 h')).toBeInTheDocument()
    expect(within(january).getByText('100 %')).toBeInTheDocument()
    expect(within(january).getByText('Pénibilité')).toBeInTheDocument()
  })

  it('congés : une carte par médecin avec les mêmes valeurs que le tableau', async () => {
    const u = user()
    leaveApi.getAllLeaves.mockResolvedValue([
      { id: 'l1', doctorId: 'alice', startDate: '2026-02-16', endDate: '2026-02-20', status: 'valide', lastMinute: false },
      { id: 'l2', doctorId: 'alice', startDate: '2026-07-01', endDate: '2026-07-03', status: 'refuse', lastMinute: false },
    ] satisfies LeaveRequest[])
    leaveApi.getSchoolHolidays.mockResolvedValue([{ label: 'Carnaval', startDate: '2026-02-16', endDate: '2026-02-22' }])
    render(<StatsPage />)
    await u.click(await screen.findByRole('tab', { name: 'Congés' }))
    const card = (await screen.findByText('alice')).closest('li')!
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(within(card).getAllByText('5 j')).toHaveLength(2)
    expect(within(card).getByText('200 %')).toBeInTheDocument()
    expect(within(card).getByText('dont 0 en vacances')).toBeInTheDocument()
    expect(within(card).getByText('Ratio au groupe')).toBeInTheDocument()
  })
})

describe('StatsPage › Médailles', () => {
  beforeEach(() => {
    monthsApi.getPublishedMonths.mockResolvedValue(new Set(['2025-12', '2026-01', '2026-02']))
    planningApi.getAssignments.mockResolvedValue([
      ...alicePosts,
      asg('2026-01-01', 'J1', 'alice'), asg('2026-01-01', 'N1', 'alice'), // 1er janvier : Or, 12 h × 3 / 24 + 11 h × 3 / 24 ≈ 2,9 points
      asg('2026-01-01', 'J2', 'ext'), // externe : hors statistiques
      asg('2026-02-14', 'J1', 'bob'), // pas un férié
    ])
    planningApi.getAssignmentsOnDates.mockResolvedValue([asg('2025-12-25', 'J1', 'alice')])
  })

  it('matrice médecins × fériés avec médaille et J / N, points, part ; hors statistiques à part', async () => {
    render(<StatsPage />)
    await userEvent.setup({ advanceTimers: () => undefined }).click(await screen.findByRole('tab', { name: 'Médailles' }))
    const alice = (await screen.findByRole('rowheader', { name: 'alice' })).closest('tr')!
    expect(within(alice).getByLabelText('Or, jour, nuit')).toHaveTextContent('🥇JN')
    expect(within(alice).getByText('2,9', { selector: '[data-year]' })).toBeInTheDocument()
    expect(within(alice).getByText('2025')).toBeInTheDocument() // dernier Noël (25/12/2025)
    expect(within(alice).getByText('2026')).toBeInTheDocument() // dernier Nouvel An (01/01/2026)
    const outside = screen.getByRole('heading', { name: 'Hors statistiques' }).closest('section')!
    expect(within(outside).getByRole('rowheader', { name: 'ext' })).toBeInTheDocument()
    expect(within(outside).queryByRole('columnheader', { name: 'Part' })).not.toBeInTheDocument()
    expect(screen.getByText('Fériés pris par les médecins hors statistiques : 1 shifts sur 3 (33 %)')).toBeInTheDocument()
    // bob (staff) n'a aucun férié : ligne présente avec « jamais »
    expect(screen.getByRole('rowheader', { name: 'bob' })).toBeInTheDocument()
  })

  it('réveillon du 24/12 : médaille double (Argent le jour, Or la nuit) en tête de colonne et dans la case ; points au prorata', async () => {
    monthsApi.getPublishedMonths.mockResolvedValue(new Set(['2025-12', '2026-12']))
    planningApi.getAssignments.mockResolvedValue([asg('2026-12-24', 'J1', 'alice'), asg('2026-12-24', 'N1', 'alice')])
    render(<StatsPage />)
    await userEvent.setup({ advanceTimers: () => undefined }).click(await screen.findByRole('tab', { name: 'Médailles' }))
    const alice = (await screen.findByRole('rowheader', { name: 'alice' })).closest('tr')!
    const cell = within(alice).getByLabelText('Argent le jour, Or la nuit, jour, nuit')
    expect(cell).toHaveTextContent('🥈🥇JN')
    // jour 12 h Argent = 1 ; nuit 24/12/2026 : 20 h → 9 h = 13 h, Or = 1,625 → 2,6
    expect(within(alice).getByText('2,6', { selector: '[data-year]' })).toBeInTheDocument()
    expect(screen.getAllByText('Argent le jour, Or la nuit').length).toBeGreaterThan(0)
  })

  it('colonne « Longs week-ends libres » (staff) et shifts de long week-end (hors statistiques)', async () => {
    // Lundi de Pâques 2026 (6/4) : bloc du vendredi 3/4 au lundi 6/4, tout à alice sauf une case de l'externe.
    const block: Assignment[] = []
    for (const [d, posts] of [
      ['2026-04-03', ['N1', 'N2']], ['2026-04-04', ['J1', 'J2', 'J3', 'N1', 'N2']],
      ['2026-04-05', ['J1', 'J2', 'J3', 'N1', 'N2']], ['2026-04-06', ['J1', 'J2', 'J3', 'N1', 'N2']],
    ] as [string, PostCode[]][]) for (const p of posts) block.push(asg(d, p, d === '2026-04-04' && p === 'J1' ? 'ext' : 'alice'))
    monthsApi.getPublishedMonths.mockResolvedValue(new Set(['2025-12', '2026-01', '2026-02', '2026-04']))
    const base = await planningApi.getAssignments()
    planningApi.getAssignments.mockResolvedValue([...base, ...block])
    render(<StatsPage />)
    await userEvent.setup({ advanceTimers: () => undefined }).click(await screen.findByRole('tab', { name: 'Médailles' }))
    const staffTable = (await screen.findByRole('rowheader', { name: 'alice' })).closest('table')!
    const head = within(staffTable).getByRole('columnheader', { name: /Longs week-ends libres/ })
    expect(head).toHaveTextContent('moyenne')
    const col = within(staffTable).getAllByRole('columnheader').indexOf(head)
    const cells = (name: string) => within(within(staffTable).getByRole('rowheader', { name }).closest('tr')!).getAllByRole('cell')
    // alice a travaillé dans le bloc, bob non
    expect(cells('alice')[col - 1]).toHaveTextContent('0')
    expect(cells('bob')[col - 1]).toHaveTextContent('1')
    const outside = screen.getByRole('heading', { name: 'Hors statistiques' }).closest('section')!
    const extRow = within(outside).getByRole('rowheader', { name: 'ext' }).closest('tr')!
    expect(within(outside).getByRole('columnheader', { name: /Shifts de long week-end/ })).toBeInTheDocument()
    expect(within(extRow).getAllByRole('cell').at(-1)).toHaveTextContent('1')
  })

  it('en néerlandais', async () => {
    localStorage.setItem('langue', 'nl')
    render(<I18nProvider><StatsPage /></I18nProvider>)
    await userEvent.setup({ advanceTimers: () => undefined }).click(await screen.findByRole('tab', { name: 'Medailles' }))
    expect(await screen.findByRole('heading', { name: 'Buiten de statistieken' })).toBeInTheDocument()
    expect(screen.getByRole('rowheader', { name: 'alice' }).closest('tr')).toHaveTextContent('🥇DN')
    localStorage.clear()
  })

  it('sur téléphone : une carte par médecin, sans tableau à faire défiler', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined,
    }))
    try {
      render(<StatsPage />)
      await userEvent.setup({ advanceTimers: () => undefined }).click(await screen.findByRole('tab', { name: 'Médailles' }))
      const alice = (await screen.findByRole('heading', { name: 'alice' })).closest('li')!
      expect(alice).toHaveTextContent('Points 2026')
      expect(alice).toHaveTextContent('Fériés tenus : 🥇Or 01/01 JN')
      expect(screen.queryByRole('table')).not.toBeInTheDocument()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
