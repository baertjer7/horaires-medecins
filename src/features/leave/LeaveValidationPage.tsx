import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CSSProperties, FormEvent } from 'react'
import LateBadge from '../../components/LateBadge'
import { fieldClass } from '../../components/ui'
import { datesOfMonth } from '../../domain/calendar'
import { decisionWait } from '../../domain/campaigns'
import { todayIso } from '../../domain/doctors'
import { fmtShare, isSingular } from '../../domain/format'
import { longWeekendHint } from '../../domain/leaveHint'
import { windowStart } from '../../domain/balance'
import { computeLeaveStats } from '../../domain/leaveStats'
import type { LeaveMetrics } from '../../domain/leaveStats'
import type { Assignment, Doctor, IsoDate, SchoolHoliday, Settings } from '../../domain/types'
import { listDoctors } from '../../lib/api/doctors'
import { getAssignments } from '../../lib/api/planning'
import { getSettings } from '../../lib/api/settings'
import { adminCancelLeave, adminSetLeave, decideLeave, getAllLeaves, getSchoolHolidays, listCampaigns } from '../../lib/api/leave'
import type { Campaign, LeaveRequestDetail } from '../../lib/api/leave'
import { useLang, useT } from '../../i18n'
import type { MessageKey, TFunction } from '../../i18n'
import { currentMonth, dangerPill, dayMonth, MonthSwitcher, numericDate, primaryPill, rangeLabel, secondaryPill } from './shared'
import type { YearMonth } from './shared'

const labelClass = 'flex flex-col gap-1 text-[13px] text-[var(--color-text-muted)]'
const inputClass = `${fieldClass} bg-[var(--color-bg)] text-[var(--color-text)]`
const cardList = 'overflow-hidden rounded-[var(--radius-lg)] bg-[var(--color-surface)]'
const cardItem = 'flex flex-col gap-2.5 border-b border-[var(--color-separator)] px-4 py-3 last:border-b-0'

const countDays = (start: IsoDate, end: IsoDate) =>
  Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000) + 1

const overlaps = (l: LeaveRequestDetail, from: IsoDate, to: IsoDate) => l.startDate <= to && l.endDate >= from

function metricsText(m: LeaveMetrics | undefined, t: TFunction): string {
  const r = m ?? { validatedDays: 0, schoolHolidayDays: 0, refusedRequests: 0 }
  return t('validation.metrics', {
    validated: r.validatedDays,
    school: r.schoolHolidayDays,
    refused: r.refusedRequests,
  })
}

/** « Absents par jour » : une barre par jour (congés validés + demandes en attente). */
function AbsenceHistogram({ dates, leaves }: { dates: IsoDate[]; leaves: LeaveRequestDetail[] }) {
  const { lang } = useLang()
  const t = useT()
  const counts = dates.map((date) => {
    const here = leaves.filter((l) => l.startDate <= date && date <= l.endDate)
    const validated = new Set(here.filter((l) => l.status === 'valide').map((l) => l.doctorId))
    const pending = new Set(here.filter((l) => l.status === 'en_attente' && !validated.has(l.doctorId)).map((l) => l.doctorId))
    return { date, validated: validated.size, pending: pending.size }
  })
  const max = Math.max(1, ...counts.map((c) => c.validated + c.pending))
  return (
    <figure className="flex flex-col gap-2 rounded-[var(--radius-lg)] bg-[var(--color-surface)] p-4">
      <figcaption className="text-[15px] font-semibold">{t('validation.histogram')}</figcaption>
      <div className="flex h-[var(--histogram-height)] items-end gap-[2px]">
        {counts.map((c) => {
          const total = c.validated + c.pending
          const date = dayMonth(c.date, lang)
          return (
            <div
              key={c.date}
              role="img"
              aria-label={t(total > 1 ? 'validation.absent.other' : 'validation.absent.one', { date, n: total })}
              title={t('validation.barTitle', { date, validated: c.validated, pending: c.pending })}
              className="flex h-full min-w-0 flex-1 flex-col justify-end"
            >
              <span
                className="rounded-t-[3px] bg-[var(--color-leave-pending)] opacity-60"
                style={{ height: `${(c.pending / max) * 100}%` } as CSSProperties}
              />
              <span
                className={`bg-[var(--color-leave-valid)] ${c.pending === 0 ? 'rounded-t-[3px]' : ''}`}
                style={{ height: `${(c.validated / max) * 100}%` } as CSSProperties}
              />
            </div>
          )
        })}
      </div>
      <div aria-hidden="true" className="flex gap-[2px] text-[9px] text-[var(--color-text-muted)]">
        {counts.map((c) => (
          <span key={c.date} className="min-w-0 flex-1 text-center tabular-nums">
            {Number(c.date.slice(8)) % 5 === 0 || c.date.endsWith('-01') ? Number(c.date.slice(8)) : ''}
          </span>
        ))}
      </div>
      <p className="flex gap-4 text-[12px] text-[var(--color-text-muted)]">
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-[var(--color-leave-valid)]" /> {t('validation.legend.validated')}
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-[var(--color-leave-pending)] opacity-60" /> {t('validation.legend.pending')}
        </span>
      </p>
    </figure>
  )
}

