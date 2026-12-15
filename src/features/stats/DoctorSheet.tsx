import { useMemo } from 'react'
import { fmtHours, fmtPct, fmtScore } from '../../domain/format'
import { computeEquity } from '../../domain/stats'
import type { DoctorMetrics, Period } from '../../domain/stats'
import type { Assignment, Doctor, Settings } from '../../domain/types'
import { monthNames, useLang, useT, weekdayNames } from '../../i18n'
import type { Lang, TFunction } from '../../i18n'
import { useNarrowScreen } from '../../lib/useNarrowScreen'

export interface DoctorSheetProps {
  doctor: Doctor
  /** Médecins comptés : leur pool sert de référence (cibles et pénibilité normalisée) ; par défaut, le médecin seul. */
  doctors?: Doctor[]
  year: number
  /** Postes des mois publiés et clôturés, cette année et l'an dernier. */
  assignments: Assignment[]
  settings: Settings
  /** Périodes déjà utilisées par l'écran : l'année affichée et la même l'an dernier. */
  /** `null` : année entièrement antérieure à `stats_start` (affichée « — »). */
  period: Period | null
  lastPeriod: Period | null
  metrics: DoctorMetrics | undefined
  lastMetrics: DoctorMetrics | undefined
  onClose(): void
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const WEEKDAY_KEYS = [1, 2, 3, 4, 5, 6, 7] as const

const share = (h: number, total: number): number | null => (total > 0 ? (h / total) * 100 : null)

const thClass = 'px-3 py-2 text-right font-medium'
const tdClass = 'px-3 py-1.5 text-right tabular-nums'
const sectionTitle = 'px-1 pb-2 text-[13px] font-semibold uppercase text-[var(--color-text-muted)]'
const card = 'overflow-x-auto rounded-[var(--radius-lg)] bg-[var(--color-surface)]'

type MonthRow = { month: number; m: DoctorMetrics | undefined }

/** Métriques mois par mois d'un seul médecin, sur les mois de la période. */
function monthlyRows(doctor: Doctor, pool: Doctor[], year: number, period: Period | null, assignments: Assignment[], settings: Settings): MonthRow[] {
  const out: MonthRow[] = []
  if (!period) return out
  const firstMonth = Number(period.from.slice(5, 7))
  const lastMonth = Number(period.to.slice(5, 7))
  for (let month = firstMonth; month <= lastMonth; month++) {
    const key = `${year}-${String(month).padStart(2, '0')}`
    const monthEnd = `${key}-31`
    const m = computeEquity({
      assignments: assignments.filter((a) => a.date.startsWith(key)),
      doctors: pool,
      settings,
      period: {
        from: `${key}-01` > period.from ? `${key}-01` : period.from,
        to: monthEnd < period.to ? monthEnd : period.to,
      },
    }).rows.find((r) => r.doctorId === doctor.id)
    out.push({ month, m })
  }
  return out
}

function Evolution({ title, rows, t, lang }: { title: string; rows: MonthRow[]; t: TFunction; lang: Lang }) {
  const narrow = useNarrowScreen()
  const values = (m: DoctorMetrics | undefined): [string, string][] => [
    [t('stats.sheet.hours'), fmtHours(m ? m.totalHours : null, lang)],
    [t('stats.col.nuits'), fmtPct(m?.pctNight ?? null)],
    [t('stats.col.weekends'), fmtPct(m?.pctWeekend ?? null)],
    [t('stats.col.feries'), fmtPct(m?.pctHoliday ?? null)],
    [t('stats.col.penibilite'), fmtScore(m?.penibilite ?? null)],
  ]
  return (
    <section aria-label={title}>
      <h3 className={sectionTitle}>{title}</h3>
      {rows.length === 0 ? (
        <p className="rounded-[var(--radius-lg)] bg-[var(--color-surface)] px-4 py-3 text-[15px] text-[var(--color-text-muted)]">—</p>
      ) : narrow ? (
        <ul className="flex flex-col gap-2">
          {rows.map(({ month, m }) => (
            <li key={month} className="rounded-[var(--radius-lg)] bg-[var(--color-surface)] px-3 py-2">
              <p className="pb-1 text-[15px] font-semibold">{capitalize(monthNames(lang)[month - 1])}</p>
              <dl className="flex flex-col text-[14px]">
                {values(m).map(([label, value]) => (
                  <div key={label} className="flex items-baseline justify-between gap-3 py-0.5">
                    <dt className="text-[var(--color-text-muted)]">{label}</dt>
                    <dd className="tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      ) : (
        <div className={card}>
          <table className="w-full min-w-[26rem] border-collapse text-[14px]">
            <thead>
              <tr className="text-[13px] text-[var(--color-text-muted)]">
                <th scope="col" className="px-3 py-2 text-left font-medium">{t('stats.sheet.month')}</th>
                <th scope="col" className={thClass}>{t('stats.sheet.hours')}</th>
                <th scope="col" className={thClass}>{t('stats.col.nuits')}</th>
                <th scope="col" className={thClass}>{t('stats.col.weekends')}</th>
                <th scope="col" className={thClass}>{t('stats.col.feries')}</th>
                <th scope="col" className={thClass}>{t('stats.col.penibilite')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ month, m }) => (
                <tr key={month} className="border-t border-[var(--color-separator)]">
                  <th scope="row" className="px-3 py-1.5 text-left font-medium">{capitalize(monthNames(lang)[month - 1])}</th>
                  <td className={tdClass}>{fmtHours(m ? m.totalHours : null, lang)}</td>
                  <td className={tdClass}>{fmtPct(m?.pctNight ?? null)}</td>
                  <td className={tdClass}>{fmtPct(m?.pctWeekend ?? null)}</td>
                  <td className={tdClass}>{fmtPct(m?.pctHoliday ?? null)}</td>
                  <td className={tdClass}>{fmtScore(m?.penibilite ?? null)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

/** Fiche d'un médecin : répartition de la semaine, part de J3, évolution mensuelle, fériés. */
export default function DoctorSheet({
  doctor, doctors, year, assignments, settings, period, lastPeriod, metrics, lastMetrics, onClose,
}: DoctorSheetProps) {
  const t = useT()
  const { lang } = useLang()
  const pool = useMemo(() => doctors ?? [doctor], [doctors, doctor])
  const thisYear = useMemo(
    () => monthlyRows(doctor, pool, year, period, assignments, settings),
    [doctor, pool, year, period, assignments, settings],
  )
  const lastYear = useMemo(
    () => monthlyRows(doctor, pool, year - 1, lastPeriod, assignments, settings),
    [doctor, pool, year, lastPeriod, assignments, settings],
  )
  const total = metrics?.totalHours ?? 0

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center lg:items-center">
      <div aria-hidden="true" onClick={onClose} className="absolute inset-0 bg-black/30" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('stats.sheet.title', { name: doctor.shortName })}
        className="relative flex max-h-[90vh] w-full max-w-2xl flex-col gap-5 overflow-y-auto rounded-t-[var(--radius-lg)] bg-[var(--color-bg)] p-4 pb-8 shadow-[var(--shadow-soft)] lg:rounded-[var(--radius-lg)]"
      >
        <header className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[22px] font-bold tracking-tight">{doctor.shortName}</h2>
            <p className="text-[13px] text-[var(--color-text-muted)]">
              {t('stats.sheet.worked', { hours: fmtHours(total, lang), year })}
            </p>
            {doctor.fixedDays && (
              <p className="pt-1 text-[13px] font-medium text-[var(--color-text-muted)]">{t('doctors.fixedDays')}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-3 py-1.5 text-[15px] font-medium text-[var(--color-accent)] active:opacity-60"
          >
            {t('common.close')}
          </button>
        </header>

        <section aria-label={t('stats.sheet.week')}>
          <h3 className={sectionTitle}>{t('stats.sheet.week')}</h3>
          <div className={card}>
            <table className="w-full border-collapse text-[14px]">
              <thead>
                <tr className="text-[13px] text-[var(--color-text-muted)]">
                  <th scope="col" className="px-3 py-2 text-left font-medium">{t('stats.sheet.day')}</th>
                  <th scope="col" className={thClass}>{t('stats.sheet.dayShift')}</th>
                  <th scope="col" className={thClass}>{t('stats.sheet.nightShift')}</th>
                </tr>
              </thead>
              <tbody>
                {WEEKDAY_KEYS.map((d) => {
                  const w = metrics?.weekdayHours[d] ?? { jour: 0, nuit: 0 }
                  return (
                    <tr key={d} className="border-t border-[var(--color-separator)]">
                      <th scope="row" className="px-3 py-1.5 text-left font-medium">{capitalize(weekdayNames(lang)[d - 1])}</th>
                      {[w.jour, w.nuit].map((h, i) => (
                        <td key={i} className={tdClass}>
                          <span className="font-semibold">{fmtPct(share(h, total))}</span>{' '}
                          <span className="text-[12px] text-[var(--color-text-muted)]">{fmtHours(h, lang)}</span>
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="px-1 pt-2 text-[14px]">
            {t('stats.sheet.xShare')}{' '}
            <span className="font-semibold">{fmtPct(share(metrics?.j3Hours ?? 0, total))}</span>{' '}
            <span className="text-[12px] text-[var(--color-text-muted)]">{fmtHours(metrics?.j3Hours ?? 0, lang)}</span>
          </p>
        </section>

        <section aria-label={t('stats.sheet.holidaysWorked')}>
          <h3 className={sectionTitle}>{t('stats.sheet.holidaysWorked')}</h3>
          <ul className="flex flex-col gap-1 rounded-[var(--radius-lg)] bg-[var(--color-surface)] px-4 py-3 text-[15px]">
            <li>{year} : <span className="font-semibold">{period ? (metrics?.holidayCount ?? 0) : '—'}</span></li>
            <li>{year - 1} : <span className="font-semibold">{lastPeriod ? (lastMetrics?.holidayCount ?? 0) : '—'}</span></li>
          </ul>
        </section>

        <Evolution title={t('stats.sheet.evolution', { year })} rows={thisYear} t={t} lang={lang} />
        <Evolution title={t('stats.sheet.evolution', { year: year - 1 })} rows={lastYear} t={t} lang={lang} />
      </div>
    </div>
  )
}
