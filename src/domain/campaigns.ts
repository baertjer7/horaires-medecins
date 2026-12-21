import type { IsoDate } from './types'

/** Ce qu'il faut d'une campagne pour en déduire « à l'avance », « en campagne » ou « dernière minute ». */
export interface CampaignLike {
  kind: 'conges' | 'desiderata'
  firstMonth: IsoDate
  lastMonth: IsoDate
  deadline: IsoDate | null
  status: 'ouverte' | 'verrouillee'
}

/**
 * État d'un mois pour un type de demande. Même règle qu'en base (migration 0013) :
 * `active` : campagne ouverte, date limite pas passée (jour compris) ; `ended` : campagne verrouillée ou date limite
 * passée ; `current` : mois en cours ou passé, sans campagne ; `ahead` : mois à venir, sans campagne.
 */
export type MonthState = 'active' | 'ended' | 'current' | 'ahead'

const monthStart = (date: IsoDate): IsoDate => `${date.slice(0, 7)}-01`

function monthsOf(start: IsoDate, end: IsoDate): IsoDate[] {
  const out: IsoDate[] = []
  let [y, m] = start.split('-').map(Number)
  for (;;) {
    const month = `${y}-${String(m).padStart(2, '0')}-01`
    if (month > end) return out
    out.push(month)
    if (m === 12) [y, m] = [y + 1, 1]
    else m += 1
  }
}

/** Campagne en cours : ouverte, et date limite pas encore passée. */
export const isActiveCampaign = (c: CampaignLike, today: IsoDate) =>
  c.status === 'ouverte' && (c.deadline === null || c.deadline >= today)

export function monthState(campaigns: CampaignLike[], kind: CampaignLike['kind'], date: IsoDate, today: IsoDate): MonthState {
  const month = monthStart(date)
  const here = campaigns.filter((c) => c.kind === kind && c.firstMonth <= month && month <= c.lastMonth)
  if (here.some((c) => isActiveCampaign(c, today))) return 'active'
  if (here.length > 0) return 'ended'
  return month <= monthStart(today) ? 'current' : 'ahead'
}

const statesOf = (campaigns: CampaignLike[], kind: CampaignLike['kind'], start: IsoDate, end: IsoDate, today: IsoDate) =>
  monthsOf(start, end).map((m) => monthState(campaigns, kind, m, today))

/** « Dernière minute » : au moins un mois dont la campagne est finie, ou le mois en cours sans campagne. */
export const isLastMinute = (campaigns: CampaignLike[], kind: CampaignLike['kind'], start: IsoDate, end: IsoDate, today: IsoDate) =>
  statesOf(campaigns, kind, start, end, today).some((s) => s === 'ended' || s === 'current')

/** Un mois au moins a une campagne finie (la demande est alors figée, sauf dernière minute). */
export const touchesEndedCampaign = (campaigns: CampaignLike[], kind: CampaignLike['kind'], start: IsoDate, end: IsoDate, today: IsoDate) =>
  statesOf(campaigns, kind, start, end, today).includes('ended')

/**
 * Un congé ne se décide pas avant la fin de sa campagne. `null` : décision possible. Sinon, ce qu'on attend :
 * la campagne en cours (avec sa date limite éventuelle), ou une campagne pas encore ouverte.
 */
export function decisionWait(
  campaigns: CampaignLike[],
  start: IsoDate,
  end: IsoDate,
  today: IsoDate,
): { until: 'active'; deadline: IsoDate | null } | { until: 'campaign' } | null {
  const months = monthsOf(start, end)
  const active = campaigns.filter(
    (c) => c.kind === 'conges' && isActiveCampaign(c, today) && months.some((m) => c.firstMonth <= m && m <= c.lastMonth),
  )
  if (active.length > 0) {
    const deadlines = active.map((c) => c.deadline)
    return { until: 'active', deadline: deadlines.includes(null) ? null : (deadlines as IsoDate[]).sort().at(-1)! }
  }
  return isLastMinute(campaigns, 'conges', start, end, today) ? null : { until: 'campaign' }
}

/** Premier mois à montrer : le plus proche mois, en cours ou à venir, d'une campagne en cours ; `null` s'il n'y en a pas. */
export function firstCampaignMonth(campaigns: CampaignLike[], today: IsoDate): IsoDate | null {
  const now = monthStart(today)
  return (
    campaigns
      .filter((c) => isActiveCampaign(c, today) && c.lastMonth >= now)
      .map((c) => (c.firstMonth < now ? now : c.firstMonth))
      .sort()[0] ?? null
  )
}
