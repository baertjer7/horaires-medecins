import { useEffect, useMemo, useState } from 'react'
import { todayIso } from '../../domain/doctors'
import { computeEquity, samePeriodLastYear } from '../../domain/stats'
import type { Period } from '../../domain/stats'
import { upcomingHolidays } from '../../domain/suggest'
import type { Assignment, Doctor, Settings } from '../../domain/types'
import { listDoctors } from '../../lib/api/doctors'
import { getPublishedMonths } from '../../lib/api/months'
import { getAssignments } from '../../lib/api/planning'
import { getSettings } from '../../lib/api/settings'
import DoctorSheet from './DoctorSheet'
import EquityTable from './EquityTable'
import type { EquityView } from './EquityTable'
import LeaveStatsTable from './LeaveStatsTable'
import UpcomingHolidays from './UpcomingHolidays'

type Tab = 'equite' | 'conges' | 'feries'

const TABS: [Tab, string][] = [
  ['equite', 'Équité'],
  ['conges', 'Congés'],
  ['feries', 'Fériés à venir'],
]

const VIEWS: [EquityView, string][] = [
  ['annee', 'Année en cours'],
  ['moyenne', 'Moyenne par mois'],
  ['comparaison', 'Comparaison année précédente'],
]

const selectClass =
  'rounded-[var(--radius-md)] bg-[var(--color-surface)] px-3 py-2 text-[15px] outline-none focus:ring-2 focus:ring-[var(--color-accent)]'

interface Loaded {
  doctors: Doctor[]
  settings: Settings
  /** Postes des seuls mois publiés ou clôturés. */
  assignments: Assignment[]
}

const monthKey = (date: string) => date.slice(0, 7)

/** Gestion › Statistiques (admins) : équité, congés, fériés à venir. Indicateurs, jamais bloquants. */
export default function StatsPage() {
  const today = todayIso()
  const thisYear = Number(today.slice(0, 4))
  const [tab, setTab] = useState<Tab>('equite')
  const [year, setYear] = useState(thisYear)
  const [view, setView] = useState<EquityView>('annee')
  const [data, setData] = useState<Loaded | null>(null)
  const [error, setError] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    Promise.all([
      listDoctors(),
      getSettings(),
      getAssignments(`${thisYear - 2}-01-01`, `${thisYear}-12-31`),
      getPublishedMonths(thisYear - 2, thisYear),
    ])
      .then(([doctors, settings, all, published]) => {
        if (!active) return
        setData({ doctors, settings, assignments: all.filter((a) => published.has(monthKey(a.date))) })
      })
      .catch(() => active && setError(true))
    return () => {
      active = false
    }
  }, [thisYear])

  const doctors = useMemo(() => (data ? data.doctors.filter((d) => !d.isExternal) : []), [data])
  const period: Period = useMemo(
    () => ({ from: `${year}-01-01`, to: today < `${year}-12-31` ? today : `${year}-12-31` }),
    [year, today],
  )
  const lastPeriod = useMemo(() => samePeriodLastYear(period), [period])

  const equity = useMemo(
    () => (data ? computeEquity({ assignments: data.assignments, doctors, settings: data.settings, period }) : null),
    [data, doctors, period],
  )
  const lastEquity = useMemo(
    () => (data ? computeEquity({ assignments: data.assignments, doctors, settings: data.settings, period: lastPeriod }) : null),
    [data, doctors, lastPeriod],
  )

  const upcoming = useMemo(() => {
    if (!data) return []
    return upcomingHolidays({
      from: today,
      months: 6,
      assignments: data.assignments,
      lastYearAssignments: data.assignments,
      doctors,
      settings: data.settings,
      yearPeriod: { from: `${thisYear}-01-01`, to: today },
    })
  }, [data, doctors, today, thisYear])

  const selectedDoctor = selected ? doctors.find((d) => d.id === selected) : undefined

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4 px-4 pb-6">
      <header className="pt-11">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">Statistiques</h1>
      </header>

      <div role="tablist" aria-label="Statistiques" className="flex gap-1 rounded-[var(--radius-md)] bg-[var(--color-surface)] p-1">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`flex-1 rounded-[calc(var(--radius-md)-3px)] px-3 py-1.5 text-[14px] font-medium ${
              tab === key
                ? 'bg-[var(--color-bg)] text-[var(--color-text)] shadow-[var(--shadow-soft)]'
                : 'text-[var(--color-text-muted)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab !== 'feries' && (
        <div className="flex flex-wrap gap-2">
          <select aria-label="Année" value={year} onChange={(e) => setYear(Number(e.target.value))} className={selectClass}>
            {[thisYear, thisYear - 1].map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
          {tab === 'equite' && (
            <select aria-label="Vue" value={view} onChange={(e) => setView(e.target.value as EquityView)} className={selectClass}>
              {VIEWS.map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
          )}
        </div>
      )}

      {error ? (
        <p className="py-12 text-center text-[var(--color-danger)]">Impossible de charger les statistiques. Réessayez.</p>
      ) : !data || !equity || !lastEquity ? (
        <p className="py-12 text-center text-[var(--color-text-muted)]">Chargement…</p>
      ) : tab === 'equite' ? (
        <>
          <p className="px-1 text-[13px] text-[var(--color-text-muted)]">
            Mois publiés et clôturés, en heures prestées, au prorata de chacun. Indicateurs seulement.
          </p>
          <EquityTable
            doctors={doctors}
            data={equity}
            previous={lastEquity}
            view={view}
            thresholds={data.settings.thresholds}
            onSelectDoctor={setSelected}
          />
        </>
      ) : tab === 'conges' ? (
        <LeaveStatsTable year={year} doctors={doctors} />
      ) : (
        <UpcomingHolidays items={upcoming} doctors={doctors} />
      )}

      {data && selectedDoctor && (
        <DoctorSheet
          doctor={selectedDoctor}
          year={year}
          assignments={data.assignments}
          settings={data.settings}
          period={period}
          lastPeriod={lastPeriod}
          metrics={equity?.rows.find((r) => r.doctorId === selectedDoctor.id)}
          lastMetrics={lastEquity?.rows.find((r) => r.doctorId === selectedDoctor.id)}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  )
}
