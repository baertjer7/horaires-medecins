import { describe, expect, it } from 'vitest'
import { datesOfMonth } from './calendar'
import { DEFAULT_SETTINGS, type Assignment, type Doctor, type PostCode } from './types'
import { activeMonthsIn, clipToStatsStart, computeEquity, deviationLevel, samePeriodLastYear, statsPeriod } from './stats'

const doc = (id: string, over: Partial<Doctor> = {}): Doctor => ({
  id, displayName: id, shortName: id, color: '#000', role: 'utilisateur',
  isExternal: false, isOccasional: false, fixedDays: false, startDate: '2020-01-01', endDate: null, ...over,
})
let n = 0
const asg = (date: string, post: PostCode, doctorId: string): Assignment => ({
  id: String(n++), date, post, doctorId,
})
const S = DEFAULT_SETTINGS
const year = { from: '2027-01-01', to: '2027-12-31' }
const row = (r: ReturnType<typeof computeEquity>, id: string) => r.rows.find((x) => x.doctorId === id)!

describe('computeEquity', () => {
  it('pourcentages au prorata', () => {
    // mardi 2027-03-02, 09, 16, 23, 30 ; mercredi 03, 10, 17, 24, 31 → 10 jours mar/mer
    const dates = ['2027-03-02', '2027-03-03', '2027-03-09', '2027-03-10', '2027-03-16',
      '2027-03-17', '2027-03-23', '2027-03-24', '2027-03-30', '2027-03-31']
    const a = dates.flatMap((d) => [asg(d, 'J1', 'A'), asg(d, 'N1', 'A')])
    const r = computeEquity({ assignments: a, doctors: [doc('A')], settings: S, period: year })
    expect(row(r, 'A').pctNight).toBe(50)
    expect(row(r, 'A').totalHours).toBe(240)
    expect(row(r, 'A').posts).toBe(20)
  })

  it('J3 pèse 9 h', () => {
    // samedis 2027-03-06, 13 ; mardis 03-02, 09
    const a = [asg('2027-03-06', 'J3', 'B'), asg('2027-03-13', 'J3', 'B'),
      asg('2027-03-02', 'J1', 'B'), asg('2027-03-09', 'J1', 'B')]
    const r = computeEquity({ assignments: a, doctors: [doc('B')], settings: S, period: year })
    expect(row(r, 'B').weekendHours).toBe(18)
    expect(row(r, 'B').pctWeekend).toBeCloseTo((18 / 42) * 100)
    expect(row(r, 'B').j3Hours).toBe(18)
  })

  it('externes exclus', () => {
    const a = [asg('2027-03-02', 'J1', 'A'), asg('2027-03-02', 'N1', 'X')]
    const doctors = [doc('A'), doc('X', { isExternal: true })]
    const r = computeEquity({ assignments: a, doctors, settings: S, period: year })
    expect(r.rows.map((x) => x.doctorId)).toEqual(['A'])
    expect(r.group.pctNight).toBe(0)
  })

  it('médecins extérieurs et occasionnels exclus des statistiques', () => {
    const a = [asg('2027-03-02', 'J1', 'A'), asg('2027-03-02', 'N1', 'X'), asg('2027-03-03', 'N1', 'O')]
    const doctors = [doc('A'), doc('X', { isExternal: true }), doc('O', { isOccasional: true })]
    const r = computeEquity({ assignments: a, doctors, settings: S, period: year })
    expect(r.rows.map((x) => x.doctorId)).toEqual(['A'])
    expect(r.group.pctNight).toBe(0)
  })

  it('zéro heure', () => {
    const a = [asg('2027-03-02', 'N1', 'A')]
    const r = computeEquity({ assignments: a, doctors: [doc('A'), doc('C')], settings: S, period: year })
    expect(row(r, 'C').pctNight).toBeNull()
    expect(row(r, 'C').penibilite).toBeNull()
    expect(r.group.pctNight).toBe(100)
  })

  it('mois actifs', () => {
    const p = { from: '2027-01-01', to: '2027-06-30' }
    const d = doc('D', { endDate: '2027-03-15' })
    expect(activeMonthsIn(d, p)).toBe(3)
    const r = computeEquity({ assignments: [asg('2027-02-02', 'J1', 'D')], doctors: [d], settings: S, period: p })
    expect(row(r, 'D').activeMonths).toBe(3)
    expect(row(r, 'D').monthlyAvgHours).toBe(4)
  })

  it('ignore postes hors période ou vides, compte les fériés, pénibilité pondérée', () => {
    const a: Assignment[] = [
      asg('2027-12-31', 'N1', 'A'), asg('2026-12-31', 'N1', 'A'),
      { id: 'z', date: '2027-03-02', post: 'J1', doctorId: null },
      asg('2027-03-02', 'J1', 'A'),
    ]
    const r = computeEquity({ assignments: a, doctors: [doc('A')], settings: S, period: year })
    const m = row(r, 'A')
    expect(m.posts).toBe(2)
    expect(m.holidayCount).toBe(1)
    expect(m.holidayHours).toBe(13) // nuit du vendredi 31/12/2027
    // brut 1,5 ÷ moyenne brute du pool (ici lui seul) = 1
    expect(m.penibilite).toBeCloseTo(1, 9) // seul médecin compté : sa moyenne est celle du pool
    expect(m.weekdayHours[2].jour).toBe(12)
  })
})

