import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, type Assignment, type Doctor, type PostCode } from './types'
import { candidateGap, indicatorFor, rankCandidates, upcomingHolidays } from './suggest'
import { belgianHolidays } from './calendar'
import { computeEquity, statsPeriod } from './stats'

const doc = (id: string, over: Partial<Doctor> = {}): Doctor => ({
  id, displayName: id, shortName: id, color: '#000', role: 'utilisateur',
  isExternal: false, isOccasional: false, fixedDays: false, startDate: '2020-01-01', endDate: null, ...over,
})
let n = 0
const asg = (date: string, post: PostCode, doctorId: string | null): Assignment => ({
  id: String(n++), date, post, doctorId,
})
// Les tests historiques comptent depuis 2020 ; stats_start a son propre bloc en bas.
const S = { ...DEFAULT_SETTINGS, statsStart: '2020-01-01' }
const year = { from: '2027-01-01', to: '2027-12-31' }
const poolOf = (a: Assignment[], doctors = [doc('A'), doc('B'), doc('C')]) =>
  computeEquity({ assignments: a, doctors, settings: S, period: year }).pool!
const H = belgianHolidays(2027, S.holidayOverrides)
const base = {
  lastYearAssignments: [] as Assignment[], validatedLeaves: [], desiderata: [],
  settings: S, yearPeriod: year,
}

describe('indicatorFor', () => {
  it('férié > week-end > nuit > pénibilité', () => {
    expect(indicatorFor('2027-12-25', 'J1', H)).toBe('pctHoliday') // samedi férié
    expect(indicatorFor('2027-03-06', 'J1', H)).toBe('pctWeekend')
    expect(indicatorFor('2027-03-02', 'N1', H)).toBe('pctNight')
    expect(indicatorFor('2027-03-02', 'J1', H)).toBe('penibilite')
  })
})

