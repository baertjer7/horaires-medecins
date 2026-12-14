import { weekday } from '../../domain/calendar'
import { todayIso } from '../../domain/doctors'
import type { IsoDate } from '../../domain/types'
import type { Campaign } from '../../lib/api/leave'
import { MONTH_NAMES, WEEKDAYS } from '../planning/MonthGrid'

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

/** « 18 janvier » */
export const dayMonth = (date: IsoDate) => `${Number(date.slice(8))} ${MONTH_NAMES[Number(date.slice(5, 7)) - 1]}`

/** « lundi 18 janvier » */
export const longDate = (date: IsoDate) => `${WEEKDAYS[weekday(date) - 1]} ${dayMonth(date)}`

/** « 31/12/2026 » */
export const numericDate = (date: IsoDate) => `${date.slice(8)}/${date.slice(5, 7)}/${date.slice(0, 4)}`

/** « du 18 janvier au 22 janvier » (« le 18 janvier » pour un seul jour). */
export const rangeLabel = (start: IsoDate, end: IsoDate) =>
  start === end ? `le ${dayMonth(start)}` : `du ${dayMonth(start)} au ${dayMonth(end)}`

const monthLabel = (first: IsoDate) => `${MONTH_NAMES[Number(first.slice(5, 7)) - 1]} ${first.slice(0, 4)}`

/** « Congés : janvier à mars 2027 » */
export function campaignLabel(c: Campaign): string {
  const kind = c.kind === 'conges' ? 'Congés' : 'Desiderata'
  let months: string
  if (c.firstMonth === c.lastMonth) months = monthLabel(c.firstMonth)
  else if (c.firstMonth.slice(0, 4) === c.lastMonth.slice(0, 4))
    months = `${MONTH_NAMES[Number(c.firstMonth.slice(5, 7)) - 1]} à ${monthLabel(c.lastMonth)}`
  else months = `${monthLabel(c.firstMonth)} à ${monthLabel(c.lastMonth)}`
  return `${kind} : ${months}`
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
  const title = `${capitalize(MONTH_NAMES[ym.month - 1])} ${ym.year}`
  const Heading = level === 1 ? 'h1' : 'h2'
  return (
    <div className="flex items-center justify-between gap-2">
      <Heading className={level === 1 ? 'text-[28px] font-bold leading-tight tracking-tight' : 'text-[20px] font-semibold'}>
        {title}
      </Heading>
      <nav aria-label="Changer de mois" className="flex items-center gap-1">
        <button type="button" aria-label="Mois précédent" className={chevronClass} onClick={() => onChange(shift(ym, -1))}>
          <Chevron direction="left" />
        </button>
        <button type="button" aria-label="Mois suivant" className={chevronClass} onClick={() => onChange(shift(ym, 1))}>
          <Chevron direction="right" />
        </button>
      </nav>
    </div>
  )
}
