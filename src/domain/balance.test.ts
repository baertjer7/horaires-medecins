import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, type Assignment, type Doctor, type PostCode } from './types'
import { datesOfMonth, isWeekendPost } from './calendar'
import {
  BALANCE_INDICATORS, cumulativePeriod, doctorBalances, excessCells, excessLevel, isMonthComplete,
  penibiliteWord, previousCumulativePeriod, structuralTargets,
} from './balance'

const S = DEFAULT_SETTINGS
const T = S.thresholds
const POSTS: PostCode[] = ['J1', 'J2', 'J3', 'N1', 'N2']
const doc = (id: string, over: Partial<Doctor> = {}): Doctor => ({
  id, displayName: id, shortName: id, color: '#000', role: 'utilisateur',
  isExternal: false, isOccasional: false, fixedDays: false, startDate: '2020-01-01', endDate: null, ...over,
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
  it('cumulativePeriod : année bissextile et statsStart en cours de mois', () => {
    expect(cumulativePeriod(2028, 2, '2026-12-01')!.to).toBe('2028-02-29')
    expect(cumulativePeriod(2027, 3, '2027-02-10')).toEqual({ from: '2027-02-10', to: '2027-03-31' })
    expect(cumulativePeriod(2027, 1, '2027-02-10')).toBeNull()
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

describe('structuralTargets : période à cheval sur deux années', () => {
  it('du 2026-12-01 au 2027-01-31 (fériés des deux années)', () => {
    const t = structuralTargets({ from: '2026-12-01', to: '2027-01-31' }, S)
    // 62 jours ; fériés : 24/12, 25/12, 31/12 (2026) et 01/01 (2027) → 4 jours sur 62
    expect(t.pctHoliday).toBeCloseTo((4 / 62) * 100, 6)
    expect(t.pctNight).toBeCloseTo(42.105, 2)
    expect(t.penibilite).toBeGreaterThan(1.2)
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
    expect(excessLevel(0.1, 'penibilite', T)).toBe(2)
    expect(excessLevel(0.2, 'penibilite', T)).toBe(3)
  })
})

describe('doctorBalances', () => {
  const febWeekend = ['2027-02-06'] // samedi
  const febWeek = ['2027-02-02'] // mardi
  const base = [...forDates(febWeekend, ['J1', 'J2'], 'A'), ...forDates(febWeek, ['J1', 'J2'], 'A')] // 50 % week-end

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

  // janvier à mars 2027 : 90 jours × 57 h = 5130 h théoriques
  const fullQuarter = (skipWeekendJ1: number): Assignment[] => {
    const dates = [1, 2, 3].flatMap((m) => datesOfMonth(2027, m))
    const skipped = dates.filter((d) => isWeekendPost(d, 'J1')).slice(0, skipWeekendJ1)
    return dates.flatMap((d) => POSTS
      .filter((p) => !(p === 'J1' && skipped.includes(d)))
      .map((p) => asg(d, p, 'A')))
  }
  const quarterGap = (settings = S) => {
    const r = doctorBalances({ assignments: fullQuarter(8), doctors: [doc('A')], settings, year: 2027, month: 3 })
    return rowOf(r, 'A').indicators.pctWeekend
  }

  it('ok : écart de moins de 3 points', () => {
    const W = (structuralTargets({ from: '2027-01-01', to: '2027-03-31' }, S).pctWeekend / 100) * 5130
    const expected = ((W - 96) / (5130 - 96) - W / 5130) * 100
    const w = quarterGap()
    expect(w.gap).toBeCloseTo(expected, 9)
    expect(Math.abs(expected)).toBeLessThan(3)
    expect(w.status).toBe('ok')
  })

  it('un écart exactement égal au seuil orange n\'est pas « ok »', () => {
    const gap = Math.abs(quarterGap().gap!)
    const w = quarterGap({ ...S, thresholds: { ...S.thresholds, pct_orange: gap } })
    expect(w.status).not.toBe('ok')
  })

  it('same : médecin sans shift ce mois-ci, écart inchangé', () => {
    const a = [...base, ...forDates(['2027-03-02'], ['J1'], 'B')]
    const r = doctorBalances({ assignments: a, doctors: [doc('A'), doc('B')], settings: S, year: 2027, month: 3 })
    const w = rowOf(r, 'A').indicators.pctWeekend
    expect(w.before).toBe(50)
    expect(w.after).toBe(50)
    expect(w.status).toBe('same')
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
      ...forDates(['2027-03-04'], ['J3'], 'Occ'),
    ]
    const docs = [
      doc('Alice'), doc('Bob'), doc('Zoe'), doc('Ext', { isExternal: true }), doc('Occ', { isOccasional: true }),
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

describe('excessCells', () => {
  // Janvier 2027 : A tient tous les shifts de week-end, plus lundi 4 et mardi 5 en J1 ; B et C se partagent le reste.
  const january = datesOfMonth(2027, 1)
  const month: Assignment[] = january.flatMap((d) =>
    POSTS.map((p, i) => {
      const special = (d === '2027-01-04' || d === '2027-01-05') && p === 'J1'
      const holder = isWeekendPost(d, p) || special ? 'A' : i % 2 === 0 ? 'B' : 'C'
      return asg(d, p, holder)
    }),
  )
  const doctors = ['A', 'B', 'C'].map((id) => doc(id))
  const { targets, rows } = doctorBalances({ assignments: month, doctors, settings: S, year: 2027, month: 1 })
  const cells = (indicator: Parameters<typeof excessCells>[0]['indicator'], balances = rows) =>
    excessCells({ assignments: month, balances, targets: targets!, settings: S, year: 2027, month: 1, indicator })
  const levelOfA = rowOf({ targets, rows }, 'A')

  it('week-ends : seulement les shifts de week-end du médecin en excès, avec son niveau', () => {
    const got = cells('pctWeekend')
    expect(levelOfA.indicators.pctWeekend.level).toBeGreaterThan(0)
    const expected = month.filter((a) => a.doctorId === 'A' && isWeekendPost(a.date, a.post))
    expect(got.size).toBe(expected.length)
    for (const a of expected) expect(got.get(`${a.date}|${a.post}`)).toBe(levelOfA.indicators.pctWeekend.level)
    expect(got.has('2027-01-04|J1')).toBe(false)
  })

  it('un médecin dans la cible ou sous la cible n’a aucune case', () => {
    const none = cells('pctWeekend').keys()
    for (const key of none) expect(month.find((a) => `${a.date}|${a.post}` === key)!.doctorId).toBe('A')
    expect(rowOf({ targets, rows }, 'B').indicators.pctWeekend.level).toBe(0)
  })

  it('nuits : seulement les nuits de C (seul au-dessus du seuil), avec son niveau', () => {
    const nightMonth = january.flatMap((d) =>
      POSTS.map((p) => asg(d, p, p.startsWith('N') ? 'C' : p === 'J1' ? 'A' : 'B')),
    )
    const b = doctorBalances({ assignments: nightMonth, doctors, settings: S, year: 2027, month: 1 })
    const levelC = rowOf(b, 'C').indicators.pctNight.level
    expect(levelC).toBeGreaterThan(0)
    expect(rowOf(b, 'A').indicators.pctNight.level).toBe(0)
    const got = excessCells({
      assignments: nightMonth, balances: b.rows, targets: b.targets!, settings: S, year: 2027, month: 1, indicator: 'pctNight',
    })
    expect(got.size).toBe(january.length * 2)
    for (const [key, level] of got) {
      const [date, post] = key.split('|')
      expect(['N1', 'N2']).toContain(post)
      expect(nightMonth.find((a) => a.date === date && a.post === post)!.doctorId).toBe('C')
      expect(level).toBe(levelC)
    }
  })

  it('seuil exact : un écart égal au seuil orange est retenu (niveau 1), juste en dessous non', () => {
    const base = rowOf({ targets, rows }, 'A')
    const withGap = (gap: number) => [{
      ...base,
      indicators: {
        ...base.indicators,
        pctWeekend: { ...base.indicators.pctWeekend, gap, level: excessLevel(gap, 'pctWeekend', T) },
      },
    }]
    const atOrange = cells('pctWeekend', withGap(T.pct_orange))
    expect(atOrange.size).toBeGreaterThan(0)
    for (const level of atOrange.values()) expect(level).toBe(1)
    expect(cells('pctWeekend', withGap(T.pct_orange - 0.01)).size).toBe(0)
    for (const level of cells('pctWeekend', withGap(T.pct_rouge)).values()) expect(level).toBe(2)
    for (const level of cells('pctWeekend', withGap(2 * T.pct_rouge)).values()) expect(level).toBe(3)
  })

  it('pénibilité : un mardi de jour (coef 1,0) n’est pas retenu, un samedi (1,5) l’est', () => {
    const got = cells('penibilite')
    expect(levelOfA.indicators.penibilite.level).toBeGreaterThan(0)
    expect(targets!.penibilite).toBeGreaterThan(1.0)
    expect(targets!.penibilite).toBeLessThan(1.5)
    expect(got.has('2027-01-05|J1')).toBe(false)
    expect(got.get('2027-01-09|J1')).toBe(levelOfA.indicators.penibilite.level)
  })

  it('ignore les cases vides', () => {
    const withEmpty = month.map((a) => (a.date === '2027-01-09' && a.post === 'J3' ? { ...a, doctorId: null } : a))
    const got = excessCells({
      assignments: withEmpty, balances: rows, targets: targets!, settings: S, year: 2027, month: 1, indicator: 'pctWeekend',
    })
    expect(got.has('2027-01-09|J3')).toBe(false)
  })
})

describe('écart en shifts et pénibilité en mots', () => {
  const jan = (days: number[], post: PostCode, id: string) =>
    days.map((d) => asg(`2027-01-${String(d).padStart(2, '0')}`, post, id))
  const run = (assignments: Assignment[], ids: string[]) =>
    doctorBalances({ assignments, doctors: ids.map((i) => doc(i)), settings: S, year: 2027, month: 1 })

  it('shiftGap nuits : +2 pour 6 nuits sur 10 shifts (cible ≈ 42 %)', () => {
    const a = [...jan([4, 5, 6, 7, 8, 11], 'N1', 'A'), ...jan([12, 13, 14, 15], 'J1', 'A')]
    expect(rowOf(run(a, ['A']), 'A').indicators.pctNight.shiftGap).toBe(2)
  })

  it('shiftGap nuits : −4 pour 4 nuits sur 19 shifts', () => {
    const a = [...jan([4, 5, 6, 7], 'N1', 'A'), ...jan([11, 12, 13, 14, 15, 18, 19, 20, 21, 22, 25, 26, 27, 28, 29], 'J1', 'A')]
    expect(rowOf(run(a, ['A']), 'A').indicators.pctNight.shiftGap).toBe(-4)
  })

  it('shiftGap week-ends : compte les shifts de week-end', () => {
    const a = [...jan([2, 3, 9, 10], 'J1', 'A'), ...jan([4, 5], 'J1', 'A')] // 4 week-ends sur 6
    const w = rowOf(run(a, ['A']), 'A').indicators.pctWeekend
    expect(w.shiftGap).toBe(4 - Math.round((w.target! / 100) * 6))
  })

  it('shiftGap : null pour la pénibilité et pour un médecin sans shift', () => {
    const r = run(jan([4], 'J1', 'A'), ['A', 'B'])
    expect(rowOf(r, 'A').indicators.penibilite.shiftGap).toBeNull()
    expect(rowOf(r, 'B').indicators.pctNight.shiftGap).toBeNull()
    expect(rowOf(r, 'B').indicators.pctWeekend.shiftGap).toBeNull()
  })

  it('penibiliteWord', () => {
    const ib = (gap: number | null) => ({
      before: null, after: null, target: null, gap, shiftGap: null, status: 'unknown' as const, level: 0 as const,
    })
    expect(penibiliteWord(ib(0.03), T)).toBe('ok')
    expect(penibiliteWord(ib(0.06), T)).toBe('aLittleTooHeavy')
    expect(penibiliteWord(ib(0.12), T)).toBe('muchTooHeavy')
    expect(penibiliteWord(ib(-0.07), T)).toBe('tooLight')
    expect(penibiliteWord(ib(-0.03), T)).toBe('ok')
    expect(penibiliteWord(ib(null), T)).toBe('unknown')
  })
})