function PendingRequest({
  leave,
  name,
  metrics,
  lweHint,
  wait,
  busy,
  onDecide,
}: {
  leave: LeaveRequestDetail
  name: string
  metrics: LeaveMetrics | undefined
  /** Long week-end touché par la demande : libres déjà eus sur 12 mois et moyenne du staff. */
  lweHint: { free: number; mean: number } | null
  /** Pas de décision avant la fin de la campagne : la raison ; `null` : décision possible. */
  wait: string | null
  busy: boolean
  onDecide(status: 'valide' | 'refuse', comment: string): void
}) {
  const { lang } = useLang()
  const t = useT()
  const [comment, setComment] = useState('')
  const days = countDays(leave.startDate, leave.endDate)
  const range = rangeLabel(leave.startDate, leave.endDate, lang)
  return (
    <li aria-label={`${name}, ${range}`} className={cardItem}>
      <div className="flex flex-col">
        <p className="text-[15px]">
          <span className="font-semibold">{name}</span> · {range}{' '}
          <span className="text-[var(--color-text-muted)]">{t('validation.days', { n: days })}</span>
          {leave.lastMinute && (
            <LateBadge className="ml-2">{t('leave.lastMinute')}</LateBadge>
          )}
        </p>
        <p className="text-[13px] text-[var(--color-text-muted)]">{metricsText(metrics, t)}</p>
        {lweHint && (
          <p className="text-[13px]">
            <span aria-hidden="true">🏖</span>{' '}
            {t(isSingular(lweHint.free, lang) ? 'validation.lwe.hint.one' : 'validation.lwe.hint.other', {
              name, n: lweHint.free, mean: fmtShare(lweHint.mean),
            })}
          </p>
        )}
      </div>
      {wait ? (
        <p className="text-[13px] text-[var(--color-text-muted)]">
          <span aria-hidden="true">⏳</span> {wait}
        </p>
      ) : (
      <>
      <input
        aria-label={t('validation.comment')}
        placeholder={t('validation.commentPlaceholder')}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        className={`${inputClass} py-2 text-[15px]`}
      />
      <div className="flex gap-2">
        <button type="button" disabled={busy} className={primaryPill} onClick={() => onDecide('valide', comment)}>
          {t('validation.validate')}
        </button>
        <button type="button" disabled={busy} className={secondaryPill} onClick={() => onDecide('refuse', comment)}>
          {t('validation.refuse')}
        </button>
      </div>
      </>
      )}
    </li>
  )
}

