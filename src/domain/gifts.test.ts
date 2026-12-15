import { describe, expect, it } from 'vitest'
import { fmtGiftHours, fmtHalfHours, fmtSignedGiftHours } from './format'
import { adjacentHolders, netGiftHours, orderGiftColleagues, shiftDurationHours } from './gifts'
import type { HourGift } from './gifts'
import { DEFAULT_SETTINGS } from './types'
import type { Assignment, Doctor, PostCode } from './types'

const a = (date: string, post: PostCode, doctorId: string | null): Assignment => ({ id: `${date}${post}`, date, post, doctorId })
function doctor(id: string, shortName: string): Doctor {
  return {
    id, displayName: shortName, shortName, color: '1', role: 'utilisateur', isExternal: false,
    isOccasional: false, fixedDays: false, startDate: '2020-01-01', endDate: null,
  }
}

const planning = [
  a('2027-01-19', 'N1', 'n1prev'), a('2027-01-19', 'N2', 'n2prev'),
  a('2027-01-20', 'J1', 'me'), a('2027-01-20', 'J2', 'j2'), a('2027-01-20', 'J3', 'x'),
  a('2027-01-20', 'N1', 'n1'), a('2027-01-20', 'N2', 'n1'),
  a('2027-01-21', 'J1', 'j1next'), a('2027-01-21', 'J2', null), a('2027-01-21', 'J3', 'me'),
]

describe('adjacentHolders', () => {
  it('shift de jour de D : nuits de D−1 puis de D', () => {
    expect(adjacentHolders({ date: '2027-01-20', post: 'J1' }, planning, 'me')).toEqual(['n1prev', 'n2prev', 'n1'])
  })
  it('nuit de D : shifts de jour de D puis de D+1, sans soi-même ni case vide', () => {
    expect(adjacentHolders({ date: '2027-01-20', post: 'N1' }, planning, 'me')).toEqual(['j2', 'x', 'j1next'])
  })
})

describe('orderGiftColleagues', () => {
  it('voisins d’abord (dans l’ordre donné), puis les autres par ordre alphabétique', () => {
    const all = [doctor('c', 'Claes'), doctor('a', 'Aubry'), doctor('b', 'Bernard'), doctor('d', 'Dubois')]
    const { near, others } = orderGiftColleagues(all, ['d', 'unknown', 'b'], 'fr')
    expect(near.map((d) => d.shortName)).toEqual(['Dubois', 'Bernard'])
    expect(others.map((d) => d.shortName)).toEqual(['Aubry', 'Claes'])
  })
})

describe('shiftDurationHours', () => {
  it('durée réelle du shift : jour 12 h, X 9 h, nuit du vendredi 13 h, du dimanche 11 h', () => {
    expect(shiftDurationHours('J1', '2027-01-20', DEFAULT_SETTINGS)).toBe(12)
    expect(shiftDurationHours('J3', '2027-01-20', DEFAULT_SETTINGS)).toBe(9)
    expect(shiftDurationHours('N1', '2027-01-22', DEFAULT_SETTINGS)).toBe(13)
    expect(shiftDurationHours('N2', '2027-01-24', DEFAULT_SETTINGS)).toBe(11)
  })
})

describe('netGiftHours', () => {
  const g = (over: Partial<HourGift>): HourGift => ({
    id: 'g', assignmentId: 'x', date: '2027-01-20', post: 'J1', giverId: 'me', receiverId: 'you', hours: 2,
    status: 'acceptee', createdAt: '', decidedAt: null, ...over,
  })
  it('−h pour le donneur, +h pour le receveur, rien pour les autres statuts', () => {
    const gifts = [g({}), g({ hours: 0.5 }), g({ status: 'en_attente' }), g({ post: 'N1' })]
    expect(netGiftHours(gifts, 'me', '2027-01-20', 'J1')).toBe(-2.5)
    expect(netGiftHours(gifts, 'you', '2027-01-20', 'J1')).toBe(2.5)
    expect(netGiftHours(gifts, 'third', '2027-01-20', 'J1')).toBe(0)
  })
})

describe('formats d’heures de don', () => {
  it('demi-heures avec virgule, signe, néerlandais', () => {
    expect(fmtHalfHours(12)).toBe('12')
    expect(fmtHalfHours(1.5)).toBe('1,5')
    expect(fmtGiftHours(1.5)).toBe('1,5 h')
    expect(fmtGiftHours(2, 'nl')).toBe('2 u')
    expect(fmtSignedGiftHours(-2)).toBe('−2 h')
    expect(fmtSignedGiftHours(2)).toBe('+2 h')
    expect(fmtSignedGiftHours(-1.5, 'fr', true)).toBe('-1,5 h')
  })
})
