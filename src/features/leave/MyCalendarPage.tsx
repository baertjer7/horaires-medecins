import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { datesOfMonth, weekday } from '../../domain/calendar'
import type { Desideratum, IsoDate, LeaveRequest, Part } from '../../domain/types'
import {
  campaignCovers,
  cancelLeaveRequest,
  getMyDesiderata,
  getMyLeaves,
  listCampaigns,
  requestLeave,
  toggleDesideratum,
} from '../../lib/api/leave'
import type { Campaign, CampaignKind, LeaveRequestDetail } from '../../lib/api/leave'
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

const STATUS_TEXT: Record<ShownStatus, string> = {
  en_attente: 'demande en attente',
  valide: 'congé validé',
  refuse: 'congé refusé',
}

const STATUS_BADGE: Record<ShownStatus, string> = {
  en_attente: 'En attente',
  valide: 'Validé',
  refuse: 'Refusé',
}

const STATUS_COLOR: Record<ShownStatus, string> = {
  en_attente: 'var(--color-leave-pending)',
  valide: 'var(--color-leave-valid)',
  refuse: 'var(--color-leave-refused)',
}

/** Un congé validé l'emporte sur une demande, une demande sur un refus. */
const STATUS_PRIORITY: ShownStatus[] = ['valide', 'en_attente', 'refuse']

const WEEKDAYS_SHORT = ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim']

const PART_CHOICES: [string, Part[]][] = [
  ['Jour', ['jour']],
  ['Nuit', ['nuit']],
  ['Les deux', ['jour', 'nuit']],
]

const floatingClass =
  'fixed inset-x-3 bottom-[calc(var(--nav-height)+var(--space-2))] z-20 mx-auto flex max-w-xl flex-col gap-3 rounded-[var(--radius-lg)] bg-[var(--color-bar)] p-4 shadow-[var(--shadow-soft)] [backdrop-filter:var(--blur-bar)] lg:bottom-[var(--space-4)] lg:left-[calc(var(--sidebar-width)+var(--space-4))] lg:right-[var(--space-4)]'

const statusStyle = (status: ShownStatus) => ({ '--status-color': STATUS_COLOR[status] }) as CSSProperties
const tinted = 'bg-[color-mix(in_srgb,var(--status-color)_var(--leave-tint),transparent)]'

