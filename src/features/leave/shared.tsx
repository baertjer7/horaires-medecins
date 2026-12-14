import { weekday } from '../../domain/calendar'
import { todayIso } from '../../domain/doctors'
import type { IsoDate } from '../../domain/types'
import { monthNames, translate, useLang, useT, weekdayNames } from '../../i18n'
import type { Lang } from '../../i18n'
import type { Campaign } from '../../lib/api/leave'

/** Éléments communs aux écrans de congés : mois affiché, libellés, boutons. */

export interface YearMonth {
  year: number
  month: number
}

export const keyOf = ({ year, month }: YearMonth) => `${year}-${month}`

export function shift({ year, month }: YearMonth, delta: number): YearMonth {
  const index = year * 12 + (month - 1) + delta
  return { year: Math.floor(index / 12), month: (index % 12) + 1 }
}

export function currentMonth(): YearMonth {
  const t = todayIso()
  return { year: Number(t.slice(0, 4)), month: Number(t.slice(5, 7)) }
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const monthName = (date: IsoDate, lang: Lang) => monthNames(lang)[Number(date.slice(5, 7)) - 1]

/** « 18 janvier » / « 18 januari » */
export const dayMonth = (date: IsoDate, lang: Lang) => `${Number(date.slice(8))} ${monthName(date, lang)}`

/** « lundi 18 janvier » / « maandag 18 januari » */
export const longDate = (date: IsoDate, lang: Lang) => `${weekdayNames(lang)[weekday(date) - 1]} ${dayMonth(date, lang)}`

/** « 31/12/2026 » */
export const numericDate = (date: IsoDate) => `${date.slice(8)}/${date.slice(5, 7)}/${date.slice(0, 4)}`

/** « du 18 janvier au 22 janvier » (« le 18 janvier » pour un seul jour) ; « van … tot … » / « op … ». */
export const rangeLabel = (start: IsoDate, end: IsoDate, lang: Lang) =>
  start === end
    ? translate(lang, 'leave.range.single', { date: dayMonth(start, lang) })
    : translate(lang, 'leave.range.span', { start: dayMonth(start, lang), end: dayMonth(end, lang) })

const monthLabel = (first: IsoDate, lang: Lang) => `${monthName(first, lang)} ${first.slice(0, 4)}`

/** « Congés : janvier à mars 2027 » / « Verlof: januari tot maart 2027 » */
export function campaignLabel(c: Campaign, lang: Lang): string {
  const kind = translate(lang, c.kind === 'conges' ? 'leave.kind.conges' : 'leave.kind.desiderata')
  const range = (from: string, to: string) => translate(lang, 'leave.campaign.months', { from, to })
  let months: string
  if (c.firstMonth === c.lastMonth) months = monthLabel(c.firstMonth, lang)
  else if (c.firstMonth.slice(0, 4) === c.lastMonth.slice(0, 4))
    months = range(monthName(c.firstMonth, lang), monthLabel(c.lastMonth, lang))
  else months = range(monthLabel(c.firstMonth, lang), monthLabel(c.lastMonth, lang))
  return translate(lang, 'leave.campaign', { kind, months })
}

const pillClass =
  'rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors active:opacity-60 disabled:opacity-40'
export const primaryPill = `${pillClass} bg-[var(--color-accent)] text-white`
export const secondaryPill = `${pillClass} bg-[var(--color-bg)] text-[var(--color-accent)]`
export const dangerPill = `${pillClass} bg-[var(--color-danger)] text-white`

const chevronClass =
  'flex h-9 w-9 items-center justify-center rounded-full text-[var(--color-accent)] transition-colors hover:bg-[var(--color-surface)] active:opacity-60'

function Chevron({ direction }: { direction: 'left' | 'right' }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.2}>
      <path strokeLinecap="round" strokeLinejoin="round" d={direction === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
    </svg>
  )
}

/** Titre du mois et chevrons précédent / suivant. */
export function MonthSwitcher({
  ym,
  onChange,
  level = 2,
}: {
  ym: YearMonth
  onChange(ym: YearMonth): void
  level?: 1 | 2
}) {
  const { lang } = useLang()
  const t = useT()
  const title = `${capitalize(monthNames(lang)[ym.month - 1])} ${ym.year}`
  const Heading = level === 1 ? 'h1' : 'h2'
  return (
    <div className="flex items-center justify-between gap-2">
      <Heading className={level === 1 ? 'text-[28px] font-bold leading-tight tracking-tight' : 'text-[20px] font-semibold'}>
        {title}
      </Heading>
      <nav aria-label={t('planning.changeMonth')} className="flex items-center gap-1">
        <button type="button" aria-label={t('planning.previousMonth')} className={chevronClass} onClick={() => onChange(shift(ym, -1))}>
          <Chevron direction="left" />
        </button>
        <button type="button" aria-label={t('planning.nextMonth')} className={chevronClass} onClick={() => onChange(shift(ym, 1))}>
          <Chevron direction="right" />
        </button>
      </nav>
    </div>
  )
}
