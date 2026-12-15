import { addDays, belgianHolidays, isHolidayPost, isWeekendPost, partOf } from './calendar'
import { countsInStats } from './doctors'
import { compareRotation, holidayPointsByDoctor, holidaysOfPeriod, isOrDate, medalOf, orLastYearsOnDay, type Medal } from './medals'
import { computeEquity, type DoctorMetrics, type Period } from './stats'
import type {
  Assignment, Desideratum, Doctor, IsoDate, LeaveRequest, PostCode, Settings,
} from './types'

export type Indicator = 'pctWeekend' | 'pctHoliday' | 'pctNight' | 'penibilite'

export interface Candidate {
  doctorId: string
  indicator: Indicator
  before: number | null
  after: number | null
  /** Cible de l'indicateur : moyenne réelle des médecins comptés sur la période cumulée ; `null` sans période ni heures. */
  target: number | null
  /** Moyenne des fériés tenus par les médecins internes ayant des heures ; `null` si aucun. */
  holidayAverage: number | null
  onLeave: boolean
  /** Desiderata de campagne sur cette date et cette partie : repousse le médecin. */
  hasDesiderata: boolean
  /** Desiderata de dernière minute : un signal pour l'admin, jamais une priorité. */
  lastMinuteDesiderata: boolean
  alreadyThatDay: boolean
  lastYearSameHoliday: boolean
  holidaysThisYear: number
  /** Férié Or seulement : année du dernier shift tenu ce jour-mois (`null` : jamais) ; `undefined` : pas de rotation. */
  orLastYear?: number | null
  /** Points de fériés sur la période comptée (médailles). */
  holidayPoints?: number
}

/** Indicateur d'équité le plus pertinent pour ce poste : férié > week-end > nuit > pénibilité. */
export function indicatorFor(date: IsoDate, post: PostCode, holidays: Map<IsoDate, string>): Indicator {
  if (isHolidayPost(date, post, holidays)) return 'pctHoliday'
  if (isWeekendPost(date, post)) return 'pctWeekend'
  if (partOf(post) === 'nuit') return 'pctNight'
  return 'penibilite'
}

const isActiveOn = (d: Doctor, date: IsoDate): boolean =>
  countsInStats(d) && d.startDate <= date && (d.endDate === null || d.endDate >= date)

const byName = (a: Doctor, b: Doctor): number => a.displayName.localeCompare(b.displayName, 'fr')

function holidaysOfYear(year: number, settings: Settings): Map<IsoDate, string> {
  return belgianHolidays(year, settings.holidayOverrides)
}

/** Médecins ayant tenu un poste, l'an dernier, le férié de même libellé que `label`. */
function lastYearHolders(label: string, year: number, lastYearAssignments: Assignment[], settings: Settings): Set<string> {
  const dates = new Set<IsoDate>()
  // Un shift antérieur à stats_start ne compte dans aucune suggestion.
  for (const [d, l] of holidaysOfYear(year - 1, settings)) if (l === label && d >= settings.statsStart) dates.add(d)
  const ids = new Set<string>()
  for (const a of lastYearAssignments) {
    if (a.doctorId !== null && dates.has(a.date)) ids.add(a.doctorId)
  }
  return ids
}

function metricFor(m: DoctorMetrics | undefined, ind: Indicator): number | null {
  return m ? m[ind] : null
}

/** Écart (en points de pourcentage, ou en score pour la pénibilité) entre le médecin et la cible ; négatif = sous la cible. */
export function candidateGap(c: Candidate): number | null {
  return c.before === null || c.target === null ? null : c.before - c.target
}

