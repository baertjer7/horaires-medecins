import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { belgianHolidays } from '../../domain/calendar'
import type { IsoDate, Settings } from '../../domain/types'
import {
  createSchoolHoliday,
  deleteSchoolHoliday,
  getSchoolHolidayRows,
  updateSchoolHoliday,
} from '../../lib/api/leave'
import type { SchoolHolidayRow } from '../../lib/api/leave'
import { getSettings, saveSettings } from '../../lib/api/settings'
import { MONTH_NAMES } from '../planning/MonthGrid'

const SAVE_ERROR = 'Impossible d’enregistrer. Réessayez.'

const rowClass = 'flex items-center justify-between gap-3 px-4 py-2.5'
const inputClass =
  'rounded-[var(--radius-sm)] bg-[var(--color-bg)] px-3 py-1.5 text-right outline-none focus:ring-2 focus:ring-[var(--color-accent)]'
const dateInputClass =
  'min-w-0 rounded-[var(--radius-sm)] bg-[var(--color-bg)] px-3 py-1.5 outline-none focus:ring-2 focus:ring-[var(--color-accent)]'
const actionClass =
  'shrink-0 rounded-full px-3 py-1.5 text-[15px] font-medium text-[var(--color-accent)] hover:bg-[var(--color-bg)] active:opacity-60 disabled:opacity-40'
const dangerActionClass = actionClass.replace('text-[var(--color-accent)]', 'text-[var(--color-danger)]')

// ─────────────────────────────────────────────────────────────── Nombres (virgule française)

function parseNumber(text: string): number {
  const t = text.trim().replace(',', '.')
  return t === '' ? Number.NaN : Number(t)
}

const formatNumber = (n: number): string => String(n).replace('.', ',')

const dayLabel = (date: IsoDate): string => `${Number(date.slice(8, 10))} ${MONTH_NAMES[Number(date.slice(5, 7)) - 1]}`
const longDate = (date: IsoDate): string => `${dayLabel(date)} ${date.slice(0, 4)}`

// ─────────────────────────────────────────────────────────────── Présentation

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className="px-1 text-[13px] font-semibold uppercase text-[var(--color-text-muted)]">
        {title}
      </h2>
      {hint && <p className="px-1 text-[13px] text-[var(--color-text-muted)]">{hint}</p>}
      <div className="overflow-hidden rounded-[var(--radius-lg)] bg-[var(--color-surface)]">{children}</div>
    </section>
  )
}

// ─────────────────────────────────────────────────────────────── Sections numériques

interface FieldSpec {
  key: string
  label: string
  min: number
  max: number
  message: string
  suffix?: string
}

/** Liste de champs numériques validés ; « Enregistrer » n'écrit que si tout est valide. */
function NumberSection<T extends object>({
  title,
  hint,
  fields,
  values,
  crossCheck,
  onSave,
}: {
  title: string
  hint?: string
  fields: FieldSpec[]
  values: T
  /** Contrainte entre champs : renvoie un message par clé fautive. */
  crossCheck?: (parsed: Record<string, number>) => Record<string, string>
  onSave(values: T): Promise<void>
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((f) => [f.key, formatNumber((values as Record<string, number>)[f.key])])),
  )
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const idPrefix = useId()

  const parsed = Object.fromEntries(fields.map((f) => [f.key, parseNumber(drafts[f.key])]))
  const cross = crossCheck?.(parsed) ?? {}
  const errors: Record<string, string | undefined> = {}
  for (const f of fields) {
    const n = parsed[f.key]
    errors[f.key] = Number.isNaN(n) || n < f.min || n > f.max ? f.message : cross[f.key]
  }
  const valid = fields.every((f) => !errors[f.key])

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!valid) return
    setStatus('saving')
    try {
      await onSave({ ...values, ...parsed } as T)
      setStatus('saved')
    } catch {
      setStatus('error')
    }
  }

  return (
    <Section title={title} hint={hint}>
      <form onSubmit={(e) => void save(e)}>
        <ul className="divide-y divide-[var(--color-bg)]">
          {fields.map((f) => (
            <li key={f.key} className={rowClass}>
              <label htmlFor={`${idPrefix}-${f.key}`} className="flex-1">
                {f.label}
              </label>
              <span className="flex items-center gap-1.5">
                <input
                  id={`${idPrefix}-${f.key}`}
                  inputMode="decimal"
                  value={drafts[f.key]}
                  aria-invalid={errors[f.key] ? true : undefined}
                  onChange={(e) => {
                    setDrafts({ ...drafts, [f.key]: e.target.value })
                    setStatus('idle')
                  }}
                  className={`${inputClass} w-20`}
                />
                {f.suffix && <span className="text-[var(--color-text-muted)]">{f.suffix}</span>}
              </span>
              {errors[f.key] && <span className="text-[13px] text-[var(--color-danger)]">{errors[f.key]}</span>}
            </li>
          ))}
        </ul>
        <div className="flex items-center justify-between gap-3 px-4 py-2.5">
          <p
            role={status === 'error' ? 'alert' : undefined}
            className={`text-[13px] ${status === 'error' ? 'text-[var(--color-danger)]' : 'text-[var(--color-text-muted)]'}`}
          >
            {status === 'error' ? SAVE_ERROR : status === 'saved' ? 'Enregistré' : ''}
          </p>
          <button type="submit" disabled={!valid || status === 'saving'} className={actionClass}>
            Enregistrer
          </button>
        </div>
      </form>
    </Section>
  )
}

