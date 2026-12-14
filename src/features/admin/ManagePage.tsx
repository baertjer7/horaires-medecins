import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ALERTS_CHANGED_EVENT, loadActiveAlerts } from '../../lib/activeAlerts'

const ROWS: { to: string; label: string; badge?: boolean }[] = [
  { to: '/gestion/statistiques', label: 'Statistiques' },
  { to: '/gestion/conges', label: 'Congés et campagnes' },
  { to: '/gestion/alertes', label: 'Alertes', badge: true },
  { to: '/gestion/medecins', label: 'Médecins' },
  { to: '/gestion/reglages', label: 'Réglages' },
  { to: '/gestion/journal', label: 'Journal et export' },
]

/** Gestion : liste simple façon Réglages iOS, pastille rouge sur les alertes à traiter. */
export default function ManagePage() {
  const [alertCount, setAlertCount] = useState(0)

  useEffect(() => {
    let active = true
    const refresh = () => {
      loadActiveAlerts()
        .then((list) => active && setAlertCount(list.length))
        .catch(() => undefined) // Pastille indicative.
    }
    refresh()
    window.addEventListener(ALERTS_CHANGED_EVENT, refresh)
    return () => {
      active = false
      window.removeEventListener(ALERTS_CHANGED_EVENT, refresh)
    }
  }, [])

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 pb-6">
      <header className="pt-11">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">Gestion</h1>
      </header>
      <ul className="divide-y divide-[var(--color-bg)] overflow-hidden rounded-[var(--radius-lg)] bg-[var(--color-surface)]">
        {ROWS.map((r) => (
          <li key={r.to}>
            <Link
              to={r.to}
              className="flex items-center justify-between gap-3 px-4 py-3.5 text-[17px] active:bg-[var(--color-separator)]"
            >
              <span>{r.label}</span>
              <span className="flex items-center gap-2">
                {r.badge && alertCount > 0 && (
                  <span
                    aria-label={`${alertCount} à traiter`}
                    className="min-w-5 rounded-full bg-[var(--color-badge)] px-1.5 text-center text-xs font-semibold leading-5 text-white"
                  >
                    {alertCount}
                  </span>
                )}
                <span aria-hidden className="text-[var(--color-text-muted)]">›</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
