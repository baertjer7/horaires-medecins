import type { GiftStatus, HourGift } from '../../domain/gifts'
import type { IsoDate, PostCode } from '../../domain/types'
import { LocalizedError } from '../../i18n'
import type { MessageKey } from '../../i18n'
import { supabase } from '../supabase'
import { exchangeErrorKey } from './exchanges'
import { fetchAllPages } from './paginate'

/**
 * Messages levés par les fonctions de dons d'heures (migration 0012) → clés du dictionnaire.
 * Les messages communs avec les échanges (shift passé, mois non publié, accès refusé…) passent par `exchangeErrorKey`.
 */
const GIFT_ERRORS: Record<string, MessageKey> = {
  'Nombre d’heures invalide': 'gifts.error.invalidHours',
  'Plus que la durée du shift': 'gifts.error.tooLong',
  'Vous ne pouvez pas vous donner des heures à vous-même': 'gifts.error.self',
  'Médecin inconnu': 'exchanges.error.unknownDoctor',
  'Les médecins extérieurs ne participent pas aux dons d’heures': 'gifts.error.external',
  'Don inconnu': 'gifts.error.unknown',
  'Seul le receveur peut répondre': 'gifts.error.onlyReceiver',
  'Ce don n’est plus en attente': 'gifts.error.notPending',
  'Seul le donneur ou un admin peut annuler ce don': 'gifts.error.onlyGiver',
  'Seul un admin peut annuler un don accepté': 'gifts.error.onlyAdminAccepted',
  'Ce don n’est plus actif': 'gifts.error.notActive',
}

/** Clé du message à afficher pour une erreur des fonctions de dons d'heures. */
export function giftErrorKey(message: string | undefined | null): MessageKey {
  return message && Object.hasOwn(GIFT_ERRORS, message) ? GIFT_ERRORS[message] : exchangeErrorKey(message)
}

async function call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new LocalizedError(giftErrorKey(error.message))
  return data as T
}

export function createHourGift(r: { assignmentId: string; receiverId: string; hours: number }): Promise<string> {
  return call('create_hour_gift', { p_assignment_id: r.assignmentId, p_receiver_id: r.receiverId, p_hours: r.hours })
}

export function respondHourGift(giftId: string, accept: boolean): Promise<void> {
  return call('respond_hour_gift', { p_gift_id: giftId, p_accept: accept })
}

/** Le donneur retire un don en attente ; un admin annule un don en attente ou accepté. */
export function cancelHourGift(giftId: string): Promise<void> {
  return call('cancel_hour_gift', { p_gift_id: giftId })
}

interface GiftRow {
  id: string
  assignment_id: string
  date: string
  post: PostCode
  giver_id: string
  receiver_id: string
  hours: number | string
  status: GiftStatus
  created_at: string
  decided_at: string | null
}

const COLUMNS = 'id, assignment_id, date, post, giver_id, receiver_id, hours, status, created_at, decided_at'

function toGift(r: GiftRow): HourGift {
  return {
    id: r.id,
    assignmentId: r.assignment_id,
    date: r.date,
    post: r.post,
    giverId: r.giver_id,
    receiverId: r.receiver_id,
    hours: Number(r.hours),
    status: r.status,
    createdAt: r.created_at,
    decidedAt: r.decided_at,
  }
}

/** Dons visibles (RLS) : les siens pour un médecin, tous pour un admin ; plus récents d'abord. */
export async function listGifts(): Promise<HourGift[]> {
  const rows = await fetchAllPages<GiftRow>((from, to) =>
    supabase.from('hour_gifts').select(COLUMNS).order('created_at', { ascending: false }).order('id').range(from, to),
  )
  return rows.map(toGift)
}

/** Dons acceptés dont le shift tombe entre ces deux dates (incluses) ; RLS comme `listGifts`. */
export async function listAcceptedGifts(from: IsoDate, to: IsoDate): Promise<HourGift[]> {
  const rows = await fetchAllPages<GiftRow>((start, end) =>
    supabase
      .from('hour_gifts')
      .select(COLUMNS)
      .eq('status', 'acceptee')
      .gte('date', from)
      .lte('date', to)
      .order('date')
      .order('id')
      .range(start, end),
  )
  return rows.map(toGift)
}
