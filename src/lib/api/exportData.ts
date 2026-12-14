import type { ExportData } from '../exportWorkbook'
import { supabase } from '../supabase'

const CHUNK = 1000

/** Lit toutes les lignes d'une table (PostgREST plafonne chaque réponse). */
async function fetchAll<T>(table: string, columns: string, order: string[]): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += CHUNK) {
    let q = supabase.from(table).select(columns)
    for (const o of order) q = q.order(o)
    const { data, error } = await q.range(from, from + CHUNK - 1)
    if (error) throw error
    const page = (data ?? []) as T[]
    rows.push(...page)
    if (page.length < CHUNK) return rows
  }
}

/** Toutes les lignes brutes lisibles par un admin, pour « Tout exporter ». */
export async function fetchExportData(): Promise<ExportData> {
  const [doctors, months, assignments, leaveRequests, desiderata, exchangeRequests, auditLog] = await Promise.all([
    fetchAll<ExportData['doctors'][number]>(
      'doctors', 'id, user_id, display_name, short_name, email, role, is_external, fixed_days, start_date, end_date', ['id'],
    ),
    fetchAll<ExportData['months'][number]>('months', 'year, month, status', ['year', 'month']),
    fetchAll<ExportData['assignments'][number]>('assignments', 'id, date, post, doctor_id', ['date', 'post']),
    fetchAll<ExportData['leaveRequests'][number]>(
      'leave_requests', 'id, doctor_id, start_date, end_date, status, admin_comment', ['start_date', 'id'],
    ),
    fetchAll<ExportData['desiderata'][number]>('desiderata', 'id, doctor_id, date, part', ['date', 'id']),
    fetchAll<ExportData['exchangeRequests'][number]>(
      'exchange_requests',
      'id, kind, mode, requester_id, assignment_id, target_doctor_id, target_assignment_id, taker_id, taken_assignment_id, status, created_at, concluded_at',
      ['created_at', 'id'],
    ),
    fetchAll<ExportData['auditLog'][number]>(
      'audit_log', 'id, at, actor, actor_doctor_id, table_name, row_id, action, before, after', ['id'],
    ),
  ])
  return { doctors, months, assignments, leaveRequests, desiderata, exchangeRequests, auditLog }
}
