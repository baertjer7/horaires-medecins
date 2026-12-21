import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { fieldClass } from '../../components/ui'
import { datesOfMonth } from '../../domain/calendar'
import { campaignRespect, campaignRespondents } from '../../domain/desiderata'
import type { MissedDesideratum } from '../../domain/desiderata'
import { todayIso } from '../../domain/doctors'
import { isSingular } from '../../domain/format'
import type { Doctor } from '../../domain/types'
import { listDoctors } from '../../lib/api/doctors'
import { createCampaign, getAllDesiderata, listCampaigns, setCampaignStatus } from '../../lib/api/leave'
import type { Campaign, CampaignKind, CampaignStatus } from '../../lib/api/leave'
import { getPublishedMonths } from '../../lib/api/months'
import { getAssignments } from '../../lib/api/planning'
import { postName, useLang, useT } from '../../i18n'
import type { MessageKey } from '../../i18n'
import { campaignLabel, longDate, numericDate, primaryPill, secondaryPill } from './shared'

const labelClass = 'flex flex-col gap-1 text-[13px] text-[var(--color-text-muted)]'

interface Summary {
  total: number
  answered: number
  missing: string[]
  respect: { total: number; respected: number; missed: MissedDesideratum[] }
}

/**
 * Synthèse d'une campagne de desiderata : qui a répondu, et combien de desiderata sont respectés dans le planning
 * (mois publiés ou clôturés seulement). Indisponible (erreur de chargement) : rien n'est affiché.
 */
function DesiderataSummary({ campaign, doctors }: { campaign: Campaign; doctors: Doctor[] }) {
  const { lang } = useLang()
  const t = useT()
  const [summary, setSummary] = useState<Summary | null>(null)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    let active = true
    const days = datesOfMonth(Number(campaign.lastMonth.slice(0, 4)), Number(campaign.lastMonth.slice(5, 7)))
    const from = campaign.firstMonth
    const to = days[days.length - 1]
    ;(async () => {
      const desiderata = await getAllDesiderata(from, to)
      const published = await getPublishedMonths(Number(from.slice(0, 4)), Number(to.slice(0, 4)))
      const hasPublished = desiderata.some((d) => d.campaignId === campaign.id && published.has(d.date.slice(0, 7)))
      const assignments = hasPublished ? await getAssignments(from, to) : []
      const who = campaignRespondents(campaign, doctors, desiderata)
      if (active) {
        setSummary({
          total: who.total,
          answered: who.answered,
          missing: who.missing.map((d) => d.shortName),
          respect: campaignRespect(campaign.id, desiderata, assignments, published),
        })
      }
    })().catch(() => active && setSummary(null))
    return () => {
      active = false
    }
  }, [campaign, doctors])

  if (!summary) return null
  const { respect } = summary
  const names = new Map(doctors.map((d) => [d.id, d.shortName]))
  const respectedText = t('campaigns.respected', { a: respect.respected, b: respect.total })
  const listId = `manques-${campaign.id}`
  return (
    <div className="flex flex-col gap-1 text-[13px]">
      <p>
        {t(isSingular(summary.answered, lang) ? 'campaigns.answered.one' : 'campaigns.answered.other', {
          n: summary.answered,
          m: summary.total,
        })}
        {summary.missing.length > 0 && ` · ${t('campaigns.notYet', { names: summary.missing.join(', ') })}`}
      </p>
      {respect.total === 0 ? (
        <p className="text-[var(--color-text-muted)]">{t('campaigns.respected.none')}</p>
      ) : respect.missed.length === 0 ? (
        <p>{respectedText}</p>
      ) : (
        <>
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={listId}
            onClick={() => setExpanded((v) => !v)}
            className="flex items-baseline gap-1 self-start text-left active:opacity-60"
          >
            <span aria-hidden="true" className={`inline-block transition-transform ${expanded ? 'rotate-90' : ''}`}>
              ›
            </span>
            {respectedText}
          </button>
          {expanded && (
            <ul id={listId} className="flex flex-col gap-0.5 pl-4 text-[var(--color-text-muted)]">
              {respect.missed.map((m) => (
                <li key={`${m.date}-${m.doctorId}-${m.part}`}>
                  {t('campaigns.missed', {
                    date: longDate(m.date, lang),
                    name: names.get(m.doctorId) ?? '?',
                    part: t(m.part === 'jour' ? 'grid.avoid.day' : 'grid.avoid.night'),
                    shifts: m.posts.map((p) => postName(p, lang)).join(', '),
                  })}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}

/** Campagnes de congés et de desiderata (admins) : ouvrir, verrouiller, rouvrir. */
export default function CampaignsPage({ onChange }: { onChange?(): void } = {}) {
  const { lang } = useLang()
  const t = useT()
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null)
  /** Pour la synthèse des desiderata ; indisponibles : pas de synthèse. */
  const [doctors, setDoctors] = useState<Doctor[] | null>(null)
  const [kind, setKind] = useState<CampaignKind>('conges')
  const [firstMonth, setFirstMonth] = useState('')
  const [lastMonth, setLastMonth] = useState('')
  const [deadline, setDeadline] = useState('')
  const [busy, setBusy] = useState(false)
  /** « AAAA-MM » : une campagne ne commence pas avant le mois en cours. */
  const thisMonth = todayIso().slice(0, 7)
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
    Promise.resolve()
      .then(listDoctors)
      .then((list) => setDoctors(list ?? null))
      .catch(() => setDoctors(null))
  }, [reload])

  async function changeStatus(id: string, status: CampaignStatus) {
    setBusy(true)
    setError(null)
    try {
      await setCampaignStatus(id, status)
      onChange?.()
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
    if (firstMonth < thisMonth) {
      setError('campaigns.pastMonth')
      return
    }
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
      onChange?.()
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
                className="flex flex-col gap-2 border-b border-[var(--color-separator)] px-4 py-3 last:border-b-0"
              >
                <div className="flex items-center justify-between gap-3">
                <span className="flex min-w-0 flex-col">
                  <span className="text-[15px]">{campaignLabel(c, lang)}</span>
                  <span className="text-[13px] text-[var(--color-text-muted)]">
                    {t(open ? 'campaigns.open' : 'campaigns.locked')}
                    {c.deadline && ` · ${t('leave.deadline', { date: numericDate(c.deadline) })}`}
                  </span>
                </span>
                {(open || c.lastMonth.slice(0, 7) >= thisMonth) && <button
                  type="button"
                  disabled={busy}
                  className={open ? secondaryPill : primaryPill}
                  onClick={() => void changeStatus(c.id, open ? 'verrouillee' : 'ouverte')}
                >
                  {t(open ? 'campaigns.lock' : 'campaigns.reopen')}
                </button>}
                </div>
                {c.kind === 'desiderata' && doctors && <DesiderataSummary campaign={c} doctors={doctors} />}
              </li>
            )
          })}
        </ul>
      )}

      <form
        onSubmit={(e) => void submit(e)}
        aria-label={t('campaigns.new')}
        // Un mois passé donne notre message, dans la langue de l'app, plutôt que celui du navigateur.
        noValidate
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
              min={thisMonth}
              value={firstMonth}
              onChange={(e) => setFirstMonth(e.target.value)}
              className={`${fieldClass} bg-[var(--color-bg)] text-[var(--color-text)]`}
            />
          </label>
          <label className={labelClass}>
            {t('campaigns.lastMonth')}
            <input
              type="month"
              min={firstMonth || thisMonth}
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
