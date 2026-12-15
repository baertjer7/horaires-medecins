import { addDays, holidaysAround, weekday } from './calendar'
import { countsInStats, isActiveInMonth } from './doctors'
import type { Period } from './stats'
import type { Assignment, Doctor, IsoDate, PostCode, Settings } from './types'

export interface LongWeekend {
  /** Vendredi du week-end : identifiant du bloc (un vendredi férié suivi d'un lundi férié ne fait qu'un bloc). */
  key: IsoDate
  /** Premier jour férié du bloc (celui qui place le bloc dans une fenêtre). */
  holidayDate: IsoDate
  label: string
  /** Cases du bloc : (date, poste). */
  posts: [IsoDate, PostCode][]
}

const ALL_POSTS: PostCode[] = ['J1', 'J2', 'J3', 'N1', 'N2']
const NIGHTS: PostCode[] = ['N1', 'N2']

/**
 * Longs week-ends dont un jour férié tombe dans `period`. Même carte de fériés que `isLongWeekendPost`
 * (réveillons et fériés ajoutés à la main compris). Un férié lundi : nuits du vendredi, samedi, dimanche, lundi
 * (tous les postes). Un férié vendredi : vendredi, samedi, dimanche (tous les postes, nuits comprises).
 * Samedi, dimanche ou semaine : pas de bloc. Compté dans la fenêtre d'après la date du férié.
 */
export function longWeekends(period: Period, settings: Settings): LongWeekend[] {
  const holidays = holidaysAround(Number(period.from.slice(0, 4)), Number(period.to.slice(0, 4)), settings.holidayOverrides)
  const byFriday = new Map<IsoDate, { fridayHoliday: boolean; mondayHoliday: boolean; first: IsoDate; labels: string[] }>()
  const dates = [...holidays.keys()].filter((d) => d >= period.from && d <= period.to).sort()
  for (const d of dates) {
    const wd = weekday(d)
    if (wd !== 1 && wd !== 5) continue
    const friday = wd === 5 ? d : addDays(d, -3)
    const entry = byFriday.get(friday) ?? { fridayHoliday: false, mondayHoliday: false, first: d, labels: [] }
    if (wd === 5) entry.fridayHoliday = true
    else entry.mondayHoliday = true
    entry.labels.push(holidays.get(d)!)
    byFriday.set(friday, entry)
  }
  return [...byFriday]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([friday, e]) => {
      const posts: [IsoDate, PostCode][] = []
      for (const p of e.fridayHoliday ? ALL_POSTS : NIGHTS) posts.push([friday, p])
      for (const day of [1, 2]) for (const p of ALL_POSTS) posts.push([addDays(friday, day), p])
      if (e.mondayHoliday) for (const p of ALL_POSTS) posts.push([addDays(friday, 3), p])
      return { key: friday, holidayDate: e.first, label: e.labels.join(' + '), posts }
    })
}

/** Bloc de long week-end auquel appartient la case (date, poste), ou `null`. */
export function longWeekendOfCell(date: IsoDate, post: PostCode, settings: Settings): LongWeekend | null {
  const blocks = longWeekends({ from: addDays(date, -3), to: addDays(date, 3) }, settings)
  return blocks.find((b) => b.posts.some(([d, p]) => d === date && p === post)) ?? null
}

/** Blocs dont au moins une date tombe dans `from`…`to` (une demande de congé, par exemple). */
export function longWeekendsTouching(from: IsoDate, to: IsoDate, settings: Settings): LongWeekend[] {
  return longWeekends({ from: addDays(from, -3), to: addDays(to, 3) }, settings).filter((b) =>
    b.posts.some(([d]) => d >= from && d <= to),
  )
}

export type LongWeekendWord = 'fair' | 'over' | 'under'

/** |écart| < 1 : juste ; au-delà, de trop (positif : « à faire travailler ») ou il en manque (négatif : « à laisser libre »). */
export function longWeekendGapWord(gap: number): LongWeekendWord {
  if (Math.abs(gap) < 1) return 'fair'
  return gap > 0 ? 'over' : 'under'
}

export interface LongWeekendShare {
  /** Blocs de la fenêtre dont toutes les cases ont un titulaire : seuls ceux-là comptent. */
  blocks: LongWeekend[]
  staffIds: string[]
  /** Longs week-ends libres de chaque médecin du staff actif dans le mois de référence. */
  free: Map<string, number>
  /** Moyenne du staff, sans prorata ; `null` sans fenêtre, sans staff ou sans bloc entièrement planifié. */
  mean: number | null
}

/**
 * Longs week-ends libres sur la période (12 mois glissants). Règle : un bloc ne compte que si chacune de ses cases
 * a un titulaire (un bloc futur ou à moitié rempli rendrait tout le monde « libre ») ; avec les seules données
 * visibles (mois publiés côté médecin), un mois non publié n'a pas de cases et ses blocs sont donc écartés.
 * « Libre » = aucun shift dans le bloc, quelle qu'en soit la raison. Moyenne sur le staff actif dans le mois de
 * référence, sans prorata de la présence.
 */
export function longWeekendShare(input: {
  assignments: Assignment[]
  doctors: Doctor[]
  settings: Settings
  period: Period | null
  month: { year: number; month: number }
}): LongWeekendShare {
  const { assignments, doctors, settings, period, month } = input
  const staffIds = doctors.filter((d) => countsInStats(d) && isActiveInMonth(d, month.year, month.month)).map((d) => d.id)
  const free = new Map<string, number>(staffIds.map((id) => [id, 0]))
  if (!period) return { blocks: [], staffIds, free, mean: null }
  const holder = new Map<string, string>()
  for (const a of assignments) if (a.doctorId !== null) holder.set(`${a.date}|${a.post}`, a.doctorId)
  const blocks = longWeekends(period, settings).filter((b) => b.posts.every(([d, p]) => holder.has(`${d}|${p}`)))
  for (const b of blocks) {
    const working = new Set(b.posts.map(([d, p]) => holder.get(`${d}|${p}`)!))
    for (const id of staffIds) if (!working.has(id)) free.set(id, free.get(id)! + 1)
  }
  const mean =
    blocks.length === 0 || staffIds.length === 0
      ? null
      : staffIds.reduce((sum, id) => sum + free.get(id)!, 0) / staffIds.length
  return { blocks, staffIds, free, mean }
}

/** Nombre de shifts qu'un médecin tient dans ces blocs (utile pour les médecins hors statistiques). */
export function longWeekendShiftCount(assignments: Assignment[], blocks: LongWeekend[], doctorId: string): number {
  const cells = new Set(blocks.flatMap((b) => b.posts.map(([d, p]) => `${d}|${p}`)))
  return assignments.filter((a) => a.doctorId === doctorId && cells.has(`${a.date}|${a.post}`)).length
}

/** Médecins ayant au moins un shift dans ce bloc (chacun une seule fois : un long week-end travaillé compte une fois). */
export function longWeekendWorkers(assignments: Assignment[], block: LongWeekend): Set<string> {
  const cells = new Set(block.posts.map(([d, p]) => `${d}|${p}`))
  const out = new Set<string>()
  for (const a of assignments) if (a.doctorId !== null && cells.has(`${a.date}|${a.post}`)) out.add(a.doctorId)
  return out
}
