import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminDoctor } from '../../lib/api/doctors'
import DoctorsPage from './DoctorsPage'

const api = vi.hoisted(() => ({
  listDoctorsForAdmin: vi.fn(),
  createDoctor: vi.fn(),
  createExternal: vi.fn(),
  removeLogin: vi.fn(),
  resetPassword: vi.fn(),
  updateDoctor: vi.fn(),
}))
vi.mock('../../lib/api/doctors', () => api)
vi.mock('../../domain/doctors', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../domain/doctors')>()),
  generateTempPassword: () => 'Xk7pQm3rTw9z',
}))

function doctor(over: Partial<AdminDoctor>): AdminDoctor {
  return {
    id: 'd1',
    displayName: 'Jeanne Martin',
    shortName: 'Martin',
    color: '1',
    role: 'utilisateur',
    isExternal: false,
    fixedDays: false,
    startDate: '2024-01-01',
    endDate: null,
    email: 'jeanne@example.be',
    hasLogin: true,
    ...over,
  }
}

const doctors = [
  doctor({}),
  doctor({ id: 'd2', displayName: 'Paul Durand', shortName: 'Durand', color: '2', isExternal: true, email: null, hasLogin: false }),
  doctor({ id: 'd3', displayName: 'Anne Leroy', shortName: 'Leroy', color: '3', endDate: '2020-06-30', hasLogin: false }),
]

function renderPage() {
  return render(
    <MemoryRouter>
      <DoctorsPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  api.listDoctorsForAdmin.mockResolvedValue(doctors)
  api.createDoctor.mockResolvedValue('d9')
  api.removeLogin.mockResolvedValue(undefined)
})

describe('DoctorsPage', () => {
  it('liste actifs, extérieurs et partis', async () => {
    renderPage()
    const actifs = await screen.findByRole('region', { name: 'Actifs' })
    expect(within(actifs).getByText('Jeanne Martin')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Extérieurs' })).getByText('Paul Durand')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Partis' })).getByText('Anne Leroy')).toBeInTheDocument()
  })

  it('affiche le mot de passe provisoire après création', async () => {
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Nouveau médecin' }))
    await userEvent.type(screen.getByLabelText('Prénom'), 'Luc')
    await userEvent.type(screen.getByLabelText('Nom'), 'Bernard')
    expect(screen.getByLabelText('Nom dans la grille')).toHaveValue('Bernard')
    await userEvent.type(screen.getByLabelText('E-mail'), 'luc@example.be')
    await userEvent.click(screen.getByRole('button', { name: 'Créer' }))
    await waitFor(() => expect(api.createDoctor).toHaveBeenCalled())
    expect(api.createDoctor.mock.calls[0][0]).toMatchObject({
      displayName: 'Luc Bernard',
      shortName: 'Bernard',
      email: 'luc@example.be',
      role: 'utilisateur',
      color: '3', // 1 et 2 pris par des actifs ; 3 libéré par un parti
      tempPassword: 'Xk7pQm3rTw9z',
    })
    expect(await screen.findByText('Xk7pQm3rTw9z')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copier' })).toBeInTheDocument()
  })

  it('refuse un nom de grille déjà utilisé', async () => {
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Nouveau médecin' }))
    await userEvent.type(screen.getByLabelText('Prénom'), 'Marc')
    await userEvent.type(screen.getByLabelText('Nom'), 'Martin')
    await userEvent.type(screen.getByLabelText('E-mail'), 'marc@example.be')
    await userEvent.click(screen.getByRole('button', { name: 'Créer' }))
    expect(await screen.findByText('Ce nom est déjà utilisé, ajoutez une initiale')).toBeInTheDocument()
    expect(api.createDoctor).not.toHaveBeenCalled()
  })

  it('« Supprimer le login » demande une confirmation et transmet la date choisie', async () => {
    renderPage()
    const actifs = await screen.findByRole('region', { name: 'Actifs' })
    await userEvent.click(within(actifs).getByText('Jeanne Martin'))
    await userEvent.click(screen.getByRole('button', { name: 'Supprimer le login' }))
    expect(api.removeLogin).not.toHaveBeenCalled()
    const dialog = screen.getByRole('alertdialog')
    const date = within(dialog).getByLabelText('Date de départ')
    await userEvent.clear(date)
    await userEvent.type(date, '2027-03-31')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirmer la suppression' }))
    await waitFor(() => expect(api.removeLogin).toHaveBeenCalledWith('d1', '2027-03-31'))
  })
})
