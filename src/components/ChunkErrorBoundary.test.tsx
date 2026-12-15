import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Suspense, lazy } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../i18n'
import ChunkErrorBoundary from './ChunkErrorBoundary'

const Broken = lazy(() => Promise.reject(new Error('Failed to fetch dynamically imported module')))

function renderBroken() {
  return render(
    <I18nProvider>
      <ChunkErrorBoundary>
        <Suspense fallback={<p>Chargement…</p>}>
          <Broken />
        </Suspense>
      </ChunkErrorBoundary>
    </I18nProvider>,
  )
}

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('ChunkErrorBoundary', () => {
  it('affiche un message et « Recharger » quand le chargement échoue', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const reload = vi.fn()
    vi.stubGlobal('location', { ...window.location, reload })
    renderBroken()
    expect(await screen.findByRole('alert')).toHaveTextContent('n’a pas pu être chargée')
    await userEvent.click(screen.getByRole('button', { name: 'Recharger' }))
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('en néerlandais : Herladen', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    localStorage.setItem('langue', 'nl')
    renderBroken()
    expect(await screen.findByRole('button', { name: 'Herladen' })).toBeInTheDocument()
  })
})
