import { todayIso } from '../../domain/doctors'
import type { IsoDate, PostCode } from '../../domain/types'
import { LocalizedError } from '../../i18n'
import type { MessageKey } from '../../i18n'
import { supabase } from '../supabase'
import { fetchAllPages } from './paginate'

export type ExchangeKind = 'echange' | 'cession'
export type ExchangeMode = 'cible' | 'cantonade'
export type ExchangeStatus = 'ouverte' | 'conclue' | 'refusee' | 'retiree' | 'caduque' | 'annulee'
export type OfferStatus = 'proposee' | 'retenue' | 'ecartee' | 'retiree'

/** Un poste tel que l'interface l'affiche. */
export interface PostRef {
  id: string
  date: IsoDate
  post: PostCode
}

export interface ExchangeOffer {
  id: string
  offererId: string
  /** `null` : poste non lisible (mois non publié). */
  offered: PostRef | null
  status: OfferStatus
}

export interface ExchangeRequest {
  id: string
  kind: ExchangeKind
  mode: ExchangeMode
  status: ExchangeStatus
  requesterId: string
  targetDoctorId: string | null
  takerId: string | null
  /** Poste du demandeur ; `null` s'il n'est pas lisible (mois en préparation, RLS). */
  post: PostRef | null
  /** Poste demandé en retour (échange ciblé). */
  targetPost: PostRef | null
  /** Poste donné en retour à la conclusion (échange). */
  takenPost: PostRef | null
  createdAt: string
  concludedAt: string | null
  offers: ExchangeOffer[]
}

// ─────────────────────────────────────────────────────────────── Erreurs

/**
 * Messages levés par les fonctions d'échange (migration 0002) → clés du dictionnaire.
 * Les codes stables (`caduque`…) et les messages français sont traduits côté client ;
 * un message inconnu (contrôle interne, panne) donne le message générique.
 */
const DB_ERRORS: Record<string, MessageKey> = {
  caduque: 'exchanges.error.caduque',
  deja_reprise: 'exchanges.error.dejaReprise',
  modifie_depuis: 'exchanges.error.modifieDepuis',
  offre_indisponible: 'exchanges.error.offreIndisponible',
  'Ce poste est déjà passé': 'exchanges.error.past',
  'Le mois de ce poste n’est pas publié': 'exchanges.error.notPublished',
  'Cette demande n’est plus ouverte': 'exchanges.error.notOpen',
  'Demande inconnue': 'exchanges.error.unknownRequest',
  'Les médecins extérieurs ne participent pas aux échanges': 'exchanges.error.external',
  'Accès refusé': 'exchanges.error.forbidden',
  'Vous ne pouvez pas vous solliciter vous-même': 'exchanges.error.self',
  'Médecin sollicité inconnu': 'exchanges.error.unknownDoctor',
  'Poste inconnu': 'exchanges.error.unknownPost',
  'Ce poste ne vous appartient pas': 'exchanges.error.notYourPost',
  'Ce poste n’appartient pas au médecin sollicité': 'exchanges.error.notTargetsPost',
  'Seul le médecin sollicité peut répondre': 'exchanges.error.onlyTarget',
  'Cette demande n’accepte pas d’offre': 'exchanges.error.noOffers',
  'Vous ne pouvez pas répondre à votre propre demande': 'exchanges.error.ownRequest',
  'Ce poste est déjà proposé pour cette demande': 'exchanges.error.alreadyOffered',
  'Offre inconnue': 'exchanges.error.unknownOffer',
  'Seul le demandeur peut choisir une offre': 'exchanges.error.onlyRequesterChooses',
  'Cette demande n’est pas une cession à la cantonade': 'exchanges.error.notOpenCession',
  'Vous ne pouvez pas reprendre votre propre poste': 'exchanges.error.ownPost',
  'Seul le demandeur peut retirer sa demande': 'exchanges.error.onlyRequesterWithdraws',
  'Réservé aux admins': 'exchanges.error.adminOnly',
  'Seul un échange conclu peut être annulé': 'exchanges.error.onlyConcluded',
}

/** Clé du message à afficher pour une erreur des fonctions d'échange. */
export function exchangeErrorKey(message: string | undefined | null): MessageKey {
  return message && Object.hasOwn(DB_ERRORS, message) ? DB_ERRORS[message] : 'exchanges.error.generic'
}

async function call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new LocalizedError(exchangeErrorKey(error.message))
  return data as T
}

// ─────────────────────────────────────────────────────────────── RPC

export interface NewExchangeRequest {
  assignmentId: string
  kind: ExchangeKind
  mode: ExchangeMode
  targetDoctorId?: string | null
  targetAssignmentId?: string | null
}

export function createExchangeRequest(r: NewExchangeRequest): Promise<string> {
  return call('create_exchange_request', {
    p_assignment_id: r.assignmentId,
    p_kind: r.kind,
    p_mode: r.mode,
    p_target_doctor_id: r.targetDoctorId ?? null,
    p_target_assignment_id: r.targetAssignmentId ?? null,
  })
}

export function respondExchangeRequest(requestId: string, accept: boolean): Promise<void> {
  return call('respond_exchange_request', { p_request_id: requestId, p_accept: accept })
}

export function offerOnRequest(requestId: string, offeredAssignmentId: string): Promise<string> {
  return call('offer_on_request', { p_request_id: requestId, p_offered_assignment_id: offeredAssignmentId })
}

export function chooseOffer(offerId: string): Promise<void> {
  return call('choose_offer', { p_offer_id: offerId })
}

