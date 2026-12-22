import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { LocalizedError, translate } from '../../i18n'
import { adminUsersMessage, createDoctor, removeLogin, updateDoctor } from './doctors'

const invoke = vi.hoisted(() => vi.fn())
const eq = vi.hoisted(() => vi.fn())
const select = vi.hoisted(() => vi.fn())
const update = vi.hoisted(() => vi.fn())
vi.mock('../supabase', () => ({
  supabase: {
    functions: { invoke },
    from: () => ({ update: (...u: unknown[]) => { update(...u); return { eq: (...a: unknown[]) => { eq(...a); return { select } } } } }),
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
    select.mockResolvedValue({ data: null, error: { code: '23505' } })
    await expect(
      updateDoctor('d1', { displayName: 'A B', shortName: 'B', color: '1', role: 'utilisateur', fixedDays: true, isOccasional: false, monthlyShifts: null }),
    ).rejects.toThrow('Ce nom est déjà utilisé, ajoutez une initiale')
  })

  it('aucune ligne modifiée (refus silencieux) → erreur « non enregistré »', async () => {
    select.mockResolvedValue({ data: [], error: null })
    const err = await updateDoctor('d1', { displayName: 'A B', shortName: 'B', color: '1', role: 'utilisateur', fixedDays: false, isOccasional: false, monthlyShifts: null }).catch((e: unknown) => e)
    expect((err as LocalizedError).key).toBe('doctors.error.notSaved')
  })

  it('une ligne modifiée → succès', async () => {
    select.mockResolvedValue({ data: [{ id: 'd1' }], error: null })
    await expect(
      updateDoctor('d1', { displayName: 'A B', shortName: 'B', color: '1', role: 'utilisateur', fixedDays: false, isOccasional: false, monthlyShifts: null }),
    ).resolves.toBeUndefined()
    expect(eq).toHaveBeenCalledWith('id', 'd1')
  })

  it('enregistre is_occasional et ne touche jamais is_external', async () => {
    select.mockResolvedValue({ data: [{ id: 'd1' }], error: null })
    const base = { displayName: 'A B', shortName: 'B', color: '1', role: 'utilisateur' as const, fixedDays: false, monthlyShifts: 7 }
    await updateDoctor('d1', { ...base, isOccasional: true })
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ is_occasional: true, monthly_shifts: 7 }))
    await updateDoctor('d1', { ...base, isOccasional: false })
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ is_occasional: false }))
    expect(update.mock.calls.at(-1)![0]).not.toHaveProperty('is_external')
  })
})

describe('messages de admin-users traduits côté client', () => {
  it('un message connu devient une erreur à clé, traduite en NL', async () => {
    invoke.mockResolvedValue(httpError(409, { error: 'Ce nom est déjà utilisé, ajoutez une initiale' }))
    const err = await createDoctor(newDoctor).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(LocalizedError)
    expect((err as LocalizedError).key).toBe('doctors.error.nameTaken')
    expect((err as LocalizedError).message).toBe('Ce nom est déjà utilisé, ajoutez une initiale')
    expect(translate('nl', (err as LocalizedError).key)).toBe('Deze naam is al in gebruik, voeg een initiaal toe')
  })

  it('les paramètres sont extraits (longueur du mot de passe, e-mail)', () => {
    expect(adminUsersMessage('Le mot de passe provisoire doit contenir au moins 8 caractères')).toEqual({
      key: 'doctors.error.passwordTooShort', params: { n: 8 },
    })
    expect(adminUsersMessage('Création impossible ; le login a@b.be a été créé sans fiche et doit être supprimé dans Supabase')).toEqual({
      key: 'doctors.error.loginWithoutRecord', params: { email: 'a@b.be' },
    })
  })

  it('un message inconnu donne le message générique', () => {
    expect(adminUsersMessage('Something else').key).toBe('doctors.error.generic')
  })

  it('chaque message de la fonction a une traduction dédiée', () => {
    const root = resolve(__dirname, '../../../supabase/functions/admin-users')
    const source = ['logic.ts', 'index.ts'].map((f) => readFileSync(resolve(root, f), 'utf8')).join('\n')
    const found = new Set<string>()
    for (const m of source.matchAll(/(?:error:|fail\(|return |HAS_HISTORY =|LOGIN_NOT_DELETED =|ADMIN_ONLY =|NAME_TAKEN =|SELF_FORBIDDEN =)\s*(['"`])((?:(?!\1)[^\n])+)\1/g)) {
      if (/[éèàêç]|[A-Z][a-z]+ [a-z]/.test(m[2]) && !/^\d/.test(m[2])) found.add(m[2].replace(/\$\{MIN_PASSWORD_LENGTH\}/g, '8').replace(/\$\{req\.email\}/g, 'a@b.be'))
    }
    expect(found.size).toBeGreaterThan(15)
    for (const text of found) expect(adminUsersMessage(text).key, text).not.toBe('doctors.error.generic')
  })
})
