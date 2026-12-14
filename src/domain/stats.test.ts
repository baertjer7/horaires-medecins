import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, type Assignment, type Doctor, type PostCode } from './types'
import { activeMonthsIn, computeEquity, deviationLevel, samePeriodLastYear } from './stats'

const doc = (id: string, over: Partial<Doctor> = {}): Doctor => ({
  id, displayName: id, shortName: id, color: '#000', role: 'utilisateur',
  isExternal: false, fixedDays: false, startDate: '2020-01-01', endDate: null, ...over,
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
    expect(m.holidayHours).toBe(12)
    expect(m.penibilite).toBeCloseTo((12 * 2 + 12 * 1.0) / 24)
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
