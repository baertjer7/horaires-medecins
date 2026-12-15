/**
 * Mise en page fixe sur téléphone : Safari iOS ignore `user-scalable=no`. On bloque donc le
 * pincement dès que le deuxième doigt se pose (touchstart), puis pendant le mouvement : une fois
 * le geste commencé, iOS ne laisse plus l'annuler. Les événements « gesture* » propres à Safari
 * sont aussi annulés. Le double-tap est neutralisé en CSS (`touch-action: pan-x pan-y`).
 * Le défilement à un doigt reste normal.
 */
export function blockZoom(target: Document = document): () => void {
  const stopGesture = (e: Event) => e.preventDefault()
  const stopMultiTouch = (e: TouchEvent) => {
    const scale = (e as TouchEvent & { scale?: number }).scale
    if (e.touches.length > 1 || (scale !== undefined && scale !== 1)) e.preventDefault()
  }
  const opts = { passive: false, capture: true } as const
  const events: [string, EventListener][] = [
    ['gesturestart', stopGesture],
    ['gesturechange', stopGesture],
    ['gestureend', stopGesture],
    ['touchstart', stopMultiTouch as EventListener],
    ['touchmove', stopMultiTouch as EventListener],
  ]
  for (const [type, fn] of events) target.addEventListener(type, fn, opts)
  return () => {
    for (const [type, fn] of events) target.removeEventListener(type, fn, { capture: true })
  }
}
