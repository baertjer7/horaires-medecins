import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { belgianHolidays, datesOfMonth, weekday } from '../../domain/calendar'
import { DEFAULT_SETTINGS } from '../../domain/types'
import type { Assignment, Doctor, PostCode, Settings } from '../../domain/types'
import { listDoctors } from '../../lib/api/doctors'
import { getMonth } from '../../lib/api/months'
import type { MonthInfo } from '../../lib/api/months'
import { getAssignments } from '../../lib/api/planning'
import { getSettings } from '../../lib/api/settings'
import { fmtBrusselsDate, holidayName, monthNames, postLabel, translate, useLang, useT, weekdayTinyNames } from '../../i18n'
import type { Lang } from '../../i18n'

/** Colonnes de la version imprimée : une par shift. */
export const PRINT_POSTS: PostCode[] = ['J1', 'J2', 'J3', 'N1', 'N2']

function statusLine(info: MonthInfo, lang: Lang): string {
  if (info.status === 'cloture') {
    return info.closedAt
      ? translate(lang, 'print.closedOn', { date: fmtBrusselsDate(new Date(info.closedAt), lang) })
      : translate(lang, 'month.closed')
  }
  return translate(lang, 'print.publishedNotClosed')
}

export default function PrintPage() {
  const params = useParams()
  const year = Number(params.year)
  const month = Number(params.month)
  const validMonth = Number.isInteger(year) && Number.isInteger(month) && month >= 1 && month <= 12
  const [info, setInfo] = useState<MonthInfo | null>(null)
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [doctors, setDoctors] = useState<Doctor[]>([])
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [error, setError] = useState(false)
  const { lang } = useLang()
  const t = useT()

  useEffect(() => {
    if (!validMonth) return
    let active = true
    setInfo(null)
    setError(false)
    const dates = datesOfMonth(year, month)
    ;(async () => {
      const monthInfo = await getMonth(year, month)
      if (monthInfo.status === 'preparation') {
        if (active) setInfo(monthInfo)
        return
      }
      const [list, rows, s] = await Promise.all([
        listDoctors(),
        getAssignments(dates[0], dates[dates.length - 1]),
        // Réglages indisponibles : les valeurs par défaut suffisent (jours fériés).
        getSettings().catch(() => DEFAULT_SETTINGS),
      ])
      if (!active) return
      setDoctors(list)
      setAssignments(rows)
      setSettings(s)
      setInfo(monthInfo)
    })().catch(() => active && setError(true))
    return () => {
      active = false
    }
  }, [year, month, validMonth])

  const dates = useMemo(() => (validMonth ? datesOfMonth(year, month) : []), [year, month, validMonth])
  const holidays = useMemo(
    () => (validMonth ? belgianHolidays(year, settings.holidayOverrides) : new Map<string, string>()),
    [year, validMonth, settings.holidayOverrides],
  )
  const names = useMemo(() => new Map(doctors.map((d) => [d.id, d.shortName])), [doctors])
  const byDatePost = useMemo(
    () => new Map(assignments.map((a) => [`${a.date}|${a.post}`, a])),
    [assignments],
  )

  const back = (
    <Link to="/planning" className="print:hidden text-[15px] text-[var(--color-accent)] active:opacity-60">
      {t('print.back')}
    </Link>
  )

  if (!validMonth) {
    return <Message back={back} text={t('print.invalidMonth')} />
  }
  if (error) {
    return <Message back={back} text={t('planning.loadError')} danger />
  }
  if (!info) {
    return <Message back={back} text={t('common.loading')} />
  }
  if (info.status === 'preparation') {
    return <Message back={back} text={t('print.notPublished')} />
  }

  return (
    <div className="print-page mx-auto max-w-3xl px-4 pb-8 pt-4">
      <div className="mb-3 flex items-center justify-between print:hidden">
        {back}
        <button
          type="button"
          onClick={() => window.print()}
          className="rounded-full bg-[var(--color-accent)] px-4 py-1.5 text-[15px] font-medium text-white active:opacity-80"
        >
          {t('print.print')}
        </button>
      </div>

      <header className="mb-3">
        <h1 className="text-[22px] font-bold leading-tight tracking-tight">
          {t('print.title', { month: monthNames(lang)[month - 1], year, status: statusLine(info, lang) })}
        </h1>
        {info.correctedAfterClose && (
          <p className="text-[13px] font-medium text-[var(--color-holiday-text)]">{t('month.correctedAfterClose')}</p>
        )}
      </header>

      <table className="w-full table-fixed border-collapse text-center text-[13px]">
        <thead>
          <tr className="text-[12px] font-semibold">
            <th scope="col" className="w-[4.5rem] py-1 text-left">
              <span className="sr-only">{t('common.date')}</span>
            </th>
            {PRINT_POSTS.map((p) => (
              <th key={p} scope="col" className="py-1">
                {postLabel(p, lang)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {dates.map((date) => {
            const wd = weekday(date)
            const holidayLabel = holidays.get(date)
            const holiday = holidayLabel && holidayName(holidayLabel, lang)
            const kind = holiday ? 'ferie' : wd >= 6 ? 'weekend' : 'semaine'
            const label = `${weekdayTinyNames(lang)[wd - 1]} ${date.slice(8)}/${date.slice(5, 7)}`
            return (
              <tr
                key={date}
                data-kind={kind}
                title={holiday}
                className={`border-t border-[var(--color-separator)] ${
                  kind === 'ferie'
                    ? 'bg-[var(--color-row-holiday)]'
                    : kind === 'weekend'
                      ? 'bg-[var(--color-row-weekend)]'
                      : ''
                }`}
              >
                <th scope="row" className="py-[3px] text-left font-medium tabular-nums">
                  {label}
                </th>
                {PRINT_POSTS.map((post) => {
                  const doctorId = byDatePost.get(`${date}|${post}`)?.doctorId ?? null
                  return (
                    <td key={post} className="break-words px-0.5 py-[3px] leading-tight">
                      {doctorId ? (names.get(doctorId) ?? '?') : ''}
                    </td>
                  )
                })}
              </tr>
            )
          })}
        </tbody>
      </table>

      <footer className="mt-3 text-[11px] text-[var(--color-text-muted)]">
        {t('print.printedOn', { date: fmtBrusselsDate(new Date(), lang) })}
      </footer>
    </div>
  )
}

function Message({ back, text, danger = false }: { back: React.ReactNode; text: string; danger?: boolean }) {
  return (
    <div className="mx-auto max-w-3xl px-4 pt-4">
      {back}
      <p
        className={`py-12 text-center ${danger ? 'text-[var(--color-danger)]' : 'text-[var(--color-text-muted)]'}`}
      >
        {text}
      </p>
    </div>
  )
}
