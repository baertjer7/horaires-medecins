import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, type Assignment, type Doctor, type PostCode } from './types'
import { datesOfMonth, isWeekendPost, shiftHours } from './calendar'
import {
  BALANCE_INDICATORS, balancePeriod, doctorBalances, excessCells, isMonthComplete, penibiliteExcessLevel, shiftExcessLevel,
  penibiliteWord, previousBalancePeriod, weekendBalances, weekendExcessLevel, weekendGapShifts,
} from './balance'

const S = DEFAULT_SETTINGS
const T = S.thresholds
const POSTS: PostCode[] = ['J1', 'J2', 'J3', 'N1', 'N2']
const doc = (id: string, over: Partial<Doctor> = {}): Doctor => ({
  id, displayName: id, shortName: id, color: '#000', role: 'utilisateur',
  isExternal: false, isOccasional: false, fixedDays: false, startDate: '2020-01-01', endDate: null, ...over,
})
let n = 0
const asg = (date: string, post: PostCode, doctorId: string | null): Assignment => ({
  id: String(n++), date, post, doctorId,
})
const forDates = (dates: string[], posts: PostCode[], id: string) =>
  dates.flatMap((d) => posts.map((p) => asg(d, p, id)))
const R = doc('R')
/** Complète chaque case vide des mois 1..m de 2027 avec le médecin « R » : le pool redevient tout le calendrier. */
const withRest = (assignments: Assignment[], upToMonth: number): Assignment[] => {
  const taken = new Set(assignments.map((x) => `${x.date}|${x.post}`))
  const rest: Assignment[] = []
  for (let m = 1; m <= upToMonth; m++) {
    for (const d of datesOfMonth(2027, m)) for (const p of POSTS) if (!taken.has(`${d}|${p}`)) rest.push(asg(d, p, 'R'))
  }
  return [...assignments, ...rest]
}
const rowOf = (r: ReturnType<typeof doctorBalances>, id: string) => r.rows.find((x) => x.doctorId === id)!

