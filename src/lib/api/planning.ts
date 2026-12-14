import type { Assignment, IsoDate, PostCode } from '../../domain/types'
import { supabase } from '../supabase'

interface AssignmentRow {
  id: string
  date: string
  post: PostCode
  doctor_id: string | null
}

/** Postes du `from` au `to` inclus (la RLS masque les mois non publiés aux utilisateurs). */
export async function getAssignments(from: IsoDate, to: IsoDate): Promise<Assignment[]> {
  const { data, error } = await supabase
    .from('assignments')
    .select('id, date, post, doctor_id')
    .gte('date', from)
    .lte('date', to)
    .order('date')
  if (error) throw error
  return (data as AssignmentRow[]).map((r) => ({ id: r.id, date: r.date, post: r.post, doctorId: r.doctor_id }))
}

/** Attribue (ou vide, avec `null`) un poste ; une ligne par (date, poste). Admins (RLS). */
export async function setAssignment(date: IsoDate, post: PostCode, doctorId: string | null): Promise<void> {
  const { error } = await supabase
    .from('assignments')
    .upsert({ date, post, doctor_id: doctorId }, { onConflict: 'date,post' })
  if (error) throw error
}
