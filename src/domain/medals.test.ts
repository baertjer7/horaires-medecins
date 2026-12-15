import { describe, expect, it } from 'vitest'
import { holidaysAround } from './calendar'
import {
  holidayGapWord, holidayPointsByDoctor, holidayShare, lastWorkedYear, medalOf, orHistoryDates, orLastYearsOnDay,
  compareRotation, shiftLetters, yearHolidays, MEDAL_POINTS,
} from './medals'
import { DEFAULT_SETTINGS, type Assignment, type Doctor, type PostCode } from './types'

const S = DEFAULT_SETTINGS
const none = { added: [], removed: [] }
const doc = (id: string, over: Partial<Doctor> = {}): Doctor => ({
  id, displayName: id, shortName: id, color: '#000', role: 'utilisateur',
  isExternal: false, isOccasional: false, fixedDays: false, startDate: '2020-01-01', endDate: null, ...over,
})
let n = 0
const asg = (date: string, post: PostCode, doctorId: string | null): Assignment => ({ id: String(n++), date, post, doctorId })

describe('medalOf', () => {
  const h = holidaysAround(2027, 2027, none)
  it('Or : réveillons, Noël, Nouvel An', () => {
    for (const d of ['2027-12-24', '2027-12-25', '2027-12-31', '2027-01-01']) expect(medalOf(d, h)).toBe('or')
  })
  it('Argent : Pâques (lundi), 1er mai, Ascension, Pentecôte (lundi), 21/07, 15/08', () => {
    // Pâques 2027 : 28 mars → lundi 29 mars, Ascension 6 mai, lundi de Pentecôte 17 mai
    for (const d of ['2027-03-29', '2027-05-01', '2027-05-06', '2027-05-17', '2027-07-21', '2027-08-15']) {
      expect(medalOf(d, h), d).toBe('argent')
    }
  })
  it('Bronze : 01/11 et 11/11', () => {
    expect(medalOf('2027-11-01', h)).toBe('bronze')
    expect(medalOf('2027-11-11', h)).toBe('bronze')
  })
  it('un férié ajouté à la main vaut Bronze, un jour ordinaire ou retiré : rien', () => {
    const o = holidaysAround(2027, 2027, { added: ['2027-02-02'], removed: ['2027-11-11'] })
    expect(medalOf('2027-02-02', o)).toBe('bronze')
    expect(medalOf('2027-11-11', o)).toBeNull()
    expect(medalOf('2027-03-03', o)).toBeNull()
  })
  it('points 3 / 2 / 1', () => {
    expect(MEDAL_POINTS).toEqual({ or: 3, argent: 2, bronze: 1 })
  })
})

describe('yearHolidays', () => {
  it('liste chronologique avec médaille', () => {
    const list = yearHolidays(2027, none)
    expect(list).toHaveLength(12)
    expect(list[0]).toMatchObject({ date: '2027-01-01', medal: 'or' })
    expect(list.at(-1)).toMatchObject({ date: '2027-12-31', medal: 'or' })
    expect(list.map((x) => x.date)).toEqual([...list.map((x) => x.date)].sort())
  })
})

describe('points', () => {
  const h = holidaysAround(2027, 2027, none)
  it('chaque shift tenu un férié rapporte les points de la médaille (jour, nuit et X)', () => {
    const list = [
      asg('2027-12-25', 'J1', 'A'), asg('2027-12-25', 'N1', 'A'), asg('2027-12-25', 'J3', 'A'), // 9
      asg('2027-05-01', 'J2', 'A'), // 2
      asg('2027-11-01', 'N2', 'B'), // 1
      asg('2027-06-10', 'J1', 'A'), // pas férié
    ]
    const p = holidayPointsByDoctor({ assignments: list, holidays: h, period: { from: '2027-01-01', to: '2027-12-31' } })
    expect(p.get('A')).toBe(11)
    expect(p.get('B')).toBe(1)
  })
  it('hors période et sans titulaire : ignoré', () => {
    const list = [asg('2026-12-25', 'J1', 'A'), asg('2027-12-25', 'J1', null)]
    const p = holidayPointsByDoctor({ assignments: list, holidays: h, period: { from: '2027-01-01', to: '2027-12-31' } })
    expect(p.size).toBe(0)
  })
})

describe('part et écart', () => {
  const period = { from: '2027-01-01', to: '2027-12-31' }
  it('part = moyenne des médecins du staff actifs ce mois-ci ; hors statistiques et partis exclus', () => {
    const doctors = [
      doc('A'), doc('B'), doc('C', { endDate: '2027-03-31' }), doc('E', { isExternal: true }), doc('O', { isOccasional: true }),
    ]
    const list = [
      asg('2027-12-25', 'J1', 'A'), asg('2027-12-25', 'N1', 'A'), // 6
      asg('2027-11-01', 'J1', 'B'), // 1
      asg('2027-12-24', 'J1', 'C'), // 3, parti : exclu de la part
      asg('2027-12-31', 'J1', 'E'), asg('2027-12-31', 'N1', 'O'), // hors statistiques
    ]
    const r = holidayShare({ assignments: list, doctors, settings: S, period, month: { year: 2027, month: 12 } })
    expect(r.staffIds.sort()).toEqual(['A', 'B'])
    expect(r.share).toBe(3.5)
    expect(r.points.get('A')).toBe(6)
  })
  it('sans période ou sans staff : pas de part', () => {
    const r = holidayShare({ assignments: [], doctors: [doc('A')], settings: S, period: null, month: { year: 2027, month: 1 } })
    expect(r.share).toBeNull()
  })
  it('mot : |écart| ≤ 2 → juste', () => {
    expect(holidayGapWord(2)).toBe('fair')
    expect(holidayGapWord(-2)).toBe('fair')
    expect(holidayGapWord(2.01)).toBe('over')
    expect(holidayGapWord(-3)).toBe('under')
  })
})