const HOURS_FIELDS: FieldSpec[] = [
  ['J1', 'J1 · jour, poste 1'],
  ['J2', 'J2 · jour, poste 2'],
  ['J3', 'J3 · jour, 9 h'],
  ['N1', 'N1 · nuit, poste 1'],
  ['N2', 'N2 · nuit, poste 2'],
].map(([key, label]) => ({ key, label, min: 1, max: 24, message: 'Entre 1 et 24 heures', suffix: 'h' }))

const COEFFICIENT_LABELS: [keyof Settings['coefficients'], string][] = [
  ['ferie', 'Jour férié'],
  ['weekend', 'Week-end'],
  ['lundi', 'Lundi (jour)'],
  ['vendredi', 'Vendredi (jour)'],
  ['nuit_semaine', 'Nuit du lundi au jeudi'],
  ['mercredi', 'Mercredi (jour)'],
  ['mardi', 'Mardi (jour)'],
  ['jeudi', 'Jeudi (jour)'],
]
const COEFFICIENT_FIELDS: FieldSpec[] = COEFFICIENT_LABELS.map(([key, label]) => ({
  key, label, min: 0.5, max: 5, message: 'Entre 0,5 et 5', suffix: '×',
}))

const THRESHOLD_FIELDS: FieldSpec[] = [
  { key: 'pct_orange', label: 'Écart en points de % · orange', min: 0, max: 100, message: 'Entre 0 et 100' },
  { key: 'pct_rouge', label: 'Écart en points de % · rouge', min: 0, max: 100, message: 'Entre 0 et 100' },
  { key: 'pen_orange', label: 'Écart de pénibilité · orange', min: 0, max: 1, message: 'Entre 0 et 1' },
  { key: 'pen_rouge', label: 'Écart de pénibilité · rouge', min: 0, max: 1, message: 'Entre 0 et 1' },
]

const thresholdOrder = (p: Record<string, number>): Record<string, string> => {
  const errors: Record<string, string> = {}
  if (p.pct_rouge < p.pct_orange) errors.pct_rouge = 'Au moins le seuil orange'
  if (p.pen_rouge < p.pen_orange) errors.pen_rouge = 'Au moins le seuil orange'
  return errors
}

// ─────────────────────────────────────────────────────────────── Jours fériés

