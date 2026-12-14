import { ADMIN_ONLY, NAME_TAKEN, SELF_FORBIDDEN } from '../../domain/doctors'
import type { Doctor } from '../../domain/types'
import { supabase } from '../supabase'

export type MyDoctor = Doctor & { mustChangePassword: boolean }

interface DoctorRow {
  id: string
  display_name: string
  short_name: string
  color: string
  role: Doctor['role']
  is_external: boolean
  fixed_days: boolean
  start_date: string
  end_date: string | null
  must_change_password?: boolean
  email?: string | null
  user_id?: string | null
}

const COLUMNS = 'id, display_name, short_name, color, role, is_external, fixed_days, start_date, end_date'

function toDoctor(r: DoctorRow): Doctor {
  return {
    id: r.id,
    displayName: r.display_name,
    shortName: r.short_name,
    color: r.color,
    role: r.role,
    isExternal: r.is_external,
    fixedDays: r.fixed_days,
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
  const { data, error } = await supabase.from('doctors').select(COLUMNS).order('short_name')
  if (error) throw error
  return (data as DoctorRow[]).map(toDoctor)
}

// ─────────────────────────────────────────────────────────────── Gestion (admins)

export type AdminDoctor = Doctor & { email: string | null; hasLogin: boolean }

const GENERIC_ERROR = 'Opération impossible pour le moment. Réessayez.'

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

/** Appelle l'Edge Function admin-users ; ses erreurs deviennent des messages en français. */
async function invokeAdminUsers<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('admin-users', { body })
  if (!error) return data as T
  const response = (error as { context?: unknown }).context
  let message = GENERIC_ERROR
  if (response instanceof Response) {
    const payload = (await response.json().catch(() => null)) as { error?: unknown } | null
    const bodyError = typeof payload?.error === 'string' ? payload.error : null
    if (response.status === 403) message = bodyError === SELF_FORBIDDEN ? SELF_FORBIDDEN : ADMIN_ONLY
    else if (bodyError) message = bodyError
  }
  throw new Error(message)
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
}

/** Mise à jour directe (RLS : admins seulement). */
export async function updateDoctor(id: string, u: DoctorUpdate): Promise<void> {
  const { error } = await supabase
    .from('doctors')
    .update({
      display_name: u.displayName,
      short_name: u.shortName.trim(),
      color: u.color,
      role: u.role,
      fixed_days: u.fixedDays,
    })
    .eq('id', id)
  if (error) throw new Error(error.code === '23505' ? NAME_TAKEN : GENERIC_ERROR)
}

/** Départ d'un médecin sans login (extérieur) : simple date de fin (RLS admin). */
export async function markDeparted(id: string, endDate: string): Promise<void> {
  const { error } = await supabase.from('doctors').update({ end_date: endDate }).eq('id', id)
  if (error) throw new Error(GENERIC_ERROR)
}

/** Médecins avec l'identifiant de leur compte (auteur d'une ligne du journal). Admins : lecture du journal. */
export async function listDoctorsWithAccount(): Promise<(Doctor & { userId: string | null })[]> {
  const { data, error } = await supabase.from('doctors').select(`${COLUMNS}, user_id`).order('short_name')
  if (error) throw error
  return (data as DoctorRow[]).map((r) => ({ ...toDoctor(r), userId: r.user_id ?? null }))
}
