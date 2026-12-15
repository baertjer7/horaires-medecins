/**
 * Mise en page fixe sur téléphone : Safari iOS ignore `user-scalable=no`, on bloque donc
 * aussi le pincement (gestes à deux doigts). Le double-tap est neutralisé en CSS
 * (`touch-action: pan-x pan-y`), sans retarder les touchers rapides. Le défilement à un doigt reste normal.
 */
export function blockZoom(target: Document = document): () => void {
  const stopGesture = (e: Event) => e.preventDefault()
  const stopPinch = (e: TouchEvent) => {
    if (e.touches.length > 1) e.preventDefault()
  }
  const opts = { passive: false } as const
  target.addEventListener('gesturestart', stopGesture, opts)
  target.addEventListener('gesturechange', stopGesture, opts)
  target.addEventListener('gestureend', stopGesture, opts)
  target.addEventListener('touchmove', stopPinch, opts)
  return () => {
    target.removeEventListener('gesturestart', stopGesture)
    target.removeEventListener('gesturechange', stopGesture)
    target.removeEventListener('gestureend', stopGesture)
    target.removeEventListener('touchmove', stopPinch)
  }
}
