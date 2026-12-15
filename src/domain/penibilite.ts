import { isHolidayPost, isLongWeekendPost, isWeekendPost, partOf, weekday } from './calendar'
import type { Coefficients, IsoDate, PostCode } from './types'

/** Coefficient de pénibilité d'un poste : le plus élevé des coefficients applicables. */
export function coefficientFor(
  date: IsoDate,
  post: PostCode,
  holidays: Map<IsoDate, string>,
  coeffs: Coefficients,
): number {
  const wd = weekday(date)
  const applicable: number[] = []
  if (isHolidayPost(date, post, holidays)) applicable.push(coeffs.ferie)
  if (isWeekendPost(date, post)) applicable.push(coeffs.weekend)
  if (isLongWeekendPost(date, post, holidays)) applicable.push(coeffs.long_weekend)
  if (partOf(post) === 'nuit') {
    // Nuit lundi → jeudi ; vendredi/samedi/dimanche sont couverts par le week-end.
    if (wd <= 4) applicable.push(coeffs.nuit_semaine)
  } else {
    const byDay = [coeffs.lundi, coeffs.mardi, coeffs.mercredi, coeffs.jeudi, coeffs.vendredi]
    if (wd <= 5) applicable.push(byDay[wd - 1])
  }
  return Math.max(...applicable)
}
