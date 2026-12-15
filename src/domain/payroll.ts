import { shiftHours } from './calendar'
import type { HourGift } from './gifts'
import type { Assignment, Doctor, DoctorRate, IsoDate, Settings } from './types'

export interface PayrollRow {
  doctorId: string
  name: string
  shifts: number
  /** Heures payées : shifts, plus les heures reçues, moins les heures données. */
  hours: number
  /** Heures données à des collègues (dons acceptés du mois), positif. */
  given: number
  /** Heures reçues de collègues (dons acceptés du mois), positif. */
  received: number
  /** Tarifs distincts appliqués ce mois-là, dans l'ordre chronologique. */
  rates: number[]
  /** Montant à verser ; `null` si un shift au moins n'a pas de tarif. */
  amount: number | null
  missingRate: boolean
}

/** Un don accepté du mois, avec les noms, pour le détail de la page 2. */
export interface PayrollGift {
  date: IsoDate
  post: HourGift['post']
  from: string
  to: string
  hours: number
}

export interface PayrollTotals {
  shifts: number
  hours: number
  /** `null` si une ligne au moins a un tarif manquant. */
  amount: number | null
  missingRate: boolean
}

export interface Payroll {
  rows: PayrollRow[]
  totals: PayrollTotals
  /** Dons acceptés du mois, par date. */
  gifts: PayrollGift[]
  /** Total des heures données (= heures reçues). */
  giftHours: number
}

const cents = (euros: number) => Math.round(euros * 100) / 100

/** Tarif en vigueur le jour donné : celui dont `validFrom` est le plus récent et ≤ date ; `null` s'il n'y en a pas. */
export function rateAt(rates: DoctorRate[], doctorId: string, date: IsoDate): number | null {
  let best: DoctorRate | null = null
  for (const r of rates) {
    if (r.doctorId === doctorId && r.validFrom <= date && (best === null || r.validFrom > best.validFrom)) best = r
  }
  return best ? best.rate : null
}

/**
 * Heures prestées et montant à verser, par médecin, pour un mois.
 * Heures = durée réelle du shift (`shiftHours`), sans majoration (jour, nuit, week-end, férié). Montant = Σ heures × tarif du jour.
 * Dons d'heures acceptés (`gifts`, les autres statuts sont ignorés) : le donneur perd h au tarif qui est le sien
 * le jour du shift, le receveur gagne h à son propre tarif ce jour-là. Ils ne changent ni le nombre de shifts
 * ni aucune statistique d'équité ou de pénibilité (calculées ailleurs, sur le planning).
 */
export function monthPayroll(input: {
  assignments: Assignment[]
  doctors: Doctor[]
  rates: DoctorRate[]
  settings: Settings
  year: number
  month: number
  gifts?: HourGift[]
}): Payroll {
  const { assignments, doctors, rates, settings, year, month } = input
  const gifts = (input.gifts ?? []).filter((g) => g.status === 'acceptee' && g.date.startsWith(`${year}-${String(month).padStart(2, '0')}-`))
  const prefix = `${year}-${String(month).padStart(2, '0')}-`
  const byDoctor = new Map<string, Assignment[]>()
  for (const a of assignments) {
    if (a.doctorId === null || !a.date.startsWith(prefix)) continue
    const list = byDoctor.get(a.doctorId)
    if (list) list.push(a)
    else byDoctor.set(a.doctorId, [a])
  }

  const rows: PayrollRow[] = []
  for (const d of doctors) {
    const list = byDoctor.get(d.id) ?? []
    const gave = gifts.filter((g) => g.giverId === d.id)
    const got = gifts.filter((g) => g.receiverId === d.id)
    if (list.length === 0 && gave.length === 0 && got.length === 0) continue
    list.sort((x, y) => x.date.localeCompare(y.date))
    let hours = 0
    let amount = 0
    let missingRate = false
    const used: number[] = []
    const add = (h: number, date: IsoDate) => {
      hours += h
      const r = rateAt(rates, d.id, date)
      if (r === null) {
        missingRate = true
        return
      }
      amount += h * r
      if (!used.includes(r)) used.push(r)
    }
    for (const a of list) add(shiftHours(a.date, a.post, settings), a.date)
    for (const g of gave) add(-g.hours, g.date)
    for (const g of got) add(g.hours, g.date)
    rows.push({
      doctorId: d.id,
      name: d.displayName,
      shifts: list.length,
      hours,
      given: gave.reduce((s, g) => s + g.hours, 0),
      received: got.reduce((s, g) => s + g.hours, 0),
      rates: used,
      amount: missingRate ? null : cents(amount),
      missingRate,
    })
  }
  rows.sort((x, y) => x.name.localeCompare(y.name, 'fr', { sensitivity: 'base' }))

  const names = new Map(doctors.map((d) => [d.id, d.displayName]))
  const giftLines: PayrollGift[] = gifts
    .map((g) => ({ date: g.date, post: g.post, from: names.get(g.giverId) ?? '?', to: names.get(g.receiverId) ?? '?', hours: g.hours }))
    .sort((x, y) => x.date.localeCompare(y.date) || x.post.localeCompare(y.post) || x.from.localeCompare(y.from, 'fr'))

  const missingRate = rows.some((r) => r.missingRate)
  return {
    rows,
    totals: {
      shifts: rows.reduce((s, r) => s + r.shifts, 0),
      hours: rows.reduce((s, r) => s + r.hours, 0),
      amount: missingRate ? null : cents(rows.reduce((s, r) => s + (r.amount ?? 0), 0)),
      missingRate,
    },
    gifts: giftLines,
    giftHours: giftLines.reduce((sum, g) => sum + g.hours, 0),
  }
}
