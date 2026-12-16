import { balancePeriod, penibiliteCardWord } from './balance'
import type { PenibiliteCardWord } from './balance'
import { countsInStats } from './doctors'
import {
  holidayGapWord, holidayShare, lastWorkedYear, myHolidaysYear, nextPlannedHoliday,
} from './medals'
import type { HolidayWord, Medal, MyHolidayRow, OrKey, YearHoliday } from './medals'
import { longWeekendShare, longWeekendsTouching } from './longWeekends'
import { holidaysAround } from './calendar'
import { computeEquity } from './stats'
import type { Assignment, Doctor, IsoDate, Settings } from './types'

export interface MyHolidaysCard {
  year: number
  rows: MyHolidayRow[]
  counts: Record<Medal, number>
  yearPoints: number
  /** Mes points sur les 12 derniers mois glissants (fenêtre de l'équilibrage), et la part de l'équipe ; `null` sans fenêtre. */
  points12: number
  share: number | null
  gap: number | null
  word: HolidayWord | null
  /** Position anonyme de chaque médecin du staff (points seulement, jamais de nom) et la mienne. */
  strip: { points: number[]; me: number }
  lastNoel: number | null
  lastNouvelAn: number | null
  next: YearHoliday | null
  /** Pénibilité normalisée sur 12 mois (1 = la moyenne) ; `null` sans shift. */
  penibilite: number | null
  penWord: PenibiliteCardWord | null
  /** Mes longs week-ends libres sur 12 mois et la moyenne de l'équipe ; `null` sans bloc entièrement planifié dans ce que je vois. */
  longWeekends: { free: number; mean: number } | null
  /** Verdicts « Avant de poser vos congés ». */
  advice: LeaveAdvice
}

/** Vert « possible », orange « plutôt votre tour ». */
export type Verdict = 'ok' | 'avoid'

export interface OrAdvice {
  /** Année du mois de décembre de la saison à venir. */
  season: number
  /** `null` : déjà planifié pour la saison à venir (« prévu »). */
  verdict: Verdict | null
  /** Pourquoi : déjà prévu, fait la saison précédente, c'est mon tour, ou d'autres attendent depuis plus longtemps. */
  reason: 'planned' | 'lastTime' | 'myTurn' | 'othersFirst'
  /** Dernière année (du mois de décembre) où j'ai travaillé cette fête ; `null` = jamais. */
  last: number | null
}

export interface LeaveAdvice {
  noel: OrAdvice
  nouvelAn: OrAdvice
  holidays: Verdict | null
  longWeekends: Verdict | null
}

/** Écart de points de fériés avec la part de l'équipe : plus de 2 points de retard, plutôt votre tour. */
export function holidaysVerdict(gap: number): Verdict {
  return holidayGapWord(gap) === 'under' ? 'avoid' : 'ok'
}

/** Longs week-ends libres − moyenne : au moins 1 de plus que la moyenne, plutôt votre tour. */
export function longWeekendsVerdict(gap: number): Verdict {
  return gap >= 1 ? 'avoid' : 'ok'
}

const OR_DATES: Record<OrKey, (season: number) => IsoDate[]> = {
  noel: (y) => [`${y}-12-24`, `${y}-12-25`],
  'nouvel-an': (y) => [`${y}-12-31`, `${y + 1}-01-01`],
}

/** Saison à venir (année du mois de décembre) : la prochaine dont la dernière date n'est pas passée. */
export function upcomingSeason(key: OrKey, today: IsoDate): number {
  const y = Number(today.slice(0, 4))
  const last = (season: number) => OR_DATES[key](season).at(-1)!
  return today <= last(y - 1) ? y - 1 : today <= last(y) ? y : y + 1
}

/** Dernière saison travaillée (avant `before`) par médecin, d'après l'historique des dates Or. */
function lastSeasons(history: Assignment[], key: OrKey, before: number): Map<string, number> {
  const out = new Map<string, number>()
  for (const a of history) {
    if (a.doctorId === null) continue
    for (let s = before - 1; s >= before - 30; s--) {
      if (!OR_DATES[key](s).includes(a.date)) continue
      if ((out.get(a.doctorId) ?? -Infinity) < s) out.set(a.doctorId, s)
      break
    }
  }
  return out
}

/**
 * Verdict de rotation pour Noël ou Nouvel An. n = médecins du staff ayant travaillé la saison précédente (au
 * moins 1). Moins de n collègues avec une dernière saison strictement plus ancienne que la mienne (jamais = la
 * plus ancienne) : c'est mon tour (plutôt à éviter). Sinon : possible.
 */
