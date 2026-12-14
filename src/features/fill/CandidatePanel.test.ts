import { describe, expect, it } from 'vitest'
import type { Candidate } from '../../domain/suggest'
import { gapLabel, optionLabel } from './CandidatePanel'

const cand = (over: Partial<Candidate>): Candidate => ({
  doctorId: 'd', indicator: 'pctNight', before: 10, after: 20, group: 18,
  onLeave: false, hasDesiderata: false, alreadyThatDay: false, lastYearSameHoliday: false, holidaysThisYear: 0,
  ...over,
})

describe('gapLabel', () => {
  it('points signés avec un vrai moins, par indicateur', () => {
    expect(gapLabel(cand({}))).toBe('−8 pts nuits')
    expect(gapLabel(cand({ indicator: 'pctWeekend', before: 30, group: 25 }))).toBe('+5 pts week-ends')
    expect(gapLabel(cand({ indicator: 'pctHoliday', before: 0, group: 5 }))).toBe('−5 pts fériés')
  })
  it('zéro : « 0 pt »', () => {
    expect(gapLabel(cand({ before: 18 }))).toBe('0 pt nuits')
  })
  it('pénibilité : deux décimales, virgule', () => {
    expect(gapLabel(cand({ indicator: 'penibilite', before: 1.03, group: 1.15 }))).toBe('−0,12 pénibilité')
  })
  it('valeur inconnue : pas de libellé', () => {
    expect(gapLabel(cand({ before: null }))).toBeNull()
  })
})

describe('optionLabel', () => {
  it('garde les marqueurs, sans parenthèse si l’écart est inconnu', () => {
    expect(optionLabel('Dupont', cand({ onLeave: true, hasDesiderata: true, alreadyThatDay: true })))
      .toBe('Dupont (−8 pts nuits) · congé · desiderata · déjà ce jour')
    expect(optionLabel('Dupont', cand({ before: null, lastYearSameHoliday: true }))).toBe('Dupont · férié l’an dernier')
  })
})
