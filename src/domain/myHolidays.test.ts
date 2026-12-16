import { describe, expect, it } from 'vitest'
import { adviceForRange, holidaysVerdict, longWeekendsVerdict, myHolidaysCard, orAdvice, upcomingSeason } from './myHolidays'
import { DEFAULT_SETTINGS, type Assignment, type Doctor, type PostCode } from './types'

const S = { ...DEFAULT_SETTINGS, statsStart: '2020-01-01' }
const doc = (id: string, over: Partial<Doctor> = {}): Doctor => ({
  id, displayName: id, shortName: id, color: '#000', role: 'utilisateur',
  isExternal: false, isOccasional: false, fixedDays: false, startDate: '2020-01-01', endDate: null, ...over,
})
let n = 0
const asg = (date: string, post: PostCode, doctorId: string | null): Assignment => ({ id: String(n++), date, post, doctorId })

describe('myHolidaysCard', () => {
  const doctors = [doc('A'), doc('B'), doc('C'), doc('Z', { isOccasional: true })]
  const list = [
    asg('2027-01-01', 'J1', 'A'), asg('2027-01-01', 'N1', 'A'), // 1,5 + 1,5
    asg('2026-12-25', 'J1', 'A'), // 1,5 : dans la fenêtre de 12 mois (mars 2027), pas dans l'année 2027
    asg('2026-07-21', 'J1', 'B'), // 1 (Argent, 12 h)
    asg('2026-07-21', 'J2', 'Z'), // hors stats : ni part ni point
    asg('2027-02-02', 'J1', 'A'), // pas férié
  ]
  const card = myHolidaysCard({
    assignments: list, history: list, doctors, settings: S, doctorId: 'A', today: '2027-03-15',
  })!
  it('année civile, points de l’année', () => {
    expect(card.year).toBe(2027)
    expect(card.yearPoints).toBeCloseTo(3)
    expect(card.counts).toEqual({ or: 2, argent: 0, bronze: 0 }) // par shift : jour + nuit du 1er janvier
  })
  it('part sur 12 mois : mes points, moyenne du staff, écart, mot, bande anonyme', () => {
    expect(card.points12).toBeCloseTo(4.5)
    expect(card.share).toBeCloseTo(5.5 / 3)
    expect(card.word).toBe('over')
    expect(card.gap).toBeCloseTo(4.5 - 5.5 / 3)
    const points = card.strip.points.sort((a, b) => a - b) // pas de nom, pas de hors-stat
    expect(points).toHaveLength(3)
    ;[0, 1, 4.5].forEach((v, i) => expect(points[i]).toBeCloseTo(v))
    expect(card.strip.me).toBeCloseTo(4.5)
  })
  it('dernier Noël / Nouvel An, prochain férié prévu', () => {
    expect(card.lastNoel).toBe(2026)
    expect(card.lastNouvelAn).toBe(2027)
    expect(card.next).toBeNull()
  })
  it('pénibilité sur 12 mois, normalisée ; null sans shift', () => {
    expect(card.penibilite).not.toBeNull()
    const b = myHolidaysCard({ assignments: list, history: list, doctors, settings: S, doctorId: 'C', today: '2027-03-15' })!
    expect(b.penibilite).toBeNull()
    expect(b.penWord).toBeNull()
  })
  it('longs week-ends libres : sur 12 mois, blocs entièrement planifiés seulement, moyenne du staff', () => {
    // Nouvel An 2027 (vendredi) : vendredi, samedi, dimanche ; tout à « C » sauf une case de A.
    const cells: [string, PostCode][] = []
    for (const d of ['2027-01-01', '2027-01-02', '2027-01-03']) for (const p of ['J1', 'J2', 'J3', 'N1', 'N2'] as PostCode[]) cells.push([d, p])
    const all = cells.map(([d, p]) => asg(d, p, d === '2027-01-02' && p === 'J1' ? 'A' : 'C'))
    const a = myHolidaysCard({ assignments: all, history: [], doctors, settings: S, doctorId: 'A', today: '2027-03-15' })!
    expect(a.longWeekends).toEqual({ free: 0, mean: 1 / 3 })
    const b = myHolidaysCard({ assignments: all, history: [], doctors, settings: S, doctorId: 'B', today: '2027-03-15' })!
    expect(b.longWeekends!.free).toBe(1)
    // Une case manque (mois non publié, par exemple) : le bloc ne compte pas.
    const partial = myHolidaysCard({ assignments: all.slice(1), history: [], doctors, settings: S, doctorId: 'B', today: '2027-03-15' })!
    expect(partial.longWeekends).toBeNull()
  })
  it('pas de carte pour un médecin hors statistiques ou inconnu', () => {
    expect(myHolidaysCard({ assignments: list, history: list, doctors, settings: S, doctorId: 'Z', today: '2027-03-15' })).toBeNull()
    expect(myHolidaysCard({ assignments: list, history: list, doctors, settings: S, doctorId: 'Q', today: '2027-03-15' })).toBeNull()
  })
})

