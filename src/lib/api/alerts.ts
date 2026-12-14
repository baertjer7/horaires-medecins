import type { Alert } from '../../domain/alerts'
import type { IsoDate } from '../../domain/types'
import { supabase } from '../supabase'
import { fetchAllPages } from './paginate'

/** Signatures des alertes retirées dont la date tombe du `from` au `to` inclus. */
export async function listDismissedSignatures(from: IsoDate, to: IsoDate): Promise<Set<string>> {
  const rows = await fetchAllPages<{ signature: string }>((start, end) =>
    supabase
      .from('alert_dismissals')
      .select('signature')
      .gte('date', from)
      .lte('date', to)
      .order('signature')
      .range(start, end),
  )
  return new Set(rows.map((r) => r.signature))
}

/** Retire une alerte (admins, RLS) ; l'auteur est posé par la base. */
export async function dismissAlert(alert: Alert, comment?: string): Promise<void> {
  const { error } = await supabase.from('alert_dismissals').insert({
    signature: alert.signature,
    rule: alert.rule,
    doctor_id: alert.doctorId,
    date: alert.date,
    comment: comment?.trim() || null,
  })
  if (error) throw error
}
