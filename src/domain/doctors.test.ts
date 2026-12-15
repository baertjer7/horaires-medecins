import { describe, expect, it } from 'vitest'
import { countsInStats, doctorGroup, generateTempPassword, isShortNameTaken, nextColorKey, PASSWORD_ALPHABET } from './doctors'

describe('nextColorKey', () => {
  it('prend la première teinte libre', () => {
    expect(nextColorKey([])).toBe('1')
    expect(nextColorKey(['1', '2', '4'])).toBe('3')
  })

  it('recommence le cycle quand les 20 teintes sont prises', () => {
    const all = Array.from({ length: 20 }, (_, i) => String(i + 1))
    expect(nextColorKey(all)).toBe('1')
    expect(nextColorKey([...all, '1'])).toBe('2')
  })
})

describe('generateTempPassword', () => {
  it('12 caractères tirés de l’alphabet sans ambiguïté', () => {
    const p = generateTempPassword()
    expect(p).toHaveLength(12)
    for (const c of p) expect(PASSWORD_ALPHABET).toContain(c)
    for (const c of '0O1lI') expect(PASSWORD_ALPHABET).not.toContain(c)
  })
})

describe('countsInStats', () => {
  const d = {
    id: 'd1', displayName: 'Jeanne Martin', shortName: 'Martin', color: '1', role: 'utilisateur' as const,
    isExternal: false, isOccasional: false, fixedDays: false, startDate: '2024-01-01', endDate: null,
  }
  it('seul le médecin classique compte dans les statistiques', () => {
    expect(countsInStats(d)).toBe(true)
    expect(countsInStats({ ...d, isExternal: true })).toBe(false)
    expect(countsInStats({ ...d, isOccasional: true })).toBe(false)
  })
})

describe('doctorGroup / isShortNameTaken', () => {
  const d = {
    id: 'd1', displayName: 'Jeanne Martin', shortName: 'Martin', color: '1', role: 'utilisateur' as const,
    isExternal: false, isOccasional: false, fixedDays: false, startDate: '2024-01-01', endDate: null,
  }

  it('classe actifs, extérieurs et partis', () => {
    expect(doctorGroup(d, '2027-01-01')).toBe('actif')
    expect(doctorGroup({ ...d, isExternal: true }, '2027-01-01')).toBe('exterieur')
    expect(doctorGroup({ ...d, isOccasional: true }, '2027-01-01')).toBe('occasionnel')
    expect(doctorGroup({ ...d, isExternal: true, endDate: '2026-12-31' }, '2027-01-01')).toBe('parti')
    expect(doctorGroup({ ...d, endDate: '2026-12-31' }, '2027-01-01')).toBe('parti')
    expect(doctorGroup({ ...d, endDate: '2027-01-31' }, '2027-01-01')).toBe('actif')
  })

  it('compare les noms sans casse et ignore la fiche modifiée', () => {
    expect(isShortNameTaken(' martin ', [d])).toBe(true)
    expect(isShortNameTaken('Martin', [d], 'd1')).toBe(false)
    expect(isShortNameTaken('Martin J.', [d])).toBe(false)
  })
})
