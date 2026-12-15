import { datesOfMonth, holidaysAround, isHolidayPost, isWeekendPost, partOf, postHours } from './calendar'
import { coefficientFor } from './penibilite'
import type { Period } from './stats'
import type { IsoDate, PostCode, Settings } from './types'

/**
 * Cibles structurelles d'une période. `penibilite` est sur l'échelle normalisée : la cible équitable vaut toujours 1.
 * `penibiliteRaw` est la moyenne brute des coefficients (heures pondérées) de la période : elle sert à normaliser
 * la pénibilité brute d'un médecin (÷ penibiliteRaw) et à comparer le coefficient d'un shift (échelle brute).
 */
export interface Targets {
  pctNight: number
  pctWeekend: number
  pctHoliday: number
  penibilite: number
  penibiliteRaw: number
}

// Pas de liste de shifts partagée dans le domaine (PRINT_POSTS vit dans la couche présentation).
const POSTS: PostCode[] = ['J1', 'J2', 'J3', 'N1', 'N2']

/** Part de l'indicateur dans toutes les heures théoriques de la période (5 shifts × chaque jour). */
export function structuralTargets(period: Period, settings: Settings): Targets {
  const holidays = new Map<IsoDate, string>()
  const y1 = Number(period.from.slice(0, 4))
  const y2 = Number(period.to.slice(0, 4))
  for (const [d, label] of holidaysAround(y1, y2, settings.holidayOverrides)) holidays.set(d, label)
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
    penibilite: 1,
    penibiliteRaw: weighted / total,
  }
}
