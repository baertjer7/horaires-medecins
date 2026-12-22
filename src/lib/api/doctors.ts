import { ADMIN_ONLY, NAME_TAKEN, SELF_FORBIDDEN } from '../../domain/doctors'
import type { Doctor } from '../../domain/types'
import { LocalizedError } from '../../i18n'
import type { Message, MessageKey } from '../../i18n'
import { supabase } from '../supabase'

export type MyDoctor = Doctor & { mustChangePassword: boolean }

interface DoctorRow {
  id: string
  display_name: string
  short_name: string
  color: string
  role: Doctor['role']
  is_external: boolean
  is_occasional: boolean
  fixed_days: boolean
  monthly_shifts?: number | string | null
  start_date: string
  end_date: string | null
  must_change_password?: boolean
  email?: string | null
  user_id?: string | null
}

const COLUMNS = 'id, display_name, short_name, color, role, is_external, is_occasional, fixed_days, monthly_shifts, start_date, end_date'

function toDoctor(r: DoctorRow): Doctor {
  return {
    id: r.id,
    displayName: r.display_name,
    shortName: r.short_name,
    color: r.color,
    role: r.role,
    isExternal: r.is_external,
    isOccasional: r.is_occasional,
    fixedDays: r.fixed_days,
    monthlyShifts: r.monthly_shifts == null ? null : Number(r.monthly_shifts),
    startDate: r.start_date,
    endDate: r.end_date,
  }
}

export async function getMyDoctor(): Promise<MyDoctor | null> {
  const { data: userData } = await supabase.auth.getUser()
  const userId = userData.user?.id
  if (!userId) return null
  const { data, error } = await supabase
    .from('doctors')
    .select(`${COLUMNS}, must_change_password`)
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  const row = data as DoctorRow
  return { ...toDoctor(row), mustChangePassword: row.must_change_password ?? false }
}

export async function listDoctors(): Promise<Doctor[]> {
  // user_id sert seulement à savoir si le médecin a un login (échanges) ; l'identifiant n'est pas conservé.
  const { data, error } = await supabase.from('doctors').select(`${COLUMNS}, user_id`).order('short_name')
  if (error) throw error
  return (data as DoctorRow[]).map((r) => ({ ...toDoctor(r), hasLogin: r.user_id != null }))
}

// ─────────────────────────────────────────────────────────────── Gestion (admins)

export type AdminDoctor = Doctor & { email: string | null; hasLogin: boolean }

/** Messages français de la fonction `admin-users` (inchangés côté serveur) → clé traduite côté client. */
const ADMIN_USERS_ERRORS: Record<string, MessageKey> = {
  [NAME_TAKEN]: 'doctors.error.nameTaken',
  [ADMIN_ONLY]: 'doctors.error.adminOnly',
  [SELF_FORBIDDEN]: 'doctors.error.selfForbidden',
  'Ce médecin a un historique : utilisez « Marquer comme parti » ou « Supprimer le login ».': 'doctors.error.hasHistory',
  'Le médecin a été supprimé, mais son login n’a pas pu l’être : supprimez-le dans Supabase (Authentication > Users).':
    'doctors.error.loginNotDeleted',
  'Nom manquant': 'doctors.error.nameMissing',
  'Nom dans la grille manquant ou trop long (30 caractères maximum)': 'doctors.error.shortNameInvalid',
  'Couleur invalide': 'doctors.error.colorInvalid',
  "Date d'arrivée invalide": 'doctors.error.startDateInvalid',
  'E-mail invalide': 'doctors.error.emailInvalid',
  'Rôle invalide': 'doctors.error.roleInvalid',
  'Médecin manquant': 'doctors.error.doctorMissing',
  'Date de départ invalide': 'doctors.error.endDateInvalid',
  'Impossible de créer le login (e-mail déjà utilisé ?)': 'doctors.error.loginCreateFailed',
  'Création impossible': 'doctors.error.createFailed',
  'Médecin introuvable': 'doctors.error.notFound',
  'Enregistrement de la date de départ impossible': 'doctors.error.endDateSaveFailed',
  'Suppression du login impossible': 'doctors.error.loginRemoveFailed',
  'Suppression impossible': 'doctors.error.deleteFailed',
  "Ce médecin n'a pas de login": 'doctors.error.noLogin',
  'Réinitialisation impossible': 'doctors.error.resetFailed',
}

/** Message traduisible d'une erreur de `admin-users` ; un message inconnu donne le message générique. */
export function adminUsersMessage(message: string): Message {
  if (Object.hasOwn(ADMIN_USERS_ERRORS, message)) return { key: ADMIN_USERS_ERRORS[message] }
  const tooShort = /^Le mot de passe provisoire doit contenir au moins (\d+) caractères$/.exec(message)
  if (tooShort) return { key: 'doctors.error.passwordTooShort', params: { n: Number(tooShort[1]) } }
  const orphan = /^Création impossible ; le login (.+) a été créé sans fiche et doit être supprimé dans Supabase$/.exec(message)
  if (orphan) return { key: 'doctors.error.loginWithoutRecord', params: { email: orphan[1] } }
  return { key: 'doctors.error.generic' }
}

