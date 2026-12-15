import { belgianHolidays, datesOfMonth, isHolidayPost, isWeekendPost, partOf, postHours } from './calendar'
import { countsInStats } from './doctors'
import { coefficientFor } from './penibilite'
import { clipToStatsStart, computeEquity, type DoctorMetrics, type Period } from './stats'
import type { Assignment, Doctor, IsoDate, PostCode, Settings, Thresholds } from './types'

export type BalanceIndicator = 'pctNight' | 'pctWeekend' | 'penibilite'
export const BALANCE_INDICATORS: BalanceIndicator[] = ['pctWeekend', 'pctNight', 'penibilite']

/** Excès signé : 1 à 3 = trop (de peu à beaucoup), −1 à −3 = pas assez, 0 = juste. */
export type ExcessLevel = -3 | -2 | -1 | 0 | 1 | 2 | 3

export interface Targets { pctNight: number; pctWeekend: number; pctHoliday: number; penibilite: number }

/**
 * ok : dans la cible ; same : écart inchangé (ex. aucun shift ce mois-ci) ; closer / further : se rapproche /
 * s'éloigne ; unknown : « avant », « après » ou la cible manque (pas d'heures, premier mois, mois avant statsStart).
 */
export type BalanceStatus = 'ok' | 'same' | 'closer' | 'further' | 'unknown'
export interface IndicatorBalance {
  before: number | null
  after: number | null
  target: number | null
  gap: number | null
  /** Écart en shifts (nuits / week-ends) : faits − arrondi(cible × shifts faits). `null` : pénibilité ou pas de données. */
  shiftGap: number | null
  status: BalanceStatus
  /** Niveau d'excès signé : positif = trop, négatif = pas assez, 0 = juste (ou pas de données). */
  level: ExcessLevel
}
export interface DoctorBalance {
  doctorId: string
  indicators: Record<BalanceIndicator, IndicatorBalance>
  score: number
}

// Pas de liste de shifts partagée dans le domaine (PRINT_POSTS vit dans la couche présentation).
const POSTS: PostCode[] = ['J1', 'J2', 'J3', 'N1', 'N2']
const pad = (n: number): string => String(n).padStart(2, '0')
const monthEnd = (year: number, month: number): IsoDate => datesOfMonth(year, month).at(-1)!

/**
 * De max(1er janvier, statsStart) à la fin du mois rempli.
 * `null` = période vide : la fin du mois précède statsStart, donc rien n'est compté.
 */
export function cumulativePeriod(year: number, month: number, statsStart: IsoDate): Period | null {
  return clipToStatsStart({ from: `${year}-01-01`, to: monthEnd(year, month) }, statsStart)
}

/** Idem, jusqu'à la fin du mois précédent (même année) ; `null` si vide. */
export function previousCumulativePeriod(year: number, month: number, statsStart: IsoDate): Period | null {
  if (month <= 1) return null
  return cumulativePeriod(year, month - 1, statsStart)
}

/** Part de l'indicateur dans toutes les heures théoriques de la période (5 shifts × chaque jour). */
export function structuralTargets(period: Period, settings: Settings): Targets {
  const holidays = new Map<IsoDate, string>()
  const y1 = Number(period.from.slice(0, 4))
  const y2 = Number(period.to.slice(0, 4))
  for (let y = y1; y <= y2; y++) {
    for (const [d, label] of belgianHolidays(y, settings.holidayOverrides)) holidays.set(d, label)
  }
  let total = 0, night = 0, weekend = 0, holiday = 0, weighted = 0
  for (let y = y1; y <= y2; y++) {
    for (let m = 1; m <= 12; m++) {
      for (const date of datesOfMonth(y, m)) {
        if (date < period.from || date > period.to) continue
        for (const post of POSTS) {
          const h = postHours(post, settings)
          total += h
          if (partOf(post) === 'nuit') night += h
          if (isWeekendPost(date, post)) weekend += h
          if (isHolidayPost(date, post, holidays)) holiday += h
          weighted += h * coefficientFor(date, post, holidays, settings.coefficients)
        }
      }
    }
  }
  return {
    pctNight: (night / total) * 100,
    pctWeekend: (weekend / total) * 100,
    pctHoliday: (holiday / total) * 100,
    penibilite: weighted / total,
  }
}

