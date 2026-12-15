import { useEffect, useMemo, useState } from 'react'
import { todayIso } from '../../domain/doctors'
import { fmtGiftHours } from '../../domain/format'
import { adjacentHolders, GIFT_STEP, orderGiftColleagues, shiftDurationHours } from '../../domain/gifts'
import { DEFAULT_SETTINGS } from '../../domain/types'
import type { Assignment, Doctor, Settings } from '../../domain/types'
import { createHourGift } from '../../lib/api/gifts'
import { createExchangeRequest, listUpcomingPosts } from '../../lib/api/exchanges'
import type { ExchangeKind, ExchangeMode, PostRef } from '../../lib/api/exchanges'
import { errorKey, useLang, useT } from '../../i18n'
import type { MessageKey } from '../../i18n'
import { describePost } from './postDescription'

export interface NewRequestFormProps {
  /** Le shift du médecin connecté à échanger ou céder. */
  assignment: Assignment
  doctors: Doctor[]
  meId: string
  /** Réglages (durée des shifts, plafond d'un don d'heures) ; par défaut ceux de l'app. */
  settings?: Settings
  /** Shifts autour de celui-ci (planning du mois) : les titulaires des shifts voisins passent en tête pour un don d'heures. */
  neighbours?: Assignment[]
  /** `id` du titre, pour `aria-labelledby` du conteneur. */
  titleId: string
  onClose(): void
  onCreated(): void
}

const segmentClass =
  'flex flex-1 cursor-pointer items-center justify-center rounded-[calc(var(--radius-md)-3px)] px-2 py-1.5 text-center text-[13px] font-medium leading-tight text-[var(--color-text-muted)] has-[:checked]:bg-[var(--color-bg)] has-[:checked]:text-[var(--color-text)] has-[:checked]:shadow-[var(--shadow-soft)] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--color-accent)]'

const selectClass =
  'w-full appearance-none rounded-[var(--radius-md)] bg-[var(--color-surface)] px-4 py-3 text-[15px] outline-none focus:ring-2 focus:ring-[var(--color-accent)]'

