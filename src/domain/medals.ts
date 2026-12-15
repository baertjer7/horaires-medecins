import { addDays, easterSunday, holidaysAround, partOf } from './calendar'
import { countsInStats, isActiveInMonth } from './doctors'
import type { Period } from './stats'
import type { Assignment, Doctor, IsoDate, Part, PostCode, Settings } from './types'

/**
 * Médaille d'un férié : Or (3 points), Argent (2), Bronze (1). La valeur correspond à 24 h de présence : un shift
 * rapporte la moitié de la valeur (jour ou nuit de 12 h), le X sa part de 24 h (voir `shiftPoints`). La médaille dépend de la date et de la partie
 * (jour / nuit) : aux réveillons, le jour est Argent et la nuit Or.
 */
export type Medal = 'or' | 'argent' | 'bronze'

export const MEDAL_POINTS: Record<Medal, number> = { or: 3, argent: 2, bronze: 1 }
export const MEDAL_EMOJI: Record<Medal, string> = { or: '🥇', argent: '🥈', bronze: '🥉' }

/** Jours-mois des dates Or : réveillons du 24 et du 31 décembre, Noël, Nouvel An (rotation, « dernier Noël »…). */
const OR_DAYS = ['12-24', '12-25', '12-31', '01-01']
/** Noël et Nouvel An : Or de jour comme de nuit. */
const OR_ALL_DAY = ['12-25', '01-01']
/** Réveillons : Argent de jour, Or de nuit. */
const EVE_DAYS = ['12-24', '12-31']
const ARGENT_FIXED = ['05-01', '07-21', '08-15']

/** Un « Noël » comprend le réveillon, un « Nouvel An » aussi (affichage « dernier … travaillé »). */
export type OrKey = 'noel' | 'nouvel-an'
export const OR_KEYS: Record<OrKey, string[]> = { noel: ['12-24', '12-25'], 'nouvel-an': ['12-31', '01-01'] }

/** Écart (en points) en deçà duquel on est « juste » : moins d'un Or. */
export const FAIR_POINTS_GAP = 2

/**
 * Médaille d'une date et d'une partie (par jour-mois ; lundis de Pâques, Ascension, Pentecôte via le dimanche de Pâques) ;
 * `null` si pas férié. Sans `part` : la meilleure médaille de la journée (Or aux réveillons).
 * 25/12 et 01/01 : Or jour et nuit ; 24/12 et 31/12 : Argent le jour, Or la nuit ; le X (J3) est un shift de jour.
 */
export function medalOf(date: IsoDate, holidays: Map<IsoDate, string>, part?: Part): Medal | null {
  if (!holidays.has(date)) return null
  const md = date.slice(5)
  if (OR_ALL_DAY.includes(md)) return 'or'
  if (EVE_DAYS.includes(md)) return part === 'jour' ? 'argent' : 'or'
  if (ARGENT_FIXED.includes(md)) return 'argent'
  const easter = easterSunday(Number(date.slice(0, 4)))
  if ([1, 39, 50].some((n) => addDays(easter, n) === date)) return 'argent'
  return 'bronze'
}

/**
 * Points d'un shift tenu un férié, en chiffres ronds : un jour ou une nuit (shift de 12 h, même si la nuit réelle
 * fait 11 ou 13 h) = la moitié de la médaille ; le X = médaille × `postHours.J3` / 24 ; 0 hors férié.
 */
export function shiftPoints(date: IsoDate, post: PostCode, holidays: Map<IsoDate, string>, settings: Settings): number {
  const medal = medalOf(date, holidays, partOf(post))
  if (!medal) return 0
  const hours = post === 'J3' ? settings.postHours.J3 : 12
  return (MEDAL_POINTS[medal] * hours) / 24
}

export interface YearHoliday {
  date: IsoDate
  label: string
  /** La meilleure médaille de la journée. */
  medal: Medal
  dayMedal: Medal
  nightMedal: Medal
}

/** Fériés d'une année civile, dans l'ordre, chacun avec sa médaille. */
export function yearHolidays(year: number, overrides: Settings['holidayOverrides']): YearHoliday[] {
  const map = holidaysAround(year, year, overrides)
  return [...map]
    .filter(([d]) => d.startsWith(`${year}-`))
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, label]) => ({
      date, label, medal: medalOf(date, map)!, dayMedal: medalOf(date, map, 'jour')!, nightMedal: medalOf(date, map, 'nuit')!,
    }))
}

