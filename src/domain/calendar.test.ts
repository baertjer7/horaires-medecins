import { describe, expect, it } from 'vitest'
import {
  addDays, isCalendarDate, belgianHolidays, holidaysAround, isLongWeekendPost, datesOfMonth, easterSunday, isHolidayPost, isWeekendPost, partOf, shiftHours, weekday,
} from './calendar'
import { DEFAULT_SETTINGS } from './types'

const none = { added: [], removed: [] }

describe('isCalendarDate', () => {
  it('accepte une vraie date, refuse le reste', () => {
    expect(isCalendarDate('2026-12-01')).toBe(true)
    expect(isCalendarDate('2028-02-29')).toBe(true)
    for (const bad of ['2026-13-45', '2026-02-30', '2027-02-29', '2026-1-1', '', 'abc']) {
      expect(isCalendarDate(bad)).toBe(false)
    }
  })
})

describe('easterSunday', () => {
  it('calcule Pâques', () => {
    expect(easterSunday(2026)).toBe('2026-04-05')
    expect(easterSunday(2027)).toBe('2027-03-28')
    expect(easterSunday(2028)).toBe('2028-04-16')
  })
})

describe('belgianHolidays', () => {
  it('contient 12 dates pour 2027', () => {
    const h = belgianHolidays(2027, none)
    expect(h.size).toBe(12)
    for (const d of ['2027-03-29', '2027-05-06', '2027-05-17', '2027-12-24', '2027-12-31']) expect(h.has(d)).toBe(true)
    expect(h.get('2027-12-25')).toBe('Noël')
    expect(h.get('2027-12-24')).toBe('Réveillon de Noël')
  })
  it('applique les retraits et ajouts', () => {
    expect(belgianHolidays(2027, { added: [], removed: ['2027-12-24'] }).size).toBe(11)
    expect(belgianHolidays(2027, { added: ['2027-07-11'], removed: [] }).has('2027-07-11')).toBe(true)
  })
  it("ignore les ajouts/retraits d'une autre année", () => {
    expect(belgianHolidays(2027, { added: ['2028-07-11'], removed: ['2028-12-24'] }).size).toBe(12)
  })
})

describe('classification', () => {
  it('weekend', () => {
    expect(isWeekendPost('2027-01-08', 'N1')).toBe(true)
    expect(isWeekendPost('2027-01-08', 'J1')).toBe(false)
    expect(isWeekendPost('2027-01-09', 'J3')).toBe(true)
    expect(isWeekendPost('2027-01-10', 'N2')).toBe(true)
    expect(isWeekendPost('2027-01-11', 'J1')).toBe(false)
  })
  it('weekday, partOf', () => {
    expect(weekday('2027-01-11')).toBe(1)
    expect(weekday('2027-01-10')).toBe(7)
    expect(partOf('J3')).toBe('jour')
    expect(partOf('N2')).toBe('nuit')
  })
  it('frontières', () => {
    const h = belgianHolidays(2027, none)
    expect(isHolidayPost('2027-12-31', 'N1', h)).toBe(true)
    expect(isHolidayPost('2027-12-30', 'N1', h)).toBe(false)
    expect(isWeekendPost('2027-01-29', 'N2')).toBe(true)
    expect(addDays('2027-01-29', 0).slice(0, 7)).toBe('2027-01')
  })
})

describe('dates', () => {
  it('datesOfMonth et addDays', () => {
    expect(datesOfMonth(2028, 2)).toHaveLength(29)
    expect(datesOfMonth(2027, 2)).toHaveLength(28)
    expect(datesOfMonth(2027, 12)[30]).toBe('2027-12-31')
    expect(addDays('2027-12-31', 1)).toBe('2028-01-01')
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
  })
})

