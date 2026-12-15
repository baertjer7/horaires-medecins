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

  describe('long week-end', () => {
    const h = belgianHolidays(2027, noOverrides)
    it('lundi férié (Pâques 2027) : ven N, sam, dim = 1.75, lundi = 2.0', () => {
      expect(coefficientFor('2027-03-26', 'N1', h, c)).toBe(1.75)
      expect(coefficientFor('2027-03-26', 'J1', h, c)).toBe(1.2)
      expect(coefficientFor('2027-03-27', 'J2', h, c)).toBe(1.75)
      expect(coefficientFor('2027-03-27', 'N2', h, c)).toBe(1.75)
      expect(coefficientFor('2027-03-28', 'J3', h, c)).toBe(1.75)
      expect(coefficientFor('2027-03-28', 'N1', h, c)).toBe(1.75)
      expect(coefficientFor('2027-03-29', 'J1', h, c)).toBe(2.0)
    })
    it('vendredi férié (Noël 2026) : sam et dim = 1.75, vendredi = 2.0', () => {
      const h26 = belgianHolidays(2026, noOverrides)
      expect(coefficientFor('2026-12-25', 'N1', h26, c)).toBe(2.0)
      expect(coefficientFor('2026-12-26', 'J1', h26, c)).toBe(1.75)
      expect(coefficientFor('2026-12-27', 'N2', h26, c)).toBe(1.75)
    })
    it('férié un dimanche ou un mardi : pas de long week-end', () => {
      const dim = new Map([['2027-03-28', 'x']])
      expect(coefficientFor('2027-03-27', 'J1', dim, c)).toBe(1.5)
      const mar = new Map([['2027-03-30', 'x']])
      expect(coefficientFor('2027-03-27', 'J1', mar, c)).toBe(1.5)
      expect(coefficientFor('2027-03-28', 'J1', mar, c)).toBe(1.5)
    })
    it('week-end ordinaire = 1.5', () => {
      expect(coefficientFor('2027-03-06', 'J1', h, c)).toBe(1.5)
    })
    it('lundi 1er janvier : le week-end du 29 au 31 décembre précédent', () => {
      const h2 = new Map([['2029-01-01', "Jour de l'An"]])
      expect(coefficientFor('2028-12-30', 'J1', h2, c)).toBe(1.75)
    })
    it('un override ajouté crée un long week-end', () => {
      const ho = belgianHolidays(2027, { added: ['2027-06-04'], removed: [] })
      expect(coefficientFor('2027-06-05', 'J1', ho, c)).toBe(1.75)
    })
  })
})