describe('rankCandidates', () => {
  // samedi 2027-03-06 ; A a 1 poste week-end sur 2, B aucun, C aucun
  const assignments = [
    asg('2027-03-13', 'J1', 'A'), asg('2027-03-02', 'J1', 'A'),
    asg('2027-03-03', 'J1', 'B'), asg('2027-03-09', 'J1', 'B'),
    asg('2027-03-04', 'J1', 'C'),
  ]
  const doctors = [doc('A'), doc('B'), doc('C')]

  it('samedi : indicateur week-end, le plus faible % en premier, after > before', () => {
    const r = rankCandidates({ ...base, date: '2027-03-06', post: 'J1', assignments, doctors })
    expect(r.every((c) => c.indicator === 'pctWeekend')).toBe(true)
    expect(r[r.length - 1].doctorId).toBe('A')
    const a = r.find((c) => c.doctorId === 'A')!
    expect(a.before).toBe(50)
    expect(a.after!).toBeGreaterThan(a.before!)
    expect(a.target).toBeCloseTo(poolOf(assignments).pctWeekend)
    expect(r.map((c) => c.doctorId)).toEqual(['B', 'C', 'A'])
  })

  it('candidateGap : négatif pour un médecin en retard, null si inconnu', () => {
    const r = rankCandidates({ ...base, date: '2027-03-06', post: 'J1', assignments, doctors })
    const target = poolOf(assignments).pctWeekend
    expect(candidateGap(r.find((c) => c.doctorId === 'B')!)).toBeCloseTo(0 - target)
    expect(candidateGap(r.find((c) => c.doctorId === 'A')!)).toBeCloseTo(50 - target)
    expect(candidateGap({ ...r[0], before: null })).toBeNull()
  })

  it('le médecin le plus sous la cible est premier, la cible est le pool des médecins comptés', () => {
    // Nuit de semaine : A 100 % de nuits (au-dessus), B 0 % (sous la cible), C sans heures.
    const a = [asg('2027-03-02', 'N1', 'A'), asg('2027-03-03', 'J1', 'B')]
    const r = rankCandidates({ ...base, date: '2027-03-09', post: 'N1', assignments: a, doctors })
    expect(r.every((c) => c.indicator === 'pctNight')).toBe(true)
    expect(r.map((c) => c.doctorId)).toEqual(['C', 'B', 'A'])
    expect(r[0].target).toBeCloseTo(poolOf(a).pctNight)
  })

  it('shift férié : classement contre la cible fériée, moyenne des fériés', () => {
    const cur = [asg('2027-11-01', 'J1', 'B'), asg('2027-11-01', 'N1', 'B'), asg('2027-11-11', 'J1', 'B'),
      asg('2027-03-02', 'J1', 'A')]
    const r = rankCandidates({ ...base, date: '2027-12-25', post: 'J1', assignments: cur, doctors: [doc('A'), doc('B')] })
    expect(r.every((c) => c.indicator === 'pctHoliday')).toBe(true)
    expect(r[0].target).toBeCloseTo(poolOf(cur).pctHoliday)
    expect(r.map((c) => c.doctorId)).toEqual(['A', 'B'])
    // A : 0 férié, B : 2 fériés (1/11 et 11/11) → moyenne 1.
    expect(r[0].holidayAverage).toBe(1)
  })

  it('holidayAverage : null quand personne n’a d’heures', () => {
    const r = rankCandidates({ ...base, date: '2027-03-06', post: 'J1', assignments: [], doctors })
    expect(r.every((c) => c.holidayAverage === null)).toBe(true)
  })

  it('remplace le titulaire actuel dans after', () => {
    const cur = [...assignments, asg('2027-03-06', 'J1', 'A')]
    const r = rankCandidates({ ...base, date: '2027-03-06', post: 'J1', assignments: cur, doctors })
    const b = r.find((c) => c.doctorId === 'B')!
    expect(b.after).toBeCloseTo((12 / 36) * 100)
  })

  it('congé validé / desiderata : listés après les autres', () => {
    const r = rankCandidates({
      ...base, date: '2027-03-06', post: 'J1', assignments, doctors,
      validatedLeaves: [{ id: 'l', doctorId: 'B', startDate: '2027-03-05', endDate: '2027-03-08', status: 'valide', lastMinute: false }],
      desiderata: [{ doctorId: 'C', date: '2027-03-06', part: 'jour', lastMinute: false }],
    })
    // Le congé pèse plus que le desiderata.
    expect(r.map((c) => c.doctorId)).toEqual(['A', 'C', 'B'])
    expect(r.find((c) => c.doctorId === 'B')!.onLeave).toBe(true)
    expect(r.find((c) => c.doctorId === 'C')!.hasDesiderata).toBe(true)
    expect(r.find((c) => c.doctorId === 'A')!.onLeave).toBe(false)
  })

  it('desiderata de dernière minute : un signal, le médecin n’est pas repoussé', () => {
    const r = rankCandidates({
      ...base, date: '2027-03-06', post: 'J1', assignments, doctors,
      desiderata: [{ doctorId: 'B', date: '2027-03-06', part: 'jour', lastMinute: true }],
    })
    const a = r.find((c) => c.doctorId === 'B')!
    expect(a.lastMinuteDesiderata).toBe(true)
    expect(a.hasDesiderata).toBe(false)
    expect(r[0].doctorId).toBe('B')
    // Même classement que sans desiderata.
    const without = rankCandidates({ ...base, date: '2027-03-06', post: 'J1', assignments, doctors })
    expect(r.map((c) => c.doctorId)).toEqual(without.map((c) => c.doctorId))
    expect(without.find((c) => c.doctorId === 'B')!.lastMinuteDesiderata).toBe(false)
  })

  it('desiderata de campagne : repousse le médecin, sans étiquette de dernière minute', () => {
    const r = rankCandidates({
      ...base, date: '2027-03-06', post: 'J1', assignments, doctors,
      desiderata: [{ doctorId: 'B', date: '2027-03-06', part: 'jour', lastMinute: false }],
    })
    const a = r.find((c) => c.doctorId === 'B')!
    expect(a.hasDesiderata).toBe(true)
    expect(a.lastMinuteDesiderata).toBe(false)
    expect(r[r.length - 1].doctorId).toBe('B')
  })

  it('déjà un autre shift ce jour : après les libres et le desiderata, avant le congé', () => {
    // C n'a aucune heure (premier au classement) mais tient déjà N1 ce jour-là.
    const a = [asg('2027-03-06', 'N1', 'C'), asg('2027-03-02', 'J1', 'A'), asg('2027-03-03', 'J1', 'B')]
    const r = rankCandidates({
      ...base, date: '2027-03-06', post: 'J1', assignments: a, doctors: [doc('A'), doc('B'), doc('C'), doc('D')],
      validatedLeaves: [{ id: 'l', doctorId: 'D', startDate: '2027-03-06', endDate: '2027-03-06', status: 'valide', lastMinute: false }],
      desiderata: [{ doctorId: 'B', date: '2027-03-06', part: 'jour', lastMinute: false }],
    })
    expect(r.find((c) => c.doctorId === 'C')!.alreadyThatDay).toBe(true)
    expect(r.map((c) => c.doctorId)).toEqual(['A', 'B', 'C', 'D'])
  })

  it('un médecin déjà de garde ce jour n’est jamais dans les 3 premiers s’il y a assez de libres', () => {
    const ds = ['A', 'B', 'C', 'D'].map((id) => doc(id))
    const a = [asg('2027-03-06', 'N1', 'A')]
    const r = rankCandidates({ ...base, date: '2027-03-06', post: 'J1', assignments: a, doctors: ds })
    expect(r.slice(0, 3).some((c) => c.alreadyThatDay)).toBe(false)
    expect(r[3].doctorId).toBe('A')
  })

  it('exclut les médecins partis, non commencés et externes', () => {
    const ds = [doc('A'), doc('B', { endDate: '2027-02-28' }), doc('C', { startDate: '2027-04-01' }),
      doc('X', { isExternal: true }), doc('O', { isOccasional: true })]
    const r = rankCandidates({ ...base, date: '2027-03-06', post: 'J1', assignments: [], doctors: ds })
    expect(r.map((c) => c.doctorId)).toEqual(['A'])
  })

  it('null en premier ; alreadyThatDay', () => {
    const a = [asg('2027-03-06', 'N1', 'A'), asg('2027-03-02', 'J1', 'B')]
    const r = rankCandidates({ ...base, date: '2027-03-06', post: 'J1', assignments: a,
      doctors: [doc('A'), doc('B'), doc('C')] })
    // C et A... A a 12 h (100 % week-end), B 0 %, C null
    expect(r[0].doctorId).toBe('C')
    expect(r[0].before).toBeNull()
    expect(r.find((c) => c.doctorId === 'A')!.alreadyThatDay).toBe(true)
    expect(r.find((c) => c.doctorId === 'B')!.alreadyThatDay).toBe(false)
  })

  it('lastYearSameHoliday et holidaysThisYear', () => {
    const last = [asg('2026-12-25', 'N1', 'A')]
    const cur = [asg('2027-11-01', 'J1', 'B'), asg('2027-11-01', 'N1', 'B'), asg('2027-11-11', 'J1', 'B')]
    const r = rankCandidates({ ...base, lastYearAssignments: last, date: '2027-12-25', post: 'J1',
      assignments: cur, doctors: [doc('A'), doc('B')] })
    expect(r.every((c) => c.indicator === 'pctHoliday')).toBe(true)
    expect(r.find((c) => c.doctorId === 'A')!.lastYearSameHoliday).toBe(true)
    expect(r.find((c) => c.doctorId === 'B')!.lastYearSameHoliday).toBe(false)
    expect(r.find((c) => c.doctorId === 'B')!.holidaysThisYear).toBe(2)
    const nonHoliday = rankCandidates({ ...base, lastYearAssignments: last, date: '2027-03-02', post: 'J1',
      assignments: [], doctors: [doc('A')] })
    expect(nonHoliday[0].lastYearSameHoliday).toBe(false)
  })

  it('lastYearSameHoliday par libellé pour les fêtes mobiles', () => {
    // Lundi de Pâques 2026-04-06, 2027-03-29
    const last = [asg('2026-04-06', 'J2', 'A')]
    const r = rankCandidates({ ...base, lastYearAssignments: last, date: '2027-03-29', post: 'J1',
      assignments: [], doctors: [doc('A'), doc('B')] })
    expect(r.find((c) => c.doctorId === 'A')!.lastYearSameHoliday).toBe(true)
  })
})

