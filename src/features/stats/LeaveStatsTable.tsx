import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { fmtPct, fmtScore } from '../../domain/format'
import { computeLeaveStats } from '../../domain/leaveStats'
import type { Doctor, LeaveRequest, SchoolHoliday } from '../../domain/types'
import { LOCALES, useLang, useT } from '../../i18n'
import { useNarrowScreen } from '../../lib/useNarrowScreen'
import { getAllLeaves, getSchoolHolidays } from '../../lib/api/leave'

const thClass = 'px-3 py-2 text-right font-medium'

/** Congés de l'année : validés, part en vacances scolaires, refus, ratio au groupe. */
export default function LeaveStatsTable({ year, doctors }: { year: number; doctors: Doctor[] }) {
  const t = useT()
  const { lang } = useLang()
  const days = (n: number) => t('stats.leave.days', { n })
  const avgDays = (n: number | null) => (n === null ? '—' : t('stats.leave.days', { n: fmtScore(n) }))
  const [leaves, setLeaves] = useState<LeaveRequest[] | null>(null)
  const [holidays, setHolidays] = useState<SchoolHoliday[]>([])
  const [error, setError] = useState(false)
  const narrow = useNarrowScreen()

  useEffect(() => {
    let active = true
    setLeaves(null)
    setError(false)
    Promise.all([getAllLeaves(`${year}-01-01`, `${year}-12-31`), getSchoolHolidays()])
      .then(([l, h]) => {
        if (!active) return
        setLeaves(l)
        setHolidays(h)
      })
      .catch(() => active && setError(true))
    return () => {
      active = false
    }
  }, [year])

  const stats = useMemo(
    () => (leaves ? computeLeaveStats({ year, leaves, doctors, schoolHolidays: holidays }) : null),
    [year, leaves, doctors, holidays],
  )

  if (error) return <p className="py-12 text-center text-[var(--color-danger)]">{t('stats.leave.loadError')}</p>
  if (!stats) return <p className="py-12 text-center text-[var(--color-text-muted)]">{t('common.loading')}</p>

  const byId = new Map(doctors.map((d) => [d.id, d]))
  const rows = stats.rows
    .filter((r) => byId.has(r.doctorId))
    .sort((a, b) => byId.get(a.doctorId)!.shortName.localeCompare(byId.get(b.doctorId)!.shortName, LOCALES[lang]))

  if (narrow) {
    const line = (label: string, value: ReactNode, sub?: ReactNode) => (
      <div className="flex items-baseline justify-between gap-3 px-2 py-1.5">
        <dt className="text-[14px] text-[var(--color-text-muted)]">{label}</dt>
        <dd className="min-w-0 text-right tabular-nums">
          <span className="block font-semibold">{value}</span>
          {sub && <span className="block text-[12px] text-[var(--color-text-muted)]">{sub}</span>}
        </dd>
      </div>
    )
    return (
      <ul className="flex flex-col gap-3">
        {rows.map((r) => (
          <li key={r.doctorId} className="rounded-[var(--radius-lg)] bg-[var(--color-surface)] p-3">
            <p className="px-2 pb-1 text-[17px] font-semibold">{byId.get(r.doctorId)!.shortName}</p>
            <dl className="flex flex-col">
              {line(t('stats.leave.validated'), days(r.validatedDays))}
              {line(t('stats.leave.schoolHolidays'), fmtPct(r.pctSchoolHoliday), days(r.schoolHolidayDays))}
              {line(t('stats.leave.refused'), r.refusedRequests, t('stats.leave.refusedInHoliday', { n: r.refusedInSchoolHoliday }))}
              {line(t('stats.leave.ratio'), r.ratioToGroup === null ? '—' : fmtPct(r.ratioToGroup * 100))}
            </dl>
          </li>
        ))}
        <li className="rounded-[var(--radius-lg)] bg-[var(--color-surface)] p-3 text-[var(--color-text-muted)]">
          <p className="px-2 pb-1 text-[17px] font-semibold">{t('stats.group')}</p>
          <dl className="flex flex-col">
            {line(t('stats.leave.validated'), avgDays(stats.group.validatedDays))}
            {line(t('stats.leave.schoolHolidays'), fmtPct(stats.group.pctSchoolHoliday))}
            {line(t('stats.leave.refused'), stats.group.refusedRequests === null ? '—' : fmtScore(stats.group.refusedRequests))}
            {line(t('stats.leave.ratio'), stats.group.validatedDays ? '100 %' : '—')}
          </dl>
        </li>
      </ul>
    )
  }

  return (
    <div className="overflow-x-auto rounded-[var(--radius-lg)] bg-[var(--color-surface)]">
      <table className="w-full min-w-[34rem] border-collapse text-[15px]">
        <thead>
          <tr className="text-left text-[13px] text-[var(--color-text-muted)]">
            <th scope="col" className="sticky left-0 bg-[var(--color-surface)] px-3 py-2 font-medium">{t('stats.doctor')}</th>
            <th scope="col" className={thClass}>{t('stats.leave.validated')}</th>
            <th scope="col" className={thClass}>{t('stats.leave.schoolHolidays')}</th>
            <th scope="col" className={thClass}>{t('stats.leave.refused')}</th>
            <th scope="col" className={thClass}>{t('stats.leave.ratio')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.doctorId} className="border-t border-[var(--color-separator)]">
              <th scope="row" className="sticky left-0 bg-[var(--color-surface)] px-3 py-2 text-left font-medium">
                {byId.get(r.doctorId)!.shortName}
              </th>
              <td className="px-3 py-2 text-right tabular-nums">{days(r.validatedDays)}</td>
              <td className="px-3 py-2 text-right tabular-nums">
                <span className="block font-semibold">{fmtPct(r.pctSchoolHoliday)}</span>
                <span className="block text-[12px] text-[var(--color-text-muted)]">{days(r.schoolHolidayDays)}</span>
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                <span className="block">{r.refusedRequests}</span>
                <span className="block text-[12px] text-[var(--color-text-muted)]">
                  {t('stats.leave.refusedInHoliday', { n: r.refusedInSchoolHoliday })}
                </span>
              </td>
              <td className="px-3 py-2 text-right font-semibold tabular-nums">
                {r.ratioToGroup === null ? '—' : fmtPct(r.ratioToGroup * 100)}
              </td>
            </tr>
          ))}
          <tr className="border-t border-[var(--color-separator)] text-[var(--color-text-muted)]">
            <th scope="row" className="sticky left-0 bg-[var(--color-surface)] px-3 py-2 text-left font-medium">{t('stats.group')}</th>
            <td className="px-3 py-2 text-right tabular-nums">{avgDays(stats.group.validatedDays)}</td>
            <td className="px-3 py-2 text-right font-semibold tabular-nums">{fmtPct(stats.group.pctSchoolHoliday)}</td>
            <td className="px-3 py-2 text-right tabular-nums">
              {stats.group.refusedRequests === null ? '—' : fmtScore(stats.group.refusedRequests)}
            </td>
            <td className="px-3 py-2 text-right tabular-nums">{stats.group.validatedDays ? '100 %' : '—'}</td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
