import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LocalizedError } from '../../i18n'
import { addRate, deleteRate, listRates } from './rates'

const chain = vi.hoisted(() => {
  const c: Record<string, ReturnType<typeof vi.fn>> = {}
  return c
})
vi.mock('../supabase', () => ({ supabase: { from: (t: string) => { chain.table(t); return chain } } }))

beforeEach(() => {
  vi.clearAllMocks()
  chain.table = vi.fn()
  chain.select = vi.fn(() => chain)
  chain.order = vi.fn(() => chain)
  chain.eq = vi.fn(() => chain)
  chain.insert = vi.fn()
  chain.delete = vi.fn(() => chain)
})

describe('rates api', () => {
  it('listRates convertit en nombres, du plus récent au plus ancien', async () => {
    chain.eq = vi.fn(() => Promise.resolve({ data: [{ id: 'r1', doctor_id: 'd1', rate: '95.50', valid_from: '2027-02-01' }], error: null }))
    const list = await listRates('d1')
    expect(chain.table).toHaveBeenCalledWith('doctor_rates')
    expect(chain.order).toHaveBeenCalledWith('valid_from', { ascending: false })
    expect(list).toEqual([{ id: 'r1', doctorId: 'd1', rate: 95.5, validFrom: '2027-02-01' }])
  })

  it('addRate insère, et traduit le doublon de date', async () => {
    chain.insert.mockResolvedValueOnce({ error: null })
    await addRate('d1', 90, '2027-01-01')
    expect(chain.insert).toHaveBeenCalledWith({ doctor_id: 'd1', rate: 90, valid_from: '2027-01-01' })
    chain.insert.mockResolvedValueOnce({ error: { code: '23505' } })
    await expect(addRate('d1', 90, '2027-01-01')).rejects.toBeInstanceOf(LocalizedError)
  })

  it('deleteRate supprime par identifiant', async () => {
    chain.eq = vi.fn(() => Promise.resolve({ error: null }))
    await deleteRate('r1')
    expect(chain.eq).toHaveBeenCalledWith('id', 'r1')
  })
})
