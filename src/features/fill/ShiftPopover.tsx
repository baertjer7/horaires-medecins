import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Candidate } from '../../domain/suggest'
import type { Doctor, IsoDate, PostCode } from '../../domain/types'
import { LOCALES, useLang, useT } from '../../i18n'
import { optionLabel, periodSuffix, postTitle, reasonLabel } from './reason'
import { placePopover } from './placePopover'
import type { Placement } from './placePopover'

/** Nombre de suggestions placées en tête de la bulle. */
export const SUGGESTION_COUNT = 3

const MARGIN = 8

export interface ShiftPopoverProps {
  /** Case touchée : la bulle se colle à elle. */
  anchor: HTMLElement
  date: IsoDate
  post: PostCode
  /** Titulaire actuel du poste (`null` : vide). */
  currentDoctorId: string | null
  /** `null` : statistiques de l'année en cours de chargement. */
  candidates: Candidate[] | null
  externals: Doctor[]
  /** Médecins non extérieurs hors de leur période à cette date : toujours attribuables. */
  outOfPeriod: Doctor[]
  doctorsById: Map<string, Doctor>
  onChoose(doctorId: string | null): void
  onClose(): void
}

interface Entry {
  id: string
  label: string
  reason?: string
}

const itemClass =
  'flex min-h-11 w-full flex-col justify-center rounded-[var(--radius-md)] px-3 py-1.5 text-left text-[15px] active:bg-[var(--color-cell)] focus-visible:bg-[var(--color-cell)] focus-visible:outline-none enabled:hover:bg-[var(--color-cell)] aria-[current=true]:font-semibold'

