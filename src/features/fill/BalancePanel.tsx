import { useMemo } from 'react'
import { BALANCE_INDICATORS, doctorBalances } from '../../domain/balance'
import type { BalanceIndicator, IndicatorBalance, BalanceStatus, DoctorBalance } from '../../domain/balance'
import { fmtPct, fmtScore } from '../../domain/format'
import type { Assignment, Doctor, IsoDate, Settings } from '../../domain/types'
import { monthNames, useLang, useT } from '../../i18n'
import type { Lang, MessageKey } from '../../i18n'

export interface BalancePanelProps {
  year: number
  month: number
  /** Couvrent la période cumulée (l'année chargée par FillMode). */
  assignments: Assignment[]
  doctors: Doctor[]
  settings: Settings
}

const LABEL: Record<BalanceIndicator, MessageKey> = {
  pctWeekend: 'stats.col.weekends',
  pctNight: 'stats.col.nuits',
  penibilite: 'stats.col.penibilite',
}

const STATUS_KEY: Record<BalanceStatus, MessageKey> = {
  ok: 'balance.status.ok',
  same: 'balance.status.same',
  closer: 'balance.status.closer',
  further: 'balance.status.further',
  unknown: 'balance.status.unknown',
}

// Le texte du statut est toujours affiché : la couleur ne porte jamais seule le sens.
const STATUS_COLOR: Record<BalanceStatus, string> = {
  ok: 'text-[var(--color-text)]',
  same: 'text-[var(--color-text-muted)]',
  closer: 'text-[var(--color-success)]',
  further: 'text-[var(--color-danger)]',
  unknown: 'text-[var(--color-text-muted)]',
}

const fmt = (indicator: BalanceIndicator, v: number | null): string =>
  indicator === 'penibilite' ? fmtScore(v) : fmtPct(v)

/** « 1 décembre 2026 ». */
function longDate(date: IsoDate, lang: Lang): string {
  return `${Number(date.slice(8))} ${monthNames(lang)[Number(date.slice(5, 7)) - 1].toLowerCase()} ${date.slice(0, 4)}`
}

const isInTarget = (row: DoctorBalance): boolean => BALANCE_INDICATORS.every((k) => row.indicators[k].status === 'ok')

/** Côté de la cible (valeur « avec ce mois »), sauf si dans la cible ou inconnu. */
function side(ib: IndicatorBalance): MessageKey | null {
  if (ib.status === 'ok' || ib.status === 'unknown' || ib.gap === null || ib.gap === 0) return null
  return ib.gap > 0 ? 'balance.side.above' : 'balance.side.below'
}

function DoctorCard({ row, name }: { row: DoctorBalance; name: string }) {
  const t = useT()
  return (
    <li className="rounded-[var(--radius-md)] bg-[var(--color-surface)] px-4 py-3">
      <h4 className="mb-1 text-[15px] font-semibold">{name}</h4>
      <ul className="flex flex-col divide-y divide-[var(--color-separator)]">
        {BALANCE_INDICATORS.map((k) => {
          const ib = row.indicators[k]
          const sideKey = side(ib)
          return (
            <li key={k} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5 text-[14px]">
              <span className="min-w-[5.5rem] text-[var(--color-text-muted)]">{t(LABEL[k])}</span>
              <span className="tabular-nums">
                {fmt(k, ib.before)} → {fmt(k, ib.after)}
              </span>
              <span className="ml-auto font-medium">
                <span className={STATUS_COLOR[ib.status]}>{t(STATUS_KEY[ib.status])}</span>
                {sideKey && <span className="text-[var(--color-text-muted)]"> {t(sideKey)}</span>}
              </span>
            </li>
          )
        })}
      </ul>
    </li>
  )
}

/** Tableau « Vers où on va » : où chaque médecin se situe par rapport aux cibles, avant et avec ce mois. */
export default function BalancePanel({ year, month, assignments, doctors, settings }: BalancePanelProps) {
  const t = useT()
  const { lang } = useLang()
  const { targets, rows } = useMemo(
    () => doctorBalances({ assignments, doctors, settings, year, month }),
    [assignments, doctors, settings, year, month],
  )
  const names = useMemo(() => new Map(doctors.map((d) => [d.id, d.displayName])), [doctors])

  if (!targets) {
    return (
      <p className="px-4 py-3 text-[13px] text-[var(--color-text-muted)]">
        {t('balance.noStats', { date: longDate(settings.statsStart, lang) })}
      </p>
    )
  }

  const outside = rows.filter((r) => !isInTarget(r))
  const inside = rows.filter(isInTarget)
  const cards = (list: DoctorBalance[]) =>
    list.map((r) => <DoctorCard key={r.doctorId} row={r} name={names.get(r.doctorId) ?? '?'} />)

  return (
    <section className="flex flex-col gap-3 px-4 py-4 lg:px-0">
      <h3 className="text-[15px] font-semibold">
        {t('balance.title', {
          night: fmtPct(targets.pctNight),
          weekend: fmtPct(targets.pctWeekend),
          pen: fmtScore(targets.penibilite),
        })}
      </h3>
      <p className="text-[13px] text-[var(--color-text-muted)]">{t('balance.legend')}</p>
      <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">{cards(outside)}</ul>
      {inside.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer list-none text-[15px] font-medium marker:hidden">
            <span aria-hidden="true" className="inline-block transition-transform group-open:rotate-90">
              ›
            </span>{' '}
            {t(inside.length === 1 ? 'balance.inTarget.one' : 'balance.inTarget.other', { n: inside.length })}
          </summary>
          <ul className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">{cards(inside)}</ul>
        </details>
      )}
    </section>
  )
}
