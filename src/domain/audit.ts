import type { Doctor } from './types'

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

const ROLE_WORDS: Record<string, string> = { utilisateur: 'utilisateur', admin1: 'admin 1', admin2: 'admin 2' }

const STATUS_WORDS: Record<string, string> = {
  preparation: 'préparation',
  publie: 'publié',
  cloture: 'clôturé',
  ouverte: 'ouverte',
  verrouillee: 'verrouillée',
  conclue: 'conclue',
  refusee: 'refusée',
  retiree: 'retirée',
  caduque: 'caduque',
  annulee: 'annulée',
  en_attente: 'en attente',
  valide: 'validé',
  refuse: 'refusé',
  annule: 'annulé',
  proposee: 'proposée',
  retenue: 'retenue',
  ecartee: 'écartée',
}

export const TABLE_LABELS: Record<string, string> = {
  assignments: 'Poste',
  doctors: 'Médecin',
  months: 'Mois',
  settings: 'Réglage',
  exchange_requests: 'Échange',
  exchange_offers: 'Offre d’échange',
  campaigns: 'Campagne',
  leave_requests: 'Congé',
  desiderata: 'Desiderata',
  school_holidays: 'Vacances scolaires',
  alert_dismissals: 'Alerte',
}

const SETTING_LABELS: Record<string, string> = {
  post_hours: 'durées des postes',
  coefficients: 'coefficients de pénibilité',
  holiday_overrides: 'jours fériés',
  thresholds: 'seuils d’alerte',
}

const DOCTOR_FIELDS: Record<string, string> = {
  display_name: 'nom complet',
  short_name: 'nom',
  color: 'couleur',
  email: 'e-mail',
  role: 'rôle',
  is_external: 'extérieur',
  fixed_days: 'jours fixes',
  start_date: 'arrivée',
  end_date: 'départ',
  user_id: 'accès',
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

const word = (v: unknown) => STATUS_WORDS[String(v)] ?? String(v)

/** Valeur lisible pour l’affichage d’un changement de champ. */
function fieldValue(field: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return '—'
  if (field === 'role') return ROLE_WORDS[String(v)] ?? String(v)
  if (typeof v === 'boolean') return v ? 'oui' : 'non'
  return String(v)
}

/** « Alpha (admin 1) » : auteur d'une ligne du journal, retrouvé par médecin puis, à défaut, par compte. */
export function actorLabel(
  entry: Pick<AuditEntry, 'actor' | 'actorDoctorId'>,
  doctorsById: Map<string, Pick<Doctor, 'shortName' | 'role'>>,
  doctorsByUserId: Map<string, Pick<Doctor, 'shortName' | 'role'>>,
): string {
  const d =
    (entry.actorDoctorId ? doctorsById.get(entry.actorDoctorId) : undefined) ??
    (entry.actor ? doctorsByUserId.get(entry.actor) : undefined)
  if (d) return `${d.shortName} (${ROLE_WORDS[d.role] ?? d.role})`
  return entry.actor || entry.actorDoctorId ? 'Compte supprimé' : 'Système'
}

function changedFields(before: Record<string, unknown>, after: Record<string, unknown>, labels: Record<string, string>) {
  return Object.keys(labels).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]))
}

