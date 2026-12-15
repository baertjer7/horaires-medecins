
import { datesOfMonth, holidaysAround, isWeekendPost, partOf } from './calendar'
import { countsInStats, isActiveInMonth } from './doctors'
import { longWeekendGapWord, longWeekendShare, type LongWeekendWord } from './longWeekends'
import { holidayGapWord, holidayShare, type HolidayWord } from './medals'
import { coefficientFor } from './penibilite'
import { clipToStatsStart, computeEquity, type DoctorMetrics, type Period, type Targets } from './stats'
import type { Assignment, Doctor, IsoDate, PostCode, Settings, Thresholds } from './types'

export type { Targets }

export type BalanceIndicator = 'pctNight' | 'pctWeekend' | 'penibilite'
export const BALANCE_INDICATORS: BalanceIndicator[] = ['pctWeekend', 'pctNight', 'penibilite']

/** Excès signé : 1 à 3 = trop (de peu à beaucoup), −1 à −3 = pas assez, 0 = juste. */
export type ExcessLevel = -3 | -2 | -1 | 0 | 1 | 2 | 3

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
  /** Écart en shifts (nuits seulement ; week-ends : voir hourGap) : faits − arrondi(cible × shifts faits). `null` : pénibilité ou pas de données. */
  shiftGap: number | null
  /** Week-ends seulement : écart en heures réelles (faites − cible plafonnée au temps plein). `null` : pas de données. */
  hourGap: number | null
  status: BalanceStatus
  /** Niveau d'excès signé : positif = trop, négatif = pas assez, 0 = juste (ou pas de données). */
  level: ExcessLevel
}
/** Fériés en points (Or 3, Argent 2, Bronze 1) sur la fenêtre de 12 mois, comparés à la part de l'équipe. */
export interface HolidayBalance {
  points: number
  /** Moyenne des médecins du staff actifs ce mois-ci (pas de prorata). */
  share: number
  gap: number
  word: HolidayWord
}
/** Longs week-ends libres (aucun shift dans le bloc) sur 12 mois, comparés à la moyenne de l'équipe. */
export interface LongWeekendBalance {
  free: number
  /** Moyenne des médecins du staff actifs ce mois-ci (pas de prorata). */
  mean: number
  gap: number
  word: LongWeekendWord
}
/** Week-ends en heures réelles : faites, cible (part du pool au prorata du temps travaillé, plafonné au temps plein), écart. */
export interface WeekendBalance {
  done: number
  target: number
  gap: number
}
export interface DoctorBalance {
  doctorId: string
  indicators: Record<BalanceIndicator, IndicatorBalance>
  /** `null` : pas de fenêtre ou aucun shift dans la fenêtre (même cas que l'indicateur week-ends). */
  weekend: WeekendBalance | null
  /** `null` : pas de fenêtre (avant statsStart). */
  holidays: HolidayBalance | null
  /** `null` : pas de fenêtre, ou aucun long week-end entièrement planifié sur la fenêtre. */
  longWeekends: LongWeekendBalance | null
  score: number
}

// Pas de liste de shifts partagée dans le domaine (PRINT_POSTS vit dans la couche présentation).
const POSTS: PostCode[] = ['J1', 'J2', 'J3', 'N1', 'N2']
const pad = (n: number): string => String(n).padStart(2, '0')
const monthEnd = (year: number, month: number): IsoDate => datesOfMonth(year, month).at(-1)!

/**
 * Fenêtre glissante d'équilibrage du mois affiché M : du 1er jour du mois situé 11 mois avant M jusqu'à la fin de M
 * (12 mois pleins, M compris), rognée à statsStart. Pas de remise à zéro en janvier : chaque férié et chaque saison
 * sont comptés une seule fois. `null` = fenêtre vide : la fin du mois précède statsStart, donc rien n'est compté.
 */
export function balancePeriod(year: number, month: number, statsStart: IsoDate): Period | null {
  return clipToStatsStart({ from: windowStart(year, month), to: monthEnd(year, month) }, statsStart)
}

/** Même début de fenêtre, mais jusqu'à la fin du mois précédent (de janvier : le 31 décembre d'avant) ; `null` si vide. */
export function previousBalancePeriod(year: number, month: number, statsStart: IsoDate): Period | null {
  const idx = year * 12 + (month - 1) - 1
  return clipToStatsStart(
    { from: windowStart(year, month), to: monthEnd(Math.floor(idx / 12), (idx % 12) + 1) },
    statsStart,
  )
}

export function windowStart(year: number, month: number): IsoDate {
  const idx = year * 12 + (month - 1) - 11
  return `${Math.floor(idx / 12)}-${pad((idx % 12) + 1)}-01`
}

/** Temps plein : 14 shifts × 12 h par mois. */
export const FULL_TIME_MONTHLY_HOURS = 168
/** Week-ends : jusqu'à cet écart (en heures, soit un shift) c'est « juste ». */
export const WEEKEND_FAIR_HOURS = 12

