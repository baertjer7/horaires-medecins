import { expect, it } from 'vitest'
import { monthMarks } from './monthMarks'
import { DEFAULT_SETTINGS } from './types'

it('mai 2027 : fériés et long week-end de Pentecôte', () => {
  const marks = monthMarks('2027-05-01', '2027-05-31', DEFAULT_SETTINGS).map((m) => [m.kind, m.start, m.end, m.fromNight])
  expect(marks).toEqual([
    ['holiday', '2027-05-01', '2027-05-01', false],
    ['holiday', '2027-05-06', '2027-05-06', false],
    ['longWeekend', '2027-05-14', '2027-05-17', true],
    ['holiday', '2027-05-17', '2027-05-17', false],
  ])
})

it('un long week-end à cheval sur deux mois apparaît dans les deux ; un mois sans rien est vide', () => {
  // 1er novembre 2027 : un lundi.
  for (const [from, to] of [['2027-10-01', '2027-10-31'], ['2027-11-01', '2027-11-30']]) {
    expect(monthMarks(from, to, DEFAULT_SETTINGS)).toContainEqual(
      expect.objectContaining({ kind: 'longWeekend', start: '2027-10-29', end: '2027-11-01' }),
    )
  }
  expect(monthMarks('2027-02-01', '2027-02-28', DEFAULT_SETTINGS)).toEqual([])
})
