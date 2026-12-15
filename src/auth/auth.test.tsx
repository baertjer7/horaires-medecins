import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Doctor } from '../domain/types'
import { I18nProvider } from '../i18n'
import AppRoutes from '../routes'
import { AuthProvider } from './AuthProvider'

const auth = vi.hoisted(() => ({
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
  updateUser: vi.fn(),
}))
const rpc = vi.hoisted(() => vi.fn())
const getMyDoctor = vi.hoisted(() => vi.fn())

vi.mock('../lib/supabase', () => ({ supabase: { auth, rpc } }))
vi.mock('../lib/api/doctors', () => ({ getMyDoctor, listDoctors: vi.fn() }))
// Ces tests portent sur la connexion et les rôles : la page Planning est remplacée par un repère.
vi.mock('../features/planning/PlanningPage', () => ({ default: () => <h1>Planning</h1> }))

const base = {
  id: 'd1',
  displayName: 'Jeanne Martin',
  shortName: 'Martin',
  color: '#3b5b8c',
  role: 'utilisateur' as const,
  isExternal: false, isOccasional: false,
  fixedDays: false,
  startDate: '2024-01-01',
  endDate: null,
  mustChangePassword: false,
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  )
}

function loggedIn(doctor: Partial<Omit<typeof base, 'role'>> & { role?: Doctor['role'] } = {}) {
  auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'u1' } } } })
  getMyDoctor.mockResolvedValue({ ...base, ...doctor })
}

beforeEach(() => {
  vi.clearAllMocks()
  auth.getSession.mockResolvedValue({ data: { session: null } })
  auth.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } })
  auth.signOut.mockResolvedValue({ error: null })
  getMyDoctor.mockResolvedValue(null)
})

