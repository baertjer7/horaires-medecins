import { describe, expect, it } from 'vitest'
import { belgianHolidays } from './calendar'
import { coefficientFor } from './penibilite'
import { DEFAULT_SETTINGS } from './types'

const c = DEFAULT_SETTINGS.coefficients
const none = new Map<string, string>()
const noOverrides = { added: [], removed: [] }

describe('coefficientFor', () => {
  it('mardi J1 → 1.0', () => expect(coefficientFor('2027-03-02', 'J1', none, c)).toBe(1.0))
  it('mercredi J3 → 1.1', () => expect(coefficientFor('2027-03-03', 'J3', none, c)).toBe(1.1))
  it('lundi J2 → 1.3', () => expect(coefficientFor('2027-03-01', 'J2', none, c)).toBe(1.3))
  it('vendredi J1 → 1.2', () => expect(coefficientFor('2027-03-05', 'J1', none, c)).toBe(1.2))
  it('vendredi N1 → 1.5', () => expect(coefficientFor('2027-03-05', 'N1', none, c)).toBe(1.5))
  it('mardi N1 → 1.2', () => expect(coefficientFor('2027-03-02', 'N1', none, c)).toBe(1.2))
  it('samedi J1 → 1.5', () => expect(coefficientFor('2027-03-06', 'J1', none, c)).toBe(1.5))
  it('lundi de Pâques J1 → 2.0', () => {
    const h = belgianHolidays(2027, noOverrides)
    expect(coefficientFor('2027-03-29', 'J1', h, c)).toBe(2.0)
  })
  it('2027-12-24 N2 (vendredi) → 2.0', () => {
    const h = belgianHolidays(2027, noOverrides)
    expect(coefficientFor('2027-12-24', 'N2', h, c)).toBe(2.0)
  })
  it('coefficient lundi modifié à 1.4 → lundi J1 → 1.4', () => {
    expect(coefficientFor('2027-03-01', 'J1', none, { ...c, lundi: 1.4 })).toBe(1.4)
  })
})
