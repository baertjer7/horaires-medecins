import type { Assignment, Desideratum, IsoDate, LeaveRequest } from './types'
import { addDays, partOf } from './calendar'

export type AlertRule = 'double_jour' | 'double_nuit' | 'nuit_puis_jour' | 'pendant_conge' | 'desiderata'

export interface Alert {
  rule: AlertRule
  doctorId: string
  date: IsoDate
  assignmentIds: string[]
  signature: string
  message: string
}

export const MESSAGES: Record<AlertRule, string> = {
  double_jour: 'Deux postes de jour le même jour',
  double_nuit: 'Deux postes de nuit la même nuit',
  nuit_puis_jour: "Nuit suivie d'un poste de jour le lendemain",
  pendant_conge: 'Poste pendant un congé validé',
  desiderata: 'Poste sur un desiderata',
}

function make(rule: AlertRule, doctorId: string, date: IsoDate, assignments: Assignment[]): Alert {
  const assignmentIds = assignments.map(x => x.id).sort()
  return {
    rule, doctorId, date, assignmentIds,
    signature: `${rule}|${doctorId}|${date}|${assignmentIds.join(',')}`,
    message: MESSAGES[rule],
  }
}

const cmp = (x: string, y: string) => (x < y ? -1 : x > y ? 1 : 0)

export function detectAlerts(input: {
  assignments: Assignment[]
  validatedLeaves: LeaveRequest[]
  desiderata: Desideratum[]
}): Alert[] {
  const assigned = input.assignments.filter(x => x.doctorId !== null)
  const leaves = input.validatedLeaves.filter(l => l.status === 'valide')
  const alerts: Alert[] = []

  const byDoctorDate = new Map<string, Assignment[]>()
  for (const x of assigned) {
    const k = `${x.doctorId}|${x.date}`
    byDoctorDate.set(k, [...(byDoctorDate.get(k) ?? []), x])
  }
  const group = (doctorId: string, date: IsoDate) => byDoctorDate.get(`${doctorId}|${date}`) ?? []

  for (const x of assigned) {
    const doctorId = x.doctorId as string
    const part = partOf(x.post)

    if (leaves.some(l => l.doctorId === doctorId && l.startDate <= x.date && x.date <= l.endDate)) {
      alerts.push(make('pendant_conge', doctorId, x.date, [x]))
    }
    if (input.desiderata.some(d => d.doctorId === doctorId && d.date === x.date && d.part === part)) {
      alerts.push(make('desiderata', doctorId, x.date, [x]))
    }
    if (part === 'jour') {
      for (const n of group(doctorId, addDays(x.date, -1)).filter(y => partOf(y.post) === 'nuit')) {
        alerts.push(make('nuit_puis_jour', doctorId, x.date, [n, x]))
      }
    }
  }

  for (const [key, list] of byDoctorDate) {
    const [doctorId, date] = key.split('|')
    const jours = list.filter(x => partOf(x.post) === 'jour')
    const nuits = list.filter(x => partOf(x.post) === 'nuit')
    if (jours.length >= 2) alerts.push(make('double_jour', doctorId, date, jours))
    if (nuits.length >= 2) alerts.push(make('double_nuit', doctorId, date, nuits))
  }

  return alerts.sort((p, q) =>
    cmp(p.date, q.date) || cmp(p.rule, q.rule) || cmp(p.doctorId, q.doctorId) || cmp(p.signature, q.signature))
}

export function withoutDismissed(alerts: Alert[], dismissedSignatures: Set<string>): Alert[] {
  return alerts.filter(a => !dismissedSignatures.has(a.signature))
}
