import { supabase } from '../supabase'
import { fetchAllPages } from './paginate'

export interface Notification {
  id: string
  kind: string
  message: string
  link: string | null
  createdAt: string
  readAt: string | null
}

interface NotificationRow {
  id: string
  kind: string
  message: string
  link: string | null
  created_at: string
  read_at: string | null
}

/** Notifications non lues du médecin connecté (RLS), plus récentes d'abord. */
export async function listNotifications(): Promise<Notification[]> {
  const rows = await fetchAllPages<NotificationRow>((start, end) =>
    supabase
      .from('notifications')
      .select('id, kind, message, link, created_at, read_at')
      .is('read_at', null)
      .order('created_at', { ascending: false })
      .order('id')
      .range(start, end),
  )
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    message: r.message,
    link: r.link,
    createdAt: r.created_at,
    readAt: r.read_at,
  }))
}

/** Marque comme lues les notifications non lues de ces types (seul `read_at` est modifiable). */
export async function markRead(kinds: string[]): Promise<void> {
  if (kinds.length === 0) return
  const { error } = await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .is('read_at', null)
    .in('kind', kinds)
  if (error) throw error
}
