import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { belgianHolidays, isCalendarDate } from '../../domain/calendar'
import type { IsoDate, PostCode, Settings } from '../../domain/types'
import {
  createSchoolHoliday,
  deleteSchoolHoliday,
  getSchoolHolidayRows,
  updateSchoolHoliday,
} from '../../lib/api/leave'
import type { SchoolHolidayRow } from '../../lib/api/leave'
import { getSettings, saveSettings } from '../../lib/api/settings'
import { holidayName, monthNames, postLabel, postName, useLang, useT, weekdayNames } from '../../i18n'
import type { Lang, MessageKey, TFunction } from '../../i18n'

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

const dayLabel = (date: IsoDate, lang: Lang): string =>
  `${Number(date.slice(8, 10))} ${monthNames(lang)[Number(date.slice(5, 7)) - 1]}`
const longDate = (date: IsoDate, lang: Lang): string => `${dayLabel(date, lang)} ${date.slice(0, 4)}`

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
  const t = useT()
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
            {status === 'error' ? t('settings.saveError') : status === 'saved' ? t('settings.saved') : ''}
          </p>
          <button type="submit" disabled={!valid || status === 'saving'} className={actionClass}>
            {t('common.save')}
          </button>
        </div>
      </form>
    </Section>
  )
}

/** Premier jour compté dans toutes les statistiques (`stats_start`). */
function StatsStartSection({ value, onSave }: { value: IsoDate; onSave(v: IsoDate): Promise<void> }) {
  const t = useT()
  const [draft, setDraft] = useState<string>(value)
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const id = useId()
  const valid = isCalendarDate(draft)

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!valid) return
    setStatus('saving')
    try {
      await onSave(draft)
      setStatus('saved')
    } catch {
      setStatus('error')
    }
  }

  return (
    <Section title={t('settings.statsStart.title')} hint={t('settings.statsStart.hint')}>
      <form onSubmit={(e) => void save(e)}>
        <div className={rowClass}>
          <label htmlFor={id} className="flex-1">{t('settings.statsStart.label')}</label>
          <input
            id={id}
            type="date"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value)
              setStatus('idle')
            }}
            className={dateInputClass}
          />
        </div>
        <div className="flex items-center justify-between gap-3 px-4 py-2.5">
          <p
            role={status === 'error' ? 'alert' : undefined}
            className={`text-[13px] ${status === 'error' ? 'text-[var(--color-danger)]' : 'text-[var(--color-text-muted)]'}`}
          >
            {status === 'error' ? t('settings.saveError') : status === 'saved' ? t('settings.saved') : ''}
          </p>
          <button type="submit" disabled={!valid || status === 'saving'} className={actionClass}>
            {t('common.save')}
          </button>
        </div>
      </form>
    </Section>
  )
}

/** Seul le X (J3) garde une durée réglable : jours et nuits suivent la règle calculée (voir `shiftHours`). */
const POSTS: PostCode[] = ['J3']