/** Validation des congés (admins) : absents par jour, demandes à décider, encodage direct. */
export default function LeaveValidationPage({ campaignsVersion = 0 }: { /** Change quand une campagne est créée, verrouillée ou rouverte. */ campaignsVersion?: number } = {}) {
  const { lang } = useLang()
  const t = useT()
  const [ym, setYm] = useState<YearMonth>(currentMonth)
  const [doctors, setDoctors] = useState<Doctor[]>([])
  const [schoolHolidays, setSchoolHolidays] = useState<SchoolHoliday[]>([])
  const [yearLeaves, setYearLeaves] = useState<{ year: number; list: LeaveRequestDetail[] } | null>(null)
  const [confirmCancel, setConfirmCancel] = useState<string | null>(null)
  const [newDoctor, setNewDoctor] = useState('')
  const [newStart, setNewStart] = useState('')
  const [newEnd, setNewEnd] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<MessageKey | null>(null)
  /** Réglages et planning des 12 derniers mois (jusqu'à la fin du mois courant) : repère « long week-end » ; facultatif. */
  const [lweData, setLweData] = useState<{ settings: Settings; assignments: Assignment[] } | null>(null)

  /** Campagnes : elles disent si une demande peut déjà être décidée (la base le garantit aussi). */
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null)

  useEffect(() => {
    let active = true
    listCampaigns()
      .then((list) => active && setCampaigns(list))
      .catch(() => active && setError('leave.campaignsLoadError'))
    return () => {
      active = false
    }
  }, [campaignsVersion])

  function waitText(l: LeaveRequestDetail): string | null {
    const wait = campaigns && decisionWait(campaigns, l.startDate, l.endDate, todayIso())
    if (!wait) return null
    if (wait.until === 'campaign') return t('validation.wait.campaign')
    return wait.deadline ? t('validation.wait.deadline', { date: numericDate(wait.deadline) }) : t('validation.wait.lock')
  }

  const year = ym.year

  useEffect(() => {
    listDoctors()
      .then(setDoctors)
      .catch(() => setError('validation.doctorsError'))
    // Sans vacances scolaires, les jours en vacances affichent 0 : la page reste utilisable.
    getSchoolHolidays()
      .then(setSchoolHolidays)
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    let active = true
    const today = todayIso()
    const y = Number(today.slice(0, 4))
    const m = Number(today.slice(5, 7))
    const last = datesOfMonth(y, m).at(-1)!
    Promise.all([getSettings(), getAssignments(windowStart(y, m), last)])
      .then(([settings, assignments]) => active && setLweData({ settings, assignments }))
      // Sans ces données, la demande s'affiche sans le repère.
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  const reload = useCallback(() => {
    let active = true
    getAllLeaves(`${year}-01-01`, `${year}-12-31`)
      .then((list) => active && setYearLeaves({ year, list }))
      .catch(() => active && setError('validation.loadError'))
    return () => {
      active = false
    }
  }, [year])

  useEffect(() => reload(), [reload])

  const leaves = useMemo(() => (yearLeaves?.year === year ? yearLeaves.list : null), [yearLeaves, year])
  const dates = useMemo(() => datesOfMonth(ym.year, ym.month), [ym])
  const monthFrom = dates[0]
  const monthTo = dates[dates.length - 1]

  const metricsById = useMemo(() => {
    if (!leaves) return new Map<string, LeaveMetrics>()
    const { rows } = computeLeaveStats({ year, leaves, doctors, schoolHolidays })
    return new Map(rows.map((r) => [r.doctorId, r]))
  }, [leaves, year, doctors, schoolHolidays])

  const monthLeaves = useMemo(() => (leaves ?? []).filter((l) => overlaps(l, monthFrom, monthTo)), [leaves, monthFrom, monthTo])
  const pending = monthLeaves.filter((l) => l.status === 'en_attente')
  const validated = monthLeaves.filter((l) => l.status === 'valide')

  const name = (id: string) => doctors.find((d) => d.id === id)?.shortName ?? '?'
  const selectableDoctors = doctors.filter((d) => d.endDate === null || d.endDate >= monthFrom)

  async function run(action: () => Promise<void>, failure: MessageKey) {
    setBusy(true)
    setError(null)
    try {
      await action()
      reload()
    } catch {
      setError(failure)
    } finally {
      setBusy(false)
    }
  }

  function addLeave(e: FormEvent) {
    e.preventDefault()
    if (!newDoctor || !newStart) return
    const end = newEnd || newStart
    if (end < newStart) {
      setError('validation.dateOrder')
      return
    }
    void run(async () => {
      await adminSetLeave(newDoctor, newStart, end)
      setNewStart('')
      setNewEnd('')
    }, 'validation.encodeError')
  }

  return (
    <section aria-labelledby="validation" className="flex flex-col gap-3">
      <h2 id="validation" className="sr-only">
        {t('validation.title')}
      </h2>
      <MonthSwitcher
        ym={ym}
        onChange={(next) => {
          setConfirmCancel(null)
          setYm(next)
        }}
      />

      {error && (
        <p
          role="alert"
          className="rounded-[var(--radius-md)] bg-[var(--color-danger)]/10 px-4 py-2.5 text-[13px] text-[var(--color-danger)]"
        >
          {t(error)}
        </p>
      )}

      {leaves === null ? (
        <p className="px-1 text-[15px] text-[var(--color-text-muted)]">{t('common.loading')}</p>
      ) : (
        <>
          <AbsenceHistogram dates={dates} leaves={monthLeaves} />

          <h3 className="px-1 pt-2 text-[13px] text-[var(--color-text-muted)]">{t('validation.pendingTitle')}</h3>
          {pending.length === 0 ? (
            <p className="rounded-[var(--radius-lg)] bg-[var(--color-surface)] px-4 py-3 text-[15px] text-[var(--color-text-muted)]">
              {t('validation.noPending')}
            </p>
          ) : (
            <ul className={cardList}>
              {pending.map((l) => (
                <PendingRequest
                  key={l.id}
                  leave={l}
                  name={name(l.doctorId)}
                  metrics={metricsById.get(l.doctorId)}
                  lweHint={
                    lweData
                      ? longWeekendHint({
                          start: l.startDate, end: l.endDate, doctorId: l.doctorId, assignments: lweData.assignments,
                          doctors, settings: lweData.settings, today: todayIso(),
                        })
                      : null
                  }
                  wait={waitText(l)}
                  busy={busy || campaigns === null}
                  onDecide={(status, comment) =>
                    void run(
                      () => decideLeave(l.id, status, comment),
                      'validation.decideError',
                    )
                  }
                />
              ))}
            </ul>
          )}

          <h3 className="px-1 pt-2 text-[13px] text-[var(--color-text-muted)]">{t('validation.validatedTitle')}</h3>
          {validated.length === 0 ? (
            <p className="rounded-[var(--radius-lg)] bg-[var(--color-surface)] px-4 py-3 text-[15px] text-[var(--color-text-muted)]">
              {t('validation.noValidated')}
            </p>
          ) : (
            <ul className={cardList}>
              {validated.map((l) => (
                <li key={l.id} aria-label={`${name(l.doctorId)}, ${rangeLabel(l.startDate, l.endDate, lang)}`} className={cardItem}>
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-[15px]">
                      <span className="font-semibold">{name(l.doctorId)}</span> · {rangeLabel(l.startDate, l.endDate, lang)}
                    </p>
                    {confirmCancel !== l.id && (
                      <button type="button" disabled={busy} className={secondaryPill} onClick={() => setConfirmCancel(l.id)}>
                        {t('common.cancel')}
                      </button>
                    )}
                  </div>
                  {confirmCancel === l.id && (
                    <div role="alertdialog" aria-label={t('validation.cancelDialog')} className="flex flex-wrap items-center gap-2">
                      <p className="text-[13px]">{t('validation.cancelExplain')}</p>
                      <button
                        type="button"
                        disabled={busy}
                        className={dangerPill}
                        onClick={() =>
                          void run(async () => {
                            await adminCancelLeave(l.id)
                            setConfirmCancel(null)
                          }, 'validation.cancelError')
                        }
                      >
                        {t('validation.cancelConfirm')}
                      </button>
                      <button type="button" className={secondaryPill} onClick={() => setConfirmCancel(null)}>
                        {t('common.keep')}
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <form
        onSubmit={addLeave}
        aria-label={t('validation.encodeForm')}
        className="mt-2 flex flex-col gap-3 rounded-[var(--radius-lg)] bg-[var(--color-surface)] p-4"
      >
        <h3 className="text-[15px] font-semibold">{t('validation.encodeTitle')}</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className={labelClass}>
            {t('validation.doctor')}
            <select required value={newDoctor} onChange={(e) => setNewDoctor(e.target.value)} className={inputClass}>
              <option value="">{t('common.choose')}</option>
              {selectableDoctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.shortName}
                </option>
              ))}
            </select>
          </label>
          <label className={labelClass}>
            {t('validation.from')}
            <input type="date" required value={newStart} onChange={(e) => setNewStart(e.target.value)} className={inputClass} />
          </label>
          <label className={labelClass}>
            {t('validation.to')}
            <input
              type="date"
              value={newEnd}
              min={newStart || undefined}
              onChange={(e) => setNewEnd(e.target.value)}
              className={inputClass}
            />
          </label>
        </div>
        <div>
          <button type="submit" disabled={busy || !newDoctor || !newStart} className={primaryPill}>
            {t('validation.submit')}
          </button>
        </div>
      </form>
    </section>
  )
}
