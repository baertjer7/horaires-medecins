import { describe, expect, it } from 'vitest'
import { decisionWait, firstCampaignMonth, isLastMinute, monthState } from './campaigns'
import type { CampaignLike } from './campaigns'

const today = '2026-12-21'
const c = (over: Partial<CampaignLike> = {}): CampaignLike => ({
  kind: 'conges', firstMonth: '2027-05-01', lastMonth: '2027-06-01', deadline: '2027-02-15', status: 'ouverte', ...over,
})

describe('campagnes', () => {
  it('état d’un mois', () => {
    expect(monthState([], 'conges', '2027-05-10', today)).toBe('ahead')
    expect(monthState([], 'conges', '2026-12-31', today)).toBe('current')
    expect(monthState([c()], 'conges', '2027-05-10', today)).toBe('active')
    expect(monthState([c()], 'desiderata', '2027-05-10', today)).toBe('ahead')
    expect(monthState([c({ status: 'verrouillee' })], 'conges', '2027-06-30', today)).toBe('ended')
    expect(monthState([c({ deadline: today })], 'conges', '2027-05-10', today)).toBe('active')
    expect(monthState([c({ deadline: '2026-12-20' })], 'conges', '2027-05-10', today)).toBe('ended')
    expect(monthState([c({ status: 'verrouillee' }), c()], 'conges', '2027-05-10', today)).toBe('active')
  })

  it('dernière minute : un seul mois en retard suffit', () => {
    expect(isLastMinute([], 'conges', '2027-04-28', '2027-05-02', today)).toBe(false)
    expect(isLastMinute([], 'conges', '2026-12-28', '2027-01-02', today)).toBe(true)
    expect(isLastMinute([c({ status: 'verrouillee' })], 'conges', '2027-04-28', '2027-05-02', today)).toBe(true)
  })

  it('décision sur un congé : seulement après la fin de la campagne', () => {
    expect(decisionWait([], '2027-05-10', '2027-05-12', today)).toEqual({ until: 'campaign' })
    expect(decisionWait([c()], '2027-05-10', '2027-05-12', today)).toEqual({ until: 'active', deadline: '2027-02-15' })
    expect(decisionWait([c({ deadline: null })], '2027-05-10', '2027-05-12', today)).toEqual({ until: 'active', deadline: null })
    expect(decisionWait([c({ status: 'verrouillee' })], '2027-05-10', '2027-05-12', today)).toBeNull()
    expect(decisionWait([], '2026-12-28', '2026-12-29', today)).toBeNull()
  })

  it('premier mois de campagne à montrer', () => {
    expect(firstCampaignMonth([], today)).toBeNull()
    expect(firstCampaignMonth([c(), c({ kind: 'desiderata', firstMonth: '2027-04-01' })], today)).toBe('2027-04-01')
    expect(firstCampaignMonth([c({ firstMonth: '2026-10-01' })], today)).toBe('2026-12-01')
    expect(firstCampaignMonth([c({ firstMonth: '2026-05-01', lastMonth: '2026-05-01', deadline: null })], today)).toBeNull()
  })
})
