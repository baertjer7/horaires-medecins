import { describe, expect, it } from 'vitest'
import {
  ADMIN_ONLY,
  deleteDoctorError,
  HAS_HISTORY,
  rejectionStatus,
  SELF_FORBIDDEN,
  selfActionError,
  validateRequest,
} from './logic'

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

  it('accepte la couleur 20, refuse une couleur hors palette et une date mal formée', () => {
    expect(validateRequest({ ...create, color: '20' }).ok).toBe(true)
    expect(validateRequest({ ...create, color: '21' }).ok).toBe(false)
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

  it('delete_doctor : exige un médecin', () => {
    expect(validateRequest({ action: 'delete_doctor', doctorId: 'd1' })).toEqual({
      ok: true,
      req: { action: 'delete_doctor', doctorId: 'd1' },
    })
    expect(validateRequest({ action: 'delete_doctor' })).toEqual({ ok: false, error: 'Médecin manquant' })
    expect(validateRequest({ action: 'delete_doctor', doctorId: '  ' }).ok).toBe(false)
  })

  it('action inconnue ou corps invalide → accès réservé aux admins', () => {
    expect(validateRequest({ action: 'drop_database', doctorId: 'd1' })).toEqual({ ok: false, error: ADMIN_ONLY })
    expect(validateRequest(null)).toEqual({ ok: false, error: ADMIN_ONLY })
    expect(ADMIN_ONLY).toBe('Accès réservé aux admins')
  })
})

describe('rejectionStatus', () => {
  it('403 pour une action non reconnue, 400 pour un champ invalide', () => {
    expect(rejectionStatus(ADMIN_ONLY)).toBe(403)
    expect(rejectionStatus('E-mail invalide')).toBe(400)
  })
})

describe('selfActionError', () => {
  it('un admin ne peut pas supprimer son propre login', () => {
    const req = { action: 'remove_login' as const, doctorId: 'd0', endDate: '2027-03-31' }
    expect(selfActionError(req, 'd0')).toBe(SELF_FORBIDDEN)
    expect(SELF_FORBIDDEN).toBe('Vous ne pouvez pas modifier votre propre compte ainsi')
    expect(selfActionError(req, 'd1')).toBeNull()
  })

  it('les autres actions ne sont pas concernées', () => {
    expect(selfActionError({ action: 'reset_password', doctorId: 'd0', tempPassword: 'Abcdefgh' }, 'd0')).toBeNull()
  })
})

describe('suppression définitive', () => {
  it('un admin ne peut pas se supprimer lui-même', () => {
    const req = { action: 'delete_doctor' as const, doctorId: 'd0' }
    expect(selfActionError(req, 'd0')).toBe(SELF_FORBIDDEN)
    expect(selfActionError(req, 'd1')).toBeNull()
  })

  it('les erreurs de la fonction SQL deviennent des messages français', () => {
    expect(deleteDoctorError('historique')).toEqual({ status: 409, error: HAS_HISTORY })
    expect(HAS_HISTORY).toBe('Ce médecin a un historique : utilisez « Marquer comme parti » ou « Supprimer le login ».')
    expect(deleteDoctorError('soi_meme')).toEqual({ status: 403, error: SELF_FORBIDDEN })
    expect(deleteDoctorError('inconnu').status).toBe(404)
    expect(deleteDoctorError('Réservé aux admins')).toEqual({ status: 403, error: ADMIN_ONLY })
    expect(deleteDoctorError('boom').status).toBe(500)
  })
})
