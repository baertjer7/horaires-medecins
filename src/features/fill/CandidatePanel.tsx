import type { CSSProperties, SyntheticEvent } from 'react'
import { weekday } from '../../domain/calendar'
import { colorVar } from '../../domain/doctors'
import { fmtPct, fmtScore } from '../../domain/format'
import type { Candidate, Indicator } from '../../domain/suggest'
import type { Doctor, IsoDate, PostCode } from '../../domain/types'
import { MONTH_NAMES, POST_LABELS, WEEKDAYS } from '../planning/MonthGrid'

const INDICATOR_LABELS: Record<Indicator, string> = {
  pctWeekend: 'week-end',
  pctHoliday: 'férié',
  pctNight: 'nuit',
  penibilite: 'pénibilité',
}

/** « samedi 9 janvier — Poste 2 jour ». */
export function postTitle(date: IsoDate, post: PostCode): string {
  const day = Number(date.slice(8))
  const month = MONTH_NAMES[Number(date.slice(5, 7)) - 1]
  return `${WEEKDAYS[weekday(date) - 1]} ${day} ${month} — ${POST_LABELS[post]}`
}

/** « Bernard — week-end 17 % → 19 % (groupe 20 %) ». */
export function projection(name: string, c: Candidate): string {
  const fmt = c.indicator === 'penibilite' ? fmtScore : fmtPct
  return `${name} — ${INDICATOR_LABELS[c.indicator]} ${fmt(c.before)} → ${fmt(c.after)} (groupe ${fmt(c.group)})`
}

function badges(c: Candidate): string[] {
  const list: string[] = []
  if (c.onLeave) list.push('En congé')
  if (c.hasDesiderata) list.push('Desiderata')
  if (c.alreadyThatDay) list.push('Déjà de garde ce jour')
  if (c.lastYearSameHoliday) list.push('A fait ce férié l’an dernier')
  if (c.indicator === 'pctHoliday') {
    list.push(`${c.holidaysThisYear} férié${c.holidaysThisYear > 1 ? 's' : ''} cette année`)
  }
  return list
}

function Dot({ color }: { color: string }) {
  return (
    <span
      aria-hidden="true"
      className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--dot-color)]"
      style={{ '--dot-color': colorVar(color) } as CSSProperties}
    />
  )
}

const rowClass =
  'flex w-full items-start gap-2.5 rounded-[var(--radius-md)] px-3 py-2.5 text-left transition-colors hover:bg-[var(--color-surface)] active:opacity-60 aria-[current=true]:bg-[var(--color-surface)]'

/** Les gestes dans le panneau ne doivent pas faire changer de mois. */
const stop = (e: SyntheticEvent) => e.stopPropagation()

export interface CandidatePanelProps {
  date: IsoDate
  post: PostCode
  /** Titulaire actuel du poste (`null` : vide). */
  currentDoctorId: string | null
  /** `null` : statistiques de l'année en cours de chargement. */
  candidates: Candidate[] | null
  externals: Doctor[]
  doctorsById: Map<string, Doctor>
  onChoose(doctorId: string | null): void
  onClose(): void
}

/** Choix du médecin d'un poste : panneau à droite (≥ 1024 px) ou feuille basse (mobile). */
export default function CandidatePanel({
  date,
  post,
  currentDoctorId,
  candidates,
  externals,
  doctorsById,
  onChoose,
  onClose,
}: CandidatePanelProps) {
  const title = postTitle(date, post)
  const current = currentDoctorId ? doctorsById.get(currentDoctorId) : undefined
  return (
    <>
      <div aria-hidden="true" onClick={onClose} className="fixed inset-0 z-30 bg-black/20 lg:hidden" />
      <aside
        role="dialog"
        aria-label={title}
        onTouchStart={stop}
        onTouchEnd={stop}
        className="fixed inset-x-0 bottom-0 z-40 max-h-[75vh] overflow-y-auto rounded-t-[var(--radius-lg)] bg-[var(--color-bg)] px-3 pb-[calc(var(--space-6)+env(safe-area-inset-bottom))] pt-3 shadow-[var(--shadow-soft)] lg:sticky lg:top-4 lg:z-auto lg:max-h-[calc(100vh-2rem)] lg:w-[360px] lg:shrink-0 lg:rounded-[var(--radius-lg)] lg:bg-[var(--color-surface)] lg:pb-3"
      >
        <header className="flex items-start justify-between gap-2 px-2 pb-2">
          <div className="min-w-0">
            <h2 className="text-[17px] font-semibold first-letter:uppercase">{title}</h2>
            <p className="text-[13px] text-[var(--color-text-muted)]">
              {current ? `Actuellement : ${current.shortName}` : 'Poste vide'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-full px-3 py-1 text-[15px] font-medium text-[var(--color-accent)] active:opacity-60"
          >
            Fermer
          </button>
        </header>

        {candidates === null ? (
          <p className="px-2 py-6 text-center text-[13px] text-[var(--color-text-muted)]">Chargement…</p>
        ) : (
          <ul aria-label="Candidats" className="flex flex-col">
            {candidates.map((c) => {
              const d = doctorsById.get(c.doctorId)
              if (!d) return null
              const tags = badges(c)
              return (
                <li key={c.doctorId}>
                  <button
                    type="button"
                    aria-current={c.doctorId === currentDoctorId ? 'true' : undefined}
                    onClick={() => onChoose(c.doctorId)}
                    className={rowClass}
                  >
                    <span className="mt-1.5">
                      <Dot color={d.color} />
                    </span>
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="text-[15px] tabular-nums">{projection(d.shortName, c)}</span>
                      {tags.length > 0 && (
                        <span className="flex flex-wrap gap-1">
                          {tags.map((t) => (
                            <span
                              key={t}
                              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                t === 'En congé' || t === 'Desiderata' || t === 'Déjà de garde ce jour'
                                  ? 'bg-[var(--color-alert)]/15 text-[var(--color-holiday-text)]'
                                  : 'bg-[var(--color-cell)] text-[var(--color-text-muted)]'
                              }`}
                            >
                              {t}
                            </span>
                          ))}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}

        {externals.length > 0 && (
          <section aria-label="Médecins extérieurs" className="mt-3">
            <h3 className="px-3 pb-1 text-[13px] font-medium uppercase tracking-wide text-[var(--color-text-muted)]">
              Médecins extérieurs
            </h3>
            <ul className="flex flex-col">
              {externals.map((d) => (
                <li key={d.id}>
                  <button
                    type="button"
                    aria-current={d.id === currentDoctorId ? 'true' : undefined}
                    onClick={() => onChoose(d.id)}
                    className={rowClass}
                  >
                    <span className="mt-1.5">
                      <Dot color={d.color} />
                    </span>
                    <span className="text-[15px]">{d.shortName}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <button
          type="button"
          onClick={() => onChoose(null)}
          className="mt-3 w-full rounded-[var(--radius-md)] px-3 py-2.5 text-[15px] font-medium text-[var(--color-danger)] transition-colors hover:bg-[var(--color-surface)] active:opacity-60"
        >
          Laisser vide
        </button>
      </aside>
    </>
  )
}
