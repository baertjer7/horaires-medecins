import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDoctor, removeLogin, updateDoctor } from './doctors'

const invoke = vi.hoisted(() => vi.fn())
const eq = vi.hoisted(() => vi.fn())
vi.mock('../supabase', () => ({
  supabase: {
    functions: { invoke },
    from: () => ({ update: () => ({ eq }) }),
  },
}))

const httpError = (status: number, body: unknown) => ({
  data: null,
  error: { context: new Response(JSON.stringify(body), { status }) },
})

const newDoctor = {
  displayName: 'Luc Bernard', shortName: 'Bernard', color: '3', startDate: '2027-01-01',
  email: 'luc@example.be', role: 'utilisateur' as const, tempPassword: 'Xk7pQm3rTw9z',
}

beforeEach(() => vi.clearAllMocks())

describe('appels à admin-users', () => {
  it('envoie action et champs, renvoie doctorId', async () => {
    invoke.mockResolvedValue({ data: { doctorId: 'd9' }, error: null })
    await expect(createDoctor(newDoctor)).resolves.toBe('d9')
    expect(invoke).toHaveBeenCalledWith('admin-users', { body: { action: 'create', ...newDoctor } })
  })

  it('403 → « Accès réservé aux admins »', async () => {
    invoke.mockResolvedValue(httpError(403, { error: 'Forbidden' }))
    await expect(removeLogin('d1', '2027-03-31')).rejects.toThrow('Accès réservé aux admins')
  })

  it('403 « propre compte » → message relayé tel quel', async () => {
    invoke.mockResolvedValue(httpError(403, { error: 'Vous ne pouvez pas modifier votre propre compte ainsi' }))
    await expect(removeLogin('d0', '2027-03-31')).rejects.toThrow('Vous ne pouvez pas modifier votre propre compte ainsi')
  })

  it('autre erreur → message renvoyé par la fonction', async () => {
    invoke.mockResolvedValue(httpError(409, { error: 'Ce nom est déjà utilisé, ajoutez une initiale' }))
    await expect(createDoctor(newDoctor)).rejects.toThrow('Ce nom est déjà utilisé, ajoutez une initiale')
  })
})

describe('updateDoctor', () => {
  it('conflit d’unicité → message sur le nom', async () => {
    eq.mockResolvedValue({ error: { code: '23505' } })
    await expect(
      updateDoctor('d1', { displayName: 'A B', shortName: 'B', color: '1', role: 'utilisateur', fixedDays: true }),
    ).rejects.toThrow('Ce nom est déjà utilisé, ajoutez une initiale')
  })
})
