import { addDays } from './calendar'
import type { IsoDate, LeaveRequest } from './types'

/** Temps plein : 14 gardes par mois, 6 semaines de congé (jours du calendrier, week-ends compris). */
export const FULL_TIME_SHIFTS = 14
export const FULL_TIME_LEAVE_DAYS = 42

/** Desiderata par mois (un jour = 1, une nuit = 1). Même valeur qu'en base (migration 0014). */
export const MAX_DESIDERATA = 10

/** Jours de congé par an, au prorata des gardes prévues par mois, plafonnés au temps plein ; `null` si non renseigné. */
export function yearlyLeaveDays(monthlyShifts: number | null | undefined): number | null {
  if (!monthlyShifts) return null
  return Math.min(FULL_TIME_LEAVE_DAYS, Math.round((FULL_TIME_LEAVE_DAYS * monthlyShifts) / FULL_TIME_SHIFTS))
}

/** Jours de congé validés du 1er janvier au 31 décembre ; un jour couvert deux fois ne compte qu'une fois. */
export function validatedLeaveDays(leaves: Pick<LeaveRequest, 'startDate' | 'endDate' | 'status'>[], year: number): number {
  const days = new Set<IsoDate>()
  for (const l of leaves) {
    if (l.status !== 'valide') continue
    const from = l.startDate > `${year}-01-01` ? l.startDate : `${year}-01-01`
    const to = l.endDate < `${year}-12-31` ? l.endDate : `${year}-12-31`
    for (let d = from; d <= to; d = addDays(d, 1)) days.add(d)
  }
  return days.size
}
