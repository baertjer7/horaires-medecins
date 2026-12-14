import { describe, expect, it, vi } from 'vitest'
import { fetchAllPages, PAGE_SIZE } from './paginate'

const rows = (from: number, n: number) => Array.from({ length: n }, (_, i) => ({ id: from + i }))

describe('fetchAllPages', () => {
  it('enchaîne les pages de 1000 jusqu’à une page incomplète', async () => {
    const page = vi.fn(async (from: number, to: number) => {
      expect(to - from + 1).toBe(PAGE_SIZE)
      return { data: from === 0 ? rows(0, 1000) : rows(1000, 3), error: null }
    })
    const all = await fetchAllPages<{ id: number }>(page)
    expect(all).toHaveLength(1003)
    expect(all[1002]).toEqual({ id: 1002 })
    expect(page.mock.calls).toEqual([[0, 999], [1000, 1999]])
  })

  it('une page vide après une page pleine termine la lecture', async () => {
    const page = vi.fn(async (from: number) => ({ data: from === 0 ? rows(0, 1000) : [], error: null }))
    expect(await fetchAllPages(page)).toHaveLength(1000)
    expect(page).toHaveBeenCalledTimes(2)
  })

  it('propage l’erreur de la base', async () => {
    const page = vi.fn(async () => ({ data: null, error: new Error('refusé') }))
    await expect(fetchAllPages(page)).rejects.toThrow('refusé')
  })
})
