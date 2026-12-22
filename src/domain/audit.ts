import { postLabel, translate } from '../i18n'
import { fmtGiftHours, fmtRate } from './format'
import type { Lang, MessageKey, Params } from '../i18n'
import type { Doctor, PostCode } from './types'

/** Ligne du journal (table public.audit_log). */
export interface AuditEntry {
  id: number
  at: string
  actor: string | null
  /** Médecin auteur (survit à la suppression du login). */
  actorDoctorId: string | null
  tableName: string
  rowId: string | null
  action: 'INSERT' | 'UPDATE' | 'DELETE'
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
}

export interface AuditContext {
  /** Médecin par identifiant. */
  doctorsById: Map<string, Pick<Doctor, 'shortName'>>
}

/** Tables du journal, dans l'ordre de la liste de filtre. */
export const AUDIT_TABLES = [
  'assignments',
  'doctors',
  'months',
  'settings',
  'exchange_requests',
  'exchange_offers',
  'campaigns',
  'leave_requests',
  'desiderata',
  'school_holidays',
  'alert_dismissals',
  'doctor_rates',
  'hour_gifts',
] as const

const SETTING_KEYS = ['post_hours', 'coefficients', 'holiday_overrides', 'thresholds', 'stats_start'] as const
const DOCTOR_FIELDS = [
  'display_name',
  'short_name',
  'color',
  'email',
  'role',
  'is_external',
  'is_occasional',
  'fixed_days',
  'monthly_shifts',
  'start_date',
  'end_date',
  'user_id',
] as const
const STATUSES = [
  'preparation', 'publie', 'cloture', 'ouverte', 'verrouillee', 'conclue', 'refusee', 'retiree', 'caduque',
  'annulee', 'en_attente', 'valide', 'refuse', 'annule', 'proposee', 'retenue', 'ecartee', 'acceptee',
] as const
const ROLES = ['utilisateur', 'admin1', 'admin2'] as const

const includes = <T extends string>(list: readonly T[], v: unknown): v is T => list.includes(v as T)

/** Libellé d'une table du journal, dans la langue demandée. */
export function tableLabel(table: string, lang: Lang = 'fr'): string {
  return includes(AUDIT_TABLES, table) ? translate(lang, `audit.table.${table}`) : table
}

const pad = (n: number) => String(n).padStart(2, '0')

/** « 2026-03-14 » → « 14/03 » (jour/mois, comme dans le journal). */
export function shortDate(iso: unknown): string {
  return typeof iso === 'string' && iso.length >= 10 ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '?'
}

/** Horodatage affiché : « 12/03 14:05 » (heure locale). */
export function auditTimestamp(at: string): string {
  const d = new Date(at)
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Rend tel quel ce qui n'est pas dans la liste (valeur inattendue de la base). */
function pick<T extends string>(list: readonly T[], prefix: string, v: unknown, lang: Lang): string {
  return includes(list, v) ? translate(lang, `${prefix}.${v}` as MessageKey) : String(v)
}

const word = (v: unknown, lang: Lang) => pick(STATUSES, 'audit.status', v, lang)

/** Valeur lisible pour l’affichage d’un changement de champ. */
function fieldValue(field: string, v: unknown, lang: Lang): string {
  if (v === null || v === undefined || v === '') return '—'
  if (field === 'role') return pick(ROLES, 'role', v, lang)
  if (typeof v === 'boolean') return translate(lang, v ? 'audit.yes' : 'audit.no')
  return String(v)
}

/** « Alpha (admin 1) » : auteur d'une ligne du journal, retrouvé par médecin puis, à défaut, par compte. */
export function actorLabel(
  entry: Pick<AuditEntry, 'actor' | 'actorDoctorId'>,
  doctorsById: Map<string, Pick<Doctor, 'shortName' | 'role'>>,
  doctorsByUserId: Map<string, Pick<Doctor, 'shortName' | 'role'>>,
  lang: Lang = 'fr',
): string {
  const d =
    (entry.actorDoctorId ? doctorsById.get(entry.actorDoctorId) : undefined) ??
    (entry.actor ? doctorsByUserId.get(entry.actor) : undefined)
  if (d) return `${d.shortName} (${pick(ROLES, 'role', d.role, lang)})`
  return translate(lang, entry.actor || entry.actorDoctorId ? 'audit.actor.deleted' : 'audit.actor.system')
}

function changedFields(before: Record<string, unknown>, after: Record<string, unknown>) {
  return DOCTOR_FIELDS.filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]))
}

/**
 * Phrase lisible décrivant la modification, par table. Le journal stocké reste en français ;
 * `lang` ne sert qu'à l'affichage dans l'app.
 */