describe('rotation Or', () => {
  const hist = [
    asg('2024-12-25', 'J1', 'A'), asg('2025-12-25', 'J1', 'B'), asg('2025-12-24', 'N1', 'A'), asg('2026-01-01', 'J1', 'A'),
    asg('2027-12-25', 'J1', 'C'),
  ]
  it('orHistoryDates : 4 dates par année', () => {
    expect(orHistoryDates(2025, 2026)).toEqual([
      '2025-01-01', '2025-12-24', '2025-12-25', '2025-12-31', '2026-01-01', '2026-12-24', '2026-12-25', '2026-12-31',
    ])
  })
  it('dernière année par médecin sur ce jour-mois, avant l’année de la date visée', () => {
    const m = orLastYearsOnDay(hist, '2027-12-25')
    expect(m.get('A')).toBe(2024)
    expect(m.get('B')).toBe(2025)
    expect(m.has('C')).toBe(false) // l'année visée elle-même ne compte pas
  })
  it('compareRotation : jamais d’abord, puis le plus ancien', () => {
    const sorted = [{ y: 2025 }, { y: undefined }, { y: 2024 }].sort((a, b) => compareRotation(a.y, b.y))
    expect(sorted.map((x) => x.y)).toEqual([undefined, 2024, 2025])
  })
  it('dernier Noël / Nouvel An travaillé : réveillons inclus, date future exclue', () => {
    expect(lastWorkedYear(hist, 'A', 'noel', '2027-06-01')).toBe(2025) // 24/12/2025
    expect(lastWorkedYear(hist, 'B', 'noel', '2027-06-01')).toBe(2025)
    expect(lastWorkedYear(hist, 'A', 'nouvel-an', '2027-06-01')).toBe(2026)
    expect(lastWorkedYear(hist, 'C', 'noel', '2027-06-01')).toBeNull()
    expect(lastWorkedYear(hist, 'C', 'noel', '2027-12-25')).toBe(2027)
  })
})

describe('shiftLetters', () => {
  it('J, N, X sans doublon', () => {
    expect(shiftLetters(['N1', 'J1', 'J2', 'J3'])).toEqual(['J', 'N', 'X'])
    expect(shiftLetters([])).toEqual([])
  })
})

import { myHolidaysYear, nextPlannedHoliday } from './medals'

describe('Mes fériés', () => {
  const mine = [
    asg('2027-01-01', 'J1', 'A'), // fait
    asg('2027-05-06', 'N1', 'A'), asg('2027-05-06', 'J3', 'A'), // Ascension, prévu
    asg('2027-12-25', 'J2', 'A'), // prévu
    asg('2027-12-25', 'J1', 'B'), // un autre : ignoré
    asg('2027-06-10', 'J1', 'A'), // pas un férié
  ]
  const r = myHolidaysYear({ assignments: mine, doctorId: 'A', year: 2027, today: '2027-04-01', overrides: none })
  it('liste de l’année : statut et lettres', () => {
    expect(r.rows).toHaveLength(12)
    expect(r.rows[0]).toMatchObject({ date: '2027-01-01', status: 'fait', letters: ['J'] })
    const asc = r.rows.find((x) => x.date === '2027-05-06')!
    expect(asc).toMatchObject({ status: 'prevu', letters: ['N', 'X'], medal: 'argent' })
    expect(r.rows.find((x) => x.date === '2027-11-01')).toMatchObject({ status: 'none', letters: [] })
  })
  it('compte de médailles (fériés tenus) et points de l’année, prévus compris', () => {
    expect(r.counts).toEqual({ or: 2, argent: 1, bronze: 0 })
    expect(r.yearPoints).toBe(3 + 4 + 3)
  })
  it('un shift le jour même est « prévu » ; la veille, « fait »', () => {
    const t = myHolidaysYear({ assignments: mine, doctorId: 'A', year: 2027, today: '2027-05-06', overrides: none })
    expect(t.rows.find((x) => x.date === '2027-05-06')!.status).toBe('prevu')
    const u = myHolidaysYear({ assignments: mine, doctorId: 'A', year: 2027, today: '2027-05-07', overrides: none })
    expect(u.rows.find((x) => x.date === '2027-05-06')!.status).toBe('fait')
  })
  it('prochain férié prévu, y compris sur l’année suivante ; null sinon', () => {
    expect(nextPlannedHoliday({ assignments: mine, doctorId: 'A', today: '2027-04-01', overrides: none })).toMatchObject({
      date: '2027-05-06', label: 'Ascension', medal: 'argent',
    })
    const jan = [...mine, asg('2028-01-01', 'N1', 'A')]
    expect(nextPlannedHoliday({ assignments: jan, doctorId: 'A', today: '2027-12-26', overrides: none })!.date).toBe('2028-01-01')
    expect(nextPlannedHoliday({ assignments: mine, doctorId: 'A', today: '2027-12-26', overrides: none })).toBeNull()
  })
})

import { mergeOrHistory, isOrDate } from './medals'
describe('mergeOrHistory', () => {
  it('ne garde que les dates Or, sans doublon', () => {
    const a = asg('2026-12-25', 'J1', 'A')
    const merged = mergeOrHistory([a, asg('2026-12-26', 'J1', 'A')], [{ ...a, id: 'autre' }, asg('2027-01-01', 'N1', 'B')])
    expect(merged.map((x) => `${x.date}|${x.post}`).sort()).toEqual(['2026-12-25|J1', '2027-01-01|N1'])
    expect(isOrDate('2026-12-24')).toBe(true)
    expect(isOrDate('2026-11-11')).toBe(false)
  })
})
