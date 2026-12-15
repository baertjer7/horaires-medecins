import type { IsoDate, Part, PostCode, Settings } from './types'

const pad = (n: number): string => String(n).padStart(2, '0')

function toUtc(date: IsoDate): Date {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

function fromUtc(dt: Date): IsoDate {
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`
}

/** `AAAA-MM-JJ` qui existe au calendrier (aller-retour par les composantes UTC). */
export function isCalendarDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const [y, m, d] = s.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

export function addDays(date: IsoDate, n: number): IsoDate {
  const dt = toUtc(date)
  dt.setUTCDate(dt.getUTCDate() + n)
  return fromUtc(dt)
}

/** Dimanche de Pâques (algorithme grégorien anonyme / Meeus). */
export function easterSunday(year: number): IsoDate {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return `${year}-${pad(month)}-${pad(day)}`
}

export function belgianHolidays(
  year: number,
  overrides: Settings['holidayOverrides'],
): Map<IsoDate, string> {
  const easter = easterSunday(year)
  const fixed = (md: string): IsoDate => `${year}-${md}`
  const entries: [IsoDate, string][] = [
    [fixed('01-01'), "Jour de l'An"],
    [addDays(easter, 1), 'Lundi de Pâques'],
    [fixed('05-01'), 'Fête du Travail'],
    [addDays(easter, 39), 'Ascension'],
    [addDays(easter, 50), 'Lundi de Pentecôte'],
    [fixed('07-21'), 'Fête nationale'],
    [fixed('08-15'), 'Assomption'],
    [fixed('11-01'), 'Toussaint'],
    [fixed('11-11'), 'Armistice'],
    [fixed('12-25'), 'Noël'],
    [fixed('12-24'), 'Réveillon de Noël'],
    [fixed('12-31'), 'Réveillon du Nouvel An'],
  ]
  const map = new Map<IsoDate, string>(entries)
  const prefix = `${year}-`
  for (const d of overrides.removed) if (d.startsWith(prefix)) map.delete(d)
  for (const d of overrides.added) if (d.startsWith(prefix) && !map.has(d)) map.set(d, 'Jour férié')
  return map
}

/** Fériés des années `from`…`to` plus les deux années voisines (un long week-end peut chevaucher le 1er janvier). */
export function holidaysAround(
  from: number,
  to: number,
  overrides: Settings['holidayOverrides'],
): Map<IsoDate, string> {
  const map = new Map<IsoDate, string>()
  for (let y = from - 1; y <= to + 1; y++) {
    for (const [d, label] of belgianHolidays(y, overrides)) map.set(d, label)
  }
  return map
}

export function partOf(post: PostCode): Part {
  return post.startsWith('N') ? 'nuit' : 'jour'
}

/** 1 = lundi … 7 = dimanche, calculé en UTC. */
export function weekday(date: IsoDate): 1 | 2 | 3 | 4 | 5 | 6 | 7 {
  const d = toUtc(date).getUTCDay()
  return (d === 0 ? 7 : d) as 1 | 2 | 3 | 4 | 5 | 6 | 7
}

/** Week-end = N du vendredi, J et N du samedi, J et N du dimanche. */
export function isWeekendPost(date: IsoDate, post: PostCode): boolean {
  const wd = weekday(date)
  return wd >= 6 || (wd === 5 && partOf(post) === 'nuit')
}

/**
 * Long week-end : week-end adjacent à un férié tombant un vendredi (→ samedi et dimanche suivants)
 * ou un lundi (→ vendredi nuit, samedi et dimanche précédents). `holidays` doit couvrir l'année voisine.
 */
export function isLongWeekendPost(date: IsoDate, post: PostCode, holidays: Map<IsoDate, string>): boolean {
  if (!isWeekendPost(date, post)) return false
  const wd = weekday(date)
  // Le vendredi (nuit) est déjà férié lui-même ; seul un lundi férié le concerne.
  if (wd === 5) return holidays.has(addDays(date, 3))
  if (wd === 6) return holidays.has(addDays(date, -1)) || holidays.has(addDays(date, 2))
  return holidays.has(addDays(date, -2)) || holidays.has(addDays(date, 1))
}

/** Férié : jour et nuit de la date (la nuit d'une date D commence le soir de D). */
export function isHolidayPost(date: IsoDate, _post: PostCode, holidays: Map<IsoDate, string>): boolean {
  return holidays.has(date)
}

/** Réveillons : fériés pour la pénibilité et les médailles, mais sans effet sur les horaires. */
const UNOFFICIAL_LABELS = new Set(['Réveillon de Noël', 'Réveillon du Nouvel An'])

const officialCache = new Map<string, Set<IsoDate>>()

/** Fériés officiels (hors réveillons) d'une année ; les fériés ajoutés à la main comptent comme officiels. */
function officialHolidaysOf(year: number, overrides: Settings['holidayOverrides']): Set<IsoDate> {
  const key = `${year}|${overrides.added.join(',')}|${overrides.removed.join(',')}`
  let set = officialCache.get(key)
  if (!set) {
    set = new Set<IsoDate>()
    for (const [d, label] of belgianHolidays(year, overrides)) if (!UNOFFICIAL_LABELS.has(label)) set.add(d)
    if (officialCache.size > 200) officialCache.clear()
    officialCache.set(key, set)
  }
  return set
}

/** Un jour commence à 9 h le samedi, le dimanche et un férié officiel ; sinon à 8 h. */
function dayStartHour(date: IsoDate, overrides: Settings['holidayOverrides']): 8 | 9 {
  if (weekday(date) >= 6) return 9
  return officialHolidaysOf(Number(date.slice(0, 4)), overrides).has(date) ? 9 : 8
}

/**
 * Durée réelle d'un shift commençant à la date `date`.
 * J1/J2 : 12 h ; J3 : `settings.postHours.J3` ; N1/N2 : de la fin du jour (20 h ou 21 h) au début du lendemain (8 h ou 9 h).
 */
export function shiftHours(date: IsoDate, post: PostCode, settings: Settings): number {
  if (post === 'J1' || post === 'J2') return 12
  if (post === 'J3') return settings.postHours.J3
  const o = settings.holidayOverrides
  const end = dayStartHour(date, o) === 9 ? 21 : 20
  return 24 - end + dayStartHour(addDays(date, 1), o)
}

export function datesOfMonth(year: number, month: number): IsoDate[] {
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return Array.from({ length: days }, (_, i) => `${year}-${pad(month)}-${pad(i + 1)}`)
}
