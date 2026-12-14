import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Alert } from '../../domain/alerts'
import type { Doctor } from '../../domain/types'
import { dismissAlert } from '../../lib/api/alerts'
import { listDoctors } from '../../lib/api/doctors'
import { MONTH_NAMES } from '../planning/MonthGrid'
import { ALERTS_CHANGED_EVENT, loadActiveAlerts } from '../../lib/activeAlerts'

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const monthLabel = (key: string) => `${capitalize(MONTH_NAMES[Number(key.slice(5, 7)) - 1])} ${key.slice(0, 4)}`
const dateLabel = (date: string) => `${Number(date.slice(8, 10))} ${MONTH_NAMES[Number(date.slice(5, 7)) - 1]}`

function AlertRow({
  alert,
  doctorName,
  onDismiss,
}: {
  alert: Alert
  doctorName: string
  onDismiss(alert: Alert, comment: string): Promise<void>
}) {
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)

  async function dismiss() {
    setBusy(true)
    setError(false)
    try {
      await onDismiss(alert, comment)
    } catch {
      setError(true)
      setBusy(false)
    }
  }

  return (
    <li className="flex flex-col gap-2 px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-medium">{doctorName}</p>
        <p className="shrink-0 text-[13px] text-[var(--color-text-muted)]">{dateLabel(alert.date)}</p>
      </div>
      <p className="text-[15px]">{alert.message}</p>
      <div className="flex items-center gap-2">
        <input
          aria-label="Commentaire (facultatif)"
          placeholder="Commentaire (facultatif)"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          className="min-w-0 flex-1 rounded-[var(--radius-md)] bg-[var(--color-bg)] px-3 py-1.5 text-[15px] outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => void dismiss()}
          className="shrink-0 rounded-full px-3 py-1.5 text-[15px] font-medium text-[var(--color-accent)] hover:bg-[var(--color-bg)] active:opacity-60 disabled:opacity-50"
        >
          Retirer
        </button>
      </div>
      {error && (
        <p role="alert" className="text-[13px] text-[var(--color-danger)]">
          Impossible de retirer cette alerte. Réessayez.
        </p>
      )}
      <Link
        to={`/planning?mois=${alert.date.slice(0, 7)}`}
        className="text-[13px] text-[var(--color-accent)]"
      >
        Voir dans le planning
      </Link>
    </li>
  )
}

/** Gestion › Alertes : alertes non retirées, groupées par mois (le plus récent d'abord). */
export default function AlertsPage() {
  const [alerts, setAlerts] = useState<Alert[] | null>(null)
  const [doctors, setDoctors] = useState<Doctor[]>([])
  const [error, setError] = useState(false)

  useEffect(() => {
    let active = true
    Promise.all([loadActiveAlerts(), listDoctors()])
      .then(([list, docs]) => {
        if (!active) return
        setAlerts(list)
        setDoctors(docs)
      })
      .catch(() => active && setError(true))
    return () => {
      active = false
    }
  }, [])

  const names = useMemo(() => new Map(doctors.map((d) => [d.id, d.shortName])), [doctors])

  const months = useMemo(() => {
    const groups = new Map<string, Alert[]>()
    for (const a of alerts ?? []) {
      const key = a.date.slice(0, 7)
      groups.set(key, [...(groups.get(key) ?? []), a])
    }
    return [...groups.entries()].sort(([x], [y]) => (x < y ? 1 : -1))
  }, [alerts])

  async function onDismiss(alert: Alert, comment: string) {
    await dismissAlert(alert, comment)
    setAlerts((prev) => prev && prev.filter((a) => a.signature !== alert.signature))
    window.dispatchEvent(new Event(ALERTS_CHANGED_EVENT))
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 pb-6">
      <header className="pt-11">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">Alertes</h1>
      </header>
      {error ? (
        <p className="py-12 text-center text-[var(--color-danger)]">Impossible de charger les alertes. Réessayez.</p>
      ) : !alerts ? (
        <p className="py-12 text-center text-[var(--color-text-muted)]">Chargement…</p>
      ) : months.length === 0 ? (
        <p className="py-12 text-center text-[var(--color-text-muted)]">Aucune alerte à traiter</p>
      ) : (
        months.map(([key, list]) => (
          <section key={key} aria-labelledby={`alerts-${key}`}>
            <h2 id={`alerts-${key}`} className="px-1 pb-2 text-[13px] font-semibold uppercase text-[var(--color-text-muted)]">
              {monthLabel(key)}
            </h2>
            <ul className="divide-y divide-[var(--color-bg)] overflow-hidden rounded-[var(--radius-lg)] bg-[var(--color-surface)]">
              {list.map((a) => (
                <AlertRow
                  key={a.signature}
                  alert={a}
                  doctorName={names.get(a.doctorId) ?? 'Médecin inconnu'}
                  onDismiss={onDismiss}
                />
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  )
}
