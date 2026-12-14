import { weekday } from '../../domain/calendar'
import { monthNames, postName, translate, weekdayNames } from '../../i18n'
import type { Lang } from '../../i18n'
import type { PostRef } from '../../lib/api/exchanges'

/**
 * Shift en toutes lettres : « Shift 1 jour, mercredi 20 janvier » / « Dagshift 1, woensdag 20 januari » ;
 * « shift non visible » s'il n'est pas lisible. (Le code court « J1 » / « D1 » est `postLabel` de `i18n`.)
 */
export function describePost(p: Pick<PostRef, 'date' | 'post'> | null, lang: Lang): string {
  if (!p) return translate(lang, 'exchanges.postHidden')
  const day = Number(p.date.slice(8))
  const month = monthNames(lang)[Number(p.date.slice(5, 7)) - 1]
  return `${postName(p.post, lang)}, ${weekdayNames(lang)[weekday(p.date) - 1]} ${day} ${month}`
}
