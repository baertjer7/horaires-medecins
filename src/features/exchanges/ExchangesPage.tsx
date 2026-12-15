import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { fmtGiftHours } from '../../domain/format'
import type { GiftStatus, HourGift } from '../../domain/gifts'
import type { Doctor, IsoDate, PostCode } from '../../domain/types'
import { listDoctors } from '../../lib/api/doctors'
import { cancelHourGift, listGifts, respondHourGift } from '../../lib/api/gifts'
import {
  adminCancelExchange,
  chooseOffer,
  listConcludedExchanges,
  listMyExchanges,
  listOpenBroadcasts,
  listUpcomingPosts,
  offerOnRequest,
  respondExchangeRequest,
  takeCession,
  withdrawExchangeRequest,
} from '../../lib/api/exchanges'
import type { ExchangeRequest, ExchangeStatus, PostRef } from '../../lib/api/exchanges'
import { errorKey, useLang, useT } from '../../i18n'
import type { MessageKey } from '../../i18n'
import { describePost } from './postDescription'

type TabKey = 'recues' | 'envoyees' | 'ouvertes' | 'historique'

const pillClass =
  'rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors active:opacity-60 disabled:opacity-40'
const primaryPill = `${pillClass} bg-[var(--color-accent)] text-white`
const secondaryPill = `${pillClass} bg-[var(--color-bg)] text-[var(--color-accent)]`
const dangerPill = `${pillClass} bg-[var(--color-danger)] text-white`

interface Lists {
  mine: ExchangeRequest[]
  broadcasts: ExchangeRequest[]
  history: ExchangeRequest[]
  /** Dons d'heures visibles : les siens, tous pour un admin. */
  gifts: HourGift[]
}