function desiderataText(parts: Set<Part>): string | null {
  if (parts.has('jour') && parts.has('nuit')) return 'desiderata jour et nuit'
  if (parts.has('jour')) return 'desiderata jour'
  if (parts.has('nuit')) return 'desiderata nuit'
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
  const label = [longDate(date), status ? STATUS_TEXT[status] : null, desiderataText(parts)]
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
  const items: [string, string][] = [
    ['var(--color-leave-pending)', 'En attente'],
    ['var(--color-leave-valid)', 'Validé'],
    ['var(--color-leave-refused)', 'Refusé'],
    ['var(--color-desideratum)', 'Desiderata (haut : jour, bas : nuit)'],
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
  const [ym, setYm] = useState<YearMonth>(currentMonth)
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null)
  const [leaves, setLeaves] = useState<LeaveRequestDetail[]>([])
  const [desiderata, setDesiderata] = useState<{ key: string; list: Desideratum[] } | null>(null)
  const [mode, setMode] = useState<CampaignKind>('conges')
  /** Première date touchée d'une plage de congé. */
  const [rangeStart, setRangeStart] = useState<IsoDate | null>(null)
  const [range, setRange] = useState<{ start: IsoDate; end: IsoDate } | null>(null)
  const [withdrawing, setWithdrawing] = useState<LeaveRequestDetail | null>(null)
  const [desideratumDate, setDesideratumDate] = useState<IsoDate | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const dates = useMemo(() => datesOfMonth(ym.year, ym.month), [ym])
  const monthFrom = dates[0]
  const monthTo = dates[dates.length - 1]
  const key = keyOf(ym)

  const reloadLeaves = useCallback(
    () =>
      getMyLeaves()
        .then(setLeaves)
        .catch(() => setError('Impossible de charger vos congés. Réessayez.')),
    [],
  )

  useEffect(() => {
    listCampaigns()
      .then(setCampaigns)
      .catch(() => {
        setCampaigns([])
        setError('Impossible de charger les campagnes. Réessayez.')
      })
    void reloadLeaves()
  }, [reloadLeaves])

  const loadDesiderata = useCallback(() => {
    let active = true
    getMyDesiderata(monthFrom, monthTo)
      .then((list) => active && setDesiderata({ key, list }))
      .catch(() => active && setError('Impossible de charger vos desiderata. Réessayez.'))
    return () => {
      active = false
    }
  }, [monthFrom, monthTo, key])

  useEffect(() => loadDesiderata(), [loadDesiderata])

  const openCampaigns = useMemo(() => (campaigns ?? []).filter((c) => c.status === 'ouverte'), [campaigns])
  const modes = useMemo(
    () =>
      (['conges', 'desiderata'] as CampaignKind[]).filter((k) =>
        openCampaigns.some((c) => c.kind === k && campaignCovers(c, monthFrom)),
      ),
    [openCampaigns, monthFrom],
  )
  const activeMode: CampaignKind | null = modes.includes(mode) ? mode : (modes[0] ?? null)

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

  function tap(date: IsoDate) {
    setError(null)
    // Hors campagne : lecture seule (le message est affiché au-dessus du calendrier).
    if (!activeMode) return
    if (activeMode === 'desiderata') {
      setDesideratumDate(date)
      return
    }
    if (rangeStart === null) {
      setRange(null)
      const pending = leaves.find((l) => l.status === 'en_attente' && l.startDate <= date && date <= l.endDate)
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
    setRange({ start, end })
  }

  async function run(action: () => Promise<unknown>, failure: string) {
    setBusy(true)
    setError(null)
    try {
      await action()
      resetSelection()
    } catch {
      setError(failure)
    } finally {
      setBusy(false)
    }
  }

  function submitRange() {
    if (!range) return
    void run(async () => {
      await requestLeave(range.start, range.end)
      await reloadLeaves()
    }, 'La demande n’a pas pu être enregistrée. Une campagne de congés ouverte doit couvrir toutes les dates.')
  }

  function withdraw() {
    if (!withdrawing) return
    const id = withdrawing.id
    void run(async () => {
      await cancelLeaveRequest(id)
      await reloadLeaves()
    }, 'La demande n’a pas pu être retirée. Réessayez.')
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
    }, 'Le desiderata n’a pas pu être enregistré. Réessayez.')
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
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">Mes congés</h1>
      </header>

      {openCampaigns.length > 0 && (
        <section aria-label="Campagnes ouvertes" className="mb-4 flex flex-col gap-2">
          {openCampaigns.map((c) => (
            <p
              key={c.id}
              className="rounded-[var(--radius-md)] bg-[var(--color-accent)]/10 px-4 py-2.5 text-[13px] text-[var(--color-accent)]"
            >
              <span className="font-semibold">{campaignLabel(c)}</span>
              {c.deadline && <span> · jusqu’au {numericDate(c.deadline)}</span>}
            </p>
          ))}
        </section>
      )}

      <MonthSwitcher ym={ym} onChange={changeMonth} />

      {modes.length > 1 && (
        <div
          role="radiogroup"
          aria-label="Encoder"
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
              {m === 'conges' ? 'Congés' : 'Desiderata'}
            </button>
          ))}
        </div>
      )}

      <p className="mt-2 min-h-5 text-[13px] text-[var(--color-text-muted)]">
        {campaigns === null
          ? ''
          : activeMode === null
            ? 'Aucune campagne ouverte pour ce mois'
            : activeMode === 'conges'
              ? 'Touchez la date de début puis la date de fin.'
              : 'Touchez une date pour poser un desiderata.'}
      </p>

      {error && (
        <p
          role="alert"
          className="mt-2 rounded-[var(--radius-md)] bg-[var(--color-danger)]/10 px-4 py-2.5 text-[13px] text-[var(--color-danger)]"
        >
          {error}
        </p>
      )}

      <div className="mt-3 grid grid-cols-7 gap-1">
        {WEEKDAYS_SHORT.map((d) => (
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

      <section aria-labelledby="mes-demandes" className="mt-6 flex flex-col gap-2">
        <h2 id="mes-demandes" className="px-1 text-[13px] text-[var(--color-text-muted)]">
          Mes demandes {ym.year}
        </h2>
        {myYearLeaves.length === 0 ? (
          <p className="rounded-[var(--radius-lg)] bg-[var(--color-surface)] px-4 py-3 text-[15px] text-[var(--color-text-muted)]">
            Aucune demande.
          </p>
        ) : (
          <ul className="overflow-hidden rounded-[var(--radius-lg)] bg-[var(--color-surface)]">
            {myYearLeaves.map((l) => (
              <li
                key={l.id}
                className="flex items-start justify-between gap-3 border-b border-[var(--color-separator)] px-4 py-3 last:border-b-0"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="text-[15px]">{capitalize(rangeLabel(l.startDate, l.endDate))}</span>
                  {l.adminComment && <span className="text-[13px] text-[var(--color-text-muted)]">{l.adminComment}</span>}
                </span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${tinted}`} style={statusStyle(l.status)}>
                  {STATUS_BADGE[l.status]}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {rangeStart && (
        <FloatingPanel>
          <p className="text-[15px]">Début : {longDate(rangeStart)}. Touchez la date de fin.</p>
          <div className="flex gap-2">
            <button type="button" className={secondaryPill} onClick={resetSelection}>
              Annuler
            </button>
          </div>
        </FloatingPanel>
      )}

      {range && (
        <FloatingPanel>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} className={primaryPill} onClick={submitRange}>
              Demander ce congé {rangeLabel(range.start, range.end)}
            </button>
            <button type="button" className={secondaryPill} onClick={resetSelection}>
              Annuler
            </button>
          </div>
        </FloatingPanel>
      )}

      {withdrawing && (
        <FloatingPanel>
          <p className="text-[15px]">Demande en attente {rangeLabel(withdrawing.startDate, withdrawing.endDate)}.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} className={primaryPill} onClick={withdraw}>
              Retirer la demande
            </button>
            <button type="button" className={secondaryPill} onClick={resetSelection}>
              Annuler
            </button>
          </div>
        </FloatingPanel>
      )}

      {desideratumDate && desideratumParts && (
        <FloatingPanel label={`Desiderata du ${longDate(desideratumDate)}`}>
          <p className="text-[15px] font-medium">Desiderata du {longDate(desideratumDate)}</p>
          <div className="flex flex-wrap gap-2">
            {PART_CHOICES.map(([label, parts]) => (
              <button
                key={label}
                type="button"
                disabled={busy}
                className={primaryPill}
                onClick={() => setParts(desideratumDate, parts)}
              >
                {label}
              </button>
            ))}
            {desideratumParts.size > 0 && (
              <button type="button" disabled={busy} className={secondaryPill} onClick={() => setParts(desideratumDate, [])}>
                Retirer
              </button>
            )}
            <button type="button" className={secondaryPill} onClick={resetSelection}>
              Annuler
            </button>
          </div>
        </FloatingPanel>
      )}
    </div>
  )
}
