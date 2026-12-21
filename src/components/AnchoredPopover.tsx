import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { placeAnchored } from './placeAnchored'
import type { AnchoredPlacement } from './placeAnchored'
import { floatingBarTop, usableViewport } from './usableViewport'

const MARGIN = 8

export interface AnchoredPopoverProps {
  /** Case touchée : la bulle se colle à elle (dessous, sinon dessus). */
  anchor: HTMLElement
  /** `id` du titre de la bulle. */
  labelledBy: string
  onClose(): void
  /** `above` : au-dessus de la case d'abord, pour laisser visibles les cases qui suivent. */
  prefer?: 'below' | 'above'
  children: ReactNode
}

/**
 * Bulle collée à une case : sous elle si la place suffit, sinon au-dessus ; jamais derrière la barre d'onglets
 * ni la barre des médecins mis en avant. Si ni l'un ni l'autre ne suffit, le planning défile pour que case et bulle
 * tiennent, en dernier recours la bulle défile en interne. Se ferme avec Échap ou en touchant à côté ; le focus
 * entre dans la bulle à l'ouverture et revient sur la case à la fermeture.
 */
export default function AnchoredPopover({ anchor, labelledBy, onClose, prefer = 'below', children }: AnchoredPopoverProps) {
  const ref = useRef<HTMLDivElement>(null)
  const innerRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const [placement, setPlacement] = useState<AnchoredPlacement | null>(null)

  function place(allowScroll: boolean) {
    const el = ref.current
    const inner = innerRef.current
    if (!el || !inner || !anchor.isConnected) return
    const viewport = usableViewport()
    const view = { width: viewport.width, top: 0, bottom: Math.min(viewport.height, floatingBarTop()) }
    const scroller = anchor.closest<HTMLElement>('[data-app-scroll]')
    const size = { width: el.offsetWidth, height: inner.scrollHeight }
    const rectOf = () => {
      const r = anchor.getBoundingClientRect()
      return { left: r.left, top: r.top, width: r.width, height: r.height }
    }
    const range =
      allowScroll && scroller
        ? { up: scroller.scrollTop, down: Math.max(0, scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop) }
        : { up: 0, down: 0 }
    let next = placeAnchored(rectOf(), size, view, MARGIN, range, prefer)
    if (next.scrollBy !== 0 && scroller) {
      scroller.scrollTop += next.scrollBy
      next = placeAnchored(rectOf(), size, view, MARGIN, undefined, prefer)
    }
    setPlacement((prev) =>
      prev && prev.left === next.left && prev.top === next.top && prev.height === next.height && prev.side === next.side ? prev : next,
    )
  }

  // À chaque rendu (le contenu change de hauteur) ; le défilement automatique n'a lieu qu'à l'ouverture.
  const opened = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    place(opened.current !== anchor)
    opened.current = anchor
  })

  useEffect(() => {
    const again = () => place(false)
    window.addEventListener('resize', again)
    document.addEventListener('scroll', again, true)
    const content = contentRef.current
    const observer = typeof ResizeObserver === 'undefined' || !content ? null : new ResizeObserver(again)
    if (content) observer?.observe(content)
    return () => {
      window.removeEventListener('resize', again)
      document.removeEventListener('scroll', again, true)
      observer?.disconnect()
    }
  }, [anchor])

  // Fermeture : toucher à côté, Échap.
  useEffect(() => {
    const onPointerDown = (e: Event) => {
      const target = e.target as Node
      if (ref.current?.contains(target) || anchor.contains(target)) return
      onCloseRef.current()
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      onCloseRef.current()
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown, true)
    }
  }, [anchor])

  // Le focus entre dans la bulle à l'ouverture et revient sur la case à la fermeture, quelle qu'en soit la cause.
  useEffect(() => {
    ref.current?.focus({ preventScroll: true })
    return () => {
      if (anchor.isConnected) anchor.focus({ preventScroll: true })
    }
  }, [anchor])

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-labelledby={labelledBy}
      tabIndex={-1}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        left: placement?.left ?? 0,
        top: placement?.top ?? 0,
        maxHeight: placement?.height,
        visibility: placement ? 'visible' : 'hidden',
      }}
      className="z-40 flex w-[min(22rem,calc(100vw-1rem))] flex-col rounded-[var(--radius-lg)] bg-[var(--color-bg)] shadow-[var(--shadow-soft)] ring-1 ring-[var(--color-separator)] outline-none"
    >
      <div ref={innerRef} className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain rounded-[var(--radius-lg)] bg-[var(--color-bg)]">
        <div ref={contentRef}>{children}</div>
      </div>
    </div>,
    document.body,
  )
}
