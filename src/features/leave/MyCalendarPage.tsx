import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import AnchoredPopover from '../../components/AnchoredPopover'
import LateBadge from '../../components/LateBadge'
import LeaveYearTotal from './LeaveYearTotal'
import MonthMarks from './MonthMarks'
import MyHolidaysCard, { RangeAdvice, useMyHolidays } from './MyHolidaysCard'
import { datesOfMonth, weekday } from '../../domain/calendar'
import { firstCampaignMonth, isActiveCampaign, isLastMinute, monthState, touchesEndedCampaign } from '../../domain/campaigns'
import { monthMarks } from '../../domain/monthMarks'
import { isDesideratumRespected } from '../../domain/desiderata'
import { countsInStats, todayIso } from '../../domain/doctors'
import { MAX_DESIDERATA, validatedLeaveDays, yearlyLeaveDays } from '../../domain/leaveAllowance'
import { useAuth } from '../../auth/AuthProvider'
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
import { errorKey, holidayName, useLang, useT, weekdayShortNames } from '../../i18n'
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

const statusStyle = (status: ShownStatus) => ({ '--status-color': STATUS_COLOR[status] }) as CSSProperties
const tinted = 'bg-[color-mix(in_srgb,var(--status-color)_var(--leave-tint),transparent)]'

function desiderataText(parts: Set<Part>, t: TFunction): string | null {
  if (parts.has('jour') && parts.has('nuit')) return t('leave.desiderata.both')
  if (parts.has('jour')) return t('leave.desiderata.day')
  if (parts.has('nuit')) return t('leave.desiderata.night')
  return null
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Zone hachurée, comme une plage bloquée : « je ne veux pas travailler ». */
const blockedStyle: CSSProperties = {
  background:
    'repeating-linear-gradient(135deg, color-mix(in srgb, var(--color-desideratum) 60%, transparent) 0 2px, color-mix(in srgb, var(--color-desideratum) 18%, transparent) 2px 6px)',
}

/** Soleil ou lune sur la zone hachurée : la partie du jour à éviter. */
function PartIcon({ part, className = '' }: { part: Part; className?: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className={`h-3.5 w-3.5 ${className}`} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round">
      {part === 'jour' ? (
        <>
          <circle cx="8" cy="8" r="2.6" fill="currentColor" stroke="none" />
          <path d="M8 1.8v1.4M8 12.8v1.4M1.8 8h1.4M12.8 8h1.4M3.6 3.6l1 1M11.4 11.4l1 1M3.6 12.4l1-1" />
        </>
      ) : (
        <path d="M12.6 9.8A5.2 5.2 0 0 1 6.2 3.4a5.2 5.2 0 1 0 6.4 6.4z" fill="currentColor" stroke="none" />
      )}
    </svg>
  )
}

interface DayCellProps {
  date: IsoDate
  status: ShownStatus | null
  parts: Set<Part>
  selected: boolean
  /** Nom du férié, et appartenance à un long week-end (jamais pour un médecin hors statistiques). */
  holiday: string | null
  longWeekend: boolean
  onTap(date: IsoDate, cell: HTMLElement): void
}

function DayCell({ date, status, parts, selected, holiday, longWeekend, onTap }: DayCellProps) {
  const { lang } = useLang()
  const t = useT()
  const label = [
    longDate(date, lang), status ? t(`leave.day.${status}`) : null, desiderataText(parts, t),
    holiday, longWeekend ? t('leave.marks.longWeekend') : null,
  ]
    .filter(Boolean)
    .join(', ')
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={selected}
      data-leave={status ?? undefined}
      style={status ? statusStyle(status) : undefined}
      onClick={(e) => onTap(date, e.currentTarget)}
      className={`relative flex h-[var(--calendar-cell-height)] items-center justify-center overflow-hidden rounded-[var(--radius-sm)] text-[15px] tabular-nums transition-colors active:opacity-60 ${
        status ? tinted : 'bg-[var(--color-cell)]'
      } ${longWeekend ? 'border-[1.5px] border-dashed border-[var(--color-holiday-text)]' : ''} ${selected ? 'ring-2 ring-inset ring-[var(--color-accent)]' : ''}`}
    >
      {parts.has('jour') && (
        <span aria-hidden="true" style={blockedStyle} className="absolute inset-x-0 top-0 h-1/2">
          <PartIcon part="jour" className="absolute right-0.5 top-0.5 text-[var(--color-holiday-text)]" />
        </span>
      )}
      {parts.has('nuit') && (
        <span aria-hidden="true" style={blockedStyle} className="absolute inset-x-0 bottom-0 h-1/2">
          <PartIcon part="nuit" className="absolute bottom-0.5 right-0.5 text-[var(--color-holiday-text)]" />
        </span>
      )}
      <span
        className={`relative ${status === 'refuse' ? 'text-[var(--color-leave-refused)] line-through' : ''} ${
          status === 'valide' || status === 'en_attente' ? 'font-semibold' : ''
        } ${holiday && !status ? 'font-semibold text-[var(--color-holiday-text)]' : ''}`}
      >
        {Number(date.slice(8))}
      </span>
      {holiday && (
        <span
          aria-hidden="true"
          className="absolute bottom-1 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-[var(--color-holiday-text)]"
        />
      )}
    </button>
  )
}