describe('samePeriodLastYear / deviationLevel', () => {
  it('29/02 → 28/02', () => {
    expect(samePeriodLastYear({ from: '2028-01-01', to: '2028-02-29' }))
      .toEqual({ from: '2027-01-01', to: '2027-02-28' })
  })
  it('niveaux', () => {
    const t = S.thresholds
    expect(deviationLevel(4, 'pct', t)).toBe('orange')
    expect(deviationLevel(-7, 'pct', t)).toBe('rouge')
    expect(deviationLevel(0.02, 'pen', t)).toBe('neutre')
  })
})

describe('statsPeriod / clipToStatsStart', () => {
  const start = '2026-12-01'
  it('commence au plus tard entre le 1er janvier et stats_start', () => {
    expect(statsPeriod(2026, start)).toEqual({ from: '2026-12-01', to: '2026-12-31' })
    expect(statsPeriod(2027, start)).toEqual({ from: '2027-01-01', to: '2027-12-31' })
    expect(statsPeriod(2026, '2026-01-01')).toEqual({ from: '2026-01-01', to: '2026-12-31' })
  })
  it('une année entièrement antérieure donne null', () => {
    expect(statsPeriod(2025, start)).toBeNull()
  })
  it('accepte une fin plus courte (aujourd’hui) et donne null si elle précède le début', () => {
    expect(statsPeriod(2026, start, '2026-12-14')).toEqual({ from: '2026-12-01', to: '2026-12-14' })
    expect(statsPeriod(2026, start, '2026-11-20')).toBeNull()
  })
  it('clipToStatsStart rogne une période, ou renvoie null', () => {
    expect(clipToStatsStart({ from: '2026-11-01', to: '2026-12-14' }, start)).toEqual({ from: '2026-12-01', to: '2026-12-14' })
    expect(clipToStatsStart({ from: '2025-12-01', to: '2025-12-14' }, start)).toBeNull()
  })
})

describe('computeEquity et stats_start', () => {
  const A = doc('A')
  const period = statsPeriod(2026, '2026-12-01')
  it('un shift du 15/11/2026 est exclu, celui du 5/12/2026 est compté', () => {
    const a = [asg('2026-11-15', 'J1', 'A'), asg('2026-12-05', 'J1', 'A')]
    const r = computeEquity({ assignments: a, doctors: [A], settings: S, period })
    expect(row(r, 'A').posts).toBe(1)
    expect(row(r, 'A').totalHours).toBe(12)
  })
  it('la moyenne mensuelle ne compte que les mois depuis stats_start', () => {
    const a = [asg('2026-12-05', 'J1', 'A'), asg('2026-12-06', 'J1', 'A')]
    const r = computeEquity({ assignments: a, doctors: [A], settings: S, period })
    expect(row(r, 'A').activeMonths).toBe(1)
    expect(row(r, 'A').monthlyAvgHours).toBe(24)
  })
  it('période nulle : une ligne par médecin interne, sans aucune valeur', () => {
    const r = computeEquity({
      assignments: [asg('2025-12-05', 'J1', 'A')],
      doctors: [A, doc('E', { isExternal: true })],
      settings: S,
      period: null,
    })
    expect(r.rows).toHaveLength(1)
    expect(row(r, 'A')).toMatchObject({ totalHours: 0, activeMonths: 0, monthlyAvgHours: null, pctNight: null })
    expect(r.group.pctNight).toBeNull()
  })
})

