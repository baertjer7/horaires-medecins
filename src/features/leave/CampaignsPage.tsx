import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { fieldClass } from '../../components/ui'
import { createCampaign, listCampaigns, setCampaignStatus } from '../../lib/api/leave'
import type { Campaign, CampaignKind, CampaignStatus } from '../../lib/api/leave'
import { useLang, useT } from '../../i18n'
import type { MessageKey } from '../../i18n'
import { campaignLabel, numericDate, primaryPill, secondaryPill } from './shared'

const labelClass = 'flex flex-col gap-1 text-[13px] text-[var(--color-text-muted)]'

/** Campagnes de congés et de desiderata (admins) : ouvrir, verrouiller, rouvrir. */
export default function CampaignsPage() {
  const { lang } = useLang()
  const t = useT()
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null)
  const [kind, setKind] = useState<CampaignKind>('conges')
  const [firstMonth, setFirstMonth] = useState('')
  const [lastMonth, setLastMonth] = useState('')
  const [deadline, setDeadline] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<MessageKey | null>(null)

  const reload = useCallback(
    () =>
      listCampaigns()
        .then(setCampaigns)
        .catch(() => setError('leave.campaignsLoadError')),
    [],
  )

  useEffect(() => {
    void reload()
  }, [reload])

  async function changeStatus(id: string, status: CampaignStatus) {
    setBusy(true)
    setError(null)
    try {
      await setCampaignStatus(id, status)
      await reload()
    } catch {
      setError('campaigns.statusError')
    } finally {
      setBusy(false)
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const last = lastMonth || firstMonth
    if (!firstMonth) return
    if (last < firstMonth) {
      setError('campaigns.monthOrder')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await createCampaign({
        kind,
        firstMonth: `${firstMonth}-01`,
        lastMonth: `${last}-01`,
        deadline: deadline || null,
      })
      setFirstMonth('')
      setLastMonth('')
      setDeadline('')
      await reload()
    } catch {
      setError('campaigns.createError')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="campagnes" className="flex flex-col gap-3">
      <h2 id="campagnes" className="px-1 text-[20px] font-semibold">
        {t('campaigns.title')}
      </h2>

      {error && (
        <p
          role="alert"
          className="rounded-[var(--radius-md)] bg-[var(--color-danger)]/10 px-4 py-2.5 text-[13px] text-[var(--color-danger)]"
        >
          {t(error)}
        </p>
      )}

      {campaigns === null ? (
        <p className="px-1 text-[15px] text-[var(--color-text-muted)]">{t('common.loading')}</p>
      ) : campaigns.length === 0 ? (
        <p className="rounded-[var(--radius-lg)] bg-[var(--color-surface)] px-4 py-3 text-[15px] text-[var(--color-text-muted)]">
          {t('campaigns.empty')}
        </p>
      ) : (
        <ul className="overflow-hidden rounded-[var(--radius-lg)] bg-[var(--color-surface)]">
          {campaigns.map((c) => {
            const open = c.status === 'ouverte'
            return (
              <li
                key={c.id}
                aria-label={campaignLabel(c, lang)}
                className="flex items-center justify-between gap-3 border-b border-[var(--color-separator)] px-4 py-3 last:border-b-0"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="text-[15px]">{campaignLabel(c, lang)}</span>
                  <span className="text-[13px] text-[var(--color-text-muted)]">
                    {t(open ? 'campaigns.open' : 'campaigns.locked')}
                    {c.deadline && ` · ${t('leave.deadline', { date: numericDate(c.deadline) })}`}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={busy}
                  className={open ? secondaryPill : primaryPill}
                  onClick={() => void changeStatus(c.id, open ? 'verrouillee' : 'ouverte')}
                >
                  {t(open ? 'campaigns.lock' : 'campaigns.reopen')}
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <form
        onSubmit={(e) => void submit(e)}
        aria-label={t('campaigns.new')}
        className="flex flex-col gap-3 rounded-[var(--radius-lg)] bg-[var(--color-surface)] p-4"
      >
        <h3 className="text-[15px] font-semibold">{t('campaigns.new')}</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={labelClass}>
            {t('campaigns.type')}
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as CampaignKind)}
              className={`${fieldClass} bg-[var(--color-bg)] text-[var(--color-text)]`}
            >
              <option value="conges">{t('leave.kind.conges')}</option>
              <option value="desiderata">{t('leave.kind.desiderata')}</option>
            </select>
          </label>
          <label className={labelClass}>
            {t('campaigns.deadline')}
            <input
              type="date"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className={`${fieldClass} bg-[var(--color-bg)] text-[var(--color-text)]`}
            />
          </label>
          <label className={labelClass}>
            {t('campaigns.firstMonth')}
            <input
              type="month"
              required
              value={firstMonth}
              onChange={(e) => setFirstMonth(e.target.value)}
              className={`${fieldClass} bg-[var(--color-bg)] text-[var(--color-text)]`}
            />
          </label>
          <label className={labelClass}>
            {t('campaigns.lastMonth')}
            <input
              type="month"
              value={lastMonth}
              onChange={(e) => setLastMonth(e.target.value)}
              className={`${fieldClass} bg-[var(--color-bg)] text-[var(--color-text)]`}
            />
          </label>
        </div>
        <div>
          <button type="submit" disabled={busy || !firstMonth} className={primaryPill}>
            {t('campaigns.submit')}
          </button>
        </div>
      </form>
    </section>
  )
}