export function rankCandidates(input: {
  date: IsoDate
  post: PostCode
  assignments: Assignment[]
  lastYearAssignments: Assignment[]
  doctors: Doctor[]
  validatedLeaves: LeaveRequest[]
  desiderata: Desideratum[]
  settings: Settings
  /** Période comptée : fenêtre glissante de 12 mois (`balancePeriod`) au remplissage, année civile aux statistiques ; `null` : avant `stats_start`. */
  yearPeriod: Period | null
  /** Shifts des dates Or de toutes les années disponibles : active la rotation de Noël / Nouvel An. */
  orHistory?: Assignment[]
}): Candidate[] {
  const { date, post, assignments, doctors, settings } = input
  // Date à remplir avant stats_start : ni écart ni projection (comme sans période).
  const yearPeriod = date < settings.statsStart ? null : input.yearPeriod
  const year = Number(date.slice(0, 4))
  const holidays = holidaysOfYear(year, settings)
  const indicator = indicatorFor(date, post, holidays)
  const holidayLabel = holidays.get(date)
  const lastYear = holidayLabel === undefined
    ? new Set<string>()
    : lastYearHolders(holidayLabel, year, input.lastYearAssignments, settings)

  const rotation = input.orHistory !== undefined && medalOf(date, holidays) === 'or'
    ? orLastYearsOnDay(input.orHistory, date)
    : null
  const points = holidayPointsByDoctor({
    assignments, holidays: holidaysOfPeriod(yearPeriod ?? { from: date, to: date }, settings.holidayOverrides), period: yearPeriod, settings,
  })

  const current = computeEquity({ assignments, doctors, settings, period: yearPeriod })
  const target = current.pool ? current.pool[indicator] : null
  const withHours = current.rows.filter((r) => r.totalHours > 0)
  const holidayAverage = withHours.length === 0
    ? null
    : withHours.reduce((sum, r) => sum + r.holidayCount, 0) / withHours.length
  const rows = new Map(current.rows.map((r) => [r.doctorId, r]))
  const others = assignments.filter((a) => !(a.date === date && a.post === post))
  const part = partOf(post)

  const candidates = doctors.filter((d) => isActiveOn(d, date)).sort(byName).map((d) => {
    const hypothetical = [...others, { id: 'hypothetical', date, post, doctorId: d.id }]
    const after = computeEquity({ assignments: hypothetical, doctors, settings, period: yearPeriod })
      .rows.find((r) => r.doctorId === d.id)
    const before = metricFor(rows.get(d.id), indicator)
    const candidate: Candidate = {
      doctorId: d.id,
      indicator,
      before,
      after: metricFor(after, indicator),
      target,
      holidayAverage,
      onLeave: input.validatedLeaves.some(
        (l) => l.doctorId === d.id && l.status === 'valide' && l.startDate <= date && l.endDate >= date,
      ),
      hasDesiderata: input.desiderata.some(
        (x) => x.doctorId === d.id && x.date === date && x.part === part && !x.lastMinute,
      ),
      lastMinuteDesiderata: input.desiderata.some(
        (x) => x.doctorId === d.id && x.date === date && x.part === part && x.lastMinute,
      ),
      alreadyThatDay: assignments.some((a) => a.doctorId === d.id && a.date === date && a.post !== post),
      lastYearSameHoliday: lastYear.has(d.id),
      holidaysThisYear: rows.get(d.id)?.holidayCount ?? 0,
      holidayPoints: points.get(d.id) ?? 0,
      ...(rotation ? { orLastYear: rotation.get(d.id) ?? null } : {}),
    }
    return candidate
  })

  const gap = candidateGap
  // Du moins gênant au plus gênant : libre < desiderata < déjà un autre shift ce jour < congé.
  const blocked = (c: Candidate): number => (c.onLeave ? 3 : c.alreadyThatDay ? 2 : c.hasDesiderata ? 1 : 0)
  // Tri stable : l'ordre alphabétique de départ départage les égalités.
  return candidates.sort((a, b) => {
    if (blocked(a) !== blocked(b)) return blocked(a) - blocked(b)
    if (rotation) {
      // Férié Or : jamais fait, puis le plus ancien, puis le moins de points sur 12 mois.
      const r = compareRotation(a.orLastYear ?? undefined, b.orLastYear ?? undefined)
      return r !== 0 ? r : (a.holidayPoints ?? 0) - (b.holidayPoints ?? 0)
    }
    const ga = gap(a)
    const gb = gap(b)
    if (ga === null && gb === null) return 0
    if (ga === null) return -1
    if (gb === null) return 1
    return ga - gb
  })
}