/** Tolérance d'arrondi flottant : 1,20 − 1 doit atteindre le seuil de 0,20. */
const EPS = 1e-9

function signed(level: 0 | 1 | 2 | 3, negative: boolean): ExcessLevel {
  return (negative && level !== 0 ? -level : level) as ExcessLevel
}

/** Nuits / week-ends : d'après l'écart en shifts ; |écart| ≤ 1 : juste, 2 : 1, 3–4 : 2, ≥ 5 : 3. */
export function shiftExcessLevel(shiftGap: number | null): ExcessLevel {
  if (shiftGap === null) return 0
  const a = Math.abs(shiftGap)
  return signed(a >= 5 ? 3 : a >= 3 ? 2 : a >= 2 ? 1 : 0, shiftGap < 0)
}

/** Week-ends, d'après l'écart en heures : |écart| ≤ 12 h : juste, > 12 h : 1, ≥ 36 h : 2, ≥ 60 h : 3. */
export function weekendExcessLevel(gapHours: number | null): ExcessLevel {
  if (gapHours === null) return 0
  const a = Math.abs(gapHours) + EPS
  return signed(a >= 60 ? 3 : a >= 36 ? 2 : a > WEEKEND_FAIR_HOURS + 2 * EPS ? 1 : 0, gapHours < 0)
}

/** Nombre de shifts équivalents à un écart en heures : arrondi(|écart| ÷ 12). */
export const weekendGapShifts = (gapHours: number): number => Math.round(Math.abs(gapHours) / WEEKEND_FAIR_HOURS)

/**
 * Week-ends en heures réelles. Heures plafonnées = min(heures faites, 168 h × mois de présence) ; la cible de chacun est
 * sa part du total W des heures de week-end, au prorata des heures plafonnées (la somme des cibles vaut W) : travailler
 * au-delà du temps plein ne donne pas de week-ends en plus. `null` : aucune heure sur la période. Les médecins sans
 * aucun shift sur la période ne sont pas dans la table (pas de données).
 */
export function weekendBalances(rows: DoctorMetrics[]): Map<string, WeekendBalance> | null {
  const capped = new Map(
    rows.map((r) => [r.doctorId, Math.min(r.totalHours, FULL_TIME_MONTHLY_HOURS * r.activeMonths)] as const),
  )
  const c = [...capped.values()].reduce((a, b) => a + b, 0)
  if (c <= 0) return null
  const w = rows.reduce((a, r) => a + r.weekendHours, 0)
  const out = new Map<string, WeekendBalance>()
  for (const r of rows) {
    if (r.posts === 0) continue
    const target = (w * capped.get(r.doctorId)!) / c
    out.set(r.doctorId, { done: r.weekendHours, target, gap: r.weekendHours - target })
  }
  return out
}

/** Pénibilité (échelle normalisée, 1 = part équitable ; 0,05 = 5 %) : d'après l'écart « avec ce mois » − cible ; pen_orange : 1, pen_rouge : 2, 2 × pen_rouge : 3. */
export function penibiliteExcessLevel(gap: number | null, t: Thresholds): ExcessLevel {
  if (gap === null) return 0
  const a = Math.abs(gap) + EPS
  const { pen_orange: orange, pen_rouge: rouge } = t
  return signed(a >= 2 * rouge ? 3 : a >= rouge ? 2 : a >= orange ? 1 : 0, gap < 0)
}

function weekendStatus(before: number | null, after: number | null): BalanceStatus {
  if (before === null || after === null) return 'unknown'
  const distAfter = Math.abs(after)
  if (distAfter <= WEEKEND_FAIR_HOURS + EPS) return 'ok'
  const distBefore = Math.abs(before)
  if (Math.abs(distAfter - distBefore) < 1e-9) return 'same'
  return distAfter < distBefore ? 'closer' : 'further'
}

function indicatorBalance(
  indicator: BalanceIndicator,
  before: number | null,
  after: number | null,
  target: number | null,
  t: Thresholds,
  shiftGap: number | null = null,
  hourGap: number | null = null,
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
  return {
    before, after, target, gap, shiftGap, hourGap, status,
    level:
      indicator === 'penibilite' ? penibiliteExcessLevel(gap, t)
      : indicator === 'pctWeekend' ? weekendExcessLevel(hourGap)
      : shiftExcessLevel(shiftGap),
  }
}

export type PenibiliteWord = 'ok' | 'aLittleTooHeavy' | 'muchTooHeavy' | 'tooLight' | 'unknown'

/** La pénibilité en mots, d'après l'écart « avec ce mois » − cible et les seuils pen_orange / pen_rouge. */
export function penibiliteWord(ib: IndicatorBalance, thresholds: Thresholds): PenibiliteWord {
  if (ib.gap === null) return 'unknown'
  const { pen_orange: orange, pen_rouge: rouge } = thresholds
  if (ib.gap + EPS >= rouge) return 'muchTooHeavy'
  if (ib.gap + EPS >= orange) return 'aLittleTooHeavy'
  if (ib.gap - EPS <= -orange) return 'tooLight'
  return 'ok'
}

