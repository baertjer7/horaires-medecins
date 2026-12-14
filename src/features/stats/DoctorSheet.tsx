import { useMemo } from 'react'
import { fmtHours, fmtPct, fmtScore } from '../../domain/format'
import { computeEquity } from '../../domain/stats'
import type { DoctorMetrics, Period } from '../../domain/stats'
import type { Assignment, Doctor, Settings } from '../../domain/types'
import { MONTH_NAMES, WEEKDAYS } from '../planning/MonthGrid'

export interface DoctorSheetProps {
  doctor: Doctor
  year: number
  /** Postes des mois publiés et clôturés, cette année et l'an dernier. */
  assignments: Assignment[]
  settings: Settings
  /** Périodes déjà utilisées par l'écran : l'année affichée et la même l'an dernier. */
  period: Period
  lastPeriod: Period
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
function monthlyRows(doctor: Doctor, year: number, period: Period, assignments: Assignment[], settings: Settings): MonthRow[] {
  const out: MonthRow[] = []
  const lastMonth = Number(period.to.slice(5, 7))
  for (let month = 1; month <= lastMonth; month++) {
    const key = `${year}-${String(month).padStart(2, '0')}`
    const monthEnd = `${key}-31`
    const m = computeEquity({
      assignments: assignments.filter((a) => a.date.startsWith(key)),
      doctors: [doctor],
      settings,
      period: { from: `${key}-01`, to: monthEnd < period.to ? monthEnd : period.to },
    }).rows[0]
    out.push({ month, m })
  }
  return out
}

function Evolution({ title, rows }: { title: string; rows: MonthRow[] }) {
  return (
    <section aria-label={title}>
      <h3 className={sectionTitle}>{title}</h3>
      <div className={card}>
        <table className="w-full min-w-[26rem] border-collapse text-[14px]">
          <thead>
            <tr className="text-[13px] text-[var(--color-text-muted)]">
              <th scope="col" className="px-3 py-2 text-left font-medium">Mois</th>
              <th scope="col" className={thClass}>Heures</th>
              <th scope="col" className={thClass}>Nuits</th>
              <th scope="col" className={thClass}>Week-ends</th>
              <th scope="col" className={thClass}>Fériés</th>
              <th scope="col" className={thClass}>Pénibilité</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ month, m }) => (
              <tr key={month} className="border-t border-[var(--color-separator)]">
                <th scope="row" className="px-3 py-1.5 text-left font-medium">{capitalize(MONTH_NAMES[month - 1])}</th>
                <td className={tdClass}>{fmtHours(m ? m.totalHours : null)}</td>
                <td className={tdClass}>{fmtPct(m?.pctNight ?? null)}</td>
                <td className={tdClass}>{fmtPct(m?.pctWeekend ?? null)}</td>
                <td className={tdClass}>{fmtPct(m?.pctHoliday ?? null)}</td>
                <td className={tdClass}>{fmtScore(m?.penibilite ?? null)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

/** Fiche d'un médecin : répartition de la semaine, part de J3, évolution mensuelle, fériés. */
export default function DoctorSheet({
  doctor, year, assignments, settings, period, lastPeriod, metrics, lastMetrics, onClose,
}: DoctorSheetProps) {
  const thisYear = useMemo(
    () => monthlyRows(doctor, year, period, assignments, settings),
    [doctor, year, period, assignments, settings],
  )
  const lastYear = useMemo(
    () => monthlyRows(doctor, year - 1, lastPeriod, assignments, settings),
    [doctor, year, lastPeriod, assignments, settings],
  )
  const total = metrics?.totalHours ?? 0

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center lg:items-center">
      <div aria-hidden="true" onClick={onClose} className="absolute inset-0 bg-black/30" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Fiche de ${doctor.shortName}`}
        className="relative flex max-h-[90vh] w-full max-w-2xl flex-col gap-5 overflow-y-auto rounded-t-[var(--radius-lg)] bg-[var(--color-bg)] p-4 pb-8 shadow-[var(--shadow-soft)] lg:rounded-[var(--radius-lg)]"
      >
        <header className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[22px] font-bold tracking-tight">{doctor.shortName}</h2>
            <p className="text-[13px] text-[var(--color-text-muted)]">
              {fmtHours(total)} prestées en {year}
            </p>
            {doctor.fixedDays && (
              <p className="pt-1 text-[13px] font-medium text-[var(--color-text-muted)]">Jours fixes</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-3 py-1.5 text-[15px] font-medium text-[var(--color-accent)] active:opacity-60"
          >
            Fermer
          </button>
        </header>

        <section aria-label="Répartition de la semaine">
          <h3 className={sectionTitle}>Répartition de la semaine</h3>
          <div className={card}>
            <table className="w-full border-collapse text-[14px]">
              <thead>
                <tr className="text-[13px] text-[var(--color-text-muted)]">
                  <th scope="col" className="px-3 py-2 text-left font-medium">Jour</th>
                  <th scope="col" className={thClass}>Jour (J)</th>
                  <th scope="col" className={thClass}>Nuit (N)</th>
                </tr>
              </thead>
              <tbody>
                {WEEKDAY_KEYS.map((d) => {
                  const w = metrics?.weekdayHours[d] ?? { jour: 0, nuit: 0 }
                  return (
                    <tr key={d} className="border-t border-[var(--color-separator)]">
                      <th scope="row" className="px-3 py-1.5 text-left font-medium">{capitalize(WEEKDAYS[d - 1])}</th>
                      {[w.jour, w.nuit].map((h, i) => (
                        <td key={i} className={tdClass}>
                          <span className="font-semibold">{fmtPct(share(h, total))}</span>{' '}
                          <span className="text-[12px] text-[var(--color-text-muted)]">{fmtHours(h)}</span>
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="px-1 pt-2 text-[14px]">
            Part de J3 :{' '}
            <span className="font-semibold">{fmtPct(share(metrics?.j3Hours ?? 0, total))}</span>{' '}
            <span className="text-[12px] text-[var(--color-text-muted)]">{fmtHours(metrics?.j3Hours ?? 0)}</span>
          </p>
        </section>

        <section aria-label="Fériés prestés">
          <h3 className={sectionTitle}>Fériés prestés</h3>
          <ul className="flex flex-col gap-1 rounded-[var(--radius-lg)] bg-[var(--color-surface)] px-4 py-3 text-[15px]">
            <li>{year} : <span className="font-semibold">{metrics?.holidayCount ?? 0}</span></li>
            <li>{year - 1} : <span className="font-semibold">{lastMetrics?.holidayCount ?? 0}</span></li>
          </ul>
        </section>

        <Evolution title={`Évolution mensuelle ${year}`} rows={thisYear} />
        <Evolution title={`Évolution mensuelle ${year - 1}`} rows={lastYear} />
      </div>
    </div>
  )
}
