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
import { MONTH_NAMES } from './MonthGrid'

/** Colonnes de la version imprimée : une par poste. */
export const PRINT_POSTS: PostCode[] = ['J1', 'J2', 'J3', 'N1', 'N2']
const WEEKDAYS_SHORT = ['lu', 'ma', 'me', 'je', 've', 'sa', 'di']

/** Date et heure du serveur ou du jour, en JJ/MM/AAAA, fuseau Europe/Brussels. */
function fmtBrusselsDate(date: Date): string {
  return new Intl.DateTimeFormat('fr-BE', {
    timeZone: 'Europe/Brussels',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date)
}

function statusLine(info: MonthInfo): string {
  if (info.status === 'cloture') {
    return info.closedAt ? `Clôturé le ${fmtBrusselsDate(new Date(info.closedAt))}` : 'Clôturé'
  }
  return 'Publié, non clôturé'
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
      ‹ Planning
    </Link>
  )

  if (!validMonth) {
    return <Message back={back} text="Ce mois n’existe pas." />
  }
  if (error) {
    return <Message back={back} text="Impossible de charger le planning. Réessayez." danger />
  }
  if (!info) {
    return <Message back={back} text="Chargement…" />
  }
  if (info.status === 'preparation') {
    return <Message back={back} text="Ce mois n’est pas encore publié : il ne peut pas être imprimé." />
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
          Imprimer / PDF
        </button>
      </div>

      <header className="mb-3">
        <h1 className="text-[22px] font-bold leading-tight tracking-tight">
          Planning {MONTH_NAMES[month - 1]} {year} — {statusLine(info)}
        </h1>
        {info.correctedAfterClose && (
          <p className="text-[13px] font-medium text-[var(--color-holiday-text)]">Corrigé après clôture</p>
        )}
      </header>

      <table className="w-full table-fixed border-collapse text-center text-[13px]">
        <thead>
          <tr className="text-[12px] font-semibold">
            <th scope="col" className="w-[4.5rem] py-1 text-left">
              <span className="sr-only">Date</span>
            </th>
            {PRINT_POSTS.map((p) => (
              <th key={p} scope="col" className="py-1">
                {p}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {dates.map((date) => {
            const wd = weekday(date)
            const holiday = holidays.get(date)
            const kind = holiday ? 'ferie' : wd >= 6 ? 'weekend' : 'semaine'
            const label = `${WEEKDAYS_SHORT[wd - 1]} ${date.slice(8)}/${date.slice(5, 7)}`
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
        Imprimé le {fmtBrusselsDate(new Date())}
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