export type PenibiliteCardWord = 'ok' | 'heavy1' | 'heavy2' | 'light1' | 'light2'

/** Pénibilité normalisée d'un médecin en mots (1 = la moyenne) : seuils pen_orange (un peu) et pen_rouge (plus). `null` : pas de donnée. */
export function penibiliteCardWord(value: number | null, thresholds: Thresholds): PenibiliteCardWord | null {
  if (value === null) return null
  const level = penibiliteExcessLevel(value - 1, thresholds)
  if (level === 0) return 'ok'
  return `${level > 0 ? 'heavy' : 'light'}${Math.abs(level) === 1 ? 1 : 2}` as PenibiliteCardWord
}

/** Écart en shifts, ou `null` s'il n'y a ni cible ni shift. */
function gapInShifts(done: number | undefined, posts: number | undefined, targetPct: number | undefined): number | null {
  if (done === undefined || !posts || targetPct === undefined) return null
  return done - Math.round((targetPct / 100) * posts)
}

export function doctorBalances(input: {
  assignments: Assignment[]
  doctors: Doctor[]
  settings: Settings
  year: number
  month: number
}): { targets: Targets | null; rows: DoctorBalance[] } {
  const { assignments, doctors, settings, year, month } = input
  const afterPeriod = balancePeriod(year, month, settings.statsStart)
  const beforePeriod = previousBalancePeriod(year, month, settings.statsStart)
  const eligible = doctors.filter((d) => countsInStats(d) && isActiveInMonth(d, year, month))

  // Le pool de chaque période regroupe TOUS les médecins comptés (même ceux qui ne sont plus actifs ce mois-ci) :
  // les externes et occasionnels en sont exclus ; les cibles sont donc la moyenne réelle des médecins comptés.
  const metricsOf = (period: Period | null) => {
    const eq = computeEquity({ assignments, doctors, settings, period })
    return { metrics: new Map<string, DoctorMetrics>(eq.rows.map((r) => [r.doctorId, r])), rows: eq.rows, pool: eq.pool }
  }
  const { metrics: before, rows: beforeRows } = metricsOf(beforePeriod)
  const { metrics: after, rows: afterRows, pool: targets } = metricsOf(afterPeriod)
  const weekendBefore = weekendBalances(beforeRows)
  const weekendAfter = weekendBalances(afterRows)

  const { points, share } = holidayShare({ assignments, doctors, settings, period: afterPeriod, month: { year, month } })

  const lwe = longWeekendShare({ assignments, doctors, settings, period: afterPeriod, month: { year, month } })

  const rows = eligible.map((d): DoctorBalance => {
    const indicators = {} as Record<BalanceIndicator, IndicatorBalance>
    let score = 0
    for (const k of BALANCE_INDICATORS) {
      const orange = k === 'penibilite' ? settings.thresholds.pen_orange : settings.thresholds.pct_orange
      const m = after.get(d.id)
      const shiftGap =
        k === 'pctNight' ? gapInShifts(m?.nightPosts, m?.posts, targets?.pctNight)
        : null
      const hourGap = k === 'pctWeekend' ? (weekendAfter?.get(d.id)?.gap ?? null) : null
      let ib = indicatorBalance(
        k, before.get(d.id)?.[k] ?? null, after.get(d.id)?.[k] ?? null, targets?.[k] ?? null, settings.thresholds,
        shiftGap, hourGap,
      )
      if (k === 'pctWeekend') {
        // Statut « Ce mois-ci » en heures, avec la même méthode sur la fenêtre « avant ».
        ib = { ...ib, status: weekendStatus(weekendBefore?.get(d.id)?.gap ?? null, hourGap) }
        if (hourGap !== null && Math.abs(hourGap) > WEEKEND_FAIR_HOURS) score += Math.abs(hourGap) / WEEKEND_FAIR_HOURS
      } else if (ib.gap !== null && Math.abs(ib.gap) >= orange) score += Math.abs(ib.gap) / orange
      indicators[k] = ib
    }
    const pts = points.get(d.id) ?? 0
    const holidays: HolidayBalance | null =
      share === null ? null : { points: pts, share, gap: pts - share, word: holidayGapWord(pts - share) }
    const free = lwe.free.get(d.id) ?? 0
    const longWeekends: LongWeekendBalance | null =
      lwe.mean === null ? null : { free, mean: lwe.mean, gap: free - lwe.mean, word: longWeekendGapWord(free - lwe.mean) }
    return { doctorId: d.id, indicators, weekend: weekendAfter?.get(d.id) ?? null, holidays, longWeekends, score }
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
  const holidays = holidaysAround(year, year, settings.holidayOverrides)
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
          : coefficientFor(a.date, a.post, holidays, settings.coefficients) > targets.penibiliteRaw
    if (concerned === level > 0) out.set(`${a.date}|${a.post}`, level)
  }
  return out
}
