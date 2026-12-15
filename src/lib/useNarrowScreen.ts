import { useSyncExternalStore } from 'react'

/** Sous cette largeur (px), les tableaux deviennent des cartes empilées (même seuil que `sm:` de Tailwind). */
export const NARROW_QUERY = '(max-width: 639px)'

function subscribe(onChange: () => void) {
  if (typeof window.matchMedia !== 'function') return () => undefined
  const mq = window.matchMedia(NARROW_QUERY)
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}

const read = () => typeof window.matchMedia === 'function' && window.matchMedia(NARROW_QUERY).matches

/** Vrai sur téléphone (moins de 640 px). Faux quand `matchMedia` n'existe pas (tests : tableaux). */
export function useNarrowScreen(): boolean {
  return useSyncExternalStore(subscribe, read, () => false)
}
