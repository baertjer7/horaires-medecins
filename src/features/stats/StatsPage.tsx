import { useEffect, useMemo, useState } from 'react'
import { countsInStats, todayIso } from '../../domain/doctors'
import { clipToStatsStart, computeEquity, samePeriodLastYear, statsPeriod } from '../../domain/stats'
import type { Period } from '../../domain/stats'
import { medalsReport } from '../../domain/medalsReport'
import { mergeOrHistory, OR_HISTORY_FROM_YEAR, orHistoryDates } from '../../domain/medals'
import { upcomingHolidays } from '../../domain/suggest'
import { DEFAULT_SETTINGS } from '../../domain/types'
import type { Assignment, Doctor, Settings } from '../../domain/types'
import { useT } from '../../i18n'
import type { MessageKey } from '../../i18n'
import { listDoctors } from '../../lib/api/doctors'
import { getPublishedMonths } from '../../lib/api/months'
import { getAssignments, getAssignmentsOnDates } from '../../lib/api/planning'
import { getSettings } from '../../lib/api/settings'
import DoctorSheet from './DoctorSheet'
import EquityTable from './EquityTable'
import type { EquityView } from './EquityTable'
import LeaveStatsTable from './LeaveStatsTable'
import MedalsTable from './MedalsTable'
import UpcomingHolidays from './UpcomingHolidays'

type Tab = 'equite' | 'conges' | 'medailles' | 'feries'

const TABS: [Tab, MessageKey][] = [
  ['equite', 'stats.tab.equite'],
  ['conges', 'stats.tab.conges'],
  ['medailles', 'stats.tab.medailles'],
  ['feries', 'stats.tab.feries'],
]

const VIEWS: [EquityView, MessageKey][] = [
  ['annee', 'stats.view.annee'],
  ['moyenne', 'stats.view.moyenne'],
  ['comparaison', 'stats.view.comparaison'],
]

const selectClass =
  'rounded-[var(--radius-md)] bg-[var(--color-surface)] px-3 py-2 text-[15px] outline-none focus:ring-2 focus:ring-[var(--color-accent)]'

interface Loaded {
  doctors: Doctor[]
  settings: Settings
  /** Postes des seuls mois publiés ou clôturés. */
  assignments: Assignment[]
  /** Shifts publiés des dates Or de toutes les années (dernier Noël / Nouvel An, rotation). */
  orHistory: Assignment[]
}

const monthKey = (date: string) => date.slice(0, 7)

/** Gestion › Statistiques (admins) : équité, congés, fériés à venir. Indicateurs, jamais bloquants. */
export default function StatsPage() {
  const t = useT()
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
      getPublishedMonths(OR_HISTORY_FROM_YEAR, thisYear + 1),
      // L'historique est un plus : sans lui, « jamais » s'affiche et la rotation reste neutre.
      Promise.resolve()
        .then(() => getAssignmentsOnDates(orHistoryDates(OR_HISTORY_FROM_YEAR, thisYear + 1)))
        .catch(() => [] as Assignment[]),
    ])
      .then(([doctors, settings, all, published, history]) => {
        if (!active) return
        const visible = (a: Assignment) => published.has(monthKey(a.date))
        setData({
          doctors,
          settings,
          assignments: all.filter(visible),
          orHistory: mergeOrHistory((history ?? []).filter(visible), all.filter(visible)),
        })
      })
      .catch(() => active && setError(true))
    return () => {
      active = false
    }
  }, [thisYear])

  const doctors = useMemo(() => (data ? data.doctors.filter(countsInStats) : []), [data])
  const statsStart = data?.settings.statsStart ?? DEFAULT_SETTINGS.statsStart
  // Toute période est rognée à `stats_start` ; `null` = année antérieure, affichée « — ».
  const period: Period | null = useMemo(() => statsPeriod(year, statsStart, today), [year, statsStart, today])
  const lastPeriod = useMemo(
    () => (period ? clipToStatsStart(samePeriodLastYear(period), statsStart) : null),
    [period, statsStart],
  )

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
      yearPeriod: statsPeriod(thisYear, data.settings.statsStart, today),
      orHistory: data.orHistory.length > 0 ? data.orHistory : undefined,
    })
  }, [data, doctors, today, thisYear])

  const medals = useMemo(
    () =>
      data
        ? medalsReport({
            assignments: data.assignments,
            history: data.orHistory,
            doctors: data.doctors,
            settings: data.settings,
            year,
            today,
          })
        : null,
    [data, year, today],
  )

  const selectedDoctor = selected ? doctors.find((d) => d.id === selected) : undefined

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4 px-4 pb-6">
      <header className="pt-11">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">{t('manage.stats')}</h1>
      </header>

      <div role="tablist" aria-label={t('manage.stats')} className="grid grid-cols-2 gap-1 rounded-[var(--radius-md)] bg-[var(--color-surface)] p-1 sm:grid-cols-4">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`rounded-[calc(var(--radius-md)-3px)] px-3 py-1.5 text-[14px] font-medium ${
              tab === key
                ? 'bg-[var(--color-bg)] text-[var(--color-text)] shadow-[var(--shadow-soft)]'
                : 'text-[var(--color-text-muted)]'
            }`}
          >
            {t(label)}
          </button>
        ))}
      </div>

      {tab !== 'feries' && (
        <div className="flex flex-wrap gap-2">
          <select aria-label={t('stats.year')} value={year} onChange={(e) => setYear(Number(e.target.value))} className={selectClass}>
            {[thisYear, thisYear - 1].map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
          {tab === 'equite' && (
            <select aria-label={t('stats.view')} value={view} onChange={(e) => setView(e.target.value as EquityView)} className={selectClass}>
              {VIEWS.map(([key, label]) => (
                <option key={key} value={key}>{t(label)}</option>
              ))}
            </select>
          )}
        </div>
      )}

      {error ? (
        <p className="py-12 text-center text-[var(--color-danger)]">{t('stats.loadError')}</p>
      ) : !data || !equity || !lastEquity ? (
        <p className="py-12 text-center text-[var(--color-text-muted)]">{t('common.loading')}</p>
      ) : tab === 'equite' ? (
        <>
          <p className="px-1 text-[13px] text-[var(--color-text-muted)]">
            {t('stats.equityNote')}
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
      ) : tab === 'medailles' ? (
        medals && <MedalsTable report={medals} doctors={data.doctors} year={year} />
      ) : (
        <UpcomingHolidays items={upcoming} doctors={doctors} />
      )}

      {data && selectedDoctor && (
        <DoctorSheet
          doctor={selectedDoctor}
          doctors={doctors}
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
