import type { upcomingHolidays } from '../../domain/suggest'
import type { Doctor } from '../../domain/types'
import { MONTH_NAMES, WEEKDAYS } from '../planning/MonthGrid'
import { weekday } from '../../domain/calendar'

export type UpcomingHoliday = ReturnType<typeof upcomingHolidays>[number]

const dateLabel = (date: string) =>
  `${WEEKDAYS[weekday(date) - 1]} ${Number(date.slice(8))} ${MONTH_NAMES[Number(date.slice(5, 7)) - 1]}`

/** Fériés des six prochains mois : qui les a faits l'an dernier, qui est suggéré (indicatif). */
export default function UpcomingHolidays({ items, doctors }: { items: UpcomingHoliday[]; doctors: Doctor[] }) {
  const names = new Map(doctors.map((d) => [d.id, d.shortName]))
  if (items.length === 0) {
    return <p className="py-12 text-center text-[var(--color-text-muted)]">Aucun férié dans les six prochains mois</p>
  }
  return (
    <ul className="divide-y divide-[var(--color-separator)] overflow-hidden rounded-[var(--radius-lg)] bg-[var(--color-surface)]">
      {items.map((h) => {
        const last = h.lastYearDoctorIds.map((id) => names.get(id) ?? 'Médecin inconnu')
        const suggested = h.suggestedDoctorId ? names.get(h.suggestedDoctorId) : undefined
        return (
          <li key={h.date} className="flex flex-col gap-0.5 px-4 py-3">
            <div className="flex items-baseline justify-between gap-3">
              <p className="font-medium">{h.label}</p>
              <p className="shrink-0 text-[13px] text-[var(--color-text-muted)]">{dateLabel(h.date)}</p>
            </div>
            <p className="text-[14px] text-[var(--color-text-muted)]">
              L’an dernier : {last.length > 0 ? last.join(', ') : '—'}
            </p>
            <p className="text-[14px]">
              Suggestion : <span className="font-medium">{suggested ?? '—'}</span>
              {suggested && h.suggestedDoctorId && (
                <span className="text-[var(--color-text-muted)]">
                  {' '}({h.holidaysThisYear[h.suggestedDoctorId] ?? 0} férié(s) cette année)
                </span>
              )}
            </p>
          </li>
        )
      })}
    </ul>
  )
}