function Card({
  text,
  status,
  giftStatus,
  children,
}: {
  text: string
  status?: ExchangeStatus
  giftStatus?: GiftStatus
  children?: ReactNode
}) {
  const t = useT()
  return (
    <li className="flex flex-col gap-2.5 rounded-[var(--radius-lg)] bg-[var(--color-surface)] px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[15px] leading-snug">{text}</p>
        {(status || giftStatus) && (
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
              status === 'ouverte' || giftStatus === 'en_attente'
                ? 'bg-[var(--color-accent)]/15 text-[var(--color-accent)]'
                : 'bg-[var(--color-cell)] text-[var(--color-text-muted)]'
            }`}
          >
            {giftStatus ? t(`gifts.status.${giftStatus}`) : status ? t(`exchanges.status.${status}`) : ''}
          </span>
        )}
      </div>
      {children}
    </li>
  )
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="px-4 py-12 text-center text-[15px] text-[var(--color-text-muted)]">{children}</p>
}

export default function ExchangesPage() {
  const { doctor: me, isAdmin } = useAuth()
  const { lang } = useLang()
  const t = useT()
  const myId = me?.id ?? null
  const [tab, setTab] = useState<TabKey>('recues')
  const [doctors, setDoctors] = useState<Doctor[]>([])
  const [lists, setLists] = useState<Lists | null>(null)
  const [error, setError] = useState<MessageKey | null>(null)
  const [busy, setBusy] = useState(false)
  const [offering, setOffering] = useState<{ requestId: string; posts: PostRef[] | null } | null>(null)
  const [confirmCancel, setConfirmCancel] = useState<string | null>(null)

  const reload = useCallback(async () => {
    if (!myId) return
    try {
      const [mine, broadcasts, history, gifts] = await Promise.all([
        listMyExchanges(myId),
        listOpenBroadcasts(),
        isAdmin ? listConcludedExchanges() : Promise.resolve([]),
        // Les dons s'ajoutent aux demandes : indisponibles, les échanges restent utilisables.
        listGifts().catch((): HourGift[] => []),
      ])
      setLists({ mine, broadcasts, history, gifts })
    } catch {
      setError('exchanges.loadError')
    }
  }, [myId, isAdmin])

  useEffect(() => {
    let active = true
    listDoctors()
      .then((list) => active && setDoctors(list))
      .catch(() => undefined)
    void reload()
    return () => {
      active = false
    }
  }, [reload])

  const names = useMemo(() => new Map(doctors.map((d) => [d.id, d.shortName])), [doctors])
  const name = (id: string | null) => (id ? (names.get(id) ?? '?') : '?')

  /** Lance une action ; en cas d'échec, son message traduit s'affiche. Rechargement dans tous les cas. */
  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    try {
      await action()
      setOffering(null)
      setConfirmCancel(null)
    } catch (e) {
      setError(errorKey(e, 'exchanges.error.generic'))
    } finally {
      await reload()
      setBusy(false)
    }
  }

  async function startOffer(requestId: string) {
    if (!myId) return
    setError(null)
    setOffering({ requestId, posts: null })
    try {
      const posts = await listUpcomingPosts(myId)
      setOffering((o) => (o?.requestId === requestId ? { requestId, posts } : o))
    } catch {
      setOffering(null)
      setError('exchanges.myPostsError')
    }
  }

  const tabs: [TabKey, string][] = [
    ['recues', t('exchanges.tab.received')],
    ['envoyees', t('exchanges.tab.sent')],
    ['ouvertes', t('exchanges.tab.open')],
    ...(isAdmin ? ([['historique', t('exchanges.tab.history')]] as [TabKey, string][]) : []),
  ]
  const post = (p: PostRef | null) => describePost(p, lang)

  // ─────────────────────────────────────────── Textes

  function receivedText(r: ExchangeRequest): string {
    const from = name(r.requesterId)
    if (r.mode === 'cible') {
      return r.kind === 'echange'
        ? t('exchanges.received.targetedExchange', { from, post: post(r.post), back: post(r.targetPost) })
        : t('exchanges.received.targetedCession', { from, post: post(r.post) })
    }
    return r.takenPost
      ? t('exchanges.received.concludedExchange', { from, post: post(r.post), back: post(r.takenPost) })
      : t('exchanges.received.taken', { from, post: post(r.post) })
  }

  function sentText(r: ExchangeRequest): string {
    const mine = post(r.post)
    const target = name(r.targetDoctorId)
    const base =
      r.mode === 'cible'
        ? r.kind === 'echange'
          ? t('exchanges.sent.targetedExchange', { post: mine, back: post(r.targetPost), name: target })
          : t('exchanges.sent.targetedCession', { post: mine, name: target })
        : r.kind === 'echange'
          ? t('exchanges.sent.openExchange', { post: mine })
          : t('exchanges.sent.openCession', { post: mine })
    return r.status === 'conclue' && r.takerId ? t('exchanges.sent.takenBy', { text: base, name: name(r.takerId) }) : base
  }

  function broadcastText(r: ExchangeRequest): string {
    return t(r.kind === 'echange' ? 'exchanges.open.exchange' : 'exchanges.open.cession', {
      name: name(r.requesterId),
      post: post(r.post),
    })
  }

  function historyText(r: ExchangeRequest): string {
    const params = { from: name(r.requesterId), to: name(r.takerId), post: post(r.post) }
    return r.takenPost
      ? t('exchanges.history.lineBack', { ...params, back: post(r.takenPost) })
      : t('exchanges.history.line', params)
  }

  // ─────────────────────────────────────────── Onglets

  function renderReceived(all: ExchangeRequest[], extra: ReactNode[] = []) {
    const list = all.filter(
      (r) => (r.mode === 'cible' && r.targetDoctorId === myId) || (r.takerId === myId && r.requesterId !== myId),
    )
    if (list.length === 0 && extra.length === 0) return <Empty>{t('exchanges.empty.received')}</Empty>
    return (
      <ul className="flex flex-col gap-2">
        {extra}
        {list.map((r) => (
          <Card key={r.id} text={receivedText(r)} status={r.status}>
            {r.status === 'ouverte' && r.targetDoctorId === myId && (
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  className={primaryPill}
                  onClick={() => void run(() => respondExchangeRequest(r.id, true))}
                >
                  {t('exchanges.accept')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className={secondaryPill}
                  onClick={() => void run(() => respondExchangeRequest(r.id, false))}
                >
                  {t('exchanges.refuse')}
                </button>
              </div>
            )}
          </Card>
        ))}
      </ul>
    )
  }

  function renderSent(all: ExchangeRequest[], extra: ReactNode[] = []) {
    const list = all.filter((r) => r.requesterId === myId)
    if (list.length === 0 && extra.length === 0) return <Empty>{t('exchanges.empty.sent')}</Empty>
    return (
      <ul className="flex flex-col gap-2">
        {extra}
        {list.map((r) => {
          const offers = r.status === 'ouverte' ? r.offers.filter((o) => o.status === 'proposee') : []
          return (
            <Card key={r.id} text={sentText(r)} status={r.status}>
              {offers.length > 0 && (
                <ul aria-label={t('exchanges.offers')} className="flex flex-col divide-y divide-[var(--color-separator)]">
                  {offers.map((o) => (
                    <li key={o.id} className="flex items-center justify-between gap-3 py-2">
                      <span className="text-[13px]">
                        {t('exchanges.offerLine', { name: name(o.offererId), post: post(o.offered) })}
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        className={primaryPill}
                        onClick={() => void run(() => chooseOffer(o.id))}
                      >
                        {t('exchanges.accept')}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {r.status === 'ouverte' && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    className={secondaryPill}
                    onClick={() => void run(() => withdrawExchangeRequest(r.id))}
                  >
                    {t('exchanges.withdraw')}
                  </button>
                </div>
              )}
            </Card>
          )
        })}
      </ul>
    )
  }

  function renderBroadcasts(all: ExchangeRequest[]) {
    const list = all.filter((r) => r.requesterId !== myId)
    if (list.length === 0) return <Empty>{t('exchanges.empty.open')}</Empty>
    return (
      <ul className="flex flex-col gap-2">
        {list.map((r) => {
          const myOffers = r.offers.filter((o) => o.offererId === myId && o.status === 'proposee')
          const offeredIds = new Set(myOffers.map((o) => o.offered?.id))
          const picking = offering?.requestId === r.id ? offering : null
          return (
            <Card key={r.id} text={broadcastText(r)}>
              {myOffers.map((o) => (
                <p key={o.id} className="text-[13px] text-[var(--color-text-muted)]">
                  {t('exchanges.youOffer', { post: post(o.offered) })}
                </p>
              ))}
              {r.kind === 'cession' ? (
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    className={primaryPill}
                    onClick={() => void run(() => takeCession(r.id))}
                  >
                    {t('exchanges.take')}
                  </button>
                </div>
              ) : picking ? (
                <div className="flex flex-col gap-1.5">
                  <p className="text-[13px] text-[var(--color-text-muted)]">{t('exchanges.choosePost')}</p>
                  {picking.posts === null ? (
                    <p className="text-[13px] text-[var(--color-text-muted)]">{t('common.loading')}</p>
                  ) : picking.posts.filter((p) => !offeredIds.has(p.id)).length === 0 ? (
                    <p className="text-[13px] text-[var(--color-text-muted)]">{t('exchanges.noUpcoming')}</p>
                  ) : (
                    <ul className="flex flex-col gap-1">
                      {picking.posts
                        .filter((p) => !offeredIds.has(p.id))
                        .map((p) => (
                          <li key={p.id}>
                            <button
                              type="button"
                              disabled={busy}
                              className="w-full rounded-[var(--radius-md)] bg-[var(--color-bg)] px-3 py-2 text-left text-[15px] active:opacity-60 disabled:opacity-40"
                              onClick={() => void run(() => offerOnRequest(r.id, p.id))}
                            >
                              {post(p)}
                            </button>
                          </li>
                        ))}
                    </ul>
                  )}
                  <div>
                    <button type="button" className={secondaryPill} onClick={() => setOffering(null)}>
                      {t('common.close')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    className={primaryPill}
                    onClick={() => void startOffer(r.id)}
                  >
                    {t('exchanges.offerMine')}
                  </button>
                </div>
              )}
            </Card>
          )
        })}
      </ul>
    )
  }

  function renderHistory(list: ExchangeRequest[], extra: ReactNode[] = []) {
    if (list.length === 0 && extra.length === 0) return <Empty>{t('exchanges.empty.history')}</Empty>
    return (
      <ul className="flex flex-col gap-2">
        {extra}
        {list.map((r) => (
          <Card key={r.id} text={historyText(r)}>
            {confirmCancel === r.id ? (
              <div role="alertdialog" aria-label={t('exchanges.cancel.dialog')} className="flex flex-col gap-2">
                <p className="text-[13px]">{t('exchanges.cancel.explain')}</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    className={dangerPill}
                    onClick={() => void run(() => adminCancelExchange(r.id))}
                  >
                    {t('exchanges.cancel.confirm')}
                  </button>
                  <button type="button" className={secondaryPill} onClick={() => setConfirmCancel(null)}>
                    {t('common.keep')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  className={secondaryPill}
                  onClick={() => setConfirmCancel(r.id)}
                >
                  {t('common.cancel')}
                </button>
              </div>
            )}
          </Card>
        ))}
      </ul>
    )
  }

  // ─────────────────────────────────────────── Dons d'heures

  const giftPost = (g: HourGift) => describePost({ date: g.date as IsoDate, post: g.post as PostCode }, lang)
  const giftHours = (g: HourGift) => fmtGiftHours(g.hours, lang)

  function giftCard(g: HourGift, mode: 'received' | 'sent' | 'history') {
    const text =
      mode === 'received'
        ? t('gifts.received', { from: name(g.giverId), hours: giftHours(g), post: giftPost(g) })
        : mode === 'sent'
          ? t('gifts.sent', { name: name(g.receiverId), hours: giftHours(g), post: giftPost(g) })
          : t('gifts.history', { from: name(g.giverId), to: name(g.receiverId), hours: giftHours(g), post: giftPost(g) })
    const active = g.status === 'en_attente' || g.status === 'acceptee'
    return (
      <Card key={`gift-${g.id}`} text={text} giftStatus={g.status}>
        {mode === 'received' && g.status === 'en_attente' && (
          <div className="flex gap-2">
            <button type="button" disabled={busy} className={primaryPill} onClick={() => void run(() => respondHourGift(g.id, true))}>
              {t('exchanges.accept')}
            </button>
            <button type="button" disabled={busy} className={secondaryPill} onClick={() => void run(() => respondHourGift(g.id, false))}>
              {t('exchanges.refuse')}
            </button>
          </div>
        )}
        {mode === 'sent' && g.status === 'en_attente' && (
          <div className="flex gap-2">
            <button type="button" disabled={busy} className={secondaryPill} onClick={() => void run(() => cancelHourGift(g.id))}>
              {t('gifts.withdraw')}
            </button>
          </div>
        )}
        {mode === 'history' && active &&
          (confirmCancel === g.id ? (
            <div role="alertdialog" aria-label={t('gifts.cancel.dialog')} className="flex flex-col gap-2">
              <p className="text-[13px]">{t('gifts.cancel.explain')}</p>
              <div className="flex gap-2">
                <button type="button" disabled={busy} className={dangerPill} onClick={() => void run(() => cancelHourGift(g.id))}>
                  {t('gifts.cancel.confirm')}
                </button>
                <button type="button" className={secondaryPill} onClick={() => setConfirmCancel(null)}>
                  {t('common.keep')}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              <button type="button" disabled={busy} className={secondaryPill} onClick={() => setConfirmCancel(g.id)}>
                {t('common.cancel')}
              </button>
            </div>
          ))}
      </Card>
    )
  }

  function renderTab(l: Lists) {
    if (tab === 'recues') {
      return renderReceived(l.mine, l.gifts.filter((g) => g.receiverId === myId).map((g) => giftCard(g, 'received')))
    }
    if (tab === 'envoyees') {
      return renderSent(l.mine, l.gifts.filter((g) => g.giverId === myId).map((g) => giftCard(g, 'sent')))
    }
    if (tab === 'ouvertes') return renderBroadcasts(l.broadcasts)
    return renderHistory(l.history, l.gifts.map((g) => giftCard(g, 'history')))
  }

  return (
    <div className="mx-auto max-w-3xl px-4 pb-6">
      <header className="pb-3 pt-11">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">{t('exchanges.title')}</h1>
      </header>

      <div
        role="tablist"
        aria-label={t('exchanges.tabs')}
        className="mb-4 flex flex-wrap gap-0.5 rounded-[var(--radius-md)] bg-[var(--color-surface)] p-[3px]"
      >
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => {
              setTab(key)
              setOffering(null)
              setConfirmCancel(null)
            }}
            className="min-w-[40%] flex-1 rounded-[calc(var(--radius-md)-3px)] px-3 py-1.5 text-[13px] sm:min-w-0 sm:whitespace-nowrap font-medium text-[var(--color-text-muted)] aria-selected:bg-[var(--color-bg)] aria-selected:text-[var(--color-text)] aria-selected:shadow-[var(--shadow-soft)]"
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="mb-3 rounded-[var(--radius-md)] bg-[var(--color-danger)]/10 px-4 py-2.5 text-[13px] text-[var(--color-danger)]">
          {t(error)}
        </p>
      )}

      <div role="tabpanel">
        {lists === null ? (
          <p className="px-4 py-12 text-center text-[var(--color-text-muted)]">{t('common.loading')}</p>
        ) : (
          renderTab(lists)
        )}
      </div>
    </div>
  )
}
