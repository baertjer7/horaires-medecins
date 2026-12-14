import { render, screen } from '@testing-library/react'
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
  it('sans session, affiche la page de connexion', async () => {
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Connexion' })).toBeInTheDocument()
  })
})
