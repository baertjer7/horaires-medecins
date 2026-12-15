import { describe, expect, it } from 'vitest'
import { medalsReport } from './medalsReport'
import { DEFAULT_SETTINGS, type Assignment, type Doctor, type PostCode } from './types'

const S = { ...DEFAULT_SETTINGS, statsStart: '2020-01-01' }
const doc = (id: string, over: Partial<Doctor> = {}): Doctor => ({
  id, displayName: id, shortName: id, color: '#000', role: 'utilisateur',
  isExternal: false, isOccasional: false, fixedDays: false, startDate: '2020-01-01', endDate: null, ...over,
})
let n = 0
const asg = (date: string, post: PostCode, doctorId: string | null): Assignment => ({ id: String(n++), date, post, doctorId })

describe('medalsReport', () => {
  const doctors = [doc('B'), doc('A'), doc('X', { isOccasional: true }), doc('Y', { isExternal: true }), doc('Old', { endDate: '2026-12-31' })]
  const list = [
    asg('2027-01-01', 'J1', 'A'), asg('2027-01-01', 'N1', 'A'), // 6
    asg('2027-05-01', 'J1', 'B'), // 2
    asg('2027-05-01', 'J2', 'X'), asg('2027-12-25', 'J1', 'X'), // hors stats : 2 shifts
    asg('2027-11-11', 'J1', 'Y'), // externe : 1 shift
    asg('2027-06-10', 'J1', 'A'), // pas férié
    asg('2026-12-25', 'N1', 'B'), // 2026 : pas dans l'année, mais dans les 12 mois
  ]
  const r = medalsReport({
    assignments: list, history: list, doctors, settings: S, year: 2027, today: '2027-12-20',
  })
  it('staff trié par nom, anciens partis avant l’année exclus', () => {
    expect(r.staff.map((x) => x.doctorId)).toEqual(['A', 'B'])
  })
  it('cases, points de l’année, points 12 mois, part, écart', () => {
    const a = r.staff[0]
    expect(a.cells.get('2027-01-01')).toEqual(['J', 'N'])
    expect(a.yearPoints).toBe(6)
    expect(a.points12).toBe(6) // fenêtre janv. 2027 – déc. 2027 : le 25/12/2026 de B est hors fenêtre
    expect(r.staff[1].points12).toBe(2)
    expect(r.share).toBe(4)
    expect(a.gap).toBe(2)
    expect(a.word).toBe('fair')
    expect(r.staff[1].word).toBe('fair')
  })
  it('hors statistiques : à part, sans part ni mot', () => {
    expect(r.outside.map((x) => x.doctorId)).toEqual(['X', 'Y'])
    expect(r.outside[0].yearPoints).toBe(5)
  })
  it('pied de page : fériés pris par les hors statistiques', () => {
    expect(r.outsideShifts).toBe(3)
    expect(r.totalShifts).toBe(6)
  })
  it('liste des fériés de l’année choisie', () => {
    expect(r.holidays).toHaveLength(12)
  })
  it('dernier Noël / Nouvel An travaillé', () => {
    expect(r.staff[1].lastNoel).toBe(2026)
    expect(r.staff[1].lastNouvelAn).toBeNull()
    expect(r.staff[0].lastNouvelAn).toBe(2027)
  })
})
