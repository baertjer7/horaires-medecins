import type { Desideratum, IsoDate, LeaveRequest, Part, SchoolHoliday } from '../../domain/types'
import { LocalizedError } from '../../i18n'
import { supabase } from '../supabase'
import { fetchAllPages } from './paginate'

export type CampaignKind = 'conges' | 'desiderata'
export type CampaignStatus = 'ouverte' | 'verrouillee'

export interface Campaign {
  id: string
  kind: CampaignKind
  /** Premier jour du premier mois couvert. */
  firstMonth: IsoDate
  /** Premier jour du dernier mois couvert. */
  lastMonth: IsoDate
  deadline: IsoDate | null
  status: CampaignStatus
}

/** Demande de congé avec le commentaire de l'admin (lisible par son auteur et les admins). */
export type LeaveRequestDetail = LeaveRequest & { adminComment: string | null }

// ─────────────────────────────────────────────────────────────── Conversions

interface LeaveRow {
  id: string
  doctor_id: string
  start_date: string
  end_date: string
  status: LeaveRequest['status']
  admin_comment: string | null
  last_minute: boolean
}

interface DesideratumRow {
  doctor_id: string
  date: string
  part: Part
  campaign_id: string | null
  last_minute: boolean
}

interface CampaignRow {
  id: string
  kind: CampaignKind
  first_month: string
  last_month: string
  deadline: string | null
  status: CampaignStatus
}

const LEAVE_COLUMNS = 'id, doctor_id, start_date, end_date, status, admin_comment, last_minute'

const toLeave = (r: LeaveRow): LeaveRequestDetail => ({
  id: r.id,
  doctorId: r.doctor_id,
  startDate: r.start_date,
  endDate: r.end_date,
  status: r.status,
  adminComment: r.admin_comment,
  lastMinute: r.last_minute,
})

const toDesideratum = (r: DesideratumRow): Desideratum => ({
  doctorId: r.doctor_id,
  date: r.date,
  part: r.part,
  campaignId: r.campaign_id,
  lastMinute: r.last_minute,
})

const toCampaign = (r: CampaignRow): Campaign => ({
  id: r.id,
  kind: r.kind,
  firstMonth: r.first_month,
  lastMonth: r.last_month,
  deadline: r.deadline,
  status: r.status,
})

const monthStart = (date: IsoDate): IsoDate => `${date.slice(0, 7)}-01`

/** La campagne couvre-t-elle le mois de cette date ? */
export function campaignCovers(c: Campaign, date: IsoDate): boolean {
  const m = monthStart(date)
  return c.firstMonth <= m && m <= c.lastMonth
}

/** Chaque mois de `start` à `end` est-il couvert par une campagne ouverte de ce type ? */
export function campaignsCoverRange(campaigns: Campaign[], kind: CampaignKind, start: IsoDate, end: IsoDate): boolean {
  const open = campaigns.filter((c) => c.kind === kind && c.status === 'ouverte')
  for (let m = monthStart(start); m <= end; m = nextMonthStart(m)) {
    if (!open.some((c) => c.firstMonth <= m && m <= c.lastMonth)) return false
  }
  return true
}

