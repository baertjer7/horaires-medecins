import { useCallback, useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { ALERTS_CHANGED_EVENT, loadActiveAlerts } from '../../lib/activeAlerts'
import { listNotifications, markRead } from '../../lib/api/notifications'
import type { Notification } from '../../lib/api/notifications'

export interface BadgeCounts {
  planning: number
  echanges: number
  conges: number
  gestion: number
}

type NotificationTab = 'planning' | 'echanges' | 'conges'

const REFRESH_MS = 60_000

const TAB_PATHS: Record<NotificationTab, string> = {
  planning: '/planning',
  echanges: '/echanges',
  conges: '/mes-conges',
}

/** Onglet d'une notification selon son type. */
export function tabOfKind(kind: string): NotificationTab | null {
  if (kind.startsWith('mois_')) return 'planning'
  if (kind.startsWith('echange_')) return 'echanges'
  if (kind.startsWith('conge_') || kind.startsWith('campagne_')) return 'conges'
  return null
}

function tabOfPath(pathname: string): NotificationTab | null {
  for (const [tab, path] of Object.entries(TAB_PATHS) as [NotificationTab, string][]) {
    if (pathname === path || pathname.startsWith(`${path}/`)) return tab
  }
  return null
}

/**
 * Pastilles des onglets : notifications non lues par onglet ; ouvrir un onglet marque les
 * siennes comme lues. Rafraîchi toutes les 60 s et au retour au premier plan.
 */
export function useBadges(): BadgeCounts {
  const { doctor, isAdmin } = useAuth()
  const { pathname } = useLocation()
  const [unread, setUnread] = useState<Notification[]>([])
  const [alertCount, setAlertCount] = useState(0)
  const doctorId = doctor?.id ?? null

  const refresh = useCallback(async () => {
    if (!doctorId) return
    try {
      setUnread(await listNotifications())
    } catch {
      // Pastilles indicatives : on garde les dernières valeurs connues.
    }
    if (!isAdmin) return
    try {
      setAlertCount((await loadActiveAlerts()).length)
    } catch {
      // Idem.
    }
  }, [doctorId, isAdmin])

  useEffect(() => {
    if (!doctorId) {
      setUnread([])
      setAlertCount(0)
      return
    }
    void refresh()
    const timer = setInterval(() => void refresh(), REFRESH_MS)
    const onFocus = () => void refresh()
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    window.addEventListener('focus', onFocus)
    window.addEventListener(ALERTS_CHANGED_EVENT, onFocus)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener(ALERTS_CHANGED_EVENT, onFocus)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [doctorId, refresh])

  // Onglet ouvert : ses notifications sont lues (aussi celles qui arrivent pendant qu'il est ouvert).
  const openTab = tabOfPath(pathname)
  useEffect(() => {
    if (!openTab) return
    const kinds = [...new Set(unread.filter((n) => tabOfKind(n.kind) === openTab).map((n) => n.kind))]
    if (kinds.length === 0) return
    setUnread((prev) => prev.filter((n) => tabOfKind(n.kind) !== openTab))
    markRead(kinds).catch(() => undefined)
  }, [openTab, unread])

  const count = (tab: NotificationTab) => unread.filter((n) => tabOfKind(n.kind) === tab).length
  // Gestion : alertes non retirées de la fenêtre des Alertes (admins seulement).
  return {
    planning: count('planning'),
    echanges: count('echanges'),
    conges: count('conges'),
    gestion: isAdmin ? alertCount : 0,
  }
}