function HolidaysSection({
  overrides,
  onChange,
}: {
  overrides: Settings['holidayOverrides']
  onChange(next: Settings['holidayOverrides']): Promise<void>
}) {
  const thisYear = new Date().getFullYear()
  const [year, setYear] = useState(thisYear)
  const [newDate, setNewDate] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const holidays = useMemo(
    () => [...belgianHolidays(year, overrides)].sort(([a], [b]) => (a < b ? -1 : 1)),
    [year, overrides],
  )
  const removed = useMemo(() => {
    const standard = belgianHolidays(year, { added: [], removed: [] })
    return overrides.removed
      .filter((d) => d.startsWith(`${year}-`))
      .sort()
      .map((d) => [d, standard.get(d) ?? 'Jour férié'] as const)
  }, [year, overrides])

  async function apply(next: Settings['holidayOverrides']) {
    setBusy(true)
    setError(null)
    try {
      await onChange(next)
    } catch {
      setError(SAVE_ERROR)
    } finally {
      setBusy(false)
    }
  }

  const remove = (d: IsoDate) =>
    apply(
      overrides.added.includes(d)
        ? { added: overrides.added.filter((x) => x !== d), removed: overrides.removed }
        : { added: overrides.added, removed: [...new Set([...overrides.removed, d])] },
    )
  const restore = (d: IsoDate) =>
    apply({ added: overrides.added, removed: overrides.removed.filter((x) => x !== d) })

  async function add(e: FormEvent) {
    e.preventDefault()
    if (!newDate) return
    if (overrides.removed.includes(newDate)) await restore(newDate)
    else if (holidays.some(([d]) => d === newDate)) {
      setError('Cette date est déjà un jour férié.')
      return
    } else await apply({ added: [...overrides.added, newDate].sort(), removed: overrides.removed })
    setNewDate('')
  }

  return (
    <Section title="Jours fériés" hint="Jour et nuit de la date comptent comme fériés.">
      <div className={rowClass}>
        <label className="flex flex-1 items-center justify-between gap-3">
          <span>Année</span>
          <select
            value={year}
            onChange={(e) => {
              setYear(Number(e.target.value))
              setNewDate('')
            }}
            className={dateInputClass}
          >
            {Array.from({ length: 6 }, (_, i) => thisYear - 1 + i).map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
      </div>
      <ul className="divide-y divide-[var(--color-bg)] border-t border-[var(--color-bg)]">
        {holidays.map(([date, name]) => (
          <li key={date} className={rowClass}>
            <span>
              {dayLabel(date)} <span className="text-[var(--color-text-muted)]">· {name}</span>
            </span>
            <button
              type="button"
              disabled={busy}
              aria-label={`Retirer le ${dayLabel(date)}`}
              onClick={() => void remove(date)}
              className={dangerActionClass}
            >
              Retirer
            </button>
          </li>
        ))}
        {removed.map(([date, name]) => (
          <li key={date} className={rowClass}>
            <span className="text-[var(--color-text-muted)]">
              <s>{dayLabel(date)}</s> · {name} (retiré)
            </span>
            <button
              type="button"
              disabled={busy}
              aria-label={`Rétablir le ${dayLabel(date)}`}
              onClick={() => void restore(date)}
              className={actionClass}
            >
              Rétablir
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={(e) => void add(e)} className={`${rowClass} border-t border-[var(--color-bg)]`}>
        <input
          type="date"
          aria-label="Date à ajouter"
          value={newDate}
          min={`${year}-01-01`}
          max={`${year}-12-31`}
          onChange={(e) => setNewDate(e.target.value)}
          className={dateInputClass}
        />
        <button type="submit" disabled={busy || !newDate.startsWith(`${year}-`)} className={actionClass}>
          Ajouter
        </button>
      </form>
      {error && (
        <p role="alert" className="px-4 pb-2.5 text-[13px] text-[var(--color-danger)]">
          {error}
        </p>
      )}
    </Section>
  )
}

// ─────────────────────────────────────────────────────────────── Vacances scolaires

interface HolidayDraft {
  label: string
  startDate: string
  endDate: string
}
const EMPTY_DRAFT: HolidayDraft = { label: '', startDate: '', endDate: '' }

function SchoolHolidaysSection() {
  const [rows, setRows] = useState<SchoolHolidayRow[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState<HolidayDraft>(EMPTY_DRAFT)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const reload = useCallback(async () => {
    try {
      setRows(await getSchoolHolidayRows())
      setLoadError(false)
    } catch {
      setLoadError(true)
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const endBeforeStart = draft.startDate !== '' && draft.endDate !== '' && draft.endDate < draft.startDate
  const complete = draft.label.trim() !== '' && draft.startDate !== '' && draft.endDate !== ''
  const canSubmit = complete && !endBeforeStart && !busy

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await action()
      await reload()
      return true
    } catch {
      setError(SAVE_ERROR)
      return false
    } finally {
      setBusy(false)
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!canSubmit) return
    const value = { ...draft, label: draft.label.trim() }
    const ok = await run(() => (editingId ? updateSchoolHoliday(editingId, value) : createSchoolHoliday(value)))
    if (ok) {
      setEditingId(null)
      setDraft(EMPTY_DRAFT)
    }
  }

  function startEdit(r: SchoolHolidayRow) {
    setEditingId(r.id)
    setDraft({ label: r.label, startDate: r.startDate, endDate: r.endDate })
    setError(null)
  }

  async function remove(r: SchoolHolidayRow) {
    const ok = await run(() => deleteSchoolHoliday(r.id))
    if (ok && editingId === r.id) {
      setEditingId(null)
      setDraft(EMPTY_DRAFT)
    }
  }

  return (
    <Section title="Vacances scolaires" hint="Elles servent aux statistiques de congés.">
      {loadError ? (
        <p role="alert" className="px-4 py-3 text-[var(--color-danger)]">
          Impossible de charger les vacances scolaires.
        </p>
      ) : !rows ? (
        <p className="px-4 py-3 text-[var(--color-text-muted)]">Chargement…</p>
      ) : (
        <ul className="divide-y divide-[var(--color-bg)]">
          {rows.length === 0 && <li className="px-4 py-3 text-[var(--color-text-muted)]">Aucune vacance enregistrée</li>}
          {rows.map((r) => (
            <li key={r.id} className={rowClass}>
              <span className="min-w-0">
                {r.label}
                <span className="block text-[13px] text-[var(--color-text-muted)]">
                  {longDate(r.startDate)} → {longDate(r.endDate)}
                </span>
              </span>
              <span className="flex shrink-0">
                <button type="button" disabled={busy} aria-label={`Modifier ${r.label}`} onClick={() => startEdit(r)} className={actionClass}>
                  Modifier
                </button>
                <button type="button" disabled={busy} aria-label={`Supprimer ${r.label}`} onClick={() => void remove(r)} className={dangerActionClass}>
                  Supprimer
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-2 border-t border-[var(--color-bg)] px-4 py-3">
        <input
          aria-label="Nom des vacances"
          placeholder="Nom (ex. Vacances de Pâques)"
          value={draft.label}
          onChange={(e) => setDraft({ ...draft, label: e.target.value })}
          className={`${dateInputClass} w-full`}
        />
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-[var(--color-text-muted)]">
            Début
            <input type="date" value={draft.startDate} onChange={(e) => setDraft({ ...draft, startDate: e.target.value })} className={dateInputClass} />
          </label>
          <label className="flex items-center gap-2 text-[var(--color-text-muted)]">
            Fin
            <input type="date" value={draft.endDate} onChange={(e) => setDraft({ ...draft, endDate: e.target.value })} className={dateInputClass} />
          </label>
        </div>
        {endBeforeStart && <p className="text-[13px] text-[var(--color-danger)]">La fin doit suivre le début</p>}
        {error && (
          <p role="alert" className="text-[13px] text-[var(--color-danger)]">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null)
                setDraft(EMPTY_DRAFT)
              }}
              className={actionClass}
            >
              Annuler
            </button>
          )}
          <button type="submit" disabled={!canSubmit} className={actionClass}>
            {editingId ? 'Enregistrer les vacances' : 'Ajouter les vacances'}
          </button>
        </div>
      </form>
    </Section>
  )
}

// ─────────────────────────────────────────────────────────────── Page

/** Gestion › Réglages : durées, coefficients, fériés, vacances scolaires, seuils. */
export default function SettingsPage() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let active = true
    getSettings()
      .then((s) => active && setSettings(s))
      .catch(() => active && setError(true))
    return () => {
      active = false
    }
  }, [])

  async function save<K extends keyof Settings>(field: K, value: Settings[K]) {
    await saveSettings({ [field]: value })
    setSettings((prev) => prev && { ...prev, [field]: value })
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6 px-4 pb-6">
      <header className="pt-11">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">Réglages</h1>
      </header>
      {error ? (
        <p className="py-12 text-center text-[var(--color-danger)]">Impossible de charger les réglages. Réessayez.</p>
      ) : !settings ? (
        <p className="py-12 text-center text-[var(--color-text-muted)]">Chargement…</p>
      ) : (
        <>
          <NumberSection
            title="Durées des postes"
            hint="Heures prestées par poste, utilisées par toutes les statistiques."
            fields={HOURS_FIELDS}
            values={settings.postHours}
            onSave={(v) => save('postHours', v)}
          />
          <NumberSection
            title="Coefficients de pénibilité"
            hint="Le plus élevé des coefficients applicables à un poste est retenu."
            fields={COEFFICIENT_FIELDS}
            values={settings.coefficients}
            onSave={(v) => save('coefficients', v)}
          />
          <HolidaysSection overrides={settings.holidayOverrides} onChange={(v) => save('holidayOverrides', v)} />
          <SchoolHolidaysSection />
          <NumberSection
            title="Seuils de couleur"
            hint="Indicateurs seulement : ils colorent les statistiques, sans rien bloquer."
            fields={THRESHOLD_FIELDS}
            values={settings.thresholds}
            crossCheck={thresholdOrder}
            onSave={(v) => save('thresholds', v)}
          />
        </>
      )}
    </div>
  )
}

