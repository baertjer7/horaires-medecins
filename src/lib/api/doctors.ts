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
