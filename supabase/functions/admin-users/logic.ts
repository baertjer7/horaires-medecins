// Validation pure des requêtes de la fonction admin-users.
// Aucune dépendance Deno : importable par Vitest et par index.ts.

export const ADMIN_ONLY = 'Accès réservé aux admins'
export const NAME_TAKEN = 'Ce nom est déjà utilisé, ajoutez une initiale'
export const SELF_FORBIDDEN = 'Vous ne pouvez pas modifier votre propre compte ainsi'
export const HAS_HISTORY =
  'Ce médecin a un historique : utilisez « Marquer comme parti » ou « Supprimer le login ».'
export const LOGIN_NOT_DELETED =
  'Le médecin a été supprimé, mais son login n’a pas pu l’être : supprimez-le dans Supabase (Authentication > Users).'

export const ROLES = ['utilisateur', 'admin1', 'admin2'] as const
export type Role = (typeof ROLES)[number]

export const MIN_PASSWORD_LENGTH = 8

interface Identity {
  displayName: string
  shortName: string
  color: string
  startDate: string
}

export type AdminRequest =
  | ({ action: 'create'; email: string; role: Role; tempPassword: string } & Identity)
  | ({ action: 'create_external' } & Identity)
  | { action: 'remove_login'; doctorId: string; endDate: string }
  | { action: 'reset_password'; doctorId: string; tempPassword: string }
  | { action: 'delete_doctor'; doctorId: string }

export type Validation = { ok: true; req: AdminRequest } | { ok: false; error: string }

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

type Body = Record<string, unknown>

function str(b: Body, key: string): string | null {
  const v = b[key]
  return typeof v === 'string' && v.trim() !== '' ? v : null
}

function isDate(v: string | null): v is string {
  return v !== null && ISO_DATE.test(v) && !Number.isNaN(Date.parse(v))
}

function checkPassword(p: string | null): string | null {
  return p !== null && p.length >= MIN_PASSWORD_LENGTH
    ? null
    : `Le mot de passe provisoire doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères`
}

function identity(b: Body): Identity | string {
  const displayName = str(b, 'displayName')
  const shortName = str(b, 'shortName')
  const color = str(b, 'color')
  const startDate = str(b, 'startDate')
  if (!displayName) return 'Nom manquant'
  if (!shortName || shortName.trim().length > 30) return 'Nom dans la grille manquant ou trop long (30 caractères maximum)'
  if (!color || !/^(?:[1-9]|1[0-9]|20)$/.test(color)) return 'Couleur invalide'
  if (!isDate(startDate)) return "Date d'arrivée invalide"
  return { displayName, shortName, color, startDate }
}

export function validateRequest(body: unknown): Validation {
  if (typeof body !== 'object' || body === null) return { ok: false, error: ADMIN_ONLY }
  const b = body as Body
  const fail = (error: string): Validation => ({ ok: false, error })

  switch (b.action) {
    case 'create': {
      const id = identity(b)
      if (typeof id === 'string') return fail(id)
      const email = str(b, 'email')
      if (!email || !EMAIL.test(email)) return fail('E-mail invalide')
      const role = b.role
      if (!ROLES.includes(role as Role)) return fail('Rôle invalide')
      const tempPassword = str(b, 'tempPassword')
      const pwError = checkPassword(tempPassword)
      if (pwError) return fail(pwError)
      return { ok: true, req: { action: 'create', ...id, email, role: role as Role, tempPassword: tempPassword! } }
    }
    case 'create_external': {
      const id = identity(b)
      if (typeof id === 'string') return fail(id)
      return { ok: true, req: { action: 'create_external', ...id } }
    }
    case 'remove_login': {
      const doctorId = str(b, 'doctorId')
      const endDate = str(b, 'endDate')
      if (!doctorId) return fail('Médecin manquant')
      if (!isDate(endDate)) return fail('Date de départ invalide')
      return { ok: true, req: { action: 'remove_login', doctorId, endDate } }
    }
    case 'reset_password': {
      const doctorId = str(b, 'doctorId')
      const tempPassword = str(b, 'tempPassword')
      if (!doctorId) return fail('Médecin manquant')
      const pwError = checkPassword(tempPassword)
      if (pwError) return fail(pwError)
      return { ok: true, req: { action: 'reset_password', doctorId, tempPassword: tempPassword! } }
    }
    case 'delete_doctor': {
      const doctorId = str(b, 'doctorId')
      if (!doctorId) return fail('Médecin manquant')
      return { ok: true, req: { action: 'delete_doctor', doctorId } }
    }
    default:
      return fail(ADMIN_ONLY)
  }
}

/** Statut HTTP d'un refus de validation : 403 pour une action non reconnue, 400 sinon. */
export function rejectionStatus(error: string): 400 | 403 {
  return error === ADMIN_ONLY ? 403 : 400
}

export function isAdminRole(role: unknown): boolean {
  return role === 'admin1' || role === 'admin2'
}

/** Un admin ne supprime pas son propre login (il se couperait l'accès). */
export function selfActionError(req: AdminRequest, callerDoctorId: string): string | null {
  return (req.action === 'remove_login' || req.action === 'delete_doctor') && req.doctorId === callerDoctorId
    ? SELF_FORBIDDEN
    : null
}

/** Erreur de la fonction SQL delete_doctor → statut HTTP et message pour l'appelant. */
export function deleteDoctorError(message: string): { status: 403 | 404 | 409 | 500; error: string } {
  if (message.includes('historique')) return { status: 409, error: HAS_HISTORY }
  if (message.includes('soi_meme')) return { status: 403, error: SELF_FORBIDDEN }
  if (message.includes('inconnu')) return { status: 404, error: 'Médecin introuvable' }
  if (message.includes('Réservé aux admins')) return { status: 403, error: ADMIN_ONLY }
  return { status: 500, error: 'Suppression impossible' }
}
