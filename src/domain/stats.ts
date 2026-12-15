import { holidaysAround, isHolidayPost, isWeekendPost, partOf, postHours, weekday } from './calendar'
import { countsInStats } from './doctors'
import { coefficientFor } from './penibilite'
import { structuralTargets } from './structural'
import type { Assignment, Doctor, IsoDate, Settings, Thresholds } from './types'

export interface Period { from: IsoDate; to: IsoDate }

export interface DoctorMetrics {
  doctorId: string
  totalHours: number
  posts: number
  nightHours: number
  nightPosts: number
  weekendHours: number
  weekendPosts: number
  holidayHours: number
  holidayCount: number
  /** Normalisée : moyenne pondérée des coefficients ÷ celle de la période (1 = part équitable). */
  penibilite: number | null
  pctNight: number | null
  pctWeekend: number | null
  pctHoliday: number | null
  activeMonths: number
  monthlyAvgHours: number | null
  monthlyAvgPosts: number | null
  weekdayHours: Record<1 | 2 | 3 | 4 | 5 | 6 | 7, { jour: number; nuit: number }>
  j3Hours: number
}

export interface GroupMetrics {
  pctNight: number | null
  pctWeekend: number | null
  pctHoliday: number | null
  penibilite: number | null
  monthlyAvgHours: number | null
}

/**
 * Rogne une période au premier jour compté (`stats_start`) ; `null` si elle est entièrement antérieure.
 * Seul point d'entrée pour toute période statistique.
 */
export function clipToStatsStart(period: Period, statsStart: IsoDate): Period | null {
  const from = period.from > statsStart ? period.from : statsStart
  return from > period.to ? null : { from, to: period.to }
}

/** Période statistique d'une année : de max(1er janvier, stats_start) à `to` (31/12 par défaut) ; `null` si vide. */
export function statsPeriod(year: number, statsStart: IsoDate, to: IsoDate = `${year}-12-31`): Period | null {
  return clipToStatsStart({ from: `${year}-01-01`, to: to < `${year}-12-31` ? to : `${year}-12-31` }, statsStart)
}

/** Nombre de mois calendaires de la période qui chevauchent [startDate, endDate ?? ∞]. */
export function activeMonthsIn(doctor: Doctor, period: Period): number {
  const last = period.to.slice(0, 7)
  const docStart = doctor.startDate.slice(0, 7)
  const docEnd = doctor.endDate ? doctor.endDate.slice(0, 7) : null
  let [y, m] = period.from.slice(0, 7).split('-').map(Number)
  let count = 0
  for (;;) {
    const key = `${y}-${String(m).padStart(2, '0')}`
    if (key > last) break
    if (key >= docStart && (docEnd === null || key <= docEnd)) count++
    m++
    if (m > 12) { m = 1; y++ }
  }
  return count
}

export function samePeriodLastYear(p: Period): Period {
  const shift = (d: IsoDate): IsoDate => {
    const [y, m, day] = d.split('-').map(Number)
    const d2 = m === 2 && day === 29 ? 28 : day
    return `${y - 1}-${String(m).padStart(2, '0')}-${String(d2).padStart(2, '0')}`
  }
  return { from: shift(p.from), to: shift(p.to) }
}

export function deviationLevel(
  diff: number,
  kind: 'pct' | 'pen',
  t: Thresholds,
): 'neutre' | 'orange' | 'rouge' {
  const a = Math.abs(diff)
  const [orange, rouge] = kind === 'pct' ? [t.pct_orange, t.pct_rouge] : [t.pen_orange, t.pen_rouge]
  if (a >= rouge) return 'rouge'
  if (a >= orange) return 'orange'
  return 'neutre'
}

function overlapsPeriod(d: Doctor, p: Period): boolean {
  return d.startDate <= p.to && (d.endDate === null || d.endDate >= p.from)
}

function mean(values: number[]): number | null {
  return values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length
}

