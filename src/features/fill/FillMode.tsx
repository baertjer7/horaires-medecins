import { useCallback, useEffect, useMemo, useState } from 'react'
import { detectAlerts, withoutDismissed } from '../../domain/alerts'
import { datesOfMonth, weekday } from '../../domain/calendar'
import { countsInStats } from '../../domain/doctors'
import { balancePeriod, doctorBalances, excessCells, isMonthComplete } from '../../domain/balance'
import type { Period } from '../../domain/stats'
import { longWeekendOfCell, longWeekendShare, longWeekendWorkers } from '../../domain/longWeekends'
import { mergeOrHistory, OR_HISTORY_FROM_YEAR, orHistoryDates } from '../../domain/medals'
import { rankCandidates, upcomingHolidays } from '../../domain/suggest'
import type { Assignment, Desideratum, Doctor, IsoDate, LeaveRequest, PostCode, Settings } from '../../domain/types'
import { monthHasConcludedExchanges } from '../../lib/api/exchanges'
import { setMonthStatus } from '../../lib/api/months'
import type { MonthInfo, MonthStatus } from '../../lib/api/months'
import { getAssignments, getAssignmentsOnDates, setAssignment } from '../../lib/api/planning'
import { holidayName, monthNames, useLang, useT, weekdayNames } from '../../i18n'
import type { Lang, MessageKey } from '../../i18n'
import { HolidayMedal } from '../../components/Medal'
import MonthGrid from '../planning/MonthGrid'
import type { EmptyPost } from '../planning/MonthGrid'
import BalancePanel from './BalancePanel'
import ExcessSwitch from './ExcessSwitch'
import type { ExcessChoice } from './ExcessSwitch'
import { holidaysThisYearLabel } from './reason'
import ShiftPopover, { DAY_PARTNER } from './ShiftPopover'

export interface FillModeProps {
  year: number
  month: number
  info: MonthInfo
  /** Postes du mois, plus le jour qui précède et celui qui suit (détection des alertes). */
  assignments: Assignment[]
  doctors: Doctor[]
  settings: Settings
  highlighted: Set<string>
  leaves?: LeaveRequest[]
  desiderata?: Desideratum[]
  /** Signatures des alertes retirées par un admin (masquées de la grille). */
  dismissedAlerts?: Set<string>
  onAssignmentsChange(update: (prev: Assignment[]) => Assignment[]): void
  onStatusChange(info: MonthInfo): void
}

interface YearData {
  current: Assignment[]
  last: Assignment[]
  /** Shifts des dates Or (24/12, 25/12, 31/12, 01/01) de toutes les années : rotation de Noël / Nouvel An. */
  orHistory: Assignment[]
}

const yearRange = (y: number): [IsoDate, IsoDate] => [`${y}-01-01`, `${y}-12-31`]

const NO_DISMISSED = new Set<string>()
const NO_HIGHLIGHT = new Set<string>()

const isActiveOn = (d: Doctor, date: IsoDate) => d.startDate <= date && (d.endDate === null || d.endDate >= date)

const holderOf = (list: Assignment[], date: IsoDate, post: PostCode): string | null =>
  list.find((a) => a.date === date && a.post === post)?.doctorId ?? null

/** Remplace le titulaire de (date, poste), en créant la ligne localement si besoin. */
function withHolder(list: Assignment[], date: IsoDate, post: PostCode, doctorId: string | null): Assignment[] {
  const exists = list.some((a) => a.date === date && a.post === post)
  if (exists) return list.map((a) => (a.date === date && a.post === post ? { ...a, doctorId } : a))
  return doctorId === null ? list : [...list, { id: `local-${date}-${post}`, date, post, doctorId }]
}

const pillClass =
  'rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors active:opacity-60 disabled:opacity-40'
const primaryPill = `${pillClass} bg-[var(--color-accent)] text-white`
const secondaryPill = `${pillClass} bg-[var(--color-surface)] text-[var(--color-accent)]`