describe('upcomingHolidays', () => {
  it('liste 24/12, 25/12, 31/12 avec suggestion', () => {
    const last = [asg('2026-12-25', 'J1', 'A'), asg('2026-12-24', 'N1', 'B')]
    const cur = [asg('2027-11-01', 'J1', 'C')]
    const r = upcomingHolidays({
      from: '2027-12-01', months: 1, assignments: cur, lastYearAssignments: last,
      doctors: [doc('A'), doc('B'), doc('C'), doc('D')], settings: S, yearPeriod: year,
    })
    expect(r.map((h) => h.date)).toEqual(['2027-12-24', '2027-12-25', '2027-12-31'])
    expect(r[1].lastYearDoctorIds).toEqual(['A'])
    expect(r[1].holidaysThisYear).toEqual({ A: 0, B: 0, C: 1, D: 0 })
    // 25/12 : pas A (l'a fait), pas C (1 férié) ; B et D à 0, % null → B par nom
    expect(r[1].suggestedDoctorId).toBe('B')
    expect(r[0].suggestedDoctorId).toBe('A')
    r.forEach((h) => expect(h.suggestedDoctorId).not.toBeNull())
  })

  it('réveillons, Noël et Nouvel An : un seul médecin suggéré pour le jour et la nuit, « idéalement en 24 h »', () => {
    const r = upcomingHolidays({
      from: '2027-12-01', months: 2, assignments: [], lastYearAssignments: [], orHistory: [],
      doctors: [doc('A'), doc('B')], settings: S, yearPeriod: year,
    })
    const by = (d: string) => r.find((h) => h.date === d)!
    for (const d of ['2027-12-24', '2027-12-25', '2027-12-31', '2028-01-01']) {
      expect(by(d).ideal24h, d).toBe(true)
      expect(by(d).suggestedDoctorId, d).not.toBeNull() // une seule suggestion par date : même médecin de jour et de nuit
    }
    expect(r.filter((h) => !h.ideal24h)).toEqual([]) // décembre-janvier : pas d'autre férié
    expect(by('2027-12-24')).toMatchObject({ medal: 'or', dayMedal: 'argent', nightMedal: 'or' })
    expect(by('2027-12-25')).toMatchObject({ dayMedal: 'or', nightMedal: 'or' })
  })

  it('un autre férié n’est pas « idéalement en 24 h »', () => {
    const r = upcomingHolidays({
      from: '2027-11-01', months: 1, assignments: [], lastYearAssignments: [],
      doctors: [doc('A')], settings: S, yearPeriod: year,
    })
    expect(r.map((h) => [h.date, h.ideal24h])).toEqual([['2027-11-01', false], ['2027-11-11', false]])
  })

  it('null sans candidat', () => {
    const r = upcomingHolidays({
      from: '2027-12-01', months: 1, assignments: [], lastYearAssignments: [],
      doctors: [doc('A', { endDate: '2027-06-30' })], settings: S, yearPeriod: year,
    })
    expect(r.every((h) => h.suggestedDoctorId === null)).toBe(true)
  })
})

