import { expect, it } from 'vitest'
import { validatedLeaveDays, yearlyLeaveDays } from './leaveAllowance'

it('prorata : 14 gardes = 42 jours, plafonné ; non renseigné = null', () => {
  expect([14, 10, 7, 16].map(yearlyLeaveDays)).toEqual([42, 30, 21, 42])
  expect(yearlyLeaveDays(null)).toBeNull()
  expect(yearlyLeaveDays(undefined)).toBeNull()
})

it('jours validés de l’année : week-ends compris, coupés au 1er janvier, sans doublon ni demande en attente', () => {
  const l = (startDate: string, endDate: string, status: 'valide' | 'en_attente' = 'valide') => ({ startDate, endDate, status })
  expect(validatedLeaveDays([
    l('2026-12-28', '2027-01-03'), l('2027-05-10', '2027-05-16'), l('2027-05-16', '2027-05-17'), l('2027-07-01', '2027-07-10', 'en_attente'),
  ], 2027)).toBe(3 + 8)
})
