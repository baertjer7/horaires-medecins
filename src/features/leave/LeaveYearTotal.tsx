import { isSingular } from '../../domain/format'
import { useLang, useT } from '../../i18n'

/** « Congés validés en 2027 · 12 / 42 jours », avec une fine barre. Sans total (fiche non remplie) : le nombre seul. */
export default function LeaveYearTotal({ year, days, total }: { year: number; days: number; total: number | null }) {
  const { lang } = useLang()
  const t = useT()
  return (
    <div className="mt-4 rounded-[var(--radius-lg)] bg-[var(--color-surface)] px-4 py-3">
      <p className="flex items-baseline justify-between gap-3 text-[14px]">
        <span>{t('leave.yearTotal', { year })}</span>
        <span className="shrink-0 font-semibold tabular-nums">
          {total === null
            ? t(isSingular(days, lang) ? 'leave.days.one' : 'leave.days.other', { n: days })
            : t('leave.daysOf', { n: days, total })}
        </span>
      </p>
      {total !== null && (
        <div aria-hidden="true" className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--color-separator)]">
          <div
            className="h-full rounded-full bg-[var(--color-leave-valid)]"
            style={{ width: `${Math.min(100, (days / total) * 100)}%` }}
          />
        </div>
      )}
    </div>
  )
}