export function computeEquity(input: {
  assignments: Assignment[]
  doctors: Doctor[]
  settings: Settings
  /** `null` : aucune période à compter (année antérieure à `stats_start`) — lignes vides. */
  period: Period | null
}): { rows: DoctorMetrics[]; group: GroupMetrics } {
  const { assignments, doctors, settings, period } = input

  const holidays = new Map<IsoDate, string>()
  const y1 = period ? Number(period.from.slice(0, 4)) : 1
  const y2 = period ? Number(period.to.slice(0, 4)) : 0
  for (const [d, label] of holidaysAround(y1, y2, settings.holidayOverrides)) holidays.set(d, label)

  const eligible = doctors.filter((d) => countsInStats(d) && (period === null || overlapsPeriod(d, period)))
  const rows = new Map<string, DoctorMetrics>()
  const weightedCoef = new Map<string, number>()
  const holidayDates = new Map<string, Set<IsoDate>>()
  for (const d of eligible) {
    rows.set(d.id, {
      doctorId: d.id, totalHours: 0, posts: 0, nightHours: 0, nightPosts: 0,
      weekendHours: 0, weekendPosts: 0, holidayHours: 0, holidayCount: 0,
      penibilite: null, pctNight: null, pctWeekend: null, pctHoliday: null,
      activeMonths: period ? activeMonthsIn(d, period) : 0, monthlyAvgHours: null, monthlyAvgPosts: null,
      weekdayHours: {
        1: { jour: 0, nuit: 0 }, 2: { jour: 0, nuit: 0 }, 3: { jour: 0, nuit: 0 },
        4: { jour: 0, nuit: 0 }, 5: { jour: 0, nuit: 0 }, 6: { jour: 0, nuit: 0 },
        7: { jour: 0, nuit: 0 },
      },
      j3Hours: 0,
    })
    weightedCoef.set(d.id, 0)
    holidayDates.set(d.id, new Set())
  }

  for (const a of assignments) {
    if (period === null || a.doctorId === null || a.date < period.from || a.date > period.to) continue
    const r = rows.get(a.doctorId)
    if (!r) continue
    const h = postHours(a.post, settings)
    const part = partOf(a.post)
    r.totalHours += h
    r.posts += 1
    r.weekdayHours[weekday(a.date)][part] += h
    if (a.post === 'J3') r.j3Hours += h
    if (part === 'nuit') { r.nightHours += h; r.nightPosts += 1 }
    if (isWeekendPost(a.date, a.post)) { r.weekendHours += h; r.weekendPosts += 1 }
    if (isHolidayPost(a.date, a.post, holidays)) {
      r.holidayHours += h
      holidayDates.get(a.doctorId)!.add(a.date)
    }
    weightedCoef.set(
      a.doctorId,
      weightedCoef.get(a.doctorId)! + h * coefficientFor(a.date, a.post, holidays, settings.coefficients),
    )
  }

  for (const r of rows.values()) {
    r.holidayCount = holidayDates.get(r.doctorId)!.size
    if (r.totalHours > 0) {
      r.pctNight = (r.nightHours / r.totalHours) * 100
      r.pctWeekend = (r.weekendHours / r.totalHours) * 100
      r.pctHoliday = (r.holidayHours / r.totalHours) * 100
      r.penibilite = weightedCoef.get(r.doctorId)! / r.totalHours
    }
    if (r.activeMonths > 0) {
      r.monthlyAvgHours = r.totalHours / r.activeMonths
      r.monthlyAvgPosts = r.posts / r.activeMonths
    }
  }

  // Pénibilité normalisée : ÷ la pénibilité structurelle de CETTE période → la cible équitable vaut toujours 1.
  const penibiliteRaw = period ? structuralTargets(period, settings).penibiliteRaw : 0
  if (penibiliteRaw > 0) {
    for (const r of rows.values()) if (r.penibilite !== null) r.penibilite /= penibiliteRaw
  }

  const list = [...rows.values()]
  const active = list.filter((r) => r.totalHours > 0)
  const nn = (f: (r: DoctorMetrics) => number | null) =>
    mean(active.map(f).filter((v): v is number => v !== null))
  const group: GroupMetrics = {
    pctNight: nn((r) => r.pctNight),
    pctWeekend: nn((r) => r.pctWeekend),
    pctHoliday: nn((r) => r.pctHoliday),
    penibilite: nn((r) => r.penibilite),
    monthlyAvgHours: nn((r) => r.monthlyAvgHours),
  }
  return { rows: list, group }
}
