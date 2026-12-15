import { describe, expect, it } from 'vitest'
import type { HourGift } from './gifts'
import { monthPayroll, rateAt } from './payroll'
import { DEFAULT_SETTINGS } from './types'
import type { Assignment, Doctor, DoctorRate, PostCode } from './types'

function doctor(id: string, displayName: string, isExternal = false): Doctor {
  return {
    id, displayName, shortName: displayName, color: '1', role: 'utilisateur',
    isExternal, isOccasional: false, fixedDays: false, startDate: '2020-01-01', endDate: null,
  }
}
let n = 0
const shift = (date: string, post: PostCode, doctorId: string | null): Assignment => ({
  id: `a${n++}`, date, post, doctorId,
})
const rate = (doctorId: string, validFrom: string, r: number): DoctorRate => ({ id: `r${n++}`, doctorId, rate: r, validFrom })

const doctors = [doctor('d1', 'Martin'), doctor('d2', 'Alvarez'), doctor('d3', 'Zimmer (ext.)', true)]
const base = { doctors, settings: DEFAULT_SETTINGS, year: 2027, month: 2 }

describe('rateAt', () => {
  const rates = [rate('d1', '2027-01-01', 90), rate('d1', '2027-02-15', 95), rate('d2', '2020-01-01', 50)]
  it('prend le tarif au valid_from le plus récent ≤ date', () => {
    expect(rateAt(rates, 'd1', '2027-02-14')).toBe(90)
    expect(rateAt(rates, 'd1', '2027-02-15')).toBe(95)
    expect(rateAt(rates, 'd1', '2030-01-01')).toBe(95)
  })
  it('null avant le premier tarif ou sans tarif', () => {
    expect(rateAt(rates, 'd1', '2026-12-31')).toBeNull()
    expect(rateAt(rates, 'd3', '2027-02-01')).toBeNull()
  })
})

describe('monthPayroll', () => {
  it('nuits à la durée réelle : vendredi 13 h, dimanche 11 h, mardi 12 h, jours 12 h', () => {
    const p = monthPayroll({
      ...base,
      assignments: [
        shift('2027-02-02', 'N1', 'd1'), shift('2027-02-05', 'N1', 'd1'), shift('2027-02-07', 'N2', 'd1'),
        shift('2027-02-06', 'J2', 'd1'),
      ],
      rates: [rate('d1', '2027-01-01', 100)],
    })
    expect(p.rows[0].hours).toBe(12 + 13 + 11 + 12)
    expect(p.rows[0].amount).toBe(48 * 100)
  })

  it('compte 12 h, 9 h (X) et la durée réelle de la nuit', () => {
    const p = monthPayroll({
      ...base,
      assignments: [shift('2027-02-01', 'J1', 'd1'), shift('2027-02-02', 'J3', 'd1'), shift('2027-02-06', 'N1', 'd1')],
      rates: [rate('d1', '2027-01-01', 100)],
    })
    expect(p.rows).toEqual([
      { doctorId: 'd1', name: 'Martin', shifts: 3, hours: 33, given: 0, received: 0, rates: [100], amount: 3300, missingRate: false },
    ])
    expect(p.totals).toEqual({ shifts: 3, hours: 33, amount: 3300, missingRate: false })
  })

  it('utilise les heures modifiées des réglages', () => {
    const settings = { ...DEFAULT_SETTINGS, postHours: { ...DEFAULT_SETTINGS.postHours, J3: 8 } }
    const p = monthPayroll({
      ...base, settings,
      assignments: [shift('2027-02-02', 'J3', 'd1')],
      rates: [rate('d1', '2027-01-01', 10)],
    })
    expect(p.rows[0].hours).toBe(8)
    expect(p.rows[0].amount).toBe(80)
  })

  it('changement de tarif en cours de mois : chaque shift au tarif de son jour', () => {
    const p = monthPayroll({
      ...base,
      assignments: [shift('2027-02-14', 'J1', 'd1'), shift('2027-02-15', 'J1', 'd1'), shift('2027-02-20', 'J3', 'd1')],
      rates: [rate('d1', '2027-01-01', 90), rate('d1', '2027-02-15', 95)],
    })
    expect(p.rows[0].rates).toEqual([90, 95])
    expect(p.rows[0].amount).toBe(12 * 90 + 12 * 95 + 9 * 95)
  })

  it('tarif manquant : montant null, ligne et total signalés', () => {
    const p = monthPayroll({
      ...base,
      assignments: [shift('2027-02-01', 'J1', 'd1'), shift('2027-02-01', 'J2', 'd2')],
      rates: [rate('d1', '2027-01-01', 100)],
    })
    const alvarez = p.rows.find((r) => r.doctorId === 'd2')!
    expect(alvarez).toMatchObject({ amount: null, missingRate: true, rates: [] })
    expect(p.rows.find((r) => r.doctorId === 'd1')!.amount).toBe(1200)
    expect(p.totals).toEqual({ shifts: 2, hours: 24, amount: null, missingRate: true })
  })

  it('tarif seulement après le shift : manquant pour ce shift', () => {
    const p = monthPayroll({
      ...base,
      assignments: [shift('2027-02-01', 'J1', 'd1'), shift('2027-02-20', 'J1', 'd1')],
      rates: [rate('d1', '2027-02-10', 100)],
    })
    expect(p.rows[0]).toMatchObject({ amount: null, missingRate: true, rates: [100] })
  })

  it('inclut les médecins extérieurs, trie par nom et ignore les médecins sans shift', () => {
    const p = monthPayroll({
      ...base,
      assignments: [shift('2027-02-03', 'J1', 'd3'), shift('2027-02-04', 'J1', 'd1'), shift('2027-02-05', 'J1', 'd2')],
      rates: [rate('d1', '2027-01-01', 1), rate('d2', '2027-01-01', 1), rate('d3', '2027-01-01', 1)],
    })
    expect(p.rows.map((r) => r.name)).toEqual(['Alvarez', 'Martin', 'Zimmer (ext.)'])
    expect(monthPayroll({ ...base, assignments: [], rates: [] }).rows).toEqual([])
    expect(monthPayroll({ ...base, assignments: [], rates: [] }).totals).toEqual({ shifts: 0, hours: 0, amount: 0, missingRate: false })
  })

  it('ignore les autres mois et les postes vides', () => {
    const p = monthPayroll({
      ...base,
      assignments: [shift('2027-01-31', 'J1', 'd1'), shift('2027-03-01', 'J1', 'd1'), shift('2027-02-10', 'J1', null)],
      rates: [rate('d1', '2027-01-01', 100)],
    })
    expect(p.rows).toEqual([])
  })

  it('arrondit le montant au centime', () => {
    const p = monthPayroll({
      ...base,
      assignments: [shift('2027-02-01', 'J1', 'd1')],
      rates: [rate('d1', '2027-01-01', 33.33)],
    })
    expect(p.rows[0].amount).toBe(399.96)
  })
})