function hoursFields(t: TFunction, lang: Lang): FieldSpec[] {
  return POSTS.map((key) => ({
    key,
    label: `${postLabel(key, lang)} · ${postName(key, lang)}`,
    min: 1,
    max: 24,
    message: t('settings.hours.range'),
    suffix: t('settings.hours.unit'),
  }))
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function coefficientFields(t: TFunction, lang: Lang): FieldSpec[] {
  const day = (index: number) => t('settings.coef.day', { day: capitalize(weekdayNames(lang)[index]) })
  const labels: [keyof Settings['coefficients'], string][] = [
    ['ferie', t('settings.coef.ferie')],
    ['weekend', t('settings.coef.weekend')],
    ['long_weekend', t('settings.coef.long_weekend')],
    ['lundi', day(0)],
    ['vendredi', day(4)],
    ['nuit_semaine', t('settings.coef.nuit_semaine')],
    ['mercredi', day(2)],
    ['mardi', day(1)],
    ['jeudi', day(3)],
  ]
  const message = t('settings.range', { min: formatNumber(0.5), max: 5 })
  return labels.map(([key, label]) => ({ key, label, min: 0.5, max: 5, message, suffix: '×' }))
}

function thresholdFields(t: TFunction): FieldSpec[] {
  const pct = t('settings.range', { min: 0, max: 100 })
  const pen = t('settings.range', { min: 0, max: 1 })
  return [
    { key: 'pct_orange', label: t('settings.thresholds.pctOrange'), min: 0, max: 100, message: pct },
    { key: 'pct_rouge', label: t('settings.thresholds.pctRed'), min: 0, max: 100, message: pct },
    { key: 'pen_orange', label: t('settings.thresholds.penOrange'), min: 0, max: 1, message: pen },
    { key: 'pen_rouge', label: t('settings.thresholds.penRed'), min: 0, max: 1, message: pen },
  ]
}

const thresholdOrder = (t: TFunction) => (p: Record<string, number>): Record<string, string> => {
  const errors: Record<string, string> = {}
  const message = t('settings.thresholds.atLeastOrange')
  if (p.pct_rouge < p.pct_orange) errors.pct_rouge = message
  if (p.pen_rouge < p.pen_orange) errors.pen_rouge = message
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
  const t = useT()
  const { lang } = useLang()
  const thisYear = new Date().getFullYear()
  const [year, setYear] = useState(thisYear)
  const [newDate, setNewDate] = useState('')
  const [error, setError] = useState<MessageKey | null>(null)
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
      .map((d) => [d, standard.get(d) ?? null] as const)
  }, [year, overrides])

  async function apply(next: Settings['holidayOverrides']) {
    setBusy(true)
    setError(null)
    try {
      await onChange(next)
    } catch {
      setError('settings.saveError')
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
      setError('settings.holidays.exists')
      return
    } else await apply({ added: [...overrides.added, newDate].sort(), removed: overrides.removed })
    setNewDate('')
  }

  return (
    <Section title={t('settings.holidays.title')} hint={t('settings.holidays.hint')}>
      <div className={rowClass}>
        <label className="flex flex-1 items-center justify-between gap-3">
          <span>{t('settings.holidays.year')}</span>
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
              {dayLabel(date, lang)} <span className="text-[var(--color-text-muted)]">· {holidayName(name, lang)}</span>
            </span>
            <button
              type="button"
              disabled={busy}
              aria-label={t('settings.holidays.removeDate', { date: dayLabel(date, lang) })}
              onClick={() => void remove(date)}
              className={dangerActionClass}
            >
              {t('settings.holidays.remove')}
            </button>
          </li>
        ))}
        {removed.map(([date, name]) => (
          <li key={date} className={rowClass}>
            <span className="text-[var(--color-text-muted)]">
              <s>{dayLabel(date, lang)}</s> · {name ? holidayName(name, lang) : t('holiday.other')} {t('settings.holidays.removed')}
            </span>
            <button
              type="button"
              disabled={busy}
              aria-label={t('settings.holidays.restoreDate', { date: dayLabel(date, lang) })}
              onClick={() => void restore(date)}
              className={actionClass}
            >
              {t('settings.holidays.restore')}
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={(e) => void add(e)} className={`${rowClass} border-t border-[var(--color-bg)]`}>
        <input
          type="date"
          aria-label={t('settings.holidays.dateToAdd')}
          value={newDate}
          min={`${year}-01-01`}
          max={`${year}-12-31`}
          onChange={(e) => setNewDate(e.target.value)}
          className={dateInputClass}
        />
        <button type="submit" disabled={busy || !newDate.startsWith(`${year}-`)} className={actionClass}>
          {t('settings.holidays.add')}
        </button>
      </form>
      {error && (
        <p role="alert" className="px-4 pb-2.5 text-[13px] text-[var(--color-danger)]">
          {t(error)}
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
  const t = useT()
  const { lang } = useLang()
  const [rows, setRows] = useState<SchoolHolidayRow[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState<HolidayDraft>(EMPTY_DRAFT)
  const [error, setError] = useState<MessageKey | null>(null)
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
      setError('settings.saveError')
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
    <Section title={t('settings.school.title')} hint={t('settings.school.hint')}>
      {loadError ? (
        <p role="alert" className="px-4 py-3 text-[var(--color-danger)]">
          {t('settings.school.loadError')}
        </p>
      ) : !rows ? (
        <p className="px-4 py-3 text-[var(--color-text-muted)]">{t('common.loading')}</p>
      ) : (
        <ul className="divide-y divide-[var(--color-bg)]">
          {rows.length === 0 && <li className="px-4 py-3 text-[var(--color-text-muted)]">{t('settings.school.none')}</li>}
          {rows.map((r) => (
            <li key={r.id} className={rowClass}>
              <span className="min-w-0">
                {r.label}
                <span className="block text-[13px] text-[var(--color-text-muted)]">
                  {longDate(r.startDate, lang)} → {longDate(r.endDate, lang)}
                </span>
              </span>
              <span className="flex shrink-0">
                <button type="button" disabled={busy} aria-label={t('settings.school.editLabel', { name: r.label })} onClick={() => startEdit(r)} className={actionClass}>
                  {t('settings.school.edit')}
                </button>
                <button type="button" disabled={busy} aria-label={t('settings.school.deleteLabel', { name: r.label })} onClick={() => void remove(r)} className={dangerActionClass}>
                  {t('settings.school.delete')}
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-2 border-t border-[var(--color-bg)] px-4 py-3">
        <input
          aria-label={t('settings.school.name')}
          placeholder={t('settings.school.namePlaceholder')}
          value={draft.label}
          onChange={(e) => setDraft({ ...draft, label: e.target.value })}
          className={`${dateInputClass} w-full`}
        />
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-[var(--color-text-muted)]">
            {t('settings.school.start')}
            <input type="date" value={draft.startDate} onChange={(e) => setDraft({ ...draft, startDate: e.target.value })} className={dateInputClass} />
          </label>
          <label className="flex items-center gap-2 text-[var(--color-text-muted)]">
            {t('settings.school.end')}
            <input type="date" value={draft.endDate} onChange={(e) => setDraft({ ...draft, endDate: e.target.value })} className={dateInputClass} />
          </label>
        </div>
        {endBeforeStart && <p className="text-[13px] text-[var(--color-danger)]">{t('settings.school.endBeforeStart')}</p>}
        {error && (
          <p role="alert" className="text-[13px] text-[var(--color-danger)]">
            {t(error)}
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
              {t('common.cancel')}
            </button>
          )}
          <button type="submit" disabled={!canSubmit} className={actionClass}>
            {editingId ? t('settings.school.saveEdit') : t('settings.school.add')}
          </button>
        </div>
      </form>
    </Section>
  )
}

// ─────────────────────────────────────────────────────────────── Page

/** Gestion › Réglages : durées, coefficients, fériés, vacances scolaires, seuils. */
export default function SettingsPage() {
  const t = useT()
  const { lang } = useLang()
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
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">{t('manage.settings')}</h1>
      </header>
      {error ? (
        <p className="py-12 text-center text-[var(--color-danger)]">{t('settings.loadError')}</p>
      ) : !settings ? (
        <p className="py-12 text-center text-[var(--color-text-muted)]">{t('common.loading')}</p>
      ) : (
        <>
          <NumberSection
            title={t('settings.hours.title')}
            hint={t('settings.hours.hint')}
            fields={hoursFields(t, lang)}
            values={settings.postHours}
            onSave={(v) => save('postHours', v)}
          />
          <Section title={t('settings.hours.rule.title')}>
            <p className="px-4 py-3 text-[15px] leading-relaxed text-[var(--color-text-muted)]">
              {t('settings.hours.rule')}
            </p>
          </Section>
          <NumberSection
            title={t('settings.coef.title')}
            hint={t('settings.coef.hint')}
            fields={coefficientFields(t, lang)}
            values={settings.coefficients}
            onSave={(v) => save('coefficients', v)}
          />
          <StatsStartSection value={settings.statsStart} onSave={(v) => save('statsStart', v)} />
          <HolidaysSection overrides={settings.holidayOverrides} onChange={(v) => save('holidayOverrides', v)} />
          <SchoolHolidaysSection />
          <NumberSection
            title={t('settings.thresholds.title')}
            hint={t('settings.thresholds.hint')}
            fields={thresholdFields(t)}
            values={settings.thresholds}
            crossCheck={thresholdOrder(t)}
            onSave={(v) => save('thresholds', v)}
          />
        </>
      )}
    </div>
  )
}