describe('isLongWeekendPost / holidaysAround', () => {
  const h = new Map([['2027-03-29', 'Lundi de Pâques'], ['2026-12-25', 'Noël']])
  it('lundi férié → ven N, sam, dim', () => {
    expect(isLongWeekendPost('2027-03-26', 'N1', h)).toBe(true)
    expect(isLongWeekendPost('2027-03-26', 'J1', h)).toBe(false)
    expect(isLongWeekendPost('2027-03-27', 'J1', h)).toBe(true)
    expect(isLongWeekendPost('2027-03-28', 'N2', h)).toBe(true)
    expect(isLongWeekendPost('2027-03-29', 'J1', h)).toBe(false)
  })
  it('vendredi férié → sam, dim', () => {
    expect(isLongWeekendPost('2026-12-26', 'J1', h)).toBe(true)
    expect(isLongWeekendPost('2026-12-27', 'N1', h)).toBe(true)
    expect(isLongWeekendPost('2026-12-25', 'N1', h)).toBe(false)
  })
  it('holidaysAround inclut les années voisines', () => {
    const m = holidaysAround(2027, 2027, { added: [], removed: [] })
    expect(m.has('2028-01-01')).toBe(true)
    expect(m.has('2026-12-25')).toBe(true)
  })
})

describe('shiftHours', () => {
  const S = DEFAULT_SETTINGS
  it('jour J1/J2 toujours 12 h, J3 inchangé', () => {
    for (const d of ['2026-12-22', '2026-12-25', '2026-12-26', '2026-12-27', '2027-01-01']) {
      expect(shiftHours(d, 'J1', S)).toBe(12)
      expect(shiftHours(d, 'J2', S)).toBe(12)
      expect(shiftHours(d, 'J3', S)).toBe(9)
    }
  })
  it('nuits courantes', () => {
    expect(shiftHours('2026-12-22', 'N1', S)).toBe(12) // mardi
    expect(shiftHours('2026-12-18', 'N2', S)).toBe(13) // vendredi
    expect(shiftHours('2026-12-19', 'N1', S)).toBe(12) // samedi
    expect(shiftHours('2026-12-20', 'N1', S)).toBe(11) // dimanche
  })
  it('Pâques 2027 : dimanche 28/03, lundi 29/03', () => {
    expect(shiftHours('2027-03-27', 'N1', S)).toBe(12) // samedi
    expect(shiftHours('2027-03-28', 'N1', S)).toBe(12) // dimanche, lendemain férié
    expect(shiftHours('2027-03-29', 'N1', S)).toBe(11) // lundi de Pâques, mardi normal
  })
  it('veille de férié en semaine : 13 h', () => {
    expect(shiftHours('2027-07-20', 'N1', S)).toBe(13)
  })
  it('férié suivi d\'un samedi : 12 h', () => {
    expect(shiftHours('2026-12-25', 'N2', S)).toBe(12)
  })
  it('réveillons : 24/12 démarre à 8 h, la nuit du 24 va vers Noël', () => {
    expect(shiftHours('2026-12-24', 'N1', S)).toBe(13)
    expect(shiftHours('2026-12-23', 'N1', S)).toBe(12) // 24/12 ne décale pas
  })
  it('passage d\'année : 31/12/2026 jeudi → 1/1 férié', () => {
    expect(shiftHours('2026-12-31', 'N1', S)).toBe(13)
    expect(shiftHours('2027-01-01', 'N1', S)).toBe(12) // vendredi férié, samedi suivant
  })
  it('férié ajouté manuellement : décale les horaires', () => {
    const s = { ...S, holidayOverrides: { added: ['2026-12-23'], removed: [] } }
    expect(shiftHours('2026-12-22', 'N1', s)).toBe(13)
    expect(shiftHours('2026-12-23', 'N1', s)).toBe(11)
  })
  it('férié retiré : plus de décalage', () => {
    const s = { ...S, holidayOverrides: { added: [], removed: ['2027-07-21'] } }
    expect(shiftHours('2027-07-20', 'N1', s)).toBe(12)
  })
})