describe('connexion', () => {
  it('mauvais identifiants → message en français', async () => {
    auth.signInWithPassword.mockResolvedValue({
      error: { message: 'Invalid login credentials' },
    })
    renderAt('/connexion')
    await userEvent.type(await screen.findByLabelText('E-mail'), 'a@b.be')
    await userEvent.type(screen.getByLabelText('Mot de passe'), 'faux')
    await userEvent.click(screen.getByRole('button', { name: 'Se connecter' }))
    expect(await screen.findByText('E-mail ou mot de passe incorrect')).toBeInTheDocument()
  })

  it('« FR | NL » sur la page de connexion : passe en néerlandais, messages compris', async () => {
    auth.signInWithPassword.mockResolvedValue({
      error: { message: 'Invalid login credentials' },
    })
    render(
      <I18nProvider>
        <MemoryRouter initialEntries={['/connexion']}>
          <AuthProvider>
            <AppRoutes />
          </AuthProvider>
        </MemoryRouter>
      </I18nProvider>,
    )
    await userEvent.click(await screen.findByRole('button', { name: 'NL — Nederlands' }))
    expect(screen.getByRole('heading', { name: 'Aanmelden' })).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('E-mailadres'), 'a@b.be')
    await userEvent.type(screen.getByLabelText('Wachtwoord'), 'fout')
    await userEvent.click(screen.getByRole('button', { name: 'Aanmelden' }))
    expect(await screen.findByText('E-mailadres of wachtwoord onjuist')).toBeInTheDocument()
    expect(localStorage.getItem('langue')).toBe('nl')
  })

  it('le message d’erreur suit le changement de langue, détail compris', async () => {
    auth.signInWithPassword.mockResolvedValue({ error: { message: 'boom' } })
    render(
      <I18nProvider>
        <MemoryRouter initialEntries={['/connexion']}>
          <AuthProvider>
            <AppRoutes />
          </AuthProvider>
        </MemoryRouter>
      </I18nProvider>,
    )
    await userEvent.type(await screen.findByLabelText('E-mail'), 'a@b.be')
    await userEvent.type(screen.getByLabelText('Mot de passe'), 'x')
    await userEvent.click(screen.getByRole('button', { name: 'Se connecter' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/Connexion impossible.*\(détail : boom\)/)
    await userEvent.click(screen.getByRole('button', { name: 'NL — Nederlands' }))
    expect(screen.getByRole('alert')).toHaveTextContent(/Aanmelden is momenteel niet mogelijk.*\(detail: boom\)/)
  })

  it('autre erreur → message générique', async () => {
    auth.signInWithPassword.mockResolvedValue({ error: { message: 'boom' } })
    renderAt('/connexion')
    await userEvent.type(await screen.findByLabelText('E-mail'), 'a@b.be')
    await userEvent.type(screen.getByLabelText('Mot de passe'), 'x')
    await userEvent.click(screen.getByRole('button', { name: 'Se connecter' }))
    expect(await screen.findByText(/Connexion impossible/)).toBeInTheDocument()
  })

  it('succès → redirige vers le planning', async () => {
    auth.signInWithPassword.mockImplementation(async () => {
      loggedIn()
      return { error: null }
    })
    renderAt('/connexion')
    await userEvent.type(await screen.findByLabelText('E-mail'), 'a@b.be')
    await userEvent.type(screen.getByLabelText('Mot de passe'), 'bon')
    await userEvent.click(screen.getByRole('button', { name: 'Se connecter' }))
    expect(await screen.findByRole('heading', { name: 'Planning' })).toBeInTheDocument()
  })

  it('sans session, une page protégée renvoie vers la connexion', async () => {
    renderAt('/planning')
    expect(await screen.findByRole('button', { name: 'Se connecter' })).toBeInTheDocument()
  })
})

describe('mot de passe à changer', () => {
  it('mustChangePassword → redirection vers /mot-de-passe', async () => {
    loggedIn({ mustChangePassword: true })
    renderAt('/planning')
    expect(await screen.findByRole('heading', { name: 'Nouveau mot de passe' })).toBeInTheDocument()
  })

  it('change le mot de passe puis marque comme changé', async () => {
    loggedIn({ mustChangePassword: true })
    auth.updateUser.mockResolvedValue({ error: null })
    rpc.mockImplementation(async () => {
      getMyDoctor.mockResolvedValue({ ...base, mustChangePassword: false })
      return { error: null }
    })
    renderAt('/mot-de-passe')
    await userEvent.type(await screen.findByLabelText('Nouveau mot de passe'), 'secret-12345')
    await userEvent.type(screen.getByLabelText('Confirmer le mot de passe'), 'secret-12345')
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(auth.updateUser).toHaveBeenCalledWith({ password: 'secret-12345' }))
    expect(rpc).toHaveBeenCalledWith('mark_password_changed')
    expect(await screen.findByRole('heading', { name: 'Planning' })).toBeInTheDocument()
  })

  it('refuse deux mots de passe différents', async () => {
    loggedIn({ mustChangePassword: true })
    renderAt('/mot-de-passe')
    await userEvent.type(await screen.findByLabelText('Nouveau mot de passe'), 'secret-12345')
    await userEvent.type(screen.getByLabelText('Confirmer le mot de passe'), 'autre-chose-1')
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(await screen.findByText('Les deux mots de passe ne correspondent pas')).toBeInTheDocument()
    expect(auth.updateUser).not.toHaveBeenCalled()
  })
})

describe('rôles', () => {
  it('un utilisateur qui ouvre /statistiques est redirigé vers /planning', async () => {
    loggedIn()
    renderAt('/statistiques')
    expect(await screen.findByRole('heading', { name: 'Planning' })).toBeInTheDocument()
  })

  it('un utilisateur qui ouvre /gestion/statistiques est redirigé vers /planning', async () => {
    loggedIn()
    renderAt('/gestion/statistiques')
    expect(await screen.findByRole('heading', { name: 'Planning' })).toBeInTheDocument()
  })

  it("un admin accède à /gestion/statistiques et voit l'onglet Gestion", async () => {
    loggedIn({ role: 'admin1' })
    renderAt('/gestion/statistiques')
    expect(await screen.findByRole('heading', { name: 'Statistiques' })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /Gestion/ }).length).toBeGreaterThan(0)
  })

  it("un utilisateur ne voit pas l'onglet Gestion", async () => {
    loggedIn()
    renderAt('/planning')
    await screen.findByRole('heading', { name: 'Planning' })
    expect(screen.queryByRole('link', { name: /Gestion/ })).not.toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /Échanges/ }).length).toBeGreaterThan(0)
  })
})
