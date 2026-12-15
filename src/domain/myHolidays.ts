import { balancePeriod, penibiliteCardWord } from './balance'
import type { PenibiliteCardWord } from './balance'
import { countsInStats } from './doctors'
import {
  holidayGapWord, holidayShare, lastWorkedYear, myHolidaysYear, nextPlannedHoliday,
} from './medals'
import type { HolidayWord, Medal, MyHolidayRow, YearHoliday } from './medals'
import { longWeekendShare } from './longWeekends'
import { computeEquity } from './stats'
import type { Assignment, Doctor, IsoDate, Settings } from './types'

export interface MyHolidaysCard {
  year: number
  rows: MyHolidayRow[]
  counts: Record<Medal, number>
  yearPoints: number
  /** Mes points sur les 12 derniers mois glissants (fenêtre de l'équilibrage), et la part de l'équipe ; `null` sans fenêtre. */
  points12: number
  share: number | null
  gap: number | null
  word: HolidayWord | null
  /** Position anonyme de chaque médecin du staff (points seulement, jamais de nom) et la mienne. */
  strip: { points: number[]; me: number }
  lastNoel: number | null
  lastNouvelAn: number | null
  next: YearHoliday | null
  /** Pénibilité normalisée sur 12 mois (1 = la moyenne) ; `null` sans shift. */
  penibilite: number | null
  penWord: PenibiliteCardWord | null
  /** Mes longs week-ends libres sur 12 mois et la moyenne de l'équipe ; `null` sans bloc entièrement planifié dans ce que je vois. */
  longWeekends: { free: number; mean: number } | null
}

/**
 * Données de la carte « Mes fériés » d'un médecin du staff, d'après ce qu'il a le droit de voir (mois publiés).
 * `null` pour un médecin hors statistiques ou inconnu : pas de carte.
 */
export function myHolidaysCard(input: {
  assignments: Assignment[]
  /** Shifts des dates Or de toutes les années (dernier Noël / Nouvel An). */
  history: Assignment[]
  doctors: Doctor[]
  settings: Settings
  doctorId: string
  today: IsoDate
}): MyHolidaysCard | null {
  const { assignments, history, doctors, settings, doctorId, today } = input
  const me = doctors.find((d) => d.id === doctorId)
  if (!me || !countsInStats(me)) return null
  const year = Number(today.slice(0, 4))
  const month = Number(today.slice(5, 7))
  const overrides = settings.holidayOverrides

  const y = myHolidaysYear({ assignments, doctorId, year, today, overrides })
  const period = balancePeriod(year, month, settings.statsStart)
  const { points, staffIds, share } = holidayShare({ assignments, doctors, settings, period, month: { year, month } })
  const points12 = points.get(doctorId) ?? 0
  const gap = share === null ? null : points12 - share
  const penibilite = computeEquity({ assignments, doctors, settings, period }).rows.find((r) => r.doctorId === doctorId)?.penibilite ?? null

  const lwe = longWeekendShare({ assignments, doctors, settings, period, month: { year, month } })

  return {
    year,
    rows: y.rows,
    counts: y.counts,
    yearPoints: y.yearPoints,
    points12,
    share,
    gap,
    word: gap === null ? null : holidayGapWord(gap),
    strip: { points: staffIds.map((id) => points.get(id) ?? 0), me: points12 },
    lastNoel: lastWorkedYear(history, doctorId, 'noel', today),
    lastNouvelAn: lastWorkedYear(history, doctorId, 'nouvel-an', today),
    next: nextPlannedHoliday({ assignments, doctorId, today, overrides }),
    penibilite,
    penWord: penibiliteCardWord(penibilite, settings.thresholds),
    longWeekends: lwe.mean === null ? null : { free: lwe.free.get(doctorId) ?? 0, mean: lwe.mean },
  }
}