describe('verdicts « Avant de poser vos congés »', () => {
  it('saison à venir : prochaine fête pas encore passée', () => {
    expect(upcomingSeason('noel', '2026-12-16')).toBe(2026)
    expect(upcomingSeason('noel', '2026-12-26')).toBe(2027)
    expect(upcomingSeason('nouvel-an', '2026-12-31')).toBe(2026)
    expect(upcomingSeason('nouvel-an', '2027-01-01')).toBe(2026)
    expect(upcomingSeason('nouvel-an', '2027-01-02')).toBe(2027)
    expect(upcomingSeason('noel', '2027-01-02')).toBe(2027)
  })
  it('fériés : > 2 points vous pouvez, < −2 plutôt à éviter, sinon comme les autres', () => {
    expect(holidaysVerdict(2.5)).toBe('ok')
    expect(holidaysVerdict(-2.5)).toBe('avoid')
    expect(holidaysVerdict(1.9)).toBe('neutral')
  })
  it('longs week-ends : libres − moyenne ≥ 1 plutôt à éviter, ≤ −1 vous pouvez', () => {
    expect(longWeekendsVerdict(1)).toBe('avoid')
    expect(longWeekendsVerdict(-1)).toBe('ok')
    expect(longWeekendsVerdict(0.5)).toBe('neutral')
  })
  describe('rotation de Noël', () => {
    const staff = ['A', 'B', 'C', 'D', 'E', 'F']
    // Noël 2025 : A et B ; Noël 2024 : C ; Noël 2023 : D ; E et F jamais. n = 2 (A et B la saison précédente).
    const history = [
      asg('2025-12-24', 'J1', 'A'), asg('2025-12-25', 'N1', 'B'), asg('2024-12-25', 'J1', 'C'), asg('2023-12-24', 'N2', 'D'),
      asg('2025-12-31', 'J1', 'Z'),
    ]
    const adv = (id: string, h = history) => orAdvice({ history: h, staffIds: staff, doctorId: id, key: 'noel', today: '2026-11-01' })
    it('jamais fait, et moins de n collègues plus anciens : c’est son tour', () => {
      expect(adv('E')).toEqual({ season: 2026, verdict: 'avoid', last: null })
      expect(adv('F').verdict).toBe('avoid')
    })
    it('dernier Noël ancien mais d’autres attendent depuis plus longtemps : comme les autres', () => {
      expect(adv('D')).toEqual({ season: 2026, verdict: 'neutral', last: 2023 })
    })
    it('a fait le Noël précédent : vous pouvez', () => {
      expect(adv('A')).toEqual({ season: 2026, verdict: 'ok', last: 2025 })
    })
    it('déjà planifié pour la saison à venir : prévu, sans verdict', () => {
      expect(adv('E', [...history, asg('2026-12-25', 'J1', 'E')]).verdict).toBeNull()
    })
  })
  it('carte : détail Noël / Nouvel An sur deux saisons et longs week-ends', () => {
    const doctors = [doc('A'), doc('B')]
    const list = [asg('2025-12-24', 'J1', 'A'), asg('2025-12-24', 'N1', 'A'), asg('2026-01-01', 'J3', 'A')]
    const card = myHolidaysCard({ assignments: list, history: list, doctors, settings: S, doctorId: 'A', today: '2026-12-16' })!
    expect(card.orSeasons).toEqual([
      { season: 2025, cells: [['J', 'N'], [], [], []] }, // le X ne figure pas dans le tableau jour / nuit
      { season: 2026, cells: [[], [], [], []] },
    ])
    expect(card.advice.noel).toEqual({ season: 2026, verdict: 'ok', last: 2025 })
    expect(card.advice.nouvelAn.verdict).toBe('ok') // X du 01/01/2026 = Nouvel An 2025
  })
})

describe('adviceForRange', () => {
  const doctors = [doc('A'), doc('B')]
  const card = myHolidaysCard({ assignments: [], history: [], doctors, settings: S, doctorId: 'A', today: '2026-12-01' })!
  const keys = (start: string, end: string) => adviceForRange(card, start, end, S).map((x) => x.key)
  it('Noël et Nouvel An de la saison à venir', () => {
    expect(keys('2026-12-20', '2026-12-26')).toEqual(['noel'])
    expect(keys('2026-12-28', '2027-01-03')).toContain('nouvelAn')
  })
  it('rien touché : vide', () => {
    expect(keys('2026-12-07', '2026-12-11')).toEqual([])
  })
  it('long week-end de Pâques 2027 (lundi 29 mars)', () => {
    const card2 = { ...card, advice: { ...card.advice, holidays: 'neutral' as const, longWeekends: 'avoid' as const } }
    expect(adviceForRange(card2, '2027-03-26', '2027-03-29', S)).toEqual([
      { key: 'holidays', verdict: 'neutral' },
      { key: 'longWeekends', verdict: 'avoid' },
    ])
  })
})
