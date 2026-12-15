import { describe, expect, it, vi } from 'vitest'
import { fetchExportData } from './exportData'

const tables = vi.hoisted(() => [] as string[])
const selects = vi.hoisted(() => new Map<string, string>())
vi.mock('../supabase', () => ({
  supabase: {
    from: (table: string) => {
      tables.push(table)
      const query = {
        select: (cols: string) => {
          selects.set(table, cols)
          return query
        },
        order: () => query,
        // Une table « pleine » (1000 lignes) puis vide : chaque table est lue par pages.
        range: async (from: number) => ({
          data: table === 'assignments' && from === 0 ? Array.from({ length: 1000 }, (_, i) => ({ id: i })) : [],
          error: null,
        }),
      }
      return query
    },
  },
}))

describe('fetchExportData', () => {
  it('lit toutes les tables, page par page', async () => {
    const data = await fetchExportData()
    expect(data.assignments).toHaveLength(1000)
    expect(tables.filter((t) => t === 'assignments')).toHaveLength(2)
    expect(new Set(tables)).toEqual(
      new Set([
        'doctors', 'months', 'assignments', 'leave_requests', 'desiderata', 'exchange_requests', 'audit_log',
        'campaigns', 'exchange_offers', 'settings', 'school_holidays', 'alert_dismissals',
      ]),
    )
    expect(Object.keys(data)).toHaveLength(12)
    for (const table of ['leave_requests', 'desiderata']) {
      expect(selects.get(table)).toContain('last_minute')
      expect(selects.get(table)).toContain('campaign_id')
    }
  })
})
