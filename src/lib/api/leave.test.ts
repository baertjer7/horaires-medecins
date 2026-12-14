import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LocalizedError } from '../../i18n'
import {
  cancelLeaveRequest,
  createSchoolHoliday,
  deleteSchoolHoliday,
  getSchoolHolidayRows,
  updateSchoolHoliday,
} from './leave'

const insert = vi.hoisted(() => vi.fn())
const update = vi.hoisted(() => vi.fn())
const del = vi.hoisted(() => vi.fn())
const eqUpdate = vi.hoisted(() => vi.fn())
const eqDelete = vi.hoisted(() => vi.fn())
const order = vi.hoisted(() => vi.fn())
const rpc = vi.hoisted(() => vi.fn())
const leaveTable = vi.hoisted(() => vi.fn())
vi.mock('../supabase', () => ({
  supabase: {
    rpc,
    from: (table: string) => {
      if (table === 'leave_requests') return leaveTable()
      if (table !== 'school_holidays') throw new Error(`table inattendue ${table}`)
      return {
        select: () => ({ order }),
        insert,
        update: (v: unknown) => {
          update(v)
          return { eq: eqUpdate }
        },
        delete: () => {
          del()
          return { eq: eqDelete }
        },
      }
    },
  },
}))

const holiday = { label: 'Carnaval', startDate: '2027-02-08', endDate: '2027-02-14' }
const columns = { label: 'Carnaval', start_date: '2027-02-08', end_date: '2027-02-14' }

beforeEach(() => vi.clearAllMocks())

describe('vacances scolaires (écriture)', () => {
  it('getSchoolHolidayRows renvoie l’identifiant et les dates', async () => {
    order.mockResolvedValue({ data: [{ id: 'h1', label: 'Carnaval', start_date: '2027-02-08', end_date: '2027-02-14' }], error: null })
    await expect(getSchoolHolidayRows()).resolves.toEqual([{ id: 'h1', ...holiday }])
  })

  it('createSchoolHoliday insère les colonnes en base', async () => {
    insert.mockResolvedValue({ error: null })
    await createSchoolHoliday(holiday)
    expect(insert).toHaveBeenCalledWith(columns)
  })

  it('updateSchoolHoliday met à jour la ligne ciblée', async () => {
    eqUpdate.mockResolvedValue({ error: null })
    await updateSchoolHoliday('h1', holiday)
    expect(update).toHaveBeenCalledWith(columns)
    expect(eqUpdate).toHaveBeenCalledWith('id', 'h1')
  })

  it('deleteSchoolHoliday supprime la ligne ciblée', async () => {
    eqDelete.mockResolvedValue({ error: null })
    await deleteSchoolHoliday('h1')
    expect(eqDelete).toHaveBeenCalledWith('id', 'h1')
  })

  it('propage l’erreur de la base', async () => {
    insert.mockResolvedValue({ error: new Error('refusé') })
    await expect(createSchoolHoliday(holiday)).rejects.toThrow('refusé')
  })
})

describe('retrait d’une demande de congé', () => {
  it('passe par la fonction de retrait (statut « annule »), sans suppression', async () => {
    rpc.mockResolvedValue({ data: null, error: null })
    await cancelLeaveRequest('l1')
    expect(rpc).toHaveBeenCalledWith('withdraw_leave_request', { p_request_id: 'l1' })
    expect(leaveTable).not.toHaveBeenCalled()
  })

  it('propage une erreur inattendue de la base', async () => {
    rpc.mockResolvedValue({ data: null, error: new Error('panne') })
    await expect(cancelLeaveRequest('l1')).rejects.toThrow('panne')
  })

  it('traduit le refus métier de la base (clé du dictionnaire)', async () => {
    rpc.mockResolvedValue({
      data: null,
      error: new Error(
        'Cette demande ne peut pas être retirée (elle n’est plus en attente ou la campagne est fermée)',
      ),
    })
    const error = await cancelLeaveRequest('l1').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(LocalizedError)
    expect((error as LocalizedError).key).toBe('leave.notWithdrawable')
  })
})