export function describeAudit(e: AuditEntry, ctx: AuditContext, lang: Lang = 'fr'): string {
  const t = (key: MessageKey, params?: Params) => translate(lang, key, params)
  const name = (id: unknown) =>
    typeof id === 'string' ? (ctx.doctorsById.get(id)?.shortName ?? t('audit.unknownDoctor')) : '—'
  const row = e.after ?? e.before ?? {}
  const before = e.before ?? {}
  const after = e.after ?? {}
  const change = (): Params => ({ from: word(before.status, lang), to: word(after.status, lang) })

  switch (e.tableName) {
    case 'assignments': {
      const from = before.doctor_id == null ? '—' : name(before.doctor_id)
      const to = after.doctor_id == null ? '—' : name(after.doctor_id)
      const post = includes(['J1', 'J2', 'J3', 'N1', 'N2'] as const, row.post)
        ? postLabel(row.post as PostCode, lang)
        : String(row.post)
      return t('audit.assignment', { date: shortDate(row.date), post, from, to })
    }
    case 'doctors': {
      const who = String(row.short_name ?? '')
      if (e.action === 'INSERT') return t('audit.doctor.added', { who })
      if (e.action === 'DELETE') return t('audit.doctor.deleted', { who })
      const fields = changedFields(before, after).filter((f) => f !== 'user_id')
      const parts = fields.map(
        (f) => `${t(`audit.field.${f}`)} ${fieldValue(f, before[f], lang)} → ${fieldValue(f, after[f], lang)}`,
      )
      if (JSON.stringify(before.user_id) !== JSON.stringify(after.user_id)) {
        parts.push(t(after.user_id ? 'audit.doctor.accessCreated' : 'audit.doctor.accessRemoved'))
      }
      return parts.length
        ? t('audit.doctor.changed', { who, parts: parts.join(', ') })
        : t('audit.doctor.modified', { who })
    }
    case 'months': {
      const label = `${pad(Number(row.month))}/${String(row.year)}`
      if (e.action === 'INSERT') return t('audit.month.created', { label, status: word(after.status, lang) })
      if (before.status !== after.status) return t('audit.month.status', { label, ...change() })
      if (before.corrected_after_close !== after.corrected_after_close) return t('audit.month.corrected', { label })
      return t('audit.month.modified', { label })
    }
    case 'settings': {
      const label = includes(SETTING_KEYS, row.key) ? t(`audit.setting.${row.key}`) : String(row.key)
      return t('audit.setting.changed', { label })
    }
    case 'exchange_requests': {
      const kind = t(row.kind === 'cession' ? 'audit.kind.cession' : 'audit.kind.echange')
      const who = `${row.requester_id ? name(row.requester_id) : ''}`
      if (e.action === 'INSERT') return t('audit.exchange.requested', { kind, who })
      if (before.status !== after.status) {
        const taker =
          after.status === 'conclue' && after.taker_id ? t('audit.exchange.takenBy', { name: name(after.taker_id) }) : ''
        return t('audit.exchange.status', { kind, who, taker, ...change() })
      }
      return t('audit.exchange.modified', { kind, who })
    }
    case 'exchange_offers': {
      const who = name(row.offerer_id)
      if (e.action === 'INSERT') return t('audit.offer.created', { who })
      if (before.status !== after.status) return t('audit.offer.status', { who, ...change() })
      return t('audit.offer.modified', { who })
    }
    case 'campaigns': {
      const kind = t(row.kind === 'desiderata' ? 'audit.campaign.desiderata' : 'audit.campaign.conges')
      const range = `${String(row.first_month).slice(5, 7)}/${String(row.first_month).slice(0, 4)} → ${String(row.last_month).slice(5, 7)}/${String(row.last_month).slice(0, 4)}`
      if (e.action === 'INSERT') return t('audit.campaign.opened', { kind, range })
      if (before.status !== after.status) return t('audit.campaign.status', { kind, range, ...change() })
      return t('audit.campaign.modified', { kind, range })
    }
    case 'leave_requests': {
      const range = `${shortDate(row.start_date)}–${shortDate(row.end_date)}`
      const who = name(row.doctor_id)
      if (e.action === 'INSERT') return t('audit.leave.requested', { who, range })
      if (before.status !== after.status) return t('audit.leave.status', { who, range, ...change() })
      return t('audit.leave.modified', { who, range })
    }
    case 'desiderata': {
      const part = pick(['jour', 'nuit'] as const, 'audit.part', row.part, lang)
      const what = `${name(row.doctor_id)} ${shortDate(row.date)} ${part}`
      return t(e.action === 'DELETE' ? 'audit.desiderata.removed' : 'audit.desiderata.added', { what })
    }
    case 'school_holidays': {
      const label = String(row.label ?? '')
      if (e.action === 'INSERT') return t('audit.school.added', { label })
      if (e.action === 'DELETE') return t('audit.school.deleted', { label })
      return t('audit.school.modified', { label })
    }
    case 'alert_dismissals': {
      const what = `${name(row.doctor_id)} ${shortDate(row.date)}`
      const comment = row.comment ? ` (${String(row.comment)})` : ''
      if (e.action === 'DELETE') return t('audit.alert.restored', { what })
      return t('audit.alert.dismissed', { what, comment })
    }
    case 'doctor_rates': {
      const params = { who: name(row.doctor_id), amount: fmtRate(Number(row.rate), lang), date: shortDate(row.valid_from) }
      const key = e.action === 'INSERT' ? 'audit.rate.added' : e.action === 'DELETE' ? 'audit.rate.deleted' : 'audit.rate.modified'
      return t(key, params)
    }
    case 'hour_gifts': {
      const params = {
        hours: fmtGiftHours(Number(row.hours), lang),
        from: name(row.giver_id),
        to: name(row.receiver_id),
        date: shortDate(row.date),
        post: includes(['J1', 'J2', 'J3', 'N1', 'N2'] as const, row.post) ? postLabel(row.post as PostCode, lang) : String(row.post),
      }
      if (e.action === 'INSERT') return t('audit.gift.created', params)
      if (before.status !== after.status) {
        return t('audit.gift.status', { ...params, fromStatus: word(before.status, lang), toStatus: word(after.status, lang) })
      }
      return t('audit.gift.modified', params)
    }
    default:
      return t('audit.default', { table: tableLabel(e.tableName, lang), action: e.action })
  }
}
