import type { AuditEntry } from '../../domain/audit'
import type { IsoDate } from '../../domain/types'
import { supabase } from '../supabase'

export const AUDIT_PAGE_SIZE = 50

interface AuditRow {
  id: number
  at: string
  actor: string | null
  actor_doctor_id: string | null
  table_name: string
  row_id: string | null
  action: AuditEntry['action']
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
}

export const toAuditEntry = (r: AuditRow): AuditEntry => ({
  id: r.id,
  at: r.at,
  actor: r.actor,
  actorDoctorId: r.actor_doctor_id,
  tableName: r.table_name,
  rowId: r.row_id,
  action: r.action,
  before: r.before,
  after: r.after,
})

export interface AuditQuery {
  /** Premier jour inclus (date locale). */
  from: IsoDate
  /** Dernier jour inclus (date locale). */
  to: IsoDate
  /** Lignes concernant ce médecin (son compte comme auteur, ou lui comme sujet). */
  doctorId?: string
  /** Compte (auth) du médecin, pour les lignes d'avant la colonne actor_doctor_id. */
  doctorUserId?: string | null
  table?: string
  /** Page à partir de 0. */
  page: number
}

const startOf = (d: IsoDate) => new Date(`${d}T00:00:00`).toISOString()
const dayAfter = (d: IsoDate) => {
  const next = new Date(`${d}T00:00:00`)
  next.setDate(next.getDate() + 1)
  return next.toISOString()
}

/** Colonnes d'une ligne de journal où peut figurer un médecin « sujet ». */
const SUBJECT_KEYS = ['doctor_id', 'requester_id', 'target_doctor_id', 'taker_id', 'offerer_id', 'decided_by']

/** Journal, du plus récent au plus ancien, par pages de 50 (admins : RLS). */
export async function listAudit(q: AuditQuery): Promise<AuditEntry[]> {
  let query = supabase
    .from('audit_log')
    .select('id, at, actor, actor_doctor_id, table_name, row_id, action, before, after')
    .gte('at', startOf(q.from))
    .lt('at', dayAfter(q.to))
    .order('at', { ascending: false })
    .order('id', { ascending: false })
    .range(q.page * AUDIT_PAGE_SIZE, (q.page + 1) * AUDIT_PAGE_SIZE - 1)
  if (q.table) query = query.eq('table_name', q.table)
  if (q.doctorId) {
    const terms = [
      `actor_doctor_id.eq.${q.doctorId}`,
      `row_id.eq.${q.doctorId}`,
      ...SUBJECT_KEYS.flatMap((k) => [`after->>${k}.eq.${q.doctorId}`, `before->>${k}.eq.${q.doctorId}`]),
    ]
    if (q.doctorUserId) terms.push(`actor.eq.${q.doctorUserId}`)
    query = query.or(terms.join(','))
  }
  const { data, error } = await query
  if (error) throw error
  return (data as AuditRow[]).map(toAuditEntry)
}
