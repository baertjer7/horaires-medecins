import { describe, expect, it } from 'vitest'
import { computeLeaveStats } from './leaveStats'
import type { Doctor, LeaveRequest, SchoolHoliday } from './types'

const doc = (id: string, over: Partial<Doctor> = {}): Doctor => ({
  id,
  displayName: id,
  shortName: id,
  color: '#000',
  role: 'utilisateur',
  isExternal: false, isOccasional: false,
  fixedDays: false,
  startDate: '2020-01-01',
  endDate: null,
  ...over,
})
const leave = (
  id: string,
  doctorId: string,
  startDate: string,
  endDate: string,
  status: LeaveRequest['status'] = 'valide',
): LeaveRequest => ({ id, doctorId, startDate, endDate, status, lastMinute: false })

const paques: SchoolHoliday = { label: 'Pâques', startDate: '2027-03-29', endDate: '2027-04-11' }

describe('computeLeaveStats', () => {
  it('compte les jours validés et ceux en vacances scolaires', () => {
    const r = computeLeaveStats({
      year: 2027,
      leaves: [leave('1', 'a', '2027-04-02', '2027-04-10')],
      doctors: [doc('a')],
      schoolHolidays: [paques],
    })
    expect(r.rows[0].validatedDays).toBe(9)
    expect(r.rows[0].schoolHolidayDays).toBe(9)
    expect(r.rows[0].pctSchoolHoliday).toBe(100)
  })

  it('une demande retirée (annulée) ou en attente ne compte ni en jours ni en refus', () => {
    const r = computeLeaveStats({
      year: 2027,
      leaves: [
        leave('1', 'a', '2027-04-02', '2027-04-10', 'annule'),
        leave('2', 'a', '2027-05-02', '2027-05-03', 'en_attente'),
      ],
      doctors: [doc('a')],
      schoolHolidays: [paques],
    })
    expect(r.rows[0].validatedDays).toBe(0)
    expect(r.rows[0].refusedRequests).toBe(0)
  })

  it('congé à cheval sur deux années', () => {
    const input = {
      leaves: [leave('1', 'a', '2027-12-28', '2028-01-03')],
      doctors: [doc('a')],
      schoolHolidays: [],
    }
    expect(computeLeaveStats({ year: 2027, ...input }).rows[0].validatedDays).toBe(4)
    expect(computeLeaveStats({ year: 2028, ...input }).rows[0].validatedDays).toBe(3)
  })

  it('compte les refus et ceux en vacances, par année de startDate', () => {
    const r = computeLeaveStats({
      year: 2027,
      leaves: [
        leave('1', 'a', '2027-04-05', '2027-04-06', 'refuse'),
        leave('2', 'a', '2027-06-05', '2027-06-06', 'refuse'),
        leave('3', 'a', '2026-12-30', '2027-01-02', 'refuse'),
      ],
      doctors: [doc('a')],
      schoolHolidays: [paques],
    })
    expect(r.rows[0].refusedRequests).toBe(2)
    expect(r.rows[0].refusedInSchoolHoliday).toBe(1)
  })

  it('ne compte pas deux fois un jour couvert par des vacances qui se chevauchent', () => {
    const r = computeLeaveStats({
      year: 2027,
      leaves: [leave('1', 'a', '2027-04-02', '2027-04-04')],
      doctors: [doc('a')],
      schoolHolidays: [paques, { label: 'Bis', startDate: '2027-04-01', endDate: '2027-04-20' }],
    })
    expect(r.rows[0].schoolHolidayDays).toBe(3)
  })

  it('ratioToGroup, moyenne non pondérée, externes et inactifs exclus', () => {
    const r = computeLeaveStats({
      year: 2027,
      leaves: [
        leave('1', 'a', '2027-02-01', '2027-02-02'),
        leave('2', 'b', '2027-02-01', '2027-02-06'),
        leave('3', 'x', '2027-02-01', '2027-02-10'),
        leave('4', 'a', '2027-03-01', '2027-03-01', 'en_attente'),
      ],
      doctors: [
        doc('a'),
        doc('b'),
        doc('x', { isExternal: true }),
        doc('o', { isOccasional: true }),
        doc('old', { endDate: '2026-12-31' }),
      ],
      schoolHolidays: [],
    })
    expect(r.rows.map((x) => x.doctorId)).toEqual(['a', 'b'])
    expect(r.group.validatedDays).toBe(4)
    expect(r.rows[0].ratioToGroup).toBe(0.5)
    expect(r.rows[1].ratioToGroup).toBe(1.5)
    expect(r.group.pctSchoolHoliday).toBe(0)
    expect(r.rows[0].pctSchoolHoliday).toBe(0)
  })

  it('zéro jour : pct et ratio null, groupe sans ligne null', () => {
    const r = computeLeaveStats({ year: 2027, leaves: [], doctors: [doc('a')], schoolHolidays: [] })
    expect(r.rows[0].pctSchoolHoliday).toBeNull()
    expect(r.rows[0].ratioToGroup).toBeNull()
    expect(r.group.validatedDays).toBe(0)
    const e = computeLeaveStats({ year: 2027, leaves: [], doctors: [], schoolHolidays: [] })
    expect(e.group).toEqual({ validatedDays: null, pctSchoolHoliday: null, refusedRequests: null })
  })
})
