import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import LateBadge from '../../components/LateBadge'
import MyHolidaysCard, { RangeAdvice, useMyHolidays } from './MyHolidaysCard'
import { datesOfMonth, weekday } from '../../domain/calendar'
import { isDesideratumRespected } from '../../domain/desiderata'
import { todayIso } from '../../domain/doctors'
import type { Assignment, Desideratum, IsoDate, LeaveRequest, Part } from '../../domain/types'
import {
  campaignCovers,
  campaignsCoverRange,
  cancelLeaveRequest,
  getMyDesiderata,
  getMyLeaves,
  listCampaigns,
  requestLeave,
  toggleDesideratum,
} from '../../lib/api/leave'
import type { Campaign, CampaignKind, LeaveRequestDetail } from '../../lib/api/leave'
import { getMonth } from '../../lib/api/months'
import { getAssignments } from '../../lib/api/planning'
import { errorKey, useLang, useT, weekdayShortNames } from '../../i18n'
import type { MessageKey, TFunction } from '../../i18n'
import {
  campaignLabel,
  currentMonth,
  keyOf,
  longDate,
  MonthSwitcher,
  numericDate,
  primaryPill,
  rangeLabel,
  secondaryPill,
} from './shared'
import type { YearMonth } from './shared'

type ShownStatus = Exclude<LeaveRequest['status'], 'annule'>

const STATUS_COLOR: Record<ShownStatus, string> = {
  en_attente: 'var(--color-leave-pending)',
  valide: 'var(--color-leave-valid)',
  refuse: 'var(--color-leave-refused)',
}

/** Un congé validé l'emporte sur une demande, une demande sur un refus. */
const STATUS_PRIORITY: ShownStatus[] = ['valide', 'en_attente', 'refuse']

const PART_CHOICES: [MessageKey, Part[]][] = [
  ['leave.part.day', ['jour']],
  ['leave.part.night', ['nuit']],
  ['leave.part.both', ['jour', 'nuit']],
]

const floatingClass =
  'fixed inset-x-3 bottom-[calc(var(--nav-offset)+var(--space-2))] z-20 mx-auto flex max-w-xl flex-col gap-3 rounded-[var(--radius-lg)] bg-[var(--color-bar)] p-4 shadow-[var(--shadow-soft)] [backdrop-filter:var(--blur-bar)] lg:bottom-[var(--space-4)] lg:left-[calc(var(--sidebar-width)+var(--space-4))] lg:right-[var(--space-4)]'

const statusStyle = (status: ShownStatus) => ({ '--status-color': STATUS_COLOR[status] }) as CSSProperties
const tinted = 'bg-[color-mix(in_srgb,var(--status-color)_var(--leave-tint),transparent)]'

function desiderataText(parts: Set<Part>, t: TFunction): string | null {
  if (parts.has('jour') && parts.has('nuit')) return t('leave.desiderata.both')
  if (parts.has('jour')) return t('leave.desiderata.day')
  if (parts.has('nuit')) return t('leave.desiderata.night')
  return null
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Barre d'action en bas d'écran (au-dessus des onglets). */
function FloatingPanel({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <div role={label ? 'dialog' : undefined} aria-label={label} className={floatingClass}>
      {children}
    </div>
  )
}

interface DayCellProps {
  date: IsoDate
  status: ShownStatus | null
  parts: Set<Part>
  selected: boolean
  onTap(date: IsoDate): void
}

function DayCell({ date, status, parts, selected, onTap }: DayCellProps) {
  const { lang } = useLang()
  const t = useT()
  const label = [longDate(date, lang), status ? t(`leave.day.${status}`) : null, desiderataText(parts, t)]
    .filter(Boolean)
    .join(', ')
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={selected}
      data-leave={status ?? undefined}
      style={status ? statusStyle(status) : undefined}
      onClick={() => onTap(date)}
      className={`relative flex h-[var(--calendar-cell-height)] items-center justify-center overflow-hidden rounded-[var(--radius-sm)] text-[15px] tabular-nums transition-colors active:opacity-60 ${
        status ? tinted : 'bg-[var(--color-cell)]'
      } ${selected ? 'ring-2 ring-inset ring-[var(--color-accent)]' : ''}`}
    >
      {parts.has('jour') && (
        <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1/2 bg-[var(--color-desideratum)] opacity-40" />
      )}
      {parts.has('nuit') && (
        <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1/2 bg-[var(--color-desideratum)] opacity-40" />
      )}
      <span
        className={`relative ${status === 'refuse' ? 'text-[var(--color-leave-refused)] line-through' : ''} ${
          status === 'valide' || status === 'en_attente' ? 'font-semibold' : ''
        }`}
      >
        {Number(date.slice(8))}
      </span>
    </button>
  )
}

