import { describe, expect, it } from 'vitest'
import { fmtDelta, fmtHours, fmtPct, fmtScore } from './format'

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
})