function Legend() {
  const t = useT()
  const items: [string, string][] = [
    ['var(--color-leave-pending)', t('leave.status.en_attente')],
    ['var(--color-leave-valid)', t('leave.status.valide')],
    ['var(--color-leave-refused)', t('leave.status.refuse')],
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
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" style={blockedStyle} className="h-3.5 w-3.5 rounded-[4px]" />
        {t('leave.legend.desiderata')}
      </li>
    </ul>
  )
}

/** Calendrier personnel : congés et desiderata, demandes pendant les campagnes ouvertes. */
export default function MyCalendarPage() {
  const { lang } = useLang()
  const t = useT()
  const holidays = useMyHolidays()
  const { doctor } = useAuth()
  const [ym, setYm] = useState<YearMonth>(currentMonth)
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null)
  const [leaves, setLeaves] = useState<LeaveRequestDetail[]>([])
  const [leavesLoaded, setLeavesLoaded] = useState(false)
  const [desiderata, setDesiderata] = useState<{ key: string; list: Desideratum[] } | null>(null)
  const [mode, setMode] = useState<CampaignKind | null>(null)
  /** Première date touchée d'une plage de congé. */
  const [rangeStart, setRangeStart] = useState<IsoDate | null>(null)
  const [range, setRange] = useState<{ start: IsoDate; end: IsoDate } | null>(null)
  const [withdrawing, setWithdrawing] = useState<LeaveRequestDetail | null>(null)
  const [desideratumDate, setDesideratumDate] = useState<IsoDate | null>(null)
  /** Case à laquelle la bulle est collée ; `null` : pas de bulle (un début de congé peut rester en attente de sa fin). */
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const bubbleTitleId = useId()
  /** Le médecin a déjà choisi un mois ou touché une date : on ne change plus de mois à sa place. */
  const moved = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<MessageKey | null>(null)

  const dates = useMemo(() => datesOfMonth(ym.year, ym.month), [ym])
  const monthFrom = dates[0]
  const monthTo = dates[dates.length - 1]
  const key = keyOf(ym)

  const reloadLeaves = useCallback(
    () =>
      getMyLeaves()
        .then((list) => {
          setLeaves(list)
          setLeavesLoaded(true)
        })
        .catch(() => setError('leave.loadError')),
    [],
  )

  useEffect(() => {
    listCampaigns()
      .then((list) => {
        setCampaigns(list)
        const first = firstCampaignMonth(list, todayIso())
        if (first && !moved.current) {
          const next = { year: Number(first.slice(0, 4)), month: Number(first.slice(5, 7)) }
          setYm((prev) => (keyOf(prev) === keyOf(next) ? prev : next))
        }
      })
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
  const inCampaign = useCallback(
    (kind: CampaignKind) => monthState(openCampaigns, kind, monthFrom, today) === 'active',
    [openCampaigns, monthFrom, today],
  )
  // Hors campagne, on peut toujours demander pour une date à venir.
  const modes = useMemo(
    () =>
      (['conges', 'desiderata'] as CampaignKind[])
        .filter((k) => monthTo >= today || covered(k, monthFrom))
        // Les types de campagne ouverte d'abord : c'est le mode proposé par défaut.
        .sort((a, b) => Number(inCampaign(b)) - Number(inCampaign(a))),
    [covered, inCampaign, monthFrom, monthTo, today],
  )
  const activeMode: CampaignKind | null = mode && modes.includes(mode) ? mode : (modes[0] ?? null)

  /** Campagne en cours pour ce mois et ce mode : son intervalle est mis en évidence, avec sa date limite. */
  const shownCampaign =
    activeMode === null
      ? null
      : (openCampaigns.find((c) => c.kind === activeMode && isActiveCampaign(c, today) && campaignCovers(c, monthFrom)) ?? null)
  const hintKey: MessageKey =
    activeMode === null
      ? 'leave.noCampaign'
      : shownCampaign
        ? `leave.hint.${activeMode}`
        : monthState(campaigns ?? [], activeMode, monthFrom, today) === 'ahead'
          ? `leave.hint.ahead.${activeMode}`
          : `leave.hint.lastMinute.${activeMode}`

  // Fériés et longs week-ends : seulement pour un médecin compté (jamais pour un médecin occasionnel).
  const settings = holidays.staff ? holidays.settings : null
  const marks = useMemo(() => (settings ? monthMarks(monthFrom, monthTo, settings) : []), [settings, monthFrom, monthTo])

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

  /** Desiderata du mois affiché, sur le maximum ; `null` : pas de limite, ou pas encore chargés. */
  const limited = doctor !== null && doctor.role === 'utilisateur' && countsInStats(doctor)
  const monthCount = limited && desiderata?.key === key ? desiderata.list.length : null
  const exceeds = (wanted: Part[], current: Set<Part>) =>
    monthCount !== null && wanted.length > current.size && monthCount - current.size + wanted.length > MAX_DESIDERATA

  function resetSelection() {
    setRangeStart(null)
    setRange(null)
    setWithdrawing(null)
    setDesideratumDate(null)
    setAnchor(null)
  }

  /** Retrait permis : campagne ouverte qui couvre la demande, ou pas encore commencée et pas figée par une campagne finie. */
  const canWithdraw = (l: LeaveRequestDetail) =>
    campaignsCoverRange(openCampaigns, 'conges', l.startDate, l.endDate) || 
    (l.startDate >= today && (l.lastMinute || !touchesEndedCampaign(campaigns ?? [], 'conges', l.startDate, l.endDate, today)))

  function tap(date: IsoDate, cell: HTMLElement) {
    setError(null)
    moved.current = true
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
      setAnchor(cell)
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
        setAnchor(cell)
        return
      }
      setWithdrawing(null)
      setRangeStart(date)
      setAnchor(cell)
      return
    }
    const [start, end] = rangeStart <= date ? [rangeStart, date] : [date, rangeStart]
    setRangeStart(null)
    setAnchor(cell)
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
    // Les retraits d'abord : à la limite, passer de la nuit au jour doit rester possible.
    toggles.sort((a, b) => Number(current.has(b)) - Number(current.has(a)))
    void run(async () => {
      try {
        for (const part of toggles) await toggleDesideratum(date, part)
      } finally {
        loadDesiderata()
      }
    }, 'leave.desiderataError')
  }

  /** Toucher le bandeau d'une campagne : son premier mois (pas déjà passé), dans le bon mode. */
  function showCampaign(c: Campaign) {
    const now = `${today.slice(0, 7)}-01`
    const month = c.firstMonth < now && now <= c.lastMonth ? now : c.firstMonth
    resetSelection()
    setMode(c.kind)
    changeMonth({ year: Number(month.slice(0, 4)), month: Number(month.slice(5, 7)) })
  }

  function changeMonth(next: YearMonth) {
    moved.current = true
    setAnchor(null)
    // Une plage commencée reste ouverte d'un mois à l'autre ; le reste est propre au mois.
    setWithdrawing(null)
    setDesideratumDate(null)
    setRange(null)
    setYm(next)
  }

  const holidayOf = (date: IsoDate) => {
    const mark = marks.find((m) => m.kind === 'holiday' && m.start === date)
    return mark ? holidayName(mark.label, lang) : null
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
            <button
              key={c.id}
              type="button"
              onClick={() => showCampaign(c)}
              className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] bg-[var(--color-accent)]/10 px-4 py-2.5 text-left text-[13px] text-[var(--color-accent)] active:opacity-60"
            >
              <span>
                <span className="font-semibold">{campaignLabel(c, lang)}</span>
                {c.deadline && <span> · {t('leave.deadline', { date: numericDate(c.deadline) })}</span>}
              </span>
              <span aria-hidden="true">›</span>
            </button>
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

      <div className="mt-2 flex items-center justify-between gap-3">
        <p className="min-h-5 text-[13px] text-[var(--color-text-muted)]">
          {campaigns === null ? '' : rangeStart ? t('leave.rangeStart', { date: longDate(rangeStart, lang) }) : t(hintKey)}
        </p>
        {activeMode === 'desiderata' && monthCount !== null && (
          <span
            role="img"
            aria-label={t('leave.desiderataCount', { n: monthCount, max: MAX_DESIDERATA })}
            className={`shrink-0 text-[13px] font-semibold tabular-nums ${
              monthCount >= MAX_DESIDERATA ? 'text-[var(--color-late-ink)]' : 'text-[var(--color-text-muted)]'
            }`}
          >
            {monthCount} / {MAX_DESIDERATA}
          </span>
        )}
        {/* Place gardée quand la bulle est ouverte : la fermer ne doit pas décaler le calendrier sous le doigt. */}
        {rangeStart && (
          <button type="button" className={`${secondaryPill} shrink-0 ${anchor ? 'invisible' : ''}`} onClick={resetSelection}>
            {t('common.cancel')}
          </button>
        )}
      </div>

      {error && !anchor && (
        <p
          role="alert"
          className="mt-2 rounded-[var(--radius-md)] bg-[var(--color-danger)]/10 px-4 py-2.5 text-[13px] text-[var(--color-danger)]"
        >
          {t(error)}
        </p>
      )}

      <div
        className={`mt-3 ${shownCampaign ? '-mx-2 rounded-[var(--radius-lg)] bg-[var(--color-accent)]/10 p-2' : ''}`}
      >
      {shownCampaign && (
        <p className="px-1 pb-2 text-[13px] font-semibold text-[var(--color-accent)]">
          {shownCampaign.deadline
            ? t('leave.campaign.fill', { date: numericDate(shownCampaign.deadline) })
            : t('leave.campaign.fillOpen')}
        </p>
      )}
      <div className="grid grid-cols-7 gap-1">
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
            holiday={holidayOf(date)}
            longWeekend={marks.some((m) => m.kind === 'longWeekend' && m.start <= date && date <= m.end)}
            onTap={tap}
          />
        ))}
      </div>
      </div>

      <div className="mt-3">
        <Legend />
      </div>

      {activeMode === 'conges' && leavesLoaded && doctor && countsInStats(doctor) && (
        <LeaveYearTotal
          year={ym.year}
          days={validatedLeaveDays(leaves, ym.year)}
          total={yearlyLeaveDays(doctor.monthlyShifts)}
        />
      )}

      <MonthMarks marks={marks} state={holidays} today={today} />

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

      {anchor && (rangeStart || range || withdrawing || desideratumDate) && (
        <AnchoredPopover
          anchor={anchor}
          labelledBy={bubbleTitleId}
          // Début de congé : la bulle se met au-dessus, et toucher à côté la ferme sans perdre la date choisie.
          prefer={rangeStart ? 'above' : 'below'}
          onClose={() => {
            setError(null)
            if (rangeStart) setAnchor(null)
            else resetSelection()
          }}
        >
          <div className="flex flex-col gap-3 p-4">
            {rangeStart && (
              <>
                <p id={bubbleTitleId} className="text-[15px] font-medium">
                  {t('leave.bubble.start', { date: longDate(rangeStart, lang) })}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={primaryPill}
                    onClick={() => {
                      setRange({ start: rangeStart, end: rangeStart })
                      setRangeStart(null)
                    }}
                  >
                    {t('leave.oneDay')}
                  </button>
                  <button type="button" className={secondaryPill} onClick={resetSelection}>
                    {t('common.cancel')}
                  </button>
                </div>
              </>
            )}

            {range && (
              <>
                <p id={bubbleTitleId} className="text-[15px] font-medium">
                  {t('leave.bubble.range', { range: rangeLabel(range.start, range.end, lang) })}
                </p>
                {isLastMinute(campaigns ?? [], 'conges', range.start, range.end, today) && (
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
              </>
            )}

            {withdrawing && (
              <>
                <p id={bubbleTitleId} className="text-[15px] font-medium">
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
              </>
            )}

            {desideratumDate && desideratumParts && (
              <>
                <p id={bubbleTitleId} className="text-[15px] font-medium">
                  {t('leave.desiderataOf', { date: longDate(desideratumDate, lang) })}
                </p>
                {isLastMinute(campaigns ?? [], 'desiderata', desideratumDate, desideratumDate, today) && (
                  <p className="text-[13px] font-medium text-[var(--color-late-ink)]">{t('leave.lastMinuteDesiderata')}</p>
                )}
                <RangeAdvice state={holidays} start={desideratumDate} end={desideratumDate} />
                <div className="flex flex-wrap gap-2">
                  {PART_CHOICES.map(([label, parts]) => (
                    <button
                      key={label}
                      type="button"
                      disabled={busy || exceeds(parts, desideratumParts)}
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
              </>
            )}

            {error && (
              <p role="alert" className="text-[13px] text-[var(--color-danger)]">
                {t(error)}
              </p>
            )}
          </div>
        </AnchoredPopover>
      )}
    </div>
  )
}