function shortDate(date: IsoDate, lang: Lang): string {
  return `${weekdayNames(lang)[weekday(date) - 1]} ${Number(date.slice(8))} ${monthNames(lang)[Number(date.slice(5, 7)) - 1]}`
}

/** Mode « Modifier » de l'écran Planning : grille, suggestions, cycle de vie du mois. */
export default function FillMode({
  year,
  month,
  info,
  assignments,
  doctors,
  settings,
  highlighted,
  leaves = [],
  desiderata = [],
  dismissedAlerts = NO_DISMISSED,
  onAssignmentsChange,
  onStatusChange,
}: FillModeProps) {
  const [yearData, setYearData] = useState<YearData | null>(null)
  const [selected, setSelected] = useState<(EmptyPost & { anchor: HTMLElement }) | null>(null)
  const [confirmClose, setConfirmClose] = useState(false)
  const [busy, setBusy] = useState(false)
  const [excessState, setExcessState] = useState<{ monthKey: string; choice: ExcessChoice }>({
    monthKey: `${year}-${month}`,
    choice: 'none',
  })
  const [error, setError] = useState<MessageKey | null>(null)
  const { lang } = useLang()
  const t = useT()
  /** Un échange conclu touche ce mois : il ne peut plus repasser en préparation. `null` : inconnu. */
  const [hasExchanges, setHasExchanges] = useState<boolean | null>(null)

  const dates = useMemo(() => datesOfMonth(year, month), [year, month])
  const monthFrom = dates[0]
  const monthTo = dates[dates.length - 1]

  useEffect(() => {
    let active = true
    Promise.all([
      getAssignments(...yearRange(year)),
      getAssignments(...yearRange(year - 1)),
      // L'historique est un plus : s'il manque, les suggestions retombent sur le classement habituel.
      Promise.resolve()
        .then(() => getAssignmentsOnDates(orHistoryDates(OR_HISTORY_FROM_YEAR, year + 1)))
        .catch(() => null),
    ])
      .then(([current, last, orHistory]) => active && setYearData({ current, last, orHistory: mergeOrHistory(orHistory ?? [], current, last) }))
      .catch(() => active && setError('fill.yearLoadError'))
    return () => {
      active = false
    }
  }, [year])

  const isPublished = info.status === 'publie'
  useEffect(() => {
    if (!isPublished) return
    let active = true
    setHasExchanges(null)
    monthHasConcludedExchanges(year, month)
      .then((v) => active && setHasExchanges(v))
      // Vérification impossible : on laisse le bouton actif plutôt que de bloquer l'admin.
      .catch(() => active && setHasExchanges(false))
    return () => {
      active = false
    }
  }, [isPublished, year, month])

  /**
   * Année précédente + année en cours (copie chargée) hors du mois affiché, état vivant pour le mois : couvre toute
   * fenêtre glissante de 12 mois qui se termine dans l'année affichée (les calculs rognent eux-mêmes à la fenêtre).
   */
  const yearAssignments = useMemo(() => {
    if (!yearData) return null
    const outside = [...yearData.last, ...yearData.current].filter((a) => a.date < monthFrom || a.date > monthTo)
    const inside = assignments.filter((a) => a.date >= monthFrom && a.date <= monthTo)
    return [...outside, ...inside]
  }, [yearData, assignments, monthFrom, monthTo])

  /** Historique des dates Or, avec l'état vivant du mois affiché (une case Or vient d'être attribuée). `undefined` : pas chargé. */
  const orHistory = useMemo(() => {
    if (!yearData || yearData.orHistory.length === 0) return undefined
    const outside = yearData.orHistory.filter((a) => a.date < monthFrom || a.date > monthTo)
    const inside = assignments.filter((a) => a.date >= monthFrom && a.date <= monthTo)
    return [...outside, ...inside]
  }, [yearData, assignments, monthFrom, monthTo])

  /** 12 derniers mois glissants, mois rempli compris (rognés à stats_start) : sert aux suggestions et à l'équilibrage. */
  const cumulative: Period | null = useMemo(
    () => balancePeriod(year, month, settings.statsStart),
    [year, month, settings.statsStart],
  )
  const monthComplete = useMemo(() => isMonthComplete(assignments, year, month), [assignments, year, month])
  // Le choix ne survit ni à un changement de mois ni à un mois redevenu incomplet : remise à zéro pendant le rendu,
  // pour ne jamais afficher un choix périmé.
  const monthKey = `${year}-${month}`
  if (excessState.monthKey !== monthKey || (!monthComplete && excessState.choice !== 'none')) {
    setExcessState({ monthKey, choice: 'none' })
  }
  const excessChoice = excessState.monthKey === monthKey && monthComplete ? excessState.choice : 'none'
  const excessActive: ExcessChoice = monthComplete && cumulative !== null ? excessChoice : 'none'
  const excess = useMemo(() => {
    if (excessActive === 'none' || !yearAssignments) return undefined
    const { targets, rows } = doctorBalances({ assignments: yearAssignments, doctors, settings, year, month })
    if (!targets) return undefined
    const cells = excessCells({
      assignments: yearAssignments, balances: rows, targets, settings, year, month, indicator: excessActive,
    })
    return { indicator: excessActive, cells }
  }, [excessActive, yearAssignments, doctors, settings, year, month])
  const validatedLeaves = useMemo(() => leaves.filter((l) => l.status === 'valide'), [leaves])

  const alerts = useMemo(
    () => withoutDismissed(detectAlerts({ assignments, validatedLeaves, desiderata }), dismissedAlerts),
    [assignments, validatedLeaves, desiderata, dismissedAlerts],
  )

  const doctorsById = useMemo(() => new Map(doctors.map((d) => [d.id, d])), [doctors])

  const candidates = useMemo(() => {
    if (!selected || !yearAssignments || !yearData) return null
    return rankCandidates({
      date: selected.date,
      post: selected.post,
      assignments: yearAssignments,
      lastYearAssignments: yearData.last,
      doctors,
      validatedLeaves,
      desiderata,
      settings,
      yearPeriod: cumulative,
      orHistory,
    })
  }, [selected, yearAssignments, yearData, doctors, validatedLeaves, desiderata, settings, cumulative, orHistory])

  // Le titulaire actuel reste toujours proposé, même hors de sa période.
  const externals = useMemo(
    () =>
      selected
        ? doctors
            .filter((d) => !countsInStats(d) && (isActiveOn(d, selected.date) || d.id === holderOf(assignments, selected.date, selected.post)))
            .sort((x, y) => x.shortName.localeCompare(y.shortName, 'fr'))
        : [],
    [selected, doctors, assignments],
  )

  /** Médecins internes hors période à cette date : absents du classement mais attribuables. */
  const outOfPeriod = useMemo(
    () =>
      selected
        ? doctors
            .filter((d) => countsInStats(d) && !isActiveOn(d, selected.date))
            .sort((x, y) => x.displayName.localeCompare(y.displayName, 'fr'))
        : [],
    [selected, doctors],
  )

  const holidays = useMemo(() => {
    if (!yearAssignments || !yearData) return null
    return upcomingHolidays({
      from: monthFrom,
      months: 3,
      assignments: yearAssignments,
      lastYearAssignments: yearData.last,
      doctors,
      settings,
      yearPeriod: cumulative,
      orHistory,
    })
  }, [yearAssignments, yearData, monthFrom, doctors, settings, cumulative, orHistory])

  /** Case d'un long week-end : longs week-ends libres de chaque médecin du staff (blocs entièrement planifiés, 12 mois) et médecins déjà présents dans ce bloc. */
  const longWeekend = useMemo(() => {
    const block = selected ? longWeekendOfCell(selected.date, selected.post, settings) : null
    if (!block) return null
    // Déjà présents dans ce bloc : tout shift du bloc (état vivant du mois compris), un long week-end ne compte qu'une fois.
    const worked = longWeekendWorkers(yearAssignments ?? assignments, block)
    if (!yearAssignments) return { free: new Map<string, number>(), worked }
    const { free } = longWeekendShare({ assignments: yearAssignments, doctors, settings, period: cumulative, month: { year, month } })
    return { free, worked }
  }, [selected, yearAssignments, assignments, doctors, settings, cumulative, year, month])

  const currentHolder = selected ? holderOf(assignments, selected.date, selected.post) : null
  const partnerPost = selected ? DAY_PARTNER[selected.post] : undefined
  const dayPartnerId = selected && partnerPost ? holderOf(assignments, selected.date, partnerPost) : null

  const closePopover = useCallback(() => setSelected(null), [])

  function choose(doctorId: string | null) {
    if (!selected) return
    const { date, post } = selected
    const previous = currentHolder
    setSelected(null)
    if (previous === doctorId) return
    setError(null)
    onAssignmentsChange((list) => withHolder(list, date, post, doctorId))
    setAssignment(date, post, doctorId).catch(() => {
      // On ne revient en arrière que si personne n'a modifié la case entre-temps.
      onAssignmentsChange((list) =>
        holderOf(list, date, post) === doctorId ? withHolder(list, date, post, previous) : list,
      )
      setError('fill.saveError')
    })
  }

  async function changeStatus(status: MonthStatus) {
    setBusy(true)
    setError(null)
    try {
      await setMonthStatus(year, month, status)
      setConfirmClose(false)
      onStatusChange({
        ...info,
        status,
        closedAt: status === 'cloture' ? new Date().toISOString() : null,
      })
    } catch {
      setError('fill.statusError')
    } finally {
      setBusy(false)
    }
  }

  const name = (id: string) => doctorsById.get(id)?.shortName ?? '?'

  return (
    <div className="lg:flex lg:items-start lg:gap-4 lg:px-4">
      <div className="min-w-0 flex-1">
        <div className="flex flex-col gap-3 px-4 pb-3 lg:px-0">
          <div className="flex flex-wrap gap-2">
            {info.status === 'preparation' && (
              <button type="button" disabled={busy} className={primaryPill} onClick={() => void changeStatus('publie')}>
                {t('fill.publish')}
              </button>
            )}
            {info.status === 'publie' && (
              <>
                <button type="button" disabled={busy} className={primaryPill} onClick={() => setConfirmClose(true)}>
                  {t('fill.close')}
                </button>
                <button
                  type="button"
                  disabled={busy || hasExchanges !== false}
                  aria-describedby={hasExchanges ? 'garde-preparation' : undefined}
                  className={secondaryPill}
                  onClick={() => void changeStatus('preparation')}
                >
                  {t('fill.backToPreparation')}
                </button>
              </>
            )}
          </div>
          {info.status === 'publie' && hasExchanges && (
            <p id="garde-preparation" className="text-[13px] text-[var(--color-text-muted)]">
              {t('fill.exchangesBlock')}
            </p>
          )}

          {confirmClose && (
            <div
              role="alertdialog"
              aria-labelledby="confirm-cloture"
              className="flex flex-col gap-3 rounded-[var(--radius-md)] bg-[var(--color-surface)] p-4 shadow-[var(--shadow-soft)]"
            >
              <p id="confirm-cloture" className="text-[15px]">
                {t('fill.closeConfirm')}
              </p>
              <div className="flex gap-2">
                <button type="button" disabled={busy} className={primaryPill} onClick={() => void changeStatus('cloture')}>
                  {t('fill.closeConfirmButton')}
                </button>
                <button type="button" className={secondaryPill} onClick={() => setConfirmClose(false)}>
                  {t('common.cancel')}
                </button>
              </div>
            </div>
          )}

          {error && (
            <p role="alert" className="text-[13px] text-[var(--color-danger)]">
              {t(error)}
            </p>
          )}

          <details className="group rounded-[var(--radius-md)] bg-[var(--color-surface)] px-4 py-2.5">
            <summary className="cursor-pointer list-none text-[15px] font-medium marker:hidden">
              <span aria-hidden="true" className="inline-block transition-transform group-open:rotate-90">
                ›
              </span>{' '}
              {t('fill.upcomingHolidays')}
            </summary>
            {holidays === null ? (
              <p className="py-2 text-[13px] text-[var(--color-text-muted)]">{t('common.loading')}</p>
            ) : holidays.length === 0 ? (
              <p className="py-2 text-[13px] text-[var(--color-text-muted)]">{t('fill.noHolidays')}</p>
            ) : (
              <ul className="mt-2 flex flex-col divide-y divide-[var(--color-separator)]">
                {holidays.map((h) => {
                  const count = h.suggestedDoctorId ? (h.holidaysThisYear[h.suggestedDoctorId] ?? 0) : 0
                  return (
                    <li key={h.date} className="py-2 text-[13px]">
                      <p className="font-medium">
                        {h.medal && h.dayMedal && h.nightMedal && (
                          <><HolidayMedal medal={h.medal} dayMedal={h.dayMedal} nightMedal={h.nightMedal} />{' '}</>
                        )}
                        {holidayName(h.label, lang)}{' '}
                        <span className="font-normal text-[var(--color-text-muted)]">· {shortDate(h.date, lang)}</span>
                        {h.ideal24h && (
                          <span className="font-normal text-[var(--color-text-muted)]"> · {t('fill.ideal24h')}</span>
                        )}
                      </p>
                      <p className="text-[var(--color-text-muted)]">
                        {t('fill.lastYear', {
                          names:
                            h.lastYearDoctorIds.length > 0 ? h.lastYearDoctorIds.map(name).join(', ') : t('fill.nobody'),
                        })}
                      </p>
                      {h.suggestedDoctorId && (
                        <p>
                          {h.suggestedLastYear === undefined
                            ? t('fill.suggestion', {
                                name: name(h.suggestedDoctorId),
                                count: holidaysThisYearLabel(count, lang),
                              })
                            : h.suggestedLastYear === null
                              ? t('fill.suggestion.orNever', { name: name(h.suggestedDoctorId) })
                              : t('fill.suggestion.or', { name: name(h.suggestedDoctorId), year: h.suggestedLastYear })}
                        </p>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </details>
        </div>

        {cumulative !== null && (
          <div className="px-4 pb-3 lg:px-0">
            <ExcessSwitch complete={monthComplete} value={excessActive} onChange={(choice) => setExcessState({ monthKey, choice })} />
          </div>
        )}

        <MonthGrid
          year={year}
          month={month}
          assignments={assignments}
          doctors={doctors}
          leaves={leaves}
          desiderata={desiderata}
          alerts={alerts}
          highlighted={excess ? NO_HIGHLIGHT : highlighted}
          excess={excess}
          onPostClick={(target, anchor) =>
            setSelected((s) => (s?.anchor === anchor ? null : { date: target.date, post: target.post, anchor }))
          }
          selected={selected}
          dense
          holidayOverrides={settings.holidayOverrides}
        />

        {yearAssignments && (
          <BalancePanel year={year} month={month} assignments={yearAssignments} doctors={doctors} settings={settings} excessIndicator={excessActive} />
        )}
      </div>

      {selected && (
        <ShiftPopover
          key={`${selected.date}-${selected.post}`}
          anchor={selected.anchor}
          date={selected.date}
          post={selected.post}
          currentDoctorId={currentHolder}
          candidates={candidates}
          externals={externals}
          outOfPeriod={outOfPeriod}
          doctorsById={doctorsById}
          dayPartnerId={dayPartnerId}
          longWeekend={longWeekend}
          onChoose={choose}
          onClose={closePopover}
        />
      )}
    </div>
  )
}