function Legend() {
  const t = useT()
  const items: [string, string][] = [
    ['var(--color-leave-pending)', t('leave.status.en_attente')],
    ['var(--color-leave-valid)', t('leave.status.valide')],
    ['var(--color-leave-refused)', t('leave.status.refuse')],
    ['var(--color-desideratum)', t('leave.legend.desiderata')],
  ]
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[var(--color-text-muted)]">
      {items.map(([color, text]) => (
        <li key={text} className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 rounded-full bg-[var(--dot-color)]"
            style={{ '--dot-color': color } as CSSProperties}
          />
          {text}
        </li>
      ))}
    </ul>
  )
}

/** Calendrier personnel : congés et desiderata, demandes pendant les campagnes ouvertes. */
export default function MyCalendarPage() {
  const { lang } = useLang()
  const t = useT()
  const holidays = useMyHolidays()
  const [ym, setYm] = useState<YearMonth>(currentMonth)
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null)
  const [leaves, setLeaves] = useState<LeaveRequestDetail[]>([])
  const [desiderata, setDesiderata] = useState<{ key: string; list: Desideratum[] } | null>(null)
  const [mode, setMode] = useState<CampaignKind | null>(null)
  /** Première date touchée d'une plage de congé. */
  const [rangeStart, setRangeStart] = useState<IsoDate | null>(null)
  const [range, setRange] = useState<{ start: IsoDate; end: IsoDate } | null>(null)
  const [withdrawing, setWithdrawing] = useState<LeaveRequestDetail | null>(null)
  const [desideratumDate, setDesideratumDate] = useState<IsoDate | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<MessageKey | null>(null)

  const dates = useMemo(() => datesOfMonth(ym.year, ym.month), [ym])
  const monthFrom = dates[0]
  const monthTo = dates[dates.length - 1]
  const key = keyOf(ym)

  const reloadLeaves = useCallback(
    () =>
      getMyLeaves()
        .then(setLeaves)
        .catch(() => setError('leave.loadError')),
    [],
  )

  useEffect(() => {
    listCampaigns()
      .then(setCampaigns)
      .catch(() => {
        setCampaigns([])
        setError('leave.campaignsLoadError')
      })
    void reloadLeaves()
  }, [reloadLeaves])

  const loadDesiderata = useCallback(() => {
    let active = true
    getMyDesiderata(monthFrom, monthTo)
      .then((list) => active && setDesiderata({ key, list }))
      .catch(() => active && setError('leave.desiderataLoadError'))
    return () => {
      active = false
    }
  }, [monthFrom, monthTo, key])

  useEffect(() => loadDesiderata(), [loadDesiderata])

  // Planning du mois, seulement s'il est publié ou clôturé : de quoi dire si chaque desiderata est respecté.
  const [planning, setPlanning] = useState<{ key: string; assignments: Assignment[] } | null>(null)
  useEffect(() => {
    let active = true
    Promise.resolve()
      .then(() => getMonth(ym.year, ym.month))
      .then((info) => (info && info.status !== 'preparation' ? getAssignments(monthFrom, monthTo) : null))
      .then((assignments) => active && setPlanning(assignments ? { key, assignments } : null))
      // Information en plus : sans le planning, on n'affiche simplement rien.
      .catch(() => active && setPlanning(null))
    return () => {
      active = false
    }
  }, [ym, monthFrom, monthTo, key])

  const outcomes = useMemo(() => {
    if (planning?.key !== key || desiderata?.key !== key) return []
    return [...desiderata.list]
      .sort((x, y) => x.date.localeCompare(y.date) || x.part.localeCompare(y.part))
      .map((d) => ({ ...d, respected: isDesideratumRespected(d, planning.assignments) }))
  }, [planning, desiderata, key])

  const openCampaigns = useMemo(() => (campaigns ?? []).filter((c) => c.status === 'ouverte'), [campaigns])
  const today = todayIso()
  const covered = useCallback(
    (kind: CampaignKind, date: IsoDate) => openCampaigns.some((c) => c.kind === kind && campaignCovers(c, date)),
    [openCampaigns],
  )
  // Hors campagne, on peut encore demander pour une date à venir (« dernière minute »).
  const modes = useMemo(
    () =>
      (['conges', 'desiderata'] as CampaignKind[])
        .filter((k) => monthTo >= today || covered(k, monthFrom))
        // Les types de campagne ouverte d'abord : c'est le mode proposé par défaut.
        .sort((a, b) => Number(covered(b, monthFrom)) - Number(covered(a, monthFrom))),
    [covered, monthFrom, monthTo, today],
  )
  const activeMode: CampaignKind | null = mode && modes.includes(mode) ? mode : (modes[0] ?? null)

  const statusOf = (date: IsoDate): ShownStatus | null => {
    const here = leaves.filter((l) => l.startDate <= date && date <= l.endDate).map((l) => l.status)
    return STATUS_PRIORITY.find((s) => here.includes(s)) ?? null
  }

  const partsByDate = useMemo(() => {
    const map = new Map<IsoDate, Set<Part>>()
    if (desiderata?.key !== key) return map
    for (const d of desiderata.list) {
      const parts = map.get(d.date) ?? new Set<Part>()
      parts.add(d.part)
      map.set(d.date, parts)
    }
    return map
  }, [desiderata, key])

  function resetSelection() {
    setRangeStart(null)
    setRange(null)
    setWithdrawing(null)
    setDesideratumDate(null)
  }

  /** Retrait permis : campagne ouverte qui couvre la demande, ou dernière minute pas encore commencée. */
  const canWithdraw = (l: LeaveRequestDetail) =>
    campaignsCoverRange(openCampaigns, 'conges', l.startDate, l.endDate) || (l.lastMinute && l.startDate >= today)

  function tap(date: IsoDate) {
    setError(null)
    // Mois passé sans campagne : lecture seule (le message est affiché au-dessus du calendrier).
    if (!activeMode) return
    // Hors campagne, seule une date à venir peut être demandée.
    if (date < today && !covered(activeMode, date)) {
      setError('leave.pastDate')
      return
    }
    if (activeMode === 'desiderata') {
      // Desiderata d'une campagne clôturée : seul un admin peut le retirer.
      const closed = desiderata?.list.some(
        (d) => d.date === date && d.campaignId && !openCampaigns.some((c) => c.id === d.campaignId),
      )
      if (closed) {
        setError('leave.desiderataClosed')
        return
      }
      setDesideratumDate(date)
      return
    }
    if (rangeStart === null) {
      setRange(null)
      const pending = leaves.find(
        (l) =>
          l.status === 'en_attente' && l.startDate <= date && date <= l.endDate && canWithdraw(l),
      )
      if (pending) {
        setWithdrawing(pending)
        return
      }
      setWithdrawing(null)
      setRangeStart(date)
      return
    }
    const [start, end] = rangeStart <= date ? [rangeStart, date] : [date, rangeStart]
    setRangeStart(null)
    if (start < today && !covered('conges', start)) {
      setError('leave.pastDate')
      return
    }
    setRange({ start, end })
  }

  async function run(action: () => Promise<unknown>, failure: MessageKey) {
    setBusy(true)
    setError(null)
    try {
      await action()
      resetSelection()
    } catch (e) {
      setError(errorKey(e, failure))
    } finally {
      setBusy(false)
    }
  }

  function submitRange() {
    if (!range) return
    void run(async () => {
      await requestLeave(range.start, range.end)
      await reloadLeaves()
    }, 'leave.requestError')
  }

  function withdraw() {
    if (!withdrawing) return
    const id = withdrawing.id
    void run(async () => {
      await cancelLeaveRequest(id)
      await reloadLeaves()
    }, 'leave.withdrawError')
  }

  /** Amène les desiderata de la date à `wanted` en basculant les parties qui diffèrent. */
  function setParts(date: IsoDate, wanted: Part[]) {
    const current = partsByDate.get(date) ?? new Set<Part>()
    const toggles = (['jour', 'nuit'] as Part[]).filter((p) => current.has(p) !== wanted.includes(p))
    void run(async () => {
      try {
        for (const part of toggles) await toggleDesideratum(date, part)
      } finally {
        loadDesiderata()
      }
    }, 'leave.desiderataError')
  }

  function changeMonth(next: YearMonth) {
    // Une plage commencée reste ouverte d'un mois à l'autre ; le reste est propre au mois.
    setWithdrawing(null)
    setDesideratumDate(null)
    setRange(null)
    setYm(next)
  }

  const offset = weekday(monthFrom) - 1
  const shownYear = String(ym.year)
  const myYearLeaves = leaves.filter(
    (l): l is LeaveRequestDetail & { status: ShownStatus } =>
      l.status !== 'annule' && (l.startDate.startsWith(shownYear) || l.endDate.startsWith(shownYear)),
  )
  const desideratumParts = desideratumDate ? (partsByDate.get(desideratumDate) ?? new Set<Part>()) : null

  return (
    <div className="mx-auto max-w-3xl px-4 pb-40">
      <header className="pb-3 pt-11">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">{t('leave.title')}</h1>
      </header>

      <MyHolidaysCard state={holidays} />

      {openCampaigns.length > 0 && (
        <section aria-label={t('leave.openCampaigns')} className="mb-4 flex flex-col gap-2">
          {openCampaigns.map((c) => (
            <p
              key={c.id}
              className="rounded-[var(--radius-md)] bg-[var(--color-accent)]/10 px-4 py-2.5 text-[13px] text-[var(--color-accent)]"
            >
              <span className="font-semibold">{campaignLabel(c, lang)}</span>
              {c.deadline && <span> · {t('leave.deadline', { date: numericDate(c.deadline) })}</span>}
            </p>
          ))}
        </section>
      )}

      <MonthSwitcher ym={ym} onChange={changeMonth} />

      {modes.length > 1 && (
        <div
          role="radiogroup"
          aria-label={t('leave.encode')}
          className="mt-3 flex gap-0.5 rounded-[var(--radius-md)] bg-[var(--color-surface)] p-[3px]"
        >
          {modes.map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={activeMode === m}
              onClick={() => {
                resetSelection()
                setMode(m)
              }}
              className="flex-1 rounded-[calc(var(--radius-md)-3px)] px-3 py-1.5 text-[13px] font-medium text-[var(--color-text-muted)] aria-checked:bg-[var(--color-bg)] aria-checked:text-[var(--color-text)] aria-checked:shadow-[var(--shadow-soft)]"
            >
              {t(`leave.kind.${m}`)}
            </button>
          ))}
        </div>
      )}

      <p className="mt-2 min-h-5 text-[13px] text-[var(--color-text-muted)]">
        {campaigns === null
          ? ''
          : activeMode === null
            ? t('leave.noCampaign')
            : covered(activeMode, monthFrom)
              ? t(`leave.hint.${activeMode}`)
              : t(`leave.hint.lastMinute.${activeMode}`)}
      </p>

      {error && (
        <p
          role="alert"
          className="mt-2 rounded-[var(--radius-md)] bg-[var(--color-danger)]/10 px-4 py-2.5 text-[13px] text-[var(--color-danger)]"
        >
          {t(error)}
        </p>
      )}

      <div className="mt-3 grid grid-cols-7 gap-1">
        {weekdayShortNames(lang).map((d) => (
          <span key={d} aria-hidden="true" className="pb-1 text-center text-[11px] text-[var(--color-text-muted)]">
            {d}
          </span>
        ))}
        {Array.from({ length: offset }, (_, i) => (
          <span key={`vide-${i}`} aria-hidden="true" />
        ))}
        {dates.map((date) => (
          <DayCell
            key={date}
            date={date}
            status={statusOf(date)}
            parts={partsByDate.get(date) ?? new Set()}
            selected={
              date === rangeStart ||
              date === desideratumDate ||
              (range !== null && range.start <= date && date <= range.end) ||
              (withdrawing !== null && withdrawing.startDate <= date && date <= withdrawing.endDate)
            }
            onTap={tap}
          />
        ))}
      </div>

      <div className="mt-3">
        <Legend />
      </div>

 {outcomes.length > 0 && (
        <section aria-labelledby="mes-desiderata" className="mt-6 flex flex-col gap-2">
          <h2 id="mes-desiderata" className="px-1 text-[13px] text-[var(--color-text-muted)]">
            {t('leave.desiderata.outcomes')}
          </h2>
          <ul className="overflow-hidden rounded-[var(--radius-lg)] bg-[var(--color-surface)]">
            {outcomes.map((o) => (
              <li
                key={`${o.date}-${o.part}`}
                className="flex items-baseline justify-between gap-3 border-b border-[var(--color-separator)] px-4 py-2.5 last:border-b-0"
              >
                <span className="min-w-0 text-[15px]">
                  {capitalize(longDate(o.date, lang))} · {t(o.part === 'jour' ? 'grid.avoid.day' : 'grid.avoid.night')}
                </span>
                <span
                  className={`shrink-0 text-[13px] font-medium ${o.respected ? 'text-[var(--color-success)]' : 'text-[var(--color-danger)]'}`}
                >
                  {t(o.respected ? 'leave.desiderata.respected' : 'leave.desiderata.notRespected')}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="mes-demandes" className="mt-6 flex flex-col gap-2">
        <h2 id="mes-demandes" className="px-1 text-[13px] text-[var(--color-text-muted)]">
          {t('leave.myRequests', { year: ym.year })}
        </h2>
        {myYearLeaves.length === 0 ? (
          <p className="rounded-[var(--radius-lg)] bg-[var(--color-surface)] px-4 py-3 text-[15px] text-[var(--color-text-muted)]">
            {t('leave.noRequests')}
          </p>
        ) : (
          <ul className="overflow-hidden rounded-[var(--radius-lg)] bg-[var(--color-surface)]">
            {myYearLeaves.map((l) => (
              <li
                key={l.id}
                className="flex items-start justify-between gap-3 border-b border-[var(--color-separator)] px-4 py-3 last:border-b-0"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="text-[15px]">
                    {capitalize(rangeLabel(l.startDate, l.endDate, lang))}
                    {l.lastMinute && (
                      <LateBadge className="ml-2">{t('leave.lastMinute')}</LateBadge>
                    )}
                  </span>
                  {l.adminComment && <span className="text-[13px] text-[var(--color-text-muted)]">{l.adminComment}</span>}
                </span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${tinted}`} style={statusStyle(l.status)}>
                  {t(`leave.status.${l.status}`)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {rangeStart && (
        <FloatingPanel>
          <p className="text-[15px]">{t('leave.rangeStart', { date: longDate(rangeStart, lang) })}</p>
          <div className="flex gap-2">
            <button type="button" className={secondaryPill} onClick={resetSelection}>
              {t('common.cancel')}
            </button>
          </div>
        </FloatingPanel>
      )}

      {range && (
        <FloatingPanel>
          {!campaignsCoverRange(openCampaigns, 'conges', range.start, range.end) && (
            <p className="text-[13px] font-medium text-[var(--color-late-ink)]">{t('leave.lastMinuteRequest')}</p>
          )}
          <RangeAdvice state={holidays} start={range.start} end={range.end} />
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} className={primaryPill} onClick={submitRange}>
              {t('leave.ask', { range: rangeLabel(range.start, range.end, lang) })}
            </button>
            <button type="button" className={secondaryPill} onClick={resetSelection}>
              {t('common.cancel')}
            </button>
          </div>
        </FloatingPanel>
      )}

      {withdrawing && (
        <FloatingPanel>
          <p className="text-[15px]">
            {t('leave.pending', { range: rangeLabel(withdrawing.startDate, withdrawing.endDate, lang) })}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} className={primaryPill} onClick={withdraw}>
              {t('leave.withdrawRequest')}
            </button>
            <button type="button" className={secondaryPill} onClick={resetSelection}>
              {t('common.cancel')}
            </button>
          </div>
        </FloatingPanel>
      )}

      {desideratumDate && desideratumParts && (
        <FloatingPanel label={t('leave.desiderataOf', { date: longDate(desideratumDate, lang) })}>
          <p className="text-[15px] font-medium">{t('leave.desiderataOf', { date: longDate(desideratumDate, lang) })}</p>
          {!covered('desiderata', desideratumDate) && (
            <p className="text-[13px] font-medium text-[var(--color-late-ink)]">{t('leave.lastMinuteDesiderata')}</p>
          )}
          <div className="flex flex-wrap gap-2">
            {PART_CHOICES.map(([label, parts]) => (
              <button
                key={label}
                type="button"
                disabled={busy}
                className={primaryPill}
                onClick={() => setParts(desideratumDate, parts)}
              >
                {t(label)}
              </button>
            ))}
            {desideratumParts.size > 0 && (
              <button type="button" disabled={busy} className={secondaryPill} onClick={() => setParts(desideratumDate, [])}>
                {t('leave.removeDesiderata')}
              </button>
            )}
            <button type="button" className={secondaryPill} onClick={resetSelection}>
              {t('common.cancel')}
            </button>
          </div>
        </FloatingPanel>
      )}
    </div>
  )
}
