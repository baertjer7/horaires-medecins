import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LocalizedError } from '../../i18n'
import { toggleDesideratum } from './leave'

const state = vi.hoisted(() => ({ deleted: [] as { id: string }[], inserted: [] as unknown[] }))

vi.mock('../supabase', () => {
  const chain = (table: string) => {
    let op = 'select'
    const q: Record<string, unknown> = {
      select: () => q,
      eq: () => q,
      order: () => q,
      delete: () => {
        op = 'delete'
        return q
      },
      insert: (row: unknown) => {
        state.inserted.push(row)
        return Promise.resolve({ error: null })
      },
      maybeSingle: async () => ({ data: { id: 'x1' }, error: null }),
      then: (resolve: (v: unknown) => void) =>
        resolve({ data: op === 'delete' ? state.deleted : [], error: null }),
    }
    void table
    return q
  }
  return { supabase: { from: chain, rpc: async () => ({ data: 'me', error: null }) } }
})

beforeEach(() => {
  state.deleted = []
  state.inserted = []
})

describe('toggleDesideratum', () => {
  it('retire son desiderata quand une ligne est supprimée', async () => {
    state.deleted = [{ id: 'x1' }]
    await expect(toggleDesideratum('2027-01-20', 'jour')).resolves.toBe(false)
  })

  it('erreur quand la RLS ne supprime aucune ligne (campagne clôturée)', async () => {
    state.deleted = []
    await expect(toggleDesideratum('2027-01-20', 'jour')).rejects.toBeInstanceOf(LocalizedError)
  })
})