function signed(level: 0 | 1 | 2 | 3, negative: boolean): ExcessLevel {
  return (negative && level !== 0 ? -level : level) as ExcessLevel
}

/** Nuits / week-ends : d'après l'écart en shifts ; |écart| ≤ 1 : juste, 2 : 1, 3–4 : 2, ≥ 5 : 3. */
export function shiftExcessLevel(shiftGap: number | null): ExcessLevel {
  if (shiftGap === null) return 0
  const a = Math.abs(shiftGap)
  return signed(a >= 5 ? 3 : a >= 3 ? 2 : a >= 2 ? 1 : 0, shiftGap < 0)
}

/** Pénibilité : d'après l'écart « avec ce mois » − cible ; pen_orange : 1, pen_rouge : 2, 2 × pen_rouge : 3. */
export function penibiliteExcessLevel(gap: number | null, t: Thresholds): ExcessLevel {
  if (gap === null) return 0
  const a = Math.abs(gap)
  const { pen_orange: orange, pen_rouge: rouge } = t
  return signed(a >= 2 * rouge ? 3 : a >= rouge ? 2 : a >= orange ? 1 : 0, gap < 0)
}

function indicatorBalance(
  indicator: BalanceIndicator,
  before: number | null,
  after: number | null,
  target: number | null,
  t: Thresholds,
  shiftGap: number | null = null,
): IndicatorBalance {
  const gap = after !== null && target !== null ? after - target : null
  let status: BalanceStatus = 'unknown'
  if (before !== null && after !== null && target !== null) {
    const orange = indicator === 'penibilite' ? t.pen_orange : t.pct_orange
    const distAfter = Math.abs(after - target)
    const distBefore = Math.abs(before - target)
    if (distAfter < orange) status = 'ok'
    else if (Math.abs(distAfter - distBefore) < 1e-9) status = 'same'
    else status = distAfter < distBefore ? 'closer' : 'further'
  }
  return { before, after, target, gap, shiftGap, status, level: indicator === 'penibilite' ? penibiliteExcessLevel(gap, t) : shiftExcessLevel(shiftGap) }
}

export type PenibiliteWord = 'ok' | 'aLittleTooHeavy' | 'muchTooHeavy' | 'tooLight' | 'unknown'

/** La pénibilité en mots, d'après l'écart « avec ce mois » − cible et les seuils pen_orange / pen_rouge. */
export function penibiliteWord(ib: IndicatorBalance, thresholds: Thresholds): PenibiliteWord {
  if (ib.gap === null) return 'unknown'
  const { pen_orange: orange, pen_rouge: rouge } = thresholds
  if (ib.gap >= rouge) return 'muchTooHeavy'
  if (ib.gap >= orange) return 'aLittleTooHeavy'
  if (ib.gap <= -orange) return 'tooLight'
  return 'ok'
}

/** Écart en shifts, ou `null` s'il n'y a ni cible ni shift. */
function gapInShifts(done: number | undefined, posts: number | undefined, targetPct: number | undefined): number | null {
  if (done === undefined || !posts || targetPct === undefined) return null
  return done - Math.round((targetPct / 100) * posts)
}

function activeInMonth(d: Doctor, year: number, month: number): boolean {
  return d.startDate <= monthEnd(year, month) && (d.endDate === null || d.endDate >= `${year}-${pad(month)}-01`)
}

