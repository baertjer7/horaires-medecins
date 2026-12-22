// Export complet en classeur Excel. Module volontairement indépendant de l'app (ni DOM, ni
// Supabase) : il est aussi exécuté par Node dans le dépôt de sauvegarde quotidienne.
import ExcelJS from 'exceljs'
import { MESSAGES as ALERT_MESSAGES } from '../domain/alerts'
import { describeAudit } from '../domain/audit'
import type { AuditEntry } from '../domain/audit'

// Lignes brutes telles que stockées en base (colonnes snake_case).
export interface DoctorExportRow {
  id: string
  user_id: string | null
  display_name: string
  short_name: string
  email: string | null
  role: string
  is_external: boolean
  is_occasional: boolean
  monthly_shifts?: number | null
  fixed_days: boolean
  start_date: string
  end_date: string | null
}
export interface MonthExportRow {
  year: number
  month: number
  status: string
}
export interface AssignmentExportRow {
  id: string
  date: string
  post: string
  doctor_id: string | null
}
export interface LeaveExportRow {
  doctor_id: string
  start_date: string
  end_date: string
  status: string
  admin_comment: string | null
  campaign_id: string | null
  last_minute: boolean
}
export interface DesiderataExportRow {
  doctor_id: string
  date: string
  part: string
  campaign_id: string | null
  last_minute: boolean
}
export interface ExchangeExportRow {
  id: string
  kind: string
  mode: string
  requester_id: string
  assignment_id: string
  target_doctor_id: string | null
  target_assignment_id: string | null
  taker_id: string | null
  taken_assignment_id: string | null
  status: string
  created_at: string
  concluded_at: string | null
}
export interface CampaignExportRow {
  id: string
  kind: string
  first_month: string
  last_month: string
  deadline: string | null
  status: string
  created_at: string
}
export interface ExchangeOfferExportRow {
  id: string
  request_id: string
  offerer_id: string
  offered_assignment_id: string
  status: string
  created_at: string
}
export interface SettingExportRow {
  key: string
  value: unknown
}
export interface SchoolHolidayExportRow {
  id: string
  label: string
  start_date: string
  end_date: string
}
export interface AlertDismissalExportRow {
  signature: string
  rule: string
  doctor_id: string
  date: string
  comment: string | null
  dismissed_by: string
  dismissed_at: string
}
export interface AuditExportRow {
  id: number
  at: string
  actor: string | null
  actor_doctor_id: string | null
  table_name: string
  row_id: string | null
  action: AuditEntry['action']
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
}

export interface ExportData {
  doctors: DoctorExportRow[]
  months: MonthExportRow[]
  assignments: AssignmentExportRow[]
  leaveRequests: LeaveExportRow[]
  desiderata: DesiderataExportRow[]
  exchangeRequests: ExchangeExportRow[]
  auditLog: AuditExportRow[]
  campaigns: CampaignExportRow[]
  exchangeOffers: ExchangeOfferExportRow[]
  settings: SettingExportRow[]
  schoolHolidays: SchoolHolidayExportRow[]
  alertDismissals: AlertDismissalExportRow[]
}

export const SHEET_NAMES = [
  'Planning', 'Congés', 'Desiderata', 'Échanges', 'Médecins', 'Journal',
  'Campagnes', 'Offres d’échange', 'Réglages', 'Vacances scolaires', 'Alertes retirées',
] as const

const ROLES: Record<string, string> = { utilisateur: 'utilisateur', admin1: 'admin 1', admin2: 'admin 2' }
const MONTH_STATUS: Record<string, string> = { preparation: 'préparation', publie: 'publié', cloture: 'clôturé' }
const LEAVE_STATUS: Record<string, string> = {
  en_attente: 'en attente', valide: 'validé', refuse: 'refusé', annule: 'annulé',
}
const EXCHANGE_STATUS: Record<string, string> = {
  ouverte: 'ouverte', conclue: 'conclue', refusee: 'refusée', retiree: 'retirée', caduque: 'caduque', annulee: 'annulée',
}
const CAMPAIGN_KIND: Record<string, string> = { conges: 'congés', desiderata: 'desiderata' }
const CAMPAIGN_STATUS: Record<string, string> = { ouverte: 'ouverte', verrouillee: 'verrouillée' }
const OFFER_STATUS: Record<string, string> = {
  proposee: 'proposée', retenue: 'retenue', ecartee: 'écartée', retiree: 'retirée',
}
const ACTIONS: Record<string, string> = { INSERT: 'ajout', UPDATE: 'modification', DELETE: 'suppression' }

