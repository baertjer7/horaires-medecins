import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getAssignments, getAssignmentsOnDates } from './planning'

const range = vi.hoisted(() => vi.fn())
const orders = vi.hoisted(() => [] as string[])
const inCalls = vi.hoisted(() => [] as [string, string[]][])
vi.mock('../supabase', () => {
  const query = {
    select: () => query,
    gte: () => query,
    in: (col: string, values: string[]) => {
      inCalls.push([col, values])
      return query
    },
    lte: () => query,
    order: (col: string) => {
      orders.push(col)
      return query
    },
    range,
  }
  return { supabase: { from: () => query } }
})

const row = (i: number) => ({ id: `a${i}`, date: '2027-01-01', post: 'J1', doctor_id: null })

beforeEach(() => {
  vi.clearAllMocks()
  orders.length = 0
  inCalls.length = 0
})

describe('getAssignments', () => {
  it('lit au-delà de 1000 postes, page par page, triés sur (date, poste)', async () => {
    range
      .mockResolvedValueOnce({ data: Array.from({ length: 1000 }, (_, i) => row(i)), error: null })
      .mockResolvedValueOnce({ data: [row(1000), row(1001)], error: null })
    const all = await getAssignments('2025-01-01', '2027-12-31')
    expect(all).toHaveLength(1002)
    expect(all[1001]).toEqual({ id: 'a1001', date: '2027-01-01', post: 'J1', doctorId: null })
    expect(range.mock.calls).toEqual([[0, 999], [1000, 1999]])
    expect(orders.slice(0, 2)).toEqual(['date', 'post'])
  })
})

describe('getAssignmentsOnDates', () => {
  it('filtre sur les dates données (clause in) et convertit les lignes', async () => {
    range.mockResolvedValueOnce({ data: [row(1)], error: null })
    const list = await getAssignmentsOnDates(['2025-12-25', '2026-01-01'])
    expect(inCalls).toEqual([['date', ['2025-12-25', '2026-01-01']]])
    expect(list).toEqual([{ id: 'a1', date: '2027-01-01', post: 'J1', doctorId: null }])
  })
  it('sans date : aucune requête', async () => {
    expect(await getAssignmentsOnDates([])).toEqual([])
    expect(range).not.toHaveBeenCalled()
  })
})