function nextMonthStart(month: IsoDate): IsoDate {
  const [y, m] = month.split('-').map(Number)
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`
}

async function currentDoctorId(): Promise<string> {
  const { data, error } = await supabase.rpc('current_doctor_id')
  if (error) throw error
  if (!data) throw new Error('Médecin inconnu')
  return data as string
}

async function openCampaignFor(kind: CampaignKind, date: IsoDate): Promise<Campaign | null> {
  const campaigns = await listCampaigns()
  return campaigns.find((c) => c.kind === kind && c.status === 'ouverte' && campaignCovers(c, date)) ?? null
}

// ─────────────────────────────────────────────────────────────── Congés

/** Congés validés (de tous) qui touchent la période du `from` au `to` inclus. */
export async function getValidatedLeaves(from: IsoDate, to: IsoDate): Promise<LeaveRequest[]> {
  const rows = await fetchAllPages<LeaveRow>((start, end) =>
    supabase
      .from('leave_requests')
      .select(LEAVE_COLUMNS)
      .eq('status', 'valide')
      .lte('start_date', to)
      .gte('end_date', from)
      .order('start_date')
      .order('id')
      .range(start, end),
  )
  return rows.map(toLeave)
}

/** Toutes mes demandes (tous statuts). */
export async function getMyLeaves(): Promise<LeaveRequestDetail[]> {
  const me = await currentDoctorId()
  const rows = await fetchAllPages<LeaveRow>((start, end) =>
    supabase
      .from('leave_requests')
      .select(LEAVE_COLUMNS)
      .eq('doctor_id', me)
      .order('start_date')
      .order('id')
      .range(start, end),
  )
  return rows.map(toLeave)
}

/** Toutes les demandes qui touchent la période (admins ; la RLS limite les autres). */
export async function getAllLeaves(from: IsoDate, to: IsoDate): Promise<LeaveRequestDetail[]> {
  const rows = await fetchAllPages<LeaveRow>((start, end) =>
    supabase
      .from('leave_requests')
      .select(LEAVE_COLUMNS)
      .lte('start_date', to)
      .gte('end_date', from)
      .order('start_date')
      .order('id')
      .range(start, end),
  )
  return rows.map(toLeave)
}

/**
 * Demande un congé. Pendant une campagne de congés ouverte qui couvre le début, la demande s'y
 * rattache ; sinon `campaign_id` reste vide et la base la marque « dernière minute » (début à venir).
 */
export async function requestLeave(start: IsoDate, end: IsoDate): Promise<void> {
  const [me, campaigns] = await Promise.all([currentDoctorId(), listCampaigns()])
  // Rattachée à une campagne seulement si elle couvre toutes les dates ; sinon dernière minute.
  const campaign = campaignsCoverRange(campaigns, 'conges', start, end)
    ? campaigns.find((c) => c.kind === 'conges' && c.status === 'ouverte' && campaignCovers(c, start))
    : undefined
  const { error } = await supabase.from('leave_requests').insert({
    doctor_id: me,
    campaign_id: campaign?.id ?? null,
    start_date: start,
    end_date: end,
  })
  if (error) throw error
}

/** Début du refus de `withdraw_leave_request` (migration 0006). */
const NOT_WITHDRAWABLE = 'Cette demande ne peut pas être retirée'

/**
 * Retire sa propre demande en attente pendant la campagne ouverte : rien n'est supprimé,
 * le statut passe à « annule » (fonction en base, seule voie de retrait d'un médecin).
 */
export async function cancelLeaveRequest(id: string): Promise<void> {
  const { error } = await supabase.rpc('withdraw_leave_request', { p_request_id: id })
  if (error) {
    // Refus métier de la fonction (migration 0006) : traduit côté client.
    if (error.message?.startsWith(NOT_WITHDRAWABLE)) throw new LocalizedError('leave.notWithdrawable')
    throw error
  }
}

/** Décision d'un admin ; l'auteur et l'heure de la décision sont posés par la base. */
export async function decideLeave(id: string, status: 'valide' | 'refuse', comment?: string): Promise<void> {
  const { error } = await supabase
    .from('leave_requests')
    .update({ status, admin_comment: comment?.trim() || null })
    .eq('id', id)
  if (error) throw error
}

/** Annulation d'un congé par un admin : rien n'est supprimé, le statut passe à « annule ». */
export async function adminCancelLeave(id: string): Promise<void> {
  const { error } = await supabase.from('leave_requests').update({ status: 'annule' }).eq('id', id)
  if (error) throw error
}

/** Encodage direct d'un congé validé par un admin, hors campagne. */
export async function adminSetLeave(doctorId: string, start: IsoDate, end: IsoDate): Promise<void> {
  const { error } = await supabase
    .from('leave_requests')
    .insert({ doctor_id: doctorId, start_date: start, end_date: end, status: 'valide' })
  if (error) throw error
}

// ─────────────────────────────────────────────────────────────── Desiderata

export async function getMyDesiderata(from: IsoDate, to: IsoDate): Promise<Desideratum[]> {
  const me = await currentDoctorId()
  const rows = await fetchAllPages<DesideratumRow>((start, end) =>
    supabase
      .from('desiderata')
      .select('doctor_id, date, part, campaign_id, last_minute')
      .eq('doctor_id', me)
      .gte('date', from)
      .lte('date', to)
      .order('id')
      .range(start, end),
  )
  return rows.map(toDesideratum)
}

/** Desiderata de tous (admins ; la RLS ne montre aux autres que les leurs). */
export async function getAllDesiderata(from: IsoDate, to: IsoDate): Promise<Desideratum[]> {
  const rows = await fetchAllPages<DesideratumRow>((start, end) =>
    supabase
      .from('desiderata')
      .select('doctor_id, date, part, campaign_id, last_minute')
      .gte('date', from)
      .lte('date', to)
      .order('id')
      .range(start, end),
  )
  return rows.map(toDesideratum)
}

/**
 * Pose ou retire son desideratum (date, partie). Sans campagne de desiderata ouverte qui couvre
 * la date, il est posé hors campagne (`campaign_id` vide) et la base le marque « dernière minute ».
 * Renvoie `true` s'il est maintenant posé.
 */
export async function toggleDesideratum(date: IsoDate, part: Part): Promise<boolean> {
  const me = await currentDoctorId()
  const { data, error } = await supabase
    .from('desiderata')
    .select('id')
    .eq('doctor_id', me)
    .eq('date', date)
    .eq('part', part)
    .maybeSingle()
  if (error) throw error
  if (data) {
    const { data: deleted, error: delError } = await supabase
      .from('desiderata')
      .delete()
      .eq('id', (data as { id: string }).id)
      .select('id')
    if (delError) throw delError
    // La RLS refuse sans erreur (campagne clôturée) : aucune ligne supprimée.
    if (!deleted || deleted.length === 0) throw new LocalizedError('leave.desiderataNotRemovable')
    return false
  }
  const campaign = await openCampaignFor('desiderata', date)
  const { error: insError } = await supabase
    .from('desiderata')
    .insert({ doctor_id: me, campaign_id: campaign?.id ?? null, date, part })
  // Limite mensuelle, vérifiée en base (migration 0014).
  if (insError?.message?.startsWith('Maximum 10 desiderata')) throw new LocalizedError('leave.desiderataMax')
  if (insError) throw insError
  return true
}

// ─────────────────────────────────────────────────────────────── Campagnes

export async function listCampaigns(): Promise<Campaign[]> {
  const { data, error } = await supabase
    .from('campaigns')
    .select('id, kind, first_month, last_month, deadline, status')
    .order('first_month', { ascending: false })
  if (error) throw error
  return (data as CampaignRow[]).map(toCampaign)
}

export async function createCampaign(c: {
  kind: CampaignKind
  firstMonth: IsoDate
  lastMonth: IsoDate
  deadline: IsoDate | null
}): Promise<void> {
  const { error } = await supabase.from('campaigns').insert({
    kind: c.kind,
    first_month: monthStart(c.firstMonth),
    last_month: monthStart(c.lastMonth),
    deadline: c.deadline || null,
  })
  if (error) throw error
}

export async function setCampaignStatus(id: string, status: CampaignStatus): Promise<void> {
  const { error } = await supabase.from('campaigns').update({ status }).eq('id', id)
  if (error) throw error
}

// ─────────────────────────────────────────────────────────────── Vacances scolaires

export async function getSchoolHolidays(): Promise<SchoolHoliday[]> {
  const { data, error } = await supabase
    .from('school_holidays')
    .select('label, start_date, end_date')
    .order('start_date')
  if (error) throw error
  return (data as { label: string; start_date: string; end_date: string }[]).map((r) => ({
    label: r.label,
    startDate: r.start_date,
    endDate: r.end_date,
  }))
}

/** Vacances scolaires avec leur identifiant, pour l'écran Réglages. */
export interface SchoolHolidayRow extends SchoolHoliday {
  id: string
}

export type SchoolHolidayInput = SchoolHoliday

export async function getSchoolHolidayRows(): Promise<SchoolHolidayRow[]> {
  const { data, error } = await supabase
    .from('school_holidays')
    .select('id, label, start_date, end_date')
    .order('start_date')
  if (error) throw error
  return (data as { id: string; label: string; start_date: string; end_date: string }[]).map((r) => ({
    id: r.id,
    label: r.label,
    startDate: r.start_date,
    endDate: r.end_date,
  }))
}

const holidayColumns = (h: SchoolHolidayInput) => ({
  label: h.label,
  start_date: h.startDate,
  end_date: h.endDate,
})

export async function createSchoolHoliday(h: SchoolHolidayInput): Promise<void> {
  const { error } = await supabase.from('school_holidays').insert(holidayColumns(h))
  if (error) throw error
}

export async function updateSchoolHoliday(id: string, h: SchoolHolidayInput): Promise<void> {
  const { error } = await supabase.from('school_holidays').update(holidayColumns(h)).eq('id', id)
  if (error) throw error
}

export async function deleteSchoolHoliday(id: string): Promise<void> {
  const { error } = await supabase.from('school_holidays').delete().eq('id', id)
  if (error) throw error
}