const yesNo = (b: boolean) => (b ? 'oui' : 'non')
const day = (iso: string | null) => (iso ? iso.slice(0, 10) : '')
const stamp = (iso: string | null) => (iso ? iso.slice(0, 19).replace('T', ' ') : '')

function addSheet(wb: ExcelJS.Workbook, name: string, header: string[], rows: (string | number)[][], widths: number[]) {
  const ws = wb.addWorksheet(name)
  ws.columns = header.map((h, i) => ({ header: h, width: widths[i] ?? 16 }))
  ws.getRow(1).font = { bold: true }
  ws.views = [{ state: 'frozen', ySplit: 1 }]
  for (const r of rows) ws.addRow(r)
}

/**
 * Classeur : Planning, Congés, Desiderata, Échanges, Médecins, Journal, puis Campagnes, Offres d’échange,
 * Réglages, Vacances scolaires et Alertes retirées.
 */
export async function buildWorkbook(data: ExportData): Promise<ArrayBuffer> {
  const names = new Map(data.doctors.map((d) => [d.id, d.short_name]))
  const byUser = new Map(data.doctors.filter((d) => d.user_id).map((d) => [d.user_id as string, d]))
  const name = (id: string | null) => (id ? (names.get(id) ?? 'inconnu') : '')
  const posts = new Map(data.assignments.map((a) => [a.id, a]))
  const postLabel = (id: string | null) => {
    const a = id ? posts.get(id) : undefined
    return a ? `${a.date} ${a.post}` : ''
  }
  const campaigns = new Map(data.campaigns.map((c) => [c.id, c]))
  /** « congés 2027-01 à 2027-03 » ; vide hors campagne. */
  const campaignLabel = (id: string | null) => {
    const c = id ? campaigns.get(id) : undefined
    return c ? `${CAMPAIGN_KIND[c.kind] ?? c.kind} ${c.first_month.slice(0, 7)} à ${c.last_month.slice(0, 7)}` : ''
  }
  const monthStatus = new Map(data.months.map((m) => [`${m.year}-${String(m.month).padStart(2, '0')}`, m.status]))

  const wb = new ExcelJS.Workbook()

  const assigned = data.assignments
    .filter((a) => a.doctor_id)
    .sort((a, b) => (a.date === b.date ? a.post.localeCompare(b.post) : a.date.localeCompare(b.date)))
  addSheet(
    wb, 'Planning', ['Date', 'Poste', 'Médecin', 'Statut du mois'],
    assigned.map((a) => {
      const status = monthStatus.get(a.date.slice(0, 7)) ?? 'preparation'
      return [a.date, a.post, name(a.doctor_id), MONTH_STATUS[status] ?? status]
    }),
    [12, 8, 20, 16],
  )

  addSheet(
    wb, 'Congés', ['Médecin', 'Début', 'Fin', 'Statut', 'Commentaire', 'Campagne', 'Dernière minute'],
    data.leaveRequests.map((l) => [
      name(l.doctor_id), l.start_date, l.end_date, LEAVE_STATUS[l.status] ?? l.status, l.admin_comment ?? '',
      campaignLabel(l.campaign_id), yesNo(l.last_minute),
    ]),
    [20, 12, 12, 12, 40, 28, 16],
  )

  addSheet(
    wb, 'Desiderata', ['Médecin', 'Date', 'Partie', 'Campagne', 'Dernière minute'],
    data.desiderata.map((d) => [name(d.doctor_id), d.date, d.part, campaignLabel(d.campaign_id), yesNo(d.last_minute)]),
    [20, 12, 10, 28, 16],
  )

  addSheet(
    wb, 'Échanges',
    ['Type', 'Mode', 'Demandeur', 'Poste du demandeur', 'Médecin visé', 'Poste demandé', 'Repris par', 'Poste donné en retour', 'Statut', 'Créée', 'Conclue'],
    data.exchangeRequests.map((x) => [
      x.kind === 'cession' ? 'cession' : 'échange',
      x.mode === 'cantonade' ? 'à la cantonade' : 'ciblé',
      name(x.requester_id), postLabel(x.assignment_id), name(x.target_doctor_id), postLabel(x.target_assignment_id),
      name(x.taker_id), postLabel(x.taken_assignment_id),
      EXCHANGE_STATUS[x.status] ?? x.status, stamp(x.created_at), stamp(x.concluded_at),
    ]),
    [10, 14, 18, 18, 18, 18, 18, 20, 12, 20, 20],
  )

  addSheet(
    wb, 'Médecins',
    ['Nom', 'Nom complet', 'Rôle', 'Extérieur', 'Occasionnel', 'Jours fixes', 'Arrivée', 'Départ', 'E-mail', 'Gardes par mois'],
    [...data.doctors]
      .sort((a, b) => a.short_name.localeCompare(b.short_name, 'fr'))
      .map((d) => [
        d.short_name, d.display_name, ROLES[d.role] ?? d.role, yesNo(d.is_external), yesNo(d.is_occasional), yesNo(d.fixed_days),
        d.start_date, day(d.end_date), d.email ?? '', d.monthly_shifts ?? '',
      ]),
    [18, 26, 12, 16, 12, 12, 12, 12, 30, 16],
  )

  const doctorsById = new Map(data.doctors.map((d) => [d.id, { shortName: d.short_name }]))
  addSheet(
    wb, 'Journal', ['Date', 'Auteur', 'Rôle', 'Table', 'Action', 'Description', 'Avant', 'Après'],
    data.auditLog.map((r) => {
      const author =
        (r.actor_doctor_id ? data.doctors.find((d) => d.id === r.actor_doctor_id) : undefined) ??
        (r.actor ? byUser.get(r.actor) : undefined)
      const entry: AuditEntry = {
        id: r.id, at: r.at, actor: r.actor, actorDoctorId: r.actor_doctor_id, tableName: r.table_name, rowId: r.row_id,
        action: r.action, before: r.before, after: r.after,
      }
      return [
        stamp(r.at), author?.short_name ?? (r.actor || r.actor_doctor_id ? 'compte supprimé' : 'système'),
        author ? (ROLES[author.role] ?? author.role) : '',
        r.table_name, ACTIONS[r.action] ?? r.action, describeAudit(entry, { doctorsById }),
        r.before ? JSON.stringify(r.before) : '', r.after ? JSON.stringify(r.after) : '',
      ]
    }),
    [20, 16, 12, 18, 14, 60, 40, 40],
  )

  addSheet(
    wb, 'Campagnes', ['Type', 'Premier mois', 'Dernier mois', 'Date limite', 'Statut', 'Créée'],
    data.campaigns.map((c) => [
      CAMPAIGN_KIND[c.kind] ?? c.kind, c.first_month.slice(0, 7), c.last_month.slice(0, 7), day(c.deadline),
      CAMPAIGN_STATUS[c.status] ?? c.status, stamp(c.created_at),
    ]),
    [12, 14, 14, 14, 12, 20],
  )

  const requests = new Map(data.exchangeRequests.map((x) => [x.id, x]))
  addSheet(
    wb, 'Offres d’échange', ['Demandeur', 'Poste du demandeur', 'Offert par', 'Poste offert', 'Statut', 'Créée'],
    data.exchangeOffers.map((o) => {
      const r = requests.get(o.request_id)
      return [
        name(r?.requester_id ?? null), postLabel(r?.assignment_id ?? null), name(o.offerer_id),
        postLabel(o.offered_assignment_id), OFFER_STATUS[o.status] ?? o.status, stamp(o.created_at),
      ]
    }),
    [18, 18, 18, 18, 12, 20],
  )

  addSheet(
    wb, 'Réglages', ['Réglage', 'Valeur'],
    data.settings.map((s) => [s.key, JSON.stringify(s.value)]),
    [20, 80],
  )

  addSheet(
    wb, 'Vacances scolaires', ['Nom', 'Début', 'Fin'],
    data.schoolHolidays.map((h) => [h.label, h.start_date, h.end_date]),
    [24, 12, 12],
  )

  addSheet(
    wb, 'Alertes retirées', ['Date', 'Alerte', 'Médecin', 'Commentaire', 'Retirée par', 'Le'],
    data.alertDismissals.map((a) => [
      a.date, ALERT_MESSAGES[a.rule as keyof typeof ALERT_MESSAGES] ?? a.rule, name(a.doctor_id), a.comment ?? '',
      name(a.dismissed_by), stamp(a.dismissed_at),
    ]),
    [12, 36, 18, 40, 18, 20],
  )

  // writeBuffer renvoie un Buffer (Node) ou un ArrayBuffer (navigateur) : on copie dans un ArrayBuffer à soi.
  const bytes = new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer)
  return bytes.slice().buffer
}
