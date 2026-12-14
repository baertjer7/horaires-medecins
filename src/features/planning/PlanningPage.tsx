import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, TouchEvent } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { detectAlerts } from '../../domain/alerts'
import { datesOfMonth } from '../../domain/calendar'
import { colorVar, todayIso } from '../../domain/doctors'
import { DEFAULT_SETTINGS } from '../../domain/types'
import type { Assignment, Doctor, Settings } from '../../domain/types'
import { listDoctors } from '../../lib/api/doctors'
import { getMonth } from '../../lib/api/months'
import type { MonthInfo } from '../../lib/api/months'
import { getAssignments } from '../../lib/api/planning'
import { getSettings } from '../../lib/api/settings'
import MonthGrid, { MONTH_NAMES } from './MonthGrid'
import type { EmptyPost } from './MonthGrid'

interface YearMonth {
  year: number
  month: number
}

interface MonthData {
  key: string
  info: MonthInfo
  /** `null` : mois non visible (en préparation, pour un utilisateur). */
  assignments: Assignment[] | null
}

const keyOf = ({ year, month }: YearMonth) => `${year}-${month}`

function shift({ year, month }: YearMonth, delta: number): YearMonth {
  const index = year * 12 + (month - 1) + delta
  return { year: Math.floor(index / 12), month: (index % 12) + 1 }
}

function currentMonth(): YearMonth {
  const t = todayIso()
  return { year: Number(t.slice(0, 4)), month: Number(t.slice(5, 7)) }
}

function statusLabel(info: MonthInfo): string {
  if (info.status === 'preparation') return 'En préparation'
  if (info.status === 'publie') return 'Publié'
  return info.correctedAfterClose ? 'Corrigé après clôture' : 'Clôturé'
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const chevronClass =
  'flex h-9 w-9 items-center justify-center rounded-full text-[var(--color-accent)] transition-colors hover:bg-[var(--color-surface)] active:opacity-60'

function Chevron({ direction }: { direction: 'left' | 'right' }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.2}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d={direction === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}
      />
    </svg>
  )
}

