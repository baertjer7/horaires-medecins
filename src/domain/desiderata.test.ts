import { describe, expect, it } from 'vitest'
import {
  avoidByDate, campaignRespect, campaignRespondents, desideratumShifts, isDesideratumRespected,
} from './desiderata'
import type { Assignment, Desideratum, Doctor } from './types'

const doc = (id: string, over: Partial<Doctor> = {}): Doctor => ({
  id, displayName: id, shortName: id, color: '1', role: 'utilisateur', isExternal: false, isOccasional: false,
  hasLogin: true, fixedDays: false, startDate: '2020-01-01', endDate: null, ...over,
})
const des = (doctorId: string, date: string, part: 'jour' | 'nuit', over: Partial<Desideratum> = {}): Desideratum => ({
  doctorId, date, part, campaignId: 'c1', lastMinute: false, ...over,
})
let n = 0
const as = (date: string, post: Assignment['post'], doctorId: string | null): Assignment => ({ id: `a${++n}`, date, post, doctorId })

describe('avoidByDate', () => {
  it('regroupe par date et par médecin : jour, nuit, ou les deux (part nulle) ; campagne et dernière minute ensemble', () => {
    const map = avoidByDate([
      des('b', '2027-01-05', 'nuit'),
      des('a', '2027-01-05', 'jour'),
      des('a', '2027-01-05', 'nuit', { campaignId: null, lastMinute: true }),
      des('c', '2027-01-06', 'jour'),
      des('c', '2027-01-06', 'jour', { lastMinute: true }), // doublon : une seule part
    ])
    expect(map.get('2027-01-05')).toEqual([{ doctorId: 'a', part: null }, { doctorId: 'b', part: 'nuit' }])
    expect(map.get('2027-01-06')).toEqual([{ doctorId: 'c', part: 'jour' }])
    expect(map.has('2027-01-07')).toBe(false)
  })
})

describe('desiderata respecté', () => {
  const list = [
    as('2027-01-05', 'J1', 'a'), as('2027-01-05', 'N2', 'b'), as('2027-01-05', 'N1', null), as('2027-01-06', 'J3', 'a'),
  ]
  it('non respecté seulement si le médecin tient un shift de cette partie ce jour-là', () => {
    expect(isDesideratumRespected(des('a', '2027-01-05', 'jour'), list)).toBe(false)
    expect(isDesideratumRespected(des('a', '2027-01-05', 'nuit'), list)).toBe(true) // son shift est de jour
    expect(isDesideratumRespected(des('b', '2027-01-05', 'nuit'), list)).toBe(false)
    expect(isDesideratumRespected(des('b', '2027-01-05', 'jour'), list)).toBe(true)
    expect(isDesideratumRespected(des('a', '2027-01-06', 'jour'), list)).toBe(false) // J3 est de jour
    expect(isDesideratumRespected(des('a', '2027-01-07', 'jour'), list)).toBe(true) // aucun shift ce jour
  })
  it('les shifts tenus dans la partie sont listés', () => {
    expect(desideratumShifts(des('a', '2027-01-05', 'jour'), list).map((x) => x.post)).toEqual(['J1'])
    expect(desideratumShifts(des('a', '2027-01-05', 'nuit'), list)).toEqual([])
  })
})

describe('campaignRespondents : qui a répondu', () => {
  const campaign = { id: 'c1', firstMonth: '2027-02-01', lastMonth: '2027-03-01' }
  const doctors = [
    doc('a'), doc('b'), doc('c'),
    doc('occ', { isOccasional: true }), // occasionnel avec login : hors staff
    doc('ext', { isExternal: true, hasLogin: false }),
    doc('nologin', { hasLogin: false }),
    doc('parti', { endDate: '2027-01-31' }), // parti avant la campagne
    doc('futur', { startDate: '2027-04-01' }), // arrive après
    doc('enCours', { startDate: '2027-03-15' }), // arrive pendant le dernier mois : concerné
    doc('part', { endDate: '2027-02-01' }), // part le premier jour du premier mois : concerné
  ]
  it('staff avec login actif pendant les mois de la campagne ; répondu = au moins un desiderata de CETTE campagne', () => {
    const r = campaignRespondents(campaign, doctors, [
      des('a', '2027-02-10', 'jour'),
      des('a', '2027-02-11', 'nuit'),
      des('b', '2027-02-10', 'jour', { campaignId: 'autre' }), // autre campagne : ne compte pas
      des('c', '2027-02-10', 'jour', { campaignId: null, lastMinute: true }), // dernière minute : ne compte pas
      des('occ', '2027-02-10', 'jour'), // hors staff : ne compte pas
    ])
    expect(r.total).toBe(5) // a, b, c, enCours, part
    expect(r.answered).toBe(1)
    expect(r.missing.map((d) => d.id)).toEqual(['b', 'c', 'enCours', 'part'])
  })
  it('noms manquants par ordre alphabétique', () => {
    const r = campaignRespondents(campaign, [doc('z', { shortName: 'Zoé' }), doc('a', { shortName: 'Alba' })], [])
    expect(r.missing.map((d) => d.shortName)).toEqual(['Alba', 'Zoé'])
  })
})

describe('campaignRespect : desiderata respectés dans le planning', () => {
  const published = new Set(['2027-02'])
  const list = [as('2027-02-03', 'N1', 'a'), as('2027-02-04', 'J2', 'b'), as('2027-03-03', 'J1', 'a')]
  const desiderata = [
    des('a', '2027-02-03', 'nuit'), // non respecté
    des('a', '2027-02-03', 'jour'), // respecté
    des('b', '2027-02-04', 'nuit'), // respecté
    des('a', '2027-03-03', 'jour'), // mois non publié : ignoré
    des('b', '2027-02-04', 'jour', { campaignId: 'autre' }), // autre campagne : ignoré
  ]
  it('ne compte que les mois publiés ou clôturés et la campagne donnée ; liste les non respectés par date', () => {
    const r = campaignRespect('c1', desiderata, list, published)
    expect(r.total).toBe(3)
    expect(r.respected).toBe(2)
    expect(r.missed).toEqual([{ doctorId: 'a', date: '2027-02-03', part: 'nuit', posts: ['N1'] }])
  })
  it('rien de publié : 0 sur 0', () => {
    expect(campaignRespect('c1', desiderata, list, new Set())).toEqual({ total: 0, respected: 0, missed: [] })
  })
})