const genericError = () => new LocalizedError('doctors.error.generic')

export async function listDoctorsForAdmin(): Promise<AdminDoctor[]> {
  const { data, error } = await supabase
    .from('doctors')
    .select(`${COLUMNS}, email, user_id`)
    .order('short_name')
  if (error) throw error
  return (data as DoctorRow[]).map((r) => ({
    ...toDoctor(r),
    email: r.email ?? null,
    hasLogin: r.user_id != null,
  }))
}

interface NewDoctorBase {
  displayName: string
  shortName: string
  color: string
  startDate: string
}

export interface NewDoctor extends NewDoctorBase {
  email: string
  role: Doctor['role']
  tempPassword: string
}

/** Appelle l'Edge Function admin-users ; ses erreurs (messages français du serveur) deviennent des erreurs traduisibles. */
async function invokeAdminUsers<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('admin-users', { body })
  if (!error) return data as T
  const response = (error as { context?: unknown }).context
  let message: string | null = null
  if (response instanceof Response) {
    const payload = (await response.json().catch(() => null)) as { error?: unknown } | null
    const bodyError = typeof payload?.error === 'string' ? payload.error : null
    if (response.status === 403) message = bodyError === SELF_FORBIDDEN ? SELF_FORBIDDEN : ADMIN_ONLY
    else if (bodyError) message = bodyError
  }
  const { key, params } = adminUsersMessage(message ?? '')
  throw new LocalizedError(key, params)
}

/** Crée le login et la fiche ; renvoie l'id du médecin. */
export async function createDoctor(d: NewDoctor): Promise<string> {
  const r = await invokeAdminUsers<{ doctorId: string }>({ action: 'create', ...d })
  return r.doctorId
}

/** Médecin extérieur : fiche sans login. */
export async function createExternal(d: NewDoctorBase): Promise<string> {
  const r = await invokeAdminUsers<{ doctorId: string }>({ action: 'create_external', ...d })
  return r.doctorId
}

/** Supprime le login et fixe la date de départ ; la fiche et l'historique restent. */
export async function removeLogin(doctorId: string, endDate: string): Promise<void> {
  await invokeAdminUsers({ action: 'remove_login', doctorId, endDate })
}

/** Supprime définitivement un médecin sans historique (et son login) ; refusé sinon. */
export async function deleteDoctor(doctorId: string): Promise<void> {
  await invokeAdminUsers({ action: 'delete_doctor', doctorId })
}

export async function resetPassword(doctorId: string, tempPassword: string): Promise<void> {
  await invokeAdminUsers({ action: 'reset_password', doctorId, tempPassword })
}

export interface DoctorUpdate {
  displayName: string
  shortName: string
  color: string
  role: Doctor['role']
  fixedDays: boolean
  /** Médecin occasionnel : avec login, hors statistiques. is_external n'est jamais modifié ici. */
  isOccasional: boolean
  /** Gardes prévues par mois ; `null` : non renseigné. */
  monthlyShifts: number | null
}

/** Mise à jour directe (RLS : admins seulement). */
export async function updateDoctor(id: string, u: DoctorUpdate): Promise<void> {
  const { data, error } = await supabase
    .from('doctors')
    .update({
      display_name: u.displayName,
      short_name: u.shortName.trim(),
      color: u.color,
      role: u.role,
      fixed_days: u.fixedDays,
      is_occasional: u.isOccasional,
      monthly_shifts: u.monthlyShifts,
    })
    .eq('id', id)
    .select('id')
  if (error) throw error.code === '23505' ? new LocalizedError('doctors.error.nameTaken') : genericError()
  // RLS : une mise à jour refusée ne renvoie pas d'erreur, seulement aucune ligne.
  if (!data || data.length === 0) throw new LocalizedError('doctors.error.notSaved')
}

/** Départ d'un médecin sans login (extérieur) : simple date de fin (RLS admin). */
export async function markDeparted(id: string, endDate: string): Promise<void> {
  const { error } = await supabase.from('doctors').update({ end_date: endDate }).eq('id', id)
  if (error) throw genericError()
}

/** Médecins avec l'identifiant de leur compte (auteur d'une ligne du journal). Admins : lecture du journal. */
export async function listDoctorsWithAccount(): Promise<(Doctor & { userId: string | null })[]> {
  const { data, error } = await supabase.from('doctors').select(`${COLUMNS}, user_id`).order('short_name')
  if (error) throw error
  return (data as DoctorRow[]).map((r) => ({ ...toDoctor(r), userId: r.user_id ?? null }))
}