export function orAdvice(input: { history: Assignment[]; staffIds: string[]; doctorId: string; key: OrKey; today: IsoDate }): OrAdvice {
  const { history, staffIds, doctorId, key, today } = input
  const season = upcomingSeason(key, today)
  const dates = OR_DATES[key](season)
  const planned = history.some((a) => a.doctorId === doctorId && dates.includes(a.date))
  const last = lastSeasons(history, key, season)
  const mine = last.get(doctorId) ?? null
  if (planned) return { season, verdict: null, reason: 'planned', last: mine }
  const prev = season - 1
  const n = Math.max(1, staffIds.filter((id) => last.get(id) === prev).length)
  const rank = (id: string) => last.get(id) ?? -Infinity
  const older = staffIds.filter((id) => id !== doctorId && rank(id) < (mine ?? -Infinity)).length
  if (older < n) return { season, verdict: 'avoid', reason: 'myTurn', last: mine }
  return { season, verdict: 'ok', reason: mine === prev ? 'lastTime' : 'othersFirst', last: mine }
}

/**
 * Données de la carte « Mes fériés » d'un médecin du staff, d'après ce qu'il a le droit de voir (mois publiés).
 * `null` pour un médecin hors statistiques ou inconnu : pas de carte.
 */
export function myHolidaysCard(input: {
  assignments: Assignment[]
  /** Shifts des dates Or de toutes les années (dernier Noël / Nouvel An). */
  history: Assignment[]
  doctors: Doctor[]
  settings: Settings
  doctorId: string
  today: IsoDate
}): MyHolidaysCard | null {
  const { assignments, history, doctors, settings, doctorId, today } = input
  const me = doctors.find((d) => d.id === doctorId)
  if (!me || !countsInStats(me)) return null
  const year = Number(today.slice(0, 4))
  const month = Number(today.slice(5, 7))
  const overrides = settings.holidayOverrides

  const y = myHolidaysYear({ assignments, doctorId, year, today, settings })
  const period = balancePeriod(year, month, settings.statsStart)
  const { points, staffIds, share } = holidayShare({ assignments, doctors, settings, period, month: { year, month } })
  const points12 = points.get(doctorId) ?? 0
  const gap = share === null ? null : points12 - share
  const penibilite = computeEquity({ assignments, doctors, settings, period }).rows.find((r) => r.doctorId === doctorId)?.penibilite ?? null

  const lwe = longWeekendShare({ assignments, doctors, settings, period, month: { year, month } })
  const lweMine = lwe.mean === null ? null : { free: lwe.free.get(doctorId) ?? 0, mean: lwe.mean }
  const noel = orAdvice({ history, staffIds, doctorId, key: 'noel', today })
  const nouvelAn = orAdvice({ history, staffIds, doctorId, key: 'nouvel-an', today })

  return {
    year,
    rows: y.rows,
    counts: y.counts,
    yearPoints: y.yearPoints,
    points12,
    share,
    gap,
    word: gap === null ? null : holidayGapWord(gap),
    strip: { points: staffIds.map((id) => points.get(id) ?? 0), me: points12 },
    lastNoel: lastWorkedYear(history, doctorId, 'noel', today),
    lastNouvelAn: lastWorkedYear(history, doctorId, 'nouvel-an', today),
    next: nextPlannedHoliday({ assignments, doctorId, today, overrides }),
    penibilite,
    penWord: penibiliteCardWord(penibilite, settings.thresholds),
    longWeekends: lweMine,
    advice: {
      noel,
      nouvelAn,
      holidays: gap === null ? null : holidaysVerdict(gap),
      longWeekends: lweMine === null ? null : longWeekendsVerdict(lweMine.free - lweMine.mean),
    },
  }
}

export type AdviceKey = 'noel' | 'nouvelAn' | 'holidays' | 'longWeekends'

/**
 * Verdicts qui concernent un congé du `start` au `end` : Noël ou Nouvel An de la saison à venir, un autre férié,
 * un long week-end. Dans l'ordre de la carte ; vide si les dates ne touchent rien de tout cela.
 */
export function adviceForRange(card: MyHolidaysCard, start: IsoDate, end: IsoDate, settings: Settings): { key: AdviceKey; verdict: Verdict | null }[] {
  const out: { key: AdviceKey; verdict: Verdict | null }[] = []
  const touches = (dates: IsoDate[]) => dates.some((d) => start <= d && d <= end)
  if (touches(OR_DATES.noel(card.advice.noel.season))) out.push({ key: 'noel', verdict: card.advice.noel.verdict })
  if (touches(OR_DATES['nouvel-an'](card.advice.nouvelAn.season))) out.push({ key: 'nouvelAn', verdict: card.advice.nouvelAn.verdict })
  const orMd = ['12-24', '12-25', '12-31', '01-01']
  const holidays = holidaysAround(Number(start.slice(0, 4)), Number(end.slice(0, 4)), settings.holidayOverrides)
  const other = [...holidays.keys()].filter((d) => !orMd.includes(d.slice(5)))
  if (card.advice.holidays !== null && touches(other)) out.push({ key: 'holidays', verdict: card.advice.holidays })
  if (card.advice.longWeekends !== null && longWeekendsTouching(start, end, settings).length > 0) {
    out.push({ key: 'longWeekends', verdict: card.advice.longWeekends })
  }
  return out
}
