import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Alert } from '../../domain/alerts'
import type { Doctor } from '../../domain/types'
import { dismissAlert } from '../../lib/api/alerts'
import { listDoctors } from '../../lib/api/doctors'
import { monthNames, useLang, useT } from '../../i18n'
import type { Lang, TFunction } from '../../i18n'
import { ALERTS_CHANGED_EVENT, loadActiveAlerts } from '../../lib/activeAlerts'

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const monthLabel = (key: string, lang: Lang) => `${capitalize(monthNames(lang)[Number(key.slice(5, 7)) - 1])} ${key.slice(0, 4)}`
const dateLabel = (date: string, lang: Lang) => `${Number(date.slice(8, 10))} ${monthNames(lang)[Number(date.slice(5, 7)) - 1]}`

function AlertRow({
  alert,
  doctorName,
  onDismiss,
  t,
  lang,
}: {
  alert: Alert
  doctorName: string
  onDismiss(alert: Alert, comment: string): Promise<void>
  t: TFunction
  lang: Lang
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
        <p className="shrink-0 text-[13px] text-[var(--color-text-muted)]">{dateLabel(alert.date, lang)}</p>
      </div>
      <p className="text-[15px]">{t(`alerts.rule.${alert.rule}`)}</p>
      <div className="flex items-center gap-2">
        <input
          aria-label={t('alerts.comment')}
          placeholder={t('alerts.comment')}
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
          {t('alerts.dismiss')}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-[13px] text-[var(--color-danger)]">
          {t('alerts.dismissError')}
        </p>
      )}
      <Link
        to={`/planning?mois=${alert.date.slice(0, 7)}`}
        className="text-[13px] text-[var(--color-accent)]"
      >
        {t('alerts.viewInPlanning')}
      </Link>
    </li>
  )
}

/** Gestion › Alertes : alertes non retirées, groupées par mois (le plus récent d'abord). */
export default function AlertsPage() {
  const t = useT()
  const { lang } = useLang()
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
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">{t('manage.alerts')}</h1>
      </header>
      {error ? (
        <p className="py-12 text-center text-[var(--color-danger)]">{t('alerts.loadError')}</p>
      ) : !alerts ? (
        <p className="py-12 text-center text-[var(--color-text-muted)]">{t('common.loading')}</p>
      ) : months.length === 0 ? (
        <p className="py-12 text-center text-[var(--color-text-muted)]">{t('alerts.empty')}</p>
      ) : (
        months.map(([key, list]) => (
          <section key={key} aria-labelledby={`alerts-${key}`}>
            <h2 id={`alerts-${key}`} className="px-1 pb-2 text-[13px] font-semibold uppercase text-[var(--color-text-muted)]">
              {monthLabel(key, lang)}
            </h2>
            <ul className="divide-y divide-[var(--color-bg)] overflow-hidden rounded-[var(--radius-lg)] bg-[var(--color-surface)]">
              {list.map((a) => (
                <AlertRow
                  key={a.signature}
                  alert={a}
                  doctorName={names.get(a.doctorId) ?? t('common.unknownDoctor')}
                  onDismiss={onDismiss}
                  t={t}
                  lang={lang}
                />
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  )
}
