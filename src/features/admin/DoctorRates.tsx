import { useCallback, useEffect, useId, useState } from 'react'
import type { FormEvent } from 'react'
import { buttonClass } from '../../components/ui'
import { addDays } from '../../domain/calendar'
import { fmtRate } from '../../domain/format'
import type { DoctorRate, IsoDate } from '../../domain/types'
import { errorMessage, useLang, useT } from '../../i18n'
import type { Message } from '../../i18n'
import { addRate, deleteRate, listRates } from '../../lib/api/rates'

const frDate = (iso: IsoDate) => `${iso.slice(8)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
const MAX_RATE = 999999.99
// Comme fieldClass, mais sur fond blanc : dans la fiche (fond « surface »), un champ « surface » ne se distingue pas.
const fieldClass =
  'w-full rounded-[var(--radius-md)] bg-[var(--color-bg)] px-4 py-3 outline-none focus:ring-2 focus:ring-[var(--color-accent)]'

/** Montant saisi (virgule ou point) → euros à deux décimales, ou null s'il est illisible ou ≤ 0. */
function parseRate(text: string): number | null {
  const n = Number(text.trim().replace(/\s/g, '').replace(',', '.'))
  if (!Number.isFinite(n) || n <= 0 || n > MAX_RATE) return null
  const rounded = Math.round(n * 100) / 100
  return rounded > 0 ? rounded : null
}

/** Fiche médecin, administrateurs seulement : historique des tarifs horaires, ajout, suppression d'une ligne. */
export default function DoctorRates({ doctorId, today }: { doctorId: string; today: IsoDate }) {
  const t = useT()
  const { lang } = useLang()
  const titleId = useId()
  const [rates, setRates] = useState<DoctorRate[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [amount, setAmount] = useState('')
  const [validFrom, setValidFrom] = useState(today)
  const [error, setError] = useState<Message | null>(null)
  const [busy, setBusy] = useState(false)

  const reload = useCallback(async () => {
    try {
      const list = await listRates(doctorId)
      setRates([...list].sort((a, b) => b.validFrom.localeCompare(a.validFrom)))
      setLoadError(false)
    } catch {
      setLoadError(true)
    }
  }, [doctorId])

  useEffect(() => {
    void reload()
  }, [reload])

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await action()
      await reload()
    } catch (err) {
      setError(errorMessage(err, 'rates.error.generic'))
    }
    setBusy(false)
  }

  function onAdd(e: FormEvent) {
    e.preventDefault()
    const value = parseRate(amount)
    if (value === null || !validFrom) {
      setError({ key: 'rates.error.invalid' })
      return
    }
    void run(async () => {
      await addRate(doctorId, value, validFrom)
      setAmount('')
    })
  }

  const period = (list: DoctorRate[], i: number) =>
    i === 0
      ? t('rates.since', { from: frDate(list[i].validFrom) })
      : t('rates.fromTo', { from: frDate(list[i].validFrom), to: frDate(addDays(list[i - 1].validFrom, -1)) })

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3 px-4 pb-4 pt-2">
      <h3 id={titleId} className="border-t border-[var(--color-separator)] pt-4 text-[13px] font-semibold uppercase text-[var(--color-text-muted)]">
        {t('rates.title')}
      </h3>
      <p className="text-sm text-[var(--color-text-muted)]">{t('rates.hint')}</p>

      {loadError && (
        <p role="alert" className="text-sm text-[var(--color-danger)]">
          {t('rates.loadError')}
        </p>
      )}
      {rates && rates.length === 0 && <p className="text-[15px] text-[var(--color-text-muted)]">{t('rates.empty')}</p>}
      {rates && rates.length > 0 && (
        <ul className="overflow-hidden rounded-[var(--radius-md)] bg-[var(--color-bg)]">
          {rates.map((r, i) => (
            <li key={r.id} className="flex items-center justify-between gap-3 border-b border-[var(--color-separator)] px-3 py-2 last:border-b-0">
              <span className="min-w-0 text-[15px]">
                <span className="font-semibold tabular-nums">{fmtRate(r.rate, lang)}</span>
                <span className="text-[var(--color-text-muted)]"> · {period(rates, i)}</span>
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void run(() => deleteRate(r.id))}
                aria-label={t('rates.deleteLabel', { amount: fmtRate(r.rate, lang), period: period(rates, i) })}
                className="shrink-0 text-[var(--color-danger)] disabled:opacity-50"
              >
                {t('rates.delete')}
              </button>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={onAdd} className="flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm text-[var(--color-text-muted)]">
            {t('rates.amount')}
            <input
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={fieldClass}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-[var(--color-text-muted)]">
            {t('rates.validFrom')}
            <input type="date" required value={validFrom} onChange={(e) => setValidFrom(e.target.value)} className={fieldClass} />
          </label>
        </div>
        {error && (
          <p role="alert" className="text-sm text-[var(--color-danger)]">
            {t(error.key, error.params)}
          </p>
        )}
        <button type="submit" disabled={busy} className={`${buttonClass} sm:w-auto sm:self-start`}>
          {t('rates.add')}
        </button>
      </form>
    </section>
  )
}