describe('monthPayroll : dons d\'heures', () => {
  const gift = (date: string, post: PostCode, giverId: string, receiverId: string, hours: number, status: HourGift['status'] = 'acceptee'): HourGift => ({
    id: `g${n++}`, assignmentId: 'a', date, post, giverId, receiverId, hours, status, createdAt: '', decidedAt: null,
  })

  it('donneur −h à son tarif, receveur +h à son propre tarif (celui du jour du shift)', () => {
    const p = monthPayroll({
      ...base,
      assignments: [shift('2027-02-14', 'J1', 'd1'), shift('2027-02-16', 'J2', 'd2')],
      rates: [rate('d1', '2027-01-01', 100), rate('d2', '2027-01-01', 50), rate('d2', '2027-02-15', 60)],
      gifts: [gift('2027-02-16', 'J2', 'd2', 'd1', 2), gift('2027-02-14', 'J1', 'd1', 'd2', 1.5)],
    })
    const martin = p.rows.find((r) => r.doctorId === 'd1')!
    const alvarez = p.rows.find((r) => r.doctorId === 'd2')!
    // Martin : 12 h − 1,5 h donnée au tarif 100, + 2 h reçues (shift du 16) au tarif 100.
    expect(martin).toMatchObject({ shifts: 1, hours: 12 - 1.5 + 2, given: 1.5, received: 2, amount: (12 - 1.5 + 2) * 100 })
    // Alvarez : 12 h au tarif du 16 (60) − 2 h données à 60, + 1,5 h reçues le 14 au tarif 50 (tarif du jour du shift).
    expect(alvarez).toMatchObject({ shifts: 1, hours: 12 - 2 + 1.5, given: 2, received: 1.5, amount: 12 * 60 - 2 * 60 + 1.5 * 50 })
    expect(p.totals.hours).toBe(24)
    expect(p.totals.shifts).toBe(2)
    expect(p.giftHours).toBe(3.5)
  })

  it('un receveur sans shift ce mois-là a une ligne ; sans tarif, le montant est manquant', () => {
    const p = monthPayroll({
      ...base,
      assignments: [shift('2027-02-14', 'J1', 'd1')],
      rates: [rate('d1', '2027-01-01', 100), rate('d2', '2027-03-01', 80)],
      gifts: [gift('2027-02-14', 'J1', 'd1', 'd2', 2)],
    })
    expect(p.rows.find((r) => r.doctorId === 'd1')).toMatchObject({ hours: 10, amount: 1000 })
    expect(p.rows.find((r) => r.doctorId === 'd2')).toMatchObject({ shifts: 0, hours: 2, amount: null, missingRate: true })
    expect(p.totals.amount).toBeNull()
  })

  it('ignore les dons non acceptés et ceux des autres mois ; détail trié par date', () => {
    const p = monthPayroll({
      ...base,
      assignments: [shift('2027-02-14', 'J1', 'd1'), shift('2027-02-03', 'N1', 'd1')],
      rates: [rate('d1', '2027-01-01', 100), rate('d2', '2027-01-01', 100)],
      gifts: [
        gift('2027-02-14', 'J1', 'd1', 'd2', 1, 'en_attente'),
        gift('2027-02-14', 'J1', 'd1', 'd2', 1, 'refusee'),
        gift('2027-02-14', 'J1', 'd1', 'd2', 1, 'annulee'),
        gift('2027-01-31', 'N1', 'd1', 'd2', 1),
        gift('2027-02-14', 'J1', 'd1', 'd2', 0.5),
        gift('2027-02-03', 'N1', 'd1', 'd2', 3),
      ],
    })
    expect(p.gifts).toEqual([
      { date: '2027-02-03', post: 'N1', from: 'Martin', to: 'Alvarez', hours: 3 },
      { date: '2027-02-14', post: 'J1', from: 'Martin', to: 'Alvarez', hours: 0.5 },
    ])
    expect(p.giftHours).toBe(3.5)
    expect(p.rows.find((r) => r.doctorId === 'd1')!.hours).toBe(24 - 3.5)
  })

  it('sans don : comme avant', () => {
    const p = monthPayroll({ ...base, assignments: [shift('2027-02-14', 'J1', 'd1')], rates: [rate('d1', '2027-01-01', 100)] })
    expect(p.gifts).toEqual([])
    expect(p.giftHours).toBe(0)
  })
})