/** Petite barre flottante : médecins colorés (pastille + nom) et « Tout effacer ». */
function HighlightBar({
  doctors,
  onRemove,
  onClear,
}: {
  doctors: Doctor[]
  onRemove(id: string): void
  onClear(): void
}) {
  return (
    <section
      aria-label="Médecins colorés"
      className="fixed inset-x-3 bottom-[calc(var(--nav-height)+var(--space-2))] z-20 flex items-center gap-2 rounded-full bg-[var(--color-bar)] py-1.5 pl-2 pr-1.5 shadow-[var(--shadow-soft)] [backdrop-filter:var(--blur-bar)] lg:bottom-[var(--space-4)] lg:left-[calc(var(--sidebar-width)+var(--space-4))] lg:right-[var(--space-4)] lg:mx-auto lg:max-w-2xl"
    >
      <ul className="flex min-w-0 flex-1 gap-1 overflow-x-auto pr-3 [mask-image:linear-gradient(to_right,#000_calc(100%-16px),transparent)] [scrollbar-width:none]">
        {doctors.map((d) => (
          <li key={d.id} className="shrink-0">
            <button
              type="button"
              title={`Retirer ${d.shortName}`}
              onClick={() => onRemove(d.id)}
              className="flex items-center gap-1.5 rounded-full px-2 py-1 text-[13px] active:opacity-60"
            >
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-full bg-[var(--dot-color)]"
                style={{ '--dot-color': colorVar(d.color) } as CSSProperties}
              />
              {d.shortName}
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={onClear}
        className="shrink-0 rounded-full px-3 py-1 text-[13px] font-medium text-[var(--color-accent)] active:opacity-60"
      >
        Tout effacer
      </button>
    </section>
  )
}

export default function PlanningPage() {
  const { doctor: me, isAdmin } = useAuth()
  const [ym, setYm] = useState<YearMonth>(currentMonth)
  const [doctors, setDoctors] = useState<Doctor[]>([])
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [data, setData] = useState<MonthData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [highlighted, setHighlighted] = useState<Set<string>>(() => new Set(me ? [me.id] : []))
  const touchStart = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    let active = true
    listDoctors()
      .then((list) => active && setDoctors(list))
      .catch(() => active && setError('Impossible de charger le planning. Réessayez.'))
    // Réglages indisponibles : les valeurs par défaut suffisent pour afficher la grille.
    getSettings()
      .then((s) => active && setSettings(s))
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    const key = keyOf(ym)
    const dates = datesOfMonth(ym.year, ym.month)
    setError(null)
    ;(async () => {
      const info = await getMonth(ym.year, ym.month)
      const visible = isAdmin || info.status !== 'preparation'
      const assignments = visible ? await getAssignments(dates[0], dates[dates.length - 1]) : null
      if (active) setData({ key, info, assignments })
    })().catch(() => active && setError('Impossible de charger le planning. Réessayez.'))
    return () => {
      active = false
    }
  }, [ym, isAdmin])

  const current = data?.key === keyOf(ym) ? data : null
  const assignments = current?.assignments ?? null

  const alerts = useMemo(
    () => (assignments ? detectAlerts({ assignments, validatedLeaves: [], desiderata: [] }) : []),
    [assignments],
  )

  const highlightedDoctors = doctors.filter((d) => highlighted.has(d.id))

  function toggle(target: Assignment | EmptyPost) {
    const doctorId = 'doctorId' in target ? target.doctorId : null
    if (!doctorId) return
    setHighlighted((prev) => {
      const next = new Set(prev)
      if (next.has(doctorId)) next.delete(doctorId)
      else next.add(doctorId)
      return next
    })
  }

  function remove(id: string) {
    setHighlighted((prev) => {
      const next = new Set(prev)
      next.delete(id)
      return next
    })
  }

  function onTouchStart(e: TouchEvent) {
    const t = e.touches[0]
    touchStart.current = { x: t.clientX, y: t.clientY }
  }

  function onTouchEnd(e: TouchEvent) {
    const start = touchStart.current
    touchStart.current = null
    if (!start) return
    const t = e.changedTouches[0]
    const dx = t.clientX - start.x
    const dy = t.clientY - start.y
    if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(dy)) setYm((v) => shift(v, dx < 0 ? 1 : -1))
  }

  const isCurrentMonth = keyOf(ym) === keyOf(currentMonth())

  return (
    <div
      className={`mx-auto max-w-3xl ${highlightedDoctors.length > 0 ? 'pb-16 lg:pb-20' : ''}`}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <header className="flex items-end justify-between gap-2 px-4 pb-2 pt-6">
        <div className="min-w-0">
          <h1 className="text-[28px] font-bold leading-tight tracking-tight">
            {capitalize(MONTH_NAMES[ym.month - 1])} {ym.year}
          </h1>
          <p className="h-5 text-[13px] text-[var(--color-text-muted)]">{current ? statusLabel(current.info) : ''}</p>
        </div>
        <nav aria-label="Changer de mois" className="flex items-center gap-1 pb-1">
          {!isCurrentMonth && (
            <button
              type="button"
              onClick={() => setYm(currentMonth())}
              className="rounded-full px-3 py-1.5 text-[13px] font-medium text-[var(--color-accent)] hover:bg-[var(--color-surface)] active:opacity-60"
            >
              Aujourd’hui
            </button>
          )}
          <button type="button" aria-label="Mois précédent" className={chevronClass} onClick={() => setYm((v) => shift(v, -1))}>
            <Chevron direction="left" />
          </button>
          <button type="button" aria-label="Mois suivant" className={chevronClass} onClick={() => setYm((v) => shift(v, 1))}>
            <Chevron direction="right" />
          </button>
        </nav>
      </header>

      {error ? (
        <p className="px-4 py-12 text-center text-[var(--color-danger)]">{error}</p>
      ) : !current ? (
        <p className="px-4 py-12 text-center text-[var(--color-text-muted)]">Chargement…</p>
      ) : assignments === null ? (
        <div className="mx-4 mt-6 rounded-[var(--radius-lg)] bg-[var(--color-surface)] px-6 py-12 text-center">
          <p className="text-[17px] font-semibold">Ce mois n’est pas encore publié</p>
          <p className="mt-1 text-[13px] text-[var(--color-text-muted)]">Il sera visible dès sa publication.</p>
        </div>
      ) : (
        <MonthGrid
          year={ym.year}
          month={ym.month}
          assignments={assignments}
          doctors={doctors}
          alerts={alerts}
          highlighted={highlighted}
          onPostClick={toggle}
          holidayOverrides={settings.holidayOverrides}
        />
      )}

      {highlightedDoctors.length > 0 && (
        <HighlightBar doctors={highlightedDoctors} onRemove={remove} onClear={() => setHighlighted(new Set())} />
      )}
    </div>
  )
}
