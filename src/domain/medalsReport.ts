import { balancePeriod } from './balance'
import { countsInStats } from './doctors'
import { holidayGapWord, holidayShare, lastWorkedYear, shiftLetters, shiftPoints, yearHolidays } from './medals'
import type { HolidayWord, ShiftLetter, YearHoliday } from './medals'
import { holidaysAround } from './calendar'
import { longWeekends, longWeekendShare, longWeekendShiftCount } from './longWeekends'
import type { Assignment, Doctor, IsoDate, Settings } from './types'

export interface MedalsRow {
  doctorId: string
  /** Shifts tenus par férié (date), en lettres J / N / X. */
  cells: Map<IsoDate, ShiftLetter[]>
  yearPoints: number
  /** Points sur les 12 derniers mois glissants ; `null` hors statistiques. */
  points12: number | null
  /** Écart à la part et mot : `null` hors statistiques ou sans part. */
  gap: number | null
  word: HolidayWord | null
  lastNoel: number | null
  lastNouvelAn: number | null
  /** Longs week-ends libres sur les 12 mois (staff) ; `null` hors statistiques ou sans bloc entièrement planifié. */
  lweFree: number | null
  /** Shifts tenus dans un long week-end sur les 12 mois (surtout utile hors statistiques). */
  lweShifts: number
}

export interface MedalsReport {
  holidays: YearHoliday[]
  staff: MedalsRow[]
  /** Médecins hors statistiques ayant tenu au moins un férié de l'année. */
  outside: MedalsRow[]
  /** Part (moyenne du staff sur 12 mois) ; `null` sans fenêtre. */
  share: number | null
  /** Moyenne des longs week-ends libres du staff sur 12 mois ; `null` sans bloc entièrement planifié. */
  lweMean: number | null
  /** Fériés de l'année tenus par les hors statistiques, sur l'ensemble des shifts de férié remplis. */
  outsideShifts: number
  totalShifts: number
}

/**
 * Rapport « Médailles » d'une année civile. La fenêtre de 12 mois se termine à la fin du mois courant
 * (ou en décembre pour une année passée). `history` : shifts des dates Or de toutes les années (dernier Noël / Nouvel An).
 */
export function medalsReport(input: {
  assignments: Assignment[]
  history: Assignment[]
  doctors: Doctor[]
  settings: Settings
  year: number
  today: IsoDate
}): MedalsReport {
  const { assignments, history, doctors, settings, year, today } = input
  const holidays = yearHolidays(year, settings.holidayOverrides)
  const dates = new Set(holidays.map((h) => h.date))
  const yearMap = holidaysAround(year, year, settings.holidayOverrides)
  const month = Number(today.slice(0, 4)) === year ? Number(today.slice(5, 7)) : 12
  const period = balancePeriod(year, month, settings.statsStart)
  const { points, share } = holidayShare({ assignments, doctors, settings, period, month: { year, month } })

  const lwe = longWeekendShare({ assignments, doctors, settings, period, month: { year, month } })
  const lweBlocks = period ? longWeekends(period, settings) : []

  const inYear = assignments.filter((a) => a.doctorId !== null && dates.has(a.date))
  const rowOf = (d: Doctor): MedalsRow => {
    const cells = new Map<IsoDate, ShiftLetter[]>()
    let yearPoints = 0
    for (const h of holidays) {
      const posts = inYear.filter((a) => a.doctorId === d.id && a.date === h.date).map((a) => a.post)
      if (posts.length === 0) continue
      cells.set(h.date, shiftLetters(posts))
      for (const post of posts) yearPoints += shiftPoints(h.date, post, yearMap, settings)
    }
    const staff = countsInStats(d)
    const p12 = points.get(d.id) ?? 0
    const gap = staff && share !== null ? p12 - share : null
    return {
      doctorId: d.id, cells, yearPoints,
      points12: staff ? p12 : null,
      gap,
      word: gap === null ? null : holidayGapWord(gap),
      lastNoel: lastWorkedYear(history, d.id, 'noel', today),
      lastNouvelAn: lastWorkedYear(history, d.id, 'nouvel-an', today),
      lweFree: staff && lwe.mean !== null ? (lwe.free.get(d.id) ?? null) : null,
      lweShifts: longWeekendShiftCount(assignments, lweBlocks, d.id),
    }
  }

  const byName = (a: Doctor, b: Doctor) => a.displayName.localeCompare(b.displayName, 'fr')
  const inYearDoctor = (d: Doctor) => d.startDate <= `${year}-12-31` && (d.endDate === null || d.endDate >= `${year}-01-01`)
  const staff = doctors.filter((d) => countsInStats(d) && inYearDoctor(d)).sort(byName).map(rowOf)
  const outside = doctors.filter((d) => !countsInStats(d)).sort(byName).map(rowOf).filter((r) => r.cells.size > 0 || r.lweShifts > 0)

  const staffIds = new Set(doctors.filter(countsInStats).map((d) => d.id))
  const outsideShifts = inYear.filter((a) => !staffIds.has(a.doctorId!)).length
  return { holidays, staff, outside, share, lweMean: lwe.mean, outsideShifts, totalShifts: inYear.length }
}
