import { adviceForRange } from '../../domain/myHolidays'
import type { MonthMark } from '../../domain/monthMarks'
import type { IsoDate } from '../../domain/types'
import { holidayName, useLang, useT } from '../../i18n'
import { VerdictWord } from './MyHolidaysCard'
import type { MyHolidaysState } from './MyHolidaysCard'
import { longDate } from './shared'

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/**
 * Sous le calendrier : les fériés et longs week-ends du mois, avec le conseil « ✓ possible » / « ! plutôt votre tour »
 * quand il existe pour ces dates. Rien si le mois n'en a pas, ou pour un médecin hors statistiques.
 */
export default function MonthMarks({ marks, state, today }: { marks: MonthMark[]; state: MyHolidaysState; today: IsoDate }) {
  const { lang } = useLang()
  const t = useT()
  if (marks.length === 0) return null

  const adviceOf = (m: MonthMark) => {
    if (!state.card || !state.settings || m.end < today) return null
    const items = adviceForRange(state.card, m.start, m.end, state.settings)
    return items.find((x) => (x.key === 'longWeekends') === (m.kind === 'longWeekend')) ?? null
  }

  return (
    <section aria-labelledby="feries-du-mois" className="mt-4 rounded-[var(--radius-lg)] bg-[var(--color-surface)] px-4 py-3">
      <h2 id="feries-du-mois" className="text-[13px] text-[var(--color-text-muted)]">{t('leave.marks.title')}</h2>
      <ul className="divide-y divide-[var(--color-separator)]">
        {marks.map((m) => {
          const advice = adviceOf(m)
          const start = longDate(m.start, lang)
          return (
            <li key={`${m.kind}-${m.start}`} className="flex items-center justify-between gap-3 py-2 text-[14px]">
              <span className="flex min-w-0 items-center gap-2.5">
                <span aria-hidden="true" className="flex w-4 shrink-0 justify-center">
                  {m.kind === 'holiday' ? (
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-holiday-text)]" />
                  ) : (
                    <span className="h-4 w-4 rounded-[4px] border-[1.5px] border-dashed border-[var(--color-holiday-text)]" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block font-medium">
                    {m.kind === 'holiday' ? holidayName(m.label, lang) : capitalize(t('leave.marks.longWeekend'))}
                  </span>
                  <span className="block text-[13px] text-[var(--color-text-muted)]">
                    {m.kind === 'holiday'
                      ? capitalize(start)
                      : capitalize(
                          t('leave.range.span', {
                            start: m.fromNight ? t('leave.marks.night', { date: start }) : start,
                            end: longDate(m.end, lang),
                          }),
                        )}
                  </span>
                </span>
              </span>
              {advice && (
                <span className="shrink-0 text-right">
                  <VerdictWord verdict={advice.verdict} />
                </span>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