/** Bulle de choix du médecin, collée à la case : à droite, à gauche, ou sous/au-dessus sur écran étroit. */
export default function ShiftPopover({
  anchor,
  date,
  post,
  currentDoctorId,
  candidates,
  externals,
  outOfPeriod,
  doctorsById,
  onChoose,
  onClose,
}: ShiftPopoverProps) {
  const { lang } = useLang()
  const t = useT()
  const title = postTitle(date, post, lang)
  const ref = useRef<HTMLDivElement>(null)
  const [placement, setPlacement] = useState<Placement | null>(null)

  const { suggestions, others } = useMemo(() => {
    const known = (candidates ?? []).filter((c) => doctorsById.has(c.doctorId))
    const entry = (c: Candidate): Entry => {
      const d = doctorsById.get(c.doctorId)!
      return { id: d.id, label: optionLabel(d.shortName, c, lang), reason: reasonLabel(c, lang) }
    }
    const rest: (Entry & { sortKey: string })[] = [
      ...known.slice(SUGGESTION_COUNT).map((c) => ({ ...entry(c), reason: undefined, sortKey: doctorsById.get(c.doctorId)!.displayName })),
      ...outOfPeriod.map((d) => ({ id: d.id, label: `${d.shortName}${periodSuffix(d, date, lang)}`, sortKey: d.displayName })),
    ].sort((a, b) => a.sortKey.localeCompare(b.sortKey, LOCALES[lang]))
    return { suggestions: known.slice(0, SUGGESTION_COUNT).map(entry), others: rest }
  }, [candidates, doctorsById, outOfPeriod, date, lang])

  const externalEntries: Entry[] = externals.map((d) => ({
    id: d.id,
    label: `${d.shortName}${d.startDate > date || (d.endDate !== null && d.endDate < date) ? t('candidates.outOfPeriod') : ''}`,
  }))

  function place() {
    const el = ref.current
    if (!el || !anchor.isConnected) return
    const viewport = { width: document.documentElement.clientWidth, height: window.innerHeight }
    // Mesure à la hauteur naturelle, bornée à l'écran.
    el.style.maxHeight = `${viewport.height - 2 * MARGIN}px`
    const r = anchor.getBoundingClientRect()
    const next = placePopover(
      { left: r.left, top: r.top, width: r.width, height: r.height },
      { width: el.offsetWidth, height: el.offsetHeight },
      viewport,
      MARGIN,
    )
    setPlacement((prev) =>
      prev && prev.left === next.left && prev.top === next.top && prev.height === next.height && prev.side === next.side && prev.arrowTop === next.arrowTop
        ? prev
        : next,
    )
  }

  useLayoutEffect(place)
  useEffect(() => {
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  })

  // Fermeture : clic ailleurs, Échap, défilement de la page (pas celui de la liste).
  useEffect(() => {
    const onPointerDown = (e: Event) => {
      const target = e.target as Node
      if (ref.current?.contains(target) || anchor.contains(target)) return
      onClose()
    }
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return
      onClose()
      anchor.focus({ preventScroll: true })
    }
    const onScroll = (e: Event) => {
      if (e.target instanceof Node && ref.current?.contains(e.target)) return
      onClose()
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('scroll', onScroll, true)
    }
  }, [anchor, onClose])

  // Focus de départ : le titulaire actuel, sinon « Laisser vide ».
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const current = el.querySelector<HTMLElement>('[aria-current="true"]')
    ;(current ?? el.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true })
  }, [candidates === null])

  function onListKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const items = Array.from(ref.current?.querySelectorAll<HTMLElement>('button') ?? [])
    const i = items.indexOf(document.activeElement as HTMLElement)
    const next = e.key === 'ArrowDown' ? Math.min(items.length - 1, i + 1) : Math.max(0, i - 1)
    items[next]?.focus()
  }

  const item = (e: Entry) => (
    <button
      key={e.id}
      type="button"
      aria-current={e.id === currentDoctorId ? 'true' : undefined}
      onClick={() => onChoose(e.id)}
      className={itemClass}
    >
      <span>
        {e.label}
        {e.id === currentDoctorId && <span aria-hidden="true"> ✓</span>}
      </span>
      {e.reason && <span className="text-[12px] font-normal leading-tight text-[var(--color-text-muted)]">{e.reason}</span>}
    </button>
  )

  const group = (label: string, entries: Entry[]): ReactNode =>
    entries.length > 0 && (
      <div role="group" aria-label={label} className="flex flex-col">
        <p aria-hidden="true" className="px-3 pb-0.5 pt-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
          {label}
        </p>
        {entries.map(item)}
      </div>
    )

  const arrowTop = placement ? Math.min(Math.max(placement.arrowTop, 14), Math.max(14, placement.height - 14)) : 0

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-labelledby="shift-popover-title"
      onKeyDown={onListKeyDown}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        left: placement?.left ?? 0,
        top: placement?.top ?? 0,
        maxHeight: placement?.height,
        visibility: placement ? 'visible' : 'hidden',
      }}
      className="z-40 flex w-[min(20rem,calc(100vw-1rem))] flex-col rounded-[var(--radius-lg)] bg-[var(--color-bg)] shadow-[var(--shadow-soft)] ring-1 ring-[var(--color-separator)]"
    >
      {placement && placement.side !== 'over' && (
        <span
          aria-hidden="true"
          style={{ top: arrowTop - 6 }}
          className={`absolute h-3 w-3 rotate-45 bg-[var(--color-bg)] ring-1 ring-[var(--color-separator)] ${
            placement.side === 'right' ? '-left-1.5' : '-right-1.5'
          }`}
        />
      )}
      <div className="relative flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain rounded-[var(--radius-lg)] bg-[var(--color-bg)] p-1.5">
        <h2 id="shift-popover-title" className="px-3 pb-1 pt-1.5 text-[15px] font-semibold first-letter:uppercase">
          {title}
        </h2>
        <button type="button" aria-current={currentDoctorId === null ? 'true' : undefined} onClick={() => onChoose(null)} className={`${itemClass} text-[var(--color-accent)]`}>
          {t('candidates.leaveEmpty')}
        </button>
        {candidates === null ? (
          <p className="px-3 py-4 text-center text-[13px] text-[var(--color-text-muted)]">{t('common.loading')}</p>
        ) : (
          <>
            {group(t('candidates.suggestions'), suggestions)}
            {group(t('candidates.others'), others)}
          </>
        )}
        {group(t('candidates.externals'), externalEntries)}
      </div>
    </div>,
    document.body,
  )
}