describe('fenêtre glissante de 12 mois', () => {
  const EARLY = '2020-01-01'
  it('balancePeriod : 12 mois pleins, mois affiché compris', () => {
    expect(balancePeriod(2027, 4, EARLY)).toEqual({ from: '2026-05-01', to: '2027-04-30' })
    expect(balancePeriod(2027, 12, EARLY)).toEqual({ from: '2027-01-01', to: '2027-12-31' })
  })
  it('balancePeriod : janvier remonte à février de l\'année précédente (pas de remise à zéro)', () => {
    expect(balancePeriod(2027, 1, EARLY)).toEqual({ from: '2026-02-01', to: '2027-01-31' })
  })
  it('balancePeriod : fin de mois bissextile', () => {
    expect(balancePeriod(2028, 2, EARLY)).toEqual({ from: '2027-03-01', to: '2028-02-29' })
  })
  it('balancePeriod : rognée à statsStart', () => {
    expect(balancePeriod(2027, 4, '2026-09-01')).toEqual({ from: '2026-09-01', to: '2027-04-30' })
    expect(balancePeriod(2027, 3, '2027-02-10')).toEqual({ from: '2027-02-10', to: '2027-03-31' })
    expect(balancePeriod(2026, 12, '2026-12-01')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
  })
  it('balancePeriod : null si le mois précède statsStart', () => {
    expect(balancePeriod(2026, 11, '2026-12-01')).toBeNull()
    expect(balancePeriod(2027, 1, '2027-02-10')).toBeNull()
  })
  it('previousBalancePeriod : même début, fin du mois précédent', () => {
    expect(previousBalancePeriod(2027, 4, EARLY)).toEqual({ from: '2026-05-01', to: '2027-03-31' })
    expect(previousBalancePeriod(2027, 3, '2026-12-01')).toEqual({ from: '2026-12-01', to: '2027-02-28' })
    expect(previousBalancePeriod(2027, 3, '2027-02-10')).toEqual({ from: '2027-02-10', to: '2027-02-28' })
  })
  it('previousBalancePeriod : janvier se termine le 31 décembre précédent', () => {
    expect(previousBalancePeriod(2027, 1, EARLY)).toEqual({ from: '2026-02-01', to: '2026-12-31' })
    expect(previousBalancePeriod(2027, 1, '2026-12-01')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
  })
  it('previousBalancePeriod : null si vide', () => {
    expect(previousBalancePeriod(2026, 12, '2026-12-01')).toBeNull()
    expect(previousBalancePeriod(2027, 1, '2027-02-10')).toBeNull()
  })
  it('doctorBalances compte les shifts de l\'année précédente dans la fenêtre, pas ceux de 13 mois avant', () => {
    const early = { ...S, statsStart: '2020-01-01' }
    const a = [
      ...forDates(['2026-05-02'], ['J1', 'J2'], 'A'), // 2026-05 : premier mois de la fenêtre d'avril 2027
      ...forDates(['2026-03-07'], ['J1', 'J2'], 'A'), // 13 mois avant : hors fenêtre
      ...forDates(['2027-04-06'], ['J1', 'J2'], 'B'),
    ]
    const r = doctorBalances({ assignments: a, doctors: [doc('A'), doc('B')], settings: early, year: 2027, month: 4 })
    const wa = rowOf(r, 'A').indicators.pctWeekend
    expect(wa.after).toBe(100) // 2026-05-02 est un samedi : 2 shifts de week-end, ceux de mars 2026 sont ignorés
    expect(wa.before).toBe(100) // avril 2027 n'a rien changé pour A
    const wb = rowOf(r, 'B').indicators.pctWeekend
    expect(wb.before).toBeNull() // B n'a rien avant avril 2027
    expect(wb.after).toBe(0)
  })
})

describe('pénibilité normalisée dans doctorBalances', () => {
  const allOf = (months: number[], id: string) =>
    months.flatMap((m) => forDates(datesOfMonth(2027, m), POSTS, id))

  it('cible = 1 ; un médecin à la part exacte vaut 1,00 avant (période précédente) et après (période cumulée)', () => {
    const r = doctorBalances({ assignments: allOf([1, 2], 'A'), doctors: [doc('A')], settings: S, year: 2027, month: 2 })
    expect(r.targets!.penibilite).toBe(1)
    const ib = rowOf(r, 'A').indicators.penibilite
    expect(ib.target).toBe(1)
    expect(ib.before).toBeCloseTo(1, 9) // janvier, normalisé par la cible de janvier
    expect(ib.after).toBeCloseTo(1, 9) // janvier-février, normalisé par la cible de janvier-février
    expect(ib.gap).toBeCloseTo(0, 9)
    expect(ib.level).toBe(0)
    expect(penibiliteWord(ib, T)).toBe('ok')
  })

  it('médecin sur les seuls mardis de jour : sous 1, « pas assez de shifts lourds »', () => {
    const tuesdays = datesOfMonth(2027, 1).filter((d) => new Date(`${d}T00:00:00Z`).getUTCDay() === 2)
    const r = doctorBalances({
      assignments: withRest([...forDates(tuesdays, ['J1'], 'A'), asg('2027-01-04', 'N1', 'B')], 1),
      doctors: [doc('A'), doc('B'), R], settings: S, year: 2027, month: 1,
    })
    const ib = rowOf(r, 'A').indicators.penibilite
    expect(ib.after!).toBeCloseTo(1 / r.targets!.penibiliteRaw, 9)
    expect(ib.gap!).toBeLessThan(-0.2)
    expect(ib.level).toBe(-3)
    expect(penibiliteWord(ib, T)).toBe('tooLight')
  })

  it('seuils sur l’échelle normalisée : 1,05 / 1,10 / 1,20 → niveaux 1 / 2 / 3 et mots', () => {
    const ib = (after: number) => ({ before: 1, after, target: 1, gap: after - 1, shiftGap: null, hourGap: null, status: 'same' as const, level: 0 as const })
    expect(penibiliteExcessLevel(1.04 - 1, T)).toBe(0)
    expect(penibiliteExcessLevel(1.05 - 1, T)).toBe(1)
    expect(penibiliteExcessLevel(1.1 - 1, T)).toBe(2)
    expect(penibiliteExcessLevel(1.2 - 1, T)).toBe(3)
    expect(penibiliteExcessLevel(0.8 - 1, T)).toBe(-3)
    expect(penibiliteWord(ib(1.04), T)).toBe('ok')
    expect(penibiliteWord(ib(1.06), T)).toBe('aLittleTooHeavy')
    expect(penibiliteWord(ib(1.12), T)).toBe('muchTooHeavy')
    expect(penibiliteWord(ib(0.94), T)).toBe('tooLight')
  })
})

describe('niveaux d’excès signés', () => {
  it('nuits : sur l’écart en shifts, symétrique', () => {
    const lv = (g: number | null) => shiftExcessLevel(g)
    expect([0, 1, -1].map(lv)).toEqual([0, 0, 0])
    expect([2, 3, 4, 5, 9].map(lv)).toEqual([1, 2, 2, 3, 3])
    expect([-2, -3, -4, -5, -9].map(lv)).toEqual([-1, -2, -2, -3, -3])
    expect(lv(null)).toBe(0)
  })
  it('pénibilité : seuils pen_orange / pen_rouge / 2 × pen_rouge, symétrique', () => {
    expect(penibiliteExcessLevel(0.04, T)).toBe(0)
    expect(penibiliteExcessLevel(0.05, T)).toBe(1)
    expect(penibiliteExcessLevel(0.1, T)).toBe(2)
    expect(penibiliteExcessLevel(0.2, T)).toBe(3)
    expect(penibiliteExcessLevel(-0.04, T)).toBe(0)
    expect(penibiliteExcessLevel(-0.05, T)).toBe(-1)
    expect(penibiliteExcessLevel(-0.1, T)).toBe(-2)
    expect(penibiliteExcessLevel(-0.2, T)).toBe(-3)
    expect(penibiliteExcessLevel(null, T)).toBe(0)
  })
  it('doctorBalances remplit level à partir de shiftGap (nuits)', () => {
    const a = Array.from({ length: 6 }, (_, i) => asg(`2027-01-${String(4 + i).padStart(2, '0')}`, 'N1', 'A'))
    const r = doctorBalances({ assignments: a, doctors: [doc('A')], settings: S, year: 2027, month: 1 })
    const ib = rowOf(r, 'A').indicators.pctNight
    expect(ib.shiftGap).toBe(6 - Math.round((ib.target! / 100) * 6))
    expect(ib.level).toBe(shiftExcessLevel(ib.shiftGap))
  })
})

describe('doctorBalances', () => {
  it('unknown : premier mois de la période (décembre 2026)', () => {
    const a = forDates(['2026-12-05', '2026-12-08'], ['J1', 'J2', 'N1'], 'A')
    const r = doctorBalances({ assignments: a, doctors: [doc('A')], settings: S, year: 2026, month: 12 })
    expect(r.targets).not.toBeNull()
    const ind = rowOf(r, 'A').indicators
    for (const k of BALANCE_INDICATORS) {
      expect(ind[k].before).toBeNull()
      expect(ind[k].after).not.toBeNull()
      expect(ind[k].status).toBe('unknown')
    }
  })

  it('médecin sans aucune heure : null, unknown, score 0', () => {
    const a = forDates(['2027-02-02'], ['J1'], 'A')
    const r = doctorBalances({ assignments: a, doctors: [doc('A'), doc('B')], settings: S, year: 2027, month: 3 })
    const b = rowOf(r, 'B')
    expect(b.score).toBe(0)
    for (const k of BALANCE_INDICATORS) {
      expect(b.indicators[k].after).toBeNull()
      expect(b.indicators[k].gap).toBeNull()
      expect(b.indicators[k].status).toBe('unknown')
      expect(b.indicators[k].level).toBe(0)
    }
  })

  it('mois antérieur à statsStart : pas de cibles', () => {
    const a = forDates(['2026-11-05'], ['J1', 'N1'], 'A')
    const r = doctorBalances({ assignments: a, doctors: [doc('A')], settings: S, year: 2026, month: 11 })
    expect(r.targets).toBeNull()
    expect(r.rows).toHaveLength(1)
    for (const k of BALANCE_INDICATORS) {
      expect(r.rows[0].indicators[k].status).toBe('unknown')
      expect(r.rows[0].indicators[k].after).toBeNull()
      expect(r.rows[0].indicators[k].target).toBeNull()
    }
  })

  it('tri par score décroissant, puis par nom ; externes et inactifs exclus', () => {
    const a = [
      ...forDates(['2027-03-06', '2027-03-07', '2027-03-13', '2027-03-14', '2027-03-20', '2027-03-21'], ['J1', 'J2'], 'Zoe'), // beaucoup de week-end
      ...forDates(['2027-03-02'], ['J1', 'J2'], 'Alice'),
      ...forDates(['2027-03-03'], ['J1', 'J2'], 'Bob'),
      ...forDates(['2027-03-02'], ['J3'], 'Ext'),
      ...forDates(['2027-03-04'], ['J3'], 'Occ'),
    ]
    const docs = [
      doc('Alice'), doc('Bob'), doc('Zoe'), doc('Ext', { isExternal: true }), doc('Occ', { isOccasional: true }),
      doc('Parti', { endDate: '2027-02-15' }), doc('Futur', { startDate: '2027-04-01' }),
    ]
    const r = doctorBalances({ assignments: withRest(a, 3), doctors: [...docs, R], settings: S, year: 2027, month: 3 })
    const named = r.rows.filter((x) => x.doctorId !== 'R') // R : le reste du calendrier, hors sujet ici
    expect(named.map((x) => x.doctorId)).toEqual(['Zoe', 'Alice', 'Bob'])
    expect(named[0].score).toBeGreaterThan(named[1].score)
  })
})

describe('isMonthComplete', () => {
  const full = () => datesOfMonth(2027, 2).flatMap((d) => POSTS.map((p) => asg(d, p, 'A')))
  it('vrai quand tout est pourvu', () => {
    expect(isMonthComplete(full(), 2027, 2)).toBe(true)
  })
  it('faux si une case manque ou est vide', () => {
    const a = full()
    expect(isMonthComplete(a.slice(1), 2027, 2)).toBe(false)
    expect(isMonthComplete([{ ...a[0], doctorId: null }, ...a.slice(1)], 2027, 2)).toBe(false)
  })
})

describe('excessCells', () => {
  // Janvier 2027 : A tient tous les shifts de week-end, plus lundi 4 et mardi 5 en J1 ; B et C se partagent le reste.
  const january = datesOfMonth(2027, 1)
  const month: Assignment[] = january.flatMap((d) =>
    POSTS.map((p, i) => {
      const special = (d === '2027-01-04' || d === '2027-01-05') && p === 'J1'
      const holder = isWeekendPost(d, p) || special ? 'A' : i % 2 === 0 ? 'B' : 'C'
      return asg(d, p, holder)
    }),
  )
  const doctors = ['A', 'B', 'C'].map((id) => doc(id))
  const { targets, rows } = doctorBalances({ assignments: month, doctors, settings: S, year: 2027, month: 1 })
  const cells = (indicator: Parameters<typeof excessCells>[0]['indicator'], balances = rows, assignments = month) =>
    excessCells({ assignments, balances, targets: targets!, settings: S, year: 2027, month: 1, indicator })
  const lv = (id: string, k: 'pctWeekend' | 'pctNight' | 'penibilite') => rowOf({ targets, rows }, id).indicators[k].level
  const holderOf = (key: string) => month.find((a) => `${a.date}|${a.post}` === key)!.doctorId

  it('week-ends, trop : les shifts de week-end du médecin en excès, avec son niveau positif', () => {
    const got = cells('pctWeekend')
    expect(lv('A', 'pctWeekend')).toBeGreaterThan(0)
    for (const a of month.filter((x) => x.doctorId === 'A' && isWeekendPost(x.date, x.post))) {
      expect(got.get(`${a.date}|${a.post}`)).toBe(lv('A', 'pctWeekend'))
    }
    expect(got.has('2027-01-04|J1')).toBe(false) // shift de semaine d'un médecin en trop : non concerné
  })

  it('week-ends, pas assez : les shifts de semaine des médecins à qui il en manque, niveau négatif', () => {
    const got = cells('pctWeekend')
    expect(lv('B', 'pctWeekend')).toBeLessThan(0)
    const weekdayOfB = month.filter((x) => x.doctorId === 'B' && !isWeekendPost(x.date, x.post))
    expect(weekdayOfB.length).toBeGreaterThan(0)
    for (const a of weekdayOfB) expect(got.get(`${a.date}|${a.post}`)).toBe(lv('B', 'pctWeekend'))
    // aucune case de week-end n'est colorée en négatif
    for (const [key, level] of got) {
      const [date, post] = key.split('|')
      if (level < 0) expect(isWeekendPost(date, post as PostCode)).toBe(false)
      else expect(holderOf(key)).toBe('A')
    }
  })

  it('nuits : le médecin en trop colore ses nuits, ceux à qui il en manque leurs shifts de jour', () => {
    const nightMonth = january.flatMap((d) =>
      POSTS.map((p) => asg(d, p, p.startsWith('N') ? 'C' : p === 'J1' ? 'A' : 'B')),
    )
    const b = doctorBalances({ assignments: nightMonth, doctors, settings: S, year: 2027, month: 1 })
    const levelC = rowOf(b, 'C').indicators.pctNight.level
    expect(levelC).toBeGreaterThan(0)
    expect(rowOf(b, 'A').indicators.pctNight.level).toBeLessThan(0)
    const got = cells('pctNight', b.rows, nightMonth)
    for (const a of nightMonth) {
      const level = got.get(`${a.date}|${a.post}`)
      if (a.doctorId === 'C') expect(level).toBe(levelC)
      else expect(level).toBe(rowOf(b, a.doctorId!).indicators.pctNight.level)
      expect(Math.sign(level ?? 0)).toBe(a.doctorId === 'C' ? 1 : -1)
    }
  })

  it('seuils exacts en heures : 13 h → 1, 36 h → 2, 60 h → 3, et −13 h → −1', () => {
    const base = rowOf({ targets, rows }, 'A')
    const withHourGap = (hourGap: number) => [{
      ...base,
      indicators: { ...base.indicators, pctWeekend: { ...base.indicators.pctWeekend, hourGap, level: weekendExcessLevel(hourGap) } },
    }]
    const levels = (g: number) => new Set(cells('pctWeekend', withHourGap(g)).values())
    expect(levels(12).size).toBe(0)
    expect([...levels(13)]).toEqual([1])
    expect([...levels(36)]).toEqual([2])
    expect([...levels(60)]).toEqual([3])
    expect([...levels(-13)]).toEqual([-1])
    expect([...levels(-60)]).toEqual([-3])
  })

  it('pénibilité : trop = coefficient au-dessus de la cible (samedi), pas assez = coefficient ≤ cible (mardi)', () => {
    const got = cells('penibilite')
    expect(lv('A', 'penibilite')).toBeGreaterThan(0)
    expect(got.has('2027-01-05|J1')).toBe(false) // mardi de A : léger, A est en trop
    expect(got.get('2027-01-09|J1')).toBe(lv('A', 'penibilite'))
    expect(lv('B', 'penibilite')).toBeLessThan(0)
    const tuesdayOfB = month.find((a) => a.date === '2027-01-05' && a.doctorId === 'B')!
    expect(got.get(`${tuesdayOfB.date}|${tuesdayOfB.post}`)).toBe(lv('B', 'penibilite'))
  })

  it('ignore les cases vides et les médecins occasionnels', () => {
    const withEmpty = month.map((a) => (a.date === '2027-01-09' && a.post === 'J3' ? { ...a, doctorId: null } : a))
    expect(cells('pctWeekend', rows, withEmpty).has('2027-01-09|J3')).toBe(false)
    const occ = [...doctors, doc('O', { isOccasional: true })]
    const withOcc = month.map((a) => (a.date === '2027-01-09' && a.post === 'J3' ? { ...a, doctorId: 'O' } : a))
    const b = doctorBalances({ assignments: withOcc, doctors: occ, settings: S, year: 2027, month: 1 })
    expect(b.rows.some((r) => r.doctorId === 'O')).toBe(false)
    const got = excessCells({
      assignments: withOcc, balances: b.rows, targets: b.targets!, settings: S, year: 2027, month: 1, indicator: 'pctNight',
    })
    expect(got.has('2027-01-09|J3')).toBe(false)
  })
})

describe('écart en shifts et pénibilité en mots', () => {
  const jan = (days: number[], post: PostCode, id: string) =>
    days.map((d) => asg(`2027-01-${String(d).padStart(2, '0')}`, post, id))
  const run = (assignments: Assignment[], ids: string[]) =>
    doctorBalances({ assignments: withRest(assignments, 1), doctors: [...ids.map((i) => doc(i)), R], settings: S, year: 2027, month: 1 })

  it('shiftGap nuits : +2 pour 6 nuits sur 10 shifts (cible ≈ 42 %)', () => {
    const a = [...jan([4, 5, 6, 7, 8, 11], 'N1', 'A'), ...jan([12, 13, 14, 15], 'J1', 'A')]
    expect(rowOf(run(a, ['A']), 'A').indicators.pctNight.shiftGap).toBe(2)
  })

  it('shiftGap nuits : −4 pour 4 nuits sur 19 shifts', () => {
    const a = [...jan([4, 5, 6, 7], 'N1', 'A'), ...jan([11, 12, 13, 14, 15, 18, 19, 20, 21, 22, 25, 26, 27, 28, 29], 'J1', 'A')]
    expect(rowOf(run(a, ['A']), 'A').indicators.pctNight.shiftGap).toBe(-4)
  })

  it('shiftGap : null pour la pénibilité et pour un médecin sans shift', () => {
    const r = run(jan([4], 'J1', 'A'), ['A', 'B'])
    expect(rowOf(r, 'A').indicators.penibilite.shiftGap).toBeNull()
    expect(rowOf(r, 'B').indicators.pctNight.shiftGap).toBeNull()
    expect(rowOf(r, 'B').indicators.pctWeekend.hourGap).toBeNull()
    expect(rowOf(r, 'B').weekend).toBeNull()
  })

  it('penibiliteWord', () => {
    const ib = (gap: number | null) => ({
      before: null, after: null, target: null, gap, shiftGap: null, hourGap: null, status: 'unknown' as const, level: 0 as const,
    })
    expect(penibiliteWord(ib(0.03), T)).toBe('ok')
    expect(penibiliteWord(ib(0.06), T)).toBe('aLittleTooHeavy')
    expect(penibiliteWord(ib(0.12), T)).toBe('muchTooHeavy')
    expect(penibiliteWord(ib(-0.07), T)).toBe('tooLight')
    expect(penibiliteWord(ib(-0.03), T)).toBe('ok')
    expect(penibiliteWord(ib(null), T)).toBe('unknown')
  })
})

describe('cibles = pool des médecins comptés', () => {
  // Janvier 2027, tous en J1 (même durée) : l'occasionnel O tient tous les week-ends ; A et B les jours de semaine.
  const jan = datesOfMonth(2027, 1)
  const weekend = jan.filter((d) => isWeekendPost(d, 'J1'))
  const weekdays = jan.filter((d) => !isWeekendPost(d, 'J1'))
  const a = [
    ...forDates(weekend, ['J1'], 'O'),
    ...forDates(weekdays.slice(0, 8), ['J1'], 'A'),
    ...forDates(weekdays.slice(8, 16), ['J1'], 'B'),
    ...forDates(weekend.slice(0, 2), ['J1'], 'A'),
  ].filter((x, i, all) => all.findIndex((y) => y.date === x.date && y.post === x.post) === i)
  // A prend 2 week-ends de O.
  const assignments = a.map((x) => (x.doctorId === 'O' && weekend.slice(0, 2).includes(x.date) ? { ...x, doctorId: 'A' } : x))
  const doctors = [doc('A'), doc('B'), doc('O', { isOccasional: true }), doc('X', { isExternal: true })]
  const r = doctorBalances({ assignments, doctors, settings: S, year: 2027, month: 1 })

  it('la cible week-end est la part réelle des médecins comptés, pas celle du calendrier', () => {
    expect(r.targets!.pctWeekend).toBeCloseTo((2 / 18) * 100, 9)
    expect(r.targets!.pctWeekend).toBeLessThan(15) // le calendrier complet donne ~35 %
    expect(r.rows.map((x) => x.doctorId).sort()).toEqual(['A', 'B'])
  })

  it('les écarts des médecins comptés s’annulent', () => {
    const t = r.targets!.pctWeekend / 100
    const net = r.rows.reduce((sum, row) => {
      const w = row.indicators.pctWeekend
      const posts = row.doctorId === 'A' ? 10 : 8
      const wk = row.doctorId === 'A' ? 2 : 0
      expect(w.after).toBeCloseTo((wk / posts) * 100, 9)
      return sum + (wk - t * posts)
    }, 0)
    expect(net).toBeCloseTo(0, 9)
  })

  it('pénibilité : moyenne pondérée par les heures des médecins comptés = 1', () => {
    const [pa, pb] = [rowOf(r, 'A').indicators.penibilite.after!, rowOf(r, 'B').indicators.penibilite.after!]
    expect((pa * 10 + pb * 8) / 18).toBeCloseTo(1, 9)
    expect(rowOf(r, 'A').indicators.penibilite.target).toBe(1)
  })

  it('sans heure comptée : pas de cible (aucun médecin compté n’a de shift)', () => {
    const only = forDates(weekend, ['J1'], 'O')
    const b = doctorBalances({ assignments: only, doctors, settings: S, year: 2027, month: 1 })
    expect(b.targets).toBeNull()
    expect(rowOf(b, 'A').indicators.pctWeekend.target).toBeNull()
  })
})

describe('ligne Fériés (points)', () => {
  const docs = [doc('A'), doc('B'), doc('C')]
  it('points, part (moyenne du staff), écart et mot, sur la fenêtre de 12 mois', () => {
    const a = [
      ...forDates(['2027-03-29'], ['J1', 'N1'], 'A'), // lundi de Pâques : 2 × 2 = 4
      ...forDates(['2027-12-25'], ['J1'], 'A'), // hors fenêtre de mars 2027
      ...forDates(['2026-12-25'], ['J1', 'N1', 'J3'], 'B'), // Noël dans la fenêtre : 9
    ]
    const r = doctorBalances({ assignments: a, doctors: docs, settings: S, year: 2027, month: 3 })
    // Pâques (lundi, Argent) : jour 12 h = 1, nuit 11 h = 11/12 ; Noël 2026 (Or) : 1,5 + 1,5 + X 9 h = 1,125.
    const pa = 1 + 11 / 12
    const share = (pa + 4.125) / 3
    const ha = rowOf(r, 'A').holidays!
    expect(ha.points).toBeCloseTo(pa)
    expect(ha.share).toBeCloseTo(share)
    expect(ha.gap).toBeCloseTo(pa - share)
    expect(ha.word).toBe('fair')
    expect(rowOf(r, 'B').holidays!.points).toBeCloseTo(4.125)
    expect(rowOf(r, 'B').holidays!.word).toBe('over')
    expect(rowOf(r, 'C').holidays).toMatchObject({ points: 0, word: 'under' })
  })
  it('un médecin hors statistiques n’entre pas dans la part', () => {
    const a = [...forDates(['2027-03-29'], ['J1', 'N1'], 'A'), ...forDates(['2027-03-29'], ['J2'], 'Ext')]
    const r = doctorBalances({
      assignments: a, doctors: [doc('A'), doc('Ext', { isExternal: true })], settings: S, year: 2027, month: 3,
    })
    expect(r.rows.map((x) => x.doctorId)).toEqual(['A'])
    expect(rowOf(r, 'A').holidays!.share).toBeCloseTo(1 + 11 / 12)
  })
  it('pas de fenêtre (avant statsStart) : pas de ligne', () => {
    const r = doctorBalances({ assignments: [], doctors: [doc('A')], settings: S, year: 2026, month: 11 })
    expect(r.rows[0].holidays).toBeNull()
  })
})

describe('ligne Longs week-ends (libres)', () => {
  const docs = [doc('A'), doc('B'), doc('C')]
  const block = (friday: string, days: number, id: string, except: Record<string, string> = {}): Assignment[] => {
    const out: Assignment[] = []
    for (let i = 0; i < days; i++) {
      const d = new Date(Date.UTC(+friday.slice(0, 4), +friday.slice(5, 7) - 1, +friday.slice(8) + i)).toISOString().slice(0, 10)
      for (const p of POSTS) out.push(asg(d, p, except[`${d}|${p}`] ?? id))
    }
    return out
  }
  it('libres, moyenne, écart et mot ; seuls les blocs entièrement planifiés comptent', () => {
    const a = [
      ...block('2026-12-25', 3, 'R', { '2026-12-26|N1': 'A' }), // Noël (vendredi) : A y travaille
      ...block('2027-01-01', 3, 'R', { '2027-01-02|J1': 'A', '2027-01-03|J2': 'B' }), // Nouvel An : A et B
      ...block('2027-03-26', 1, 'R').slice(0, 3), // bloc de Pâques à moitié rempli : ignoré
    ]
    const r = doctorBalances({ assignments: a, doctors: docs, settings: S, year: 2027, month: 3 })
    expect(rowOf(r, 'A').longWeekends).toMatchObject({ free: 0, word: 'under' })
    expect(rowOf(r, 'B').longWeekends).toMatchObject({ free: 1, word: 'fair' })
    expect(rowOf(r, 'C').longWeekends).toMatchObject({ free: 2, word: 'over' })
    expect(rowOf(r, 'A').longWeekends!.mean).toBeCloseTo(1)
    expect(rowOf(r, 'C').longWeekends!.gap).toBeCloseTo(1)
  })
  it('aucun bloc planifié : pas de ligne', () => {
    const r = doctorBalances({ assignments: [], doctors: docs, settings: S, year: 2027, month: 3 })
    expect(rowOf(r, 'A').longWeekends).toBeNull()
  })
})

describe('penibiliteCardWord', () => {
  it('dans la moyenne, un peu / plus lourd, un peu / plus léger', async () => {
    const { penibiliteCardWord } = await import('./balance')
    expect(penibiliteCardWord(null, T)).toBeNull()
    expect(penibiliteCardWord(1.02, T)).toBe('ok')
    expect(penibiliteCardWord(0.97, T)).toBe('ok')
    expect(penibiliteCardWord(1.05, T)).toBe('heavy1')
    expect(penibiliteCardWord(1.12, T)).toBe('heavy2')
    expect(penibiliteCardWord(0.94, T)).toBe('light1')
    expect(penibiliteCardWord(0.85, T)).toBe('light2')
  })
})

describe('week-ends en heures réelles, plafonnées au temps plein', () => {
  const FULL = 168
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)
  const dec = (days: number[]) => days.map((d) => `2026-12-${String(d).padStart(2, '0')}`)
  const febD = (days: number[]) => days.map((d) => `2027-02-${String(d).padStart(2, '0')}`)
  const hoursOf = (a: Assignment[], id: string, weekendOnly = false) =>
    a.filter((x) => x.doctorId === id && (!weekendOnly || isWeekendPost(x.date, x.post)))
      .reduce((sum, x) => sum + shiftHours(x.date, x.post, S), 0)
  const balances = (a: Assignment[], doctors: Doctor[], year: number, month: number) =>
    doctorBalances({ assignments: a, doctors, settings: S, year, month })

  // Décembre 2026 (fenêtre d'un seul mois : statsStart = 1er décembre) : plafond = 168 h.
  const F = [...forDates(dec(range(1, 14)), ['J1'], 'F')] // 168 h
  const O = [...forDates(dec(range(1, 16)), ['J2'], 'O'), ...forDates(dec([1, 2]), ['J3'], 'O')] // 210 h

  it('plein temps et sur-plein-temps (210 h) ont la même cible ; la somme des cibles vaut W', () => {
    expect(hoursOf(F, 'F')).toBe(168)
    expect(hoursOf(O, 'O')).toBe(210)
    const a = [...F, ...O]
    const r = balances(a, [doc('F'), doc('O')], 2026, 12)
    const wF = rowOf(r, 'F').weekend!
    const wO = rowOf(r, 'O').weekend!
    expect(wO.target).toBeCloseTo(wF.target, 9)
    const W = hoursOf(a, 'F', true) + hoursOf(a, 'O', true)
    expect(wF.target + wO.target).toBeCloseTo(W, 9)
    expect(wF.target).toBeCloseTo(W / 2, 9)
    expect(wO.done).toBe(hoursOf(a, 'O', true))
    expect(wO.gap).toBeCloseTo(wO.done - W / 2, 9)
  })

  it('mi-temps (84 h) : moitié de la cible du plein temps', () => {
    const half = forDates(dec(range(1, 7)), ['J1'], 'M') // 84 h
    const a = [...F, ...half]
    const r = balances(a, [doc('F'), doc('M')], 2026, 12)
    const W = hoursOf(a, 'F', true) + hoursOf(a, 'M', true)
    expect(rowOf(r, 'M').weekend!.target).toBeCloseTo(rowOf(r, 'F').weekend!.target / 2, 9)
    expect(rowOf(r, 'F').weekend!.target + rowOf(r, 'M').weekend!.target).toBeCloseTo(W, 9)
    expect(rowOf(r, 'F').weekend!.target).toBeCloseTo((W * 168) / 252, 9)
  })

  it('un médecin qui ne fait que des X (J3) le week-end : 9 h par shift ; vendredi et dimanche nuit en durée réelle', () => {
    const x = forDates(['2026-12-05', '2026-12-06'], ['J3'], 'X') // samedi + dimanche
    const other = forDates(['2026-12-01', '2026-12-02'], ['J1'], 'Y') // 24 h de semaine
    const r = balances([...x, ...other], [doc('X'), doc('Y')], 2026, 12)
    const w = rowOf(r, 'X').weekend!
    expect(w.done).toBe(18)
    expect(w.target).toBeCloseTo((18 * 18) / (18 + 24), 9) // plafonnés à leurs heures réelles
    expect(rowOf(r, 'Y').weekend!.done).toBe(0)
    const nights = [asg('2026-12-04', 'N1', 'X'), asg('2026-12-06', 'N1', 'X')] // vendredi nuit, dimanche nuit
    const rn = balances(nights, [doc('X')], 2026, 12)
    expect(rowOf(rn, 'X').weekend!.done).toBe(shiftHours('2026-12-04', 'N1', S) + shiftHours('2026-12-06', 'N1', S))
    expect(rowOf(rn, 'X').weekend!.done).toBeGreaterThan(22)
  })

  it('les externes et occasionnels n’entrent ni dans W ni dans les plafonds', () => {
    const occ = forDates(dec([5, 6]), ['J1', 'J2'], 'O1')
    const a = [...F, ...occ]
    const r = balances(a, [doc('F'), doc('O1', { isOccasional: true })], 2026, 12)
    expect(rowOf(r, 'F').weekend!.target).toBeCloseTo(hoursOf(F, 'F', true), 9)
    expect(rowOf(r, 'F').weekend!.gap).toBeCloseTo(0, 9)
  })

  it('mois de présence : un arrivant en février est plafonné à 168 h, pas à 3 × 168 h', () => {
    // Fenêtre déc. 2026 – fév. 2027 : l'ancien V (3 mois, 540 h → plafond 504 h) et la nouvelle N (1 mois, 399 h → 168 h)
    const V = forDates([...dec(range(1, 31)), ...range(1, 14).map((d) => `2027-01-${String(d).padStart(2, '0')}`)], ['J1'], 'V')
    const N = forDates(febD(range(10, 28)), ['J2', 'J3'], 'N')
    expect(hoursOf(V, 'V')).toBe(540)
    expect(hoursOf(N, 'N')).toBe(19 * 21)
    const r = balances([...V, ...N], [doc('V'), doc('N', { startDate: '2027-02-10' })], 2027, 2)
    const ratio = rowOf(r, 'V').weekend!.target / rowOf(r, 'N').weekend!.target
    expect(ratio).toBeCloseTo(504 / 168, 9)
    expect(FULL * 3).toBe(504)
  })

  it('un départ en cours de fenêtre compte au moins un mois de présence (fin le 5 décembre : 1 mois)', () => {
    const L = forDates(dec(range(1, 5)), ['J1', 'J2', 'J3'], 'L') // 165 h
    const G = forDates(dec(range(1, 31)), ['J1'], 'G') // 372 h, plafonné à 168 h
    const a = [...L, ...G]
    const r = balances(a, [doc('L', { endDate: '2026-12-05' }), doc('G')], 2026, 12)
    const W = hoursOf(a, 'L', true) + hoursOf(a, 'G', true)
    // L n'est plus actif ce mois-ci mais il fait partie du pool (même règle que les cibles de pourcentage)
    expect(rowOf(r, 'G').weekend!.target).toBeCloseTo((W * 168) / (165 + 168), 9)
  })

  it('personne sans shift : pas de données ; aucune heure : pas de cible', () => {
    const r = balances(F, [doc('F'), doc('Z')], 2026, 12)
    expect(rowOf(r, 'Z').weekend).toBeNull()
    expect(rowOf(r, 'Z').indicators.pctWeekend.level).toBe(0)
    const none = balances([], [doc('F')], 2026, 12)
    expect(rowOf(none, 'F').weekend).toBeNull()
  })

  it('seuils d’excès en heures : ≤ 12 h juste, > 12 h : 1, ≥ 36 h : 2, ≥ 60 h : 3, symétrique', () => {
    const lv = weekendExcessLevel
    expect([0, 11.9, 12, -12].map(lv)).toEqual([0, 0, 0, 0])
    expect([12.1, 20, 35.9].map(lv)).toEqual([1, 1, 1])
    expect([36, 48, 59.9].map(lv)).toEqual([2, 2, 2])
    expect([60, 100].map(lv)).toEqual([3, 3])
    expect([-12.1, -35.9].map(lv)).toEqual([-1, -1])
    expect([-36, -59.9].map(lv)).toEqual([-2, -2])
    expect([-60, -300].map(lv)).toEqual([-3, -3])
    expect(lv(null)).toBe(0)
  })

  it('équivalent en shifts : arrondi(|écart| ÷ 12)', () => {
    expect([13, 17.9, 18, 30, -30, -42].map(weekendGapShifts)).toEqual([1, 1, 2, 3, 3, 4])
  })

  it('weekendBalances : null sans heure', () => {
    expect(weekendBalances([])).toBeNull()
  })

  it('doctorBalances : level et niveau vont avec l’écart en heures', () => {
    const wk = forDates(dec([5, 6, 12, 13]), ['J1', 'J2'], 'A') // 96 h de week-end sur 96 h
    const rest = forDates(dec(range(14, 27)).filter((d) => !['2026-12-19', '2026-12-20', '2026-12-26', '2026-12-27'].includes(d)), ['J1'], 'B')
    const r = balances([...wk, ...rest], [doc('A'), doc('B')], 2026, 12)
    const A = rowOf(r, 'A')
    expect(A.indicators.pctWeekend.hourGap).toBeCloseTo(A.weekend!.gap, 9)
    expect(A.indicators.pctWeekend.level).toBe(weekendExcessLevel(A.weekend!.gap))
    expect(A.indicators.pctWeekend.level).toBeGreaterThan(0)
    expect(rowOf(r, 'B').indicators.pctWeekend.level).toBeLessThan(0)
    expect(r.rows[0].doctorId).toBeDefined()
  })

  describe('statut « Ce mois-ci » avec la même méthode sur la fenêtre précédente', () => {
    // Février 2027 : B tient le week-end (48 h) et 96 h de semaine ; A 96 h de semaine. Fenêtre déc.–fév.
    const febBase = [
      ...forDates(febD([2, 3, 4, 9]), ['J1', 'J2'], 'A'),
      ...forDates(febD([10, 11, 16, 17]), ['J1', 'J2'], 'B'),
      ...forDates(febD([6, 7]), ['J1', 'J2'], 'B'),
    ]
    const wk = (a: Assignment[], id: string, m: number) =>
      rowOf(balances(a, [doc('A'), doc('B')], 2027, m), id)
    it('février : A a 19,2 h de moins que sa cible, B 19,2 h de trop', () => {
      expect(wk(febBase, 'A', 2).weekend!.gap).toBeCloseTo(-19.2, 9)
      expect(wk(febBase, 'B', 2).weekend!.gap).toBeCloseTo(19.2, 9)
    })
    it('closer : A prend un shift de week-end en mars', () => {
      const a = [...febBase, asg('2027-03-06', 'J1', 'A')]
      const A = wk(a, 'A', 3)
      expect(Math.abs(A.weekend!.gap)).toBeGreaterThan(12)
      expect(Math.abs(A.weekend!.gap)).toBeLessThan(19.2)
      expect(A.indicators.pctWeekend.status).toBe('closer')
    })
    it('further : A ne prend que des jours de semaine en mars (sa cible monte)', () => {
      const a = [...febBase, ...forDates(['2027-03-02'], ['J1', 'J2'], 'A')]
      const A = wk(a, 'A', 3)
      expect(A.weekend!.gap).toBeLessThan(-19.2)
      expect(A.indicators.pctWeekend.status).toBe('further')
    })
    it('same : rien en mars, écart inchangé', () => {
      expect(wk(febBase, 'A', 3).indicators.pctWeekend.status).toBe('same')
    })
    it('ok : écart dans les 12 h', () => {
      const a = [...febBase, ...forDates(['2027-03-06'], ['J1', 'J2'], 'A')]
      const A = wk(a, 'A', 3)
      expect(Math.abs(A.weekend!.gap)).toBeLessThanOrEqual(12)
      expect(A.indicators.pctWeekend.status).toBe('ok')
    })
    it('unknown : pas de « avant » (premier mois)', () => {
      const a = forDates(dec([5]), ['J1'], 'A')
      expect(rowOf(balances(a, [doc('A')], 2026, 12), 'A').indicators.pctWeekend.status).toBe('unknown')
    })
  })
})
