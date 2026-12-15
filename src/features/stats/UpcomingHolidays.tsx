import type { upcomingHolidays } from '../../domain/suggest'
import type { Doctor } from '../../domain/types'
import Medal from '../../components/Medal'
import { weekday } from '../../domain/calendar'
import { holidayName, monthNames, useLang, useT, weekdayNames } from '../../i18n'
import type { Lang } from '../../i18n'

export type UpcomingHoliday = ReturnType<typeof upcomingHolidays>[number]

const dateLabel = (date: string, lang: Lang) =>
  `${weekdayNames(lang)[weekday(date) - 1]} ${Number(date.slice(8))} ${monthNames(lang)[Number(date.slice(5, 7)) - 1]}`

/** Fériés des six prochains mois : qui les a faits l'an dernier, qui est suggéré (indicatif). */
export default function UpcomingHolidays({ items, doctors }: { items: UpcomingHoliday[]; doctors: Doctor[] }) {
  const t = useT()
  const { lang } = useLang()
  const names = new Map(doctors.map((d) => [d.id, d.shortName]))
  if (items.length === 0) {
    return <p className="py-12 text-center text-[var(--color-text-muted)]">{t('stats.holidays.none')}</p>
  }
  return (
    <ul className="divide-y divide-[var(--color-separator)] overflow-hidden rounded-[var(--radius-lg)] bg-[var(--color-surface)]">
      {items.map((h) => {
        const last = h.lastYearDoctorIds.map((id) => names.get(id) ?? t('common.unknownDoctor'))
        const suggested = h.suggestedDoctorId ? names.get(h.suggestedDoctorId) : undefined
        return (
          <li key={h.date} className="flex flex-col gap-0.5 px-4 py-3">
            <div className="flex items-baseline justify-between gap-3">
              <p className="font-medium">
                {h.medal && <><Medal medal={h.medal} />{' '}</>}
                {holidayName(h.label, lang)}
              </p>
              <p className="shrink-0 text-[13px] text-[var(--color-text-muted)]">{dateLabel(h.date, lang)}</p>
            </div>
            <p className="text-[14px] text-[var(--color-text-muted)]">
              {t('stats.holidays.lastYear', { names: last.length > 0 ? last.join(', ') : '—' })}
            </p>
            <p className="text-[14px]">
              {t('stats.holidays.suggestion')} <span className="font-medium">{suggested ?? '—'}</span>
              {suggested && h.suggestedDoctorId && (
                <span className="text-[var(--color-text-muted)]">
                  {' '}
                  {h.suggestedLastYear === undefined
                    ? t('stats.holidays.count', { n: h.holidaysThisYear[h.suggestedDoctorId] ?? 0 })
                    : h.suggestedLastYear === null
                      ? t('stats.holidays.orNever')
                      : t('stats.holidays.orLast', { year: h.suggestedLastYear })}
                </span>
              )}
            </p>
          </li>
        )
      })}
    </ul>
  )
}
