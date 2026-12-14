import { useEffect, useMemo, useState } from 'react'
import { detectAlerts, withoutDismissed } from '../../domain/alerts'
import { datesOfMonth, weekday } from '../../domain/calendar'
import type { Period } from '../../domain/stats'
import { rankCandidates, upcomingHolidays } from '../../domain/suggest'
import type { Assignment, Desideratum, Doctor, IsoDate, LeaveRequest, PostCode, Settings } from '../../domain/types'
import { monthHasConcludedExchanges } from '../../lib/api/exchanges'
import { setMonthStatus } from '../../lib/api/months'
import type { MonthInfo, MonthStatus } from '../../lib/api/months'
import { getAssignments, setAssignment } from '../../lib/api/planning'
import MonthGrid, { MONTH_NAMES, WEEKDAYS } from '../planning/MonthGrid'
import type { EmptyPost } from '../planning/MonthGrid'
import CandidatePanel from './CandidatePanel'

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
}

const yearRange = (y: number): [IsoDate, IsoDate] => [`${y}-01-01`, `${y}-12-31`]

const NO_DISMISSED = new Set<string>()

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

function shortDate(date: IsoDate): string {
  return `${WEEKDAYS[weekday(date) - 1]} ${Number(date.slice(8))} ${MONTH_NAMES[Number(date.slice(5, 7)) - 1]}`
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
  const [selected, setSelected] = useState<EmptyPost | null>(null)
  const [confirmClose, setConfirmClose] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** Un échange conclu touche ce mois : il ne peut plus repasser en préparation. `null` : inconnu. */
  const [hasExchanges, setHasExchanges] = useState<boolean | null>(null)

  const dates = useMemo(() => datesOfMonth(year, month), [year, month])
  const monthFrom = dates[0]
  const monthTo = dates[dates.length - 1]

  useEffect(() => {
    let active = true
    Promise.all([getAssignments(...yearRange(year)), getAssignments(...yearRange(year - 1))])
      .then(([current, last]) => active && setYearData({ current, last }))
      .catch(() => active && setError('Impossible de charger les statistiques de l’année. Réessayez.'))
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

  /** Année en cours : la copie chargée hors du mois affiché, l'état vivant pour le mois. */
  const yearAssignments = useMemo(() => {
    if (!yearData) return null
    const outside = yearData.current.filter((a) => a.date < monthFrom || a.date > monthTo)
    const inside = assignments.filter((a) => a.date >= monthFrom && a.date <= monthTo)
    return [...outside, ...inside]
  }, [yearData, assignments, monthFrom, monthTo])

  const yearPeriod: Period = useMemo(() => ({ from: `${year}-01-01`, to: `${year}-12-31` }), [year])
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
      yearPeriod,
    })
  }, [selected, yearAssignments, yearData, doctors, validatedLeaves, desiderata, settings, yearPeriod])

  // Le titulaire actuel reste toujours proposé, même hors de sa période.
  const externals = useMemo(
    () =>
      selected
        ? doctors
            .filter((d) => d.isExternal && (isActiveOn(d, selected.date) || d.id === holderOf(assignments, selected.date, selected.post)))
            .sort((x, y) => x.shortName.localeCompare(y.shortName, 'fr'))
        : [],
    [selected, doctors, assignments],
  )

  /** Médecins internes hors période à cette date : absents du classement mais attribuables. */
  const outOfPeriod = useMemo(
    () =>
      selected
        ? doctors
            .filter((d) => !d.isExternal && !isActiveOn(d, selected.date))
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
      yearPeriod,
    })
  }, [yearAssignments, yearData, monthFrom, doctors, settings, yearPeriod])

  const currentHolder = selected ? holderOf(assignments, selected.date, selected.post) : null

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
      setError('L’attribution n’a pas pu être enregistrée. Réessayez.')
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
      setError('Le statut du mois n’a pas pu être modifié. Réessayez.')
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
                Publier le mois
              </button>
            )}
            {info.status === 'publie' && (
              <>
                <button type="button" disabled={busy} className={primaryPill} onClick={() => setConfirmClose(true)}>
                  Clôturer le mois
                </button>
                <button
                  type="button"
                  disabled={busy || hasExchanges !== false}
                  aria-describedby={hasExchanges ? 'garde-preparation' : undefined}
                  className={secondaryPill}
                  onClick={() => void changeStatus('preparation')}
                >
                  Repasser en préparation
                </button>
              </>
            )}
          </div>
          {info.status === 'publie' && hasExchanges && (
            <p id="garde-preparation" className="text-[13px] text-[var(--color-text-muted)]">
              Des échanges ont été conclus sur ce mois : annulez-les d’abord (Échanges › Historique).
            </p>
          )}

          {confirmClose && (
            <div
              role="alertdialog"
              aria-labelledby="confirm-cloture"
              className="flex flex-col gap-3 rounded-[var(--radius-md)] bg-[var(--color-surface)] p-4 shadow-[var(--shadow-soft)]"
            >
              <p id="confirm-cloture" className="text-[15px]">
                Le mois sera figé : lecture seule pour tous, plus d’échanges. Un admin pourra encore le corriger.
              </p>
              <div className="flex gap-2">
                <button type="button" disabled={busy} className={primaryPill} onClick={() => void changeStatus('cloture')}>
                  Clôturer
                </button>
                <button type="button" className={secondaryPill} onClick={() => setConfirmClose(false)}>
                  Annuler
                </button>
              </div>
            </div>
          )}

          {error && (
            <p role="alert" className="text-[13px] text-[var(--color-danger)]">
              {error}
            </p>
          )}

          <details className="group rounded-[var(--radius-md)] bg-[var(--color-surface)] px-4 py-2.5">
            <summary className="cursor-pointer list-none text-[15px] font-medium marker:hidden">
              <span aria-hidden="true" className="inline-block transition-transform group-open:rotate-90">
                ›
              </span>{' '}
              Fériés à venir
            </summary>
            {holidays === null ? (
              <p className="py-2 text-[13px] text-[var(--color-text-muted)]">Chargement…</p>
            ) : holidays.length === 0 ? (
              <p className="py-2 text-[13px] text-[var(--color-text-muted)]">Aucun férié dans les trois prochains mois.</p>
            ) : (
              <ul className="mt-2 flex flex-col divide-y divide-[var(--color-separator)]">
                {holidays.map((h) => {
                  const count = h.suggestedDoctorId ? (h.holidaysThisYear[h.suggestedDoctorId] ?? 0) : 0
                  return (
                    <li key={h.date} className="py-2 text-[13px]">
                      <p className="font-medium">
                        {h.label} <span className="font-normal text-[var(--color-text-muted)]">· {shortDate(h.date)}</span>
                      </p>
                      <p className="text-[var(--color-text-muted)]">
                        L’an dernier :{' '}
                        {h.lastYearDoctorIds.length > 0 ? h.lastYearDoctorIds.map(name).join(', ') : 'personne'}
                      </p>
                      {h.suggestedDoctorId && (
                        <p>
                          Suggestion : {name(h.suggestedDoctorId)} ({count} férié{count > 1 ? 's' : ''} cette année)
                        </p>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </details>
        </div>

        <MonthGrid
          year={year}
          month={month}
          assignments={assignments}
          doctors={doctors}
          leaves={leaves}
          alerts={alerts}
          highlighted={highlighted}
          onPostClick={(target) => setSelected({ date: target.date, post: target.post })}
          dense
          holidayOverrides={settings.holidayOverrides}
        />
      </div>

      {selected && (
        <CandidatePanel
          date={selected.date}
          post={selected.post}
          currentDoctorId={currentHolder}
          candidates={candidates}
          externals={externals}
          outOfPeriod={outOfPeriod}
          doctorsById={doctorsById}
          onChoose={choose}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  )
}
