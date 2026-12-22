import type { ExportData } from '../exportWorkbook'
import { supabase } from '../supabase'
import { fetchAllPages } from './paginate'

/** Lit toutes les lignes d'une table, triées sur `order` (clé unique). */
function fetchAll<T>(table: string, columns: string, order: string[]): Promise<T[]> {
  return fetchAllPages<T>((from, to) => {
    let q = supabase.from(table).select(columns)
    for (const o of order) q = q.order(o)
    return q.range(from, to)
  })
}

/** Toutes les lignes brutes lisibles par un admin, pour « Tout exporter ». */
export async function fetchExportData(): Promise<ExportData> {
  const [
    doctors, months, assignments, leaveRequests, desiderata, exchangeRequests, auditLog,
    campaigns, exchangeOffers, settings, schoolHolidays, alertDismissals,
  ] = await Promise.all([
    fetchAll<ExportData['doctors'][number]>(
      'doctors', 'id, user_id, display_name, short_name, email, role, is_external, is_occasional, fixed_days, monthly_shifts, start_date, end_date', ['id'],
    ),
    fetchAll<ExportData['months'][number]>('months', 'year, month, status', ['year', 'month']),
    fetchAll<ExportData['assignments'][number]>('assignments', 'id, date, post, doctor_id', ['date', 'post']),
    fetchAll<ExportData['leaveRequests'][number]>(
      'leave_requests', 'id, doctor_id, start_date, end_date, status, admin_comment, campaign_id, last_minute', ['start_date', 'id'],
    ),
    fetchAll<ExportData['desiderata'][number]>(
      'desiderata', 'id, doctor_id, date, part, campaign_id, last_minute', ['date', 'id'],
    ),
    fetchAll<ExportData['exchangeRequests'][number]>(
      'exchange_requests',
      'id, kind, mode, requester_id, assignment_id, target_doctor_id, target_assignment_id, taker_id, taken_assignment_id, status, created_at, concluded_at',
      ['created_at', 'id'],
    ),
    fetchAll<ExportData['auditLog'][number]>(
      'audit_log', 'id, at, actor, actor_doctor_id, table_name, row_id, action, before, after', ['id'],
    ),
    fetchAll<ExportData['campaigns'][number]>(
      'campaigns', 'id, kind, first_month, last_month, deadline, status, created_at', ['first_month', 'id'],
    ),
    fetchAll<ExportData['exchangeOffers'][number]>(
      'exchange_offers', 'id, request_id, offerer_id, offered_assignment_id, status, created_at', ['created_at', 'id'],
    ),
    fetchAll<ExportData['settings'][number]>('settings', 'key, value', ['key']),
    fetchAll<ExportData['schoolHolidays'][number]>(
      'school_holidays', 'id, label, start_date, end_date', ['start_date', 'id'],
    ),
    fetchAll<ExportData['alertDismissals'][number]>(
      'alert_dismissals', 'signature, rule, doctor_id, date, comment, dismissed_by, dismissed_at', ['date', 'signature'],
    ),
  ])
  return {
    doctors, months, assignments, leaveRequests, desiderata, exchangeRequests, auditLog,
    campaigns, exchangeOffers, settings, schoolHolidays, alertDismissals,
  }
}
