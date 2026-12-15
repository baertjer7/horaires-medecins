import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, type Assignment, type Doctor, type PostCode } from './types'
import { datesOfMonth } from './calendar'
import {
  BALANCE_INDICATORS, cumulativePeriod, doctorBalances, excessLevel, isMonthComplete,
  previousCumulativePeriod, structuralTargets,
} from './balance'

const S = DEFAULT_SETTINGS
const T = S.thresholds
const POSTS: PostCode[] = ['J1', 'J2', 'J3', 'N1', 'N2']
const doc = (id: string, over: Partial<Doctor> = {}): Doctor => ({
  id, displayName: id, shortName: id, color: '#000', role: 'utilisateur',
  isExternal: false, fixedDays: false, startDate: '2020-01-01', endDate: null, ...over,
})
let n = 0
const asg = (date: string, post: PostCode, doctorId: string | null): Assignment => ({
  id: String(n++), date, post, doctorId,
})
const forDates = (dates: string[], posts: PostCode[], id: string) =>
  dates.flatMap((d) => posts.map((p) => asg(d, p, id)))
const rowOf = (r: ReturnType<typeof doctorBalances>, id: string) => r.rows.find((x) => x.doctorId === id)!

describe('périodes cumulées', () => {
  it('cumulativePeriod', () => {
    expect(cumulativePeriod(2027, 3, '2026-12-01')).toEqual({ from: '2027-01-01', to: '2027-03-31' })
    expect(cumulativePeriod(2026, 12, '2026-12-01')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
    expect(cumulativePeriod(2026, 11, '2026-12-01')).toBeNull()
  })
  it('previousCumulativePeriod', () => {
    expect(previousCumulativePeriod(2026, 12, '2026-12-01')).toBeNull()
    expect(previousCumulativePeriod(2027, 3, '2026-12-01')).toEqual({ from: '2027-01-01', to: '2027-02-28' })
    expect(previousCumulativePeriod(2027, 1, '2026-12-01')).toBeNull()
    expect(previousCumulativePeriod(2027, 1, '2026-06-01')).toBeNull()
  })
  it('previousCumulativePeriod : statsStart en cours d\'année', () => {
    expect(previousCumulativePeriod(2027, 3, '2027-02-10')).toEqual({ from: '2027-02-10', to: '2027-02-28' })
  })
})

describe('structuralTargets', () => {
  it('valeurs 2027 avec les réglages par défaut', () => {
    const t = structuralTargets({ from: '2027-01-01', to: '2027-12-31' }, S)
    expect(t.pctNight).toBeCloseTo(42.105, 2)
    expect(t.pctWeekend).toBeCloseTo(34.6, 1)
    expect(t.penibilite).toBeCloseTo(1.294, 2)
    expect(t.pctHoliday).toBeCloseTo(3.3, 1)
  })
})

describe('excessLevel', () => {
  it('pourcentages', () => {
    expect(excessLevel(2.9, 'pctWeekend', T)).toBe(0)
    expect(excessLevel(3, 'pctWeekend', T)).toBe(1)
    expect(excessLevel(6, 'pctWeekend', T)).toBe(2)
    expect(excessLevel(12, 'pctWeekend', T)).toBe(3)
    expect(excessLevel(-8, 'pctWeekend', T)).toBe(0)
    expect(excessLevel(null, 'pctNight', T)).toBe(0)
  })
  it('pénibilité', () => {
    expect(excessLevel(0.05, 'penibilite', T)).toBe(1)
    expect(excessLevel(0.2, 'penibilite', T)).toBe(3)
  })
})

describe('doctorBalances', () => {
  const feb = datesOfMonth(2027, 2)
  const mar = datesOfMonth(2027, 3)
  const febWeekend = ['2027-02-06'] // samedi
  const febWeek = ['2027-02-02'] // mardi
  const base = [...forDates(febWeekend, ['J1', 'J2'], 'A'), ...forDates(febWeek, ['J1', 'J2'], 'A')] // 50 % week-end
  void feb

  it('closer : moins de week-ends en mars', () => {
    const a = [...base, ...forDates(['2027-03-02', '2027-03-09'], ['J1', 'J2'], 'A')]
    const r = doctorBalances({ assignments: a, doctors: [doc('A')], settings: S, year: 2027, month: 3 })
    const w = rowOf(r, 'A').indicators.pctWeekend
    expect(w.before).toBe(50)
    expect(w.after).toBe(25)
    expect(w.status).toBe('closer')
  })

  it('further : plus de week-ends en mars', () => {
    const a = [...base, ...forDates(['2027-03-06', '2027-03-13'], ['J1', 'J2'], 'A')]
    const r = doctorBalances({ assignments: a, doctors: [doc('A')], settings: S, year: 2027, month: 3 })
    const w = rowOf(r, 'A').indicators.pctWeekend
    expect(w.after).toBe(75)
    expect(w.status).toBe('further')
    expect(w.level).toBe(3)
  })

  it('ok : écart de moins de 3 points', () => {
    const all = [...feb, ...mar].filter((d) => d >= '2027-02-01')
    const jan = datesOfMonth(2027, 1)
    const dates = [...jan, ...all]
    const weekendJ1 = dates.filter((d) => [6, 7].includes(new Date(`${d}T00:00:00Z`).getUTCDay() || 7)).slice(0, 8)
    const a = dates.flatMap((d) => POSTS
      .filter((p) => !(p === 'J1' && weekendJ1.includes(d)))
      .map((p) => asg(d, p, 'A')))
    const r = doctorBalances({ assignments: a, doctors: [doc('A')], settings: S, year: 2027, month: 3 })
    const w = rowOf(r, 'A').indicators.pctWeekend
    expect(Math.abs(w.gap!)).toBeGreaterThan(0.5)
    expect(Math.abs(w.gap!)).toBeLessThan(3)
    expect(w.status).toBe('ok')
  })

  it('unknown : premier mois de la période (décembre 2026)', () => {
    const a = forDates(['2026-12-05', '2026-12-08'], ['J1', 'J2', 'N1'], 'A')
    const r = doctorBalances({ assignments: a, doctors: [doc('A')], settings: S, year: 2026, month: 12 })
    expect(r.targets).not.toBeNull()
    const ind = rowOf(r, 'A').indicators
    for (const k of BALANCE_INDICATORS) {
      expect(ind[k].before).toBeNull()
      expect(ind[k].after).not.toBeNull()
      expect(ind[k].status).toBe('unknown')
    }
  })

  it('médecin sans aucune heure : null, unknown, score 0', () => {
    const a = forDates(['2027-02-02'], ['J1'], 'A')
    const r = doctorBalances({ assignments: a, doctors: [doc('A'), doc('B')], settings: S, year: 2027, month: 3 })
    const b = rowOf(r, 'B')
    expect(b.score).toBe(0)
    for (const k of BALANCE_INDICATORS) {
      expect(b.indicators[k].after).toBeNull()
      expect(b.indicators[k].gap).toBeNull()
      expect(b.indicators[k].status).toBe('unknown')
      expect(b.indicators[k].level).toBe(0)
    }
  })

  it('mois antérieur à statsStart : pas de cibles', () => {
    const a = forDates(['2026-11-05'], ['J1', 'N1'], 'A')
    const r = doctorBalances({ assignments: a, doctors: [doc('A')], settings: S, year: 2026, month: 11 })
    expect(r.targets).toBeNull()
    expect(r.rows).toHaveLength(1)
    for (const k of BALANCE_INDICATORS) {
      expect(r.rows[0].indicators[k].status).toBe('unknown')
      expect(r.rows[0].indicators[k].after).toBeNull()
      expect(r.rows[0].indicators[k].target).toBeNull()
    }
  })

  it('tri par score décroissant, puis par nom ; externes et inactifs exclus', () => {
    const a = [
      ...forDates(['2027-03-06', '2027-03-07'], ['J1', 'J2'], 'Zoe'), // beaucoup de week-end
      ...forDates(['2027-03-02'], ['J1', 'J2'], 'Alice'),
      ...forDates(['2027-03-03'], ['J1', 'J2'], 'Bob'),
      ...forDates(['2027-03-02'], ['J3'], 'Ext'),
    ]
    const docs = [
      doc('Alice'), doc('Bob'), doc('Zoe'), doc('Ext', { isExternal: true }),
      doc('Parti', { endDate: '2027-02-15' }), doc('Futur', { startDate: '2027-04-01' }),
    ]
    const r = doctorBalances({ assignments: a, doctors: docs, settings: S, year: 2027, month: 3 })
    expect(r.rows.map((x) => x.doctorId)).toEqual(['Zoe', 'Alice', 'Bob'])
    expect(r.rows[0].score).toBeGreaterThan(r.rows[1].score)
  })
})

describe('isMonthComplete', () => {
  const full = () => datesOfMonth(2027, 2).flatMap((d) => POSTS.map((p) => asg(d, p, 'A')))
  it('vrai quand tout est pourvu', () => {
    expect(isMonthComplete(full(), 2027, 2)).toBe(true)
  })
  it('faux si une case manque ou est vide', () => {
    const a = full()
    expect(isMonthComplete(a.slice(1), 2027, 2)).toBe(false)
    expect(isMonthComplete([{ ...a[0], doctorId: null }, ...a.slice(1)], 2027, 2)).toBe(false)
  })
})
