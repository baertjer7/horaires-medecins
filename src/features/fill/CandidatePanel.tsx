import type { SyntheticEvent } from 'react'
import { weekday } from '../../domain/calendar'
import { fmtDelta, fmtPct, fmtScore } from '../../domain/format'
import { candidateGap, type Candidate, type Indicator } from '../../domain/suggest'
import type { Doctor, IsoDate, PostCode } from '../../domain/types'
import { MONTH_NAMES, POST_LABELS, WEEKDAYS } from '../planning/MonthGrid'

const GAP_LABELS: Record<Indicator, string> = {
  pctWeekend: 'week-ends',
  pctHoliday: 'fériés',
  pctNight: 'nuits',
  penibilite: 'pénibilité',
}

/** Nombre de suggestions placées en tête du menu. */
export const SUGGESTION_COUNT = 3

const INDICATOR_LABELS: Record<Indicator, string> = {
  pctWeekend: 'week-end',
  pctHoliday: 'férié',
  pctNight: 'nuit',
  penibilite: 'pénibilité',
}

/** « Bernard — week-end 17 % → 19 % (groupe 20 %) ». */
export function projection(name: string, c: Candidate): string {
  const fmt = c.indicator === 'penibilite' ? fmtScore : fmtPct
  return `${name} — ${INDICATOR_LABELS[c.indicator]} ${fmt(c.before)} → ${fmt(c.after)} (groupe ${fmt(c.group)})`
}

/** « · pas encore arrivé » / « · parti » si le médecin est hors de sa période à cette date. */
export function periodSuffix(d: Doctor, date: IsoDate): string {
  if (d.startDate > date) return ' · pas encore arrivé'
  if (d.endDate !== null && d.endDate < date) return ' · parti'
  return ''
}

/** « samedi 9 janvier — Poste 2 jour ». */
export function postTitle(date: IsoDate, post: PostCode): string {
  const day = Number(date.slice(8))
  const month = MONTH_NAMES[Number(date.slice(5, 7)) - 1]
  return `${WEEKDAYS[weekday(date) - 1]} ${day} ${month} — ${POST_LABELS[post]}`
}

/** « −8 pts nuits », « 0 pt week-ends », « −0,12 pénibilité » ; `null` si l'écart est inconnu. */
export function gapLabel(c: Candidate): string | null {
  const gap = candidateGap(c)
  if (gap === null) return null
  if (c.indicator === 'penibilite') {
    const delta = fmtDelta(gap, 2)
    return `${delta === '±0' ? '0,00' : delta} ${GAP_LABELS.penibilite}`
  }
  const delta = fmtDelta(gap, 0)
  return delta === '±0' ? `0 pt ${GAP_LABELS[c.indicator]}` : `${delta} pts ${GAP_LABELS[c.indicator]}`
}

/** Libellé d'une entrée du menu : « Dupont (−8 pts nuits) · congé · desiderata ». */
export function optionLabel(name: string, c: Candidate): string {
  const gap = gapLabel(c)
  const tags: string[] = []
  if (c.onLeave) tags.push('congé')
  if (c.hasDesiderata) tags.push('desiderata')
  if (c.alreadyThatDay) tags.push('déjà ce jour')
  if (c.lastYearSameHoliday) tags.push('férié l’an dernier')
  return [gap ? `${name} (${gap})` : name, ...tags].join(' · ')
}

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
  /** Médecins non extérieurs hors de leur période à cette date : toujours attribuables. */
  outOfPeriod: Doctor[]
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
  outOfPeriod,
  doctorsById,
  onChoose,
  onClose,
}: CandidatePanelProps) {
  const title = postTitle(date, post)
  const current = currentDoctorId ? doctorsById.get(currentDoctorId) : undefined
  const known = (candidates ?? []).filter((c) => doctorsById.has(c.doctorId))
  const suggestions = known.slice(0, SUGGESTION_COUNT)
  const others = known.slice(SUGGESTION_COUNT)
  const currentCandidate = candidates?.find((c) => c.doctorId === currentDoctorId)
  const otherOptions = [
    ...others.map((c) => {
      const d = doctorsById.get(c.doctorId)!
      return { id: d.id, displayName: d.displayName, label: optionLabel(d.shortName, c) }
    }),
    ...outOfPeriod.map((d) => ({
      id: d.id, displayName: d.displayName, label: `${d.shortName}${periodSuffix(d, date)}`,
    })),
  ].sort((a, b) => a.displayName.localeCompare(b.displayName, 'fr'))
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
          <select
            aria-label="Médecin du shift"
            value={currentDoctorId ?? ''}
            onChange={(e) => onChoose(e.target.value === '' ? null : e.target.value)}
            className="w-full rounded-[var(--radius-md)] bg-[var(--color-bg)] px-3 py-2.5 text-[16px] lg:bg-[var(--color-cell)]"
          >
            <option value="">Laisser vide</option>
            {suggestions.length > 0 && (
              <optgroup label="Suggestions">
                {suggestions.map((c) => (
                  <option key={c.doctorId} value={c.doctorId}>
                    {optionLabel(doctorsById.get(c.doctorId)?.shortName ?? '?', c)}
                  </option>
                ))}
              </optgroup>
            )}
            {otherOptions.length > 0 && (
              <optgroup label="Autres médecins">
                {otherOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </optgroup>
            )}
            {externals.length > 0 && (
              <optgroup label="Médecins extérieurs">
                {externals.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.shortName}
                    {d.startDate > date || (d.endDate !== null && d.endDate < date) ? ' (hors période)' : ''}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        )}
        {currentCandidate && current && (
          <div className="px-2 pt-2 text-[13px] text-[var(--color-text-muted)]">
            <p className="tabular-nums">{projection(current.shortName, currentCandidate)}</p>
            {currentCandidate.indicator === 'pctHoliday' && (
              <p>
                {currentCandidate.holidaysThisYear} férié{currentCandidate.holidaysThisYear > 1 ? 's' : ''} cette année
              </p>
            )}
          </div>
        )}
      </aside>
    </>
  )
}
