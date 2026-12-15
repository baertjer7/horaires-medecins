import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from './types'
import type { Assignment, Doctor, IsoDate, PostCode, Settings } from './types'
import {
  longWeekendGapWord, longWeekendOfCell, longWeekendShare, longWeekendShiftCount, longWeekendWorkers, longWeekends,
} from './longWeekends'

const settings: Settings = DEFAULT_SETTINGS
const ALL: PostCode[] = ['J1', 'J2', 'J3', 'N1', 'N2']

const doc = (id: string, over: Partial<Doctor> = {}): Doctor => ({
  id, displayName: id, shortName: id, color: '1', role: 'utilisateur', isExternal: false, isOccasional: false,
  fixedDays: false, startDate: '2020-01-01', endDate: null, ...over,
})

/** Remplit toutes les cases du bloc avec `filler`, sauf celles de `holders` (date|poste → médecin). */
function fill(posts: [IsoDate, PostCode][], filler: string, holders: Record<string, string> = {}): Assignment[] {
  return posts.map(([date, post], i) => ({ id: `a${i}-${date}-${post}`, date, post, doctorId: holders[`${date}|${post}`] ?? filler }))
}

describe('longWeekends : construction des blocs', () => {
  it('lundi de Pâques 2027 : nuit du vendredi 26/3, samedi, dimanche (nuit comprise) et lundi 29/3 entier', () => {
    const [b, ...rest] = longWeekends({ from: '2027-03-29', to: '2027-03-29' }, settings)
    expect(rest).toEqual([])
    expect(b.holidayDate).toBe('2027-03-29')
    expect(b.label).toBe('Lundi de Pâques')
    expect(b.posts.filter(([d]) => d === '2027-03-26').map(([, p]) => p)).toEqual(['N1', 'N2'])
    for (const d of ['2027-03-27', '2027-03-28', '2027-03-29']) {
      expect(b.posts.filter(([x]) => x === d).map(([, p]) => p).sort()).toEqual([...ALL].sort())
    }
    expect(b.posts).toHaveLength(2 + 15)
  })

  it('férié un vendredi (Noël 2026) : vendredi entier, samedi et dimanche entiers, pas de lundi', () => {
    const [b, ...rest] = longWeekends({ from: '2026-12-25', to: '2026-12-25' }, settings)
    expect(rest).toEqual([])
    expect(b.label).toBe('Noël')
    expect(new Set(b.posts.map(([d]) => d))).toEqual(new Set(['2026-12-25', '2026-12-26', '2026-12-27']))
    expect(b.posts).toHaveLength(15)
    expect(b.posts).toContainEqual(['2026-12-25', 'J1'])
    expect(b.posts).toContainEqual(['2026-12-25', 'N2'])
    expect(b.posts).toContainEqual(['2026-12-27', 'N1'])
  })

  it('férié un dimanche ou un samedi ou en semaine : pas de bloc', () => {
    expect(longWeekends({ from: '2023-01-01', to: '2023-01-01' }, settings)).toEqual([])
    expect(longWeekends({ from: '2026-12-31', to: '2026-12-31' }, settings)).toEqual([]) // jeudi
  })

  it('compte un bloc si le jour férié est dans la fenêtre, même si une partie déborde', () => {
    expect(longWeekends({ from: '2027-03-29', to: '2027-04-30' }, settings)).toHaveLength(1)
    expect(longWeekends({ from: '2027-03-26', to: '2027-03-28' }, settings)).toHaveLength(0)
  })

  it('les réveillons sont dans la carte des fériés, comme pour isLongWeekendPost', () => {
    // 24/12/2029 est un lundi : réveillon de Noël.
    const [b] = longWeekends({ from: '2029-12-24', to: '2029-12-24' }, settings)
    expect(b.label).toBe('Réveillon de Noël')
    expect(b.posts).toContainEqual(['2029-12-21', 'N1'])
  })

  it('vendredi férié suivi d\'un lundi férié : un seul bloc, de vendredi à lundi', () => {
    const s: Settings = { ...settings, holidayOverrides: { added: ['2026-06-05', '2026-06-08'], removed: [] } }
    const blocks = longWeekends({ from: '2026-06-01', to: '2026-06-30' }, s)
    expect(blocks).toHaveLength(1)
    expect(blocks[0].posts).toHaveLength(20)
    expect(blocks[0].holidayDate).toBe('2026-06-05')
  })

  it('longWeekends d\'une période sur le 1er janvier : le bloc de l\'année voisine est vu', () => {
    const [b] = longWeekends({ from: '2027-01-01', to: '2027-01-01' }, settings) // vendredi
    expect(b.label).toBe('Jour de l\'An')
    expect(b.posts).toHaveLength(15)
  })

  it('longWeekendOfCell retrouve le bloc d\'une case, ou null', () => {
    expect(longWeekendOfCell('2027-03-26', 'N1', settings)?.holidayDate).toBe('2027-03-29')
    expect(longWeekendOfCell('2027-03-26', 'J1', settings)).toBeNull()
    expect(longWeekendOfCell('2027-03-28', 'N2', settings)?.holidayDate).toBe('2027-03-29')
    expect(longWeekendOfCell('2026-12-27', 'N2', settings)?.holidayDate).toBe('2026-12-25')
    expect(longWeekendOfCell('2026-12-28', 'J1', settings)).toBeNull()
  })
})

