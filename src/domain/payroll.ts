import { shiftHours } from './calendar'
import type { Assignment, Doctor, DoctorRate, IsoDate, Settings } from './types'

export interface PayrollRow {
  doctorId: string
  name: string
  shifts: number
  hours: number
  /** Tarifs distincts appliqués ce mois-là, dans l'ordre chronologique. */
  rates: number[]
  /** Montant à verser ; `null` si un shift au moins n'a pas de tarif. */
  amount: number | null
  missingRate: boolean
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
 */
export function monthPayroll(input: {
  assignments: Assignment[]
  doctors: Doctor[]
  rates: DoctorRate[]
  settings: Settings
  year: number
  month: number
}): Payroll {
  const { assignments, doctors, rates, settings, year, month } = input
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
    const list = byDoctor.get(d.id)
    if (!list) continue
    list.sort((x, y) => x.date.localeCompare(y.date))
    let hours = 0
    let amount = 0
    let missingRate = false
    const used: number[] = []
    for (const a of list) {
      const h = shiftHours(a.date, a.post, settings)
      hours += h
      const r = rateAt(rates, d.id, a.date)
      if (r === null) {
        missingRate = true
        continue
      }
      amount += h * r
      if (!used.includes(r)) used.push(r)
    }
    rows.push({
      doctorId: d.id,
      name: d.displayName,
      shifts: list.length,
      hours,
      rates: used,
      amount: missingRate ? null : cents(amount),
      missingRate,
    })
  }
  rows.sort((x, y) => x.name.localeCompare(y.name, 'fr', { sensitivity: 'base' }))

  const missingRate = rows.some((r) => r.missingRate)
  return {
    rows,
    totals: {
      shifts: rows.reduce((s, r) => s + r.shifts, 0),
      hours: rows.reduce((s, r) => s + r.hours, 0),
      amount: missingRate ? null : cents(rows.reduce((s, r) => s + (r.amount ?? 0), 0)),
      missingRate,
    },
  }
}