describe('stats_start dans les suggestions', () => {
  const doctors = [doc('A'), doc('B')]
  const start = '2026-12-01'
  const input = {
    lastYearAssignments: [] as Assignment[], validatedLeaves: [], desiderata: [],
    settings: { ...S, statsStart: start },
    yearPeriod: statsPeriod(2026, start),
    date: '2026-12-12', post: 'J1' as PostCode, doctors,
  }
  it('un shift du 14/11/2026 ne compte pas, celui du 5/12/2026 compte', () => {
    const assignments = [asg('2026-11-14', 'J1', 'A'), asg('2026-12-05', 'J1', 'B')]
    const c = rankCandidates({ ...input, assignments })
    expect(c.find((x) => x.doctorId === 'A')!.before).toBeNull()
    expect(c.find((x) => x.doctorId === 'B')!.before).toBe(100)
  })
  it('date à remplir antérieure à stats_start : ni écart ni projection', () => {
    const assignments = [asg('2026-12-05', 'J1', 'B')]
    const c = rankCandidates({ ...input, date: '2026-11-20', assignments })
    expect(c.every((x) => x.before === null && x.after === null && x.target === null)).toBe(true)
    expect(c.every((x) => candidateGap(x) === null)).toBe(true)
  })
  it('sans période (année antérieure) : aucun écart calculable', () => {
    const c = rankCandidates({ ...input, yearPeriod: null, assignments: [asg('2026-12-05', 'J1', 'B')] })
    expect(c.every((x) => x.before === null && x.target === null)).toBe(true)
  })
  it('le titulaire d’un férié avant stats_start n’est pas retenu comme « l’an dernier »', () => {
    const lastYear = [asg('2025-12-25', 'J1', 'A')]
    const xmasOf = (l: ReturnType<typeof upcomingHolidays>) => l.find((h) => h.date === '2026-12-25')!
    const xmas = xmasOf(upcomingHolidays({
      from: '2026-12-14', months: 1, assignments: [], lastYearAssignments: lastYear,
      doctors, settings: { ...S, statsStart: start }, yearPeriod: statsPeriod(2026, start),
    }))
    expect(xmas.lastYearDoctorIds).toEqual([])
    const xmas2 = xmasOf(upcomingHolidays({
      from: '2026-12-14', months: 1, assignments: [], lastYearAssignments: lastYear,
      doctors, settings: { ...S, statsStart: '2025-01-01' }, yearPeriod: statsPeriod(2026, '2025-01-01'),
    }))
    expect(xmas2.lastYearDoctorIds).toEqual(['A'])
  })
})

