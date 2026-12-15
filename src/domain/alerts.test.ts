import { describe, it, expect } from 'vitest'
import { detectAlerts, withoutDismissed } from './alerts'
import type { Assignment, LeaveRequest, Desideratum, PostCode } from './types'

let n = 0
const a = (date: string, post: PostCode, doctorId: string | null = 'd1', id?: string): Assignment =>
  ({ id: id ?? `a${++n}`, date, post, doctorId })
const run = (assignments: Assignment[], validatedLeaves: LeaveRequest[] = [], desiderata: Desideratum[] = []) =>
  detectAlerts({ assignments, validatedLeaves, desiderata })

describe('detectAlerts', () => {
  it('double_jour : J1+J3 même jour', () => {
    const r = run([a('2026-03-10', 'J1', 'd1', 'x'), a('2026-03-10', 'J3', 'd1', 'y')])
    expect(r).toHaveLength(1)
    expect(r[0].rule).toBe('double_jour')
    expect(r[0].assignmentIds).toEqual(['x', 'y'])
    expect(r[0].signature).toBe('double_jour|d1|2026-03-10|x,y')
  })
  it('J1+N1 même jour : aucune alerte', () => {
    expect(run([a('2026-03-10', 'J1'), a('2026-03-10', 'N1')])).toEqual([])
  })
  it('double_nuit : N1+N2', () => {
    const r = run([a('2026-03-10', 'N1'), a('2026-03-10', 'N2')])
    expect(r.map(x => x.rule)).toEqual(['double_nuit'])
  })
  it('nuit_puis_jour datée du lendemain', () => {
    const r = run([a('2026-03-10', 'N2', 'd1', 'n'), a('2026-03-11', 'J2', 'd1', 'j')])
    expect(r).toHaveLength(1)
    expect(r[0].rule).toBe('nuit_puis_jour')
    expect(r[0].date).toBe('2026-03-11')
    expect(r[0].assignmentIds).toEqual(['j', 'n'])
  })
  it('pendant_conge : seulement congés valides', () => {
    const leave = (status: LeaveRequest['status']): LeaveRequest =>
      ({ id: 'l', doctorId: 'd1', startDate: '2026-03-05', endDate: '2026-03-07', status, lastMinute: false })
    const r = run([a('2026-03-07', 'N1')], [leave('valide')])
    expect(r.map(x => x.rule)).toEqual(['pendant_conge'])
    expect(run([a('2026-03-07', 'N1')], [leave('en_attente')])).toEqual([])
    expect(run([a('2026-03-08', 'N1')], [leave('valide')])).toEqual([])
  })
  it('desiderata : seulement la partie correspondante', () => {
    const d: Desideratum[] = [{ doctorId: 'd1', date: '2026-03-12', part: 'nuit', lastMinute: false }]
    expect(run([a('2026-03-12', 'J1')], [], d)).toEqual([])
    expect(run([a('2026-03-12', 'N1')], [], d).map(x => x.rule)).toEqual(['desiderata'])
  })
  it('ignore les assignations sans médecin', () => {
    expect(run([a('2026-03-10', 'J1', null), a('2026-03-10', 'J2', null)])).toEqual([])
  })
  it('signature stable et ordre déterministe', () => {
    const input = [a('2026-03-12', 'N1', 'd2', 'p'), a('2026-03-10', 'J1', 'd1', 'q'), a('2026-03-10', 'J2', 'd1', 'r')]
    expect(run(input).map(x => x.signature)).toEqual(run([...input].reverse()).map(x => x.signature))
    expect(run(input)[0].date).toBe('2026-03-10')
  })
})

describe('withoutDismissed', () => {
  it('retire par signature ; nouvelle attribution réapparaît', () => {
    const first = run([a('2026-03-10', 'J1', 'd1', 'x'), a('2026-03-10', 'J3', 'd1', 'y')])
    const dismissed = new Set(first.map(x => x.signature))
    expect(withoutDismissed(first, dismissed)).toEqual([])
    const again = run([a('2026-03-10', 'J1', 'd1', 'x'), a('2026-03-10', 'J3', 'd1', 'z')])
    expect(withoutDismissed(again, dismissed)).toHaveLength(1)
  })
})
