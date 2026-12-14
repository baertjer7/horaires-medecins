import { weekday } from '../../domain/calendar'
import { monthNames, postName, weekdayNames } from '../../i18n'
import type { Lang } from '../../i18n'
import type { PostRef } from '../../lib/api/exchanges'

/** « Shift 1 jour, mercredi 20 janvier » ; « poste non visible » s'il n'est pas lisible. */
export function postLabel(p: Pick<PostRef, 'date' | 'post'> | null, lang: Lang = 'fr'): string {
  if (!p) return 'poste non visible'
  const day = Number(p.date.slice(8))
  const month = monthNames(lang)[Number(p.date.slice(5, 7)) - 1]
  return `${postName(p.post, lang)}, ${weekdayNames(lang)[weekday(p.date) - 1]} ${day} ${month}`
}