describe('médailles et rotation Or', () => {
  const doctors = [doc('A'), doc('B'), doc('C'), doc('D')]
  const history = [
    asg('2025-12-25', 'J1', 'A'), asg('2024-12-25', 'J1', 'B'), asg('2023-12-25', 'J1', 'C'), // D : jamais le 25
    asg('2025-12-24', 'J1', 'D'), // D a fait le 24, pas le 25
  ]
  const input = {
    from: '2027-12-01', months: 1, assignments: [] as Assignment[], lastYearAssignments: [] as Assignment[],
    doctors, settings: S, yearPeriod: year,
  }
  it('chaque férié porte sa médaille', () => {
    const r = upcomingHolidays({ ...input, from: '2027-11-01', months: 2, orHistory: history })
    expect(r.map((h) => [h.date, h.medal])).toEqual([
      ['2027-11-01', 'bronze'], ['2027-11-11', 'bronze'],
      ['2027-12-24', 'or'], ['2027-12-25', 'or'], ['2027-12-31', 'or'],
    ])
  })
  it('Or : jamais fait d’abord, puis le plus ancien ; année du dernier shift indiquée', () => {
    const r = upcomingHolidays({ ...input, orHistory: history })
    const xmas = r.find((h) => h.date === '2027-12-25')!
    expect(xmas.suggestedDoctorId).toBe('D') // jamais le 25/12
    expect(xmas.suggestedLastYear).toBeNull()
    const withD = upcomingHolidays({ ...input, orHistory: [...history, asg('2026-12-25', 'J1', 'D')] })
    const xmas2 = withD.find((h) => h.date === '2027-12-25')!
    expect(xmas2.suggestedDoctorId).toBe('C') // 2023 : le plus ancien
    expect(xmas2.suggestedLastYear).toBe(2023)
  })
  it('Or : à égalité d’année, le moins de points sur 12 mois', () => {
    const hist = [asg('2025-12-25', 'J1', 'A'), asg('2025-12-25', 'J2', 'B')]
    const cur = [asg('2027-05-01', 'J1', 'A'), asg('2027-05-01', 'N1', 'A')] // A : 4 points
    const r = upcomingHolidays({
      ...input, doctors: [doc('A'), doc('B')], assignments: cur, orHistory: hist,
    })
    expect(r.find((h) => h.date === '2027-12-25')!.suggestedDoctorId).toBe('B')
  })
  it('hors Or : pas d’année de rotation', () => {
    const r = upcomingHolidays({ ...input, from: '2027-11-01', orHistory: history })
    expect(r[0].suggestedLastYear).toBeUndefined()
  })
  it('rankCandidates : sur un férié Or, la rotation passe avant l’écart', () => {
    const c = rankCandidates({
      date: '2027-12-25', post: 'J1', assignments: [], lastYearAssignments: [], doctors,
      validatedLeaves: [], desiderata: [], settings: S, yearPeriod: year, orHistory: history,
    })
    expect(c.map((x) => x.doctorId)).toEqual(['D', 'C', 'B', 'A'])
    expect(c.map((x) => x.orLastYear)).toEqual([null, 2023, 2024, 2025])
  })
})
