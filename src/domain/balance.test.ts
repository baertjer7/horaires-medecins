import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, type Assignment, type Doctor, type PostCode } from './types'
import { datesOfMonth, isWeekendPost, shiftHours } from './calendar'
import {
  BALANCE_INDICATORS, balancePeriod, doctorBalances, excessCells, isMonthComplete, penibiliteExcessLevel, shiftExcessLevel,
  penibiliteWord, previousBalancePeriod,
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
    const ib = (after: number) => ({ before: 1, after, target: 1, gap: after - 1, shiftGap: null, status: 'same' as const, level: 0 as const })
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
  it('nuits / week-ends : sur l’écart en shifts, symétrique', () => {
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
  const febWeekend = ['2027-02-06'] // samedi
  const febWeek = ['2027-02-02'] // mardi
  const base = [...forDates(febWeekend, ['J1', 'J2'], 'A'), ...forDates(febWeek, ['J1', 'J2'], 'A')] // 50 % week-end

  it('closer : moins de week-ends en mars', () => {
    const a = withRest([...base, ...forDates(['2027-03-02', '2027-03-09'], ['J1', 'J2'], 'A')], 3)
    const r = doctorBalances({ assignments: a, doctors: [doc('A'), R], settings: S, year: 2027, month: 3 })
    const w = rowOf(r, 'A').indicators.pctWeekend
    expect(w.before).toBe(50)
    expect(w.after).toBe(25)
    expect(w.status).toBe('closer')
  })

  it('further : plus de week-ends en mars', () => {
    const a = withRest([...base, ...forDates(['2027-03-06', '2027-03-13'], ['J1', 'J2'], 'A')], 3)
    const r = doctorBalances({ assignments: a, doctors: [doc('A'), R], settings: S, year: 2027, month: 3 })
    const w = rowOf(r, 'A').indicators.pctWeekend
    expect(w.after).toBe(75)
    expect(w.status).toBe('further')
    expect(w.level).toBe(shiftExcessLevel(w.shiftGap)) // écart en shifts, plus en points
    expect(w.level).toBeGreaterThan(0)
  })

  // janvier à mars 2027 : heures théoriques = somme des durées réelles (nuits de 11 à 13 h)
  const fullQuarter = (skipWeekendJ1: number): Assignment[] => {
    const dates = [1, 2, 3].flatMap((m) => datesOfMonth(2027, m))
    const skipped = dates.filter((d) => isWeekendPost(d, 'J1')).slice(0, skipWeekendJ1)
    return dates.flatMap((d) => POSTS
      .filter((p) => !(p === 'J1' && skipped.includes(d)))
      .map((p) => asg(d, p, 'A')))
  }
  const quarterGap = (settings = S) => {
    const r = doctorBalances({ assignments: withRest(fullQuarter(8), 3), doctors: [doc('A'), R], settings, year: 2027, month: 3 })
    return rowOf(r, 'A').indicators.pctWeekend
  }

  it('ok : écart de moins de 3 points', () => {
    const w = quarterGap()
    const total = [1, 2, 3].flatMap((m) => datesOfMonth(2027, m))
      .reduce((sum, d) => sum + POSTS.reduce((x, p) => x + shiftHours(d, p, S), 0), 0)
    const W = (w.target! / 100) * total // le pool couvre tout le calendrier : cible = part des heures de week-end
    const expected = ((W - 96) / (total - 96) - W / total) * 100
    expect(w.gap).toBeCloseTo(expected, 9)
    expect(Math.abs(expected)).toBeLessThan(3)
    expect(w.status).toBe('ok')
  })

  it('un écart exactement égal au seuil orange n\'est pas « ok »', () => {
    const gap = Math.abs(quarterGap().gap!)
    const w = quarterGap({ ...S, thresholds: { ...S.thresholds, pct_orange: gap } })
    expect(w.status).not.toBe('ok')
  })

  it('same : médecin sans shift ce mois-ci, écart inchangé', () => {
    const a = [...base, ...forDates(['2027-03-02'], ['J1'], 'B')]
    const r = doctorBalances({ assignments: a, doctors: [doc('A'), doc('B')], settings: S, year: 2027, month: 3 })
    const w = rowOf(r, 'A').indicators.pctWeekend
    expect(w.before).toBe(50)
    expect(w.after).toBe(50)
    expect(w.status).toBe('same')
  })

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
      ...forDates(['2027-03-06', '2027-03-07'], ['J1', 'J2'], 'Zoe'), // beaucoup de week-end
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

  it('seuils exacts en shifts : 2 → 1, 3 → 2, 5 → 3, et −2 → −1', () => {
    const base = rowOf({ targets, rows }, 'A')
    const withShiftGap = (shiftGap: number) => [{
      ...base,
      indicators: { ...base.indicators, pctWeekend: { ...base.indicators.pctWeekend, shiftGap, level: shiftExcessLevel(shiftGap) } },
    }]
    const levels = (g: number) => new Set(cells('pctWeekend', withShiftGap(g)).values())
    expect(levels(1).size).toBe(0)
    expect([...levels(2)]).toEqual([1])
    expect([...levels(4)]).toEqual([2])
    expect([...levels(5)]).toEqual([3])
    expect([...levels(-2)]).toEqual([-1])
    expect([...levels(-5)]).toEqual([-3])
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

  it('shiftGap week-ends : compte les shifts de week-end', () => {
    const a = [...jan([2, 3, 9, 10], 'J1', 'A'), ...jan([4, 5], 'J1', 'A')] // 4 week-ends sur 6
    const w = rowOf(run(a, ['A']), 'A').indicators.pctWeekend
    expect(w.shiftGap).toBe(4 - Math.round((w.target! / 100) * 6))
  })

  it('shiftGap : null pour la pénibilité et pour un médecin sans shift', () => {
    const r = run(jan([4], 'J1', 'A'), ['A', 'B'])
    expect(rowOf(r, 'A').indicators.penibilite.shiftGap).toBeNull()
    expect(rowOf(r, 'B').indicators.pctNight.shiftGap).toBeNull()
    expect(rowOf(r, 'B').indicators.pctWeekend.shiftGap).toBeNull()
  })

  it('penibiliteWord', () => {
    const ib = (gap: number | null) => ({
      before: null, after: null, target: null, gap, shiftGap: null, status: 'unknown' as const, level: 0 as const,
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
    expect(rowOf(r, 'A').holidays).toEqual({ points: 4, share: 13 / 3, gap: 4 - 13 / 3, word: 'fair' })
    expect(rowOf(r, 'B').holidays).toMatchObject({ points: 9, word: 'over' })
    expect(rowOf(r, 'C').holidays).toMatchObject({ points: 0, word: 'under' })
  })
  it('un médecin hors statistiques n’entre pas dans la part', () => {
    const a = [...forDates(['2027-03-29'], ['J1', 'N1'], 'A'), ...forDates(['2027-03-29'], ['J2'], 'Ext')]
    const r = doctorBalances({
      assignments: a, doctors: [doc('A'), doc('Ext', { isExternal: true })], settings: S, year: 2027, month: 3,
    })
    expect(r.rows.map((x) => x.doctorId)).toEqual(['A'])
    expect(rowOf(r, 'A').holidays!.share).toBe(4)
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
