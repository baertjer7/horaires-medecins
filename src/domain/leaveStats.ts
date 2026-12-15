import { addDays } from './calendar'
import { countsInStats } from './doctors'
import type { Doctor, IsoDate, LeaveRequest, SchoolHoliday } from './types'

export interface LeaveMetrics {
  doctorId: string
  validatedDays: number
  schoolHolidayDays: number
  pctSchoolHoliday: number | null
  refusedRequests: number
  refusedInSchoolHoliday: number
  ratioToGroup: number | null
}

export interface LeaveStatsGroup {
  validatedDays: number | null
  pctSchoolHoliday: number | null
  refusedRequests: number | null
}

const mean = (values: number[]): number | null =>
  values.length === 0 ? null : values.reduce((s, v) => s + v, 0) / values.length

function daysInYear(start: IsoDate, end: IsoDate, year: number): IsoDate[] {
  const from = start > `${year}-01-01` ? start : `${year}-01-01`
  const to = end < `${year}-12-31` ? end : `${year}-12-31`
  const days: IsoDate[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d)
  return days
}

export function computeLeaveStats(input: {
  year: number
  leaves: LeaveRequest[]
  doctors: Doctor[]
  schoolHolidays: SchoolHoliday[]
}): { rows: LeaveMetrics[]; group: LeaveStatsGroup } {
  const { year, leaves, doctors, schoolHolidays } = input
  const yearStart = `${year}-01-01`
  const yearEnd = `${year}-12-31`

  // Ensemble de jours : deux périodes qui se chevauchent ne comptent qu'une fois.
  const schoolDays = new Set<IsoDate>()
  for (const h of schoolHolidays) {
    for (const d of daysInYear(h.startDate, h.endDate, year)) schoolDays.add(d)
  }
  const overlapsSchool = (start: IsoDate, end: IsoDate): boolean =>
    schoolHolidays.some((h) => h.startDate <= end && h.endDate >= start)

  const active = doctors.filter(
    (d) => countsInStats(d) && d.startDate <= yearEnd && (d.endDate === null || d.endDate >= yearStart),
  )

  const base = active.map((doc) => {
    const mine = leaves.filter((l) => l.doctorId === doc.id)
    const validDays = new Set<IsoDate>()
    for (const l of mine) {
      if (l.status !== 'valide') continue
      for (const d of daysInYear(l.startDate, l.endDate, year)) validDays.add(d)
    }
    let schoolHolidayDays = 0
    for (const d of validDays) if (schoolDays.has(d)) schoolHolidayDays++
    const refused = mine.filter(
      (l) => l.status === 'refuse' && l.startDate >= yearStart && l.startDate <= yearEnd,
    )
    return {
      doctorId: doc.id,
      validatedDays: validDays.size,
      schoolHolidayDays,
      pctSchoolHoliday: validDays.size === 0 ? null : (schoolHolidayDays / validDays.size) * 100,
      refusedRequests: refused.length,
      refusedInSchoolHoliday: refused.filter((l) => overlapsSchool(l.startDate, l.endDate)).length,
    }
  })

  const groupDays = mean(base.map((r) => r.validatedDays))
  const group: LeaveStatsGroup = {
    validatedDays: groupDays,
    pctSchoolHoliday: mean(base.flatMap((r) => (r.pctSchoolHoliday === null ? [] : [r.pctSchoolHoliday]))),
    refusedRequests: mean(base.map((r) => r.refusedRequests)),
  }
  const rows = base.map((r) => ({
    ...r,
    ratioToGroup: groupDays ? r.validatedDays / groupDays : null,
  }))
  return { rows, group }
}