function Segmented<T extends string>({
  legend,
  name,
  value,
  options,
  onChange,
}: {
  legend: string
  name: string
  value: T
  options: [T, string][]
  onChange(v: T): void
}) {
  return (
    <fieldset>
      <legend className="sr-only">{legend}</legend>
      <div className="flex gap-0.5 rounded-[var(--radius-md)] bg-[var(--color-surface)] p-[3px]">
        {options.map(([v, label]) => (
          <label key={v} className={segmentClass}>
            <input
              type="radio"
              name={name}
              value={v}
              checked={value === v}
              onChange={() => onChange(v)}
              className="sr-only"
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/** Corps du formulaire de nouvelle demande (titre, ✕, choix, envoi), à poser dans un conteneur `flex flex-col gap-4 p-4`. */
export default function NewRequestForm({
  assignment,
  doctors,
  meId,
  settings = DEFAULT_SETTINGS,
  neighbours = [],
  titleId,
  onClose,
  onCreated,
}: NewRequestFormProps) {
  const id = titleId
  const { lang } = useLang()
  const t = useT()
  // Un shift passé ne s'échange ni ne se cède plus : seul le don d'heures reste possible (mois publié, non clôturé).
  const giftOnly = assignment.date < todayIso()
  const [kind, setKind] = useState<ExchangeKind | 'don'>(giftOnly ? 'don' : 'echange')
  const [mode, setMode] = useState<ExchangeMode>('cible')
  const [colleagueId, setColleagueId] = useState('')
  const [posts, setPosts] = useState<{ doctorId: string; list: PostRef[] } | null>(null)
  const [backPostId, setBackPostId] = useState('')
  const maxHours = shiftDurationHours(assignment.post, assignment.date, settings)
  const [hours, setHours] = useState(Math.min(1, maxHours))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<MessageKey | null>(null)

  const today = todayIso()
  const colleagues = useMemo(
    () =>
      doctors
        .filter((d) => d.id !== meId && (d.hasLogin ?? !d.isExternal) && (d.endDate === null || d.endDate >= today))
        .sort((x, y) => x.shortName.localeCompare(y.shortName, lang)),
    [doctors, meId, today, lang],
  )

  const isGift = kind === 'don'
  const giftColleagues = useMemo(
    () => orderGiftColleagues(colleagues, adjacentHolders(assignment, neighbours, meId), lang),
    [colleagues, assignment, neighbours, meId, lang],
  )
  const needsBackPost = kind === 'echange' && mode === 'cible'

  useEffect(() => {
    if (!needsBackPost || !colleagueId) return
    let active = true
    listUpcomingPosts(colleagueId)
      .then((list) => active && setPosts({ doctorId: colleagueId, list }))
      .catch(() => active && setError('exchanges.new.colleaguePostsError'))
    return () => {
      active = false
    }
  }, [needsBackPost, colleagueId])

  const colleaguePosts = posts?.doctorId === colleagueId ? posts.list : null

  const ready = isGift ? colleagueId !== '' : mode === 'cantonade' || (colleagueId !== '' && (!needsBackPost || backPostId !== ''))

  function chooseColleague(value: string) {
    setColleagueId(value)
    setBackPostId('')
    setError(null)
  }

  async function submit() {
    setBusy(true)
    setError(null)
    try {
      if (kind === 'don') {
        await createHourGift({ assignmentId: assignment.id, receiverId: colleagueId, hours })
        onCreated()
        return
      }
      await createExchangeRequest({
        assignmentId: assignment.id,
        kind,
        mode,
        targetDoctorId: mode === 'cible' ? colleagueId : null,
        targetAssignmentId: needsBackPost ? backPostId : null,
      })
      onCreated()
    } catch (e) {
      setError(errorKey(e, 'exchanges.error.generic'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id={titleId} className="text-[17px] font-semibold">
            {t(giftOnly ? 'exchanges.new.titleGift' : 'exchanges.new.title')}
          </h2>
          <p className="text-[13px] text-[var(--color-text-muted)]">
            {t('exchanges.new.myPost', { post: describePost(assignment, lang) })}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('common.close')}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[17px] text-[var(--color-accent)] active:opacity-60"
        >
          <span aria-hidden="true">✕</span>
        </button>
      </header>

      {!giftOnly && (
        <Segmented<ExchangeKind | 'don'>
          legend={t('exchanges.new.kind')}
          name={`${id}-kind`}
          value={kind}
          options={[
            ['echange', t('exchanges.new.kind.echange')],
            ['cession', t('exchanges.new.kind.cession')],
            ['don', t('exchanges.new.kind.don')],
          ]}
          onChange={(v) => {
            setKind(v)
            setError(null)
          }}
        />
      )}
      {!isGift && (
        <Segmented<ExchangeMode>
          legend={t('exchanges.new.mode')}
          name={`${id}-mode`}
          value={mode}
          options={[
            ['cible', t('exchanges.new.mode.cible')],
            ['cantonade', t('exchanges.new.mode.cantonade')],
          ]}
          onChange={setMode}
        />
      )}

      {isGift && (
        <>
          <label className="flex flex-col gap-1.5">
            <span className="px-1 text-[13px] text-[var(--color-text-muted)]">{t('exchanges.new.colleague')}</span>
            <select value={colleagueId} onChange={(e) => chooseColleague(e.target.value)} className={selectClass}>
              <option value="">{t('common.choose')}</option>
              {giftColleagues.near.length > 0 ? (
                <>
                  <optgroup label={t('exchanges.new.gift.near')}>
                    {giftColleagues.near.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.shortName}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label={t('exchanges.new.gift.others')}>
                    {giftColleagues.others.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.shortName}
                      </option>
                    ))}
                  </optgroup>
                </>
              ) : (
                giftColleagues.others.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.shortName}
                  </option>
                ))
              )}
            </select>
          </label>

          <div role="group" aria-labelledby={`${id}-hours`} className="flex flex-col gap-1.5">
            <span id={`${id}-hours`} className="px-1 text-[13px] text-[var(--color-text-muted)]">
              {t('exchanges.new.gift.hours')}
            </span>
            <div className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] bg-[var(--color-surface)] p-1">
              <button
                type="button"
                aria-label={t('exchanges.new.gift.less')}
                disabled={hours <= GIFT_STEP}
                onClick={() => setHours((h) => Math.max(GIFT_STEP, h - GIFT_STEP))}
                className="flex h-10 w-12 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-bg)] text-[20px] text-[var(--color-accent)] active:opacity-60 disabled:opacity-30"
              >
                <span aria-hidden="true">−</span>
              </button>
              <output aria-live="polite" className="text-[17px] font-semibold tabular-nums">
                {fmtGiftHours(hours, lang)}
              </output>
              <button
                type="button"
                aria-label={t('exchanges.new.gift.more')}
                disabled={hours >= maxHours}
                onClick={() => setHours((h) => Math.min(maxHours, h + GIFT_STEP))}
                className="flex h-10 w-12 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-bg)] text-[20px] text-[var(--color-accent)] active:opacity-60 disabled:opacity-30"
              >
                <span aria-hidden="true">+</span>
              </button>
            </div>
            <p className="px-1 text-[12px] text-[var(--color-text-muted)]">
              {t('exchanges.new.gift.max', { hours: fmtGiftHours(maxHours, lang) })}
            </p>
          </div>
        </>
      )}

      {!isGift && mode === 'cible' && (
        <label className="flex flex-col gap-1.5">
          <span className="px-1 text-[13px] text-[var(--color-text-muted)]">{t('exchanges.new.colleague')}</span>
          <select value={colleagueId} onChange={(e) => chooseColleague(e.target.value)} className={selectClass}>
            <option value="">{t('common.choose')}</option>
            {colleagues.map((d) => (
              <option key={d.id} value={d.id}>
                {d.shortName}
              </option>
            ))}
          </select>
        </label>
      )}

      {needsBackPost && colleagueId !== '' && (
        <label className="flex flex-col gap-1.5">
          <span className="px-1 text-[13px] text-[var(--color-text-muted)]">{t('exchanges.new.backPost')}</span>
          <select
            value={backPostId}
            onChange={(e) => setBackPostId(e.target.value)}
            disabled={!colleaguePosts || colleaguePosts.length === 0}
            className={`${selectClass} disabled:opacity-50`}
          >
            <option value="">
              {t(
                colleaguePosts === null
                  ? 'common.loading'
                  : colleaguePosts.length === 0
                    ? 'exchanges.new.noUpcoming'
                    : 'common.choose',
              )}
            </option>
            {(colleaguePosts ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {describePost(p, lang)}
              </option>
            ))}
          </select>
        </label>
      )}

      <p className="px-1 text-[13px] text-[var(--color-text-muted)]">
        {t(
          isGift
            ? 'exchanges.new.gift.help'
            : mode === 'cantonade'
            ? kind === 'echange'
              ? 'exchanges.new.help.openExchange'
              : 'exchanges.new.help.openCession'
            : kind === 'echange'
              ? 'exchanges.new.help.targetedExchange'
              : 'exchanges.new.help.targetedCession',
        )}
      </p>

      {error && (
        <p role="alert" className="px-1 text-[13px] text-[var(--color-danger)]">
          {t(error)}
        </p>
      )}

      <button
        type="button"
        disabled={!ready || busy}
        onClick={() => void submit()}
        className="w-full rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 py-3 text-[15px] font-medium text-white active:opacity-80 disabled:opacity-40"
      >
        {t(isGift ? 'exchanges.new.gift.submit' : 'exchanges.new.submit')}
      </button>
    </>
  )
}