export function takeCession(requestId: string): Promise<void> {
  return call('take_cession', { p_request_id: requestId })
}

export function withdrawExchangeRequest(requestId: string): Promise<void> {
  return call('withdraw_exchange_request', { p_request_id: requestId })
}

export function adminCancelExchange(requestId: string): Promise<void> {
  return call('admin_cancel_exchange', { p_request_id: requestId })
}

/** Garde de « Repasser en préparation » (admins). */
export function monthHasConcludedExchanges(year: number, month: number): Promise<boolean> {
  return call('month_has_concluded_exchanges', { p_year: year, p_month: month })
}

// ─────────────────────────────────────────────────────────────── Lectures

interface PostRow {
  id: string
  date: string
  post: PostCode
}

interface RequestRow {
  id: string
  kind: ExchangeKind
  mode: ExchangeMode
  status: ExchangeStatus
  requester_id: string
  target_doctor_id: string | null
  taker_id: string | null
  created_at: string
  concluded_at: string | null
  post: PostRow | null
  target_post: PostRow | null
  taken_post: PostRow | null
  offers: { id: string; offerer_id: string; status: OfferStatus; offered: PostRow | null }[] | null
}

// Plusieurs clés vers `assignments` : la colonne sert d'indice de jointure.
const REQUEST_COLUMNS = `id, kind, mode, status, requester_id, target_doctor_id, taker_id, created_at, concluded_at,
  post:assignments!assignment_id(id, date, post),
  target_post:assignments!target_assignment_id(id, date, post),
  taken_post:assignments!taken_assignment_id(id, date, post),
  offers:exchange_offers(id, offerer_id, status, offered:assignments!offered_assignment_id(id, date, post))`

const toPost = (r: PostRow | null): PostRef | null => (r ? { id: r.id, date: r.date, post: r.post } : null)

function toRequest(r: RequestRow): ExchangeRequest {
  return {
    id: r.id,
    kind: r.kind,
    mode: r.mode,
    status: r.status,
    requesterId: r.requester_id,
    targetDoctorId: r.target_doctor_id,
    takerId: r.taker_id,
    post: toPost(r.post),
    targetPost: toPost(r.target_post),
    takenPost: toPost(r.taken_post),
    createdAt: r.created_at,
    concludedAt: r.concluded_at,
    offers: (r.offers ?? []).map((o) => ({
      id: o.id,
      offererId: o.offerer_id,
      status: o.status,
      offered: toPost(o.offered),
    })),
  }
}

const monthKey = (date: IsoDate) => `${Number(date.slice(0, 4))}-${Number(date.slice(5, 7))}`

/** Clés « année-mois » des mois publiés. */
async function publishedMonths(): Promise<Set<string>> {
  const { data, error } = await supabase.from('months').select('year, month').eq('status', 'publie')
  if (error) throw error
  return new Set((data as { year: number; month: number }[]).map((m) => `${m.year}-${m.month}`))
}

/**
 * Une demande encore ouverte n'est montrée que si son poste est d'un mois publié
 * (un mois repassé en préparation ou clôturé la rend inopérante). Les demandes fermées restent.
 */
export function onlyPublished(requests: ExchangeRequest[], published: Set<string>): ExchangeRequest[] {
  return requests.filter((r) => r.status !== 'ouverte' || (r.post !== null && published.has(monthKey(r.post.date))))
}

const selectRequests = () => supabase.from('exchange_requests').select(REQUEST_COLUMNS)

async function toVisibleRequests(
  page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<ExchangeRequest[]> {
  const [rows, published] = await Promise.all([fetchAllPages<RequestRow>(page), publishedMonths()])
  return onlyPublished(rows.map(toRequest), published)
}

/** Demandes où le médecin est demandeur, sollicité ou preneur (plus récentes d'abord). */
export function listMyExchanges(doctorId: string): Promise<ExchangeRequest[]> {
  return toVisibleRequests((from, to) =>
    selectRequests()
      .or(`requester_id.eq.${doctorId},target_doctor_id.eq.${doctorId},taker_id.eq.${doctorId}`)
      .order('created_at', { ascending: false })
      .order('id')
      .range(from, to),
  )
}

/** Demandes ouvertes à la cantonade (échanges et cessions). */
export function listOpenBroadcasts(): Promise<ExchangeRequest[]> {
  return toVisibleRequests((from, to) =>
    selectRequests()
      .eq('status', 'ouverte')
      .eq('mode', 'cantonade')
      .order('created_at', { ascending: false })
      .order('id')
      .range(from, to),
  )
}

/** Échanges conclus, pour l'historique des admins. */
export function listConcludedExchanges(): Promise<ExchangeRequest[]> {
  return toVisibleRequests((from, to) =>
    selectRequests()
      .eq('status', 'conclue')
      .order('concluded_at', { ascending: false })
      .order('id')
      .range(from, to),
  )
}

/** Postes à venir d'un médecin dans les mois publiés (ceux qui peuvent s'échanger). */
export async function listUpcomingPosts(doctorId: string): Promise<PostRef[]> {
  const [rows, published] = await Promise.all([
    fetchAllPages<PostRow>((from, to) =>
      supabase
        .from('assignments')
        .select('id, date, post')
        .eq('doctor_id', doctorId)
        .gte('date', todayIso())
        .order('date')
        .order('post')
        .range(from, to),
    ),
    publishedMonths(),
  ])
  return rows.filter((p) => published.has(monthKey(p.date))).map((p) => toPost(p)!)
}
