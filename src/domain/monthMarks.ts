import { addDays, holidaysAround } from './calendar'
import { longWeekends } from './longWeekends'
import type { IsoDate, Settings } from './types'

export interface MonthMark {
  kind: 'holiday' | 'longWeekend'
  start: IsoDate
  end: IsoDate
  /** Nom du férié (en français, à traduire à l'affichage). */
  label: string
  /** Long week-end qui commence le vendredi soir (férié le lundi). */
  fromNight: boolean
}

/** Fériés du mois et longs week-ends qui le touchent, dans l'ordre des dates. */
export function monthMarks(from: IsoDate, to: IsoDate, settings: Settings): MonthMark[] {
  const holidays = holidaysAround(Number(from.slice(0, 4)), Number(to.slice(0, 4)), settings.holidayOverrides)
  const marks: MonthMark[] = [...holidays]
    .filter(([d]) => d >= from && d <= to)
    .map(([d, label]) => ({ kind: 'holiday', start: d, end: d, label, fromNight: false }))
  for (const b of longWeekends({ from: addDays(from, -3), to: addDays(to, 3) }, settings)) {
    const days = b.posts.map(([d]) => d).sort()
    const [start, end] = [days[0], days[days.length - 1]]
    if (end < from || start > to) continue
    marks.push({
      kind: 'longWeekend', start, end, label: b.label,
      fromNight: !b.posts.some(([d, p]) => d === start && p.startsWith('J')),
    })
  }
  return marks.sort((a, b) => a.start.localeCompare(b.start) || a.kind.localeCompare(b.kind))
}