function addMonthsFirst(date: IsoDate, months: number): IsoDate {
  const [y, m, d] = date.split('-').map(Number)
  const idx = y * 12 + (m - 1) + months
  const ny = Math.floor(idx / 12)
  const nm = (idx % 12) + 1
  return `${ny}-${String(nm).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export function upcomingHolidays(input: {
  from: IsoDate
  months: number
  assignments: Assignment[]
  lastYearAssignments: Assignment[]
  doctors: Doctor[]
  settings: Settings
  yearPeriod: Period | null
  /** Shifts des dates Or de toutes les années disponibles : active la rotation de Noël / Nouvel An. */
  orHistory?: Assignment[]
}): Array<{
  date: IsoDate
  label: string
  /** Meilleure médaille de la journée (Or aux réveillons). */
  medal: Medal | null
  /** Médailles du shift de jour et de nuit (différentes aux réveillons du 24 et du 31 décembre). */
  dayMedal: Medal | null
  nightMedal: Medal | null
  /** 24/12, 25/12, 31/12, 01/01 : un seul médecin suggéré pour le jour et la nuit, idéalement en 24 h. */
  ideal24h: boolean
  /** Férié Or avec rotation : année du dernier shift du médecin suggéré (`null` : jamais) ; sinon `undefined`. */
  suggestedLastYear?: number | null
  lastYearDoctorIds: string[]
  holidaysThisYear: Record<string, number>
  suggestedDoctorId: string | null
}> {
  const { from, months, doctors, settings, yearPeriod } = input
  const end = addMonthsFirst(from, months) // exclusive

  const list: Array<[IsoDate, string]> = []
  const medals = new Map<IsoDate, Medal | null>()
  const parts = new Map<IsoDate, [Medal | null, Medal | null]>()
  for (let y = Number(from.slice(0, 4)); y <= Number(addDays(end, -1).slice(0, 4)); y++) {
    const yearHolidays = holidaysOfYear(y, settings)
    for (const [d, label] of yearHolidays) {
      if (d >= from && d < end) {
        list.push([d, label])
        medals.set(d, medalOf(d, yearHolidays))
        parts.set(d, [medalOf(d, yearHolidays, 'jour'), medalOf(d, yearHolidays, 'nuit')])
      }
    }
  }
  list.sort((a, b) => a[0].localeCompare(b[0]))

  const { rows } = computeEquity({ assignments: input.assignments, doctors, settings, period: yearPeriod })
  const metrics = new Map(rows.map((r) => [r.doctorId, r]))
  const counts: Record<string, number> = {}
  for (const r of rows) counts[r.doctorId] = r.holidayCount
  const points = holidayPointsByDoctor({
    assignments: input.assignments,
    holidays: holidaysOfPeriod(yearPeriod ?? { from, to: from }, settings.holidayOverrides),
    period: yearPeriod,
    settings,
  })

  return list.map(([date, label]) => {
    const holders = lastYearHolders(label, Number(date.slice(0, 4)), input.lastYearAssignments, settings)
    const pool = doctors.filter((d) => isActiveOn(d, date)).sort(byName)
    const medal = medals.get(date) ?? null
    const rotation = input.orHistory !== undefined && medal === 'or' ? orLastYearsOnDay(input.orHistory, date) : null
    const key = (d: Doctor) => ({
      last: holders.has(d.id) ? 1 : 0,
      count: counts[d.id] ?? 0,
      pct: metrics.get(d.id)?.pctHoliday ?? null,
    })
    const best = [...pool].sort((a, b) => {
      if (rotation) {
        // Férié Or : jamais fait, puis le plus ancien, puis le moins de points sur 12 mois.
        const r = compareRotation(rotation.get(a.id), rotation.get(b.id))
        return r !== 0 ? r : (points.get(a.id) ?? 0) - (points.get(b.id) ?? 0)
      }
      const ka = key(a)
      const kb = key(b)
      if (ka.last !== kb.last) return ka.last - kb.last
      if (ka.count !== kb.count) return ka.count - kb.count
      if (ka.pct !== kb.pct) {
        if (ka.pct === null) return -1
        if (kb.pct === null) return 1
        return ka.pct - kb.pct
      }
      return 0
    })[0]
    return {
      date,
      label,
      medal,
      dayMedal: parts.get(date)?.[0] ?? null,
      nightMedal: parts.get(date)?.[1] ?? null,
      ideal24h: isOrDate(date),
      ...(rotation ? { suggestedLastYear: best ? (rotation.get(best.id) ?? null) : null } : {}),
      lastYearDoctorIds: [...holders].sort(),
      holidaysThisYear: counts,
      suggestedDoctorId: best?.id ?? null,
    }
  })
}
