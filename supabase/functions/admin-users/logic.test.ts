import { describe, expect, it } from 'vitest'
import { ADMIN_ONLY, validateRequest } from './logic'

const create = {
  action: 'create',
  displayName: 'Jeanne Martin',
  shortName: 'Martin',
  color: '3',
  email: 'jeanne.martin@example.be',
  role: 'utilisateur',
  startDate: '2027-01-01',
  tempPassword: 'Abcdefgh2345',
}

describe('validateRequest', () => {
  it('accepte une création complète', () => {
    expect(validateRequest(create)).toEqual({ ok: true, req: create })
  })

  it('refuse un mot de passe provisoire de 6 caractères', () => {
    const r = validateRequest({ ...create, tempPassword: 'abc123' })
    expect(r.ok).toBe(false)
  })

  it('refuse le rôle superadmin', () => {
    const r = validateRequest({ ...create, role: 'superadmin' })
    expect(r.ok).toBe(false)
  })

  it('refuse un e-mail invalide', () => {
    expect(validateRequest({ ...create, email: 'pas-un-email' }).ok).toBe(false)
  })

  it('refuse une couleur hors palette et une date mal formée', () => {
    expect(validateRequest({ ...create, color: '17' }).ok).toBe(false)
    expect(validateRequest({ ...create, startDate: '01/01/2027' }).ok).toBe(false)
  })

  it('refuse un nom d’affichage vide ou trop long', () => {
    expect(validateRequest({ ...create, shortName: '  ' }).ok).toBe(false)
    expect(validateRequest({ ...create, shortName: 'x'.repeat(31) }).ok).toBe(false)
  })

  it('accepte un médecin extérieur sans e-mail ni mot de passe', () => {
    const body = {
      action: 'create_external',
      displayName: 'Paul Durand',
      shortName: 'Durand',
      color: '5',
      startDate: '2027-01-01',
    }
    expect(validateRequest(body)).toEqual({ ok: true, req: body })
  })

  it('remove_login exige une date de départ', () => {
    expect(validateRequest({ action: 'remove_login', doctorId: 'd1', endDate: '2027-03-31' }).ok).toBe(true)
    expect(validateRequest({ action: 'remove_login', doctorId: 'd1' }).ok).toBe(false)
  })

  it('reset_password applique la même règle de longueur', () => {
    expect(validateRequest({ action: 'reset_password', doctorId: 'd1', tempPassword: 'Abcdefgh' }).ok).toBe(true)
    expect(validateRequest({ action: 'reset_password', doctorId: 'd1', tempPassword: 'abc' }).ok).toBe(false)
  })

  it('action inconnue ou corps invalide → accès réservé aux admins', () => {
    expect(validateRequest({ action: 'delete_doctor', doctorId: 'd1' })).toEqual({ ok: false, error: ADMIN_ONLY })
    expect(validateRequest(null)).toEqual({ ok: false, error: ADMIN_ONLY })
    expect(ADMIN_ONLY).toBe('Accès réservé aux admins')
  })
})