/** Phrase lisible décrivant la modification, par table. */
export function describeAudit(e: AuditEntry, ctx: AuditContext): string {
  const name = (id: unknown) => (typeof id === 'string' ? (ctx.doctorsById.get(id)?.shortName ?? 'médecin inconnu') : '—')
  const row = e.after ?? e.before ?? {}
  const before = e.before ?? {}
  const after = e.after ?? {}

  switch (e.tableName) {
    case 'assignments': {
      const from = before.doctor_id == null ? '—' : name(before.doctor_id)
      const to = after.doctor_id == null ? '—' : name(after.doctor_id)
      return `Poste ${shortDate(row.date)} ${String(row.post)} : ${from} → ${to}`
    }
    case 'doctors': {
      const who = String(row.short_name ?? '')
      if (e.action === 'INSERT') return `Médecin ajouté : ${who}`
      if (e.action === 'DELETE') return `Médecin supprimé : ${who}`
      const fields = changedFields(before, after, DOCTOR_FIELDS).filter((f) => f !== 'user_id')
      const parts = fields.map((f) => `${DOCTOR_FIELDS[f]} ${fieldValue(f, before[f])} → ${fieldValue(f, after[f])}`)
      if (JSON.stringify(before.user_id) !== JSON.stringify(after.user_id)) {
        parts.push(after.user_id ? 'accès créé' : 'accès supprimé')
      }
      return `Médecin ${who}${parts.length ? ` : ${parts.join(', ')}` : ' modifié'}`
    }
    case 'months': {
      const label = `${pad(Number(row.month))}/${String(row.year)}`
      if (e.action === 'INSERT') return `Mois ${label} créé (${word(after.status)})`
      if (before.status !== after.status) return `Mois ${label} : ${word(before.status)} → ${word(after.status)}`
      if (before.corrected_after_close !== after.corrected_after_close) return `Mois ${label} : corrigé après clôture`
      return `Mois ${label} modifié`
    }
    case 'settings': {
      const label = SETTING_LABELS[String(row.key)] ?? String(row.key)
      return `Réglage modifié : ${label}`
    }
    case 'exchange_requests': {
      const kind = row.kind === 'cession' ? 'Cession' : 'Échange'
      const post = `${row.requester_id ? name(row.requester_id) : ''}`
      if (e.action === 'INSERT') return `${kind} demandé(e) par ${post}`
      if (before.status !== after.status) {
        const taker = after.status === 'conclue' && after.taker_id ? ` (repris par ${name(after.taker_id)})` : ''
        return `${kind} de ${post} : ${word(before.status)} → ${word(after.status)}${taker}`
      }
      return `${kind} de ${post} modifié(e)`
    }
    case 'exchange_offers': {
      const who = name(row.offerer_id)
      if (e.action === 'INSERT') return `Offre de ${who} sur une cession`
      if (before.status !== after.status) return `Offre de ${who} : ${word(before.status)} → ${word(after.status)}`
      return `Offre de ${who} modifiée`
    }
    case 'campaigns': {
      const kind = row.kind === 'desiderata' ? 'desiderata' : 'congés'
      const range = `${String(row.first_month).slice(5, 7)}/${String(row.first_month).slice(0, 4)} → ${String(row.last_month).slice(5, 7)}/${String(row.last_month).slice(0, 4)}`
      if (e.action === 'INSERT') return `Campagne ${kind} ouverte (${range})`
      if (before.status !== after.status) return `Campagne ${kind} (${range}) : ${word(before.status)} → ${word(after.status)}`
      return `Campagne ${kind} (${range}) modifiée`
    }
    case 'leave_requests': {
      const range = `${shortDate(row.start_date)}–${shortDate(row.end_date)}`
      const who = name(row.doctor_id)
      if (e.action === 'INSERT') return `Congé ${who} ${range} : demandé`
      if (before.status !== after.status) return `Congé ${who} ${range} : ${word(before.status)} → ${word(after.status)}`
      return `Congé ${who} ${range} modifié`
    }
    case 'desiderata': {
      const what = `${name(row.doctor_id)} ${shortDate(row.date)} ${String(row.part)}`
      if (e.action === 'DELETE') return `Desiderata retiré : ${what}`
      return `Desiderata ajouté : ${what}`
    }
    case 'school_holidays': {
      const label = String(row.label ?? '')
      if (e.action === 'INSERT') return `Vacances scolaires ajoutées : ${label}`
      if (e.action === 'DELETE') return `Vacances scolaires supprimées : ${label}`
      return `Vacances scolaires modifiées : ${label}`
    }
    case 'alert_dismissals': {
      const what = `${name(row.doctor_id)} ${shortDate(row.date)}`
      const comment = row.comment ? ` (${String(row.comment)})` : ''
      if (e.action === 'DELETE') return `Alerte rétablie : ${what}`
      return `Alerte retirée : ${what}${comment}`
    }
    default:
      return `${TABLE_LABELS[e.tableName] ?? e.tableName} : ${e.action}`
  }
}
