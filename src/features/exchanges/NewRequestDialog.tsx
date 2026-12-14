import { useEffect, useId, useMemo, useState } from 'react'
import { todayIso } from '../../domain/doctors'
import type { Assignment, Doctor } from '../../domain/types'
import { createExchangeRequest, listUpcomingPosts } from '../../lib/api/exchanges'
import type { ExchangeKind, ExchangeMode, PostRef } from '../../lib/api/exchanges'
import { postLabel } from './postLabel'

export interface NewRequestDialogProps {
  /** Le poste du médecin connecté à échanger ou céder. */
  assignment: Assignment
  doctors: Doctor[]
  meId: string
  onClose(): void
  onCreated(): void
}

const segmentClass =
  'flex flex-1 cursor-pointer items-center justify-center rounded-[calc(var(--radius-md)-3px)] px-3 py-1.5 text-[13px] font-medium text-[var(--color-text-muted)] has-[:checked]:bg-[var(--color-bg)] has-[:checked]:text-[var(--color-text)] has-[:checked]:shadow-[var(--shadow-soft)] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--color-accent)]'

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

/** Nouvelle demande : Échanger / Céder × À un collègue / À tous. */
export default function NewRequestDialog({ assignment, doctors, meId, onClose, onCreated }: NewRequestDialogProps) {
  const id = useId()
  const [kind, setKind] = useState<ExchangeKind>('echange')
  const [mode, setMode] = useState<ExchangeMode>('cible')
  const [colleagueId, setColleagueId] = useState('')
  const [posts, setPosts] = useState<{ doctorId: string; list: PostRef[] } | null>(null)
  const [backPostId, setBackPostId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const today = todayIso()
  const colleagues = useMemo(
    () =>
      doctors
        .filter((d) => d.id !== meId && !d.isExternal && (d.endDate === null || d.endDate >= today))
        .sort((x, y) => x.shortName.localeCompare(y.shortName, 'fr')),
    [doctors, meId, today],
  )

  const needsBackPost = kind === 'echange' && mode === 'cible'

  useEffect(() => {
    if (!needsBackPost || !colleagueId) return
    let active = true
    listUpcomingPosts(colleagueId)
      .then((list) => active && setPosts({ doctorId: colleagueId, list }))
      .catch(() => active && setError('Impossible de charger les postes de ce collègue. Réessayez.'))
    return () => {
      active = false
    }
  }, [needsBackPost, colleagueId])

  const colleaguePosts = posts?.doctorId === colleagueId ? posts.list : null

  const ready = mode === 'cantonade' || (colleagueId !== '' && (!needsBackPost || backPostId !== ''))

  function chooseColleague(value: string) {
    setColleagueId(value)
    setBackPostId('')
    setError(null)
  }

  async function submit() {
    setBusy(true)
    setError(null)
    try {
      await createExchangeRequest({
        assignmentId: assignment.id,
        kind,
        mode,
        targetDoctorId: mode === 'cible' ? colleagueId : null,
        targetAssignmentId: needsBackPost ? backPostId : null,
      })
      onCreated()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Opération impossible pour le moment. Réessayez.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div aria-hidden="true" onClick={onClose} className="fixed inset-0 z-30 bg-black/20" />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        className="fixed inset-x-0 bottom-0 z-40 flex max-h-[85vh] flex-col gap-4 overflow-y-auto rounded-t-[var(--radius-lg)] bg-[var(--color-bg)] px-4 pb-[calc(var(--space-6)+env(safe-area-inset-bottom))] pt-4 shadow-[var(--shadow-soft)] lg:inset-x-auto lg:bottom-auto lg:left-1/2 lg:top-1/2 lg:w-[420px] lg:-translate-x-1/2 lg:-translate-y-1/2 lg:rounded-[var(--radius-lg)] lg:pb-4"
      >
        <header className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 id={`${id}-title`} className="text-[17px] font-semibold">
              Échanger ou céder
            </h2>
            <p className="text-[13px] text-[var(--color-text-muted)]">Mon poste : {postLabel(assignment)}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-full px-3 py-1 text-[15px] font-medium text-[var(--color-accent)] active:opacity-60"
          >
            Fermer
          </button>
        </header>

        <Segmented<ExchangeKind>
          legend="Type de demande"
          name={`${id}-kind`}
          value={kind}
          options={[
            ['echange', 'Échanger'],
            ['cession', 'Céder'],
          ]}
          onChange={setKind}
        />
        <Segmented<ExchangeMode>
          legend="Destinataire"
          name={`${id}-mode`}
          value={mode}
          options={[
            ['cible', 'À un collègue'],
            ['cantonade', 'À tous'],
          ]}
          onChange={setMode}
        />

        {mode === 'cible' && (
          <label className="flex flex-col gap-1.5">
            <span className="px-1 text-[13px] text-[var(--color-text-muted)]">Collègue</span>
            <select value={colleagueId} onChange={(e) => chooseColleague(e.target.value)} className={selectClass}>
              <option value="">Choisir…</option>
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
            <span className="px-1 text-[13px] text-[var(--color-text-muted)]">Son poste en retour</span>
            <select
              value={backPostId}
              onChange={(e) => setBackPostId(e.target.value)}
              disabled={!colleaguePosts || colleaguePosts.length === 0}
              className={`${selectClass} disabled:opacity-50`}
            >
              <option value="">
                {colleaguePosts === null ? 'Chargement…' : colleaguePosts.length === 0 ? 'Aucun poste à venir' : 'Choisir…'}
              </option>
              {(colleaguePosts ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {postLabel(p)}
                </option>
              ))}
            </select>
          </label>
        )}

        <p className="px-1 text-[13px] text-[var(--color-text-muted)]">
          {mode === 'cantonade'
            ? kind === 'echange'
              ? 'Tous les collègues sont prévenus et peuvent proposer un de leurs postes ; vous choisirez.'
              : 'Tous les collègues sont prévenus ; le premier qui reprend le poste l’obtient.'
            : kind === 'echange'
              ? 'Votre collègue reçoit la demande et peut l’accepter ou la refuser.'
              : 'Votre collègue reçoit la demande de reprendre votre poste.'}
        </p>

        {error && (
          <p role="alert" className="px-1 text-[13px] text-[var(--color-danger)]">
            {error}
          </p>
        )}

        <button
          type="button"
          disabled={!ready || busy}
          onClick={() => void submit()}
          className="w-full rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 py-3 text-[15px] font-medium text-white active:opacity-80 disabled:opacity-40"
        >
          Envoyer la demande
        </button>
      </section>
    </>
  )
}
