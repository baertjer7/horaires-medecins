/** Largeur à partir de laquelle la barre d'onglets du bas devient latérale (`lg` de Tailwind). */
export const LG_WIDTH = 1024

/** Écran réellement utilisable : sans la barre d'onglets ni la zone sûre du bas sous lg. */
export function usableViewport() {
  const vv = window.visualViewport
  const width = document.documentElement.clientWidth
  const height = vv?.height ?? window.innerHeight
  if (width >= LG_WIDTH) return { width, height }
  // Hauteur réelle de la barre d'onglets (zone sûre comprise) ; `--safe-bottom` n'est qu'un `env(...)` non résolu.
  const nav = document.querySelector('[data-app-nav]')
  if (nav) return { width, height: height - nav.getBoundingClientRect().height }
  const css = getComputedStyle(document.documentElement)
  const px = (name: string) => parseFloat(css.getPropertyValue(name)) || 0
  return { width, height: height - px('--nav-height') - px('--safe-bottom') }
}

/** Haut de l'élément flottant le plus haut (barre des médecins mis en avant), `Infinity` s'il n'y en a pas. */
export function floatingBarTop(): number {
  let top = Infinity
  for (const el of document.querySelectorAll('[data-app-floating]')) {
    if (el.getClientRects().length === 0) continue
    top = Math.min(top, el.getBoundingClientRect().top)
  }
  return top
}
