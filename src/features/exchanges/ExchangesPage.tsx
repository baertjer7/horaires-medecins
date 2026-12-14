import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import type { Doctor } from '../../domain/types'
import { listDoctors } from '../../lib/api/doctors'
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
import { postLabel } from './postLabel'

type TabKey = 'recues' | 'envoyees' | 'ouvertes' | 'historique'

const STATUS_LABELS: Record<ExchangeStatus, string> = {
  ouverte: 'En attente',
  conclue: 'Conclu',
  refusee: 'Refusée',
  retiree: 'Retirée',
  caduque: 'Caduque',
  annulee: 'Annulée par un admin',
}

const pillClass =
  'rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors active:opacity-60 disabled:opacity-40'
const primaryPill = `${pillClass} bg-[var(--color-accent)] text-white`
const secondaryPill = `${pillClass} bg-[var(--color-bg)] text-[var(--color-accent)]`
const dangerPill = `${pillClass} bg-[var(--color-danger)] text-white`

interface Lists {
  mine: ExchangeRequest[]
  broadcasts: ExchangeRequest[]
  history: ExchangeRequest[]
}

function Card({ text, status, children }: { text: string; status?: ExchangeStatus; children?: ReactNode }) {
  return (
    <li className="flex flex-col gap-2.5 rounded-[var(--radius-lg)] bg-[var(--color-surface)] px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[15px] leading-snug">{text}</p>
        {status && (
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
              status === 'ouverte'
                ? 'bg-[var(--color-accent)]/15 text-[var(--color-accent)]'
                : 'bg-[var(--color-cell)] text-[var(--color-text-muted)]'
            }`}
          >
            {STATUS_LABELS[status]}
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
  const myId = me?.id ?? null
  const [tab, setTab] = useState<TabKey>('recues')
  const [doctors, setDoctors] = useState<Doctor[]>([])
  const [lists, setLists] = useState<Lists | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [offering, setOffering] = useState<{ requestId: string; posts: PostRef[] | null } | null>(null)
  const [confirmCancel, setConfirmCancel] = useState<string | null>(null)

  const reload = useCallback(async () => {
    if (!myId) return
    try {
      const [mine, broadcasts, history] = await Promise.all([
        listMyExchanges(myId),
        listOpenBroadcasts(),
        isAdmin ? listConcludedExchanges() : Promise.resolve([]),
      ])
      setLists({ mine, broadcasts, history })
    } catch {
      setError('Impossible de charger les échanges. Réessayez.')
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

  /** Lance une action ; en cas d'échec, son message (déjà traduit) s'affiche. Rechargement dans tous les cas. */
  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    try {
      await action()
      setOffering(null)
      setConfirmCancel(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Opération impossible pour le moment. Réessayez.')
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
      setError('Impossible de charger vos postes. Réessayez.')
    }
  }

  const tabs: [TabKey, string][] = [
    ['recues', 'Reçues'],
    ['envoyees', 'Envoyées'],
    ['ouvertes', 'Ouvertes à tous'],
    ...(isAdmin ? ([['historique', 'Historique']] as [TabKey, string][]) : []),
  ]

  // ─────────────────────────────────────────── Textes

  function receivedText(r: ExchangeRequest): string {
    const from = name(r.requesterId)
    if (r.mode === 'cible') {
      return r.kind === 'echange'
        ? `${from} vous propose son ${postLabel(r.post)} contre votre ${postLabel(r.targetPost)}`
        : `${from} vous propose de reprendre son ${postLabel(r.post)}`
    }
    return r.takenPost
      ? `Échange avec ${from} : son ${postLabel(r.post)} contre votre ${postLabel(r.takenPost)}`
      : `Vous avez repris le ${postLabel(r.post)} de ${from}`
  }

  function sentText(r: ExchangeRequest): string {
    const base =
      r.mode === 'cible'
        ? r.kind === 'echange'
          ? `Votre ${postLabel(r.post)} contre le ${postLabel(r.targetPost)} de ${name(r.targetDoctorId)}`
          : `Votre ${postLabel(r.post)}, proposé à ${name(r.targetDoctorId)}`
        : r.kind === 'echange'
          ? `Votre ${postLabel(r.post)}, échange proposé à tous`
          : `Votre ${postLabel(r.post)}, cédé à tous`
    return r.status === 'conclue' && r.takerId ? `${base} — repris par ${name(r.takerId)}` : base
  }

  function broadcastText(r: ExchangeRequest): string {
    return r.kind === 'echange'
      ? `${name(r.requesterId)} cherche un échange pour son ${postLabel(r.post)}`
      : `${name(r.requesterId)} cède son ${postLabel(r.post)}`
  }

  function historyText(r: ExchangeRequest): string {
    const back = r.takenPost ? ` contre ${postLabel(r.takenPost)}` : ''
    return `${name(r.requesterId)} → ${name(r.takerId)} : ${postLabel(r.post)}${back}`
  }

  // ─────────────────────────────────────────── Onglets

  function renderReceived(all: ExchangeRequest[]) {
    const list = all.filter(
      (r) => (r.mode === 'cible' && r.targetDoctorId === myId) || (r.takerId === myId && r.requesterId !== myId),
    )
    if (list.length === 0) return <Empty>Aucune demande reçue.</Empty>
    return (
      <ul className="flex flex-col gap-2">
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
                  Accepter
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className={secondaryPill}
                  onClick={() => void run(() => respondExchangeRequest(r.id, false))}
                >
                  Refuser
                </button>
              </div>
            )}
          </Card>
        ))}
      </ul>
    )
  }

  function renderSent(all: ExchangeRequest[]) {
    const list = all.filter((r) => r.requesterId === myId)
    if (list.length === 0) return <Empty>Aucune demande envoyée.</Empty>
    return (
      <ul className="flex flex-col gap-2">
        {list.map((r) => {
          const offers = r.status === 'ouverte' ? r.offers.filter((o) => o.status === 'proposee') : []
          return (
            <Card key={r.id} text={sentText(r)} status={r.status}>
              {offers.length > 0 && (
                <ul aria-label="Offres reçues" className="flex flex-col divide-y divide-[var(--color-separator)]">
                  {offers.map((o) => (
                    <li key={o.id} className="flex items-center justify-between gap-3 py-2">
                      <span className="text-[13px]">
                        {name(o.offererId)} propose son {postLabel(o.offered)}
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        className={primaryPill}
                        onClick={() => void run(() => chooseOffer(o.id))}
                      >
                        Accepter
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
                    Retirer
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
    if (list.length === 0) return <Empty>Aucune demande ouverte à tous.</Empty>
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
                  Vous proposez : {postLabel(o.offered)}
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
                    Reprendre
                  </button>
                </div>
              ) : picking ? (
                <div className="flex flex-col gap-1.5">
                  <p className="text-[13px] text-[var(--color-text-muted)]">Choisissez le poste à proposer :</p>
                  {picking.posts === null ? (
                    <p className="text-[13px] text-[var(--color-text-muted)]">Chargement…</p>
                  ) : picking.posts.filter((p) => !offeredIds.has(p.id)).length === 0 ? (
                    <p className="text-[13px] text-[var(--color-text-muted)]">Aucun poste à venir à proposer.</p>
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
                              {postLabel(p)}
                            </button>
                          </li>
                        ))}
                    </ul>
                  )}
                  <div>
                    <button type="button" className={secondaryPill} onClick={() => setOffering(null)}>
                      Fermer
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
                    Proposer un de mes postes
                  </button>
                </div>
              )}
            </Card>
          )
        })}
      </ul>
    )
  }

  function renderHistory(list: ExchangeRequest[]) {
    if (list.length === 0) return <Empty>Aucun échange conclu.</Empty>
    return (
      <ul className="flex flex-col gap-2">
        {list.map((r) => (
          <Card key={r.id} text={historyText(r)}>
            {confirmCancel === r.id ? (
              <div role="alertdialog" aria-label="Annuler cet échange" className="flex flex-col gap-2">
                <p className="text-[13px]">Les postes reviendront à leurs titulaires d’avant l’échange.</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    className={dangerPill}
                    onClick={() => void run(() => adminCancelExchange(r.id))}
                  >
                    Annuler l’échange
                  </button>
                  <button type="button" className={secondaryPill} onClick={() => setConfirmCancel(null)}>
                    Garder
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
                  Annuler
                </button>
              </div>
            )}
          </Card>
        ))}
      </ul>
    )
  }

  function renderTab(l: Lists) {
    if (tab === 'recues') return renderReceived(l.mine)
    if (tab === 'envoyees') return renderSent(l.mine)
    if (tab === 'ouvertes') return renderBroadcasts(l.broadcasts)
    return renderHistory(l.history)
  }

  return (
    <div className="mx-auto max-w-3xl px-4 pb-6">
      <header className="pb-3 pt-11">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">Échanges</h1>
      </header>

      <div
        role="tablist"
        aria-label="Demandes"
        className="mb-4 flex gap-0.5 overflow-x-auto rounded-[var(--radius-md)] bg-[var(--color-surface)] p-[3px] [scrollbar-width:none]"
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
            className="flex-1 whitespace-nowrap rounded-[calc(var(--radius-md)-3px)] px-3 py-1.5 text-[13px] font-medium text-[var(--color-text-muted)] aria-selected:bg-[var(--color-bg)] aria-selected:text-[var(--color-text)] aria-selected:shadow-[var(--shadow-soft)]"
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="mb-3 rounded-[var(--radius-md)] bg-[var(--color-danger)]/10 px-4 py-2.5 text-[13px] text-[var(--color-danger)]">
          {error}
        </p>
      )}

      <div role="tabpanel">
        {lists === null ? (
          <p className="px-4 py-12 text-center text-[var(--color-text-muted)]">Chargement…</p>
        ) : (
          renderTab(lists)
        )}
      </div>
    </div>
  )
}
