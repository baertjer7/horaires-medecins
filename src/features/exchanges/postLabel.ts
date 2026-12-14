import { weekday } from '../../domain/calendar'
import type { PostRef } from '../../lib/api/exchanges'
import { MONTH_NAMES, POST_LABELS, WEEKDAYS } from '../planning/MonthGrid'

/** « Poste 1 jour, mercredi 20 janvier » ; « poste non visible » s'il n'est pas lisible. */
export function postLabel(p: Pick<PostRef, 'date' | 'post'> | null): string {
  if (!p) return 'poste non visible'
  const day = Number(p.date.slice(8))
  const month = MONTH_NAMES[Number(p.date.slice(5, 7)) - 1]
  return `${POST_LABELS[p.post]}, ${WEEKDAYS[weekday(p.date) - 1]} ${day} ${month}`
}
