import { describe, expect, it } from 'vitest'
import { fmtDelta, fmtEuro, fmtHours, fmtPct, fmtRate, fmtRates, fmtScore, fmtShare } from './format'

describe('format', () => {
  it('fmtPct : « — » si non calculable, sinon entier et « % »', () => {
    expect(fmtPct(null)).toBe('—')
    expect(fmtPct(49.6)).toBe('50\u00a0%')
    expect(fmtPct(0)).toBe('0\u00a0%')
  })
  it('fmtScore : deux décimales, virgule', () => {
    expect(fmtScore(null)).toBe('—')
    expect(fmtScore(1.2)).toBe('1,20')
  })
  it('fmtHours : heures arrondies', () => {
    expect(fmtHours(62)).toBe('62\u00a0h')
    expect(fmtHours(61.6)).toBe('62\u00a0h')
    expect(fmtHours(null)).toBe('—')
  })
  it('fmtDelta : écart signé', () => {
    expect(fmtDelta(5)).toBe('+5')
    expect(fmtDelta(-3.2)).toBe('−3')
    expect(fmtDelta(0.1, 2)).toBe('+0,10')
    expect(fmtDelta(0.001, 2)).toBe('±0')
  })
})

describe('fmtHours selon la langue', () => {
  it('« h » en français, « u » en néerlandais', () => {
    expect(fmtHours(62)).toBe('62\u00a0h')
    expect(fmtHours(62, 'nl')).toBe('62\u00a0u')
    expect(fmtHours(null, 'nl')).toBe('—')
  })
  it('fmtEuro : format belge, espaces insécables', () => {
    expect(fmtEuro(14820)).toBe('14\u00a0820,00\u00a0€')
    expect(fmtEuro(0)).toBe('0,00\u00a0€')
    expect(fmtEuro(399.956)).toBe('399,96\u00a0€')
    expect(fmtEuro(1234567.5)).toBe('1\u00a0234\u00a0567,50\u00a0€')
  })
  it('fmtRate : tarif horaire', () => {
    expect(fmtRate(90)).toBe('90\u00a0€/h')
    expect(fmtRate(90.5)).toBe('90,50\u00a0€/h')
    expect(fmtRate(90, 'nl')).toBe('90\u00a0€/u')
    expect(fmtRates([90, 95])).toBe('90 / 95\u00a0€/h')
    expect(fmtRates([])).toBe('—')
  })
})

describe('fmtShare', () => {
  it('une décimale au plus, virgule', () => {
    expect(fmtShare(4)).toBe('4')
    expect(fmtShare(13 / 3)).toBe('4,3')
    expect(fmtShare(null)).toBe('—')
  })
})