/** Fériés couvrant une période (et l'année voisine). */
export function holidaysOfPeriod(period: Period, overrides: Settings['holidayOverrides']): Map<IsoDate, string> {
  return holidaysAround(Number(period.from.slice(0, 4)), Number(period.to.slice(0, 4)), overrides)
}

/**
 * Points par médecin : chaque shift tenu un férié (tous les postes, nuit et X compris) vaut les points de sa médaille
 * au prorata de sa durée réelle (24 h = points entiers, 12 h = la moitié).
 */
export function holidayPointsByDoctor(input: {
  assignments: Assignment[]
  holidays: Map<IsoDate, string>
  period: Period | null
  settings: Settings
}): Map<string, number> {
  const { assignments, holidays, period, settings } = input
  const points = new Map<string, number>()
  if (!period) return points
  for (const a of assignments) {
    if (a.doctorId === null || a.date < period.from || a.date > period.to) continue
    const p = shiftPoints(a.date, a.post, holidays, settings)
    if (p > 0) points.set(a.doctorId, (points.get(a.doctorId) ?? 0) + p)
  }
  return points
}

export type HolidayWord = 'fair' | 'over' | 'under'

/** |écart| ≤ 2 points : juste ; au-delà : de trop (positif) ou il en manque (négatif). */
export function holidayGapWord(gap: number): HolidayWord {
  if (Math.abs(gap) <= FAIR_POINTS_GAP) return 'fair'
  return gap > 0 ? 'over' : 'under'
}

export interface HolidayShare {
  /** Points de chaque médecin sur la période (tous les médecins qui ont des fériés). */
  points: Map<string, number>
  /** Médecins du staff actifs dans le mois de référence : ceux qui forment la part. */
  staffIds: string[]
  /** Moyenne de leurs points ; `null` sans période ou sans staff. Pas de prorata de la présence. */
  share: number | null
}

/** Part de fériés : moyenne des points des médecins du staff (comptés, actifs dans le mois) sur la période. */
export function holidayShare(input: {
  assignments: Assignment[]
  doctors: Doctor[]
  settings: Settings
  period: Period | null
  /** Mois de référence : le mois affiché (admin) ou le mois courant (médecin). */
  month: { year: number; month: number }
}): HolidayShare {
  const { assignments, doctors, settings, period, month } = input
  const points = period
    ? holidayPointsByDoctor({ assignments, holidays: holidaysOfPeriod(period, settings.holidayOverrides), period, settings })
    : new Map<string, number>()
  const staff = doctors.filter((d) => countsInStats(d) && isActiveInMonth(d, month.year, month.month))
  const staffIds = staff.map((d) => d.id)
  const share =
    !period || staff.length === 0 ? null : staff.reduce((sum, d) => sum + (points.get(d.id) ?? 0), 0) / staff.length
  return { points, staffIds, share }
}

// ─────────────────────────────────────────────────────────────── Rotation des fériés Or

/** Années d'historique chargées pour la rotation : on ne remonte pas avant. */
export const OR_HISTORY_FROM_YEAR = 2020

/** Les dates Or (24/12, 25/12, 31/12, 01/01) des années `fromYear`…`toYear`, dans l'ordre : de quoi charger l'historique sans tout lire. */
export function orHistoryDates(fromYear: number, toYear: number): IsoDate[] {
  const out: IsoDate[] = []
  for (let y = fromYear; y <= toYear; y++) for (const md of ['01-01', '12-24', '12-25', '12-31']) out.push(`${y}-${md}`)
  return out
}

/** Le 24/12, 25/12, 31/12 ou 01/01 de n'importe quelle année. */
export const isOrDate = (date: IsoDate): boolean => OR_DAYS.includes(date.slice(5))

/** Historique Or sans doublon (une ligne par date et poste) : les shifts Or déjà chargés par ailleurs complètent l'historique. */
export function mergeOrHistory(...lists: Assignment[][]): Assignment[] {
  const seen = new Map<string, Assignment>()
  for (const list of lists) for (const a of list) if (isOrDate(a.date)) seen.set(`${a.date}|${a.post}`, a)
  return [...seen.values()]
}

/** Dernière année où chaque médecin a tenu un shift ce jour-mois (24/12, par exemple), strictement avant l'année de `date`. */
export function orLastYearsOnDay(history: Assignment[], date: IsoDate): Map<string, number> {
  const md = date.slice(5)
  const before = Number(date.slice(0, 4))
  const out = new Map<string, number>()
  for (const a of history) {
    if (a.doctorId === null || a.date.slice(5) !== md) continue
    const y = Number(a.date.slice(0, 4))
    if (y < before && y > (out.get(a.doctorId) ?? -Infinity)) out.set(a.doctorId, y)
  }
  return out
}

