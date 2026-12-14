import { isCalendarDate } from '../../domain/calendar'
import { DEFAULT_SETTINGS } from '../../domain/types'
import type { Settings } from '../../domain/types'
import { supabase } from '../supabase'

/** Clé en base ↔ champ de `Settings`. */
const KEYS = {
  post_hours: 'postHours',
  coefficients: 'coefficients',
  holiday_overrides: 'holidayOverrides',
  thresholds: 'thresholds',
  stats_start: 'statsStart',
} as const satisfies Record<string, keyof Settings>

type DbKey = keyof typeof KEYS

/** Réglages en base, complétés par `DEFAULT_SETTINGS` pour toute valeur absente. */
export async function getSettings(): Promise<Settings> {
  const { data, error } = await supabase.from('settings').select('key, value')
  if (error) throw error
  const settings: Settings = structuredClone(DEFAULT_SETTINGS)
  for (const { key, value } of (data ?? []) as { key: string; value: unknown }[]) {
    if (!(key in KEYS)) continue
    const field = KEYS[key as DbKey]
    if (field === 'statsStart') {
      // Une simple date (chaîne JSON), pas un objet.
      if (typeof value === 'string' && isCalendarDate(value)) settings.statsStart = value
      continue
    }
    if (value === null || typeof value !== 'object') continue
    Object.assign(settings[field], value)
  }
  return settings
}

/** Enregistre les seules sections fournies (admins, RLS). */
export async function saveSettings(partial: Partial<Settings>): Promise<void> {
  const rows = (Object.entries(KEYS) as [DbKey, keyof Settings][])
    .filter(([, field]) => partial[field] !== undefined)
    .map(([key, field]) => ({ key, value: partial[field] }))
  if (rows.length === 0) return
  const { error } = await supabase.from('settings').upsert(rows)
  if (error) throw error
}
