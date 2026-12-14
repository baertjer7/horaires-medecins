import { render, screen } from '@testing-library/react'
import { afterEach } from 'vitest'
import App from './App'

vi.mock('./lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
    },
  },
}))
vi.mock('./lib/api/doctors', () => ({ getMyDoctor: vi.fn(), listDoctors: vi.fn() }))

describe('App', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('sans session, affiche la page de connexion', async () => {
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Connexion' })).toBeInTheDocument()
  })

  it('en production sans configuration Supabase, affiche un message clair', () => {
    vi.stubEnv('PROD', true)
    vi.stubEnv('VITE_SUPABASE_URL', '')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '')
    render(<App />)
    expect(screen.getByRole('heading', { name: 'Application mal configurée' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Connexion' })).not.toBeInTheDocument()
  })
})
