import { useEffect, useMemo, useState } from 'react'
import { actorLabel, AUDIT_TABLES, auditTimestamp, describeAudit, tableLabel } from '../../domain/audit'
import type { AuditEntry } from '../../domain/audit'
import { todayIso } from '../../domain/doctors'
import type { Doctor } from '../../domain/types'
import { listDoctorsWithAccount } from '../../lib/api/doctors'
import { AUDIT_PAGE_SIZE, listAudit } from '../../lib/api/journal'
import { useLang, useT } from '../../i18n'
import ExportButton from './ExportButton'

type DoctorWithAccount = Doctor & { userId: string | null }

const fieldClass =
  'rounded-[var(--radius-md)] bg-[var(--color-surface)] px-3 py-2 text-[15px] outline-none focus:ring-2 focus:ring-[var(--color-accent)]'

/** Premier et dernier jour d'un mois « AAAA-MM ». */
function monthRange(month: string): { from: string; to: string } {
  if (!month) return { from: '2000-01-01', to: '2999-12-31' }
  const last = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate()
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` }
}

/** Gestion › Journal et export : modifications filtrables par mois, médecin et type, et export complet. */
export default function JournalPage() {
  const t = useT()
  const { lang } = useLang()
  const [doctors, setDoctors] = useState<DoctorWithAccount[] | null>(null)
  const [month, setMonth] = useState(todayIso().slice(0, 7))
  const [doctorId, setDoctorId] = useState('')
  const [table, setTable] = useState('')
  const [page, setPage] = useState(0)
  const [entries, setEntries] = useState<AuditEntry[] | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    listDoctorsWithAccount().then(setDoctors).catch(() => setError(true))
  }, [])

  useEffect(() => {
    if (!doctors) return
    let active = true
    setEntries(null)
    setError(false)
    const { from, to } = monthRange(month)
    const selected = doctors?.find((d) => d.id === doctorId)
    listAudit({ from, to, doctorId: doctorId || undefined, doctorUserId: selected?.userId, table: table || undefined, page })
      .then((list) => active && setEntries(list))
      .catch(() => active && setError(true))
    return () => {
      active = false
    }
  }, [month, doctorId, table, page, doctors])

  const ctx = useMemo(() => ({ doctorsById: new Map((doctors ?? []).map((d) => [d.id, d])) }), [doctors])
  const byUser = useMemo(
    () => new Map((doctors ?? []).filter((d) => d.userId).map((d) => [d.userId as string, d])),
    [doctors],
  )

  const change = (set: (v: string) => void) => (e: { target: { value: string } }) => {
    set(e.target.value)
    setPage(0)
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 pb-6">
      <header className="flex flex-col gap-4 pt-11">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">{t('manage.journal')}</h1>
        <ExportButton />
      </header>

      <div className="flex flex-wrap gap-2">
        <input
          type="month"
          aria-label={t('journal.month')}
          value={month}
          onChange={change(setMonth)}
          className={fieldClass}
        />
        <select aria-label={t('journal.doctor')} value={doctorId} onChange={change(setDoctorId)} className={fieldClass}>
          <option value="">{t('journal.allDoctors')}</option>
          {(doctors ?? []).map((d) => (
            <option key={d.id} value={d.id}>
              {d.shortName}
            </option>
          ))}
        </select>
        <select aria-label={t('journal.type')} value={table} onChange={change(setTable)} className={fieldClass}>
          <option value="">{t('journal.all')}</option>
          {AUDIT_TABLES.map((key) => (
            <option key={key} value={key}>
              {tableLabel(key, lang)}
            </option>
          ))}
        </select>
      </div>

      {error ? (
        <p role="alert" className="py-12 text-center text-[var(--color-danger)]">
          {t('journal.loadError')}
        </p>
      ) : !entries ? (
        <p className="py-12 text-center text-[var(--color-text-muted)]">{t('common.loading')}</p>
      ) : entries.length === 0 ? (
        <p className="py-12 text-center text-[var(--color-text-muted)]">
          {page > 0 ? t('journal.noMore') : t('journal.none')}
        </p>
      ) : (
        <ul className="divide-y divide-[var(--color-bg)] overflow-hidden rounded-[var(--radius-lg)] bg-[var(--color-surface)]">
          {entries.map((e) => (
            <li key={e.id} className="px-4 py-3 text-[15px]">
              {auditTimestamp(e.at)} — {actorLabel(e, ctx.doctorsById, byUser, lang)} — {describeAudit(e, ctx, lang)}
            </li>
          ))}
        </ul>
      )}

      {(page > 0 || (entries?.length ?? 0) >= AUDIT_PAGE_SIZE) && (
        <nav aria-label={t('journal.pages')} className="flex items-center justify-between">
          <button
            type="button"
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
            className="rounded-full px-3 py-1.5 text-[15px] font-medium text-[var(--color-accent)] active:opacity-60 disabled:opacity-40"
          >
            {t('journal.newer')}
          </button>
          <span className="text-[13px] text-[var(--color-text-muted)]">{t('journal.page', { n: page + 1 })}</span>
          <button
            type="button"
            disabled={(entries?.length ?? 0) < AUDIT_PAGE_SIZE}
            onClick={() => setPage(page + 1)}
            className="rounded-full px-3 py-1.5 text-[15px] font-medium text-[var(--color-accent)] active:opacity-60 disabled:opacity-40"
          >
            {t('journal.older')}
          </button>
        </nav>
      )}
    </div>
  )
}
