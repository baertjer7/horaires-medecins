import { detectAlerts, withoutDismissed } from '../../domain/alerts'
import type { Alert } from '../../domain/alerts'
import { addDays } from '../../domain/calendar'
import { todayIso } from '../../domain/doctors'
import type { IsoDate } from '../../domain/types'
import { listDismissedSignatures } from '../../lib/api/alerts'
import { getAllDesiderata, getValidatedLeaves } from '../../lib/api/leave'
import { getAssignments } from '../../lib/api/planning'

/** Évènement émis quand une alerte est retirée : les pastilles se recalculent. */
export const ALERTS_CHANGED_EVENT = 'alerts-changed'

/** Du 1er du mois d'il y a 12 mois à la fin du mois dans 3 mois. */
export function alertsWindow(today: IsoDate = todayIso()): { from: IsoDate; to: IsoDate } {
  const index = Number(today.slice(0, 4)) * 12 + (Number(today.slice(5, 7)) - 1)
  const first = (i: number) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-01`
  return { from: first(index - 12), to: addDays(first(index + 4), -1) }
}

/** Alertes non retirées de la fenêtre, d'après ce que le client a le droit de lire. */
export async function loadActiveAlerts(): Promise<Alert[]> {
  const { from, to } = alertsWindow()
  const [assignments, validatedLeaves, desiderata, dismissed] = await Promise.all([
    getAssignments(addDays(from, -1), addDays(to, 1)),
    getValidatedLeaves(from, to),
    getAllDesiderata(from, to),
    listDismissedSignatures(from, to),
  ])
  return withoutDismissed(
    detectAlerts({ assignments, validatedLeaves, desiderata }).filter((a) => a.date >= from && a.date <= to),
    dismissed,
  )
}
