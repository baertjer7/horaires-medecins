import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import LateBadge from '../../components/LateBadge'
import { isSingular } from '../../domain/format'
import type { Candidate } from '../../domain/suggest'
import type { Doctor, IsoDate, PostCode } from '../../domain/types'
import { LOCALES, postLabel, useLang, useT } from '../../i18n'
import { lastMinuteTag, optionLabel, periodSuffix, postTitle } from './reason'
import { usableViewport } from '../../components/usableViewport'
import { placePopover } from './placePopover'
import type { Placement } from './placePopover'

/** Shift de jour dont le titulaire est proposé en tête de la nuit du même jour (24 h). */
export const DAY_PARTNER: Partial<Record<PostCode, PostCode>> = { N1: 'J1', N2: 'J2' }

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
  /** Médecins hors statistiques (extérieurs sans login, occasionnels). */
  externals: Doctor[]
  /** Médecins comptant dans les statistiques hors de leur période à cette date : toujours attribuables. */
  outOfPeriod: Doctor[]
  doctorsById: Map<string, Doctor>
  /** Nuit : titulaire du jour correspondant (J1 → N1, J2 → N2), proposé seul en tête. */
  dayPartnerId?: string | null
  /**
   * Case d'un long week-end : le groupe « Hors statistiques » passe avant les médecins du staff (après l'exception
   * 24 h), puis le groupe des médecins du staff déjà présents dans ce bloc (`worked`, étiquette « déjà ce long
   * week-end »), puis les autres, chacun avec l'étiquette « N libres » (longs week-ends libres sur 12 mois).
   * `null` ou absent : case ordinaire.
   */
  longWeekend?: { free: Map<string, number>; worked?: Set<string> } | null
  onChoose(doctorId: string | null): void
  onClose(): void
}