describe('pénibilité normalisée (cible équitable = 1)', () => {
  const all = (from: string, to: string, id: string): Assignment[] =>
    datesOfMonth(Number(from.slice(0, 4)), Number(from.slice(5, 7)))
      .filter((d) => d >= from && d <= to)
      .flatMap((d) => (['J1', 'J2', 'J3', 'N1', 'N2'] as PostCode[]).map((p) => asg(d, p, id)))

  it('un médecin qui tient tous les shifts de la période vaut exactement 1', () => {
    const p = { from: '2027-03-01', to: '2027-03-31' }
    const r = computeEquity({ assignments: all(p.from, p.to, 'A'), doctors: [doc('A')], settings: S, period: p })
    expect(row(r, 'A').penibilite).toBeCloseTo(1, 9)
    expect(r.group.penibilite).toBeCloseTo(1, 9)
  })

  it('chaque période est normalisée par sa propre cible (mois différents → même échelle)', () => {
    for (const month of ['2027-02', '2027-03', '2027-05']) {
      const p = { from: `${month}-01`, to: `${month}-28` }
      const r = computeEquity({ assignments: all(p.from, p.to, 'A'), doctors: [doc('A')], settings: S, period: p })
      expect(row(r, 'A').penibilite).toBeCloseTo(1, 9)
    }
  })

  it('la moyenne pondérée par les heures des médecins comptés vaut 1 ; léger < 1 < lourd ; sans heures : null', () => {
    const p = { from: '2027-03-01', to: '2027-03-31' }
    const a = [asg('2027-03-02', 'J1', 'A'), asg('2027-03-06', 'N1', 'B'), asg('2027-03-13', 'J1', 'B')]
    const r = computeEquity({ assignments: a, doctors: [doc('A'), doc('B'), doc('C')], settings: S, period: p })
    const [A, B] = [row(r, 'A'), row(r, 'B')]
    expect(A.penibilite!).toBeLessThan(1)
    expect(B.penibilite!).toBeGreaterThan(1)
    const hours = A.totalHours + B.totalHours
    expect((A.penibilite! * A.totalHours + B.penibilite! * B.totalHours) / hours).toBeCloseTo(1, 9)
    expect(r.pool!.penibilite).toBe(1)
    expect(row(r, 'C').penibilite).toBeNull()
  })

  it('les occasionnels et externes ne comptent pas dans le pool ni dans le groupe', () => {
    const p = { from: '2027-03-01', to: '2027-03-31' }
    const a = [asg('2027-03-02', 'J1', 'A'), asg('2027-03-06', 'N1', 'O'), asg('2027-03-07', 'N1', 'X')]
    const r = computeEquity({
      assignments: a, doctors: [doc('A'), doc('O', { isOccasional: true }), doc('X', { isExternal: true })],
      settings: S, period: p,
    })
    expect(r.pool).toMatchObject({ pctNight: 0, pctWeekend: 0, penibilite: 1 })
    expect(r.pool!.penibiliteRaw).toBeCloseTo(1, 9) // mardi J1 : coefficient 1,0
    expect(row(r, 'A').penibilite).toBeCloseTo(1, 9)
  })

  it('le pool est nul sans aucune heure comptée', () => {
    const p = { from: '2027-03-01', to: '2027-03-31' }
    const r = computeEquity({ assignments: [], doctors: [doc('A')], settings: S, period: p })
    expect(r.pool).toBeNull()
    expect(r.group.penibilite).toBeNull()
  })
})