export function doctorBalances(input: {
  assignments: Assignment[]
  doctors: Doctor[]
  settings: Settings
  year: number
  month: number
}): { targets: Targets | null; rows: DoctorBalance[] } {
  const { assignments, doctors, settings, year, month } = input
  const afterPeriod = cumulativePeriod(year, month, settings.statsStart)
  const beforePeriod = previousCumulativePeriod(year, month, settings.statsStart)
  const targets = afterPeriod ? structuralTargets(afterPeriod, settings) : null
  const eligible = doctors.filter((d) => countsInStats(d) && activeInMonth(d, year, month))

  const metricsOf = (period: Period | null): Map<string, DoctorMetrics> =>
    new Map(
      computeEquity({ assignments, doctors: eligible, settings, period }).rows.map((r) => [r.doctorId, r]),
    )
  const before = metricsOf(beforePeriod)
  const after = metricsOf(afterPeriod)

  const rows = eligible.map((d): DoctorBalance => {
    const indicators = {} as Record<BalanceIndicator, IndicatorBalance>
    let score = 0
    for (const k of BALANCE_INDICATORS) {
      const orange = k === 'penibilite' ? settings.thresholds.pen_orange : settings.thresholds.pct_orange
      const m = after.get(d.id)
      const shiftGap =
        k === 'pctNight' ? gapInShifts(m?.nightPosts, m?.posts, targets?.pctNight)
        : k === 'pctWeekend' ? gapInShifts(m?.weekendPosts, m?.posts, targets?.pctWeekend)
        : null
      const ib = indicatorBalance(
        k, before.get(d.id)?.[k] ?? null, after.get(d.id)?.[k] ?? null, targets?.[k] ?? null, settings.thresholds,
        shiftGap,
      )
      indicators[k] = ib
      if (ib.gap !== null && Math.abs(ib.gap) >= orange) score += Math.abs(ib.gap) / orange
    }
    return { doctorId: d.id, indicators, score }
  })
  const name = new Map(eligible.map((d) => [d.id, d.displayName]))
  rows.sort((a, b) => b.score - a.score || name.get(a.doctorId)!.localeCompare(name.get(b.doctorId)!, 'fr'))
  return { targets, rows }
}

/** Les 5 shifts de chaque jour du mois ont un médecin (interne ou externe). */
export function isMonthComplete(assignments: Assignment[], year: number, month: number): boolean {
  const filled = new Set(assignments.filter((a) => a.doctorId !== null).map((a) => `${a.date}|${a.post}`))
  return datesOfMonth(year, month).every((d) => POSTS.every((p) => filled.has(`${d}|${p}`)))
}

/**
 * Cases du mois à colorer pour un indicateur, au niveau signé du titulaire (jamais 0) :
 * - médecin en trop : ses cases concernées par l'indicateur (week-end, nuit, coefficient > cible), niveau positif ;
 * - médecin à qui il en manque : ses cases non concernées (semaine, jour, coefficient ≤ cible), niveau négatif.
 * Ce sont les cases qu'on pourrait échanger. Les médecins hors statistiques (occasionnels, externes) n'ont pas de niveau.
 */
export function excessCells(input: {
  assignments: Assignment[]
  balances: DoctorBalance[]
  targets: Targets
  settings: Settings
  year: number
  month: number
  indicator: BalanceIndicator
}): Map<string, Exclude<ExcessLevel, 0>> {
  const { assignments, balances, targets, settings, year, month, indicator } = input
  const levels = new Map<string, Exclude<ExcessLevel, 0>>()
  for (const b of balances) {
    const level = b.indicators[indicator].level
    if (level !== 0) levels.set(b.doctorId, level)
  }
  const first = `${year}-${pad(month)}-01`
  const last = monthEnd(year, month)
  const holidays = belgianHolidays(year, settings.holidayOverrides)
  const out = new Map<string, Exclude<ExcessLevel, 0>>()
  for (const a of assignments) {
    if (a.doctorId === null || a.date < first || a.date > last) continue
    const level = levels.get(a.doctorId)
    if (!level) continue
    const concerned =
      indicator === 'pctWeekend'
        ? isWeekendPost(a.date, a.post)
        : indicator === 'pctNight'
          ? partOf(a.post) === 'nuit'
          : coefficientFor(a.date, a.post, holidays, settings.coefficients) > targets.penibilite
    if (concerned === level > 0) out.set(`${a.date}|${a.post}`, level)
  }
  return out
}
