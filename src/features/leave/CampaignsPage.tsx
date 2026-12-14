import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { fieldClass } from '../../components/ui'
import { createCampaign, listCampaigns, setCampaignStatus } from '../../lib/api/leave'
import type { Campaign, CampaignKind, CampaignStatus } from '../../lib/api/leave'
import { campaignLabel, numericDate, primaryPill, secondaryPill } from './shared'

const labelClass = 'flex flex-col gap-1 text-[13px] text-[var(--color-text-muted)]'

/** Campagnes de congés et de desiderata (admins) : ouvrir, verrouiller, rouvrir. */
export default function CampaignsPage() {
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null)
  const [kind, setKind] = useState<CampaignKind>('conges')
  const [firstMonth, setFirstMonth] = useState('')
  const [lastMonth, setLastMonth] = useState('')
  const [deadline, setDeadline] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(
    () =>
      listCampaigns()
        .then(setCampaigns)
        .catch(() => setError('Impossible de charger les campagnes. Réessayez.')),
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
      setError('Le statut de la campagne n’a pas pu être modifié. Réessayez.')
    } finally {
      setBusy(false)
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const last = lastMonth || firstMonth
    if (!firstMonth) return
    if (last < firstMonth) {
      setError('Le dernier mois doit suivre le premier.')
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
      setError('La campagne n’a pas pu être créée. Réessayez.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="campagnes" className="flex flex-col gap-3">
      <h2 id="campagnes" className="px-1 text-[20px] font-semibold">
        Campagnes
      </h2>

      {error && (
        <p
          role="alert"
          className="rounded-[var(--radius-md)] bg-[var(--color-danger)]/10 px-4 py-2.5 text-[13px] text-[var(--color-danger)]"
        >
          {error}
        </p>
      )}

      {campaigns === null ? (
        <p className="px-1 text-[15px] text-[var(--color-text-muted)]">Chargement…</p>
      ) : campaigns.length === 0 ? (
        <p className="rounded-[var(--radius-lg)] bg-[var(--color-surface)] px-4 py-3 text-[15px] text-[var(--color-text-muted)]">
          Aucune campagne.
        </p>
      ) : (
        <ul className="overflow-hidden rounded-[var(--radius-lg)] bg-[var(--color-surface)]">
          {campaigns.map((c) => {
            const open = c.status === 'ouverte'
            return (
              <li
                key={c.id}
                aria-label={campaignLabel(c)}
                className="flex items-center justify-between gap-3 border-b border-[var(--color-separator)] px-4 py-3 last:border-b-0"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="text-[15px]">{campaignLabel(c)}</span>
                  <span className="text-[13px] text-[var(--color-text-muted)]">
                    {open ? 'Ouverte' : 'Verrouillée'}
                    {c.deadline && ` · jusqu’au ${numericDate(c.deadline)}`}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={busy}
                  className={open ? secondaryPill : primaryPill}
                  onClick={() => void changeStatus(c.id, open ? 'verrouillee' : 'ouverte')}
                >
                  {open ? 'Verrouiller' : 'Rouvrir'}
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <form
        onSubmit={(e) => void submit(e)}
        aria-label="Nouvelle campagne"
        className="flex flex-col gap-3 rounded-[var(--radius-lg)] bg-[var(--color-surface)] p-4"
      >
        <h3 className="text-[15px] font-semibold">Nouvelle campagne</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={labelClass}>
            Type
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as CampaignKind)}
              className={`${fieldClass} bg-[var(--color-bg)] text-[var(--color-text)]`}
            >
              <option value="conges">Congés</option>
              <option value="desiderata">Desiderata</option>
            </select>
          </label>
          <label className={labelClass}>
            Date limite
            <input
              type="date"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className={`${fieldClass} bg-[var(--color-bg)] text-[var(--color-text)]`}
            />
          </label>
          <label className={labelClass}>
            Premier mois
            <input
              type="month"
              required
              value={firstMonth}
              onChange={(e) => setFirstMonth(e.target.value)}
              className={`${fieldClass} bg-[var(--color-bg)] text-[var(--color-text)]`}
            />
          </label>
          <label className={labelClass}>
            Dernier mois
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
            Ouvrir la campagne
          </button>
        </div>
      </form>
    </section>
  )
}
