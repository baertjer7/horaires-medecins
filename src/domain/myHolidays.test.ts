import { describe, expect, it } from 'vitest'
import { myHolidaysCard } from './myHolidays'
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
    asg('2027-01-01', 'J1', 'A'), asg('2027-01-01', 'N1', 'A'), // 6
    asg('2026-12-25', 'J1', 'A'), // 3 : dans la fenêtre de 12 mois (mars 2027), pas dans l'année 2027
    asg('2026-07-21', 'J1', 'B'), // 2
    asg('2026-07-21', 'J2', 'Z'), // hors stats : ni part ni point
    asg('2027-02-02', 'J1', 'A'), // pas férié
  ]
  const card = myHolidaysCard({
    assignments: list, history: list, doctors, settings: S, doctorId: 'A', today: '2027-03-15',
  })!
  it('année civile, points de l’année', () => {
    expect(card.year).toBe(2027)
    expect(card.yearPoints).toBe(6)
    expect(card.counts).toEqual({ or: 1, argent: 0, bronze: 0 })
  })
  it('part sur 12 mois : mes points, moyenne du staff, écart, mot, bande anonyme', () => {
    expect(card.points12).toBe(9)
    expect(card.share).toBe(11 / 3)
    expect(card.word).toBe('over')
    expect(card.gap).toBeCloseTo(9 - 11 / 3)
    expect(card.strip.points.sort((a, b) => a - b)).toEqual([0, 2, 9]) // pas de nom, pas de hors-stat
    expect(card.strip.me).toBe(9)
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
