import { describe, expect, it } from 'vitest'
import type { Candidate } from '../../domain/suggest'
import { optionLabel, postTitle, reasonLabel } from './reason'

const cand = (over: Partial<Candidate>): Candidate => ({
  doctorId: 'd', indicator: 'pctWeekend', before: 30.6, after: 33, target: 34.6, holidayAverage: null,
  onLeave: false, hasDesiderata: false, lastMinuteDesiderata: false, alreadyThatDay: false, lastYearSameHoliday: false, holidaysThisYear: 0,
  ...over,
})

describe('reasonLabel FR', () => {
  it('week-ends sous la cible', () => {
    expect(reasonLabel(cand({}), 'fr')).toBe('4 % de week-ends sous la cible')
  })
  it('nuits au-dessus de la cible', () => {
    expect(reasonLabel(cand({ indicator: 'pctNight', before: 47, target: 42.1 }), 'fr'))
      .toBe('5 % de nuits au-dessus de la cible')
  })
  it('pénibilité sous / au-dessus de la cible', () => {
    const p = { indicator: 'penibilite' as const, before: 1.22, target: 1.294 }
    expect(reasonLabel(cand(p), 'fr')).toBe('pénibilité sous la cible (1,22 pour 1,29)')
    expect(reasonLabel(cand({ ...p, before: 1.4 }), 'fr')).toBe('pénibilité au-dessus de la cible (1,40 pour 1,29)')
  })
  it('férié : nombre cette année et moyenne', () => {
    const h = { indicator: 'pctHoliday' as const, before: 0, target: 3, holidayAverage: 1.4 }
    expect(reasonLabel(cand(h), 'fr')).toBe('0 férié sur 12 mois (moyenne 1,4)')
    expect(reasonLabel(cand({ ...h, holidaysThisYear: 2 }), 'fr')).toBe('2 fériés sur 12 mois (moyenne 1,4)')
    expect(reasonLabel(cand({ ...h, lastYearSameHoliday: true }), 'fr'))
      .toBe('0 férié sur 12 mois (moyenne 1,4) · a fait ce férié l’an dernier')
  })
  it('férié sans moyenne : le nombre seul', () => {
    expect(reasonLabel(cand({ indicator: 'pctHoliday', before: 0, holidayAverage: null }), 'fr'))
      .toBe('0 férié sur 12 mois')
  })
  it('pas d’historique (avant inconnu ou cible inconnue)', () => {
    expect(reasonLabel(cand({ before: null }), 'fr')).toBe('pas encore d’historique')
    expect(reasonLabel(cand({ target: null }), 'fr')).toBe('pas encore d’historique')
  })
  it('écart arrondi à 0 : dans la cible', () => {
    expect(reasonLabel(cand({ before: 34.9 }), 'fr')).toBe('dans la cible')
    expect(reasonLabel(cand({ indicator: 'penibilite', before: 1.295, target: 1.294 }), 'fr')).toBe('dans la cible')
  })
  it('pénibilité : dans la cible seulement si les deux valeurs arrondies à 2 décimales sont égales', () => {
    const p = { indicator: 'penibilite' as const }
    // Écart de 0,002 mais 1,29 ≠ 1,30 à l'affichage : on ne peut pas écrire « dans la cible ».
    expect(reasonLabel(cand({ ...p, before: 1.294, target: 1.296 }), 'fr'))
      .toBe('pénibilité sous la cible (1,29 pour 1,30)')
    // Écart de 0,0058 mais 1,29 = 1,29 : dans la cible.
    expect(reasonLabel(cand({ ...p, before: 1.2851, target: 1.2909 }), 'fr')).toBe('dans la cible')
  })
  it('férié sans historique (avant inconnu) garde la mention de l’an dernier', () => {
    expect(reasonLabel(cand({ indicator: 'pctHoliday', before: null, lastYearSameHoliday: true }), 'fr'))
      .toBe('pas encore d’historique · a fait ce férié l’an dernier')
    expect(reasonLabel(cand({ indicator: 'pctHoliday', before: null }), 'fr')).toBe('pas encore d’historique')
  })
})

