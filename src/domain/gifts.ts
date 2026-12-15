import { addDays, postHours } from './calendar'
import type { Assignment, Doctor, IsoDate, PostCode, Settings } from './types'

/** Statuts d'un don d'heures (colonne `hour_gifts.status`). */
export type GiftStatus = 'en_attente' | 'acceptee' | 'refusee' | 'annulee'

/** Un don d'heures : `hours` heures du shift (`date`, `post`) de `giverId`, offertes à `receiverId`. */
export interface HourGift {
  id: string
  assignmentId: string
  date: IsoDate
  post: PostCode
  giverId: string
  receiverId: string
  /** Par pas de 0,5 h, au moins 0,5. */
  hours: number
  status: GiftStatus
  createdAt: string
  decidedAt: string | null
}

/** Pas d'un don, en heures. */
export const GIFT_STEP = 0.5

/** Plafond prudent côté base de données (la plus longue nuit possible) : voir la migration 0012. */
export const GIFT_DB_MAX_HOURS = 13

/**
 * Durée d'un shift, plafond d'un don. Un seul endroit à adapter quand la durée réelle des shifts
 * (veilles de férié, week-ends…) remplacera les heures par poste des réglages.
 */
export function shiftDurationHours(post: PostCode, _date: IsoDate, settings: Settings): number {
  return Math.min(postHours(post, settings), GIFT_DB_MAX_HOURS)
}

/**
 * Collègues dont le shift touche celui-ci : un shift de jour de D → les nuits N1 et N2 de D−1 et de D ;
 * une nuit de D → les shifts de jour J1, J2 et J3 de D et de D+1. Ordre : D−1 avant D (jour), D avant D+1 (nuit).
 * Les shifts vides et le donneur sont écartés ; chaque médecin n'apparaît qu'une fois.
 */
export function adjacentHolders(a: Pick<Assignment, 'date' | 'post'>, assignments: Assignment[], meId: string): string[] {
  const night = a.post.startsWith('N')
  const wanted: [IsoDate, PostCode[]][] = night
    ? [[a.date, ['J1', 'J2', 'J3']], [addDays(a.date, 1), ['J1', 'J2', 'J3']]]
    : [[addDays(a.date, -1), ['N1', 'N2']], [a.date, ['N1', 'N2']]]
  const out: string[] = []
  for (const [date, posts] of wanted) {
    for (const post of posts) {
      const holder = assignments.find((x) => x.date === date && x.post === post)?.doctorId
      if (holder && holder !== meId && !out.includes(holder)) out.push(holder)
    }
  }
  return out
}

/**
 * Collègues proposés pour un don : d'abord ceux des shifts voisins (`near`), puis tous les autres par ordre alphabétique.
 * `eligible` : médecins avec login, actifs, autres que le donneur.
 */
export function orderGiftColleagues(
  eligible: Doctor[],
  adjacentIds: string[],
  locale: string,
): { near: Doctor[]; others: Doctor[] } {
  const byId = new Map(eligible.map((d) => [d.id, d]))
  const near = adjacentIds.map((id) => byId.get(id)).filter((d): d is Doctor => d !== undefined)
  const nearIds = new Set(near.map((d) => d.id))
  const others = eligible
    .filter((d) => !nearIds.has(d.id))
    .sort((x, y) => x.shortName.localeCompare(y.shortName, locale))
  return { near, others }
}

/** Heures nettes d'un médecin sur un shift d'après les dons acceptés : −h s'il donne, +h s'il reçoit. */
export function netGiftHours(gifts: HourGift[], doctorId: string, date: IsoDate, post: PostCode): number {
  let net = 0
  for (const g of gifts) {
    if (g.status !== 'acceptee' || g.date !== date || g.post !== post) continue
    if (g.giverId === doctorId) net -= g.hours
    else if (g.receiverId === doctorId) net += g.hours
  }
  return net
}
