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

  it('saveSettings écrit seulement les clés fournies', async () => {
    upsert.mockResolvedValue({ error: null })
    await saveSettings({ thresholds: { pct_orange: 2, pct_rouge: 5, pen_orange: 0.05, pen_rouge: 0.1 } })
    expect(upsert).toHaveBeenCalledWith([
      { key: 'thresholds', value: { pct_orange: 2, pct_rouge: 5, pen_orange: 0.05, pen_rouge: 0.1 } },
    ])
  })
})
