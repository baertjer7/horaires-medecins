import '@testing-library/jest-dom/vitest'
import { beforeEach } from 'vitest'

// Les tests tournent en français : aucun choix de langue mémorisé d'un test à l'autre.
beforeEach(() => {
  if (typeof localStorage !== 'undefined') localStorage.clear()
  if (typeof document !== 'undefined') document.documentElement.lang = 'fr'
})