describe('reasonLabel NL', () => {
  it('mêmes cas en néerlandais', () => {
    expect(reasonLabel(cand({}), 'nl')).toBe('4 % weekends onder het doel')
    expect(reasonLabel(cand({ indicator: 'pctNight', before: 47, target: 42.1 }), 'nl'))
      .toBe('5 % nachten boven het doel')
    expect(reasonLabel(cand({ indicator: 'penibilite', before: 1.22, target: 1.294 }), 'nl'))
      .toBe('zwaarte onder het doel (1,22 voor 1,29)')
    expect(reasonLabel(cand({ indicator: 'pctHoliday', before: 0, holidayAverage: 1.4 }), 'nl'))
      .toBe('0 feestdagen in 12 maanden (gemiddeld 1,4)')
    expect(reasonLabel(cand({ indicator: 'pctHoliday', before: 0, holidayAverage: 1.4, lastYearSameHoliday: true }), 'nl'))
      .toBe('0 feestdagen in 12 maanden (gemiddeld 1,4) · deed deze feestdag vorig jaar')
    expect(reasonLabel(cand({ indicator: 'pctHoliday', before: 0, holidaysThisYear: 0, holidayAverage: null }), 'nl'))
      .toBe('0 feestdagen in 12 maanden')
    expect(reasonLabel(cand({ indicator: 'pctHoliday', before: 1, holidaysThisYear: 1, holidayAverage: null }), 'nl'))
      .toBe('1 feestdag in 12 maanden')
    expect(reasonLabel(cand({ before: null }), 'nl')).toBe('nog geen historiek')
    expect(reasonLabel(cand({ before: 34.9 }), 'nl')).toBe('binnen het doel')
  })
})

describe('optionLabel', () => {
  it('nom + étiquettes, sans raison', () => {
    expect(optionLabel('Dupont', cand({ onLeave: true, hasDesiderata: true, alreadyThatDay: true }), 'fr'))
      .toBe('Dupont · congé · desiderata · déjà ce jour')
    // « L'an dernier » n'apparaît que dans la raison, pas deux fois dans la bulle.
    expect(optionLabel('Dupont', cand({ lastYearSameHoliday: true }), 'fr')).toBe('Dupont')
    expect(optionLabel('Dupont', cand({}), 'fr')).toBe('Dupont')
    expect(optionLabel('Dupont', cand({ onLeave: true, alreadyThatDay: true }), 'nl'))
      .toBe('Dupont · verlof · al die dag')
  })
})

describe('postTitle', () => {
  it('jour de la semaine, date et shift', () => {
    expect(postTitle('2027-01-09', 'J3', 'nl')).toBe('zaterdag 9 januari — X-shift')
    expect(postTitle('2027-01-09', 'J2', 'fr')).toBe('samedi 9 janvier — Shift 2 jour')
  })
})

describe('férié Or : rotation', () => {
  const or = { indicator: 'pctHoliday' as const, before: 0, target: 3, holidayPoints: 6 }
  it('jamais fait, ou l’année du dernier', () => {
    expect(reasonLabel(cand({ ...or, orLastYear: null }), 'fr')).toBe('jamais fait ce férié · 6 points sur 12 mois')
    expect(reasonLabel(cand({ ...or, orLastYear: 2024 }), 'fr')).toBe('dernier : 2024 · 6 points sur 12 mois')
    expect(reasonLabel(cand({ ...or, orLastYear: 2024 }), 'nl')).toBe('laatste: 2024 · 6 punten in 12 maanden')
  })
  it('même sans écart calculable', () => {
    expect(reasonLabel(cand({ ...or, before: null, orLastYear: null }), 'fr')).toBe('jamais fait ce férié · 6 points sur 12 mois')
  })
})