/** Ordre de rotation : jamais fait (`undefined`) d'abord, puis le plus ancien. */
export function compareRotation(a: number | undefined, b: number | undefined): number {
  return (a ?? -Infinity) === (b ?? -Infinity) ? 0 : (a ?? -Infinity) < (b ?? -Infinity) ? -1 : 1
}

/** Année du dernier Noël / Nouvel An travaillé (réveillons compris, jusqu'à `today`) ; `null` : jamais. */
export function lastWorkedYear(history: Assignment[], doctorId: string, key: OrKey, today: IsoDate): number | null {
  let best: number | null = null
  for (const a of history) {
    if (a.doctorId !== doctorId || a.date > today || !OR_KEYS[key].includes(a.date.slice(5))) continue
    const y = Number(a.date.slice(0, 4))
    if (best === null || y > best) best = y
  }
  return best
}

// ─────────────────────────────────────────────────────────────── Affichage

export type ShiftLetter = 'J' | 'N' | 'X'

/** Jour (J1, J2), nuit (N1, N2) ou X (J3) : lettres sans doublon, dans l'ordre J, N, X. */
export function shiftLetters(posts: PostCode[]): ShiftLetter[] {
  const has = (f: (p: PostCode) => boolean) => posts.some(f)
  const out: ShiftLetter[] = []
  if (has((p) => p === 'J1' || p === 'J2')) out.push('J')
  if (has((p) => p.startsWith('N'))) out.push('N')
  if (has((p) => p === 'J3')) out.push('X')
  return out
}

// ─────────────────────────────────────────────────────────────── Carte « Mes fériés »

export type HolidayStatus = 'fait' | 'prevu' | 'none'
export interface MyHolidayRow extends YearHoliday { status: HolidayStatus; letters: ShiftLetter[] }

export interface MyHolidaysYear {
  rows: MyHolidayRow[]
  /** Nombre de shifts de férié tenus (faits ou prévus), par médaille du shift : un 24/12 de jour est Argent, sa nuit Or. */
  counts: Record<Medal, number>
  /** Points de l'année civile (au prorata des heures), shifts prévus compris. */
  yearPoints: number
}

/**
 * Fériés d'une année civile d'un médecin : « fait » (date passée), « prévu » (aujourd'hui ou plus tard) ou rien,
 * avec jour / nuit / X. `assignments` ne contient que ce que le médecin a le droit de voir (mois publiés).
 */
export function myHolidaysYear(input: {
  assignments: Assignment[]
  doctorId: string
  year: number
  today: IsoDate
  settings: Settings
}): MyHolidaysYear {
  const { assignments, doctorId, year, today, settings } = input
  const overrides = settings.holidayOverrides
  const map = holidaysAround(year, year, overrides)
  const mine = assignments.filter((a) => a.doctorId === doctorId)
  const counts: Record<Medal, number> = { or: 0, argent: 0, bronze: 0 }
  let yearPoints = 0
  const rows = yearHolidays(year, overrides).map((h): MyHolidayRow => {
    const posts = mine.filter((a) => a.date === h.date).map((a) => a.post)
    if (posts.length === 0) return { ...h, status: 'none', letters: [] }
    for (const post of posts) {
      counts[medalOf(h.date, map, partOf(post))!] += 1
      yearPoints += shiftPoints(h.date, post, map, settings)
    }
    return { ...h, status: h.date < today ? 'fait' : 'prevu', letters: shiftLetters(posts) }
  })
  return { rows, counts, yearPoints }
}

/** Prochain férié (aujourd'hui compris) où le médecin a un shift, dans l'année en cours ou la suivante ; `null` si aucun. */
export function nextPlannedHoliday(input: {
  assignments: Assignment[]
  doctorId: string
  today: IsoDate
  overrides: Settings['holidayOverrides']
}): YearHoliday | null {
  const { assignments, doctorId, today, overrides } = input
  const mine = new Set(assignments.filter((a) => a.doctorId === doctorId).map((a) => a.date))
  const year = Number(today.slice(0, 4))
  for (const y of [year, year + 1]) {
    const next = yearHolidays(y, overrides).find((h) => h.date >= today && mine.has(h.date))
    if (next) return next
  }
  return null
}
