import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '../../domain/types'
import { getSettings, saveSettings } from './settings'

const select = vi.hoisted(() => vi.fn())
const upsert = vi.hoisted(() => vi.fn())
vi.mock('../supabase', () => ({ supabase: { from: () => ({ select, upsert }) } }))

beforeEach(() => vi.clearAllMocks())

describe('settings', () => {
  it('getSettings fusionne les valeurs en base avec les valeurs par défaut', async () => {
    select.mockResolvedValue({
      data: [
        { key: 'post_hours', value: { J3: 8 } },
        { key: 'holiday_overrides', value: { added: ['2027-06-01'] } },
        { key: 'inconnu', value: 1 },
      ],
      error: null,
    })
    const s = await getSettings()
    expect(s.postHours).toEqual({ ...DEFAULT_SETTINGS.postHours, J3: 8 })
    expect(s.holidayOverrides).toEqual({ added: ['2027-06-01'], removed: [] })
    expect(s.coefficients).toEqual(DEFAULT_SETTINGS.coefficients)
    expect(s.thresholds).toEqual(DEFAULT_SETTINGS.thresholds)
  })

  it('un objet coefficients en base sans long_weekend reçoit 1.75', async () => {
    const { long_weekend: _omit, ...legacy } = DEFAULT_SETTINGS.coefficients
    select.mockResolvedValue({ data: [{ key: 'coefficients', value: { ...legacy, lundi: 1.4 } }], error: null })
    const s = await getSettings()
    expect(s.coefficients.long_weekend).toBe(1.75)
    expect(s.coefficients.lundi).toBe(1.4)
  })

  it('stats_start vaut 2026-12-01 par défaut, et la valeur en base la remplace', async () => {
    select.mockResolvedValue({ data: [], error: null })
    expect((await getSettings()).statsStart).toBe('2026-12-01')
    select.mockResolvedValue({ data: [{ key: 'stats_start', value: '2027-02-01' }], error: null })
    expect((await getSettings()).statsStart).toBe('2027-02-01')
    select.mockResolvedValue({ data: [{ key: 'stats_start', value: 42 }], error: null })
    expect((await getSettings()).statsStart).toBe('2026-12-01')
    select.mockResolvedValue({ data: [{ key: 'stats_start', value: '2026-13-45' }], error: null })
    expect((await getSettings()).statsStart).toBe('2026-12-01')
  })

  it('saveSettings enregistre stats_start', async () => {
    upsert.mockResolvedValue({ error: null })
    await saveSettings({ statsStart: '2027-01-01' })
    expect(upsert).toHaveBeenCalledWith([{ key: 'stats_start', value: '2027-01-01' }])
  })

  it('saveSettings écrit seulement les clés fournies', async () => {
    upsert.mockResolvedValue({ error: null })
    await saveSettings({ thresholds: { pct_orange: 2, pct_rouge: 5, pen_orange: 0.05, pen_rouge: 0.1 } })
    expect(upsert).toHaveBeenCalledWith([
      { key: 'thresholds', value: { pct_orange: 2, pct_rouge: 5, pen_orange: 0.05, pen_rouge: 0.1 } },
    ])
  })
})
