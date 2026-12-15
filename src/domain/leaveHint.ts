import { balancePeriod } from './balance'
import { countsInStats } from './doctors'
import { longWeekendShare, longWeekendsTouching } from './longWeekends'
import type { Assignment, Doctor, IsoDate, Settings } from './types'

/**
 * Pour l'admin qui décide d'un congé ou lit un desiderata : si la demande touche un long week-end, combien
 * de longs week-ends libres le médecin a déjà eus sur 12 mois glissants (jusqu'à la fin du mois courant)
 * et la moyenne du staff. `null` : la demande ne touche aucun long week-end, le médecin n'est pas compté,
 * ou rien n'est encore entièrement planifié.
 */
export function longWeekendHint(input: {
  start: IsoDate
  end: IsoDate
  doctorId: string
  assignments: Assignment[]
  doctors: Doctor[]
  settings: Settings
  today: IsoDate
}): { free: number; mean: number } | null {
  const { start, end, doctorId, assignments, doctors, settings, today } = input
  const me = doctors.find((d) => d.id === doctorId)
  if (!me || !countsInStats(me) || longWeekendsTouching(start, end, settings).length === 0) return null
  const year = Number(today.slice(0, 4))
  const month = Number(today.slice(5, 7))
  const share = longWeekendShare({
    assignments, doctors, settings, period: balancePeriod(year, month, settings.statsStart), month: { year, month },
  })
  return share.mean === null ? null : { free: share.free.get(doctorId) ?? 0, mean: share.mean }
}