interface Entry {
  id: string
  label: string
  /** Étiquette « desiderata · dernière minute », en ambre. */
  lateTag?: string
  reason?: string
  /** Longs week-ends libres sur 12 mois (case de long week-end, médecin du staff). */
  lweFree?: number
  /** Case de long week-end : le médecin tient déjà un shift dans ce bloc (remplace « N libres »). */
  lweWorked?: boolean
  /** Desiderata sur cette case (campagne ou dernière minute) : l'entrée est estompée, jamais écartée. */
  dim?: boolean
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
  dayPartnerId = null,
  longWeekend = null,
  onChoose,
  onClose,
}: ShiftPopoverProps) {
  const { lang } = useLang()
  const t = useT()
  const title = postTitle(date, post, lang)
  const ref = useRef<HTMLDivElement>(null)
  const innerRef = useRef<HTMLDivElement>(null)
  const anchorRect = useRef({ left: NaN, top: NaN })
  const [placement, setPlacement] = useState<Placement | null>(null)

  // Liste alphabétique (nom dans la grille). Seule exception : le médecin du jour, en tête de la nuit (24 h).
  const { partner, already, others } = useMemo(() => {
    const known = (candidates ?? []).filter((c) => doctorsById.has(c.doctorId))
    const all: (Entry & { sortKey: string })[] = [
      ...known.map((c) => {
        const d = doctorsById.get(c.doctorId)!
        // Le médecin du jour (24 h) n'a pas besoin de l'étiquette « déjà ce jour » : c'est voulu.
        const tags = d.id === dayPartnerId && DAY_PARTNER[post] ? { ...c, alreadyThatDay: false } : c
        return {
          id: d.id, label: optionLabel(d.shortName, tags, lang), lateTag: lastMinuteTag(c, lang) ?? undefined,
          lweFree: longWeekend?.free.get(d.id), lweWorked: longWeekend?.worked?.has(d.id), sortKey: d.shortName,
          dim: c.hasDesiderata || c.lastMinuteDesiderata,
        }
      }),
      ...outOfPeriod.map((d) => ({
        id: d.id, label: `${d.shortName}${periodSuffix(d, date, lang)}`, lweFree: longWeekend?.free.get(d.id),
        lweWorked: longWeekend?.worked?.has(d.id), sortKey: d.shortName,
      })),
    ].sort((a, b) => a.sortKey.localeCompare(b.sortKey, LOCALES[lang]))
    const top = dayPartnerId ? all.find((e) => e.id === dayPartnerId) : undefined
    const rest = top ? all.filter((e) => e !== top) : all
    return {
      partner: top ? [top] : [],
      already: rest.filter((e) => e.lweWorked),
      others: rest.filter((e) => !e.lweWorked),
    }
  }, [candidates, doctorsById, outOfPeriod, date, lang, dayPartnerId, post, longWeekend])
  const partnerPost = DAY_PARTNER[post]

  // Hors statistiques : même exception 24 h, mais seulement une fois la liste chargée (comme les autres).
  const allExternalEntries: Entry[] = externals.map((d) => ({
    id: d.id,
    label: `${d.shortName}${d.startDate > date || (d.endDate !== null && d.endDate < date) ? t('candidates.outOfPeriod') : ''}`,
  }))
  const externalPartner =
    partnerPost && candidates !== null && partner.length === 0 && dayPartnerId
      ? allExternalEntries.filter((e) => e.id === dayPartnerId)
      : []
  const partnerEntries = partner.length > 0 ? partner : externalPartner
  const externalEntries = externalPartner.length > 0 ? allExternalEntries.filter((e) => e.id !== dayPartnerId) : allExternalEntries

  function place() {
    const el = ref.current
    const inner = innerRef.current
    if (!el || !inner || !anchor.isConnected) return
    const viewport = usableViewport()
    const r = anchor.getBoundingClientRect()
    anchorRect.current = { left: r.left, top: r.top }
    // Hauteur naturelle : celle du contenu de la liste, sans toucher au maxHeight posé par React.
    const next = placePopover(
      { left: r.left, top: r.top, width: r.width, height: r.height },
      { width: el.offsetWidth, height: inner.scrollHeight },
      viewport,
      MARGIN,
    )
    setPlacement((prev) =>
      prev && prev.left === next.left && prev.top === next.top && prev.height === next.height && prev.side === next.side && prev.arrowTop === next.arrowTop
        ? prev
        : next,
    )
  }

  const restoreFocus = () => {
    if (anchor.isConnected) anchor.focus({ preventScroll: true })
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
      // Le clic ailleurs retire le focus (body) : on le rend à la case, sauf s'il est allé sur un champ.
      setTimeout(() => {
        if (!document.activeElement || document.activeElement === document.body) restoreFocus()
      }, 0)
    }
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      onClose()
      restoreFocus()
    }
    const onScroll = (e: Event) => {
      if (e.target instanceof Node && ref.current?.contains(e.target)) return
      // Barre d'URL iOS qui se replie : la case n'a pas bougé, la bulle reste.
      const r = anchor.getBoundingClientRect()
      if (r.left === anchorRect.current.left && r.top === anchorRect.current.top) return
      onClose()
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
    document.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown, true)
      document.removeEventListener('scroll', onScroll, true)
    }
  }, [anchor, onClose])

  // Quelle que soit la façon de fermer (choix, case retouchée, changement de case), le focus revient à la case.
  useEffect(() => () => restoreFocus(), [anchor])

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

  function choose(id: string | null) {
    onChoose(id)
    restoreFocus()
  }

  const item = (e: Entry) => (
    <button
      key={e.id}
      type="button"
      aria-current={e.id === currentDoctorId ? 'true' : undefined}
      data-dimmed={e.dim ? 'true' : undefined}
      onClick={() => choose(e.id)}
      className={`${itemClass} ${e.dim ? 'opacity-55' : ''}`}
    >
      <span>
        {e.label}
        {e.lateTag && (
          <>
            {' · '}
            <LateBadge>{e.lateTag}</LateBadge>
          </>
        )}
        {e.lweWorked ? (
          <>
            {' · '}
            <span aria-hidden="true">🏖</span> {t('candidates.tag.lweAlready')}
          </>
        ) : (
          e.lweFree !== undefined && (
          <>
            {' · '}
            <span aria-hidden="true">🏖</span>{' '}
            {t(isSingular(e.lweFree, lang) ? 'candidates.tag.lweFree.one' : 'candidates.tag.lweFree.other', { n: e.lweFree })}
          </>
          )
        )}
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
      className="z-40 flex max-h-[calc(100vh-1rem)] w-[min(20rem,calc(100vw-1rem))] flex-col rounded-[var(--radius-lg)] bg-[var(--color-bg)] shadow-[var(--shadow-soft)] ring-1 ring-[var(--color-separator)]"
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
      <div ref={innerRef} className="relative flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain rounded-[var(--radius-lg)] bg-[var(--color-bg)] p-1.5">
        <h2 id="shift-popover-title" className="px-3 pb-1 pt-1.5 text-[15px] font-semibold first-letter:uppercase">
          {title}
        </h2>
        <button type="button" aria-current={currentDoctorId === null ? 'true' : undefined} onClick={() => choose(null)} className={`${itemClass} text-[var(--color-accent)]`}>
          {t('candidates.leaveEmpty')}
        </button>
        {candidates === null ? (
          <p className="px-3 py-4 text-center text-[13px] text-[var(--color-text-muted)]">{t('common.loading')}</p>
        ) : (
          <>
            {partnerPost && group(t('candidates.sameDay', { post: postLabel(partnerPost, lang) }), partnerEntries)}
            {longWeekend && group(t('candidates.externals'), externalEntries)}
            {longWeekend && group(t('candidates.lweAlready'), already)}
            {group(t(partnerEntries.length > 0 ? 'candidates.others' : 'candidates.doctors'), others)}
          </>
        )}
        {(!longWeekend || candidates === null) && group(t('candidates.externals'), externalEntries)}
      </div>
    </div>,
    document.body,
  )
}
