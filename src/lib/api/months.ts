import { supabase } from '../supabase'

export type MonthStatus = 'preparation' | 'publie' | 'cloture'

export interface MonthInfo {
  status: MonthStatus
  correctedAfterClose: boolean
  closedAt: string | null
}

/** Statut d'un mois ; un mois sans ligne en base est « en préparation ». */
export async function getMonth(year: number, month: number): Promise<MonthInfo> {
  const { data, error } = await supabase
    .from('months')
    .select('status, closed_at, corrected_after_close')
    .eq('year', year)
    .eq('month', month)
    .maybeSingle()
  if (error) throw error
  if (!data) return { status: 'preparation', correctedAfterClose: false, closedAt: null }
  const row = data as { status: MonthStatus; closed_at: string | null; corrected_after_close: boolean }
  return { status: row.status, correctedAfterClose: row.corrected_after_close, closedAt: row.closed_at }
}

/** Change le statut (admins, RLS) ; la clôture date `closed_at`. */
export async function setMonthStatus(year: number, month: number, status: MonthStatus): Promise<void> {
  const { error } = await supabase.from('months').upsert(
    { year, month, status, closed_at: status === 'cloture' ? new Date().toISOString() : null },
    { onConflict: 'year,month' },
  )
  if (error) throw error
}

/** Mois « AAAA-MM » publiés ou clôturés entre deux années incluses (les seuls comptés dans les statistiques). */
export async function getPublishedMonths(fromYear: number, toYear: number): Promise<Set<string>> {
  const { data, error } = await supabase
    .from('months')
    .select('year, month')
    .in('status', ['publie', 'cloture'])
    .gte('year', fromYear)
    .lte('year', toYear)
  if (error) throw error
  return new Set(
    (data as { year: number; month: number }[]).map((r) => `${r.year}-${String(r.month).padStart(2, '0')}`),
  )
}
