import { partOf } from './calendar'
import { countsInStats } from './doctors'
import type { Assignment, Desideratum, Doctor, IsoDate, Part, PostCode } from './types'

/** Médecin qui souhaite éviter un jour ; `part` nulle : jour et nuit. */
export interface AvoidEntry {
  doctorId: string
  part: Part | null
}

/**
 * « Souhaite éviter », par date : desiderata de campagne et de dernière minute ensemble, un médecin par date
 * (jour + nuit → `part` nulle), triés par identifiant de médecin (le tri par nom se fait à l'affichage).
 */
export function avoidByDate(desiderata: Desideratum[]): Map<IsoDate, AvoidEntry[]> {
  const parts = new Map<IsoDate, Map<string, Set<Part>>>()
  for (const d of desiderata) {
    const byDoctor = parts.get(d.date) ?? new Map<string, Set<Part>>()
    const set = byDoctor.get(d.doctorId) ?? new Set<Part>()
    set.add(d.part)
    byDoctor.set(d.doctorId, set)
    parts.set(d.date, byDoctor)
  }
  const out = new Map<IsoDate, AvoidEntry[]>()
  for (const [date, byDoctor] of parts) {
    out.set(
      date,
      [...byDoctor]
        .map(([doctorId, set]): AvoidEntry => ({ doctorId, part: set.size === 2 ? null : [...set][0] }))
        .sort((x, y) => x.doctorId.localeCompare(y.doctorId)),
    )
  }
  return out
}

/** Shifts que le médecin du desiderata tient ce jour-là dans la partie visée (vide : le desiderata est respecté). */
export function desideratumShifts(d: Pick<Desideratum, 'doctorId' | 'date' | 'part'>, assignments: Assignment[]): Assignment[] {
  return assignments.filter((a) => a.doctorId === d.doctorId && a.date === d.date && partOf(a.post) === d.part)
}

/** Respecté : le médecin n'a aucun shift de cette partie ce jour-là. */
export function isDesideratumRespected(d: Pick<Desideratum, 'doctorId' | 'date' | 'part'>, assignments: Assignment[]): boolean {
  return desideratumShifts(d, assignments).length === 0
}

const lastDayOf = (month: IsoDate): IsoDate => {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
}

/**
 * Qui a répondu à une campagne de desiderata. Concernés (« sur m ») : les médecins du staff (ni extérieurs ni
 * occasionnels) avec un login, en poste à un moment des mois de la campagne. A répondu : au moins un desiderata
 * rattaché à cette campagne (rien ne permet de distinguer « aucun desiderata » de « pas encore répondu »).
 */
export function campaignRespondents(
  campaign: { id: string; firstMonth: IsoDate; lastMonth: IsoDate },
  doctors: Doctor[],
  desiderata: Desideratum[],
): { total: number; answered: number; missing: Doctor[] } {
  const last = lastDayOf(campaign.lastMonth)
  const concerned = doctors.filter(
    (d) =>
      countsInStats(d) &&
      (d.hasLogin ?? !d.isExternal) &&
      d.startDate <= last &&
      (d.endDate === null || d.endDate >= campaign.firstMonth),
  )
  const responded = new Set(desiderata.filter((d) => d.campaignId === campaign.id).map((d) => d.doctorId))
  const missing = concerned
    .filter((d) => !responded.has(d.id))
    .sort((x, y) => x.shortName.localeCompare(y.shortName, 'fr'))
  return { total: concerned.length, answered: concerned.length - missing.length, missing }
}

export interface MissedDesideratum {
  doctorId: string
  date: IsoDate
  part: Part
  /** Shifts que le médecin tient malgré son desiderata. */
  posts: PostCode[]
}

/**
 * Desiderata respectés dans le planning pour une campagne : seuls comptent ceux des mois publiés ou clôturés
 * (`publishedMonths` : « AAAA-MM »). `missed` : les non respectés, par date puis médecin.
 */
export function campaignRespect(
  campaignId: string,
  desiderata: Desideratum[],
  assignments: Assignment[],
  publishedMonths: Set<string>,
): { total: number; respected: number; missed: MissedDesideratum[] } {
  const counted = desiderata.filter((d) => d.campaignId === campaignId && publishedMonths.has(d.date.slice(0, 7)))
  const missed: MissedDesideratum[] = []
  for (const d of counted) {
    const shifts = desideratumShifts(d, assignments)
    if (shifts.length > 0) {
      missed.push({ doctorId: d.doctorId, date: d.date, part: d.part, posts: shifts.map((a) => a.post).sort() })
    }
  }
  missed.sort((x, y) => x.date.localeCompare(y.date) || x.part.localeCompare(y.part) || x.doctorId.localeCompare(y.doctorId))
  return { total: counted.length, respected: counted.length - missed.length, missed }
}