describe('longWeekendShare : libres, moyenne et mots', () => {
  const doctors = [doc('A'), doc('B'), doc('C'), doc('E', { isExternal: true }), doc('O', { isOccasional: true })]
  const period = { from: '2027-01-01', to: '2027-04-30' }
  const month = { year: 2027, month: 4 }
  const [easter] = longWeekends({ from: '2027-03-29', to: '2027-03-29' }, settings)
  const [newYear] = longWeekends({ from: '2027-01-01', to: '2027-01-01' }, settings)

  it('libre = aucun shift dans le bloc, n\'importe quel poste ; la moyenne porte sur le staff actif', () => {
    // Pâques : A travaille la nuit du vendredi ; Nouvel An : B travaille le lundi... pas dans le bloc ; C travaille le dimanche.
    const assignments = [
      ...fill(easter.posts, 'E', { '2027-03-26|N1': 'A' }),
      ...fill(newYear.posts, 'E', { '2027-01-03|J3': 'C' }),
    ]
    const r = longWeekendShare({ assignments, doctors, settings, period, month })
    expect(r.blocks).toHaveLength(2)
    expect(r.free.get('A')).toBe(1)
    expect(r.free.get('B')).toBe(2)
    expect(r.free.get('C')).toBe(1)
    expect(r.free.has('E')).toBe(false)
    expect(r.free.has('O')).toBe(false)
    expect(r.mean).toBeCloseTo(4 / 3)
  })

  it('un bloc dont une case est vide n\'est pas compté (sinon tout le monde serait libre)', () => {
    const partial = fill(easter.posts, 'E').slice(1)
    const r = longWeekendShare({ assignments: partial, doctors, settings, period, month })
    expect(r.blocks).toEqual([])
    expect(r.mean).toBeNull()
    expect(r.free.get('A')).toBe(0)
  })

  it('un bloc dont une case est à doctorId null n\'est pas compté', () => {
    const a = fill(easter.posts, 'E')
    a[3] = { ...a[3], doctorId: null }
    expect(longWeekendShare({ assignments: a, doctors, settings, period, month }).blocks).toEqual([])
  })

  it('hors fenêtre (avant la période) : ignoré ; période nulle : rien', () => {
    const a = fill(easter.posts, 'E')
    expect(longWeekendShare({ assignments: a, doctors, settings, period: { from: '2027-04-01', to: '2027-04-30' }, month }).blocks).toEqual([])
    expect(longWeekendShare({ assignments: a, doctors, settings, period: null, month }).mean).toBeNull()
  })

  it('un médecin non actif dans le mois de référence n\'entre pas dans la moyenne', () => {
    const gone = [...doctors, doc('G', { endDate: '2026-12-31' })]
    const r = longWeekendShare({ assignments: fill(easter.posts, 'E'), doctors: gone, settings, period, month })
    expect(r.staffIds.sort()).toEqual(['A', 'B', 'C'])
  })

  it('shifts de long week-end d\'un médecin (hors staff) sur la fenêtre, blocs incomplets compris', () => {
    const a = fill(easter.posts, 'E', { '2027-03-27|J1': 'O', '2027-03-28|N1': 'O' }).slice(0, 12)
    const blocks = longWeekends(period, settings)
    expect(longWeekendShiftCount(a, blocks, 'O')).toBe(2)
    expect(longWeekendShiftCount(a, blocks, 'A')).toBe(0)
  })

  it('mots : |écart| < 1 juste ; sinon trop / il en manque', () => {
    expect(longWeekendGapWord(0.99)).toBe('fair')
    expect(longWeekendGapWord(-0.99)).toBe('fair')
    expect(longWeekendGapWord(1)).toBe('over')
    expect(longWeekendGapWord(-1.4)).toBe('under')
  })
})

describe('longWeekendWorkers : médecins ayant au moins un shift dans le bloc', () => {
  const [block] = longWeekends({ from: '2027-03-29', to: '2027-03-29' }, settings)

  it('une personne ne compte qu’une fois, quel que soit le nombre de shifts ; les shifts hors bloc et les cases vides sont ignorés', () => {
    const list: Assignment[] = [
      { id: '1', date: '2027-03-27', post: 'J1', doctorId: 'a' },
      { id: '2', date: '2027-03-28', post: 'N2', doctorId: 'a' },
      { id: '3', date: '2027-03-29', post: 'J3', doctorId: 'b' },
      { id: '4', date: '2027-03-26', post: 'J1', doctorId: 'c' }, // vendredi de jour : hors bloc (seulement ses nuits)
      { id: '5', date: '2027-03-26', post: 'N1', doctorId: 'd' }, // nuit du vendredi : dans le bloc
      { id: '6', date: '2027-03-27', post: 'J2', doctorId: null },
      { id: '7', date: '2027-04-05', post: 'J1', doctorId: 'e' },
    ]
    expect([...longWeekendWorkers(list, block)].sort()).toEqual(['a', 'b', 'd'])
  })

  it('bloc vide : personne', () => {
    expect(longWeekendWorkers([], block).size).toBe(0)
  })
})
